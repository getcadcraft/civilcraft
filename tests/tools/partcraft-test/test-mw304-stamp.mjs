#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw304-stamp.mjs — 0.14 MW.304: the drawing stamp (drawing-stamp.js) and its four writers (PDF, SVG, DXF, DWG): the stamp goes in,
 * comes back out of the bytes of each file, damaged stamps are refused, judge() gives each of the answers (current, part changed with
 * the views, sheet changed, another part, other kernel, none).
 *   node tools/partcraft-test/test-mw304-stamp.mjs
 */
import './fixtures.mjs';
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const ST = await import(DEV + 'drawing-stamp.js');
const D = await import(DEV + 'drawing.js');
const SVG = await import(DEV + 'drawing-svg.js');
const DXF = await import(DEV + 'drawing-dxf.js');
const DWG = await import(DEV + 'drawing-dwg.js');
const { readDwg } = await import(DEV + 'dwg/read.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

const sheet = (extra = {}) => ({ w: 420, h: 297, paper: 'a3', name: 'Bracket', scale: 1, strokes: [{ width: 0.5, segs: [[10, 10, 100, 10], [100, 10, 100, 60]] }], fills: [], texts: [{ x: 20, y: 20, size: 3.5, text: 'Bracket', anchor: 'start' }], images: [], dims: [{ kind: 'dim', text: '60', value: 60 }], marks: [], ordinates: [], notes: [{ kind: 'note', text: 'Deburr' }], items: [], ...extra });
const FP = (s) => ST.sheetFingerprint(s);
const views = { front: 'aaaaaaaaaaaaaaaa', top: 'bbbbbbbbbbbbbbbb', right: 'cccccccccccccccc' };
const mk = (o = {}) => ST.makeStamp({ name: 'Bracket', rev: 'B', at: '2026-12-09T10:00:00.000Z', kernel: 'mesh', part: '0123456789abcdef', views, sheets: [{ id: 's1', name: 'Sheet 1', fp: FP(sheet()) }, { id: 's2', name: 'Sheet 2', fp: FP(sheet({ notes: [] })) }], ...o });

// 1. fingerprints and encoding
ok(FP(sheet()) === FP(sheet()) && /^[0-9a-f]{16}$/.test(FP(sheet())), 'a sheet fingerprint is 16 hex digits and repeatable');
ok(FP(sheet()) !== FP(sheet({ notes: [{ kind: 'note', text: 'Deburr all edges' }] })), 'a changed note changes it');
ok(FP(sheet()) !== FP(sheet({ dims: [{ kind: 'dim', text: '61', value: 61 }] })), 'a changed dimension changes it');
ok(FP(sheet()) === FP(sheet({ strokes: [], texts: [] })), 'lines and title-block words do not change it (only what a person added)');
const s0 = mk({ file: 0 });
const enc = ST.encode(s0);
ok(/^CCSTAMP1:[A-Za-z0-9_-]+$/.test(enc), 'encoded: ' + enc.length + ' characters');
const back = ST.decode(enc);
ok(back && back.name === 'Bracket' && back.rev === 'B' && back.fp.part === '0123456789abcdef' && back.file === 0 && back.sheets.length === 2 && back.views.top === views.top, 'decoded unchanged');
ok(ST.decode('CCSTAMP1:' + 'A'.repeat(30)) === null && ST.decode('nonsense') === null && ST.decode(enc.slice(0, -4)) === null && ST.decode(enc + '!') === null, 'damaged or foreign text: none');
const evil = ST.encode({ v: 1, name: 'x\u0000y<script>', rev: 'R'.repeat(100), at: 'not a date', kernel: 'other', fp: { part: '0123456789abcdef' }, views: { 'a b': 'aaaaaaaaaaaaaaaa', ok: 'bad', fine: 'aaaaaaaaaaaaaaaa' }, sheets: [{ id: 's', name: 'n', fp: '0123456789abcdef' }, { fp: 'zz' }], file: 9, extra: 1 });
const ev = ST.decode(evil);
ok(ev && ev.rev.length === 20 && ev.at === '' && ev.kernel === 'mesh' && Object.keys(ev.views).join() === 'fine' && ev.sheets.length === 1 && ev.file === undefined && !('extra' in ev) && !/\u0000/.test(ev.name), 'untrusted fields are cleaned: ' + JSON.stringify(ev));
ok(ST.decode(ST.encode({ v: 2, fp: { part: '0123456789abcdef' }, sheets: [{ id: 's', name: 'n', fp: '0123456789abcdef' }] })) === null, 'a newer stamp version is not guessed at');
const ch = ST.chunks(enc, 60);
ok(ch.length > 2 && ch.every((l) => l.length <= 60 + 20) && ST.join([...ch].reverse()) === enc && ST.join(ch.slice(1)) === null, 'chunks join in any order; a missing piece gives none');

// 2. the four writers, and back
const withStamp = (e) => sheet({ stampText: e });
const pdf = (await D.toPdf([withStamp(enc)])).bytes;
const pdfText = Buffer.from(pdf).toString('latin1');
ok(pdfText.includes('/Subject (' + enc + ')'), 'PDF: the stamp is in the Info dictionary');
ok(ST.findInText(pdfText)?.name === 'Bracket', 'PDF: read back');
ok(!Buffer.from((await D.toPdf([sheet()])).bytes).toString('latin1').includes('CCSTAMP1'), 'PDF with no stamp: none');
const svg = SVG.sheetSvg(withStamp(enc), { title: 'Bracket' });
ok(svg.includes('<metadata id="cc-stamp">' + enc + '</metadata>') && ST.findInText(svg)?.fp.part === '0123456789abcdef', 'SVG: metadata, read back');
ok(SVG.sheetSvg(withStamp('CCSTAMP1:<script>')).includes('<metadata') === false, 'SVG: a stamp text that is not the safe alphabet is not written');
const dxf = DXF.sheetDxf(withStamp(enc), { title: 'Bracket' });
ok(ST.findInText(dxf)?.rev === 'B' && /PC-DATA/.test(dxf), 'DXF: text lines on PC-DATA, read back');
const dwg = DWG.sheetDwg(withStamp(enc), { title: 'Bracket' });
ok(dwg instanceof Uint8Array && dwg.length > 1000, 'DWG: written (' + dwg.length + ' bytes)');
const model = await readDwg(dwg);
const fromDwg = ST.fromDwgModel(model);
ok(fromDwg && fromDwg.name === 'Bracket' && fromDwg.fp.part === '0123456789abcdef' && fromDwg.views.right === views.right, 'DWG: read back through the DWG reader');
const lay = (model.tables?.layers || []).find((l) => l.name === ST.LAYER);
ok(!!lay && lay.plot === false, 'DWG: the layer does not plot');
const txts = (model.blocks?.[0]?.entities || []).filter((e) => e.type === 'TEXT' && e.layer === ST.LAYER);
ok(txts.length >= 2 && txts.every((e) => e.insert.y < 0), 'DWG: the lines lie below the paper');
ok(ST.fromDwgModel(await readDwg(DWG.sheetDwg(sheet(), { title: 'x' }))) === null, 'DWG with no stamp: none');
ok(ST.fromDwgModel(null) === null && ST.fromDwgModel({ blocks: [{ entities: [{ type: 'TEXT', layer: 'PC-DATA', value: 'CCSTAMP1 1/2 abc' }] }] }) === null, 'a model with half a stamp: none');

// 3. judge
const now = { name: 'Bracket', kernel: 'mesh', part: '0123456789abcdef', views: { ...views }, sheets: [{ id: 's1', name: 'Sheet 1', fp: FP(sheet()) }, { id: 's2', name: 'Sheet 2', fp: FP(sheet({ notes: [] })) }] };
const st = mk();
ok(ST.judge(null, now).state === 'none', 'none: no stamp');
ok(ST.judge(st, now).state === 'current', 'current: the part and the sheets are as exported');
let j = ST.judge(st, { ...now, views: { ...views, top: 'dddddddddddddddd' }, part: 'ffffffffffffffff' });
ok(j.state === 'part' && j.views.join() === 'top', 'part changed: the top view would look different: ' + JSON.stringify(j));
j = ST.judge(st, { ...now, views: { ...views, top: 'dddddddddddddddd' } });
ok(j.state === 'part' && j.views.join() === 'top', 'a view changed alone (detail view) is a part change too');
j = ST.judge(st, { ...now, views: { front: views.front, top: views.top, iso: 'eeeeeeeeeeeeeeee' } , part: 'ffffffffffffffff' });
ok(j.state === 'part' && j.removed.join() === 'right' && j.added.join() === 'iso', 'views gone and new views are named');
j = ST.judge(st, { ...now, sheets: [{ ...now.sheets[0], fp: FP(sheet({ notes: [] })) }, now.sheets[1]] });
ok(j.state === 'sheet' && j.sheets.length === 1 && j.sheets[0].id === 's1', 'sheet changed: dimensions or notes, and which sheet');
j = ST.judge(mk({ file: 1 }), { ...now, sheets: [{ ...now.sheets[0], fp: FP(sheet({ notes: [] })) }, now.sheets[1]] });
ok(j.state === 'current', 'a one-sheet file only answers for its own sheet');
j = ST.judge(st, { ...now, sheets: [now.sheets[0]] });
ok(j.state === 'sheet' && j.sheets[0].gone === true, 'a sheet that is gone is said');
ok(ST.judge(st, { ...now, name: 'Other part', part: '1111111111111111' }).state === 'other', 'another part: other name and other fingerprint');
ok(ST.judge(st, { ...now, name: 'Renamed', part: '0123456789abcdef' }).state === 'current', 'a renamed part with the same fingerprint is the same part');
ok(ST.judge(st, { ...now, kernel: 'exact' }).state === 'kernel', 'the other solid kernel cannot be compared');
ok(ST.judge(st, { ...now, name: 'bracket ' }).state === 'current', 'names compare without case or spaces at the ends');

// 4. the printed line
const line = ST.line(st, { sheet: '1 of 2', labels: { rev: 'Rev', sheet: 'Sheet', part: 'Part', sheetfp: 'Sheet fp' } });
ok(line.includes('Bracket') && line.includes('Rev B') && line.includes('2026-12-09') && line.includes('Sheet 1 of 2') && line.includes('Part 01234567'), 'the small line: ' + line);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

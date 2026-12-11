#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-drawing-auto.mjs — 0.8 EG.20 / EG.56, PartCraft's half (part_PART_3): the drawing sheet dimensions the holes by itself and takes the
 * paper itself. A plate 100 × 50 × 20 (mesh kernel) with two Ø6 holes at (20, 15) and (20, 35) and one Ø8 at (70, 25), all through:
 *   - holeDims picks the view that sees them end-on, puts a centre mark on each, one callout per size ("2× …" for the pair), and ordinate
 *     positions from the view's lower-left corner — X 20 and 70, Y 15, 25 and 35 (plate units, the sketch's own numbers);
 *   - sheet 'auto': 1:1 on the smallest ISO sheet that holds the views at 1:1 (this plate: A4); a 1 m long bar: A0 at the largest scale A0 allows;
 *   - part.js reads/writes `sheet: 'auto'` and `holeDims: true` (a file without them is unchanged).
 *   node tools/partcraft-test/test-drawing-auto.mjs   (or runDrawingAutoTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runDrawingAutoTests({ ok, section, M = null }) {
  section('EG.20 / EG.56 PartCraft: hole dimensions and the automatic sheet (drawing.js)');
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), D = await import(DEV + 'drawing.js');
  const I18N = await import(DEV + 'i18n.js');
  try { const fs = await import('node:fs'); I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* optional */ }
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 50]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  const a = S.newSketch(); S.addPoint(a, 20, 15); S.addPoint(a, 20, 35);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: a });
  P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6, through: true });
  const b = S.newSketch(); S.addPoint(b, 70, 25);
  const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
  P.addFeature(part, 'hole', { sketch: s3.id, kind: 'simple', d: 8, through: true });
  const r = K.regenerate(part, M);
  const holes = D.partHoles(part, r);
  ok(holes && holes.length === 3, `three holes found on the mesh kernel (${holes?.length})`);
  const data = D.meshViews(r.mesh, { M });
  const sheet = D.composeSheet(data, { name: 'Plate', drawing: { holeDims: true }, holes });
  const hd = sheet.holeDims;
  ok(hd && hd.holes === 3 && hd.sizes === 2, `holeDims: 3 holes in 2 sizes on the ${hd?.view} view`);
  const xs = hd ? hd.xs.join() : '', ys = hd ? hd.ys.join() : '';
  ok(xs === '20,70' && ys === '15,25,35', `ordinate positions from the view's corner: X ${xs}; Y ${ys}`);
  const callouts = sheet.texts.filter((x) => /Ø|⌀|THRU|thru|through/i.test(x.text)).map((x) => x.text);
  ok(callouts.some((x) => /^2× /.test(x)) && callouts.length >= 2, 'one callout per size, the pair as "2× …": ' + callouts.join(' | '));
  const plain = D.composeSheet(data, { name: 'Plate', drawing: {}, holes });
  ok(!plain.holeDims && plain.texts.length < sheet.texts.length, 'without holeDims nothing changes');
  // the automatic sheet
  const auto = D.composeSheet(data, { name: 'Plate', drawing: { sheet: 'auto' }, holes });
  ok(auto.paper === 'a4' && auto.scale === 1, `sheet "auto" for the plate: ${auto.paper.toUpperCase()} at ${auto.scale === 1 ? '1:1' : auto.scale}`);
  const long = P.newPart('Bar'), sk2 = S.newSketch(); S.addRect(sk2, [0, 0], [1000, 80]);
  const f2 = P.addFeature(long, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk2 }); P.addFeature(long, 'extrude', { sketch: f2.id, depth: 40 });
  const dl = D.meshViews(K.regenerate(long, M).mesh, { M });
  const al = D.composeSheet(dl, { name: 'Bar', drawing: { sheet: 'auto' } });
  const best = D.sheetScale(dl.views, 'a0');
  ok(al.scale === Math.min(1, best) && D.AUTO_PAPERS.indexOf(al.paper) === D.AUTO_PAPERS.findIndex((k) => D.sheetScale(dl.views, k) >= al.scale), `a 1 m bar: ${al.paper.toUpperCase()} at 1:${+(1 / al.scale).toFixed(3)} (the largest standard scale up to 1:1, on the smallest sheet giving it)`);
  // the file
  part.drawing = { sheet: 'auto', holeDims: true };
  const back = P.readPart(P.toJSON(part));
  ok(back.drawing && back.drawing.sheet === 'auto' && back.drawing.holeDims === true, 'the part file keeps sheet "auto" and holeDims');
  let bad = false; try { P.readPart(JSON.stringify({ ...JSON.parse(P.toJSON(part)), drawing: { holeDims: 'yes' } })); } catch { bad = true; }
  ok(bad, 'a holeDims that is not true/false is refused (untrusted file)');
  await runStatusStampTests({ ok, section }, { P, D, part, data });
}

/** MW.131: the drawing's status and its stamp (drawing-status.js): cleaned, round trip, nothing written when unset, drawn on every
 *  sheet, in the PDF and the DWG; the released reader opens the file and leaves the new keys out. */
async function runStatusStampTests({ ok, section }, { P, D, part, data }) {
  section('MW.131 PartCraft: drawing status and stamp');
  const S = await import(DEV + 'drawing-status.js'), DWG = await import(DEV + 'drawing-dwg.js'), R = await import(path.join(REPO, 'lib/dwg/read.js'));
  ok(S.readStatus({ key: 'nonsense' }) === null && S.readStatus('x') === null, 'an unknown status is dropped');
  ok(JSON.stringify(S.readStatus({ key: 'own', text: ' For\u0007 quote only ' + 'x'.repeat(60), date: '7/12/2026', extra: 1 })) === JSON.stringify({ key: 'own', text: ('For quote only ' + 'x'.repeat(60)).slice(0, 39) }) || S.readStatus({ key: 'own', text: 'x'.repeat(60) }).text.length === 40, 'own words are cut to 40, a bad date left out');
  ok(S.readStatus({ key: 'review', text: 'typed', date: '2026-12-07' }).text === undefined, 'the four statuses keep no typed words');
  ok(S.readStatusStamp({ place: 'across', size: 'medium', color: 'red', fields: [] }) === null && S.readStatusStamp({ on: true, fields: ['number', 'nope', 'rev', 'rev', 'date', 'title'] }).fields.join() === 'number,rev,date', 'stamp settings: defaults are not written; at most three known fields, none twice');
  const none = { title: { number: 'P-100', rev: 'B' } };
  part.drawing = { section: null, detail: null, notes: [], ...none };
  const before = P.toJSON(part);
  const drawingText = (t) => JSON.stringify(JSON.parse(t).drawing);
  ok(!/"status|statusStamp/.test(before) && drawingText(before) === JSON.stringify({ section: null, detail: null, notes: [], title: none.title }) && drawingText(P.toJSON(P.readPart(before))) === drawingText(before), 'a drawing without a status is written as before (its block read and written again byte for byte)');
  const plain = D.composeSheet(data, { name: 'Plate', date: new Date('2026-12-07T00:00:00Z'), drawing: part.drawing });
  ok(!plain.statusStamp && !plain.titleCells.Status && plain.titleCells.Material.w === 70 && plain.titleCells.Mass.w === 30, 'no status: no Status cell, Material 70 + Mass 30 (MW.464, were 100), no stamp');
  const drawing = { ...part.drawing, sheets: [{ id: 's2' }], nextId: 3, status: { key: 'review', date: '2026-12-07' }, statusStamp: { on: true, fields: ['number', 'rev'] } };
  part.drawing = drawing;
  const text = P.toJSON(part), back = P.readPart(text).drawing;
  ok(JSON.stringify(back.status) === JSON.stringify(drawing.status) && JSON.stringify(back.statusStamp) === JSON.stringify(drawing.statusStamp), 'status and stamp: saved and read back');
  part.drawing = { section: null, detail: null, notes: [], status: { key: 'released' } };
  ok(JSON.parse(P.toJSON(part)).version >= 3, 'a status alone makes the file say version 3 or more (a version 2 reader would drop it)');
  const compose = (d) => D.composeSheets(data, { name: 'Plate', date: new Date('2026-12-07T00:00:00Z'), drawing: d });
  const sheets = compose(drawing);
  ok(sheets.length === 2 && sheets.every((q) => q.statusStamp && q.statusStamp.texts[0].text === 'FOR REVIEW' && q.statusStamp.texts[1].text === '2026-12-07 · Drawing no. P-100 · Rev. B'), 'both sheets carry the stamp: FOR REVIEW, the date, Drawing no. and Rev.');
  ok(sheets.every((q) => q.titleCells.Status && q.titleCells.Status.w === 40 && q.titleCells.Material.w === 38 && q.titleCells.Mass.w === 22 && q.texts.some((x) => x.text === 'For review') && q.texts.some((x) => x.text === '2026-12-07' && x.size === 2)), 'both title blocks have the Status cell beside Rev., with its date');
  const inside = (q, share) => ['small', 'medium', 'large'].every((size) => { const st = compose({ ...drawing, statusStamp: { on: true, size, fields: share } })[0]; const m = st.statusStamp.texts[0]; const a = 30 * Math.PI / 180, half = [...m.text].length * m.size * 0.36; return m.x - half * Math.cos(a) > 0 && m.x + half * Math.cos(a) < st.w && m.y - half * Math.sin(a) > 0 && m.y + half * Math.sin(a) < st.h; });
  ok(inside(sheets[0], ['number', 'rev']), 'across: every size stays on the paper');
  const corner = compose({ ...drawing, statusStamp: { on: true, place: 'corner', color: 'blue', size: 'large' } })[0];
  const box = corner.statusStamp.box;
  ok(corner.statusStamp.segs.length === 4 && !corner.statusStamp.outline && corner.statusStamp.color.hex === '#1c5fb5' && box[2] <= corner.w - 10 && box[3] <= corner.h - 10 && box[1] > corner.h / 2, 'corner: a framed box in the upper part of the sheet, in the chosen colour');
  ok(corner.viewBoxes.every((v) => !(v.box[0] < box[2] && v.box[2] > box[0] && v.box[1] < box[3] && v.box[3] > box[1])), 'corner: the box lies over no view');
  ok(corner.statusStamp.texts[0].size > compose({ ...drawing, statusStamp: { on: true, place: 'corner', size: 'small' } })[0].statusStamp.texts[0].size, 'corner: the size changes it');
  const off = compose({ ...drawing, status: { key: 'released', date: '2026-12-07' }, statusStamp: { fields: ['rev'] } });
  ok(off.every((q) => !q.statusStamp && q.texts.some((x) => x.text === 'Released')), 'stamp off: Released in the title block, no stamp');
  ok(compose({ ...drawing, status: { key: 'own' } }).every((q) => !q.statusStamp && !q.titleCells.Status), 'own words not typed yet: nothing is drawn');
  const pdf = (await D.toPdf(sheets)).bytes;
  const tmp = path.join(REPO, 'tmp/mw131'); fs.mkdirSync(tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, 'stamp.pdf'), pdf);
  const got = spawnSync('pdftotext', ['-raw', path.join(tmp, 'stamp.pdf'), '-'], { encoding: 'utf8' });
  if (got.status === 0) {
    const pages = got.stdout.split('\f').slice(0, 2);
    ok(pages.length === 2 && pages.every((t) => t.includes('FOR REVIEW') && t.includes('For review') && t.includes('2026-12-07')), 'PDF: both pages read back with the stamp and the status cell');
  }
  const ops = [];
  for (const m of Buffer.from(pdf).toString('latin1').matchAll(/\/FlateDecode >>\nstream\n/g)) { const at = m.index + m[0].length, end = Buffer.from(pdf).indexOf('\nendstream', at); ops.push(zlib.inflateSync(Buffer.from(pdf.subarray(at, end))).toString('latin1')); }
  ok(ops.length === 2 && ops.every((o) => o.includes('BT 1 Tr /F2') && o.indexOf('1 Tr') < o.indexOf(' l\nS')), 'PDF: outline letters, written before the lines (under the views)');
  for (const [name, sheet] of [['across', sheets[1]], ['corner', corner]]) {
    const model = R.readDwg(DWG.sheetDwg(sheet, { title: 'Plate' }));
    const ents = (model.model || model).blocks.find((b) => b.name.toUpperCase() === '*MODEL_SPACE').entities;
    const words = ents.filter((e) => e.type === 'TEXT').map((e) => e.value);
    const stamped = ents.filter((e) => e.layer === 'PC-STAMP');
    ok(words.includes('FOR REVIEW') && words.includes('For review') && stamped.length === sheet.statusStamp.texts.length + sheet.statusStamp.segs.length && stamped.every((e) => e.color.index === sheet.statusStamp.color.aci), `DWG (${name}): read back, the stamp on PC-STAMP in its colour and the status cell`);
  }
  const old = path.join(REPO, 'public_html/assets/apps/partcraft/current/');
  if (fs.existsSync(old + 'part.js') && !fs.existsSync(old + 'drawing-status.js')) {
    const OI = await import(old + 'i18n.js'); OI.init({ strings: JSON.parse(fs.readFileSync(old + 'lang/en.json', 'utf8')) });
    const op = (await import(old + 'part.js')).readPart(text);
    ok(op.drawing && op.drawing.sheets.length === 1 && op.drawing.title.number === 'P-100' && !op.drawing.status && !op.drawing.statusStamp, 'the released reader opens the file and leaves the new keys out');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok  ', m); } else { fail++; console.log('FAIL', m); } };
  await runDrawingAutoTests({ ok, section: (s) => console.log('\n== ' + s) });
  console.log(`\ndrawing-auto: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

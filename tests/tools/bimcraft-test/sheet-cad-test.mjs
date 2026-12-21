/* SPDX-License-Identifier: Apache-2.0 */
/** sheet-cad-test.mjs: MW.1144 a composed sheet as DXF / DWG at paper size (plan-cad.js sheetAsCad). DOM-free: node tools/bimcraft-test/sheet-cad-test.mjs */
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const RS = await import(path.join(APP, 'res-sheets.js'));
const PC = await import(path.join(APP, 'plan-cad.js'));
const { readDwg } = await import(path.join(APP, 'dwg/read.js'));
const { readDxf } = await import(path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/dxf.js'));
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' ' + JSON.stringify(d).slice(0, 400) : '')); };
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const PNG = 'data:image/png;base64,iVBORw0KGgo' + 'A'.repeat(200);
const scene = { scale: 100, walls: [{ key: 'w1', guid: 'w1', poly: rect(0, 0, 5000, 200), pieces: [rect(0, 0, 5000, 200)] }, { key: 'w2', guid: 'w2', poly: rect(0, 0, 200, 4000), pieces: [rect(0, 0, 200, 4000)] }] };
const view = { scale: 50, bounds: { x0: 0, y0: 0, x1: 4000, y1: 3500 }, lines: [[0, 0, 0, 3000], [0, 0, 4000, 0]], ground: null };
const input = { plans: [{ ref: 'plan:1', title: 'Level 1', scene }], sections: [{ ref: 'section:1', title: 'Section A', view }], issues: [] };
const tb = (o = {}) => ({ name: 'Col', place: 'right', size: 50, revisions: 2, fields: [{ key: 'client', label: 'Client' }, { key: 'drawn', label: 'Drawn' }, { key: 'checked', label: 'Checked' }], logo: { image: PNG, w: 200, h: 100 }, ...o });
const revisions = [];
const compose = (titleBlockSpec) => RS.composeSheet({ number: 'A-101', title: 'Plans', id: 'sh1', titleBlockSpec, fields: { client: 'ACME', drawn: 'JD', checked: 'MK' }, views: [{ kind: 'plan', ref: 'plan:1', x: 120, y: 150, ratio: 100 }, { kind: 'section', ref: 'section:1', x: 280, y: 150, ratio: 50 }] },
  { ...input, issues: [{ id: 'i1', date: '2026-12-01', name: 'Permit', sheets: [{ id: 'sh1', rev: 'A' }] }, { id: 'i2', date: '2026-12-10', name: 'Tender', sheets: [{ id: 'sh1', rev: 'B' }] }] }, { paper: 'a3', units: 'mm', project: 'House', date: '2026-12-17' });
const sh = compose(tb());
ok(sh.size?.[0] === 420 && sh.size?.[1] === 297, 'sheet knows its paper', sh.size);
ok(!sh.missing.length, 'both views placed', sh.missing);
const ents = (model) => model.blocks.find((b) => b.name === '*Model_Space').entities;
const by = (l, k) => { const o = {}; for (const e of l) o[e[k]] = (o[e[k]] || 0) + 1; return o; };
const model = PC.sheetAsCad(sh, { units: 'mm' });
const E = ents(model);
const T = E.filter((e) => e.layer === 'A-ANNO-TTLB');
ok(Math.abs(model.header.EXTMAX.x - model.header.EXTMIN.x - 420) < 1e-6 && Math.abs(model.header.EXTMAX.y - model.header.EXTMIN.y - 297) < 1e-6, 'extents are the paper', [model.header.EXTMIN, model.header.EXTMAX]);
const ttext = T.filter((e) => e.type === 'TEXT').map((e) => e.value);
ok(ttext.includes('A-101') && ttext.some((v) => v.includes('ACME')) || ttext.includes('ACME'), 'sheet number and field value on the title layer', ttext);
ok(['Client', 'Drawn', 'Checked'].every((l) => ttext.some((v) => v.includes(l))), 'field names on the title layer', ttext);
ok(ttext.some((v) => v.includes('Permit') || v.includes('Tender') || v === 'A' || v === 'B'), 'revision rows', ttext);
ok(T.filter((e) => e.type === 'LWPOLYLINE' || e.type === 'LINE').length >= 6, 'border and title block lines', by(T, 'type'));
ok(model.report.counts.pictures === 1, 'one picture left out', model.report.counts);
const box = T.filter((e) => e.type === 'LWPOLYLINE' && e.closed && e.vertices.length === 4).map((e) => { const xs = e.vertices.map((v) => v.x), ys = e.vertices.map((v) => v.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; });
ok(box.some(([w, h]) => Math.abs(w / h - 2) < 1e-6 && w < 100), 'logo outline box (2:1) on the title layer', box);
// measured lengths: the 5 m wall of the plan = 50 mm; the 3.5 m section box height = 70 mm
const size = (e) => { const v = e.type === 'LWPOLYLINE' ? e.vertices : e.type === 'LINE' ? [e.start, e.end] : e.type === 'HATCH' ? e.loops.flatMap((l) => l.polyline.vertices) : []; if (!v.length) return []; const xs = v.map((q) => q.x), ys = v.map((q) => q.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
const lens = E.filter((e) => e.layer === 'A-SHEET-LINE' || e.layer === 'A-SHEET-PATT').flatMap(size);
ok(lens.some((l) => Math.abs(l - 50) < 0.01), 'the 5 m wall measures 50 mm', lens.filter((l) => l > 10).slice(0, 12));
ok(lens.some((l) => Math.abs(l - 40) < 0.01), 'the 4 m wall measures 40 mm (1:100)', lens);
ok(lens.some((l) => Math.abs(l - 60) < 0.01), 'the 3 m storey height of the section measures 60 mm (1:50)', lens);
// text: heights are paper mm, none mirrored or upside down
const txt = E.filter((e) => e.type === 'TEXT');
ok(txt.length && txt.every((e) => e.height > 0.5 && e.height < 12 && e.rotation === 0 && !e.mirror), 'text heights in mm, upright', txt.map((e) => e.height).slice(0, 5));
const numT = txt.find((e) => e.value === 'A-101');
ok(numT && Math.abs(numT.height - 18 * 2.5 / 10) < 3, 'sheet number height', numT?.height);
// DXF and DWG read back
const dxf = PC.cadFile(model, 'dxf'), dwg = PC.cadFile(model, 'dwg');
const rd = readDxf(new TextDecoder().decode(dxf.bytes)), rw = readDwg(dwg.bytes);
const cnt = (r) => { const o = {}; for (const e of (r.entities || r.blocks.find((b) => b.name === '*Model_Space').entities)) { const t = ({ lwpolyline: 'poly', poly: 'poly' })[String(e.type).toLowerCase()] || String(e.type).toLowerCase(); o[t] = (o[t] || 0) + 1; } return o; };
ok(JSON.stringify(cnt(rd)) === JSON.stringify(cnt(rw)) && Object.keys(cnt(rd)).length > 2, 'DXF and DWG have the same counts by type', [cnt(rd), cnt(rw)]);
ok(rd.entities.filter((e) => e.layer === 'A-ANNO-TTLB').length === T.length, 'title layer count survives the DXF', (rd.entities || []).length);
// a turned view is turned in the file
const sht = RS.composeSheet({ number: 'A-102', title: 'Turned', views: [{ kind: 'plan', ref: 'plan:1', x: 200, y: 150, ratio: 100, turn: 90 }] }, input, { paper: 'a3', units: 'mm' });
const dims = ents(PC.sheetAsCad(sht, { units: 'mm' })).filter((e) => e.layer === 'A-SHEET-PATT').map(size);
ok(dims.some(([w, h]) => Math.abs(h - 50) < 0.01 && w < 10), 'a view turned 90 degrees: the 5 m wall stands upright', dims.slice(0, 6));
// strip and library title blocks, svg
for (const [n, t] of [['strip', { name: 's', place: 'bottom', size: 18, fields: [{ key: 'client', label: 'Client' }], logo: { image: PNG, w: 200, h: 100 } }], ['built-in', null]]) {
  const m = PC.sheetAsCad(compose(t), { units: 'mm' }), te = ents(m).filter((e) => e.layer === 'A-ANNO-TTLB');
  ok(te.some((e) => e.type === 'TEXT' && e.value === 'A-101') && te.length > 4, n + ' title block written', by(te, 'type'));
}
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect x="1" y="1" width="98" height="48" fill="none" stroke="#000"/><text x="5" y="20">{{number}}</text></svg>';
const ms = compose({ name: 'Own', place: 'svg', svg });
const msm = PC.sheetAsCad(ms, { units: 'mm' });
ok(ms.items.some((i) => i.tb === 'svg') ? msm.report.counts['svg-title'] > 0 : true, 'svg design left out and counted', msm.report.counts);
ok(ents(msm).some((e) => e.layer === 'A-SHEET-LINE') && ents(msm).some((e) => e.layer === 'A-ANNO-TTLB'), 'views and border still written');
// feet and inches: inches
const mi = PC.sheetAsCad(sh, { units: 'ftin' });
ok(Math.abs(mi.header.EXTMAX.x - mi.header.EXTMIN.x - 420 / 25.4) < 1e-6 && mi.report.counts.inches === 1, 'feet and inches: written in inches, said so', mi.report.counts);
// sets keep the choice; an old set reads as true size
const SS = await import(path.join(APP, 'sheet-sets.js'));
const s1 = SS.changeSet([{ id: 'set-1', name: 'S', out: 'cad-each', sheets: ['a'] }], 'set-1', { layout: 'paper' });
ok(s1[0].layout === 'paper' && SS.cleanSets(JSON.parse(JSON.stringify(s1)))[0].layout === 'paper', 'the set keeps "as laid out"');
ok(!('layout' in SS.cleanSets([{ id: 'x', name: 'Old', out: 'cad-each', cad: 'dxf', sheets: ['a'] }])[0]) && !('layout' in SS.changeSet(s1, 'set-1', { layout: '' })[0]), 'an old set, or true size chosen again, has no layout key');
// goal 6: the true-size files are byte for byte what the committed plan-cad.js writes
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const tmp = path.join(APP, '_plan-cad-before.mjs');
try {
  fs.writeFileSync(tmp, execFileSync('git', ['-C', ROOT, 'show', 'HEAD:public_html/assets/apps/bimcraft/dev/plan-cad.js'], { encoding: 'utf8' }));
  const OLD = await import('file://' + tmp);
  const sc = { walls: [{ key: 'w', guid: 'w', poly: rect(0, 0, 5000, 200), pieces: [rect(0, 0, 5000, 200)] }], dims: [{ a: [0, 0], b: [5000, 0], off: -500, text: '5000' }], labels: [{ p: [100, -900], rot: 0, text: 'x' }] };
  const set = { plans: [{ title: 'L1', scene: sc }], elevations: [], sections: [{ title: 'S', view }] };
  let same = true;
  for (const f of ['dxf', 'dwg']) {
    const a = PC.cadFile(PC.setCad(set, { units: 'mm' }), f).bytes, b = OLD.cadFile(OLD.setCad(set, { units: 'mm' }), f).bytes;
    same = same && a.length === b.length && (f === 'dwg' || Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0);   // a DWG carries a stamp and ids that differ run to run, even for one writer: its size must match
    const a2 = PC.cadFile(PC.planCad(sc, { units: 'mm', ratio: 100 }), f).bytes, b2 = OLD.cadFile(OLD.planCad(sc, { units: 'mm', ratio: 100 }), f).bytes;
    same = same && a2.length === b2.length && (f === 'dwg' || Buffer.compare(Buffer.from(a2), Buffer.from(b2)) === 0);
  }
  ok(same, 'true size: DXF and DWG of a set and of a plan are byte for byte the committed ones (a DWG: the same size, its stamp differs every run)');
} catch (e) { ok(false, 'byte guard could not run', String(e.message)); } finally { fs.rmSync(tmp, { force: true }); }
console.log(`\n${good} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);

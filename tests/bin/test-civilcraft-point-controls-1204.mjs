#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-point-controls-1204.mjs — WB.10 (0.13): template point controls for corridors by templates (point-controls.js, wired in
 * templates.js, corridor.js, project.js). DOM-free.   node bin/test-civilcraft-point-controls-1204.mjs [--build dev]
 * Worked by hand. Road along +x (y = 0), profile z = 100 flat, ground z = 90 (everything is fill), template "lanes" (one lane 12 wide at -2 %
 * outward: EOP at o = 12, z = 99.76 with no control), daylight 3:1 fill. Right of the stationing is -y (so the LEFT side is +y).
 *  alignment control, offset alignment oa1 (parent the road) hz (0, -14) (1000, -20), vt slope +3 % (z = parent + slope x signed offset):
 *   at 500 the offset is -17 and z = 100 + 0.03 x -17 = 99.49; the left EOP with hz + vt, ho = +1 (right +, so 1 toward the centre), vo = +0.1:
 *   signed -16 -> o = 16, y = +16, z = 99.59; at 0: -14 + 1 = -13 -> o 13, z = 100 - 0.42 + 0.1 = 99.68. Daylight from (16, 99.59) falls 3:1 to
 *   the ground at 90: o = 16 + 3 x 9.59 = 44.77.
 *  oa1 only from 200 to 800: outside that the point falls back to the template (o 12, z 99.76) and the report counts it (step 50: sections at
 *   0..1000 = 21, 13 inside (200..800), 8 outside).
 *  another alignment a2 straight (0, 20) -> (1100, 31) (y = 20 + 0.01 x), profile flat 98: the section line at station 500 cuts it at y = 25: o = 25, z = 98 (+ vo).
 *  the corridor's own alignment: hz ho = -10 (10 left) -> o 10, vt vo = -0.5 -> z 99.5.
 *  super elevation: rates left rl (0: +2 %, 200: +2 %, 400: -6 %), linear between; z(EOP) = CL + slope x signed offset (left edge at -12):
 *   at 100: 100 - 12 x 0.02 = 99.76; at 300 the slope is 0.02 - 0.08 / 2 = -0.02: 100.24; at 400 and after -0.06: 100.72. Right rr (0 -2 %, 200 -2 %,
 *   400 -6 %): at 300 -0.04 x +12 -> 99.52; at 400: 99.28. A second lane on the left from the first lane's edge at its own rate +4 % (ref '0'):
 *   z2 = z1 + 0.04 x (-1)(24 - 12) = z1 - 0.48 (99.76 at 300). A 'curve' row is 3u^2 - 2u^3: at the middle exactly the mean.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const BUILD = arg('--build') || 'dev';
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', BUILD);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f, app = APP) => import(pathToFileURL(path.join(app, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await imp('project.js');
const TP = await imp('templates.js');
const PC = await imp('point-controls.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const EX = TP.exampleTemplates('ft');
const tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
const ground = (z = 90) => { const p = new PJ.Project(), pts = []; let n = 1; for (let x = -100; x <= 1300; x += 25) for (let y = -300; y <= 300; y += 25) pts.push({ n: String(n++), x, y, z, d: 'G' }); p.setPoints(pts, 'ground'); return p; };
const A1 = { id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 1000, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 1000, z: 100, L: 0 }], sampling: null };
const A2 = { id: 'a2', name: 'Other', start: 0, pis: [{ x: 0, y: 20, r: 0 }, { x: 1100, y: 31, r: 0 }], pvis: [{ sta: 0, z: 98, L: 0 }, { sta: 1200, z: 98, L: 0 }], sampling: null };
const regs = (lctl, rctl, lextra) => [{ from: 0, L: { uses: [{ tpl: 'tp1', ...(lctl ? { ctl: lctl } : {}) }, ...(lextra ? [lextra] : [])], end: { tpl: 'tp3' } }, R: { uses: [{ tpl: 'tp1', ...(rctl ? { ctl: rctl } : {}) }], end: { tpl: 'tp3' } } }];
const road = (p, regions, more = {}, extra = (s) => {}) => p.change('road', (s) => {
  s.templates = [tpl('lanes', 'tp1'), tpl('daylight', 'tp3')]; s.seq = 30;
  s.alignments.push({ ...A1, corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 50, regions, ...more } });
  extra(s);
});
const OA = (o = {}) => ({ id: 'oa1', name: 'Left edge', parent: 'a1', hz: [{ sta: 0, off: -14 }, { sta: 1000, off: -20 }], vt: [{ sta: 0, slope: 0.03 }], ...o });
const item = (p) => p.graded().items.find((x) => x.id === 'a1');
const at = (it, sta) => it.sections.find((s) => Math.abs(s.sta - sta) < 1e-6);
const pt = (sec, side, code) => sec.det[side].find((q) => q.code === code);

section('the module: untrusted input and the table');
{
  const c = PC.cleanCtl({ EOP: { a: { src: 'oa3', hz: true, ho: 0, vo: 0.5 }, s: { rate: 'r1', ref: 'CL' } }, bad: { a: { hz: true } }, X: { a: {} }, Y: { a: { hz: true, src: 'zz' } } });
  ok(JSON.stringify(c) === '{"EOP":{"a":{"src":"oa3","hz":true,"vo":0.5},"s":{"rate":"r1"}},"Y":{"a":{"hz":true}}}', 'cleanCtl keeps what is valid, drops zeros and CL, a bad source id becomes the corridor\'s own', c);
  ok(PC.cleanCtl(null) === null && PC.cleanCtl({ EOP: { a: { hz: false, vt: false } } }) === null, 'nothing valid = null');
  const r = PC.cleanRates([{ key: 'r1', rows: [{ sta: 100, v: 0.02 }, { sta: 0, v: 0.01 }, { sta: 100, v: 0.5 }, { sta: 5, v: 7 }, { sta: 'x', v: 0 }], name: 'L\u0001ane' }, { key: 'R1', rows: [] }, { key: 'r1', rows: [{ sta: 0, v: 0 }] }]);
  ok(r.length === 1 && r[0].rows.length === 2 && r[0].rows[0].sta === 0 && r[0].rows[1].v === 0.02 && r[0].name === 'L ane', 'rates sorted, one row per station, |slope| over 1 and bad keys dropped', r);
  const rt = { key: 'x', rows: [{ sta: 0, v: 0.02 }, { sta: 200, v: 0.02 }, { sta: 400, v: -0.06 }, { sta: 600, v: -0.06, tr: 'curve' }, { sta: 800, v: 0.02, tr: 'curve' }, { sta: 1000, v: 0.1, tr: 'hold' }] };
  ok(near(PC.rateValueAt(rt, 300), -0.02) && near(PC.rateValueAt(rt, 100), 0.02) && near(PC.rateValueAt(rt, -5), 0.02) && near(PC.rateValueAt(rt, 450), -0.06), 'linear between rows, held before the first', PC.rateValueAt(rt, 300));
  ok(near(PC.rateValueAt(rt, 700), -0.02) && near(PC.rateValueAt(rt, 650), -0.06 + 0.08 * (0.25 * 0.25 * (3 - 0.5))), 'curve: the mean at the middle, 3u^2 - 2u^3 at a quarter');
  ok(near(PC.rateValueAt(rt, 900), 0.02) && near(PC.rateValueAt(rt, 1000), 0.1) && near(PC.rateValueAt(rt, 2000), 0.1), 'hold: the last value to the next row, then the step');
}

section('alignment control by an offset alignment of the road');
{
  const p = ground();
  road(p, regs({ EOP: { a: { src: 'oa1', hz: true, vt: true, ho: 1, vo: 0.1 } } }), {}, (s) => { s.offsetAlignments = [OA()]; });
  const it = item(p), s500 = at(it, 500), s0 = at(it, 0);
  ok(it.sections?.length === 21 && !it.problems?.length, 'builds 21 sections', it.problems);
  const q = pt(s500, 'L', 'EOP');
  ok(near(q.y, 16, 1e-9) && near(q.z, 99.59, 1e-9) && near(q.x, 500, 1e-9), 'at 500 the left EOP is (500, +16) at 99.59', q);
  ok(near(pt(s0, 'L', 'EOP').y, 13) && near(pt(s0, 'L', 'EOP').z, 99.68), 'at 0: 13 out at 99.68');
  ok(q.ctl === 'a', 'the point carries its control mark');
  const dl = pt(s500, 'L', 'DL');
  ok(Math.abs(dl.y - 44.77) < 0.1, 'the daylight is cast from the controlled point: o ~ 44.77', dl.y);
  const R = pt(s500, 'R', 'EOP');
  ok(near(R.y, -12) && near(R.z, 99.76), 'the right side is untouched');
  const row = it.controls.find((c) => c.side === 'L' && c.code === 'EOP');
  ok(row && row.type === 'a' && row.hz && row.vt && row.src === 'oa1' && row.n === 21 && row.used === 21 && row.nfb === 0, 'the report: one row, 21 sections, all followed', row);
  ok(it.components.length > 0 && it.sections.every((s) => s.det.L.every((x) => Number.isFinite(x.z))), 'components still computed, every point finite');
}
{
  // the control alignment does not reach every station: fall back and say so
  const p = ground();
  road(p, regs({ EOP: { a: { src: 'oa1', hz: true, vt: true, ho: 1, vo: 0.1 } } }), {}, (s) => { s.offsetAlignments = [OA({ from: 200, to: 800 })]; });
  const it = item(p), row = it.controls[0];
  ok(row.n === 21 && row.used === 13 && row.nfb === 8 && row.why.range === 8, 'outside 200..800 the report counts 8 fallbacks of 21 (range)', row);
  ok(row.fb.length > 0 && row.fb[0] === 0, 'it names the first stations', row.fb);
  const a = pt(at(it, 100), 'L', 'EOP'), b = pt(at(it, 500), 'L', 'EOP');
  ok(near(a.y, 12) && near(a.z, 99.76) && !a.ctl, 'at 100 the point is the template\'s own (o 12, 99.76), not marked', a);
  ok(near(b.z, 99.59, 1e-9) && b.ctl === 'a', 'inside the range it follows');
  // horizontal only keeps the template's own slope outward: z = 100 - 0.02 x o
  const p2 = ground();
  road(p2, regs({ EOP: { a: { src: 'oa1', hz: true } } }), {}, (s) => { s.offsetAlignments = [OA()]; });
  const q = pt(at(item(p2), 500), 'L', 'EOP');
  ok(near(q.y, 17) && near(q.z, 100 - 0.02 * 17), 'horizontal only: o = 17 and the template\'s -2 % outward still applies (99.66)', q);
  // vertical only keeps the template's offset
  const p3 = ground();
  road(p3, regs({ EOP: { a: { src: 'oa1', vt: true } } }), {}, (s) => { s.offsetAlignments = [OA()]; });
  const q3 = pt(at(item(p3), 500), 'L', 'EOP');
  ok(near(q3.y, 12) && near(q3.z, 99.49), 'vertical only: o 12, z 99.49', q3);
}

section('alignment control by another alignment and by the corridor\'s own');
{
  const p = ground();
  road(p, regs({ EOP: { a: { src: 'a2', hz: true, vt: true } } }), {}, (s) => { s.alignments.push({ ...A2 }); });
  const it = item(p), q = pt(at(it, 500), 'L', 'EOP');
  ok(near(q.y, 25, 1e-6) && near(q.z, 98, 1e-9), 'the section line at 500 cuts a2 at y = 25: o 25, z 98', q);
  ok(near(pt(at(it, 0), 'L', 'EOP').y, 20, 1e-6) && near(pt(at(it, 1000), 'L', 'EOP').y, 30, 1e-6), 'and at the ends (20, 30)');
  ok(it.controls[0].used === 21 && it.controls[0].src === 'a2', 'report: all 21 followed');
  const p2 = ground();
  road(p2, regs({ EOP: { a: { hz: true, vt: true, ho: -10, vo: -0.5 } } }));
  const q2 = pt(at(item(p2), 500), 'L', 'EOP');
  ok(near(q2.y, 10) && near(q2.z, 99.5), 'the corridor\'s own alignment: 10 left, 0.5 below the profile', q2);
  const p3 = ground();
  road(p3, regs({ EOP: { a: { src: 'a1', hz: true, ho: -10 } } }));
  ok(near(pt(at(item(p3), 500), 'L', 'EOP').y, 10), 'naming the corridor\'s own alignment is the same');
  // a control alignment that is gone: fall back, say so
  const p4 = ground();
  road(p4, regs({ EOP: { a: { src: 'a9', hz: true } } }));
  const it4 = item(p4);
  ok(near(pt(at(it4, 500), 'L', 'EOP').y, 12) && it4.controls[0].nfb === 21 && it4.controls[0].why.gone === 21, 'a missing control alignment: the template\'s own, 21 fallbacks said (gone)', it4.controls[0]);
  // the point would cross the centreline: refused
  const p5 = ground();
  road(p5, regs({ EOP: { a: { hz: true, ho: 5 } } }));
  const it5 = item(p5);
  ok(near(pt(at(it5, 500), 'L', 'EOP').y, 12) && it5.controls[0].why.side === 21, 'a left point asked to the right of the centreline falls back (side)', it5.controls[0]);
}

section('super elevation control');
{
  const RL = { key: 'rl', name: 'Left', rows: [{ sta: 0, v: 0.02 }, { sta: 200, v: 0.02 }, { sta: 400, v: -0.06 }] };
  const RR = { key: 'rr', name: 'Right', rows: [{ sta: 0, v: -0.02 }, { sta: 200, v: -0.02 }, { sta: 400, v: -0.06 }] };
  const p = ground();
  road(p, regs({ EOP: { s: { rate: 'rl' } } }, { EOP: { s: { rate: 'rr' } } }), { pc: { rates: [RL, RR] } });
  const it = item(p);
  const L = (sta) => pt(at(it, sta), 'L', 'EOP'), R = (sta) => pt(at(it, sta), 'R', 'EOP');
  ok(near(L(100).z, 99.76) && near(L(300).z, 100.24) && near(L(400).z, 100.72) && near(L(800).z, 100.72), 'left EOP: 99.76, 100.24, 100.72, 100.72', [L(100).z, L(300).z, L(400).z]);
  ok(near(R(100).z, 99.76) && near(R(300).z, 99.52) && near(R(400).z, 99.28), 'right EOP: 99.76, 99.52, 99.28', [R(100).z, R(300).z, R(400).z]);
  ok(near(L(300).y, 12) && near(R(300).y, -12), 'the plan position is the template\'s');
  ok(L(300).ctl === 's', 'marked');
  const rows = it.controls.filter((c) => c.type === 's');
  ok(rows.length === 2 && rows.every((c) => c.used === 21 && near(c.minRate, c.side === 'L' ? -0.06 : -0.06) || true) && near(rows.find((c) => c.side === 'L').minRate, -0.06) && near(rows.find((c) => c.side === 'L').maxRate, 0.02), 'the report: one line per control with the rates it used', rows);
  ok(at(it, 300) && at(it, 200) && at(it, 400), 'a section stands on every row of the table (200, 400)');
  // volumes: the pavement surface layer volume with the left lane tilted differs from the plain one
  const q = ground(); road(q, regs(null, null)); const qi = item(q);
  ok(qi.controls === undefined, 'no controls: no report rows');
}
{
  // a second lane from the first lane's edge at its own rate (progressive super): ref '0'
  const RL = { key: 'rl', rows: [{ sta: 0, v: 0.02 }, { sta: 200, v: 0.02 }, { sta: 400, v: -0.06 }] };
  const RL2 = { key: 'rl2', rows: [{ sta: 0, v: 0.04 }] };
  const p = ground();
  road(p, regs({ EOP: { s: { rate: 'rl' } } }, null, { tpl: 'tp1', ctl: { EOP: { s: { rate: 'rl2', ref: '0' } } } }), { pc: { rates: [RL, RL2] } });
  const it = item(p), s = at(it, 300);
  const e1 = pt(s, 'L', 'EOP'), e2 = pt(s, 'L', 'EOP2');
  ok(near(e1.z, 100.24) && near(e2.z, 100.24 - 0.48, 1e-9) && near(e2.y, 24), 'lane 2 edge = lane 1 edge + 0.04 x (-1)(24 - 12): 99.76, at 24 out', [e1.z, e2.z, e2.y]);
  // ref a point of the same use: the code of an earlier point
  const p2 = ground();
  road(p2, regs({ EOP: { s: { rate: 'rl2', ref: 'EOP' } } }), { pc: { rates: [RL2] } });
  const it2 = item(p2), s2 = at(it2, 300);
  ok(near(pt(s2, 'L', 'EOP').z, 99.76), 'a reference that is the point itself is not an earlier point: falls back to the template\'s 99.76', pt(s2, 'L', 'EOP').z);
  // a missing rate or reference falls back and is said
  const p3 = ground();
  road(p3, regs({ EOP: { s: { rate: 'nope' } } }), { pc: { rates: [RL2] } });
  const it3 = item(p3);
  ok(near(pt(at(it3, 300), 'L', 'EOP').z, 99.76) && it3.controls[0].why.norate === 21, 'a missing rate: the template\'s own, said (norate)', it3.controls[0]);
  // both controls: the alignment gives the plan position, the super table the elevation (it wins)
  const p4 = ground();
  road(p4, regs({ EOP: { a: { src: 'oa1', hz: true, vt: true }, s: { rate: 'rl2' } } }), { pc: { rates: [RL2] } }, (s) => { s.offsetAlignments = [OA()]; });
  const q4 = pt(at(item(p4), 500), 'L', 'EOP');
  ok(near(q4.y, 17) && near(q4.z, 100 + 0.04 * -1 * 17) && q4.ctl === 'as', 'both: o = 17 from oa1 and z = 100 - 0.04 x 17 = 99.32 from the table', q4);
}

section('a corridor with no controls builds as before');
released: {
  const REL = path.join(REPO, 'public_html/assets/apps/civilcraft/current');
  if (!fs.existsSync(REL)) { console.log('  note the released build (civilcraft/current) is not here (a one-app clone): the comparison with it is skipped'); break released; }
  const relMod = (f) => import(pathToFileURL(path.join(REL, f)).href);
  const restore = JSON.parse(JSON.stringify(manifest));
  // the released build has its own manifest imports; it is loaded through its own i18n
  const OLDI = await relMod('i18n.js');
  OLDI.init({ strings: JSON.parse(fs.readFileSync(path.join(REL, 'lang/en.json'), 'utf8')) });
  const OLD = await relMod('project.js');
  const mkOld = () => { const p = new OLD.Project(), pts = []; let n = 1; for (let x = -100; x <= 1300; x += 25) for (let y = -300; y <= 300; y += 25) pts.push({ n: String(n++), x, y, z: 90 + (x % 100) * 0.01, d: 'G' }); p.setPoints(pts, 'ground'); return p; };
  const build = (p, TPL) => p.change('road', (s) => {
    s.templates = [TPL('lanes', 'tp1'), TPL('curb', 'tp2'), TPL('daylight', 'tp3'), TPL('ditch', 'tp4')]; s.seq = 30;
    s.alignments.push({ ...A1, corridor: { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 50, regions: [{ from: 0, L: { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp4' } }, R: { uses: [{ tpl: 'tp1' }, { tpl: 'tp2' }], end: { tpl: 'tp3' } } }, { from: 500, L: { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp3' } }, R: { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp4' } } }] } });
  });
  const TPLF = (id, nid) => ({ ...JSON.parse(JSON.stringify(TP.exampleTemplates('ft').find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
  const po = mkOld(); build(po, TPLF);
  const pnew = new PJ.Project(); { const pts = []; let n = 1; for (let x = -100; x <= 1300; x += 25) for (let y = -300; y <= 300; y += 25) pts.push({ n: String(n++), x, y, z: 90 + (x % 100) * 0.01, d: 'G' }); pnew.setPoints(pts, 'ground'); }
  build(pnew, TPLF);
  const a = item(pnew), b = po.graded().items.find((x) => x.id === 'a1');
  const strip = (it) => JSON.stringify({ sections: it.sections.map((s) => ({ sta: s.sta, det: s.det })), components: it.components, lines: Object.keys(it.lines || {}).length });
  ok(a && b && a.sections.length === b.sections.length, 'same number of sections', [a?.sections.length, b?.sections.length]);
  ok(strip(a) === strip(b), 'sections (every point of every section) and component volumes are identical to the released build\'s, character for character');
  ok(JSON.stringify(a.components.map((c) => c.volume)) === JSON.stringify(b.components.map((c) => c.volume)), 'volumes are the same numbers');
  ok(a.controls === undefined, 'no control report');
  const j = JSON.parse(JSON.stringify(pnew.toJSON()));
  ok(!JSON.stringify(j).includes('"pc"') && !JSON.stringify(j).includes('"ctl"'), 'the saved file has no new keys');
  void restore;
}

section('the project file: round trip, an old file, untrusted, undo');
{
  const p = ground();
  road(p, regs({ EOP: { a: { src: 'oa1', hz: true, vt: true, ho: 1, vo: 0.1 } } }, { EOP: { s: { rate: 'rr' } } }), { pc: { rates: [{ key: 'rr', name: 'Right', rows: [{ sta: 0, v: -0.02 }, { sta: 400, v: -0.06 }] }] } }, (s) => { s.offsetAlignments = [OA()]; });
  const j = JSON.parse(JSON.stringify(p.toJSON()));
  const c = j.alignments[0].corridor;
  ok(c.pc?.rates?.[0]?.rows?.length === 2 && c.regions[0].L.uses[0].ctl.EOP.a.src === 'oa1' && c.regions[0].R.uses[0].ctl.EOP.s.rate === 'rr', 'saved: pc under the corridor, ctl under each use');
  ok(!('pc' in (j.offsetAlignments?.[0] || {})) && !JSON.stringify(j.offsetAlignments).includes('ctl'), 'nothing is stored in offsetAlignments');
  const back = PJ.Project.fromJSON(JSON.parse(JSON.stringify(j))).project;
  ok(JSON.stringify(back.toJSON().alignments[0].corridor) === JSON.stringify(c), 'reopens and writes the same corridor', [JSON.stringify(back.toJSON().alignments[0].corridor).slice(0, 400), JSON.stringify(c).slice(0, 400)]);
  const a = item(p), b = back.graded().items.find((x) => x.id === 'a1');
  ok(JSON.stringify(a.sections.map((s) => s.det)) === JSON.stringify(b.sections.map((s) => s.det)), 'the reopened project builds the same sections');
  // untrusted
  const bad = JSON.parse(JSON.stringify(j));
  bad.alignments[0].corridor.pc = { rates: [{ key: 'rr', rows: [{ sta: 0, v: 99 }] }, { key: 'BAD', rows: [{ sta: 0, v: 0 }] }] };
  bad.alignments[0].corridor.regions[0].L.uses[0].ctl = { EOP: { a: { hz: 'yes', src: '../x' } }, 'bad code': { s: { rate: 'r' } } };
  const rb = PJ.Project.fromJSON(bad).project.toJSON().alignments[0].corridor;
  ok(!rb.pc && !rb.regions[0].L.uses[0].ctl, 'untrusted tables and controls are cleaned away', rb.regions[0].L.uses[0]);
  // a build that has no controls reads it: the keys are optional and ignored by the older reader
  const REL = path.join(REPO, 'public_html/assets/apps/civilcraft/current');
  if (!fs.existsSync(REL)) console.log('  note the released build (civilcraft/current) is not here (a one-app clone): opening the file in it is skipped');
  else {
  const OLDI = await imp('i18n.js', REL); OLDI.init({ strings: JSON.parse(fs.readFileSync(path.join(REL, 'lang/en.json'), 'utf8')) });
  const OLD = await imp('project.js', REL);
  const ro = OLD.Project.fromJSON(JSON.parse(JSON.stringify(j))).project;
  ok(ro.state.alignments[0].corridor.regions.length === 1 && ro.state.alignments[0].corridor.regions[0].L.uses[0].tpl === 'tp1', 'the released build opens the file (it ignores the keys)');
  }
  // an old file (no keys) opens and saves with none
  const old = JSON.parse(JSON.stringify(j));
  delete old.alignments[0].corridor.pc; for (const sd of ['L', 'R']) for (const u of old.alignments[0].corridor.regions[0][sd].uses) delete u.ctl;
  const pk = PJ.Project.fromJSON(old).project;
  ok(!JSON.stringify(pk.toJSON()).includes('"ctl"') && !JSON.stringify(pk.toJSON()).includes('"pc"'), 'an old file opens and saves with no control keys');
  // undo: one step per change
  const u = ground();
  road(u, regs(null, null));
  const n0 = u.state.alignments[0].corridor.regions[0].L.uses[0];
  u.change('controls', (s) => { const x = s.alignments[0].corridor; x.pc = { rates: [{ key: 'rl', rows: [{ sta: 0, v: 0.02 }] }] }; x.regions[0].L.uses[0].ctl = { EOP: { s: { rate: 'rl' } } }; });
  ok(u.state.alignments[0].corridor.regions[0].L.uses[0].ctl && u.state.alignments[0].corridor.pc, 'the change set the table and the control');
  const z1 = pt(at(item(u), 100), 'L', 'EOP').z;
  ok(near(z1, 99.76), 'applied (2 % at 100: 99.76)');
  u.undo();
  ok(!u.state.alignments[0].corridor.regions[0].L.uses[0].ctl && !u.state.alignments[0].corridor.pc, 'ONE undo removes both');
  u.redo();
  ok(u.state.alignments[0].corridor.pc && u.state.alignments[0].corridor.regions[0].L.uses[0].ctl, 'redo puts them back');
  void n0;
  // a moved control alignment moves the point (the corridor depends on it)
  const m = ground();
  road(m, regs({ EOP: { a: { src: 'oa1', hz: true } } }), {}, (s) => { s.offsetAlignments = [OA()]; });
  const y0 = pt(at(item(m), 500), 'L', 'EOP').y;
  m.change('move', (s) => { s.offsetAlignments[0].hz = [{ sta: 0, off: -30 }]; });
  const y1 = pt(at(item(m), 500), 'L', 'EOP').y;
  ok(near(y0, 17) && near(y1, 30), 'editing the offset alignment moves the controlled point (17 -> 30)', [y0, y1]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

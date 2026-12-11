#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-target-pick-1209.mjs — #2598 (2026-12-09): alignments and offset alignments as corridor targets (WL.25 list and template point targets),
 * the nearest-line pick behind the Pick button, and the size of the target list on a project with thousands of feature lines. DOM-free.
 *   node bin/test-civilcraft-target-pick-1209.mjs [--build dev]
 * Worked by hand. Flat ground z 100, road a1 east along y = 0 at z 100 (lane 12 at 2 %, shoulder 4 at 4 %); right edge of pavement at y = -12.
 *  a2: a line along y = -20 with a profile at z 101: width target on the right lane -> edge at y = -20 (z = 100 - 20 x 0.02 = 99.6); elevation target -> edge z 101 at y = -12.
 *  a3: y = -20 with NO profile: width works, elevation is not set (found 0, noz = 17) and the edge keeps its own 99.76.
 *  oa1: offset alignment of a1 at 18 right (offset +18, -18 on the right is y = -18): width target -> edge at y = -18; its elevation is a1's profile + slope x offset (profile flat: z 100, no cross slope) -> 100.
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
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await imp('project.js'), CO = await imp('corridor.js'), TP = await imp('templates.js');
const TL = await imp('target-lines.js'), TU = await imp('targets-ui.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, e = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const head = (s) => console.log('\n' + s);

const asm = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 25 };
const line = (id, name, y, z, extra = {}) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 400, y, r: 0 }], pvis: z === null ? [] : [{ sta: 0, z, L: 0 }, { sta: 400, z, L: 0 }], sampling: null, corridor: null, ...extra });
function site() {
  const p = new PJ.Project(), pts = []; let n = 1;
  for (let x = -100; x <= 500; x += 50) for (let y = -150; y <= 150; y += 50) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'flat');
  p.change('roads', (s) => {
    s.alignments.push({ ...line('a1', 'Main', 0, 100), corridor: { ...asm } }, line('a2', 'Edge', -20, 101), line('a3', 'Plain', -20, null));
    s.offsetAlignments = [{ id: 'oa1', name: 'Right 18', parent: 'a1', hz: [{ sta: 0, off: 18 }, { sta: 400, off: 18 }] }];
    s.features = [];
  });
  return p;
}
const item = (p) => p.graded().items.find((x) => x.id === 'a1');
const setT = (p, targets) => p.change('t', (s) => { s.alignments[0].corridor.targets = CO.cleanTargets(targets); });
const R = (what, from, part = 'eop') => ({ side: 'R', what, part, from });

head('untrusted target records');
{
  const c = CO.cleanTargets([R('width', { kind: 'alignment', id: 'a2' }), R('elev', { kind: 'alignment', id: 'a2"><' }), { ...R('width', { kind: 'offset', id: 'oa1' }), part: 'sh' }, R('elev', { kind: 'offset', id: 'a1' }), { ...R('elev', { kind: 'offset', id: 'oa7' }), part: 'sh' }]);
  ok(c.length === 3 && c[0].from.kind === 'alignment' && c[1].from.kind === 'offset' && c[2].from.id === 'oa7', 'alignment a<n> and offset oa<n> are kept; other ids and an offset named with an alignment id are dropped', c);
  const u = TP.cleanUse({ tpl: 't1', targets: { EOP: { kind: 'alignment', id: 'a2' }, X: { kind: 'offset', id: 'oa2' }, Y: { kind: 'alignment', id: 'oa2' }, Z: { kind: 'offset', id: 'a2' } } }, new Set(['t1']));
  ok(Object.keys(u.targets).sort().join() === 'EOP,X' && u.targets.EOP.kind === 'alignment' && u.targets.X.kind === 'offset', 'a template use keeps the same two kinds and no others', u);
  ok(CO.cleanTargets([R('width', { kind: 'feature', id: 'f1' })])[0].from.kind === 'feature', 'feature targets unchanged');
}

head('an alignment with a profile: width and elevation');
{
  const p = site(), base = JSON.stringify(item(p).sections.map((s) => [s.R, s.L]));
  setT(p, [R('width', { kind: 'alignment', id: 'a2' })]);
  let it = item(p);
  ok(it.sections.every((s) => near(s.R[1].y, -20)) && it.sections.every((s) => near(s.R[1].z, 100 - 20 * 0.02)), 'width: the right edge is on the line (y = -20), the lane keeps its 2 % (99.60)');
  ok(it.targets[0].found === 17 && it.targets[0].of === 17 && !it.targets[0].noz, 'found at 17 of 17 sections');
  ok(it.sections.every((s) => near(s.L[1].y, 12) && near(s.L[1].z, 99.76)), 'the left side never moves');
  setT(p, [R('elev', { kind: 'alignment', id: 'a2' })]);
  it = item(p);
  ok(it.sections.every((s) => near(s.R[1].z, 101) && near(s.R[1].y, -12)), 'elevation: the edge takes the profile elevation (101) at its own offset');
  setT(p, []);
  ok(JSON.stringify(item(p).sections.map((s) => [s.R, s.L])) === base, 'no targets: the same sections as before (byte for byte)');
}

head('an alignment without a profile: position only');
{
  const p = site();
  setT(p, [R('width', { kind: 'alignment', id: 'a3' }), R('elev', { kind: 'alignment', id: 'a3' }, 'sh')]);
  const it = item(p), w = it.targets[0], e = it.targets[1];
  ok(w.found === 17 && it.sections.every((s) => near(s.R[1].y, -20)), 'width works without a profile');
  ok(e.found === 0 && e.of === 17 && e.noz === 17, 'elevation is not set anywhere and is counted (noz 17)', e);
  ok(it.sections.every((s) => Number.isFinite(s.R[2].z) && near(s.R[2].z, s.R[1].z - 0.04 * (Math.abs(s.R[2].y - s.R[1].y)), 1e-9)), 'the shoulder runs on from the edge at its own 4 %: no NaN reaches the section')
  ok(it.sections.every((s) => Object.values(s).flat().every((v) => !v || typeof v !== 'object' || !('z' in v) || Number.isFinite(v.z))), 'every point of every section is finite');
}

head('an offset alignment');
{
  const p = site();
  setT(p, [R('width', { kind: 'offset', id: 'oa1' }), R('elev', { kind: 'offset', id: 'oa1' })]);
  const it = item(p);
  ok(it.sections.every((s) => near(s.R[1].y, -18, 1e-6)), 'width: the edge is on the offset alignment (y = -18)', it.sections[3].R[1]);
  ok(it.sections.every((s) => near(s.R[1].z, 100, 1e-6)), 'elevation: its profile elevation (the parent flat 100)', it.sections[3].R[1]);
  ok(it.targets.every((g) => g.found === 17), 'found at every section');
}

head('a target that is deleted later');
{
  const p = site();
  setT(p, [R('width', { kind: 'alignment', id: 'a2' }), R('elev', { kind: 'offset', id: 'oa1' }, 'sh')]);
  p.change('del', (s) => { s.alignments = s.alignments.filter((a) => a.id !== 'a2'); s.offsetAlignments = []; });
  const it = item(p);
  ok(!it.problems.length && it.sections.length === 17, 'the corridor still builds');
  ok(it.sections.every((s) => near(s.R[1].y, -12) && near(s.R[1].z, 99.76)), 'it falls back to the assembly\'s own values');
  ok(it.targets.every((g) => g.missing), 'both targets are reported missing');
  const back = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(back.state.alignments[0].corridor.targets.length === 2, 'the project file keeps the stale targets (so Undo and a re-draw bring them back)');
}

head('the graded surface follows the target alignment');
{
  const p = site();
  setT(p, [R('width', { kind: 'alignment', id: 'a2' })]);
  const y0 = item(p).sections[2].R[1].y;
  p.change('move', (s) => { for (const q of s.alignments.find((a) => a.id === 'a2').pis) q.y = -30; });
  ok(near(y0, -20) && near(item(p).sections[2].R[1].y, -30), 'moving the target alignment moves the road edge (the cache is dropped)', item(p).sections[2].R[1].y);
  const pvi0 = item(p).sections.length;
  p.change('prof', (s) => { const a = s.alignments.find((x) => x.id === 'a2'); a.pvis = [{ sta: 0, z: 103, L: 0 }, { sta: 400, z: 103, L: 0 }]; s.alignments[0].corridor.targets = CO.cleanTargets([R('elev', { kind: 'alignment', id: 'a2' })]); });
  const z1 = item(p).sections[2].R[1].z;
  p.change('prof2', (s) => { s.alignments.find((x) => x.id === 'a2').pvis = [{ sta: 0, z: 104, L: 0 }, { sta: 400, z: 104, L: 0 }]; });
  ok(near(z1, 103) && near(item(p).sections[2].R[1].z, 104) && pvi0 === 17, 'a new profile on the target alignment moves the elevation');
}

head('a template point target');
{
  const EX = TP.exampleTemplates('ft'), tpl = (id, nid) => ({ ...JSON.parse(JSON.stringify(EX.find((x) => x.id === 'ex-' + id))), id: nid, source: 'project' });
  const p = new PJ.Project(), pts = []; let n = 1;
  for (let x = -100; x <= 500; x += 25) for (let y = -150; y <= 150; y += 25) pts.push({ n: String(n++), x, y, z: 90, d: 'G' });
  p.setPoints(pts, 'g');
  const reg = (from) => [{ from: 0, L: { uses: [{ tpl: 'tp1' }], end: { tpl: 'tp3' } }, R: { uses: [{ tpl: 'tp1', targets: { EOP: from } }], end: { tpl: 'tp3' } } }];
  p.change('road', (s) => {
    s.templates = [tpl('lanes', 'tp1'), tpl('daylight', 'tp3')]; s.seq = 30;
    s.alignments.push({ ...line('a1', 'Main', 0, 100), corridor: { ...asm, regions: reg({ kind: 'alignment', id: 'a2' }) } }, line('a2', 'Edge', -20, 101));
  });
  const pt = (sec, side, code) => sec.det[side].find((q) => q.code === code);
  let it = item(p);
  ok(it.sections.length > 5 && it.sections.every((s) => near(pt(s, 'R', 'EOP').y, -20)), 'template point EOP on the right is placed on the alignment (y = -20)', pt(it.sections[3], 'R', 'EOP'));
  ok(near(pt(it.sections[3], 'L', 'EOP').y, 12), 'the left side keeps the template\'s own width');
  p.change('del', (s) => { s.alignments = s.alignments.filter((a) => a.id !== 'a2'); });
  it = item(p);
  ok(!it.problems.length && it.sections.every((s) => near(pt(s, 'R', 'EOP').y, -12)), 'with the alignment deleted the point is the template\'s own (y = -12), no error');
}

head('target list and the nearest-line pick');
{
  const p = site();
  p.change('f', (s) => { s.features = [{ id: 'f1', name: 'Swale', pts: [{ x: 50, y: 60, z: 99 }, { x: 350, y: 60, z: 99 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 }]; });
  const src = TU.targetSources(p, p.state.alignments[0]);
  ok(src.map((x) => x.value).join() === 'feature:f1,alignment:a2,alignment:a3,offset:oa1', 'list: feature lines, then the other alignments (not its own), then offset alignments', src.map((x) => x.value));
  ok(/^Feature line/.test(src[0].label) && /^Alignment: Edge/.test(src[1].label) && /^Offset alignment: Right 18/.test(src[3].label), 'each is labelled by what it is', src.map((x) => x.label));
  const hit = (x, y, tol = 5, o) => TL.targetNear(p, { x, y }, tol, o);
  ok(hit(200, 62)?.from.id === 'f1' && hit(200, 62).what === 'feature', 'a click near the feature line takes it');
  ok(hit(200, -21)?.from.kind === 'alignment', 'a click near y = -20 takes an alignment (a2 or a3)');
  ok(hit(200, -17)?.from.kind === 'offset' && hit(200, -17).from.id === 'oa1', 'a click near the offset alignment takes it');
  ok(hit(200, 1)?.from.id === 'a1', 'a click on the road takes its alignment (the panel refuses its own)');
  ok(hit(200, 40) === null, 'a click in the open takes nothing (tolerance)');
  ok(hit(200, 61, 5, { kinds: ['alignment', 'offset'] }) === null, 'kinds limits what can be hit');
  ok(near(hit(200, 59.5).d, 0.5), 'the distance is returned');
}

head('2,000 feature lines: the size of the target list');
{
  const p = site();
  p.change('many', (s) => { s.features = Array.from({ length: 2000 }, (_, i) => ({ id: 'f' + (i + 1), name: 'Line ' + (i + 1), pts: [{ x: (i % 40) * 10, y: -100 + Math.floor(i / 40), z: 99 }, { x: (i % 40) * 10 + 8, y: -100 + Math.floor(i / 40), z: 99 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3 })); });
  let t0 = performance.now(); const src = TU.targetSources(p, p.state.alignments[0]); const dt = performance.now() - t0;
  console.log('       target list of 2000 features + 2 alignments + 1 offset: ' + src.length + ' entries in ' + dt.toFixed(1) + ' ms');
  ok(src.length === 2000 + 3, 'every feature line is listed');
  t0 = performance.now(); const h = TL.targetNear(p, { x: 105, y: -75 }, 3); const dn = performance.now() - t0;
  console.log('       nearest-line pick over 2000 features: ' + dn.toFixed(1) + ' ms');
  ok(h && h.what === 'feature' && dn < 2000, 'a pick finds a line in a 2,000-line project quickly (' + dn.toFixed(1) + ' ms)');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

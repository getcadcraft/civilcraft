#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-export-threads.mjs — "Cut cosmetic threads in the file" (export-threads.js): the threaded copy, the count, the refusals, the
 * clearance measured on the mesh, the open part untouched, each thread form once, and the Export on every save setting.
 *   node tools/partcraft-test/test-export-threads.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const F = await import(path.join(HERE, 'fixtures.mjs'));
const P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), S = await import(DEV + 'sketch.js');
const ET = await import(DEV + 'export-threads.js'), E = await import(DEV + 'export-on-save.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const build = (part) => K.regenerate(part, M, { checkpoints: false });
const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');

/** A 40 × 40 × 10 block with tapped M8 holes; with `boss`, a Ø10 × 20 shaft on it too, carrying a Thread feature. */
function block({ points = [[10, 20]], size = 'M8', boss = null } = {}) {
  const part = P.newPart('Block'); const b = F.blockSketch(40, 40);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
  const sk = S.newSketch(); for (const [x, y] of points) S.addPoint(sk, x, y);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'tapped', d: 8, size, threadDepth: null, through: true, csinkD: 12, csinkAngle: 90 });
  let th = null;
  if (boss) {
    const c = S.newSketch(); S.addCircle(c, [30, 20], boss.r ?? 5);
    const s3 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: c });
    P.addFeature(part, 'extrude', { sketch: s3.id, depth: 20 });
    const face = build(part).faces.find((f) => f.type === 'cylinder' && Math.abs(f.r - (boss.r ?? 5)) < 1e-3);
    th = P.addFeature(part, 'thread', { faces: [{ name: face.name, at: face.at }], ...boss.thread });
  }
  return { part, h, th, e1 };
}
/** The furthest the threaded surface reaches from the hole's own axis, among the points near it. */
const holeRadius = (regen, id) => {
  const { o, d } = regen.holeAxes.get(id)[0], p = regen.mesh.positions; let max = 0;
  for (let i = 0; i < p.length; i += 3) { const v = [p[i] - o[0], p[i + 1] - o[1], p[i + 2] - o[2]], h = v[0] * d[0] + v[1] * d[1] + v[2] * d[2], r = Math.hypot(v[0] - h * d[0], v[1] - h * d[1], v[2] - h * d[2]); if (r < 5 && r > max) max = r; }
  return max;
};

// ---- the count, the copy, the build
{
  const q = block({ boss: { thread: { size: 'M10' } } });
  const open = build(q.part);
  ok(open.results.get(q.th.id).status === 'ok' && open.results.get(q.h.id).status === 'ok', 'the part builds: ' + why(open));
  const found = ET.cosmeticThreads(q.part, open);
  ok(found.count === 2 && found.list.map((x) => x.id).join() === q.h.id + ',' + q.th.id, 'two cosmetic threads: the tapped hole and the Thread feature: ' + JSON.stringify(found));
  const before = P.toJSON(q.part), tris = open.mesh.indices.length / 3;
  const made = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.1, build });
  ok(made.cut === 2 && !made.refused.length, 'both are cut');
  ok(P.toJSON(q.part) === before && !q.h.modelled && !q.th.modelled, 'the open part is exactly as it was');
  ok(made.part !== q.part && made.part.features[0].sketch !== q.part.features[0].sketch && made.part.features.at(-1).faces !== q.th.faces, 'the copy is deep: no object is shared');
  ok(made.regen.mesh.indices.length / 3 > 4 * tris && made.regen.stats.bodies === 1, `the copy has real threads: ${made.regen.mesh.indices.length / 3} triangles against ${tris}, one body`);
  ok(made.regen.stats.volume < open.stats.volume && made.regen.stats.genus === open.stats.genus, `material is gone from the hole and the shaft, and the shape stays one solid: ${open.stats.volume.toFixed(2)} → ${made.regen.stats.volume.toFixed(2)}, genus ${open.stats.genus} → ${made.regen.stats.genus}`);
  ok(build(q.part).mesh.indices.length / 3 === tris, 'without the choice the triangle count is the same as before');
  const at0 = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0, build });
  const at2 = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.2, build });
  const r0 = holeRadius(at0.regen, q.h.id), r2 = holeRadius(at2.regen, q.h.id);
  ok(Math.abs(r0 - 4) < 0.01 && Math.abs(r2 - r0 - 0.2) < 0.01, `the hole's thread is wider by the clearance: radius ${r0.toFixed(4)} at 0, ${r2.toFixed(4)} at 0.2`);
}

// ---- the start clearance, a following hole, an equation on a clearance, modelled and suppressed threads are not counted
{
  const q = block({ points: [[10, 20], [20, 8]] });
  ok(ET.startClearance(q.part) === 0.1 && ET.startClearance({ printClearance: 0.25 }) === 0.25, "the part's Print clearance, else 0.1");
  q.h.followClearance = true;
  q.part.params = { links: [{ target: q.h.id + '.clearance', expr: '1' }, { target: q.h.id + '.d', expr: '8' }] };
  const copy = ET.threadedCopy(q.part, [q.h.id], 0.3), h = copy.features.find((f) => f.id === q.h.id);
  ok(h.modelled && h.clearance === 0.3 && !h.followClearance && copy.params.links.length === 1 && q.part.params.links.length === 2, 'the chosen clearance wins over following and over an equation, in the copy only');
  delete q.part.params;
  ok(ET.cosmeticThreads(q.part, build(q.part)).count === 2, 'a hole with two points counts two threads');
  q.h.modelled = true;
  ok(ET.cosmeticThreads(q.part).count === 0, 'a modelled thread is not cosmetic');
  delete q.h.modelled; q.h.suppressed = true;
  ok(ET.cosmeticThreads(q.part, build(q.part)).count === 0, 'a suppressed one is not counted');
}

// ---- a pattern of a tapped hole
{
  const q = block({ points: [[8, 8]] });
  P.addFeature(q.part, 'lpattern', { seeds: [q.h.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 10 });
  const open = build(q.part);
  ok(ET.cosmeticThreads(q.part, open).count === 3, `a pattern's copies are counted: ${ET.cosmeticThreads(q.part, open).count} ${why(open)}`);
}

// ---- a thread that cannot be cut is named and the others are still cut; another step that breaks stops the export
{
  const q = block({ boss: { thread: { size: 'M10' } } });
  const open = build(q.part);
  const spoil = (id) => (copy) => { const r = build(copy); if (copy.features.find((f) => f.id === id).modelled) r.results.set(id, { status: 'error', message: 'it cannot be cut.' }); return r; };
  const made = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.1, build: spoil(q.th.id) });
  ok(made.cut === 1 && made.refused.length === 1 && made.refused[0].id === q.th.id && made.refused[0].name === q.th.name && !made.part.features.find((f) => f.id === q.th.id).modelled,
    'the refused thread is named and left cosmetic; the hole is cut: ' + JSON.stringify(made.refused));
  let said = '';
  try { await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.1, build: (copy) => { const r = build(copy); r.results.set(q.e1.id, { status: 'error', message: 'no.' }); return r; } }); } catch (e) { said = e instanceof ET.ThreadExportError ? e.message : ''; }
  ok(said.includes(q.e1.name) && /no file was written/.test(said), 'a later step that no longer builds fails the export in words: ' + said);
}

// ---- each form once: tapered pipe, several starts, a relief groove, trapezoidal, a square thread
for (const [name, r, thread] of [['NPT (tapered)', 6.7, { form: 'npt', size: 'auto' }], ['two starts', 5, { size: 'M10', starts: 2 }], ['relief groove', 5, { size: 'M10', relief: {} }], ['trapezoidal', 5, { form: 'tr', size: 'auto' }], ['square', 5, { form: 'sq' }]]) {
  const q = block({ boss: { r, thread } });
  const open = build(q.part);
  if (open.results.get(q.th.id).status !== 'ok') { ok(false, name + ' does not build cosmetic: ' + why(open)); continue; }
  const made = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.1, build });
  ok(made.cut === 2 && !made.refused.length && made.regen.stats.bodies === 1 && made.regen.stats.volume < open.stats.volume, `${name}: cut (${made.regen.mesh.indices.length / 3} triangles) ${JSON.stringify(made.refused)}`);
}
{
  const q = block({ size: 'Rc 1/8' });
  const open = build(q.part);
  const made = await ET.buildThreaded({ part: q.part, regen: open, clearance: 0.1, build });
  ok(made.cut === 1 && !made.refused.length && made.regen.stats.volume < open.stats.volume, `a tapped Rc 1/8 hole (tapered) is cut: ${open.stats.volume.toFixed(2)} → ${made.regen.stats.volume.toFixed(2)}, ${open.mesh.indices.length / 3} → ${made.regen.mesh.indices.length / 3} triangles ${why(open)} ${JSON.stringify(made.refused)}`);
}

// ---- Export on every save keeps the choice
{
  const on = E.cleanExportOnSave({ on: true, formats: ['stl'], cutThreads: true, threadClearance: 0.2 });
  ok(on.cutThreads === true && on.threadClearance === 0.2, 'the setting keeps the choice');
  const off = E.cleanExportOnSave({ on: true, formats: ['stl'], cutThreads: false, threadClearance: 99 });
  ok(!('cutThreads' in off) && !('threadClearance' in off), 'off writes nothing new');
  const part = P.newPart('x'); part.exportOnSave = on;
  ok(P.readPart(JSON.parse(P.toJSON(part))).exportOnSave.threadClearance === 0.2, 'it is read back from the file');
}

console.log(`\nexport threads: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

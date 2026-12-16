#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// module: MW.634 — slabs on a frame: mesh by span, shared nodes with the beams, pressure carried by shells; plate benchmark
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, name, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
const BC = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev'), DC = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) { if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true }; return next(spec, ctx); }`), import.meta.url);
const bl = (f) => import(pathToFileURL(path.join(BC, f)).href), dl = (f) => import(pathToFileURL(path.join(DC, f)).href);
(await bl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(BC, 'lang/en.json'), 'utf8')) });
const AB = await bl('analysis-bim.js'), PB = await bl('frame/plate-bim.js'), FM = await bl('frame/frame-model.js'), FS = await bl('frame/frame-solve.js');
const AD = await dl('analysis.js');

const sumRz = (r) => r.reacted[2];
// ---- plate benchmark: simply supported square plate, uniform pressure, centre deflection against the closed form
{
  const a = 4000, t = 20, E = 30000, nu = 0.2, q = 0.0001;   // mm, N/mm2 (a / t = 200: thin, so the Mindlin shear share is negligible)
  const D = E * t ** 3 / (12 * (1 - nu * nu)), exact = 0.00406235 * q * a ** 4 / D;   // Timoshenko, Theory of Plates and Shells, Table 8
  const rows = [];
  for (const n of [4, 8, 16, 32]) {
    const raw = { format: FM.FORMAT, version: FM.VERSION, name: 'ss plate', nodes: [], materials: [{ id: 'm', name: 'm', E, G: E / (2 * (1 + nu)), rho: 0 }], sections: [], members: [], supports: [], cases: [{ id: 'D', name: 'D', kind: 'dead', selfWeight: 0, loads: [] }], combos: [{ id: 'K', name: 'K', factors: [{ case: 'D', f: 1 }] }] };
    PB.addPlates(raw, { slabs: [{ id: 'S', outline: [[0, 0], [a, 0], [a, a], [0, a]], z: 0, t, size: a / n }] }, { material: 'm' });
    raw.materials[0].E = E; raw.materials[0].G = E / (2 * (1 + nu));
    for (const nd of raw.nodes) { const edge = nd.x < 1e-6 || nd.y < 1e-6 || nd.x > a - 1e-6 || nd.y > a - 1e-6; if (edge) raw.supports.push({ node: nd.id, fix: [nd.x < 1e-6 && nd.y < 1e-6, nd.x > a - 1e-6 && nd.y < 1e-6 ? false : false, true, false, false, false].map(Boolean) }); }
    // in plane: pin the corner (0,0) in x,y, and (a,0) in y, only to stop rigid motion
    for (const s of raw.supports) { const nd = raw.nodes.find((x) => x.id === s.node); if (nd.x < 1e-6 && nd.y < 1e-6) s.fix = [true, true, true, false, false, false]; else if (nd.x > a - 1e-6 && nd.y < 1e-6) s.fix = [false, true, true, false, false, false]; else s.fix = [false, false, true, false, false, false]; }
    raw.cases[0].loads.push(...raw.plates.map((p) => ({ type: 'area', plate: p.id, dir: 'Z', p: -q })));
    const m = FM.cleanFrame(raw).model, sol = FS.solveFrame(m);
    const mid = raw.nodes.find((x) => Math.abs(x.x - a / 2) < 1e-6 && Math.abs(x.y - a / 2) < 1e-6);
    const r = Object.values(sol.results)[0], k = m.nodes.findIndex((x) => x.id === mid.id);
    const w = r.u[6 * k + 2], err = Math.abs(Math.abs(w) - exact) / exact;
    const Fz = r.reacted[2];
    rows.push({ n, w, err });
    console.log('plate benchmark ' + n + ' x ' + n + ': w centre ' + Math.abs(w).toFixed(4) + ' mm, closed form ' + exact.toFixed(4) + ' mm, error ' + (err * 100).toFixed(2) + ' %, reactions sum ' + (r.reacted ? 'ok' : '?'));
    ok(Math.abs(sumRz(r) - q * a * a) < 1e-3 * q * a * a, 'plate ' + n + ': vertical reactions sum to the pressure load');
  }
  ok(rows[3].err < 0.02 && rows[3].err < rows[0].err, 'fine mesh centre deflection within 2 % of the closed form: ' + (rows[3].err * 100).toFixed(2) + ' %');
  ok(rows[2].err < 0.03, '16 x 16 within 3 %: ' + (rows[2].err * 100).toFixed(2) + ' %');
}

// ---- a two-bay frame with a slab on its beams: mesh lines on the beam axes, shared nodes, reactions sum to the pressure
{
  const sec = { name: 'B300x500', A: 150000, Iy: 300 * 500 ** 3 / 12, Iz: 500 * 300 ** 3 / 12, J: 3e9 };
  const mat = { name: 'Concrete', kind: 'concrete', E: 30000, G: 12500, rho: 2400 };
  const els = [];
  const xs = [0, 6000, 12000], ys = [0, 5000], Z = 3500;
  let n = 0;
  const add = (type, a, b) => { n++; els.push({ id: n, gid: 'E' + n, cls: type, type, name: type + n, a, b, U: type === 'column' ? [1, 0, 0] : [0, 0, 1], V: type === 'column' ? [0, 1, 0] : [0, 1, 0], sec, size: 500, mat, approxJ: false }); };
  for (const x of xs) for (const y of ys) add('column', [x, y, 0], [x, y, Z]);
  for (const y of ys) for (let i = 0; i < 2; i++) add('beam', [xs[i], y, Z], [xs[i + 1], y, Z]);
  for (const x of xs) add('beam', [x, 0, Z], [x, 5000, Z]);
  // the slab's mid-surface 40 mm above the beam axes (within the beam and slab overlap): it is put on the axes
  const slab = { id: 'sl', gid: 'SL', ref: 'Slab', outline: [[0, 0], [12000, 0], [12000, 5000], [0, 5000]], z: Z + 40, t: 200 };
  const A = AD.ANALYSIS_DEFAULTS();
  const p = -0.004;   // 4 kPa
  A.cases = [{ id: 'D', name: 'Dead', kind: 'dead', selfWeight: 0, loads: [{ type: 'floor', p }] }]; A.combos = [{ id: 'K', name: 'K', factors: [{ case: 'D', f: 1 }] }];
  const f = AB.frameOfElements(els, A, { slabs: [slab] });
  const m = f.model;
  ok(m.plates?.length > 100, 'the slab is meshed into plates by its span: ' + m.plates?.length);
  const nodeAt = (x, y, z) => m.nodes.find((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < 1);
  const plateNodes = new Set(m.plates.flatMap((q) => q.nodes));
  ok(m.plates.every((q) => q.nodes.every((id) => { const q2 = m.nodes.find((x) => x.id === id); return Math.abs(q2.z - Z) < 1e-6; })), 'the slab went onto the beam axes (40 mm moved)');
  const beamNodes = new Set(m.members.filter((q) => Math.abs(m.nodes.find((x) => x.id === q.i).z - Z) < 1).flatMap((q) => [q.i, q.j]));
  const shared = [...plateNodes].filter((id) => beamNodes.has(id)).length;
  ok(m.members.length > 6 + 7 && shared > 20, 'beams are split at the mesh nodes and share them with the plates: ' + m.members.length + ' members, ' + shared + ' shared nodes');
  const mid = nodeAt(3000, 0, Z);
  ok(mid && beamNodes.has(mid.id) && plateNodes.has(mid.id), 'a node on a beam axis along an edge is both a beam node and a plate node');
  const sol = FS.solveFrame(m);
  ok(sol.ok !== false, 'solves', JSON.stringify(sol.warnings || []));
  const r = sol.results[0] || Object.values(sol.results)[0];
  const total = 0.004 * 12000 * 5000;
  ok(Math.abs(r.reacted[2] - total) < 1e-4 * total, 'reactions sum to the pressure on the slab: ' + r.reacted[2].toFixed(1) + ' of ' + total + ' N');
  // an edge with no member under it is free: a slab bigger than the frame, 2 m cantilever, gives load on its own reactions too
  const f2 = AB.frameOfElements(els, A, { slabs: [{ ...slab, outline: [[0, 0], [12000, 0], [12000, 7000], [0, 7000]] }] });
  const r2 = Object.values(FS.solveFrame(f2.model).results)[0];
  const t2 = 0.004 * 12000 * 7000;
  ok(Math.abs(r2.reacted[2] - t2) < 1e-4 * t2, 'a free edge (no member under it): still all the load reaches the supports: ' + r2.reacted[2].toFixed(1) + ' of ' + t2);
  // a wall on the slab shares the slab's nodes
  const f3 = AB.frameOfElements(els, A, { slabs: [slab], walls: [{ id: 'w', gid: 'W', ref: 'Wall', from: [0, 0], to: [6000, 0], z0: Z + 100, z1: Z + 3000, t: 200 }] });
  const m3 = f3.model;
  const wp = m3.plates.filter((q) => String(q.id).startsWith('wall-'));
  const foot = new Set(m3.plates.filter((q) => String(q.id).startsWith('slab-')).flatMap((q) => q.nodes));
  const footNodes = new Set(wp.flatMap((q) => q.nodes).filter((id) => Math.abs(m3.nodes.find((x) => x.id === id).z - Z) < 1));
  console.log([...footNodes].filter((id) => !foot.has(id)).map((id) => JSON.stringify(m3.nodes.find((x) => x.id === id))).join(' '));
  ok(wp.length > 10 && footNodes.size > 5 && [...footNodes].every((id) => foot.has(id)), 'a wall standing on the slab: ' + wp.length + ' plates, its ' + footNodes.size + ' foot nodes are slab nodes');
  ok(FS.solveFrame(m3).ok !== false, 'with the wall it solves');
}
// ---- a spring typed for a column's base (the panel's functions), in the model, the results and the IFC records
{
  const FP = await bl('frame/frame-panel.js');
  const sec = { name: 'C', A: 90000, Iy: 300 ** 4 / 12, Iz: 300 ** 4 / 12, J: 1e9 };
  const col = { id: 1, gid: 'C1', cls: 'column', type: 'column', name: 'C1', a: [0, 0, 0], b: [0, 0, 3000], U: [1, 0, 0], V: [0, 1, 0], sec, size: 300, mat: { name: 'Steel', kind: 'steel', E: 200000, G: 77000, rho: 7850 }, approxJ: false };
  const A = FP.cleanAnalysis(AD.ANALYSIS_DEFAULTS());
  const mem = { start: [0, 0, 0], end: [0, 0, 3000], type: 'column' };
  FP.setFeetSpring(A, [mem], [0, 0, 50 * 1000]);   // 50 kN/mm along Z
  ok(JSON.stringify(FP.footSpring(A, mem)) === JSON.stringify([0, 0, 50000]) && A.supports[0].fix[2] === false && A.supports[0].fix[0] === true, 'the spring along Z frees Z and keeps X, Y held');
  const A2 = FP.cleanAnalysis(JSON.parse(JSON.stringify(A)));
  ok(A2.supports[0].k?.[2] === 50000, 'the spring survives cleanAnalysis (kept in the file settings)');
  A2.cases = [{ id: 'D', name: 'D', kind: 'dead', selfWeight: 0, loads: [{ type: 'node', at: [0, 0, 3000], F: [0, 0, -100000, 0, 0, 0] }] }]; A2.combos = [{ id: 'K', name: 'K', factors: [{ case: 'D', f: 1 }] }];
  const f = AB.frameOfElements([col], A2);
  ok(f.model.supports.length === 1 && f.model.supports[0].k?.[2] === 50000, 'the model carries the spring');
  const r = Object.values(FS.solveFrame(f.model).results)[0];
  const base = f.model.nodes.findIndex((q) => q.z === 0);
  ok(Math.abs(r.u[6 * base + 2] + 2) < 1e-6, 'the base settles by load / spring = 100 kN / 50 kN/mm = 2 mm: ' + r.u[6 * base + 2]);
  FP.setFeetSpring(A, [mem], [0, 0, 0]);
  ok(!FP.footSpring(A, mem) && A.supports.length === 0, 'zero takes the spring off: the foot is back under the bases rule');
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

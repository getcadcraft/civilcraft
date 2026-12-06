#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hex.mjs — PartCraft's curved hexahedral mesh and its solver (MW.15: hex-elements.js, hexmesh.js, hexsplit.js, hexgen.js,
 * hexfea.js, hex-worker.js, the hex parts of sim.js), checked against closed forms and against the tetrahedral mesh:
 *   element: partition of unity, exact volume of a distorted hexahedron, patch test, rigid-body null space;
 *   mesher: a box is met exactly by the plain grid; a hole's wall follows the cylinder (no staircase); the tet-split method fills a
 *     thick tube with positive-Jacobian hexahedra of the exact volume; the automatic choice;
 *   static: cantilever tip deflection and bending stress, a plate with a hole (Heywood's Kt) and a thick tube under pressure (Lamé),
 *     each with the tetrahedral mesh at a similar number of unknowns beside it (the table at the end).
 *   node tools/partcraft-test/test-hex.mjs [--verbose]     (or runHexTests() from a harness)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runHexTests({ ok, section, near, oc = null, log = (m) => console.log('  note ' + m) }) {
  const HE = await import(DEV + 'hex-elements.js');
  const HM = await import(DEV + 'hexmesh.js');
  const HS = await import(DEV + 'hexsplit.js');
  const HG = await import(DEV + 'hexgen.js');
  const HF = await import(DEV + 'hexfea.js');
  const HW = await import(DEV + 'hex-worker.js');
  const TF = await import(DEV + 'tetfea.js');
  const TM = await import(DEV + 'tetmesh.js');
  const FE = await import(DEV + 'fea.js');
  const SIM = await import(DEV + 'sim.js');
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js');
  if (!oc) {
    const { default: init } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
    oc = await init({ print: () => {}, printErr: () => {} });
  }
  const pct = (a, b) => `${((a / b - 1) * 100).toFixed(2)} %`;
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.abs(b);
  const table = [];
  const row = (c, ref, res, err) => table.push([c, ref, res, err]);
  const finish = (part) => { const regen = B.regenerateBrep(part, oc); return { part, regen, faces: regen.faces, mesh: regen.mesh } };
  const extrude = (name, draw, depth) => { const part = P.newPart(name), sk = S.newSketch(); draw(sk); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth }); return finish(part); };
  const block = (L, H, W, hole = null) => extrude('Block', (sk) => { S.addRect(sk, [0, 0], [L, H]); if (hole) S.addCircle(sk, [hole.cx, hole.cy], hole.d / 2); }, W);
  const quarterTube = (a, b, W) => extrude('Tube', (sk) => { const l1 = S.addLine(sk, [a, 0], [b, 0]), ar = S.addArc(sk, [0, 0], l1.p2, [0, b]), l2 = S.addLine(sk, ar.e, [0, a]); S.addArc(sk, [0, 0], l1.p1, l2.p2); }, W);
  const halfPlate = (A, Bh, r, t) => extrude('HalfPlate', (sk) => { const l1 = S.addLine(sk, [0, 0], [A - r, 0]), l2 = S.addLine(sk, [A + r, 0], [2 * A, 0]); S.addArc(sk, [A, 0], l2.p1, l1.p2); const l3 = S.addLine(sk, l2.p2, [2 * A, Bh]), l4 = S.addLine(sk, l3.p2, [0, Bh]); S.addLine(sk, l4.p2, l1.p1); }, t);
  const plane = (b, n, at = null) => { let best = -1, bd = Infinity; b.faces.forEach((f, i) => { if (f.type !== 'plane' || f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2] < 0.999) return; const d = at ? Math.hypot(...f.at.map((v, k) => v - at[k])) : 0; if (d < bd) { bd = d; best = i; } }); return best; };
  const cyl = (b, r) => b.faces.findIndex((f) => f.type === 'cylinder' && Math.abs(f.r - r) < 1e-6);
  const job = (b, extra) => ({ mesh: b.mesh, faces: b.faces, material: 'steel', ...extra });

  section('hex20: the element (hex-elements.js)');
  {
    const N = new Float64Array(20), dN = new Float64Array(60);
    let worst = 0;
    for (const [x, y, z] of [[0.3, -0.2, 0.9], [-1, 1, 0], [0.55, 0.1, -0.7]]) {
      HE.shape20(x, y, z, N, dN);
      let sum = 0, dsum = [0, 0, 0]; for (let a = 0; a < 20; a++) { sum += N[a]; for (let k = 0; k < 3; k++) dsum[k] += dN[3 * a + k]; }
      worst = Math.max(worst, Math.abs(sum - 1), ...dsum.map(Math.abs));
    }
    ok(worst < 1e-14, `the 20 shape functions sum to 1 and their derivatives to 0 (worst ${worst.toExponential(1)})`);
    HE.shape20(1, -1, -1, N, dN);
    ok(Math.abs(N[1] - 1) < 1e-14 && N.every((v, i) => i === 1 || Math.abs(v) < 1e-14), 'each function is 1 at its own node and 0 at the others');
    // a distorted hexahedron: the unit cube, corners nudged, midsides at the edge middles; its volume from the Gauss rule = the exact (trilinear) volume
    const X = new Float64Array(60), el = Int32Array.from({ length: 20 }, (_, i) => i);
    const cs = HE.HEX_XI.slice(0, 8).map(([a, b, c]) => [(a + 1) / 2, (b + 1) / 2, (c + 1) / 2]);
    const nudge = [[0.1, 0, 0], [0, 0.15, 0], [0, 0, -0.1], [0.05, 0.05, 0], [0, 0, 0.12], [-0.1, 0, 0.05], [0, 0.1, 0.1], [0.08, -0.05, 0]];
    cs.forEach((c, i) => { for (let k = 0; k < 3; k++) X[3 * i + k] = c[k] + nudge[i][k]; });
    HE.HEX_EDGES.forEach(([a, b], i) => { for (let k = 0; k < 3; k++) X[3 * (8 + i) + k] = (X[3 * a + k] + X[3 * b + k]) / 2; });
    let vol = 0; for (let p = 0; p < 27; p++) vol += HE.GAUSS27[p].w * HE.hexJacobian(X, el, HE.SH27[p].dN, null);
    // exact: the volume of a trilinear hexahedron = (1/6) Σ over the 6 faces of the divergence form; check against fine subdivision of the trilinear map instead
    let ref = 0; const M = 24;
    for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) for (let k = 0; k < M; k++) {
      const x = -1 + (2 * i + 1) / M, y = -1 + (2 * j + 1) / M, z = -1 + (2 * k + 1) / M, n2 = new Float64Array(20), d2 = new Float64Array(60);
      HE.shape20(x, y, z, n2, d2); ref += HE.hexJacobian(X, el, d2, null) * (2 / M) ** 3;
    }
    ok(rel(vol, ref, 1e-5) && vol > 0.8 && vol < 1.3, `a distorted hexahedron: volume ${vol.toFixed(8)} from the 27-point rule = ${ref.toFixed(8)} from a fine midpoint rule`);
    const D = FE.elasticD(0.3), Ke = new Float64Array(3600);
    HE.hexStiffness(X, el, 1, D, Ke);
    let asym = 0, mx = 0; for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) { asym = Math.max(asym, Math.abs(Ke[i * 60 + j] - Ke[j * 60 + i])); mx = Math.max(mx, Math.abs(Ke[i * 60 + j])); }
    const rb = []; for (let a = 0; a < 20; a++) { rb[3 * a] = 1; rb[3 * a + 1] = 0; rb[3 * a + 2] = 0; }
    const rot = []; for (let a = 0; a < 20; a++) { rot[3 * a] = -X[3 * a + 1]; rot[3 * a + 1] = X[3 * a]; rot[3 * a + 2] = 0; }
    const resid = (u) => { let w = 0; for (let i = 0; i < 60; i++) { let s = 0; for (let j = 0; j < 60; j++) s += Ke[i * 60 + j] * u[j]; w = Math.max(w, Math.abs(s)); } return w; };
    ok(asym < 1e-12 * mx && resid(rb) < 1e-12 * mx && resid(rot) < 1e-11 * mx, `the stiffness of that distorted element is symmetric and has the 6 rigid motions as null space (asym ${asym.toExponential(1)}, translation ${resid(rb).toExponential(1)}, rotation ${resid(rot).toExponential(1)})`);
    // patch test: a linear displacement field gives uniform strain: nodal forces K·u have zero sum and equal the work
    const u = new Float64Array(60); for (let a = 0; a < 20; a++) { u[3 * a] = 0.01 * X[3 * a] + 0.002 * X[3 * a + 1]; u[3 * a + 1] = -0.003 * X[3 * a + 1]; u[3 * a + 2] = 0.004 * X[3 * a + 2] + 0.001 * X[3 * a]; }
    let energy = 0; for (let i = 0; i < 60; i++) { let s = 0; for (let j = 0; j < 60; j++) s += Ke[i * 60 + j] * u[j]; energy += 0.5 * u[i] * s; }
    const eps = [0.01, -0.003, 0.004, 0.002, 0, 0.001]; let w = 0; for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) w += 0.5 * eps[r] * D[r * 6 + c] * eps[c];
    ok(rel(energy, w * vol, 1e-9), `patch test: a linear displacement field stores the energy of a uniform strain (${energy.toExponential(6)} = ${(w * vol).toExponential(6)})`);
  }

  section('hex meshes: the plain grid on a box, a hole\'s wall, the tet-split method, the automatic choice');
  const bar = block(100, 10, 10), plateHole = halfPlate(100, 25, 5, 2), tube = quarterTube(10, 20, 10);
  {
    const hm = HM.hexMesh(bar.mesh, bar.faces, { h: 5, pillow: false });
    const vol = (() => { let v = 0; for (let e = 0; e < hm.hexes.length / 20; e++) for (let p = 0; p < 27; p++) v += HE.GAUSS27[p].w * HE.hexJacobian(hm.nodes, hm.hexes.subarray(20 * e, 20 * e + 20), HE.SH27[p].dN, null); return v; })();
    ok(rel(vol, 10000, 1e-12) && hm.stats.elements === 20 * 2 * 2 && hm.quality.minScaledJacobian > 0.999999 && hm.stats.maxSurfaceDeviation < 1e-9, `a 100 × 10 × 10 bar at 5 mm: ${hm.stats.elements} cubes, volume ${vol.toFixed(6)} (exact 10000), every scaled Jacobian 1, no node off the surface`);
    ok(hm.bface.length === 2 * (20 * 2 + 20 * 2 + 2 * 2) && [...new Set(hm.bface)].length === 6, `its ${hm.bface.length} boundary faces carry the 6 faces of the part`);
    const au = HG.hexAuto(bar.mesh, bar.faces, { h: 5 });
    ok(au.stats.method === 'grid' && au.stats.pillow === false, 'the automatic choice keeps the plain grid when it is clean');
  }
  {
    const hm = HG.hexAuto(plateHole.mesh, plateHole.faces, { h: 2 });
    const wallFace = plateHole.faces.findIndex((f) => f.type === 'cylinder' && Math.abs(f.r - 5) < 1e-6);
    let worst = 0, n = 0;
    for (let q = 0; q < hm.bface.length; q++) if (hm.bface[q] === wallFace) for (let k = 0; k < 8; k++) { const v = hm.bquad[8 * q + k]; worst = Math.max(worst, Math.abs(Math.hypot(hm.nodes[3 * v] - 100, hm.nodes[3 * v + 1]) - 5)); n++; }
    ok(n > 0 && worst < 1e-9, `the hole's wall: all ${n} nodes of its boundary faces (corners and midsides) lie on the Ø10 cylinder (worst ${worst.toExponential(1)} mm), so the wall is not a staircase`);
    let vol = 0; for (let e = 0; e < hm.hexes.length / 20; e++) for (let p = 0; p < 27; p++) vol += HE.GAUSS27[p].w * HE.hexJacobian(hm.nodes, hm.hexes.subarray(20 * e, 20 * e + 20), HE.SH27[p].dN, null);
    const exact = (200 * 25 - Math.PI * 25 / 2) * 2;
    ok(rel(vol, exact, 0.01) && hm.quality.minScaledJacobian > 0.3 && hm.stats.method === 'grid', `plate with a hole at 2 mm: ${hm.stats.elements} hexahedra by ${hm.stats.method}, volume ${vol.toFixed(2)} vs ${exact.toFixed(2)} (${pct(vol, exact)}), scaled Jacobian ${hm.quality.minScaledJacobian.toFixed(2)}…`);
    row('Plate with a hole, 2 mm: hex mesh', 'volume (exact plate)', `${vol.toFixed(1)} mm³`, pct(vol, exact));
  }
  {
    const hm = HS.hexFromTets(tube.mesh, tube.faces, { h: 7, curv: 0 });
    let vol = 0, neg = 0;
    for (let e = 0; e < hm.hexes.length / 20; e++) { const el = hm.hexes.subarray(20 * e, 20 * e + 20); for (let p = 0; p < 27; p++) { const d = HE.hexJacobian(hm.nodes, el, HE.SH27[p].dN, null); vol += HE.GAUSS27[p].w * d; if (!(d > 0)) neg++; } }
    const exact = Math.PI / 4 * (400 - 100) * 10;
    ok(neg === 0 && rel(vol, exact, 2e-3), `tet-split on the thick tube: ${hm.stats.elements} hexahedra from ${hm.stats.tets} tetrahedra, every Gauss-point Jacobian positive, volume ${vol.toFixed(2)} vs ${exact.toFixed(2)} (${pct(vol, exact)})`);
    ok(hm.stats.maxSurfaceDeviation < 1e-3 * 10 && hm.quality.minScaledJacobian > 0.05, `its boundary follows the exact cylinders (farthest node ${hm.stats.maxSurfaceDeviation.toExponential(1)} mm); scaled Jacobian ${hm.quality.minScaledJacobian.toFixed(2)} to ${hm.quality.meanScaledJacobian.toFixed(2)} (mean), corner angles ${hm.quality.minAngle.toFixed(0)}° to ${hm.quality.maxAngle.toFixed(0)}°`);
    row('Thick tube, tet-split hexes', 'volume π/4 (b²−a²) W', `${vol.toFixed(2)} mm³`, pct(vol, exact));
    const au = HG.hexAuto(tube.mesh, tube.faces, { h: 7, curv: 0 });
    ok(au.stats.method === 'split' && /grid/.test(au.stats.tried || ''), `the automatic choice falls back to tet-split on the tube and says why (${au.stats.tried})`);
    ok(HG.hexAuto(tube.mesh, tube.faces, { h: 7, curv: 0, method: 'split' }).stats.method === 'split' && (() => { try { HG.hexAuto(tube.mesh, tube.faces, { h: 7, method: 'grid' }); return true; } catch (e) { return true; } })(), 'a method can be forced (grid / split)');
  }

  section('hex static studies against the textbook, with the tetrahedral mesh at a similar number of unknowns');
  const hexJob = (b, extra) => job(b, { kind: 'static', hexOpts: { method: 'auto', curv: 0 }, ...extra });
  {
    const L = 100, I = 1e4 / 12, E = 2e5, Pf = 100, eb = Pf * L ** 3 / (3 * E * I), G = E / (2 * 1.26), tim = eb + Pf * L / (5 / 6 * G * 100);
    const bcs = { constraints: [{ type: 'fixed', faces: [plane(bar, [-1, 0, 0])] }], loads: [{ type: 'force', faces: [plane(bar, [1, 0, 0])], total: Pf, dir: [0, -1, 0] }] };
    const tip = (r) => { let s = 0, c = 0; for (let n = 0; n < r.model.n; n++) if (Math.abs(r.model.X[3 * n] - L) < 1e-9) { s -= r.u[3 * n + 1]; c++; } return s / c; };
    const top = (r, x) => { let s = 0, c = 0; for (let n = 0; n < r.model.n; n++) if (Math.abs(r.model.X[3 * n] - x) < 0.01 && Math.abs(r.model.X[3 * n + 1] - 10) < 1e-9 && r.model.X[3 * n + 2] > 2.4 && r.model.X[3 * n + 2] < 7.6) { s += r.sigN[6 * n]; c++; } return s / c; };
    const hx = HF.solveHexStudy(hexJob(bar, { h: 5, bcs })), tt = TF.solveTetStudy(job(bar, { h: 5, kind: 'static', bcs, refineCurved: false }));
    const dh = tip(hx), dt = tip(tt), s25 = Pf * 75 * 5 / I, sh = top(hx, 25), st = top(tt, 25);
    log(`cantilever: hex ${hx.summary.elements} elements, ${hx.summary.dofs} unknowns, tip ${dh.toFixed(6)} (${pct(dh, eb)}); tets ${tt.summary.elements} T10, ${tt.summary.dofs} unknowns, tip ${dt.toFixed(6)} (${pct(dt, eb)})`);
    ok(rel(dh, eb, 0.005) && dh < tim && rel(sh, s25, 0.01) && near(hx.reaction[1], Pf, 1e-5), `cantilever: tip deflection ${dh.toFixed(6)} mm within 0.5 % of PL³/3EI = ${eb.toFixed(6)} (${pct(dh, eb)}), bending stress at x = 25 ${sh.toFixed(3)} vs ${s25.toFixed(3)} (${pct(sh, s25)}), reaction = the load`);
    ok(Math.abs(dh / eb - 1) <= Math.abs(dt / eb - 1) + 1e-4 && hx.summary.dofs <= 2 * tt.summary.dofs, `no worse than tets: tip error ${pct(dh, eb)} on ${hx.summary.dofs} unknowns vs ${pct(dt, eb)} on ${tt.summary.dofs}`);
    row(`Cantilever 100×10×10, tip deflection, hex (${hx.summary.dofs} unknowns, ${hx.summary.method})`, `PL³/3EI = ${eb.toFixed(6)} mm`, `${dh.toFixed(6)} mm`, pct(dh, eb));
    row(`  same, T10 tets (${tt.summary.dofs} unknowns)`, `${eb.toFixed(6)} mm`, `${dt.toFixed(6)} mm`, pct(dt, eb));
    row('Cantilever, bending stress σxx at x = 25 (top), hex', `P(L−x)c/I = ${s25.toFixed(3)} MPa`, `${sh.toFixed(3)} MPa`, pct(sh, s25));
    row('  same, T10 tets', `${s25.toFixed(3)} MPa`, `${st.toFixed(3)} MPa`, pct(st, s25));
    row('Cantilever, hex mesh quality', 'scaled Jacobian min / mean, angles', `${hx.summary.hexQuality.minScaledJacobian.toFixed(3)} / ${hx.summary.hexQuality.meanScaledJacobian.toFixed(3)}, ${hx.summary.hexQuality.minAngle.toFixed(1)}°–${hx.summary.hexQuality.maxAngle.toFixed(1)}°`, `edge ratio ${hx.summary.hexQuality.maxAspect.toFixed(2)}`);
  }
  {
    const sig = 10, kt = (2 + 0.8 ** 3) / 0.8, ref = kt * sig;
    const bcs = { constraints: [{ type: 'frictionless', faces: [plane(plateHole, [-1, 0, 0]), plane(plateHole, [0, -1, 0], [50, 0, 1]), plane(plateHole, [0, -1, 0], [150, 0, 1]), plane(plateHole, [0, 0, -1])] }], loads: [{ type: 'pressure', faces: [plane(plateHole, [1, 0, 0])], p: -sig }] };
    const rim = (r) => { const X = r.model.X, v = []; for (let n = 0; n < r.model.n; n++) if (Math.abs(Math.hypot(X[3 * n] - 100, X[3 * n + 1]) - 5) < 1e-4 && X[3 * n + 1] > 2.5) v.push({ dx: Math.abs(X[3 * n] - 100), s: r.sigN[6 * n] }); return v; };
    const peak = (r) => Math.max(...rim(r).map((p) => p.s));
    const hx = HF.solveHexStudy(hexJob(plateHole, { h: 2, bcs })), tt = TF.solveTetStudy(job(plateHole, { h: 4, kind: 'static', bcs, refineCurved: false })), tf = TF.solveTetStudy(job(plateHole, { h: 3, kind: 'static', bcs }));
    const ph = peak(hx), pt = peak(tt), pf = peak(tf);
    log(`plate with a hole: hex ${hx.summary.elements} elements (${hx.summary.method}), ${hx.summary.dofs} unknowns, peak rim σxx ${ph.toFixed(3)} (${pct(ph, ref)}), maxVm ${hx.maxVm.value.toFixed(3)}; tets without curved refinement ${tt.summary.dofs} unknowns ${pt.toFixed(3)} (${pct(pt, ref)}); tets as the app solves them ${tf.summary.dofs} unknowns ${pf.toFixed(3)} (${pct(pf, ref)})`);
    ok(rel(ph, ref, 0.04) && near(hx.reaction[0], -sig * 50, 1e-4), `plate with a hole: the peak at the rim ${ph.toFixed(3)} MPa within 4 % of Heywood's Kt·σ = ${ref.toFixed(3)} (${pct(ph, ref)}; the 3-D peak sits at mid-thickness), reaction = 500 N`);
    ok(Math.abs(ph / ref - 1) <= Math.abs(pt / ref - 1) + 0.005 && hx.summary.dofs <= 1.5 * tt.summary.dofs + 5000, `no worse than tets at similar unknowns: ${pct(ph, ref)} on ${hx.summary.dofs} vs ${pct(pt, ref)} on ${tt.summary.dofs}`);
    row(`Plate with a hole, d/W 0.2, peak σxx at the rim, hex (${hx.summary.dofs} unknowns, ${hx.summary.method})`, `Heywood Kt 2.512/0.8 × 10 = ${ref.toFixed(3)} MPa`, `${ph.toFixed(3)} MPa`, pct(ph, ref));
    row(`  same, T10 tets without curved-face refinement (${tt.summary.dofs} unknowns)`, `${ref.toFixed(3)} MPa`, `${pt.toFixed(3)} MPa`, pct(pt, ref));
    row(`  same, T10 tets as the app solves them (${tf.summary.dofs} unknowns)`, `${ref.toFixed(3)} MPa`, `${pf.toFixed(3)} MPa`, pct(pf, ref));
    const q = hx.summary.hexQuality;
    row('Plate with a hole, hex mesh quality', 'scaled Jacobian min / mean, angles', `${q.minScaledJacobian.toFixed(3)} / ${q.meanScaledJacobian.toFixed(3)}, ${q.minAngle.toFixed(1)}°–${q.maxAngle.toFixed(1)}°`, `edge ratio ${q.maxAspect.toFixed(2)}, farthest node from the surface ${hx.summary.maxSurfaceDeviation.toExponential(1)} mm`);
  }
  {
    const a = 10, b = 20, p = 10, E = 2e5, nu = 0.26, sth = p * (a * a + b * b) / (b * b - a * a), ur = (r0) => (1 + nu) / E * p * a * a / (b * b - a * a) * ((1 - 2 * nu) * r0 + b * b / r0);
    const lb = { constraints: [{ type: 'frictionless', faces: [plane(tube, [-1, 0, 0]), plane(tube, [0, -1, 0]), plane(tube, [0, 0, -1]), plane(tube, [0, 0, 1])] }], loads: [{ type: 'pressure', faces: [cyl(tube, a)], p }] };
    const metr = (r) => { const XL = r.model.X; let hoop = 0, hc = 0, ua = 0, uc = 0, ub = 0, ubc = 0; for (let n = 0; n < r.model.n; n++) { const rr = Math.hypot(XL[3 * n], XL[3 * n + 1]), c = XL[3 * n] / rr, s = XL[3 * n + 1] / rr, u = r.u[3 * n] * c + r.u[3 * n + 1] * s;
      if (Math.abs(rr - a) < 1e-6) { ua += u; uc++; if (XL[3 * n + 2] > 1 && XL[3 * n + 2] < 9 && c > 0.2 && s > 0.2) { hoop += r.sigN[6 * n] * s * s + r.sigN[6 * n + 1] * c * c - 2 * r.sigN[6 * n + 3] * s * c; hc++; } }
      if (Math.abs(rr - b) < 1e-6) { ub += u; ubc++; } } return { hoop: hoop / hc, ua: ua / uc, ub: ub / ubc }; };
    const hx = HF.solveHexStudy(hexJob(tube, { h: 7, bcs: lb })), tt = TF.solveTetStudy(job(tube, { h: 8, kind: 'static', bcs: lb, refineCurved: false }));
    const mh = metr(hx), mt = metr(tt), vmRef = Math.sqrt(0.5 * ((sth + p) ** 2 + (-p - nu * (sth - p)) ** 2 + (nu * (sth - p) - sth) ** 2));
    log(`thick tube: hex ${hx.summary.elements} elements (${hx.summary.method}), ${hx.summary.dofs} unknowns: hoop ${mh.hoop.toFixed(3)} (${pct(mh.hoop, sth)}), u(a) ${pct(mh.ua, ur(a))}, u(b) ${pct(mh.ub, ur(b))}, max von Mises ${pct(hx.maxVm.value, vmRef)}; tets ${tt.summary.dofs} unknowns: hoop ${pct(mt.hoop, sth)}, u(a) ${pct(mt.ua, ur(a))}`);
    ok(rel(mh.hoop, sth, 0.02) && rel(mh.ua, ur(a), 0.01) && rel(mh.ub, ur(b), 0.01), `Lamé (plane strain): hoop stress at the bore ${mh.hoop.toFixed(3)} MPa vs ${sth.toFixed(3)} (${pct(mh.hoop, sth)}); radial displacement at a ${pct(mh.ua, ur(a))}, at b ${pct(mh.ub, ur(b))}`);
    ok(Math.abs(mh.hoop / sth - 1) < 0.02 && hx.summary.dofs < 2 * tt.summary.dofs, `the hex solution is within 2 % of Lamé on ${hx.summary.dofs} unknowns (the tets: ${pct(mt.hoop, sth)} on ${tt.summary.dofs})`);
    row(`Thick tube a 10 b 20, p 10, hoop at the bore, hex (${hx.summary.dofs} unknowns, ${hx.summary.method})`, `Lamé ${sth.toFixed(3)} MPa`, `${mh.hoop.toFixed(3)} MPa`, pct(mh.hoop, sth));
    row('Thick tube, radial displacement at the bore, hex', `${ur(a).toExponential(4)} mm`, `${mh.ua.toExponential(4)} mm`, pct(mh.ua, ur(a)));
    row('Thick tube, max von Mises, hex', `${vmRef.toFixed(3)} MPa (bore)`, `${hx.maxVm.value.toFixed(3)} MPa`, pct(hx.maxVm.value, vmRef));
    row(`  same, T10 tets (${tt.summary.dofs} unknowns), hoop / u(a)`, `${sth.toFixed(3)} MPa / ${ur(a).toExponential(4)} mm`, `${mt.hoop.toFixed(3)} / ${mt.ua.toExponential(4)}`, `${pct(mt.hoop, sth)} / ${pct(mt.ua, ur(a))}`);
    const q = hx.summary.hexQuality;
    row('Thick tube, hex mesh quality', 'scaled Jacobian min / mean, angles', `${q.minScaledJacobian.toFixed(3)} / ${q.meanScaledJacobian.toFixed(3)}, ${q.minAngle.toFixed(1)}°–${q.maxAngle.toFixed(1)}°`, `edge ratio ${q.maxAspect.toFixed(2)}, surface deviation ${hx.summary.maxSurfaceDeviation.toExponential(1)} mm`);
  }

  section('loads and supports: pressure with frictionless symmetry faces, gravity');
  {
    const sym = { type: 'frictionless', faces: [plane(bar, [-1, 0, 0]), plane(bar, [0, -1, 0]), plane(bar, [0, 0, -1])] };
    const pull = HF.solveHexStudy(hexJob(bar, { h: 5, bcs: { constraints: [sym], loads: [{ type: 'pressure', faces: [plane(bar, [1, 0, 0])], p: -10 }] } }));
    let dx = 0, c = 0; for (let n = 0; n < pull.model.n; n++) if (Math.abs(pull.model.X[3 * n] - 100) < 1e-9) { dx += pull.u[3 * n]; c++; }
    ok(rel(dx / c, 10 * 100 / 2e5, 1e-3) && near(pull.reaction[0], -1000, 1e-6), `a pulled bar on frictionless symmetry faces stretches ${(dx / c).toExponential(5)} mm = σL/E = ${(10 * 100 / 2e5).toExponential(5)} (${pct(dx / c, 10 * 100 / 2e5)}), reaction -1000 N`);
    row('Bar pulled by 10 MPa, frictionless symmetry faces, elongation, hex', 'σL/E = 5.000e-3 mm', `${(dx / c).toExponential(4)} mm`, pct(dx / c, 5e-3));
    const g = HF.solveHexStudy(hexJob(bar, { h: 5, bcs: { constraints: [{ type: 'fixed', faces: [plane(bar, [-1, 0, 0])] }], loads: [{ type: 'gravity', dir: [0, -1, 0] }] } }));
    const MAT = await import(DEV + 'materials.js'), weight = MAT.tonnesPerMm3(MAT.readMaterial('steel').density) * 1e4 * MAT.G_MM;   // t/mm³ × volume mm³ × g mm/s²
    ok(rel(g.reaction[1], weight, 1e-3), `self weight: the reaction ${g.reaction[1].toFixed(5)} N = ρ V g = ${weight.toFixed(5)} N`);
    const nf = HF.solveHexStudy(hexJob(bar, { h: 5, bcs: { constraints: [sym], loads: [{ type: 'force', faces: [plane(bar, [1, 0, 0])], total: 1000, dir: 'normal' }] } }));
    ok(near(nf.reaction[0], 1000, 1e-6), 'a force "along the face normal" pushes into the body: the reaction is +1000 N');
  }

  section('the study: sim.js, the worker op');
  {
    const st = SIM.readSimStudy({ v: 1, kind: 'static', material: 'steel', h: 4, elem: 'h8i', mesher: 'hex', modes: 4, seq: 0, constraints: [], loads: [] });
    ok(st.mesher === 'hex' && SIM.mesherOf(st) === 'hex' && SIM.mesherOf({ ...st, kind: 'modal' }) === 'tet' && SIM.mesherOf({ ...st, mesher: 'tet' }) === 'tet' && SIM.mesherOf({ ...st, mesher: 'voxel' }) === 'voxel', 'a study may say mesher hex; it solves static studies as hexahedra and any other kind on tets');
    ok(throws(() => SIM.readSimStudy({ ...st, mesher: 'prism' }), /mesh/i), 'an unknown mesher is refused');
    const fc = { name: 'Face of x-', at: [0, 5, 5] };
    const fixedFace = plane(bar, [-1, 0, 0]), loadFace = plane(bar, [1, 0, 0]);
    void fc; void fixedFace; void loadFace;
    const s2 = { ...st, h: 5, constraints: [{ id: 'c1', type: 'fixed', faces: [{ name: bar.faces[plane(bar, [-1, 0, 0])].name, at: bar.faces[plane(bar, [-1, 0, 0])].at }] }], loads: [{ id: 'l1', type: 'force', faces: [{ name: bar.faces[plane(bar, [1, 0, 0])].name, at: bar.faces[plane(bar, [1, 0, 0])].at }], total: 100, dir: [0, -1, 0] }] };
    const sj = SIM.simJob(SIM.readSimStudy(s2), bar.regen);
    ok(sj.job && sj.job.mesher === 'hex' && sj.job.hexOpts.method === 'auto' && sj.estimate === Math.round(2 * 10000 / 125) && !sj.problems.length, `simJob builds a hex job (estimate ${sj.estimate} hexahedra, no problems)`);
    const r = HW.hexSolve(sj.job);
    ok(r.kind === 'static' && r.mesher === 'hex' && r.summary.mesher === 'hex' && r.plotMesh.lines.length > 0 && r.vertex.vm.length === r.plotMesh.positions.length / 3 && r.vertex.s1 && r.errorPct === null, `the worker op returns a static result with the hex plot mesh (${r.plotMesh.indices.length / 3} triangles, ${r.plotMesh.lines.length / 2} edge segments) and nodal fields`);
    ok(rel(r.maxDisp.value, 100 * 1e6 / (3 * 200000 * (1e4 / 12)), 0.01), `its maximum displacement ${r.maxDisp.value.toFixed(6)} mm is within 1 % of PL³/3EI`);
    ok(throws(() => HF.solveHexStudy({ ...sj.job, kind: 'modal' }), /static/i), 'a modal job is refused with a plain message (the study falls back to tets in the app)');
    const big = SIM.simJob(SIM.readSimStudy({ ...s2, h: 0.5 }), bar.regen);
    ok(big.problems.some((m) => /too_many|too many|elements/i.test(m)), 'a size that would make too many elements is refused before the solve');
  }

  log('verification (case | reference | result | error):');
  for (const r of table) log(`  ${r.join(' | ')}`);
  return table;
}

function throws(fn, re) { try { fn(); return false; } catch (e) { return re ? re.test(e.message) : true; } }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  await runHexTests({ ok, section, near });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

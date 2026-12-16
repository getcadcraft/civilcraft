#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-analysis.mjs — curvature at a point and the curvature maps (MW.261); draft analysis (0.4 P21, analysis.js) against closed forms: a box pulled along +Y (top positive,
 * bottom negative, walls need draft — areas exact), one triangle tilted 3° (positive at a 1° minimum, needs draft at 5°),
 * and a cylinder lying across the pull, where the band within ±m of the side wall is 4m/360 of its side and the rest splits
 * evenly — on the mesh kernel (facet normals) and the exact kernel (OpenCascade's surface normals per corner).
 *   node tools/partcraft-test/test-analysis.mjs [--verbose]    (or runAnalysisTests() from bin/test-partcraft.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runAnalysisTests({ ok, section, M, oc }) {
  const AN = await import(DEV + 'analysis.js');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const B = await import(DEV + 'brep.js');
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const C = { positive: [0, 1, 0], needs: [1, 1, 0], negative: [1, 0, 0] };
  const front = { kind: 'base', name: 'front' };
  const solid = (draw, depth) => { const part = P.newPart('A'); const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth }); return part; };

  section('draft analysis (analysis.js)');
  {
    ok(Math.abs(AN.draftAngle([0, 1, 0], [0, 1, 0]) - 90) < 1e-12 && Math.abs(AN.draftAngle([1, 0, 0], [0, 1, 0])) < 1e-12 && Math.abs(AN.draftAngle([0, -1, 0], [0, 1, 0]) + 90) < 1e-12, 'draft angle: 90° facing the pull, 0° along it, −90° against it');
    // a 100 × 40 (x) … box: x 0…100, y 0…20 (a sketch 100 × 20 on the front plane), z 0…40
    const box = K.regenerate(solid((sk) => S.addRect(sk, [0, 0], [100, 20]), 40), M).mesh;
    const r = AN.draftAnalysis(box, AN.PULLS['+y'], 1, C);
    ok(rel(r.areas.positive, 4000, 1e-9) && rel(r.areas.negative, 4000, 1e-9) && rel(r.areas.needs, 2 * 100 * 20 + 2 * 40 * 20, 1e-9) && rel(r.areas.total, 13600, 1e-9), `a box pulled along +Y: top 4000 positive, bottom 4000 negative, walls 5600 need draft (${r.areas.positive.toFixed(3)} / ${r.areas.negative.toFixed(3)} / ${r.areas.needs.toFixed(3)})`);
    const anyRed = [...Array(r.colors.length / 3).keys()].some((i) => r.colors[i * 3] === 1 && r.colors[i * 3 + 1] === 0);
    ok(r.colors.length === box.indices.length * 3 && anyRed, 'one RGB per triangle corner, in the colours given');
    const rr = AN.draftAnalysis(box, AN.PULLS['-y'], 1, C);
    ok(rel(rr.areas.positive, 4000, 1e-9) && rel(rr.areas.negative, 4000, 1e-9), 'pulled the other way: top and bottom swap');
    // one triangle tilted 3° toward the pull
    const a = 3 * Math.PI / 180;
    // a wall through the X axis and (0, cos a, −sin a): its normal is (0, sin a, cos a), 3° toward the pull
    const tri = { positions: Float64Array.from([0, 0, 0, 10, 0, 0, 0, Math.cos(a) * 10, -Math.sin(a) * 10]), indices: Uint32Array.from([0, 1, 2]) };
    const n3 = (() => { const p = tri.positions; const u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], v = [p[6] - p[0], p[7] - p[1], p[8] - p[2]]; return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; })();
    const ang = AN.draftAngle(n3.map((x) => x / Math.hypot(...n3)), [0, 1, 0]);
    const t1 = AN.draftAnalysis(tri, [0, 1, 0], 1, C), t5 = AN.draftAnalysis(tri, [0, 1, 0], 5, C);
    ok(Math.abs(ang - 3) < 1e-4 && t1.areas.positive > 0 && t1.areas.needs === 0 && t5.areas.needs > 0 && t5.areas.positive === 0, `a face with ${ang.toFixed(4)}° of draft: positive at a 1° minimum, needs draft at 5°`);
    // a cylinder r 10, 50 long, lying across the pull (+Y): side 2π·10·50; the band |draft| < m is 4m/360 of it; ends need draft
    const side = 2 * Math.PI * 10 * 50, ends = 2 * Math.PI * 100;
    // the mesh kernel's 64 facets turn 5.6° each: each of the band's four edges may land a facet off, so ± 4 facets of side;
    // the exact kernel's per-corner surface normals land within 1 %
    const facet = side / 64;
    for (const [label, mesh, tolAbs] of [['mesh kernel (facet normals, ± 4 facets)', K.regenerate(solid((sk) => S.addCircle(sk, [0, 0], 10), 50), M).mesh, 4 * facet], ['exact kernel (surface normals, ± 1 %)', oc ? B.regenerateBrep(solid((sk) => S.addCircle(sk, [0, 0], 10), 50), oc).mesh : null, 0.01 * (side + ends)]]) {
      if (!mesh) continue;
      const c = AN.draftAnalysis(mesh, [0, 1, 0], 10, C);
      const band = side * 40 / 360, within = (x, y) => Math.abs(x - y) <= tolAbs;
      ok(within(c.areas.needs, band + ends) && within(c.areas.positive, (side - band) / 2) && within(c.areas.negative, (side - band) / 2) && Math.abs(c.areas.positive - c.areas.negative) < 1e-6 * side, `a cylinder across the pull, minimum 10°, ${label}: needs ${c.areas.needs.toFixed(1)} ≈ ${(band + ends).toFixed(1)} (the band 4·10/360 of the side + the ends), positive ${c.areas.positive.toFixed(1)} ≈ negative ${c.areas.negative.toFixed(1)} ≈ ${((side - band) / 2).toFixed(1)}`);
    }
  }

  section('zebra stripes and curvature on any body (analysis.js, 0.4 P22)');
  {
    const dark = [0, 0, 0], light = [1, 1, 1];
    const box = K.regenerate(solid((sk) => S.addRect(sk, [0, 0], [100, 20]), 40), M).mesh;
    const z = AN.zebraColors(box, [0.3, -0.5, -0.8], 12, { dark, light });
    // every triangle of a flat face shows one colour (one normal, one stripe)
    const I = box.indices, P2 = box.positions, byNormal = new Map();
    for (let tt = 0; tt < I.length / 3; tt++) {
      const a = I[tt * 3] * 3, b = I[tt * 3 + 1] * 3, c = I[tt * 3 + 2] * 3;
      const u = [P2[b] - P2[a], P2[b + 1] - P2[a + 1], P2[b + 2] - P2[a + 2]], v = [P2[c] - P2[a], P2[c + 1] - P2[a + 1], P2[c + 2] - P2[a + 2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((x) => Math.round(x / Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]))).join();
      const set = byNormal.get(n) || new Set(); for (let k = 0; k < 3; k++) set.add(z[tt * 9 + k * 3]); byNormal.set(n, set);
    }
    ok(z.length === box.indices.length * 3 && byNormal.size === 6 && [...byNormal.values()].every((st) => st.size === 1), 'zebra on a box: one colour per triangle corner, and each of the six flat faces a single stripe');
    const cyl = K.regenerate(solid((sk) => S.addCircle(sk, [0, 0], 10), 50), M).mesh;
    const zc = AN.zebraColors(cyl, [0.6, 0, -0.8], 12, { dark, light });   // a view tilted across the axis (along it every side normal reflects alike)
    let nd = 0, nl = 0; for (let k = 0; k < zc.length; k += 3) { if (zc[k] === 0) nd++; else nl++; }
    ok(nd > 0 && nl > 0, `zebra on a cylinder seen at a slant: stripes of both colours (${nd} dark, ${nl} light corners)`);
    // curvature: a sphere of radius 10 has mean curvature 1/10 everywhere
    const sph = M.Manifold.sphere(10, 96).getMesh();
    const mesh = { positions: Float64Array.from(sph.vertProperties.filter((_, i) => i % sph.numProp < 3)), indices: Uint32Array.from(sph.triVerts) };
    const cv = AN.curvatureColors(mesh, { concave: [0, 0, 1], flat: [1, 1, 1], convex: [1, 0, 0] });
    ok(Math.abs(cv.lim - 0.1) < 0.01 && cv.colors.length === mesh.positions.length, `mean curvature of a sphere r 10: the colour scale reaches full at ${cv.lim.toFixed(4)} 1/mm (1/r = 0.1)`);
    let convex = 0; for (let k = 0; k < cv.colors.length; k += 3) if (cv.colors[k] === 1 && cv.colors[k + 2] < 0.5) convex++;
    ok(convex > 0.5 * cv.colors.length / 3, 'and it is coloured convex (red) over most of it');
  }

  section('curvature at a point and the Gaussian, largest and smallest maps (analysis-point.js, 0.14 MW.261)');
  {
    const AP = await import(DEV + 'analysis-point.js');
    const shape = (fields) => { const part = P.newPart('A'); P.addFeature(part, 'shape', { plane: { kind: 'base', name: 'top' }, ...fields }); return part; };
    const parts = {
      box: shape({ kind: 'box', length: 40, width: 30, height: 20 }),
      cyl: shape({ kind: 'cylinder', diameter: 20, height: 30 }),
      sph: shape({ kind: 'sphere', diameter: 10 }),
      tor: shape({ kind: 'torus', diameter: 30, diameter2: 6 }),
    };
    parts.tube = shape({ kind: 'tube', diameter: 20, wall: 5, height: 10 });
    // the exact kernel does not build ready shapes: the same bodies drawn and extruded or revolved
    const extruded = (draw, depth) => { const part = P.newPart('A'); const sk = S.newSketch(); draw(sk); const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: f.id, depth }); return part; };
    const turned = (draw) => { const part = P.newPart('A'); const sk = S.newSketch(); S.addLine(sk, [0, -25], [0, 25], { construction: true }); draw(sk); const f = P.addFeature(part, 'sketch', { plane: front, sketch: sk }); P.addFeature(part, 'revolve', { sketch: f.id }); return part; };
    const drawn = {
      box: extruded((sk) => S.addRect(sk, [-20, -15], [20, 15]), 20),
      cyl: extruded((sk) => S.addCircle(sk, [0, 0], 10), 30),
      sph: turned((sk) => { S.addArc(sk, [0, 0], [0, -5], [0, 5]); S.addLine(sk, [0, 5], [0, -5]); }),
      tor: turned((sk) => S.addCircle(sk, [15, 0], 3)),
      tube: extruded((sk) => { S.addCircle(sk, [0, 0], 10); S.addCircle(sk, [0, 0], 5); }, 10),
    };
    const built = (p, r) => { if (!r.mesh || [...r.results.values()].some((x) => x.status === 'error')) throw new Error('did not build: ' + JSON.stringify([...r.results.values()])); return r; };
    const kernels = [['mesh kernel', (p) => built(p, K.regenerate(p, M)), parts, (p) => { p.features[0].diameter = 30; }]];
    if (oc) kernels.push(['exact kernel', (p) => built(p, B.regenerateBrep(p, oc)), drawn, (p) => { p.features[0].sketch.entities.find((e) => e.type === 'circle').r = 15; }]);
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const centroid = (m, t) => [0, 1, 2].map((a) => (m.positions[m.indices[t * 3] * 3 + a] + m.positions[m.indices[t * 3 + 1] * 3 + a] + m.positions[m.indices[t * 3 + 2] * 3 + a]) / 3);
    /** A triangle whose centre suits the picker best (smallest score), with its face record. */
    const hit = (r, score) => {
      let best = 0, bs = Infinity;
      for (let t = 0; t < r.mesh.indices.length / 3; t++) { const s = score(centroid(r.mesh, t)); if (s < bs) { bs = s; best = t; } }
      return { src: { mesh: r.mesh, face: r.faces[r.mesh.triFace[best]], tri: best }, fit: { mesh: r.mesh, tri: best }, p: centroid(r.mesh, best) };
    };
    const C3 = { concave: [0, 0, 1], flat: [1, 1, 1], convex: [1, 0, 0] };
    for (const [label, build, set, widen] of kernels) {
      const box = build(set.box), cyl = build(set.cyl), sph = build(set.sph), tor = build(set.tor);
      const ymid = (() => { const b = cyl.stats.bbox; return (b.min[1] + b.max[1]) / 2; })();
      const flatTop = hit(box, (c) => -c[1]);
      const pe = AP.curvatureAt(flatTop.src, flatTop.p), pm = AP.curvatureAt(flatTop.fit, flatTop.p);
      ok(pe.exact && pe.k1 === 0 && pe.k2 === 0 && pe.gauss === 0 && !pe.dir1 && !pm.exact && pm.k1 === 0 && pm.k2 === 0, `${label}: a flat face reads zero, from the face and from the mesh`);

      const wall = hit(cyl, (c) => Math.abs(Math.hypot(c[0], c[2]) - 10) + Math.abs(c[1] - ymid) * 1e-3 + (c[0] < 0 ? 1 : 0));
      const ce = AP.curvatureAt(wall.src, wall.p), cm = AP.curvatureAt(wall.fit, wall.p);
      ok(ce.exact && near(ce.k1, 0.1, 1e-12) && ce.k2 === 0 && near(ce.mean, 0.05, 1e-12) && ce.gauss === 0 && near(ce.r1, 10, 1e-9) && ce.r2 === Infinity, `${label}: a cylinder 20 across, from the face: largest ${ce.k1} (radius ${ce.r1}), smallest ${ce.k2}, mean ${ce.mean}, Gaussian ${ce.gauss}`);
      ok(Math.abs(ce.dir1[1]) < 1e-9 && Math.abs(Math.abs(ce.dir2[1]) - 1) < 1e-9, `${label}: its directions run round and along`);
      ok(!cm.exact && near(cm.k1, 0.1, 0.005) && near(cm.k2, 0, 0.005) && Math.abs(cm.dir1[1]) < 0.05 && Math.abs(cm.dir2[1]) > 0.99, `${label}: the same wall from the mesh, within 5 % (${cm.k1.toFixed(5)}, ${cm.k2.toFixed(5)})`);

      const ball = hit(sph, (c) => Math.hypot(c[0] - 3, c[2] - 3));
      const se = AP.curvatureAt(ball.src, ball.p), sm = AP.curvatureAt(ball.fit, ball.p);
      ok(se.exact && near(se.k1, 0.2, 1e-12) && near(se.k2, 0.2, 1e-12) && near(se.gauss, 0.04, 1e-12) && !se.dir1, `${label}: a sphere 10 across, from the face: ${se.k1} and ${se.k2}, Gaussian ${se.gauss.toFixed(6)}`);
      ok(!sm.exact && near(sm.k1, 0.2, 0.01) && near(sm.k2, 0.2, 0.01), `${label}: the same sphere from the mesh, within 5 % (${sm.k1.toFixed(5)}, ${sm.k2.toFixed(5)})`);

      const bb = tor.stats.bbox, mid = [0, 1, 2].map((a) => (bb.min[a] + bb.max[a]) / 2);
      for (const [side, rho, k2] of [['outer', 18, 1 / 18], ['inner', 12, -1 / 12]]) {
        const h = hit(tor, (c) => Math.hypot(c[0] - mid[0] - rho, c[1] - mid[1], c[2] - mid[2]));
        const e = AP.curvatureAt(h.src, h.p), m = AP.curvatureAt(h.fit, h.p), big = 1 / 3;
        // a little off the equator: the ring's curvature is cos φ / (R + r cos φ), so within 2 % of its value there
        ok(e.exact && near(e.k1, big, 1e-9) && near(e.k2, k2, Math.abs(k2) * 0.02) && Math.sign(e.gauss) === Math.sign(k2), `${label}: a torus, ${side} side, from the face: ${e.k1.toFixed(5)} and ${e.k2.toFixed(5)}, Gaussian ${e.gauss.toFixed(5)}`);
        ok(!m.exact && near(m.k1, e.k1, 0.05 * big) && near(m.k2, e.k2, 0.05 * Math.abs(e.k2)) && Math.sign(m.gauss) === Math.sign(k2), `${label}: the same spot from the mesh, within 5 % (${m.k1.toFixed(5)}, ${m.k2.toFixed(5)})`);
      }

      // the sign rule: the wall of a hole is concave
      const tube = build(set.tube), bore = hit(tube, (c) => Math.abs(Math.hypot(c[0], c[2]) - 5) + (c[0] < 0 ? 1 : 0));
      const he = AP.curvatureAt(bore.src, bore.p), hm = AP.curvatureAt(bore.fit, bore.p);
      ok(he.exact && he.k1 === 0 && near(he.k2, -0.2, 1e-12) && near(hm.k2, -0.2, 0.01), `${label}: the wall of a 10 mm hole is concave: ${he.k1} and ${he.k2} (mesh ${hm.k2.toFixed(5)})`);

      // the maps
      for (const [kind, lo, hi] of [['gauss', -1 / 36, 1 / 54], ['k1', 1 / 3, 1 / 3], ['k2', -1 / 12, 1 / 18]]) {
        const r = AP.curvatureMapColors(tor.mesh, tor.faces, kind, C3);
        ok(r.colors.length === tor.mesh.indices.length * 3 && near(r.min, lo, Math.abs(lo) * 0.02) && near(r.max, hi, Math.abs(hi) * 0.02) && r.lim > 0 && r.lim <= Math.max(Math.abs(lo), Math.abs(hi)) * 1.02, `${label}: the ${kind} map of a torus: ${tor.mesh.indices.length / 3} triangles, range ${r.min.toFixed(5)} … ${r.max.toFixed(5)}, full colour at ${r.lim.toFixed(5)}`);
      }
      const g = AP.curvatureMapColors(tor.mesh, tor.faces, 'gauss', C3);
      let red = 0, blue = 0; for (let k = 0; k < g.colors.length; k += 3) { if (g.colors[k] === 1 && g.colors[k + 2] < 0.7) red++; if (g.colors[k + 2] === 1 && g.colors[k] < 0.7) blue++; }
      ok(red > 0 && blue > 0, `${label}: the torus shows both colours (${red} positive, ${blue} saddle corners)`);
      const flatMap = AP.curvatureMapColors(cyl.mesh, cyl.faces, 'gauss', C3);
      ok(flatMap.lim === 0 && flatMap.min === 0 && flatMap.max === 0 && flatMap.colors.every((x) => x === 1), `${label}: a cylinder has no Gaussian curvature anywhere on its faces`);

      // a kept point follows its face when the size changes
      const bigger = structuredClone(set.cyl); widen(bigger);
      const next = build(bigger), name = wall.src.face.name;
      const at = AP.nearestOnMesh(next.mesh, ce.point, next.faces, name);
      const again = AP.curvatureAt({ mesh: next.mesh, face: next.faces[next.mesh.triFace[at.tri]], tri: at.tri }, at.point);
      ok(!!name && again.exact && near(again.k1, 1 / 15, 1e-12), `${label}: after the diameter changes to 30 the kept point reads ${again.k1.toFixed(6)}`);
      ok(AP.nearestOnMesh(next.mesh, ce.point, next.faces, 'no such face') === null, `${label}: a face that is gone is not found`);
    }

    // surfaces read from their derivatives: a swept ellipse, a turned ellipse, a rational B-spline quarter cylinder
    if (oc) {
      const [, build] = kernels[1];
      const sweptE = build(extruded((sk) => S.addEllipse(sk, [0, 0], [20, 0], 10), 8));
      for (const [at, want] of [[[20, 0], 20 / 100], [[0, 10], 10 / 400]]) {
        const h = hit(sweptE, (c) => Math.hypot(c[0] - at[0], Math.abs(c[2]) - at[1]) + Math.abs(c[1] - 4) * 0.2), e = AP.curvatureAt(h.src, h.p);
        ok(e.exact && near(e.k1, want, want * 0.02) && e.k2 === 0, `a swept ellipse 20 by 10 (${h.src.face.surf?.type}): ${e.k1.toFixed(5)} beside ${want.toFixed(5)}`);
      }
      const turnedE = build(turned((sk) => S.addEllipse(sk, [30, 0], [36, 0], 3)));
      const h = hit(turnedE, (c) => Math.hypot(Math.hypot(c[0], c[2]) - 36, c[1])), e = AP.curvatureAt(h.src, h.p);
      ok(e.exact && near(e.k1, 6 / 9, 6 / 9 * 0.02) && near(e.k2, 1 / 36, 0.001), `a turned ellipse (${h.src.face.surf?.type}): ${e.k1.toFixed(5)} and ${e.k2.toFixed(5)}`);
    }
    {
      const w = Math.SQRT1_2, surf = { type: 'bspline', ud: 2, vd: 1, nu: 3, nv: 2, uk: [0, 0, 0, 1, 1, 1], vk: [0, 0, 1, 1], range: [0, 1, 0, 1],
        P: [10, 0, 0, 10, 0, 20, 10, 10, 0, 10, 10, 20, 0, 10, 0, 0, 10, 20], W: [1, 1, w, w, 1, 1] };
      const a = 10 * Math.cos(0.7), b = 10 * Math.sin(0.7), c = 10 * Math.cos(0.8), d = 10 * Math.sin(0.8);
      const mesh = { positions: Float64Array.from([a, b, 8, c, d, 8, a, b, 12]), indices: Uint32Array.from([0, 1, 2]) };
      const e = AP.curvatureAt({ mesh, face: { type: 'spline', surf }, tri: 0 }, [(a + c + a) / 3, (b + d + b) / 3, 28 / 3]);
      ok(e.exact && near(e.k1, 0.1, 1e-9) && near(e.k2, 0, 1e-12) && Math.abs(e.dir1[2]) < 1e-9, `a B-spline quarter cylinder r 10: ${e.k1.toFixed(12)} and ${e.k2}`);
    }
  }

  section('symmetry check of faces (analysis-symmetry.js, 0.15 MW.729)');
  {
    const SY = await import(DEV + 'analysis-symmetry.js');
    const yz = { o: [0, 0, 0], n: [1, 0, 0] };
    const names = (r) => r.over || `${r.count.twin} twin, ${r.count.self} itself, ${r.count.none} nothing`;
    const is = (r, twin, self, none) => !r.over && r.count.twin === twin && r.count.self === self && r.count.none === none;
    const kernels = [['mesh kernel', (p) => K.regenerate(p, M)]];
    if (oc) kernels.push(['exact kernel', (p) => B.regenerateBrep(p, oc)]);
    // a 60 × 40 plate, 20 deep, centered on the YZ plane; holes and corner radii differ per case
    const plate = (holes = []) => solid((sk) => { S.addRect(sk, [-30, -20], [30, 20]); for (const [c, r] of holes) S.addCircle(sk, c, r); }, 20);
    const rounded = (rl, rr) => solid((sk) => {
      S.addLine(sk, [-30, -20], [30, -20]); S.addLine(sk, [30, -20], [30, 20 - rr]); S.addArc(sk, [30 - rr, 20 - rr], [30, 20 - rr], [30 - rr, 20]);
      S.addLine(sk, [30 - rr, 20], [-30 + rl, 20]); S.addArc(sk, [-30 + rl, 20 - rl], [-30 + rl, 20], [-30, 20 - rl]); S.addLine(sk, [-30, 20 - rl], [-30, -20]);
    }, 20);
    for (const [label, build] of kernels) {
      const run = (part, plane = yz, tol = 0.01, opt) => { const g = build(part); return { g, r: SY.symmetryAnalysis(g.mesh, plane, tol, opt) }; };
      let a = run(plate());
      ok(is(a.r, 2, 4, 0), `${label}: a box, plane YZ: ${names(a.r)} (the two ends are twins)`);
      ok([...a.r.twinOf].length === 2 && Math.abs(a.r.area.twin - 1600) < 0.01 && Math.abs(a.r.area.total - 8800) < 0.01, `${label}: twins name each other, areas ${a.r.area.twin.toFixed(2)} of ${a.r.area.total.toFixed(2)} mm²`);
      a = run(plate([[[15, 0], 4]]));
      ok(is(a.r, 2, 2, 3), `${label}: a hole on one side: ${names(a.r)} (its wall and the two faces it is cut in are nothing)`);
      a = run(plate([[[15, 0], 4], [[-15, 0], 4]]));
      ok(is(a.r, 4, 4, 0), `${label}: the hole mirrored: ${names(a.r)}`);
      a = run(plate([[[15, 0], 4], [[-15, 0.5], 4]]));
      ok(a.r.count.none === 4, `${label}: the second hole 0.5 mm off: ${names(a.r)} (same areas, the shapes differ)`);
      a = run(rounded(2, 2));
      ok(a.r.count.none === 0, `${label}: equal corner radii 2 and 2: ${names(a.r)}`);
      a = run(rounded(2, 3));
      const bad = [...a.r.classes].filter(([, c]) => c === 'none').length;
      ok(bad === 7 && a.r.count.self === 1, `${label}: radii 2 and 3: ${names(a.r)} (both rounds and their neighbors are nothing, the bottom is itself)`);
      a = run(solid((sk) => S.addCircle(sk, [0, 0], 10), 30));
      ok(is(a.r, 0, 3, 0), `${label}: a cylinder across the plane: ${names(a.r)}`);
      a = run(solid((sk) => { S.addCircle(sk, [-20, 0], 6); S.addCircle(sk, [20, 0], 6); }, 10));
      ok(is(a.r, 6, 0, 0), `${label}: two equal bosses left and right: ${names(a.r)}`);
      a = run(solid((sk) => S.addRect(sk, [0, -10], [30, 10]), 20));
      ok(is(a.r, 0, 1, 5), `${label}: a box beside the plane: ${names(a.r)} (only the face in the plane is itself)`);
      const near = solid((sk) => S.addRect(sk, [-30, -20], [30.004, 20]), 20);
      const loose = run(near, yz, 0.01).r, tight = run(near, yz, 0.001).r;
      ok(loose.count.none === 0 && tight.count.none > 0, `${label}: one end 0.004 mm further out: at 0.01 mm ${names(loose)}; at 0.001 mm ${names(tight)}`);
      const g = build(plate());
      ok(SY.symmetryAnalysis(g.mesh, yz, 0.01, { maxFaces: 3 }).over === 'faces', `${label}: past the face limit it says so`);
      const f = [...a.r.classes.keys()].find((id) => { const p = SY.flatPlaneOfFace(g.mesh, id); return p && Math.abs(p.n[0]) > 0.99; });
      ok(f !== undefined && !SY.flatPlaneOfFace(g.mesh, 999), `${label}: the plane of a flat face is read from its triangles`);
      const col = SY.symmetryColors(g.mesh, SY.symmetryAnalysis(g.mesh, yz, 0.01), { twin: [1, 0, 0], self: [0, 1, 0], none: [0, 0, 1] });
      ok(col.length === g.mesh.indices.length * 3 && col.some((v, i) => i % 3 === 0 && v === 1), `${label}: one color per triangle corner`);
    }
    // two bosses meshed with different densities (40 and 56 pieces round)
    {
      const P0 = [], I = [], F = [];
      const boss = (cx, n, face) => {
        const base = P0.length / 3, r = 6;
        for (const z of [0, 10]) for (let k = 0; k < n; k++) P0.push(cx + r * Math.cos(2 * Math.PI * k / n), r * Math.sin(2 * Math.PI * k / n), z);
        for (const z of [0, 10]) P0.push(cx, 0, z);
        for (let k = 0; k < n; k++) {
          const a = base + k, b = base + (k + 1) % n, c = a + n, d = b + n;
          I.push(a, b, d, a, d, c); F.push(face, face);
          I.push(base + 2 * n, b, a); F.push(face + 1);
          I.push(base + 2 * n + 1, c, d); F.push(face + 2);
        }
      };
      boss(-20, 40, 0); boss(20, 56, 3);
      const mesh = { positions: Float64Array.from(P0), indices: Uint32Array.from(I), triFace: Int32Array.from(F) };
      const r = SY.symmetryAnalysis(mesh, yz, 0.01);
      ok(is(r, 6, 0, 0), `two bosses with 40 and 56 pieces round: ${names(r)} (the chord allowance is ${r.chord.toFixed(4)} mm)`);
    }
    ok(JSON.stringify(SY.cleanSymmetry({ plane: 'yz', tol: 0.05 })) === '{"plane":"yz","tol":0.05}' && SY.cleanSymmetry({ plane: 'ab' }) === null && SY.cleanSymmetry({ plane: { face: 'f1.end' }, tol: 9 }).tol === 0.01, 'the kept setting is checked when a file is read');
    const kept = P.newPart('A'); kept.symmetryCheck = { plane: { face: 'f2.end' }, tol: 0.2 };
    ok(JSON.stringify(P.readPart(JSON.parse(P.toJSON(kept))).symmetryCheck) === JSON.stringify(kept.symmetryCheck), 'plane and tolerance are saved in the part and read again');
  }

  section('curvature hairs (analysis.js, 0.14 MW.528)');
  {
    // a tube r 10, 40 long along Y, 8 rows × 64 around: outward (or flipped inward) facets
    const tube = (r, flip, rows = 8, seg = 64, len = 40) => {
      const pos = [], idx = [];
      for (let i = 0; i <= rows; i++) for (let k = 0; k < seg; k++) { const a = 2 * Math.PI * k / seg; pos.push(r * Math.cos(a), len * i / rows, r * Math.sin(a)); }
      for (let i = 0; i < rows; i++) for (let k = 0; k < seg; k++) {
        const a = i * seg + k, b = i * seg + (k + 1) % seg, c = (i + 1) * seg + k, d = (i + 1) * seg + (k + 1) % seg;
        // outward: x × y gives the normal for (a, c, b)? the winding is checked against the radial direction below
        idx.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
      }
      return { positions: Float64Array.from(pos), indices: Uint32Array.from(idx) };
    };
    const outward = (mesh, h) => { let n = 0, o = 0; for (let i = 0; i < h.count; i++) { const dx = h.ends[i * 3] - h.feet[i * 3], dz = h.ends[i * 3 + 2] - h.feet[i * 3 + 2], fx = h.feet[i * 3], fz = h.feet[i * 3 + 2]; if (Math.hypot(dx, dz) > 1e-9) { n++; if (dx * fx + dz * fz > 0) o++; } } return { n, o }; };
    let m = tube(10, false);
    // find the winding that faces out: the first facet's normal against its radial direction
    const faceOut = (mm) => { const P = mm.positions, I = mm.indices, a = I[0] * 3, b = I[1] * 3, c = I[2] * 3; const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]]; const nx = u[1] * v[2] - u[2] * v[1], nz = u[0] * v[1] - u[1] * v[0]; return nx * P[a] + nz * P[a + 2] > 0; };
    if (!faceOut(m)) m = tube(10, true);
    const h = AN.curvatureHairs(m, { spacing: 4, scale: 100, measure: 'mean' });
    const lens = []; for (let i = 0; i < h.count; i++) lens.push(Math.hypot(h.ends[i * 3] - h.feet[i * 3], h.ends[i * 3 + 1] - h.feet[i * 3 + 1], h.ends[i * 3 + 2] - h.feet[i * 3 + 2]));
    const mid = lens.filter((x) => x > 0); mid.sort((x, y) => x - y);
    const med = mid[Math.floor(mid.length / 2)];
    ok(h.count > 20 && Math.abs(med - 100 / 20) < 0.5, `a tube r 10: mean hair length is scale / (2r) = 5 (median ${med?.toFixed(3)}, ${h.count} hairs)`);
    const og = outward(m, h);
    ok(og.n > 20 && og.o === og.n, `on the outside of a tube every hair points out (${og.o} of ${og.n})`);
    ok(Math.abs(h.radius - 10) < 0.8, `the largest bending found reads as a radius of about 10 mm (${h.radius.toFixed(3)})`);
    const hi = AN.curvatureHairs(tube(10, !faceOut(tube(10, false))), { spacing: 4, scale: 100 });
    const oi = outward(null, hi);
    ok(oi.n > 20 && oi.o === oi.n, `on the inside of a tube (the part's material outside it) every hair points into the material, away from the axis (${oi.o} of ${oi.n})`);
    // a plane: every hair zero
    const pp = [], pi = []; for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) pp.push(x * 5, y * 5, 0); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = y * 9 + x; pi.push(a, a + 1, a + 9, a + 1, a + 10, a + 9); }
    const pl = AN.curvatureHairs({ positions: Float64Array.from(pp), indices: Uint32Array.from(pi) }, { spacing: 5, scale: 100 });
    let zmax = 0; for (let i = 0; i < pl.count * 3; i++) zmax = Math.max(zmax, Math.abs(pl.ends[i] - pl.feet[i]));
    ok(pl.count > 10 && zmax < 1e-9, `on a plane every hair is zero (${pl.count} feet, longest ${zmax})`);
    // the cap, and spacing halved ≈ four times the hairs
    const capped = AN.curvatureHairs(m, { spacing: 0.5, scale: 'auto', maxCount: 300 });
    ok(capped.count <= 300 && capped.thinned && capped.spacing > 0.5, `the count cap holds: ${capped.count} hairs, grid thinned to ${capped.spacing.toFixed(2)}`);
    const c1 = AN.curvatureHairs(pl.count ? { positions: Float64Array.from(pp), indices: Uint32Array.from(pi) } : m, { spacing: 4 }).count, c2 = AN.curvatureHairs({ positions: Float64Array.from(pp), indices: Uint32Array.from(pi) }, { spacing: 2 }).count;
    ok(c2 / c1 > 3 && c2 / c1 < 5, `spacing halved gives about four times the hairs (${c1} → ${c2})`);
    // auto scale: the typical longest hair is 8% of the part's size
    const au = AN.curvatureHairs(m, { spacing: 4 });
    ok(Math.abs(au.scale * (1 / 20) - 0.08 * au.diag) < 0.1 * 0.08 * au.diag, `auto scale reaches ${au.scale.toFixed(2)} mm of hair per 1/mm`);
  }

  // 0.15 MW.641: continuity over the edges of a solid part (solid-continuity.js), on the mesh kernel (faceted) and the exact kernel
  section('continuity of the faces of a part (solid-continuity.js)');
  {
    const SC = await import(DEV + 'solid-continuity.js');
    const rad = 2 * Math.PI / 180, dy = Math.tan(rad) * 20;
    const kinked = () => solid((sk) => { S.addLine(sk, [0, 0], [20, 0]); S.addLine(sk, [20, 0], [40, dy]); S.addLine(sk, [40, dy], [40, -10]); S.addLine(sk, [40, -10], [0, -10]); S.addLine(sk, [0, -10], [0, 0]); }, 10);
    const filleted = (regen) => { const part = solid((sk) => S.addRect(sk, [0, 0], [40, 30]), 10); const r = regen(part); const e = r.edges.find((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) < 1e-6); P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 5 }); return part; };
    const kernels = [['mesh kernel', (p) => K.regenerate(p, M), true]];
    if (oc) kernels.push(['exact kernel', (p) => B.regenerateBrep(p, oc), false]);
    for (const [label, regen, faceted] of kernels) {
      const box = SC.solidEdgeReport(regen(solid((sk) => S.addRect(sk, [0, 0], [40, 30]), 10)));
      ok(box.faceted === faceted && box.checked === 0 && box.sharp === 12 && box.misses.length === 0, `${label}: a plain box: its 12 corners are sharp and left out, no misses (checked ${box.checked}, sharp ${box.sharp})`);
      const fr = SC.solidEdgeReport(regen(filleted(regen)));
      ok(fr.misses.length === 0 && fr.checked === 2 && fr.edges.every((e) => e.angle < 0.05 && e.cls === 'G1') && fr.sharp >= 8, `${label}: a box with one edge rounded (r 5): the two tangent joins are no miss (angles ${fr.edges.map((e) => e.angle.toFixed(3))}), ${fr.sharp} sharp left out`);
      const lim = SC.solidEdgeReport(regen(kinked()), { sharpDeg: 1 });
      ok(lim.misses.length === 0 && lim.checked === 0, `${label}: the sharp-edge limit at 1° leaves the 2° kink out as a corner`);
      const k = SC.solidEdgeReport(regen(kinked()));
      ok(k.misses.length === 1 && Math.abs(k.misses[0].angle - 2) < 0.05 && k.misses[0].miss === 'g1' && k.sharp >= 8, `${label}: a plate bent by 2°: one miss at ${k.misses[0]?.angle.toFixed(2)}°`);
      const pr = SC.continuityProblems(k);
      ok(pr.length === 1 && pr[0].source.name === 'partcraft.continuity' && pr[0].about[0].kind === 'edge' && pr[0].found.value === 2 && pr[0].msg.key === 'cont.prob.g1' + (faceted ? '.f' : ''), `${label}: it is one Problems line (${pr[0]?.msg.key}) about the edge, ${pr[0]?.found.value}°`);
      const wide = SC.solidEdgeReport(regen(kinked()), { tol: { g1: 3 } });
      ok(wide.misses.length === 0 && wide.checked === 1, `${label}: with the angle tolerance at 3° the 2° kink passes`);
      const g2 = SC.solidEdgeReport(regen(filleted(regen)), { want: 'G2' });
      if (faceted) ok(g2.misses.length === 0 && g2.unmeasured === 2 && g2.edges.every((e) => e.dk === null), `${label}: G2 is not reported on faceted faces (unmeasured ${g2.unmeasured})`);
      else ok(g2.misses.length === 2 && g2.misses.every((m) => m.miss === 'g2' && Math.abs(m.dk - 0.2) < 1e-6), `${label}: asked for G2 the round-to-flat joins differ by 1/5 mm⁻¹ (${g2.misses.map((m) => m.dk)})`);
    }
    ok(SC.solidEdgeReport(null).checked === 0 && SC.solidEdgeReport({ mesh: null }).misses.length === 0, 'no build: an empty report');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await runAnalysisTests({ ok, section, M, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

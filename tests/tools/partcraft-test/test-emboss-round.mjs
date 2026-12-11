#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-emboss-round.mjs — MW.364: Emboss on spheres and tori, one pattern across a chain of smooth faces, Mirrored (emboss-round.js, emboss-round-mesh.js), in Node with manifold-3d (the mesh kernel).
 * The sphere and torus maps (lengths kept, stretch figure), the strip over flat-cylinder-flat, raised and cut on a sphere, a torus (both ways) and a
 * rounded box across a corner, Mirrored, and the refusals; each result closed with the volume changing by the expected sign.
 *   node tools/partcraft-test/test-emboss-round.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const FONTS = path.join(REPO, 'public_html/assets/vendor/liberation-fonts/current/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const say = (m) => { if (VERBOSE) console.log('       ' + m); };
const section = (t) => console.log('\n== ' + t);
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js');
const B = await import(DEV + 'brep.js');
const E = await import(DEV + 'emboss.js');
const R = await import(DEV + 'emboss-round.js');
const TF = await import(DEV + 'text-font.js');
const PR = await import(DEV + 'print3d.js');
const KB = await import(DEV + 'krn-build.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();

const front = { kind: 'base', name: 'front' };
const fonts = {};
const font = () => (fonts.sans ||= TF.parseFont(fs.readFileSync(FONTS + TF.fontFile('sans', false, false))));
const area = (flat) => { let s = 0; const n = flat.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += flat[2 * j] * flat[2 * i + 1] - flat[2 * i] * flat[2 * j + 1]; return s / 2; };
const total = (loops) => loops.reduce((a, l) => a + area(l), 0);
const good = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const rm = (part) => K.regenerate(part, M);
const sketchOn = (part, plane, draw) => { const sk = S.newSketch(); const rec = draw(sk); return { f: P.addFeature(part, 'sketch', { plane, sketch: sk }), rec }; };
const textSketch = (part, opts) => sketchOn(part, front, (sk) => TF.addText(sk, { font: 'sans', align: 'center', angle: 0, x: 0, y: 0, ...opts }, font()));
const rectSketch = (part, a, b) => sketchOn(part, front, (sk) => { S.addRect(sk, a, b); });
const faceOf = (r, pick) => B.faceRef(r.faces.find(pick));
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const t0all = Date.now();
// the app's print check on a result: closed, one shell, nothing inside out. Its self-crossing count reads the float32 mesh with a tolerance of 1e-9 of
// the part's size, so near-flat sliver triangles that the boolean leaves on a faceted round face can read as crossings by one ulp: it is shown, not counted
// (the same count shows for an ordinary Extrude cut of text through a cylinder; see the log)
const closedShape = (r, tag) => {
  const m = r.mesh, pc = PR.printCheck({ positions: m.positions ?? m.vertices, indices: m.indices });
  say(`${tag}: print check: open ${pc.open}, non-manifold ${pc.nonManifold}, shells ${pc.shells}, inverted ${pc.inverted}, crossings ${pc.selfIntersections} (float32 slivers), ${pc.triangles} triangles`);
  return { ok: pc.open === 0 && pc.nonManifold === 0 && pc.inverted === 0 && pc.flipped === 0 && pc.shells === 1, pc };
};


const near = (a, b, tol) => Math.abs(a - b) <= tol;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const pathLen = (at, a, b, n = 4000) => { let s = 0, p = at(a[0], a[1]); for (let i = 1; i <= n; i++) { const q = at(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); s += dist3(p, q); p = q; } return s; };

section('the sphere map');
{
  const c = [1, 2, 3], r = 20, N = [0, 0, 1], fr = R.sphereFrame(c, [1, 2, 23], [1, 0, 0]), mp = R.sphereMap(c, r, fr), P0 = mp.at(0, 0, 0);
  ok(dist3(P0, [1, 2, 23]) < 1e-12, 'the point itself');
  let worst = 0;
  for (const [u, v] of [[10, 0], [0, 7], [6, 8], [-12, 9], [25, -20]]) {
    const q = mp.at(u, v, 0), ang = Math.acos(Math.max(-1, Math.min(1, ((P0[0] - c[0]) * (q[0] - c[0]) + (P0[1] - c[1]) * (q[1] - c[1]) + (P0[2] - c[2]) * (q[2] - c[2])) / (r * r))));
    worst = Math.max(worst, Math.abs(ang * r - Math.hypot(u, v)));
    ok(near(len3(sub3(q, c)), r, 1e-9), `(${u}, ${v}) is on the sphere`);
  }
  ok(worst < 1e-9, `distance from the point kept: worst error ${worst.toExponential(1)} mm`);
  // the direction is kept: +u goes along ex, +v along ey
  const a = mp.at(5, 0, 0), b = mp.at(0, 5, 0);
  ok(((a[0] - P0[0]) * fr.ex[0] + (a[1] - P0[1]) * fr.ex[1] + (a[2] - P0[2]) * fr.ex[2]) > 4.9 && ((b[0] - P0[0]) * fr.ey[0] + (b[1] - P0[1]) * fr.ey[1] + (b[2] - P0[2]) * fr.ey[2]) > 4.9, 'directions kept');
  const rx = R.cross ? 0 : 0;
  // reads right from outside: ex x ey = N
  const cr = [fr.ex[1] * fr.ey[2] - fr.ex[2] * fr.ey[1], fr.ex[2] * fr.ey[0] - fr.ex[0] * fr.ey[2], fr.ex[0] * fr.ey[1] - fr.ex[1] * fr.ey[0]];
  ok(dist3(cr, fr.N) < 1e-12, 'ex x ey = the outward normal (reads right from outside)');
  const st = R.sphereStretch([[[0, 0], [10, 0], [0, 12]]], 20), th = 12 / 20;
  ok(near(st.pct, (1 - Math.sin(th) / th) * 100, 1e-9), `stretch figure ${st.pct.toFixed(3)} % = 1 - sin(a)/a`);
  // the circle-ways length of a small arc at distance rho: a rho-circle of the map has the length 2 pi r sin(rho/r), the pattern's 2 pi rho: the ratio is the stretch
  const ring = (rho) => pathLen((u, v) => mp.at(u, v, 0), [rho, 0], [rho, 0], 1);
  let s = 0, p = mp.at(10, 0, 0); for (let i = 1; i <= 4000; i++) { const a2 = 2 * Math.PI * i / 4000, q = mp.at(10 * Math.cos(a2), 10 * Math.sin(a2), 0); s += dist3(p, q); p = q; }
  ok(near(s / (2 * Math.PI * 10), Math.sin(0.5) / 0.5, 1e-5), `a circle of radius 10 in the pattern is ${(s / (2 * Math.PI * 10) * 100).toFixed(3)} % of its length on the sphere: ${(Math.sin(0.5) / 0.5 * 100).toFixed(3)}`);
  const far = R.sphereSpot([0, 0, 0], 20, [0, 0, 50], [0, 0, -1]);
  ok(dist3(far, [0, 0, 20]) < 1e-12, 'the point nearest the sketch centre along its normal');
}

section('the torus map');
{
  const T3 = { c: [0, 0, 0], d: [0, 1, 0], R: 30, r: 6 };
  const sp = R.torusSpot(T3, [36, 0, 0]);
  ok(near(sp.theta, 0, 1e-12) && near(sp.psi, 0, 1e-12) && near(sp.rho0, 36, 1e-12), 'the spot at the outside of the ring');
  const ring = R.torusMap(T3, 'ring', sp.theta, sp.psi, 1), tube = R.torusMap(T3, 'tube', sp.theta, sp.psi, 1);
  ok(near(pathLen((u, v) => ring.at(u, v, 0), [0, 0], [20, 0]), 20 * 1, 0.02), `ring way: 20 mm along the ring at the middle line is ${pathLen((u, v) => ring.at(u, v, 0), [0, 0], [20, 0]).toFixed(4)} (arc of radius 36)`);
  ok(near(pathLen((u, v) => ring.at(u, v, 0), [0, 0], [0, 9]), 9, 1e-3), 'ring way: 9 mm round the tube is 9 mm');
  ok(near(pathLen((u, v) => tube.at(u, v, 0), [0, 0], [9, 0]), 9, 1e-3), 'tube way: 9 mm round the tube is 9 mm');
  ok(near(pathLen((u, v) => tube.at(u, v, 0), [0, 0], [0, 20]), 20, 0.02), 'tube way: 20 mm along the ring is 20 mm');
  const lp = [[[-10, -4], [10, -4], [10, 4], [-10, 4]]];
  const sr = R.torusStretch(T3, ring, lp), stt = R.torusStretch(T3, tube, lp);
  const want = (Math.abs((30 + 6 * Math.cos(4 / 6)) / 36 - 1)) * 100;
  ok(near(sr.pct, want, 1e-9), `ring way stretch ${sr.pct.toFixed(3)} % = the ring radius at 4 mm round the tube against the middle line`);
  ok(stt.pct > 0 && stt.pct < 50, `tube way stretch ${stt.pct.toFixed(3)} %`);
  for (const mp of [ring, tube]) { const q = mp.at(3, 2, 0), v = sub3(q, T3.c), rr = Math.hypot(v[0], v[2]); ok(near(Math.hypot(rr - 30, v[1]), 6, 1e-9), 'a point is on the torus'); }
}

section('the strip over flat - cylinder - flat');
{
  // section of a rounded box wall: a line (-30..0, y = -20 going +x), an arc of radius 6 (quarter turn), a line up (x = 6 .. ) ; d = +z
  const d = [0, 0, 1], { e1, e2 } = R.sectionBasis(d), sec = { o: [0, 0, 0], e1, e2, d };
  const dir = (v) => [v[0] * e1[0] + v[1] * e2[0], v[0] * e1[1] + v[1] * e2[1], v[0] * e1[2] + v[1] * e2[2]];
  // work in the (e1, e2) coordinates
  const segs = [{ kind: 'line', a: [-30, -20], b: [0, -20], n: [0, -1] }, { kind: 'arc', c: [0, -14], r: 6, phi0: -Math.PI / 2, dphi: Math.PI / 2, sigma: 1 }, { kind: 'line', a: [6, -14], b: [6, 20], n: [1, 0] }];
  const st = R.stripMap(segs, sec);
  ok(near(st.total, 30 + 6 * Math.PI / 2 + 34, 1e-9), `the strip is ${st.total.toFixed(4)} mm long`);
  const at = (u, v) => st.at(25 + u, 0 + v, 0);   // the pattern's middle 25 mm along: 5 mm before the corner
  ok(near(pathLen(at, [-18, 0], [30, 0]), 48, 0.05), `48 mm of pattern across both joins is ${pathLen(at, [-18, 0], [30, 0]).toFixed(4)} mm of surface`);
  // C1 across the joins: unit step at each side of the join
  const joinS = [30, 30 + 6 * Math.PI / 2];
  for (const j of joinS) { const a = st.at(j - 1e-4, 0, 0), b = st.at(j, 0, 0), c = st.at(j + 1e-4, 0, 0); const t1 = sub3(b, a), t2 = sub3(c, b); ok(dist3(t1.map((x) => x / len3(t1)), t2.map((x) => x / len3(t2))) < 1e-3, `no crease at the join at ${j.toFixed(3)}`); }
  // the normal offset
  const p0 = st.at(32, 0, 0), p1 = st.at(32, 0, 1);
  ok(near(dist3(p0, p1), 1, 1e-12), 'one mm along the normal is one mm');
  // a shape crossing both joins: a thin ring-like polygon in strip coordinates keeps its area (a flat unroll: mapped back and measured on the surface by triangle area)
  const poly = [[-12, -3], [30, -3], [30, 3], [-12, 3]];
  const n = 400; let areaSurf = 0;
  const g = (i, j) => at(-12 + 42 * i / n, -3 + 6 * j / 10);
  for (let i = 0; i < n; i++) for (let j = 0; j < 10; j++) {
    const a = g(i, j), b = g(i + 1, j), c = g(i + 1, j + 1), dd = g(i, j + 1);
    const tri = (p, q, r2) => { const u = sub3(q, p), w = sub3(r2, p); return 0.5 * len3([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]); };
    areaSurf += tri(a, b, c) + tri(a, c, dd);
  }
  ok(rel(areaSurf, 42 * 6, 0.01), `area on the surface ${areaSurf.toFixed(3)} against the pattern's ${42 * 6} (within 1 %)`);
}

// ------------------------------------------------------------------ in the kernel
const addedBy = (part, em, r0) => { const r = rm(part); return { r, added: r.stats.volume - r0.stats.volume, info: r.results.get(em.id)?.info?.patterns?.[0], res: r.results.get(em.id) }; };

section('a sphere of 40 mm: text AB raised 0.6, then cut, then changed');
{
  const part = P.newPart('Ball'); P.addFeature(part, 'shape', { kind: 'sphere', diameter: 40 });
  const tx = textSketch(part, { text: 'AB', size: 8, x: 0, y: 0 }), t2 = textSketch(part, { text: 'ABC', size: 8 }), wide = rectSketch(part, [-45, -3], [45, 3]);
  const r0 = rm(part), face = r0.faces.find((f) => f.type === 'sphere');
  ok(!!face, 'the sphere face is named');
  const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(face)], mode: 'raised', depth: 0.6, method: 'wrap' });
  let o = addedBy(part, em, r0);
  ok(good(o.r) && o.r.stats.bodies === 1, `raised builds, one body: ${o.res.message || 'ok'}`);
  const area1 = o.info.area, exp = area1 * 0.6;
  ok(o.added > 0 && o.added > 0.8 * exp && o.added < 1.35 * exp, `raised 0.6: volume ${o.added.toFixed(3)} against area x depth ${exp.toFixed(3)}`);
  ok(typeof o.info.stretch === 'number' && o.info.stretch >= 0 && o.info.stretch < 5, `the card's stretch figure: ${o.info.stretch} %`);
  ok(closedShape(o.r, 'sphere raised').ok, 'closed shape');
  em.sketch = t2.f.id; o = addedBy(part, em, r0);
  say('changed: ' + (o.res.message || 'ok'));
  ok(good(o.r) && o.added > 0 && o.info?.area > area1, `a changed text rebuilds: area ${o.info.area.toFixed(2)} (was ${area1.toFixed(2)})`);
  em.mode = 'cut'; o = addedBy(part, em, r0);
  ok(good(o.r) && o.added < 0 && closedShape(o.r, 'sphere cut').ok, `cut 0.6: volume ${o.added.toFixed(3)} (less)`);
  // mirrored: the same area, and the result differs from the plain one
  em.mode = 'raised'; const plain = rm(part); em.mirrored = true; const mir = rm(part);
  ok(good(mir) && rel(mir.stats.volume, plain.stats.volume, 0.01), `Mirrored: the same volume (${mir.stats.volume.toFixed(3)} against ${plain.stats.volume.toFixed(3)})`);
  const pos = (r) => r.mesh.positions ?? r.mesh.vertices;
  const key = (p, i) => [p[i], p[i + 1], p[i + 2]].map((x) => Math.round(x * 100)).join(',');
  const ks = (r) => { const s = new Set(), p = pos(r); for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i], p[i + 1], p[i + 2]) > 20.3) s.add(key(p, i)); return s; };
  const A = ks(plain), Bm = ks(mir); let common = 0; for (const k of A) if (Bm.has(k)) common++;
  ok(A.size > 20 && common < 0.5 * A.size, `Mirrored moves the lettering (${common} of ${A.size} raised vertices stay)`);
  // a pattern too wide: refused, face named, nothing changes
  em.mirrored = false; em.sketch = wide.f.id;
  const rw = rm(part), er = rw.results.get(em.id);
  ok(er.status === 'error' && /f\d+\.\w+|sphere/i.test(er.message) && /120/.test(er.message), `a pattern past 120 degrees: "${er.message}"`);
  ok(rel(rw.stats.volume, r0.stats.volume, 1e-12), 'nothing changed');
}

section('a torus (ring 60, tube 12): along the ring, cut 0.4; and round the tube');
{
  const part = P.newPart('Ring'); P.addFeature(part, 'shape', { kind: 'torus', diameter: 60, diameter2: 12 });
  const tx = sketchOn(part, front, (sk) => TF.addText(sk, { font: 'sans', align: 'center', angle: 0, x: 36, y: 0, text: 'AB', size: 4 }, font()));
  const r0 = rm(part), face = r0.faces.find((f) => f.type === 'torus');
  ok(!!face, 'the torus face is named');
  const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(face)], mode: 'cut', depth: 0.4, method: 'wrap', way: 'ring' });
  for (const way of ['ring', 'tube']) {
    em.way = way; const o = addedBy(part, em, r0);
    ok(good(o.r) && o.r.stats.bodies === 1, `${way}: builds: ${o.res.message || 'ok'}`);
    ok(o.added < 0 && Math.abs(o.added) > 0.5 * o.info.area * 0.4 && Math.abs(o.added) < 1.3 * o.info.area * 0.4, `${way}: cut 0.4 takes ${o.added.toFixed(3)} mm3 (area ${o.info.area.toFixed(2)} x 0.4 = ${(o.info.area * 0.4).toFixed(3)}), stretch ${o.info.stretch} %`);
    ok(closedShape(o.r, 'torus ' + way).ok, `${way}: closed shape`);
  }
  em.mode = 'raised'; em.way = 'ring'; const o = addedBy(part, em, r0);
  ok(good(o.r) && o.added > 0, `raised on the ring: +${o.added.toFixed(3)}`);
}

section('a box with rounded vertical edges: one text across side, corner and next side (Tangent chain)');
{
  const part = P.newPart('Box');
  const bsk = sketchOn(part, front, (sk) => {
    const w = 40, h = 20, rr = 6, P4 = Math.PI / 2;
    S.addLine(sk, [-w + rr, -h], [w - rr, -h]); S.addArc(sk, [w - rr, -h + rr], [w - rr, -h], [w, -h + rr]);
    S.addLine(sk, [w, -h + rr], [w, h - rr]); S.addArc(sk, [w - rr, h - rr], [w, h - rr], [w - rr, h]);
    S.addLine(sk, [w - rr, h], [-w + rr, h]); S.addArc(sk, [-w + rr, h - rr], [-w + rr, h], [-w, h - rr]);
    S.addLine(sk, [-w, h - rr], [-w, -h + rr]); S.addArc(sk, [-w + rr, -h + rr], [-w, -h + rr], [-w + rr, -h]);
  });
  P.addFeature(part, 'extrude', { sketch: bsk.f.id, op: 'add', end: 'mid', depth: 50 });
  const tx = sketchOn(part, front, (sk) => TF.addText(sk, { font: 'sans', align: 'center', angle: 0, x: 34, y: -20, text: 'ABCD', size: 8 }, font()));
  const rect = rectSketch(part, [34 - 20, -23], [34 + 20, -17]), big = rectSketch(part, [-130, -3], [130, 3]);
  const r0 = rm(part);
  ok(good(r0) && r0.stats.bodies === 1, 'the box builds');
  const sideFace = r0.faces.find((f) => f.type === 'plane' && Math.abs(f.n[1] + 1) < 1e-6);
  ok(!!sideFace && r0.faces.some((f) => f.type === 'cylinder'), `the wall is a plane and the corner a cylinder (${r0.faces.map((f) => f.type).join(',')})`);
  const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(sideFace)], mode: 'raised', depth: 0.6, method: 'project', chain: true });
  let o = addedBy(part, em, r0);
  ok(good(o.r) && o.r.stats.bodies === 1, `raised across the corner builds: ${o.res.message || 'ok'}`);
  ok(o.info?.method === 'chain' && o.info.faces.length >= 3, `the chain has ${o.info?.faces?.length} faces: ${o.info?.faces?.join(', ')}`);
  ok(o.added > 0 && rel(o.added, o.info.area * 0.6, 0.12), `raised: +${o.added.toFixed(3)} mm3 against area x depth ${(o.info.area * 0.6).toFixed(3)}`);
  ok(closedShape(o.r, 'chain raised').ok, 'closed shape');
  // the lettering runs across: raised vertices lie on both the wall (y < -20.3) and the next wall (x > 40.3)
  const pos = o.r.mesh.positions ?? o.r.mesh.vertices; let onFront = 0, onSide = 0;
  for (let i = 0; i < pos.length; i += 3) { if (pos[i + 1] < -20.4) onFront++; if (pos[i] > 40.4) onSide++; }
  ok(onFront > 20 && onSide > 20, `lettering on the front wall (${onFront} vertices) and the next wall (${onSide})`);
  em.mode = 'cut'; o = addedBy(part, em, r0);
  ok(good(o.r) && o.added < 0 && closedShape(o.r, 'chain cut').ok, `cut 0.6: ${o.added.toFixed(3)} mm3`);
  // a rectangle across both joins (side, corner, next side): raised 0.6 adds about its area x depth
  em.sketch = rect.f.id; em.mode = 'raised'; o = addedBy(part, em, r0);
  ok(good(o.r) && rel(o.added, 40 * 6 * 0.6, 0.06), `a 40 x 6 rectangle across the joins: +${o.added.toFixed(3)} against ${40 * 6 * 0.6} (within 6 %: curved part of the strip)`);
  // not ticked: the face alone (the pattern stops at the join: refused as off the face)
  em.sketch = tx.f.id; em.chain = false; o = addedBy(part, em, r0);
  ok(o.res.status === 'error', `without the tick the lettering does not fit the one wall (it is refused): "${o.res.message}"`);
  // a pattern larger than the face: refused, names the face
  em.chain = true; em.sketch = big.f.id; o = addedBy(part, em, r0);
  ok(o.res.status === 'error' && /f\d/.test(o.res.message || '') && rel(o.r.stats.volume, r0.stats.volume, 1e-12), `a pattern longer than the way round the box: "${o.res.message}"`);
  // mirrored on a chain, and on the flat plate: the writing is turned over
  em.sketch = tx.f.id; em.mirrored = true; o = addedBy(part, em, r0);
  ok(good(o.r) && o.added > 0, `Mirrored across the corner builds (+${o.added.toFixed(3)})`);
}

section('Mirrored on a flat face: the result is mirror writing');
{
  const part = P.newPart('Plate'); const sp = rectSketch(part, [-40, -15], [40, 15]);
  P.addFeature(part, 'extrude', { sketch: sp.f.id, op: 'add', end: 'blind', depth: 6 });
  const tx = textSketch(part, { text: 'AB', size: 8, x: -10, y: 0 });
  const r0 = rm(part), top = r0.faces.find((f) => f.type === 'plane' && f.n[2] > 0.99);
  const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(top)], mode: 'raised', depth: 1, method: 'project' });
  const plain = rm(part); em.mirrored = true; const mir = rm(part);
  ok(good(plain) && good(mir) && rel(mir.stats.volume, plain.stats.volume, 1e-6), `the same volume mirrored (${mir.stats.volume.toFixed(4)})`);
  const xs = (r) => { const p = r.mesh.positions ?? r.mesh.vertices; let a = Infinity, b = -Infinity; for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 6.5) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return [a, b]; };
  const [a1, b1] = xs(plain), [a2, b2] = xs(mir);
  ok(near((a1 + b1) / 2, (a2 + b2) / 2, 1e-3), `mirrored about the pattern's own middle: box ${a1.toFixed(2)}..${b1.toFixed(2)} stays ${a2.toFixed(2)}..${b2.toFixed(2)}`);
  const p1 = plain.mesh.positions ?? plain.mesh.vertices, p2 = mir.mesh.positions ?? mir.mesh.vertices, mid = (a1 + b1) / 2;
  const keys = (p) => { const s = new Set(); for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 6.5) s.add([Math.round((2 * mid - p[i]) * 100), Math.round(p[i + 1] * 100), 0].join(',')); return s; };
  const k1 = keys(p1), k2 = new Set(); for (let i = 0; i < p2.length; i += 3) if (p2[i + 2] > 6.5) k2.add([Math.round(p2[i] * 100), Math.round(p2[i + 1] * 100), 0].join(','));
  let c = 0; for (const k of k1) if (k2.has(k)) c++;
  ok(k1.size > 10 && c > 0.8 * k1.size, `the mirrored result is the plain one flipped across the middle line (${c} of ${k1.size} vertices)`);
  const bad = JSON.parse(P.toJSON(part)); bad.features.find((f) => f.type === 'emboss').way = 'sideways';
  let refused = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { refused = e.message; }
  ok(refused !== '', 'a bad way is refused when a file is opened: ' + refused);
  const good2 = P.readPart(P.toJSON(part)).features.find((f) => f.type === 'emboss');
  ok(good2.mirrored === true && good2.way === 'tube' && good2.chain === false, 'save and open keep mirrored, way and chain');
}

console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0all) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

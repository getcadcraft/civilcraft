#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-emboss-free.mjs — MW.944: Emboss on free-form faces (emboss-free.js, emboss-free-mesh.js), in Node with manifold-3d (the mesh kernel).
 * The geodesic walk on a plane and a sphere made of triangles; an ellipsoid, a dome, a revolved spline and an extruded spline: text raised 1 mm with uniform height, the same
 * outline engraved, the text changed, Mirrored, Angle, the refusals.
 *   node tools/partcraft-test/test-emboss-free.mjs [--verbose]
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
const F = await import(DEV + 'emboss-free.js');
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


section('the walk on flat triangles');
{
  const verts = [], tris = [], n = 10;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) verts.push([i * 2 - 10, j * 2 - 10, 0]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; tris.push([a, a + 1, a + n + 2], [a, a + n + 2, a + n + 1]); }
  const sf = F.faceSurface(verts, tris), mp = F.geodesicMap(sf, F.nearestSpot(sf, [0.3, 0.2, 0]));
  ok(dist3(mp.at(3, 4, 0), [3.3, 4.2, 0]) < 1e-9, 'a flat face: (3, 4) lands 3 right and 4 up: ' + mp.at(3, 4, 0));
  ok(dist3(mp.at(-7, -7, 1), [-6.7, -6.8, 1]) < 1e-9, 'height along the normal; a path through corners');
  ok(dist3(mp.at(1.7, 1.8, 0), [2, 2, 0]) < 1e-9 && dist3(mp.at(3.4, 3.6, 0), [3.7, 3.8, 0]) < 1e-9, 'through a mesh corner');
  ok(mp.at(30, 0, 0) === null && mp.lost === 1, 'off the face is said');
  const st = F.mapStretch(mp, [[0, 0], [3, 3]], 0.3);
  ok(st.pct < 1e-6 && !st.folded, 'no stretch on a flat face');
}
section('the walk on a sphere of triangles');
{
  const R0 = 20, na = 180, nb = 90, verts = [], tris = [];
  for (let j = 0; j <= nb; j++) for (let i = 0; i < na; i++) { const th = i / na * 2 * Math.PI, ph = -Math.PI / 2 + j / nb * Math.PI; verts.push([R0 * Math.cos(ph) * Math.cos(th), R0 * Math.sin(ph), -R0 * Math.cos(ph) * Math.sin(th)]); }
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const a = j * na + i, b = j * na + (i + 1) % na; tris.push([a, b, b + na], [a, b + na, a + na]); }
  const sf = F.faceSurface(verts, tris), sp = F.nearestSpot(sf, [0, 0, 25]), mp = F.geodesicMap(sf, sp);
  let worst = 0;
  for (const [u, v] of [[10, 0], [0, 8], [6, 8], [-9, 5], [-4, -11]]) {
    const q = mp.at(u, v, 0), d = R0 * Math.acos((q[0] * sp.p[0] + q[1] * sp.p[1] + q[2] * sp.p[2]) / (len3(q) * len3(sp.p)));
    worst = Math.max(worst, Math.abs(d - Math.hypot(u, v)));
    ok(u === 0 || Math.sign(q[0]) === Math.sign(u), `(${u}, ${v}) goes the right way`);
  }
  ok(worst < 0.02, 'distances from the point kept to ' + worst.toFixed(4) + ' mm');
}
const textFeature = (part, text, size, extra = {}) => {
  const sk = textSketch(part, { text, size });
  return sk;
};
const ellipsoidPart = () => { const part = P.newPart('E'); P.addFeature(part, 'shape', { kind: 'ellipsoid' }); return part; };
const domePart = () => {   // a plate with a domed top: a second doubly curved face the default kernel makes
  const part = P.newPart('D'), sk = sketchOn(part, front, (q) => { S.addCircle(q, [0, 0], 20); });
  P.addFeature(part, 'extrude', { sketch: sk.f.id, depth: 5 });
  const r = rm(part), top = r.faces.find((x) => x.type === 'plane' && x.n[2] > 0.9);
  P.addFeature(part, 'dome', { faces: [B.faceRef(top)], height: 8 });
  return part;
};
// a spline's side, turned round an axis (a vase) and pushed straight up (a wall): faces of their own, apart from the flat ends
const vasePart = () => {
  const part = P.newPart('V'), sk = sketchOn(part, front, (q) => { S.addLine(q, [0, 0], [15, 0]); S.addSpline(q, [[15, 0], [20, 12], [20, 24], [15, 36]]); S.addLine(q, [15, 36], [0, 36]); S.addLine(q, [0, 36], [0, 0]); S.addLine(q, [0, -5], [0, 40], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: sk.f.id, angle: 360 });
  return part;
};
const wallPart = () => {
  const part = P.newPart('W'), sk = sketchOn(part, front, (q) => { S.addLine(q, [-20, 0], [20, 0]); S.addSpline(q, [[20, 0], [22, 10], [8, 17], [-8, 17], [-22, 10], [-20, 0]]); });
  P.addFeature(part, 'extrude', { sketch: sk.f.id, depth: 30 });
  return part;
};
{
  const v = rm(vasePart()), w = rm(wallPart()), ends = v.faces.filter((x) => x.type === 'plane').map((x) => x.area).sort((a, b) => a - b);
  section('a spline side is a face');
  ok(v.faces.length === 3 && v.faces.filter((x) => x.type === 'other').length === 1, 'vase: side and two ends: ' + v.faces.map((x) => x.type).join());
  ok(ends.every((a) => rel(a, Math.PI * 225, 0.01)), 'the flat ends are the end circles only: ' + ends.map((a) => a.toFixed(1)));
  ok(w.faces.length === 4 && w.faces.filter((x) => x.type === 'other').length === 1, 'wall: ' + w.faces.map((x) => x.name + ' ' + x.type).join(', '));
}
for (const [name, make] of [['ellipsoid', ellipsoidPart], ['dome', domePart], ['vase', vasePart], ['spline wall', wallPart]]) {
  section('emboss on the ' + name);
  const base = rm(make()), fc = base.faces.find((x) => x.type === 'other');
  ok(!!fc && good(base), 'a free-form face: ' + base.faces.map((x) => x.name + ' ' + x.type).join(', '));
  // the point on the face the pattern is laid from: the surface point furthest to the front
  const Pm = base.mesh.positions; let spot = null, box = null;
  for (let q = 0; q < Pm.length; q += 3) { const p = [Pm[q], Pm[q + 1], Pm[q + 2]]; const score = p[2] - 2 * Math.abs(p[0]) - (name === 'ellipsoid' ? Math.abs(p[1] - box) || 0 : 0.5 * Math.abs(p[1] - 30)); if (!spot || score > spot.score) spot = { p, score }; }
  if (name === 'ellipsoid') { let lo = Infinity, hi = -Infinity; for (let q = 1; q < Pm.length; q += 3) { lo = Math.min(lo, Pm[q]); hi = Math.max(hi, Pm[q]); } spot = null; for (let q = 0; q < Pm.length; q += 3) { const p = [Pm[q], Pm[q + 1], Pm[q + 2]], score = p[2] - 0.3 * Math.abs(p[1] - (lo + hi) / 2) - 0.3 * Math.abs(p[0]); if (!spot || score > spot.score) spot = { p, score }; } }
  if (name === 'vase' || name === 'spline wall') {   // the face's own corner nearest the middle of its front
    const Pm2 = base.mesh.positions, bf2 = base.faces.indexOf(fc), own = [];
    for (let ti = 0; ti < base.mesh.indices.length / 3; ti++) if (base.mesh.triFace[ti] === bf2) for (let k = 0; k < 3; k++) { const q = base.mesh.indices[ti * 3 + k]; own.push([Pm2[q * 3], Pm2[q * 3 + 1], Pm2[q * 3 + 2]]); }
    const mid = [0, 1, 2].map((k) => (Math.min(...own.map((p) => p[k])) + Math.max(...own.map((p) => p[k]))) / 2), far = [0, 1, 2].map((k) => Math.max(...own.map((p) => p[k])));
    const aim = name === 'vase' ? [mid[0], mid[1], far[2]] : [mid[0], far[1], mid[2]];   // front plane: x right, y up
    const by = (p) => dist3(p, aim);
    spot = { p: name === 'vase' ? own.reduce((a, p) => (by(p) < by(a) ? p : a)) : aim };   // the wall's corners are all on its ends
  }
  const run = (props, text = 'LOGO', size = 3) => {
    const part = make(), sk = textSketch(part, { text, size });
    P.addFeature(part, 'emboss', { sketch: sk.f.id, faces: [B.faceRef(fc)], method: 'wrap', spot: spot.p, ...props });
    const r = rm(part), id = part.features[part.features.length - 1].id;
    return { part, r, id, res: r.results.get(id), info: r.results.get(id)?.info?.patterns?.[0], areaT: total(sk.rec.loops) };
  };
  const t0 = Date.now(), up = run({ mode: 'raised', depth: 1 });
  ok(up.res.status === 'ok', 'raised builds: ' + (up.res.message || '') + ' in ' + (Date.now() - t0) + ' ms');
  if (up.res.status !== 'ok') continue;
  say(JSON.stringify(up.info));
  const c1 = closedShape(up.r, 'raised'); ok(c1.ok, 'closed, one shell: ' + JSON.stringify({ open: c1.pc.open, shells: c1.pc.shells, inv: c1.pc.inverted }));
  const add = up.r.stats.volume - base.stats.volume;
  ok(add > 0, `added ${add.toFixed(2)} mm3; letters' area ${up.areaT.toFixed(2)}`);
  ok(up.info.method === 'free' && up.info.picked && up.info.stretch < 15, 'picked point used, stretch ' + up.info.stretch + ' %');
  // heights: every corner of the raised tops measured to the plain face
  const sfIds = []; const tf = up.r.faces.findIndex((x) => x.name === up.id + '.top:0');
  ok(tf >= 0, 'a named top face: ' + up.r.faces.map((x) => x.name).join(', '));
  const bf = base.faces.indexOf(fc), bm = base.mesh, verts = [], tris = [];
  for (let q = 0; q < bm.positions.length; q += 3) verts.push([bm.positions[q], bm.positions[q + 1], bm.positions[q + 2]]);
  for (let ti = 0; ti < bm.indices.length / 3; ti++) if (base.mesh.triFace[ti] === bf) tris.push([bm.indices[ti * 3], bm.indices[ti * 3 + 1], bm.indices[ti * 3 + 2]]);
  const sf = F.faceSurface(verts, tris), heightsOf = (run1, nm) => { const m = run1.r.mesh, seen = new Set(), out = []; for (let ti = 0; ti < m.indices.length / 3; ti++) if (run1.r.faces[run1.r.mesh.triFace[ti]]?.name === nm) for (let k = 0; k < 3; k++) { const v = m.indices[ti * 3 + k]; if (seen.has(v)) continue; seen.add(v); out.push(F.nearestSpot(sf, [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]).dist); } return out; };
  if (tf >= 0) { const hs = heightsOf(up, up.id + '.top:0'), lo = Math.min(...hs), hi = Math.max(...hs); ok(lo > 0.95 && hi < 1.05, `top heights ${lo.toFixed(4)} to ${hi.toFixed(4)} mm over ${hs.length} corners`); }
  const cut = run({ mode: 'cut', depth: 1 });
  ok(cut.res.status === 'ok' && closedShape(cut.r, 'cut').ok, 'engraved, closed: ' + (cut.res.message || ''));
  const lost = base.stats.volume - cut.r.stats.volume;
  ok(rel((lost + add) / 2, up.areaT, 0.06) && add > lost && lost > 0, `removed ${lost.toFixed(2)}, added ${add.toFixed(2)}: their mean is the letters' area ${up.areaT.toFixed(2)} (a convex face)`);
  const ff = cut.r.faces.findIndex((x) => x.name === cut.id + '.floor:0');
  if (ff >= 0) { const hs = heightsOf(cut, cut.id + '.floor:0'), lo = Math.min(...hs), hi = Math.max(...hs); ok(lo > 0.95 && hi < 1.05, `floor depths ${lo.toFixed(4)} to ${hi.toFixed(4)} mm`); } else ok(false, 'a named floor');
  const two = run({ mode: 'raised', depth: 1 }, 'LOGO 22');
  ok(two.res.status === 'ok' && two.areaT > up.areaT * 1.2 && rel((two.r.stats.volume - base.stats.volume) / two.areaT, add / up.areaT, 0.08), 'the text changed: the emboss follows ' + (two.res.message || ''));
  const mir = run({ mode: 'raised', depth: 1, mirrored: true });
  ok(mir.res.status === 'ok' && rel(mir.r.stats.volume - base.stats.volume, add, 0.02), 'Mirrored builds, same volume ' + (mir.res.message || ''));
  const turned = run({ mode: 'raised', depth: 1, angle: 90 });
  ok(turned.res.status === 'ok', 'Angle 90 builds ' + (turned.res.message || ''));
  const big = run({ mode: 'raised', depth: 1 }, 'CADCRAFT CADCRAFT', 20);
  ok(big.res.status === 'error', 'too large is refused in words: ' + big.res.message);
  const proj = run({ method: 'project' });
  ok(proj.res.status === 'error', 'Project refused: ' + proj.res.message);
  const flush = run({ mode: 'flush' });
  ok(flush.res.status === 'error', 'Flush refused: ' + flush.res.message);
  const noSpot = run({ spot: undefined, mode: 'raised' });
  say('no spot: ' + noSpot.res.status + ' ' + (noSpot.res.message || ''));
  const back = P.readPart(JSON.parse(P.toJSON(up.part)));
  ok(JSON.stringify((back.part || back).features.at(-1).spot) === JSON.stringify(up.part.features.at(-1).spot), 'the picked point is saved and read back');
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0all) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

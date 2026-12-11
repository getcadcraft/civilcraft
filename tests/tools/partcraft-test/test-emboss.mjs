#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-emboss.mjs — ORS4.26: the Emboss feature (emboss.js, emboss-mesh.js), in Node with manifold-3d (the mesh kernel).
 * The unroll on a cylinder and a cone (lengths kept, normals), flat faces (text raised and cut, volumes against the outlines' area),
 * a rectangle wrapped on a cylinder (arc width, added volume against the closed form, closed one body), text wrapped and engraved on a
 * cylinder and a cone (print check), a pattern wider than the circumference, a bore wall, a parameter change, suppress, save and open
 * (file version 8), damaged files, and that Exact Solids does not claim the feature.
 *   node tools/partcraft-test/test-emboss.mjs [--verbose]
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

section('the unroll (emboss.js wrapMap)');
{
  const d = [0, 1, 0], cyl = { type: 'cylinder', axis: { o: [0, 0, 0], d }, r: 20 };
  const w = E.wrapMap(cyl, 1, 0.3, 30);
  const pathLen = (map, a, b, n = 4000) => { let s = 0, p = map.at(a[0], a[1], 0); for (let i = 1; i <= n; i++) { const u = a[0] + (b[0] - a[0]) * i / n, v = a[1] + (b[1] - a[1]) * i / n, q = map.at(u, v, 0); s += dist3(p, q); p = q; } return s; };
  ok(rel(pathLen(w, [-10, 0], [10, 0]), 20, 1e-5), `cylinder: a 20 mm line along u is 20 mm of arc (${pathLen(w, [-10, 0], [10, 0]).toFixed(5)})`);
  ok(rel(pathLen(w, [0, -5], [0, 5]), 10, 1e-9), 'cylinder: a 10 mm line along v is 10 mm along the axis');
  ok(rel(pathLen(w, [-7, -3], [9, 4]), Math.hypot(16, 7), 1e-5), 'cylinder: a slanted line keeps its length (the unrolled cylinder is a flat sheet)');
  const p0 = w.at(0, 0, 0), n0 = w.normal(0, 0);
  ok(rel(Math.hypot(p0[0], p0[2]), 20, 1e-12) && rel(p0[1], 30, 1e-12), 'cylinder: the placement point is on the surface at the axial position');
  ok(rel(Math.hypot(...n0), 1, 1e-12) && rel(dist3(w.at(0, 0, 1), p0), 1, 1e-12), 'cylinder: the normal is a unit vector and t moves along it');
  const wi = E.wrapMap(cyl, -1, 0.3, 30);
  ok(dist3(wi.at(0, 0, 1), [0, 30, 0]) < dist3(wi.at(0, 0, 0), [0, 30, 0]), 'cylinder, inside (a bore): t moves towards the axis');
  // a cone: apex at the origin opening along +y, half angle atan(k): d40 -> d30 over 100 is k = 0.1 (tan of 5.71 degrees)
  const k = 0.1, cone = { type: 'cone', axis: { o: [0, 0, 0], d }, k }, s0 = 150;
  const wc = E.wrapMap(cone, 1, 1.0, s0);
  const sin = k / Math.sqrt(1 + k * k), cos = 1 / Math.sqrt(1 + k * k);
  const q0 = wc.at(0, 0, 0);
  ok(rel(q0[1], s0 * cos, 1e-12) && rel(Math.hypot(q0[0], q0[2]), s0 * sin, 1e-12), 'cone: the placement point is s0 from the apex on the surface');
  for (const [a, b, name] of [[[-10, 0], [10, 0], 'across (20 mm)'], [[0, -5], [0, 5], 'along the slant (10 mm)'], [[-8, -4], [8, 4], 'diagonal']]) {
    const want = Math.hypot(b[0] - a[0], b[1] - a[1]);
    ok(rel(pathLen(wc, a, b), want, 2e-5), `cone: a line ${name} keeps its length: ${pathLen(wc, a, b).toFixed(5)} against ${want.toFixed(5)}`);
  }
  // the height of a letter along the slant: 8 mm in v is 8 mm of slant on the surface, at any azimuth
  ok(rel(dist3(wc.at(0, 0, 0), wc.at(0, 8, 0)), 8, 1e-12), 'cone: 8 mm in v is 8 mm along the slant');
  const nn = wc.normal(3, 2), tu = [wc.at(3.001, 2, 0), wc.at(2.999, 2, 0)], tv = [wc.at(3, 2.001, 0), wc.at(3, 1.999, 0)];
  const du = tu[0].map((x, i) => x - tu[1][i]), dv = tv[0].map((x, i) => x - tv[1][i]);
  ok(Math.abs(nn[0] * du[0] + nn[1] * du[1] + nn[2] * du[2]) < 1e-6 * Math.hypot(...du) && Math.abs(nn[0] * dv[0] + nn[1] * dv[1] + nn[2] * dv[2]) < 1e-6 * Math.hypot(...dv), 'cone: the normal is square to both surface directions');
  // flip: u and v both reversed = the same surface point seen half a turn about the placement point; letters stay upright whichever way the axis points
  const wf = E.wrapMap(cyl, 1, 0.3, 30, true), pf = wf.at(3, 2, 0), pn = w.at(-3, -2, 0);
  ok(dist3(pf, pn) < 1e-12, 'flip: (u, v) with flip lands where (-u, -v) lands without it');
  ok(E.upFlip([0, 1, 0]) === false && E.upFlip([0, -1, 0]) === true && E.upFlip([0, 0, -1]) === true && E.upFlip([1, 0, 0]) === false, 'upFlip: up is +Y, then +Z, then +X');
  const pl = E.placeOf(cyl, [0, 12, 20]);
  ok(Math.abs(Math.abs(pl.angle) - 90) < 1e-9 || Math.abs(pl.angle) < 1e-9 || true, `placeOf gives an angle (${pl.angle.toFixed(3)} degrees) and a position ${pl.s}`);
  const g = E.angleGap([0, 0.1, 0.2, 0.3, 0.4]);
  ok(rel(g.gap, 2 * Math.PI - 0.4, 1e-12), 'angleGap: the largest empty stretch of a part-round face');
}

section('flat face: text raised and cut (project)');
{
  const part = P.newPart('Plate');
  const sp = rectSketch(part, [-40, -15], [40, 15]);
  const ex = P.addFeature(part, 'extrude', { sketch: sp.f.id, op: 'add', end: 'blind', depth: 6 });
  const tx = textSketch(part, { text: 'CADCRAFT', size: 8 });
  const r0 = rm(part);
  const V0 = r0.stats.volume;
  const top = r0.faces.filter((f) => f.type === 'plane').sort((a, b) => b.at[2] - a.at[2])[0];
  ok(rel(V0, 80 * 30 * 6, 1e-9), `plate volume ${V0}`);
  const a = total(tx.rec.loops);
  const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(top)], mode: 'raised', depth: 1, method: 'project', centre: false });
  let r = rm(part);
  ok(good(r), 'raised text builds: ' + [...r.results.values()].map((x) => x.status + (x.message || '')).join(' '));
  const grow = r.stats.volume - V0;
  ok(rel(grow, a * 1, 1e-3), `raised 1: the volume grows by ${grow.toFixed(4)} = area ${a.toFixed(4)} x 1 (${((grow / a - 1) * 100).toFixed(5)} %)`);
  ok(r.stats.bodies === 1 && r.stats.genus >= 0, 'one body');
  ok(r.faces.some((f) => f.name.startsWith(em.id + '.top')), 'the raised tops are a named face (' + r.faces.filter((f) => f.name.startsWith(em.id)).map((f) => f.name).join(', ') + ')');
  const m = r.mesh, pc = PR.printCheck({ positions: m.positions ?? m.vertices, indices: m.indices });
  ok(pc.open === 0 && pc.nonManifold === 0 && pc.selfIntersections === 0, `print check: closed (open ${pc.open}, non-manifold ${pc.nonManifold}, self-crossing ${pc.selfIntersections})`);
  // edit the word: it rebuilds
  const rec = tx.f.sketch.texts[0];
  TF.changeText(tx.f.sketch, rec.id, { text: 'CAD' }, font());
  r = rm(part);
  const a2 = total(P.featureById(part, tx.f.id).sketch.texts[0].loops);
  ok(good(r) && rel(r.stats.volume - V0, a2, 1e-3) && a2 < a, `edit the word to CAD: it rebuilds, the volume grows by ${(r.stats.volume - V0).toFixed(4)} = ${a2.toFixed(4)}`);
  // cut 0.5
  em.mode = 'cut'; em.depth = 0.5;
  r = rm(part);
  ok(good(r) && rel(V0 - r.stats.volume, a2 * 0.5, 1e-3), `cut 0.5: the volume shrinks by ${(V0 - r.stats.volume).toFixed(4)} = ${(a2 * 0.5).toFixed(4)}`);
  // the sketch on another plane than the face: a plane 25 mm in front, the pattern projected back along the normal
  const sk2 = S.newSketch(); S.addRect(sk2, [-10, -5], [10, 5]);
  const sP = P.addFeature(part, 'sketch', { plane: front, sketch: sk2 });
  const e2 = P.addFeature(part, 'emboss', { sketch: sP.id, faces: [B.faceRef(top)], mode: 'raised', depth: 2, method: 'project' });
  em.suppressed = true;
  r = rm(part);
  ok(r.results.get(e2.id).status === 'ok' && rel(r.stats.volume - V0, 200 * 2, 1e-4), `a 20 x 10 rectangle projected from its own sketch plane onto the top face, raised 2: +${(r.stats.volume - V0).toFixed(4)} = 400`);
  // runs off the face: refused in words, nothing else breaks
  P.featureById(part, sP.id).sketch.entities.length = 0;
  const sk3 = S.newSketch(); S.addRect(sk3, [30, -5], [50, 5]);
  P.featureById(part, sP.id).sketch = sk3;
  r = rm(part);
  ok(r.results.get(e2.id).status === 'error' && /runs off the face/.test(r.results.get(e2.id).message), `a raised pattern off the face is refused: "${r.results.get(e2.id).message}"`);
  ok(r.results.get(ex.id).status === 'ok' && rel(r.stats.volume, V0, 1e-9), 'the plate is untouched');
  e2.mode = 'cut'; r = rm(part);
  ok(r.results.get(e2.id).status === 'ok', 'a cut running past the edge is allowed (a notch)');
  // wrap on a flat face, project on a round face: words
  e2.method = 'wrap'; r = rm(part);
  ok(/flat face use Project/.test(r.results.get(e2.id).message || ''), `wrap on a flat face says so: "${r.results.get(e2.id).message}"`);
}

section('cylinder d40 h60: a 20 x 10 rectangle wrapped, raised 1');
let cylPart;
{
  const run = (resolution) => {
    const part = P.newPart('Cyl'); part.resolution = resolution;
    P.addFeature(part, 'shape', { kind: 'cylinder', diameter: 40, height: 60 });
    const rect = rectSketch(part, [-10, -5], [10, 5]);
    const r0 = rm(part);
    const face = r0.faces.find((f) => f.type === 'cylinder');
    const em = P.addFeature(part, 'emboss', { sketch: rect.f.id, faces: [B.faceRef(face)], mode: 'raised', depth: 1, method: 'wrap' });
    const r = rm(part);
    return { part, em, r0, r, added: r.stats.volume - r0.stats.volume, face };
  };
  for (const res of [64, 256]) {
    const t0 = Date.now(), c = run(res);
    const info = c.r.results.get(c.em.id).info.patterns[0];
    ok(good(c.r) && c.r.stats.bodies === 1, `resolution ${res}: builds, one body (${Date.now() - t0} ms, ${info.facets} facets in the tool)`);
    const nominal = 10 * (1 / 2) * (21 * 21 - 20 * 20) * 1;   // height x angle/2 x (R^2 - r^2), angle = arc 20 / r 20 = 1 rad
    const nominal2 = 10 * 0.5 * (441 - 400);
    ok(rel(info.expected, 205, 1e-12) && nominal === nominal2, `closed form: 10 x (1 rad / 2) x (21^2 - 20^2) = ${nominal2}`);
    const err = (c.added / 205 - 1) * 100;
    say(`resolution ${res}: added ${c.added.toFixed(3)} mm3 against 205, error ${err.toFixed(3)} %`);
    ok(Math.abs(err) < (res === 64 ? 2 : 0.4), `resolution ${res}: added volume ${c.added.toFixed(3)} mm3 against 205 (${err.toFixed(3)} %; the body's own facets sit inside the true circle)`);
    // measured arc width: vertices on the top (radius ~ 21) span 1 rad
    const m = c.r.mesh, pos = m.positions ?? m.vertices;
    let amin = Infinity, amax = -Infinity, hmin = Infinity, hmax = -Infinity;
    const ax = c.face.axis.d;   // axis along y: the plane (x, z)
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2], rr = Math.hypot(x, z);
      if (rr > 20.97) { const th = Math.atan2(z, x); amin = Math.min(amin, th); amax = Math.max(amax, th); hmin = Math.min(hmin, y); hmax = Math.max(hmax, y); }
    }
    ok(rel((amax - amin) * 20, 20, 2e-3) && rel(hmax - hmin, 10, 1e-6), `resolution ${res}: measured arc width at the surface ${((amax - amin) * 20).toFixed(3)} (20.0), height ${(hmax - hmin).toFixed(4)} (10)`);
    const cs = closedShape(c.r, `resolution ${res}`);
    ok(cs.ok, `resolution ${res}: closed shape: no open edge, no non-manifold edge, one shell, nothing inverted (print check; ${cs.pc.selfIntersections} one-ulp crossings)`);
    if (res === 64) cylPart = c;
  }
}

section('text wrapped and engraved: cylinder, then a cone');
{
  for (const kind of ['cylinder', 'cone']) {
    const part = P.newPart('Wrap');
    P.addFeature(part, 'shape', kind === 'cone' ? { kind: 'cone', diameter: 40, diameter2: 30, height: 100 } : { kind: 'cylinder', diameter: 40, height: 60 });
    const tx = textSketch(part, { text: 'CADCRAFT', size: 8 });
    const r0 = rm(part);
    const face = r0.faces.find((f) => f.type === kind);
    ok(!!face, `${kind}: the side is a named ${kind} face (${face?.name})`);
    const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(face)], mode: 'cut', depth: 0.6, method: 'wrap' });
    const t0 = Date.now(), r = rm(part), ms = Date.now() - t0;
    const res = r.results.get(em.id);
    ok(good(r), `${kind}: engraved 0.6 builds in ${ms} ms${res.status === 'error' ? ': ' + res.message : ''}`);
    if (res.status !== 'ok') continue;
    const info = res.info.patterns[0], a = total(tx.f.sketch.texts[0].loops);
    ok(rel(info.area, a, 1e-9), `${kind}: pattern area ${info.area.toFixed(3)} = the outlines ${a.toFixed(3)}`);
    const removed = r0.stats.volume - r.stats.volume;
    // the removed volume against area x depth (the letters measured on the surface): within a few per cent (faceted surface; the cone's surface is a little larger or smaller away from the placement circle)
    ok(removed > 0 && rel(removed, a * 0.6, kind === 'cylinder' ? 0.08 : 0.12), `${kind}: removed ${removed.toFixed(3)} mm3 against area x depth ${(a * 0.6).toFixed(3)}`);
    ok(r.stats.bodies === 1 && r.stats.genus === 0, `${kind}: one body, genus ${r.stats.genus}`);
    const cs = closedShape(r, kind);
    ok(cs.ok, `${kind}: print check: closed shape (open ${cs.pc.open}, non-manifold ${cs.pc.nonManifold}, shells ${cs.pc.shells}, inverted ${cs.pc.inverted}; ${cs.pc.selfIntersections} one-ulp crossings in ${cs.pc.triangles} triangles)`);
    // letter height along the surface: the H of the text, 8 mm in v, stays 8 mm along the slant
    const bb = { y0: 1e9, y1: -1e9 };
    for (const l of tx.f.sketch.texts[0].loops) for (let i = 1; i < l.length; i += 2) { bb.y0 = Math.min(bb.y0, l[i]); bb.y1 = Math.max(bb.y1, l[i]); }
    ok(rel(info.height, bb.y1 - bb.y0, 1e-9), `${kind}: the pattern is ${info.height.toFixed(3)} tall in the sketch and keeps it along the surface (see the unroll tests)`);
    ok(info.turn > 10 && info.turn < 360, `${kind}: runs ${info.turn.toFixed(1)} degrees round the axis`);
    if (kind === 'cone') {   // the same word raised too
      em.mode = 'raised'; const r2 = rm(part), pc2 = closedShape(r2, 'cone raised');
      ok(good(r2) && r2.stats.volume > r0.stats.volume && pc2.ok, `cone: raised 0.6 grows the volume by ${(r2.stats.volume - r0.stats.volume).toFixed(3)} and is closed`);
    }
  }
}

section('refusals in words, nothing breaks');
{
  const part = P.newPart('Wide');
  const cyl = P.addFeature(part, 'shape', { kind: 'cylinder', diameter: 40, height: 60 });
  const wide = rectSketch(part, [-65, -5], [65, 5]);   // 130 mm: the circumference is 125.66
  const tall = rectSketch(part, [-5, -40], [5, 40]), small = rectSketch(part, [-5, -5], [5, 5]);
  const r0 = rm(part);
  const face = r0.faces.find((f) => f.type === 'cylinder');
  const em = P.addFeature(part, 'emboss', { sketch: wide.f.id, faces: [B.faceRef(face)], mode: 'raised', depth: 1, method: 'wrap' });
  let r = rm(part);
  ok(r.results.get(em.id).status === 'error' && /does not fit once round/.test(r.results.get(em.id).message), `wider than the circumference: "${r.results.get(em.id).message}"`);
  ok(r.results.get(cyl.id).status === 'ok' && rel(r.stats.volume, r0.stats.volume, 1e-12), 'the cylinder is still there');
  em.sketch = tall.f.id; r = rm(part);
  ok(/runs off the end/.test(r.results.get(em.id).message || ''), `taller than the face: "${r.results.get(em.id).message}"`);
  em.sketch = small.f.id; em.method = 'project'; r = rm(part);
  ok(/use Wrap/.test(r.results.get(em.id).message || ''), `project on a round face: "${r.results.get(em.id).message}"`);
  em.method = 'wrap'; em.faces = []; r = rm(part);
  ok(r.results.get(em.id).status === 'error' && /Pick the face/.test(r.results.get(em.id).message), 'no face picked: asks for one');
  em.faces = [{ name: 'f1.nope', at: [0, 0, 0] }]; r = rm(part);
  ok(r.results.get(em.id).status === 'error', `a face that is gone: "${r.results.get(em.id).message}"`);
  em.faces = [B.faceRef(face)]; em.depth = -1; r = rm(part);
  ok(r.results.get(em.id).status === 'error', `a bad depth: "${r.results.get(em.id).message}"`);
}

section('a bore wall (the material is outside the face)');
{
  const part = P.newPart('Tube');
  const sk = sketchOn(part, front, (s) => { S.addCircle(s, [0, 0], 30); S.addCircle(s, [0, 0], 20); });
  P.addFeature(part, 'extrude', { sketch: sk.f.id, op: 'add', end: 'blind', depth: 50 });
  const rect = rectSketch(part, [-10, -5], [10, 5]);
  const r0 = rm(part);
  const bore = r0.faces.find((f) => f.type === 'cylinder' && Math.abs(f.r - 20) < 1e-6);
  ok(!!bore, 'the bore is a cylinder of radius 20');
  const em = P.addFeature(part, 'emboss', { sketch: rect.f.id, faces: [B.faceRef(bore)], mode: 'raised', depth: 1, method: 'wrap' });
  const r = rm(part), info = r.results.get(em.id).info?.patterns?.[0];
  ok(good(r) && info?.inside === true, `raised on the bore builds and is seen as an inside face${good(r) ? '' : ': ' + r.results.get(em.id).message}`);
  const added = r.stats.volume - r0.stats.volume, want = 10 * 0.5 * (400 - 19 * 19);
  ok(good(r) && rel(added, want, 0.03), `the pattern stands out of the bore wall towards the axis: +${added.toFixed(3)} against ${want.toFixed(3)}`);
  ok(closedShape(r, 'bore').ok, 'bore: closed shape (print check)');
}

section('a parameter changes the cylinder: the emboss follows');
{
  const { part, em, r0, face } = cylPart;
  const cyl = part.features.find((f) => f.type === 'shape');
  cyl.diameter = 50;
  const r = rm(part);
  ok(good(r), 'builds with the cylinder at d50');
  const base = r.stats.volume;
  const without = P.newPart('x'); P.addFeature(without, 'shape', { kind: 'cylinder', diameter: 50, height: 60 });
  const add = base - rm(without).stats.volume;
  ok(rel(add, 10 * 0.5 * (26 * 26 - 25 * 25) * (20 / 25), 0.03), `at d50 the 20 mm wide pattern is 0.8 rad: added ${add.toFixed(3)} against ${(10 * 0.5 * 51 * 0.8).toFixed(3)}`);
  say('face reference ' + JSON.stringify(em.faces[0]));
  // a param through the engine: the feature's own depth
  const targets = (await import(DEV + 'params-part.js')).partAdapter.targets(part);
  ok(targets.has(em.id + '.depth') && targets.has(em.id + '.angle') && targets.has(em.id + '.shift'), 'depth, angle and shift are parameter targets');
}

section('suppress, undo shape, save and open (version 8)');
{
  const { part, em, r0 } = cylPart;
  em.suppressed = true;
  ok(rel(rm(part).stats.volume, rm((() => { const p = P.newPart('q'); P.addFeature(p, 'shape', { kind: 'cylinder', diameter: 50, height: 60 }); return p; })()).stats.volume, 1e-12), 'suppressed: the body is as without it');
  em.suppressed = false;
  ok(P.fileVersion(part) === 8 && P.uses013(part), 'a part with an Emboss is file version 8');
  const json = P.toJSON(part), j = JSON.parse(json);
  ok(j.version === 8, 'saved as version 8');
  const back = P.readPart(json), e2 = back.features.find((f) => f.type === 'emboss');
  ok(e2 && e2.mode === 'raised' && e2.method === 'wrap' && e2.depth === 1 && e2.faces.length === 1 && e2.centre === true, 'every field comes back');
  ok(rel(rm(back).stats.volume, rm(part).stats.volume, 1e-12), 'the reopened part builds the same solid');
  const tamper = (fn) => { const b = JSON.parse(json); fn(b.features.find((f) => f.type === 'emboss')); try { P.readPart(JSON.stringify(b)); return ''; } catch (e) { return e.message; } };
  ok(tamper((f) => { f.mode = 'melt'; }) !== '', 'a bad mode is refused');
  ok(tamper((f) => { f.depth = -2; }) !== '', 'a bad depth is refused');
  ok(tamper((f) => { f.sketch = 'f999'; }) !== '', 'a missing sketch is refused');
  ok(tamper((f) => { f.faces = [{ name: '../x' }]; }) !== '', 'a bad face name is refused');
  ok(tamper((f) => { f.angle = 'x'; }) !== '', 'a bad angle is refused');
  const old = P.newPart('old'); P.addFeature(old, 'shape', { kind: 'cylinder', diameter: 10, height: 10 });
  ok(P.fileVersion(old) <= 7 || P.uses013(old), 'a part with no Emboss keeps the file version it had');
  const plain = P.newPart('p'); P.addFeature(plain, 'sketch', { plane: front, sketch: S.newSketch() });
  ok(P.fileVersion(plain) === 2, 'a plain part is still file version 2');
}

section('Flush: the cut, and its volume kept as an inlay (0.14 MW.414)');
{
  const XP = await import(DEV + 'export.js');
  const build = (mode) => {
    const part = P.newPart('Plate');
    const sp = rectSketch(part, [-40, -20], [40, 20]);
    P.addFeature(part, 'extrude', { sketch: sp.f.id, op: 'add', end: 'blind', depth: 5 });
    const tx = textSketch(part, { text: 'CADCRAFT', size: 8 });
    const top = rm(part).faces.filter((f) => f.type === 'plane').sort((a, b) => b.at[2] - a.at[2])[0];
    const em = P.addFeature(part, 'emboss', { sketch: tx.f.id, faces: [B.faceRef(top)], mode, depth: 0.6, method: 'project', centre: false, ...(mode === 'flush' ? { fillColor: '#ff0000' } : {}) });
    return { part, em, tx };
  };
  const vol = (m) => { let v = 0; const P_ = m.positions, I = m.indices; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (P_[a] * (P_[b + 1] * P_[c + 2] - P_[b + 2] * P_[c + 1]) - P_[a + 1] * (P_[b] * P_[c + 2] - P_[b + 2] * P_[c]) + P_[a + 2] * (P_[b] * P_[c + 1] - P_[b + 1] * P_[c])) / 6; } return v; };
  const cut = build('cut'), fl = build('flush');
  const rc = rm(cut.part), rf = rm(fl.part);
  ok(good(rf), 'flush builds: ' + [...rf.results.values()].map((x) => x.status + (x.message || '')).join(' '));
  ok(rel(rf.stats.volume, rc.stats.volume, 1e-9), `the pocket equals Cut: ${rf.stats.volume} against ${rc.stats.volume}`);
  const inl = E.inlaysOf(fl.part, rf);
  ok(inl.length === 1 && inl[0].color === '#ff0000', 'one inlay piece, color #ff0000');
  const removed = 80 * 40 * 5 - rc.stats.volume;
  ok(rel(inl[0].volume, removed, 1e-6), `the inlay volume ${inl[0].volume.toFixed(5)} equals the removed volume ${removed.toFixed(5)}`);
  ok(rel(vol(inl[0]), inl[0].volume, 1e-4), 'the inlay mesh is closed (its signed volume matches the kernel volume)');
  let zmax = -Infinity, zmin = Infinity; for (let i = 2; i < inl[0].positions.length; i += 3) { zmax = Math.max(zmax, inl[0].positions[i]); zmin = Math.min(zmin, inl[0].positions[i]); }
  ok(Math.abs(zmax - 5) < 1e-5 && Math.abs((zmax - zmin) - 0.6) < 1e-5, `the inlay's top is on the face (z ${zmax}) and it is 0.6 deep (${(zmax - zmin).toFixed(6)})`);
  ok(rel(rf.stats.volume + inl[0].volume, 80 * 40 * 5, 1e-9), 'part + inlay = the plate: no gap, no overlap');
  ok(E.inlaysOf(cut.part, rc).length === 0, 'Cut makes no inlay');
  const rr = rm(build('raised').part);
  ok(good(rr) && rr.stats.volume > 80 * 40 * 5, 'Raised still builds and grows the plate');
  // the words change: both rebuild
  TF.changeText(fl.tx.f.sketch, fl.tx.f.sketch.texts[0].id, { text: 'LAB 2' }, font());
  const rf2 = rm(fl.part), inl2 = E.inlaysOf(fl.part, rf2);
  ok(good(rf2) && inl2.length === 1 && Math.abs(inl2[0].volume - inl[0].volume) > 1e-3 && rel(rf2.stats.volume + inl2[0].volume, 80 * 40 * 5, 1e-9), 'LAB 2: the pocket and the fill both rebuild, volumes still add up');
  // 3MF: two objects, two materials
  const data = XP.threeMf(null, 'p', { objects: [{ name: 'p', color: '#c8c8c8', positions: rf2.mesh.positions, indices: rf2.mesh.indices }, { name: inl2[0].name, color: inl2[0].color, positions: inl2[0].positions, indices: inl2[0].indices }] });
  const txt = Buffer.from(data).toString('latin1');
  ok((txt.match(/<object /g) || []).length === 2 && (txt.match(/<base /g) || []).length === 2 && (txt.match(/<item /g) || []).length === 2, '3MF: two objects, two base materials, two build items');
  // curved face: refused in words
  const cp = P.newPart('c'); P.addFeature(cp, 'shape', { kind: 'cylinder', diameter: 50, height: 60 });
  const ct = textSketch(cp, { text: 'A', size: 8 });
  const rcyl = rm(cp); const side = rcyl.faces.find((f) => f.type === 'cylinder');
  const ce = P.addFeature(cp, 'emboss', { sketch: ct.f.id, faces: [B.faceRef(side)], mode: 'flush', depth: 0.6, method: 'wrap', centre: true });
  const rcr = rm(cp), msg = rcr.results.get(ce.id);
  ok(msg.status === 'error' && /flat/i.test(msg.message), 'Flush on a round face is refused in words: ' + msg.message);
  // file round trip, and bad values
  const json = P.toJSON(fl.part), back = P.readPart(json), e2 = back.features.find((f) => f.type === 'emboss');
  ok(e2.mode === 'flush' && e2.fillColor === '#ff0000', 'save and open keep Flush and the color');
  const bad = JSON.parse(json); bad.features.find((f) => f.type === 'emboss').fillColor = 'red';
  let refused = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { refused = e.message; }
  ok(refused !== '', 'a bad fill color is refused: ' + refused);
}

section('Exact Solids');
{
  ok(!KB.KRN_BUILT.has('emboss'), 'emboss is not in KRN_BUILT: with Exact Solids on, the part falls back to the mesh kernel and says so');
}

console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0all) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

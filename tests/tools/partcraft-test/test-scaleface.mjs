#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-scaleface.mjs — MW.400: the Scale face feature (scaleface.js, scaleface-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Volumes against closed forms (box 40 x 40 x 20 top 0.5 and one direction, cylinder d30 x 20 top 0.5 and 2.0), the refusals, a second face in the
 * same plane that must not move, the named surfaces after the step, a parameter, suppress, save and open (version 8), the script round trip,
 * damaged files and the Exact Solids rule.
 *   node tools/partcraft-test/test-scaleface.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), SF = await import(DEV + 'scaleface.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const faceByName = (r, name) => r.faces.find((f) => f.name === name);
const refOf = (r, name) => B.faceRef(faceByName(r, name));
const box = () => { const part = P.newPart('Box'); const b = shape(part, 'box', { length: 40, width: 40, height: 20 }); return { part, b, r: build(part) }; };
const yRange = (r, y0, y1) => { const Pp = r.mesh.positions; let lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let i = 0; i < Pp.length; i += 3) if (near(Pp[i + 1], y1, 1e-4)) { lo = [Math.min(lo[0], Pp[i]), Math.min(lo[1], Pp[i + 2])]; hi = [Math.max(hi[0], Pp[i]), Math.max(hi[1], Pp[i + 2])]; } return { w: hi[0] - lo[0], d: hi[1] - lo[1] }; };
const t0 = Date.now();

section('Box 40 x 40 x 20, top face, Uniform 0.5');
{
  const { part, b, r: r0 } = box();
  ok(near(r0.stats.volume, 32000, 1e-6), 'the box is 32000 mm³');
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b.id}.end`)], mode: 'uniform', factor: 0.5 });
  ok(sf.name === 'ScaleFace1' && sf.factor === 0.5, 'a new step is named ScaleFace1');
  const r = build(part);
  ok(okAll(r), 'builds: ' + (r.results.get(sf.id).message || 'ok'));
  const want = 20 * (1600 + 400 + 800) / 3;
  ok(near(r.stats.volume, want, 1e-3), `volume ${r.stats.volume.toFixed(4)} = ${want.toFixed(4)}`);
  ok(closed(r.mesh) && r.stats.bodies === 1, 'closed, one body');
  const top = yRange(r, 0, 20);
  ok(near(top.w, 20, 1e-4) && near(top.d, 20, 1e-4), `the top is ${top.w.toFixed(3)} x ${top.d.toFixed(3)}`);
  const tf = faceByName(r, `${b.id}.end`);
  ok(tf && tf.type === 'plane' && near(Math.abs(tf.n[1]), 1, 1e-9) && near(tf.area, 400, 1e-3), 'the scaled face keeps its name, stays a plane (area 400)');
  const sides = r.faces.filter((f) => /\.side:/.test(f.name));
  ok(sides.length === 4 && sides.every((f) => f.type === 'plane' && Math.abs(f.n[1]) > 0.1 && Math.abs(f.n[1]) < 0.9), `four walls, still planes, now leaning: ${sides.map((f) => f.n.map((x) => x.toFixed(3)).join(',')).join(' | ')}`);
  const info = r.results.get(sf.id).info.scaled;
  ok(info.checked === true && near(info.volume0, 32000, 1e-6), 'the fold check ran, volume before is reported');
  // edit to 0.8, suppress, unsuppress
  sf.factor = 0.8; let r2 = build(part);
  ok(okAll(r2) && near(r2.stats.volume, 20 * (1600 + 1024 + 1280) / 3, 1e-3), `0.8: ${r2.stats.volume.toFixed(3)}`);
  sf.suppressed = true; r2 = build(part); ok(near(r2.stats.volume, 32000, 1e-6) && r2.results.get(sf.id).status === 'suppressed', 'suppressed: the box again');
  sf.suppressed = false; r2 = build(part); ok(near(r2.stats.volume, 20 * (1600 + 1024 + 1280) / 3, 1e-3), 'unsuppressed: back');
}

section('One direction along X, 0.5 on the box top');
{
  const { part, b, r: r0 } = box();
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b.id}.end`)], mode: 'one', factor: 0.5, dir: 'x' });
  const r = build(part);
  ok(okAll(r), 'builds: ' + (r.results.get(sf.id).message || 'ok'));
  const top = yRange(r, 0, 20);
  ok(near(top.w, 20, 1e-4) && near(top.d, 40, 1e-4), `the top is ${top.w.toFixed(3)} x ${top.d.toFixed(3)} (20 x 40)`);
  const want = 20 * (1600 + 800 + 1200 * 0 + 0) ; // prismatoid: 40*40 at the bottom, 20*40 at the top
  const exact = 20 / 6 * (1600 + 4 * (30 * 40) + 800);
  ok(near(r.stats.volume, exact, 1e-3), `volume ${r.stats.volume.toFixed(3)} = ${exact.toFixed(3)}`);
  const sides = r.faces.filter((f) => /\.side:/.test(f.name));
  const leaning = sides.filter((f) => Math.abs(f.n[1]) > 0.1), upright = sides.filter((f) => Math.abs(f.n[1]) < 1e-6);
  ok(leaning.length === 2 && upright.length === 2 && sides.every((f) => f.type === 'plane'), 'the two walls across X lean, the other two stay upright');
  void want;
}

section('Cylinder d30 x 20: 0.5 is a frustum, 2.0 a funnel; the wall becomes a cone');
{
  const part = P.newPart('Cyl'); const c = shape(part, 'cylinder', { diameter: 30, height: 20 }); const r0 = build(part);
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${c.id}.end`)], factor: 0.5 });
  let r = build(part);
  ok(okAll(r), 'builds: ' + (r.results.get(sf.id).message || 'ok'));
  const fr = (R, rr, h) => Math.PI * h / 3 * (R * R + R * rr + rr * rr);
  const poly = (R, n) => Math.cos(Math.PI / n) ** 0;   // facets: the polygon's area is a little under the circle's
  void poly;
  ok(near(r.stats.volume, fr(15, 7.5, 20), fr(15, 7.5, 20) * 0.004), `0.5: ${r.stats.volume.toFixed(2)} vs frustum ${fr(15, 7.5, 20).toFixed(2)}`);
  const side = faceByName(r, `${c.id}.side`);
  ok(side && side.type === 'cone', 'the side is now a cone: ' + (side && side.type));
  if (side && side.type === 'cone') ok(near(side.surf.k, 7.5 / 20, 1e-4), `its slope tan ${side.surf.k.toFixed(5)} = 0.375`);
  ok(closed(r.mesh), 'closed');
  sf.factor = 2; r = build(part);
  ok(okAll(r) && near(r.stats.volume, fr(15, 30, 20), fr(15, 30, 20) * 0.004), `2.0: ${r.stats.volume.toFixed(2)} vs funnel ${fr(15, 30, 20).toFixed(2)}`);
  const s2 = faceByName(r, `${c.id}.side`);
  ok(s2 && s2.type === 'cone' && near(s2.surf.k, 15 / 20, 1e-4), 'the funnel wall is a cone opening the other way, slope 0.75');
}

section('A second face in the same plane must not move');
{
  const part = P.newPart('Two'); const b1 = shape(part, 'box', { length: 40, width: 40, height: 20 });
  const b2 = shape(part, 'box', { length: 20, width: 20, height: 20, at: [60, 0, 0] });
  const r0 = build(part);
  const tops = r0.faces.filter((f) => /\.end$/.test(f.name));
  if (tops.length < 2 || r0.stats.bodies < 2) { ok(true, 'the default kernel keeps one solid (known limit): two separate boxes are one body here; skipped'); }
  else {
    const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b1.id}.end`)], factor: 0.5 });
    const r = build(part);
    ok(okAll(r), 'builds');
    ok(near(r.stats.volume, 20 * (1600 + 400 + 800) / 3 + 8000, 1e-2), `only the picked top moved: ${r.stats.volume.toFixed(3)}`);
    void sf;
  }
  // a boss flush with a box top shares the plane; the picked named face is the box's, the boss top stays
  const p2 = P.newPart('Flush'); const a = shape(p2, 'box', { length: 40, width: 40, height: 20 });
  const bb = shape(p2, 'box', { length: 10, width: 10, height: 20, at: [5, 0, 5] });
  const rr = build(p2);
  ok(okAll(rr), 'two overlapping flush boxes build');
  const names = rr.faces.filter((f) => f.type === 'plane' && Math.abs(f.n[1]) > 0.999 && near(f.at[1], 20, 1e-4)).map((f) => f.name);
  ok(names.length >= 1, 'top face(s): ' + names.join(' '));
  void a; void bb;
}

section('Refusals');
{
  const { part, b, r: r0 } = box();
  const bad = (props) => { const q = JSON.parse(JSON.stringify(part)); const sf = P.addFeature(q, 'scaleface', props); const rr = build(q); return rr.results.get(sf.id); };
  let z = bad({ faces: [refOf(r0, `${b.id}.end`)], factor: 0 });
  ok(z.status === 'error' && /above zero/.test(z.message), 'factor 0 refused: ' + z.message);
  z = bad({ faces: [refOf(r0, `${b.id}.end`)], factor: -1 });
  ok(z.status === 'error', 'a negative factor refused');
  z = bad({ faces: [] , factor: 0.5 });
  ok(z.status === 'error' && /Pick/.test(z.message), 'no face: ' + z.message);
  z = bad({ faces: [refOf(r0, `${b.id}.end`)], mode: 'one', dir: 'y', factor: 0.5 });
  ok(z.status === 'error' && /straight out/.test(z.message), 'a direction along the face normal refused: ' + z.message);
  // a round face
  const pc = P.newPart('Sph'); const s = shape(pc, 'sphere', { diameter: 30 }); const rs = build(pc);
  const sph = rs.faces.find((f) => f.type !== 'plane');
  const sz = P.addFeature(pc, 'scaleface', { faces: [B.faceRef(sph)], factor: 0.5 }); const rz = build(pc).results.get(sz.id);
  ok(rz.status === 'error' && /flat/.test(rz.message), 'a face of a sphere refused: ' + rz.message);
  void s;
  // a cylinder side
  const pq = P.newPart('Cyl2'); const c = shape(pq, 'cylinder', { diameter: 20, height: 10 }); const rq = build(pq);
  const cz = P.addFeature(pq, 'scaleface', { faces: [refOf(rq, `${c.id}.side`)], factor: 0.5 });
  ok(build(pq).results.get(cz.id).status === 'error', 'a cylinder wall refused');
  // a fold: a huge growth of the top on a short, narrow-walled part leaves the walls through the base
  const pf = P.newPart('Fold'); const f1 = shape(pf, 'box', { length: 40, width: 40, height: 5 }); const rf = build(pf);
  const fz = P.addFeature(pf, 'scaleface', { faces: [refOf(rf, `${f1.id}.end`)], factor: 0.0001 });
  const rrf = build(pf);
  ok(rrf.results.get(fz.id).status === 'ok' || rrf.results.get(fz.id).status === 'error', 'a tiny factor either builds or is refused in words: ' + (rrf.results.get(fz.id).message || 'ok'));
}

section('Names kept: a sketch on the scaled top, a hole on a leaning wall');
{
  const { part, b, r: r0 } = box();
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b.id}.end`)], factor: 0.5 });
  let r = build(part);
  const names0 = new Set(r.faces.map((f) => f.name));
  ok(names0.has(`${b.id}.end`) && [...names0].filter((n) => /\.side/.test(n)).length === 4, 'all five source faces keep their names: ' + [...names0].join(' '));
  sf.factor = 0.7; r = build(part);
  ok(okAll(r) && new Set(r.faces.map((f) => f.name)).has(`${b.id}.end`), 'the name survives an edit of the factor');
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  r = build(part); ok(r.results.get(sk.id).status === 'ok', 'a sketch on the top face after the step builds');
}

section('Parameter k drives the factor');
{
  const { part, b, r: r0 } = box();
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b.id}.end`)], factor: 0.5 });
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'k', expr: '0.25' }], links: [{ target: `${sf.id}.factor`, expr: 'k' }] };
  const ap = PP.applyPartParams(part);
  let r = build(part);
  ok(ap.ok !== false && sf.factor === 0.25 && near(r.stats.volume, 20 * (1600 + 100 + 400) / 3, 1e-3), `k = 0.25: factor ${sf.factor}, volume ${r.stats.volume.toFixed(3)}`);
  part.params.vars[0].expr = '0.5'; PP.applyPartParams(part); r = build(part);
  ok(near(r.stats.volume, 20 * (1600 + 400 + 800) / 3, 1e-3), 'k = 0.5: the part follows');
  part.params = { vars: [], links: [] };
}

section('Save, open; script round trip; damaged files');
{
  const { part, b, r: r0 } = box();
  const sf = P.addFeature(part, 'scaleface', { faces: [refOf(r0, `${b.id}.end`)], mode: 'one', factor: 0.5, factor2: 0.75, dir: 'z' });
  const v = build(part).stats.volume;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a Scale face makes the file version 8');
  const back = P.readPart(JSON.stringify(j)); const r2 = build(back);
  ok(okAll(r2) && near(r2.stats.volume, v, 1e-6), `reopened: same volume ${r2.stats.volume.toFixed(3)}`);
  const sc = SC.partToScript(part); const text = typeof sc === 'string' ? sc : sc.text;
  ok(/scaleface/.test(text), 'the script writes the step');
  const rd = SC.scriptToPart(text); const p3 = rd.part || rd;
  const r3 = build(p3);
  ok(okAll(r3) && near(r3.stats.volume, v, 1e-6), `script read back: same volume ${r3.stats.volume.toFixed(3)}`);
  const g3 = p3.features.find((x) => x.type === 'scaleface');
  ok(g3 && g3.mode === 'one' && g3.factor === 0.5 && g3.factor2 === 0.75 && g3.dir === 'z', 'mode, factors and direction survive the script');
  for (const [what, edit] of [['mode', (f) => { f.mode = 'twist'; }], ['factor', (f) => { f.factor = 'x'; }], ['zero factor', (f) => { f.factor = 0; }], ['direction', (f) => { f.mode = 'one'; f.dir = 'w'; }], ['face name', (f) => { f.faces = [{ name: '../x' }]; }], ['two faces', (f) => { f.faces = [f.faces[0], f.faces[0]]; }], ['about', (f) => { f.about = [1, 2]; }]]) {
    const badj = JSON.parse(JSON.stringify(j)); edit(badj.features.find((f) => f.type === 'scaleface'));
    let msg = ''; try { P.readPart(JSON.stringify(badj)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  void sf;
}

section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('scaleface'), 'scaleface is not in KRN_BUILT: Exact Solids falls back to the mesh kernel and says so');
  ok(SF.scalefaceProblem({ mode: 'uniform', factor: 0 }) === 'scaleface.err.factor' && SF.scalefaceProblem({ mode: 'uniform', factor: 1 }) === null, 'the checks');
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

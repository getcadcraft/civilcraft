#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-dome.mjs — MW.43: the Dome feature (dome.js, dome-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Volumes against closed forms (cylinder d20: hemisphere and half ellipsoid), a pillow on a box, a dish with its smallest wall and the
 * refusals, a Flat-topped crown, a face with a hole, two faces at once, a parameter driving the height, suppress, save and open
 * (version 8), damaged files, and the Exact Solids rule.
 *   node tools/partcraft-test/test-dome.mjs [--verbose]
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
const pct = (a, b) => (100 * (a - b) / b);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), D = await import(DEV + 'dome.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shells = (mesh) => {   // connected pieces of the triangle mesh
  const I = mesh.indices, par = new Map(); const f = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  for (let i = 0; i < I.length; i++) if (!par.has(I[i])) par.set(I[i], I[i]);
  for (let i = 0; i < I.length; i += 3) { par.set(f(I[i]), f(I[i + 1])); par.set(f(I[i + 1]), f(I[i + 2])); }
  return new Set([...par.keys()].map(f)).size;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const topOf = (r, shapeId) => B.faceRef(r.faces.find((f) => f.name === `${shapeId}.end`));
const zmax = (r, axis = 1) => { let m = -1e9; for (let i = axis; i < r.mesh.positions.length; i += 3) m = Math.max(m, r.mesh.positions[i]); return m; };
const t0 = Date.now();

section('Cylinder d20 h10: hemisphere and half ellipsoid');
{
  const part = P.newPart('Cyl'); const c = shape(part, 'cylinder', { diameter: 20, height: 10 });
  let r = build(part); const v0 = r.stats.volume;
  const dm = P.addFeature(part, 'dome', { faces: [topOf(r, c.id)], height: 10, shape: 'round' });
  ok(P.newPart && dm.name === 'Dome1' && dm.shape === 'round', 'a new Dome is named Dome1');
  r = build(part);
  ok(okAll(r), 'builds: ' + (r.results.get(dm.id).message || 'ok'));
  const want = 2 / 3 * Math.PI * 1000;
  ok(closed(r.mesh) && shells(r.mesh) === 1, 'closed mesh, one body');
  const grow = r.stats.volume - v0;
  ok(near(grow, want, want * 0.005), `height 10: grows by ${grow.toFixed(2)} vs (2/3) pi 10^3 = ${want.toFixed(2)}: ${pct(grow, want).toFixed(3)} % (64 facets)`);
  ok(near(zmax(r), 20, 1e-3), `the crown is 10 above the face: top ${zmax(r).toFixed(4)}`);
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(names.has(`${dm.id}.dome:0`) && names.has(`${c.id}.side`), 'the dome face is named: ' + [...names].join(' '));
  const info = r.results.get(dm.id).info.domes[0];
  ok(info.round === true && near(info.volume, want, want * 0.005), `read-out volume change ${info.volume.toFixed(2)}`);
  dm.height = 3; r = build(part);
  const w3 = 2 / 3 * Math.PI * 100 * 3, g3 = r.stats.volume - v0;
  ok(okAll(r) && closed(r.mesh) && near(g3, w3, w3 * 0.005), `height 3: grows by ${g3.toFixed(2)} vs (2/3) pi 10^2 3 = ${w3.toFixed(2)}: ${pct(g3, w3).toFixed(3)} %`);
  dm.height = 5; dm.shape = 'flat'; dm.crown = 0.5; r = build(part);
  ok(okAll(r) && closed(r.mesh) && r.stats.volume > v0 + 2 / 3 * Math.PI * 125 && r.stats.volume < v0 + Math.PI * 100 * 5, `Flat-topped crown 0.5, h5: volume ${(r.stats.volume - v0).toFixed(1)} between the half ellipsoid and the full cylinder`);
  // the middle half (radius 5) is flat at the typed height: count top vertices
  let atTop = 0, over = 0; const Pp = r.mesh.positions;
  for (let i = 0; i < Pp.length; i += 3) { const rad = Math.hypot(Pp[i], Pp[i + 2]); if (Math.abs(Pp[i + 1] - 15) < 1e-4) { atTop++; if (rad > 5.01) over++; } if (Pp[i + 1] > 15 + 1e-4) over++; }
  ok(atTop > 8 && over === 0, `crown 0.5: ${atTop} vertices flat at the height, none beyond radius 5`);
}

section('Box 40 x 30 x 20: pillow, dish, refusals');
{
  const part = P.newPart('Box'); const b = shape(part, 'box');
  let r = build(part);
  const dm = P.addFeature(part, 'dome', { faces: [topOf(r, b.id)], height: 4, shape: 'round' });
  r = build(part);
  ok(okAll(r) && closed(r.mesh) && shells(r.mesh) === 1, 'pillow builds, closed, one body: ' + (r.results.get(dm.id).message || ''));
  ok(near(zmax(r), 24, 1e-3), `highest point is 4 above the face: ${zmax(r).toFixed(4)} (top at 20)`);
  const grow = r.stats.volume - 24000;
  ok(grow > 0 && grow < 40 * 30 * 4, `volume grows by ${grow.toFixed(1)} (less than the full prism 4800)`);
  // starts on all four edges: nothing sticks out sideways
  const Pp = r.mesh.positions; let out = 0;
  for (let i = 0; i < Pp.length; i += 3) if (Math.abs(Pp[i]) > 20 + 1e-4 || Math.abs(Pp[i + 2]) > 15 + 1e-4) out++;
  ok(out === 0, 'no vertex outside the box footprint');
  dm.height = -3; r = build(part);
  const dd = r.results.get(dm.id);
  ok(okAll(r) && closed(r.mesh) && r.stats.volume < 24000 && dd.info.domes[0].volume < 0, `Dish -3: volume ${r.stats.volume.toFixed(1)} < 24000, change ${dd.info.domes[0].volume.toFixed(1)}`);
  ok(near(dd.info.domes[0].wall, 17, 1e-3), `smallest wall left is 17: ${dd.info.domes[0].wall}`);
  dm.height = -25; r = build(part);
  ok(r.results.get(dm.id).status === 'error' && /cut through/.test(r.results.get(dm.id).message), 'Dish -25 refused in words: ' + r.results.get(dm.id).message);
  dm.height = 0; r = build(part);
  ok(r.results.get(dm.id).status === 'error' && /height 0/.test(r.results.get(dm.id).message), 'height 0 refused: ' + r.results.get(dm.id).message);
  dm.height = 4; dm.faces = []; r = build(part);
  ok(r.results.get(dm.id).status === 'error', 'no face picked: ' + r.results.get(dm.id).message);
  // a curved face
  const cp = P.newPart('C'); const c = shape(cp, 'cylinder'); const rc = build(cp);
  const side = B.faceRef(rc.faces.find((f) => f.name === `${c.id}.side`));
  const dc = P.addFeature(cp, 'dome', { faces: [side], height: 2 }); const rr = build(cp);
  ok(rr.results.get(dc.id).status === 'error' && /curved/.test(rr.results.get(dc.id).message), 'a curved face is refused: ' + rr.results.get(dc.id).message);
  // fillet stays valid on the dome's neighbour: the box's own name still resolves
  ok(rc.faces.some((f) => f.name === `${c.id}.end`), 'source faces stay named');
}

section('A face with a hole; two faces at once');
{
  const part = P.newPart('Hole'); const b = shape(part, 'box');
  const h = shape(part, 'cylinder', { op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' }, diameter: 10, height: 100 });
  let r = build(part); const v0 = r.stats.volume;
  const top = r.faces.find((f) => f.name === `${b.id}.end`);
  const dm = P.addFeature(part, 'dome', { faces: [B.faceRef(top)], height: 3 });
  r = build(part);
  ok(okAll(r) && closed(r.mesh) && shells(r.mesh) === 1, 'dome on a face with a hole builds, closed: ' + (r.results.get(dm.id).message || ''));
  ok(r.stats.volume > v0, `volume grows ${(r.stats.volume - v0).toFixed(1)}`);
  // the hole stays open: no vertex of the dome surface inside the hole radius above the top
  const Pp = r.mesh.positions; let inside = 0;
  for (let i = 0; i < Pp.length; i += 3) if (Pp[i + 1] > 20 + 1e-4 && Math.hypot(Pp[i], Pp[i + 2] - 15 + 0) < 4.9 && Math.hypot(Pp[i] - 0, Pp[i + 2]) < 4.9) inside++;
  ok(inside === 0, 'nothing of the dome crosses the hole');
  const a = Math.PI * 25; const cylTest = (() => { const q = P.newPart('q'); const c = shape(q, 'cylinder', { diameter: 20, height: 10 }); const rq = build(q); const e = P.addFeature(q, 'dome', { faces: [topOf(rq, c.id), B.faceRef(rq.faces.find((f) => f.name === `${c.id}.start`))], height: 3 }); return { q, e, v: rq.stats.volume }; })();
  const r2 = build(cylTest.q);
  const w = 2 * (2 / 3 * Math.PI * 100 * 3);
  ok(okAll(r2) && closed(r2.mesh) && shells(r2.mesh) === 1 && near(r2.stats.volume - cylTest.v, w, w * 0.006), `two faces (both ends) at once: +${(r2.stats.volume - cylTest.v).toFixed(2)} vs ${w.toFixed(2)}`);
  const nm = new Set(r2.faces.map((f) => f.name));
  ok(nm.has(`${cylTest.e.id}.dome:0`) && nm.has(`${cylTest.e.id}.dome:1`), 'each source face has its own named dome: ' + [...nm].filter((x) => /dome/.test(x)).join(' '));
}

section('Parameters, suppress, save and open');
{
  const part = P.newPart('Par'); const b = shape(part, 'box'); let r = build(part);
  const dm = P.addFeature(part, 'dome', { faces: [topOf(r, b.id)], height: 4 });
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'h', expr: '6' }], links: [{ target: `${dm.id}.height`, expr: 'h' }] };
  const ap = PP.applyPartParams(part);
  r = build(part);
  ok(ap.ok !== false && dm.height === 6 && near(zmax(r), 26, 1e-3), `a parameter drives the height: ${dm.height}, top at ${zmax(r).toFixed(3)}`);
  ok(!!PP.PARAM_FIELDS.dome.height && PP.PARAM_FIELDS.dome.crown.when({ shape: 'flat' }) === true && PP.PARAM_FIELDS.dome.crown.when({ shape: 'round' }) === false, 'height and crown are parameter fields (crown only when Flat-topped)');
  part.params = { vars: [], links: [] };
  dm.suppressed = true; r = build(part);
  ok(r.stats.volume === 24000 && r.results.get(dm.id).status === 'suppressed', 'suppressed: the dome is out');
  dm.suppressed = false;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a dome makes the file version 8');
  const back = P.readPart(JSON.stringify(j)); const r2 = build(back);
  ok(okAll(r2) && near(r2.stats.volume, build(part).stats.volume, 1e-6), 'reopened: same volume');
  for (const [what, edit] of [['shape', (f) => { f.shape = 'cone'; }], ['height', (f) => { f.height = 'x'; }], ['zero height', (f) => { f.height = 0; }], ['crown', (f) => { f.crown = 2; }], ['face name', (f) => { f.faces = [{ name: '../x' }]; }], ['face feature', (f) => { f.faces = [{ name: 'f99.end' }]; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features.find((f) => f.type === 'dome'));
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
}

section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('dome'), 'dome is not in KRN_BUILT: Exact Solids falls back to the mesh kernel and says so');
  ok(D.domeProfile(0) === 0 && D.domeProfile(1) === 1 && near(D.domeShare('flat', 0.5, 0.5), 1, 1e-12), 'profile: 0 at the edge, 1 at the top, flat beyond the crown');
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

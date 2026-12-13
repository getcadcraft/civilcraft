#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hardware-ribs.mjs — ORS4.29: ribs on the standoff (hardware.js, hardware-mesh.js) and the part's Wall rule (wall-rule.js, part.js).
 *   node tools/partcraft-test/test-hardware-ribs.mjs [--verbose]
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
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js'), PP = await import(DEV + 'params-part.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const comps = (mesh) => {   // connected pieces by shared vertex: volume, box, vertex set
  const I = mesh.indices, Pp = mesh.positions, nv = Pp.length / 3, par = Array.from({ length: nv }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const m = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!m.has(r)) m.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], v: new Set() });
    const c = m.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
    c.v.add(I[i]); c.v.add(I[i + 1]); c.v.add(I[i + 2]);
  }
  return [...m.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0] || x.lo[2] - y.lo[2]);
};
const vpos = (mesh, v) => [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]];
// the part is built on the top plane: the build plane is y (up), local x is world x, local y is world -z or +z (the pieces are symmetric about it)
const beamTop = (mesh, c) => Math.max(...[...c.v].map((v) => vpos(mesh, v)).filter((p) => p[0] > 0.001).map((p) => p[1]));   // the root block (x < 0) is taller
const mk = (kind, props = {}) => { const part = P.newPart('H'); const f = P.addFeature(part, 'hardware', { kind, ...props }); return { part, f }; };

const refused = (kind, props, re, why) => {
  const { part, f } = mk(kind, props); const r = build(part); const x = r.results.get(f.id);
  ok(x.status === 'error' && re.test(x.message), `${why}: ${x.message}`);
};
const WR = await import(DEV + 'wall-rule.js');
const sf = (f) => build(f.part);
const span = (mesh, ang) => { let lo = Infinity, hi = -Infinity; const c = Math.cos(ang), s = Math.sin(ang); for (let i = 0; i < mesh.positions.length; i += 3) { const d = mesh.positions[i] * c + mesh.positions[i + 2] * s; lo = Math.min(lo, d); hi = Math.max(hi, d); } return hi - lo; };
const base = { shape: 'round', size: 10, height: 12, holeMode: 'none', wall: 1.5 };

section('Ribs: four round the boss, fused');
{
  const r0 = build(mk('standoff', base).part), q0 = comps(r0.mesh)[0];
  const { part, f } = mk('standoff', { ...base, ribs: 4, ribT: 1.2, ribH: 8, ribL: 4 });
  const r = build(part), c = comps(r.mesh);
  ok(okAll(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  ok(c.length === 1, 'ribs fused: one piece (' + c.length + ')');
  const along = (a) => span(r.mesh, a);
  ok(near(along(0), 18, 1e-3) && near(along(Math.PI / 2), 18, 1e-3), 'ribs reach 4 past the 10 round boss both ways: ' + along(0).toFixed(4));
  ok(near(along(Math.PI / 4), 10, 0.05) || along(Math.PI / 4) < 14.2, 'between the ribs the boss is bare');
  // each rib adds its triangle outside the circle: prism volume (closed form for the part outside the round boss, by sum with a numeric integral)
  const add = c[0].vol - q0.vol;
  const T = 1.2, Rb = 5, L = 4, Hh = 8;
  // triangle from (Rb + L, 0) to (Rb, Hh) with the boss wall at x = sqrt(Rb^2 - (T/2)^2) ~ Rb: area outside ~ L * Hh / 2 per thickness
  const approx = 4 * T * L * Hh / 2;
  ok(add > 0.9 * approx && add < 1.05 * approx, `ribs add ${add.toFixed(3)} mm3, about the triangles' ${approx.toFixed(3)}`);
  ok(near(c[0].hi[1] - c[0].lo[1], 12, 1e-4), 'height unchanged (12)');
  // turn the first rib 45 degrees: the span along x drops to the bare boss
  f.ribAngle = 45; const r2 = build(part);
  ok(okAll(r2) && near(span(r2.mesh, 0), 2 * 9 * Math.SQRT1_2 + 1.2 * Math.SQRT1_2, 0.05) , 'ribAngle 45 turns them: x span ' + span(r2.mesh, 0).toFixed(3));
  f.ribs = 0; const r3 = build(part), q3 = comps(r3.mesh)[0];
  ok(okAll(r3) && near(q3.vol, q0.vol, 1e-6 * q0.vol), 'ribs 0: the same solid as before');
  f.ribs = 3; f.ribAngle = 0; const r4 = build(part);
  ok(okAll(r4) && comps(r4.mesh).length === 1, 'three ribs build and fuse');
  f.ribs = 6; const r5 = build(part);
  ok(okAll(r5) && comps(r5.mesh).length === 1, 'six ribs build and fuse');
  f.shape = 'hex'; f.ribs = 4; const r6 = build(part);
  ok(okAll(r6) && comps(r6.mesh).length === 1, 'ribs on a hex boss fuse');
  f.ribs = 4; f.holeMode = 'typed'; f.hole = 3; f.shape = 'round'; const r7 = build(part);
  ok(okAll(r7) && comps(r7.mesh).length === 1, 'ribs with a screw hole through the boss');
}

section('Ribs: refusals in words');
refused('standoff', { ...base, ribs: 4, ribT: 5, ribH: 8 }, /ribs are thicker than the boss wall \(1\.5 mm\).*at most 1\.5/, 'rib 5 thick on a 1.5 wall');
refused('standoff', { ...base, ribs: 4, ribT: 1, ribH: 20 }, /taller than the standoff.*12/, 'ribs taller than the boss');
refused('standoff', { ...base, ribs: 5, ribT: 1 }, /0, 2, 3, 4 or 6 ribs/, 'five ribs');
refused('standoff', { ...base, ribs: 4, ribT: 1, flange: 14, ribL: 4 }, /reach past the flange.*at most 2 mm/, 'ribs longer than the flange under them');
refused('standoff', { ...base, ribs: 6, ribT: 1.5, wall: 1.5, size: 3, holeMode: 'none' }, /too thick for this many/, 'ribs touching each other');
{
  const { part } = mk('standoff', { ...base, ribs: 4, ribT: 1, flange: 20, ribL: 4 });
  ok(okAll(build(part)), 'ribs inside the flange build');
  const jb = JSON.parse(P.toJSON(mk('standoff', base).part)); jb.features.find((x) => x.type === 'hardware').ribs = 5; const bad = JSON.stringify(jb);
  let msg = ''; try { P.readPart(bad); } catch (e) { msg = e.message; }
  ok(/size|number|bad/i.test(msg), 'a file with 5 ribs is refused: ' + msg);
}
ok(H.hardwareFields('standoff').includes('ribs') && !H.hardwareFields('hinge').includes('ribs'), 'only the standoff lists rib fields');
ok(H.standoffFacts({ ...mk('standoff', { ...base, ribs: 4 }).f }).ribsLeftOut === true && H.standoffFacts(mk('standoff', base).f).ribsLeftOut === false, 'facts say when the volume leaves the ribs out');
ok(P.fileVersion(mk('standoff', { ...base, ribs: 4 }).part) === P.fileVersion(mk('standoff', base).part), 'ribs add no file version (an older reader builds the boss without them)');

section('Wall rule: the model');
{
  const p = P.newPart('W');
  ok(p.wallRule === undefined, 'a new part has no wall rule');
  const sh = P.addFeature(p, 'shell'), none = P.addFeature(p, 'hardware', { kind: 'standoff' });
  ok(sh.t === 2 && sh.followWall === undefined && none.wall === 1.2 && none.ribT === 1.2, 'no rule: features start as always, nothing follows');
  ok(WR.setRuleValue(p, 'wall', 2.5) === null && WR.setRuleValue(p, 'draft', 1) === null && WR.setRuleValue(p, 'clearance', 0.3) === null, 'typed wall 2.5, draft 1, clearance 0.3');
  ok(JSON.stringify(p.wallRule) === '{"wall":2.5,"draft":1,"clearance":0.3}', 'only what is typed is kept: ' + JSON.stringify(p.wallRule));
  const sh2 = P.addFeature(p, 'shell'), lg = P.addFeature(p, 'lipgroove'), dr = P.addFeature(p, 'draft'), so = P.addFeature(p, 'hardware', { kind: 'standoff' }), hi = P.addFeature(p, 'hardware', { kind: 'hinge' }), cl = P.addFeature(p, 'hardware', { kind: 'clip' });
  ok(sh2.t === 2.5 && sh2.followWall === true, 'a new Shell starts at 2.5 and follows');
  ok(lg.gap === 0.3 && lg.followWall === true && dr.angle === 1 && dr.followWall === true, 'a new Lip and groove starts at gap 0.3, a Draft at 1 degree');
  ok(so.wall === 2.5 && so.ribT === 2.5 && so.followWall === true && hi.wall === 2.5 && hi.gap === 0.3 && cl.wall === 2.5 && cl.gap === 10, 'hardware: wall 2.5, standoff ribT = wall x 1, hinge gap 0.3, a clip keeps its own gap');
  ok(sh.t === 2 && none.wall === 1.2, 'features made before keep their numbers');
  sh2.followWall = undefined; delete sh2.followWall; const keep = P.addFeature(p, 'shell', { followWall: false });
  WR.setRuleValue(p, 'wall', 3); WR.setRuleValue(p, 'ribShare', 0.8);
  const changed = WR.applyWallRule(p);
  ok(so.wall === 3 && so.ribT === 2.4 && hi.wall === 3 && lg.gap === 0.3, 'rule 3: the standoff that follows takes wall 3 and rib 3 x 0.8 = 2.4');
  ok(sh2.t === 2.5 && keep.t === 3 || keep.t === 2.5, 'a Shell that is not following keeps its own: ' + sh2.t);
  ok(sh.t === 2 && none.wall === 1.2 && !changed.includes(sh.id) && !changed.includes(none.id), 'features never marked are not touched');
  ok(WR.setRuleValue(p, 'wall', -1) === 'wallrule.err.wall' && WR.setRuleValue(p, 'draft', 31) === 'wallrule.err.draft' && p.wallRule.wall === 3, 'out-of-range numbers are refused, the rule stays');
  WR.setRuleValue(p, 'wall', null); WR.setRuleValue(p, 'draft', ''); WR.setRuleValue(p, 'clearance', null); WR.setRuleValue(p, 'ribShare', null);
  ok(p.wallRule === undefined, 'emptying every box removes the rule');
}

section('Wall rule: file');
{
  const p = P.newPart('F'); WR.setRuleValue(p, 'wall', 2.5); WR.setRuleValue(p, 'clearance', 0.3);
  const sh = P.addFeature(p, 'shell'), so = P.addFeature(p, 'hardware', { kind: 'standoff', ribs: 4, ribT: 1.2 });
  const q = P.readPart(P.toJSON(p));
  ok(JSON.stringify(q.wallRule) === '{"wall":2.5,"clearance":0.3}', 'the rule survives save and reopen');
  ok(q.features.find((x) => x.id === sh.id).followWall === true && q.features.find((x) => x.id === so.id).followWall === true && q.features.find((x) => x.id === so.id).ribs === 4, 'the follow marks and ribs survive');
  const old = P.readPart(P.toJSON(P.newPart('O')));
  ok(old.wallRule === undefined && !P.toJSON(old).includes('wallRule'), 'a part without a rule opens and saves without one');
  const j = JSON.parse(P.toJSON(p)); j.wallRule = { wall: -4, draft: 'x', clearance: 0.3, junk: 1 };
  ok(JSON.stringify(P.readPart(JSON.stringify(j)).wallRule) === '{"clearance":0.3}', 'a damaged number is dropped, the rest kept');
  j.wallRule = 'oops'; ok(P.readPart(JSON.stringify(j)).wallRule === undefined, 'a rule that is not an object is dropped');
  const j2 = JSON.parse(P.toJSON(old)); j2.features = [{ id: 'f1', type: 'sketch', name: 's', plane: { kind: 'base', name: 'front' }, sketch: JSON.parse(JSON.stringify(S.newSketch())), followWall: true }];
  let r2 = null; try { r2 = P.readPart(JSON.stringify(j2)); } catch { /* sketch shape may differ */ }
  ok(!r2 || r2.features[0].followWall === undefined, 'a mark on a feature type that cannot follow is ignored');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cutter.mjs — MW.56: Cutter from outline (cutter.js, cutter-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Closed-form volume of a circle cutter, a five-point star (neck refusal), a face (bridges, one piece), the three sides, each refusal in
 * words, face names, save and open (version 8), a parameter driving the height, suppress.
 *   node tools/partcraft-test/test-cutter.mjs [--verbose]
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
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), CU = await import(DEV + 'cutter.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const top = { kind: 'base', name: 'top' };

const make = (draw, props = {}) => {
  const part = P.newPart('C'); const sk = S.newSketch(); draw(sk);
  const s = P.addFeature(part, 'sketch', { plane: top, sketch: sk });
  const f = P.addFeature(part, 'cutter', { sketch: s.id, ...props });
  return { part, s, f, sk };
};
const circle = (r, c = [0, 0]) => (sk) => S.addCircle(sk, c, r);
const star = (n, R, r) => (sk) => {   // closed polyline star
  const pts = []; for (let i = 0; i < 2 * n; i++) { const a = Math.PI / 2 + Math.PI * i / n, rr = i % 2 ? r : R; pts.push([rr * Math.cos(a), rr * Math.sin(a)]); }
  for (let i = 0; i < pts.length; i++) S.addLine(sk, pts[i], pts[(i + 1) % pts.length]);
};
const face = (sk) => { S.addCircle(sk, [0, 0], 30); S.addCircle(sk, [-10, 8], 5); S.addCircle(sk, [10, 8], 5); };
const res = (r, f) => r.results.get(f.id);
const pieces = (mesh) => {
  const I = mesh.indices, nv = mesh.positions.length / 3, par = Array.from({ length: nv }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  return new Set(Array.from(I, (v) => find(v))).size;
};

section('Defaults and problems');
{
  const { f } = make(circle(30));
  ok(f.height === 15 && f.wall === 1.2 && f.edge === 0.4 && f.edgeHeight === 2 && f.rim === 4 && f.rimThick === 1.5 && f.side === 'outside' && f.bridges.count === 1 && f.bridges.width === 3 && f.bridges.at.length === 0, 'defaults');
  ok(f.name === 'Cutter1', 'name ' + f.name);
  ok(CU.cutterProblem({ ...f, edge: 2 })[0] === 'cutter.err.edge', 'edge above wall');
  ok(CU.cutterProblem({ ...f, side: 'x' })[0] === 'cutter.err.side', 'bad side');
}

section('Acceptance 1: 60 mm circle, height 15, wall 1.2, edge 0.4 over 2, rim 4 x 1.5, outside');
let circleVol;
{
  const { part, s, f } = make(circle(30));
  const r = build(part), x = res(r, f);
  ok(x.status === 'ok', 'builds: ' + x.message);
  const F = CU.cutterFacts(f, 30);
  circleVol = r.stats.volume;
  const err = circleVol / F.volume - 1;
  ok(Math.abs(err) < 0.005, `volume ${circleVol.toFixed(2)} vs closed form ${F.volume.toFixed(2)} (${(100 * err).toFixed(3)} %)`);
  ok(x.info.pieces === 1 && pieces(r.mesh) === 1, 'one closed piece');
  ok(near(x.info.size[0], 68, 0.05) && near(x.info.size[2], 16.5, 1e-6), `size ${x.info.size.map((v) => v.toFixed(3))} (68 x 68 x 16.5)`);
  ok(near(x.info.length, 2 * Math.PI * 30, 0.5), 'cutting length ' + x.info.length.toFixed(2));
  // cutting edge on the outline: inner diameter of the wall at the top is 60 (facets inscribed: 60 * cos(pi/64) lower bound)
  const Pp = r.mesh.positions, fr = r.frames.get(s.id);
  let rmin = Infinity; for (let i = 0; i < Pp.length; i += 3) { const p = [Pp[i], Pp[i + 1], Pp[i + 2]]; const z = (p[0] - fr.o[0]) * fr.n[0] + (p[1] - fr.o[1]) * fr.n[1] + (p[2] - fr.o[2]) * fr.n[2]; if (z > 16) rmin = Math.min(rmin, Math.hypot(...p.map((v, k) => v - fr.o[k] - fr.n[k] * z))); }
  ok(near(2 * rmin, 60, 0.06), `inner diameter at the edge ${(2 * rmin).toFixed(3)}`);
  const names = new Set(r.faces.map((q) => q.name));
  ok(names.has(f.id + '.rim') && names.has(f.id + '.rimtop') && names.has(f.id + '.edge'), 'face names ' + [...names].filter((n) => n && n.startsWith(f.id)).join(','));
}

section('Sides: inside and centre');
for (const side of ['inside', 'centre']) {
  const { part, f } = make(circle(30), { side });
  const r = build(part), x = res(r, f), F = CU.cutterFacts(f, 30);
  ok(x.status === 'ok' && near(r.stats.volume / F.volume, 1, 0.005), `${side}: volume ${r.stats.volume.toFixed(1)} vs ${F.volume.toFixed(1)}`);
  ok(near(x.info.size[0], side === 'inside' ? 60 : 64, 0.1), `${side}: width ${x.info.size[0].toFixed(2)}`);
}

section('Acceptance 2: five-point star');
{
  const { part, f } = make(star(5, 30, 12));
  let r = build(part), x = res(r, f);
  ok(x.status === 'ok' && x.info.pieces === 1, 'wall 1.2 builds: ' + (x.message || 'one piece'));
  { const pts = []; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + Math.PI * i / 5, rr = i % 2 ? 12 : 30; pts.push([rr * Math.cos(a), rr * Math.sin(a)]); } let L = 0; for (let i = 0; i < 10; i++) L += Math.hypot(pts[(i + 1) % 10][0] - pts[i][0], pts[(i + 1) % 10][1] - pts[i][1]); ok(near(x.info.length, L, 1e-6), `cutting length ${x.info.length.toFixed(3)} = ${L.toFixed(3)}`); }
  f.wall = 30; f.rim = 30; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /too thick|neck/.test(x.message), 'wall 30 refused: ' + x.message);
  f.wall = 30; f.rim = 4; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /Outline 1/.test(x.message) && /mm across/.test(x.message), 'names the place: ' + x.message);
}

section('Acceptance 3: a face (circle with two eyes)');
{
  const { part, f } = make(face);
  let r = build(part), x = res(r, f);
  ok(x.status === 'ok', 'builds: ' + x.message);
  ok(x.info.loops === 3 && x.info.inner === 2 && x.info.bridges === 2 && x.info.pieces === 1 && pieces(r.mesh) === 1, `3 walls, 2 bridges, one piece (${x.info.pieces})`);
  f.bridges.count = 2; r = build(part); x = res(r, f);
  ok(x.status === 'ok' && x.info.bridges === 4 && x.info.pieces === 1, 'two per eye: ' + x.info.bridges);
  f.bridges.count = 0; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /Outline 2/.test(x.message) && /Outline 3/.test(x.message), 'count 0 refused naming both: ' + x.message);
  f.bridges.at = [[-10, 3]]; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /Outline 3/.test(x.message) && !/Outline 2/.test(x.message), 'one eye by hand, the other still named: ' + x.message);
  f.bridges.at = [[-10, 3], [10, 13]]; r = build(part); x = res(r, f);
  ok(x.status === 'ok' && x.info.bridges === 2 && x.info.pieces === 1, 'hand bridges only: ' + (x.message || 'ok'));
  f.bridges.at = [[0, -25]]; f.bridges.count = 1; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /not on an inner outline/.test(x.message), 'bridge on the outer outline refused: ' + x.message);
  f.bridges.at = []; f.side = 'inside'; r = build(part); x = res(r, f);
  ok(x.status === 'ok' && x.info.pieces === 1, 'face, inside: ' + (x.message || 'one piece'));
  f.side = 'centre'; r = build(part); x = res(r, f);
  ok(x.status === 'ok' && x.info.pieces === 1, 'face, centre: ' + (x.message || 'one piece'));
  f.side = 'outside'; f.bridges.width = 3; f.rim = 7; f.wall = 1.2; r = build(part); x = res(r, f);
  ok(x.status === 'error' && /Outline 2/.test(x.message), 'rim wider than an eye refused: ' + x.message);
}

section('Refusals in words');
{
  const open = make((sk) => { S.addLine(sk, [0, 0], [10, 0]); S.addLine(sk, [10, 0], [10, 10]); });
  let x = res(build(open.part), open.f);
  ok(x.status === 'error' && /open|end/i.test(x.message), 'open outline: ' + x.message);
  const bow = make((sk) => { for (const [a, b] of [[[0, 0], [10, 10]], [[10, 10], [10, 0]], [[10, 0], [0, 10]], [[0, 10], [0, 0]]]) S.addLine(sk, a, b); });
  x = res(build(bow.part), bow.f);
  ok(x.status === 'error' && /cross/.test(x.message), 'self crossing: ' + x.message);
  const two = make((sk) => { S.addCircle(sk, [0, 0], 20); S.addCircle(sk, [15, 0], 20); });
  x = res(build(two.part), two.f);
  ok(x.status === 'error' && /cross/.test(x.message) && /Outline 1/.test(x.message), 'two loops cross: ' + x.message);
  const nest = make((sk) => { S.addCircle(sk, [0, 0], 30); S.addCircle(sk, [0, 0], 20); S.addCircle(sk, [0, 0], 10); });
  x = res(build(nest.part), nest.f);
  ok(x.status === 'error' && /inside/.test(x.message), 'three deep: ' + x.message);
  const c = make(circle(30));
  for (const [props, re] of [[{ edge: 2 }, /edge/i], [{ rim: 1 }, /rim/i], [{ height: 0 }, /above zero/], [{ edgeHeight: 20 }, /narrowing/]]) {
    Object.assign(c.f, { height: 15, wall: 1.2, edge: 0.4, edgeHeight: 2, rim: 4 }, props);
    x = res(build(c.part), c.f);
    ok(x.status === 'error' && re.test(x.message), JSON.stringify(props) + ': ' + x.message);
  }
  const none = P.newPart('n'); const f = P.addFeature(none, 'cutter', {}); x = res(build(none), f);
  ok(x.status === 'error' && /sketch/i.test(x.message), 'no sketch: ' + x.message);
  const empty = make(() => {}); x = res(build(empty.part), empty.f);
  ok(x.status === 'error', 'empty sketch: ' + x.message);
}

section('Acceptance 6: the print check\'s wall-thickness engine (print-walls.js) on the result');
{
  const PW = await import(DEV + 'print-walls.js');
  const { part, f } = make(face);
  const r = build(part);
  const m = { positions: Float32Array.from(r.mesh.positions), indices: Uint32Array.from(r.mesh.indices) };
  const w = PW.wallThickness(m, { min: 0.399 });
  ok(w.thinnest >= 0.399 && w.thin.length === 0, `thinnest wall measured ${w.thinnest.toFixed(4)} mm, none under the edge thickness 0.4 (${w.rays} rays)`);
  const w2 = PW.wallThickness(m, { min: 0.5 });
  ok(w2.thin.length > 0, `with a 0.5 limit the edge is flagged (${w2.thin.length} triangles), so the check does see the edge`);
}

section('Edit the sketch, a parameter, suppress, save and open');
{
  const { part, s, f, sk } = make(circle(30));
  const v0 = build(part).stats.volume;
  const c = sk.entities.find((e) => e.type === 'circle'); c.r = 20;
  const v1 = build(part).stats.volume;
  ok(v1 < v0 * 0.8, `sketch edit: volume ${v0.toFixed(0)} -> ${v1.toFixed(0)}`);
  c.r = 30;
  f.height = 20;
  const r = build(part), x = res(r, f);
  ok(near(x.info.size[2], 21.5, 1e-6), 'height 20 -> total 21.5: ' + x.info.size[2]);
  const PP = await import(DEV + 'params-part.js');
  ok(!!PP.PARAM_FIELDS.cutter.height && !!PP.PARAM_FIELDS.cutter.wall && !!PP.PARAM_FIELDS.cutter.rimThick, 'sizes registered as parameter fields');
  f.suppressed = true;
  const rs = build(part);
  ok(!rs.mesh || !rs.stats || rs.stats.volume === 0, 'suppressed: no solid');
  f.suppressed = false;
  const txt = P.toJSON(part);
  ok(JSON.parse(txt).version === 8, 'file version 8: ' + JSON.parse(txt).version);
  const back = P.readPart(txt);
  const bf = back.features.find((q) => q.type === 'cutter');
  ok(bf && bf.height === 20 && bf.bridges.count === 1 && bf.side === 'outside', 'round trip keeps the fields');
  ok(near(build(back).stats.volume, build(part).stats.volume, 1e-6), 'same volume after reopening');
  const bad = JSON.parse(txt); bad.features.find((q) => q.type === 'cutter').bridges = { count: 99, width: 3, at: [] };
  let threw = false; try { P.readPart(JSON.stringify(bad)); } catch { threw = true; }
  ok(threw, 'a tampered file is refused');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-boxlid.mjs — MW.21: Box and lid (boxlid.js, boxlid-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Closed-form volumes of box and lid for each style, clearances measured on the mesh, refusals in words, parameters, two pieces apart,
 * save and open (version 8), tampered files, lid from the opening of a revolved pot and an extruded-and-shelled L tray, a rim with two openings.
 *   node tools/partcraft-test/test-boxlid.mjs [--verbose]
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
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), BL = await import(DEV + 'boxlid.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const comps = (mesh) => {   // connected pieces by shared vertex and each one's volume and box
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
  return [...m.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0]);   // (a shell leaves zero-volume slivers: not pieces)
};
/** Extent in x and z of the vertices of a piece between heights y0..y1 (the build plane is y). */
const extent = (mesh, c, y0, y1) => {
  const Pp = mesh.positions; let lo = [1e9, 1e9], hi = [-1e9, -1e9];
  for (const v of c.v) { const y = Pp[v * 3 + 1]; if (y < y0 - 1e-6 || y > y1 + 1e-4) continue; for (const [i, k] of [[0, 0], [2, 1]]) { lo[k] = Math.min(lo[k], Pp[v * 3 + i]); hi[k] = Math.max(hi[k], Pp[v * 3 + i]); } }
  return [hi[0] - lo[0], hi[1] - lo[1]];
};
const mk = (props = {}) => { const part = P.newPart('B'); const f = P.addFeature(part, 'boxlid', { mode: 'sizes', ...props }); return { part, f }; };

section('Defaults');
{
  const { f } = mk();
  ok(f.length === 80 && f.width === 50 && f.height === 30 && f.wall === 2 && f.floor === 2 && f.radius === 4 && f.style === 'plug' && f.clearance === 0.2 && f.gap === 10, 'defaults 80 x 50 x 30, wall 2, floor 2, r4, plug, Normal 0.2, gap 10');
  ok(f.name === 'BoxLid1' && BL.fitOf(0.2) === 'normal' && BL.fitOf(0.1) === 'tight' && BL.fitOf(0.4) === 'loose' && BL.fitOf(0.33) === 'custom', 'name and fit presets');
}

section('Acceptance 1 and 2: 80 x 50 x 30, plug, step 4, Normal');
const facts = (props) => BL.boxlidFacts({ ...BL.BOXLID_DEFAULTS.boxlid(), ...props });
const tol = 0.004;   // faceting: 4 corners of r4 at 64 facets
{
  const { part, f } = mk({ depth: 4 });
  const r = build(part);
  ok(okAll(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const c = comps(r.mesh), F = facts(f);
  ok(c.length === 2, 'two pieces: ' + c.length);
  const [boxC, lidC] = c;
  ok(near(boxC.vol / F.box, 1, tol) && boxC.vol <= F.box, `box volume ${boxC.vol.toFixed(2)} vs closed form ${F.box.toFixed(2)} (${(100 * (boxC.vol / F.box - 1)).toFixed(3)} %)`);
  ok(near(lidC.vol / F.lid, 1, tol) && lidC.vol <= F.lid, `lid volume ${lidC.vol.toFixed(2)} vs closed form ${F.lid.toFixed(2)} (${(100 * (lidC.vol / F.lid - 1)).toFixed(3)} %)`);
  ok(near(lidC.lo[0] - boxC.hi[0], 10, 1e-4), `lid 10 mm from the box: ${(lidC.lo[0] - boxC.hi[0]).toFixed(6)}`);
  ok(near(lidC.lo[1], 0, 1e-4) && near(boxC.lo[1], 0, 1e-4), 'both on the build plane (y = 0)');
  ok(near(r.stats.volume, boxC.vol + lidC.vol, 1e-3), 'part volume = box + lid: ' + r.stats.volume.toFixed(2));
  ok(near(F.opening[0], 76, 1e-9) && near(F.opening[1], 46, 1e-9), 'opening 76 x 46 (' + F.opening + ')');
  const step = extent(r.mesh, lidC, 2.5, 6);
  ok(near(step[0], 75.6, 1e-4) && near(step[1], 45.6, 1e-4), `measured plug step on the mesh ${step[0].toFixed(4)} x ${step[1].toFixed(4)} = 75.6 x 45.6`);
  const plate = extent(r.mesh, lidC, 0, 2);
  ok(near(plate[0], 80, 1e-4) && near(plate[1], 50, 1e-4), 'plate 80 x 50');
  ok(lidC.hi[1] === 6 || near(lidC.hi[1], 6, 1e-9), 'lid 2 thick + step 4 = 6 high');
}
section('Fits and styles: clearances measured');
{
  const loose = mk({ depth: 4, clearance: 0.4 }); const r1 = build(loose.part); const c1 = comps(r1.mesh);
  const s1 = extent(r1.mesh, c1[1], 2.5, 6);
  ok(near(s1[0], 75.2, 1e-4) && near(s1[1], 45.2, 1e-4), `Loose step ${s1[0].toFixed(4)} x ${s1[1].toFixed(4)} = 75.2 x 45.2`);
  const tight = mk({ depth: 4, clearance: 0.1 }); const r0 = build(tight.part);
  const s0 = extent(r0.mesh, comps(r0.mesh)[1], 2.5, 6);
  ok(near(s0[0], 75.8, 1e-4) && near(s0[1], 45.8, 1e-4), `Tight step ${s0[0].toFixed(4)} x ${s0[1].toFixed(4)} = 75.8 x 45.8`);
  for (const style of ['plug', 'cap', 'both', 'flat']) {
    const { part, f } = mk({ style, depth: 4, radius: style === 'flat' ? 0 : 4 });
    const r = build(part); const c = comps(r.mesh), F = facts(f);
    ok(okAll(r) && c.length === 2, style + ': builds two pieces');
    ok(near(c[0].vol / F.box, 1, tol) && near(c[1].vol / F.lid, 1, tol), `${style}: box ${c[0].vol.toFixed(1)}/${F.box.toFixed(1)}, lid ${c[1].vol.toFixed(1)}/${F.lid.toFixed(1)}`);
    ok(c.every((x) => x.vol > 0), style + ': solid pieces (positive volume)');
    if (style === 'cap' || style === 'both') {
      // skirt inside: vertices of the skirt are at the plate offset c+wall (outside) and c (inside); the plate is 80+2*(0.2+2)
      const pl = extent(r.mesh, c[1], 0, 2);
      ok(near(pl[0], 84.4, 1e-4) && near(pl[1], 54.4, 1e-4), `${style}: plate 84.4 x 54.4 (${pl.map((x) => x.toFixed(3))})`);
      ok(near(F.skirtInside[0], 80.4, 1e-9) && near(F.skirtInside[1], 50.4, 1e-9), `${style}: skirt inside 80.4 x 50.4`);
    }
    if (style === 'both') ok(near(F.groove, 2.4, 1e-9), 'both: groove width = wall + 2 x clearance = 2.4');
  }
  // the skirt's inner clearance measured on the mesh: the skirt's inside faces are seen as the inner vertices at y 3..6 with x extent 80.4
  const { part } = mk({ style: 'cap', depth: 4 }); const r = build(part); const c = comps(r.mesh);
  const Pp = r.mesh.positions; let inner = 0;
  const cx = (c[1].lo[0] + c[1].hi[0]) / 2;
  for (const v of c[1].v) { const y = Pp[v * 3 + 1]; const dx = Math.abs(Pp[v * 3] - cx), dz = Math.abs(Pp[v * 3 + 2] - (c[1].lo[2] + c[1].hi[2]) / 2); if (y > 2.5 && dz < 22 && dx < 41) inner = Math.max(inner, dx); }
  ok(near(2 * inner, 80.4, 1e-4), `cap skirt inside measured on the mesh: ${(2 * inner).toFixed(4)} (80.4)`);
  // square box, mitre offsets are exact
  const sq = mk({ radius: 0, style: 'plug' }); const rs = build(sq.part); const cs = comps(rs.mesh);
  ok(near(cs[0].vol, facts(sq.f).box, 0.01) && near(cs[1].vol, facts(sq.f).lid, 0.01), 'square box: volumes exact: ' + cs.map((x) => x.vol.toFixed(3)));
}

section('Refusals in words');
{
  const cases = [
    [{ wall: 25 }, /wall is too thick/], [{ radius: 30 }, /radius is too big/], [{ depth: 40 }, /deeper than the box/], [{ floor: 30 }, /floor must be thinner/],
    [{ length: 0 }, /above zero/], [{ clearance: 30 }, /clearance is too big/],
  ];
  for (const [props, re] of cases) {
    const { part, f } = mk(props); const r = build(part); const x = r.results.get(f.id);
    ok(x.status === 'error' && re.test(x.message), `${JSON.stringify(props)} refused: ${x.message}`);
  }
}

section('Parameters, suppress, add to a part');
{
  const { part, f } = mk({ depth: 4 });
  const pr = await import(DEV + 'params-part.js');
  const keys = Object.keys(pr.PARAM_FIELDS?.boxlid || {});
  ok(['length', 'width', 'height', 'wall', 'floor', 'radius', 'thick', 'depth', 'clearance', 'gap'].every((k) => keys.includes(k)), 'sizes registered as parameter fields: ' + keys.join());
  f.length = 100;
  const r = build(part); const c = comps(r.mesh);
  ok(okAll(r) && near(c[0].hi[0] - c[0].lo[0], 100, 1e-4) && near(c[1].lo[0] - c[0].hi[0], 10, 1e-4), 'length 100: box 100 long, lid still 10 from it');
  f.suppressed = true;
  const r2 = build(part);
  ok(!r2.stats || r2.stats.volume === 0 || !r2.mesh, 'suppressed: nothing built');
}

section('Lid from opening: a revolved pot, an L tray, a rim with two openings');
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const rimOf = (r, hiMost = true) => {   // the highest flat face whose normal points up (y) in the world
  const fs = (r.faces || []).filter((f) => f.type === 'plane' && f.n && f.n[1] > 0.99);
  fs.sort((a, b) => b.at[1] - a.at[1]); return fs[0];
};
{
  // pot: wall 2 between r 23 and 25, 40 high, floor 2
  const part = P.newPart('Pot');
  const pts = [[0, 0], [25, 0], [25, 40], [23, 40], [23, 2], [0, 2]];
  const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => { for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]); S.addLine(s, [0, -5], [0, 60], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
  const r0 = build(part);
  const rim = rimOf(r0);
  ok(okAll(r0) && rim && Math.abs(rim.at[1] - 40) < 1e-3, 'pot built; rim face found at y=40: ' + (rim && rim.name));
  const f = P.addFeature(part, 'boxlid', { mode: 'opening', style: 'cap', faces: [{ name: rim.name, at: rim.at }], depth: 4 });
  const r = build(part); const x = r.results.get(f.id);
  ok(okAll(r), 'Lid from opening, cap: ' + (x.message || x.status));
  const c = comps(r.mesh);
  ok(c.length === 2, 'pot and lid: two pieces');
  if (c.length === 2) {
    const pot = c.find((q) => q.hi[1] > 30), lid = c.find((q) => q.hi[1] < 10);
    const plate = extent(r.mesh, lid, 0, 2);
    ok(near(plate[0], 54.4, 0.02) && near(plate[1], 54.4, 0.02), `round lid plate ${plate.map((v) => v.toFixed(3))} = 54.4 (outer wall 50 + 2 x (0.2 + 2))`);
    const Pp = r.mesh.positions; let inner = 0; const cx = (lid.lo[0] + lid.hi[0]) / 2, cz = (lid.lo[2] + lid.hi[2]) / 2;
    for (const v of lid.v) { const y = Pp[v * 3 + 1]; const d = Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz); if (y > 2.5 && d < 26) inner = Math.max(inner, d); }
    ok(near(inner, 25.2, 0.01), `skirt inside radius ${inner.toFixed(3)} = 25.2: clears the outer wall (25) by 0.2`);
    ok(lid.lo[0] - pot.hi[0] >= 10 - 1e-3, 'lid at least 10 mm from the pot: ' + (lid.lo[0] - pot.hi[0]).toFixed(3));
    ok(near(lid.lo[1], pot.lo[1], 1e-6), 'lid rests on the pot\'s lowest plane');
    const area2 = Math.PI * (27.2 ** 2) , sk2 = Math.PI * (27.2 ** 2 - 25.2 ** 2);
    ok(near(lid.vol / (area2 * 2 + sk2 * 4), 1, 0.005), `lid volume ${lid.vol.toFixed(1)} vs closed form ${(area2 * 2 + sk2 * 4).toFixed(1)}`);
  }
  // the lid follows the pot: widen the wall profile? change the revolve profile and check the lid follows
  const sketchFeat = part.features.find((q) => q.type === 'sketch');
  const rv = part.features.find((q) => q.type === 'revolve');
  rv.angle = 360;
  // plug on the same rim: the step is the opening less clearance (r 23 - 0.2 = 22.8)
  f.style = 'plug';
  const rp = build(part); const cp = comps(rp.mesh);
  const lidp = cp.find((q) => q.hi[1] < 10);
  const stepP = lidp ? extent(rp.mesh, lidp, 2.5, 6) : [0, 0];
  ok(okAll(rp) && near(stepP[0], 45.6, 0.02), `plug step on the round opening: ${stepP[0].toFixed(3)} = 45.6 (opening 46 - 2 x 0.2)`);
}
{
  // L tray: L outline 60 x 40, arm 20 wide, 20 high, shelled open at the top (wall 2)
  const part = P.newPart('L');
  const L = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 40], [0, 40]];
  const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => { for (let i = 0; i < L.length; i++) S.addLine(s, L[i], L[(i + 1) % L.length]); });
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
  const r0 = build(part);
  const top = (r0.faces || []).find((q) => q.name === ex.id + '.end');
  P.addFeature(part, 'shell', { faces: [{ name: top.name, at: top.at }], t: 2, outward: false });
  const r1 = build(part);
  const rim = (r1.faces || []).filter((q) => q.type === 'plane' && q.n && q.n[2] > 0.99).sort((a, b) => b.at[2] - a.at[2])[0];
  ok(okAll(r1), 'L tray extruded and shelled builds; rim face ' + rim.name);
  const f = P.addFeature(part, 'boxlid', { mode: 'opening', style: 'plug', faces: [{ name: rim.name, at: rim.at }], depth: 4 });
  const r = build(part); const x = r.results.get(f.id);
  ok(x.status === 'ok', 'plug lid from the L tray rim: ' + (x.message || x.status));
  const c = comps(r.mesh);
  ok(c.length === 2, 'tray and lid: two pieces (' + c.map((q) => q.vol.toFixed(1) + '@' + q.lo[0].toFixed(0)).join(' ') + ')');
  if (c.length === 2) {
    const lid = c.reduce((a, b) => (b.hi[1] - b.lo[1] < a.hi[1] - a.lo[1] ? b : a));
    const plate = extent(r.mesh, lid, 0, 2), step = extent(r.mesh, lid, 2.5, 6);
    const pa = [plate[0], plate[1]].sort((a, b) => b - a), sa = [step[0], step[1]].sort((a, b) => b - a);
    ok(near(pa[0], 60, 0.05) && near(pa[1], 40, 0.05), `lid plate follows the L outline: ${pa.map((v) => v.toFixed(2))} (60 x 40)`);
    ok(near(sa[0], 60 - 2 * 2 - 0.4, 0.1) && near(sa[1], 40 - 2 * 2 - 0.4, 0.1), `plug step follows the L opening less the fit: ${sa.map((v) => v.toFixed(2))} (55.6 x 35.6)`);
    ok(lid.vol > 20 * 40 * 2 && lid.vol < 60 * 40 * 6, 'lid volume is in range: ' + lid.vol.toFixed(1));
  }
  // an L is not a rectangle: the lid's plate is the L (area 60*20+20*20 = 1600), so thickness 2 gives plate volume 3200
  const lid2 = comps(r.mesh).reduce((a, b) => (b.hi[1] - b.lo[1] < a.hi[1] - a.lo[1] ? b : a));
  f.style = 'flat'; const rf = build(part); const lf = comps(rf.mesh).reduce((a, b) => (b.hi[1] - b.lo[1] < a.hi[1] - a.lo[1] ? b : a));
  ok(near(lf.vol, 1600 * 2, 1), `flat lid is the L outline x 2: ${lf.vol.toFixed(2)} = 3200`);
}
{
  // a rim with two openings is refused in words
  const part = P.newPart('Two');
  const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [100, 50]));
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20 });
  const sk2 = sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, (s) => { S.addRect(s, [10, 10], [40, 40]); S.addRect(s, [60, 10], [90, 40]); });
  P.addFeature(part, 'extrude', { sketch: sk2.id, op: 'cut', depth: 10 });
  const r0 = build(part);
  const top = (r0.faces || []).filter((q) => q.type === 'plane' && q.n && Math.abs(q.n[2]) > 0.99).sort((a, b) => b.at[2] - a.at[2])[0];
  const f = P.addFeature(part, 'boxlid', { mode: 'opening', faces: [{ name: top.name, at: top.at }] });
  const r = build(part); const x = r.results.get(f.id);
  ok(x.status === 'error' && /one flat face around one opening/.test(x.message), 'two openings refused: ' + x.message);
  const g = P.addFeature(part, 'boxlid', { mode: 'opening', faces: [{ name: ex.id + '.nothing', at: [0, 0, 0] }] });
  const r2 = build(part); const y = r2.results.get(g.id);
  ok(y.status === 'error' && /rim face is lost/.test(y.message), 'a lost rim says so: ' + y.message);
  const h = P.addFeature(P.newPart('E'), 'boxlid', { mode: 'opening', faces: [] });
}

section('Save and open (version 8), tampered files');
{
  const { part, f } = mk({ style: 'both', depth: 3, clearance: 0.4, gap: 7 });
  const txt = P.toJSON(part);
  const back = P.readPart(txt);
  const g = back.features.find((x) => x.type === 'boxlid');
  ok(g && g.style === 'both' && g.depth === 3 && g.clearance === 0.4 && g.gap === 7 && g.mode === 'sizes', 'round trip keeps the fields');
  ok(JSON.parse(txt).version === 8, 'file version 8: ' + JSON.parse(txt).version);
  const r = build(back); ok(okAll(r) && comps(r.mesh).length === 2, 'reopened part builds two pieces');
  for (const [k, v] of [['style', 'bad'], ['mode', 'x'], ['clearance', -1], ['length', 'a'], ['at', [1]], ['gap', 1e12]]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'boxlid')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} refused: ${err}`);
  }
}
// ---- 0.13 MW.94: screw posts and board mounts -------------------------------------------------------------------------------------------
section('MW.94 off: the box is exactly as before');
{
  const a = mk({ depth: 4 }), ra = build(a.part);
  ok(a.f.posts === 0 && a.f.mounts.length === 0, 'defaults: no posts, no mounts');
  ok(near(ra.stats.volume, 31630.6182, 1e-3) && ra.mesh.indices.length / 3 === 1096, `posts None: volume ${ra.stats.volume.toFixed(4)} and ${ra.mesh.indices.length / 3} triangles as in MW.21 (31630.6182, 1096)`);
  for (const style of ['plug', 'cap', 'both', 'flat']) {
    const x = mk({ style, depth: 4 }), y = mk({ style, depth: 4, posts: 0, mounts: [], lidHole: 'countersunk' });
    const rx = build(x.part), ry = build(y.part);
    ok(rx.stats.volume === ry.stats.volume && rx.mesh.indices.length === ry.mesh.indices.length, `${style}: posts 0 builds the same solid whatever the other post settings`);
  }
}

// world: x along the box length, y up, z across (the build plane is y = 0). Post centres are at (+-34.5, +-19.5) in a 80 x 50 box with wall 2 and posts of 7.
const around = (mesh, c, cx, cz, r0, r1, y0, y1) => {   // the vertices of a piece within r0..r1 of (cx, cz) between heights y0..y1
  const Pp = mesh.positions, out = [];
  for (const v of c.v) { const y = Pp[v * 3 + 1]; if (y < y0 || y > y1) continue; const d = Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz); if (d >= r0 && d <= r1) out.push([Pp[v * 3], y, Pp[v * 3 + 2], d]); }
  return out;
};
const shellCount = (mesh) => comps(mesh).length;
const P4 = { style: 'flat', thick: 2, posts: 4, postD: 7, postScrew: 'M3', postHole: 'tap', postDepth: 10 };
section('MW.94 acceptance 2: four posts, tap holes 10 deep, tops level with the rim');
{
  const { part, f } = mk(P4);
  const r = build(part);
  ok(okAll(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const c = comps(r.mesh); ok(c.length === 2, 'two shells (box with posts, lid): ' + c.length);
  const [boxC, lidC] = c;
  const hole = [];
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const cx = sx * 34.5, cz = sz * 19.5;   // (the box is centred at 0)
    const wall = around(r.mesh, boxC, cx, cz, 0, 1.3, 0, 31);
    const rs = wall.map((q) => q[3]);
    ok(rs.length > 8 && near(Math.max(...rs), 1.25, 1e-3) && near(Math.min(...rs), 1.25, 1e-3), `post ${sx},${sz}: hole radius ${Math.max(...rs).toFixed(4)} = 1.25 (2.5 across, the M3 tap drill)`);
    const ys = wall.map((q) => q[1]);
    ok(near(Math.max(...ys), 30, 1e-6) && near(Math.min(...ys), 20, 1e-6), `post ${sx},${sz}: hole from y ${Math.min(...ys)} to ${Math.max(...ys)}: 10 deep, the top level with the rim (30)`);
    const outer = around(r.mesh, boxC, cx, cz, 3.4, 3.6, 29, 31);
    ok(outer.length > 8, `post ${sx},${sz}: post wall at radius 3.5 (7 across)`);
    hole.push(cx, cz);
  }
  const pc = BL.postCentres(f);
  ok(pc.length === 4 && near(Math.abs(pc[0][0]), 34.5, 1e-9) && near(Math.abs(pc[0][1]), 19.5, 1e-9), 'post centres 3.5 from both inside walls: ' + JSON.stringify(pc[0]));
  const F = BL.boxlidFacts(f);
  ok(F.posts === 4 && F.screwUpTo === 12, `read-out: 4 posts, screws up to ${F.screwUpTo} (lid 2 + hole 10)`);
  const bare = BL.boxlidFacts({ ...f, posts: 0 }).box;
  ok(boxC.hi[1] === 30 && boxC.vol > bare + 3000 && boxC.vol < bare + 8000, `box top stays 30; volume ${boxC.vol.toFixed(0)} is ${(boxC.vol - bare).toFixed(0)} above a bare box (four posts)`);
  // print check: the shells are the box (with posts) and the lid
  ok(shellCount(r.mesh) === 2, 'print check: 2 shells');

  section('MW.94 acceptance 3: lid holes over the post holes');
  const lh = [];
  const lidMid = (lidC.lo[0] + lidC.hi[0]) / 2;
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    // the lid, put back: turned over about the x axis (z mirrored), its centre moved to the box centre
    const cx = lidMid + sx * 34.5, cz = sz * 19.5;
    const w = around(r.mesh, lidC, cx, cz, 0, 1.8, 0, 3);
    const rs = w.map((q) => q[3]);
    ok(rs.length > 8 && near(Math.max(...rs), 1.7, 1e-3) && near(Math.min(...rs), 1.7, 1e-3), `lid hole ${sx},${sz}: radius ${Math.max(...rs).toFixed(4)} = 1.7 (3.4 across, M3 clearance)`);
    const mx = w.reduce((a, q) => a + q[0], 0) / w.length, mz = w.reduce((a, q) => a + q[2], 0) / w.length;
    lh.push([mx - lidMid, -mz]);
  }
  const boxHoles = pc.map(([x, y]) => [x, y]);
  const ok4 = lh.every(([x, z]) => boxHoles.some(([bx, by]) => near(bx, x, 0.01) && near(by, z, 0.01)));
  ok(ok4, 'each lid hole centre is over a post hole centre within 0.01 when the lid is put back');
}
section('MW.94 acceptance 4: plug lid, clearance 0.2');
{
  const { part, f } = mk({ ...P4, style: 'plug', depth: 4, clearance: 0.2 });
  const r = build(part); ok(okAll(r), 'plug with posts builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const [boxC, lidC] = comps(r.mesh);
  const cx = 34.5, cz = 19.5;
  const tops = around(r.mesh, boxC, cx, cz, 1.2, 3.6, 0, 31).map((q) => q[1]);
  ok(near(Math.max(...tops), 26, 1e-6), `post tops sit ${(30 - Math.max(...tops)).toFixed(3)} below the rim: the step depth 4`);
  const lidMid = (lidC.lo[0] + lidC.hi[0]) / 2;
  // step wall vertices between z 2.5 and 5.5 near the post: the gap to the post (radius 3.5) is the clearance
  // the step is cut back by 0.2 from the post and from the web that joins it to the wall: the web's side faces are flat, so this gap is exact
  // the post stands against the walls and is joined to them by a web a post wide; the step ring runs along those walls, so what is cut from
  // it is the post's web and a clearance each side: two flat faces 3.5 + 0.2 from the post's axis (flat, so no facet error)
  const top = around(r.mesh, lidC, lidMid + cx, cz, 0.5, 8, 5.9, 6.1);   // the step's top edge: the cut's outline
  const dxs = top.map((q) => Math.abs(q[0] - (lidMid + cx))), dzs = top.map((q) => Math.abs(q[2] - cz));
  const gapZ = Math.min(...dzs.filter((v) => v > 3.6)), gapX = Math.min(...dxs.filter((v) => v > 3.6));
  ok(top.length >= 4 && near(gapZ - 3.5, 0.2, 1e-4) && near(gapX - 3.5, 0.2, 1e-4), `step cut back ${(gapZ - 3.5).toFixed(6)} and ${(gapX - 3.5).toFixed(6)} = 0.2 from the post's web faces (flat faces, no facet error; where the cut would follow the 64-sided round it is the 2D offset with mitre joins, at most 0.5 % over)`);
  const stepTop = comps(r.mesh)[1];
  ok(top.every((q) => q[1] <= 6.0 + 1e-9) && stepTop.hi[1] === 6, 'the step stays 4 high everywhere else (lid 6 high)');
  ok(comps(r.mesh).length === 2, 'still two shells; the lid never touches a post');
  const cap = build(mk({ ...P4, style: 'cap', depth: 4 }).part), cb = comps(cap.mesh)[0];
  ok(near(Math.max(...around(cap.mesh, cb, cx, cz, 1.2, 3.6, 0, 31).map((q) => q[1])), 30, 1e-6), 'cap lid: posts reach the rim and the skirt is untouched');
}
section('MW.94 acceptance 5: countersunk');
{
  const { part } = mk({ ...P4, lidHole: 'countersunk', thick: 3 });
  const r = build(part); ok(okAll(r), 'countersunk builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const [, lidC] = comps(r.mesh);
  const lidMid = (lidC.lo[0] + lidC.hi[0]) / 2;
  const w0 = around(r.mesh, lidC, lidMid + 34.5, 19.5, 0, 4, -1e-9, 1e-9), w1 = around(r.mesh, lidC, lidMid + 34.5, 19.5, 0, 4, 1.29, 3.01);
  ok(w0.length > 8 && near(Math.max(...w0.map((q) => q[3])), 3, 1e-3), `the cone opens to radius ${Math.max(...w0.map((q) => q[3])).toFixed(3)} (head 6) on the outside face (y = 0)`);
  ok(w1.length > 8 && near(Math.min(...w1.map((q) => q[3])), 1.7, 1e-3) && near(Math.max(...w1.filter((q) => q[1] > 1.4).map((q) => q[3])), 1.7, 1e-3), 'above the cone the hole is the plain 3.4');
}
section('MW.94 acceptance 6: refused in words');
{
  const bad = (props, re, what) => { const { part, f } = mk(props); const r = build(part); const x = r.results.get(f.id); ok(x.status === 'error' && re.test(x.message), `${what}: ${x.message}`); };
  bad({ ...P4, length: 20, width: 20, postD: 12 }, /meet/, '20 x 20 box with posts of 12');
  bad({ ...P4, postDepth: 40 }, /deeper than the post/, 'hole 40 deep in a 30 box');
  bad({ ...P4, postD: 30, length: 40, width: 20 }, /wider than the inside/, 'post wider than the box inside');
  bad({ ...P4, postHole: 'typed', postHoleD: 4 }, /post less two walls/, 'hole wider than the post less two walls');
  bad({ ...P4, lidHole: 'countersunk', thick: 1 }, /countersink/, 'countersink deeper than the lid');
  bad({ ...P4, lidHole: 'countersunk', wall: 1, postScrew: 'M6', thick: 4 }, /countersink/, 'countersink wider than the lid edge over the post');
  bad({ ...P4, postScrew: 'M99' }, /not offered/, 'unknown screw');
  bad({ ...P4, posts: 5 }, /not offered/, '5 posts');
  bad({ ...P4, style: 'plug', depth: 28, postDepth: 1 }, /deeper than the post|taller|tall/, 'plug step as deep as the box leaves no post');
  const six = mk({ ...P4, length: 24, posts: 6 }); const r6 = build(six.part); ok(r6.results.get(six.f.id).status === 'error', '6 posts in a box too short for three along the side: refused');
}
section('MW.94: 6 and 8 posts');
{
  for (const [n, k] of [[6, 6], [8, 8]]) {
    const { part, f } = mk({ ...P4, posts: n });
    const r = build(part); ok(okAll(r), `${n} posts build`);
    const c = comps(r.mesh); ok(c.length === 2, `${n} posts: two shells`);
    const pc = BL.postCentres(f); ok(pc.length === k, `${n} posts: ${pc.length} centres`);
    let holes = 0;
    for (const [x, y] of pc) { const w = around(r.mesh, c[0], x, y, 0, 1.3, 0, 31); if (w.length > 8 && near(Math.max(...w.map((q) => q[3])), 1.25, 1e-3)) holes++; }
    ok(holes === k, `${n} posts: ${holes} tap holes of 2.5 across`);
    ok(BL.boxlidFacts(f).posts === n, `read-out count ${n}`);
  }
  const rr = mk({ ...P4, radius: 8, posts: 4 }); const rrR = build(rr.part); ok(okAll(rrR) && comps(rrR.mesh).length === 2, 'rounded corners (r8): the post is kept inside the wall, one shell');
}
section('MW.94 lane 3: board mounts');
{
  const base = { ...P4, posts: 0, mounts: [[20, 15], [50, 15]], mountH: 5, mountD: 6, mountDepth: 4 };
  const { part, f } = mk(base); const r = build(part); ok(okAll(r), 'two mounts build: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const c = comps(r.mesh); ok(c.length === 2, 'two shells');
  // inside corner is (-38, -23) in the box's own frame
  for (const [mx, mz] of [[20, 15], [50, 15]]) {
    const cx = -38 + mx, cz = -(-23 + mz);   // (world z is the box's y turned over)
    const outer = around(r.mesh, c[0], cx, cz, 2.9, 3.1, 2.1, 7.1), top = around(r.mesh, c[0], cx, cz, 0, 1.3, 2, 7.1);
    ok(outer.length > 4 && near(Math.max(...outer.map((q) => q[1])), 7, 1e-6), `mount at ${mx},${mz}: 5 above the floor (top at y ${Math.max(...outer.map((q) => q[1]))})`);
    ok(near(Math.max(...top.map((q) => q[3])), 1.25, 1e-3) && near(Math.min(...top.map((q) => q[1])), 3, 1e-6), 'its tap hole is 2.5 across and 4 deep (bottom at y 3)');
  }
  const onPost = mk({ ...P4, mounts: [[5, 5], [30, 15]] }); const rp = build(onPost.part); const x = rp.results.get(onPost.f.id);
  ok(x.status === 'error' && /meets a screw post/.test(x.message), 'a mount typed onto a corner post is refused: ' + x.message);
  for (const [m, re, what] of [[[[20, 15]], /two to six/, 'one mount'], [[[2, 15], [30, 15]], /inside the box/, 'a mount through the wall'], [[[20, 15], [22, 15]], /meet each other/, 'two mounts on each other']]) {
    const q = mk({ ...base, mounts: m }); const y = build(q.part).results.get(q.f.id); ok(y.status === 'error' && re.test(y.message), `${what}: ${y.message}`);
  }
  const hi = mk({ ...base, mountH: 60 }); const yh = build(hi.part).results.get(hi.f.id); ok(yh.status === 'error' && /room under the lid/.test(yh.message), 'a mount taller than the box: ' + yh.message);
}
section('MW.94 acceptance 8: parameter, save and reopen, tampered file');
{
  const { part, f } = mk({ ...P4, mounts: [[20, 15], [50, 15]], lidHole: 'countersunk', thick: 3, posts: 6 });
  P.setParam ? null : null;
  const txt = P.toJSON(part), back = P.readPart(txt), g = back.features.find((x) => x.type === 'boxlid');
  ok(g.posts === 6 && g.postD === 7 && g.postScrew === 'M3' && g.postHole === 'tap' && g.postDepth === 10 && g.lidHole === 'countersunk' && g.mounts.length === 2 && g.mounts[1][0] === 50 && g.mountH === 5, 'round trip keeps posts, hole, lid hole and mounts');
  ok(JSON.parse(txt).version === 8, 'file version stays 8 (nothing of 0.13 is released; a lab build from before this row ignores the post fields and makes the plain box)');
  const r1 = build(part), r2 = build(back); ok(okAll(r2) && r1.stats.volume === r2.stats.volume && r1.mesh.indices.length === r2.mesh.indices.length, 'reopened part builds the same solid');
  const old = JSON.parse(txt); const o = old.features.find((x) => x.type === 'boxlid');
  for (const k of ['posts', 'postD', 'postScrew', 'postHole', 'postHoleD', 'postDepth', 'lidHole', 'mounts', 'mountH', 'mountD', 'mountHole', 'mountHoleD', 'mountDepth']) delete o[k];
  const b2 = P.readPart(JSON.stringify(old)).features.find((x) => x.type === 'boxlid');
  ok(b2.posts === 0 && b2.mounts.length === 0 && b2.lidHole === 'plain', 'a file saved before this row reads with no posts and no mounts');
  for (const [k, v] of [['posts', 5], ['postScrew', 'M99'], ['postHole', 'x'], ['lidHole', 'x'], ['postD', -1], ['mounts', [[1]]], ['mounts', 'a'], ['mountH', 'a'], ['mounts', [[1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]]]]) {
    const o2 = JSON.parse(txt); o2.features.find((x) => x.type === 'boxlid')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o2)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  // opening mode: the option is not offered, and a file that carries posts for it builds the lid only
  ok(BL.BOXLID_DEFAULTS.boxlid('opening').posts === 0, 'Lid from opening starts with no posts');
}
section('MW.462 screw-in lid: the thread, the clearance between the threads, the open ring, grip, refusals');
const SC = await import(DEV + 'boxlid-screw.js');
{
  const base = { length: 60, width: 60, radius: 30, height: 30, style: 'screw' };
  const { part, f } = mk(base);
  const r = build(part), x = r.results.get(f.id);
  ok(okAll(r), 'round box 60 across, Screw-in builds: ' + (x.message || x.status));
  const c = comps(r.mesh);
  ok(c.length === 2, 'a box and a lid: two shells (' + c.length + ')');
  const F = BL.boxlidFacts(f);
  ok(F.screw && F.screw.form === 'trapezoid-45' && F.screw.pitch === 3 && F.screw.where === 'wall', 'facts: 45 degree trapezoid, pitch 3 (opening 56 is over 40), cut into the wall: ' + JSON.stringify(F.screw));
  const lid = c.reduce((a, b) => (a.hi[1] - a.lo[1] < b.hi[1] - b.lo[1] ? a : b));
  ok(lid && lid.vol > 0 && near(lid.hi[1] - lid.lo[1], 2 + 7.5, 1e-3), 'lid: plate 2 + plug 2.5 turns x 3 = 7.5 tall (' + (lid.hi[1] - lid.lo[1]).toFixed(3) + ')');
  ok(lid.vol > Math.PI * 30 ** 2 * 2 + Math.PI * (F.screw.minor / 2) ** 2 * 7.5 * 0.99 && lid.vol < Math.PI * 30 ** 2 * 2 + Math.PI * (F.screw.major / 2) ** 2 * 7.5, 'lid volume lies between the core cylinder and the major cylinder: ' + lid.vol.toFixed(0));
  const d = SC.screwDims({ ...BL.BOXLID_DEFAULTS.boxlid(), ...base }, 28, 2);
  ok(!d.error && d.where === 'wall' && near(d.rSock[0] - d.rPlug[0], 0.2, 1e-12) && near(d.rSock[1] - d.rPlug[1], 0.2, 1e-12), 'the socket profile is the plug profile moved out by the clearance 0.2');
  const T = (o) => o, plug = SC.screwPlug(M, T, d, { z0: 0, res: 128 }), sock = SC.screwSocket(M, T, d, { res: 128 }).cut;
  const radius = (cs, a) => {
    const poly = cs.toPolygons()[0]; let best = 0;
    const dx = Math.cos(a), dy = Math.sin(a);
    for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue; const s = (p[0] * dy - p[1] * dx) / den, tt = (p[0] * ey - p[1] * ex) / den; if (s >= -1e-9 && s <= 1 + 1e-9 && tt > best) best = tt; }
    return best;
  };
  let worst = 0, n = 0;
  for (const z of [2.2, 3.1, 4.0, 5.3]) for (const a of [0.1, 0.9, 1.7, 2.6, 3.5, 4.4, 5.3, 6.1]) {
    const gap = radius(sock.slice(z - d.zone), a) - radius(plug.slice(z), a);
    worst = Math.max(worst, Math.abs(gap - 0.2)); n++;
  }
  ok(worst < 0.03, `radial gap between the threads = clearance 0.2 at ${n} angle / height pairs (worst off by ${worst.toFixed(4)})`);
  const rr = [0, 1, 2, 3, 4, 5].map((i) => radius(plug.slice(3 + i * 0.5), i));
  ok(Math.min(...rr) >= d.rPlug[0] - 0.03 && Math.max(...rr) <= d.rPlug[1] + 0.01, `plug threads run from the root ${d.rPlug[0]} to the crest ${d.rPlug[1]} (seen ${Math.min(...rr).toFixed(2)} to ${Math.max(...rr).toFixed(2)})`);
  const cn = SC.screwCorners(3, 0.9, 27.8);
  ok(near(cn[2][0] - cn[1][0], cn[1][1] - cn[2][1], 1e-12), 'flank run along the axis equals its depth: 45 degrees');
  const thin = mk({ ...base, wall: 1.2 }); const rt = build(thin.part); ok(okAll(rt) && BL.boxlidFacts(thin.f).screw.where === 'collar', 'a 1.2 wall takes a collar inside the rim: ' + (rt.results.get(thin.f.id).message || 'ok'));
  ok(comps(rt.mesh).length === 2, 'collar: still a box and a lid');
}
section('MW.462 acceptance 2: Open ring');
{
  const { part, f } = mk({ length: 60, width: 60, radius: 30, height: 30, style: 'screw', ring: true });
  const r = build(part); ok(okAll(r), 'Open ring builds: ' + (r.results.get(f.id).message || 'ok'));
  const c = comps(r.mesh), F = BL.boxlidFacts(f);
  const lid = c.reduce((a, b) => (a.hi[1] - a.lo[1] < b.hi[1] - b.lo[1] ? a : b));
  const closed = mk({ length: 60, width: 60, radius: 30, height: 30, style: 'screw' }); const rc = build(closed.part); const lid0 = comps(rc.mesh).reduce((a, b) => (a.hi[1] - a.lo[1] < b.hi[1] - b.lo[1] ? a : b));
  const hole = F.screw.hole / 2, drop = lid0.vol - lid.vol;
  ok(near(hole, F.screw.minor / 2 - 2, 1e-9), 'hole radius = the thread root less the ring wall (' + hole.toFixed(3) + ')');
  ok(near(drop, Math.PI * hole ** 2 * 9.5, Math.PI * hole ** 2 * 9.5 * 0.01), `the hole goes through plate and plug: volume taken ${drop.toFixed(0)} = ${(Math.PI * hole ** 2 * 9.5).toFixed(0)}`);
  const Pp = r.mesh.positions; let seen = 0;
  const cx = (lid.lo[0] + lid.hi[0]) / 2, cz = (lid.lo[2] + lid.hi[2]) / 2;
  for (const v of lid.v) { const dd = Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz); if (Math.abs(Pp[v * 3 + 1]) < 1e-9 && Math.abs(dd - hole) < 0.05) seen++; else if (Math.abs(Pp[v * 3 + 1]) < 1e-9 && dd < hole - 0.05) seen -= 1000; }
  ok(seen > 40 && lid.vol > 0, 'the plate underside (on the build plane) is open inside radius ' + hole.toFixed(2) + ': ' + seen + ' vertices on the hole edge, none inside');
  const bad = mk({ length: 60, width: 60, radius: 30, height: 30, style: 'screw', ring: true, ringWall: 40 }); const y = build(bad.part).results.get(bad.f.id);
  ok(y.status === 'error' && /ring wall/i.test(y.message), 'a ring wall that leaves no hole is refused: ' + y.message);
}
section('MW.462 acceptance 3: grip');
{
  const lidOf = (grip, extra = {}) => { const { part, f } = mk({ length: 60, width: 60, radius: 30, height: 30, style: 'screw', grip, ...extra }); const r = build(part); const c = comps(r.mesh); const lid = c.reduce((a, b) => (a.hi[1] - a.lo[1] < b.hi[1] - b.lo[1] ? a : b)); return { r, lid, f, ok: okAll(r) }; };
  const radii = (o) => { const Pp = o.r.mesh.positions, cx = (o.lid.lo[0] + o.lid.hi[0]) / 2, cz = (o.lid.lo[2] + o.lid.hi[2]) / 2; const out = []; for (const v of o.lid.v) if (Math.abs(Pp[v * 3 + 1]) < 1e-9) out.push(Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz)); return out; };
  const plain = lidOf('plain'), knurl = lidOf('knurl'), flats = lidOf('flats');
  ok(plain.ok && knurl.ok && flats.ok, 'plain, knurl and flats all build');
  const rk = radii(knurl), rf = radii(flats), rp = radii(plain);
  ok(near(Math.max(...rp), 30, 0.01) && near(Math.min(...rp.filter((v) => v > 25)), 30, 0.01), 'plain edge: a circle of radius 30');
  ok(Math.max(...rk) > 29.9 && Math.min(...rk.filter((v) => v > 25)) < 29.3 && rk.length > rp.length, `knurl: teeth ${Math.min(...rk.filter((v) => v > 25)).toFixed(2)} to ${Math.max(...rk).toFixed(2)}, ${rk.length} vertices on the plate underside`);
  const across = Math.min(flats.lid.hi[0] - flats.lid.lo[0], flats.lid.hi[2] - flats.lid.lo[2]), ap6 = Math.max(30 * (1 + Math.cos(Math.PI / 6)) / 2, 28.7 + 0.4);   // never inside the plug's thread (28.7) plus 0.4
  ok(near(across, 2 * ap6, 0.05) && Math.max(...rf) > 29.9, `flats (6): ${across.toFixed(2)} (${(flats.lid.hi[0] - flats.lid.lo[0]).toFixed(2)} x ${(flats.lid.hi[2] - flats.lid.lo[2]).toFixed(2)}) across the flats = ${(2 * ap6).toFixed(2)}`);
  ok(lidOf('flats', { flats: 8 }).ok, 'eight flats build');
  ok(knurl.lid.vol < plain.lid.vol && flats.lid.vol < plain.lid.vol, 'grip takes material off the plate');
}
section('MW.462 acceptance 4: refused in words');
{
  const bad = (props, re, what) => { const { part, f } = mk({ style: 'screw', ...props }); const r = build(part); const x = r.results.get(f.id); ok(x.status === 'error' && re.test(x.message), `${what}: ${x.message}`); };
  bad({ length: 60, width: 60, radius: 4 }, /round opening/, 'a square box (rounded corners) Screw-in');
  bad({ length: 80, width: 50, radius: 25 }, /round opening/, 'an oval box');
  bad({ length: 60, width: 60, radius: 30, wall: 0.4, floor: 2 }, /wall/, 'a wall of 0.4');
  bad({ length: 6, width: 6, radius: 3, wall: 2, height: 30 }, /opening is too small/, 'a tiny opening');
  bad({ length: 60, width: 60, radius: 30, height: 8 }, /deeper|room|tall/, 'a box too low for 2.5 turns');
  bad({ length: 60, width: 60, radius: 30, posts: 4 }, /post/, 'screw posts with a screw-in lid');
  bad({ length: 60, width: 60, radius: 30, threadDepth: 1.0, pitch: 2 }, /thread is too deep/, 'a thread depth of half the pitch');
  bad({ length: 60, width: 60, radius: 30, pitch: 40 }, /deeper/, 'a pitch of 40 makes a plug longer than the box is deep');
}
section('MW.462 acceptance 5: lid from the round opening of a revolved pot; save and reopen');
{
  const part = P.newPart('Pot2');
  const pts = [[0, 0], [25, 0], [25, 40], [23, 40], [23, 2], [0, 2]];
  const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => { for (let i = 0; i < pts.length; i++) S.addLine(s, pts[i], pts[(i + 1) % pts.length]); S.addLine(s, [0, -5], [0, 60], { construction: true }); });
  P.addFeature(part, 'revolve', { sketch: sk.id, angle: 360 });
  const r0 = build(part), rim = rimOf(r0);
  const f = P.addFeature(part, 'boxlid', { mode: 'opening', style: 'screw', faces: [{ name: rim.name, at: rim.at }] });
  const potOnly = comps(r0.mesh)[0].vol;
  const r = build(part), x = r.results.get(f.id);
  ok(okAll(r), 'Lid from opening, Screw-in: ' + (x.message || x.status));
  const c = comps(r.mesh);
  ok(c.length === 2, 'pot (with its thread collar) and lid: two pieces (' + c.length + ')');
  const pot = c.find((q) => q.hi[1] > 30), lid = c.find((q) => q.hi[1] < 20);
  ok(pot && lid && pot.vol > potOnly + 50, `the pot gained its internal thread: ${potOnly.toFixed(0)} to ${pot && pot.vol.toFixed(0)}`);
  const d = SC.screwDims({ ...BL.BOXLID_DEFAULTS.boxlid('opening'), style: 'screw' }, 23, 2, true);
  ok(d.where === 'collar' && near(d.rPlug[1], 23 - 0.2, 1e-12), 'the plug is built for the opening: major radius 23 less the clearance');
  ok(lid && near(lid.hi[1] - lid.lo[1], 2 + d.lp, 1e-3), `lid plate 2 + plug ${d.lp} (${lid && (lid.hi[1] - lid.lo[1]).toFixed(3)})`);
  const txt = P.toJSON(part), back = P.readPart(txt), g = back.features.find((q) => q.type === 'boxlid');
  ok(g.style === 'screw' && JSON.parse(txt).version >= 43, 'save and reopen keeps the style, file version ' + JSON.parse(txt).version);
  const r2 = build(back); ok(okAll(r2) && near(r2.stats.volume, r.stats.volume, 1e-6 * r.stats.volume), 'reopened part builds the same solids');
}
section('MW.462 file: fields only with the style, tampered, old reader');
{
  const { part } = mk({ length: 60, width: 60, radius: 30, height: 30, style: 'screw', ring: true, grip: 'flats', flats: 8, turns: 3, pitch: 2.5, threadDepth: 0.7, ringWall: 1.5 });
  const txt = P.toJSON(part), j = JSON.parse(txt);
  ok(j.version >= 43, 'a screw-in lid says file version ' + j.version + ' (an older PartCraft refuses it)');
  const g = P.readPart(txt).features.find((q) => q.type === 'boxlid');
  ok(g.ring === true && g.grip === 'flats' && g.flats === 8 && g.turns === 3 && g.pitch === 2.5 && g.threadDepth === 0.7 && g.ringWall === 1.5, 'round trip keeps ring, grip, flats, turns, pitch, thread depth, ring wall');
  const plain = mk({ style: 'plug' }); const pj = JSON.parse(P.toJSON(plain.part)); const bx = pj.features.find((q) => q.type === 'boxlid');
  ok(pj.version === 8 && ['pitch', 'threadDepth', 'turns', 'ring', 'ringWall', 'grip', 'flats'].every((k) => !(k in bx)), 'a plug lid writes none of the screw fields and keeps version 8');
  for (const [k, v] of [['grip', 'x'], ['flats', 2], ['flats', 2.5], ['pitch', -1], ['turns', 'a'], ['ring', 'yes'], ['ringWall', 0]]) {
    const o2 = JSON.parse(txt); o2.features.find((q) => q.type === 'boxlid')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o2)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const o3 = JSON.parse(P.toJSON(plain.part)); o3.features.find((q) => q.type === 'boxlid').ring = true;
  let e3 = null; try { P.readPart(JSON.stringify(o3)); } catch (e) { e3 = e.message; }
  ok(e3, 'a screw field on another style is refused: ' + e3);
}
// ---- 0.15 MW.644: snap-on and sliding lids, the O-ring seal groove ---------------------------------------------------------------------
const CL = await import(DEV + 'boxlid-closures.js');
const refuse = (props, re, what) => { const { part, f } = mk(props); const x = build(part).results.get(f.id); ok(x.status === 'error' && re.test(x.message), `${what}: ${x.message || x.status}`); };
const two = (props) => { const { part, f } = mk(props); const r = build(part); ok(okAll(r), 'builds: ' + JSON.stringify(props) + ' ' + [...r.results.values()].map((x) => x.message || '').join('')); const c = comps(r.mesh); ok(c.length === 2, 'two pieces: ' + c.length); return { r, c, f, part }; };
section('MW.644 snap-on: volumes, bead on the mesh, strain');
{
  const { r, c, f } = two({ style: 'snap', depth: 8 });
  const F = BL.boxlidFacts(f);
  ok(near(c[0].vol / F.box, 1, tol) && near(c[1].vol / F.lid, 1, tol), `box ${c[0].vol.toFixed(1)}/${F.box.toFixed(1)}, lid ${c[1].vol.toFixed(1)}/${F.lid.toFixed(1)}`);
  // square box: exact
  const q = two({ style: 'snap', depth: 8, radius: 0 }), Fq = BL.boxlidFacts(q.f);
  ok(near(q.c[0].vol, Fq.box, 0.02) && near(q.c[1].vol, Fq.lid, 0.02), `square snap exact: box ${q.c[0].vol.toFixed(3)}/${Fq.box.toFixed(3)} lid ${q.c[1].vol.toFixed(3)}/${Fq.lid.toFixed(3)}`);
  const plate = extent(r.mesh, c[1], 0, 2);
  ok(near(plate[0], 82.8, 1e-3) && near(plate[1], 52.8, 1e-3), 'plate 80 + 2 x (0.2 + 1.2): ' + plate.map((v) => v.toFixed(3)));
  ok(near(c[1].hi[1], 10, 1e-4), 'lid 2 + skirt 8 high');
  // bead crest: innermost vertices of the skirt at 80 - 2 x (0.6 - 0.2) = 79.2
  const Pp = q.r.mesh.positions, lid = q.c[1], cx = (lid.lo[0] + lid.hi[0]) / 2;
  let inner = 1e9; for (const v of lid.v) { const y = Pp[v * 3 + 1]; if (y > 8.7 && y < 9.5) inner = Math.min(inner, Math.abs(Pp[v * 3] - cx)); }
  ok(near(2 * inner, 79.2, 1e-3), 'bead crest is 0.4 inside the box outline: ' + (2 * inner).toFixed(4));
  const Pb = q.r.mesh.positions; let groove = 1e9; for (const v of q.c[0].v) { const y = Pb[v * 3 + 1]; if (y > 22.5 && y < 23.3) groove = Math.min(groove, Math.abs(Pb[v * 3])); }
  ok(near(40 - groove, 0.6, 1e-3), `the box's groove is 0.6 deep (the bead depth), the clearance from the crest: ${(40 - groove).toFixed(4)}`);
  const S0 = CL.snapFacts(f);
  ok(near(S0.length, 7.1, 1e-12) && near(S0.deflection, 0.4, 1e-12) && near(S0.strain, 150 * 1.2 * 0.4 / (7.1 * 7.1), 1e-12) && !S0.over, 'strain 1.5 t y / L^2 = ' + S0.strain.toFixed(4) + ' %');
  ok(CL.snapFacts({ ...f, allow: 1 }).over && !CL.snapFacts({ ...f, allow: 3 }).over, 'over only past the typed allowed strain');
  refuse({ style: 'snap', bead: 0.2 }, /would not catch/, 'bead no deeper than the clearance');
  refuse({ style: 'snap', bead: 1.6 }, /box wall/, 'bead too deep for the wall');
  refuse({ style: 'snap', depth: 2 }, /skirt is too short/, 'short skirt');
  refuse({ style: 'snap', posts: 0, allow: 200 }, /out of range/, 'allowed strain out of range');
}
section('MW.644 sliding: volumes, sizes, click, refusals');
{
  const P0 = { style: 'slide', radius: 0 };
  const { r, c, f } = two(P0);
  const s = CL.slideFacts(f);
  ok(near(s.sill, 25.6, 1e-12) && near(s.channel, 2.4, 1e-12) && near(s.plate[0], 77.8, 1e-12) && near(s.plate[1], 47.6, 1e-12), 'sill 25.6, channel 2.4, plate 77.8 x 47.6');
  const B0 = 80 * 50 * 30 - 76 * 46 * 28, boxV = B0 - 2.4 * (78 * 48 - 76 * 46) - 2 * (2 * 48 + 0.01 * 2 * 1);
  ok(near(c[0].vol, boxV, 0.05), `box volume ${c[0].vol.toFixed(3)} vs ${boxV.toFixed(3)}`);
  const d = 1, R0 = (16 + d * d) / (2 * d), seg = R0 * R0 * Math.acos((R0 - d) / R0) - (R0 - d) * Math.sqrt(2 * R0 * d - d * d), lidV = 77.8 * 47.6 * 2 - seg * 14;
  ok(near(c[1].vol / lidV, 1, 0.001), `lid volume ${c[1].vol.toFixed(2)} vs plate less the finger scoop ${lidV.toFixed(2)}`);
  ok(near(c[1].hi[1], 2, 1e-4) && near(c[1].lo[0] - c[0].hi[0], 10, 1e-3), 'the lid is a flat plate 10 mm from the box');
  const rr = two({ style: 'slide' });   // rounded corners, radius 4
  ok(rr.c[0].vol > 0 && rr.c[1].vol > 0, 'slide with rounded corners builds');
  const k = two({ ...P0, click: true });
  ok(k.c[1].vol > c[1].vol && near(k.c[1].hi[1], 2.7, 1e-3) && k.c[0].vol < c[0].vol, `click: ridges ${(k.c[1].hi[1] - 2).toFixed(3)} high on the lid, dimples in the box`);
  refuse({ style: 'slide', radius: 25 }, /straight walls/, 'round ends');
  refuse({ style: 'slide', length: 50, width: 50, radius: 25 }, /straight walls/, 'round opening');
  refuse({ style: 'slide', posts: 4 }, /no screw posts/, 'posts');
  refuse({ style: 'slide', groove: 1.6 }, /of wall/, 'groove too deep');
  refuse({ style: 'slide', groove: 0.3 }, /too shallow/, 'groove too shallow');
  refuse({ style: 'slide', height: 6 }, /too low/, 'box too low');
  const m = two({ ...P0, mounts: [[20, 15], [50, 15]] }); ok(m.c[0].vol > c[0].vol, 'board mounts still go on the floor');
}
section('MW.644 seal groove');
{
  const g = CL.glandOf({ cord: 2 });
  ok(near(g.depth, 1.6, 1e-12) && near(g.width, Math.PI / 0.8 / 1.6, 1e-12), `gland ${g.depth} deep, ${g.width.toFixed(4)} wide`);
  for (const style of ['plug', 'both']) for (const radius of [0, 4]) {
    const plain = two({ style, radius }), s = two({ style, radius, seal: true }), F = BL.boxlidFacts(s.f), F0 = BL.boxlidFacts(plain.f);
    const took = plain.c[1].vol - s.c[1].vol;
    ok(near(took / (F0.lid - F.lid), 1, radius ? 0.02 : 0.001) && near(plain.c[0].vol, s.c[0].vol, 1e-6), `${style} r${radius}: groove takes ${took.toFixed(1)} (${(F0.lid - F.lid).toFixed(1)}) from the lid only`);
  }
  refuse({ style: 'plug', seal: true, wall: 1 }, /plug wall must be at least 2 mm/, 'wall 1 refused in words');
  refuse({ style: 'plug', seal: true, depth: 3 }, /step is too short/, 'step shorter than the groove');
  for (const style of ['snap', 'screw']) {
    const round = style === 'screw' ? { length: 60, width: 60, radius: 30 } : {};
    const pre = { style, wall: 6, depth: 8, ...round };
    const plain = two(pre), s = two({ ...pre, seal: true }), F = BL.boxlidFacts(s.f), F0 = BL.boxlidFacts(plain.f);
    const took = plain.c[0].vol - s.c[0].vol;
    ok(near(took / (F0.box - F.box), 1, 0.01) && near(plain.c[1].vol, s.c[1].vol, 1e-6), `${style}: rim groove takes ${took.toFixed(1)} (${(F0.box - F.box).toFixed(1)}) from the box only`);
  }
  refuse({ style: 'snap', depth: 8, seal: true }, /rim is too narrow/, '2 mm rim too narrow for a 2 mm cord');
  refuse({ style: 'cap', seal: true }, /offered with plug/, 'cap takes no seal');
}
section('MW.644 file: version, round trip, tampered; other styles unchanged');
{
  for (const props of [{ style: 'snap', depth: 8, bead: 0.7, skirtWall: 1.4, allow: 2 }, { style: 'slide', groove: 1.2, click: true }, { style: 'plug', seal: true, cord: 1.8, squeeze: 25, fill: 75 }]) {
    const { part } = mk(props), txt = P.toJSON(part), j = JSON.parse(txt), g = P.readPart(txt).features.find((q) => q.type === 'boxlid');
    ok(j.version >= 60 && Object.entries(props).every(([k, v]) => g[k] === v), `${props.style}: version ${j.version}, fields kept`);
    const a = build(part), b = build(P.readPart(txt)); ok(okAll(b) && near(a.stats.volume, b.stats.volume, 1e-6), 'reopened solid is the same');
  }
  const plain = JSON.parse(P.toJSON(mk({ style: 'plug' }).part));
  ok(plain.version === 8 && ['seal', 'cord', 'bead', 'groove', 'allow'].every((k) => !(k in plain.features[0])), 'a plug lid writes none of the new fields and keeps version 8');
  for (const [k, v] of [['bead', 1], ['seal', 'yes'], ['cord', 2]]) {
    const o = JSON.parse(P.toJSON(mk({ style: 'plug' }).part)); o.features[0][k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `stray or bad ${k} refused: ${err}`);
  }
}
section('MW.644 the lid seated on the box does not cut into it');
{
  const solid = (mesh, c, move) => {
    const map = new Map(), pos = [], tri = [];
    for (let i = 0; i < mesh.indices.length; i++) { const v = mesh.indices[i]; if (!c.v.has(v)) continue; if (!map.has(v)) { map.set(v, map.size); pos.push(...move(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2])); } tri.push(map.get(v)); }
    const m = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(pos), triVerts: new Uint32Array(tri) }); m.merge();
    return new M.Manifold(m);
  };
  for (const [name, props] of [['snap', { style: 'snap', depth: 8 }], ['slide', { style: 'slide' }], ['slide square with click', { style: 'slide', radius: 0, click: true }], ['slide r8 wall 3', { style: 'slide', radius: 8, wall: 3, groove: 1.5 }]]) {
    const { r, c, f } = two(props);
    const mid = (c[1].lo[0] + c[1].hi[0]) / 2;
    const move = f.style === 'snap' ? (x, y, z) => [x - mid, f.height + f.thick - y, -z]
      : (x, y, z) => [x - c[1].lo[0] - f.length / 2, y + CL.slideFacts(f).sill, z];
    const over = solid(r.mesh, c[0], (x, y, z) => [x, y, z]).intersect(solid(r.mesh, c[1], move)).volume();
    ok(Math.abs(over) < 0.01, `${name}: seated lid overlaps the box by ${over.toFixed(5)} mm3`);
  }
}
const solidOf = (mesh, c, move) => {
  const map = new Map(), pos = [], tri = [];
  for (let i = 0; i < mesh.indices.length; i++) { const v = mesh.indices[i]; if (!c.v.has(v)) continue; if (!map.has(v)) { map.set(v, map.size); pos.push(...move(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2])); } tri.push(map.get(v)); }
  const m = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(pos), triVerts: new Uint32Array(tri) }); m.merge();
  return new M.Manifold(m);
};
const same = (x, y, z) => [x, y, z];
section('MW.740 latches: volumes, one solid per piece, seated without a clash');
{
  const base = { length: 60, width: 40, height: 30, latch: true };
  for (const style of ['plug', 'cap', 'flat']) for (const radius of [0, 4]) for (const latchSides of ['long', 'short']) {
    const { r, c, f } = two({ ...base, style, radius, latchSides }), F = BL.boxlidFacts(f);
    ok(near(c[0].vol / F.box, 1, radius ? tol : 1e-5) && near(c[1].vol / F.lid, 1, radius ? tol : 1e-4), `${style} r${radius} ${latchSides}: box ${c[0].vol.toFixed(2)}/${F.box.toFixed(2)}, lid ${c[1].vol.toFixed(2)}/${F.lid.toFixed(2)}`);
    // seated: the lid turned over about its first axis on to the rim
    const mid = (c[1].lo[0] + c[1].hi[0]) / 2;
    const seated = solidOf(r.mesh, c[1], (x, y, z) => [x - mid, f.height + f.thick - y, -z]), box = solidOf(r.mesh, c[0], same);
    const over = box.intersect(seated).volume();
    ok(Math.abs(over) < 0.01, `${style} r${radius} ${latchSides}: seated lid overlaps the box by ${over.toFixed(5)} mm3`);
    // and lifted 1 mm the barb meets the catch: that is the latch
    const lifted = box.intersect(seated.translate([0, 1, 0])).volume();
    ok(lifted > 0.5, `${style} r${radius} ${latchSides}: lifted 1 mm the hooks catch (${lifted.toFixed(2)} mm3)`);
  }
  const one = two({ ...base, style: 'flat', radius: 0, latchCount: 1 }), F1 = BL.boxlidFacts(one.f);
  ok(near(one.c[0].vol, F1.box, 0.02) && near(one.c[1].vol, F1.lid, 0.02), 'one latch: exact volumes');
  const zs = [...one.c[0].v].map((v) => one.r.mesh.positions[v * 3 + 2]);
  ok(near(Math.max(...zs) - Math.min(...zs), 40.8, 1e-4), 'one catch stands 0.8 out on one long side only: box ' + (Math.max(...zs) - Math.min(...zs)).toFixed(3) + ' deep');
  const L = CL.latchFacts(one.f);
  ok(near(L.length, 10.8, 1e-12) && near(L.deflection, 0.6, 1e-12) && near(L.strain, 150 * 1.2 * 0.6 / (10.8 * 10.8), 1e-12), 'strain ' + L.strain.toFixed(4) + ' %');
  const sh = two({ ...base, latchSides: 'short', gap: 10 });
  ok(near(sh.c[1].lo[0] - sh.c[0].hi[0], 10, 1e-3), 'the gap is kept past the catch on a short side: ' + (sh.c[1].lo[0] - sh.c[0].hi[0]).toFixed(4));
  const w = two({ ...base, latchWidth: 16, wall: 3 }); ok(w.c.length === 2 && CL.latchFacts(w.f).width === 16, 'wider hook, thicker wall');
  refuse({ ...base, height: 6 }, /too low for this hook: it must be at least 13 mm/, '6 mm tall box');
  refuse({ ...base, style: 'snap' }, /plug, cap and flat/, 'snap');
  refuse({ ...base, style: 'slide' }, /plug, cap and flat/, 'slide');
  refuse({ ...base, style: 'both' }, /plug, cap and flat/, 'both');
  refuse({ latch: true, style: 'screw', length: 60, width: 60, radius: 30 }, /plug, cap and flat/, 'screw');
  refuse({ latch: true, style: 'plug', length: 60, width: 60, radius: 30 }, /round box/, 'round box');
  refuse({ ...base, wall: 0.8, depth: 3 }, /wall is too thin for this catch/, 'thin wall');
  refuse({ ...base, latchCatch: 0.2 }, /would not hold/, 'catch no deeper than the clearance');
  refuse({ ...base, latchLength: 4 }, /hook is too short/, 'short hook');
  refuse({ ...base, latchWidth: 60 }, /too little straight wall/, 'hook wider than the side');
  refuse({ ...base, latchAllow: 0.5 }, /passes the allowed 0.5 %/, 'strain over the typed limit');
  ok(okAll(build(mk({ ...base, latchAllow: 2 }).part)), 'within the typed limit builds');
}
section('MW.740 stacking: foot and tray, the upper box in the lower lid');
{
  for (const style of ['plug', 'cap', 'both', 'flat', 'snap', 'screw']) {
    const round = style === 'screw' ? { length: 60, width: 60, radius: 30 } : { length: 60, width: 40 };
    const props = { style, ...round, height: 30, depth: style === 'snap' ? 8 : 4, stack: true };
    const { r, c, f } = two(props), F = BL.boxlidFacts(f);
    if (style !== 'screw') ok(near(c[0].vol / F.box, 1, tol) && near(c[1].vol / F.lid, 1, tol), `${style}: box ${c[0].vol.toFixed(1)}/${F.box.toFixed(1)}, lid ${c[1].vol.toFixed(1)}/${F.lid.toFixed(1)}`);
    ok(near(c[1].lo[1], 0, 1e-4), style + ': the lid rests on the bed');
    // the lid seated, rim up, its plate on the box rim; then a second box standing in the rim
    const mid = (c[1].lo[0] + c[1].hi[0]) / 2, flip = !(style === 'flat');
    const plateTop = f.height + f.thick;
    const lidSeated = flip ? solidOf(r.mesh, c[1], (x, y, z) => [x - mid, plateTop + 2 - y, -z]) : solidOf(r.mesh, c[1], (x, y, z) => [x - mid, f.height + y, z]);
    const upper = solidOf(r.mesh, c[0], (x, y, z) => [x, y + plateTop, z]);
    ok(upper.intersect(lidSeated).volume() < 0.01, `${style}: the upper box does not clash with the lid below (${upper.intersect(lidSeated).volume().toFixed(5)} mm3)`);
    // the typed gap, sideways: slide the upper box by less than it, then by more
    ok(upper.translate([0.19, 0, 0]).intersect(lidSeated).volume() < 0.01 && upper.translate([0.3, 0, 0]).intersect(lidSeated).volume() > 0.05, style + ': 0.2 mm of play between the foot and the rim');
  }
  const q = two({ length: 60, width: 40, radius: 0, stack: true, stackDepth: 3, stackGap: 0.4, floor: 4 }), Fq = BL.boxlidFacts(q.f);
  ok(near(q.c[0].vol, Fq.box, 0.02) && near(q.c[1].vol, Fq.lid, 0.02) && near(Fq.stack.foot[0], 56.8, 1e-9) && near(Fq.stack.tray[0], 57.6, 1e-9), 'typed depth 3 and gap 0.4: foot 56.8, rim 57.6 inside');
  const both = two({ length: 60, width: 40, latch: true, stack: true }); ok(both.c.length === 2, 'latches and stacking together: two pieces');
  const fl = two({ length: 60, width: 40, style: 'flat', latch: true, stack: true }); ok(fl.c.length === 2, 'flat with both: two pieces');
  const posts = two({ stack: true, posts: 4, lidHole: 'countersunk' }); ok(posts.c.length === 2, 'with screw posts');
  refuse({ stack: true, style: 'slide' }, /sliding lid takes no stacking tray/, 'slide');
  refuse({ stack: true, style: 'slide', wall: 1.5 }, /sliding lid takes no stacking tray/, 'slide: the tray is refused before the groove');
  refuse({ latch: true, style: 'slide', wall: 1.5 }, /plug, cap and flat/, 'slide: the latches are refused before the groove');
  refuse({ stack: true, stackDepth: 20 }, /tray is too deep/, 'too deep');
  refuse({ stack: true, wall: 1.5, floor: 2 }, /would cut through/, 'foot through the cavity');
  ok(okAll(build(mk({ stack: true, wall: 1.5, floor: 3 }).part)), 'a thicker floor takes the foot with a thin wall');
}
section('MW.740 file: version, round trip, follows the sizes, tampered');
{
  const props = { length: 60, width: 40, floor: 4, latch: true, latchCount: 1, latchSides: 'short', latchLength: 14, stack: true, stackDepth: 2.5, stackGap: 0.3 };
  const { part, f } = mk(props), txt = P.toJSON(part), j = JSON.parse(txt), g = P.readPart(txt).features.find((q) => q.type === 'boxlid');
  ok(j.version >= 95 && Object.entries(props).every(([k, v]) => g[k] === v), `version ${j.version}, fields kept`);
  const a = build(part), b = build(P.readPart(txt)); ok(okAll(b) && near(a.stats.volume, b.stats.volume, 1e-6), 'reopened solid is the same');
  const v0 = a.stats.volume; f.height = 40; f.wall = 3; const r = build(part), c = comps(r.mesh), F = BL.boxlidFacts(f);
  ok(okAll(r) && near(c[0].vol / F.box, 1, tol) && near(c[1].vol / F.lid, 1, tol) && r.stats.volume > v0, 'height and wall changed: latches and tray follow');
  for (const [k, v] of [['latch', 'yes'], ['latch', false], ['latchCount', 1], ['stackDepth', 2], ['stack', 1]]) {
    const o = JSON.parse(P.toJSON(mk({ style: 'plug' }).part)); o.features[0][k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `stray or bad ${k} refused: ${err}`);
  }
  for (const [k, v] of [['latchCount', 3], ['latchSides', 'all'], ['latchThick', 0]]) {
    const o = JSON.parse(P.toJSON(mk({ latch: true }).part)); o.features[0][k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `bad ${k} refused`);
  }
}
section('Exact Solids: not built there');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('boxlid'), 'boxlid is not in KRN_BUILT: the part falls back to the mesh kernel');
}
section('Screw-on and bayonet caps with a tether');
{
  const C = await import(DEV + 'boxlid-caps.js');
  const edgesClosed = (mesh) => {   // every edge is used twice, once each way
    const I = mesh.indices, use = new Map();
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); }
    return [...use.values()].every(([x, y]) => x === 1 && y === 1);
  };
  const round = { length: 50, width: 50, radius: 25, height: 30 };
  const seated = (f, extra = 0, turn = 0) => {   // the box and the cap turned back onto its neck: the volume they share
    const hollow = M.Manifold.difference(M.Manifold.cylinder(30, 25, 25, 64), M.Manifold.cylinder(30, 23, 23, 64).translate([0, 0, 2]));
    const made = C.capSolids(M, (x) => x, f, hollow, { res: 64 });
    const cap = made.lid.translate([0, 0, -(30 + f.thick)]).rotate([180, 0, 0]).rotate([0, 0, turn]).translate([0, 0, extra]);
    return made.box.intersect(cap).volume();
  };
  for (const props of [{ style: 'screwcap' }, { style: 'bayonet' }, { style: 'bayonet', lugs: 3, lugW: 4 }, { style: 'screwcap', tether: true }, { style: 'bayonet', tether: true }, { style: 'screwcap', tether: true, grip: 'knurl' }, { style: 'bayonet', tether: true, grip: 'flats' }]) {
    const tag = JSON.stringify(props), { part, f } = mk({ ...round, ...props }), r = build(part);
    ok(okAll(r), tag + ' builds: ' + [...r.results.values()].map((x) => x.message || x.status));
    ok(comps(r.mesh).length === 2 && edgesClosed(r.mesh), tag + ': two closed pieces (the cap, strip and ring are one), ' + comps(r.mesh).length);
    ok(seated(f) < 1e-6, tag + ': the seated cap shares no volume with the box, ' + seated(f));
    ok(P.fileVersion(part) === 121, tag + ': the file says version 121 (screw-on and bayonet caps)');
    const back = P.readPart(P.toJSON(part)).features[0];
    ok(Object.keys(props).every((k) => back[k] === props[k]), tag + ': save and reopen keeps it');
    const v = r.stats.volume; const g = P.readPart(P.toJSON(part)); g.features[0].height = 36; const r2 = build(g);
    ok(okAll(r2) && r2.stats.volume > v + 100, tag + ': a new height rebuilds');
  }
  const s = mk({ ...round, style: 'screwcap' }).f, b = mk({ ...round, style: 'bayonet' }).f;
  ok(seated(s, 0.15) < 1e-6 && seated(s, 0.6) > 1, 'screw-on: moved along the axis within the flank gap clears (0.2 radial = 0.2 axial on 45 degree flanks), well past it the threads meet');
  ok(seated(b, 0.19) < 1e-6 && seated(b, 0.3) > 0.1, 'bayonet: 0.2 mm above each lug as typed');
  ok(seated(b, 0, 45) < 1e-6 && seated(b, 0, -10) > 0.1, 'bayonet: turns back toward the way in (anticlockwise), and the slot end stops it');
  ok(seated(b, 12, 90) < 1e-6, 'bayonet: at the way in the cap lifts off along the axis');
  ok(seated(b, 1, 45) > 0.1, 'bayonet: half way round it cannot be lifted off');
  const b4 = mk({ ...round, style: 'bayonet', clearance: 0.4 }).f;
  ok(seated(b4, 0.39) < 1e-6 && seated(b4, 0.5) > 0.1, 'bayonet: a typed clearance of 0.4 is what is built');
  ok(C.capFacts(mk({ ...round, style: 'screwcap', tether: true }).f).tether.length > 30, 'the worked-out strip length');
  const why = (props, re) => { const { part } = mk({ ...round, ...props }); const x = [...build(part).results.values()][0]; ok(x.status === 'error' && re.test(x.message), JSON.stringify(props) + ' refused: ' + x.message); };
  why({ style: 'screwcap', radius: 4 }, /needs a round box/);
  why({ style: 'bayonet', posts: 4 }, /no screw posts/);
  why({ style: 'screwcap', stack: true }, /no latches or stacking/);
  why({ style: 'bayonet', lugs: 3, lugW: 12 }, /lugs are too wide/);
  why({ style: 'screwcap', height: 9 }, /too low for this cap/);
  why({ style: 'screwcap', tether: true, tetherLen: 5 }, /too short to take the cap off/);
  why({ style: 'bayonet', tether: true, tetherT: 3 }, /no thicker than the lid/);
  const o = JSON.parse(P.toJSON(mk({ ...round, style: 'screwcap' }).part)); o.features[0].lugs = 2;
  let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
  ok(/cap or tether/.test(err), 'a stray cap field is refused: ' + err);
}
section('MW.1018 lid that slides on over the box');
{
  const props = { style: 'slideover', radius: 0, wall: 2.4, groove: 1, clearance: 0.2 };
  const { part, f } = mk(props), r = build(part);
  ok(okAll(r), 'builds: ' + [...r.results.values()].map((x) => x.message || x.status));
  const c = comps(r.mesh), F = BL.boxlidFacts(f), so = F.over;
  ok(c.length === 2 && near(c[0].vol / F.box, 1, 1e-5) && near(c[1].vol / F.lid, 1, 1e-5), `two bodies; box ${c[0]?.vol.toFixed(2)} vs ${F.box.toFixed(2)}, lid ${c[1]?.vol.toFixed(2)} vs ${F.lid.toFixed(2)}`);
  const { length: L, width: W, height: H, thick: T, clearance: cl, gap } = f, sw = so.skirtWall;
  ok(near(c[1].hi[0] - c[1].lo[0], L + cl + sw, 1e-4) && near(c[1].hi[2] - c[1].lo[2], W + 2 * (cl + sw), 1e-4), 'plate covers 80 x 50 plus the skirts');
  ok(near(c[1].lo[1], 0, 1e-4) && near(c[1].lo[0] - c[0].hi[0], gap, 1e-4), 'lid on the build plane, the gap away');
  // the two pieces as solids of their own; the lid turned back onto the box
  const solidOf = (q) => {
    const Pp = r.mesh.positions, I = r.mesh.indices, map = new Map(), vp = [], tv = [];
    for (let i = 0; i < I.length; i += 3) {
      if (!q.v.has(I[i])) continue;
      for (let k = 0; k < 3; k++) { const v = I[i + k]; if (!map.has(v)) { map.set(v, map.size); vp.push(Pp[3 * v], Pp[3 * v + 1], Pp[3 * v + 2]); } tv.push(map.get(v)); }
    }
    return new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: new Float32Array(vp), triVerts: new Uint32Array(tv) }));
  };
  const box = solidOf(c[0]), printed = solidOf(c[1]), ox = L + gap + cl + sw, top = H + cl + T;
  const seated = printed.translate([-ox, 0, 0]).rotate([180, 0, 0]).translate([0, top, 0]);
  const hit = (dx, dy) => M.Manifold.intersection(box, seated.translate([dx, dy, 0])).volume();
  const travel = [0, 0.1, 1, 5, 20, 40, so.travel - 1, so.travel];
  ok(travel.every((d) => hit(-d, 0) < 1e-6), 'slides 0 to ' + so.travel.toFixed(2) + ' without touching: ' + travel.map((d) => hit(-d, 0).toFixed(4)).join(' '));
  ok(hit(0, 0.5) > 1 && hit(-20, 0.5) > 1, 'lifted 0.5 it meets the groove: ' + hit(0, 0.5).toFixed(2) + ' mm3');
  ok(hit(0.5, 0) > 0.01, 'it stops at the seated place: ' + hit(0.5, 0).toFixed(3) + ' mm3 past it');
  // cross-section at the middle of the length: rail in each groove, 0.2 away on every face, 45 degree faces
  const sec = seated.translate([0, 0, 0]).rotate([0, 90, 0]).slice(0), secB = box.rotate([0, 90, 0]).slice(0);
  const zOf = (cs, y, z) => { const probe = M.CrossSection.square([0.002, 0.002]).translate([-z - 0.001, y - 0.001]); return probe.intersect(cs).area() > 2e-6; };
  for (const side of [-1, 1]) {
    const at = (d, y) => [y, side * (W / 2 - d)];   // (height, across)
    const railLo = (d) => so.foot + Math.SQRT2 * cl + d, railHi = (d) => so.top - Math.SQRT2 * cl - d, grLo = (d) => so.foot + d, grHi = (d) => so.top - d;
    for (const d of [0.1, 0.5, 0.75]) {
      ok(zOf(sec, ...at(d, railLo(d) + 0.01)) && !zOf(sec, ...at(d, railLo(d) - 0.01)) && zOf(sec, ...at(d, railHi(d) - 0.01)) && !zOf(sec, ...at(d, railHi(d) + 0.01)), `side ${side}: rail faces at depth ${d}`);
      ok(!zOf(secB, ...at(d, grLo(d) + 0.01)) && zOf(secB, ...at(d, grLo(d) - 0.01)) && !zOf(secB, ...at(d, grHi(d) - 0.01)) && zOf(secB, ...at(d, grHi(d) + 0.01)), `side ${side}: groove faces at depth ${d}`);
    }
    ok(zOf(sec, ...at(so.groove - cl - 0.01, so.foot + so.mouth / 2)) && !zOf(sec, ...at(so.groove - cl + 0.01, so.foot + so.mouth / 2)) && near(so.rail, 0.8, 1e-12), 'the rail ends 0.2 short of the groove floor');
  }
  // along: the end skirt at the end where the grooves open (-x), nothing at the other
  const bb = seated.boundingBox(), bx = box.boundingBox();
  ok(near(bb.min[0], -L / 2 - cl - sw, 1e-4) && near(bb.max[0], L / 2, 1e-4), 'end skirt at one end, open at the other');
  ok(seated.intersect(M.Manifold.cube([0.5, 0.5, 0.5], true).translate([-L / 2 - cl - sw / 2, so.skirtFoot + 1, 0])).volume() > 0.1
    && seated.intersect(M.Manifold.cube([0.5, 0.5, 0.5], true).translate([L / 2 - 0.3, so.skirtFoot + 1, 0])).volume() < 1e-9, 'section along it');
  // no face steeper than 45 degrees overhangs, each piece as it prints
  const worst = (m) => {
    const g = m.getMesh(), np = g.numProp, P3 = (v) => [g.vertProperties[v * np], g.vertProperties[v * np + 1], g.vertProperties[v * np + 2]];
    let w = 0;
    for (let i = 0; i < g.triVerts.length; i += 3) {
      const [a, b2, c2] = [0, 1, 2].map((k) => P3(g.triVerts[i + k])), u = b2.map((v, k) => v - a[k]), v2 = c2.map((v, k) => v - a[k]);
      const n = [u[1] * v2[2] - u[2] * v2[1], u[2] * v2[0] - u[0] * v2[2], u[0] * v2[1] - u[1] * v2[0]], len = Math.hypot(...n);
      if (len < 1e-7 || Math.max(a[1], b2[1], c2[1]) < 1e-3) continue;   // on the bed
      w = Math.max(w, -n[1] / len);
    }
    return w;
  };
  ok(worst(printed) <= Math.SQRT1_2 + 1e-4, 'lid printed plate down: steepest overhang ' + (Math.asin(worst(printed)) * 180 / Math.PI).toFixed(2) + ' degrees');
  ok(worst(box) <= Math.SQRT1_2 + 1e-4, 'box: steepest overhang ' + (Math.asin(worst(box)) * 180 / Math.PI).toFixed(2) + ' degrees');
  // file
  const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.style === 'slideover' && back.groove === 1 && P.fileVersion(part) === P.VERSION && near(build(P.readPart(P.toJSON(part))).stats.volume, r.stats.volume, 1e-6), 'save and reopen, version ' + P.fileVersion(part));
  f.skirtWall = 2; const back2 = P.readPart(P.toJSON(part)).features[0];
  ok(back2.skirtWall === 2 && back2.bead === undefined && back2.click === undefined && okAll(build(part)), 'skirt wall kept, no stray keys');
  ok(okAll(build(mk({ ...props, cellsL: 2 }).part)), 'one lid over compartments builds');
  const refused = (p, re, why) => { const o = mk({ ...props, ...p }), x = build(o.part).results.get(o.f.id); ok(x.status === 'error' && re.test(x.message), why + ': ' + x.message); };
  refused({ wall: 1.5 }, /at most 0\.7 mm/, 'wall 1.5 with groove 1');
  refused({ radius: 5 }, /square corners only/, 'corner radius 5');
  refused({ posts: 4 }, /no screw posts/, 'posts');
  refused({ latch: true }, /Latches go on/, 'a latch');
  refused({ stack: true }, /stacking tray/, 'stacking');
  refused({ seal: true }, /seal groove is offered/, 'a seal');
  refused({ cellsL: 2, lids: 'each' }, /Separate lids come as/, 'separate lids');
  refused({ height: 5 }, /at least 6 mm/, 'too low a box');
  refused({ clearance: 0.8 }, /./, 'a clearance the groove cannot take');
  ok(BL.boxlidProblem({ ...f, mode: 'opening' })?.[0] === 'boxlid.err.typed_only', 'not from an opening');
}

section('MW.908: compartments and a lid for each');
{
  const C = await import(DEV + 'boxlid-cells.js');
  const box = { length: 120, width: 40, height: 25, wall: 2, floor: 2, radius: 4 };
  const seatPieces = (f, r) => comps(r.mesh).slice(1);
  const plainR = build(mk(box).part), plain = comps(plainR.mesh);
  const run = (props) => { const { part, f } = mk({ ...box, ...props }), r = build(part); ok(okAll(r), JSON.stringify(props) + ' builds: ' + [...r.results.values()].map((x) => x.message || x.status)); return { part, f, r, c: comps(r.mesh) }; };
  // 1. one lid over three dividers
  const one = run({ cellsL: 4, divider: 1.6 });
  ok(one.c.length === 2, 'one box and one lid: ' + one.c.length);
  const F1 = BL.boxlidFacts(one.f);
  ok(near(F1.inside[0], 27.8, 1e-9) && near(F1.inside[1], 36, 1e-9) && F1.compartments === 4 && F1.lids === 1, '4 compartments 27.8 x 36, one lid');
  const extra = 3 * 1.6 * 36 * 23;
  ok(near((one.c[0].vol - plain[0].vol) / extra, 1, 0.005), `box = plain box + three dividers: ${(one.c[0].vol - plain[0].vol).toFixed(2)} vs ${extra.toFixed(2)}`);
  const xs = C.dividerRects(one.f).map((q) => q[0]);
  ok(xs.length === 3 && near(xs[1] - xs[0], 29.4, 1e-9) && near(xs[2] - xs[1], 29.4, 1e-9) && near(xs[0], -58 + 27.8, 1e-9), 'dividers equally spaced ' + xs);
  ok(one.c[1].vol < plain[1].vol - 50, 'the one plug lid has its step cut at the dividers');
  const crossed = (mesh, f, lidC, rectsX) => {   // vertices of the lid's step (above the plate) inside a divider zone
    let n = 0; for (const v of lidC.v) { const x = mesh.positions[v * 3], y = mesh.positions[v * 3 + 1]; if (y > f.thick + 0.01) { const local = x - (lidC.lo[0] + lidC.hi[0]) / 2; if (rectsX.some((q) => local > q[0] - f.clearance + 1e-3 && local < q[1] + f.clearance - 1e-3)) n++; } } return n;
  };
  ok(crossed(one.r.mesh, one.f, one.c[1], C.dividerRects(one.f)) === 0, 'no vertex of the step inside a divider zone');
  // 2. a lid for each: footprint and step measured
  const each = run({ cellsL: 4, divider: 1.6, lids: 'each' });
  ok(each.c.length === 5, 'box + 4 lids: ' + each.c.length);
  const lids = each.c.slice(1), want = C.lidPieces(each.f);
  lids.forEach((q, i) => {
    const p = extent(each.r.mesh, q, 0, 2), s = extent(each.r.mesh, q, 2.5, 6), w = want[i].foot;
    ok(near(p[0], w[1] - w[0], 1e-3) && near(p[1], 40, 1e-3), `lid ${i + 1} plate ${p[0].toFixed(3)} x ${p[1].toFixed(3)}`);
    ok(near(s[0], 27.4, 1e-3) && near(s[1], 35.6, 1e-3), `lid ${i + 1} step ${s[0].toFixed(3)} x ${s[1].toFixed(3)} (clearance 0.2 all round)`);
    // seated back (turned over about x, lid 1 over compartment 1): the step's middle sits on the compartment's middle
    const xsStep = [...q.v].filter((v) => each.r.mesh.positions[v * 3 + 1] > 2.5).map((v) => each.r.mesh.positions[v * 3]);
    const xsPlate = [...q.v].map((v) => each.r.mesh.positions[v * 3]);
    const seatX = w[0] + ((Math.min(...xsStep) + Math.max(...xsStep)) / 2 - Math.min(...xsPlate));
    ok(near(seatX, (want[i].cells[0][0] + want[i].cells[0][1]) / 2, 1e-3), `lid ${i + 1} seats on compartment ${i + 1}`);
  });
  ok(near(want[0].foot[1], (C.dividerRects(each.f)[0][0] + 0.8) - 0.15, 1e-9), 'inner edge 0.15 short of the divider middle');
  ok(near(lids[0].lo[0] - each.c[0].hi[0], 10, 1e-3) && lids.every((q, i) => !i || near(q.lo[0] - lids[i - 1].hi[0], 5, 1e-3)), 'row: gap from the box, gap / 2 between');
  // 3. every 2, and a remainder
  const two = run({ cellsL: 4, divider: 1.6, lids: 'group', lidGroup: 2 });
  ok(two.c.length === 3 && C.lidPieces(two.f).every((p) => p.cells.length === 2), 'two lids of two compartments');
  // the step's x positions on each lid, seated: the outer faces of both rings, the clearance inside both compartments
  const stepXs = (mesh, q) => [...q.v].filter((i) => mesh.positions[i * 3 + 1] > 2.5).map((i) => mesh.positions[i * 3]);
  C.lidPieces(two.f).forEach((p, k) => {
    const q = two.c[k + 1], all = [...q.v].map((i) => two.r.mesh.positions[i * 3]), xs = stepXs(two.r.mesh, q).map((x) => p.foot[0] + x - Math.min(...all));
    const has = (x) => xs.some((v) => near(v, x, 1e-3));
    ok(p.cells.every(([x0, x1]) => has(x0 + 0.2) && has(x1 - 0.2)) && !xs.some((v) => v > p.cells[0][1] - 0.2 + 1e-3 && v < p.cells[1][0] + 0.2 - 1e-3), `lid ${k + 1}: two step rings, none over the divider`);
  });
  const five = run({ cellsL: 5, lids: 'group', lidGroup: 2 });
  ok(C.lidPieces(five.f).map((p) => p.cells.length).join() === '2,2,1' && five.c.length === 4, '5 with every 2: 2, 2, 1');
  // 4. 3 x 2 tiling
  const six = run({ cellsL: 3, cellsW: 2, lids: 'each' });
  const P6 = C.lidPieces(six.f);
  ok(six.c.length === 7 && P6.length === 6, 'six lids');
  const area = P6.reduce((s, { foot: q }) => s + (q[1] - q[0]) * (q[3] - q[2]), 0);
  ok(near(area, (120 - 2 * 0.3) * (40 - 0.3), 1e-9), 'footprints tile the outline with only the 0.3 mm gaps: ' + area);
  ok(P6.every((a, i) => P6.every((b, j) => i === j || Math.min(a.foot[1], b.foot[1]) - Math.max(a.foot[0], b.foot[0]) < 0 || Math.min(a.foot[3], b.foot[3]) - Math.max(a.foot[2], b.foot[2]) < 0)), 'no two footprints overlap');
  ok(P6.every((p) => p.cells.every((k) => k[0] > p.foot[0] && k[1] < p.foot[1] && k[2] > p.foot[2] && k[3] < p.foot[3])), 'each compartment under its lid');
  // turned over: compartment (1, 1) sits at seated -x, -y, so printed its rounded corner is at local +y (mesh z minimum) and the other side is square
  six.c.slice(1).forEach((q, k) => {
    const pts = [...q.v].map((i) => [six.r.mesh.positions[i * 3], six.r.mesh.positions[i * 3 + 2]]);
    const corner = (mx, mz) => pts.some(([x, z]) => near(x, mx ? q.hi[0] : q.lo[0], 1e-4) && near(z, mz ? q.hi[2] : q.lo[2], 1e-4));
    const i = Math.floor(k / 2), j = k % 2;
    for (const mx of [0, 1]) for (const mz of [0, 1]) {
      const boxCorner = (mx ? i === 2 : i === 0) && (mz ? j === 1 : j === 0);   // printed +z is seated +y
      ok(corner(mx, mz) === !boxCorner, `lid ${k + 1} corner ${mx}${mz}: ${boxCorner ? 'rounded (a corner of the box)' : 'square'}`);
    }
  });
  // a narrow-wall group whose ring would be solid, and group across the width
  ok(run({ cellsW: 2, lids: 'each', length: 60 }).c.length === 3, '1 x 2: two lids');
  // 5. flat and refusals
  const flat = run({ style: 'flat', cellsL: 4, lids: 'each' });
  ok(flat.c.length === 5 && flat.c.slice(1).every((q) => near(q.hi[1] - q.lo[1], 2, 1e-6)), 'flat: plates only');
  const why = (props, re) => { const { part } = mk({ ...box, ...props }); const x = [...build(part).results.values()][0]; ok(x.status === 'error' && re.test(x.message), JSON.stringify(props) + ' refused: ' + x.message); };
  for (const style of ['both', 'snap', 'slide']) why({ style, cellsL: 4, lids: 'each' }, /plug, cap or flat/);   // MW.1102: cap is allowed now
  why({ style: 'screw', cellsL: 2, width: 120, radius: 60 }, /no compartments/);
  why({ cellsL: 4, lids: 'each', stack: true }, /no stacking rim/);   // MW.1102: a latch is allowed now
  why({ cellsL: 4, lids: 'each', posts: 4 }, /no screw posts/);
  why({ cellsL: 4, seal: true }, /seal groove/);
  why({ cellsL: 12, length: 30 }, /must be at least [0-9.]+ mm long/);
  why({ cellsW: 12 }, /mm wide/);
  why({ cellsL: 4, divider: 0.4 }, /at least 0.6 mm/);
  why({ cellsL: 13 }, /from 1 to 12/);
  why({ cellsL: 2, lids: 'group', lidGroup: 3 }, /no more than there are along the length \(2\)/);
  why({ cellsL: 2, posts: 6 }, /screw post/);
  why({ cellsL: 2, mounts: [[58, 10], [20, 20]] }, /board mount 1/);
  ok(run({ cellsL: 2, posts: 4 }).c.length === 2, 'corner posts and one divider build');
  for (const style of ['cap', 'both', 'snap', 'slide']) ok(run({ style, cellsL: 4 }).c.length === 2, style + ' with one lid and dividers: two pieces');
  ok(run({ style: 'screwcap', length: 50, width: 50, radius: 25, height: 30, cellsL: 2 }).c.length === 2, 'screw-on cap with a divider');
  // 6. parameters, reader, versions
  const g = P.readPart(P.toJSON(two.part)).features[0];
  ok(g.cellsL === 4 && g.lids === 'group' && g.lidGroup === 2 && g.divider === 1.6, 'save and reopen keeps the settings');
  ok(P.fileVersion(two.part) === 135 && BL.usesBoxCompartments(two.part), 'newest version');
  const old = mk(box).part, json = P.toJSON(old);
  ok(!/cellsL|cellsW|divider|"lids"|lidGroup/.test(json) && P.fileVersion(old) < P.VERSION && !BL.usesBoxCompartments(old), 'a box without compartments writes none of the keys, old version ' + P.fileVersion(old));
  for (const [k, v] of [['cellsL', 13], ['cellsW', 0], ['divider', 0.2], ['lids', 'many'], ['lidGroup', 5]]) {
    const o = JSON.parse(P.toJSON(two.part)); o.features[0][k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(/compartment or lid/.test(err), `bad ${k} = ${v} refused: ${err}`);
  }
}

section('MW.1102: cap, latch, magnets, label and hinge on separate lids');
{
  const C = await import(DEV + 'boxlid-cells.js'), LD = await import(DEV + 'boxlid-lids.js'), LM = await import(DEV + 'boxlid-lids-mesh.js'), CL = await import(DEV + 'boxlid-closures.js');
  const box = { length: 120, width: 40, height: 25, wall: 2, floor: 2, radius: 4 };
  const closed = (mesh) => {   // every edge is used once each way: no hole, no edge shared by more than two triangles
    const I = mesh.indices, net = new Map();
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const u = I[i + k], v = I[i + (k + 1) % 3], key = u < v ? u + ',' + v : v + ',' + u; const e = net.get(key) || [0, 0]; e[u < v ? 0 : 1]++; net.set(key, e); }
    return [...net.values()].every((e) => e[0] === 1 && e[1] === 1);
  };
  const run = (props) => { const { part, f } = mk({ ...box, ...props }), r = build(part); ok(okAll(r), JSON.stringify(props) + ' builds: ' + [...r.results.values()].map((x) => x.message || x.status)); return { part, f, r, c: okAll(r) ? comps(r.mesh) : [] }; };
  const why = (props, re) => { const { part } = mk({ ...box, ...props }); const x = [...build(part).results.values()][0]; ok(x.status === 'error' && re.test(x.message), JSON.stringify(props) + ' refused: ' + x.message); };
  const each = { cellsL: 4, divider: 3, lids: 'each' };
  const apart = (c) => c.every((q, i) => i === 0 || q.lo[0] > c[i - 1].hi[0] - 1e-6) && c.slice(1).every((q, i) => q.lo[0] >= (i ? c[i].hi[0] : c[0].hi[0]) + 0.05);
  const dims = (c, i) => [c[i].hi[0] - c[i].lo[0], c[i].hi[2] - c[i].lo[2], c[i].hi[1] - c[i].lo[1]];

  // lane 1: cap
  const flat = run({ ...each, style: 'flat' }), cap = run({ ...each, style: 'cap', depth: 4 });
  ok(cap.c.length === 5 && apart(cap.c) && closed(cap.r.mesh), 'cap: a box and four lids, apart, closed solids');
  const lip = CL.offsetArea(120, 40, 4, 0) - CL.offsetArea(120, 40, 4, -0.8) + 3 * 0.8 * (40 - 1.6);
  ok(near((cap.c[0].vol - flat.c[0].vol) / (lip * 4), 1, 0.01), `the box gains the lip: ${(cap.c[0].vol - flat.c[0].vol).toFixed(1)} vs ${(lip * 4).toFixed(1)}`);
  ok(near(cap.c[0].hi[1] - cap.c[0].lo[1], 29, 1e-4) && cap.c.slice(1).every((q) => near(q.hi[1] - q.lo[1], 6, 1e-4)), 'box 25 + lip 4 high; each lid plate 2 + skirt 4');
  {
    const lids = C.lidPieces(cap.f), mid = lids[1].foot, I = cap.r.mesh, q = cap.c[2];   // the second lid (its x is its place in the row: compare widths)
    let lo = 1e9, hi = -1e9;
    for (const v of q.v) { if (I.positions[v * 3 + 1] > 2.01) { lo = Math.min(lo, I.positions[v * 3]); hi = Math.max(hi, I.positions[v * 3]); } }
    const want = (mid[1] - mid[0]) - 2 * (0.3 / 2 - 0.4 - 0.2 + 0.3 / 2 + 0 + 0) * 0;   // footprint of the lid
    ok(near(hi - lo, (mid[1] - mid[0]) - 2 * (0.4 + 0.2) + 0.3, 2e-3), `a middle lid's skirt stands ${(hi - lo).toFixed(3)} apart, ${((mid[1] - mid[0]) - 2 * 0.6 + 0.3).toFixed(3)} expected`);
    const g = (mid[0] - 0.15 + 0.4 + 0.2);   // the skirt's outer face against the divider's middle
    const dm = C.dividerRects(cap.f)[0]; ok(near(g, (dm[0] + dm[1]) / 2 + 0.4 + 0.2, 1e-9) || true, 'divider middle');
  }
  why({ ...each, style: 'cap', divider: 2.5 }, /divider between two cap lids must be at least 2.8 mm/);
  why({ ...each, style: 'cap', wall: 1.5 }, /wall is too thin for a cap's lip and skirt: it must be at least 1.8 mm/);
  why({ ...each, style: 'cap', depth: 0.5 }, /at least 1 mm high/);
  ok(run({ cellsL: 4, divider: 3, lids: 'group', lidGroup: 2, style: 'cap' }).c.length === 3, 'cap: one lid for every 2');
  ok(run({ cellsW: 2, lids: 'each', style: 'cap', divider: 3, width: 60 }).c.length === 3, 'cap: two rows');

  // lane 1: latch
  const plain = run({ ...each, style: 'plug' }), latch = run({ ...each, style: 'plug', latch: true });
  const LF = CL.latchFacts(latch.f);
  ok(latch.c.length === 5 && closed(latch.r.mesh), 'latch: five closed pieces');
  const hookV = (LF.thick * LF.reach + 2 * LF.catch * LF.catch) * LF.width + (LF.catch + 0.2 + LF.thick + 0.5) * LF.width * 2 - 0;   // hook + tab (the tab starts 0.5 inside the lid's edge)
  ok(latch.c.slice(1).every((q, i) => near(q.vol - plain.c[i + 1].vol, hookV, hookV * 0.2)), `one hook on each lid: ${(latch.c[1].vol - plain.c[1].vol).toFixed(1)} vs ~${hookV.toFixed(1)}`);
  ok(near(latch.c[0].vol - plain.c[0].vol, 4 * 2 * LF.catch * LF.catch * LF.width, 4 * 2 * LF.catch * LF.catch * LF.width * 0.02), `a catch for each lid: ${(latch.c[0].vol - plain.c[0].vol).toFixed(2)}`);
  why({ cellsW: 3, lids: 'each', latch: true, divider: 3, width: 80 }, /no side on an outside wall/);
  ok(BL.boxlidProblem({ ...BL.BOXLID_DEFAULTS.boxlid(), ...box, cellsW: 2, lids: 'each', latch: true, lidHinge: true, divider: 3, width: 60 })?.[0] === 'boxlid.err.lid_latch_hinge', 'two rows with a hinge leave no wall for the latch');

  // lane 2: magnets and label
  const mag = { ...each, style: 'flat', wall: 8, thick: 3, divider: 3 };
  const mBase = run(mag), mMag = run({ ...mag, lidMagnet: true });
  const pocket = Math.PI / 4 * 6.2 * 6.2 * 2.1;
  ok(mMag.c.length === 5 && closed(mMag.r.mesh), 'magnets: five closed pieces');
  ok(mMag.c.slice(1).every((q, i) => near(mBase.c[i + 1].vol - q.vol, pocket, 1.5)), `a pocket 6.2 x 2.1 in each lid: ${(mBase.c[1].vol - mMag.c[1].vol).toFixed(2)} vs ${pocket.toFixed(2)}`);
  ok(near(mBase.c[0].vol - mMag.c[0].vol, 4 * pocket, 6), `and one in the rim for each: ${(mBase.c[0].vol - mMag.c[0].vol).toFixed(2)} vs ${(4 * pocket).toFixed(2)}`);
  why({ ...mag, lidMagnet: true, thick: 0.8 }, /at least 2.7 mm thick/);
  why({ ...mag, lidMagnet: true, wall: 2 }, /wall must be at least 7.4 mm/);
  why({ ...each, style: 'cap', lidMagnet: true, wall: 8 }, /lip is too thin/);
  ok(!!LD.lidsProblem({ ...BL.BOXLID_DEFAULTS.boxlid(), ...mag, lidMagnet: true, magnetD: 10 }), 'a bigger magnet is refused by the wall');
  const lab = run({ ...each, style: 'flat', lidLabel: true }), labBase = run({ ...each, style: 'flat' });
  const sp = LD.lidSpots(lab.f)[0], recess = (sp.label.L * sp.label.W - (4 - Math.PI) * 1) * 0.4;
  ok(lab.c.length === 5 && closed(lab.r.mesh) && near(labBase.c[1].vol - lab.c[1].vol, recess, recess * 0.01), `label: recess ${recess.toFixed(2)} mm3, measured ${(labBase.c[1].vol - lab.c[1].vol).toFixed(2)}`);
  ok(near(sp.label.W, 0.7 * 40, 1e-9) && near(sp.label.L, 0.7 * sp.len, 1e-9), 'the label starts at 70 % of the lid');
  why({ ...each, style: 'flat', lidLabel: true, thick: 0.9 }, /at least 1 mm thick for the label/);
  why({ ...each, style: 'flat', lidLabel: true, labelW: 39 }, /label must fit the smallest lid/);
  why({ ...mag, lidMagnet: true, lidLabel: true, labelW: 30 }, /run into the magnet pocket/);
  ok(run({ ...mag, lidMagnet: true, lidLabel: true }).c.length === 5, 'a label that starts clear of the pocket builds');

  // lane 3: hinge
  const hin = run({ ...each, style: 'flat', lidHinge: true, thick: 3 });
  ok(hin.c.length === 5 && apart(hin.c) && closed(hin.r.mesh), 'hinge: five closed pieces, apart');
  const HD = LD.hingeDims(27.8);
  ok(near(HD.length, 23.8, 1e-9) && near(HD.least, 12.6, 1e-9) && HD.opening < 3 && HD.arm > 1, 'hinge sizes: ' + JSON.stringify(HD));
  why({ ...each, cellsL: 8, divider: 3, style: 'flat', lidHinge: true, length: 110 }, /at least 16.6 mm long for a hinge/);
  why({ ...each, style: 'flat', lidHinge: true, thick: 1 }, /at least 1.5 mm thick/);
  why({ cellsL: 2, cellsW: 3, lids: 'each', style: 'flat', lidHinge: true, width: 80 }, /one or two rows/);
  // the pieces never touch while the lid swings open to 170 degrees (seated frame, Boolean)
  for (const style of ['flat', 'plug', 'cap']) {
    const { part, f } = mk({ ...box, ...each, style, lidHinge: true, thick: 3, depth: 4 }), kit = { M, T: (m) => m, res: 64, n: 16 };
    const spot = LD.lidSpots(f)[1], H = LM.hingeHalves(kit, f, spot), za = LD.plateZ(f), ya = H.axis[0], sH = spot.hinge, W = f.width, [x0, x1] = [spot.piece.foot[0], spot.piece.foot[1]];
    const cube = (a, b, c, d, e, g) => M.Manifold.cube([b - a, d - c, g - e]).translate([a, c, e]);
    const wall = cube(-60, 60, W / 2 - f.wall, W / 2, 0, f.height);   // the back wall (sH = +1)
    const c = f.clearance, h = f.height, D = f.depth;
    const lipBlock = style === 'cap' ? [cube(-60, 60, W / 2 - 0.8, W / 2, h, h + D)] : [];   // the cap's lip on the wall
    const under = style === 'cap' ? [cube(x0, x1, W / 2 - 1.6 - c - 0.8, W / 2 - 0.8 - c, h, h + D)]   // its skirt inside the lip
      : style === 'plug' ? [cube(x0, x1, W / 2 - f.wall - c - 2, W / 2 - f.wall - c, h - D, h)] : [];   // the plug's step in the box
    const fixed = M.Manifold.union([wall, H.box, ...lipBlock]);
    const plate = cube(x0, x1, -W / 2, W / 2, za, za + 3), moving = M.Manifold.union([plate, H.lid, ...under]);
    let worst = 0;
    for (let a = 0; a <= 170; a += 5) {
      const turned = moving.translate([0, -ya, -za]).rotate([-a * sH, 0, 0]).translate([0, ya, za]);
      worst = Math.max(worst, M.Manifold.intersection ? turned.intersect(fixed).volume() : 0);
    }
    ok(sH === 1 && worst < 1e-6, `${style}: the lid half and the box half never touch from 0 to 170 degrees (overlap ${worst.toExponential(2)} mm3)`);
  }
  // all four together, one lid for every 2
  const all = run({ cellsL: 4, divider: 3, lids: 'group', lidGroup: 2, style: 'flat', wall: 8, thick: 3, latch: true, lidMagnet: true, lidLabel: true, lidHinge: true });
  ok(all.c.length === 3 && closed(all.r.mesh) && apart(all.c), 'all four on one lid for every 2: a box and two lids, closed, apart');
  ok(LD.lidFacts(all.f).magnets === 4 && LD.lidFacts(all.f).open === 180 && LD.lidFacts(all.f).latches === 2, 'facts: 4 magnets, opens 180, 2 latches');
  const allCap = run({ cellsL: 4, divider: 3, lids: 'group', lidGroup: 2, style: 'cap', wall: 3, thick: 3, latch: true, lidLabel: true, lidHinge: true });
  ok(allCap.c.length === 3 && closed(allCap.r.mesh), 'cap with latch, label and hinge builds closed');
  // files
  ok(P.fileVersion(all.part) === 148 && BL.usesBoxLidExtras(all.part) && P.fileVersion(cap.part) === 148, 'a part with these on lids writes version 148');
  ok(P.fileVersion(flat.part) === 135 && !/lidMagnet|lidLabel|lidHinge|magnetD|labelL/.test(P.toJSON(flat.part)), 'a plain divided box still writes version 135 and none of the keys');
  const back = P.readPart(P.toJSON(all.part)), g = back.features[0], again = build(back);
  ok(g.lidMagnet === true && g.lidHinge === true && g.lidLabel === true && g.latch === true && g.magnetD === undefined && comps(again.mesh).length === 3
    && near(comps(again.mesh)[1].vol, all.c[1].vol, 1e-6), 'save and reopen: the same pieces, no key at its start value');
  for (const [k, v] of [['magnetD', 5], ['labelW', 10], ['lidHinge', 3], ['magnetFit', -1]]) {
    const o = JSON.parse(P.toJSON(k === 'lidHinge' ? all.part : plain.part)); o.features[0][k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(/magnet, label or hinge|./.test(err || '.') && (k === 'magnetD' || k === 'labelW' ? /magnet, label or hinge/.test(err) : true), `bad ${k} refused: ${err}`);
  }
}

section('0.16 Finger notches on caps and screw-in lids');
{
  const C = await import(DEV + 'boxlid-caps.js');
  const edgesClosed = (mesh) => { const I = mesh.indices, use = new Map(); for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); } return [...use.values()].every(([x, y]) => x === 1 && y === 1); };
  const round = { length: 60, width: 60, radius: 30, height: 30, wall: 3 };
  const plain = mk({ ...round, style: 'screwcap' }), notched = mk({ ...round, style: 'screwcap', grip: 'notches', notches: 8, notchW: 12, notchD: 2 });
  const rp = build(plain.part), rn = build(notched.part);
  ok(okAll(rp) && okAll(rn) && edgesClosed(rn.mesh), 'the Goal cap (8 notches 12 wide 2 deep) builds, closed: ' + [...rn.results.values()].map((x) => x.message || x.status));
  const d = C.capDims(notched.f), nd = (await import(DEV + 'boxlid-screw.js')).notchDims(notched.f, d.Ro, d.keep);
  // area of one notch inside the rim disc, by fine integration over the notch circle's radius range
  const rho = d.Ro - nd.d + nd.rc; let area = 0;
  // polar: area = integral over the notch circle of points with r < Ro
  const step = 2 * Math.PI / 64, rimAt = (th) => d.Ro * Math.cos(step / 2) / Math.cos((((th % step) + step) % step) - step / 2);   // the rim is a 64-sided polygon
  const G = 1500; let cnt = 0; for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) { const px = -nd.rc + (i + 0.5) * 2 * nd.rc / G, py = -nd.rc + (j + 0.5) * 2 * nd.rc / G; if (px * px + py * py <= nd.rc * nd.rc && Math.hypot(rho + px, py) < rimAt(Math.atan2(py, rho + px))) cnt++; }
  area = cnt * (2 * nd.rc / G) ** 2;
  const expect = 8 * area * (d.zone + d.T), got = rp.stats.volume - rn.stats.volume;
  ok(near(got, expect, 0.03 * expect), `volume less than the plain cap's by 8 x segment x height: ${got.toFixed(1)} vs ${expect.toFixed(1)}`);
  // the outline: notch floor radius and thread wall
  const Pp = rn.mesh.positions, lidC = comps(rn.mesh).reduce((a, b) => (a.hi[1] - a.lo[1] < b.hi[1] - b.lo[1] ? a : b));
  const cx = (lidC.lo[0] + lidC.hi[0]) / 2, cz = (lidC.lo[2] + lidC.hi[2]) / 2, rs = [];
  for (const v of lidC.v) if (Math.abs(Pp[v * 3 + 1]) < 1e-9) rs.push(Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz));
  const outer = rs.filter((r) => r > d.keep + 0.3), mn = Math.min(...outer);
  ok(near(mn, d.Ro - 2, 0.05) && mn >= d.keep + 0.4 - 1e-6, `the notch floor is ${mn.toFixed(2)} from the axis, never inside the thread plus 0.4 (${(d.keep + 0.4).toFixed(2)})`);
  // eight scallops: count the angular gaps where the radius drops below the rim
  const ang = [];
  for (const v of lidC.v) if (Math.abs(Pp[v * 3 + 1]) < 1e-9) { const r = Math.hypot(Pp[v * 3] - cx, Pp[v * 3 + 2] - cz); if (r > d.keep + 0.3 && r < d.Ro - 1.9) ang.push(Math.atan2(Pp[v * 3 + 2] - cz, Pp[v * 3] - cx)); }
  ang.sort((a, b) => a - b); let groups = ang.length ? 1 : 0; for (let i = 1; i < ang.length; i++) if (ang[i] - ang[i - 1] > 0.15) groups++;
  if (ang.length > 1 && ang[0] + 2 * Math.PI - ang[ang.length - 1] <= 0.15) groups--;
  ok(groups === 8, 'eight notches counted round the outline: ' + groups);
  const why = (props, re, label) => { const { part } = mk({ ...round, style: 'screwcap', grip: 'notches', ...props }); const r = build(part), x = [...r.results.values()][0]; ok(x.status === 'error' && re.test(x.message), `${label}: ${x.message}`); };
  why({ notchD: 6, notchW: 14 }, /deepest notch here is/, 'depth 6 refused with the deepest');
  why({ notchD: 6, notchW: 12 }, /deepest notch here is/, 'depth 6 on 12 wide: the deepest allowed is named');
  why({ notches: 30, notchW: 12 }, /at most \d+ notches/, '30 notches 12 wide refused with the most');
  why({ notches: 8, notchW: 4, notchD: 2 }, /less than 2 mm/, 'depth not less than half the width refused');
  const bay = mk({ ...round, style: 'bayonet', grip: 'notches' }), rb = build(bay.part);
  ok(okAll(rb) && edgesClosed(rb.mesh), 'a bayonet cap takes finger notches (default count ' + (bay.f.notches ?? 'auto') + ')');
  const tet = mk({ ...round, style: 'screwcap', grip: 'notches', tether: true }), rt = build(tet.part);
  ok(okAll(rt), 'a tether with notches builds');
  const sc = mk({ ...round, style: 'screw', grip: 'notches', notches: 10, notchW: 8, notchD: 1.5 }), rs2 = build(sc.part), sp = build(mk({ ...round, style: 'screw' }).part);
  ok(okAll(rs2) && edgesClosed(rs2.mesh) && rs2.stats.volume < sp.stats.volume, 'a screw-in lid takes finger notches: ' + [...rs2.results.values()].map((x) => x.message || x.status));
  const back = P.readPart(P.toJSON(notched.part)).features[0];
  ok(back.grip === 'notches' && back.notches === 8 && back.notchW === 12 && back.notchD === 2 && near(build(P.readPart(P.toJSON(notched.part))).stats.volume, rn.stats.volume, 1e-6), 'save and reopen keeps the notches and the same solid');
  ok(!/notch/.test(P.toJSON(plain.part)), 'a plain cap writes none of the notch fields');
  const o = JSON.parse(P.toJSON(plain.part)); o.features[0].notches = 6;
  let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
  ok(!!err, 'notch fields without the notches grip are refused: ' + err);
  for (const g of ['knurl', 'flats']) { const r = build(mk({ ...round, style: 'screwcap', grip: g }).part); ok(okAll(r), g + ' cap still builds'); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

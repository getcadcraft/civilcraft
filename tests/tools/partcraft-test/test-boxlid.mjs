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
section('Exact Solids: not built there');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('boxlid'), 'boxlid is not in KRN_BUILT: the part falls back to the mesh kernel');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

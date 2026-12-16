#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fillet-keep-edge.mjs — 0.15 MW.895: Fillet with Keep the far edge, on the mesh kernel (manifold in Node).
 * A block 20 wide, 10 high and 40 long with a 3 mm step along one long side (the step's top is 7 mm high, its wall 3 mm).
 * A 10 mm round on the step's top edge: refused (names 3 mm, offers the switch); with the switch on it ends on the wall's far edge.
 *   node tools/partcraft-test/test-fillet-keep-edge.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18 = await import(DEV + 'i18n.js');
I18.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), K = await import(DEV + 'kernel.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
/** profile points (x, y) counter-clockwise, extruded 40 along z */
const solid = (pts, extra) => {
  const part = P.newPart('Step');
  const sk = S.newSketch();
  pts.forEach((p, i) => S.addLine(sk, p, pts[(i + 1) % pts.length]));
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
  extra?.(part);
  return part;
};
const step = [[0, 0], [20, 0], [20, 7], [14, 7], [14, 10], [0, 10]];   // top y = 10 for x <= 14, the wall at x = 14 from y 7 to 10
const lineAt = (r0, x, y) => r0.edges.find((e) => e.type === 'line' && near(e.a[0], x, 1e-6) && near(e.a[1], y, 1e-6) && near(e.b[0], x, 1e-6) && near(e.b[1], y, 1e-6));
const run = (part, E, over) => { const f = P.addFeature(part, 'fillet', { edges: [B.edgeRef(E)], r: 10, ...over }); const res = K.regenerate(part, M, { checkpoints: false }); return { f, res, st: res.results.get(f.id) }; };
const base = K.regenerate(solid(step), M, { checkpoints: false });
const v0 = base.stats.volume;
ok(near(v0, (20 * 10 - 6 * 3) * 40, 1e-6), `block with step: volume ${v0}`);
const E = lineAt(base, 14, 10);
ok(!!E, 'the step top edge is found');

// hand numbers: centre C = (14 - sqrt(2 r h - h^2), 10 - r), h = 3; section = quad (C, T, E, E2) less the sector from T to E2
const hand = (r, h, theta) => {
  const dx = Math.sqrt(2 * r * h - h * h), quad = 0.5 * Math.abs(0 * r + dx * r - (dx * (r - h)) + 0) ;   // placeholder, replaced below
  void quad; void theta;
  const C = [0, 0], T = [0, r], Ee = [dx, r], E2 = [dx, r - h];
  const poly = [C, T, Ee, E2]; let a2 = 0; for (let i = 0; i < 4; i++) { const p = poly[i], q = poly[(i + 1) % 4]; a2 += p[0] * q[1] - q[0] * p[1]; }
  const ang = Math.PI / 2 - Math.atan2(E2[1], E2[0]);
  return Math.abs(a2) / 2 - 0.5 * r * r * ang;
};
{ const p = solid(step); const { st } = run(p, E);
  ok(st.status === 'error' && /only 3 mm wide/.test(st.message) && /Keep the far edge/.test(st.message), `10 mm refused, 3 named, switch offered: "${st.message}"`); }
{ const p = solid(step); const { res, st } = run(p, E, { keep: true });
  const want = hand(10, 3) * 40;
  ok(st.status === 'ok', `Keep on: built (${st.status} ${st.message || ''})`);
  const removed = v0 - res.stats.volume;
  ok(res.stats.bodies === 1 && res.stats.genus === 0, `one closed solid (bodies ${res.stats.bodies}, genus ${res.stats.genus})`);
  ok(Math.abs(removed - want) / want < 0.012, `volume removed ${removed.toFixed(3)} vs section ${want.toFixed(3)} x 40 by hand`);
  const names = (res.faces || []).map((f) => f.name);
  console.log('     faces: ' + names.join(', '));
  const f = p.features.find((x) => x.type === 'fillet');
  ok(st.status === 'ok', `feature ${f.id} has keep ${f.keep}`); }
{ const p = solid(step); const a = run(p, E, { r: 2, keep: true }).res;
  const q = solid(step); const b = run(q, E, { r: 2 }).res;
  ok(near(a.stats.volume, b.stats.volume, 1e-9), `radius 2 with the switch on equals the ordinary round (${a.stats.volume.toFixed(4)})`); }
{ const p = solid(step); const { st } = run(p, E, { r: 2.5, keep: true });
  ok(st.status === 'ok', 'radius 2.5 (fits the 3 mm face) builds with the switch on'); }
{ // both faces narrow: no offer of the switch
  const thin = solid([[0, 0], [20, 0], [20, 7], [14, 7], [14, 10], [12, 10], [12, 0]].slice(0, 0).concat([[0, 0], [20, 0], [20, 7], [14, 7], [14, 10], [12, 10], [12, 7], [0, 7]]));
  const r0 = K.regenerate(thin, M, { checkpoints: false }); const e1 = lineAt(r0, 14, 10);
  const { st } = run(thin, e1, { r: 10 });
  ok(st.status === 'error' && !/Keep the far edge/.test(st.message), `both faces narrow: refused, no offer: "${st.message}"`);
  const t2 = solid([[0, 0], [20, 0], [20, 7], [14, 7], [14, 10], [12, 10], [12, 7], [0, 7]]); const r2 = K.regenerate(t2, M, { checkpoints: false });
  const o = run(t2, lineAt(r2, 14, 10), { r: 10, keep: true });
  ok(o.st.status === 'error', `both faces narrow with the switch on: refused: "${o.st.message}"`); }
{ // a face beyond the far edge in the way: a slot across the tool's reach
  const p = solid(step, (part) => {
    const sk = S.newSketch(); S.addRect(sk, [11, 8], [12.5, 9.5]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 80, op: 'cut', end: 'mid' });
  });
  const r1 = K.regenerate(p, M, { checkpoints: false }); const e2 = lineAt(r1, 14, 10);
  console.log('     slotted volume', r1.stats.volume, v0);
  const { st } = run(p, e2, { keep: true });
  ok(st.status === 'error' && /cut into/.test(st.message), `a notch inside the round's reach: refused "${st.message}"`); }
{ // an inside corner with a narrow face: the material is added the same way
  const wide = [[0, 0], [40, 0], [40, 7], [14, 7], [14, 10], [0, 10]];
  const p = solid(wide); const r0 = K.regenerate(p, M, { checkpoints: false }); const w0 = r0.stats.volume;
  const ein = lineAt(r0, 14, 7);
  const off = run(solid(wide), ein, {});
  ok(off.st.status === 'error' && /Keep the far edge/.test(off.st.message), `inside edge, switch off: refused with the offer: "${off.st.message}"`);
  const { res, st } = run(p, ein, { keep: true });
  const want = hand(10, 3) * 40;
  ok(st.status === 'ok' && res.stats.bodies === 1 && res.stats.genus === 0, `inside edge, switch on: one closed solid (${st.status} ${st.message || ''})`);
  ok(Math.abs((res.stats.volume - w0) - want) / want < 0.012, `material added ${(res.stats.volume - w0).toFixed(3)} vs ${want.toFixed(3)} by hand`); }
console.log(bad ? `\n${bad} failed` : '\nall passed');
process.exit(bad ? 1 : 0);

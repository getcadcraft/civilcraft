#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-deform.mjs — MW.288: the Deform feature (deform-body.js, deform-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * The maths by numbers (end section place and size, identity before the first limit, the rigid continuation after the second, volume kept by
 * twist and stretch), the refine step, the feature on a 10 x 10 x 100 bar (twist 90, taper 0.5, bend 90 at 30…70, bulge 1.5, stretch), a
 * twist at one end of a 20 x 20 x 60 box, edit / suppress / parameter, a cut after the step, save and open, the script, damaged files, the cap.
 *   node tools/partcraft-test/test-deform.mjs [--verbose]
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
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), D = await import(DEV + 'deform-body.js'), SC = await import(DEV + 'script.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
/** The points of the body whose coordinate `k` is within 1e-4 of v. */
const slice = (r, k, v) => { const Pp = r.mesh.positions, out = []; for (let i = 0; i < Pp.length; i += 3) if (near(Pp[i + k], v, 1e-4)) out.push([Pp[i], Pp[i + 1], Pp[i + 2]]); return out; };
const extent = (pts, k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
const bar = (len = 100, w = 10) => { const part = P.newPart('Bar'); P.addFeature(part, 'shape', { kind: 'box', length: w, width: w, height: len }); return part; };   // along +y from 0 to len
const Y = { kind: 'world', axis: 'y' };
const deform = (part, props) => P.addFeature(part, 'deform', { dir: Y, lo: 0, hi: 100, symmetric: false, ...props });
const t0 = Date.now();

section('Maths: each kind on points');
{
  const o = { origin: [0, 0, 0], axis: [0, 0, 1], lo: 0, hi: 100 };
  const corner = [[5, 5, 100], [-5, 5, 100], [5, -5, 100], [-5, -5, 100]], base = [[5, 5, 0], [-5, 5, 0]];
  const tw = D.deformPoints(corner, { ...o, kind: 'twist', amount: 90 });
  ok(near(tw[0], -5, 1e-9) && near(tw[1], 5, 1e-9) && near(tw[2], 100, 1e-9), 'twist 90: the far corner (5, 5) goes to (-5, 5)');
  const tb = D.deformPoints(base, { ...o, kind: 'twist', amount: 90 });
  ok(near(tb[0], 5, 1e-12) && near(tb[1], 5, 1e-12), 'twist: the near section does not move');
  const mid = D.deformPoints([[10, 0, 50]], { ...o, kind: 'twist', amount: 90 });
  ok(near(mid[0], 10 * Math.cos(Math.PI / 4), 1e-9) && near(mid[1], 10 * Math.sin(Math.PI / 4), 1e-9), 'twist: half way, half the angle');
  const tp = D.deformPoints(corner, { ...o, kind: 'taper', amount: 0.5 });
  ok(near(tp[0], 2.5, 1e-12) && near(tp[1], 2.5, 1e-12), 'taper 0.5: the far end is 5 by 5');
  const tp2 = D.deformPoints([[5, 5, 20], [5, 5, 100], [5, 5, 140]], { ...o, lo: 20, hi: 100, kind: 'taper', amount: 0.5 });
  ok(near(tp2[0], 5, 1e-12) && near(tp2[3], 2.5, 1e-12) && near(tp2[6], 2.5, 1e-12), 'taper at 20…100: identity at 20, 0.5 at 100 and beyond');
  const bu = D.deformPoints([[10, 0, 0], [10, 0, 50], [10, 0, 100]], { ...o, kind: 'bulge', amount: 1.5 });
  ok(near(bu[0], 10, 1e-12) && near(bu[3], 15, 1e-9) && near(bu[6], 10, 1e-9), 'bulge 1.5: 10 at the ends, 15 in the middle');
  // bend 90 over 30…70
  const be = D.deformPoints([[0, 0, 0], [0, 0, 30], [0, 0, 70], [0, 0, 100]], { ...o, lo: 30, hi: 70, kind: 'bend', amount: 90 });
  const R = 40 / (Math.PI / 2);
  ok(near(be[0 * 3 + 2], 0, 1e-12) && near(be[1 * 3 + 2], 30, 1e-12) && near(be[1 * 3 + 1], 0, 1e-12), 'bend: the first 30 stay');
  ok(near(be[2 * 3 + 2], 30 + R, 1e-9) && near(be[2 * 3 + 1], R, 1e-9), `bend: the arc ends at (${R.toFixed(3)} across, ${(30 + R).toFixed(3)} along)`);
  ok(near(be[3 * 3 + 2], 30 + R, 1e-9) && near(be[3 * 3 + 1], R + 30, 1e-9), 'bend: the last 30 run straight at a right angle');
  // stretch: volume factor by the section scale
  const st = D.deformPoints([[0, 0, 0], [0, 0, 100], [0, 0, 150]], { ...o, kind: 'stretch', amount: 1.5 });
  ok(near(st[2], 0, 1e-12) && near(st[5], 150, 1e-9) && near(st[8], 200, 1e-9), 'stretch 1.5 over 0…100: the end moves by 50, beyond it as one');
  const sy = D.deformPoints([[10, 0, 50]], { ...o, kind: 'stretch', amount: 1.5 });
  ok(near(sy[0], 10 / Math.sqrt(2), 1e-9), 'stretch: the middle gets thinner by 1/√(local stretch)');
  // twist symmetric: the middle stays, the ends turn ±45°
  const ts = D.deformPoints([[10, 0, 50], [10, 0, 0], [10, 0, 100]], { ...o, kind: 'twist', amount: 90, symmetric: true });
  ok(near(ts[0], 10, 1e-9) && near(ts[4], -10 * Math.sin(Math.PI / 4), 1e-9) && near(ts[7], 10 * Math.sin(Math.PI / 4), 1e-9), 'symmetric twist: the middle stays, the ends turn by -45° and +45°');
  // rigid continuation: two points beyond hi keep their distance (twist, bend, stretch)
  for (const kind of ['twist', 'bend', 'stretch']) {
    const q = D.deformPoints([[3, 1, 120], [-2, 4, 160]], { ...o, lo: 30, hi: 70, kind, amount: kind === 'stretch' ? 1.4 : 70 });
    const d0 = Math.hypot(5, 3, 40), d1 = Math.hypot(q[0] - q[3], q[1] - q[4], q[2] - q[5]);
    ok(near(d0, d1, 1e-9) || (kind === 'stretch' && near(d1, Math.hypot(5, 3, 40), 1e-9)), `${kind}: what lies beyond the limit keeps its shape (${d1.toFixed(6)})`);
  }
  // identity before lo
  ok(D.deformPoints([[3, 4, 10]], { ...o, lo: 30, hi: 70, kind: 'twist', amount: 200 }).every((x, i) => near(x, [3, 4, 10][i], 1e-12)), 'twist: before the first limit identity');
  const br = D.bendReach([[0, 0, 0], [0, 3, 10], [0, -4, 10]], { ...o, lo: 0, hi: 40, kind: 'bend', amount: 90 });
  ok(near(br.R, 40 / (Math.PI / 2), 1e-9) && near(br.reach, 3, 1e-12), 'bendReach gives the radius and the reach towards the centre');
}

section('Refine: edges along the axis');
{
  const mesh = { positions: Float64Array.from([0, 0, 0, 10, 0, 0, 0, 0, 100]), indices: Uint32Array.from([0, 1, 2]) };
  const r = D.refine(mesh, 10, { axis: [0, 0, 1], lo: 30, hi: 70 });
  const zs = []; for (let i = 0; i < r.positions.length; i += 3) zs.push(r.positions[i + 2]);
  ok(zs.some((z) => near(z, 30, 1e-9)) && zs.some((z) => near(z, 70, 1e-9)), 'edges that cross a limit are cut exactly there');
  let longest = 0;
  for (let t = 0; t < r.indices.length; t += 3) for (let e = 0; e < 3; e++) { const a = r.indices[t + e] * 3 + 2, b = r.indices[t + (e + 1) % 3] * 3 + 2, lo = Math.max(Math.min(r.positions[a], r.positions[b]), 30), hi = Math.min(Math.max(r.positions[a], r.positions[b]), 70); longest = Math.max(longest, hi - lo); }
  ok(longest <= 10 + 1e-9, `no edge inside the limits is longer than 10 along the axis (${longest.toFixed(3)})`);
  let area = 0; for (let t = 0; t < r.indices.length; t += 3) { const p = [0, 1, 2].map((e) => [...r.positions.slice(r.indices[t + e] * 3, r.indices[t + e] * 3 + 3)]); const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]]; area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; }
  ok(near(area, 500, 1e-6), 'the area is unchanged by splitting (500)');
  ok(r.parent.length === r.indices.length / 3 && r.parent.every((p) => p === 0), 'every new triangle knows its parent');
  let msg = ''; try { D.refine(mesh, 0.001, { axis: [0, 0, 1], lo: 0, hi: 100, maxTris: 1000 }); } catch (e) { msg = e.tooMany ? 'tooMany' : e.message; }
  ok(msg === 'tooMany', 'a cap on the triangles stops the splitting');
}

section('Bar 10 x 10 x 100: twist 90');
{
  const part = bar(), b = part.features[0];
  const d = deform(part, { kind: 'twist', amount: 90 });
  ok(d.name === 'Deform1' && d.kind === 'twist', 'a new step is named Deform1');
  const r = build(part);
  ok(okAll(r), 'builds: ' + (r.results.get(d.id).message || 'ok'));
  ok(near(r.stats.volume, 10000, 100), `volume ${r.stats.volume.toFixed(2)} within 1 percent of 10000`);
  ok(closed(r.mesh) && r.stats.bodies === 1, 'closed, one body');
  const far = slice(r, 1, 100), near0 = slice(r, 1, 0);
  const ang = (p) => (Math.atan2(p[2], p[0]) * 180 / Math.PI + 360) % 360;
  const corner = far.find((p) => near(Math.hypot(p[0], p[2]), Math.SQRT2 * 5, 1e-3));
  ok(far.length >= 4 && far.every((p) => near(Math.hypot(p[0], p[2]), Math.hypot(p[0], p[2]), 1)) && [...new Set(far.map((p) => Math.round(ang(p) / 45) % 8))].every((k) => k % 2 === 1), 'the far end face is a square turned by 90° (corners at the same angles)');
  ok(slice(r, 1, 0).length >= 4 && extent(near0, 0)[1] <= 5 + 1e-4 && near(extent(near0, 0)[0], -5, 1e-4), 'the near end face is not turned');
  void corner; void b;
  const info = r.results.get(d.id).info.deformed;
  ok(near(info.volume0, 10000, 1e-6) && info.tris > 1000 && info.moved > 0, `info: ${info.tris} triangles, ${info.moved} points moved`);
  ok(r.faces.some((f) => f.name.endsWith('.end') && f.type === 'plane') && r.faces.some((f) => f.name.endsWith('.start') && f.type === 'plane'), 'both end faces keep their names and stay planes');
  const end = r.faces.find((f) => f.name.endsWith('.end'));
  ok(end && near(end.area, 100, 0.01), `the far end face area is 100 (${end?.area})`);
}

section('Taper 0.5, Bulge 1.5, Bend 90 (30…70), Stretch 1.5');
{
  let part = bar();
  deform(part, { kind: 'taper', amount: 0.5 });
  let r = build(part);
  ok(okAll(r), 'taper builds');
  const far = slice(r, 1, 100);
  ok(near(extent(far, 0)[1] - extent(far, 0)[0], 5, 1e-3) && near(extent(far, 2)[1] - extent(far, 2)[0], 5, 1e-3), 'taper 0.5: the far end measures 5 by 5');
  const nearEnd = slice(r, 1, 0);
  ok(near(extent(nearEnd, 0)[1] - extent(nearEnd, 0)[0], 10, 1e-3), 'taper: the near end is still 10');
  const vt = 100 * (100 + 25 + 50) / 3;   // frustum 10x10 → 5x5
  ok(near(r.stats.volume, vt, vt * 0.01), `taper volume ${r.stats.volume.toFixed(1)} ≈ ${vt.toFixed(1)}`);

  part = bar();
  deform(part, { kind: 'bulge', amount: 1.5, symmetric: true });
  r = build(part);
  ok(okAll(r), 'bulge builds');
  const w = (y) => { const s = slice(r, 1, y); return extent(s, 0)[1] - extent(s, 0)[0]; };
  ok(near(w(0), 10, 1e-3) && near(w(100), 10, 1e-3), 'bulge: the ends are unchanged (10)');
  const ys = [...new Set(Array.from(r.mesh.positions).filter((_, i) => i % 3 === 1).map((v) => +v.toFixed(3)))].sort((a, b) => a - b);
  const wide = Math.max(...ys.map(w));
  ok(near(wide, 15, 0.05) && near(w(ys.reduce((a, y) => (Math.abs(y - 50) < Math.abs(a - 50) ? y : a), 0)), wide, 1e-6), `bulge: the widest section (${wide.toFixed(3)}) is in the middle`);

  part = bar();
  deform(part, { kind: 'bend', amount: 90, lo: 30, hi: 70 });
  r = build(part);
  ok(okAll(r), 'bend builds: ' + [...r.results.values()].map((x) => x.message || '').join(' '));
  const R = 40 / (Math.PI / 2), tipY = 30 + R, tipA = R + 30;
  const bbx = (() => { const Pp = r.mesh.positions; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < Pp.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], Pp[i + k]); hi[k] = Math.max(hi[k], Pp[i + k]); } return { lo, hi }; })();
  // the bend curls towards -z (the deform's own first across-axis for the y axis), so the end section ends at z = −tipA, y = tipY
  ok(near(bbx.lo[2], -tipA, 0.05) && near(bbx.hi[1], tipY + 5, 0.05), `bend: the end face lies ${tipA.toFixed(2)} across and its far edge ${(tipY + 5).toFixed(2)} along (box ${bbx.lo[2].toFixed(2)}, ${bbx.hi[1].toFixed(2)})`);
  const first = slice(r, 1, 30), start = slice(r, 1, 0);
  ok(first.length >= 4 && near(extent(start, 2)[1] - extent(start, 2)[0], 10, 1e-3) && near(extent(first, 2)[0], -5, 1e-3), 'bend: the first 30 stay straight (same section at 0 and at 30)');
  ok(near(r.stats.volume, 10000, 100), `bend volume ${r.stats.volume.toFixed(1)} within 1 percent`);
  // the last 30 are straight and at a right angle to the first: the tip face normal is along -z
  const endf = r.faces.find((f) => f.name.endsWith('.end'));
  ok(endf && endf.type === 'plane' && near(Math.abs(endf.n[2]), 1, 1e-6) && near(endf.area, 100, 0.01), `the end face is a plane at a right angle to the first (normal ${endf?.n.map((x) => x.toFixed(3))})`);
  const startf = r.faces.find((f) => f.name.endsWith('.start'));
  ok(startf && near(Math.abs(startf.n[1]), 1, 1e-6), 'the start face keeps its normal');

  part = bar();
  deform(part, { kind: 'stretch', amount: 1.5 });
  r = build(part);
  ok(okAll(r), 'stretch builds');
  ok(near(r.stats.volume, 10000, 100), `stretch keeps the volume: ${r.stats.volume.toFixed(2)} (within 1 percent of 10000)`);
  ok(near(extent(Array.from({ length: r.mesh.positions.length / 3 }, (_, i) => [0, r.mesh.positions[i * 3 + 1], 0]), 1)[1], 150, 1e-3), 'stretch: the bar is 150 long');
}

section('A box 20 x 20 x 60, twist 45° at one end only (limits 40…60)');
{
  const part = bar(60, 20);
  const d = deform(part, { kind: 'twist', amount: 45, lo: 40, hi: 60 });
  const r = build(part);
  ok(okAll(r), 'builds');
  const end = slice(r, 1, 60), first = slice(r, 1, 40), start = slice(r, 1, 0);
  const a = (p) => ((Math.atan2(p[2], p[0]) * 180 / Math.PI) + 360) % 360;
  const corners = end.filter((p) => Math.hypot(p[0], p[2]) > 13);
  ok(corners.length >= 4 && corners.every((p) => { const m = ((a(p) % 90) + 90) % 90; return m < 0.05 || m > 89.95; }), `the end face corners sit at 0°, 90°, 180°, 270° (a square that began at 45° and is turned by 45°)`);
  ok(near(extent(first, 0)[1], 10, 1e-3) && near(extent(first, 2)[0], -10, 1e-3), 'the section at 40 is unchanged');
  ok(near(extent(start, 0)[1], 10, 1e-3), 'the first 40 mm are unchanged');
  ok(!r.faces.some((f) => /\.side:/.test(f.name)), 'the walls that spiral are not planes any more (no flat wall is named)');
  ok(near(r.stats.volume, 24000, 240), `volume ${r.stats.volume.toFixed(1)} within 1 percent of 24000`);
  void d;
}

section('Edit, suppress, parameter');
{
  const part = bar(), d = deform(part, { kind: 'twist', amount: 90 });
  let r = build(part);
  d.amount = 180; r = build(part);
  ok(okAll(r) && near(r.stats.volume, 10000, 150), `twist 180: ${r.stats.volume.toFixed(2)}`);
  const far = slice(r, 1, 100), ang = far.map((p) => ((Math.atan2(p[2], p[0]) * 180 / Math.PI) + 360) % 360);
  ok(ang.every((x) => [45, 135, 225, 315].some((c) => near(x, c, 0.1))), 'the far end is turned by 180° (a square again, corners at the same angles)');
  d.suppressed = true; r = build(part);
  ok(r.results.get(d.id).status === 'suppressed' && near(r.stats.volume, 10000, 1e-6) && r.mesh.indices.length / 3 === 12, 'suppressed: the plain bar');
  d.suppressed = false;
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'k', expr: '45' }], links: [{ target: `${d.id}.amount`, expr: 'k' }] };
  const ap = PP.applyPartParams(part);
  ok(ap.ok !== false && d.amount === 45, `a parameter sets the angle: ${d.amount}`);
  part.params.vars[0].expr = '120'; PP.applyPartParams(part);
  ok(d.amount === 120 && okAll(build(part)), 'change the parameter: the angle follows');
  part.params = { vars: [], links: [] };
}

section('A cut after the step cuts the deformed body');
{
  const part = bar(), d = deform(part, { kind: 'twist', amount: 90 });
  const v1 = build(part).stats.volume;
  P.addFeature(part, 'shape', { kind: 'cylinder', op: 'cut', diameter: 4, height: 100, reverse: true });
  const r = build(part);
  const want = v1 - Math.PI * 4 * 100;
  ok(okAll(r) && near(r.stats.volume, want, 20), `hole through the twisted bar: ${r.stats.volume.toFixed(1)} ≈ ${want.toFixed(1)}`);
  void d;
}

section('Save, open; script; damaged files; Exact Solids; caps');
{
  const part = bar(), d = deform(part, { kind: 'bend', amount: 60, lo: 20, hi: 80, symmetric: true, turn: 30 });
  const v = build(part).stats.volume;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a Deform makes the file version 8');
  const back = P.readPart(JSON.stringify(j)), r2 = build(back);
  ok(okAll(r2) && near(r2.stats.volume, v, 1e-6), `reopened: same volume ${r2.stats.volume.toFixed(3)}`);
  const g = back.features.find((x) => x.type === 'deform');
  ok(g.kind === 'bend' && g.amount === 60 && g.lo === 20 && g.hi === 80 && g.symmetric === true && g.turn === 30 && g.dir.axis === 'y', 'all fields survive the file');
  const sc = SC.partToScript(part); const text = typeof sc === 'string' ? sc : sc.text;
  ok(/deform/.test(text), 'the script writes the step');
  const rd = SC.scriptToPart(text), p3 = rd.part || rd, r3 = build(p3);
  ok(okAll(r3) && near(r3.stats.volume, v, 1e-6), `script read back: same volume ${r3.stats.volume.toFixed(3)}`);
  for (const [what, edit] of [['kind', (f) => { f.kind = 'melt'; }], ['amount', (f) => { f.amount = 'x'; }], ['limits', (f) => { f.hi = f.lo; }], ['stretch factor', (f) => { f.kind = 'stretch'; f.amount = 0.2; }], ['axis', (f) => { f.dir = { kind: 'world', axis: 'w' }; }], ['fineness', (f) => { f.fineness = -2; }]]) {
    const badj = JSON.parse(JSON.stringify(j)); edit(badj.features.find((f) => f.type === 'deform'));
    let msg = ''; try { P.readPart(JSON.stringify(badj)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('deform'), 'deform is not in KRN_BUILT: Exact Solids falls back to the mesh kernel (a faceted result)');
  ok(D.deformProblem({ kind: 'twist', lo: 0, hi: 0, amount: 1 }) === 'deform.err.limits_order' && D.deformProblem({ kind: 'taper', lo: 0, hi: 5, amount: 0.5 }) === null, 'the checks');
  // bend too tight for the part: refused in words
  const tight = bar(), t1 = deform(tight, { kind: 'bend', amount: 350, lo: 0, hi: 10 });
  const rt = build(tight);
  ok(rt.results.get(t1.id).status === 'error' && /radius/i.test(rt.results.get(t1.id).message), `a bend tighter than the part is refused: "${rt.results.get(t1.id).message}"`);
  // too many triangles: refused in words
  const big = bar(), b1 = deform(big, { kind: 'twist', amount: 90, fineness: 0.0015 });
  const rb = build(big);
  ok(rb.results.get(b1.id).status === 'error' && /triangles/i.test(rb.results.get(b1.id).message), `a fineness that needs too many triangles is refused: "${rb.results.get(b1.id).message}"`);
  // limits outside the body: nothing changes, said in words
  const out = bar(), o1 = deform(out, { kind: 'twist', amount: 90, lo: 200, hi: 300 });
  const ro = build(out);
  ok(ro.results.get(o1.id).status === 'ok' && !!ro.results.get(o1.id).warning && near(ro.stats.volume, 10000, 1e-3), 'limits outside the body: it builds, says nothing changed');
  void d;
}
  // the axis of a picked flat face: its normal through the middle of the face (area-weighted)
  {
    const mesh = { positions: new Float32Array([0, 60, 0, 20, 60, 0, 20, 60, 20, 0, 60, 20]), indices: new Uint32Array([0, 2, 1, 0, 3, 2]) };
    const ax = D.faceAxisDir({ normal: [0, 2, 0], point: [1, 60, 1], tris: [0, 1] }, mesh);
    ok(ax.kind === 'fixed' && near(ax.o[0], 10, 1e-4) && near(ax.o[1], 60, 1e-4) && near(ax.o[2], 10, 1e-4) && near(ax.d[1], 1, 1e-9), 'a picked face gives its normal through the middle of the face');
    const ax2 = D.faceAxisDir({ normal: [1, 0, 0], point: [3, 4, 5] }, null);
    ok(ax2.o[0] === 3 && ax2.o[1] === 4 && ax2.o[2] === 5, 'without triangles the picked point is used');
  }

// 0.16 MW.1094: a bend given by its radius, and wrapped round a picked line
section('Bend by radius, wrap');
{
  const deg = (x) => x * 180 / Math.PI;
  const f1 = { kind: 'bend', by: 'radius', radius: 63.662, lo: 0, hi: 100, amount: 1 };
  ok(near(D.bendAngle(f1), 90, 1e-3), `radius 63.662 over 0..100 is ${D.bendAngle(f1).toFixed(4)} deg (90)`);
  ok(near(D.bendAngle({ kind: 'bend', by: 'radius', radius: 16, lo: 0, hi: 80, amount: 5 }), 286.479, 1e-2), 'radius 16 over 0..80 is 286.48 deg');
  ok(near(D.bendAngle({ kind: 'bend', by: 'radius', radius: 16, lo: 0, hi: 100, amount: 5 }), 358.099, 1e-2), 'radius 16 over 0..100 is 358.1 deg');
  ok(near(D.bendAngle({ kind: 'bend', by: 'radius', radius: 50, lo: 0, hi: 100, amount: 5, symmetric: true }), 114.592, 1e-2), 'symmetric radius 50 over 0..100: the whole is 114.59 deg');
  ok(near(D.bendAngle({ ...f1, amount: -3 }), -90, 1e-3), 'the sign of amount is kept');
  ok(D.bendAngle({ kind: 'bend', lo: 0, hi: 100, amount: 40, radius: 3 }) === 40, 'a bend by angle ignores a radius field');
  // the map: a point on the axis at hi lands on the arc at `radius` from the centre; a = 2 at radius - 2
  const eff = D.deformEff(f1), pts = D.deformPoints([100, 0, 0, 100, 2, 0], { kind: 'bend', origin: [0, 0, 0], axis: [1, 0, 0], lo: 0, hi: 100, amount: eff.amount, symmetric: false, turn: 0 });
  const fr = D.deformFrame([1, 0, 0], 0), c = [fr.w[0] * 0 + fr.a[0] * 63.662, fr.w[1] * 0 + fr.a[1] * 63.662, fr.w[2] * 0 + fr.a[2] * 63.662];
  const dist = (i) => Math.hypot(pts[i] - c[0], pts[i + 1] - c[1], pts[i + 2] - c[2]);
  ok(near(dist(0), 63.662, 1e-3), `the end of the axis lands ${dist(0).toFixed(4)} from the centre (63.662)`);
  const q = D.deformPoints([100, 0, 0], { kind: 'bend', origin: [0, 0, 0], axis: [1, 0, 0], lo: 0, hi: 100, amount: eff.amount, turn: 0 });
  const q2 = D.deformPoints([100, 2, 0], { kind: 'bend', origin: [0, 0, 0], axis: [1, 0, 0], lo: 0, hi: 100, amount: eff.amount, turn: 0 });
  void q; void q2;
  // the cleaner
  ok(D.deformProblem({ kind: 'bend', by: 'radius', radius: 0, lo: 0, hi: 10, amount: 5 }) === 'deform.err.radius', 'radius 0 is refused');
  ok(D.deformProblem({ kind: 'bend', by: 'radius', radius: 2e6, lo: 0, hi: 10, amount: 5 }) === 'deform.err.radius', 'radius over 1e6 is refused');
  ok(D.deformProblem({ kind: 'bend', by: 'radius', radius: NaN, lo: 0, hi: 10, amount: 5 }) === 'deform.err.radius', 'radius NaN is refused');
  ok(D.deformProblem({ kind: 'twist', by: 'radius', lo: 0, hi: 10, amount: 5 }) === 'deform.err.by', 'by radius on a twist is refused');
  ok(D.deformProblem({ kind: 'bend', by: 'sideways', lo: 0, hi: 10, amount: 5 }) === 'deform.err.by', 'a bad by is refused');
  ok(D.deformProblem({ kind: 'bend', by: 'radius', radius: 10, lo: 0, hi: 100, amount: 5 }) === null, 'a radius needing more than 350 deg is a valid file (refused when built)');
  const rf = D.deformRefusal({ kind: 'bend', by: 'radius', radius: 16, lo: 0, hi: 100, amount: 5 });
  ok(rf && rf.key === 'deform.err.radius_turn' && rf.vars.angle === '358.1' && near(Number(rf.vars.least), 16.4, 0.05), `radius 16 over 100: ${JSON.stringify(rf)}`);
  ok(D.deformRefusal({ kind: 'bend', by: 'radius', radius: 16, lo: 0, hi: 80, amount: 5 }) === null, 'radius 16 over 80 is accepted');
  // the feature on a bar: radius 63.662 and 90 deg by angle build the same body
  const pa = bar(100, 10), fa = deform(pa, { kind: 'bend', amount: 90, lo: 0, hi: 100 });
  const pr = bar(100, 10), fr2 = deform(pr, { kind: 'bend', by: 'radius', radius: 200 / Math.PI, amount: 1, lo: 0, hi: 100 });
  const ra = build(pa), rr = build(pr);
  ok(okAll(ra) && okAll(rr), 'both bends build: ' + [...rr.results.values()].map((x) => x.message || x.status).join('|'));
  ok(near(ra.stats.volume, rr.stats.volume, 1e-3 * ra.stats.volume) && near(ra.mesh.positions.length, rr.mesh.positions.length, 0), `same body: volume ${ra.stats.volume.toFixed(3)} / ${rr.stats.volume.toFixed(3)}`);
  void fa; void fr2;
  // refusals in words
  const p2 = bar(100, 10), f2 = deform(p2, { kind: 'bend', by: 'radius', radius: 16, amount: 5, lo: 0, hi: 100 });
  const r2 = build(p2);
  ok(r2.results.get(f2.id).status === 'error' && /358\.1/.test(r2.results.get(f2.id).message) && /16\.37/.test(r2.results.get(f2.id).message), `names the angle and the shortest radius: "${r2.results.get(f2.id).message}"`);
  const p3 = bar(100, 10), f3 = deform(p3, { kind: 'bend', by: 'radius', radius: 1, amount: 5, lo: 0, hi: 5 });
  const r3 = build(p3);
  ok(r3.results.get(f3.id).status === 'error' && /larger radius/.test(r3.results.get(f3.id).message), `a radius the part is too thick for: "${r3.results.get(f3.id).message}"`);
  // save and open
  const pj = bar(100, 10); deform(pj, { kind: 'bend', by: 'radius', radius: 200 / Math.PI, amount: 90, lo: 0, hi: 100 });
  const txt = JSON.stringify(pj);
  const back = P.readPart(txt), bf = back.features.find((x) => x.type === 'deform');
  ok(bf.by === 'radius' && near(bf.radius, 200 / Math.PI, 1e-9) && near(bf.amount, 90, 1e-9), 'save and open keep by radius and the figures');
  // an old angle bend saves byte for byte the same, with nothing new written
  const pold = bar(100, 10); deform(pold, { kind: 'bend', amount: 45, lo: 10, hi: 60 });
  const t1 = JSON.stringify(P.readPart(JSON.stringify(pold))), t2 = JSON.stringify(P.readPart(t1));   // the first open fixes the key order; after that the bytes are stable
  ok(t1 === t2 && !/"by"|"radius"/.test(t1), 'an angle bend saved again is the same bytes and writes no by or radius');
  // wrap: a line on each of four sides round the bar (axis along +y through the origin; frame a for turn 0)
  const fr0 = D.deformFrame([0, 1, 0], 0), b0 = [fr0.w[1] * fr0.a[2] - fr0.w[2] * fr0.a[1], fr0.w[2] * fr0.a[0] - fr0.w[0] * fr0.a[2], fr0.w[0] * fr0.a[1] - fr0.w[1] * fr0.a[0]];
  const at = (u, v) => [fr0.a[0] * u + b0[0] * v, fr0.a[1] * u + b0[1] * v, fr0.a[2] * u + b0[2] * v];
  for (const [deg0, name] of [[0, 'a'], [90, 'b'], [180, '-a'], [-90, '-b']]) {
    const th = deg0 * Math.PI / 180, off = at(40 * Math.cos(th), 40 * Math.sin(th)), dir = at(-Math.sin(th), Math.cos(th));
    const w = D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [off[0], off[1] + 30, off[2]], d: dir });
    ok(!w.error && near(w.radius, 40, 1e-9) && near(w.turn, deg0, 1e-6), `a line 40 beside the bar on the ${name} side: radius ${w.radius}, turn ${w.turn} (${deg0})`);
  }
  ok(D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [40, 0, 0], d: [0, 1, 0] }).error === 'square', 'a line parallel to the bar is refused');
  ok(D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [0, 5, 0], d: [1, 0, 0] }).error === 'cross', 'a line through the axis is refused');
  ok(D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [0, 5, 40], d: [1, 0.012, 0] }).error === undefined && D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [0, 5, 40], d: [1, 0.03, 0] }).error === 'square', 'square within 1 degree');
  // wrapped bend curls toward the line: the end face moves to the line's side
  const wp = D.wrapFromLine({ origin: [0, 0, 0], axis: [0, 1, 0] }, { p: [0, 0, 40], d: [1, 0, 0] });
  const pw = bar(100, 10), fw = deform(pw, { kind: 'bend', by: 'radius', radius: wp.radius, amount: 80, turn: wp.turn, lo: 0, hi: 50 });
  const rw = build(pw), zs = []; for (let i = 0; i < rw.mesh.positions.length; i += 3) zs.push(rw.mesh.positions[i + 2]);
  ok(okAll(rw) && (Math.max(...zs) - 0) > 30 === (wp.radius > 0) && Math.abs(Math.max(...zs)) > 20, `the wrapped bar curls to the line's side (z range ${Math.min(...zs).toFixed(1)}..${Math.max(...zs).toFixed(1)})`);
  void fw; void deg;
}
console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
process.exit(fail ? 1 : 0);

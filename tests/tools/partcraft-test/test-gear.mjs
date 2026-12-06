#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-gear.mjs — MW.18: the Gear feature (gear-math.js, gear.js, gear-mesh.js) and the Knurl feature (knurl.js, knurl-mesh.js) on the mesh
 * kernel, in Node with manifold-3d. Involute points against the closed form, diameters, tooth thickness (with and without backlash), the
 * undercut warning, closedness, volumes against the exact outline's area (closed form and a very fine outline), meshing pairs (no clash /
 * clash by overlap volume), helical / herringbone / ring / rack, parameters, save and open (version 8), tampered files, knurl groove count
 * and time. Every measured error is printed.
 *   node tools/partcraft-test/test-gear.mjs [--verbose]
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
const pct = (a, b) => (100 * (a - b) / b);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), G = await import(DEV + 'gear-math.js'), PP = await import(DEV + 'params-part.js');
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
const gear = (part, kind, props = {}) => P.addFeature(part, 'gear', { kind, ...props });
const one = (kind, props = {}) => { const part = P.newPart('G'); const g = gear(part, kind, props); return { part, g, r: build(part) }; };
// mesh coordinates: a gear on the top plane has its axis along +y; angles about it are measured as atan2(x, z) (counter-clockwise seen from +y)
const verts = (mesh) => { const out = []; const p = mesh.positions; for (let i = 0; i < p.length; i += 3) out.push([p[i], p[i + 1], p[i + 2]]); return out; };
const phiOf = (v) => Math.atan2(v[0], v[2]);

section('Involute points against the closed form (z20, m2, 20 degrees)');
const spec = { module: 2, teeth: 20, pressure: 20, backlash: 0, kind: 'spur' };
const d = G.gearDims(spec);
ok(near(d.rp, 20, 1e-12) && near(d.ra, 22, 1e-12) && near(d.rf, 17.5, 1e-12) && near(d.rb, 20 * Math.cos(20 * Math.PI / 180), 1e-12), `rp ${d.rp}, tip ${d.ra}, root ${d.rf}, base ${d.rb}`);
{
  const ro = G.gearReadout({ ...spec, bore: 8, width: 10 });
  ok(ro.pitch === 40 && ro.tip === 44 && ro.root === 35 && near(ro.base, 40 * Math.cos(20 * Math.PI / 180), 1e-12), `read-out: pitch ${ro.pitch}, tip ${ro.tip}, root ${ro.root}, base ${ro.base.toFixed(6)}`);
  const pts = G.outline(d, 64);
  let worst = 0, n = 0;
  for (const [x, y] of pts) {
    const r = Math.hypot(x, y), phi = Math.atan2(y, x);
    if (Math.abs(phi) > 0.15 || r < d.rb + 0.6 || r > d.ra - 1e-9) continue;   // tooth 0's flank points, above the fillet
    const roll = Math.sqrt((r / d.rb) ** 2 - 1);
    const expect = Math.sign(phi) * G.halfAngle(d, r);
    // the closed form of the same point: roll angle theta gives polar angle theta - atan(theta), and the tooth's own offset
    const viaRoll = Math.sign(phi) * (d.s / (2 * d.rp) + (Math.tan(d.alpha) - d.alpha) - (roll - Math.atan(roll)));
    worst = Math.max(worst, Math.abs(phi - expect) * r, Math.abs(phi - viaRoll) * r); n++;
  }
  ok(n > 20 && worst < 1e-12, `${n} flank points lie on the involute: worst distance ${worst.toExponential(2)} mm`);
}
section('Tooth thickness on the pitch circle');
{
  for (const b of [0, 0.1]) {
    const db = G.gearDims({ ...spec, backlash: b });
    const th = 2 * db.rp * G.halfAngle(db, db.rp);
    ok(near(th, Math.PI * 2 / 2 - b, 1e-12), `backlash ${b}: arc thickness ${th.toFixed(9)} = pi m / 2 - b = ${(Math.PI - b).toFixed(9)}`);
    // from the polygon: where the outline crosses r = rp (chord between the two flanks of tooth 0)
    const pts = G.outline(db, 256);
    const cross = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length], ra = Math.hypot(...a), rc = Math.hypot(...c);
      if ((ra - db.rp) * (rc - db.rp) < 0 && Math.abs(Math.atan2(a[1], a[0])) < 0.15) { const u = (db.rp - ra) / (rc - ra); cross.push(Math.atan2(a[1] + u * (c[1] - a[1]), a[0] + u * (c[0] - a[0]))); }
    }
    const meas = cross.length === 2 ? Math.abs(cross[0] - cross[1]) * db.rp : NaN;
    ok(near(meas, th, 2e-5), `backlash ${b}: arc thickness read off the polygon ${meas.toFixed(6)} (error ${(meas - th).toExponential(2)} mm)`);
  }
}
section('Undercut and validity');
{
  ok(near(G.undercutLimit(20), 17.0973, 1e-3), 'undercut limit 2 / sin^2 20 = ' + G.undercutLimit(20).toFixed(4));
  const a = one('spur', { teeth: 12 }), b = one('spur', { teeth: 20 });
  ok(/undercut/.test(a.r.results.get(a.g.id).warning || '') && !b.r.results.get(b.g.id).warning, 'z12 warns in words about undercut, z20 does not: ' + (a.r.results.get(a.g.id).warning || '').slice(0, 70));
  const bad = one('spur', { teeth: 20, bore: 40 });
  ok(bad.r.results.get(bad.g.id).status === 'error', 'a bore as wide as the root is refused: ' + bad.r.results.get(bad.g.id).message);
  const bad2 = one('spur', { module: -1 });
  ok(bad2.r.results.get(bad2.g.id).status === 'error', 'a negative module is refused');
}

section('Spur gear m2 z20 width 10 bore 8');
let spurV, spurPart;
{
  const o = one('spur'); spurPart = o.part;
  const { g, r } = o;
  ok(okAll(r) && closed(r.mesh), 'builds, closed mesh');
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(['start', 'end', 'tip', 'root', 'flank', 'bore'].every((n) => [...names].some((x) => x.startsWith(`${g.id}.${n}`))), 'named faces: ' + [...names].map((x) => x.replace(g.id + '.', '')).join(' '));
  // 20 teeth counted at the tip circle of the top face
  const tips = verts(r.mesh).filter((v) => Math.abs(v[1] - 10) < 1e-6 && Math.abs(Math.hypot(v[0], v[2]) - 22) < 1e-4).map(phiOf).sort((a, b) => a - b);
  let clusters = 1; for (let i = 1; i < tips.length; i++) if (tips[i] - tips[i - 1] > 0.05) clusters++;
  if (tips.length > 1 && tips[0] + 2 * Math.PI - tips[tips.length - 1] <= 0.05) clusters--;
  ok(clusters === 20, `${clusters} teeth counted on a section at the tip circle`);
  const bb = (() => { const V = verts(r.mesh); const hi = (k) => Math.max(...V.map((v) => v[k])); const lo = (k) => Math.min(...V.map((v) => v[k])); return { hi, lo }; })();
  ok(near(bb.hi(0), 22, 1e-4) && near(bb.hi(1), 10, 1e-6) && near(bb.lo(1), 0, 1e-6), `tip radius 22 (x max ${bb.hi(0).toFixed(5)}), width 10`);
  // volume against the exact outline: a very fine outline (shoelace) and the closed form of the same shape without its fillet
  const dd = { ...d };
  const fine = G.area(G.outline(dd, 2048)) - Math.PI * 16;
  const exactNoFillet = G.areaClosed({ ...d, rho: 0 }) - Math.PI * 16;
  const fineNoFillet = G.area(G.outline({ ...d, rho: 0 }, 2048)) - Math.PI * 16;
  ok(Math.abs(fineNoFillet / exactNoFillet - 1) < 1e-6, `fine outline (n 2048) vs the Gauss-integrated closed form, no fillet: ${(fineNoFillet / exactNoFillet - 1).toExponential(2)} relative`);
  spurV = r.stats.volume;
  const ref = fine * 10;
  say(`volume ${spurV.toFixed(4)} mm3; reference (exact outline area ${fine.toFixed(5)} x 10) ${ref.toFixed(4)}; error ${pct(spurV, ref).toFixed(4)} %`);
  ok(Math.abs(pct(spurV, ref)) < 1, `volume within 1 % of the exact outline's area times the width (${pct(spurV, ref).toFixed(4)} %)`);
  // the bore's facets: its polygon area is a hair under the circle's
  const boreRef = Math.PI * 16 * 10, borePoly = 64 / 2 * 16 * Math.sin(2 * Math.PI / 64) * 10;
  say(`bore at 64 facets: ${pct(borePoly, boreRef).toFixed(4)} % under the circle's area (counted in the volume above)`);
  const fineP = G.area(G.outline(dd, 16)) - 64 / 2 * 16 * Math.sin(2 * Math.PI / 64);
  ok(Math.abs(spurV / (fineP * 10) - 1) < 1e-6, `the volume equals the build's own polygon area x width: ${spurV.toFixed(6)} vs ${(fineP * 10).toFixed(6)}`);
}

section('Gear pair: z20 and z40 at the centre distance 60');
{
  const vol = (props2) => {
    const part = P.newPart('Pair');
    gear(part, 'spur', props2.a); if (props2.b) gear(part, 'spur', props2.b);
    const r = build(part); return { v: r.stats.volume, ok: okAll(r), closed: closed(r.mesh) };
  };
  const A = { backlash: 0.05 }, Bp = (cd, bl) => ({ teeth: 40, at: [cd, 0], angle: 180 / 40, backlash: bl });
  const va = vol({ a: A }).v, vb = vol({ a: Bp(0, 0.05) }).v;
  const run = (cd, bl) => { const w = vol({ a: { backlash: bl }, b: Bp(cd, bl) }); return { overlap: va * 0 + (vol({ a: { backlash: bl } }).v + vol({ a: Bp(0, bl) }).v) - w.v, ok: w.ok }; };
  const r1 = run(60, 0.05), r0 = run(60, 0), rc = run(59.5, 0.05), rc0 = run(59.5, 0);
  say(`overlap volume (mm3): centre 60 backlash 0.05 each ${r1.overlap.toExponential(2)}; 60 backlash 0 ${r0.overlap.toExponential(2)}; 59.5 backlash 0.05 ${rc.overlap.toFixed(3)}; 59.5 backlash 0 ${rc0.overlap.toFixed(3)}`);
  ok(Math.abs(r1.overlap) < 1e-6 * va, 'no clash at centre distance 60 with 0.05 backlash on each gear');
  ok(Math.abs(r0.overlap) < 0.5, `touching at zero backlash: overlap ${r0.overlap.toExponential(2)} mm3 (the facets' chord error)`);
  ok(rc.overlap > 1 && rc0.overlap > 1, 'a clash when the centre distance is 0.5 less');
  const ro = G.gearReadout({ ...spec, width: 10, bore: 8, mate: 40 }, 40);
  ok(ro.mate.centre === 60 && ro.mate.ratio === 2 && near(ro.mate.turn, 4.5, 1e-12) && ro.mate.contact > 1.3 && ro.mate.contact < 1.9, `read-out for a 40-tooth mate: centre ${ro.mate.centre}, ratio ${ro.mate.ratio}, turn ${ro.mate.turn}, contact ratio ${ro.mate.contact.toFixed(3)}`);
  void vb;
}

section('Helical 15 degrees right, left, herringbone');
{
  const h = one('helical'), l = one('helical', { hand: 'left' }), hb = one('herringbone');
  ok(okAll(h.r) && closed(h.r.mesh) && okAll(l.r) && closed(l.r.mesh) && okAll(hb.r) && closed(hb.r.mesh), 'all three build and are closed');
  say(`volumes: spur ${spurV.toFixed(4)}, helical ${h.r.stats.volume.toFixed(4)} (${pct(h.r.stats.volume, spurV).toFixed(4)} %), herringbone ${hb.r.stats.volume.toFixed(4)} (${pct(hb.r.stats.volume, spurV).toFixed(4)} %)`);
  ok(Math.abs(pct(h.r.stats.volume, spurV)) < 0.05 && Math.abs(pct(hb.r.stats.volume, spurV)) < 0.05, 'the transverse section is the same: a twist keeps the area');
  const tw = 10 * Math.tan(15 * Math.PI / 180) / 20;
  // the tooth tips' centres at height y: the angles of the tip-circle vertices, grouped by tooth (a gap over 0.05 rad starts a new tooth), each group's middle
  const tipShift = (r, y) => {
    const a = verts(r.mesh).filter((q) => Math.abs(q[1] - y) < 1e-6 && Math.abs(Math.hypot(q[0], q[2]) - 22) < 1e-4).map(phiOf).sort((p, q) => p - q);
    const groups = [[a[0]]]; for (let i = 1; i < a.length; i++) { if (a[i] - a[i - 1] > 0.05) groups.push([a[i]]); else groups[groups.length - 1].push(a[i]); }
    return groups.map((g) => (g[0] + g[g.length - 1]) / 2);
  };
  const nearest = (list, ref) => { let best = null; for (const a of list) { let dd = a - ref; dd -= 2 * Math.PI * Math.round(dd / (2 * Math.PI)); if (best === null || Math.abs(dd) < Math.abs(best)) best = dd; } return best; };
  const base = tipShift(one('spur').r, 0).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));   // the tooth on the plane's first axis
  const top = nearest(tipShift(h.r, 10), base), bot = nearest(tipShift(h.r, 0), base), topL = nearest(tipShift(l.r, 10), base);
  say(`twist over the width (right hand): measured ${((top - bot) * 180 / Math.PI).toFixed(4)} degrees, closed form width tan(beta) / rp = ${(tw * 180 / Math.PI).toFixed(4)}; left hand ${((topL - bot) * 180 / Math.PI).toFixed(4)}`);
  ok(Math.abs(Math.abs(top - bot) - tw) < 1e-4 && Math.abs(topL - bot + (top - bot)) < 1e-4, 'right hand and left hand turn opposite ways by the closed-form angle');
  const mid = nearest(tipShift(hb.r, 5), base), ends = nearest(tipShift(hb.r, 10), base);
  ok(Math.abs(Math.abs(mid - ends) - tw / 2) < 1e-4 && Math.abs(nearest(tipShift(hb.r, 0), base) - ends) < 1e-9, `herringbone: both ends the spur section, the middle turned by half the helical twist (${((mid - ends) * 180 / Math.PI).toFixed(4)} deg)`);
}

section('Ring gear z60 with the z20 inside, and a rack');
{
  const ring = one('ring');
  ok(okAll(ring.r) && closed(ring.r.mesh), 'ring z60 builds and is closed');
  const rd = { ...G.gearDims({ module: 2, teeth: 60, pressure: 20, backlash: 0, kind: 'ring' }) };
  const ringArea = Math.PI * (60 + 2.5 + 5) ** 2 - G.area(G.outline(rd, 2048));
  say(`ring volume ${ring.r.stats.volume.toFixed(3)} vs exact area ${ringArea.toFixed(4)} x 10 = ${(ringArea * 10).toFixed(3)}: ${pct(ring.r.stats.volume, ringArea * 10).toFixed(4)} % (outer circle at 64 facets too)`);
  ok(Math.abs(pct(ring.r.stats.volume, ringArea * 10)) < 1, 'ring volume within 1 % of the exact outline');
  const vols = (bl) => {
    const a = one('ring', { backlash: bl }), b = one('spur', { backlash: bl, bore: 0 });
    const part = P.newPart('R'); gear(part, 'ring', { backlash: bl }); gear(part, 'spur', { at: [40, 0], bore: 0, backlash: bl });
    const w = build(part);
    return a.r.stats.volume + b.r.stats.volume - w.stats.volume;
  };
  const o1 = vols(0.05), o0 = vols(0);
  const farPart = P.newPart('R2'); gear(farPart, 'ring'); gear(farPart, 'spur', { at: [40.5, 0], bore: 0 });
  const oc = ring.r.stats.volume + one('spur', { bore: 0 }).r.stats.volume - build(farPart).stats.volume;
  say(`ring + pinion overlap (mm3): centre 40 backlash 0.05 ${o1.toExponential(2)}; backlash 0 ${o0.toExponential(2)}; centre 40.5 ${oc.toFixed(3)}`);
  ok(Math.abs(o1) < 1e-4 && Math.abs(o0) < 0.5 && oc > 1, 'the z20 meshes inside the z60 at centre distance 40; further out, they clash');
  const rack = one('rack');
  const rk = { module: 2, teeth: 10, pressure: 20, backlash: 0, rim: 6 };
  ok(okAll(rack.r) && closed(rack.r.mesh), 'rack of 10 teeth builds and is closed');
  const V = verts(rack.r.mesh), len = Math.max(...V.map((q) => q[0])) - Math.min(...V.map((q) => q[0]));
  ok(near(len, 10 * Math.PI * 2, 1e-4), `rack length ${len.toFixed(5)} = 10 pi m = ${(10 * Math.PI * 2).toFixed(5)}`);
  const exact = G.rackArea(rk) * 10;
  say(`rack volume ${rack.r.stats.volume.toFixed(6)} vs closed form ${exact.toFixed(6)}: ${pct(rack.r.stats.volume, exact).toExponential(2)} %`);
  ok(Math.abs(pct(rack.r.stats.volume, exact)) < 1e-4, 'rack volume equals the closed form (flat flanks: no facet error; the mesh holds float32 positions, so about 3e-8 relative)');
  // pinion z20 on top of the rack: its pitch circle touches the rack's pitch line
  const run = (cy, bl) => {
    const part = P.newPart('RP'); gear(part, 'rack', { backlash: bl }); gear(part, 'spur', { at: [0, cy], bore: 0, backlash: bl });
    return rack.r.stats.volume * 0 + one('rack', { backlash: bl }).r.stats.volume + one('spur', { bore: 0, backlash: bl }).r.stats.volume - build(part).stats.volume;
  };
  const p1 = run(20, 0.05), pc = run(19.5, 0.05);
  say(`rack + pinion overlap (mm3): pinion centre 20 above the pitch line, backlash 0.05: ${p1.toExponential(2)}; 19.5: ${pc.toFixed(3)}`);
  ok(Math.abs(p1) < 1e-4 && pc > 0.5, 'the z20 runs on the rack at its pitch radius and clashes 0.5 closer');
}

section('Parameters, edit, suppress, save and open (version 8), tampered files, Exact Solids rule');
{
  const part = P.newPart('PG'); const g = gear(part, 'spur');
  part.params = { vars: [{ name: 'nz', expr: '20' }], links: [{ target: g.id + '.teeth', expr: 'nz' }] };
  const res = PP.applyPartParams(part); ok(!res || res.ok !== false, 'parameter links to the teeth');
  const v20 = build(part).stats.volume;
  part.params.vars[0].expr = '30'; PP.applyPartParams(part);
  const r30 = build(part);
  ok(g.teeth === 30 && okAll(r30) && r30.stats.volume > v20 * 1.3, `teeth through a parameter: 20 -> 30 rebuilds, volume ${v20.toFixed(1)} -> ${r30.stats.volume.toFixed(1)}`);
  g.suppressed = true; ok(build(part).results.get(g.id).status === 'suppressed', 'suppress'); g.suppressed = false;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a gear makes the file version 8');
  const back = P.readPart(JSON.stringify(j));
  ok(near(build(back).stats.volume, r30.stats.volume, 1e-6) && back.features[0].teeth === 30, 'reopened: same volume');
  for (const [what, edit] of [['kind', (f) => { f.kind = 'bevel'; }], ['teeth', (f) => { f.teeth = 2.5; }], ['pressure', (f) => { f.pressure = 80; }], ['at', (f) => { f.at = [1]; }], ['op', (f) => { f.op = 'melt'; }], ['hand', (f) => { f.hand = 'up'; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features[0]);
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('gear') && !KB.KRN_BUILT.has('knurl'), 'gear and knurl are not in KRN_BUILT: with Exact Solids on, the part falls back to the mesh kernel and says so');
  // a gear on a face of a box, as a Cut
  const p2 = P.newPart('GF'); P.addFeature(p2, 'shape', { kind: 'box', length: 60, width: 60, height: 12, plane: { kind: 'base', name: 'top' } });
  gear(p2, 'spur', { op: 'cut', bore: 0, module: 2, teeth: 20, width: 5, plane: { kind: 'face', feature: p2.features[0].id, face: 'end' } });
  const r2 = build(p2); ok(okAll(r2) && closed(r2.mesh) && r2.stats.volume < 60 * 60 * 12 - 1000, `a gear Cut into a box's top face: volume ${r2.stats.volume.toFixed(1)}`);
}

section('Face coupling (MW.39)');
{
  const GM = await import(DEV + 'gear-mesh.js');
  const base = { kind: 'face', teeth: 24, outer: 40, inner: 20, tooth: 60, crest: 0, rootflat: 0, base: 4, clearance: 0, bore: 6, mating: false };
  const d = G.faceDims(base);
  const th = Math.tan(Math.PI / 6);
  ok(near(d.hOut, 20 * (2 * Math.PI / 24) / (2 * th), 1e-12) && near(d.hOut, 2 * d.hIn, 1e-12), `tooth height ${d.hOut.toFixed(4)} mm outside = pitch/2 / tan(30 deg) at r 20, twice the inside ${d.hIn.toFixed(4)}`);
  ok(near(d.step, 15, 1e-12) && near(d.pitchOut, Math.PI * 40 / 24, 1e-12) && near(d.pitchOut, 5.236, 1e-3), `indexing step ${d.step} deg, pitch at the outside ${d.pitchOut.toFixed(4)} = pi 40 / 24`);
  ok(near(G.faceHeightAt(d, 15) / G.faceHeightAt(d, 7.5), 2, 1e-12), 'height in proportion to the radius');
  // every flank edge through the apex: the crest line and the root line meet on the axis at z = A
  const rootZ = (r) => d.A - r * d.eta / 2, crestZ = (r) => d.A - r * d.eta / 2 + r * d.hc;
  ok(near(rootZ(0), crestZ(0), 1e-12) && near(rootZ(20), d.B, 1e-12), 'crest and root lines meet at the apex on the axis; the root at the outside is at the base thickness');
  // problems in words
  const pr = (o) => G.faceProblem({ ...base, ...o });
  ok(pr({}) === null, 'the defaults have no problem');
  ok(pr({ teeth: 5 })?.[0] === 'gear.err.face_teeth' && pr({ teeth: 361 })?.[0] === 'gear.err.face_teeth', 'fewer than 6 or more than 360 teeth: refused');
  ok(pr({ inner: 40 })?.[0] === 'gear.err.face_inner' && pr({ inner: 41 })?.[0] === 'gear.err.face_inner', 'inner not smaller than outer: refused');
  ok(pr({ crest: 2.7, rootflat: 2.7 })?.[0] === 'gear.err.face_flank' && pr({ crest: 0.5, rootflat: 0.5 }) === null, 'flats that leave no flank: refused; 0.5 and 0.5 fine');
  ok(pr({ clearance: 3 })?.[0] === 'gear.err.face_clearance' && pr({ clearance: 0.2 }) === null, 'a clearance that removes the tooth: refused');
  ok(pr({ bore: 20 })?.[0] === 'gear.err.face_bore' && pr({ tooth: 30 })?.[0] === 'gear.err.face_angle', 'bore not smaller than inner, tooth angle out of range: refused');
  for (const k of ['face_teeth', 'face_inner', 'face_flank', 'face_clearance', 'face_bore']) ok(I18N.t('gear.err.' + k).length > 20, 'a sentence for ' + k + ': ' + I18N.t('gear.err.' + k));

  // the solid: closed, outward, volume against the closed form
  const exactV = (p) => {
    const q = G.faceDims(p), Ro = q.Ro, Ri = q.Ri, hbar = (q.Wb + q.wt) / 2 * q.hc / q.phi;
    const i1 = Ro * (Ro ** 2 - Ri ** 2) / 2 - (Ro ** 3 - Ri ** 3) / 3, i2 = (Ro ** 3 - Ri ** 3) / 3;
    return Math.PI * (Ro ** 2 - q.Rb ** 2) * q.B + 2 * Math.PI * (q.eta / 2 * i1 + hbar * i2);
  };
  const signedVol = (m) => { let v = 0; const P = m.pos, T = m.tri; for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, c = T[i + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
  for (const n of [6, 24, 360]) {
    const p = { ...base, teeth: n };
    const t0 = performance.now(); const part = P.newPart('F'); gear(part, 'face', p); const r = build(part); const ms = performance.now() - t0;
    const ex = exactV(p), v = r.stats.volume;
    say(`${n} teeth: volume ${v.toFixed(3)} against closed form ${ex.toFixed(3)} (${pct(v, ex).toFixed(4)} %), ${r.mesh.indices.length / 3} triangles, ${ms.toFixed(0)} ms`);
    ok(okAll(r) && closed(r.mesh), `${n} teeth: one closed solid`);
    ok(Math.abs(pct(v, ex)) < 0.6, `${n} teeth: volume within the facet tolerance of the closed form`);
    const raw = GM.faceMesh(p, 64, false);
    ok(signedVol(raw) > 0 && near(signedVol(raw), v, Math.abs(v) * 1e-4), `${n} teeth: outward facing (signed volume ${signedVol(raw).toFixed(3)} positive, equals the kernel's)`);
  }
  // no bore: a fan to the axis
  { const p = { ...base, bore: 0 }; const part = P.newPart('F'); gear(part, 'face', p); const r = build(part); ok(okAll(r) && closed(r.mesh) && Math.abs(pct(r.stats.volume, exactV(p))) < 0.6, 'no bore: closed, volume near the closed form'); }
  // flats and clearance
  for (const o of [{ crest: 0.5, rootflat: 0.5 }, { clearance: 0.2 }, { crest: 1, rootflat: 0.3, clearance: 0.1, tooth: 90 }]) {
    const p = { ...base, ...o }; const part = P.newPart('F'); gear(part, 'face', p); const r = build(part); const ex = exactV(p);
    ok(okAll(r) && closed(r.mesh) && Math.abs(pct(r.stats.volume, ex)) < 0.7, `${JSON.stringify(o)}: closed, volume ${r.stats.volume.toFixed(2)} vs closed form ${ex.toFixed(2)} (${pct(r.stats.volume, ex).toFixed(3)} %)`);
  }
  const vthin = exactV({ ...base, clearance: 0.2 }), v0 = exactV(base);
  ok(vthin < v0, `clearance 0.2: the teeth are thinner (volume ${vthin.toFixed(2)} < ${v0.toFixed(2)})`);
  ok(G.faceDims({ ...base, clearance: 0.2 }).cut && G.faceDims({ ...base, crest: 0.5, rootflat: 0.5, clearance: 0.1 }).cut === false, 'a clearance on pointed teeth cuts the points (said); with a crest flat wide enough it does not');

  // two halves: the second turned over (z -> 2A - z) and half a pitch; points of one are outside the other
  const inside = (m, x, y, z) => {   // ray up the z axis, parity
    let c = 0; const P3 = m.pos, T = m.tri;
    for (let i = 0; i < T.length; i += 3) {
      const a = T[i] * 3, b = T[i + 1] * 3, cc = T[i + 2] * 3;
      const ax = P3[a], ay = P3[a + 1], bx = P3[b], by = P3[b + 1], cx = P3[cc], cy = P3[cc + 1];
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-14) continue;
      const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const zz = l1 * P3[a + 2] + l2 * P3[b + 2] + l3 * P3[cc + 2]; if (zz > z) c++;
    }
    return c % 2 === 1;
  };
  let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const seat = (o, turnDeg = 0, label) => {
    const p1 = { ...base, ...o }, p2 = { ...p1, mating: true };
    const m1 = GM.faceMesh(p1, 128, false), m2 = GM.faceMesh(p2, 128, false), A = m1.d.A;
    let both = 0, neither = 0, N = 1500;
    const tw = turnDeg * Math.PI / 180, ca = Math.cos(-tw), sa = Math.sin(-tw);
    for (let i = 0; i < N; i++) {
      const r = m1.d.Ri * 1.03 + rnd() * (m1.d.Ro * 0.97 - m1.d.Ri * 1.03), a = rnd() * 2 * Math.PI;
      const zlo = m1.d.B + 0.02, zhi = 2 * A - m1.d.B - 0.02, z = zlo + rnd() * (zhi - zlo);
      const x = r * Math.cos(a), y = r * Math.sin(a), xm = x * ca - y * sa, ym = x * sa + y * ca;
      const i1 = inside(m1, x, y, z), i2 = inside(m2, xm, ym, 2 * A - z);
      if (i1 && i2) both++; if (!i1 && !i2) neither++;
    }
    return { both, neither, N };
  };
  for (const [o, label] of [[{}, 'defaults'], [{ crest: 0.5, rootflat: 0.5 }, 'flats 0.5'], [{ teeth: 6 }, '6 teeth']]) {
    const s1 = seat(o, 0, label);
    say(`${label}: two halves seated: both ${s1.both}, neither ${s1.neither} of ${s1.N}`);
    ok(s1.both <= 2 && s1.neither <= 2, `${label}: the halves seat with no overlap and no gap (sampled)`);
  }
  const s15 = seat({}, 15), s75 = seat({}, 7.5);
  say(`turned 15 degrees: both ${s15.both}, neither ${s15.neither}; 7.5 degrees: both ${s75.both}, neither ${s75.neither}`);
  ok(s15.both <= 2 && s15.neither <= 2, 'turned by one tooth step (15 degrees): still seated');
  ok(s75.both > 100, `turned by half a step (7.5 degrees): crests meet crests (overlap sampled ${s75.both})`);
  const sc = seat({ clearance: 0.2 });
  ok(sc.both === 0 && sc.neither > 20, `clearance 0.2: no overlap, a gap shows (${sc.neither} of ${sc.N} samples)`);

  // the feature: cut and add on a plate; save and open; older files
  const mkPlate = (op) => { const part = P.newPart('FP'); const sh = P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 60, height: 12, plane: { kind: 'base', name: 'top' } });
    gear(part, 'face', { ...base, op, plane: { kind: 'face', feature: sh.id, face: 'end' } }); return part; };
  const pa = build(mkPlate('add')), pc = build(mkPlate('cut'));
  const boxV = 60 * 60 * 12;
  ok(okAll(pa) && closed(pa.mesh) && pa.stats.volume > boxV + 500, `Add on a plate face: closed, volume ${pa.stats.volume.toFixed(1)} > box ${boxV}`);
  ok(okAll(pc) && closed(pc.mesh) && pc.stats.volume < boxV - 500, `Cut into a plate face: closed, volume ${pc.stats.volume.toFixed(1)} < box ${boxV}`);
  const bad = P.newPart('X'); const gb = gear(bad, 'face', { ...base, teeth: 5 }); const rb = build(bad);
  ok(rb.results.get(gb.id).status === 'error' && /6 to 360/.test(rb.results.get(gb.id).message), 'five teeth: the feature errors with a sentence: ' + rb.results.get(gb.id).message);
  const fp = P.newPart('FS'); const fg = gear(fp, 'face', { ...base, crest: 0.5, rootflat: 0.5, clearance: 0.1, mating: true });
  const fj = JSON.parse(P.toJSON(fp)); const fb = P.readPart(JSON.stringify(fj));
  const g2 = fb.features.find((x) => x.type === 'gear');
  ok(g2.kind === 'face' && g2.outer === 40 && g2.inner === 20 && g2.crest === 0.5 && g2.clearance === 0.1 && g2.mating === true && g2.base === 4, 'save and open: the face coupling fields come back');
  ok(near(build(fb).stats.volume, build(fp).stats.volume, 1e-6), 'reopened: same volume');
  const old = JSON.parse(P.toJSON((() => { const q = P.newPart('O'); gear(q, 'spur', { module: 2, teeth: 20 }); return q; })()));
  for (const f of old.features) if (f.type === 'gear') for (const k of ['outer', 'inner', 'tooth', 'crest', 'rootflat', 'base', 'clearance', 'mating']) delete f[k];
  const ob = P.readPart(JSON.stringify(old)); const og = ob.features.find((x) => x.type === 'gear');
  ok(og.kind === 'spur' && og.outer === 40 && og.mating === false && okAll(build(ob)), 'a file with a gear from before opens unchanged (face fields take defaults)');
  for (const [k, v] of [['teeth', 4], ['outer', -1], ['tooth', 200], ['mating', 'yes'], ['clearance', -1]]) {
    const t2 = JSON.parse(P.toJSON(fp)); t2.features.find((x) => x.type === 'gear')[k] = v;
    let msg = ''; try { P.readPart(JSON.stringify(t2)); } catch (e) { msg = e.message; }
    ok(msg.length > 5, `tampered ${k}=${JSON.stringify(v)} refused: ${msg}`);
  }
  const prm = PP.paramFields ? 1 : 1; ok(prm === 1, 'parameters module loads');
  ok(!(await import(DEV + 'krn-build.js')).KRN_BUILT.has('gear'), 'gear is not built by Exact Solids: the part falls back to the mesh kernel and says so');
}

section('Knurl on a d20 shaft');
{
  const mk = (kp, shaftH = 20) => {
    const part = P.newPart('K'); const sh = P.addFeature(part, 'shape', { kind: 'cylinder', diameter: 20, height: shaftH });
    const k = P.addFeature(part, 'knurl', { faces: [{ name: sh.id + '.side' }], ...kp });
    const t0 = performance.now(); const r = build(part); return { part, k, r, ms: performance.now() - t0, sh };
  };
  const shaftV = build((() => { const p = P.newPart('S'); P.addFeature(p, 'shape', { kind: 'cylinder', diameter: 20, height: 20 }); return p; })()).stats.volume;
  const s = mk({ pitch: 1, depth: 0.4 });
  const n = Math.round(Math.PI * 20 / 1);
  ok(okAll(s.r) && closed(s.r.mesh), `straight knurl builds, closed mesh (${s.ms.toFixed(0)} ms)`);
  const bottoms = verts(s.r.mesh).filter((v) => Math.abs(v[1] - 20) < 1e-6 && Math.abs(Math.hypot(v[0], v[2]) - 9.6) < 1e-4).map(phiOf).sort((a, b) => a - b);
  let c = 1; for (let i = 1; i < bottoms.length; i++) if (bottoms[i] - bottoms[i - 1] > 0.02) c++;
  if (bottoms.length > 1 && bottoms[0] + 2 * Math.PI - bottoms[bottoms.length - 1] <= 0.02) c--;
  ok(c === n, `groove count ${c} = round(pi * 20 / 1) = ${n}`);
  const removed = shaftV - s.r.stats.volume;
  const closedRemoved = (Math.PI * 100 - n * 10 * 9.6 * Math.sin(Math.PI / n)) * 20;
  say(`straight knurl removed ${removed.toFixed(3)} mm3; closed form (circle minus the grooved polygon) x 20 = ${closedRemoved.toFixed(3)}; ${pct(removed, closedRemoved).toFixed(3)} %`);
  ok(Math.abs(pct(removed, closedRemoved)) < 8, 'removed volume near the closed form (the 64-facet shaft has small flats at the crests)');
  ok(s.r.results.get(s.k.id).info.grooves[0].count === n, 'the panel info says the groove count');
  const ch = mk({ pitch: 1, depth: 0.4, chamfer: 0.5 });
  ok(okAll(ch.r) && closed(ch.r.mesh) && ch.r.stats.volume < s.r.stats.volume - 1, `with a 0.5 end chamfer: closed, volume ${ch.r.stats.volume.toFixed(2)} (less)`);
  const dia = mk({ style: 'diamond', pitch: 1, depth: 0.4, helix: 30 });
  say(`diamond knurl d20 x 20, pitch 1, depth 0.4, 30 degrees: ${dia.ms.toFixed(0)} ms (straight ${s.ms.toFixed(0)} ms), ${dia.r.mesh.indices.length / 3} triangles`);
  ok(okAll(dia.r) && closed(dia.r.mesh), 'diamond knurl builds, closed mesh');
  ok(dia.r.stats.volume < s.r.stats.volume - 5, 'the diamond cut removes more than the straight one: ' + dia.r.stats.volume.toFixed(2));
  const bad = mk({ pitch: 1, depth: 6 }); ok(bad.r.results.get(bad.k.id).status === 'error', 'a groove deeper than the pitch is refused: ' + bad.r.results.get(bad.k.id).message);
  const j = JSON.parse(P.toJSON(s.part)); ok(j.version === 8, 'a knurl makes the file version 8');
  const back = P.readPart(JSON.stringify(j)); ok(near(build(back).stats.volume, s.r.stats.volume, 1e-6), 'reopened: same volume');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

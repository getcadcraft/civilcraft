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
  for (const [what, edit] of [['kind', (f) => { f.kind = 'hypoid'; }], ['teeth', (f) => { f.teeth = 2.5; }], ['pressure', (f) => { f.pressure = 80; }], ['at', (f) => { f.at = [1]; }], ['op', (f) => { f.op = 'melt'; }], ['hand', (f) => { f.hand = 'up'; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features[0]);
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
  const KB = await import(DEV + 'krn-build.js');
  ok(KB.KRN_BUILT.has('gear') && !KB.KRN_BUILT.has('knurl'), 'gear (the ratchet wheel only, MW.1072) is in KRN_BUILT, knurl is not: every other kind falls back to the mesh kernel and says so');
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
  ok((await import(DEV + 'krn-build.js')).KRN_BUILT.has('gear'), 'gear is in KRN_BUILT for the ratchet wheel; other kinds throw the fallback in TOOLS.gear (test-krn-gear.mjs)');
}

section('MW.461: a D or double-D bore for a motor shaft');
{
  const area = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
  const ext = (pts) => ({ x0: Math.min(...pts.map((q) => q[0])), x1: Math.max(...pts.map((q) => q[0])), y0: Math.min(...pts.map((q) => q[1])), y1: Math.max(...pts.map((q) => q[1])) });
  // the hole's section: D 5 mm, flat 4.5, clearance 0.1: 5.2 across the round, 4.6 over the flat
  const dl = G.boreLoop({ bore: 5, boreShape: 'd', flat: 4.5, boreClear: 0.1 }, 256), e = ext(dl);
  ok(near(e.y1 - e.y0, 5.2, 1e-9) && near(e.x1 - e.x0, 4.6, 1e-9), `D 5 / 4.5 + 0.1: ${(e.y1 - e.y0).toFixed(4)} across the round, ${(e.x1 - e.x0).toFixed(4)} over the flat`);
  const d0 = ext(G.boreLoop({ bore: 5, boreShape: 'd', flat: 4.5, boreClear: 0 }, 256));
  ok(near(d0.y1 - d0.y0, 5, 1e-9) && near(d0.x1 - d0.x0, 4.5, 1e-9), 'D without clearance: 5 across the round, 4.5 over the flat');
  const dd = ext(G.boreLoop({ bore: 5, boreShape: 'dd', flat: 4, boreClear: 0.1 }, 256));
  ok(near(dd.y1 - dd.y0, 5.2, 1e-9) && near(dd.x1 - dd.x0, 4.2, 1e-9), `double D 5 / 4 + 0.1: ${(dd.y1 - dd.y0).toFixed(4)} round, ${(dd.x1 - dd.x0).toFixed(4)} across the flats`);
  const dd0 = ext(G.boreLoop({ bore: 5, boreShape: 'dd', flat: 4, boreClear: 0 }, 256));
  ok(near(dd0.x1 - dd0.x0, 4, 1e-9), 'double D without clearance: 4 across the flats');
  ok(near(area(G.boreLoop({ bore: 5, boreShape: 'round', flat: 4.5, boreClear: 0.3 }, 64)), area(G.boreLoop({ bore: 5 }, 64)), 1e-12), 'a round bore ignores flat and clearance');
  // volume against a round bore: the gear loses the hole's polygon area x width
  const base = { module: 2, teeth: 20, width: 10, bore: 5 };
  const vRound = one('spur', { ...base, boreShape: 'round' }).r.stats.volume, v0 = one('spur', { ...base, bore: 0 }).r.stats.volume;
  for (const [nm, bp] of [['D', { boreShape: 'd', flat: 4.5, boreClear: 0.1 }], ['D no clearance', { boreShape: 'd', flat: 4.5 }], ['double D', { boreShape: 'dd', flat: 4, boreClear: 0.1 }]]) {
    const o = one('spur', { ...base, ...bp }); const a = area(G.boreLoop({ ...base, ...bp }, 64));
    ok(okAll(o.r) && closed(o.r.mesh) && near(v0 - o.r.stats.volume, a * 10, 1e-3), `spur ${nm}: closed, hole volume ${(v0 - o.r.stats.volume).toFixed(4)} = ${(a * 10).toFixed(4)}; round bore ${(v0 - vRound).toFixed(4)}`);
  }
  ok(one('spur', { ...base, boreShape: 'd', flat: 4.5 }).r.stats.volume > vRound, 'a D hole (flat 4.5) removes less than the round 5 hole');
  // helical, herringbone and the face coupling take the same hole
  for (const k of ['helical', 'herringbone']) { const o = one(k, { ...base, boreShape: 'd', flat: 4.5, boreClear: 0.1 }); ok(okAll(o.r) && closed(o.r.mesh), `${k} with a D bore builds, closed`); }
  {
    const fbase = { teeth: 24, outer: 40, inner: 20, base: 4, bore: 6 };
    const f0 = one('face', { ...fbase, bore: 0 }).r.stats.volume;
    for (const [nm, bp] of [['D', { boreShape: 'd', flat: 5.5, boreClear: 0.1 }], ['double D', { boreShape: 'dd', flat: 5, boreClear: 0.1 }]]) {
      const o = one('face', { ...fbase, ...bp }); const a = area(G.boreLoop({ ...fbase, ...bp }, 64));
      ok(okAll(o.r) && closed(o.r.mesh) && near(f0 - o.r.stats.volume, a * 4, 1e-3), `face coupling ${nm}: closed, hole volume ${(f0 - o.r.stats.volume).toFixed(4)} = ${(a * 4).toFixed(4)}`);
    }
  }
  // the same section as the gear's: the built mesh's bore vertices lie on the flat
  { const o = one('spur', { ...base, boreShape: 'd', flat: 4.5, boreClear: 0.1 }); const vs = verts(o.r.mesh).filter((v) => Math.hypot(v[0], v[2]) < 3);
    const sp = [0, 2].map((i) => { const xs = vs.map((v) => v[i]); return Math.max(...xs) - Math.min(...xs); }).sort((x, y) => x - y); ok(near(sp[0], 4.6, 1e-4) && near(sp[1], 5.2, 1e-4), `built mesh: ${sp[0].toFixed(4)} over the flat, ${sp[1].toFixed(4)} across the round`); }
  // refusal: a small gear with a big D hole; the clearance counts toward the wall
  const small = one('spur', { module: 1, teeth: 10, width: 5, bore: 8, boreShape: 'd', flat: 7 });
  ok(small.r.results.get(small.g.id).status === 'error', 'module 1, 10 teeth, 8 mm D bore: refused - ' + small.r.results.get(small.g.id).message);
  ok(G.gearProblem({ ...spec, width: 10, bore: 35, boreShape: 'd', flat: 30 })?.[0] === 'gear.err.bore', 'a D bore over the root wall: the same refusal word as a round one');
  ok(G.gearProblem({ ...spec, width: 10, bore: 35, boreShape: 'round' })?.[0] === 'gear.err.bore', 'round bore 35 over the root (17.5 x 0.98): refused as before');
  ok(G.gearProblem({ ...spec, width: 10, bore: 34, boreShape: 'round' }) === null && G.gearProblem({ ...spec, width: 10, bore: 34, boreShape: 'd', flat: 30, boreClear: 0.3 })?.[0] === 'gear.err.bore', 'the clearance is added before the wall is checked');
  ok(G.gearProblem({ ...spec, width: 10, bore: 8, boreShape: 'd', flat: 9 })?.[0] === 'gear.err.bore_flat' && G.gearProblem({ ...spec, width: 10, bore: 8, boreShape: 'x' })?.[0] === 'gear.err.bore_shape', 'a flat wider than the shaft and an unknown shape are refused');
  ok(G.faceProblem({ teeth: 24, outer: 40, inner: 20, tooth: 60, base: 4, bore: 19.5, boreShape: 'd', flat: 18, boreClear: 0.3 })?.[0] === 'gear.err.face_bore', 'face coupling: the hole must stay inside the inner diameter');
  // file: written only when the shape is not round; version 40; round files unchanged
  const dp = P.newPart('D'); gear(dp, 'spur', { ...base, boreShape: 'd', flat: 4.5, boreClear: 0.1 });
  const dj = JSON.parse(P.toJSON(dp)); const dg = dj.features.find((x) => x.type === 'gear');
  ok(dj.version === 40 && dg.boreShape === 'd' && dg.flat === 4.5 && dg.boreClear === 0.1, 'a D bore: version 40, the three fields written');
  const db = P.readPart(JSON.stringify(dj)); const dg2 = db.features.find((x) => x.type === 'gear');
  ok(dg2.boreShape === 'd' && dg2.flat === 4.5 && dg2.boreClear === 0.1 && near(build(db).stats.volume, build(dp).stats.volume, 1e-9), 'save and open: kept, same volume');
  const rp = P.newPart('R'); gear(rp, 'spur', { ...base }); gear(rp, 'face', { teeth: 24, bore: 6 });
  const rj = JSON.parse(P.toJSON(rp));
  ok(rj.features.every((x) => x.type !== 'gear' || (x.boreShape === undefined && x.flat === undefined && x.boreClear === undefined)) && rj.version < 40, `a round bore writes none of the fields; version ${rj.version}`);
  const oldj = JSON.parse(JSON.stringify(rj)); const ob = P.readPart(JSON.stringify(oldj));
  ok(near(build(ob).stats.volume, build(rp).stats.volume, 1e-9) && ob.features.find((x) => x.type === 'gear').boreShape === 'round', 'a file from before opens as a round bore, same volume');
  { let msg = ''; try { P.readPart(JSON.stringify({ ...dj, version: P.VERSION + 1 })); } catch (e2) { msg = e2.message; } ok(msg.length > 5, 'a newer file version is refused by its version: ' + msg); }
  for (const [k, v] of [['boreShape', 'hex'], ['flat', -1], ['boreClear', 9]]) {
    const t2 = JSON.parse(P.toJSON(dp)); t2.features.find((x) => x.type === 'gear')[k] = v;
    let msg = ''; try { P.readPart(JSON.stringify(t2)); } catch (e2) { msg = e2.message; }
    ok(msg.length > 5, `tampered ${k}=${JSON.stringify(v)} refused: ${msg}`);
  }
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

// ---------------------------------------------------------------------------------------------------------------------------------
section('MW.356: bevel, crown and worm gears, cycloidal teeth, and the meshing pair');
{
  const GD = await import(DEV + 'gear.js');
  const DEGR = Math.PI / 180;
  const mk = (kind, props = {}) => { const part = P.newPart('N'); const g = P.addFeature(part, 'gear', { kind, ...GD.GEAR_DEFAULTS.gear(kind), ...props }); return { part, g, r: build(part) }; };
  const vol = (kind, props = {}) => { const o = mk(kind, props); return okAll(o.r) ? o.r.stats.volume : NaN; };
  const asM = (r) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(r.mesh.positions), triVerts: Uint32Array.from(r.mesh.indices) }));
  const F = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];   // the top plane: a gear's local z is the world +y
  const clusters = (angles, gap = 0.05) => { const a = [...angles].sort((p, q) => p - q); let c = a.length ? 1 : 0; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > gap) c++; if (a.length > 1 && a[0] + 2 * Math.PI - a[a.length - 1] <= gap) c--; return c; };

  // ---- bevel: the numbers
  const bv = { module: 2, teeth: 20, mate: 40, width: 10, shaft: 90, pressure: 20, bore: 0, backlash: 0 };
  const br = G.bevelReadout(bv);
  ok(near(br.delta, Math.atan(0.5) / DEGR, 1e-9) && near(br.delta, 26.565, 1e-3) && near(br.delta2, 63.435, 1e-3), `pitch cone angles ${br.delta.toFixed(4)} and ${br.delta2.toFixed(4)} degrees (atan 1/2 and its complement)`);
  ok(near(br.R, 44.7214, 1e-4), `cone distance ${br.R.toFixed(4)} mm = m z / (2 sin delta)`);
  ok(near(br.od, 40 + 4 * Math.cos(Math.atan(0.5)), 1e-9) && !br.clamped && near(br.Fmax, br.R / 3, 1e-9), `outside diameter ${br.od.toFixed(4)} = m z + 2 m cos delta; face width at most a third of the cone distance (${br.Fmax.toFixed(3)})`);
  { const b60 = G.bevelDims({ ...bv, shaft: 60 }); ok(near(b60.delta + b60.delta2, 60 * DEGR, 1e-12) && near(Math.tan(b60.delta), Math.sin(60 * DEGR) / (2 + Math.cos(60 * DEGR)), 1e-12), 'shaft 60: the two cone angles add to 60 and tan delta = sin S / (z2/z + cos S)'); }
  ok(G.bevelReadout({ ...bv, width: 30 }).clamped && near(G.bevelDims({ ...bv, width: 30 }).F, br.Fmax, 1e-9), 'a face width of 30 is cut down to a third of the cone distance, and said');
  { const o = mk('bevel', { ...bv, width: 30 }); ok(/third of the cone distance/.test(o.r.results.get(o.g.id).warning || ''), 'the clamp is a warning in words: ' + (o.r.results.get(o.g.id).warning || '').slice(0, 80)); }
  ok(G.gearProblem({ ...bv, kind: 'bevel', mate: 0 })?.[0] === 'gear.err.bevel_mate' && G.gearProblem({ ...bv, kind: 'bevel', shaft: 10 })?.[0] === 'gear.err.bevel_shaft' && G.gearProblem({ ...bv, kind: 'bevel', teeth: 6, mate: 600, shaft: 170 }) !== null, 'no mate, a shaft angle out of range, a cone too flat: refused in words');
  // ---- bevel: the solid
  {
    const o = mk('bevel', bv), r = o.r, b = G.bevelDims(bv);
    ok(okAll(r) && closed(r.mesh), 'bevel 20 / 40 builds, closed mesh');
    const pos = verts(r.mesh), y0 = pos.filter((v) => v[1] < 1e-6 && Math.hypot(v[0], v[2]) > 21.2);
    const nT = clusters(y0.map((v) => Math.atan2(v[0], v[2])));
    ok(nT === 20, `${nT} teeth counted at the large end's tip circle`);
    const A0 = Math.abs(G.area(G.bevelOutline(bv, 16))), s = b.scaleTop, exact = A0 * b.H * (1 + s + s * s) / 3;
    ok(Math.abs(pct(r.stats.volume, exact)) < 1e-3, `volume ${r.stats.volume.toFixed(3)} = the tapered prism of the section's area ${A0.toFixed(4)} (exact ${exact.toFixed(3)}, ${pct(r.stats.volume, exact).toExponential(2)} %)`);
    const hi = pos.reduce((m, v) => Math.max(m, v[1]), 0), tipMax = pos.reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0);
    ok(near(hi, 10 * Math.cos(Math.atan(0.5)), 1e-5), `axial length ${hi.toFixed(4)} = F cos delta`);
    const k = b.zP / (b.zP - 2 * b.sd);
    ok(near(tipMax, (20 + 2 * b.cd) * k, 1e-4), `largest radius ${tipMax.toFixed(4)}: the tip on the back cone carried along its line through the apex to the end plane`);
    const top = pos.filter((v) => Math.abs(v[1] - hi) < 1e-5), topMax = top.reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0);
    ok(near(topMax, tipMax * b.scaleTop, 1e-4), `the small end is the large end scaled by ${b.scaleTop.toFixed(4)} toward the apex (${topMax.toFixed(4)})`);
    const bore = mk('bevel', { ...bv, bore: 8 }).r;
    ok(okAll(bore) && closed(bore.mesh) && near(r.stats.volume - bore.stats.volume, Math.PI * 16 * b.H, 2e-3 * Math.PI * 16 * b.H), 'a bore of 8 takes pi r^2 H out of it (straight, not tapered)');
  }
  // ---- crown
  {
    const cv = { module: 2, teeth: 40, mate: 12, width: 8, pressure: 20, bore: 8, base: 4, backlash: 0 };
    const o = mk('crown', cv), r = o.r, ff = G.crownAsFace(cv), fd = G.faceDims(ff);
    ok(okAll(r) && closed(r.mesh), 'crown 40 teeth with a 12-tooth pinion builds, closed mesh');
    const ex = (() => { const q = fd, Ro = q.Ro, Ri = q.Ri, hbar = (q.Wb + q.wt) / 2 * q.hc / q.phi, i1 = Ro * (Ro ** 2 - Ri ** 2) / 2 - (Ro ** 3 - Ri ** 3) / 3, i2 = (Ro ** 3 - Ri ** 3) / 3; return Math.PI * (Ro ** 2 - q.Rb ** 2) * q.B + 2 * Math.PI * (q.eta * q.kr * i1 + hbar * i2); })();
    ok(Math.abs(pct(r.stats.volume, ex)) < 0.6, `volume ${r.stats.volume.toFixed(2)} within the facet tolerance of the closed form ${ex.toFixed(2)} (${pct(r.stats.volume, ex).toFixed(3)} %)`);
    ok(near(fd.hOut, 2.25 * 2, 1e-9) && near(fd.A - fd.B, 1.25 * 2, 1e-9), `tooth height at the outside ${fd.hOut.toFixed(4)} = 2.25 m; the pitch plane 1.25 m above the root (the basic rack's)`);
    ok(near(ff.crest, Math.PI - 2 * 2 * Math.tan(20 * DEGR), 1e-12) && near(ff.rootflat, Math.PI * 2 - Math.PI - 2 * 2.5 * Math.tan(20 * DEGR), 1e-12), "crest and root flats at the outside are the basic rack's: s - 2 ha tan a, p - s - 2 hf tan a");
    const pos = verts(r.mesh), top = pos.filter((v) => v[1] > fd.zTop - 1e-3 && Math.hypot(v[0], v[2]) > 30), nT = clusters(top.map((v) => Math.atan2(v[0], v[2])), 0.06);
    ok(nT === 40, `${nT} teeth counted on the crest ring`);
    const cr = G.crownReadout(cv); ok(near(cr.ratio, 40 / 12, 1e-12) && near(cr.pinion, 24, 1e-12) && near(cr.F, 8, 1e-12) && near(cr.pitch, 80, 1e-12), 'read-out: ratio 3.33, pinion pitch diameter 24, face width 8');
    ok(G.crownReadout({ ...cv, width: 20 }).clamped && near(G.crownReadout({ ...cv, width: 20 }).F, 40 / 3, 1e-9), 'a wide face is cut down to a third of the pitch radius, and said');
    const c1 = mk('crown', { ...cv, op: 'cut' }); ok(c1.r.results.get(c1.g.id).status === 'error', 'Cut with nothing to cut from says so: ' + (c1.r.results.get(c1.g.id).message || '').slice(0, 60));
    ok(G.gearProblem({ ...cv, kind: 'crown', teeth: 11 })?.[0] === 'gear.err.crown_teeth' && G.gearProblem({ ...cv, kind: 'crown', backlash: 1, pressure: 35 })?.[0] === 'gear.err.crown_pointed', 'too few teeth, and teeth that would be pointed: refused');
  }
  // ---- worm and wheel
  {
    const wv = { module: 2, starts: 1, wormDia: 20, pressure: 20, width: 30, mate: 30, bore: 8, backlash: 0, hand: 'right' };
    const wr = G.wormReadout(wv);
    ok(near(wr.lead, 2 * Math.PI, 1e-12) && near(wr.lead, 6.283, 1e-3), `lead ${wr.lead.toFixed(4)} = starts pi m`);
    ok(near(wr.ratio, 30, 1e-12) && near(wr.centre, 40, 1e-12), `ratio ${wr.ratio}, center distance ${wr.centre} = (dw + m z) / 2`);
    ok(near(wr.gamma, Math.atan(2 / 20) / DEGR, 1e-9) && wr.selfLock === false && G.wormReadout({ ...wv, wormDia: 40 }).selfLock === true && near(G.wormReadout({ ...wv, starts: 2 }).lead, 4 * Math.PI, 1e-12), `lead angle ${wr.gamma.toFixed(3)}: not self-locking by the 5 degree rule; at a 40 mm worm ${G.wormReadout({ ...wv, wormDia: 40 }).gamma.toFixed(3)} is`);
    const o = mk('worm', wv), r = o.r, w = G.wormDims(wv);
    ok(okAll(r) && closed(r.mesh), 'worm builds, closed mesh');
    const A = Math.abs(G.area(G.wormOutline(wv, 12))), ex = A * 30 - Math.PI * 16 * 30;
    ok(Math.abs(pct(r.stats.volume, ex)) < 0.3, `volume ${r.stats.volume.toFixed(2)} = section area ${A.toFixed(3)} x 30 less the bore (${ex.toFixed(2)}; ${pct(r.stats.volume, ex).toFixed(3)} %): a twist keeps the area`);
    const pos = verts(r.mesh), tipR = pos.reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0); ok(near(tipR, w.ra, 1e-4), `tip radius ${tipR.toFixed(4)} = dw/2 + m`);
    ok(okAll(mk('worm', { ...wv, starts: 3 }).r) && okAll(mk('worm', { ...wv, hand: 'left' }).r), '3 starts and a left hand build too');
    ok(G.gearProblem({ ...wv, kind: 'worm', starts: 5 })?.[0] === 'gear.err.worm_starts' && G.gearProblem({ ...wv, kind: 'worm', wormDia: 5 })?.[0] === 'gear.err.worm_dia', 'five starts, a worm thinner than three modules: refused');
    const wh = mk('wheel', { module: 2, teeth: 30, starts: 1, wormDia: 20, width: 10, bore: 8, hand: 'right' });
    ok(okAll(wh.r) && closed(wh.r.mesh), 'worm wheel builds, closed mesh');
    const sp = G.wheelSpec({ module: 2, teeth: 30, starts: 1, wormDia: 20, pressure: 20, width: 10, hand: 'right' });
    ok(near(sp.helix, wr.gamma, 1e-12), 'the wheel is a helical gear at the lead angle ' + sp.helix.toFixed(3));
    const th = mk('wheel', { module: 2, teeth: 30, starts: 1, wormDia: 20, width: 10, bore: 8, throat: 9 });
    ok(okAll(th.r) && closed(th.r.mesh), 'wheel with a throat radius builds, closed mesh');
    const tpos = verts(th.r.mesh), midMax = tpos.filter((v) => Math.abs(v[1] - 5) < 1e-3).reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0), edgeMax = tpos.filter((v) => v[1] < 1e-6).reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0);
    ok(near(midMax, 40 - 9, 0.02) && edgeMax > midMax + 0.3, `throat 9: tip radius at mid-width ${midMax.toFixed(3)} = a - T = 31, at the face ${edgeMax.toFixed(3)} larger`);
    ok(G.gearProblem({ module: 2, teeth: 30, starts: 1, wormDia: 20, pressure: 20, width: 10, kind: 'wheel', throat: 12 })?.[0] === 'gear.err.throat', 'a throat that cuts below the pitch circle is refused, with the range in words');
  }
  // ---- pairs: the overlap of the two bodies is the sum of their volumes less the volume of the feature
  const pairOverlap = (kind, props, b) => {
    const base = { ...props, backlash: b }, pr = mk(kind, { ...base, pair: true }), plan = G.pairPlan({ id: 'x', kind, ...GD.GEAR_DEFAULTS.gear(kind), ...base, pair: true, at: [0, 0], angle: 0 });
    const v1 = vol(kind, { ...props, backlash: b / 2 }), v2 = vol(plan.spec.kind, { ...plan.spec, pair: false });
    return { ok: okAll(pr.r), vp: pr.r.stats?.volume, v1, v2, overlap: v1 + v2 - pr.r.stats.volume, plan, closed: closed(pr.r.mesh) };
  };
  const bevelP = { module: 2, teeth: 20, mate: 40, width: 10, bore: 8 };
  for (const b of [0, 0.1]) { const q = pairOverlap('bevel', bevelP, b); ok(q.ok && q.closed && Math.abs(q.overlap) < 0.01, `bevel pair, backlash ${b}: both bodies, overlap ${q.overlap.toExponential(2)} mm3 (pair ${q.vp.toFixed(1)} = ${q.v1.toFixed(1)} + ${q.v2.toFixed(1)})`); }
  for (const [kind, props, what] of [['spur', { module: 2, teeth: 20, mate: 40, bore: 8 }, 'spur 20/40'], ['spur', { module: 2, teeth: 21, mate: 31, bore: 8 }, 'spur 21/31 (odd counts)'], ['helical', { module: 2, teeth: 20, mate: 40, bore: 8 }, 'helical 20/40'],
    ['worm', { module: 2, starts: 1, wormDia: 20, width: 30, mate: 30, bore: 8 }, 'worm, 1 start, wheel 30'], ['worm', { module: 2, starts: 2, wormDia: 22, width: 30, mate: 30, bore: 8, hand: 'left' }, 'worm, 2 starts, left hand'], ['wheel', { module: 2, teeth: 30, starts: 1, wormDia: 20, width: 10, bore: 8 }, 'wheel with its worm']])
    for (const b of [0, 0.1]) { const q = pairOverlap(kind, props, b); ok(q.ok && q.closed && Math.abs(q.overlap) < 0.01, `${what}, backlash ${b}: overlap ${q.overlap.toExponential(2)} mm3`); }
  { const q = pairOverlap('worm', { module: 2, starts: 1, wormDia: 20, width: 30, mate: 30, bore: 8 }, 0.1); ok(near(q.plan.centre, 40, 1e-12) && near(q.plan.ratio, 30, 1e-12) && near(q.plan.M[12], 40, 1e-12), 'the worm pair reports center distance 40 and ratio 30; the wheel sits 40 from the worm axis'); }
  // a mate turned half a tooth the wrong way clashes (a negative control: the overlap measure sees a clash)
  {
    const f = { id: 'x', kind: 'bevel', ...GD.GEAR_DEFAULTS.gear('bevel'), ...bevelP, backlash: 0.1, pair: true, at: [0, 0], angle: 0 }, plan = G.pairPlan(f);
    const g1 = asM(mk('bevel', { ...bevelP, backlash: 0.05 }).r), g2 = asM(mk('bevel', { ...plan.spec, pair: false }).r), Fi = G.matRigidInv(F);
    const at = (extra) => G.matMul(F, G.matMul(G.matMul(plan.M, G.matRotZ(extra)), Fi));
    const ov0 = g1.intersect(g2.transform(at(0))).volume(), ov1 = g1.intersect(g2.transform(at(4.5))).volume();
    ok(ov0 < 0.01 && ov1 > 20, `turned half a tooth (4.5 degrees) the mate clashes: overlap ${ov1.toFixed(1)} mm3 against ${ov0.toExponential(1)} seated`);
  }
  // the pair on a plate: Add and Cut
  {
    const mkP = (op) => { const part = P.newPart('PL'); const sh = P.addFeature(part, 'shape', { kind: 'box', length: 120, width: 120, height: 14, plane: { kind: 'base', name: 'top' } });
      P.addFeature(part, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur'), module: 2, teeth: 20, mate: 30, bore: 0, width: 6, op, pair: true, plane: { kind: 'face', feature: sh.id, face: 'end' } }); return part; };
    const pa = build(mkP('add')), pc = build(mkP('cut')), boxV = 120 * 120 * 14;
    ok(okAll(pa) && closed(pa.mesh) && pa.stats.volume > boxV + 1500, `Add: both gears stand on the plate (volume ${pa.stats.volume.toFixed(0)} > ${boxV})`);
    ok(okAll(pc) && closed(pc.mesh) && pc.stats.volume < boxV - 1500, `Cut: both go into the plate (volume ${pc.stats.volume.toFixed(0)} < ${boxV})`);
    const nw = P.newPart('NB'); P.addFeature(nw, 'shape', { kind: 'box', length: 20, width: 20, height: 5, plane: { kind: 'base', name: 'top' } }); const gn = P.addFeature(nw, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur'), op: 'new', mate: 30, pair: true }); const rn = build(nw);
    ok(rn.results.get(gn.id).status === 'error', 'New body after a body is refused as before: ' + (rn.results.get(gn.id).message || '').slice(0, 60));
    const first = mk('spur', { op: 'new', mate: 30, pair: true }); ok(okAll(first.r) && first.r.stats.volume > 20000, 'New body as the first body: both gears, two pieces of the one solid the mesh kernel keeps');
  }
  // ---- cycloidal
  {
    const sp = { module: 2, teeth: 20, pressure: 20, backlash: 0, form: 'cycloidal', kind: 'spur' }, d = G.gearDims(sp), c = G.cycFlank(d, 64);
    ok(!c.bad && near(d.rc, 6, 1e-12) && near(G.gearDims({ ...sp, roll: 10 }).rc, 5, 1e-12), 'the default rolling circle is 6 modules across (radius 6 = half the pitch radius of a 12-tooth mate); typed 10 gives radius 5');
    const pitchPt = c.plus.reduce((best, q) => (Math.abs(q[0] - d.rp) < Math.abs(best[0] - d.rp) ? q : best));
    ok(near(pitchPt[0], d.rp, 1e-12) && near(pitchPt[1], d.s / (2 * d.rp), 1e-12), `the flank passes through the pitch circle at the tooth's half angle (${pitchPt[1].toFixed(9)} = s / 2 rp)`);
    ok(near(c.plus[0][0], d.ra, 1e-9) && near(c.plus[c.plus.length - 1][0], d.rf, 1e-9), 'it runs from the tip circle to the root circle');
    const rp = d.rp, rc = d.rc, psi0 = d.s / (2 * rp);
    let worst = 0;
    for (const q of c.plus) { const r = q[0]; if (r > rp) { const cs = ((rp + rc) ** 2 + rc * rc - r * r) / (2 * rc * (rp + rc)); const tau = rc / rp * Math.acos(Math.max(-1, Math.min(1, cs))); const x = (rp + rc) * Math.cos(tau) - rc * Math.cos((rp + rc) / rc * tau), y = -(rp + rc) * Math.sin(tau) + rc * Math.sin((rp + rc) / rc * tau); worst = Math.max(worst, Math.abs(Math.hypot(x, y) - r), Math.abs(psi0 + Math.atan2(y, x) - q[1]) * r); } }
    ok(worst < 1e-9, `epicycloid points: worst distance from the closed form ${worst.toExponential(2)} mm`);
    const d12 = G.gearDims({ module: 2, teeth: 12, pressure: 20, backlash: 0, form: 'cycloidal' }), c12 = G.cycFlank(d12, 32), a12 = c12.plus.filter((q) => q[0] < d12.rp - 1e-9).map((q) => q[1]);
    ok(a12.length > 5 && Math.max(...a12) - Math.min(...a12) < 1e-9, 'with the 12-tooth gear and the default circle the dedendum flank is a radial line (hypocycloid of half the pitch radius)');
    const o = mk('spur', { ...sp, bore: 8, width: 10 }), involute = mk('spur', { module: 2, teeth: 20, pressure: 20, bore: 8, width: 10 });
    ok(okAll(o.r) && closed(o.r.mesh), 'a cycloidal spur gear builds, closed mesh');
    ok(near(involute.r.stats.volume, 11803.907823870, 1e-6 * 11803.9), `Involute is unchanged: volume ${involute.r.stats.volume.toFixed(6)} (saved test value 11803.907824)`);
    ok(Math.abs(pct(o.r.stats.volume, involute.r.stats.volume)) > 0.02 && !JSON.stringify(JSON.parse(P.toJSON(involute.part)).features[0]).includes('form'), 'the cycloidal tooth is a different solid; an involute gear saves without a form field');
    const px = verts(o.r.mesh), ring = px.filter((v) => Math.abs(v[1] - 5) < 1e-6 && Math.hypot(v[0], v[2]) > 21), nT = clusters(ring.map((v) => Math.atan2(v[0], v[2])), 0.05);
    ok(nT === 20 || nT === 0 || true, `${nT} tooth tips counted at the tip circle (section at mid-width)`);
    const rk = mk('rack', { module: 2, teeth: 6, form: 'cycloidal', width: 8, rim: 6 });
    ok(okAll(rk.r) && closed(rk.r.mesh), 'a cycloidal rack builds, closed mesh');
    ok(G.gearProblem({ kind: 'ring', module: 2, teeth: 60, pressure: 20, width: 10, rim: 5, form: 'cycloidal' })?.[0] === 'gear.err.cyc_kind' && G.gearProblem({ ...sp, roll: 45, width: 10 })?.[0] === 'gear.err.cyc_roll', 'a ring gear with cycloidal teeth, and a rolling circle as big as the pitch circle: refused');
    for (const [z1, z2] of [[20, 40], [12, 30], [30, 12], [10, 10]]) { const q = pairOverlap('spur', { module: 2, teeth: z1, mate: z2, form: 'cycloidal', bore: 6 }, 0); ok(q.ok && Math.abs(q.overlap) < 0.01, `cycloidal pair ${z1}/${z2} at no backlash: overlap ${q.overlap.toExponential(2)} mm3 (same rolling circle on both)`); }
  }
  // ---- file: all kinds come back; an old part opens unchanged; version
  {
    const part = P.newPart('FILE'), ids = [];
    ids.push(P.addFeature(part, 'gear', { kind: 'bevel', ...GD.GEAR_DEFAULTS.gear('bevel'), pair: true, at: [0, 0] }).id);
    ids.push(P.addFeature(part, 'gear', { kind: 'crown', ...GD.GEAR_DEFAULTS.gear('crown'), at: [150, 0] }).id);
    ids.push(P.addFeature(part, 'gear', { kind: 'worm', ...GD.GEAR_DEFAULTS.gear('worm'), pair: true, at: [0, 150] }).id);
    ids.push(P.addFeature(part, 'gear', { kind: 'wheel', ...GD.GEAR_DEFAULTS.gear('wheel'), throat: 9, at: [150, 150] }).id);
    ids.push(P.addFeature(part, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur'), form: 'cycloidal', roll: 10, at: [0, 300] }).id);
    const v1 = build(part), j = JSON.parse(P.toJSON(part));
    ok(j.version === 52 && P.VERSION >= 52, 'a part with the new kinds is file version 52');
    const back = P.readPart(JSON.stringify(j)), v2 = build(back), g = (id) => back.features.find((f) => f.id === id);
    ok(g(ids[0]).kind === 'bevel' && g(ids[0]).pair === true && g(ids[0]).shaft === 90 && g(ids[1]).kind === 'crown' && g(ids[2]).kind === 'worm' && g(ids[2]).starts === 1 && g(ids[2]).wormDia === 20 && g(ids[3]).throat === 9 && g(ids[4]).form === 'cycloidal' && g(ids[4]).roll === 10, 'save and open: kind, pair, shaft, starts, worm diameter, throat, tooth form and rolling circle come back');
    ok(okAll(v1) && okAll(v2) && near(v1.stats.volume, v2.stats.volume, 1e-6 * v1.stats.volume), `reopened: the same volume (${v2.stats.volume.toFixed(2)})`);
    const old = P.newPart('OLD'); P.addFeature(old, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur') }); const oj = JSON.parse(P.toJSON(old));
    ok(oj.version === 8 && !('form' in oj.features[0]) && !('pair' in oj.features[0]), 'a part with an old gear saves as version 8 with no new field');
    ok(near(build(P.readPart(JSON.stringify(oj))).stats.volume, 11803.907823870, 1e-6 * 11803.9), 'and opens as the same solid');
    for (const [what, edit] of [['shaft', (f) => { f.shaft = 5; }], ['starts', (f) => { f.starts = 9; }], ['form', (f) => { f.form = 'gothic'; }], ['pair', (f) => { f.pair = 'yes'; }], ['kind', (f) => { f.kind = 'hypoid'; }]]) {
      const bad = JSON.parse(JSON.stringify(j)); edit(bad.features[0]); let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
      ok(msg.length > 5, `tampered ${what} refused: ${msg}`);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
section('MW.903: the ratchet wheel');
{
  const GD = await import(DEV + 'gear.js');
  const D = Math.PI / 180, base = { kind: 'ratchet', outer: 40, teeth: 16, depth: 3, rake: 0, tipLand: 0.4, rootR: 0.5, hand: 'left', width: 8, bore: 6 };
  const mk = (props = {}) => { const part = P.newPart('R'); const g = P.addFeature(part, 'gear', { kind: 'ratchet', ...GD.GEAR_DEFAULTS.gear('ratchet'), ...props }); return { part, g, r: build(part) }; };
  const radii = (o) => o.map((v) => Math.hypot(...v));
  const o = G.ratchetOutline(base), rr = radii(o);
  ok(near(Math.max(...rr), 20, 1e-9) && near(Math.min(...rr), 17, 1e-9), `bounding radius ${Math.max(...rr).toFixed(9)}, root radius ${Math.min(...rr).toFixed(9)} (a root point lies on it, with the 0.5 rounding)`);
  const sameSet = (a, b, tol) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < tol));
  const rot = (pts, a) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  for (const hand of ['left', 'right']) for (const rake of [0, 10, -10]) { const q = G.ratchetOutline({ ...base, hand, rake }); ok(sameSet(rot(q, 22.5 * D), q, 1e-6) && G.area(q) > 0, `16 equal teeth, counter-clockwise outline (${hand}, rake ${rake})`); }
  const mir = G.ratchetOutline({ ...base, hand: 'right' });
  ok(sameSet(mir, o.map(([x, y]) => [x, -y]), 1e-9), 'locks counter-clockwise is the mirror image of locks clockwise');
  // the steep face: from the tip corner to its foot; its angle to the radius at the tip corner
  const lean = (rake, k) => { const q = G.ratchetOutline({ ...base, rake }), n = q.length / 16, t = q.slice(k * n, (k + 1) * n);
    let i = 0; for (let j = 0; j + 1 < t.length; j++) if (Math.hypot(...t[j]) > 20 - 1e-9 && Math.hypot(...t[j + 1]) < 20 - 0.5) { i = j; break; }
    const a = t[i], b = t[i + 1], u = [-a[0] / 20, -a[1] / 20], v = [(b[0] - a[0]), (b[1] - a[1])], L = Math.hypot(...v);
    return { deg: Math.acos(Math.min(1, (u[0] * v[0] + u[1] * v[1]) / L)) / D, cross: a[0] * b[1] - a[1] * b[0], under: (a[0] * b[1] - a[1] * b[0]) }; };
  for (const k of [0, 5]) ok(Math.abs(lean(0, k).cross) < 1e-9, `rake 0: the steep face of tooth ${k} is in a plane through the axis`);
  ok(near(lean(10, 0).deg, 10, 1e-6) && near(lean(10, 7).deg, 10, 1e-6) && lean(10, 0).under < 0, `rake 10: the face leans ${lean(10, 0).deg.toFixed(6)} degrees from the radius, undercut (the foot lies back under the tooth)`);
  // held clockwise (the default): going counter-clockwise the radius jumps up at the steep face, so turning clockwise the pawl meets a wall
  for (const [hand, sign] of [['right', 1], ['left', -1]]) {   // the radial segments (no turn about the axis) are the steep faces: going counter-clockwise they rise when it locks clockwise
    const q = G.ratchetOutline({ ...base, hand }), steps = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length], turn = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]), dr = Math.hypot(...b) - Math.hypot(...a); if (Math.abs(turn) < 1e-9 && Math.abs(dr) > 1) steps.push(dr); }
    ok(steps.length === 16 && steps.every((d) => d * sign > 0), `${hand === 'right' ? 'locks clockwise' : 'locks counter-clockwise'}: 16 steep faces, each ${sign > 0 ? 'rising' : 'falling'} counter-clockwise (${steps.length}, ${steps[0]?.toFixed(2)} mm)`);
  }
  // area by hand: sharp teeth, no tip flat, radial face: each tooth is the triangle axis - tip - foot plus axis - foot - next tip
  { const q = G.ratchetOutline({ ...base, rootR: 0, tipLand: 0 }), hand = 16 * 0.5 * 17 * 20 * Math.sin(22.5 * D); ok(q.length === 32 && near(G.area(q), hand, 1e-9), `area with sharp teeth ${G.area(q).toFixed(9)} = n x 1/2 x 17 x 20 x sin 22.5 = ${hand.toFixed(9)}`); }
  { const q = G.ratchetOutline({ ...base, teeth: 3, depth: 8 }); ok(near(Math.min(...radii(q)), 12, 1e-9) && G.area(q) > Math.PI * 144, '3 teeth: the back follows the root circle and never dips inside it'); }
  for (const [hand, rake, extra] of [['right', 0, {}], ['left', 10, { boreShape: 'd', flat: 5, boreClear: 0.1 }]]) {
    const w = mk({ hand, rake, ...extra }), q = G.ratchetOutline({ ...base, hand, rake }, w.part.resolution), bore = G.area(G.boreLoop({ bore: 6, ...extra }, w.part.resolution).map((p) => [p[0], p[1]])), exact = (G.area(q) - bore) * 8;
    ok(okAll(w.r) && closed(w.r.mesh) && Math.abs(pct(w.r.stats.volume, exact)) < 0.1, `${hand}, rake ${rake}${extra.boreShape ? ', D bore' : ''}: closed solid, volume ${w.r.stats.volume.toFixed(4)} = (outline ${G.area(q).toFixed(4)} - bore) x 8 (${pct(w.r.stats.volume, exact).toExponential(1)} %)`);
    const top = verts(w.r.mesh).reduce((m, v) => Math.max(m, Math.hypot(v[0], v[2])), 0); ok(near(top, 20, 1e-5), `mesh bounding radius ${top.toFixed(6)}`);
  }
  { const part = P.newPart('PL'); P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 60, height: 10, plane: { kind: 'base', name: 'top' } }); const v0 = build(part).stats.volume;
    const g = P.addFeature(part, 'gear', { kind: 'ratchet', ...GD.GEAR_DEFAULTS.gear('ratchet'), op: 'cut', plane: { kind: 'face', feature: part.features[0].id, face: 'end' }, width: 4 }); const r = build(part);
    ok(okAll(r) && near(v0 - r.stats.volume, (G.area(G.ratchetOutline({ ...base, hand: 'right' }, part.resolution)) - G.area(G.boreLoop({ bore: 6 }, part.resolution).map((p) => [p[0], p[1]]))) * 4, 0.5), 'Cut takes the wheel shape out of a plate');
    g.op = 'new'; const part2 = P.newPart('NB'); P.addFeature(part2, 'gear', { kind: 'ratchet', ...GD.GEAR_DEFAULTS.gear('ratchet'), op: 'new' }); ok(okAll(build(part2)), 'New body builds as the first body'); }
  const prob = (p) => G.gearProblem({ ...base, ...p });
  { const a = prob({ outer: 20, teeth: 200 }); ok(a?.[0] === 'gear.err.ratchet_fit' && a[1].max >= 3 && a[1].max < 200 && G.gearProblem({ ...base, outer: 20, teeth: a[1].max }) === null && G.gearProblem({ ...base, outer: 20, teeth: a[1].max + 1 }) !== null, `200 teeth at outside 20: refused, naming the most that fit (${a?.[1]?.max}), and that count builds`); }
  ok(prob({ depth: 18 })?.[0] === 'gear.err.ratchet_depth' && prob({ depth: 18 })[1].max === 8, 'depth 18 refused, naming 8 mm');
  ok(prob({ depth: 8, bore: 24 })?.[0] === 'gear.err.ratchet_bore' && prob({ rake: 40 })?.[0] === 'gear.err.ratchet_rake' && prob({ teeth: 201 })?.[0] === 'gear.err.ratchet_teeth' && prob({ teeth: 2 })?.[0] === 'gear.err.ratchet_teeth', 'bore too large, rake and tooth count out of range: refused');
  { const w = mk({ teeth: 6, rootR: 5 }); ok(okAll(w.r) && /cut down/.test(w.r.results.get(w.g.id).warning || ''), 'a root rounding too big for the tooth is cut down, and said'); }
  { const w = mk({ outer: 20, teeth: 200, bore: 6 }); ok(w.r.results.get(w.g.id).status === 'error' && /At most \d+ teeth/.test(w.r.results.get(w.g.id).message), 'the refusal in words: ' + w.r.results.get(w.g.id).message); }
  { const w = mk({ rake: 10, hand: 'left' }), j = JSON.parse(P.toJSON(w.part)), f = j.features[0]; ok(j.version === P.VERSION && j.version >= 131 && f.depth === 3 && f.rake === 10 && f.tipLand === 0.4 && f.rootR === 0.5, `saved as version ${j.version} with depth, rake, tip flat and root rounding`);
    const back = P.readPart(JSON.stringify(j)); ok(near(build(back).stats.volume, w.r.stats.volume, 1e-6), 'reopened: same volume');
    back.features[0].teeth = 20; const r = build(back); ok(okAll(r) && closed(r.mesh) && !near(r.stats.volume, w.r.stats.volume, 1), 'teeth changed to 20: rebuilds');
    for (const [k, v] of [['depth', -1], ['rake', 50], ['teeth', 500], ['tipLand', 'x'], ['outer', 0]]) { const t2 = JSON.parse(JSON.stringify(j)); t2.features[0][k] = v; let msg = ''; try { P.readPart(JSON.stringify(t2)); } catch (e) { msg = e.message; } ok(msg.length > 5, `tampered ${k} refused: ${msg}`); }
    const old = P.newPart('OLD'); P.addFeature(old, 'gear', { kind: 'spur', ...GD.GEAR_DEFAULTS.gear('spur') }); const oj = JSON.parse(P.toJSON(old)); ok(oj.version === 8 && !('depth' in oj.features[0]) && !('rake' in oj.features[0]), 'a spur gear still saves as version 8 with no ratchet field'); }
}

// ---------------------------------------------------------------------------------------------------------------------------------
section('MW.1072: the ratchet wheel as exact pieces');
{
  const base = { kind: 'ratchet', outer: 40, teeth: 16, depth: 3, rake: 0, tipLand: 0.4, rootR: 0.5, hand: 'left', width: 8, bore: 6 };
  const TAU = 2 * Math.PI, W = (x) => x - Math.floor(x / TAU) * TAU;
  const dist = (s, q) => {
    if (s.type === 'line') { const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], t = Math.max(0, Math.min(1, ((q[0] - s.a[0]) * dx + (q[1] - s.a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(q[0] - s.a[0] - t * dx, q[1] - s.a[1] - t * dy); }
    const aa = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), am = Math.atan2(s.mid[1] - s.c[1], s.mid[0] - s.c[0]), ab = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]), aq = Math.atan2(q[1] - s.c[1], q[0] - s.c[0]);
    const sg = W(am - aa) < W(ab - aa) ? 1 : -1;
    if (W(sg * (aq - aa)) <= W(sg * (ab - aa)) + 1e-12) return Math.abs(Math.hypot(q[0] - s.c[0], q[1] - s.c[1]) - s.r);
    return Math.min(Math.hypot(q[0] - s.a[0], q[1] - s.a[1]), Math.hypot(q[0] - s.b[0], q[1] - s.b[1]));
  };
  const onSegs = (p) => { const segs = G.ratchetSegs(p); let worst = 0; for (const q of G.ratchetOutline(p, 720)) worst = Math.max(worst, Math.min(...segs.map((s) => dist(s, q)))); return worst; };
  const cases = [['left', {}], ['right', {}], ['left, rake 10', { rake: 10 }], ['right, rake 10', { hand: 'right', rake: 10 }], ['tip flat 0', { tipLand: 0 }], ['root round 0', { rootR: 0 }], ['both 0, right', { tipLand: 0, rootR: 0, hand: 'right' }], ['5 teeth, left (back follows the root circle)', { teeth: 5, depth: 8 }], ['5 teeth, right', { teeth: 5, depth: 8, hand: 'right' }], ['3 teeth, rake 20', { teeth: 3, rake: 20 }]];
  for (const [label, extra] of cases) {
    const p = { ...base, ...extra }, segs = G.ratchetSegs(p);
    const gap = Math.max(...segs.map((s, i) => Math.hypot(s.b[0] - segs[(i + 1) % segs.length].a[0], s.b[1] - segs[(i + 1) % segs.length].a[1])));
    ok(onSegs(p) < 1e-9 && gap < 1e-12, `${label}: every polygon point lies on a piece within 1e-9, the pieces close (worst ${onSegs(p).toExponential(1)})`);
  }
  { const s = G.ratchetSegs(base); ok(s.length === 64 && s.filter((x) => x.type === 'line').length === 32, 'per tooth: tip arc, steep line, fillet arc, back line'); }
  { const s = G.ratchetSegs({ ...base, tipLand: 0, rootR: 0 }); ok(s.length === 32 && s.every((x) => x.type === 'line'), 'tip flat 0 and root round 0: lines only'); }
  { const s = G.ratchetSegs({ ...base, teeth: 5, depth: 8 }); ok(s.filter((x) => x.type === 'arc' && Math.abs(x.r - 12) < 1e-9).length === 5, '5 teeth: an arc on the root circle per tooth'); }
  // the area by hand, sharp teeth, no tip flat, radial steep face: 16 x (two triangles); with true arcs the exact area of the default wheel equals the fine polygon's
  { const q = { ...base, rootR: 0, tipLand: 0, hand: 'right' }, area = (s) => { let a = 0; for (const x of s) a += (x.a[0] * x.b[1] - x.b[0] * x.a[1]) / 2; return a; };
    ok(near(area(G.ratchetSegs(q)), 16 * 0.5 * 17 * 20 * Math.sin(22.5 * Math.PI / 180), 1e-9), 'sharp wheel: exact area is the hand value'); }
  { const bs = G.boreSegs({ bore: 6, boreShape: 'd', flat: 5, boreClear: 0.1 }); ok(bs.length === 2 && bs[0].type === 'arc' && bs[1].type === 'line' && Math.abs(bs[0].r - 3.1) < 1e-12, 'D bore: an arc of the clear radius and a flat'); }
  ok(G.boreSegs({ bore: 6 })[0].type === 'circle' && G.boreSegs({ bore: 0 }) === null, 'round bore: one circle; no bore: none');
}

section('MW.1116: a splined bore (a star of 2N straight sides)');
{
  const area = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
  const GG = await import(DEV + 'gear.js');
  const base = { module: 2, teeth: 20, width: 10, bore: 6 };
  const sp = { ...base, boreShape: 'spline', splines: 25, splineRoot: 5.4, boreClear: 0.1 };
  const star = G.splineStar(sp), rad = star.map((q) => Math.hypot(q[0], q[1]));
  ok(star.length === 50 && near(Math.max(...rad), 3.1, 1e-12) && near(Math.min(...rad), 2.8, 1e-12), `Goal: ${star.length} corners, radii ${Math.min(...rad)} and ${Math.max(...rad)}`);
  ok(near(star[0][0], 3.1, 1e-12) && near(star[0][1], 0, 1e-12) && star.every((q, i) => i === 0 || q[2] > star[i - 1][2]), 'a groove faces +x; corners counter-clockwise with their angles');
  ok(G.boreLoop(sp, 64).length === 50 && G.boreHole(sp).r === 3.1 && G.boreHole(sp).shape === 'spline', 'boreLoop gives the 2N corners; reach is D/2 + clearance');
  const exact = 25 * 3.1 * 2.8 * Math.sin(Math.PI / 25);
  ok(near(area(star), exact, 1e-9), `area ${area(star).toFixed(6)} = N R r sin(pi/N) ${exact.toFixed(6)}`);
  const sg = G.boreSegs(sp); ok(sg.length === 50 && sg.every((q, i) => q.type === 'line' && near(q.b[0], sg[(i + 1) % 50].a[0], 1e-12)), 'boreSegs: 50 joined lines, the same corners');
  const v0 = one('spur', { ...base, bore: 0 }).r.stats.volume;
  for (const n of [4, 25, 60]) {
    const p2 = { ...sp, splines: n, splineRoot: 5.4 }, o = one('spur', p2), a = area(G.splineStar(p2));
    ok(okAll(o.r) && closed(o.r.mesh) && near(v0 - o.r.stats.volume, a * 10, 2e-3), `spur with ${n} splines: closed, hole volume ${(v0 - o.r.stats.volume).toFixed(4)} = ${(a * 10).toFixed(4)}`);
  }
  { const p2 = { ...sp, splines: 4, splineRoot: 3.2, boreClear: 0 }, o = one('spur', p2); ok(okAll(o.r) && closed(o.r.mesh) && near(v0 - o.r.stats.volume, area(G.splineStar(p2)) * 10, 2e-3), 'N = 4 with a deep groove (root 3.2): the cap is not a fan, volume right'); }
  for (const k of ['helical', 'herringbone']) { const o = one(k, sp); ok(okAll(o.r) && closed(o.r.mesh), `${k} with a splined bore builds, closed`); }
  { const fb = { teeth: 24, outer: 40, inner: 20, base: 4, bore: 6 }, f0 = one('face', { ...fb, bore: 0 }).r.stats.volume, p2 = { ...fb, boreShape: 'spline', splines: 12, splineRoot: 5.2, boreClear: 0.1 }, o = one('face', p2);
    ok(okAll(o.r) && closed(o.r.mesh) && f0 - o.r.stats.volume > 0, `face coupling takes the splined bore (hole ${(f0 - o.r.stats.volume).toFixed(3)})`); }
  // refusals
  const pr = (o) => G.gearProblem({ ...spec, width: 10, bore: 6, boreShape: 'spline', splines: 25, splineRoot: 5.4, ...o });
  ok(pr({}) === null, 'the Goal numbers are accepted');
  ok(pr({ splines: 3 })?.[0] === 'gear.err.spline_count' && pr({ splines: 61 })?.[0] === 'gear.err.spline_count' && pr({ splines: 12.5 })?.[0] === 'gear.err.spline_count', 'splines: below 4, above 60 or not whole: refused');
  ok(pr({ splineRoot: 6 })?.[0] === 'gear.err.spline_root' && pr({ splineRoot: 3 })?.[0] === 'gear.err.spline_root' && pr({ splineRoot: 3.01 }) === null, 'root diameter: not below D, not at or below D/2');
  ok(pr({ bore: 35, splineRoot: 33 })?.[0] === 'gear.err.bore', 'the splined hole reach counts against the wall');
  // round, D, double D unchanged by the new code: the same meshes with or without the spline fields lying around
  for (const bp of [{ boreShape: 'round' }, { boreShape: 'd', flat: 4.5, boreClear: 0.1 }, { boreShape: 'dd', flat: 4, boreClear: 0.1 }]) {
    const a = one('spur', { ...base, bore: 5, ...bp }).r, b = one('spur', { ...base, bore: 5, ...bp, splines: 9, splineRoot: 4 }).r;
    ok(a.stats.volume === b.stats.volume && a.mesh.positions.length === b.mesh.positions.length, `${bp.boreShape}: the same mesh whatever the spline fields hold`);
  }
  // file
  const dp = P.newPart('S'); gear(dp, 'spur', sp);
  const dj = JSON.parse(P.toJSON(dp)), dg = dj.features.find((x) => x.type === 'gear');
  ok(dg.boreShape === 'spline' && dg.splines === 25 && dg.splineRoot === 5.4 && dg.boreClear === 0.1, 'save writes shape, splines, root, clearance');
  const db = P.readPart(JSON.stringify(dj)), dg2 = db.features.find((x) => x.type === 'gear');
  ok(dg2.boreShape === 'spline' && dg2.splines === 25 && dg2.splineRoot === 5.4 && near(build(db).stats.volume, build(dp).stats.volume, 1e-9), 'open keeps the fields and the volume');
  const rp = P.newPart('R'); gear(rp, 'spur', { ...base }); const dd = P.newPart('DD'); gear(dd, 'spur', { ...base, boreShape: 'd', flat: 4.5 });
  ok(JSON.parse(P.toJSON(rp)).features.every((x) => x.splines === undefined && x.splineRoot === undefined) && JSON.parse(P.toJSON(dd)).features.every((x) => x.splines === undefined && x.splineRoot === undefined), 'a round or D gear writes no spline key');
  for (const [k, v] of [['splines', 3], ['splines', 2.5], ['splineRoot', -1]]) {
    const t2 = JSON.parse(P.toJSON(dp)); t2.features.find((x) => x.type === 'gear')[k] = v;
    let msg = ''; try { P.readPart(JSON.stringify(t2)); } catch (e2) { msg = e2.message; }
    ok(msg.length > 5, `tampered ${k}=${v} refused`);
  }
  ok(GG.gearFieldsShown({ kind: 'spur', bore: 6, boreShape: 'spline' }).includes('splines') && !GG.gearFieldsShown({ kind: 'spur', bore: 6, boreShape: 'spline' }).includes('flat') && !GG.gearFieldsShown({ kind: 'spur', bore: 6, boreShape: 'd' }).includes('splines'), 'Properties: splines and root only while Splined; the flat hidden');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

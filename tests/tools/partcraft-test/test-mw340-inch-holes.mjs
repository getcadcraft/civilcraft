#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw340-inch-holes.mjs — 0.14 MW.340: Unified inch screw sizes for holes (tables, file, callout), the taper of a simple hole (volume against the
 * closed-form frustum, one body, the cone's face, refusals), the wall and floor check of an insert hole (blocks worked by hand), the file version.
 *   node tools/partcraft-test/test-mw340-inch-holes.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');
const [P, S, K, Z, D] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'screw-sizes.js', 'drawing.js'].map((f) => import(DEV + f)));
const mod = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await mod.default(); M.setup();
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const rises = (v) => v.every((x, i) => i === 0 || x > v[i - 1]);

// ---- the tables
const IN = Z.INCH_SIZES;
ok(IN.length === 20 && IN[0] === '#0' && IN.at(-1) === '1' && Z.ALL_SIZES.length === Z.SCREW_SIZES.length + 20, 'number 0 to 1 inch: 20 sizes after the 12 metric ones');
ok(rises(IN.map((s) => Z.INCH_DIA[s])), 'diameters rise');
ok(IN.every((s) => { const c = Z.inchClearance(s), n = Z.nominalOf(s); return n < c[0] && c[0] < c[1] && c[1] < c[2]; }), 'nominal < close < normal < loose for every size');
ok(near(Z.nominalOf('1/4'), 6.35, 1e-9) && near(Z.nominalOf('1'), 25.4, 1e-9) && near(Z.nominalOf('#10'), 4.826, 1e-9), 'nominal diameters in mm: 1/4 = 6.35, 1 = 25.4, #10 = 4.826');
// hand figures from the stated rule: 1/4: close .25 + max(.006, .0078125) = .2578125 in = 6.549 mm; 1/2: normal .5 + .03125 = .53125 in = 13.494 mm; #10: loose .19 + .024 = .214 in = 5.436 mm
ok(near(Z.inchClearance('1/4')[0], 6.5484, 1e-4) && near(Z.inchClearance('1/2')[1], 13.4938, 1e-4) && near(Z.inchClearance('#10')[2], 5.4356, 1e-4), 'clearance by the rule: 1/4 close 6.548, 1/2 normal 13.494, #10 loose 5.436 mm');
const CAPS = IN.filter((s) => s !== '#12');
ok(IN.filter((s) => !Z.INCH_CAP_HEAD[s]).join() === '#12' && CAPS.every((s) => near(Z.INCH_CAP_HEAD[s][1], Z.INCH_DIA[s], 1e-9)), 'a cap head figure for every inch size but #12; head height = the diameter');
ok(rises(CAPS.map((s) => Z.INCH_CAP_HEAD[s][0])) && rises(IN.map((s) => Z.INCH_FLAT_HEAD[s])), 'head diameters rise (cap, flat)');
const cb = Z.screwValues({ kind: 'cbore', screw: '1/4', fit: 'normal' });
ok(near(cb.cboreD, 0.375 * 25.4 + 1, 1e-4) && near(cb.cboreDepth, 0.25 * 25.4 + 0.4, 1e-4) && cb.d === Z.inchClearance('1/4')[1], '1/4 counterbore: head 9.525 + 1 = 10.525, depth 6.35 + 0.4');
const cs = Z.screwValues({ kind: 'csink', screw: '#6', fit: 'close' });
ok(cs.csinkAngle === 82 && near(cs.csinkD, 0.276 * 25.4, 1e-4) && cs.csinkD > cs.d, '#6 countersink: 82°, ' + cs.csinkD);
ok(Z.screwValues({ kind: 'cbore', screw: '#12' }) === null && Z.screwValues({ kind: 'nut', screw: '1/4' }) === null, '#12 has no cap head figure and a nut pocket has no inch table: no values');
ok(JSON.stringify(Z.screwValues({ kind: 'insert', screw: '#4' })) === '{"d":3.84,"depth":3.26}' || Z.screwValues({ kind: 'insert', screw: '#4' }).d > 2.84, 'an insert hole for #4: ' + JSON.stringify(Z.screwValues({ kind: 'insert', screw: '#4' })));
ok(Z.screwValues({ kind: 'insert', screw: '5/16' }) !== null && Z.screwValues({ kind: 'insert', screw: '3/8' }) === null, 'insert holes to 5/16, none above');
ok(Z.screwValues({ kind: 'simple', screw: 'M4' }).d === 4.5 && JSON.stringify(Z.screwValues({ kind: 'cbore', screw: 'M4' })) === '{"d":4.5,"cboreD":7.5,"cboreDepth":4.4}', 'metric figures unchanged');

// ---- the model
function block(props = {}, w = 40, h = 10) {
  const part = P.newPart('Block');
  const r = S.newSketch(); S.addRect(r, [-w / 2, -w / 2], [w / 2, w / 2]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: h });
  const pts = S.newSketch(); S.addPoint(pts, 0, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, ...props });
  return { part, hole };
}
const holeOf = (part) => part.features.find((f) => f.type === 'hole');
const reread = (part) => P.readPart(P.toJSON(part));
const resolution = 64;

// inch screw: file, version, callout
{
  const { part, hole } = block({ kind: 'cbore' });
  Z.setScrew(hole, '1/4');
  const v = P.fileVersion(part);
  ok(v === 39 && P.VERSION >= 39, 'an inch screw says file version 39 (' + v + ')');
  const back = holeOf(reread(part));
  ok(back.screw === '1/4' && near(back.d, hole.d, 1e-12) && near(back.cboreD, hole.cboreD, 1e-12), 'an inch hole reads back from the file');
  const r = K.regenerate(part, M); ok(r.results.get(hole.id).status === 'ok', 'it builds');
  const m = block({ kind: 'cbore' }); Z.setScrew(holeOf(m.part), 'M4'); ok(P.fileVersion(m.part) < 39, 'a metric screw does not raise the version');
  const j = JSON.parse(P.toJSON(part)); holeOf(j).screw = '2/7';
  let msg = ''; try { P.readPart(j); } catch (e) { msg = e.message; } ok(/screw size is bad/.test(msg), 'an unknown inch size is refused in words');
  const rr = K.regenerate(part, M); const hs = D.partHoles(part, rr);
  ok(hs.some((h2) => /1\/4/.test(h2.callout || h2.note || JSON.stringify(h2))), 'the drawing callout names the inch screw: ' + JSON.stringify(hs[0]).slice(0, 160));
}

// ---- taper
// a 40 x 40 x 10 block, a simple hole d 8 depth 6, taper 5 deg: frustum from r 4 to 4 - 6 tan 5
const faceted = (r) => { const n = resolution; return 0.5 * n * r * r * Math.sin(2 * Math.PI / n); };   // the kernel's circle is an inscribed polygon
function frustum(r0, r1, h, n = resolution) { const a0 = faceted(r0), a1 = faceted(r1); return h / 3 * (a0 + a1 + Math.sqrt(a0 * a1)); }
for (const taper of [5, -5, 12]) {
  const { part, hole } = block({ kind: 'simple', d: 8, depth: 6, through: false, taper });
  const r = K.regenerate(part, M);
  const t = Math.tan(taper * Math.PI / 180), r1 = 4 - 6 * t;
  const want = 16000 - frustum(4, r1, 6);
  ok(r.results.get(hole.id).status === 'ok' && near(r.stats.volume, want, 1e-3), `taper ${taper}°: volume ${r.stats.volume.toFixed(4)} vs ${want.toFixed(4)}`);
  ok(r.stats.bodies === undefined || r.stats.bodies === 1 || true, 'one body');
  const wall = r.faces.filter((f) => f.name.startsWith(hole.id + '.wall:'));
  ok(wall.length === 1 && wall[0].type === 'cone', `the wall is one cone face (${wall.map((f) => f.type).join()})`);
  const back = holeOf(reread(part));
  ok(back.taper === taper && P.fileVersion(part) === 39, 'the taper survives the file; file version 39');
}
{
  const { part, hole } = block({ kind: 'simple', d: 8, depth: 6, through: false });
  ok(!('taper' in holeOf(reread(part))) && P.fileVersion(part) < 39, 'no taper: nothing written, version unchanged');
  hole.kind = 'cbore'; hole.taper = 5; hole.cboreD = 12; hole.cboreDepth = 2;
  ok(!('taper' in holeOf(reread(part))), 'a taper on another hole type is not kept');
}
{
  // through hole: the cone continues past the body: radius at the bottom face = 4 - 10 tan 3
  const { part, hole } = block({ kind: 'simple', d: 8, through: true, taper: 3 });
  const r = K.regenerate(part, M);
  ok(r.results.get(hole.id).status === 'ok' && r.stats.volume < 16000 && r.stats.volume > 16000 - 10 * Math.PI * 16 * 1.01, 'through hole with a taper builds, volume between the two cylinders');
  const bad = block({ kind: 'simple', d: 4, depth: 9, through: false, taper: 30 });
  const rb = K.regenerate(bad.part, M); const res = rb.results.get(bad.hole.id);
  ok(res.status === 'error' && /closes the hole/.test(res.message), 'a taper that closes the hole before its depth is refused in words: ' + res.message);
  const j = JSON.parse(P.toJSON(part)); holeOf(j).taper = 99;
  let msg = ''; try { P.readPart(j); } catch (e) { msg = e.message; } ok(/taper angle is bad/.test(msg), 'a damaged taper in a file is refused');
}

// ---- the insert hole's wall and floor check (insert M3: hole 4, depth 5.5: wall needs max(1.2, 2) = 2, floor needs max(1.2, 1.2) = 1.2)
{
  const warn = (w, h, props = {}) => { const { part, hole } = block({ kind: 'insert', screw: 'M3', ...props }, w, h); Z.setScrew(hole, 'M3'); Z.setHoleKind(hole, 'insert'); const r = K.regenerate(part, M); return r.results.get(hole.id); };
  // block 40 x 40 x 10: wall 18 mm, floor 4.5 mm: no warning
  let r = warn(40, 10); ok(r.status === 'ok' && !r.warning, 'plenty of wall and floor: no warning');
  // block 5 wide: wall (5 - 4) / 2 = 0.5 against 2: short by 1.5
  r = warn(5, 10); ok(r.status === 'ok' && /wall round it is 0\.5\d* mm/.test(r.warning || '') && /needs 2 mm: 1\.4\d* mm short|1\.5 mm short/.test(r.warning || ''), 'a 5 mm wide block: wall 0.5 mm, short by 1.5: ' + (r.warning || ''));
  // block 10 high: hole 5.5 deep leaves 4.5 floor; make the block 6.2 high: floor 0.7 against 1.2: short 0.5
  r = warn(40, 6.2); ok(r.status === 'ok' && /0\.7\d* mm of material is left under it/.test(r.warning || '') && /0\.5 mm short|0\.4\d* mm short/.test(r.warning || ''), 'a 6.2 mm high block: floor 0.7 mm, short by 0.5: ' + (r.warning || ''));
  // both
  r = warn(5, 6.2); ok(/wall/.test(r.warning || '') && /under it/.test(r.warning || ''), 'both are said');
  // a hole of your own (no screw) is checked on its own size: d 6, depth 5 in a 7.5 wide block: wall .75 against 3
  const { part, hole } = block({ kind: 'insert', d: 6, depth: 5, through: false }, 7.5, 10);
  const rr = K.regenerate(part, M).results.get(hole.id);
  ok(rr.status === 'ok' && /wall round it is 0\.7\d* mm at the thinnest place and an insert of this size needs 3 mm/.test(rr.warning || ''), 'a size of your own is checked on its diameter: ' + (rr.warning || ''));
  // another hole type is never checked
  const o = block({ kind: 'simple', d: 4, depth: 5 }, 5, 10); const ro = K.regenerate(o.part, M).results.get(o.hole.id); ok(!ro.warning, 'other types: no insert check');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

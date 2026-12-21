#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * picture-frame-solid.mjs — known answers for Picture frame (0.14 MW.463; picture-frame-solid.js).
 *   node tools/modelcraft-test/picture-frame-solid.mjs      on its own
 *   run({ok, close, section, APP})                          from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const F = await imp('picture-frame-solid.js'), PS = await imp('print-solid.js'), S = await imp('solids.js');
  const MF = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  const cut = (keep, cutters) => PS.booleanTris(MF, [keep], [cutters], 'subtract');
  const join = (list) => PS.booleanTris(MF, list, [], 'union');
  section('Picture frame (0.14 MW.463)');
  // vertices welded at 1e-3 mm and triangles that collapse dropped: the solids library gives single-precision points
  const closed = (tris, prec = 1e5) => {
    const e = new Map(), key = (p) => p.map((x) => Math.round(x * prec)).join(',');
    for (const [a, b, c] of tris) if (key(a) !== key(b) && key(b) !== key(c) && key(a) !== key(c)) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    let bad = 0;
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    return bad;
  };
  const throws = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
  const base = { picW: 100, picH: 150, mouldW: 20, mouldH: 12, glassT: 2, matT: 0, backT: 3, lip: 5, clear: 0.5, cornerR: 15 };
  // every profile × outline × edge: closed, positive volume, a simple section
  let bad = 0, n = 0;
  for (const outline of F.OUTLINES) for (const profile of F.PROFILES) for (const edge of F.EDGES) {
    n++;
    try { const r = F.frameSolid({ ...base, outline, profile, edge }); if (closed(r.tris) || !(r.stats.volume > 0) || !F.simplePolygon(r.rings.sec.pts)) bad++; } catch { bad++; }
  }
  ok(bad === 0 && n === 4 * 9 * 5, 'all ' + n + ' outline × profile × edge frames are closed, with positive volume and a section that does not cross itself');
  // the rectangle, flat and square: the volume is the box minus the rabbet and the window
  const flat = F.frameSolid({ ...base, outline: 'rect', profile: 'flat', edge: 'square' });
  const d = 6, want = (130 * 180 * 12 - 101 * 151 * d - 90 * 140 * (12 - d)) / 1000;
  ok(close(flat.stats.volume, want, 1e-6), 'flat square rectangle: volume ' + flat.stats.volume.toFixed(3) + ' against the formula ' + want.toFixed(3) + ' cm³');
  ok(close(flat.stats.width, 130, 1e-9) && close(flat.stats.depth, 180, 1e-9) && close(flat.stats.height, 12, 1e-9), 'outside size 130 × 180 × 12');
  ok(flat.stats.rabbetDepth === 6 && close(flat.stats.rabbetW, 101) && close(flat.stats.rabbetH, 151), 'rabbet 6 deep, opening the picture + 2 × clearance (101 × 151)');
  // the rabbet opening measured on the mesh: the vertices at z = 0 on the inside of the back
  const xs = flat.tris.flatMap((t) => t).filter((p) => p[2] === 0 && Math.abs(p[0]) < 52 && Math.abs(p[1]) < 77).map((p) => p[0]);
  ok(close(Math.max(...xs), 50.5, 1e-9) && close(Math.min(...xs), -50.5, 1e-9), 'the opening in the back is 101 wide (x −50.5 … 50.5)');
  const zs = flat.tris.flatMap((t) => t).filter((p) => Math.abs(p[0]) < 46 && Math.abs(p[1]) < 71).map((p) => p[2]);
  ok(close(Math.min(...zs), 6, 1e-9), 'the lip underside sits 6 mm up (the step is 6 deep)');
  // a full-size ogee with a round edge
  const og = F.frameSolid({ ...base, profile: 'ogee', edge: 'round' });
  ok(!og.stats.flattened && og.stats.overhang === 0 && closed(og.tris) === 0, 'ogee with a round edge: no undercut, no flag');
  ok(og.stats.bridge === 5.5, 'the lip bridges the rabbet by lip + clearance (5.5 mm) and says so');
  // the oval and the arch: the offset rings are nested, no crossings
  for (const outline of ['oval', 'arch', 'rounded']) {
    const r = F.frameSolid({ ...base, outline, profile: 'flat', edge: 'square' });
    ok(closed(r.tris) === 0 && r.stats.volume > 0, outline + ': closed');
  }
  const ov = F.frameSolid({ ...base, outline: 'oval', profile: 'flat', edge: 'square', n: 20 });
  ok(close(ov.stats.width, 130, 0.3) && close(ov.stats.depth, 180, 0.3), 'oval: outside size about 130 × 180 (the moulding is 15 wide beyond the picture)');
  const ar = F.frameSolid({ ...base, outline: 'arch', profile: 'flat', edge: 'square' });
  ok(close(ar.stats.width, 130, 1e-6) && close(ar.stats.depth, 180, 0.2), 'arch: outside size 130 × 180');
  // the overhang flag
  const sc = F.frameSolid({ ...base, profile: 'scoop', edge: 'square' });
  ok(sc.stats.flattened && sc.stats.overhang <= 45 + 1e-6, 'scoop (an undercut) at the 45° limit: flagged flattened, steepest face ' + sc.stats.overhang.toFixed(1) + '°');
  const sc2 = F.frameSolid({ ...base, profile: 'scoop', edge: 'square', maxOverhang: 85 });
  ok(!sc2.stats.flattened && sc2.stats.overhang > 60, 'the same scoop at an 85° limit is left alone (' + sc2.stats.overhang.toFixed(1) + '°)');
  // paper sizes
  const a4 = F.paperSize('A4');
  ok(a4[0] === 210 && a4[1] === 297 && F.paperSize('8x10')[0] === 203.2 && F.paperSize('nope') === null, 'paper sizes A4, 8x10 known, a wrong name is null');
  // refusals
  ok(throws(() => F.frameSolid({ ...base, outline: 'rounded', cornerR: 4 }), 'radius'), 'a corner radius under the lip refused');
  ok(throws(() => F.frameSolid({ ...base, outline: 'rounded', cornerR: 60 }), 'radius'), 'a corner radius over half the picture refused');
  ok(throws(() => F.frameSolid({ ...base, outline: 'oval', picW: 200, picH: 20, lip: 10 }), 'radius'), 'an oval that turns tighter than the lip refused');
  ok(throws(() => F.frameSolid({ ...base, mouldH: 7 }), 'rabbet'), 'a moulding lower than the rabbet and a lip refused');
  ok(throws(() => F.frameSolid({ ...base, mouldW: 8 }), 'rabbet'), 'a moulding narrower than lip + clearance + 3 refused');
  ok(throws(() => F.frameSolid({ ...base, picW: 5 }), 'size'), 'a picture under 10 mm refused');
  ok(throws(() => F.frameSolid({ ...base, outline: 'arch', picW: 200, picH: 90 }), 'size'), 'an arch lower than it is wide refused');
  ok(throws(() => F.frameSolid({ ...base, profile: 'nope' }), 'profile'), 'an unknown profile refused');
  ok(throws(() => F.frameSolid({ ...base, tabs: 2 }), 'cut'), 'tabs without the solid library refused');
  // options
  const tabs = F.frameSolid({ ...base, profile: 'flat', edge: 'square', tabs: 2, cut });
  ok(closed(tabs.tris) === 0 && tabs.stats.volume < flat.stats.volume - 0.05 && tabs.spots.tabs.length === 8, 'tabs 2 per side: 8 recesses, closed, material taken away (' + (flat.stats.volume - tabs.stats.volume).toFixed(2) + ' cm³)');
  const hang = F.frameSolid({ ...base, profile: 'flat', edge: 'square', hang: true, cut });
  ok(closed(hang.tris) === 0 && hang.stats.volume < flat.stats.volume - 0.01 && hang.spots.hang.y > 75, 'hanging slot: closed, a keyhole at the top middle of the back (y ' + hang.spots.hang.y.toFixed(1) + ')');
  const near = (p) => Math.abs(p[0]) < 0.01 && p[2] <= 0.001;
  ok(hang.tris.some((t) => t.some((p) => Math.abs(p[0]) < 0.01 && p[1] > 75 && p[2] > 2.9 && p[2] < 3.1)), 'the keyhole is 3 mm deep from the back');
  void near;
  // MW.1018: hangers
  const hb = { ...base, profile: 'flat', edge: 'square', cut };
  const mid = F.frameSolid({ ...hb, hangers: 'middle' }), two = F.frameSolid({ ...hb, hangers: 'two' }), none = F.frameSolid({ ...hb, hangers: 'none' });
  ok(JSON.stringify(mid.tris) === JSON.stringify(hang.tris) && mid.spots.hang.y === hang.spots.hang.y, 'Keyhole in the middle: the same triangles as the old tick');
  ok(JSON.stringify(none.tris) === JSON.stringify(F.frameSolid(hb).tris) && !none.spots.hang && !none.spots.hangs, 'None: no cut');
  ok(JSON.stringify(F.frameSolid({ ...hb, hang: true, hangers: 'none' }).tris) === JSON.stringify(none.tris), 'the new choice wins over an old hang setting');
  const [l, r] = two.spots.hangs;
  ok(closed(two.tris) === 0 && two.spots.hangs.length === 2 && !two.spots.hang && close(l.x, -32.5) && close(r.x, 32.5) && l.y === r.y, 'Two keyholes: mirror images at x = -32.5 and 32.5, a quarter of the outer width 130');
  ok(close(flat.stats.volume - two.stats.volume, 2 * (flat.stats.volume - mid.stats.volume), 1e-3), 'two keyholes take twice the material of one (' + (flat.stats.volume - two.stats.volume).toFixed(3) + ' cm3)');
  const mirrored = (x) => two.tris.flat().filter((p) => p[2] > 2.9 && p[2] < 3.1 && Math.sign(p[0]) === x).map((p) => Math.abs(p[0]));
  ok(close(Math.max(...mirrored(1)), Math.max(...mirrored(-1)), 1e-3) && close(Math.min(...mirrored(1)), Math.min(...mirrored(-1)), 1e-3), 'the cuts measure the same on both sides');
  ok(F.frameSolid({ ...hb, picW: 60, hangers: 'two' }).spots.hangs[1].x <= 30 - 6 - 4 + 1e-9, 'a narrower picture: moved inward, 6 mm clear of the inside corners');
  ok(closed(F.frameSolid({ ...hb, outline: 'rounded', hangers: 'two' }).tris) === 0, 'rounded rectangle: two keyholes');
  const pcs2 = F.splitFrame(two, { cut, join });
  ok(pcs2.length === 4 && pcs2.every((p) => closed(p.tris, 1e3) === 0), 'split frame with two keyholes: four closed pieces');
  const why = (o) => { try { F.frameSolid({ ...hb, ...o }); return 'built'; } catch (e) { return e.code + '/' + (e.why || ''); } };
  ok(why({ outline: 'arch', hangers: 'two' }) === 'hang/hang_top' && why({ outline: 'oval', hangers: 'two' }) === 'hang/hang_top', 'an arched or oval top refuses two keyholes');
  ok(why({ outline: 'arch', hangers: 'middle' }) === 'built', 'an arched top takes one');
  ok(why({ picW: 28, picH: 150, hangers: 'two' }) === 'hang/hang_short', 'a short top bar refuses two keyholes: ' + why({ picW: 28, hangers: 'two' }));
  ok(why({ mouldW: 14, hangers: 'two' }) === 'hang/' && why({ mouldW: 14, hangers: 'middle' }) === 'hang/' && why({ mouldW: 14, hangers: 'none' }) === 'built', 'a back too narrow refuses any keyhole');
  // split: four pieces with keys
  const kinds = [['rect', {}], ['rounded', {}], ['arch', {}], ['oval', {}]];
  for (const [outline] of kinds) {
    const fr = F.frameSolid({ ...base, outline, profile: 'flat', edge: 'square', cut });
    const pcs = F.splitFrame(fr, { cut, join });
    const sum = pcs.reduce((s, p) => s + p.stats.volume, 0);
    ok(pcs.length === 4 && pcs.every((p) => closed(p.tris, 1e3) === 0 && p.stats.volume > 1), outline + ' split: four closed pieces with keys');
    ok(Math.abs(sum - fr.stats.volume) / fr.stats.volume < 0.03, outline + ' split: the pieces add up to the frame within 3 % (' + sum.toFixed(2) + ' of ' + fr.stats.volume.toFixed(2) + ' cm³)');
    ok(pcs.every((p) => Math.hypot(p.dx, p.dy) > 14), outline + ' split: each piece laid apart');
  }
  ok(throws(() => F.splitFrame(F.frameSolid(base), {}), 'cut'), 'splitting without the solid library refused');
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}

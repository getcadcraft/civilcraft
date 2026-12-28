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

  // turn buttons printed in place
  const bb = { ...base, profile: 'flat', edge: 'square', tabs: 2, buttons: true, play: 0.3, cut, join };
  const tb = F.frameSolid(bb);
  ok(closed(tb.tris, 1e3) === 0 && tb.stats.buttons === 8 && tb.stats.buttonsLeft === 0, '2 per side: ' + tb.stats.buttons + ' turn buttons, all shells closed');
  ok(tb.stats.rabbetDepth === flat.stats.rabbetDepth + 1, 'with buttons the step is 1 mm deeper, so the bar lies on the backing');
  // separate shells: the frame with its pins, and one bar per button
  const shells = (tris) => {
    const id = new Map(), par = [], key = (p) => p.map((x) => Math.round(x * 1e3)).join(',');
    const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const vid = (p) => { const k = key(p); let i = id.get(k); if (i === undefined) { i = par.length; par.push(i); id.set(k, i); } return i; };
    const T = tris.map((t) => t.map(vid));
    for (const [a, b, c] of T) { par[find(a)] = find(b); par[find(b)] = find(c); }
    const out = new Map();
    tris.forEach((t, i) => { const r = find(T[i][0]); if (!out.has(r)) out.set(r, []); out.get(r).push(t); });
    return [...out.values()].sort((a, b) => b.length - a.length);
  };
  const sh = shells(tb.tris);
  ok(sh.length === 9, 'the frame and 8 loose bars: ' + sh.length + ' shells, none joined to another');
  // the smallest gap between each bar and the frame (pin, head, pocket): points of one against triangles of the other
  const dist = (p, [a, b, c]) => {
    const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]], dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
    const at = (v, w) => Math.hypot(...sub(p, [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]));
    if (d1 <= 0 && d2 <= 0) return at(0, 0);
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return at(1, 0);
    const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return at(0, 1);
    const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return at(1 - w, w); }
    const den = 1 / (va + vb + vc); return at(vb * den, vc * den);
  };
  const gap = (A, B) => {
    let g = Infinity;
    const lo = [0, 1, 2].map((k) => Math.min(...A.flat().map((p) => p[k])) - 2), hi = [0, 1, 2].map((k) => Math.max(...A.flat().map((p) => p[k])) + 2);
    const near = B.filter((t) => [0, 1, 2].every((k) => Math.max(t[0][k], t[1][k], t[2][k]) >= lo[k] && Math.min(t[0][k], t[1][k], t[2][k]) <= hi[k]));
    for (const [X, Y] of [[A, near], [near, A]]) { const pts = [...new Map(X.flat().map((p) => [p.join(), p])).values()]; for (const p of pts) for (const t of Y) g = Math.min(g, dist(p, t)); }
    return g;
  };
  const gaps = sh.slice(1).map((bar) => gap(bar, sh[0]));
  ok(gaps.every((g) => g > 0.27 && g < 0.33), 'play 0.3: the smallest gap between a bar and the frame is ' + Math.min(...gaps).toFixed(3) + ' to ' + Math.max(...gaps).toFixed(3) + ' mm');
  const g5 = shells(F.frameSolid({ ...bb, play: 0.5 }).tris);
  ok(Math.abs(gap(g5[1], g5[0]) - 0.5) < 0.04, 'play 0.5 follows: ' + gap(g5[1], g5[0]).toFixed(3));
  const bar = sh[1].flat();
  ok(close(Math.min(...bar.map((p) => p[2])), 0, 1e-4) && close(Math.max(...bar.map((p) => p[2])), 2, 1e-4), 'the bar is 2 mm thick, on the plate, flush with the back');
  const b0 = tb.spots.buttons[0], rad = (p) => Math.hypot(p[0] - b0.x, p[1] - b0.y);
  const mine = sh.slice(1).find((x) => x.flat().some((p) => rad(p) < 2)).flat();
  const hole = Math.min(...mine.filter((p) => p[2] > 1.5).map(rad)), headR = Math.max(...sh[0].flat().filter((p) => Math.abs(p[2] - 0.8) < 1e-3 && rad(p) < 3).map(rad));
  ok(headR > hole + 0.3, 'the head (' + headR.toFixed(2) + ' mm) is wider than the hole over it (' + hole.toFixed(2) + ' mm), so the bar cannot lift off');
  // turned a quarter the bar reaches over the backing, and stays inside its pocket (no frame point inside the turned outline)
  const inside = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < ((P[j][0] - P[i][0]) * (p[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const backing = [100 / 2, 150 / 2];
  const over = tb.spots.buttons.every((b) => F.barOutline(b, 1).some(([x, y]) => Math.abs(x) < backing[0] - 3 && Math.abs(y) < backing[1] - 3));
  ok(over, 'turned a quarter, every bar reaches more than 3 mm over the backing');
  const hit = tb.spots.buttons.some((b) => [0, 1].some((turned) => { const P = F.barOutline(b, turned); return sh[0].flat().some((p) => p[2] < 1.9 && p[2] > 1e-3 && Math.hypot(p[0] - b.x, p[1] - b.y) > 4 && inside(p, P)); }));
  ok(!hit, 'along and turned, the bar meets no wall of the frame');
  ok(F.frameSolid({ ...base, mouldW: 11, profile: 'flat', edge: 'square', tabs: 0, buttons: true, cut, join }).stats.buttons === 0, 'no tab places, no buttons');
  const nar = F.frameSolid({ ...bb, mouldW: 11.8 });
  ok(nar.stats.buttons === 0 && nar.stats.buttonsNarrow && nar.stats.rabbetDepth === 6 && nar.spots.tabs.length === 8, 'a back narrower than the bar: buttons left out, the plain slots and the usual step stay');
  const many = F.frameSolid({ ...bb, picW: 40, picH: 60, tabs: 6 });
  ok(many.stats.buttons > 0 && many.stats.buttonsLeft === 24 - many.stats.buttons, 'a small frame with 6 per side: ' + many.stats.buttons + ' fit, ' + many.stats.buttonsLeft + ' left out and counted');
  ok(throws(() => F.frameSolid({ ...bb, play: 0.8 }), 'play'), 'play over 0.5 mm refused');
  const hk = F.frameSolid({ ...bb, hangers: 'two' });
  ok(hk.stats.buttons + hk.stats.buttonsLeft === 8 && closed(hk.tris, 1e3) === 0 && hk.stats.buttons >= 6, 'with two keyholes: ' + hk.stats.buttons + ' buttons keep clear of them, closed');
  for (const outline of ['rect', 'rounded', 'arch', 'oval']) {
    const fr = F.frameSolid({ ...bb, outline, split: true });
    const pcs = F.splitFrame(fr, { cut, join });
    const loose = pcs.reduce((n, p) => n + shells(p.tris).length - 1, 0);
    ok(fr.stats.buttons > 0 && pcs.every((p) => closed(p.tris, 1e3) === 0) && loose === fr.stats.buttons, outline + ' split: ' + fr.stats.buttons + ' buttons (' + fr.stats.buttonsLeft + ' left out), each whole on one piece (' + loose + ' loose bars in the pieces)');
  }
  // ---- two pictures (picture-frame-two.js): side by side, and hinged ----
  section('Picture frame: two pictures');
  const T = await imp('picture-frame-two.js'), R = await imp('picture-frame-record.js');
  const both = { ...base, profile: 'ogee', edge: 'round', outline: 'rect', n: 16, cut, join };
  const vol = (a, b) => { const m = (t) => { const { Manifold, Mesh } = MF; const id = new Map(), V = [], Tr = []; for (const t3 of t) for (const p of t3) { const k = p.map((x) => Math.round(x * 1e4)).join(); if (!id.has(k)) { id.set(k, V.length / 3); V.push(...p); } Tr.push(id.get(k)); } const mm = new Mesh({ numProp: 3, vertProperties: Float32Array.from(V), triVerts: Uint32Array.from(Tr) }); mm.merge(); return new Manifold(mm); }; return m(a).intersect(m(b)).volume(); };
  ok(JSON.stringify(T.layoutSolid({ ...both, layout: 'one' }).tris) === JSON.stringify(F.frameSolid(both).tris), 'One picture: the same triangles as frameSolid');
  const side = T.layoutSolid({ ...both, layout: 'side', middleW: 16 });
  // by hand: two windows of 100 - 2·5 = 90, the bar 16, and 20 mm of moulding each side: 90 + 16 + 90 + 40 = 236
  ok(close(side.stats.width, 236, 1e-4) && close(side.stats.depth, 180, 1e-4), 'side by side, bar 16: outside 236 × 180 (worked out by hand) — ' + side.stats.width.toFixed(3));
  const pieces = (tris) => { const id = new Map(), par = [], find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }; const vid = (p) => { const k = p.map((x) => Math.round(x * 1e3)).join(); let i = id.get(k); if (i === undefined) { i = par.length; par.push(i); id.set(k, i); } return i; }; const Tr = tris.map((t) => t.map(vid)); for (const [a, b, c] of Tr) { par[find(a)] = find(b); par[find(b)] = find(c); } return new Set(Tr.map((t) => find(t[0]))).size; };
  ok(closed(side.tris, 1e3) === 0 && pieces(side.tris) === 1, 'side by side: one closed solid (no gap, no doubled wall)');
  // a section across the middle (y = 0): the spans of material along x at a height z
  const spans = (tris, z, y = 0.013) => {
    const hits = [];
    for (const [a, b, c] of tris) {
      // a ray along x: barycentrics of (y, z) in the triangle
      const den = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
      if (Math.abs(den) < 1e-12) continue;
      const s = ((y - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (z - a[2])) / den, t = ((b[1] - a[1]) * (z - a[2]) - (y - a[1]) * (b[2] - a[2])) / den;
      if (s >= 0 && t >= 0 && s + t <= 1) hits.push(a[0] + s * (b[0] - a[0]) + t * (c[0] - a[0]));
    }
    hits.sort((p, q) => p - q);
    const out = []; for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i], hits[i + 1]]);
    return out;
  };
  const low = spans(side.tris, 3.17), high = spans(side.tris, 6.6);
  // in the step (z 3): the bar is 16 - 2·(5 + 0.5) = 5 wide and each opening is 101 (the picture and its clearance)
  ok(low.length === 3 && close(low[1][0], -2.5, 1e-3) && close(low[1][1], 2.5, 1e-3) && close(low[1][0] - low[0][1], 101, 1e-3) && close(low[2][0] - low[1][1], 101, 1e-3), 'the section in the step: two openings of 101 and the bar between, 5 wide at the back');
  // above the step (z 6.6): the bar is 16 wide, so each side of it has a rabbet under its lip
  ok(high.length === 3 && close(high[1][1] - high[1][0], 16, 1e-3) && close(high[1][0] - low[1][0], -5.5, 1e-3), 'the section above the step: the bar is 16 wide, a rabbet 5.5 under each side of it');
  const keyed = T.layoutSolid({ ...both, layout: 'side', middleW: 16, hangers: 'two' }), [hl, hr] = keyed.spots.hangs;
  ok(keyed.spots.hangs.length === 2 && close(hl.x, -hr.x) && hr.x > 40 && closed(keyed.tris, 1e3) === 0, 'two keyholes at equal distance from the middle of the whole frame (x ' + hl.x.toFixed(1) + ', ' + hr.x.toFixed(1) + ')');
  const tb1 = F.frameSolid({ ...both, tabs: 2, buttons: true }), tb2 = T.layoutSolid({ ...both, layout: 'side', middleW: 16, tabs: 2, buttons: true });
  ok(tb1.stats.buttons === 8 && tb2.stats.buttons === 16 && closed(tb2.tris, 1e3) === 0 && pieces(tb2.tris) === 17, 'turn buttons: ' + tb2.stats.buttons + ', twice the ' + tb1.stats.buttons + ' of one frame, the frame one solid and 16 loose bars');
  ok(tb2.stats.rabbetDepth === tb1.stats.rabbetDepth, 'the same deeper step as one frame with buttons');
  const slots = T.layoutSolid({ ...both, layout: 'side', middleW: 16, tabs: 2 });
  ok(slots.spots.tabs.length === 16 && closed(slots.tris, 1e3) === 0, 'turn tab slots: 8 for each opening');
  const rnd = T.layoutSolid({ ...both, layout: 'side', outline: 'rounded', middleW: 16 });
  ok(closed(rnd.tris, 1e3) === 0 && pieces(rnd.tris) === 1 && rnd.stats.volume > side.stats.volume * 0.9, 'rounded rectangle side by side: one closed solid');
  ok(T.layoutSolid({ ...both, layout: 'side', middleW: 0 }).stats.middleW === 16 && closed(T.layoutSolid({ ...both, layout: 'side', middleW: 12 }).tris, 1e3) === 0, 'the bar starts at twice the lip plus 6 and can be as narrow as twice the lip plus 2');
  const whyT = (o) => { try { T.layoutSolid({ ...both, ...o }); return 'built'; } catch (e) { return e.why || e.code; } };
  ok(whyT({ layout: 'side', outline: 'arch' }) === 'two_outline' && whyT({ layout: 'hinge', outline: 'oval' }) === 'two_outline' && whyT({ layout: 'hinge', outline: 'arch' }) === 'two_outline', 'arch and oval refused for both layouts');
  ok(whyT({ layout: 'side', split: true }) === 'two_split' && whyT({ layout: 'hinge', split: true }) === 'two_split', 'split refused for both layouts');
  ok(whyT({ layout: 'hinge', hangers: 'middle' }) === 'hinge_hang' && whyT({ layout: 'side', middleW: 11 }) === 'middle' && whyT({ layout: 'hinge', knuckles: 4 }) === 'knuckles' && whyT({ layout: 'hinge', hingePlay: 1 }) === 'hinge_play' && whyT({ layout: 'hinge', hingeL: 400 }) === 'hinge_long' && whyT({ layout: 'hinge', hingeL: 8 }) === 'hinge_short', 'hangers with a hinge, a thin bar, an even knuckle count, too much play, a hinge too long or too short: refused');
  // hinged
  const hi = T.layoutSolid({ ...both, layout: 'hinge' }), A = hi.shells.a, B = hi.shells.b;
  ok(closed(A, 1e3) === 0 && closed(B, 1e3) === 0 && pieces(hi.tris) === 2, 'hinged: two closed solids');
  ok(hi.hinge.n === 5 && hi.hinge.play === 0.3 && close(hi.hinge.L, 108, 1e-6), 'five knuckles, play 0.3, the hinge 60 % of the height (108 mm)');
  ok(vol(A, B) < 1e-6, 'the two frames share no volume');
  const gapAB = gap(A, B);
  ok(Math.abs(gapAB - 0.3) < 0.02, 'the least gap between them is the play: ' + gapAB.toFixed(4));
  const cuts = []; for (let w = 180; w >= 0; w -= 10) cuts.push(vol(A, T.openedRight(hi, w)));
  ok(Math.max(...cuts) < 1e-3, 'turned about the pin from flat to closed in 10° steps, never cutting into the other (most ' + Math.max(...cuts).toExponential(1) + ' mm³)');
  ok(vol(A, T.openedRight(hi, -5)) > 1, 'past closed they would meet: the closing angle is 0°');
  const slid = (dy) => vol(A, B.map((t) => t.map(([x, y, z]) => [x, y + dy, z])));
  ok(slid(0.5) > 0.1 && slid(-0.5) > 0.1, 'moved along the pin either way a knuckle hits a knuckle: the pin cannot leave');
  const at90 = T.standAt(A, B, hi.hinge.axisZ, 90), open180 = T.standAt(A, B, hi.hinge.axisZ, 180);
  ok(at90.stands && at90.depth > at90.margin && !open180.stands, 'opened 90° the center of mass is ' + at90.depth.toFixed(1) + ' mm inside the footprint; flat it does not stand');
  ok(hi.stand.from <= 90 && hi.stand.to >= 90 && hi.stand.to < 180, 'stands from ' + hi.stand.from + '° to ' + hi.stand.to + '°');
  const rh = T.layoutSolid({ ...both, layout: 'hinge', outline: 'rounded', tabs: 2, buttons: true });
  ok(rh.stats.buttons === 16 && closed(rh.shells.a, 1e3) === 0 && closed(rh.shells.b, 1e3) === 0 && vol(rh.shells.a, rh.shells.b) < 1e-6 && rh.stand, 'rounded, hinged, with turn buttons: closed, apart, stands ' + rh.stand.from + '° to ' + rh.stand.to + '°');
  // the record a made frame keeps
  const kept = R.cleanFrame({ v: 1, settings: { picW: 100, picH: 150, layout: 'hinge', outline: 'rect', buttons: true, evil: 'x', profile: '<b>' }, paper: 'A4:lying', set: 'fab1', piece: 2, sig: { f: 1, v: 2, c: 3 } });
  ok(kept.settings.picW === 100 && kept.settings.layout === 'hinge' && kept.paper === 'A4:lying' && kept.piece === 2 && !('evil' in kept.settings) && !('profile' in kept.settings), 'the kept settings are cleaned');
  ok(R.cleanFrame({ v: 1, settings: {} }) === null && R.cleanFrame(null) === null, 'a record without sizes is dropped');
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}

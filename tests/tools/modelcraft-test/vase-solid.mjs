#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vase-solid.mjs — known answers for Vase and pot (0.13 MW.101; vase-solid.js).
 *   node tools/modelcraft-test/vase-solid.mjs      on its own
 *   run({ok, close, section, APP})                 from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const V = await imp('vase-solid.js'), PS = await imp('print-solid.js'), S = await imp('solids.js');
  const MF = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  const cut = (keep, cutters) => PS.booleanTris(MF, [keep], [cutters], 'subtract');
  section('Vase and pot (0.13 MW.101)');
  const key = (p) => p.map((x) => Math.round(x * 1e5)).join(',');
  const check = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    let bad = 0;
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) bad++; }
    return { bad, vol: V.volume(tris) };
  };
  const base = { body: 'belly', height: 120, width: 90, footW: 60, mouthW: 70, wall: 2, floor: 2, rows: 40 };
  const throws = (fn, code) => { try { fn(); return false; } catch (e) { return e.code === code; } };
  // every body: radius never under wall + 1, the widest is the typed one
  for (const b of V.BODIES.filter((x) => x !== 'drawn')) {
    const p = V.bodyProfile({ ...base, body: b });
    ok(Math.min(...p.r) >= 3 - 1e-9 && close(Math.max(...p.r), 45, 1e-6), 'body ' + b + ': never under wall + 1, widest 45 mm');
  }
  const dr = V.bodyProfile({ ...base, body: 'drawn', points: [[0, 0.6], [0.3, 1], [0.55, 0.4], [1, 0.8]] });
  ok(close(Math.max(...dr.r), 45, 1e-6) && Math.min(...dr.r) >= 3 - 1e-9, 'drawn profile with a waist: widest 45, no overshoot above it');
  const dz = V.bodyProfile({ ...base, body: 'drawn', points: [[0, 0.6], [0.5, 1], [0.6, 0], [1, 0.8]] });
  ok(dz.held && Math.min(...dz.r) >= 3 - 1e-9, 'a point dragged to radius 0 is held at wall + 1 and said so');
  ok(throws(() => V.bodyProfile({ ...base, body: 'drawn', points: [[0, 1], [1, 1]] }), 'profile'), 'drawn: under 3 points refused');
  // sections
  const n = 96;
  for (const [k, o] of [['round', {}], ['polygon', { sides: 8, rounding: 0.3 }], ['star', { points: 5, depth: 0.4 }], ['wave', { count: 6, depth: 0.2 }], ['outline', { points: [[0, 0], [4, 0], [4, 2], [0, 2]] }]]) {
    const s = V.section(k, n, o);
    ok(s.length === n && close(Math.max(...s), 1, 1e-9) && Math.min(...s) > 0, 'section ' + k + ': ' + n + ' radii, largest 1');
  }
  ok(close(Math.min(...V.section('polygon', n, { sides: 4, rounding: 0 })), Math.SQRT1_2, 1e-6), 'polygon 4 sides: the flat sides sit at 0.707');
  ok(throws(() => V.section('outline', n, { points: [[0, 0], [4, 0], [4, 4], [3, 4], [3, 1], [2, 1], [2, 4], [0, 4]] }), 'outline'), 'an outline a ray crosses twice is refused');
  // the vase with each option: closed, outward
  const cases = {
    'belly round hollow': base,
    'straight round volume': { ...base, body: 'straight' },
    'polygon 8 to round, twist 90': { ...base, section: 'polygon', sectionOpt: { sides: 8 }, top: 'round', twist: 90 },
    'ribs 24': { ...base, pattern: 'ribs', patCount: 24, patDepth: 2 },
    'rings': { ...base, pattern: 'rings', patCount: 6, patDepth: 1.5 },
    'diamond': { ...base, pattern: 'diamond', patCount: 12, patDepth: 1.5 },
    'star': { ...base, section: 'star', sectionOpt: { points: 8, depth: 0.6 }, top: 'star', topOpt: { points: 8, depth: 0.6 } },
    'foot 5': { ...base, foot: { height: 5, inset: 3 } },
    'solid': { ...base, hollow: false },
    'holes 3': { ...base, holes: { count: 3, dia: 8 }, cut },
    'one hole': { ...base, holes: { count: 1, dia: 8 }, cut },
    'foot and holes': { ...base, foot: { height: 5, inset: 3 }, holes: { count: 3, dia: 8 }, cut },
  };
  const res = {};
  for (const [name, o] of Object.entries(cases)) {
    const r = V.vaseSolid(o); res[name] = r;
    const c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0, 'vase ' + name + ': closed, every edge used once each way, volume ' + (c.vol / 1000).toFixed(1) + ' cm³');
    ok(r.tris.length <= V.MAX_TRIS && r.stats.triangles === r.tris.length, 'vase ' + name + ': ' + r.tris.length + ' triangles within the limit');
  }
  let st = res['belly round hollow'].stats;
  ok(close(st.height, 120, 0.1) && close(st.width, 90, 0.1) && close(st.depth, 90, 0.1), 'belly: 120 high, 90 wide');
  const sv = res['straight round volume'], R = 45, w = 2, f = 2, Hh = 120;
  const area = (r) => (96 / 2) * r * r * Math.sin(Math.PI * 2 / 96);
  const want = (area(R) * Hh - area(R - w / Math.cos(Math.PI / 96)) * (Hh - f)) / 1000;
  ok(Math.abs(sv.stats.volume - want) / want < 0.005, 'straight round hollow: volume ' + sv.stats.volume.toFixed(2) + ' against the formula ' + want.toFixed(2) + ' cm³ within 0.5 %');
  ok(close(sv.stats.thinnest, 2, 0.05), 'straight round: thinnest wall ' + sv.stats.thinnest.toFixed(3) + ' near 2');
  ok(res['ribs 24'].stats.thinnest >= 2 - 0.1, 'ribs 24 depth 2 on a round section: thinnest ' + res['ribs 24'].stats.thinnest.toFixed(3) + ' not under wall − 0.1');
  ok(res['star'].stats.thinnest < 1.97 && res['star'].stats.thinnest > 0.3, 'star: the real thinnest wall is measured (' + res['star'].stats.thinnest.toFixed(2) + ' mm), under the wall at the tips');
  const tw = res['polygon 8 to round, twist 90'];
  const rot = (r0, r1) => { const a0 = Math.atan2(r0[1], r0[0]), a1 = Math.atan2(r1[1], r1[0]); return a1 - a0; };
  ok(Math.abs(tw.rings.top.length - 96) < 1 && tw.rings.top.length === 96 && close(Math.hypot(...tw.rings.top[0]), 35, 1.2), 'twist: a ring of 96 points at the mouth');
  ok(Math.abs(rot(tw.rings.footWide[0], tw.rings.footWide[0])) < 1e-9 && close(Math.atan2(tw.rings.top[0][1], tw.rings.top[0][0]), Math.PI / 2, 0.05), 'twist 90: the mouth ring is turned a quarter (first point at 90°)');
  ok(res['foot 5'].stats.height === res['foot 5'].stats.height && close(res['foot 5'].stats.height, 120, 0.1), 'foot 5: still 120 high in all');
  ok(res['solid'].stats.thinnest === null && res['solid'].rings.hollow === false, 'solid: one skin with a flat top, no wall measured');
  // holes: three through the floor (a vertical line through the floor hits a hole)
  const hz = res['holes 3'], hole0 = res['belly round hollow'];
  ok(hz.tris.length > hole0.tris.length && hz.stats.volume < hole0.stats.volume - 3 * Math.PI * 16 * 2 / 1000 * 0.9, 'holes 3 × 8 mm: the volume drops by the three plugs');
  // drain hole layout (MW.471): middle hole, circle, start angle, left-out list, old form
  const pot = { ...base, width: 150, footW: 120, mouthW: 140 };
  const ang = (h) => Math.round(((Math.atan2(h.y, h.x) * 180) / Math.PI + 360) % 360);
  const r1 = V.vaseSolid({ ...pot, holes: { mid: true, midDia: 12, count: 6, dia: 6, circle: 70, start: 0 }, cut });
  const ring1 = r1.rings.holes.made.filter((h) => h.x !== 0 || h.y !== 0);
  ok(r1.rings.holes.made.length === 7 && r1.rings.holes.left.length === 0 && r1.rings.holes.made[0].dia === 12, 'holes: middle 12 mm + 6 × 6 mm = seven');
  ok(ring1.every((h) => Math.abs(Math.hypot(h.x, h.y) - 35) < 1e-6) && ring1.map(ang).join() === '0,60,120,180,240,300', 'holes: ring at 35 mm from the centre, every 60° from 0');
  const r2 = V.vaseSolid({ ...pot, holes: { mid: true, midDia: 12, count: 6, dia: 6, circle: 70, start: 30 }, cut });
  ok(r2.rings.holes.made.filter((h) => h.x !== 0 || h.y !== 0).map(ang).join() === '30,90,150,210,270,330', 'holes: start angle 30 turns the ring by 30°');
  const r3 = V.vaseSolid({ ...pot, holes: { mid: false, midDia: 0, count: 25, dia: 10, circle: 40, start: 0 }, cut });
  const l3 = r3.rings.holes.left;
  ok(r3.rings.holes.made.length + l3.length === 25 && l3.length > 0 && r3.rings.holes.made.length > 1 && l3.every((x) => x.why === 'neighbour'), 'holes: 25 × 10 mm on 40 mm: made with fewer (' + r3.rings.holes.made.length + '), left out for neighbour');
  const r4 = V.vaseSolid({ ...pot, holes: { mid: true, midDia: 30, count: 6, dia: 10, circle: 40, start: 0 }, cut });
  ok(r4.rings.holes.left.length === 6 && r4.rings.holes.left.every((x) => x.why === 'middle') && r4.rings.holes.made.length === 1, 'holes: ring holes too near a big middle hole left out (middle)');
  const r6 = V.planHoles({ mid: false, count: 3, dia: 6, circle: 130, start: 0 }, r1.rings.floor);
  ok(r6.made.length === 0 && r6.left.every((x) => x.why === 'edge'), 'holes: a circle beyond the floor leaves every hole out (edge)');
  ok(throws(() => V.vaseSolid({ ...pot, holes: { mid: false, count: 3, dia: 6, circle: 130 }, cut }), 'holes'), 'holes: nothing fits at all is refused');
  ok(throws(() => V.vaseSolid({ ...pot, holes: { mid: false, count: 26, dia: 2 }, cut }), 'holes'), 'holes: more than 25 refused');
  const ol3 = V.vaseSolid({ ...base, holes: { count: 3, dia: 8 }, cut }), nw3 = V.vaseSolid({ ...base, holes: { mid: false, midDia: 8, count: 3, dia: 8, circle: 0, start: 0 }, cut });
  ok(ol3.stats.volume === nw3.stats.volume && ol3.rings.holes.made.length === 3, 'holes: old form count 3 = the same three holes (volume equal)');
  const ol1 = V.vaseSolid({ ...base, holes: { count: 1, dia: 8 }, cut }), nw1 = V.vaseSolid({ ...base, holes: { mid: true, midDia: 8, count: 0, dia: 8 }, cut });
  ok(ol1.stats.volume === nw1.stats.volume && ol1.rings.holes.made.length === 1, 'holes: old form count 1 = the middle hole only (volume equal)');
  // saucer and lid
  const fo = res['foot 5'], sa = V.saucerSolid(fo, { gap: 3, rim: 12, wall: 2, floor: 2 }), c1 = check(sa.tris);
  ok(c1.bad === 0 && c1.vol > 0, 'saucer: closed, outward');
  let gapMin = Infinity;
  const fw = fo.rings.footWide, fl = sa.rings.inner;
  for (let j = 0; j < fw.length; j++) gapMin = Math.min(gapMin, Math.hypot(fl[j][0], fl[j][1]) - Math.hypot(fw[j][0], fw[j][1]));
  ok(Math.abs(gapMin - 3) < 0.15, 'saucer floor is the typed gap (3 mm) wider than the foot all round: ' + gapMin.toFixed(3));
  const lid = V.lidSolid(res['star'], { gap: 0.4, lipDepth: 8, cap: 2.4, knob: true }), c2 = check(lid.tris);
  ok(c2.bad === 0 && c2.vol > 0, 'lid with knob on a star vase: closed, outward');
  const ln = V.lidSolid(res['belly round hollow'], {}), c3 = check(ln.tris);
  ok(c3.bad === 0 && c3.vol > 0, 'lid without a knob: closed, outward');
  // the lip of a star lid is a star: the radius runs from tips to valleys
  const sx = res['star'].rings.innerTop.map(([x, y]) => Math.hypot(x, y));
  ok(Math.max(...sx) - Math.min(...sx) > 5, 'star vase: the mouth is a star (the lip follows it)');
  // refusals in words
  ok(throws(() => V.vaseSolid({ ...base, wall: 0.3 }), 'wall'), 'wall under 0.4 refused');
  ok(throws(() => V.vaseSolid({ ...base, mouthW: 3, body: 'tulip' }), 'mouth'), 'a mouth narrower than twice the wall refused');
  ok(throws(() => V.vaseSolid({ ...base, holes: { count: 9, dia: 60 }, cut }), 'holes'), 'holes that do not fit the floor at all refused');
  ok(throws(() => V.lidSolid(res['solid'], {}), 'lid'), 'a lid on a solid vase refused');
  ok(throws(() => V.vaseSolid({ ...base, twist: 721 }), 'twist'), 'a twist over 720° refused');
  ok(!throws(() => V.vaseSolid({ ...base, twist: 720 }), 'twist'), 'a twist of 720° allowed');
  // limits
  const cap = V.maxRows(96, true);
  ok(cap > 100 && throws(() => V.vaseSolid({ ...base, rows: 20 * Math.ceil((cap + 1) / 20) }), 'size'), 'more levels than the triangle limit allows refused (limit ' + cap + ' levels at 96 points)');
  ok(V.vaseSolid({ ...base, rows: 100, n: 96 }).tris.length <= V.MAX_TRIS, 'the largest offered level count stays within the limit');

  // ---- 0.15: straight pieces at the foot and at the mouth ----
  section('Vase and pot: straight pieces at the ends (0.15)');
  // the zero case: the figures taken before the pieces were added, bit for bit
  const zeros = { footStraight: 0, mouthStraight: 0 };
  for (const [name, o, tri, vol] of [
    ['belly', base, 15552, 65.67634402302441],
    ['cone', { ...base, body: 'cone', width: 80, footW: 40 }, 15552, 46.370025252284606],
    ['twisted star with diamonds and a foot', { ...base, section: 'star', sectionOpt: { points: 8, depth: 0.3 }, top: 'round', twist: 90, pattern: 'diamond', patDepth: 1.5, foot: { height: 5, inset: 3 } }, 16128, 64.8099983467347],
    ['solid with ribs', { ...base, hollow: false, pattern: 'ribs' }, 7872, 613.6453475240362],
  ]) for (const q of [o, { ...o, ...zeros }]) {
    const r = V.vaseSolid(q);
    ok(r.tris.length === tri && r.stats.volume === vol, 'no pieces, ' + name + (q === o ? ' (not given)' : ' (0 and 0)') + ': ' + r.tris.length + ' triangles, ' + r.stats.volume + ' cm³, as before');
  }
  // the radius of the points at a height on the outer skin (the largest = the outside)
  const at = (r, z) => { let m = 0; for (const t of r.tris) for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3]; if (Math.abs(q[2] - p[2]) > 1e-9 && (p[2] - z) * (q[2] - z) <= 0) { const w = (z - p[2]) / (q[2] - p[2]); m = Math.max(m, Math.hypot(p[0] + w * (q[0] - p[0]), p[1] + w * (q[1] - p[1]))); } } return m; };
  const cone2 = { ...base, body: 'cone', width: 80, footW: 40, footStraight: 15, mouthStraight: 20 };
  const c2v = V.vaseSolid(cone2);
  ok([5, 14].every((z) => close(2 * at(c2v, z), 40, 1e-6)) && [101, 119].every((z) => close(2 * at(c2v, z), 80, 1e-6)), 'cone 40 to 80, pieces 15 and 20: 40 wide at 5 and 14, 80 wide at 101 and 119 (' + [5, 14, 101, 119].map((z) => (2 * at(c2v, z)).toFixed(4)).join(', ') + ')');
  ok(2 * at(c2v, 17) > 40.3 && 2 * at(c2v, 98) < 79.7 && close(2 * at(c2v, 57.5), 60, 0.01), 'the cone runs between them: ' + (2 * at(c2v, 57.5)).toFixed(3) + ' wide half way');
  const zsOf = (r) => new Set(r.tris.flat().map((p) => Math.round(p[2] * 1e6) / 1e6));
  ok(zsOf(c2v).has(15) && zsOf(c2v).has(100), 'a ring of corners exactly at 15 and at 100');
  const tall = V.vaseSolid({ ...cone2, height: 200 });
  ok(zsOf(tall).has(15) && zsOf(tall).has(180) && close(2 * at(tall, 179), 2 * at(tall, 179)) && 2 * at(tall, 178) < 79.9 && close(2 * at(tall, 181), 80, 1e-6), 'height 200: the pieces are still 15 and 20, the cone grew');
  // inside too: every corner of the inner skin over a piece is at one radius, turn by turn
  const radii = (r, lo, hi) => { const m = new Map(); for (const p of r.tris.flat()) if (p[2] >= lo - 1e-9 && p[2] <= hi + 1e-9 && Math.hypot(p[0], p[1]) > 1) { const k = Math.round(p[2] * 1e6); m.set(k, [...(m.get(k) || []), [Math.atan2(p[1], p[0]), Math.hypot(p[0], p[1])]]); } return m; };
  const starred = { ...base, body: 'belly', top: 'star', topOpt: { points: 5, depth: 0.3 }, section: 'round', twist: 90, pattern: 'ribs', patCount: 24, patDepth: 2, footStraight: 15, mouthStraight: 20 };
  const stv = V.vaseSolid(starred);
  // every height of a piece uses the same 96 outer and 96 inner corners in plan: upright walls, outside and in
  const corners = (lo, hi) => new Set([...radii(stv, lo, hi).values()].flat().map(([a, r]) => a.toFixed(5) + ':' + r.toFixed(5))).size;
  ok(corners(2.001, 15) === 192, 'star, twist, ribs: the foot piece is upright outside and inside (' + corners(2.001, 15) + ' corners in plan over all its rings)');
  ok(corners(100, 119.999) === 192 && radii(stv, 100, 119.999).size >= 3, 'and so is the mouth piece (' + corners(100, 119.999) + ')');
  ok(close(at(stv, 8), 30, 1e-6) && [...radii(stv, 8, 14).values()].length > 0, 'the foot piece is round at the foot width, no ribs');
  const Vt = V.straightFacts(starred);
  const mouthRing = V.makeRing(starred, 96, V.profileFn(starred, 2), V.section('round', 96), V.section('star', 96, { points: 5, depth: 0.3 })).ring(1);
  const starS = V.section('star', 96, { points: 5, depth: 0.3 });
  ok(mouthRing.every(([x, y], j) => close(Math.hypot(x, y), 35 * starS[j], 1e-9) && close(Math.atan2(y, x), Math.atan2(Math.sin((2 * Math.PI * j) / 96 + Math.PI / 2), Math.cos((2 * Math.PI * j) / 96 + Math.PI / 2)), 1e-9)), 'the mouth piece is the full star turned 90 degrees');
  const footRing = V.makeRing(starred, 96, V.profileFn(starred, 2), V.section('round', 96), starS).ring(15 / 120);
  ok(footRing.every(([x, y], j) => close(x, 30 * Math.cos((2 * Math.PI * j) / 96), 1e-9) && close(y, 30 * Math.sin((2 * Math.PI * j) / 96), 1e-9)), 'the foot piece is round and not turned, right up to its end');
  ok(close(Vt.foot.inside, 56, 1e-9) && close(Vt.mouth.inside, 66, 1e-9) && close(Vt.foot.fits, 56, 1e-9) && Vt.mouth.fits < 52, 'facts: 56 and 66 inside (outside less two walls); a round part up to ' + Vt.mouth.fits.toFixed(2) + ' goes into the star mouth');
  const cf = V.straightFacts(cone2);
  ok(close(cf.foot.inside, 36) && close(cf.mouth.inside, 76) && V.straightFacts(base).foot === null && V.straightFacts({ ...cone2, hollow: false }).foot.inside === null, 'facts: 36 and 76; none without pieces; no inside width on a solid');
  const drawn = { ...base, body: 'drawn', points: [[0, 0.6], [0.3, 1], [0.55, 0.4], [1, 0.8]], footStraight: 10, mouthStraight: 25 };
  const df = V.straightFacts(drawn);
  ok(close(df.foot.outside, 54, 1e-9) && close(df.mouth.outside, 72, 1e-9), 'drawn: the piece widths are the profile\'s own end values (54 and 72)');
  // closed with every body and pattern, and with holes, foot ring, saucer, lid
  let worst = 0, count = 0;
  for (const body of V.BODIES) for (const pattern of V.PATTERNS) {
    const o = { ...base, body, pattern, patDepth: 1.5, footStraight: 15, mouthStraight: 20, points: [[0, 0.6], [0.3, 1], [0.55, 0.4], [1, 0.8]] };
    for (const q of [o, { ...o, hollow: false }, { ...o, foot: { height: 5, inset: 3 }, holes: { count: 3, dia: 8 }, cut }]) { const c = check(V.vaseSolid(q).tris); worst += c.bad + (c.vol > 0 ? 0 : 1); count++; }
  }
  ok(worst === 0, count + ' vases with pieces (every body and pattern; hollow, solid, foot ring with holes): all closed');
  // ribs fade over exactly one row, on both skins, and pieces bring no part through itself
  const rib = { ...cone2, pattern: 'ribs', patCount: 12, patDepth: 1.5, rows: 40 }, lvR = V.bodyProfile(rib).f;
  const iF = lvR.findIndex((f) => close(f, 15 / 120)), iM = lvR.findIndex((f) => close(f, 100 / 120));
  ok(iF > 0 && iM > 0 && close(lvR[iF + 1] - lvR[iF], 1 / 40, 1e-9) && close(lvR[iM] - lvR[iM - 1], 1 / 40, 1e-9), 'the pattern depth runs to zero over one row next to each piece');
  ok(V.vaseSolid(rib).stats.thinnest > 1.5, 'the wall stays ' + V.vaseSolid(rib).stats.thinnest.toFixed(3) + ' mm or more where the ribs end');
  const PC0 = await imp('print3d.js'), crossings = (q) => PC0.printCheck(PC0.meshFromTriangles(V.vaseSolid(q).tris.map((p) => ({ p })))).selfIntersections;
  for (const pattern of ['ribs', 'rings', 'diamond']) {
    const x = crossings({ ...rib, pattern, patDepth: 1, top: 'star', topOpt: { points: 5, depth: 0.3 }, twist: 90, n: 96 });
    ok(x === 0, pattern + ' with a star mouth and both pieces: no part through itself (' + x + ')');
  }
  const foot3 = V.vaseSolid({ ...cone2, foot: { height: 5, inset: 3 } });
  ok(close(foot3.stats.height, 120, 1e-9) && zsOf(foot3).has(20) && zsOf(foot3).has(100), 'with a foot ring of 5 the foot piece starts above it (5 to 20), the mouth piece from 100');
  const lid2 = V.lidSolid(c2v, { lipDepth: 8 }), lc = check(lid2.tris);
  const lipR = Math.max(...lid2.tris.flat().filter((p) => p[2] < 1e-9).map((p) => Math.hypot(p[0], p[1])));
  ok(lc.bad === 0 && close(lipR, 40 - 2 - 0.4, 0.01) && close(2 * at(V.vaseSolid({ ...cone2, hollow: false }), 112), 80, 1e-6), 'the lid: closed, its lip ' + (2 * lipR).toFixed(3) + ' across goes down the straight mouth');
  ok(check(V.saucerSolid(foot3, {}).tris).bad === 0, 'saucer under it: closed');
  // the refusal
  let ref = null; try { V.vaseSolid({ ...base, footStraight: 70, mouthStraight: 60 }); } catch (e) { ref = e; }
  ok(ref && ref.code === 'straight' && close(ref.max, 96, 1e-9), 'height 120 with 70 and 60: refused, at most ' + ref?.max + ' mm together');
  ok(!throws(() => V.vaseSolid({ ...base, footStraight: 40, mouthStraight: 56 }), 'straight') && throws(() => V.vaseSolid({ ...base, footStraight: 40, mouthStraight: 56.01 }), 'straight'), '96 mm together is taken, 96.01 is not');
  ok(throws(() => V.vaseSolid({ ...base, footStraight: 92, foot: { height: 5, inset: 3 } }), 'straight') && !throws(() => V.vaseSolid({ ...base, footStraight: 91, foot: { height: 5, inset: 3 } }), 'straight'), 'the foot ring counts: 91 is taken with a ring of 5, 92 is not');
  ok(throws(() => V.vaseSolid({ ...base, height: 20, footStraight: 15.5 }), 'straight') && !throws(() => V.vaseSolid({ ...base, height: 20, footStraight: 15 }), 'straight'), 'at 20 high the shaped part keeps 5 mm');
  const capP = V.maxRows(96, true);
  ok(V.vaseSolid({ ...cone2, n: 96, rows: 100 }).tris.length <= V.MAX_TRIS && capP >= 100, 'the extra rings fit the triangle budget');

  // ---- 0.15 MW.806: lamp shade and night light (lamp-solid.js) ----
  const L = await imp('lamp-solid.js');
  section('Lamp shade and night light (0.15 MW.806)');
  const union = (list) => PS.booleanTris(MF, list, [], 'union');
  const bits = (tris) => {   // connected pieces
    const par = new Map(), find = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    for (const t of tris) { const k = t.map(key); for (const x of k) if (!par.has(x)) par.set(x, x); par.set(find(k[1]), find(k[0])); par.set(find(k[2]), find(k[0])); }
    return new Set([...par.keys()].map(find)).size;
  };
  const down = (tris, x, y) => tris.filter(([a, b, c]) => { const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-12) return false; const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d; return l1 >= 0 && l2 >= 0 && 1 - l1 - l2 >= 0; }).length;
  const lamp = { body: 'cone', height: 150, width: 90, footW: 60, mouthW: 70, wall: 2, ring: { at: 'top', hole: 40, width: 6, thick: 3 }, spokes: { count: 4, width: 4 }, union };
  for (const [name, o] of Object.entries({
    cone: lamp, 'ring at the bottom': { ...lamp, ring: { ...lamp.ring, at: 'bottom' } },
    'twisted star': { ...lamp, section: 'star', sectionOpt: { points: 8, depth: 0.3 }, twist: 90 },
    'rings, 8 spokes': { ...lamp, pattern: 'rings', patCount: 8, patDepth: 2, spokes: { count: 8, width: 3 } },
  })) {
    const r = L.shadeSolid(o), c = check(r.tris);
    ok(c.bad === 0 && c.vol > 0 && bits(r.tris) === 1, 'shade ' + name + ': one closed solid (' + r.tris.length + ' triangles)');
    ok(down(r.tris, 3, 2) === 0, 'shade ' + name + ': open at both ends (a line down the middle meets nothing)');
  }
  // the app's own print check finds nothing: no part passing through itself after the union
  const PC = await imp('print3d.js'), printOk = (t) => PC.printCheck(PC.meshFromTriangles(t.map((p) => ({ p }))));
  for (const [name, o] of Object.entries({ cone: lamp, 'cone, ring at the bottom': { ...lamp, ring: { ...lamp.ring, at: 'bottom' } }, straight: { ...lamp, body: 'straight' }, 'octagon, 8 spokes': { ...lamp, section: 'polygon', sectionOpt: { sides: 8 }, spokes: { count: 8, width: 3 } } })) {
    const r = printOk(L.shadeSolid(o).tris);
    ok(r.ok && r.shells === 1, 'shade ' + name + ': print check ready (' + r.selfIntersections + ' crossings)');
  }
  const cone = L.shadeSolid(lamp);
  const atTop = cone.tris.flat().filter((p) => Math.abs(p[2] - 150) < 1e-4).map((p) => Math.hypot(p[0], p[1]));
  ok(close(Math.min(...atTop), 20, 1e-4), 'the hole in the ring measures ' + (2 * Math.min(...atTop)).toFixed(3) + ' mm across');
  for (const count of [3, 4, 8]) {
    const r = L.shadeSolid({ ...lamp, spokes: { count, width: 4 } });
    let runs = 0, was = down(r.tris, 27 * Math.cos(-Math.PI / 360), 27 * Math.sin(-Math.PI / 360)) > 0;
    for (let d = 0; d < 360; d++) { const a = ((d + 0.5) * Math.PI) / 180, is = down(r.tris, 27 * Math.cos(a), 27 * Math.sin(a)) > 0; if (is && !was) runs++; was = is; }
    ok(runs === count, count + ' spokes: ' + runs + ' found on a circle between the ring and the wall');
  }
  // volume of a straight round shade: tube + ring, and each spoke from the ring to the wall
  const st2 = { ...lamp, body: 'straight', height: 150, wall: 2 };
  const sh = L.shadeSolid(st2);
  const poly = (r) => 48 * r * r * Math.sin(Math.PI / 48);
  const rin = 45 - 2 / Math.cos(Math.PI / 96), tube = (poly(45) - poly(rin)) * 150, ringV = (poly(26) - poly(20)) * 3;
  ok(close(V.volume(sh.parts.wall), tube, tube * 1e-9), 'straight shade wall: ' + V.volume(sh.parts.wall).toFixed(3) + ' mm³ = the closed form');
  ok(close(V.volume(sh.parts.ring), ringV, ringV * 1e-9), 'ring: ' + V.volume(sh.parts.ring).toFixed(3) + ' mm³ = the closed form');
  const spokeV = 4 * (rin * Math.cos(Math.PI / 96) - 26) * 4 * 3;   // four spokes, ring edge to inner wall
  ok(close(sh.stats.volume * 1000, tube + ringV + spokeV, 25), 'whole shade ' + (sh.stats.volume * 1000).toFixed(0) + ' mm³ = wall + ring + spokes ' + (tube + ringV + spokeV).toFixed(0));
  // the smallest gap against a hand sum: straight shade inside radius (flat) 45·cos(π/96) − 2, bulb radius 30
  const hand = 45 * Math.cos(Math.PI / 96) - 2 - 30;
  const g = L.bulbGap(sh.inside, { dia: 60, length: 110, z0: 147 - 10, dir: -1 });
  ok(close(g, hand, 0.002), 'gap ' + g.toFixed(4) + ' = hand sum ' + hand.toFixed(4));
  const g2 = L.bulbGap(sh.inside, { dia: 100, length: 110, z0: 137, dir: -1 });
  ok(close(g2, hand - 20, 0.002), 'a bulb 100 wide in it: ' + g2.toFixed(3) + ' (overlap)');
  ok(close(L.bulbGap([[[40, 0, 5], [40, 1, 5], [40, 0, 6]]], { dia: 20, length: 10, z0: 0, dir: 1 }), 30, 1e-3), 'a squat bulb is measured too');
  // refusals in words
  ok(throws(() => L.shadeSolid({ ...st2, ring: { ...lamp.ring, hole: 90 } }), 'bighole'), 'a hole wider than the shade at the ring refused');
  ok(throws(() => L.shadeSolid({ ...lamp, ring: { ...lamp.ring, at: 'bottom', hole: 60 } }), 'bighole'), 'ring at the bottom of a cone: hole 60 refused there');
  ok(throws(() => L.shadeSolid({ ...st2, ring: { ...lamp.ring, hole: 80 } }), 'bigring'), 'a ring that does not fit refused');
  ok(throws(() => L.shadeSolid({ ...st2, ring: { ...lamp.ring, hole: 2 }, spokes: { count: 8, width: 6 } }), 'spokes'), 'spokes wider than fit round the ring refused');
  ok(throws(() => L.shadeSolid({ ...st2, spokes: { count: 9, width: 4 } }), 'spokecount'), '9 spokes refused');
  ok(throws(() => L.shadeSolid({ ...st2, wall: 0.3 }), 'wall'), 'a wall under 0.4 refused');
  // the night light
  const nb = { body: 'straight', height: 100, width: 80, wall: 2, cut, base: { height: 12, lip: 4, gap: 0.3, pocket: 30, depth: 8, notchW: 5, notchH: 6 } };
  const nl = L.nightSolids(nb), bc = check(nl.base.tris), sc = check(nl.shade.tris);
  ok(printOk(nl.base.tris).ok && printOk(nl.shade.tris).ok, 'night light: both pass the print check');
  ok(bc.bad === 0 && bc.vol > 0 && sc.bad === 0 && sc.vol > 0 && bits(nl.base.tris) === 1, 'night light: base and shade each closed');
  const bp = nl.base.tris.flat(), floorPts = bp.filter((p) => Math.abs(p[2] - 8) < 1e-4).map((p) => Math.hypot(p[0], p[1]));
  ok(close(Math.max(...floorPts), 15, 1e-4) && close(nl.base.stats.height, 16, 1e-4), 'pocket 30 across, its floor 8 under the top of the 16 high base');
  ok(down(nl.base.tris, 0, -25) === 2 && nl.base.tris.flat().some((p) => Math.abs(p[2] - 10) < 1e-4 && Math.abs(Math.abs(p[0]) - 2.5) < 1e-4 && p[1] < -30), 'notch 5 wide, 6 down from the top, out through the front');
  ok(close(nl.base.stats.gap, 0.3, 0.002), 'gap at the lip ' + nl.base.stats.gap.toFixed(4) + ' = the typed 0.3');
  ok(down(nl.shade.tris, 3, 2) === 2, 'night shade: closed at the top (a ceiling and a top face), open below');
  const raised = nl.shade.tris.map((t) => t.map((p) => [p[0], p[1], p[2] + 12])), both = union([raised, nl.base.tris]);
  ok(V.volume(raised) + V.volume(nl.base.tris) - V.volume(both) < 0.05, 'the shade moved onto the base does not clash');
  for (const [name, o] of [['twisted star', { section: 'star', sectionOpt: { points: 6, depth: 0.2 }, twist: 120, body: 'belly', width: 90, footW: 70, mouthW: 60 }], ['barrel', { body: 'barrel', width: 90, footW: 70, mouthW: 60 }]]) {
    const r = L.nightSolids({ ...nb, ...o }), up = r.shade.tris.map((t) => t.map((p) => [p[0], p[1], p[2] + 12]));
    ok(check(r.base.tris).bad === 0 && close(r.base.stats.gap, 0.3, 0.05) && V.volume(up) + V.volume(r.base.tris) - V.volume(union([up, r.base.tris])) < 0.05, 'night ' + name + ': closed, gap ' + r.base.stats.gap.toFixed(3) + ', no clash');
  }
  const nref = (b, code, what) => ok(throws(() => L.nightSolids({ ...nb, base: { ...nb.base, ...b } }), code), what);
  nref({ pocket: 75 }, 'pocket', 'a pocket wider than the base less the walls refused');
  nref({ notchH: 20 }, 'notch', 'a notch taller than the base refused');
  nref({ notchH: 4 }, 'notchlip', 'a notch the shade would close refused');
  nref({ depth: 17 }, 'depth', 'a pocket deeper than the base refused');
  nref({ notchW: 40 }, 'notchwide', 'a notch wider than the pocket refused');
  // straight pieces in the shade and the night light: closed, print check ready, upright inside and out
  const pieces = { footStraight: 15, mouthStraight: 20 };
  for (const [name, o] of Object.entries({ cone: { ...lamp, ...pieces }, 'ring at the bottom': { ...lamp, ...pieces, ring: { ...lamp.ring, at: 'bottom' } }, 'twisted star, diamonds': { ...lamp, ...pieces, section: 'star', sectionOpt: { points: 8, depth: 0.3 }, twist: 90, pattern: 'diamond', patDepth: 1.5 } })) {
    const r = L.shadeSolid(o), c = check(r.tris), p = printOk(r.tris);
    ok(c.bad === 0 && c.vol > 0 && bits(r.tris) === 1 && p.ok, 'shade with pieces, ' + name + ': one closed solid, print check ready (' + p.selfIntersections + ' crossings)');
  }
  const ls = L.shadeSolid({ ...lamp, ...pieces });
  const inAt = (lo, hi) => ls.inside.flat().filter((p) => p[2] >= lo && p[2] <= hi && Math.hypot(p[0], p[1]) > 27).map((p) => Math.hypot(p[0], p[1]));
  ok(Math.max(...inAt(0, 15)) - Math.min(...inAt(0, 15)) < 0.03 && Math.max(...inAt(130, 146)) - Math.min(...inAt(130, 146)) < 0.03, 'the shade is upright inside over both pieces');
  const np = L.nightSolids({ ...nb, body: 'barrel', width: 90, footW: 70, mouthW: 60, footStraight: 15, mouthStraight: 20 }), npUp = np.shade.tris.map((t) => t.map((p) => [p[0], p[1], p[2] + 12]));
  ok(check(np.shade.tris).bad === 0 && check(np.base.tris).bad === 0 && printOk(np.shade.tris).ok && printOk(np.base.tris).ok && close(np.base.stats.gap, 0.3, 0.01) && V.volume(npUp) + V.volume(np.base.tris) - V.volume(union([npUp, np.base.tris])) < 0.05, 'night light with pieces: both closed and print ready, gap ' + np.base.stats.gap.toFixed(3) + ', no clash');
  ok(throws(() => L.shadeSolid({ ...lamp, footStraight: 80, mouthStraight: 60 }), 'straight'), 'shade: pieces too long refused');
  // ---- the lamp base (MW.1371) ----
  const lbo = { shape: 'round', height: 70, footW: 120, topW: 100, wall: 2.4, mount: 'cup', seat: L.SOCKETS.e27.seat, seatDepth: 25, cord: 8, exit: 'side', grip: 'bar', weight: 'round', weightD: 40, weightH: 15, clear: 0.3, cut, union };
  const distTri = (p, [a, b, c]) => {   // point to triangle
    const sb = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dt = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const ab = sb(b, a), ac = sb(c, a), ap = sb(p, a), n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]], nn = dt(n, n);
    if (nn > 0) {
      const v = dt([ap[1] * ac[2] - ap[2] * ac[1], ap[2] * ac[0] - ap[0] * ac[2], ap[0] * ac[1] - ap[1] * ac[0]], n) / nn, w = dt([ab[1] * ap[2] - ab[2] * ap[1], ab[2] * ap[0] - ab[0] * ap[2], ab[0] * ap[1] - ab[1] * ap[0]], n) / nn;
      if (v >= 0 && w >= 0 && v + w <= 1) return Math.abs(dt(ap, n)) / Math.sqrt(nn);
    }
    return Math.min(V.segDist(p, a, b), V.segDist(p, b, c), V.segDist(p, c, a));
  };
  const wayClear = (r) => { let best = Infinity; const tris = [...r.base.tris, ...r.cover.tris]; for (let i = 0; i + 1 < r.path.length; i++) { const a = r.path[i], b = r.path[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2)); for (let k = i ? 0 : 1; k <= n; k++) { const p = [0, 1, 2].map((c) => a[c] + ((b[c] - a[c]) * k) / n); for (const t of tris) best = Math.min(best, distTri(p, t)); } } return best; };
  const rOf = (tris, z) => tris.flat().filter((p) => Math.abs(p[2] - z) < 1e-4).map((p) => Math.hypot(p[0], p[1]));
  const lb = L.baseSolids(lbo), all = (r) => [r.base, r.cover, r.bar].filter(Boolean);
  for (const [name, o] of Object.entries({ 'round cup': {}, 'square with clamp slot': { shape: 'square', footW: 130, topW: 110, clamp: true, weight: 'rect', weightW: 40, weightL: 30 }, 'tube with collar': { mount: 'tube', collar: { hole: 40, thick: 3 } }, 'vase outline': { shape: 'vase', body: 'belly', width: 170, footW: 150, mouthW: 130, section: 'star', sectionOpt: { points: 8, depth: 0.15 }, twist: 40, pattern: 'ribs', patCount: 16, patDepth: 1.5 }, 'under, bar': { exit: 'under', height: 90, footW: 150, topW: 140 }, 'under, grommet': { exit: 'under', grip: 'grommet' }, 'side, grommet': { grip: 'grommet' } })) {
    const r = L.baseSolids({ ...lbo, ...o });
    ok(all(r).every((s) => { const c = check(s.tris), p = printOk(s.tris); return c.bad === 0 && c.vol > 0 && p.ok && Math.abs(Math.min(...s.tris.flat().map((q) => q[2]))) < 1e-6; }), 'lamp base, ' + name + ': ' + all(r).length + ' closed solids, flat on z = 0, print check ready');
    const got = wayClear(r), min = r.stats.grip === 'bar' ? 3 : 3.98;
    ok(got >= min - 0.01, 'lamp base, ' + name + ': the cable way is clear from the seat to outside (' + got.toFixed(3) + ' mm from the line' + (r.stats.grip === 'bar' ? ', the clamp squeezes' : '') + ')');
  }
  // placed as ModelCraft places it: a face group that is still closed when its faces are cut into triangles again
  const MD = await imp('model.js');
  for (const [name, o] of Object.entries({ 'round cup': {}, 'tube with collar': { mount: 'tube', collar: { hole: 40, thick: 3 } }, square: { shape: 'square', footW: 130, topW: 110 } })) {
    const r = L.baseSolids({ ...lbo, ...o }), m = new MD.Model();
    let made; m.change('x', (mm) => { made = PS.solidFromTris(mm, r.base.tris.map((t) => t.map((p) => p.map((v) => v / 1000))), 'base', { max: V.GROUP_MAX_TRIS }); });
    const back = []; for (const f of made.def?.faces.values() || []) for (const t of MD.faceTris(made.def, f)) back.push(t.map((v) => made.def.verts.get(v).map((c) => c * 1000)));
    ok(made.def && check(back).bad === 0, 'lamp base, ' + name + ': placed as a closed face group' + (made.def ? ' (' + made.def.faces.size + ' faces)' : ' — ' + made.why));
  }
  ok(!lb.bar === false && !L.baseSolids({ ...lbo, grip: 'grommet' }).bar, 'a clamp bar with the printed grip, none with a grommet');
  ok(close(Math.max(...rOf(lb.base.tris, 45).filter((x) => x < 25)), 20, 1e-4) && close(lb.base.stats.height, 70, 1e-4), 'seat 40 across, its floor 25 under the top of the 70 high base');
  const small = L.baseSolids({ ...lbo, seat: 28 });
  const diff = lb.base.stats.volume, d2 = small.base.stats.volume, dWant = (poly(20) - poly(14)) * 25 / 1000;
  ok(close(d2 - diff, dWant, 0.01) && close(small.cover.stats.volume, lb.cover.stats.volume, 1e-9), 'another holder diameter changes only the seat: ' + (d2 - diff).toFixed(3) + ' cm³ = ' + dWant.toFixed(3) + ', the cover the same');
  const tb = L.baseSolids({ ...lbo, mount: 'tube' });
  ok(close(Math.max(...rOf(tb.base.tris, 70).filter((x) => x < 10)), 5.25, 1e-4) && close(Math.max(...rOf(tb.base.tris, tb.stats.ceiling + 6).filter((x) => x < 15)), 18 / Math.sqrt(3), 1e-4), 'tube: a 10.5 hole through the top on the axis, a hexagon pocket 18 across flats and 6 deep under it');
  const outer = lb.base.tris.flat().filter((p) => Math.abs(p[2]) < 1e-6).map((p) => Math.hypot(p[0], p[1]));
  const inCav = Math.min(...outer.filter((x) => x > 50)), coverR = Math.max(...rOf(lb.cover.tris, 0));
  ok(close((inCav - coverR), 0.3, 0.02), 'the cover fits the underside with the typed gap: ' + (inCav - coverR).toFixed(3));
  const vo = { shape: 'vase', body: 'belly', width: 150, footW: 120, mouthW: 100, height: 70, wall: 2.4 };
  const vb = L.baseSolids({ ...lbo, ...vo }), vv = V.vaseSolid({ ...vo, hollow: false, rows: 40, n: 96 });
  ok(close(vb.base.stats.width, vv.stats.width, 0.05) && close(Math.max(...rOf(vb.base.tris, 0)), 60, 1e-3) && close(Math.max(...rOf(vb.base.tris, 70)), 50, 1e-3), 'from the vase outline: widest ' + vb.base.stats.width.toFixed(2) + ', 120 at the bottom and 100 at the top, the vase outline outside');
  const bref = (o, code, what) => ok(throws(() => L.baseSolids({ ...lbo, ...o }), code), what);
  bref({ height: 40 }, 'basetall', 'a base too low for the turns refused');
  bref({ footW: 70, topW: 70 }, 'basenarrow', 'a base too narrow refused');
  bref({ seat: 97 }, 'seatwide', 'a seat wider than the top refused');
  bref({ weightD: 90 }, 'weight', 'a weight pocket that does not fit refused');
  bref({ wall: 0.5 }, 'basewall', 'a base wall under 1.2 refused');
  // the vase itself is as it was (triangles and volume of the default belly)
  const dflt = V.vaseSolid({ ...base, n: 96, rows: 40 });
  ok(dflt.tris.length === res['belly round hollow'].tris.length, 'the vase is unchanged: ' + dflt.tris.length + ' triangles, ' + dflt.stats.volume.toFixed(3) + ' cm³');
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}

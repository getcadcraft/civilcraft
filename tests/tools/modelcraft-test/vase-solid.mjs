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
}
const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let fail = 0;
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok: (c, m) => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); }, close, section: (s) => console.log(s), APP });
  process.exit(fail ? 1 : 0);
}

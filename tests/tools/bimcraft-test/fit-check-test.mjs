/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --fit-check` (0.13 MW.64): the fit check on rooms worked out by hand. DOM-free: lib/furnish/fit-check.js.
 * Room A: 3000 × 3600 mm, x 0..3000, y 0..3600, a door 900 wide in the south wall (y = 0) at x = 500, a window 1200 wide in the north wall at x = 2500.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function fitCheckMode({ ROOT, quiet } = {}) {
  const root = ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const F = await import(path.join(root, 'lib/furnish/fit-check.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; if (!quiet || !cond) console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const room = { poly: [[0, 0], [3000, 0], [3000, 3600], [0, 3600]] };
  const door = { x: 500, y: 0, w: 900, h: 2040 }, win = { x: 2500, y: 3600, w: 1200, sill: 900 };
  const row = (res, id, check) => res.rows.find((r) => r.id === id && r.check === check);
  // wardrobe 2000 × 600 × 2200 against the north wall: front-centre (1500, 3000), rot 0 faces south; a block 1000 × 600 centred (1500, 2300): its top edge y = 2600
  const ward = { id: 'w', family: 'fam-wardrobe', x: 1500, y: 3000, rot: 0, w: 2000, d: 600, h: 2200 };
  const block = (y) => ({ id: 'b', family: 'box', x: 1500, y, rot: 0, w: 1000, d: 600, h: 400 });
  console.log('== front: need 700 (fam-wardrobe clear), 3000 - 2600 = 400 free');
  let r = F.checkFit(room, [ward, block(2300)], { doors: [door], windows: [win] });
  let f = row(r, 'w', 'front');
  ok(f && f.need === 700 && f.got === 400 && !f.ok, 'wardrobe front: need 700, got 400, a cross (' + f?.need + '/' + f?.got + ')');
  ok(f && f.zone.length === 4, 'the front row carries its zone');
  console.log('== block moved 300 further: 3000 - 2300 = 700 free');
  r = F.checkFit(room, [ward, block(2000)], { doors: [door], windows: [win] });
  f = row(r, 'w', 'front');
  ok(f && f.got === 700 && f.ok, 'wardrobe front: 700 of 700, a tick');
  console.log('== inside: a box 400 mm over the east wall');
  r = F.checkFit(room, [{ id: 'o', family: 'box', x: 2800, y: 1500, rot: 0, w: 1000, d: 600, h: 500 }], {});
  ok(row(r, 'o', 'inside').got === 300 || Math.abs(row(r, 'o', 'inside').got - 300) <= 3, 'inside: sticks out 300 (x 2300..3300 against 3000): ' + row(r, 'o', 'inside').got);
  console.log('== overlap: two boxes 1000 wide, 400 apart in x centres → overlap depth 600 across x; deeper axis is 600 in y or 600 in x');
  r = F.checkFit(room, [{ id: 'a', family: 'box', x: 1000, y: 1500, rot: 0, w: 1000, d: 600, h: 500 }, { id: 'c', family: 'box', x: 1400, y: 1500, rot: 0, w: 1000, d: 600, h: 500 }], {});
  const ov = r.rows.find((x) => x.check === 'overlap');
  ok(ov && ov.got === 600 && ov.other === 'c' && !ov.ok, 'overlap: 1000 - 400 = 600 deep (the least axis), names the other piece');
  console.log('== door swing: the door zone is x -100..1100, y -900..900');
  r = F.checkFit(room, [{ id: 'ch', family: 'box', x: 500, y: 600, rot: 0, w: 450, d: 500, h: 880 }], { doors: [door] });
  let dr = row(r, 'ch', 'door');
  ok(dr && !dr.ok && dr.door === 1 && dr.got > 0, 'a chair at (500, 600) is in the swing of door 1: ' + dr?.got);
  r = F.checkFit(room, [{ id: 'ch', family: 'box', x: 2000, y: 1600, rot: 0, w: 450, d: 500, h: 880 }], { doors: [door] });
  ok(row(r, 'ch', 'door').ok, 'a chair at (2000, 1600) is clear of it');
  console.log('== window: a 2200 mm wardrobe against the window (zone x 1900..3100, y 3200..4000, sill 900)');
  r = F.checkFit(room, [{ id: 'w2', family: 'fam-wardrobe', x: 2400, y: 3000, rot: 0, w: 1200, d: 600, h: 2100 }], { windows: [win] });
  ok(!row(r, 'w2', 'window').ok, 'a wardrobe in front of a window fails');
  r = F.checkFit(room, [{ id: 'w2', family: 'fam-wardrobe', x: 700, y: 3000, rot: 0, w: 1200, d: 600, h: 2100 }], { windows: [win] });
  ok(row(r, 'w2', 'window').ok, 'at the other end of the wall it passes');
  console.log('== way: a table leaves a 500 gap to a bed; the door is at x 500');
  // a sealing table from the west wall to x = 2500 across y 600..1000 (centre (1250, 800), 2500 × 400), the gap to the east wall is 500
  const bed = { id: 'bed', family: 'fam-bed', x: 1500, y: 3600 - 2000, rot: 0, w: 1600, d: 2000, h: 500 };
  const table = { id: 't', family: 'box', x: 1250, y: 800, rot: 0, w: 2500, d: 400, h: 750 };
  r = F.checkFit(room, [bed, table], { doors: [door] });
  let wy = row(r, 'bed', 'way');
  ok(wy && wy.need === 800 && !wy.ok && wy.got >= 480 && wy.got <= 520, 'way to the bed: measured ' + wy?.got + ' against 800, fails');
  r = F.checkFit(room, [bed, table], { doors: [door], walk: 450 });
  ok(row(r, 'bed', 'way').ok, 'with walk 450 it passes');
  console.log('== a door in the middle of a 184 mm wall (the room starts 92 mm inside)');
  const thick = { poly: [[92, 92], [3108, 92], [3108, 3708], [92, 3708]] };
  r = F.checkFit(thick, [{ id: 'k', family: 'fam-wardrobe', x: 1600, y: 3000, rot: 0, w: 1200, d: 600, h: 2100 }], { doors: [{ x: 2580, y: 0, w: 760, h: 2040 }] });
  ok(row(r, 'k', 'way').ok, 'the way starts inside the room, not in the wall: ' + row(r, 'k', 'way').got);
  console.log('== will it fit');
  const w1 = F.willItFit(room, [], { w: 2000, d: 600, h: 2200, family: 'fam-wardrobe' }, { doors: [door], windows: [win] });
  ok(w1.ok && w1.place && w1.rows.every((x) => x.ok), 'a 2000 × 600 × 2200 wardrobe fits on a free wall: ' + JSON.stringify([w1.place?.x, w1.place?.y, w1.place?.rot]));
  const w2 = F.willItFit(room, [], { w: 3500, d: 600, h: 2200, family: 'fam-wardrobe' }, { doors: [door], windows: [win] });
  ok(!w2.ok && w2.miss && w2.miss.check, '3500 wide does not (the nearest miss in numbers): ' + JSON.stringify(w2.miss));
  const w3 = F.willItFit({ poly: [[0, 0], [3000, 0], [3000, 3000], [0, 3000]] }, [], { w: 3400, d: 600, h: 2200 }, {});
  ok(!w3.ok && w3.miss.check === 'wall' && w3.miss.got === 3000, 'wider than every wall: the nearest miss is the wall (need 3400, got 3000)');
  const pdUp = F.passesDoor({ w: 2000, d: 600, h: 2200 }, { w: 900, h: 2040 });
  ok(!pdUp.ok || pdUp.how === 'on its side', 'a 2200 tall wardrobe does not go upright through 2040');
  const pd2 = F.passesDoor({ w: 2000, d: 600, h: 2200 }, { w: 760, h: 2040 });
  ok(pd2.ok && pd2.how === 'on its side', '2000 × 600 × 2200 through 760 × 2040: on its side (600 across, 2000 up)');
  ok(F.passesDoor({ w: 1000, d: 600, h: 1800 }, { w: 760, h: 2040 }).how === 'upright', 'a 600 deep, 1800 tall piece goes upright');
  const pd4 = F.passesDoor({ w: 2000, d: 900, h: 2200 }, { w: 760, h: 2040 });
  ok(!pd4.ok && pd4.over > 0, 'a 900 deep, 2200 tall one does not go at all (over by ' + pd4.over + ')');
  console.log('== an L-shaped room');
  const L = { poly: [[0, 0], [4000, 0], [4000, 2000], [2000, 2000], [2000, 4000], [0, 4000]] };
  r = F.checkFit(L, [{ id: 'x', family: 'box', x: 3000, y: 2900, rot: 0, w: 1000, d: 600, h: 500 }, { id: 'y', family: 'box', x: 1000, y: 3000, rot: 0, w: 1000, d: 600, h: 500 }], {});
  ok(!row(r, 'x', 'inside').ok && row(r, 'y', 'inside').ok, 'in the L: a box in the notch sticks out, one in the leg does not');
  console.log('== the problems and determinism');
  const pr = F.fitProblems(F.checkFit(room, [ward, block(2300)], { doors: [door], windows: [win] }), { id: 'room-0', label: () => 'Wardrobe' });
  ok(pr.length >= 1 && pr.every((p) => p.severity === 'note') && pr.some((p) => p.code === 'fit.front' && p.msg.vars.need === 700 && p.msg.vars.got === 400), 'a note per failed row, with the numbers');
  const j = () => JSON.stringify([F.checkFit(room, [bed, table, ward], { doors: [door], windows: [win] }), F.willItFit(room, [bed], { w: 1200, d: 600, h: 2100, family: 'fam-wardrobe' }, { doors: [door] })]);
  ok(j() === j(), 'the same room gives the same answer');
  // FX.878 (2026-12-07): the furnished loft's Room 1 (fixtures/bimcraft/loft-fit-room1.json, read from the sample with the real editor).
  // loft-fit-golden.json holds the answers the search gave BEFORE it was made fast (about 30 s each): every one must come out word for word and
  // number for number, in a few seconds at the most (it takes about a tenth of a second).
  console.log('== the loft: the answers of the slow search, unchanged');
  const fx = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/bimcraft/loft-fit-room1.json'), 'utf8'));
  const gold = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/bimcraft/loft-fit-golden.json'), 'utf8'));
  let slowest = 0;
  for (const g of gold) {
    const t0 = performance.now();
    const a = F.willItFit(fx.room, fx.pieces, { w: g.w, d: g.d, h: g.h, family: g.family, kind: g.family }, { doors: fx.doors, windows: fx.windows, walk: g.walk, clearances: {} });
    slowest = Math.max(slowest, performance.now() - t0);
    ok(JSON.stringify(JSON.parse(JSON.stringify(a))) === JSON.stringify(g.ans), `${g.w} x ${g.d} x ${g.h} ${g.family || 'generic'}, way ${g.walk}: ${a.ok ? 'fits ' + a.place.why : 'no, ' + a.miss?.check} after ${a.tried} places, same as before`);
  }
  const wardrobe = F.willItFit(fx.room, fx.pieces, { w: 2000, d: 600, h: 2200, family: 'fam-wardrobe', kind: 'fam-wardrobe' }, { doors: fx.doors, windows: fx.windows, walk: 800, clearances: {} });
  ok(wardrobe.ok && wardrobe.place.x === 6350 && wardrobe.place.y === 1150 && wardrobe.place.rot === -90 && wardrobe.place.why === 'against the wall 3800 mm long' && wardrobe.tried === 99, 'the wardrobe stands at (6350, 1150) turned -90, against the wall 3800 mm long, after 99 places');
  const fr = wardrobe.rows.find((r) => r.check === 'front');
  ok(fr && fr.need === 700 && fr.got === 2950, 'clear in front: 2950 mm (needs 700 mm)');
  ok(slowest < 5000, 'the slowest loft question took ' + Math.round(slowest) + ' ms (was about 30,000)');
  console.log('== the stepped search is the same search');
  const g1 = F.willItFitSteps(fx.room, fx.pieces, { w: 2000, d: 600, h: 2200, family: 'fam-wardrobe', kind: 'fam-wardrobe' }, { doors: fx.doors, windows: fx.windows, walk: 800, clearances: {} });
  let n = 0, last; for (let r = g1.next(); ; r = g1.next()) { if (r.done) { last = r.value; break; } n++; }
  ok(n === 99 && JSON.stringify(last) === JSON.stringify(wardrobe), 'run a slice at a time it yields once per place (99) and ends with the same answer');
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await fitCheckMode({}));

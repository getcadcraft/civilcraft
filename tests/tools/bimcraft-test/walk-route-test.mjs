/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --walk-route` (MW.1126): the walking route on rooms worked out by hand. DOM-free: dev/walk-route.js.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function walkRouteMode({ ROOT, quiet } = {}) {
  const root = ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const dev = path.join(root, 'public_html/assets/apps/bimcraft/dev');
  const W = await import(path.join(dev, 'walk-route.js'));
  const F = await import(path.join(dev, 'fit-check.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; if (!quiet || !cond) console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const room = { poly: box(0, 0, 4000, 5000) };

  console.log('== an empty room: the straight line');
  let r = W.routeInRoom(room, [], [500, 500], [3500, 4500], { width: 800 });
  ok(r.ok && near(r.length, 5000, 0.01) && r.path.length === 2, 'straight, 5000 mm: ' + r.length);

  console.log('== one table in the way: two tangent pieces, two arcs and a straight run');
  const tableObs = [box(1500, 2000, 2500, 3000)];
  r = W.routeInRoom(room, tableObs, [2000, 500], [2000, 4500], { width: 800 });
  const rr = 400, d = Math.hypot(500, 1500), tl = Math.sqrt(d * d - rr * rr), al = Math.atan2(-1500, -500), be = Math.acos(rr / d), arc = ((al + be) * -1) * rr;
  const want = 2 * (tl + arc) + 1000;
  ok(r.ok && near(r.length, want, 1), 'around a table: ' + r.length.toFixed(2) + ' against ' + want.toFixed(2));
  ok(r.narrow && r.narrow.width >= 800 - 0.5, 'narrowest is at least the width: ' + JSON.stringify(r.narrow));
  console.log('== the same with a column (a hole in the room)');
  const rh = W.routeInRoom({ poly: room.poly, holes: [box(1500, 2000, 2500, 3000)] }, [], [2000, 500], [2000, 4500], { width: 800 });
  ok(rh.ok && near(rh.length, want, 1), 'around a column: ' + rh.length.toFixed(2));

  console.log('== a gap of exactly the width passes, 2 mm less fails, the widest way is the gap');
  const gapObs = (g) => [box(0, 2000, 1600, 3000), box(1600 + g, 2000, 4000, 3000)];
  r = W.routeInRoom(room, gapObs(800), [800, 500], [800, 4500], { width: 800 });
  ok(r.ok, 'a gap of 800 passes a width of 800');
  ok(r.ok && r.narrow && near(r.narrow.width, 800, 1) && r.narrow.a !== r.narrow.b, 'its narrowest place is 800 between obstacles 0 and 1: ' + JSON.stringify(r.narrow));
  r = W.routeInRoom(room, gapObs(798), [800, 500], [800, 4500], { width: 800 });
  ok(!r.ok && r.why === 'no-way', 'a gap of 798 does not pass a width of 800');
  const wd = W.widestRoute(room, gapObs(798), [800, 500], [800, 4500]);
  ok(wd.ok && near(wd.width, 798, 1) && wd.route.ok, 'the widest way is 798 (to 1 mm): ' + wd.width);
  const wd2 = W.widestRoute(room, gapObs(700), [800, 500], [800, 4500]);
  ok(wd2.ok && near(wd2.width, 700, 1) && near(wd2.route.narrow.width, 700, 2), 'a 700 gap: widest 700, narrowest ' + wd2.route.narrow?.width);
  ok(!W.widestRoute(room, [box(0, 2000, 4000, 3000)], [800, 500], [800, 4500]).ok, 'a wall to wall obstacle: no way at all');

  console.log('== an L-shaped room: round the inner corner');
  const L = { poly: [[0, 0], [4000, 0], [4000, 2000], [2000, 2000], [2000, 5000], [0, 5000]] };
  r = W.routeInRoom(L, [], [3500, 500], [500, 4500], { width: 800 });
  const d1 = Math.hypot(1500, 1500), t1 = Math.sqrt(d1 * d1 - 160000), d2 = Math.hypot(1500, 2500), t2 = Math.sqrt(d2 * d2 - 160000);
  const a1 = (-Math.PI / 4 - Math.acos(400 / d1) + 2 * Math.PI), a2 = Math.atan2(2500, -1500) + Math.acos(400 / d2), wantL = t1 + t2 + (a1 - a2) * 400;
  ok(r.ok && near(r.length, wantL, 1), 'L room: ' + r.length.toFixed(2) + ' against ' + wantL.toFixed(2));
  const rs = W.routeInRoom(L, [], [3500, 500], [3500, 1500], { width: 800 });
  ok(rs.ok && near(rs.length, 1000, 0.01), 'in the long arm: straight');

  console.log('== a start in a door (the door sits in the wall line)');
  r = W.routeInRoom(room, [], [2000, 0], [2000, 4500], { width: 800 });
  ok(r.ok && near(r.length, 4500, 0.01) && r.path[0][1] === 0 && near(r.lead[0], 400, 0.01), 'from a door in the south wall: ' + r.length + ', lead ' + r.lead[0]);
  r = W.routeInRoom(room, tableObs, [2000, 500], [2000, 2000], { width: 800 });   // the end is the table's front edge
  ok(r.ok && near(r.length, 1500, 0.01) && near(r.lead[1], 400 + 0, 400), 'to the front of a table: ' + r.length + ', lead ' + r.lead[1]);

  console.log('== a door in the wall line, narrow walkers (the widest-way search starts at 1 mm)');
  const wallRooms = [{ id: 'A', poly: box(0, 0, 2900, 3000) }, { id: 'B', poly: box(3100, 0, 6000, 3000) }];
  const wallDoor = { id: 'dw', x: 3000, y: 1500, w: 900, rooms: ['A', 'B'] };   // the wall is 200 thick: the door's middle is 100 outside each room
  for (const w of [1, 50, 800]) { r = W.routeThrough(wallRooms, [wallDoor], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] }, { width: w }); ok(r.ok && r.via.join() === 'dw', 'width ' + w + ' passes a door in a 200 wall'); }
  r = W.widestThrough(wallRooms, [wallDoor], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] });
  ok(r.ok && near(r.width, 900, 1), 'the widest way through a door in a thick wall is the door, 900: ' + r.width);

  console.log('== two rooms joined by a door');
  const rooms = [{ id: 'A', poly: box(0, 0, 3000, 3000) }, { id: 'B', poly: box(3000, 0, 6000, 3000) }];
  const door = { id: 'd1', x: 3000, y: 1500, w: 900, rooms: ['A', 'B'] };
  let t = W.routeThrough(rooms, [door], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] }, { width: 800 });
  ok(t.ok && near(t.length, 5000, 0.01) && t.via.join() === 'd1', 'through the door: ' + t.length + ' via ' + t.via);
  ok(t.narrow && t.narrow.width === 900 && t.narrow.a === 'door', 'the door counts as the narrow spot: ' + JSON.stringify(t.narrow));
  t = W.routeThrough(rooms, [{ ...door, w: 700 }], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] }, { width: 800 });
  ok(!t.ok && t.why === 'door-too-narrow' && t.doors[0] === 'd1', 'a door of 700 is not passed for 800, and is named');
  t = W.widestThrough(rooms, [{ ...door, w: 700 }], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] });
  ok(t.ok && near(t.width, 700, 1), 'the widest way through is the door, 700: ' + t.width);
  const bent = [{ id: 'A', poly: box(0, 0, 3000, 3000), obstacles: [box(1000, 1000, 2000, 2000)] }, rooms[1]];
  t = W.routeThrough(bent, [door], { room: 'A', at: [500, 1500] }, { room: 'B', at: [5500, 1500] }, { width: 800 });
  ok(t.ok && t.length > 5000 && t.path.length > 3, 'a table in room A: the route bends, ' + t.length.toFixed(1));

  console.log('== limits');
  const many = []; for (let i = 0; i < 51; i++) many.push(box(100 + (i % 10) * 380, 100 + Math.floor(i / 10) * 380, 200 + (i % 10) * 380, 200 + Math.floor(i / 10) * 380));
  r = W.routeInRoom({ poly: box(0, 0, 5000, 5000) }, many, [10, 4900], [4900, 10], { width: 100 });
  ok(!r.ok && r.why === 'limit-corners', 'over 200 corners: a refusal, not a hang: ' + r.why);
  t = W.routeThrough(Array.from({ length: 61 }, (_, i) => ({ id: 'r' + i, poly: box(0, 0, 1000, 1000) })), [], { room: 'r0', at: [1, 1] }, { room: 'r1', at: [2, 2] }, {});
  ok(!t.ok && t.why === 'limit-rooms', 'over 60 rooms: a refusal');

  console.log('== time: a bedroom with 30 pieces');
  const pcs = []; for (let i = 0; i < 30; i++) pcs.push(box(300 + (i % 6) * 650, 400 + Math.floor(i / 6) * 800, 300 + (i % 6) * 650 + 400, 400 + Math.floor(i / 6) * 800 + 450));
  const t0 = performance.now();
  r = W.routeInRoom({ poly: box(0, 0, 4400, 5000) }, pcs, [100, 100], [4300, 4900], { width: 200 });
  const ms = performance.now() - t0;
  console.log('  time ' + ms.toFixed(0) + ' ms for 30 pieces, ok=' + r.ok + ' ' + (r.why || '') + ' length ' + r.length?.toFixed(0));
  ok(r.ok && ms < 1000, 'under a second: ' + ms.toFixed(0) + ' ms');

  console.log('== against the grid check (way row): where the grid says a way exists at a width, the route exists at that width less one cell');
  const rm = { poly: box(0, 0, 3000, 3600) }, dr = { x: 500, y: 0, w: 900, h: 2040 };
  const bed = { id: 'bed', family: 'fam-bed', x: 1500, y: 2400, rot: 0, w: 1600, d: 2000, h: 500 };
  for (const gap of [500, 650, 900]) {
    const table = { id: 't', family: 'box', x: (3000 - gap) / 2, y: 1200, rot: 0, w: 3000 - gap, d: 400, h: 750 };
    const res = F.checkFit(rm, [bed, table], { doors: [dr] });
    const got = res.rows.find((x) => x.id === 'bed' && x.check === 'way').got;
    const obs = [F.pieceRect(bed), F.pieceRect(table)];
    const wr = W.widestRoute(rm, obs, [500, 0], [1500, 2400], { max: 1500 });
    ok(wr.ok && wr.width >= got - 10 && near(wr.width, Math.min(gap, 1500), 3), 'gap ' + gap + ': grid says ' + got + ', route widest ' + wr.width);
  }

  console.log(`walk-route: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}

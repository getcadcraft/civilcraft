#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * channel-route.mjs — known answers for Channel (0.14 MW.151; channel-route.js). Lengths in mm.
 *   node tools/modelcraft-test/channel-route.mjs      on its own
 *   run({ok, close, section, APP})                     from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const C = await import(pathToFileURL(path.join(APP, 'channel-route.js')));
  const S = await import(pathToFileURL(path.join(APP, 'solids.js')));
  const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
  const SOLID = await import(pathToFileURL(path.join(APP, 'print-solid.js')));
  const { Model } = await import(pathToFileURL(path.join(APP, 'model.js')));
  section('Channel: a routed round tunnel (0.14 MW.151)');
  const key = (p) => p.map((x) => Math.round(x * 1e3)).join(',');
  const closed = (tris) => {
    const e = new Map();
    for (const [a, b, c] of tris) for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = key(p) + '>' + key(q); e.set(k, (e.get(k) || 0) + 1); }
    for (const [k, n] of e) { const [p, q] = k.split('>'); if (n !== 1 || e.get(q + '>' + p) !== 1) return false; }
    return tris.length > 0;
  };
  // a prism over a counter-clockwise outline in XY (fan from corner `from`), z0 to z1
  const prism = (outline, z0, z1, from = 0) => {
    const t = [], n = outline.length, at = (i, z) => [outline[i % n][0], outline[i % n][1], z];
    for (let i = 0; i < n; i++) t.push([at(i, z0), at(i + 1, z0), at(i + 1, z1)], [at(i, z0), at(i + 1, z1), at(i, z1)]);
    for (let k = 1; k + 1 < n; k++) t.push([at(from, z1), at(from + k, z1), at(from + k + 1, z1)], [at(from, z0), at(from + k + 1, z0), at(from + k, z0)]);
    return t;
  };
  const rect = (x, y) => [[0, 0], [x, 0], [x, y], [0, y]];

  const block = prism(rect(100, 40), 0, 40);
  const opts = { diameter: 6, wall: 2, bend: 10 };
  const r = C.routeChannel(block, [0, 26, 24], [100, 13, 15], opts);
  ok(r.ok, 'block 100×40×40: a way is found' + (r.ok ? '' : ' (' + r.code + ')'));
  const off = (p) => Math.hypot(p[1] - 20, p[2] - 20);
  const mid = r.path.filter((p) => p[0] >= 25 && p[0] <= 75);
  ok(mid.length > 20 && Math.max(...mid.map(off)) <= 6, 'block: from 25 to 75 along it every sample is within 6 of the axis (' + Math.max(...mid.map(off)).toFixed(2) + ')');
  ok(r.stats.length >= 100 && r.stats.length <= 115, 'block: length between 100 and 115 (' + r.stats.length.toFixed(2) + ')');
  ok(r.stats.thinnestWall >= 2 - r.stats.cell, 'block: thinnest wall at least the wall less one cell (' + r.stats.thinnestWall.toFixed(2) + ', cell ' + r.stats.cell.toFixed(2) + ')');
  ok(r.stats.tightestBend >= 10, 'block: tightest bend at least 10 (' + r.stats.tightestBend.toFixed(1) + ')');
  ok(close(r.path[0][0], 0, 1e-9) && close(r.path.at(-1)[0], 100, 1e-9) && close(r.path[0][1], 26, 1e-9), 'block: the line starts and ends at the two points');

  // an L: two arms 40 wide and 40 thick, each reaching 100 from the outer corner
  const ell = prism([[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]], 0, 40);
  const l = C.routeChannel(ell, [100, 20, 20], [20, 100, 20], opts);
  ok(l.ok, 'L solid: a way is found' + (l.ok ? '' : ' (' + l.code + ')'));
  const dirs = []; for (let i = 8; i < l.path.length; i += 8) { const a = l.path[i - 8], b = l.path[i]; dirs.push(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI); }
  const turns = dirs.slice(1).map((d, i) => ((d - dirs[i] + 540) % 360) - 180), turn = turns.reduce((x, y) => x + y, 0);
  const back = turns.filter((d) => d * Math.sign(turn) < -8).length;
  ok(Math.abs(Math.abs(turn) - 90) < 15 && back === 0, 'L: one bend of about a right angle, never turning back (' + turn.toFixed(1) + '°)');
  ok(l.stats.tightestBend >= 10, 'L: tightest bend at least the typed 10 (' + l.stats.tightestBend.toFixed(1) + ')');
  ok(l.stats.thinnestWall >= 2 - l.stats.cell, 'L: thinnest wall at least the wall less one cell (' + l.stats.thinnestWall.toFixed(2) + ')');

  const plate = prism(rect(40, 20), 0, 3);
  const p = C.routeChannel(plate, [0, 10, 1.5], [40, 10, 1.5], { diameter: 2, wall: 2, bend: 0 });
  ok(!p.ok && p.code === 'no-way' && Math.abs(p.detail.wall - 0.5) <= p.detail.cell, 'plate 3 thick, 2 across, wall 2: no way, a wall of about 0.5 would do (' + p.code + ' ' + p.detail?.wall?.toFixed(2) + ')');
  const w30 = C.routeChannel(block, [0, 26, 24], [100, 13, 15], { diameter: 6, wall: 30, bend: 10 });
  ok(!w30.ok && w30.code === 'no-way' && w30.detail.wall > 5 && w30.detail.wall < 17, 'block, wall 30: no way, a smaller wall named (' + w30.detail?.wall?.toFixed(2) + ')');
  ok(C.routeChannel(block, [0, 26, 24], [100, 13, 15], { diameter: 6, wall: Math.floor(w30.detail.wall * 10) / 10, bend: 0 }).ok, 'block: the wall named does give a way');
  const o1 = C.routeChannel(block, [-10, 20, 20], [100, 20, 20], opts), o2 = C.routeChannel(block, [0, 20, 20], [100, 20, 50], opts);
  ok(o1.code === 'off-surface' && o1.detail.end === 'first' && o2.code === 'off-surface' && o2.detail.end === 'last', 'an end 10 off the surface: off-surface, first or last named');
  const edge = C.routeChannel(block, [0, 1, 20], [100, 20, 20], opts);
  ok(!edge.ok && (edge.code === 'no-way' || edge.code === 'no-entry'), 'an end 1 from the edge: refused (' + edge.code + ')');
  const tight = C.routeChannel(ell, [100, 20, 20], [20, 100, 20], { diameter: 6, wall: 2, bend: 200 });
  ok(!tight.ok && tight.code === 'too-tight' && tight.detail.radius > 0 && tight.detail.radius < 200, 'L with bend 200: too tight, the radius reached is given (' + tight.code + ' ' + tight.detail?.radius?.toFixed(1) + ')');
  ok(C.routeChannel(block, [0, 20, 20], [100, 20, 20], { diameter: 0, wall: 2, bend: 1 }).code === 'bad', 'no diameter: bad');

  for (const [name, tris, way] of [['block', block, r], ['L', ell, l]]) {
    const cut = C.cutChannel(M, tris, way.path, 6);
    ok(cut.ok, name + ': the channel is cut' + (cut.ok ? '' : ' (' + cut.code + ')'));
    const want = Math.PI * 9 * way.stats.length;
    ok(Math.abs(cut.removed / want - 1) <= 0.05, name + ': volume falls by π r² × length within 5 % (' + cut.removed.toFixed(1) + ' of ' + want.toFixed(1) + ')');
    ok(closed(cut.tris), name + ': closed (' + cut.tris.length + ' triangles)');
    const model = new Model();
    const made = SOLID.solidFromTris(model, cut.tris.map((t) => t.map((q) => q.map((v) => v / 1000))), 'cut');
    ok(!!made.def, name + ': makes a solid of the model' + (made.def ? '' : ' (' + made.why + ')'));
  }
  const wall = C.cutChannel(M, block, [[50, 0, 20], [50, 20, 20], [50, 40, 20]], 100);
  ok(!wall.ok, 'a channel that takes everything is refused (' + wall.code + ')');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await run({
    ok: (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } },
    close: (a, b, t = 1e-9) => Math.abs(a - b) <= t, section: (s) => console.log('== ' + s),
    APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev'),
  });
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

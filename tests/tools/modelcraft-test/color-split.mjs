#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * color-split.mjs — known answers for Split by color (0.16 MW.1426): color-split.js. Millimeters.
 *   timeout 120 node tools/modelcraft-test/color-split.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const S = await import(pathToFileURL(path.join(APP, 'color-split.js')));
const P = await import(pathToFileURL(path.join(APP, 'print3d.js')));
const SO = await import(pathToFileURL(path.join(APP, 'solids.js')));
const M = await SO.manifold(() => import(pathToFileURL(path.resolve(APP, '../../../vendor/manifold-3d/current/manifold.js')).href));

let bad = 0, n = 0;
const ok = (v, what) => { n++; if (!v) { bad++; console.log('FAIL ' + what); } else if (process.argv.includes('--verbose')) console.log('ok   ' + what); };
const near = (a, b, rel) => Math.abs(a - b) <= Math.abs(b) * rel + 1e-9;

/** A box of size s at o, each face an n × n grid; color(centerOfCellCorner, face) gives each corner's color. */
function box(s, div, color, o = [0, 0, 0]) {
  const tris = [], cols = [];
  for (let f = 0; f < 6; f++) {
    const ax = f >> 1, up = f & 1, u = (ax + 1) % 3, v = (ax + 2) % 3;
    const p = (i, j) => { const q = [0, 0, 0]; q[ax] = up ? s[ax] : 0; q[u] = s[u] * i / div[u]; q[v] = s[v] * j / div[v]; return q.map((x, k) => x + o[k]); };
    for (let i = 0; i < div[u]; i++) for (let j = 0; j < div[v]; j++) {
      let quad = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
      if (!up) quad = quad.reverse();
      for (const t of [[0, 1, 2], [0, 2, 3]]) {
        const tri = t.map((k) => quad[k]);
        tris.push({ p: tri });
        cols.push(tri.map((q) => color(q, f)));
      }
    }
  }
  return { tris, cols };
}
function cylinder(r, h, seg, wall, caps) {
  const tris = [], cols = [], p = (i, z) => [r * Math.cos(2 * Math.PI * i / seg), r * Math.sin(2 * Math.PI * i / seg), z];
  const add = (t, c) => { tris.push({ p: t }); cols.push([c, c, c]); };
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    add([p(i, 0), p(j, 0), p(j, h)], wall); add([p(i, 0), p(j, h), p(i, h)], wall);
    add([[0, 0, 0], p(j, 0), p(i, 0)], caps); add([[0, 0, h], p(i, h), p(j, h)], caps);
  }
  return { tris, cols };
}
function welded({ tris, cols }) {
  const mesh = P.weld(P.meshFromTriangles(tris), 1e-4, { from: true });
  return { mesh, colors: Array.from(mesh.from, (t) => cols[t]) };
}
const vol = (mesh) => P.printCheck(mesh).volume;
const run = async (input, opts = {}, ropts = {}) => {
  const { mesh, colors } = welded(input);
  const reg = S.colorRegions(mesh, colors, ropts);
  return { reg, res: await S.splitByColor(M, mesh, reg, opts) };
};
const bounds = (mesh) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; mesh.positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return { lo, hi }; };

const W = '#ffffff', RED = '#cc0000', BLUE = '#0033cc', GREEN = '#008833';
const disc = (c, r, col = RED, f = 5) => (q, face) => (face === f && Math.hypot(q[0] - c[0], q[1] - c[1]) <= r + 1e-9 ? col : W);

// 1. a 40 mm cube with a red disc on top
const cube = () => box([40, 40, 40], [40, 40, 40], disc([20, 20], 8));
{
  const { reg, res } = await run(cube(), { mode: 'typed', depth: 2, gap: 0 });
  ok(reg.palette.length === 2 && reg.palette[reg.base].hex === W, 'two colors, white the base: ' + reg.palette.map((c) => c.hex));
  ok(res.pieces.length === 1, 'one piece and a base');
  const red = res.pieces[0];
  ok(near(red.volume, red.area * 2, 0.01), `disc volume ${red.volume} = area ${red.area} × 2`);
  ok(near(red.area, Math.PI * 64, 0.06), 'disc area about π r²: ' + red.area);
  ok(near(red.volume + res.base.volume, 64000, 0.001), `pieces fill the cube: ${red.volume} + ${res.base.volume}`);
  ok(S.isClosed(red.mesh) && S.isClosed(res.base.mesh), 'both closed');
  ok(P.printCheck(red.mesh).ok && P.printCheck(res.base.mesh).ok, 'both pass the print check: ' + JSON.stringify([P.printCheck(red.mesh).problems, P.printCheck(res.base.mesh).problems].map((l) => l.map((x) => x.kind))));
  const b = bounds(red.mesh);
  ok(near(b.lo[2], 38, 0.001) && near(b.hi[2], 40, 0.001), 'the piece is 2 deep: ' + b.lo[2]);

  // 2. gap 0.2: the pocket is 0.2 wider all round and below
  const g = (await run(cube(), { mode: 'typed', depth: 2, gap: 0.2 })).res;
  const pocket = 64000 - g.base.volume;
  ok(near(g.pieces[0].volume, red.volume, 1e-4), 'the piece itself does not change with a gap');
  // the pocket floor sits at 37.8; its side walls stand 0.2 outside the piece's
  const floor = [], wall = [];
  const G = g.base.mesh.positions;
  for (let i = 0; i < G.length; i += 3) if (G[i] > 0.01 && G[i] < 39.99 && G[i + 1] > 0.01 && G[i + 1] < 39.99 && G[i + 2] > 1 && G[i + 2] < 39.999) floor.push(G[i + 2]);
  ok(floor.length && floor.every((z) => Math.abs(z - 37.8) < 1e-3), 'pocket floor 0.2 below the piece');
  const xs = bounds(red.mesh), pts = [];
  for (let i = 0; i < G.length; i += 3) if (Math.abs(G[i + 2] - 37.8) < 1e-3) pts.push(G[i], G[i + 1]);
  const xmin = Math.min(...pts.filter((_, i) => !(i & 1))), xmax = Math.max(...pts.filter((_, i) => !(i & 1)));
  ok(Math.abs(xs.lo[0] - xmin - 0.2) < 0.03 && Math.abs(xmax - xs.hi[0] - 0.2) < 0.03, `pocket 0.2 wider all round: ${xs.lo[0] - xmin} ${xmax - xs.hi[0]}`);
  ok(pocket > red.volume * 1.1, 'the pocket holds more than the piece');
}

// 3. a 2 mm plate painted on both sides, depth worked out: the pieces do not meet
{
  const plate = box([20, 20, 2], [20, 20, 1], (q) => W);
  plate.cols = plate.tris.map((t, i) => {
    const z = t.p.every((q) => q[2] > 1.99) ? RED : t.p.every((q) => q[2] < 0.01) ? BLUE : null;
    return t.p.map((q) => (z && Math.hypot(q[0] - 10, q[1] - 10) <= 5 ? z : W));
  });
  const { res } = await run(plate, { mode: 'auto', most: 2, least: 0.4 });
  ok(res.pieces.length === 2 && res.pieces.every((p) => Math.abs(p.depth - 0.8) < 1e-6), 'two pieces 0.8 deep: ' + res.pieces.map((p) => p.depth));
  const [a, b] = res.pieces.map((p) => bounds(p.mesh)).sort((x, y) => x.lo[2] - y.lo[2]);
  ok(a.hi[2] < b.lo[2] - 0.3, 'they do not meet');
  ok(near(res.pieces.reduce((s, p) => s + p.volume, res.base.volume), 800, 0.001), 'they sum to the plate');
  // typed deeper than half: they are cut apart along the middle
  const deep = (await run(plate, { mode: 'typed', depth: 1.6 })).res;
  const [c, d] = deep.pieces.map((p) => bounds(p.mesh)).sort((x, y) => x.lo[2] - y.lo[2]);
  // the two round patches are not quite the same shape, so a sliver at the rim keeps its full depth: judge by the volumes
  ok(deep.pieces.every((p) => near(p.volume, p.area * 1, 0.03)) && deep.notes.some((x) => x.code === 'met'), `cut apart at the middle: ${deep.pieces.map((p) => p.volume)} from ${c.hi[2]} ${d.lo[2]}`);
  ok(near(deep.pieces.reduce((s, p) => s + p.volume, deep.base.volume), 800, 0.001), 'still sum to the plate');
  let thin = null;
  try { await run(plate, { mode: 'auto', least: 1.2, most: 2 }); } catch (e) { thin = e; }
  ok(thin?.code === 'thin' && [RED, BLUE].includes(thin.color), 'a wall thinner than twice the least is refused by color');

  // 4. through: a plug that shows on both sides
  const one = box([20, 20, 2], [20, 20, 1], disc([10, 10], 5));
  const thr = (await run(one, { mode: 'through' })).res;
  const tb = bounds(thr.pieces[0].mesh);
  ok(thr.pieces.length === 1 && tb.lo[2] < 1e-3 && tb.hi[2] > 1.999, 'through: from face to face');
  ok(near(thr.pieces[0].volume, thr.pieces[0].area * 2, 0.01), 'plug volume = area × thickness');
  ok(near(thr.pieces[0].volume + thr.base.volume, 800, 0.001), 'plug and plate sum');
}

// 5. three colors: two pieces and a base per color count; borders that are face borders
{
  const c = box([30, 30, 30], [1, 1, 1], (q, f) => [BLUE, RED, GREEN, W, W, W][f]);
  const { res } = await run(c, { mode: 'typed', depth: 1 });
  ok(res.pieces.length === 3 && res.base.color === W, 'four colors: three pieces and a base: ' + res.pieces.length);
  ok(near(res.pieces.reduce((s, p) => s + p.volume, res.base.volume), 27000, 0.001), 'overlaps at the edges are cut apart, all sum');
  const M2 = res.pieces.map((p) => M.Manifold);
  ok(res.pieces.every((p) => S.isClosed(p.mesh)) && M2, 'closed');

  // one face blue, depth 1: a plate the size of that face
  const one = box([20, 20, 20], [1, 1, 1], (q, f) => (f === 5 ? BLUE : W));
  const r = (await run(one, { mode: 'typed', depth: 1 })).res;
  ok(near(r.pieces[0].volume, 400, 0.001) && near(r.base.volume, 7600, 0.001), `blue plate 20×20×1: ${r.pieces[0].volume} ${r.base.volume}`);

  // a cylinder with its round wall colored: a sleeve of the typed depth
  const cy = cylinder(10, 20, 64, RED, W);
  const s = (await run(cy, { mode: 'typed', depth: 1.5 }, { base: W })).res;
  const want = vol(welded(cy).mesh) * (1 - ((10 - 1.5 / Math.cos(Math.PI / 64)) / 10) ** 2);
  ok(s.base.color === W && s.pieces.length === 1 && near(s.pieces[0].volume, want, 0.005), `sleeve ${s.pieces[0].volume} ≈ ${want}`);
  ok(S.isClosed(s.pieces[0].mesh) && S.isClosed(s.base.mesh), 'sleeve and core closed');

  // the 3MF read back: as many objects as solids, with the colors
  const solids = S.solidsOf(res, ['White', 'Blue', 'Red', 'Green']);
  const zip = S.colorThreeMF(solids, { name: 'cube' });
  const text = Buffer.from(zip).toString('latin1');
  const bases = [...text.matchAll(/displaycolor="#([0-9A-F]{6})FF"/g)].map((m) => '#' + m[1].toLowerCase());
  const objs = [...text.matchAll(/<object id="\d+" type="model" name="([^"]*)" pid="1" pindex="(\d+)"/g)];
  ok(objs.length === 4, '3MF has 4 objects: ' + objs.length);
  ok(objs.every((m) => bases[+m[2]] === solids.find((x) => x.name === m[1]).color), '3MF objects carry their colors');
  ok(/key="extruder" value="[1-4]"/.test(text), '3MF carries filament numbers');
  const files = S.colorFiles(solids, { format: 'stl', stem: 'cube' });
  ok(files.length === 4 && files.every((f) => f.name.endsWith('.stl')) && new Set(files.map((f) => f.name)).size === 4, 'one file per color');
}

// 6. borders where the blend crosses one half; small patches; tolerance; 16 colors; join
{
  const soft = box([10, 10, 10], [10, 10, 10], (q, f) => (f !== 5 ? W : q[0] <= 4 ? RED : q[0] === 5 ? [0.8, 0.5, 0.5] : W));
  const { mesh, colors } = welded(soft);
  const reg = S.colorRegions(mesh, colors, {});
  ok(reg.palette.length === 2, 'the soft step is no color of its own: ' + reg.palette.map((c) => c.hex));
  const specks = box([20, 20, 20], [20, 20, 20], (q, f) => (f === 5 && q[0] === 3 && q[1] === 3 ? GREEN : f === 5 && q[0] >= 8 ? RED : W));
  const w = welded(specks);
  ok(S.colorRegions(w.mesh, w.colors, { minPatch: 5 }).palette.length === 2, 'a speck joins its neighbor');
  ok(S.colorRegions(w.mesh, w.colors, { minPatch: 0 }).palette.length === 3, 'and stays with no least patch');
  ok(S.colorRegions(w.mesh, w.colors, { minPatch: 0, join: { [GREEN]: RED } }).palette.length === 2, 'two colors merged by the person');
  const many = box([20, 20, 20], [6, 6, 6], (q) => W);
  many.cols = many.tris.map((t, i) => { const h = '#' + ((i % 24) * 0x0a0b0c + 0x101010).toString(16).padStart(6, '0'); return [h, h, h]; });
  const wm = welded(many);
  let e = null;
  try { S.colorRegions(wm.mesh, wm.colors, { tolerance: 0, minPatch: 0 }); } catch (x) { e = x; }
  ok(e?.code === 'many' && e.count > 16, 'more than 16 colors refused with the count: ' + e?.count);
  ok(S.colorRegions(wm.mesh, wm.colors, { tolerance: 40, minPatch: 0 }).palette.length <= 16, 'a wider tolerance takes it');
  let o = null;
  try { await run(box([5, 5, 5], [1, 1, 1], () => W)); } catch (x) { o = x; }
  ok(o?.code === 'one', 'one color only is refused');
  ok(S.namedColor('#cc0000') === 'red' && S.namedColor('#ffffff') === 'white', 'color words');
}

console.log(`${bad ? 'FAIL' : 'ok'} color-split: ${n - bad}/${n}`);
process.exit(bad ? 1 : 0);

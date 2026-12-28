#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** tool-tray-solid.mjs — the Tool tray's pockets, refusals, volumes, arrange and fit (0.16 MW.1532). node tools/modelcraft-test/tool-tray-solid.mjs */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(APP, f)));
const T = await imp('tool-tray-solid.js'), B = await imp('grid-bin-solid.js'), PS = await imp('print-solid.js'), S = await imp('solids.js'), MD = await imp('model.js'), TM = await imp('tool-tray-mc.js');
const M = await S.manifold(() => import(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href));
const L = { M, cut: (keep, list) => PS.booleanTris(M, [keep], list, 'subtract'), join: (list) => PS.booleanTris(M, list, [], 'union') };
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } };
const key = (p) => p.map((x) => Math.round(x * 1e4)).join(',');
const open = (tris) => { const e = new Map(); for (const t of tris) for (let i = 0; i < 3; i++) { const k = key(t[i]) + '>' + key(t[(i + 1) % 3]); e.set(k, (e.get(k) || 0) + 1); } let b = 0; for (const [k, c] of e) { const [p, q] = k.split('>'); if (p !== q && c !== (e.get(q + '>' + p) || 0)) b++; } return b; };
const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
const item = (name, pts, x, y, extra = {}) => T.cleanItem({ name, pts, x, y, ...extra });
const code = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const tools = [item('chisel', rect(120, 16), -20, 30), item('key', rect(70, 12), -40, -30), item('ruler', rect(50, 24), 60, -25)];
const set = { kind: 'tray', l: 220, w: 120, h: 25, clearance: 0.5, depth: 15 };
const r = T.traySolid({ ...L, settings: set, items: tools });
ok(open(r.tris) === 0, 'the tray is closed (' + open(r.tris) + ' open edges)');
ok(Math.abs(r.stats.width - 220) < 1e-3 && Math.abs(r.stats.depth - 120) < 1e-3 && Math.abs(r.stats.height - 25) < 1e-3, '220 x 120 x 25');
// by hand: each rectangle grown by 0.5 with round corners, plus the part of one 22 mm circle (centre on the tool's long side) past the grown side
const c = 0.5, R = 11, seg = R * R * Math.acos(c / R) - c * Math.sqrt(R * R - c * c);
const area = (w, h) => w * h + 2 * (w + h) * c + Math.PI * c * c + seg;
const rr = 4, body = (220 * 120 - (4 - Math.PI) * rr * rr) * 25;
const want = body - 15 * (area(120, 16) + area(70, 12) + area(50, 24));
ok(Math.abs(r.stats.volume - want) / want < 0.005, 'volume ' + r.stats.volume.toFixed(0) + ' for ' + want.toFixed(0) + ' worked by hand');
ok(Math.abs(r.stats.removed - 15 * (area(120, 16) + area(70, 12) + area(50, 24))) / r.stats.removed < 0.005, 'removed volume matches pockets and recesses');
const floors = r.tris.filter((t) => t.every((p) => Math.abs(p[2] - 10) < 1e-3));
ok(floors.length > 0, 'pocket floors at 10 mm');
for (const it of tools) {
  const [p] = T.recessPoints(it);
  ok(Math.abs(p[0] - it.x) < 0.5 && Math.abs(Math.abs(p[1] - it.y) - (it.name === 'chisel' ? 8 : it.name === 'key' ? 6 : 12)) < 0.01, it.name + ': recess in the middle of a long side ' + p);
}
ok(T.recessPoints(item('a', rect(100, 20), 0, 0, { recess: 2 })).map((p) => Math.round(p[1])).sort((a, b) => a - b).join() === '-10,10', 'two recesses opposite');
ok(T.recessPoints(item('a', rect(100, 20), 0, 0, { recess: 0 })).length === 0, 'no recess');
ok(Math.abs(T.pointAt(rect(10, 10), 0.125)[0]) < 1e-9 && Math.abs(T.nearestShare(rect(10, 10), [0, -9]) - 0.125) < 1e-9, 'share of the way round');
const moved = T.recessPoints(item('a', rect(100, 20), 0, 0, { at: [0, null] }))[0];
ok(Math.abs(moved[0] + 50) < 1e-9 && Math.abs(moved[1] + 10) < 1e-9, 'a dragged recess stays where it was put');
const turned = T.transform(item('a', rect(10, 4), 5, 5, { angle: 90, mirror: true }))([5, 2]);
ok(Math.abs(turned[0] - 3) < 1e-9 && Math.abs(turned[1] - 0) < 1e-9, 'mirror, turn, move ' + turned);

// refusals name the tool
let e = code(() => T.traySolid({ ...L, settings: { ...set, depth: 24 }, items: tools }));
ok(e?.code === 'floor' && e.i === 0 && e.max === 23, 'too deep: ' + e?.code + ' ' + e?.max);
e = code(() => T.traySolid({ ...L, settings: set, items: [tools[0], item('k', rect(20, 8), 105, 0)] }));
ok(e?.code === 'outside' && e.i === 1, 'outside the body: ' + e?.code);
e = code(() => T.traySolid({ ...L, settings: set, items: [tools[0], item('k', rect(20, 80), 0, 0)] }));
ok(e?.code === 'overlap' && e.i === 0 && e.j === 1, 'two tools into each other: ' + e?.code);
ok(code(() => T.traySolid({ ...L, settings: set, items: [] }))?.code === 'none', 'nothing to cut');
ok(T.checkTray(M, T.cleanSettings(set), [tools[0]]).length === 0, 'one tool is fine');

// arrange and fit
const heap = tools.map((t) => ({ ...t, x: 0, y: 0 }));
const a = T.arrange(M, T.cleanSettings(set), heap);
ok(!a.unfit.length && T.checkTray(M, T.cleanSettings(set), a.items).length === 0, 'Arrange takes them apart');
const b = T.arrange(M, T.cleanSettings({ ...set, l: 90, w: 60 }), heap);
ok(b.unfit.length > 0 && b.unfit.includes(0), 'Arrange says which do not fit: ' + b.unfit);
const f = T.fitToTools(M, T.cleanSettings({ ...set, l: 40, w: 40, h: 8 }), a.items);
ok(T.checkTray(M, f.settings, f.items).length === 0 && f.settings.l < 220 && f.settings.h === 17, 'Fit tray to tools: ' + f.settings.l + ' x ' + f.settings.w + ' x ' + f.settings.h);

// grid block on a baseplate
const bs = T.cleanSettings({ kind: 'block', u: 5, v: 3, n: 4, clearance: 0.5, depth: 15 });
const g = T.traySolid({ ...L, settings: bs, items: tools });
ok(open(g.tris) === 0 && Math.abs(g.stats.width - 209.5) < 0.01 && Math.abs(g.stats.depth - 125.5) < 0.01 && Math.abs(g.stats.height - 28) < 0.01, 'block 5 x 3 x 4: ' + [g.stats.width, g.stats.depth, g.stats.height]);
const [plate] = B.baseplateSolids({ u: 5, v: 3, cut: (k, cs) => PS.booleanTris(M, [k], [cs], 'subtract'), join: L.join });
const on = g.tris.map((t) => t.map((p) => [p[0] + 105, p[1] + 63, p[2] + B.GRID.seat]));
let both = 0;
try { both = B.volume(PS.booleanTris(M, [on], [], 'union')) && B.volume(on) + B.volume(plate.tris) - B.volume(PS.booleanTris(M, [on, plate.tris], [], 'union')); } catch (err) { ok(false, err.message); }
ok(Math.abs(both) < 0.5, 'block on a 5 x 3 baseplate: no overlap (' + both.toFixed(3) + ' mm3)');
e = code(() => T.traySolid({ ...L, settings: { ...bs, depth: 22 }, items: tools }));
ok(e?.code === 'floor' && Math.abs(e.max - 21.25) < 0.01, 'a block counts the floor from the top of the feet: ' + e?.max);
const fb = T.fitToTools(M, T.cleanSettings({ kind: 'block', u: 1, v: 1, n: 2 }), a.items);
ok(fb.settings.u >= 3 && fb.settings.n >= 4 && T.checkTray(M, fb.settings, fb.items).length === 0, 'Fit sets the units: ' + [fb.settings.u, fb.settings.v, fb.settings.n]);

// a traced-like outline with many points stays one closed solid the app can hold
const blob = Array.from({ length: 300 }, (_, i) => { const t = i / 300 * Math.PI * 2, rad = 25 + 4 * Math.sin(7 * t) + 0.2 * (i % 2); return [rad * 1.8 * Math.cos(t), rad * Math.sin(t)]; });
for (const kind of ['tray', 'block']) {
  const h = T.traySolid({ ...L, settings: { ...set, kind, u: 5, v: 3 }, items: [item('blob', blob, -40, 0), item('blob2', blob, 55, 0, { angle: 90, recess: 2 })] });
  const model = new MD.Model(), d = TM.trayDef(model, h.tris, 'tray');
  ok(MD.solidInfo(d).closed && Math.abs(MD.solidInfo(d).volume * 1e9 - h.stats.volume) / h.stats.volume < 1e-4, kind + ' with curved outlines is a closed solid group in the model (' + h.tris.length + ' triangles)');
}
// MW.1589: magnet and screw holes under the feet of a grid block
{
  const base = { kind: 'block', u: 2, v: 1, n: 4, clearance: 0.5, depth: 10 };
  const one = [item('pen', rect(50, 10), 0, 0, { recess: 0 })];
  const places = []; for (const cx of [-21, 21]) for (const sx of [-13, 13]) for (const sy of [-13, 13]) places.push([cx + sx, sy]);
  const make = (extra) => T.traySolid({ ...L, settings: { ...base, ...extra }, items: one });
  // vertices at height z on a circle of radius r round a hole place
  const ring = (tris, p, z, r) => new Set(tris.flat().filter((v) => Math.abs(v[2] - z) < 1e-3 && Math.abs(Math.hypot(v[0] - p[0], v[1] - p[1]) - r) < 2e-3).map(key)).size;
  const rings = (tris, z, r) => places.filter((p) => ring(tris, p, z, r) >= 24).length;
  const plain = make({});
  const old = T.cleanSettings(base);
  ok(old.holes === 'none' && old.magnetD === 6.5 && old.magnetH === 2.4 && old.screwD === 3 && old.screwH === 6, 'a record without holes reads as none, with the bin sizes');
  ok(plain.stats.holes === 0 && JSON.stringify(make({ holes: 'none', magnetD: 5, screwH: 9 }).tris) === JSON.stringify(plain.tris), 'holes none: the same triangles as before');
  const poly = (d) => 12 * (d / 2) ** 2 * Math.sin(Math.PI / 12);   // area of the 24-sided hole
  for (const [holes, count, vol] of [['magnet', 8, 8 * poly(6.5) * 2.4], ['screw', 8, 8 * poly(3) * 6], ['both', 16, 8 * (poly(6.5) * 2.4 + poly(3) * 3.6)]]) {
    const h = make({ holes });
    ok(h.stats.holes === count && open(h.tris) === 0, holes + ': ' + h.stats.holes + ' holes, closed');
    ok(Math.abs(plain.stats.volume - h.stats.volume - vol) < 0.5, holes + ': volume of the holes ' + (plain.stats.volume - h.stats.volume).toFixed(2) + ' for ' + vol.toFixed(2));
    if (holes !== 'screw') ok(rings(h.tris, 0, 3.25) === 8 && rings(h.tris, 2.4, 3.25) === 8, holes + ': 8 magnet holes 6.5 across, 2.4 deep, at the bin places');
    if (holes !== 'magnet') ok(rings(h.tris, 6, 1.5) === 8, holes + ': 8 screw holes 3 across, 6 deep');
  }
  const typed = make({ holes: 'both', magnetD: 5, magnetH: 1.5, screwD: 2, screwH: 4 });
  ok(rings(typed.tris, 0, 2.5) === 8 && rings(typed.tris, 1.5, 2.5) === 8 && rings(typed.tris, 4, 1) === 8, 'typed sizes are used');
  const inside = make({ holes: 'both', screwH: 2 });
  ok(inside.stats.holes === 8, 'a screw hole inside the magnet hole is not counted');
  // the holes are cut where the bin cuts them
  const bin = B.binSolid({ u: 2, v: 1, n: 4, holes: 'both', join: L.join, cut: (k, c) => PS.booleanTris(M, [k], [c], 'subtract') });
  ok(rings(bin.tris, 2.4, 3.25) === 8 && rings(bin.tris, 6, 1.5) === 8, 'the grid bin has the same holes');
  // the lowest pocket floor must stay 0.6 above the hole: floor at 28 - 20 = 8 mm, screw 12 deep
  const deep = { holes: 'screw', screwH: 12, depth: 20 };
  let e = code(() => make(deep));
  ok(e?.code === 'holes' && e.depth === 12 && e.floor === 8 && e.need === 12.6 && e.i === 0, 'screw holes under a deep pocket refused: ' + JSON.stringify([e?.code, e?.depth, e?.floor, e?.need]));
  ok(make({ ...deep, screwH: 7.4 }).stats.holes === 8, 'exactly 0.6 mm left is allowed');
  ok(code(() => make({ ...deep, screwH: 7.5 }))?.code === 'holes', '0.5 mm left is refused');
  e = code(() => T.traySolid({ ...L, settings: { ...base, holes: 'screw', screwH: 12, depth: 10 }, items: [one[0], item('deep', rect(30, 8), 0, 14, { recess: 0, depth: 20 })] }));
  ok(e?.code === 'holes' && e.i === 1, 'the lowest floor is the one named');
  e = code(() => make({ holes: 'magnet', magnetD: 8 }));
  ok(e?.code === 'holefit' && e.max === 7, 'a magnet too wide for the foot: ' + e?.code);
  ok(make({ holes: 'screw', magnetD: 8 }).stats.holes === 8, 'magnet width does not matter for screw holes');
  // not a block: ignored
  const flat = { kind: 'tray', l: 100, w: 60, h: 25, depth: 15 };
  const t1 = T.traySolid({ ...L, settings: flat, items: one }), t2 = T.traySolid({ ...L, settings: { ...flat, holes: 'both', screwH: 12 }, items: one });
  ok(t2.stats.holes === 0 && JSON.stringify(t1.tris) === JSON.stringify(t2.tris), 'a tray that is not a block ignores the holes');
  // Fit keeps the block tall enough for the holes
  const fh = T.fitToTools(M, T.cleanSettings({ ...base, holes: 'screw', screwH: 12, n: 2, depth: 10 }), one);
  ok(T.checkTray(M, fh.settings, fh.items).length === 0 && fh.settings.n === 4, 'Fit leaves room for the holes: n ' + fh.settings.n);
  // the placed tray is a closed solid in the model, and the record keeps the holes
  const model = new MD.Model(), h = make({ holes: 'both' }), d = TM.trayDef(model, h.tris, 'tray');
  ok(MD.solidInfo(d).closed, 'holed block is a closed solid group');
  const rec = (await imp('tool-tray-record.js')).cleanTray({ settings: { ...base, holes: 'both', screwH: 9 }, items: one });
  ok(rec.settings.holes === 'both' && rec.settings.screwH === 9 && T.cleanSettings({ holes: 'x', screwH: 99 }).holes === 'none' && T.cleanSettings({ screwH: 99 }).screwH === 12, 'kept and cleaned');
}
console.log('tool-tray-solid: ' + (n - bad) + ' ok, ' + bad + ' failed');
process.exit(bad ? 1 : 0);

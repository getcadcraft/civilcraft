#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-cellgrid.mjs — MW.27: Cell grid (cellgrid.js, cellgrid-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Counts and removed volumes in closed form (the counts come from a brute-force lattice written here, not from the code under test),
 * each shape and layout, whole against clip, a face as the outline (clear of an existing hole), islands, depth, refusals in words,
 * a parameter, suppress, the version 8 round trip, tampered files, and 2,000 cells (the time is reported).
 *   node tools/partcraft-test/test-cellgrid.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const CG = await import(DEV + 'cellgrid.js'), CM = await import(DEV + 'cellgrid-mesh.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };

/** plate W x H x 3 (front plane, so its end face is the top) and, on that face, a sketch drawn by `draw`. */
const PL = { W: 100, H: 60, T: 3 };
const plate = (draw) => {
  const part = P.newPart('Plate');
  const a = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [PL.W, PL.H]));
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: PL.T });
  const sk = draw ? sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, draw) : null;
  return { part, ex, sk };
};
const rect = (w, h) => (s) => S.addRect(s, [PL.W / 2 - w / 2, PL.H / 2 - h / 2], [PL.W / 2 + w / 2, PL.H / 2 + h / 2]);
const PLATE_VOL = PL.W * PL.H * PL.T;
const grid = (part, sk, props = {}) => P.addFeature(part, 'cellgrid', { sketch: sk.id, ...props });

/** Brute force, written here: lattice places over a w x h rectangle (centred), cells fully inside it. Independent of cellgrid.js. */
function brute({ shape, size, wall, slotLength = 12, layout = 'staggered', angle = 0, w, h, at = [0, 0], rc = [0, 0], hole = 0 }) {
  const p = size + wall, a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  let pu = p, pv = p, off = 0, stag = layout === 'staggered';
  if (shape === 'hexagon') { pv = p * Math.sqrt(3) / 2; off = p / 2; }
  else if (shape === 'circle' && stag) { pv = p * Math.sqrt(3) / 2; off = p / 2; }
  else if (shape === 'square' && stag) off = p / 2;
  else if (shape === 'slot') { pu = slotLength + wall; pv = p; off = stag ? pu / 2 : 0; }
  const pts = [];
  if (shape === 'square') pts.push([-size / 2, -size / 2], [size / 2, -size / 2], [size / 2, size / 2], [-size / 2, size / 2]);
  else if (shape === 'hexagon') for (let k = 0; k < 6; k++) pts.push([size / Math.sqrt(3) * Math.cos(Math.PI / 6 + k * Math.PI / 3), size / Math.sqrt(3) * Math.sin(Math.PI / 6 + k * Math.PI / 3)]);
  else if (shape === 'circle') for (let k = 0; k < 64; k++) pts.push([size / 2 * Math.cos(2 * Math.PI * k / 64), size / 2 * Math.sin(2 * Math.PI * k / 64)]);
  else { const r = size / 2, L = slotLength / 2 - r; for (let k = 0; k <= 32; k++) { const t = -Math.PI / 2 + Math.PI * k / 32; pts.push([L + r * Math.cos(t), r * Math.sin(t)]); } for (let k = 0; k <= 32; k++) { const t = Math.PI / 2 + Math.PI * k / 32; pts.push([-L + r * Math.cos(t), r * Math.sin(t)]); } }
  let n = 0;
  const centres = [];
  for (let j = -200; j <= 200; j++) for (let i = -200; i <= 200; i++) {
    const lx = i * pu + (Math.abs(j) % 2 ? off : 0), ly = j * pv;
    const cx = at[0] + lx * c - ly * s, cy = at[1] + lx * s + ly * c;
    let inside = true;
    for (const q of pts) { const x = cx + q[0] * c - q[1] * s, y = cy + q[0] * s + q[1] * c; if (Math.abs(x - rc[0]) > w / 2 + 1e-9 || Math.abs(y - rc[1]) > h / 2 + 1e-9) { inside = false; break; } }
    if (inside && hole > 0) {   // a round hole at the origin: the whole cell outline stays `hole` away from it
      for (let q = 0; q < pts.length && inside; q++) {
        const a0 = pts[q], b0 = pts[(q + 1) % pts.length];
        const ax = cx + a0[0] * c - a0[1] * s, ay = cy + a0[0] * s + a0[1] * c, bx = cx + b0[0] * c - b0[1] * s, by = cy + b0[0] * s + b0[1] * c;
        const vx = bx - ax, vy = by - ay, u = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / (vx * vx + vy * vy)));
        if (Math.hypot(ax + u * vx, ay + u * vy) < hole) inside = false;
      }
    }
    if (inside) { n++; centres.push([cx, cy]); }
  }
  return { n, centres };
}
const exactArea = (f) => CG.cellArea(f);
const removed = (r) => PLATE_VOL - r.stats.volume;

section('Defaults, registered fields, names');
{
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk);
  ok(f.name === 'CellGrid1' && f.shape === 'hexagon' && f.size === 6 && f.wall === 1.5 && f.margin === 2 && f.end === 'through' && f.edge === 'whole' && f.side === 'in', 'defaults: hexagon 6, wall 1.5, margin 2, through, whole');
  const PP = await import(DEV + 'params-part.js');
  const keys = Object.keys(PP.PARAM_FIELDS.cellgrid || {});
  ok(['size', 'slotLength', 'wall', 'margin', 'depth', 'angle'].every((k) => keys.includes(k)), 'sizes registered as parameter fields: ' + keys.join());
  ok(PP.PARAM_FIELDS.cellgrid.slotLength.when(f) === false && PP.PARAM_FIELDS.cellgrid.depth.when(f) === false, 'slot length and depth show only when needed');
}

section('Acceptance 1 and 2: 60 x 30 rectangle, hexagon 6, wall 1.5, margin 2, through');
{
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk);
  const r = build(part);
  ok(okAll(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const info = r.results.get(f.id).info;
  const expect = 19;   // by hand: pitch 7.5, rows 6.495 apart, 3 rows of 7, 6, 6 hexagons in the 56 x 26 area
  ok(brute({ shape: 'hexagon', size: 6, wall: 1.5, w: 56, h: 26 }).n === expect, 'the brute force here agrees with the hand count: ' + brute({ shape: 'hexagon', size: 6, wall: 1.5, w: 56, h: 26 }).n);
  ok(info.cells === expect, `${info.cells} cells (closed form ${expect})`);
  const A = exactArea(f);
  ok(near(removed(r) / (expect * A * 3), 1, 0.005), `removed ${removed(r).toFixed(2)} vs ${expect} x ${A.toFixed(4)} x 3 = ${(expect * A * 3).toFixed(2)}`);
  ok(near(info.openArea, expect * A, 1e-6) && near(info.insetArea, 56 * 26, 1e-6) && near(info.open, 100 * expect * A / (56 * 26), 1e-3), `open share ${info.open} % of the 56 x 26 area; smallest wall ${info.wall}`);
  ok(closed(r.mesh) && r.stats.volume > 0, 'one closed shell');
  // none of the cuts crosses the margin: every vertex of the mesh that is not on the plate's outer faces lies inside the 56 x 26 area
  const Pp = r.mesh.positions; let out = 0;
  for (let i = 0; i < Pp.length; i += 3) { const x = Pp[i], y = Pp[i + 1]; const edge = x < 1e-6 || x > 100 - 1e-6 || y < 1e-6 || y > 60 - 1e-6; if (!edge && (Math.abs(x - 50) > 28 + 1e-6 || Math.abs(y - 30) > 13 + 1e-6)) out++; }
  ok(out === 0, `no cell wall vertex outside the 56 x 26 area (margin 2 kept): ${out} outside`);
  const nm = r.faces.filter((q) => /\.cell:/.test(q.name || '')).length;
  ok(nm === expect * 6, `the cell walls are named: ${nm} named faces (6 a hexagon x ${expect})`);
}

section('Acceptance 3: 80 x 30, and a parameter');
{
  const { part, sk } = plate(rect(80, 30));
  const f = grid(part, sk);
  const r = build(part);
  ok(r.results.get(f.id).info.cells === brute({ shape: 'hexagon', size: 6, wall: 1.5, w: 76, h: 26 }).n && r.results.get(f.id).info.cells === 29, 'more cells: ' + r.results.get(f.id).info.cells + ' (closed form 29)');
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'cs', expr: '8' }], links: [{ target: `${f.id}.size`, expr: 'cs' }] };
  const ap = PP.applyPartParams(part);
  const r2 = build(part);
  const want = brute({ shape: 'hexagon', size: 8, wall: 1.5, w: 76, h: 26 }).n;
  ok(ap.ok !== false && f.size === 8 && r2.results.get(f.id).info.cells === want, `parameter cs = 8: size ${f.size}, ${r2.results.get(f.id).info.cells} cells (closed form ${want})`);
  part.params.vars[0].expr = '5';
  PP.applyPartParams(part);
  const r3 = build(part);
  ok(f.size === 5 && r3.results.get(f.id).info.cells === brute({ shape: 'hexagon', size: 5, wall: 1.5, w: 76, h: 26 }).n, `edit the parameter to 5: the grid follows, ${r3.results.get(f.id).info.cells} cells`);
}

section('Acceptance 4: shapes and layouts');
for (const c of [
  { shape: 'circle', layout: 'staggered', angle: 30, size: 5, wall: 1.7 },
  { shape: 'circle', layout: 'straight', angle: 0, size: 5, wall: 1.7 },
  { shape: 'square', layout: 'straight', angle: 0, size: 5, wall: 1.7 },
  { shape: 'square', layout: 'staggered', angle: 0, size: 5, wall: 1.7 },
  { shape: 'square', layout: 'straight', angle: 20, size: 5, wall: 1.7 },
  { shape: 'slot', layout: 'straight', angle: 0, size: 3, slotLength: 12, wall: 1.7 },
  { shape: 'slot', layout: 'staggered', angle: 90, size: 3, slotLength: 12, wall: 1.7 },
  { shape: 'hexagon', layout: 'straight', angle: 15, size: 7, wall: 1.2 },   // a hexagon is always staggered: layout is ignored
]) {
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk, c);
  const r = build(part);
  const label = `${c.shape} ${c.layout} angle ${c.angle}`;
  if (!okAll(r)) { ok(false, label + ' builds: ' + r.results.get(f.id).message); continue; }
  const info = r.results.get(f.id).info;
  const bl = brute({ ...c, layout: c.shape === 'hexagon' ? 'staggered' : c.layout, w: 56, h: 26 });
  ok(info.cells === bl.n && bl.n > 0, `${label}: ${info.cells} cells, brute force ${bl.n}`);
  const A = CG.facetArea(f, 64);
  ok(near(removed(r) / (info.cells * A * 3), 1, 0.005), `${label}: removed ${removed(r).toFixed(2)} vs ${(info.cells * A * 3).toFixed(2)} (faceted cells)`);
  ok(closed(r.mesh), `${label}: closed shell`);
  const cen = CM.cellCentres(M, [[[20, 15], [80, 15], [80, 45], [20, 45]].map(([x, y]) => [x - 50, y - 30])], f, { res: 64 });
  ok(cen.length === bl.n && bl.centres.every((q) => cen.some((z) => Math.hypot(z[0] - q[0], z[1] - q[1]) < 1e-6)), `${label}: the cell centres are the brute force's`);
}
{
  // circles staggered: neighbours are one pitch apart, in rows 60 degrees apart (turned rows)
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk, { shape: 'circle', layout: 'staggered', angle: 30, size: 5, wall: 1.7 });
  const cen = CM.cellCentres(M, [[[-30, -15], [30, -15], [30, 15], [-30, 15]]], f, { res: 64 });
  const p = 6.7; let near6 = 0;
  for (const a of cen) { const d = cen.filter((b) => b !== a).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])).sort((x, y) => x - y); if (d[0] > p - 1e-6 && d[0] < p + 1e-6) near6++; }
  ok(near6 === cen.length, `every circle's nearest neighbour is one pitch (${p}) away: ${near6} of ${cen.length}`);
}

section('Acceptance 5: edge = clip on a circular outline');
{
  const { part, sk } = plate((s) => S.addCircle(s, [PL.W / 2, PL.H / 2], 28));
  const f = grid(part, sk, { size: 7, wall: 1.5, margin: 3, edge: 'clip' });
  const r = build(part);
  ok(okAll(r), 'clip builds: ' + (r.results.get(f.id).message || ''));
  const info = r.results.get(f.id).info;
  const circle = [...Array(64).keys()].map((k) => [28 * Math.cos(2 * Math.PI * k / 64), 28 * Math.sin(2 * Math.PI * k / 64)]);
  const ff = { ...f };
  const whole = CM.cellOutlines(M, [circle], { ...ff, edge: 'whole' }, { res: 64 });
  const clip = CM.cellOutlines(M, [circle], ff, { res: 64 });
  ok(clip.cells.length > whole.cells.length && info.cells === clip.cells.length && clip.clipped > 0, `clip has ${clip.cells.length} cells against ${whole.cells.length} whole; ${clip.clipped} cut at the edge`);
  // every vertex of every cell is inside the margin circle (radius 25) to 1e-6; none is a sliver thinner than the wall
  let maxR = 0; for (const c of clip.cells) for (const lp of c.loops) for (const q of lp) maxR = Math.max(maxR, Math.hypot(q[0], q[1]));
  ok(maxR <= 25 + 1e-6, `no cell goes past the margin circle: farthest ${maxR.toFixed(6)} (limit 25)`);
  let thin = 0;
  for (const c of clip.cells) {
    const cs = new M.CrossSection(c.loops, 'Positive'); const er = cs.offset(-0.75 + 1e-6, 'Miter', 2, 64);
    if (er.isEmpty()) thin++; er.delete(); cs.delete();
  }
  ok(thin === 0, `no cell piece is thinner than the wall (1.5): ${thin} thin`);
  ok(closed(r.mesh) && r.stats.volume < PLATE_VOL, 'one closed shell, material removed');
  const sum = clip.cells.reduce((a, c) => a + c.area, 0);
  ok(near(removed(r) / (sum * 3), 1, 0.005), `removed ${removed(r).toFixed(2)} vs clipped cell areas x 3 = ${(sum * 3).toFixed(2)}`);
}

section('Acceptance 6: depth 1 (pockets), the underside is closed');
{
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk, { end: 'depth', depth: 1 });
  const r = build(part);
  ok(okAll(r), 'builds');
  const A = exactArea(f);
  ok(near(removed(r) / (19 * A * 1), 1, 0.005), `removed ${removed(r).toFixed(2)} vs 19 x ${A.toFixed(3)} x 1`);
  ok(closed(r.mesh), 'closed shell');
  const floor = r.faces.filter((q) => /\.cellfloor$/.test(q.name || ''));
  ok(floor.length === 19, `19 pocket floors named cellfloor: ${floor.length}`);
  const under = r.faces.filter((q) => q.type === 'plane' && q.n && q.n[2] < -0.99);   // the underside: one face, full size
  ok(under.length >= 1 && near(Math.max(...under.map((q) => q.area)), PL.W * PL.H, 1e-6), 'the underside is whole: ' + Math.max(...under.map((q) => q.area)).toFixed(3));
  f.depth = 3;   // exactly as thick as the plate: a through cut by depth
  const r2 = build(part);
  ok(okAll(r2) && near(removed(r2) / (19 * A * 3), 1, 0.005), 'depth 3 = the plate: all the way through, removed 19 x A x 3');
}

section('Acceptance 7: a flat face as the outline, clear of an existing hole');
{
  const { part, ex } = plate(null);
  const hs = sketchOn(part, { kind: 'face', feature: ex.id, face: 'end' }, (s) => S.addCircle(s, [PL.W / 2, PL.H / 2], 6));
  P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', depth: PL.T });
  const base = build(part);
  ok(okAll(base) && near(PLATE_VOL - base.stats.volume, Math.PI * 36 * 3, 1), 'plate with a hole r6 builds');
  const f = P.addFeature(part, 'cellgrid', { faces: [{ name: `${ex.id}.end` }], size: 6, wall: 1.5, margin: 4 });
  const r = build(part);
  ok(okAll(r), 'a grid on the face builds: ' + (r.results.get(f.id).message || ''));
  const info = r.results.get(f.id).info;
  const lo = brute({ shape: 'hexagon', size: 6, wall: 1.5, w: 92, h: 52, hole: 10.1 }).n, hi = brute({ shape: 'hexagon', size: 6, wall: 1.5, w: 92, h: 52, hole: 9.95 }).n;
  ok(info.source === 'face' && info.cells >= lo && info.cells <= hi, `${info.cells} cells over the face; brute force with the hole kept ${lo}..${hi} away`);
  ok(closed(r.mesh), 'one closed shell');
  // no new cut wall within hole radius + margin (6 + 4 = 10) of the hole's axis (50, 30): every vertex there is on the hole wall (r 6)
  const Pp = r.mesh.positions; let bad = 0;
  for (let i = 0; i < Pp.length; i += 3) { const d = Math.hypot(Pp[i] - 50, Pp[i + 1] - 30); if (d > 6.05 && d < 10 - 1e-3) bad++; }
  ok(bad === 0, `no cell closer than the margin (4) to the hole: ${bad} stray vertices`);
  // the same grid on the plain face has more cells (the hole took some)
  const plain = plate(null); const f2 = P.addFeature(plain.part, 'cellgrid', { faces: [{ name: `${plain.ex.id}.end` }], size: 6, wall: 1.5, margin: 4 });
  const r2 = build(plain.part);
  ok(r2.results.get(f2.id).info.cells > info.cells, `the plain face holds more cells: ${r2.results.get(f2.id).info.cells} against ${info.cells}`);
  ok(near(r2.results.get(f2.id).info.insetArea, (PL.W - 8) * (PL.H - 8), 1e-3), 'the plain face less the margin: 92 x 52');
  // a lost face says so
  const a = plate(null); const g = P.addFeature(a.part, 'cellgrid', { faces: [{ name: 'f99.end' }] });
  const rb = build(a.part);
  ok(rb.results.get(g.id).status !== 'ok', 'a lost face is not built: ' + rb.results.get(g.id).message);
}

section('Islands and several outlines');
{
  const { part, sk } = plate((s) => { S.addRect(s, [10, 10], [90, 50]); S.addRect(s, [40, 20], [60, 40]); });   // a frame: an island hole inside
  const f = grid(part, sk, { size: 5, wall: 1.5, margin: 2 });
  const r = build(part);
  ok(okAll(r), 'a frame with a hole builds');
  const info = r.results.get(f.id).info;
  ok(near(info.insetArea, 76 * 36 - 24 * 24, 1e-6), `area between the loops, less the margin: ${info.insetArea}`);
  const cen = CM.cellCentres(M, [[[-40, -20], [40, -20], [40, 20], [-40, 20]], [[-10, -10], [10, -10], [10, 10], [-10, 10]]], f, { res: 64 });
  ok(cen.every(([x, y]) => !(Math.abs(x) < 12 + 2.5 - 1e-6 && Math.abs(y) < 12 + 2.5 - 1e-6)), 'no cell in the island\'s hole');
  const two = plate((s) => { S.addRect(s, [10, 10], [40, 50]); S.addRect(s, [60, 10], [90, 50]); });
  const f2 = grid(two.part, two.sk, { size: 5, wall: 1.5, margin: 2 });
  const r2 = build(two.part);
  // the grid is centred on the middle of both (x 12..88): each outline's area is 25 across the middle, 26 x 36 wide
  const per = [-25, 25].map((cx) => brute({ shape: 'hexagon', size: 5, wall: 1.5, w: 26, h: 36, rc: [cx, 0] }).n);
  ok(okAll(r2) && r2.results.get(f2.id).info.cells === per[0] + per[1], `two outlines: ${r2.results.get(f2.id).info.cells} cells, brute force ${per[0]} + ${per[1]}`);
}

section('Refusals in words (and the part is unchanged)');
{
  const tryCase = (label, props, draw, re, extra) => {
    const { part, sk } = plate(draw || rect(60, 30));
    const f = grid(part, sk, props);
    const r = build(part);
    const x = r.results.get(f.id);
    ok(x.status === 'error' && re.test(x.message), `${label}: ${x.message}`);
    ok(near(r.stats.volume, PLATE_VOL, 1e-6), `${label}: the part is unchanged (${r.stats.volume})`);
    void extra;
  };
  tryCase('margin 40 on 60 x 30 (acceptance 8)', { margin: 40 }, null, /margin/i);
  tryCase('wall 0', { wall: 0 }, null, /above zero|positive|more than zero/i);
  tryCase('size -1', { size: -1 }, null, /above zero|positive|more than zero/i);
  tryCase('negative margin', { margin: -1 }, null, /margin/i);
  tryCase('no cell fits', { size: 40, margin: 0, wall: 1 }, null, /no cell|fits/i);
  tryCase('slot shorter than wide', { shape: 'slot', size: 8, slotLength: 5 }, null, /slot/i);
  tryCase('more than 5,000 cells', { size: 0.5, wall: 0.3, margin: 0 }, rect(96, 56), /5,000/);
  tryCase('a grid that cuts the part in two', { size: 4, wall: 1, margin: 0, shape: 'square', layout: 'straight' }, (s) => S.addRect(s, [20, 20], [80, 22]), /two|piece|loose|no cell/i);
  tryCase('open sketch', {}, (s) => { S.addLine(s, [10, 10], [50, 10]); S.addLine(s, [50, 10], [50, 40]); }, /open|end|profile/i);
  tryCase('self-crossing sketch', {}, (s) => { S.addLine(s, [10, 10], [50, 40]); S.addLine(s, [50, 40], [50, 10]); S.addLine(s, [50, 10], [10, 40]); S.addLine(s, [10, 40], [10, 10]); }, /cross/i);
  tryCase('the cut leaves the part (side out from the top face)', { side: 'out' }, null, /part|side/i);
  const e = P.newPart('E'); const g = P.addFeature(e, 'cellgrid', {}); const re = build(e);
  ok(re.results.get(g.id).status === 'error' && /part/i.test(re.results.get(g.id).message), 'no body to cut: ' + re.results.get(g.id).message);
  const only = plate(rect(60, 30));
  const g2 = grid(only.part, only.sk);
  g2.sketch = null;
  const r5 = build(only.part);
  ok(r5.results.get(g2.id).status === 'error', 'no outline chosen: ' + r5.results.get(g2.id).message);
}

section('Suppress, undo order, Exact Solids falls back');
{
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk);
  f.suppressed = true;
  const r = build(part);
  ok(near(r.stats.volume, PLATE_VOL, 1e-6), 'suppressed: the plate is whole');
  f.suppressed = false;
  ok(build(part).stats.volume < PLATE_VOL, 'unsuppressed: cut again');
  P.deleteFeature?.(part, sk.id);
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('cellgrid'), 'cellgrid is not in KRN_BUILT: Exact Solids falls back to the default kernel');
  ok(P.dependsOn(f).includes(sk.id), 'the grid depends on its sketch');
}

section('Save and open (version 8), tampered files');
{
  const { part, sk } = plate(rect(60, 30));
  const f = grid(part, sk, { shape: 'slot', slotLength: 14, size: 3, edge: 'clip', end: 'depth', depth: 1.5, angle: 20, at: [1, -2], side: 'in' });
  const txt = P.toJSON(part);
  const back = P.readPart(txt);
  const g = back.features.find((x) => x.type === 'cellgrid');
  ok(g && g.shape === 'slot' && g.slotLength === 14 && g.edge === 'clip' && g.depth === 1.5 && g.angle === 20 && g.at[0] === 1 && g.at[1] === -2 && g.sketch === sk.id, 'round trip keeps the fields');
  ok(JSON.parse(txt).version === 8, 'file version 8: ' + JSON.parse(txt).version);
  const r1 = build(part), r2 = build(back);
  ok(okAll(r2) && near(r1.stats.volume, r2.stats.volume, 1e-6), 'the reopened part builds the same: ' + r2.stats.volume.toFixed(3));
  for (const [k, v] of [['shape', 'star'], ['size', 'a'], ['wall', 0], ['margin', -1], ['layout', 'x'], ['edge', 'x'], ['end', 'x'], ['side', 'x'], ['at', [1]], ['sketch', 'f99'], ['angle', 1e9], ['faces', [{ name: 'f1.end' }]], ['depth', 0]]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'cellgrid')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} refused: ${err}`);
  }
}

section('2,000 cells: the time');
{
  const { part, sk } = plate((s) => S.addRect(s, [2, 2], [98, 58]));
  const f = grid(part, sk, { shape: 'hexagon', size: 1.0, wall: 0.4, margin: 1 });
  const t0 = Date.now();
  const r = build(part);
  const ms = Date.now() - t0;
  const info = r.results.get(f.id).info;
  ok(okAll(r) && info.cells > 1500 && info.cells <= 5000, `${info.cells} cells, built in ${ms} ms (${info.ms} ms in the feature), walls named: ${info.named}`);
  ok(ms < 20000, 'in a few seconds: ' + ms + ' ms');
  const A = exactArea(f);
  ok(near(removed(r) / (info.cells * A * 3), 1, 0.005), `removed ${removed(r).toFixed(2)} vs ${(info.cells * A * 3).toFixed(2)}`);
  console.log(`  (2,000 cells: ${info.cells} cells, ${ms} ms)`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

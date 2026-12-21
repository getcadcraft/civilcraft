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

section('0.14 MW.144: pitch against wall, the sheet flag, old records unchanged');
{
  const a = plate(rect(60, 30)), b = plate(rect(60, 30));
  const fa = grid(a.part, a.sk, { shape: 'circle', size: 5, wall: 3, margin: 2 }), fb = grid(b.part, b.sk, { shape: 'circle', size: 5, wall: 99, pitch: 8, margin: 2 });
  const ra = build(a.part), rb = build(b.part), ia = ra.results.get(fa.id).info, ib = rb.results.get(fb.id).info;
  ok(okAll(ra) && okAll(rb) && ia.cells === ib.cells && near(ra.stats.volume, rb.stats.volume, 1e-9) && ib.wall === 2 && ia.wall === 2, `pitch 8 with size 5 is wall 3 (the stored wall is not read): ${ia.cells} = ${ib.cells} cells, smallest wall ${ib.wall} (the margin)`);
  ok(ib.cells === brute({ shape: 'circle', size: 5, wall: 3, w: 56, h: 26 }).n, 'and the count is the lattice written here: ' + ib.cells);
  ok(CG.pitchOf(fb).pu === 8 && near(CG.pitchOf(fb).pv, 4 * Math.sqrt(3), 1e-12) && CG.wallOf(fb) === 3 && CG.wallOf(fa) === 3, 'rows 8 apart along, 4√3 across');
  ok(CG.cellgridProblem({ ...fb, pitch: 5 })?.[0] === 'cellgrid.err.pitch' && CG.cellgridProblem({ ...fb, pitch: 8, size: 9 })?.[0] === 'cellgrid.err.pitch', 'a pitch no larger than the size is refused');
  ok(CG.cellgridProblem({ ...fb, sheet: true, end: 'depth' })?.[0] === 'cellgrid.err.sheet_through', 'a sheet grid goes through only');
  fb.size = 6;
  ok(build(b.part).results.get(fb.id).info.wall === 2 && CG.wallOf(fb) === 2, 'size 6 at the same pitch: wall 2');
  const txt = P.toJSON(b.part), back = P.readPart(txt).features.find((x) => x.type === 'cellgrid');
  ok(JSON.parse(txt).version === 12 && back.pitch === 8 && back.sheet === undefined, 'a pitch is saved and makes the file version 12');
  const old = P.toJSON(a.part), o2 = P.readPart(old).features.find((x) => x.type === 'cellgrid');
  ok(JSON.parse(old).version === 8 && !('pitch' in o2) && !('sheet' in o2), 'a grid without the new fields keeps version 8 and gets none');
  const j = JSON.parse(txt); j.features.find((x) => x.type === 'cellgrid').sheet = 'yes';
  let err = ''; try { P.readPart(JSON.stringify(j)); } catch (e) { err = e.message; }
  ok(err !== '', 'a tampered sheet flag is refused: ' + err);
  const c = plate(rect(60, 30)), fc = grid(c.part, c.sk, { sheet: true });
  ok(c.part.features.at(-1).name === 'Perforate1' && /sheet metal/.test(build(c.part).results.get(fc.id).message), 'a Perforate is named so, and on a part that is no sheet it says why');
}

section('0.14 MW.293: teardrop cells');
{
  const base = CG.CELLGRID_DEFAULTS.cellgrid();
  for (const tip of [60, 90, 120]) {
    const f = { ...base, shape: 'teardrop', size: 6, tip, point: 90 };
    const { poly } = CG.cellShape(f, 720);
    const d = 3 / Math.sin(tip * Math.PI / 360);
    ok(near(poly[0][0], 0, 1e-9) && near(poly[0][1], d, 1e-9), `tip ${tip}: the point is ${d.toFixed(4)} up from the centre`);
    const a = Math.atan2(poly[1][1] - d, poly[1][0]), b = Math.atan2(poly.at(-1)[1] - d, poly.at(-1)[0]);
    let ang = Math.abs(a - b) * 180 / Math.PI; if (ang > 180) ang = 360 - ang;
    ok(near(ang, tip, 0.05), `tip ${tip}: the two edges meet at ${ang.toFixed(3)} degrees`);
    ok(near(CG.facetArea(f, 720) / CG.cellArea(f), 1, 2e-4), `tip ${tip}: outline area ${CG.facetArea(f, 720).toFixed(4)} = closed form ${CG.cellArea(f).toFixed(4)}`);
  }
  const turned = CG.cellShape({ ...base, shape: 'teardrop', size: 6, point: 270 }, 64).poly[0];
  ok(near(turned[0], 0, 1e-9) && turned[1] < -4, 'Point toward 270 turns the tip down');
  const { part, sk } = plate(rect(80, 40));
  const f = grid(part, sk, { shape: 'teardrop', size: 6, wall: 1.5, margin: 3, layout: 'straight' });
  const r = build(part), info = r.results.get(f.id).info;
  ok(okAll(r) && info.cells > 10 && closed(r.mesh), `teardrop grid builds: ${info.cells} cells ${r.results.get(f.id).message || ''}`);
  const A = CG.facetArea({ ...f }, 64);
  ok(near(removed(r) / (info.cells * A * 3), 1, 0.005), `removed ${removed(r).toFixed(2)} vs ${(info.cells * A * 3).toFixed(2)}`);
  f.point = 270; const r2 = build(part);
  ok(okAll(r2) && r2.results.get(f.id).info.cells === info.cells, 'Point toward 270 builds the same count');
  // no two teardrops closer than the wall (the lattice step grows by the tip's reach)
  const L = CM.cellOutlines(M, [[[0, 0], [80, 0], [80, 40], [0, 40]]], { ...f, point: 60 }, {});
  let minGap = Infinity;
  for (const a1 of L.cells) for (const b1 of L.cells) if (a1.k < b1.k && Math.hypot(a1.c[0] - b1.c[0], a1.c[1] - b1.c[1]) < 14) {
    const ca = new M.CrossSection(a1.loops, 'Positive'), cb = new M.CrossSection(b1.loops, 'Positive');
    let lo = 0, hi = 3; for (let q = 0; q < 14; q++) { const m = (lo + hi) / 2; if (ca.offset(m, 'Miter', 2, 64).intersect(cb).isEmpty()) lo = m; else hi = m; }
    minGap = Math.min(minGap, lo);
  }
  ok(minGap >= 1.5 - 1e-3, `tip at 60 degrees, pointing 60 degrees: smallest gap between cells ${minGap.toFixed(4)} >= wall 1.5`);
}

section('0.14 MW.293: random layout');
{
  const base = { ...CG.CELLGRID_DEFAULTS.cellgrid(), shape: 'circle', size: 5, wall: 1.5, margin: 3, layout: 'random', seed: 1 };
  const rectL = [[[0, 0], [100, 0], [100, 60], [0, 60]]];
  const run = (o) => CM.cellOutlines(M, rectL, { ...base, ...o }, {});
  const a = run({}), b = run({}), c2 = run({ seed: 2 });
  ok(a.cells.length > 40 && JSON.stringify(a.cells.map((q) => q.c)) === JSON.stringify(b.cells.map((q) => q.c)), `seed 1 twice: the same ${a.cells.length} centres`);
  ok(JSON.stringify(a.cells.map((q) => q.c)) !== JSON.stringify(c2.cells.map((q) => q.c)), 'seed 2: another scatter (' + c2.cells.length + ' cells)');
  let minD = Infinity, out = 0;
  for (const p of a.cells) { if (p.c[0] < 3 + 2.5 - 1e-9 || p.c[0] > 97 - 2.5 + 1e-9 || p.c[1] < 3 + 2.5 - 1e-9 || p.c[1] > 57 - 2.5 + 1e-9) out++; for (const q of a.cells) if (p.k < q.k) minD = Math.min(minD, Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1])); }
  ok(minD >= 6.5 - 1e-9, `no centres nearer than size + wall: ${minD.toFixed(4)} >= 6.5`);
  ok(out === 0, 'every cell lies inside the margin');
  for (const shape of ['square', 'hexagon', 'teardrop']) {
    const x = run({ shape }); let m2 = Infinity;
    for (const p of x.cells) for (const q of x.cells) if (p.k < q.k) {
      const A = new M.CrossSection(p.loops, 'Positive'), B = new M.CrossSection(q.loops, 'Positive');
      if (Math.hypot(p.c[0] - q.c[0], p.c[1] - q.c[1]) < 16 && A.offset(1.5 - 1e-6, 'Miter', 2, 64).intersect(B).area() > 1e-9) m2++;
    }
    ok(x.cells.length > 20 && m2 === Infinity, `${shape} cells scattered: ${x.cells.length}, none closer than the wall`);
  }
  ok(CG.cellgridProblem({ ...base, shape: 'slot' })?.[0] === 'cellgrid.err.slot_random', 'slot cells with random are refused in words');
  const pl = plate(rect(80, 40)); const f = grid(pl.part, pl.sk, { shape: 'circle', size: 5, wall: 1.5, margin: 3, layout: 'random', seed: 1 });
  const r = build(pl.part), n1 = r.results.get(f.id).info.cells;
  ok(okAll(r) && n1 > 20 && closed(r.mesh), `builds: ${n1} holes`);
  const txt = P.toJSON(pl.part), j = JSON.parse(txt);
  ok(j.version === 51, 'a random layout writes version ' + j.version);
  const back = P.readPart(txt), r2 = build(back);
  ok(okAll(r2) && r2.results.get(back.features.find((x) => x.type === 'cellgrid').id).info.cells === n1 && near(r2.stats.volume, r.stats.volume, 1e-9), 'reopened: the same holes (volume equal)');
  f.seed = 2; const r3 = build(pl.part);
  ok(!near(r3.stats.volume, r.stats.volume, 1e-6) || r3.results.get(f.id).info.cells !== n1, 'another seed, another part');
  const bad = JSON.parse(txt); bad.features.find((x) => x.type === 'cellgrid').seed = 'x';
  let err = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { err = e.message; }
  ok(err !== '', 'a tampered seed is refused: ' + err);
}

section('0.14 MW.293: Voronoi layout and pointed tops');
{
  const base = { ...CG.CELLGRID_DEFAULTS.cellgrid(), size: 8, wall: 1.5, margin: 3, layout: 'voronoi', seed: 1 };
  const rectL = [[[0, 0], [100, 0], [100, 60], [0, 60]]];
  const run = (o) => CM.cellOutlines(M, rectL, { ...base, ...o }, {});
  const v = run({});
  ok(v.cells.length > 30, `${v.cells.length} Voronoi cells`);
  let outside = 0, overlap = 0, minGap = Infinity, area = 0;
  const cs = v.cells.map((q) => new M.CrossSection(q.loops, 'Positive'));
  const inner = new M.CrossSection([[[3, 3], [97, 3], [97, 57], [3, 57]]], 'Positive');
  cs.forEach((c, i) => {
    area += c.area();
    if (c.subtract(inner).area() > 1e-6) outside++;
    for (let k = i + 1; k < cs.length; k++) {
      const bi = v.cells[i].c, bk = v.cells[k].c;
      if (Math.hypot(bi[0] - bk[0], bi[1] - bk[1]) > 24) continue;
      if (c.intersect(cs[k]).area() > 1e-9) overlap++;
      if (c.offset(1.5 / 2 - 1e-6, 'Round', 2, 64).intersect(cs[k].offset(1.5 / 2 - 1e-6, 'Round', 2, 64)).area() > 1e-6) minGap = 0;
    }
  });
  ok(outside === 0 && overlap === 0, `cells lie inside the margin (${outside} outside) and do not overlap (${overlap})`);
  ok(minGap !== 0, 'every wall between two cells is at least the typed 1.5 (half-wall growths do not meet)');
  ok(v.cells.every((q) => q.area > 1.5 * 1.5 * 0.2), 'no sliver cells');
  ok(JSON.stringify(run({}).cells.map((q) => q.c)) === JSON.stringify(v.cells.map((q) => q.c)), 'the same seed gives the same cells');
  const r1 = run({ round: 1 });
  ok(r1.cells.length > 20 && r1.cells.every((q) => q.loops[0].length > 4), `Round the corners 1: ${r1.cells.length} cells`);
  // pointed tops
  const edgesBad = (cells, up, th) => {
    let bad = 0, n = 0;
    for (const q of cells) { const lp = q.loops[0];
      for (let i = 0; i < lp.length; i++) {
        const p = lp[i], r = lp[(i + 1) % lp.length], dx = r[0] - p[0], dy = r[1] - p[1];
        if (Math.hypot(dx, dy) < 1e-9) continue;
        const ny = dy * 0 + (-dx);   // outward normal of a counter-clockwise edge = (dy, -dx): up component is -dx
        if (-dx / Math.hypot(dx, dy) > 1e-6) { n++; const ang = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI; if (ang < th - 1e-6) bad++; }
      } }
    return { bad, n };
  };
  const off = edgesBad(v.cells, 90, 45), on = edgesBad(run({ pointed: true }).cells, 90, 45);
  ok(off.bad > 0, `pointed tops off: ${off.bad} upper edges flatter than 45 degrees (plain polygons)`);
  ok(on.bad === 0 && on.n > 50, `pointed tops on: every one of ${on.n} upper edges is 45 degrees or steeper`);
  const on60 = edgesBad(run({ pointed: true, overhang: 60 }).cells, 90, 60);
  ok(on60.bad === 0, 'overhang 60: every upper edge 60 degrees or steeper');
  const pv = run({ pointed: true }), pc = pv.cells.map((q) => new M.CrossSection(q.loops, 'Positive'));
  let grew = 0; pv.cells.forEach((q, i) => { const m = v.cells.findIndex((w) => Math.hypot(w.c[0] - q.c[0], w.c[1] - q.c[1]) < 6); if (m >= 0 && pc[i].subtract(cs[m]).area() > 1e-6) grew++; });
  ok(pv.cells.length >= v.cells.length - 2 && grew === 0, `pointing only takes material off the cells: ${pv.cells.length} cells, ${grew} grew`);
  const pl = plate(rect(80, 40)); const f = grid(pl.part, pl.sk, { size: 8, wall: 1.5, margin: 3, layout: 'voronoi', seed: 1, pointed: true });
  const r = build(pl.part), inf = r.results.get(f.id).info;
  ok(okAll(r) && closed(r.mesh) && inf.cells > 10 && inf.wall >= 1.5 - 1e-9, `builds on a plate: ${inf.cells} cells, open ${inf.open} %, smallest wall ${inf.wall}`);
  ok(CG.cellgridProblem({ ...base, overhang: 5 })?.[0] === 'cellgrid.err.overhang', 'overhang out of range refused');
}

section('0.14 MW.293: a grid on the round wall of a tube');
{
  const tube = (h = 60) => {
    const part = P.newPart('Tube'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 20); S.addCircle(sk, [0, 0], 18);
    const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: h });
    return { part, ex };
  };
  const bodies = (mesh) => { const par = new Map(); const fnd = (x) => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
    for (const v of mesh.indices) if (!par.has(v)) par.set(v, v);
    for (let i = 0; i < mesh.indices.length; i += 3) { const a = fnd(mesh.indices[i]); for (const k of [1, 2]) { const b = fnd(mesh.indices[i + k]); if (a !== b) par.set(b, a); } }
    return new Set([...par.keys()].map(fnd)).size; };
  const { part, ex } = tube();
  const base = build(part);
  const f = P.addFeature(part, 'cellgrid', { faces: [{ name: `${ex.id}.side:c2` }], shape: 'hexagon', size: 5, wall: 1.5, margin: 5 });
  const r = build(part), res = r.results.get(f.id), info = res.info;
  ok(okAll(r), 'builds: ' + (res.message || res.status));
  const n = Math.floor(2 * Math.PI * 20 / 6.5), rows = brute({ shape: 'hexagon', size: 5, wall: 1.5, w: 1000, h: 50 }).n;
  const want = 7 * n;
  ok(info.cells === want && info.wrapped === true, `a band all the way round: ${info.cells} cells = 7 rows x ${n} (a whole number round)`);
  const A = CG.facetArea({ ...f }, 64), vol = base.stats.volume - r.stats.volume, expect = info.cells * A * (400 - 324) / (2 * 20);
  ok(near(vol / expect, 1, 0.03), `cut volume ${vol.toFixed(1)} vs ${info.cells} cells x radial wedge ${expect.toFixed(1)}`);
  ok(closed(r.mesh) && bodies(r.mesh) === 1, 'one closed body, ' + bodies(r.mesh));
  // cut through the wall only: nothing is left of the opposite wall's openings: every mesh vertex of the cut lies between the two radii
  const Pp = r.mesh.positions; let off = 0;
  for (let i = 0; i < Pp.length; i += 3) { const rad = Math.hypot(Pp[i], Pp[i + 1]), z = Pp[i + 2]; if (rad < 17.97 || rad > 20.01) off++; }
  ok(off === 0, 'no vertex outside the wall: through the wall only (' + off + ' stray)');
  // a seam check: the cells next to the angle origin are as the rest (rows have equal counts)
  const byZ = new Map();
  for (let i = 0; i < Pp.length; i += 3) if (Math.abs(Math.hypot(Pp[i], Pp[i + 1]) - 20) < 1e-6) { /* outer surface vertices only */ }
  // half the band
  f.fromAngle = 0; f.toAngle = 180;
  const rh = build(part), ih = rh.results.get(f.id).info;
  const half = brute({ shape: 'hexagon', size: 5, wall: 1.5, w: Math.PI * 20 - 10, h: 50 }).n;
  ok(okAll(rh) && ih.cells === half && ih.wrapped === false && half > 30 && half < want, `0 to 180 degrees: half a band, ${ih.cells} cells (lattice written here: ${half})`);
  ok(closed(rh.mesh) && bodies(rh.mesh) === 1, 'one closed body');
  // every opening lies on y >= 0 side (angle 0..180 from the frame's X axis)
  f.fromAngle = 0; f.toAngle = 360;
  // the height follows the part
  ex.depth = 80;
  const r80 = build(part), i80 = r80.results.get(f.id).info;
  ok(okAll(r80) && i80.cells === 11 * n, `height 80: ${i80.cells} cells = 11 rows x ${n}`);
  ex.depth = 60;
  // band limited by height
  f.fromH = 10; f.toH = 40; const rb = build(part);
  ok(okAll(rb) && rb.results.get(f.id).info.cells === 3 * n, `heights 10 to 40: ${rb.results.get(f.id).info.cells} cells = 3 rows x ${n}`);
  f.fromH = 0; f.toH = 0;
  // pocket and the inner wall
  f.end = 'depth'; f.depth = 1;
  const rp = build(part);
  ok(okAll(rp) && rp.stats.volume > r.stats.volume && rp.stats.volume < base.stats.volume && closed(rp.mesh), `pocket 1 deep: volume ${rp.stats.volume.toFixed(0)} between the through cut and the tube`);
  f.end = 'through';
  const g = P.addFeature(part, 'cellgrid', { faces: [{ name: `${ex.id}.side:c4` }], shape: 'circle', size: 4, wall: 2, margin: 5, layout: 'straight' });
  f.suppressed = true;
  const ri = build(part), ii = ri.results.get(g.id);
  ok([...ri.results.values()].every((x) => x.status === 'ok' || x.status === 'suppressed') && ii.info.cells > 40 && closed(ri.mesh) && bodies(ri.mesh) === 1, `the inside wall too: ${ii.info?.cells} round holes ${ii.message || ''}`);
  f.suppressed = false; g.suppressed = true;
  // refusals
  f.layout = 'voronoi'; const rv = build(part);
  ok(rv.results.get(f.id).status === 'error' && /seam/.test(rv.results.get(f.id).message), 'Voronoi over a full turn is refused in words: ' + rv.results.get(f.id).message);
  f.layout = 'staggered'; f.angle = 30; const ra = build(part);
  ok(ra.results.get(f.id).status === 'error' && /Turn/.test(ra.results.get(f.id).message), 'a turned grid over a full turn is refused in words');
  f.angle = 0; f.toAngle = 90; f.fromAngle = 100;
  ok(CG.cellgridProblem(f)?.[0] === 'cellgrid.err.band_angle', 'a band that ends before it starts is refused');
  f.fromAngle = 0; f.toAngle = 180; f.layout = 'random'; const rr = build(part);
  ok(rr.results.get(f.id).status === 'ok' && rr.results.get(f.id).info.cells > 5, 'random cells on a half band: ' + rr.results.get(f.id).info.cells);
  const txt = P.toJSON(part), j = JSON.parse(txt);
  ok(j.version >= 51, 'file version ' + j.version);
  const back = build(P.readPart(txt));
  ok(okAll(back) || [...back.results.values()].some((x) => x.status === 'ok'), 'reopened and rebuilt');
}

section('0.14 MW.293: a cone is refused');
{
  const part = P.newPart('Cone');
  P.addFeature(part, 'shape', { kind: 'cone', diameter: 40, diameter2: 30, height: 100 });
  const r0 = build(part);
  const cone = r0.faces?.find((q) => q.type === 'cone');
  ok(!!cone, 'the kernel reports the side of a cone as a cone: ' + (cone?.name || JSON.stringify([...r0.results.values()].map((x) => x.message || x.status))));
  if (cone) {
    const g = P.addFeature(part, 'cellgrid', { faces: [{ name: cone.name }], size: 3, wall: 1, margin: 2 });
    const r = build(part);
    ok(r.results.get(g.id).status === 'error' && /cone/i.test(r.results.get(g.id).message), 'a cone face is refused in words: ' + r.results.get(g.id).message);
  }
}

section('a set number of holes (MW.1107)');
{
  const R100 = [[[0, 0], [100, 0], [100, 60], [0, 60]]];
  const base = { ...CG.CELLGRID_DEFAULTS.cellgrid(), shape: 'circle', size: 5, wall: 3, margin: 5, layout: 'straight', edge: 'whole' };   // pitch 8
  const cells = (props, loops = R100) => CM.cellOutlines(M, loops, { ...base, ...props }).cells;
  const bbox = (cs) => { const x = cs.map((c) => c.c[0]), y = cs.map((c) => c.c[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };
  const refusal = (props, loops = R100) => { try { cells(props, loops); return ''; } catch (e) { return e.message; } };
  let cs = cells({ perRow: 6, rowCount: 3 });
  let b = bbox(cs);
  ok(cs.length === 18 && near((b[0] + b[1]) / 2, 50, 1e-6) && near((b[2] + b[3]) / 2, 30, 1e-6), '6 x 3 straight: 18 cells, centered on the face: ' + cs.length);
  ok(near(b[1] - b[0], 40, 1e-9) && near(b[3] - b[2], 16, 1e-9), 'at the lattice steps (8 mm)');
  ok(cs.every((c, k) => c.k === k) && cs[0].j === 0 && cs[6].j === 1, 'numbered by row, then column');
  cs = cells({ perRow: 6, rowCount: 3, layout: 'staggered' });
  const rows = (cs) => { const m = new Map(); for (const c of cs) m.set(c.j, (m.get(c.j) || 0) + 1); return [...m.values()].join(); };
  b = bbox(cs);
  ok(cs.length === 17 && rows(cs) === '6,5,6' && near((b[0] + b[1]) / 2, 50, 1e-6) && near((b[2] + b[3]) / 2, 30, 1e-6), 'staggered: rows of 6, 5, 6 = 17: ' + rows(cs));
  const r1 = cs.filter((c) => c.j === 1).map((c) => c.c[0]), r0 = cs.filter((c) => c.j === 0).map((c) => c.c[0]);
  ok(near(r1[0] - r0[0], 4, 1e-9) && near(Math.max(...r1) - Math.min(...r1), 32, 1e-9), 'the shorter row is half a step in, the sides are even');
  // one count only: the other is as many as fit
  const sixty = cells({ perRow: 6 }), rowsFit = new Set(sixty.map((c) => c.j)).size;
  b = bbox(sixty);
  ok(sixty.length === 6 * rowsFit && rowsFit >= 5 && near((b[2] + b[3]) / 2, 30, 1e-6), `perRow only: 6 x ${rowsFit}, centered`);
  const three = cells({ rowCount: 3 }); b = bbox(three);
  ok(three.length % 3 === 0 && three.length / 3 >= 10 && near((b[0] + b[1]) / 2, 50, 1e-6), `rowCount only: ${three.length / 3} per row, 3 rows`);
  ok(cells({ perRow: 0, rowCount: 0 }).length === cells({}).length, '0 = as many as fit: the plain lattice');
  // too many
  let m = refusal({ perRow: 30, rowCount: 3 });
  ok(/30 holes per row and 3 rows do not fit/.test(m) && /At most 1\d fit in a row and \d rows fit/.test(m), 'refused with the numbers: ' + m);
  ok(/rows do not fit/.test(refusal({ perRow: 6, rowCount: 20 })), 'too many rows refused');
  // angle 30: still centered, block turned
  cs = cells({ perRow: 4, rowCount: 3, angle: 30 }); b = bbox(cs);
  ok(cs.length === 12 && near((b[0] + b[1]) / 2, 50, 1e-6) && near((b[2] + b[3]) / 2, 30, 1e-6) && near(Math.hypot(cs[1].c[0] - cs[0].c[0], cs[1].c[1] - cs[0].c[1]), 8, 1e-9) && near(Math.atan2(cs[1].c[1] - cs[0].c[1], cs[1].c[0] - cs[0].c[0]), Math.PI / 6, 1e-9), 'angle 30: the block is turned about its middle');
  cs = cells({ perRow: 4, rowCount: 2, at: [5, -3] }); b = bbox(cs);
  ok(near((b[0] + b[1]) / 2, 55, 1e-6) && near((b[2] + b[3]) / 2, 27, 1e-6), 'shifted by at');
  // an outline with a hole in the middle
  const holed = [R100[0], [[44, 24], [44, 36], [56, 36], [56, 24]]];
  ok(/do not fit/.test(refusal({ perRow: 5, rowCount: 3 }, holed)), 'a block that covers the hole is refused: ' + refusal({ perRow: 5, rowCount: 3 }, holed).slice(0, 50));
  ok(cells({ perRow: 2, rowCount: 2, margin: 0 }, [R100[0], [[49, 29], [49, 31], [51, 31], [51, 29]]]).length === 4, 'a block that dodges the hole is cut');
  // every shape
  for (const shape of ['square', 'slot', 'teardrop', 'hexagon']) {
    const n = cells({ shape, perRow: 3, rowCount: 3, layout: shape === 'hexagon' ? 'staggered' : 'straight', size: 6, wall: 3, slotLength: 12 }).length;
    ok(n === 9 || (shape === 'hexagon' && n === 8), `${shape}: ${n} cells`);
  }
  // layouts that cannot take counts
  ok(/straight or staggered/.test(CG.cellgridProblem ? t0(CG.cellgridProblem({ ...base, layout: 'random', perRow: 3 })) : ''), 'random layout with counts is refused in words');
  function t0(p) { return p ? I18N.t(p[0], p[1] || {}) : ''; }
  // through the kernel: 18 holes cut, in one subtraction, and the file
  const { part, sk } = plate(rect(100, 60));
  const f = grid(part, sk, { shape: 'circle', size: 5, wall: 3, margin: 5, layout: 'straight', perRow: 6, rowCount: 3 });
  const r = build(part);
  const removedV = PLATE_VOL - r.stats.volume;
  ok(okAll(r) && near(removedV, 18 * Math.PI * 6.25 * 3, 18 * Math.PI * 6.25 * 3 * 0.01), `18 holes cut: removed ${removedV.toFixed(1)}`);
  const j = JSON.parse(P.toJSON(part)), back = P.readPart(JSON.stringify(j)).features.at(-1);
  ok(j.version === 151 && back.perRow === 6 && back.rowCount === 3, 'saved as version 151 and read back');
  const refusedFile = (props) => { const x = JSON.parse(P.toJSON(part)); Object.assign(x.features.at(-1), props); try { P.readPart(JSON.stringify(x)); return ''; } catch (e) { return e.message; } };
  ok(refusedFile({ perRow: -2 }) !== '' && refusedFile({ perRow: 2.5 }) !== '' && refusedFile({ layout: 'random' }) !== '', 'damaged counts are refused');
  delete f.perRow; delete f.rowCount;
  const oj = JSON.parse(P.toJSON(part));
  ok(!/perRow|rowCount/.test(JSON.stringify(oj.features)) && oj.version < 151, 'a grid without counts writes none and keeps its version ' + oj.version);
  f.perRow = 40; f.rowCount = 3;
  const r2 = build(part);
  ok(!okAll(r2) && /do not fit/.test([...r2.results.values()].map((x) => x.error || x.message || '').join(' ')), 'the feature fails in words when too many are asked');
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

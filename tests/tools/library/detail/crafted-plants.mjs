#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * crafted-plants.mjs: "Generic shrub, medium" and "Generic ornamental grass clump" (roadmap row FX.957), built from our own code.
 *
 *   node tools/library/detail/crafted-plants.mjs [--out-dir <dir>] [--sheets <dir>]
 *
 * Output: tools/library/seed/crafted/generic-shrub-medium.item.json and generic-ornamental-grass-clump.item.json
 * --sheets writes a 6-view PNG sheet per item (front, back, three-quarter, low, side, plan) for review.
 *
 * Units mm, z up, plan front at -Y, back at y = 0, the plant centred at x = 0, y = -width/2. Every part is a closed welded
 * solid (lofted rings, tapered tubes, flat leaf blades); no booleans. Sizes are parameters; the lumpy foliage is deterministic.
 * Generic representative geometry; not manufacturer-verified.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Mesh, Plan, loft, revolve, seg as S } from './lib/shapes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const args = process.argv.slice(2);
const argv = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const OUTDIR = path.resolve(argv('--out-dir') || path.join(REPO, 'tools/library/seed/crafted'));

/* ---------------------------------------------------------------- helpers */
const D = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Tube along a path with a radius per station; ring count = path length; closed with centroid caps. */
function tube(path, radii, sides = S(6, 4)) {
  const n = path.length;
  const T = path.map((_, i) => unit(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
  let N = unit(cross(T[0], Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const loops = path.map((p, i) => {
    const d = dot(N, T[i]); N = unit(sub(N, mul(T[i], d)));
    const B = cross(T[i], N), r = Math.max(radii[i], 0.4);
    return Array.from({ length: sides }, (_, j) => { const a = (2 * Math.PI * j) / sides; return addv(p, addv(mul(N, r * Math.cos(a)), mul(B, r * Math.sin(a)))); });
  });
  return loft(loops);
}
/** Flat lens leaf / grass blade: a diamond section (width w, thickness t) along a path; lateral axis given per station. */
function ribbon(path, lat, widths, thick) {
  const n = path.length;
  const loops = path.map((p, i) => {
    const T = unit(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    const B = unit(sub(lat[i], mul(T, dot(lat[i], T))));
    const N = cross(T, B), w = Math.max(widths[i], 0.4) / 2, t = Math.max(thick[i], 0.4) / 2;
    return [addv(p, mul(N, t)), addv(p, mul(B, w)), addv(p, mul(N, -t)), addv(p, mul(B, -w))];
  });
  return loft(loops);
}
/** Lumpy ellipsoid (a, b, c) about (cx, cy, cz); radius multiplier from a deterministic low-frequency field. */
function lump(cx, cy, cz, a, b, c, seed, amp = 0.07, lon = S(12, 8), lat = S(6, 4)) {
  const r = rng(seed), ph = [r() * 6.28, r() * 6.28, r() * 6.28, r() * 6.28], f = (th, fi) => 1 + amp * (Math.sin(3 * fi + ph[0]) * Math.sin(2 * th + ph[1]) + 0.6 * Math.sin(5 * fi + ph[2] + 2 * th) * Math.sin(th + ph[3]));
  const loops = [];
  for (let k = 0; k <= lat; k++) {
    const th = Math.max(0.12, Math.min(Math.PI - 0.12, (Math.PI * k) / lat));
    loops.push(Array.from({ length: lon }, (_, i) => { const fi = (2 * Math.PI * i) / lon, m = f(th, fi); return [cx + a * m * Math.sin(th) * Math.cos(fi), cy + b * m * Math.sin(th) * Math.sin(fi), cz + c * m * Math.cos(th)]; }));
  }
  return { solid: loft(loops), surf: (th, fi) => { const m = f(th, fi); return [cx + a * m * Math.sin(th) * Math.cos(fi), cy + b * m * Math.sin(th) * Math.sin(fi), cz + c * m * Math.cos(th)]; }, c: [cx, cy, cz], abc: [a, b, c] };
}
const finishItem = (spec, mesh, plan, bbox, extra) => ({
  format: 'cadcraft-library-item', format_version: 1,
  name: spec.name, kind: 'symbol', category: 'site/landscape', description: spec.description, maker: '', model: '',
  ifc: { class: 'IfcGeographicElement', predefined: 'VEGETATION' },
  plan: plan.build(), body: mesh.build().body, clearances: [],
  params: { width: bbox.w, depth: bbox.d, height: bbox.h, ...extra, remarks: spec.remarks },
  source_attrs: {},
});

/* ================================================================ shrub */
export function buildShrub(P = {}) {
  const p = { H: 1000, W: 1200, stems: 9, leaves: 175, ...P };
  const m = new Mesh(), R = p.W / 2, cy = -R, rnd = rng(11);
  const shift = (s) => ({ V: s.V.map(([x, y, z]) => [x, y + cy, z]), F: s.F });
  const flare = m.part('root-flare', '#6a5638');
  flare.add(shift(revolve([[0, 140], [8, 125], [28, 85], [60, 50], [75, 34], [75, 0.6]].reverse().map(([z, r]) => [z, r]), 0, 0, S(24, 10))));
  // stems: curved tapered branches splaying from the root flare into the foliage
  const stems = m.part('stems', '#7b6446');
  for (let i = 0; i < p.stems; i++) {
    const a = (i / p.stems) * 2 * Math.PI + rnd() * 0.5, reach = lerp(70, 180, rnd()), top = lerp(300, 430, rnd());
    const path = [], rad = [];
    for (let k = 0; k <= 6; k++) { const t = k / 6, rr = 25 + (reach - 25) * t ** 1.5; path.push([rr * Math.cos(a), rr * Math.sin(a) + cy, 60 + (top - 60) * t]); rad.push(lerp(15, 6.5, t)); }
    stems.add(tube(path, rad, S(6, 5)));
  }
  // foliage masses: core, outer ring, crown ring, top (separate lumpy solids)
  const lobes = [];
  const core = m.part('foliage-core', '#3f6b3a'), outer = m.part('foliage-outer-lobes', '#4b7d43'), crown = m.part('foliage-crown-lobes', '#5a8f4d');
  const add = (part, L) => { part.add(shift(L.solid)); lobes.push(L); return L; };
  const sx = p.W / 1200, sz = p.H / 1000;
  const NL = 34, rr = rng(9);
  add(core, lump(0, 0, 440 * sz, 380 * sx, 380 * sx, 300 * sz, 3, 0.06, S(10, 8), S(5, 4)));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * Math.PI + 0.3; add(outer, lump(400 * sx * Math.cos(a), 400 * sx * Math.sin(a), 150 * sz, 170 * sx, 170 * sx, 125 * sz, 20 + i, 0.12, S(8, 6), S(5, 4))); }
  for (let i = 0; i < NL; i++) {
    const u = (i + 0.5) / NL, cz = 1 - u * (1 - Math.cos(95 * D)), th = Math.acos(cz), fi = i * 137.508 * D, k = lerp(0.85, 1.12, rr());
    const part = u < 0.45 ? crown : outer;
    add(part, lump(430 * sx * Math.sin(th) * Math.cos(fi), 430 * sx * Math.sin(th) * Math.sin(fi), (330 + 520 * cz) * sz, 175 * sx * k, 175 * sx * k, 150 * sz * k, 40 + i, 0.12, S(8, 6), S(5, 4)));
  }
  // leaves: lens-shaped blades set into the outer surface of the lobes, tips turned outward and down
  const leaves = m.part('leaves', '#78ad5c'), r2 = rng(5);
  const outerLobes = lobes.slice(1);
  for (let i = 0; i < p.leaves; i++) {
    const L = outerLobes[i % outerLobes.length], th = lerp(0.3, 2.0, r2()), fi = r2() * 2 * Math.PI;
    const base = L.surf(th, fi), out = unit(sub(base, L.c)), up = [0, 0, -0.3];
    const dir = unit(addv(out, up)), len = lerp(70, 105, r2()), wid = len * 0.45;
    const lat = unit(cross(dir, [0, 0, 1]).some((v) => Math.abs(v) > 1e-6) ? cross(dir, [0, 0, 1]) : [1, 0, 0]);
    const b0 = addv(base, mul(dir, -8));
    const path = [0, 1, 2].map((s) => addv(b0, addv(mul(dir, len * s / 2), [0, 0, -len * 0.06 * s * s / 2])));
    leaves.add(shift(ribbon(path, [lat, lat, lat], [wid * 0.2, wid, 0.5], [1.4, 1.6, 0.5])));
  }
  // plan symbol: scalloped canopy outline from the real lobe ring, inner leaf masses, stem cluster
  const pl = new Plan(), pts = [], N = 72;
  const edge = (fi) => { let best = R * 0.8; for (const L of lobes.slice(1)) { const [cx, cyy] = L.c, [a] = L.abc; const dx = Math.cos(fi), dy = Math.sin(fi), b = cx * dx + cyy * dy, c = cx * cx + cyy * cyy - (a * 1.0) ** 2; const disc = b * b - c; if (disc > 0) best = Math.max(best, b + Math.sqrt(disc)); } return Math.min(best, R); };
  for (let i = 0; i < N; i++) { const fi = (2 * Math.PI * i) / N; const rr = edge(fi); pts.push([rr * Math.cos(fi), rr * Math.sin(fi) + cy]); }
  pl.poly(pts, 'EQUIP');
  for (const L of lobes.slice(1, 11)) pl.circle(L.c[0], L.c[1] + cy, L.abc[0] * 0.55, 'EQUIP-DETAIL');
  for (const L of lobes.slice(11, 24)) pl.circle(L.c[0], L.c[1] + cy, L.abc[0] * 0.5, 'EQUIP-DETAIL');
  pl.circle(0, cy, 40, 'EQUIP-DETAIL'); pl.line(-55, cy, 55, cy, 'EQUIP-DETAIL'); pl.line(0, cy - 55, 0, cy + 55, 'EQUIP-DETAIL');
  fit(m, pl, p.W, p.H);
  return finish(finishItem({
    name: 'Generic shrub, medium',
    description: 'Medium shrub symbol, about 1.0 m tall and 1.2 m wide, that stands for a kind of planting without naming a species: a rounded mound of foliage lobes with leaves, on several stems from one root crown, with a scalloped plan outline and the stem cluster marked.',
    remarks: 'Generic symbol; the species and size come from the one you plant. Typical medium shrub, about 1.0 m tall and 1.2 m wide. Generic representative geometry; not manufacturer-verified.',
  }, m, pl, { w: p.W, d: p.W, h: p.H }), m);
}

/* ================================================================ ornamental grass */
export function buildGrass(P = {}) {
  const p = { H: 800, W: 700, blades: 120, stalks: 9, ...P };
  const m = new Mesh(), cy = -p.W / 2, r = rng(77);
  const foliageH = p.H * 0.82, foliageR = p.W / 2 - 18;
  // raw blade paths (integrated arc, bend grows toward the tip), then fitted to the foliage envelope
  const raw = [];
  for (let i = 0; i < p.blades; i++) {
    const phi = i * 137.508 * D, u = r(), u2 = r(), L = lerp(430, 880, u ** 0.8);
    const a0 = (6 + 34 * u2) * D, tot = (55 + 40 * r()) * D, base = lerp(10, 60, r());
    const pts = [[base * Math.cos(phi), base * Math.sin(phi), 18]];
    let th = a0;
    const K = 5;
    for (let k = 1; k <= K; k++) { const t = k / K; th = a0 + tot * t ** 1.5; const q = pts[k - 1], ds = L / K; pts.push([q[0] + ds * Math.sin(th) * Math.cos(phi), q[1] + ds * Math.sin(th) * Math.sin(phi), q[2] + ds * Math.cos(th)]); }
    raw.push({ pts, phi, L, w: lerp(15, 24, r()) });
  }
  let mz = 0, mr = 0;
  for (const b of raw) for (const q of b.pts) { mz = Math.max(mz, q[2]); mr = Math.max(mr, Math.hypot(q[0], q[1])); }
  const kz = foliageH / mz, kr = foliageR / mr;
  for (const b of raw) b.pts = b.pts.map(([x, y, z]) => [x * kr, y * kr + cy, z * kz]);
  const crown = m.part('crown-thatch', '#8a7a52');
  crown.add({ V: revolve([[0.6, 48], [8, 54], [26, 40], [40, 22], [44, 0.6]].reverse(), 0, 0, S(20, 8)).V.map(([x, y, z]) => [x, y + cy, z]), F: revolve([[0.6, 48], [8, 54], [26, 40], [40, 22], [44, 0.6]].reverse(), 0, 0, S(20, 8)).F });
  const inner = m.part('blades-inner', '#9bb35f'), outer = m.part('blades-outer', '#7ea04f'), straw = m.part('blades-dry', '#c9b878');
  raw.forEach((b, i) => {
    const n = b.pts.length;
    const lat = b.pts.map((q, k) => { const tw = Math.sin(b.phi * 3 + k * 0.7) * 0.25; return unit([-Math.sin(b.phi) + tw * Math.cos(b.phi), Math.cos(b.phi) + tw * Math.sin(b.phi), 0.15 * Math.sin(k)]); });
    const widths = b.pts.map((_, k) => { const t = k / (n - 1); return b.w * (t < 0.15 ? 0.7 + t * 2 : 1) * (1 - t ** 3) + 0.5; });
    const thick = b.pts.map((_, k) => 2.6 * (1 - (k / (n - 1)) ** 2) + 0.8);
    (i % 11 === 0 ? straw : i % 2 ? inner : outer).add(ribbon(b.pts, lat, widths, thick));
  });
  // flower stalks with spindle plumes, leaning outward above the foliage
  const stalks = m.part('flower-stalks', '#b4a470'), plumes = m.part('plumes', '#d9c9a3');
  for (let i = 0; i < p.stalks; i++) {
    const phi = (i / p.stalks) * 2 * Math.PI + 0.35, Lt = lerp(0.8, 1, r()), tipR = lerp(0.35, 0.95, r()) * (p.W / 2 - 22), tipZ = p.H - lerp(0, 40, r());
    const path = [], rad = [], st = 16, plumeFrom = 12;
    for (let k = 0; k <= st; k++) {
      const t = k / st, rr = tipR * t ** 2.1 * Lt, z = 30 + (tipZ - 30) * (1 - (1 - t) ** 1.6) * 0.995 + 0;
      path.push([rr * Math.cos(phi), rr * Math.sin(phi) + cy, z]);
      const q = (k - plumeFrom) / (st - plumeFrom);
      rad.push(k < plumeFrom ? 1.5 : 1.5 + 6 * Math.sin(Math.min(1, q) * Math.PI * 0.85) ** 0.8 + (q >= 1 ? 0 : 0));
    }
    const k0 = plumeFrom;
    stalks.add(tube(path.slice(0, k0 + 1), rad.slice(0, k0 + 1).map(() => 1.5), S(6, 4)));
    plumes.add(tube(path.slice(k0), rad.slice(k0), S(8, 5)));
  }
  const pl = new Plan(), R = p.W / 2;
  // plan symbol: loose tuft outline from the blade tips, blades as strokes from the crown, plume dots
  const tips = raw.map((b) => b.pts[b.pts.length - 1]).sort((a, c) => Math.atan2(a[1] - cy, a[0]) - Math.atan2(c[1] - cy, c[0]));
  const rim = [], NN = 48;
  for (let i = 0; i < NN; i++) { const fi = (2 * Math.PI * i) / NN; let best = R * 0.78; for (const t of tips) { const ang = Math.atan2(t[1] - cy, t[0]); const dd = Math.abs(Math.atan2(Math.sin(ang - fi), Math.cos(ang - fi))); if (dd < 0.2) best = Math.max(best, Math.hypot(t[0], t[1] - cy) * Math.cos(dd) * 1.02); } rim.push([Math.min(best, R) * Math.cos(fi), Math.min(best, R) * Math.sin(fi) + cy]); }
  pl.poly(rim, 'EQUIP');
  for (const b of raw.filter((_, i) => i % 2 === 0)) { const q = b.pts[b.pts.length - 1], mid = b.pts[3]; pl.poly([[b.pts[0][0], b.pts[0][1]], [mid[0], mid[1]], [q[0], q[1]]], 'EQUIP-DETAIL', false); }
  pl.circle(0, cy, 38, 'EQUIP-DETAIL');
  fit(m, pl, p.W, p.H);
  return finish(finishItem({
    name: 'Generic ornamental grass clump',
    description: 'Ornamental grass clump symbol, about 0.8 m tall and 0.7 m wide: a dense crown with many long arching blades that fall outward in a fountain, a few dry straw-colored blades, and a ring of flower stalks with feathery plumes above the foliage.',
    remarks: 'Generic symbol; the species and size come from the one you plant. Typical medium ornamental grass, about 0.8 m tall and 0.7 m wide. Generic representative geometry; not manufacturer-verified.',
  }, m, pl, { w: p.W, d: p.W, h: p.H }), m);
}
function fit(mesh, plan, W, H) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const pt of mesh.parts) for (const v of pt.V) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], v[k]); b[k + 3] = Math.max(b[k + 3], v[k]); }
  const k = W / Math.max(b[3] - b[0], b[4] - b[1]), kz = H / (b[5] - b[2]), mx = (b[0] + b[3]) / 2, my = (b[1] + b[4]) / 2, cy = -W / 2;
  const q = (v) => Math.round(v * 10) / 10 || 0;
  for (const pt of mesh.parts) pt.V = pt.V.map(([x, y, z]) => [q((x - mx) * k), q((y - my) * k + cy), q((z - b[2]) * kz)]);
  const tx = (x) => q((x - mx) * k), ty = (y) => q((y - my) * k + cy);
  for (const e of plan.E) {
    if (e.type === 'line') { e.x1 = tx(e.x1); e.y1 = ty(e.y1); e.x2 = tx(e.x2); e.y2 = ty(e.y2); }
    else if (e.type === 'circle') { e.x = tx(e.x); e.y = ty(e.y); e.r = q(e.r * k); }
    else if (e.type === 'poly') e.pts = e.pts.map(([x, y, bu]) => (bu === undefined ? [tx(x), ty(y)] : [tx(x), ty(y), bu]));
  }
}
function finish(item, mesh) {
  Object.defineProperty(item, '_parts', { value: mesh.build().parts, enumerable: false });
  return item;
}

/* ---------------------------------------------------------------- run */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);
  const R = await import('./lib/render.mjs');
  fs.mkdirSync(OUTDIR, { recursive: true });
  for (const [file, item] of [['generic-shrub-medium', buildShrub()], ['generic-ornamental-grass-clump', buildGrass()]]) {
    const out = path.join(OUTDIR, file + '.item.json');
    fs.writeFileSync(out, JSON.stringify(item));
    const pos = item.body.positions, idx = item.body.indices, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { bb[k] = Math.min(bb[k], pos[i + k]); bb[k + 3] = Math.max(bb[k + 3], pos[i + k]); }
    // watertight check per part: every directed edge has exactly one opposite
    const bad = [];
    for (const pt of item._parts) {
      const e = new Map();
      for (let t = pt.tri0; t < pt.tri1; t++) for (let k = 0; k < 3; k++) { const a = idx[t * 3 + k], b = idx[t * 3 + (k + 1) % 3]; e.set(a + '>' + b, (e.get(a + '>' + b) || 0) + 1); }
      let n = 0; for (const [key, c] of e) { const [a, b] = key.split('>'); if (c !== 1 || e.get(b + '>' + a) !== 1) n++; }
      if (n) bad.push(pt.name + ':' + n);
    }
    const v = L.validateItem(item, { partial: true });
    console.log(JSON.stringify({ out, bytes: fs.statSync(out).size, parts: item._parts.length, vertices: pos.length / 3, triangles: idx.length / 3, bbox: bb.map((x) => Math.round(x)), valid: v.ok, errors: v.errors || [], planEntities: item.plan.entities.length, nonWatertight: bad }));
    const sd = argv('--sheets');
    if (sd) { fs.mkdirSync(sd, { recursive: true }); fs.writeFileSync(path.join(sd, file + '.png'), R.sheet(item).png()); }
  }
}

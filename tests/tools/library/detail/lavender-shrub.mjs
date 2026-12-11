#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lavender-shrub.mjs: "Generic lavender shrub, low water, 0.6 m" built from our own code (shared kit tools/library/detail/lib/shapes.mjs).
 *
 *   node tools/library/detail/lavender-shrub.mjs [--out <dir>] [--parts <parts.json>] [--check]
 *
 * Default output: tools/library/seed/plants/lavender-shrub-600.item.json, plants-manifest.json, and tools/library/blocks/plants.csv (the row that creates the item).
 * Units mm, z up, plan front at -Y, back at y = 0. Everything is deterministic (seeded); every size is a parameter below.
 * Parts: root crown and woody stems, dense inner foliage mass, leaf tufts (narrow blades), square flower stalks, flower spikes (whorled
 * clusters tapering to the tip), a thin mulch disc (the house convention of the Library shrubs). Plan: scalloped foliage outline, inner
 * canopy line, crown, and the tops of the flower spikes.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Mesh, Plan, loft } from './lib/shapes.mjs';
import { seg } from './lib/level.mjs';
import { HONEST } from './lib/item.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUTDIR = path.resolve(arg('--out') || path.join(REPO, 'tools/library/seed/plants'));

// ---------------------------------------------------------------- parameters (mm)
export const P = {
  W: 800, D: 800, H: 600,         // typical lavender, about 0.6 m tall, 0.8 m wide (spikes rise above the leaf mound)
  mound: 400,                      // top of the leaf mass
  mulchT: 6, mulchR: 392,
  stems: 8,                        // woody stems from the crown
  tufts: 46, blades: 7,            // leaf tufts over the mound, narrow blades per tuft
  bladeLen: 115, bladeW: 7,
  core: 5,                        // overlapping inner foliage masses
  stalks: 26,                      // flower stalks, one spike each
  spikeLen: 95, spikeR: 7.5, whorls: 5,
  seed: 7,
};

const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const R = rng(P.seed);
const cx = P.W / 2, cy = -P.D / 2, Z0 = 0;
const m = Math;

// ---------------------------------------------------------------- helpers
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = m.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Frames along a path: tangent T, normal N, binormal B (parallel transport). */
function frames(path) {
  const n = path.length, T = path.map((_, i) => unit(sub(path[m.min(n - 1, i + 1)], path[m.max(0, i - 1)])));
  let N = unit(cross(T[0], m.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return T.map((t) => { const d = N[0] * t[0] + N[1] * t[1] + N[2] * t[2]; N = unit([N[0] - t[0] * d, N[1] - t[1] * d, N[2] - t[2] * d]); return [t, N, cross(t, N)]; });
}
/** A tube along a path with a radius per ring (rings of `n` points, optional rotation `phase`, squared when `sq`). */
function tube(path, radii, n, phase = 0, sq = false) {
  const F = frames(path);
  return loft(path.map((p, i) => Array.from({ length: n }, (_, j) => {
    const a = phase + (2 * m.PI * j) / n, c = m.cos(a), s = m.sin(a), k = sq ? 1 / m.max(m.abs(c), m.abs(s)) : 1, r = radii[i] * k;
    return [0, 1, 2].map((q) => p[q] + r * (c * F[i][1][q] + s * F[i][2][q]));
  })));
}
/** An ellipsoid-like lump: rings x segments, radii (a, b, c), centre (x, y, z), mild random bumps. */
function lump(x, y, z, a, b, c, rows = seg(5, 3), n = seg(8, 5), bump = 0.12) {
  const loops = [];
  const ph = R() * 6.28;
  for (let k = 0; k <= rows; k++) {
    const t = m.PI * (0.06 + (0.88 * k) / rows), sr = m.sin(t), cz = m.cos(t);
    loops.push(Array.from({ length: n }, (_, j) => {
      const u = (2 * m.PI * j) / n, f = 1 + bump * m.sin(3 * u + ph + k);
      return [x + a * sr * m.cos(u) * f, y + b * sr * m.sin(u) * f, z + c * cz];
    }));
  }
  return loft(loops);
}

// ---------------------------------------------------------------- the model
export function build() {
  const mesh = new Mesh(), plan = new Plan();
  const mulch = mesh.part('mulch disc', '#6b4f3a');
  const wood = mesh.part('root crown and woody stems', '#6e5a45');
  const core = mesh.part('inner foliage mass', '#667a58');
  const leaves = mesh.part('leaf tufts (narrow blades)', '#8d9c7c');
  const stalk = mesh.part('flower stalks', '#8ba37a');
  const spike = mesh.part('flower spikes', '#8366b0');

  // mulch disc: a low, rounded pad
  const disc = [];
  for (const [r, z] of [[P.mulchR * 0.2, P.mulchT], [P.mulchR * 0.7, P.mulchT * 0.9], [P.mulchR * 0.97, P.mulchT * 0.55], [P.mulchR, 0.5], [P.mulchR, 0]]) {
    disc.push(Array.from({ length: seg(28, 12) }, (_, i) => { const a = (2 * m.PI * i) / seg(28, 12), w = 1 - 0.015 * (1 + m.sin(5 * a)); return [cx + r * w * m.cos(a), cy + r * w * m.sin(a), Z0 + z]; }));
  }
  mulch.loft(disc);

  // surface of the foliage mound: height at radius r
  const surf = (r) => P.mound * (0.30 + 0.70 * m.pow(m.max(0, 1 - m.pow(r / 372, 2.2)), 0.55));

  // woody stems: gnarled, from the crown at the soil out into the mound
  wood.sweep([[cx, cy, Z0 + 3], [cx + 3, cy, Z0 + 38], [cx, cy - 3, Z0 + 78]], 30, seg(10, 6));   // crown
  for (let i = 0; i < P.stems; i++) {
    const a = (i / P.stems) * 6.283 + R() * 0.5, lean = 0.55 + R() * 0.35, h = 110 + R() * 70;
    const pts = [0, 0.35, 0.7, 1].map((t, k) => [cx + m.cos(a) * (10 + t * 95 * lean) + (k % 2 ? 4 : -3), cy + m.sin(a) * (10 + t * 95 * lean) + (k % 2 ? -3 : 4), Z0 + 28 + t * h]);
    wood.sweep(pts, 11, seg(6, 4)); // radius: constant sweep; the taper comes from the crown above
  }

  // inner foliage mass: a low dark core under the leaf shell
  for (let i = 0; i < P.core; i++) {
    const a = (i / P.core) * 6.283 + 0.4, r = i === 0 ? 0 : 105 + R() * 25, s = i === 0 ? 140 : 95 + R() * 12, c = i === 0 ? 85 : 55;
    core.add(lump(cx + m.cos(a) * r, cy + m.sin(a) * r, Z0 + c * 0.97 + 4, s, s, c, seg(5, 3), seg(8, 6), 0.06));
  }

  // leaf shell: tufts of narrow gray-green blades spread over the mound's surface (golden-angle spiral), blades following the surface
  const RH = 300, ZH = 300, Z00 = 55;
  for (let i = 0; i < P.tufts; i++) {
    const u = (i + 0.5) / P.tufts, phi = m.acos(1 - 0.97 * u * (0.6 + 0.4 * u)), a = i * 2.39996 + R() * 0.3;
    const kk = i % 3 === 1 ? 0.62 : i % 3 === 2 ? 0.8 : 1;   // three depths: the shell and two layers inside it
    const bx = cx + m.sin(phi) * m.cos(a) * RH * kk, by = cy + m.sin(phi) * m.sin(a) * RH * kk, bz = Z0 + Z00 + m.cos(phi) * ZH * kk + 30 * (1 - kk);
    const nrm = [m.sin(phi) * m.cos(a), m.sin(phi) * m.sin(a), m.cos(phi)];
    for (let k = 0; k < P.blades; k++) {
      const ba = a + (k / P.blades) * 6.283 + R() * 0.6, sp = 0.35 + R() * 0.3;
      const d = unit([nrm[0] + m.cos(ba) * sp, nrm[1] + m.sin(ba) * sp, nrm[2] + 0.45 + R() * 0.2]);
      const L = P.bladeLen * (0.8 + 0.4 * R()), w = P.bladeW * (0.8 + 0.4 * R());
      const side = unit(cross(d, [0, 0, 1])), up = unit(cross(side, d));
      const q = (s, t) => [0, 1, 2].map((i2) => 0 + s * side[i2] + t * up[i2]);
      const base = [bx, by, bz], tip = [bx + d[0] * L, by + d[1] * L, bz + d[2] * L], mid = [bx + d[0] * L * 0.45, by + d[1] * L * 0.45, bz + d[2] * L * 0.45];
      const ring4 = (c, wd, th) => [q(-wd, 0), q(wd, 0), q(0, th)].map((o) => [c[0] + o[0], c[1] + o[1], c[2] + o[2]]);
      leaves.add(loft([ring4(base, w, 1.4), ring4(tip, w * 0.1, 0.3)]));
    }
  }

  // flower stalks and spikes
  const tops = [];
  for (let i = 0; i < P.stalks; i++) {
    const ga = i * 2.39996 + 0.3, f = m.sqrt((i + 0.5) / P.stalks);          // golden-angle fan: even fountain
    const r0 = f * 190, a = ga, topR = m.min(f * 300 + 10 * (R() - 0.5), 312);
    const topZ = P.H - P.spikeLen - 5 + (R() - 0.5) * 18 - (f > 0.7 ? 28 * (f - 0.7) / 0.3 : 0) - (i % 3) * 14;
    const sz = Z0 + surf(r0) - 50, topX = cx + m.cos(a) * topR, topY = cy + m.sin(a) * topR;
    const sx = cx + m.cos(a) * r0, sy = cy + m.sin(a) * r0, bow = (R() - 0.5) * 18;
    const path = [0, 0.33, 0.66, 1].map((t) => [sx + (topX - sx) * t * t * 0.6 + (topX - sx) * 0.4 * t + bow * m.sin(t * 3), sy + (topY - sy) * t * t * 0.6 + (topY - sy) * 0.4 * t - bow * m.sin(t * 3), sz + (topZ - sz) * t]);
    stalk.add(tube(path, [2.6, 2.3, 2.0, 1.8], 4, m.PI / 4, true));
    // spike: whorled clusters along the last stretch, widening then tapering to a tip
    const T = unit(sub(path[3], path[2])), nr = P.whorls * 2 + 1, sp = [], rad = [];
    const vlen = P.spikeLen * (0.88 + 0.2 * R());
    for (let k = 0; k <= nr; k++) {
      const t = k / nr, pt = [0, 1, 2].map((q) => path[3][q] + T[q] * (t * vlen - 4));
      sp.push(pt);
      const body = m.sin(m.PI * m.pow(t, 0.8)) * 0.35 + 0.65 * m.pow(1 - t, 0.5) * (t < 0.12 ? t / 0.12 : 1);
      const whorl = k % 2 === 1 ? 1.28 : 0.84;                              // the gaps between the flower whorls
      rad.push(m.max(0.9, P.spikeR * (0.55 + 0.6 * body) * whorl * (t > 0.9 ? 0.5 : 1)));
    }
    spike.add(tube(sp, rad, seg(6, 5), R() * 6));
    tops.push([topX + T[0] * vlen, topY + T[1] * vlen]);
  }

  // plan symbol: scalloped outline, inner canopy line, crown, spike tops
  const lobes = 14, scal = (r, ph, amp, n = 84) => Array.from({ length: n }, (_, i) => { const a = (2 * m.PI * i) / n, k = r * (1 - amp + amp * m.abs(m.cos((lobes / 2) * a + ph))); return [cx + m.cos(a) * k, cy + m.sin(a) * k]; });
  plan.poly(scal(P.W / 2, 0.4, 0.07), 'EQUIP');
  plan.poly(scal(P.W / 2 * 0.62, 1.1, 0.1, 56), 'EQUIP-DETAIL');
  plan.circle(cx, cy, 24, 'EQUIP-DETAIL');
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + 0.2; plan.line(cx + m.cos(a) * 34, cy + m.sin(a) * 34, cx + m.cos(a) * 180, cy + m.sin(a) * 180, 'EQUIP-DETAIL'); }
  for (const [x, y] of tops) plan.circle(x, y, 7, 'EQUIP-DETAIL');
  return { mesh, plan };
}

// ---------------------------------------------------------------- item
const NAME = 'Generic lavender shrub, low water, 0.6 m';
const DESC = 'Lavender shrub, about 0.6 m tall and 0.8 m wide, low water (drought tolerant): a mounded mass of narrow gray-green leaf tufts on woody stems, with a fan of slender flower stalks carrying whorled flower spikes above it. Low water, drought tolerant, full sun, well-drained soil.';
const REMARKS = `Generic size; check the chosen plant's spec. Low water, drought tolerant shrub, mounded habit. Shows a typical lavender, not a measured plant or one cultivar. ${HONEST}`;

const L = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/libitem.js')).href);
const { mesh, plan } = build();
const built = mesh.build();
const pos = built.body.positions.map((v) => m.round(v * 10) / 10);
let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < pos.length; i += 3) for (let q = 0; q < 3; q++) { mn[q] = m.min(mn[q], pos[i + q]); mx[q] = m.max(mx[q], pos[i + q]); }
const item = {
  format: 'cadcraft-library-item', format_version: 1, name: NAME, kind: 'symbol', category: 'site/landscape', description: DESC, maker: '', model: '',
  ifc: { class: 'IfcGeographicElement', predefined: 'NOTDEFINED' },
  plan: plan.build(), body: { type: 'mesh', positions: pos, indices: built.body.indices }, clearances: [],
  params: { width: P.W, depth: P.D, height: P.H, remarks: REMARKS }, source_attrs: {},
};
Object.defineProperty(item, '_parts', { value: built.parts, enumerable: false });
export { item };

const tris = item.body.indices.length / 3;
const v = L.validateItem(item, { partial: true });
const bb = `bbox x ${mn[0]}..${mx[0]} y ${mn[1]}..${mx[1]} z ${mn[2]}..${mx[2]}`;
if (!v.ok) { console.error('validateItem failed', JSON.stringify(v.errors || v)); process.exit(1); }
console.log(`${NAME}: ${built.parts.length} parts, ${pos.length / 3} vertices, ${tris} triangles, ${bb}`);
console.log(built.parts.map((p) => `${p.name} ${p.tri1 - p.tri0}`).join(' | '));
if (mx[0] - mn[0] > P.W + 0.5 || mn[1] < -P.D - 0.5 || mx[1] > 0.5 || mn[0] < -0.5 || mx[2] > P.H + 0.5) { console.error('body outside params box'); process.exit(1); }
if (process.argv.includes('--check')) process.exit(0);

fs.mkdirSync(OUTDIR, { recursive: true });
const file = 'lavender-shrub-600.item.json', text = JSON.stringify(item) + '\n';
fs.writeFileSync(path.join(OUTDIR, file), text);
const changelog = `Detailed lavender shrub: woody crown and stems, inner foliage mass, ${P.tufts * P.blades} narrow leaf blades in ${P.tufts} tufts, ${P.stalks} square flower stalks with whorled flower spikes, mulch disc; plan with scalloped canopy and spike tops.`;
fs.writeFileSync(path.join(OUTDIR, 'plants-manifest.json'), JSON.stringify([{ key: 'lavender-shrub-600', name: NAME, file, sha256: crypto.createHash('sha256').update(text).digest('hex'), changelog }], null, 2) + '\n');
const q = (s) => `"${s.replace(/"/g, '""')}"`;
fs.writeFileSync(path.join(REPO, 'tools/library/blocks/plants.csv'), 'name,category,kind,description,width (mm),depth (mm),height (mm),z (mm),remarks\n' + [q(NAME), 'site/landscape', 'symbol', q(DESC), P.W, P.D, P.H, 0, q(REMARKS)].join(',') + '\n');
if (arg('--parts')) fs.writeFileSync(arg('--parts'), JSON.stringify(built.parts));
console.log('wrote', path.join(OUTDIR, file), `${(text.length / 1024).toFixed(0)} KB`);

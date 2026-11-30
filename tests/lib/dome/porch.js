/* SPDX-License-Identifier: Apache-2.0 */
/**
 * porch.js — the covered porch at an end of a partial ring (0.12 DOME.16). Host-free, DOM-free; millimetres.
 *
 * Each end of a partial ring is an INTERIOR end (the rounded end, the inside running to the shell: what partring.js always built) or an
 * EXTERIOR end: the same rounded shell with two arched openings through it leading out, and a framed (not concrete) partition across the
 * tube set back from the end. Between the two is a covered porch.
 *   depth  from the outside of the rounded end (the form, at its tip) back along the tube's centre line to the porch face of the partition.
 *          The rounded end is A deep (A = half the tube's width), so a depth under A would put the partition inside the half dome.
 *   arches two, each centred 45 degrees either side of the tube's own direction, round the end's own upright axis. Their sides are radial to
 *          that axis, so the width is true on the outside of the end and narrower on the inside face. The wall left between them stands at the tip.
 * Every figure below is a STARTING FIGURE OF OURS, not from any standard, and a person types over it. Nothing here is analysed as structure.
 */
import { profile, closeMesh } from './openings.js';

export const PORCH_START = { depth: 1800, wall: 140, archWidth: 1200, archHeight: 2100, headRoom: 150, centreDeg: 45, maxHalfDeg: 40, minArchHeight: 1500, minArchWidth: 600, inside: 1000 };
const down10 = (v) => Math.floor(v / 10 + 1e-9) * 10, up10 = (v) => Math.ceil(v / 10 - 1e-9) * 10;

/** Which ends the design asks a porch at: [start, end]. Only a partial ring with rounded ends has them. */
export const porchAsked = (d) => {
  const on = d.shape === 'torus' && d.torusOpen > 0 && d.torusEnds === 'dome';
  return [on && d.torusEnd1 === 'exterior', on && d.torusEnd2 === 'exterior'];
};

/**
 * The porch's figures for this ring. ctx = { A, R0, sweep (radians), crownIn (inside crown above the floor), n (porches asked) }.
 * → { ok, depth, back (centre-line length from the tube's end plane to the partition's porch face), wall, archWidth, archHeight, rise, headKind, half (radians),
 *     from: { depth, wall, archWidth, archHeight: 'yours' | 'start' }, limits, problems: [{ code, vars }] }
 */
export function porchFigures(d, ctx) {
  const typed = d.porch || {}, { A, R0, sweep, crownIn, n } = ctx, problems = [], from = {};
  const pick = (key, start) => { const v = typed[key]; from[key] = v > 0 ? 'yours' : 'start'; return v > 0 ? v : start; };
  const hold = (key, v, lo, hi) => {
    if (v < lo - 0.5) { if (from[key] === 'yours') problems.push({ code: 'porch.least.' + key, vars: { typed: Math.round(v), used: Math.round(lo) } }); return lo; }
    if (v > hi + 0.5) { if (from[key] === 'yours') problems.push({ code: 'porch.most.' + key, vars: { typed: Math.round(v), used: Math.round(hi) } }); return hi; }
    return v;
  };
  const wall = hold('wall', pick('wall', PORCH_START.wall), 60, 400);
  const maxArchH = down10(crownIn - PORCH_START.headRoom), maxHalf = (PORCH_START.maxHalfDeg * Math.PI) / 180, maxArchW = down10(2 * A * Math.sin(maxHalf));
  const maxBack = (R0 * sweep - PORCH_START.inside) / Math.max(1, n) - wall;
  const ok = maxArchH >= PORCH_START.minArchHeight && maxArchW >= PORCH_START.minArchWidth && maxBack >= 0;
  if (!ok) { problems.push({ code: 'porch.nofit', vars: {} }); return { ok, problems, from }; }
  const depth = hold('depth', pick('depth', up10(Math.max(A, PORCH_START.depth))), up10(A), down10(A + maxBack));
  const archWidth = hold('archWidth', pick('archWidth', Math.max(PORCH_START.minArchWidth, down10(Math.min(PORCH_START.archWidth, A)))), PORCH_START.minArchWidth, maxArchW);
  const archHeight = hold('archHeight', pick('archHeight', Math.min(PORCH_START.archHeight, maxArchH)), PORCH_START.minArchHeight, maxArchH);
  const rise = Math.min(archWidth / 2, archHeight - 100), headKind = rise >= archWidth / 2 - 1e-6 ? 'arch' : 'segment';
  return {
    ok, depth, back: Math.max(0, depth - A), wall, archWidth, archHeight, rise, headKind, half: Math.asin(Math.min(1, archWidth / 2 / A)), from, problems,
    limits: { depth: [up10(A), down10(A + maxBack)], wall: [60, 400], archWidth: [PORCH_START.minArchWidth, maxArchW], archHeight: [PORCH_START.minArchHeight, maxArchH] },
  };
}

/** The two arches of one end: [{ az (radians round the end's axis), a0, a1 }]; fr = partring's end frame (a0..a1 = the half turn of the rounded end). */
export function endArches(fr, fig) {
  const mid = (fr.a0 + fr.a1) / 2, off = (PORCH_START.centreDeg * Math.PI) / 180;
  return [mid - off, mid + off].sort((p, q) => p - q).map((az) => ({ az, a0: az - fig.half, a1: az + fig.half }));
}
export const archProfile = (fig) => profile({ width: fig.archWidth, sill: 0, head: fig.archHeight, headKind: fig.headKind, rise: fig.rise });

// ------------------------------------------------------------------------------------------------ a layer of the rounded end with the arches cut
/** The part of a rising chain [[r, z]…] above height zc, as K + 1 points evenly along it; a chain wholly under zc gives its top point K + 1 times. */
function chainAbove(chain, zc, K) {
  const pts = [];
  const top = chain[chain.length - 1];
  if (zc >= top[1]) return Array.from({ length: K + 1 }, () => [top[0], top[1]]);
  for (let i = 0; i < chain.length; i++) {
    if (chain[i][1] < zc) continue;
    if (!pts.length && i > 0) { const p = chain[i - 1], q = chain[i], f = (zc - p[1]) / (q[1] - p[1] || 1); pts.push([p[0] + f * (q[0] - p[0]), zc]); }
    pts.push(chain[i]);
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = len[len.length - 1], out = [];
  let j = 1;
  for (let k = 0; k <= K; k++) {
    const s = (L * k) / K;
    while (j < pts.length - 1 && len[j] < s) j++;
    const a = pts[j - 1] || pts[0], b = pts[j] || pts[0], seg = (len[j] || 0) - (len[j - 1] || 0), f = seg > 1e-12 ? Math.min(1, Math.max(0, (s - len[j - 1]) / seg)) : 0;
    out.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
  }
  return out;
}
/** The stations across one arch: { psi, zc (the arch's top there) }, closer together toward the sides. The sides themselves stand at the springing. */
export function archStations(arch, fig, A, N = 32) {
  const pr = archProfile(fig);
  return Array.from({ length: N + 1 }, (_, i) => {
    const t = -pr.hw * Math.cos((Math.PI * i) / N), u = Math.max(-1, Math.min(1, t / A));
    return { psi: arch.az + Math.asin(u), zc: pr.top(Math.max(-pr.hw, Math.min(pr.hw, t))) };
  });
}
/**
 * The piece of a layer that stands over one arch: the band between two rising chains (outer, inner; [[r, z]…] about the end's axis at `at`), kept above the arch's
 * top, as one closed mesh. Nothing left → null.
 */
export function loftArch(at, outer, inner, stations, K = 48) {
  const loop = 2 * K + 2, P = [], I = [];
  // a layer wholly under the arch's head over its whole width (a low stem wall) leaves nothing; where it is only partly under, a hair (0.01 mm) is kept so the mesh stays closed
  const top = Math.min(outer[outer.length - 1][1], inner[inner.length - 1][1]) - 0.01;
  if (stations.every((s) => s.zc >= top)) return null;
  for (const s of stations) {
    const zc = Math.min(s.zc, top), o = chainAbove(outer, zc, K), n = chainAbove(inner, zc, K), c = Math.cos(s.psi), sn = Math.sin(s.psi);
    for (const [r, z] of [...o, ...n.slice().reverse()]) P.push(at[0] + r * c, at[1] + r * sn, z);
  }
  const quad = (a, b, c, d) => I.push(a, b, c, a, c, d);
  for (let i = 0; i + 1 < stations.length; i++) for (let k = 0; k < loop; k++) { const a = i * loop + k, b = i * loop + ((k + 1) % loop); quad(a, b, b + loop, a + loop); }
  for (const i of [0, stations.length - 1]) for (let k = 0; k < K; k++) quad(i * loop + k, i * loop + k + 1, i * loop + (2 * K - k), i * loop + (2 * K + 1 - k));
  const m = closeMesh(P, I, 1e-4);
  return m.indices.length ? m : null;
}
/** The surface of revolution (mm²) the two arches take out of one face of an end: the face's chain [[r, z]…] from its foot up; `stemR` and `hs` add the stem wall below it. */
export function archFaceArea(arches, fig, A, chain, stemR = 0, hs = 0) {
  const under = (zc) => {
    let area = hs > 0 ? stemR * Math.min(zc, hs) : 0;
    for (let i = 1; i < chain.length; i++) {
      const [r0, z0] = chain[i - 1]; let [r1, z1] = chain[i];
      if (z0 >= zc) break;
      if (z1 > zc) { const f = (zc - z0) / (z1 - z0 || 1); r1 = r0 + f * (r1 - r0); z1 = zc; }
      area += ((r0 + r1) / 2) * Math.hypot(r1 - r0, z1 - z0);
    }
    return area;
  };
  let sum = 0;
  for (const a of arches) { const st = archStations(a, fig, A, 80); for (let i = 1; i < st.length; i++) sum += ((under(st[i - 1].zc) + under(st[i].zc)) / 2) * (st[i].psi - st[i - 1].psi); }
  return sum;
}

/**
 * The shaped outline of the partition as a host wall takes it: from the section [[u, z]…] across the tube (u about the tube's centre line) → { half, top: [[s, z]…] }
 * with s from the wall's start (u = -half), s rising, no height under `least`.
 */
export function wallProfile(section, least = 20) {
  const high = section.filter((p) => p[1] > 1e-6).slice().sort((p, q) => p[0] - q[0]);
  const half = Math.max(...section.map((p) => Math.abs(p[0])));
  const top = [];
  for (const [u, z] of high) {
    const s = Math.max(0, Math.min(2 * half, u + half)), h = Math.max(least, z);
    const prev = top[top.length - 1];
    if (prev && s - prev[0] < 0.5) { if (h > prev[1]) prev[1] = h; continue; }
    top.push([s, h]);
  }
  if (!top.length || top[0][0] > 0.5) top.unshift([0, least]);
  if (top[top.length - 1][0] < 2 * half - 0.5) top.push([2 * half, least]);
  return { half, top };
}

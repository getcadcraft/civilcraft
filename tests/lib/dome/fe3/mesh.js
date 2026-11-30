/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mesh.js: the triangle mesh of the dome's concrete mid-surface for the shell analysis (0.12 DOME.11, lane fe3). Host-free, millimetres.
 *
 * The SAME surfaces the general builder uses (surface.js: a unit = round / oval / long form, a stem wall part and a dome part, P(u, s) with the outward normal)
 * and the SAME cut machinery (surface.js `walk`: a grid clipped along the zero line of a mask, crossings by bisection), but on the MID-SURFACE of the concrete:
 * the form offset inward along the normal by foam + t / 2, t = shell + thicken (1 - z / rise) the true thickness at that height. Every node carries its t.
 * Openings are really cut: the mask is each opening's own region (freebuild.js `openingRegion`: flat, arched, parallel-sided) evaluated on the mid-surface
 * point, so a flat head is a horizontal cut at the mid-surface. Joined domes are cut where the mid-surfaces meet (the other form's implicit function plus its
 * mid depth). An entry's flat front wall is NOT meshed: its opening is left as a free edge in the dome (a plain remark).
 *
 * GRADING. Rows (along the meridian) are marched in arc length with a size that starts fine at the base, at the stem-to-dome ring and at the rows of an
 * opening and grows 15 % a step to a coarse size: the bending boundary layer of a shell is about sqrt(R t) / (3 (1 - nu^2))^(1/4) long, the fine size is a
 * fraction of sqrt(R t). Columns are the unit's own (even in plan, or in step with the arc length on a long form) plus extra columns across each opening
 * and a little outside its sides. Near the crown, where the plan columns crowd together, adjacent nodes of a row closer than a share of the row spacing are
 * merged (the mesh coarsens to a fan; the pole and the long form's ridge collapse to a single node).
 *
 * Parts and units are meshed one by one and JOINED by ties (system.js): a node of the stem-to-dome ring or of a seam moves with the two nodes of the edge it
 * lies on (its position is moved onto that edge: no gap), so the pieces need not have matching nodes.
 */
import { unitsOf, placeOpeningsFree, openingRegion, uAtAngle, uAtLateral } from '../freebuild.js';
import { walk, TAU } from '../surface.js';
import { checkJoined } from '../joined.js';
import { profile, frameOf, entryBand, entryValid } from '../openings.js';
import { entryPieces, entryThickness, TAG } from './entry.js';
import { ringMesh } from './ring.js';
import { partRingMesh } from './partring.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const KIND = { interior: 0, base: 1, junction: 2, seam: 3, opening: 4 };
/** Mesh fineness: factor on the element sizes. */
export const DETAIL = { coarse: 1.8, normal: 1, fine: 0.6 };
/** Local refinement round openings (0.12.1): the element size beside an opening is its old size divided by this. OURS (a starting figure; the person can type another as `openingRefine`). */
export const OPENING_REFINE = 1.4;

/** The mid-surface depth (mm) of the unit's concrete at the form height zrel above the springline. */
const depthFns = (d, H) => {
  const tb = (z) => d.shell + d.thicken * (1 - clamp(z / H, 0, 1));
  return { tb, mid: (z) => d.foam + tb(z) / 2 };
};

/**
 * → { N, X (3 N mid-surface points), XF (3 N form points), T (3 M node ids, normals outward), th (M), thN (N), kind, opening, unit, part, uv (2 N), rep, base: [node],
 *   bedges: [{ a, b, e }], units, kept (placed openings), stats, problems }.
 */
export function meshDome(d, opt = {}) {
  if (d.shape === 'torus') return d.torusOpen > 0 ? partRingMesh(d, opt) : ringMesh(d, opt);   // 0.12.1: a ring with an opening, its ends and openings on both faces (partring.js)   // 0.12.1: the ring (ring.js): one surface of revolution over both stems and the arch
  // a cap on the size of the model so the run stays at seconds: a bigger dome gets coarser elements (the fineness factor grows until the node count is under the cap: 2,600 coarse, 5,500 normal, 12,000 fine)
  const f0 = DETAIL[opt.detail] || (Number.isFinite(opt.detail) ? opt.detail : 1), cap = opt.maxNodes || (f0 <= 0.5 ? 12000 : f0 <= 0.8 ? 8000 : f0 <= 1.2 ? 5500 : 2600);
  let f = f0, m = null;
  for (let pass = 0; pass < 4; pass++) {
    m = meshOnce(d, { ...opt, detail: f });
    if (m.N <= cap) break;
    f *= Math.sqrt(m.N / cap) * 1.04;
  }
  m.capped = f > f0 * 1.001; m.requested = f0; m.cap = cap;
  return m;
}
function meshOnce(d, opt = {}) {
  const f = DETAIL[opt.detail] || (Number.isFinite(opt.detail) ? opt.detail : 1), problems = [];
  const all = unitsOf(d, problems), main = all[0];
  const chk = all.length > 1 ? checkJoined(all, d, (z) => d.foam + d.shell + d.thicken * (1 - clamp((z - main.hs) / main.H, 0, 1))) : { kept: all, problems: [], seams: [] };
  problems.push(...chk.problems);
  const units = chk.kept, kept = placeOpeningsFree(d, main).kept;
  problems.push(...placeOpeningsFree(d, main).problems);
  const entries = kept.filter((o) => o.entry > 0), entryOK = new Map();
  // 0.12.1: an entry that fits (openings.js entryValid: a door, the tunnel's rays meet the dome) is meshed: its tunnel and flat front wall as shell elements tied to the dome along the cut
  if (opt.entries !== false && !opt.noEntries) for (const o of entries) if (entryValid(d, main, o)) entryOK.set(o, entryThickness(d, o));
  const freeEntries = entries.filter((o) => !entryOK.has(o));
  if (freeEntries.length) problems.push({ code: 'fe3.entry', vars: { n: freeEntries.length } });
  // sizes from the dome's own bending length
  const tb0 = d.shell + d.thicken, tbm = d.shell + d.thicken / 2, aMin = Math.min(...units.map((u) => Math.min(u.a, u.b || u.a))), aMean = units.reduce((s, u) => s + u.a, 0) / units.length;
  const Rc = Math.max(aMin, 0.5 * aMean), lb = Math.sqrt(Rc * tbm);
  const h0 = clamp(0.2 * lb * f, 30, 1500), hmax = clamp(0.55 * lb * f, 80, 4000), grow = 0.15;
  const ctx = { d, units, kept, h0, hmax, grow, f, tb0, entryOK, ref: opt.openingRefine > 0 ? opt.openingRefine : OPENING_REFINE };
  const nodes = { X: [], XF: [], th: [], kind: [], opening: [], unit: [], part: [], u: [], s: [], tag: [], foot: [], entry: [] };
  const tris = [], triInfo = [];
  const subs = [];
  units.forEach((unit, ui) => {
    const parts = unit.hs > 0 ? ['stem', 'dome'] : ['dome'];
    for (const part of parts) subs.push(partMesh(ctx, ui, part, nodes, tris, triInfo));
  });
  const entryInfo = [];
  kept.forEach((o, ko) => { if (!entryOK.has(o)) return; const r = entryPieces(ctx, o, ko, nodes, tris, triInfo); entryInfo.push({ n: o.n, ...r }); if (r.ok) problems.push({ code: 'fe3.entry.meshed', vars: { n: o.n, nodes: r.nodes } }); else problems.push({ code: 'fe3.entry', vars: { n: 1 } }); });
  const N0 = nodes.X.length / 3;
  const m = finish(ctx, nodes, tris, triInfo, subs, N0);
  m.entries = entryInfo; m.problems = problems; m.units = units; m.kept = kept; m.h0 = h0; m.hmax = hmax; m.detail = f;
  return m;
}

/** One part of one unit: rows, columns, mask, walk; appends its nodes and triangles. */
function partMesh(ctx, ui, part, nodes, tris, triInfo) {
  const { d, units, kept, h0, hmax, grow } = ctx, unit = units[ui], surf = unit.surface(part), hs = unit.hs, isMain = ui === 0, stem = part === 'stem';
  const dp = depthFns(d, unit.H);
  const tmp = new Float64Array(6), q2 = [0, 0];
  /** the mid-surface point and the form's outward normal at (u, s) */
  const PNm = (u, s, o) => { surf.PN(u, s, o); const dd = dp.mid(surf.zrel(o[2])); o[0] -= dd * o[3]; o[1] -= dd * o[4]; o[2] -= dd * o[5]; };
  const surf2 = { ...surf, PN: PNm, P: (u, s) => { PNm(u, s, tmp); return [tmp[0], tmp[1], tmp[2]]; }, N: (u, s) => { PNm(u, s, tmp); return [tmp[3], tmp[4], tmp[5]]; } };
  const midZ = (s) => { surf.zn(0, s, q2); return q2[0] - dp.mid(surf.zrel(q2[0])) * q2[1]; };
  // the dome's mid-surface starts a little under the springline when the form is less than a half sphere: begin where it crosses it
  let s0 = 0;
  if (!stem && midZ(0) < hs - 1e-9) { let lo = 0, hi = 0.5; for (let k = 0; k < 60; k++) { const c = (lo + hi) / 2; if (midZ(c) < hs) lo = c; else hi = c; } s0 = hi; }
  // the meridian's length table (mid-surface, along u = 0)
  const NT = 480, sT = new Float64Array(NT + 1), LT = new Float64Array(NT + 1), zT = new Float64Array(NT + 1), pa = new Float64Array(6), pb = new Float64Array(6);
  for (let k = 0; k <= NT; k++) {
    sT[k] = s0 + ((1 - s0) * k) / NT; PNm(0, sT[k], pb); zT[k] = pb[2];
    if (k) LT[k] = LT[k - 1] + Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
    pa.set(pb);
  }
  const Ltot = LT[NT];
  const sOfL = (L) => { if (L <= 0) return sT[0]; if (L >= Ltot) return 1; let lo = 0, hi = NT; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (LT[m] <= L) lo = m; else hi = m; } return sT[lo] + ((L - LT[lo]) / (LT[hi] - LT[lo] || 1)) * (sT[hi] - sT[lo]); };
  const sOfZ = (z) => { if (z <= zT[0]) return sT[0]; if (z >= zT[NT]) return 1; let lo = 0, hi = NT; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (zT[m] <= z) lo = m; else hi = m; } return sT[lo] + ((z - zT[lo]) / (zT[hi] - zT[lo] || 1)) * (sT[hi] - sT[lo]); };
  const LofZ = (z) => { const s = sOfZ(z); if (s <= sT[0]) return 0; let lo = 0, hi = NT; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sT[m] <= s) lo = m; else hi = m; } return LT[lo] + ((s - sT[lo]) / (sT[hi] - sT[lo] || 1)) * (LT[hi] - LT[lo]); };
  // features: where the size is fine. Each [L0, L1, h]
  const feats = [[0, 0, h0]];
  if (stem) feats.push([Ltot, Ltot, h0]);
  const rowExtra = [];
  if (isMain) for (const o of kept) {
    const pr = profile(o), ho = Math.max(h0 / ctx.ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ctx.ref), z0 = Math.max(0, o.sill > 0 ? o.sill : 0), z1 = o.head;
    const lo = stem ? clamp(z0 - ho, 0, Ltot) : LofZ(Math.max(z0, hs) - ho), hi = stem ? clamp(z1 + ho, 0, Ltot) : LofZ(Math.max(z1, hs) + ho);
    if (stem ? z0 < hs : z1 > hs) feats.push([lo, hi, ho]);
    for (const z of [o.sill > 0 ? o.sill : null, z1, pr.arched ? pr.zs : null]) if (z !== null && ((stem && z > 0 && z < hs) || (!stem && z > hs && z < zT[NT]))) rowExtra.push(stem ? z / hs : sOfZ(z));
  }
  const size = (L) => { let h = hmax; for (const [a, b, hh] of feats) { const dist = L < a ? a - L : L > b ? L - b : 0; h = Math.min(h, hh + grow * dist); } return h; };
  const Ls = [0];
  { let L = 0; while (L < Ltot - 1e-9) { let nx = L + size(L); if (Ltot - nx < 0.5 * size(L)) nx = Ltot; Ls.push(Math.min(nx, Ltot)); L = nx; } }
  let rows = stem ? Ls.map((L) => (hs > 0 ? L / hs : 0)) : Ls.map((L) => sOfL(L));
  if (stem) rows = rows.map((r) => clamp(r, 0, 1));
  rows = rows.concat(rowExtra).sort((p, q) => p - q);
  rows = rows.filter((v, k) => k === 0 || v - rows[k - 1] > 1e-6);
  rows[0] = stem ? 0 : s0; rows[rows.length - 1] = 1;
  // columns
  const per = unit.kind === 'oval' ? Math.PI * (3 * (unit.a + unit.b) - Math.sqrt((3 * unit.a + unit.b) * (unit.a + 3 * unit.b))) : TAU * unit.a + 2 * unit.S;
  const nu = clamp(Math.ceil(per / hmax / (isMain && ctx.f < 0.75 ? 1 : 1)), 36, 480);
  const extraU = [];
  if (isMain) for (const o of kept) {
    const pr = profile(o), fr = frameOf(unit, o), K = 12, ho = Math.max(h0 / ctx.ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ctx.ref);
    const sz = stem ? (hs > 0 ? clamp(Math.max(0, pr.zs) / hs, 0, 1) : 0) : sOfZ(Math.max(pr.zs, hs));
    const colAt = (t) => {   // a column at lateral position t (parallel) or at the angle whose lateral figure at the sill is t (radial)
      let u;
      if (o.sides === 'parallel') u = uAtLateral(surf2, fr, sz, t); else u = uAtAngle(unit, unit.surface('dome'), (o.a0 + o.a1) / 2 + Math.asin(clamp(t / o.rRef, -1, 1)));
      if (u !== null && u !== undefined) { extraU.push(u); const mu = unit.mirrorU(u); if (mu !== null) extraU.push(mu); }
    };
    const nk = clamp(Math.ceil(o.width / ho), 6, K * 2);
    for (let k = 0; k <= nk; k++) colAt(-pr.hw + (2 * pr.hw * k) / nk);
    for (const m of [0.25, 0.6, 1.2, 2.4]) { if (m * pr.hw < 0.9 * o.rRef) { colAt(pr.hw * (1 + m)); colAt(-pr.hw * (1 + m)); } }
  }
  const uBase = unit.uNodes(nu).slice(0, -1);
  const nodesU = uBase.concat(extraU).sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-7).concat([1]);
  // the mask
  const regions = isMain ? kept.map((o) => (ctx.entryOK.has(o) ? entryBand(unit, o, surf2, ctx.entryOK.get(o) / 2) : openingRegion(unit, o, surf2))) : [];
  const others = units.filter((u) => u !== unit);
  const otherD = others.map((u) => depthFns(d, u.H));
  const seamG = others.length ? (x, y, z) => { let g = Infinity; others.forEach((u, k) => { const v = u.F(x, y, z) + otherD[k].mid(clamp(z - u.hs, 0, u.H)); if (v < g) g = v; }); return g; } : null;
  const EPSK = 1e-5, pt = new Float64Array(6);
  const maskParts = (u, s) => { let gs = Infinity, gr = Infinity, kr = -1; if (seamG) { PNm(u, s, pt); gs = seamG(pt[0], pt[1], pt[2]); } for (let k = 0; k < regions.length; k++) { const v = regions[k](u, s) - EPSK; if (v < gr) { gr = v; kr = k; } } return [gs, gr, kr]; };
  const mask = seamG || regions.length ? (u, s) => { const [a, b] = maskParts(u, s); return Math.min(a, b); } : null;
  const dom = walk(nodesU, rows, mask, surf.closedTop);
  const nuD = dom.nu, nsD = dom.ns, ngrid = dom.ngrid, nv = dom.VU.length;
  const gid = (i, j) => (i % nuD) * (nsD + 1) + j;
  // triangles (ids into the walk's vertex list)
  const tr = [];
  for (let k = 0; k < dom.full.length; k += 2) { const i = dom.full[k], j = dom.full[k + 1], c00 = gid(i, j), c10 = gid(i + 1, j), c11 = gid(i + 1, j + 1), c01 = gid(i, j + 1); tr.push(c00, c10, c11, c00, c11, c01); }
  for (let k = 0; k < dom.tris.length; k++) tr.push(dom.tris[k]);
  // positions and the kept test of every grid vertex (for the coarsening)
  const pos = new Float64Array(3 * nv), form = new Float64Array(3 * nv), th = new Float64Array(nv), usedV = new Uint8Array(nv);
  for (let k = 0; k < tr.length; k++) usedV[tr[k]] = 1;
  const G = new Float64Array(ngrid).fill(1);
  for (let id = 0; id < nv; id++) {
    if (!usedV[id] && id >= ngrid) continue;
    const u = dom.VU[id], s = dom.VS[id];
    surf.PN(u, s, pt); form[3 * id] = pt[0]; form[3 * id + 1] = pt[1]; form[3 * id + 2] = pt[2];
    const dd = dp.mid(surf.zrel(pt[2])); pos[3 * id] = pt[0] - dd * pt[3]; pos[3 * id + 1] = pt[1] - dd * pt[4]; pos[3 * id + 2] = pt[2] - dd * pt[5];
    th[id] = dp.tb(surf.zrel(pt[2]));
    if (id < ngrid && mask) G[id] = mask(u, s);
  }
  // merge group of every vertex (coarsening near the crown; exact duplicates)
  const grp = new Int32Array(nv); for (let i = 0; i < nv; i++) grp[i] = i;
  const rowOk = (j) => { if (j < 0 || j > nsD) return false; for (let i = 0; i < nuD; i++) if (G[i * (nsD + 1) + j] < 0) return false; return true; };
  for (let j = 1; j <= nsD; j++) {
    if (!(rowOk(j - 1) && rowOk(j) && rowOk(j + 1 > nsD ? j : j + 1))) continue;
    let hl = 0; for (let i = 0; i < nuD; i++) { const a = i * (nsD + 1) + j, b = i * (nsD + 1) + j - 1; hl += Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]); }
    const tol = (0.6 * hl) / nuD;
    let start = 0;
    for (let i = 1; i < nuD; i++) {
      const a = start * (nsD + 1) + j, b = i * (nsD + 1) + j;
      if (Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]) < tol) grp[b] = a; else start = i;
    }
  }
  const rootOf = (i) => { while (grp[i] !== i) { grp[i] = grp[grp[i]]; i = grp[i]; } return i; };
  // SLIVERS of the cut: a crossing vertex that falls very near a grid vertex (or another crossing) makes a tiny or needle-shaped facet that wrecks the
  // conditioning. Any facet of a cut cell whose shortest side is under 15 % of its longest has that side collapsed (onto the grid vertex when there is one).
  { const nd = (a, b) => Math.hypot(pos[3 * a] - pos[3 * b], pos[3 * a + 1] - pos[3 * b + 1], pos[3 * a + 2] - pos[3 * b + 2]);
    const cutStart = dom.full.length / 2 * 6;
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (let k = cutStart; k < tr.length; k += 3) {
        const ids = [rootOf(tr[k]), rootOf(tr[k + 1]), rootOf(tr[k + 2])];
        if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
        const L = [nd(ids[0], ids[1]), nd(ids[1], ids[2]), nd(ids[2], ids[0])], mx = Math.max(...L);
        let w = 0; for (let i = 1; i < 3; i++) if (L[i] < L[w]) w = i;
        // height of the facet over its longest side as well: a needle has no short side
        const A2 = Math.hypot(...[0, 1, 2].map((c) => { const a = ids[0], b = ids[1], cc = ids[2]; const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2], vx = pos[3 * cc] - pos[3 * a], vy = pos[3 * cc + 1] - pos[3 * a + 1], vz = pos[3 * cc + 2] - pos[3 * a + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx][c]; }));
        const hgt = A2 / mx;
        if (L[w] >= 0.15 * mx && hgt >= 0.1 * Math.min(mx, ...L.filter((v) => v !== mx))) continue;
        let a = ids[w], b = ids[(w + 1) % 3];
        if (hgt < 0.1 * mx && L[w] >= 0.15 * mx) { // a needle: collapse the vertex nearest the long side's line onto its nearer end: use the shortest side anyway
        }
        if (a >= ngrid && b < ngrid) [a, b] = [b, a];   // the grid vertex stays
        if (a < ngrid && b < ngrid && L[w] >= 0.15 * mx) continue;
        grp[b] = a; changed = true;
      }
      if (!changed) break;
    }
  }
  // exact duplicates (pole, ridge) by a spatial hash
  { const cell = 0.02, hash = new Map();
    for (let id = 0; id < nv; id++) {
      if (!usedV[id]) continue;
      const r = rootOf(id), cx = Math.round(pos[3 * r] / cell), cy = Math.round(pos[3 * r + 1] / cell), cz = Math.round(pos[3 * r + 2] / cell);
      let hit = -1;
      for (let a = -1; a <= 1 && hit < 0; a++) for (let b = -1; b <= 1 && hit < 0; b++) for (let c = -1; c <= 1 && hit < 0; c++) {
        const l = hash.get((cx + a) + ',' + (cy + b) + ',' + (cz + c)); if (!l) continue;
        for (const o of l) if (Math.hypot(pos[3 * o] - pos[3 * r], pos[3 * o + 1] - pos[3 * r + 1], pos[3 * o + 2] - pos[3 * r + 2]) < 1e-3) { hit = o; break; }
      }
      if (hit >= 0) { if (hit !== r) grp[r] = hit; } else { const key = cx + ',' + cy + ',' + cz; const l = hash.get(key); if (l) l.push(r); else hash.set(key, [r]); }
    }
  }
  // group positions: mean of the members
  const cnt = new Float64Array(nv), gp = new Float64Array(3 * nv), gf = new Float64Array(3 * nv), gt = new Float64Array(nv), gu = new Float64Array(nv), gs = new Float64Array(nv);
  for (let id = 0; id < nv; id++) {
    if (!usedV[id]) continue;
    const r = rootOf(id), w = id < ngrid ? 1 : 1e-6; cnt[r] += w;
    for (let c = 0; c < 3; c++) { gp[3 * r + c] += w * pos[3 * id + c]; gf[3 * r + c] += w * form[3 * id + c]; }
    gt[r] += w * th[id]; gu[r] += w * dom.VU[id]; gs[r] += w * dom.VS[id];
  }
  // kinds
  const sBot = rows[0], kindOf = new Uint8Array(nv), opOf = new Int32Array(nv).fill(-1);
  const bnd = new Uint8Array(nv);
  for (let k = 0; k < dom.boundary.length; k++) bnd[dom.boundary[k]] = 1;
  for (let id = 0; id < nv; id++) {
    if (!usedV[id]) continue;
    const s = dom.VS[id], u = dom.VU[id];
    if (stem && Math.abs(s - 1) < 1e-12 && unit.hs > 0) kindOf[id] = KIND.junction;
    if (!stem && Math.abs(s - sBot) < 1e-12 && hs > 0) kindOf[id] = KIND.junction;
    if (Math.abs(s - sBot) < 1e-12 && ((stem) || hs === 0)) kindOf[id] = KIND.base;
    if (id >= ngrid && mask) {   // a cut vertex: the seam or an opening
      const [a, b, k] = maskParts(u, s);
      const c = kindOf[id] || (Math.abs(a) <= Math.abs(b) ? KIND.seam : KIND.opening);
      if (!kindOf[id] || kindOf[id] === KIND.base || kindOf[id] === KIND.junction) { kindOf[id] = Math.abs(a) <= Math.abs(b) && seamG ? (kindOf[id] || KIND.seam) : (kindOf[id] || KIND.opening); }
      else kindOf[id] = c;
      if (Math.abs(b) < Math.abs(a)) opOf[id] = k;
      if (kindOf[id] === KIND.seam || kindOf[id] === KIND.opening) { /* class stays */ }
      // seam and opening flags besides base/junction: a base vertex on a seam stays base (held); remember the cut for the tie as an extra flag
      if (Math.abs(a) <= Math.abs(b) && seamG) opOf[id] = opOf[id] >= 0 ? opOf[id] : -2;   // -2: also on a seam
    }
  }
  // append
  const base = nodes.X.length / 3, remap = new Int32Array(nv).fill(-1);
  let nn = 0;
  for (let id = 0; id < nv; id++) {
    if (!usedV[id] || rootOf(id) !== id) continue;
    const c = cnt[id];
    remap[id] = base + nn++;
    for (let k = 0; k < 3; k++) { nodes.X.push(gp[3 * id + k] / c); nodes.XF.push(gf[3 * id + k] / c); }
    nodes.th.push(gt[id] / c); nodes.kind.push(kindOf[id]); nodes.opening.push(opOf[id]); nodes.unit.push(ui); nodes.part.push(stem ? 0 : 1); nodes.u.push(gu[id] / c); nodes.s.push(gs[id] / c); nodes.tag.push(0); nodes.foot.push(0); nodes.entry.push(-1);
  }
  const mapId = (id) => remap[rootOf(id)];
  for (let k = 0; k < tr.length; k += 3) {
    const a = mapId(tr[k]), b = mapId(tr[k + 1]), c = mapId(tr[k + 2]);
    if (a === b || b === c || a === c) continue;
    tris.push(a, b, c); triInfo.push(ui * 2 + (stem ? 0 : 1));
  }
  // vertices merged from several: a kind of the strongest (base > junction > seam > opening)
  for (let id = 0; id < nv; id++) {
    if (!usedV[id]) continue;
    const r = rootOf(id), m = remap[r] - 0; if (m < 0) continue;
    const have = nodes.kind[m], k = kindOf[id], rank = (v) => [0, 4, 3, 2, 1][v];
    if (rank(k) > rank(have)) { nodes.kind[m] = k; nodes.opening[m] = opOf[id]; }
  }
  return { ui, part, nodes: nn, rows: rows.length, cols: nodesU.length - 1 };
}

/** Orient, weld parts with ties, classify boundary edges, build the final arrays. */
function finish(ctx, nodes, tris, triInfo, subs, N0) {
  const { d, units } = ctx;
  const X = Float64Array.from(nodes.X), XF = Float64Array.from(nodes.XF);
  const kind = Uint8Array.from(nodes.kind), opening = Int32Array.from(nodes.opening), unitOf = Int32Array.from(nodes.unit), partOf = Uint8Array.from(nodes.part);
  const N = N0;
  // orientation: the facet normal must agree with the form's outward normal: compare with the form points' triangle (same ids)
  const T = Int32Array.from(tris);
  let flipped = 0;
  for (let e = 0; e < T.length / 3; e++) {
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
    const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    // outward = away from the unit's axis / centre line at the facet's height: use the form point minus the mid point (the normal offset points inward)
    const ox = XF[3 * a] + XF[3 * b] + XF[3 * c] - X[3 * a] - X[3 * b] - X[3 * c], oy = XF[3 * a + 1] + XF[3 * b + 1] + XF[3 * c + 1] - X[3 * a + 1] - X[3 * b + 1] - X[3 * c + 1], oz = XF[3 * a + 2] + XF[3 * b + 2] + XF[3 * c + 2] - X[3 * a + 2] - X[3 * b + 2] - X[3 * c + 2];
    if (nx * ox + ny * oy + nz * oz < 0) { T[3 * e + 1] = c; T[3 * e + 2] = b; flipped++; }
  }
  // boundary edges
  const edgeMap = new Map();
  const ek = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  for (let e = 0; e < T.length / 3; e++) for (let k = 0; k < 3; k++) { const a = T[3 * e + k], b = T[3 * e + (k + 1) % 3], key = ek(a, b), h = edgeMap.get(key); if (h) h.n++; else edgeMap.set(key, { a, b, e, n: 1 }); }
  const bedges = [];
  for (const h of edgeMap.values()) if (h.n === 1) bedges.push({ a: h.a, b: h.b, e: h.e });
  const rep = new Array(N).fill(null);
  const onB = new Uint8Array(N); for (const be of bedges) { onB[be.a] = 1; onB[be.b] = 1; }
  // ---- ties
  const tieStats = { junction: 0, seam: 0, free: 0, merged: 0, entry: 0 };
  const edgesOf = (pred) => bedges.filter((be) => pred(be.a) && pred(be.b));
  const segPoint = (p, a, b) => {
    const abx = X[3 * b] - X[3 * a], aby = X[3 * b + 1] - X[3 * a + 1], abz = X[3 * b + 2] - X[3 * a + 2], L2 = abx * abx + aby * aby + abz * abz;
    const t = L2 > 0 ? clamp(((X[3 * p] - X[3 * a]) * abx + (X[3 * p + 1] - X[3 * a + 1]) * aby + (X[3 * p + 2] - X[3 * a + 2]) * abz) / L2, 0, 1) : 0;
    const qx = X[3 * a] + t * abx, qy = X[3 * a + 1] + t * aby, qz = X[3 * a + 2] + t * abz;
    return { t, dist: Math.hypot(X[3 * p] - qx, X[3 * p + 1] - qy, X[3 * p + 2] - qz), q: [qx, qy, qz] };
  };
  const tieTo = (slaves, masterEdges, tol, label) => {
    for (const p of slaves) {
      if (rep[p]) continue;
      let best = null;
      for (const be of masterEdges) { if (be.a === p || be.b === p) { best = null; break; } const r = segPoint(p, be.a, be.b); if (!best || r.dist < best.dist) best = { ...r, a: be.a, b: be.b }; }
      if (!best || best.dist > tol) { tieStats.free++; continue; }
      if (best.t < 1e-6) rep[p] = [[best.a, 1]]; else if (best.t > 1 - 1e-6) rep[p] = [[best.b, 1]]; else rep[p] = [[best.a, 1 - best.t], [best.b, best.t]];
      X[3 * p] = best.q[0]; X[3 * p + 1] = best.q[1]; X[3 * p + 2] = best.q[2];
      tieStats[label]++;
    }
  };
  const tolJ = 0.8 * ctx.hmax + 2 * ctx.tb0, tolS = 2.5 * ctx.tb0 + 0.4 * ctx.hmax;
  units.forEach((unit, ui) => {
    if (unit.hs > 0) {
      const dj = []; const sj = [];
      for (let n = 0; n < N; n++) if (unitOf[n] === ui && kind[n] === KIND.junction && onB[n]) (partOf[n] === 1 ? dj : sj).push(n);
      void sj;
      const masters = edgesOf((n) => unitOf[n] === ui && partOf[n] === 0 && (kind[n] === KIND.junction || kind[n] === KIND.base && false));
      tieTo(dj, masters, tolJ, 'junction');
    }
  });
  // seams: unit k ties to the earlier units' seam edges
  units.forEach((unit, ui) => {
    if (!ui) return;
    const slaves = []; for (let n = 0; n < N; n++) if (unitOf[n] === ui && onB[n] && (kind[n] === KIND.seam || opening[n] === -2)) slaves.push(n);
    const masters = edgesOf((n) => unitOf[n] < ui && (kind[n] === KIND.seam || opening[n] === -2));
    tieTo(slaves, masters, tolS, 'seam');
  });
  // an entry's pieces (0.12.1): the tunnel's back row ties to the dome's cut edge, the front wall's outer boundary to the tunnel's front row
  const tagA = Uint8Array.from(nodes.tag), entryA = Int32Array.from(nodes.entry);
  { const eIds = new Set(entryA); eIds.delete(-1);
    for (const ke of eIds) {
      const back = [], plate = []; for (let n = 0; n < N; n++) if (entryA[n] === ke) { if (tagA[n] === TAG.back) back.push(n); else if (tagA[n] === TAG.plate) plate.push(n); }
      const domeEdges = bedges.filter((be) => entryA[be.a] < 0 && entryA[be.b] < 0 && opening[be.a] === ke && opening[be.b] === ke);
      tieTo(back, domeEdges, tolJ + 0.5 * ctx.hmax, 'entry');
      const frontEdges = bedges.filter((be) => entryA[be.a] === ke && entryA[be.b] === ke && tagA[be.a] === TAG.front && tagA[be.b] === TAG.front);
      tieTo(plate, frontEdges, tolJ, 'entry');
    } }
  // resolve chains: rep of rep
  const resolved = new Array(N).fill(null);
  const resolve = (n, depth = 0) => {
    if (!rep[n]) return [[n, 1]];
    if (resolved[n]) return resolved[n];
    if (depth > 20) return [[n, 1]];
    const acc = new Map();
    for (const [m, w] of rep[n]) for (const [mm, ww] of resolve(m, depth + 1)) acc.set(mm, (acc.get(mm) || 0) + w * ww);
    const out = [...acc.entries()];
    resolved[n] = out; return out;
  };
  const rep2 = rep.map((r, n) => (r ? resolve(n) : null));
  // the slaves' final positions are the weighted point of the final masters
  for (let n = 0; n < N; n++) if (rep2[n]) { let x = 0, y = 0, z = 0; for (const [m, w] of rep2[n]) { x += w * X[3 * m]; y += w * X[3 * m + 1]; z += w * X[3 * m + 2]; } X[3 * n] = x; X[3 * n + 1] = y; X[3 * n + 2] = z; }
  // drop facets that collapsed after the ties (two corners on the same master) and keep the facet thickness
  const T2 = [], th = [], info = [], thN = Float64Array.from(nodes.th);
  for (let e = 0; e < T.length / 3; e++) {
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
    const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
    const A2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (!(A2 > 1e-6)) continue;
    T2.push(a, b, c); th.push((thN[a] + thN[b] + thN[c]) / 3); info.push(triInfo[e]);
  }
  const Tf = Int32Array.from(T2);
  const baseNodes = []; for (let n = 0; n < N; n++) if (kind[n] === KIND.base && !rep2[n]) baseNodes.push(n);
  // the boundary edges once more on the final facets (ties may have changed nothing in topology, but collapsed facets can)
  const eMap2 = new Map();
  for (let e = 0; e < Tf.length / 3; e++) for (let k = 0; k < 3; k++) { const a = Tf[3 * e + k], b = Tf[3 * e + (k + 1) % 3], key = ek(a, b), h = eMap2.get(key); if (h) h.n++; else eMap2.set(key, { a, b, e, n: 1 }); }
  const be2 = []; for (const h of eMap2.values()) if (h.n === 1) be2.push({ a: h.a, b: h.b, e: h.e });
  let nonMan = 0; for (const h of eMap2.values()) if (h.n > 2) nonMan++;
  const used = new Uint8Array(N); for (let k = 0; k < Tf.length; k++) used[Tf[k]] = 1;
  // quality: the smallest angle of any facet, and how many are under 10 degrees
  let minAng = Math.PI, thin = 0;
  for (let e = 0; e < Tf.length / 3; e++) {
    const ids = [Tf[3 * e], Tf[3 * e + 1], Tf[3 * e + 2]], len = [0, 1, 2].map((k) => { const a = ids[k], b = ids[(k + 1) % 3]; return Math.hypot(X[3 * a] - X[3 * b], X[3 * a + 1] - X[3 * b + 1], X[3 * a + 2] - X[3 * b + 2]); });
    let m = Math.PI; for (let k = 0; k < 3; k++) { const a = len[k], b = len[(k + 1) % 3], c = len[(k + 2) % 3]; const ang = Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1)); if (ang < m) m = ang; }
    if (m < minAng) minAng = m; if (m < 0.1745) thin++;
  }
  return {
    N, M: Tf.length / 3, X, XF, T: Tf, th: Float64Array.from(th), thN, kind, opening, unit: unitOf, part: partOf, uv: Float64Array.from(nodes.u.flatMap((u, i) => [u, nodes.s[i]])),
    rep: rep2, base: baseNodes, foot: (() => { const o = []; for (let n = 0; n < N; n++) if (nodes.foot[n]) o.push(n); return o; })(), tag: tagA, entryOf: entryA, bedges: be2, info: Int32Array.from(info), used,
    stats: { nodes: N, facets: Tf.length / 3, minAngleDeg: (minAng * 180) / Math.PI, thinFacets: thin, flipped, ties: tieStats, nonManifold: nonMan, parts: subs },
  };
}

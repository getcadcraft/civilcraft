/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fe3/partring.js: the triangle mesh of a PARTIAL ring-shaped dome for the shell analysis (0.12.1 DOME.13, lane partial-torus). Host-free, millimetres.
 *
 * The tube is the full ring's mid-surface (ring.js ringProfile: outer stem, arch, inner stem) swept from t0 to t1 on the same (angle, meridian length) grid, cut to the swept part by a
 * mask on the angle (the grid has nodes exactly on t0 and t1) and by the openings of BOTH faces. Its two ends are closed by what `torusEnds` says:
 *   'dome'  half a dome of revolution about the vertical line through the end of the centre line (the same mid-surface the builder makes): a structured grid in (angle round that line,
 *           meridian from the crown down the outer half), with a pole at the crown (one node, fan facets);
 *   'wall'  a flat plate in the end plane with the same topology (the half dome projected onto the plane, nodes even along each horizontal row);
 *   'open'  nothing (a free edge).
 * The end's two boundary meridians ARE the tube's end line (outer half and inner half), so the rows are symmetric about the crown and the end's nodes are the tube's own nodes: the mesh is
 * conforming, with no tie. Base nodes (the stems' feet, the end's foot, the wall's bottom edge) carry the supports as for the full ring. Returns the record of ring.js ringMesh.
 * A door or window in a FLAT end wall (the design's `end: 1 | 2`, `endOff`, `width`, `height`, `sill`, flat or arched `head`) is cut out of the wall's mesh by its profile (openings.js, the same one the
 * wall's concrete is built with): the wall's mesh is a fan of columns that narrows toward the crown, so the edge is stair-stepped at the element size (the wall gets finer across an opening so that
 * about six elements span it); the corner figures of such an opening are not tabulated (results.js reads the tube's openings only). An opening that does not fit its wall is left out with a note.
 */
import { gridMesh } from './gridmesh.js';
import { KIND, OPENING_REFINE } from './mesh.js';
import { ringProfile, profileAt, openVal, springRow } from './ring.js';
import { placePartOpenings, partAngles } from '../partring.js';
import { profile } from '../openings.js';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mod = (x, m) => ((x % m) + m) % m;

export function partRingMesh(d, opt = {}) {
  const DET = { coarse: 1.8, normal: 1, fine: 0.6 };
  const f0 = DET[opt.detail] || (Number.isFinite(opt.detail) ? opt.detail : 1), cap = opt.maxNodes || (f0 <= 0.5 ? 12000 : f0 <= 0.8 ? 8000 : f0 <= 1.2 ? 5500 : 2600);
  let f = f0, m = null;
  for (let pass = 0; pass < 4; pass++) { m = partOnce(d, { ...opt, detail: f }); if (m.N <= cap) break; f *= Math.sqrt(m.N / cap) * 1.04; }
  m.capped = f > f0 * 1.001; m.requested = f0; m.cap = cap;
  return m;
}

function partOnce(d, opt) {
  const f = Number.isFinite(opt.detail) ? opt.detail : 1, P = ringProfile(d), pts = P.pts, Ltot = P.Ltot, problems = [], R0 = P.rcirc, iArch = pts.findIndex((q) => q.part === 1);
  const { kept, problems: pp } = placePartOpenings(d, P.m); problems.push(...pp);
  const { t0, t1, sweep } = partAngles(d), ends = d.torusEnds;
  const tb0 = d.shell + d.thicken, tbm = d.shell + d.thicken / 2, Rc = Math.max(300, Math.min(P.A, d.height)), lb = Math.sqrt(Rc * tbm);
  const h0 = clamp(0.2 * lb * f, 30, 1500), hmax = clamp(0.55 * lb * f, 80, 4000), grow = 0.15;
  const outerPts = pts.slice(0, P.iCrown + 1);
  const LofZ = (z) => { if (z <= outerPts[0].z) return 0; for (let i = 1; i < outerPts.length; i++) if (z <= outerPts[i].z) { const A = outerPts[i - 1], B = outerPts[i]; return A.L + ((z - A.z) / (B.z - A.z || 1)) * (B.L - A.L); } return P.LCrown; };
  const ref = opt.openingRefine > 0 ? opt.openingRefine : OPENING_REFINE;
  // rows, symmetric about the crown: sized on the outer half (an inner opening's features folded onto it), then mirrored
  const feats = [[0, 0, h0], [P.LCrown, P.LCrown, h0]], rowExtra = [];
  for (const o of kept) {
    const ho = Math.max(h0 / ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ref);
    feats.push([LofZ(Math.max(0, o.sill) - ho), LofZ(o.head + ho), Math.max(h0, ho)]);
    for (const z of [o.sill > 0 ? o.sill : null, o.head, springRow(o)]) if (z !== null && z !== undefined) rowExtra.push(LofZ(z) / Ltot);
  }
  // a door or window in a flat end wall: the tube's rows are put at its sill and head (and its arch's springing) and sized to it, so the wall's rows meet the opening's edges
  if (ends === 'wall') for (const o of (d.openings || []).filter((q) => q.end === 1 || q.end === 2)) {
    const sill = o.kind === 'window' ? Math.max(0, o.sill || 0) : 0, head = sill + (o.height || 0), arch = typeof o.head === 'string' && o.head !== 'flat', ho = Math.max(h0 / ref, clamp(Math.min(o.width || 1000, o.height || 1000) / 8, h0, hmax) / ref);
    feats.push([LofZ(Math.max(0, sill) - ho), LofZ(head + ho), Math.max(h0, ho)]);
    for (const z of [sill > 0 ? sill : null, head, arch ? head - Math.min(o.rise > 0 ? o.rise : (o.width || 1000) / 2, (o.width || 1000) / 2) : null]) if (z !== null) rowExtra.push(LofZ(z) / Ltot);
  }
  const size = (L) => { let h = hmax; for (const [a, b, hh] of feats) { const dist = L < a ? a - L : L > b ? L - b : 0; h = Math.min(h, hh + grow * dist); } return h; };
  const Ls = [0]; { let L = 0; while (L < P.LCrown - 1e-9) { let nx = L + size(L); if (P.LCrown - nx < 0.5 * size(L)) nx = P.LCrown; Ls.push(Math.min(nx, P.LCrown)); L = nx; } }
  let half = Ls.map((L) => L / Ltot).concat(rowExtra.filter((v) => v < 0.5 - 1e-9)).concat([0.5]).sort((p, q) => p - q);
  half = half.filter((v, k) => k === 0 || v - half[k - 1] > 1e-6); half[0] = 0; half[half.length - 1] = 0.5;
  const rows = half.concat(half.slice(0, -1).reverse().map((v) => 1 - v));
  const M = half.length - 1;
  // columns: even over the swept angle, extra across each opening, a few in the gap so that the mask has a negative side
  const nc = clamp(Math.ceil((sweep * R0) / hmax), 12, 480), cols = [0, 1];
  for (let k = 0; k <= nc; k++) cols.push(mod(t0 + (sweep * k) / nc, TAU) / TAU);
  const open = TAU - sweep;
  for (const q of [0.2, 0.5, 0.8]) cols.push(mod(t1 + open * q, TAU) / TAU);
  for (const o of kept) {
    const ho = Math.max(h0 / ref, clamp(Math.min(o.width, o.head - Math.max(0, o.sill)) / 8, h0, hmax) / ref), c = (o.a0 + o.a1) / 2, nk = clamp(Math.ceil(o.width / ho), 6, 48);
    const colAt = (t) => { cols.push(mod(c + Math.asin(clamp(t / o.rRef, -1, 1)), TAU) / TAU); };
    for (let k = 0; k <= nk; k++) colAt(-o.width / 2 + (o.width * k) / nk);
    for (const mm of [0.25, 0.6, 1.2, 2.4]) if (mm * o.width / 2 < 0.9 * o.rRef) { colAt((o.width / 2) * (1 + mm)); colAt(-(o.width / 2) * (1 + mm)); }
  }
  const nodesU = cols.sort((p, q) => p - q).filter((v, k, arr) => k === 0 || v - arr[k - 1] > 1e-9);
  const at = (v) => profileAt(P, v * Ltot);
  const swept = (u) => { let dl = mod(u * TAU - t0, TAU); if (dl < 1e-9 || dl > TAU - 1e-9) dl = 0; else if (Math.abs(dl - sweep) < 1e-9) dl = sweep; return Math.min(dl, sweep - dl) * R0; };
  const outside = (o, u, p) => { let da = u * TAU - (o.a0 + o.a1) / 2; da = Math.abs(da - TAU * Math.round(da / TAU)); return openVal(o, da, p.z, 1e-5); };
  const region = (u, v) => {
    let g = swept(u);
    if (!kept.length) return g;
    const p = at(v), inner = v * Ltot > P.LCrown + 1e-9;
    for (const o of kept) { if ((o.face === 'inner') !== inner) continue; const val = outside(o, u, p); if (val < g) g = val; }
    return g;
  };
  const regionIdx = (u, v) => { let best = 0, bg = Infinity; const p = at(v), inner = v * Ltot > P.LCrown + 1e-9; kept.forEach((o, k) => { if ((o.face === 'inner') !== inner) return; const val = Math.max(outside(o, u, p), -1e9); if (Math.abs(val) < bg) { bg = Math.abs(val); best = k; } }); return best; };
  const posOf = (u, v) => { const p = at(v), a = u * TAU; return [p.r * Math.cos(a), p.r * Math.sin(a), p.z]; };
  const G = gridMesh(nodesU, rows, region, posOf);
  // ---- global arrays (plain, then typed)
  let X = Array.from(G.pos), XF = [], thN = [], kind = [], opening = [], uv = [], partN = [], T = Array.from(G.tris);
  const seam = [new Map(), new Map()];
  const uS = mod(t0, TAU) / TAU, uE = mod(t1, TAU) / TAU, vkey = (v) => Math.round(v * 1e9);
  for (let m = 0; m < G.n; m++) {
    const u = G.u[m], v = G.v[m], p = at(v), c = Math.cos(u * TAU), s = Math.sin(u * TAU);
    XF.push((p.r + p.off * p.nr) * c, (p.r + p.off * p.nr) * s, p.z + p.off * p.nz); thN.push(p.t); uv.push(u, v); partN.push(p.i < iArch ? 0 : 1);
    let k = KIND.interior, op = -1;
    if (Math.abs(v) < 1e-12 || Math.abs(v - 1) < 1e-12) k = KIND.base;
    else if (G.anyCut[m] && kept.length) { let g = Infinity; const inner = v * Ltot > P.LCrown + 1e-9; for (const o of kept) if ((o.face === 'inner') === inner) g = Math.min(g, outside(o, u, p)); if (Math.abs(g) < 1e-3) { k = KIND.opening; op = regionIdx(u, v); } }   // a crossing made by the swept-angle mask is not an opening
    kind.push(k); opening.push(op);
    if (Math.abs(u - uS) < 1e-9 || Math.abs(u - uS - 1) < 1e-9) seam[0].set(vkey(v), m);
    if (Math.abs(u - uE) < 1e-9 || Math.abs(u - uE + 1) < 1e-9) seam[1].set(vkey(v), m);
  }
  const addNode = (x, y, z, xf, yf, zf, t, k, part) => { X.push(x, y, z); XF.push(xf, yf, zf); thN.push(t); kind.push(k); opening.push(-1); uv.push(0, 0); partN.push(part); return X.length / 3 - 1; };
  const wallStats = [], endCut = []; let nTubeKept = 0;
  // ---- the ends
  if (ends === 'dome' || ends === 'wall') {
    const x0 = at(0).r - R0, endOpen = ends === 'wall' ? (d.openings || []).map((o, i) => ({ ...o, n: i + 1 })).filter((o) => o.end === 1 || o.end === 2) : [];
    // about six elements across the narrowest end-wall opening (a stair-stepped edge is never wider than a sixth of the opening)
    const nOpen = endOpen.length ? Math.ceil((12 * Math.max(x0, 100)) / Math.max(200, Math.min(...endOpen.map((o) => o.width || 1000)))) : 0;
    const nph = clamp(2 * Math.ceil(Math.max((Math.PI * Math.max(x0, 100)) / (2 * hmax), nOpen / 2)), 8, 160);
    for (const e of [{ k: 0, th: t0, phi0: t0, dir: -1 }, { k: 1, th: t1, phi0: t1, dir: 1 }]) {
      const C = [R0 * Math.cos(e.th), R0 * Math.sin(e.th)], nx = Math.cos(e.th), ny = Math.sin(e.th), ex = e.k === 0 ? Math.sin(e.th) : -Math.sin(e.th), ey = e.k === 0 ? -Math.cos(e.th) : Math.cos(e.th);
      const sm = seam[e.k], pole = sm.get(vkey(0.5));
      if (pole === undefined) { problems.push({ code: 'fe3.partring.seam', vars: {} }); continue; }
      const grid = [];   // grid[j][k], j = 0 the crown ... M the foot
      for (let j = 0; j <= M; j++) {
        const v = half[M - j], p = at(v), rp = p.r - R0, rF = p.r + p.off * p.nr - R0, row = [];
        for (let k = 0; k <= nph; k++) {
          if (j === 0) { row.push(pole); continue; }
          if (k === 0) { row.push(sm.get(vkey(v))); continue; }
          if (k === nph) { row.push(sm.get(vkey(1 - v))); continue; }
          let x, y, xf, yf, zf = p.z + p.off * p.nz;
          if (ends === 'dome') { const ph = e.phi0 + e.dir * (Math.PI * k) / nph; x = C[0] + rp * Math.cos(ph); y = C[1] + rp * Math.sin(ph); xf = C[0] + rF * Math.cos(ph); yf = C[1] + rF * Math.sin(ph); }
          else { const u = rp * (1 - (2 * k) / nph); x = C[0] + u * nx; y = C[1] + u * ny; xf = x; yf = y; zf = p.z; }
          row.push(addNode(x, y, p.z, xf, yf, zf, ends === 'wall' ? tb0 : p.t, j === M ? KIND.base : KIND.interior, p.i < iArch ? 0 : 1));
        }
        grid.push(row);
      }
      const tri = (a, b, c) => {
        if (a === b || b === c || a === c) return;
        const A = [X[3 * a], X[3 * a + 1], X[3 * a + 2]], B = [X[3 * b], X[3 * b + 1], X[3 * b + 2]], Cc = [X[3 * c], X[3 * c + 1], X[3 * c + 2]];
        const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = Cc[0] - A[0], vy = Cc[1] - A[1], vz = Cc[2] - A[2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        let out;
        if (ends === 'wall') out = n[0] * ex + n[1] * ey;   // the wall faces along the tube's outward tangent
        else { const o = [XF[3 * a] + XF[3 * b] + XF[3 * c] - A[0] - B[0] - Cc[0], XF[3 * a + 1] + XF[3 * b + 1] + XF[3 * c + 1] - A[1] - B[1] - Cc[1], XF[3 * a + 2] + XF[3 * b + 2] + XF[3 * c + 2] - A[2] - B[2] - Cc[2]]; out = n[0] * o[0] + n[1] * o[1] + n[2] * o[2]; }
        if (out >= 0) T.push(a, b, c); else T.push(a, c, b);
      };
      const T0 = T.length;
      for (let k = 0; k < nph; k++) tri(grid[0][0], grid[1][k], grid[1][k + 1]);
      for (let j = 1; j < M; j++) for (let k = 0; k < nph; k++) { const a = grid[j][k], b = grid[j + 1][k], c = grid[j + 1][k + 1], dd = grid[j][k + 1]; tri(a, b, c); tri(a, c, dd); }
      // an opening in this flat end wall: its triangles go (those whose centre lies inside the profile)
      const eo = endOpen.filter((o) => o.end === e.k + 1);
      if (eo.length) {
        const o = eo[0], off = Number(o.endOff) || 0, kindW = o.kind === 'window' ? 'window' : 'door', sill = kindW === 'door' ? 0 : Math.max(0, o.sill || 0), arch = typeof o.head === 'string' && o.head !== 'flat';
        const pr = profile({ width: o.width, sill, head: sill + o.height, headKind: arch ? o.head : 'flat', rise: arch ? o.rise : 0 });
        let zTop = -Infinity; for (const nd of grid[0]) zTop = Math.max(zTop, X[3 * nd + 2]);
        // the wall's half width at a height: the distance of its end columns from the centre line
        const hwAt = (z) => { let best = 0; for (let j = 1; j <= M; j++) { const a = grid[j][0]; const zz = X[3 * a + 2]; if (zz >= z - 1e-6) { const dx = X[3 * a] - C[0], dy = X[3 * a + 1] - C[1]; best = Math.max(best, Math.hypot(dx, dy)); } } return best; };
        const fits = sill + o.height <= zTop - 100 && Math.abs(off) + o.width / 2 <= Math.min(hwAt(sill), hwAt(sill + o.height)) - 150;
        if (!fits) problems.push({ code: 'fe3.partring.endopen', vars: { n: o.n } });
        else {
          const keep = []; let gone = 0;
          for (let q = T0; q < T.length; q += 3) {
            const a = T[q], b = T[q + 1], c = T[q + 2], cx = (X[3 * a] + X[3 * b] + X[3 * c]) / 3 - C[0], cy = (X[3 * a + 1] + X[3 * b + 1] + X[3 * c + 1]) / 3 - C[1], cz = (X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2]) / 3;
            const u = cx * nx + cy * ny;
            if (pr.inside(u - off, cz)) gone++; else keep.push(a, b, c);
          }
          T.length = T0; for (let q = 0; q < keep.length; q++) T.push(keep[q]);
          endCut.push({ end: e.k + 1, n: o.n, facets: gone }); problems.push({ code: 'fe3.partring.endcut', vars: { end: e.k + 1, n: o.n, facets: gone } });
        }
      }
      wallStats.push({ end: e.k, nodes: grid.reduce((s, r) => s + r.length, 0) });
    }
  }
  // ---- weld nodes that sit on one another (the tube's end line and the end's own boundary; a crossing the mask left beside a grid node): by position, to a thousandth of a millimetre
  {
    const N0 = X.length / 3, hash = new Map(), remap = new Int32Array(N0), keepI = [];
    for (let i = 0; i < N0; i++) {
      const key = Math.round(X[3 * i] * 1000) + '|' + Math.round(X[3 * i + 1] * 1000) + '|' + Math.round(X[3 * i + 2] * 1000), h = hash.get(key);
      if (h === undefined) { hash.set(key, i); remap[i] = i; keepI.push(i); continue; }
      remap[i] = h;
      if (kind[i] === KIND.base || kind[h] === KIND.base) kind[h] = KIND.base; else if (kind[h] !== KIND.opening && kind[i] === KIND.opening) { kind[h] = KIND.opening; opening[h] = opening[i]; }
    }
    const newId = new Int32Array(N0); keepI.forEach((o, k) => { newId[o] = k; });
    const nx = [], nxf = [], nth = [], nk = [], nop = [], nuv = [], npt = [];
    for (const i of keepI) { nx.push(X[3 * i], X[3 * i + 1], X[3 * i + 2]); nxf.push(XF[3 * i], XF[3 * i + 1], XF[3 * i + 2]); nth.push(thN[i]); nk.push(kind[i]); nop.push(opening[i]); nuv.push(uv[2 * i], uv[2 * i + 1]); npt.push(partN[i]); }
    const nT = []; for (let k = 0; k < T.length; k += 3) { const a = newId[remap[T[k]]], b = newId[remap[T[k + 1]]], c = newId[remap[T[k + 2]]]; if (a === b || b === c || a === c) continue; nT.push(a, b, c); }
    nTubeKept = 0; for (let k = 0; k < G.tris.length; k += 3) { const a = newId[remap[T[k]]], b = newId[remap[T[k + 1]]], c = newId[remap[T[k + 2]]]; if (!(a === b || b === c || a === c)) nTubeKept++; }
    X = nx; XF = nxf; thN = nth; kind = nk; opening = nop; uv = nuv; partN = npt; T = nT;
  }
  // ---- orientation of the tube's facets (the form's side is outward), as ring.js
  const N = X.length / 3, Xa = Float64Array.from(X), XFa = Float64Array.from(XF), Ta = Int32Array.from(T);
  let flipped = 0;
  const nTube = nTubeKept;
  for (let e = 0; e < nTube; e++) {
    const a = Ta[3 * e], b = Ta[3 * e + 1], c = Ta[3 * e + 2];
    const ux = Xa[3 * b] - Xa[3 * a], uy = Xa[3 * b + 1] - Xa[3 * a + 1], uz = Xa[3 * b + 2] - Xa[3 * a + 2], vx = Xa[3 * c] - Xa[3 * a], vy = Xa[3 * c + 1] - Xa[3 * a + 1], vz = Xa[3 * c + 2] - Xa[3 * a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ox = XFa[3 * a] + XFa[3 * b] + XFa[3 * c] - Xa[3 * a] - Xa[3 * b] - Xa[3 * c], oy = XFa[3 * a + 1] + XFa[3 * b + 1] + XFa[3 * c + 1] - Xa[3 * a + 1] - Xa[3 * b + 1] - Xa[3 * c + 1], oz = XFa[3 * a + 2] + XFa[3 * b + 2] + XFa[3 * c + 2] - Xa[3 * a + 2] - Xa[3 * b + 2] - Xa[3 * c + 2];
    if (nx * ox + ny * oy + nz * oz < 0) { Ta[3 * e + 1] = c; Ta[3 * e + 2] = b; flipped++; }
  }
  const ek = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a), em = new Map();
  for (let e = 0; e < Ta.length / 3; e++) for (let k = 0; k < 3; k++) { const a = Ta[3 * e + k], b = Ta[3 * e + (k + 1) % 3], key = ek(a, b), h = em.get(key); if (h) h.n++; else em.set(key, { a, b, e, n: 1 }); }
  const bedges = []; let nonMan = 0; for (const h of em.values()) { if (h.n === 1) bedges.push({ a: h.a, b: h.b, e: h.e }); else if (h.n > 2) nonMan++; }
  const thF = new Float64Array(Ta.length / 3), info = new Int32Array(Ta.length / 3), used = new Uint8Array(N);
  let minAng = Math.PI, thin = 0;
  for (let e = 0; e < Ta.length / 3; e++) {
    const ids = [Ta[3 * e], Ta[3 * e + 1], Ta[3 * e + 2]]; thF[e] = (thN[ids[0]] + thN[ids[1]] + thN[ids[2]]) / 3; info[e] = partN[ids[0]]; for (const i of ids) used[i] = 1;
    const len = [0, 1, 2].map((k) => { const a = ids[k], b = ids[(k + 1) % 3]; return Math.hypot(Xa[3 * a] - Xa[3 * b], Xa[3 * a + 1] - Xa[3 * b + 1], Xa[3 * a + 2] - Xa[3 * b + 2]); });
    let mm = Math.PI; for (let k = 0; k < 3; k++) { const a = len[k], b = len[(k + 1) % 3], c = len[(k + 2) % 3]; const ang = Math.acos(clamp((a * a + b * b - c * c) / (2 * a * b || 1), -1, 1)); if (ang < mm) mm = ang; }
    if (mm < minAng) minAng = mm; if (mm < 0.1745) thin++;
  }
  const base = []; for (let n = 0; n < N; n++) if (kind[n] === KIND.base && used[n]) base.push(n);
  const mid = t0 + sweep / 2;
  const unit = { kind: 'torus', cx: 0, cy: 0, a: P.a, b: P.a, S: 0, H: d.height + d.stem, hs: d.stem, mirrorU: () => null };
  return {
    N, M: Ta.length / 3, X: Xa, XF: XFa, T: Ta, th: thF, thN: Float64Array.from(thN), kind: Uint8Array.from(kind), opening: Int32Array.from(opening), unit: new Int32Array(N), part: Uint8Array.from(partN), uv: Float64Array.from(uv),
    rep: new Array(N).fill(null), base, bedges, info, used, units: [unit], kept, problems, h0, hmax, detail: f, endCut,
    ring: { P, rcirc: P.rcirc, hs: d.stem, A: P.A, a: P.a, ai: P.ai, partial: true, ends, t0, t1, sweep, midDx: Math.cos(mid), midDy: Math.sin(mid) },
    stats: { nodes: N, facets: Ta.length / 3, minAngleDeg: (minAng * 180) / Math.PI, thinFacets: thin, flipped, ties: { junction: 0, seam: 0, free: 0, merged: 0 }, nonManifold: nonMan,
      parts: [{ part: 'ring', nodes: G.n, rows: rows.length, cols: nodesU.length - 1 }, ...wallStats.map((w) => ({ part: 'end-' + ends, nodes: w.nodes }))] },
  };
}

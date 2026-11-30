/* SPDX-License-Identifier: Apache-2.0 */
/**
 * results.js: load combinations, resultants, stresses, tables and the statics line of the shell analysis (0.12 DOME.11, lane fe3). Host-free.
 *
 * Every unit case's facet resultants (N in N/mm = kN/m, M in N = N mm/mm = 1e-3 kN m/m, in each facet's own axes) combine linearly with the load factors of the design
 * (analysis.js `combinations`). From the combined N, M of each facet:
 *   - membrane forces and moments along (up the slope; at a flat top: away from the dome's centre), round (across it) and the shear between, and their principal values;
 *   - the stress on BOTH faces, sigma = N / t -+ 6 M / t^2 (inside +, outside -; uncracked), principal values of each face's tensor; tension +;
 *   - movements of the nodes, reactions at the base and the statics line (reactions + the load = 0, printed).
 * Signs as bending.js: forces + tension; a moment + stretches the INSIDE face. Facet values are constant (N) or at the centre (M); node fields are area-weighted
 * means of the facets round the node.
 */
import { principal } from './element.js';
import { KIND } from './mesh.js';
import { frameOf, tl, profile } from '../openings.js';

const KN = 1e-3;

/** Σ factor × the unit cases' arrays. */
function sumArr(units, terms, key, len) { const out = new Float64Array(len); for (const [id, f] of terms) { const u = units[id]; if (!u || f === 0) continue; const a = u[key]; for (let i = 0; i < len; i++) out[i] += f * a[i]; } return out; }
const sumVec = (units, terms, key) => { const o = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0, mz: 0 }; for (const [id, f] of terms) { const u = units[id]; if (!u) continue; for (const k in o) o[k] += f * u[key][k]; } return o; };

/** The per-facet fields of one combination. */
function facetFields(mesh, geo, sys, N, M) {
  const nf = mesh.M, F = {};
  for (const k of ['A1', 'A2', 'Naa', 'Nrr', 'Nar', 'Nmax', 'Nmin', 'Maa', 'Mrr', 'Mar', 'Mmax', 'Mmin', 'sInMax', 'sInMin', 'sOutMax', 'sOutMin', 'sTen', 'sComp']) F[k] = new Float64Array(nf);
  const unitC = mesh.units[0], up = [0, 0, 1];
  for (let e = 0; e < nf; e++) {
    const fr = sys.facets[e].fr, n = fr.e3, t = mesh.th[e];
    const nxx = N[3 * e], nyy = N[3 * e + 1], nxy = N[3 * e + 2], mxx = M[3 * e], myy = M[3 * e + 1], mxy = M[3 * e + 2];
    // along: steepest ascent in the facet's plane; flat: away from the dome's centre
    let a = [up[0] - n[0] * n[2], up[1] - n[1] * n[2], up[2] - n[2] * n[2]], al = Math.hypot(a[0], a[1], a[2]);
    if (al < 0.03) { const cx = geo.cen[3 * e] - unitC.cx, cy = geo.cen[3 * e + 1] - unitC.cy; a = [cx - n[0] * (cx * n[0] + cy * n[1]), cy - n[1] * (cx * n[0] + cy * n[1]), -n[2] * (cx * n[0] + cy * n[1])]; al = Math.hypot(a[0], a[1], a[2]) || 1; }
    a = [a[0] / al, a[1] / al, a[2] / al];
    const a1 = a[0] * fr.e1[0] + a[1] * fr.e1[1] + a[2] * fr.e1[2], a2 = a[0] * fr.e2[0] + a[1] * fr.e2[1] + a[2] * fr.e2[2], r1 = -a2, r2 = a1;   // round = e3 x a, in local axes (-a2, a1)
    const ten = (xx, yy, xy, p, q) => xx * p[0] * q[0] + yy * p[1] * q[1] + xy * (p[0] * q[1] + p[1] * q[0]);
    const A = [a1, a2], R = [r1, r2];
    F.A1[e] = a1; F.A2[e] = a2;
    F.Naa[e] = ten(nxx, nyy, nxy, A, A); F.Nrr[e] = ten(nxx, nyy, nxy, R, R); F.Nar[e] = ten(nxx, nyy, nxy, A, R);
    F.Maa[e] = ten(mxx, myy, mxy, A, A); F.Mrr[e] = ten(mxx, myy, mxy, R, R); F.Mar[e] = ten(mxx, myy, mxy, A, R);
    const pN = principal(nxx, nyy, nxy), pM = principal(mxx, myy, mxy);
    F.Nmax[e] = pN.max; F.Nmin[e] = pN.min; F.Mmax[e] = pM.max; F.Mmin[e] = pM.min;
    const s6 = 6 / (t * t), pin = principal(nxx / t + s6 * mxx, nyy / t + s6 * myy, nxy / t + s6 * mxy), pout = principal(nxx / t - s6 * mxx, nyy / t - s6 * myy, nxy / t - s6 * mxy);
    F.sInMax[e] = pin.max; F.sInMin[e] = pin.min; F.sOutMax[e] = pout.max; F.sOutMin[e] = pout.min;
    F.sTen[e] = Math.max(pin.max, pout.max); F.sComp[e] = Math.min(pin.min, pout.min);
  }
  return F;
}

/** Area-weighted node values of a facet field. */
export function nodeField(mesh, geo, arr) {
  const num = new Float64Array(mesh.N), den = new Float64Array(mesh.N);
  for (let e = 0; e < mesh.M; e++) for (let k = 0; k < 3; k++) { const n = mesh.T[3 * e + k]; num[n] += arr[e] * geo.area[e]; den[n] += geo.area[e]; }
  const out = new Float64Array(mesh.N);
  for (let n = 0; n < mesh.N; n++) out[n] = den[n] > 0 ? num[n] / den[n] : 0;
  // a tied node takes its masters' mean
  for (let n = 0; n < mesh.N; n++) if (mesh.rep[n] && !(den[n] > 0)) { let v = 0; for (const [m, w] of mesh.rep[n]) v += w * out[m]; out[n] = v; }
  return out;
}

/** Facets cut by a vertical plane through (px, py) along (dx, dy): [{ e, l, z, x, y }] at the middle of each facet's cut segment. */
export function cutFacets(mesh, px, py, dx, dy) {
  const X = mesh.X, T = mesh.T, out = [];
  for (let e = 0; e < mesh.M; e++) {
    const ids = [T[3 * e], T[3 * e + 1], T[3 * e + 2]], sd = ids.map((n) => (X[3 * n] - px) * -dy + (X[3 * n + 1] - py) * dx), pts = [];
    for (let k = 0; k < 3; k++) {
      const i = ids[k], j = ids[(k + 1) % 3], si = sd[k], sj = sd[(k + 1) % 3];
      if ((si < 0 && sj >= 0) || (si >= 0 && sj < 0)) { const t = si / (si - sj); pts.push([X[3 * i] + t * (X[3 * j] - X[3 * i]), X[3 * i + 1] + t * (X[3 * j + 1] - X[3 * i + 1]), X[3 * i + 2] + t * (X[3 * j + 2] - X[3 * i + 2])]); }
    }
    if (pts.length !== 2) continue;
    const x = (pts[0][0] + pts[1][0]) / 2, y = (pts[0][1] + pts[1][1]) / 2, z = (pts[0][2] + pts[1][2]) / 2;
    out.push({ e, l: (x - px) * dx + (y - py) * dy, z, x, y });
  }
  return out;
}
/** n stations at equal arc length along an ordered list of cut points. */
function pickStations(list, n = 9) {
  if (list.length === 0) return [];
  const cum = [0];
  for (let i = 1; i < list.length; i++) cum.push(cum[i - 1] + Math.hypot(list[i].l - list[i - 1].l, list[i].z - list[i - 1].z));
  const total = cum[cum.length - 1] || 1, out = [];
  for (let k = 0; k < n; k++) { const tg = (total * k) / (n - 1); let b = 0; for (let i = 1; i < list.length; i++) if (Math.abs(cum[i] - tg) < Math.abs(cum[b] - tg)) b = i; out.push({ ...list[b], s: cum[b] / total }); }
  return out;
}

/** The sections of a design: [{ id, kind: 'ray' | 'arch' | 'seam', px, py, dx, dy }]. */
export function sectionsOf(mesh, d) {
  const u0 = mesh.units[0], out = [];
  if (mesh.ring) out.push({ id: 'ring', kind: 'ring', px: 0, py: 0, dx: mesh.ring.midDx === undefined ? 1 : mesh.ring.midDx, dy: mesh.ring.midDy === undefined ? 0 : mesh.ring.midDy });   // 0.12.1: from the outer stem's foot over the arch to the inner stem's foot
  else if (mesh.units.length > 1) {
    const u1 = mesh.units[1], L = Math.hypot(u1.cx - u0.cx, u1.cy - u0.cy) || 1, dx = (u1.cx - u0.cx) / L, dy = (u1.cy - u0.cy) / L;
    out.push({ id: 'across', kind: 'arch', px: (u0.cx + u1.cx) / 2, py: (u0.cy + u1.cy) / 2, dx, dy, ex: u0.cx, ey: u0.cy });
    out.push({ id: 'seam', kind: 'seam' });
    out.push({ id: 'main', kind: 'ray', px: u0.cx, py: u0.cy, dx: 1, dy: 0 });
  } else if (d.plan === 'oval') {
    out.push({ id: 'long', kind: 'ray', px: u0.cx, py: u0.cy, dx: 1, dy: 0 }, { id: 'short', kind: 'ray', px: u0.cx, py: u0.cy, dx: 0, dy: 1 });
  } else if (d.plan === 'long') {
    out.push({ id: 'along', kind: 'ray', px: u0.cx, py: u0.cy, dx: 1, dy: 0 }, { id: 'across', kind: 'ray', px: u0.cx, py: u0.cy, dx: 0, dy: 1 });
  } else out.push({ id: 'meridian', kind: 'ray', px: u0.cx, py: u0.cy, dx: 1, dy: 0 });
  return out;
}

const dispAt = (U, mesh, e, k = 0) => { let ux = 0, uy = 0, uz = 0; for (let i = 0; i < 3; i++) { const n = mesh.T[3 * e + i]; ux += U[6 * n]; uy += U[6 * n + 1]; uz += U[6 * n + 2]; } return Math.hypot(ux, uy, uz) / 3; };

/** The rows of one section for one combination. */
function sectionRows(mesh, geo, F, U, sec, nodeFacets, SM) {
  let list = [];
  if (sec.kind === 'seam') {
    const nodes = []; for (let n = 0; n < mesh.N; n++) if ((mesh.kind[n] === KIND.seam || mesh.opening[n] === -2) && !mesh.rep[n]) nodes.push(n);
    nodes.sort((p, q) => mesh.X[3 * p + 2] - mesh.X[3 * q + 2]);
    const pts = nodes.map((n) => ({ e: nodeFacets[n] ? nodeFacets[n][0] : -1, l: 0, z: mesh.X[3 * n + 2], x: mesh.X[3 * n], y: mesh.X[3 * n + 1], n })).filter((p) => p.e >= 0);
    list = pts;
  } else {
    list = cutFacets(mesh, sec.px, sec.py, sec.dx, sec.dy);
    if (sec.kind === 'ring') {
      const rg = mesh.ring;
      list = list.filter((p) => p.l > 0);
      for (const p of list) { const outer = p.l > rg.rcirc; p.key = p.z < rg.hs - 1e-6 ? (outer ? -1 + p.z / rg.hs : 2 - p.z / rg.hs) : Math.atan2(p.z - rg.hs, p.l - rg.rcirc) / Math.PI; }
      list.sort((p, q) => p.key - q.key);
    } else if (sec.kind === 'ray') { list = list.filter((p) => p.l > 0).sort((p, q) => p.z - q.z || p.l - q.l); }
    else if (list.length) {
      const cl = list.reduce((s, p) => s + p.l, 0) / list.length, cz = list.reduce((s, p) => s + p.z, 0) / list.length, lo = Math.min(...list.map((p) => p.z));
      list.forEach((p) => { p.a = Math.atan2(p.z - (lo - 0.3 * (cz - lo + 1)), p.l - cl); });
      list.sort((p, q) => q.a - p.a);
    }
  }
  return pickStations(list, 9).map((p) => {
    const e = p.e, a = mesh.T[3 * e], b = mesh.T[3 * e + 1], c = mesh.T[3 * e + 2], av = (arr) => (arr[a] + arr[b] + arr[c]) / 3;   // the smoothed (node-averaged) field at the facet's centre
    return { s: p.s, x: p.x, y: p.y, z: p.z, r: Math.hypot(p.x, p.y), t: mesh.th[e], Nalong: av(SM.Naa), Nround: av(SM.Nrr), Nshear: av(SM.Nar), Malong: av(SM.Maa) * KN, Mround: av(SM.Mrr) * KN, Mshear: av(SM.Mar) * KN, sTen: av(SM.sTen), sComp: av(SM.sComp), disp: dispAt(U, mesh, e) };
  });
}

/** The edge loops of each kept opening: ordered node chains from the boundary edges the cut made. */
function openingLoops(mesh) {
  const byOp = new Map();
  for (const be of mesh.bedges) {
    const ka = mesh.opening[be.a], kb = mesh.opening[be.b];
    if (ka < 0 || ka !== kb || mesh.kind[be.a] !== KIND.opening && mesh.kind[be.a] !== KIND.junction && mesh.kind[be.a] !== KIND.base) continue;
    if (mesh.kind[be.a] === KIND.seam || mesh.kind[be.b] === KIND.seam) continue;
    (byOp.get(ka) || byOp.set(ka, []).get(ka)).push(be);
  }
  const out = [];
  for (const [k, edges] of byOp) {
    // chain: follow a -> b; pick the longest chain
    const next = new Map(); for (const be of edges) next.set(be.a, be);
    const used = new Set(); let best = [];
    for (const be of edges) {
      if (used.has(be)) continue;
      let cur = be; const chain = [];
      // go back to a start
      let guard = 0, s = be; const prev = new Map(); for (const b2 of edges) prev.set(b2.b, b2);
      while (prev.get(s.a) && prev.get(s.a) !== be && guard++ < edges.length) s = prev.get(s.a);
      cur = s; guard = 0;
      while (cur && !used.has(cur) && guard++ <= edges.length) { used.add(cur); chain.push(cur); cur = next.get(cur.b); }
      if (chain.length > best.length) best = chain;
    }
    out.push({ k, edges: best, all: edges });
  }
  return out;
}

/** The combinations the panel offers to switch on (0.12.1): dead load + the loads named. `snowUneven` adds the uneven snow share. */
export const COMBO_PRESETS = [
  { id: 'dead+temp', temp: 1 }, { id: 'dead+snow+temp', snow: 1, temp: 1 }, { id: 'dead+wind+temp', wind: 1, temp: 1 }, { id: 'dead+seismic+temp', seismic: 1, temp: 1 },
  { id: 'dead+shrink', shrink: 1 }, { id: 'dead+snow+shrink', snow: 1, shrink: 1 }, { id: 'dead+temp+shrink', temp: 1, shrink: 1 }, { id: 'dead+snow+temp+shrink', snow: 1, temp: 1, shrink: 1 },
];

/** The factor combinations of a design: [{ id, label, terms: [[unit case, factor]], tensionTerms? }] (the load factors in force, as bending.js and harmonic.js combine them). */
export function combinations(d, opt = {}) {
  const share = Number(opt.snowUneven) || 0, out = [];
  const earth = opt.ground && opt.ground.ground > 0 ? [['earth', 1]] : [];   // DOME.33 (second pass): the earth pressure on the buried shell is permanent, at factor 1
  const gd = (g) => [['dead', g], ['floors', g], ...earth];
  out.push({ id: 'dead', label: { dead: d.gammaDeadAlone }, terms: gd(d.gammaDeadAlone) });
  if (d.snow > 0) out.push({ id: 'snow', label: { dead: d.gammaDead, snow: d.gammaSnow }, terms: [...gd(d.gammaDead), ['snow', d.snow * d.gammaSnow]] });
  if (d.snow > 0 && share > 0) out.push({ id: 'snowUneven', label: { dead: d.gammaDead, snow: d.gammaSnow }, terms: [...gd(d.gammaDead), ['snow', d.snow * d.gammaSnow], ['snowUneven', d.snow * d.gammaSnow * share]] });
  if (d.wind > 0) out.push({ id: 'wind', label: { dead: d.gammaDead, deadMin: d.gammaDeadMin, wind: d.gammaWind }, terms: [...gd(d.gammaDead), ['wind', d.wind * d.gammaWind]], tensionTerms: [...gd(d.gammaDeadMin), ['wind', d.wind * d.gammaWind]] });
  if (d.seismic > 0) out.push({ id: 'seismic', label: { dead: d.gammaDead, deadMin: d.gammaDeadMin, seismic: d.gammaSeismic }, terms: [...gd(d.gammaDead), ['seismic', d.seismic * d.gammaSeismic], ['floorsH', d.seismic * d.gammaSeismic]], tensionTerms: [...gd(d.gammaDeadMin), ['seismic', d.seismic * d.gammaSeismic], ['floorsH', d.seismic * d.gammaSeismic]] });
  const dT = Number(opt.tempUniform) || 0, dG = Number(opt.tempGradient) || 0, sh = Number(opt.shrinkage) || 0;
  // 0.12.1: the factors on temperature and shrinkage (governed figures with the rule ids load.factor.temperature / load.factor.shrinkage; the person types them; start 1)
  const gT = opt.gammaTemp === undefined || opt.gammaTemp === null || opt.gammaTemp === '' ? 1 : Number(opt.gammaTemp), gS = opt.gammaShrink === undefined || opt.gammaShrink === null || opt.gammaShrink === '' ? 1 : Number(opt.gammaShrink);
  if (dT !== 0 || dG !== 0) out.push({ id: 'thermal', label: { temp: dT, gradient: dG, gamma: gT }, terms: [['tempUniform', dT * gT], ['tempGradient', dG * gT]], alone: true });
  if (sh !== 0) out.push({ id: 'shrinkage', label: { strain: sh, gamma: gS }, terms: [['shrink', -sh * gS]], alone: true });   // a positive typed number shortens the shell (forcesin.js)
  // the combinations the person switched on: dead load always, plus the loads named, each with its own factor; dead at gammaDead when a live load is in it, else gammaDeadAlone
  const skipped = [];
  for (const cb of Array.isArray(opt.combos) ? opt.combos : []) {
    if (!cb || !cb.id) continue;
    const terms = [], tension = [], label = {}, live = !!(cb.snow || cb.snowUneven || cb.wind || cb.seismic), g = live ? d.gammaDead : d.gammaDeadAlone;
    if ((cb.snow || cb.snowUneven) && !(d.snow > 0)) { skipped.push({ id: cb.id, why: 'snow' }); continue; }
    if (cb.wind && !(d.wind > 0)) { skipped.push({ id: cb.id, why: 'wind' }); continue; }
    if (cb.seismic && !(d.seismic > 0)) { skipped.push({ id: cb.id, why: 'seismic' }); continue; }
    if (cb.temp && dT === 0 && dG === 0) { skipped.push({ id: cb.id, why: 'temp' }); continue; }
    if (cb.shrink && sh === 0) { skipped.push({ id: cb.id, why: 'shrink' }); continue; }
    terms.push(...gd(g)); label.dead = g;
    if (cb.snow || cb.snowUneven) { terms.push(['snow', d.snow * d.gammaSnow]); label.snow = d.gammaSnow; if (cb.snowUneven && share > 0) terms.push(['snowUneven', d.snow * d.gammaSnow * share]); }
    if (cb.wind) { terms.push(['wind', d.wind * d.gammaWind]); label.wind = d.gammaWind; }
    if (cb.seismic) { terms.push(['seismic', d.seismic * d.gammaSeismic], ['floorsH', d.seismic * d.gammaSeismic]); label.seismic = d.gammaSeismic; }
    if (cb.temp) { terms.push(['tempUniform', dT * gT], ['tempGradient', dG * gT]); label.temp = gT; }
    if (cb.shrink) { terms.push(['shrink', -sh * gS]); label.shrink = gS; }
    const rec = { id: 'combo:' + cb.id, label, terms, combo: true, parts: { ...cb } };
    if (cb.wind || cb.seismic) { label.deadMin = d.gammaDeadMin; rec.tensionTerms = [...gd(d.gammaDeadMin), ...terms.filter(([id]) => id !== 'dead' && id !== 'floors' && id !== 'earth')]; }
    out.push(rec);
  }
  out.skipped = skipped;
  return out;
}

const extreme = (arr, mesh, geo, sign) => {
  let best = -1, v = sign > 0 ? -Infinity : Infinity;
  for (let e = 0; e < arr.length; e++) if (sign > 0 ? arr[e] > v : arr[e] < v) { v = arr[e]; best = e; }
  return best < 0 ? null : { value: v, e: best, x: geo.cen[3 * best], y: geo.cen[3 * best + 1], z: geo.cen[3 * best + 2], t: mesh.th[best] };
};

/** The ring of one opening: stations along its edge with the facet's resultants and stresses, and the peak against the far field. */
function openingRows(mesh, geo, sys, F, N, M, loop, n12 = 12) {
  const X = mesh.X, edges = loop.edges;
  if (edges.length < 3) return null;
  const cum = [0]; for (const be of edges) cum.push(cum[cum.length - 1] + Math.hypot(X[3 * be.a] - X[3 * be.b], X[3 * be.a + 1] - X[3 * be.b + 1], X[3 * be.a + 2] - X[3 * be.b + 2]));
  const total = cum[cum.length - 1];
  // centre and equivalent radius (area of the loop: half the sum of cross products)
  let cx = 0, cy = 0, cz = 0; for (const be of edges) { cx += X[3 * be.a]; cy += X[3 * be.a + 1]; cz += X[3 * be.a + 2]; }
  cx /= edges.length; cy /= edges.length; cz /= edges.length;
  let ax = 0, ay = 0, az = 0;
  for (const be of edges) { const p = [X[3 * be.a] - cx, X[3 * be.a + 1] - cy, X[3 * be.a + 2] - cz], q = [X[3 * be.b] - cx, X[3 * be.b + 1] - cy, X[3 * be.b + 2] - cz]; ax += p[1] * q[2] - p[2] * q[1]; ay += p[2] * q[0] - p[0] * q[2]; az += p[0] * q[1] - p[1] * q[0]; }
  const area = Math.hypot(ax, ay, az) / 2, req = Math.sqrt(area / Math.PI);
  const per = (e, be) => {
    const fr = sys.facets[e].fr, tx = X[3 * be.b] - X[3 * be.a], ty = X[3 * be.b + 1] - X[3 * be.a + 1], tz = X[3 * be.b + 2] - X[3 * be.a + 2], tl = Math.hypot(tx, ty, tz) || 1;
    const t1 = (tx * fr.e1[0] + ty * fr.e1[1] + tz * fr.e1[2]) / tl, t2 = (tx * fr.e2[0] + ty * fr.e2[1] + tz * fr.e2[2]) / tl, n1 = -t2, n2 = t1;
    const q = (a, b, c, p, r) => a * p[0] * r[0] + b * p[1] * r[1] + c * (p[0] * r[1] + p[1] * r[0]);
    const T = [t1, t2], Nn = [n1, n2], t = mesh.th[e], s6 = 6 / (t * t);
    const ntt = q(N[3 * e], N[3 * e + 1], N[3 * e + 2], T, T), nnn = q(N[3 * e], N[3 * e + 1], N[3 * e + 2], Nn, Nn), mtt = q(M[3 * e], M[3 * e + 1], M[3 * e + 2], T, T);
    return { Nedge: ntt, Nnormal: nnn, Medge: mtt * KN, sEdgeIn: ntt / t + s6 * mtt, sEdgeOut: ntt / t - s6 * mtt };
  };
  const rows = [];
  for (let k = 0; k < n12; k++) {
    const tg = (total * (k + 0.5)) / n12; let b = 0; for (let i = 0; i < edges.length; i++) if (cum[i] <= tg) b = i;
    const be = edges[b], e = be.e, r = per(e, be);
    rows.push({ s: tg / total, x: (X[3 * be.a] + X[3 * be.b]) / 2, y: (X[3 * be.a + 1] + X[3 * be.b + 1]) / 2, z: (X[3 * be.a + 2] + X[3 * be.b + 2]) / 2, t: mesh.th[e], ...r, sTen: F.sTen[e], sComp: F.sComp[e] });
  }
  // the peak over EVERY edge facet, the far field from the facets 3 to 5 equivalent radii out
  let peakT = -Infinity, peakC = Infinity, where = null;
  for (const be of edges) { const e = be.e; if (F.sTen[e] > peakT) { peakT = F.sTen[e]; where = { x: geo.cen[3 * e], y: geo.cen[3 * e + 1], z: geo.cen[3 * e + 2] }; } if (F.sComp[e] < peakC) peakC = F.sComp[e]; }
  const far = [];
  for (let e = 0; e < mesh.M; e++) { const dd = Math.hypot(geo.cen[3 * e] - cx, geo.cen[3 * e + 1] - cy, geo.cen[3 * e + 2] - cz) / req; if (dd >= 3 && dd <= 5) far.push(Math.max(Math.abs(F.sTen[e]), Math.abs(F.sComp[e]))); }
  far.sort((a, b) => a - b);
  const farV = far.length ? far[Math.floor(far.length / 2)] : 0;
  return { rows, peakTension: peakT, peakCompression: peakC, where, far: farV, factor: farV > 1e-9 ? Math.max(Math.abs(peakT), Math.abs(peakC)) / farV : 0, radius: req, area, edgeFacets: edges.length };
}


// ---------------------------------------------------------------------------------------------------------------- opening corners and sides that do not depend on the mesh
/** Starting figure of the distance from a corner at which its stress is reported, in shell thicknesses. OURS, not from a standard: far enough (2 t) that the stress is a few elements from the square corner's singularity. */
export const CORNER_DIST_START = 2;

/**
 * A sampler of node fields at any point of the shell: the point is projected on the nearest facet (found through the nearest nodes and the facets round them) and the node values are
 * interpolated with that facet's barycentric weights (clamped to the facet). A grid of the nodes keeps the search cheap.
 */
function makeSampler(mesh) {
  const X = mesh.X, T = mesh.T, cell = Math.max(60, mesh.hmax || 200), grid = new Map(), key = (i, j, k) => i + ',' + j + ',' + k, nf = new Map();
  for (let n = 0; n < mesh.N; n++) { if (!mesh.used[n]) continue; const k = key(Math.floor(X[3 * n] / cell), Math.floor(X[3 * n + 1] / cell), Math.floor(X[3 * n + 2] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(n); }
  for (let e = 0; e < mesh.M; e++) for (let k = 0; k < 3; k++) { const n = T[3 * e + k]; (nf.get(n) || nf.set(n, []).get(n)).push(e); }
  const tri = (e, x, y, z) => {
    const a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2], ax = X[3 * a], ay = X[3 * a + 1], az = X[3 * a + 2];
    const v0 = [X[3 * b] - ax, X[3 * b + 1] - ay, X[3 * b + 2] - az], v1 = [X[3 * c] - ax, X[3 * c + 1] - ay, X[3 * c + 2] - az], v2 = [x - ax, y - ay, z - az];
    const d00 = v0[0] * v0[0] + v0[1] * v0[1] + v0[2] * v0[2], d01 = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2], d11 = v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2], d20 = v2[0] * v0[0] + v2[1] * v0[1] + v2[2] * v0[2], d21 = v2[0] * v1[0] + v2[1] * v1[1] + v2[2] * v1[2];
    const den = d00 * d11 - d01 * d01 || 1; let wb = (d11 * d20 - d01 * d21) / den, wc = (d00 * d21 - d01 * d20) / den, wa = 1 - wb - wc;
    wa = Math.max(0, wa); wb = Math.max(0, wb); wc = Math.max(0, wc); const sum = wa + wb + wc || 1; wa /= sum; wb /= sum; wc /= sum;
    const px = wa * ax + wb * X[3 * b] + wc * X[3 * c] - x, py = wa * ay + wb * X[3 * b + 1] + wc * X[3 * c + 1] - y, pz = wa * az + wb * X[3 * b + 2] + wc * X[3 * c + 2] - z;
    return { d2: px * px + py * py + pz * pz, nodes: [a, b, c], w: [wa, wb, wc] };
  };
  /** the nodes with their weights at the point: [{ n, w }] (three) */
  const near = (x, y, z) => {
    const i0 = Math.floor(x / cell), j0 = Math.floor(y / cell), k0 = Math.floor(z / cell);
    for (let r = 1; r <= 3; r++) {
      const cand = [];
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) { const l = grid.get(key(i0 + a, j0 + b, k0 + c)); if (l) for (const n of l) cand.push({ n, d2: (X[3 * n] - x) ** 2 + (X[3 * n + 1] - y) ** 2 + (X[3 * n + 2] - z) ** 2 }); }
      if (cand.length >= 3 || r === 3) {
        cand.sort((p, q) => p.d2 - q.d2); let best = null; const seen = new Set();
        for (const c of cand.slice(0, 4)) for (const e of nf.get(c.n) || []) { if (seen.has(e)) continue; seen.add(e); const t = tri(e, x, y, z); if (!best || t.d2 < best.d2) best = t; }
        return best ? best.nodes.map((n, i) => ({ n, w: best.w[i] })) : [];
      }
    }
    return [];
  };
  return { near, at: (x, y, z, arr, stride = 1, k = 0) => { let v = 0; for (const { n, w } of near(x, y, z)) v += w * arr[stride * n + k]; return v; } };
}

/** Node-averaged GLOBAL tensors of the membrane forces and the moments: Float64Array(6 N each): xx, yy, zz, xy, yz, zx. */
function globalTensors(mesh, geo, sys, N, M) {
  const nn = mesh.N, NG = new Float64Array(6 * nn), MG = new Float64Array(6 * nn), den = new Float64Array(nn);
  const put = (A, n, e1, e2, xx, yy, xy, w) => {
    const c = [e1[0] * e1[0] * xx + e2[0] * e2[0] * yy + 2 * e1[0] * e2[0] * xy, e1[1] * e1[1] * xx + e2[1] * e2[1] * yy + 2 * e1[1] * e2[1] * xy, e1[2] * e1[2] * xx + e2[2] * e2[2] * yy + 2 * e1[2] * e2[2] * xy,
      e1[0] * e1[1] * xx + e2[0] * e2[1] * yy + (e1[0] * e2[1] + e2[0] * e1[1]) * xy, e1[1] * e1[2] * xx + e2[1] * e2[2] * yy + (e1[1] * e2[2] + e2[1] * e1[2]) * xy, e1[2] * e1[0] * xx + e2[2] * e2[0] * yy + (e1[2] * e2[0] + e2[2] * e1[0]) * xy];
    for (let k = 0; k < 6; k++) A[6 * n + k] += w * c[k];
  };
  for (let e = 0; e < mesh.M; e++) {
    const fr = sys.facets[e].fr, w = geo.area[e];
    for (let k = 0; k < 3; k++) { const n = mesh.T[3 * e + k]; put(NG, n, fr.e1, fr.e2, N[3 * e], N[3 * e + 1], N[3 * e + 2], w); put(MG, n, fr.e1, fr.e2, M[3 * e], M[3 * e + 1], M[3 * e + 2], w); den[n] += w; }
  }
  for (let n = 0; n < nn; n++) if (den[n] > 0) for (let k = 0; k < 6; k++) { NG[6 * n + k] /= den[n]; MG[6 * n + k] /= den[n]; }
  return { NG, MG };
}
const quad = (T, a, b) => T[0] * a[0] * b[0] + T[1] * a[1] * b[1] + T[2] * a[2] * b[2] + T[3] * (a[0] * b[1] + a[1] * b[0]) + T[4] * (a[1] * b[2] + a[2] * b[1]) + T[5] * (a[2] * b[0] + a[0] * b[2]);

/**
 * For one opening (0.12.1): the stress at a stated distance from each corner, the stress resultants through each side, and the raw peak at each corner (labelled: it depends on the mesh).
 *  - corners: where the outline turns (a flat head's two corners, a sill's two when there is a sill, an arched head's two springings): the stress is read at the point `dist` x t from the corner
 *    on the surface, away from the opening's middle (the node-averaged principal stresses sTen / sComp interpolated on the facet under that point);
 *  - sides (first jamb, second jamb, head, sill): along a line `dist` x t outside the edge, the force through it per side, Fn (the normal force summed along the line, kN, + tension), Ft (the shear along the
 *    edge, kN) and the bending moment Mn (kN m): the integral over the side of the resultants N_nn, N_nt and M_nn read on that line. These are integrals of fields that do not blow up away from the edge,
 *    so they converge when the mesh is refined; the raw peak at a square corner does not (it grows without limit).
 */
function openingDetail(mesh, geo, sys, sampler, tens, SM, F, loop, kp, dist) {
  const X = mesh.X, edges = loop.all || loop.edges;   // every boundary edge of the opening (an opening that crosses the stem-to-dome ring is two chains)
  if (!kp || edges.length < 3) return null;
  const unit = mesh.units[0], f = frameOf(unit, kp), pr = profile(kp), hw = pr.hw, KN = 1e-3;
  const nodeOf = (n) => [X[3 * n], X[3 * n + 1], X[3 * n + 2]];
  const loopNodes = []; for (const be of edges) { if (!loopNodes.includes(be.a)) loopNodes.push(be.a); if (!loopNodes.includes(be.b)) loopNodes.push(be.b); }
  const co = (p) => { const q = tl(f, p[0], p[1]); return { t: q.t, z: p[2] }; };
  let cx = 0, cy = 0, cz = 0; for (const n of loopNodes) { cx += X[3 * n]; cy += X[3 * n + 1]; cz += X[3 * n + 2]; } cx /= loopNodes.length; cy /= loopNodes.length; cz /= loopNodes.length;
  const form = (n) => { const a = [mesh.XF[3 * n] - X[3 * n], mesh.XF[3 * n + 1] - X[3 * n + 1], mesh.XF[3 * n + 2] - X[3 * n + 2]], l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const wanted = [];
  const zMid = (pr.sill + pr.head) / 2;
  if (pr.arched) wanted.push({ key: 'spring1', t: -hw, z: pr.zs }, { key: 'spring2', t: hw, z: pr.zs });
  else wanted.push({ key: 'head1', t: -hw, z: pr.head }, { key: 'head2', t: hw, z: pr.head });
  if (kp.sill > 0) wanted.push({ key: 'sill1', t: -hw, z: pr.sill }, { key: 'sill2', t: hw, z: pr.sill });
  const nodeFacets = (n) => { const out = []; for (let e = 0; e < mesh.M; e++) if (mesh.T[3 * e] === n || mesh.T[3 * e + 1] === n || mesh.T[3 * e + 2] === n) out.push(e); return out; };
  const corners = wanted.map((w) => {
    let best = loopNodes[0], bd = Infinity;
    for (const n of loopNodes) { const c = co(nodeOf(n)), dd = (c.t - w.t) ** 2 + (c.z - w.z) ** 2; if (dd < bd) { bd = dd; best = n; } }
    const P = nodeOf(best), t = mesh.thN[best], D = dist * t, nrm = form(best);
    // away from the opening's middle, in the surface
    const lat = [f.nx, f.ny, 0], dt = w.t, dz = w.z - zMid;
    let v = [lat[0] * dt, lat[1] * dt, dz]; const dn = v[0] * nrm[0] + v[1] * nrm[1] + v[2] * nrm[2]; v = [v[0] - dn * nrm[0], v[1] - dn * nrm[1], v[2] - dn * nrm[2]]; const vl = Math.hypot(...v) || 1; v = [v[0] / vl, v[1] / vl, v[2] / vl];
    const S = [P[0] + D * v[0], P[1] + D * v[1], P[2] + D * v[2]];
    // the raw peak at the corner: the largest value over the facets that touch the node (depends on the mesh)
    let pk = -Infinity, pc = Infinity; for (const e of nodeFacets(best)) { pk = Math.max(pk, F.sTen[e]); pc = Math.min(pc, F.sComp[e]); }
    const sT = sampler.at(S[0], S[1], S[2], SM.sTen), sC = sampler.at(S[0], S[1], S[2], SM.sComp);
    return { key: w.key, x: P[0], y: P[1], z: P[2], distMm: D, tension: sT, compression: sC, stress: Math.abs(sT) >= Math.abs(sC) ? sT : sC, peakTension: pk, peakCompression: pc };
  });
  // the sides
  const sideOf = (m) => {
    const c = co(m), a = Math.abs(c.t);
    if (!kp.sill > 0 && c.z < 1e-3 && false) return 'foot';
    if (pr.arched) { if (c.z > pr.zs + 1e-6 && Math.abs(c.t) < hw - 1e-6) return 'head'; return c.t < 0 ? 'jamb1' : 'jamb2'; }
    const dHead = Math.abs(c.z - pr.head), dJ = Math.abs(a - hw), dSill = kp.sill > 0 ? Math.abs(c.z - pr.sill) : Infinity;
    if (dHead <= dJ && dHead <= dSill) return 'head'; if (dSill <= dJ && dSill <= dHead) return 'sill';
    return c.t < 0 ? 'jamb1' : 'jamb2';
  };
  const sides = new Map();
  for (const be of edges) {
    const a = nodeOf(be.a), b = nodeOf(be.b), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (!(L > 0)) continue;
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    if (kp.sill <= 0 && mid[2] < 1e-3) continue;   // the door's foot on the base row: not an edge of the opening
    const side = sideOf(mid), tau = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L], ns = [geo.nrm[3 * be.e], geo.nrm[3 * be.e + 1], geo.nrm[3 * be.e + 2]];
    let nu = [ns[1] * tau[2] - ns[2] * tau[1], ns[2] * tau[0] - ns[0] * tau[2], ns[0] * tau[1] - ns[1] * tau[0]]; const nl = Math.hypot(...nu) || 1; nu = [nu[0] / nl, nu[1] / nl, nu[2] / nl];
    if (nu[0] * (mid[0] - cx) + nu[1] * (mid[1] - cy) + nu[2] * (mid[2] - cz) < 0) nu = [-nu[0], -nu[1], -nu[2]];
    const t = mesh.th[be.e], dl = dist * t, P = [mid[0] + dl * nu[0], mid[1] + dl * nu[1], mid[2] + dl * nu[2]];
    const Nt = [0, 0, 0, 0, 0, 0], Mt = [0, 0, 0, 0, 0, 0];
    for (const { n, w } of sampler.near(P[0], P[1], P[2])) for (let k = 0; k < 6; k++) { Nt[k] += w * tens.NG[6 * n + k]; Mt[k] += w * tens.MG[6 * n + k]; }
    const r = sides.get(side) || sides.set(side, { side, length: 0, Fn: 0, Ft: 0, Mn: 0 }).get(side);
    r.length += L; r.Fn += L * quad(Nt, nu, nu) * KN; r.Ft += L * quad(Nt, tau, nu) * KN; r.Mn += L * quad(Mt, nu, nu) * 1e-6;
  }
  return { distMm: dist, corners, resultants: ['jamb1', 'jamb2', 'head', 'sill'].map((k) => sides.get(k)).filter(Boolean) };
}

/** The ring beam footing's forces (kN, kN m) of one combination, per chain of beams (the outer and the inner footing of a ring; one loop for other shapes). beamF = Float64Array(8 per beam). */
function ringBeamResults(mesh, sup, beamF) {
  const beams = sup.beams; if (!beams || !beams.length) return null;
  const par = new Map(), find = (a) => { while ((par.get(a) ?? a) !== a) a = par.get(a); return a; };
  for (const b of beams) { for (const n of [b.a, b.b]) if (!par.has(n)) par.set(n, n); const ra = find(b.a), rb = find(b.b); if (ra !== rb) par.set(ra, rb); }
  const groups = new Map();
  beams.forEach((b, k) => { const r = find(b.a); (groups.get(r) || groups.set(r, []).get(r)).push(k); });
  const out = [];
  for (const ks of groups.values()) {
    let sum = 0, nmin = Infinity, nmax = -Infinity, mz = 0, my = 0, tq = 0, rad = 0, len = 0;
    for (const k of ks) {
      const o = 8 * k, b = beams[k], N = beamF[o], L = b.bk.L; sum += N * L; len += L; nmin = Math.min(nmin, N); nmax = Math.max(nmax, N);
      mz = Math.max(mz, Math.abs(beamF[o + 5]), Math.abs(beamF[o + 7])); my = Math.max(my, Math.abs(beamF[o + 4]), Math.abs(beamF[o + 6])); tq = Math.max(tq, Math.abs(beamF[o + 3]));
      rad += Math.hypot(mesh.X[3 * b.a], mesh.X[3 * b.a + 1]);
    }
    out.push({ beams: ks.length, radius: rad / ks.length, length: len, tension: (sum / len) * 1e-3, min: nmin * 1e-3, max: nmax * 1e-3, mPlan: mz * 1e-6, mVertical: my * 1e-6, torsion: tq * 1e-6 });
  }
  return out.sort((p, q) => q.radius - p.radius);
}

/**
 * Combine the unit solutions. → { cases: [{ id, label, terms, summary, base, statics, tables, openings, fields }], notes }.
 */
export function combine({ mesh, d, geo, units, sys, opt, sup, E }) {
  const combos = combinations(d, opt), nf = mesh.M, nn = mesh.N, cases = [], notes = [];
  const nodeFacets = new Array(nn).fill(null);
  for (let e = 0; e < nf; e++) for (let k = 0; k < 3; k++) { const n = mesh.T[3 * e + k]; (nodeFacets[n] || (nodeFacets[n] = [])).push(e); }
  const secs = sectionsOf(mesh, d), loops = openingLoops(mesh);
  let sampler = null, tens = null; const cornerDist = Number(opt.cornerDist) > 0 ? Number(opt.cornerDist) : CORNER_DIST_START;
  for (let c = 0; c < combos.length; c++) {
    const cb = combos[c];
    const N = sumArr(units, cb.terms, 'N', 3 * nf), Mo = sumArr(units, cb.terms, 'M', 3 * nf), U = sumArr(units, cb.terms, 'U', 6 * nn);
    const F = facetFields(mesh, geo, sys, N, Mo);
    let Ft = F;
    if (cb.tensionTerms) Ft = facetFields(mesh, geo, sys, sumArr(units, cb.tensionTerms, 'N', 3 * nf), sumArr(units, cb.tensionTerms, 'M', 3 * nf));
    const tenE = extreme(Ft.sTen, mesh, geo, 1), compE = extreme(F.sComp, mesh, geo, -1);
    const faceOf = (FF, e, sign) => (sign > 0 ? (FF.sInMax[e] >= FF.sOutMax[e] ? 'inside' : 'outside') : (FF.sInMin[e] <= FF.sOutMin[e] ? 'inside' : 'outside'));
    const nMax = extreme(F.Nmax, mesh, geo, 1), nMin = extreme(F.Nmin, mesh, geo, -1), mA = extreme(F.Mmax, mesh, geo, 1), mB = extreme(F.Mmin, mesh, geo, -1);
    let dm = 0, dn = -1; for (let n = 0; n < nn; n++) { if (!mesh.used[n]) continue; const v = Math.hypot(U[6 * n], U[6 * n + 1], U[6 * n + 2]); if (v > dm) { dm = v; dn = n; } }
    const load = sumVec(units, cb.terms, 'applied'), react = sumVec(units, cb.terms, 'react');
    const res = { fx: react.fx + load.fx, fy: react.fy + load.fy, fz: react.fz + load.fz, mx: react.mx + load.mx, my: react.my + load.my, mz: react.mz + load.mz };
    let absF = 0; for (const [id, f] of cb.terms) { const u = units[id]; if (u) absF += Math.abs(f) * u.applied.abs; }
    const fl = Math.hypot(load.fx, load.fy, load.fz), ml = Math.hypot(load.mx, load.my, load.mz), rf = Math.hypot(res.fx, res.fy, res.fz), rm = Math.hypot(res.mx, res.my, res.mz);
    // the scale of the residual: the load's own total, or (a load that is its own balance, temperature) a hundredth of the sum of its nodal forces; moments: that times the dome's size
    const size = Math.max(...mesh.units.map((u) => u.a + u.S / 2 + u.H)), sF = Math.max(fl, 1e-2 * absF, 1e-12), sM = Math.max(ml, sF * size * 0.1, 1e-12);
    const statics = { load: scaleK(load), react: scaleK(react), residual: scaleK(res), forceRel: rf / sF, momentRel: rm / sM, loadForce: fl * KN };
    const SM = {}; for (const k of ['Naa', 'Nrr', 'Nar', 'Maa', 'Mrr', 'Mar']) SM[k] = nodeField(mesh, geo, F[k]);
    SM.sTen = nodeField(mesh, geo, Ft.sTen); SM.sComp = nodeField(mesh, geo, F.sComp);
    const tables = secs.map((sec) => ({ id: sec.id, kind: sec.kind, rows: sectionRows(mesh, geo, F, U, sec, nodeFacets, SM) }));
    // the moment along at the base nodes, from the facets' own corner values (the top of the boundary layer: what the axisymmetric solution calls the base moment)
    let bmS = 0, bmN = 0, bmMax = 0; const nodeMsum = sumArr(units, cb.terms, 'nodeM', 9 * nf);
    for (const n of mesh.base) for (const e of nodeFacets[n] || []) { const k = [mesh.T[3 * e], mesh.T[3 * e + 1], mesh.T[3 * e + 2]].indexOf(n), mx = nodeMsum[9 * e + 3 * k], my = nodeMsum[9 * e + 3 * k + 1], mxy = nodeMsum[9 * e + 3 * k + 2], a1 = F.A1[e], a2 = F.A2[e];
      const ma = (mx * a1 * a1 + my * a2 * a2 + 2 * mxy * a1 * a2) * KN; bmS += ma; bmN++; if (Math.abs(ma) > Math.abs(bmMax)) bmMax = ma; }
    const openings = [];
    for (const lp of loops) {
      const o = openingRows(mesh, geo, sys, F, N, Mo, lp); const kp = mesh.kept[lp.k];
      if (o && kp) {
        if (!sampler) sampler = makeSampler(mesh);
        const tn = globalTensors(mesh, geo, sys, N, Mo);
        const det = openingDetail(mesh, geo, sys, sampler, tn, SM, Ft, lp, kp, cornerDist);
        openings.push({ n: kp.n, kind: kp.kind, head: kp.headKind || 'flat', ...o, peakDependsOnMesh: true, corner: det ? { distMm: det.distMm, dist: cornerDist, list: det.corners } : null, resultants: det ? det.resultants : [] });
      }
    }
    const fields = { Naa: SM.Naa, Nrr: SM.Nrr, Maa: SM.Maa, Mrr: SM.Mrr, N1: nodeField(mesh, geo, F.Nmax), N2: nodeField(mesh, geo, F.Nmin), M1: nodeField(mesh, geo, F.Mmax), M2: nodeField(mesh, geo, F.Mmin), sTen: nodeField(mesh, geo, Ft.sTen), sComp: nodeField(mesh, geo, F.sComp), disp: new Float64Array(nn) };
    for (let n = 0; n < nn; n++) fields.disp[n] = Math.hypot(U[6 * n], U[6 * n + 1], U[6 * n + 2]);
    cases.push({
      id: cb.id, label: cb.label, terms: cb.terms, alone: !!cb.alone,
      summary: {
        maxTension: tenE && tenE.value > 0 ? { stress: tenE.value, x: tenE.x, y: tenE.y, z: tenE.z, face: faceOf(Ft, tenE.e, 1), t: tenE.t } : null,
        maxCompression: compE ? { stress: -compE.value, x: compE.x, y: compE.y, z: compE.z, face: faceOf(F, compE.e, -1), t: compE.t } : null,
        maxNTension: nMax && nMax.value > 0 ? { n: nMax.value, x: nMax.x, y: nMax.y, z: nMax.z } : null, maxNCompression: nMin ? { n: -nMin.value, x: nMin.x, y: nMin.y, z: nMin.z } : null,
        maxMoment: Math.abs(mA.value) >= Math.abs(mB.value) ? { m: mA.value * KN, x: mA.x, y: mA.y, z: mA.z } : { m: mB.value * KN, x: mB.x, y: mB.y, z: mB.z },
        maxMovement: { mm: dm, x: dn >= 0 ? mesh.X[3 * dn] : 0, y: dn >= 0 ? mesh.X[3 * dn + 1] : 0, z: dn >= 0 ? mesh.X[3 * dn + 2] : 0 },
      },
      base: { moment: bmN ? bmS / bmN : 0, momentMax: bmMax, shear: Math.hypot(react.fx, react.fy) * KN, vertical: react.fz * KN, overturning: Math.hypot(react.mx, react.my) * 1e-6, fx: react.fx * KN, fy: react.fy * KN, fz: react.fz * KN },
      statics, tables, openings, fields, ringBeam: ringBeamResults(mesh, sup, sumArr(units, cb.terms, 'beamF', 8 * (sup.beams ? sup.beams.length : 0))),
    });
  }
  return { cases, notes, base: d.baseFix, mesh: { N: nn, M: nf, X: mesh.X, T: mesh.T, th: mesh.th, kind: mesh.kind } };
}
const scaleK = (v) => ({ fx: v.fx * KN, fy: v.fy * KN, fz: v.fz * KN, mx: v.mx * 1e-6, my: v.my * 1e-6, mz: v.mz * 1e-6 });

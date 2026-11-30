/* SPDX-License-Identifier: Apache-2.0 */
/**
 * loads.js: the unit load cases of the shell analysis, as nodal force vectors (0.12 DOME.11, lane fe3). Host-free, N and mm.
 * Every case is for a UNIT of its load; analysis.js combines them with the load factors in force (the combinations bending.js and harmonic.js use).
 * Forces go to the nodes in thirds of a facet (a lumped load: exact in total and in moment about any axis through the facet's centre, which is all the
 * statics line of the analysis asks of it). The mid-surface carries every load: weight per area of mid-surface (concrete t x density x g + the finish
 * load), snow per area of PLAN of the FORM (the same total as bending.js: the form is a little wider than the mid-surface), wind per area of mid-surface.
 *
 *   dead        own weight, down                                                   (1 x the design's density, finish load)
 *   floors      floors hung on the shell (floorSupport 'shell'): a line load at each level (weight + floor load), down
 *   snow        1 kPa on the plan of every upward-facing part of the form
 *   snowUneven  1 kPa x cos(angle - direction) on that plan: the part of the snow moved from one side to the other (harmonic.js's pattern)
 *   wind        1 kPa x (outward normal's horizontal component along the direction) as pressure on the mid-surface (membrane.js's pattern p sin(phi) cos(theta),
 *               written for any surface: the outward normal's component along the wind direction; + presses in, - sucks)
 *   seismic     a horizontal body force = the weight (and the floors' weight) in the direction, for a share of 1
 *   windTable   (0.12.1) the wind pressure from a TABLE of pressure coefficient against the angle of the surface normal's horizontal direction from the wind direction (and a second
 *               argument, the height or the meridian angle): see the format below; the simple pattern stays the default
 *   ramps       (0.12.1) a perimeter ramp's weight as a line load along its outer edge path, in the 'floors' case
 *   tempUniform 1 K uniform change      tempGradient 1 K between the faces (inside minus outside)      shrink a unit strain      (initial-strain loads)
 */
import { G } from '../membrane.js';
import { layerLoad, earthLoad } from './layers.js';

const facetGeom = (mesh, e) => {
  const T = mesh.T, X = mesh.X, a = T[3 * e], b = T[3 * e + 1], c = T[3 * e + 2];
  const ux = X[3 * b] - X[3 * a], uy = X[3 * b + 1] - X[3 * a + 1], uz = X[3 * b + 2] - X[3 * a + 2], vx = X[3 * c] - X[3 * a], vy = X[3 * c + 1] - X[3 * a + 1], vz = X[3 * c + 2] - X[3 * a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, A2 = Math.hypot(nx, ny, nz);
  return { a, b, c, A: A2 / 2, n: [nx / A2, ny / A2, nz / A2], cx: (X[3 * a] + X[3 * b] + X[3 * c]) / 3, cy: (X[3 * a + 1] + X[3 * b + 1] + X[3 * c + 1]) / 3, cz: (X[3 * a + 2] + X[3 * b + 2] + X[3 * c + 2]) / 3 };
};
export { facetGeom };


// ---------------------------------------------------------------------------------------------------------------- the wind pressure table
/**
 * WIND TABLE FORMAT (0.12.1). A small JSON the panel can paste or load (help: "A wind pressure table"):
 *   { "format": "cadcraft-wind-table", "version": 1,
 *     "by": "angle" | "angle,height" | "angle,meridian",       // what the table depends on (default "angle")
 *     "angles": [0, 30, ..., 330],                              // degrees from the wind direction round the dome: the angle between the surface normal's HORIZONTAL direction and the
 *                                                               // direction the wind blows from (0 = the windward point), 0 to 360, any order, periodic
 *     "second": [0, 0.5, 1],                                    // only for the two-argument kinds: "height" = the point's height as a share of the dome's top (0 floor, 1 crown);
 *                                                               // "meridian" = the angle of the normal from the vertical, degrees (0 crown, 90 a vertical wall)
 *     "cp": [ ... ],                                            // "angle": one coefficient per angle; two arguments: one row of coefficients (one per angle) per `second` value
 *     "pressure": "normal" | "horizontal",                      // "normal" (the default): the pressure on the surface is wind x cp, pressing in (+) or sucking (-), along the normal.
 *                                                               // "horizontal": the same times the normal's horizontal part (sin phi), the convention of patterns.js and of the simple
 *                                                               // pattern: a table of cos(theta) then IS today's wind case.
 *     "interpolate": "linear" | "harmonic" }                    // between the angles (default linear; "harmonic" = the trigonometric interpolation through equally spaced angles, exact for
 *                                                               // a table that is a sum of cosines and sines)
 * The legacy list [{ angle, cp }] (patterns.js) and its text ("angle, cp" a line) are read too, as "angle" with "pressure": "horizontal" and linear interpolation.
 * The pressure at a point: wind x cp(theta, second) with theta the angle of the OUTWARD normal's horizontal direction from the wind direction; the unit load is for wind = 1 kPa.
 */
export const WIND_TABLE_FORMAT = 'cadcraft-wind-table';
const toNum = (v) => (v === null || v === '' || v === undefined ? NaN : Number(v));
/** → { ok, table: { by, angles (sorted, 0..360), second (sorted | null), cp (rows of numbers per angle), pressure, interpolate, uniform (bool), n }, why? } */
export function cleanWindTable(raw) {
  let src = raw;
  if (typeof src === 'string') {
    const text = src.trim();
    if (text.startsWith('{') || text.startsWith('[')) { try { src = JSON.parse(text); } catch { return { ok: false, why: 'json' }; } }
    else { src = text.split(/\r?\n/).map((ln) => ln.trim().split(/[\s,;]+/).filter((x) => x !== '')).filter((q) => q.length >= 2 && Number.isFinite(Number(q[0])) && Number.isFinite(Number(q[1]))).map((q) => ({ angle: Number(q[0]), cp: Number(q[1]) })); }
  }
  let by = 'angle', angles = [], second = null, rows = [], pressure = 'normal', interpolate = 'linear';
  if (Array.isArray(src)) {
    const pts = src.map((x) => ({ angle: toNum(x && x.angle), cp: toNum(x && x.cp) })).filter((x) => Number.isFinite(x.angle) && Number.isFinite(x.cp));
    if (pts.length < 3) return { ok: false, why: 'few' };
    pts.sort((a, b) => a.angle - b.angle); angles = pts.map((x) => x.angle); rows = [pts.map((x) => x.cp)]; pressure = 'horizontal';
  } else if (src && typeof src === 'object') {
    by = ['angle', 'angle,height', 'angle,meridian'].includes(src.by) ? src.by : 'angle';
    if (src.pressure === 'horizontal') pressure = 'horizontal';
    if (src.interpolate === 'harmonic') interpolate = 'harmonic';
    const an = (Array.isArray(src.angles) ? src.angles : []).map(toNum);
    if (an.length < 3 || an.some((x) => !Number.isFinite(x))) return { ok: false, why: 'angles' };
    let cp = src.cp;
    if (by === 'angle') { if (!Array.isArray(cp) || cp.length !== an.length) return { ok: false, why: 'cp' }; cp = [cp.map(toNum)]; }
    else {
      const sc = (Array.isArray(src.second) ? src.second : []).map(toNum);
      if (sc.length < 2 || sc.some((x) => !Number.isFinite(x)) || !Array.isArray(cp) || cp.length !== sc.length || cp.some((r) => !Array.isArray(r) || r.length !== an.length)) return { ok: false, why: 'cp' };
      const ord = sc.map((v, i) => i).sort((a, b) => sc[a] - sc[b]); second = ord.map((i) => sc[i]); cp = ord.map((i) => cp[i].map(toNum));
    }
    if (cp.some((r) => r.some((x) => !Number.isFinite(x)))) return { ok: false, why: 'cp' };
    const oa = an.map((v, i) => i).sort((a, b) => an[a] - an[b]); angles = oa.map((i) => an[i]); rows = cp.map((r) => oa.map((i) => r[i]));
  } else return { ok: false, why: 'format' };
  angles = angles.map((a) => ((a % 360) + 360) % 360);
  for (let i = 1; i < angles.length; i++) if (angles[i] - angles[i - 1] < 1e-9) return { ok: false, why: 'duplicate' };
  const n = angles.length, h = 360 / n;
  const uniform = angles.every((a, i) => Math.abs(a - angles[0] - i * h) < 1e-6 * 360);
  const table = { by, angles, second, cp: rows, pressure, interpolate: interpolate === 'harmonic' && uniform ? 'harmonic' : 'linear', uniform, n };
  // the harmonic coefficients of every row (a real DFT; the Nyquist term of an even count counts once)
  if (table.interpolate === 'harmonic') table.fourier = rows.map((r) => { const K = Math.floor(n / 2), a = [], b = []; for (let k = 0; k <= K; k++) { let sa = 0, sb = 0; for (let i = 0; i < n; i++) { const t = (2 * Math.PI * k * (angles[i] - angles[0])) / 360 + 0; sa += r[i] * Math.cos(t); sb += r[i] * Math.sin(t); } a.push((k === 0 || (n % 2 === 0 && k === K) ? 1 : 2) * sa / n); b.push((n % 2 === 0 && k === K ? 0 : 2 * sb / n)); } return { a, b }; });
  return { ok: true, table };
}
/** The coefficient at the angle theta (degrees) and second argument s (height share or meridian degrees; ignored for "angle"). */
export function cpAt(table, theta, s = 0) {
  const th = ((theta % 360) + 360) % 360, an = table.angles, n = an.length;
  const row = (r, k) => {
    if (table.interpolate === 'harmonic') { const F = table.fourier[k], t0 = th - an[0]; let v = 0; for (let j = 0; j < F.a.length; j++) { const t = (2 * Math.PI * j * t0) / 360; v += F.a[j] * Math.cos(t) + F.b[j] * Math.sin(t); } return v; }
    let i = 0; while (i < n && an[i] <= th) i++;
    const i0 = (i - 1 + n) % n, i1 = i % n, a0 = i === 0 ? an[n - 1] - 360 : an[i0], a1 = i === n ? an[0] + 360 : an[i1], w = a1 > a0 ? (th - a0) / (a1 - a0) : 0;
    return r[i0] + w * (r[i1] - r[i0]);
  };
  if (!table.second) return row(table.cp[0], 0);
  const sc = table.second, m = sc.length;
  if (s <= sc[0]) return row(table.cp[0], 0); if (s >= sc[m - 1]) return row(table.cp[m - 1], m - 1);
  let j = 1; while (sc[j] < s) j++;
  const w = (s - sc[j - 1]) / (sc[j] - sc[j - 1]), a = row(table.cp[j - 1], j - 1), b = row(table.cp[j], j);
  return a + w * (b - a);
}
/**
 * A pack's usable wind table, read defensively (lane regs2 may add tables to a pack's `patterns['wind.dome.pattern']`: `table` = a wind table (the format above or the legacy list), or `cp` + `angles`).
 * → null (nothing usable) | { table, from: { clause, source }, text }.
 */
export function specWindTable(spec) {
  const p = spec && spec.patterns && spec.patterns['wind.dome.pattern'];
  if (!p || typeof p !== 'object') return null;
  const cand = p.table !== undefined ? p.table : (Array.isArray(p.angles) && Array.isArray(p.cp) ? { format: WIND_TABLE_FORMAT, by: 'angle', angles: p.angles, cp: p.cp, pressure: p.pressure } : null);
  if (!cand) return null;
  const c = cleanWindTable(cand);
  return c.ok ? { table: cand, clean: c.table, from: { clause: p.clause || '', source: p.source || '' }, text: p.value || '' } : null;
}

/** The geometry of every facet once: arrays of area, normal, centroid. */
export function geometry(mesh) {
  const M = mesh.M, area = new Float64Array(M), nrm = new Float64Array(3 * M), cen = new Float64Array(3 * M);
  for (let e = 0; e < M; e++) { const g = facetGeom(mesh, e); area[e] = g.A; nrm.set(g.n, 3 * e); cen[3 * e] = g.cx; cen[3 * e + 1] = g.cy; cen[3 * e + 2] = g.cz; }
  return { area, nrm, cen };
}

const addNodes = (F, g, f) => { for (const n of [g.a, g.b, g.c]) { F[6 * n] += f[0] / 3; F[6 * n + 1] += f[1] / 3; F[6 * n + 2] += f[2] / 3; } };

/** Intersection of the mid-surface with the plane z = L: [{ a, b, ta, tb, len }] segments (the points on the facets' edges: t is the fraction from the first node to the second). */
export function levelSegments(mesh, L) {
  const X = mesh.X, T = mesh.T, out = [];
  for (let e = 0; e < mesh.M; e++) {
    const ids = [T[3 * e], T[3 * e + 1], T[3 * e + 2]], z = ids.map((n) => X[3 * n + 2] - L), pts = [];
    for (let k = 0; k < 3; k++) {
      const i = ids[k], j = ids[(k + 1) % 3], zi = z[k], zj = z[(k + 1) % 3];
      if ((zi < 0 && zj >= 0) || (zi >= 0 && zj < 0)) { const t = zi / (zi - zj); pts.push({ i, j, t, x: X[3 * i] + t * (X[3 * j] - X[3 * i]), y: X[3 * i + 1] + t * (X[3 * j + 1] - X[3 * i + 1]) }); }
    }
    if (pts.length === 2) out.push({ p: pts[0], q: pts[1], len: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), e });
  }
  return out;
}

/**
 * The unit cases. d = the resolved design; opt = { windDir, seismicDir, snowDir (degrees from +x counter-clockwise: the direction whose side faces the wind / the earthquake pushes toward / the snow side),
 * floors: [{ level (mm), weight (kN), load (kN) }], alpha }. → { cases: { id: { F (6 N), e0?, k0? } }, totals: { id: { fx, fy, fz, mx, my, mz } } (N, N mm about the origin), notes }.
 */
export function unitCases(mesh, d, opt = {}, geo = geometry(mesh)) {
  const N = mesh.N, M = mesh.M, g = G * 1e-9, cases = {}, X = mesh.X, XF = mesh.XF, notes = [];
  const dirOf = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const wd = dirOf(opt.windDir || 0), sd = dirOf(opt.seismicDir !== undefined ? opt.seismicDir : opt.windDir || 0), nd = dirOf(opt.snowDir !== undefined ? opt.snowDir : opt.windDir || 0);
  const mk = () => new Float64Array(6 * N);
  const dead = mk(), snow = mk(), snowU = mk(), wind = mk(), seis = mk(), floors = mk(), floorsH = mk();
  const layerW = layerLoad(d, opt.layers);
  const qWind = new Float64Array(M);   // 0.12.1 (DOME.33): the wind's pressure per facet along the outward normal (N/mm2 for 1 kPa), for the load stiffness of a pressure that follows the shell
  const cx0 = mesh.units[0].cx, cy0 = mesh.units[0].cy;
  const wtc = opt.windTable ? cleanWindTable(opt.windTable) : null, wt = wtc && wtc.ok ? wtc.table : null;
  if (opt.windTable && !wt) notes.push({ code: 'fe3.wind.table', vars: { why: wtc ? wtc.why : 'format' } });
  let zLo = Infinity, zHi = -Infinity; for (let n = 0; n < N; n++) { if (!mesh.used[n]) continue; zLo = Math.min(zLo, X[3 * n + 2]); zHi = Math.max(zHi, X[3 * n + 2]); }
  const zSpan = Math.max(1, zHi - zLo), clamp1 = (v) => Math.min(1, Math.max(-1, v));
  for (let e = 0; e < M; e++) {
    const gm = { a: mesh.T[3 * e], b: mesh.T[3 * e + 1], c: mesh.T[3 * e + 2] }, A = geo.area[e], n = [geo.nrm[3 * e], geo.nrm[3 * e + 1], geo.nrm[3 * e + 2]];
    const w = (d.density * g * mesh.th[e] + d.finishLoad * 1e-3 + layerW) * A;   // N (layerW: the foam's and the membrane's weight, 0.12.1)
    addNodes(dead, gm, [0, 0, -w]);
    addNodes(seis, gm, [w * sd[0], w * sd[1], 0]);
    // snow on the plan of the FORM's facet (same nodes), where the form faces up
    const xa = [XF[3 * gm.a], XF[3 * gm.a + 1], XF[3 * gm.a + 2]], xb = [XF[3 * gm.b], XF[3 * gm.b + 1], XF[3 * gm.b + 2]], xc = [XF[3 * gm.c], XF[3 * gm.c + 1], XF[3 * gm.c + 2]];
    const fz = (xb[0] - xa[0]) * (xc[1] - xa[1]) - (xb[1] - xa[1]) * (xc[0] - xa[0]);   // twice the signed plan area of the form facet (+ when it faces up)
    const planA = fz > 0 ? fz / 2 : 0;
    if (planA > 0) {
      const p = 1e-3 * planA;   // 1 kPa
      addNodes(snow, gm, [0, 0, -p]);
      const ang = Math.atan2(geo.cen[3 * e + 1] - cy0, geo.cen[3 * e] - cx0), da = Math.cos(ang - Math.atan2(nd[1], nd[0]));
      addNodes(snowU, gm, [0, 0, -p * da]);
    }
    // wind: pressure 1 kPa x (the normal's horizontal part along the direction), pressing along -n; or the person's table (cp of the normal's azimuth from the wind, and a second argument)
    let pr;
    if (wt) {
      const nh = Math.hypot(n[0], n[1]), th = nh > 1e-9 ? ((Math.atan2(n[1], n[0]) - Math.atan2(wd[1], wd[0])) * 180) / Math.PI : 0;
      const sArg = wt.by === 'angle,height' ? (geo.cen[3 * e + 2] - zLo) / zSpan : wt.by === 'angle,meridian' ? (Math.acos(clamp1(n[2])) * 180) / Math.PI : 0;
      pr = 1e-3 * cpAt(wt, th, sArg) * (wt.pressure === 'horizontal' ? nh : 1);
    } else pr = 1e-3 * (n[0] * wd[0] + n[1] * wd[1]);
    addNodes(wind, gm, [-pr * A * n[0], -pr * A * n[1], -pr * A * n[2]]); qWind[e] = -pr;
  }
  // floors hung on the shell: a line load at each level. A RING (torus): the floor spans between its two walls, so its weight is shared between the outer and the inner edge by the
  // slab's area on each side of its middle radius (the outer edge takes (ro^2 - rm^2) / (ro^2 - ri^2) of it, rm = (ro + ri) / 2), each as an even line load along its own edge.
  const fl = (opt.floors || []).filter((f) => d.floorSupport === 'shell' && f.weight + f.load > 0);
  const lineLoad = (segs, Ntot, tag) => {
    const total = segs.reduce((s2, x) => s2 + x.len, 0);
    if (!(total > 0)) { notes.push({ code: 'fe3.floor.none', vars: { level: tag } }); return; }
    const q = Ntot / total;   // N per mm of line
    for (const sg of segs) for (const pt of [sg.p, sg.q]) {
      const fo = (q * sg.len) / 2;
      floors[6 * pt.i + 2] -= fo * (1 - pt.t); floors[6 * pt.j + 2] -= fo * pt.t;
      floorsH[6 * pt.i] += fo * (1 - pt.t) * sd[0]; floorsH[6 * pt.i + 1] += fo * (1 - pt.t) * sd[1]; floorsH[6 * pt.j] += fo * pt.t * sd[0]; floorsH[6 * pt.j + 1] += fo * pt.t * sd[1];
    }
  };
  for (const f of fl) {
    const segs = levelSegments(mesh, f.level), W = (f.weight + f.load) * 1000;
    if (mesh.ring && f.radius > 0) {
      const rc = mesh.ring.rcirc, outer = segs.filter((x) => Math.hypot((x.p.x + x.q.x) / 2, (x.p.y + x.q.y) / 2) > rc), inner = segs.filter((x) => Math.hypot((x.p.x + x.q.x) / 2, (x.p.y + x.q.y) / 2) <= rc);
      const ro = f.radius, ri = f.loRadius > 0 ? f.loRadius : 0, rm = (ro + ri) / 2, share = ro > ri ? (ro * ro - rm * rm) / (ro * ro - ri * ri) : 0.5;
      lineLoad(outer, W * share, f.level); lineLoad(inner, W * (1 - share), f.level);
    } else lineLoad(segs, W, f.level);
  }
  // a perimeter ramp's weight (ramps.js row: weight kN, path = the outer edge's points [x, y, z] mm): an even line load along the path, each point's share going to the nearest facet's three nodes
  const nearest = (x, y, z) => {
    let best = -1, bd = Infinity;
    for (let e = 0; e < M; e++) { const dd = (geo.cen[3 * e] - x) ** 2 + (geo.cen[3 * e + 1] - y) ** 2 + (geo.cen[3 * e + 2] - z) ** 2; if (dd < bd) { bd = dd; best = e; } }
    const a = mesh.T[3 * best], b = mesh.T[3 * best + 1], c = mesh.T[3 * best + 2], n = [geo.nrm[3 * best], geo.nrm[3 * best + 1], geo.nrm[3 * best + 2]];
    // barycentric weights of the point's projection on the facet plane, clamped
    const A = [X[3 * a], X[3 * a + 1], X[3 * a + 2]], B = [X[3 * b], X[3 * b + 1], X[3 * b + 2]], C = [X[3 * c], X[3 * c + 1], X[3 * c + 2]], dn = (x - A[0]) * n[0] + (y - A[1]) * n[1] + (z - A[2]) * n[2];
    const P = [x - dn * n[0], y - dn * n[1], z - dn * n[2]], v0 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], v2 = [P[0] - A[0], P[1] - A[1], P[2] - A[2]];
    const d00 = v0[0] * v0[0] + v0[1] * v0[1] + v0[2] * v0[2], d01 = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2], d11 = v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2], d20 = v2[0] * v0[0] + v2[1] * v0[1] + v2[2] * v0[2], d21 = v2[0] * v1[0] + v2[1] * v1[1] + v2[2] * v1[2];
    const den = d00 * d11 - d01 * d01 || 1; let wb = (d11 * d20 - d01 * d21) / den, wc = (d00 * d21 - d01 * d20) / den, wa = 1 - wb - wc;
    wa = Math.max(0, wa); wb = Math.max(0, wb); wc = Math.max(0, wc); const sum = wa + wb + wc || 1;
    return { nodes: [a, b, c], w: [wa / sum, wb / sum, wc / sum], dist: Math.sqrt(bd) };
  };
  const rampNotes = [];
  for (const rp of opt.ramps || []) {
    const P = rp.path || [], W = (rp.weight || 0) * 1000;
    if (P.length < 2 || !(W > 0)) continue;
    const len = []; let tot = 0; for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); len.push(l); tot += l; }
    if (!(tot > 0)) continue;
    let far = 0;
    for (let i = 0; i < P.length; i++) {
      const share = ((i > 0 ? len[i - 1] : 0) + (i < len.length ? len[i] : 0)) / 2 / tot, f = W * share, nb = nearest(P[i][0], P[i][1], P[i][2]);
      far = Math.max(far, nb.dist);
      for (let k = 0; k < 3; k++) { const nn = nb.nodes[k]; floors[6 * nn + 2] -= f * nb.w[k]; floorsH[6 * nn] += f * nb.w[k] * sd[0]; floorsH[6 * nn + 1] += f * nb.w[k] * sd[1]; }
    }
    rampNotes.push({ n: rp.n, weight: rp.weight, far });
  }
  if (rampNotes.length) notes.push({ code: 'fe3.ramps', vars: { n: rampNotes.length, kn: rampNotes.reduce((s2, r) => s2 + r.weight, 0) } });
  // 0.12.1 (DOME.33, second pass): the at-rest earth pressure on the buried part of the shell (layers.js): a permanent load, a pressure that follows the shell
  if (opt.ground && opt.ground.ground > 0) { const el = earthLoad(mesh, opt.ground); cases.earth = { F: el.F, q: el.q, buried: el.buried, area: el.area }; if (!el.buried) notes.push({ code: 'fe3.ground.none' }); }
  cases.dead = { F: dead }; cases.floors = { F: floors }; cases.snow = { F: snow }; cases.snowUneven = { F: snowU }; cases.wind = { F: wind, q: qWind }; cases.seismic = { F: seis }; cases.floorsH = { F: floorsH };
  // initial strains (per facet arrays of 3)
  const alpha = opt.alpha > 0 ? opt.alpha : 1e-5;
  const e1 = Array.from({ length: M }, () => [alpha, alpha, 0]), kg = Array.from({ length: M }, (_, e) => [alpha / mesh.th[e], alpha / mesh.th[e], 0]), es = Array.from({ length: M }, () => [1, 1, 0]);
  cases.tempUniform = { e0: e1 }; cases.tempGradient = { k0: kg }; cases.shrink = { e0: es };
  return { cases, notes };
}

/** The totals of a force vector: force sums and the moment about the origin (the nodes' positions), N and N mm. */
export function totals(mesh, F, pos = mesh.X) {
  const t = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0, mz: 0, abs: 0 };   // abs = the sum of the sizes of the nodal forces (a scale for a load that is its own balance, like temperature)
  for (let n = 0; n < mesh.N; n++) {
    const fx = F[6 * n], fy = F[6 * n + 1], fz = F[6 * n + 2], x = pos[3 * n], y = pos[3 * n + 1], z = pos[3 * n + 2];
    t.fx += fx; t.fy += fy; t.fz += fz; t.abs += Math.hypot(fx, fy, fz);
    t.mx += y * fz - z * fy + F[6 * n + 3]; t.my += z * fx - x * fz + F[6 * n + 4]; t.mz += x * fy - y * fx + F[6 * n + 5];
  }
  return t;
}

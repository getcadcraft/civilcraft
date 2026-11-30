/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain.js — campus-scale ray tracing in 3-D over terrain (0.12 EC.8.2): a height grid, buildings as prisms on it, and for each receiver the paths from each
 * transmitter: the direct path (free space, or diffracted over terrain and roofs, or through a building with its wall loss), the ground-reflected path (two-ray,
 * coherent with the direct one), and first-order reflections from the buildings' walls by the image method. Powers add: the direct and ground rays in field
 * (phase from the path length), the wall rays in power.
 *
 * Sources of the formulas (public textbooks and one public ITU text, cited from memory; every closed form is also derived in test-rf2.mjs):
 *   free space: L = 20 log10(4 π d / λ);   two-ray: field sum E = (1/d1) e^{−jkd1} + Γ (1/d2) e^{−jkd2}  (Rappaport, Wireless Communications, 2nd ed., ch. 4);
 *   Fresnel reflection with complex permittivity εc = εr − j 60 σ λ (Balanis, Advanced Engineering Electromagnetics, ch. 5), vertical or horizontal polarization;
 *   knife-edge: ν = h √(2 (d1 + d2) / (λ d1 d2)) with h the height of the edge above the line of sight; the loss J(ν) = −20 log10 |(1 + j)/2 ∫_ν^∞ exp(−jπ t²/2) dt|
 *   (exact, by numerical integration here) and the approximation J(ν) ≈ 6.9 + 20 log10(√((ν − 0.1)² + 1) + ν − 0.1) for ν > −0.78 (ITU-R P.526);
 *   several edges: Deygout's method (the main edge, then the main edge of each of the two sub-paths: three edges at most).
 *   walls: the transmitter mirrored in the wall's vertical plane; the path is valid when the line from the image to the receiver crosses the wall segment between the
 *   ground and the roof and both legs are clear. A reflection loses a stated number of dB (wallReflDb, default 6): a flat value, not a material model.
 * Units: metres, hertz, dBm. Heights are above the local ground unless a name says "abs". Terrain and buildings are what the person gives; nothing is fetched.
 */
const C0 = 299792458;
const rad = (d) => (d * Math.PI) / 180;

// ---------------------------------------------------------------------------------------------------------------- terrain
export class Terrain {
  /** z: Float64Array of nx*ny heights (row j = y0 + j dx, column i = x0 + i dx), metres. */
  constructor({ x0 = 0, y0 = 0, dx = 10, nx, ny, z }) { if (!(nx >= 2 && ny >= 2 && dx > 0) || z.length !== nx * ny) throw new Error('badTerrain'); Object.assign(this, { x0, y0, dx, nx, ny, z }); this.x1 = x0 + (nx - 1) * dx; this.y1 = y0 + (ny - 1) * dx; }
  /** Bilinear height at (x, y); outside the grid the nearest edge value. */
  at(x, y) {
    const fx = Math.min(Math.max((x - this.x0) / this.dx, 0), this.nx - 1), fy = Math.min(Math.max((y - this.y0) / this.dx, 0), this.ny - 1);
    const i = Math.min(Math.floor(fx), this.nx - 2), j = Math.min(Math.floor(fy), this.ny - 2), u = fx - i, v = fy - j, z = this.z, n = this.nx;
    return z[j * n + i] * (1 - u) * (1 - v) + z[j * n + i + 1] * u * (1 - v) + z[(j + 1) * n + i] * (1 - u) * v + z[(j + 1) * n + i + 1] * u * v;
  }
}
export function flatTerrain({ x0 = 0, y0 = 0, x1 = 1000, y1 = 1000, dx = 10, z = 0 }) { const nx = Math.round((x1 - x0) / dx) + 1, ny = Math.round((y1 - y0) / dx) + 1; return new Terrain({ x0, y0, dx, nx, ny, z: new Float64Array(nx * ny).fill(z) }); }
/** A smooth hill: height zmax · exp(−r² / (2 s²)) around (cx, cy). */
export function hillTerrain({ x0 = 0, y0 = 0, x1 = 1000, y1 = 1000, dx = 10, cx, cy, zmax = 30, sigma = 80, base = 0 }) { const t = flatTerrain({ x0, y0, x1, y1, dx, z: base }); for (let j = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) { const x = x0 + i * dx - cx, y = y0 + j * dx - cy; t.z[j * t.nx + i] = base + zmax * Math.exp(-(x * x + y * y) / (2 * sigma * sigma)); } return t; }
/** ESRI ASCII grid (the usual elevation exchange text): ncols nrows xllcorner|xllcenter yllcorner|yllcenter cellsize [NODATA_value], rows from the top (north) down. */
export function parseAsc(text) {
  const lines = String(text).split(/\r?\n/), h = {}; let k = 0;
  for (; k < lines.length; k++) { const m = /^\s*([A-Za-z_]+)\s+(\S+)\s*$/.exec(lines[k]); if (!m) break; h[m[1].toLowerCase()] = Number(m[2]); }
  const nx = h.ncols, ny = h.nrows, dx = h.cellsize; if (!(nx >= 2 && ny >= 2 && dx > 0)) throw new Error('badAsc');
  const x0 = h.xllcorner !== undefined ? h.xllcorner + dx / 2 : h.xllcenter, y0 = h.yllcorner !== undefined ? h.yllcorner + dx / 2 : h.yllcenter, nod = h.nodata_value;
  const vals = lines.slice(k).join(' ').split(/\s+/).filter(Boolean).map(Number); if (vals.length < nx * ny) throw new Error('badAsc');
  const z = new Float64Array(nx * ny); let last = 0, bad = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let v = vals[j * nx + i]; if (v === nod || !Number.isFinite(v)) { v = last; bad++; } last = v; z[(ny - 1 - j) * nx + i] = v; }
  return { terrain: new Terrain({ x0, y0, dx, nx, ny, z }), nodata: bad };
}
export function writeAsc(t) { const out = ['ncols ' + t.nx, 'nrows ' + t.ny, 'xllcorner ' + (t.x0 - t.dx / 2), 'yllcorner ' + (t.y0 - t.dx / 2), 'cellsize ' + t.dx, 'NODATA_value -9999']; for (let j = t.ny - 1; j >= 0; j--) out.push(Array.from(t.z.subarray(j * t.nx, (j + 1) * t.nx), (v) => String(Number(v.toFixed(4)))).join(' ')); return out.join('\n') + '\n'; }

/** Buildings: "x1 y1 x2 y2 … ; height ; lossDb ; name" lines → [{ poly, h, lossDb, name }]. A polygon of 3 or more points (metres), height above ground. */
export function parseBuildings(text, { defaultHeight = 10, defaultLossDb = 15 } = {}) {
  const out = [], problems = [];
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const s = raw.trim(); if (!s || s[0] === '#') return;
    const parts = s.split(';').map((x) => x.trim()), v = parts[0].split(/[\s,]+/).filter(Boolean).map(Number);
    if (v.length < 6 || v.length % 2 || v.some((x) => !Number.isFinite(x))) { problems.push({ line: i + 1, message: 'bad' }); return; }
    const poly = []; for (let k = 0; k < v.length; k += 2) poly.push([v[k], v[k + 1]]);
    const h = parts[1] !== undefined && parts[1] !== '' ? Number(parts[1]) : defaultHeight, loss = parts[2] !== undefined && parts[2] !== '' ? Number(parts[2]) : defaultLossDb;
    if (!(h > 0) || !Number.isFinite(loss)) { problems.push({ line: i + 1, message: 'bad' }); return; }
    out.push({ poly, h, lossDb: loss, name: parts[3] || '' });
  });
  return { buildings: out, problems };
}
function prepare(scene) {
  const t = scene.terrain;
  scene.B = (scene.buildings || []).map((b) => {
    const n = b.poly.length, edges = []; let zb = Infinity, xs = [], ys = [];
    for (let k = 0; k < n; k++) { const a = b.poly[k], c = b.poly[(k + 1) % n]; edges.push({ a, b: c }); zb = Math.min(zb, t.at(a[0], a[1])); xs.push(a[0]); ys.push(a[1]); }
    return { ...b, edges, zb, top: zb + b.h, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  return scene;
}

// ---------------------------------------------------------------------------------------------------------------- diffraction
/** Exact knife-edge loss in dB for the Fresnel parameter ν (Fresnel integrals by Simpson's rule). */
export function fresnelCS(v) { const n = Math.max(200, Math.ceil(Math.abs(v) * 400)), h = v / n; let c = 0, s = 0; for (let k = 0; k <= n; k++) { const w = k === 0 || k === n ? 1 : k % 2 ? 4 : 2, t = k * h, a = (Math.PI * t * t) / 2; c += w * Math.cos(a); s += w * Math.sin(a); } return { C: (c * h) / 3, S: (s * h) / 3 }; }
export function knifeEdgeExactDb(nu) { const f = fresnelCS(nu), Cm = 0.5 + 0 * f.C, Sm = 0.5; void Cm; void Sm; const re = 0.5 - f.C, im = 0.5 - f.S; // ∫_ν^∞ e^{−jπt²/2} dt = (½ − C(ν)) − j(½ − S(ν))
  // F = (1 + j)/2 · ((½ − C) − j (½ − S)) ; |F|² = ((½ − C)² + (½ − S)²) / 2
  return -10 * Math.log10((re * re + im * im) / 2); }
/** ITU-R P.526 approximation of the same, valid for ν > −0.78; zero below. */
export const knifeEdgeApproxDb = (nu) => (nu > -0.78 ? 6.9 + 20 * Math.log10(Math.sqrt((nu - 0.1) ** 2 + 1) + nu - 0.1) : 0);
export const fresnelNu = (h, d1, d2, lam) => h * Math.sqrt((2 * (d1 + d2)) / (lam * d1 * d2));
/**
 * Deygout loss over edges. edges: [{ s (m from the transmitter along the path), top (absolute height of the edge, m) }], ends a = {s: 0, z}, b = {s: d, z}.
 * Returns { lossDb, used: [{ s, nu, lossDb }] }. The main edge is the one with the largest ν; the sub-paths on each side are searched once more.
 */
export function deygout(edges, a, b, lam) {
  const worst = (p, q, list) => { let best = null; for (const e of list) { if (e.s <= p.s + 1e-9 || e.s >= q.s - 1e-9) continue; const zl = p.z + ((q.z - p.z) * (e.s - p.s)) / (q.s - p.s), nu = fresnelNu(e.top - zl, e.s - p.s, q.s - e.s, lam); if (nu > -0.78 && (!best || nu > best.nu)) best = { ...e, nu }; } return best; };
  const main = worst(a, b, edges); if (!main) return { lossDb: 0, used: [] };
  const used = [{ s: main.s, nu: main.nu, lossDb: knifeEdgeApproxDb(main.nu) }], m = { s: main.s, z: main.top };
  for (const [p, q] of [[a, m], [m, b]]) { const e = worst(p, q, edges); if (e) used.push({ s: e.s, nu: e.nu, lossDb: knifeEdgeApproxDb(e.nu) }); }
  return { lossDb: used.reduce((x, u) => x + u.lossDb, 0), used };
}

// ---------------------------------------------------------------------------------------------------------------- geometry
function segSeg(p, q, a, b) { // 2-D intersection of segments p-q and a-b → parameter along p-q, or null
  const rx = q[0] - p[0], ry = q[1] - p[1], sx = b[0] - a[0], sy = b[1] - a[1], den = rx * sy - ry * sx; if (Math.abs(den) < 1e-14) return null;
  const t = ((a[0] - p[0]) * sy - (a[1] - p[1]) * sx) / den, u = ((a[0] - p[0]) * ry - (a[1] - p[1]) * rx) / den;
  return t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}
function inside(poly, x, y) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
const unit = (n) => Math.hypot(...n);

/**
 * One leg from P to Q (absolute 3-D points [x, y, z]): what is in the way. skip = a building to ignore (the wall being reflected from).
 * → { d, edges: [{ s, top }] (candidate knife edges: terrain peaks above the line, roof edges of buildings the line passes over or through), through: [{ b, inLen }] (buildings
 * the line is inside of at some part, below the roof), blocked }.
 */
export function leg(scene, P, Q, skip = null) {
  const t = scene.terrain, dx = Q[0] - P[0], dy = Q[1] - P[1], dz = Q[2] - P[2], d = Math.hypot(dx, dy, dz), d2 = Math.hypot(dx, dy), zAt = (f) => P[2] + dz * f;
  const edges = [], through = []; let blocked = false;
  const n = Math.max(2, Math.ceil(d2 / (t.dx / 2)));
  let prev = null;
  for (let k = 1; k < n; k++) { const f = k / n, h = zAt(f) - t.at(P[0] + dx * f, P[1] + dy * f); if (h < 0) { blocked = true; if (!prev || true) edges.push({ s: f * d, top: t.at(P[0] + dx * f, P[1] + dy * f), kind: 'terrain' }); } prev = h; }
  // terrain edges: keep only the local maxima of the obstruction among consecutive samples
  const ter = edges.filter((e) => e.kind === 'terrain'), keep = []; for (let i = 0; i < ter.length; i++) { const f = ter[i].s / d, ex = ter[i].top - zAt(f); const a = i > 0 ? ter[i - 1].top - zAt(ter[i - 1].s / d) : -Infinity, b = i < ter.length - 1 ? ter[i + 1].top - zAt(ter[i + 1].s / d) : -Infinity; if (ex > a && ex >= b) keep.push(ter[i]); }
  edges.length = 0; edges.push(...keep);
  for (const b of scene.B) {
    if (b === skip) continue;
    const [bx0, by0, bx1, by1] = b.bbox; if (Math.max(P[0], Q[0]) < bx0 || Math.min(P[0], Q[0]) > bx1 || Math.max(P[1], Q[1]) < by0 || Math.min(P[1], Q[1]) > by1) continue;
    const ts = []; for (const e of b.edges) { const u = segSeg([P[0], P[1]], [Q[0], Q[1]], e.a, e.b); if (u !== null) ts.push(u); }
    const sP = inside(b.poly, P[0], P[1]), sQ = inside(b.poly, Q[0], Q[1]);
    if (sP) ts.push(0); if (sQ) ts.push(1);
    if (!ts.length) continue; ts.sort((a, c) => a - c);
    // intervals of the segment inside the building
    for (let i = 0; i + 1 < ts.length; i += 2) {
      const f0 = ts[i], f1 = ts[i + 1], fm = (f0 + f1) / 2; if (!inside(b.poly, P[0] + dx * fm, P[1] + dy * fm) && !(ts.length === 1)) continue;
      const zs = [zAt(f0), zAt(f1)];
      if (zs[0] < b.top || zs[1] < b.top) { blocked = true; through.push({ b, inLen: (f1 - f0) * d, f0, f1 }); }
      edges.push({ s: ((f0 + f1) / 2) * d, top: b.top, kind: 'roof' }); // one knife edge per building the path crosses, at the middle of the crossing
    }
    if (ts.length % 2 === 1 && ts.length > 1) { /* an odd count means a vertex grazing: treat as a pass */ }
  }
  edges.sort((a, c) => a.s - c.s);
  return { d, edges, through, blocked };
}

// ---------------------------------------------------------------------------------------------------------------- reflection and loss
export function groundGamma({ psi, f, er = 15, sigma = 0.005, pol = 'v' }) {
  const lam = C0 / f, ec = { re: er, im: -60 * sigma * lam }, s = Math.sin(psi), c2 = Math.cos(psi) ** 2;
  // sqrt(εc − cos²ψ) as a complex root
  const zr = ec.re - c2, zi = ec.im, m = Math.hypot(zr, zi), rr = Math.sqrt((m + zr) / 2), ri = (zi < 0 ? -1 : 1) * Math.sqrt((m - zr) / 2);
  const num = pol === 'v' ? { re: ec.re * s - rr, im: ec.im * s - ri } : { re: s - rr, im: -ri }, den = pol === 'v' ? { re: ec.re * s + rr, im: ec.im * s + ri } : { re: s + rr, im: ri };
  const dd = den.re * den.re + den.im * den.im; return { re: (num.re * den.re + num.im * den.im) / dd, im: (num.im * den.re - num.re * den.im) / dd };
}
export const fspl = (d, f) => 20 * Math.log10((4 * Math.PI * Math.max(d, 1e-3) * f) / C0);

/**
 * paths(scene, tx, rx, o) → rays [{ kind: 'direct'|'ground'|'wall', length, lossDb, delay, field?: {re, im}, edges?, name? }] and the combined power.
 * tx = { x, y, h, ptDbm, gtDb }, rx = { x, y, h, grDb }; o = { f, ground: { er, sigma, pol, fixed (a fixed real Γ for tests) } | null, wallReflDb = 6, walls = true, diffraction = true, rayLimit }
 */
export function received(scene, tx, rx, o) {
  if (!scene.B) prepare(scene);
  const t = scene.terrain, lam = C0 / o.f, f = o.f, pt = (tx.ptDbm ?? o.ptDbm ?? 20) + (tx.gtDb ?? 0) + (rx.grDb ?? o.grDb ?? 0);
  const P = [tx.x, tx.y, t.at(tx.x, tx.y) + tx.h], Q = [rx.x, rx.y, t.at(rx.x, rx.y) + rx.h], rays = [];
  const lossOfLeg = (L, d) => { // direct-type loss over one leg
    let extra = 0, via = 'los';
    if (L.blocked) {
      const dif = o.diffraction === false ? Infinity : deygout(L.edges, { s: 0, z: P[2] }, { s: L.d, z: Q[2] }, lam).lossDb;
      let thr = Infinity; if (L.through.length) thr = L.through.reduce((s, x) => s + 2 * x.b.lossDb, 0);
      if (dif <= thr) { extra = dif; via = 'diffracted'; } else { extra = thr; via = 'through'; }
    }
    return { loss: fspl(d, f) + extra, extra, via };
  };
  // direct
  const L0 = leg(scene, P, Q), d0 = L0.d, a0 = lossOfLeg(L0, d0);
  const direct = { kind: 'direct', via: a0.via, length: d0, lossDb: a0.loss, delay: d0 / C0, extraDb: a0.extra };
  // ground reflection (only when the direct path is not through a building; image about a ground plane at the terrain height under the specular point)
  let ground = null;
  if (o.ground !== null && o.ground !== undefined) {
    const hd = Math.hypot(P[0] - Q[0], P[1] - Q[1]);
    if (hd > 1e-6) {
      let zg = t.at((P[0] * Q[2] + Q[0] * P[2]) / (P[2] + Q[2] || 1), (P[1] * Q[2] + Q[1] * P[2]) / (P[2] + Q[2] || 1));
      for (let it = 0; it < 4; it++) { const h1 = Math.max(P[2] - zg, 1e-3), h2 = Math.max(Q[2] - zg, 1e-3), fx = h1 / (h1 + h2), xr = P[0] + (Q[0] - P[0]) * fx, yr = P[1] + (Q[1] - P[1]) * fx; zg = t.at(xr, yr); }
      const h1 = P[2] - zg, h2 = Q[2] - zg;
      if (h1 > 0 && h2 > 0) {
        const fx = h1 / (h1 + h2), R = [P[0] + (Q[0] - P[0]) * fx, P[1] + (Q[1] - P[1]) * fx, zg], d1 = Math.hypot(hd * fx, h1), d2 = Math.hypot(hd * (1 - fx), h2), dlen = d1 + d2;
        const La = leg(scene, P, R), Lb = leg(scene, R, Q);
        if (!La.through.length && !Lb.through.length && !La.blocked && !Lb.blocked) {
          const psi = Math.atan2(h1 + h2, hd), G = o.ground.fixed !== undefined ? { re: o.ground.fixed, im: 0 } : groundGamma({ psi, f, er: o.ground.er, sigma: o.ground.sigma, pol: o.ground.pol || 'v' });
          ground = { kind: 'ground', length: dlen, delay: dlen / C0, gamma: G, lossDb: fspl(dlen, f) - 20 * Math.log10(Math.max(Math.hypot(G.re, G.im), 1e-9)), psiDeg: (psi * 180) / Math.PI, via: 'los' };
        }
      }
    }
  }
  // coherent sum of direct + ground in field (amplitudes relative to the transmitted power, phases from the path lengths)
  const amp = (r) => Math.pow(10, -r.lossDb / 20), phi = (r) => (-2 * Math.PI * r.length) / lam;
  let re = amp(direct) * Math.cos(phi(direct)), im = amp(direct) * Math.sin(phi(direct));
  if (ground) { const a = amp({ lossDb: fspl(ground.length, f) }) , p = phi(ground); const gr = ground.gamma; re += a * (gr.re * Math.cos(p) - gr.im * Math.sin(p)); im += a * (gr.re * Math.sin(p) + gr.im * Math.cos(p)); direct.field = { re, im }; }
  rays.push(direct); if (ground) rays.push(ground);
  const coherentLoss = ground ? -20 * Math.log10(Math.max(Math.hypot(re, im), 1e-30)) : direct.lossDb;
  // wall reflections (first order)
  let pw = Math.pow(10, -coherentLoss / 10);
  if (o.walls !== false) for (const b of scene.B) for (const e of b.edges) {
    const ex = e.b[0] - e.a[0], ey = e.b[1] - e.a[1], el = Math.hypot(ex, ey); if (el < 1e-6) continue;
    const nx = -ey / el, ny = ex / el, sP = (P[0] - e.a[0]) * nx + (P[1] - e.a[1]) * ny, sQ = (Q[0] - e.a[0]) * nx + (Q[1] - e.a[1]) * ny;
    if (sP * sQ <= 0) continue; // the two ends are on different sides of the wall plane: no reflection from this face
    const I = [P[0] - 2 * sP * nx, P[1] - 2 * sP * ny, P[2]], u = segSeg([I[0], I[1]], [Q[0], Q[1]], e.a, e.b); if (u === null) continue;
    const X = [I[0] + (Q[0] - I[0]) * u, I[1] + (Q[1] - I[1]) * u, I[2] + (Q[2] - I[2]) * u], g = t.at(X[0], X[1]); if (X[2] < Math.min(g, b.zb) || X[2] > b.top) continue;
    const La = leg(scene, P, X, b), Lb = leg(scene, X, Q, b); if (La.blocked || Lb.blocked) continue;
    const len = Math.hypot(I[0] - Q[0], I[1] - Q[1], I[2] - Q[2]), lossDb = fspl(len, f) + (o.wallReflDb ?? 6);
    rays.push({ kind: 'wall', length: len, lossDb, delay: len / C0, name: b.name || '', via: 'los' }); pw += Math.pow(10, -lossDb / 10);
  }
  const total = pt + 10 * Math.log10(pw);
  for (const r of rays) r.powerDbm = pt - r.lossDb;
  if (rays[0].field) rays[0].powerDbm = pt - coherentLoss;
  rays.sort((a, c) => c.powerDbm - a.powerDbm);
  const tot = rays.reduce((s, r) => s + Math.pow(10, r.powerDbm / 10), 0), t0 = Math.min(...rays.map((r) => r.delay)); let m1 = 0, m2 = 0; for (const r of rays) { const w = Math.pow(10, r.powerDbm / 10) / tot, tt = r.delay - t0; m1 += w * tt; m2 += w * tt * tt; }
  return { prDbm: total, rays, rmsDelaySpread: Math.sqrt(Math.max(0, m2 - m1 * m1)), direct, ground, coherentLossDb: coherentLoss, strongest: rays[0] };
}

/** Coverage over a rectangle at receiver height hr: the same shape as indoor.coverage (so the same map and drawing back are used). */
export function coverage(scene, txs, o) {
  if (!scene.B) prepare(scene);
  const { x0, y0, x1, y1, step = 20, thresholdDbm = -90, hr = 1.5 } = o, nx = Math.max(1, Math.round((x1 - x0) / step)), ny = Math.max(1, Math.round((y1 - y0) / step));
  if (nx * ny > 10000) throw new Error('tooManyCells');
  const x = Array.from({ length: nx }, (_, i) => x0 + (i + 0.5) * ((x1 - x0) / nx)), y = Array.from({ length: ny }, (_, j) => y0 + (j + 0.5) * ((y1 - y0) / ny)), grid = [], server = [];
  let above = 0, mn = Infinity, mx = -Infinity;
  for (let j = 0; j < ny; j++) { const row = [], srow = []; for (let i = 0; i < nx; i++) { let best = -Infinity, bi = -1; txs.forEach((tx, k) => { const r = received(scene, tx, { x: x[i], y: y[j], h: hr }, o); if (r.prDbm > best) { best = r.prDbm; bi = k; } }); row.push(best); srow.push(bi); if (best >= thresholdDbm) above++; mn = Math.min(mn, best); mx = Math.max(mx, best); } grid.push(row); server.push(srow); }
  return { nx, ny, x, y, grid, server, fractionAbove: above / (nx * ny), minDbm: mn, maxDbm: mx, thresholdDbm };
}
export { prepare as prepareScene };
export const EXAMPLE = {
  terrain: 'hill 60 450 450 25 110',
  buildings: '# footprint x y pairs ; height ; wall loss dB ; name\n150 150 230 150 230 210 150 210 ; 18 ; 15 ; library\n300 280 340 280 340 380 300 380 ; 25 ; 15 ; hall\n120 330 200 330 200 400 120 400 ; 12 ; 15 ; lab',
  tx: '60 60 15 30',
};
void rad; void unit;

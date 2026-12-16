/* SPDX-License-Identifier: Apache-2.0 */
/** Round 8, marine (167 more): original generic scale shapes (no maker, model or brand). */
import { fam } from './r4-kit.mjs';

const I = 25.4, m = Math, TAU = m.PI * 2;
const sg = (v) => (v < 0 ? -1 : 1);

// ------------------------------------------------------------------------------------------ helpers (copied patterns)
/** extrude a convex polygon given as [y, z] points between x0 and x1 */
function prismX(a, poly, x0, x1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[x0, ...poly[0]], [x0, ...poly[i + 1]], [x0, ...poly[i]]], [[x1, ...poly[0]], [x1, ...poly[i]], [x1, ...poly[i + 1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[x0, ...p], [x0, ...q], [x1, ...q]], [[x0, ...p], [x1, ...q], [x1, ...p]]); }
  return a;
}
/** extrude a convex polygon given as [x, z] points between y0 and y1 */
function prismY(a, poly, y0, y1) {
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) { a.t.push([[poly[0][0], y0, poly[0][1]], [poly[i + 1][0], y0, poly[i + 1][1]], [poly[i][0], y0, poly[i][1]]], [[poly[0][0], y1, poly[0][1]], [poly[i][0], y1, poly[i][1]], [poly[i + 1][0], y1, poly[i + 1][1]]]); }
  for (let i = 0; i < n; i++) { const p = poly[i], q = poly[(i + 1) % n]; a.t.push([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]]], [[p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]]); }
  return a;
}
/** a lofted superellipse solid: stations [{y, x, rx, z0, z1}] (rounded body, cabin, tank, bus, pod). n = squareness (2 = ellipse, 4 = boxy) */
function sup(a, st, o = {}) {
  const seg = o.seg ?? 16, e = 2 / (o.n ?? 3);
  const rings = st.map((s) => { const zm = (s.z0 + s.z1) / 2, rz = (s.z1 - s.z0) / 2; return Array.from({ length: seg }, (_, k) => { const t = (k / seg) * TAU, c = m.cos(t), sn = m.sin(t); return [s.x + s.rx * sg(c) * m.abs(c) ** e, s.y, zm + rz * sg(sn) * m.abs(sn) ** e]; }); });
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < seg; k++) { const k2 = (k + 1) % seg; a.t.push([rings[i][k], rings[i + 1][k], rings[i + 1][k2]], [rings[i][k], rings[i + 1][k2], rings[i][k2]]); }
  for (const [ri, s] of [[0, st[0]], [rings.length - 1, st[st.length - 1]]]) { const c = [s.x, s.y, (s.z0 + s.z1) / 2]; for (let k = 0; k < seg; k++) a.t.push([c, rings[ri][k], rings[ri][(k + 1) % seg]]); }
  return a;
}
/** a plan outline polygon from stations (right side forward then left side back) */
function planOf(a, st, layer = 'EQUIP') { const R = st.map((s) => [s.x + s.rx, s.y]), L = st.map((s) => [s.x - s.rx, s.y]).reverse(); return a.poly([...R, ...L], layer); }
/** a wheel with tyre, rim, five spokes, hub cap, on a lateral axle at (x, y): radius r, tyre width w. Plan: the tread. */
function whl(a, x, y, r, w = 200, o = {}) {
  const z = o.z ?? a.Z0 + r, s = x >= a.cx ? 1 : -1, rr = r * (o.rim ?? 0.66), seg = o.seg ?? 18;
  a.tube([[x - w / 2, y, z], [x - w * 0.43, y, z], [x + w * 0.43, y, z], [x + w / 2, y, z]], [r * 0.8, r, r, r * 0.8], seg);
  a.xcyl(x - w * 0.46, x + w * 0.46, y, z, rr, 14);
  const xo = x + s * (w / 2 + 4);
  if (!o.plain) {
    a.xcyl(xo - 4, xo + 4, y, z, rr * 0.97, 14); a.xcyl(xo, xo + s * 10, y, z, rr * 0.28, 8);
    for (let k = 0; k < 5; k++) { const t = (k / 5) * TAU + 0.3; a.tube([[xo + s * 4, y, z], [xo + s * 6, y + m.cos(t) * rr * 0.9, z + m.sin(t) * rr * 0.9]], [rr * 0.1, rr * 0.07], 4); }
  }
  a.rect(x - w / 2, y - r, x + w / 2, y + r, 'EQUIP-DETAIL');
}
function box2(a, x, y, z, w, d, h) { a.box(x - w / 2, y - d / 2, z, x + w / 2, y + d / 2, z + h); }
/** a post-and-rail run from (x0,y0) to (x1,y1) */
function rail(a, x0, y0, x1, y1, z0, z1, t = 14, posts = 3, rails = 1) {
  for (let r = 0; r < rails; r++) { const z = z1 - (rails > 1 ? ((z1 - z0) * 0.45 * r) / (rails - 1) : 0); a.tube([[x0, y0, z], [x1, y1, z]], [t, t], 6); }
  for (let i = 0; i < posts; i++) { const f = posts === 1 ? 0 : i / (posts - 1); a.tube([[x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0], [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z1]], [t * 0.8, t * 0.8], 6); }
  a.line(x0, y0, x1, y1, 'EQUIP-DETAIL');
}
/** an X-braced bay between two vertical lines at (xa,ya) and (xb,yb) from z0 to z1 */
function xbay(a, xa, ya, xb, yb, z0, z1, t = 8) { a.tube([[xa, ya, z0], [xb, yb, z1]], [t, t], 5); a.tube([[xb, yb, z0], [xa, ya, z1]], [t, t], 5); }
/** a closed tube loop (a tyre, a ring, a hoop) around axis 'z' | 'x' | 'y' */
function ring3(a, x, y, z, R, r, n = 14, ax = 'z') {
  const N = m.max(12, n), P = (k) => { const t = (k / N) * TAU; return ax === 'z' ? [x + m.cos(t) * R, y + m.sin(t) * R, z] : ax === 'x' ? [x, y + m.cos(t) * R, z + m.sin(t) * R] : [x + m.cos(t) * R, y, z + m.sin(t) * R]; };
  for (let k = 0; k < N; k++) a.tube([P(k), P(k + 1)], [r, r], 6);
}
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
/**
 * A hull skin lofted over stations from y0 (bow, front) to y1 (stern). o.fn(f) -> { x, hb (half beam at the deck edge), zd (deck z), zk (keel z), p (section power: 1 = V, 2 = round, 4 = flat bottom) }.
 * o.open = wall thickness for an open boat (inner skin and a gunwale), else a deck cap closes the top. Returns the station rows.
 */
function hull(a, o) {
  const n = o.n ?? 16, np = o.np ?? 11, th = o.open ?? 0, S = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, s = o.fn(f), y = o.y0 + (o.y1 - o.y0) * f, row = [], row2 = [];
    for (let k = 0; k < np; k++) { const t = -1 + (2 * k) / (np - 1), pw = s.p ?? 2; row.push([s.x + s.hb * t, y, s.zk + (s.zd - s.zk) * m.abs(t) ** pw]); if (th) { const hb2 = m.max(s.hb - th, 1), zk2 = s.zk + th; row2.push([s.x + hb2 * t, y, zk2 + m.max(s.zd - zk2, 1) * m.abs(t) ** pw]); } }
    S.push({ row, row2, s, y });
  }
  const quad = (p, q, r, t) => a.t.push([p, q, r], [p, r, t]);
  for (let i = 0; i < n; i++) for (let k = 0; k < np - 1; k++) {
    quad(S[i].row[k], S[i + 1].row[k], S[i + 1].row[k + 1], S[i].row[k + 1]);
    if (th) quad(S[i].row2[k], S[i + 1].row2[k], S[i + 1].row2[k + 1], S[i].row2[k + 1]);
  }
  for (let i = 0; i < n; i++) {
    if (th) { for (const k of [0, np - 1]) quad(S[i].row[k], S[i + 1].row[k], S[i + 1].row2[k], S[i].row2[k]); }
    else quad(S[i].row[0], S[i].row[np - 1], S[i + 1].row[np - 1], S[i + 1].row[0]);
  }
  if (th && o.cap) for (let i = 0; i < n; i++) if ((i + 1) / n <= o.cap) quad(S[i].row[0], S[i].row[np - 1], S[i + 1].row[np - 1], S[i + 1].row[0]);
  for (const i of [0, n]) { const r = S[i].row; if (S[i].s.hb < 8) continue; const c = [S[i].s.x, S[i].y, (S[i].s.zd + S[i].s.zk) / 2]; for (let k = 0; k < np - 1; k++) a.t.push([c, r[k], r[k + 1]]); }
  a.poly([...S.map((r) => [r.row[np - 1][0], r.y]), ...S.map((r) => [r.row[0][0], r.y]).reverse()]);
  return S;
}
/** the gunwale / sheer line points of a hull, side -1 or +1, raised by dz */
function sheer(S, side, dz = 0) { return S.map((r) => { const p = r.row[side > 0 ? r.row.length - 1 : 0]; return [p[0], p[1], p[2] + dz]; }); }
function sheerTube(a, S, dz = 12, r = 12) { for (const s of [-1, 1]) { const p = sheer(S, s, dz); a.tube(p, p.map(() => r), 6); } }
/** an outboard motor on a transom at (x, y), top of the mounting bracket at z */
function outboard(a, x, y, z, big = 1, leg = 700 * big) {
  sup(a, [{ y: y + 20, x, rx: 150 * big, z0: z, z1: z + 420 * big }, { y: y + 200 * big, x, rx: 190 * big, z0: z - 30, z1: z + 470 * big }, { y: y + 400 * big, x, rx: 150 * big, z0: z, z1: z + 400 * big }], { seg: 14, n: 2.6 });
  a.box(x - 60, y - 20, z - 60, x + 60, y + 70, z + 340 * big); a.tube([[x, y + 160 * big, z], [x, y + 160 * big, z - leg]], [95 * big, 80 * big], 10);
  a.ell(x, y + 160 * big, z - leg - 70 * big, 110 * big, 260 * big, 90 * big, 12, 7); a.box(x - 220 * big, y + 20, z - leg * 0.96, x + 220 * big, y + 440 * big, z - leg * 0.96 + 40);
  a.ell(x, y + 440 * big, z - leg - 70 * big, 40 * big, 70 * big, 40 * big, 8, 5);
  for (let k = 0; k < 3; k++) { const t = (k / 3) * TAU; a.tube([[x, y + 480 * big, z - leg - 70 * big], [x + m.cos(t) * 200 * big, y + 510 * big, z - leg - 70 * big + m.sin(t) * 200 * big]], [24, 12], 4); }
  a.box(x - 200 * big, y + 40, z + 450 * big - 60, x + 200 * big, y + 120, z + 450 * big - 20);
  a.rect(x - 190 * big, y, x + 190 * big, y + 400 * big, 'EQUIP-DETAIL'); a.circ(x, y + 160 * big, 95 * big, 'EQUIP-DETAIL');
}
/** a bench seat across the boat between two stations (x0..x1, y centre, z top) */
function bench(a, x0, x1, y, z, d = 280, t = 30, lh = 360) { a.box(x0, y - d / 2, z - t, x1, y + d / 2, z); a.box(x0 + 20, y - d / 2 + 30, z - lh, x0 + 60, y + d / 2 - 30, z - t); a.box(x1 - 60, y - d / 2 + 30, z - lh, x1 - 20, y + d / 2 - 30, z - t); a.rect(x0, y - d / 2, x1, y + d / 2, 'EQUIP-DETAIL'); }
/** an ellipse tube loop in the horizontal plane at height z */
function ellLoop(a, x, y, z, rx, ry, r = 12, n = 20) { const pts = []; for (let k = 0; k <= n; k++) { const t = (k / n) * TAU; pts.push([x + m.cos(t) * rx, y + m.sin(t) * ry, z]); } a.tube(pts, pts.map(() => r), 6); a.ellp(x, y, rx, ry, 'EQUIP-DETAIL'); }
/** a band of raised window panes on both sides of a house: x edge half-width hx, between y0..y1 and z0..z1, n panes with a gap */
function paneBand(a, cx, hx, y0, y1, z0, z1, n, gap = 24, th = 16) {
  for (const s of [-1, 1]) { const xa = cx + s * (hx - 4), xb = cx + s * (hx + th); a.box(xa, y0, z1, xb, y1, z1 + 26); a.box(xa, y0, z0 - 26, xb, y1, z0); for (let i = 0; i < n; i++) { const f0 = y0 + ((y1 - y0) * i) / n, f1 = y0 + ((y1 - y0) * (i + 1)) / n; a.box(xa, f0 + gap, z0 + gap, xb, f1 - gap, z1 - gap); } a.line(cx + s * hx, y0, cx + s * hx, y1, 'EQUIP-DETAIL'); }
}


/** the shared vessel builder: hull + deckhouses + funnel + mast + hatches + bollards + fenders; o.extra(a, c) adds the family's own parts. Returns the context. */
function ship(a, o) {
  const { YF, YB, Z0, Z1, cx, W, D, H } = a, B = W / 2 - 10, hd = H * (o.hd ?? 0.3), bf = o.bf ?? 0.22, sf = o.sf ?? 0.12, st = o.st ?? 0.3;
  const fn = (f) => ({ x: cx, hb: B * (f < bf ? m.sin((f / bf) * m.PI / 2) ** (o.bp ?? 0.75) : 1) * (f > 1 - sf ? 1 - st * ((f - 1 + sf) / sf) : 1), zd: Z0 + hd + hd * (o.sheer ?? 0.15) * (1 - f) ** 2, zk: Z0 + 12 + hd * (o.keel ?? 0.2) * (1 - f) ** 3, p: o.p ?? 2.6 });
  const S = hull(a, { y0: YF + 10, y1: YB - 10, fn, n: o.n ?? 20 });
  const Y = (f) => YF + 10 + (D - 20) * f, hb = (f) => fn(f).hb, zd = (f) => fn(f).zd;
  const c = { S, Y, hb, zd, fn, cx, hd, B };
  if (o.bulwark) for (const s of [-1, 1]) { const p = sheer(S, s, 0); a.tube(p.map(([x, y, z]) => [x, y, z + o.bulwark]), p.map(() => 16), 6); for (let i = 1; i < S.length - 1; i += 2) { const r = S[i].row[s > 0 ? S[i].row.length - 1 : 0]; a.box(r[0] - (s > 0 ? 10 : 0), r[1] - 12, r[2], r[0] + (s > 0 ? 0 : 10), r[1] + 12, r[2] + o.bulwark); } }
  for (const h of o.houses ?? []) {
    const z0 = zd(h.f0) + (h.zo ?? 0) - 10, z1 = z0 + h.h, wd = h.w ?? 0.8, hh = (f) => hb(f) * wd;
    sup(a, [{ y: Y(h.f0), x: cx, rx: hh(h.f0) * 0.9, z0, z1: z1 - h.h * 0.15 }, { y: Y(h.f0) + 40, x: cx, rx: hh(h.f0), z0, z1 }, { y: Y(h.f1) - 40, x: cx, rx: hh(h.f1), z0, z1 }, { y: Y(h.f1), x: cx, rx: hh(h.f1) * 0.92, z0, z1: z1 - h.h * 0.1 }], { seg: 12, n: h.n ?? 5 });
    if (h.panes) paneBand(a, cx, hh((h.f0 + h.f1) / 2), Y(h.f0) + h.pm, Y(h.f1) - h.pm, z0 + h.h * 0.42, z1 - h.h * 0.14, h.panes, 16, 12);
    a.box(cx - hh(h.f0) - 14, Y(h.f0), z1, cx + hh(h.f0) + 14, Y(h.f1), z1 + 20);
    if (h.rail) for (const s of [-1, 1]) { a.tube([[cx + s * (hh((h.f0 + h.f1) / 2) + 6), Y(h.f0) + 20, z1 + 120], [cx + s * (hh((h.f0 + h.f1) / 2) + 6), Y(h.f1) - 20, z1 + 120]], [8, 8], 5); }
    a.rect(cx - hh((h.f0 + h.f1) / 2), Y(h.f0), cx + hh((h.f0 + h.f1) / 2), Y(h.f1), 'EQUIP-DETAIL');
    h.top = z1;
  }
  if (o.funnel) { const f = o.funnel, hz = zd(f.f) + (f.zo ?? 0); a.tube([[cx + (f.dx ?? 0), Y(f.f), hz], [cx + (f.dx ?? 0), Y(f.f) + f.rake, hz + f.h]], [f.r, f.r * 0.8], 14); a.cyl(cx + (f.dx ?? 0), Y(f.f) + f.rake, hz + f.h, hz + f.h + 20, f.r * 0.86, 14); a.ell(cx + (f.dx ?? 0), Y(f.f) + f.rake * 0.5, hz + f.h * 0.7, f.r * 0.15, f.r * 0.25, 60, 6, 4); a.circ(cx + (f.dx ?? 0), Y(f.f), f.r, 'EQUIP-DETAIL'); }
  if (o.mast) { const mt = o.mast; a.tube([[cx, Y(mt.f), mt.z], [cx, Y(mt.f), Z1 - 30]], [mt.r ?? 22, (mt.r ?? 22) * 0.6], 8); a.box(cx - 120, Y(mt.f) - 20, Z1 - 120, cx + 120, Y(mt.f) + 20, Z1 - 80); a.ell(cx, Y(mt.f), Z1 - 30, 28, 28, 30, 8, 5); }
  for (const hc of o.hatches ?? []) for (let k = 0; k < hc.n; k++) { const f0 = hc.f0 + ((hc.f1 - hc.f0) * k) / hc.n, f1 = hc.f0 + ((hc.f1 - hc.f0) * (k + 0.85)) / hc.n, ww = hb(f0) * hc.w; a.box(cx - ww - 10, Y(f0), zd(f0), cx + ww + 10, Y(f1), zd(f0) + 40); a.box(cx - ww, Y(f0) + 14, zd(f0) + 40, cx + ww, Y(f1) - 14, zd(f0) + 70); for (let j = 1; j < 4; j++) a.line(cx - ww + (2 * ww * j) / 4, Y(f0) + 14, cx - ww + (2 * ww * j) / 4, Y(f1) - 14, 'EQUIP-DETAIL'); a.rect(cx - ww, Y(f0), cx + ww, Y(f1), 'EQUIP-DETAIL'); }
  for (const f of o.bollards ?? []) for (const s of [-1, 1]) { const x = cx + s * (hb(f) - 70), y = Y(f), z = zd(f); a.cyl(x, y, z, z + 130, 32, 10); a.cyl(x, y, z + 130, z + 160, 46, 10); a.circ(x, y, 40, 'EQUIP-DETAIL'); }
  for (let k = 0; k < (o.fenders ?? 0); k++) for (const s of [-1, 1]) { const f = 0.25 + (0.5 * k) / m.max((o.fenders ?? 1) - 1, 1), r = S[m.round(f * (S.length - 1))].row[s > 0 ? S[0].row.length - 1 : 0]; a.ycyl(r[1] - 110, r[1] + 110, r[0] + s * 34, r[2] - 90, 36, 8); }
  if (o.extra) o.extra(a, c);
  a.line(cx, YF + 10, cx, YB - 10, 'EQUIP-DETAIL');
  return c;
}

/** a proxy of an Acc that scales small radii (authored in plain millimetre-ish units) by U, for very large objects (offshore, cranes) */
function sc(a, U) {
  const r = (x) => (x < 40 ? x * U : x);
  return new Proxy(a, { get(t, k) {
    const f = t[k];
    if (k === 'tube') return (p, rs, sg2) => t.tube(p, rs.map(r), sg2);
    if (k === 'cyl' || k === 'xcyl' || k === 'ycyl') return (...g) => { g[4] = r(g[4]); return t[k](...g); };
    if (k === 'cone') return (...g) => { g[4] = r(g[4]); g[5] = r(g[5]); return t.cone(...g); };
    if (k === 'ell') return (...g) => { g[3] = r(g[3]); g[4] = r(g[4]); g[5] = r(g[5]); return t.ell(...g); };
    if (k === 'circ') return (x, y, R, l) => t.circ(x, y, r(R), l);
    return typeof f === 'function' ? f.bind(t) : f;
  } });
}

const FAMS = [
  // ===================================================== boats =====================================================
  fam({ cat: 'marine/boats', title: 'Generic canal narrowboat',
    desc: (v) => `Canal narrowboat, ${v.ft} ft by 6 ft 10 in: a long steel hull with a bluff bow and a ${v.stern === 'trad' ? 'traditional engine-hole stern with tiller' : 'cruiser stern with an open well deck and tiller'}, a roofed saloon with ${v.ft > 40 ? 'many' : 'a few'} portholes, a covered front well with cratch boards, a chimney, roof vents and rail, rope fenders and a bow ring.`,
    vs: [['day boat, 30 ft', 84, 360, 92, 0, { ft: 30, stern: 'cr', f1: 0.74 }], ['cruiser stern, 40 ft', 84, 480, 96, 0, { ft: 40, stern: 'cr', f1: 0.8 }], ['cruiser stern, 50 ft', 84, 600, 96, 0, { ft: 50, stern: 'cr', f1: 0.84 }], ['traditional stern, 57 ft', 84, 684, 96, 0, { ft: 57, stern: 'trad', f1: 0.88 }], ['semi-traditional stern, 60 ft', 84, 720, 96, 0, { ft: 60, stern: 'trad', f1: 0.86 }], ['cruiser stern, 70 ft', 84, 840, 98, 0, { ft: 70, stern: 'cr', f1: 0.88 }]],
    build: (a, v) => {
      const H = a.H, hs = [{ f0: 0.12, f1: v.f1, h: H * 0.42, w: 0.93, panes: m.round(v.ft / 5.5), pm: 240, n: 6 }];
      ship(a, { hd: 0.32, bf: 0.07, sf: 0.05, st: 0.25, p: 3.6, sheer: 0.06, keel: 0.04, bp: 0.5, n: 22, houses: hs, bollards: [],
        extra: (a, c) => {
          const { Y, hb, zd, cx } = c, top = hs[0].top, wc = hb(0.5) * 0.93;
          a.cyl(cx + wc * 0.2, Y(0.3), top + 20, top + 20 + H * 0.17, 42, 10); a.cyl(cx + wc * 0.2, Y(0.3), top + 20 + H * 0.17, top + 30 + H * 0.17, 56, 10); a.circ(cx + wc * 0.2, Y(0.3), 42, 'EQUIP-DETAIL');
          for (const f of [0.45, 0.62]) { a.cyl(cx - wc * 0.2, Y(f), top + 20, top + 80, 60, 10); a.cone(cx - wc * 0.2, Y(f), top + 80, top + 110, 60, 30, 10); a.circ(cx - wc * 0.2, Y(f), 60, 'EQUIP-DETAIL'); }
          for (const s of [-1, 1]) { a.tube([[cx + s * wc * 0.8, Y(0.14), top + 20], [cx + s * wc * 0.8, Y(0.14), top + 120], [cx + s * wc * 0.8, Y(v.f1 - 0.03), top + 120], [cx + s * wc * 0.8, Y(v.f1 - 0.03), top + 20]], [8, 8, 8, 8], 5); }
          const hz = zd(0.04); for (const s of [-1, 1]) prismX(a, [[Y(0.012), hz], [Y(0.12), hz], [Y(0.12), top - 120], [Y(0.05), hz + H * 0.17]], cx + s * hb(0.08) * 0.86 - 8, cx + s * hb(0.08) * 0.86 + 8);
          a.tube([[cx, Y(0.012), hz + H * 0.16], [cx, Y(0.1), top - 130]], [8, 8], 5);
          a.ell(cx, Y(0.0) + 20, hz + 60, 90, 60, 70, 10, 6); ring3(a, cx, Y(0.0) + 30, hz + 190, 26, 8, 8, 'y');
          const yb = Y(0.97), zb = zd(0.97); a.tube([[cx, yb - 120, zb + 80], [cx, yb + 120, zb + 260], [cx, yb + 130, zb + 260]].map(([x, y, z]) => [x, m.min(y, a.YB - 12), z]), [14, 11, 9], 6);
          a.box(cx - 130, Y(v.f1) + 20, zd(v.f1) - 10, cx + 130, Y(v.f1) + 70, zd(v.f1) + 200);
          for (let k = 0; k < 3; k++) for (const s of [-1, 1]) ring3(a, cx + s * (hb(0.2 + 0.28 * k) + 18), Y(0.2 + 0.28 * k), zd(0.2) - 130, 70, 22, 10, 'x');
        } });
      a.log('Added the steel hull, saloon with portholes and roof rail, chimney, vents, cratch boards, ' + (v.stern === 'trad' ? 'traditional' : 'cruiser') + ' stern with tiller, bow ring and rope fenders (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic houseboat',
    desc: (v) => `Houseboat, ${v.ft} ft: a wide flat-bottomed floating hull with tyre fenders, a ${v.floors === 2 ? 'two-storey saloon with a gabled roof and an upper balcony rail' : 'single-storey saloon with a gabled roof'}, window bands, a front door with a step, a chimney, a wrap-around deck with rail and a short ladder to the water${v.floors === 1 ? ' and a flat roof deck rail at the back' : ''}.`,
    vs: [['one floor, 30 ft', 132, 360, 120, 0, { ft: 30, floors: 1 }], ['one floor, 40 ft', 144, 480, 124, 0, { ft: 40, floors: 1 }], ['one floor, 50 ft', 156, 600, 126, 0, { ft: 50, floors: 1 }], ['two floors, 40 ft', 156, 480, 190, 0, { ft: 40, floors: 2 }], ['two floors, 50 ft', 168, 600, 196, 0, { ft: 50, floors: 2 }], ['two floors, 60 ft', 180, 720, 204, 0, { ft: 60, floors: 2 }]],
    build: (a, v) => {
      const H = a.H, two = v.floors === 2, hs = [{ f0: 0.2, f1: 0.84, h: H * (two ? 0.34 : 0.5), w: 0.66, panes: m.round(v.ft / 8), pm: 180, n: 5 }];
      if (two) hs.push({ f0: 0.26, f1: 0.8, h: H * 0.3, w: 0.66, zo: H * 0.34, panes: m.round(v.ft / 9), pm: 160, n: 5 });
      ship(a, { hd: 0.14, bf: 0.05, sf: 0.03, st: 0.1, p: 9, sheer: 0.04, keel: 0, n: 16, houses: hs, bollards: [0.1, 0.9], fenders: 4,
        extra: (a, c) => {
          const { Y, hb, zd, cx } = c, top = hs[hs.length - 1].top, hw = hb(0.5) * 0.66, d0 = zd(0.1);
          const ridge = H * 0.14; prismY(a, [[cx - hw - 40, top + 20], [cx + hw + 40, top + 20], [cx, top + 20 + ridge]], Y(hs[hs.length - 1].f0) - 40, Y(hs[hs.length - 1].f1) + 40);
          a.cyl(cx + hw * 0.4, Y(0.7), top + 20, top + 20 + ridge * 1.6, 36, 8); a.cyl(cx + hw * 0.4, Y(0.7), top + 20 + ridge * 1.6, top + 30 + ridge * 1.6, 50, 8);
          const dk = zd(0.5) - 6;
          for (const s of [-1, 1]) rail(a, cx + s * (hb(0.5) - 60), Y(0.06), cx + s * (hb(0.5) - 60), Y(0.94), dk, dk + 360, 14, 9, 2);
          rail(a, cx - hb(0.06) + 70, Y(0.06), cx + hb(0.06) - 70, Y(0.06), dk, dk + 360, 14, 4, 2);
          if (two) { for (const s of [-1, 1]) a.tube([[cx + s * hw * 1.05, Y(0.3), zd(0.3) + H * 0.34 - 10 + 330], [cx + s * hw * 1.05, Y(0.76), zd(0.3) + H * 0.34 - 10 + 330]], [10, 10], 5); a.box(cx - hw - 90, Y(0.26) - 30, zd(0.3) + H * 0.34 - 30, cx + hw + 90, Y(0.8) + 30, zd(0.3) + H * 0.34 - 10); }
          else { a.box(cx - hw * 0.5, Y(0.76), top + 20, cx + hw * 0.5, Y(0.82), top + 24); }
          a.box(cx - 90, Y(0.2) - 70, d0 - 4, cx + 90, Y(0.2), d0 + 24); a.box(cx - 140, Y(0.2) - 20, d0, cx + 140, Y(0.2), d0 + 10);
          for (const s of [-1, 1]) { a.tube([[cx + s * (hb(0.9) - 90), Y(0.99), zd(0.9) + 90], [cx + s * (hb(0.9) - 90), Y(0.99), zd(0.9) - 330]], [9, 9], 5); }
          for (let k = 0; k < 4; k++) a.xcyl(cx - (hb(0.9) - 90), cx + (hb(0.9) - 90), Y(0.99), zd(0.9) - 40 - k * 80, 7, 5);
        } });
      a.log('Added the flat floating hull with tyre fenders, ' + (two ? 'two-storey' : 'single-storey') + ' saloon with windows, gabled roof, chimney, door step, wrap-around deck rails and swim ladder (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic roll-on roll-off car ferry',
    desc: (v) => `Double-ended car ferry, ${v.ft} ft: a box hull with a ramp-shaped bow and stern, an open vehicle deck with ${v.lanes} lane${v.lanes > 1 ? 's' : ''} and ${v.cars} scale cars, side houses with window bands joined by a bridge deck with a wheelhouse, ${v.cable ? 'two cable guide frames with sheaves, ' : 'a mast and funnels, '}bollards and a rubbing strake along each side.`,
    vs: [['river cable ferry, 40 ft', 168, 480, 150, 0, { ft: 40, lanes: 1, cars: 2, cable: true }], ['river cable ferry, 60 ft', 216, 720, 170, 0, { ft: 60, lanes: 2, cars: 4, cable: true }], ['short-sea, 100 ft', 288, 1200, 230, 0, { ft: 100, lanes: 2, cars: 8, cable: false }], ['short-sea, 140 ft', 348, 1680, 270, 0, { ft: 140, lanes: 3, cars: 12, cable: false }], ['estuary, 180 ft', 408, 2160, 310, 0, { ft: 180, lanes: 3, cars: 15, cable: false }], ['estuary, 220 ft', 456, 2640, 340, 0, { ft: 220, lanes: 4, cars: 20, cable: false }]],
    build: (a, v) => {
      const { Z0, Z1, YF, YB, W, D, H } = a, hd = H * 0.34;
      const c = ship(a, { hd: 0.34, bf: 0.1, sf: 0.1, st: 0.96, bp: 0.9, p: 8, sheer: 0.05, keel: 0.1, n: 20, bollards: [0.14, 0.86] });
      const { Y, hb, zd, cx } = c, hw = hb(0.5), sx = hw * 0.8, sw = hw * 0.2, hz = zd(0.5) - 10, sh = H * 0.34;
      for (const s of [-1, 1]) {
        sup(a, [{ y: Y(0.3), x: cx + s * sx, rx: sw * 0.9, z0: hz, z1: hz + sh * 0.9 }, { y: Y(0.34), x: cx + s * sx, rx: sw, z0: hz, z1: hz + sh }, { y: Y(0.66), x: cx + s * sx, rx: sw, z0: hz, z1: hz + sh }, { y: Y(0.7), x: cx + s * sx, rx: sw * 0.9, z0: hz, z1: hz + sh * 0.9 }], { seg: 12, n: 5 });
        a.box(cx + s * sx - sw - 6, Y(0.3), hz + sh, cx + s * sx + sw + 6, Y(0.7), hz + sh + 18);
        for (let k = 0; k < 6; k++) { const f0 = 0.34 + 0.32 * k / 6, f1 = 0.34 + 0.32 * (k + 1) / 6; a.box(cx + s * (sx - sw) - (s > 0 ? 6 : 0) - (s > 0 ? 0 : 6), Y(f0) + 18, hz + sh * 0.4, cx + s * (sx - sw) + (s > 0 ? 0 : 0), Y(f1) - 18, hz + sh * 0.8); }
        a.rect(cx + s * sx - sw, Y(0.3), cx + s * sx + sw, Y(0.7), 'EQUIP-DETAIL');
        const p = sheer(c.S, s, 0); a.tube(p.map(([x, y, z]) => [x, y, z + 14]), p.map(() => 20), 6);
      }
      const bz = hz + sh + 18; a.box(cx - hw * 0.96, Y(0.42), bz, cx + hw * 0.96, Y(0.58), bz + sh * 0.1);
      sup(a, [{ y: Y(0.44), x: cx, rx: hw * 0.3, z0: bz + sh * 0.1, z1: bz + sh * 0.62 }, { y: Y(0.46), x: cx, rx: hw * 0.34, z0: bz + sh * 0.1, z1: bz + sh * 0.7 }, { y: Y(0.54), x: cx, rx: hw * 0.34, z0: bz + sh * 0.1, z1: bz + sh * 0.7 }, { y: Y(0.56), x: cx, rx: hw * 0.3, z0: bz + sh * 0.1, z1: bz + sh * 0.62 }], { seg: 12, n: 5 });
      paneBand(a, cx, hw * 0.34, Y(0.46) + 50, Y(0.54) - 50, bz + sh * 0.3, bz + sh * 0.58, 3, 14, 10);
      a.tube([[cx, Y(0.5), bz + sh * 0.7], [cx, Y(0.5), Z1 - 30]], [18, 12], 8); a.box(cx - 100, Y(0.5) - 15, Z1 - 110, cx + 100, Y(0.5) + 15, Z1 - 80);
      if (!v.cable) for (const s of [-1, 1]) { a.cyl(cx + s * sx, Y(0.62), hz + sh + 18, hz + sh + 18 + H * 0.12, sw * 0.28, 10); a.circ(cx + s * sx, Y(0.62), sw * 0.28, 'EQUIP-DETAIL'); }
      // vehicle lanes and cars
      const lw = (hw * 2 * 0.62) / v.lanes, perLane = m.ceil(v.cars / v.lanes), cl = 4300, gap = 400;
      for (let l = 1; l < v.lanes; l++) a.line(cx - hw * 0.62 + lw * l, Y(0.2), cx - hw * 0.62 + lw * l, Y(0.8), 'EQUIP-DETAIL');
      let n = 0; const ys = (D * 0.6) / m.max(perLane, 1);
      for (let l = 0; l < v.lanes; l++) for (let k = 0; k < perLane && n < v.cars; k++, n++) {
        const x = cx - hw * 0.62 + lw * (l + 0.5), y = Y(0.2) + ys * (k + 0.5), L = m.min(cl, ys - gap), z = zd(0.5);
        if (L < 1500) continue; a.box(x - 850, y - L / 2, z, x + 850, y + L / 2, z + 650); a.box(x - 780, y - L * 0.3, z + 650, x + 780, y + L * 0.2, z + 1150);
        for (const sx2 of [-1, 1]) for (const f of [-0.32, 0.32]) a.xcyl(x + sx2 * 850 - (sx2 > 0 ? 0 : 150), x + sx2 * 850 + (sx2 > 0 ? 150 : 0), y + f * L, z + 200, 200, 8);
        a.rect(x - 850, y - L / 2, x + 850, y + L / 2, 'EQUIP-DETAIL');
      }
      for (const f of [0.03, 0.97]) { const yy = Y(f), zz = zd(f); a.tube([[cx - hb(f) * 0.9, yy, zz], [cx - hb(f) * 0.9, yy + (f < 0.5 ? 1 : -1) * 120, zz + 220], [cx + hb(f) * 0.9, yy + (f < 0.5 ? 1 : -1) * 120, zz + 220], [cx + hb(f) * 0.9, yy, zz]], [12, 12, 12, 12], 6); }
      if (v.cable) for (const f of [0.08, 0.92]) { const yy = Y(f), zz = zd(f); for (const s of [-1, 1]) a.tube([[cx + s * 160, yy, zz], [cx + s * 160, yy, zz + H * 0.4]], [14, 14], 6); a.tube([[cx - 160, yy, zz + H * 0.4], [cx + 160, yy, zz + H * 0.4]], [14, 14], 6); a.ycyl(yy - 12, yy + 12, cx, zz + H * 0.4, 70, 12); a.circ(cx, yy, 70, 'EQUIP-DETAIL'); }
      a.log('Added the ramp-ended box hull, open vehicle deck with lane lines and ' + v.cars + ' scale cars, side houses with windows, bridge deck with wheelhouse, ' + (v.cable ? 'cable guide frames with sheaves' : 'mast and stacks') + ', end gates and bollards (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic airboat',
    desc: (v) => `Airboat, ${v.ft} ft: a flat-bottomed pointed hull with a low bow rail, ${v.rows} raised bench row${v.rows > 1 ? 's' : ''} for passengers, an engine on a steel frame behind the seats, a three-blade propeller inside a guard cage of rings and radial bars, and ${v.rudders} tall vertical rudders on a cross bar.`,
    vs: [['12 ft, one row', 66, 144, 110, 0, { ft: 12, rows: 1, rudders: 2 }], ['14 ft, one row', 72, 168, 114, 0, { ft: 14, rows: 1, rudders: 2 }], ['16 ft, two rows', 78, 192, 118, 0, { ft: 16, rows: 2, rudders: 3 }], ['18 ft, two rows', 84, 216, 124, 0, { ft: 18, rows: 2, rudders: 3 }], ['20 ft, three rows', 90, 240, 130, 0, { ft: 20, rows: 3, rudders: 3 }]],
    build: (a, v) => {
      const { YF, YB, Z0, Z1, W, D, H } = a;
      const c = ship(a, { hd: 0.1, bf: 0.34, sf: 0.04, st: 0.08, bp: 0.8, p: 6, sheer: 0.18, keel: 0.02, n: 18, bulwark: 50, bollards: [] });
      const { Y, hb, zd, cx } = c, bw = hb(0.5), pz = zd(0.7) + H * 0.46, py = Y(0.82), R = H * 0.34;
      for (let k = 0; k < v.rows; k++) { const f = 0.3 + (0.3 * k) / v.rows; a.box(cx - bw * 0.7, Y(f), zd(f), cx + bw * 0.7, Y(f) + 70, zd(f) + 320); bench(a, cx - bw * 0.7, cx + bw * 0.7, Y(f) + 150, zd(f) + 400, 300, 70, 400); }
      a.box(cx - bw * 0.8, Y(0.55), zd(0.55), cx + bw * 0.8, Y(0.74), zd(0.55) + 80);
      for (const s of [-1, 1]) { a.tube([[cx + s * bw * 0.5, Y(0.6), zd(0.6)], [cx + s * bw * 0.3, Y(0.74), pz - R * 0.2], [cx, py - 40, pz]], [22, 20, 20], 6); a.tube([[cx + s * bw * 0.55, Y(0.74), zd(0.7)], [cx + s * bw * 0.5, py - 50, pz + R * 0.6]], [18, 18], 6); }
      a.box(cx - 220, Y(0.7), zd(0.7) + 40, cx + 220, Y(0.78), zd(0.7) + H * 0.36); a.ell(cx, Y(0.74), zd(0.7) + H * 0.28, 200, 160, 160, 12, 7);
      for (const f of [-1, 0, 1]) ring3(a, cx, py + f * 90, pz, R * (1 - 0.12 * f * f), 8, 20, 'y'); for (let k = 0; k < 12; k++) { const t = (k / 12) * TAU; a.tube([[cx + m.cos(t) * R, py - 90, pz + m.sin(t) * R], [cx + m.cos(t) * R, py + 90, pz + m.sin(t) * R]], [7, 7], 4); }
      for (let k = 0; k < 8; k++) { const t = (k / 8) * TAU; a.tube([[cx, py - 90, pz], [cx + m.cos(t) * R, py - 90, pz + m.sin(t) * R]], [6, 6], 4); }
      a.ycyl(py - 40, py + 40, cx, pz, 38, 10);
      for (let b = 0; b < 3; b++) { const t = (b / 3) * TAU + 0.5, ux = m.cos(t), uz = m.sin(t), vx = -uz, vz = ux, r0 = 40, r1 = R * 0.9, w0 = 30, w1 = 55; prismY(a, [[cx + ux * r0 - vx * w0, pz + uz * r0 - vz * w0], [cx + ux * r1 - vx * w1, pz + uz * r1 - vz * w1], [cx + ux * r1 + vx * w1, pz + uz * r1 + vz * w1], [cx + ux * r0 + vx * w0, pz + uz * r0 + vz * w0]], py - 10, py + 12); }
      const ry = py + 160; a.xcyl(cx - bw * 0.5, cx + bw * 0.5, ry, pz - R * 0.5, 10, 6);
      for (let k = 0; k < v.rudders; k++) { const x = cx + (v.rudders === 1 ? 0 : (k / (v.rudders - 1) - 0.5) * bw * 0.7); a.box(x - 12, ry - 70, pz - R * 1.1, x + 12, ry + 70, pz + R * 0.95); a.tube([[x, ry - 40, pz - R * 1.1], [x, ry - 40, zd(0.92) + 20]], [8, 8], 5); }
      a.ellp(cx, py, R, 12, 'EQUIP-DETAIL');
      a.log('Added the flat hull with bow rail, ' + v.rows + ' bench row(s), engine on a steel frame, the three-blade propeller in its cage and ' + v.rudders + ' vertical rudders (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic pilot boat',
    desc: (v) => `Pilot boat, ${v.ft} ft: a deep-V planing hull with a foam fender collar, a forward wheelhouse with window bands and a roof rail, a radar mast with light bar, an after deck with bollards${v.out ? ' and twin outboards on the transom' : ' and an exhaust stack'}, and a bow push pad.`,
    vs: [['28 ft, twin outboards', 108, 336, 120, 0, { ft: 28, out: true }], ['36 ft, twin outboards', 120, 432, 138, 0, { ft: 36, out: true }], ['45 ft, inboard', 138, 540, 156, 0, { ft: 45, out: false }], ['55 ft, inboard', 156, 660, 180, 0, { ft: 55, out: false }], ['65 ft, inboard', 174, 780, 204, 0, { ft: 65, out: false }]],
    build: (a, v) => {
      const H = a.H;
      ship(a, { hd: 0.3, bf: 0.3, sf: 0.04, st: 0.1, bp: 0.9, p: 1.5, sheer: 0.22, keel: 0.34, n: 20, bollards: [0.7, 0.9],
        houses: [{ f0: 0.3, f1: 0.62, h: H * 0.3, w: 0.74, panes: m.round(v.ft / 14) + 2, pm: 140, n: 4 }],
        mast: { f: 0.5, z: a.Z0 + H * 0.72, r: 18 },
        extra: (a, c) => {
          const { Y, hb, zd, cx, S } = c;
          for (const s of [-1, 1]) { const p = sheer(S, s, -20).slice(1, -1); a.tube(p.map(([x, y, z]) => [x + s * 36, y, z]), p.map(() => 50), 8); }
          const top = zd(0.5) + H * 0.3 - 10;
          a.box(cx - hb(0.5) * 0.5, Y(0.42), top + 20, cx + hb(0.5) * 0.5, Y(0.5), top + 60); a.tube([[cx - hb(0.5) * 0.5, Y(0.46), top + 60], [cx + hb(0.5) * 0.5, Y(0.46), top + 60]], [12, 12], 5);
          for (const s of [-1, 1]) a.tube([[cx + s * hb(0.5) * 0.7, Y(0.33), top + 20], [cx + s * hb(0.5) * 0.7, Y(0.33), top + 120], [cx + s * hb(0.5) * 0.7, Y(0.6), top + 120], [cx + s * hb(0.5) * 0.7, Y(0.6), top + 20]], [7, 7, 7, 7], 5);
          a.ell(cx, Y(0.5), a.Z1 - 30, 34, 90, 30, 10, 5);
          a.box(cx - 70, Y(0.0) + 10, zd(0.0), cx + 70, Y(0.04), zd(0.0) + 70);
          if (v.out) { const big = v.ft / 36; for (const s of [-1, 1]) outboard(a, cx + s * hb(0.96) * 0.45, a.YB - 520 * big - 30, zd(0.96) + 80, big * 0.9, 560 * big); }
          else { a.cyl(cx, Y(0.7), top - H * 0.1, top + H * 0.08, 70, 10); a.cyl(cx, Y(0.7), top + H * 0.08, top + H * 0.09, 90, 10); a.circ(cx, Y(0.7), 70, 'EQUIP-DETAIL'); }
        } });
      a.log('Added the deep-V hull, foam collar, wheelhouse with window bands and roof rail, radar mast with light bar, after deck with bollards and ' + (v.out ? 'twin outboards' : 'exhaust stack') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic fireboat',
    desc: (v) => `Fireboat, ${v.ft} ft: a stout hull with a rubbing strake and push knee, a wheelhouse with window bands, a funnel, a monitor tower with ${v.mon} water monitors on swivel bases and nozzle barrels, ${v.mon > 2 ? 'a deck monitor each side, ' : ''}a hose reel and bollards on the foredeck and a suction hose manifold along each side.`,
    vs: [['45 ft, 2 monitors', 168, 540, 200, 0, { ft: 45, mon: 2 }], ['65 ft, 2 monitors', 204, 780, 250, 0, { ft: 65, mon: 2 }], ['85 ft, 3 monitors', 240, 1020, 300, 0, { ft: 85, mon: 3 }], ['100 ft, 4 monitors', 276, 1200, 350, 0, { ft: 100, mon: 4 }], ['120 ft, 4 monitors', 312, 1440, 400, 0, { ft: 120, mon: 4 }]],
    build: (a, v) => {
      const H = a.H;
      ship(a, { hd: 0.32, bf: 0.2, sf: 0.1, st: 0.4, p: 2.2, sheer: 0.12, keel: 0.15, n: 20, bulwark: 60, bollards: [0.18, 0.82], fenders: 4,
        houses: [{ f0: 0.36, f1: 0.62, h: H * 0.26, w: 0.62, panes: 4, pm: 110 }],
        funnel: { f: 0.6, r: a.W * 0.07, h: H * 0.2, rake: 20, dx: 0, zo: H * 0.26 },
        extra: (a, c) => {
          const { Y, hb, zd, cx } = c, tz = zd(0.5) + H * 0.26, R = a.W * 0.045;
          const monitor = (x, y, z, h) => { a.cyl(x, y, z, z + h * 0.5, R, 10); a.cyl(x, y, z + h * 0.5, z + h * 0.56, R * 1.5, 10); a.tube([[x, y, z + h * 0.56], [x, y, z + h * 0.8], [x, y - h * 0.7, z + h * 1.0]], [R * 0.6, R * 0.6, R * 0.5], 8); a.cone(x, y - h * 0.7, z + h * 1.0, z + h * 1.0 + 1, R * 0.5, R * 0.5, 8); a.ycyl(y - h * 0.95, y - h * 0.7, x, z + h * 1.0, R * 0.5, 8); a.ycyl(y - h * 1.1, y - h * 0.95, x, z + h * 1.0, R * 0.32, 8); a.circ(x, y, R * 1.5, 'EQUIP-DETAIL'); };
          for (const s of [-1, 1]) for (let k = 0; k < 2; k++) a.tube([[cx + s * hb(0.6) * 0.35, Y(0.64 + k * 0.06), tz], [cx + s * hb(0.6) * 0.28, Y(0.64 + k * 0.06), tz + H * 0.25]], [R * 0.9, R * 0.8], 8);
          a.box(cx - hb(0.6) * 0.45, Y(0.62), tz + H * 0.25, cx + hb(0.6) * 0.45, Y(0.72), tz + H * 0.27);
          const nm = v.mon > 2 ? 2 : v.mon; for (let k = 0; k < (v.mon > 2 ? 2 : 1); k++) for (const s of [-1, 1]) monitor(cx + s * hb(0.6) * (k ? 0.18 : 0.3), Y(0.67), tz + H * 0.27, H * 0.12);
          if (v.mon > 2) for (const s of [-1, 1]) monitor(cx + s * hb(0.3) * 0.5, Y(0.28), zd(0.28) + 20, H * 0.1);
          for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const f = 0.4 + k * 0.1, r = c.S[m.round(f * (c.S.length - 1))].row[s > 0 ? 10 : 0]; a.cyl(r[0] - s * 40, r[1], r[2] - 150, r[2] - 40, 36, 8); a.circ(r[0] - s * 40, r[1], 36, 'EQUIP-DETAIL'); }
          const yh = Y(0.12); a.xcyl(cx - 150, cx + 150, yh, zd(0.12) + 150, 130, 12); a.box(cx - 210, yh - 100, zd(0.12), cx + 210, yh + 100, zd(0.12) + 40); a.circ(cx, yh, 130, 'EQUIP-DETAIL');
          a.tube([[cx, Y(0.45), tz + H * 0.26], [cx, Y(0.45), a.Z1 - 20]], [16, 10], 8); a.box(cx - 110, Y(0.45) - 15, a.Z1 - 90, cx + 110, Y(0.45) + 15, a.Z1 - 60);
        } });
      a.log('Added the hull with strake, wheelhouse, funnel, the monitor tower with ' + v.mon + ' water monitors, hose reel, suction manifolds and bollards (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic coastal product tanker',
    desc: (v) => `Coastal product tanker, ${v.ft} ft: a long hull with a raised bow and bulwark, ${v.tanks} pairs of cargo tank domes along a raised centreline catwalk, a cargo pipe run with a midship manifold and crossover pipes, vent posts, an accommodation block aft with window bands, a funnel and a mast.`,
    vs: [['200 ft', 360, 2400, 560, 0, { ft: 200, tanks: 3 }], ['280 ft', 456, 3360, 700, 0, { ft: 280, tanks: 4 }], ['360 ft', 552, 4320, 820, 0, { ft: 360, tanks: 5 }], ['440 ft', 648, 5280, 940, 0, { ft: 440, tanks: 6 }], ['520 ft', 744, 6240, 1060, 0, { ft: 520, tanks: 7 }]],
    build: (a, v) => {
      const H = a.H;
      ship(a, { hd: 0.34, bf: 0.18, sf: 0.07, st: 0.25, p: 3.4, sheer: 0.22, keel: 0.1, n: 22, bulwark: 90, bollards: [0.06, 0.9],
        houses: [{ f0: 0.82, f1: 0.95, h: H * 0.3, w: 0.84, panes: 3, pm: 110 }, { f0: 0.84, f1: 0.93, h: H * 0.2, w: 0.78, zo: H * 0.3, panes: 3, pm: 60, n: 4 }, { f0: 0.85, f1: 0.91, h: H * 0.12, w: 0.6, zo: H * 0.5, panes: 2, pm: 40, n: 4 }],
        funnel: { f: 0.88, r: a.W * 0.05, h: H * 0.2, rake: 30, zo: H * 0.62 }, mast: { f: 0.9, z: a.Z0 + H * 0.84, r: 22 },
        extra: (a, c) => {
          const { Y, hb, zd, cx } = c, f0 = 0.14, f1 = 0.78, cz = (f) => zd(f) + 10;
          for (let k = 0; k < v.tanks; k++) { const f = f0 + ((f1 - f0) * (k + 0.5)) / v.tanks; for (const s of [-1, 1]) { const x = cx + s * hb(f) * 0.4; a.cyl(x, Y(f), cz(f), cz(f) + 120, hb(f) * 0.14, 12); a.cone(x, Y(f), cz(f) + 120, cz(f) + 160, hb(f) * 0.14, hb(f) * 0.1, 12); a.circ(x, Y(f), hb(f) * 0.14, 'EQUIP-DETAIL'); } }
          const cw = (f) => zd(f) + 220; a.tube([[cx, Y(f0 - 0.02), cw(f0)], [cx, Y(f1 + 0.02), cw(f1)]], [16, 16], 6);
          for (let k = 0; k <= v.tanks; k++) { const f = f0 + ((f1 - f0) * k) / v.tanks; a.tube([[cx, Y(f), zd(f)], [cx, Y(f), cw(f)]], [14, 14], 6); }
          for (const s of [-1, 1]) a.tube([[cx + s * 70, Y(f0 - 0.02), zd(f0) + 100], [cx + s * 70, Y(f1 + 0.02), zd(f1) + 100]], [22, 22], 8);
          const my = Y(0.46); for (const s of [-1, 1]) { a.tube([[cx + s * 70, my, zd(0.46) + 100], [cx + s * hb(0.46) * 0.8, my, zd(0.46) + 100], [cx + s * hb(0.46) * 0.96, my, zd(0.46) + 220]], [22, 22, 22], 8); a.cyl(cx + s * hb(0.46) * 0.96, my, zd(0.46) + 220, zd(0.46) + 250, 44, 10); }
          for (const f of [0.1, 0.34, 0.62, 0.8]) a.tube([[cx - hb(f) * 0.8, Y(f), zd(f)], [cx - hb(f) * 0.8, Y(f), zd(f) + 360]], [12, 12], 6);
          a.tube([[cx + hb(0.1) * 0.5, Y(0.08), zd(0.08)], [cx + hb(0.1) * 0.5, Y(0.08), zd(0.08) + 100]], [20, 20], 6); a.cyl(cx, Y(0.04), zd(0.04), zd(0.04) + 160, 50, 10);
        } });
      a.log('Added the hull with bulwark, ' + v.tanks * 2 + ' cargo tank domes on a centreline catwalk, pipe run with midship manifold and crossovers, vent posts, accommodation block, funnel and mast (plan and 3D).');
    } }),

  fam({ cat: 'marine/boats', title: 'Generic hovercraft',
    desc: (v) => `Hovercraft, ${v.ft} ft: a rounded rubber skirt round the hull with a flat deck, a ${v.kind} with a windscreen, ${v.fans === 1 ? 'one ducted propeller' : 'two ducted propellers'} at the stern, each with a guard grille and blades inside a duct ring, twin rudder vanes behind the duct and a bow handrail.`,
    vs: [['rescue, 12 ft', 72, 144, 62, 0, { ft: 12, kind: 'open seat on a console', fans: 1, cab: 0 }], ['light, 20 ft', 96, 240, 80, 0, { ft: 20, kind: 'canopy over four seats', fans: 1, cab: 1 }], ['utility, 32 ft', 132, 384, 110, 0, { ft: 32, kind: 'raised wheelhouse with side windows', fans: 2, cab: 2 }], ['passenger, 48 ft', 180, 576, 150, 0, { ft: 48, kind: 'long passenger saloon with window bands', fans: 2, cab: 3 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, Y = (f) => YF + D * f, sk = H * 0.28, dz = Z0 + sk;
      sup(a, [{ y: Y(0.03), x: cx, rx: W * 0.18, z0: Z0, z1: dz }, { y: Y(0.18), x: cx, rx: W * 0.46, z0: Z0, z1: dz }, { y: Y(0.5), x: cx, rx: W * 0.5 - 4, z0: Z0, z1: dz }, { y: Y(0.84), x: cx, rx: W * 0.46, z0: Z0, z1: dz }, { y: Y(0.97), x: cx, rx: W * 0.28, z0: Z0, z1: dz }], { seg: 18, n: 2.8 });
      a.ellp(cx, (YF + YB) / 2, W * 0.5 - 4, D * 0.48, 'EQUIP');
      a.box(cx - W * 0.42, Y(0.08), dz, cx + W * 0.42, Y(0.8), dz + 30);
      if (v.cab === 0) { a.box(cx - W * 0.2, Y(0.3), dz + 30, cx + W * 0.2, Y(0.5), dz + H * 0.2); a.tube([[cx - W * 0.2, Y(0.3), dz + H * 0.2], [cx - W * 0.17, Y(0.3), dz + H * 0.4], [cx + W * 0.17, Y(0.3), dz + H * 0.4], [cx + W * 0.2, Y(0.3), dz + H * 0.2]], [10, 10, 10, 10], 6); a.box(cx - W * 0.12, Y(0.54), dz + 30, cx + W * 0.12, Y(0.7), dz + H * 0.14); }
      else { const hh = H * (v.cab === 1 ? 0.22 : v.cab === 2 ? 0.34 : 0.3), y0 = v.cab === 3 ? 0.14 : 0.26, y1 = v.cab === 3 ? 0.78 : 0.7, wx = W * (v.cab === 3 ? 0.4 : 0.3); sup(a, [{ y: Y(y0), x: cx, rx: wx * 0.7, z0: dz + 30, z1: dz + 30 + hh * 0.7 }, { y: Y(y0 + 0.04), x: cx, rx: wx, z0: dz + 30, z1: dz + 30 + hh }, { y: Y(y1 - 0.04), x: cx, rx: wx, z0: dz + 30, z1: dz + 30 + hh }, { y: Y(y1), x: cx, rx: wx * 0.8, z0: dz + 30, z1: dz + 30 + hh * 0.8 }], { seg: 12, n: 4.5 }); if (v.cab > 1) paneBand(a, cx, wx, Y(y0) + 60, Y(y1) - 60, dz + 30 + hh * 0.45, dz + 30 + hh * 0.85, v.cab === 3 ? 6 : 3, 14, 10); a.rect(cx - wx, Y(y0), cx + wx, Y(y1), 'EQUIP-DETAIL'); }
      const fy = Y(0.9), R = H * 0.3, fz = dz + 30 + H * 0.34;
      for (let k = 0; k < v.fans; k++) {
        const x = v.fans === 1 ? cx : cx + (k ? 1 : -1) * W * 0.22;
        for (const dy of [-60, 60]) ring3(a, x, fy + dy, fz, R, 12, 18, 'y'); a.tube([[x, fy - 60, fz + R], [x, fy + 60, fz + R]], [12, 12], 5); a.tube([[x, fy - 60, fz - R], [x, fy + 60, fz - R]], [12, 12], 5); a.tube([[x - R, fy - 60, fz], [x - R, fy + 60, fz]], [12, 12], 5); a.tube([[x + R, fy - 60, fz], [x + R, fy + 60, fz]], [12, 12], 5);
        for (let b = 0; b < 6; b++) { const t = (b / 6) * TAU; a.tube([[x, fy - 60, fz], [x + m.cos(t) * R, fy - 60, fz + m.sin(t) * R]], [5, 5], 4); }
        a.ycyl(fy - 80, fy + 20, x, fz, R * 0.14, 10);
        for (let b = 0; b < 5; b++) { const t = (b / 5) * TAU + 0.3, ux = m.cos(t), uz = m.sin(t), vx = -uz, vz = ux; prismY(a, [[x + ux * R * 0.14 - vx * 20, fz + uz * R * 0.14 - vz * 20], [x + ux * R * 0.92 - vx * 45, fz + uz * R * 0.92 - vz * 45], [x + ux * R * 0.92 + vx * 45, fz + uz * R * 0.92 + vz * 45], [x + ux * R * 0.14 + vx * 20, fz + uz * R * 0.14 + vz * 20]], fy - 12, fy + 10); }
        for (const dx of [-0.45, 0.45]) a.box(x + dx * R - 8, fy + 80, fz - R * 0.9, x + dx * R + 8, fy + 200, fz + R * 0.9);
        a.circ(x, fy, R, 'EQUIP-DETAIL'); a.rect(x - R, fy - 60, x + R, fy + 200, 'EQUIP-DETAIL');
        a.box(x - 40, fy, dz + 30, x + 40, fy + 60, fz - R);
      }
      rail(a, cx - W * 0.3, Y(0.1), cx + W * 0.3, Y(0.1), dz + 30, dz + 30 + H * 0.2, 10, 4, 2);
      a.log('Added the skirt, deck, ' + v.kind + ', ' + v.fans + ' ducted propeller(s) with grille, blades and duct ring, rudder vanes and the bow rail (plan and 3D).');
    } }),

  // ===================================================== deck =====================================================
  fam({ cat: 'marine/deck', title: 'Generic cowl ventilator',
    desc: (v) => `Ship cowl ventilator for a ${v.dia} in duct: a square base flange with ${v.bolts} bolts, a turntable collar, a tall neck, a bend with a closed back dome and a flared bell mouth with a rolled rim that turns to face the wind.`,
    vs: [['6 in duct', 13, 20, 22, 0, { dia: 6, bolts: 4 }], ['8 in duct', 18, 27, 29, 0, { dia: 8, bolts: 6 }], ['12 in duct', 26, 41, 43, 0, { dia: 12, bolts: 8 }], ['16 in duct', 35, 54, 58, 0, { dia: 16, bolts: 8 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, R = W / 4.4, by = YB - D * 0.28, fl = W * 0.42, mz = Z0 + H * 0.68, my = YF + D * 0.06;
      a.box(cx - fl, by - fl, Z0, cx + fl, by + fl, Z0 + H * 0.04);
      for (let k = 0; k < v.bolts; k++) { const t = (k / v.bolts) * TAU + 0.4; a.cyl(cx + m.cos(t) * fl * 0.82, by + m.sin(t) * fl * 0.82, Z0 + H * 0.04, Z0 + H * 0.06, R * 0.09, 6); }
      a.cyl(cx, by, Z0 + H * 0.04, Z0 + H * 0.1, R * 1.25, 14); a.cyl(cx, by, Z0 + H * 0.1, Z0 + H * 0.13, R * 1.4, 14);
      a.tube([[cx, by, Z0 + H * 0.13], [cx, by, Z0 + H * 0.5], [cx, by - D * 0.1, Z0 + H * 0.64], [cx, by - D * 0.28, mz], [cx, my + R * 0.3, mz]], [R, R, R * 1.25, R * 1.6, R * 1.9], 16);
      a.ell(cx, by + R * 0.2, Z0 + H * 0.58, R * 1.35, R * 1.35, R * 1.2, 12, 7);
      ring3(a, cx, my, mz, R * 1.9, R * 0.12, 20, 'y');
      a.rect(cx - fl, by - fl, cx + fl, by + fl); a.circ(cx, by, R, 'EQUIP-DETAIL'); a.ellp(cx, (my + by) / 2, R * 1.9, (by - my) / 2, 'EQUIP-DETAIL');
      a.log('Added the bolted base flange, turntable collar, neck, bend with back dome and the flared bell mouth with rolled rim (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic deck capstan',
    desc: (v) => `${v.kind} capstan with a ${v.dr} in drum: a bolted base plate, a flared pedestal housing, a waisted drum with ${v.whelps} vertical whelps between flanges, a pawl ring at the foot and a head cap${v.motor ? ', a geared motor with a belt cover beside the housing' : ' with four capstan bar sockets and a bar stowed on the plate'}.`,
    vs: [['hand-operated, 8 in drum', 24, 24, 30, 0, { kind: 'Hand-operated', dr: 8, whelps: 6, motor: false }], ['hand-operated, 12 in drum', 32, 32, 40, 0, { kind: 'Hand-operated', dr: 12, whelps: 8, motor: false }], ['electric, 16 in drum', 54, 38, 50, 0, { kind: 'Electric', dr: 16, whelps: 8, motor: true }], ['electric, 24 in drum', 70, 52, 62, 0, { kind: 'Electric', dr: 24, whelps: 8, motor: true }], ['heavy electric, 32 in drum', 88, 66, 76, 0, { kind: 'Heavy electric', dr: 32, whelps: 10, motor: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, Rd = D * 0.24, dx = v.motor ? X0 + W * 0.3 : cx, Rb = Rd * 1.5;
      a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.04);
      for (const [x, y] of [[X0 + 14, YF + 14], [X1 - 14, YF + 14], [X0 + 14, YB - 14], [X1 - 14, YB - 14]]) { a.cyl(x, y, Z0 + H * 0.04, Z0 + H * 0.06, 8, 6); a.circ(x, y, 8, 'EQUIP-DETAIL'); }
      a.tube([[dx, cy, Z0 + H * 0.04], [dx, cy, Z0 + H * 0.12], [dx, cy, Z0 + H * 0.3]], [Rb, Rb * 0.9, Rd * 1.25], 16);
      a.cyl(dx, cy, Z0 + H * 0.12, Z0 + H * 0.16, Rb * 1.04, 16);
      const z1 = Z0 + H * 0.3, z2 = Z0 + H * 0.84;
      a.tube([[dx, cy, z1], [dx, cy, z1 + (z2 - z1) * 0.12], [dx, cy, z1 + (z2 - z1) * 0.5], [dx, cy, z1 + (z2 - z1) * 0.88], [dx, cy, z2]], [Rd * 1.3, Rd * 1.1, Rd * 0.82, Rd * 1.1, Rd * 1.3], 18);
      a.cyl(dx, cy, z1, z1 + 14, Rd * 1.4, 18); a.cyl(dx, cy, z2 - 14, z2, Rd * 1.4, 18);
      for (let k = 0; k < v.whelps; k++) { const t = (k / v.whelps) * TAU; a.tube([[dx + m.cos(t) * Rd * 1.0, cy + m.sin(t) * Rd * 1.0, z1 + (z2 - z1) * 0.12], [dx + m.cos(t) * Rd * 0.88, cy + m.sin(t) * Rd * 0.88, z1 + (z2 - z1) * 0.5], [dx + m.cos(t) * Rd * 1.0, cy + m.sin(t) * Rd * 1.0, z1 + (z2 - z1) * 0.88]], [Rd * 0.07, Rd * 0.07, Rd * 0.07], 4); }
      a.cone(dx, cy, z2, Z1 - H * 0.04, Rd * 1.25, Rd * 0.95, 18); a.cyl(dx, cy, Z1 - H * 0.04, Z1, Rd * 0.5, 12);
      if (v.motor) {
        const mx = X1 - W * 0.22; a.box(mx - W * 0.17, cy - D * 0.3, Z0 + H * 0.04, mx + W * 0.17, cy + D * 0.3, Z0 + H * 0.34); a.xcyl(mx + W * 0.17, X1 - 6, cy, Z0 + H * 0.2, D * 0.22, 14); a.circ(X1 - 6, cy, D * 0.22, 'EQUIP-DETAIL');
        a.box(dx + Rb, cy - D * 0.12, Z0 + H * 0.12, mx - W * 0.17, cy + D * 0.12, Z0 + H * 0.28); a.rect(mx - W * 0.17, cy - D * 0.3, X1 - 6, cy + D * 0.3, 'EQUIP-DETAIL');
      } else {
        for (let k = 0; k < 4; k++) { const t = (k / 4) * TAU; a.tube([[dx + m.cos(t) * Rd * 0.7, cy + m.sin(t) * Rd * 0.7, Z1 - H * 0.07], [dx + m.cos(t) * Rd * 1.5, cy + m.sin(t) * Rd * 1.5, Z1 - H * 0.07]], [8, 8], 5); }
        a.tube([[X1 - 16, YF + 20, Z0 + H * 0.05 + 8], [X1 - 16, YB - 20, Z0 + H * 0.05 + 8]], [8, 8], 5);
      }
      a.rect(X0, YF, X1, YB); a.circ(dx, cy, Rb, 'EQUIP-DETAIL'); a.circ(dx, cy, Rd * 1.3, 'EQUIP-DETAIL'); a.circ(dx, cy, Rd, 'EQUIP-DETAIL');
      a.log('Added the base plate with bolts, pedestal housing, waisted drum with ' + v.whelps + ' whelps and flanges, ' + (v.motor ? 'geared motor with belt cover' : 'capstan bar sockets with a stowed bar') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic lifebuoy station',
    desc: (v) => `Lifebuoy station for a ${v.ring} in ring: ${v.mode === 'pole' ? 'a danbuoy pole with a float and ballast weight at the foot, a flag and light at the top and the ring hung on a line' : v.mode === 'cab' ? 'a rain cabinet with a hinged front frame and the ring inside on a hook' : 'a wall plate with two retaining brackets holding the ring' + (v.mode === 'light' ? ', a self-igniting light and a coiled floating line on a hook' : '')}; the ring has grab-line loops and four bands.`,
    vs: [['24 in ring on wall brackets', 28, 8, 28, 0, { ring: 24, mode: 'wall' }], ['30 in ring on wall brackets', 34, 8, 34, 0, { ring: 30, mode: 'wall' }], ['30 in ring with light and line', 40, 12, 36, 0, { ring: 30, mode: 'light' }], ['24 in ring in rain cabinet', 32, 12, 34, 0, { ring: 24, mode: 'cab' }], ['danbuoy pole with 30 in ring', 40, 20, 96, 0, { ring: 30, mode: 'pole' }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, pole = v.mode === 'pole', R = (v.ring * 25.4) / 2, rz = pole ? Z0 + H * 0.45 : Z0 + H / 2, rx = pole ? X1 - R - 14 : cx, ry = pole ? cy : YB - D * 0.34, t = R * 0.2;
      if (pole) {
        const px = X0 + 40; a.cyl(px, cy, Z0, Z0 + H * 0.1, 80, 12); a.tube([[px, cy, Z0 + H * 0.1], [px, cy, Z1 - 60]], [14, 12], 8); a.ell(px, cy, Z0 + H * 0.1, 100, 100, 200, 12, 7);
        a.box(px - 8, cy - 40, Z1 - 380, px + 360, cy + 40, Z1 - 80); a.cyl(px, cy, Z1 - 60, Z1 - 20, 40, 8); a.ell(px, cy, Z1 - 10, 40, 40, 70, 8, 5);
        a.tube([[px, cy, Z0 + H * 0.78], [rx - R, cy, rz + R * 0.6]], [4, 4], 4); a.box(px - 12, cy - 60, Z0, px + 12, cy + 60, Z0 + 20);
        a.circ(px, cy, 80, 'EQUIP');
      } else {
        a.box(cx - W * 0.46, YB - 16, Z0, cx + W * 0.46, YB, Z1 - 0);
        if (v.mode === 'cab') { a.box(cx - W * 0.46, YF, Z0, cx - W * 0.46 + 20, YB - 16, Z1); a.box(cx + W * 0.46 - 20, YF, Z0, cx + W * 0.46, YB - 16, Z1); a.box(cx - W * 0.46, YF, Z1 - 20, cx + W * 0.46, YB - 16, Z1); a.box(cx - W * 0.46, YF, Z0, cx + W * 0.46, YB - 16, Z0 + 20); a.rect(cx - W * 0.46, YF, cx + W * 0.46, YB, 'EQUIP'); a.frame(cx - W * 0.44, Z0 + 30, cx + W * 0.44, Z1 - 30, YF - 4, YF + 8, 22); }
        else { for (const s of [-1, 1]) { a.box(cx + s * R * 0.62 - 20, ry - t - 10, rz - R * 0.6 - 10, cx + s * R * 0.62 + 20, YB - 16, rz - R * 0.6 + 40); a.box(cx + s * R * 0.62 - 40, ry - t - 10, rz - R * 0.6, cx + s * R * 0.62 + 40, ry + 4, rz - R * 0.6 + 30); } a.rect(cx - W * 0.46, YB - 16, cx + W * 0.46, YB); }
      }
      ring3(a, rx, ry, rz, R - t, t, 22, 'y');
      for (let k = 0; k < 4; k++) { const th = (k / 4) * TAU + 0.78; a.box(rx + m.cos(th) * (R - t) - 30, ry - t - 6, rz + m.sin(th) * (R - t) - 30, rx + m.cos(th) * (R - t) + 30, ry + t + 6, rz + m.sin(th) * (R - t) + 30); }
      ring3(a, rx, ry - t * 1.05, rz, R - t * 0.1, 3.5, 28, 'y');
      if (v.mode === 'light') { a.cyl(cx + R * 0.95, ry - 30, rz - R * 0.2, rz + R * 0.35, 30, 8); a.ell(cx + R * 0.95, ry - 30, rz + R * 0.4, 36, 36, 24, 8, 5); a.ycyl(YB - 60, YB, cx + R * 0.95, rz + R * 0.75, 10, 6); a.ycyl(ry - t - 40, ry - t, cx - R * 0.85, rz - R * 0.5, 40, 12); a.ycyl(ry - t - 80, ry - t - 40, cx - R * 0.85, rz - R * 0.5, 36, 12); }
      if (pole) a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); else a.rect(cx - W * 0.46, YF, cx + W * 0.46, YB);
      a.circ(rx, ry, R, 'EQUIP-DETAIL'); a.log('Added the ' + v.ring + ' in ring with grab-line loops and bands' + (pole ? ', danbuoy pole with float, ballast, flag and light' : v.mode === 'cab' ? ', rain cabinet with hinged frame' : ', wall plate with two brackets') + (v.mode === 'light' ? ', self-igniting light and floating line coil' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic deck hose reel',
    desc: (v) => `Deck wash hose reel for ${v.len} ft of hose: two round side flanges with the hose wound between them, a core with end plates, a hand crank on one flange, a swivel outlet with a nozzle and coupling on a hook, ${v.wall ? 'a wall backing plate with four bolt slots and two stand-off arms.' : 'two upright legs on a bolted base plate.'}`,
    vs: [['50 ft on base plate', 22, 20, 26, 0, { len: 50, wall: false }], ['100 ft on base plate', 28, 24, 32, 0, { len: 100, wall: false }], ['150 ft on base plate', 34, 28, 38, 0, { len: 150, wall: false }], ['100 ft on wall bracket', 28, 20, 32, 0, { len: 100, wall: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, Ro = H * 0.4, az = Z0 + H * 0.54, rw = W * 0.62, ax = cx - W * 0.06, ay = v.wall ? YB - D * 0.5 : cy;
      if (v.wall) { a.box(X0, YB - 14, Z0, X1, YB, Z1); for (const [x, z] of [[X0 + 24, Z0 + 24], [X1 - 24, Z0 + 24], [X0 + 24, Z1 - 24], [X1 - 24, Z1 - 24]]) a.ycyl(YB - 20, YB - 14, x, z, 9, 6); for (const s of [-1, 1]) a.tube([[ax + s * rw / 2, YB - 14, az], [ax + s * rw / 2, ay, az]], [16, 16], 6); a.rect(X0, YB - 14, X1, YB); }
      else { a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.04); for (const s of [-1, 1]) { a.tube([[ax + s * rw / 2, ay, Z0 + H * 0.04], [ax + s * rw / 2, ay, az]], [18, 14], 8); } a.rect(X0, YF, X1, YB); }
      a.xcyl(ax - rw / 2 - 20, ax + rw / 2 + 20, ay, az, Ro * 0.14, 10);
      for (const s of [-1, 1]) a.xcyl(ax + s * rw / 2 - 6, ax + s * rw / 2 + 6, ay, az, Ro, 20);
      a.xcyl(ax - rw / 2, ax + rw / 2, ay, az, Ro * 0.9, 20); a.xcyl(ax - rw / 2, ax + rw / 2, ay, az, Ro * 0.4, 12);
      for (let k = 1; k < 8; k++) a.xcyl(ax - rw / 2 + (rw * k) / 8, ax - rw / 2 + (rw * k) / 8 + 3, ay, az, Ro * 0.92, 20);
      const cxk = ax + rw / 2 + 22; a.tube([[cxk, ay, az], [cxk + 20, ay, az + Ro * 0.55]], [10, 10], 6); a.xcyl(cxk + 18, cxk + 70, ay, az + Ro * 0.55, 12, 8);
      a.tube([[ax - rw / 2 - 4, ay, az + Ro * 0.2], [ax - rw / 2 - 30, ay, az + Ro * 0.5], [X0 + W * 0.1, ay + (v.wall ? -D * 0.2 : D * 0.3), Z0 + H * 0.2]], [14, 14, 14], 6);
      a.cone(X0 + W * 0.1, ay + (v.wall ? -D * 0.2 : D * 0.3), Z0 + H * 0.2 - 90, Z0 + H * 0.2, 6, 20, 8);
      a.circ(ax, ay, 8, 'EQUIP-DETAIL'); a.rect(ax - rw / 2 - 6, ay - Ro, ax + rw / 2 + 6, ay + Ro, 'EQUIP-DETAIL'); a.line(cxk, ay, cxk + 70, ay, 'EQUIP-DETAIL');
      a.log('Added the two flanges with the wound hose, core, crank, swivel outlet with nozzle, ' + (v.wall ? 'wall plate with stand-off arms' : 'legs on a base plate') + ' (plan and 3D).');
    } }),


  fam({ cat: 'marine/deck', title: 'Generic outboard motor',
    desc: (v) => `Outboard motor, ${v.cls} class: a streamlined cowl over the powerhead, a swivel bracket with a clamp for the transom, a long drive shaft housing with an anti-ventilation plate, a gearcase with torpedo and skeg and a three-blade propeller on the aft end${v.tiller ? ', and a tiller arm with a twist grip' : ''}.`,
    vs: ((rows) => rows.map(([lab, big, lf, tiller, cls]) => { const leg = 700 * big * lf; return [lab, m.ceil((440 * big + 30) / I), m.ceil((540 * big + 60) / I), m.ceil((740 * big + leg + 90) / I), 0, { big, lf, tiller, cls }]; }))([['portable, short shaft', 0.5, 0.85, true, 'portable'], ['light, long shaft', 0.7, 1.1, true, 'light'], ['medium, standard shaft', 1.0, 1.0, false, 'medium'], ['large, long shaft', 1.25, 1.25, false, 'large'], ['extra large, ultra-long shaft', 1.5, 1.4, false, 'extra large']]),
    build: (a, v) => {
      const { cx, YF, YB, Z0 } = a, big = v.big, leg = 700 * big * v.lf, y = YF + 30, z = Z0 + leg + 270 * big;
      outboard(a, cx, y, z, big, leg);
      const bx = (k) => k * big, yy = y;
      for (const sx of [-1, 1]) { a.tube([[cx + sx * 150 * big, yy + 40, z + 120 * big], [cx + sx * 150 * big, yy - 70, z + 120 * big]], [10 * big + 2, 10 * big + 2], 8); a.tube([[cx + sx * 150 * big, yy - 70, z + 120 * big], [cx + sx * 150 * big + sx * 60 * big, yy - 70, z + 120 * big]], [8 * big + 2, 8 * big + 2], 6); a.ell(cx + sx * 215 * big, yy - 70, z + 120 * big, 16 * big + 3, 16 * big + 3, 16 * big + 3, 8, 5); }
      a.tube([[cx - 120 * big, yy + 200 * big, z + 460 * big], [cx - 120 * big, yy + 200 * big, z + 540 * big], [cx + 120 * big, yy + 200 * big, z + 540 * big], [cx + 120 * big, yy + 200 * big, z + 460 * big]], [9 * big + 2, 9 * big + 2, 9 * big + 2, 9 * big + 2], 6);
      for (const sx of [-1, 1]) a.box(cx + sx * 190 * big - 20 * big, yy + 150 * big, z + 120 * big, cx + sx * 190 * big + 20 * big, yy + 260 * big, z + 170 * big);
      a.ell(cx, yy + 160 * big, z - leg * 0.9, 40 * big + 4, 60 * big + 4, 25 * big + 3, 8, 5); a.cyl(cx + 150 * big, yy + 170 * big, z + 330 * big, z + 380 * big, 18 * big + 3, 8);
      a.tube([[cx + 150 * big, yy + 170 * big, z + 380 * big], [cx + 250 * big, yy + 60, z + 330 * big], [cx + 230 * big, yy + 20, z + 120 * big]], [8 * big + 2, 8 * big + 2, 8 * big + 2], 6);
      ring3(a, cx, yy + 240 * big, z + 250 * big, 150 * big, 4 * big + 1.5, 16, 'z'); void bx;
      if (v.tiller) { a.tube([[cx, y + 420 * big, z + 120 * big], [cx, YB - 40, z + 40 * big], [cx, YB - 8, z + 180 * big]], [18 * big + 4, 14 * big + 3, 12 * big + 3], 6); a.xcyl(cx - 70 * big, cx + 70 * big, YB - 14, z + 180 * big, 14 * big + 3, 6); }
      a.log('Added the cowl, swivel bracket with clamp, drive shaft housing, gearcase with skeg and the three-blade propeller' + (v.tiller ? ', tiller arm' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic mooring winch',
    desc: (v) => `Mooring winch with ${v.drums} drum${v.drums > 1 ? 's' : ''}: a welded base frame with bolt feet, side frames, ${v.drums} flanged rope drum${v.drums > 1 ? 's' : ''} each with a brake band wheel, a reduction gearbox and an electric motor at one end${v.head ? ', and a warping head on the shaft at the other end' : ''}, plus a control stand with a hand wheel.`,
    vs: [['single drum', 68, 36, 36, 0, { drums: 1, head: false }], ['single drum with warping head', 82, 36, 40, 0, { drums: 1, head: true }], ['double drum', 104, 40, 40, 0, { drums: 2, head: false }], ['double drum with warping head', 126, 44, 44, 0, { drums: 2, head: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, cx, cy, W, D, H } = a, az = Z0 + H * 0.52, Rd = H * 0.26, Rf = H * 0.4, mw = W * (v.drums === 1 ? 0.2 : 0.14), gw = W * (v.drums === 1 ? 0.14 : 0.1), hd = v.head ? W * (v.drums === 1 ? 0.14 : 0.1) : 0, dl = (W - mw - gw - hd - 16) / v.drums;
      for (const y of [YF + D * 0.1, YB - D * 0.1]) a.box(X0, y - 16, Z0, X1, y + 16, Z0 + H * 0.1); a.box(X0, YF + D * 0.1, Z0, X1, YB - D * 0.1, Z0 + H * 0.04);
      for (let k = 0; k < 4; k++) for (const y of [YF + D * 0.1, YB - D * 0.1]) { const x = X0 + 20 + ((W - 40) * k) / 3; a.cyl(x, y, Z0 + H * 0.1, Z0 + H * 0.13, 9, 6); }
      let x = X0 + 8; a.xcyl(X0 + 8, X1 - 8, cy, az, H * 0.04, 10);
      a.xcyl(x, x + mw, cy, az, H * 0.2, 16); a.circ(x + mw / 2, cy, H * 0.2, 'EQUIP-DETAIL'); a.xcyl(x + mw - 4, x + mw + 6, cy, az, H * 0.22, 16); a.box(x + 4, cy - H * 0.12, Z0 + H * 0.1, x + mw - 4, cy + H * 0.12, az - H * 0.12); x += mw;
      a.box(x, cy - D * 0.3, Z0 + H * 0.1, x + gw, cy + D * 0.3, az + H * 0.3); a.rect(x, cy - D * 0.3, x + gw, cy + D * 0.3, 'EQUIP-DETAIL'); x += gw;
      for (let k = 0; k < v.drums; k++) {
        const d0 = x, d1 = x + dl; a.xcyl(d0, d0 + 12, cy, az, Rf, 20); a.xcyl(d1 - 12, d1, cy, az, Rf, 20); a.xcyl(d0 + 12, d1 - 12, cy, az, Rd, 18);
        for (let j = 1; j < 5; j++) a.xcyl(d0 + 12 + ((dl - 24) * j) / 5, d0 + 15 + ((dl - 24) * j) / 5, cy, az, Rd * 1.05, 18);
        a.xcyl(d0 - 6, d0 + 6, cy, az, Rf * 1.1, 20); ring3(a, d0, cy, az, Rf * 1.12, 8, 18, 'x'); a.tube([[d0, cy - Rf * 1.1, az - Rf * 0.1], [d0, cy - Rf * 1.1, az - Rf * 0.9], [d0, cy + Rf * 0.5, az - Rf * 1.1]], [6, 6, 6], 4);
        a.rect(d0, cy - Rf, d1, cy + Rf, 'EQUIP-DETAIL'); x = d1;
      }
      for (let k = 0; k <= v.drums; k++) { const px2 = X0 + mw + gw + dl * k + (k === 0 ? -2 : k === v.drums ? 4 : 0); a.box(px2 - 6, cy - Rf * 1.08, Z0 + H * 0.1, px2 + 6, cy + Rf * 1.08, az + Rf * 0.5); }
      if (v.head) { a.tube([[x, cy, az], [x + hd * 0.2, cy, az], [x + hd * 0.55, cy, az], [x + hd, cy, az]], [Rd * 0.7, Rd * 0.55, Rd * 0.55, Rd * 0.8], 16); a.xcyl(x + hd, x + hd + 8, cy, az, Rd * 0.9, 16); a.circ(x + hd / 2, cy, Rd * 0.8, 'EQUIP-DETAIL'); }
      const px = X0 + W * 0.45; a.cyl(px, YB - D * 0.1, Z0 + H * 0.1, Z0 + H * 0.58, 14, 8); a.ycyl(YB - D * 0.1 - 20, YB - D * 0.1 + 20, px, Z0 + H * 0.62, H * 0.1, 12); a.xcyl(px - 20, px + 20, YB - D * 0.1 + 6, Z0 + H * 0.62, 6, 5);
      a.rect(X0, YF + D * 0.1, X1, YB - D * 0.1); a.log('Added the base frame, motor, gearbox, ' + v.drums + ' flanged drum(s) with brake band wheels' + (v.head ? ', warping head' : '') + ' and the control stand with hand wheel (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic helm seat',
    desc: (v) => `${v.kindText} for a boat helm, ${v.wi} in wide: a bolted pedestal base${v.locker ? ' with a hinged locker door' : ''}, ${v.kind === 'captain' ? 'a swivel post, a contoured cushion with a high back and two folding armrests' : v.kind === 'leaning' ? 'a tubular frame with a padded leaning rest, a foot bar and four rod holders on the back' : v.kind === 'bench' ? 'a long cushion with a backrest, side bolsters and a grab handle' : 'a flip-up bolster cushion with a front bolster lip'}.`,
    vs: [['bolster, 22 in', 22, 24, 30, 0, { kindText: 'Flip-up bolster seat', kind: 'bolster', wi: 22, locker: true }], ['bench, 40 in', 40, 24, 32, 0, { kindText: 'Bench seat', kind: 'bench', wi: 40, locker: true }], ['leaning post, 30 in', 30, 22, 48, 0, { kindText: 'Leaning post', kind: 'leaning', wi: 30, locker: false }], ['captain chair, 24 in', 24, 24, 44, 0, { kindText: 'Captain chair', kind: 'captain', wi: 24, locker: false }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
      if (v.kind === 'captain') {
        a.box(cx - W * 0.4, cy - D * 0.4, Z0, cx + W * 0.4, cy + D * 0.4, Z0 + H * 0.05); a.cyl(cx, cy, Z0 + H * 0.05, Z0 + H * 0.34, W * 0.06, 10); a.cyl(cx, cy, Z0 + H * 0.34, Z0 + H * 0.4, W * 0.16, 12);
        prismX(a, [[cy - D * 0.42, Z0 + H * 0.42], [cy + D * 0.35, Z0 + H * 0.42], [cy + D * 0.35, Z0 + H * 0.5], [cy - D * 0.42, Z0 + H * 0.5]], cx - W * 0.4, cx + W * 0.4);
        prismX(a, [[cy + D * 0.26, Z0 + H * 0.46], [cy + D * 0.4, Z0 + H * 0.46], [cy + D * 0.46, Z1], [cy + D * 0.3, Z1]], cx - W * 0.36, cx + W * 0.36);
        for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.43, cy + D * 0.2, Z0 + H * 0.5], [cx + s * W * 0.43, cy - D * 0.2, Z0 + H * 0.64], [cx + s * W * 0.43, cy - D * 0.4, Z0 + H * 0.62]], [8, 8, 8], 5); a.box(cx + s * W * 0.43 - 12, cy - D * 0.4, Z0 + H * 0.6, cx + s * W * 0.43 + 12, cy - D * 0.14, Z0 + H * 0.66); }
        a.circ(cx, cy, W * 0.16, 'EQUIP-DETAIL');
      } else if (v.kind === 'leaning') {
        a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.06); a.box(X0 + 8, YF + 8, Z0 + H * 0.06, X1 - 8, YB - 8, Z0 + H * 0.24);
        for (const s of [-1, 1]) a.tube([[cx + s * W * 0.4, cy, Z0 + H * 0.24], [cx + s * W * 0.4, cy, Z1 - H * 0.12], [cx + s * W * 0.3, cy + D * 0.12, Z1 - H * 0.02], [cx - s * W * 0.3, cy + D * 0.12, Z1 - H * 0.02]].slice(0, 3), [14, 14, 14], 6);
        a.tube([[cx - W * 0.4, cy, Z1 - H * 0.12], [cx - W * 0.3, cy + D * 0.12, Z1 - H * 0.02], [cx + W * 0.3, cy + D * 0.12, Z1 - H * 0.02], [cx + W * 0.4, cy, Z1 - H * 0.12]], [14, 14, 14, 14], 6);
        prismX(a, [[cy - D * 0.05, Z1 - H * 0.22], [cy + D * 0.25, Z1 - H * 0.22], [cy + D * 0.25, Z1 - H * 0.04], [cy - D * 0.05, Z1 - H * 0.08]], cx - W * 0.34, cx + W * 0.34);
        a.xcyl(cx - W * 0.4, cx + W * 0.4, YF + D * 0.1, Z0 + H * 0.34, 12, 6); for (let k = 0; k < 4; k++) { const x = cx - W * 0.33 + (W * 0.66 * k) / 3; a.tube([[x, cy + D * 0.34, Z1 - H * 0.22], [x, cy + D * 0.46, Z1 - H * 0.12]], [14, 14], 6); a.circ(x, cy + D * 0.35, 14, 'EQUIP-DETAIL'); }
      } else {
        const lk = v.locker; a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.06); a.box(X0 + 8, YF + 8, Z0 + H * 0.06, X1 - 8, YB - 8, Z0 + H * 0.46);
        if (lk) { a.frame(cx - W * 0.34, Z0 + H * 0.1, cx + W * 0.34, Z0 + H * 0.42, YF + 2, YF + 10, 12); a.ycyl(YF - 6, YF + 2, cx, Z0 + H * 0.26, 10, 6); }
        const sw = v.kind === 'bench' ? 0.94 : 0.9;
        sup(a, [{ y: YF + D * 0.04, x: cx, rx: W * sw * 0.46, z0: Z0 + H * 0.46, z1: Z0 + H * 0.58 }, { y: YF + D * 0.1, x: cx, rx: W * sw * 0.5, z0: Z0 + H * 0.46, z1: Z0 + H * 0.64 }, { y: YF + D * 0.3, x: cx, rx: W * sw * 0.5, z0: Z0 + H * 0.46, z1: Z0 + H * 0.58 }, { y: YB - D * 0.08, x: cx, rx: W * sw * 0.5, z0: Z0 + H * 0.46, z1: Z0 + H * 0.58 }], { seg: 14, n: 4 });
        if (v.kind === 'bench') { prismX(a, [[YB - D * 0.28, Z0 + H * 0.58], [YB - D * 0.06, Z0 + H * 0.58], [YB - D * 0.02, Z1], [YB - D * 0.2, Z1]], cx - W * sw / 2, cx + W * sw / 2); for (const s of [-1, 1]) a.box(cx + s * W * sw / 2 - (s > 0 ? 24 : 0), YF + D * 0.06, Z0 + H * 0.58, cx + s * W * sw / 2 + (s > 0 ? 0 : 24), YB - D * 0.28, Z0 + H * 0.7); a.tube([[cx - W * 0.2, YB - D * 0.06, Z1 - 20], [cx - W * 0.2, YB + 0, Z1 + 0]].map(([x, y, z]) => [x, m.min(y, YB), z]), [8, 8], 5); }
        a.rect(X0, YF, X1, YB);
      }
      for (let k = 0; k < 10; k++) { const bxk = X0 + 14 + ((W - 28) * k) / 9; for (const by2 of [YF + 14, YB - 14]) { a.cyl(bxk, by2, Z0 + H * 0.045, Z0 + H * 0.06, 5, 6); } }
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.3, YF + 8, Z0 + H * 0.2], [cx + sx * W * 0.3, YF + 8, Z0 + H * 0.34]], [5, 5], 6); a.box(cx + sx * W * 0.3 - 16, YF - 2, Z0 + H * 0.16, cx + sx * W * 0.3 + 16, YF + 8, Z0 + H * 0.2); }
      a.tube([[X0 + 6, YF + D * 0.5, Z0 + H * 0.3], [X0 + 6, YF + D * 0.5, Z0 + H * 0.4]], [6, 6], 6); a.tube([[X1 - 6, YF + D * 0.5, Z0 + H * 0.3], [X1 - 6, YF + D * 0.5, Z0 + H * 0.4]], [6, 6], 6);
      a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL');
      a.log('Added the bolted base' + (v.locker ? ' with a locker door' : '') + ' and the ' + v.kind + ' seat parts (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic accommodation ladder',
    desc: (v) => `Side accommodation ladder for a ship, ${v.run} in horizontal run: two stringers carrying ${v.steps} flat treads with a non-slip strip, rope-and-stanchion handrails on both sides, a flat top platform with a hinge bracket and a swivelling bottom platform with a drop chain.`,
    vs: [['short, 8 ft', 40, 84, 96, 0, { run: 84, steps: 10 }], ['medium, 12 ft', 40, 130, 140, 0, { run: 130, steps: 14 }], ['long, 18 ft', 44, 190, 190, 0, { run: 190, steps: 20 }], ['extra long, 26 ft', 48, 270, 250, 0, { run: 270, steps: 28 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, pl = D * 0.14, y0 = YF + pl * 0.4, y1 = YB - pl, zb = Z0 + 60, zt = Z1 - 1000 * 0 - H * 0.12, hw = W * 0.45;
      for (const s of [-1, 1]) a.tube([[cx + s * hw, y0, zb], [cx + s * hw, y1, zt]], [22, 22], 6);
      for (let k = 0; k <= v.steps; k++) { const f = k / v.steps, y = y0 + (y1 - y0) * f, z = zb + (zt - zb) * f; a.box(cx - hw, y - 90, z - 12, cx + hw, y + 90, z + 8); a.box(cx - hw + 20, y - 70, z + 8, cx + hw - 20, y - 40, z + 12); }
      for (const s of [-1, 1]) for (let k = 0; k <= m.round(v.steps / 2); k++) { const f = k / m.round(v.steps / 2), y = y0 + (y1 - y0) * f, z = zb + (zt - zb) * f; a.tube([[cx + s * hw, y, z], [cx + s * hw, y, z + H * 0.16]], [8, 8], 5); }
      for (const s of [-1, 1]) for (const dz of [H * 0.07, H * 0.16]) a.tube([[cx + s * hw, y0, zb + dz], [cx + s * hw, y1, zt + dz]], [5, 5], 4);
      a.box(X0, y1, zt - 12, X1, YB, zt + 14); for (let k = 1; k < 6; k++) a.line(X0, y1 + (YB - y1) * k / 6, X1, y1 + (YB - y1) * k / 6, 'EQUIP-DETAIL');
      for (const s of [-1, 1]) { a.tube([[s * hw * 1.0 + cx, y1, zt + H * 0.16], [s * hw * 1.0 + cx, YB - 30, zt + H * 0.16], [s * hw * 1.0 + cx, YB - 30, zt + 14]], [8, 8, 8], 5); a.box(cx + s * hw - 15, YB - 70, zt + 14, cx + s * hw + 15, YB - 20, zt + 70); }
      a.box(cx - hw * 1.1, YF, zb - 36, cx + hw * 1.1, y0 + 90, zb - 14); a.tube([[cx - hw, YF + 10, zb - 14], [cx - hw * 0.6, YF - 0 + 40, zb - 150], [cx + hw * 0.6, YF + 40, zb - 150], [cx + hw, YF + 10, zb - 14]].map(([x, y, z]) => [x, y, m.max(z, Z0 + 4)]), [4, 4, 4, 4], 4);
      for (const s of [-1, 1]) a.cyl(cx + s * hw, y0 + 30, zb - 14, zb + H * 0.1, 9, 6);
      a.rect(cx - hw, y0 - 90, cx + hw, y1 + 90); a.rect(X0, y1, X1, YB); a.rect(cx - hw * 1.1, YF, cx + hw * 1.1, y0 + 90, 'EQUIP-DETAIL');
      a.log('Added two stringers with ' + v.steps + ' treads, handrails with stanchions, the hinged top platform and the swivelling bottom platform with drop chain (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic boat console',
    desc: (v) => `Helm console, ${v.wi} in wide: a moulded body with a raised instrument panel, a ${v.dia} in steering wheel on a column, a throttle lever, ${v.screen ? 'a curved windscreen on a tube frame with a grab rail' : 'a small flat screen with a compass'}${v.top ? ', a hardtop on four tube posts with a front gutter' : ''} and a locker door under the dash.`,
    vs: [['small, 22 in', 22, 28, 40, 0, { wi: 22, dia: 12, screen: false, top: false }], ['medium with windscreen, 30 in', 30, 34, 56, 0, { wi: 30, dia: 14, screen: true, top: false }], ['large with windscreen, 38 in', 38, 40, 64, 0, { wi: 38, dia: 15, screen: true, top: false }], ['large with hardtop, 44 in', 44, 52, 112, 0, { wi: 44, dia: 16, screen: true, top: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, tw = v.top ? D * 0.5 : D, by = YB - tw * 0.5, bh = v.top ? H * 0.3 : v.screen ? H * 0.5 : H * 0.62, bw = W * (v.top ? 0.62 : 0.84);
      sup(a, [{ y: by - tw * 0.46, x: cx, rx: bw * 0.42, z0: Z0, z1: Z0 + bh * 0.8 }, { y: by - tw * 0.3, x: cx, rx: bw * 0.5, z0: Z0, z1: Z0 + bh }, { y: by + tw * 0.4, x: cx, rx: bw * 0.5, z0: Z0, z1: Z0 + bh }, { y: by + tw * 0.46, x: cx, rx: bw * 0.46, z0: Z0, z1: Z0 + bh * 0.9 }], { seg: 12, n: 4.5 });
      a.box(cx - bw * 0.5, by - tw * 0.3, Z0 + bh * 0.96, cx + bw * 0.5, by + tw * 0.4, Z0 + bh);
      a.frame(cx - bw * 0.26, Z0 + bh * 0.1, cx + bw * 0.26, Z0 + bh * 0.46, by - tw * 0.46 - 6, by - tw * 0.46 + 4, 10); a.ycyl(by - tw * 0.46 - 14, by - tw * 0.46 - 6, cx + bw * 0.2, Z0 + bh * 0.28, 8, 6);
      const py = by - tw * 0.14, pz = Z0 + bh;
      prismX(a, [[py - tw * 0.2, pz], [py + tw * 0.14, pz], [py + tw * 0.08, pz + bh * 0.2], [py - tw * 0.12, pz + bh * 0.1]], cx - bw * 0.46, cx + bw * 0.46);
      for (let k = 0; k < 3; k++) { const x = cx - bw * 0.3 + bw * 0.3 * k; a.ycyl(py - tw * 0.2 - 4, py - tw * 0.1, x, pz + bh * 0.1, bw * 0.06, 12); a.circ(x, py - tw * 0.2, bw * 0.06, 'EQUIP-DETAIL'); }
      const wr = v.dia * I / 2; a.tube([[cx, py - tw * 0.12, pz + bh * 0.1], [cx, py - tw * 0.22, pz + bh * 0.2]], [14, 14], 6); ring3(a, cx, py - tw * 0.22, pz + bh * 0.2, wr, 10, 20, 'y'); for (let k = 0; k < 3; k++) { const t = (k / 3) * m.PI; a.tube([[cx + m.cos(t) * wr, py - tw * 0.22, pz + bh * 0.2 + m.sin(t) * wr], [cx - m.cos(t) * wr, py - tw * 0.22, pz + bh * 0.2 - m.sin(t) * wr]], [6, 6], 4); }
      a.tube([[cx + bw * 0.34, py - tw * 0.05, pz + bh * 0.08], [cx + bw * 0.34, py - tw * 0.14, pz + bh * 0.38]], [8, 8], 5); a.ell(cx + bw * 0.34, py - tw * 0.14, pz + bh * 0.4, 16, 16, 28, 8, 5);
      if (v.screen) { for (const s of [-1, 1]) a.tube([[cx + s * bw * 0.46, py + tw * 0.05, pz + bh * 0.1], [cx + s * bw * 0.42, py + tw * 0.04, pz + bh * 0.7]], [12, 12], 6); a.tube([[cx - bw * 0.42, py + tw * 0.04, pz + bh * 0.7], [cx - bw * 0.2, py - tw * 0.02, pz + bh * 0.8], [cx + bw * 0.2, py - tw * 0.02, pz + bh * 0.8], [cx + bw * 0.42, py + tw * 0.04, pz + bh * 0.7]], [12, 12, 12, 12], 6); prismX(a, [[py + tw * 0.04, pz + bh * 0.1], [py + tw * 0.04, pz + bh * 0.7], [py - tw * 0.0, pz + bh * 0.76], [py - tw * 0.02, pz + bh * 0.12]], cx - bw * 0.4, cx + bw * 0.4); }
      else { a.box(cx - bw * 0.2, py + tw * 0.06, pz + bh * 0.1, cx + bw * 0.2, py + tw * 0.1, pz + bh * 0.4); a.cyl(cx - bw * 0.3, py - tw * 0.05, pz + bh * 0.2, pz + bh * 0.3, bw * 0.08, 10); }
      if (v.top) { a.box(X0, YF, Z0, X1, YB, Z0 + 12); const tz = Z1 - 30; for (const [x, y] of [[cx - W * 0.44, YF + D * 0.16], [cx + W * 0.44, YF + D * 0.16], [cx - W * 0.44, YB - D * 0.1], [cx + W * 0.44, YB - D * 0.1]]) { a.tube([[x, y, Z0 + 30], [x, y, tz]], [14, 12], 6); a.box(x - 30, y - 30, Z0, x + 30, y + 30, Z0 + 30); } a.box(X0, YF, tz, X1, YB, Z1); a.box(X0, YF - 0, tz - 24, X1, YF + 40, tz); a.rect(X0, YF, X1, YB, 'EQUIP-DETAIL'); }
      a.rect(cx - bw * 0.5, by - tw * 0.46, cx + bw * 0.5, by + tw * 0.46); a.circ(cx, py - tw * 0.22, wr, 'EQUIP-DETAIL');
      a.log('Added the moulded console body, dash with gauges, steering wheel, throttle, locker door' + (v.screen ? ', windscreen frame with grab rail' : ', compass and small screen') + (v.top ? ' and the hardtop on four posts' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/deck', title: 'Generic ship bell and bracket',
    desc: (v) => `Ship bell, ${v.dia} in mouth: a flared bell with a rolled rim and a crown loop, a hanging yoke with a clapper and a lanyard, ${v.stand ? 'on a turned post with a round base plate.' : 'on a wall bracket with a back plate and a support arm.'}`,
    vs: [['wall bracket, 6 in', 10, 12, 14, 0, { dia: 6, stand: false }], ['wall bracket, 10 in', 15, 17, 20, 0, { dia: 10, stand: false }], ['post stand, 12 in', 18, 18, 40, 0, { dia: 12, stand: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, Rm = v.dia * I / 2, bz = v.stand ? Z0 + H * 0.5 : Z0 + H * 0.28, bx = cx, by = v.stand ? cy : YB - D * 0.55;
      if (v.stand) { a.cyl(cx, cy, Z0, Z0 + H * 0.05, W * 0.46, 14); a.tube([[cx, cy, Z0 + H * 0.05], [cx, cy, Z0 + H * 0.12], [cx, cy, Z0 + H * 0.4], [cx, cy, Z0 + H * 0.45]], [W * 0.1, W * 0.04, W * 0.05, W * 0.1], 10); a.xcyl(cx - W * 0.38, cx + W * 0.38, cy, Z1 - H * 0.06, W * 0.04, 8); for (const s of [-1, 1]) a.tube([[cx + s * W * 0.38, cy, Z1 - H * 0.06], [cx + s * W * 0.38, cy, Z0 + H * 0.5]], [W * 0.03, W * 0.03], 6); a.tube([[cx, cy, Z0 + H * 0.45], [cx, cy, Z1 - H * 0.06]], [W * 0.04, W * 0.04], 8); a.circ(cx, cy, W * 0.46); }
      else { a.box(cx - W * 0.4, YB - 14, Z0, cx + W * 0.4, YB, Z1); for (const [x, z] of [[cx - W * 0.28, Z0 + H * 0.12], [cx + W * 0.28, Z0 + H * 0.12], [cx - W * 0.28, Z1 - H * 0.12], [cx + W * 0.28, Z1 - H * 0.12]]) a.ycyl(YB - 18, YB - 14, x, z, 6, 6); a.tube([[cx, YB - 14, Z1 - H * 0.12], [cx, by, Z1 - H * 0.12]], [12, 12], 6); a.tube([[cx, YB - 14, Z0 + H * 0.2], [cx, by, Z1 - H * 0.2]], [8, 8], 5); a.rect(cx - W * 0.4, YB - 14, cx + W * 0.4, YB); }
      const zt = v.stand ? Z1 - H * 0.06 : Z1 - H * 0.12;
      a.tube([[bx, by, zt], [bx, by, bz + Rm * 1.7]], [8, 8], 5); a.ell(bx, by, bz + Rm * 1.75, Rm * 0.24, Rm * 0.24, Rm * 0.2, 10, 6);
      a.tube([[bx, by, bz + Rm * 1.6], [bx, by, bz + Rm * 1.1], [bx, by, bz + Rm * 0.55], [bx, by, bz]], [Rm * 0.3, Rm * 0.55, Rm * 0.82, Rm], 18); ring3(a, bx, by, bz, Rm, Rm * 0.08, 20, 'z');
      a.tube([[bx, by, bz + Rm * 0.9], [bx, by, bz - Rm * 0.2]], [5, 5], 4); a.ell(bx, by, bz - Rm * 0.25, Rm * 0.14, Rm * 0.14, Rm * 0.14, 8, 5); a.tube([[bx, by, bz - Rm * 0.3], [bx + Rm * 0.2, by, bz - Rm * 0.9]], [3, 3], 4);
      a.circ(bx, by, Rm, 'EQUIP-DETAIL'); a.circ(bx, by, Rm * 0.3, 'EQUIP-DETAIL');
      a.log('Added the flared bell with rolled rim and crown loop, yoke, clapper, lanyard and the ' + (v.stand ? 'turned post with base plate' : 'wall bracket with support arm') + ' (plan and 3D).');
    } }),

  // ===================================================== harbour =====================================================
  fam({ cat: 'marine/harbour', title: 'Generic breakwater armour unit',
    desc: (v) => `${v.kindText} concrete armour unit, ${v.ft} ft across: ${v.kind === 'tetra' ? 'four tapered legs radiating from a central hub, each with a flared foot, so it rests on three legs and interlocks with its neighbours' : v.kind === 'cube' ? 'a solid cube with grooved faces, raised cross ribs on the top and four corner lugs for placing in a single layer' : 'a central block with six short tapered arms along the three axes, each with a flared end'}.`,
    vs: [['four-legged, 3 ft', 36, 36, 36, 0, { kind: 'tetra', kindText: 'Four-legged', ft: 3 }], ['four-legged, 6 ft', 72, 72, 72, 0, { kind: 'tetra', kindText: 'Four-legged', ft: 6 }], ['four-legged, 9 ft', 108, 108, 108, 0, { kind: 'tetra', kindText: 'Four-legged', ft: 9 }], ['grooved cube, 4 ft', 48, 48, 48, 0, { kind: 'cube', kindText: 'Grooved cube', ft: 4 }], ['grooved cube, 7 ft', 84, 84, 84, 0, { kind: 'cube', kindText: 'Grooved cube', ft: 7 }], ['six-legged, 5 ft', 60, 60, 60, 0, { kind: 'hex', kindText: 'Six-legged', ft: 5 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, H } = a, S = W, zc = Z0 + H / 2;
      if (v.kind === 'tetra') {
        const r1 = S * 0.12, r0 = S * 0.18, e = S * 0.5 - r1, k = 1 / m.sqrt(3), dirs = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]];
        a.ell(cx, cy, zc, S * 0.2, S * 0.2, S * 0.2, 12, 8);
        for (const [dx, dy, dz] of dirs) { const ex = cx + dx * e, ey = cy + dy * e, ez = zc + dz * e, mx = cx + dx * e * 0.55, my = cy + dy * e * 0.55, mz = zc + dz * e * 0.55; a.tube([[cx, cy, zc], [mx, my, mz], [ex, ey, ez]], [r0, r0 * 0.78, r1 * 1.25], 12); a.ell(ex, ey, ez, r1 * 1.3, r1 * 1.3, r1 * 1.3, 8, 5); a.line(cx, cy, ex, ey, 'EQUIP-DETAIL'); a.circ(ex, ey, r1 * 1.25, 'EQUIP-DETAIL'); }
        a.circ(cx, cy, S * 0.2); void k;
      } else if (v.kind === 'cube') {
        const c = S * 0.9, hc = c / 2, rb = S * 0.05;
        a.box(cx - hc, cy - hc, Z0, cx + hc, cy + hc, Z0 + c);
        for (const s of [-1, 1]) for (const t of [-1, 1]) { a.box(cx + s * hc * 0.5 - S * 0.04, cy - hc, Z0 + c, cx + s * hc * 0.5 + S * 0.04, cy + hc, Z0 + c + rb); a.box(cx - hc, cy + s * hc * 0.5 - S * 0.04, Z0 + c, cx + hc, cy + s * hc * 0.5 + S * 0.04, Z0 + c + rb); void t; }
        for (const s of [-1, 1]) for (const t of [-1, 1]) a.box(cx + s * hc - (s > 0 ? S * 0.06 : -S * 0.0), cy + t * hc - (t > 0 ? S * 0.06 : 0), Z0 + c * 0.6, cx + s * hc + (s > 0 ? 0 : S * 0.06), cy + t * hc + (t > 0 ? 0 : S * 0.06), Z0 + c * 0.6 + S * 0.08);
        for (const s of [-1, 1]) { a.box(cx + s * (hc + rb * 0.5) - rb * 0.5, cy - hc * 0.7, Z0 + c * 0.3, cx + s * (hc + rb * 0.5) + rb * 0.5, cy + hc * 0.7, Z0 + c * 0.7); a.box(cx - hc * 0.7, cy + s * (hc + rb * 0.5) - rb * 0.5, Z0 + c * 0.3, cx + hc * 0.7, cy + s * (hc + rb * 0.5) + rb * 0.5, Z0 + c * 0.7); }
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { a.cyl(cx + i * hc * 0.5, cy + j * hc * 0.5, Z0 + c + rb, Z0 + c + rb * 1.8, S * 0.03, 10); }
        for (const s of [-1, 1]) for (const t of [-0.5, 0.5]) { a.xcyl(cx + s * hc, cx + s * (hc + rb * 1.2), cy + t * hc, Z0 + c * 0.5, S * 0.035, 10); a.ycyl(cy + s * hc, cy + s * (hc + rb * 1.2), cx + t * hc, Z0 + c * 0.5, S * 0.035, 10); }
        for (const s of [-1, 1]) for (const t of [-1, 1]) a.cyl(cx + s * hc * 0.85, cy + t * hc * 0.85, Z0, Z0 + rb * 0.7, S * 0.05, 10);
        a.rect(cx - hc, cy - hc, cx + hc, cy + hc); for (const s of [-1, 1]) { a.line(cx + s * hc * 0.5, cy - hc, cx + s * hc * 0.5, cy + hc, 'EQUIP-DETAIL'); a.line(cx - hc, cy + s * hc * 0.5, cx + hc, cy + s * hc * 0.5, 'EQUIP-DETAIL'); }
      } else {
        const hb = S * 0.17, r1 = S * 0.12, e = S * 0.5 - r1 * 1.3;
        a.box(cx - hb, cy - hb, zc - hb, cx + hb, cy + hb, zc + hb);
        for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const ex = cx + dx * e, ey = cy + dy * e, ez = zc + dz * e; a.tube([[cx + dx * hb, cy + dy * hb, zc + dz * hb], [ex, ey, ez]], [S * 0.13, r1 * 1.15], 10); a.ell(ex, ey, ez, r1 * 1.2, r1 * 1.2, r1 * 1.2, 8, 5); if (!dz) { a.line(cx, cy, ex, ey, 'EQUIP-DETAIL'); a.circ(ex, ey, r1 * 1.1, 'EQUIP-DETAIL'); } }
        a.circ(cx, cy, S * 0.17 * 1.2); a.rect(cx - hb, cy - hb, cx + hb, cy + hb, 'EQUIP-DETAIL');
      }
      a.log('Added the ' + v.kindText.toLowerCase() + ' armour unit body with its ' + (v.kind === 'tetra' ? 'four tapered legs and flared feet' : v.kind === 'cube' ? 'grooves, cross ribs and corner lugs' : 'six tapered arms') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic ferry linkspan ramp',
    desc: (v) => `Ferry linkspan, ${v.len} ft long for ${v.lanes} lane${v.lanes > 1 ? 's' : ''}: a deck with kerbs and rails on two main girders and cross beams, hinge pins and bearings at the shore end, a toe flap at the ship end, ${v.tower ? 'a portal tower with a sheave beam and four hoist cables' : 'a ship-end pontoon float under the deck'} and a roadway marking line.`,
    vs: [['single lane, 30 ft', 156, 360, 150, 0, { len: 30, lanes: 1, tower: true }], ['single lane, 40 ft', 156, 480, 160, 0, { len: 40, lanes: 1, tower: true }], ['two lanes, 40 ft', 264, 480, 190, 0, { len: 40, lanes: 2, tower: true }], ['two lanes, 60 ft', 264, 720, 200, 0, { len: 60, lanes: 2, tower: false }], ['two lanes, 80 ft', 276, 960, 220, 0, { len: 80, lanes: 2, tower: false }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, dz = Z0 + H * (v.tower ? 0.42 : 0.3), gw = W * 0.46, th = H * 0.05, yS = YB - D * 0.97, toe = D * 0.06;
      a.box(X0 + 4, yS + toe, dz, X1 - 4, YB - 30, dz + th); for (const s of [-1, 1]) a.box(cx + s * gw - 8, yS, dz + th, cx + s * gw + 8, YB - 30, dz + th + H * 0.05);
      a.prism([[X0 + 4, yS], [X1 - 4, yS], [X1 - 4, yS + toe], [X0 + 4, yS + toe]], dz - th * 0.6, dz + th * 0.7);
      for (const s of [-1, 1]) { a.box(cx + s * W * 0.34 - 14, yS + toe, dz - H * 0.12, cx + s * W * 0.34 + 14, YB - 30, dz); }
      for (let k = 0; k <= m.round(v.len / 5); k++) { const y = yS + toe + ((YB - 30 - yS - toe) * k) / m.round(v.len / 5); a.box(X0 + 8, y - 6, dz - H * 0.05, X1 - 8, y + 6, dz); }
      for (const s of [-1, 1]) rail(a, cx + s * gw, yS + 30, cx + s * gw, YB - 40, dz + th + H * 0.05, dz + th + H * 0.2, 7, m.round(v.len / 8) + 2, 2);
      for (const s of [-1, 1]) { a.xcyl(cx + s * W * 0.34 - 40, cx + s * W * 0.34 + 40, YB - 14, dz - H * 0.03, 18, 10); a.box(cx + s * W * 0.34 - 50, YB - 40, Z0, cx + s * W * 0.34 + 50, YB, dz - H * 0.07); }
      if (v.lanes > 1) a.line(cx, yS + toe, cx, YB - 30, 'EQUIP-DETAIL'); a.line(cx - W * 0.15, yS + toe + 10, cx - W * 0.15, YB - 40, 'EQUIP-DETAIL');
      if (v.tower) {
        const ty = yS + D * 0.07, tz = Z1 - H * 0.04;
        for (const s of [-1, 1]) { a.tube([[cx + s * (gw + 20), ty, Z0], [cx + s * (gw + 20), ty, tz]], [14, 12], 8); a.box(cx + s * (gw + 20) - 18, ty - 18, Z0, cx + s * (gw + 20) + 18, ty + 18, Z0 + 12); }
        a.tube([[cx - gw - 20, ty, tz], [cx + gw + 20, ty, tz]], [12, 12], 8);
        for (const s of [-1, 1]) for (const k of [-1, 1]) { a.ycyl(ty - 22, ty + 22, cx + s * (gw * 0.6) + k * 20, tz, 22, 10); a.tube([[cx + s * (gw * 0.6) + k * 20, ty, tz - 22], [cx + s * (gw - 10), yS + D * 0.08, dz + th]], [2.5, 2.5], 4); }
        a.circ(cx - gw - 20, ty, 18, 'EQUIP-DETAIL'); a.circ(cx + gw + 20, ty, 18, 'EQUIP-DETAIL');
      } else { a.box(X0, yS - 30, Z0, X1, yS + D * 0.22, dz - H * 0.12); for (const s of [-1, 1]) a.cyl(cx + s * W * 0.4, yS + 60, dz - H * 0.12, dz - H * 0.02, 10, 6); a.rect(X0, yS - 30, X1, yS + D * 0.22, 'EQUIP-DETAIL'); }
      a.rect(X0 + 4, yS, X1 - 4, YB - 30); a.line(X0 + 4, yS + toe, X1 - 4, yS + toe, 'EQUIP-DETAIL');
      a.log('Added the deck with kerbs and rails, girders and cross beams, hinge bearings, toe flap and the ' + (v.tower ? 'portal tower with cables' : 'ship-end pontoon') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic canal lock gate pair',
    desc: (v) => `Mitre gate pair for a ${v.lw} in wide canal lock: two plated leaves meeting in an upstream-pointing V, horizontal ribs on the downstream face, a hinge quoin post on each side, a walkway with handrail on top, a balance beam extending behind each hinge and ${v.paddles} sluice paddles with racks in each leaf.`,
    vs: ((rows) => rows.map(([lw, h]) => { const ang = 18 * m.PI / 180, l = lw / 2 / m.cos(ang), arm = l * 0.42; return [`${lw / 12} ft lock`, m.ceil(lw + 2 * arm * m.cos(ang) + 12), m.ceil((l + arm) * m.sin(ang) + 24), h, 0, { lw, h, paddles: lw > 200 ? 2 : 1 }]; }))([[144, 84], [168, 96], [216, 120], [288, 150], [432, 200]]),
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, ang = 18 * m.PI / 180, lw = v.lw * I, l = lw / 2 / m.cos(ang), arm = l * 0.42, ty = YF + 10, hy = ty + l * m.sin(ang), ay = ty + (l + arm) * m.sin(ang), t = 80;
      for (const s of [-1, 1]) {
        const ux = s * m.cos(ang), uy = m.sin(ang), nx = -uy * s * -1, ny = ux * s * 0, px = cx, py = ty;
        const A = [px, py], B = [px + ux * l, py + uy * l], C = [px + ux * (l + arm), py + uy * (l + arm)], nxv = -uy, nyv = ux * s * s;
        const off = (p, k) => [p[0] + s * -nxv * k * -1 * s, p[1] + nyv * k * s * s * 0 + (s > 0 ? 1 : 1) * m.cos(ang) * k * 0];
        void off; void nx; void ny;
        const nrm = [m.sin(ang) * s * -1, m.cos(ang) * 0 + m.cos(ang)];
        const q = (p, k) => [p[0] + nrm[0] * k * -1 * -1, p[1] + nrm[1] * k];
        a.prism([A, B, q(B, t), q(A, t)], Z0 + H * 0.04, Z1 - H * 0.12);
        for (let k = 0; k < 5; k++) { const z = Z0 + H * (0.12 + 0.17 * k); a.prism([q(A, t), q(B, t), q(B, t * 2.2), q(A, t * 2.2)].map((p, i) => p), z, z + H * 0.035); }
        a.prism([q(A, t), q(B, t), q(B, t * 2), q(A, t * 2)], Z1 - H * 0.14, Z1 - H * 0.1);
        const wk = (p, k) => [p[0] + nrm[0] * k, p[1] + nrm[1] * k]; a.prism([wk(A, -t * 0.4), wk(B, -t * 0.4), wk(B, t * 2.6), wk(A, t * 2.6)], Z1 - H * 0.12, Z1 - H * 0.09);
        for (let k = 0; k <= 5; k++) { const f = k / 5, p = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f], pp = wk(p, t * 2.6); a.tube([[pp[0], pp[1], Z1 - H * 0.09], [pp[0], pp[1], Z1]], [7, 7], 5); }
        a.tube([[wk(A, t * 2.6)[0], wk(A, t * 2.6)[1], Z1], [wk(B, t * 2.6)[0], wk(B, t * 2.6)[1], Z1]], [7, 7], 5);
        a.cyl(B[0], B[1], Z0, Z1 - H * 0.06, t * 0.9, 12); a.cyl(B[0], B[1], Z1 - H * 0.06, Z1 - H * 0.04, t * 1.2, 12);
        a.tube([[B[0], B[1], Z1 - H * 0.04], [C[0], C[1], Z1 - H * 0.02 + 0]], [t * 0.7, t * 0.5], 8); a.ell(C[0], C[1], Z1 - H * 0.02, t * 0.7, t * 0.7, t * 0.6, 8, 5);
        for (let k = 0; k < v.paddles; k++) { const f = 0.3 + (0.45 * (k + 0.5)) / v.paddles, p = q([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f], t * 1.0); a.box(p[0] - 60, p[1] - 20, Z0 + H * 0.12, p[0] + 60, p[1] + 20, Z0 + H * 0.3); a.tube([[p[0], p[1], Z0 + H * 0.3], [p[0], p[1], Z1 - H * 0.12]], [9, 9], 5); }
        a.poly([A, B, q(B, t), q(A, t)]); a.line(B[0], B[1], C[0], C[1], 'EQUIP-DETAIL'); a.circ(B[0], B[1], t * 0.9, 'EQUIP-DETAIL');
      }
      a.log('Added the two mitred leaves with horizontal ribs, quoin posts, walkways with handrail, balance beams and sluice paddles (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic marina pump-out station',
    desc: (v) => `Boat waste pump-out ${v.kind === 'cart' ? 'cart, ' + v.gal + ' gal: a horizontal holding tank on a tube frame with two wheels, a push handle, a suction hose coiled on a hook, a nozzle, a vacuum gauge and a vent cap' : v.kind === 'ped' ? 'pedestal for a dock: a bolted base, a tapered post with a cabinet door, a vacuum gauge, a coiled suction hose with nozzle, a start button and a sign panel' : 'station: a locked cabinet over a buried-tank lid, two hose reels with nozzles, a vent pipe, a gauge, a sign board and a wash-down tap'}.`,
    vs: [['cart, 15 gal', 24, 40, 40, 0, { kind: 'cart', gal: 15 }], ['cart, 40 gal', 28, 54, 46, 0, { kind: 'cart', gal: 40 }], ['dock pedestal', 20, 20, 56, 0, { kind: 'ped', gal: 0 }], ['fixed station with two hoses', 66, 36, 72, 0, { kind: 'stn', gal: 0 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a;
      const hose = (x, y, z, R) => { ring3(a, x, y, z, R, 12, 18, 'y'); ring3(a, x, y - 30, z, R * 0.9, 12, 18, 'y'); a.cone(x + R, y - 20, z - 60, z + 40, 16, 8, 8); };
      if (v.kind === 'cart') {
        const tr = D * 0.2, tz = Z0 + H * 0.4;
        a.xcyl(X0 + W * 0.1, X1 - W * 0.1, cy + D * 0.1, tz, H * 0.2 + 0 * tr, 18); a.ell(X0 + W * 0.1, cy + D * 0.1, tz, 10, H * 0.2, H * 0.2, 6, 6);
        a.tube([[X0 + W * 0.12, YB - D * 0.1, Z0 + H * 0.3], [X0 + W * 0.12, YB - D * 0.1, Z0 + H * 0.2], [X0 + W * 0.12, YB - D * 0.5, Z0 + H * 0.2]], [10, 10, 10], 6);
        a.tube([[X1 - W * 0.12, YB - D * 0.1, Z0 + H * 0.3], [X1 - W * 0.12, YB - D * 0.1, Z0 + H * 0.2], [X1 - W * 0.12, YB - D * 0.5, Z0 + H * 0.2]], [10, 10, 10], 6);
        a.tube([[cx - W * 0.4, YF + D * 0.08, Z0 + H * 0.4], [cx - W * 0.4, YF + D * 0.04, Z1 - 10], [cx + W * 0.4, YF + D * 0.04, Z1 - 10], [cx + W * 0.4, YF + D * 0.08, Z0 + H * 0.4]], [10, 10, 10, 10], 6);
        for (const s of [-1, 1]) { const x = cx + s * (W / 2 - 14); a.xcyl(x - 12, x + 12, cy + D * 0.05, Z0 + H * 0.14, H * 0.14, 14); a.tube([[x, cy + D * 0.05, Z0 + H * 0.14], [x, cy + D * 0.1, tz - H * 0.18]], [6, 6], 5); }
        a.cyl(cx, cy + D * 0.1, tz + H * 0.2, tz + H * 0.28, 22, 10); a.ycyl(cy - D * 0.25, cy + D * 0.1 + 0, cx + W * 0.2, tz + H * 0.19, 8, 6); a.cyl(cx + W * 0.2, cy - D * 0.25, tz + H * 0.19, tz + H * 0.3, 20, 10);
        hose(cx, YF + D * 0.04, Z0 + H * 0.78, H * 0.14); a.rect(X0 + W * 0.1, cy + D * 0.1 - H * 0.2, X1 - W * 0.1, cy + D * 0.1 + H * 0.2); a.circ(cx, cy + D * 0.1, 22, 'EQUIP-DETAIL');
        for (const s of [-1, 1]) a.rect(cx + s * (W / 2 - 14) - 12, cy + D * 0.05 - H * 0.14, cx + s * (W / 2 - 14) + 12, cy + D * 0.05 + H * 0.14, 'EQUIP-DETAIL');
      } else if (v.kind === 'ped') {
        a.box(X0, YF, Z0, X1, YB, Z0 + 14); for (const [x, y] of [[X0 + 20, YF + 20], [X1 - 20, YF + 20], [X0 + 20, YB - 20], [X1 - 20, YB - 20]]) a.cyl(x, y, Z0 + 14, Z0 + 28, 9, 6);
        sup(a, [{ y: cy + D * 0.05, x: cx, rx: W * 0.36, z0: Z0 + 14, z1: Z0 + H * 0.7 }, { y: cy - D * 0.0, x: cx, rx: W * 0.38, z0: Z0 + 14, z1: Z1 - 40 }, { y: cy - D * 0.3, x: cx, rx: W * 0.38, z0: Z0 + 14, z1: Z1 - 40 }, { y: cy - D * 0.36, x: cx, rx: W * 0.34, z0: Z0 + 14, z1: Z1 - 80 }], { seg: 12, n: 5 });
        a.frame(cx - W * 0.28, Z0 + H * 0.12, cx + W * 0.28, Z0 + H * 0.5, cy - D * 0.37, cy - D * 0.3, 14); a.ycyl(cy - D * 0.4, cy - D * 0.36, cx, Z0 + H * 0.78, 40, 16); a.circ(cx, cy - D * 0.38, 40, 'EQUIP-DETAIL');
        a.cyl(cx + W * 0.2, cy - D * 0.38, Z0 + H * 0.6, Z0 + H * 0.66, 20, 8); hose(cx - W * 0.2, cy - D * 0.4, Z0 + H * 0.34, H * 0.1);
        a.box(cx - W * 0.28, cy - D * 0.4, Z1 - 140, cx + W * 0.28, cy - D * 0.36, Z1 - 40); a.rect(X0, YF, X1, YB); a.circ(cx, cy, W * 0.34, 'EQUIP-DETAIL');
      } else {
        a.box(X0, YF, Z0, X1, YB, Z0 + 16); a.box(X0 + W * 0.04, YF + D * 0.5, Z0 + 16, X0 + W * 0.52, YB - D * 0.04, Z1 - H * 0.12); a.frame(X0 + W * 0.08, Z0 + H * 0.12, X0 + W * 0.48, Z0 + H * 0.64, YF + D * 0.5 - 6, YF + D * 0.5 + 4, 14); a.ycyl(YF + D * 0.5 - 12, YF + D * 0.5 - 6, X0 + W * 0.44, Z0 + H * 0.4, 8, 6);
        a.cyl(X1 - W * 0.2, YB - D * 0.3, Z0 + 16, Z1, 22, 10); a.cone(X1 - W * 0.2, YB - D * 0.3, Z1, Z1 + 0, 22, 22, 10); a.cyl(X1 - W * 0.2, YB - D * 0.3, Z1 - 20, Z1, 34, 10);
        a.box(X0 + W * 0.04, YB - D * 0.08, Z1 - H * 0.12, X1 - W * 0.04, YB - D * 0.04, Z1); a.cyl(X0 + W * 0.6, YB - D * 0.2, Z0 + 16, Z0 + H * 0.3, 20, 10); a.cyl(X0 + W * 0.6, YB - D * 0.2, Z0 + H * 0.3, Z0 + H * 0.34, 26, 10); a.ycyl(YB - D * 0.2 - 60, YB - D * 0.2, X0 + W * 0.6, Z0 + H * 0.32, 8, 6);
        for (const s of [0.58, 0.8]) { const x = X0 + W * s, ry = YF + D * 0.4; a.ycyl(ry - 30, ry + 30, x, Z0 + H * 0.58, H * 0.14, 18); a.ycyl(ry - 36, ry - 30, x, Z0 + H * 0.58, H * 0.15, 18); a.tube([[x, ry + 30, Z0 + H * 0.58], [x, YB - D * 0.1, Z0 + H * 0.58]], [6, 6], 4); a.tube([[x - H * 0.14, ry, Z0 + H * 0.58], [x - H * 0.18, ry - 30, Z0 + H * 0.22]], [6, 6], 4); a.cone(x - H * 0.18, ry - 30, Z0 + H * 0.12, Z0 + H * 0.22, 6, 14, 8); a.circ(x, ry, H * 0.14, 'EQUIP-DETAIL'); }
        a.box(X0 + W * 0.54, YB - D * 0.1, Z0 + 16, X1 - W * 0.04, YB - D * 0.06, Z1 - H * 0.12);
        a.rect(X0, YF, X1, YB); a.rect(X0 + W * 0.04, YF + D * 0.5, X0 + W * 0.52, YB - D * 0.04, 'EQUIP-DETAIL'); a.circ(X1 - W * 0.2, YB - D * 0.3, 22, 'EQUIP-DETAIL');
      }
      a.log('Added the ' + (v.kind === 'cart' ? 'tank, frame, wheels, handle, coiled hose and gauge' : v.kind === 'ped' ? 'base, post with door, gauge, coiled hose and sign panel' : 'cabinet, hose reels, vent pipe, gauge, sign board and tap') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic lobster and crab pot',
    desc: (v) => `${v.kindText}, ${v.len} in: ${v.kind === 'hive' ? 'a round beehive frame of hoops and ribs with a netted dome, a top entrance funnel, a bait bag and a rope bridle with a float' : 'a welded frame with a flat base rail and arched top hoops, mesh lines over the frame, a netted entrance funnel at each end, a bait bag, a side escape slot and a rope bridle with a float'}${v.stack > 1 ? `, stacked ${v.stack} high and lashed together` : ''}.`,
    vs: [['rectangular, 24 in', 24, 16, 12, 0, { kind: 'rect', kindText: 'Rectangular wire pot', len: 24, stack: 1 }], ['rectangular, 36 in', 36, 24, 16, 0, { kind: 'rect', kindText: 'Rectangular wire pot', len: 36, stack: 1 }], ['half-round, 30 in', 30, 20, 16, 0, { kind: 'rect', kindText: 'Half-round trap', len: 30, stack: 1, round: true }], ['beehive, 28 in', 28, 28, 18, 0, { kind: 'hive', kindText: 'Beehive pot', len: 28, stack: 1 }], ['stack of three, 36 in', 36, 24, 50, 0, { kind: 'rect', kindText: 'Rectangular wire pot', len: 36, stack: 3 }], ['stack of five, 30 in', 30, 20, 80, 0, { kind: 'rect', kindText: 'Rectangular wire pot', len: 30, stack: 5 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, n = v.stack, ph = H / n, rb = 6, arcK = v.round ? 1 : 0.7;
      for (let s = 0; s < n; s++) {
        const z0 = Z0 + s * ph, hz = v.kind === 'hive' ? ph * 0.97 : (ph - 16) / arcK;
        if (v.kind === 'hive') {
          const R = W * 0.46;
          ring3(a, cx, cy, z0 + 8, R, rb, 20, 'z'); ring3(a, cx, cy, z0 + hz * 0.45, R * 0.9, rb, 20, 'z'); ring3(a, cx, cy, z0 + hz * 0.8, R * 0.55, rb, 16, 'z');
          for (let k = 0; k < 8; k++) { const t = (k / 8) * TAU; a.tube([[cx + m.cos(t) * R, cy + m.sin(t) * R, z0 + 8], [cx + m.cos(t) * R * 0.9, cy + m.sin(t) * R * 0.9, z0 + hz * 0.45], [cx + m.cos(t) * R * 0.55, cy + m.sin(t) * R * 0.55, z0 + hz * 0.8], [cx + m.cos(t) * R * 0.16, cy + m.sin(t) * R * 0.16, z0 + hz * 0.94]], [4, 4, 4, 4], 4); }
          a.cone(cx, cy, z0 + hz * 0.62, z0 + hz * 0.96, R * 0.22, R * 0.07, 10); ring3(a, cx, cy, z0 + hz * 0.96, R * 0.08, 4, 12, 'z');
          a.ell(cx + R * 0.1, cy, z0 + hz * 0.3, 40, 30, 50, 8, 5); a.circ(cx, cy, R); a.circ(cx, cy, R * 0.55, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 0.16, 'EQUIP-DETAIL');
        } else {
          const hw = W * 0.47, hl = D * 0.47, arc = arcK;
          for (const sx of [-1, 1]) a.tube([[cx + sx * hw, cy - hl, z0 + 8], [cx + sx * hw, cy + hl, z0 + 8]], [rb, rb], 5);
          for (const sy of [-1, 1]) a.tube([[cx - hw, cy + sy * hl, z0 + 8], [cx + hw, cy + sy * hl, z0 + 8]], [rb, rb], 5);
          for (let k = 0; k < 4; k++) { const y = cy - hl + (2 * hl * k) / 3, pts = []; for (let j = 0; j <= 8; j++) { const t = (j / 8) * m.PI; pts.push([cx - m.cos(t) * hw, y, z0 + 8 + m.sin(t) * hz * arc]); } a.tube(pts, pts.map(() => rb * 0.8), 4); }
          for (let j = 1; j < 8; j += 2) { const t = (j / 8) * m.PI; a.tube([[cx - m.cos(t) * hw, cy - hl, z0 + 8 + m.sin(t) * hz * arc], [cx - m.cos(t) * hw, cy + hl, z0 + 8 + m.sin(t) * hz * arc]], [rb * 0.6, rb * 0.6], 4); }
          for (let k = 1; k < 7; k++) { const f = k / 7; a.tube([[cx - hw, cy - hl + 2 * hl * f, z0 + 8], [cx - hw, cy - hl + 2 * hl * f, z0 + 18]], [2, 2], 3); }
          for (const sy of [-1, 1]) { a.tube([[cx, cy + sy * hl, z0 + 8 + hz * 0.3], [cx, cy + sy * hl * 0.45, z0 + 8 + hz * 0.38], [cx, cy + sy * hl * 0.3, z0 + 8 + hz * 0.38]], [hz * 0.26, hz * 0.12, hz * 0.08], 10); }
          a.ell(cx, cy, z0 + 8 + hz * 0.25, 40, 50, 50, 8, 5); a.box(cx + hw - 4, cy - hl * 0.3, z0 + 8, cx + hw + 4, cy + hl * 0.3, z0 + 22);
          if (n > 1 && s < n - 1) for (const sx of [-1, 1]) a.tube([[cx + sx * hw, cy - hl, z0 + 8], [cx + sx * hw, cy - hl, z0 + ph + 8]], [4, 4], 4);
          a.rect(cx - hw, cy - hl, cx + hw, cy + hl); for (let k = 1; k < 4; k++) a.line(cx - hw, cy - hl + 2 * hl * k / 4, cx + hw, cy - hl + 2 * hl * k / 4, 'EQUIP-DETAIL');
        }
      }
      const tz = Z1 - 6 - (v.kind === 'hive' ? ph * 0.02 : 0);
      a.tube([[cx, cy, tz], [cx + W * 0.12, cy, tz + 6], [cx + W * 0.08, cy + D * 0.1, tz + 6]], [4, 4, 4], 4); ring3(a, cx + W * 0.1, cy + D * 0.04, tz + 6, W * 0.06, 4, 10, 'z');
      a.log('Added the ' + (v.kind === 'hive' ? 'hoop and rib frame, netted dome, top funnel' : 'base rails, arched hoops, mesh lines, end funnels, escape slot') + ', bait bag and rope bridle' + (n > 1 ? ' for each of the ' + n + ' stacked pots' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic harbour mobile crane',
    desc: (v) => `${v.kindText} harbour crane, ${v.cap} t class: a ${v.rail ? 'portal base on four rail bogies with a rail track' : 'wheeled chassis with four outriggers'}, a slewing ring, a turret with an operator cab with windows, an A-frame with a luffing boom of twin tubes, a counterweight box, hoist ropes and a hook block.`,
    vs: [['wheeled, 20 t', 156, 288, 240, 0, { kindText: 'Wheeled', cap: 20, rail: false }], ['rail-mounted, 40 t', 204, 360, 330, 0, { kindText: 'Rail-mounted', cap: 40, rail: true }], ['rail-mounted, 80 t', 252, 450, 420, 0, { kindText: 'Rail-mounted', cap: 80, rail: true }], ['rail-mounted, 140 t', 312, 570, 520, 0, { kindText: 'Rail-mounted', cap: 140, rail: true }]],
    build: (a0, v) => {
      const f = (a0.W / 3962) * 5, a = sc(a0, f);
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, by = YB - D * 0.42, bz = Z0 + H * 0.12, pt = Z0 + H * (v.rail ? 0.36 : 0.22);
      if (v.rail) {
        for (const s of [-1, 1]) { a.box(cx + s * W * 0.4 - 8 * f, YF + D * 0.04, Z0, cx + s * W * 0.4 + 8 * f, YB - D * 0.02, Z0 + 8 * f); for (const y of [by - D * 0.2, by + D * 0.2]) { a.xcyl(cx + s * W * 0.4 - 10 * f, cx + s * W * 0.4 + 10 * f, y, Z0 + 20 * f, 20, 10); a.box(cx + s * W * 0.4 - 16 * f, y - 40 * f, Z0 + 20 * f, cx + s * W * 0.4 + 16 * f, y + 40 * f, Z0 + H * 0.12); } a.tube([[cx + s * W * 0.4, by - D * 0.2, bz], [cx + s * W * 0.36, by - D * 0.17, pt]], [12, 12], 6); a.tube([[cx + s * W * 0.4, by + D * 0.2, bz], [cx + s * W * 0.36, by + D * 0.17, pt]], [12, 12], 6); }
        for (const y of [by - D * 0.19, by + D * 0.19]) a.tube([[cx - W * 0.4, y, pt], [cx + W * 0.4, y, pt]], [16, 16], 8); for (const s of [-1, 1]) a.tube([[cx + s * W * 0.37, by - D * 0.19, pt], [cx + s * W * 0.37, by + D * 0.19, pt]], [16, 16], 8);
        a.rect(cx - W * 0.4 - 8 * f, YF + D * 0.04, cx - W * 0.4 + 8 * f, YB - D * 0.02, 'EQUIP-DETAIL'); a.rect(cx + W * 0.4 - 8 * f, YF + D * 0.04, cx + W * 0.4 + 8 * f, YB - D * 0.02, 'EQUIP-DETAIL');
      } else {
        a.box(cx - W * 0.3, by - D * 0.28, Z0 + H * 0.1, cx + W * 0.3, by + D * 0.28, pt); for (const s of [-1, 1]) for (const t of [-1, 1]) { const x = cx + s * W * 0.28, y = by + t * D * 0.2; a.xcyl(x - 12 * f, x + 12 * f, y, Z0 + H * 0.1, H * 0.1, 14); a.tube([[x, y + t * 10, Z0 + H * 0.16], [cx + s * W * 0.46, y + t * D * 0.12, Z0 + H * 0.1], [cx + s * W * 0.46, y + t * D * 0.12, Z0]], [14, 12, 12], 6); a.box(cx + s * W * 0.46 - 30 * f, y + t * D * 0.12 - 30 * f, Z0, cx + s * W * 0.46 + 30 * f, y + t * D * 0.12 + 30 * f, Z0 + 10 * f); }
        a.rect(cx - W * 0.3, by - D * 0.28, cx + W * 0.3, by + D * 0.28);
      }
      a.cyl(cx, by, pt, pt + H * 0.04, W * 0.2, 18); a.circ(cx, by, W * 0.2, 'EQUIP-DETAIL');
      const tz = pt + H * 0.04, th = H * 0.24;
      sup(a, [{ y: by - D * 0.16, x: cx, rx: W * 0.16, z0: tz, z1: tz + th * 0.9 }, { y: by - D * 0.12, x: cx, rx: W * 0.2, z0: tz, z1: tz + th }, { y: by + D * 0.2, x: cx, rx: W * 0.2, z0: tz, z1: tz + th }, { y: by + D * 0.22, x: cx, rx: W * 0.16, z0: tz, z1: tz + th * 0.9 }], { seg: 12, n: 5 });
      a.box(cx - W * 0.22, by - D * 0.1, tz + th * 0.2, cx - W * 0.2 - 4 * f, by + D * 0.15, tz + th * 0.8);
      sup(a, [{ y: by - D * 0.17, x: cx + W * 0.28, rx: W * 0.08, z0: tz + th * 0.35, z1: tz + th * 1.5 }, { y: by - D * 0.15, x: cx + W * 0.28, rx: W * 0.1, z0: tz + th * 0.35, z1: tz + th * 1.6 }, { y: by - D * 0.03, x: cx + W * 0.28, rx: W * 0.1, z0: tz + th * 0.35, z1: tz + th * 1.6 }, { y: by - D * 0.01, x: cx + W * 0.28, rx: W * 0.08, z0: tz + th * 0.35, z1: tz + th * 1.5 }], { seg: 10, n: 5 });
      for (let k = 0; k < 2; k++) a.box(cx + W * 0.2 + k * W * 0.16 - 2 * f, by - D * 0.16, tz + th * 0.9, cx + W * 0.2 + k * W * 0.16 + 2 * f, by - D * 0.04, tz + th * 1.4);
      a.box(cx - W * 0.2, by + D * 0.2, tz + th * 0.1, cx + W * 0.2, by + D * 0.38, tz + th * 0.9); a.rect(cx - W * 0.2, by + D * 0.2, cx + W * 0.2, by + D * 0.38, 'EQUIP-DETAIL');
      const hy = by - D * 0.05, hz = tz + th * 0.7, tipY = YF + D * 0.05, tipZ = Z1 - H * 0.12, ax = tz + th, aTop = Z1 - H * 0.02, ay = by + D * 0.12;
      for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.12, hy, hz], [cx + s * W * 0.08, (hy + tipY) / 2, (hz + tipZ) / 2 + H * 0.03], [cx + s * W * 0.06, tipY, tipZ]], [18, 14, 12], 8); a.tube([[cx + s * W * 0.14, hy + D * 0.1, tz + th], [cx + s * W * 0.07, ay, aTop]], [12, 10], 6); a.tube([[cx + s * W * 0.07, ay, aTop], [cx + s * W * 0.06, tipY, tipZ]], [3, 3], 4); }
      a.tube([[cx - W * 0.06, tipY, tipZ], [cx + W * 0.06, tipY, tipZ]], [14, 14], 6); a.xcyl(cx - W * 0.05, cx + W * 0.05, tipY, tipZ, 30 * f, 12);
      a.tube([[cx, tipY + 2, tipZ - 20 * f], [cx, tipY + 2, Z0 + H * 0.4]], [3, 3], 4); a.box(cx - 40 * f, tipY - 30 * f, Z0 + H * 0.34, cx + 40 * f, tipY + 30 * f, Z0 + H * 0.4); a.ell(cx, tipY, Z0 + H * 0.33, 14, 14, 30, 8, 5);
      a.line(cx, by, cx, tipY, 'EQUIP-DETAIL');
      a.log('Added the ' + (v.rail ? 'portal base with rail bogies and track' : 'chassis with outriggers') + ', slewing ring, turret with cab, A-frame, luffing boom, counterweight, hoist ropes and hook block (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic seawall stair flight',
    desc: (v) => `Concrete seawall stair flight, ${v.rise} ft high: ${v.steps} steps with nosings and a wide landing, a vertical wall face with two recessed mooring rings and a ladder recess, a parapet cap with a curved recurve lip and a pipe handrail on posts down the stair side.`,
    vs: [['6 ft rise', 60, 124, 80, 0, { rise: 6, steps: 10 }], ['9 ft rise', 60, 180, 116, 0, { rise: 9, steps: 15 }], ['12 ft rise', 72, 240, 152, 0, { rise: 12, steps: 20 }], ['16 ft rise', 84, 320, 200, 0, { rise: 16, steps: 26 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, n = v.steps, run = D * 0.9 / n, wl = D * 0.1, rs = (H - H * 0.18) / n, sw = W * 0.74;
      a.box(X0, YB - wl, Z0, X1, YB, Z1 - H * 0.12);
      for (let k = 0; k < n; k++) { const y1 = YF + run * (k + 1) + 0, z1 = Z0 + rs * (n - k) * 0 + rs * (k + 1); a.box(X0 + (W - sw), YB - wl - 0 - run * (n - k - 1) * 0 - 0, Z0, X1, YB - wl, Z0 + 1); void y1; void z1; }
      for (let k = 0; k < n; k++) { const yy = YB - wl - run * k; a.box(X0 + (W - sw), yy - run, Z0, X1, yy, Z0 + rs * (n - k)); a.box(X0 + (W - sw), yy - run - 8, Z0 + rs * (n - k) - 20, X1, yy - run + 4, Z0 + rs * (n - k)); }
      a.box(X0, YF, Z0, X0 + (W - sw), YB - wl, Z0 + H * 0.06);
      prismX(a, [[YB - wl - 20, Z1 - H * 0.12], [YB + 0, Z1 - H * 0.12], [YB, Z1 - H * 0.04], [YB - wl * 0.6, Z1], [YB - wl - 20, Z1]], X0, X1);
      a.box(X0, YB - wl - 30, Z1 - H * 0.12, X1, YB - wl, Z1 - H * 0.04);
      for (const s of [-0.3, 0.3]) { a.box(cx + s * W - 40, YB - wl - 10, Z0 + H * 0.5, cx + s * W + 40, YB - wl + 4, Z0 + H * 0.62); ring3(a, cx + s * W, YB - wl - 14, Z0 + H * 0.56, 28, 6, 12, 'y'); }
      a.box(X0 + 4, YB - wl - 6, Z0 + H * 0.1, X0 + (W - sw) - 8, YB - wl + 2, Z1 - H * 0.2); for (let k = 0; k < 10; k++) a.xcyl(X0 + 12, X0 + (W - sw) - 14, YB - wl - 10, Z0 + H * (0.14 + 0.07 * k), 4, 4);
      const rx = X1 - 20; for (let k = 0; k <= n; k += 2) { const yy = YB - wl - run * k + 0, zz = Z0 + rs * (n - k) + (k === n ? 0 : 0); void yy; void zz; }
      const pts = []; for (let k = 0; k <= n; k += 1) pts.push([rx, YB - wl - run * k - run * 0.5, Z0 + rs * (n - k) + H * 0.12]); a.tube(pts, pts.map(() => 9), 6);
      for (let k = 0; k <= n; k += 3) { const y = YB - wl - run * k - run * 0.5, z = Z0 + rs * (n - k); a.tube([[rx, y, z], [rx, y, z + H * 0.12]], [7, 7], 5); }
      a.rect(X0, YF, X1, YB); a.rect(X0, YB - wl, X1, YB, 'EQUIP-DETAIL'); for (let k = 1; k < n; k++) a.line(X0 + (W - sw), YB - wl - run * k, X1, YB - wl - run * k, 'EQUIP-DETAIL');
      a.log('Added the ' + n + ' steps with nosings, landing, wall face with mooring rings and ladder recess, curved parapet cap and the pipe handrail (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic signal flagstaff',
    desc: (v) => `Harbour signal flagstaff, ${v.ft} ft: a tapered mast on a base plate with a collar${v.yard ? ', a cross yardarm with halyard blocks and a signal flag line' : ''}${v.stays ? ', two back stays to ground anchors with turnbuckles' : ''}, a truck ball at the top, a halyard with a cleat at the foot and a small gaff.`,
    vs: [['12 ft mast', 48, 48, 144, 0, { ft: 12, yard: false, stays: false }], ['18 ft mast with yard', 72, 60, 216, 0, { ft: 18, yard: true, stays: false }], ['25 ft mast with yard and stays', 150, 150, 300, 0, { ft: 25, yard: true, stays: true }], ['35 ft mast with yard and stays', 210, 210, 420, 0, { ft: 35, yard: true, stays: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = m.min(W, D) * (v.stays ? 0.04 : 0.09), ps = v.stays ? 12 : 8;
      a.cyl(cx, cy, Z0, Z0 + H * 0.02, R * 3, 14); a.cone(cx, cy, Z0 + H * 0.02, Z0 + H * 0.08, R * 1.8, R * 1.2, 14); a.cyl(cx, cy, Z0 + H * 0.08, Z0 + H * 0.1, R * 1.5, 14);
      a.tube([[cx, cy, Z0 + H * 0.1], [cx, cy, Z0 + H * 0.5], [cx, cy, Z1 - H * 0.04]], [R, R * 0.75, R * 0.45], 12); a.ell(cx, cy, Z1 - H * 0.02, R * 0.8, R * 0.8, R * 0.8, 10, 6);
      a.cyl(cx, cy, Z1 - H * 0.05, Z1 - H * 0.04, R * 1.2, 10); a.cyl(cx, cy, Z0 + H * 0.5, Z0 + H * 0.52, R * 1.1, 10);
      const gz = Z1 - H * 0.22; a.tube([[cx, cy - R * 0.5, Z0 + H * 0.62], [cx, cy - R * 0.5 - H * 0.12, gz + H * 0.04]], [R * 0.3, R * 0.25], 6);
      if (v.yard) { const yz = Z1 - H * 0.12, yl = H * 0.14; a.tube([[cx - yl, cy, yz], [cx + yl, cy, yz]], [R * 0.3, R * 0.3], 6); for (const s of [-1, 1]) a.ell(cx + s * yl, cy, yz, R * 0.4, R * 0.4, R * 0.4, 6, 4); for (const s of [-1, 1]) a.tube([[cx + s * yl * 0.6, cy, yz], [cx + s * yl * 0.6, cy + R * 0.4, yz - H * 0.15]], [2, 2], 3); a.box(cx - yl * 0.6, cy + R * 0.6, yz - H * 0.15, cx - yl * 0.2, cy + R * 0.6 + 3, yz - H * 0.07); }
      a.tube([[cx + R * 0.5, cy, Z0 + H * 0.1 + 30], [cx + R * 0.5, cy, Z1 - H * 0.2]], [2, 2], 3); a.box(cx + R * 0.6, cy - 12, Z0 + H * 0.16, cx + R * 2.4, cy + 12, Z0 + H * 0.16 + 24);
      if (v.stays) for (const s of [-1, 1]) { const ax = cx + s * W * 0.4, ay = cy + D * 0.4; a.tube([[cx, cy, Z1 - H * 0.35], [ax, ay, Z0 + 20]], [4, 4], 4); a.cyl(ax, ay, Z0, Z0 + 20, 20, 8); a.circ(ax, ay, 20, 'EQUIP-DETAIL'); a.line(cx, cy, ax, ay, 'EQUIP-DETAIL'); }
      for (const s of [-1, 1]) a.tube([[cx + s * R * 0.9, cy + R * 0.4, Z1 - H * 0.06], [cx + s * R * 1.6, cy + R * 0.9, Z0 + H * 0.3], [cx + s * R * 1.8, cy + R * 1.0, Z0 + H * 0.17]], [2.5, 2.5, 2.5], 4);
      for (let k = 0; k < 4; k++) { const t = (k / 4) * TAU + 0.4; a.cyl(cx + m.cos(t) * R * 2.3, cy + m.sin(t) * R * 2.3, Z0 + H * 0.02, Z0 + H * 0.035, R * 0.28, 8); }
      a.ell(cx + R * 0.5, cy + R * 0.3, Z0 + H * 0.22, R * 0.5, R * 0.5, R * 0.9, 8, 5); ring3(a, cx, cy, Z0 + H * 0.5 + 6, R * 1.15, 2.5, 12, 'z'); ring3(a, cx, cy, Z1 - H * 0.08, R * 0.55, 2.5, 12, 'z');
      a.circ(cx, cy, R * 3); a.circ(cx, cy, R, 'EQUIP-DETAIL');
      a.log('Added the base plate and collar, tapered mast, truck ball, halyard with cleat and gaff' + (v.yard ? ', yardarm with blocks' : '') + (v.stays ? ', back stays to ground anchors' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/harbour', title: 'Generic dock storage box',
    desc: (v) => `Marina dock storage box, ${v.len} in long: a moulded body with a ribbed front, a hinged lid with a lip and two gas struts, two stainless hinges, a hasp with a padlock eye, rope handles at both ends, ${v.vent ? 'two louvred vents, ' : ''}and four moulded feet.`,
    vs: [['36 in', 36, 20, 22, 0, { len: 36, vent: false }], ['48 in', 48, 22, 24, 0, { len: 48, vent: false }], ['60 in with vents', 60, 24, 26, 0, { len: 60, vent: true }], ['72 in with vents', 72, 26, 28, 0, { len: 72, vent: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, bh = H * 0.74, ft = H * 0.06;
      for (const [x, y] of [[X0 + 20, YF + 20], [X1 - 20, YF + 20], [X0 + 20, YB - 20], [X1 - 20, YB - 20]]) a.box(x - 18, y - 18, Z0, x + 18, y + 18, Z0 + ft);
      sup(a, [{ y: YF + 6, x: cx, rx: W * 0.47, z0: Z0 + ft, z1: Z0 + bh }, { y: YF + D * 0.1, x: cx, rx: W * 0.5, z0: Z0 + ft, z1: Z0 + bh }, { y: YB - D * 0.1, x: cx, rx: W * 0.5, z0: Z0 + ft, z1: Z0 + bh }, { y: YB - 6, x: cx, rx: W * 0.47, z0: Z0 + ft, z1: Z0 + bh }], { seg: 12, n: 8 });
      for (let k = 0; k < 5; k++) { const x = X0 + W * (0.14 + 0.18 * k); a.box(x - 8, YF, Z0 + ft + 20, x + 8, YF + 8, Z0 + bh - 20); }
      prismY(a, [[X0 + 4, Z0 + bh], [X1 - 4, Z0 + bh], [X1 - 14, Z1 - 20], [X1 - 40, Z1], [X0 + 40, Z1], [X0 + 14, Z1 - 20]], YF + 2, YB - 2);
      a.box(X0 + 2, YF - 6, Z0 + bh - 24, X1 - 2, YF + 8, Z0 + bh + 8);
      for (const s of [-0.3, 0.3]) { a.box(cx + s * W - 22, YB - 6, Z0 + bh - 20, cx + s * W + 22, YB + 0, Z0 + bh + 30); a.xcyl(cx + s * W - 22, cx + s * W + 22, YB - 3, Z0 + bh + 4, 6, 6); }
      a.box(cx - 18, YF - 12, Z0 + bh - 60, cx + 18, YF - 2, Z0 + bh + 10); a.ycyl(YF - 20, YF - 12, cx, Z0 + bh - 14, 8, 6);
      for (const s of [-1, 1]) { a.tube([[cx + s * (W / 2 - 4), YF + D * 0.4, Z0 + bh * 0.62], [cx + s * (W / 2 + 0), YF + D * 0.5, Z0 + bh * 0.7], [cx + s * (W / 2 - 4), YF + D * 0.6, Z0 + bh * 0.62]].map(([x, y, z]) => [m.min(m.max(x, X0 + 2), X1 - 2), y, z]), [6, 6, 6], 5); a.tube([[cx + s * W * 0.42, YB - 40, Z0 + bh + 6], [cx + s * W * 0.38, YB - 90, Z1 - 60]], [4, 4], 4); }
      if (v.vent) for (const s of [-1, 1]) for (let k = 0; k < 4; k++) a.box(cx + s * W * 0.3 - 40, YF - 2, Z0 + bh * 0.5 + k * 22, cx + s * W * 0.3 + 40, YF + 6, Z0 + bh * 0.5 + k * 22 + 8);
      for (let k = 0; k < 6; k++) { const x = X0 + W * (0.12 + 0.152 * k); a.box(x - 6, YF + 6, Z0 + bh, x + 6, YB - 6, Z1 - 4); }
      for (let k = 0; k < 8; k++) { const x = X0 + W * (0.1 + 0.115 * k); a.cyl(x, YF - 2, Z0 + bh + 12, Z0 + bh + 18, 5, 6); }
      for (const s of [-1, 1]) { a.cyl(cx + s * W * 0.45, YF + D * 0.2, Z0 + bh * 0.2, Z0 + bh * 0.26, 9, 8); a.box(cx + s * (W / 2) - (s > 0 ? 4 : -2), YF + D * 0.3, Z0 + bh * 0.3, cx + s * (W / 2) + (s > 0 ? 2 : -4), YF + D * 0.7, Z0 + bh * 0.55); }
      a.rect(X0, YF, X1, YB); a.rect(X0 + 40, YF + 20, X1 - 40, YB - 20, 'EQUIP-DETAIL'); for (const s of [-0.3, 0.3]) a.rect(cx + s * W - 22, YB - 6, cx + s * W + 22, YB, 'EQUIP-DETAIL');
      a.log('Added the moulded body with ribs and feet, the lid with lip, hinges, gas struts, hasp, rope handles' + (v.vent ? ' and louvred vents' : '') + ' (plan and 3D).');
    } }),

  // ===================================================== offshore =====================================================
  fam({ cat: 'marine/offshore', title: 'Generic blowout preventer stack',
    desc: (v) => `${v.kindText} blowout preventer stack with ${v.rams} ram preventer${v.rams > 1 ? 's' : ''}${v.ann ? ' and ' + v.ann + ' annular' + (v.ann > 1 ? 's' : '') : ''}: a bottom connector flange, ram bodies with bonnets either side, choke and kill lines with valves${v.sub ? ', a four-post guide frame with ring beams' : ''}${v.lmrp ? ', a lower riser package with a flex joint and two control pods' : ''}.`,
    vs: [['surface stack, 2 rams', 96, 96, 200, 0, { kindText: 'Surface', rams: 2, ann: 0, sub: false, lmrp: false }], ['surface stack, 3 rams and annular', 108, 108, 260, 0, { kindText: 'Surface', rams: 3, ann: 1, sub: false, lmrp: false }], ['subsea, 3 rams and annular', 132, 132, 330, 0, { kindText: 'Subsea', rams: 3, ann: 1, sub: true, lmrp: false }], ['subsea, 4 rams and annular, with riser package', 156, 156, 480, 0, { kindText: 'Subsea', rams: 4, ann: 1, sub: true, lmrp: true }], ['subsea, 5 rams and 2 annulars, with riser package', 168, 168, 560, 0, { kindText: 'Subsea', rams: 5, ann: 2, sub: true, lmrp: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, avail = H * (v.lmrp ? 0.5 : 0.84) - H * (v.sub ? 0.06 : 0.03), rh = avail / (v.rams + 1.6 * v.ann), gap = H * 0.008, base = Z0 + (v.sub ? H * 0.06 : H * 0.03);
      a.cyl(cx, cy, Z0, base, W * 0.3, 20); a.cyl(cx, cy, Z0 + (v.sub ? H * 0.02 : 0), base + 2, W * 0.34, 20); a.circ(cx, cy, W * 0.3);
      let z = base;
      for (let k = 0; k < v.rams; k++) {
        a.cyl(cx, cy, z, z + gap, W * 0.27, 18); z += gap;
        a.box(cx - W * 0.2, cy - D * 0.17, z, cx + W * 0.2, cy + D * 0.17, z + rh - gap);
        for (const s of [-1, 1]) { a.xcyl(cx + s * W * 0.2, cx + s * W * 0.37, cy, z + (rh - gap) / 2, rh * 0.34, 14); a.xcyl(cx + s * W * 0.37, cx + s * W * 0.4, cy, z + (rh - gap) / 2, rh * 0.4, 14); a.cyl(cx + s * W * 0.4 + s * 6, cy, z + (rh - gap) / 2 - rh * 0.05, z + (rh - gap) / 2 + rh * 0.05, rh * 0.06, 6); }
        z += rh - gap;
      }
      for (let k = 0; k < v.ann; k++) { a.cyl(cx, cy, z, z + gap, W * 0.27, 18); z += gap; const ah = rh * 1.6 - gap; a.cyl(cx, cy, z, z + ah * 0.78, W * 0.23, 20); a.cone(cx, cy, z + ah * 0.78, z + ah, W * 0.23, W * 0.14, 20); for (let j = 0; j < 8; j++) { const t = (j / 8) * TAU; a.cyl(cx + m.cos(t) * W * 0.25, cy + m.sin(t) * W * 0.25, z, z + ah * 0.1, W * 0.01, 5); } z += ah; }
      const top = z;
      for (const s of [-1, 1]) { const x = cx + s * W * 0.3, y = cy - D * 0.27; a.tube([[x, y, Z0 + H * 0.02], [x, y, top - rh * 0.4]], [W * 0.028, W * 0.028], 8); for (let k = 0; k < 3; k++) { const vz = Z0 + H * 0.02 + (top - H * 0.02 - Z0 - rh * 0.4) * (0.2 + 0.3 * k); a.box(x - W * 0.04, y - W * 0.04, vz, x + W * 0.04, y + W * 0.04, vz + W * 0.1); a.tube([[x, y - W * 0.04, vz + W * 0.05], [x, y - W * 0.14, vz + W * 0.05]], [W * 0.012, W * 0.012], 5); ring3(a, x, y - W * 0.15, vz + W * 0.05, W * 0.04, W * 0.007, 10, 'y'); } a.circ(x, y, W * 0.028, 'EQUIP-DETAIL'); }
      let tz = top;
      if (v.lmrp) {
        a.cyl(cx, cy, tz, tz + H * 0.02, W * 0.3, 18); tz += H * 0.02; a.cone(cx, cy, tz, tz + H * 0.07, W * 0.24, W * 0.12, 16); tz += H * 0.07;
        a.tube([[cx, cy, tz], [cx, cy, tz + H * 0.04]], [W * 0.1, W * 0.12], 12); tz += H * 0.04; a.cyl(cx, cy, tz, tz + H * 0.015, W * 0.26, 18); tz += H * 0.015; a.cyl(cx, cy, tz, Z1, W * 0.12, 14);
        for (const s of [-1, 1]) a.box(cx + s * W * 0.3 - W * 0.07, cy + D * 0.05, top - rh * 0.1, cx + s * W * 0.3 + W * 0.07, cy + D * 0.3, top + H * 0.08);
      } else if (v.sub) { a.cyl(cx, cy, top, top + H * 0.02, W * 0.26, 18); a.cyl(cx, cy, top + H * 0.02, top + H * 0.06, W * 0.1, 14); }
      else { a.cyl(cx, cy, top, top + H * 0.02, W * 0.26, 18); a.cyl(cx, cy, top + H * 0.02, Z1, W * 0.14, 14); }
      if (v.sub) { const fz = [Z0 + H * 0.02, top * 0.5 + Z0 * 0.5, top - rh * 0.2]; for (const sx of [-1, 1]) for (const sy of [-1, 1]) a.tube([[cx + sx * W * 0.46, cy + sy * D * 0.46, Z0], [cx + sx * W * 0.46, cy + sy * D * 0.46, top + (v.lmrp ? H * 0.09 : 0)]], [W * 0.02, W * 0.02], 6); for (const z2 of fz) { a.tube([[cx - W * 0.46, cy - D * 0.46, z2], [cx + W * 0.46, cy - D * 0.46, z2], [cx + W * 0.46, cy + D * 0.46, z2], [cx - W * 0.46, cy + D * 0.46, z2], [cx - W * 0.46, cy - D * 0.46, z2]], [W * 0.015, W * 0.015, W * 0.015, W * 0.015, W * 0.015], 5); } a.rect(cx - W * 0.48, cy - D * 0.48, cx + W * 0.48, cy + D * 0.48); a.rect(cx - W * 0.4, cy - D * 0.17, cx + W * 0.4, cy + D * 0.17, 'EQUIP-DETAIL'); }
      else { a.rect(cx - W * 0.4, cy - D * 0.27, cx + W * 0.4, cy + D * 0.2); a.rect(cx - W * 0.2, cy - D * 0.17, cx + W * 0.2, cy + D * 0.17, 'EQUIP-DETAIL'); }
      a.circ(cx, cy, W * 0.3, 'EQUIP-DETAIL');
      a.log('Added the connector flange, ' + v.rams + ' ram bodies with bonnets' + (v.ann ? ', ' + v.ann + ' annular(s)' : '') + ', choke and kill lines with valves' + (v.sub ? ', guide frame' : '') + (v.lmrp ? ', flex joint, riser adapter and two pods' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic tidal stream turbine',
    desc: (v) => `Seabed tidal stream turbine, ${v.dr} ft rotor${v.twin ? 's on a cross beam' : ''}: a three-leg gravity base frame with concrete ballast blocks, a ${v.twin ? 'twin-nacelle' : 'single'} tower, a streamlined nacelle with a hub cone and ${v.blades} tapered blades${v.twin ? ' on each rotor' : ''}, and a lifting padeye on the frame.`,
    vs: [['10 ft rotor, two blades', 160, 190, 230, 0, { dr: 10, blades: 2, twin: false }], ['16 ft rotor, three blades', 250, 280, 330, 0, { dr: 16, blades: 3, twin: false }], ['25 ft rotor, three blades', 380, 420, 500, 0, { dr: 25, blades: 3, twin: false }], ['40 ft rotor, three blades', 600, 640, 760, 0, { dr: 40, blades: 3, twin: false }], ['twin 25 ft rotors, three blades', 700, 460, 500, 0, { dr: 25, blades: 3, twin: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = (v.dr * 12 * I) / 2, hub = Z0 + H * 0.6, ry = YF + D * 0.12, bx = v.twin ? [cx - W * 0.25, cx + W * 0.25] : [cx];
      const bw = D * 0.42, bt = H * 0.05;
      for (const [px, py] of [[0, -1], [0.87, 0.5], [-0.87, 0.5]]) { const x = cx + px * W * 0.38, y = YF + D * 0.42 + py * D * 0.34; a.box(x - W * 0.07, y - W * 0.07, Z0, x + W * 0.07, y + W * 0.07, Z0 + bt * 1.4); a.tube([[x, y, Z0 + bt], [cx, YF + D * 0.42, Z0 + H * 0.2]], [W * 0.018, W * 0.018], 6); a.tube([[x, y, Z0 + bt], [cx + (px * 0.4) * W * 0.38, YF + D * 0.42 + py * 0.4 * D * 0.34, Z0 + H * 0.07]], [W * 0.012, W * 0.012], 5); }
      a.tube([[cx - W * 0.38, cy + D * 0.42, Z0 + bt], [cx + W * 0.38, cy + D * 0.42, Z0 + bt]], [W * 0.012, W * 0.012], 5); a.tube([[cx - W * 0.38, cy + D * 0.42, Z0 + bt], [cx, cy - D * 0.26, Z0 + bt]], [W * 0.012, W * 0.012], 5); a.tube([[cx + W * 0.38, cy + D * 0.42, Z0 + bt], [cx, cy - D * 0.26, Z0 + bt]], [W * 0.012, W * 0.012], 5);
      a.box(cx - W * 0.04, YF + D * 0.42 - W * 0.04, Z0 + H * 0.2, cx + W * 0.04, YF + D * 0.42 + W * 0.04, Z0 + H * 0.24); a.ycyl(YF + D * 0.42 - W * 0.03, YF + D * 0.42 + W * 0.03, cx, Z0 + H * 0.23, W * 0.03, 8);
      const py = YF + D * 0.42, pr = W * (v.twin ? 0.022 : 0.04);
      if (v.twin) { a.tube([[cx, py, Z0 + H * 0.2], [cx, py, hub - H * 0.06]], [pr, pr], 10); a.tube([[cx - W * 0.27, py, hub - H * 0.06], [cx + W * 0.27, py, hub - H * 0.06]], [pr * 0.9, pr * 0.9], 10); for (const x of bx) a.tube([[x, py, hub - H * 0.06], [x, py, hub - H * 0.02]], [pr * 0.9, pr * 0.9], 8); }
      else a.tube([[cx, py, Z0 + H * 0.2], [cx, py, hub - H * 0.04]], [pr * 1.1, pr * 0.9], 10);
      for (const x of bx) {
        sup(a, [{ y: ry + D * 0.08, x, rx: R * 0.1, z0: hub - R * 0.1, z1: hub + R * 0.1 }, { y: ry + D * 0.2, x, rx: R * 0.15, z0: hub - R * 0.15, z1: hub + R * 0.15 }, { y: ry + D * 0.4, x, rx: R * 0.15, z0: hub - R * 0.15, z1: hub + R * 0.15 }, { y: ry + D * 0.5, x, rx: R * 0.1, z0: hub - R * 0.1, z1: hub + R * 0.1 }], { seg: 14, n: 2.4 });
        a.cone(x, ry, hub, hub, 1, 1, 4); a.tube([[x, ry + D * 0.08, hub], [x, ry + D * 0.02, hub], [x, ry - 20, hub]], [R * 0.1, R * 0.12, R * 0.04], 14); a.ell(x, ry - 10, hub, R * 0.1, R * 0.12, R * 0.1, 10, 6);
        for (let b = 0; b < v.blades; b++) { const t = (b / v.blades) * TAU + (v.blades === 2 ? m.PI / 2 : 0.5), ux = m.cos(t), uz = m.sin(t), vx = -uz, vz = ux, r0 = R * 0.12, r1 = R * 0.98, w0 = R * 0.14, w1 = R * 0.05; prismY(a, [[x + ux * r0 - vx * w0, hub + uz * r0 - vz * w0], [x + ux * r1 - vx * w1, hub + uz * r1 - vz * w1], [x + ux * r1 + vx * w1, hub + uz * r1 + vz * w1], [x + ux * r0 + vx * w0, hub + uz * r0 + vz * w0]], ry - R * 0.03, ry + R * 0.03); }
        a.circ(x, ry, R, 'EQUIP-DETAIL'); a.rect(x - R * 0.15, ry, x + R * 0.15, ry + D * 0.5, 'EQUIP');
      }
      a.rect(cx - W * 0.45, cy - D * 0.3, cx + W * 0.45, cy + D * 0.46, 'EQUIP-DETAIL');
      a.log('Added the three-leg gravity base with ballast blocks, tower' + (v.twin ? ' and cross beam' : '') + ', nacelle with hub cone and ' + v.blades + ' tapered blades on each rotor and the lifting padeye (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic wave energy point absorber',
    desc: (v) => `Wave energy point absorber, ${v.fd} ft float: a ring-shaped float with a conical nose sliding on a central spar, a power take-off housing and a beacon on top, a deep heave plate at the foot of the spar and three slack mooring lines to ballast clumps.`,
    vs: [['6 ft float', 144, 144, 300, 0, { fd: 6 }], ['10 ft float', 240, 240, 480, 0, { fd: 10 }], ['16 ft float', 384, 384, 720, 0, { fd: 16 }], ['24 ft float', 576, 576, 1000, 0, { fd: 24 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, fr = W * 0.27, sr = W * 0.022, fz = Z0 + H * 0.58;
      a.cyl(cx, cy, Z0 + H * 0.08, Z0 + H * 0.1, W * 0.2, 20); a.cyl(cx, cy, Z0 + H * 0.1, Z0 + H * 0.115, W * 0.04, 12);
      a.tube([[cx, cy, Z0 + H * 0.1], [cx, cy, Z1 - H * 0.06]], [sr, sr], 10);
      a.tube([[cx, cy, fz - H * 0.09], [cx, cy, fz - H * 0.05], [cx, cy, fz + H * 0.05], [cx, cy, fz + H * 0.09]], [fr * 0.5, fr, fr, fr * 0.4], 22);
      a.cone(cx, cy, fz - H * 0.15, fz - H * 0.09, fr * 0.2, fr * 0.5, 22); ring3(a, cx, cy, fz, fr * 1.0, H * 0.012, 20, 'z');
      a.cyl(cx, cy, fz + H * 0.09, fz + H * 0.15, fr * 0.2, 14); a.tube([[cx, cy, Z1 - H * 0.12], [cx, cy, Z1 - H * 0.02]], [W * 0.05, W * 0.04], 12); a.ell(cx, cy, Z1 - H * 0.02, W * 0.045, W * 0.045, W * 0.03, 10, 6);
      for (let k = 0; k < 3; k++) { const t = (k / 3) * TAU + 0.5, ex = cx + m.cos(t) * W * 0.44, ey = cy + m.sin(t) * D * 0.44; a.tube([[cx + m.cos(t) * fr, cy + m.sin(t) * fr, fz - H * 0.07], [(cx + ex) / 2 + m.cos(t) * W * 0.02, (cy + ey) / 2 + m.sin(t) * D * 0.02, Z0 + H * 0.3], [ex, ey, Z0 + H * 0.03]], [W * 0.005, W * 0.005, W * 0.005], 4); a.box(ex - W * 0.04, ey - W * 0.04, Z0, ex + W * 0.04, ey + W * 0.04, Z0 + H * 0.03); a.line(cx, cy, ex, ey, 'EQUIP-DETAIL'); a.circ(ex, ey, W * 0.04, 'EQUIP-DETAIL'); }
      a.circ(cx, cy, fr); a.circ(cx, cy, W * 0.2, 'EQUIP-DETAIL'); a.circ(cx, cy, fr * 0.2, 'EQUIP-DETAIL');
      a.log('Added the heave plate, central spar, ring float with conical nose, power take-off housing with beacon and the three mooring lines with ballast clumps (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic turbine boat landing',
    desc: (v) => `Boat landing for an offshore turbine foundation, ${v.ft} ft high: ${v.posts} vertical fender posts clad with rubber half-rounds, a rung ladder between the inner posts, a top platform with handrail, brace tubes and bolted brackets to the pile wall${v.davit ? ' and a swing davit with a hook' : ''}.`,
    vs: [['two posts, 20 ft', 96, 60, 240, 0, { ft: 20, posts: 2, davit: false }], ['two posts, 30 ft', 108, 66, 360, 0, { ft: 30, posts: 2, davit: false }], ['four posts, 30 ft', 168, 72, 360, 0, { ft: 30, posts: 4, davit: false }], ['four posts, 40 ft with davit', 180, 84, 480, 0, { ft: 40, posts: 4, davit: true }], ['four posts, 50 ft with davit', 216, 96, 600, 0, { ft: 50, posts: 4, davit: true }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, px = v.posts === 2 ? [-0.34, 0.34] : [-0.44, -0.16, 0.16, 0.44], pz = Z1 - H * 0.12, py = YF + D * 0.14, R = W * 0.02;
      a.box(X0, YB - 14, Z0 + H * 0.05, X1, YB, Z1 - H * 0.04);
      for (const f of px) { const x = cx + f * W; a.tube([[x, py, Z0], [x, py, Z1 - H * 0.04]], [R * 1.6, R * 1.6], 8); for (let k = 0; k < 6; k++) { const z = Z0 + H * 0.1 + k * H * 0.12; a.ycyl(py - R * 2.4, py - R * 1.4, x, z + H * 0.03, R * 1.2, 8); a.box(x - R * 1.7, py - R * 1.8, z, x + R * 1.7, py - R * 1.2, z + H * 0.06); } a.circ(x, py, R * 1.6); }
      for (const z of [Z0 + H * 0.12, Z0 + H * 0.4, Z0 + H * 0.7, pz - H * 0.05]) { a.tube([[cx + px[0] * W, py, z], [cx + px[px.length - 1] * W, py, z]], [R * 0.8, R * 0.8], 6); for (const f of [px[0], px[px.length - 1]]) a.tube([[cx + f * W, py, z], [cx + f * W, YB - 14, z]], [R * 0.8, R * 0.8], 6); }
      const l0 = v.posts === 2 ? cx - W * 0.12 : cx - W * 0.07, l1 = v.posts === 2 ? cx + W * 0.12 : cx + W * 0.07;
      for (const x of [l0, l1]) a.tube([[x, py + R * 3, Z0 + H * 0.1], [x, py + R * 3, pz]], [R * 0.7, R * 0.7], 6); for (let k = 0; k < 24; k++) a.xcyl(l0, l1, py + R * 3, Z0 + H * 0.12 + k * (pz - Z0 - H * 0.12) / 24, R * 0.35, 5);
      a.box(X0, YF + D * 0.04, pz, X1, YB - 14, pz + H * 0.015); for (let k = 1; k < 8; k++) a.line(X0 + (W * k) / 8, YF + D * 0.04, X0 + (W * k) / 8, YB - 14, 'EQUIP-DETAIL');
      a.tube([[X0 + R, YF + D * 0.04, pz + H * 0.015], [X0 + R, YF + D * 0.04, pz + H * 0.08], [X1 - R, YF + D * 0.04, pz + H * 0.08], [X1 - R, YF + D * 0.04, pz + H * 0.015]], [R * 0.5, R * 0.5, R * 0.5, R * 0.5], 5); for (const x of [X0 + R, X1 - R]) a.tube([[x, YF + D * 0.04, pz + H * 0.04], [x, YB - 14, pz + H * 0.08]], [R * 0.5, R * 0.5], 5);
      if (v.davit) { const dx = X1 - W * 0.08; a.tube([[dx, YB - D * 0.3, pz + H * 0.015], [dx, YB - D * 0.3, pz + H * 0.1], [dx - W * 0.1, YB - D * 0.3, pz + H * 0.12], [dx - W * 0.18, YB - D * 0.3, pz + H * 0.1]], [R * 0.9, R * 0.8, R * 0.6, R * 0.5], 8); a.tube([[dx - W * 0.18, YB - D * 0.3, pz + H * 0.1], [dx - W * 0.18, YB - D * 0.3, pz + H * 0.03]], [R * 0.2, R * 0.2], 4); ring3(a, dx - W * 0.18, YB - D * 0.3, pz + H * 0.02, R * 0.6, R * 0.2, 8, 'x'); }
      for (const z of [Z0 + H * 0.2, Z0 + H * 0.6]) for (const f of [-0.44, 0.44]) { a.box(cx + f * W - R * 1.5, YB - 40, z, cx + f * W + R * 1.5, YB - 14, z + H * 0.03); }
      a.rect(X0, YF + D * 0.04, X1, YB - 14, 'EQUIP-DETAIL'); a.rect(X0, YB - 14, X1, YB);
      a.log('Added the ' + v.posts + ' rubber-clad fender posts, ladder, top platform with handrail, braces and wall brackets' + (v.davit ? ', swing davit with hook' : '') + ' (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic drag embedment anchor',
    desc: (v) => `Drag embedment anchor, ${v.ft} ft long: a pair of broad flat flukes welded to a hollow sloping shank with a bend, stabiliser bars either side of the shank root, a padeye at the head for the chain shackle and a trip eye at the fluke tip, with a small shackle fitted at the padeye.`,
    vs: [['4 ft', 30, 48, 30, 0, { ft: 4 }], ['6 ft', 44, 72, 44, 0, { ft: 6 }], ['9 ft', 66, 108, 66, 0, { ft: 9 }], ['14 ft', 100, 168, 100, 0, { ft: 14 }], ['20 ft', 144, 240, 144, 0, { ft: 20 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, W, D, H } = a, th = H * 0.02, fl = D * 0.58, yt = YF + 10, yb = yt + fl;
      const plate = (p) => { const q = (z) => p.map(([x, y, zz]) => [x, y, zz + z]); const T = q(th), B = q(0); a.t.push([T[0], T[1], T[2]], [T[0], T[2], T[3]], [B[0], B[2], B[1]], [B[0], B[3], B[2]]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; a.t.push([B[i], B[j], T[j]], [B[i], T[j], T[i]]); } };
      for (const s of [-1, 1]) plate([[cx + s * W * 0.02, yt, Z0 + H * 0.02], [cx + s * W * 0.46, yt + fl * 0.12, Z0 + H * 0.05], [cx + s * W * 0.5, yb, Z0 + H * 0.3], [cx + s * W * 0.02, yb, Z0 + H * 0.34]].map(([x, y, z]) => [x, y, z - 0]));
      plate([[cx - W * 0.03, yt, Z0 + H * 0.01], [cx + W * 0.03, yt, Z0 + H * 0.01], [cx + W * 0.03, yb + 10, Z0 + H * 0.34], [cx - W * 0.03, yb + 10, Z0 + H * 0.34]]);
      a.tube([[cx, yb - fl * 0.3, Z0 + H * 0.22], [cx, yb, Z0 + H * 0.4], [cx, yb + D * 0.16, Z0 + H * 0.62], [cx, YB - D * 0.06, Z0 + H * 0.8], [cx, YB - D * 0.02, Z1 - H * 0.08]], [W * 0.06, W * 0.055, W * 0.05, W * 0.045, W * 0.04], 8);
      a.box(cx - W * 0.02, YB - D * 0.07, Z1 - H * 0.16, cx + W * 0.02, YB - D * 0.0, Z1 - H * 0.04); a.ycyl(YB - D * 0.07 - 2, YB - 2, cx, Z1 - H * 0.12, W * 0.02, 8);
      a.ycyl(YB - D * 0.1, YB - D * 0.0, cx, Z1 - H * 0.08, W * 0.04, 10);
      for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.02, yb + D * 0.02, Z0 + H * 0.44], [cx + s * W * 0.34, yb + D * 0.03, Z0 + H * 0.46]], [W * 0.03, W * 0.025], 6); a.box(cx + s * W * 0.34 - W * 0.02, yb - D * 0.02, Z0 + H * 0.38, cx + s * W * 0.34 + W * 0.02, yb + D * 0.07, Z0 + H * 0.5); }
      ring3(a, cx, yt + 20, Z0 + H * 0.05, W * 0.03, W * 0.008, 8, 'y');
      ring3(a, cx, YB - D * 0.04, Z1 - H * 0.07, W * 0.09, W * 0.012, 12, 'x');
      a.poly([[cx - W * 0.02, yt], [cx - W * 0.5, yb], [cx + W * 0.5, yb], [cx + W * 0.02, yt]]); a.line(cx, yt, cx, YB - 12, 'EQUIP-DETAIL'); a.line(cx - W * 0.34, yb + D * 0.03, cx + W * 0.34, yb + D * 0.03, 'EQUIP-DETAIL');
      a.log('Added the two flat flukes with centre rib, sloping hollow shank, stabiliser bars, padeye with shackle and the trip eye (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic turbine transition piece',
    desc: (v) => `Transition piece for a monopile, ${v.dia} ft diameter: a tubular body with a bottom skirt and a top bolted flange, a ring main platform with grating lines and handrail, two external ladders, a boat landing with two fender posts, two J-tube cable pipes with bell mouths, anode bands and an access door.`,
    vs: [['14 ft diameter', 216, 216, 780, 0, { dia: 14 }], ['16 ft diameter', 240, 240, 840, 0, { dia: 16 }], ['18 ft diameter', 264, 264, 900, 0, { dia: 18 }], ['20 ft diameter', 288, 288, 960, 0, { dia: 20 }], ['22 ft diameter', 312, 312, 1020, 0, { dia: 22 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = (v.dia * 12 * I) / 2, pz = Z0 + H * 0.68, tz = Z1;
      a.tube([[cx, cy, Z0], [cx, cy, Z0 + H * 0.08], [cx, cy, tz - H * 0.04]], [R * 1.12, R, R * 0.98], 28); a.cone(cx, cy, Z0, Z0 + H * 0.03, R * 1.18, R * 1.1, 28);
      a.cyl(cx, cy, tz - H * 0.04, tz, R * 1.1, 28); for (let k = 0; k < 24; k++) { const t = (k / 24) * TAU; a.cyl(cx + m.cos(t) * R * 1.0, cy + m.sin(t) * R * 1.0, tz, tz + H * 0.01, R * 0.025, 5); }
      for (const z of [Z0 + H * 0.2, Z0 + H * 0.34, Z0 + H * 0.48]) a.cyl(cx, cy, z, z + H * 0.012, R * 1.025, 26);
      const pr = R * 1.5; a.tube([[cx, cy, pz], [cx, cy, pz + H * 0.014]], [pr, pr], 28); for (let k = 0; k < 12; k++) { const t = (k / 12) * TAU; a.tube([[cx + m.cos(t) * R, cy + m.sin(t) * R, pz - H * 0.07], [cx + m.cos(t) * pr * 0.95, cy + m.sin(t) * pr * 0.95, pz]], [R * 0.025, R * 0.025], 4); }
      for (let k = 0; k < 24; k++) { const t = (k / 24) * TAU; a.tube([[cx + m.cos(t) * pr, cy + m.sin(t) * pr, pz + H * 0.014], [cx + m.cos(t) * pr, cy + m.sin(t) * pr, pz + H * 0.07]], [R * 0.02, R * 0.02], 4); }
      ring3(a, cx, cy, pz + H * 0.07, pr, R * 0.02, 28, 'z'); ring3(a, cx, cy, pz + H * 0.04, pr, R * 0.015, 28, 'z');
      for (let k = 1; k < 8; k++) a.line(cx - R * 1.5 + (R * 3 * k) / 8, cy - R * 1.5, cx - R * 1.5 + (R * 3 * k) / 8, cy + R * 1.5, 'EQUIP-DETAIL');
      const lad = (t) => { const x = cx + m.cos(t) * (R * 1.03), y = cy + m.sin(t) * (R * 1.03), ox = m.cos(t + 1.57) * R * 0.04, oy = m.sin(t + 1.57) * R * 0.04; for (const s of [-1, 1]) a.tube([[x + s * ox, y + s * oy, pz - H * 0.55], [x + s * ox, y + s * oy, pz + H * 0.01]], [R * 0.012, R * 0.012], 5); for (let k = 0; k < 28; k++) { const z = pz - H * 0.55 + k * H * 0.02; a.tube([[x - ox, y - oy, z], [x + ox, y + oy, z]], [R * 0.006, R * 0.006], 4); } };
      lad(-0.9); lad(2.4);
      for (const s of [-1, 1]) { const ct = 1.57 + s * 0.2; const x = cx + m.cos(ct) * R * 1.35, y = cy + m.sin(ct) * R * 1.35; a.tube([[x, y, Z0 + H * 0.12], [x, y, pz - H * 0.02]], [R * 0.05, R * 0.05], 8); a.tube([[cx + m.cos(ct) * R, cy + m.sin(ct) * R, pz - H * 0.1], [x, y, pz - H * 0.1]], [R * 0.02, R * 0.02], 5); a.tube([[cx + m.cos(ct) * R, cy + m.sin(ct) * R, Z0 + H * 0.3], [x, y, Z0 + H * 0.3]], [R * 0.02, R * 0.02], 5); }
      for (const t of [0.35, -0.35]) { const x = cx + m.cos(t + 3.14) * R * 1.07, y = cy + m.sin(t + 3.14) * R * 1.07; a.tube([[x, y, Z0 + H * 0.02], [x, y, Z0 + H * 0.05], [x, y, pz - H * 0.04]], [R * 0.09, R * 0.05, R * 0.05], 8); a.circ(x, y, R * 0.05, 'EQUIP-DETAIL'); }
      for (const z of [Z0 + H * 0.14, Z0 + H * 0.4]) for (const t of [0.6, 1.5, 2.4, 3.3, 4.2, 5.1]) { const x = cx + m.cos(t) * R * 1.02, y = cy + m.sin(t) * R * 1.02; a.box(x - R * 0.06, y - R * 0.06, z, x + R * 0.06, y + R * 0.06, z + H * 0.025); }
      a.frame(cx - R * 0.18, pz - H * 0.3, cx + R * 0.18, pz - H * 0.15, cy - R * 1.04, cy - R * 0.99, R * 0.03);
      a.circ(cx, cy, R); a.circ(cx, cy, pr, 'EQUIP-DETAIL'); a.circ(cx, cy, R * 1.12, 'EQUIP-DETAIL');
      a.log('Added the tubular body with skirt and bolted top flange, grating platform with handrail, two ladders, the boat landing, two J-tubes with bell mouths, anode bands and the door (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic subsea umbilical termination',
    desc: (v) => `Subsea umbilical termination assembly with ${v.stabs} hydraulic stab plates: a tube skid frame on a mudmat, an upright multi-coupler plate with ${v.stabs} stab couplings, an electrical junction box, a bend restrictor on the umbilical entry, jumper hoses to a distribution plate and two lift padeyes.`,
    vs: [['4 couplings', 120, 96, 90, 0, { stabs: 4 }], ['6 couplings', 144, 108, 100, 0, { stabs: 6 }], ['8 couplings', 168, 120, 110, 0, { stabs: 8 }], ['12 couplings', 204, 132, 126, 0, { stabs: 12 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, u = W * 0.012;
      a.box(X0, YF, Z0, X1, YB, Z0 + H * 0.04); for (const y of [YF + D * 0.1, YB - D * 0.1]) a.tube([[X0 + W * 0.06, y, Z0 + H * 0.1], [X1 - W * 0.06, y, Z0 + H * 0.1]], [u * 2.5, u * 2.5], 6);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { a.tube([[cx + sx * W * 0.42, cy + sy * D * 0.4, Z0 + H * 0.04], [cx + sx * W * 0.42, cy + sy * D * 0.4, Z0 + H * 0.5]], [u * 2.2, u * 2.2], 6); }
      for (const sx of [-1, 1]) { a.tube([[cx + sx * W * 0.42, cy - D * 0.4, Z0 + H * 0.5], [cx + sx * W * 0.42, cy + D * 0.4, Z0 + H * 0.5]], [u * 2.2, u * 2.2], 6); a.tube([[cx + sx * W * 0.42, cy - D * 0.4, Z0 + H * 0.1], [cx + sx * W * 0.42, cy + D * 0.4, Z0 + H * 0.1]], [u * 2.2, u * 2.2], 6); }
      for (const sy of [-1, 1]) a.tube([[cx - W * 0.42, cy + sy * D * 0.4, Z0 + H * 0.5], [cx + W * 0.42, cy + sy * D * 0.4, Z0 + H * 0.5]], [u * 2.2, u * 2.2], 6);
      const py = YB - D * 0.14, cols = v.stabs <= 4 ? 2 : v.stabs <= 8 ? 4 : 4, rows = v.stabs / cols;
      a.box(cx - W * 0.36, py - 6, Z0 + H * 0.12, cx + W * 0.36, py + 8, Z0 + H * 0.86);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = cx - W * 0.28 + (W * 0.56 * c) / (cols - 1), z = Z0 + H * 0.24 + ((H * 0.5) * r) / m.max(rows - 1, 1) * (rows > 1 ? 1 : 0) + (rows === 1 ? H * 0.2 : 0); a.ycyl(py - 7 * u, py - 6, x, z, W * 0.032, 12); a.ycyl(py - 8.6 * u, py - 7 * u, x, z, W * 0.038, 12); a.circ(x, py, W * 0.032, 'EQUIP-DETAIL'); a.tube([[x, py - 8.6 * u, z], [x, py - D * 0.18, z - H * 0.12]], [W * 0.007, W * 0.007], 4); }
      a.box(cx + W * 0.1, cy - D * 0.2, Z0 + H * 0.1, cx + W * 0.38, cy + D * 0.02, Z0 + H * 0.38); a.box(cx - W * 0.38, cy - D * 0.28, Z0 + H * 0.1, cx - W * 0.1, cy - D * 0.05, Z0 + H * 0.3); a.rect(cx + W * 0.1, cy - D * 0.2, cx + W * 0.38, cy + D * 0.02, 'EQUIP-DETAIL'); a.rect(cx - W * 0.38, cy - D * 0.28, cx - W * 0.1, cy - D * 0.05, 'EQUIP-DETAIL');
      a.tube([[cx, YF + D * 0.04, Z0 + H * 0.2], [cx - W * 0.02, YF + D * 0.2, Z0 + H * 0.2], [cx - W * 0.04, cy - D * 0.2, Z0 + H * 0.22]], [W * 0.05, W * 0.035, W * 0.02], 10); a.cone(cx, YF + D * 0.04, Z0 + H * 0.2, Z0 + H * 0.2, 1, 1, 4);
      for (let k = 1; k <= 5; k++) a.ycyl(YF + D * 0.04 + k * D * 0.035, YF + D * 0.04 + k * D * 0.035 + 8, cx - W * 0.003 * k, Z0 + H * 0.2, W * 0.06 - k * W * 0.004, 12);
      for (const sx of [-1, 1]) { a.box(cx + sx * W * 0.4 - u * 2, cy - u * 2, Z0 + H * 0.5, cx + sx * W * 0.4 + u * 2, cy + u * 2, Z0 + H * 0.58); ring3(a, cx + sx * W * 0.4, cy, Z0 + H * 0.58, W * 0.03, u * 0.9, 10, 'y'); }
      a.rect(X0, YF, X1, YB); a.rect(cx - W * 0.36, py - 6, cx + W * 0.36, py + 8, 'EQUIP-DETAIL');
      a.log('Added the mudmat and tube skid frame, the ' + v.stabs + '-coupler stab plate with jumper hoses, junction box, bend restrictor and lift padeyes (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic offshore personnel transfer basket',
    desc: (v) => `Personnel transfer basket for ${v.pax} people: a buoyant foam ring at the base, a floor grating, ${v.pax > 5 ? 'a lower and an upper hoop' : 'an upper hoop'} on stout vertical posts, a rope net round the posts, a four-leg lifting sling up to a master link and swivel, and ${v.pax} grab handles on the hoop.`,
    vs: [['4 persons', 66, 66, 130, 0, { pax: 4 }], ['6 persons', 78, 78, 140, 0, { pax: 6 }], ['8 persons', 90, 90, 152, 0, { pax: 8 }], ['12 persons', 108, 108, 168, 0, { pax: 12 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, R = W * 0.46, bh = H * 0.46, rt = W * 0.065;
      ring3(a, cx, cy, Z0 + rt, R - rt, rt, 24, 'z'); a.cyl(cx, cy, Z0 + rt * 0.4, Z0 + rt * 0.9, R - rt * 1.4, 22);
      for (let k = 0; k < 24; k++) { const t = (k / 24) * TAU; a.tube([[cx + m.cos(t) * (R - rt), cy + m.sin(t) * (R - rt), Z0 + rt * 1.9], [cx + m.cos(t) * (R - rt), cy + m.sin(t) * (R - rt), Z0 + rt * 2.2]], [rt * 0.08, rt * 0.08], 3); }
      for (let k = 0; k < 8; k++) a.line(cx - R + (2 * R * k) / 7, cy - R, cx - R + (2 * R * k) / 7, cy + R, 'EQUIP-DETAIL');
      const nP = 8; for (let k = 0; k < nP; k++) { const t = (k / nP) * TAU, x = cx + m.cos(t) * (R - rt), y = cy + m.sin(t) * (R - rt); a.tube([[x, y, Z0 + rt * 2], [x, y, Z0 + bh]], [rt * 0.22, rt * 0.22], 6); }
      ring3(a, cx, cy, Z0 + bh, R - rt, rt * 0.2, 24, 'z'); if (v.pax > 5) ring3(a, cx, cy, Z0 + bh * 0.52, R - rt, rt * 0.15, 24, 'z');
      for (let k = 0; k < 16; k++) { const t = (k / 16) * TAU + 0.2, x = cx + m.cos(t) * (R - rt), y = cy + m.sin(t) * (R - rt); a.tube([[x, y, Z0 + bh * 0.52], [x, y, Z0 + bh]], [rt * 0.05, rt * 0.05], 3); }
      for (let j = 0; j < 6; j++) { const z = Z0 + rt * 2.4 + (bh - rt * 2.4) * (j / 6); ring3(a, cx, cy, z, R - rt, rt * 0.04, 20, 'z'); }
      for (let k = 0; k < v.pax; k++) { const t = (k / v.pax) * TAU + 0.1, x = cx + m.cos(t) * (R - rt), y = cy + m.sin(t) * (R - rt); a.tube([[x, y, Z0 + bh], [x + m.cos(t) * rt * 0.6, y + m.sin(t) * rt * 0.6, Z0 + bh + rt * 0.5], [x, y, Z0 + bh + rt * 1.1]], [rt * 0.1, rt * 0.1, rt * 0.1], 4); }
      const topz = Z1 - H * 0.12; for (let k = 0; k < 4; k++) { const t = (k / 4) * TAU + 0.7, x = cx + m.cos(t) * (R - rt), y = cy + m.sin(t) * (R - rt); a.tube([[x, y, Z0 + bh], [cx, cy, topz]], [rt * 0.06, rt * 0.06], 4); }
      ring3(a, cx, cy, topz + H * 0.03, W * 0.04, W * 0.012, 10, 'x'); a.cyl(cx, cy, topz, topz + H * 0.03, W * 0.03, 8); a.tube([[cx, cy, topz + H * 0.05], [cx, cy, Z1 - H * 0.02]], [W * 0.015, W * 0.015], 6); ring3(a, cx, cy, Z1 - H * 0.05, W * 0.045, W * 0.012, 12, 'y');
      a.circ(cx, cy, R); a.circ(cx, cy, R - rt * 2, 'EQUIP-DETAIL'); a.circ(cx, cy, R - rt, 'EQUIP-DETAIL');
      a.log('Added the foam ring, grating floor, posts, hoops, rope net, ' + v.pax + ' grab handles and the four-leg sling with master link (plan and 3D).');
    } }),

  fam({ cat: 'marine/offshore', title: 'Generic motion-compensated gangway',
    desc: (v) => `Walk-to-work gangway, ${v.ft} ft reach: a slewing pedestal on a base ring, a luffing frame with two hydraulic luffing cylinders, a telescopic walkway of nested box beams with handrails and a grating floor, a landing head with a pad and a small operator cab.`,
    vs: [['40 ft reach', 96, 480, 150, 0, { ft: 40 }], ['60 ft reach', 108, 720, 170, 0, { ft: 60 }], ['80 ft reach', 120, 960, 190, 0, { ft: 80 }], ['100 ft reach', 132, 1200, 210, 0, { ft: 100 }]],
    build: (a, v) => {
      const { X0, X1, YF, YB, Z0, Z1, cx, cy, W, D, H } = a, by = YB - W * 0.5, pz = Z0 + H * 0.5;
      a.cyl(cx, by, Z0, Z0 + H * 0.06, W * 0.5, 20); for (let k = 0; k < 10; k++) { const t = (k / 10) * TAU; a.cyl(cx + m.cos(t) * W * 0.42, by + m.sin(t) * W * 0.42, Z0 + H * 0.06, Z0 + H * 0.08, W * 0.015, 5); }
      a.tube([[cx, by, Z0 + H * 0.06], [cx, by, Z0 + H * 0.2], [cx, by, pz]], [W * 0.34, W * 0.28, W * 0.26], 16); a.cyl(cx, by, pz, pz + H * 0.04, W * 0.34, 18);
      sup(a, [{ y: by - W * 0.34, x: cx, rx: W * 0.2, z0: pz + H * 0.04, z1: pz + H * 0.22 }, { y: by - W * 0.3, x: cx, rx: W * 0.26, z0: pz + H * 0.04, z1: pz + H * 0.26 }, { y: by + W * 0.26, x: cx, rx: W * 0.26, z0: pz + H * 0.04, z1: pz + H * 0.26 }, { y: by + W * 0.3, x: cx, rx: W * 0.2, z0: pz + H * 0.04, z1: pz + H * 0.22 }], { seg: 12, n: 5 });
      a.box(cx + W * 0.2, by - W * 0.34, pz + H * 0.26, cx + W * 0.46, by + W * 0.02, pz + H * 0.5); a.frame(cx + W * 0.22, pz + H * 0.3, cx + W * 0.44, pz + H * 0.46, by - W * 0.35, by - W * 0.33, 6);
      const hz = pz + H * 0.2, tipZ = Z0 + H * 0.46, l1 = D * 0.6, ty = YF + 30, gw = W * 0.24, gh = H * 0.07;
      for (let k = 0; k < 2; k++) { const f0 = k === 0 ? 0 : 0.42, y0 = k === 0 ? by - W * 0.3 : by - W * 0.3 - (by - W * 0.3 - ty) * 0.42, y1 = k === 0 ? by - W * 0.3 - (by - W * 0.3 - ty) * 0.62 : ty; const g = gw * (1 - 0.18 * k), zz0 = hz + (tipZ - hz) * (k === 0 ? 0 : 0.42), zz1 = hz + (tipZ - hz) * (k === 0 ? 0.62 : 1); void f0; void l1;
        a.box(cx - g, y1, zz1 - gh * 1.0 - 0, cx + g, y0, zz0 + 0); }
      const seg = [[by - W * 0.3, hz], [ty, tipZ]]; const sy = (f) => seg[0][0] + (seg[1][0] - seg[0][0]) * f, sz = (f) => seg[0][1] + (seg[1][1] - seg[0][1]) * f;
      for (const s of [-1, 1]) { a.tube([[cx + s * gw, sy(0), sz(0) + gh], [cx + s * gw, sy(1), sz(1) + gh]], [W * 0.012, W * 0.012], 6); a.tube([[cx + s * gw, sy(0), sz(0) + gh * 3], [cx + s * gw, sy(1), sz(1) + gh * 3]], [W * 0.012, W * 0.012], 6); for (let k = 0; k <= 12; k++) { const f = k / 12; a.tube([[cx + s * gw, sy(f), sz(f) + gh], [cx + s * gw, sy(f), sz(f) + gh * 3]], [W * 0.006, W * 0.006], 4); } }
      a.box(cx - gw * 1.1, ty - 10, tipZ - gh * 0.2, cx + gw * 1.1, ty + 60, tipZ + gh * 1.2); for (const s of [-1, 1]) a.ycyl(ty - 30, ty - 10, cx + s * gw * 0.6, tipZ + gh * 0.4, W * 0.04, 10);
      for (const s of [-1, 1]) { a.tube([[cx + s * W * 0.18, by - W * 0.12, pz + H * 0.07], [cx + s * W * 0.14, sy(0.35), sz(0.35) - gh * 0.1]], [W * 0.035, W * 0.03], 8); a.cyl(cx + s * W * 0.18, by - W * 0.12, pz + H * 0.04, pz + H * 0.08, W * 0.05, 8); }
      for (let k = 1; k < 10; k++) a.line(cx - gw, ty + (by - ty) * k / 10, cx + gw, ty + (by - ty) * k / 10, 'EQUIP-DETAIL');
      a.circ(cx, by, W * 0.5); a.rect(cx - gw, ty, cx + gw, by - W * 0.3, 'EQUIP-DETAIL'); a.rect(cx - gw * 1.1, ty - 10, cx + gw * 1.1, ty + 60);
      a.log('Added the slewing pedestal on its base ring, luffing frame with two cylinders, telescopic walkway with handrails and grating, landing head with pad and the operator cab (plan and 3D).');
    } }),

];
export default FAMS;

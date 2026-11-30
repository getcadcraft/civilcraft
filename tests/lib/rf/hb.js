/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hb.js — harmonic balance for small nonlinear circuits (0.12 EC.8.2). One tone or two tones. Own code from the published method
 * (Kundert and Sangiovanni-Vincentelli, "Simulation of nonlinear circuits in the frequency domain", IEEE Trans. CAD 5(4), 1986; Maas, Nonlinear Microwave and
 * RF Circuits, 2nd ed., ch. 3 — cited from memory).
 *
 * The circuit is split into the linear part (R, C, L, sources, solved per frequency line by modified nodal analysis) and the nonlinear devices (evaluated in the time domain).
 * Unknowns: the complex voltage of every node (and the current of every voltage source) at every spectral line. A spectral line is a mixing product k1 f1 + k2 f2 with
 * |k1| + |k2| <= order (one tone: k = 0 … H). Real signals: x(t) = Re Σ X_l exp(j φ_l), X at DC real. Balance: at every node and line
 *   (linear currents) + (the line's Fourier component of the nonlinear current) = (source current).
 * The nonlinear currents are found on a time grid over the torus of the tones (M1 × M2 points; the grid is larger than the highest product so the aliasing is small)
 * and projected back by the discrete Fourier sum. Newton's method with a finite-difference Jacobian of the nonlinear part and a damping line search; when
 * the first attempt fails the sources are brought up in steps (continuation).
 *
 * Netlist (one card per line, '#' or '*' starts a comment, values take k, M, G, m, u, n, p, f suffixes; "meg" is mega):
 *   R name n1 n2 value   C name n1 n2 value   L name n1 n2 value                (node 0 is ground; every card has a name first)
 *   V name n+ n- dc=… t1=… t2=…              an ideal voltage source: DC value and peak amplitude of tone 1 and tone 2 (phase 0)
 *   I name n+ n- dc=… t1=… t2=…              a current source (from n+ through the source to n-)
 *   D name a k is=… n=… rs=…                 diode i = Is (exp(v / (n Vt)) − 1) beyond 0.9 V continued linearly; rs an optional series resistance
 *   G name n+ n- c+ c- poly a1 a2 a3 …       current from n+ to n- of Σ a_k vc^k, vc = v(c+) − v(c-)
 *   T name n+ n- c+ c- imax vs               current from n+ to n- of imax tanh(vc / vs)
 *   M name d g s kp vt lambda                n-channel square law (Shichman-Hodges level 1): kp/2 (vgs − vt)² (1 + lambda vds) in saturation; triode below; no capacitances
 *   .hb f1=… [f2=…] h=… [order=…]            tones and the number of harmonics (one tone) or the mixing order (two tones)
 */
import { solveReal } from './linalg.js';
import { msg } from './messages.js';

const SUF = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, meg: 1e6, M: 1e6, g: 1e9, G: 1e9, t: 1e12, T: 1e12 };
export function value(s) {
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(meg|[fpnumkMGgtT])?[a-zA-Z]*\s*$/.exec(String(s)); if (!m) return NaN;
  return Number(m[1]) * (m[2] ? (SUF[m[2]] ?? 1) : 1);
}
const VT = 0.025852, MAX_UNKNOWNS = 1400;

export function parseNetlist(text) {
  const nodes = new Map([['0', 0]]), lin = [], vs = [], isrc = [], dev = [], problems = []; let hb = null;
  const node = (n) => { if (n === 'gnd' || n === 'GND') n = '0'; if (!nodes.has(n)) nodes.set(n, nodes.size); return nodes.get(n); };
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const s = raw.replace(/[#*;].*$/, '').trim(); if (!s) return;
    const tk = s.split(/\s+/), K = tk[0][0].toUpperCase(), ln = i + 1, bad = (m) => problems.push({ line: ln, message: 'Line ' + ln + ': ' + m });
    const kv = (from) => { const o = {}; for (const x of tk.slice(from)) { const e = x.indexOf('='); if (e > 0) o[x.slice(0, e).toLowerCase()] = value(x.slice(e + 1)); } return o; };
    if (tk[0].toLowerCase() === '.hb') { const o = kv(1); if (!(o.f1 > 0)) return bad('.hb needs f1=…'); hb = { f1: o.f1, f2: o.f2 > 0 ? o.f2 : null, h: Math.max(1, Math.round(o.h || 7)), order: Math.max(1, Math.round(o.order || 3)) }; return; }
    if (tk[0][0] === '.') return bad(msg('rf.say.hb.the_card_is_not_supported', { tk: tk[0] }));
    try {
      if (K === 'R' || K === 'C' || K === 'L') { if (tk.length < 5) return bad(msg('rf.say.hb.needs_a_name_two_nodes_and', { tk: tk[0] })); const v = value(tk[4]); if (!(v > 0)) return bad(msg('rf.say.hb.bad_value', { tk: tk[4] })); lin.push({ kind: K, name: tk[1], a: node(tk[2]), b: node(tk[3]), v }); }
      else if (K === 'V' || K === 'I') { if (tk.length < 4) return bad(msg('rf.say.hb.needs_a_name_and_two_nodes', { tk: tk[0] })); const o = kv(4), src = { name: tk[1], a: node(tk[2]), b: node(tk[3]), dc: o.dc || 0, t: [o.t1 || 0, o.t2 || 0] }; (K === 'V' ? vs : isrc).push(src); }
      else if (K === 'D') { if (tk.length < 4) return bad(msg('rf.say.hb.needs_a_name_and_two_nodes', { tk: tk[0] })); const o = kv(4); dev.push({ type: 'D', name: tk[1], a: node(tk[2]), b: node(tk[3]), is: o.is || 1e-14, n: o.n || 1, rs: o.rs || 0 }); }
      else if (K === 'G') { const p = tk.indexOf('poly'); if (tk.length < 8 || p < 0) return bad(msg('rf.say.hb.g_card_g_name_n_n')); const co = tk.slice(p + 1).map(value); if (co.some(Number.isNaN)) return bad(msg('rf.say.hb.bad_coefficient')); dev.push({ type: 'G', name: tk[1], a: node(tk[2]), b: node(tk[3]), ca: node(tk[4]), cb: node(tk[5]), co }); }
      else if (K === 'T') { if (tk.length < 8) return bad(msg('rf.say.hb.t_card_t_name_n_n')); const im = value(tk[6]), vsat = value(tk[7]); if (!(im > 0 && vsat > 0)) return bad(msg('rf.say.hb.imax_and_vs_must_be_above')); dev.push({ type: 'T', name: tk[1], a: node(tk[2]), b: node(tk[3]), ca: node(tk[4]), cb: node(tk[5]), imax: im, vs: vsat }); }
      else if (K === 'M') { if (tk.length < 8) return bad(msg('rf.say.hb.m_card_m_name_d_g')); dev.push({ type: 'M', name: tk[1], d: node(tk[2]), g: node(tk[3]), s: node(tk[4]), kp: value(tk[5]), vt: value(tk[6]), lambda: value(tk[7]) || 0 }); }
      else bad(msg('rf.say.hb.the_element_is_not_supported', { tk: tk[0] }));
    } catch (e) { bad(e.message); }
  });
  if (!hb) problems.push({ line: 0, message: 'There is no .hb card (for example ".hb f1=1G h=8").' });
  return { nodes, names: [...nodes.keys()], lin, vs, isrc, dev, hb, problems };
}

/** The spectral lines: [{ k: [k1, k2], f }] (DC first). */
export function lineSet({ f1, f2, h, order }) {
  const out = [{ k: [0, 0], f: 0 }];
  if (!f2) { for (let k = 1; k <= h; k++) out.push({ k: [k, 0], f: k * f1 }); return out; }
  for (let a = -order; a <= order; a++) for (let b = -order; b <= order; b++) { if (Math.abs(a) + Math.abs(b) > order) continue; const f = a * f1 + b * f2; if (f > 1e-6 * f1) out.push({ k: [a, b], f }); }
  out.sort((p, q) => p.f - q.f); return out;
}

function currents(d, v) { // → [{ node, i, dv: [[node, g]…] }] current LEAVING each terminal node through the device, with partial derivatives for the Jacobian-free evaluation
  void d; void v; return null;
}
void currents;

/** Device current (from terminal a to terminal b) given the control voltage(s); returns the value only. */
function devI(d, vr) {
  if (d.type === 'D') { const v = vr.a - vr.b, nv = d.n * VT, vc = 0.9; if (v > vc) { const e = Math.exp(vc / nv); return d.is * (e - 1 + (e / nv) * (v - vc)); } return d.is * (Math.exp(v / nv) - 1); }
  if (d.type === 'G') { const v = vr.ca - vr.cb; let i = 0, p = v; for (const c of d.co) { i += c * p; p *= v; } return i; }
  if (d.type === 'T') return d.imax * Math.tanh((vr.ca - vr.cb) / d.vs);
  return 0;
}
function mosId(d, vd, vg, vs) { // current into the drain, out of the source
  let sign = 1, D = vd, S = vs; if (vd < vs) { D = vs; S = vd; sign = -1; }
  const vgs = vg - S, vds = D - S, vov = vgs - d.vt; if (vov <= 0) return 0;
  const id = vds >= vov ? 0.5 * d.kp * vov * vov * (1 + d.lambda * vds) : d.kp * (vov * vds - 0.5 * vds * vds) * (1 + d.lambda * vds);
  return sign * id;
}

export function solve(net, opts = {}) {
  const { hb } = net; if (!hb || net.problems.length) throw new Error(net.problems.length ? net.problems[0].message : msg('rf.say.hb.no_hb_card'));
  const lines = lineSet(hb), L = lines.length, two = !!hb.f2;
  // internal nodes for diode series resistance
  const dev = [], extra = [];
  let nn = net.nodes.size;
  const linAll = net.lin.slice();
  for (const d of net.dev) { if (d.type === 'D' && d.rs > 0) { const inner = nn++; extra.push(d.name + '#a'); linAll.push({ kind: 'R', name: d.name + '#r', a: d.a, b: inner, v: d.rs }); dev.push({ ...d, a: inner }); } else dev.push(d); }
  const nV = net.vs.length, nNode = nn - 1, dim = nNode + nV, nUnk = dim * L * 2;
  if (nUnk > MAX_UNKNOWNS) throw new Error(msg('rf.say.hb.this_circuit_with_this_many_lines', { nUnk, max_unknowns: MAX_UNKNOWNS }));
  const idx = (n) => n - 1; // node 0 = ground has no unknown
  // time grid
  const M1 = two ? 4 * hb.order + 8 : Math.max(16, 8 * (hb.h + 1)), M2 = two ? 4 * hb.order + 8 : 1, Mt = M1 * M2;
  const phase = new Float64Array(L * Mt * 2); // cos, sin of the phase of line l at time sample m
  for (let l = 0; l < L; l++) for (let a = 0; a < M1; a++) for (let b = 0; b < M2; b++) { const m = a * M2 + b, ph = 2 * Math.PI * (lines[l].k[0] * a / M1 + lines[l].k[1] * b / M2); phase[(l * Mt + m) * 2] = Math.cos(ph); phase[(l * Mt + m) * 2 + 1] = Math.sin(ph); }
  // linear matrices per line, source vectors
  const Aline = lines.map((ln) => { // complex (dim x dim) as re, im arrays
    const w = 2 * Math.PI * ln.f, re = Array.from({ length: dim }, () => new Float64Array(dim)), im = Array.from({ length: dim }, () => new Float64Array(dim));
    const stamp = (a, b, gr, gi) => { if (a > 0) { re[idx(a)][idx(a)] += gr; im[idx(a)][idx(a)] += gi; } if (b > 0) { re[idx(b)][idx(b)] += gr; im[idx(b)][idx(b)] += gi; } if (a > 0 && b > 0) { re[idx(a)][idx(b)] -= gr; im[idx(a)][idx(b)] -= gi; re[idx(b)][idx(a)] -= gr; im[idx(b)][idx(a)] -= gi; } };
    for (const e of linAll) {
      if (e.kind === 'R') stamp(e.a, e.b, 1 / e.v, 0);
      else if (e.kind === 'C') stamp(e.a, e.b, 0, w * e.v);
      else { // inductor: 1 / (r + jwL) with a tiny r so DC is a very good short
        const r = 1e-9 + 0 * w, zr = r, zi = w * e.v, d = zr * zr + zi * zi; stamp(e.a, e.b, zr / d, -zi / d);
      }
    }
    net.vs.forEach((s, q) => { const row = nNode + q; if (s.a > 0) { re[idx(s.a)][row] += 1; re[row][idx(s.a)] += 1; } if (s.b > 0) { re[idx(s.b)][row] -= 1; re[row][idx(s.b)] -= 1; } });
    return { re, im };
  });
  const rhs = lines.map((ln) => { // [re[], im[]] source vector
    const re = new Float64Array(dim), im = new Float64Array(dim), tone = ln.k[0] === 1 && ln.k[1] === 0 ? 0 : ln.k[0] === 0 && ln.k[1] === 1 ? 1 : -1, dc = ln.k[0] === 0 && ln.k[1] === 0;
    const amp = (s) => (dc ? s.dc : tone >= 0 ? s.t[tone] : 0);
    for (const s of net.isrc) { const v = amp(s); if (s.a > 0) re[idx(s.a)] -= v; if (s.b > 0) re[idx(s.b)] += v; }
    net.vs.forEach((s, q) => { re[nNode + q] += amp(s); });
    return { re, im };
  });
  // unknown vector layout: [line][re block (dim), im block (dim)]
  const U = (l, im, i) => (l * 2 + im) * dim + i;
  const x = new Float64Array(nUnk);
  const nodeV = (xv, n, m) => { if (n === 0) return 0; let v = 0; const i = idx(n); for (let l = 0; l < L; l++) { const c = phase[(l * Mt + m) * 2], s = phase[(l * Mt + m) * 2 + 1], re = xv[U(l, 0, i)], im = xv[U(l, 1, i)]; v += l === 0 ? re : re * c - im * s; } return v; };
  const nlNodes = new Set(); for (const d of dev) for (const k of ['a', 'b', 'ca', 'cb', 'd', 'g', 's']) if (d[k] > 0) nlNodes.add(d[k]);
  const nlList = [...nlNodes];
  // nonlinear current into each node at each line: Fourier projection of the device currents
  function nonlinear(xv, out) { // out: Float64Array(nUnk) filled with the nonlinear part of the KCL residual (current leaving nodes)
    out.fill(0);
    const iNode = new Float64Array(Mt * nNode);
    for (let m = 0; m < Mt; m++) {
      for (const d of dev) {
        if (d.type === 'M') { const id = mosId(d, nodeV(xv, d.d, m), nodeV(xv, d.g, m), nodeV(xv, d.s, m)); if (d.d > 0) iNode[m * nNode + idx(d.d)] += id; if (d.s > 0) iNode[m * nNode + idx(d.s)] -= id; continue; }
        const vr = { a: nodeV(xv, d.a, m), b: nodeV(xv, d.b, m), ca: d.ca === undefined ? 0 : nodeV(xv, d.ca, m), cb: d.cb === undefined ? 0 : nodeV(xv, d.cb, m) }, i = devI(d, vr);
        if (d.a > 0) iNode[m * nNode + idx(d.a)] += i; if (d.b > 0) iNode[m * nNode + idx(d.b)] -= i;
      }
    }
    for (const n of nlList) { const i = idx(n); for (let l = 0; l < L; l++) { let sr = 0, si = 0; for (let m = 0; m < Mt; m++) { const v = iNode[m * nNode + i]; sr += v * phase[(l * Mt + m) * 2]; si -= v * phase[(l * Mt + m) * 2 + 1]; } const sc = l === 0 ? 1 / Mt : 2 / Mt; out[U(l, 0, i)] += sr * sc; out[U(l, 1, i)] += si * sc; } }
  }
  const nl = new Float64Array(nUnk), nl2 = new Float64Array(nUnk);
  function residual(xv, scale, F) {
    nonlinear(xv, nl);
    for (let l = 0; l < L; l++) {
      const { re, im } = Aline[l], br = rhs[l].re;
      for (let i = 0; i < dim; i++) {
        let sr = 0, si = 0; const rr = re[i], ri = im[i];
        for (let j = 0; j < dim; j++) { const xr = xv[U(l, 0, j)], xi = xv[U(l, 1, j)]; sr += rr[j] * xr - ri[j] * xi; si += rr[j] * xi + ri[j] * xr; }
        F[U(l, 0, i)] = sr + nl[U(l, 0, i)] - scale * br[i]; F[U(l, 1, i)] = si + nl[U(l, 1, i)] - scale * rhs[l].im[i];
      }
    }
    // DC has no imaginary part
    for (let i = 0; i < dim; i++) F[U(0, 1, i)] = xv[U(0, 1, i)];
  }
  const norm = (v) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; return Math.sqrt(s); };
  const F = new Float64Array(nUnk), Fp = new Float64Array(nUnk);
  const attempt = (scale, maxIter) => {
    let ok = false, it = 0, f0;
    for (; it < maxIter; it++) {
      residual(x, scale, F); f0 = norm(F);
      const bnorm = Math.max(1e-30, ...rhs.map((r) => norm(r.re))) * Math.max(scale, 1e-9);
      if (f0 <= (opts.tol ?? 1e-10) * (bnorm + 1) + 1e-14) { ok = true; break; }
      // Jacobian: the linear blocks exactly, the nonlinear part by finite differences on the unknowns of the nodes that touch devices
      const J = Array.from({ length: nUnk }, () => new Float64Array(nUnk));
      for (let l = 0; l < L; l++) { const { re, im } = Aline[l]; for (let i = 0; i < dim; i++) for (let j = 0; j < dim; j++) { J[U(l, 0, i)][U(l, 0, j)] += re[i][j]; J[U(l, 0, i)][U(l, 1, j)] -= im[i][j]; J[U(l, 1, i)][U(l, 0, j)] += im[i][j]; J[U(l, 1, i)][U(l, 1, j)] += re[i][j]; } }
      for (let i = 0; i < dim; i++) { const r = U(0, 1, i); for (let c = 0; c < nUnk; c++) J[r][c] = 0; J[r][r] = 1; }
      nonlinear(x, nl2);
      const keep = nl2.slice();
      for (const n of nlList) for (let l = 0; l < L; l++) for (let part = 0; part < 2; part++) {
        if (l === 0 && part === 1) continue;
        const u = U(l, part, idx(n)), h = 1e-7 * Math.max(1, Math.abs(x[u])); const old = x[u]; x[u] = old + h; nonlinear(x, nl); x[u] = old;
        for (const m of nlList) for (let l2 = 0; l2 < L; l2++) for (let p2 = 0; p2 < 2; p2++) { const r = U(l2, p2, idx(m)); if (l2 === 0 && p2 === 1) continue; J[r][u] += (nl[r] - keep[r]) / h; }
      }
      const dxv = solveReal(J, F.map((v) => -v)); if (!dxv) break;
      // damping: halve until the residual falls
      let a = 1, xt = new Float64Array(nUnk), good = false;
      for (let k = 0; k < 12; k++) { for (let i = 0; i < nUnk; i++) xt[i] = x[i] + a * dxv[i]; residual(xt, scale, Fp); if (norm(Fp) < f0 * (1 - 1e-4 * a) || norm(Fp) < 1e-14) { good = true; break; } a *= 0.5; }
      if (!good) { for (let i = 0; i < nUnk; i++) xt[i] = x[i] + a * dxv[i]; }
      x.set(xt);
    }
    residual(x, scale, F);
    return { ok: ok || norm(F) < 1e-9 * (1 + Math.max(...rhs.map((r) => norm(r.re)))), it, res: norm(F) };
  };
  let r = attempt(1, opts.maxIter ?? 60);
  if (!r.ok) { x.fill(0); let okAll = true; for (const s of [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.7, 0.85, 1]) { r = attempt(s, 40); if (!r.ok && s === 1) okAll = false; } if (okAll && r.ok) r.ok = true; }
  const names = net.names.concat(extra);
  const V = {}; names.forEach((nm, n) => { if (n === 0) return; V[nm] = lines.map((ln, l) => ({ re: x[U(l, 0, idx(n))], im: x[U(l, 1, idx(n))] })); });
  net.vs.forEach((s, q) => { V['i(' + s.name + ')'] = lines.map((ln, l) => ({ re: x[U(l, 0, nNode + q)], im: x[U(l, 1, nNode + q)] })); });
  const find = (k1, k2 = 0) => lines.findIndex((ln) => ln.k[0] === k1 && ln.k[1] === k2);
  return { converged: r.ok, iterations: r.it, residual: r.res, lines, V, nodes: Object.keys(V), unknowns: nUnk, grid: [M1, M2], amp: (node, k1, k2 = 0) => { const l = find(k1, k2); if (l < 0 || !V[node]) return NaN; const c = V[node][l]; return Math.hypot(c.re, c.im); }, phasor: (node, k1, k2 = 0) => { const l = find(k1, k2); return l < 0 || !V[node] ? null : V[node][l]; }, dc: (node) => (V[node] ? V[node][0].re : NaN) };
}

/** Power sweep of one tone: returns [{ a (source amplitude), out: amplitude of the output at the fundamental, h2, h3 }] and the 1 dB compression point (input amplitude and output). */
export function sweep(text, { source, node, amps }) {
  const rows = []; let small = null;
  for (const a of amps) {
    const net = parseNetlist(text.replace(new RegExp('^(\\s*[VI]\\s+' + source + '\\s.*?)\\bt1=[^\\s]+', 'im'), '$1t1=' + a)); // replace t1 of the swept source
    const s = solve(net), f1 = s.amp(node, 1), h2 = s.amp(node, 2), h3 = s.amp(node, 3);
    rows.push({ a, out: f1, h2, h3, converged: s.converged }); if (small === null && a > 0) small = f1 / a;
  }
  let p1 = null; for (const r of rows) { const g = r.out / r.a; if (small && 20 * Math.log10(g / small) <= -1) { p1 = r; break; } }
  return { rows, smallGain: small, p1db: p1 };
}

export const EXAMPLES = {
  rectifier: '# Half-wave rectifier with a smoothing capacitor and a load (one tone)\n.hb f1=1meg h=24\nV vs in 0 t1=5\nR rs in a 50\nD d1 a out is=1e-14 n=1\nC c1 out 0 1n\nR rl out 0 1k\n',
  fet: '# Square-law FET amplifier: harmonics of the drain (one tone)\n.hb f1=1G h=6\nV vdd vd 0 dc=3\nV vg g 0 dc=0.9 t1=0.2\nR rd vd d 100\nM m1 d g 0 20m 0.5 0\n',
  cubic: '# Cubic amplifier, two tones: third-order intermodulation\n.hb f1=1G f2=1.1G order=5\nV v1 g1 0 t1=0.05 t2=0\nV v2 g2 0 t1=0 t2=0.05\nR ra g1 g 1k\nR rb g2 g 1k\nG g1 out 0 g 0 poly 0.02 0 -0.4\nR rl out 0 50\n',
  tanh: '# Limiting amplifier: compression of the fundamental (one tone)\n.hb f1=1G h=7\nV vi g 0 t1=0.2\nT t1 out 0 g 0 0.04 0.15\nR rl out 0 50\n',
};

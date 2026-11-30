/* SPDX-License-Identifier: Apache-2.0 */
/**
 * traction.js — traction and railway supply for the Grid study add-on (0.12 EC.11.2; DOM-free, 64-bit).
 *
 * dcTraction: a single line fed by DC substations (each an open-circuit voltage Voc behind an internal resistance Rs, no regeneration back into the
 * rectifier), the overhead line and running rails as one loop resistance rLoop per km, trains as constant-power loads (P kW, negative = braking
 * power fed back). Nodes are the substations and trains in order along the line; the network is solved by nodal analysis and the constant-power
 * trains by fixed-point iteration on I = P / V. Method: any text on DC traction power-supply simulation (e.g. Hill & Cai, IEE Proc. B 1994 style
 * load-flow); the closed form for one train and one substation is V = (Voc + sqrt(Voc^2 - 4 R P)) / 2 with R = Rs + rLoop d, used by the test.
 * A rectifier that cannot take regenerated power is modeled: a substation current below zero is held at zero by switching that substation off and
 * re-solving (up to 20 rounds); the braking train then pushes the voltage up and the unused power is reported as "not absorbed".
 *
 * acFeed: one train on a single-phase AC line from one feed point: V = Us - z d I with I = conj(S / V), S = P (1 + j tan phi), solved by iteration.
 * (The 2 x 25 kV autotransformer system and rail-return currents are not modeled.)
 */
import { solveLinear } from '../network/numeric.js';

export function dcTraction({ Voc, Rs, rLoop, substations, trains, Umin = 0, Umax = Infinity }) {
  const bad = [];
  if (!(Voc > 0)) bad.push('Voc'); if (!(Rs >= 0)) bad.push('Rs'); if (!(rLoop >= 0)) bad.push('rLoop');
  if (!Array.isArray(substations) || !substations.length) bad.push('substations');
  if (bad.length) return { ok: false, bad };
  const nodes = [];
  substations.forEach((s, k) => nodes.push({ kind: 'sub', id: s.id || 'S' + (k + 1), x: Number(s.x), on: true }));
  (trains || []).forEach((tr, k) => nodes.push({ kind: 'train', id: tr.id || 'T' + (k + 1), x: Number(tr.x), P: Number(tr.P) * 1000 }));
  if (nodes.some((n) => !Number.isFinite(n.x) || (n.kind === 'train' && !Number.isFinite(n.P)))) return { ok: false, bad: ['positions'] };
  nodes.sort((a, b) => a.x - b.x || (a.kind === 'sub' ? -1 : 1));
  const n = nodes.length, V = new Float64Array(n).fill(Voc);
  let Isub = new Float64Array(n), iterations = 0, rounds = 0, notAbsorbed = 0, blocked = false;
  for (; rounds < 20; rounds++) {
    for (let it = 0; it < 200; it++) {
      iterations++;
      const G = Array.from({ length: n }, () => new Float64Array(n)), b = new Float64Array(n);
      for (let i = 0; i + 1 < n; i++) { const d = nodes[i + 1].x - nodes[i].x, g = d > 0 ? 1 / Math.max(rLoop * d, 1e-9) : 1e9; G[i][i] += g; G[i + 1][i + 1] += g; G[i][i + 1] -= g; G[i + 1][i] -= g; }
      nodes.forEach((nd, i) => { if (nd.kind === 'sub' && nd.on) { const g = 1 / Math.max(Rs, 1e-9); G[i][i] += g; b[i] += g * Voc; } else if (nd.kind === 'train') b[i] -= nd.P / Math.max(V[i], 1); });
      const x = solveLinear(G.map((r) => [...r]), [...b]);
      if (!x) return { ok: false, bad: ['singular'] };
      let dv = 0; for (let i = 0; i < n; i++) { dv = Math.max(dv, Math.abs(x[i] - V[i])); V[i] = x[i]; }
      if (dv < 1e-9) break;
    }
    nodes.forEach((nd, i) => { Isub[i] = nd.kind === 'sub' && nd.on ? (Voc - V[i]) / Math.max(Rs, 1e-9) : 0; });
    const off = nodes.filter((nd, i) => nd.kind === 'sub' && nd.on && Isub[i] < -1e-9);
    if (!off.length) break;
    if (off.length === nodes.filter((nd) => nd.kind === 'sub' && nd.on).length) {   // nobody can take the power: the braking trains give none back
      for (const nd of nodes) { if (nd.kind === 'train' && nd.P < 0) { notAbsorbed += -nd.P; nd.P = 0; } if (nd.kind === 'sub') nd.on = true; }
      blocked = true; continue;
    }
    for (const o of off) o.on = false;
  }
  if (nodes.some((nd, i) => nd.kind === 'train' && !(V[i] > 0))) return { ok: false, bad: ['collapse'] };
  let Psub = 0, Ptrain = 0, loss = 0;
  nodes.forEach((nd, i) => { if (nd.kind === 'sub') Psub += Isub[i] * Voc; else Ptrain += nd.P; });
  for (let i = 0; i + 1 < n; i++) { const d = nodes[i + 1].x - nodes[i].x, g = d > 0 ? 1 / Math.max(rLoop * d, 1e-9) : 1e9; loss += g * (V[i] - V[i + 1]) ** 2; }
  nodes.forEach((nd, i) => { if (nd.kind === 'sub') loss += Isub[i] * Isub[i] * Rs; });
  const rows = nodes.map((nd, i) => ({ id: nd.id, kind: nd.kind, x: nd.x, V: V[i], I: nd.kind === 'sub' ? Isub[i] : nd.P / V[i], P: nd.kind === 'sub' ? Isub[i] * V[i] / 1000 : nd.P / 1000, on: nd.on !== false }));
  const trainRows = rows.filter((r) => r.kind === 'train');
  const vMinTrain = trainRows.length ? Math.min(...trainRows.map((r) => r.V)) : Voc, vMaxAll = Math.max(...rows.map((r) => r.V));
  return { ok: true, rows, Psub: Psub / 1000, Ptrain: Ptrain / 1000, loss: loss / 1000, balance: Math.abs(Psub - Ptrain - loss) / 1000, vMinTrain, vMaxAll,
    underVoltage: trainRows.filter((r) => r.V < Umin).map((r) => r.id), overVoltage: rows.filter((r) => r.V > Umax).map((r) => r.id), iterations, rounds: rounds + 1, regenerationBlocked: blocked || nodes.some((nd) => nd.kind === 'sub' && !nd.on), notAbsorbed: notAbsorbed / 1000 };
}
export function acFeed({ Us, r, x, d, P, pf = 0.9 }) {
  if (!(Us > 0 && r >= 0 && x >= 0 && d >= 0 && P >= 0 && pf > 0 && pf <= 1)) return { ok: false, bad: ['input'] };
  const tan = Math.tan(Math.acos(pf)), S = [P * 1000, P * 1000 * tan], z = [r * d, x * d];
  let V = [Us, 0], I = [0, 0];
  for (let it = 0; it < 500; it++) {
    I = cconjDiv(S, V);
    const nv = [Us - (z[0] * I[0] - z[1] * I[1]), -(z[0] * I[1] + z[1] * I[0])];
    const dv = Math.hypot(nv[0] - V[0], nv[1] - V[1]); V = nv; if (dv < 1e-9) break;
  }
  const Vm = Math.hypot(V[0], V[1]), Im = Math.hypot(I[0], I[1]);
  return { ok: true, V: Vm, I: Im, drop: Us - Vm, dropPct: (Us - Vm) / Us * 100, loss: Im * Im * z[0] / 1000, approx: Im * (r * d * pf + x * d * Math.sqrt(1 - pf * pf)) };
}
// I = conj(S) / conj(V)  (S = P + jQ): returns [re, im]
function cconjDiv(S, V) { const num = [S[0], -S[1]], den = [V[0], -V[1]], m = den[0] * den[0] + den[1] * den[1]; return [(num[0] * den[0] + num[1] * den[1]) / m, (num[1] * den[0] - num[0] * den[1]) / m]; }

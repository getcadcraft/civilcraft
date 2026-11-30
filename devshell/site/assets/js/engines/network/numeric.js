/* SPDX-License-Identifier: Apache-2.0 */
/**
 * numeric.js — small deterministic helpers for cc-network (DOM-free, no imports): a real dense solve and complex arithmetic on [re, im] pairs.
 * Methods are plain Gaussian elimination with partial pivoting (any numerical-analysis text).
 */

/** Solve A x = b (A: n×n row arrays). Returns null when singular (pivot below `tiny` of the matrix scale). */
export function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  let scale = 0; for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  const tiny = Math.max(scale, 1e-300) * 1e-14;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) <= tiny) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
  return x;
}

export const C = (re = 0, im = 0) => [re, im];
export const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const cabs = (a) => Math.hypot(a[0], a[1]);
export const carg = (a) => Math.atan2(a[1], a[0]);
export const cconj = (a) => [a[0], -a[1]];
export const cscale = (a, k) => [a[0] * k, a[1] * k];
export const cpolar = (m, ang) => [m * Math.cos(ang), m * Math.sin(ang)];

/** Invert a complex n×n matrix (rows of [re, im] pairs) by Gauss–Jordan; returns null when singular. */
export function cinvert(A) {
  const n = A.length, M = A.map((r, i) => [...r.map((v) => [v[0], v[1]]), ...Array.from({ length: n }, (_, j) => (i === j ? [1, 0] : [0, 0]))]);
  let scale = 0; for (const r of A) for (const v of r) scale = Math.max(scale, cabs(v));
  const tiny = Math.max(scale, 1e-300) * 1e-14;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (cabs(M[r][c]) > cabs(M[p][c])) p = r;
    if (cabs(M[p][c]) <= tiny) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] = cdiv(M[c][k], d);
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f[0] || f[1]) for (let k = 0; k < 2 * n; k++) M[r][k] = csub(M[r][k], cmul(f, M[c][k])); }
  }
  return M.map((r) => r.slice(n));
}

/** Plain-data problem in the shared shape (docs/0.8-PROBLEMS-SPEC.md § 1; rule 29): the host registers it with the shell. */
export function problem(code, severity, text, about = [], extra = {}) {
  return { id: 'network:' + code + ':' + about.map((a) => a.id).join(','), code, severity, text, about, source: { kind: 'engine', name: 'cc-network' }, ...extra };
}

/* i18n-ignore-start: the English source of the solvers' messages; the same keys are in the lang/en.json of every add-on that carries a copy (lowvolt, gridstudy). */
/** The English text of what the solvers say where there is no page. A page in another language shows the add-on's translation (globalThis.ccI18n); Node and the tests read this table. */
export const MESSAGES = {
  'ccnet.fluid.link.node': 'Link {id} joins a node that does not exist.',
  'ccnet.fluid.nofixed': 'The network has no reservoir or fixed-pressure node, so the flows have no reference.',
  'ccnet.fluid.singular': 'The nodal equations are singular: part of the network is not connected to a reservoir, or a link is closed so that some nodes are cut off.',
  'ccnet.fluid.diverged': 'The iteration diverged (flows are not finite). Check pump curves and closed links.',
  'ccnet.fluid.noconverge': 'No steady solution after {n} iterations (largest continuity error {err}).',
  'ccnet.fluid.gascollapse': 'Node {id}: the pressure would be negative; the pipes cannot deliver this demand.',
  'ccnet.fluid.pumpreverse': 'Pump {id} would run backwards; its check valve closes it.',
  'ccnet.fluid.gasnote': 'Gas: isothermal long-pipe law, kinetic term neglected.',
  'ccnet.fluid.velocity': 'Link {id}: velocity {v} m/s is over {max} m/s.',
  'ccnet.fluid.barmin': 'Node {id}: pressure {p} bar is under {min} bar.',
  'ccnet.fluid.headmin': 'Node {id}: pressure head {h} m is under {min} m.',
  'ccnet.fluid.headmax': 'Node {id}: pressure head {h} m is over {max} m.',
  'ccnet.power.noslack': 'The system has no slack bus.',
  'ccnet.power.singular': 'The load-flow Jacobian is singular: the network is islanded or has a zero-impedance loop.',
  'ccnet.power.collapse': 'Voltage collapse: the load is beyond what the network can deliver (no real solution).',
  'ccnet.power.noconverge': 'The load flow did not converge (mismatch {mismatch} pu after {n} iterations).',
  'ccnet.power.overload': 'Branch {id} carries {s} MVA, over its {rating} MVA rating.',
  'ccnet.power.voltage': 'Bus {id}: voltage {v} pu is outside {lo}–{hi} pu.',
  'ccnet.prot.nopickup': 'At {i} A the {down} device does not operate.',
  'ccnet.prot.margin.before': 'At {i} A {up} operates before {down} ({tu} s vs {td} s); the grading margin is {cti} s.',
  'ccnet.prot.margin.after': 'At {i} A {up} operates only {margin} s after {down} ({tu} s vs {td} s); the grading margin is {cti} s.',
  'ccnet.prot.pickupload': '{id}: pickup {pickup} A is under 1.05 times the load current {load} A and may trip on load.',
  'ccnet.prot.pickupsens': '{id}: pickup {pickup} A is too close to the smallest fault {fault} A (want at most {max} A for a 1.5 margin).',
  'ccnet.prot.cabledamage': '{id}: at {i} A it clears in {t} s, longer than the cable can stand ({tc} s).',
  'ccnet.sc.faultbus': 'Fault bus {at} is not in the system.',
  'ccnet.sc.noground': 'Bus {at} has no zero-sequence path to ground, so a fault to ground there has no current in this model.',
  'ccnet.sc.faulttype': 'Unknown fault type {type}.',
  'ccnet.sc.dutybreak': 'Bus {id}: {amount} ({type}) is over the {rating} kA breaking rating.',
  'ccnet.sc.dutypeak': 'Bus {id}: peak {peak} kA is over the {rating} kA making rating.',
  'ccnet.stab.loadflow': 'The load flow has no solution to start from.',
  'ccnet.stab.machines': 'A stability study needs at least two machines (one can be an infinite bus).',
  'ccnet.stab.bus': 'Machine {id}: bus {bus} is not in the system.',
  'ccnet.stab.xd': 'Machine {id} needs a transient reactance above zero.',
  'ccnet.stab.h': 'Machine {id} needs an inertia constant H above zero.',
  'ccnet.stab.singular': 'The network cannot be reduced: it is islanded.',
  'ccnet.stab.faultbus': 'Fault bus {at} is not in the system.',
  'ccnet.stab.singularfault': 'The network cannot be reduced during or after the fault: opening those branches islands it.',
  'ccnet.stab.lost': 'Machines pull more than 180° apart {t} s after the start: synchronism is lost for this clearing time.',
  'ccnet.cdf.busline': 'bus line {n}',
  'ccnet.cdf.branchline': 'branch line {n}'
};
/* i18n-ignore-end */

/** The text of a key: the page's catalog when it has the key, else the English table; {fills} are filled either way. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  return s === undefined ? key : s.replace(/\{(\w+)\}/g, (m, k) => (k in fills ? String(fills[k]) : m));
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frame-analytical.js — the analytical model as something to look at and to hand on (0.14 MW.388). DOM-free, imports
 * only frame-model.js. The one copy that is edited is lib/frame/; tools/frame/sync.mjs copies it into the apps.
 *
 *   analyticalView(frame) → { nodes, members, supports, moves, leftOut, counts }   what the 3D view draws before a run
 *       frame = what a builder returns ({ model, nodes?, moves?, leftOut?, skipped?, locks? }); model in mm, Z up
 *       nodes   [{ id, p: [x, y, z], locked }]          members [{ id, gid, a, b, rel: { i, j } }]  (rel: an end has a freed action)
 *       supports [{ node, p, kind: 'fixed' | 'pinned' | 'other' }]
 *       moves   [{ gid, end: 'start' | 'end', from, to, d }]   an end carried onto the member it frames into, d mm moved
 *   supportKind(fix) → 'fixed' | 'pinned' | 'other'
 *   analyticalJson(frame, { app, name, elementOf }) → the file's object (format 'cadcraft-analytical-model', version 1)
 *   analyticalText(obj) → JSON text
 *   readAnalyticalJson(text|obj) → { model, warnings } | throws { code }   the nodes, members, supports, cases of such a file as a frame model
 *   LOCK_TOL → mm: a lock holds the node the model makes within this of its `from` spot
 *   normalLocks(list) → clean [{ from, at }]; lockAt(locks, p) → the lock holding point p (by `from`) or null
 */
import { cleanFrame, FORMAT, VERSION, ACTIONS } from './frame-model.js';

export const AM_FORMAT = 'cadcraft-analytical-model';
export const AM_VERSION = 1;
export const LOCK_TOL = 10;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const vec3 = (a) => (Array.isArray(a) && a.length === 3 && a.every((x) => Number.isFinite(Number(x)) && x !== null && x !== '') ? a.map(Number) : null);
const drawnId = (id) => String(id).replace(/\.\d+$/, '');

export function supportKind(fix) {
  if (fix.every(Boolean)) return 'fixed';
  if (fix[0] && fix[1] && fix[2] && !fix[3] && !fix[4]) return 'pinned';
  return 'other';
}

export function normalLocks(list) {
  const out = [];
  for (const l of Array.isArray(list) ? list.slice(0, 5000) : []) {
    const from = vec3(l?.from), at = vec3(l?.at);
    if (from && at && !out.some((o) => dist(o.from, from) <= LOCK_TOL)) out.push({ from, at });
  }
  return out;
}

export const lockAt = (locks, p) => (locks || []).find((l) => dist(l.from, p) <= LOCK_TOL) || null;

export function analyticalView(frame) {
  const m = frame.model, at = new Map(m.nodes.map((n) => [n.id, n]));
  const locks = frame.locks || [];
  const P = (n) => [n.x, n.y, n.z];
  const nodes = m.nodes.map((n) => ({ id: n.id, p: P(n), locked: locks.some((l) => dist(l.at, P(n)) <= LOCK_TOL) }));
  const members = m.members.map((b) => ({ id: b.id, gid: drawnId(b.id), a: P(at.get(b.i)), b: P(at.get(b.j)), rel: { i: b.rel.i.some(Boolean), j: b.rel.j.some(Boolean) } }));
  const supports = m.supports.map((s) => ({ node: s.node, p: P(at.get(s.node)), kind: supportKind(s.fix) }));
  const moves = (frame.moves || []).map((x) => ({ ...x }));
  const leftOut = (frame.leftOut || []).map((x) => ({ ...x }));
  return { nodes, members, supports, moves, leftOut, counts: { nodes: nodes.length, members: members.length, supports: supports.length, moved: moves.length, locked: nodes.filter((n) => n.locked).length, leftOut: leftOut.length } };
}

/** The file others read. Units are stated in it; every number is in them. */
export function analyticalJson(frame, { app = '', name = '', elementOf = null } = {}) {
  const m = frame.model;
  const sec = new Map(m.sections.map((s) => [s.id, s])), mat = new Map(m.materials.map((s) => [s.id, s]));
  const of = elementOf || ((b) => drawnId(b.id));
  return {
    format: AM_FORMAT, version: AM_VERSION,
    name: name || m.name || '', app,
    units: { length: 'mm', force: 'N', stress: 'MPa', moment: 'N*mm', density: 'kg/m3', area: 'mm2', inertia: 'mm4', angle: 'deg', axes: 'global X, Y, Z with Z up' },   // i18n-ignore: file text: the unit note written into the analytical model file
    releaseOrder: ACTIONS,
    nodes: m.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y, z: n.z })),
    members: m.members.map((b) => {
      const s = sec.get(b.section), g = mat.get(b.material);
      return { id: b.id, ends: [b.i, b.j], section: { name: s.name, A: s.A, Iy: s.Iy, Iz: s.Iz, J: s.J }, material: { name: g.name, E: g.E, G: g.G, rho: g.rho }, E: g.E, roll: b.roll, releases: { i: [...b.rel.i], j: [...b.rel.j] }, element: of(b) };
    }),
    supports: m.supports.map((s) => ({ node: s.node, kind: supportKind(s.fix), fix: [...s.fix], ...(s.k ? { k: [...s.k] } : {}) })),
    cases: m.cases.map((c) => ({ id: c.id, name: c.name, kind: c.kind, selfWeight: c.selfWeight, loads: c.loads })),
    combinations: m.combos.map((c) => ({ id: c.id, name: c.name, factors: c.factors })),
    notIncluded: { plates: (m.plates || []).length, leftOut: (frame.leftOut || []).length },
    counts: { nodes: m.nodes.length, members: m.members.length, supports: m.supports.length },
  };
}
export const analyticalText = (obj) => JSON.stringify(obj, null, 2) + '\n';

/** A saved analytical model → a frame model (a file written by analyticalJson). */
export function readAnalyticalJson(src) {
  let j = src;
  if (typeof src === 'string') { try { j = JSON.parse(src); } catch { throw { code: 'not-json' }; } }
  if (!j || typeof j !== 'object' || j.format !== AM_FORMAT) throw { code: 'not-analytical' };
  if (!Number.isInteger(j.version) || j.version < 1) throw { code: 'no-version' };
  if (j.version > AM_VERSION) throw { code: 'newer', version: j.version };
  const secKey = (s) => [s?.name, s?.A, s?.Iy, s?.Iz, s?.J].join('|'), matKey = (g) => [g?.name, g?.E, g?.G, g?.rho].join('|');
  const sections = new Map(), materials = new Map();
  const members = (Array.isArray(j.members) ? j.members : []).map((b) => {
    const sk = secKey(b?.section), mk = matKey(b?.material);
    if (!sections.has(sk)) sections.set(sk, { id: 's' + (sections.size + 1), ...b?.section });
    if (!materials.has(mk)) materials.set(mk, { id: 'g' + (materials.size + 1), ...b?.material });
    return { id: b?.id, i: b?.ends?.[0], j: b?.ends?.[1], section: sections.get(sk).id, material: materials.get(mk).id, roll: b?.roll ?? 0, rel: b?.releases, from: { app: 'analytical', ref: String(b?.element ?? '') } };
  });
  return cleanFrame({ format: FORMAT, version: VERSION, name: j.name, nodes: j.nodes, materials: [...materials.values()], sections: [...sections.values()], members, supports: (j.supports || []).map((s) => ({ node: s.node, fix: s.fix, k: s.k })), cases: j.cases, combos: j.combinations });
}

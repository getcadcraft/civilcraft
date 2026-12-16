/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words here. */
/**
 * handles.js — cc-nodes: which of a selected node's typed values can be dragged in the 3D view, where each arrow sits, and what a drag gives.
 * DOM-free and in millimetres; the editor (assets/js/app-nodes-handles.js) draws the arrows and the host scales them into its view.
 *
 *   handlesFor(graph, id, result) → [{ port, comp, kind: 'axis'|'point'|'radius'|'height'|'distance'|'size', axis: 0|1|2|null, at, dir, value, min }]
 *       result = Evaluator.run(): a wired input takes its value from there (a list: its first item). Only a node with its eye on has handles,
 *       and a value fed by a wire has none. comp = which of x, y, z of a point setting (null for a number).
 *   axisParam(at, dir, origin, rayDir)   how far along at + t·dir the pointer's ray comes closest (null: the ray looks along the axis)
 *   dragValue(h, t0, t, { step, free })  the new value after the pointer went from t0 to t
 *   niceStep(mmPerPixel)                 the 1-2-5 step a drag snaps to at this zoom
 */
import { BY_ID } from './library.js';
import * as N from '../nurbs/index.js';

const RAD = Math.PI / 180;
const UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const MIN_SIZE = 0.001;   // a radius or height cannot be dragged to nothing

const along = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : null; };
/** A direction across `n`, at 45° to the two plain ones, so a radius arrow does not lie on a centre's x or y arrow. */
function across(n) {
  const p = unit(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], n)), q = cross(n, p);
  return unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]]);
}

/** Where a radius / height arrow sits, per node type: v(name) = that input's value. */
const SIZES = {
  circle: { radius: (v) => { const n = unit(v('normal')); if (!n) return null; const d = across(n); return { at: along(v('center'), d, v('radius')), dir: d }; } },
  arc: { radius: (v) => { const a = (v('from') + v('to')) / 2 * RAD, d = [Math.cos(a), Math.sin(a), 0]; return { at: along(v('center'), d, v('radius')), dir: d }; } },
  polar: { radius: (v) => { const a = v('angle') * RAD, d = [Math.cos(a), Math.sin(a), 0]; return { at: along(v('center'), d, v('radius')), dir: d }; } },
  solid_cylinder: {
    radius: (v) => { const n = unit(v('axis')); if (!n) return null; const d = across(n); return { at: along(along(v('base'), n, v('height') / 2), d, v('radius')), dir: d }; },
    height: (v) => { const n = unit(v('axis')); return n && { at: along(v('base'), n, v('height')), dir: n }; },
  },
  solid_sphere: { radius: (v) => { const d = across([0, 0, 1]); return { at: along(v('center'), d, v('radius')), dir: d }; } },
  // the distance of an offset: from the middle of the surface along its normal there
  offset_surface: { distance: (v) => {
    const s = v('surface'); if (!s) return null;
    const [u0, u1] = N.surface.domainU(s), [v0, v1] = N.surface.domainV(s), u = (u0 + u1) / 2, w = (v0 + v1) / 2;
    const d = unit(N.surface.normal(s, u, w));
    return d && { at: along(N.surface.point(s, u, w), d, v('distance')), dir: d };
  } },
};

export function handlesFor(graph, id, result = null) {
  const node = graph && id ? graph.node(id) : null;
  if (!node || !node.show) return [];
  const def = BY_ID[node.type], wired = (name) => graph.wiresInto(id, name).length > 0;
  const value = (name) => {
    const p = def.ins.find((x) => x.name === name), w = graph.wiresInto(id, name)[0];
    let v = w ? result?.values?.[w.from.node]?.[w.from.port] : node.params[name] ?? p?.def;
    while (Array.isArray(v) && (p.type !== 'point' && p.type !== 'vector' || typeof v[0] !== 'number')) v = v[0];
    if (p.type === 'surface') return v ?? null;
    if (p.type === 'point' || p.type === 'vector') return v && v.length === 3 && [...v].every(Number.isFinite) ? [...v] : null;
    return Number.isFinite(v) ? v : null;
  };
  const out = [];
  const add = (h) => { if (h.at.every(Number.isFinite) && h.dir.every(Number.isFinite)) out.push(h); };

  if (node.type === 'point') {
    const at = ['x', 'y', 'z'].map(value);
    if (at.every((x) => x !== null)) ['x', 'y', 'z'].forEach((port, k) => { if (!wired(port)) add({ port, comp: null, kind: 'axis', axis: k, at, dir: UNIT[k], value: at[k] }); });
    return out;
  }
  for (const p of def.ins) {
    if (p.type !== 'point' || p.list || p.multi || p.hidden || wired(p.name)) continue;
    const at = value(p.name);
    if (at) for (let k = 0; k < 3; k++) add({ port: p.name, comp: k, kind: 'point', axis: k, at, dir: UNIT[k], value: at[k] });
  }
  for (const [port, place] of Object.entries(SIZES[node.type] || {})) {
    if (wired(port)) continue;
    // every other input the place needs must have a value
    let missing = false;
    const v = (name) => { const x = value(name); if (x === null) { missing = true; return name === 'surface' ? null : [0, 0, 0]; } return x; };
    const spot = place(v);
    if (spot && !missing) add({ port, comp: null, kind: port, axis: null, at: spot.at, dir: spot.dir, value: value(port), ...(port === 'distance' ? {} : { min: MIN_SIZE }) });
  }
  // a box's size: one arrow on the middle of each far face
  if (node.type === 'solid_box' && !wired('size')) {
    const c = value('corner'), size = value('size');
    if (c && size) for (let k = 0; k < 3; k++) add({ port: 'size', comp: k, kind: 'size', axis: k, at: c.map((x, j) => x + size[j] * (j === k ? 1 : 0.5)), dir: UNIT[k], value: size[k], min: MIN_SIZE });
  }
  return out;
}

export function axisParam(at, dir, origin, rayDir) {
  const u = unit(dir), r = unit(rayDir);
  if (!u || !r) return null;
  const w = [at[0] - origin[0], at[1] - origin[1], at[2] - origin[2]];
  const b = u[0] * r[0] + u[1] * r[1] + u[2] * r[2], rest = 1 - b * b;
  if (rest < 1e-4) return null;
  const d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2], e = r[0] * w[0] + r[1] * w[1] + r[2] * w[2];
  return (b * e - d) / rest;
}

export function niceStep(mmPerPixel) {
  const s = mmPerPixel * 2;
  if (!(s > 0) || !Number.isFinite(s)) return 0;
  const p = 10 ** Math.floor(Math.log10(s)), m = s / p;
  return m < 2 ? p : m < 5 ? 2 * p : 5 * p;
}

export function dragValue(h, t0, t, { step = 0, free = false } = {}) {
  const dt = t - t0;
  if (!Number.isFinite(dt)) return h.value;
  if (!free && step && Math.abs(dt) < step / 2) return h.value;
  let v = h.value + dt;
  if (!free && step) v = Math.round(v / step) * step;
  v = +v.toFixed(9);
  if (h.min !== undefined) v = Math.max(v, h.min);
  return v;
}

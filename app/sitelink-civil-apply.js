/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sitelink-civil-apply.js — 0.13 FX.720 P6 (lane site-pointcloud): CivilCraft applies a change request that BimCraft sent through the site link. No DOM.
 *
 *   applyChange(project, change, { zAt, seed, streets } = {}) → { ok, problems: [code…], applied: [what was changed…] }
 *
 * `change` is a cleaned `cadcraft-site-change` (lib/sitelink readChange), already turned into PROJECT units and absolute project coordinates by sitelink-civil.js:
 *   id 'wall:<padId>:<edge>'  set { thickness, topA, topB }   the pad's retaining wall on edge <edge> (pad point k to k + 1)
 *       thickness  → the pad's wall thickness (sides.wallT). It is ONE setting for all walls of the pad, so every wall of that pad takes it ("pad.wall.all" in `applied`).
 *       topA, topB → the design level of the pad's corner at the start and at the end of the edge (the pad's own level for a wall that holds the pad up). A wall whose top is
 *                    the existing ground (a cut wall) is not moved by this; the problem list is empty either way, and `applied` says which corners moved.
 *   id 'lot:<parkingId>'      set { boundary [[x, y]], angle, traffic, region, stallW, stallL, aisleW }   the lot record is changed and rebuilt (parking-apply buildLot)
 * Everything is checked here again (the change came from another app): a value outside its range, an unknown id or key, an edge that is not a wall, a region the table
 * does not have, a boundary that gives no stalls are REFUSED with a code and nothing is changed. One undo step per change (project.change for a wall, buildLot's own step for a lot).
 * Codes: bad_change, unknown_id, unknown_pad, unknown_lot, not_a_wall, bad_value (with `key`), no_values, then buildLot's own (boundary, nofit, …).
 */
import { t } from './i18n.js';
import { cleanSides, sideDefaults } from './sides.js';
import * as K from './parking.js';
import { buildLot } from './parking-apply.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
export const WALL_KEYS = ['thickness', 'topA', 'topB'];
export const LOT_KEYS = ['boundary', 'angle', 'traffic', 'region', 'stallW', 'stallL', 'aisleW'];
const refuse = (code, extra = {}) => ({ ok: false, problems: [code], applied: [], ...extra });

/** 'wall:p3:2' → { kind: 'wall', pad: 'p3', edge: 2 }; 'lot:pk1' → { kind: 'lot', lot: 'pk1' }; anything else null. */
export function parseId(id) {
  const w = /^wall:([A-Za-z0-9_-]{1,40}):(\d{1,5})$/.exec(String(id));
  if (w) return { kind: 'wall', pad: w[1], edge: Number(w[2]) };
  const l = /^lot:([A-Za-z0-9_-]{1,40})$/.exec(String(id));
  return l ? { kind: 'lot', lot: l[1] } : null;
}

function wallChange(project, p, set) {
  const pad = (project.state.pads || []).find((d) => d.id === p.pad);
  if (!pad) return refuse('unknown_pad');
  const n = pad.pts.length;
  if (p.edge >= n) return refuse('not_a_wall');
  const e = pad.sides?.edges?.[p.edge];
  if (!e || !e.wall) return refuse('not_a_wall');
  const units = project.state.units === 'm' ? 'm' : 'ft';
  const want = {};
  if ('thickness' in set) { if (!(fin(set.thickness) && set.thickness > 0 && set.thickness <= 100)) return refuse('bad_value', { key: 'thickness' }); want.thickness = set.thickness; }
  for (const k of ['topA', 'topB']) if (k in set) { if (!(fin(set[k]) && Math.abs(set[k]) < 1e6)) return refuse('bad_value', { key: k }); want[k] = set[k]; }
  if (!Object.keys(want).length) return refuse('no_values');
  const applied = [];
  project.change(t('pcx.apply.wall'), (s) => {
    const d = s.pads.find((q) => q.id === p.pad);
    if (want.thickness !== undefined) {
      const sides = cleanSides({ ...sideDefaults(units), ...d.sides, wallT: want.thickness }, units, n);
      if (sides) d.sides = sides;
      applied.push('thickness', 'pad.wall.all');
    }
    for (const [key, k] of [['topA', p.edge], ['topB', (p.edge + 1) % n]]) {
      if (want[key] === undefined) continue;
      d.pts = d.pts.map((c, i) => (i === k ? { ...c, z: want[key] } : c));   // a corner carries its own level (0.10.1 #1970); the pad then slopes between corners
      applied.push(key);
    }
  });
  return { ok: true, problems: [], applied };
}

function lotChange(project, p, set, ctx) {
  const rec = (project.state.parking || []).find((r) => r.id === p.lot);
  if (!rec) return refuse('unknown_lot');
  const units = project.state.units === 'm' ? 'm' : 'ft';
  const opts = {}, input = { id: rec.id, name: rec.name, boundary: rec.boundary, opts };
  if ('boundary' in set) {
    const b = set.boundary;
    if (!Array.isArray(b) || b.length < 3 || b.length > 4000) return refuse('bad_value', { key: 'boundary' });
    const pts = [];
    for (const q of b) { if (!Array.isArray(q) || !fin(q[0]) || !fin(q[1]) || Math.abs(q[0]) > 1e9 || Math.abs(q[1]) > 1e9) return refuse('bad_value', { key: 'boundary' }); pts.push({ x: q[0], y: q[1] }); }
    input.boundary = pts;
  }
  if ('angle' in set) { if (!K.ANGLES.includes(set.angle)) return refuse('bad_value', { key: 'angle' }); opts.angle = set.angle; }
  if ('traffic' in set) { if (set.traffic !== 'one' && set.traffic !== 'two') return refuse('bad_value', { key: 'traffic' }); opts.traffic = set.traffic; }
  if ('region' in set) { if (typeof set.region !== 'string' || !K.REGION_IDS.includes(set.region)) return refuse('bad_value', { key: 'region' }); opts.region = set.region; }
  for (const k of ['stallW', 'stallL', 'aisleW']) if (k in set) { if (!(fin(set[k]) && set[k] > 0 && set[k] <= 1000)) return refuse('bad_value', { key: k }); opts[k] = set[k]; }
  if (!Object.keys(set).length) return refuse('no_values');
  // a changed region or angle takes that region's / angle's sizes unless the request names them: drop the sizes typed earlier so the table's apply
  if (('region' in set || 'angle' in set) && !('stallW' in set) && !('stallL' in set) && !('aisleW' in set)) for (const k of ['stallW', 'stallL', 'aisleW']) if (rec.opts?.[k] !== undefined) opts[k] = undefined;
  const zAt = ctx.zAt || ((x, y) => { const z = project.eg?.().surface?.elevationAt?.(x, y); return Number.isFinite(z) ? z : null; });
  const r = buildLot(project, input, { zAt, seed: ctx.seed || [], streets: ctx.streets || null });
  if (!r.ok) return { ok: false, problems: (r.problems || []).map((q) => q.code || 'nofit'), applied: [] };
  return { ok: true, problems: [], applied: Object.keys(set), counts: r.layout?.counts || null };
}

export function applyChange(project, change, ctx = {}) {
  if (!project || !project.state || !change || typeof change !== 'object' || !change.set || typeof change.set !== 'object') return refuse('bad_change');
  const p = parseId(change.id);
  if (!p) return refuse('unknown_id');
  const keys = Object.keys(change.set), allowed = p.kind === 'wall' ? WALL_KEYS : LOT_KEYS;
  const odd = keys.find((k) => !allowed.includes(k));
  if (odd) return refuse('bad_value', { key: odd });
  if (!keys.length) return refuse('no_values');
  return p.kind === 'wall' ? wallChange(project, p, change.set) : lotChange(project, p, change.set, ctx || {});
}

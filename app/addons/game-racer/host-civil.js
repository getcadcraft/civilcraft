/* SPDX-License-Identifier: Apache-2.0 */
/**
 * host-civil.js — Blueprint Racer in CivilCraft (add-on API 1.4). The one file that knows CivilCraft; main.js uses it only where the page has no
 * api.doc. CivilCraft has no commands and no drawing document to write back into, so here the game takes its circuit from the PROJECT:
 *   a road (alignment): its centerline in plan, its heights from the design profile when it has one (api: project.designProfile(a).elevationAt(sta)),
 *                       otherwise from the existing ground (project.eg().surface.elevationAt(x, y)); no heights at all = a flat circuit
 *   an open road        is driven out and back: the way back runs beside it, `LOOP` of the road's long side away. A road that ends where it starts is one loop.
 * Plan x, y and heights are all in the PROJECT'S units (feet or meters): the engine only needs them to agree, it scales the long side to 420 m
 * and the heights with it, so nothing is converted. `hills` makes the heights taller (the scaling flattens a long road).
 * No DOM except the page lookups in civilHost(); alignmentEntities() is pure and is tested in Node (bin/test-racer.mjs).
 */
import { buildTrack, LONG_SIDE } from './lib/track.js';
import { demoEntities, TRACK_NAMES } from './lib/ents.js';

export const LOOP = 0.1;                  // the way back runs this fraction of the road's long side beside it (about 40 m of game, room for two road widths)
export const HILLS = [1, 2, 4, 8];

/** The roads of a project: [{ id, name, ok, length }]. */
export function roads(project) {
  const st = project && project.state;
  return ((st && st.alignments) || []).map((a) => { let al = null; try { al = project.alignment(a); } catch { al = null; } return { id: a.id, name: a.name || a.id, ok: !!(al && al.ok), length: al && al.ok ? al.length : 0 }; });
}

/**
 * The circuit of one road as a drawing entity the engine reads: { entities, source, units, length, closed } or { error }.
 *   source: 'design' (the profile), 'ground' (the existing ground), 'flat'.   hills: the factor on the heights (1 = as they are).
 */
export function alignmentEntities(project, id, { hills = 1, surface } = {}) {
  const st = project && project.state, a = st && (st.alignments || []).find((x) => x.id === id);
  if (!a) return { error: 'none' };
  let al = null; try { al = project.alignment(a); } catch { al = null; }
  if (!al || !al.ok || !(al.length > 0)) return { error: 'bad' };
  const n = Math.max(40, Math.min(180, Math.round(al.length / 4)));
  // sampled by station (polyline() only cuts arcs and spirals: a straight road would be two points), with the key stations so a corner stays a corner
  const stas = new Set(); for (let i = 0; i <= n; i++) stas.add(Number((al.start + (al.length * i) / n).toFixed(6)));
  if (typeof al.keyStations === 'function') for (const k of al.keyStations()) stas.add(Number(k.sta.toFixed(6)));
  const poly = [...stas].sort((x, y) => x - y).map((sta) => { const q = al.pointAt(sta); return { x: q.x, y: q.y, sta }; });
  if (poly.length < 3) return { error: 'bad' };
  let prof = null;
  if ((a.pvis || []).length >= 2 && typeof project.designProfile === 'function') { try { const p = project.designProfile(a); prof = p && p.ok ? p : null; } catch { prof = null; } }
  let sf = surface;
  if (sf === undefined) { try { sf = project.eg().surface || null; } catch { sf = null; } }
  const zAt = (p, src) => { const v = src === 'design' ? prof.elevationAt(p.sta) : sf.elevationAt(p.x, p.y, 1e-6); return Number.isFinite(v) ? v : null; };
  let source = prof ? 'design' : sf ? 'ground' : 'flat';
  let zs = source === 'flat' ? null : poly.map((p) => zAt(p, source));
  if (zs && zs.every((v) => v === null)) { if (source === 'design' && sf) { source = 'ground'; zs = poly.map((p) => zAt(p, 'ground')); } if (zs.every((v) => v === null)) { source = 'flat'; zs = null; } }
  if (zs) {   // a station or point outside the profile or the surface takes the nearest height that is known
    let last = zs.find((v) => v !== null); for (let i = 0; i < zs.length; i++) { if (zs[i] === null) zs[i] = last; else last = zs[i]; }
    const lo = Math.min(...zs), k = Number(hills) > 0 ? Number(hills) : 1;
    zs = zs.map((v) => lo + (v - lo) * k);
  }
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y);
  const long = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const first = poly[0], end = poly[poly.length - 1];
  const closed = Math.hypot(end.x - first.x, end.y - first.y) < 0.02 * al.length;
  let pts;
  if (closed) pts = poly.slice(0, -1).map((p, i) => ({ x: p.x, y: p.y, z: zs ? zs[i] : undefined }));
  else {
    const d = LOOP * long;
    const out = poly.map((p, i) => ({ x: p.x, y: p.y, z: zs ? zs[i] : undefined }));
    const back = poly.map((p, i) => {   // beside the road, on its left; the ground there when the heights are the ground's
      const dir = al.pointAt(p.sta).dir, x = p.x - Math.sin(dir) * d, y = p.y + Math.cos(dir) * d;
      let z = zs ? zs[i] : undefined;
      if (zs && source === 'ground') { const g = sf.elevationAt(x, y, 1e-6); if (Number.isFinite(g)) { const lo = Math.min(...poly.map((q) => zAt(q, 'ground')).filter((v) => v !== null)); z = lo + (g - lo) * (Number(hills) > 0 ? Number(hills) : 1); } }
      return { x, y, z };
    }).reverse();
    pts = out.concat(back);
  }
  // the start line (the ring's first point) and the grid behind it must sit on a straight: turn the ring to start where the stretch round it (behind for the grid, ahead for the first seconds) bends and climbs least
  { const m = pts.length, w = Math.max(4, Math.round(m * 0.12)), head = (i) => { const a = pts[i % m], b = pts[(i + 1) % m]; return Math.atan2(b.y - a.y, b.x - a.x); };
    const turn = (i) => { let sum = 0; for (let k = -w; k < w; k++) { let d = head(i + k + 1 + m) - head(i + k + m); d = Math.atan2(Math.sin(d), Math.cos(d)); sum += Math.abs(d); const a = pts[(i + k + m) % m], b = pts[(i + k + 1 + m) % m], run = Math.hypot(b.x - a.x, b.y - a.y); if (run > 0 && Number.isFinite(a.z) && Number.isFinite(b.z)) sum += 4 * Math.abs(b.z - a.z) / run; } return sum; };   // a bend and a steep grade both count
    const from = closed ? 0 : w, to = closed ? m : Math.floor(m / 2) - w;   // an open road: on the way out, not on the way back
    let best = from, bv = Infinity; for (let i = from; i < to; i++) { const v = turn(i + m) - 1e-9 * (i - from); if (v < bv) { bv = v; best = i; } }
    pts = pts.slice(best).concat(pts.slice(0, best)); }
  return { entities: [{ type: 'poly', closed: true, layer: 'RACE-LINE', pts }], source, units: st.units === 'm' ? 'm' : 'ft', length: al.length, closed };
}

/** What main.js asks of a host: the pieces that differ from CadCraft. api = the add-on's API, t = its strings. */
export function civilHost(api, t) {
  const C = () => window.civilcraft;
  const project = () => (C() && C().project) || null;
  const unitOf = () => (project()?.state?.units === 'm' ? 'm' : 'ft');
  const say = (m) => { try { C()?.say?.(String(m)); } catch { /* the status line is gone */ } try { api.log(String(m)); } catch { /* none */ } };
  return {
    name: 'civilcraft',
    say,
    /** The Circuit box: the project's roads first, then the demo circuits (driven from memory, nothing is drawn). */
    trackOptions() {
      const r = roads(project()).filter((x) => x.ok).map((x) => ['al:' + x.id, t('civil.road', { name: x.name })]);
      return [...r, ...TRACK_NAMES.map((n) => [n, t('track.' + n)])];
    },
    /** The circuit for a race. → { track, virtual, name } (track null: nothing to race on) */
    circuit(s, note) {
      const pr = project(), want = String(s.track || '');
      let id = want.startsWith('al:') ? want.slice(3) : null;
      if (!id && !TRACK_NAMES.includes(want)) { const f = roads(pr).find((x) => x.ok); id = f ? f.id : null; }
      if (id) {
        const r = alignmentEntities(pr, id, { hills: s.hills });
        if (r.error) { note(t('civil.bad')); return { track: null, virtual: true, name: '' }; }
        const name = (pr.state.alignments.find((x) => x.id === id) || {}).name || id;
        const track = buildTrack(r.entities, { width: s.width });
        const how = track && !track.hasZ ? t('civil.flat') : r.source === 'design' ? t('civil.design', { k: s.hills }) : t('civil.ground', { k: s.hills });
        note(t('civil.note', { name, len: Math.round(r.length).toLocaleString(), unit: r.units === 'm' ? t('civil.unit.m') : t('civil.unit.ft'), how, loop: r.closed ? t('civil.loop') : t('civil.out') }));
        return { track, virtual: true, onPlan: !!track, name: t('civil.road', { name }) };
      }
      const demo = TRACK_NAMES.includes(want) ? want : 'hills';
      note(t('civil.demo', { name: t('track.' + demo) }));
      return { track: buildTrack(demoEntities(1, demo, s.width), { width: s.width }), virtual: true, name: t('track.' + demo) };
    },
    /** The plan view's mapping from the project's x, y to the screen of the page area the game lies over. */
    view: () => (C() && C().view) || null,
    units: unitOf,
  };
}

export { LONG_SIDE };

// SPDX-License-Identifier: Apache-2.0
/* i18n-ignore-file: the sentences here are the English fallback for a host with no catalog (keys audit.*, iface.*, verify.* in the host language file say the same) and file-format values */
/**
 * audit.js: ready audit rule sets over a model, as advisory Problems, host-free (0.10 booklet row BK.65, session bk-r3-checks-10).
 * No DOM. A host gathers plain data from its model (a thin adapter) and hands the result to the shared Problems store
 * (assets/js/problems.js): nothing here blocks anything, every finding can be accepted with a reason like any other problem.
 *
 *   RULE_SETS                         ['rooms', 'tags', 'lod', 'clashes', 'interfaces', 'verification', 'roofcover', 'roomarea']
 *   unnamedRooms(rooms, { isAutoName })           rooms = [{ id, number, name, level }] → those with no name, or a name the program gave
 *   missingTags(items)                            items = [{ id, kind: 'door' | 'window' | 'room' | 'device', tag, label, level }] → those with no tag
 *   clashPairs(clashes)                           clashes = [{ a: { id, label, discipline }, b: {…}, depth (mm) }] → Map 'a|b' (sorted) → [clash]
 *   auditProblems(input, { t, sets, cap }) → { problems, summary }
 *       input = { rooms, isAutoName, tagged, elements, stage, stageName, table, clashes, findings (interfaces.js), unverified: [{ id, label, source }],
 *                 attached (spatial.js roofCover walls), floorLevels (spatial.js roomArea levels, each with name and where(pt) → [x, y, z] in the
 *                 3D view | null), roomMin (mm²), fmtLen(mm), fmtArea(mm²) }
 *       summary = [{ set, checked, found }] for the sets that ran (the report's rule-set table)
 *   words(key, vars)                              the English sentences (a host with its own catalog passes t; keys are 'audit.*')
 */
import { lodGaps, requiredLod } from './stagelod.js';
import { interfaceProblems } from './interfaces.js';
import { roofCover, roomArea, ROOM_MIN_AREA } from './spatial.js';

export const RULE_SETS = ['rooms', 'tags', 'lod', 'clashes', 'interfaces', 'verification', 'roofcover', 'roomarea'];
export const AUDIT_CAP = 400;

const EN = {
  'audit.room.unnamed': 'Room {number} has no name of its own.',
  'audit.tag.door': 'Door {label} has no mark.',
  'audit.tag.window': 'Window {label} has no mark.',
  'audit.tag.room': 'Room {label} has no number.',
  'audit.tag.device': 'Device {label} has no tag.',
  'audit.lod.below': '{label} is at LOD {found}; the {stage} stage asks for LOD {required}.',
  'audit.lod.untagged': '{n} elements have no LOD tag, so they cannot be checked against LOD {required} for the {stage} stage.',
  'audit.clash': '{a} ({da}) runs into {b} ({db}).',
  'audit.unverified': '{label} was recognized from a {source} and has not been checked by a person.',
  'audit.roof.gone': '{label} has its top attached to a roof, floor or ceiling that is no longer in the model.',
  'audit.roof.lost': '{label} is attached to a roof that can no longer be worked out: the walls under that roof do not close round it.',
  'audit.roof.bare': '{label} is attached to a roof that is not above it anywhere along its {length}.',
  'audit.roof.part': '{label} is only partly under its roof. Not covered: {stretches}.',
  'audit.roof.low': '{label}: its roof is at or below the base of the wall, so the wall has no height there: {stretches}.',
  'audit.roof.partlow': '{label} is not covered by its roof for {stretches}, and the roof is at or below its base for {low}.',
  'audit.roof.stretch': '{length} starting {from} along',
  'audit.floor.overlap': '{a} and {b} claim the same floor: {area} ({level}).',
  'audit.floor.unclaimed': '{area} of {slab} belongs to no room.',
  'audit.floor.multi': '{room} stands on {n} slabs; it is checked against each of them.',
};
export function words(key, vars = {}) { return String(EN[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m)); }

export function unnamedRooms(rooms, { isAutoName = () => false } = {}) {
  return (rooms || []).filter((r) => { const n = String(r.name ?? '').trim(); return !n || isAutoName(n, r); });
}
export function missingTags(items) { return (items || []).filter((x) => !String(x.tag ?? '').trim()); }

export const pairKey = (a, b) => [a || 'other', b || 'other'].sort().join('|');
export function clashPairs(clashes) {
  const by = new Map();
  for (const c of clashes || []) { const k = pairKey(c.a?.discipline, c.b?.discipline); if (!by.has(k)) by.set(k, []); by.get(k).push(c); }
  return by;
}

export function auditProblems(input = {}, { t = null, sets = RULE_SETS, cap = AUDIT_CAP } = {}) {
  const say = (key, vars) => { if (t) { const s = t(key, vars); if (s && s !== key) return s; } return words(key, vars); };
  const out = [], summary = [];
  const ref = (x) => ({ kind: 'element', id: String(x.id), label: String(x.label || x.id) });
  const push = (p) => { if (out.length < cap) out.push(p); };
  const mk = (code, severity, key, vars, about, extra = {}) => ({ code, severity, msg: { key, vars }, text: say(key, vars), about, source: { name: 'audit' }, ...extra });

  if (sets.includes('rooms')) {
    const bad = unnamedRooms(input.rooms, { isAutoName: input.isAutoName });
    for (const r of bad) push(mk('audit.room.unnamed', 'warning', 'audit.room.unnamed', { number: r.number || '?' }, [ref({ id: r.id, label: [r.number, r.name].filter(Boolean).join(' ') || 'Room' })]));
    summary.push({ set: 'rooms', checked: (input.rooms || []).length, found: bad.length });
  }
  if (sets.includes('tags')) {
    const bad = missingTags(input.tagged);
    for (const x of bad) push(mk('audit.tag.' + x.kind, 'warning', 'audit.tag.' + x.kind, { label: x.label || '' }, [ref(x)]));
    summary.push({ set: 'tags', checked: (input.tagged || []).length, found: bad.length });
  }
  if (sets.includes('lod')) {
    const required = requiredLod(input.stage, input.table);
    const stage = input.stageName || input.stage || '';
    if (required !== null) {
      const g = lodGaps(input.elements, required);
      for (const e of g.below) push(mk('audit.lod.below', 'warning', 'audit.lod.below', { label: e.label || '', found: e.lod, required, stage }, [ref(e)],
        { req: { op: '>=', value: required, unit: 'LOD' }, found: { value: e.lod, unit: 'LOD' } }));
      if (g.untagged.length) push(mk('audit.lod.untagged', 'note', 'audit.lod.untagged', { n: g.untagged.length, required, stage }, g.untagged.slice(0, 50).map(ref), { part: 'untagged' }));
      summary.push({ set: 'lod', checked: (input.elements || []).length, found: g.below.length + (g.untagged.length ? 1 : 0), required, stage: input.stage, below: g.below.length, untagged: g.untagged.length });
    } else summary.push({ set: 'lod', checked: 0, found: 0, required: null, stage: input.stage || '' });
  }
  if (sets.includes('clashes')) {
    const list = input.clashes || [];
    for (const c of list) push(mk('audit.clash', 'warning', 'audit.clash', { a: c.a.label, b: c.b.label, da: c.a.discipline || 'other', db: c.b.discipline || 'other' }, [ref(c.a), ref(c.b)],
      { part: pairKey(c.a.discipline, c.b.discipline), found: Number.isFinite(c.depth) ? { value: Math.round(c.depth), unit: 'mm' } : undefined }));
    summary.push({ set: 'clashes', checked: input.clashChecked || 0, found: list.length, pairs: [...clashPairs(list)].map(([k, v]) => ({ pair: k, n: v.length })), stopped: !!input.clashStopped });
  }
  if (sets.includes('interfaces')) {
    const ps = interfaceProblems(input.findings || [], { t });
    for (const p of ps) push(p);
    summary.push({ set: 'interfaces', checked: input.interfaceChecked || 0, found: ps.length });
  }
  if (sets.includes('verification')) {
    const list = input.unverified || [];
    for (const u of list) push(mk('audit.unverified', 'note', 'audit.unverified', { label: u.label || '', source: u.source || 'drawing' }, [ref(u)]));
    summary.push({ set: 'verification', checked: input.verifyChecked || list.length, found: list.length });
  }
  const len = input.fmtLen || ((mm) => Math.round(mm) + ' mm');
  const area = input.fmtArea || ((mm2) => (Math.round(mm2 / 1e4) / 100).toFixed(2) + ' m²');
  if (sets.includes('roofcover')) {
    const found = roofCover(input.attached || []);
    const list = (runs) => runs.map((r) => say('audit.roof.stretch', { length: len(r.len), from: len(r.from) })).join('; ');
    for (const f of found) {
      const label = f.wall.label || '';
      const code = f.kind === 'part' && f.low.length ? 'partlow' : f.kind;
      const vars = code === 'gone' || code === 'lost' ? { label } : code === 'bare' ? { label, length: len(f.length) }
        : code === 'low' ? { label, stretches: list(f.low) } : code === 'part' ? { label, stretches: list(f.open) } : { label, stretches: list(f.open), low: list(f.low) };
      const mm = Math.round([...f.open, ...f.low].reduce((s, r) => s + r.len, 0));
      push(mk('audit.roof.' + code, 'warning', 'audit.roof.' + code, vars, [ref(f.wall)], mm ? { found: { value: mm, unit: 'mm' } } : {}));
    }
    summary.push({ set: 'roofcover', checked: (input.attached || []).length, found: found.length });
  }
  if (sets.includes('roomarea')) {
    const levels = input.floorLevels || [];
    const r = roomArea(levels, { min: input.roomMin > 0 ? input.roomMin : ROOM_MIN_AREA });
    const place = (L, at) => { const p = L.where ? L.where(at) : null; return p ? { where: { space: '3d', at: p } } : {}; };
    const m2 = (mm2) => ({ found: { value: Math.round(mm2 / 1e4) / 100, unit: 'm²' } });
    // a piece of floor has no id of its own: where it lies (to 0.1 m) tells one on a slab from another, and holds while the model does
    const spot = (at) => 'at' + Math.round(at[0] / 100) + ',' + Math.round(at[1] / 100);
    for (const o of r.overlaps) push(mk('audit.floor.overlap', 'warning', 'audit.floor.overlap', { a: o.a.label, b: o.b.label, area: area(o.area), level: o.level.name || '' }, [ref(o.a), ref(o.b)], { ...m2(o.area), ...place(o.level, o.at) }));
    for (const u of r.unclaimed) push(mk('audit.floor.unclaimed', 'warning', 'audit.floor.unclaimed', { area: area(u.area), slab: u.slab.label }, [ref(u.slab)], { part: spot(u.at), ...m2(u.area), ...place(u.level, u.at) }));
    for (const x of r.multi) push(mk('audit.floor.multi', 'note', 'audit.floor.multi', { room: x.room.label, n: x.slabs.length }, [ref(x.room)]));
    const checked = levels.reduce((s, L) => s + (L.rooms || []).length + (L.slabs || []).length, 0);
    summary.push({ set: 'roomarea', checked, found: r.overlaps.length + r.unclaimed.length + r.multi.length });
  }
  return { problems: out, summary };
}

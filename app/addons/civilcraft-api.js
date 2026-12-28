/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads comes from the add-on (api.t) or the app's language file. */
/**
 * civilcraft-api.js — CivilCraft's add-on API 1.6 and its own add-on loader (0.17, s-3311; docs/ADDONS-SPEC.md §5.8).
 * CivilCraft's manifest says "addons": "own", so the shell's boot (app-addons.js) steps aside and civilcraft.js calls startAddons().
 *
 *   api = { ...sharedApi 1.5 (addons.js: ui, files, rules, model, problems, …),
 *     civil: {
 *       units() → 'ft' | 'm'      metersPerUnit()      frame() → { crs, unit } (the project's coordinate system, to record)
 *       traffic() → 'right' | 'left' | null            setTraffic(v)   the side people drive on, kept with the project
 *       alignments() → [{ id, name, start, end, profile (true = it has a design profile) }]      lines() → [{ id, name }] open feature lines
 *       line(id) → { id, name, start, end, pieces(from, to) → [{ a, b, k (curvature, + left) }], pointAt(sta) → { x, y, dir }, stationOffset(x, y) → { sta, off }, elevationAt(sta) } | null
 *       crossings(a, b) → [{ x, y, sta, other }]       sta along a, other along b
 *       templates(kind) → [{ id, name }]               the project's templates of a kind and 'example:<id>' for the examples it does not have yet
 *       pickLine(prompt) → Promise<id | null>          a click on the plan: the nearest alignment or open feature line
 *       selection() → { kind, id } | null, select(kind, id), fit(points), say(text), onChange(fn(kind)) → off
 *       corridors() → [{ id, name, def, parts (ids), over, plan, changed (a line it was built from is not what it was) }]            the intersection corridors THIS add-on defined
 *       trial(build, { corridor, def, alignments }) → { ok, errors, notes, value, lines, edge, plan }   on a scratch project: the drawing does not change
 *       change(label, build, { corridor, def, over, join }) → { ok, errors, notes, value, corridor }     the same on the drawing as ONE undo step; it runs
 *                                                      the trial first and changes nothing when that fails. corridor = build that one again. join =
 *                                                      part of the undo step that is being heard (inside onChange)
 *       edits(corridor) → { role: { field: value } }   what the person changed by hand on the built objects since the last build
 *       release(corridor, label)                       the definition goes, the objects stay
 *       erase(corridor, label)                         the corridor and every object built for it go
 *     } }
 *   Every object is built with a `role` ('edge:A:R'). The definition keeps role → id, so building again changes the SAME objects (a profile view, a
 *   report or a feature template on one goes on working), makes the new ones and removes those no longer built. Changes by hand come back as `over`.
 *   tx = { line, crossings, returnEnd(id, 'start' | 'end') → { x, y } | null, alignmentFrom(feature line id) → alignment id,
 *          offsetAlignment(role, rec) → id, setOffsets(id, hz, tie), curveReturn(role, rec) → id, ruledLine(role, { name, a, b, es }) → id,
 *          limit(id, { from, to }) (how much of an offset alignment is drawn), corridor({ name, members, about, plan }) → id, terrainTemplate({ name, tpl }) , clip({ name, alignments }) (the road corridors of those
 *          alignments are cut at the intersection's edge), define(data, line ids) (what the add-on wants back: its own plain data; the lines it was built from), fail(text) }
 *   and for shapes that are not a corner of two lines: path(role, { name, pis: [{ x, y, r? }], vt: [{ sta, z }], stn, on, es }) → id, a line of straights and
 *          arcs with a profile of its own (curve-return.js kind 0); featureLine(role, { name, pts, closed, es }) → id; corridor's `boundary` = the id of a
 *          closed one as its edge; island(role, { name, pts }) → id after corridor(): a closed line laid on the corridor's surface and cut out of it;
 *          closedLine(id) → { id, name, pts } | null, a closed feature line of the drawing; bridge({ name, shape }) : the corridor's surface is left out
 *          of the proposed ground inside that closed line; surfaceZ(x, y); note(text), shown with the notes.
 * Records are the project file's own (offset-alignment.js, curve-return.js, line-limits.js) and go through the same cleaners.
 * DOM-free: bin/test-civilcraft-intersections.mjs runs it in Node.
 */
import { AddonLoader, sharedApi, hostApi } from '../addons.js';
import { installTrust, bundledOnly, NO_PACKAGES } from './trust.js';
import { cleanOffsetAlignment } from '../offset-alignment.js';
import { cleanCurveReturn, crossings, legOf } from '../curve-return.js';
import { cleanRuled, cleanLimits } from '../line-limits.js';
import { cleanFeature, arcOf, flatten } from '../featureline.js';
import { alignmentFromPath, segmentsFromFeature } from '../alignment-from-line.js';
import { METRES_PER } from '../units.js';
import { cleanGroup } from '../feature-groups.js';
import { exampleTemplates } from '../templates.js';
import { t } from '../i18n.js';
import { gradeLines } from './civilcraft-grade.js';
import { analysisApi } from './civilcraft-analysis.js';

export const CIVILCRAFT_API_VERSION = '1.6';   // 1.5 = what the shell's loader gave CivilCraft; 1.6 (0.17): api.civil
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
class Stop extends Error {}

/** An alignment between two stations as straights and arcs: [{ a, b, k }] (k = curvature, + turning left); a spiral as short arcs. */
function piecesOf(al, s0, s1) {
  const out = [];
  for (const e of al.elements) {
    const a = Math.max(s0, e.sta), b = Math.min(s1, e.sta + e.len);
    if (!(b - a > 1e-9)) continue;
    if (e.type === 'line' || e.type === 'arc') { out.push({ a, b, k: e.type === 'arc' ? (e.ccw ? 1 : -1) / e.r : 0 }); continue; }
    const n = 12, dir = (s) => al.pointAt(s).dir;
    for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 1)) / n; let w = (dir(q) - dir(p)) % (2 * Math.PI); if (w > Math.PI) w -= 2 * Math.PI; if (w < -Math.PI) w += 2 * Math.PI; out.push({ a: p, b: q, k: w / (q - p) }); }
  }
  return out;
}

function reader(p) {
  const line = (id) => {
    const r = p.lineRef(String(id));
    return r && r.ok ? { id: r.id, name: r.name, start: r.start, end: r.end, pointAt: (s) => { const q = r.al.pointAt(s); return { x: q.x, y: q.y, dir: q.dir }; }, stationOffset: (x, y) => { const k = r.al.stationOffset(x, y); return k ? { sta: k.sta, off: k.off } : null; }, elevationAt: (s) => { const z = r.z(s); return Number.isFinite(z) ? z : null; }, pieces: (a, b) => piecesOf(r.al, a, b) } : null;
  };
  return {
    line,
    crossings(a, b) { const A = p.lineRef(String(a)), B = p.lineRef(String(b)); return A?.ok && B?.ok ? crossings(legOf(A), legOf(B), p.state.units === 'm' ? 20 : 60).map((k) => ({ x: k.x, y: k.y, sta: k.s, other: k.t })) : []; },
  };
}
const LISTS = { oa: 'offsetAlignments', rt: 'curveReturns', f: 'features', tt: 'terrainTemplates', cl: 'clips', a: 'alignments' };
const listOf = (s, id) => { const k = LISTS[/^[a-z]+/.exec(id)?.[0]]; return k === 'clips' ? s.merge?.clips || [] : (k && s[k]) || []; };
const byId = (s, id) => listOf(s, id).find((x) => x.id === id) || null;
/** What a person can change by hand on a built object. An edge's table is read from the crossing, so a moved road is not a change by hand. */
function facts(rec) {
  if (!rec) return null;
  const base = { name: rec.name, es: rec.es ?? null };
  if (/^rt/.test(rec.id)) return { ...base, kind: rec.kind, r: rec.r, o: rec.o ?? null, vt: rec.vt ?? null };
  if (/^oa/.test(rec.id)) return { ...base, vt: rec.vt ?? null, hz: rec.hz.map((q) => ({ ...q, sta: Math.round((q.sta - (rec.tie?.sta ?? 0)) * 1e6) / 1e6, off: Math.round(q.off * 1e6) / 1e6 })) };
  return /^f/.test(rec.id) ? base : null;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The lines a definition was built from, as one short text: it differs when one of them moved or its profile changed. */
function inputsOf(s, ids) {
  const text = JSON.stringify([s.traffic || null, ids.map((id) => { const a = (s.alignments || []).find((x) => x.id === id); return a ? [a.pis, a.start, a.pvis] : (/^f/.test(id) && (s.features || []).find((x) => x.id === id)?.pts) || null; })]);
  let h = 5381; for (let i = 0; i < text.length; i++) h = (Math.imul(h, 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + text.length;
}

/** Run one builder against project p, whose state `s` may be written. opt = { by, addTemplate, corridor (build that one again), over } */
function run(p, s, build, { by, addTemplate = null, corridor = null, over = null } = {}) {
  const bad = (m) => { throw new Stop(m); };
  const need = (rec, what) => rec || bad(t('ix.api.bad', { what }));
  const old = corridor ? (s.featureGroups || []).find((g) => g.id === corridor) : null;
  if (corridor && !old) bad(t('ix.err.gone', { id: corridor }));
  const was = old?.def?.made || {}, made = {}, last = {}, keepOver = clone(over || old?.def?.over || {}), returns = [];
  let gid = null, data = null, plan = false, uses = [];
  const said = [];
  const put = (role, prefix, rec) => {   // the object of a role: the one there is, else a new one
    if (made[role]) bad(t('ix.api.bad', { what: role }));
    const h = was[role] && byId(s, was[role]);
    rec.id = h ? h.id : p.nextId(prefix);
    last[role] = clone(facts(rec));
    const o = keepOver[role];
    if (o) for (const [k, v] of Object.entries(o)) {
      if (k === 'hz') rec.hz = v.map((q) => ({ ...q, sta: q.sta + (rec.tie?.sta ?? 0) })); else if (v === null) delete rec[k]; else if (['name', 'es', 'vt', 'kind', 'r', 'o'].includes(k)) rec[k] = clone(v);
    }
    const key = LISTS[prefix], L = key === 'clips' ? ((s.merge ||= { order: {}, clips: [] }).clips ||= []) : (s[key] ||= []);
    const i = h ? L.findIndex((x) => x.id === h.id) : -1;
    if (i >= 0) L[i] = rec; else L.push(rec);
    made[role] = rec.id;
    return rec.id;
  };
  const cuts = [];   // islands: cut out together at the end, so each is laid on the whole surface
  const tx = {
    ...reader(p),
    fail: (m) => bad(String(m)),
    returnEnd(id, end) { const c = p.lineRef(id); if (!c?.ok) return null; const q = c.al.pointAt(end === 'start' ? c.start : c.end); return { x: q.x, y: q.y }; },
    alignmentFrom(fid) {
      const f = (s.features || []).find((x) => x.id === fid), r = f && !f.closed ? alignmentFromPath(segmentsFromFeature(f.pts, false, arcOf)) : null;
      if (!r || r.error || r.pis.length < 2) bad(t('ix.api.bad', { what: f?.name || String(fid) }));
      const id = p.nextId('a'); s.alignments.push({ id, name: f.name, start: 0, pis: r.pis, pvis: [] }); return id;
    },
    offsetAlignment: (role, o) => put(role, 'oa', need(cleanOffsetAlignment({ ...clone(o), id: undefined }), o.name)),
    setOffsets(id, hz, tie = null) { const r = byId(s, id), c = r && cleanOffsetAlignment({ ...r, hz: clone(hz), ...(tie ? { tie: clone(tie) } : {}) }), role = Object.keys(made).find((k) => made[k] === id); if (!c || !role) bad(t('ix.api.bad', { what: id })); last[role] = { ...last[role], hz: clone(facts(c).hz) }; if (keepOver[role]?.hz) { r.tie = c.tie; r.hz = keepOver[role].hz.map((q) => ({ ...q, sta: q.sta + (c.tie?.sta ?? 0) })); } else { r.hz = c.hz; if (c.tie) r.tie = c.tie; } },
    limit(id, lim) { const r = byId(s, id), l = cleanLimits(lim); if (r && l) r.lim = l; },
    feature(role, { name, pts, es = 'Breakline hidden' }) { return put(role, 'f', need(cleanFeature({ id: 'f1', name, closed: false, use: 'off', construction: true, es, pts }), name)); },
    grade(field) {   // new elevations for the lines made in this build (civilcraft-grade.js); a change by hand to a profile stays
      const recs = Object.values(made).filter((id) => /^(oa|rt)\d/.test(id)).map((id) => byId(s, id));
      for (const { id, vt } of gradeLines(p, recs, field)) {
        const role = Object.keys(made).find((k) => made[k] === id), list = listOf(s, id), i = list.findIndex((x) => x.id === id);
        const rec = (/^oa/.test(id) ? cleanOffsetAlignment : cleanCurveReturn)({ ...list[i], vt });
        if (!rec) continue;
        last[role] = { ...last[role], vt: clone(rec.vt ?? null) };
        list[i] = keepOver[role]?.vt ? { ...rec, vt: clone(keepOver[role].vt) } : rec;
      }
    },
    curveReturn(role, o) {
      const id = put(role, 'rt', need(cleanCurveReturn({ ...clone(o), id: undefined }), o.name)); returns.push(id);
      const c = p.curveReturn(byId(s, id)); if (!c.ok) bad(o.name + ': ' + c.errors[0]);
      return id;
    },
    path(role, o) { const id = put(role, 'rt', need(cleanCurveReturn({ ...clone(o), id: undefined }), o.name)), c = p.curveReturn(byId(s, id)); if (!c.ok) bad(o.name + ': ' + c.errors[0]); return id; },
    featureLine: (role, { name, pts, closed = false, es = 'Breakline hidden', construction = true }) => put(role, 'f', need(cleanFeature({ id: 'f1', name, closed, use: 'off', construction, es, stroke: 0, pts: clone(pts) }), name)),
    closedLine(fid) { const f = (s.features || []).find((x) => x.id === fid && x.closed); return f ? { id: f.id, name: f.name, pts: flatten(f).map((q) => ({ x: q.x, y: q.y })) } : null; },
    surfaceZ(x, y) { if (plan) return 0; const g = s.featureGroups.find((q) => q.id === gid), z = p.groupBuilt(g).surface?.elevationAt(x, y, 0.02); return Number.isFinite(z) ? z : null; },
    island(role, { name, pts, es }) {
      const g = s.featureGroups.find((q) => q.id === gid) || bad(t('ix.api.bad', { what: name })); p.syncRuled();
      const hz = pts.map((q) => q.z ?? tx.surfaceZ(q.x, q.y)); if (hz.includes(null)) return null;   // not on the surface: the add-on says so
      const id = tx.featureLine(role, { name, closed: true, es, construction: false, pts: pts.map((q, i) => ({ x: q.x, y: q.y, z: hz[i], ...(q.b ? { b: q.b } : {}) })) });
      cuts.push(id); return id;
    },
    bridge({ name, shape }) { return put('bridge', 'cl', { name: String(name), shape: { kind: 'feature', id: shape }, mode: 'out', targets: [gid] }); },
    note(m) { said.push(String(m)); },
    ruledLine(role, { name, a, b, es = 'Breakline hidden' }) {
      const ruled = cleanRuled({ a, b }), q = ruled?.a && ruled?.b ? [p.pointOn(ruled.a.on, ruled.a.at), p.pointOn(ruled.b.on, ruled.b.at)] : [];
      if (!q[0] || !q[1]) bad(t('ix.err.limit', { name }));
      return put(role, 'f', need(cleanFeature({ id: 'f1', name, closed: false, use: 'off', construction: true, es, ruled, pts: q.map((k) => ({ x: k.x, y: k.y, z: k.z ?? 0 })) }), name));
    },
    corridor({ name, members, about, plan: flat = false, boundary = null }) {
      const mine = new Set(Object.values(was)), extra = old ? old.members.filter((m) => !mine.has(m.id) && !members.some((x) => x.id === m.id) && !(old.def?.roads || []).includes(m.id)) : [];   // what the person added stays
      const g = need(cleanGroup({ ...(old || {}), id: old ? old.id : p.nextId('fg'), name, on: flat ? false : old && !old.plan ? old.on : true, ix: true, plan: flat, members: [...clone(members), ...extra], about, def: undefined, ...(boundary ? { boundary } : old && mine.has(old.boundary) ? { boundary: null } : {}), holes: (old?.holes || []).filter((h) => !mine.has(h)) }), name), L = (s.featureGroups ||= []);
      const i = L.findIndex((x) => x.id === g.id); if (i >= 0) L[i] = g; else L.push(g);
      gid = g.id; plan = flat; return gid;
    },
    terrainTemplate({ name, tpl }) {
      if (!tpl || !addTemplate) return null;   // a trial draws no thickness
      const m = /^example:(.+)$/.exec(String(tpl)), tid = m ? addTemplate(s, m[1]) : (s.templates || []).find((x) => x.id === tpl && x.kind === 'terrain')?.id;
      if (!tid) bad(t('ix.api.bad', { what: String(tpl) }));
      return put('template', 'tt', { name: String(name), tpl: tid, surface: 'fg', clip: { kind: 'group', id: gid } });
    },
    clip({ name, alignments }) {
      const roads = (s.alignments || []).filter((a) => alignments.includes(a.id)), targets = roads.flatMap((a) => [...(a.corridor?.on ? [a.id] : []), ...(a.corridors || []).filter((c) => c.on !== false && c.id).map((c) => c.id)]);
      if (!targets.length) return null;   // `null` as targets would mean every object
      return put('clip', 'cl', { name: String(name), shape: { kind: 'group', id: gid }, mode: 'out', targets });
    },
    define(d, lines = []) { data = clone(d); uses = [...lines]; },
  };
  const value = build(tx), notes = [], problems = [], lines = [];
  let edge = null;
  for (const [role, id] of Object.entries(was)) if (!made[role]) { const L = listOf(s, id), i = L.findIndex((x) => x.id === id); if (i >= 0) L.splice(i, 1); }
  for (const role of Object.keys(keepOver)) if (!made[role]) delete keepOver[role];
  if (gid) {
    const g = s.featureGroups.find((x) => x.id === gid);
    g.def = { by, v: 1, data, uses, inputs: inputsOf(s, uses), made, last, ...(Object.keys(keepOver).length ? { over: keepOver } : {}), roads: g.members.filter((m) => /^a\d/.test(m.id)).map((m) => m.id) };
    if (cuts.length) g.holes = [...new Set([...(g.holes || []), ...cuts])];
    p.syncRuled();
    for (const id of returns) { const c = p.lineRef(id); if (!c?.ok) problems.push((c?.name || id) + ': ' + (c?.errors[0] || '')); }
    const X = p.ixParts(g), E = X.extra.find((f) => f.id === X.edge) || (g.boundary && byId(s, g.boundary)); edge = E ? E.pts : null;
    if (!plan) problems.push(...X.problems);
    notes.push(...said, ...X.notes.filter((n) => n !== t('ix.note.open')), ...(plan ? [t('ix.note.plan')] : []));
    if (!E && !problems.length) problems.push(t('ix.note.open'));
    for (const [role, id] of Object.entries(made)) { const r = /^(oa|rt)/.test(id) ? p.lineRef(id) : null, rec = byId(s, id); if (r?.ok && rec.on !== false) lines.push({ role, name: rec.name, pts: r.al.polyline(Infinity, Math.PI / 60).map((q) => ({ x: q.x, y: q.y })) }); else if (/^f/.test(id)) { const q = flatten(rec); lines.push({ role, name: rec.name, pts: rec.closed ? [...q, q[0]] : q }); } }
  }
  if (problems.length) bad(problems.join(' '));
  return { ok: true, errors: [], notes, value, lines, edge, corridor: gid, plan };
}
const stopped = (e) => { if (!(e instanceof Stop)) throw e; return { ok: false, errors: [e.message], notes: [], value: null, lines: [], edge: null, corridor: null, plan: false }; };

/** api.civil. host = { project(), Project, say, select, armPick, reach(), addExample(state, id) → template id, label(name), onChange(fn) → off, command(x) → off } */
export function makeCivilApi(host, track = () => {}, by = 'addon') {
  const P = () => host.project(), group = (id) => (P().state.featureGroups || []).find((g) => g.id === id && g.def?.by === by) || null;
  const trial = (build, { corridor = null, over = null, alignments = null } = {}) => {
    const src = P().state, p = new host.Project(), own = corridor ? group(corridor) : null, mine = new Set(Object.values(own?.def?.made || {}));
    const lines = (src.features || []).filter((f) => mine.has(f.id) || (!alignments && f.pts.length <= 5000));
    Object.assign(p.state, { units: src.units, seq: src.seq, alignments: clone(alignments || src.alignments.map(({ corridor: c1, corridors, ...a }) => a)), features: clone(lines),
      ...(alignments ? {} : { offsetAlignments: clone(src.offsetAlignments || []), curveReturns: clone(src.curveReturns || []), featureGroups: clone(own ? [own] : []) }) });
    try { return run(p, p.state, build, { by, corridor: alignments ? null : corridor, over }); } catch (e) { return stopped(e); }
  };
  const drop = (id, label, all) => {
    const g = group(id); if (!g) return false;
    return P().change(String(label), (s) => {
      const x = s.featureGroups.find((q) => q.id === id), made = Object.values(x.def?.made || {});
      if (!all) { delete x.def; return; }
      for (const m of made) { const L = listOf(s, m), i = L.findIndex((q) => q.id === m); if (i >= 0) L.splice(i, 1); }
      s.featureGroups = s.featureGroups.filter((q) => q.id !== id);
      if (s.merge?.clips) s.merge.clips = s.merge.clips.filter((c) => !(c.shape?.kind === 'group' && c.shape.id === id));
      if (s.featureTemplates) s.featureTemplates = s.featureTemplates.filter((f) => !made.includes(f.line));
    });
  };
  return {
    units: () => (P().state.units === 'm' ? 'm' : 'ft'), metersPerUnit: () => (P().state.units === 'm' ? 1 : METRES_PER.USSurveyFoot),
    frame: () => { const c = P().state.crs; return { unit: P().state.units, crs: c ? { code: c.code ?? null, name: c.name || '' } : null }; },
    traffic: () => P().state.traffic || null,
    setTraffic: (v) => { if ((v === 'left' || v === 'right') && P().state.traffic !== v) P().change(t('ix.undo.traffic'), (s) => { s.traffic = v; }); },
    alignments: () => P().state.alignments.map((a) => { const r = P().lineRef(a.id); return { id: a.id, name: a.name, ok: !!r?.ok, start: r?.start ?? 0, end: r?.end ?? 0, profile: !!r?.profile }; }),
    closedLines: () => { const made = new Set((P().state.featureGroups || []).flatMap((g) => Object.values(g.def?.made || {}))); return (P().state.features || []).filter((f) => f.closed && !made.has(f.id) && f.pts.length <= 5000).slice(0, 500).map((f) => ({ id: f.id, name: f.name })); },
    lines: () => (P().state.features || []).filter((f) => !f.closed && !f.ruled && f.pts.length >= 2 && f.pts.length <= 5000).slice(0, 500).map((f) => ({ id: f.id, name: f.name })),
    line: (id) => reader(P()).line(id), crossings: (a, b) => reader(P()).crossings(a, b),
    templates: (kind) => { const have = (P().state.templates || []).filter((x) => x.kind === kind); return [...have.map((x) => ({ id: x.id, name: x.name })), ...exampleTemplates(P().state.units).filter((x) => x.kind === kind).map((x) => ({ id: 'example:' + x.id.replace(/^ex-/, ''), name: host.label ? host.label(x.name) : x.name })).filter((x) => !have.some((y) => y.name === x.name))]; },
    pickLine: (prompt) => new Promise((done) => {
      if (!host.armPick) { done(null); return; }
      host.armPick(String(prompt), (q) => {
        let best = null, d = Infinity;
        for (const a of P().state.alignments) { const r = P().lineRef(a.id), k = r?.ok && r.al.stationOffset(q.x, q.y); if (k && Math.abs(k.off) < d) { d = Math.abs(k.off); best = a.id; } }
        const reach = host.reach?.() ?? Infinity; if (d <= reach) { done(best); return; }
        const f = host.pickFeature?.(q); done(f && (P().state.features || []).some((x) => x.id === f && !x.closed) ? f : null);
      }, { cancel: () => done(null) });
    }),
    selection: () => host.selection?.() || null, fit: (pts) => { if (!pts?.length || !host.fit) return; const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1); host.fit({ minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }); },
    select: (kind, id) => host.select?.(kind, id), say: (m) => host.say?.(String(m)),
    onChange: (fn) => { const off = host.onChange?.(fn) || (() => {}); track(off); return off; },
    corridors: () => (P().state.featureGroups || []).filter((g) => g.def?.by === by).map((g) => ({ id: g.id, name: g.name, parts: Object.values(g.def.made || {}), changed: inputsOf(P().state, g.def.uses || []) !== g.def.inputs, def: clone(g.def.data), over: clone(g.def.over || {}), plan: g.plan === true })),
    edits(id) {
      const g = group(id), out = {};
      for (const [role, oid] of Object.entries(g?.def?.made || {})) {
        const now = facts(byId(P().state, oid)), last = g.def.last?.[role];
        if (now && last) for (const k of Object.keys(now)) { const ov = g.def.over?.[role], want = ov && k in ov ? ov[k] : last[k]; if (!same(now[k], want)) (out[role] ||= {})[k] = clone(now[k] ?? null); }
        if (out[role] && 'r' in now && ['kind', 'r', 'o'].some((k) => k in out[role])) for (const k of ['kind', 'r', 'o']) out[role][k] = clone(now[k]);   // one curve: its three values together
      }
      return out;
    },
    ...analysisApi(host, P, group),
    trial,
    change(label, build, { corridor = null, over = null, join = false } = {}) {
      const first = trial(build, { corridor, over });
      if (!first.ok) return first;
      let out = null;
      const go = (s) => { out = run(P(), s, build, { by, addTemplate: host.addExample, corridor, over }); };
      try {
        const st = join ? P().undoStack[P().undoStack.length - 1] : null;
        if (st) { go(P().state); P().joinStep(st); P().touch('links'); } else P().change(String(label), go);
      } catch (e) { return stopped(e); }   // change() puts the state back
      return out;
    },
    release: (id, label) => drop(id, label, false), erase: (id, label) => drop(id, label, true),
  };
}

/** Start CivilCraft's add-ons. ctx = the host of makeCivilApi, plus loader options for tests. → window.ccAddons */
export async function startAddons(ctx) {
  if (typeof window !== 'undefined' && window.ccAddons && !ctx.noGlobal) return window.ccAddons;
  const registry = { importers: new Map(), exporters: new Map(), listeners: new Set(), changed() { for (const fn of this.listeners) { try { fn(); } catch { /* app */ } } } };
  // ТЗ-004.01: 0.17 boots add-ons itself instead of through the shell's app-addons.js;
  // install the ABI 1 plugin host here so script plugins activate and get their panel.
  let pluginHost = null;
  if (typeof document !== 'undefined') {
    try {
      const phTag = document.getElementById('cc-plugin-host');
      const phCfg = phTag ? JSON.parse(phTag.textContent) : {};
      const hostMod = await import(new URL('../plugin-host/index.js', import.meta.url).href);
      pluginHost = hostMod.installPluginHost({ app: 'civilcraft', config: { ...phCfg, bundledOnly: !!(window.ccEdition && window.ccEdition.addons === 'bundled') } });
      registry.pluginHost = pluginHost;
    } catch (e) { try { console.warn('plugin host:', e); } catch { /* quiet */ } }
  }
  const makeApi = (base, addon) => {
    const shared = sharedApi(base, addon, registry);
    const civil = makeCivilApi(ctx, (fn) => base.onDeactivate(fn), addon.id);
    return pluginHost ? { ...shared, ...pluginHost.apiFor(addon), civil } : { ...shared, civil };
  };
  const opts = { app: 'civilcraft', appName: 'CivilCraft', apiVersion: CIVILCRAFT_API_VERSION, makeApi,
    ...(pluginHost ? { abi: pluginHost.abi, pluginHost } : {}) };
  for (const k of ['packages', 'storage', 'importer', 'fetchJson', 'base', 'locale', 'timeout']) if (ctx[k] !== undefined) opts[k] = ctx[k];
  if (ctx.bundledOnly ?? bundledOnly()) opts.packages = NO_PACKAGES;   // a store build: only the add-ons it ships with (A.11)
  if (!ctx.verify) installTrust(AddonLoader); else AddonLoader.verify = ctx.verify;
  if (typeof document !== 'undefined') { try { await import(new URL('../../../../js/app-addon-license.js', import.meta.url).href); } catch { /* a page without it: api.license is absent, as in the shell's boot */ } }
  const loader = new AddonLoader(opts);
  const api = {
    ...hostApi(registry), loader,
    list: () => loader.list(), installPackage: (x) => loader.installPackage(x), uninstall: (id) => loader.uninstall(id),
    importers: () => [...registry.importers.values()], exporters: () => [...registry.exporters.values()],
    importerFor: (name) => { const n = String(name || '').toLowerCase(); return [...registry.importers.values()].find((e) => e.extensions.some((x) => n.endsWith(x))) || null; },
    onChange: (fn) => { registry.listeners.add(fn); const off = loader.on(fn); return () => { registry.listeners.delete(fn); off?.(); }; },
  };
  if (pluginHost && typeof pluginHost.setUpdateStore === 'function') pluginHost.setUpdateStore(loader.packages);
  if (typeof window !== 'undefined' && !ctx.noGlobal) window.ccAddons = { ...api, ...(pluginHost ? { pluginHost } : {}) };
  await loader.start();
  if (pluginHost && typeof pluginHost.autoUpdate === 'function') {
    pluginHost.autoUpdate(loader).catch((e) => { try { console.warn('add-on auto-update:', e); } catch { /* quiet */ } });
  }
  return api;
}

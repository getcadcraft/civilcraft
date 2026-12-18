/* SPDX-License-Identifier: Apache-2.0 */
/**
 * frame-panel.js — the frame analysis panel both apps show (0.6 LC.4; DetailCraft's Analysis tab, BimCraft's Analysis
 * panel): model assumptions, load cases and combinations, loads on the selected members, Run, results in a table and on
 * the model, the report (PDF, CSV) and the model as a CraftScript file for PartCraft's frame3d. An analysis aid, not a
 * code check — the panel says so first. Imports only the other lib/frame modules: the page's DOM helper, words and model
 * come from the app (`host`), so the copy in each app is byte-identical (tools/frame/sync.mjs).
 *
 *   framePanel(host) → { panel() → [nodes], run(), modelChanged(), clear(), result, setMode(mode), setSet(key) }
 *   defaultAnalysis(t) · cleanAnalysis(untrusted) → settings | null · partResults(parts, sol, key)
 *   host = {
 *     el(tag, props, …children), t(key, fills)                     the app's ui-util el() and i18n t()
 *     cls: { block, note, head, table, btn, primary, link, select, input, error }   the app's class names
 *     version() → number                                           changes whenever the model changes (results go stale)
 *     analysis() → settings                                        { bases, beamEnds, braces, cases, combos, supports, ends }
 *     setAnalysis(label, next)                                     one undo step (the app cleans `next`)
 *     analyse() → { frame, sol }                                   frame = { model, parts, nodes, skipped, notes, warnings }
 *     selection() → [id]                                           selected drawn members that can carry loads
 *     member(id) → { label, type: beam|column|brace, profile, start, end } | null
 *     memberLength(id) → mm of the member as analysed, or null when it is not in the analysis (optional; else start → end)
 *     select(id), print(text), download(name, data, type), fileName()
 *     show(frame, sol, key, { mode, scale }) → { max, scale }, hide()   results on the model
 *     settings: ['bases', 'beamEnds', 'braces']                    which assumption rules this app offers
 *     design: true                                                 (0.7 SU.878) the app gives its sections an I `shape`, so the Design block shows
 *     showUtil(frame, Map(drawn id → utilisation | null) | null)   colour the drawn members by utilisation, or hide that again
 *     breakit: { B, connections(frame) → [{ id, label, ends: [{ member, end: 'i'|'j' }], shear, axial? }], source, setProblems(list) }   (0.8 round 3, EG.31) "What breaks first?": B = study/breakit.js,
 *               the app states the joints' resistances; the findings go to the app's ⚠ panel through `setProblems(list)` (their own source, so the concrete checks' problems stay)
 *     live: { frameLive }   (0.8 round 3, EG.29) a Live switch: after an edit the frame is solved again, the answer shown when it is still wanted (study/live.js)
 *     concrete: true                                               (0.8 SU.1056) the app lets people set up concrete sections and floors: the Concrete and Seismic blocks show
 *     sections() → [{ name, A, Iy, Iz }]                           the sections the drawn members use (Concrete block); problems(list) → the checks' problems for the app's ⚠ panel
 *     floorLoads: true                                             (0.9 SU.1056, BimCraft) the Loads block also takes a pressure on every slab ({ type: 'floor', p }); the app's frame builder turns it into area loads (plate-bim.js floorLoadCases)
 *     fem: { modal(model, { n, bending, masses }) → out, modeSolution(sol, out, k) → { sol, key }, note, dyn: DYN }   (0.9 SU.908, optional) the finite element engine (lib/fem/frame-fem.js, imported by the app): the Finite elements block shows natural frequencies, periods, effective modal masses and each mode on the model
 *     analytical: { build() → frame (no solve; with moves, leftOut, locks), show(view), hide(), app }   (0.14 MW.388, optional) the Analytical model block (frame-analytical-panel.js): show it before a run, lock nodes, leave members out, save JSON
 *     len: { text(mm), num(mm), mark(), point([x, y, z]), small(mm), smallMark(), parse(text) → mm | NaN }   (0.9 GH.3-A, optional) the app's one
 *               display unit: load positions (shown and typed), points, deflections, floor heights and drifts follow it. Without it (DetailCraft)
 *               every length stays in millimetres as before. The model, the report (PDF, CSV) and the CraftScript file stay in mm with the unit written.
 *   }
 * Words: keys frame.ui.*, frame.case.*, frame.note.*, frame.err.*, frame.warn.*, frame.dof.*, frame.kind.*, frame.rep.*
 * (tools/frame/lang.mjs is the one table; tools/frame/sync.mjs writes it into both apps' language files).
 */
import { CASE_KINDS, LOAD_DIRS, SHARES, TOTAL_DIRS, totalRows } from './frame-model.js';
import { memberExtremes, solveFrame } from './frame-solve.js';
import { reportData, reportTables, reportCsv, totalDirection, KN, KNM } from './frame-report.js';
import { reportPdf } from './frame-pdf.js';
import { toCraftScript } from './frame-craft.js';
import { generateCombos } from './frame-combos.js';
import { cleanDesign, checkFrame, designTables, utilRamp, GRADES, DEFAULT_GRADE } from './frame-design.js';
import { cleanConcrete } from './frame-concrete.js';
import { PLATE_MODES, plateTables } from './plate-draw.js';
import { concretePanel } from './frame-concrete-panel.js';
import { analyticalPanel } from './frame-analytical-panel.js';      // 0.14 MW.388: Analytical model block (show before a run, locks, JSON)
import { normalLocks } from './frame-analytical.js';
import { loadsPanel, cleanLoads } from './frame-loads-panel.js';      // 0.9 SU.1056b: Wind, Seismic site and ASCE 7 combinations blocks
import { breakFrame } from './frame-breakit.js';
import { checkWelds, weldTables, FEXX_E70 } from './frame-weld.js';      // 0.10 SU.1811: Weld checks block
import { jointWelds } from './frame-members.js';
import { dynamicsPanel, cleanDyn } from './frame-dynamics-panel.js';      // 0.9 SU.1056: Response spectrum, Time history and Pushover blocks

export const MODES = ['deflected', 'My', 'Mz', 'N', 'Vz', 'Vy', 'T', 'off'];
export const DIRS = ['down', 'X', 'Y', 'Z', 'x', 'y', 'z'];
const ACTIONS = ['N', 'Vy', 'Vz', 'T', 'My', 'Mz'];
/** Language key of a direction: down, global gx gy gz, the member's own lx ly lz (keys are lower case). */
const dirKey = (d) => (d === 'down' ? 'down' : (d === d.toUpperCase() ? 'g' : 'l') + d.toLowerCase());

/** A starting analysis: Dead (own weight), Live, Dead + Live; bases fixed, beam ends rigid, braces pinned. */
export function defaultAnalysis(t) {
  return {
    bases: 'fixed', beamEnds: 'rigid', braces: 'pinned',
    cases: [{ id: 'D', name: t('frame.case.dead'), kind: 'dead', selfWeight: 1, loads: [] }, { id: 'L', name: t('frame.case.live'), kind: 'live', selfWeight: 0, loads: [] }],
    combos: [{ id: 'C1', name: t('frame.case.dl'), factors: [{ case: 'D', f: 1 }, { case: 'L', f: 1 }] }],
    supports: [], ends: [], design: cleanDesign({}),
  };
}

const txt = (s, max = 60) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const fin = (v, lo = -1e12, hi = 1e12) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const vec3 = (a) => (Array.isArray(a) && a.length === 3 && a.every((x) => fin(x) !== null) ? a.map(Number) : null);
const six = (a) => (Array.isArray(a) && a.length === 6 ? a.map((x) => fin(x ?? 0) ?? 0) : null);
/** A support's springs [kx, ky, kz, krx, kry, krz] (N/mm, N·mm/rad), at least one above zero, or null. */
const springs = (a) => { if (!Array.isArray(a) || a.length !== 6) return null; const k = a.map((x) => { const v = Number(x); return Number.isFinite(v) && v > 0 ? Math.min(v, 1e15) : 0; }); return k.some((v) => v > 0) ? k : null; };
const flags = (a) => (Array.isArray(a) && a.length === 6 ? a.map((x) => x === true || x === 1) : null);

/** Untrusted analysis settings (from a model file, an IFC property, the clipboard) → clean, or null. Members are named
 *  by the app's own ids (DetailCraft member ids, IFC GlobalIds); loads naming no member are kept: the member may come
 *  back with an undo; the app's frame builder skips them. */
export function cleanAnalysis(a) {
  if (!a || typeof a !== 'object') return null;
  const out = { bases: a.bases === 'pinned' ? 'pinned' : 'fixed', beamEnds: a.beamEnds === 'pinned' ? 'pinned' : 'rigid', braces: a.braces === 'rigid' ? 'rigid' : 'pinned', cases: [], combos: [], supports: [], ends: [], design: cleanDesign(a.design) };
  const ids = new Set();
  for (const c of (Array.isArray(a.cases) ? a.cases : []).slice(0, 50)) {
    const id = txt(c?.id, 20);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const loads = [];
    for (const l of (Array.isArray(c.loads) ? c.loads : []).slice(0, 20000)) { const L = cleanLoad(l); if (L) loads.push(L); }
    out.cases.push({ id, name: txt(c.name) || id, kind: CASE_KINDS.includes(c.kind) ? c.kind : 'other', selfWeight: fin(c.selfWeight ?? 0, -100, 100) ?? 0, loads, ...(c.gen === 'elf' || c.gen === 'wind' ? { gen: c.gen } : {}) });
  }
  const cids = new Set();
  for (const c of (Array.isArray(a.combos) ? a.combos : []).slice(0, 200)) {
    const id = txt(c?.id, 20);
    if (!id || cids.has(id)) continue;
    cids.add(id);
    const factors = (Array.isArray(c.factors) ? c.factors : []).slice(0, 50).map((f) => ({ case: txt(f?.case, 20), f: fin(f?.f, -1000, 1000) })).filter((f) => ids.has(f.case) && f.f !== null);
    const cb = { id, name: txt(c.name) || id, factors };
    if (c.limit === 'strength' || c.limit === 'service') { cb.limit = c.limit; cb.clause = txt(c.clause, 120); }     // made by frame-combos.js
    out.combos.push(cb);
  }
  for (const s of (Array.isArray(a.supports) ? a.supports : []).slice(0, 5000)) { const at = vec3(s?.at), fix = flags(s?.fix); if (at && fix) { const k = springs(s?.k); out.supports.push({ at, fix, ...(k ? { k } : {}) }); } }
  for (const e of (Array.isArray(a.ends) ? a.ends : []).slice(0, 20000)) {
    const member = txt(e?.member, 40);
    if (member && (e.end === 'start' || e.end === 'end') && (e.kind === 'rigid' || e.kind === 'pinned')) out.ends.push({ member, end: e.end, kind: e.kind });
  }
  const locks = normalLocks(a.locks);                   // 0.14 MW.388: nodes held where the user put them; members left out (GlobalIds). Only when set: an older file opens unchanged
  if (locks.length) out.locks = locks;
  const leave = [...new Set((Array.isArray(a.leave) ? a.leave : []).slice(0, 20000).map((g) => txt(g, 40)).filter(Boolean))];
  if (leave.length) out.leave = leave;
  if (a.secondOrder === true) out.secondOrder = true;    // 0.9 SU.1056: second-order (P-Delta) runs; only when set, so an older analysis is unchanged
  if (a.fem && typeof a.fem === 'object') out.fem = { modes: [3, 6, 10, 20].includes(Number(a.fem.modes)) ? Number(a.fem.modes) : 6, bending: a.fem.bending === 'dkq' ? 'dkq' : 'mitc4' };   // 0.9 SU.908: only when the file has it
  const loads = cleanLoads(a.loads);                    // 0.9 SU.1056b: wind, seismic site and combination settings; only when the file has them
  if (loads) out.loads = loads;
  const dyn = cleanDyn(a.dyn);                          // 0.9 SU.1056: response spectrum, time history, pushover settings; only when the file has them
  if (dyn) out.dyn = dyn;
  const concrete = cleanConcrete(a.concrete);           // 0.8 SU.1056: only when the file has it, so an older analysis is unchanged
  if (concrete) out.concrete = concrete;
  return out;
}

function cleanLoad(l) {
  if (!l || typeof l !== 'object') return null;
  if (l.type === 'node') { const at = vec3(l.at), F = six(l.F); return at && F ? { type: 'node', at, F } : null; }
  if (l.type === 'floor') { const p = fin(l.p, -10, 10); return p !== null && p !== 0 ? { type: 'floor', p } : null; }   // 0.9 SU.1056: a pressure on every slab (N/mm², negative = down)
  if (l.type === 'total') {   // one total force shared over members (frame-model.js totalRows); members that are gone are kept: an undo brings them back
    const F = fin(l.F), members = [...new Set((Array.isArray(l.members) ? l.members : []).slice(0, 2000).map((m) => txt(m, 40)).filter(Boolean))];
    return F && members.length && TOTAL_DIRS.includes(l.dir) && SHARES.includes(l.share) ? { type: 'total', members, dir: l.dir, F, share: l.share } : null;
  }
  const member = txt(l.member, 40);
  if (!member || !LOAD_DIRS.includes(l.dir)) return null;
  if (l.type === 'udl') {
    const w = fin(l.w);
    if (w === null) return null;
    const o = { type: 'udl', member, dir: l.dir, w };
    const w2 = l.w2 === undefined || l.w2 === null ? null : fin(l.w2);
    if (w2 !== null && w2 !== w) o.w2 = w2;
    const a = l.a === undefined || l.a === null ? null : fin(l.a, 0), b = l.b === undefined || l.b === null ? null : fin(l.b, 0);
    if (a !== null) o.a = a;
    if (b !== null) o.b = b;
    if (a !== null && b !== null && b <= a) return null;
    return o;
  }
  if (l.type === 'point') { const P = fin(l.P), a = fin(l.a, 0); return P === null || a === null ? null : { type: 'point', member, dir: l.dir, P, a }; }
  return null;
}

/** One end's own rule of a member: 'rule' | 'rigid' | 'pinned'. */
export function endKind(a, id, end) { return a.ends.find((e) => e.member === id && e.end === end)?.kind || 'rule'; }
/** The rule shared by several members' end, or 'mixed' when they differ (0.14 MW.547). */
export function endShared(a, ids, end) { const k = new Set(ids.map((id) => endKind(a, id, end))); return k.size === 1 ? [...k][0] : 'mixed'; }
/** Give every listed member's end the rule v ('rule' removes the own rule); members not in `exist` (when given) are skipped. Edits `a` in place. */
export function setEnds(a, ids, end, v, exist = null) {
  const set = new Set(exist ? ids.filter((id) => exist.includes(id)) : ids);
  a.ends = a.ends.filter((e) => !(set.has(e.member) && e.end === end));
  if (v === 'rule') return;
  for (const id of set) a.ends.push({ member: id, end, kind: v });
}
/** A round step in mm for a drag: the first of the display unit's round distances that is at least 6 px on screen (0.15 MW.547). */
export const SNAP_STEPS = { metric: [10, 50, 100, 250, 500, 1000], imperial: [25.4, 76.2, 152.4, 304.8, 1524] };
export function snapStep(mmPerPx, metric = true) {
  const l = SNAP_STEPS[metric ? 'metric' : 'imperial'];
  return l.find((v) => v >= 6 * mmPerPx) ?? l[l.length - 1];
}
/** A distance along a member of length L (mm) after snapping: within tol of an end, the middle or a third it takes that place; else a multiple of step. */
export function snapAlong(s, L, { step = 100, tol = 0 } = {}) {
  const x = Math.max(0, Math.min(L, s));
  let best = null;
  for (const [a, snap] of [[0, 'end'], [L / 3, 'third'], [L / 2, 'middle'], [2 * L / 3, 'third'], [L, 'end']]) if (Math.abs(x - a) <= tol && (!best || Math.abs(x - a) < Math.abs(x - best.a))) best = { a, snap };
  return best || { a: Math.max(0, Math.min(L, Math.round(x / step) * step)), snap: 'step' };
}
/** The foot of a column (its lower end). */
export function footOf(m) { return m.start[2] <= m.end[2] ? m.start : m.end; }
const nearPt = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= 1;
/** A column's own foot rule: 'rule' | 'fixed' | 'pinned' | 'free'. */
export function footKind(a, m) {
  const s = a.supports.find((x) => nearPt(x.at, footOf(m)));
  return !s ? 'rule' : s.fix.every(Boolean) ? 'fixed' : !s.fix.some(Boolean) ? 'free' : 'pinned';
}
export function footShared(a, cols) { const k = new Set(cols.map((m) => footKind(a, m))); return k.size === 1 ? [...k][0] : 'mixed'; }
/** Set the foot rule of every listed column in place. */
export function setFeet(a, cols, v) {
  const fix = { fixed: [true, true, true, true, true, true], pinned: [true, true, true, false, false, true], free: [false, false, false, false, false, false] }[v];
  for (const m of cols) {
    const foot = footOf(m);
    a.supports = a.supports.filter((q) => !nearPt(q.at, foot));
    if (fix) a.supports.push({ at: [...foot], fix: [...fix] });
  }
}
/** A column's own base springs [kx, ky, kz] (N/mm) or null (0.15 MW.634). */
export function footSpring(a, m) {
  const s = a.supports.find((x) => nearPt(x.at, footOf(m)));
  return s?.k ? s.k.slice(0, 3) : null;
}
/** Set the base springs of every listed column: a sprung direction is not held; the other directions keep the foot's own rule
 *  (its entry if it has one, else the model's bases rule: fixed or pinned). All three zero takes the springs off. */
export function setFeetSpring(a, cols, k3) {
  const k = [k3[0] || 0, k3[1] || 0, k3[2] || 0, 0, 0, 0];
  for (const m of cols) {
    const foot = footOf(m), cur = a.supports.find((q) => nearPt(q.at, foot));
    const base = cur ? [...cur.fix] : (a.bases === 'pinned' ? [true, true, true, false, false, true] : [true, true, true, true, true, true]);
    a.supports = a.supports.filter((q) => !nearPt(q.at, foot));
    if (!k.some((v) => v > 0)) continue;   // springs off: the foot goes back to the bases rule
    a.supports.push({ at: [...foot], fix: base.map((f, i) => (k[i] > 0 ? false : f)), k });
  }
}

/** Per drawn member: the largest of each action over its analysed pieces (parts: Map(id → [{ k, s0, s1 }])). */
export function partResults(parts, sol, key) {
  const R = sol.results[key];
  const out = new Map();
  if (!R) return out;
  for (const [id, list] of parts) {
    let ext = null;
    for (const q of list) {
      const e = memberExtremes(sol.prep, R, q.k);
      if (!ext) { ext = {}; for (const a of ACTIONS) ext[a] = { ...e[a], xMax: e[a].xMax + q.s0, xMin: e[a].xMin + q.s0 }; ext.defl = { ...e.defl, x: e.defl.x + q.s0 }; continue; }
      for (const a of ACTIONS) {
        if (e[a].max > ext[a].max) { ext[a].max = e[a].max; ext[a].xMax = e[a].xMax + q.s0; }
        if (e[a].min < ext[a].min) { ext[a].min = e[a].min; ext[a].xMin = e[a].xMin + q.s0; }
        ext[a].abs = Math.max(Math.abs(ext[a].max), Math.abs(ext[a].min));
      }
      if (e.defl.value > ext.defl.value) ext.defl = { ...e.defl, x: e.defl.x + q.s0 };
    }
    if (ext) out.set(id, { ext, pieces: list.length });
  }
  return out;
}

export function framePanel(host) {
  const { el, t } = host;
  const C = host.cls;
  // 0.9 GH.3-A: lengths in the app's display unit when it passes host.len; otherwise millimetres, exactly as before
  const L = host.len || null;
  const lenText = (mm) => (L ? L.text(mm) : String(Math.round(mm)));
  const ptText = (p) => (L ? L.point(p) : '(' + p.map((v) => Math.round(v)).join(', ') + ')');
  let result = null;       // { version, frame, sol, ms, error, shown }
  let setKey = '';
  let mode = 'deflected';
  let scale = 0;
  const form = { kind: 'udl', dir: 'down', value: '', a: '', b: '', case: '', share: 'length', edit: null };   // edit = { case, i, members, was } while a total load is being changed

  let modalRes = null;     // { version, out, error? } — the last modal run, valid while the model is unchanged (0.9 SU.908)
  let modeShown = 0;       // 0 = the ordinary results are drawn, k = mode k
  let design = null;       // { version, res } — the last member check, valid while the model is unchanged
  let brk = null;          // { version, res } — the last Break it, valid while the model is unchanged
  let weld = null;         // { version, res } — the last weld check (0.10 SU.1811), valid while the model is unchanged
  const wset = { size: 0, fexx: FEXX_E70 };      // the Welds block's own settings: leg in mm (0 = the wall, at most 8), AISC weld metal strength
  let liveCtl = null, liveOn = false, liveState = '';
  const designNow = () => (design && design.version === host.version() && design.res.ok ? design.res : null);
  const current = () => host.analysis() || defaultAnalysis(t);
  function change(label, fn) { const next = JSON.parse(JSON.stringify(current())); fn(next); return host.setAnalysis(label, next); }
  const stale = () => !result || result.version !== host.version();
  const rerender = () => host.rerender?.();

  function run() {
    const t0 = Date.now();
    modeShown = 0;
    let out;
    try {
      out = host.analyse();
      // 0.9 SU.1056: second order — the same analytical model solved again with K + K_G(N) (frame-solve.js); the app's builder is untouched
      if (current().secondOrder && out.sol.ok) out = { ...out, sol: solveFrame(out.frame.model, { secondOrder: true }) };
    }
    catch (err) { result = { version: host.version(), error: { code: 'internal', message: err?.message || String(err) } }; host.hide(); host.print(errorText(result)); rerender(); return result; }
    result = { version: host.version(), frame: out.frame, sol: out.sol, ms: Date.now() - t0 };
    if (!out.sol.ok) { result.error = out.sol.error; host.hide(); host.print(errorText(result)); rerender(); return result; }
    const keys = Object.keys(out.sol.results);
    if (!keys.includes(setKey)) setKey = keys.find((k) => k.startsWith('combo:')) || keys[0] || '';
    draw();
    host.print(t('frame.ui.ran', { members: out.frame.model.members.length, dofs: out.sol.dofs, ms: result.ms }));
    rerender();
    return result;
  }
  function draw() {
    if (!result || result.error || stale()) { host.hide(); return; }
    if (modeShown && modalRes?.out?.ok && modalRes.version === host.version() && host.fem) {
      const ms = host.fem.modeSolution(result.sol, modalRes.out, modeShown - 1);
      result.shown = host.show(result.frame, ms.sol, ms.key, { mode: 'deflected', scale });
      return;
    }
    result.shown = host.show(result.frame, result.sol, setKey, { mode, scale });
  }
  const pointOf = (nodeId) => { const n = result?.frame?.nodes?.find((x) => x.id === nodeId); return n ? ptText(n.p) : nodeId || ''; };
  function errorText(r) {
    const e = r.error;
    if (!e) return '';
    if (e.code === 'internal') return t('frame.err.internal', { message: e.message });
    return t('frame.err.' + e.code, { at: pointOf(e.node), dof: e.dof !== undefined ? t('frame.dof.' + e.dof) : '', member: e.member || '' });
  }

  // ---- downloads ----
  function tablesNow() {
    const data = reportData(result.frame.model, result.sol);
    const notes = result.frame.notes.map((x) => t(x.key, { n: x.n }));
    if (result.sol.secondOrder) notes.push(t('frame.so.note', { seg: result.sol.secondOrder.segments }));
    const tables = reportTables(data, t, { notes, model: result.frame.model, totals: result.frame.totals || [] });
    if (designNow()) tables.push(...designTables(designNow(), t));
    if (conc) tables.push(...conc.tables());
    if (lp) tables.push(...lp.tables());
    if (dp) tables.push(...dp.tables());
    if (weldNow()) tables.push(...weldTables(weldNow(), t));
    if (result.frame.model.plates?.length) tables.push(...plateTables(result.frame.model, result.sol, setKey, t));
    if (modalOk()) tables.push(...modalTables());
    return tables;
  }
  function exportPdf() {
    const today = new Date().toISOString().slice(0, 10);
    const { bytes, missing } = reportPdf(tablesNow(), { title: t('frame.ui.report-title'), sub: [result.frame.model.name, today].filter(Boolean).join('   '), page: (n, of) => t('frame.ui.page', { n, of }), continued: t('frame.ui.continued') });
    host.download(host.fileName() + '-analysis.pdf', bytes, 'application/pdf');
    host.print(missing ? t('frame.ui.pdf-missing', { n: missing }) : t('frame.ui.pdf-done'));
  }
  function exportCsv() {
    host.download(host.fileName() + '-analysis.csv', '﻿' + reportCsv(tablesNow()), 'text/csv');
    host.print(t('frame.ui.csv-done'));
  }
  function exportCraft() {
    const fm0 = result?.frame ? result.frame.model : host.analyse().frame.model;
    if (fm0.plates?.length || fm0.diaphragms?.length) { host.print(t('frame.ui.craft-plates')); return; }       // frame3d has no plates or floors: a file without them would mislead
    const fm = result?.frame ? result.frame.model : host.analyse().frame.model;
    const text = toCraftScript(fm, { title: t('frame.ui.craft-title', { name: fm.name || '' }), note: t('frame.ui.craft-note') });
    host.download(host.fileName() + '-frame.craft', text, 'text/plain');
    host.print(t('frame.ui.craft-done'));
  }

  // ---- pieces of the panel ----
  const sel = (value, options, onchange, attrs = {}) => el('select', { className: C.select, onchange: (e) => onchange(e.target.value), ...attrs }, ...options.map(([v, label]) => el('option', { value: v, selected: v === value }, label)));
  const btn = (label, onclick, attrs = {}) => el('button', { type: 'button', className: C.btn, onclick, ...attrs }, label);
  const link = (label, onclick, attrs = {}) => el('button', { type: 'button', className: C.link, onclick, ...attrs }, label);
  const head = (text, ...extra) => el('div', { className: C.head }, el('h3', {}, text), ...extra);
  const field = (label, control) => el('label', { className: 'fa-field' }, el('span', {}, label), control);
  const note = (text, attrs = {}) => el('p', { className: C.note, ...attrs }, text);
  const table = (heads, numeric, rows, attrs = {}) => el('div', { className: 'fa-wrap' }, el('table', { className: C.table, ...attrs },
    el('thead', {}, el('tr', {}, ...heads.map((h, i) => el('th', { scope: 'col', className: numeric.includes(i) ? 'n' : '' }, h)))),
    el('tbody', {}, ...rows)));
  const td = (v, num) => el('td', { className: num ? 'n' : '' }, v);

  function settingsBlock() {
    const a = current();
    const rules = { bases: ['fixed', 'pinned'], beamEnds: ['rigid', 'pinned'], braces: ['pinned', 'rigid'] };
    return el('div', { className: C.block + ' fa-settings' },
      head(t('frame.ui.h-assume')),
      el('div', { className: 'fa-row' }, ...(host.settings || Object.keys(rules)).map((key) =>
        field(t('frame.ui.f-' + key.toLowerCase()), sel(a[key], rules[key].map((v) => [v, t('frame.ui.opt-' + v)]), (v) => change(t('frame.ui.undo-settings'), (x) => { x[key] = v; }), { 'data-fa-setting': key })))),
      note(t('frame.ui.assume-note')));
  }

  function casesBlock() {
    const a = current();
    const nextId = (list, p) => { let k = list.length + 1; while (list.some((x) => x.id === p + k)) k++; return p + k; };
    const caseRows = a.cases.map((c, i) => el('tr', {},
      el('td', {}, el('input', { type: 'text', className: C.input, value: c.name, 'aria-label': t('frame.ui.f-casename'), onchange: (e) => change(t('frame.ui.undo-case'), (x) => { x.cases[i].name = e.target.value; }) })),
      el('td', {}, sel(c.kind, CASE_KINDS.map((k) => [k, t('frame.kind.' + k)]), (v) => change(t('frame.ui.undo-case'), (x) => { x.cases[i].kind = v; }), { 'aria-label': t('frame.ui.col-kind') })),
      el('td', {}, el('input', { type: 'checkbox', checked: !!c.selfWeight, 'aria-label': t('frame.ui.col-self'), onchange: (e) => change(t('frame.ui.undo-case'), (x) => { x.cases[i].selfWeight = e.target.checked ? 1 : 0; }) })),
      td(String(c.loads.length), true),
      el('td', {}, a.cases.length > 1 ? link(t('frame.ui.remove'), () => change(t('frame.ui.undo-case-remove'), (x) => { const id = x.cases[i].id; x.cases.splice(i, 1); for (const cb of x.combos) cb.factors = cb.factors.filter((f) => f.case !== id); })) : null)));
    const comboRows = a.combos.map((cb, i) => el('tr', {},
      el('td', {}, el('input', { type: 'text', className: C.input, value: cb.name, 'aria-label': t('frame.ui.f-comboname'), onchange: (e) => change(t('frame.ui.undo-combo'), (x) => { x.combos[i].name = e.target.value; }) })),
      ...a.cases.map((c) => {
        const f = cb.factors.find((x) => x.case === c.id);
        return el('td', {}, el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' fa-factor', value: f ? String(f.f) : '', 'aria-label': t('frame.ui.f-factor', { name: c.name }),
          onchange: (e) => change(t('frame.ui.undo-combo'), (x) => {
            const v = Number(String(e.target.value).replace(',', '.'));
            const fs = x.combos[i].factors.filter((q) => q.case !== c.id);
            if (e.target.value.trim() !== '' && Number.isFinite(v)) fs.push({ case: c.id, f: v });
            x.combos[i].factors = fs;
          }) }));
      }),
      el('td', {}, link(t('frame.ui.remove'), () => change(t('frame.ui.undo-combo-remove'), (x) => { x.combos.splice(i, 1); })))));
    return el('div', { className: C.block },
      head(t('frame.ui.h-cases'), btn(t('frame.ui.case-add'), () => change(t('frame.ui.undo-case-add'), (x) => { x.cases.push({ id: nextId(x.cases, 'C'), name: t('frame.case.new', { n: x.cases.length + 1 }), kind: 'other', selfWeight: 0, loads: [] }); }), { 'data-fa-case-add': '' })),
      table([t('frame.ui.col-case'), t('frame.ui.col-kind'), t('frame.ui.col-self'), t('frame.ui.col-loads'), ''], [3], caseRows, { 'data-fa-cases': '' }),
      head(t('frame.ui.h-combos'), btn(t('frame.ui.combo-add'), () => change(t('frame.ui.undo-combo-add'), (x) => { x.combos.push({ id: nextId(x.combos, 'K'), name: t('frame.case.combo-new', { n: x.combos.length + 1 }), factors: x.cases.map((c) => ({ case: c.id, f: 1 })) }); }), { 'data-fa-combo-add': '' })),
      a.combos.length ? table([t('frame.ui.col-combo'), ...a.cases.map((c) => c.name), ''], [], comboRows, { 'data-fa-combos': '' }) : note(t('frame.ui.combos-none')),
      note(t('frame.ui.combos-note')));
  }

  function loadText(l) {
    const v = l.type === 'udl' ? l.w : l.P / 1000;
    const down = l.dir === 'Z' && v < 0;
    const dir = down ? t('frame.ui.dir-down') : t('frame.ui.dir-' + dirKey(l.dir));
    const mag = Number((down ? -v : v).toFixed(3));
    const u = L ? '-u' : '';
    if (l.type === 'udl') return t('frame.ui.load-udl', { w: mag, dir, range: l.a !== undefined || l.b !== undefined ? t('frame.ui.load-range' + u, { a: lenText(l.a ?? 0), b: l.b !== undefined ? lenText(l.b) : t('frame.ui.load-end') }) : '' });
    return t('frame.ui.load-point' + u, { p: mag, dir, a: lenText(l.a) });
  }

  // ---- point loads moved along their member (0.15 MW.547: typed here, or dragged in the app's view) ----
  const atText = (a) => (L ? L.num(a) : r3(a));
  /** Every point load: where it is stored ({ case, i, was }) and what it is. */
  function pointLoads() {
    const out = [];
    for (const c of current().cases) c.loads.forEach((l, i) => { if (l.type === 'point') out.push({ case: c.id, caseName: c.name, i, member: l.member, dir: l.dir, P: l.P, a: l.a, was: JSON.stringify(l) }); });
    return out;
  }
  /** Put a point load `a` mm from its member's start: one undo step; false when the load changed meanwhile or does not move. */
  function movePoint(ref, a) {
    const l = current().cases.find((c) => c.id === ref.case)?.loads[ref.i];
    if (!l || JSON.stringify(l) !== ref.was || !Number.isFinite(a) || a < 0 || Math.abs(a - l.a) < 1e-6) return false;
    return !!change(t('frame.ui.undo-load-move'), (x) => { x.cases.find((c) => c.id === ref.case).loads[ref.i].a = a; });
  }
  function atField(c, l, i, id) {
    const label = L ? t('frame.ui.f-at-u', { u: L.mark() }) : t('frame.ui.f-at');
    return el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' fa-at', value: atText(l.a), 'aria-label': label, title: label, 'data-fa-point-at': c.id + ':' + i, onchange: (e) => {
      const s = String(e.target.value).trim(), v = s === '' ? NaN : L ? L.parse(s) : Number(s.replace(',', '.'));
      const len = lengthOf(id);
      if (!(v >= 0) || (len && v > len + 0.5)) { host.print(t('frame.ui.load-bad-at', { L: len ? lenText(len) : '' })); rerender(); return; }
      movePoint({ case: c.id, i, was: JSON.stringify(l) }, len ? Math.min(v, len) : v);
    } });
  }

  // ---- one total force shared over several members ----
  const lengthOf = (id) => {
    if (host.memberLength) return host.memberLength(id) || 0;
    const m = host.member(id);
    return m ? Math.hypot(m.end[0] - m.start[0], m.end[1] - m.start[1], m.end[2] - m.start[2]) : 0;
  };
  const r3 = (v) => String(Number(v.toFixed(3)) || 0);
  const typed = (s) => (String(s).trim() === '' ? NaN : Number(String(s).replace(',', '.')));
  const draftLoad = (members) => {
    const v = typed(form.value);
    return { type: 'total', members, dir: form.dir === 'down' ? 'Z' : form.dir, F: (Number.isFinite(v) ? v : 0) * (form.dir === 'down' ? -1000 : 1000), share: form.share };
  };
  /** Member, length, share, line load and the sum, written in the load's own sense (downward positive for "down"). */
  function sharesTable(load, attrs, remove = null) {
    const rows = totalRows(load, lengthOf);
    const sign = load.dir === 'Z' && (load.F < 0 || (load.F === 0 && form.dir === 'down')) ? -1 : 1;
    const known = load.F !== 0;
    const tail = remove ? [''] : [];
    return table([t('frame.ui.col-member'), L ? t('frame.total.col-length') : t('frame.total.col-length-mm'), t('frame.total.col-share'), t('frame.total.col-line'), ...tail], [1, 2, 3], [
      ...rows.map((r) => el('tr', { 'data-fa-share': r.member },
        td(host.member(r.member)?.label || r.member), td(lenText(r.L), true), td(known ? r3(sign * r.F / 1000) : '', true), td(known ? r3(sign * r.w) : '', true),
        ...(remove ? [el('td', {}, link(t('frame.ui.remove'), () => remove(r.member), { 'data-fa-total-drop': r.member }))] : []))),
      el('tr', { 'data-fa-share-sum': '' }, td(t('frame.total.sum')), td(''), td(known && rows.length ? r3(sign * rows.reduce((s, r) => s + r.w * r.L, 0) / 1000) : '', true), td(''), ...tail.map(() => td(''))),
    ], attrs);
  }
  function totalText(load) {
    const d = totalDirection(load.dir, load.F, t);
    return t('frame.total.line-' + load.share, { p: r3(d.value / 1000), dir: d.text, n: totalRows(load, lengthOf).length });
  }
  function editTotal(c, l, i) {
    const down = l.dir === 'Z' && l.F < 0;
    Object.assign(form, { kind: 'total', case: c.id, dir: down ? 'down' : l.dir, value: String(Number(((down ? -l.F : l.F) / 1000).toPrecision(15))), share: l.share, edit: { case: c.id, i, members: [...l.members], was: JSON.stringify(l) } });
    rerender();
  }
  function saveTotal(members) {
    const v = typed(form.value), e = form.edit;
    const load = draftLoad(members);
    if (!totalRows(load, lengthOf).length) { host.print(t('frame.ui.load-none-selected')); return; }
    if (!Number.isFinite(v) || v === 0) { host.print(t('frame.ui.load-bad-value')); return; }
    form.edit = null;
    change(t(e ? 'frame.total.undo-edit' : 'frame.total.undo-add'), (x) => {
      const to = x.cases.find((q) => q.id === form.case);
      if (e && e.case === form.case) { to.loads[e.i] = load; return; }
      if (e) x.cases.find((q) => q.id === e.case)?.loads.splice(e.i, 1);
      to.loads.push(load);
    });
    host.print(t(e ? 'frame.total.saved' : 'frame.total.added', { n: totalRows(load, lengthOf).length }));
  }
  /** The total loads of every case: one line each (Edit, Delete), then each one's shares. */
  function totalLoads(a) {
    const list = [];
    for (const c of a.cases) c.loads.forEach((l, i) => { if (l.type === 'total') list.push({ c, l, i }); });
    if (!list.length) return null;
    return el('div', { className: 'fa-totals', 'data-fa-totals': '' },
      table([t('frame.ui.col-case'), t('frame.ui.col-load'), ''], [], list.map(({ c, l, i }) => el('tr', { 'data-fa-total': '' },
        td(c.name), td(totalText(l)),
        el('td', {}, link(t('frame.total.edit'), () => editTotal(c, l, i), { 'data-fa-total-edit': '' }), ' ',
          link(t('frame.total.delete'), () => { form.edit = null; change(t('frame.ui.undo-load-remove'), (x) => { x.cases.find((q) => q.id === c.id).loads.splice(i, 1); }); }, { 'data-fa-total-delete': '' })))), { 'data-fa-total-list': '' }),
      ...list.map(({ c, l }) => {
        const n = totalRows(l, lengthOf).length;
        return el('div', {},
          note(c.name + ': ' + totalText(l)),
          n ? sharesTable(l, { 'data-fa-total-shares': '' }) : null,
          n < l.members.length ? note(n ? t('frame.total.missing', { n: l.members.length - n }) : t('frame.total.none'), { className: C.note + ' fa-warn', 'data-fa-total-missing': '' }) : null);
      }));
  }

  function loadsBlock() {
    const a = current();
    const ids = host.selection();
    if (!form.case || !a.cases.some((c) => c.id === form.case)) form.case = a.cases[0]?.id || '';
    // an undo or another change moved the load being edited: let the edit go
    if (form.edit && (form.kind !== 'total' || JSON.stringify(a.cases.find((c) => c.id === form.edit.case)?.loads[form.edit.i]) !== form.edit.was)) form.edit = null;
    const total = form.kind === 'total';
    const members = total ? (form.edit ? form.edit.members : ids) : ids;
    const unit = form.kind === 'udl' ? t('frame.ui.unit-knm') : t('frame.ui.unit-kn');
    const preview = el('div', { 'data-fa-total-preview': '' });
    const drawPreview = () => {
      if (!total) return;
      const shown = totalRows(draftLoad(members), lengthOf).length;
      preview.replaceChildren(...(shown ? [sharesTable(draftLoad(members), { 'data-fa-total-draft': '' }, form.edit ? (id) => { form.edit.members = form.edit.members.filter((m) => m !== id); rerender(); } : null)] : []));
    };
    const input = (key, label) => field(label, el('input', { type: 'text', inputMode: 'decimal', className: C.input, value: form[key], oninput: (e) => { form[key] = e.target.value; drawPreview(); }, 'data-fa-load': key }));
    function add() {
      if (total) { saveTotal(members); return; }
      const v = Number(String(form.value).replace(',', '.'));
      if (!ids.length) { host.print(t('frame.ui.load-none-selected')); return; }
      if (!Number.isFinite(v) || v === 0) { host.print(t('frame.ui.load-bad-value')); return; }
      const dir = form.dir === 'down' ? 'Z' : form.dir, sign = form.dir === 'down' ? -1 : 1;
      const num = (s) => (String(s).trim() === '' ? null : L ? L.parse(s) : Number(String(s).replace(',', '.')));
      const aa = num(form.a), bb = num(form.b);
      if ((aa !== null && !(aa >= 0)) || (bb !== null && !(bb > (aa ?? 0)))) { host.print(t('frame.ui.load-bad-range')); return; }
      change(t('frame.ui.undo-load-add', { n: ids.length }), (x) => {
        const c = x.cases.find((q) => q.id === form.case);
        for (const id of ids) {
          if (form.kind === 'udl') c.loads.push({ type: 'udl', member: id, dir, w: sign * v, ...(aa !== null ? { a: aa } : {}), ...(bb !== null ? { b: bb } : {}) });
          else if (form.kind === 'point') c.loads.push({ type: 'point', member: id, dir, P: sign * v * 1000, a: aa ?? 0 });
          else {
            const m = host.member(id);
            const F = [0, 0, 0, 0, 0, 0];
            F[{ X: 0, Y: 1, Z: 2 }[dir] ?? 2] = sign * v * 1000;
            c.loads.push({ type: 'node', at: [...(form.kind === 'start' ? m.start : m.end)], F });
          }
        }
      });
      host.print(t('frame.ui.load-added', { n: ids.length }));
    }
    const kinds = ['udl', 'point', 'start', 'end', 'total'];
    const dirs = form.kind === 'start' || form.kind === 'end' || total ? ['down', 'X', 'Y', 'Z'] : DIRS;
    if (!dirs.includes(form.dir)) form.dir = 'down';
    const listed = [];
    for (const id of ids.slice(0, 20)) for (const c of a.cases) c.loads.forEach((l, i) => { if (l.member === id) listed.push({ c, l, i, id }); });
    drawPreview();
    const more = form.edit ? ids.filter((id) => !form.edit.members.includes(id)) : [];
    return el('div', { className: C.block },
      head(t('frame.ui.h-loads')),
      note(total ? (form.edit ? t('frame.total.editing') : ids.length ? t('frame.total.sel', { n: ids.length }) : t('frame.total.pick')) : ids.length ? t('frame.ui.load-sel', { n: ids.length }) : t('frame.ui.load-pick')),
      el('div', { className: 'fa-row' },
        field(t('frame.ui.f-case'), sel(form.case, a.cases.map((c) => [c.id, c.name]), (v) => { form.case = v; }, { 'data-fa-load': 'case' })),
        field(t('frame.ui.f-loadkind'), sel(form.kind, kinds.map((k) => [k, t('frame.ui.kind-' + k)]), (v) => { form.kind = v; rerender(); }, { 'data-fa-load': 'kind' })),
        field(t('frame.ui.f-dir'), sel(form.dir, dirs.map((d) => [d, t('frame.ui.dir-' + dirKey(d))]), (v) => { form.dir = v; drawPreview(); }, { 'data-fa-load': 'dir' })),
        input('value', total ? t('frame.total.f-value') : t('frame.ui.f-value', { unit })),
        total ? field(t('frame.total.f-share'), sel(form.share, SHARES.map((k) => [k, t('frame.total.share-' + k)]), (v) => { form.share = v; drawPreview(); }, { 'data-fa-load': 'share' })) : null,
        form.kind === 'udl' || form.kind === 'point' ? input('a', L ? t(form.kind === 'udl' ? 'frame.ui.f-from-u' : 'frame.ui.f-at-u', { u: L.mark() }) : form.kind === 'udl' ? t('frame.ui.f-from') : t('frame.ui.f-at')) : null,
        form.kind === 'udl' ? input('b', L ? t('frame.ui.f-to-u', { u: L.mark() }) : t('frame.ui.f-to')) : null,
        btn(form.edit ? t('frame.total.save') : t('frame.ui.load-add'), add, { 'data-fa-load-add': '', disabled: !members.length }),
        form.edit ? btn(t('frame.total.add-selected'), () => { form.edit.members = [...form.edit.members, ...more]; rerender(); }, { 'data-fa-total-more': '', disabled: !more.length }) : null,
        form.edit ? btn(t('frame.total.cancel'), () => { form.edit = null; rerender(); }, { 'data-fa-total-cancel': '' }) : null),
      total ? preview : null,
      total ? note(t('frame.total.about')) : null,
      totalLoads(a),
      listed.length ? table([t('frame.ui.col-case'), t('frame.ui.col-member'), t('frame.ui.col-load'), ''], [], listed.map(({ c, l, i, id }) => el('tr', {},
        td(c.name), td(host.member(id)?.label || id), td(l.type === 'point' ? el('span', {}, loadText(l), atField(c, l, i, id)) : loadText(l)),
        el('td', {}, link(t('frame.ui.remove'), () => change(t('frame.ui.undo-load-remove'), (x) => { x.cases.find((q) => q.id === c.id).loads.splice(i, 1); })))))) : null,
      nodeLoads(a),
      host.floorLoads ? floorBlock(a) : null,
      endsBlock(ids));
  }
  /** A pressure on every slab (0.9 SU.1056): kN/m² down, per case; listed with a way to take it off. */
  const floorForm = { value: '' };
  function floorBlock(a) {
    const rows = [];
    for (const c of a.cases) c.loads.forEach((l, i) => { if (l.type === 'floor') rows.push({ c, l, i }); });
    function add() {
      const v = Number(String(floorForm.value).replace(',', '.'));
      if (!Number.isFinite(v) || v === 0 || Math.abs(v) > 10000) { host.print(t('frame.ui.load-bad-value')); return; }
      change(t('frame.floor.undo'), (x) => { x.cases.find((q) => q.id === form.case)?.loads.push({ type: 'floor', p: -v / 1000 }); });
      host.print(t('frame.floor.added'));
    }
    return el('div', { className: 'fa-floor', 'data-fa-floor': '' },
      el('div', { className: 'fa-row' },
        field(t('frame.floor.f-value'), el('input', { type: 'text', inputMode: 'decimal', className: C.input, value: floorForm.value, oninput: (e) => { floorForm.value = e.target.value; }, 'data-fa-floor-value': '' })),
        btn(t('frame.floor.add'), add, { 'data-fa-floor-add': '' })),
      note(t('frame.floor.about')),
      rows.length && result?.frame && !result.error && !stale() && !result.frame.model.plates?.length ? note(t('frame.floor.no-slabs'), { className: C.note + ' fa-warn' }) : null,
      rows.length ? table([t('frame.ui.col-case'), t('frame.ui.col-load'), ''], [], rows.map(({ c, l, i }) => el('tr', {}, td(c.name), td(t('frame.floor.row', { p: Number((-l.p * 1000).toFixed(3)) })),
        el('td', {}, link(t('frame.ui.remove'), () => change(t('frame.ui.undo-load-remove'), (x) => { x.cases.find((q) => q.id === c.id).loads.splice(i, 1); }))))), { 'data-fa-floor-loads': '' }) : null);
  }
  /** Loads at points (node loads), with a way to take them off. */
  function nodeLoads(a) {
    const rows = [];
    for (const c of a.cases) c.loads.forEach((l, i) => { if (l.type === 'node') rows.push({ c, l, i }); });
    if (!rows.length) return null;
    return table([t('frame.ui.col-case'), t('frame.ui.col-at'), t('frame.ui.col-load'), ''], [], rows.slice(0, 200).map(({ c, l, i }) => {
      const k = Math.max(0, l.F.findIndex((v) => v !== 0)), v = (l.F[k] || 0) / 1000;
      const down = k === 2 && v < 0;
      const dir = down ? t('frame.ui.dir-down') : t('frame.ui.dir-' + ['gx', 'gy', 'gz', 'gx', 'gy', 'gz'][k]);
      return el('tr', {}, td(c.name), td(ptText(l.at)), td(t('frame.ui.load-node', { p: Number((down ? -v : v).toFixed(3)), dir })),
        el('td', {}, link(t('frame.ui.remove'), () => change(t('frame.ui.undo-load-remove'), (x) => { x.cases.find((q) => q.id === c.id).loads.splice(i, 1); }))));
    }), { 'data-fa-node-loads': '' });
  }
  /** One selected member's own end releases and, for a column, its own base. */
  function endsBlock(ids) {
    if (!ids.length) return null;
    const a = current(), ms = ids.map((id) => host.member(id)).filter(Boolean);
    if (!ms.length) return null;
    const many = ms.length > 1;
    const withMixed = (v, opts) => v === 'mixed' ? [['mixed', t('frame.ui.end-mixed')], ...opts] : opts;
    const out = ['start', 'end'].map((end) => field(t('frame.ui.f-' + end), sel(endShared(a, ids, end), withMixed(endShared(a, ids, end), ['rule', 'rigid', 'pinned'].map((v) => [v, t('frame.ui.end-' + v)])), (v) => { if (v === 'mixed') return; change(t(many ? 'frame.ui.undo-ends-many' : 'frame.ui.undo-ends'), (x) => setEnds(x, ids, end, v, ids.filter((id) => host.member(id)))); }, { 'data-fa-end': end })));
    const cols = ms.filter((m) => m.type === 'column');
    if (cols.length) {
      const cur = footShared(a, cols);
      out.push(field(t('frame.ui.f-base'), sel(cur, withMixed(cur, ['rule', 'fixed', 'pinned', 'free'].map((v) => [v, t('frame.ui.base-' + v)])), (v) => { if (v === 'mixed') return; change(t(many ? 'frame.ui.undo-base-many' : 'frame.ui.undo-base'), (x) => setFeet(x, cols, v)); }, { 'data-fa-base': '' })));
      // springs at the foot (0.15 MW.634): kN/mm along X, Y, Z; a sprung direction is not held; written into the IFC with the support
      const ks = footSpring(a, cols[0]) || [0, 0, 0], same = cols.every((m) => (footSpring(a, m) || [0, 0, 0]).every((v, i) => v === ks[i]));
      out.push(field(t('frame.ui.f-spring'), el('span', { className: 'fa-spring' }, ...[0, 1, 2].map((d) => numIn(same ? Number((ks[d] / 1000).toPrecision(6)) : '', (v) => { if (v < 0) { rerender(); return; } const k3 = same ? ks.slice() : [0, 0, 0]; k3[d] = v * 1000; change(t('frame.ui.undo-spring'), (x) => setFeetSpring(x, cols, k3)); }, { 'data-fa-spring': 'XYZ'[d], title: t('frame.ui.spring-dir', { dir: 'XYZ'[d] }), 'aria-label': t('frame.ui.spring-dir', { dir: 'XYZ'[d] }) })))));
    }
    return el('div', { className: 'fa-row' }, el('span', { className: 'fa-lead' }, many ? t('frame.ui.ends-of-many', { n: ms.length }) : t('frame.ui.ends-of', { name: ms[0].label })), ...out);
  }

  // ---- design checks (0.7 SU.878) ----
  const numIn = (value, onchange, attrs = {}) => el('input', { type: 'text', inputMode: 'decimal', className: C.input + ' fa-factor', value: String(value), onchange: (e) => { const v = Number(String(e.target.value).replace(',', '.')); if (Number.isFinite(v)) onchange(v); else rerender(); }, ...attrs });
  function makeCombos() {
    const a = current(), D = cleanDesign(a.design);
    if (D.code === 'none') { host.print(t('frame.des.err.no-code')); return; }
    const gen = generateCombos(D.code, a.cases.map((c) => ({ id: c.id, name: c.name, kind: c.kind })), { na: D.na.combos, eq: D.eq });
    if (!gen.combos.length) { host.print(t('frame.des.err.no-made')); return; }
    change(t('frame.des.undo-gen'), (x) => {
      x.combos = [...x.combos.filter((c) => !c.limit), ...gen.combos];
      x.design = D;
    });
    host.print(t('frame.des.made', { n: gen.combos.length, clause: D.code === 'en' ? 'EN 1990' : 'ASCE 7' }) + (gen.warnings.some((w) => w.code === 'other-skipped') ? ' ' + t('frame.des.other-skipped') : ''));
  }
  function runDesign() {
    const a = current(), D = cleanDesign(a.design);
    if (D.code === 'none') { host.print(t('frame.des.err.no-code')); return; }
    if (!result || result.error || stale()) run();
    if (!result || result.error) return;
    const res = checkFrame(result.frame.model, result.sol, D);
    design = { version: host.version(), res };
    if (!res.ok) { host.print(t('frame.des.err.' + res.error)); host.showUtil?.(result.frame, null); rerender(); return; }
    host.print(t('frame.des.checked', { n: res.counts.checked, bad: res.counts.failed, skip: res.counts.notChecked }));
    showUtil();
    rerender();
  }
  // ---- weld checks (0.10 SU.1811; frame-weld.js, groups from frame-members.js jointWelds) ----
  const weldNow = () => (weld && weld.version === host.version() && weld.res.ok ? weld.res : null);
  function runWelds() {
    const D = cleanDesign(current().design);
    if (D.code === 'none') { host.print(t('frame.des.err.no-code')); return; }
    if (!result || result.error || stale()) run();
    if (!result || result.error) return;
    const groups = jointWelds(result.frame.model, { size: wset.size > 0 ? wset.size : null });
    if (!groups.length) { weld = null; host.print(t('frame.weld.err.no-joints')); rerender(); return; }
    const res = checkWelds(result.frame.model, result.sol, groups, { code: D.code, grade: D.grade, na: D.na, fexx: wset.fexx });
    weld = { version: host.version(), res };
    if (!res.ok) { host.print(t('frame.weld.err.' + res.error)); rerender(); return; }
    host.print(t('frame.weld.counts-text', { n: res.counts.groups - res.counts.notChecked, bad: res.counts.failed, skip: res.counts.notChecked, combos: res.counts.combos }));
    rerender();
  }
  function weldBlock() {
    if (!host.design) return null;
    const D = cleanDesign(current().design);
    const out = [head(t('frame.weld.h'), btn(t('frame.weld.run'), runWelds, { 'data-fa-weld-run': '', disabled: D.code === 'none' })), el('p', { className: 'fa-aid', 'data-fa-weld-aid': '' }, t('frame.weld.aid'))];
    if (D.code === 'none') { out.push(note(t('frame.des.pick'))); return el('div', { className: C.block + ' fa-weld' }, ...out); }
    out.push(el('div', { className: 'fa-row' },
      field(t('frame.weld.f-size'), numIn(wset.size, (v) => { wset.size = Math.max(0, v); weld = null; rerender(); }, { 'data-fa-weld': 'size' })),
      D.code === 'asce-aisc' ? field(t('frame.weld.f-fexx'), numIn(wset.fexx, (v) => { wset.fexx = v; weld = null; rerender(); }, { 'data-fa-weld': 'fexx' })) : null));
    const res = weldNow();
    if (!res) { out.push(note(weld && weld.version !== host.version() ? t('frame.des.stale') : t('frame.weld.none-yet'), { 'data-fa-weld-state': '' })); return el('div', { className: C.block + ' fa-weld' }, ...out); }
    out.push(note(t('frame.weld.counts-text', { n: res.counts.groups - res.counts.notChecked, bad: res.counts.failed, skip: res.counts.notChecked, combos: res.counts.combos }), { 'data-fa-weld-summary': '' }));
    const rows = [...res.groups].sort((x, y) => (y.util ?? -1) - (x.util ?? -1));
    out.push(table([t('frame.weld.group'), t('frame.rep.member'), t('frame.weld.end'), t('frame.des.util'), t('frame.des.state'), t('frame.des.governs')], [3], rows.map((g) => el('tr', { 'data-fa-weld-row': g.status },
      td(g.id), td(g.member), td(g.end), el('td', { className: 'n' }, pct(g.util)), td(t('frame.des.st.' + g.status)),
      td(g.util === null ? t('frame.weld.why.' + g.why) : t('frame.weld.check.' + g.governs.check) + ' · ' + g.governs.clause + (g.setName ? ' · ' + g.setName : '')))), { 'data-fa-weld-table': '' }));
    out.push(note(t('frame.weld.limits')));
    return el('div', { className: C.block + ' fa-weld' }, ...out);
  }

  // ---- what breaks first (0.8 round 3, EG.31) ----
  const brkNow = () => (brk && brk.version === host.version() && brk.res.ok ? brk.res : null);
  async function runBreak() {
    const a = current(), D = cleanDesign(a.design);
    if (!host.breakit) return { ok: false, error: 'no-break' };
    if (D.code === 'none') { host.print(t('frame.des.err.no-code')); return { ok: false, error: 'no-code' }; }
    if (!result || result.error || stale()) run();
    if (!result || result.error) return { ok: false, error: 'no-solution' };
    const v = host.version();
    let res;
    try { res = await breakFrame(result.frame.model, D, { B: host.breakit.B, connections: host.breakit.connections ? host.breakit.connections(result.frame) : [], cancelled: () => v !== host.version() }); }
    catch (err) { host.print(t('frame.break.err.internal', { error: err?.message || String(err) })); return { ok: false, error: 'internal' }; }
    if (v !== host.version()) return { ok: false, error: 'stale' };      // the model changed while it ran: not wanted
    brk = { version: v, res };
    if (!res.ok) { host.print(t('frame.break.err.' + res.error)); host.breakit.setProblems?.([]); rerender(); return res; }
    const top = res.findings[0];
    host.print(t('frame.break.done', { n: res.findings.length, first: top ? (top.subject.label || top.subject.id) : '' }));
    host.breakit.setProblems?.(host.breakit.B.findingProblems(res.findings, { source: host.breakit.source || 'breakit' }));
    // colour: the members over 1 and the weakest one
    const m = new Map();
    for (const h of res.highlight) if (h.kind === 'member') {
      const k = result.frame.model.members.findIndex((q) => q.id === h.id);
      for (const [id, list] of result.frame.parts) if (list.some((q) => q.k === k)) m.set(id, h.level === 'fail' ? 1.5 : 0.99);
    }
    if (m.size) host.showUtil?.(result.frame, m);
    rerender();
    return res;
  }
  function breakBlock() {
    if (!host.breakit) return null;
    const D = cleanDesign(current().design);
    const out = [head(t('frame.break.h'), btn(t('frame.break.run'), runBreak, { 'data-fa-break-run': '', disabled: D.code === 'none' })), el('p', { className: 'fa-aid' }, t('frame.break.aid'))];
    const res = brkNow();
    if (!res) { out.push(note(brk && brk.version !== host.version() ? t('frame.des.stale') : t('frame.break.none-yet'), { 'data-fa-break-state': '' })); return el('div', { className: C.block + ' fa-break' }, ...out); }
    const r = res.reserve;
    if (res.combo) out.push(note(t('frame.break.combo', { name: res.combo.name, util: pct(res.combo.util), member: host.member(res.combo.member)?.label || res.combo.member || '' }), { 'data-fa-break-combo': '' }));
    if (r && r.factor !== null) out.push(note(t(r.bounded === false ? 'frame.break.reserve-unbounded' : 'frame.break.reserve', { f: Number(r.factor.toPrecision(3)) }), { 'data-fa-break-reserve': '' }));
    out.push(table([t('frame.break.col-what'), t('frame.des.util'), t('frame.break.col-factor'), t('frame.des.state')], [1, 2], res.findings.map((f) => el('tr', { 'data-fa-break-row': f.kind + ':' + (f.failing ? 'fail' : 'ok') },
      el('td', {}, t('frame.break.kind-' + f.kind) + ': ' + (f.subject.label || f.subject.id)), el('td', { className: 'n' }, f.util === null || f.util === undefined ? '' : pct(f.util)),
      el('td', { className: 'n' }, f.factor === null || f.factor === undefined ? '' : Number(f.factor.toPrecision(3)) + ' ×'), td(f.failing ? t('frame.des.st.fail') : t('frame.des.st.ok')))), { 'data-fa-break-table': '' }));
    if (res.notChecked.length) out.push(note(t('frame.break.not-checked', { n: res.notChecked.length })));
    out.push(note(t('frame.break.limits')));
    return el('div', { className: C.block + ' fa-break' }, ...out);
  }

  // ---- live re-solve (0.8 round 3, EG.29) ----
  function setLive(on) {
    if (!host.live) return;
    liveOn = !!on;
    if (liveOn) {
      liveCtl ||= host.live.frameLive({
        solve: async (_v, ctx) => { if (ctx.cancelled()) return null; if (design && cleanDesign(current().design).code !== 'none') runDesign(); else run(); return true; },
        onStatus: (st) => { liveState = st.state; },
        onError: () => { liveState = 'error'; },
      });
      liveCtl.change(host.version());
    } else { liveCtl?.stop(); liveState = ''; }
    rerender();
  }
  function utilMap() {
    const res = designNow();
    if (!res || !result?.frame) return null;
    const out = new Map();
    for (const [id, list] of result.frame.parts) {
      let u = null;
      for (const q of list) { const v = res.members[q.k]?.util; if (v !== null && v !== undefined) u = Math.max(u ?? 0, v); }
      out.set(id, u);
    }
    return out;
  }
  function showUtil() { const m = utilMap(); if (m) host.showUtil?.(result.frame, m); }
  const pct = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : (Math.round(v * 1000) / 10).toFixed(1) + ' %');
  function designBlock() {
    if (!host.design) return null;
    const a = current(), D = cleanDesign(a.design);
    const set = (label, fn) => change(label, (x) => { x.design = cleanDesign(fn(cleanDesign(x.design))); });
    const grades = D.code === 'none' ? [] : Object.keys(GRADES[D.code]);
    const na = D.na;
    const naRow = (label, get, put) => field(label, numIn(get, (v) => set(t('frame.des.undo-settings'), (d) => put(d, v))));
    const out = [head(t('frame.des.h'), btn(t('frame.des.make'), makeCombos, { 'data-fa-des-make': '', disabled: D.code === 'none' }), btn(t('frame.des.check'), runDesign, { 'data-fa-des-run': '', disabled: D.code === 'none' })),
      el('p', { className: 'fa-aid', 'data-fa-des-aid': '' }, t('frame.des.aid')),
      el('div', { className: 'fa-row' },
        field(t('frame.des.f-code'), sel(D.code, ['none', 'asce-aisc', 'en'].map((v) => [v, t('frame.des.code-' + v)]), (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, code: v, grade: DEFAULT_GRADE[v] || '' })), { 'data-fa-des': 'code' })),
        D.code === 'none' ? null : field(t('frame.des.f-grade'), sel(D.grade, grades.map((g) => [g, g]), (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, grade: v })), { 'data-fa-des': 'grade' })),
        D.code === 'en' ? field(t('frame.des.f-eq'), sel(D.eq, [['6.10', t('frame.des.eq-610')], ['6.10ab', t('frame.des.eq-610ab')]], (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, eq: v })), { 'data-fa-des': 'eq' })) : null)];
    if (D.code === 'none') { out.push(note(t('frame.des.pick'))); return el('div', { className: C.block + ' fa-design' }, ...out); }
    out.push(el('div', { className: 'fa-row' },
      field(t('frame.des.f-ky'), numIn(D.ky, (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, ky: v })), { 'data-fa-des': 'ky' })),
      field(t('frame.des.f-kz'), numIn(D.kz, (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, kz: v })), { 'data-fa-des': 'kz' })),
      field(t('frame.des.f-lb'), numIn(D.lbRatio, (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, lbRatio: v })), { 'data-fa-des': 'lb' })),
      field(t('frame.des.f-defl'), numIn(D.deflLimit, (v) => set(t('frame.des.undo-settings'), (d) => ({ ...d, deflLimit: v })), { 'data-fa-des': 'defl' }))));
    out.push(note(t('frame.des.lengths-note')));
    if (D.code === 'en') {
      const kinds = ['live', 'roof', 'snow', 'wind'];
      out.push(el('details', { className: 'fa-na', 'data-fa-na': '' }, el('summary', {}, t('frame.des.na-h')),
        note(t('frame.des.na-note')),
        el('div', { className: 'fa-row' },
          naRow('γG', na.combos.gammaG, (d, v) => { d.na.combos.gammaG = v; return d; }), naRow('γG,inf', na.combos.gammaGinf, (d, v) => { d.na.combos.gammaGinf = v; return d; }),
          naRow('γQ', na.combos.gammaQ, (d, v) => { d.na.combos.gammaQ = v; return d; }), naRow('ξ', na.combos.xi, (d, v) => { d.na.combos.xi = v; return d; }),
          naRow('γM0', na.steel.gammaM0, (d, v) => { d.na.steel.gammaM0 = v; return d; }), naRow('γM1', na.steel.gammaM1, (d, v) => { d.na.steel.gammaM1 = v; return d; }),
          naRow('γM2', na.steel.gammaM2, (d, v) => { d.na.steel.gammaM2 = v; return d; }), naRow('η', na.steel.eta, (d, v) => { d.na.steel.eta = v; return d; })),
        el('div', { className: 'fa-row' },
          field(t('frame.des.f-ltb'), sel(na.steel.ltbMethod, [['general', t('frame.des.ltb-general')], ['rolled', t('frame.des.ltb-rolled')]], (v) => set(t('frame.des.undo-settings'), (d) => { d.na.steel.ltbMethod = v; return d; }), { 'data-fa-des': 'ltb' })),
          ...(na.steel.ltbMethod === 'rolled' ? [naRow('λ̄LT,0', na.steel.lamLT0, (d, v) => { d.na.steel.lamLT0 = v; return d; }), naRow('β', na.steel.beta, (d, v) => { d.na.steel.beta = v; return d; })] : [])),
        table([t('frame.des.psi'), ...kinds.map((k) => t('frame.kind.' + k))], [1, 2, 3, 4], ['psi0', 'psi1', 'psi2'].map((key) => el('tr', {}, td('ψ' + key.slice(3)),
          ...kinds.map((k) => el('td', {}, numIn(na.combos[key][k], (v) => set(t('frame.des.undo-settings'), (d) => { d.na.combos[key][k] = v; return d; }), { 'data-fa-psi': key + ':' + k }))))))));
    }
    const res = designNow();
    const nStrength = a.combos.filter((c) => c.limit === 'strength').length;
    if (!nStrength) out.push(note(t('frame.des.no-combos'), { 'data-fa-des-nocombos': '' }));
    else out.push(note(t('frame.des.have-combos', { n: nStrength, m: a.combos.filter((c) => c.limit === 'service').length })));
    if (!res) { out.push(note(design && design.version !== host.version() ? t('frame.des.stale') : t('frame.des.none-yet'), { 'data-fa-des-state': '' })); return el('div', { className: C.block + ' fa-design' }, ...out); }
    out.push(note(t('frame.des.counts-text', { n: res.counts.checked, partial: res.counts.partial, bad: res.counts.failed, skip: res.counts.notChecked, combos: res.combos }), { 'data-fa-des-summary': '' }));
    if (res.modulus) out.push(note(t('frame.des.modulus-text', res.modulus)));
    const rows = [...res.members.entries()].sort((x, y) => (y[1].util ?? -1) - (x[1].util ?? -1));
    const idOf = (k) => { for (const [id, list] of result.frame.parts) if (list.some((q) => q.k === k)) return id; return null; };
    out.push(table([t('frame.rep.member'), t('frame.rep.section'), t('frame.des.util'), t('frame.des.state'), t('frame.des.governs'), t('frame.des.set')], [2], rows.map(([k, m]) => {
      const id = idOf(k), lab = id ? host.member(id)?.label || id : m.id;
      const rgb = m.util === null ? null : utilRamp(m.util).map((v) => Math.round(v * 255)).join(',');
      return el('tr', { 'data-fa-des-row': m.status },
        el('td', {}, id ? el('button', { type: 'button', className: C.link, onclick: () => host.select(id) }, lab) : lab),
        td(m.section),
        el('td', { className: 'n' }, rgb ? el('span', { className: 'fa-util', style: '--fa-util:rgb(' + rgb + ')' }, pct(m.util)) : ''),
        td(t('frame.des.st.' + m.status)),
        td(m.status === 'not-checked' ? t('frame.des.why.' + m.why) : t('frame.des.check.' + m.check.id) + ' · ' + m.check.clause + (m.partial?.length ? ' · ' + t('frame.des.partial', { why: t('frame.des.why.' + m.partial[0]) }) : '')),
        td(m.status === 'not-checked' ? '' : (m.sets.find((q) => q.set === m.set)?.name || '')));
    }), { 'data-fa-des-table': '' }));
    out.push(note(t('frame.des.signs')));
    return el('div', { className: C.block + ' fa-design' }, ...out);
  }

  // ---- Finite elements: natural frequencies (0.9 SU.908; lib/fem through host.fem) ----
  const modalOk = () => !!(modalRes && modalRes.version === host.version() && modalRes.out?.ok);
  const pctOf = (v, tot) => (tot > 0 ? (100 * v / tot).toFixed(1) : '0.0');
  function runModal() {
    if (!host.fem) return;
    const f = current().fem || { modes: 6, bending: 'mitc4' };
    if (!result || result.error || stale()) { run(); if (!result || result.error) return; }
    let out;
    try { out = host.fem.modal(result.frame.model, { n: f.modes, bending: f.bending }); }
    catch (err) { out = { ok: false, error: { code: 'internal', message: err?.message || String(err) } }; }
    modalRes = { version: host.version(), out };
    modeShown = out.ok && out.rows.length ? 1 : 0;
    draw();
    host.print(out.ok ? t('frame.fem.ran', { n: out.rows.length, dofs: out.dofs }) : t('frame.fem.err.' + out.error.code, { message: out.error.message || '' }));
    rerender();
  }
  function modalTables() {
    const o = modalRes.out, tot = o.total;
    /* i18n-ignore-start: column heads that are symbols / units */
    return [{ title: t('frame.fem.title'), head: [t('frame.fem.col-mode'), 'f (Hz)', 'T (s)', 'X (%)', 'Y (%)', 'Z (%)'], numeric: [0, 1, 2, 3, 4, 5],
      rows: o.rows.map((q) => [String(q.n), q.hz.toFixed(3), q.period.toFixed(4), pctOf(q.mass[0], tot[0]), pctOf(q.mass[1], tot[1]), pctOf(q.mass[2], tot[2])]) },
    { title: t('frame.pl.about'), head: [t('frame.rep.item'), t('frame.rep.value')], numeric: [], rows: [[t('frame.pl.method'), t('frame.fem.method')], [t('frame.pl.limits'), t('frame.fem.limits')]] }];
    /* i18n-ignore-end */
  }
  function femBlock() {
    if (!host.fem) return null;
    const f = current().fem || { modes: 6, bending: 'mitc4' };
    const out = [head(t('frame.fem.h'), el('button', { type: 'button', className: C.primary, onclick: runModal, 'data-fa-modal-run': '' }, t('frame.fem.run')))];
    out.push(el('div', { className: 'fa-row' },
      field(t('frame.fem.f-modes'), sel(String(f.modes), [3, 6, 10, 20].map((n) => [String(n), String(n)]), (v) => change(t('frame.fem.undo'), (x) => { x.fem = { ...(x.fem || { bending: 'mitc4' }), modes: Number(v) }; }), { 'data-fa-modes': '' })),
      field(t('frame.fem.f-slab'), sel(f.bending, [['mitc4', t('frame.fem.slab-mitc4')], ['dkq', t('frame.fem.slab-dkq')]], (v) => change(t('frame.fem.undo'), (x) => { x.fem = { ...(x.fem || { modes: 6 }), bending: v }; }), { 'data-fa-slab': '' }))));
    out.push(note(t('frame.fem.about')));
    if (!modalRes) return el('div', { className: C.block + ' fa-fem' }, ...out);
    if (modalRes.version !== host.version()) { out.push(note(t('frame.ui.results-stale'), { 'data-fa-modal-stale': '' })); return el('div', { className: C.block + ' fa-fem' }, ...out); }
    const o = modalRes.out;
    if (!o.ok) { out.push(el('p', { className: C.error, role: 'alert', 'data-fa-modal-error': '' }, t('frame.fem.err.' + o.error.code, { message: o.error.message || '' }))); return el('div', { className: C.block + ' fa-fem' }, ...out); }
    for (const w of o.warnings) out.push(note(t('frame.fem.warn.' + w.code, { n: w.n ?? '' }), { className: C.note + ' fa-warn' }));
    out.push(el('div', { className: 'fa-row' }, field(t('frame.fem.f-show'), sel(String(modeShown), [['0', t('frame.fem.show-none')], ...o.rows.map((q) => [String(q.n), t('frame.fem.show-mode', { n: q.n, hz: q.hz.toFixed(2) })])], (v) => { modeShown = Number(v); draw(); rerender(); }, { 'data-fa-modal-show': '' }))));
    const tot = o.total;
    out.push(table([t('frame.fem.col-mode'), 'f (Hz)', 'T (s)', 'X (%)', 'Y (%)', 'Z (%)', t('frame.fem.col-cum')], [0, 1, 2, 3, 4, 5, 6], o.rows.map((q) =>
      el('tr', { 'data-fa-modal-row': q.n }, td(String(q.n), 1), td(q.hz.toFixed(3), 1), td(q.period.toFixed(4), 1), td(pctOf(q.mass[0], tot[0]), 1), td(pctOf(q.mass[1], tot[1]), 1), td(pctOf(q.mass[2], tot[2]), 1),
        td(['X ' + pctOf(q.cum[0], tot[0]), 'Y ' + pctOf(q.cum[1], tot[1]), 'Z ' + pctOf(q.cum[2], tot[2])].join(' · '), 1))), { 'data-fa-modal-table': '' }));
    out.push(note(t('frame.fem.mass', { kg: Math.round(o.mass), dofs: o.dofs })));
    out.push(note(host.fem.note));
    return el('div', { className: C.block + ' fa-fem' }, ...out);
  }

  function resultsBlock() {
    const out = [];
    const ok = result && !result.error && !stale();
    out.push(el('div', { className: C.head }, el('h3', {}, t('frame.ui.h-results')),
      el('button', { type: 'button', className: C.primary, onclick: run, 'data-fa-run': '' }, t('frame.ui.run')),
      link(t('frame.ui.pdf'), exportPdf, { disabled: !ok, 'data-fa-pdf': '' }),
      link(t('frame.ui.csv'), exportCsv, { disabled: !ok, 'data-fa-csv': '' }),
      link(t('frame.ui.craft'), exportCraft, { 'data-fa-craft': '' })));
    out.push(el('label', { className: 'fa-live' }, el('input', { type: 'checkbox', checked: !!current().secondOrder, 'data-fa-second': '', onchange: (e) => change(t('frame.so.undo'), (a) => { if (e.target.checked) a.secondOrder = true; else delete a.secondOrder; }) }), ' ', t('frame.so.on')));
    if (host.live) out.push(el('label', { className: 'fa-live' }, el('input', { type: 'checkbox', checked: liveOn, 'data-fa-live': '', onchange: (e) => setLive(e.target.checked) }), ' ', t('frame.live.on'), liveOn && liveState ? ' · ' + t('frame.live.state-' + (liveState.replace(/-running$/, '') === liveState ? liveState : 'running')) : ''));
    if (!result) { out.push(note(t('frame.ui.results-none'))); return out; }
    if (stale()) { out.push(note(t('frame.ui.results-stale'), { 'data-fa-stale': '' })); return out; }
    if (result.error) { out.push(el('p', { className: C.error, role: 'alert', 'data-fa-error': '' }, errorText(result))); return out; }
    const sol = result.sol, keys = Object.keys(sol.results);
    out.push(el('div', { className: 'fa-row' },
      field(t('frame.ui.f-show'), sel(setKey, keys.map((k) => [k, (k.startsWith('combo:') ? t('frame.ui.combo-prefix') : '') + sol.results[k].name]), (v) => { setKey = v; modeShown = 0; draw(); rerender(); }, { 'data-fa-set': '' })),
      field(t('frame.ui.f-mode'), sel(mode, [...MODES, ...(result.frame.model.plates?.length ? PLATE_MODES : [])].map((m) => [m, t('frame.ui.mode-' + m.toLowerCase())]), (v) => { mode = v; modeShown = 0; draw(); rerender(); }, { 'data-fa-mode': '' })),
      mode === 'deflected' ? field(t('frame.ui.f-scale'), sel(String(scale), [['0', t('frame.ui.scale-auto')], ...[1, 10, 50, 100, 500].map((s) => [String(s), t('frame.ui.scale-times', { s })])], (v) => { scale = Number(v); draw(); rerender(); }, { 'data-fa-scale': '' })) : null));
    const R = sol.results[setKey];
    const shown = result.shown;
    out.push(note(t('frame.ui.summary', { nodes: result.frame.model.nodes.length, members: result.frame.model.members.length, dofs: sol.dofs, ms: result.ms, fz: KN(-R.applied[2]), rz: KN(R.reacted[2]) })
      + (mode === 'deflected' && shown?.scale ? ' ' + t('frame.ui.scale-used', { s: shown.scale >= 10 ? Math.round(shown.scale) : Number(shown.scale.toPrecision(2)) }) : ''), { 'data-fa-summary': '' }));
    if (R.second) out.push(note(R.second.converged ? t('frame.so.result', { n: R.second.iterations, a: R.second.amplification.toFixed(3), seg: R.second.segments }) : t('frame.so.not-converged', { n: R.second.iterations }), { className: C.note + (R.second.converged ? '' : ' fa-warn'), 'data-fa-second-result': '' }));
    for (const w of [...sol.warnings.slice(0, 6), ...(result.frame.warnings || []).slice(0, 3)]) out.push(note(t('frame.warn.' + w.code, { node: pointOf(w.node), dof: w.dof !== undefined ? t('frame.dof.' + w.dof) : '', id: w.id ?? '' }), { className: C.note + ' fa-warn' }));
    if (result.frame.skipped.length) out.push(note(t('frame.ui.skipped', { n: result.frame.skipped.length, ids: result.frame.skipped.slice(0, 8).map((s) => host.member(s.id)?.label || s.id).join(', ') }), { className: C.note + ' fa-warn' }));
    const res = partResults(result.frame.parts, sol, setKey);
    const rows = [...res].sort((x, y) => y[1].ext.My.abs - x[1].ext.My.abs);
    const sm = (e) => (Math.abs(e.max) >= Math.abs(e.min) ? e.max : e.min);
    /* i18n-ignore-start: symbols and units */
    const forceHeads = ['N (kN)', 'Vz (kN)', 'Vy (kN)', 'My (kN·m)', 'Mz (kN·m)', 'T (kN·m)'];
    const reacHeads = ['Fx (kN)', 'Fy (kN)', 'Fz (kN)', 'Mx (kN·m)', 'My (kN·m)', 'Mz (kN·m)'];
    /* i18n-ignore-end */
    out.push(table([t('frame.ui.col-member'), t('frame.ui.col-type'), t('frame.ui.col-profile'), ...forceHeads, L ? t('frame.ui.col-defl-u', { u: L.smallMark() }) : t('frame.ui.col-defl'), ''], [3, 4, 5, 6, 7, 8, 9], rows.map(([id, r]) => {
      const m = host.member(id);
      return el('tr', {},
        el('td', {}, el('button', { type: 'button', className: C.link, onclick: () => host.select(id) }, m?.label || id)),
        td(m ? t('frame.ui.type-' + m.type) : ''), td(m?.profile || ''),
        td(KN(sm(r.ext.N)), 1), td(KN(sm(r.ext.Vz)), 1), td(KN(sm(r.ext.Vy)), 1), td(KNM(sm(r.ext.My)), 1), td(KNM(sm(r.ext.Mz)), 1), td(KNM(sm(r.ext.T)), 1),
        td(L ? L.small(r.ext.defl.value) : r.ext.defl.value.toFixed(2), 1), td(Number.isFinite(r.ext.defl.ratio) && r.ext.defl.ratio < 1e7 ? 'L/' + Math.round(r.ext.defl.ratio) : ''));
    }), { 'data-fa-table': '' }));
    const fm = result.frame.model, idx = new Map(fm.nodes.map((n, k) => [n.id, k]));
    out.push(head(t('frame.ui.h-reactions')), table([t('frame.ui.col-at'), ...reacHeads], [1, 2, 3, 4, 5, 6], fm.supports.map((s) => {
      const k = idx.get(s.node), Rr = R.reactions.subarray(6 * k, 6 * k + 6);
      return el('tr', {}, td(pointOf(s.node)), ...[0, 1, 2].map((d) => td(KN(Rr[d]), 1)), ...[3, 4, 5].map((d) => td(KNM(Rr[d]), 1)));
    }), { 'data-fa-reactions': '' }));
    out.push(note(t('frame.ui.signs')));
    return out;
  }

  // the Concrete and Seismic blocks (0.8 SU.1056; frame-concrete-panel.js), for apps that set up concrete sections and floors
  const conc = host.concrete ? concretePanel({ el, t, C, host, sel, btn, link, head, field, note, table, td, current, change, rerender, result: () => result, stale, run, version: () => host.version() }) : null;

  // the Wind, Seismic site and ASCE 7 combinations blocks (0.9 SU.1056b; frame-loads-panel.js), beside the Seismic block
  const dp = host.fem?.dyn ? dynamicsPanel({ el, t, C, host, sel, btn, link, head, field, note, table, td, current, change, rerender, result: () => result, stale, run, version: () => host.version() }) : null;      // 0.9 SU.1056
  const lp = host.concrete ? loadsPanel({ el, t, C, host, sel, btn, link, head, field, note, table, td, current, change, rerender, result: () => result, stale, run, version: () => host.version() }) : null;

  const am = host.analytical ? analyticalPanel({ el, t, C, host, sel, btn, link, head, field, note, table, td, current, change, rerender }) : null;      // 0.14 MW.388

  return {
    panel() { return [el('p', { className: 'fa-aid', 'data-fa-aid': '' }, t('frame.ui.aid')), ...(am ? am.blocks() : []), ...resultsBlock(), femBlock(), ...(dp ? dp.blocks() : []), designBlock(), weldBlock(), breakBlock(), ...(conc ? conc.blocks() : []), ...(lp ? lp.blocks() : []), loadsBlock(), casesBlock(), settingsBlock()].filter(Boolean); },
    modelChanged() { am?.modelChanged(); dp?.modelChanged(); conc?.modelChanged(); if (modalRes && modalRes.version !== host.version()) { modalRes = null; modeShown = 0; } if (result && stale()) { host.hide(); host.showUtil?.(null, null); conc?.publish(); host.breakit?.setProblems?.([]); } if (liveOn && liveCtl) liveCtl.change(host.version()); },
    clear() { result = null; modalRes = null; modeShown = 0; design = null; weld = null; brk = null; liveCtl?.stop(); liveOn = false; host.hide(); host.showUtil?.(null, null); conc?.clear(); lp?.clear(); dp?.clear(); am?.clear(); },
    get concrete() { return conc; },
    get design() { return designNow(); },
    get break() { return brkNow(); },
    runBreak, setLive,
    runDesign, makeCombos,
    get result() { return result; },
    get modal() { return modalOk() ? modalRes.out : null; },
    runModal,
    get set() { return setKey; },
    run,
    pointLoads, movePoint, atText, lengthOf,
    setMode(m) { if (MODES.includes(m) || PLATE_MODES.includes(m)) { mode = m; draw(); } },
    setSet(k) { setKey = k; draw(); },
  };
}

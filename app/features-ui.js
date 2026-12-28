/* SPDX-License-Identifier: Apache-2.0 */
/**
 * features-ui.js — feature lines in the page (0.4 V14): drawing them, Properties, plan linework and the selection labels.
 * Everything it changes goes through featureline.js and project.change (one undo step each). civilcraft.js creates one:
 *
 *   createFeatures(ctx)   ctx = { el, project: () => Project, units: () => 'ft'|'m', say, numInput, row, select(sel),
 *                                 command(c), eg: () => surface | null }
 *   → { finish(draftPts, closed) (the Feature line tool ended: make it), props(f) → nodes, sceneItems() (layer
 *       C-GRAD-FEAT, z kept: 3D polylines in DXF/DWG), pick(w, tol) → { kind: 'feature', id } | null, find(id),
 *       grip(sel) → { list, label, get } for the selected line's vertices, overlay(ctx2d, toScreen, colors, sel)
 *       (elevations at the vertices, grades along the segments), remove(id),
 *       gradeLayer(ctx2d, toScreen, colors, sel, font) — 0.5 WL.21: every other line's grades (a downhill arrow under each)
 *       and elevations, on screen only (display.gradeOverlay) }
 *
 * Drawing: the Feature line tool (L, Surface › More) takes a click per vertex; a click on a survey point takes its
 * place and elevation, otherwise the elevation is the existing ground's there (else the previous vertex's, said);
 * clicking the first vertex again closes the line; Enter finishes.
 */

import { styleControls } from './element-styles-ui.js';
import { t } from './i18n.js';
import { FEATURE_DEFAULTS, strokeDefault, USES, stations, segments, setElevation, setGrade, evenGrade, raise, fromSurface, gradeLabel, gradeOverlay, flatten, setArc, arcText, parseArc, pointOnSeg, cadPolyline, moveVertex, insertVertex, removeVertex, nearestOnFeature } from './featureline.js';
import { isConstruction, withConstruction } from './featureline.js';   // 0.13 FX.800
import { fixed, unitOf, parseStation, formatStation } from './units.js';
import { flattenElevations, addElevationPoint } from './featureline-edit.js';
import { createTeamLines } from './team-lines.js';   // 0.8 WL.26
import { slopeToSurface, slopePolygon, planLength } from './feature-grade.js';   // 0.10.1 #1970
import { parseSlope } from './sides.js';
import { sourceOf, build, stationAt } from './feature-source.js';   // 0.17 s-3311: alignments, offset alignments and curve returns as sources
import { createSlopeTie, computeTied } from './feature-slope-tie.js';   // 0.16: a slope kept tied to its source line
import { nodesOf, movePi } from './featureline-pi.js';
import { createFeatureExtras } from './features-edit-ui.js';   // 0.12 SU.2168 (tangent curves by PI) + SU.2115 (trim, extend, break, join)

const SECTION_STYLE = /^Section( quarter| sixteenth)? line$/;   // i18n-ignore: stored style names (s-3194)

const okB = (b) => Number.isFinite(b) && b !== 0 && Math.abs(b) < 100;

export function createFeatures(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const find = (id) => (P().state.features || []).find((f) => f.id === id) || null;
  const U = () => ctx.units();

  /** Replace a feature line by fn(f) → f' as one undo step. */
  /** 0.13 FX.800: are construction elements shown on the plan right now (View attributes, saved with the project)? */
  const consShown = () => P().state.display?.construction !== false;

  function edit(id, label, fn) {
    const f = find(id);
    if (!f) return false;
    const next = fn(f);
    if (!next || next === f) return false;
    if (isTied(f) && next.slopeFrom && (next.closed !== f.closed || JSON.stringify(next.pts) !== JSON.stringify(f.pts))) { askUntie(id, label, fn); return 'asked'; }
    return put(id, label, next);
  }
  const put = (id, label, next) => P().change(label, (s) => { const i = s.features.findIndex((x) => x.id === id); if (i >= 0) s.features[i] = { ...next, id }; }, { keys: P().keysOf('features', id) });   // 0.11 PERF.21: hinted

  // ---- 0.16: a slope to a surface kept tied to its source line (feature-slope-tie.js) ----
  const tie = createSlopeTie({ current: () => P(), onResult: (r) => {
    if (r.deep) ctx.say(t('fl.tie.deep'));
    else if (r.restored.length) ctx.say(t('fl.tie.restored', { name: find(r.restored[0])?.name || '' }));
  } });
  const isTied = (f) => !!f?.slopeFrom && !!find(f.slopeFrom.source);
  /** A hand edit of a tied result: ask first; yes unties it and makes the edit as one step. */
  async function askUntie(id, label, fn) {
    const c = await ctx.ask({ title: t('fl.tie.ask.title'), text: t('fl.tie.ask'), buttons: [['cancel', t('cad.ui.cancel'), 'btn-line'], ['untie', t('fl.tie.ask.go'), 'btn-plot']] });
    const f = find(id), next = c === 'untie' && f ? fn(f) : null;
    if (!next || next === f) { ctx.say(t('fl.tie.kept')); ctx.refresh(); return; }
    const { slopeFrom, ...plain } = next;
    put(id, label, plain);
    ctx.say(t('fl.tie.untied', { name: plain.name }));
  }
  const hOf = (H) => String(Number(H.toFixed(3))) + ':1';
  /** Properties of a tied result: what it follows, Edit slope, Update now, Untie. */
  function tieBlock(f) {
    const id = f.id, s = f.slopeFrom;
    if (!s) return [];
    const src = find(s.source);
    if (!src) return [el('p', { className: 'cv-note', 'data-fl-tie-gone': '' }, t('fl.tie.gone'))];
    const s0 = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-tie-s0', 'data-fl-tie-s0': '', value: hOf(s.slope0) });
    const s1 = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-tie-s1', 'data-fl-tie-s1': '', value: hOf(s.slope1) });
    const editSlope = () => {
      const H0 = parseSlope(s0.value), H1 = String(s1.value).trim() === '' || (s1.value === hOf(s.slope1) && s.slope0 === s.slope1) ? H0 : parseSlope(s1.value);
      if (!(H0 > 0) || !(H1 > 0)) { ctx.say(t('fl.tie.bad')); return; }
      s0.blur(); s1.blur();
      P().change(t('fl.tie.undo.slope'), (st) => { const x = st.features.find((q) => q.id === id); if (x?.slopeFrom) x.slopeFrom = { ...x.slopeFrom, slope0: H0, slope1: H1 }; });
      const why = tie.problem(id);
      ctx.say(why ? t('fl.tie.err.' + why) : t('fl.tie.updated', { name: f.name }));
    };
    for (const x of [s0, s1]) x.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); editSlope(); } });
    const update = () => {
      const cur = find(id), r = cur && computeTied(P(), cur);
      if (!r) return;
      if (r.problem) { ctx.say(t('fl.tie.err.' + r.problem)); return; }
      const next = { ...cur, pts: r.pts, closed: r.closed };
      if (JSON.stringify(next.pts) === JSON.stringify(cur.pts) && next.closed === cur.closed) { ctx.say(t('fl.tie.current', { name: cur.name })); return; }
      put(id, t('fl.tie.undo.update'), next);
      ctx.say(t('fl.tie.updated', { name: cur.name }));
    };
    const untie = () => { const cur = find(id); if (!cur) return; const { slopeFrom, ...plain } = cur; put(id, t('fl.tie.undo.untie'), plain); ctx.say(t('fl.tie.untied', { name: cur.name })); };
    const why = tie.problem(id);
    const btn = (attr, label, fn) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', [attr]: '', onclick: fn }, label);
    const slope = s.slope0 === s.slope1 ? hOf(s.slope0) : t('fl.tie.slopes', { a: hOf(s.slope0), b: hOf(s.slope1) });
    return [el('div', { className: 'cv-report', 'data-fl-tie': '' },
      el('p', {}, el('i', { className: 'bi bi-link-45deg', 'aria-hidden': 'true' }), ' ', t('fl.tie.on', { name: src.name, slope, surface: t('fl.sl.surf.' + s.surface) })),
      why ? el('p', { className: 'cv-note', 'data-fl-tie-problem': '' }, t('fl.tie.err.' + why)) : '',
      el('div', { className: 'cv-props' }, ...ctx.row(t('fl.sl.s0'), s0, 'cv-fl-tie-s0'), ...ctx.row(t('fl.sl.s1'), s1, 'cv-fl-tie-s1')),
      el('div', { className: 'cv-actions' }, btn('data-fl-tie-slope', t('fl.tie.edit'), editSlope), btn('data-fl-tie-update', t('fl.tie.update'), update), btn('data-fl-tie-untie', t('fl.tie.untie'), untie)))];
  }
  /** The tie mark on the plan: two linked rings at the middle of every tied line. */
  function tieMarks(c2d, toScreen, C) {
    for (const f of P().state.features || []) {
      if (!isTied(f) || f.pts.length < 2) continue;
      const i = Math.floor((f.pts.length - 1) / 2), a = f.pts[i], b = f.pts[i + 1], q = toScreen((a.x + b.x) / 2, (a.y + b.y) / 2);
      c2d.save(); c2d.setLineDash([]); c2d.translate(q.x, q.y); c2d.rotate(-Math.PI / 4);
      c2d.fillStyle = C.bg; c2d.beginPath(); c2d.arc(0, 0, 10, 0, 2 * Math.PI); c2d.fill();
      c2d.strokeStyle = C.action; c2d.lineWidth = 1.6;
      for (const x of [-3, 3]) { c2d.beginPath(); c2d.ellipse(x, 0, 4.5, 3, 0, 0, 2 * Math.PI); c2d.stroke(); }
      c2d.restore();
    }
  }

  // 0.10.1 #1970: "Draw a feature line in this pad" (the pad's Properties) makes the next line drawn a design line, with its
  // elevations read from the proposed surface (the pad) instead of the existing ground
  let nextUse = null;
  const drawAs = (use) => { nextUse = USES.includes(use) ? use : null; };
  const fx = createFeatureExtras(ctx, { find: (id) => find(id), edit: (id, label, fn) => edit(id, label, fn) });   // 0.12 SU.2168 + SU.2115
  function finish(pts, closed) {
    const min = closed ? 3 : 2;
    if (pts.length < min) { ctx.say(t(closed ? 'fl.need3' : 'fl.need2')); return null; }
    const asUse = nextUse; nextUse = null;
    const sf = (asUse === 'design' && ctx.graded?.()) || ctx.eg();
    let guessed = 0, prev = null;
    let out = pts.map((p) => {
      let z = Number.isFinite(p.z) ? p.z : sf?.elevationAt(p.x, p.y, 1e-6);
      if (z === null || z === undefined) { z = prev ?? 0; guessed++; }
      prev = z;
      return { ...(okB(p.b) ? { x: p.x, y: p.y, z, b: p.b } : { x: p.x, y: p.y, z }), ...(p.r > 0 ? { r: p.r } : {}) };   // 0.6 WL.24: a bulge; 0.12 SU.2168: r = a tangent curve at this PI
    });
    out.forEach((q, i) => { if (q.b && !closed && i === out.length - 1) delete q.b; });
    // 0.12 SU.2168: the vertices drawn with the curve mode on are PIs: each gets its tangent curve (PC and PT on the tangents' own grades)
    const solved = fx.resolve(out, !!closed);
    if (!solved.pts) { ctx.say(solved.problem); nextUse = asUse; return null; }
    out = solved.pts;
    const p = P(), id = p.nextId('f'), n = (p.state.features || []).length + 1, d = FEATURE_DEFAULTS(U());
    const name = t('fl.name', { n });
    let into = null;   // 0.12 SU.2115: the terrain new lines are drawn into (terrains-ui.js), in the same undo step
    p.change(t('fl.undo.draw'), (s) => {
      const tn = ctx.drawInto?.(s) || null;
      (s.features ||= []).push({ id, name, pts: out, closed: !!closed, use: asUse || (tn ? 'off' : d.use), daylight: false, cut: d.cut, fill: d.fill });
      if (tn) { tn.features.push(id); into = tn.name; }
    });
    ctx.select({ kind: 'feature', id });
    ctx.say(t(into ? 'fl.drawn.plain' : 'fl.drawn', { name, n: out.length }) + (solved.curves ? ' ' + t('fl.drawn.curves', { n: solved.curves }) : '') + (into ? ' ' + t('fl.drawn.into', { name: into }) : '') + (guessed ? ' ' + t('fl.drawn.guessed', { n: guessed }) : ''));
    return id;
  }


  // ---- 0.8 WL.26: feature lines shared between the drawings of a team (team-lines.js; the site's /api/v1/team/lines) ----
  // Needs a drawing opened from the cloud files (?cloud=<uuid>) and the shell's request to the site (Studio: cadcraftDesktop.cloud.request; a test sets
  // globalThis.ccTeamRequest). Nothing is fetched until a button is pressed.
  const cloudId = () => { try { return new URLSearchParams(globalThis.location?.search || '').get('cloud') || ''; } catch { return ''; } };
  const teamReq = () => globalThis.ccTeamRequest || globalThis.cadcraftDesktop?.cloud?.request || null;
  let tl = null;
  const teamLines = () => {
    const id = cloudId();
    if (!tl || tl.drawing !== id.toLowerCase()) tl = createTeamLines({ request: (a) => teamReq()(a), drawing: id, units: () => U() });
    return tl;
  };
  const teamWords = (r) => {
    const k = 'fl.team.err.' + r.code;
    const w = t(k, { why: r.message || '' });
    return w === k ? t('fl.team.err.other', { why: r.message || r.code || '' }) : w;
  };
  const sharedOf = (f) => (f && f.shared && typeof f.shared.uuid === 'string' ? f.shared : null);

  const teamListShow = (list, btn, say) => async () => {
    list.replaceChildren(el('p', { className: 'cv-note' }, t('fl.team.loading')));
    const r = await teamLines().list();
    if (!r.ok) { list.replaceChildren(el('p', { className: 'cv-note' }, teamWords(r))); return; }
    if (!r.lines.length) { list.replaceChildren(el('p', { className: 'cv-note' }, t('fl.team.none'))); return; }
    const here = new Set((P().state.features || []).map((x) => x.shared?.uuid).filter(Boolean));
    list.replaceChildren(...r.lines.map((l) => el('div', { className: 'cv-row', 'data-fl-team-row': l.uuid },
      el('span', { className: 'cv-grow' }, l.name + ' · ' + t('fl.team.rev', { rev: l.revision, n: l.points }) + (l.behind ? ' · ' + t('fl.team.behind') : '')),
      here.has(l.uuid) ? el('span', { className: 'cv-unit' }, t('fl.team.here')) : btn('data-fl-place', t('fl.team.place'), async () => {
        const q = await teamLines().place(l.uuid);
        if (!q.ok) { say(teamWords(q)); return; }
        const p = P(), nid = p.nextId('f'), d = FEATURE_DEFAULTS(U());
        p.change(t('fl.undo.place'), (s) => { (s.features ||= []).push({ id: nid, name: q.feature.name || l.name, pts: q.feature.pts, closed: q.feature.closed, use: d.use, daylight: false, cut: d.cut, fill: d.fill, shared: q.shared }); });
        ctx.select({ kind: 'feature', id: nid });
        say(t('fl.team.placed', { name: q.feature.name || l.name }));
      }))));
  };
  /** The "Team" section of a feature line's Properties: share, send, get the team's version, stop, and the team's lines to place. */
  function teamBlock(f) {
    const id = f.id, out = [el('h3', { className: 'cv-h3' }, t('fl.team.head'))];
    const live = !!teamReq() && !!cloudId();
    if (!live) { out.push(el('p', { className: 'cv-note', 'data-fl-team-off': '' }, t('fl.team.off'))); return out; }
    const sh = sharedOf(f);
    const status = el('p', { className: 'cv-note', 'data-fl-team-status': '' }, sh ? t('fl.team.is', { rev: sh.revision }) : t('fl.team.not'));
    const list = el('div', { className: 'cv-team-list', 'data-fl-team-list': '' });
    const say = (m) => ctx.say(m);
    const run = async (fn) => { try { await fn(); } catch (e) { say(t('fl.team.err.offline')); } };
    const setShared = (label, shared, extra = {}) => edit(id, label, (x) => ({ ...x, ...extra, shared }));
    const btn = (attr, label, fn) => el('button', { type: 'button', className: 'btn-line btn-sm-cc' + (attr === 'data-fl-stop' ? ' btn-danger' : ''), [attr]: '', onclick: () => run(fn) }, label);
    const buttons = [];
    if (!sh) {
      buttons.push(btn('data-fl-share', t('fl.team.share'), async () => {
        const r = await teamLines().share(find(id));
        if (!r.ok) { say(teamWords(r)); return; }
        setShared(t('fl.undo.share'), r.shared);
        say(t('fl.team.shared', { name: f.name }) + (r.chords ? ' ' + t('fl.team.chords') : ''));
      }));
    } else {
      buttons.push(btn('data-fl-push', t('fl.team.push'), async () => {
        const r = await teamLines().push(find(id));
        if (!r.ok) { say(teamWords(r)); return; }
        setShared(t('fl.undo.push'), r.shared);
        say(t('fl.team.pushed', { rev: r.shared.revision, n: r.notified || 0 }) + (r.chords ? ' ' + t('fl.team.chords') : ''));
      }));
      buttons.push(btn('data-fl-pull', t('fl.team.pull'), async () => {
        const r = await teamLines().pull(find(id));
        if (!r.ok) { say(teamWords(r)); return; }
        setShared(t('fl.undo.pull'), r.shared, { name: r.feature.name || f.name, pts: r.feature.pts, closed: r.feature.closed });
        say(t('fl.team.pulled', { rev: r.shared.revision }));
      }));
      buttons.push(btn('data-fl-stop', t('fl.team.stop'), async () => {
        const r = await teamLines().stop(find(id));
        if (!r.ok) { say(teamWords(r)); return; }
        edit(id, t('fl.undo.unshare'), (x) => { const { shared, ...rest } = x; return rest; });
        say(t('fl.team.stopped', { name: f.name }));
      }));
    }
    const show = teamListShow(list, btn, say);
    buttons.push(btn('data-fl-team-show', t('fl.team.show'), show));
    out.push(status, el('div', { className: 'cv-actions' }, ...buttons), list);
    return out;
  }

  /** The project-level entry (0.8 WL.26): the team's lines without a feature line selected, shown under the project's Properties. */
  function teamProject() {
    const out = [el('h3', { className: 'cv-h3' }, t('fl.team.head'))];
    if (!(!!teamReq() && !!cloudId())) { out.push(el('p', { className: 'cv-note', 'data-fl-team-off': '' }, t('fl.team.off'))); return out; }
    const say = (m) => ctx.say(m);
    const btn = (attr, label, fn) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', [attr]: '', onclick: async () => { try { await fn(); } catch (e) { say(t('fl.team.err.offline')); } } }, label);
    const list = el('div', { className: 'cv-team-list', 'data-fl-team-list': '' });
    out.push(el('div', { className: 'cv-actions' }, btn('data-fl-team-show', t('fl.team.show'), teamListShow(list, btn, say))), list);
    return out;
  }

  // ---- 0.10.1 #1970: two grading tools that make a new feature line from this one (feature-grade.js) ----
  const box = (id, value) => el('input', { type: 'text', className: 'cv-input', id, value: String(value), inputMode: 'decimal' });
  const choose = (id, opts) => el('select', { className: 'cv-select', id }, ...opts.map(([v, label]) => el('option', { value: v }, label)));
  const numOf = (inp) => { const x = Number(String(inp.value).replace('%', '').trim()); return String(inp.value).trim() !== '' && Number.isFinite(x) ? x : null; };
  /** FX.802: one or several new lines made by one run of a tool: ONE undo step; the first new line ends up selected. */
  const addLines = (label, objs, done, into = null) => {   // into: an intersection grading's id (s-3311): the new lines join it in the same undo step
    if (!objs.length) return [];
    const p = P(), d = FEATURE_DEFAULTS(U()), nids = objs.map(() => p.nextId('f'));
    p.change(label, (st) => {
      objs.forEach((obj, i) => (st.features ||= []).push({ daylight: false, cut: d.cut, fill: d.fill, ...obj, id: nids[i], name: String(obj.name).slice(0, 120) }));
      const g = into && (st.featureGroups || []).find((x) => x.id === into);
      if (g) g.members.push(...nids.map((id) => ({ kind: 'line', id })));
    });
    ctx.select({ kind: 'feature', id: nids[0] });
    ctx.say(done);
    return nids;
  };
  const addLine = (label, obj, done) => addLines(label, [obj], done);
  const manyWords = (n, what) => t('flt.done.' + what, { n });
  /** Slope to a surface: a daylight line from this line at a slope (start and stop slope, start and stop distance). */
  function slopeBlock(f, ids = [f.id], done = null) {   // FX.802: ids = the lines picked (several: each one over its whole length)
    const u = unitOf(U()), id = f.id, L = planLength(f), many = ids.length > 1;
    const side = choose('cv-fl-sl-side', [['1', t('fl.side.right')], ['-1', t('fl.side.left')]]);
    const surf = choose('cv-fl-sl-surf', [['eg', t('fl.sl.surf.eg')], ['fg', t('fl.sl.surf.fg')]]);
    const from = box('cv-fl-sl-from', 0), to = box('cv-fl-sl-to', Number(L.toFixed(3))), s0 = box('cv-fl-sl-s0', '3:1'), s1 = box('cv-fl-sl-s1', '3:1');
    const make = choose('cv-fl-sl-make', [['line', t('fl.sl.make.line')], ['area', t('fl.sl.make.area')]]);
    const unit = (inp) => el('div', { className: 'cv-row' }, inp, el('span', { className: 'cv-unit' }, u.short));
    const keep = el('input', { type: 'checkbox', id: 'cv-fl-sl-keep', 'data-fl-sl-keep': '', checked: true });
    const go = () => {
      const a = many ? 0 : numOf(from), b = many ? 0 : numOf(to), H0 = parseSlope(s0.value), H1 = String(s1.value).trim() === '' ? H0 : parseSlope(s1.value);
      if (a === null || b === null || !(H0 > 0) || !(H1 > 0)) { ctx.say(t('fl.sl.bad')); return; }
      const sf = surf.value === 'fg' ? ctx.graded?.() : ctx.eg();
      if (!sf) { ctx.say(t(surf.value === 'fg' ? 'fl.sl.nofg' : 'fl.sl.noeg')); return; }
      if (keep.checked && make.value === 'area' && surf.value === 'fg') { ctx.say(t('fl.tie.err.follow')); return; }
      const objs = [];
      let missedAll = 0, said = '';
      for (const lid of ids) {
        const cur = find(lid); if (!cur) continue;
        const r = slopeToSurface(cur, sf, { side: Number(side.value), from: many ? 0 : a, to: many ? planLength(cur) : b, slope0: H0, slope1: H1 });
        if (r.problem) { if (!many) { ctx.say(t('fl.sl.err.' + r.problem)); return; } continue; }
        missedAll += r.missed || 0;
        const whole = many || b >= planLength(cur) - 1e-3;   // the box shows the length to 3 decimals: that is "to the end"
        const tied = keep.checked ? { slopeFrom: { source: cur.id, side: Number(side.value) < 0 ? -1 : 1, from: many ? 0 : Math.max(0, a), to: whole ? 'end' : b, slope0: H0, slope1: H1, surface: surf.value, make: make.value } } : {};
        if (make.value === 'area') {
          const poly = slopePolygon(r);
          if (!poly) { if (!many) { ctx.say(t('fl.sl.err.cross')); return; } continue; }
          const name = t('fl.sl.name.area', { name: cur.name });
          objs.push({ name, pts: poly, closed: true, use: 'design', ...tied }); said = t('fl.sl.done.area', { name });
        } else {
          const name = t('fl.sl.name.line', { name: cur.name });
          objs.push({ name, pts: r.pts, closed: false, use: 'off', ...tied }); said = t('fl.sl.done.line', { name, n: r.pts.length });
        }
      }
      if (!objs.length) { ctx.say(t('flt.none.made')); return; }
      const missed = missedAll ? ' ' + t('fl.sl.missed', { n: missedAll }) : '';
      addLines(t('fl.undo.slope'), objs, (many ? manyWords(objs.length, 'slope') : said) + missed);
      done?.();
    };
    return [el('h3', { className: 'cv-h3' }, t('fl.sl.head')),
      el('div', { className: 'cv-props', 'data-fl-slope': '' }, ...ctx.row(t('fl.side'), side, 'cv-fl-sl-side'), ...ctx.row(t('fl.sl.surf'), surf, 'cv-fl-sl-surf'),
        ...(many ? [] : [...ctx.row(t('fl.range.from'), unit(from), 'cv-fl-sl-from'), ...ctx.row(t('fl.range.to'), unit(to), 'cv-fl-sl-to')]),
        ...ctx.row(t('fl.sl.s0'), s0, 'cv-fl-sl-s0'), ...ctx.row(t('fl.sl.s1'), s1, 'cv-fl-sl-s1'), ...ctx.row(t('fl.sl.make'), make, 'cv-fl-sl-make')),
      el('label', { className: 'cv-check', for: 'cv-fl-sl-keep' }, keep, ' ', t('fl.tie.keep')),
      el('p', { className: 'cv-note' }, t('fl.tie.keep.note')),
      el('p', { className: 'cv-note' }, t('fl.sl.note')),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-slope-go': '', onclick: go }, t('fl.sl.go')))];
  }
  // ---- 0.17 s-3311: the sources of the longitudinal and stepped-offset tools (feature lines, alignments, offset alignments, curve returns)
  const srcOf = (id) => sourceOf(P(), id);
  const why = (r) => (r.problem === 'offset' ? r.why : ['gone', 'noz', 'line', 'nofg', 'noeg', 'off'].includes(r.problem) ? t('fl.src.err.' + r.problem) : t('fl.lo.err.' + r.problem));
  /** The Interval switch: off = vertices only where the source's shape or profile changes; on and empty = the source's own interval. */
  function intervalRow(srcs) {
    const u = unitOf(U()), on = el('input', { type: 'checkbox', id: 'cv-fl-iv-on', 'data-fl-iv-on': '', checked: srcs.some((x) => x.kind !== 'feature') });
    const val = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-iv', 'data-fl-iv': '', inputMode: 'decimal', 'aria-label': t('fl.iv.value'), placeholder: srcs.length === 1 ? String(srcs[0].stroke) : t('fl.iv.own') });
    const sync = () => { val.disabled = !on.checked; };
    on.addEventListener('change', sync); sync();
    return {
      nodes: [el('label', { className: 'k', for: 'cv-fl-iv-on' }, t('fl.iv')), el('div', { className: 'cv-row' }, el('label', { className: 'cv-check', for: 'cv-fl-iv-on' }, on, ' ', t('fl.iv.on')), val, el('span', { className: 'cv-unit' }, u.short))],
      read: () => { if (!on.checked) return {}; const v = Number(String(val.value).replace(',', '.').trim()); if (!val.value.trim()) return { ivOn: true }; return v > 0 ? { ivOn: true, iv: v } : null; },
    };
  }
  /** Longitudinal feature: an offset whose distance and elevations change along the line. */
  function longBlock(first, ids = [first.id], done = null, into = null) {   // FX.802: several lines: each one over its whole length
    const u = unitOf(U()), d0 = FEATURE_DEFAULTS(U()), many = ids.length > 1, one = srcOf(ids[0]);
    if (!one || one.problem) return [el('p', { className: 'cv-note', 'data-fl-src-problem': '' }, t('fl.src.err.' + (one ? one.problem === 'noz' ? 'noz' : 'line' : 'gone')))];
    const side = choose('cv-fl-lo-side', [['1', t('fl.side.right')], ['-1', t('fl.side.left')]]);
    const line = one.kind === 'feature', show1 = (d) => (line ? Number(d.toFixed(3)) : formatStation(one.sta0 + d, U()));
    const from = box('cv-fl-lo-from', show1(0)), to = box('cv-fl-lo-to', show1(one.length)), o0 = box('cv-fl-lo-o0', d0.offset), o1 = box('cv-fl-lo-o1', d0.offset);
    const stationBox = (inp) => { const v = line ? numOf(inp) : parseStation(inp.value, U()); return v === null || v === undefined || !Number.isFinite(v) ? null : v; };
    const pick = (inp, name, label) => el('button', { type: 'button', className: 'btn-line btn-sm-cc cv-pick', ['data-fl-lo-pick-' + name]: '', title: t('cv.pick.title', { what: label }), 'aria-label': t('cv.pick.title', { what: label }),
      onclick: () => ctx.armPick(label, (pt) => { const s = srcOf(ids[0]); if (!s?.f) return; inp.value = String(show1(stationAt(s, pt.x, pt.y))); inp.focus(); ctx.say(t('fl.src.picked', { what: label, sta: inp.value })); }) }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }));
    const iv = intervalRow(ids.map(srcOf).filter(Boolean));
    const mode = choose('cv-fl-lo-mode', [['slope', t('fl.lo.mode.slope')], ['elev', t('fl.lo.mode.elev')], ['grade', t('fl.lo.mode.grade')], ['toelev', t('fl.lo.mode.toelev')]]);
    const a = box('cv-fl-lo-a', '-2'), b = box('cv-fl-lo-b', '-2'), c = box('cv-fl-lo-c', '');
    const la = el('label', { className: 'k', for: 'cv-fl-lo-a' }), lb = el('label', { className: 'k', for: 'cv-fl-lo-b' }), lc = el('label', { className: 'k', for: 'cv-fl-lo-c' });
    const rowO0 = [el('label', { className: 'k', for: 'cv-fl-lo-o0' }, t('fl.lo.o0')), el('div', { className: 'cv-row' }, o0, el('span', { className: 'cv-unit' }, u.short))];
    const rowO1 = [el('label', { className: 'k', for: 'cv-fl-lo-o1' }, t('fl.lo.o1')), el('div', { className: 'cv-row' }, o1, el('span', { className: 'cv-unit' }, u.short))];
    const show = () => {
      const m = mode.value;
      la.textContent = t('fl.lo.a.' + m); lb.textContent = t('fl.lo.b.' + m); lc.textContent = t('fl.lo.c.toelev');
      for (const n of [...rowO0, ...rowO1]) n.hidden = m === 'toelev';   // the offset is worked out from the slope
      lc.hidden = c.hidden = m !== 'toelev';
    };
    mode.addEventListener('change', () => {
      const z = srcOf(ids[0])?.f?.pts[0]?.z ?? 0;
      if (mode.value === 'slope' || mode.value === 'toelev') { a.value = mode.value === 'toelev' ? '25' : '-2'; b.value = a.value; c.value = mode.value === 'toelev' ? String(Number((z - 1).toFixed(3))) : ''; }
      else if (mode.value === 'elev') { a.value = String(Number(z.toFixed(3))); b.value = a.value; }
      else { a.value = String(Number(z.toFixed(3))); b.value = '1'; }
      show();
    });
    show();
    const go = () => {
      const m = mode.value, A = numOf(a), B = numOf(b), C = numOf(c), F0 = many ? 0 : stationBox(from), F1 = many ? 0 : stationBox(to), O0 = numOf(o0), O1 = numOf(o1), I = iv.read();
      if (I === null) { ctx.say(t('fl.iv.bad')); return; }
      if (F0 === null || F1 === null || A === null || B === null || (m === 'toelev' ? C === null : O0 === null || O1 === null)) { ctx.say(t('fl.lo.err.numbers')); return; }
      const objs = [];
      let said = '';
      for (const lid of ids) {
        const cur = srcOf(lid); if (!cur) continue;
        const meta = { tool: 'long', id: lid, name: cur.name, side: Number(side.value), off0: O0 ?? 0, off1: O1 ?? 0, mode: m, ...I };
        if (!many) {   // the whole source is left unsaid, so that an update follows its new limits
          if (Math.abs(F0 - cur.sta0) > 1e-3) meta.a = F0;
          if (Math.abs(F1 - (cur.sta0 + cur.length)) > 1e-3 && F1 < cur.sta0 + cur.length + 1e-3) meta.b = F1;
        }
        if (m === 'slope') { meta.s0 = A / 100; meta.s1 = B / 100; }
        else if (m === 'elev') { meta.z0 = A; meta.z1 = B; }
        else if (m === 'grade') { meta.z0 = A; meta.grade = B / 100; }
        else { meta.s0 = A / 100; meta.s1 = B / 100; meta.target = C; }
        const r = build(P(), meta);
        if (r.problem) { if (!many) { ctx.say(why(r)); return; } continue; }
        const name = t('fl.lo.name', { name: cur.name });
        objs.push({ name, pts: r.pts, closed: false, use: cur.kind === 'feature' && cur.f.use === 'design' ? 'design' : 'off', src: meta }); said = t('fl.lo.done', { name, n: r.pts.length });
      }
      if (!objs.length) { ctx.say(t('flt.none.made')); return; }
      addLines(t('fl.undo.long'), objs, many ? manyWords(objs.length, 'long') : said, into);
      done?.();
    };
    const station = (inp, name, label) => el('div', { className: 'cv-row' }, inp, line ? el('span', { className: 'cv-unit' }, u.short) : null, pick(inp, name, label));
    return [el('h3', { className: 'cv-h3' }, t('fl.lo.head')),
      el('div', { className: 'cv-props', 'data-fl-long': '' }, ...ctx.row(t('fl.side'), side, 'cv-fl-lo-side'),
        ...(many ? [] : [...ctx.row(t('fl.lo.start'), station(from, 'from', t('fl.lo.start')), 'cv-fl-lo-from'),
          ...ctx.row(t('fl.lo.end'), station(to, 'to', t('fl.lo.end')), 'cv-fl-lo-to')]),
        ...rowO0, ...rowO1, ...ctx.row(t('fl.lo.mode'), mode, 'cv-fl-lo-mode'), la, a, lb, b, lc, c, ...iv.nodes),
      el('p', { className: 'cv-note' }, t('fl.lo.note')),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-long-go': '', onclick: go }, t('fl.lo.go')))];
  }

  /** Stepped offset: a copy of the line at a distance, its elevations stepped (a rise) or at a slope. FX.802: ids = the lines picked (one undo step). */
  function offsetBlock(first, ids = [first.id], done = null) {
    const u = unitOf(U()), d0 = FEATURE_DEFAULTS(U());
    const dist = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-odist', value: String(d0.offset), inputMode: 'decimal' });
    const how = el('select', { className: 'cv-select', id: 'cv-fl-ohow' }, el('option', { value: 'dz' }, t('fl.offset.by.dz')), el('option', { value: 'slope' }, t('fl.offset.by.slope')));
    const amt = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-oamt', value: '0', inputMode: 'decimal' });
    const iv = intervalRow(ids.map(srcOf).filter(Boolean));
    return [el('h3', { className: 'cv-h3' }, t('fl.props.offset')),
      el('div', { className: 'cv-props', 'data-fl-offset': '' }, ...ctx.row(t('fl.offset.dist'), el('div', { className: 'cv-row' }, dist, el('span', { className: 'cv-unit' }, u.short)), 'cv-fl-odist'),
        ...ctx.row(t('fl.offset.how'), how, 'cv-fl-ohow'), ...ctx.row(t('fl.offset.amount'), amt, 'cv-fl-oamt'), ...iv.nodes),
      el('p', { className: 'cv-note' }, t('fl.offset.note')),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-offset-go': '', onclick: () => {
        const D = Number(dist.value), A = Number(String(amt.value).replace('%', '')), I = iv.read();
        if (!Number.isFinite(D) || !Number.isFinite(A)) { ctx.say(t('fl.offset.numbers')); return; }
        if (I === null) { ctx.say(t('fl.iv.bad')); return; }
        const objs = [];
        let problem = '';
        for (const lid of ids) {
          const cur = srcOf(lid); if (!cur) continue;
          const meta = { tool: 'offset', id: lid, name: cur.name, dist: D, ...(how.value === 'dz' ? { dz: A } : { slope: A / 100 }), ...I };
          const r = build(P(), meta);
          if (r.problem) { problem = why(r); continue; }
          const { slopeFrom, ruled, link, shared, ...base } = cur.kind === 'feature' ? cur.f : { use: 'off' };
          objs.push({ ...base, id: null, pts: r.pts, closed: r.closed, src: meta, name: t('fl.offset.name', { name: cur.name, d: (D > 0 ? '+' : '') + D }) });
        }
        if (!objs.length) { ctx.say(problem || t('flt.none.made')); return; }
        addLines(t('fl.undo.offset'), objs, ids.length > 1 ? manyWords(objs.length, 'offset') : t('fl.offset.done', { name: objs[0].name.slice(0, 120) }));
        done?.();
      } }, t('fl.offset.go')))];
  }

  // the two vertices picked in the vertex table (Flatten then works between them); dropped when the line's vertex count changes
  let vsel = { id: null, n: 0, set: [] };
  const picked = (f) => (vsel.id === f.id && vsel.n === f.pts.length ? vsel.set : (vsel = { id: f.id, n: f.pts.length, set: [] }).set);
  const stretchText = (f) => {
    const set = picked(f), st = stations(f);
    if (!set.length) return t('fl.flat.all');
    if (set.length === 1) return t('fl.flat.one', { sta: formatStation(st[set[0]], U()) });
    return t('fl.flat.between', { a: formatStation(st[Math.min(...set)], U()), b: formatStation(st[Math.max(...set)], U()) });
  };
  /** The # cell of a vertex row: a button that picks the vertex for Flatten, and the elevation-point mark. */
  function vertexCell(f, i, label) {
    const b = el('button', { type: 'button', className: 'cv-vsel', 'data-fl-vsel': String(i), 'aria-pressed': String(picked(f).includes(i)), title: t('fl.flat.pickrow'), 'aria-label': t('fl.flat.pickrow.of', { n: label }), onclick: () => {
      const set = picked(f), at = set.indexOf(i);
      if (at >= 0) set.splice(at, 1); else { set.push(i); if (set.length > 2) set.shift(); }
      for (const x of document.querySelectorAll('[data-fl-vsel]')) x.setAttribute('aria-pressed', String(set.includes(Number(x.getAttribute('data-fl-vsel')))));
      for (const x of document.querySelectorAll('[data-fl-flat-stretch]')) x.textContent = stretchText(f);
    } }, String(label));
    return el('td', {}, b, f.pts[i].ep ? el('span', { className: 'cv-ep-tag', 'data-fl-ep': String(i), title: t('fl.ep.mark') }, t('fl.ep.tag')) : null);
  }
  /** Flatten: every vertex (or the stretch between the two picked in the table) at one height. */
  function flattenBlock(f) {
    const u = unitOf(U()), id = f.id;
    const to = el('select', { className: 'cv-select', id: 'cv-fl-flat-to', 'data-fl-flat-to': '' }, ...['value', 'first', 'lowest', 'highest'].map((k) => el('option', { value: k }, t('fl.flat.to.' + k))));
    const z = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-flat-z', 'data-fl-flat-z': '', inputMode: 'decimal', value: fixed(f.pts[0].z, 2) });
    const zRow = el('div', { className: 'cv-row' }, z, el('span', { className: 'cv-unit' }, u.short));
    const zLab = el('label', { className: 'k', for: 'cv-fl-flat-z' }, t('fl.flat.height'));
    to.addEventListener('change', () => { zLab.hidden = zRow.hidden = to.value !== 'value'; });
    const go = () => {
      const cur = find(id);
      if (!cur) return;
      const set = picked(cur);
      if (set.length === 1) { ctx.say(t('fl.flat.second')); return; }
      let target = to.value;
      if (target === 'value') { target = Number(z.value.trim()); if (z.value.trim() === '' || !Number.isFinite(target)) { ctx.say(t('fl.flat.badz')); z.setAttribute('aria-invalid', 'true'); return; } }
      z.removeAttribute('aria-invalid');
      const range = set.length === 2 ? { from: Math.min(...set), upTo: Math.max(...set) } : {};
      z.blur();
      if (edit(id, t('fl.undo.flatten'), (x) => flattenElevations(x, { to: target, ...range }))) ctx.say(t('fl.flat.done'));
      else ctx.say(t('fl.flat.same'));
    };
    z.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return [el('h3', { className: 'cv-h3' }, t('fl.flat.head')),
      el('div', { className: 'cv-props', 'data-fl-flat': '' }, ...ctx.row(t('fl.flat.to'), to, 'cv-fl-flat-to'), zLab, zRow),
      el('p', { className: 'cv-note', 'data-fl-flat-stretch': '' }, stretchText(f)),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-flat-go': '', onclick: go }, t('fl.flat.go')))];
  }
  /** An elevation point at a typed station (distance along the line) or at a click on the line. */
  function elevPointBlock(f) {
    const id = f.id, L = stations(f).pop();
    const sta = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-ep-sta', 'data-fl-ep-sta': '', inputMode: 'decimal', placeholder: formatStation(L / 2, U()) });
    const add = (s) => {
      const cur = find(id);
      if (!cur) return;
      const r = addElevationPoint(cur, s);
      if (!r.f) { ctx.say(t('fl.ep.err.' + r.problem, { len: formatStation(stations(cur).pop(), U()) })); return; }
      sta.blur();   // Properties waits while a box has the focus: let it show the new row
      if (edit(id, t('fl.undo.ep'), () => r.f)) ctx.say(t('fl.ep.done', { sta: formatStation(s, U()), z: fixed(r.f.pts[r.v].z, 3) }));
    };
    const go = () => {
      const s = parseStation(sta.value, U());
      if (s === null || !Number.isFinite(s)) { ctx.say(t('fl.ep.err.station')); sta.setAttribute('aria-invalid', 'true'); return; }
      sta.removeAttribute('aria-invalid');
      add(s);
    };
    sta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    return [el('h3', { className: 'cv-h3' }, t('fl.ep.head')),
      el('div', { className: 'cv-props', 'data-fl-ep-box': '' }, ...ctx.row(t('fl.ep.station'), sta, 'cv-fl-ep-sta')),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-ep-go': '', onclick: go }, t('fl.ep.go')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-ep-pick': '', onclick: () => ctx.armPick(t('fl.ep.pickprompt'), (pt) => {
          const cur = find(id), h = cur && nearestOnFeature(cur, pt.x, pt.y);
          if (h) add(stations(cur)[h.i] + h.u * segments(cur)[h.i].len);
        }) }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }), ' ', t('fl.ep.pick'))),
      el('p', { className: 'cv-note' }, t('fl.ep.note'))];
  }

  function props(f) {
    const out = [], u = unitOf(U()), id = f.id;
    const nm = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-name', value: f.name, maxLength: 120 });
    nm.addEventListener('change', () => edit(id, t('fl.undo.rename'), (x) => ({ ...x, name: nm.value.trim().slice(0, 120) || x.name })));
    const use = el('select', { className: 'cv-select', id: 'cv-fl-use', 'data-fl-use': '' }, ...USES.map((k) => el('option', { value: k }, t('fl.use.' + k))));
    use.value = f.use;
    use.disabled = isConstruction(f);   // 0.13 FX.800: a construction element grades nothing; its earlier use comes back when it is switched off
    use.addEventListener('change', () => edit(id, t('fl.undo.use'), (x) => ({ ...x, use: use.value })));
    const cons = el('input', { type: 'checkbox', id: 'cv-fl-cons', 'data-fl-cons': '', checked: isConstruction(f) });
    cons.addEventListener('change', () => { edit(id, t(cons.checked ? 'fl.undo.cons.on' : 'fl.undo.cons.off'), (x) => withConstruction(x, cons.checked)); ctx.say(t(cons.checked ? 'fl.cons.said.on' : 'fl.cons.said.off', { name: f.name })); });
    const closed = el('input', { type: 'checkbox', id: 'cv-fl-closed', checked: f.closed, disabled: f.pts.length < 3 });
    closed.addEventListener('change', () => edit(id, t(closed.checked ? 'fl.undo.close' : 'fl.undo.open'), (x) => ({ ...x, closed: closed.checked })));
    const st = stations(f), sg = segments(f);
    out.push(el('div', { className: 'cv-props' }, ...ctx.row(t('fl.props.name'), nm, 'cv-fl-name'), ...ctx.row(t('fl.props.use'), use, 'cv-fl-use'),
      ...ctx.row(t('fl.props.length'), fixed(st[st.length - 1], 2) + ' ' + u.short),
      ...ctx.row(t('fl.props.length3d'), fixed(sg.reduce((a, s) => a + s.len3d, 0), 2) + ' ' + u.short)));
    out.push(...tieBlock(f));
    out.push(el('label', { className: 'cv-check', for: 'cv-fl-closed' }, closed, ' ', t('fl.props.closed')));
    out.push(el('label', { className: 'cv-check', for: 'cv-fl-cons', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('fl.cons.tip') }, cons, ' ', t('fl.cons.label')));   // 0.13 FX.800
    if (isConstruction(f)) out.push(el('p', { className: 'cv-note', 'data-fl-cons-note': '' }, t('fl.cons.note')));
    out.push(styleControls(el, P().state, f, [{ key: 'es', label: t('es.field'), types: [SECTION_STYLE.test(f.es || '') ? 'Ownership sections' : 'Linear feature'] }],   // s-3037: element style
      (label, fn) => edit(id, label, (x) => { const c = { ...x }; fn(c); return c; }), 'fl-es'));
    // 0.12 CV.5: the stroking interval (hidden vertices along straight segments, for triangulation only); blank = the default, 0 = off
    const strokeIn = ctx.numInput(f.stroke === undefined ? '' : fixed(f.stroke, 6).replace(/\.?0+$/, ''), (v) => {
      if (String(v).trim() === '') { edit(id, t('fl.undo.stroke'), (x) => { const { stroke, ...r } = x; return r; }); return true; }
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n >= 1e6) return false;
      edit(id, t('fl.undo.stroke'), (x) => ({ ...x, stroke: n }));
      return true;
    }, { id: 'cv-fl-stroke', label: t('fl.props.stroke') });
    strokeIn.setAttribute('data-fl-stroke', ''); strokeIn.placeholder = fixed(strokeDefault(U()), 6).replace(/\.?0+$/, '');
    // 0.12 CV.6: a free-text tag ("Pond 1"), for filters (terrain-filters.js)
    const tagIn = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-tag', 'data-fl-tag': '', maxLength: 120, value: f.tag || '', 'aria-label': t('fl.props.tag') });
    tagIn.addEventListener('change', () => edit(id, t('fl.undo.tag'), (x) => { const { tag, ...r } = x; const v = tagIn.value.trim().slice(0, 120); return v ? { ...r, tag: v } : r; }));
    out.push(el('div', { className: 'cv-props' }, ...ctx.row(t('fl.props.tag'), tagIn, 'cv-fl-tag'),
      ...ctx.row(t('fl.props.stroke'), el('div', { className: 'cv-row' }, strokeIn, el('span', { className: 'cv-unit' }, u.short)), 'cv-fl-stroke')));
    out.push(el('p', { className: 'cv-note', 'data-fl-stroke-note': '' }, t('fl.props.stroke.note', { d: fixed(strokeDefault(U()), 6).replace(/\.?0+$/, ''), u: u.short })));
    if (!isConstruction(f)) out.push(el('p', { className: 'cv-note', 'data-fl-use-note': '' }, t(f.use === 'design' && !f.closed ? 'fl.use.note.design.breakline' : 'fl.use.note.' + f.use)));   // 0.10.1 #1970: an open design line is a breakline of the proposed surface
    if (f.use === 'design' && !f.closed) {
      const it = (P().graded().items || []).find((x) => x.kind === 'breakline' && x.id === id);
      if (it?.problems?.length) out.push(el('div', { className: 'cv-report is-error', 'data-fl-bl-problem': '' }, el('ul', {}, ...it.problems.map((x) => el('li', {}, x)))));
      else if (it?.off) out.push(el('p', { className: 'cv-note', 'data-fl-bl-off': '' }, t('fl.bl.part', { n: it.off })));
    }
    if (f.use === 'design' && f.closed) {
      const day = el('input', { type: 'checkbox', id: 'cv-fl-day', checked: f.daylight });
      day.addEventListener('change', () => edit(id, t('fl.undo.daylight'), (x) => ({ ...x, daylight: day.checked })));
      out.push(el('label', { className: 'cv-check', for: 'cv-fl-day' }, day, ' ', t('fl.props.daylight')));
      if (f.daylight) {
        const slope = (k) => ctx.numInput(fixed(f[k], 2), (v) => { const x = Number(v); if (!(x > 0) || v === '') return false; edit(id, t('fl.undo.' + k), (q) => ({ ...q, [k]: x })); return true; }, { id: 'cv-fl-' + k, min: 0 });
        out.push(el('div', { className: 'cv-props' }, ...ctx.row(t('fl.props.cut'), el('div', { className: 'cv-row' }, slope('cut'), el('span', { className: 'cv-unit' }, ': 1')), 'cv-fl-cut'),
          ...ctx.row(t('fl.props.fill'), el('div', { className: 'cv-row' }, slope('fill'), el('span', { className: 'cv-unit' }, ': 1')), 'cv-fl-fill')));
      }
    }
    // vertices: station, elevation (editable), grade to the next (editable)
    out.push(el('h3', { className: 'cv-h3' }, t('fl.props.vertices')));
    const tbody = el('tbody');
    // 0.12 pass 163: the table lists the line's PIs. A tangent curve is its PI row (the radius box, the crosshair that moves the PI)
    // between its PC and PT rows (elevation and grade only); a radius typed at a plain interior vertex is a fillet with that vertex as the PI.
    const NODES = nodesOf(f), nv = f.pts.length;
    const legacyEnd = (d) => !f.closed && (d.pc === 0 || d.pt === nv - 1);   // an arc at an end of an open line has no PI
    const byPc = new Map(), byPt = new Map(), plainAt = new Map();
    for (const d of NODES) { if (d.curve && !legacyEnd(d)) { byPc.set(d.pc, d); byPt.set(d.pt, d); } else if (!d.curve) plainAt.set(d.v, d); }
    const legacyArc = (i, s) => ctx.numInput(arcText(f, i), (v) => {   // the 0.6 box: kept for an arc that is not a PI curve (flagged below with Make tangent)
      const r = parseArc(v, !(s.arc && s.arc.sweep < 0));
      if (!r) return false;
      if (!r.r && !s.arc) return true;
      const next = setArc(find(id), i, r.r, r.left);
      if (next === find(id)) { if (r.r) ctx.say(t('fl.arc.short', { n: i + 1, min: fixed(s.chord / 2, 2) })); return !r.r; }
      edit(id, t(r.r ? 'fl.undo.arc' : 'fl.undo.straight', { n: i + 1 }), () => next);
      return true;
    }, { label: t('fl.props.radius.of', { n: i + 1 }), text: true, calc: false, width: '4.25rem' });
    const hotRow = (tr, get) => { const on = () => ctx.hot(get), off = () => ctx.hot(null); tr.addEventListener('mouseenter', on); tr.addEventListener('mouseleave', off); tr.addEventListener('focusin', on); tr.addEventListener('focusout', off); };
    const addBtn = (i) => el('button', { type: 'button', className: 'cv-x', 'data-fl-vadd': String(i), title: t('fl.v.add.after', { n: i + 1 }), 'aria-label': t('fl.v.add.after', { n: i + 1 }), onclick: () => { if (edit(id, t('fl.undo.vadd'), (x) => insertVertex(x, i, 0.5))) ctx.say(t('fl.v.added', { n: i + 2 })); } }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }));
    const elevGrade = (i, s, nlab) => {
      const zIn = ctx.numInput(fixed(f.pts[i].z, 3).replace(/,/g, ''), (v) => { const z = Number(v); if (!Number.isFinite(z) || v === '') return false; edit(id, t('fl.undo.elev', { n: nlab }), (x) => setElevation(x, i, z)); return true; }, { label: t('fl.props.elev.of', { n: nlab }), width: '5.25rem' });
      const gIn = s ? ctx.numInput(s.grade === null ? '' : (s.grade * 100).toFixed(2), (v) => { const g = Number(String(v).replace('%', '')) / 100; if (!Number.isFinite(g) || v === '') return false; edit(id, t('fl.undo.grade', { n: nlab }), (x) => setGrade(x, i, g)); return true; }, { label: t('fl.props.grade.of', { n: nlab }), text: true, calc: false, width: '3.75rem' }) : '—';
      return [zIn, gIn];
    };
    const rowOf = (i, role, node) => {
      const s = sg[i], k = node ? node.k : i, n = k + 1, nlab = role === 'plain' ? n : role.toUpperCase() + ' ' + n;
      let tr;
      if (role === 'pi') {
        const pcSeg = sg[(node.pc - 1 + sg.length) % sg.length], zPi = f.pts[node.pc].z + (pcSeg && !pcSeg.arc && pcSeg.grade !== null ? pcSeg.grade * node.T : 0);
        const rIn = ctx.numInput(String(Number(node.r.toFixed(4))), fx.radiusAt(id, k), { label: t('fl.curve.radius.of', { n }), text: true, calc: false, width: '4.25rem' });
        (rIn.tagName === 'INPUT' ? rIn : rIn.querySelector?.('input'))?.setAttribute('data-fl-v-r', String(k));
        const pick = ctx.pickBtn(t('fl.curve.pick.pi', { n }), (pt) => { const cur = find(id), r = cur && movePi(cur, k, pt.x, pt.y); if (!r?.f) { ctx.say(t('fl.curve.err.' + (r?.problem || 'other'), { n })); return; } edit(id, t('fl.undo.curve.move', { n }), () => r.f); }, { 'data-fl-pi-pick-v': String(k) });
        const del = el('button', { type: 'button', className: 'cv-x', 'data-fl-vdel': 'pi' + k, title: t('fl.v.remove', { n }), 'aria-label': t('fl.v.remove', { n }), onclick: () => { ctx.hot(null); const cur = find(id), nf = cur && fx.removePi(cur, k); if (nf && edit(id, t('fl.undo.vremove', { n }), () => nf)) ctx.say(t('fl.v.removed', { n })); else ctx.say(t('fl.v.few')); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
        tr = el('tr', { 'data-fl-vrow-pi': String(k), className: 'cv-vrow-pi' }, el('td', { className: 'cv-pickcell' }, pick), el('td', {}, String(n)), el('td', { className: 'num' }, fixed(st[node.pc] + node.T, 2)), el('td', { title: t('fl.v.pi.elev') }, fixed(zPi, 3)), el('td', {}, '—'), el('td', { 'data-fl-arc': String(node.pc) }, rIn), el('td', { className: 'cv-rowbtns' }, del));
        hotRow(tr, () => { const q = nodesOf(find(id) || f)[k]; return q ? { x: q.x, y: q.y } : null; });
        return tr;
      }
      const [zIn, gIn] = elevGrade(i, s, nlab);
      let rCell = '—';
      if (role === 'plain') {
        if (node && node.canCurve && !(s && s.arc) && !f.pts[i].ep) { rCell = ctx.numInput('', fx.radiusAt(id, k), { label: t('fl.curve.radius.of', { n }), text: true, calc: false, width: '4.25rem' }); (rCell.tagName === 'INPUT' ? rCell : rCell.querySelector?.('input'))?.setAttribute('data-fl-v-r', String(k)); }
        else if (s && s.arc) rCell = legacyArc(i, s);
      }
      const pick = role === 'plain' ? ctx.pickBtn(t('fl.pick.vertex', { n }), (pt) => edit(id, t('fl.undo.vmove', { n }), (x) => moveVertex(x, i, pt.x, pt.y)), { 'data-fl-pick': String(i) }) : '';
      const add = s && role !== 'pc' ? addBtn(i) : null;
      const del = role === 'plain' ? el('button', { type: 'button', className: 'cv-x', 'data-fl-vdel': String(i), title: t('fl.v.remove', { n }), 'aria-label': t('fl.v.remove', { n }), disabled: f.pts.length <= (f.closed ? 3 : 2), onclick: () => { ctx.hot(null); if (edit(id, t('fl.undo.vremove', { n }), (x) => removeVertex(x, i))) ctx.say(t('fl.v.removed', { n })); else ctx.say(t('fl.v.few')); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })) : null;
      tr = el('tr', { 'data-fl-row': String(i), ...(role !== 'plain' ? { 'data-fl-role': role, className: 'cv-vrow-sub' } : {}) }, el('td', { className: 'cv-pickcell' }, pick), vertexCell(f, i, role === 'plain' ? n : role.toUpperCase()), el('td', { className: 'num' }, fixed(st[i], 2)), el('td', {}, zIn), el('td', {}, gIn), el('td', { 'data-fl-arc': String(i) }, rCell), el('td', { className: 'cv-rowbtns' }, add, del));
      hotRow(tr, () => find(id)?.pts[i] || null);
      return tr;
    };
    f.pts.forEach((p, i) => {
      if (byPt.has(i) && !(p.ep && byPc.has(i))) tbody.append(rowOf(i, 'pt', byPt.get(i)));   // an elevation point on an arc is one row, not a PT and a PC
      if (byPc.has(i)) { const d = byPc.get(i); tbody.append(rowOf(i, 'pc', d), rowOf(i, 'pi', d)); }
      if (!byPt.has(i) && !byPc.has(i)) tbody.append(rowOf(i, 'plain', plainAt.get(i) || null));
    });
    const th = (cls, short, long) => el('th', { scope: 'col', className: cls || '', title: long }, short, el('span', { className: 'visually-hidden' }, ' ' + long));
    out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table cv-vtable', 'data-fl-table': '' },
      el('colgroup', {}, ...['pick', 'n', 'sta', 'z', 'g', 'r', 'btn'].map((c) => el('col', { className: 'cv-vc-' + c }))),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, el('span', { className: 'visually-hidden' }, t('fl.v.pick.head'))), el('th', { scope: 'col' }, '#'), th('num', t('fl.v.h.sta'), t('fl.props.station')), th('', t('fl.v.h.z'), t('fl.props.elev')), th('', t('fl.v.h.g'), t('fl.props.grade')), th('', t('fl.v.h.r'), t('fl.props.radius')), el('th', { scope: 'col' }, el('span', { className: 'visually-hidden' }, t('fl.v.edit.head'))))), tbody)));
    out.push(el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-vadd-pick': '', onclick: () => ctx.armPick(t('fl.v.add.pick'), (pt) => {
      const cur = find(id), h = cur && nearestOnFeature(cur, pt.x, pt.y);
      if (!h) return;
      if (h.u < 1e-6 || h.u > 1 - 1e-6) { ctx.say(t('fl.v.add.online')); return; }
      if (edit(id, t('fl.undo.vadd'), (x) => insertVertex(x, h.i, h.u))) ctx.say(t('fl.v.added', { n: h.i + 2 }));
    }) }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }), ' ', t('fl.v.add'))));
    out.push(el('p', { className: 'cv-note' }, t('fl.v.note')));
    out.push(el('p', { className: 'cv-note' }, t('fl.props.grade.note')));
    out.push(el('p', { className: 'cv-note' }, t('fl.props.radius.note')));
    out.push(...fx.curvesBlock(f));   // 0.12 SU.2168: the PIs (a radius at each corner or curve), what is not tangent
    out.push(...(ctx.terrainBlock?.(f) || []));   // FX.802: only the feature templates stay here (the terrains and groups are commands now)
    // whole-line actions
    const dz = ctx.numInput('', (v) => { const x = Number(v); if (!Number.isFinite(x) || v === '' || x === 0) return false; edit(id, t('fl.undo.raise'), (q) => raise(q, x)); return true; }, { id: 'cv-fl-raise' });
    out.push(el('div', { className: 'cv-props' }, ...ctx.row(t('fl.props.raise'), el('div', { className: 'cv-row' }, dz, el('span', { className: 'cv-unit' }, u.short)), 'cv-fl-raise')));
    out.push(el('div', { className: 'cv-actions' },
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-surface': '', onclick: () => {
        const r = fromSurface(find(id), ctx.eg());
        if (r.missing.length === f.pts.length) { ctx.say(t('fl.surface.none')); return; }
        edit(id, t('fl.undo.surface'), () => r.f);
        ctx.say(t('fl.surface.done') + (r.missing.length ? ' ' + t('fl.surface.missing', { list: r.missing.map((k) => k + 1).join(', ') }) : ''));
      } }, t('fl.props.surface')),
      f.pts.length > 2 ? el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-even': '', onclick: () => { edit(id, t('fl.undo.even'), (x) => evenGrade(x, 0, x.pts.length - 1)); ctx.say(t('fl.even.done')); } }, t('fl.props.even')) : null));
    out.push(...flattenBlock(f), ...elevPointBlock(f));
    // FX.802: the terrains, feature groups, trim / extend / break / join, stepped offset, slope, longitudinal and team tools are Feature lines commands now
    // (feature-tools-ui.js); this page keeps one compact row of buttons that start them with this line picked.
    out.push(...(ctx.toolsRow?.(f) || []));
    if (f.closed && f.use === 'design' && ctx.mergeBlock) out.push(...ctx.mergeBlock(id));   // 0.12 pass 163 (#2167): merge order and clip boundaries of a closed design line
    out.push(el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc btn-danger cv-danger', onclick: () => ctx.command('delete') }, t('fl.props.delete'))));
    return out;
  }

  function sceneItems() {
    // 0.6 WL.24: arcs in pieces; the extended data lets CivilCraft read the arcs back from a DXF or DWG
    const gi = (P().state.merge?.clips || []).length ? P().graded().items || [] : [];   // FX.776: a clipped design line is drawn cut at the clip edge
    return (P().state.features || []).flatMap((f) => {
      const st = { type: SECTION_STYLE.test(f.es || '') ? 'Ownership' : 'Linear feature', name: f.es || '', existing: !!f.existing };   // s-3194: section lines take the ownership section styles
      if (isConstruction(f)) { const c = cadPolyline(f); return [{ layer: 'C-GRAD-CONS', kind: 'poly', pts: c.pts, closed: c.closed, z: true, dashed: true, xdata: c.xdata }]; }   // 0.13 FX.800: dashed, its own layer (left out of printed sheets and exports unless asked)
      const cut = gi.find((x) => x.id === f.id && x.kind === 'feature')?.shown?.outline;
      if (cut) return cut.map((run) => ({ layer: 'C-GRAD-FEAT', kind: 'poly', pts: run, z: true, st }));
      const c = cadPolyline(f); return [{ layer: 'C-GRAD-FEAT', kind: 'poly', pts: c.pts, closed: c.closed, z: true, xdata: c.xdata, st }];
    });
  }
  function pick(w, tol) {
    let best = null, bd = tol;
    for (const f of P().state.features || []) {
      if (isConstruction(f) && !consShown()) continue;   // hidden: not on the screen to click (it still controls everything)
      const pts = flatten(f);   // 0.6 WL.24: arcs as pieces
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
        const u = L ? Math.max(0, Math.min(1, ((w.x - a.x) * dx + (w.y - a.y) * dy) / L)) : 0;
        const d = Math.hypot(w.x - a.x - dx * u, w.y - a.y - dy * u);
        if (d < bd) { bd = d; best = { kind: 'feature', id: f.id }; }
      }
    }
    return best;
  }
  function grip(sel) {
    const f = sel?.kind === 'feature' ? find(sel.id) : null;
    if (!f) return null;
    const g = fx.grip(sel, { list: f.pts, label: t('fl.undo.move'), get: () => find(sel.id)?.pts, keys: P().keysOf('features', sel.id) });   // 0.12 SU.2168: a line with tangent curves is moved by its PIs
    if (!g || g.apply || !isTied(f)) return g;
    return { ...g, get: () => null, apply: (i, x, y) => { edit(sel.id, t('fl.undo.move'), (cur) => moveVertex(cur, i, x, y)); } };   // a tied result: the drag asks first
  }
  function overlay(c2d, toScreen, C, sel, font) {
    ctx.terrainOverlay?.(c2d, toScreen, C);   // 0.12 SU.2115: the terrain the explorer is on (terrains-ui.js)
    const f = sel?.kind === 'feature' ? find(sel.id) : null;
    if (!f) { tieMarks(c2d, toScreen, C); return; }
    const pts = flatten(f);   // 0.6 WL.24: arcs as pieces
    c2d.strokeStyle = C.action; c2d.lineWidth = 3; c2d.setLineDash([]); c2d.beginPath();
    pts.forEach((p, i) => { const q = toScreen(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); });
    c2d.stroke();
    c2d.font = '600 11px ' + font; c2d.textBaseline = 'bottom';
    const sg = segments(f);
    for (const s of sg) {
      const A = f.pts[s.i], B = f.pts[s.j], a = toScreen(A.x, A.y), b = toScreen(B.x, B.y);
      // 0.6 WL.24: on an arc the label sits at its middle along its tangent, with its radius
      const mid = pointOnSeg(A, B, A.b, 0.5), m = toScreen(mid.x, mid.y), ah = toScreen(mid.x + Math.cos(mid.dir), mid.y + Math.sin(mid.dir));
      if (Math.max(Math.hypot(b.x - a.x, b.y - a.y), 2 * Math.hypot(m.x - a.x, m.y - a.y)) < 70) continue;
      let ang = Math.atan2(ah.y - m.y, ah.x - m.x);
      if (Math.abs(ang) > Math.PI / 2) ang += Math.PI;   // upright; the grade is always in the line's own direction
      c2d.save(); c2d.translate(m.x, m.y); c2d.rotate(ang);
      c2d.fillStyle = C.bg; const txt = gradeLabel(s.grade) + (s.arc ? '  R ' + fixed(s.arc.r, 2) : ''), w = c2d.measureText(txt).width;
      c2d.fillRect(-w / 2 - 2, -16, w + 4, 13); c2d.fillStyle = C.action; c2d.textAlign = 'center'; c2d.fillText(txt, 0, -4); c2d.restore();
    }
    c2d.textAlign = 'left';
    for (const p of f.pts) {
      const q = toScreen(p.x, p.y), txt = fixed(p.z, 2), w = c2d.measureText(txt).width;
      c2d.fillStyle = C.bg; c2d.fillRect(q.x + 6, q.y - 15, w + 4, 13); c2d.fillStyle = C.ink; c2d.fillText(txt, q.x + 8, q.y - 3);
    }
    fx.overlayMarks(c2d, toScreen, C, f, font);   // 0.12 SU.2168: the PIs of its tangent curves, a joint that is not tangent
    tieMarks(c2d, toScreen, C);   // 0.16: on top of the selected line and its labels
  }
  /** The line out of the state, and out of the terrains that were built from it (inside the caller's own undo step). */
  function drop(s, id) {
    s.features = s.features.filter((x) => x.id !== id);
    for (const tn of ctx.terrainsOf?.(s) || []) { tn.features = tn.features.filter((x) => x !== id); if (tn.boundary === id) tn.boundary = null; tn.holes = (tn.holes || []).filter((x) => x !== id); }   // 0.12 SU.2115
  }
  function remove(id) {
    const f = find(id);
    if (!f) return false;
    const inTerrain = (ctx.terrainsOf?.(P().state) || []).some((tn) => tn.features.includes(id) || tn.boundary === id || (tn.holes || []).includes(id));
    P().change(t('fl.undo.delete'), (s) => {
      drop(s, id);
    }, inTerrain ? undefined : { keys: P().listKeys('features', id) });
    ctx.say(t('fl.deleted', { name: f.name }));
    return true;
  }
  /** 0.5 WL.21: grades and elevations along every feature line, screen only (the selected line keeps its own labels). */
  function gradeLayer(c2d, toScreen, C, sel, font) {
    const items = gradeOverlay((P().state.features || []).filter((f) => !isConstruction(f) || consShown()), toScreen, { skip: sel?.kind === 'feature' ? sel.id : null });
    if (!items.length) return 0;
    c2d.save();
    c2d.font = '600 10.5px ' + font;
    for (const it of items) {
      if (it.kind === 'grade') {
        c2d.save(); c2d.translate(it.x, it.y); c2d.rotate(it.ang);
        const w = c2d.measureText(it.text).width;
        c2d.fillStyle = C.bg; c2d.globalAlpha = 0.85; c2d.fillRect(-w / 2 - 2, -15, w + 4, 12); c2d.globalAlpha = 1;
        c2d.fillStyle = C.green || C.ink; c2d.textAlign = 'center'; c2d.textBaseline = 'bottom'; c2d.fillText(it.text, 0, -4);
        c2d.restore();
        if (it.down !== null) {   // a small arrow on the line, pointing downhill
          const L = 9, ux = Math.cos(it.down), uy = Math.sin(it.down), x = it.x + ux * 4, y = it.y + uy * 4;
          c2d.strokeStyle = C.green || C.ink; c2d.lineWidth = 1.4; c2d.beginPath();
          c2d.moveTo(x - ux * L, y - uy * L); c2d.lineTo(x, y);
          c2d.moveTo(x - ux * 4 - uy * 3, y - uy * 4 + ux * 3); c2d.lineTo(x, y); c2d.lineTo(x - ux * 4 + uy * 3, y - uy * 4 - ux * 3);
          c2d.stroke();
        }
      } else {
        const w = c2d.measureText(it.text).width;
        c2d.fillStyle = C.bg; c2d.globalAlpha = 0.85; c2d.fillRect(it.x + 5, it.y - 14, w + 4, 12); c2d.globalAlpha = 1;
        c2d.fillStyle = C.ink; c2d.textAlign = 'left'; c2d.textBaseline = 'bottom'; c2d.fillText(it.text, it.x + 7, it.y - 3);
      }
    }
    c2d.restore();
    return items.length;
  }
  return { drawAs, finish, props, teamBlock, slopeBlock, longBlock, offsetBlock, flattenBlock, elevPointBlock, editActions: fx.editActions, addLines, teamProject, sceneItems, pick, grip, overlay, remove, drop, find, gradeLayer,
    curveBar: fx.curveBar, syncCurveBar: fx.syncCurveBar, armRadiusPoint: fx.armRadiusPoint, radiusPoint: fx.radiusPoint, draftOverlay: fx.draftOverlay, curveRadius: fx.radius, replaceWith: fx.replaceWith, watchTie: () => tie.watch(P()) };   // 0.12 SU.2168
}

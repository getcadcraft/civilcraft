/* SPDX-License-Identifier: Apache-2.0 */
/**
 * erosion-ui.js — the Erosion control panel (0.14 MW.139): add a measure (draw it, place it, or put it on a line), the list with
 * the phase filter, the person's own kinds, the schedule, and the legend and schedule placed on the plan. The records, the
 * quantities and the plan drawing are erosion.js. Every change is one undo step (state.erosion, erosionKinds, erosionPlace).
 *
 *   createErosion(ctx) → { command(c) → handled, open(), sceneItems(mm, output), extents() → box | null, words(), refreshWindow() }
 *   ctx = { root, el, project, units, say, refocus, download(name, blob), fileStem(), selected() → { kind, id } | null,
 *           armPick(label, cb, extra), endPick(), setTool(tool), tol() (a few pixels in model units), refresh(), planEl, relayout }
 * The panel is `[data-ec-panel]`.
 */
import { t } from './i18n.js';
import { floatPanel } from './float-panel.js';
import { LAYERS } from './scene.js';
import * as E from './erosion.js';

const LIST_MAX = 300;   // rows of the list shown at once (every measure is still drawn and counted)
const LINE_SOURCES = ['feature', 'alignment', 'parcel', 'pad'];
const LISTS = { feature: 'features', alignment: 'alignments', parcel: 'parcels', pad: 'pads' };

export function createErosion(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), unit = () => (ctx.units() === 'm' ? 'm' : 'ft');
  const list = () => P().state.erosion || [];
  let dlg = null, fp = null, off = null, heard = null, filter = '', filterOf = null, draft = null, lastMm = 1;
  const form = { kind: 'silt-fence', phase: 'during', own: { name: '', type: 'line', color: '#7b3fb8', pattern: 'solid' } };

  const words = () => {
    const lu = t(unit() === 'm' ? 'ec.u.m' : 'ec.u.ft'), au = t(unit() === 'm' ? 'ec.u.m2' : 'ec.u.ft2');
    return {
      kind: (id) => t('ec.k.' + id), tag: (id) => t('ec.tag.' + id), phase: (p) => t('ec.phase.' + p), basis: (b) => t('ec.basis.' + b),
      head: [t('ec.col.phase'), t('ec.col.measure'), t('ec.col.count'), t('ec.col.length', { u: lu }), t('ec.col.area', { u: au }), t('ec.col.basis')],
      disturbed: t('ec.disturbed'), notClosed: t('ec.notclosed'), legend: t('ec.legend'), schedule: t('ec.schedule'), lenUnit: lu, areaUnit: au,
    };
  };
  const shownPhase = () => { if (filterOf !== P()) { filter = ''; draft = null; filterOf = P(); } return filter; };
  const redraw = () => { ctx.refresh(); render(); };
  function edit(label, fn) {
    P().change(label, (s) => {
      s.erosion ||= []; s.erosionKinds ||= [];
      fn(s);
      if (!s.erosion.length) delete s.erosion;
      if (!s.erosionKinds.length) delete s.erosionKinds;
      if (s.erosionPlace && !Object.keys(s.erosionPlace).length) delete s.erosionPlace;
    });
    redraw();
  }
  const kindNow = () => E.kindById(P().state, form.kind) || E.kindById(P().state, (form.kind = 'silt-fence'));
  const nameOf = (kind) => E.kindName(kind, words());

  function add(kind, geom) {
    if (list().length >= E.MAX_MEASURES) { ctx.say(t('ec.err.many', { n: E.MAX_MEASURES })); return null; }
    const rec = E.cleanErosion({ id: P().nextId('ec'), kind: kind.id, phase: form.phase, geom });
    if (!rec) return null;
    edit(t('ec.undo.add'), (s) => { s.erosion.push(rec); });
    ctx.say(t(shownPhase() && shownPhase() !== rec.phase ? 'ec.added.hidden' : 'ec.added', { name: nameOf(kind), phase: t('ec.phase.' + rec.phase) }));
    return rec;
  }

  // ---------------------------------------------------------------- drawing and placing on the plan
  function stopDraft() { draft = null; ctx.endPick(); redraw(); }
  function finishDraft() {
    const d = draft;
    if (!d) return;
    draft = null; ctx.endPick();
    if (d.kind.type !== 'point') {
      const need = d.kind.type === 'area' ? 3 : 2;
      if (d.pts.length < need) { ctx.say(t(need === 3 ? 'ec.err.need3' : 'ec.err.need2')); redraw(); return; }
      add(d.kind, { pts: d.pts.map((q) => [q.x, q.y]), closed: d.kind.type === 'area' || d.closed });
    }
    redraw(); ctx.refocus();
  }
  function arm() {
    const d = draft;
    if (!d) return;
    const label = d.kind.type === 'point' ? t('ec.pick.point', { name: nameOf(d.kind), n: d.placed + 1 }) : t('ec.pick.vertex', { name: nameOf(d.kind), n: d.pts.length + 1 });
    ctx.armPick(label, (q) => {
      if (draft !== d) return;
      if (d.kind.type === 'point') { add(d.kind, { at: [q.x, q.y], angle: 0 }); d.placed++; }
      else {
        const first = d.pts[0], last = d.pts[d.pts.length - 1];
        if (d.pts.length >= 3 && Math.hypot(q.x - first.x, q.y - first.y) <= ctx.tol()) { d.closed = true; finishDraft(); return; }   // back on the first point: closed
        if (!last || Math.hypot(q.x - last.x, q.y - last.y) > 1e-9) d.pts.push({ x: q.x, y: q.y });
        if (d.pts.length >= E.MAX_PTS) { finishDraft(); return; }
      }
      arm(); redraw();
    }, { enter: finishDraft, cancel: stopDraft });
  }
  function startDraft() {
    const kind = kindNow();
    ctx.setTool('select');
    draft = { kind, pts: [], closed: false, placed: 0 };
    arm(); redraw(); ctx.refocus();
  }

  /** The nearest feature line, alignment, parcel or pad to a point, within the pick distance. */
  function lineAt(q) {
    let best = null, bd = ctx.tol() * 1.5;
    for (const of of LINE_SOURCES) for (const o of P().state[LISTS[of]] || []) {
      const g = E.resolveGeom(P(), { geom: { line: o.id, of } });
      if (!g) continue;
      const pts = g.closed ? [...g.pts, g.pts[0]] : g.pts;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
        const u = L > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L)) : 0;
        const d = Math.hypot(a.x + dx * u - q.x, a.y + dy * u - q.y);
        if (d < bd) { bd = d; best = { line: o.id, of }; }
      }
    }
    return best;
  }
  function onLine() {
    const kind = kindNow();
    const take = (geom) => {
      const g = E.resolveGeom(P(), { geom });
      if (!g) { ctx.say(t('ec.err.noline')); return; }
      if (kind.type === 'area' && !g.closed) { ctx.say(t('ec.err.open')); return; }
      add(kind, geom);
    };
    const sel = ctx.selected();
    if (sel && LINE_SOURCES.includes(sel.kind)) { take({ line: sel.id, of: sel.kind }); return; }
    ctx.setTool('select');
    draft = null;
    ctx.armPick(t('ec.pick.line', { name: nameOf(kind) }), (q) => { const hit = lineAt(q.raw || q); if (hit) take(hit); else ctx.say(t('ec.err.noline')); });
    ctx.refocus();
  }
  function place(which) {
    ctx.setTool('select');
    draft = null;
    ctx.armPick(t(which === 'legend' ? 'ec.pick.legend' : 'ec.pick.schedule'), (q) => {
      edit(t('ec.undo.place'), (s) => { (s.erosionPlace ||= {})[which] = { x: q.x, y: q.y }; });
      ctx.say(t('ec.placed'));
    });
    ctx.refocus();
  }

  // ---------------------------------------------------------------- the plan
  /** The legend and the schedule where they were placed. → [{ items, box }] */
  function tables(mm) {
    const s = P().state, at = s.erosionPlace || {}, w = words(), out = [], phase = shownPhase();
    if (at.legend) out.push(E.legendItems(s, new Set(list().filter((r) => r.on && (!phase || r.phase === phase)).map((r) => r.kind)), at.legend, { mm, words: w }));
    if (at.schedule) out.push(E.scheduleItems(E.erosionSchedule(P()), at.schedule, { mm, words: w }));
    return out;
  }
  /** Only the EC- layers this project draws on are in the layer list (so an export names no others). */
  function syncLayers(items) {
    for (let i = LAYERS.length - 1; i >= 0; i--) if (LAYERS[i].name.startsWith('EC-')) LAYERS.splice(i, 1);
    const used = new Set(items.map((it) => it.layer)), s = P().state;
    for (const k of E.kindsOf(s)) {
      const name = E.layerOf(s, k);
      if (used.has(name)) LAYERS.push({ name, token: k.color, aci: k.aci || E.aciOf(k.color), get label() { return nameOf(k); } });
    }
    for (const [name, key] of [['EC-LEGEND', 'ec.legend'], ['EC-SCHEDULE', 'ec.schedule']]) if (used.has(name)) LAYERS.push({ name, token: 'ink2', aci: 7, get label() { return t(key); } });
  }
  function sceneItems(mm, output = false) {
    if (!output) lastMm = mm;
    const phase = shownPhase();
    const items = list().length || P().state.erosionPlace ? [...E.erosionItems(P(), { mm, phase, words: words() }), ...tables(mm).flatMap((x) => x.items)] : [];
    if (draft && !output && draft.pts.length) {   // the line being drawn: dashed, on the kind's layer
      const layer = E.layerOf(P().state, draft.kind), u = 1 / mm;
      for (const q of draft.pts) items.push({ layer, kind: 'poly', closed: true, pts: [{ x: q.x - u, y: q.y - u }, { x: q.x + u, y: q.y - u }, { x: q.x + u, y: q.y + u }, { x: q.x - u, y: q.y + u }] });
      if (draft.pts.length > 1) items.push({ layer, kind: 'poly', pts: draft.pts, dashed: true });
    }
    syncLayers(items);
    return items;
  }
  /** For Fit and for the sheet of a PDF, DXF or DWG: the measures and the placed tables. */
  function extents() {
    if (!list().length && !P().state.erosionPlace) return null;
    const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    const g = (x, y) => { b.minX = Math.min(b.minX, x); b.minY = Math.min(b.minY, y); b.maxX = Math.max(b.maxX, x); b.maxY = Math.max(b.maxY, y); };
    for (const rec of list()) for (const q of E.resolveGeom(P(), rec)?.pts || []) g(q.x, q.y);
    for (const x of tables(lastMm)) { g(x.box.minX, x.box.minY); g(x.box.maxX, x.box.maxY); }
    return Number.isFinite(b.minX) ? b : null;
  }

  // ---------------------------------------------------------------- the panel
  const opt = (value, label) => el('option', { value }, label);
  const select = (value, opts, props, onchange) => { const s = el('select', { className: 'cv-select', ...props }, ...opts); s.value = value; s.addEventListener('change', () => onchange(s.value)); return s; };
  const button = (label, props, onclick, cls = 'btn-line btn-sm-cc') => el('button', { type: 'button', className: cls, onclick, ...props }, label);
  const phaseOpts = () => E.PHASES.map((p) => opt(p, t('ec.phase.' + p)));
  const rec = (id, fn) => edit(t('ec.undo.edit'), (s) => { const r = s.erosion.find((x) => x.id === id); if (r) fn(r); });

  function addBlock() {
    const s = P().state, kind = kindNow(), kinds = E.kindsOf(s);
    const groups = E.TYPES.map((ty) => el('optgroup', { label: t('ec.type.' + ty) }, ...kinds.filter((k) => k.type === ty).map((k) => opt(k.id, nameOf(k)))));
    const buttons = draft
      ? [button(t('ec.finish'), { 'data-ec-finish': '' }, finishDraft, 'btn-plot btn-sm-cc'), draft.kind.type === 'point' ? null : button(t('ec.cancel'), { 'data-ec-cancel': '' }, stopDraft)]
      : kind.type === 'point' ? [button(t('ec.place'), { 'data-ec-draw': '' }, startDraft, 'btn-plot btn-sm-cc')]
        : [button(t(kind.type === 'area' ? 'ec.draw.area' : 'ec.draw'), { 'data-ec-draw': '' }, startDraft, 'btn-plot btn-sm-cc'), button(t(kind.type === 'area' ? 'ec.online.area' : 'ec.online'), { 'data-ec-online': '' }, onLine)];
    return el('div', {},
      el('div', { className: 'cv-row' },
        el('label', {}, t('ec.f.kind'), ' ', select(kind.id, groups, { 'data-ec-kind': '' }, (v) => { form.kind = v; if (draft) stopDraft(); else render(); })),
        el('label', {}, t('ec.f.phase'), ' ', select(form.phase, phaseOpts(), { 'data-ec-newphase': '' }, (v) => { form.phase = v; }))),
      el('div', { className: 'cv-row' }, ...buttons.filter(Boolean)),
      draft ? el('p', { className: 'cv-note', 'data-ec-drawing': '' }, t(draft.kind.type === 'point' ? 'ec.placing.hint' : 'ec.drawing.hint')) : null);
  }
  function factsOf(r, kind, m, w) {
    if (m?.problem) return t('ec.err.' + (m.problem === 'gone' ? 'gone' : 'open'));
    if (kind.type === 'line' && m) return t('ec.facts.length', { len: m.length.toFixed(E.NUM), u: w.lenUnit, basis: w.basis(m.basis) });
    if (kind.type === 'area' && m) return t('ec.facts.area', { area: m.area.toFixed(E.NUM), u: w.areaUnit });
    return t('ec.facts.point', { x: r.geom.at[0].toFixed(2), y: r.geom.at[1].toFixed(2) });
  }
  function card(r, sched, w) {
    const s = P().state, kind = E.kindById(s, r.kind);
    if (!kind) return null;
    const g = r.geom.line ? E.resolveGeom(P(), r) : null;
    const name = el('input', { type: 'text', className: 'cv-input', value: r.name, maxLength: 80, placeholder: t('ec.f.name'), 'aria-label': t('ec.f.name'), 'data-ec-name': r.id });
    name.addEventListener('change', () => rec(r.id, (x) => { x.name = name.value.slice(0, 80); }));
    const note = el('input', { type: 'text', className: 'cv-input', value: r.note, maxLength: 400, placeholder: t('ec.f.note'), 'aria-label': t('ec.f.note'), 'data-ec-note': r.id });
    note.addEventListener('change', () => rec(r.id, (x) => { x.note = note.value.slice(0, 400); }));
    let angle = null;
    if (r.geom.at) {
      angle = el('input', { type: 'text', className: 'cv-input', value: String(r.geom.angle || 0), style: 'width:4.5rem', 'data-ec-angle': r.id });
      angle.addEventListener('change', () => { const n = Number(angle.value); if (!Number.isFinite(n)) { angle.value = String(r.geom.angle || 0); return; } rec(r.id, (x) => { x.geom.angle = ((n % 360) + 360) % 360; }); });
    }
    const on = el('input', { type: 'checkbox', checked: r.on, 'data-ec-on': r.id });
    on.addEventListener('change', () => rec(r.id, (x) => { x.on = on.checked; }));
    return el('div', { className: 'cv-card', 'data-ec-row': r.id },
      el('div', { className: 'cv-row' }, el('strong', {}, nameOf(kind)), g?.name ? el('span', { className: 'cv-note' }, t('ec.on.line', { name: g.name })) : null,
        el('button', { type: 'button', className: 'cv-x', 'aria-label': t('ec.remove'), 'data-ec-remove': r.id, onclick: () => edit(t('ec.undo.remove'), (st) => { const i = st.erosion.findIndex((x) => x.id === r.id); if (i >= 0) st.erosion.splice(i, 1); }) }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }))),
      el('p', { className: 'cv-note', 'data-ec-facts': r.id }, factsOf(r, kind, sched.items.get(r.id), w)),
      el('div', { className: 'cv-row' }, select(r.phase, phaseOpts(), { 'data-ec-phase': r.id, 'aria-label': t('ec.f.phase') }, (v) => rec(r.id, (x) => { x.phase = v; })),
        el('label', { className: 'cv-check' }, on, ' ', t('ec.f.on')), angle ? el('label', {}, t('ec.f.angle'), ' ', angle) : null),
      el('div', { className: 'cv-row' }, name, note));
  }
  function ownBlock() {
    const s = P().state, f = form.own;
    const name = el('input', { type: 'text', className: 'cv-input', value: f.name, maxLength: 60, 'aria-label': t('ec.own.name'), placeholder: t('ec.own.name'), 'data-ec-own-name': '' });
    name.addEventListener('input', () => { f.name = name.value; });
    const color = el('input', { type: 'color', className: 'cv-input', value: f.color, 'aria-label': t('ec.own.color'), style: 'width:3rem', 'data-ec-own-color': '' });
    color.addEventListener('input', () => { f.color = color.value; });
    const addOwn = () => {
      if ((s.erosionKinds || []).length >= E.MAX_KINDS) return;
      const k = E.cleanErosionKind({ ...f, id: 'ek0' });
      if (!k) { ctx.say(t('ec.own.err')); return; }
      k.id = P().nextId('ek');
      f.name = ''; form.kind = k.id;
      edit(t('ec.undo.kind'), (st) => { st.erosionKinds.push(k); });
    };
    return el('div', { 'data-ec-own': '' },
      el('h3', { className: 'cv-h3' }, t('ec.own.h')),
      el('div', { className: 'cv-row' }, name,
        select(f.type, E.TYPES.map((x) => opt(x, t('ec.type.' + x))), { 'data-ec-own-type': '', 'aria-label': t('ec.own.type') }, (v) => { f.type = v; f.pattern = E.PATTERNS[v][0]; render(); }),
        color, select(f.pattern, E.PATTERNS[f.type].map((x) => opt(x, t('ec.pat.' + x))), { 'data-ec-own-pattern': '', 'aria-label': t('ec.own.pattern') }, (v) => { f.pattern = v; }),
        button(t('ec.own.add'), { 'data-ec-own-add': '' }, addOwn)),
      ...(s.erosionKinds || []).map((k) => {
        const used = list().some((r) => r.kind === k.id);
        return el('div', { className: 'cv-row', 'data-ec-own-row': k.id }, el('span', { style: 'display:inline-block;width:.8rem;height:.8rem;background:' + k.color, 'aria-hidden': 'true' }), el('span', {}, k.name + ' · ' + t('ec.type.' + k.type) + ' · ' + t('ec.pat.' + k.pattern)),
          used ? el('span', { className: 'cv-note' }, t('ec.own.used')) : el('button', { type: 'button', className: 'cv-x', 'aria-label': t('ec.remove'), 'data-ec-own-remove': k.id, onclick: () => edit(t('ec.undo.kind'), (st) => { st.erosionKinds = st.erosionKinds.filter((x) => x.id !== k.id); }) }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' })));
      }));
  }
  function scheduleBlock(sched, w) {
    const s = P().state, at = s.erosionPlace || {};
    const placeBtn = (which) => [button(t('ec.place.' + which), { ['data-ec-place-' + which]: '' }, () => place(which)),
      at[which] ? button(t('ec.unplace.' + which), { ['data-ec-unplace-' + which]: '' }, () => edit(t('ec.undo.place'), (st) => { delete st.erosionPlace[which]; })) : null];
    const rows = E.scheduleRows(sched, w);
    const table = rows.length
      ? el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-ec-schedule': '' }, el('thead', {}, el('tr', {}, ...w.head.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c)))))))
      : el('p', { className: 'cv-note' }, t('ec.none'));
    const d = sched.disturbed;
    return el('div', {},
      el('h3', { className: 'cv-h3' }, t('ec.schedule')), table,
      el('p', { className: 'cv-note', 'data-ec-disturbed': '' }, d.state === 'closed' ? t('ec.disturbed.is', { area: d.area.toFixed(E.NUM), u: w.areaUnit }) : d.state === 'open' ? t('ec.disturbed.open') : t('ec.disturbed.none')),
      sched.rows.some((r) => r.problems) ? el('p', { className: 'cv-report', 'data-ec-problems': '' }, t('ec.problems', { n: sched.rows.reduce((a, r) => a + r.problems, 0) })) : null,
      el('div', { className: 'cv-row' }, ...placeBtn('legend').filter(Boolean)),
      el('div', { className: 'cv-row' }, ...placeBtn('schedule').filter(Boolean)),
      el('div', { className: 'cv-row' }, button(t('ec.csv'), { 'data-ec-csv': '' }, () => {
        ctx.download(ctx.fileStem() + '-erosion-schedule.csv', new Blob(['﻿' + E.scheduleCsv(E.erosionSchedule(P()), words())], { type: 'text/csv' }));
      })));
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-ec-body]'), keep = body.scrollTop, w = words(), sched = E.erosionSchedule(P()), phase = shownPhase();
    const shown = list().filter((r) => !phase || r.phase === phase);
    body.replaceChildren(...[
      el('p', { className: 'cv-note' }, t('ec.lede')),
      addBlock(),
      el('h3', { className: 'cv-h3' }, t('ec.list')),
      el('div', { className: 'cv-row' }, el('label', {}, t('ec.f.filter'), ' ', select(phase, [opt('', t('ec.phase.all')), ...phaseOpts()], { 'data-ec-filter': '' }, (v) => { filter = v; redraw(); }))),
      el('p', { className: 'cv-note' }, t('ec.filter.note')),
      el('div', { 'data-ec-list': '' }, ...(shown.length ? shown.slice(0, LIST_MAX).map((r) => card(r, sched, w)).filter(Boolean) : [el('p', { className: 'cv-note' }, t('ec.none'))])),
      shown.length > LIST_MAX ? el('p', { className: 'cv-note' }, t('ec.more', { n: shown.length - LIST_MAX })) : null,
      scheduleBlock(sched, w),
      ownBlock(),
    ].filter(Boolean));
    body.scrollTop = keep;
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) listen(); render(); }) || null;
  }
  function shut() { if (!dlg) return; if (draft) stopDraft(); fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus(); }
  function open() {
    if (dlg) { render(); return; }
    const hid = 'cv-ec-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tv.close'), 'data-ec-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = button(t('ec.help'), { 'data-ec-help': '' }, () => window.cadcraftHelp?.open('erosion-control'));
    const undo = button(t('ec.undo'), { 'data-ec-undo': '' }, () => { P().undo(); redraw(); });
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-ec-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('ec.title')), close),
        el('div', { className: 'cv-dlg-body', 'data-ec-body': '' }),
        el('div', { className: 'cv-dlg-foot' }, help, undo)));
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); if (draft) stopDraft(); else shut(); }
      else if (e.target.closest('button, summary, input, select, a')) e.stopPropagation();
    });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-ec-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('co.dock.left'), right: t('co.dock.right'), float: t('co.dock.float') } });
    render();
  }

  return {
    command(c) { if (c !== 'erosion') return false; open(); return true; },
    open, close: shut, sceneItems, extents, words, refreshWindow: render,
  };
}

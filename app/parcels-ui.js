/* SPDX-License-Identifier: Apache-2.0 */
/**
 * parcels-ui.js — parcels in the app (0.4 V21): the Parcels block in Properties, the Parcel tool's finish, the deed calls
 * dialog (calls typed or pasted, read as you type: courses, misclosure, precision, area), a parcel's Properties (name, point
 * of beginning, courses with a radius to make any of them a curve, the legal description to copy or download), picking, the
 * selected outline, the Right of way panel (a strip along an alignment, outlined on the plan while typing), and the plan labels (scene items on V-PROP / V-PROP-TEXT, so the PDF plot and DWG/DXF get them).
 * Parcel styles (0.15): a Style row per parcel in the list and in Properties, several parcels at once (the list's boxes, or
 * Shift+click on the plan), the style a new parcel takes, and the Styles panel (parcel-styles-ui.js).
 * The numbers are parcels.js's and parcel-styles.js's (bin/test-civilcraft-parcels.mjs, -parcel-styles.mjs). Every change is one undo step.
 *
 *   createParcels(ctx) → { block(), props(p), multiProps(), selectedIds(), toggle(id), finish(pts), pick(w), overlay(c2d, S, C, sel),
 *                          sceneItems(mm, output), hatchNote(), remove(id), find(id), openCalls(), addParcel(name, pts, pob), openRow() }
 * Lot numbers (0.15 MW.846): Renumber the ticked or all parcels (one undo step); a new parcel takes the next free number of the numbering in use.
 *   ctx = { root, el, project: () => Project, units, numInput, row, say, select(sel), tool(name), refocus(), download(name, blob), fileStem(),
 *           selected(), redraw(), planEl(), relayout(), armPick(label, cb) }
 */

import { stylesOf as elementStylesOf } from './element-styles.js';
import { styleControls, styleSelect as elementSelect, existingBox, styleField, putStyle, OWNERSHIP } from './element-styles-ui.js';
import { t } from './i18n.js';
import { parseCalls, runCalls, courses, parcelArea, perimeter, legalDescription, parcelLabels, areaWords, rightOfWay, flattenOutline, ROW_TOL, MAX_CORNERS, splitNumber, lotLabel, prefixInUse, nextNames, namesAfter, renumberPlan, addCorner, removeCorner, removeSide, joinParcels, takeApart, nearestSide, nearestCorner, MAX_MEMBERS, inParcel, bulgeOf } from './parcels.js';
import { varyingRow, parseOffsets } from './row-vary.js';
import { floatPanel } from './float-panel.js';
import { readStation } from './station-box.js';
import { bearing, dms, fixed, grouped, formatStation, readLength } from './units.js';
import { STD, MAX_HATCH, stylesOf, styleOf, styledParcels, setParcelStyle } from './parcel-styles.js';
import { createStylesPanel, styleSwatch } from './parcel-styles-ui.js';

export function createParcels(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), U = () => ctx.units(), L = () => (U() === 'm' ? 'm' : 'ft');
  const list = () => P().state.parcels || [];
  const find = (id) => list().find((p) => p.id === id);
  const edit = (id, label, fn) => P().change(label, (st) => { const p = st.parcels.find((x) => x.id === id); if (p) fn(p, st); });

  function block() {
    const out = [el('h3', { className: 'cv-h3', 'data-pc-head': '' }, t('pc.head'))];
    const ps = list();
    const sel = new Set(selectedIds());
    if (ps.length) out.push(el('ul', { className: 'cv-plainlist', 'data-pc-list': '' }, ...ps.map((p) => el('li', { style: 'margin-bottom:.35rem' },
      el('input', { type: 'checkbox', checked: sel.has(p.id), 'data-pcs-pick': p.id, 'aria-label': t('pcs.pick', { name: p.name }), onchange: () => toggle(p.id), style: 'margin-right:.35rem' }),
      el('button', { type: 'button', className: 'cv-linkbtn', onclick: (e) => (e.shiftKey ? toggle(p.id) : ctx.select({ kind: 'parcel', id: p.id })) }, p.name), p.members ? ' ' + t('pc.joined.n', { n: p.members.length }) : '', ' ', areaWords(parcelArea(p.pts), U()),
      styleRow(p, t('pcs.style.of', { name: p.name })), noteEl(p.id)))));
    else out.push(el('p', { className: 'cv-note' }, t('pc.none')));
    const next = styleSelect(currentStyle(), (v) => { current = v; ctx.say(t('pcs.current.said', { name: styles().find((s) => s.id === v)?.name || '' })); }, { id: 'cv-pcs-current', 'data-pcs-current': '' });
    out.push(el('div', { className: 'cv-row', style: 'flex-wrap:wrap' }, el('label', { for: 'cv-pcs-current', style: 'margin:0' }, t('pcs.current')), next, stylesButton(currentStyle())));
    out.push(el('div', { className: 'cv-actions' },
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-draw': '', onclick: () => ctx.tool('parcel') }, el('i', { className: 'bi bi-pentagon', 'aria-hidden': 'true' }), ' ', t('pc.draw')),
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-calls': '', onclick: () => openCalls() }, el('i', { className: 'bi bi-signpost-split', 'aria-hidden': 'true' }), ' ', t('pc.calls')),
      rowButton(),
      ...(ps.length ? [renumberButton()] : []),
      ...(ps.length && ctx.tableButton ? [ctx.tableButton('parcels'), ctx.tableButton('courses')] : [])));
    return out;
  }

  // ------------------------------------------------------------------ styles
  let current = STD;   // the style a new parcel takes (this session's choice)
  let report = new Map(), outReport = new Map();   // hatch of each parcel as last drawn on screen / for a plot or export
  const styles = () => stylesOf(P().state);
  const currentStyle = () => (styles().some((s) => s.id === current) ? current : STD);
  const panel = createStylesPanel({ root: ctx.root, el, project: P, say: ctx.say, refocus: ctx.refocus, planEl: ctx.planEl, relayout: ctx.relayout });
  const stylesButton = (id) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pcs-open': '', onclick: () => panel.open(id) }, el('i', { className: 'bi bi-palette', 'aria-hidden': 'true' }), ' ', t('pcs.open'));
  function styleSelect(value, onPick, attrs = {}) {
    const s = el('select', { className: 'cv-select', style: 'width:auto;max-width:11rem', ...attrs }, ...(value === '' ? [el('option', { value: '' }, t('pcs.mixed'))] : []), ...styles().map((x) => el('option', { value: x.id }, x.name)));
    s.value = value;
    s.addEventListener('change', () => { if (s.value) onPick(s.value); });
    return s;
  }
  const give = (ids, styleId) => P().change(t('pcs.undo.give'), (st) => setParcelStyle(st, ids, styleId));
  function styleRow(p, label) {
    const s = styleOf(p, styles());
    return el('span', { style: 'display:flex;gap:.35rem;align-items:center;margin-top:.15rem' }, styleSwatch(el, s, 30, 20), styleSelect(s.id, (v) => give([p.id], v), { 'aria-label': label, 'data-pcs-of': p.id }));
  }
  const noteText = (r) => (r && r.factor > 1.0001 ? t('pcs.capped', { max: grouped(MAX_HATCH, 0), x: fixed(r.factor, r.factor < 10 ? 2 : 0) }) : '');
  function noteEl(id) {
    const text = noteText(report.get(id));
    return el('p', { className: 'cv-note', 'data-pcs-note': id, hidden: !text }, text);
  }
  /** The parcels selected now (the first is the one Properties and the corner grips follow). */
  function selectedIds() {
    const s = ctx.selected?.();
    return s?.kind === 'parcel' ? [s.id, ...(s.more || [])].filter((id, i, a) => find(id) && a.indexOf(id) === i) : [];
  }
  function toggle(id) {
    const ids = selectedIds(), i = ids.indexOf(id);
    if (i < 0) ids.push(id); else ids.splice(i, 1);
    ctx.select(ids.length ? { kind: 'parcel', id: ids[0], ...(ids.length > 1 ? { more: ids.slice(1) } : {}) } : null);
    ctx.say(t('pcs.selected', { n: ids.length }));
  }
  function multiProps() {
    const ids = selectedIds(), ps = ids.map(find), all = new Set(ps.map((p) => styleOf(p, styles()).id));
    const sel = styleSelect(all.size === 1 ? [...all][0] : '', (v) => give(ids, v), { id: 'cv-pcs-many', 'data-pcs-many': '' });
    return [el('div', { className: 'cv-props', 'data-pc-multi': '' },
      ...ctx.row(t('pcs.count'), String(ids.length)),
      ...ctx.row(t('pc.area'), areaWords(ps.reduce((m, p) => m + parcelArea(p.pts), 0), U())),
      ...ctx.row(t('pcs.style'), sel, 'cv-pcs-many')),
    el('ul', { className: 'cv-plainlist' }, ...ps.map((p) => el('li', {}, el('button', { type: 'button', className: 'cv-linkbtn', onclick: () => ctx.select({ kind: 'parcel', id: p.id }) }, p.name), noteEl(p.id)))),
    elementBlock(ids, { es: ps.every((p) => p.es === ps[0].es) ? ps[0].es : '', existing: ps.every((p) => p.existing) }, 'pc-es'),
    el('div', { className: 'cv-actions' }, joinButton(ids), renumberButton(), stylesButton(all.size === 1 ? [...all][0] : currentStyle()), el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => ctx.select(null) }, t('pcs.clear')))];
  }

  function props(p) {
    const out = [];
    const nm = el('input', { type: 'text', className: 'cv-input', id: 'cv-pc-name', value: p.name, maxLength: 120 });
    nm.addEventListener('change', () => edit(p.id, t('pc.undo.rename'), (q) => { q.name = nm.value.trim().slice(0, 120) || t('pc.default'); }));
    const pob = el('input', { type: 'text', className: 'cv-input', id: 'cv-pc-pob', value: p.pob || '', maxLength: 200, placeholder: t('pc.pob.ph') });
    pob.addEventListener('change', () => edit(p.id, t('pc.undo.pob'), (q) => { const v = pob.value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 200); if (v) q.pob = v; else delete q.pob; }));
    out.push(el('div', { className: 'cv-props', 'data-pc-props': '' },
      ...ctx.row(t('pc.name'), nm, 'cv-pc-name'),
      ...ctx.row(t('pc.area'), areaWords(parcelArea(p.pts), U())),
      ...ctx.row(t('pc.perimeter'), fixed(perimeter(p.pts), 2) + ' ' + L()),
      ...ctx.row(t('pc.pob'), pob, 'cv-pc-pob'),
      ...ctx.row(t('pcs.style'), styleSelect(styleOf(p, styles()).id, (v) => give([p.id], v), { id: 'cv-pcs-style', 'data-pcs-style': '' }), 'cv-pcs-style')));
    out.push(elementBlock([p.id], p, 'pc-es'));
    // s-3194: what this parcel's lines show as where they cross a cross section
    const xs = el('select', { className: 'cv-select', id: 'cv-pc-xs', 'data-pc-xs': '' }, ...[['', 'pc.xs.auto'], ['rw', 'pc.xs.rw'], ['pl', 'pc.xs.pl'], ['none', 'pc.xs.none']].map(([v, k]) => el('option', { value: v }, t(k))));
    xs.value = p.xs || '';
    xs.addEventListener('change', () => edit(p.id, t('pc.undo.xs'), (q) => { if (xs.value) q.xs = xs.value; else delete q.xs; }));
    out.push(el('div', { className: 'cv-props' }, ...ctx.row(t('pc.xs'), xs, 'cv-pc-xs')));
    out.push(noteEl(p.id), el('div', { className: 'cv-actions' }, styleSwatch(el, styleOf(p, styles()), 60, 36), stylesButton(styleOf(p, styles()).id)));
    out.push(...editBlock(p));
    // courses: bearing and distance, or a curve; a radius makes any course a curve (empty = straight)
    const cs = courses(p.pts);
    if (!p.members) out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-pc-courses': '' },
      el('thead', {}, el('tr', {}, ...['#', t('pc.c.course'), t('pc.c.radius', { u: L() }), t('pc.c.turn')].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...cs.map((c, i) => {
        const chord = Math.hypot(c.to.x - c.from.x, c.to.y - c.from.y);
        const turn = el('select', { className: 'cv-select', style: 'width:auto;min-width:4.5rem', 'aria-label': t('pc.c.turn.of', { n: i + 1 }), 'data-pc-turn': i }, el('option', { value: '-1' }, t('pc.right')), el('option', { value: '1' }, t('pc.left')));
        turn.value = c.kind === 'curve' ? String(c.turn) : '-1';
        const long = c.kind === 'curve' && c.delta > Math.PI + 1e-9;   // a curve of more than 180° (a cul-de-sac's bulb) stays the long way round
        const setR = (R, dir) => edit(p.id, t('pc.undo.curve'), (q) => { if (q.members) return; if (R === null) delete q.pts[i].b; else q.pts[i].b = bulgeOf(chord, R, dir, long); });
        const rIn = ctx.numInput(c.kind === 'curve' ? fixed(c.R, 2).replace(/,/g, '') : '', (v) => {
          const s = String(v).trim();
          if (s === '') { setR(null); return true; }
          const R = Number(s);
          if (!(R >= chord / 2 - 1e-9) || bulgeOf(chord, R, 1, long) === null) return false;   // a radius shorter than half the chord cannot reach
          setR(Math.max(R, chord / 2), Number(turn.value)); return true;
        }, { label: t('pc.c.radius.of', { n: i + 1 }), text: true, width: '6rem' });
        turn.addEventListener('change', () => { if (c.kind === 'curve') setR(c.R, Number(turn.value)); });
        const txt = c.kind === 'line' ? bearing(c.dir) + ', ' + fixed(c.dist, 2) : 'L ' + fixed(c.L, 2) + ', Δ ' + dms((c.delta * 180) / Math.PI) + ', ' + t('pc.chord') + ' ' + bearing(c.chordDir) + ' ' + fixed(c.chord, 2);
        return el('tr', {}, el('td', {}, String(i + 1)), el('td', {}, txt), el('td', {}, rIn), el('td', {}, turn));
      })))));
    if (!p.members) out.push(el('p', { className: 'cv-note' }, t('pc.c.note')));
    // the legal description
    const legal = legalDescription(p, { units: U(), pob: p.pob || null });
    const ta = el('textarea', { className: 'cv-input cv-legal', id: 'cv-pc-legal', readOnly: true, rows: 10, 'data-pc-legal': '' }, legal);
    const copy = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-copy': '', onclick: async () => {
      try { await navigator.clipboard.writeText(legal); ctx.say(t('pc.copied')); } catch { ta.select(); ctx.say(t('pc.copy.select')); }
    } }, el('i', { className: 'bi bi-clipboard', 'aria-hidden': 'true' }), ' ', t('pc.copy'));
    const dl = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-download': '', onclick: () => ctx.download(ctx.fileStem() + ' - ' + p.name.replace(/[\\/:*?"<>|]/g, '_') + '.txt', new Blob([legal.replace(/\n/g, '\r\n') + '\r\n'], { type: 'text/plain' })) },
      el('i', { className: 'bi bi-download', 'aria-hidden': 'true' }), ' ', t('pc.download'));
    out.push(el('h3', { className: 'cv-h3' }, el('label', { for: 'cv-pc-legal' }, t('pc.legal'))), ta, el('div', { className: 'cv-actions' }, copy, dl),
      el('p', { className: 'cv-note' }, t('pc.legal.note')));
    out.push(el('div', { className: 'cv-actions' },
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-draw': '', onclick: () => ctx.tool('parcel') }, el('i', { className: 'bi bi-pentagon', 'aria-hidden': 'true' }), ' ', t('pc.draw.more')),
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-calls': '', onclick: () => openCalls() }, t('pc.calls')),
      rowButton(),
      renumberButton(),
      ...(ctx.tableButton ? [ctx.tableButton('parcels', p.id), ctx.tableButton('courses', p.id)] : [])));
    return out;
  }

  /** s-3037: the element style controls of one parcel or of all the selected ones. */
  function elementBlock(ids, shown, attr) {
    return styleControls(el, P().state, shown, [{ key: 'es', label: t('es.field'), types: OWNERSHIP }],
      (label, fn) => P().change(label, (st) => { for (const p of st.parcels) if (ids.includes(p.id)) fn(p); }), attr);
  }
  /** The two sides of a right of way as two parcels, in one undo step. */
  function addSides(made, label, element) {
    let id = null;
    P().change(label, (st) => {
      if (!st.parcels) st.parcels = [];
      for (const m of made) {
        id = P().nextId('r');
        st.parcels.push({ id, name: m.name, pts: m.pts.map((q) => ({ x: q.x, y: q.y, ...(q.b ? { b: q.b } : {}), ...(q.h ? { h: 1 } : {}) })), ...(currentStyle() !== STD ? { style: currentStyle() } : {}), ...(element?.es ? { es: element.es } : {}), ...(element?.existing ? { existing: true } : {}), ...(element?.xs ? { xs: element.xs } : {}) });
      }
    });
    ctx.select({ kind: 'parcel', id });
  }
  function add(name, pts, label, pob = null, element = null) {
    const id = P().nextId('r');
    P().change(label, (st) => { if (!st.parcels) st.parcels = []; st.parcels.push({ id, name, pts: pts.map((q) => ({ x: q.x, y: q.y, ...(q.b ? { b: q.b } : {}), ...(q.h ? { h: 1 } : {}) })), ...(pob ? { pob } : {}), ...(currentStyle() !== STD ? { style: currentStyle() } : {}), ...(element?.es ? { es: element.es } : {}), ...(element?.existing ? { existing: true } : {}), ...(element?.xs ? { xs: element.xs } : {}) }); });
    ctx.select({ kind: 'parcel', id });
    return id;
  }
  // lot numbers (MW.846): a new parcel takes the next free number of the numbering in use
  let numbering = null;   // the prefix of this session's last renumbering, as splitNumber gives it
  const newNames = (count = 1) => nextNames(list(), count, t('pc.default'), numbering);
  const nextName = () => newNames(1)[0];
  function finish(pts) {
    if (pts.length < 3) { ctx.say(t('pc.few')); return false; }
    const name = nextName();
    add(name, pts, t('pc.undo.draw'));
    ctx.say(t('pc.drawn', { name, area: areaWords(parcelArea(pts), U()) }));
    return true;
  }

  /** The deed calls dialog: start (a point number, or a northing and easting), the calls, read as you type. */
  function openCalls() {
    const id = 'cv-pc-dlg';
    const nm = el('input', { type: 'text', className: 'cv-input', id: id + '-name', value: nextName(), maxLength: 120 });
    const startPt = el('input', { type: 'text', className: 'cv-input', id: id + '-pt', maxLength: 40, placeholder: t('pc.dlg.pt.ph'), style: 'width:8rem' });
    const north = el('input', { type: 'text', className: 'cv-input', id: id + '-n', inputMode: 'decimal', style: 'width:9rem', 'aria-label': t('pc.dlg.n') });
    const east = el('input', { type: 'text', className: 'cv-input', id: id + '-e', inputMode: 'decimal', style: 'width:9rem', 'aria-label': t('pc.dlg.e') });
    const calls = el('textarea', { className: 'cv-input cv-calls', id: id + '-calls', rows: 10, spellcheck: false, placeholder: 'N 0°00\'00" E 200.00\nN 90°00\'00" E 100.00\nC R 50 L 78.54 right\nS 0°00\'00" W 150.00\n…', 'data-pc-calls-text': '' });
    const report = el('div', { 'aria-live': 'polite', 'data-pc-report': '' });
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-pc-add': '', disabled: true }, t('pc.dlg.add'));
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('pc.dlg.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const row = (label, input) => [el('label', { for: input.id }, label), input];
    let state = null;
    const start = () => {
      const n = startPt.value.trim();
      if (n) { const q = P().points.find((x) => x.n === n); return q ? { x: q.x, y: q.y, from: t('pc.dlg.from.pt', { n }) } : { error: t('pc.dlg.nopt', { n }) }; }
      const y = Number(north.value), x = Number(east.value);
      if (north.value.trim() === '' && east.value.trim() === '') return { error: t('pc.dlg.nostart') };
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y, from: null } : { error: t('pc.dlg.badne') };
    };
    function update() {
      const s = start(), r = parseCalls(calls.value);
      const lines = [];
      state = null;
      if (s.error) lines.push(el('li', {}, s.error));
      for (const e of r.errors.slice(0, 20)) lines.push(el('li', {}, t('pc.dlg.line', { n: e.line }) + ' ' + e.msg));
      if (!r.calls.length && !r.errors.length) { report.replaceChildren(el('p', { className: 'cv-note' }, t('pc.dlg.help'))); go.disabled = true; return; }
      if (lines.length) { report.replaceChildren(el('div', { className: 'cv-report is-error' }, el('ul', {}, ...lines))); go.disabled = true; return; }
      const run = runCalls(s, r.calls);
      const closes = run.misclosure.dist <= 0.0005 * Math.max(1, run.length / 1000);
      const pts = closes ? run.pts.slice(0, -1) : run.pts;
      if (pts.length < 3 && !pts.some((q) => q.b)) { report.replaceChildren(el('div', { className: 'cv-report is-error' }, el('ul', {}, el('li', {}, t('pc.few'))))); go.disabled = true; return; }
      state = { pts, closes, s };
      const facts = [
        ...row(t('pc.dlg.courses'), el('span', {}, String(r.calls.length))),
        ...row(t('pc.dlg.length'), el('span', {}, fixed(run.length, 2) + ' ' + L())),
        ...row(t('pc.dlg.mis'), el('span', { 'data-pc-mis': '' }, closes ? t('pc.dlg.closes') : fixed(run.misclosure.dist, 3) + ' ' + L() + ', ' + bearing(run.misclosure.dir))),
        ...row(t('pc.dlg.prec'), el('span', { 'data-pc-prec': '' }, closes ? '—' : '1 : ' + grouped(run.precision, 0))),
        ...row(t('pc.area'), el('span', {}, areaWords(parcelArea(pts), U())))];
      report.replaceChildren(el('div', { className: 'cv-props' }, ...facts), ...(closes ? [] : [el('p', { className: 'cv-note' }, t('pc.dlg.gap'))]));
      go.disabled = false;
    }
    for (const x of [startPt, north, east, calls]) x.addEventListener('input', update);
    const dlg = el('dialog', { className: 'cv-dialog cv-pcdlg', 'aria-labelledby': id + '-h', 'data-pc-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('pc.dlg.title')), closeBtn),
        el('div', { className: 'cv-dlg-body' },
          el('div', { className: 'cv-props' }, ...row(t('pc.name'), nm), ...row(t('pc.dlg.pt'), startPt)),
          el('p', { className: 'cv-note' }, t('pc.dlg.or')),
          el('div', { className: 'cv-row' }, el('label', { for: north.id }, t('pc.dlg.n')), north, el('label', { for: east.id }, t('pc.dlg.e')), east),
          el('label', { for: calls.id, className: 'cv-block-label' }, t('pc.dlg.calls')), calls,
          report),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('pc.dlg.cancel')), go)));
    closeBtn.onclick = () => dlg.close();
    go.onclick = () => {
      if (!state) return;
      const name = nm.value.trim().slice(0, 120) || nextName();
      add(name, state.pts, t('pc.undo.calls'), state.s.from);
      dlg.close();
      ctx.say(t(state.closes ? 'pc.dlg.done' : 'pc.dlg.done.gap', { name, area: areaWords(parcelArea(state.pts), U()) }));
    };
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    update();
    dlg.showModal();
    calls.focus();
  }

  // ------------------------------------------------------------------ renumber (MW.846)
  const renumberButton = () => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-renumber': '', onclick: () => openRenumber() }, el('i', { className: 'bi bi-list-ol', 'aria-hidden': 'true' }), ' ', t('pc.ren.tb'));
  let renLast = null;   // what was typed, kept while a line is picked on the plan
  function openRenumber(kept = null) {
    if (!list().length) { ctx.say(t('pc.none')); return; }
    const ticked = kept ? kept.ticked.filter((id) => find(id)) : selectedIds();
    const inUse = prefixInUse(list(), t('pc.default'), numbering).replace(/\s+$/, '');
    const was = kept || renLast || {};
    const id = 'cv-ren';
    const input = (key, value, extra = {}) => el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', id: id + '-' + key, ['data-ren-' + key]: '', value, ...extra });
    const prefix = input('prefix', was.prefix ?? inUse, { maxLength: 100 }), first = input('first', was.first ?? '1', { inputMode: 'numeric' }), step = input('step', was.step ?? '1', { inputMode: 'numeric' });
    const scope = el('select', { className: 'cv-select', id: id + '-scope', 'data-ren-scope': '' }, ...(ticked.length ? [el('option', { value: 'ticked' }, t('pc.ren.ticked', { n: ticked.length }))] : []), el('option', { value: 'all' }, t('pc.ren.all', { n: list().length })));
    scope.value = was.scope && (was.scope !== 'ticked' || ticked.length) ? was.scope : ticked.length > 1 ? 'ticked' : 'all';
    const order = el('select', { className: 'cv-select', id: id + '-order', 'data-ren-order': '' }, ...['list', 'lr', 'line'].map((v) => el('option', { value: v }, t('pc.ren.order.' + v))));
    order.value = was.order || 'list';
    let line = kept?.line || null;
    const report = el('div', { 'aria-live': 'polite', 'data-ren-report': '' });
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-ren-go': '' }, t('pc.ren.go'));
    const pickLine = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ren-pick': '' }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }), ' ', t('pc.ren.pick'));
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('pc.dlg.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const typed = () => ({ prefix: prefix.value, first: first.value, step: step.value, scope: scope.value, order: order.value, ticked, line });
    let plan = [];
    function update() {
      const f = first.value.trim(), s = step.value.trim();
      const good = /^\d{1,9}$/.test(f) && /^\d{1,6}$/.test(s) && Number(s) > 0;
      pickLine.hidden = order.value !== 'line';
      plan = good ? renumberPlan(list(), { ids: scope.value === 'ticked' ? ticked : null, prefix: prefix.value, first: Number(f), step: Number(s), order: order.value, a: line?.a, b: line?.b }) : [];
      go.disabled = !plan.length;
      if (!good) { report.replaceChildren(el('div', { className: 'cv-report is-error' }, el('ul', {}, el('li', {}, t('pc.ren.err.num'))))); return; }
      if (order.value === 'line' && !line) { report.replaceChildren(el('p', { className: 'cv-note' }, t('pc.ren.noline'))); return; }
      if (!plan.length) { report.replaceChildren(); return; }
      const others = new Set(list().filter((p) => !plan.some((q) => q.id === p.id)).map((p) => p.name));
      const twice = plan.filter((q) => others.has(q.name)).length;
      report.replaceChildren(el('p', { className: 'cv-note', 'data-ren-preview': '' }, plan.length > 1 ? t('pc.ren.preview', { n: plan.length, a: plan[0].name, b: plan[plan.length - 1].name }) : t('pc.ren.preview.one', { a: plan[0].name })),
        ...(twice ? [el('p', { className: 'cv-note', 'data-ren-twice': '' }, t('pc.ren.twice', { n: twice }))] : []));
    }
    const lab = (text, field) => [el('label', { for: field.id }, text), field];
    const dlg = el('dialog', { className: 'cv-dialog cv-pcdlg', 'aria-labelledby': id + '-h', 'data-ren-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('pc.ren.title')), x),
        el('div', { className: 'cv-dlg-body' },
          el('div', { className: 'cv-props' }, ...lab(t('pc.ren.scope'), scope), ...lab(t('pc.ren.prefix'), prefix), ...lab(t('pc.ren.first'), first), ...lab(t('pc.ren.step'), step), ...lab(t('pc.ren.order'), order)),
          el('div', { className: 'cv-actions' }, pickLine),
          report),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('pc.dlg.cancel')), go)));
    x.onclick = () => dlg.close();
    for (const i of [prefix, first, step]) i.addEventListener('input', update);
    for (const i of [scope, order]) i.addEventListener('change', update);
    pickLine.onclick = () => {
      const keep = typed();
      dlg.close();
      ctx.armPick(t('pc.ren.pick.a'), (a) => ctx.armPick(t('pc.ren.pick.b'), (b) => openRenumber({ ...keep, line: { a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } } })));
    };
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); if (!go.disabled) go.click(); } });
    go.onclick = () => {
      update();
      if (!plan.length) return;
      const names = new Map(plan.map((q) => [q.id, q.name]));
      P().change(t('pc.undo.renumber'), (st) => { for (const p of st.parcels) if (names.has(p.id)) p.name = names.get(p.id); });
      numbering = splitNumber(lotLabel(prefix.value, 1)).prefix;
      renLast = { prefix: prefix.value, order: order.value === 'line' ? 'list' : order.value, step: step.value };
      dlg.close();
      ctx.say(t('pc.ren.done', { n: plan.length }));
    };
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    update();
    dlg.showModal();
    prefix.focus();
  }

  const rowButton = () => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-row': '', onclick: () => openRow() }, el('i', { className: 'bi bi-sign-merge-right', 'aria-hidden': 'true' }), ' ', t('pc.row.tb'));

  // ------------------------------------------------------------------ a right of way along an alignment
  let rowPanel = null;   // { dlg, close(), recompute() }
  let preview = null;    // the outline being typed: parcel corners
  const redraw = () => ctx.redraw?.();
  const freeName = (base) => { const used = new Set(list().map((p) => p.name)); let name = base.slice(0, 110), n = 2; while (used.has(name)) name = base.slice(0, 110) + ' ' + n++; return name; };
  function openRow() {
    const als = () => (P().state.alignments || []).filter((a) => P().alignment(a).ok);
    if (rowPanel) { rowPanel.focus(); return; }
    if (!als().length) { ctx.say(t('pc.row.noal')); return; }
    const sel = ctx.selected?.();
    const first = als().find((a) => sel?.kind === 'alignment' && a.id === sel.id) || als()[0];
    const id = 'cv-row';
    const alIn = el('select', { className: 'cv-select', id: id + '-al', 'data-row-al': '' });
    const fill = (keep) => { alIn.replaceChildren(...[...als()].sort((x, y) => (y.id === first.id) - (x.id === first.id)).map((a) => el('option', { value: a.id }, a.name))); if (als().some((a) => a.id === keep)) alIn.value = keep; };
    fill(first.id);
    const box = (key, extra = {}) => el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', id: id + '-' + key, ['data-row-' + key]: '', style: 'width:100%', ...extra });
    const wl = box('left', { inputMode: 'decimal' }), wr = box('right', { inputMode: 'decimal' }), s0 = box('sta0'), s1 = box('sta1'), tol = box('tol', { inputMode: 'decimal', value: String(ROW_TOL) });
    const report = el('div', { 'aria-live': 'polite', 'data-row-report': '' });
    const make = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-row-make': '', disabled: true }, t('pc.row.make'));
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('pc.dlg.close'), 'data-row-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const lab = (text, input) => el('label', { for: input.id, style: 'display:grid;gap:.2rem;margin:0' }, el('span', {}, text), input);
    const pair = (a, b) => el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:.5rem' }, a, b);
    const typed = { left: false, right: false };
    const mirror = (from, to, key, other) => from.addEventListener('input', () => { typed[key] = from.value.trim() !== ''; if (!typed[other]) to.value = from.value; });
    mirror(wl, wr, 'left', 'right');
    mirror(wr, wl, 'right', 'left');
    let result = null;
    const element = { xs: 'rw' };   // s-3037: what the right of way parcel takes (s-3194: its lines show as R/W in cross sections)
    // s-3194: widths that change along the alignment (a station and offset table a side), the ends left open, a parcel a side
    const table = (key, label) => el('textarea', { className: 'cv-input', id: id + '-' + key + '-t', rows: 4, spellcheck: false, ['data-row-' + key + '-table']: '', style: 'width:100%', placeholder: '10+00 30\n12+00 30\n12+50 45 straight', 'aria-label': label });
    const tl = table('left', t('pc.row.left.table')), tr = table('right', t('pc.row.right.table'));
    const tick = (key) => el('input', { type: 'checkbox', id: id + '-' + key, ['data-row-' + key]: '' });
    const openBox = tick('open'), splitBox = tick('split');
    const check = (box, text) => el('label', { className: 'cv-check', for: box.id }, box, ' ', text);
    const vary = el('details', { 'data-row-vary': '' }, el('summary', {}, t('pc.row.vary')), el('div', { style: 'display:grid;gap:.5rem;margin-top:.4rem' },
      pair(lab(t('pc.row.left.table'), tl), lab(t('pc.row.right.table'), tr)), el('p', { className: 'cv-note' }, t('pc.row.vary.note'))));
    const rowStyle = elementSelect(el, elementStylesOf(P().state), OWNERSHIP, '', (v) => putStyle(element, 'es', v), { 'data-row-es': '' });
    const rowExisting = existingBox(el, false, (on) => putStyle(element, 'existing', on), { 'data-row-existing': '' });
    const sta = (v) => formatStation(v, U());
    const num = (v) => fixed(v, 2) + ' ' + L();
    const bad = (input, on) => { if (on) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
    const why = (r) => {
      if (r.code === 'radius') return t(r.side === 'left' ? 'pc.row.err.radius.left' : 'pc.row.err.radius.right', { width: num(r.width), radius: num(r.radius), sta: sta(r.sta) });
      if (r.code === 'tight') return t(r.side === 'left' ? 'pc.row.err.tight.left' : 'pc.row.err.tight.right', { sta: sta(r.sta) });
      if (r.code === 'kink') return t('pc.row.err.kink', { sta: sta(r.sta) });
      if (r.code === 'range') return t('pc.row.err.range', { a: sta(r.start), b: sta(r.end) });
      if (r.code === 'corners') return t('pc.row.err.corners', { max: grouped(MAX_CORNERS, 0) });
      return t('pc.row.err.' + r.code);
    };
    /** What the boxes make → { r } (rightOfWay's answer), { wait: true } while a width is missing, or { error }. */
    function compute() {
      const a = als().find((q) => q.id === alIn.value);
      if (!a) return { error: t('pc.row.err.alignment') };
      const al = P().alignment(a);
      s0.placeholder = sta(al.start); s1.placeholder = sta(al.end);
      const widths = [wl, wr].map((i) => (i.value.trim() === '' ? null : readLength(i.value, U())));
      widths.forEach((w, k) => bad([wl, wr][k], w && !(w.ok && w.value >= 0)));
      const tables = [tl, tr].map((i) => parseOffsets(i.value, U()));
      tables.forEach((r, k) => bad([tl, tr][k], !r.ok));
      const stas = [s0, s1].map((i) => readStation(i.value, U()));
      stas.forEach((v, k) => bad([s0, s1][k], v === undefined));
      const tv = tol.value.trim() === '' ? { ok: true, value: ROW_TOL } : readLength(tol.value, U());
      bad(tol, !(tv.ok && tv.value > 0));
      const badRow = tables.findIndex((r) => !r.ok);
      if (badRow >= 0) return { error: t(badRow ? 'pc.row.err.table.right' : 'pc.row.err.table.left', { n: tables[badRow].line }) };
      const used = widths.map((w, k) => !tables[k].list.length);   // a side with a table needs no width box
      if (widths.some((w, k) => used[k] && w === null)) return { wait: true };
      if (widths.some((w, k) => used[k] && !(w.ok && w.value >= 0))) return { error: t('pc.row.err.width') };
      if (stas.includes(undefined)) return { error: t('pc.row.err.sta') };
      if (!(tv.ok && tv.value > 0)) return { error: t('pc.row.err.tol') };
      const side = (k) => ({ width: widths[k]?.ok ? widths[k].value : 0, list: tables[k].list });
      const varied = tables.some((r) => r.list.length) || openBox.checked || splitBox.checked;
      const v = varyingRow(al, { left: side(0), right: side(1), sta0: stas[0], sta1: stas[1], tol: tv.value, open: openBox.checked, split: splitBox.checked });
      if (!varied) {   // one width a side, closed: the outline rightOfWay() makes (with its notes on spirals)
        const r = rightOfWay(al, { left: widths[0].value, right: widths[1].value, sta0: stas[0], sta1: stas[1], tol: tv.value });
        return r.ok ? { r: { ...r, parts: [{ side: 'both', pts: r.pts, area: r.area }], ...(v.ok ? { leftArea: v.leftArea, rightArea: v.rightArea } : {}) }, a } : { error: why(r) };
      }
      return v.ok ? { r: { ...v, spirals: [] }, a } : { error: why(v) };
    }
    function recompute() {
      const c = compute();
      result = c.r ? c : null;
      preview = result ? result.r.parts.map((p) => p.pts) : null;
      make.disabled = !result;
      if (c.wait) report.replaceChildren(el('p', { className: 'cv-note' }, t('pc.row.wait')));
      else if (c.error) report.replaceChildren(el('div', { className: 'cv-report is-error' }, el('ul', {}, el('li', { 'data-row-error': '' }, c.error))));
      else {
        const r = c.r;
        report.replaceChildren(el('div', { className: 'cv-props' },
          el('span', { className: 'k' }, t('pc.area')), el('span', { className: 'v', 'data-row-area': '' }, areaWords(r.area, U())),
          ...(r.leftArea !== undefined ? [el('span', { className: 'k' }, t('pc.row.area.left')), el('span', { className: 'v', 'data-row-area-left': '' }, areaWords(r.leftArea, U())),
            el('span', { className: 'k' }, t('pc.row.area.right')), el('span', { className: 'v', 'data-row-area-right': '' }, areaWords(r.rightArea, U()))] : []),
          el('span', { className: 'k' }, t('pc.row.stations')), el('span', { className: 'v', 'data-row-stations': '' }, t('pc.row.stations.v', { a: sta(r.sta0), b: sta(r.sta1) })),
          el('span', { className: 'k' }, t('pc.row.courses')), el('span', { className: 'v', 'data-row-courses': '' }, grouped(r.parts.reduce((m, p) => m + p.pts.length, 0), 0))),
        ...r.spirals.map((s) => el('p', { className: 'cv-note', 'data-row-spiral': '' }, t('pc.row.spiral', { sta: sta(s.sta), left: grouped(s.left, 0), right: grouped(s.right, 0) }))));
      }
      redraw();
    }
    const dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id + '-h', 'data-row-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(24rem,calc(100vw - 2rem));inset:7rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('pc.row.title')), x),
        el('div', { className: 'cv-dlg-body', style: 'display:grid;gap:.5rem' },
          lab(t('pc.row.al'), alIn),
          pair(lab(t('pc.row.left', { u: L() }), wl), lab(t('pc.row.right', { u: L() }), wr)),
          pair(lab(t('pc.row.sta0'), s0), lab(t('pc.row.sta1'), s1)),
          lab(t('pc.row.tol', { u: L() }), tol),
          vary, check(openBox, t('pc.row.open')), check(splitBox, t('pc.row.split')),
          rowExisting, styleField(el, t('es.field'), rowStyle),
          report,
          el('p', { className: 'cv-note', 'data-row-note': '' }, t('pc.row.note')),
          el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-row-cancel': '', onclick: () => close() }, t('pc.dlg.cancel')), make))));
    let heard = null, off = null, fp = null;
    const hear = () => { if (heard !== P()) listen(); const keep = alIn.value; if (!als().length) { close(); return; } fill(keep); recompute(); };
    const listen = () => { off?.(); heard = P(); off = heard.on?.(hear) || null; };
    function close() {
      if (!rowPanel) return;
      fp?.destroy(); off?.(); dlg.remove(); rowPanel = null; preview = null;
      redraw(); ctx.refocus();
    }
    function accept() {
      if (heard !== P()) listen();
      recompute();   // what is in the boxes now, on the alignment as it is now
      if (!result) return;
      const { r, a } = result, name = freeName(a.name);
      close();
      if (r.parts.length === 1 && r.parts[0].side === 'both') add(name, r.parts[0].pts, t('pc.row.undo'), null, element);
      else addSides(r.parts.map((p) => ({ name: freeName(t(p.side === 'left' ? 'pc.row.name.left' : 'pc.row.name.right', { name })), pts: p.pts })), t('pc.row.undo'), element);
      ctx.say(t('pc.row.done', { name, area: areaWords(r.area, U()) }), { untilChange: true });
    }
    x.onclick = () => close();
    make.onclick = () => accept();
    for (const i of [wl, wr, s0, s1, tol, tl, tr]) i.addEventListener('input', recompute);
    for (const i of [openBox, splitBox]) i.addEventListener('change', recompute);
    alIn.addEventListener('change', recompute);
    dlg.addEventListener('keydown', (e) => {
      e.stopPropagation();   // the plan's own keys stay out of the boxes
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); accept(); }
    });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-row-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('cp.dock.left'), right: t('cp.dock.right'), float: t('cp.dock.float') } });
    rowPanel = { close, focus: () => wl.focus() };
    recompute();
    wl.focus();
  }
  function rowOverlay(c2d, S, C) {
    if (!preview) return;
    c2d.save();
    for (const ring of preview) {
      const q = flattenOutline(ring, U() === 'm' ? 0.02 : 0.05);
      c2d.beginPath();
      q.forEach((p, i) => { const s = S(p.x, p.y); i ? c2d.lineTo(s.x, s.y) : c2d.moveTo(s.x, s.y); });
      c2d.closePath();
      c2d.fillStyle = C.action; c2d.globalAlpha = 0.12; c2d.fill();
      // the sides that will be drawn (an open end or a hidden center side has no line)
      c2d.globalAlpha = 1; c2d.strokeStyle = C.action; c2d.lineWidth = 2; c2d.setLineDash([8, 5]);
      ring.forEach((p, i) => {
        if (p.h) return;
        const next = ring[(i + 1) % ring.length], run = p.b ? flattenOutline([p, { x: next.x, y: next.y }], U() === 'm' ? 0.02 : 0.05).slice(0, -1) : [p];
        c2d.beginPath();
        [...run, next].forEach((v, k) => { const s = S(v.x, v.y); k ? c2d.lineTo(s.x, s.y) : c2d.moveTo(s.x, s.y); });
        c2d.stroke();
      });
    }
    c2d.restore();
  }

  // ------------------------------------------------------------------ corners, sides, joined parcels (0.16 MW.1061)
  const wordsOf = (r, extra = {}) => t('pc.edit.err.' + r.why, { max: grouped(MAX_CORNERS, 0), ...extra });
  /** The edited parcel put in place of the old one: one undo step. */
  function replaceParcel(id, parcel, label) {
    P().change(label, (st) => { const i = st.parcels.findIndex((x) => x.id === id); if (i >= 0) st.parcels[i] = { ...parcel, id }; });
  }
  function doEdit(kind, id, spec) {
    const p = find(id);
    if (!p) return false;
    const r = kind === 'add' ? addCorner(p, spec.side, spec.at) : kind === 'corner' ? removeCorner(p, spec.i) : removeSide(p, spec.side);
    if (!r.ok) { ctx.say(wordsOf(r), { untilChange: true }); return false; }
    replaceParcel(id, r.parcel, t('pc.edit.undo.' + (kind === 'add' ? 'add' : kind === 'corner' ? 'rmcorner' : 'rmside')));
    ctx.select({ kind: 'parcel', id });
    ctx.say(t('pc.edit.done.' + (kind === 'add' ? 'add' : kind === 'corner' ? 'rmcorner' : 'rmside'), { name: p.name, n: r.parcel.pts.length }) + (r.pobMoved ? ' ' + t('pc.edit.pob') : ''), { untilChange: true });
    return true;
  }
  /** Add a corner on the side nearest to `w`: `dist` (a length from the side's first corner) when given, else where `w` is. */
  const addAt = (id, w, dist = null) => { const p = find(id), n = p && nearestSide(p.pts, w); return n ? doEdit('add', id, { side: n.side, at: dist === null ? { x: w.x, y: w.y } : dist }) : false; };
  const cornerAt = (id, w) => { const p = find(id), n = p && nearestCorner(p.pts, w); return n ? doEdit('corner', id, { i: n.i }) : false; };
  const sideAt = (id, w) => { const p = find(id), n = p && nearestSide(p.pts, w); return n ? doEdit('side', id, { side: n.side }) : false; };

  /** The panel's buttons: each asks for a click on the plan (Add a corner takes a typed distance first). */
  function editBlock(p) {
    if (p.members) return [el('p', { className: 'cv-note', 'data-pc-joined-note': '' }, t('pc.join.note')),
      el('ul', { className: 'cv-plainlist', 'data-pc-members': '' }, ...p.members.map((m) => el('li', {}, m.name + ' ' + areaWords(parcelArea(m.pts), U())))),
      el('div', { className: 'cv-actions' }, apartButton(p.id))];
    const dist = el('input', { type: 'text', className: 'cv-input', id: 'cv-pc-dist', inputMode: 'decimal', autocomplete: 'off', style: 'width:6rem', 'data-pc-dist': '' });
    const btn = (attr, icon, label, run) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', [attr]: '', onclick: run }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    return [el('h3', { className: 'cv-h3' }, t('pc.edit.head')),
      el('div', { className: 'cv-props' }, ...ctx.row(t('pc.edit.dist', { u: L() }), dist, 'cv-pc-dist')),
      el('div', { className: 'cv-actions' },
        btn('data-pc-addcorner', 'bi-plus-circle', t('pc.edit.add'), () => {
          const typed = dist.value.trim();
          let d = null;
          if (typed !== '') { const v = readLength(typed, U()); if (!(v.ok && v.value > 0)) { ctx.say(t('pc.edit.err.at'), { untilChange: true }); return; } d = v.value; }
          ctx.armPick(t('pc.edit.pick.side'), (w) => addAt(p.id, w, d));
        }),
        btn('data-pc-rmcorner', 'bi-dash-circle', t('pc.edit.rmcorner'), () => ctx.armPick(t('pc.edit.pick.corner'), (w) => cornerAt(p.id, w))),
        btn('data-pc-rmside', 'bi-slash-circle', t('pc.edit.rmside'), () => ctx.armPick(t('pc.edit.pick.rmside'), (w) => sideAt(p.id, w)))),
      el('p', { className: 'cv-note' }, t('pc.edit.note'))];
  }
  const joinButton = (ids) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-join': '', onclick: () => joinSelected(ids) }, el('i', { className: 'bi bi-union', 'aria-hidden': 'true' }), ' ', t('pc.join'));
  const apartButton = (id) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pc-apart': '', onclick: () => apart(id) }, el('i', { className: 'bi bi-intersect', 'aria-hidden': 'true' }), ' ', t('pc.apart'));
  function joinSelected(ids) {
    const ps = ids.map(find).filter(Boolean);
    const r = joinParcels(ps);
    if (!r.ok) { ctx.say(t('pc.join.err.' + r.why, { max: grouped(MAX_MEMBERS, 0) }), { untilChange: true }); return false; }
    const id = P().nextId('r'), gone = new Set(ids), at = Math.min(...ps.map((p) => list().indexOf(p)));
    const joined = { ...r.parcel, id };
    P().change(t('pc.join.undo'), (st) => {
      const first = st.parcels[at];
      st.parcels = st.parcels.filter((x) => !gone.has(x.id) || x === first);
      st.parcels[st.parcels.indexOf(first)] = joined;
    });
    ctx.select({ kind: 'parcel', id });
    ctx.say(t('pc.join.done', { name: joined.name, n: joined.members.length, area: areaWords(parcelArea(joined.pts), U()) }), { untilChange: true });
    return true;
  }
  function apart(id) {
    const p = find(id), r = p && takeApart(p);
    if (!r?.ok) return false;
    const ids = r.parcels.map((m) => m.id);
    P().change(t('pc.apart.undo'), (st) => { const i = st.parcels.findIndex((x) => x.id === id); if (i >= 0) st.parcels.splice(i, 1, ...r.parcels); });
    ctx.select({ kind: 'parcel', id: ids[0], ...(ids.length > 1 ? { more: ids.slice(1) } : {}) });
    ctx.say(t('pc.apart.done', { name: p.name, n: ids.length }), { untilChange: true });
    return true;
  }
  /** The right-click menu: on a corner (Remove this corner) or on a side (Add a corner here, Remove this side) of a parcel; `tol` = how near, in plan units. */
  let menuEl = null;
  function closeMenu() { menuEl?.remove(); menuEl = null; }
  function menu(w, tol, x, y) {
    closeMenu();
    const sel = selectedIds()[0];
    const order = [...(sel ? [find(sel)] : []), ...list().slice().reverse()].filter(Boolean);
    for (const p of order) {
      const c = nearestCorner(p.pts, w), sd = nearestSide(p.pts, w);
      const onCorner = c && c.dist <= tol, onSide = sd && sd.dist <= tol;
      if (!onCorner && !onSide) continue;
      if (sel !== p.id) ctx.select({ kind: 'parcel', id: p.id });
      const item = (attr, icon, label, run, off = null) => el('button', { type: 'button', role: 'menuitem', className: 'cv-tn-item', [attr]: '', disabled: !!off, title: off || null, onclick: () => { closeMenu(); run(); ctx.refocus?.(); } }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), el('span', {}, label));
      const off = p.members ? t('pc.edit.err.joined') : null;
      const items = p.members ? [item('data-pc-m-apart', 'bi-intersect', t('pc.apart'), () => apart(p.id))]
        : onCorner ? [item('data-pc-m-rmcorner', 'bi-dash-circle', t('pc.edit.rmcorner.this'), () => doEdit('corner', p.id, { i: c.i }), off)]
          : [item('data-pc-m-add', 'bi-plus-circle', t('pc.edit.add.at'), () => doEdit('add', p.id, { side: sd.side, at: { x: w.x, y: w.y } }), off),
            item('data-pc-m-rmside', 'bi-slash-circle', t('pc.edit.rmside.this'), () => doEdit('side', p.id, { side: sd.side }), off)];
      menuEl = el('div', { className: 'cv-tn-popup cv-pc-menu', role: 'menu', 'aria-label': t('pc.edit.menu'), 'data-pc-menu': '', style: `left:${Math.max(4, Math.min(x, innerWidth - 250))}px;top:${Math.max(4, Math.min(y, innerHeight - 110))}px` }, ...items);
      menuEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); ctx.refocus?.(); } });
      ctx.root.append(menuEl);
      menuEl.querySelector('button:not(:disabled)')?.focus();
      const away = (e) => { if (menuEl && !menuEl.contains(e.target)) { closeMenu(); removeEventListener('pointerdown', away, true); } };
      setTimeout(() => addEventListener('pointerdown', away, true), 0);
      return true;
    }
    return false;
  }

  function pick(w) {
    for (const p of list().slice().reverse()) if (inParcel(p.pts, w.x, w.y)) return { kind: 'parcel', id: p.id };
    return null;
  }
  function remove(id) {
    const p = find(id);
    if (!p) return false;
    const many = selectedIds();
    const gone = new Set(many.includes(id) ? many : [id]);
    P().change(t('pc.undo.delete'), (st) => { st.parcels = st.parcels.filter((x) => !gone.has(x.id)); });
    ctx.say(gone.size > 1 ? t('pcs.deleted.many', { n: gone.size }) : t('pc.deleted', { name: p.name }));
    return true;
  }
  function overlay(c2d, S, C, sel) {
    rowOverlay(c2d, S, C);
    if (sel?.kind !== 'parcel') return;
    for (const id of [sel.id, ...(sel.more || [])]) { const p = find(id); if (p) highlight(c2d, S, C, p); }
  }
  function highlight(c2d, S, C, p) {
    c2d.save();
    c2d.strokeStyle = C.action; c2d.lineWidth = 3; c2d.globalAlpha = 0.5;
    for (const it of parcelLabels(p, { units: U(), unitPerMm: 1 })) {
      if (it.layer !== 'V-PROP') continue;
      c2d.beginPath();
      if (it.kind === 'poly') it.pts.forEach((q, i) => { const s = S(q.x, q.y); i ? c2d.lineTo(s.x, s.y) : c2d.moveTo(s.x, s.y); });
      else { const n = 48; for (let k = 0; k <= n; k++) { let a1 = it.a1; while (a1 < it.a0) a1 += Math.PI * 2; const a = it.a0 + ((a1 - it.a0) * k) / n, s = S(it.c.x + it.r * Math.cos(a), it.c.y + it.r * Math.sin(a)); k ? c2d.lineTo(s.x, s.y) : c2d.moveTo(s.x, s.y); } }
      c2d.stroke();
    }
    c2d.globalAlpha = 1;
    const s0 = S(p.pts[0].x, p.pts[0].y);
    c2d.fillStyle = C.action; c2d.beginPath(); c2d.arc(s0.x, s0.y, 5, 0, Math.PI * 2); c2d.fill();   // the point of beginning
    c2d.restore();
  }
  /** The plan's items in the parcels' styles; `output` = for a plot or an export. */
  function sceneItems(mm, output = false) {
    const r = styledParcels(list(), styles(), { units: U(), unitPerMm: 1 / mm });
    if (output) outReport = r.report;
    else {
      report = r.report;
      for (const n of ctx.root.querySelectorAll('[data-pcs-note]')) { const text = noteText(report.get(n.dataset.pcsNote)); n.textContent = text; n.hidden = !text; }
    }
    return r.items;
  }
  /** What the last plot or export had to widen, in words ('' when nothing). */
  function hatchNote() {
    const n = [...outReport.values()].filter((r) => r.factor > 1.0001).length;
    return n ? t('pcs.capped.out', { n, max: grouped(MAX_HATCH, 0) }) : '';
  }
  /** A parcel from elsewhere (the traverse dialog): one step, selected, said. */
  function addParcel(name, pts, pob = null, element = null) {
    const nm = namesAfter(list(), name + ' ', 1)[0];
    add(nm, pts, t('pc.undo.traverse'), pob, element);
    ctx.say(t('pc.drawn', { name: nm, area: areaWords(parcelArea(pts), U()) }));
  }
  return { block, props, multiProps, selectedIds, toggle, finish, pick, overlay, sceneItems, hatchNote, remove, find, openCalls, addParcel, openRow, openRenumber, newNames, menu, doEdit, joinSelected, apart };
}

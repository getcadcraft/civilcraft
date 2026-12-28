/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plan-tables-ui.js — the tables on the plan in the app: the Add dialog (which parcels or points), placing by a click, the scene
 * items (so the plan, the PDF plot and DWG/DXF have them), picking, the selected frame, dragging, Properties and Delete. The
 * record and the layout are plan-tables.js's. Every change is one undo step.
 *
 *   createPlanTables(ctx) → { command(c), openAdd(kind, parcelId), button(kind, parcelId), sceneItems(mm), boxes(mm), hit(w),
 *                             find(id), props(rec), remove(id), overlay(c2d, S, C, sel), drag: { start, move, end, cancel } }
 *   ctx = { root, el, project: () => Project, units, numInput, row, say, select(sel), selected(), picked: () => Set, refocus(),
 *           armPick(label, cb), mmPerUnit(), redraw() }
 */

import { t } from './i18n.js';
import { num } from './ui-util.js';
import { COLUMNS, DEF_ROWS, MAX_ROWS, MAX_TABLES, SHAPES, cleanPlanTable, columnLabel, tableData, layoutPlanTable, shapeOf } from './plan-tables.js';
import { parseRanges } from './point-groups.js';

const CMD = { 'table-parcels': 'parcels', 'table-courses': 'courses', 'table-points': 'points' };

export function createPlanTables(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const list = () => P().state.planTables || [];
  const find = (id) => list().find((x) => x.id === id);
  let dragging = null;
  const cache = new Map();   // id → { key, data, unitPerMm, x, y, layout }

  /** A point table is read again only when the points, the groups or the table itself change; parcel tables follow a corner as it moves. */
  function laid(rec, unitPerMm) {
    const st = P().state, T = P().pointTable;
    const key = rec.kind === 'points' ? JSON.stringify([T.version, T.length, P().pointsVersion, rec.cols, rec.rows, rec.source, st.pointGroups || [], ctx.units(), shapeOf(st, rec.source.shape)]) : null;
    let c = cache.get(rec.id);
    if (!c || c.project !== P() || key === null || c.key !== key) c = { project: P(), key, data: tableData(rec, { state: st, pointTable: T, units: ctx.units() }) };
    if (!c.layout || c.unitPerMm !== unitPerMm || c.x !== rec.x || c.y !== rec.y || c.mm !== rec.mm) Object.assign(c, { unitPerMm, x: rec.x, y: rec.y, mm: rec.mm, layout: layoutPlanTable(rec, c.data, unitPerMm) });
    cache.set(rec.id, c);
    return c.layout;
  }
  const sceneItems = (mm) => (P().state.display.textLabels === false ? [] : list().flatMap((r) => laid(r, 1 / mm).items));
  const boxes = (mm) => list().map((r) => { const l = laid(r, 1 / mm); return { id: r.id, box: l.box, w: l.w, h: l.h }; });
  function hit(w) {
    if (P().state.display.textLabels === false) return null;
    const mm = ctx.mmPerUnit();
    for (const r of list().slice().reverse()) {
      const b = laid(r, 1 / mm).box;
      if (w.x >= b.minX && w.x <= b.maxX && w.y >= b.minY && w.y <= b.maxY) return { kind: 'ptable', id: r.id };
    }
    return null;
  }

  function edit(id, label, fn) {
    P().change(label, (st) => { const r = st.planTables.find((x) => x.id === id); if (r) fn(r); });
  }
  function add(spec, at) {
    if (list().length >= MAX_TABLES) { ctx.say(t('ptb.full', { n: MAX_TABLES })); return null; }
    const id = P().nextId('tb');
    const rec = cleanPlanTable({ ...spec, id, x: at.x, y: at.y });
    if (!rec) return null;
    P().change(t('ptb.undo.add'), (st) => { if (!st.planTables) st.planTables = []; st.planTables.push(rec); });
    ctx.select({ kind: 'ptable', id });
    ctx.say(t('ptb.added'));
    return id;
  }
  function remove(id) {
    if (!find(id)) return false;
    P().change(t('ptb.undo.delete'), (st) => { st.planTables = st.planTables.filter((x) => x.id !== id); });
    cache.delete(id);
    ctx.say(t('ptb.deleted'));
    return true;
  }

  /** The Add dialog, then one click on the plan for the top left corner. */
  function openAdd(kind, parcelId = null) {
    const st = P().state, parcels = st.parcels || [], groups = st.pointGroups || [], picked = ctx.picked();
    if (kind !== 'points' && !parcels.length) { ctx.say(t('ptb.no.parcels')); return; }
    const sel = ctx.selected(), shape = kind === 'points' && SHAPES[sel?.kind] ? shapeOf(st, sel) : null;
    if (kind === 'points' && !P().pointTable.length && !shape) { ctx.say(t('cv.pts.none')); return; }
    const selParcel = parcelId || (sel?.kind === 'parcel' ? sel.id : null);
    const id = 'cv-ptb';
    const body = [];
    const radio = (name, value, label, checked, disabled = false) => {
      const i = el('input', { type: 'radio', name: id + '-' + name, id: id + '-' + name + '-' + value, value, checked, disabled });
      return el('div', { className: 'cv-check' }, i, ' ', el('label', { for: i.id }, label));
    };
    const chosen = () => dlg.querySelector('input[name="' + id + '-src"]:checked')?.value;
    let spec;
    if (kind === 'parcels') {
      const boxesList = parcels.slice(0, MAX_ROWS).map((p) => {
        const i = el('input', { type: 'checkbox', id: id + '-p-' + p.id, value: p.id, checked: p.id === selParcel, 'data-ptb-parcel': p.id });
        return el('li', {}, i, ' ', el('label', { for: i.id }, p.name));
      });
      body.push(radio('src', 'all', t('ptb.src.parcels.all'), !selParcel), radio('src', 'some', t('ptb.src.parcels.some'), !!selParcel),
        el('ul', { className: 'cv-plainlist', style: 'max-height:12rem;overflow:auto', 'data-ptb-parcels': '' }, ...boxesList));
      spec = () => {
        if (chosen() === 'all') return { kind, source: { ids: null } };
        const ids = [...dlg.querySelectorAll('[data-ptb-parcel]:checked')].map((i) => i.value);
        if (!ids.length) { ctx.say(t('ptb.none.chosen')); return null; }
        return { kind, source: { ids } };
      };
    } else if (kind === 'courses') {
      const s = el('select', { className: 'cv-select', id: id + '-parcel', 'data-ptb-of': '' }, ...parcels.map((p) => el('option', { value: p.id }, p.name)));
      if (selParcel) s.value = selParcel;
      body.push(el('div', { className: 'cv-row' }, el('label', { for: s.id }, t('ptb.of')), s));
      spec = () => ({ kind, source: { parcel: s.value } });
    } else {
      const gs = el('select', { className: 'cv-select', id: id + '-group', 'aria-label': t('ptb.src.points.group'), 'data-ptb-group': '' }, ...groups.map((g) => el('option', { value: g.id }, g.name)));
      const per = el('input', { type: 'text', className: 'cv-input', id: id + '-rows', inputMode: 'numeric', value: String(DEF_ROWS), style: 'width:6rem', 'data-ptb-rows': '' });
      const nums = el('input', { type: 'text', className: 'cv-input', id: id + '-nums', autocomplete: 'off', placeholder: '1-8, 12', 'aria-label': t('ptb.src.points.numbers'), 'data-ptb-numbers': '' });
      const T = P().pointTable;
      body.push(radio('src', 'all', t('ptb.src.points.all'), !picked.size && !shape, !T.length),
        radio('src', 'group', t('ptb.src.points.group'), false, !groups.length),
        ...(groups.length ? [el('div', { className: 'cv-row' }, gs)] : []),
        radio('src', 'sel', t('ptb.src.points.sel', { n: picked.size, count: num(picked.size) }), !!picked.size, !picked.size),
        radio('src', 'numbers', t('ptb.src.points.numbers'), false, !T.length),
        el('div', { className: 'cv-row' }, nums),
        ...(shape ? [radio('src', 'shape', t('ptb.src.points.shape', { name: shape.name }), !picked.size)] : []),
        el('div', { className: 'cv-row' }, el('label', { for: per.id }, t('ptb.rows')), per),
        el('p', { className: 'cv-note' }, t('ptb.cap', { count: num(MAX_ROWS) })));
      gs.addEventListener('change', () => { dlg.querySelector('#' + id + '-src-group').checked = true; });
      nums.addEventListener('input', () => { dlg.querySelector('#' + id + '-src-numbers').checked = true; nums.removeAttribute('aria-invalid'); });
      spec = () => {
        const rows = Number(per.value.trim());
        if (!(Number.isInteger(rows) && rows >= 1 && rows <= MAX_ROWS)) { per.setAttribute('aria-invalid', 'true'); ctx.say(t('ptb.rows.bad', { count: num(MAX_ROWS) })); return null; }
        const mode = chosen();
        const source = { mode };
        if (mode === 'group') source.group = gs.value;
        let names = mode === 'sel' ? [...ctx.picked()] : null;
        if (mode === 'numbers') {
          const ranges = parseRanges(nums.value);
          names = Array.isArray(ranges) ? [...T.names()].map(String).filter((n) => /^\d+$/.test(n) && ranges.some(([lo, hi]) => Number(n) >= lo && Number(n) <= hi)) : [];
          if (!names.length) { nums.setAttribute('aria-invalid', 'true'); ctx.say(t('ptb.numbers.bad')); return null; }
          source.mode = 'sel';
        }
        if (names) { source.names = names.slice(0, MAX_ROWS); if (names.length > MAX_ROWS) source.skipped = names.length - MAX_ROWS; }
        if (mode === 'shape') source.shape = { kind: sel.kind, id: sel.id };
        return { kind, rows, source };
      };
    }
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('ptb.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-ptb-place': '' }, t('ptb.place'));
    const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-h', 'data-ptb-dialog': kind },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('ptb.dlg.' + kind)), closeBtn),
        el('div', { className: 'cv-dlg-body' }, ...body),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('ptb.cancel')), go)));
    closeBtn.onclick = () => dlg.close();
    go.onclick = () => {
      const s = spec();
      if (!s) return;
      dlg.close();
      ctx.armPick(t('ptb.pick'), (q) => { const w = q.raw || q; add(s, { x: w.x, y: w.y }); });
    };
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    dlg.showModal();
    go.focus();
  }
  function command(c) {
    if (!CMD[c]) return false;
    openAdd(CMD[c]);
    return true;
  }
  const button = (kind, parcelId = null) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', ['data-ptb-add']: kind, onclick: () => openAdd(kind, parcelId) },
    el('i', { className: 'bi bi-table', 'aria-hidden': 'true' }), ' ', t('ptb.add.' + kind));

  function props(rec) {
    laid(rec, 1 / ctx.mmPerUnit());
    const data = cache.get(rec.id).data;
    const mm = ctx.numInput(String(rec.mm), (v) => {
      const x = Number(v);
      if (!(x >= 0.5 && x <= 20)) { ctx.say(t('ptb.mm.bad')); return false; }
      if (x !== rec.mm) edit(rec.id, t('ptb.undo.height'), (r) => { r.mm = x; });
      return true;
    }, { label: t('ptb.mm'), id: 'cv-ptb-mm', calc: false, width: '6rem' });
    const out = [el('div', { className: 'cv-props', 'data-ptb-props': rec.id },
      ...ctx.row(t('ptb.shows'), data.title),
      ...ctx.row(t('ptb.rowcount'), num(data.rows.length)),
      ...ctx.row(t('ptb.mm'), mm, 'cv-ptb-mm'))];
    if (rec.kind === 'points') {
      const per = ctx.numInput(String(rec.rows), (v) => {
        const x = Number(v);
        if (!(Number.isInteger(x) && x >= 1 && x <= MAX_ROWS)) { ctx.say(t('ptb.rows.bad', { count: num(MAX_ROWS) })); return false; }
        if (x !== rec.rows) edit(rec.id, t('ptb.undo.rows'), (r) => { r.rows = x; });
        return true;
      }, { label: t('ptb.rows'), id: 'cv-ptb-per', calc: false, width: '6rem' });
      out[0].append(...ctx.row(t('ptb.rows'), per, 'cv-ptb-per'));
    }
    out.push(el('h3', { className: 'cv-h3' }, t('ptb.columns')), el('ul', { className: 'cv-plainlist' }, ...COLUMNS[rec.kind].map((c) => {
      const on = rec.cols.includes(c);
      const i = el('input', { type: 'checkbox', id: 'cv-ptb-col-' + c, checked: on, disabled: on && rec.cols.length === 1, 'data-ptb-col': c });
      i.addEventListener('change', () => edit(rec.id, t('ptb.undo.cols'), (r) => { r.cols = COLUMNS[r.kind].filter((x) => (x === c ? i.checked : r.cols.includes(x))); }));
      return el('li', {}, i, ' ', el('label', { for: i.id }, columnLabel(c, ctx.units())));
    })));
    if (data.note) out.push(el('p', { className: 'cv-note', 'data-ptb-note': '' }, data.note));
    out.push(el('p', { className: 'cv-note' }, t('ptb.move.note')));
    return out;
  }

  function overlay(c2d, S, C, sel) {
    const rec = sel?.kind === 'ptable' ? find(sel.id) : null;
    if (!rec) return;
    const b = laid(rec, 1 / ctx.mmPerUnit()).box;
    const dx = dragging?.id === rec.id ? dragging.dx : 0, dy = dragging?.id === rec.id ? dragging.dy : 0;
    const a = S(b.minX + dx, b.maxY + dy), z = S(b.maxX + dx, b.minY + dy);
    c2d.save();
    c2d.strokeStyle = C.action; c2d.lineWidth = 2; c2d.setLineDash(dragging ? [6, 4] : []);
    c2d.strokeRect(a.x - 3, a.y - 3, z.x - a.x + 6, z.y - a.y + 6);
    c2d.restore();
  }

  /** Dragging a selected table: only its frame follows the pointer (no table is rebuilt); the drop is one undo step. */
  const drag = {
    start(id, w) { dragging = { id, from: { x: w.x, y: w.y }, dx: 0, dy: 0 }; },
    move(w) { if (!dragging) return; dragging.dx = w.x - dragging.from.x; dragging.dy = w.y - dragging.from.y; ctx.redraw(); },
    end() {
      const d = dragging;
      dragging = null;
      if (d && (d.dx || d.dy)) edit(d.id, t('ptb.undo.move'), (r) => { r.x += d.dx; r.y += d.dy; });
    },
    cancel() { dragging = null; },
  };

  return { command, openAdd, button, sceneItems, boxes, hit, find, props, remove, overlay, drag };
}

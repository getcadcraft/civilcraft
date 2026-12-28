/* SPDX-License-Identifier: Apache-2.0 */
/**
 * offset-alignment-ui.js — the Offset alignment panel (0.13 WB.11): an alignment linked to a parent alignment by a station / offset
 * table (plan) and a station / cross-slope and / or station / elevation table (profile). The object and its rules are
 * offset-alignment.js; everything this panel changes is one undo step through project.change.
 *
 *   createOffsetAlignments(ctx) → { command(c) → handled, start(parentId?), open(), close(), list(), create(parentId, opts), remove(id), find(id),
 *                                   props(sel) (the Properties block of a selected offset alignment), browserActions(id), sceneAlignments(), profileData(id) }
 *   ctx = { root, el, project: () => Project, units, say, select({kind,id}), command(c), fit(bounds), refocus, planEl, relayout, selection(),
 *           armPick(label, cb, extra), tol(), showProfile(on, id), ask? }
 *
 * Surface › Corridors › Offset alignment (command `offset-alignment`, typed OFFSETALIGNMENT): a panel `[data-oa-explorer]` with the quick
 * create row (`[data-oa-parent]`, `[data-oa-side]`, `[data-oa-dist]`, `[data-oa-new]`; `[data-oa-lanes]` makes both edges from the corridor's
 * lane widths when the parent has a corridor), one `<details data-oa-al="<parent id>">` per alignment with its offset alignments as
 * `<details data-oa-item="<id>">`: name `[data-oa-name]`, switch `[data-oa-on]`, range `[data-oa-from]` `[data-oa-to]` `[data-oa-start]`, the
 * plan table `[data-oa-hz]` (rows `[data-oa-hzrow]`: `[data-oa-hz-sta]` `[data-oa-hz-off]` `[data-oa-hz-tr]` `[data-oa-hz-widen]` `[data-oa-hz-del]`,
 * `[data-oa-hz-add]`), the profile table `[data-oa-vt]` (rows `[data-oa-vtrow]`: `[data-oa-vt-sta]` `[data-oa-vt-kind]` `[data-oa-vt-val]`
 * `[data-oa-vt-L]` `[data-oa-vt-del]`, `[data-oa-vt-add]`), facts `[data-oa-facts]`, problems `[data-oa-problem]`, `[data-oa-profile]`, `[data-oa-zoom]`, `[data-oa-del]`.
 */

import { styleControls } from './element-styles-ui.js';
import { t } from './i18n.js';
import { fixed, formatStation } from './units.js';
import { floatPanel } from './float-panel.js';
import * as OA from './offset-alignment.js';
import { runOnAlignment } from './alignment-pick.js';
import { crosshairButton } from './target-pick-ui.js';

const r4 = (v) => (Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : '');

export function createOffsetAlignments(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let fp = null, dlg = null, off = null, heard = null, flash = null, focusId = null, draft = { side: 'R', dist: '', name: '' };
  const openIds = new Set(), openAl = new Set();
  const alOf = (id) => (P().state.alignments || []).find((a) => a.id === id) || null;
  const find = (id) => OA.findOffset(P().state, id);
  const built = (id) => { const rec = find(id); return rec ? P().offsetAlignment(rec) : null; };
  const note = (text, ok) => { flash = { text, ok: !!ok, v: P().version }; render(); };
  const parentRange = (pid) => { const a = alOf(pid), al = a && P().alignment(a); return al?.ok ? { start: al.start, end: al.end } : { start: Number(a?.start) || 0, end: null }; };
  const slopeSign = (side) => (side === 'L' ? 1 : -1);

  // ------------------------------------------------------------------ actions (each one undo step)
  function create(pid, opts = {}) {
    const a = alOf(pid);
    if (!a) return null;
    const p = P(), L = parentRange(pid);
    let id = null;
    const n = OA.offsetsOf(p.state, pid).length + 1;
    p.change(t('oa.undo.add'), (s) => { id = OA.addOffset(s, pid, (x) => p.nextId(x), { sta: L.start, ...opts, name: opts.name || t('oa.name.of', { name: a.name, n }) }); });
    if (!id) { ctx.say(t('oa.err.add')); return null; }
    openIds.add(id); openAl.add(pid); focusId = id;
    render();   // the change drew the panel before the new one was marked open
    ctx.say(t('oa.added', { name: find(id).name, parent: a.name }));
    return id;
  }
  /** "From the corridor's lane widths": both edges of the lane, at the corridor's lane width, each with the corridor's lane cross slope. */
  function fromLanes(pid) {
    const a = alOf(pid), c = a?.corridor;
    if (!c || !(c.lane > 0)) { ctx.say(t('oa.lanes.none')); return []; }
    const L = parentRange(pid), p = P(), ids = [];
    p.change(t('oa.undo.lanes'), (s) => {
      for (const side of ['L', 'R']) {
        const slope = c.laneSlope > 0 ? slopeSign(side) * c.laneSlope : 0;
        const id = OA.addOffset(s, pid, (x) => p.nextId(x), { side, distance: c.lane, sta: L.start, name: t(side === 'L' ? 'oa.eop.l' : 'oa.eop.r', { name: a.name }), ...(slope ? { vt: [{ sta: L.start, slope }] } : {}) });
        if (id) ids.push(id);
      }
    });
    ids.forEach((id) => openIds.add(id)); openAl.add(pid);
    render();
    if (ids.length) ctx.say(t('oa.lanes.done', { name: a.name, w: fixed(c.lane, 2) }));
    return ids;
  }
  function edit(label, fn) { P().change(label, (s) => { fn(s); }); }
  function remove(id) {
    const rec = find(id);
    if (!rec) return;
    const name = rec.name;
    edit(t('oa.undo.delete'), (s) => { OA.removeOffset(s, id); });
    if (focusId === id) focusId = null;
    ctx.say(t('oa.deleted', { name }));
  }
  const setHz = (id, rows) => { if (!OA.cleanHz(rows).length) { note(t('oa.err.lasthz'), false); return false; } edit(t('oa.undo.hz'), (s) => { OA.setHz(s, id, rows); }); return true; };
  const setVt = (id, rows) => { edit(t('oa.undo.vt'), (s) => { OA.setVt(s, id, rows); }); };
  const rowsHz = (id) => (find(id)?.hz || []).map((q) => ({ ...q }));
  const rowsVt = (id) => (find(id)?.vt || []).map((q) => ({ ...q }));
  function zoom(id) {
    const o = built(id), al = o?.ok ? o.toAlignment() : null, ps = al ? al.pieces() : [];
    if (!ps.length) return;
    const pts = ps.flatMap((e) => [e.p0, e.p1]), xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1);
    ctx.fit?.({ minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad });
  }
  function showInProfile(id) { ctx.select?.({ kind: 'offalign', id }); ctx.showProfile?.(true, id); }

  // ------------------------------------------------------------------ the panel
  const data = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => ['data-' + k, v]));
  const btn = (text, onclick, d = {}, icon = null) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick, ...data(d) }, icon ? el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, text);
  const xbtn = (ic, label, onclick, d = {}) => el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': label, 'data-bs-toggle': 'tooltip', 'data-bs-title': label, onclick, ...data(d) }, el('i', { className: 'bi ' + ic, 'aria-hidden': 'true' }));
  /** A number box: Enter / blur commits, Esc puts the old value back. `onset(number | null | undefined)`: undefined = not a number. `scale` shows percent for slopes. */
  function numBox(value, d, label, onset, { scale = 1, cls = 'cv-co-sta' } = {}) {
    const shown = Number.isFinite(value) ? r4(value * scale) : '';
    const b = el('input', { type: 'number', step: 'any', className: 'cv-input ' + cls, value: shown, 'aria-label': label, ...data(d) });
    b.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); b.blur(); } else if (e.key === 'Escape') { e.preventDefault(); b.value = shown; b.blur(); } });
    b.addEventListener('change', () => { const v = b.value.trim() === '' ? null : Number(b.value); onset(v === null ? null : Number.isFinite(v) ? v / scale : undefined); });
    return b;
  }
  function trSelect(value, d, label, onset) {
    const s = el('select', { className: 'cv-select', 'aria-label': label, ...data(d) }, ...OA.TRANSITIONS.map((k) => el('option', { value: k, selected: k === value }, t('oa.tr.' + k))));
    s.addEventListener('change', () => onset(s.value));
    return s;
  }
  function hzTable(rec) {
    const id = rec.id, rows = rec.hz;
    const upd = (i, patch) => { const next = rowsHz(id); next[i] = { ...next[i], ...patch }; for (const k of Object.keys(patch)) if (patch[k] === undefined || patch[k] === null || (k === 'tr' && patch[k] === 'taper') || (k === 'widen' && !(patch[k] > 0))) delete next[i][k]; setHz(id, next); };
    const body = rows.map((q, i) => el('tr', { 'data-oa-hzrow': i },
      el('td', {}, numBox(q.sta, { 'oa-hz-sta': i }, t('oa.hz.sta.label', { n: i + 1 }), (v) => { if (v === undefined || v === null) { render(); return; } upd(i, { sta: v }); })),
      el('td', {}, numBox(q.off, { 'oa-hz-off': i }, t('oa.hz.off.label', { n: i + 1 }), (v) => { if (v === undefined || v === null) { render(); return; } upd(i, { off: v }); })),
      el('td', {}, i === 0 ? el('span', { className: 'cv-note' }, '') : trSelect(q.tr || 'taper', { 'oa-hz-tr': i }, t('oa.hz.tr.label', { n: i + 1 }), (v) => upd(i, { tr: v }))),
      el('td', {}, i === 0 ? el('span', { className: 'cv-note' }, '') : numBox(q.widen || 0, { 'oa-hz-widen': i }, t('oa.hz.widen.label', { n: i + 1 }), (v) => upd(i, { widen: v === undefined ? 0 : v || 0 }))),
      el('td', {}, xbtn('bi-trash3', t('oa.row.delete', { n: i + 1 }), () => { const next = rowsHz(id); next.splice(i, 1); setHz(id, next); }, { 'oa-hz-del': i }))));
    return el('div', { className: 'cv-block' },
      el('h3', { className: 'cv-h3' }, t('oa.hz.head')), el('p', { className: 'cv-note' }, t('oa.hz.note')),
      el('table', { className: 'cv-table', 'data-oa-hz': id }, el('thead', {}, el('tr', {}, el('th', {}, t('oa.col.sta')), el('th', {}, t('oa.col.off')), el('th', {}, t('oa.col.tr')), el('th', {}, t('oa.col.widen')), el('th', {}, ''))), el('tbody', {}, ...body)),
      el('div', { className: 'cv-actions' }, btn(t('oa.row.add'), () => {
        const next = rowsHz(id), last = next[next.length - 1], L = parentRange(rec.parent);
        const sta = last ? Math.min(Number.isFinite(L.end) ? L.end : last.sta + 100, last.sta + Math.max(10, ((Number.isFinite(L.end) ? L.end : last.sta + 100) - last.sta) / 2)) : L.start;
        next.push({ sta: sta > (last ? last.sta : -Infinity) ? sta : (last ? last.sta + 10 : sta), off: last ? last.off : 0 });
        setHz(id, next);
      }, { 'oa-hz-add': id }, 'bi-plus-lg')));
  }
  function vtTable(rec) {
    const id = rec.id, rows = rec.vt || [];
    const kindOf = (q) => (Number.isFinite(q.slope) ? 'slope' : 'z');
    const upd = (i, next) => { const list = rowsVt(id); list[i] = next; setVt(id, list); };
    const body = rows.map((q, i) => {
      const kind = kindOf(q);
      const ksel = el('select', { className: 'cv-select', 'data-oa-vt-kind': i, 'aria-label': t('oa.vt.kind.label', { n: i + 1 }) }, el('option', { value: 'slope', selected: kind === 'slope' }, t('oa.vt.slope')), el('option', { value: 'z', selected: kind === 'z' }, t('oa.vt.z')));
      ksel.addEventListener('change', () => {
        if (ksel.value === 'z') {   // an elevation entry starts at what the line has there now
          const o = built(id), z = o?.ok ? o.elevationAtParent(q.sta) : null;
          upd(i, { sta: q.sta, z: z === null || z === undefined ? 0 : Math.round(z * 1e6) / 1e6 });
        } else upd(i, { sta: q.sta, slope: 0 });
      });
      return el('tr', { 'data-oa-vtrow': i },
        el('td', {}, numBox(q.sta, { 'oa-vt-sta': i }, t('oa.vt.sta.label', { n: i + 1 }), (v) => { if (v === undefined || v === null) { render(); return; } upd(i, { ...q, sta: v }); })),
        el('td', {}, ksel),
        el('td', {}, kind === 'slope'
          ? numBox(q.slope, { 'oa-vt-val': i }, t('oa.vt.slope.label', { n: i + 1 }), (v) => { if (v === undefined || v === null) { render(); return; } upd(i, { sta: q.sta, slope: v }); }, { scale: 100 })
          : numBox(q.z, { 'oa-vt-val': i }, t('oa.vt.z.label', { n: i + 1 }), (v) => { if (v === undefined || v === null) { render(); return; } upd(i, { ...q, z: v }); })),
        el('td', {}, kind === 'z' ? numBox(q.L || 0, { 'oa-vt-L': i }, t('oa.vt.l.label', { n: i + 1 }), (v) => { const n2 = { ...q }; if (v > 0) n2.L = v; else delete n2.L; upd(i, n2); }) : el('span', { className: 'cv-note' }, '')),
        el('td', {}, xbtn('bi-trash3', t('oa.row.delete', { n: i + 1 }), () => { const list = rowsVt(id); list.splice(i, 1); setVt(id, list); }, { 'oa-vt-del': i })));
    });
    return el('div', { className: 'cv-block' },
      el('h3', { className: 'cv-h3' }, t('oa.vt.head')), el('p', { className: 'cv-note' }, t('oa.vt.note')),
      rows.length ? el('table', { className: 'cv-table', 'data-oa-vt': id }, el('thead', {}, el('tr', {}, el('th', {}, t('oa.col.sta')), el('th', {}, t('oa.col.kind')), el('th', {}, t('oa.col.value')), el('th', {}, t('oa.col.l')), el('th', {}, ''))), el('tbody', {}, ...body))
        : el('p', { className: 'cv-note', 'data-oa-vt-empty': id }, t('oa.vt.none')),
      el('div', { className: 'cv-actions' },
        btn(t('oa.vt.add.slope'), () => { const o = built(id), L = parentRange(rec.parent), list = rowsVt(id), last = list[list.length - 1]; list.push({ sta: last ? last.sta + 10 : (o?.S0 ?? L.start), slope: last && Number.isFinite(last.slope) ? last.slope : 0 }); setVt(id, list); }, { 'oa-vt-add': 'slope:' + id }, 'bi-plus-lg'),
        btn(t('oa.vt.add.z'), () => {
          const o = built(id), L = parentRange(rec.parent), list = rowsVt(id), last = list[list.length - 1], sta = last ? last.sta + 10 : (o?.S0 ?? L.start), z = o?.ok ? o.elevationAtParent(sta) : null;
          list.push({ sta, z: z === null || z === undefined ? 0 : Math.round(z * 1e6) / 1e6 }); setVt(id, list);
        }, { 'oa-vt-add': 'z:' + id }, 'bi-plus-lg')));
  }
  function facts(rec, o) {
    if (!o.ok) return el('div', { className: 'cv-report is-error', 'data-oa-problem': rec.id }, ...o.errors.map((m) => el('p', {}, m)));
    const f = o.facts();
    return el('p', { className: 'cv-note', 'data-oa-facts': rec.id }, t('oa.facts', { len: fixed(f.length, 3), a: formatStation(f.start, ctx.units()), b: formatStation(f.end, ctx.units()), lo: fixed(f.minOff, 3), hi: fixed(f.maxOff, 3) }), ' ', f.hasProfile ? '' : t('oa.facts.noprofile'));
  }
  function item(rec) {
    const o = built(rec.id), all = P().state.alignments || [];
    const on = el('input', { type: 'checkbox', checked: rec.on !== false, 'data-oa-on': rec.id, 'aria-label': t('oa.on.label', { name: rec.name }) });
    on.addEventListener('change', () => { edit(t('oa.undo.on'), (s) => { OA.setOffsetOn(s, rec.id, on.checked); }); });
    const nm = el('input', { type: 'text', className: 'cv-input', value: rec.name, maxLength: 120, 'data-oa-name': rec.id, 'aria-label': t('oa.name.label') });
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); nm.blur(); } else if (e.key === 'Escape') { e.preventDefault(); nm.value = rec.name; nm.blur(); } });
    nm.addEventListener('change', () => { if (!nm.value.trim() || nm.value.trim() === rec.name) { nm.value = rec.name; return; } edit(t('oa.undo.rename'), (s) => { OA.renameOffset(s, rec.id, nm.value); }); });
    const par = el('select', { className: 'cv-select', 'data-oa-reparent': rec.id, 'aria-label': t('oa.parent.label') }, ...all.map((a) => el('option', { value: a.id, selected: a.id === rec.parent }, a.name)));
    par.addEventListener('change', () => { edit(t('oa.undo.parent'), (s) => { OA.setOffsetParent(s, rec.id, par.value); }); });
    const L = parentRange(rec.parent);
    const setRange = (k, x) => edit(t('oa.undo.range'), (s) => {
      OA.setOffsetRange(s, rec.id, { [k]: x });
      const r = OA.findOffset(s, rec.id);   // s-3311: a station entered or picked replaces a limit that was kept by a rule
      if (r?.lim && (k === 'from' || k === 'to')) { delete r.lim[k]; if (!r.lim.from && !r.lim.to) delete r.lim; }
    });
    // s-3311: From and To can be picked on the plan: the station of the parent nearest the click
    const pickAtParent = (k, label) => (ctx.armPick ? crosshairButton(el, t('sta.pick', { what: label }), () => ctx.armPick(t('sta.pick.what', { what: label }), (pt) => {
      const al = P().alignment(alOf(rec.parent)), w = Number.isFinite(pt.x) ? pt : pt.raw, q = al?.ok && al.stationOffset(w.x, w.y);
      if (!q) { ctx.say(t('sta.pick.none')); return; }
      setRange(k, Number(q.sta.toFixed(3)));
      ctx.say(t('oa.picked', { what: label, sta: formatStation(q.sta, ctx.units()) }));
    }), { 'data-oa-pick': k + ':' + rec.id }) : null);
    const range = (k, label, v, ph) => el('label', {}, label, ' ', numBox(v, { ['oa-' + k]: rec.id }, label, (x) => { if (x === undefined) { render(); return; } setRange(k, x); }), k !== 'start' ? pickAtParent(k, label) : null, ph ? el('span', { className: 'cv-note' }, ph) : null);
    const stroke = el('label', {}, t('oa.stroke', { u: ctx.units() }), ' ', numBox(rec.stroke, { 'oa-stroke': rec.id }, t('oa.stroke', { u: ctx.units() }), (x) => { if (x === undefined) { render(); return; } edit(t('oa.undo.stroke'), (s) => { const r = OA.findOffset(s, rec.id); if (!r) return; if (x >= 0.05) r.stroke = x; else delete r.stroke; }); }));
    const head = el('summary', { className: 'cv-tn-sum' }, el('span', { className: 'cv-tn-name', 'data-oa-iname': rec.id }, rec.name), el('span', { className: 'cv-tn-stats' }, o.ok ? t('oa.len', { len: fixed(o.length, 2) }) : t('oa.bad')));
    const body = el('div', { className: 'cv-tn-body' },
      el('div', { className: 'cv-row' }, on, nm, par,
        xbtn('bi-graph-up', t('oa.profile.open'), () => showInProfile(rec.id), { 'oa-profile': rec.id }),
        xbtn('bi-zoom-in', t('oa.zoom'), () => zoom(rec.id), { 'oa-zoom': rec.id }),
        xbtn('bi-trash3', t('oa.delete', { name: rec.name }), () => remove(rec.id), { 'oa-del': rec.id })),
      el('div', { className: 'cv-row cv-co-range' }, range('from', t('oa.from'), rec.from, Number.isFinite(L.start) ? t('oa.span', { a: fixed(L.start, 2), b: Number.isFinite(L.end) ? fixed(L.end, 2) : '' }) : ''), range('to', t('oa.to'), rec.to), range('start', t('oa.start'), rec.start)),
      el('div', { className: 'cv-row' }, stroke, el('span', { className: 'cv-note' }, t('oa.stroke.note'))),
      // s-3037: element style of this offset alignment
      styleControls(el, P().state, rec, [{ key: 'es', label: t('es.field'), types: ['Offset alignment'] }], (label, fn) => edit(label, (s) => { const r = OA.findOffset(s, rec.id); if (r) fn(r); }), 'oa-es'),
      facts(rec, o), hzTable(rec), vtTable(rec));
    const d = el('details', { className: 'cv-tn', 'data-oa-item': rec.id, open: openIds.has(rec.id) }, head, body);
    d.addEventListener('toggle', () => { if (d.open) { openIds.add(rec.id); focusId = rec.id; } else openIds.delete(rec.id); });
    return d;
  }
  function parentNode(a) {
    const mine = OA.offsetsOf(P().state, a.id);
    const head = el('summary', { className: 'cv-tn-sum' }, el('span', { className: 'cv-tn-name', 'data-oa-aname': a.id }, a.name), el('span', { className: 'cv-tn-stats' }, t('oa.n', { n: mine.length })));
    const body = el('div', { className: 'cv-tn-body' },
      mine.length ? el('div', { className: 'cv-tn-ul' }, ...mine.map(item)) : el('p', { className: 'cv-note' }, t('oa.none')),
      a.corridor?.lane > 0 ? el('div', { className: 'cv-actions' }, btn(t('oa.lanes'), () => fromLanes(a.id), { 'oa-lanes': a.id }, 'bi-distribute-horizontal'), el('span', { className: 'cv-note' }, t('oa.lanes.note', { w: fixed(a.corridor.lane, 2) }))) : null);
    const d = el('details', { className: 'cv-tn', 'data-oa-al': a.id, open: openAl.has(a.id) }, head, body);
    d.addEventListener('toggle', () => { if (d.open) openAl.add(a.id); else openAl.delete(a.id); });
    return d;
  }
  function quickCreate(A) {
    const sel = el('select', { className: 'cv-select', 'data-oa-parent': '', 'aria-label': t('oa.parent.label') }, ...A.map((a) => el('option', { value: a.id, selected: a.id === (focusId && find(focusId)?.parent) || a.id === ctx.selection?.()?.id }, a.name)));
    const side = el('select', { className: 'cv-select', 'data-oa-side': '', 'aria-label': t('oa.side.label') }, el('option', { value: 'L', selected: draft.side === 'L' }, t('oa.side.l')), el('option', { value: 'R', selected: draft.side === 'R' }, t('oa.side.r')));
    side.addEventListener('change', () => { draft.side = side.value; });
    const dist = el('input', { type: 'number', step: 'any', min: '0', className: 'cv-input cv-co-sta', 'data-oa-dist': '', value: draft.dist, 'aria-label': t('oa.dist.label') });
    dist.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } });
    dist.addEventListener('input', () => { draft.dist = dist.value; });
    const go = () => {
      const v = Number(dist.value);
      if (dist.value.trim() === '' || !Number.isFinite(v) || v < 0) { note(t('oa.err.dist'), false); return; }
      create(sel.value, { side: side.value, distance: v });
      draft.dist = '';
    };
    return el('div', { className: 'cv-block', 'data-oa-quick': '' }, el('h3', { className: 'cv-h3' }, t('oa.quick.head')),
      el('div', { className: 'cv-row' }, el('label', {}, t('oa.parent'), ' ', sel), el('label', {}, t('oa.side'), ' ', side), el('label', {}, t('oa.dist'), ' ', dist), btn(t('oa.new'), go, { 'oa-new': '' }, 'bi-plus-lg')),
      el('p', { className: 'cv-note' }, t('oa.quick.note')));
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-oa-body]'), A = P().state.alignments || [], keep = dlg.scrollTop;
    const ae = dlg.ownerDocument.activeElement, hadFocus = ae && dlg.contains(ae) && ae.matches('input,select') ? [...ae.attributes].filter((x) => x.name.startsWith('data-oa-')).map((x) => `[${x.name}="${x.value}"]`).join('') : null;
    body.replaceChildren(...[
      A.length ? quickCreate(A) : null,
      flash ? el('p', { className: 'cv-report ' + (flash.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-oa-flash': flash.ok ? 'ok' : 'error' }, flash.text) : null,
      A.length ? el('div', { className: 'cv-tn-tree', 'data-oa-tree': '' }, ...A.map(parentNode)) : el('p', { className: 'cv-note', 'data-oa-empty': '' }, t('oa.empty')),
      el('p', { className: 'cv-note' }, t('oa.lede'))].filter(Boolean));
    dlg.scrollTop = keep;
    if (hadFocus) { try { dlg.querySelector(hadFocus)?.focus(); } catch { /* none */ } }
    window.bootstrap?.Tooltip && dlg.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: dlg }); } catch { /* none */ } });
  }
  function open() {
    if (dlg) { render(); return; }
    const hid = 'cv-oa-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('oa.close'), 'data-oa-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-oa-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('offset-alignment'); } }, t('oa.help'));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-oa-undo': '', onclick: () => { P().undo(); } }, t('oa.undo'));
    const redo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-oa-redo': '', onclick: () => { P().redo(); } }, t('oa.redo'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-oa-explorer': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('oa.title')), close), el('div', { className: 'cv-dlg-body', 'data-oa-body': '' }), el('div', { className: 'cv-dlg-foot' }, help, undo, redo)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-oa-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('oa.dock.left'), right: t('oa.dock.right'), float: t('oa.dock.float') } });
    const A = P().state.alignments || [];
    for (const rec of P().state.offsetAlignments || []) { openAl.add(rec.parent); }
    if (A.length === 1) openAl.add(A[0].id);
    if (focusId && !find(focusId)) focusId = null;
    if (focusId) { openIds.add(focusId); openAl.add(find(focusId).parent); }
    render();
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => {
      if (flash && flash.v !== P().version) flash = null;
      if (heard !== P()) listen();
      if (focusId && !find(focusId)) focusId = null;
      const ae = dlg.ownerDocument.activeElement;
      if (!dlg.contains(ae) || !ae.matches('input[type=text],input[type=number]')) render();
    }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus?.(); }
  function start(aid = null) {
    const go = (id) => { if (id) openAl.add(id); open(); render(); };
    if (aid) { go(aid); return true; }
    return runOnAlignment(ctx, { prompt: 'oa.pick.a', done: go, noneKey: null });
  }
  function command(c) { if (c !== 'offset-alignment') return false; return start(); }

  // ------------------------------------------------------------------ what the rest of the app reads
  /** For the plan: every offset alignment that is on and built, as { name, alignment (an Alignment), pis: [], id }. */
  function sceneAlignments() {
    return P().offsetAlignments().filter((x) => x.rec.on !== false && x.oa.ok).map((x) => ({ name: x.rec.name, alignment: x.oa.toAlignment(), pis: [], id: x.rec.id, offset: true, stations: x.rec.stn === true, quiet: (P().state.featureGroups || []).some((g) => g.ix && g.members.some((m) => m.id === x.rec.id)), st: { name: x.rec.es || '', existing: !!x.rec.existing } }));
  }
  /** For the profile view: { al, profile, pvis, eg, start, end } of one offset alignment, or null. */
  function profileData(id) {
    const rec = find(id), o = rec && P().offsetAlignment(rec);
    if (!o?.ok) return null;
    const al = o.toAlignment(), prof = o.toProfile();
    // the markers are the table's own stations (the line itself is the profile of samples)
    const pvis = o.keyStations().map((q) => ({ sta: q.sta, z: o.elevationAtParent(q.psta), L: 0 })).filter((q) => q.z !== null);
    return { rec, o, al, profile: prof, pvis };
  }
  /** The Properties block of a selected offset alignment (kind 'offalign'): facts, the two tables' summary, buttons. Returns nodes or null. */
  function props(sel) {
    const rec = sel?.kind === 'offalign' ? find(sel.id) : null;
    if (!rec) return null;
    const o = built(rec.id), a = alOf(rec.parent);
    return [
      el('p', { className: 'cv-note', 'data-oa-props': rec.id }, t('oa.props.of', { name: a?.name || '?' })),
      facts(rec, o),
      el('div', { className: 'cv-actions' },
        btn(t('oa.props.edit'), () => { focusId = rec.id; openIds.add(rec.id); openAl.add(rec.parent); open(); render(); }, { 'oa-props-edit': rec.id }, 'bi-sliders'),
        btn(t('oa.profile.open'), () => showInProfile(rec.id), { 'oa-props-profile': rec.id }, 'bi-graph-up'),
        btn(t('oa.zoom'), () => zoom(rec.id), { 'oa-props-zoom': rec.id }, 'bi-zoom-in'),
        btn(t('oa.delete', { name: rec.name }), () => { remove(rec.id); ctx.select?.(null); }, { 'oa-props-del': rec.id }, 'bi-trash3'))];
  }
  function browserActions(id) {
    const rec = find(id);
    if (!rec) return [];
    return [
      { label: t('cv.ws.pb.select'), icon: 'bi-cursor', run: () => ctx.select?.({ kind: 'offalign', id }) },
      { label: t('cv.ws.pb.zoom'), icon: 'bi-zoom-in', run: () => zoom(id) },
      { label: t('oa.profile.open'), icon: 'bi-graph-up', run: () => showInProfile(id) },
      { label: t('oa.pb.open'), icon: 'bi-signpost-split', run: () => { focusId = id; openIds.add(id); openAl.add(rec.parent); open(); render(); } },
    ];
  }
  return { command, start, open, close: () => shut(), list: () => P().offsetAlignments(), create, fromLanes, remove, find, props, browserActions, sceneAlignments, profileData, zoom, showInProfile };
}

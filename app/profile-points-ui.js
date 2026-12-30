/* SPDX-License-Identifier: Apache-2.0 */
/**
 * profile-points-ui.js — points on the profile view (0.12 CV.9). The station, offset and selection rules are point-profile.js
 * (bin/test-civilcraft-cvpoints.mjs); the drawing is profile-view.js drawPoints. This builds the Points strip of the profile panel.
 *
 *   createProfilePoints(ctx) → { mount(bar, after), rowsFor(alignment record, built alignment) → [{ n, sta, off, z, d, source, label }], sync(a) }
 *   ctx = { el, project: () => Project, units, say, picked: () => Set, download(name, blob), fileStem(), changed() }
 *
 * The Points button `[data-prof-pts]` in the profile bar shows or hides the strip `[data-prof-pts-panel]` and switches the points on for the
 * alignment shown (`state.profilePoints.al[id].on`, saved with the project). Strip: Which `[data-pp-mode]` — Within a band of the line, The
 * selected points, A point group `[data-pp-group]`; the band `[data-pp-band]` (± one side, this alignment's own; empty = the project default
 * `[data-pp-default]`, 50 ft / 15 m until it is changed); Use selected `[data-pp-use]` keeps the points selected on the plan for this
 * alignment; a table `[data-pp-table]` of what is shown (number, station, offset, elevation, description, source) and CSV `[data-pp-csv]`.
 * Points beyond either end are left out and counted `[data-pp-note]`. Each change is one undo step.
 */

import { t } from './i18n.js';
import { formatStation, fixed, readCommas } from './units.js';
import { settingsFor, selectRows, labelText, offsetLabel, defaultBand, profileCsv } from './point-profile.js';

export function createProfilePoints(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let panel = null, btn = null, curId = null, els = {};
  const U = () => (ctx.units() === 'm' ? 'm' : 'ft');

  /** The rows drawn for alignment a (its record) whose built alignment is al; kept until the points, groups or settings change. */
  function rowsFor(a, al) {
    const p = P(), s = settingsFor(p.state, a.id);
    if (!s.on || !al || !al.ok) return { rows: [], outside: 0, beyond: 0, band: null };
    const groups = p.state.pointGroups || [];
    const key = [p.pointsVersion, JSON.stringify([a.pis, a.start, s, groups]), p.state.units].join('|');
    const r = p.memo('pprof:' + a.id, key, () => {
      const q = selectRows(al, p.pointTable, s, { groups, units: p.state.units, picked: ctx.picked?.() });
      return { ...q, rows: q.rows.map((x) => ({ ...x, label: labelText(x, p.state.units) })) };
    });
    return r;
  }

  const edit = (id, label, fn) => P().change(label, (st) => {
    const pp = (st.profilePoints ||= { band: null, al: {} });
    pp.al ||= {};
    const cur = pp.al[id] || { on: false, mode: 'band', band: null, group: '', names: [] };
    pp.al[id] = fn(cur, pp) || cur;
  });

  function mount(bar, after) {
    btn = el('button', { type: 'button', className: 'btn-line btn-xs-cc cv-toggle', 'data-prof-pts': '', 'aria-pressed': 'false', title: t('pp.btn.title'), onclick: () => toggle() }, t('pp.btn'));
    bar.insertBefore(btn, after);
    const mode = el('select', { className: 'cv-select', 'data-pp-mode': '', 'aria-label': t('pp.mode') }, ...['band', 'picked', 'group'].map((v) => el('option', { value: v }, t('pp.mode.' + v))));
    const band = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', 'data-pp-band': '', style: 'width:5rem', 'aria-label': t('pp.band', { u: U() }) });
    const def = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', 'data-pp-default': '', style: 'width:5rem', 'aria-label': t('pp.default', { u: U() }) });
    const group = el('select', { className: 'cv-select', 'data-pp-group': '', 'aria-label': t('pp.group') });
    const use = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pp-use': '', onclick: () => useSelected() }, t('pp.use'));
    const csv = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pp-csv': '', onclick: () => exportCsv() }, el('i', { className: 'bi bi-download', 'aria-hidden': 'true' }), ' CSV');
    const note = el('span', { className: 'cv-note', 'data-pp-note': '', role: 'status' }, '');
    const table = el('div', { className: 'cv-prof-pts-table', 'data-pp-table': '' });
    els = { mode, band, def, group, use, csv, note, table, bandL: el('label', {}, t('pp.band', { u: U() }) + ' ', band), defL: el('label', {}, t('pp.default', { u: U() }) + ' ', def), groupL: el('label', {}, t('pp.group') + ' ', group) };
    panel = el('div', { className: 'cv-prof-pts', 'data-prof-pts-panel': '', hidden: true },
      el('div', { className: 'cv-prof-pts-bar' }, el('label', {}, t('pp.mode') + ' ', mode), els.bandL, els.groupL, use, els.defL, csv, note), table);
    mode.addEventListener('change', () => edit(curId, t('pp.undo.mode'), (c) => ({ ...c, on: true, mode: mode.value, names: mode.value === 'picked' && !c.names.length ? [...(ctx.picked?.() || [])].map(String) : c.names })));
    band.addEventListener('change', () => {
      const v = band.value.trim() === '' ? null : Number(readCommas(band.value.trim()));
      if (v !== null && !(Number.isFinite(v) && v > 0)) { ctx.say(t('pp.band.bad')); band.value = ''; return; }
      edit(curId, t('pp.undo.band'), (c) => ({ ...c, band: v }));
    });
    def.addEventListener('change', () => {
      const v = def.value.trim() === '' ? null : Number(readCommas(def.value.trim()));
      if (v !== null && !(Number.isFinite(v) && v > 0)) { ctx.say(t('pp.band.bad')); def.value = ''; return; }
      P().change(t('pp.undo.default'), (st) => { (st.profilePoints ||= { band: null, al: {} }).band = v; });
    });
    group.addEventListener('change', () => edit(curId, t('pp.undo.group'), (c) => ({ ...c, on: true, mode: 'group', group: group.value })));
    for (const i of [band, def]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
    return panel;
  }

  function toggle() {
    if (!curId) return;
    const s = settingsFor(P().state, curId);
    edit(curId, t(s.on ? 'pp.undo.off' : 'pp.undo.on'), (c) => ({ ...c, on: !s.on }));
    ctx.say(t(s.on ? 'pp.off' : 'pp.on'));
  }
  function useSelected() {
    const ns = [...(ctx.picked?.() || [])].map(String);
    if (!ns.length) { ctx.say(t('pp.need.selected')); return; }
    edit(curId, t('pp.undo.use'), (c) => ({ ...c, on: true, mode: 'picked', names: ns }));
    ctx.say(t('pp.used', { n: ns.length }));
  }
  let last = null;
  function exportCsv() {
    if (!last?.rows.length) { ctx.say(t('pp.none')); return; }
    ctx.download(ctx.fileStem() + ' - ' + (last.name || '') .replace(/[\\/:*?"<>|]/g, '_') + ' ' + t('pp.file'), new Blob(['﻿' + profileCsv(last.rows, { units: ctx.units() })], { type: 'text/csv' }));
    ctx.say(t('pp.exported', { n: last.rows.length }));
  }

  /** Bring the strip up to date for the alignment shown (a = its record, al = built, r = rowsFor's result). */
  function sync(a, r) {
    if (!panel) return;
    curId = a ? a.id : null;
    const s = a ? settingsFor(P().state, a.id) : { on: false, mode: 'band' };
    btn.setAttribute('aria-pressed', String(!!s.on));
    btn.disabled = !a;
    panel.hidden = !a || !s.on;
    if (panel.hidden) return;
    const groups = P().state.pointGroups || [];
    if (document.activeElement !== els.mode) els.mode.value = s.mode;
    if (document.activeElement !== els.band) els.band.value = s.band === null ? '' : String(s.band);
    els.band.placeholder = String(s.defaultBand ?? defaultBand(ctx.units()));
    if (document.activeElement !== els.def) els.def.value = s.defaultBand === null ? '' : String(s.defaultBand);
    els.def.placeholder = String(defaultBand(ctx.units()));
    els.bandL.hidden = s.mode !== 'band'; els.groupL.hidden = s.mode !== 'group'; els.use.hidden = s.mode !== 'picked';
    if (els.group.options.length !== groups.length + 1 || [...els.group.options].some((o, i) => i && o.value !== groups[i - 1].id)) els.group.replaceChildren(el('option', { value: '' }, t('pp.group.none')), ...groups.map((g) => el('option', { value: g.id }, g.name)));
    els.group.value = s.group;
    last = { rows: r.rows, name: a.name };
    const u = U(), rows = r.rows;
    const notes = [t('pp.count', { n: rows.length })];
    if (s.mode === 'band') notes.push(t('pp.band.is', { b: fixed(r.band ?? 0, 2).replace(/,/g, ''), u }));
    if (r.outside) notes.push(t('pp.outside', { n: r.outside }));
    if (s.mode === 'band' && r.beyond) notes.push(t('pp.beyond', { n: r.beyond }));
    const noz = rows.filter((x) => x.z === null).length;
    if (noz) notes.push(t('pp.noz', { n: noz }));
    els.note.textContent = notes.join(' · ');
    const shown = rows.slice(0, 200);
    els.table.replaceChildren(rows.length ? el('table', { className: 'cv-table' },
      el('thead', {}, el('tr', {}, ...[t('ppr.c.n'), t('ppr.c.sta'), t('ppr.c.off', { u }), t('ppr.c.z'), t('ppr.c.d'), t('ppr.c.source')].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...shown.map((x) => el('tr', { 'data-pp-row': x.n }, el('td', {}, x.n), el('td', {}, formatStation(x.sta, ctx.units())), el('td', { className: 'num' }, offsetLabel(x.off)), el('td', { className: 'num' }, x.z === null ? '—' : fixed(x.z, 2)), el('td', {}, x.d), el('td', {}, t('pg.source.' + x.source)))))) : el('p', { className: 'cv-note' }, t('pp.none')));
  }

  return { mount, rowsFor, sync };
}

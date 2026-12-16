/* SPDX-License-Identifier: Apache-2.0 */
/**
 * point-groups-ui.js — the Point groups dialog (0.12 CV.8). The rules, members, bulk edit, reports and exports are point-groups.js
 * (bin/test-civilcraft-cvpoints.mjs); everything this changes is one undo step.
 *
 *   createPointGroups(ctx) → { command(c) → handled, open(), close(), refreshWindow() }
 *   ctx = { root, el, project: () => Project, units, say, refocus(), download(name, blob), fileStem(), select(names[]), picked: () => Set,
 *           redraw() }
 *
 * Surface › More › Point groups… (command `point-groups`, typed POINTGROUPS): a dialog `[data-pg-dialog]`. `[data-pg-new]` makes a group; each is a
 * `<details data-pg="<id>">` with its Show on the plan switch `[data-pg-show="<id>"]` and live count `[data-pg-count="<id>"]`. Inside: name
 * `[data-pg-name]`, the rules (`[data-pg-code]` `[data-pg-raw]` `[data-pg-numbers]` `[data-pg-source]` `[data-pg-zmin]` `[data-pg-zmax]`), the
 * explicit lists (`[data-pg-include]` `[data-pg-exclude]`, and `[data-pg-add-sel]` / `[data-pg-excl-sel]` put the selected points in them), Apply
 * `[data-pg-apply]`, and the actions: Select the members `[data-pg-select]`, Bulk edit `[data-pg-bulk]`, Report `[data-pg-report]` (a window with the
 * table, `[data-pg-report-csv]` downloads it), Export PNEZD `[data-pg-pnezd]`, Add to a terrain `[data-pg-terrain]`, Delete `[data-pg-delete]`.
 * The counts follow the points as they change (refreshWindow, called after every change of the project).
 */

import { t } from './i18n.js';
import { fixed } from './units.js';
import { KINDS, MIN_SIZE, MAX_SIZE, DEF_SIZE, DEF_COLOR, markerShape } from './point-markers.js';
import { PX_PER_MM } from './view.js';
import { MAX_GROUPS, members, groupCount, addGroup, updateGroup, deleteGroup, bulkEdit, reportRows, reportCsv, pnezdCsv, parseRanges } from './point-groups.js';

export function createPointGroups(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const list = () => P().state.pointGroups || [];
  let dlg = null, body = null, shown = '', bulkOpen = new Set(), openIds = new Set(), msg = null;

  const say = (m) => { ctx.say(m); if (msg) msg.textContent = m; };
  const btn = (label, onclick, attrs = {}, icon = '') => el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick, ...attrs }, ...(icon ? [el('i', { className: 'bi bi-' + icon, 'aria-hidden': 'true' }), ' '] : []), label);   // i18n-ignore: Bootstrap icon class
  const field = (id, key, label, attrs = {}) => { const i = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-' + key, autocomplete: 'off', ...attrs }); return [el('label', { for: i.id }, label), i, i]; };

  function sig() { return JSON.stringify(list().map((g) => [g.id, g.name, g.show, g.rules, g.include, g.exclude, g.marker || null])); }

  function groupBlock(g) {
    const id = g.id;
    const nameI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-name', 'data-pg-name': id, value: g.name, maxLength: 120, 'aria-label': t('pg.name') });
    const codeI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-code', 'data-pg-code': id, value: g.rules.code, placeholder: 'EP* TOPO' });   // i18n-ignore: example code pattern
    const rawI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-raw', 'data-pg-raw': id, value: g.rules.raw, placeholder: '*CURB*; TREE *' });
    const numI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-numbers', 'data-pg-numbers': id, value: g.rules.numbers, placeholder: '1-100, 205' });
    const srcI = el('select', { className: 'cv-select', id: 'cv-pg-' + id + '-source', 'data-pg-source': id }, ...['any', 'survey', 'design'].map((v) => el('option', { value: v }, t('pg.source.' + v))));
    srcI.value = g.rules.source;
    const zmin = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-zmin', 'data-pg-zmin': id, inputMode: 'decimal', value: g.rules.zMin === null ? '' : String(g.rules.zMin), style: 'width:6rem' });
    const zmax = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-zmax', 'data-pg-zmax': id, inputMode: 'decimal', value: g.rules.zMax === null ? '' : String(g.rules.zMax), style: 'width:6rem' });
    const incI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-include', 'data-pg-include': id, value: g.include.join(', ') });
    const excI = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-exclude', 'data-pg-exclude': id, value: g.exclude.join(', ') });
    const lab = (i, text) => el('label', { for: i.id }, text);
    const apply = () => {
      const nums = numI.value.trim(), pr = parseRanges(nums);
      if (pr.error !== undefined) { say(t('pg.err.numbers', { tok: pr.error })); return; }
      const z = (v, name) => { const s = v.value.trim(); if (s === '') return null; const x = Number(s.replace(/,/g, '')); if (!Number.isFinite(x)) { say(t('pg.err.z', { what: name })); return NaN; } return x; };
      const a = z(zmin, t('pg.zmin')), b = z(zmax, t('pg.zmax'));
      if (Number.isNaN(a) || Number.isNaN(b)) return;
      const lines = (v) => v.value.split(/[\s,;]+/).filter(Boolean);
      updateGroup(P(), id, { name: nameI.value, rules: { code: codeI.value, raw: rawI.value, numbers: nums, source: srcI.value, zMin: a, zMax: b }, include: lines(incI), exclude: lines(excI) });
      say(t('pg.saved', { name: find(id)?.name || '' }));
      shown = ''; render();
    };
    for (const i of [nameI, codeI, rawI, numI, zmin, zmax, incI, excI]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    const withSel = (key, other) => () => {
      const ns = [...(ctx.picked?.() || [])].map(String);
      if (!ns.length) { say(t('pg.need.points')); return; }
      const cur = new Set(find(id)[key]), oth = find(id)[other].filter((n) => !ns.includes(n));
      for (const n of ns) cur.add(n);
      updateGroup(P(), id, { [key]: [...cur], [other]: oth }, t('pg.undo.members'));
      say(t(key === 'include' ? 'pg.included' : 'pg.excluded', { n: ns.length }));
      shown = ''; render();
    };
    const bulk = bulkBox(g);
    const marker = markerBox(g);
    const det = el('details', { className: 'cv-fold', 'data-pg': id, open: openIds.has(id) },
      el('summary', {}, el('span', { 'data-pg-title': id }, g.name), ' ', el('span', { className: 'cv-note', 'data-pg-count': id }, t('pg.count', { n: groupCount(P().pointTable, g) })),
        ' ', el('label', { className: 'cv-check', title: t('pg.show.title') }, el('input', { type: 'checkbox', 'data-pg-show': id, checked: g.show !== false, onclick: (e) => e.stopPropagation(), onchange: (e) => { updateGroup(P(), id, { show: e.target.checked }, t('pg.undo.show')); say(t(e.target.checked ? 'pg.shown' : 'pg.hidden', { name: g.name })); ctx.redraw?.(); } }), ' ', t('pg.show'))),
      el('div', { className: 'cv-props' },
        lab(nameI, t('pg.name')), nameI,
        lab(codeI, t('pg.rule.code')), codeI,
        lab(rawI, t('pg.rule.raw')), rawI,
        lab(numI, t('pg.rule.numbers')), numI,
        lab(srcI, t('pg.rule.source')), srcI,
        lab(zmin, t('pg.rule.z')), el('div', { className: 'cv-row' }, zmin, ' – ', zmax),
        lab(incI, t('pg.include')), incI,
        lab(excI, t('pg.exclude')), excI),
      el('p', { className: 'cv-note' }, t('pg.rules.note')),
      marker,
      el('div', { className: 'cv-actions' },
        btn(t('pg.apply'), apply, { 'data-pg-apply': id }, 'check2'),
        btn(t('pg.add.sel'), withSel('include', 'exclude'), { 'data-pg-add-sel': id }),
        btn(t('pg.excl.sel'), withSel('exclude', 'include'), { 'data-pg-excl-sel': id })),
      el('div', { className: 'cv-actions' },
        btn(t('pg.select'), () => { const ms = members(P().pointTable, find(id)); ctx.select(ms.map((p) => p.n)); say(t('pg.selected', { n: ms.length, name: find(id).name })); close(); }, { 'data-pg-select': id }, 'cursor'),
        btn(t('pg.bulk'), () => { if (bulkOpen.has(id)) bulkOpen.delete(id); else bulkOpen.add(id); openIds.add(id); shown = ''; render(); }, { 'data-pg-bulk': id, 'aria-expanded': String(bulkOpen.has(id)) }, 'pencil-square'),
        btn(t('pg.report'), () => report(id), { 'data-pg-report': id }, 'table'),
        btn(t('pg.pnezd'), () => pnezd(id), { 'data-pg-pnezd': id }, 'download'),
        terrainBtn(id),
        btn(t('pg.delete'), () => { const n = find(id).name; if (deleteGroup(P(), id)) { say(t('pg.deleted', { name: n })); shown = ''; render(); } }, { 'data-pg-delete': id, className: 'btn-line btn-sm-cc btn-danger cv-danger' })),
      bulk);
    det.addEventListener('toggle', () => { if (det.open) openIds.add(id); else openIds.delete(id); });
    return det;
  }
  const find = (id) => list().find((x) => x.id === id) || null;

  /** The marker drawn at this group's points: each change is one undo step; what is typed in the rule boxes stays. */
  function markerBox(g) {
    const id = g.id, m = g.marker;
    const kind = el('select', { className: 'cv-select', id: 'cv-pg-' + id + '-mk', 'data-pg-mk-kind': id }, el('option', { value: '' }, t('pg.marker.none')), ...KINDS.map((k) => el('option', { value: k }, t('pg.marker.k.' + k))));
    const size = el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-mksize', 'data-pg-mk-size': id, inputMode: 'decimal', autocomplete: 'off', style: 'width:6rem' });
    const color = el('input', { type: 'color', id: 'cv-pg-' + id + '-mkcolor', 'data-pg-mk-color': id });
    const W = Math.ceil(MAX_SIZE * PX_PER_MM) + 8, dpr = window.devicePixelRatio || 1;
    const view = el('canvas', { width: Math.round(W * dpr), height: Math.round(W * dpr), 'data-pg-mk-preview': id, role: 'img', 'aria-label': t('pg.marker.preview'), style: 'width:' + W + 'px;height:' + W + 'px;border:1px solid var(--line);border-radius:3px;background:var(--sheet)' });
    const show = () => {
      const cur = find(id)?.marker;
      kind.value = cur?.kind || '';
      size.value = String(cur ? cur.size : DEF_SIZE); size.removeAttribute('aria-invalid');
      color.value = cur?.color || DEF_COLOR;
      size.disabled = color.disabled = !cur;
      const c = view.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, W);
      // the plan's plain cross while no marker is set
      const shape = markerShape(cur ? cur.kind : 'x', cur ? cur.size * PX_PER_MM : 5), h = W / 2;
      c.strokeStyle = cur ? cur.color : getComputedStyle(document.documentElement).getPropertyValue('--ink-2').trim() || '#34404e';
      c.lineWidth = 1.2; c.lineCap = 'round'; c.beginPath();
      for (const s of shape.segs) { c.moveTo(h + s[0], h - s[1]); c.lineTo(h + s[2], h - s[3]); }
      for (const r of shape.circles) { c.moveTo(h + r, h); c.arc(h, h, r, 0, Math.PI * 2); }
      if (shape.disc) { c.arc(h, h, shape.disc, 0, Math.PI * 2); c.fillStyle = c.strokeStyle; c.fill(); }
      c.stroke();
    };
    const set = (next) => {
      const g0 = find(id);
      if (!g0 || JSON.stringify(g0.marker || null) === JSON.stringify(next)) { show(); return; }
      updateGroup(P(), id, { marker: next }, t('pg.undo.marker'));
      say(t('pg.marker.saved', { name: find(id)?.name || '' }));
      show(); shown = sig();
    };
    const now = () => ({ kind: kind.value, size: find(id)?.marker?.size ?? DEF_SIZE, color: find(id)?.marker?.color ?? DEF_COLOR });
    kind.addEventListener('change', () => set(kind.value ? now() : null));
    color.addEventListener('change', () => set({ ...now(), color: color.value.toLowerCase() }));
    size.addEventListener('change', () => {
      const v = size.value.trim().replace(',', '.'), n = v === '' ? NaN : Number(v);
      if (!Number.isFinite(n) || n < MIN_SIZE || n > MAX_SIZE) { size.setAttribute('aria-invalid', 'true'); say(t('pg.marker.bad', { lo: MIN_SIZE, hi: MAX_SIZE })); return; }
      set({ ...now(), size: n });
    });
    size.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); size.dispatchEvent(new Event('change')); } });
    const lab = (i, text) => el('label', { for: i.id }, text);
    show();
    return el('div', { 'data-pg-mk': id },
      el('div', { className: 'cv-props' }, lab(kind, t('pg.marker.kind')), kind, lab(size, t('pg.marker.size')), size, lab(color, t('pg.marker.color')), color, el('span', {}), view),
      el('p', { className: 'cv-note' }, t('pg.marker.note')));
  }

  function bulkBox(g) {
    if (!bulkOpen.has(g.id)) return el('div', { hidden: true });
    const id = g.id;
    const i = (key, ph, w) => el('input', { type: 'text', className: 'cv-input', id: 'cv-pg-' + id + '-b-' + key, 'data-pg-b': key + ':' + id, placeholder: ph || '', style: w ? 'width:' + w : '' });
    const set = i('set', t('pg.bulk.set.ph')), pre = i('prefix', '', '7rem'), suf = i('suffix', '', '7rem'), fnd = i('find', '', '7rem'), rep = i('replace', '', '7rem'), dz = i('dz', '+0.50 / −1', '7rem');
    const lab = (x, text) => el('label', { for: x.id }, text);
    return el('div', { className: 'cv-props', 'data-pg-bulkbox': id },
      lab(set, t('pg.bulk.set')), set, lab(pre, t('pg.bulk.prefix')), pre, lab(suf, t('pg.bulk.suffix')), suf, lab(fnd, t('pg.bulk.find')), fnd, lab(rep, t('pg.bulk.replace')), rep, lab(dz, t('pg.bulk.dz', { u: ctx.units() === 'm' ? 'm' : 'ft' })), dz,
      el('div', { className: 'cv-actions' }, btn(t('pg.bulk.apply', { n: groupCount(P().pointTable, g) }), () => {
        const desc = { set: set.value, prefix: pre.value, suffix: suf.value, find: fnd.value, replace: rep.value };
        const r = bulkEdit(P(), id, { desc: Object.values(desc).some((v) => v !== '') ? desc : null, dz: dz.value.trim() === '' ? null : dz.value });
        if (r.error) { say(r.error); return; }
        say(r.n ? t('pg.bulk.done', { n: r.n, name: g.name }) : t('pg.bulk.none'));
        shown = ''; render();
      }, { 'data-pg-bulk-apply': id }, 'check2')));
  }

  function terrainBtn(id) {
    const T = P().state.terrains || [];
    if (!T.length) return el('span', {});
    const sel = el('select', { className: 'cv-select', 'data-pg-terrain': id, 'aria-label': t('pg.terrain') }, el('option', { value: '' }, t('pg.terrain')), ...T.map((x) => el('option', { value: x.id }, x.name)));
    sel.addEventListener('change', () => {
      const tn = (P().state.terrains || []).find((x) => x.id === sel.value);
      if (!tn) return;
      const ms = members(P().pointTable, find(id)).map((p) => String(p.n));
      let n = 0;
      P().change(t('tn.undo.points'), (s) => { const x = (s.terrains || []).find((q) => q.id === tn.id); if (x) for (const k of ms) if (!x.points.includes(k)) { x.points.push(k); n++; } });
      say(t('tn.points.added', { n, terrain: tn.name }));
      sel.value = '';
    });
    return sel;
  }

  // ---- report window and exports ----
  const stem = (g) => ctx.fileStem() + ' - ' + g.name.replace(/[\\/:*?"<>|]/g, '_');
  const csvBlob = (text) => new Blob(['﻿' + text], { type: 'text/csv' });
  function pnezd(id) {
    const g = find(id), ms = members(P().pointTable, g);
    if (!ms.length) { say(t('pg.empty', { name: g.name })); return; }
    ctx.download(stem(g) + ' PNEZD.csv', new Blob([pnezdCsv(ms)], { type: 'text/csv' }));
    say(t('pg.exported', { n: ms.length, name: g.name }));
  }
  function report(id) {
    const g = find(id), ms = members(P().pointTable, g), rows = reportRows(ms);
    const w = el('dialog', { className: 'cv-dialog cv-pcdlg', 'aria-labelledby': 'cv-pgr-h', 'data-pg-report-dialog': id });
    const csvB = btn('CSV', () => { ctx.download(stem(g) + ' report.csv', csvBlob(reportCsv(ms))); say(t('pg.exported', { n: ms.length, name: g.name })); }, { 'data-pg-report-csv': id, disabled: !ms.length }, 'download');
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tv.close'), onclick: () => w.close() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const first = rows.slice(0, 500), zs = rows.filter((r) => r.z !== null).map((r) => r.z);
    w.append(el('div', { className: 'cv-dlg' },
      el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-pgr-h' }, t('pg.report.head', { name: g.name })), x),
      el('div', { className: 'cv-dlg-body' },
        el('p', { className: 'cv-note', 'data-pg-report-count': '' }, t('pg.report.count', { n: rows.length }) + (zs.length ? ' ' + t('pg.report.range', { a: fixed(Math.min(...zs), 2), b: fixed(Math.max(...zs), 2) }) : '')),
        rows.length ? el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-pg-report-table': '' },
          el('thead', {}, el('tr', {}, ...[t('pg.c.n'), t('pg.c.y'), t('pg.c.x'), t('pg.c.z'), t('pg.c.d'), t('pg.c.source')].map((h) => el('th', { scope: 'col' }, h)))),
          el('tbody', {}, ...first.map((r) => el('tr', {}, el('td', {}, r.n), el('td', { className: 'num' }, fixed(r.y, 3)), el('td', { className: 'num' }, fixed(r.x, 3)), el('td', { className: 'num' }, r.z === null ? '—' : fixed(r.z, 3)), el('td', {}, r.d), el('td', {}, t('pg.source.' + r.source))))))) : el('p', { className: 'cv-note' }, t('pg.empty', { name: g.name })),
        rows.length > first.length ? el('p', { className: 'cv-note' }, t('pg.report.more', { n: rows.length - first.length })) : ''),
      el('div', { className: 'cv-dlg-foot' }, btn(t('pc.dlg.cancel'), () => w.close()), csvB)));
    w.addEventListener('close', () => w.remove());
    ctx.root.append(w);
    w.showModal();
  }

  // ---- the dialog ----
  function render() {
    if (!dlg) return;
    shown = sig();
    body.replaceChildren(
      el('div', { className: 'cv-actions' }, btn(t('pg.new'), newGroup, { 'data-pg-new': '', disabled: list().length >= MAX_GROUPS }, 'plus-lg')),
      list().length ? el('div', { className: 'cv-folds', 'data-pg-list': '' }, ...list().map(groupBlock)) : el('p', { className: 'cv-note', 'data-pg-none': '' }, t('pg.none')),
      el('p', { className: 'cv-note' }, t('pg.lede')),
      msg = el('p', { className: 'cv-note', role: 'status', 'aria-live': 'polite', 'data-pg-msg': '' }, ''));
  }
  function newGroup() {
    const g = addGroup(P(), {});
    openIds.add(g.id);
    say(t('pg.made', { name: g.name }));
    render();
    body.querySelector('[data-pg-name="' + g.id + '"]')?.focus();
  }
  function open() {
    if (dlg) { dlg.focus?.(); return; }
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tv.close'), onclick: () => close() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    body = el('div', { className: 'cv-dlg-body' });
    dlg = el('dialog', { className: 'cv-dialog cv-pcdlg cv-pgdlg', 'aria-labelledby': 'cv-pg-h', 'data-pg-dialog': '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-pg-h' }, t('pg.head')), x), body));
    dlg.addEventListener('close', () => { dlg.remove(); dlg = null; body = null; ctx.refocus?.(); });
    ctx.root.append(dlg);
    render();
    dlg.showModal();
  }
  function close() { if (dlg) dlg.close(); }
  /** The counts follow the points (and a group changed elsewhere, by undo, redraws the list). */
  function refreshWindow() {
    if (!dlg) return;
    if (sig() !== shown) { if (!dlg.querySelector('input:focus, select:focus')) render(); return; }
    for (const g of list()) { const c = dlg.querySelector('[data-pg-count="' + g.id + '"]'); if (c) c.textContent = t('pg.count', { n: groupCount(P().pointTable, g) }); }
  }
  function command(c) {
    if (c !== 'point-groups') return false;
    open();
    return true;
  }
  return { command, open, close, refreshWindow };
}

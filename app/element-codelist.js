/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-codelist.js — the saved template code list, kept in this browser: a point code with the element style and the
 * Existing answer the template editor gives a point of that code. Codes not in the list are still allowed.
 *
 *   cleanCodeList(list) · readCodeList() → [{ code, es, existing }] · saveCodeList(list) → boolean
 *   openCodeList({ el, root, styles, say, onSaved })   the dialog that edits the list
 */
import { t } from './i18n.js';
import { cleanName } from './element-styles.js';
import { styleSelect } from './element-styles-ui.js';

export const CODE_KEY = 'civilcraft.codelist';
export const MAX_CODES = 300;

export function cleanCodeList(list) {
  const out = [], seen = new Set();
  for (const r of Array.isArray(list) ? list : []) {
    const code = String(r?.code ?? '').trim().toUpperCase().slice(0, 24);
    if (!/^[A-Z][A-Z0-9_]*$/.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, es: cleanName(r.es), existing: r.existing === true });
    if (out.length >= MAX_CODES) break;
  }
  return out;
}
export function readCodeList(store = globalThis.localStorage) {
  try { return cleanCodeList(JSON.parse(store.getItem(CODE_KEY) || '[]')); } catch { return []; }
}
export function saveCodeList(list, store = globalThis.localStorage) {
  try { store.setItem(CODE_KEY, JSON.stringify(cleanCodeList(list))); return true; } catch { return false; }
}

export function openCodeList({ el, root, styles, say, onSaved }) {
  const id = 'cv-codelist';
  const rows = readCodeList().map((r) => ({ ...r }));
  const tbody = el('tbody', { 'data-codelist-rows': '' });
  function render() {
    tbody.replaceChildren(...rows.map((r, i) => {
      const code = el('input', { type: 'text', className: 'cv-input', value: r.code, maxLength: 24, 'aria-label': t('es.codelist.code.of', { n: i + 1 }), style: 'width:7rem' });
      code.addEventListener('input', () => { r.code = code.value; });
      const es = styleSelect(el, styles, ['Template feature'], r.es, (v) => { r.es = v; }, { 'aria-label': t('es.field.of', { name: r.code || String(i + 1) }) });
      const ex = el('select', { className: 'cv-select', 'aria-label': t('es.existing.of', { name: r.code || String(i + 1) }) }, el('option', { value: 'no' }, t('es.no')), el('option', { value: 'yes' }, t('es.yes')));
      ex.value = r.existing ? 'yes' : 'no';
      ex.addEventListener('change', () => { r.existing = ex.value === 'yes'; });
      return el('tr', {}, el('td', {}, code), el('td', {}, es), el('td', {}, ex),
        el('td', {}, el('button', { type: 'button', className: 'cv-x', 'aria-label': t('es.delete'), onclick: () => { rows.splice(i, 1); render(); } }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }))));
    }));
  }
  const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('es.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
  const add = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-codelist-add': '', onclick: () => { rows.push({ code: '', es: '', existing: false }); render(); tbody.rows[tbody.rows.length - 1]?.querySelector('input')?.focus(); } }, t('es.codelist.add'));
  const save = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-codelist-save': '' }, t('es.codelist.save'));
  const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-h', 'data-codelist-dialog': '' },
    el('div', { className: 'cv-dlg' },
      el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('es.codelist')), close),
      el('div', { className: 'cv-dlg-body' }, el('p', { className: 'cv-note' }, t('es.codelist.note')),
        el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table' },
          el('thead', {}, el('tr', {}, ...[t('es.codelist.code'), t('es.field'), t('es.existing'), ''].map((h) => el('th', { scope: 'col' }, h)))), tbody)),
        add),
      el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('es.cancel')), save)));
  close.onclick = () => dlg.close();
  save.onclick = () => {
    const kept = cleanCodeList(rows), typed = rows.filter((r) => r.code.trim()).length;
    const ok = saveCodeList(kept);
    say(t(ok ? (typed > kept.length ? 'es.codelist.dropped' : 'es.codelist.saved') : 'es.mine.blocked', { count: kept.length }));
    dlg.close();
    onSaved?.();
  };
  dlg.addEventListener('keydown', (e) => e.stopPropagation());
  dlg.addEventListener('close', () => dlg.remove());
  root.append(dlg);
  render();
  dlg.showModal();
}

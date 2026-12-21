/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-prefs.js — "Preferences": named sets of a panel's settings, kept in this browser (localStorage). The set named
 * "Default" loads by itself: surface display in a new drawing, a terrain when it is made, description keys in a drawing
 * that has none.
 *
 *   readPrefs(kind) → { name: value }          kind: 'surface' | 'terrain' | 'desckeys'
 *   savePref(kind, name, value) → boolean      deletePref(kind, name)
 *   defaultPref(kind) → value | null           a fresh copy of the set named Default
 *   openPrefs({ el, root, kind, get, apply, say, refocus })   the dialog: saved sets (use, delete) and Save the settings shown
 */
import { t } from './i18n.js';

export const PREF_KINDS = ['surface', 'terrain', 'desckeys'];
export const DEFAULT_NAME = 'Default';   // i18n-ignore: the stored name of the set that loads itself
export const MAX_SETS = 40;
const key = (kind) => 'civilcraft.prefs.' + kind;
const cleanSetName = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);

export function readPrefs(kind, store = globalThis.localStorage) {
  try {
    const v = JSON.parse(store.getItem(key(kind)) || 'null');
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([n, x]) => cleanSetName(n) === n && n !== '__proto__' && x && typeof x === 'object').slice(0, MAX_SETS));
  } catch { return {}; }
}
function write(kind, sets, store) { try { store.setItem(key(kind), JSON.stringify(sets)); return true; } catch { return false; } }
export function savePref(kind, name, value, store = globalThis.localStorage) {
  const n = cleanSetName(name), sets = readPrefs(kind, store);
  if (!n || n === '__proto__' || (!(n in sets) && Object.keys(sets).length >= MAX_SETS)) return false;
  return write(kind, { ...sets, [n]: value }, store);
}
export function deletePref(kind, name, store = globalThis.localStorage) {
  const sets = readPrefs(kind, store);
  delete sets[name];
  return write(kind, sets, store);
}
export function defaultPref(kind, store = globalThis.localStorage) {
  const v = readPrefs(kind, store)[DEFAULT_NAME];
  return v ? structuredClone(v) : null;
}

export function openPrefs({ el, root, kind, get, apply, say, refocus }) {
  const id = 'cv-prefs-' + kind;
  const name = el('input', { type: 'text', className: 'cv-input', id: id + '-name', maxLength: 60, value: DEFAULT_NAME, 'data-prefs-name': '' });
  const list = el('ul', { className: 'cv-plainlist', 'data-prefs-list': '' });
  const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('es.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
  function render() {
    const sets = readPrefs(kind), names = Object.keys(sets).sort((a, b) => (a === DEFAULT_NAME ? -1 : b === DEFAULT_NAME ? 1 : a.localeCompare(b)));
    list.replaceChildren(...(names.length ? names.map((n) => el('li', { style: 'display:flex;gap:.4rem;align-items:center;margin:.2rem 0' },
      el('span', { style: 'flex:1 1 auto;min-width:0' }, n),
      el('button', { type: 'button', className: 'btn-line btn-xs-cc', 'data-prefs-use': n, onclick: () => { apply(structuredClone(readPrefs(kind)[n])); say(t('es.prefs.used', { name: n })); dlg.close(); } }, t('es.prefs.use')),
      el('button', { type: 'button', className: 'btn-line btn-xs-cc btn-danger', 'data-prefs-delete': n, onclick: () => { deletePref(kind, n); render(); } }, t('es.delete'))))
      : [el('li', { className: 'cv-note' }, t('es.prefs.none'))]));
  }
  const save = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-prefs-save': '' }, t('es.prefs.save'));
  save.onclick = () => {
    const ok = savePref(kind, name.value, get());
    say(t(ok ? 'es.prefs.saved' : 'es.prefs.failed', { name: cleanSetName(name.value) }));
    render();
  };
  const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-h', 'data-prefs-dialog': kind },
    el('div', { className: 'cv-dlg' },
      el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('es.prefs.title.' + kind)), close),
      el('div', { className: 'cv-dlg-body' }, el('p', { className: 'cv-note' }, t('es.prefs.note.' + kind)), list,
        el('label', { for: name.id, style: 'display:grid;gap:.2rem' }, el('span', {}, t('es.prefs.name')), name)),
      el('div', { className: 'cv-dlg-foot' }, save)));
  close.onclick = () => dlg.close();
  dlg.addEventListener('keydown', (e) => e.stopPropagation());
  dlg.addEventListener('close', () => { dlg.remove(); refocus?.(); });
  root.append(dlg);
  render();
  dlg.showModal();
}

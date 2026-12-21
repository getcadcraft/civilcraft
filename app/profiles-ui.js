/* SPDX-License-Identifier: Apache-2.0 */
/**
 * profiles-ui.js — several named profiles per alignment, the screen side (0.13 FX.846, s-2488). The data and its rules are profiles.js.
 *   createProfilesUi(ctx) → { block(a), paintChips(a), menu(x, y, a, id), startRename(a, id), act }
 *     block(a)      the "Profiles" section of the alignment's Properties: a row per profile (active mark, color, name, delete) and Add profile
 *     paintChips(a) the strip of profile chips in the profile view's bar (click = set active, right-click = the menu, + = add)
 *     menu(...)     the right-click menu (Set as active profile, Rename, Delete profile), kept inside the window
 *   Every change is ONE undo step (project.change on the alignment). ctx: { ST, ui, el, say, findAl, refresh, renderProps, renderProfile }
 */
import { stylesOf } from './element-styles.js';
import { styleSelect, putStyle } from './element-styles-ui.js';
import { t } from './i18n.js';
import { PROFILE_COLORS, MAX_PROFILES, profilesOf, countOf, addProfile, renameProfile, setActive, deleteProfile, setColor } from './profiles.js';

export function createProfilesUi(ctx) {
  const { ST, ui, el, say, findAl } = ctx;
  const DEF = () => t('prof.default');
  const P = () => ST.project;
  const edit = (label, a, fn) => P().change(label, () => { const x = findAl(a.id); if (x) fn(x); }, { keys: P().keysOf('alignments', a.id) });
  const nameOf = (a, id) => profilesOf(findAl(a.id) || a, DEF()).find((p) => p.id === id)?.name || '';

  const act = {
    add(a) {
      const cur = findAl(a.id); if (!cur) return null;
      if (countOf(cur) >= MAX_PROFILES) { say(t('prof.said.max', { n: MAX_PROFILES })); return null; }
      let id = null;
      edit(t('prof.undo.add'), a, (x) => { id = addProfile(x, { name: t('prof.new'), defaultName: DEF() }); });
      if (id) say(t('prof.said.add', { name: nameOf(a, id) }));
      return id;
    },
    setActive(a, id) {
      const cur = findAl(a.id); if (!cur || id === (cur.profId || 'p1')) return;
      edit(t('prof.undo.active'), a, (x) => { setActive(x, id, DEF()); });
      say(t('prof.said.active', { name: nameOf(a, id), al: a.name }));
    },
    rename(a, id, name) {
      let r = null;
      edit(t('prof.undo.rename'), a, (x) => { r = renameProfile(x, id, name, DEF()); });
      if (!r?.ok) { say(t(r?.why === 'taken' ? 'prof.said.taken' : 'prof.said.empty')); return false; }
      return true;
    },
    remove(a, id) {
      const cur = findAl(a.id); if (!cur) return;
      if (countOf(cur) < 2) { say(t('prof.said.last')); return; }
      const nm = nameOf(a, id);
      edit(t('prof.undo.delete'), a, (x) => { deleteProfile(x, id, DEF()); });
      say(t('prof.said.delete', { name: nm }));
    },
    color(a, id, c) { edit(t('prof.undo.color'), a, (x) => { setColor(x, id, c, DEF()); }); },
  };

  // ---- the right-click menu, inside the window
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('pointerdown', onAway, true); } }
  function onAway(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
  function menu(x, y, a, id, back = null) {
    closeMenu();
    const cur = findAl(a.id); if (!cur) return;
    const list = profilesOf(cur, DEF()), me = list.find((p) => p.id === id); if (!me) return;
    const item = (key, icon, label, run, off = false) => el('button', { type: 'button', role: 'menuitem', className: 'cv-prof-menu-item', 'data-prof-act': key, disabled: off, onclick: () => { closeMenu(); run(); } }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    menuEl = el('div', { className: 'cv-prof-menu', role: 'menu', 'aria-label': t('prof.menu.label', { name: me.name }), 'data-prof-menu': id },
      el('div', { className: 'cv-prof-menu-head' }, el('span', { className: 'cv-prof-swatch', style: 'background: var(--layer-' + me.color + ')' }), ' ', me.name),
      item('active', me.active ? 'bi-check2-circle' : 'bi-record-circle', me.active ? t('prof.is.active') : t('prof.set.active'), () => act.setActive(a, id), me.active),
      item('rename', 'bi-pencil', t('prof.rename'), () => startRename(a, id)),
      item('delete', 'bi-trash3', t('prof.delete'), () => act.remove(a, id), list.length < 2));
    document.body.append(menuEl);
    const w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    menuEl.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
    menuEl.style.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + 'px';
    const btns = [...menuEl.querySelectorAll('button:not(:disabled)')];
    btns[0]?.focus();
    menuEl.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); back?.focus?.(); }
      else if (e.key === 'Tab') closeMenu();
    });
    document.addEventListener('pointerdown', onAway, true);
  }
  /** Rename from the menu: the alignment's Properties show that profile's name box, selected and focused. */
  function startRename(a, id) {
    if (ST.sel?.kind !== 'alignment' || ST.sel.id !== a.id) { ST.sel = { kind: 'alignment', id: a.id }; ST.selPvi = -1; ctx.refresh(); }
    const go = (n) => {
      const box = ui.props.querySelector('[data-prof-name="' + id + '"]');
      if (box) { box.scrollIntoView({ block: 'nearest' }); box.focus(); box.select?.(); } else if (n < 5) requestAnimationFrame(() => go(n + 1));
    };
    requestAnimationFrame(() => go(0));
  }

  // ---- the Properties section
  function block(a) {
    const set = P().profileSet(a), one = set.length < 2;
    const out = [el('h3', { className: 'cv-h3', 'data-al-profiles-h': '' }, t('prof.head')), el('p', { className: 'cv-note' }, t('prof.list.note'))];
    const rows = set.map((q) => {
      const activeBtn = el('button', { type: 'button', className: 'cv-x btn-icon-cc cv-prof-activebtn' + (q.active ? ' is-on' : ''), 'data-prof-active': q.id, 'aria-pressed': String(q.active), 'aria-label': q.active ? t('prof.is.active') : t('prof.set.active') + ': ' + q.name, title: q.active ? t('prof.is.active') : t('prof.set.active'),
        onclick: () => act.setActive(a, q.id) }, el('i', { className: 'bi ' + (q.active ? 'bi-record-circle-fill' : 'bi-circle'), 'aria-hidden': 'true' }));
      const sel = el('select', { className: 'cv-select cv-prof-color', 'data-prof-color': q.id, 'aria-label': t('prof.color', { name: q.name }), style: 'border-left: .6rem solid var(--layer-' + q.color + ')' },
        ...PROFILE_COLORS.map((c) => el('option', { value: c, selected: c === q.color }, t('prof.color.' + c))));
      sel.addEventListener('change', () => act.color(a, q.id, sel.value));
      const nm = el('input', { type: 'text', className: 'cv-input cv-prof-name', value: q.name, maxLength: 120, 'data-prof-name': q.id, 'aria-label': t('prof.name') });
      nm.addEventListener('change', () => { if (!act.rename(a, q.id, nm.value)) nm.value = nameOf(a, q.id); });
      nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nm.dispatchEvent(new Event('change')); } });
      const del = el('button', { type: 'button', className: 'cv-x', 'data-prof-delete': q.id, disabled: one, 'aria-label': t('prof.delete') + ': ' + q.name, title: t('prof.delete'), onclick: () => act.remove(a, q.id) }, el('i', { className: 'bi bi-x', 'aria-hidden': 'true' }));
      // s-3037: the element style of this profile's line (the active profile keeps its own beside the alignment)
      const cur = findAl(a.id) || a, es = q.active ? cur.profEs : (cur.profiles || []).find((p) => p.id === q.id)?.es;
      const esSel = styleSelect(el, stylesOf(P().state), ['Profile line'], es, (v) => edit(t('es.undo.assign'), a, (x) => { const target = q.active ? x : (x.profiles || []).find((p) => p.id === q.id); if (target) putStyle(target, q.active ? 'profEs' : 'es', v); }), { 'data-prof-es': q.id, 'aria-label': t('es.field.of', { name: q.name }), title: t('es.field'), style: 'flex:1 1 100%' });
      const row = el('li', { className: 'cv-prof-row' + (q.active ? ' is-active' : ''), 'data-prof-row': q.id, style: 'flex-wrap:wrap' }, activeBtn, sel, nm, del, esSel);
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY, a, q.id, nm); });
      return row;
    });
    out.push(el('ul', { className: 'cv-prof-list', 'data-prof-list': String(set.length) }, ...rows));
    out.push(el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-prof-add': '', title: t('prof.add.title'), disabled: set.length >= MAX_PROFILES, onclick: () => act.add(a) }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }), ' ', t('prof.add'))));
    return out;
  }

  // ---- the chips in the profile view's bar
  const chips = el('span', { className: 'cv-prof-chips', role: 'group', 'aria-label': t('prof.chips'), 'data-prof-chips': '', hidden: true });
  ui.profAl.after(chips);
  function paintChips(a) {
    if (!a) { chips.hidden = true; chips.replaceChildren(); return; }
    const set = P().profileSet(a);
    chips.hidden = false;
    const sig = JSON.stringify([a.id, set.map((q) => [q.id, q.name, q.color, q.active])]);
    if (chips.dataset.sig === sig) return;
    chips.dataset.sig = sig;
    chips.replaceChildren(...set.map((q) => {
      const b = el('button', { type: 'button', className: 'cv-prof-chip' + (q.active ? ' is-active' : ''), 'data-prof-chip': q.id, 'aria-pressed': String(q.active), title: t('prof.chip.title', { name: q.name }) },
        el('span', { className: 'cv-prof-swatch', style: 'background: var(--layer-' + q.color + ')' }), ' ', q.name);
      b.addEventListener('click', () => act.setActive(a, q.id));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); menu(e.clientX, e.clientY, a, q.id, b); });
      return b;
    }), el('button', { type: 'button', className: 'cv-x btn-icon-cc cv-prof-chip-add', 'data-prof-chip-add': '', 'aria-label': t('prof.add'), title: t('prof.add.title'), disabled: set.length >= MAX_PROFILES, onclick: () => act.add(a) }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' })));
  }

  return { block, paintChips, menu, startRename, act, closeMenu };
}

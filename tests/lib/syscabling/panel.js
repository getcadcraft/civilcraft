/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Systems cabling panel (0.13 LVS), the same in every host. mountPanel(root, host) draws the tab bar and the active tab from tabs.js.
 *
 * mountPanel(root, host) → { ctx, reload(), draw(), unmount() }
 * host = { id, t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), notes?: [text],
 *          levels() → [{ guid, name, elevation }],            the levels of the open model
 *          read() → the model JSON (ifc.js readModel) | throws when no model is open,
 *          commit(label, model, changes, extra?) → Promise,    writes the changes (ifc.js writeChanges) as one undo step; extra.settings = the settings to keep on the project
 *          selectionPoint?() → [x, y, z] | null }              where the selected element is (mm, world)
 */
import { cleanModel, newModel, takeChanges, DEFAULT_SETTINGS } from './model.js';
import { runChecks } from './checks.js';
import { cleanType, DEVICE_TYPES } from './catalog.js';
import { listTabs } from './tabs.js';
import './tabs-index.js';
import { el, CSS, tip } from './ui.js';

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('sc-panel-css')) document.head.append(el('style', { id: 'sc-panel-css' }, CSS));
  let model = newModel(), checks = null, active = 'devices', loaded = false, selected = '';
  try { const a = host.storage.get('tab'); if (a) active = a; } catch { /* storage is a convenience */ }
  const form = {};
  const status = el('p', { className: 'sc-note', role: 'status', 'data-sc-status': '' });
  const nav = el('div', { className: 'sc-tabs', role: 'tablist' });
  const body = el('div', { 'data-sc-body': '' });
  const panel = el('div', { className: 'sc-panel', 'data-sc-panel': '' });
  root.append(panel);
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'sc-note ' + cls; };

  /** The model from the open IFC file again; the checks with it. */
  function reload() {
    try { model = cleanModel(host.read()); loaded = true; checks = runChecks(model); }
    catch (e) { model = newModel(); loaded = false; checks = runChecks(model); say(e && e.key ? t(e.key) : e && e.message ? e.message : t('syscabling.nomodel'), 'sc-warn'); }
    return model;
  }
  const customTypes = () => { try { const v = host.storage.get('types'); return Array.isArray(v) ? v.map(cleanType) : []; } catch { return []; } };
  const ctx = {
    t, host, el, tip, form,
    get model() { return model; }, get checks() { return checks; }, get loaded() { return loaded; }, get selected() { return selected; }, get active() { return active; },
    levels() { try { return host.levels() || []; } catch { return []; } },
    types() { return [...DEVICE_TYPES, ...customTypes()]; },
    customTypes,
    saveType(raw) { const ty = cleanType(raw), list = customTypes().filter((x) => x.id !== ty.id); list.push(ty); try { host.storage.set('types', list); } catch { /* none */ } draw(); return ty; },
    removeType(id) { try { host.storage.set('types', customTypes().filter((x) => x.id !== id)); } catch { /* none */ } draw(); },
    say, reload, draw,
    select(id) { selected = id; draw(); },
    /** A form field kept across redraws: the value lives in ctx.form[key]. */
    bind(input, key, def = '') {
      if (form[key] === undefined) form[key] = def;
      if (input.type === 'checkbox') input.checked = !!form[key]; else input.value = form[key];
      const upd = () => { form[key] = input.type === 'checkbox' ? input.checked : input.value; };
      input.addEventListener('change', upd); input.addEventListener('input', upd);
      return input;
    },
    /** Change the model through the engine and write it to the IFC model (one undo step). fn(model) may return a text to show. */
    async apply(label, fn) {
      try {
        const text = fn(model);
        const ch = takeChanges(model);
        if (ch.put.length || ch.drop.length) await host.commit(label, model, ch);
        reload(); draw();
        if (text) say(String(text), 'sc-ok');
        return text;
      } catch (e) {
        takeChanges(model); reload(); draw();
        say(e && e.key ? t(e.key) : e && e.message ? e.message : String(e), 'sc-err');
        return null;
      }
    },
    /** Keep the project-wide settings (checks tab) on the IfcProject. */
    async saveSettings(values) {
      try { model.settings = { ...DEFAULT_SETTINGS, ...model.settings, ...values }; await host.commit(t('syscabling.settings.label'), model, { put: [], drop: [] }, { settings: model.settings }); reload(); draw(); say(t('syscabling.settings.saved'), 'sc-ok'); }
      catch (e) { say(e && e.key ? t(e.key) : e && e.message ? e.message : String(e), 'sc-err'); }
    },
  };

  function draw() {
    nav.replaceChildren();
    const tabs = listTabs();
    if (!tabs.some((x) => x.id === active)) active = tabs[0].id;
    for (const tab of tabs) {
      nav.append(el('button', { type: 'button', role: 'tab', 'aria-selected': tab.id === active ? 'true' : 'false', 'data-sc-tab': tab.id, onclick: () => { active = tab.id; try { host.storage.set('tab', active); } catch { /* none */ } draw(); } }, t(tab.title)));
    }
    body.replaceChildren();
    const cur = tabs.find((x) => x.id === active);
    try { cur.render(body, ctx); } catch (e) { body.append(el('p', { className: 'sc-err' }, e && e.message ? e.message : String(e))); }
    panel.replaceChildren(el('p', { className: 'sc-note' }, t('syscabling.intro')), nav, status, body, ...(host.notes || []).map((n) => el('p', { className: 'sc-note' }, n)), el('p', { className: 'sc-note', 'data-sc-notice': '' }, t('syscabling.notice')));
  }
  reload(); draw();
  return { ctx, root: panel, reload, draw, result: () => checks, model: () => model, unmount() { panel.remove(); } };
}

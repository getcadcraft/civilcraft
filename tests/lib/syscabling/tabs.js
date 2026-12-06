/* SPDX-License-Identifier: Apache-2.0 */
/**
 * tabs.js — the panel-tab registry of the Systems cabling add-on (0.13 LVS). Each lane puts its tab in its OWN file and registers it here:
 *
 *   import { registerTab } from './tabs.js';
 *   registerTab({ id: 'cabinet', order: 40, title: 'syscabling.tab.cabinet', render(body, ctx) { … } });
 *
 * then adds ONE line `import './tab-cabinet.js';` to tabs-index.js. `render(body, ctx)` is called on every redraw of the active tab and fills `body`.
 * ctx (see panel.js): { t, host, model, checks, el/ui helpers via ui.js, say(text, cls), apply(label, fn), reload(), draw(), select(nodeId), selected, levels() }.
 *   ctx.apply(label, fn) runs fn(model) (the engine's functions change the model and record what changed), writes the changes into the IFC model as ONE undo
 *   step, reads the model again and redraws; fn may return a text to show. Never write the IFC from a tab any other way.
 */
const TABS = new Map();
export function registerTab(def) {
  if (!def || !def.id || typeof def.render !== 'function') throw new Error('syscabling: a tab needs an id and a render function');   // i18n-ignore: for the developer who adds a tab;
  TABS.set(def.id, { order: 100, ...def });
}
export const listTabs = () => [...TABS.values()].sort((a, b) => a.order - b.order);
export const unregisterTab = (id) => TABS.delete(id);

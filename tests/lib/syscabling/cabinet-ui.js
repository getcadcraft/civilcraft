/* SPDX-License-Identifier: Apache-2.0 */
/** cabinet-ui.js — small page helpers shared by the Cabinet and Rack tabs (0.13 LVS.3, LVS.6). DOM code; the engines stay in cabinet*.js and rack*.js. */
import { el, button, icon, tip } from './ui.js';

/** An SVG text made by our own drawing code (every text in it is escaped there) as a node: parsed, never put in as HTML. */
export function svgNode(text, attrs = {}) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = document.importNode(doc.documentElement, true);
  svg.removeAttribute('width');
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.maxWidth = '100%'; svg.style.display = 'block';
  return svg;
}

/** Select an element of the model (by GlobalId) in the app. → true when the host did it. */
export function selectInModel(ctx, guid) {
  try { return !!(guid && ctx.host && typeof ctx.host.selectGuid === 'function' && ctx.host.selectGuid(guid)); } catch { return false; }
}
/** The GlobalId of the element selected in the app, or ''. */
export function selectedGuid(ctx) {
  try { return (ctx.host && typeof ctx.host.selectionGuid === 'function' && ctx.host.selectionGuid()) || ''; } catch { return ''; }
}
/** A small button that selects an element in the model; says so in a tooltip. */
export function modelButton(ctx, label, guid, attrs = {}) {
  return el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary sc-btn', onclick: () => { if (!selectInModel(ctx, guid)) ctx.say(ctx.t('syscabling.cab.noselect'), 'sc-warn'); else ctx.say(ctx.t('syscabling.cab.selected', { name: label }), 'sc-ok'); }, ...tip(ctx.t('syscabling.cab.selectmodel.tip')), ...attrs }, icon('cursor'), ' ', ctx.t('syscabling.cab.selectname', { name: label }));
}
/** Open another tab of the panel (its button is in the same panel). */
export function openTab(body, id) {
  const b = body.closest('[data-sc-panel]') && body.closest('[data-sc-panel]').querySelector('[data-sc-tab="' + id + '"]');
  if (b) b.click();
  return !!b;
}
export { button };

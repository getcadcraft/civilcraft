/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hub.js — browser glue between the independent patch-set modules and CivilCraft 0.16's host.
 * Loaded by the two small patches in `devshell/site/assets/js/app-addons.js` and `app/civilcraft.js`.
 */
import { createAddonToolsHub, validateArgs } from './addon-tools-hub.js';

let hub = null;
let seq = 0;
let controlRef = null;   // set later, when app/civilcraft.js registers the tools on fileHost.control

/** Parse an MCP tools/call answer coming from host.control.handle(). */
function parseToolAnswer(answer) {
  if (!answer) return null;
  if (answer.error) return { ok: false, reason: answer.error.message || String(answer.error) };
  const r = answer.result !== undefined ? answer.result : answer;
  if (r && Array.isArray(r.content)) {
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    if (r.isError) return { ok: false, reason: text };
    try { return JSON.parse(text); } catch { return { ok: true, text }; }
  }
  return r;
}

/** Call any registered CivilCraft tool through the local control dispatcher. */
export async function callThroughHost(control, name, args = {}) {
  if (!control || typeof control.handle !== 'function') return { ok: false, reason: 'control-dispatcher-unavailable' };
  // Catalog delegates use public MCP names ("civil_water_describe"), while the app's own
  // dispatcher registers local names ("water_describe"); publicName() adds the prefix at the bridge.
  const local = String(name || '').startsWith('civil_') ? String(name).slice(6) : String(name || '');
  const answer = await control.handle({
    jsonrpc: '2.0', id: 'addon-bridge-' + (++seq), method: 'tools/call',
    params: { name: local, arguments: args },
  }, 'addon-bridge-internal');
  return parseToolAnswer(answer);
}

/** Settings row order comes from the rendered checkboxes when Settings is open (T10). */
function domRowOrder() {
  if (typeof document === 'undefined') return [];
  return [...document.querySelectorAll('[data-addon-toggle]')].map((el) => el.getAttribute('data-addon-toggle')).filter(Boolean);
}

/** Page through ui_list with small pages (100 stay below the 64 KB MCP result limit). */
async function allUiControls(filter) {
  const out = [];
  let offset = 0;
  for (let page = 0; page < 24; page++) {
    const r = await callThroughHost(controlRef, 'ui_list', { offset, limit: 100, ...(filter ? { filter } : {}) });
    const list = r && Array.isArray(r.controls) ? r.controls : [];
    out.push(...list);
    if (!r || r.next_offset === undefined || r.next_offset === null || r.next_offset <= offset) break;
    offset = r.next_offset;
  }
  return out;
}

/** Match a stable key or legacy id, ignoring positional disambiguator suffixes. */
function matchControl(controls, ref) {
  const s = String(ref || '');
  const base = s.replace(/(?:~\d+)+$/, '');
  return controls.find((c) => c.id === s || c.key === s || c.legacyId === s)
    || controls.find((c) => c.id === base || c.key === base || String(c.id || '').replace(/(?:~\d+)+$/, '') === base)
    || null;
}

/** Narrow by ui_list filter first, then fall back to full paging. */
async function pickControl(ref) {
  const word = String(ref || '').replace(/^(?:[a-z]+:|#)/, '').replace(/(?:~\d+)+$/, '')
    .replace(/[-_]+/g, ' ').trim().slice(0, 80);
  if (word) {
    const hit = matchControl(await allUiControls(word), ref);
    if (hit) return hit;
  }
  return matchControl(await allUiControls(), ref);
}

/** Create a hub with a live control reference (control is attached when app/civilcraft.js registers tools). */
function makeHub(opts = {}) {
  const h = createAddonToolsHub({
    app: opts['app'] || 'civilcraft',
    getLoader: () => window.ccAddons?.loader || null,
    callTool: (name, args) => callThroughHost(controlRef, name, args),
    getRows: domRowOrder,
    allowedPath: (p) => {
      const files = controlRef && controlRef.files;
      if (!files || typeof files.resolve !== 'function') return true;
      try { return !!files.resolve(String(p)); } catch { return false; }
    },
    uiAdapter: {
      list: allUiControls,
      press: async (ref) => {
        const control = await pickControl(ref);
        if (!control) return { ok: false, reason: 'control-not-found' };
        const hit = await callThroughHost(controlRef, 'ui_press', { id: control.id });
        return hit && hit.error ? { ok: false, reason: hit.error } : { ok: true, control };
      },
      type: async (ref, text) => {
        const control = await pickControl(ref);
        if (!control) return { ok: false, reason: 'control-not-found' };
        const hit = await callThroughHost(controlRef, 'ui_type', { id: control.id, text });
        return hit && hit.error ? { ok: false, reason: hit.error } : { ok: true, control };
      },
    },
  });
  window.ccAddonTools = {
    app: 'civilcraft', apiVersion: '1.6', hub: h,
    loader: (L) => h.setLoader(L),
    api: (addonId, track) => h.apiFor(addonId, track),
  };
  return h;
}

/** Called before AddonLoader starts: provides apiFor / granted even before fileHost.control exists. */
export function ensureHub(opts = {}) {
  if (typeof window === 'undefined') return null;
  if (window.ccAddonTools && window.ccAddonTools.hub) return window.ccAddonTools.hub;
  return makeHub(opts);
}

/**
 * Called from app/civilcraft.js once fileHost.control exists: rebuild the hub with the live dispatcher
 * wired in (so delegate / uiAdapter / path checks work), carry over state, and register all tools.
 */
export function registerHubTools(control, opts = {}) {
  controlRef = control || null;
  const old = typeof window !== 'undefined' ? window.ccAddonTools?.hub : null;
  const h = makeHub(opts);
  if (old) {
    for (const [id, on] of old.grantedEntries ? old.grantedEntries() : []) h.setGranted(id, on);
    const L = old.currentLoader ? old.currentLoader() : null;
    if (L) h.setLoader(L);
  }
  hub = h;
  if (!control || typeof control.tool !== 'function') return h;
  for (const def of h.toolDefinitions()) {
    try { control.tool(def); } catch (e) { console.warn('addon tool registration failed', def.name, e); }
  }
  return h;
}

export { validateArgs };

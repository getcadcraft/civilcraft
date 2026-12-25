/* SPDX-License-Identifier: Apache-2.0 */
/**
 * civil-addon-host.js — CivilCraft's own add-on loader (TZ-002, add-on API 1.5 / A.3, manifest "addons": "own").
 *
 * It keeps the shell's contract (window.ccAddons, account add-ons mount, Settings › Add-ons, importers/exporters,
 * rules and model host) while giving CivilCraft its own makeApi: sharedApi plus the gated model write API from
 * addons/civilcraft-api.js. Publishing window.ccAddons happens BEFORE `await loader.start()`, because
 * app-addons-account-mount.js, app-fields.js and app-start-tip.js wait for it.
 *
 * DOM-free: bootCivilAddons({ getProject, ... }) can be called in Node tests with injected fetchJson/importer/
 * storage/packages; in the page civilcraft.js calls it with `getProject: () => ST.project`.
 */

import { AddonLoader, sharedApi, hostApi, cleanAddonData, readVendorPins } from './addons.js';
import { installTrust, bundledOnly, NO_PACKAGES } from './addons/trust.js';
import { civilApi } from './addons/civilcraft-api.js';
import { Project } from './project.js';

export const API_VERSION = '1.5';

/** The `#cc-addons` config printed by the shell (absent for "addons": "own": use this build's own URL). */
export function readAddonConfig(doc = typeof globalThis.document !== 'undefined' ? globalThis.document : null) {
  let cfg = {};
  try {
    const tag = doc && doc.getElementById && doc.getElementById('cc-addons');
    if (tag) cfg = JSON.parse(tag.textContent) || {};
  } catch { /* no config */ }
  return {
    app: 'civilcraft', appName: 'CivilCraft', apiVersion: API_VERSION, bundled: true,
    build: new URL('./', import.meta.url).href,
    ...cfg,
  };
}

async function fetchJsonQuiet(u) {
  try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; }
}

/**
 * Start CivilCraft's add-on loader. Never throws on a bad add-on (AddonLoader.isolates them); resolves with
 * window.ccAddons once discovery and activations are done.
 */
export async function bootCivilAddons(opts = {}) {
  const cfg = { ...readAddonConfig(), ...(opts.cfg || {}) };
  const win = typeof globalThis.window !== 'undefined' ? globalThis.window : globalThis;
  if (opts.trust !== false) installTrust(AddonLoader);
  const packages = bundledOnly() ? NO_PACKAGES : opts.packages;

  const registry = {
    importers: new Map(), exporters: new Map(), listeners: new Set(),
    changed() { for (const fn of this.listeners) { try { fn(); } catch { /* app */ } } },
  };
  const getProject = opts.getProject || (() => {
    const h = win.ccAddonModel || globalThis.ccAddonModel;
    return h && typeof h.read === 'function' ? h.read((p) => p) : null;
  });
  const makeApi = (base, addon) => civilApi(sharedApi(base, addon, registry), addon, {
    getProject,
    ...(typeof opts.stamp === 'function' ? { stamp: opts.stamp } : {}),
  });
  // Store builds (A.11): no installed packages and no demo generator in the bundled set.
  const fetchJson = opts.fetchJson || (async (u) => {
    if (cfg.bundled === false && /\/addons\/index\.json$/.test(u)) return null;
    const j = await fetchJsonQuiet(u);
    if (packages === NO_PACKAGES && j && Array.isArray(j.addons)) return { ...j, addons: j.addons.filter((id) => id !== 'model-edit-demo') };
    return j;
  });
  const loader = new AddonLoader({
    app: cfg.app, appName: cfg.appName, apiVersion: cfg.apiVersion || API_VERSION,
    base: opts.base || new URL('./addons/', import.meta.url).href,
    vendorPins: readVendorPins(),
    fetchJson,
    makeApi,
    ...(packages !== undefined ? { packages } : {}),
    ...(opts.storage !== undefined ? { storage: opts.storage } : {}),
    ...(opts.importer !== undefined ? { importer: opts.importer } : {}),
    ...(opts.pkgCache !== undefined ? { pkgCache: opts.pkgCache } : {}),
  });

  const api = {
    ...hostApi(registry),
    loader,
    list: () => loader.list(),
    installPackage: (p) => loader.installPackage(p),
    uninstall: (id) => loader.uninstall(id),
    importers: () => [...registry.importers.values()],
    exporters: () => [...registry.exporters.values()],
    importerFor: (name) => {
      const n = String(name || '').toLowerCase();
      return [...registry.importers.values()].find((e) => e.extensions.some((x) => n.endsWith(x))) || null;
    },
    onChange: (fn) => { registry.listeners.add(fn); loader.on(fn); return () => registry.listeners.delete(fn); },
  };
  // sharedApi's model host: use the app's read-only facade (or an injected one in tests). `read` is kept as-is for
  // backwards compatibility; writes go exclusively through the gated API built by civilApi.
  api.setModelHost(opts.modelHost || win.ccAddonModel || globalThis.ccAddonModel || {
    current: () => { const p = getProject(); return p ? { name: p.state.name || '' } : null; },
    read: (fn) => fn(getProject()),
  });
  win.ccAddons = api;   // published before loader.start() — the shell's mount points wait for it
  await loader.start();
  return api;
}

export { cleanAddonData, Project };
export default bootCivilAddons;

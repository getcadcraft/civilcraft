/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — every word a person reads comes from the add-on (api.t) or the shell language files (ccShellT). */
/**
 * app-addons.js — add-ons in every app, started by the shell (0.4 item A.6, session shell). app-shell.inc loads it as a
 * module on every app page whose build carries the loader (dev/addons.js) and does not run its own (manifest
 * "addons": "own" — CadCraft once A.3 lands). It imports the build's own addons.js (so add-ons are found next to the
 * build) and starts an AddonLoader with the API every app shares:
 *
 *   api.ui.toolbarGroup({ id, label, tools: [{ id, label, icon: 'bi-…', title, run() }] })   → a group in the app's toolbar
 *   api.ui.panelSection({ id, title, side: 'right' | 'left', render(el) })                   → a section in a side panel
 *   api.ui.settingsSection({ id, title, render(fieldset), reset() })                         → a fieldset in Settings
 *   api.files.importer({ id, label, extensions: ['.xyz'], read: async (file) => data })      → listed for the app
 *   api.files.exporter({ id, label, extension: '.xyz', mime, write: async (doc) => data })  → listed for the app
 * Each returns the element (or the entry) and is removed again when the add-on is switched off. The app's own commands
 * (CadCraft's def(), custom objects …) are each app's API on top (A.3, later items), passed in by the app's own loader.
 *
 * Importers and exporters are a registry the app reads when it opens or exports (window.ccAddons.importers() /
 * .exporters() / .importerFor(fileName)); an app that has not wired them in yet simply does not offer them.
 *
 * Config: <script type="application/json" id="cc-addons">{app, appName, build (URL of the build folder), bundled
 * (addons/index.json exists), apiVersion}</script>, printed by app-shell.inc.
 */
import './app-addon-license.js';   // window.ccAddonLicense / ccAddonLicenseGate: api.license for paid items (0.8 AL.15)

export const SHARED_API_VERSION = '1.4';   // 1.4 (0.8 REG.1 step 4): api.ui.panelTab, api.rules, api.model (addons.js hostApi)

/** Start the shell's loader for this page (once). Resolves with window.ccAddons, or null when there is nothing to do. */
export async function boot(cfg) {
  if (!cfg || !cfg.app || !cfg.build) return null;
  if (window.ccAddons) return window.ccAddons;
  const mod = await import(new URL('addons.js', new URL(cfg.build, location.href)).href);
  if (typeof mod.sharedApi !== 'function') return null;   // an older copy of the loader
  // installed packages load only with getcadcraft.com's signature (A.8, session addons: the build's addons/trust.js)
  let trust = null;
  try { trust = await import(new URL('addons/trust.js', new URL(cfg.build, location.href)).href); trust.installTrust(mod.AddonLoader); } catch { /* a build without it: nothing installed loads */ }
  const registry = {
    importers: new Map(), exporters: new Map(), listeners: new Set(),
    changed() { for (const fn of this.listeners) { try { fn(); } catch { /* app */ } } },
  };
  let pluginHost = null;
  if (cfg.app === 'civilcraft') {
    try {
      const toolsMod = await import(new URL('addon-tools/addon-tools-hub.js', new URL(cfg.build, location.href)).href);
      toolsMod.installToolHub({ app: cfg.app });
    } catch (e) { try { console.warn('add-on tools hub:', e); } catch { /* no console */ } }
    // ТЗ-004.01: install the plugin host (identity, ABI, scripts, storage, net, process, updates, reports).
    try {
      const phTag = document.getElementById('cc-plugin-host');
      const phCfg = phTag ? JSON.parse(phTag.textContent) : {};
      const hostMod = await import(new URL('plugin-host/index.js', new URL(cfg.build, location.href)).href);
      pluginHost = hostMod.installPluginHost({ app: cfg.app, config: { ...phCfg, bundledOnly: !!(window.ccEdition && window.ccEdition.addons === 'bundled') } });
      registry.pluginHost = pluginHost;
    } catch (e) { try { console.warn('plugin host:', e); } catch { /* no console */ } }
  }
  const loader = new mod.AddonLoader({
    app: cfg.app, appName: cfg.appName, apiVersion: cfg.apiVersion || SHARED_API_VERSION,
    ...(pluginHost ? { abi: pluginHost.abi, pluginHost } : {}),
    base: new URL('addons/', new URL(cfg.build, location.href)).href,
    // No addons/index.json in the build: do not ask for it (a 404 would land in the console of every app).
    fetchJson: cfg.bundled ? undefined : async (u) => (/\/addons\/index\.json$/.test(u) ? null : fetchJsonQuiet(u)),
    makeApi: (base, addon) => {
      const shared = mod.sharedApi(base, addon, registry);
      return pluginHost ? { ...shared, ...pluginHost.apiFor(addon) } : shared;
    },
    ...(trust && trust.bundledOnly && trust.bundledOnly() ? { packages: trust.NO_PACKAGES } : {}),   // a store build (A.11, session addons)
  });
  const api = {
    ...(typeof mod.hostApi === 'function' ? mod.hostApi(registry) : {}),   // rules(), onRules(), setModelHost(), modelChanged() — the app attaches its model (add-on API 1.4)
    loader,
    reload: (id) => loader.reloadAddon(id),
    openSettings: (id) => mod.openAddonSettings(id),
    list: () => loader.list(),
    installPackage: (p) => loader.installPackage(p),
    uninstall: (id) => loader.uninstall(id),
    importers: () => [...registry.importers.values()],
    exporters: () => [...registry.exporters.values()],
    importerFor: (name) => { const n = String(name || '').toLowerCase(); return [...registry.importers.values()].find((e) => e.extensions.some((x) => n.endsWith(x))) || null; },
    onChange: (fn) => { registry.listeners.add(fn); loader.on(fn); return () => registry.listeners.delete(fn); },
  };
  // Persist signed add-on packages in the loader's store so in-app updates survive a restart.
  if (pluginHost && typeof pluginHost.setUpdateStore === 'function') pluginHost.setUpdateStore(loader.packages);
  window.ccAddons = { ...api, ...(pluginHost ? { pluginHost } : {}) };
  if (window.ccAddonTools && window.ccAddonTools.hub) window.ccAddonTools.hub.setLoader(loader);
  await loader.start();
  // Silent signed startup check + in-app install (origin comes from local config, never from code).
  if (pluginHost && typeof pluginHost.autoUpdate === 'function') {
    pluginHost.autoUpdate(loader).catch((e) => { try { console.warn('add-on auto-update:', e); } catch { /* quiet */ } });
  }
  return window.ccAddons;
}
async function fetchJsonQuiet(u) { try { const r = await fetch(u, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch { return null; } }

// Start on the page (module scripts run after the page is parsed, after the app's own entry module).
const tag = typeof document !== 'undefined' ? document.getElementById('cc-addons') : null;
if (tag) {
  let cfg = null;
  try { cfg = JSON.parse(tag.textContent); } catch { cfg = null; }
  boot(cfg).catch((e) => { try { console.warn('add-ons did not start:', e); } catch { /* no console */ } });
}

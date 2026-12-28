/* SPDX-License-Identifier: Apache-2.0 */
/**
 * index.js — CivilCraft plugin host installation (ТЗ-004.01 H1–H8).
 *
 * Called by devshell/site/assets/js/app-addons.js before AddonLoader starts:
 *   const host = installPluginHost({ app: 'civilcraft', config });
 * It creates host_id / trusted_clock, the failure journal, debug scripts folder access, private
 * plugin storage, allowlisted net, process spawning, limit profiles, signed updates and the Markdown
 * report window. Strictly additive: the 27 stock add-ons (which declare `api`/`entry`, not `abi`)
 * keep their existing API and behaviour.
 */

import { CIVIL_HOST_ABI, HOST_APP, LIMIT_PROFILES, hostBinding, validateDescribe } from './abi.js';
import { getHostId, createTrustedClock, memoryStorage } from './identity.js';
import { createFailureLog } from './failures.js';
import { createLimitGovernor } from './limits.js';
import { createScriptsHost } from './scripts.js';
import { createPluginStorage } from './storage.js';
import { createNetHost, NET_LIMITS } from './net.js';
import { createProcessHost } from './process.js';
import { createUpdateManager } from './updates.js';
import { createReportsHost } from './reports.js';
import { createAutoUpdater } from './auto-update.js';
import { showMarkdownReport } from './markdown.js';

const g = typeof globalThis !== 'undefined' ? globalThis : {};
const slug = (s) => String(s || '').replace(/[^a-z0-9_]/g, '_').slice(0, 40);
const PANEL_CSS = `
.cc-ph-panel{display:flex;flex-direction:column;gap:8px;color:var(--ink,#17202b)}
.cc-ph-panel input[type=search],.cc-ph-panel-list button,.cc-ph-panel-list .cc-ph-item{width:100%;box-sizing:border-box;background:var(--sheet-2,#fff);color:var(--ink,#17202b);border:1px solid var(--line,#c6d0de);border-radius:5px;font:inherit;font-size:13px}
.cc-ph-panel input[type=search]{padding:6px 8px}
.cc-ph-panel-list{display:flex;flex-direction:column;gap:6px}
.cc-ph-panel-list button,.cc-ph-panel-list .cc-ph-item{display:block;padding:8px 10px;text-align:left;cursor:pointer}
.cc-ph-panel-list button:hover,.cc-ph-panel-list .cc-ph-item:hover{background:var(--grid,#eef3fa);border-color:var(--line,#c6d0de)}
`;

function injectPanelCss(doc) {
  if (!doc.getElementById('cc-plugin-host-panel-css')) {
    const s = doc.createElement('style');
    s.id = 'cc-plugin-host-panel-css';
    s.textContent = PANEL_CSS;
    (doc.head || doc.documentElement).append(s);
  }
}

export function installPluginHost({
  app = HOST_APP,
  config = {},
  storage = null,
  fs = null,
  path = null,
  crypto = null,
  spawnFn = null,
  fetchFn = null,
  activity = null,
  now = null,
} = {}) {
  const st = storage || (() => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } })();
  // A desktop shell can inject an fs/path adapter for the user-selected debug folder (H3); a browser has none.
  const fsAdapter = fs || config.fs || g.ccPluginHostFs || (typeof window !== 'undefined' && window.ccPluginHostFs) || null;
  const pathAdapter = path || config.path || g.ccPluginHostPath || (typeof window !== 'undefined' && window.ccPluginHostPath) || null;
  const clock = createTrustedClock({ storage: st });
  const host_id = getHostId({ storage: st, crypto });
  const instance_id = String(config.instance_id || st && st.getItem('cc.instance_id') || host_id).slice(0, 80);
  const trustedNow = () => (typeof now === 'function' ? now() : clock.now());
  const binding = hostBinding({ host_id, abi: config.abi || CIVIL_HOST_ABI, now: trustedNow, clock, instance_id, app });
  const failures = createFailureLog({ storage: st, activity: activity || (typeof window !== 'undefined' ? window.ccActivity : null), now: trustedNow });
  const governor = createLimitGovernor({ profile: config.limitProfile || 'standard' });

  const scripts = createScriptsHost({
    allowedDir: config.scriptsDir || (st && st.getItem('cc.plugin.scripts_dir')) || null,
    fs: fsAdapter, path: pathAdapter,
  });
  const net = createNetHost({
    allowedOrigins: config.allowedOrigins || [
      'https://civilcraft-scripts-api.dronov-dmitry-bim.workers.dev',
      'https://civilcraft-scripts.pages.dev',
      'https://api.open-meteo.com',   // real elevations for script 03 (topography from coordinates)
    ],
    consent: !!(st && st.getItem('cc.plugin.net_consent') === '1'),   // off by default until explicit consent
    fetchFn: fetchFn || null,
    now: trustedNow,
    // No request-count limit for the first-party script plugin (a 20x20 grid needs 5 elevation
    // requests plus licence/update checks); allowlist, consent, timeout and size limits stay.
    limits: { ...NET_LIMITS, maxRequests: 0 },
  });
  const allowProcess = !!(st && st.getItem('cc.plugin.process_consent') === '1');
  const proc = createProcessHost({
    spawnFn: spawnFn || config.spawnFn || null,
    pluginDir: config.pluginDir || null, binary: config.binary || null,
    fs: fsAdapter, path: pathAdapter,
    activity: activity || (typeof window !== 'undefined' ? window.ccActivity : null),
    now: trustedNow,
  });
  const updates = createUpdateManager({
    store: config.updateStore || null, fetchFn, now: trustedNow,
    bundledOnly: !!config.bundledOnly, devMode: !!(st && st.getItem('cc-addons-dev') === '1'),
  });

  const reports = createReportsHost();
  const openReport = (opts = {}) => showMarkdownReport({
    ...opts,
    onSave: opts.onSave || ((text, title) => reports.saveAs({ text, title })),
  });
  const apiFor = (addon) => {
    const perms = new Set((addon && addon.manifest && addon.manifest.permissions) || []);
    const store = perms.has('storage') ? createPluginStorage({ storage: st, hostId: host_id, instanceId: instance_id, addonId: addon.id }) : null;
    return {
      host: {
        ...binding,
        errors: (filter = {}) => failures.list(filter),
        openReport,
        limits: { profiles: LIMIT_PROFILES, profile: () => governor.profile, setProfile: (n) => governor.setProfile(n), run: (fn, o) => governor.run(fn, o) },
        ...(perms.has('process') && allowProcess ? { spawn: (args, opts) => proc.spawn(args, opts) } : {}),
      },
      pluginFunctions: {},
      errors: () => failures.list(),
      report: {
        show: ({ title, text, format, script, onClose } = {}) => openReport({
          title: title || (addon.manifest && addon.manifest.name) || 'Report',
          markdown: text ?? '',
          format: format === 'markdown' && perms.has('report.markdown') ? 'markdown' : 'text',
          ...(script ? { onSave: (body, ttl) => reports.saveAs({ text: body, title: ttl, script }) } : {}),
          ...(typeof onClose === 'function' ? { onClose } : {}),
        }),
      },
      openWindow: (winId, options = {}) => {
        const { title, text, markdown, format } = options;
        const win = (addon.descriptor && addon.descriptor.windows || []).find((w) => w.id === String(winId));
        const fmt = format || (win ? win.format : 'text');
        return openReport({
          title: title || (win && win.title) || 'Report',
          markdown: text ?? markdown ?? '',
          format: fmt === 'markdown' && perms.has('report.markdown') ? 'markdown' : 'text',
          ...(typeof options.onClose === 'function' ? { onClose: options.onClose } : {}),
        });
      },
      ...(perms.has('scripts') ? { scripts: {
        list: () => scripts.list(), read: (name) => scripts.read(name),
        readIfc: (name) => scripts.readPath(name, { ext: '.ifc', maxBytes: 20 * 1024 * 1024 }),
      } } : {}),
      ...(perms.has('report.markdown') ? { reports } : {}),
      ...(store ? { store } : {}),
      ...(perms.has('net') ? { net } : {}),
      ...(perms.has('update') ? { updates } : {}),
    };
  };

  /** Validate a plugin's describe() at load time; record a failure with plugin version in Activity. */
  async function validatePlugin(e, mod) {
    const version = (e.manifest && e.manifest.version) || '';
    const fail = (reason, detail) => {
      failures.record({ addonId: e.id, version, code: reason, reason: detail, phase: 'describe' });
      return { ok: false, reason, detail, descriptor: null };
    };
    if (!mod || typeof mod.describe !== 'function') return fail('describe', 'describe() is required');
    try {
      const r = await governor.run((ctx) => mod.describe(binding, ctx), { timeoutMs: 5000 });
      const v = validateDescribe(r, e.manifest, { abi: binding.abi });
      if (!v.ok) return fail(v.reason, v.detail);
      e.descriptor = v.descriptor;
      return v;
    } catch (err) {
      return fail(err && err.code === 'timeout' ? 'timeout' : 'describe', err && err.message);
    }
  }

  /** Publish descriptor functions/tools through window.ccAddonTools (ТЗ-003, H7). */
  function registerDescriptorTools(e, api) {
    const hub = (typeof window !== 'undefined' && window.ccAddonTools) || g.ccAddonTools || null;
    const d = e.descriptor;
    if (!hub || hub.app !== app || !d || !api || !api.tools) return [];
    const out = [];
    const all = [...d.functions, ...d.tools];
    for (const f of all) {
      const name = 'civil_addon_' + slug(e.id) + '_' + slug(f.name);
      const def = {
        name, group: f.rights[0] || 'read', addon: e.id,
        description: f.description || (e.manifest.name + ': ' + f.name),
        inputSchema: { type: 'object', properties: {}, additionalProperties: true },
        async run(input = {}) {
          if (typeof hub.isGranted === 'function' && !hub.isGranted(e.id)) {
            throw new Error('Assistant tools from add-ons are off for ' + e.id);
          }
          const fn = (e.api && e.api.pluginFunctions && e.api.pluginFunctions[f.name]) || (e.mod && e.mod[f.name]);
          if (typeof fn !== 'function') throw new Error('Plugin function is not implemented: ' + f.name);
          return governor.run((ctx) => fn(input, ctx));
        },
      };
      const off = api.tools.add(def);
      if (typeof api.onDeactivate === 'function') api.onDeactivate(off);
      out.push(def);
    }
    return out;
  }

  /** Register the panel declared by describe() via api.ui.panelSection; items/search come from the plugin. */
  function mountDescriptorPanel(e, api) {
    const d = e.descriptor;
    const doc = typeof document !== 'undefined' ? document : null;
    if (!d || !d.panel || !api || !api.ui || typeof api.ui.panelSection !== 'function' || !doc) return null;
    injectPanelCss(doc);
    const box = doc.createElement('div');
    box.className = 'cc-ph-panel';
    const list = doc.createElement('div');
    list.className = 'cc-ph-panel-list';
    const refresh = async () => {
      let items = [];
      try {
        const src = typeof e.mod.panelItems === 'function' ? await e.mod.panelItems(query) : (d.panel.items || []);
        items = Array.isArray(src) ? src : [];
      } catch (err) {
        failures.record({ addonId: e.id, version: (e.manifest && e.manifest.version) || '', code: 'panel', reason: err && err.message, phase: 'panel' });
      }
      list.textContent = '';
      for (const it of items.slice(0, 200)) {
        const row = doc.createElement('button');
        row.type = 'button';
        row.className = 'cc-ph-item';
        row.textContent = typeof it === 'string' ? it : String(it.title || it.label || it.id || '');
        row.addEventListener('click', () => {
          try { if (typeof e.mod.panelAction === 'function') e.mod.panelAction(typeof it === 'string' ? it : it.id || it.title); }
          catch (err) { failures.record({ addonId: e.id, version: (e.manifest && e.manifest.version) || '', code: 'panel_action', reason: err && err.message, phase: 'panel' }); }
        });
        list.append(row);
      }
    };
    let query = '';
    if (d.panel.search) {
      const inp = doc.createElement('input');
      inp.type = 'search'; inp.placeholder = 'Search';
      inp.addEventListener('input', () => { query = inp.value; refresh(); });
      box.append(inp);
    }
    box.append(list);
    const sec = api.ui.panelSection({ id: d.panel.id, title: d.panel.title, side: d.panel.side, render: (body) => body.append(box) }) || null;
    if (typeof api.onDeactivate === 'function') api.onDeactivate(() => { if (sec && sec.remove) sec.remove(); box.remove(); });
    refresh();
    return sec;
  }

  const host = {
    app, binding, host_id, instance_id, abi: binding.abi, clock, now: trustedNow,
    limits: governor, failures, scripts, net, process: proc, updates,
    openReport, apiFor, reports,
    setUpdateStore: (s) => updates.setStore(s),
    autoUpdate: (loader) => createAutoUpdater({
      updates, loader, fetchFn, now: trustedNow, storage: st,
    })(),
    validatePlugin, registerDescriptorTools, mountDescriptorPanel,
    setScriptsDir: (dir) => scripts.configure(dir),
    memoryStorage,
  };
  if (typeof window !== 'undefined') window.ccPluginHost = host;
  return host;
}

export default installPluginHost;

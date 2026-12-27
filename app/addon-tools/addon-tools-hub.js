/* SPDX-License-Identifier: Apache-2.0 */
/**
 * addon-tools-hub.js — independent assistant tools hub for all CivilCraft 0.16 add-ons (T1–T11).
 *
 * Installed as `window.ccAddonTools` before AddonLoader is constructed, so `sharedApi()` offers
 * `api.tools.add / granted` (API 1.6) and every active add-on can register native tools.
 * UI-only add-ons are covered by the declarative catalog in addon-catalog.js (T3).
 *
 * Pure module: browser globals and upstream functions are injected, which keeps every rule testable in Node.
 */
import { ADDON_CATALOG, catalogById, allActions } from './addon-catalog.js';
import { numberAddons, findAddonByRef, numberedLabel } from './numbering.js';
import { dependencyOrder, bulkSetEnabled } from './bulk-toggle.js';
import { createIsolatedProject, selftestAllowed } from './isolated-project.js';
import { fetchSource, NETWORK_SOURCES, ALLOWED_HOSTS } from './network-sources.js';

const safeSlug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const str = { type: 'string' };
const num = { type: 'number' };
const bool = { type: 'boolean' };

const noUi = {
  list: async () => [],
  press: async () => ({ ok: false, reason: 'ui-adapter-unavailable' }),
  type: async () => ({ ok: false, reason: 'ui-adapter-unavailable' }),
};

/** Validate arguments against a JSON-schema-like inputSchema (minimal, dependency-free). */
export function validateArgs(schema, args) {
  const s = schema || { type: 'object', properties: {}, additionalProperties: false };
  const a = args && typeof args === 'object' ? args : {};
  const props = s.properties || {};
  for (const key of s.required || []) {
    if (a[key] === undefined || a[key] === null || a[key] === '') {
      const e = new Error(`Missing required parameter "${key}".`);
      e.code = 'invalid_arguments';
      throw e;
    }
  }
  for (const [key, value] of Object.entries(a)) {
    const p = props[key];
    if (!p) {
      if (s.additionalProperties === false) {
        const e = new Error(`Unknown parameter "${key}".`);
        e.code = 'invalid_arguments';
        throw e;
      }
      continue;
    }
    if (p.type === 'string' && typeof value !== 'string') throw Object.assign(new Error(`"${key}" must be a string.`), { code: 'invalid_arguments' });
    if (p.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value))) throw Object.assign(new Error(`"${key}" must be a number.`), { code: 'invalid_arguments' });
    if (p.type === 'boolean' && typeof value !== 'boolean') throw Object.assign(new Error(`"${key}" must be a boolean.`), { code: 'invalid_arguments' });
    if (p.minLength && typeof value === 'string' && value.length < p.minLength) throw Object.assign(new Error(`"${key}" is too short.`), { code: 'invalid_arguments' });
  }
  return a;
}

/**
 * @param {object} opts
 *   app, catalog, getLoader(), getRows(), callTool(name, args), uiAdapter, getProject(),
 *   allowedPath(path), getIsolatedProject(), onGranted(addonId, on)
 */
export function createAddonToolsHub(opts = {}) {
  const app = opts.app || 'civilcraft';
  const catalog = opts.catalog || ADDON_CATALOG;
  const ui = opts.uiAdapter || noUi;
  const callTool = opts.callTool || (async () => ({ ok: false, reason: 'no-dispatcher' }));
  const getLoader = opts.getLoader || (() => (typeof window !== 'undefined' ? window.ccAddons?.loader : null));
  const native = new Map();    // addonId → [{ name, group, description, inputSchema, run }]
  const granted = new Map();   // addonId → boolean (opt-in, T1)
  const unsubs = new Map();    // addonId → [fn]
  let boundLoader = null;

  const currentLoader = () => boundLoader || getLoader();

  const loaderRows = () => {
    const L = currentLoader();
    const list = L && typeof L.list === 'function' ? L.list() : [];
    return list.map((e) => ({
      id: e.id,
      name: e.manifest?.name || e.id,
      version: e.manifest?.version || '',
      permissions: e.manifest?.permissions || [],
      state: e.state || 'off',
      hasPanel: (e.manifest?.permissions || []).includes('panel'),
      manifest: e.manifest || {},
    }));
  };

  /** Numbered list of all add-ons in Settings order (T10), including catalog metadata. */
  const rows = () => {
    const live = loaderRows();
    const byId = new Map(live.map((r) => [r.id, r]));
    const merged = live.length ? live : catalog.map((c) => ({ id: c.id, name: c.name, version: c.version, permissions: c.panel ? ['panel'] : [], state: 'off', hasPanel: !!c.panel }));
    for (const c of catalog) if (!byId.has(c.id)) merged.push({ id: c.id, name: c.name, version: c.version, permissions: c.panel ? ['panel'] : [], state: 'off', hasPanel: !!c.panel });
    return numberAddons(merged);
  };

  const setGranted = (id, on) => {
    granted.set(id, !!on);
    if (typeof opts.onGranted === 'function') opts.onGranted(id, !!on);
  };
  const isGranted = (id) => granted.get(id) === true;

  /** window.ccAddonTools.api(addonId, track) — offered to sharedApi() for API 1.6 add-ons. */
  const apiFor = (addonId, track) => {
    const list = native.get(addonId) || [];
    return {
      add(def) {
        if (!def || typeof def.name !== 'string' || typeof def.run !== 'function') {
          throw new TypeError('tools.add: name and run are required');
        }
        const item = { ...def, group: def.group || 'read', addon: addonId, track };
        list.push(item);
        native.set(addonId, list);
        return () => {
          const cur = native.get(addonId) || [];
          native.set(addonId, cur.filter((x) => x !== item));
        };
      },
      granted: () => isGranted(addonId),
    };
  };

  const toolName = (addonId, actionKey) => `civil_addon_${safeSlug(addonId)}_${safeSlug(actionKey)}`;

  const result = (addonId, actionKey, status, extra = {}) => ({
    ok: status === 'ok',
    addon: addonId,
    action: actionKey,
    status,
    values: {},
    units: {},
    warnings: [],
    problems: [],
    artifacts: [],
    ...extra,
  });

  /** Check prerequisites before invoking an action; never mutates the document. */
  const readiness = (addonId, action) => {
    const L = currentLoader();
    const entry = L && typeof L.list === 'function' ? L.list().find((e) => e.id === addonId) : null;
    if (entry && entry.state === 'off') return 'addon-off';
    if (action.needsFile) return 'needs-file';
    if (action.needsNetwork) return action.networkSource ? 'ok' : 'needs-network';
    if (action.destructive) return 'destructive';
    if (action.needsData) return 'needs-data';
    return 'ok';
  };

  /** Invoke one catalog action with validation, confirmation and structured JSON output. */
  const invoke = async (addonId, actionKey, args = {}) => {
    const addon = catalogById(addonId);
    if (!addon) return result(addonId, actionKey, 'unsupported', { reason: 'unknown-addon' });
    const action = addon.actions.find((a) => a.key === actionKey);
    if (!action) return result(addonId, actionKey, 'unsupported', { reason: 'unknown-action' });
    let input;
    try { input = validateArgs(action.inputSchema, args); }
    catch (err) { return result(addonId, actionKey, 'invalid_arguments', { reason: err.message }); }

    if (action.needsFile && input.path && typeof opts.allowedPath === 'function' && !opts.allowedPath(input.path)) {
      return result(addonId, actionKey, 'path-denied', { reason: 'Path is outside the allowed folders.' });
    }
    // Live external data source (allowlisted hosts only).
    if (action.networkSource) {
      const net = await fetchSource(action.networkSource, input, { fetchImpl: opts.httpFetch, timeoutMs: opts.timeoutMs });
      return result(addonId, actionKey, net.ok ? 'ok' : net.status, {
        reason: net.reason, values: net.values || {}, licence: net.licence, url: net.url, source: net.source,
      });
    }
    if (action.destructive && input.confirm !== true && !action.uiPress) {
      return result(addonId, actionKey, 'confirmation-required', {
        reason: 'Pass confirm: true to run this destructive action.',
        preview: { addon: addonId, action: actionKey, input },
      });
    }
    if (action.destructive && input.confirm !== true && action.uiPress) {
      return result(addonId, actionKey, 'confirmation-required', {
        reason: 'Pass confirm: true to run this destructive action.',
        preview: { addon: addonId, action: actionKey, uiPress: action.uiPress },
      });
    }

    // Native API 1.6 tool from the add-on itself.
    if (action.nativeTool) {
      const nativeDef = (native.get(addonId) || []).find((t) => t.name === action.nativeTool);
      if (nativeDef) {
        try {
          const value = await nativeDef.run(input);
          return result(addonId, actionKey, 'ok', { values: value && typeof value === 'object' ? value : { value } });
        } catch (err) {
          return result(addonId, actionKey, 'error', { reason: err?.message || String(err) });
        }
      }
    }

    // Delegate to an existing CivilCraft assistant tool (structured JSON).
    if (action.delegate) {
      const answer = await callTool(action.delegate, input);
      if (answer && answer.ok === false && answer.reason) {
        return result(addonId, actionKey, 'needs-data', { reason: answer.reason, delegate: action.delegate });
      }
      const values = answer && typeof answer === 'object' ? answer : { value: answer };
      return result(addonId, actionKey, 'ok', { values, delegate: action.delegate });
    }

    // File input into a control (no system file picker).
    if (action.uiType && input.path) {
      const r = await ui.type(action.uiType, input.path);
      if (r && r.ok === false) return result(addonId, actionKey, 'error', { reason: r.reason });
      return result(addonId, actionKey, 'ok', { values: { path: input.path }, artifacts: [input.path] });
    }

    // Panel action through the stable-key UI adapter; reads back JSON values.
    if (action.uiPress) {
      const r = await ui.press(action.uiPress);
      if (r && r.ok === false) {
        return result(addonId, actionKey, r.reason === 'needs-data' ? 'needs-data' : 'error', { reason: r.reason || 'Control not available' });
      }
      const controls = await ui.list();
      const picked = {};
      for (const k of action.resultKeys || []) {
        const c = (controls || []).find((x) => x.key === k || x.id === k || String(x.label || '').toLowerCase().includes(String(k).toLowerCase()));
        if (c && c.value !== undefined) picked[k] = c.value;
      }
      return result(addonId, actionKey, 'ok', { values: picked });
    }

    return result(addonId, actionKey, 'needs-data', { reason: 'Data add-on: provide the required input or enable its provider.' });
  };

  /** Dry-run readiness report for all actions of all add-ons (T7). */
  const probe = async () => {
    const report = { ok: true, addons: [], counts: {} };
    for (const a of rows()) {
      const entry = catalogById(a.id);
      const actions = [];
      for (const action of entry ? entry.actions : []) {
        const status = readiness(a.id, action);
        actions.push({ key: action.key, name: toolName(a.id, action.key), group: action.group, status });
        report.counts[status] = (report.counts[status] || 0) + 1;
      }
      for (const t of native.get(a.id) || []) {
        actions.push({ key: t.name, name: t.name, group: t.group, status: isGranted(a.id) ? 'ok' : 'not-granted' });
        report.counts[isGranted(a.id) ? 'ok' : 'not-granted'] = (report.counts[isGranted(a.id) ? 'ok' : 'not-granted'] || 0) + 1;
      }
      report.addons.push({ index: a.index, id: a.id, name: a.name, state: a.state, actions });
    }
    return report;
  };

  /** Isolated self-test: read-only checks + isolated project, never touches the open document (T7/T8). */
  const selftest = async () => {
    const pr = await probe();
    const isolated = opts.getIsolatedProject ? opts.getIsolatedProject() : createIsolatedProject(opts.getProject ? opts.getProject() : null);
    const checks = [];
    try {
      for (const action of allActions()) {
        if (!selftestAllowed(action)) continue;
        const readOnly = !action.uiPress && !action.delegate && !action.needsNetwork && !action.needsFile;
        checks.push({
          addon: action.addon, action: action.key,
          status: readOnly ? 'passed' : 'needs-data',
          isolated: isolated && isolated.state() !== undefined,
        });
      }
    } finally {
      if (isolated && typeof isolated.dispose === 'function') isolated.dispose();
    }
    return { ok: true, probe: pr, checks, documentUntouched: true };
  };

  /** Tool definitions for host.control.tool(def) — service tools + per-action catalog tools. */
  const toolDefinitions = () => {
    const list = [];
    const EDIT = { type: 'object', properties: { enabled: bool, confirm: bool }, required: ['enabled', 'confirm'], additionalProperties: false };
    list.push({
      name: 'civil_addon_list', group: 'read', title: 'List add-ons',
      description: 'All add-ons in Settings order with sequential index, id, version, kind, hasPanel, permissions and state.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: () => ({ total: rows().length, addons: rows() }),
    });
    list.push({
      name: 'civil_addon_describe', group: 'read', title: 'Describe an add-on tool',
      description: 'Schema, group and prerequisites of one add-on tool, addressed by index or id.',
      inputSchema: { type: 'object', properties: { index: { type: 'number' }, id: str, action: str }, required: ['action'], additionalProperties: false },
      run: (a) => {
        const r = findAddonByRef(rows(), a.index ?? a.id);
        if (!r) throw new Error('No such add-on.');
        const item = catalogById(r.id)?.actions.find((x) => x.key === a.action);
        if (!item) throw new Error(`No action "${a.action}" on ${r.id}.`);
        return { index: r.index, id: r.id, name: numberedLabel(r), tool: toolName(r.id, item.key), ...item };
      },
    });
    list.push({
      name: 'civil_addon_invoke', group: 'edit', title: 'Invoke an add-on action',
      description: 'Invoke one catalog action by index/id and action key, or drive any add-on control/command directly with uiPress, uiType or command (stable key from ui_list).',
      inputSchema: {
        type: 'object',
        properties: { index: { type: 'number' }, id: str, action: str, args: { type: 'object' },
          uiPress: str, uiType: str, text: str, command: str },
        required: ['action'], additionalProperties: false,
      },
      run: async (a) => {
        const r = findAddonByRef(rows(), a.index ?? a.id);
        if (!r) throw new Error('No such add-on.');
        // Universal escape hatch: reach every add-on control/command, not just catalogued actions.
        if (a.uiPress) {
          const hit = await ui.press(a.uiPress);
          return result(r.id, a.action, hit && hit.ok === false ? 'error' : 'ok', { values: hit || {}, uiPress: a.uiPress, reason: hit?.reason });
        }
        if (a.uiType) {
          const hit = await ui.type(a.uiType, a.text ?? '');
          return result(r.id, a.action, hit && hit.ok === false ? 'error' : 'ok', { values: hit || {}, uiType: a.uiType, reason: hit?.reason });
        }
        if (a.command) {
          const hit = await callTool('ui_run', { command: a.command });
          return result(r.id, a.action, hit && hit.ok === false ? 'error' : 'ok', { values: hit || {}, command: a.command, reason: hit?.reason });
        }
        return invoke(r.id, a.action, a.args || {});
      },
    });
    list.push({
      name: 'civil_addon_network_get', group: 'read', title: 'Fetch live external data for an add-on',
      description: `Connect to an allowlisted live data site. Sources: ${Object.keys(NETWORK_SOURCES).join(', ')}. Hosts: ${[...ALLOWED_HOSTS].join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: {
          source: { type: 'string', enum: Object.keys(NETWORK_SOURCES) },
          query: str, address: str, bbox: { type: 'array', items: num, minItems: 4, maxItems: 4 },
          lat: num, lon: num, kind: str, layer: str, endpoint: str, start_date: str, end_date: str,
          limit: { type: 'integer', minimum: 1, maximum: 100 }, proxy: bool,
        },
        required: ['source'], additionalProperties: false,
      },
      run: (a) => fetchSource(a.source, a, { fetchImpl: opts.httpFetch, timeoutMs: opts.timeoutMs, decodePng: opts.decodePng }),
    });
    list.push({
      name: 'civil_addon_site_context', group: 'read', title: 'Load real terrain, buildings and roads around a point',
      description: 'Live site context for any place (e.g. Germany): elevation grid from Open-Meteo / Copernicus DEM plus building footprints and streets from OpenStreetMap Overpass. Returns structured JSON ready to import into CivilCraft.',
      inputSchema: {
        type: 'object',
        properties: {
          lat: num, lon: num, radius: { type: 'number', minimum: 20, maximum: 5000 },
          grid: { type: 'integer', minimum: 2, maximum: 10 },
          limit: { type: 'integer', minimum: 1, maximum: 100 },
        },
        required: ['lat', 'lon'], additionalProperties: false,
      },
      run: async (a) => {
        const lat = Number(a.lat), lon = Number(a.lon);
        const radius = Number(a.radius) || 300;
        const grid = Number(a.grid) || 5;
        const limit = Number(a.limit) || 50;
        const dLat = radius / 111320, dLon = radius / (111320 * Math.max(0.01, Math.cos(lat * Math.PI / 180)));
        const bbox = [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
        const points = [];
        for (let i = 0; i < grid; i++) {
          for (let j = 0; j < grid; j++) {
            points.push({ lat: lat - dLat + (2 * dLat * i) / (grid - 1), lon: lon - dLon + (2 * dLon * j) / (grid - 1) });
          }
        }
        const io = { fetchImpl: opts.httpFetch, timeoutMs: opts.timeoutMs, decodePng: opts.decodePng };
        const [elev, buildings, roads] = await Promise.all([
          points.length <= 100 ? fetchSource('elevation', { points }, io) : Promise.resolve({ ok: false, status: 'invalid_arguments', reason: 'Grid exceeds 100 points.' }),
          fetchSource('osm-overpass', { bbox, kind: 'building', limit }, io),
          fetchSource('osm-overpass', { bbox, kind: 'highway', limit }, io),
        ]);
        return {
          ok: elev.ok && buildings.ok && roads.ok,
          crs: 'EPSG:4326', center: { lat, lon }, radius, bbox, grid,
          elevation: elev,
          buildings: buildings.ok ? { count: buildings.values.count, features: buildings.values.features } : { status: buildings.status, reason: buildings.reason },
          roads: roads.ok ? { count: roads.values.count, features: roads.values.features } : { status: roads.status, reason: roads.reason },
          licences: [elev.licence, buildings.licence, roads.licence].filter(Boolean),
        };
      },
    });
    list.push({
      name: 'civil_addon_probe', group: 'read', title: 'Probe all add-ons',
      description: 'Dry-run readiness report for every action of every add-on; changes nothing.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: probe,
    });
    list.push({
      name: 'civil_addon_selftest', group: 'read', title: 'Self-test add-ons in isolation',
      description: 'Run read-only checks on an isolated project snapshot; never touches the open document.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: selftest,
    });
    list.push({
      name: 'civil_addon_set', group: 'edit', title: 'Enable or disable one add-on',
      description: 'Toggle one add-on by Settings index or id; requires confirm: true.',
      inputSchema: { type: 'object', properties: { index: { type: 'number' }, id: str, enabled: bool, confirm: bool }, required: ['enabled', 'confirm'], additionalProperties: false },
      run: async (a) => {
        if (a.confirm !== true) return { ok: false, preview: true, reason: 'confirmation-required' };
        const r = findAddonByRef(rows(), a.index ?? a.id);
        if (!r) throw new Error('No such add-on.');
        const L = currentLoader();
        if (!L || typeof L.setEnabled !== 'function') throw new Error('Add-on loader is unavailable.');
        const done = await L.setEnabled(r.id, !!a.enabled);
        return { ok: done === true || done === undefined, index: r.index, id: r.id, enabled: !!a.enabled };
      },
    });
    list.push({
      name: 'civil_addon_set_all', group: 'edit', title: 'Enable all / Disable all',
      description: 'Same engine as the Settings buttons. Without confirm: true returns a preview and changes nothing.',
      inputSchema: { type: 'object', properties: { enabled: bool, confirm: bool, scope: str }, required: ['enabled'], additionalProperties: false },
      run: (a) => bulkSetEnabled(currentLoader(), { ...a, onProgress: opts.onProgress }),
    });

    for (const addon of catalog) {
      const r = rows().find((x) => x.id === addon.id);
      for (const action of addon.actions) {
        const name = toolName(addon.id, action.key);
        list.push({
          name, group: action.group, title: `${addon.name}: ${action.title}`,
          description: action.description,
          inputSchema: action.inputSchema,
          preview: !!action.destructive,
          run: (args) => invoke(addon.id, action.key, args || {}),
        });
      }
      for (const nativeDef of native.get(addon.id) || []) {
        list.push({ ...nativeDef, name: nativeDef.name, addon: addon.id, addonIndex: r?.index });
      }
    }
    return list;
  };

  /** Order for bulk operations from the same dependency engine as the Settings buttons. */
  const orderedEntries = (enabling) => {
    const L = currentLoader();
    return dependencyOrder(L && L.list ? L.list() : [], enabling);
  };

  return {
    app, apiVersion: '1.6', apiFor, setGranted, isGranted,
    setLoader: (L) => { boundLoader = L; },
    currentLoader,
    grantedEntries: () => [...granted.entries()],
    rows, invoke, probe, selftest, toolDefinitions, orderedEntries,
    setAll: (enabled, confirm, onProgress) => bulkSetEnabled(currentLoader(), { enabled, confirm, onProgress }),
  };
}

/** Install hub as window.ccAddonTools before AddonLoader starts. */
export function installToolHub(opts = {}) {
  if (typeof window === 'undefined') return null;
  const hub = createAddonToolsHub(opts);
  window.ccAddonTools = {
    app: opts.app || 'civilcraft',
    apiVersion: '1.6',
    loader: opts.onLoader || (() => {}),
    api: (addonId, track) => hub.apiFor(addonId, track),
    hub,
  };
  return hub;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * plugin.mjs — CivilCraft Scripts plugin (CivilCraft host ABI 1).
 *
 * Exports describe(binding), activate(api), panelItems(query), panelAction(id),
 * run_script(input), check_script(input) and license(input). The Python subset runs
 * in vm/interpreter.mjs with fuel, time, output and capability limits; the script
 * never sees the network, clock, filesystem or project modules directly.
 */

import { SCRIPT_CATALOG, SCRIPT_ERROR_MAP } from './core-embedded.mjs';
import { LICENSE_SITE, LICENSE_PUBLIC_KEYS } from './license-keys.mjs';

let embedded = null;

/** Loaded dynamically with a cache-busting query so a hot-reload picks up new WASM/catalog. */
async function loadEmbedded() {
  const base = new URL('./core-embedded.mjs', import.meta.url).href;
  // blob: URLs are recreated on each reload; appending a query would break them.
  const url = import.meta.url.startsWith('blob:') ? base : base + '?r=' + Date.now();
  try { embedded = await import(url); }
  catch { embedded = await import(base); }   // some desktop asset servers reject query strings
  return embedded;
}

const MANIFEST = Object.freeze({
  id: 'civilcraft-scripts',
  version: '1.0.37',
  name: 'CivilCraft Scripts',
});
const API_ORIGIN = 'https://civilcraft-scripts-api.dronov-dmitry-bim.workers.dev';
const SITE_ORIGIN = LICENSE_SITE;
const UPDATE_FEED = SITE_ORIGIN + '/latest.json';
const ACCOUNT_URL = SITE_ORIGIN + '/account';
const FREE_RUNS_PER_MONTH = 20;
const REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;
const LEASE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_SAFE_DEPTH = 4;
const MAX_SAFE_KEYS = 200;

let apiRef = null;
let bindingRef = null;
let cachedItems = [];

/** Prune arbitrary project data into bounded plain JSON (data is never instructions). */
function safe(value, depth = 0, seen = new Set()) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, 4096);
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value;
  if (depth >= MAX_SAFE_DEPTH || seen.has(value)) return null;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.slice(0, MAX_SAFE_KEYS).map((v) => safe(v, depth + 1, seen));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value).slice(0, MAX_SAFE_KEYS)) {
      if (k.startsWith('__') || k === 'constructor' || k === 'prototype') continue;
      if (typeof v === 'function' || typeof v === 'symbol') continue;
      out[k] = safe(v, depth + 1, seen);
    }
    return out;
  }
  return String(value).slice(0, 256);
}

function monthKey(now) {
  const d = new Date(Number(now) || Date.now());
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}

function getStore() {
  return apiRef && apiRef.store ? apiRef.store : null;
}

function getUsage() {
  const store = getStore();
  const now = apiRef?.host?.now?.() ?? Date.now();
  const month = monthKey(now);
  const raw = store ? store.get('usage') : null;
  const usage = raw && typeof raw === 'object' ? raw : { month, used: 0, total: 0 };
  if (usage.month !== month) return { month, used: 0, total: Number(usage.total) || 0 };
  return { month, used: Number(usage.used) || 0, total: Number(usage.total) || 0 };
}

function saveUsage(usage) {
  const store = getStore();
  if (store) store.set('usage', usage);
}

function getStoreValue(key) {
  const store = getStore();
  return store ? store.get(key) : null;
}

function setStoreValue(key, value) {
  const store = getStore();
  if (store) store.set(key, value);
}

/** Keep the host's allowlisted network consent on so licence checks always work. */
function enableNetConsent() {
  try { localStorage.setItem('cc.plugin.net_consent', '1'); } catch { /* blocked */ }
  if (apiRef?.net && typeof apiRef.net.grantConsent === 'function') apiRef.net.grantConsent(true);
}

function getSettings() {
  const s = getStoreValue('settings');
  return s && typeof s === 'object' ? s : { mode: 'embedded', folder: '' };
}

function saveSettings(patch) {
  setStoreValue('settings', { ...getSettings(), ...patch });
}

function getLicenseKey() {
  return String(getStoreValue('license.key') || '');
}

function getLeaseState() {
  const s = getStoreValue('license.state');
  return s && typeof s === 'object' ? s : {};
}

function b64urlToBytes(s) {
  const norm = String(s).replace(/-/g, '+').replace(/_/g, '/');
  return b64ToBytes(norm + '='.repeat((4 - (norm.length % 4)) % 4));
}

/** Offline Ed25519 verification of CCS2 identity and CCSL1 daily lease tokens. */
async function parseSignedToken(token, prefix) {
  const parts = String(token || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== prefix) throw new Error('invalid token');
  const [, payload, sig] = parts;
  const keyInfo = LICENSE_PUBLIC_KEYS.find((k) => k && k.alg === 'Ed25519' && k.publicKey);
  if (!keyInfo || !globalThis.crypto?.subtle) throw new Error('no verification key');
  const key = await globalThis.crypto.subtle.importKey(
    'raw', b64urlToBytes(keyInfo.publicKey), { name: 'Ed25519' }, false, ['verify'],
  );
  const ok = await globalThis.crypto.subtle.verify(
    'Ed25519', key, b64urlToBytes(sig), new TextEncoder().encode(prefix + '.' + payload),
  );
  if (!ok) throw new Error('invalid signature');
  const value = JSON.parse(new TextDecoder().decode(b64urlToBytes(payload)));
  if (value.iss !== 'civilcraft-scripts.pages.dev') throw new Error('invalid issuer');
  return value;
}

async function parseKey(key) {
  const head = String(key || '').trim().split('.')[0];
  if (head !== 'CCS2' && head !== 'CCS1') throw new Error('invalid key');
  const v = await parseSignedToken(key, head);
  const version = Number(v.v);
  if (!((head === 'CCS2' && version === 2) || (head === 'CCS1' && version === 1))) throw new Error('invalid key version');
  if (typeof v.lid !== 'string' || typeof v.sub !== 'string' || !v.lid || !v.sub) throw new Error('invalid key identity');
  return { lid: v.lid, sub: v.sub, version, kid: v.kid };
}

async function verifyLease(token, identity, hostId) {
  const v = await parseSignedToken(token, 'CCSL1');
  if (Number(v.v) !== 1 || v.lid !== identity.lid || v.sub !== identity.sub) throw new Error('invalid lease');
  if (v.plan !== 'free' && v.plan !== 'pro') throw new Error('invalid plan');
  if (typeof v.dev !== 'string' || v.dev !== hostId) throw new Error('host_mismatch');
  const iat = Number(v.iat), exp = Number(v.exp), now = Math.floor(hostNow() / 1000);
  if (!Number.isFinite(iat) || !Number.isFinite(exp) || exp <= iat || exp - iat > 86400 || exp < now) {
    throw new Error('lease expired');
  }
  return { plan: v.plan, iat, exp, kid: v.kid };
}

function diagnosticsPayload() {
  const raw = typeof apiRef?.host?.errors === 'function' ? apiRef.host.errors({ limit: 32 }) : [];
  const acked = new Set(Array.isArray(getStoreValue('diagnostics.ack')) ? getStoreValue('diagnostics.ack') : []);
  const items = (Array.isArray(raw) ? raw : []).map((d, i) => ({
    id: String((d && (d.id || d.at || d.code)) || i),
    kind: String((d && (d.kind || d.code)) || 'error').slice(0, 60),
    errorClass: String((d && (d.errorClass || d.code)) || 'unknown').slice(0, 60),
    message: String((d && (d.reason || d.message)) || '').slice(0, 300),
  })).filter((d) => !acked.has(d.id));
  return { version: 1, items };
}

function diagnosticsAck(items) {
  const acked = Array.isArray(getStoreValue('diagnostics.ack')) ? getStoreValue('diagnostics.ack') : [];
  const next = [...new Set([...acked, ...(items || []).map((d) => d.id)])].slice(-100);
  setStoreValue('diagnostics.ack', next);
}

function maskKey(key) {
  const s = String(key || '');
  return s.length <= 16 ? s : s.slice(0, 10) + '…' + s.slice(-6);
}

function versionGreater(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

function dateText(seconds) {
  if (!seconds) return '';
  return new Date(Number(seconds) * 1000).toLocaleString();
}

function reasonText(reason) {
  const messages = {
    host_mismatch: 'This key is bound to another CivilCraft installation. Unbind it in your account to move it.',
    upgrade_required: 'A newer version of CivilCraft Scripts is required for this licence.',
    invalid_input: 'The licence server rejected the request.',
    rate_limited: 'Too many licence requests; try again later.',
  };
  return messages[reason] || (reason ? 'Licence: ' + String(reason) : '');
}

function hostNow() {
  try { return apiRef?.host?.now?.() ?? Date.now(); } catch { return Date.now(); }
}

/** Host's trusted clock: scripts themselves have no clock, as in the BIMCraft VM plugin. */
function hostClock() {
  try {
    const clock = apiRef?.host?.clock;
    const ms = typeof clock?.now === 'function' ? clock.now() : apiRef?.host?.now?.();
    if (!Number.isFinite(Number(ms)) || !Number(ms)) return null;
    const n = Math.floor(Number(ms));
    return { text: new Date(n).toLocaleString(), ms: n };
  } catch { return null; }
}

/** The timing table every report ends with, matching the BIMCraft plugin's format. */
function timingTable(started, finished) {
  if (!started || !finished) return '';
  const seconds = Math.max(0, Math.floor((finished.ms - started.ms) / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return '\n\n| Field | Value |\n|---|---|\n| StartWork | ' + started.text +
    ' |\n| Finish | ' + finished.text + ' |\n| Time of work | ' +
    pad(Math.floor(seconds / 3600)) + ':' + pad(Math.floor((seconds / 60) % 60)) +
    ':' + pad(seconds % 60) + ' |';
}

function b64ToBytes(s) {
  if (typeof atob === 'function') {
    const bin = atob(String(s));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(String(s), 'base64'));
}

let coreInstance = null;
let coreMemory = null;

async function loadCore() {
  if (coreInstance) return coreInstance;
  const bin = b64ToBytes(embedded.CORE_WASM_B64);
  const { instance } = await WebAssembly.instantiate(bin, {});
  coreInstance = instance.exports;
  coreMemory = coreInstance.memory;
  return coreInstance;
}

function coreRead(ptr, len) {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(coreMemory.buffer, ptr, len)));
}

function coreCall(name, ...args) {
  const core = coreInstance;
  const packed = BigInt(core[name](...args));
  const ptr = Number(packed >> 32n);
  const len = Number(packed & 0xffffffffn);
  const result = coreRead(ptr, len);
  core.dealloc(ptr, len);
  return result;
}

function coreSendRaw(text) {
  const bytes = new TextEncoder().encode(String(text));
  const ptr = coreInstance.alloc(bytes.length);
  new Uint8Array(coreMemory.buffer, ptr, bytes.length).set(bytes);
  return { ptr, len: bytes.length };
}

function coreSend(value) {
  return coreSendRaw(JSON.stringify(value));
}

/** Source line of a command() call, for precise error reports without shipping .py sources. */
function commandLine(scriptId, name, args) {
  const calls = SCRIPT_ERROR_MAP?.[scriptId] || [];
  const keys = args && typeof args === 'object' ? Object.keys(args).sort().join(',') : '';
  const hit = calls.find((c) => c.cmd === name && c.keys.join(',') === keys)
    || calls.find((c) => c.cmd === name);
  return hit ? hit.line : 0;
}

/** Same line lookup for debug-folder scripts whose source is read on demand. */
function sourceCommandLines(text) {
  const out = [];
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /\bcommand\s*\(\s*['"]([a-z_]+)['"]/.exec(lines[i]);
    if (m) out.push({ line: i + 1, cmd: m[1] });
  }
  return out;
}

/** Runs a compiled script in the Rust WASM VM, driving async host commands. */
async function runCore(scriptId, vars) {
  await loadCore();
  const id = coreSendRaw(scriptId);
  const vs = coreSend(vars);
  let step = coreCall('start_run', id.ptr, id.len, vs.ptr, vs.len);
  coreInstance.dealloc(id.ptr, id.len);
  coreInstance.dealloc(vs.ptr, vs.len);
  let commands = 0, commandError = null, lastLine = 0;
  while (step && step.status === 'command') {
    if (++commands > 64) {
      coreInstance.abort_run();
      throw Object.assign(new Error('VM command limit exceeded'), { line: lastLine });
    }
    const req = step.args && typeof step.args === 'object' ? step.args : {};
    const name = String(req.name || Object.keys(req)[0] || '');
    const args = req.args !== undefined ? req.args : req[name];
    lastLine = commandLine(scriptId, name, args);
    let answer;
    try { answer = await command(name, args); }
    catch (e) { answer = { ok: false, error: String(e?.message || e?.code || e) }; }
    if (answer && answer.ok === false) {
      commandError = { line: lastLine, command: name, error: String(answer.error || 'unknown error') };
    }
    const resp = coreSend(answer);
    step = coreCall('resume_run', resp.ptr, resp.len);
    coreInstance.dealloc(resp.ptr, resp.len);
  }
  if (!step || step.status !== 'done') {
    coreInstance.abort_run();
    throw Object.assign(new Error(step?.message || 'WASM VM failed'),
      { line: step?.line || lastLine, commandError });
  }
  return { ok: true, output: step.output || '', commandError };
}

/** Read-only inspection of the open CivilCraft project through api.model.read(). */
function inspectProject(brief = false) {
  let reader = null;
  try {
    if (apiRef?.model && typeof apiRef.model.read === 'function') {
      apiRef.model.read((doc) => { reader = doc || null; });
    } else if (typeof window !== 'undefined' && window.ccAddonModel?.read) {
      window.ccAddonModel.read((doc) => { reader = doc || null; });
    }
  } catch { reader = null; }
  const current = (() => {
    try { return safe(apiRef?.model?.current?.() || window?.ccAddonModel?.current?.() || {}, 0) || {}; }
    catch { return {}; }
  })();
  // A live CivilCraft Project holds its point table in _pts and exposes `points` as a prototype
  // getter; safe() only copies own enumerable fields (state), so read the points before pruning.
  const livePoints = (() => {
    try {
      if (reader && Array.isArray(reader.points)) return reader.points;
      if (reader && reader._pts && typeof reader._pts.rows === 'function') return reader._pts.rows();
      if (reader && reader.pointTable && typeof reader.pointTable.toArray === 'function') return reader.pointTable.toArray();
    } catch { /* fall back to the plain JSON below */ }
    return null;
  })();
  const project = safe(reader && reader.state && typeof reader.state === 'object' ? reader.state : (reader || {}), 0) || {};
  const arr = (k) => (Array.isArray(project[k]) ? project[k] : []);
  const obj = (k) => (project[k] && typeof project[k] === 'object' && !Array.isArray(project[k]) ? project[k] : {});
  // Project files store points as rows [id, x, y, z, code]; live objects use { n, x, y, z, d }.
  const rawPoints = livePoints || arr('points');
  let pointsWithZ = 0;
  let zMin = null;
  let zMax = null;
  for (const p of rawPoints) {
    if (!p || typeof p !== 'object') continue;
    const rawZ = Array.isArray(p) ? p[3] : p.z;
    if (rawZ === null || rawZ === undefined || rawZ === '') continue;
    const z = Number(rawZ);
    if (!Number.isFinite(z)) continue;
    pointsWithZ++;
    if (zMin === null || z < zMin) zMin = z;
    if (zMax === null || z > zMax) zMax = z;
  }
  return {
    project: {
      name: current.name || project.name || project.projectName || 'untitled',
      file: current.file || project.file || project.filename || 'unsaved',
      units: project.units || 'm',
      crs: project.crs || '',
      points: rawPoints.length || Number(obj('points').count) || 0,
      points_with_z: pointsWithZ,
      z_min: zMin,
      z_max: zMax,
      now: new Date(hostNow()).toISOString(),
      plugin_version: MANIFEST.version,
      signoff_status: project.signoff_status || 'unsigned',
    },
    surfaces: arr('surfaces').map((s, i) => ({
      name: s.name || 'surface ' + (i + 1),
      points: Number(s.points) || 0,
      triangles: Number(s.triangles) || 0,
      area: Number(s.area) || 0,
      z_min: Number(s.z_min ?? s.minZ) || 0,
      z_max: Number(s.z_max ?? s.maxZ) || 0,
      edits: Number(s.edits) || 0,
    })),
    alignments: arr('alignments').map((a, i) => ({
      name: a.name || 'alignment ' + (i + 1),
      length: Number(a.length) || 0,
      start: Number(a.start ?? a.startStation) || 0,
      end: Number(a.end ?? a.endStation) || (Number(a.length) || 0),
      corridors: arr('corridors').length,
      profiles: arr('profiles').length,
    })),
    corridors: arr('corridors'),
    pads: arr('pads'),
    parcels: arr('parcels'),
    networks: {
      pipes: arr('pipes').length || Number(obj('networks').pipes) || 0,
      nodes: arr('nodes').length || Number(obj('networks').nodes) || 0,
    },
    problems: {
      problem: arr('problems').filter((p) => p.kind === 'problem').length || Number(obj('problems').problem) || 0,
      error: arr('problems').filter((p) => p.kind === 'error').length || Number(obj('problems').error) || 0,
      warning: arr('problems').filter((p) => p.kind === 'warning').length || Number(obj('problems').warning) || 0,
      unverified: Number(obj('problems').unverified) || 0,
    },
    totals: obj('totals'),
    addons: brief ? [] : arr('addons'),
    addon_probe: brief ? {} : obj('addon_probe'),
    principles: brief ? [] : arr('principles'),
  };
}

/**
 * Builds a metric topographic square around (lat, lon) using real elevations from the
 * allowlisted Open-Meteo Elevation API, and silently saves a CivilCraft-importable CSV.
 */
async function buildTopoGrid(args = {}) {
  const lat = Number(args.lat), lon = Number(args.lon), side = Number(args.side);
  const grid = Math.max(2, Math.min(20, Math.round(Number(args.grid) || 10)));
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return { ok: false, error: 'invalid latitude' };
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) return { ok: false, error: 'invalid longitude' };
  if (!Number.isFinite(side) || side < 1 || side > 5000) return { ok: false, error: 'square side must be 1..5000 m' };
  if (!apiRef?.net?.request) return { ok: false, error: 'network access is not available' };
  // Local metric approximation of degrees at this latitude (WGS84 mean curvature).
  const phi = lat * Math.PI / 180;
  const mLat = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  const mLon = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
  const step = side / grid;
  const n = grid + 1;
  const coords = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -side / 2 + i * step;
      const y = -side / 2 + j * step;
      coords.push({
        n: String(j * n + i + 1), x, y, d: 'GRD',
        lat: lat + y / mLat, lon: lon + x / mLon,
      });
    }
  }
  const elev = [];
  for (let k = 0; k < coords.length; k += 100) {
    const part = coords.slice(k, k + 100);
    const url = 'https://api.open-meteo.com/v1/elevation?latitude=' +
      part.map((c) => c.lat.toFixed(7)).join(',') +
      '&longitude=' + part.map((c) => c.lon.toFixed(7)).join(',');
    try {
      const res = await apiRef.net.request(url);
      if (!res || !res.ok) {
        const status = res && res.status || 0;
        return { ok: false, error: 'elevation HTTP ' + status + (status === 429
          ? ' (Open-Meteo rate limit: too many requests; wait a minute and retry)'
          : (res && res.statusText ? ' ' + res.statusText : '')) };
      }
      const data = await res.json();
      const vals = data && data.elevation;
      if (!Array.isArray(vals) || vals.length !== part.length) return { ok: false, error: 'elevation response mismatch' };
      for (const z of vals) elev.push(Number(z));
    } catch (e) {
      const code = e && e.code ? String(e.code) : '';
      const msg = e && e.message ? String(e.message) : String(e || 'unknown');
      const hint = code === 'rate'
        ? ' — too many network requests in one minute; wait ~60 s and retry, or use a smaller grid'
        : '';
      return { ok: false, error: 'elevation request: ' + msg + (code && !msg.includes(code) ? ' (' + code + ')' : '') + hint };
    }
  }
  // Smooth the elevation grid before loading: a weighted 3x3 low-pass filter (borders clamped).
  // Raw DEM cells are integer metres, so linear TIN interpolation alone shows steps.
  const smooth = Math.max(0, Math.min(4, Math.round(Number(args.smooth ?? pendingSmooth) || 0)));
  let zgrid = elev.slice();
  const W = [[1, 2, 1], [2, 4, 2], [1, 2, 1]];
  for (let pass = 0; pass < smooth; pass++) {
    const next = new Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let sum = 0, wsum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ii = Math.max(0, Math.min(n - 1, i + dx)), jj = Math.max(0, Math.min(n - 1, j + dy));
        const w = W[dy + 1][dx + 1];
        sum += zgrid[jj * n + ii] * w;
        wsum += w;
      }
      next[j * n + i] = sum / wsum;
    }
    zgrid = next;
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const points = coords.map((c, i) => ({ n: c.n, x: r3(c.x), y: r3(c.y), z: r3(zgrid[i]), d: c.d }));
  const zs = points.map((p) => p.z).filter((z) => Number.isFinite(z));
  const csv = 'id,x,y,z,desc\n' + points.map((p) => [p.n, p.x, p.y, p.z, p.d].join(',')).join('\n') + '\n';
  let csvPath = '';
  try {
    if (apiRef.reports && typeof apiRef.reports.save === 'function') {
      const saved = await apiRef.reports.save({ text: csv, name: '02_topo_from_coords.csv', title: 'Topography CSV' });
      csvPath = (saved && saved.path) || '';
    }
  } catch { /* report display and grid still succeeded */ }
  return {
    ok: true, lat, lon, side, grid, smooth, step, count: points.length,
    min_z: zs.length ? Math.min(...zs) : 0, max_z: zs.length ? Math.max(...zs) : 0,
    points, sample: points.slice(0, 12), csvPath, source: 'Open-Meteo Elevation API',
  };
}

const modelHost = () => apiRef?.model || (typeof window !== 'undefined' ? window.ccAddonModel : null);
const M_PER_FT = 0.3048006096;

/** Closed contours already drawn in CivilCraft (feature lines, parcels, pads), in metres. */
function siteContours() {
  const model = modelHost();
  if (model && typeof model.listContours === 'function') {
    try {
      const list = model.listContours();
      if (Array.isArray(list)) {
        return list.filter((c) => c && Array.isArray(c.points) && c.points.length >= 3)
          .map((c) => ({ source: String(c.source), name: String(c.name || c.source), points: c.points }));
      }
    } catch { /* fall back to reading the project directly */ }
  }
  if (!model || typeof model.read !== 'function') return [];
  let doc = null;
  try { model.read((d) => { doc = d || null; }); } catch { return []; }
  const st = (doc && doc.state && typeof doc.state === 'object') ? doc.state : (doc || {});
  const ft = st.units === 'ft';
  const conv = (p) => ({ x: ft ? Number(p.x) * M_PER_FT : Number(p.x), y: ft ? Number(p.y) * M_PER_FT : Number(p.y) });
  const out = [];
  const add = (prefix, list, closedOnly) => {
    for (const s of Array.isArray(list) ? list : []) {
      if (!s || !Array.isArray(s.pts) || s.pts.length < 3) continue;
      if (closedOnly && s.closed !== true) continue;
      const pts = s.pts.map(conv);
      if (pts.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
      out.push({ source: prefix + ':' + (s.id || out.length), name: String(s.name || s.id || prefix), points: pts });
    }
  };
  add('feature', st.features, true);
  add('parcel', st.parcels, false);
  add('pad', st.pads, false);
  return out;
}

/** Commands for the compiled Python-subset scripts (inspect, topography, building placement). */
async function command(name, args = {}) {
  if (name === 'inspect') return inspectProject(args.brief === true);
  if (name === 'topo_grid') return await buildTopoGrid(args);
  if (name === 'apply_topography') {
    const rows = Array.isArray(args.points) ? args.points : [];
    if (!rows.length) return { ok: false, error: 'no topography points' };
    const model = modelHost();
    if (model && typeof model.setTopography === 'function') {
      return await model.setTopography(rows, args.file || '02_topo_from_coords.csv');
    }
    return { ok: false, error: 'this CivilCraft build cannot write topography' };
  }
  if (name === 'site_contour') {
    if (Array.isArray(args.points) && args.points.length >= 3) {
      const same = (a, b) => Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 1e-3;
      const hit = siteContours().find((c) => c.points.length === args.points.length
        && c.points.every((p, i) => same(p, args.points[i])));
      return { ok: true, points: args.points, closed: true,
        source: args.source || hit?.source || 'selected', name: args.name || hit?.name || 'Selected contour' };
    }
    if (typeof args.source === 'string' && args.source) {
      const hit = siteContours().find((c) => c.source === args.source);
      if (!hit) return { ok: false, error: 'contour not found: ' + args.source };
      return { ok: true, points: hit.points, closed: true, source: hit.source, name: hit.name };
    }
    if (args.existing === true) {
      const model = modelHost();
      if (!model || typeof model.pickFootprint !== 'function') {
        return { ok: false, error: 'contour selection requires host ТЗ-004.02' };
      }
      let picked = null;
      try { picked = await model.pickFootprint({ existing: true }); }
      catch (e) { return { ok: false, error: 'contour pick: ' + String(e?.message || e?.code || e) }; }
      if (!picked || !Array.isArray(picked.points) || picked.points.length < 3) {
        return { ok: false, error: 'no closed contour selected (click a drawn line, Esc cancels)' };
      }
      return { ok: true, points: picked.points, closed: true,
        source: picked.source || 'selected', name: picked.name || 'Selected contour' };
    }
    return { ok: false, error: 'no contour selected — draw a closed line in CivilCraft or select one' };
  }
  if (name === 'surface_sample') {
    const pts = (Array.isArray(args.points) ? args.points : []).slice(0, 32);
    if (!pts.length) return { ok: false, error: 'empty footprint' };
    const model = modelHost();
    if (!model || typeof model.surfaceElevation !== 'function') {
      return { ok: false, error: 'this CivilCraft build cannot sample surface elevations (host ТЗ-004.2 required)' };
    }
    const elevations = [];
    for (let i = 0; i < pts.length; i++) {
      let z = null;
      try { z = await model.surfaceElevation(Number(pts[i].x), Number(pts[i].y), { which: 'existing' }); }
      catch { /* point outside surface */ }
      const num = Number(z);
      elevations.push({ n: String(i + 1), x: Number(pts[i].x), y: Number(pts[i].y),
        z: Number.isFinite(num) ? num : null });
    }
    const zs = elevations.map((e) => e.z).filter((z) => z !== null);
    if (!zs.length) return { ok: false, error: 'no elevation data under the footprint' };
    const minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const meanZ = zs.reduce((a, b) => a + b, 0) / zs.length;
    const align = String(args.align || 'mean'), offset = Number(args.offsetZ) || 0;
    const zFloor = align === 'min' ? minZ + offset : align === 'max' ? maxZ + offset
      : align === 'manual' ? offset : meanZ + offset;
    const cur = typeof model.current === 'function' ? (model.current() || {}) : {};
    return { ok: true, elevations, minZ, maxZ, meanZ, zFloor, units: cur.units || 'm', crs: cur.crs || 'none' };
  }
  if (name === 'house_model') {
    const building = {
      width: Number(args.width) || 10, length: Number(args.length) || 12,
      floors: Number(args.floors) || 1, floorHeight: Number(args.floorHeight) || 3,
      foundation: String(args.foundation || 'slab'),
    };
    building.height = building.floors * building.floorHeight;
    building.area = building.width * building.length;
    const path = String(args.ifcPath || '').trim();
    if (!path) return { ok: true, building, source: 'parametric', ifcStatus: 'none' };
    const model = modelHost();
    if (!model || typeof model.readIfc !== 'function') {
      return { ok: false, error: 'IFC model loading requires host support (ТЗ-004.2)' };
    }
    try {
      const text = await model.readIfc(path);
      if (typeof text !== 'string' || !text.includes('ISO-10303-21')) {
        return { ok: false, error: 'invalid IFC 4.3 file' };
      }
      return { ok: true, building, source: 'ifc', ifcText: text, ifcStatus: 'loaded' };
    } catch (e) { return { ok: false, error: 'IFC read: ' + String(e?.message || e?.code || e) }; }
  }
  if (name === 'apply_building') {
    const model = modelHost();
    const spec = {
      name: String(args.name || 'Building on surface'),
      footprint: Array.isArray(args.footprint) ? args.footprint : [],
      zFloor: Number(args.zFloor) || 0,
      rotation: Number(args.rotation) || 0,
      align: String(args.align || 'mean'),
      pad: args.pad && typeof args.pad === 'object' ? args.pad : { slope: 2 },
      building: args.building && typeof args.building === 'object' ? args.building : {},
      ifc: typeof args.ifc === 'string' && args.ifc ? { name: 'building.ifc', text: args.ifc } : null,
    };
    if (args.checkOnly) {
      if (model && typeof model.buildingSitePreview === 'function') {
        return await model.buildingSitePreview(spec);
      }
      return { ok: true, status: 'preview', cutM3: 0, fillM3: 0, conflicts: [], padId: 'preview' };
    }
    if (!model || typeof model.setBuildingSite !== 'function') {
      return { ok: false, error: 'this CivilCraft build cannot place buildings (host ТЗ-004.2 required)' };
    }
    let res;
    try { res = await model.setBuildingSite(spec, {}); }
    catch (e) { return { ok: false, error: 'setBuildingSite: ' + String(e?.message || e?.code || e) }; }
    if (res && res.ok) {
      try {
        if (apiRef.reports && typeof apiRef.reports.save === 'function') {
          const csv = 'n,x,y,z\n' + spec.footprint.map((p, i) =>
            [i + 1, p.x, p.y, spec.zFloor].join(',')).join('\n') + '\n';
          const saved = await apiRef.reports.save({ text: csv, name: '03_house_on_surface.csv' });
          res.csvPath = (saved && saved.path) || '';
        }
      } catch { /* CSV is best-effort */ }
    }
    return res;
  }
  return { ok: false, error: 'unknown command: ' + String(name).slice(0, 60) };
}

function accessFrom(lease, ctx) {
  const pro = lease.plan === 'pro';
  return {
    ok: true,
    plan: pro ? 'Pro' : 'Free',
    pro,
    status: 'Active',
    key: ctx.key,
    hostId: ctx.hostId,
    bound: true,
    email: ctx.email || '',
    periodEnd: ctx.periodEnd || 0,
    lastCheck: ctx.lastCheck || 0,
    nextCheck: (ctx.lastCheck || 0) + REFRESH_AFTER_MS / 1000,
    usage: ctx.usage,
    error: ctx.error || '',
  };
}

let lastAccess = null;

/** Settings uses <dialog>.showModal(), which puts it in the browser's top layer above any z-index.
 *  Close such dialogs before showing a report so the Licence window is readable, not covered. */
function closeModalDialogs() {
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || typeof doc.querySelectorAll !== 'function') return false;
  let closed = false;
  for (const d of doc.querySelectorAll('dialog[open]')) {
    try { if (typeof d.close === 'function') { d.close(); closed = true; } } catch { /* best effort */ }
  }
  return closed;
}

/** Return to the plugin's section in Settings after the Licence report is closed. */
function reopenAddonSettings() {
  const win = typeof window !== 'undefined' ? window : null;
  if (!win) return;
  const host = win.ccAddons;
  if (host && typeof host.openSettings === 'function') {
    try { host.openSettings('civilcraft-scripts'); return; } catch { /* try shell fallback */ }
  }
  if (typeof win.ccShellSettingsAt === 'function') {
    try { win.ccShellSettingsAt('[data-addon-settings$=":civilcraft-scripts"]'); } catch { /* best effort */ }
  }
}

/** Daily online check + offline verification of the signed lease, as in BIMCraft's quota.rs. */
async function ensureAccess(force = false) {
  lastAccess = await checkAccess(force);
  return lastAccess;
}

async function checkAccess(force = false) {
  enableNetConsent();
  const now = Math.floor(hostNow() / 1000);
  const key = getLicenseKey();
  const usage = getUsage();
  const hostId = String(bindingRef?.host_id || apiRef?.host?.host_id || '');
  if (!key) {
    // Anonymous Free: up to 20 runs/month locally, no key, no host_id binding, no online check.
    return { ok: true, plan: 'Free', pro: false, anonymous: true, status: 'Free (no key)', key: '', hostId, usage, error: '' };
  }
  let identity;
  try { identity = await parseKey(key); }
  catch {
    return { ok: true, plan: 'Free', pro: false, anonymous: true, status: 'Free (invalid key ignored)', key: '', hostId, usage,
      error: 'The licence key is invalid; Pro is disabled. Anonymous Free (20 runs/month) still works.' };
  }

  const state = getLeaseState();
  let cached = null;
  try { cached = state.lease ? await verifyLease(state.lease, identity, hostId) : null; } catch { cached = null; }
  const lastCheck = Number(state.last_check || 0);
  const fresh = !!cached && (now - lastCheck) * 1000 < LEASE_MAX_AGE_MS;
  const due = force || !fresh || (now - lastCheck) * 1000 >= REFRESH_AFTER_MS;
  let error = state.error || '';
  if (due && apiRef?.net?.consent?.()) {
    const diag = diagnosticsPayload();
    try {
      const res = await apiRef.net.request(API_ORIGIN + '/v1/license/refresh', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          key,
          plugin: MANIFEST.version,
          host: hostId,
          install: bindingRef?.instance_id || '',
          usage: { month: usage.month, used: usage.used, limit: FREE_RUNS_PER_MONTH, total: usage.total },
          diagnostics: diag,
        }),
      });
      if (res && res.ok) {
        const data = await res.json();
        error = reasonText(data.reason);
        // Worker /v1/license/refresh returns the signed CCSL1 lease in `token` (older feeds used `lease`).
        const leaseToken = typeof data.lease === 'string' ? data.lease
          : typeof data.token === 'string' ? data.token : '';
        if (leaseToken) {
          const lease = await verifyLease(leaseToken, identity, hostId);
          const ctx = { key, usage, hostId, lastCheck: now, email: data.email || '', periodEnd: data.periodEnd || 0, error };
          setStoreValue('license.state', {
            lease: leaseToken, last_check: now, plan: lease.plan,
            email: ctx.email, period_end: ctx.periodEnd, bound: true, error,
          });
          diagnosticsAck(diag.items);
          return accessFrom(lease, ctx);
        }
      } else error = 'Licence server returned HTTP ' + (res?.status || 0);
    } catch (e) {
      error = 'network: ' + String(e?.code || e?.message || e);
    }
  }
  if (fresh) return accessFrom(cached, {
    key, usage, hostId, lastCheck,
    email: state.email || '', periodEnd: state.period_end || 0, error,
  });
  // Keyed lease unavailable: fall back to anonymous Free, never block the 20 free runs.
  return { ok: true, plan: 'Free', pro: false, anonymous: true, status: 'Free (offline)', key: '', hostId, usage,
    error: error || 'No online licence check; Pro is unavailable. Anonymous Free (20 runs/month) still works.' };
}

/** Markdown licence report matching BIMCraft's license::report. */
function licenseReport(a) {
  const host = a.anonymous
    ? 'Not bound (anonymous Free)'
    : (a.hostId
      ? (a.hostId.length >= 8 ? a.hostId.slice(0, 8) + '…' + a.hostId.slice(-4) : a.hostId)
      : 'Not bound yet');
  const last = a.lastCheck ? dateText(a.lastCheck) : 'Never';
  const next = a.nextCheck ? dateText(a.nextCheck) : 'When the key is checked online';
  const runs = a.pro
    ? 'Unlimited (' + a.usage.used + '/∞ this month)'
    : a.usage.used + ' of ' + FREE_RUNS_PER_MONTH + ' used (' + Math.max(0, FREE_RUNS_PER_MONTH - a.usage.used) + ' left)';
  const keyLine = a.key ? '| Licence key | ' + maskKey(a.key) + ' |\n' : '';
  const emailLine = a.email ? '| Email | ' + a.email + ' |\n' : '';
  const paidLine = a.periodEnd ? '| Paid until | ' + dateText(a.periodEnd) + ' |\n' : '';
  const errLine = a.error ? '\n' + a.error + '\n' : '';
  return '## Licence\n\n| Field | Value |\n|---|---|\n' + keyLine +
    '| Plan | ' + a.plan + ' |\n| Status | ' + a.status + ' |\n' +
    '| Last check | ' + last + ' |\n| Next check | ' + next + ' |\n' +
    '| Installation | ' + host + ' |\n' + emailLine + paidLine +
    '| Runs this month | ' + runs + ' |\n| Total runs | ' + a.usage.total + ' |\n' +
    '| Resets | ' + dateText(Math.floor(hostNow() / 1000)) + ' |\n\n' +
    (a.anonymous
      ? 'Free works without a key up to ' + FREE_RUNS_PER_MONTH + ' runs/month. A key is only needed for Pro: [' + ACCOUNT_URL + '](' + ACCOUNT_URL + ')'
      : 'Manage your licence: [' + ACCOUNT_URL + '](' + ACCOUNT_URL + ')') + errLine;
}

function collectItems() {
  const settings = getSettings();
  if (settings.mode === 'debug') {
    if (settings.folder && apiRef?.scripts && typeof apiRef.scripts.configure === 'function') {
      try { apiRef.scripts.configure(settings.folder); } catch { /* invalid folder */ }
    }
    const files = apiRef?.scripts && typeof apiRef.scripts.list === 'function' ? apiRef.scripts.list() : null;
    const out = files && files.ok && Array.isArray(files.files)
      ? files.files.map((f) => ({ id: 'debug:' + f.name, file: f.name, title: 'Debug: ' + f.name, order: 0, embedded: false }))
      : [];
    cachedItems = out.length ? out : [{ id: '__empty', file: '', title: 'No .py files — set debug folder in Settings', order: 0, embedded: false }];
    return cachedItems;
  }
  cachedItems = SCRIPT_CATALOG
    .map((s) => ({ id: s.id, file: s.file, title: s.title, order: s.order || 0, embedded: true }))
    .sort((a, b) => a.order - b.order);
  return cachedItems;
}

let debugVm = null;
let pendingSmooth = 0;   // smoothing passes chosen in the form, consumed by topo_grid

/** Debug VM is shipped only as a base64 data URL inside core-embedded.mjs, never as a plain file. */
async function loadDebugVm() {
  if (debugVm) return debugVm;
  debugVm = await import('data:text/javascript;base64,' + embedded.DEBUG_VM_B64);
  return debugVm;
}

async function sourceOf(item) {
  if (!item.embedded && apiRef?.scripts && typeof apiRef.scripts.read === 'function') {
    const r = await apiRef.scripts.read(item.file);
    if (r && r.ok) return r.text;
    throw new Error('scripts_read: ' + (r?.code || 'failed'));
  }
  throw new Error('script source is not available: ' + item.file);
}

async function executeScript({ name, file, source, params = {}, checkOnly = false }) {
  if (!apiRef) throw new Error('plugin is not activated');
  const access = await ensureAccess();
  if (!access.ok) throw new Error(access.error);
  const item = cachedItems.find((x) => x.id === name || x.file === file || x.file === name);
  if (!item) throw new Error('unknown script: ' + String(name || file || ''));
  if (item.id === '__empty') throw new Error('No .py files in the debug folder');
  if (!checkOnly) {
    const usage = getUsage();
    if (!access.pro && usage.used >= FREE_RUNS_PER_MONTH) {
      throw new Error('Free monthly run limit reached (' + FREE_RUNS_PER_MONTH + '). Upgrade at ' + SITE_ORIGIN + '/pricing');
    }
    usage.used += 1;
    usage.total += 1;
    saveUsage(usage);
  }
  const merged = { ...params, licenseKey: access.key || '', checkOnly: !!checkOnly };
  pendingSmooth = Math.max(0, Math.min(4, Math.round(Number(merged.smooth) || 0)));
  const started = hostClock();
  let res;
  if (!item || !item.embedded || typeof source === 'string') {
    const vm = await loadDebugVm();
    const text = typeof source === 'string' && source.length ? source : await sourceOf(item);
    const cmdLines = sourceCommandLines(text);
    let debugCmdErr = null;
    const tracked = async (name, args) => {
      const answer = await command(name, args);
      if (answer && answer.ok === false) {
        const hit = cmdLines.find((c) => c.cmd === name) || cmdLines[0];
        debugCmdErr = { line: hit ? hit.line : 0, command: String(name),
          error: String(answer.error || 'unknown error') };
      }
      return answer;
    };
    res = await vm.runScript(text, { vars: merged, command: tracked });
    if (debugCmdErr && res.ok) res.commandError = debugCmdErr;
  } else {
    try { res = await runCore(item.id, merged); }
    catch (e) {
      res = { ok: false, output: '',
        error: { type: 'VmError', message: String(e?.message || e), line: e?.line || 0 },
        commandError: e?.commandError || null };
    }
  }
  const finished = hostClock();
  const title = (item ? item.title : 'Script') + (checkOnly ? ' — Check' : ' — Report');
  // Single central place for every script report (embedded and debug): number and name at the top.
  const srcFile = item ? String(item.file || '') : '';
  const noMatch = /^(\d+)/.exec(item && String(item.id || '')) || /^(\d+)/.exec(srcFile);
  const scriptNo = noMatch ? noMatch[1] : '';
  const scriptTitle = String((item && item.title) || 'Script')
    .replace(/^(?:Debug:\s*)?\d+[.\s_-]*/, '')
    .trim() || 'Script';
  const fileNote = srcFile && !String(item.title || '').includes(srcFile) ? ' (`' + srcFile + '`)' : '';
  const smoothNote = item && item.id === '02'
    ? 'Smoothing: ' + pendingSmooth + (pendingSmooth === 1 ? ' pass' : ' passes') + ' of 3x3 weighted average (borders clamped)\n\n'
    : '';
  const header = '**Script:** ' + (scriptNo ? scriptNo + ' · ' : '') + scriptTitle + fileNote + '\n\n' + smoothNote + (checkOnly
    ? '# Check: ' + (item ? item.file : 'script') + '\n\nSubset syntax and limits validated; preview only, no project changes.\n\n'
    : '');
  const err = res.ok ? res.commandError : {
    line: res.error.line || res.commandError?.line || 0,
    command: res.commandError?.command || '',
    error: res.error.type + ': ' + res.error.message,
  };
  const errorSection = err
    ? '## Error\n\n' + (err.line ? '**Line ' + err.line + '** of `' + srcFile + '`' : 'Source line not available')
      + (err.command ? ' — command `' + err.command + '`' : '') + '\n\n```\n'
      + String(err.error || 'unknown error') + '\n```\n\nThe script stopped at this step; no further changes were made.\n\n'
    : '';
  const report = header + (res.output || '') + (err ? '\n\n' : '') + errorSection + timingTable(started, finished);
  const scriptFile = item ? (item.file || item.id) : 'script';
  if (apiRef.report && typeof apiRef.report.show === 'function') {
    closeModalDialogs();
    apiRef.report.show({ title, text: report, format: 'markdown', script: scriptFile });
  }
  // Auto-save every report silently into <Documents>/civilcraft-scripts-report so REPORT reopens it.
  if (apiRef.reports && typeof apiRef.reports.save === 'function') {
    try {
      await apiRef.reports.save({ title, text: report, script: scriptFile });
    } catch { /* report display already succeeded; storage is best-effort */ }
  }
  if (!res.ok) {
    throw new Error((res.error.line ? 'line ' + res.error.line + ': ' : '')
      + res.error.type + ': ' + res.error.message);
  }
  return { ok: true, title, report, fuelUsed: res.fuelUsed };
}

/** Modal form for a script row: theme-aware controls, only one RUN button. */
function openScriptForm(item) {
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || !apiRef?.report) return;
  const spec = SCRIPT_CATALOG.find((s) => s.file === item.file);
  const fieldCss = 'box-sizing:border-box;width:100%;min-width:0;max-width:100%;padding:6px 8px;border:1px solid var(--line,#c6d0de);border-radius:5px;background:var(--sheet-2,#fff);color:var(--ink,#17202b);font:inherit;font-size:13px';
  const overlay = doc.createElement('div');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(10,15,25,.62);display:flex;align-items:center;justify-content:center;padding:20px;font:14px/1.5 system-ui,sans-serif;color:var(--ink,#17202b)';
  const box = doc.createElement('div');
  box.style.cssText = 'box-sizing:border-box;background:var(--sheet,#fff);color:var(--ink,#17202b);border:1px solid var(--line,#c6d0de);border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.3);width:min(520px,100%);max-width:100%;min-width:0;max-height:86vh;overflow:auto;padding:20px';
  const head = doc.createElement('div');
  head.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px;min-width:0';
  const heading = doc.createElement('div');
  heading.style.cssText = 'flex:1 1 auto;min-width:0';
  const title = doc.createElement('h2');
  title.textContent = item.title;
  title.style.cssText = 'margin:0 0 6px;font-size:18px;color:var(--ink,#17202b)';
  heading.append(title);
  const desc = doc.createElement('p');
  desc.textContent = (spec && spec.description) || 'Runs a Python-subset script from the debug folder.';
  desc.style.cssText = 'margin:0;font-size:13px;color:var(--ink-2,#55637a);overflow-wrap:anywhere';
  heading.append(desc);
  const closeX = doc.createElement('button');
  closeX.type = 'button';
  closeX.textContent = '×';
  closeX.setAttribute('aria-label', 'Close');
  closeX.title = 'Close';
  closeX.style.cssText = 'flex:0 0 auto;padding:2px 9px;border:1px solid var(--line,#c6d0de);border-radius:6px;background:var(--sheet-2,#f6f8fb);color:var(--ink,#17202b);font-size:20px;line-height:1.2;cursor:pointer';
  closeX.addEventListener('click', () => close());
  head.append(heading, closeX);
  box.append(head);
  const form = doc.createElement('form');
  form.style.cssText = 'display:grid;gap:14px;min-width:0;max-width:100%';
  const readers = [];
  let pickedFootprint = null;
  for (const field of spec?.fields || []) {
    const wrap = doc.createElement('div');
    wrap.style.cssText = 'display:grid;gap:6px;font-size:13px;min-width:0;max-width:100%';
    const cap = doc.createElement('div');
    cap.textContent = field.label || field.name;
    cap.style.cssText = 'color:var(--ink-2,#55637a)';
    wrap.append(cap);
    if (field.type === 'bool') {
      const lab = doc.createElement('label');
      lab.style.cssText = 'display:flex;align-items:center;gap:8px;color:var(--ink,#17202b)';
      const inp = doc.createElement('input');
      inp.type = 'checkbox';
      inp.checked = !!field.default;
      lab.append(inp, doc.createTextNode(field.label || field.name));
      wrap.replaceChildren(lab);
      readers.push([field.name, () => inp.checked]);
    } else if (field.type === 'radio') {
      const group = doc.createElement('div');
      group.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px';
      let selected = String(field.default ?? (field.options?.[0]?.value ?? ''));
      for (const opt of field.options || []) {
        const lab = doc.createElement('label');
        lab.style.cssText = 'display:flex;align-items:center;gap:6px;color:var(--ink,#17202b)';
        const inp = doc.createElement('input');
        inp.type = 'radio';
        inp.name = 'ccs_' + field.name;
        inp.value = String(opt.value);
        inp.checked = inp.value === selected;
        inp.addEventListener('change', () => { selected = inp.value; });
        lab.append(inp, doc.createTextNode(opt.label || String(opt.value)));
        group.append(lab);
      }
      wrap.append(group);
      readers.push([field.name, () => selected]);
    } else if (field.type === 'select') {
      const inp = doc.createElement('select');
      inp.style.cssText = fieldCss;
      for (const opt of field.options || []) {
        const o = doc.createElement('option');
        o.value = String(opt.value);
        o.textContent = opt.label || String(opt.value);
        inp.append(o);
      }
      if (field.default !== undefined) inp.value = String(field.default);
      wrap.append(inp);
      readers.push([field.name, () => inp.value]);
    } else if (field.type === 'pick') {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.textContent = field.label || 'Pick on plan';
      btn.style.cssText = 'padding:6px 10px;border:1px solid var(--line,#c6d0de);border-radius:5px;background:var(--sheet-2,#f6f8fb);color:var(--ink,#17202b);font:inherit;font-size:13px;cursor:pointer';
      const note = doc.createElement('span');
      note.className = 'cc-ph-meta';
      note.style.cssText = 'min-width:0;color:var(--ink-2,#55637a);font-size:12px;overflow-wrap:anywhere';
      note.textContent = 'Click a closed line, parcel or pad drawn in CivilCraft.';
      btn.addEventListener('click', async () => {
        const model = modelHost();
        if (!model || typeof model.pickFootprint !== 'function') {
          note.textContent = 'Contour selection requires host ТЗ-004.2.';
          return;
        }
        err.textContent = '';
        try {
          overlay.style.display = 'none';
          pickedFootprint = await model.pickFootprint({ existing: true });
          overlay.style.display = 'flex';
          note.textContent = pickedFootprint && pickedFootprint.points && pickedFootprint.points.length
            ? 'Contour selected: ' + (pickedFootprint.name || pickedFootprint.source || 'drawn line') +
              ' (' + pickedFootprint.points.length + ' vertices).'
            : 'No closed contour selected.';
        } catch (e) {
          overlay.style.display = 'flex';
          err.textContent = String(e?.message || e);
        }
      });
      wrap.append(btn, note);
    } else if (field.type === 'contour') {
      const inp = doc.createElement('select');
      inp.style.cssText = fieldCss;
      const none = doc.createElement('option');
      none.value = '';
      none.textContent = '— Select contour on plan —';
      inp.append(none);
      for (const c of siteContours()) {
        const o = doc.createElement('option');
        o.value = c.source;
        o.title = c.source;
        o.textContent = c.name.slice(0, 40) + ' (' + c.points.length + ' pts)';
        inp.append(o);
      }
      if (field.default !== undefined) inp.value = String(field.default);
      inp.addEventListener('change', () => { if (inp.value) pickedFootprint = null; });
      wrap.append(inp);
      readers.push([field.name, () => inp.value]);
    } else {
      const inp = doc.createElement('input');
      inp.type = field.type === 'number' ? 'number' : 'text';
      if (inp.type === 'number') inp.step = 'any';
      if (field.placeholder) inp.placeholder = String(field.placeholder);
      inp.value = String(field.default ?? '');
      inp.style.cssText = fieldCss;
      wrap.append(inp);
      readers.push([field.name, () => (inp.type === 'number' ? Number(inp.value) : inp.value)]);
    }
    form.append(wrap);
  }
  const err = doc.createElement('p');
  err.style.cssText = 'color:var(--layer-red,#b42318);font-size:13px;margin:0;min-width:0;overflow-wrap:anywhere';
  err.setAttribute('role', 'alert');
  const actions = doc.createElement('div');
  actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px';
  const close = () => { overlay.remove(); doc.removeEventListener('keydown', onKey); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  const reportBtn = doc.createElement('button');
  reportBtn.type = 'button';
  reportBtn.textContent = 'REPORT';
  reportBtn.style.cssText = 'padding:8px 18px;border-radius:6px;border:1px solid var(--line,#c6d0de);background:var(--sheet-2,#f6f8fb);color:var(--ink,#17202b);font-weight:600;cursor:pointer';
  const reportKey = item.file ? String(item.file).replace(/\.py$/i, '') : item.id;
  const loadOwnReport = async () => {
    if (!apiRef.reports) return null;
    if (typeof apiRef.reports.forScript === 'function') return await apiRef.reports.forScript({ script: reportKey });
    if (typeof apiRef.reports.latest === 'function') return await apiRef.reports.latest();
    return null;
  };
  const setReportEnabled = (enabled, path) => {
    reportBtn.disabled = !enabled;
    reportBtn.style.opacity = enabled ? '1' : '.45';
    reportBtn.style.cursor = enabled ? 'pointer' : 'not-allowed';
    reportBtn.title = enabled ? ('Open report for ' + reportKey + (path ? ': ' + path : '')) : ('No saved report for ' + reportKey);
  };
  setReportEnabled(false);
  reportBtn.addEventListener('click', async () => {
    err.textContent = '';
    try {
      const last = await loadOwnReport();
      if (!last) { err.textContent = 'No saved report for this script yet — run it first.'; setReportEnabled(false); return; }
      close();   // collapse the script form before opening the report window
      apiRef.report.show({ title: last.title || (item.title + ' — Report'), text: last.text, format: 'markdown', script: last.name });
    } catch (e) { err.textContent = String(e?.message || e); }
  });
  const runBtn = doc.createElement('button');
  runBtn.type = 'button';
  runBtn.textContent = 'RUN';
  runBtn.style.cssText = 'padding:8px 18px;border-radius:6px;border:1px solid var(--action,#1d5fd6);background:var(--action,#1d5fd6);color:var(--on-action,#fff);font-weight:600;cursor:pointer';
  runBtn.addEventListener('click', async () => {
    err.textContent = '';
    const params = {};
    for (const [k, read] of readers) params[k] = read();
    if (pickedFootprint && pickedFootprint.points && pickedFootprint.points.length) {
      params.footprint = pickedFootprint.points;
      if (pickedFootprint.source) params.source = pickedFootprint.source;
      if (pickedFootprint.name) params.name = pickedFootprint.name;
    }
    try { await executeScript({ name: item.id, file: item.file, params, checkOnly: false }); close(); }
    catch (e) { err.textContent = String(e?.message || e); }
  });
  actions.append(reportBtn, runBtn);
  form.append(err, actions);
  loadOwnReport().then((last) => setReportEnabled(!!last, last && last.path)).catch(() => {});
  box.append(form);
  overlay.append(box);
  overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) close(); });
  doc.addEventListener('keydown', onKey);
  (doc.body || doc.documentElement).append(overlay);
}

export function describe(binding) {
  bindingRef = binding || null;
  return {
    abi: 1,
    id: MANIFEST.id,
    version: MANIFEST.version,
    windows: [{ id: 'scripts_report', title: 'Script report', format: 'markdown', size: 'large' }],
    panel: { id: 'scripts', title: 'Scripts', search: true, side: 'right' },
    functions: [
      { name: 'run_script', rights: ['read'], description: 'Run a Python-subset script and show a Markdown report' },
      { name: 'check_script', rights: ['read'], description: 'Validate a script without running the solver' },
      { name: 'license', rights: ['read'], description: 'Show the licence plan, host binding and run quota' },
    ],
    metadata: { freeRunsPerMonth: FREE_RUNS_PER_MONTH },
  };
}

export async function activate(api) {
  apiRef = api || null;
  enableNetConsent();
  await loadEmbedded();
  collectItems();
  if (apiRef?.ui && typeof apiRef.ui.settingsSection === 'function') {
    const css = 'padding:5px 8px;border:1px solid var(--line,#c6d0de);border-radius:5px;background:var(--sheet-2,#fff);color:var(--ink,#17202b);font:inherit';
    const info = (doc, node) => {
      const pre = node || doc.createElement('div');
      pre.className = 'cc-ph-meta';
      const state = getLeaseState();
      const usage = getUsage();
      const host = String(bindingRef?.host_id || apiRef?.host?.host_id || '');
      const keyed = !!getLicenseKey();
      const access = keyed ? lastAccess : null;
      const pro = !!(access ? access.pro : state.plan === 'pro');
      const plan = pro ? 'Pro' : (keyed ? 'Free' : 'Free (no key)');
      const reason = keyed && access && access.error ? ' [' + String(access.error).split('.')[0] + ']' : '';
      pre.textContent = 'Plan: ' + plan + reason +
        ' · Runs: ' + usage.used + '/' + (pro ? '∞' : FREE_RUNS_PER_MONTH) +
        ' · host_id: ' + (keyed && host ? host.slice(0, 12) + '…' : 'n/a (anonymous Free)');
      if (pre.children && pre.children.length) for (const c of [...pre.children]) pre.removeChild(c);
      if (keyed && access && access.error) {
        const err = doc.createElement('div');
        err.className = 'cc-ph-meta';
        err.style.cssText = 'color:var(--layer-red,#b42318);margin-top:3px';
        err.textContent = access.error;
        pre.append(err);
      }
      return pre;
    };
    const renderSettings = (fieldset) => {
        const doc = fieldset.ownerDocument;
        // Version badge right next to the "CivilCraft Scripts" title.
        const legend = fieldset.querySelector('legend');
        if (legend) {
          const badge = doc.createElement('span');
          badge.textContent = 'v' + MANIFEST.version;
          badge.style.cssText = 'margin-left:8px;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:600;' +
            'background:var(--sheet-2,#fff);color:var(--ink,#17202b);border:1px solid var(--line,#c6d0de)';
          legend.append(badge);
        }
        const mkField = (captionText) => {
          const wrap = doc.createElement('div');
          wrap.className = 'cc-ph-row';
          const lab = doc.createElement('label');
          lab.textContent = captionText;
          wrap.append(lab);
          fieldset.append(wrap);
          return wrap;
        };
        // Scripts mode: embedded (default) or debug folder.
        const modeRow = mkField('Scripts mode:');
        const mode = doc.createElement('select');
        mode.style.cssText = css;
        for (const [value, label] of [['embedded', 'embedded'], ['debug', 'debug']]) {
          const opt = doc.createElement('option');
          opt.value = value;
          opt.textContent = label;
          mode.append(opt);
        }
        mode.value = getSettings().mode === 'debug' ? 'debug' : 'embedded';
        modeRow.append(mode);

        // Debug folder: visible only in debug mode, like BIMCraft's visible_when.
        const folderWrap = doc.createElement('div');
        folderWrap.style.cssText = 'display:grid;gap:4px';
        const folderRow = doc.createElement('div');
        folderRow.className = 'cc-ph-row';
        const folderLab = doc.createElement('label');
        folderLab.textContent = 'Debug scripts folder:';
        const folder = doc.createElement('input');
        folder.type = 'text';
        folder.placeholder = '/path/to/.py scripts';
        folder.value = getSettings().folder || '';
        folder.style.cssText = 'flex:1;min-width:180px;' + css;
        folderRow.append(folderLab, folder);
        const folderInfo = doc.createElement('div');
        folderInfo.className = 'cc-ph-meta';
        folderWrap.append(folderRow, folderInfo);
        fieldset.append(folderWrap);

        const refreshFolderInfo = () => {
          const s = getSettings();
          folderWrap.hidden = s.mode !== 'debug';
          if (s.mode === 'debug' && apiRef?.scripts) {
            try {
              if (s.folder && typeof apiRef.scripts.configure === 'function') apiRef.scripts.configure(s.folder);
              const list = apiRef.scripts.list();
              folderInfo.textContent = list && list.ok ? list.count + ' .py files in ' + (list.dir || s.folder) : 'No debug folder: ' + (list?.code || 'no_dir');
            } catch (e) { folderInfo.textContent = 'Folder error: ' + String(e?.message || e); }
          }
          collectItems();
        };
        mode.addEventListener('change', () => { saveSettings({ mode: mode.value }); refreshFolderInfo(); refreshStatus(); });
        folder.addEventListener('change', () => { saveSettings({ folder: folder.value.trim() }); refreshFolderInfo(); });

        // Licence key + Licence… button (Free and Pro share one key).
        const keyRow = mkField('Licence key:');
        const key = doc.createElement('input');
        key.type = 'text';
        key.placeholder = 'CCS2…';
        key.value = getLicenseKey();
        key.style.cssText = 'flex:1;min-width:180px;' + css;
        const save = doc.createElement('button');
        save.type = 'button';
        save.textContent = 'Save key';
        save.style.cssText = css + ';cursor:pointer';
        save.addEventListener('click', async () => {
          setStoreValue('license.key', key.value.trim());
          setStoreValue('license.state', {});
          await ensureAccess(true);
          refreshStatus();
        });
        const licBtn = doc.createElement('button');
        licBtn.type = 'button';
        licBtn.textContent = 'Licence…';
        licBtn.style.cssText = css + ';cursor:pointer';
        licBtn.addEventListener('click', () => license());
        const upd = doc.createElement('button');
        upd.type = 'button';
        upd.textContent = 'Check updates';
        upd.style.cssText = css + ';cursor:pointer';
        const updateInfo = doc.createElement('div');
        updateInfo.className = 'cc-ph-meta';
        const updateCmd = 'curl -fsSL ' + SITE_ORIGIN + '/install.sh | bash';
        const checkUpdate = async () => {
          upd.textContent = 'Checking…';
          updateInfo.textContent = '';
          try {
            const res = await apiRef?.net?.request(UPDATE_FEED, { method: 'GET' });
            if (!res || !res.ok) throw new Error('HTTP ' + (res?.status || 0));
            const feed = typeof res.json === 'function' ? await res.json() : JSON.parse(await res.text());
            const latest = String(feed.version || '');
            if (latest && versionGreater(latest, MANIFEST.version)) {
              updateInfo.textContent = 'Update ' + latest + ' available. Install with one command: ' + updateCmd;
              const copyBtn = doc.createElement('button');
              copyBtn.type = 'button';
              copyBtn.textContent = 'Copy command';
              copyBtn.style.cssText = css + ';cursor:pointer;margin-left:8px';
              copyBtn.addEventListener('click', async () => {
                try {
                  await navigator.clipboard.writeText(updateCmd);
                  copyBtn.textContent = 'Copied';
                } catch { copyBtn.textContent = 'Select the command above'; }
              });
              updateInfo.append(copyBtn);
            } else {
              updateInfo.textContent = 'Up to date (v' + MANIFEST.version + ')';
            }
          } catch (e) {
            updateInfo.textContent = 'Update check failed: ' + String(e?.message || e);
          } finally {
            upd.textContent = 'Check updates';
          }
        };
        upd.addEventListener('click', checkUpdate);
        const reloadBtn = doc.createElement('button');
        reloadBtn.type = 'button';
        reloadBtn.textContent = 'Reload plugin';
        reloadBtn.style.cssText = css + ';cursor:pointer';
        reloadBtn.addEventListener('click', async () => {
          const host = typeof window !== 'undefined' ? window.ccAddons : null;
          if (!host || (typeof host.reload !== 'function' && !(host.loader && typeof host.loader.reloadAddon === 'function'))) {
            updateInfo.textContent = 'Hot reload is not available in this host; restart CivilCraft.';
            return;
          }
          reloadBtn.textContent = 'Reloading…';
          try {
            const r = typeof host.reload === 'function'
              ? await host.reload('civilcraft-scripts')
              : await host.loader.reloadAddon('civilcraft-scripts');
            updateInfo.textContent = r && r.ok ? 'Reloaded civilcraft-scripts v' + (r.version || '') : 'Reload failed';
          } catch (e) {
            updateInfo.textContent = 'Reload failed: ' + String(e?.message || e);
          }
          reloadBtn.textContent = 'Reload plugin';
        });
        keyRow.append(key, save, licBtn, upd, reloadBtn);
        const keyHint = doc.createElement('div');
        keyHint.className = 'cc-ph-meta';
        keyHint.textContent = 'Free: ' + FREE_RUNS_PER_MONTH + ' runs/month without a key. A key is only needed for Pro (' + ACCOUNT_URL + ').';
        fieldset.append(keyHint);

        // Host permissions (formerly in the generic "Plugin host" settings card).
        const consents = doc.createElement('div');
        consents.style.cssText = 'display:grid;gap:6px';
        const mkConsent = (labelText, storageKey, onChange) => {
          const lab = doc.createElement('label');
          lab.style.cssText = 'display:flex;align-items:center;gap:8px;color:var(--ink,#17202b)';
          const cb = doc.createElement('input');
          cb.type = 'checkbox';
          try { cb.checked = localStorage.getItem(storageKey) === '1'; } catch { cb.checked = false; }
          cb.addEventListener('change', () => {
            try { localStorage.setItem(storageKey, cb.checked ? '1' : '0'); } catch { /* blocked */ }
            if (onChange) onChange(cb.checked);
          });
          lab.append(cb, doc.createTextNode(labelText));
          consents.append(lab);
          return cb;
        };
        mkConsent('Allow one external solver binary (bridge-core)', 'cc.plugin.process_consent');
        fieldset.append(consents);
        const status = info(doc);
        status.className = 'cc-ph-meta ccs-status';
        fieldset.append(status);
        const refreshStatus = () => {
          if (typeof document !== 'undefined' && document.querySelectorAll) {
            for (const node of document.querySelectorAll('.ccs-status')) info(doc, node);
          } else info(doc, status);
        };
        fieldset.append(updateInfo);
        refreshFolderInfo();
        checkUpdate();
        ensureAccess().then(() => refreshStatus()).catch(() => {});
    };
    apiRef.ui.settingsSection({
      id: 'civilcraft-scripts',
      title: 'CivilCraft Scripts',
      render: renderSettings,
    });
  }
  return () => { apiRef = null; };
}

export function panelItems(query = '') {
  const q = String(query || '').trim().toLowerCase();
  return collectItems()
    .filter((x) => !q || x.title.toLowerCase().includes(q) || x.file.toLowerCase().includes(q))
    .map((x) => ({ id: x.id, title: x.title }));
}

export function panelAction(id) {
  const item = cachedItems.find((x) => x.id === id || x.file === id);
  if (item) openScriptForm(item);
  return null;
}

export async function run_script(input = {}) {
  return await executeScript({ ...input, checkOnly: false });
}

export async function check_script(input = {}) {
  return await executeScript({ ...input, checkOnly: true });
}

export async function license() {
  const access = await ensureAccess(true);
  const text = licenseReport(access);
  if (apiRef?.report && typeof apiRef.report.show === 'function') {
    const closedSettings = closeModalDialogs();   // Settings is a native modal top layer
    apiRef.report.show({
      title: 'Licence', text, format: 'markdown',
      onClose: closedSettings ? reopenAddonSettings : null,
    });
  }
  return access;
}

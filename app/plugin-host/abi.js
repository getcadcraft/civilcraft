/* SPDX-License-Identifier: Apache-2.0 */
/**
 * abi.js — CivilCraft plugin ABI gate (ТЗ-004.01 H2).
 *
 * A script plugin declares `abi` instead of (or alongside) the add-on's `api` field. The host only loads
 * manifests and describe() results whose abi it supports. A minimal manifest needs:
 *   id, version, name, abi, module, permissions, update (optional)
 * The plugin's entry module exports describe(hostApi) which returns its windows, panel, functions,
 * metadata and tools at load time, so no full manifest has to be assembled when packaging.
 *
 * No DOM, no imports — usable in the browser, in Workers and in Node tests.
 */

export const CIVIL_HOST_ABI = 1;
export const SUPPORTED_ABIS = Object.freeze([CIVIL_HOST_ABI]);
export const HOST_APP = 'civilcraft';
export const HOST_VERSION = '0.16';
export const ADDON_API_VERSION = '1.6';

export const KNOWN_PERMISSIONS = Object.freeze([
  'scripts', 'storage', 'net', 'process', 'jobs.run', 'ui.panel', 'ui.toolbarGroup',
  'report.markdown', 'update', 'read', 'edit', 'save', 'export', 'commands', 'objects',
  'model', 'rules', 'files', 'library.data', 'live', 'engine.run',
]);

export const LIMIT_PROFILES = Object.freeze({
  standard: Object.freeze({ name: 'standard', timeoutMs: 30000, fuel: 100000, memoryMb: 64, maxRequestsPerMin: 10 }),
  extended: Object.freeze({ name: 'extended', timeoutMs: 300000, fuel: 1000000, memoryMb: 256, maxRequestsPerMin: 30 }),
});

export const ID_RE = /^[a-z][a-z0-9.-]{1,63}$/;
export const SEMVER_RE = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})(?:-[0-9A-Za-z.-]{1,40})?$/;
export const MODULE_RE = /^(\.\/)?[A-Za-z0-9_][A-Za-z0-9_./-]*\.m?js$/;
export const TOOL_NAME_RE = /^[a-z][a-z0-9_]{1,63}$/;
export const DESCRIPTOR_ID_RE = /^[a-z][a-z0-9_-]{0,63}$/;
export const RIGHTS = Object.freeze(['read', 'edit', 'save', 'export']);

const bad = (reason, detail = '', manifest = null) => ({ ok: false, reason, detail, manifest });

/** Is `abi` a number this host can load? → {ok, abi, reason}. */
export function checkAbi(raw, { abis = SUPPORTED_ABIS } = {}) {
  const n = typeof raw === 'number' ? raw : (typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN);
  if (!Number.isInteger(n)) return { ok: false, abi: null, reason: 'abi' };
  return abis.includes(n) ? { ok: true, abi: n, reason: '' } : { ok: false, abi: n, reason: 'abi' };
}

/** Check a plugin manifest and normalise it into the shape AddonLoader already understands. */
export function checkPluginManifest(raw, { abi = CIVIL_HOST_ABI, app = HOST_APP } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('manifest', 'plugin.json is not an object');
  const gate = checkAbi(raw.abi);
  if (!gate.ok) return bad('abi', 'unsupported abi ' + String(raw.abi), raw);
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id) || /\.\.|--|[.-]$/.test(raw.id)) return bad('manifest', 'id', raw);
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60 || /[\u0000-\u001f<>]/.test(raw.name)) return bad('manifest', 'name', raw);
  if (typeof raw.version !== 'string' || !SEMVER_RE.test(raw.version)) return bad('manifest', 'version', raw);
  const modulePath = typeof raw.module !== 'string' ? null : raw.module.replace(/^\.\//, '');
  if (!modulePath || !MODULE_RE.test(modulePath) || modulePath.includes('..') || modulePath.includes('//')) return bad('manifest', 'module', raw);
  const perms = raw.permissions === undefined ? [] : raw.permissions;
  if (!Array.isArray(perms) || perms.length > 24 || !perms.every((p) => typeof p === 'string' && KNOWN_PERMISSIONS.includes(p))) return bad('manifest', 'permissions', raw);
  let update = null;
  if (raw.update !== undefined) {
    if (!raw.update || typeof raw.update !== 'object' || Array.isArray(raw.update)) return bad('manifest', 'update', raw);
    const u = raw.update;
    if (typeof u.url !== 'string' || !/^https:\/\/[^\s"'<>]+$/.test(u.url)) return bad('manifest', 'update.url', raw);
    if (typeof u.key !== 'string' || !/^[A-Za-z0-9._:-]{2,80}$/.test(u.key)) return bad('manifest', 'update.key', raw);
    update = { url: u.url, key: u.key, channel: typeof u.channel === 'string' && /^[a-z0-9._-]{1,32}$/.test(u.channel) ? u.channel : 'stable' };
  }
  const m = {
    id: raw.id, name: raw.name.trim(), version: raw.version, abi: gate.abi,
    module: modulePath, entry: modulePath,        // entry keeps the existing AddonLoader import path working
    permissions: [...new Set(perms)],
    apps: [app], api: ADDON_API_VERSION, license: 'Apache-2.0',
    plugin: true, ...(update ? { update } : {}),
  };
  return { ok: true, manifest: m, reason: '', detail: '' };
}

/** Validate what a plugin returns from describe(hostApi) against its manifest and this host's ABI. */
export function validateDescribe(desc, manifest, { abi = CIVIL_HOST_ABI, allowMissing = false } = {}) {
  const reject = (reason, detail = '') => ({ ok: false, reason, detail, descriptor: null });
  if (desc === undefined || desc === null) return allowMissing ? { ok: true, descriptor: null, reason: '', detail: '' } : reject('describe', 'describe() returned nothing');
  if (typeof desc !== 'object' || Array.isArray(desc)) return reject('describe', 'describe() must return an object');
  const gate = checkAbi(desc.abi === undefined ? manifest?.abi : desc.abi);
  if (!gate.ok) return reject('abi', 'describe() abi ' + String(desc.abi));
  if (manifest && desc.id !== undefined && desc.id !== manifest.id) return reject('describe', 'id does not match the manifest');
  if (manifest && desc.version !== undefined && desc.version !== manifest.version) return reject('describe', 'version does not match the manifest');
  const permSet = new Set((manifest && manifest.permissions) || []);
  const declared = Array.isArray(desc.permissions) ? desc.permissions : null;
  if (declared) {
    if (declared.length > 24 || !declared.every((p) => typeof p === 'string' && KNOWN_PERMISSIONS.includes(p))) return reject('describe', 'permissions');
    for (const p of declared) if (!permSet.has(p)) return reject('describe', 'permission escalation: ' + p);
  }
  const out = { abi: gate.abi, id: desc.id || manifest?.id || '', version: desc.version || manifest?.version || '', windows: [], panel: null, functions: [], tools: [], metadata: {} };
  if (desc.windows !== undefined) {
    if (!Array.isArray(desc.windows) || desc.windows.length > 16) return reject('describe', 'windows');
    for (const w of desc.windows) {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string' || !DESCRIPTOR_ID_RE.test(w.id) || typeof w.title !== 'string' || w.title.length > 120) return reject('describe', 'window');
      if (w.format !== undefined && w.format !== 'markdown' && w.format !== 'text') return reject('describe', 'window.format');
      out.windows.push({ id: w.id, title: w.title, format: w.format || 'text', size: w.size === 'large' ? 'large' : 'normal' });
    }
  }
  if (desc.panel !== undefined && desc.panel !== null) {
    const p = desc.panel;
    if (typeof p !== 'object' || typeof p.id !== 'string' || !DESCRIPTOR_ID_RE.test(p.id) || typeof p.title !== 'string' || p.title.length > 120) return reject('describe', 'panel');
    if (!permSet.has('ui.panel')) return reject('describe', 'panel needs the ui.panel permission');
    out.panel = { id: p.id, title: p.title, search: p.search !== false, side: p.side === 'left' ? 'left' : 'right' };
  }
  const readList = (v, field) => {
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.length > 64) throw field;
    const res = [];
    for (const x of v) {
      if (!x || typeof x !== 'object' || typeof x.name !== 'string' || !TOOL_NAME_RE.test(x.name)) throw field;
      const rights = x.rights === undefined ? ['read'] : x.rights;
      if (!Array.isArray(rights) || rights.length > 4 || !rights.every((r) => RIGHTS.includes(r))) throw field;
      res.push({ name: x.name, rights: [...new Set(rights)], description: typeof x.description === 'string' ? x.description.slice(0, 300) : '' });
    }
    return res;
  };
  try { out.functions = readList(desc.functions, 'functions'); out.tools = readList(desc.tools, 'tools'); }
  catch (field) { return reject('describe', field); }
  const names = [...out.functions, ...out.tools].map((x) => x.name);
  if (new Set(names).size !== names.length) return reject('describe', 'duplicate function/tool name');
  if (desc.metadata !== undefined) {
    if (!desc.metadata || typeof desc.metadata !== 'object' || Array.isArray(desc.metadata)) return reject('describe', 'metadata');
    try { out.metadata = JSON.parse(JSON.stringify(desc.metadata)); } catch { return reject('describe', 'metadata'); }
  }
  return { ok: true, descriptor: out, reason: '', detail: '' };
}

/** The binding handed to describe() and to activate(api): identity, ABI and trusted time. */
export function hostBinding({ host_id, abi = CIVIL_HOST_ABI, now = () => Date.now(), clock = null, instance_id = '', app = HOST_APP }) {
  return Object.freeze({
    host_id, instance_id, abi, app, apiVersion: ADDON_API_VERSION,
    now: () => clock ? clock.now() : now(),
    clock: clock ? Object.freeze({ now: () => clock.now(), monotonic: () => clock.monotonic(), trusted: true }) : Object.freeze({ now: () => now(), monotonic: () => now(), trusted: false }),
  });
}

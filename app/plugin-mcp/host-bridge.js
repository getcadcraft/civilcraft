/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: diagnostics are read by assistants (MCP), not shown on the page. */
/**
 * host-bridge.js — connects the ТЗ-007 plugin hub to CivilCraft's desktop bridge, AddonLoader and undo stack.
 * Keeps the pure core (registry/files/params/runner/reports/verify) free of browser globals.
 */
import { createPluginHub } from './index.js';

const enc = (s) => new TextEncoder().encode(String(s || ''));

/** Adapt cadcraftDesktop (readFile / stat / listDir) to the fs interface the registry expects. */
export function desktopFs(bridge) {
  if (!bridge || typeof bridge.readFile !== 'function') return null;
  return {
    async readFile(file) {
      const b = await bridge.readFile(String(file));
      return typeof b === 'string' ? enc(b) : b;
    },
    async stat(file) {
      if (typeof bridge.stat === 'function') {
        const s = await bridge.stat(String(file));
        if (!s) return null;
        return { size: Number(s.size || 0), mtimeMs: Number(s.mtimeMs || s.mtime || 0),
          isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false };
      }
      const b = await bridge.readFile(String(file));
      return { size: typeof b === 'string' ? enc(b).byteLength : Number(b && b.byteLength || 0), mtimeMs: 0,
        isFile: () => true, isDirectory: () => false, isSymbolicLink: () => false };
    },
    async lstat(file) { return this.stat(file); },
    async readdir(dir) {
      if (typeof bridge.listDir !== 'function') return [];
      const rows = await bridge.listDir(String(dir));
      return (rows || []).map((r) => typeof r === 'string'
        ? { name: r, isDirectory: () => false, isFile: () => true, isSymbolicLink: () => false }
        : { name: String(r.name || ''), isDirectory: () => !!r.dir, isFile: () => !r.dir, isSymbolicLink: () => false });
    },
  };
}

/** Group every project edit fn() makes into ONE undo step with `label`; roll back on error/timeout. */
export function projectUndoStep(project) {
  return async (label, fn) => {
    const p = typeof project === 'function' ? project() : project;
    const depth = p.undoStack.length, redo = p.redoStack.slice();
    let res;
    try { res = await fn(); }
    catch (e) {
      let n = 0;
      while (p.undoStack.length > depth && n++ < 50 && p.undo()) { /* undo partial edits */ }
      p.redoStack.length = 0;
      p.redoStack.push(...redo);
      throw e;
    }
    const added = p.undoStack.length - depth;
    if (added > 0) {
      const steps = p.undoStack.splice(depth, added);
      const undo = new Map(), redoMap = new Map();
      for (const s of steps) {
        for (const [k, v] of (s.rec && s.rec.undo) || []) if (!undo.has(k)) undo.set(k, v);
        for (const [k, v] of (s.rec && s.rec.redo) || []) redoMap.set(k, v);
      }
      p.pushStep(p.stepOf(label, { undo, redo: redoMap }));
    } else {
      p.pushStep(p.stepOf(label, { undo: new Map(), redo: new Map() }));
    }
    return res;
  };
}

/** Execute through the ABI 1 plugin module registered by AddonLoader (civilcraft-scripts). */
export function pluginExecutor(getAddon) {
  return async ({ plugin, script, params, mode, timeoutMs }) => {
    const addon = typeof getAddon === 'function' ? getAddon(plugin.id) : null;
    const mod = addon && (addon.module || addon.exports || addon.api);
    const fn = mod && (mode === 'preview' && typeof mod.check_script === 'function' ? mod.check_script : mod.run_script);
    if (typeof fn !== 'function') {
      return { ok: false, error: 'Plugin "' + plugin.id + '" is not active or has no run_script() entry. Enable it in Settings › Add-ons.' };
    }
    const input = {
      name: script.id, file: script.relativePath,
      params: { ...(params || {}), ...(mode === 'preview' ? { checkOnly: true } : {}) },
    };
    let timer;
    try {
      const pending = Promise.resolve().then(() => fn(input));
      const out = timeoutMs ? await Promise.race([
        pending,
        new Promise((_, rej) => { timer = setTimeout(() => rej(Object.assign(new Error('Script timed out after ' + Math.round(timeoutMs / 1000) + ' s.'), { code: 'timeout' })), timeoutMs); }),
      ]) : await pending;
      return {
        ok: true,
        stdout: typeof out === 'string' ? out : String((out && (out.report || out.output)) || JSON.stringify(out || '')),
        stderr: '', artifacts: [], structured: out && typeof out === 'object' ? out : {},
      };
    } catch (e) {
      return { ok: false, timedOut: !!(e && e.code === 'timeout'), error: e && e.message ? e.message : String(e) };
    } finally { clearTimeout(timer); }
  };
}

/** Mount all 18 ТЗ-007 tools on host.control and return the hub (window.civilcraftPlugins, for tests/console). */
export function mountPluginMcp(control, opts = {}) {
  const bridge = opts.bridge || (typeof window !== 'undefined' ? window.cadcraftDesktop : null) || null;
  const fs = opts.fs || desktopFs(bridge);
  const path = opts.path || null;
  const loader = opts.loader || (typeof window !== 'undefined' ? window.ccAddons?.loader : null);
  const addons = () => (opts.addons || (loader && typeof loader.list === 'function' ? loader.list() : []) || []);
  const getAddon = opts.getAddon || ((id) => addons().find((a) => String(a && a.id) === String(id)) || null);
  let homeCache = '';
  const home = opts.home || (() => homeCache
    || (bridge && bridge.env && bridge.env.HOME)
    || (typeof window !== 'undefined' && window.__ccHome)
    || (() => {
      const ptr = bridge && bridge.localAddonsDir || (typeof window !== 'undefined' && window.ccLocalAddonsDir) || '';
      const m = String(ptr).match(/^(.+?)[\\/](?:\.config[\\/])?civilcraft[\\/]addons$/i);
      return m ? m[1] : '';
    })()
    || '');
  const hub = createPluginHub({
    fs, path, bridge, loader,
    home,
    hostVersion: opts.hostVersion || '0.16.0',
    pluginRoots: opts.pluginRoots || [],
    hasEdit: opts.hasEdit || (() => Array.isArray(control.groups) ? control.groups.includes('edit') : true),
    step: opts.step || ((label, fn) => control.step ? control.step(label, fn) : fn()),
    executor: opts.executor || pluginExecutor(getAddon),
    writeFile: opts.writeFile || (bridge && typeof bridge.writeFile === 'function'
      ? (p, bytes) => bridge.writeFile(String(p), bytes) : null),
  });
  for (const def of hub.tools) control.tool(def);
  if (typeof window !== 'undefined') {
    window.civilcraftPlugins = hub;
    window.addEventListener('cc-addons-reloaded', () => { hub.refresh(); });
  }
  if (!opts.home && bridge && typeof bridge.homeDir === 'function') {
    Promise.resolve().then(() => bridge.homeDir()).then((h) => {
      if (typeof h === 'string' && h.trim()) { homeCache = String(h).trim().replace(/[\\/]+$/, ''); hub.refresh(); }
    }).catch(() => { /* bridge without homeDir */ });
  }
  return hub;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lua-runner.js — runs one Lua script over an app's tools (MW.578). DOM-free: a worker or Node. Own design on the vendored Lua 5.4
 * build (assets/vendor/wasmoon, MIT; the engine files are fetched from our own origin only).
 *
 * A fresh Lua state per run. The script sees one global `cc` (also `require('cadcraft')`), one function per tool:
 *   cc.line_add{ x1 = 0, y1 = 0, x2 = 5, y2 = 0 }      cc.objects_list()      cc.tools()      cc.help('line_add')      cc.app      cc.null
 * The host call looks blocking to the script: the tool function waits on a promise inside the script's own coroutine (the engine's
 * own `:await()`, wrapped in the prelude below), so no JSPI and no SharedArrayBuffer are needed. Stop = the page ends the worker.
 *
 *   runLua({ source, file, offset, budget, app, tools }, { runtime: { luaJs, luaWasm }, out(stream, text), call(name, args), progress(p) })
 *     → { ok, error?: { message, line, kind } }       kind: 'error' | 'budget' | 'host'
 * `budget` = lines (as for Python); the Lua count hook runs every 1000 VM instructions and the limit is budget × 200 instructions.
 * The hook raises an error again at every later hook once the budget is spent, so pcall cannot keep a runaway script alive.
 */
import { say } from './words.js';

const NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined' && typeof WorkerGlobalScope === 'undefined';
export const LUA_INSTR_PER_LINE = 200;   // Lua runs about 1.7e8 instructions a second here: 5,000,000 lines → 1e9 instructions, a few seconds of a tight loop

let lib = null, loading = null, loadedKey = '';
async function wasmUri(url, progress) {
  if (NODE && !/^(https?|blob|data):/.test(url)) return url;
  // fetch with progress (and from "Keep Python on this device" when it holds the file), then hand the engine a same-origin blob: URL
  let r = null;
  try { if (typeof caches !== 'undefined') r = (await (await caches.open('cc-addon-python:v1')).match(url)) || null; } catch { r = null; }
  if (!r) {
    try { r = await fetch(url); } catch { throw new Error(say('pyhost.lua.offline')); }
    if (!r.ok) throw new Error(say('pyhost.lua.fetch', { status: r.status }));
  }
  const total = (r.headers.get('content-encoding') ? 0 : Number(r.headers.get('content-length'))) || 0;
  let bytes;
  if (r.body && progress) {
    const rd = r.body.getReader(), chunks = []; let loaded = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); loaded += value.length; progress({ file: 'lua.wasm', loaded, total: Math.max(total, loaded) }); }
    bytes = new Uint8Array(loaded); let p = 0; for (const c of chunks) { bytes.set(c, p); p += c.length; }
  } else bytes = new Uint8Array(await r.arrayBuffer());
  return URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
}

/** The Lua engine, loaded once per worker. */
export async function loadLuaEngine(runtime, progress) {
  const key = runtime.luaJs + '|' + runtime.luaWasm;
  if (lib && loadedKey === key) return lib;
  if (!loading || loadedKey !== key) {
    loadedKey = key;
    loading = (async () => {
      const spec = NODE && !/^(https?|blob|data|file):/.test(runtime.luaJs) ? process.getBuiltinModule('url').pathToFileURL(runtime.luaJs).href : runtime.luaJs;
      let m;
      try { m = await import(spec); } catch { throw new Error(say(NODE ? 'pyhost.lua.fetch' : 'pyhost.lua.offline', { status: 0 })); }
      const W = m && m.LuaFactory ? m : m && m.default && m.default.LuaFactory ? m.default : globalThis.wasmoon;
      if (!W || !W.LuaFactory) throw new Error(say('pyhost.lua.load'));
      const factory = new W.LuaFactory(await wasmUri(runtime.luaWasm, progress));
      await factory.getLuaModule();
      lib = { W, factory };
      return lib;
    })().catch((e) => { loading = null; lib = null; throw e; });
  }
  return loading;
}

// The Lua side: built once per run inside the fresh state. Everything it needs from the host is captured in locals and the
// globals are removed, so the script cannot reach them. `await` is the engine's own way of waiting for a promise.
const PRELUDE = String.raw`
local call, out, tools, app, inputs = __cc_call, __cc_out, __cc_tools, __cc_app, __cc_inputs
__cc_call, __cc_out, __cc_tools, __cc_app, __cc_inputs = nil, nil, nil, nil, nil
local rawload, osreal, cgc = load, os, collectgarbage
local cc = { app = app, inputs = inputs }
cc.null = setmetatable({ __ccnull = true }, { __tostring = function() return 'null' end, __metatable = 'cc.null' })
local byname, names = {}, {}
local function unnull(v)   -- an array element that was null arrives as { __ccnull = true }: back to cc.null
  if type(v) ~= 'table' then return v end
  if v.__ccnull == true then return cc.null end
  for k, x in pairs(v) do v[k] = unnull(x) end
  return v
end
for i = 1, #tools do
  local t = tools[i]
  names[i] = t.lua
  byname[t.lua] = t; byname[t.name] = t
  cc[t.lua] = function(args)
    if args ~= nil and type(args) ~= 'table' then error('cc.' .. t.lua .. ' takes one table of named values, like cc.' .. t.lua .. '{ name = value }', 2) end
    local r = call(t.name, args or {}):await()
    if r.ok then
      if r.n then return unnull(r.v) end
      return r.v
    end
    error(r.e, 2)
  end
end
cc.tools = function() local o = {} for i = 1, #names do o[i] = names[i] end return o end
cc.help = function(name)
  local t = byname[tostring(name)]
  if not t then error('There is no tool "' .. tostring(name) .. '" in this app.', 2) end
  return t.doc
end
local function blocked(lib, real)
  return setmetatable({}, { __index = function(_, k)
    if real and real[k] ~= nil then return real[k] end
    error(lib .. '.' .. tostring(k) .. ' is not available here', 2)
  end, __metatable = lib })
end
io = blocked('io')
os = blocked('os', { clock = osreal.clock, time = osreal.time, date = osreal.date, difftime = osreal.difftime })
package, debug, dofile, loadfile, loadstring = nil, nil, nil, nil, nil
string.dump = nil
load = function(chunk, name, mode, ...)
  if type(chunk) == 'string' and chunk:sub(1, 1) == '\27' then return nil, 'binary chunks are not available here' end
  return rawload(chunk, name or '=(load)', 't', ...)
end
collectgarbage = function(opt, ...)
  if opt == nil or opt == 'count' or opt == 'collect' or opt == 'step' then return cgc(opt, ...) end
  error('collectgarbage("' .. tostring(opt) .. '") is not available here', 2)
end
require = function(name)
  if name == 'cadcraft' then return cc end
  error("module '" .. tostring(name) .. "' is not available here", 2)
end
print = function(...)
  local n, p = select('#', ...), {}
  for i = 1, n do p[i] = tostring((select(i, ...))) end
  out(table.concat(p, '\t') .. '\n')
end
_G.cc = cc
`;

/** A tool's result → what the engine can carry: null in an object drops the key, null in a list becomes { __ccnull = true } (the prelude turns it into cc.null). */
function carry(v, flag, depth = 0) {
  if (v === null || v === undefined) return undefined;
  if (depth > 60 || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => { const y = carry(x, flag, depth + 1); if (y === undefined) { flag.n = true; return { __ccnull: true }; } return y; });
  const o = {};
  for (const [k, x] of Object.entries(v)) { const y = carry(x, flag, depth + 1); if (y !== undefined) o[k] = y; }
  return o;
}
const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v);
/** What Lua handed over → JSON-clean data, using the tool's schema for what a table cannot say (an empty table; cc.null). */
function shape(schema, v, depth = 0) {
  if (depth > 40) throw new Error(say('pyhost.lua.deep'));
  if (v === undefined) return undefined;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'function') throw new Error(say('pyhost.lua.function'));
  if (Array.isArray(v)) {
    const want = schema && schema.type;
    if (!v.length && want === 'object') return {};
    const it = schema && schema.items;
    return v.map((x) => { const y = shape(it, x, depth + 1); return y === undefined ? null : y; });
  }
  if (isPlain(v)) {
    if (v.__ccnull === true) return null;
    const keys = Object.keys(v);
    const want = schema && schema.type;
    if (!keys.length) return want === 'array' ? [] : {};
    // a table whose keys are 1..n is a sequence even when the engine gave it as an object
    if (keys.every((k) => /^[1-9]\d*$/.test(k)) && keys.length === Math.max(...keys.map(Number))) return keys.sort((a, b) => a - b).map((k) => shape(schema && schema.items, v[k], depth + 1));
    const props = (schema && schema.properties) || {};
    const o = {};
    for (const k of keys) { const s = props[k] || (schema && isPlain(schema.additionalProperties) ? schema.additionalProperties : null); const y = shape(s, v[k], depth + 1); if (y !== undefined) o[k] = y; }
    return o;
  }
  return v;
}

/** Names the script may use for a tool's arguments besides the real ones: the Python-safe spelling (class → class_). */
function aliasArgs(meta, given) {
  if (!meta || !given || !isPlain(given)) return given;
  const real = new Set((meta.args || []).map((a) => a.name));
  for (const a of meta.args || []) if (a.py !== a.name && !real.has(a.py) && Object.prototype.hasOwnProperty.call(given, a.py) && !(a.name in given)) { given[a.name] = given[a.py]; delete given[a.py]; }
  return given;
}

const LUA_TYPE = { float: 'number', int: 'integer', str: 'string', bool: 'boolean', list: 'list', dict: 'table' };
/** The help text of a tool in Lua words: the description, the call form and the arguments. */
function luaDoc(t) {
  const first = String(t.doc || t.summary || '').split('\n')[0];
  const args = t.args || [];
  const lines = [first, '', say('pyhost.lua.tool.call', { call: 'cc.' + (t.lua || t.py) + '{ ' + args.filter((a) => a.required).map((a) => a.name + ' = …').join(', ') + ' }' }), say('pyhost.tool.group', { group: t.group })];
  if (args.length) {
    lines.push('', say('pyhost.lua.tool.args'));
    for (const a of args) lines.push('  ' + a.name + ' (' + (a.type.startsWith('one of ') ? say('pyhost.tool.type.oneof', { values: a.type.slice(7) }) : LUA_TYPE[a.type] || a.type) + (a.required ? ', ' + say('pyhost.lua.tool.required') : '') + ')' + (a.description ? ': ' + a.description : ''));   // i18n-ignore: Lua source and runtime markers, not words for a person
  }
  lines.push('', say('pyhost.lua.tool.returns'));
  return lines.join('\n');
}

class BudgetStop extends Error { constructor(n) { super(say('pyhost.lua.budget', { n })); this.budget = n; } }

export async function runLua(job, io) {
  const { W, factory } = await loadLuaEngine(io.runtime, io.progress);
  const file = job.file || 'script.lua', offset = job.offset | 0;
  const tools = job.tools || [];
  const engine = await factory.createEngine({ enableProxy: false, injectObjects: false, openStandardLibs: true });
  const G = engine.global, Lw = G.lua;
  let stopped = null, hookPtr = 0, instr = 0;
  const limit = (job.budget || 0) * LUA_INSTR_PER_LINE;
  const metaByName = new Map(tools.map((t) => [t.name, t]));
  let lastLine = null;
  try {
    G.set('__cc_out', (s) => { if (stopped) throw stopped; io.out('out', String(s)); });
    G.set('__cc_app', job.app || '');
    G.set('__cc_inputs', shape(null, job.inputs && typeof job.inputs === 'object' ? job.inputs : {}));   // the answers of a script button's form (-- input: lines)
    G.set('__cc_tools', tools.map((t) => ({ name: t.name, lua: t.lua || t.py, doc: luaDoc(t) })));
    G.set('__cc_call', async (name, given) => {
      if (stopped) throw stopped;
      try {
        let a = shape(null, given);
        if (!isPlain(a)) a = {};
        aliasArgs(metaByName.get(String(name)), a);
        const v = await io.call('tool', [String(name), a, 'lua'])   // 'lua': the host side settles empty tables by the tool's schema;
        if (stopped) throw stopped;
        const flag = { n: false };
        const c = carry(v, flag);
        return flag.n ? { ok: true, v: c, n: true } : c === undefined ? { ok: true } : { ok: true, v: c };
      } catch (e) { if (stopped) throw stopped; return { ok: false, e: e && e.message ? String(e.message) : String(e) }; }
    });
    const prelude = engine.doStringSync(PRELUDE + '\nreturn true');   // i18n-ignore: Lua source and runtime markers, not words for a person
    void prelude;
    const T = G.newThread(), onStack = G.getTop();
    hookPtr = Lw.module.addFunction((L) => {
      instr += 1000;
      try {
        if (stopped) throw stopped;
        if (limit && instr >= limit) { stopped = new BudgetStop(job.budget); throw stopped; }
      } catch (e) { T.pushValue(e && e.message ? e.message : String(e)); Lw.lua_error(L); }
    }, 'vii');
    Lw.lua_sethook(T.address, hookPtr, 8 /* LUA_MASKCOUNT */, 1000);
    let error = null;
    try { T.loadString(String(job.source ?? ''), '=' + file); await T.run(0); } catch (e) { error = e; }
    Lw.lua_sethook(T.address, null, 0, 0);
    try { G.remove(onStack); } catch { /* closed */ }
    if (stopped) return { ok: false, error: { message: stopped.message, line: null, kind: 'budget' } };
    if (error) {
      let msg = error && error.message ? String(error.message) : String(error);
      msg = msg.split('\nstack traceback')[0].trim();   // i18n-ignore: Lua source and runtime markers, not words for a person
      let line = null;
      const esc = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = msg.match(new RegExp('^' + esc + ':(\\d+):\\s?([\\s\\S]*)$'));
      if (m) { line = Number(m[1]) + offset; msg = m[2]; }
      lastLine = line;
      io.out('err', (line != null ? file + ':' + line + ': ' : '') + msg + '\n');
      return { ok: false, error: { message: msg, line, kind: 'error' } };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: { message: e && e.message ? String(e.message) : String(e), line: lastLine, kind: 'host' } };
  } finally {
    try { engine.global.close(); } catch { /* closed */ }
    if (hookPtr) try { Lw.module.removeFunction(hookPtr); } catch { /* gone */ }
  }
}

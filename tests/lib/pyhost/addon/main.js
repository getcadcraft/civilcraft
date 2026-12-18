/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Python scripting add-on (PY.1): a Python console in the app. The script works the app through `import cadcraft as cc`, one function
 * per tool the app offers to assistants (host.control), in a sealed worker on CPython's WebAssembly build (lib/pyhost, canonical;
 * tools/pyhost/sync.mjs copies it here). A script runs only when the person presses Run: nothing here runs one on open or on start.
 * Mounted the same way in every app: the app's own host (../../host.js) gives the tools and the undo step; a per-app `keep` adapter
 * (keep.js) says where the script may be kept in the document.
 * 0.13: saved scripts that are buttons in the toolbar, with a form for their inputs (PY.3); a plug-in folder of Python files whose
 * `# button:` / `# command:` lines add buttons and typed commands, run in the same sandbox (PY.6); the runtime kept for use with no
 * connection (PY.4). Still nothing runs by itself: a button, a typed command or Run starts a script, and only then.
 */
import { createPyHost, makeToolHost, jspiAvailable } from './lib/index.js';
import { getHost } from '../../host.js';
import { mountPanel } from './panel.js';
import { keepFor } from './keep.js';
import { PART_PY } from './partpy.js';   // PY.2: cadcraft.part, PartCraft only
import { makeStore, parseHeader } from './scripts.js';   // PY.3, PY.6: saved scripts, toolbar buttons, typed commands
import { setWords } from './lib/words.js';
import { makeOffline, keepList } from './offline.js';    // PY.4: Python with no connection

export function activate(api) {
  setWords(api.t);   // the host's messages (lib/words.js) are read in the person's language
  const slug = api.app.slug;
  const H = getHost({ app: slug });
  const control = H && H.control;
  if (!control || !control.person) throw new Error('The app has no tools for scripts (host.control.person).');   // i18n-ignore: developer message
  const toolHost = makeToolHost({
    app: api.app.name,
    list: () => control.person.list(),
    call: (name, args) => control.person.call(name, args),
    step: (label, fn) => control.step(label, fn),
    extras: slug === 'partcraft' ? [PART_PY] : [],   // PY.2
  });
  // The two runtime files live in assets/vendor/cpython-wasi (the packers follow that literal, so it stays in the text). The URL is made absolute
  // against THIS file (a copy in an edition sits in a subfolder, where "/assets/..." would point at the wrong place; a worker started from a Blob
  // cannot resolve a relative path either); only a copy run from a blob: URL falls back to the literal (same pattern as slicer-kiri's KIRI_BASE).
  const VENDOR_PATH = '/assets/vendor/cpython-wasi/current/';
  const abs = (f) => { try { return new URL('../../../../../' + VENDOR_PATH.slice('/assets/'.length) + f, import.meta.url).href; } catch { return new URL(VENDOR_PATH + f, location.href).href; } };
  // MW.578: the Lua 5.4 engine for scripts written in Lua, from our own origin only (assets/vendor/wasmoon/current, MIT); fetched on the first Lua run
  const LUA_PATH = '/assets/vendor/wasmoon/current/';
  const absLua = (f) => { try { return new URL('../../../../../' + LUA_PATH.slice('/assets/'.length) + f, import.meta.url).href; } catch { return new URL(LUA_PATH + f, location.href).href; } };
  const runtime = { wasm: abs('python.wasm'), stdlib: abs('python-stdlib.zip'), luaJs: absLua('index.js'), luaWasm: absLua('glue.wasm'),
    sizes: { wasm: 7629964, stdlib: 4851661, luaWasm: 271581 } };   // plain sizes of the vendored 3.14.7 files, for the progress bar (about 7 MB over the network: the wasm travels compressed)
  let sink = { output() {}, load() {} };
  const py = createPyHost({
    workerUrl: api.url('lib/worker.js'), runtime,
    handler: (name, args) => toolHost.handler(name, args),
    onOutput: (stream, text) => sink.output(stream, text),
    onLoad: (p) => sink.load(p),
  });
  api.onDeactivate(() => py.dispose());
  // MW.968: an app's own scripted objects run here too: a second sealed worker with no tools at all, so the script only computes and prints
  let out = '', queue = Promise.resolve();
  const lone = createPyHost({ workerUrl: api.url('lib/worker.js'), runtime, handler: () => { throw new Error('no tools'); }, onOutput: (stream, text) => { if (stream === 'out' && out.length < 4e6) out += text; }, onLoad: () => {} });   // i18n-ignore: developer message
  const scriptRun = ({ lang, source, file, offset, budget, timeMs }) => {
    const job = queue.then(async () => { out = ''; const res = await lone.run({ lang, source, file, offset, budget, timeMs, app: api.app.name, tools: [] }); return { ...res, out }; });
    queue = job.catch(() => {});
    return job;
  };
  globalThis.ccScriptRun = scriptRun;
  api.onDeactivate(() => { if (globalThis.ccScriptRun === scriptRun) delete globalThis.ccScriptRun; lone.dispose(); });
  // ---- PY.4: with this add-on on, "Save for offline" also keeps the two runtime files; "Keep Python on this device" keeps them in Cache Storage
  const offline = makeOffline({ urls: { wasm: runtime.wasm, stdlib: runtime.stdlib }, sizes: { wasm: runtime.sizes.wasm, stdlib: runtime.sizes.stdlib } });
  api.onDeactivate(keepList([runtime.wasm, runtime.stdlib, runtime.luaJs, runtime.luaWasm]));   // MW.578: the Lua engine's two files go with "Save for offline"; "Keep Python on this device" keeps Python only
  // ---- PY.3 / PY.6: saved scripts and plug-ins; the toolbar group and the typed commands follow the list
  const store = makeStore(api.storage);
  let panel = null, group = null, removers = [], gone = false;
  const surfaces = () => {
    if (gone) return;
    if (group) { try { group.remove(); } catch { /* gone */ } group = null; }
    for (const r of removers) { try { r(); } catch { /* gone */ } }
    removers = [];
    const entries = store.list().map((e) => ({ e, h: parseHeader(e.source, e.lang === 'lua' ? 'lua' : 'python') }));
    const buttons = entries.filter(({ h }) => h.button).slice(0, 24);
    if (buttons.length && api.ui && api.ui.toolbarGroup) {
      try {
        group = api.ui.toolbarGroup({ id: 'python', label: api.t('toolbar.group'), tools: buttons.map(({ e, h }) => ({ id: 's-' + e.id.replace(/[^a-z0-9-]/g, '-'), label: h.button, icon: h.icon, title: h.tip || api.t('scripts.button.tip', { name: e.name }), draw: false, run: () => { if (panel) panel.runEntry(e); } })) });
      } catch (err) { api.log('toolbar group refused', err); }   // i18n-ignore: developer log
    }
    if (api.commands && api.commands.add) {
      for (const { e, h } of entries) {
        if (!h.command) continue;
        try { removers.push(api.commands.add(h.command, [], async () => { if (panel) await panel.runEntry(e); }, { help: () => api.t('scripts.command.help', { name: e.name }), noRepeat: true })); }
        catch (err) { api.log(api.t('scripts.command.taken', { command: h.command, name: e.name })); }
      }
    }
  };
  panel = mountPanel(api, { py, toolHost, jspi: jspiAvailable(), keep: keepFor(slug, api), sizes: runtime.sizes, setSink: (s) => { sink = s; },
    scripts: { store, onChange: surfaces }, offline, runtimeMb: 7,
    // MW.583: the notebook has an interpreter of its own, kept alive between cells; it is made only when the Notebook tab is used
    makeHost: ({ handler, onOutput }) => createPyHost({ workerUrl: api.url('lib/worker.js'), runtime, handler, onOutput, onLoad: (p) => sink.load(p) }) });
  surfaces();
  api.onDeactivate(() => { gone = true; for (const r of removers) { try { r(); } catch { /* gone */ } } panel.dispose(); });
}

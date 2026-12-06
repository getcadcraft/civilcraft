/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Python panel (PY.1): editor, console, Run (F5), Run selection, Stop, Clear, a searchable list of the app's functions
 * (a click inserts a call), open and save as .py, and "Keep with this file" when the app has a place for it. Plain DOM, scoped CSS,
 * every string through api.t. DOM only here; the engine is lib/pyhost.
 * 0.13: saved scripts, plug-in folders (PY.3, PY.6: the "Scripts" box; scripts.js, form.js) and Python with no connection (PY.4: offline.js).
 */
import { parseHeader, setHeaderLine, idFor, readPluginFolder } from './scripts.js';
import { askInputs } from './form.js';
const CSS = `
.pyp { display: flex; flex-direction: column; gap: .4rem; font-size: .85rem; }
.pyp-bar { display: flex; flex-wrap: wrap; gap: .25rem; align-items: center; }
.pyp-bar .pyp-b { display: inline-flex; align-items: center; gap: .3rem; padding: .2rem .5rem; border: 1px solid var(--bs-border-color, #c9ced6); background: #fff; color: inherit; border-radius: .3rem; cursor: pointer; font: inherit; }
.pyp-bar .pyp-b:hover:not(:disabled) { background: #eef3fb; }
.pyp-bar .pyp-b:disabled { opacity: .45; cursor: default; }
.pyp-bar .pyp-run { background: #1f6f43; border-color: #1f6f43; color: #fff; }
.pyp-bar .pyp-run:hover:not(:disabled) { background: #19593a; }
.pyp-bar .pyp-stop { background: #fff; border-color: #b3261e; color: #b3261e; }
.pyp-ed { display: flex; border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .3rem; background: #fff; height: 15rem; overflow: hidden; }
.pyp-gut { margin: 0; padding: .4rem .3rem; text-align: right; color: #8a93a0; background: #f4f6f9; font: 12px/1.45 ui-monospace, Consolas, monospace; user-select: none; overflow: hidden; min-width: 2.2rem; white-space: pre; }
.pyp-ta { flex: 1; border: 0; outline: 0; resize: none; padding: .4rem; font: 12px/1.45 ui-monospace, Consolas, monospace; background: #fff; color: #111; white-space: pre; overflow: auto; tab-size: 4; }
.pyp-con { margin: 0; border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .3rem; background: #fff; color: #111; padding: .4rem; height: 10rem; overflow: auto; font: 12px/1.45 ui-monospace, Consolas, monospace; white-space: pre-wrap; word-break: break-word; }
.pyp-con .e { color: #b3261e; } .pyp-con .i { color: #5b6573; } .pyp-con .ok { color: #1f6f43; }
.pyp-con a { color: #0b5cad; cursor: pointer; text-decoration: underline; }
.pyp-keep { display: flex; gap: .4rem; align-items: center; }
.pyp-tools { border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .3rem; background: #fff; padding: .35rem; }
.pyp-search { width: 100%; padding: .25rem .4rem; border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .25rem; background: #fff; color: #111; font: inherit; }
.pyp-list { max-height: 14rem; overflow: auto; margin-top: .3rem; }
.pyp-fn { display: block; width: 100%; text-align: left; border: 0; background: transparent; padding: .2rem .25rem; border-radius: .2rem; cursor: pointer; color: inherit; font: inherit; }
.pyp-fn:hover { background: #eef3fb; }
.pyp-fn code { font-weight: 600; } .pyp-fn small { display: block; color: #5b6573; }
.pyp-tag { font-size: .7rem; padding: 0 .3rem; border: 1px solid #c9ced6; border-radius: .6rem; margin-left: .3rem; color: #5b6573; }
.pyp-box { border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .3rem; background: #fff; padding: .35rem; }
.pyp-sc { display: flex; gap: .25rem; align-items: center; padding: .15rem 0; border-bottom: 1px solid #eef0f3; }
.pyp-sc:last-child { border-bottom: 0; }
.pyp-sc > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pyp-sc .pyp-b { padding: .1rem .35rem; }
.pyp-sc small { color: #5b6573; }
.pyp-h { font-weight: 600; margin: .35rem 0 .15rem; }
.pyp-off { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; color: #5b6573; font-size: .8rem; }
.pyp-prog { height: .4rem; background: #e6e9ee; border-radius: .2rem; overflow: hidden; } .pyp-prog > div { height: 100%; background: #1f6f43; width: 0; }
`;

const SAMPLE_KEY = 'script';
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const icon = (n) => el('i', { class: 'bi bi-' + n, 'aria-hidden': 'true' });   // i18n-ignore: CSS class

/** The text of an argument placeholder for the Tools list: required ones, with a typed blank. */
export function callTemplate(meta) {
  const blank = (t) => (/^int|^float/.test(t) ? '0' : t === 'str' ? "''" : t === 'bool' ? 'False' : t === 'list' ? '[]' : t === 'dict' ? '{}' : t.startsWith('one of') ? t.slice(7).split(', ')[0] : 'None');   // i18n-ignore: parses the type code from bridge.js (machine text)
  const req = meta.args.filter((a) => a.required).map((a) => a.py + '=' + blank(a.type));
  return 'cc.' + meta.py + '(' + req.join(', ') + ')';
}

export function mountPanel(api, { py, toolHost, jspi, keep, setSink, sizes, scripts = null, offline = null, runtimeMb = 7 }) {
  const t = api.t;
  const root = el('div', { class: 'pyp' });
  const style = el('style', {}, CSS);
  let storedText = null;
  try { storedText = api.storage.get(SAMPLE_KEY); } catch { /* none */ }
  const ta = el('textarea', { class: 'pyp-ta', spellcheck: 'false', 'aria-label': t('panel.editor.label'), wrap: 'off' });
  ta.value = typeof storedText === 'string' && storedText ? storedText : t('sample');
  const gut = el('pre', { class: 'pyp-gut', 'aria-hidden': 'true' });
  const con = el('pre', { class: 'pyp-con', 'aria-label': t('panel.console.label'), role: 'log' });
  const status = el('div', { class: 'pyp-prog', hidden: true }, el('div'));
  const btn = (cls, ic, label, tip, fn) => el('button', { type: 'button', class: 'pyp-b ' + cls, title: tip, 'data-bs-toggle': 'tooltip', 'data-bs-title': tip, onclick: fn }, icon(ic), label);
  const bRun = btn('pyp-run', 'play-fill', t('panel.run'), t('panel.run.tip'), () => run(false));
  const bSel = btn('', 'play', t('panel.runsel'), t('panel.runsel.tip'), () => run(true));
  const bStop = btn('pyp-stop', 'stop-fill', t('panel.stop'), t('panel.stop.tip'), () => py.stop());
  const bClear = btn('', 'eraser', t('panel.clear'), t('panel.clear.tip'), () => { con.textContent = ''; });
  const bTools = btn('', 'search', t('panel.tools'), t('panel.tools.tip'), () => { toolsBox.hidden = !toolsBox.hidden; if (!toolsBox.hidden) { fillTools(); search.focus(); } });
  const bScripts = scripts ? btn('', 'collection', t('panel.scripts'), t('panel.scripts.tip'), () => { scBox.hidden = !scBox.hidden; if (!scBox.hidden) fillScripts(); }) : null;
  const fileIn = el('input', { type: 'file', accept: '.py,text/x-python,text/plain', hidden: true, onchange: () => openFile(fileIn.files[0]) });
  const bOpen = btn('', 'folder2-open', t('panel.open'), t('panel.open.tip'), () => fileIn.click());
  const bSave = btn('', 'download', t('panel.save'), t('panel.save.tip'), () => saveFile());
  bStop.disabled = true;

  const keepBox = keep ? el('input', { type: 'checkbox', id: 'pyp-keep-' + api.addon.id, class: 'form-check-input', onchange: () => { if (keepBox.checked) pushKeep(); else keep.set(null); } }) : null;
  const scBox = el('div', { class: 'pyp-box', hidden: true });
  const offRow = el('div', { class: 'pyp-off' });
  const pkgRow = el('div', { class: 'pyp-off' });
  const toolsBox = el('div', { class: 'pyp-tools', hidden: true });
  const search = el('input', { type: 'search', class: 'pyp-search', placeholder: t('panel.search'), 'aria-label': t('panel.search'), oninput: () => fillTools() });
  const list = el('div', { class: 'pyp-list' });
  toolsBox.append(search, list);

  root.append(style,
    el('div', { class: 'pyp-bar' }, bRun, bSel, bStop, bClear, bTools, bScripts, bOpen, bSave, fileIn),
    el('div', { class: 'pyp-ed' }, gut, ta),
    keep ? el('label', { class: 'pyp-keep', for: 'pyp-keep-' + api.addon.id }, keepBox, t('panel.keep')) : null,
    status, con, toolsBox, scBox, offRow, pkgRow);

  // ---- editor: line numbers, tab, shortcuts
  const gutter = () => { const n = ta.value.split('\n').length; gut.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); gut.scrollTop = ta.scrollTop; };
  ta.addEventListener('input', () => { gutter(); try { api.storage.set(SAMPLE_KEY, ta.value); } catch { /* none */ } if (keepBox && keepBox.checked) pushKeep(); });
  ta.addEventListener('scroll', () => { gut.scrollTop = ta.scrollTop; });
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
      if (e.shiftKey) {
        const ls = v.lastIndexOf('\n', a - 1) + 1, seg = v.slice(ls, b), out = seg.replace(/^( {1,4}|\t)/gm, '');
        ta.setRangeText(out, ls, b, 'select'); ta.selectionStart = Math.max(ls, a - (seg.length - out.length > 0 ? Math.min(4, seg.length - out.length) : 0)); 
      } else if (a !== b && v.slice(a, b).includes('\n')) {
        const ls = v.lastIndexOf('\n', a - 1) + 1, seg = v.slice(ls, b);
        ta.setRangeText(seg.replace(/^/gm, '    '), ls, b, 'select');
      } else ta.setRangeText('    ', a, b, 'end');
      ta.dispatchEvent(new Event('input'));
    } else if (e.key === 'F5') { e.preventDefault(); run(false); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(true); }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const a = ta.selectionStart, v = ta.value, ls = v.lastIndexOf('\n', a - 1) + 1, line = v.slice(ls, a);
      const ind = line.match(/^ */)[0] + (/:\s*$/.test(line) ? '    ' : '');
      e.preventDefault(); ta.setRangeText('\n' + ind, a, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input'));
    }
  });
  gutter();
  const onF5 = (e) => { if (e.key === 'F5' && root.contains(document.activeElement)) { e.preventDefault(); } };
  document.addEventListener('keydown', onF5);

  // ---- console
  const say = (text, cls = '') => { if (!text) return; const sp = el('span', { class: cls }, text); const stick = con.scrollTop + con.clientHeight >= con.scrollHeight - 8; con.append(sp); if (stick) con.scrollTop = con.scrollHeight; };
  const sayLine = (text, cls) => say(text + '\n', cls);
  const gotoLine = (n) => {
    const lines = ta.value.split('\n'); let p = 0;
    for (let i = 0; i < n - 1 && i < lines.length; i++) p += lines[i].length + 1;
    ta.focus(); ta.setSelectionRange(p, p + (lines[n - 1] || '').length);
    ta.scrollTop = Math.max(0, (n - 3) * 17.4);
  };
  let lastOut = '';
  setSink({
    output(stream, text) { say(text, stream === 'err' ? 'e' : ''); lastOut = text; },
    load(p) {
      if (!p || !p.total) return;
      loadInfo[p.file] = { loaded: p.loaded, total: p.total };
      const all = Object.values(loadInfo), tot = all.reduce((x, y) => x + y.total, 0), got = all.reduce((x, y) => x + y.loaded, 0);
      status.hidden = got >= tot;
      status.firstChild.style.width = Math.min(100, got * 100 / tot) + '%';
      if (got < tot && !loadLine) { loadLine = el('span', { class: 'i' }); con.append(loadLine); }
      if (loadLine) { loadLine.textContent = got >= tot ? t('run.loaded', { mb: '7' }) + '\n' : t('run.loading', { mb: '7', pct: Math.round(got * 100 / tot) }) + '\n'; if (got >= tot) loadLine = null; }
    },
  });
  const loadInfo = sizes ? { 'python.wasm': { loaded: 0, total: sizes.wasm }, 'python-stdlib.zip': { loaded: 0, total: sizes.stdlib } } : {};
  let loadLine = null;

  // ---- run
  let busy = false;
  const setBusy = (b) => { busy = b; bRun.disabled = b; bSel.disabled = b; bStop.disabled = !b; };
  async function run(selection) {
    if (busy) { sayLine(t('run.busy'), 'i'); return; }
    let source = ta.value, offset = 0;
    if (selection && ta.selectionEnd > ta.selectionStart) {
      source = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      offset = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    }
    if (!source.trim()) { sayLine(t('run.empty'), 'i'); return; }
    if (!jspi) { sayLine(t('run.nojspi'), 'e'); return; }
    await runWithForm(source, { offset, name: '' , file: 'script.py' });
  }
  const lastInputs = new Map();
  /** The script's header may ask for inputs: show the form, then run. name = the key the last answers are remembered under. → the result, or null when cancelled or refused. */
  async function runWithForm(source, { offset = 0, name = '', file = 'script.py' } = {}) {
    const h = parseHeader(source);
    for (const m of h.errors) sayLine(m, 'e');
    if (h.errors.some((m) => /input/i.test(m))) { sayLine(t('scripts.header.bad'), 'e'); return null; }   // a script that expects answers never runs without them
    let inputs = null;
    if (h.inputs.length) {
      if (busy) { sayLine(t('run.busy'), 'i'); return null; }
      inputs = await askInputs({ t, title: h.button || name || t('panel.title'), inputs: h.inputs, last: lastInputs.get(name) || {} });
      if (!inputs) return null;
      lastInputs.set(name, inputs);
    }
    return execute(source, { offset, inputs, file });
  }
  /** Run a saved entry (a toolbar button, a typed command, the Scripts box). */
  const runEntry = (entry) => runWithForm(entry.source, { name: entry.id, file: entry.name.replace(/[^A-Za-z0-9_. -]+/g, '_') + '.py' });
  /** Run a source text now (the Run button, a script button on the toolbar, a typed command). inputs = the form's answers (cadcraft.inputs). → the result. */
  async function execute(source, { offset = 0, inputs = null, file = 'script.py' } = {}) {
    if (busy) { sayLine(t('run.busy'), 'i'); return { ok: false, error: { message: t('run.busy'), kind: 'busy' } }; }
    if (!jspi) { sayLine(t('run.nojspi'), 'e'); return { ok: false, error: { message: t('run.nojspi'), kind: 'host' } }; }
    setBusy(true);
    sayLine(t('run.start', { file }), 'i');
    const t0 = Date.now();
    let result;
    try {
      result = await toolHost.run(t('run.undo'), () => py.run({ source, file, offset, ...(inputs ? { inputs } : {}), ...toolHost.job() }));
    } catch (e) { result = { ok: false, error: { message: e && e.message ? e.message : String(e), line: null, kind: 'host' } }; }
    setBusy(false);
    if (lastOut && !lastOut.endsWith('\n')) say('\n');
    lastOut = '';
    if (result.ok) sayLine(t('run.done', { seconds: ((Date.now() - t0) / 1000).toFixed(1) }), 'ok');
    else if (result.error && result.error.kind === 'stopped') sayLine(t('run.stopped'), 'i');
    else {
      const e = result.error || {};
      const where = e.line ? t('run.where', { line: e.line }) : '';
      const sp = el('span', { class: 'e' }, t('run.error', { where, message: e.message || '' }), '\n');
      con.append(sp);
      if (e.line && file === 'script.py') { const a = el('a', { onclick: () => gotoLine(e.line) }, '#' + e.line); con.append(a, '\n'); }
      con.scrollTop = con.scrollHeight;
    }
    refreshOffline();
    return result;
  }

  // ---- tools list
  function fillTools() {
    list.textContent = '';
    const q = search.value.trim().toLowerCase();
    const metas = toolHost.job().tools.filter((m) => !q || (m.py + ' ' + m.summary + ' ' + m.args.map((a) => a.py).join(' ')).toLowerCase().includes(q));
    if (!metas.length) { list.append(el('div', { class: 'pyp-fn' }, t('panel.tools.none'))); return; }
    for (const m of metas.slice(0, 300)) {
      list.append(el('button', { type: 'button', class: 'pyp-fn', title: t('panel.tools.insert'), onclick: () => insert(callTemplate(m)) },
        el('code', {}, 'cc.' + m.py), el('span', { class: 'pyp-tag' }, t('panel.group.' + m.group)),
        el('small', {}, m.summary), el('small', {}, m.args.length ? m.args.map((a) => a.py + (a.required ? '*' : '')).join(', ') : t('panel.none'))));
    }
  }
  function insert(text) {
    ta.focus();
    const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value;
    const ls = v.lastIndexOf('\n', a - 1) + 1, atBlank = !v.slice(ls, a).trim();
    ta.setRangeText((atBlank ? '' : '\n') + text + '\n', a, b, 'end');
    if (!/^\s*import\s+cadcraft/m.test(ta.value)) { ta.value = 'import cadcraft as cc\n' + ta.value; }   // i18n-ignore: Python code
    ta.dispatchEvent(new Event('input'));
  }

  // ---- saved scripts and plug-in folders (PY.3, PY.6)
  const changed = () => { try { scripts.onChange && scripts.onChange(); } catch { /* the toolbar is the app's */ } if (!scBox.hidden) fillScripts(); };
  const folderIn = scripts ? el('input', { type: 'file', webkitdirectory: true, directory: true, multiple: true, hidden: true, onchange: () => openFolder([...folderIn.files]) }) : null;
  function fillScripts() {
    if (!scripts) return;
    scBox.textContent = '';
    const list = scripts.store.list();
    const bSaveNow = el('button', { type: 'button', class: 'pyp-b', title: t('scripts.save.tip'), onclick: () => saveScript() }, icon('plus-lg'), t('scripts.save'));
    const bFolder = el('button', { type: 'button', class: 'pyp-b', title: t('scripts.folder.tip'), onclick: () => folderIn.click() }, icon('folder-plus'), t('scripts.folder'));
    scBox.append(el('div', { class: 'pyp-bar' }, bSaveNow, bFolder, folderIn), el('small', {}, t('scripts.hint')));
    if (!list.length) { scBox.append(el('div', { class: 'pyp-sc' }, el('span', {}, t('scripts.none')))); return; }
    const mine = list.filter((e) => !e.plugin), groups = [...new Set(list.filter((e) => e.plugin).map((e) => e.plugin))];
    const row = (e) => {
      const h = parseHeader(e.source);
      return el('div', { class: 'pyp-sc' },
        el('span', { title: e.name }, el('i', { class: 'bi ' + h.icon, 'aria-hidden': 'true' }), ' ', e.name, h.button ? el('small', {}, ' · ' + t('scripts.tag.button')) : null, h.command ? el('small', {}, ' · ' + h.command) : null),
        el('button', { type: 'button', class: 'pyp-b', title: t('scripts.run.tip'), onclick: () => runEntry(e) }, icon('play-fill'), t('panel.run')),
        el('button', { type: 'button', class: 'pyp-b', title: t('scripts.edit.tip'), onclick: () => { ta.value = e.source; currentId = e.id; ta.dispatchEvent(new Event('input')); ta.focus(); } }, icon('pencil'), t('scripts.edit')),
        el('button', { type: 'button', class: 'pyp-b', title: t('scripts.delete.tip'), 'aria-label': t('scripts.delete.tip'), onclick: () => { scripts.store.remove(e.id); if (currentId === e.id) currentId = null; changed(); } }, icon('trash')));
    };
    if (mine.length) { scBox.append(el('div', { class: 'pyp-h' }, t('scripts.mine'))); mine.forEach((e) => scBox.append(row(e))); }
    for (const g of groups) {
      scBox.append(el('div', { class: 'pyp-h' }, t('scripts.folder.title', { folder: g }), ' ',
        el('button', { type: 'button', class: 'pyp-b', onclick: () => { scripts.store.removePlugin(g); changed(); } }, icon('trash'), t('scripts.folder.remove'))));
      list.filter((e) => e.plugin === g).forEach((e) => scBox.append(row(e)));
    }
  }
  let currentId = null;
  /** Save what is in the editor: a name, and whether it is a button in the toolbar. The header lines are written for the person. */
  async function saveScript() {
    const cur = currentId ? scripts.store.get(currentId) : null;
    const h = parseHeader(ta.value);
    const a = await askInputs({ t, title: t('scripts.save.title'), okLabel: t('scripts.save.ok'), inputs: [
      { id: 'name', type: 'text', label: t('scripts.save.name'), def: (cur && cur.name) || h.button || t('scripts.default-name'), min: null, max: null, choices: null },
      { id: 'button', type: 'bool', label: t('scripts.save.button'), def: !!h.button, min: null, max: null, choices: null },
    ] });
    if (!a) return;
    const name = String(a.name).trim().slice(0, 40) || t('scripts.default-name');
    let src = ta.value;
    src = setHeaderLine(src, 'button', a.button ? name : null);
    const id = cur && cur.name === name ? cur.id : idFor(name, scripts.store.list().map((e) => e.id));
    const r = scripts.store.put({ id, name, source: src, plugin: cur && cur.plugin && id === cur.id ? cur.plugin : undefined });
    if (!r.ok) { sayLine(r.error, 'e'); return; }
    currentId = id; ta.value = src; ta.dispatchEvent(new Event('input'));
    sayLine(t(a.button ? 'scripts.saved.button' : 'scripts.saved', { name }), 'ok');
    changed();
  }
  /** A picked folder: its .py files with a "# button:" or "# command:" line become scripts of this add-on. Nothing in them runs now. */
  async function openFolder(files) {
    folderIn.value = '';
    if (!files.length) return;
    const folder = (files[0].webkitRelativePath || '').split('/')[0] || 'folder';
    const read = [];
    for (const f of files) {
      const rel = (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name;
      if (f.size > 1024 * 1024) { read.push({ name: rel, text: '\u0000' }); continue; }
      try { read.push({ name: rel, text: /\.py$/i.test(rel) ? await f.text() : '' }); } catch { read.push({ name: rel, text: '\u0000' }); }
    }
    scripts.store.removePlugin(folder);
    const { plugins, skipped } = readPluginFolder(folder, read, scripts.store.list().map((e) => e.id));
    let added = 0;
    for (const p of plugins) { const r = scripts.store.put(p); if (r.ok) added++; else sayLine(p.name + ': ' + r.error, 'e'); }
    sayLine(t('scripts.folder.done', { n: added, folder }), added ? 'ok' : 'i');
    for (const s of skipped.filter((x) => /\.py$/i.test(x.name))) sayLine('  ' + s.name + ': ' + s.why, 'i');
    changed();
  }

  // ---- Python with no connection (PY.4)
  let offBusy = false;
  async function refreshOffline() {
    if (!offline) return;
    offRow.textContent = '';
    const st = await offline.status();
    if (st === 'kept') offRow.append(icon('check-circle'), t('offline.kept'), el('button', { type: 'button', class: 'pyp-b', onclick: async () => { await offline.forget(); refreshOffline(); } }, t('offline.forget')));
    else offRow.append(t('offline.not', { mb: runtimeMb }), el('button', { type: 'button', class: 'pyp-b', disabled: offBusy, title: t('offline.keep.tip'), onclick: keepNow }, icon('cloud-arrow-down'), t('offline.keep')));
  }
  async function keepNow() {
    offBusy = true; refreshOffline();
    const r = await offline.keep((p) => { offRow.textContent = t('offline.progress', { pct: Math.min(100, Math.round(p.loaded * 100 / p.total)) }); });
    offBusy = false;
    if (!r.ok) sayLine(t('offline.failed', { message: r.error }), 'e');
    else sayLine(t('offline.done'), 'ok');
    refreshOffline();
  }
  refreshOffline();

  // ---- the same module for programs outside the app (PY.5): the package file is one of this add-on's own files
  pkgRow.append(t('outside.text'),
    el('button', { type: 'button', class: 'pyp-b', title: t('outside.download.tip'), onclick: () => downloadPackage() }, icon('download'), t('outside.download')),
    el('button', { type: 'button', class: 'pyp-b', title: t('outside.copy.tip'), onclick: () => copyStart() }, icon('clipboard'), t('outside.copy')));
  async function downloadPackage() {
    try {
      const r = await fetch(api.url('package/cadcraft.py.txt'));
      if (!r.ok) throw new Error(String(r.status));
      const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'text/x-python' }));
      const a = el('a', { href: url, download: 'cadcraft.py' });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch { sayLine(t('outside.failed'), 'e'); }
  }
  async function copyStart() {
    try { await navigator.clipboard.writeText(t('outside.start')); sayLine(t('outside.copied'), 'ok'); } catch { sayLine(t('outside.start'), 'i'); }
  }

  // ---- files
  async function openFile(f) {
    fileIn.value = '';
    if (!f) return;
    try { const text = await f.text(); if (text.includes('\u0000')) throw new Error('binary'); ta.value = text; ta.dispatchEvent(new Event('input')); } catch { sayLine(t('file.bad'), 'e'); }
  }
  function saveFile() {
    const url = URL.createObjectURL(new Blob([ta.value], { type: 'text/x-python' }));
    const a = el('a', { href: url, download: 'script.py' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function pushKeep() { try { keep.set(ta.value); } catch { /* the app refuses */ } }
  if (keep) { const k = keep.get(); if (typeof k === 'string' && k) { ta.value = k; gutter(); keepBox.checked = true; } }

  const sec = api.ui.panelSection({ id: 'python', title: t('panel.title'), side: 'right', render: (body) => { body.append(root); } });
  let tips = [];
  try { const BS = window.bootstrap; if (BS && BS.Tooltip) tips = [...root.querySelectorAll('[data-bs-toggle="tooltip"]')].map((n) => new BS.Tooltip(n)); } catch { /* the app has no Bootstrap: the title attribute shows */ }
  return { dispose() { document.removeEventListener('keydown', onF5); for (const x of tips) { try { x.dispose(); } catch { /* gone */ } } root.remove(); }, run, runEntry, runSource: runWithForm, refreshOffline, get text() { return ta.value; }, set text(v) { ta.value = v; ta.dispatchEvent(new Event('input')); }, section: sec };
}

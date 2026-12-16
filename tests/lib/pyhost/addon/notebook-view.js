/* SPDX-License-Identifier: Apache-2.0 */
/**
 * notebook-view.js — the Notebook tab of the Python panel (MW.583): text cells and code cells, run one, run all or run from here, what
 * each gave under it, out-of-date marks, our own .ccnb.json file, and the copy this browser keeps between visits. Plain DOM, scoped CSS,
 * every string through api.t. The model is lib/notebook.js, the live interpreter lib/notebook-session.js. Text that came from a file or
 * a script only ever goes into text nodes.
 */
import { createNotebook, toFile, fromFile, markdown, LIMITS } from './lib/notebook.js';
import { createNotebookSession } from './lib/notebook-session.js';

const STORE_KEY = 'notebook';
export const STORE_MAX = 1500000;   // characters kept in the browser: its store is shared with the app itself

const CSS = `
.pynb { display: flex; flex-direction: column; gap: .4rem; }
.pynb-bar { display: flex; flex-wrap: wrap; gap: .25rem; align-items: center; }
.pynb-status { color: #5b6573; font-size: .8rem; }
.pynb-status.e { color: #b3261e; }
.pynb-cells { display: flex; flex-direction: column; gap: .4rem; }
.pynb-cell { border-left: 3px solid var(--bs-border-color, #c9ced6); padding-left: .35rem; }
.pynb-cell:focus-within { border-left-color: var(--layer, #0b5cad); }
.pynb-head { display: flex; align-items: center; gap: .15rem; min-width: 0; }
.pynb-n { font: 12px/1.45 ui-monospace, Consolas, monospace; color: #5b6573; min-width: 2rem; }
.pynb-head select { width: auto; min-width: 0; flex: 0 1 auto; }
.pynb-head .btn-icon-cc { width: 1.5rem; height: 1.5rem; padding: 0; flex: none; }
.pynb-mark { display: inline-block; margin: .1rem 0; font-size: .7rem; padding: 0 .35rem; border: 1px solid #b7791f; color: #8a5a10; border-radius: .6rem; white-space: nowrap; }
.pynb-gap { flex: 1; }
.pynb-fold i { display: inline-block; }
.pynb-fold[aria-expanded="false"] i { transform: rotate(var(--af-caret-closed, -90deg)); }
.pynb-src { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--bs-border-color, #c9ced6); border-radius: .3rem; background: #fff; color: #111; padding: .35rem; font: 12px/1.45 ui-monospace, Consolas, monospace; white-space: pre; overflow: auto; tab-size: 4; resize: vertical; }
.pynb-md { cursor: text; padding: .1rem .2rem; word-break: break-word; min-height: 1.3rem; }
.pynb-md h1, .pynb-md h2, .pynb-md h3, .pynb-md h4, .pynb-md h5, .pynb-md h6 { margin: .2rem 0; font-weight: 700; line-height: 1.3; }
.pynb-md h1 { font-size: 1.15rem; } .pynb-md h2 { font-size: 1.05rem; } .pynb-md h3, .pynb-md h4, .pynb-md h5, .pynb-md h6 { font-size: .95rem; }
.pynb-md p, .pynb-md ul, .pynb-md ol, .pynb-md pre { margin: .2rem 0; } .pynb-md p { white-space: pre-line; }
.pynb-md ul, .pynb-md ol { padding-left: 1.3rem; }
.pynb-md pre { background: #f4f6f9; color: #111; padding: .3rem; border-radius: .2rem; white-space: pre-wrap; }
.pynb-hint { color: #8a93a0; font-style: italic; }
.pynb-out { margin-top: .2rem; max-height: 16rem; overflow: auto; }
.pynb-out pre { margin: 0; background: #fff; color: #111; padding: .25rem .35rem; font: 12px/1.45 ui-monospace, Consolas, monospace; white-space: pre-wrap; word-break: break-word; }
.pynb-out .e { color: #b3261e; } .pynb-out a { color: #b3261e; cursor: pointer; text-decoration: underline; }
.pynb-out table { border-collapse: collapse; background: #fff; color: #111; font: 12px/1.45 ui-monospace, Consolas, monospace; }
.pynb-out th, .pynb-out td { border: 1px solid #d5d9e0; padding: .05rem .35rem; text-align: left; vertical-align: top; }
.pynb-note { color: #5b6573; font-size: .75rem; }
.pynb-cell.outdated .pynb-out { opacity: .65; }
`;

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const icon = (n) => el('i', { class: 'bi bi-' + n, 'aria-hidden': 'true' });   // i18n-ignore: CSS class

/** The Markdown tree → DOM. Every string is a text node; only the tags named here are made. */
function mdNodes(blocks) {
  const inl = (list) => list.map((x) => {
    if (x.t === 'text') return document.createTextNode(x.v);
    if (x.t === 'code') return el('code', {}, x.v);
    if (x.t === 'a') return el('a', { href: x.href, target: '_blank', rel: 'noopener noreferrer' }, inl(x.inl));
    return el(x.t === 'b' ? 'strong' : 'em', {}, inl(x.inl));
  });
  return blocks.map((b) => {
    if (b.t === 'h') return el('h' + b.level, {}, inl(b.inl));
    if (b.t === 'pre') return el('pre', {}, b.v);
    if (b.t === 'ul' || b.t === 'ol') return el(b.t, b.t === 'ol' && b.start !== 1 ? { start: String(b.start) } : {}, b.items.map((i) => el('li', {}, inl(i))));
    return el('p', {}, inl(b.inl));
  });
}

/** What the browser keeps: the whole notebook, or, when it is too big, with the largest outputs left out (and said so). */
export function storeForm(data, max = STORE_MAX) {
  const copy = JSON.parse(JSON.stringify(data));
  let size = JSON.stringify(copy).length, dropped = 0;
  const big = copy.cells.filter((c) => c.output).map((c) => ({ c, n: JSON.stringify(c.output).length })).sort((a, b) => b.n - a.n);
  for (const { c, n } of big) {
    if (size <= max) break;
    c.output = { cut: true }; size -= n; dropped++;
  }
  return { data: copy, dropped, fits: size <= max };
}

/**
 * mountNotebook({ api, toolHost, jspi, makeHost, isBusy, setBusy }) → { node, stop(), dispose(), running }
 * makeHost({ handler, onOutput }) = a createPyHost of the notebook's own (main.js).
 */
export function mountNotebook({ api, toolHost, jspi, makeHost, isBusy, setBusy }) {
  const t = api.t;
  const session = createNotebookSession({ makeHost, toolHost });
  let nb = createNotebook(), keepStored = true, previous = null, running = false, stopAsked = false, activeId = null, saveTimer = null, gone = false;
  const views = new Map();   // cell id → its nodes

  const root = el('div', { class: 'pynb' });
  const status = el('div', { class: 'pynb-status', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.classList.toggle('e', bad); };
  const btn = (ic, label, tip, fn, cls = '') => el('button', { type: 'button', class: 'pynb-b btn-line btn-xs-cc ' + cls, title: tip, 'data-bs-toggle': 'tooltip', 'data-bs-title': tip, onclick: fn }, icon(ic), label);
  const bCode = btn('plus-lg', t('nb.add.code'), t('nb.add.code.tip'), () => addCell('code'));
  const bText = btn('plus-lg', t('nb.add.text'), t('nb.add.text.tip'), () => addCell('text'));
  const bAll = btn('play-fill', t('nb.runall'), t('nb.runall.tip'), () => run(nb.codeIds()), 'btn-plot');
  const bStop = btn('stop-fill', t('panel.stop'), t('nb.stop.tip'), () => stop(), 'btn-danger');
  const bClear = btn('eraser', t('nb.clear'), t('nb.clear.tip'), () => { nb.clearOutputs(); session.stop(); render(); save(); });
  const bNew = btn('file-earmark', t('nb.new'), t('nb.new.tip'), () => replace(createNotebook(), t('nb.new.done')));
  const fileIn = el('input', { type: 'file', accept: '.json,application/json', class: 'pynb-file', hidden: true, onchange: () => openFile(fileIn.files[0]) });
  const bOpen = btn('folder2-open', t('nb.open'), t('nb.open.tip'), () => fileIn.click());
  const bSave = btn('download', t('nb.save'), t('nb.save.tip'), () => saveFile());
  const bRestore = btn('arrow-counterclockwise', t('nb.restore'), t('nb.restore.tip'), () => { const c = nb.restore(); if (c) { render(); save(); } });
  const bBack = btn('arrow-counterclockwise', t('nb.back'), t('nb.back.tip'), () => { if (!previous) return; const p = previous; previous = null; session.stop(); nb = p.nb; keepStored = p.keepStored; say(''); render(); save(); });
  const list = el('div', { class: 'pynb-cells' });
  root.append(el('style', {}, CSS),
    el('div', { class: 'pynb-bar' }, bCode, bText, bAll, bStop),
    el('div', { class: 'pynb-bar' }, bNew, bOpen, bSave, bClear, bRestore, bBack, fileIn),
    status, list);
  // a pressed button keeps the focus: its tooltip would otherwise stay over the cells
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-bs-toggle="tooltip"]'); const x = b && window.bootstrap && window.bootstrap.Tooltip && window.bootstrap.Tooltip.getInstance(b); if (x) x.hide(); });

  // ---------------------------------------------------------------- tooltips of buttons that come and go
  const tips = (node) => { try { const BS = window.bootstrap; if (BS && BS.Tooltip) node.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((n) => BS.Tooltip.getOrCreateInstance(n, { trigger: 'hover focus' })); } catch { /* the title attribute shows */ } };
  const untips = (node) => { try { const BS = window.bootstrap; if (BS && BS.Tooltip) node.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((n) => { const x = BS.Tooltip.getInstance(n); if (x) x.dispose(); }); } catch { /* gone */ } };

  // ---------------------------------------------------------------- kept in this browser
  function flush() {
    clearTimeout(saveTimer); saveTimer = null;
    if (!keepStored) return;
    const s = storeForm(nb.data());
    const ok = s.fits && api.storage.set(STORE_KEY, s.data) !== false;
    if (!ok) say(t('nb.store.full'), true);
    else if (s.dropped) say(t('nb.store.cut'), true);
  }
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); };
  const onHide = () => { if (saveTimer) flush(); };
  window.addEventListener('pagehide', onHide);

  // ---------------------------------------------------------------- cells
  function addCell(kind, after = null) {
    if (running) return;
    let cell;
    try { cell = nb.add(kind, after ? nb.index(after) + 1 : nb.cells.length); } catch { say(t('nb.full', { n: LIMITS.cells }), true); return; }
    say('');
    render(); save();
    const v = views.get(cell.id);
    if (kind === 'text') editText(cell.id); else v.ta.focus();
    v.box.scrollIntoView({ block: 'nearest' });
  }
  const size = (ta) => { ta.rows = Math.max(2, Math.min(18, ta.value.split('\n').length)); };
  function editText(id) {
    const v = views.get(id);
    if (!v || nb.get(id).kind !== 'text') return;
    if (nb.get(id).folded) { nb.setFolded(id, false); update(id); }
    v.editing = true; v.md.hidden = true; v.ta.hidden = false; size(v.ta); v.ta.focus();
  }
  function showText(id) {
    const v = views.get(id), c = nb.get(id);
    if (!v || !c || c.kind !== 'text') return;
    v.editing = false;
    v.md.textContent = '';
    if (c.source.trim()) v.md.append(...mdNodes(markdown(c.source))); else v.md.append(el('span', { class: 'pynb-hint' }, t('nb.text.empty')));
    v.ta.hidden = true; v.md.hidden = !!c.folded;
  }
  function onKey(e, id) {
    const ta = e.target, c = nb.get(id);
    if (!c) return;
    if (e.key === 'Enter' && (e.shiftKey || e.ctrlKey || e.metaKey)) {
      e.preventDefault(); e.stopPropagation();
      if (c.kind === 'text') showText(id); else run([id]);
      if (e.shiftKey) { const next = nb.cells[nb.index(id) + 1]; if (next) { const v = views.get(next.id); if (next.kind === 'text') editText(next.id); else v.ta.focus(); } }
    } else if (e.key === 'Escape' && c.kind === 'text') { e.preventDefault(); e.stopPropagation(); showText(id); }
    else if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
    else if (e.key === 'Enter' && !e.altKey) {
      const a = ta.selectionStart, v = ta.value, line = v.slice(v.lastIndexOf('\n', a - 1) + 1, a);
      const ind = line.match(/^ */)[0] + (c.kind === 'code' && /:\s*$/.test(line) ? '    ' : '');
      e.preventDefault(); ta.setRangeText('\n' + ind, a, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input'));
    }
  }
  function make(cell) {
    const id = cell.id;
    const iconBtn = (ic, tip, fn, cls = '') => el('button', { type: 'button', class: 'btn-icon-cc ' + cls, title: tip, 'aria-label': tip, 'data-bs-toggle': 'tooltip', 'data-bs-title': tip, onclick: fn }, icon(ic));
    const n = el('span', { class: 'pynb-n' });
    const kind = el('select', { class: 'field-cc pynb-kind', 'aria-label': t('nb.kind'), onchange: () => { if (nb.setKind(id, kind.value)) { untips(views.get(id).box); views.get(id).box.remove(); views.delete(id); render(); save(); } } },
      el('option', { value: 'code' }, t('nb.kind.code')), el('option', { value: 'text' }, t('nb.kind.text')));
    kind.value = cell.kind;
    const mark = el('span', { class: 'pynb-mark', hidden: true });
    const bRun = cell.kind === 'code' ? iconBtn('play-fill', t('nb.run.tip'), () => run([id]), 'pynb-run') : iconBtn('pencil', t('nb.edit.tip'), () => editText(id), 'pynb-edit');
    const bFrom = cell.kind === 'code' ? iconBtn('skip-forward-fill', t('nb.from.tip'), () => run(nb.codeIds(id)), 'pynb-from') : null;
    const bUp = iconBtn('arrow-up', t('nb.up.tip'), () => { if (nb.move(id, -1)) { render(); save(); } }, 'pynb-up');
    const bDown = iconBtn('arrow-down', t('nb.down.tip'), () => { if (nb.move(id, 1)) { render(); save(); } }, 'pynb-down');
    const bDel = iconBtn('trash', t('nb.delete.tip'), () => { nb.remove(id); render(); say(t('nb.deleted')); save(); }, 'pynb-del');
    const bFold = iconBtn('chevron-down', t('nb.fold.tip'), () => { nb.setFolded(id, !nb.get(id).folded); update(id); save(); }, 'pynb-fold');
    const ta = el('textarea', { class: 'pynb-src', spellcheck: cell.kind === 'text' ? 'true' : 'false', wrap: 'off', 'aria-label': t(cell.kind === 'text' ? 'nb.text.label' : 'nb.code.label') });
    ta.value = cell.source;
    ta.addEventListener('input', () => { size(ta); if (nb.setSource(id, ta.value)) { for (const c of nb.cells) marks(c.id); save(); } });
    ta.addEventListener('keydown', (e) => onKey(e, id));
    ta.addEventListener('blur', () => { const c = nb.get(id); if (c && c.kind === 'text' && views.get(id)?.editing && ta.isConnected) showText(id); });
    const md = el('div', { class: 'pynb-md', onclick: (e) => { if (!e.target.closest('a') && !String(window.getSelection())) editText(id); } });
    const out = el('div', { class: 'pynb-out' });
    const box = el('div', { class: 'pynb-cell', 'data-cell': id, 'data-kind': cell.kind },
      el('div', { class: 'pynb-head' }, n, kind, el('span', { class: 'pynb-gap' }), bRun, bFrom, bUp, bDown, bDel, bFold),
      mark,
      cell.kind === 'text' ? md : null, ta, cell.kind === 'code' ? out : null);
    const v = { box, n, kind, mark, bRun, bFrom, bUp, bDown, bDel, bFold, ta, md, out, editing: false };
    views.set(id, v);
    size(ta);
    if (cell.kind === 'text') showText(id);
    output(id);
    return v;
  }
  /** The run number, the marks and which buttons can be pressed. */
  function marks(id) {
    const c = nb.get(id), v = views.get(id);
    if (!c || !v) return;
    const busyHere = running && activeId === id, old = nb.outdated(c);
    v.n.textContent = c.kind === 'code' ? '[' + (busyHere ? '*' : c.n || ' ') + ']' : '';
    v.mark.hidden = !(busyHere || old);
    v.mark.textContent = busyHere ? t('nb.running') : old ? t('nb.outdated') : '';
    v.box.classList.toggle('outdated', !busyHere && old);
    const i = nb.index(id);
    v.bUp.disabled = running || i === 0;
    v.bDown.disabled = running || i === nb.cells.length - 1;
    v.bDel.disabled = running; v.kind.disabled = running;
    if (c.kind === 'code') { v.bRun.disabled = running; v.bFrom.disabled = running; }
  }
  function output(id) {
    const c = nb.get(id), v = views.get(id);
    if (!c || !v || c.kind !== 'code') return;
    const o = c.output, out = v.out;
    out.textContent = '';
    out.hidden = !!c.folded || !o;
    if (!o) return;
    if (o.text) out.append(el('pre', { class: 'pynb-text' }, o.text));
    const r = o.result;
    if (r && r.type === 'text') out.append(el('pre', { class: 'pynb-value' }, r.text));
    else if (r && r.type === 'table') {
      out.append(el('table', {},
        r.head ? el('thead', {}, el('tr', {}, r.head.map((h) => el('th', {}, h)))) : null,
        el('tbody', {}, r.rows.map((row) => el('tr', {}, row.map((x) => el('td', {}, x)))))));
      if (r.total > r.rows.length) out.append(el('div', { class: 'pynb-note' }, t('nb.rows', { shown: r.rows.length, total: r.total })));
    }
    if (o.error) {
      const line = o.error.line;
      out.append(el('pre', { class: 'e pynb-error' },
        line ? el('a', { title: t('nb.error.goto'), onclick: () => gotoLine(id, line) }, t('nb.error.line', { line })) : null, line ? ' ' : null, o.error.message));
    }
    if (o.cut) out.append(el('div', { class: 'pynb-note' }, t('nb.cut')));
  }
  function gotoLine(id, line) {
    const v = views.get(id);
    if (!v) return;
    if (nb.get(id).folded) { nb.setFolded(id, false); update(id); }
    const lines = v.ta.value.split('\n');
    let p = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) p += lines[i].length + 1;
    v.ta.focus(); v.ta.setSelectionRange(p, p + (lines[line - 1] || '').length);
  }
  function update(id) {
    const c = nb.get(id), v = views.get(id);
    if (!c || !v) return;
    const folded = !!c.folded;
    v.bFold.setAttribute('aria-expanded', String(!folded));
    if (c.kind === 'code') v.ta.hidden = folded;
    else if (!v.editing || folded) showText(id);
    output(id);
    marks(id);
  }
  function render() {
    if (gone) return;
    const ids = new Set(nb.cells.map((c) => c.id));
    for (const [id, v] of views) if (!ids.has(id) || nb.get(id).kind !== v.box.dataset.kind) { views.delete(id); untips(v.box); v.box.remove(); }
    list.querySelector('.pynb-none')?.remove();
    const focused = document.activeElement;
    let at = list.firstChild;
    for (const cell of nb.cells) {
      let v = views.get(cell.id);
      // a notebook put in the place of another can reuse an id: the field then has to take the new text
      if (!v) v = make(cell);
      else if (v.ta.value !== cell.source) { v.ta.value = cell.source; size(v.ta); if (cell.kind === 'text') showText(cell.id); }
      if (v.box === at) at = at.nextSibling; else list.insertBefore(v.box, at);
      update(cell.id);
      tips(v.box);
    }
    if (!nb.cells.length) list.append(el('div', { class: 'pynb-none pynb-note' }, t('nb.none')));
    if (focused && focused !== document.activeElement && focused.isConnected && list.contains(focused) && !focused.disabled) focused.focus();
    bAll.disabled = running || !nb.codeIds().length;
    bStop.disabled = !running;
    for (const b of [bCode, bText, bNew, bOpen, bClear, bRestore, bBack]) b.disabled = running;
    bRestore.hidden = !nb.canRestore;
    bBack.hidden = !previous;
  }

  // ---------------------------------------------------------------- running
  async function run(ids) {
    if (running || isBusy()) { say(t('run.busy'), true); return; }
    if (!ids.length) { say(t('run.empty')); return; }
    if (!jspi) { say(t('run.nojspi'), true); return; }
    running = true; stopAsked = false; setBusy(true); say(''); render();
    try {
      // one press is one undo step, however many cells it runs
      await toolHost.run(t('nb.undo'), async () => {
        for (const id of ids) {
          if (stopAsked || gone) break;
          const job = nb.begin(id);
          if (!job) continue;
          activeId = id; update(id); save();
          const r = await session.run(job.source);
          nb.finish(id, r.ended ? { text: r.text, cut: r.cut, error: { message: (r.error && r.error.message ? r.error.message + ' ' : '') + t('nb.ended'), line: r.error && r.error.line } } : r);
          activeId = null;
          for (const c of nb.cells) marks(c.id);
          update(id); save();
          if (r.ended) break;
        }
      });
    } catch (e) { say(t('run.error', { where: '', message: e && e.message ? e.message : String(e) }), true); }
    running = false; activeId = null; setBusy(false);
    render(); flush();
  }
  function stop() { if (running) { stopAsked = true; session.stop(); } }

  // ---------------------------------------------------------------- another notebook, and files
  /** Another notebook takes this one's place: the old one can be brought back, and Python starts with no names. */
  function replace(next, message) {
    if (running) return;
    previous = nb.cells.length ? { nb, keepStored } : previous;
    session.stop();
    nb = next; keepStored = true;
    for (const [, v] of views) { untips(v.box); v.box.remove(); }
    views.clear();
    render(); say(message); flush();
  }
  async function openFile(f) {
    fileIn.value = '';
    if (!f) return;
    let data;
    try { if (f.size > LIMITS.file) throw Object.assign(new Error('big'), { code: 'big' }); data = fromFile(await f.text()); }
    catch (e) { say(t(e && e.code === 'newer' ? 'nb.file.newer' : e && e.code === 'big' ? 'nb.file.big' : 'nb.file.bad'), true); return; }
    replace(createNotebook(data), t('nb.opened', { name: f.name }));
  }
  function saveFile() {
    const url = URL.createObjectURL(new Blob([toFile(nb)], { type: 'application/json' }));
    const a = el('a', { href: url, download: 'notebook.ccnb.json' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  // ---------------------------------------------------------------- the copy kept here
  let kept = null;
  try { kept = api.storage.get(STORE_KEY); } catch { /* none */ }
  if (kept) {
    try { nb = createNotebook(fromFile(JSON.stringify(kept))); if (nb.cells.some((c) => c.n)) say(t('nb.earlier')); }
    catch (e) { keepStored = false; say(t(e && e.code === 'newer' ? 'nb.store.newer' : 'nb.store.bad'), true); }
  }
  render();

  return {
    node: root,
    get running() { return running; },
    stop,
    /** The panel is in the page now: the text fields take their height, the tooltips are made. */
    shown() { for (const [, v] of views) size(v.ta); tips(root); },
    dispose() { gone = true; stopAsked = true; flush(); window.removeEventListener('pagehide', onHide); untips(root); session.dispose(); root.remove(); },
  };
}

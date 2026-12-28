/* SPDX-License-Identifier: Apache-2.0 */
/*
 * app-activity-log.js — MW.1278: Help › Activity log. A window that shows this session's lines (window.ccAboutLog, app-about-log.js), newest
 * last, with a mark on warnings and errors; Everything / Steps only / Warnings and errors (MW.1481, with each step's time); Copy; Save (keeps saving to the file when ticked); (MW.1453) the two sessions before, kept on this device. Loaded by app-shell.inc after app-about.js. Nothing is sent.
 * Opens from any [data-activity-log-open] button or the window event 'cc-activity-log-open'. The window is made on first use.
 */
(() => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || window.ccActivityLog) return;
  const EN = {
    'shell.actlog.title': 'Activity log',
    'shell.actlog.show': 'Show',
    'shell.actlog.show.all': 'Everything',
    'shell.actlog.show.steps': 'Steps only',
    'shell.actlog.only': 'Warnings and errors',
    'shell.actlog.slow': 'Slow',
    'shell.actlog.keepfile': 'Keep saving to this file',
    'shell.actlog.keepfile.note': 'New lines are written to {name} while the app stays open.',
    'shell.actlog.keepfile.failed': '{name} could not be written. Press Save again.',
    'shell.actlog.where': 'Show the file: {name} in {folder}',
    'shell.actlog.where.chosen': 'the folder you chose',
    'shell.actlog.empty.steps': 'No steps yet.',
    'shell.actlog.copy': 'Copy',
    'shell.actlog.save': 'Save',
    'shell.actlog.close': 'Close',
    'shell.actlog.note': 'Kept for this session only. Nothing is sent.',
    'shell.actlog.empty': 'Nothing noted yet.',
    'shell.actlog.empty.only': 'No warnings or errors so far.',
    'shell.actlog.warn': 'Warning',
    'shell.actlog.error': 'Error',
    'shell.actlog.copied': 'Copied.',
    'shell.actlog.copy.failed': 'The browser did not allow copying. Use Save instead.',
    'shell.actlog.saved': 'Saved as {name}',
    'shell.actlog.start': 'The app started',
    'shell.actlog.session': 'Session',
    'shell.actlog.session.this': 'This session',
    'shell.actlog.keep': 'Keep the logs of earlier sessions on this device',
    'shell.actlog.remove': 'Remove earlier logs',
    'shell.actlog.remove.ask': 'Remove the logs of the earlier sessions of this app from this device?',
    'shell.actlog.remove.ok': 'Remove',
    'shell.actlog.removed': 'Earlier logs removed.',
    'shell.actlog.note.kept': 'Kept on this device: this session and the two before. Nothing is sent.',
    'shell.actlog.refused': 'Earlier logs cannot be kept in this browser.',
  };
  const T = (k, v) => { let s = window.ccShellT ? window.ccShellT(k, v) : null; if (!s || s === k) s = EN[k] || k; return String(s).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m)); };
  const L = () => window.ccAboutLog;
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));
    return n;
  };
  const slug = () => ((document.querySelector('[data-about]') || {}).dataset || {}).app || 'app';
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const day = (ms) => { const d = ms ? new Date(ms) : new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const fileName = (ms) => slug().replace(/[^a-z0-9-]/gi, '') + '-activity-' + day(ms) + '.txt';

  let dlg = null, list = null, only = null, status = null, off = null, queued = false;
  // MW.1453 (app-about-log-store.js): the earlier sessions kept on this device; '' = this session
  let pick = null, pickRow = null, keepBox = null, remove = null, note = null, refusedLine = null, picked = '';

  const kept = () => !!(L() && L().sessions);
  const before = () => (kept() ? L().sessions().filter((s) => !s.current) : []);
  const chosen = () => before().find((s) => s.id === picked) || null;
  const source = () => { const s = chosen(); return s ? L().linesOf(s.id) : (L() ? L().lines() : []); };
  const mode = () => (only ? only.value : 'all');
  const pass = (r) => (mode() === 'problems' ? r.level !== 'info' : mode() === 'steps' ? r.kind === 'step' : true);
  const shown = () => source().filter(pass);
  const secs = (ms) => (ms == null ? '' : L().seconds(ms));
  const plain = (r) => new Date(r.at).toISOString().slice(0, 19) + 'Z  ' + r.kind + '  ' + r.msg + (r.ms != null ? '  ' + secs(r.ms) : '');

  function sessionList() {
    if (!kept()) return;
    const all = before();
    if (!all.some((s) => s.id === picked)) picked = '';
    pick.replaceChildren(el('option', { value: '', text: T('shell.actlog.session.this') }),
      ...all.map((s) => el('option', { value: s.id, text: new Date(s.start).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' }) })));
    pick.value = picked;
    pickRow.hidden = !all.length;
    pickRow.style.display = all.length ? '' : 'none';
    const refused = L().keptRefused();
    keepBox.checked = L().keep() && !refused;
    keepBox.disabled = refused;
    remove.disabled = !all.length;
    refusedLine.hidden = !refused;
    note.textContent = T(L().keep() && !refused ? 'shell.actlog.note.kept' : 'shell.actlog.note');
  }

  async function removeEarlier() {
    const ask = T('shell.actlog.remove.ask');
    const yes = window.ccConfirm ? await window.ccConfirm(ask, { ok: T('shell.actlog.remove.ok'), danger: true }) : window.confirm(ask);
    if (!yes) return;
    L().clearKept(); sessionList(); render();
    status.textContent = T('shell.actlog.removed');
  }

  function render() {
    queued = false;
    if (!dlg || !dlg.open) return;
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
    const word = (r) => T(r.level === 'warn' && r.kind === 'step' ? 'shell.actlog.slow' : 'shell.actlog.' + r.level);
    const rows = shown().map((r) => el('li', { class: 'al-row is-' + r.level + (r.kind === 'step' ? ' is-step' : ''), 'data-level': r.level, 'data-kind': r.kind },
      el('time', { text: clock(r.at) }),
      r.level === 'info' ? el('span', { class: 'al-mark' }) : el('span', { class: 'al-mark', title: word(r) },
        el('i', { class: 'bi ' + (r.level === 'error' ? 'bi-x-octagon-fill' : r.kind === 'step' ? 'bi-hourglass-split' : 'bi-exclamation-triangle-fill'), 'aria-hidden': 'true' }),
        el('span', { class: 'al-word', text: ' ' + word(r) })),
      el('span', { class: 'al-msg', text: r.msg }),
      el('span', { class: 'al-ms', text: secs(r.ms) })));
    list.replaceChildren(...(rows.length ? rows : [el('li', { class: 'al-empty', text: T(mode() === 'problems' ? 'shell.actlog.empty.only' : mode() === 'steps' ? 'shell.actlog.empty.steps' : 'shell.actlog.empty') })]));
    if (atEnd) list.scrollTop = list.scrollHeight;
  }

  /** What Copy and Save give: what is shown. Everything = the report's own log file; else the lines of the choice. */
  async function out() {
    if (!L()) return '';
    if (mode() === 'all') { const s = chosen(); return s ? L().reportOf(s.id) : L().report(); }
    return shown().map(plain).join('\n') + '\n';
  }

  async function copy() {
    const text = await out();
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (_) {
      const ta = el('textarea', { 'aria-hidden': 'true', class: 'al-hidden' }); ta.value = text; dlg.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (__) { ok = false; }
      ta.remove();
    }
    status.textContent = T(ok ? 'shell.actlog.copied' : 'shell.actlog.copy.failed');
  }

  // MW.1481: the file of the last Save, where the browser gives a handle or the desktop a path: { name, folder, write(text), base, seen, mode }
  let file = null, keepFile = null, fileRow = null, where = null, stopKeeping = null, writing = false, again = false;
  const bridge = () => { const b = window.cadcraftDesktop; return b && Number(b.version) >= 1 && b.saveDialog && b.writeFile ? b : null; };
  async function pickFile(name) {
    const d = bridge();
    if (d) {
      const p = await d.saveDialog({ defaultPath: name, filters: [{ name: 'Text', extensions: ['txt'] }] });
      if (!p) return { cancelled: true };
      const cut = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
      return { name: p.slice(cut + 1), folder: p.slice(0, cut) || '/', write: (text) => d.writeFile(p, new TextEncoder().encode(text)) };
    }
    if (typeof window.showSaveFilePicker !== 'function') return null;
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Text', accept: { 'text/plain': ['.txt'] } }] });
      return { name: h.name, folder: '', write: async (text) => { const w = await h.createWritable(); await w.write(text); await w.close(); } };
    } catch (e) { return e && e.name === 'AbortError' ? { cancelled: true } : null; }
  }
  function showFile() {
    where.hidden = !file; fileRow.hidden = !file;
    fileRow.style.display = file ? '' : 'none';
    keepFile.checked = !!stopKeeping;
    if (file) where.textContent = T('shell.actlog.where', { name: file.name, folder: file.folder || T('shell.actlog.where.chosen') });
  }
  /** The saved text, then every line that came after it (a folded step shows its latest count). */
  async function append() {
    if (!file || !stopKeeping) return;
    if (writing) { again = true; return; }
    writing = true;
    try {
      do {
        again = false;
        const add = L().lines().filter((r) => r.id > file.seen && (file.mode === 'problems' ? r.level !== 'info' : file.mode === 'steps' ? r.kind === 'step' : true));
        file.kept = [...new Map([...file.kept, ...add].map((r) => [r.id, r])).values()];
        await file.write(file.base + file.kept.map(plain).join('\n') + (file.kept.length ? '\n' : ''));
      } while (again);
    } catch (_) { stopKeeping?.(); stopKeeping = null; status.textContent = T('shell.actlog.keepfile.failed', { name: file.name }); showFile(); }
    finally { writing = false; }
  }
  function keepSaving(on) {
    stopKeeping?.(); stopKeeping = null;
    if (!on || !file) return;
    let timer = 0;
    const off2 = L().watch(() => { if (!timer) timer = setTimeout(() => { timer = 0; append(); }, 400); });
    stopKeeping = () => { off2(); clearTimeout(timer); };
    status.textContent = T('shell.actlog.keepfile.note', { name: file.name });
    append();
  }

  async function save() {
    const s = chosen(), name = fileName(s && s.start);
    const picked2 = await pickFile(name);
    if (picked2 && picked2.cancelled) return;
    const seen = L().lines().reduce((m, r) => Math.max(m, r.id), 0), text = await out();
    if (picked2) {
      keepSaving(false); file = null;
      try { await picked2.write(text); } catch (_) { status.textContent = T('shell.actlog.keepfile.failed', { name: picked2.name }); showFile(); return; }
      // only this session grows: an earlier one's file has nothing to keep appending
      file = s ? null : { ...picked2, base: text, seen, mode: mode(), kept: [] };
      showFile();
      status.textContent = T('shell.actlog.saved', { name: picked2.name });
      return;
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = el('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    status.textContent = T('shell.actlog.saved', { name });
  }

  function make() {
    only = el('select', { 'data-al-only': '' }, el('option', { value: 'all', text: T('shell.actlog.show.all') }), el('option', { value: 'steps', text: T('shell.actlog.show.steps') }), el('option', { value: 'problems', text: T('shell.actlog.only') }));
    keepFile = el('input', { type: 'checkbox', 'data-al-keepfile': '' });
    fileRow = el('label', { class: 'about-check', 'data-al-keepfile-row': '' }, keepFile, el('span', { text: ' ' + T('shell.actlog.keepfile') }));
    where = el('p', { class: 'about-hint', 'data-al-where': '', hidden: '' });
    fileRow.hidden = true; fileRow.style.display = 'none';
    list = el('ol', { class: 'al-list', 'data-al-list': '', tabindex: '0', 'aria-label': T('shell.actlog.title') });
    status = el('p', { class: 'al-status', role: 'status', 'data-al-status': '' });
    const x = el('button', { type: 'button', class: 'help-icon', 'data-al-close': '', 'aria-label': T('shell.actlog.close'), title: T('shell.actlog.close') }, el('i', { class: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const bCopy = el('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-al-copy': '', text: T('shell.actlog.copy') });
    const bSave = el('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-al-save': '', text: T('shell.actlog.save') });
    pick = el('select', { 'data-al-session': '' });
    pickRow = el('label', { class: 'al-session', 'data-al-session-row': '' }, el('span', { text: T('shell.actlog.session') + ' ' }), pick);
    keepBox = el('input', { type: 'checkbox', 'data-al-keep': '' });
    remove = el('button', { type: 'button', class: 'btn-line btn-sm-cc', 'data-al-remove': '', text: T('shell.actlog.remove') });
    const keepRow = el('div', { class: 'al-keep' }, el('label', { class: 'about-check' }, keepBox, el('span', { text: ' ' + T('shell.actlog.keep') })), remove);
    refusedLine = el('p', { class: 'about-hint', 'data-al-refused': '', hidden: '', text: T('shell.actlog.refused') });
    note = el('p', { class: 'about-hint', 'data-al-note': '', text: T('shell.actlog.note') });
    pickRow.hidden = true; pickRow.style.display = 'none';
    dlg = el('dialog', { class: 'about-dialog about-dialog--wide al-dialog', 'data-activity-log': '', 'aria-labelledby': 'al-title' },
      el('div', { class: 'about-head dlg-head-cc' }, el('h2', { id: 'al-title', text: T('shell.actlog.title') }), x),
      el('div', { class: 'about-body dlg-body-cc' },
        kept() ? pickRow : null,
        el('label', { class: 'al-session', 'data-al-show-row': '' }, el('span', { text: T('shell.actlog.show') + ' ' }), only),
        list,
        kept() ? keepRow : null,
        kept() ? refusedLine : null,
        note,
        status,
        where,
        fileRow,
        el('div', { class: 'about-foot dlg-foot-cc' }, bCopy, bSave)));
    document.body.append(dlg);
    only.addEventListener('change', render);
    keepFile.addEventListener('change', () => { keepSaving(keepFile.checked); });
    pick.addEventListener('change', () => { picked = pick.value; status.textContent = ''; render(); list.scrollTop = list.scrollHeight; });
    keepBox.addEventListener('change', () => { L().setKeep(keepBox.checked); picked = ''; sessionList(); render(); });
    remove.addEventListener('click', removeEarlier);
    x.addEventListener('click', () => dlg.close());
    bCopy.addEventListener('click', copy);
    bSave.addEventListener('click', save);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (off) off(); off = null; });
    // keys typed in the window stay in it (the apps read single letters as commands)
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
  }

  function open() {
    if (!dlg) make();
    status.textContent = '';
    picked = '';
    sessionList();
    showFile();
    if (!dlg.open) dlg.showModal();
    if (!off && L()) off = L().watch(() => { if (!queued) { queued = true; setTimeout(render, 100); } });
    render();
    list.scrollTop = list.scrollHeight;
  }

  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-activity-log-open]'); if (b) { e.preventDefault(); open(); } });
  window.addEventListener('cc-activity-log-open', open);
  window.ccActivityLog = { open, close: () => dlg && dlg.close(), label: () => T('shell.actlog.title'), fileName };
  if (L()) L().note(T('shell.actlog.start'), 'note', { quiet: true });
})();

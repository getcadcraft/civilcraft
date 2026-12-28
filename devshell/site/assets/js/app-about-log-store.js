/* SPDX-License-Identifier: Apache-2.0 */
/*
 * app-about-log-store.js — MW.1453: the activity log of this session and the two before is kept on this device, one localStorage entry per app
 * ('cc.actlog.<app>'), so that after a reload it can still be read, saved and attached to a problem report. Loaded right after app-about-log.js.
 *
 *   value    { v: 1, sessions: [{ id, start, lines: [{ at, level, k, msg }] }] }, newest session last, at most three; lines are stored scrubbed.
 *   cap      CAP characters of stored text per session; over it the oldest lines of that session go first.
 *   writes   DEBOUNCE ms after a line, and on pagehide / hidden. A session takes a place only with its first line ({ quiet: true } lines do not count).
 *            The entry is read again before each write and merged by session id (two tabs). A newer v is left alone; a damaged one is replaced.
 *   switch   'cc.actlog.keep' ('0' = off): nothing is written and the kept sessions of every app on this origin are removed.
 *   adds     ccAboutLog.sessions(), linesOf(id), reportOf(id), keep(), setKeep(bool), clearKept(), keptRefused(). Nothing here throws or sends.
 */
(() => {
  const g = typeof window !== 'undefined' ? window : globalThis;
  const L = g.ccAboutLog;
  if (!L || L.sessions) return;
  const PREFIX = 'cc.actlog.', KEEP = PREFIX + 'keep', PROBE = PREFIX + 'probe';
  const CAP = 50000, MAX = 3, DEBOUNCE = 2000, HEAD = 100;
  const appName = () => {
    let a = '';
    try { const d = g.document && g.document.querySelector('[data-about]'); a = (d && d.dataset.app) || ''; } catch (_) {}
    return String(a).replace(/[^a-z0-9-]/gi, '') || 'app';
  };
  const key = () => PREFIX + appName();
  const mine = { id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), start: Date.now(), lines: [] };
  let sizes = [], ids = [], total = HEAD, real = false, timer = 0, refused = false, newer = false;

  const store = () => g.localStorage;
  const keep = () => { try { return store().getItem(KEEP) !== '0'; } catch (_) { return true; } };
  try { store().setItem(PROBE, '1'); store().removeItem(PROBE); } catch (_) { refused = true; }
  const reset = () => { mine.lines = []; sizes = []; ids = []; total = HEAD; real = false; if (timer) { clearTimeout(timer); timer = 0; } };

  const lineOk = (l) => l && typeof l === 'object' && typeof l.msg === 'string' && Number.isFinite(l.at);
  const sessionOk = (s) => s && typeof s === 'object' && typeof s.id === 'string' && Number.isFinite(s.start) && Array.isArray(s.lines);
  /** The stored sessions; damaged = nothing usable (replaced at the next write), a newer version = left alone. */
  function read() {
    newer = false;
    try {
      const raw = store().getItem(key());
      if (!raw) return [];
      const d = JSON.parse(raw);
      if (d && typeof d.v === 'number' && d.v > 1) { newer = true; return []; }
      if (!d || d.v !== 1 || !Array.isArray(d.sessions)) return [];
      return d.sessions.filter(sessionOk).map((s) => ({ id: s.id, start: s.start, lines: s.lines.filter(lineOk) }));
    } catch (_) { return []; }
  }
  const newestLast = (list) => list.sort((a, b) => a.start - b.start).slice(-MAX);

  function write() {
    if (timer) { clearTimeout(timer); timer = 0; }
    try {
      if (!keep()) { reset(); return; }
      if (!real) return;
      const others = read().filter((s) => s.id !== mine.id);
      if (newer) return;
      store().setItem(key(), JSON.stringify({ v: 1, sessions: newestLast([...others, mine]) }));
      refused = false;
    } catch (_) { refused = true; }
  }

  const stepFirst = () => { const i = mine.lines.findIndex((l) => l.k === 'step' && l.level === 'info'); return i < 0 ? 0 : i; };   // MW.1481
  function take(r) {   // one entry of the ring (the same id again: a step folded into its line)
    try {
      if (!r || !keep()) return;
      const line = { at: r.at, level: r.level, k: r.k, msg: L.scrub(r.msg) };
      if (r.k === 'step') line.ms = Math.round(r.ms);
      const n = JSON.stringify(line).length + 1;
      let at = -1;
      for (let i = ids.length - 1; i >= 0 && r.id; i--) if (ids[i] === r.id) { at = i; break; }
      if (at >= 0) { mine.lines[at] = line; total += n - sizes[at]; sizes[at] = n; }
      else { mine.lines.push(line); sizes.push(n); ids.push(r.id); total += n; }
      while (total > CAP && mine.lines.length) { const i = stepFirst(); mine.lines.splice(i, 1); ids.splice(i, 1); total -= sizes.splice(i, 1)[0]; }
      if (!r.quiet) real = true;
      if (real && !timer) timer = setTimeout(write, DEBOUNCE);
    } catch (_) { /* never throws */ }
  }

  const earlier = () => { try { return keep() ? newestLast(read().filter((s) => s.id !== mine.id && s.lines.length)).slice(-(MAX - 1)).reverse() : []; } catch (_) { return []; } };
  const sessions = () => [{ id: mine.id, start: mine.start, count: L.lines().length, current: true },
    ...earlier().map((s) => ({ id: s.id, start: s.start, count: s.lines.length, current: false }))];
  const found = (id) => earlier().find((s) => s.id === id);
  function linesOf(id) {
    if (id === mine.id) return L.lines();
    const s = found(id);
    return s ? s.lines.map((l) => ({ t: Math.max(0, l.at - s.start), at: l.at, level: l.level === 'error' || l.level === 'warn' ? l.level : 'info', kind: String(l.k || 'note'), msg: L.scrub(l.msg), ...(Number.isFinite(l.ms) ? { ms: l.ms } : {}) })) : [];
  }
  /** The same shape as report(): the facts, then what that session noted, times from its start. */
  async function reportOf(id) {
    if (id === mine.id) return L.report();
    const s = found(id);
    if (!s) return '';
    const out = ['# ' + L.word('shell.about.log.h.facts'), 'App: ' + appName(), 'Session started: ' + new Date(s.start).toISOString().slice(0, 19) + 'Z', '', '# ' + L.word('shell.about.log.h.noted')];
    for (const l of linesOf(id)) out.push((l.t / 1000).toFixed(1).padStart(8) + '  ' + l.kind + '  ' + l.msg + (l.ms != null ? '  ' + L.seconds(l.ms) : ''));
    return L.scrub(out.join('\n')) + '\n';
  }

  function removeEvery() {
    try {
      const gone = [];
      for (let i = 0; i < store().length; i++) { const k = store().key(i); if (k && k.startsWith(PREFIX) && k !== KEEP) gone.push(k); }
      for (const k of gone) store().removeItem(k);
    } catch (_) { /* nothing to remove, or refused */ }
  }
  function setKeep(on) {
    reset();   // keeping starts from now: lines noted before are not written later
    try {
      if (on) store().removeItem(KEEP);
      else { store().setItem(KEEP, '0'); removeEvery(); }
    } catch (_) { refused = true; }
  }
  /** Removes the earlier sessions of this app; this session stays. */
  function clearKept() {
    try {
      if (newer) return;
      store().removeItem(key());
      if (real) write();
    } catch (_) { refused = true; }
  }

  for (const r of L.ring()) take(r);
  L.watch(take);
  if (typeof g.addEventListener === 'function') {
    g.addEventListener('pagehide', write);
    g.addEventListener('storage', (e) => { if (e && e.key === KEEP && e.newValue === '0') reset(); });   // switched off in another tab
  }
  if (g.document && g.document.addEventListener) g.document.addEventListener('visibilitychange', () => { if (g.document.visibilityState === 'hidden') write(); });

  Object.assign(L, { sessions, linesOf, reportOf, keep, setKeep, clearKept, keptRefused: () => { read(); return refused || newer; } });
})();

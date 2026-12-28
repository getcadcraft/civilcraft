/* SPDX-License-Identifier: Apache-2.0 */
/*
 * app-about-log.js — MW.1212 (lab builds): About <app> › Report a problem says what KIND of report it is (a problem, an idea or a question), and can
 * attach the activity log and a copy of the open file. Loaded by app-shell.inc for dev builds only, before app-about.js, so the error ring runs from
 * page load; the dialog part does nothing unless the dialog carries [data-about-kind].
 *
 *   The ring     the last 200 things the page noted: uncaught errors and rejected promises (message, source file name, line, function names only), and
 *                what the shell or an app hands to window.ccAboutLog.note(text). No console wrapping. Idle it costs nothing; its handlers never throw.
 *   text()       the file activity-log.txt: facts, the ring (times from the start), the Problems list, the steps (when ticked), Studio's start log.
 *                A scrubber runs over every line: paths cut to the file name, email addresses, keys and tokens removed.
 *   pack()       the one file of the report: a zip (picture.png, activity-log.txt, the open file, model-excerpt.txt) when more than the picture goes,
 *                else the picture as it is today. The log is built when its fold is opened or at Send, never stored or sent before.
 *   window.ccAboutFile = { name(), size(), bytes() }   set by an app that has an open document; bytes() is read only at Send.
 *   window.ccAboutLog = { note, problem, lines, watch, report, scrub, ring, text, kind, kindLine, wants, pack, zip, crc32 }
 *   (MW.1453: app-about-log-store.js adds the logs of the earlier sessions: sessions, linesOf, reportOf, keep, setKeep, clearKept.)
 *   (MW.1481: step(name, detail) → { end, fail }, timed(name, fn): kind 'step' with ms; slower than SLOW_MS marked; touch(): the person just chose.)
 *   (MW.1278: lines/watch/report feed the Activity log window, app-activity-log.js; each entry also carries a level and a clock time.)
 */
(() => {
  const g = typeof window !== 'undefined' ? window : globalThis;
  const RING_MAX = 200;
  const SLOW_MS = 2000, FOLD_MS = 1000;   // MW.1481: a step over SLOW_MS is marked; equal steps within FOLD_MS are one line
  const start = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
  const nowMs = () => ((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0) - start;
  const ring = [];
  const watchers = new Set();
  const levelOf = (k) => (k === 'error' || k === 'rejection' ? 'error' : k === 'warn' || k === 'warning' ? 'warn' : 'info');

  // ---------------------------------------------------------------- the scrubber
  const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
  const KEYED = /\b(api[_-]?key|apikey|token|secret|password|passwd|pwd|auth|authorization|bearer|session|csrf|_csrf)\b(\s*[:=]\s*|\s+)(?:bearer\s+)?("[^"]*"|'[^']*'|[^\s,;&]+)/gi;
  const PREFIXED = /\b(?:sk|pk|rk|ghp|gho|xox[abp]|AKIA|AIza|eyJ)[A-Za-z0-9_\-.]{8,}/g;
  const LONGKEY = /(?<![A-Za-z0-9_\-])(?=[A-Za-z0-9_\-+/=]{24,})(?=[A-Za-z0-9_\-+/=]*\d)(?=[A-Za-z0-9_\-+/=]*[A-Za-z])[A-Za-z0-9_\-+/=]{24,}(?![A-Za-z0-9_\-+/=])/g;
  const URLISH = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>)]+/gi;
  const WINPATH = /(?<![\w.])[A-Za-z]:[\\/](?:[^\s\\/:*?"'<>|]+[\\/])*[^\s\\/:*?"'<>|]*/g;
  const UNCPATH = /\\\\[^\s\\/]+(?:\\[^\s\\/:*?"'<>|]+)+/g;
  const UNIXPATH = /(?<![\w.:\/~-])~?\/(?:[^\s\/:*?"'<>|()]+\/)+[^\s\/:*?"'<>|()]*/g;
  const lastSeg = (p) => { const m = String(p).replace(/[?#].*$/, '').split(/[\\/]/).filter(Boolean); return m.length ? m[m.length - 1] : ''; };
  function scrubLine(line) {
    let s = String(line == null ? '' : line);
    s = s.replace(EMAIL, '[email removed]');
    s = s.replace(KEYED, (m, k) => k + ': [removed]');
    s = s.replace(PREFIXED, '[removed]');
    s = s.replace(URLISH, (u) => { const m = /^[a-z][a-z0-9+.-]*:\/\/[^\/?#]*(\/[^?#\s]*)?/i.exec(u); const tail = (u.match(/(:\d+){1,2}$/) || [''])[0]; return (lastSeg(((m && m[1]) || '').slice(0, ((m && m[1]) || '').length - tail.length)) || '[address]') + tail; });
    s = s.replace(UNCPATH, (p) => lastSeg(p));
    s = s.replace(WINPATH, (p) => lastSeg(p) || p);
    s = s.replace(UNIXPATH, (p) => { const m = /^(.*?)((?::\d+){1,2})$/.exec(p); return (lastSeg(m ? m[1] : p) || p) + (m ? m[2] : ''); });
    s = s.replace(LONGKEY, '[removed]');
    return s;
  }
  const scrub = (text) => String(text == null ? '' : text).split(/\r?\n/).map(scrubLine).join('\n');

  // ---------------------------------------------------------------- the ring
  let seq = 0;
  function add(r) {
    r.id = ++seq;
    ring.push(r);
    while (ring.length > RING_MAX) {   // MW.1481: plain steps go first, so steps never push an error out
      let i = 0;
      while (i < ring.length && !(ring[i].k === 'step' && ring[i].level === 'info')) i++;
      ring.splice(i < ring.length ? i : 0, 1);
    }
    for (const f of watchers) f(r);
  }
  function note(text, kind, opts) {   // opts.quiet (MW.1453): a line that alone does not earn this session a place among the kept logs
    try {
      const msg = String(text == null ? '' : text).replace(/\s+/g, ' ').slice(0, 400);
      if (!msg) return;
      const k = kind || 'note';
      // MW.1278: a level and a wall-clock time for the Activity log window; text() (the report's file) reads t, k and msg only
      const r = { t: Math.round(nowMs()), k, msg, level: levelOf(k), at: Date.now() };
      if (opts && opts.quiet) r.quiet = true;
      add(r);
    } catch (_) { /* never throws */ }
  }
  // ---------------------------------------------------------------- steps (MW.1481)
  const clockMs = () => ((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0);
  let inputAt = 0, slowTest = null;
  const touch = () => { inputAt = clockMs(); };
  if (typeof g.addEventListener === 'function') for (const n of ['pointerdown', 'pointerup', 'click', 'keydown', 'drop', 'change']) g.addEventListener(n, touch, true);
  const DONE = { end() {}, fail() {} };
  function put(name, detail, ms, bad) {
    const key = String(name) + (detail ? ' (' + detail + ')' : '');
    const now = nowMs(), top = ring[ring.length - 1];
    const level = bad ? 'error' : ms > SLOW_MS ? 'warn' : 'info';
    if (top && top.k === 'step' && top.base === key && now - top.last < FOLD_MS && level !== 'error') {
      top.last = now;
      if (ms < 1) return;   // a repeat too short to be worth a line
      top.n += 1; top.ms += ms; top.msg = key.replace(/\s+/g, ' ').slice(0, 390) + ' ×' + top.n;
      if (level === 'warn') top.level = level;
      for (const f of watchers) f(top);
      return;
    }
    const msg = key.replace(/\s+/g, ' ').slice(0, 400);
    if (msg) add({ t: Math.round(now), k: 'step', msg, level, at: Date.now(), ms, n: 1, base: key, last: now });
  }
  /** Start a step. → { end(extra), fail(err) }. o.since: 'input' = count from the last thing the person did (time they spent choosing is left out), 'last' = from that thing even when it came before this call, or a performance.now() time. */
  function step(name, detail, o) {
    try {
      const t0 = o && typeof o.since === 'number' ? o.since : clockMs();
      let over = false;
      const close = (extra, bad) => {
        try {
          if (over) return; over = true;
          if (slowTest && String(name).includes(slowTest.match)) { const until = clockMs() + slowTest.ms; slowTest = null; while (clockMs() < until) { /* tests only */ } }
          let from = t0;
          if (o && o.since === 'input' && inputAt > from) from = inputAt;
          if (o && o.since === 'last' && inputAt && clockMs() - inputAt < 60000) from = inputAt;   // the whole wait since the person asked
          const d = [detail, extra].filter(Boolean).join(', ');
          put(bad ? name + ': ' + bad : name, d, Math.max(0, clockMs() - from), !!bad);
        } catch (_) { /* never throws */ }
      };
      return { end: (extra) => close(typeof extra === 'string' ? extra : '', ''), fail: (err) => close('', String((err && err.message) || err || 'failed').slice(0, 200)) };
    } catch (_) { return DONE; }
  }
  /** The step of opening or importing a file: its name, kind and size; timed from the last thing the person did. */
  function openStep(name, bytes) {
    const ext = /\.([A-Za-z0-9]{1,12})$/.exec(String(name || '')), size = Number.isFinite(bytes) ? sizeWords(bytes) : '';
    return step(T('shell.actlog.step.open', { name: String(name || '') }), [ext ? ext[1].toUpperCase() : '', size].filter(Boolean).join(', '), { since: 'input' });
  }
  /** Run fn (sync or async) as a step; its value or error passes through unchanged. */
  function timed(name, fn, detail, o) {
    const s = step(name, detail, o);
    let r;
    try { r = fn(); } catch (e) { s.fail(e); throw e; }
    if (r && typeof r.then === 'function') return r.then((v) => { s.end(); return v; }, (e) => { s.fail(e); throw e; });
    s.end();
    return r;
  }
  const seconds = (ms) => (ms / 1000).toFixed(2) + ' s';
  const slowNext = (match, ms) => { slowTest = { match: String(match), ms: Math.min(Number(ms) || 0, 5000) }; };   // the browser test's hook: make one step slow
  /** A failure the app told the person about: kept as an error; returns the words so a caller can wrap what it shows. */
  const problem = (text) => { note(text, 'error'); return text; };
  /** The entries as the window shows them: newest last, the words scrubbed exactly as in the report. */
  const lines = () => ring.map((r) => ({ id: r.id, t: r.t, at: r.at, level: r.level, kind: r.k, msg: scrubLine(r.msg), ...(r.k === 'step' ? { ms: r.ms } : {}) }));
  const watch = (f) => { watchers.add(f); return () => watchers.delete(f); };
  const fnNames = (stack) => { try { const out = []; for (const m of String(stack || '').matchAll(/\bat\s+(?:async\s+)?([A-Za-z_$][\w$.<>]*)\s*\(/g)) { out.push(m[1]); if (out.length >= 5) break; } return out; } catch (_) { return []; } };
  if (typeof g.addEventListener === 'function') {
    g.addEventListener('error', (e) => {
      try {
        if (!e || (e.target && e.target !== g && e.target.nodeType === 1)) return;   // a failed image or script tag is not an uncaught error
        const file = lastSeg(e.filename || ''), where = file ? ' (' + file + (e.lineno ? ':' + e.lineno : '') + ')' : '';
        const fns = e.error && e.error.stack ? fnNames(e.error.stack) : [];
        note(String(e.message || (e.error && e.error.message) || 'error') + where + (fns.length ? ' in ' + fns.join(' < ') : ''), 'error');
      } catch (_) { /* never throws */ }
    });
    g.addEventListener('unhandledrejection', (e) => {
      try {
        const r = e && e.reason, fns = r && r.stack ? fnNames(r.stack) : [];
        note((r && r.message ? r.message : typeof r === 'string' ? r : 'a promise was rejected') + (fns.length ? ' in ' + fns.join(' < ') : ''), 'rejection');
      } catch (_) { /* never throws */ }
    });
  }

  // ---------------------------------------------------------------- words (English kept here: a lab-only change adds nothing to the shell list)
  const EN = {
    'shell.about.kind.title': 'What kind of report is it?',
    'shell.about.kind.problem': 'A problem',
    'shell.about.kind.idea': 'An idea',
    'shell.about.kind.question': 'A question',
    'shell.about.kind.line': 'Kind: {kind}',
    'shell.about.log.label': 'Attach the activity log',
    'shell.about.log.see': 'See what is sent',
    'shell.about.log.empty': 'Nothing noted yet.',
    'shell.about.copy.label': 'Attach a copy of the open file',
    'shell.about.copy.none': 'No file is open, or this app cannot copy it yet.',
    'shell.about.copy.size': '{name} ({size})',
    'shell.about.copy.big': '{name} is {size}; the most a report takes is {max} MB, so the copy is not sent. The rest of the report goes.',
    'shell.about.copy.skipped': 'The copy of the file was not sent: {why}',
    'shell.about.copy.failed': 'the file could not be read',
    'shell.about.copy.whole': 'The whole file goes, as it would be saved now.',
    'shell.about.log.note': 'Only our staff see the log and the copy, and they are deleted after {days} days. The log holds app facts and the errors the page noted, with file names only (no paths), never your email, keys or what you typed into a drawing, and never the file\'s contents. Nothing is sent until you press Send.',
    'shell.about.log.attached': 'Activity log: attached',
    'shell.about.copy.attached': 'Copy of the open file: {name} ({size})',
    'shell.about.log.h.facts': 'Facts',
    'shell.about.log.h.noted': 'What the page noted (time from start, seconds)',
    'shell.about.log.h.problems': 'Problems list',
    'shell.about.log.h.steps': 'Steps taken',
    'shell.about.log.h.start': 'Studio start log',
    'shell.about.log.before': 'With the two sessions before',
    'shell.about.log.h.earlier': 'Earlier session, started {when}',
    'shell.actlog.step.ready': 'App ready',
    'shell.actlog.step.render': 'Render',
    'shell.actlog.step.nest': 'Nesting',
    'shell.actlog.step.remove': 'Delete {what}',
    'shell.actlog.step.paste': 'Paste {what}',
    'shell.actlog.step.open': 'Open {name}',
    'shell.actlog.step.save': 'Save {name}',
    'shell.actlog.step.export': 'Export {name}',
    'shell.actlog.step.rebuild': 'Rebuild',
    'shell.actlog.step.redraw': 'Redraw',
    'shell.actlog.step.undo': 'Undo {what}',
    'shell.actlog.step.redo': 'Redo {what}',
    'shell.actlog.step.cancelled': 'Cancelled: {name}',
    'shell.actlog.step.job': '{name} started',
    'shell.actlog.step.job.done': '{name} finished',
    'shell.actlog.step.job.stopped': '{name} stopped',
    'shell.actlog.step.addon': 'Add-on loaded: {name}',
    'shell.actlog.step.objects': '{n} objects',
    'shell.actlog.step.steps': '{n} steps',
  };
  const T = (k, v) => { let s = g.ccShellT ? g.ccShellT(k, v) : null; if (!s || s === k) s = EN[k] || k; return String(s).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m)); };

  // ---------------------------------------------------------------- a stored zip (no dependency; read back by lib/bundle/read.js)
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(entries, when) {   // [{ name, bytes: Uint8Array }] → Uint8Array
    const d = when instanceof Date ? when : new Date();
    const dosT = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosD = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const enc = new TextEncoder(), parts = [], cd = [];
    let off = 0;
    for (const e of entries) {
      const nm = enc.encode(e.name), data = e.bytes, crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
      lh.setUint16(10, dosT, true); lh.setUint16(12, dosD, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true);
      const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
      ch.setUint16(12, dosT, true); ch.setUint16(14, dosD, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      parts.push(new Uint8Array(lh.buffer), nm, data); cd.push(new Uint8Array(ch.buffer), nm);
      off += 30 + nm.length + data.length;
    }
    const cdLen = cd.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cdLen, true); end.setUint32(16, off, true);
    const all = [...parts, ...cd, new Uint8Array(end.buffer)], out = new Uint8Array(off + cdLen + 22);
    let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  // ---------------------------------------------------------------- the log text
  const hasDom = typeof document !== 'undefined' && document.querySelector;
  const dlg = hasDom ? document.querySelector('[data-about]') : null;
  const kindBox = dlg && dlg.querySelector('[data-about-kind]');
  const KINDS = ['problem', 'idea', 'question'];
  const kind = () => { const c = kindBox && kindBox.querySelector('input[name="about-kind"]:checked'); return c && KINDS.includes(c.value) ? c.value : 'problem'; };
  const kindLine = () => (kindBox ? T('shell.about.kind.line', { kind: T('shell.about.kind.' + kind()) }) : '');
  const sizeWords = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

  async function text(o = {}) {   // o: { facts: [lines], steps: bool, earlier: bool (MW.1453: the kept sessions before, after this one) }
    const L = [];
    try {
      L.push('# ' + T('shell.about.log.h.facts'));
      for (const f of o.facts || []) L.push(f);
      L.push('Time: ' + new Date().toISOString().slice(0, 19) + 'Z');
      L.push('');
      L.push('# ' + T('shell.about.log.h.noted'));
      if (!ring.length) L.push(T('shell.about.log.empty'));
      for (const r of ring) L.push((r.t / 1000).toFixed(1).padStart(8) + '  ' + r.k + '  ' + r.msg + (r.k === 'step' ? '  ' + seconds(r.ms) : ''));
      try {
        const P = g.ccProblems;
        const csv = P && typeof P.csv === 'function' ? String(P.csv() || '') : '';
        if (csv.trim()) { L.push(''); L.push('# ' + T('shell.about.log.h.problems')); L.push(csv.trim()); }
      } catch (_) { /* no Problems list */ }
      if (o.steps) {
        try {
          const a = g.ccAssist;
          const p = a && typeof a.reportParts === 'function' ? a.reportParts({ what: '', steps: true, excerpt: false }).preview.steps : '';
          if (p && String(p).trim()) { L.push(''); L.push('# ' + T('shell.about.log.h.steps')); L.push(String(p).trim()); }
        } catch (_) { /* no steps */ }
      }
      try {
        const sl = g.cadcraftDesktop && g.cadcraftDesktop.startLog;
        const st = sl && typeof sl.text === 'function' ? await sl.text() : '';
        if (st && String(st).trim()) { L.push(''); L.push('# ' + T('shell.about.log.h.start')); L.push(String(st).trim()); }
      } catch (_) { /* not Studio */ }
      if (o.earlier) {
        try {
          const api = g.ccAboutLog;
          for (const s of api.sessions().filter((x) => !x.current)) {
            L.push(''); L.push('# ' + T('shell.about.log.h.earlier', { when: new Date(s.start).toLocaleString() }));
            for (const r of api.linesOf(s.id)) L.push((r.t / 1000).toFixed(1).padStart(8) + '  ' + r.kind + '  ' + r.msg + (r.ms != null ? '  ' + seconds(r.ms) : ''));
          }
        } catch (_) { /* no kept sessions */ }
      }
    } catch (_) { /* a partial log is still a log */ }
    return scrub(L.join('\n')) + '\n';
  }

  // ---------------------------------------------------------------- the dialog's boxes
  const logOn = dlg && dlg.querySelector('[data-about-log]'), copyOn = dlg && dlg.querySelector('[data-about-copy]');
  const wants = () => ({ log: !!(logOn && logOn.checked), copy: !!(copyOn && copyOn.checked && !copyOn.disabled) });
  const wantsZip = () => { const w = wants(); return w.log || w.copy; };
  const maxMb = () => { const n = Number(dlg && dlg.querySelector('[data-about-copy-box]') && dlg.querySelector('[data-about-copy-box]').dataset.maxMb); return n > 0 ? n : 20; };
  const share = () => ((dlg && dlg.querySelector('[data-about-copy-box]') && dlg.querySelector('[data-about-copy-box]').dataset.days) || '14');
  const facts = () => {
    const out = [], f = dlg ? dlg.querySelectorAll('[data-about-facts] dd') : [];
    const ver = dlg && dlg.querySelector('[data-about-version]'), ed = dlg && dlg.querySelector('[data-about-edition]');
    if (f && f[0]) out.push('App: ' + f[0].textContent.trim());
    if (ed) out.push('Edition: ' + ed.textContent.trim());
    if (ver) out.push('Version: ' + ver.textContent.trim());
    try { const c = g.ccAboutCapture && g.ccAboutCapture.where ? g.ccAboutCapture.where() : ''; if (c && c !== '-') out.push('Where: ' + c); } catch (_) {}
    out.push('Window: ' + g.innerWidth + 'x' + g.innerHeight);
    out.push('Language: ' + (g.navigator && g.navigator.language || ''));
    out.push('Browser: ' + String(g.navigator && g.navigator.userAgent || '').slice(0, 200));
    return out;
  };
  const stepsTicked = () => { const s = dlg && dlg.querySelector('[data-about-steps]'); return !!(s && s.checked && !s.closest('[hidden]')); };
  const logText = () => text({ facts: facts(), steps: stepsTicked() });
  // MW.1453: under Attach the activity log, "With the two sessions before" (unticked; shown only when an earlier session is kept)
  let beforeBox = null, beforeRow = null;
  const earlierTicked = () => !!(beforeBox && !beforeRow.hidden && !beforeBox.disabled && beforeBox.checked);
  const sentText = () => text({ facts: facts(), steps: stepsTicked(), earlier: earlierTicked() });   // what See what is sent shows and the zip holds
  function syncBefore() {
    if (!beforeBox) return;
    let has = false; try { has = g.ccAboutLog.sessions().length > 1; } catch (_) { has = false; }
    beforeRow.hidden = !has;
    beforeRow.style.display = has ? '' : 'none';   // .about-check is a flex box, which would win over [hidden]
    beforeBox.disabled = !logOn.checked;
    if (!has) beforeBox.checked = false;
  }
  const file = () => { const f = g.ccAboutFile; return f && typeof f.bytes === 'function' && typeof f.name === 'function' ? f : null; };

  function refresh() {
    if (!kindBox) return;
    const f = file(), info = dlg.querySelector('[data-about-copy-info]');
    let sz = null; try { sz = f && typeof f.size === 'function' ? f.size() : null; } catch (_) { sz = null; }
    let name = ''; try { name = f ? String(f.name() || '') : ''; } catch (_) { name = ''; }
    const lim = maxMb() * 1048576;
    if (!f || !name) { copyOn.checked = false; copyOn.disabled = true; info.textContent = T('shell.about.copy.none'); }
    else if (typeof sz === 'number' && sz > lim) { copyOn.checked = false; copyOn.disabled = true; info.textContent = T('shell.about.copy.big', { name, size: sizeWords(sz), max: maxMb() }); }
    else { copyOn.disabled = false; info.textContent = T('shell.about.copy.size', { name, size: typeof sz === 'number' ? '~' + sizeWords(sz) : '?' }).replace(' (?)', '') + ' ' + T('shell.about.copy.whole'); }
    syncBefore();
    g.dispatchEvent(new CustomEvent('cc-about-pack-change'));
  }
  if (kindBox) {   // the words: the language system when it has them, else the English kept above
    const set = (sel, k, v) => { const el = dlg.querySelector(sel); if (el) el.textContent = T(k, v); };
    set('[data-about-kind-title]', 'shell.about.kind.title');
    for (const k of KINDS) set('[data-about-kind-word="' + k + '"]', 'shell.about.kind.' + k);
    set('[data-about-log-label]', 'shell.about.log.label'); set('[data-about-log-sum]', 'shell.about.log.see'); set('[data-about-copy-label]', 'shell.about.copy.label');
    set('[data-about-pack-note]', 'shell.about.log.note', { days: share() });
  }
  if (kindBox) {
    const view = dlg.querySelector('[data-about-log-view]'), see = dlg.querySelector('[data-about-log-see]');
    beforeRow = document.createElement('label'); beforeRow.className = 'about-check about-log-before'; beforeRow.setAttribute('data-about-log-before-row', ''); beforeRow.hidden = true;
    beforeBox = document.createElement('input'); beforeBox.type = 'checkbox'; beforeBox.setAttribute('data-about-log-before', '');
    const word = document.createElement('span'); word.textContent = T('shell.about.log.before');
    beforeRow.append(beforeBox, word);
    logOn.closest('label').after(beforeRow);
    const fill = async () => { if (see.open) view.textContent = await sentText(); else view.textContent = ''; };
    beforeBox.addEventListener('change', () => { if (see.open) fill(); });
    see.addEventListener('toggle', fill);
    logOn.addEventListener('change', () => { syncBefore(); if (see.open) fill(); g.dispatchEvent(new CustomEvent('cc-about-pack-change')); });
    copyOn.addEventListener('change', () => g.dispatchEvent(new CustomEvent('cc-about-pack-change')));
    const steps = dlg.querySelector('[data-about-steps]'); if (steps) steps.addEventListener('change', () => { if (see.open) fill(); });
    new MutationObserver(() => { if (dlg.open) { refresh(); if (see.open) fill(); } else view.textContent = ''; }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
    refresh();
  }

  // ---------------------------------------------------------------- the one file of a report
  const dayStamp = () => new Date().toISOString().slice(0, 10);
  const enc = (s) => new TextEncoder().encode(s);
  async function toBytes(x) { if (x instanceof Uint8Array) return x; if (typeof x === 'string') return enc(x); if (x && typeof x.arrayBuffer === 'function') return new Uint8Array(await x.arrayBuffer()); if (x instanceof ArrayBuffer) return new Uint8Array(x); throw new Error('bytes'); }
  /** → { file, lines: [body lines], skipped: 'why' | '' }. picture: a File (PNG) or null; excerpt: a File (text) or null. Nothing ticked: the picture as it is. */
  async function pack({ picture = null, excerpt = null, app = '' } = {}) {
    const w = wants();
    if (!w.log && !w.copy) return { file: picture, lines: [], skipped: '', zipped: false };
    const entries = [], lines = [];
    let skipped = '';
    if (picture) entries.push({ name: 'picture.png', bytes: await toBytes(picture) });
    if (w.log) { entries.push({ name: 'activity-log.txt', bytes: enc(await sentText()) }); lines.push(T('shell.about.log.attached')); }
    if (excerpt) entries.push({ name: 'model-excerpt.txt', bytes: await toBytes(excerpt) });
    if (w.copy) {
      const f = file();
      try {
        const name = String(f.name()).replace(/[\\/]+/g, '_'), bytes = await toBytes(await f.bytes());
        if (bytes.length > maxMb() * 1048576) skipped = T('shell.about.copy.big', { name, size: sizeWords(bytes.length), max: maxMb() });
        else { let n = name; if (entries.some((e) => e.name === n)) n = 'copy-' + n; entries.push({ name: n, bytes }); lines.push(T('shell.about.copy.attached', { name, size: sizeWords(bytes.length) })); }
      } catch (_) { skipped = T('shell.about.copy.skipped', { why: T('shell.about.copy.failed') }); }
    }
    const zname = 'report-' + (String(app || (dlg && dlg.dataset.app) || 'app').replace(/[^a-z0-9-]/gi, '') || 'app') + '-' + dayStamp() + '.zip';
    const blob = new Blob([zip(entries)], { type: 'application/zip' });
    return { file: new File([blob], zname, { type: 'application/zip' }), lines, skipped, zipped: true };
  }

  g.ccAboutLog = { step, openStep, timed, touch, slowNext, seconds, size: sizeWords, SLOW_MS, note, problem, lines, watch, report: logText, scrub, ring: () => ring.slice(), text, kind, kindLine, wants, wantsZip, pack, zip, crc32, refresh, max: RING_MAX, word: T };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.ccAboutLog;
})();

/* SPDX-License-Identifier: Apache-2.0 */
/*
 * app-about.js — "About <app>" (core/components/app-about.inc): name, edition, version, link home, and "Report a problem" with
 * screenshots. Opens from any [data-about-open] button or window event 'cc-about-open' (the Help panel and the Vector Help menu
 * use these). The report is the /support form posted by script (the drawing is never reloaded); the site's own answer line
 * ("Done." / "Problem:") is shown in the dialog. Screenshots: choose, drag onto the box, or paste.
 * Browser editions served as static files (data-site on the help panel) cannot post a form: the dialog then links to the site.
 * ABT.2 (lab builds): app-about-capture.js adds the picture (capture, draw on it) and takes over the send through postIntake(), so every
 * report from a dev build goes through the one intake with its Follow link; released builds keep the paths above.
 */
const T = (k, v) => (window.ccShellT ? window.ccShellT(k, v) : k);
const dlg = document.querySelector('[data-about]');
if (dlg) {
  const $ = (s) => dlg.querySelector(s);
  const form = $('[data-about-form]'), status = $('[data-about-status]'), files = $('[data-about-files]'), thumbs = $('[data-about-thumbs]');
  const SITE = ((document.querySelector('[data-help-panel]') || { dataset: {} }).dataset.site || '').replace(/\/+$/, '');
  const MAX = 3, TYPES = ['image/png', 'image/jpeg'];
  let list = [], returnFocus = null, sending = false;

  // the logo mark: the app bar's own (one source for the brand)
  const mark = document.querySelector('.app-bar-mark');
  if (mark && $('[data-about-mark]')) $('[data-about-mark]').append(...[...mark.cloneNode(true).childNodes]);

  // edition: the page says (window.ccEdition, or #cc-edition's "edition"); the browser is "Web"
  const edition = () => {
    let e = window.ccEdition;
    try { if (!e) e = JSON.parse(document.getElementById('cc-edition')?.textContent || 'null')?.edition; } catch (_) {}
    e = String(e || 'web').toLowerCase();
    const k = 'shell.about.edition.' + (/studio|desktop/.test(e) ? 'studio' : /ios|ipad|iphone|android|mobile/.test(e) ? 'mobile' : 'web');
    return T(k);
  };
  const facts = () => ({ app: dlg.querySelector('[data-about-facts] dd')?.textContent.trim() || dlg.dataset.app, edition: edition(), version: $('[data-about-version]')?.textContent.trim() || '' });

  // 0.11 PERF.18 (studio-11 -> lead): inside Studio the About dialog shows how the last start went (cadcraftDesktop.startLog.summary(): totalMs, windowBuiltMs and the two
  // budget flags) as one line with Copy / Save of startLog.text(), the words of Studio's own Settings. Outside Studio there is no startLog: nothing is added.
  (async () => {
    const log = window.cadcraftDesktop && window.cadcraftDesktop.startLog;
    const host = dlg.querySelector('[data-about-facts]');
    if (!log || typeof log.summary !== 'function' || !host) return;
    let s = null; try { s = await log.summary(); } catch (_) { s = null; }
    if (!s || typeof s.totalMs !== 'number') return;
    const sec = (ms) => (ms / 1000).toLocaleString(document.documentElement.lang || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const words = typeof s.windowBuiltMs === 'number' ? T('shell.about.start.total', { total: sec(s.totalMs), window: sec(s.windowBuiltMs) }) : T('shell.about.start.total.only', { total: sec(s.totalMs) });
    const good = s.windowWithinBudget === null || s.usableWithinBudget === null ? null : !!(s.windowWithinBudget && s.usableWithinBudget);
    const verdict = good === null ? T('shell.about.start.partial') : good ? T('shell.about.start.ok') : T('shell.about.start.slow');
    const box = document.createElement('div'); box.setAttribute('data-about-start', '');
    const p = document.createElement('p'); p.className = 'shell-hint-text'; p.textContent = T('shell.about.start') + ': ' + words + ' (' + verdict + ')';
    const note = document.createElement('p'); note.className = 'shell-hint-text'; note.hidden = true; note.setAttribute('role', 'status');
    const btn = (key, how) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-line btn-sm-cc'; b.textContent = T(key); b.addEventListener('click', () => out(how)); return b; };
    const out = async (how) => {
      let text = ''; try { text = await log.text(); } catch (_) { text = ''; }
      const say = (k) => { note.hidden = false; note.textContent = T(k); };
      if (!text) return say('shell.about.start.empty');
      if (how === 'copy') { try { await navigator.clipboard.writeText(text); say('shell.about.start.copied'); } catch (_) { say('shell.about.start.failed'); } return; }
      try { const p = await window.cadcraftDesktop.saveDialog({ defaultPath: 'startup.log', title: T('shell.about.start.save'), filters: [{ name: 'Log', extensions: ['log', 'txt'] }] }); if (p) { await window.cadcraftDesktop.writeFile(p, new TextEncoder().encode(text)); say('shell.about.start.saved'); } } catch (_) { say('shell.about.start.failed'); }
    };
    box.append(p, btn('shell.about.start.copy', 'copy'));
    if (typeof window.cadcraftDesktop.saveDialog === 'function') box.append(btn('shell.about.start.save', 'save'));
    box.append(note); host.after(box);
  })();

  // FX.982 (Studio on a computer with no separate graphics card: slow pointer over the drawing): the drawing app says how it paints (window.ccDrawingMethod, set by the
  // view: the graphics card, or the plain canvas and why) and About shows it with a "Safe graphics" switch that makes the plain canvas draw at once (glpaint.js safeGraphics).
  // Apps with no such view set nothing: no line. The same word goes into Studio's start-up log ("drawing: ...").
  // the words are English defaults until the shell word list carries them (a lab-only string never goes into lang/shell/en.json: use-check)
  const DW = { 'shell.about.drawing': 'Drawing', 'shell.about.drawing.card': 'graphics card', 'shell.about.drawing.canvas': 'plain canvas (this browser or computer gives no graphics card drawing)', 'shell.about.drawing.canvas-failed': 'plain canvas (the graphics card drawing failed or was lost)', 'shell.about.drawing.canvas-safe': 'plain canvas (Safe graphics is on)', 'shell.about.drawing.canvas-software': 'plain canvas (the computer only has software graphics)', 'shell.about.drawing.safe': 'Safe graphics for 2D drawing', 'shell.about.drawing.safe.hint': 'Draw with the plain canvas instead of the graphics card. Try it if the pointer is slow or lines vanish over the drawing; it takes effect at once.' };
  const DT = (k) => { const v = T(k); return v && v !== k ? v : DW[k]; };
  const drawBox = document.createElement('div'); drawBox.setAttribute('data-about-drawing', ''); drawBox.hidden = true;
  const drawLine = document.createElement('p'); drawLine.className = 'shell-hint-text';
  const safeLab = document.createElement('label'); safeLab.className = 'shell-hint-text'; const safeBox = document.createElement('input'); safeBox.type = 'checkbox'; safeBox.setAttribute('data-about-safe-graphics', '');
  const safeTxt = document.createElement('span'); safeLab.append(safeBox, document.createTextNode(' '), safeTxt);
  drawBox.append(drawLine, safeLab);
  const drawHost = dlg.querySelector('[data-about-facts]'); if (drawHost) drawHost.after(drawBox);
  const showDrawing = () => {
    const m = window.ccDrawingMethod;
    drawBox.hidden = !m;
    if (!m) return;
    drawLine.textContent = DT('shell.about.drawing') + ': ' + DT('shell.about.drawing.' + m);
    safeTxt.textContent = DT('shell.about.drawing.safe');
    safeLab.title = DT('shell.about.drawing.safe.hint');
    safeBox.checked = m === 'canvas-safe';
  };
  safeBox.addEventListener('change', () => { try { window.ccSetSafeGraphics?.(safeBox.checked); } catch (_) {} });   // the line follows the 'cc-drawing-method' event the view sends once it draws again
  window.addEventListener('cc-drawing-method', showDrawing);

  // Beta Rewards (owner 2026-12-06): "Report a Beta Rewards bug" opens getcadcraft.com/beta-report with this build's state in the address fragment (never sent to a
  // server by the browser; the page's script reads it), and "Copy report details" copies the same state as text to paste there. The state is the app, the version,
  // the BETA tag, the build fingerprint (a hash of the shipped code, from the build tool; empty until it supplies one), the edition, browser, language and window size.
  // Never the drawing. The site checks the fingerprint against the list each release publishes: a triage flag, not proof.
  (() => {
    const box = dlg.querySelector('[data-about-beta]');
    if (!box) return;
    const note = box.querySelector('[data-about-beta-note]');
    const rawEdition = () => {
      let e = window.ccEdition;
      try { if (!e) e = JSON.parse(document.getElementById('cc-edition')?.textContent || 'null')?.edition; } catch (_) {}
      return String(e || 'web').toLowerCase().slice(0, 40);
    };
    const state = () => ({
      app: dlg.dataset.app || '', version: (box.dataset.version || '').slice(0, 40), beta: box.dataset.beta === '1', fingerprint: box.dataset.fingerprint || '',
      edition: rawEdition(), platform: (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '', browser: (navigator.userAgent || '').slice(0, 200),
      language: navigator.language || '', screen: window.innerWidth + 'x' + window.innerHeight, sent: new Date().toISOString().slice(0, 19) + 'Z',
    });
    const say = (k) => { note.hidden = false; note.textContent = T(k); };
    box.querySelector('[data-about-beta-report]').addEventListener('click', () => {
      const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(state())))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      window.open((SITE || '') + '/beta-report#state=' + b64, '_blank', 'noopener');
    });
    box.querySelector('[data-about-beta-copy]').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText('CADCRAFT-REPORT-INFO ' + JSON.stringify(state())); say('shell.about.beta.copied'); } catch (_) { say('shell.about.beta.failed'); }
    });
  })();

  if (SITE) {   // static edition: links reach the site; no form
    for (const a of dlg.querySelectorAll('[data-about-site]')) { const h = a.getAttribute('href') || '/'; if (h.startsWith('/')) a.setAttribute('href', SITE + h); }   // a packed edition already names the site in full (devshell/render.php): adding it again doubled the address
    form.hidden = true; $('[data-about-offline]').hidden = false;
  }

  const say = (msg, bad) => { status.hidden = !msg; status.textContent = msg || ''; status.dataset.state = bad ? 'error' : 'ok'; if (followed) followed.hidden = true; };

  // BK.148 (lab builds): the report written from this window's history (window.ccAssist, app-ai-assist.js): the steps the person took, the
  // version, and a model excerpt only when they tick it. Such a report goes through the one intake (/api/suggest), where they can follow it.
  const assistBox = $('[data-about-assist]'), stepsOn = $('[data-about-steps]'), excerptOn = $('[data-about-excerpt]'), followed = $('[data-about-followed]');
  const assist = () => (assistBox && window.ccAssist && typeof window.ccAssist.reportParts === 'function' ? window.ccAssist : null);
  const wantsAssist = () => !!assist() && ((stepsOn && stepsOn.checked) || (excerptOn && excerptOn.checked));
  function preview() {
    const a = assist();
    if (assistBox) assistBox.hidden = !a;
    if (!a) return;
    const p = a.reportParts({ what: '', steps: true, excerpt: false }).preview;
    const sv = $('[data-about-steps-view]'), ev = $('[data-about-excerpt-view]');
    if (sv) sv.textContent = p.steps;
    if (ev) ev.textContent = p.excerpt;
  }
  async function postIntake({ title, body, file }) {   // ABT.2: the one poster for the intake (the assistant's report, and the capture module's in lab builds)
    const fd = new FormData();
    for (const name of ['_csrf', 'website']) { const el = form.querySelector('[name="' + name + '"]'); if (el) fd.set(name, el.value); }
    fd.set('form_id', 'sg'); fd.set('return', '/suggest'); fd.set('confirm_new', '1');
    const kl = window.ccAboutLog && window.ccAboutLog.kindLine ? window.ccAboutLog.kindLine() : '';   // MW.1212 (lab builds): "Kind: A problem" is the body's first line, for every sender
    fd.set('tool_name', title); fd.set('why', kl ? kl + '\n\n' + body : body); fd.set('email', form.email.value.trim()); fd.set('app', dlg.dataset.app || '');
    if (file) { fd.set('share_file', file, file.name); fd.set('share_days', '14'); fd.set('share_agree', '1'); }   // ticked (or a picture added) = the consent the box states
    const r = await fetch('/api/suggest', { method: 'POST', body: fd, credentials: 'same-origin' });
    const url = new URL(r.url, location.href);
    if (r.redirected && url.pathname === '/suggest-sent') return { ok: true, url: url.pathname + url.search };   // the intake sends people there only once the submission is saved
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    return { ok: false, message: doc.querySelector('.field-error, .flash p')?.textContent.trim() || '' };
  }
  async function sendToIntake(text) {
    const parts = assist().reportParts({ what: text, steps: !!(stepsOn && stepsOn.checked), excerpt: !!(excerptOn && excerptOn.checked) });
    return postIntake({ title: parts.title, body: parts.body, file: parts.file });
  }
  const sentToIntake = (res) => {   // the dialog after a good send through the intake: the Follow link, the boxes cleared
    say(T('shell.about.assist.sent') + (res.note ? ' ' + res.note : ''));
    if (followed) { followed.querySelector('[data-about-follow]').setAttribute('href', res.url); followed.hidden = false; }
    list = []; sync(); $('[data-about-text]').value = '';
  };
  const draw = () => {
    thumbs.replaceChildren(...list.map((f, i) => {
      const li = document.createElement('li'), img = document.createElement('img'), b = document.createElement('button');
      img.alt = f.name; img.src = URL.createObjectURL(f); img.onload = () => URL.revokeObjectURL(img.src);
      b.type = 'button'; b.className = 'about-x shell-x'; b.setAttribute('aria-label', T('shell.about.shots.remove', { name: f.name })); b.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
      b.onclick = () => { list.splice(i, 1); sync(); };
      li.append(img, b); return li;
    }));
  };
  function sync() {   // the file input carries exactly the chosen list
    if (!files) return;
    const dt = new DataTransfer(); for (const f of list) dt.items.add(f); files.files = dt.files; draw();
  }
  function take(fs) {
    for (const f of fs) {
      if (!TYPES.includes(f.type)) { say(T('shell.about.shots.type'), true); continue; }
      if (list.length >= MAX) { say(T('shell.about.shots.max', { n: MAX }), true); break; }
      list.push(f.name ? f : new File([f], 'screenshot-' + (list.length + 1) + (f.type === 'image/jpeg' ? '.jpg' : '.png'), { type: f.type }));
    }
    sync();
  }
  files?.addEventListener('change', () => { const fs = [...files.files]; list = []; say(''); take(fs); });
  const drop = $('[data-about-drop]');
  drop?.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop?.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop?.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); say(''); take([...e.dataTransfer.files]); });
  dlg.addEventListener('paste', (e) => { const fs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/')); if (fs.length) { e.preventDefault(); say(''); take(fs); } });

  // send: the visible text + the facts become the message (the /support form's one "message" field). The form is posted by script (the
  // same /api/contact the support page posts to), the redirect is followed and the site's own answer line is shown here: the drawing
  // is never reloaded, and no frame is needed (PartCraft's isolated page refuses frames).
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    const text = $('[data-about-text]').value.trim();
    // Say and mark only what is missing (owner 2026-12-12: the line used to ask for all three when the name and email were already there). All three missing keeps the
    // old sentence; the other lines are English stand-ins that a language file can override (no new key in lang/shell/en.json for a lab-only change).
    const fields = [['name', form.name, 'your name'], ['email', form.email, 'your email'], ['what', $('[data-about-text]'), 'what happened']];
    for (const [, el] of fields) el.removeAttribute('aria-invalid');
    const lacking = fields.filter(([, el]) => !el.value.trim());
    if (lacking.length) {
      for (const [, el] of lacking) { el.setAttribute('aria-invalid', 'true'); el.addEventListener('input', () => el.removeAttribute('aria-invalid'), { once: true }); }
      const words = lacking.map(([k, , w]) => { const r = window.ccShellT ? window.ccShellT('shell.about.need.' + k) : null; return r && r !== 'shell.about.need.' + k ? r : w; });
      const msg = lacking.length === fields.length ? T('shell.about.need') : 'Add ' + (words.length > 1 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words[0]) + '.';
      say(msg, true);
      lacking[0][1].focus();
      return;
    }
    const cap = window.ccAboutCapture;   // ABT.2 (lab builds, app-about-capture.js): every report through the one intake, with the picture as its file
    if (cap && typeof cap.send === 'function' && cap.wants()) {
      sending = true; $('[data-about-send]').disabled = true; say(T('shell.about.sending'));
      let res = { ok: false, message: '' };
      try { res = await cap.send({ text, assist: assist(), steps: !!(stepsOn && stepsOn.checked), excerpt: !!(excerptOn && excerptOn.checked), facts: facts(), post: postIntake }); } catch (_) { /* offline: the failed line below */ }
      sending = false; $('[data-about-send]').disabled = false;
      if (res && res.ok) sentToIntake(res); else say((res && res.message) || T('shell.about.failed'), true);
      return;
    }
    if (wantsAssist()) {
      sending = true; $('[data-about-send]').disabled = true; say(T('shell.about.sending'));
      let res = { ok: false, message: '' };
      try { res = await sendToIntake(text); } catch (_) { /* offline: the failed line below */ }
      sending = false; $('[data-about-send]').disabled = false;
      if (res.ok) sentToIntake(res); else say(res.message || T('shell.about.failed'), true);
      return;
    }
    const f = facts();
    $('[data-about-message]').value = text + '\n\n— ' + T('shell.about.diag') + '\n' + f.app + ' · ' + f.edition + ' · ' + f.version + '\n' + navigator.userAgent;
    sending = true; $('[data-about-send]').disabled = true; say(T('shell.about.sending'));
    let msg = '', bad = true;
    try {
      const r = await fetch(form.action, { method: 'POST', body: new FormData(form), credentials: 'same-origin' });
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      msg = doc.querySelector('#contact .flash p, .flash p')?.textContent.trim() || '';
      bad = !doc.querySelector('.flash-success');
    } catch (_) { /* offline: the failed line below */ }
    sending = false; $('[data-about-send]').disabled = false;
    say(msg || T('shell.about.failed'), bad || !msg);
    if (!bad && msg) { list = []; sync(); $('[data-about-text]').value = ''; }
  });

  // (not named `open`: a function declared in this block lands on window and replaced window.open, so every pop-out in every app opened About)
  function openAbout(opts) {   // opts (BK.124, BK.148): { text } = a draft for the What happened box (the Ask box, an assistant's problem_report)
    const draft = opts && typeof opts === 'object' && typeof opts.text === 'string' ? opts.text.slice(0, 4200) : '';
    if (dlg.open) { if (draft) $('[data-about-text]').value = draft; return; }
    returnFocus = document.activeElement;
    $('[data-about-edition]').textContent = edition(); say(''); showDrawing();
    if (draft) $('[data-about-text]').value = draft;
    try { preview(); } catch (e) { console.warn('About: the steps preview failed', e); }   // s-2844: a failing preview never keeps the report form from opening
    dlg.showModal(); (dlg.querySelector('[data-about-text]') || dlg).focus?.({ preventScroll: true });
  }
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => { try { returnFocus?.focus({ preventScroll: true }); } catch (_) {} });
  dlg.addEventListener('keydown', (e) => e.stopPropagation());   // typing here never reaches the app's keys
  dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-about-close]')) close(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-about-open]'); if (b) { e.preventDefault(); openAbout(); } });
  window.addEventListener('cc-about-open', openAbout);
  window.cadcraftAbout = { open: openAbout, close, postIntake };
}

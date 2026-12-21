/* SPDX-License-Identifier: Apache-2.0 */
/*
 * app-about-capture.js — ABT.2 (lab builds; suggestion #2398): the picture that goes with a report from About <app> › Report a problem.
 * Loaded by app-shell.inc for dev builds only, after app-about.js; it does nothing unless the dialog carries [data-about-capture]
 * (app-about.inc prints that block for dev builds only), so released builds and static editions are untouched.
 *
 *   Capture this window   the browser's own screen share of this tab (getDisplayMedia, preferCurrentTab); the dialog hides for the shot
 *   Capture the drawing   every visible <canvas> outside the dialog, composed at its place on the page (the UI around them is not in it)
 *   Choose / drop / paste a picture (PNG, JPEG, WebP, GIF); a picture over 4096 px on a side is scaled down
 *   The editor: Arrow, Box, Circle, Pen, Text, Crop; four colours; Undo; Clear; Remove the picture. Shapes are kept in picture pixels and baked on send.
 *   Send: every report from this dialog goes through the one intake (POST /api/suggest via window.cadcraftAbout.postIntake) with the picture as its
 *   one file (RevitShare, 14 days). With the assistant's history (window.ccAssist) the title, body and steps come from reportParts; the body gains
 *   "Where in the app" (workspace, layout, tool, tab) and the system. One file per report: with a picture, the model excerpt box is ticked off and
 *   disabled (its hint says why).
 *
 *   window.ccAboutCapture = { wants(), send(ctx), picture(), setPicture(source), reset(), state() }   app-about.js's submit handler calls wants()/send()
 */
(() => {
  const dlg = document.querySelector('[data-about]');
  const box = dlg && dlg.querySelector('[data-about-capture]');
  if (!dlg || !box) return;
  const EN = {
    'shell.about.cap.window.no': 'This browser cannot capture the window. Capture the drawing, or paste a screenshot.',
    'shell.about.cap.window.denied': 'The capture was canceled. Capture the drawing, or paste a screenshot.',
    'shell.about.cap.window.failed': 'The window could not be captured. Capture the drawing, or paste a screenshot.',
    'shell.about.cap.drawing.none': 'There is no drawing to capture in this window.',
    'shell.about.cap.type': 'The picture must be a PNG, JPEG, WebP or GIF image.',
    'shell.about.cap.bad': 'That picture could not be read.',
    'shell.about.cap.ready': 'The picture goes with the report ({w} × {h}).',
    'shell.about.cap.text.hint': 'Type, then press Enter',
    'shell.about.cap.excerpt.off': 'One file goes with a report: the picture. Remove it to send the model excerpt instead.',
    'shell.about.cap.where': 'Where in the app',
    'shell.about.cap.system': 'System',
    'shell.about.cap.picture': 'Picture',
    'shell.about.cap.picture.yes': 'attached ({w} × {h} PNG, drawn on: {n})',
    'shell.about.cap.picture.no': 'none',
    'shell.about.diag': 'Sent from About',
  };
  const T = (k, v) => { let s = window.ccShellT ? window.ccShellT(k, v) : null; if (!s || s === k) s = EN[k] || k; return s.replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? String(v[n]) : m)); };
  const $ = (s) => box.querySelector(s);
  const note = dlg.querySelector('[data-about-status]');
  const say = (msg, bad) => { if (!note) return; note.hidden = !msg; note.textContent = msg || ''; note.dataset.state = bad ? 'error' : 'ok'; };
  const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const MAX_SIDE = 4096;
  const COLOURS = ['#e3342f', '#f5b400', '#1b6fd0', '#111111'];

  // ---------------------------------------------------------------- the editor's state
  const cv = $('[data-about-cap-canvas]'), wrap = $('[data-about-cap-stage]'), editor = $('[data-about-cap-editor]'), ready = $('[data-about-cap-ready]');
  const ctx = cv.getContext('2d');
  let base = null;            // HTMLCanvasElement at the picture's size (never bigger than MAX_SIDE on a side)
  let shapes = [];            // in picture pixels: {t:'arrow'|'rect'|'ellipse'|'pen'|'text', c, ...}
  let undo = [];              // snapshots {shapes, base?}
  let tool = 'arrow', colour = COLOURS[0];
  let drag = null;            // the shape being drawn, or {t:'crop', ...}
  let textBox = null;         // the <input> for the Text tool
  const lw = () => Math.max(3, Math.round(Math.min(base.width, base.height) / 250));
  const fontPx = () => Math.max(16, Math.round(Math.min(base.width, base.height) / 40));

  function toImage(c) {   // a frozen copy of a canvas (so Undo after a crop has the earlier picture)
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o;
  }
  function fit(w, h) { const s = Math.min(1, MAX_SIDE / Math.max(w, h)); return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), s }; }
  function setBase(source, w, h) {   // source: canvas, image, video or ImageBitmap; w/h its natural size
    const f = fit(w, h);
    const o = document.createElement('canvas'); o.width = f.w; o.height = f.h;
    o.getContext('2d').drawImage(source, 0, 0, w, h, 0, 0, f.w, f.h);
    base = o; shapes = []; undo = []; drag = null; killText();
    show(); render();
    say(T('shell.about.cap.ready', { w: f.w, h: f.h }));
  }
  let shown = false;
  function show() {
    const has = !!base;
    editor.hidden = !has; dlg.classList.toggle('about-dialog--wide', has);
    // 0.13 (shell-13 run): the editor sits at the bottom of a tall dialog; on a 950 px window the picture started off screen, so a new picture scrolls the tools and the picture into view
    if (has && !shown) requestAnimationFrame(() => { try { editor.scrollIntoView({ block: 'start' }); } catch (_) { /* no scroll */ } });
    shown = has;
    for (const b of box.querySelectorAll('[data-about-cap-undo], [data-about-cap-clear]')) b.disabled = !has || (b.hasAttribute('data-about-cap-undo') ? !undo.length : !shapes.length);
    excerptGate(has);
    if (ready) ready.hidden = !has;
  }
  function excerptGate(has) {   // one file per report: the picture wins; the excerpt box says why
    const ex = dlg.querySelector('[data-about-excerpt]'), hint = $('[data-about-cap-excerpt-off]');
    const L = window.ccAboutLog; if (L && L.wantsZip && L.wantsZip()) has = false;   // MW.1212: a zip holds the picture and the excerpt both
    if (ex) { if (has) { ex.checked = false; ex.disabled = true; } else ex.disabled = false; }
    if (hint) hint.hidden = !(has && ex);
  }
  function drawShape(g, s, scale = 1) {
    g.save(); g.strokeStyle = s.c; g.fillStyle = s.c; g.lineWidth = lw() * scale; g.lineCap = 'round'; g.lineJoin = 'round';
    const x1 = s.x1 * scale, y1 = s.y1 * scale, x2 = s.x2 * scale, y2 = s.y2 * scale;
    if (s.t === 'arrow') {
      const ang = Math.atan2(y2 - y1, x2 - x1), head = Math.max(10, lw() * 4) * scale;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
      g.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6)); g.closePath(); g.fill();
    } else if (s.t === 'rect') {
      g.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    } else if (s.t === 'ellipse') {
      g.beginPath(); g.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2); g.stroke();
    } else if (s.t === 'pen') {
      g.beginPath(); s.pts.forEach(([x, y], i) => (i ? g.lineTo(x * scale, y * scale) : g.moveTo(x * scale, y * scale))); g.stroke();
    } else if (s.t === 'text') {
      g.font = '600 ' + Math.round(fontPx() * scale) + 'px system-ui, sans-serif'; g.textBaseline = 'top';
      g.lineWidth = Math.max(2, lw() * scale * 0.8); g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(s.text, x1, y1); g.fillText(s.text, x1, y1);
    } else if (s.t === 'crop') {
      g.setLineDash([8 * scale, 6 * scale]); g.lineWidth = Math.max(1, 2 * scale); g.strokeStyle = '#fff'; g.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
      g.lineDashOffset = 7 * scale; g.strokeStyle = '#000'; g.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    }
    g.restore();
  }
  function paint(g, withDrag) {   // the picture and its shapes onto g at 1:1
    g.drawImage(base, 0, 0);
    for (const s of shapes) drawShape(g, s);
    if (withDrag && drag) drawShape(g, drag);
  }
  function render() {
    if (!base) { cv.width = cv.height = 1; return; }
    if (cv.width !== base.width || cv.height !== base.height) { cv.width = base.width; cv.height = base.height; }
    paint(ctx, true);
  }
  function snapshot(withBase) { undo.push({ shapes: shapes.slice(), base: withBase ? toImage(base) : null }); if (undo.length > 60) undo.shift(); }

  // ---------------------------------------------------------------- pointer work on the canvas (picture pixels)
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) * cv.width / r.width), y: Math.round((e.clientY - r.top) * cv.height / r.height) }; };
  cv.addEventListener('pointerdown', (e) => {
    if (!base || e.button !== 0) return;
    e.preventDefault(); killText();
    const p = pos(e);
    if (tool === 'text') { openText(e, p); return; }
    drag = tool === 'pen' ? { t: 'pen', c: colour, pts: [[p.x, p.y]], x1: p.x, y1: p.y, x2: p.x, y2: p.y }
      : { t: tool === 'box' ? 'rect' : tool === 'circle' ? 'ellipse' : tool, c: colour, x1: p.x, y1: p.y, x2: p.x, y2: p.y };
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    render();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = pos(e);
    if (drag.t === 'pen') { const l = drag.pts[drag.pts.length - 1]; if (Math.abs(l[0] - p.x) + Math.abs(l[1] - p.y) >= 2) drag.pts.push([p.x, p.y]); }
    drag.x2 = p.x; drag.y2 = p.y; render();
  });
  const finish = (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    try { cv.releasePointerCapture(e.pointerId); } catch (_) {}
    const w = Math.abs(d.x2 - d.x1), h = Math.abs(d.y2 - d.y1);
    if (d.t === 'crop') {
      if (w >= 10 && h >= 10) {
        snapshot(true);
        const o = document.createElement('canvas'); o.width = w; o.height = h;
        const full = document.createElement('canvas'); full.width = base.width; full.height = base.height; paint(full.getContext('2d'), false);
        o.getContext('2d').drawImage(full, Math.min(d.x1, d.x2), Math.min(d.y1, d.y2), w, h, 0, 0, w, h);
        base = o; shapes = [];
        say(T('shell.about.cap.ready', { w, h }));
      }
    } else if (d.t === 'pen' ? d.pts.length > 1 : (w >= 3 || h >= 3)) { snapshot(false); shapes.push(d); }
    show(); render();
  };
  cv.addEventListener('pointerup', finish); cv.addEventListener('pointercancel', finish);
  cv.addEventListener('contextmenu', (e) => e.preventDefault());

  // the Text tool: an input over the click point; Enter keeps the words, Escape or an empty blur drops them
  function openText(e, p) {
    const r = cv.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
    const inp = document.createElement('input'); inp.type = 'text'; inp.className = 'about-cap-text'; inp.maxLength = 120; inp.placeholder = T('shell.about.cap.text.hint');
    inp.style.left = (e.clientX - wr.left) + 'px'; inp.style.top = (e.clientY - wr.top) + 'px'; inp.style.color = colour;
    inp.style.fontSize = Math.max(12, fontPx() * r.width / cv.width) + 'px';
    const keep = () => { if (textBox !== inp) return; const t = inp.value.trim(); if (t) { snapshot(false); shapes.push({ t: 'text', c: colour, x1: p.x, y1: p.y, x2: p.x, y2: p.y, text: t }); } killText(); show(); render(); };   // (the blur a removal fires finds textBox already cleared)
    inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); keep(); } else if (ev.key === 'Escape') { ev.preventDefault(); killText(); } });
    inp.addEventListener('blur', keep);
    wrap.append(inp); textBox = inp; inp.focus();
  }
  function killText() { if (textBox) { const t = textBox; textBox = null; t.remove(); } }

  // ---------------------------------------------------------------- tools, colours, undo, clear, remove
  box.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-about-cap-tool]');
    if (tb) { tool = tb.dataset.aboutCapTool; for (const b of box.querySelectorAll('[data-about-cap-tool]')) b.setAttribute('aria-pressed', b === tb ? 'true' : 'false'); cv.dataset.tool = tool; killText(); return; }
    const cb = e.target.closest('[data-about-cap-colour]');
    if (cb) { colour = cb.dataset.aboutCapColour; for (const b of box.querySelectorAll('[data-about-cap-colour]')) b.setAttribute('aria-pressed', b === cb ? 'true' : 'false'); return; }
    if (e.target.closest('[data-about-cap-undo]')) { const s = undo.pop(); if (s) { shapes = s.shapes; if (s.base) base = s.base; } killText(); show(); render(); return; }
    if (e.target.closest('[data-about-cap-clear]')) { if (shapes.length) { snapshot(false); shapes = []; } killText(); show(); render(); return; }
    if (e.target.closest('[data-about-cap-remove]')) { reset(); say(''); return; }
    if (e.target.closest('[data-about-cap-window]')) { captureWindow(); return; }
    if (e.target.closest('[data-about-cap-drawing]')) { captureDrawing(); }
  });
  (() => {   // the colour buttons from the list above (one source for the swatches)
    const host = $('[data-about-cap-colours]'); if (!host) return;
    COLOURS.forEach((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'about-cap-swatch'; b.dataset.aboutCapColour = c; b.style.background = c; b.setAttribute('aria-pressed', i ? 'false' : 'true'); b.setAttribute('aria-label', c); b.title = c; host.append(b); });
  })();
  function reset() { base = null; shapes = []; undo = []; drag = null; killText(); show(); render(); }

  // ---------------------------------------------------------------- picture sources
  function takeFile(f) {
    if (!f || !TYPES.includes(f.type)) { say(T('shell.about.cap.type'), true); return; }
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { try { setBase(img, img.naturalWidth, img.naturalHeight); } catch (_) { say(T('shell.about.cap.bad'), true); } URL.revokeObjectURL(url); };
    img.onerror = () => { URL.revokeObjectURL(url); say(T('shell.about.cap.bad'), true); };
    img.src = url;
  }
  const files = $('[data-about-cap-files]');
  files?.addEventListener('change', () => { const f = files.files && files.files[0]; files.value = ''; if (f) takeFile(f); });
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); });
  box.addEventListener('dragleave', () => box.classList.remove('over'));
  box.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); box.classList.remove('over'); const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); if (f) takeFile(f); });
  dlg.addEventListener('paste', (e) => {   // before app-about.js's own paste handler (capture phase): the picture lands in the editor
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (!f) return;
    e.preventDefault(); e.stopImmediatePropagation(); takeFile(f);
  }, true);

  const frames = (n) => new Promise((r) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : r()); step(); });
  async function captureWindow() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') { say(T('shell.about.cap.window.no'), true); return; }
    const btn = $('[data-about-cap-window]'); if (btn) btn.disabled = true;
    const wasOpen = dlg.open; if (wasOpen) dlg.close();   // the dialog is not in the shot
    await frames(2);
    let stream = null, err = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'exclude', systemAudio: 'exclude' });
      const v = document.createElement('video'); v.srcObject = stream; v.muted = true; v.playsInline = true;
      await v.play();
      // A tab capture is damage-driven: on a page that is not repainting (BimCraft before anything moves) no frame may ever arrive, and waiting for
      // one for ever left the dialog shut with the button dead. So the wait has a limit, and a 1px flicker asks the page for a fresh frame.
      const nudge = document.createElement('div'); nudge.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:2147483647';
      document.body.append(nudge); let on = true; const tick = setInterval(() => { on = !on; nudge.style.background = on ? 'rgba(0,0,0,.01)' : 'rgba(255,255,255,.01)'; }, 40);
      try {
        await new Promise((r) => { const to = setTimeout(r, 4000); const done = () => { clearTimeout(to); r(); };
          if (typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback(done); else setTimeout(done, 250); });
      } finally { clearInterval(tick); nudge.remove(); }
      await frames(2);
      const w = v.videoWidth, h = v.videoHeight;
      if (!w || !h) throw new Error('empty');
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, 0, 0);
      setBase(c, w, h);
    } catch (e) { err = e; }
    if (stream) for (const t of stream.getTracks()) { try { t.stop(); } catch (_) {} }
    if (btn) btn.disabled = false;
    if (wasOpen && !dlg.open) { try { (window.cadcraftAbout && window.cadcraftAbout.open ? window.cadcraftAbout.open() : dlg.showModal()); } catch (_) {} }
    if (err) say(T(err && err.name === 'NotAllowedError' ? 'shell.about.cap.window.denied' : 'shell.about.cap.window.failed'), true);
  }
  function bgColour(el) {   // the first painted background behind the canvases
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor; if (c && c !== 'transparent' && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)/.test(c)) return c;
    }
    const b = getComputedStyle(document.body).backgroundColor; return b && b !== 'transparent' && !/,\s*0\)$/.test(b) ? b : '#ffffff';
  }
  function captureDrawing() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const cs = [...document.querySelectorAll('canvas')].filter((c) => !dlg.contains(c)).map((c) => ({ c, r: c.getBoundingClientRect() }))
      .filter(({ c, r }) => r.width >= 8 && r.height >= 8 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh && getComputedStyle(c).visibility !== 'hidden' && getComputedStyle(c).display !== 'none');
    if (!cs.length) { say(T('shell.about.cap.drawing.none'), true); return; }
    const x0 = Math.max(0, Math.min(...cs.map((x) => x.r.left))), y0 = Math.max(0, Math.min(...cs.map((x) => x.r.top)));
    const x1 = Math.min(vw, Math.max(...cs.map((x) => x.r.right))), y1 = Math.min(vh, Math.max(...cs.map((x) => x.r.bottom)));
    const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
    const dpr = Math.min(2, window.devicePixelRatio || 1), s = Math.min(dpr, MAX_SIDE / Math.max(cw, ch));
    const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(cw * s)); o.height = Math.max(1, Math.round(ch * s));
    const g = o.getContext('2d'); g.fillStyle = bgColour(cs[0].c); g.fillRect(0, 0, o.width, o.height); g.scale(s, s);
    let drawn = 0;
    for (const { c, r } of cs) { try { g.drawImage(c, r.left - x0, r.top - y0, r.width, r.height); drawn++; } catch (_) { /* a tainted or lost canvas: skipped */ } }
    if (!drawn) { say(T('shell.about.cap.drawing.none'), true); return; }
    setBase(o, o.width, o.height);
  }

  // ---------------------------------------------------------------- the report
  function where() {   // workspace, layout, tool, tab: what the app says, else what the page shows
    const bits = [];
    try { const c = window.ccAssist && typeof window.ccAssist.context === 'function' ? window.ccAssist.context() : null;
      if (c) { if (c.workspace) bits.push(String(c.workspace)); if (c.tool) bits.push('tool: ' + c.tool); if (c.stage) bits.push('stage: ' + c.stage); } } catch (_) {}
    const main = document.querySelector('main[data-ws-layout]'); if (main) bits.push('layout: ' + main.dataset.wsLayout);
    const lbl = document.querySelector('[data-ws-layout-label]'); if (lbl && lbl.textContent.trim()) bits.push(lbl.textContent.trim());
    const tab = document.querySelector('[role="tab"][aria-selected="true"]'); if (tab && tab.textContent.trim()) bits.push('tab: ' + tab.textContent.trim());
    return [...new Set(bits.map((b) => b.replace(/\s+/g, ' ').slice(0, 80)))].join(' · ').slice(0, 300) || '-';
  }
  function system() {
    const d = navigator.userAgentData;
    const bits = [d && d.platform, window.innerWidth + '×' + window.innerHeight + ' @' + (Math.round((window.devicePixelRatio || 1) * 100) / 100) + 'x'];
    return bits.filter(Boolean).join(', ');
  }
  async function picture() {
    if (!base) return null;
    const full = document.createElement('canvas'); full.width = base.width; full.height = base.height; paint(full.getContext('2d'), false);
    const blob = await new Promise((r) => full.toBlob(r, 'image/png'));
    return blob ? new File([blob], 'screenshot.png', { type: 'image/png' }) : null;
  }
  window.addEventListener('cc-about-pack-change', () => { try { excerptGate(!!base); } catch (_) { /* before the editor is ready */ } });   // MW.1212
  const wants = () => true;   // every report from a dev build goes through the one intake
  async function send(c) {
    let file = await picture();
    const L = window.ccAboutLog, zipping = !!(L && L.wantsZip && L.wantsZip()), hadPicture = !!file;   // MW.1212: the activity log and a copy of the open file
    const extra = '\n' + T('shell.about.cap.where') + ': ' + where() + '\n' + T('shell.about.cap.system') + ': ' + system()
      + '\n' + T('shell.about.cap.picture') + ': ' + (file ? T('shell.about.cap.picture.yes', { w: base.width, h: base.height, n: shapes.length }) : T('shell.about.cap.picture.no'));
    let title, body;
    if (c.assist) {
      const parts = c.assist.reportParts({ what: c.text, steps: !!c.steps, excerpt: !!c.excerpt && (!file || zipping) });
      title = parts.title; body = parts.body + extra;
      if (!file && !zipping && parts.file) return c.post({ title, body, file: parts.file });
    } else {
      const first = c.text.split(/(?<=[.!?])\s|\n/)[0] || c.text;
      title = first.length > 120 ? first.slice(0, 119).replace(/[\s,;:.-]+$/, '') + '…' : first;
      const f = c.facts || {};
      body = c.text + '\n\n— ' + T('shell.about.diag') + '\nVersion: ' + [f.app, f.edition, f.version].filter(Boolean).join(', ') + '\nBrowser: ' + navigator.userAgent + extra;
    }
    let skipped = '';
    if (zipping) {   // one file per report: more than the picture goes, so it goes as a zip (read when Send is pressed, never before)
      const pk = await L.pack({ picture: file, excerpt: c.assist && c.excerpt ? (c.assist.reportParts({ what: c.text, steps: false, excerpt: true }).file || null) : null, app: (c.facts && c.facts.slug) || '' });
      file = pk.file; skipped = pk.skipped || '';
      if (pk.lines.length) body += '\n' + pk.lines.join('\n');
      if (skipped) body += '\n' + skipped;
    }
    const r = await c.post({ title, body, file });
    if (r && r.ok && skipped) r.note = skipped;
    if (r && r.ok && hadPicture) reset();
    return r;
  }
  window.ccAboutCapture = { wants, send, picture, setPicture: (src, w, h) => setBase(src, w || src.width || src.naturalWidth, h || src.height || src.naturalHeight), reset, where, state: () => ({ has: !!base, w: base ? base.width : 0, h: base ? base.height : 0, shapes: shapes.length, undo: undo.length, tool, colour }) };
  show();
})();

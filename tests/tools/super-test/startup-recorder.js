// SPDX-License-Identifier: Apache-2.0
// tools/super-test/startup-no-pop.mjs injects this before the page's own scripts (one record per change, window.__pop).
// injected before the page's own scripts: every animation frame, where each app's left panel and the front view's drawing edge are
(() => {
  if (window.top !== window) return;
  const log = window.__pop = []; let last = '';
  const t0 = performance.now();
  const R = e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const seen = e => { if (!e || !e.isConnected || !e.getClientRects().length) return false; for (let p = e; p && p.nodeType === 1; p = p.parentElement) { const c = getComputedStyle(p); if (c.visibility === 'hidden' || c.display === 'none' || c.opacity === '0') return false; } const b = e.getBoundingClientRect(); return b.width > 4 && b.height > 4; };
  function tick() {
    try {
      const bad = []; let edge = null, front = null;
      for (const slot of document.querySelectorAll('.sc-body[data-panel]')) {
        if (!seen(slot)) { let why = 'no box'; for (let p = slot; p && p.nodeType === 1; p = p.parentElement) { const c = getComputedStyle(p); if (c.visibility === 'hidden' || c.display === 'none' || c.opacity === '0') { why = p.tagName + '.' + String(p.className).split(' ')[0] + (p.id ? '#' + p.id : '') + ' ' + c.visibility + '/' + c.display + '/' + c.opacity; break; } } bad.length || (window.__why = slot.dataset.panel + ': ' + why); continue; }
        const S = R(slot), inside = b => b.x >= S.x - 1 && b.x < S.x + S.w && b.y < S.y + S.h && b.y + b.h > S.y && b.w > 4;
        const active = slot.classList.contains('is-active-view');
        for (const a of slot.querySelectorAll('aside[class*="-left"]')) if (seen(a) && inside(R(a))) bad.push(slot.dataset.panel + ': inline left panel in the view ' + JSON.stringify(R(a)));
        for (const a of slot.querySelectorAll('aside[class*="-right"]')) if (seen(a)) { const A = R(a); if (A.x < S.x + S.w / 2) bad.push(slot.dataset.panel + ': inline right panel drawn over the view ' + JSON.stringify(A)); }
        const f = document.querySelector(`iframe[data-sc-frame="${slot.dataset.panel}"]`);
        if (f && seen(f)) { try { const d = f.contentDocument, F = R(f), a = d && d.querySelector('main aside[class*="-left"]');
          const shown = n => { for (let p = n; p && p.nodeType === 1; p = p.parentElement) { const c = d.defaultView.getComputedStyle(p); if (c.visibility === 'hidden' || c.display === 'none') return false; } return n.getClientRects().length > 0; };
          if (a && shown(a)) { const A = R(a), abs = { x: F.x + A.x, y: F.y + A.y, w: A.w, h: A.h }; if (inside(abs)) bad.push(slot.dataset.panel + ': framed left panel in the view ' + JSON.stringify(abs)); }
          const c = d && d.querySelector('canvas.mc-canvas'); if (active && c && shown(c)) { edge = F.x + R(c).x; front = slot.dataset.panel; } } catch {} }
        if (active && edge == null && !f) { const c = [...slot.querySelectorAll('canvas, section[class*="-stage"]')].find(seen); if (c) { edge = R(c).x; front = slot.dataset.panel; } }
      }
      const k = JSON.stringify([bad, edge, front, window.__why || '']); const why = window.__why; window.__why = '';
      if (k !== last) { last = k; log.push({ t: Math.round(performance.now() - t0), bad, edge, front, why }); }
    } catch (e) { log.push({ t: Math.round(performance.now() - t0), err: String(e).slice(0, 80) }); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * keys-ui.js: civilcraft.js's 4 bindings for this topic, moved out of init() unchanged (0.11 PERF.71 round two, perf-finish-11 r2 civil-detail; no behaviour change).
 * mountKeys(ctx) is called once by init(); ctx carries what the closure shared with this code: values by name, and
 * accessors for the variables init() assigns (read and written as ctx.<name>, exactly as the closure's own variable was).
 */
import { t } from './i18n.js';
import { nextMode } from './lasso-core.js';
import { parseCommandBuffer, layoutKey } from './revit-core.js';
import { cycleTab } from './revit-select.js';

export function mountKeys(ctx) {
  const { ST, ui, view, toggleFlArc, settingsDlg, refresh, showProfile, setPviAdd, setTool, command, closeMenus, selectAll, copyPoints, pasteFromButton, paste, duplicatePoints, commitPaste, finishDraft, endPick, say, root, revit, pickCandidates, revitEdges, cleanSel } = ctx;

  // ------------------------------------------------------------------ keyboard
  const typing = (t) => t && (t.matches?.('select, textarea, input:not([type=checkbox]):not([type=radio]):not([type=button])') || t.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if ((ST.drag?.kind === 'box' || ST.drag?.kind === 'lasso') && (e.key === ' ' || e.key === 'Escape')) {   // 0.4 W2.7
      e.preventDefault();
      if (e.key === 'Escape') { ST.drag = null; view.invalidate(); say(t('cv.cancelled')); return; }
      if (ST.drag.kind === 'box') { ST.drag.kind = 'lasso'; ST.drag.mode = 'window'; } else ST.drag.mode = nextMode(ST.drag.mode || 'window');
      ST.drag.spaced = true; ST.drag.said = ST.drag.mode; say(t('cv.lasso.' + ST.drag.mode)); view.invalidate();
      return;
    }
    if (e.key === ' ' && !typing(e.target)) ST.spaceDown = true;
    ST.shiftDown = !!e.shiftKey;
    if (root.querySelector('dialog[open]:not([data-gisa]):not([data-gist])')) return;   // the GIS analysis panel is not modal (0.9 SU.1080): keys still work beside it
    // ТЗ-007: Revit keyboard navigation, Tab cycling and typed two-letter commands
    if (revit?.active() && !typing(e.target)) {
      if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const dir = e.shiftKey ? -1 : 1, s = ST.cursorScreen || { x: view.w / 2, y: view.h / 2 };
        if (ST.tool && ST.tool !== 'select' && ST.draft?.length) {
          if (revit.cycleDrawingSnap(dir, s, ST.draft[ST.draft.length - 1], ST.snapHit, ST.shiftDown)) { e.preventDefault(); return; }
        } else if (ST.tool === 'select') {
          // Keep the candidate list stable across Tab presses at the same pointer position.
          // ТЗ-004.03: Tab over a line in a connected chain highlights the whole chain immediately
          // (or the partial chain from an already selected first element); click selects all of it.
          let list = ST.tabPick && Math.hypot(s.x - ST.tabPick.s.x, s.y - ST.tabPick.s.y) <= 8 ? ST.tabPick.candidates : null;
          if (!list) {
            list = pickCandidates(s);
            if (list.length) {
              const ch = ctx.buildChain(revitEdges(), ST.revitSelected, list[0].id);
              const chain = ch.partial?.length > 1 ? { key: 'chain:partial', ids: ch.partial, name: 'Chain (part)' }
                : ch.full?.length > 1 ? { key: 'chain:full', ids: ch.full, name: 'Chain (' + ch.full.length + ')' } : null;
              if (chain) list.unshift({ kind: 'chain', keys: chain.ids.map((id) => 'feature:' + id), dist: 0, ...chain });
            }
          }
          const step = cycleTab(ST.tabPick, list, dir);
          ST.tabPick = step.candidate ? { ...step.state, candidate: step.candidate, s, candidates: list } : null;
          ST.revitHover = step.candidate || null;
          if (step.candidate) { e.preventDefault(); view.invalidate(); return; }
        }
      }
      if (e.key === 'F8' || e.code === 'F8' || (e.shiftKey && !e.ctrlKey && !e.altKey && layoutKey(e) === 'w')) { e.preventDefault(); revit.run('toggleWheel'); return; }
      if (e.key === 'Home') { e.preventDefault(); revit.run('home'); return; }
      if (e.ctrlKey && !e.altKey && e.key === 'ArrowLeft' && ST.revitLastSel) {
        e.preventDefault();
        const last = ST.revitLastSel; ST.sel = last.sel; ST.revitChain = last.chain; ST.revitSelected = last.list; ST.picked.clear(); refresh(); view.invalidate(); return;
      }
      const ch = !e.ctrlKey && !e.metaKey && !e.altKey ? layoutKey(e) : null;
      if (ch) {
        ST.revitBuf = ((ST.revitBuf || '') + ch).slice(-2);
        clearTimeout(ST.revitBufTimer);
        ST.revitBufTimer = setTimeout(() => { ST.revitBuf = ''; }, 600);
        const cmd = parseCommandBuffer(ST.revitBuf);
        if (cmd) { e.preventDefault(); ST.revitBuf = ''; revit.run(cmd.command, { code: cmd.code }); return; }
      }
    }
    const k = e.key, lk = layoutKey(e), ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.altKey && !typing(e.target) && lk === 'v') { armClip('paste', e.shiftKey); return; }   // the paste event does the rest
    if (ctrl && !e.shiftKey && !e.altKey) {
      const m = { z: 'undo', y: 'redo', s: 'save', o: 'open', p: 'pdf' }[lk];
      if (m && !(typing(e.target) && (lk === 'z' || lk === 'y'))) { e.preventDefault(); command(m); return; }
      if (typing(e.target)) return;
      if (lk === 'a') { e.preventDefault(); selectAll(); }
      else if (lk === 'd') { e.preventDefault(); duplicatePoints(); }
      else if ((lk === 'c' || lk === 'x') && !hasTextSelection()) armClip(lk === 'c' ? 'copy' : 'cut');   // the copy/cut event does the rest
      return;
    }
    if (typing(e.target) || e.altKey) return;
    if (ST.mounts.job) {   // 0.12 SW.4: the job that drives the plan gets the key first (R reverses, Enter finishes ...); Escape ends it
      const j = ST.mounts.job;
      if (k === 'Escape') { e.preventDefault(); ST.mounts.job = null; ui.over.classList.remove('is-picking'); try { j.cancel?.(); } catch { /* its own */ } view.invalidate(); say(t('cv.cancelled')); return; }
      let took = false; try { took = j.key?.(e) === true; } catch { took = false; }
      if (took) { e.preventDefault(); view.invalidate(); return; }
    }
    if (k === 'Escape') {
      if (revit?.active()) { revit.cancel(); ST.tabPick = null; ST.revitHover = null; ST.revitBox = null; cleanSel?.(); view.invalidate(); }
      if (ST.pickJob) { const j = ST.pickJob; endPick(); j.cancel?.(); say(t('cv.pick.cancelled')); return; }   // 0.9 WB.15 (FX.802: a multi-pick's own cancel)
      if (ST.ptMode) { ST.ptMode = null; refresh(); say(t('cv.pts.mode.off')); return; }   // FX.801: the Add / Remove / Box select buttons are on: Esc turns them off first
      if (ST.drag?.kind === 'point') { ST.drag.cancelled = true; view.invalidate(); say(t('pt.drag.cancel')); return; }   // 0.4 V2
      if (root.querySelector('details.cv-menu[open]')) { closeMenus(); return; }
      if (ST.tool === 'paste') { setTool('select'); say(t('cv.paste.cancelled')); return; }
      if (ST.flRPick) { ctx.flRadiusPick(); return; }   // 0.12 SU.2168: only the "radius from a point" click is called off; the line being drawn stays
      if (ST.draft.length) { ST.draft = []; ST.flMid = null; view.invalidate(); say(t('cv.cancelled')); } else { setTool('select'); if (ST.sel || ST.picked.size || ST.selPvi >= 0) { ST.sel = null; ST.selPvi = -1; ST.picked.clear(); refresh(); } }
      return;
    }
    if (ST.pickJob?.key && !e.ctrlKey && !e.metaKey && ST.pickJob.key(k.toLowerCase())) { e.preventDefault(); e.stopPropagation(); return; }   // 0.17 s-3311: a pick that takes letters (Quick drape: D, E)
    if (k === 'Enter' && ST.pickJob?.enter) { e.preventDefault(); ST.pickJob.enter(); return; }   // FX.802: Enter ends the picking of several feature lines
    if (k === 'Enter' && ST.tool === 'paste' && ST.pasteJob) { e.preventDefault(); const j = ST.pasteJob; commitPaste(j.pts, 0, 0, j.label === 'Paste' ? 'Paste in place' : j.label, j.from, j.note); return; }   // i18n-ignore: internal labels
    if (k === 'Enter' && ST.draft.length) { e.preventDefault(); finishDraft(); return; }
    if (k === 'Backspace' && ST.flMid) { e.preventDefault(); ST.flMid = null; view.invalidate(); return; }   // 0.6 WL.24: the curve point first
    if (k === 'Backspace' && ST.draft.length) { e.preventDefault(); ST.draft.pop(); if (ST.draft.length) delete ST.draft[ST.draft.length - 1].b; view.invalidate(); return; }
    if (lk === 'c' && ST.tool === 'feature' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleFlArc(); return; }   // 0.6 WL.24
    if (lk === 'r' && ST.tool === 'feature' && ST.flArc && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); ctx.flRadiusPick(); return; }   // 0.12 SU.2168: the radius from a point on the curve
    // FX.801: the Mac's Delete key sends Backspace: on the plan it deletes the selected points too
    if (k === 'Delete' || (k === 'Backspace' && (e.target === ui.prof || (e.target === ui.over && ST.picked.size && !ST.draft.length)))) { e.preventDefault(); command('delete'); return; }
    const keyCmd = { m: 'measure', v: 'select', a: 'alignment', g: 'pad', p: 'pipe', b: 'breakline', o: 'boundary', r: 'profile', f: 'fit', d: 'view3d', x: 'sections', l: 'feature', e: 'grades' }[lk];
    if (keyCmd && !e.shiftKey && !(revit?.active() && keyCmd === 'fit')) { e.preventDefault(); command(keyCmd); return; }   // ТЗ-004.03: Zoom to Fit is ZE / double middle button
    if (lk === 'i') { if (ui.profPanel.hidden) showProfile(true); setPviAdd(ui.pviAdd.getAttribute('aria-pressed') !== 'true'); return; }
    if (e.target === ui.over && !revit?.active()) {   // ТЗ-007: arrow keys and +/- do not move the camera in Revit mode
      const step = 60;
      const pan = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[k];
      if (pan) { e.preventDefault(); view.panBy(...pan); return; }
      if (k === '+' || k === '=') { e.preventDefault(); view.zoomAt(view.w / 2, view.h / 2, 1.25); return; }
      if (k === '-' || k === '_') { e.preventDefault(); view.zoomAt(view.w / 2, view.h / 2, 0.8); return; }
    }
  });
  window.addEventListener('keyup', (e) => { if (e.key === ' ') ST.spaceDown = false; if (e.key === 'Shift' || e.shiftKey === false) ST.shiftDown = false; });

  // Ctrl+C / Ctrl+X / Ctrl+V reach us as the browser's copy, cut and paste events, which can put text on (and read
  // text from) the system clipboard without asking. The key arms the operation (Ctrl+Shift+V = in place); if no event
  // follows, it runs as the toolbar button does (the async clipboard API, else CivilCraft's own copy).
  ST.pendingClip = null;
  const hasTextSelection = () => { const t = window.getSelection?.(); return !!t && !t.isCollapsed && t.toString().trim() !== ''; };
  function armClip(op, inPlace = false) {
    clearTimeout(ST.pendingClip?.timer);
    const job = { op, inPlace };
    job.timer = setTimeout(() => { if (ST.pendingClip !== job) return; ST.pendingClip = null; if (op === 'paste') pasteFromButton(inPlace); else copyPoints(op === 'cut'); }, 150);
    ST.pendingClip = job;
  }
  function clipEvent(e, op) {
    const p = ST.pendingClip;
    if (p) { clearTimeout(p.timer); ST.pendingClip = null; }
    if (typing(e.target) || root.querySelector('dialog[open]:not([data-gisa]):not([data-gist])') || settingsDlg?.open || document.querySelector('[data-help-panel]')?.contains(e.target)) return;
    if (op === 'paste') {
      e.preventDefault();
      paste(p?.op === 'paste' ? p.inPlace : false, e.clipboardData ? e.clipboardData.getData('text/plain') : null);
      return;
    }
    if (hasTextSelection()) return;                // text selected on the page: the browser copies it
    if (!p && !ST.picked.size) return;                // the browser's own Copy menu with no points selected
    const csv = copyPoints(op === 'cut', { quiet: true });
    if (csv && e.clipboardData) { e.clipboardData.setData('text/plain', csv); e.preventDefault(); }
    else if (csv) navigator.clipboard?.writeText?.(csv).catch(() => {});
  }
  document.addEventListener('copy', (e) => clipEvent(e, 'copy'));
  document.addEventListener('cut', (e) => clipEvent(e, 'cut'));
  document.addEventListener('paste', (e) => clipEvent(e, 'paste'));
}

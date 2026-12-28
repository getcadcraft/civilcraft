/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-edit-ui.js — Edit boundary and Edit surface (0.13.1, s-2582). The rules and numbers are surface-edit.js
 * (bin/test-civilcraft-surface-1209.mjs); this is the plan side. Every change is one undo step through project.change and is saved in the
 * project file (state.surface.boundary, state.surface.edits).
 *
 *   createSurfaceEdit(ctx) → { command(c) → handled, ownsTool(tool), click(tool, w, s, d) → handled, finish(points), pick(w, tol) → sel | null,
 *                              grip(sel) → grip | null, props(sel, box, head) → handled, overlay(c2d, toScreen, C, sel), updateTools(), hints,
 *                              open(), close(), edits() }
 *   ctx = { root, el, project: () => Project, units, say, setTool(t), tool: () => t, select(sel), selection(), armPick(label, cb, extra), tol(),
 *           redraw(), ask({ title, text, buttons }), nearestPoint(screenPt, px), toScreen(x, y), planEl, relayout, drag: () => ST.drag, refocus }
 *
 * Commands (typed, buttons): `edit-boundary` selects the surface's outer boundary (it is drawn heavy, its corners are grips; Properties lists the corners
 * with their coordinates, "Add a corner" waits for a click on a side). `sf-tri`, `sf-add`, `sf-rm`, `sf-flip`, `sf-line`, `sf-move`, `sf-elev` are the TIN tools
 * of the Edit surface panel `[data-sf-panel]` (Delete triangle, Add point, Remove point, Flip edge, Delete triangles by a line, Move point, Modify point);
 * `sf-unedit` shows every edit in red and removes the one picked; `sf-reset` retriangulates and drops all edits (asks first). A surface vertex (`sel.kind = 'spoint'`)
 * can be selected with the Select tool, edited in Properties (X, Y, Z) or dragged as a grip (X/Y; Alt = Z), creating one `move` or `elev` edit. The panel lists the
 * edits (`[data-sf-edit]`, each with `[data-sf-remove]`), says which no longer fit (dormant) and holds the elevation box (`[data-sf-z]`, empty = the surface's own there).
 */
import { t } from './i18n.js';
import { fixed, areaText } from './units.js';
import { floatPanel } from './float-panel.js';
import * as SE from './surface-edit.js';

const TOOLS = ['sf-tri', 'sf-add', 'sf-rm', 'sf-flip', 'sf-line', 'sf-move', 'sf-elev', 'sf-unedit'];
const WORD = { 'sf-tri': 'tri', 'sf-add': 'add', 'sf-rm': 'rm', 'sf-flip': 'flip', 'sf-line': 'line', 'sf-move': 'move', 'sf-elev': 'elev', 'sf-unedit': 'unedit' };

export function createSurfaceEdit(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const hints = Object.fromEntries(TOOLS.map((k) => [k, 'se.hint.' + WORD[k]]));
  let dlg = null, fp = null, off = null, heard = null, hot = -1, zIn = null, ghost = null, hover = null;
  let moveFrom = null, elevFrom = null, showOverlay = true;
  const surf = () => P().eg().surface;
  const edits = () => P().state.surface.edits || [];
  const stateOf = (i) => P().eg().report?.edits?.[i]?.state || 'dormant';
  const U = () => ctx.units();

  // ------------------------------------------------------------------ the boundary
  const boundary = () => P().state.surface.boundary || null;
  function setBoundary(label, next, say) {
    P().change(label, (s) => { s.surface.boundary = next; });
    if (say) ctx.say(say);
  }
  function addCorner(pt) {
    const b = boundary();
    if (!b) return false;
    const w = pt.raw || pt, hit = SE.nearestSide(b, w.x, w.y);
    if (!hit || hit.d > ctx.tol() * 1.5) { ctx.say(t('sb.add.miss')); return false; }
    const next = SE.insertVertex(b, hit.k, Math.min(0.999, Math.max(0.001, hit.u)));
    if (next === b) { ctx.say(t('sb.add.miss')); return false; }
    // the corner lands where the pointer is projected on the side (a snap on the side itself is the same place)
    setBoundary(t('sb.undo.add'), next, t('sb.added', { n: hit.k + 2, count: next.length }));
    return true;
  }
  function armAdd() {
    if (!boundary()) { ctx.say(t('sb.none')); return; }
    const arm = () => ctx.armPick(t('sb.add.prompt'), (pt) => { if (addCorner(pt)) arm(); else arm(); }, { cancel: () => { ctx.say(t('sb.add.done')); } });
    arm();
  }
  function removeCorner(i) {
    const b = boundary(), next = b ? SE.removeVertex(b, i) : null;
    if (!next) { ctx.say(b && b.length <= 3 ? t('sb.remove.min') : t('sb.remove.cross')); return; }
    setBoundary(t('sb.undo.remove'), next, t('sb.removed', { n: i + 1 }));
  }
  function moveCorner(i, x, y, via = 'typed') {
    const b = boundary(), next = b ? SE.moveVertex(b, i, x, y) : null;
    if (!next) { ctx.say(t('sb.move.cross')); return false; }
    setBoundary(t(via === 'drag' ? 'sb.undo.move' : 'sb.undo.type'), next, t('sb.moved', { n: i + 1 }));
    return true;
  }
  /** 0.15 FX.1072: a surface read from a file as triangles (LandXML) has no boundary of its own: the triangles are the surface. */
  const isTin = () => !!P().state.surface.tin;
  /** Remove boundary: the existing ground is triangulated again to its own limits. One undo step. Saved surface edits that no longer fit stay (the Edit surface panel lists them). */
  function removeBoundary() {
    if (isTin()) { ctx.say(t('sb.rm.tin')); return false; }
    if (!boundary()) { ctx.say(t('sb.rm.none')); return false; }
    P().change(t('sb.undo.rm'), (s) => { s.surface.boundary = null; });
    if (ctx.selection?.()?.kind === 'sboundary') ctx.select(null);
    const dormant = (P().eg().report?.edits || []).filter((e) => e.state === 'dormant').length;
    ctx.say(t('sb.rm.done') + (dormant ? ' ' + t('sb.rm.dormant', { n: dormant }) : ''));
    render();
    return true;
  }
  /** Extract boundary: only for a surface with NO boundary. The outer loop of the triangles as they are now becomes an ordinary boundary (Edit boundary edits it). One undo step. */
  async function extractBoundaryCmd() {
    if (isTin()) { ctx.say(t('sb.ex.tin')); return false; }
    if (boundary()) { ctx.say(t('sb.ex.has')); return false; }
    const S = surf();
    if (!S) { ctx.say(t('sb.ex.nosurface')); return false; }
    const r = SE.extractBoundary(S);
    if (!r.boundary) { ctx.say(t(r.why === 'touches' ? 'sb.ex.touches' : 'sb.ex.nosurface')); return false; }
    if (r.pieces > 1) {
      const a = await ctx.ask({ title: t('sb.ex.pieces.title'), text: t('sb.ex.pieces.text', { n: r.pieces }), buttons: [['cancel', t('se.cancel'), 'btn-line'], ['go', t('sb.ex.pieces.go'), 'btn-line']] });
      if (a !== 'go') { ctx.say(t('sb.ex.canceled')); return false; }
    }
    setBoundary(t('sb.undo.ex'), r.boundary);
    ctx.say(t('sb.ex.done', { n: r.boundary.length }) + (r.holes ? ' ' + t('sb.ex.holes', { n: r.holes }) : '') + (r.pieces > 1 ? ' ' + t('sb.ex.cut', { n: r.pieces - 1 }) : '') + (r.boundary.length > 60 ? ' ' + t('sb.ex.many') : ''));
    selectBoundary();
    return true;
  }
  /** Fewer corners within a distance: optional, off until a distance is typed; a corner goes only when the new side stays inside the triangles. */
  function simplify(tol) {
    const b = boundary(), S = surf();
    if (!b || !S || !(tol > 0)) return;
    const r = SE.simplifyBoundary(b, tol, S);
    if (!r.removed) { ctx.say(t('sb.simp.none')); return; }
    setBoundary(t('sb.undo.simp'), r.boundary, t('sb.simp.done', { n: r.removed, left: r.boundary.length }));
  }
  function selectBoundary() {
    if (!boundary()) { ctx.say(t('sb.none')); return false; }
    ctx.select({ kind: 'sboundary' });
    ctx.say(t('sb.selected'));
    return true;
  }
  function pick(w, tol) {
    const b = boundary();
    if (b && SE.nearestSide(b, w.x, w.y).d <= tol) return { kind: 'sboundary' };
    const S = surf();
    if (S && P().state.display?.points !== false) {
      const v = vertexAt(w, S);
      if (v) return { kind: 'spoint', x: v.x, y: v.y, z: v.z };
    }
    return null;
  }
  function grip(sel) {
    if (sel?.kind === 'sboundary' && boundary()) {
      ghost = boundary().map((c) => ({ x: c.x, y: c.y }));
      return { list: ghost, only: -1, label: t('sb.undo.move'), get: () => boundary(), apply: (i, x, y) => { moveCorner(i, x, y, 'drag'); ghost = null; } };
    }
    if (sel?.kind === 'spoint') {
      const S = surf(), v = vertexAt(sel, S);
      if (!v || onLine(v)) return null;
      ghost = [{ x: v.x, y: v.y, z: v.z }];
      return {
        list: ghost, only: -1, label: t('tse.undo.move'), get: () => [v],
        apply: (i, x, y, e) => {
          const from = ghost[0]; ghost = null;
          if (e?.altKey) commitElev(from, from.z + (y - from.y));
          else commitMove(from, { x, y });
        },
      };
    }
    return null;
  }
  const numInput = (value, label, data, onset) => {
    const shown = Number.isFinite(value) ? String(Math.round(value * 1e6) / 1e6) : '';
    const b = el('input', { type: 'number', step: 'any', className: 'cv-input', value: shown, 'aria-label': label, ...data });
    b.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); b.blur(); } else if (e.key === 'Escape') { e.preventDefault(); b.value = shown; b.blur(); } });
    b.addEventListener('change', () => { const v = Number(b.value); if (b.value.trim() === '' || !Number.isFinite(v)) { b.value = shown; return; } if (v !== value) onset(v); });
    return b;
  };
  function props(sel, box, head) {
    if (sel?.kind === 'spoint') {
      const S = surf(), v = vertexAt(sel, S);
      if (!v) return false;
      head.textContent = t('tse.head');
      const locked = onLine(v);
      if (locked) {
        box.replaceChildren(el('p', { className: 'cv-note', 'data-tsp-locked': '' }, t('tse.pt.line')));
        return true;
      }
      const cells = [
        el('td', {}, numInput(v.x, t('tse.col.x'), { 'data-tsp-x': '' }, (x) => commitMove(v, { x, y: v.y }))),
        el('td', {}, numInput(v.y, t('tse.col.y'), { 'data-tsp-y': '' }, (y) => commitMove(v, { x: v.x, y }))),
        el('td', {}, numInput(v.z, t('tse.col.z'), { 'data-tsp-z': '' }, (z) => commitElev(v, z))),
      ];
      box.replaceChildren(
        el('p', { className: 'cv-note', 'data-tsp-source': '' }, t('tse.source', { source: sourceOf(v) })),
        el('table', { className: 'cv-table', 'data-tsp-table': '' },
          el('thead', {}, el('tr', {}, el('th', {}, t('tse.col.x')), el('th', {}, t('tse.col.y')), el('th', {}, t('tse.col.z')))),
          el('tbody', {}, el('tr', { 'data-tsp-row': '' }, ...cells))));
      return true;
    }
    if (sel?.kind !== 'sboundary') return false;
    const b = boundary();
    if (!b) return false;
    head.textContent = t('sb.head');
    const area = Math.abs(b.reduce((a, p, i) => { const q = b[(i + 1) % b.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
    const per = b.reduce((a, p, i) => { const q = b[(i + 1) % b.length]; return a + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
    const rows = b.map((p, i) => el('tr', { 'data-sb-row': String(i) },
      el('th', { scope: 'row' }, String(i + 1)),
      el('td', {}, numInput(p.x, t('sb.corner.x', { n: i + 1 }), { 'data-sb-x': String(i) }, (v) => moveCorner(i, v, p.y))),
      el('td', {}, numInput(p.y, t('sb.corner.y', { n: i + 1 }), { 'data-sb-y': String(i) }, (v) => moveCorner(i, p.x, v))),
      el('td', {}, el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': t('sb.remove', { n: i + 1 }), 'data-sb-remove': String(i), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sb.remove', { n: i + 1 }), onclick: () => removeCorner(i) }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })))));
    box.replaceChildren(
      el('p', { className: 'cv-note', 'data-sb-facts': '' }, t('sb.facts', { n: b.length, area: areaText(area, U(), 2), len: fixed(per, 2) })),
      el('p', { className: 'cv-note' }, t('sb.lede')),
      ...(b.length > 60 ? [el('div', { className: 'cv-row', 'data-sb-simplify': '' }, el('span', { className: 'cv-unit' }, t('sb.simp.label')), (() => { const i = el('input', { type: 'number', min: '0', step: 'any', className: 'cv-input', placeholder: t('sb.simp.off'), 'aria-label': t('sb.simp.label'), 'data-sb-simp-d': '' }); i.addEventListener('keydown', (e) => e.stopPropagation()); return i; })(), el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sb-simp-go': '', onclick: (e) => simplify(Number(e.currentTarget.parentElement.querySelector('input').value)) }, t('sb.simp.go')), el('span', { className: 'cv-unit' }, U() === 'm' ? 'm' : 'ft'))] : []),
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sb-add': '', onclick: () => armAdd() }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }), ' ', t('sb.add'))),
      el('table', { className: 'cv-table', 'data-sb-table': '' },
        el('thead', {}, el('tr', {}, el('th', {}, t('sb.col.n')), el('th', {}, t('sb.col.x')), el('th', {}, t('sb.col.y')), el('th', {}, el('span', { className: 'visually-hidden' }, t('sb.col.remove'))))),
        el('tbody', {}, ...rows)));
    window.bootstrap?.Tooltip && box.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: box }); } catch { /* none */ } });
    return true;
  }

  // ------------------------------------------------------------------ the edits
  const eq = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) <= 5e-4;
  function addEdit(label, edit, said) {
    moveFrom = elevFrom = null; ghost = null;
    P().change(label, (s) => { (s.surface.edits ||= []).push(edit); });
    if (said) ctx.say(said);
    render();
    ctx.redraw();
  }
  function removeEdit(i) {
    if (!edits()[i]) return;
    moveFrom = elevFrom = null; ghost = null;
    P().change(t('se.undo.remove'), (s) => { s.surface.edits.splice(i, 1); if (!s.surface.edits.length) delete s.surface.edits; });
    hot = -1;
    ctx.say(t('se.removed', { left: edits().length }));
    render();
    ctx.redraw();
  }
  async function resetAll() {
    if (!edits().length) { ctx.say(t('se.reset.none')); return; }
    const r = await ctx.ask({ title: t('se.reset.title'), text: t('se.reset.text', { n: edits().length }), buttons: [['cancel', t('se.cancel'), 'btn-line'], ['reset', t('se.reset.go'), 'btn-line btn-danger']] });
    if (r !== 'reset') return;
    const n = edits().length;
    P().change(t('se.undo.reset'), (s) => { delete s.surface.edits; });
    ctx.say(t('se.reset.done', { n }));
    render();
  }
  function noSurface() { if (!surf()) { ctx.say(t('se.nosurface')); return true; } return false; }
  const tolR = () => ctx.tol();
  const onLine = (v) => SE.vertexOnLine(v, P().egBreaklines(), boundary());
  const vertexAt = (w, S) => SE.nearestVertex(S, w.x, w.y, ctx.tol());
  function sourceOf(v) {
    for (const e of edits()) {
      if (e.k === 'elev' && eq(e, v)) return t('tse.source.edited');
      if (e.k === 'move' && eq(e['to'], v)) return t('tse.source.edited');
      if (e.k === 'add' && eq(e, v)) return t('tse.source.added');
    }
    return t('tse.source.survey');
  }
  function commitMove(v, to, z) {
    if (onLine(v)) { ctx.say(t('tse.pt.line')); return false; }
    const oldZ = v.z;
    addEdit(t('tse.undo.move'), { k: 'move', from: { x: v.x, y: v.y }, to: { x: to.x, y: to.y }, ...(Number.isFinite(z) ? { z } : {}), oldZ }, t('tse.move.done', { x: fixed(to.x, 2), y: fixed(to.y, 2) }));
    return true;
  }
  function commitElev(v, z) {
    if (onLine(v)) { ctx.say(t('tse.pt.line')); return false; }
    if (!Number.isFinite(z)) { ctx.say(t('tse.elev.badz')); return false; }
    if (Math.abs(z - v.z) <= 1e-9) { ctx.say(t('tse.elev.same', { z: fixed(v.z, 2) })); return false; }
    addEdit(t('tse.undo.elev'), { k: 'elev', x: v.x, y: v.y, z, oldZ: v.z }, t('tse.elev.done', { z: fixed(z, 2) }));
    return true;
  }
  function commitElevFromBox(zOverride) {
    const v = elevFrom;
    if (!v) return false;
    const raw = zOverride !== undefined && zOverride !== null ? zOverride : (zIn ? zIn.value.trim() : '');
    if (raw === '' || raw === undefined || raw === null) { ctx.say(t('tse.elev.ph')); return false; }
    const z = Number(raw);
    if (!Number.isFinite(z)) { ctx.say(t('tse.elev.badz')); return false; }
    elevFrom = null;
    commitElev(v, z);
    ctx.redraw();
    return true;
  }

  /** A click of one of the tools: true = handled. `s` is the screen point, `d` the pointer facts (alt, shift). */
  function click(tool, w, s, d) {
    if (!TOOLS.includes(tool)) return false;
    const snapZ = Number.isFinite(ctx.typedZ?.()) ? ctx.typedZ() : null;
    if (noSurface()) return true;
    const S = surf();
    if (tool === 'sf-tri') {
      const T = SE.triangleAt(S, w.x, w.y);
      if (!T) { ctx.say(t('se.tri.none')); return true; }
      const pts = T.pts.map((v) => ({ x: v.x, y: v.y }));
      addEdit(t('se.undo.tri'), { k: 'tri', pts }, t('se.tri.done', { left: S.nT - 1 }));
    } else if (tool === 'sf-add') {
      let z = zIn ? zIn.value.trim() : '';
      let v;
      if (z === '') { v = S.elevationAt(w.x, w.y, 1e-6); if (!Number.isFinite(v)) { ctx.say(t('se.add.outside')); return true; } }
      else { v = Number(z); if (!Number.isFinite(v)) { ctx.say(t('se.add.badz')); return true; } }
      addEdit(t('se.undo.add'), { k: 'add', x: w.x, y: w.y, z: v }, t('se.add.done', { x: fixed(w.x, 2), y: fixed(w.y, 2), z: fixed(v, 2) }));
    } else if (tool === 'sf-rm') {
      const p = ctx.nearestPoint?.(s, 12);
      if (!p) { ctx.say(t('se.rm.none')); return true; }
      const v = SE.nearestVertex(S, p.x, p.y, 5e-4);
      if (!v) { ctx.say(t('se.rm.notin')); return true; }
      if (edits().some((e) => e.k === 'rm' && eq(e, p))) { ctx.say(t('se.rm.already')); return true; }
      const onLine = P().egBreaklines().some((b) => b.pts.some((q) => eq(q, p))) || (boundary() || []).some((q) => eq(q, p));
      if (onLine) { ctx.say(t('se.rm.line')); return true; }
      addEdit(t('se.undo.rm'), { k: 'rm', x: p.x, y: p.y }, t('se.rm.done', { n: p.n }));
    } else if (tool === 'sf-flip') {
      const f = SE.flipAt(S, w.x, w.y);
      if (!f.ok) { ctx.say(t('se.flip.' + f.why)); return true; }
      const back = edits().findIndex((e) => e.k === 'flip' && ((eq(e.c, f.a) && eq(e.d, f.b)) || (eq(e.c, f.b) && eq(e.d, f.a))));
      if (back >= 0) { P().change(t('se.undo.flip'), (st) => { st.surface.edits.splice(back, 1); if (!st.surface.edits.length) delete st.surface.edits; }); ctx.say(t('se.flip.back')); render(); return true; }
      addEdit(t('se.undo.flip'), { k: 'flip', a: f.a, b: f.b, c: f.c, d: f.d }, t('se.flip.done'));
    } else if (tool === 'sf-line') {
      const st = ctx.draft();
      st.push({ x: w.x, y: w.y });
      ctx.say(t('se.line.click', { n: st.length }));
    } else if (tool === 'sf-move') {
      if (!moveFrom) {
        const v = vertexAt(w, S);
        if (!v) { ctx.say(t('tse.pt.none')); return true; }
        if (onLine(v)) { ctx.say(t('tse.pt.line')); return true; }
        moveFrom = v;
        ctx.say(t('tse.move.pick'));
        ctx.redraw();
      } else {
        const from = moveFrom; moveFrom = null;
        commitMove(from, w, Number.isFinite(snapZ) ? snapZ : undefined);
        ctx.redraw();
      }
    } else if (tool === 'sf-elev') {
      const v = vertexAt(w, S);
      if (!v) { ctx.say(t('tse.pt.none')); return true; }
      if (Number.isFinite(snapZ)) { commitElev(v, snapZ); return true; }
      elevFrom = v;
      // always fill the box with the selected vertex's current elevation, even after a previous edit
      if (zIn) { zIn.value = String(Math.round(v.z * 1e6) / 1e6); zIn.focus(); zIn.select(); }
      ctx.say(t('tse.elev.prompt', { z: fixed(v.z, 2) }));
      ctx.redraw();
    } else if (tool === 'sf-unedit') {
      moveFrom = elevFrom = null;
      const i = nearestEdit(w);
      if (i < 0) { ctx.say(t('se.unedit.none')); return true; }
      removeEdit(i);
    }
    return true;
  }
  /** Grip drag in Move point: from the picked vertex or straight from a vertex under the pointer. */
  function pendingGrip(w) {
    const S = surf();
    if (!S || !w) return null;
    const from = moveFrom || vertexAt(w, S);
    if (!from || Math.hypot(w.x - from.x, w.y - from.y) > ctx.tol() || onLine(from)) return null;
    moveFrom = from;
    ghost = [{ x: from.x, y: from.y, z: from.z }];
    return {
      list: ghost, only: -1, label: t('tse.undo.move'), get: () => [from],
      apply: (i, x, y, e) => {
        ghost = null; moveFrom = null;
        if (e?.altKey) commitElev(from, from.z + (y - from.y));
        else commitMove(from, { x, y });
      },
    };
  }
  /** Backspace drops the pending first click of Move point / Modify point. */
  function backspace() {
    if (moveFrom || elevFrom) { moveFrom = elevFrom = null; ctx.say(t('tse.pt.cancel')); ctx.redraw(); return true; }
    return false;
  }
  /** Esc cancels a pending point chain; the tool itself is ended by keys-ui. */
  function cancel() {
    if (moveFrom || elevFrom) { moveFrom = elevFrom = null; ctx.redraw(); return true; }
    return false;
  }
  /** The Enter / double-click of the line tool. */
  function finish(pts) {
    if (pts.length < 2) { ctx.say(t('se.line.need2')); return; }
    if (noSurface()) return;
    const n = SE.crossedBy(surf(), pts);
    if (!n) { ctx.say(t('se.line.none')); return; }
    addEdit(t('se.undo.line'), { k: 'line', pts: pts.map((p) => ({ x: p.x, y: p.y })) }, t('se.line.done', { n }));
  }

  // which edit is under a plan point (Remove edits)
  function distSeg(p, a, b) { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0; return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u); }
  function distTo(e, w) {
    if (e.k === 'tri') { const [a, b, c] = e.pts; const inside = [[a, b], [b, c], [c, a]].map(([p, q]) => (q.x - p.x) * (w.y - p.y) - (q.y - p.y) * (w.x - p.x)); return inside.every((v) => v >= 0) || inside.every((v) => v <= 0) ? 0 : Math.min(distSeg(w, a, b), distSeg(w, b, c), distSeg(w, c, a)); }
    if (e.k === 'line') { let d = Infinity; for (let i = 1; i < e.pts.length; i++) d = Math.min(d, distSeg(w, e.pts[i - 1], e.pts[i])); return d; }
    if (e.k === 'flip') return distSeg(w, e.c, e.d);
    if (e.k === 'move') return Math.min(distSeg(w, e.from, e['to']), Math.hypot(w.x - e.from.x, w.y - e.from.y), Math.hypot(w.x - e['to'].x, w.y - e['to'].y));
    return Math.hypot(w.x - e.x, w.y - e.y);
  }
  function nearestEdit(w) {
    let best = -1, bd = tolR() * 1.5;
    edits().forEach((e, i) => { const d = distTo(e, w); if (d < bd || (d === 0 && best < 0)) { bd = d; best = i; } });
    return best;
  }

  // ------------------------------------------------------------------ drawing
  function overlay(c2d, S, C, sel) {
    if (sel?.kind === 'sboundary' && boundary()) {
      const live = ctx.drag?.()?.kind === 'grip' && ghost && ctx.drag().g.list === ghost;
      const b = live ? ghost : boundary();
      c2d.save();
      c2d.strokeStyle = C.action; c2d.lineWidth = 4; c2d.globalAlpha = 0.55; c2d.lineJoin = 'round';
      c2d.beginPath(); b.forEach((p, i) => { const q = S(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.closePath(); c2d.stroke();
      c2d.globalAlpha = 1; c2d.lineWidth = 1.5; c2d.fillStyle = C.bg;
      c2d.font = '600 11px Helvetica, Arial, sans-serif'; c2d.textAlign = 'left'; c2d.textBaseline = 'bottom';   // i18n-ignore: a CSS font stack
      b.forEach((p, i) => { const q = S(p.x, p.y); c2d.fillRect(q.x - 4.5, q.y - 4.5, 9, 9); c2d.strokeRect(q.x - 4.5, q.y - 4.5, 9, 9); c2d.fillStyle = C.action; c2d.fillText(String(i + 1), q.x + 7, q.y - 5); c2d.fillStyle = C.bg; });
      c2d.restore();
    }
    const show = showOverlay && (dlg || ctx.tool() === 'sf-unedit' || TOOLS.includes(ctx.tool()));
    if (!show || !edits().length) { drawDraft(c2d, S, C); return; }
    c2d.save();
    c2d.lineCap = 'round'; c2d.lineJoin = 'round';
    const mark = (i) => (i === hot ? 5 : 2.5);
    edits().forEach((e, i) => {
      const dormant = stateOf(i) === 'dormant', w = mark(i);
      c2d.strokeStyle = C.red; c2d.fillStyle = C.red; c2d.lineWidth = w; c2d.setLineDash(dormant ? [6, 4] : []);
      if (e.k === 'tri') { c2d.beginPath(); e.pts.forEach((p, k) => { const q = S(p.x, p.y); k ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.closePath(); c2d.globalAlpha = i === hot ? 0.35 : 0.18; c2d.fill(); c2d.globalAlpha = 1; c2d.stroke(); }
      else if (e.k === 'line') { c2d.beginPath(); e.pts.forEach((p, k) => { const q = S(p.x, p.y); k ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.stroke(); }
      else if (e.k === 'flip') { const a = S(e.c.x, e.c.y), b = S(e.d.x, e.d.y); c2d.beginPath(); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.stroke(); }
      else if (e.k === 'add') { const q = S(e.x, e.y); c2d.beginPath(); c2d.moveTo(q.x - 6, q.y); c2d.lineTo(q.x + 6, q.y); c2d.moveTo(q.x, q.y - 6); c2d.lineTo(q.x, q.y + 6); c2d.stroke(); }
      else if (e.k === 'rm') { const q = S(e.x, e.y); c2d.beginPath(); c2d.arc(q.x, q.y, 7, 0, Math.PI * 2); c2d.moveTo(q.x - 5, q.y - 5); c2d.lineTo(q.x + 5, q.y + 5); c2d.stroke(); }
      else if (e.k === 'elev') { const q = S(e.x, e.y); c2d.beginPath(); c2d.arc(q.x, q.y, 7, 0, Math.PI * 2); c2d.moveTo(q.x - 4, q.y); c2d.lineTo(q.x + 4, q.y); c2d.moveTo(q.x, q.y + 3); c2d.lineTo(q.x, q.y + 8); c2d.stroke(); }
      else if (e.k === 'move') { const a = S(e.from.x, e.from.y), b = S(e['to'].x, e['to'].y); c2d.beginPath(); c2d.arc(a.x, a.y, 6, 0, Math.PI * 2); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.moveTo(b.x - 5, b.y); c2d.lineTo(b.x + 5, b.y); c2d.moveTo(b.x, b.y - 5); c2d.lineTo(b.x, b.y + 5); c2d.stroke(); }
    });
    c2d.restore();
    // '+' markers at TIN vertices when Points display is on (capped for large surfaces)
    if (P().state.display?.points !== false && (dlg || TOOLS.includes(ctx.tool()) || sel?.kind === 'spoint')) {
      const sf = surf(), lim = 10000;
      if (sf && sf.X.length <= lim) {
        const used = sf.usedVertices();
        c2d.save(); c2d.strokeStyle = C.action; c2d.lineWidth = 1.2;
        for (let i = 0; i < sf.X.length; i++) if (used[i]) {
          const q = S(sf.X[i] + sf.ox, sf.Y[i] + sf.oy);
          c2d.beginPath(); c2d.moveTo(q.x - 4, q.y); c2d.lineTo(q.x + 4, q.y); c2d.moveTo(q.x, q.y - 4); c2d.lineTo(q.x, q.y + 4); c2d.stroke();
        }
        c2d.restore();
      }
    }
    if (sel?.kind === 'spoint') {
      const v = vertexAt(sel, surf());
      if (v) {
        const live = ctx.drag?.()?.kind === 'grip' && ghost && ctx.drag().g.list === ghost;
        const q = S((live ? ghost[0] : v).x, (live ? ghost[0] : v).y);
        c2d.save(); c2d.strokeStyle = C.action; c2d.lineWidth = 2; c2d.strokeRect(q.x - 6, q.y - 6, 12, 12); c2d.restore();
      }
    }
    if ((ctx.tool() === 'sf-move' || ctx.tool() === 'sf-elev') && (moveFrom || elevFrom)) {
      const v = moveFrom || elevFrom, a = S(v.x, v.y), cur = ctx.cursor?.() && S(ctx.cursor().x, ctx.cursor().y);
      c2d.save(); c2d.strokeStyle = C.red; c2d.lineWidth = 2; c2d.setLineDash([5, 4]);
      c2d.beginPath(); c2d.arc(a.x, a.y, 7, 0, Math.PI * 2);
      if (moveFrom && cur) { c2d.moveTo(a.x, a.y); c2d.lineTo(cur.x, cur.y); }
      c2d.stroke(); c2d.restore();
    }
    drawDraft(c2d, S, C);
  }
  function drawDraft(c2d, S, C) {
    if (ctx.tool() !== 'sf-line') return;
    const st = ctx.draft(), cur = ctx.cursor?.();
    if (!st.length) return;
    c2d.save(); c2d.strokeStyle = C.red; c2d.lineWidth = 2; c2d.setLineDash([8, 5]);
    c2d.beginPath(); st.forEach((p, i) => { const q = S(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); if (cur) { const q = S(cur.x, cur.y); c2d.lineTo(q.x, q.y); } c2d.stroke();
    c2d.restore();
  }

  // ------------------------------------------------------------------ the panel
  const btn = (text, onclick, d = {}, icon = null, cls = 'btn-line btn-sm-cc') => el('button', { type: 'button', className: cls, onclick, ...d }, icon ? el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, text);
  const ICON = { 'sf-tri': 'bi-triangle', 'sf-add': 'bi-plus-circle-dotted', 'sf-rm': 'bi-dash-circle-dotted', 'sf-flip': 'bi-arrow-left-right', 'sf-line': 'bi-scissors', 'sf-move': 'bi-arrows-move', 'sf-elev': 'bi-arrows-vertical', 'sf-unedit': 'bi-eraser' };
  function describe(e) {
    const u = (v) => fixed(v, 2);
    if (e.k === 'tri') { const c = { x: (e.pts[0].x + e.pts[1].x + e.pts[2].x) / 3, y: (e.pts[0].y + e.pts[1].y + e.pts[2].y) / 3 }; return t('se.row.tri', { x: u(c.x), y: u(c.y) }); }
    if (e.k === 'line') return t('se.row.line', { n: e.pts.length, x: u(e.pts[0].x), y: u(e.pts[0].y) });
    if (e.k === 'add') return t('se.row.add', { x: u(e.x), y: u(e.y), z: u(e.z) });
    if (e.k === 'rm') return t('se.row.rm', { x: u(e.x), y: u(e.y) });
    if (e.k === 'elev') return t('tse.row.elev', { x: u(e.x), y: u(e.y), old: u(e.oldZ), z: u(e.z) });
    if (e.k === 'move') return t('tse.row.move', { x: u(e.from.x), y: u(e.from.y), nx: u(e['to'].x), ny: u(e['to'].y) });
    return t('se.row.flip', { x: u((e.c.x + e.d.x) / 2), y: u((e.c.y + e.d.y) / 2) });
  }
  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-sf-body]');
    const pressed = (k) => ctx.tool() === k;
    const tools = el('div', { className: 'cv-actions', 'data-sf-tools': '' }, ...TOOLS.map((k) => btn(t('se.tool.' + WORD[k]), () => ctx.command(k), { 'data-sf-tool': k, 'aria-pressed': String(pressed(k)), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('se.hint.' + WORD[k]) }, ICON[k])));
    const list = edits();
    const rows = list.map((e, i) => {
      const st = stateOf(i);
      const li = el('li', { className: 'cv-sf-edit' + (st === 'dormant' ? ' is-dormant' : ''), 'data-sf-edit': String(i), 'data-sf-state': st },
        el('span', {}, describe(e), st === 'dormant' ? el('em', { className: 'cv-note' }, ' ' + t('se.dormant')) : null),
        ' ', el('button', { type: 'button', className: 'cv-x btn-icon-cc', 'aria-label': t('se.row.remove'), 'data-sf-remove': String(i), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('se.row.remove'), onclick: () => removeEdit(i) }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })));
      li.addEventListener('mouseenter', () => { hot = i; ctx.redraw(); }); li.addEventListener('mouseleave', () => { hot = -1; ctx.redraw(); });
      return li;
    });
    const hadZ = zIn ? zIn.value : '';
    zIn = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', className: 'cv-input', id: 'cv-sf-z', 'data-sf-z': '', placeholder: t('se.z.ph'), 'aria-label': t('tse.z'), style: 'width:8rem', value: hadZ });
    zIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); if (elevFrom) commitElevFromBox(); zIn.blur(); ctx.refocus?.(); }
      else if (e.key === 'Escape') { e.preventDefault(); elevFrom = null; zIn.blur(); ctx.refocus?.(); }
    });
    body.replaceChildren(
      el('p', { className: 'cv-note' }, t('se.lede')),
      tools,
      el('label', { className: 'cv-curvebar-r', for: 'cv-sf-z' }, el('span', {}, t('tse.z')), zIn),
      el('h3', { className: 'cv-h3' }, t('se.list', { n: list.length })),
      list.length ? el('ul', { className: 'cv-plainlist', 'data-sf-list': '' }, ...rows) : el('p', { className: 'cv-note', 'data-sf-empty': '' }, t('se.nolist')),
      el('div', { className: 'cv-actions' },
        btn(showOverlay ? t('tse.overlay.hide') : t('tse.overlay.show'), () => { showOverlay = !showOverlay; render(); ctx.redraw(); }, { 'data-sf-overlay': '', 'aria-pressed': String(showOverlay), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('tse.overlay.title') }, showOverlay ? 'bi-eye-slash' : 'bi-eye'),
        btn(t('se.reset'), () => resetAll(), { 'data-sf-reset': '', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('se.reset.title2') }, 'bi-arrow-repeat', 'btn-line btn-sm-cc btn-danger')));
    window.bootstrap?.Tooltip && dlg.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: dlg }); } catch { /* none */ } });
  }
  function open() {
    if (dlg) { render(); return; }
    const hid = 'cv-sf-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('se.close'), 'data-sf-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-sf-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('edit-surface'); } }, t('se.help'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-sf-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('se.title')), close), el('div', { className: 'cv-dlg-body', 'data-sf-body': '' }), el('div', { className: 'cv-dlg-foot' }, help)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-sf-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('se.dock.left'), right: t('se.dock.right'), float: t('se.dock.float') } });
    render();
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) listen(); const ae = dlg?.ownerDocument.activeElement; if (dlg && (!dlg.contains(ae) || !ae.matches('input'))) render(); }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; zIn = null; moveFrom = elevFrom = null; if (TOOLS.includes(ctx.tool())) ctx.setTool('select'); ctx.refocus?.(); ctx.redraw(); }

  function command(c) {
    if (c !== ctx.tool()) { moveFrom = elevFrom = null; ghost = null; }
    if (c === 'edit-boundary') { selectBoundary(); return true; }
    if (c === 'remove-boundary') { removeBoundary(); return true; }   // 0.15 FX.1072
    if (c === 'extract-boundary') { extractBoundaryCmd(); return true; }
    if (c === 'sf-reset') { open(); resetAll(); return true; }
    if (!TOOLS.includes(c)) return false;
    open();
    ctx.setTool(ctx.tool() === c ? 'select' : c);
    render();
    return true;
  }
  let lastTool = null;
  function updateTools() {
    if (lastTool !== null && lastTool !== ctx.tool()) { moveFrom = elevFrom = null; ghost = null; }
    lastTool = ctx.tool();
    for (const b of ctx.root.querySelectorAll('[data-cmd^="sf-"]')) {
      if (!TOOLS.includes(b.dataset.cmd)) continue;
      b.setAttribute(b.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(ctx.tool() === b.dataset.cmd));
    }
    dlg?.querySelectorAll('[data-sf-tool]').forEach((b) => b.setAttribute('aria-pressed', String(ctx.tool() === b.dataset.sfTool)));
  }
  return { removeBoundary, extractBoundary: extractBoundaryCmd, command, ownsTool: (tl) => TOOLS.includes(tl), click, backspace, cancel, pendingGrip, finish, pick, grip, props, overlay, updateTools, hints, open, close: shut, edits, describe };
}

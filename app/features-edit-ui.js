/* SPDX-License-Identifier: Apache-2.0 */
/**
 * features-edit-ui.js — the parts of a feature line's page added in 0.12 (features-ui.js creates one and uses it):
 *
 *   SU.2168 (suggestion #2168) tangent curves by PI (featureline-pi.js):
 *     the curve bar of the Feature line tool `[data-fl-curvebar]`: Curve on/off `[data-fl-curve-toggle]` (key C), the radius
 *     `[data-fl-curve-r]`, "Radius from a point" `[data-fl-curve-pick]` (key R); resolve(draft, closed) for finish();
 *     draftOverlay() the line being drawn with its curves; grip() by PI; overlayMarks() the selected line's PIs and any
 *     joint that is not tangent; curvesBlock(f) in Properties: the PI table `[data-fl-pi-table]` (radius `[data-fl-pi-r=k]`,
 *     move `[data-fl-pi-pick=k]`, radius through a point `[data-fl-pi-through=k]`) and Make tangent `[data-fl-tangent]`.
 *   SU.2115 (suggestion #2115) editBlock(f): Trim `[data-fl-trim]`, Extend `[data-fl-extend]`, Break `[data-fl-break]`,
 *     Join `[data-fl-join]`, Reverse `[data-fl-reverse]` (featureline-edit.js); each is one undo step.
 *
 *   createFeatureExtras(ctx, { find, edit })   ctx as features-ui.js gets it, plus ctx.draw = { ST, redraw(), focusPlan(),
 *     toggleArc() } and ctx.terrainsOf(state) (terrains.js hooks: a line that is cut in two stays in its terrains)
 */

import { t } from './i18n.js';
import { flatten, segments, stations, nearestOnFeature, parseArc, removeVertex } from './featureline.js';
import { filletPis, nodesOf, movePi, setPiRadius, radiusThrough, radiusThroughNode, nonTangent, makeTangent } from './featureline-pi.js';
import { trimFeature, extendFeature, breakFeature, joinFeatures, reverseFeature } from './featureline-edit.js';
import { fixed, unitOf } from './units.js';

export function createFeatureExtras(ctx, { find, edit }) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => ctx.units();
  const D = () => ctx.draw || {};
  const doc = () => ctx.root?.ownerDocument || document;
  const ST = () => D().ST || {};
  const errWords = (problem, n) => { const k = 'fl.curve.err.' + problem, w = t(k, { n }); return w === k ? t('fl.curve.err.other') : w; };
  const defaultRadius = () => (U() === 'm' ? 30 : 100);
  const radius = () => { const s = ST(); if (!(s.flRadius > 0)) s.flRadius = defaultRadius(); return s.flRadius; };

  // ------------------------------------------------------------------ the curve bar (drawing)
  let bar = null, rIn = null;
  function curveBar() {
    if (bar) return bar;
    rIn = el('input', { type: 'text', className: 'cv-input', id: 'cv-fl-curve-r', 'data-fl-curve-r': '', inputMode: 'decimal', autocomplete: 'off', 'aria-label': t('fl.curve.radius') });
    const setR = () => {
      const v = Number(String(rIn.value).trim()), s = ST();
      if (!(v > 0) || !Number.isFinite(v)) { rIn.value = String(Number(radius().toFixed(4))); ctx.say(t('fl.curve.radius.bad')); return; }
      s.flRadius = v;
      const last = s.draft?.[s.draft.length - 1];
      if (s.flArc && last && last.r > 0) last.r = v;   // the curve at the vertex just placed is still open to change
      ctx.say(t('fl.curve.radius.set', { r: fixed(v, 2), u: unitOf(U()).short }));
      D().redraw?.();
    };
    rIn.addEventListener('change', setR);
    rIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); rIn.blur(); D().focusPlan?.(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rIn.value = String(Number(radius().toFixed(4))); D().focusPlan?.(); } });
    bar = el('div', { className: 'cv-curvebar', 'data-fl-curvebar': '', role: 'group', 'aria-label': t('fl.curve.bar') },
      el('button', { type: 'button', className: 'cv-tool', 'data-fl-curve-toggle': '', 'aria-pressed': 'false', title: t('fl.curve.toggle.title'), onclick: () => { D().toggleArc?.(); D().focusPlan?.(); } }, el('i', { className: 'bi bi-bezier2', 'aria-hidden': 'true' }), el('span', {}, t('fl.curve.toggle'))),
      el('label', { className: 'cv-curvebar-r', for: 'cv-fl-curve-r' }, el('span', {}, t('fl.curve.radius')), rIn, el('span', { className: 'cv-unit', 'data-fl-curve-unit': '' }, '')),
      el('button', { type: 'button', className: 'cv-tool', 'data-fl-curve-pick': '', 'aria-pressed': 'false', title: t('fl.curve.pick.title'), onclick: () => { armRadiusPoint(); D().focusPlan?.(); } }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }), el('span', {}, t('fl.curve.pick'))));
    bar.hidden = true;
    return bar;
  }
  function syncCurveBar() {
    if (!bar) return;
    const s = ST(), on = s.tool === 'feature';
    if (bar.hidden === on) bar.hidden = !on;
    if (!on) return;
    const tg = bar.querySelector('[data-fl-curve-toggle]'), pk = bar.querySelector('[data-fl-curve-pick]'), un = bar.querySelector('[data-fl-curve-unit]');
    if (tg.getAttribute('aria-pressed') !== String(!!s.flArc)) tg.setAttribute('aria-pressed', String(!!s.flArc));
    if (pk.getAttribute('aria-pressed') !== String(!!s.flRPick)) pk.setAttribute('aria-pressed', String(!!s.flRPick));
    if (pk.disabled !== !s.flArc) pk.disabled = !s.flArc;
    if (rIn.disabled !== !s.flArc) rIn.disabled = !s.flArc;
    const u = unitOf(U()).short;
    if (un.textContent !== u) un.textContent = u;
    const want = String(Number(radius().toFixed(4)));
    if (document.activeElement !== rIn && rIn.value !== want) rIn.value = want;
  }
  /** R, or the bar's button: the next click is a point the curve at the last PI with a line on both sides passes through. */
  function armRadiusPoint() {
    const s = ST();
    if (s.tool !== 'feature' || !s.flArc) return;
    if (s.flRPick) { s.flRPick = false; ctx.say(t('fl.curve.pick.off')); D().redraw?.(); return; }
    if ((s.draft?.length || 0) < 3) { ctx.say(t('fl.curve.pick.need')); return; }
    s.flRPick = true;
    ctx.say(t('fl.curve.pick.armed', { n: s.draft.length - 1 }));
    D().redraw?.();
  }
  /** The click that follows: the radius of the curve at the vertex before the last one, from the point clicked. */
  function radiusPoint(at) {
    const s = ST(), d = s.draft || [], k = d.length - 2;
    s.flRPick = false;
    if (k < 1) { ctx.say(t('fl.curve.pick.need')); return false; }
    const r = radiusThrough(d[k - 1], d[k], d[k + 1], at);
    if (!r) { ctx.say(t('fl.curve.pick.outside', { n: k + 1 })); D().redraw?.(); return false; }
    const trial = d.map((p, i) => (i === k ? { ...p, r } : p));
    const res = filletPis(trial, false);
    if (res.problem) { ctx.say(errWords(res.problem, k + 1)); D().redraw?.(); return false; }
    d[k].r = r; s.flRadius = r;
    ctx.say(t('fl.curve.pick.done', { n: k + 1, r: fixed(r, 2), u: unitOf(U()).short }));
    D().redraw?.();
    return true;
  }
  /** finish(): the PIs drawn (with elevations by now) → the line's vertices. { pts } or { problem: words }. */
  function resolve(pis, closed) {
    if (!pis.some((p) => p.r > 0)) return { pts: pis.map(({ r, ...q }) => q), curves: 0 };
    const res = filletPis(pis, closed);
    if (res.problem) return { pts: null, problem: errWords(res.problem, res.at + 1) };
    return { pts: res.pts, curves: res.pts.filter((p) => p.b).length };
  }
  /** The line being drawn: its curves as they will be, the PIs joined by a thin dashed line. */
  function draftOverlay(c2d, S, C, draft, cursor) {
    const pis = draft.map((p) => ({ x: p.x, y: p.y, z: 0, r: p.r }));
    if (cursor) pis.push({ x: cursor.x, y: cursor.y, z: 0 });
    const res = pis.length >= 2 ? filletPis(pis, false) : { pts: null };
    const line = (pts) => { c2d.beginPath(); pts.forEach((p, i) => { const q = S(p); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.stroke(); };
    if (res.pts) line(flatten({ pts: res.pts, closed: false }));
    else if (pis.length >= 2) { c2d.save(); c2d.strokeStyle = C.red || C.orange; c2d.setLineDash([6, 4]); line(pis); c2d.restore(); }   // the curves do not fit as it stands
    if (pis.some((p) => p.r > 0) && res.pts) { c2d.save(); c2d.lineWidth = 1; c2d.globalAlpha = 0.6; c2d.setLineDash([3, 4]); line(pis); c2d.restore(); }
    const s = ST();
    if (s.flRPick && draft.length >= 3) { const q = S(draft[draft.length - 2]); c2d.save(); c2d.strokeStyle = C.orange; c2d.lineWidth = 2; c2d.beginPath(); c2d.arc(q.x, q.y, 9, 0, Math.PI * 2); c2d.stroke(); c2d.restore(); }
  }

  // ------------------------------------------------------------------ the selected line: grips and marks by PI
  let live = null;   // { id, list } while a grip of a line with curves may be dragged
  function grip(sel, base) {
    const f = sel?.kind === 'feature' ? find(sel.id) : null;
    if (!f) return null;
    const N = nodesOf(f);
    if (!N.some((d) => d.curve)) { live = null; return base; }
    const list = N.map((d) => ({ x: d.x, y: d.y }));
    live = { id: f.id, list };
    return { list, label: base.label, get: () => null, keys: base.keys, apply: (i, x, y) => {
      live = null;
      const cur = find(sel.id), r = cur && movePi(cur, i, x, y);
      if (!r?.f) { ctx.say(errWords(r?.problem || 'other', i + 1)); D().redraw?.(); return; }
      edit(sel.id, base.label, () => r.f);
    } };
  }
  function overlayMarks(c2d, toScreen, C, f, font) {
    const N = nodesOf(f), S = (p) => toScreen(p.x, p.y);
    c2d.save();
    // a PI being dragged: the line as it would be
    if (live && live.id === f.id && live.list.length === N.length) {
      const i = N.findIndex((d, k) => d.x !== live.list[k].x || d.y !== live.list[k].y);
      if (i >= 0) {
        const r = movePi(f, i, live.list[i].x, live.list[i].y);
        c2d.lineWidth = 2; c2d.setLineDash([6, 4]); c2d.strokeStyle = r.f ? C.action : (C.red || C.orange);
        c2d.beginPath();
        (r.f ? flatten(r.f) : [...live.list, ...(f.closed ? [live.list[0]] : [])]).forEach((p, k) => { const q = S(p); k ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); });
        c2d.stroke(); c2d.setLineDash([]);
      }
    }
    c2d.font = '600 11px ' + font; c2d.textBaseline = 'bottom'; c2d.textAlign = 'left';
    for (const d of N) {
      if (!d.curve) continue;
      const pc = S(f.pts[d.pc]), pt = S(f.pts[d.pt]), q = S(d);
      c2d.strokeStyle = C.action; c2d.lineWidth = 1; c2d.setLineDash([4, 4]);
      c2d.beginPath(); c2d.moveTo(pc.x, pc.y); c2d.lineTo(q.x, q.y); c2d.lineTo(pt.x, pt.y); c2d.stroke(); c2d.setLineDash([]);
      c2d.fillStyle = C.bg; c2d.lineWidth = 1.5;
      c2d.beginPath(); c2d.moveTo(q.x, q.y - 6); c2d.lineTo(q.x + 5.5, q.y + 4.5); c2d.lineTo(q.x - 5.5, q.y + 4.5); c2d.closePath(); c2d.fill(); c2d.stroke();
      const txt = t('fl.curve.mark', { n: d.k + 1, r: fixed(d.r, 2) }), w = c2d.measureText(txt).width;
      c2d.fillStyle = C.bg; c2d.globalAlpha = 0.85; c2d.fillRect(q.x + 8, q.y - 15, w + 4, 13); c2d.globalAlpha = 1;
      c2d.fillStyle = C.action; c2d.fillText(txt, q.x + 10, q.y - 3);
    }
    for (const j of nonTangent(f)) {   // a broken-back joint: ringed in the warning colour
      const q = S(f.pts[j.v]);
      c2d.strokeStyle = C.red || C.orange; c2d.lineWidth = 2.5; c2d.beginPath(); c2d.arc(q.x, q.y, 9, 0, Math.PI * 2); c2d.stroke();
      c2d.beginPath(); c2d.moveTo(q.x - 5, q.y - 5); c2d.lineTo(q.x + 5, q.y + 5); c2d.moveTo(q.x + 5, q.y - 5); c2d.lineTo(q.x - 5, q.y + 5); c2d.stroke();
    }
    c2d.restore();
  }

  /** The radius box of node k (a PI or a corner), shared by the Vertices table and the Curves (by PI) table (0.12 pass 163):
   *  a radius is a FILLET at that vertex taken as the PI: both tangents and the PI stay, PC and PT slide along them; empty
   *  takes the curve out back to the PI; a radius that does not fit is refused with the same words. One undo step. */
  function radiusAt(fid, k) {
    return (v) => {
      const s = String(v ?? '').trim(), p = s === '' ? { r: 0 } : parseArc(s, true);
      if (!p || !Number.isFinite(p.r) || p.r < 0) return false;
      const cur = find(fid), res = cur && setPiRadius(cur, k, p.r);
      if (!res?.f) { ctx.say(errWords(res?.problem || 'other', k + 1)); return false; }
      if (res.f === cur) return true;
      edit(fid, t(p.r ? 'fl.undo.curve.radius' : 'fl.undo.curve.remove', { n: k + 1 }), () => res.f);
      // the rows change (a PI and its PC and PT appear or go, stations move): the panel is not rebuilt under typing, so leave the box
      try { const a = doc().activeElement; if (a && a.closest?.('table')) a.blur(); } catch { /* */ }
      return true;
    };
  }
  /** The line with PI k taken out altogether (its curve first, then the vertex), for one undo step. null when too few vertices are left. */
  function removePi(f, k) {
    const a = setPiRadius(f, k, 0);
    if (!a.f) return null;
    const nn = nodesOf(a.f)[k];
    return nn && !nn.curve ? removeVertex(a.f, nn.v) : null;
  }
  /** The vertex table's Arc cell for a segment that is a PI curve (kept for the callers of 0.12 builds before pass 163). */
  function arcCell(f, i) {
    const node = nodesOf(f).find((d) => d.curve && d.pc === i);
    return node ? radiusAt(f.id, node.k) : null;
  }

  /** Properties: the line's PIs — a radius at each corner or curve — and what is not tangent. */
  function curvesBlock(f) {
    const out = [], id = f.id, u = unitOf(U()), N = nodesOf(f), bad = nonTangent(f);
    const rows = N.filter((d) => d.curve || d.canCurve);
    if (!rows.length && !bad.length) return out;
    out.push(el('h3', { className: 'cv-h3' }, t('fl.curve.head')));
    if (bad.length) {
      out.push(el('div', { className: 'cv-report is-error', 'data-fl-nontangent': '' }, el('ul', {}, el('li', {}, t('fl.curve.bad', { n: bad.length, list: bad.map((j) => j.v + 1).join(', ') })))));
      out.push(el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-tangent': '', onclick: () => {
        const cur = find(id), r = cur && makeTangent(cur);
        if (!r || !r.fixed) { ctx.say(t('fl.curve.tangent.none')); return; }
        edit(id, t('fl.undo.curve.tangent'), () => r.f);
        ctx.say(t('fl.curve.tangent.done', { n: r.fixed }) + (r.left ? ' ' + t('fl.curve.tangent.left', { n: r.left }) : ''));
      } }, t('fl.curve.tangent'))));
    }
    if (rows.length) {
      const tbody = el('tbody');
      for (const d of rows) {
        const setR = radiusAt(id, d.k);
        const rBox = ctx.numInput(d.curve ? String(Number(d.r.toFixed(4))) : '', setR, { label: t('fl.curve.radius.of', { n: d.k + 1 }), text: true, calc: false, width: '5rem' });
        rBox.querySelector?.('input')?.setAttribute('data-fl-pi-r', String(d.k));
        if (rBox.tagName === 'INPUT') rBox.setAttribute('data-fl-pi-r', String(d.k));
        const move = ctx.pickBtn(t('fl.curve.pick.pi', { n: d.k + 1 }), (pt) => {
          const cur = find(id), res = cur && movePi(cur, d.k, pt.x, pt.y);
          if (!res?.f) { ctx.say(errWords(res?.problem || 'other', d.k + 1)); return; }
          edit(id, t('fl.undo.curve.move', { n: d.k + 1 }), () => res.f);
        }, { 'data-fl-pi-pick': String(d.k) });
        const through = el('button', { type: 'button', className: 'btn-line btn-sm-cc cv-pick', 'data-fl-pi-through': String(d.k), title: t('fl.curve.through', { n: d.k + 1 }), 'aria-label': t('fl.curve.through', { n: d.k + 1 }), onclick: () => ctx.armPick(t('fl.curve.through.what', { n: d.k + 1 }), (pt) => {
          const cur = find(id), r = cur && radiusThroughNode(cur, d.k, pt);
          if (!r) { ctx.say(t('fl.curve.pick.outside', { n: d.k + 1 })); return; }
          const res = setPiRadius(cur, d.k, r);
          if (!res.f) { ctx.say(errWords(res.problem, d.k + 1)); return; }
          edit(id, t('fl.undo.curve.radius', { n: d.k + 1 }), () => res.f);
          ctx.say(t('fl.curve.pick.done', { n: d.k + 1, r: fixed(r, 2), u: u.short }));
        }) }, el('i', { className: 'bi bi-bullseye', 'aria-hidden': 'true' }));
        const tr = el('tr', { 'data-fl-pi-row': String(d.k) }, el('td', { className: 'cv-pickcell' }, move), el('td', {}, String(d.k + 1)),
          el('td', {}, el('div', { className: 'cv-row' }, rBox, through)),
          el('td', { className: 'num' }, d.curve ? fixed((d.delta * 180) / Math.PI, 4) + '°' + (d.left ? ' ' + t('fl.curve.left') : ' ' + t('fl.curve.right')) : '—'),
          el('td', { className: 'num' }, d.curve ? fixed(d.T, 2) : '—'), el('td', { className: 'num' }, d.curve ? fixed(d.L, 2) : '—'));
        const on = () => ctx.hot(() => { const n = nodesOf(find(id) || f)[d.k]; return n ? { x: n.x, y: n.y } : null; }), off = () => ctx.hot(null);
        tr.addEventListener('mouseenter', on); tr.addEventListener('mouseleave', off); tr.addEventListener('focusin', on); tr.addEventListener('focusout', off);
        tbody.append(tr);
      }
      out.push(el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', 'data-fl-pi-table': '' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, el('span', { className: 'visually-hidden' }, t('fl.curve.col.move'))), el('th', { scope: 'col' }, t('fl.curve.col.pi')), el('th', { scope: 'col' }, t('fl.curve.col.radius', { u: u.short })),
          el('th', { scope: 'col', className: 'num' }, t('fl.curve.col.delta')), el('th', { scope: 'col', className: 'num' }, t('fl.curve.col.t')), el('th', { scope: 'col', className: 'num' }, t('fl.curve.col.l')))), tbody)));
      out.push(el('p', { className: 'cv-note' }, t('fl.curve.note')));
    }
    return out;
  }

  // ------------------------------------------------------------------ trim, extend, break, join, reverse (SU.2115)
  const others = (id) => (P().state.features || []).filter((x) => x.id !== id);
  const nearestOther = (id, pt) => { let best = null; for (const g of others(id)) { const h = nearestOnFeature(g, pt.x, pt.y); if (h && (!best || h.d < best.d)) best = { g, d: h.d }; } return best?.g || null; };
  /** The line `id` becomes `parts[0]`; any further parts are new lines beside it (in the same terrains). One undo step. */
  function replaceWith(id, parts, label, { drop = null } = {}) {
    const p = P(), f = find(id), ids = parts.slice(1).map(() => p.nextId('f'));
    p.change(label, (s) => {
      const i = s.features.findIndex((x) => x.id === id);
      if (i < 0) return;
      const plain = ({ slopeFrom, ...q }) => q;   // 0.16: a trimmed, extended, broken, joined or reversed line is no longer tied to its slope source
      s.features[i] = { ...plain(parts[0]), id };
      parts.slice(1).forEach((q, k) => s.features.splice(i + 1 + k, 0, { ...plain(q), id: ids[k], name: (f.name + ' (' + (k + 2) + ')').slice(0, 120) }));
      if (drop) s.features = s.features.filter((x) => x.id !== drop);
      for (const tn of ctx.terrainsOf?.(s) || []) {
        const at = tn.features.indexOf(id);
        if (at >= 0 && ids.length) tn.features.splice(at + 1, 0, ...ids);
        if (drop) { const d = tn.features.indexOf(drop); if (d >= 0) { if (tn.features.includes(id)) tn.features.splice(d, 1); else tn.features[d] = id; } if (tn.boundary === drop) tn.boundary = null; tn.holes = (tn.holes || []).filter((h) => h !== drop); }
      }
    });
    return ids;
  }
  /** FX.802: the five edits as functions of one line's id (the Feature lines commands run them after the line is picked; editBlock's buttons too). */
  function editActions(id) {
    const u = unitOf(U());
    const need = () => { if (others(id).length) return true; ctx.say(t('fl.ed.need.other')); return false; };
    const trim = () => { if (!need()) return; ctx.armPick(t('fl.ed.pick.cutter'), (pt) => {
      const g = nearestOther(id, pt);
      if (!g) return;
      ctx.say(t('fl.ed.trim.against', { name: g.name }));
      ctx.armPick(t('fl.ed.pick.part'), (p2) => {
        const cur = find(id), cut = find(g.id), r = cur && cut && trimFeature(cur, cut, p2);
        if (!r || r.problem) { ctx.say(t('fl.ed.err.' + (r?.problem || 'none'), { name: g.name })); return; }
        replaceWith(id, r.parts, t('fl.undo.trim'));
        ctx.select({ kind: 'feature', id });
        ctx.say(t(r.parts.length > 1 ? 'fl.ed.trim.done2' : 'fl.ed.trim.done', { name: g.name }));
      });
    }); };
    const extend = () => { if (!need()) return; ctx.armPick(t('fl.ed.pick.boundary'), (pt) => {
      const g = nearestOther(id, pt), cur = find(id);
      if (!g || !cur) return;
      let r = extendFeature(cur, g, pt);
      if (r.problem === 'none') { const far = Math.hypot(pt.x - cur.pts[0].x, pt.y - cur.pts[0].y) < Math.hypot(pt.x - cur.pts[cur.pts.length - 1].x, pt.y - cur.pts[cur.pts.length - 1].y) ? cur.pts[cur.pts.length - 1] : cur.pts[0]; r = extendFeature(cur, g, far); }   // the other end
      if (r.problem) { ctx.say(t('fl.ed.err.ext.' + r.problem, { name: g.name })); return; }
      edit(id, t('fl.undo.extend'), () => r.f);
      ctx.say(t('fl.ed.extend.done', { name: g.name, d: fixed(r.by, 2), u: u.short }));
    }); };
    const brk = () => ctx.armPick(t('fl.ed.pick.break'), (pt) => {
      const cur = find(id), h = cur && nearestOnFeature(cur, pt.x, pt.y);
      if (!h) return;
      const s = stations(cur)[h.i] + h.u * segments(cur)[h.i].len, parts = breakFeature(cur, s);
      if (!parts) { ctx.say(t('fl.ed.err.break')); return; }
      replaceWith(id, parts, t('fl.undo.break'));
      ctx.select({ kind: 'feature', id });
      ctx.say(t(parts.length > 1 ? 'fl.ed.break.done' : 'fl.ed.break.opened'));
    });
    const join = () => { if (!need()) return; ctx.armPick(t('fl.ed.pick.join'), (pt) => {
      const g = nearestOther(id, pt), cur = find(id);
      if (!g || !cur) return;
      const r = joinFeatures(cur, g);
      if (r.problem) { ctx.say(t('fl.ed.err.join.' + r.problem)); return; }
      replaceWith(id, [r.f], t('fl.undo.join'), { drop: g.id });
      ctx.select({ kind: 'feature', id });
      ctx.say(r.gap > 1e-3 ? t('fl.ed.join.gap', { name: g.name, d: fixed(r.gap, 2), dz: fixed(r.dz, 2), u: u.short }) : t('fl.ed.join.done', { name: g.name }) + (Math.abs(r.dz) > 0.005 ? ' ' + t('fl.ed.join.step', { dz: fixed(r.dz, 2), u: u.short }) : ''));
    }); };
    const reverse = () => { if (edit(id, t('fl.undo.reverse'), (x) => reverseFeature(x))) ctx.say(t('fl.ed.reverse.done')); };
    return { trim, extend, brk, join, reverse };
  }
  function editBlock(f) {
    const id = f.id, a = editActions(id);
    const btn = (attr, icon, label, fn) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', [attr]: '', onclick: fn }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    return [el('h3', { className: 'cv-h3' }, t('fl.ed.head')),
      el('div', { className: 'cv-actions', 'data-fl-edit': '' }, btn('data-fl-trim', 'bi-scissors', t('fl.ed.trim'), a.trim), btn('data-fl-extend', 'bi-arrow-bar-right', t('fl.ed.extend'), a.extend),
        btn('data-fl-break', 'bi-slash-lg', t('fl.ed.break'), a.brk), btn('data-fl-join', 'bi-link-45deg', t('fl.ed.join'), a.join), btn('data-fl-reverse', 'bi-arrow-left-right', t('fl.ed.reverse'), a.reverse)),
      el('p', { className: 'cv-note' }, t('fl.ed.note'))];
  }


  return { curveBar, syncCurveBar, armRadiusPoint, radiusPoint, resolve, draftOverlay, grip, overlayMarks, arcCell, radiusAt, removePi, curvesBlock, editBlock, editActions, radius, replaceWith };
}

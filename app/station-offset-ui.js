/* SPDX-License-Identifier: Apache-2.0 */
/**
 * station-offset-ui.js — Civil input (0.13.1 s-2578 as "Station and offset input"; 0.15 FX.1073 s-2676: renamed, northing and easting, an optional elevation).
 * A switch that opens a small panel. While it is on, any command that waits for a point (a survey point, feature line, pad, parcel, alignment, ramp,
 * building mass, fence, parking lot, a Drawing tool, or a Pick button) can take the typed point in place of a click on the plan: the panel hands the plan
 * point to the command exactly as a click would, so there is one way each command gets a point. The numbers are station-offset.js
 * (bin/test-civilcraft-surface-1209.mjs, bin/test-civilcraft-input-1211.mjs).
 *
 *   createStationOffset(ctx) → { command(c) → handled, isOn(), updateTools(), overlay(c2d, toScreen, C), open(), close(), last(point) }
 *   ctx = { root, el, project: () => Project, units, say, selection(), armPick(label, cb, extra), tol(), feed(point, z) → bool (the command took it), redraw(),
 *           planEl, relayout, refocus, lastPoint() → { x, y } | null, tool: () => tool }      z = the typed elevation, or null (each command's own rule stands)
 *
 * Command `station-offset` (typed CIVILINPUT; STAOFFSETINPUT and SOINPUT stay as aliases; a switch: pressed = on). Panel `[data-so-panel]`:
 * a choice `[data-so-mode="sta"|"ne"]` (remembered in localStorage cc-civil-input-mode); Station and offset: alignment `[data-so-al]` (a list) and Pick `[data-so-pick]`,
 * Station `[data-so-sta]`, Offset `[data-so-off]` (right of the line is +, "L 3" is 3 to the left); Northing and easting: Northing `[data-so-north]`,
 * Easting `[data-so-east]` (the project's units); Elevation check box `[data-so-z-on]` and box `[data-so-z]`; "Use point" `[data-so-go]` (Enter in any box does it);
 * folded, Bearing `[data-so-brg]` + Distance `[data-so-dist]` from the last point with "Next point" `[data-so-next]`. `[data-so-where]` reads the other
 * way of writing the point (northing and easting for a station, station and offset for a northing and easting). Closing the panel turns it off.
 */
import { t } from './i18n.js';
import { fixed, formatStation, unitOf } from './units.js';
import { floatPanel } from './float-panel.js';
import { nearestAlignment } from './alignment-pick.js';
import * as SO from './station-offset.js';

const MODE_KEY = 'cc-civil-input-mode';
const readMode = () => { try { return localStorage.getItem(MODE_KEY) === 'ne' ? 'ne' : 'sta'; } catch { return 'sta'; } };

export function createStationOffset(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let dlg = null, fp = null, off = null, heard = null, aid = null, staIn, offIn, northIn, eastIn, zBox, zIn, brgIn, distIn, where, note, sel, preview = null, lastIn = null;
  let mode = readMode(), staBlock, neBlock, modeBtns = {};
  const alist = () => P().state.alignments || [];
  const alOf = () => { const a = alist().find((x) => x.id === aid) || null; return a; };
  const built = () => { const a = alOf(); const al = a && P().alignment(a); return al?.ok ? al : null; };
  const U = () => unitOf(ctx.units());

  function setMode(m) {
    mode = m === 'ne' ? 'ne' : 'sta';
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* private window: the choice is for this session */ }
    for (const [k, b] of Object.entries(modeBtns)) b.setAttribute('aria-pressed', String(k === mode));
    if (staBlock) staBlock.hidden = mode !== 'sta';
    if (neBlock) neBlock.hidden = mode !== 'ne';
    refreshNote(); compute();
    (mode === 'ne' ? northIn : staIn)?.focus?.();
  }
  function setAlignment(id) {
    aid = id;
    if (sel && sel.value !== id) sel.value = id || '';
    refreshNote(); compute();
  }
  function refreshNote() {
    if (!note) return;
    const al = built();
    note.textContent = al ? t('so.range', { a: formatStation(al.start, ctx.units()), b: formatStation(al.end, ctx.units()) }) : alist().length ? t('so.bad') : mode === 'ne' ? '' : t('so.none');
  }
  /** The typed elevation: { on, z } with z a number, or null when the box is off; `bad` when it is on and not a number. */
  function readZ() {
    if (!zBox?.checked) return { on: false, z: null, bad: false };
    const z = SO.readCoord(zIn.value, ctx.units());
    return z === null ? { on: true, z: null, bad: true } : { on: true, z, bad: false };
  }
  /** What the boxes make: { x, y, sta?, off? } or null (and the readout says why). */
  function compute() {
    preview = null;
    const al = built();
    if (where) where.textContent = '';
    let pt = null;
    if (mode === 'sta') {
      if (al && staIn && staIn.value.trim()) {
        const sta = SO.readStation(staIn.value, ctx.units()), o = offIn.value.trim() === '' ? 0 : SO.readOffset(offIn.value);
        if (sta === null) where.textContent = t('so.err.sta');
        else if (o === null) where.textContent = t('so.err.off');
        else {
          const r = SO.pointAt(al, sta, o);
          if (!r.ok) where.textContent = t(r.why === 'range' ? 'so.err.range' : 'so.err.sta');
          else { pt = { x: r.x, y: r.y, sta, off: o }; where.textContent = t('ci.where.sta', { n: fixed(r.y, 3), e: fixed(r.x, 3) }); }
        }
      }
    } else if (northIn && (northIn.value.trim() || eastIn.value.trim())) {
      const n = SO.readCoord(northIn.value, ctx.units()), e = SO.readCoord(eastIn.value, ctx.units());
      if (n === null) where.textContent = t('ci.err.north');
      else if (e === null) where.textContent = t('ci.err.east');
      else {
        pt = { x: e, y: n };
        const r = al ? SO.stationOffsetOf(al, e, n) : null;
        if (r?.ok) {
          pt.sta = r.sta; pt.off = r.off;
          where.textContent = t(r.outside ? 'ci.where.ne.out' : 'ci.where.ne', { sta: formatStation(r.sta, ctx.units()), off: fixed(Math.abs(r.off), 2), side: t(Math.abs(r.off) < 0.005 ? 'ci.side.on' : r.off > 0 ? 'ci.side.r' : 'ci.side.l') });
        } else where.textContent = t('ci.where.ne.none');
      }
    }
    if (pt) preview = { x: pt.x, y: pt.y };
    ctx.redraw();
    return pt;
  }
  /** Hand a plan point (and the typed elevation, when the box is checked) to the command waiting for one. */
  function feedPoint(p, said, z) {
    if (ctx.feed(p, z)) { lastIn = { x: p.x, y: p.y }; ctx.say(said + (z !== null && z !== undefined ? t('ci.used.z', { z: fixed(z, 3) }) : '')); return true; }
    ctx.say(t('so.nocmd'));
    return false;
  }
  function go() {
    const zr = readZ();
    const p = compute();
    if (!p) {
      if (mode === 'sta' && !built()) ctx.say(t(alist().length ? 'so.bad' : 'so.none'));
      else ctx.say(where?.textContent || t(mode === 'ne' ? 'ci.err.north' : 'so.err.sta'));
      return;
    }
    if (zr.bad) { ctx.say(t('ci.err.z')); if (where) where.textContent = t('ci.err.z'); zIn?.focus?.(); return; }
    const said = mode === 'ne' ? t('ci.used.ne', { n: fixed(p.y, 3), e: fixed(p.x, 3) }) : t('ci.used.sta', { sta: formatStation(p.sta, ctx.units()), off: fixed(p.off, 2), n: fixed(p.y, 3), e: fixed(p.x, 3) });
    if (feedPoint({ x: p.x, y: p.y }, said, zr.z)) (mode === 'ne' ? northIn : staIn).select?.();
  }
  function next() {
    const from = ctx.lastPoint?.() || lastIn;
    if (!from) { ctx.say(t('so.next.nofrom')); return; }
    const zr = readZ();
    if (zr.bad) { ctx.say(t('ci.err.z')); return; }
    const r = SO.fromBearing(from, brgIn.value, distIn.value, ctx.units());
    if (!r.ok) { ctx.say(t('so.err.' + r.why)); return; }
    feedPoint({ x: r.x, y: r.y }, t('ci.next.used', { n: fixed(r.y, 3), e: fixed(r.x, 3) }), zr.z);
  }
  function pickAlignment() {
    if (!alist().length) { ctx.say(t('so.none')); return; }
    const arm = () => ctx.armPick(t('so.pick.prompt'), (pt) => {
      const hit = nearestAlignment(P(), pt.raw || pt, ctx.tol());
      if (!hit) { ctx.say(t('ap.pick.miss')); arm(); return; }
      setAlignment(hit.id); ctx.say(t('so.picked', { name: hit.name }));
    }, { cancel: () => {} });
    arm();
  }
  function fillList() {
    if (!sel) return;
    sel.replaceChildren(...alist().map((a) => el('option', { value: a.id }, a.name)));
    if (!alist().some((a) => a.id === aid)) aid = (ctx.selection?.()?.kind === 'alignment' && ctx.selection().id) || alist()[0]?.id || null;
    sel.value = aid || '';
    sel.disabled = !alist().length;
  }
  const field = (d, label, ph) => { const i = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'aria-label': label, placeholder: ph, style: 'width:100%', ...d }); i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } }); return i; };
  function open() {
    if (dlg) { fillList(); refreshNote(); return; }
    const hid = 'cv-so-h';
    mode = readMode();
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('ci.close'), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('ci.close'), 'data-so-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    sel = el('select', { className: 'cv-select', 'data-so-al': '', 'aria-label': t('ci.al') });
    sel.addEventListener('change', () => setAlignment(sel.value));
    staIn = field({ 'data-so-sta': '', id: 'cv-so-sta' }, t('so.sta'), t('so.sta.ph'));
    offIn = field({ 'data-so-off': '', id: 'cv-so-off' }, t('so.off'), t('so.off.ph'));
    northIn = field({ 'data-so-north': '', id: 'cv-so-north', inputMode: 'decimal' }, t('ci.north'), t('ci.north.ph'));
    eastIn = field({ 'data-so-east': '', id: 'cv-so-east', inputMode: 'decimal' }, t('ci.east'), t('ci.east.ph'));
    zIn = field({ 'data-so-z': '', id: 'cv-so-z', inputMode: 'decimal', disabled: true }, t('ci.z.box'), t('ci.z.ph'));
    zBox = el('input', { type: 'checkbox', id: 'cv-so-zon', 'data-so-z-on': '' });
    zBox.addEventListener('change', () => { zIn.disabled = !zBox.checked; if (zBox.checked) zIn.focus(); compute(); });
    zBox.addEventListener('keydown', (e) => e.stopPropagation());
    brgIn = field({ 'data-so-brg': '', id: 'cv-so-brg' }, t('so.brg'), t('so.brg.ph'));
    distIn = field({ 'data-so-dist': '', id: 'cv-so-dist' }, t('so.dist'), t('so.dist.ph'));
    for (const i of [staIn, offIn, northIn, eastIn, zIn]) { i.addEventListener('input', compute); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); }
    for (const i of [brgIn, distIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); next(); } });
    where = el('p', { className: 'cv-note', 'data-so-where': '', 'aria-live': 'polite' }, '');
    note = el('p', { className: 'cv-note', 'data-so-range': '' }, '');
    const lab = (i, text) => el('label', { className: 'cv-curvebar-r', for: i.id, style: 'display:grid;gap:.2rem' }, el('span', {}, text), i);
    const mbtn = (m, key) => { const b = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-mode': m, 'aria-pressed': String(m === mode), onclick: () => setMode(m) }, t(key)); modeBtns[m] = b; return b; };
    const modeRow = el('div', { className: 'cv-curvebar-r', style: 'display:grid;gap:.2rem', role: 'group', 'aria-label': t('ci.mode') }, el('span', {}, t('ci.mode')), el('div', { className: 'cv-actions', style: 'display:grid;grid-template-columns:1fr 1fr;gap:.4rem' }, mbtn('sta', 'ci.mode.sta'), mbtn('ne', 'ci.mode.ne')));
    const alRow = el('div', { className: 'cv-curvebar-r', style: 'display:grid;gap:.2rem' }, el('span', {}, t('ci.al')), el('div', { className: 'cv-actions', style: 'display:grid;grid-template-columns:1fr auto;gap:.4rem' }, sel, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-pick': '', onclick: () => pickAlignment() }, el('i', { className: 'bi bi-cursor', 'aria-hidden': 'true' }), ' ', t('so.pick'))));
    staBlock = el('div', { 'data-so-block': 'sta', style: 'display:grid;gap:.5rem' }, lab(staIn, t('so.sta')), lab(offIn, t('so.off')));
    neBlock = el('div', { 'data-so-block': 'ne', style: 'display:grid;gap:.5rem' }, lab(northIn, t('ci.north')), lab(eastIn, t('ci.east')));
    staBlock.hidden = mode !== 'sta'; neBlock.hidden = mode !== 'ne';
    const zRow = el('div', { className: 'cv-curvebar-r', style: 'display:grid;gap:.2rem' }, el('div', { style: 'display:grid;grid-template-columns:auto 1fr;gap:.5rem;align-items:center' }, el('label', { className: 'cv-check', for: 'cv-so-zon' }, zBox, ' ', t('ci.z.on')), zIn), el('p', { className: 'cv-note' }, t('ci.z.note.s')));
    const brg = el('details', { className: 'cv-tn', 'data-so-more': '' },
      el('summary', { className: 'cv-tn-sum' }, t('so.more')),
      el('div', { className: 'cv-dlg-body', style: 'padding-top:.5rem' }, el('p', { className: 'cv-note' }, t('so.more.lede')), lab(brgIn, t('so.brg')), lab(distIn, t('so.dist')),
        el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-next': '', onclick: () => next() }, t('so.next')))));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-so-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(22rem,calc(100vw - 2rem));inset:9rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('ci.title')), close),
        el('div', { className: 'cv-dlg-body', 'data-so-body': '' },
          el('p', { className: 'cv-note' }, t('ci.lede.s')),
          modeRow, alRow, note, staBlock, neBlock, zRow, where,
          el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-go': '', onclick: () => go() }, t('so.go'))),
          brg)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    heard = P(); off = heard.on?.(() => { if (heard !== P()) { off?.(); heard = P(); off = heard.on?.(() => { fillList(); refreshNote(); compute(); }) || null; } fillList(); refreshNote(); compute(); }) || null;
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-so-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('ci.dock.left'), right: t('ci.dock.right'), float: t('ci.dock.float') } });
    fillList(); refreshNote();
    ctx.say(t('ci.on'));
    ctx.updateTools?.();
  }
  function shut() {
    if (!dlg) return;
    fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; preview = null; modeBtns = {};
    ctx.say(t('ci.off.said')); ctx.refocus?.(); ctx.redraw(); ctx.updateTools?.();
  }
  function command(c) {
    if (c !== 'station-offset') return false;
    if (dlg) shut(); else { open(); (mode === 'ne' ? northIn : staIn)?.focus(); }
    return true;
  }
  function updateTools() {
    for (const b of ctx.root.querySelectorAll('[data-cmd="station-offset"]')) b.setAttribute(b.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(!!dlg));
  }
  function overlay(c2d, S, C) {
    if (!dlg || !preview) return;
    const q = S(preview.x, preview.y);
    c2d.save(); c2d.strokeStyle = C.orange; c2d.lineWidth = 2;
    c2d.beginPath(); c2d.arc(q.x, q.y, 8, 0, Math.PI * 2); c2d.moveTo(q.x - 12, q.y); c2d.lineTo(q.x + 12, q.y); c2d.moveTo(q.x, q.y - 12); c2d.lineTo(q.x, q.y + 12); c2d.stroke();
    c2d.restore();
  }
  return { command, isOn: () => !!dlg, updateTools, overlay, open, close: shut, last: (p) => { lastIn = p ? { x: p.x, y: p.y } : null; } };
}

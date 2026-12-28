/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-groups-ui.js — the Feature groups dialog (0.13 FX.777, suggestion #2408): design objects made of feature lines and
 * points (feature-groups.js). Everything it changes is one undo step through project.change.
 *
 *   createFeatureGroups(ctx) → { command(c) → handled, open(id?), close(), featureBlock(f) → nodes (a feature line's Properties),
 *                                overlay(c2d, toScreen, colors), focus(id, { zoom, menu: { x, y } }), browserActions(id) → [{ label,
 *                                icon, run }], list(), current(), create(withLine), addLines(id, ids) }
 *   ctx = { root, el, project: () => Project, units, say, select({kind, id}), selection: () => sel | null, picked: () => Set of
 *           selected point numbers, redraw(), command(c), armPick(label, cb), fit(bounds), refocus(), planEl, relayout }
 *
 * Surface › More › Feature groups… (command `feature-groups`, typed FEATUREGROUPS or FGROUPS): a panel that is not modal
 * `[data-fg-explorer]`, so the plan stays usable beside it. `[data-fg-new]` makes a group; each is a `<details data-fg="<id>">` with
 * its switch `[data-fg-on="<id>"]`, its figures `[data-fg-stats="<id>"]`, its menu button `[data-fg-menu="<id>"]` (the same menu opens
 * on a right-click) and its members `[data-fg-member="<id>:<boundary|line>:<line id>"]`. The menu is `[data-fg-popup]` with items
 * `[data-fg-act="<what>"]`: add-sel, add-pick, add-points, boundary-sel, order, zoom, up, down, rename, clear-points, empty, delete.
 * Keys: F2 renames the open group, Delete removes the member that has focus, the arrow keys move through a menu.
 */

import { t } from './i18n.js';
import { fixed, unitOf, areaText } from './units.js';
import { nearestOnFeature } from './featureline.js';
import { floatPanel } from './float-panel.js';
import { membersOf } from './feature-groups.js';

export function createFeatureGroups(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const list = (s = P().state) => (s.featureGroups || []).filter((g) => !g.ix);   // s-3311: an intersection corridor has its own panel (intersection-ui.js)
  const feat = (id) => (P().state.features || []).find((f) => f.id === id) || null;
  const find = (id) => list().find((x) => x.id === id) || null;
  let fp = null, dlg = null, off = null, curId = null, popup = null, renaming = null, heard = null, flash = null, toPlan = false, shownSel = null;
  const openIds = new Set();
  const edit = (id, label, fn) => P().change(label, (s) => { const g = (s.featureGroups || []).find((x) => x.id === id); if (g) fn(g, s); });
  const selFeature = () => { const s = ctx.selection?.(); return s?.kind === 'feature' ? feat(s.id) : null; };
  const has = (g, kind, id) => (g.members || []).some((m) => m.kind === kind && m.id === id);

  function create(withLine = null) {   // FX.802: one line or several (the Add to feature group command), still one undo step
    const lines = withLine ? [].concat(withLine) : [];
    const p = P(), id = p.nextId('fg'), name = t('fg.name', { n: list().length + 1 });
    p.change(t('fg.undo.new'), (s) => {
      (s.featureGroups ||= []).push({ id, name, on: true, members: lines.map((l) => ({ kind: 'line', id: l.id })), boundary: null });
      for (const l of lines) { const f = s.features.find((x) => x.id === l.id); if (f && f.use === 'eg') f.use = 'off'; }
    });
    openIds.add(id); curId = id;
    ctx.say(t('fg.made', { name }));
    render();
    return id;
  }
  /** Lines put into a group: a line that was a breakline of the EXISTING ground becomes "drawn only" (the group carries it now). */
  function addLines(id, ids, asBoundary = false) {
    if (!find(id) || !ids.length) return { n: 0, changed: 0 };
    let n = 0, changed = 0;
    edit(id, t('fg.undo.add'), (g, s) => {
      for (const fid of ids) {
        const f = s.features.find((q) => q.id === fid);
        if (!f) continue;
        if (!has(g, 'line', fid)) { g.members.push({ kind: 'line', id: fid }); n++; }
        if (asBoundary) { g.boundary = fid; n = Math.max(n, 1); }
        if (f.use === 'eg') { f.use = 'off'; changed++; }
      }
    });
    return { n, changed };
  }
  function notice(text, id, kind) { flash = { id, text, ok: kind === 'ok', v: P().version }; render(); }
  const needClosed = (f) => { if (f.closed) return true; ctx.say(t('fg.err.open', { name: f.name })); return false; };
  function zoomTo(g) {
    const B = P().groupBuilt(g), o = B.outer;
    if (!o?.length) { const w = t('fg.err.empty', { name: g.name }); ctx.say(w); return false; }
    const xs = o.map((p) => p.x), ys = o.map((p) => p.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1);
    ctx.fit?.({ minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad });
    return true;
  }
  function move(g, d) {
    P().change(t('fg.undo.order'), (s) => { const a = s.featureGroups, i = a.findIndex((x) => x.id === g.id), j = i + d; if (i < 0 || j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; });
  }

  // ------------------------------------------------------------------ actions
  const ACT = {
    'add-sel': (g) => { const f = selFeature(); if (!f) { ctx.say(t('fg.need.line')); return; } const r = addLines(g.id, [f.id]); ctx.say(r.n ? t('fg.added', { name: f.name, group: g.name }) + (r.changed ? ' ' + t('fg.use.changed') : '') : t('fg.already', { name: f.name, group: g.name })); },
    'add-pick': (g) => {
      const next = () => ctx.armPick(t('fg.pick.line', { name: g.name }), (pt) => {
        let best = null;
        for (const f of P().state.features || []) { const h = nearestOnFeature(f, pt.x, pt.y); if (h && (!best || h.d < best.d)) best = { f, d: h.d }; }
        if (!best) { ctx.say(t('fg.need.lines')); return; }
        const r = addLines(g.id, [best.f.id]);
        ctx.say((r.n ? t('fg.added', { name: best.f.name, group: g.name }) : t('fg.already', { name: best.f.name, group: g.name })) + ' ' + t('fg.pick.more'));
        next();   // the next click adds another; Esc ends
      });
      if (!(P().state.features || []).length) { ctx.say(t('fg.need.lines')); return; }
      toPlan = true;
      next();
    },
    'add-points': (g) => {
      const ns = [...(ctx.picked?.() || [])].map(String);
      if (!ns.length) { ctx.say(t('fg.need.points')); return; }
      let n = 0;
      edit(g.id, t('fg.undo.points'), (x) => { for (const k of ns) if (!has(x, 'point', k)) { x.members.push({ kind: 'point', id: k }); n++; } });
      ctx.say(t('fg.points.added', { n, group: g.name }));
    },
    'clear-points': (g) => { edit(g.id, t('fg.undo.points'), (x) => { x.members = x.members.filter((m) => m.kind !== 'point'); }); ctx.say(t('fg.points.cleared', { group: g.name })); },
    'boundary-sel': (g) => { const f = selFeature(); if (!f) { ctx.say(t('fg.need.line')); return; } if (!needClosed(f)) return; addLines(g.id, [f.id], true); ctx.say(t('fg.boundary.set', { name: f.name, group: g.name })); },
    order: () => { ctx.command?.('surface-merge'); },
    'make-terrain': (g) => { ctx.makeTerrain?.('group', g.id); },   // 0.13 FX.778: a terrain named after the group, fed by the filter "object is <name>"
    zoom: (g) => { zoomTo(g); },
    up: (g) => move(g, -1), down: (g) => move(g, 1),
    rename: (g) => { renaming = g.id; openIds.add(g.id); render(); dlg?.querySelector('[data-fg-name-box]')?.select(); },
    empty: (g) => { edit(g.id, t('fg.undo.empty'), (x) => { x.members = []; x.boundary = null; }); ctx.say(t('fg.emptied', { name: g.name })); },
    delete: (g) => {
      P().change(t('fg.undo.delete'), (s) => {
        s.featureGroups = (s.featureGroups || []).filter((x) => x.id !== g.id); if (!s.featureGroups.length) delete s.featureGroups;
        if (s.merge) { delete s.merge.order?.[g.id]; for (const c of s.merge.clips || []) if (c.targets) { c.targets = c.targets.filter((x) => x !== g.id); if (!c.targets.length) c.targets = null; } s.merge.clips = (s.merge.clips || []).filter((c) => !(c.shape.kind === 'group' && c.shape.id === g.id)); if (!Object.keys(s.merge.order || {}).length && !s.merge.clips.length) delete s.merge; }
        s.terrainTemplates = (s.terrainTemplates || []).map((x) => (x.clip?.kind === 'group' && x.clip.id === g.id ? { ...x, clip: null } : x)); if (!s.terrainTemplates.length) delete s.terrainTemplates;
      });
      if (curId === g.id) curId = null;
      ctx.say(t('fg.deleted', { name: g.name }));
    },
  };
  const MACT = {
    'm-select': (g, kind, fid) => { if (feat(fid)) ctx.select({ kind: 'feature', id: fid }); },
    'm-remove': (g, kind, fid) => { edit(g.id, t('fg.undo.remove'), (x) => { x.members = x.members.filter((m) => !(m.kind === 'line' && m.id === fid)); if (x.boundary === fid) x.boundary = null; }); ctx.say(t('fg.removed', { name: feat(fid)?.name || fid, group: g.name })); },
    'm-boundary': (g, kind, fid) => { const f = feat(fid); if (!f || !needClosed(f)) return; addLines(g.id, [fid], true); ctx.say(t('fg.boundary.set', { name: f.name, group: g.name })); },
    'm-noboundary': (g) => { edit(g.id, t('fg.undo.remove'), (x) => { x.boundary = null; }); ctx.say(t('fg.boundary.cleared', { group: g.name })); },
  };

  // ------------------------------------------------------------------ the menu (right-click, or the row's button)
  function closePopup() { popup?.remove(); popup = null; }
  function showPopup(x, y, items, back) {
    closePopup();
    popup = el('div', { className: 'cv-tn-popup', role: 'menu', 'data-fg-popup': '' }, ...items.filter(Boolean).map((it) => (it === '-' ? el('div', { className: 'cv-tn-sep', role: 'separator' })
      : el('button', { type: 'button', role: 'menuitem', className: 'cv-tn-item', 'data-fg-act': it.act, disabled: !!it.off, title: it.why || null, onclick: () => { closePopup(); toPlan = false; it.run(); if (toPlan) ctx.refocus?.(); else back?.focus?.(); } }, el('i', { className: 'bi ' + it.icon, 'aria-hidden': 'true' }), el('span', {}, it.label)))));
    dlg.append(popup);
    const r = dlg.getBoundingClientRect(), w = popup.offsetWidth, h = popup.offsetHeight;
    popup.style.left = Math.max(4, Math.min(x - r.left, r.width - w - 4)) + 'px';
    popup.style.top = Math.max(4, Math.min(y - r.top + dlg.scrollTop, dlg.scrollHeight - h - 4)) + 'px';
    const btns = [...popup.querySelectorAll('button:not(:disabled)')];
    btns[0]?.focus();
    popup.addEventListener('keydown', (e) => {
      const i = btns.indexOf(popup.ownerDocument.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length]?.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePopup(); back?.focus?.(); }
    });
  }
  function groupMenu(g, x, y, back) {
    const f = selFeature(), np = ctx.picked?.()?.size || 0, i = list().findIndex((q) => q.id === g.id), n = list().length, m = membersOf(g);
    const it = (act, icon, label, offWhy = null) => ({ act, icon, label, off: !!offWhy, why: offWhy, run: () => { const cur = find(g.id); if (cur) ACT[act](cur); } });
    curId = g.id; flash = null;
    showPopup(x, y, [
      it('add-sel', 'bi-plus-lg', f ? t('fg.m.add.sel', { name: f.name }) : t('fg.m.add.sel.none'), f ? null : t('fg.need.line')),
      it('add-pick', 'bi-crosshair', t('fg.m.add.pick')),
      it('add-points', 'bi-geo', t('fg.m.add.points', { n: np }), np ? null : t('fg.need.points')),
      '-',
      it('boundary-sel', 'bi-bounding-box', t('fg.m.boundary'), f ? null : t('fg.need.line')),
      it('order', 'bi-intersect', t('fg.m.order')),
      it('make-terrain', 'bi-layers', t('fg.m.terrain')),
      '-',
      it('up', 'bi-arrow-up', t('fg.m.up'), i > 0 ? null : t('fg.m.first')), it('down', 'bi-arrow-down', t('fg.m.down'), i < n - 1 ? null : t('fg.m.last')),
      it('zoom', 'bi-zoom-in', t('fg.m.zoom')),
      '-',
      it('rename', 'bi-pencil', t('fg.m.rename')),
      m.points.length ? it('clear-points', 'bi-geo-alt', t('fg.m.clear.points', { n: m.points.length })) : null,
      it('empty', 'bi-eraser', t('fg.m.empty'), g.members.length || g.boundary ? null : t('fg.m.empty.already')),
      it('delete', 'bi-trash3', t('fg.m.delete')),
    ], back);
  }
  function memberMenu(g, kind, fid, x, y, back) {
    const f = feat(fid);
    const it = (act, icon, label, offWhy = null) => ({ act, icon, label, off: !!offWhy, why: offWhy, run: () => { const cur = find(g.id); if (cur) MACT[act](cur, kind, fid); } });
    showPopup(x, y, [
      it('m-select', 'bi-cursor', t('fg.m.select'), f ? null : t('fg.m.gone')),
      it('m-remove', 'bi-x-lg', t('fg.m.remove')),
      kind === 'boundary' ? it('m-noboundary', 'bi-bounding-box', t('fg.m.noboundary')) : it('m-boundary', 'bi-bounding-box', t('fg.m.as.boundary'), f?.closed ? null : t('fg.m.closed.only')),
    ], back);
  }

  // ------------------------------------------------------------------ the dialog
  const u = () => unitOf(ctx.units());
  function statsLine(g, B) {
    if (B.problems.length) return el('span', { className: 'cv-tn-stats is-error', 'data-fg-stats': g.id, 'data-fg-problem': '' }, B.problems[0]);
    const s = B.stats;
    return el('span', { className: 'cv-tn-stats', 'data-fg-stats': g.id }, t('fg.stats', { n: s.triangles, tri: s.triangles, area: areaText(s.area2d, ctx.units(), 1), lo: fixed(s.minZ, 2), hi: fixed(s.maxZ, 2), u: u().short }));
  }
  function memberRow(g, kind, fid) {
    const f = feat(fid), key = g.id + ':' + kind + ':' + fid;
    const b = el('button', { type: 'button', className: 'cv-tn-member', 'data-fg-member': key, title: t('fg.member.title'), onclick: () => { if (f) ctx.select({ kind: 'feature', id: fid }); } },
      el('i', { className: 'bi ' + (kind === 'boundary' ? 'bi-bounding-box' : 'bi-bezier'), 'aria-hidden': 'true' }), el('span', {}, f ? f.name : t('fg.member.gone', { id: fid })));
    b.addEventListener('keydown', (e) => { if (e.key === 'Delete') { e.preventDefault(); e.stopPropagation(); MACT['m-remove'](find(g.id) || g, kind, fid); } });
    const more = el('button', { type: 'button', className: 'cv-x', 'data-fg-mmenu': key, 'aria-haspopup': 'menu', 'aria-label': t('fg.member.menu', { name: f?.name || fid }), title: t('fg.member.menu', { name: f?.name || fid }), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); memberMenu(g, kind, fid, r.left, r.bottom, e.currentTarget); } }, el('i', { className: 'bi bi-three-dots', 'aria-hidden': 'true' }));
    const li = el('li', { className: 'cv-tn-li' }, b, more);
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); memberMenu(g, kind, fid, e.clientX, e.clientY, b); });
    return li;
  }
  const group = (label, rows, none) => el('div', { className: 'cv-tn-group' }, el('div', { className: 'cv-tn-glabel' }, label), rows.length ? el('ul', { className: 'cv-tn-ul' }, ...rows) : el('p', { className: 'cv-note' }, none));
  function groupNode(g) {
    const B = P().groupBuilt(g), m = membersOf(g);
    const on = el('input', { type: 'checkbox', checked: g.on !== false, 'data-fg-on': g.id, 'aria-label': t('fg.on.label', { name: g.name }), title: t('fg.on.title') });
    on.addEventListener('click', (e) => e.stopPropagation());
    on.addEventListener('change', () => { edit(g.id, t('fg.undo.on'), (x) => { x.on = on.checked; }); ctx.say(t(on.checked ? 'fg.on.yes' : 'fg.on.no', { name: g.name })); });
    let nameEl;
    if (renaming === g.id) {
      nameEl = el('input', { type: 'text', className: 'cv-input', value: g.name, maxLength: 120, 'data-fg-name-box': g.id, 'aria-label': t('fg.m.rename') });
      const done = (save) => { if (renaming !== g.id) return; renaming = null; const v = nameEl.value.trim().slice(0, 120); if (save && v && v !== g.name) edit(g.id, t('fg.undo.rename'), (x) => { x.name = v; }); else render(); };
      nameEl.addEventListener('click', (e) => e.stopPropagation());
      nameEl.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
      nameEl.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });
      nameEl.addEventListener('blur', () => done(true));
    } else nameEl = el('span', { className: 'cv-tn-name', 'data-fg-name': g.id }, g.name);
    const menu = el('button', { type: 'button', className: 'cv-x', 'data-fg-menu': g.id, 'aria-haspopup': 'menu', 'aria-label': t('fg.menu', { name: g.name }), title: t('fg.menu', { name: g.name }), onclick: (e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); groupMenu(g, r.left, r.bottom, e.currentTarget); } }, el('i', { className: 'bi bi-three-dots', 'aria-hidden': 'true' }));
    const sum = el('summary', { className: 'cv-tn-sum' }, on, nameEl, menu, statsLine(g, B));
    sum.addEventListener('contextmenu', (e) => { e.preventDefault(); groupMenu(g, e.clientX, e.clientY, menu); });
    sum.addEventListener('keydown', (e) => { if (e.key === 'F2' && e.target === sum) { e.preventDefault(); e.stopPropagation(); ACT.rename(find(g.id) || g); } });
    const lines = m.lines.filter((id) => id !== g.boundary), SHOW = 200;
    const body = el('div', { className: 'cv-tn-body' },
      flash && flash.id === g.id ? el('p', { className: 'cv-report ' + (flash.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-fg-flash': flash.ok ? 'ok' : 'error' }, flash.text) : null,
      group(t('fg.g.boundary'), g.boundary ? [memberRow(g, 'boundary', g.boundary)] : [], t('fg.g.boundary.none')),
      group(t('fg.g.lines', { n: lines.length }), lines.slice(0, SHOW).map((id) => memberRow(g, 'line', id)), t('fg.g.lines.none')),
      lines.length > SHOW ? el('p', { className: 'cv-note' }, t('fg.g.more', { n: lines.length - SHOW })) : null,
      el('div', { className: 'cv-tn-group', 'data-fg-terrain': g.id }, el('div', { className: 'cv-tn-glabel' }, t('tn.ob.head')),
        P().terrainsOfObject('group', g.id).length ? el('p', { className: 'cv-note' }, t('fg.g.terrain.has', { name: P().terrainsOfObject('group', g.id)[0].name })) : null,
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-make-terrain': g.id, onclick: () => ctx.makeTerrain?.('group', g.id) }, el('i', { className: 'bi bi-layers', 'aria-hidden': 'true' }), ' ', t(P().terrainsOfObject('group', g.id).length ? 'fg.g.terrain.open' : 'tn.ob.make')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-template': g.id, onclick: () => ctx.addTemplate?.(g) }, el('i', { className: 'bi bi-layers-half', 'aria-hidden': 'true' }), ' ', t((P().state.terrainTemplates || []).some((x) => x.clip?.kind === 'group' && x.clip.id === g.id) ? 'ix.template.open' : 'ix.template'))),
      el('div', { className: 'cv-tn-group' }, el('div', { className: 'cv-tn-glabel' }, t('fg.g.points', { n: m.points.length })), el('p', { className: 'cv-note', 'data-fg-points': g.id }, m.points.length ? t('fg.g.points.some', { n: B.counts.points, of: m.points.length }) : t('fg.g.points.none'))),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-order': g.id, onclick: () => ctx.command?.('surface-merge') }, t('fg.order.btn'))),
      ...B.notes.map((n) => el('p', { className: 'cv-note', 'data-fg-note': '' }, n)));
    if (flash && flash.id === g.id) openIds.add(g.id);
    const d = el('details', { className: 'cv-tn' + (curId === g.id ? ' is-current' : ''), 'data-fg': g.id, open: openIds.has(g.id) }, sum, body);
    d.addEventListener('toggle', () => { if (d.open) openIds.add(g.id); else openIds.delete(g.id); });
    d.addEventListener('pointerdown', () => { if (curId !== g.id) { curId = g.id; dlg?.querySelectorAll('details.cv-tn').forEach((x) => x.classList.toggle('is-current', x === d)); ctx.redraw?.(); } });
    return d;
  }
  function render() {
    if (!dlg) return;
    closePopup();
    const body = dlg.querySelector('[data-fg-body]'), G = list(), keep = dlg.scrollTop, f = selFeature();
    shownSel = f ? f.id : null;
    body.replaceChildren(
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-new': '', onclick: () => create() }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }), ' ', t('fg.new')),
        f ? el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-new-sel': '', onclick: () => { const cur = selFeature(); if (cur) create(cur); else ctx.say(t('fg.need.line')); } }, t('fg.new.sel', { name: f.name })) : null),
      G.length ? el('div', { className: 'cv-tn-tree', 'data-fg-tree': '' }, ...G.map(groupNode)) : el('p', { className: 'cv-note', 'data-fg-empty': '' }, t('fg.none')),
      el('p', { className: 'cv-note' }, t('fg.lede')));
    dlg.scrollTop = keep;
    ctx.redraw?.();
  }
  function open(id = null) {
    if (id && find(id)) { openIds.add(id); curId = id; }
    if (dlg) { render(); dlg.querySelector('[data-fg-new]')?.focus(); return; }
    const hid = 'cv-fg-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('fg.close'), 'data-fg-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-fg-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('feature-groups'); } }, t('fg.help'));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fg-undo': '', onclick: () => { P().undo(); } }, t('fg.undo'));
    // a panel, not a <dialog>: the shell and the plan stop taking keys while any <dialog> is open, and this one stays open while you draw
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-fg-explorer': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('fg.title')), close), el('div', { className: 'cv-dlg-body', 'data-fg-body': '' }), el('div', { className: 'cv-dlg-foot' }, help, undo)));
    close.onclick = () => shut();
    dlg.addEventListener('pointerdown', (e) => { if (popup && !popup.contains(e.target)) closePopup(); }, true);
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !popup && renaming === null && e.target !== dlg) { /* Esc goes on to the plan */ } else if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-fg-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('fg.dock.left'), right: t('fg.dock.right'), float: t('fg.dock.float') } });
    if (list().length === 1) openIds.add(list()[0].id);
    render();
    dlg.querySelector('[data-fg-new]')?.focus();
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (flash && flash.v !== P().version) flash = null; if (renaming === null) render(); }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; popup = null; ctx.redraw?.(); ctx.refocus?.(); }
  function command(c) {
    if (c !== 'feature-groups') return false;
    open();
    return true;
  }
  /** The Project browser (and anything else outside the dialog) takes a group: open it, zoom to it, or show its menu. */
  function focus(id, o = {}) {
    const g = find(id);
    if (!g) return false;
    open(id);
    if (o.zoom) zoomTo(g);
    if (o.menu) groupMenu(g, o.menu.x, o.menu.y, null);
    return true;
  }
  function browserActions(id) {
    const g = find(id);
    if (!g) return [];
    return [
      { label: t('fg.m.zoom'), icon: 'bi-zoom-in', run: () => { const x = find(id); if (x) zoomTo(x); } },
      { label: t('fg.pb.open'), icon: 'bi-list-nested', run: () => open(id) },
      { label: t('fg.m.order'), icon: 'bi-intersect', run: () => ctx.command?.('surface-merge') },
      { label: t('fg.m.terrain'), icon: 'bi-layers', run: () => ctx.makeTerrain?.('group', id) },
      { label: t('fg.m.rename'), icon: 'bi-pencil', run: () => { open(id); ACT.rename(find(id)); } },
      { label: t('fg.m.delete'), icon: 'bi-trash3', run: () => { const x = find(id); if (x) ACT.delete(x); } },
    ];
  }

  /** A feature line's Properties: the groups it is in (any number of them), and a quick way into one. */
  function featureBlock(lines) {   // FX.802: a line, or several (the Add to feature group command: the add box only)
    const fs = [].concat(lines), f = fs[0], one = fs.length === 1, ids = fs.map((x) => x.id);
    const G = list(), mine = G.filter((g) => has(g, 'line', f.id));
    const out = [el('h3', { className: 'cv-h3' }, t('fg.fb.head'))];
    if (one) out.push(mine.length ? el('ul', { className: 'cv-tn-ul', 'data-fl-groups': '' }, ...mine.map((g) => el('li', { className: 'cv-tn-li' }, el('span', { className: 'cv-grow' }, g.name + (g.boundary === f.id ? ' · ' + t('fg.fb.boundary') : '')),
      el('button', { type: 'button', className: 'cv-x', 'data-fl-fg-remove': g.id, title: t('fg.fb.remove', { name: g.name }), 'aria-label': t('fg.fb.remove', { name: g.name }), onclick: () => { MACT['m-remove'](g, 'line', f.id); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })))))
      : el('p', { className: 'cv-note', 'data-fl-groups-none': '' }, t('fg.fb.none')));
    if (!one) out.push(el('p', { className: 'cv-note', 'data-flt-many': '' }, t('flt.many', { n: fs.length })));
    const sel = el('select', { className: 'cv-select', id: 'cv-fl-fg', 'data-fl-fg-add': '', 'aria-label': t('fg.fb.add') }, el('option', { value: '' }, t('fg.fb.add')), ...G.filter((g) => !ids.every((i) => has(g, 'line', i))).map((g) => el('option', { value: g.id }, g.name)), el('option', { value: '+' }, t('fg.fb.new')));
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (!v) return;
      if (v === '+') { create(one ? f : fs); return; }
      const g = find(v), r = addLines(v, ids);
      ctx.say(t('fg.added', { name: one ? f.name : t('flt.n.lines', { n: fs.length }), group: g.name }) + (r.changed ? ' ' + t('fg.use.changed') : ''));
    });
    out.push(el('div', { className: 'cv-row' }, sel, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-fg-open': '', onclick: () => open() }, t('fg.fb.open'))));
    return out;
  }

  /** On the plan while the dialog is open: the current group's triangles and its edge. */
  function overlay(c2d, toScreen, C) {
    if (dlg && heard !== P()) { listen(); curId = null; renaming = null; render(); }
    if (dlg && renaming === null && !popup) { const f = selFeature(), id = f ? f.id : null; if (id !== shownSel) { shownSel = id; queueMicrotask(() => { if (dlg && renaming === null && !popup) render(); }); } }
    if (!dlg || !curId) return;
    const g = find(curId);
    if (!g) return;
    const B = P().groupBuilt(g);
    if (!B.outer) return;
    c2d.save();
    const ring = (R) => { c2d.beginPath(); R.forEach((p, i) => { const q = toScreen(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); c2d.closePath(); };
    if (B.surface && B.stats.triangles <= 20000) {
      c2d.strokeStyle = C.action; c2d.globalAlpha = 0.28; c2d.lineWidth = 1; c2d.beginPath();
      for (const tr of B.surface.triangles()) {
        const a = toScreen(tr[0], tr[1]), b = toScreen(tr[3], tr[4]), c = toScreen(tr[6], tr[7]);
        c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.lineTo(c.x, c.y); c2d.lineTo(a.x, a.y);
      }
      c2d.stroke(); c2d.globalAlpha = 1;
    }
    c2d.strokeStyle = C.action; c2d.lineWidth = 2.5; c2d.setLineDash(g.boundary ? [] : [8, 5]); ring(B.outer); c2d.stroke();
    c2d.restore();
  }
  return { command, open, close: () => shut(), featureBlock, overlay, focus, browserActions, list: () => list(), current: () => curId, create, addLines, remove: (id) => { const g = find(id); if (g) ACT.delete(g); } };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrains-ui.js — the Terrains explorer (0.12 SU.2115, suggestion #2115): proposed terrains built from feature lines
 * (terrains.js). Everything it changes is one undo step through project.change.
 *
 *   createTerrains(ctx) → { command(c) → handled, open(), close(), featureBlock(f) → nodes (a feature line's Properties),
 *                           drawInto(state) → terrain | null (the terrain new lines are drawn into), terrainsOf(state),
 *                           overlay(c2d, toScreen, colors, font), active(), current() }
 *   ctx = { root, el, project: () => Project, units, say, select({kind, id}), selection: () => sel | null,
 *           picked: () => Set of selected point numbers, redraw(), command(c), setTool(t), armPick(label, cb), fit(bounds),
 *           refocus() }
 *
 * Surface › More › Terrains… (command `terrains`, typed TERRAINS): a dialog that is not modal `[data-tn-explorer]`, so the
 * plan stays usable beside it. `[data-tn-new]` makes a terrain; each is a `<details data-tn="<id>">` with its switch
 * `[data-tn-on="<id>"]`, its figures `[data-tn-stats="<id>"]`, its menu button `[data-tn-menu="<id>"]` (the same menu opens
 * on a right-click) and its members `[data-tn-member="<id>:<boundary|hole|feature>:<line id>"]` (click = select on the plan;
 * right-click or `[data-tn-mmenu]` = its menu). The menu is `[data-tn-popup]` with items `[data-tn-act="<what>"]`:
 *   add-sel, add-pick, add-points, boundary-sel, hole-sel, draw, up, down, zoom, template, export, volume:<other id>, rename, empty, delete
 * 0.12 CV.6: menu items filter-add (Add by filter…), filter-update (Update from its filters), filters (the panel, terrain-filters-ui.js: `terrains.filters`).
 * 0.12 CV.10: each terrain also has `[data-tn-contours=<id>]` (its own contours on the plan) and `[data-tn-3d=<id>]` (its own surface in the 3D view),
 * `sceneItems(mm)` for the plan, `volumeTo(tn, other)`.
 *   (a member's: m-select, m-remove, m-boundary, m-hole, m-feature)
 */

import { stylesOf } from './element-styles.js';
import { styleSelect, existingBox, putStyle, terrainPrefs, TERRAIN_KEYS, PART_TYPES } from './element-styles-ui.js';
import { openPrefs, defaultPref } from './element-prefs.js';
import { t } from './i18n.js';
import { useOf, TERRAIN_USES } from './terrains.js';   // 0.13 FX.845
import { fixed, unitOf, areaText, volumeText, readCommas } from './units.js';
import { nearestOnFeature, FEATURE_DEFAULTS } from './featureline.js';
import { extractBoundary as outerBoundary } from './surface-edit.js';   // 0.15 FX.1072: Extract boundary / Remove boundary on a terrain
import { terrainContourItems, terrainLandXml, terrainVolume, terrainDxf } from './terrain-own.js';
import { cleanMatch } from './terrain-filters.js';   // 0.13 FX.778: the filter 'object is ...' a made terrain keeps   // 0.12 CV.10: a terrain on its own
import { createFilters } from './terrain-filters-ui.js';   // 0.12 CV.6: tags and filters
import { floatPanel } from './float-panel.js';   // 0.12 pass 163: dragged by its header, remembered, docks right or left

export function createTerrains(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const list = (s = P().state) => s.terrains || [];
  const feat = (id) => (P().state.features || []).find((f) => f.id === id) || null;
  const find = (id) => list().find((x) => x.id === id) || null;
  let fp = null;   // the floating/docking behaviour of the panel
  let dlg = null, off = null, activeId = null, curId = null, popup = null, renaming = null;
  const openIds = new Set();
  let toPlan = false;    // the action just chosen goes on with clicks on the plan: the plan gets the keys (Enter, Esc, C)
  let shownSel = null;   // the selected line the explorer was last drawn for
  let lastVolume = null;   // the last cut and fill worked out (tests read it)
  let activeP = null;   // the project the "draw into" terrain belongs to

  // 0.12 CV.6: saved filters, "Add by filter…" and Update (the panel is terrain-filters-ui.js)
  const flt = createFilters({ root: ctx.root, el, project: () => ctx.project(), units: ctx.units, say: (w) => ctx.say(w), selection: () => ctx.selection?.(), armPick: (l, cb) => ctx.armPick(l, cb), download: (n, b) => ctx.download?.(n, b), refocus: () => ctx.refocus?.(), planEl: ctx.planEl, relayout: () => ctx.relayout?.(), changed: () => { render(); ctx.redraw?.(); } });
  const edit = (id, label, fn) => P().change(label, (s) => { const tn = (s.terrains || []).find((x) => x.id === id); if (tn) fn(tn, s); });
  const selFeature = () => { const s = ctx.selection?.(); return s?.kind === 'feature' ? feat(s.id) : null; };

  function create(withLine = null) {   // FX.802: one line or several (the Add to terrain command), still one undo step
    const lines = withLine ? [].concat(withLine) : [];
    const p = P(), id = p.nextId('tn'), name = t('tn.name', { n: list().length + 1 });
    p.change(t('tn.undo.new'), (s) => {
      (s.terrains ||= []).push({ id, name, on: true, features: lines.map((l) => l.id), points: [], boundary: null, holes: [], ...terrainPrefs(defaultPref('terrain')) });
      for (const l of lines) { const f = s.features.find((x) => x.id === l.id); if (f && f.use === 'eg') f.use = 'off'; }
    });
    openIds.add(id); curId = id;
    ctx.say(t('tn.made', { name }));
    render();
    return id;
  }
  /** Lines put into a terrain: a line that was a breakline of the EXISTING ground becomes "drawn only" (the terrain carries it now). */
  function addLines(id, ids, how = 'features') {
    const tn = find(id);
    if (!tn || !ids.length) return 0;
    let n = 0, changed = 0;
    edit(id, t('tn.undo.add'), (x, s) => {
      for (const fid of ids) {
        const f = s.features.find((q) => q.id === fid);
        if (!f) continue;
        if (how === 'boundary') { x.boundary = fid; x.holes = x.holes.filter((h) => h !== fid); n++; }
        else if (how === 'holes') { if (!x.holes.includes(fid) && x.boundary !== fid) { x.holes.push(fid); n++; } }
        else if (!x.features.includes(fid)) { x.features.push(fid); n++; }
        if (f.use === 'eg') { f.use = 'off'; changed++; }
      }
    });
    return { n, changed };
  }
  /** The design object selected on the plan, as the terrains know it: { kind, id, name } or null. */
  function selObject() {
    const sel = ctx.selection?.();
    if (!sel) return null;
    const kind = sel.kind === 'alignment' ? 'corridor' : sel.kind;
    return P().designObjects().find((o) => o.kind === kind && o.id === sel.id) || null;
  }
  /** 0.13 FX.778: a terrain named after a design object, fed by the filter "object is <name>"; its surface IS the object's graded surface and follows every edit of it. One undo step. */
  function makeFromObject(kind, id) {
    const o = P().designObjects().find((x) => x.kind === kind && x.id === id);
    if (!o) { ctx.say(t('tn.obj.gone', { id })); return null; }
    const had = P().terrainsOfObject(kind, id)[0];
    if (had) { curId = had.id; openIds.add(had.id); open(); render(); ctx.say(t('tn.ob.exists', { name: had.name })); return had.id; }
    const p = P(), tid = p.nextId('tn'), fid = p.nextId('tf');
    const name = list().some((x) => x.name.toLowerCase() === o.name.toLowerCase()) ? t('tn.ob.name2', { name: o.name }) : o.name;
    const fname = (p.state.terrainFilters || []).some((x) => x.name === t('tf.obj.name', { name: o.name })) ? t('tf.obj.name', { name: o.name }) + ' ' + fid : t('tf.obj.name', { name: o.name });
    p.change(t('tn.undo.fromobj'), (s) => {
      (s.terrains ||= []).push({ id: tid, name, on: true, features: [], points: [], boundary: null, holes: [], objects: [{ kind, id }], filters: [fid], ...terrainPrefs(defaultPref('terrain')) });
      (s.terrainFilters ||= []).push({ id: fid, name: fname, match: cleanMatch({ object: { kind, name: o.name, exact: true, id } }) });
    });
    curId = tid; openIds.add(tid);
    ctx.say(t('tn.ob.made', { name }));
    if (dlg) render();
    return tid;
  }
  let flash = null;   // a plain sentence inside the explorer (the status line may be out of sight): { id, text, ok }
  function notice(text, id, kind) { flash = { id, text, ok: kind === 'ok', v: P().version }; render(); }
  const needClosed = (f) => { if (f.closed) return true; ctx.say(t('tn.err.open', { name: f.name })); return false; };

  // ------------------------------------------------------------------ actions
  const ACT = {
    'add-sel': (tn) => { const f = selFeature(); if (!f) { ctx.say(t('tn.need.line')); return; } const r = addLines(tn.id, [f.id]); ctx.say(r.n ? t('tn.added', { name: f.name, terrain: tn.name }) + (r.changed ? ' ' + t('tn.use.changed') : '') : t('tn.already', { name: f.name, terrain: tn.name })); },
    'add-pick': (tn) => {
      const next = () => ctx.armPick(t('tn.pick.line', { name: tn.name }), (pt) => {
        let best = null;
        for (const f of P().state.features || []) { const h = nearestOnFeature(f, pt.x, pt.y); if (h && (!best || h.d < best.d)) best = { f, d: h.d }; }
        if (!best) { ctx.say(t('tn.need.lines')); return; }
        const r = addLines(tn.id, [best.f.id]);
        ctx.say((r.n ? t('tn.added', { name: best.f.name, terrain: tn.name }) : t('tn.already', { name: best.f.name, terrain: tn.name })) + ' ' + t('tn.pick.more'));
        next();   // the next click adds another; Esc ends
      });
      if (!(P().state.features || []).length) { ctx.say(t('tn.need.lines')); return; }
      toPlan = true;
      next();
    },
    'add-points': (tn) => {
      const ns = [...(ctx.picked?.() || [])].map(String);
      if (!ns.length) { ctx.say(t('tn.need.points')); return; }
      let n = 0;
      edit(tn.id, t('tn.undo.points'), (x) => { for (const k of ns) if (!x.points.includes(k)) { x.points.push(k); n++; } });
      ctx.say(t('tn.points.added', { n, terrain: tn.name }));
    },
    'clear-points': (tn) => { edit(tn.id, t('tn.undo.points'), (x) => { x.points = []; }); ctx.say(t('tn.points.cleared', { terrain: tn.name })); },
    'boundary-remove': (tn) => {   // 0.15 FX.1072: the terrain ends on its own limits again; the line stays in the drawing
      const b = tn.boundary && feat(tn.boundary);
      if (!tn.boundary) { ctx.say(t('sb.rm.none.terrain', { terrain: tn.name })); notice(t('sb.rm.none.terrain', { terrain: tn.name }), tn.id); return; }
      edit(tn.id, t('sb.undo.rm'), (x) => { x.boundary = null; });
      const w = t('sb.rm.done.terrain', { terrain: tn.name, name: b?.name || tn.boundary }); ctx.say(w); notice(w, tn.id, 'ok');
    },
    'boundary-extract': (tn) => {   // 0.15 FX.1072: only for a terrain with no boundary: its outer triangle edge becomes a closed feature line that is the boundary
      if (tn.boundary) { const w = t('sb.ex.has.terrain', { terrain: tn.name }); ctx.say(w); notice(w, tn.id); return; }
      const S = P().terrainBuilt(tn).surface, r = S ? outerBoundary(S) : { boundary: null };
      if (!r.boundary) { const w = t(r.why === 'touches' ? 'sb.ex.touches' : 'tn.err.nosurface', { name: tn.name }); ctx.say(w); notice(w, tn.id); return; }
      const fid = P().nextId('f');
      P().change(t('sb.undo.ex'), (st) => {
        const x = (st.terrains || []).find((q) => q.id === tn.id); if (!x) return;
        (st.features ||= []).push({ id: fid, name: t('sb.ex.line', { terrain: tn.name }), pts: r.boundary.map((p) => ({ x: p.x, y: p.y, z: S.elevationAt(p.x, p.y, 1e-6) ?? 0 })), closed: true, use: 'off', daylight: false, cut: FEATURE_DEFAULTS(ctx.units()).cut, fill: FEATURE_DEFAULTS(ctx.units()).fill });
        x.boundary = fid; x.holes = (x.holes || []).filter((h) => h !== fid);
      });
      const w = t('sb.ex.done.terrain', { terrain: tn.name, n: r.boundary.length }) + (r.holes ? ' ' + t('sb.ex.holes', { n: r.holes }) : '') + (r.pieces > 1 ? ' ' + t('sb.ex.cut', { n: r.pieces - 1 }) : ''); ctx.say(w); notice(w, tn.id, 'ok');
    },
    'boundary-sel': (tn) => { const f = selFeature(); if (!f) { ctx.say(t('tn.need.line')); return; } if (!needClosed(f)) return; addLines(tn.id, [f.id], 'boundary'); ctx.say(t('tn.boundary.set', { name: f.name, terrain: tn.name })); },
    'hole-sel': (tn) => { const f = selFeature(); if (!f) { ctx.say(t('tn.need.line')); return; } if (!needClosed(f)) return; if (tn.boundary === f.id) { ctx.say(t('tn.err.both')); return; } addLines(tn.id, [f.id], 'holes'); ctx.say(t('tn.hole.set', { name: f.name, terrain: tn.name })); },
    draw: (tn) => {
      if (activeId === tn.id) { activeId = null; ctx.say(t('tn.draw.off', { name: tn.name })); render(); return; }
      activeId = tn.id; activeP = P(); toPlan = true;
      ctx.setTool?.('feature');
      ctx.say(t('tn.draw.on', { name: tn.name }));
      render();
    },
    up: (tn) => move(tn, -1), down: (tn) => move(tn, 1),
    zoom: (tn) => { const B = P().terrainBuilt(tn), o = B.outer; if (!o?.length) { ctx.say(t('tn.err.empty')); return; } const xs = o.map((p) => p.x), ys = o.map((p) => p.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1); ctx.fit?.({ minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }); },
    template: (tn) => {   // 0.12 pass 163: lays a terrain template on this terrain, its exterior boundary the shape; Properties shows it
      const b = tn.boundary && feat(tn.boundary);
      if (!b) { ctx.say(t('tn.tpl.need')); notice(t('tn.tpl.need'), tn.id); return; }
      if (!b.closed) { ctx.say(t('tn.err.open', { name: b.name })); notice(t('tn.err.open', { name: b.name }), tn.id); return; }
      const had = (P().state.terrainTemplates || []).some((x) => x.clip && x.clip.terrain === tn.id);
      ctx.terrainTemplate(tn);
      const w = t(had ? 'tn.tpl.shown' : 'tn.tpl.done', { name: tn.name });
      ctx.say(w); notice(w, tn.id, 'ok');
      // the template is open in Properties: a floating panel that covers it is docked to the plan's right edge (left of Properties)
      setTimeout(() => { const b = ctx.root.querySelector('[data-tt]') || ctx.root.querySelector('[data-tt-block]'), a = b, r = a?.getBoundingClientRect(), q = dlg?.getBoundingClientRect(); if (r && q && fp && !fp.side() && r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top) fp.dock('right'); }, 250);
    },
    export: (tn) => {   // 0.12 CV.10: this terrain's LandXML, nothing else in it
      const xml = terrainLandXml(P(), tn);
      if (!xml) { ctx.say(t('tn.err.nosurface', { name: tn.name })); notice(t('tn.err.nosurface', { name: tn.name }), tn.id); return; }
      ctx.download?.((ctx.fileStem?.() || 'terrain') + ' - ' + tn.name.replace(/[^\p{L}\p{N} _.-]+/gu, '_') + '.xml', xml.output('application/xml'));
      const w = t('tn.exported', { name: tn.name }); ctx.say(w); notice(w, tn.id, 'ok');
    },
    'export-dxf': (tn) => {   // 0.13 FX.778: the terrain as 3D faces in a DXF
      const r = terrainDxf(P(), tn);
      if (!r) { ctx.say(t('tn.err.nosurface', { name: tn.name })); notice(t('tn.err.nosurface', { name: tn.name }), tn.id); return; }
      ctx.download?.((ctx.fileStem?.() || 'terrain') + ' - ' + tn.name.replace(/[^\p{L}\p{N} _.-]+/gu, '_') + '.dxf', new Blob([r.text], { type: 'application/dxf' }));
      const w = t('tn.exported.dxf', { name: tn.name }); ctx.say(w); notice(w, tn.id, 'ok');
    },
    'add-object': (tn) => {   // 0.13 FX.778: the selected pad, corridor, closed design line or feature group joins this terrain
      const o = selObject();
      if (!o) { ctx.say(t('tn.need.object')); return; }
      if ((tn.objects || []).some((x) => x.kind === o.kind && x.id === o.id)) { ctx.say(t('tn.obj.already', { name: o.name, terrain: tn.name })); return; }
      edit(tn.id, t('tn.undo.addobj'), (x) => { (x.objects ||= []).push({ kind: o.kind, id: o.id }); });
      ctx.say(t('tn.obj.added', { name: o.name, terrain: tn.name }));
    },
    'filter-add': (tn) => { flt.open(tn.id); },
    'filter-update': (tn) => { const w = flt.update(tn); ctx.say(w); notice(w, tn.id, 'ok'); },
    filters: (tn) => { flt.open(tn.id); },
    rename: (tn) => { renaming = tn.id; openIds.add(tn.id); render(); dlg?.querySelector('[data-tn-name-box]')?.select(); },
    empty: (tn) => { edit(tn.id, t('tn.undo.empty'), (x) => { x.features = []; x.points = []; x.boundary = null; x.holes = []; delete x.objects; }); ctx.say(t('tn.emptied', { name: tn.name })); },
    delete: (tn) => { P().change(t('tn.undo.delete'), (s) => { s.terrains = (s.terrains || []).filter((x) => x.id !== tn.id); if (!s.terrains.length) delete s.terrains; }); if (activeId === tn.id) activeId = null; if (curId === tn.id) curId = null; ctx.say(t('tn.deleted', { name: tn.name })); },
  };
  /** 0.12 CV.10: cut and fill going from this terrain to another (the menu's "Cut and fill to ..."). */
  function volumeTo(tn, other) {
    const r = terrainVolume(P(), tn, other);
    const w = r.ok ? t('tn.volume.result', { from: tn.name, to: other.name, cut: volumeText(r.cut, ctx.units()), fill: volumeText(r.fill, ctx.units()), net: volumeText(Math.abs(r.net), ctx.units()), dir: t(r.net >= 0 ? 'tn.volume.fill' : 'tn.volume.cut'), area: areaText(r.area, ctx.units(), 0) })
      : t(r.why === 'nooverlap' ? 'tn.volume.nooverlap' : 'tn.err.nosurface', { name: r.why === 'nooverlap' ? '' : tn.name + ' / ' + other.name });
    lastVolume = r.ok ? { from: tn.id, to: other.id, ...r } : null;
    ctx.say(w); notice(w, tn.id, r.ok ? 'ok' : 'error');
  }
  function move(tn, d) {
    P().change(t('tn.undo.order'), (s) => { const a = s.terrains, i = a.findIndex((x) => x.id === tn.id), j = i + d; if (i < 0 || j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; });
  }
  const MACT = {
    'm-select': (tn, kind, fid) => { if (feat(fid)) ctx.select({ kind: 'feature', id: fid }); },
    'm-remove': (tn, kind, fid) => { edit(tn.id, t('tn.undo.remove'), (x) => { if (kind === 'boundary') x.boundary = null; else if (kind === 'hole') x.holes = x.holes.filter((h) => h !== fid); else x.features = x.features.filter((h) => h !== fid); }); ctx.say(t('tn.removed', { name: feat(fid)?.name || fid, terrain: tn.name })); },
    'm-boundary': (tn, kind, fid) => { const f = feat(fid); if (!f || !needClosed(f)) return; addLines(tn.id, [fid], 'boundary'); ctx.say(t('tn.boundary.set', { name: f.name, terrain: tn.name })); },
    'm-hole': (tn, kind, fid) => { const f = feat(fid); if (!f || !needClosed(f)) return; edit(tn.id, t('tn.undo.add'), (x) => { if (x.boundary === fid) x.boundary = null; if (!x.holes.includes(fid)) x.holes.push(fid); }); ctx.say(t('tn.hole.set', { name: f.name, terrain: tn.name })); },
  };

  // ------------------------------------------------------------------ the menu (right-click, or the row's button)
  function closePopup() { popup?.remove(); popup = null; }
  function showPopup(x, y, items, back) {
    closePopup();
    popup = el('div', { className: 'cv-tn-popup', role: 'menu', 'data-tn-popup': '' }, ...items.filter(Boolean).map((it) => (it === '-' ? el('div', { className: 'cv-tn-sep', role: 'separator' })
      : el('button', { type: 'button', role: 'menuitem', className: 'cv-tn-item', 'data-tn-act': it.act, disabled: !!it.off, title: it.why || null, onclick: () => { closePopup(); toPlan = false; it.run(); if (toPlan) ctx.refocus?.(); else back?.focus?.(); } }, el('i', { className: 'bi ' + it.icon, 'aria-hidden': 'true' }), el('span', {}, it.label)))));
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
  function terrainMenu(tn, x, y, back) {
    const f = selFeature(), so = selObject(), np = ctx.picked?.()?.size || 0, i = list().findIndex((q) => q.id === tn.id), n = list().length;
    const it = (act, icon, label, offWhy = null) => ({ act, icon, label, off: !!offWhy, why: offWhy, run: () => { const cur = find(tn.id); if (cur) ACT[act](cur); } });
    curId = tn.id; flash = null;
    showPopup(x, y, [
      it('add-sel', 'bi-plus-lg', f ? t('tn.m.add.sel', { name: f.name }) : t('tn.m.add.sel.none'), f ? null : t('tn.need.line')),
      it('add-pick', 'bi-crosshair', t('tn.m.add.pick')),
      it('draw', 'bi-bezier', t(activeId === tn.id ? 'tn.m.draw.off' : 'tn.m.draw')),
      it('add-points', 'bi-geo', t('tn.m.add.points', { n: np }), np ? null : t('tn.need.points')),
      it('add-object', 'bi-box-seam', so ? t('tn.m.add.object', { name: so.name }) : t('tn.m.add.object.none'), so ? null : t('tn.need.object')),
      '-',
      it('boundary-sel', 'bi-bounding-box', t('tn.m.boundary'), f ? null : t('tn.need.line')),
      it('hole-sel', 'bi-record-circle', t('tn.m.hole'), f ? null : t('tn.need.line')),
      it('boundary-remove', 'bi-dash-square-dotted', t('sb.cmd.rm'), tn.boundary ? null : t('sb.rm.none.terrain', { terrain: tn.name })),   // 0.15 FX.1072
      it('boundary-extract', 'bi-bounding-box', t('sb.cmd.ex'), tn.boundary ? t('sb.ex.has.terrain', { terrain: tn.name }) : null),
      '-',
      it('up', 'bi-arrow-up', t('tn.m.up'), i > 0 ? null : t('tn.m.first')), it('down', 'bi-arrow-down', t('tn.m.down'), i < n - 1 ? null : t('tn.m.last')),
      it('zoom', 'bi-zoom-in', t('tn.m.zoom')), it('template', 'bi-layers-half', t('tn.m.template')),
      '-',
      it('filter-add', 'bi-funnel', t('tn.m.filter.add')),
      it('filter-update', 'bi-arrow-repeat', (tn.filters || []).length ? t('tn.m.filter.update.n', { n: tn.filters.length }) : t('tn.m.filter.update'), (tn.filters || []).length ? null : t('tf.update.nofilters', { terrain: tn.name })),
      it('filters', 'bi-sliders', t('tn.m.filters')),
      '-',
      it('export', 'bi-filetype-xml', t('tn.m.export'), P().terrainBuilt(tn).surface ? null : t('tn.err.empty')),
      it('export-dxf', 'bi-box', t('tn.m.export.dxf'), P().terrainBuilt(tn).surface ? null : t('tn.err.empty')),
      ...list().filter((q) => q.id !== tn.id).map((q) => ({ act: 'volume:' + q.id, icon: 'bi-arrows-collapse-vertical', label: t('tn.m.volume', { name: q.name }), run: () => { const a = find(tn.id), b = find(q.id); if (a && b) volumeTo(a, b); } })),
      '-',
      it('rename', 'bi-pencil', t('tn.m.rename')),
      tn.points.length ? it('clear-points', 'bi-geo-alt', t('tn.m.clear.points', { n: tn.points.length })) : null,
      it('empty', 'bi-eraser', t('tn.m.empty'), tn.features.length || tn.points.length || tn.boundary || tn.holes.length || (tn.objects || []).length ? null : t('tn.m.empty.already')),
      it('delete', 'bi-trash3', t('tn.m.delete')),
    ], back);
  }
  function memberMenu(tn, kind, fid, x, y, back) {
    const f = feat(fid);
    const it = (act, icon, label, offWhy = null) => ({ act, icon, label, off: !!offWhy, why: offWhy, run: () => { const cur = find(tn.id); if (cur) MACT[act](cur, kind, fid); } });
    showPopup(x, y, [
      it('m-select', 'bi-cursor', t('tn.m.select'), f ? null : t('tn.m.gone')),
      it('m-remove', 'bi-x-lg', t(kind === 'feature' ? 'tn.m.remove' : 'tn.m.remove.boundary')),
      kind !== 'boundary' ? it('m-boundary', 'bi-bounding-box', t('tn.m.as.boundary'), f?.closed ? null : t('tn.m.closed.only')) : null,
      kind !== 'hole' ? it('m-hole', 'bi-record-circle', t('tn.m.as.hole'), f?.closed ? null : t('tn.m.closed.only')) : null,
    ], back);
  }

  // ------------------------------------------------------------------ the dialog
  const u = () => unitOf(ctx.units());
  function statsLine(tn, B) {
    if (B.problems.length) return el('span', { className: 'cv-tn-stats is-error', 'data-tn-stats': tn.id, 'data-tn-problem': '' }, B.problems[0]);
    const s = B.stats;
    return el('span', { className: 'cv-tn-stats', 'data-tn-stats': tn.id }, t('tn.stats', { n: s.triangles, tri: s.triangles, area: areaText(s.area2d, ctx.units(), 1), lo: fixed(s.minZ, 2), hi: fixed(s.maxZ, 2), u: u().short }));
  }
  function memberRow(tn, kind, fid) {
    const f = feat(fid), key = tn.id + ':' + kind + ':' + fid;
    const b = el('button', { type: 'button', className: 'cv-tn-member', 'data-tn-member': key, title: t('tn.member.title'), onclick: () => { if (f) ctx.select({ kind: 'feature', id: fid }); } },
      el('i', { className: 'bi ' + (kind === 'boundary' ? 'bi-bounding-box' : kind === 'hole' ? 'bi-record-circle' : 'bi-bezier'), 'aria-hidden': 'true' }), el('span', {}, f ? f.name + (f.closed ? '' : kind === 'feature' ? '' : ' · ' + t('tn.member.open')) : t('tn.member.gone', { id: fid })));
    const more = el('button', { type: 'button', className: 'cv-x', 'data-tn-mmenu': key, 'aria-haspopup': 'menu', 'aria-label': t('tn.member.menu', { name: f?.name || fid }), title: t('tn.member.menu', { name: f?.name || fid }), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); memberMenu(tn, kind, fid, r.left, r.bottom, e.currentTarget); } }, el('i', { className: 'bi bi-three-dots', 'aria-hidden': 'true' }));
    const li = el('li', { className: 'cv-tn-li' }, b, more);
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); memberMenu(tn, kind, fid, e.clientX, e.clientY, b); });
    return li;
  }
  /** 0.13 FX.778: a design object the terrain is made of (click = select it on the plan; x takes it out). */
  function objectRow(tn, o) {
    const cur = P().designObjects().find((x) => x.kind === o.kind && x.id === o.id), key = tn.id + ':' + o.kind + ':' + o.id;
    const icon = { pad: 'bi-bounding-box-circles', corridor: 'bi-signpost-split', feature: 'bi-bezier', group: 'bi-collection' }[o.kind] || 'bi-box';
    const b = el('button', { type: 'button', className: 'cv-tn-member', 'data-tn-object': key, title: t('tn.member.title'), onclick: () => { if (cur) ctx.select(o.kind === 'corridor' ? { kind: 'alignment', id: cur.alignment } : { kind: o.kind, id: o.id }); } },
      el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), el('span', {}, cur ? cur.name + ' · ' + t('tf.obj.kind.' + o.kind) : t('tn.member.gone', { id: o.id })));
    const x = el('button', { type: 'button', className: 'cv-x', 'data-tn-object-remove': key, 'aria-label': t('tn.m.remove'), title: t('tn.m.remove'), onclick: () => { edit(tn.id, t('tn.undo.remove'), (y) => { y.objects = (y.objects || []).filter((q) => !(q.kind === o.kind && q.id === o.id)); if (!y.objects.length) delete y.objects; }); ctx.say(t('tn.removed', { name: cur?.name || o.id, terrain: tn.name })); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    return el('li', { className: 'cv-tn-li' }, b, x);
  }
  function group(label, rows, none) {
    return el('div', { className: 'cv-tn-group' }, el('div', { className: 'cv-tn-glabel' }, label), rows.length ? el('ul', { className: 'cv-tn-ul' }, ...rows) : el('p', { className: 'cv-note' }, none));
  }
  /** 0.12 CV.10: what a terrain shows on its own, without any existing ground. */
  // s-3037: what a terrain shows on its own, each with its element style: [key kept on the terrain, style part, word]
  const OWN_PARTS = [['contours', 'contours', 'tn.own.contours'], ['labels', 'labels', 'ui.show.labels'], ['triangles', 'triangles', 'ui.show.triangles'],
    ['edge', 'edge', 'ui.show.outline'], ['points', 'points', 'ui.show.points'], ['breaklines', 'breaklines', 'ui.show.breaklines'], ['slopes', 'slopes', 'ui.show.slopes']];
  function ownGroup(tn, B) {
    const box = (key, flag, label, undo, on = !!tn[flag], set = (x, v) => { if (v) x[flag] = true; else delete x[flag]; }) => {
      const c = el('input', { type: 'checkbox', checked: on, disabled: !B.surface, [key]: tn.id, id: key + '-' + tn.id });
      c.addEventListener('change', () => { edit(tn.id, t(undo), (x) => set(x, c.checked)); ctx.say(t(c.checked ? 'tn.own.on' : 'tn.own.off', { what: label, name: tn.name })); });
      return el('label', { className: 'cv-check', for: key + '-' + tn.id }, c, ' ', label);
    };
    const styles = stylesOf(P().state);
    const parts = OWN_PARTS.map(([flag, part, word]) => {
      // contour labels follow the drawing's own setting until the terrain says otherwise
      const check = flag === 'contours' ? box('data-tn-contours', flag, t(word), 'tn.undo.contours')
        : flag === 'labels' ? box('data-tn-labels', flag, t(word), 'es.undo.terrain', tn.labels ?? !!P().state.display.labels, (x, v) => { x.labels = v; })
          : box('data-tn-' + flag, flag, t(word), 'es.undo.terrain');
      const sel = styleSelect(el, styles, PART_TYPES[part], tn.es?.[part], (v) => edit(tn.id, t('es.undo.assign'), (x) => { const next = { ...(x.es || {}) }; putStyle(next, part, v); putStyle(x, 'es', Object.keys(next).length ? next : null); }), { 'data-tn-es': part, 'aria-label': t('es.field.of', { name: t(word) }) });
      return el('div', { className: 'cv-es-check' }, check, sel);
    });
    const number = (key, label, attr) => {
      const i = el('input', { type: 'text', className: 'cv-input', id: attr + '-' + tn.id, inputMode: 'decimal', value: tn[key] ?? '', placeholder: String(P().state.display[key]), [attr]: tn.id, style: 'width:6rem' });
      i.addEventListener('keydown', (e) => e.stopPropagation());
      i.addEventListener('change', () => {
        const text = readCommas(i.value.trim()), n = Number(text);
        if (text && !(n > 0 && (key !== 'major' || (Number.isInteger(n) && n <= 100)))) { i.value = tn[key] ?? ''; ctx.say(t('es.bad.positive')); return; }
        edit(tn.id, t('es.undo.terrain'), (x) => putStyle(x, key, text ? n : null));
      });
      return el('label', { className: 'cv-tf-f', for: i.id }, el('span', {}, label), i);
    };
    return el('div', { className: 'cv-tn-group', 'data-tn-own': tn.id }, el('div', { className: 'cv-tn-glabel' }, t('tn.g.own')),
      existingBox(el, tn.existing, (on) => edit(tn.id, t('es.undo.existing'), (x) => putStyle(x, 'existing', on)), { 'data-tn-existing': tn.id }),
      ...parts, box('data-tn-3d', 'view3d', t('tn.own.3d'), 'tn.undo.view3d'),
      number('interval', t('ui.display.interval'), 'data-tn-interval'), number('major', t('ui.display.major'), 'data-tn-major'),
      el('p', { className: 'cv-note' }, t('tn.own.note')),
      el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tn-prefs': tn.id, onclick: () => openPrefs({ el, root: ctx.root, kind: 'terrain', say: ctx.say,
        get: () => terrainPrefs((P().state.terrains || []).find((q) => q.id === tn.id)),
        apply: (v) => edit(tn.id, t('es.undo.terrain'), (x) => { for (const k of TERRAIN_KEYS) delete x[k]; Object.assign(x, terrainPrefs(v)); }) }) }, el('i', { className: 'bi bi-sliders', 'aria-hidden': 'true' }), ' ', t('es.prefs'))));
  }
  /** 0.13 FX.845: what the terrain is used for: graded into the design (default), added to the existing ground, or independent. */
  function useGroup(tn) {
    const cur = useOf(tn);
    const sel = el('select', { className: 'cv-select', id: 'cv-tn-use-' + tn.id, 'data-tn-use': tn.id, 'aria-label': t('tn.use.label') + ': ' + tn.name },
      ...TERRAIN_USES.map((u) => el('option', { value: u, selected: u === cur }, t('tn.use.' + u))));
    sel.addEventListener('change', () => { const v = sel.value; edit(tn.id, t('tn.undo.use'), (x) => { if (v === 'design') delete x.use; else x.use = v; }); ctx.say(t('tn.use.said', { name: tn.name, use: t('tn.use.' + v) })); });
    return el('div', { className: 'cv-tn-group', 'data-tn-use-box': tn.id },
      el('div', { className: 'cv-tn-glabel' }, el('label', { for: 'cv-tn-use-' + tn.id }, t('tn.use.label'))), sel,
      el('p', { className: 'cv-note', 'data-tn-use-note': tn.id }, t('tn.use.note.' + cur)));
  }
  function terrainNode(tn) {
    const B = P().terrainBuilt(tn);
    const on = el('input', { type: 'checkbox', checked: tn.on !== false, 'data-tn-on': tn.id, 'aria-label': t('tn.on.label', { name: tn.name }), title: t('tn.on.title') });
    on.addEventListener('click', (e) => e.stopPropagation());
    on.addEventListener('change', () => { edit(tn.id, t('tn.undo.on'), (x) => { x.on = on.checked; }); ctx.say(t(on.checked ? 'tn.on.yes' : 'tn.on.no', { name: tn.name })); });
    let nameEl;
    if (renaming === tn.id) {
      nameEl = el('input', { type: 'text', className: 'cv-input', value: tn.name, maxLength: 120, 'data-tn-name-box': tn.id, 'aria-label': t('tn.m.rename') });
      const done = (save) => { if (renaming !== tn.id) return; renaming = null; const v = nameEl.value.trim().slice(0, 120); if (save && v && v !== tn.name) edit(tn.id, t('tn.undo.rename'), (x) => { x.name = v; }); else render(); };
      nameEl.addEventListener('click', (e) => e.stopPropagation());
      nameEl.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } });
      nameEl.addEventListener('keyup', (e) => { if (e.key === ' ') e.preventDefault(); });   // a space must not fold the row
      nameEl.addEventListener('blur', () => done(true));
    } else nameEl = el('span', { className: 'cv-tn-name', 'data-tn-name': tn.id }, tn.name);
    const menu = el('button', { type: 'button', className: 'cv-x', 'data-tn-menu': tn.id, 'aria-haspopup': 'menu', 'aria-label': t('tn.menu', { name: tn.name }), title: t('tn.menu', { name: tn.name }), onclick: (e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); terrainMenu(tn, r.left, r.bottom, e.currentTarget); } }, el('i', { className: 'bi bi-three-dots', 'aria-hidden': 'true' }));
    const sum = el('summary', { className: 'cv-tn-sum' }, on, nameEl, activeId === tn.id ? el('span', { className: 'cv-tn-tag', 'data-tn-active': tn.id }, t('tn.tag.draw')) : null, useOf(tn) !== 'design' ? el('span', { className: 'cv-tn-tag', 'data-tn-use-tag': tn.id }, t('tn.use.tag.' + useOf(tn))) : null, menu, statsLine(tn, B));   // FX.776: the figures sit on their own line under the name
    sum.addEventListener('contextmenu', (e) => { e.preventDefault(); terrainMenu(tn, e.clientX, e.clientY, menu); });
    const lines = tn.features.filter((id) => id !== tn.boundary && !tn.holes.includes(id));
    const SHOW = 200;
    const body = el('div', { className: 'cv-tn-body' },
      flash && flash.id === tn.id ? el('p', { className: 'cv-report ' + (flash.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-tn-flash': flash.ok ? 'ok' : 'error' }, flash.text) : null,
      useGroup(tn),
      group(t('tn.g.boundary'), tn.boundary ? [memberRow(tn, 'boundary', tn.boundary)] : [], t('tn.g.boundary.none')),
      group(t('tn.g.holes', { n: tn.holes.length }), tn.holes.map((id) => memberRow(tn, 'hole', id)), t('tn.g.holes.none')),
      (tn.objects || []).length ? group(t('tn.g.objects', { n: tn.objects.length }), tn.objects.map((o) => objectRow(tn, o)), '') : null,
      (tn.objects || []).length && !P().proposedFromTerrains() && !tn.features.length && !tn.points.length && !tn.boundary ? el('p', { className: 'cv-note', 'data-tn-redundant': tn.id }, t('tn.obj.redundant')) : null,
      group(t('tn.g.lines', { n: lines.length }), lines.slice(0, SHOW).map((id) => memberRow(tn, 'feature', id)), t('tn.g.lines.none')),
      lines.length > SHOW ? el('p', { className: 'cv-note' }, t('tn.g.more', { n: lines.length - SHOW })) : null,
      (tn.filters || []).length ? el('p', { className: 'cv-note', 'data-tn-filters': tn.id }, t('tn.filters.line', { list: tn.filters.map((id) => (P().state.terrainFilters || []).find((f) => f.id === id)?.name).filter(Boolean).join(', ') || '—' })) : null,
      ownGroup(tn, B),
      el('div', { className: 'cv-tn-group' }, el('div', { className: 'cv-tn-glabel' }, t('tn.g.points', { n: tn.points.length })), el('p', { className: 'cv-note', 'data-tn-points': tn.id }, tn.points.length ? t('tn.g.points.some', { n: B.counts.points, of: tn.points.length }) : t('tn.g.points.none'))),
      ...B.notes.map((n) => el('p', { className: 'cv-note', 'data-tn-note': '' }, n)));
    if (flash && flash.id === tn.id) openIds.add(tn.id);
    const d = el('details', { className: 'cv-tn' + (curId === tn.id ? ' is-current' : ''), 'data-tn': tn.id, open: openIds.has(tn.id) }, sum, body);
    d.addEventListener('toggle', () => { if (d.open) openIds.add(tn.id); else openIds.delete(tn.id); });
    d.addEventListener('pointerdown', () => { if (curId !== tn.id) { curId = tn.id; dlg?.querySelectorAll('details.cv-tn').forEach((x) => x.classList.toggle('is-current', x === d)); ctx.redraw?.(); } });
    return d;
  }
  /** 0.13 FX.778: what the project's proposed surface is made from. */
  function fromControl() {
    const own = P().proposedFromTerrains();
    const sel = el('select', { className: 'cv-select', id: 'cv-tn-from', 'data-tn-from': '' }, el('option', { value: 'objects' }, t('tn.from.objects')), el('option', { value: 'terrains' }, t('tn.from.terrains')));
    sel.value = own ? 'terrains' : 'objects';
    sel.addEventListener('change', () => {
      const v = sel.value;
      P().change(t('tn.undo.from'), (s) => { if (v === 'terrains') s.proposedFrom = 'terrains'; else delete s.proposedFrom; });
      ctx.say(t(v === 'terrains' ? 'tn.from.say.terrains' : 'tn.from.say.objects'));
    });
    const out = P().objectsOutsideTerrains();
    return el('div', { className: 'cv-tn-from', 'data-tn-from-box': '' },
      el('label', { className: 'cv-tf-f', for: 'cv-tn-from' }, el('span', {}, t('tn.from.label')), sel),
      el('p', { className: 'cv-note' }, t(own ? 'tn.from.note.terrains' : 'tn.from.note.objects')),
      own && out.length ? el('p', { className: 'cv-note is-warn', 'data-tn-outside': '' }, t('tn.from.outside', { n: out.length, list: out.slice(0, 8).map((o) => o.name).join(', ') + (out.length > 8 ? '…' : '') })) : null);
  }
  /** 0.13 FX.778: the Properties block of a pad, corridor, closed design line or feature group: make its terrain, or open / export the one it has. */
  function objectBlock(kind, id) {
    const o = P().designObjects().find((x) => x.kind === kind && x.id === id);
    if (!o) return [];
    const mine = P().terrainsOfObject(kind, id), out = [el('h3', { className: 'cv-h3', 'data-tn-ob': id }, t('tn.ob.head'))];
    if (!mine.length) {
      out.push(el('p', { className: 'cv-note' }, t('tn.ob.none')));
      out.push(el('div', { className: 'cv-actions' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-obj-terrain': id, onclick: () => makeFromObject(kind, id) }, el('i', { className: 'bi bi-layers', 'aria-hidden': 'true' }), ' ', t('tn.ob.make'))));
      return out;
    }
    for (const tn of mine) {
      const B = P().terrainBuilt(tn);
      out.push(el('p', { className: 'cv-note', 'data-obj-tn': tn.id }, B.surface ? t('tn.ob.has', { name: tn.name, n: B.stats.triangles }) : t('tn.ob.broken', { name: tn.name, why: B.problems[0] || '' })));
      out.push(el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-obj-tn-open': tn.id, onclick: () => { curId = tn.id; openIds.add(tn.id); open(); render(); } }, t('tn.ob.open')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-obj-tn-export': tn.id, disabled: !B.surface, onclick: () => ACT.export(tn) }, t('tn.ob.export'))));
    }
    return out;
  }
  function render() {
    if (!dlg) return;
    closePopup();
    const body = dlg.querySelector('[data-tn-body]'), T = list(), keep = dlg.scrollTop;
    const f = selFeature();
    shownSel = f ? f.id : null;
    body.replaceChildren(
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tn-new': '', onclick: () => create() }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }), ' ', t('tn.new')),
        f ? el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tn-new-sel': '', onclick: () => { const cur = selFeature(); if (cur) create(cur); else ctx.say(t('tn.need.line')); } }, t('tn.new.sel', { name: f.name })) : null),
      fromControl(),
      T.length ? el('div', { className: 'cv-tn-tree', 'data-tn-tree': '' }, ...T.map(terrainNode)) : el('p', { className: 'cv-note', 'data-tn-empty': '' }, t('tn.none')),
      el('p', { className: 'cv-note' }, t('tn.lede')));
    dlg.scrollTop = keep;
    ctx.redraw?.();
  }
  function open() {
    if (dlg) { dlg.querySelector('button, summary')?.focus(); return; }
    const id = 'cv-tn-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tn.close'), 'data-tn-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-tn-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('terrains'); } }, t('tn.help'));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tn-undo': '', onclick: () => { P().undo(); } }, t('tn.undo'));
    // a panel, not a <dialog>: the shell and the plan stop taking keys while any <dialog> is open, and this one stays open while you draw
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id, 'data-tn-explorer': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id }, t('tn.title')), close), el('div', { className: 'cv-dlg-body', 'data-tn-body': '' }), el('div', { className: 'cv-dlg-foot' }, help, undo)));
    close.onclick = () => shut();
    dlg.addEventListener('pointerdown', (e) => { if (popup && !popup.contains(e.target)) closePopup(); }, true);
    // the explorer is not modal: the plan's keys work beside it (keys-ui.js), but Enter or Space on one of its own buttons is that button's
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !popup && renaming === null && e.target !== dlg) { /* Esc goes on to the plan (it ends a pick or a line being drawn) */ } else if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-tn-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('tn.dock.left'), right: t('tn.dock.right'), float: t('tn.dock.float') } });
    if (list().length === 1) openIds.add(list()[0].id);
    render();
    dlg.querySelector('[data-tn-new]')?.focus();
  }
  /** Follow the project's changes; another project opened while the explorer is up is followed too (overlay() checks). */
  let heard = null;
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (flash && flash.v !== P().version) flash = null; if (renaming === null) render(); }) || null;
  }
  function shut() { flt.close(); if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; popup = null; ctx.redraw?.(); ctx.refocus?.(); }
  function command(c) {
    if (c !== 'terrains') return false;
    open();
    return true;
  }

  /** A feature line's Properties: the terrains it is in, and a quick way into one. */
  function featureBlock(lines) {   // FX.802: a line, or several (the Add to terrain command: the add box only)
    const fs = [].concat(lines), f = fs[0], one = fs.length === 1, ids = fs.map((x) => x.id);
    const T = list(), mine = T.filter((tn) => tn.features.includes(f.id) || tn.boundary === f.id || tn.holes.includes(f.id));
    const out = [el('h3', { className: 'cv-h3' }, t('tn.fb.head'))];
    const role = (tn) => (tn.boundary === f.id ? t('tn.fb.boundary') : tn.holes.includes(f.id) ? t('tn.fb.hole') : t('tn.fb.line'));
    if (one) out.push(mine.length ? el('ul', { className: 'cv-tn-ul', 'data-fl-terrains': '' }, ...mine.map((tn) => el('li', { className: 'cv-tn-li' }, el('span', { className: 'cv-grow' }, tn.name + ' · ' + role(tn)),
      el('button', { type: 'button', className: 'cv-x', 'data-fl-tn-remove': tn.id, title: t('tn.fb.remove', { name: tn.name }), 'aria-label': t('tn.fb.remove', { name: tn.name }), onclick: () => { edit(tn.id, t('tn.undo.remove'), (x) => { x.features = x.features.filter((h) => h !== f.id); if (x.boundary === f.id) x.boundary = null; x.holes = x.holes.filter((h) => h !== f.id); }); ctx.say(t('tn.removed', { name: f.name, terrain: tn.name })); } }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' })))))
      : el('p', { className: 'cv-note', 'data-fl-terrains-none': '' }, t('tn.fb.none')));
    if (!one) out.push(el('p', { className: 'cv-note', 'data-flt-many': '' }, t('flt.many', { n: fs.length })));
    const sel = el('select', { className: 'cv-select', id: 'cv-fl-tn', 'data-fl-tn-add': '', 'aria-label': t('tn.fb.add') }, el('option', { value: '' }, t('tn.fb.add')), ...T.filter((tn) => !ids.every((i) => tn.features.includes(i))).map((tn) => el('option', { value: tn.id }, tn.name)), el('option', { value: '+' }, t('tn.fb.new')));
    sel.addEventListener('change', () => {
      const v = sel.value;
      if (!v) return;
      if (v === '+') { create(one ? f : fs); return; }
      const tn = find(v), r = addLines(v, ids);
      ctx.say(t('tn.added', { name: one ? f.name : t('flt.n.lines', { n: fs.length }), terrain: tn.name }) + (r.changed ? ' ' + t('tn.use.changed') : ''));
    });
    out.push(el('div', { className: 'cv-row' }, sel, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-fl-tn-open': '', onclick: () => open() }, t('tn.fb.open'))));
    return out;
  }

  /** The terrain new lines are drawn into (the same undo step as the line): the state's own object, or null. */
  function drawInto(s) {
    if (!activeId || activeP !== P()) { activeId = null; return null; }
    const tn = (s.terrains || []).find((x) => x.id === activeId);
    if (!tn) { activeId = null; return null; }
    return tn;
  }

  /** On the plan while the explorer is open: the current terrain's triangles, its edge and its interior boundaries. */
  function overlay(c2d, toScreen, C) {
    if (dlg && heard !== P()) { listen(); curId = null; activeId = null; renaming = null; render(); }
    // the selection on the plan changed: the "New terrain from …" button names the selected line
    if (dlg && renaming === null && !popup) { const f = selFeature(), id = f ? f.id : null; if (id !== shownSel) { shownSel = id; queueMicrotask(() => { if (dlg && renaming === null && !popup) render(); }); } }
    if (!dlg || !curId) return;
    const tn = find(curId);
    if (!tn) return;
    const B = P().terrainBuilt(tn);
    if (!B.outer) return;
    c2d.save();
    const ring = (R, close = true) => { c2d.beginPath(); R.forEach((p, i) => { const q = toScreen(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); }); if (close) c2d.closePath(); };
    if (B.surface && B.stats.triangles <= 20000) {
      c2d.strokeStyle = C.action; c2d.globalAlpha = 0.28; c2d.lineWidth = 1; c2d.beginPath();
      for (const tr of B.surface.triangles()) {
        const a = toScreen(tr[0], tr[1]), b = toScreen(tr[3], tr[4]), c = toScreen(tr[6], tr[7]);
        c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.lineTo(c.x, c.y); c2d.lineTo(a.x, a.y);
      }
      c2d.stroke(); c2d.globalAlpha = 1;
    }
    c2d.strokeStyle = C.action; c2d.lineWidth = 2.5; c2d.setLineDash(tn.boundary ? [] : [8, 5]); ring(B.outer); c2d.stroke();
    c2d.setLineDash([3, 3]); c2d.lineWidth = 2;
    for (const h of B.holes) { ring(h); c2d.stroke(); }
    c2d.restore();
  }

  /** The plan items of every terrain whose contours are on (its own, from its own surface). */
  function sceneItems(mm) {
    const out = [];
    for (const tn of list()) if (tn.contours || ['triangles', 'edge', 'points', 'breaklines', 'slopes'].some((k) => tn[k])) { try { out.push(...terrainContourItems(P(), tn, mm)); } catch { /* a terrain that cannot be built has no contours */ } }
    return out;
  }
  /** 0.13 FX.777: the Project browser's right-click actions for one terrain (the same actions as its menu in the explorer). */
  function browserActions(id) {
    const tn = find(id);
    if (!tn) return [];
    return [
      { label: t('tn.m.zoom'), icon: 'bi-zoom-in', run: () => { const x = find(id); if (x) ACT.zoom(x); } },
      { label: t('fg.pb.open.terrain'), icon: 'bi-list-nested', run: () => { openIds.add(id); curId = id; open(); render(); } },
      { label: t('tn.m.rename'), icon: 'bi-pencil', run: () => { openIds.add(id); curId = id; open(); const x = find(id); if (x) ACT.rename(x); } },
      { label: t('tn.m.export'), icon: 'bi-filetype-xml', run: () => { const x = find(id); if (x) ACT.export(x); } },
      { label: t('tn.m.delete'), icon: 'bi-trash3', run: () => { const x = find(id); if (x) ACT.delete(x); } },
    ];
  }
  return { objectBlock, makeFromObject, sceneItems, volumeTo, filters: flt, lastVolume: () => lastVolume, command, open, close: () => shut(), featureBlock, drawInto, terrainsOf: (s) => s.terrains || [], browserActions, overlay, active: () => activeId, current: () => curId, create, addLines };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * workspace-civilcraft.js — CivilCraft's adapter for the shell's workspace layout engine (assets/js/app-workspace.js; 0.7 WS.12,
 * session ws-civilcraft; map docs/apps/app-workspace.md, reference workspace-bimcraft.js). The engine builds the blocks a layout
 * file names; this file fills them with CivilCraft's own things. Every tool clicks the app's own button (registry commands through
 * window.ccInput, the Landscape and Power lines tools through their own [data-cmd] buttons), so nothing here does work of its own.
 *
 *   ribbon      the Civil ribbon menu style's tabs (input-civilcraft.js STYLES.ribbon) laid out large + small, a Workspace group on
 *               Home (Civil / Landscape / Power lines), and the Landscape or Power lines workspace as a context tab while it is on
 *               (built from that workspace's own toolbar group and menus, so tools added there appear here too)
 *   toolbox     the drawing tools: Surface, Design, View, then each workspace's groups (a tool from another workspace switches to it,
 *               as its toolbar button does)
 *   slots       level (the workspace), document (the surface shown), layout (3D, profile, sections), units, detail (contour interval),
 *               fit — copies of the app's own controls that set them (the originals stay in their panels)
 *   palettes    properties (0.11 FX.305: the right panel's own Properties, heading and body, moved into the palette while a layout shows it and
 *               back when the layout goes: the app keeps one Properties, so nothing is copied), browser (the project browser: surfaces,
 *               alignments, sheets), panel (the left panel's own content)
 *   views       Plan and 3D (the plan's profile and section panels stay under the plan)
 *
 *   mountCivilWorkspace({ root }) → the engine's api (window.civilcraftWorkspace for tests)
 */
import { mountWorkspaces } from 'cc-workspace';
import { inputReady } from '/assets/js/app-workspace-input.js';
import { COMMANDS, STYLES } from './input-civilcraft.js';
import { itemIds } from '/assets/js/app-input.js';
import { t } from './i18n.js';

const WS = { 'ws.civil': 'civil', 'ws.landscape': 'landscape', 'ws.powerlines': 'powerlines' };
const WS_ICON = { 'ws.civil': 'bi-signpost-split', 'ws.landscape': 'bi-tree', 'ws.powerlines': 'bi-lightning-charge' };
// the Civil ribbon's groups, large first then small stacks of up to three (RIBBON-COMPACT); ids are input-civilcraft.js commands
const LAYOUT = {
  ground: { large: ['file.open'], small: ['surface.cad-open', 'gis.import'] },
  create: { large: ['surface.geo-mine'], small: ['surface.geo-link'] },   // FX.805: what fits no discipline tab; the rest moved
  // FX.805 (s-2467): the discipline tabs (input-civilcraft.js DISCIPLINES)
  editsurface: { large: ['surface.breakline'], small: ['surface.boundary', 'surface.points'] },   // FX.845: + Points
  boundaryedit: { large: ['surface.boundary-extract'], small: ['surface.boundary-remove'] },   // 0.15 FX.1072 (s-2672)
  tinedit: { large: ['surface.edit-boundary'], small: ['surface.tin-tri', 'surface.tin-add', 'surface.tin-rm'] },   // 0.13.1 s-2582: the rest under the group's arrow
  terrains: { large: ['surface.terrains'], small: ['surface.terrain-templates', 'surface.surface-merge', 'surface.ground-contours'] },
  surfaceview: { large: ['surface.triangles'], small: [] },   // FX.845
  styles: { large: ['surface.element-styles'], small: [] },   // s-3194: Home
  analyze: { large: ['surface.grades'], small: ['surface.measure', 'surface.eg-earthwork', 'surface.eg-progress'] },
  sitedesign: { large: ['design.pad'], small: ['surface.parking', 'surface.fences', 'surface.ramp'] },
  features: { large: ['surface.feature'], small: ['surface.feature-groups'] },
  corridors: { large: ['surface.corridors'], small: ['surface.corridor-templates', 'surface.offset-alignment', 'surface.intersection-corridors', 'surface.curve-return'] },
  roadrail: { large: ['surface.geo-road'], small: ['surface.geo-rail', 'surface.eg-route'] },
  drainagegrp: { large: ['design.pipe'], small: ['surface.eg-rain', 'surface.eg-pond', 'surface.river'] },
  utilitiesgrp: { large: ['surface.utilities'], small: ['surface.util-run', 'surface.water'] },
  review: { large: ['surface.issues'], small: [] },
  // FX.801 (s-2347): the Geometry tab's groups (input-civilcraft.js GEOMETRY_RIBBON)
  points: { large: ['surface.design-point'], small: ['surface.point-groups', 'surface.station-offset', 'surface.create-points', 'survey.inverse', 'survey.best-fit', 'survey.transform-points', 'surface.table-points', 'surface.table-parcels', 'surface.table-courses', 'surface.coord-grid'] },   // 0.13.1 s-2578
  alignments: { large: ['design.alignment'], small: ['design.alignment-from-line', 'surface.parcel-row'] },
  profiles: { large: ['design.profile'], small: ['design.pvi-add'] },
  sections: { large: ['surface.sections'], small: ['surface.free-section', 'surface.section-lines', 'surface.sample-lines'] },
  exchange: { large: ['export.landxml'], small: ['gis.import', 'gis.export'] },
  drawshapes: { large: ['cvdraw.line'], small: ['cvdraw.polyline', 'cvdraw.arc', 'cvdraw.tarc', 'cvdraw.circle', 'cvdraw.rect', 'cvdraw.sectline'] },   // 0.14 FX.958: the Drawing tab
  modifyshapes: { large: ['cvdraw.move'], small: ['cvdraw.copy', 'cvdraw.rotate', 'cvdraw.offset', 'cvdraw.fillet'] },
  traceshapes: { large: ['cvdraw.to-feature'], small: ['cvdraw.to-pad', 'cvdraw.to-parcel'] },
  featurelines: { large: ['surface.fl-terrain'], small: ['surface.fl-group', 'surface.fl-offset', 'surface.fl-slope'] },   // FX.802 (s-2459): the rest under the group's arrow
  clipboard: { large: ['edit.paste'], small: ['edit.cut', 'edit.copy', 'edit.paste-in-place', 'edit.duplicate', 'edit.delete'] },
  selection: { large: ['view.select'], small: ['edit.select-all', 'edit.select-none'] },
  export: { large: ['export.dxf'], small: ['export.dwg', 'export.ifc', 'export.machine', 'export.render'] },   // FX.801: LandXML moved to Geometry
  measure: { large: ['surface.measure'], small: ['measure.two-point', 'measure.station', 'measure.labels', 'measure.label-soe', 'measure.label-point', 'measure.label-slope', 'measure.label-bearing'] },   // 0.12 SU.2032
};
const SKIP = new Set(['surface.landscape', 'surface.powerlines']);   // the Workspace group switches workspaces on the ribbon
const WS_TAB_LABELS = new Set(['input.m.landscape', 'input.m.powerlines']);   // 0.7.1: the style's workspace tabs (context tabs here)
const TOOLBOX = [   // [label key, [ids]] — the drawing tools; workspaces follow
  ['input.grp.surface', ['surface.breakline', 'surface.boundary', 'surface.feature', 'surface.mass', 'surface.ground-contours', 'surface.river', 'surface.ramp', 'surface.sections', 'surface.free-section', 'surface.grades']],
  ['input.grp.design', ['design.alignment', 'design.alignment-from-line', 'design.pad', 'design.pipe', 'design.profile']],
  ['input.grp.view', ['view.select', 'view.fit', 'view.view3d', 'surface.measure', 'measure.two-point', 'measure.station']],   // + measure: 0.12 SU.2032
  ['input.grp.measure', ['measure.label-soe', 'measure.label-point', 'measure.label-slope', 'measure.label-bearing', 'survey.inverse', 'survey.best-fit', 'survey.transform-points', 'measure.labels']],   // 0.12 SU.2032
  ['input.grp.drawing', ['cvdraw.line', 'cvdraw.polyline', 'cvdraw.arc', 'cvdraw.tarc', 'cvdraw.circle', 'cvdraw.rect', 'cvdraw.sectline', 'cvdraw.move', 'cvdraw.copy', 'cvdraw.rotate', 'cvdraw.offset', 'cvdraw.fillet', 'cvdraw.to-feature', 'cvdraw.to-pad', 'cvdraw.to-parcel']],   // 0.14 FX.958
];
// ORS4 menu (owner 2026-11-27): File, Edit, View and the workspace switcher come first. The drawing groups show where the classic toolbar shows
// them: Surface in Civil and Power lines, Design in Civil; View and the measure tools everywhere; each workspace's own groups in it alone.
const FIRST = [['tb-file', 'input.grp.file', ['file.new', 'file.open', 'file.save', 'file.save-as']],
  ['tb-edit', 'input.grp.edit', ['edit.undo', 'edit.redo', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.delete']]];
// FX.750: the registry groups whose commands the toolbox group lists under its More button (the group keeps every command of its kind)
const MORE_OF = { 'tb-file': ['file', 'export'], 'tb-edit': ['edit'], tb0: ['surface', 'gis'], tb1: ['design'], tb2: ['view'], tb3: ['measure'], tb4: ['drawing'], 'tb-workspace': ['-'] };
const ONLY_IN = { tb0: ['civil', 'powerlines'], tb1: ['civil'], tb4: ['civil'] };
const ROW1_SHOWN = { 'tb-file': 4, 'tb-edit': 4, tb2: 4, 'tb-workspace': 3 };   // tool rows: how many of a common group show (the rest under ▾)
/** The Simple layout's own ids for Civil's drawing groups (assets/workspaces/simple-civilcraft…): where each of them shows. */
const SIMPLE_IN = { surface: ['civil', 'powerlines'], design: ['civil'] };
// menu items have no icon of their own: these, else their menu's icon (a "More" menu's dots say nothing, so a plain dot)
const ICON = { 'ls-schedule': 'bi-table', 'ls-freeform-open': 'bi-bezier', 'ls-sheets': 'bi-file-earmark-pdf', 'ls-ifc': 'bi-box-arrow-up', 'ls-size': 'bi-arrows-angle-expand',
  'ls-labels': 'bi-tag', 'pl-rules': 'bi-sliders', 'pl-stringing': 'bi-table', 'pl-quantities': 'bi-list-ol', 'pl-sheets': 'bi-file-earmark-pdf', 'pl-gis': 'bi-globe-americas',
  'pl-don-out': 'bi-box-arrow-up', 'pl-don-in': 'bi-box-arrow-in-down' };
const MORE_NAME = { Landscape: 'cv.ws.grp.lsmore', 'Power lines': 'cv.ws.grp.plmore' };   // i18n-ignore: the menus' keys (data-group-menu)

export function mountCivilWorkspace({ root }) {
  const C = () => window.civilcraft;
  const stage = root.querySelector('.cv-stage');
  const left = root.querySelector('.cv-left'), right = root.querySelector('.cv-right');
  const statusEl = root.querySelector('.cv-status');
  const byId = new Map(COMMANDS.map((c) => [c.id, c]));
  const style = STYLES.ribbon;
  let engine = null, I = null, frame = 0;
  let shown = null;   // the mounted layout's context (ORS4 menu: toolbox() lays itself out by it)
  const soon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; engine?.refresh(); }); };
  // A non-modal window (Address to site, ponds, ...) opens beside the stage in the root, so it is handed the stage's measures: the engine pads the stage by the bars
  // round the drawing area, and civilcraft.css keeps the window inside that area (--cv-dlg-t / -l / -r = the bars, -h = the room left between them).
  let boxMo = null, boxRo = null;
  const DLG_BOX = ['--cv-dlg-t', '--cv-dlg-l', '--cv-dlg-r', '--cv-dlg-h'];
  const dlgBox = () => {
    if (!stage?.isConnected) return;
    const cs = getComputedStyle(stage), pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    root.style.setProperty('--cv-dlg-t', pt + 'px'); root.style.setProperty('--cv-dlg-l', cs.paddingLeft); root.style.setProperty('--cv-dlg-r', cs.paddingRight);
    root.style.setProperty('--cv-dlg-h', Math.max(0, stage.clientHeight - pt - pb) + 'px');
  };
  const dlgBoxOn = () => { dlgBox(); if (!stage) return; boxMo ||= new MutationObserver(dlgBox); boxMo.observe(stage, { attributes: true, attributeFilter: ['style', 'class'] }); boxRo ||= new ResizeObserver(dlgBox); boxRo.observe(stage); };
  const dlgBoxOff = () => { boxMo?.disconnect(); boxRo?.disconnect(); for (const k of DLG_BOX) root.style.removeProperty(k); };
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k === 'className') e.className = v; else e.setAttribute(k, v === true ? '' : String(v)); }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : String(c));
    return e;
  };

  // ---- the app's own buttons ----
  const target = (id) => {
    const c = byId.get(id);
    if (c) return c.sel ? root.querySelector(c.sel) || document.querySelector(c.sel) : null;
    if (id.startsWith('cv:')) return root.querySelector('.cv-tools [data-cmd="' + id.slice(3) + '"]') || document.querySelector('.cv-tools [data-cmd="' + id.slice(3) + '"]');
    return null;
  };
  const textOf = (b) => { if (!b) return ''; const s = b.querySelector(':scope > span'); if (s) return s.textContent.trim(); const c = b.cloneNode(true); c.querySelector('kbd')?.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };
  const iconOf = (b) => (b?.querySelector('i.bi')?.className.match(/bi-[\w-]+/) || [null])[0] || ICON[b?.dataset.cmd]
    || [(b?.closest('details.cv-menu')?.querySelector(':scope > summary i.bi')?.className.match(/bi-[\w-]+/) || [null])[0]].find((x) => x && x !== 'bi-three-dots') || 'bi-dot';
  const wsNow = () => (root.hasAttribute('data-powerlines') ? 'powerlines' : root.hasAttribute('data-landscape') ? 'landscape' : 'civil');
  const wsName = (w) => t(w === 'powerlines' ? 'pl.ws.name' : w === 'landscape' ? 'ls.ws.landscape' : 'ls.ws.civil');
  const wsSelect = () => root.querySelector('[data-ls-workspace]');
  function setWorkspace(w) {
    const s = wsSelect(); if (!s || wsNow() === w) return;
    s.value = w; s.dispatchEvent(new Event('change', { bubbles: true }));
    C()?.say(w === 'civil' ? t('ls.ws.off') : t(w === 'landscape' ? 'ls.ws.on' : 'pl.ws.on'));
  }
  /** Why a button cannot run now ('' = it can). A button hidden only because another workspace hides its toolbar group still runs. */
  function why(b) {
    if (!b) return t('cv.ws.why.notbuilt');
    if (b.disabled || b.getAttribute('aria-disabled') === 'true') return b.getAttribute('title') || t('cv.ws.why.off');
    const h = b.closest('[hidden]');
    if (h && !b.closest('details') && !h.matches('.cv-tool-group')) return b.getAttribute('title') || t('cv.ws.why.off');
    return '';
  }
  const pressed = (b) => !!b && (b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true');

  // ---- the ribbon ----
  const stack = (ids) => { const out = []; for (let i = 0; i < ids.length; i += 3) out.push(ids.slice(i, i + 3)); return out; };
  function civilTabs() {
    // 0.7.1: the style's Landscape and Power lines tabs are left out: workspaceTab() below makes them context tabs
    return style.tabs.filter((tab) => !WS_TAB_LABELS.has(tab.label)).map((tab, ti) => {
      const groups = tab.panels.map((pn, pi) => {
        // FX.724 (m-1738, s-2347, s-2348): a panel's items are ids, { id, size } or { split: [ids] } since the 0.8 compact ribbon, and the rest of the group sits in
        // its `more` list. Reading them as plain ids left Home with the Workspace group alone: Alignment, Pad, Pipes, Feature line and the whole More list had
        // no button in any ribbon layout. Every command of the panel is shown now: LAYOUT's picks large and small, everything else under the group's arrow.
        const key = pn.label.replace('input.m.', ''), ok = (id) => byId.has(id) && !SKIP.has(id);
        const ids = [...new Set(pn.items.flatMap(itemIds))].filter(ok), rest = [...new Set(pn.more || [])].filter(ok);
        const all = [...ids, ...rest.filter((id) => !ids.includes(id))];
        // s-2678 (Zane, 2026-12-12): a { split: [ids] } item is ONE tool with a caret (the ribbon engine's `splits`: first id → every id): the others are not drawn again
        const splits = {};
        for (const it of pn.items) if (it && Array.isArray(it.split)) { const s = it.split.filter(ok); if (s.length > 1) splits[s[0]] = s; }
        const inSplit = new Set(Object.values(splits).flatMap((s) => s.slice(1)));
        const lay = LAYOUT[key] || { large: ids, small: [] };
        const large = lay.large.filter((id) => all.includes(id) && !inSplit.has(id)), small = lay.small.filter((id) => all.includes(id) && !large.includes(id) && !inSplit.has(id));
        const more = all.filter((id) => !large.includes(id) && !small.includes(id) && !inSplit.has(id));
        return { id: 'g' + ti + '-' + pi, label: t(pn.label), large, stacks: stack(small), ...(Object.keys(splits).length ? { splits } : {}), ...(more.length ? { more } : {}) };
      }).filter((g) => g.large.length || g.stacks.length || g.more?.length);
      if (ti === 0) groups.unshift({ id: 'workspace', label: t('cv.ws.switcher'), large: Object.keys(WS), stacks: [], more: [...SKIP].filter((id) => byId.has(id)) });   // FX.750: the Surface menu's two workspace switches (surface.landscape / surface.powerlines) under its arrow   // owner 2026-11-28: the three workspaces as large buttons side by side, not a small stack
      return { tab: 't' + ti, label: t(tab.label), groups };
    });
  }
  /** A workspace's tab, from its own toolbar group: the row's buttons, then each menu as a group (its summary names it). */
  function workspaceTab(w) {
    const g = root.querySelector(w === 'landscape' ? '.cv-tools [data-ls-group]:not(.cv-ls-wsgroup)' : '.cv-tools [data-pl-group]');
    if (!g) return null;
    const row = g.querySelector('.cv-tool-row');
    const direct = [...(row?.children || [])].filter((n) => n.matches('button[data-cmd]')).map((b) => 'cv:' + b.dataset.cmd);
    const groups = direct.length ? [{ id: w + '-tools', label: textOf(g.querySelector('.cv-tool-label')) || wsName(w), large: direct.slice(0, 1), stacks: stack(direct.slice(1)) }] : [];
    for (const d of row?.querySelectorAll(':scope > details.cv-menu') || []) {
      const ids = [...d.querySelectorAll('.cv-menu-list > button[data-cmd]')].map((b) => 'cv:' + b.dataset.cmd);
      if (!ids.length) continue;
      const key = MORE_NAME[d.dataset.groupMenu];
      groups.push({ id: w + '-' + (d.dataset.groupMenu || groups.length).toString().toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: key ? t(key) : textOf(d.querySelector(':scope > summary')), large: ids.slice(0, 1), stacks: stack(ids.slice(1)) });
    }
    return { tab: w, label: wsName(w), context: true, groups };
  }
  const ribbon = () => [...civilTabs(), workspaceTab('landscape'), workspaceTab('powerlines')].filter(Boolean);

  // ---- the toolbox ----
  function toolbox() {
    const now = wsNow(), simple = String(shown?.layout || '').startsWith('simple-'), rows = !!shown?.has('toolrows') && !shown.has('toolbox');
    // ids tb0 … tb3 and the workspace groups' own are what they were: a saved dock or a person's own layout names them
    const draw = TOOLBOX.map(([k, ids], i) => ({ id: 'tb' + i, label: t(k), tools: ids.filter((id) => byId.has(id)) }));
    const view = draw.splice(2, 1)[0];
    const first = FIRST.map(([id, k, ids]) => ({ id, label: t(k), tools: ids.filter((x) => byId.has(x)) }));
    const switcher = { id: 'tb-workspace', label: t('cv.ws.switcher'), tools: wsSelect() ? Object.keys(WS).filter((id) => [...wsSelect().options].some((o) => o.value === WS[id])) : [], ...(simple ? { follow: 'look' } : {}) };
    const out = [...first, view, switcher].map((g) => ({ ...g, row: 1, ...(simple && g.id === 'tb-workspace' ? { visible: 1 } : rows && ROW1_SHOWN[g.id] ? { visible: ROW1_SHOWN[g.id] } : {}) }));
    for (const g of draw) out.push({ ...g, row: 2,...(ONLY_IN[g.id] && !ONLY_IN[g.id].includes(now) ? { away: true } : {}) });
    for (const w of ['landscape', 'powerlines']) for (const g of workspaceTab(w)?.groups || []) out.push({ id: g.id, label: w === 'landscape' && g.id === 'landscape-tools' ? wsName(w) : g.label, tools: [...g.large, ...g.stacks.flat()], row: 2, ...(w !== now ? { away: true } : {}), ...(simple ? { follow: true } : {}) });
    if (simple) for (const [id, where] of Object.entries(SIMPLE_IN)) if (!where.includes(now)) out.push({ id, label: '', tools: ['view.fit'], away: true });
    // FX.750 (owner 2026-12-01: every command has a button): the registry's other commands of a group are that group's More list, so a toolbox or tool-row
    // layout (no ribbon arrows) loses none. Landscape and Power lines tools stay in their own workspace's groups (they are on screen once it is on).
    const listed = new Set(out.flatMap((g) => g.tools)), keyed = (id) => id === 'view.problems' || id.startsWith('app.');
    for (const g of out) {
      const regs = MORE_OF[g.id]; if (!regs) continue;
      g.more = g.id === 'tb-workspace' ? [...SKIP].filter((id) => byId.has(id))   // the two switches the Surface menu holds sit with the switcher
        : COMMANDS.filter((c) => regs.includes(c.group) && !listed.has(c.id) && !keyed(c.id) && !SKIP.has(c.id)).map((c) => c.id);
    }
    return out.filter((g) => g.tools.length || g.more?.length);
  }

  // ---- slots: copies of the app's own controls (the originals keep their place and their labels) ----
  function mirror(src, aria) {
    const s = el('select', { className: 'cv-select cv-ws-mirror', 'aria-label': aria });
    const sync = () => {
      const from = typeof src === 'function' ? src() : src; if (!from) return;
      const sig = [...from.options].map((o) => o.value + '\u0000' + o.textContent + (o.disabled ? '\u0001' : '')).join('|');
      if (s.dataset.sig !== sig) { s.dataset.sig = sig; s.replaceChildren(...[...from.options].map((o) => el('option', { value: o.value, disabled: o.disabled }, o.textContent))); }
      if (document.activeElement !== s) s.value = from.value;
      s.disabled = from.disabled;
    };
    s.addEventListener('change', () => { const from = typeof src === 'function' ? src() : src; if (!from) return; from.value = s.value; from.dispatchEvent(new Event('change', { bubbles: true })); soon(); });
    s.ccSync = sync;
    return s;
  }
  const mirrors = [];
  const labelled = (text, ctl) => { mirrors.push(ctl); return el('label', { className: 'cv-ws-slot' }, el('span', {}, text), ctl); };
  const wsMirror = mirror(wsSelect, t('cv.ws.switcher'));
  const surfMirror = mirror(root.querySelector('[data-show-surface]'), t('ui.surface'));
  const unitsMirror = mirror(root.querySelector('[data-units]'), t('ui.site.units'));
  const intervalMirror = mirror(root.querySelector('[data-interval]'), t('ui.display.interval'));
  mirrors.push(wsMirror, surfMirror);
  const slotNodes = {
    level: [wsMirror], document: [surfMirror], units: [labelled(t('ui.site.units'), unitsMirror)], detail: [labelled(t('ui.display.interval'), intervalMirror)],
  };

  // ---- the project browser ----
  /** A small menu at (x, y), kept inside the window: items [{ label, icon, run }]; arrows move, Enter runs, Esc closes. */
  let pbPop = null;
  function pbMenu(x, y, name, items) {
    pbPop?.remove(); pbPop = null;
    if (!items.length) return;
    const pop = el('div', { className: 'cv-pb-menu', role: 'menu', 'aria-label': t('cv.ws.pb.menu', { name }), 'data-cv-pb-menu': '' },
      ...items.map((it) => el('button', { type: 'button', role: 'menuitem', className: 'cv-pb-item', onclick: () => { close(); it.run(); } }, el('i', { className: 'bi ' + it.icon, 'aria-hidden': 'true' }), el('span', {}, it.label))));
    const close = () => { pop.remove(); if (pbPop === pop) pbPop = null; document.removeEventListener('pointerdown', away, true); };
    const away = (e) => { if (!pop.contains(e.target)) close(); };
    document.body.append(pop); pbPop = pop;
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
    pop.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
    const btns = [...pop.querySelectorAll('button')];
    btns[0]?.focus();
    pop.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    });
    setTimeout(() => document.addEventListener('pointerdown', away, true), 0);
  }
  const browser = el('div', { className: 'cv-ws-browser', 'data-cv-ws-browser': '' });
  let browserSig = '';
  function renderBrowser() {
    const c = C(); if (!c) return;
    const p = c.project, st = p.state, shown = root.querySelector('[data-show-surface]')?.value || 'eg';
    const hasEg = p.points.length >= 3 || !!st.surface?.tin, hasFg = (st.pads || []).length > 0;
    const als = (st.alignments || []).map((a) => [a.id, a.name]);
    const ls = root.querySelector('[data-cmd="ls-sheets"]'), pl = root.querySelector('[data-cmd="pl-sheets"]');
    const tns = (st.terrains || []).map((x) => [x.id, x.name]), fgs = (st.featureGroups || []).map((x) => [x.id, x.name, x.ix ? x.members.filter((m) => /^(oa|rt)/.test(m.id)).map((m) => [m.id, (/^rt/.test(m.id) ? st.curveReturns : st.offsetAlignments)?.find((q) => q.id === m.id)?.name || '?']) : null, c.sel?.id === x.id || !!x.ix && c.sel?.kind === 'offalign' && c.sel.id]);   // 0.13 FX.777: terrains, corridors and feature groups
    const cors = (c.corridors?.list?.() || p.corridorEntries().map((e) => ({ key: e.key, alignment: e.a.id, alignmentName: e.a.name, name: e.main ? e.a.name : (e.c.name || e.key), on: true }))).map((e) => [e.key, e.alignment, e.name, e.alignmentName, e.on, e.ref ? e.ref.file : '']);   // 0.13 FX.780: every corridor, under its alignment
    const ofs = (c.offsetAlignments?.list?.() || []).map((x) => [x.rec.id, x.rec.parent, x.rec.name, x.parent?.name || '', x.rec.on !== false]);   // 0.13 WB.11: offset alignments, under their parent
    const sig = JSON.stringify([shown, hasEg, hasFg, als, c.sel?.kind === 'alignment' || c.sel?.kind === 'offalign' ? c.sel.id : null, !!ls, why(pl), tns, fgs, cors, ofs, c.terrains?.current?.(), c.featureGroups?.current?.()]);
    if (sig === browserSig || browser.contains(document.activeElement) && document.activeElement.matches('select, input')) return;
    browserSig = sig;
    const item = (text, attrs, onClick, current) => {
      const b = el('button', { type: 'button', className: 'cv-ws-pb-go', 'aria-current': current ? 'true' : null, ...attrs }, text);
      if (onClick) b.addEventListener('click', onClick);
      return el('li', {}, b);
    };
    const group = (title, items, none, n = items.length) => el('details', { className: 'cv-ws-pb-group', open: true }, el('summary', {}, title + ' (' + n + ')'),
      items.length ? el('ul', {}, items) : el('p', { className: 'cv-note' }, none));
    const setSurface = (v) => { const s = root.querySelector('[data-show-surface]'); if (!s) return; s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); browserSig = ''; soon(); };
    const surfaces = [hasEg ? item(t('surface.eg'), { 'data-cv-pb-surface': 'eg' }, () => setSurface('eg'), shown === 'eg') : null,
      hasFg ? item(t('ui.display.fg'), { 'data-cv-pb-surface': 'fg' }, () => setSurface('fg'), shown === 'fg') : null].filter(Boolean);
    const alignments = als.map(([id, name]) => item(name, { 'data-cv-pb-alignment': id }, () => { if (!window.ccState?.select([{ kind: 'alignment', id }])) c.select({ kind: 'alignment', id }); }, c.sel?.kind === 'alignment' && c.sel.id === id));
    const sheets = [...als.map(([id, name]) => item(t('cv.ws.pb.pp', { name }), { 'data-cv-pb-pp': id }, () => c.sheets.open(id))),
      ls ? item(textOf(ls), { 'data-cv-pb-sheets': 'ls-sheets' }, () => c.command('ls-sheets')) : null,
      pl ? item(textOf(pl), { 'data-cv-pb-sheets': 'pl-sheets', 'aria-disabled': why(pl) ? 'true' : null, title: why(pl) || null }, () => { const w = why(pl); if (w) c.say(w); else c.command('pl-sheets'); }) : null].filter(Boolean);
    // 0.13 FX.777 (s-2408 recommendation 3): Terrains, Corridors and Feature groups. A click selects or zooms; a right-click (or Shift+F10 / the menu key) opens the
    // same actions the dialogs have.
    const zoomBox = (b) => { if (b) C()?.view?.fit?.(b); };
    const boundsOf = (pts) => { const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), pad = Math.max(1, (Math.max(...xs) - Math.min(...xs)) * 0.1); return { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }; };
    const rich = (name, kind, id, actions, onClick, current) => {
      const li = item(name, { [kind]: id }, onClick, current);
      const b = li.firstChild, show = (x, y) => pbMenu(x, y, name, actions());
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); show(e.clientX, e.clientY); });
      b.addEventListener('keydown', (e) => { if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); const r = b.getBoundingClientRect(); show(r.left, r.bottom); } });
      b.setAttribute('aria-haspopup', 'menu');
      return li;
    };
    const offLi = ([id, , name, , on]) => rich(on ? name : name + ' (' + t('co.pb.off') + ')', 'data-cv-pb-offalign', id, () => c.offsetAlignments?.browserActions?.(id) || [], () => c.select({ kind: 'offalign', id }), c.sel?.kind === 'offalign' && c.sel.id === id);   // WB.11
    const terrains = tns.map(([id, name]) => rich(name, 'data-cv-pb-terrain', id, () => c.terrains?.browserActions?.(id) || [], () => { const x = (c.project.state.terrains || []).find((q) => q.id === id); if (!x) return; const B = c.project.terrainBuilt(x); if (B.outer?.length) zoomBox(boundsOf(B.outer)); else c.say(t('tn.err.empty')); }, c.terrains?.current?.() === id));
    const corridorLi = ([key, aid, name, , on]) => rich(on ? name : name + ' (' + t('co.pb.off') + ')', 'data-cv-pb-corridor', key, () => [
      { label: t('cv.ws.pb.select'), icon: 'bi-cursor', run: () => c.select({ kind: 'alignment', id: aid }) },
      { label: t('cv.ws.pb.zoom'), icon: 'bi-zoom-in', run: () => { const a = c.project.state.alignments.find((x) => x.id === aid), al = a && c.project.alignment(a); const ps = al?.ok ? al.pieces() : []; if (ps.length) zoomBox(boundsOf(ps.flatMap((e) => [e.p0, e.p1]))); } },
      { label: t('cv.ws.pb.order'), icon: 'bi-intersect', run: () => c.command('surface-merge') },
      { label: t('co.pb.open'), icon: 'bi-signpost-split', run: () => c.corridors?.open?.() },
    ], () => { if (!window.ccState?.select([{ kind: 'alignment', id: aid }])) c.select({ kind: 'alignment', id: aid }); }, c.sel?.kind === 'alignment' && c.sel.id === aid);
    const corridors = [...new Set([...cors.map((q) => q[1]), ...ofs.map((q) => q[1])])].map((aid) => { const mine = cors.filter((q) => q[1] === aid), a0 = mine[0] || [0, aid, 0, (ofs.find((q) => q[1] === aid) || [])[3]], mo = ofs.filter((q) => q[1] === aid); return el('li', { className: 'cv-ws-pb-sub', 'data-cv-pb-corridors-of': aid }, el('span', { className: 'cv-ws-pb-sublabel' }, a0[3] + (a0[5] ? ' (' + t('co.badge') + ')' : '')), el('ul', {}, [...mine.map(corridorLi), ...mo.map(offLi)])); });   // WB.11: the offset alignments are listed here too
    for (const li of alignments) { const id = li.firstChild.getAttribute('data-cv-pb-alignment'), mine = ofs.filter((q) => q[1] === id); if (mine.length) li.append(el('ul', { 'data-cv-pb-offsets-of': id }, mine.map(offLi))); }
    /** s-3311: an intersection corridor's offset alignments and curve returns, under it. */
    const withKids = (kids, li) => { if (kids?.length) li.append(el('details', { className: 'cv-ws-pb-kids', 'data-cv-pb-kids': '' }, el('summary', {}, t('ix.pb.parts', { n: kids.length })), el('ul', {}, kids.map(([id, name]) => offLi([id, null, name, null, true]))))); return li; };
    const groups = fgs.map(([id, name, kids]) => withKids(kids, rich(name, 'data-cv-pb-group', id, () => c.featureGroups?.browserActions?.(id) || [], () => { c.featureGroups?.focus?.(id, { zoom: true }); }, c.featureGroups?.current?.() === id)));
    browser.replaceChildren(group(t('cv.ws.pb.sitesurfaces'), surfaces, t('cv.ws.pb.surfaces.none')), group(t('cv.ws.pb.terrains'), terrains, t('cv.ws.pb.terrains.none')), group(t('cv.ws.pb.corridors'), corridors, t('cv.ws.pb.corridors.none'), cors.length + ofs.length), group(t('cv.ws.pb.groups'), groups, t('cv.ws.pb.groups.none')), group(t('cv.ws.pb.alignments'), alignments, t('cv.ws.pb.alignments.none')),
      group(t('cv.ws.pb.sheets'), sheets, t('cv.ws.pb.sheets.none')));
  }

  // ---- views: the plan and the 3D site view ----
  const is3D = () => { const h = root.querySelector('[data-view3d]'); return !!h && !h.hidden; };
  const VIEWS = () => [{ id: 'plan', kind: 'plan', name: t('cv.ws.view.plan'), icon: 'bi-map' }, { id: '3d', kind: '3d', name: t('ui.view3d'), icon: 'bi-badge-3d' }];

  // ---- Properties (FX.305): the app's own heading and body, borrowed by the properties palette ----
  const propsHead = right?.querySelector('[data-props-h]'), propsBody = right?.querySelector('[data-props]');
  const propsHome = propsBody ? { parent: propsBody.parentNode, head: propsHead?.nextSibling === propsBody ? propsHead : null } : null;
  /** The palette went away with its layout: Properties go back to the right panel, heading first, as the page made them. */
  function propsHome_() {
    if (!propsBody || !propsHome) return;
    if (propsHead && propsHead.parentNode !== propsHome.parent) propsHome.parent.insertBefore(propsHead, propsHome.parent.firstChild);
    if (propsBody.parentNode !== propsHome.parent) propsHome.parent.append(propsBody);
  }
  // 0.14 FX.971: with Properties in the left panel's palette the right panel holds nothing and steps aside (FX.846), but an add-on's panel (api.ui.panelTab and
  // panelSection draw in the right panel) is something to hold: the panel is on screen for as long as an add-on section is in it, as it is in the other apps, and says
  // what it holds (adapter.panelNames.rest, as PartCraft's does). Its emptied Properties section stays out of the way.
  let propsAside = false;
  const banner = () => root.querySelector('[data-assist-banner]');
  const addonSections = () => (right ? right.querySelectorAll(':scope > .shell-addon-section') : []);
  function rightSync() {
    if (!right) return;
    const aside = propsAside && !addonSections().length;
    root.classList.toggle('cv-ws-noright', aside); right.classList.toggle('ws-hide', aside);
    propsHome?.parent.classList.toggle('ws-hide', propsAside);
    // 0.14 FX.993: the assistant-connected banner lives in the right panel; while that panel is aside it sits at the top of the stage (in the flow, never over the plan)
    const ban = banner();
    if (ban && stage) { if (aside && ban.parentNode !== stage) stage.insertBefore(ban, stage.firstChild); else if (!aside && ban.parentNode !== right) right.insertBefore(ban, right.firstChild); }
  }
  if (right) new MutationObserver(() => { if (propsAside) { rightSync(); soon(); } }).observe(right, { childList: true });

  function pickRefs(ids) {
    const c = C(), r = window.ccState?.refs(ids) || []; if (!c || !r.length) return false;
    const pts = r.filter((x) => x.kind === 'point').map((x) => x.id);
    if (pts.length) { c.pick(pts); soon(); return true; }
    const st = c.project.state, LISTS = { alignment: st.alignments, pad: st.pads };
    for (const x of r) { const hit = (LISTS[x.kind] || []).find((o) => String(o.id) === x.id); if (hit) { c.select({ kind: x.kind, id: hit.id }); soon(); return true; } }
    return false;
  }
  const adapter = {
    app: 'civilcraft', root, stage, panels: { left, right }, status: statusEl,
    t: (k, v) => t(k, v), say: (text) => C()?.say(text),
    actions: ['open', 'save', 'undo', 'redo', 'select', 'clear', 'fit'],
    state() {
      const c = C(); if (!c) return { document: null, name: '', selection: [] };
      const tool = c.tool || 'select', b = tool === 'select' ? null : root.querySelector('.cv-tools [data-cmd="' + tool + '"]');
      // ТЗ-004.03: the left status label (and contextual ribbon tab) follow the whole Revit element selection.
      const rv = Array.isArray(c.revitSelected) ? c.revitSelected.map((k) => {
        const s = String(k), i = s.indexOf(':');
        return i < 0 ? { kind: s } : { kind: s.slice(0, i), id: s.slice(i + 1) };
      }) : [];
      const selection = rv.length ? rv : c.sel ? [c.sel] : c.picked;
      const kinds = rv.length ? [...new Set(rv.map((x) => x.kind))] : c.sel ? [c.sel.kind] : c.picked.length ? ['point'] : [];
      return { document: c.project, name: c.project.state.name || t('cv.ws.untitled'), dirty: !!c.project.dirty, busy: !(root.querySelector('[data-busy]')?.hidden ?? true),
        selection, tool, toolLabel: tool === 'select' ? '' : textOf(b), other: false,   // '' = the engine's own word for "the tool"
        kinds, mode: is3D() ? '3d' : 'plan' };   // 0.11 UI.25: into ccState
    },
    // 0.11 UI.25: ccState.select / reveal / highlight. Refs: { kind: 'alignment' | 'pad', id } (one object, as a click picks it) or survey points
    // ({ kind: 'point', id: <number> }, any number of them). Anything else is not taken (false): a Problems line then uses CivilCraft's own adapter.
    select: (ids) => pickRefs(ids), reveal: (ids) => pickRefs(ids), highlight: (ids) => pickRefs(ids),
    endTool() { if (C() && C().tool !== 'select') C().setTool('select'); },
    ribbon, contextTab: () => (wsNow() === 'civil' ? null : wsNow()), toolbox, rowsMore: true,   // FX.750
    tool(id) {
      const a = { open: 'file.open', save: 'file.save', undo: 'edit.undo', redo: 'edit.redo', select: 'view.select', clear: 'edit.select-none', fit: 'view.fit' }[id];
      if (a) id = a;
      if (WS[id]) return { label: wsName(WS[id]), icon: WS_ICON[id], built: !!wsSelect() };
      const c = byId.get(id);
      if (c) return { label: t((style.labels || {})[id] || c.label), icon: c.icon || 'bi-dot', built: !!target(id) };
      const b = target(id);
      return { label: textOf(b) || id, icon: iconOf(b), built: !!b };
    },
    can(id) {
      const a = { open: 'file.open', save: 'file.save', undo: 'edit.undo', redo: 'edit.redo', select: 'view.select', clear: 'edit.select-none', fit: 'view.fit' }[id];
      if (a) id = a;
      if (WS[id]) return wsSelect() ? { enabled: true, reason: '' } : { enabled: false, reason: t('cv.ws.why.notbuilt') };
      const w = why(target(id));
      return { enabled: !w, reason: w };
    },
    async run(id) {
      const a = { open: 'file.open', save: 'file.save', undo: 'edit.undo', redo: 'edit.redo', select: 'view.select', clear: 'edit.select-none', fit: 'view.fit' }[id];
      if (a) id = a;
      if (WS[id]) { setWorkspace(WS[id]); soon(); return; }
      const b = target(id); if (!b || why(b)) return;
      // the registry's way when it can (a button another workspace hides is clicked as its own toolbar would be)
      if (byId.has(id) && I && !b.closest('[hidden]')) await I.run(id); else b.click();
      soon();
    },
    pressed(id) {
      if (WS[id]) return wsNow() === WS[id];
      return pressed(target(id));
    },
    options(s) {
      const running = s.tool && s.tool !== 'select';
      return { title: running ? s.toolLabel : t('cv.ws.opt.select'), text: running ? root.querySelector('[data-toolhint]')?.textContent || '' : s.selection.length ? t(shown?.block?.('palettes')?.place === 'left-panel' ? 'cv.ws.opt.picked.left' : 'cv.ws.opt.picked') : t('cv.ws.opt.idle') };
    },
    toolOptions: () => null,
    showProperties() { (propsHead || root.querySelector('[data-props-h]'))?.scrollIntoView({ block: 'nearest' }); (propsBody || root.querySelector('[data-props]'))?.querySelector(':is(input, select, button)')?.focus(); },
    slots: {
      level: { label: t('cv.ws.switcher'), nodes: () => slotNodes.level },
      document: { label: t('ui.surface'), nodes: () => slotNodes.document },
      layout: { label: '', nodes: (c) => ['view.view3d', 'design.profile', 'surface.sections'].map((id) => c.tool(id, 'quickbar', true)) },
      units: { label: '', nodes: () => slotNodes.units },
      detail: { label: t('ui.display.interval'), nodes: () => slotNodes.detail },
      fit: { label: t('ui.tb.fit'), nodes: (c) => [c.tool('view.fit', 'viewbar', true)] },
    },
    palettes: {
      properties: { label: t('ui.props'), title: propsHead, body: () => propsBody },
      browser: { label: t('cv.ws.browser'), hint: t('cv.ws.browser.hint'), body: () => browser },
      panel: { label: t('cv.ws.panel') },
    },
    views: {
      list: VIEWS, token: () => C()?.project || null, initial: () => (is3D() ? '3d' : 'plan'),
      current: () => (is3D() ? '3d' : 'plan'),
      go: (id) => { const c = C(); if (!c) return; if ((id === '3d') !== is3D()) c.show3D(id === '3d'); soon(); },
    },
    viewports: { flat: true, set: (layout) => C()?.viewports?.set(layout === 'four' ? 'four' : 'single') },   // 0.12 FX.306 (four plan panes; the 3D site view stays its own view)
    toolbar: () => root.querySelector(':scope > .cv-tools'),
    hide: [],
    panelNames: { rest: { el: right, name: t('shell.ws.addons') } },   // 0.14 FX.971: what the right panel holds once Properties moved to the palette
    // 0.13 FX.846 (s-2488): with Properties in the left panel's palette (the Ribbon and project browser layout, PRO-cad1 ...) the app's own right panel was left on screen EMPTY,
    // headed "Properties", while the real Properties sat in a short pane at the left: "the alignment properties box is glitching". The right panel steps aside, as DetailCraft's does.
    entered(ctx) {
      shown = ctx; root.classList.toggle('cv-ws-palettes', ctx.has('palettes'));
      propsAside = ctx.has('palettes') && ctx.block?.('palettes')?.place === 'left-panel';
      rightSync();   // 0.14 FX.971: steps aside only while no add-on section is in it
      dlgBoxOn(); soon();
    },
    leaving() { propsAside = false; rightSync(); },
    left() { shown = null; dlgBoxOff(); root.classList.remove('cv-ws-palettes'); propsAside = false; rightSync(); propsHome_(); },
    refresh() { if (propsBody && (!propsBody.isConnected || (propsHead && !propsHead.isConnected))) propsHome_(); for (const m of mirrors) m.ccSync?.(); renderBrowser(); },
    resized() { C()?.view?.resize?.(); C()?.view3d?.view?.resize?.(); },
  };

  // the app tells nobody when it changes: watch what its own refresh touches (tool buttons, Properties, the status line, panels)
  const watch = new MutationObserver(soon);
  const tools = root.querySelector('.cv-tools');
  if (tools) watch.observe(tools, { subtree: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-checked', 'disabled', 'hidden', 'title'] });
  for (const n of [root.querySelector('[data-props]'), root.querySelector('[data-status]'), root.querySelector('[data-view3d]'), root.querySelector('[data-profile-panel]'), root.querySelector('[data-sections-panel]')]) if (n) watch.observe(n, { childList: true, attributes: true, attributeFilter: ['hidden'], characterData: true, subtree: n.matches('[data-status]') });
  watch.observe(root, { attributes: true, attributeFilter: ['data-landscape', 'data-powerlines'] });

  inputReady().then((x) => { I = x; soon(); });
  engine = mountWorkspaces(window.ccState?.adapt ? window.ccState.adapt(adapter) : adapter);   // 0.11 UI.25: kinds, mode, view, problems into ccState
  window.civilcraftWorkspace = { engine, adapter };
  return engine;
}

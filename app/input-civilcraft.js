/* SPDX-License-Identifier: Apache-2.0 */
/**
 * input-civilcraft.js — CivilCraft's command registry for the shell's input engine (0.5 track IP.3; engine
 * assets/js/app-input.js + app-input-ui.js, map docs/apps/app-input.md; manifest "input": "input-civilcraft.js").
 * DOM-free data, plus hooks() which runs only on the page.
 *
 * COMMANDS: every toolbar command (ui.inc $__tools, the Surface group's More menu, the Edit menu), the grade overlay (E,
 * the Display panel's checkbox) and adding PVIs in the profile view (I).
 *   id       stable id (people's own styles and .ccinput.json files name it — never rename one)
 *   sel      the app's own button the shell clicks (one code path for every style). The Edit group's Copy and Paste repeat in
 *            its More menu, so toolbar buttons are found inside their group ([data-tb-key="…"] is the group's fixed key: a packed page translates aria-label in place, so a selector on it breaks in every language but English)
 *   defKeys  CivilCraft's own keys (civilcraft.js's keydown handler): the CivilCraft style
 * Labels are text keys `input.cmd.<id>` in lang/en.json.
 *
 * STYLES: CivilCraft (today's toolbar), Drafting classic (a small ribbon and a command line of typed words), Civil ribbon
 * (tabs the way civil design programs group their tools: Home, Surfaces, Modify, Geolocation, View, Output). Named for a
 * way of working, never for a product.
 */

import { setMouse } from './input-mouse.js';

const C = (id, group, icon, sel, more = {}) => ({ id, group, icon, sel, label: 'input.cmd.' + id, defKeys: [], ...more });
const T = (grp, cmd) => `.cv-tools [data-tb-key="${grp}"] [data-cmd="${cmd}"]`;   // a toolbar button inside its group
const E = (cmd) => `[data-edit-menu] [data-cmd="${cmd}"]`;
/**
 * 0.7.1: the Landscape and Power lines workspaces' tools (landscape/landscape-ui.js + its grade / hardscape / irrigation menus,
 * powerline/powerline-ui.js): their toolbar groups are in the page from the start, hidden until the workspace is on, and each
 * tool turns its workspace on (hooks().why lets them run, as the workspace layouts do). [ribbon panel, [[id, data-cmd, icon]]];
 * command `landscape.<id>` / `powerlines.<id>`, group = the workspace.
 */
const LANDSCAPE = [
  ['ls-plants', [['plant', 'ls-plant', 'bi-tree'], ['bed', 'ls-bed', 'bi-flower1'], ['hedge', 'ls-hedge', 'bi-border-style']]],
  ['ls-grade', [['platform', 'ls-platform', 'bi-layers'], ['berm', 'ls-berm', 'bi-triangle'], ['swale', 'ls-swale', 'bi-water'], ['area', 'ls-area', 'bi-bounding-box-circles'],
    ['spot', 'ls-spot', 'bi-geo'], ['contour', 'ls-contour', 'bi-bezier2'], ['slope', 'ls-slope', 'bi-percent'], ['flow', 'ls-flow', 'bi-arrow-down-right']]],
  ['ls-hardscape', [['paving', 'ls-paving', 'bi-grid-3x3'], ['path', 'ls-path', 'bi-signpost'], ['wall', 'ls-wall', 'bi-bricks'], ['kerb', 'ls-kerb', 'bi-border-bottom'],
    ['ramp', 'ls-ramp', 'bi-arrow-up-right'], ['steps', 'ls-steps', 'bi-bar-chart-steps']]],
  ['ls-irrigation', [['head', 'ls-head', 'bi-droplet'], ['lateral', 'ls-lateral', 'bi-share'], ['main', 'ls-main', 'bi-diagram-2'], ['valve', 'ls-valve', 'bi-toggle-on'],
    ['drip', 'ls-drip', 'bi-moisture'], ['poc', 'ls-poc', 'bi-plug'], ['coverage', 'ls-coverage', 'bi-bullseye'], ['check', 'ls-check', 'bi-clipboard-check']]],
  ['ls-output', [['schedule', 'ls-schedule', 'bi-table'], ['freeform', 'ls-freeform-open', 'bi-bezier'], ['sheets', 'ls-sheets', 'bi-file-earmark-pdf'], ['ifc', 'ls-ifc', 'bi-box-arrow-up'],
    ['size', 'ls-size', 'bi-arrows-angle-expand'], ['labels', 'ls-labels', 'bi-tag']]],
];
const POWERLINES = [
  ['pl-draw', [['line', 'pl-line', 'bi-lightning-charge'], ['support', 'pl-support', 'bi-plus-circle'], ['route', 'pl-route', 'bi-bezier2'], ['equip', 'pl-equip', 'bi-box'],
    ['obstacle', 'pl-obstacle', 'bi-exclamation-diamond'], ['profile', 'pl-profile', 'bi-graph-down']]],
  ['pl-output', [['rules', 'pl-rules', 'bi-sliders'], ['stringing', 'pl-stringing', 'bi-table'], ['quantities', 'pl-quantities', 'bi-list-ol'], ['sheets', 'pl-sheets', 'bi-file-earmark-pdf'],
    ['gis', 'pl-gis', 'bi-globe-americas'], ['don-out', 'pl-don-out', 'bi-box-arrow-up'], ['don-in', 'pl-don-in', 'bi-box-arrow-in-down']]],
];
const WS_TOOLS = [['landscape', 'Landscape', LANDSCAPE], ['powerlines', 'Power lines', POWERLINES]];   // i18n-ignore: the groups' aria-labels (keys)

export const COMMANDS = [
  C('file.new', 'file', 'bi-file-earmark-plus', T('File', 'new')),
  C('file.open', 'file', 'bi-folder2-open', T('File', 'open'), { defKeys: ['Ctrl+O'] }),
  C('file.save', 'file', 'bi-save', T('File', 'save'), { defKeys: ['Ctrl+S'] }),
  C('file.close', 'file', 'bi-x-square', T('File', 'close')),   // 0.12 FX.666 (m-1711): close the open project
  C('file.save-as', 'file', 'bi-save2', T('File', 'save-as'), { defKeys: ['Ctrl+Shift+S'] }),   // owner 2026-12-12: Save as… (the 0.10 copy is one of its choices; it replaces file.save-older)
  C('export.landxml', 'export', 'bi-filetype-xml', T('Export', 'landxml')),
  C('export.dxf', 'export', 'bi-vector-pen', '[data-dwg] [data-cmd="dxf"]'),   // 0.7.1 71.24: the toolbar's one DWG / DXF button; this command (and its keys) stays
  C('export.dwg', 'export', 'bi-file-earmark-ruled', T('Export', 'dwg')),
  C('export.pdf', 'export', 'bi-printer', T('Export', 'pdf'), { defKeys: ['Ctrl+P'] }),
  C('export.machine', 'export', 'bi-truck-flatbed', T('Export', 'machine')),   // MW.1324: Machine control export (12da, LandXML, DXF)
  C('export.ifc', 'export', 'bi-boxes', T('Export', 'ifc')),   // 0.7.1 71.24: the project as IFC (ifc-civil-ui.js)
  C('export.render', 'export', 'bi-camera', T('Export', 'render')),   // Render a picture of the 3D site (render-civil.js)
  C('surface.breakline', 'surface', 'bi-bezier2', T('Surface', 'breakline'), { defKeys: ['B'] }),
  C('surface.boundary', 'surface', 'bi-bounding-box', T('Surface', 'boundary'), { defKeys: ['O'] }),
  C('surface.cad-open', 'surface', 'bi-file-earmark-ruled', T('Surface', 'cad-open')),
  C('surface.scan-start', 'surface', 'bi-file-earmark-image', T('Surface', 'scan-start'), { label: 'scanin.cmd' }),   // Super 0.1: Start from a scan (scan-start-ui.js)
  C('surface.feature', 'surface', 'bi-bezier', T('Surface', 'feature'), { defKeys: ['L'] }),
  // 0.14 FX.958 (s-2578): the Drawing tab (drawing-ui.js): five drawing tools, four modify commands, three trace commands; in Surface's More menu like the other tool commands
  C('cvdraw.line', 'drawing', 'bi-slash-lg', T('Surface', 'dw-line'), { label: 'dw.cmd.line' }),
  C('cvdraw.polyline', 'drawing', 'bi-bezier2', T('Surface', 'dw-polyline'), { label: 'dw.cmd.polyline' }),
  C('cvdraw.arc', 'drawing', 'bi-circle-half', T('Surface', 'dw-arc'), { label: 'dw.cmd.arc' }),
  C('cvdraw.tarc', 'drawing', 'bi-bezier', T('Surface', 'dw-tarc'), { label: 'dw.cmd.tarc' }),   // 0.15 FX.1075 (s-2678): the tangent arc
  C('cvdraw.arcser', 'drawing', 'bi-circle-half', T('Surface', 'dw-arcser'), { label: 'dw.cmd.arcser' }),   // s-2678 (12-12): arc by start, end and radius
  C('cvdraw.arccse', 'drawing', 'bi-circle-half', T('Surface', 'dw-arccse'), { label: 'dw.cmd.arccse' }),   // s-2678: arc by center, start and end
  C('cvdraw.conic', 'drawing', 'bi-bezier2', T('Surface', 'dw-conic'), { label: 'dw.cmd.conic' }),   // s-2678: the conic arc (a polyline within 1/2000 of the chord of the true curve)
  C('cvdraw.circle', 'drawing', 'bi-circle', T('Surface', 'dw-circle'), { label: 'dw.cmd.circle' }),
  C('cvdraw.circled', 'drawing', 'bi-circle', T('Surface', 'dw-circled'), { label: 'dw.cmd.circled' }),   // s-2678: circle by center and diameter
  C('cvdraw.circle2', 'drawing', 'bi-circle', T('Surface', 'dw-circle2'), { label: 'dw.cmd.circle2' }),   // s-2678: circle by the two ends of a diameter
  C('cvdraw.circle3', 'drawing', 'bi-circle', T('Surface', 'dw-circle3'), { label: 'dw.cmd.circle3' }),   // s-2678: circle through three places
  C('cvdraw.rect', 'drawing', 'bi-square', T('Surface', 'dw-rect'), { label: 'dw.cmd.rect' }),
  C('cvdraw.fillet', 'drawing', 'bi-bounding-box-circles', T('Surface', 'dw-fillet'), { label: 'dw.cmd.fillet' }),   // 0.15 FX.1075 (s-2678): the arc between two elements
  C('cvdraw.move', 'drawing', 'bi-arrows-move', T('Surface', 'dw-move'), { label: 'dw.cmd.move' }),
  C('cvdraw.copy', 'drawing', 'bi-copy', T('Surface', 'dw-copy'), { label: 'dw.cmd.copy' }),
  C('cvdraw.rotate', 'drawing', 'bi-arrow-repeat', T('Surface', 'dw-rotate'), { label: 'dw.cmd.rotate' }),
  C('cvdraw.offset', 'drawing', 'bi-layers-half', T('Surface', 'dw-offset'), { label: 'dw.cmd.offset' }),
  C('cvdraw.to-feature', 'drawing', 'bi-bezier', T('Surface', 'dw-tofeature'), { label: 'dw.cmd.tofeature' }),
  C('cvdraw.to-pad', 'drawing', 'bi-square', T('Surface', 'dw-topad'), { label: 'dw.cmd.topad' }),
  C('cvdraw.sectline', 'drawing', 'bi-border-middle', T('Surface', 'dw-sectline'), { label: 'dw.cmd.sectline' }),   // s-3194: draw a section line
  C('cvdraw.to-parcel', 'drawing', 'bi-pentagon', T('Surface', 'dw-toparcel'), { label: 'dw.cmd.toparcel' }),
  // 0.13 FX.802 (s-2459): the Feature lines commands (feature-tools-ui.js): run, then pick the line (a selected line is used)
  C('surface.fl-trim', 'surface', 'bi-scissors', T('Surface', 'fl-trim'), { label: 'flt.cmd.fl-trim' }),
  C('surface.fl-extend', 'surface', 'bi-arrow-bar-right', T('Surface', 'fl-extend'), { label: 'flt.cmd.fl-extend' }),
  C('surface.fl-break', 'surface', 'bi-slash-lg', T('Surface', 'fl-break'), { label: 'flt.cmd.fl-break' }),
  C('surface.fl-join', 'surface', 'bi-link-45deg', T('Surface', 'fl-join'), { label: 'flt.cmd.fl-join' }),
  C('surface.fl-reverse', 'surface', 'bi-arrow-left-right', T('Surface', 'fl-reverse'), { label: 'flt.cmd.fl-reverse' }),
  C('surface.fl-terrain', 'surface', 'bi-layers', T('Surface', 'fl-terrain'), { label: 'flt.cmd.fl-terrain' }),
  C('surface.fl-group', 'surface', 'bi-collection', T('Surface', 'fl-group'), { label: 'flt.cmd.fl-group' }),
  C('surface.fl-offset', 'surface', 'bi-layers-half', T('Surface', 'fl-offset'), { label: 'flt.cmd.fl-offset' }),
  C('surface.fl-slope', 'surface', 'bi-graph-down-arrow', T('Surface', 'fl-slope'), { label: 'flt.cmd.fl-slope' }),
  C('surface.fl-long', 'surface', 'bi-bezier2', T('Surface', 'fl-long'), { label: 'flt.cmd.fl-long' }),
  C('surface.fl-drape', 'surface', 'bi-arrow-down-square', T('Surface', 'fl-drape'), { label: 'flt.cmd.fl-drape' }),
  C('surface.fl-update', 'surface', 'bi-arrow-repeat', T('Surface', 'fl-update'), { label: 'flt.cmd.fl-update' }),
  C('surface.fl-quickft', 'surface', 'bi-lightning-charge', T('Surface', 'fl-quickft'), { label: 'flt.cmd.fl-quickft' }),   // s-3311
  C('surface.fl-boundary', 'surface', 'bi-bounding-box-circles', T('Surface', 'fl-boundary'), { label: 'flt.cmd.fl-boundary' }),   // s-3311
  C('surface.fl-team', 'surface', 'bi-people', T('Surface', 'fl-team'), { label: 'flt.cmd.fl-team' }),
  C('surface.fl-flatten', 'surface', 'bi-dash-lg', T('Surface', 'fl-flatten'), { label: 'flt.cmd.fl-flatten' }),
  C('surface.fl-elevpoint', 'surface', 'bi-node-plus', T('Surface', 'fl-elevpoint'), { label: 'flt.cmd.fl-elevpoint' }),
  C('surface.design-point', 'surface', 'bi-diamond', T('Surface', 'design-point'), { label: 'dp.tb' }),   // 0.12 CV.7: the Design point tool (design-points-ui.js)
  C('surface.point-groups', 'surface', 'bi-collection', T('Surface', 'point-groups'), { label: 'pg.tb' }),   // 0.12 CV.8: the Point groups dialog (point-groups-ui.js)
  C('surface.parcel-row', 'surface', 'bi-sign-merge-right', T('Surface', 'parcel-row'), { label: 'pc.row.tb' }),   // MW.836: a right of way parcel along an alignment
  C('surface.table-parcels', 'surface', 'bi-table', T('Surface', 'table-parcels'), { label: 'ptb.tb.parcels' }),   // 0.15 MW.835: tables on the plan
  C('surface.table-courses', 'surface', 'bi-signpost-split', T('Surface', 'table-courses'), { label: 'ptb.tb.courses' }),
  C('surface.table-points', 'surface', 'bi-list-ol', T('Surface', 'table-points'), { label: 'ptb.tb.points' }),
  C('surface.coord-grid', 'surface', 'bi-grid-3x3', T('Surface', 'coord-grid'), { label: 'cg.tb' }),   // the coordinate grid over the plan
  C('surface.element-styles', 'surface', 'bi-palette', T('Surface', 'element-styles'), { label: 'es.tb' }),   // s-3037: the Element styles panel (element-styles-ui.js)
  C('surface.sections', 'surface', 'bi-layout-three-columns', T('Surface', 'sections'), { defKeys: ['X'] }),
  C('surface.mass', 'surface', 'bi-buildings', T('Surface', 'mass'), { label: 'ms.tb' }),   // 0.7 LC.1 (session massing): the Mass tool
  C('surface.river', 'surface', 'bi-water', T('Surface', 'river'), { label: 'sx.su957.tb' }),   // 0.8 SU.957: the River tool (river-ui.js)
  C('surface.ground-contours', 'surface', 'bi-layers', T('Surface', 'ground-contours'), { label: 'sx.su911.tb' }),   // 0.8 SU.911: terrain from contour lines (ground-ui.js)
  C('surface.corridor-templates', 'surface', 'bi-sign-merge-right', T('Surface', 'corridor-templates'), { label: 'tpl.tb' }),   // 0.9 SU.1110: corridor templates (templates-ui.js)
  C('surface.terrain-templates', 'surface', 'bi-layers-half', T('Surface', 'terrain-templates'), { label: 'tpl.tb.tt' }),   // 0.9 WB.6: terrain templates
  C('surface.terrains', 'surface', 'bi-list-nested', T('Surface', 'terrains'), { label: 'tn.tb' }),   // 0.12 SU.2115: the Terrains explorer (terrains-ui.js)
  C('surface.feature-groups', 'surface', 'bi-collection', T('Surface', 'feature-groups'), { label: 'fg.tb' }),   // 0.13 FX.777: the Feature groups dialog (feature-groups-ui.js)
  C('surface.corridors', 'surface', 'bi-signpost-split', T('Surface', 'corridors'), { label: 'co.tb' }),   // 0.13 FX.780: the Corridors panel (corridors-ui.js)
  C('surface.offset-alignment', 'surface', 'bi-distribute-horizontal', T('Surface', 'offset-alignment'), { label: 'oa.tb' }),   // 0.13 WB.11: the Offset alignment panel (offset-alignment-ui.js)
  C('surface.intersection-corridors', 'surface', 'bi-sign-intersection-t', T('Surface', 'intersection-corridors'), { label: 'ix.tb' }),   // s-3311: the Intersection corridors panel (intersection-ui.js)
  C('surface.curve-return', 'surface', 'bi-bezier2', T('Surface', 'curve-return'), { label: 'cret.tb' }),   // s-3311: a curve return between two lines
  // s-3311: the Intersections add-on's own buttons (there only while the add-on is on)
  C('surface.ix-new', 'surface', 'bi-sign-intersection', '[data-ixa="new"]', { label: 'ix.cmd.new', optional: true }), C('surface.ix-edit', 'surface', 'bi-pencil', '[data-ixa="edit"]', { label: 'ix.cmd.edit', optional: true }),
  C('surface.ix-rebuild', 'surface', 'bi-arrow-repeat', '[data-ixa="rebuild"]', { label: 'ix.cmd.rebuild', optional: true }), C('surface.ix-explode', 'surface', 'bi-box-arrow-up-right', '[data-ixa="explode"]', { label: 'ix.cmd.explode', optional: true }),
  C('surface.surface-merge', 'surface', 'bi-intersect', T('Surface', 'surface-merge'), { label: 'mg.tb' }),   // 0.12 #2167: merge order and clip boundaries (merge-ui.js)
  C('surface.issues', 'surface', 'bi-chat-square-text', T('Surface', 'issues'), { label: 'iss.tb' }),   // 0.10 CV.1: issues and BCF (issues-ui.js)
  C('surface.utilities', 'surface', 'bi-diagram-3', T('Surface', 'utilities'), { label: 'un.tb' }),   // 0.10 SU.1810: utility networks (utilnet-ui.js)
  C('surface.util-run', 'surface', 'bi-bezier2', T('Surface', 'util-run'), { label: 'un.tool.tb' }),   // 0.11 SU.1810: draw a utility run on the plan (utilnet-ui.js; a registry command since FX.460)
  C('surface.parking', 'surface', 'bi-p-square', T('Surface', 'parking'), { label: 'pk.tb' }),   // 0.10 SU.1815: parking lots (parking-ui.js)
  C('surface.fences', 'surface', 'bi-border-all', T('Surface', 'fences'), { label: 'fc.tb' }),   // 0.10 SU.1814b: fences (fence-ui.js)
  C('surface.erosion', 'surface', 'bi-shield-shaded', T('Surface', 'erosion'), { label: 'ec.tb' }),   // 0.14 MW.139: erosion and sediment control (erosion-ui.js)
  C('surface.water', 'surface', 'bi-droplet', T('Surface', 'water'), { label: 'wm.tb' }),   // 0.8 LC.16: water mains (water-ui.js)
  C('surface.eg-rain', 'surface', 'bi-cloud-rain', T('Surface', 'eg-rain'), { label: 'eg.tb.rain' }),   // 0.8 EG.69 Make it rain (eg-ui.js)
  C('surface.eg-earthwork', 'surface', 'bi-truck', T('Surface', 'eg-earthwork'), { label: 'eg.tb.earthwork' }),   // 0.8 EG.70 earthwork balancer
  C('surface.eg-route', 'surface', 'bi-signpost-split', T('Surface', 'eg-route'), { label: 'eg.tb.route' }),   // 0.8 EG.71 best route
  C('surface.section-lines', 'surface', 'bi-list-ul', T('Surface', 'section-lines'), { label: 'sx.su914.line.tb' }),
  C('surface.sample-lines', 'surface', 'bi-distribute-vertical', T('Surface', 'sample-lines'), { label: 'sl.tb' }),   // 0.13 FX.803: the Sample lines panel (samples-ui.js), run then pick the alignment   // 0.8 SU.914 rest: the saved free-section lines
  C('surface.mass-options', 'surface', 'bi-building-gear', T('Surface', 'mass-options'), { label: 'mo.tb' }),   // 0.8 EG.58: BimCraft's massing options on a parcel
  C('surface.solar', 'surface', 'bi-sun', T('Surface', 'solar'), { label: 'solar.tb' }),   // 0.8 EG.15 ground solar arrays on terrain
  C('surface.eg-pond', 'surface', 'bi-water', T('Surface', 'eg-pond'), { label: 'eg.tb.pond' }),   // 0.8 EG.12 detention ponds
  C('surface.eg-site', 'surface', 'bi-geo-alt', T('Surface', 'eg-site'), { label: 'eg.tb.site' }),   // 0.8 EG.63 address to site
  C('surface.eg-progress', 'surface', 'bi-graph-up', T('Surface', 'eg-progress'), { label: 'eg.tb.progress' }),   // 0.8 EG.39 progress from surveys
  C('surface.asbuilt', 'surface', 'bi-clipboard-check', T('Surface', 'asbuilt'), { label: 'ab.tb' }),   // MW.866: surveyed points against design (asbuilt-ui.js)
  C('surface.geo-soil', 'surface', 'bi-layers-half', T('Surface', 'geo-soil'), { label: 'geo.tb.soil' }),   // 0.8 civil-geo: soils and slopes
  C('surface.geo-road', 'surface', 'bi-sign-intersection', T('Surface', 'geo-road'), { label: 'geo.tb.road' }),   // 0.8 civil-geo: junctions and striping
  C('surface.geo-survey', 'surface', 'bi-rulers', T('Surface', 'geo-survey'), { label: 'geo.tb.survey' }),   // 0.8 civil-geo: survey
  C('surface.geo-mine', 'surface', 'bi-minecart-loaded', T('Surface', 'geo-mine'), { label: 'geo.tb.mine' }),   // 0.8 civil-geo: mine
  C('surface.geo-link', 'surface', 'bi-link-45deg', T('Surface', 'geo-link'), { label: 'geo.tb.link' }),   // 0.8 civil-geo: link
  C('surface.geo-rail', 'surface', 'bi-train-front', T('Surface', 'geo-rail'), { label: 'geo.tb.rail' }),   // 0.8 civil-geo: rail
  C('surface.free-section', 'surface', 'bi-slash-lg', T('Surface', 'free-section'), { label: 'sx.su914.tb.section' }),   // 0.8 SU.914: a section line drawn anywhere (platform-ui.js)
  C('surface.ramp', 'surface', 'bi-graph-up-arrow', T('Surface', 'ramp'), { label: 'sx.su914.tb.ramp' }),   // 0.8 SU.914: a ramp or sloped pad
  C('surface.landscape', 'surface', 'bi-tree', T('Surface', 'landscape'), { label: 'ls.tb.workspace' }),   // 0.7 LD (session landscape)
  C('surface.powerlines', 'surface', 'bi-lightning-charge', T('Surface', 'powerlines'), { label: 'pl.tb.workspace' }),   // 0.7 PL (D8.1): the Power lines workspace
  C('surface.measure', 'surface', 'bi-rulers', T('Surface', 'measure'), { label: 'ui.tb.measure', defKeys: ['M'] }),   // 0.7 PL.10: Measure, in Surface's More menu
  C('surface.grades', 'surface', 'bi-percent', '[data-show="gradeOverlay"]', { defKeys: ['E'] }),
  // 0.13 FX.845 (s-2486): Points on the Surfaces tab (the same tool as Design point on the Geometry tab, which keeps its own button) and a Triangles switch (the Show list's box)
  C('surface.points', 'surface', 'bi-plus-circle-dotted', T('Surface', 'design-point'), { label: 'sp.tb.points' }),
  C('surface.triangles', 'surface', 'bi-triangle', '[data-show="triangles"]', { label: 'sp.tb.triangles' }),
  // 0.13.1 s-2582: Edit boundary and the Edit surface commands (surface-edit-ui.js); s-2578: Station and offset input (station-offset-ui.js)
  C('surface.edit-boundary', 'surface', 'bi-bounding-box-circles', T('Surface', 'edit-boundary'), { label: 'sb.tb' }),
  C('surface.boundary-remove', 'surface', 'bi-dash-square-dotted', T('Surface', 'remove-boundary'), { label: 'sb.cmd.rm' }),   // 0.15 FX.1072 (s-2672)
  C('surface.boundary-extract', 'surface', 'bi-bounding-box', T('Surface', 'extract-boundary'), { label: 'sb.cmd.ex' }),
  C('surface.tin-tri', 'surface', 'bi-triangle', T('Surface', 'sf-tri'), { label: 'se.tb.tri' }),
  C('surface.tin-add', 'surface', 'bi-plus-circle-dotted', T('Surface', 'sf-add'), { label: 'se.tb.add' }),
  C('surface.tin-rm', 'surface', 'bi-dash-circle-dotted', T('Surface', 'sf-rm'), { label: 'se.tb.rm' }),
  C('surface.tin-flip', 'surface', 'bi-arrow-left-right', T('Surface', 'sf-flip'), { label: 'se.tb.flip' }),
  C('surface.tin-line', 'surface', 'bi-scissors', T('Surface', 'sf-line'), { label: 'se.tb.line' }),
  C('surface.tin-move', 'surface', 'bi-arrows-move', T('Surface', 'sf-move'), { label: 'tse.tb.move' }),   // ТЗ-001: Move point / Elevation point
  C('surface.tin-elev', 'surface', 'bi-arrows-vertical', T('Surface', 'sf-elev'), { label: 'tse.tb.elev' }),
  C('surface.tin-unedit', 'surface', 'bi-eraser', T('Surface', 'sf-unedit'), { label: 'se.tb.unedit' }),
  C('surface.tin-reset', 'surface', 'bi-arrow-repeat', T('Surface', 'sf-reset'), { label: 'se.tb.reset' }),
  C('surface.surface-volume', 'surface', 'bi-layers-half', T('Surface', 'surface-volume'), { label: 'sv.tb' }),   // MW.284: Volumes, Between two surfaces (surface-volume-ui.js)
  C('surface.offset-surface', 'surface', 'bi-layers', T('Surface', 'offset-surface'), { label: 'xs.offset.tb' }),   // MW.1222: a copy of a surface raised or lowered (surface-offset-ui.js)
  C('surface.station-offset', 'surface', 'bi-signpost-2', T('Surface', 'station-offset'), { label: 'ci.tb' }),
  C('surface.create-points', 'surface', 'bi-plus-circle-dotted', T('Surface', 'create-points'), { label: 'cp.tb' }),   // MW.485: Create points (point-create-ui.js)
  // 0.12 SU.2032 (#2032): the measure and label tools (measure-tools-ui.js; the View group's More menu, also Home on the ribbons)
  C('measure.two-point', 'measure', 'bi-rulers', T('View', 'measure-3d'), { label: 'mt.cmd.measure-3d' }),
  C('measure.station', 'measure', 'bi-signpost', T('View', 'measure-sta'), { label: 'mt.cmd.measure-sta' }),
  C('measure.label-soe', 'measure', 'bi-tag', T('View', 'label-soe'), { label: 'mt.cmd.label-soe' }),
  C('measure.label-point', 'measure', 'bi-geo', T('View', 'label-point'), { label: 'mt.cmd.label-point' }),
  C('measure.label-slope', 'measure', 'bi-arrow-down-right', T('View', 'label-slope'), { label: 'mt.cmd.label-slope' }),
  C('measure.label-bearing', 'measure', 'bi-compass', T('View', 'label-bearing'), { label: 'mt.cmd.label-bearing' }),   // 0.15 s-2732: bearing / azimuth labels tied to lines (measure-tools-ui.js)
  C('measure.labels', 'measure', 'bi-tags', T('View', 'labels'), { label: 'mt.cmd.labels' }),
  // 0.15 s-2732 (Andrew Bay, a land surveyor): the inverse between two points and the best fit of points to a line or a curve (survey-tools-ui.js)
  C('survey.inverse', 'measure', 'bi-arrow-left-right', T('View', 'inverse'), { label: 'sy.cmd.inverse' }),
  C('survey.best-fit', 'measure', 'bi-bullseye', T('View', 'best-fit'), { label: 'sy.cmd.best-fit' }),
  C('survey.transform-points', 'measure', 'bi-shuffle', T('View', 'transform-points'), { label: 'xf.tb' }),   // s-3133 (transform-fit-ui.js)
  C('design.alignment', 'design', 'bi-signpost-split', T('Design', 'alignment'), { defKeys: ['A'] }),
  C('design.alignment-from-line', 'design', 'bi-bezier2', T('Surface', 'alignment-from-line'), { label: 'alfl.tb' }),   // MW.172 (in Surface's More menu, as Offset alignment)
  C('design.pad', 'design', 'bi-square', T('Design', 'pad'), { defKeys: ['G'] }),
  C('design.pipe', 'design', 'bi-diagram-3', T('Design', 'pipe'), { defKeys: ['P'] }),
  C('design.profile', 'design', 'bi-graph-up', T('Design', 'profile'), { defKeys: ['R'] }),
  C('design.pvi-add', 'design', 'bi-plus-circle', '[data-pvi-add]', { defKeys: ['I'] }),
  C('edit.undo', 'edit', 'bi-arrow-counterclockwise', T('Edit', 'undo'), { defKeys: ['Ctrl+Z'] }),
  C('edit.redo', 'edit', 'bi-arrow-clockwise', T('Edit', 'redo'), { defKeys: ['Ctrl+Y'] }),
  C('edit.copy', 'edit', 'bi-copy', T('Edit', 'copy'), { defKeys: ['Ctrl+C'] }),
  C('edit.paste', 'edit', 'bi-clipboard-plus', T('Edit', 'paste'), { defKeys: ['Ctrl+V'] }),
  C('edit.cut', 'edit', 'bi-scissors', E('cut'), { defKeys: ['Ctrl+X'] }),
  C('edit.paste-in-place', 'edit', 'bi-clipboard-check', E('paste-in-place'), { defKeys: ['Ctrl+Shift+V'] }),
  C('edit.duplicate', 'edit', 'bi-files', E('duplicate'), { defKeys: ['Ctrl+D'] }),
  C('edit.delete', 'edit', 'bi-trash', E('delete'), { defKeys: ['Delete'], fixed: true }),
  C('edit.select-all', 'edit', 'bi-check2-all', E('select-all'), { defKeys: ['Ctrl+A'] }),
  C('edit.select-none', 'edit', 'bi-x-square', E('select-none'), { defKeys: ['Escape'], fixed: true }),
  C('edit.my-objects', 'edit', 'bi-box-seam', E('my-objects')),   // 0.13 PO.3: My objects
  C('gis.crs', 'gis', 'bi-globe-americas', T('GIS', 'crs')),
  C('gis.import', 'gis', 'bi-box-arrow-in-down', T('GIS', 'gis-import')),
  C('gis.export', 'gis', 'bi-box-arrow-up', T('GIS', 'gis-export')),
  C('gis.basemap', 'gis', 'bi-map', T('GIS', 'basemap')),
  C('gis.analysis', 'gis', 'bi-funnel', T('Surface', 'gis-analysis'), { label: 'gisa.tb' }),   // FX.750: the item sits in Surface's More menu (ui.inc), not in the GIS group: the selector found nothing, so layouts had no tool for it;   // 0.9 SU.1080: GIS analysis (gis-analysis-ui.js)
  C('gis.table', 'gis', 'bi-table', T('Surface', 'gis-table'), { label: 'gist.tb' }),   // FX.750: same, Surface's More menu;   // 0.9 SU.1080 round 2: attribute table (gis-table-ui.js)
  C('view.select', 'view', 'bi-cursor', T('View', 'select'), { defKeys: ['V'] }),
  C('view.fit', 'view', 'bi-arrows-fullscreen', T('View', 'fit'), { defKeys: ['F'] }),
  C('view.view3d', 'view', 'bi-badge-3d', T('View', 'view3d'), { defKeys: ['D'] }),
  C('view.problems', 'view', 'bi-exclamation-triangle', '[data-problems-open]', { defKeys: ['Ctrl+Shift+M'], keyOnly: true, optional: true }),   // 0.7.1: the shell's Problems panel (rebindable; docs/0.8-PROBLEMS-SPEC.md)
  // 0.7.1: the Landscape and Power lines workspaces' tools (WS_TOOLS); no keys of their own
  ...WS_TOOLS.flatMap(([ws, grp, panels]) => panels.flatMap(([, items]) => items.map(([id, cmd, icon]) => C(ws + '.' + id, ws, icon, T(grp, cmd))))),
  C('app.settings', 'app', 'bi-gear', '[data-settings-open]', { defKeys: ['Ctrl+,'], keyOnly: true }),
  C('app.palette', 'app', 'bi-search', '[data-palette-open]', { defKeys: ['Ctrl+K'], keyOnly: true }),
  C('app.help', 'app', 'bi-question-circle', '[data-help-open]', { defKeys: ['F1'], keyOnly: true }),
  C('app.about', 'app', 'bi-info-circle', '[data-about-open]', { keyOnly: true }),   // 0.12 ABT.1: opens the shell's About dialog
];
export const GROUPS = ['file', 'export', 'surface', 'drawing', 'design', 'edit', 'gis', 'view', 'measure', 'app', 'landscape', 'powerlines'];   // measure: 0.12 SU.2032

// CivilCraft's own keys = the registry's (what the app does with no profile at all)
const DEFAULT_KEYS = Object.fromEntries(COMMANDS.filter((c) => c.defKeys.length && !c.fixed).map((c) => [c.id, c.defKeys.slice()]));
const CTRL_KEYS = Object.fromEntries(Object.entries(DEFAULT_KEYS).filter(([, k]) => k.every((x) => /^(Ctrl|F\d)/.test(x))));

const m = (label, items) => ({ label: 'input.m.' + label, items });
// a panel is [label, items, extra?]: extra = the 0.7 RIBBON-COMPACT fields (mixed, more) of app-input.js
const tab = (label, panels) => ({ label: 'input.m.' + label, panels: panels.map(([l, items, extra]) => ({ label: 'input.m.' + l, items, ...extra })) });
const FILE_MENU = ['file.new', 'file.open', 'file.save', 'file.save-as', 'file.close', '-', 'export.pdf', '-', 'app.settings', 'app.palette', 'app.help', 'app.about'];
// 0.7.1: a tab per workspace (Landscape, Power lines), a group per toolbar menu: the first tool large, the rest small
const WS_TABS = WS_TOOLS.map(([ws, , panels]) => ({ label: 'input.m.' + ws, panels: panels.map(([l, items]) => ({ label: 'input.m.' + l, items: items.map(([id]) => ws + '.' + id), mixed: true })) }));

// FX.801 (s-2347): the Geometry tab. Civil, landscape, utilities and drainage all start from geometry, so points (survey control, property corners,
// right-of-way markers, as-built, high-water marks, temporary design points: not always part of a surface), alignments, profiles, sections and the
// import and export of that geometry sit together. The tools moved here from Home, Surfaces, Geolocation and Output; each is on exactly one tab.
// Reports: no report is a command in CivilCraft today (they are panels: the surface report, quantities, Plot), so there is no Reports group yet.
const GEOMETRY_RIBBON = tab('geometry', [
  ['points', [{ id: 'surface.design-point', size: 'lg' }, { id: 'surface.point-groups', size: 'sm' }, { id: 'surface.station-offset', size: 'sm' }, { id: 'surface.create-points', size: 'sm' }, { id: 'survey.inverse', size: 'sm' }, { id: 'survey.best-fit', size: 'sm' }, { id: 'survey.transform-points', size: 'sm' }, { id: 'surface.table-points', size: 'sm' }, { id: 'surface.table-parcels', size: 'sm' }, { id: 'surface.table-courses', size: 'sm' }, { id: 'surface.coord-grid', size: 'sm' }], { more: ['surface.geo-survey'] }],   // 0.13.1 s-2578: Station and offset input   // FX.805: Survey (civil-geo) came from Home > Create
  ['alignments', [{ id: 'design.alignment', size: 'lg' }, { id: 'design.alignment-from-line', size: 'sm' }, { id: 'surface.parcel-row', size: 'sm' }]],
  ['profiles', [{ id: 'design.profile', size: 'lg' }, { id: 'design.pvi-add', size: 'sm' }]],
  ['sections', [{ id: 'surface.sections', size: 'lg' }, { id: 'surface.free-section', size: 'sm' }, { id: 'surface.section-lines', size: 'sm' }, { id: 'surface.sample-lines', size: 'sm' }]],
  ['exchange', [{ id: 'export.landxml', size: 'lg' }, { id: 'gis.import', size: 'sm' }, { id: 'gis.export', size: 'sm' }]],
]);
const GEOMETRY_DRAFTING = tab('geometry', [
  ['points', ['surface.design-point', 'surface.point-groups', 'surface.station-offset', 'surface.create-points', 'survey.inverse', 'survey.best-fit', 'survey.transform-points', 'surface.table-points', 'surface.table-parcels', 'surface.table-courses', 'surface.coord-grid', 'surface.geo-survey']],
  ['alignments', ['design.alignment', 'design.alignment-from-line', 'surface.parcel-row']],
  ['profiles', ['design.profile', 'design.pvi-add']],
  ['sections', ['surface.sections', 'surface.free-section', 'surface.section-lines', 'surface.sample-lines']],
  ['exchange', ['export.landxml', 'gis.import', 'gis.export']],
]);

// 0.14 FX.958 (s-2578): the Drawing tab. Its commands are on this tab alone. Draw: the five tools; Modify: move, copy, rotate, offset; Trace as: feature line, pad, parcel.
const DRAWING_GROUPS = [
  ['drawshapes', ['cvdraw.line', 'cvdraw.polyline', 'cvdraw.arc', 'cvdraw.arcser', 'cvdraw.arccse', 'cvdraw.tarc', 'cvdraw.conic', 'cvdraw.circle', 'cvdraw.circled', 'cvdraw.circle2', 'cvdraw.circle3', 'cvdraw.rect', 'cvdraw.sectline']],
  ['modifyshapes', ['cvdraw.move', 'cvdraw.copy', 'cvdraw.rotate', 'cvdraw.offset', 'cvdraw.fillet']],
  ['traceshapes', ['cvdraw.to-feature', 'cvdraw.to-pad', 'cvdraw.to-parcel']],
];
// s-2678 (Zane, 2026-12-12: "a multi option tool, a v next to it"): in the ribbon the three ways to draw an arc are ONE tool, Arc, with its caret: Arc (3 points), Tangent arc,
// Arc between elements (the last one used is the face). Arc between elements stays in Modify too. The Drafting menus keep the plain lists.
const ARC_SPLIT = ['cvdraw.arc', 'cvdraw.arcser', 'cvdraw.arccse', 'cvdraw.tarc', 'cvdraw.fillet', 'cvdraw.conic'];   // s-2678: every method of drawing an arc, in the owner's order
const CIRCLE_SPLIT = ['cvdraw.circle', 'cvdraw.circled', 'cvdraw.circle2', 'cvdraw.circle3'];   // s-2678: Circle's caret: center / radius, center / diameter, 2 points, 3 points
const SPLITS = [ARC_SPLIT, CIRCLE_SPLIT];
const DRAWING_RIBBON = tab('drawing', DRAWING_GROUPS.map(([g, ids]) => [g, ids.filter((id) => g !== 'drawshapes' || !SPLITS.some((sp) => sp.includes(id) && sp[0] !== id))
  .map((id, i) => (g === 'drawshapes' && SPLITS.some((sp) => sp[0] === id) ? { split: SPLITS.find((sp) => sp[0] === id), size: 'sm' } : { id, size: i === 0 ? 'lg' : 'sm' }))]));
const DRAWING_DRAFTING = tab('drawing', DRAWING_GROUPS);

// FX.805 (s-2467): the tabs by discipline. One table feeds both styles (the ribbon: first tool large, the next small; Drafting: plain lists), so the
// two cannot drift: each command is on exactly one tab. [group, [ids], more-ids]. Surfaces: the ground and the terrain tools; Site: pads, parking,
// fences and the feature tools; Corridors: roads and rail; Drainage and utilities: pipes, water, ponds, rivers, utility runs. Sample lines and Sections
// stay on Geometry (shared by every discipline). Feature templates have no command (they are a section of a feature line's Properties).
const DISCIPLINES = {
  surfaces: [
    ['editsurface', ['surface.breakline', 'surface.boundary', 'surface.points']],
    ['boundaryedit', ['surface.boundary-extract', 'surface.boundary-remove']],   // 0.15 FX.1072
    ['tinedit', ['surface.edit-boundary', 'surface.tin-tri', 'surface.tin-add', 'surface.tin-rm'], ['surface.tin-flip', 'surface.tin-line', 'surface.tin-move', 'surface.tin-elev', 'surface.tin-unedit', 'surface.tin-reset']],   // 0.13.1 s-2582; ТЗ-001: Move point, Modify point
    ['terrains', ['surface.terrains', 'surface.terrain-templates', 'surface.surface-merge', 'surface.ground-contours']],
    ['analyze', ['surface.grades', 'surface.measure', 'surface.eg-earthwork', 'surface.eg-progress'], ['surface.surface-volume', 'surface.offset-surface', 'surface.geo-soil', 'surface.asbuilt']],
    ['surfaceview', ['surface.triangles']],   // FX.845: the plan's triangle edges; Element styles is on Home (s-3194)
  ],
  site: [
    ['sitedesign', ['design.pad', 'surface.parking', 'surface.fences', 'surface.ramp'], ['surface.erosion', 'surface.mass', 'surface.mass-options', 'surface.solar', 'surface.eg-site']],
    ['features', ['surface.feature', 'surface.feature-groups']],
    ['featurelines', ['surface.fl-terrain', 'surface.fl-group', 'surface.fl-offset', 'surface.fl-slope'], ['surface.fl-long', 'surface.fl-trim', 'surface.fl-extend', 'surface.fl-break', 'surface.fl-join', 'surface.fl-reverse', 'surface.fl-team', 'surface.fl-flatten', 'surface.fl-elevpoint', 'surface.fl-drape', 'surface.fl-update', 'surface.fl-quickft', 'surface.fl-boundary']],
  ],
  corridors: [
    ['corridors', ['surface.corridors', 'surface.corridor-templates', 'surface.offset-alignment', 'surface.intersection-corridors', 'surface.curve-return'], ['surface.ix-new', 'surface.ix-edit', 'surface.ix-rebuild', 'surface.ix-explode']],
    ['roadrail', ['surface.geo-road', 'surface.geo-rail', 'surface.eg-route']],
  ],
  drainage: [
    ['drainagegrp', ['design.pipe', 'surface.eg-rain', 'surface.eg-pond', 'surface.river']],
    ['utilitiesgrp', ['surface.utilities', 'surface.util-run', 'surface.water']],
  ],
};
const discTab = (name, drafting) => tab(name, DISCIPLINES[name].map(([g, ids, more = []]) => [g,
  drafting ? ids : ids.map((id, i) => ({ id, size: i === 0 ? 'lg' : 'sm' })), more.length ? { more } : undefined]));
const DISC_NAMES = ['surfaces', 'site', 'corridors', 'drainage'];

export const STYLES = {
  civilcraft: {
    format: 'cadcraft-input', version: 1, id: 'civilcraft', name: 'input.style.civilcraft', builtin: true, layout: 'toolbar',
    keys: DEFAULT_KEYS,
    mouse: { wheel: 1, zoomSpeed: 1, pan2d: ['middle', 'right'], orbit3d: null },   // null: the 3D site view keeps its own buttons
  },
  drafting: {
    format: 'cadcraft-input', version: 1, id: 'drafting', name: 'input.style.drafting', builtin: true, layout: 'ribbon', commandLine: true,
    menus: [m('file', FILE_MENU)],
    quick: ['file.new', 'file.open', 'file.save', 'export.pdf', 'edit.undo', 'edit.redo'],
    tabs: [
      tab('home', [
        ['draw', ['surface.geo-mine', 'surface.geo-link', 'surface.landscape', 'surface.powerlines']],   // FX.805: the discipline tools moved to Surfaces, Site, Corridors and Drainage and utilities; what fits no tab stays here
        ['modify', ['view.select', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.delete']],
        ['view', ['view.fit', 'view.view3d', 'surface.issues']],
        ['clipboard', ['edit.cut', 'edit.paste-in-place', 'edit.my-objects', 'edit.select-all', 'edit.select-none']],
        ['measure', ['surface.measure', 'measure.two-point', 'measure.station', 'measure.label-soe', 'measure.label-point', 'measure.label-slope', 'measure.label-bearing', 'measure.labels']],   // 0.12 SU.2032; 0.15 s-2732
        ['styles', ['surface.element-styles']],   // s-3194: the Element styles manager, on Home
      ]),
      // FX.801 (s-2347): Geometry, the tab every discipline shares: points, alignments, profiles, sections, import and export. The tools moved here from Home, Insert and Output (none is copied)
      DRAWING_DRAFTING,   // 0.14 FX.958
      GEOMETRY_DRAFTING,
      ...DISC_NAMES.map((n) => discTab(n, true)),   // FX.805
      tab('insert', [['import', ['surface.cad-open', 'surface.scan-start']], ['geolocation', ['gis.crs', 'gis.basemap']], ['analysis', ['gis.analysis', 'gis.table']]]),
      tab('output', [['plot', ['export.pdf']], ['export', ['export.dxf', 'export.dwg', 'export.ifc', 'export.machine', 'export.render']]]),
      ...WS_TABS,   // 0.7.1
    ],
    labels: { 'export.pdf': 'input.lbl.drafting.plot', 'surface.cad-open': 'input.lbl.drafting.xattach' },
    keys: { ...CTRL_KEYS },
    typed: {
      'design.alignment': ['ALIGNMENT', 'AL'], 'design.alignment-from-line': ['ALIGNMENTFROMLINE', 'ALFROMLINE'], 'design.pad': ['PAD', 'GRADING'], 'design.pipe': ['PIPE', 'PIPENETWORK'], 'surface.feature': ['FEATURELINE', 'FL'],
      // 0.13 FX.802 (s-2459): the Feature lines commands
      'surface.fl-trim': ['FLTRIM', 'TRIMLINE'], 'surface.fl-extend': ['FLEXTEND', 'EXTENDLINE'], 'surface.fl-break': ['FLBREAK', 'BREAKFL'], 'surface.fl-join': ['FLJOIN', 'JOINLINES'], 'surface.fl-reverse': ['FLREVERSE', 'REVERSELINE'],
      'surface.fl-terrain': ['FLTERRAIN', 'ADDTOTERRAIN'], 'surface.fl-group': ['FLGROUP', 'ADDTOGROUP'], 'surface.fl-offset': ['FLOFFSET', 'STEPOFFSET'], 'surface.fl-slope': ['FLSLOPE', 'SLOPETOSURFACE'], 'surface.fl-long': ['FLLONG', 'LONGITUDINAL'], 'surface.fl-quickft': ['QUICKTEMPLATE', 'QUICKFEATURETEMPLATE'], 'surface.fl-boundary': ['OUTSIDEBOUNDARY', 'BOUNDARYFROMELEMENTS'], 'surface.fl-drape': ['QUICKDRAPE', 'DRAPE'], 'surface.fl-update': ['UPDATEVERTICAL', 'FLUPDATE'], 'surface.fl-team': ['FLTEAM', 'TEAMLINES'], 'surface.fl-flatten': ['FLFLATTEN', 'FLATTENLINE'], 'surface.fl-elevpoint': ['FLELEVPOINT', 'ELEVATIONPOINT'],
      'cvdraw.line': ['LINE'], 'cvdraw.polyline': ['PLINE', 'PL', 'POLYLINE'], 'cvdraw.arc': ['ARC', 'ARC3P'], 'cvdraw.arcser': ['ARCSER', 'ARCRADIUS'], 'cvdraw.arccse': ['ARCCSE', 'ARCCENTER'], 'cvdraw.conic': ['CONICARC', 'CONIC'], 'cvdraw.tarc': ['TANGENTARC', 'TARC', 'ARCT'], 'cvdraw.fillet': ['ARCBETWEEN', 'FILLET'], 'cvdraw.circle': ['CIRCLE'], 'cvdraw.circled': ['CIRCLED', 'CIRCLEDIA'], 'cvdraw.circle2': ['CIRCLE2P', 'CIRCLE2'], 'cvdraw.circle3': ['CIRCLE3P', 'CIRCLE3'], 'cvdraw.rect': ['RECTANGLE', 'RECTANG', 'REC'], 'cvdraw.sectline': ['SECTIONLINE'],
      'cvdraw.move': ['MOVE'], 'cvdraw.copy': ['COPY', 'CO', 'CP'], 'cvdraw.rotate': ['ROTATE', 'RO'], 'cvdraw.offset': ['OFFSET'],
      'cvdraw.to-feature': ['TRACEFEATURE', 'LINETOFL'], 'cvdraw.to-pad': ['TRACEPAD', 'LINETOPAD'], 'cvdraw.to-parcel': ['TRACEPARCEL', 'LINETOPARCEL'],   // 0.14 FX.958
      'surface.breakline': ['BREAKLINE', 'BL'], 'surface.boundary': ['BOUNDARY', 'BO'], 'view.select': ['SELECT'], 'view.fit': ['ZOOM', 'Z', 'ZE', 'FIT'],
      'view.view3d': ['3D', '3DORBIT', 'ORBIT'], 'design.profile': ['PROFILE', 'PROFILEVIEW', 'PV'], 'design.pvi-add': ['PVI'], 'surface.sections': ['SECTIONS', 'SECTIONVIEW'],
      'surface.grades': ['GRADES', 'SLOPES'], 'surface.points': ['SURFACEPOINTS', 'ADDPOINTS'], 'surface.triangles': ['TRIANGLES', 'SHOWTIN'], 'surface.mass': ['MASS'], 'surface.river': ['RIVER'], 'surface.ground-contours': ['CONTOURSURF', 'TERRAINCONTOURS'], 'surface.corridor-templates': ['TEMPLATES', 'CORRIDORTEMPLATES'], 'surface.terrain-templates': ['TERRAINTEMPLATES'], 'surface.feature-groups': ['FEATUREGROUPS', 'FGROUPS', 'FEATUREGROUP'], 'surface.corridors': ['CORRIDORS', 'CORRIDOR'], 'surface.offset-alignment': ['OFFSETALIGNMENT', 'OFFSETAL', 'OFFSETALIGN'], 'surface.intersection-corridors': ['INTERSECTIONCORRIDOR', 'INTERSECTIONCORRIDORS'], 'surface.curve-return': ['CURBRETURN', 'CURVERETURN'], 'surface.ix-new': ['INTERSECTION', 'JUNCTION'], 'surface.ix-edit': ['INTERSECTIONEDIT'], 'surface.ix-rebuild': ['INTERSECTIONREBUILD'], 'surface.ix-explode': ['INTERSECTIONEXPLODE'], 'surface.sample-lines': ['SAMPLELINES', 'SAMPLELINE'], 'surface.terrains': ['TERRAINS', 'TERRAIN', 'SURFACES'],'surface.surface-merge': ['MERGE', 'CLIPBOUNDARY', 'SURFACEMERGE'], 'surface.free-section': ['FREESECTION'], 'surface.ramp': ['RAMP'], 'surface.landscape': ['LANDSCAPE'], 'surface.powerlines': ['POWERLINES'], 'edit.undo': ['U', 'UNDO'], 'edit.redo': ['REDO'], 'edit.copy': ['COPYCLIP'], 'edit.cut': ['CUTCLIP'], 'edit.paste': ['PASTECLIP'],
      'edit.paste-in-place': ['PASTEORIG'], 'edit.duplicate': ['DUPLICATE', 'DUP'], 'edit.delete': ['ERASE', 'E', 'DELETE'], 'edit.select-all': ['SELECTALL', 'AI_SELALL'],
      'edit.select-none': ['DESELECT'], 'file.new': ['NEW'], 'file.open': ['OPEN'], 'file.save': ['SAVE', 'QSAVE'], 'export.pdf': ['PLOT', 'PRINT', 'PDF'],
      'surface.edit-boundary': ['EDITBOUNDARY', 'BOUNDARYEDIT'], 'surface.boundary-remove': ['REMOVEBOUNDARY', 'BOUNDARYREMOVE'], 'surface.boundary-extract': ['EXTRACTBOUNDARY', 'BOUNDARYEXTRACT'], 'surface.tin-tri': ['DELETETRIANGLE', 'DELTRI'], 'surface.tin-add': ['ADDSURFACEPOINT', 'TINADDPOINT'], 'surface.tin-rm': ['REMOVESURFACEPOINT', 'TINREMOVEPOINT'], 'surface.tin-flip': ['FLIPEDGE', 'FLIPFACE'],
      'surface.tin-line': ['DELETEBYLINE', 'DELTRILINE'], 'surface.tin-move': ['MOVESURFACEPOINT', 'TINMOVEPOINT'], 'surface.tin-elev': ['MODIFYSURFACEPOINT', 'SURFACEPOINTELEV', 'TINELEV'], 'surface.tin-unedit': ['REMOVEEDITS', 'UNEDIT'], 'surface.tin-reset': ['RETRIANGULATE', 'RESETEDITS'], 'surface.station-offset': ['CIVILINPUT', 'STAOFFSETINPUT', 'SOINPUT'], 'surface.create-points': ['CREATEPOINTS', 'COGOPOINTS'], 'surface.parcel-row': ['RIGHTOFWAY', 'ROWPARCEL'], 'surface.table-parcels': ['PARCELTABLE'], 'surface.table-courses': ['COURSETABLE'], 'surface.table-points': ['POINTTABLE'], 'surface.coord-grid': ['COORDGRID', 'COORDINATEGRID'], 'surface.surface-volume': ['VOLUMEBETWEEN', 'SURFACEVOLUME', 'CUTFILL'], 'surface.offset-surface': ['OFFSETSURFACE'],   // 0.13.1 s-2582 / s-2578
      'export.landxml': ['LANDXML', 'LANDXMLOUT'], 'export.dxf': ['DXFOUT', 'DXF'], 'export.dwg': ['DWGOUT', 'DWG'], 'file.save-as': ['SAVEAS'], 'export.ifc': ['IFCOUT', 'IFC', 'IFCEXPORT'], 'export.render': ['RENDER', 'RR'], 'export.machine': ['12DA', 'MACHINEEXPORT'], 'surface.cad-open': ['XATTACH', 'LINEWORK'],
      'gis.import': ['MAPIMPORT', 'IMPORT', 'KML', 'IMPORTKML'], 'gis.export': ['MAPEXPORT', 'EXPORT'], 'gis.crs': ['MAPCSASSIGN', 'CRS', 'COORDINATES'], 'gis.basemap': ['MAP', 'BASEMAP', 'GEOMAP'], 'gis.analysis': ['GISANALYSIS', 'ANALYZE', 'BUFFER'], 'gis.table': ['ATTRIBUTES', 'ATTTABLE', 'TABLE'],
      'app.settings': ['OPTIONS', 'SETTINGS'], 'app.help': ['HELP'],
      'surface.measure': ['MEASURE', 'DIST'], 'measure.two-point': ['MEASURE3D', 'DIST3D'], 'measure.station': ['STAOFFSET', 'STATIONOFFSET'], 'measure.label-soe': ['LABELSTATION'], 'measure.label-point': ['LABELPOINT'], 'measure.label-slope': ['LABELSLOPE'], 'measure.labels': ['LABELS'], 'measure.label-bearing': ['BEARINGLABEL', 'LABELBEARING', 'LINELABEL', 'CURVELABEL', 'LABELCURVE'], 'survey.inverse': ['INVERSE', 'INV'], 'survey.best-fit': ['BESTFIT', 'FITLINE', 'FITCURVE'], 'survey.transform-points': ['TRANSFORM', 'HELMERT'],   // 0.12 SU.2032
    },
    mouse: { wheel: 1, zoomSpeed: 1, pan2d: ['middle'], orbit3d: { left: 'none', middle: 'pan', right: 'none' } },
  },
  ribbon: {
    format: 'cadcraft-input', version: 1, id: 'ribbon', name: 'input.style.ribbon', builtin: true, layout: 'ribbon',
    menus: [m('file', FILE_MENU)],
    quick: ['file.open', 'file.save', 'edit.undo', 'edit.redo'],
    tabs: [
      // 0.8 RIBBON-COMPACT (shell-08): the group's most-used tool large, the next three small, the rest behind the group name's arrow
      tab('home', [
        ['ground', [{ split: ['surface.cad-open', 'surface.scan-start', 'file.open'], size: 'lg' }]],
        ['create', [{ id: 'surface.geo-mine', size: 'lg' }, { id: 'surface.geo-link', size: 'sm' }], { more: ['surface.landscape', 'surface.powerlines'] }],   // FX.805: Pad, Pipe, Feature line and the long list moved to their discipline's tab; what fits no tab stays here
        ['measure', [{ id: 'surface.measure', size: 'lg' }, { id: 'measure.two-point', size: 'sm' }, { id: 'measure.station', size: 'sm' }, { id: 'measure.labels', size: 'sm' }], { more: ['measure.label-soe', 'measure.label-point', 'measure.label-slope', 'measure.label-bearing'] }],   // 0.12 SU.2032 (#2032): on Home, not only Surfaces › Analyze
        ['styles', [{ id: 'surface.element-styles', size: 'lg' }]],   // s-3194: the Element styles manager, on Home
      ]),
      DRAWING_RIBBON,   // 0.14 FX.958: the Drawing tab, after Home
      GEOMETRY_RIBBON,
      ...DISC_NAMES.map((n) => discTab(n, false)),   // FX.805: Surfaces, Site, Corridors, Drainage and utilities (the Feature lines group is on Site)
      tab('modify', [['clipboard', [{ id: 'edit.paste', size: 'lg' }, { id: 'edit.cut', size: 'sm' }, { id: 'edit.copy', size: 'sm' }, { id: 'edit.delete', size: 'sm' }], { more: ['edit.paste-in-place', 'edit.duplicate'] }], ['selection', ['view.select', 'edit.select-all', 'edit.select-none', 'edit.my-objects']]]),
      tab('geolocation', [['coordinates', ['gis.crs']], ['map', ['gis.basemap']], ['analysis', ['gis.analysis', 'gis.table']]]),
      tab('view', [['navigate', ['view.fit', 'view.view3d']], ['review', ['surface.issues']]]),
      tab('output', [['export', ['export.dxf', 'export.dwg', 'export.ifc', 'export.machine', 'export.render']], ['plot', ['export.pdf']]]),
      ...WS_TABS,   // 0.7.1 (the workspace layouts show these as context tabs instead: workspace-civilcraft.js)
    ],
    labels: { 'surface.cad-open': 'input.lbl.ribbon.cad', 'view.view3d': 'input.lbl.ribbon.3d' },
    keys: { ...DEFAULT_KEYS },
    // civil design programs: the middle button pans the plan; in 3D the middle button pans and Shift with it orbits
    mouse: { wheel: 1, zoomSpeed: 1, pan2d: ['middle'], orbit3d: { left: 'none', middle: 'pan', right: 'none' } },
  },
};
export const STYLE_ORDER = ['civilcraft', 'drafting', 'ribbon'];

/** IP.4: each style's family ("use this style in every app"). CivilCraft has no menu-bar style. */
export const FAMILY = { civilcraft: 'own', drafting: 'classic', ribbon: 'ribbon' };
export const STORE = 'civilcraft.input';

/** The page side the shell asks for (app-input-ui.js). civilcraft.js sets window.ccInputHooks = { status, busy }. */
export function hooks({ t } = {}) {
  const T = (k, fb) => (t ? t(k) : fb);
  return {
    toolbar: () => document.querySelector('body > main > .cv-tools'),
    mouse: (mm) => setMouse(mm),
    prepare(cmd) { if (cmd.id === 'app.about' && !document.querySelector('[data-about-open]')) { window.dispatchEvent(new CustomEvent('cc-about-open')); return ''; } return ''; },   // 0.12 ABT.1
    // 0.7.1: a Landscape or Power lines tool whose group is hidden only because its workspace is off still runs (it turns the
    // workspace on, as its toolbar button would)
    why(cmd, b, generic) {
      if (cmd.id === 'app.about' && !b && document.querySelector('[data-about]')) return '';   // 0.12 ABT.1: the shell's About button exists only inside the Help panel; the event opens the same dialog
      // FX.1202: a Profile view that cannot open says what to do first (the button's own tip only repeats the name)
      if (cmd.id === 'design.profile' && b && (b.disabled || b.getAttribute('aria-disabled') === 'true')) return T('input.why.noalign', 'There is no alignment yet.');
      // FX.1203: Export DXF runs from the DWG / DXF dialog's own command button, which is never shown: that is no reason to grey it
      if (cmd.id === 'export.dxf' && b) return b.disabled ? T('input.why.nowork', 'There is nothing to export yet.') : '';
      const h = b?.closest('[hidden]');
      if (h && h.matches('[data-ls-group], [data-pl-group]') && !b.disabled && b.getAttribute('aria-disabled') !== 'true') return '';
      return generic(cmd, b);
    },
  };
}

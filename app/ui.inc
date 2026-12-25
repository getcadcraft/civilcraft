<?php
// SPDX-License-Identifier: Apache-2.0
/**
 * CivilCraft site design UI (rendered inside app-shell.inc; $app, $__area, $__build and $__manifest are set).
 * Toolbar: File · Export · Surface · Design · Edit (Undo, Redo, Copy, Paste + More: cut, paste in place, duplicate,
 * delete, select all / none) · GIS (Coordinates, Import, Export, Map — docs/GIS-SPEC.md) · View (Select, Fit, 3D — site-view3d.js, loaded on first use). Settings › CivilCraft is settings.inc.
 * Server-rendered: toolbar, panels, plan and profile canvases, status bar, dialogs. civilcraft.js runs it.
 * Files open on this computer and save as downloads; nothing here posts anywhere.
 *
 *   top     toolbar (role=toolbar, a direct child of <main> so the screen modes can hide it)
 *   left    site (name, units) · points and point groups · surface facts · display
 *   stage   plan view (two canvases) · profile view under it
 *   right   properties of what is selected (alignment + its profile, pad + volumes, structure, pipe, a point) or the project summary
 *   bottom  status bar: easting/northing, elevation, station/offset, messages
 */
Lang::use($__build); echo Lang::bootTag();   // language files (docs/LANG.md); harmless once app-shell.inc does it
/** Lang::e() text whose fills are trusted markup (<kbd>, <strong>, <em>): the text is escaped, then each fill put in. */
$__lx = static function (string $key, array $html): string {
    $mark = [];
    foreach (array_keys($html) as $i => $k) $mark[$k] = "\u{E000}" . $i . "\u{E001}";
    return strtr(Lang::e($key, $mark), array_combine(array_values($mark), array_values($html)));
};
// "Develop in BimCraft" (0.7 LC.1 B1): only where BimCraft is open in this area and the build it runs here takes a building mass
// (manifest "accepts": ["mass"], bimcraft/dev/handoff-in.js); else the masses are saved as an IFC file instead.
$__bim = Catalog::app('bimcraft');
$__bimBuild = $__bim && Catalog::openIn($__bim, $__area['key']) ? AppBuilds::resolve($__bim['slug'], $__area['key']) : null;
$__bimUrl = $__bimBuild && in_array('mass', $__bimBuild['manifest']['accepts'] ?? [], true) ? $__area['path'] . '/' . $__bim['slug'] : '';
$__tools = [
    'File' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['new', 'file-earmark-plus', Lang::t('ui.tb.new'), Lang::t('ui.tb.new.title')],
        ['open', 'folder2-open', Lang::t('ui.tb.open'), Lang::t('ui.tb.open.title')],
        ['save', 'save', Lang::t('ui.tb.save'), Lang::t('ui.tb.save.title.native')],   // DC.130: new key (the old text names .civilcraft.json)
        ['save-as', 'save2', Lang::t('ui.tb.save-as'), Lang::t('ui.tb.save-as.title')],   // owner 2026-12-12: Save as… lists every format (it replaces the one Save for 0.10 button; that copy is one of its choices)
        ['close', 'x-square', Lang::t('ui.tb.close'), Lang::t('ui.tb.close.title')],   // 0.12 FX.666 (m-1711)   // 0.11 DC.27: a copy for 0.10 and older (Save writes the large ids)
    ],
    'Export' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['landxml', 'filetype-xml', Lang::t('ui.tb.landxml'), Lang::t('ui.tb.landxml.title')],
        ['dwg', 'file-earmark-ruled', Lang::t('ui.tb.dwgdxf'), Lang::t('ui.tb.dwgdxf.title')],   // 0.7.1 71.24 (owner): one DWG / DXF button, the dialog asks the format (DXF keeps its command: the dialog's [data-cmd="dxf"])
        ['pdf', 'printer', Lang::t('ui.tb.pdf'), Lang::t('ui.tb.pdf.title')],
        ['ifc', 'boxes', Lang::t('ui.tb.ifc'), Lang::t('ui.tb.ifc.title')],   // 0.7.1 71.24: the project as IFC 4.3 / 4 / 2x3, .ifc in (ifc-civil-ui.js)
        ['machine', 'truck-flatbed', Lang::t('ui.tb.machine'), Lang::t('ui.tb.machine.title')],   // MW.1324
        ['render', 'camera', Lang::t('ui.tb.render'), Lang::t('ui.tb.render.title')],   // Render a picture of the 3D site (render-civil.js)
    ],
    'Surface' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['breakline', 'bezier2', Lang::t('ui.tb.breakline'), Lang::t('ui.tb.breakline.title')],
        ['boundary', 'bounding-box', Lang::t('ui.tb.boundary'), Lang::t('ui.tb.boundary.title')],
    ],
    'Design' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['alignment', 'signpost-split', Lang::t('ui.tb.alignment'), Lang::t('ui.tb.alignment.title')],
        ['pad', 'square', Lang::t('ui.tb.pad'), Lang::t('ui.tb.pad.title')],
        ['pipe', 'diagram-3', Lang::t('ui.tb.pipe'), Lang::t('ui.tb.pipe.title')],
        ['profile', 'graph-up', Lang::t('ui.tb.profile'), Lang::t('ui.tb.profile.title')],
    ],
    'Edit' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['undo', 'arrow-counterclockwise', Lang::t('ui.tb.undo'), Lang::t('ui.tb.undo.title')],
        ['redo', 'arrow-clockwise', Lang::t('ui.tb.redo'), Lang::t('ui.tb.redo.title')],
        ['copy', 'copy', Lang::t('ui.tb.copy'), Lang::t('ui.tb.copy.title')],
        ['paste', 'clipboard-plus', Lang::t('ui.tb.paste'), Lang::t('ui.tb.paste.title')],
    ],
    'GIS' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['crs', 'globe-americas', Lang::t('ui.tb.crs'), Lang::t('ui.tb.crs.title')],
        ['gis-import', 'box-arrow-in-down', Lang::t('ui.tb.gis-import'), Lang::t('ui.tb.gis-import.title2')],
        ['gis-export', 'box-arrow-up', Lang::t('ui.tb.gis-export'), Lang::t('ui.tb.gis-export.title')],
        ['basemap', 'map', Lang::t('ui.tb.basemap'), Lang::t('ui.tb.basemap.title')],
    ],
    'View' => [   // i18n-ignore: the group's key (also its aria-label and data-group-menu); the visible name is ui.tb.group.*
        ['select', 'cursor', Lang::t('ui.tb.select'), Lang::t('ui.tb.select.title')],
        ['fit', 'arrows-fullscreen', Lang::t('ui.tb.fit'), Lang::t('ui.tb.fit.title')],
        ['view3d', 'badge-3d', Lang::t('ui.tb.view3d'), Lang::t('ui.tb.view3d.title')],
        ['measure', 'rulers', Lang::t('ui.tb.measure'), Lang::t('ui.tb.measure.title')],   // 0.12 SU.2032 (#2032): Measure on the main toolbar too (it stays in Surface › More)
    ],
];
// 0.4: a group's More menu (as Edit's) keeps the toolbar on one row at 1440 px: [cmd, label, title, key, role]
$__more = [
    'Surface' => [   // i18n-ignore (the group's key in $__tools, not shown)
        ['cad-open', Lang::t('toolbar.cad'), Lang::t('toolbar.cad.title'), '', 'menuitem'],
        ['gis-analysis', Lang::t('gisa.tb'), Lang::t('gisa.tb.title'), '', 'menuitem'],   // 0.9 SU.1080: GIS analysis (gis-analysis-ui.js); in this More menu so the GIS group keeps the toolbar at two rows at 1440 px
        ['gis-table', Lang::t('gist.tb'), Lang::t('gist.tb.title'), '', 'menuitem'],   // 0.9 SU.1080 round 2: attribute table (gis-table-ui.js)
        ['scan-start', Lang::t('scanin.cmd'), Lang::t('scanin.cmd.title'), '', 'menuitem'],   // Super 0.1: Start from a scan (scan-start-ui.js)
        ['feature', Lang::t('toolbar.feature'), Lang::t('toolbar.feature.title'), 'L', 'menuitemcheckbox'],
        ['dw-sectline', Lang::t('dw.cmd.sectline'), Lang::t('dw.tip.sectline'), '', 'menuitemcheckbox'],   // s-3194: section lines (drawing-ui.js)
        ['dw-line', Lang::t('dw.cmd.line'), Lang::t('dw.tip.line'), '', 'menuitemcheckbox'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-polyline', Lang::t('dw.cmd.polyline'), Lang::t('dw.tip.polyline'), '', 'menuitemcheckbox'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-arc', Lang::t('dw.cmd.arc'), Lang::t('dw.tip.arc'), '', 'menuitemcheckbox'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-tarc', Lang::t('dw.cmd.tarc'), Lang::t('dw.tip.tarc'), '', 'menuitemcheckbox'],   // 0.15 FX.1075: the tangent arc (drawing-ui.js)
        ['dw-arcser', Lang::t('dw.cmd.arcser'), Lang::t('dw.tip.arcser'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw an arc (drawing-ui.js)
        ['dw-arccse', Lang::t('dw.cmd.arccse'), Lang::t('dw.tip.arccse'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw an arc (drawing-ui.js)
        ['dw-conic', Lang::t('dw.cmd.conic'), Lang::t('dw.tip.conic'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw an arc (drawing-ui.js)
        ['dw-circle', Lang::t('dw.cmd.circle'), Lang::t('dw.tip.circle'), '', 'menuitemcheckbox'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-circled', Lang::t('dw.cmd.circled'), Lang::t('dw.tip.circled'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw a circle (drawing-ui.js)
        ['dw-circle2', Lang::t('dw.cmd.circle2'), Lang::t('dw.tip.circle2'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw a circle (drawing-ui.js)
        ['dw-circle3', Lang::t('dw.cmd.circle3'), Lang::t('dw.tip.circle3'), '', 'menuitemcheckbox'],   // s-2678 (12-12): another way to draw a circle (drawing-ui.js)
        ['dw-rect', Lang::t('dw.cmd.rect'), Lang::t('dw.tip.rect'), '', 'menuitemcheckbox'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-move', Lang::t('dw.cmd.move'), Lang::t('dw.tip.move'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-copy', Lang::t('dw.cmd.copy'), Lang::t('dw.tip.copy'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-rotate', Lang::t('dw.cmd.rotate'), Lang::t('dw.tip.rotate'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-offset', Lang::t('dw.cmd.offset'), Lang::t('dw.tip.offset'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-fillet', Lang::t('dw.cmd.fillet'), Lang::t('dw.tip.fillet'), '', 'menuitem'],   // 0.15 FX.1075: the arc between two elements (drawing-ui.js)
        ['dw-tofeature', Lang::t('dw.cmd.tofeature'), Lang::t('dw.tip.tofeature'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-topad', Lang::t('dw.cmd.topad'), Lang::t('dw.tip.topad'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['dw-toparcel', Lang::t('dw.cmd.toparcel'), Lang::t('dw.tip.toparcel'), '', 'menuitem'],   // 0.14 FX.958: the Drawing tab (drawing-ui.js)
        ['fl-trim', Lang::t('flt.cmd.fl-trim'), Lang::t('flt.tip.fl-trim'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-extend', Lang::t('flt.cmd.fl-extend'), Lang::t('flt.tip.fl-extend'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-break', Lang::t('flt.cmd.fl-break'), Lang::t('flt.tip.fl-break'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-join', Lang::t('flt.cmd.fl-join'), Lang::t('flt.tip.fl-join'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-reverse', Lang::t('flt.cmd.fl-reverse'), Lang::t('flt.tip.fl-reverse'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-terrain', Lang::t('flt.cmd.fl-terrain'), Lang::t('flt.tip.fl-terrain'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-group', Lang::t('flt.cmd.fl-group'), Lang::t('flt.tip.fl-group'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-offset', Lang::t('flt.cmd.fl-offset'), Lang::t('flt.tip.fl-offset'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-slope', Lang::t('flt.cmd.fl-slope'), Lang::t('flt.tip.fl-slope'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-long', Lang::t('flt.cmd.fl-long'), Lang::t('flt.tip.fl-long'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-drape', Lang::t('flt.cmd.fl-drape'), Lang::t('flt.tip.fl-drape'), '', 'menuitem'],   // 0.17 s-3311
        ['fl-update', Lang::t('flt.cmd.fl-update'), Lang::t('flt.tip.fl-update'), '', 'menuitem'],
        ['fl-quickft', Lang::t('flt.cmd.fl-quickft'), Lang::t('flt.tip.fl-quickft'), '', 'menuitem'],   // s-3311 (feature-quick-ui.js)
        ['fl-boundary', Lang::t('flt.cmd.fl-boundary'), Lang::t('flt.tip.fl-boundary'), '', 'menuitem'],   // s-3311 (feature-quick-ui.js)
        ['fl-team', Lang::t('flt.cmd.fl-team'), Lang::t('flt.tip.fl-team'), '', 'menuitem'],   // 0.13 FX.802: Feature lines command (feature-tools-ui.js)
        ['fl-flatten', Lang::t('flt.cmd.fl-flatten'), Lang::t('flt.tip.fl-flatten'), '', 'menuitem'],
        ['fl-elevpoint', Lang::t('flt.cmd.fl-elevpoint'), Lang::t('flt.tip.fl-elevpoint'), '', 'menuitem'],
        ['design-point', Lang::t('dp.tb'), Lang::t('dp.tb.title'), '', 'menuitemcheckbox'],   // 0.12 CV.7: the Design point tool (design-points-ui.js)
        ['parcel-row', Lang::t('pc.row.tb'), Lang::t('pc.row.tb.title'), '', 'menuitem'],   // MW.836: a right of way parcel along an alignment (parcels-ui.js)
        ['table-parcels', Lang::t('ptb.tb.parcels'), Lang::t('ptb.tb.parcels.title'), '', 'menuitem'],   // 0.15 MW.835: tables on the plan (plan-tables-ui.js)
        ['table-courses', Lang::t('ptb.tb.courses'), Lang::t('ptb.tb.courses.title'), '', 'menuitem'],
        ['table-points', Lang::t('ptb.tb.points'), Lang::t('ptb.tb.points.title'), '', 'menuitem'],
        ['coord-grid', Lang::t('cg.tb'), Lang::t('cg.tb.title'), '', 'menuitem'],   // the Coordinate grid dialog (coord-grid-ui.js)
        ['point-groups', Lang::t('pg.tb'), Lang::t('pg.tb.title'), '', 'menuitem'],   // 0.12 CV.8: the Point groups dialog (point-groups-ui.js)
        ['element-styles', Lang::t('es.tb'), Lang::t('es.tb.title'), '', 'menuitem'],   // s-3037: element styles (element-styles-ui.js)
        ['sections', Lang::t('toolbar.sections'), Lang::t('toolbar.sections.title'), 'X', 'menuitemcheckbox'],
        ['mass', Lang::t('ms.tb'), Lang::t('ms.tb.title'), '', 'menuitemcheckbox'],   // 0.7 LC.1: the Mass tool (massing-ui.js)
        ['river', Lang::t('sx.su957.tb'), Lang::t('sx.su957.tb.title'), '', 'menuitemcheckbox'],   // 0.8 SU.957: the River tool (river-ui.js; lab)
        ['free-section', Lang::t('sx.su914.tb.section'), Lang::t('sx.su914.tb.section.title'), '', 'menuitemcheckbox'],   // 0.8 SU.914: a section line drawn anywhere (platform-ui.js)
        ['ramp', Lang::t('sx.su914.tb.ramp'), Lang::t('sx.su914.tb.ramp.title'), '', 'menuitemcheckbox'],   // 0.8 SU.914: a ramp or sloped pad
        ['ground-contours', Lang::t('sx.su911.tb'), Lang::t('sx.su911.tb.title'), '', 'menuitem'],   // 0.8 SU.911: terrain from contour lines (ground-ui.js)
        ['corridor-templates', Lang::t('tpl.tb'), Lang::t('tpl.tb.title'), '', 'menuitem'],   // 0.9 SU.1110: corridor templates (templates-ui.js)
        ['terrain-templates', Lang::t('tpl.tb.tt'), Lang::t('tpl.tb.tt.title'), '', 'menuitem'],   // 0.9 WB.6: terrain templates (templates-ui.js)
        ['terrains', Lang::t('tn.tb'), Lang::t('tn.tb.title'), '', 'menuitem'],   // 0.12 SU.2115: terrains built from feature lines, the Terrains explorer (terrains-ui.js)
        ['feature-groups', Lang::t('fg.tb'), Lang::t('fg.tb.title'), '', 'menuitem'],   // 0.13 FX.777: feature groups (feature-groups-ui.js)
        ['corridors', Lang::t('co.tb'), Lang::t('co.tb.title'), '', 'menuitem'],   // 0.13 FX.780: corridors as objects (corridors-ui.js)
        ['surface-volume', Lang::t('sv.tb'), Lang::t('sv.tb.title'), '', 'menuitem'],   // MW.284: Volumes, Between two surfaces (surface-volume-ui.js)
        ['offset-surface', Lang::t('xs.offset.tb'), Lang::t('xs.offset.tb.title'), '', 'menuitem'],   // MW.1222: a copy of a surface raised or lowered (surface-offset-ui.js)
        ['edit-boundary', Lang::t('sb.tb'), Lang::t('sb.tb.title'), '', 'menuitem'],
        ['remove-boundary', Lang::t('sb.cmd.rm'), Lang::t('sb.cmd.rm.title'), '', 'menuitem'],   // 0.15 FX.1072: take the boundary off the surface (surface-edit-ui.js)
        ['extract-boundary', Lang::t('sb.cmd.ex'), Lang::t('sb.cmd.ex.title'), '', 'menuitem'],   // 0.15 FX.1072: make a boundary from the surface's outer edge   // 0.13.1 s-2582: select the surface boundary: move, add and take out corners (surface-edit-ui.js)
        ['sf-tri', Lang::t('se.tb.tri'), Lang::t('se.tb.tri.title'), '', 'menuitemcheckbox'],   // 0.13.1 s-2582: Edit surface tools (surface-edit-ui.js)
        ['sf-add', Lang::t('se.tb.add'), Lang::t('se.tb.add.title'), '', 'menuitemcheckbox'],
        ['sf-rm', Lang::t('se.tb.rm'), Lang::t('se.tb.rm.title'), '', 'menuitemcheckbox'],
        ['sf-flip', Lang::t('se.tb.flip'), Lang::t('se.tb.flip.title'), '', 'menuitemcheckbox'],
        ['sf-line', Lang::t('se.tb.line'), Lang::t('se.tb.line.title'), '', 'menuitemcheckbox'],
        ['sf-move', Lang::t('tse.tb.move'), Lang::t('tse.tb.move.title'), '', 'menuitemcheckbox'],   // ТЗ-001: point-by-point surface editing
        ['sf-elev', Lang::t('tse.tb.elev'), Lang::t('tse.tb.elev.title'), '', 'menuitemcheckbox'],
        ['sf-unedit', Lang::t('se.tb.unedit'), Lang::t('se.tb.unedit.title'), '', 'menuitemcheckbox'],
        ['sf-reset', Lang::t('se.tb.reset'), Lang::t('se.tb.reset.title'), '', 'menuitem'],
        ['station-offset', Lang::t('ci.tb'), Lang::t('ci.tb.title'), '', 'menuitemcheckbox'],   // 0.13.1 s-2578: Station and offset input (station-offset-ui.js)
        ['offset-alignment', Lang::t('oa.tb'), Lang::t('oa.tb.title'), '', 'menuitem'],   // 0.13 WB.11: offset alignments (offset-alignment-ui.js)
        ['intersection-corridors', Lang::t('ix.tb'), Lang::t('ix.tb.title'), '', 'menuitem'],   // s-3311: intersection corridors (intersection-ui.js)
        ['curve-return', Lang::t('cret.tb'), Lang::t('cret.tb.title'), '', 'menuitem'],   // s-3311: a curve return between two lines
        ['alignment-from-line', Lang::t('alfl.tb'), Lang::t('alfl.tb.title'), '', 'menuitem'],   // MW.172: an alignment from a feature line or a layer's line (alignment-from-line-ui.js)
        ['surface-merge', Lang::t('mg.tb'), Lang::t('mg.tb.title'), '', 'menuitem'],   // 0.12 #2167: merge order and clip boundaries (merge-ui.js)
        ['water', Lang::t('wm.tb'), Lang::t('wm.tb.title'), '', 'menuitem'],   // 0.8 LC.16: water mains (water-ui.js)
        ['issues', Lang::t('iss.tb'), Lang::t('iss.tb.title'), '', 'menuitem'],   // 0.10 CV.1: issues and BCF (issues-ui.js)
        ['utilities', Lang::t('un.tb'), Lang::t('un.tb.title'), '', 'menuitem'],   // 0.10 SU.1810: utility networks (utilnet-ui.js)
        ['util-run', Lang::t('un.tool.tb'), Lang::t('un.tool.tb.title'), '', 'menuitemcheckbox'],   // 0.11 SU.1810: draw a utility run on the plan (utilnet-ui.js)
        ['parking', Lang::t('pk.tb'), Lang::t('pk.tb.title'), '', 'menuitem'],   // 0.10 SU.1815: parking lots (parking-ui.js)
        ['fences', Lang::t('fc.tb'), Lang::t('fc.tb.title'), '', 'menuitem'],   // 0.10 SU.1814b: fences (fence-ui.js)
        ['erosion', Lang::t('ec.tb'), Lang::t('ec.tb.title'), '', 'menuitem'],   // 0.14 MW.139: erosion and sediment control (erosion-ui.js)
        ['eg-rain', Lang::t('eg.tb.rain'), Lang::t('eg.tb.rain.title'), '', 'menuitem'],   // 0.8 round 2 (EG.69 Make it rain; eg-ui.js)
        ['eg-earthwork', Lang::t('eg.tb.earthwork'), Lang::t('eg.tb.earthwork.title'), '', 'menuitem'],   // 0.8 round 2 (EG.70 earthwork balancer; eg-ui.js)
        ['eg-route', Lang::t('eg.tb.route'), Lang::t('eg.tb.route.title'), '', 'menuitem'],   // 0.8 round 2 (EG.71 best route; eg-ui.js)
        ['section-lines', Lang::t('sx.su914.line.tb'), Lang::t('sx.su914.line.tb.title'), '', 'menuitem'],   // 0.8 SU.914 rest (round 3): the saved free-section lines (platform-ui.js)
        ['sample-lines', Lang::t('sl.tb'), Lang::t('sl.tb.title'), '', 'menuitem'],   // 0.13 FX.803: the Sample lines panel (samples-ui.js)
        ['mass-options', Lang::t('mo.tb'), Lang::t('mo.tb.title'), '', 'menuitem'],   // 0.8 EG.58 (round 3): BimCraft's massing options on a parcel (massing-options-ui.js)
        ['solar', Lang::t('solar.tb'), Lang::t('solar.tb.title'), '', 'menuitem'],   // 0.8 EG.15 (round 3): ground solar arrays on terrain (solar-ui.js)
        ['eg-pond', Lang::t('eg.tb.pond'), Lang::t('eg.tb.pond.title'), '', 'menuitem'],   // 0.8 round 2 (EG.12 detention ponds; eg-ui.js)
        ['eg-site', Lang::t('eg.tb.site'), Lang::t('eg.tb.site.title'), '', 'menuitem'],   // 0.8 round 2 (EG.63 address to site; eg-ui.js)
        ['eg-progress', Lang::t('eg.tb.progress'), Lang::t('eg.tb.progress.title'), '', 'menuitem'],   // 0.8 round 2 (EG.39 progress from surveys; eg-ui.js)
        ['asbuilt', Lang::t('ab.tb'), Lang::t('ab.tb.title'), '', 'menuitem'],   // MW.866: surveyed points against design (asbuilt-ui.js)
        ['geo-soil', Lang::t('geo.tb.soil'), Lang::t('geo.tb.soil.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['geo-road', Lang::t('geo.tb.road'), Lang::t('geo.tb.road.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['geo-survey', Lang::t('geo.tb.survey'), Lang::t('geo.tb.survey.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['geo-mine', Lang::t('geo.tb.mine'), Lang::t('geo.tb.mine.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['geo-link', Lang::t('geo.tb.link'), Lang::t('geo.tb.link.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['geo-rail', Lang::t('geo.tb.rail'), Lang::t('geo.tb.rail.title'), '', 'menuitem'],   // 0.8 round 2 (civil-geo_PART_2: geo-ui.js)
        ['measure', Lang::t('ui.tb.measure'), Lang::t('ui.tb.measure.title'), 'M', 'menuitemcheckbox'],   // 0.7 PL.10: in a More menu, so the toolbar keeps one row at 1440 px
        ['landscape', Lang::t('ls.tb.workspace'), Lang::t('ls.tb.workspace.title'), '', 'menuitemcheckbox'],   // 0.7 LD: the Landscape workspace (landscape/landscape-ui.js)
        ['powerlines', Lang::t('pl.tb.workspace'), Lang::t('pl.tb.workspace.title'), '', 'menuitemcheckbox'],   // 0.7 PL: the Power lines workspace (powerline/powerline-ui.js)
    ],
    'View' => [   // i18n-ignore (the group's key in $__tools, not shown) — 0.12 SU.2032 (#2032): the measure and label tools (measure-tools-ui.js)
        ['measure-3d', Lang::t('mt.cmd.measure-3d'), Lang::t('mt.cmd.measure-3d.title'), '', 'menuitem'],
        ['measure-sta', Lang::t('mt.cmd.measure-sta'), Lang::t('mt.cmd.measure-sta.title'), '', 'menuitem'],
        ['label-soe', Lang::t('mt.cmd.label-soe'), Lang::t('mt.cmd.label-soe.title'), '', 'menuitem'],
        ['label-point', Lang::t('mt.cmd.label-point'), Lang::t('mt.cmd.label-point.title'), '', 'menuitem'],
        ['label-slope', Lang::t('mt.cmd.label-slope'), Lang::t('mt.cmd.label-slope.title'), '', 'menuitem'],
        ['label-bearing', Lang::t('mt.cmd.label-bearing'), Lang::t('mt.cmd.label-bearing.title'), '', 'menuitem'],   // 0.15 s-2732: bearing / azimuth labels on lines (measure-tools-ui.js)
        ['inverse', Lang::t('sy.cmd.inverse'), Lang::t('sy.cmd.inverse.title'), '', 'menuitemcheckbox'],   // 0.15 s-2732: the inverse between two points (survey-tools-ui.js)
        ['best-fit', Lang::t('sy.cmd.best-fit'), Lang::t('sy.cmd.best-fit.title'), '', 'menuitemcheckbox'],   // 0.15 s-2732: best fit of points to a line or a curve (survey-tools-ui.js)
        ['transform-points', Lang::t('xf.tb'), Lang::t('xf.tb.title'), '', 'menuitem'],   // s-3133: least-squares transformations (transform-fit-ui.js)
        ['labels', Lang::t('mt.cmd.labels'), Lang::t('mt.cmd.labels.title'), '', 'menuitem'],
    ],
];
?>
<main id="main" class="cv" data-civilcraft data-pdf-worker="<?= e($__manifest['pdfWorker'] ?? '') ?>"<?php if ($__bimUrl): ?> data-bim-url="<?= e($__bimUrl) ?>" data-bim-app="<?= e($__bim['name']) ?>"<?php endif; ?>>
  <h1 class="visually-hidden"><?= Lang::e('ui.h1', ['app' => $app['name']]) ?></h1>

  <div class="cv-tools" role="toolbar" aria-label="<?= Lang::e('ui.tools') ?>">
    <?php $__tools = array_merge(array_flip(['File', 'Edit', 'View']), $__tools); // ORS4 menu (owner 2026-11-27): File first, then Edit and View; each group keeps its key ?>
    <?php foreach ($__tools as $__group => $__items): ?>
      <div class="cv-tool-group" role="group" aria-label="<?= e($__group) ?>" data-tb-key="<?= e($__group) ?>">
        <span class="cv-tool-label" aria-hidden="true"><?= Lang::e('ui.tb.group.' . strtolower($__group)) ?></span>
        <div class="cv-tool-row">
          <?php foreach ($__items as [$__cmd, $__icon, $__label, $__title]): ?>
            <button type="button" class="cv-tool" data-cmd="<?= e($__cmd) ?>" title="<?= e($__title) ?>">
              <i class="bi bi-<?= e($__icon) ?>" aria-hidden="true"></i><span><?= e($__label) ?></span>
            </button>
          <?php endforeach; ?>
          <?php if (isset($__more[$__group])): ?>
            <details class="cv-menu" data-group-menu="<?= e($__group) ?>">
              <summary class="cv-tool" title="<?= Lang::e('toolbar.more.title', ['group' => Lang::t('ui.tb.group.' . strtolower($__group))]) ?>"><i class="bi bi-three-dots" aria-hidden="true"></i><span><?= Lang::e('toolbar.more') ?></span></summary>
              <div class="cv-menu-list" role="menu">
                <?php foreach ($__more[$__group] as [$__cmd, $__label, $__title, $__key, $__role]): ?>
                  <button type="button" role="<?= e($__role) ?>" data-cmd="<?= e($__cmd) ?>" title="<?= e($__title) ?>"><?= e($__label) ?><?php if ($__key !== ''): ?> <kbd><?= e($__key) ?></kbd><?php endif; ?></button>
                <?php endforeach; ?>
              </div>
            </details>
          <?php endif; ?>
          <?php if ($__group === 'Edit'): ?><?php /* i18n-ignore: the group's key, not shown */ ?>
            <details class="cv-menu" data-edit-menu>
              <summary class="cv-tool" title="<?= Lang::e('ui.edit.more.title') ?>"><i class="bi bi-three-dots" aria-hidden="true"></i><span><?= Lang::e('toolbar.more') ?></span></summary>
              <div class="cv-menu-list" role="menu">
                <button type="button" role="menuitem" data-cmd="cut"><?= Lang::e('ui.edit.cut') ?> <kbd>Ctrl+X</kbd></button>
                <button type="button" role="menuitem" data-cmd="copy"><?= Lang::e('ui.edit.copy') ?> <kbd>Ctrl+C</kbd></button>
                <button type="button" role="menuitem" data-cmd="paste"><?= Lang::e('ui.edit.paste') ?> <kbd>Ctrl+V</kbd></button>
                <button type="button" role="menuitem" data-cmd="paste-in-place"><?= Lang::e('ui.edit.paste_place') ?> <kbd>Ctrl+Shift+V</kbd></button>
                <button type="button" role="menuitem" data-cmd="duplicate"><?= Lang::e('ui.edit.duplicate') ?> <kbd>Ctrl+D</kbd></button>
                <?php /* i18n-ignore: a key name */ ?><button type="button" role="menuitem" data-cmd="delete"><?= Lang::e('ui.edit.delete') ?> <kbd>Delete</kbd></button>
                <hr>
                <button type="button" role="menuitem" data-cmd="select-all"><?= Lang::e('ui.edit.select_all') ?> <kbd>Ctrl+A</kbd></button>
                <button type="button" role="menuitem" data-cmd="select-none"><?= Lang::e('ui.edit.select_none') ?> <kbd>Esc</kbd></button>
                <button type="button" role="menuitem" data-cmd="my-objects"><?= Lang::e('myobj.title') ?></button>
              </div>
            </details>
          <?php endif; ?>
        </div>
      </div>
    <?php endforeach; ?>
    <input type="file" class="visually-hidden" accept=".csv,.txt,.ifc,.ccbundle,.pnt,.xyz,.xml,.jxl,.landxml,.civilcraft,.json,.dwg,.dxf,.geojson,.kml,.kmz,.shp,.shx,.dbf,.prj,.cpg,.zip,.gpkg,.tif,.tiff,.asc,.dem,.las,.laz,.png,.jpg,.jpeg,.pgw,.pngw,.jgw,.jpgw,.wld,.pdf" multiple tabindex="-1" aria-hidden="true" data-file>
  </div>

  <aside class="cv-panel cv-left" aria-label="<?= Lang::e('ui.left') ?>">
    <section class="cv-sec" data-af-open>
      <h2 class="cv-h"><?= Lang::e('ui.site') ?></h2>
      <div class="cv-props">
        <label for="cv-name"><?= Lang::e('ui.site.name') ?></label>
        <input type="text" id="cv-name" class="cv-input" maxlength="120" autocomplete="off" data-name>
        <label for="cv-units"><?= Lang::e('ui.site.units') ?></label>
        <select id="cv-units" class="cv-select" data-units>
          <option value="ft"><?= Lang::e('units.ft') ?></option>
          <option value="m"><?= Lang::e('units.m') ?></option>
        </select>
      </div>
      <p class="cv-note"><?= Lang::e('ui.site.units.note') ?></p>
    </section>
    <section class="cv-sec" data-af-open>
      <h2 class="cv-h"><?= Lang::e('ui.points') ?></h2>
      <p class="cv-note" data-points-empty><?= $__lx('ui.points.empty', ['open' => '<strong>' . Lang::e('ui.tb.open') . '</strong>']) ?></p>
      <dl class="cv-dl" data-points-info></dl>
      <table class="cv-groups" data-groups hidden>
        <caption class="cv-note"><?= Lang::e('ui.groups.caption') ?></caption>
        <thead><tr><th scope="col"><?= Lang::e('ui.groups.group') ?></th><th scope="col" class="num"><?= Lang::e('ui.groups.points') ?></th><th scope="col"><?= Lang::e('ui.groups.surface') ?></th></tr></thead>
        <tbody></tbody>
      </table>
      <button type="button" class="btn-line btn-sm-cc cv-codes-open" data-codes-open><?= Lang::e('codes.open') ?></button>
      <button type="button" class="btn-line btn-sm-cc" data-cmd="table-points"><?= Lang::e('ptb.add.points') ?></button>
    </section>
    <?php /* Super 0.1: Scans — each scan is a workflow item until the drafter keeps or removes it (scan-start-ui.js + lib/scanstart/scans-ui.js; hidden until there is one) */ ?>
    <section class="cv-sec cv-scans" data-scans hidden>
      <h2 class="cv-h"><?= Lang::e('scanin.list.head') ?> <span class="cv-note" data-scans-need></span></h2>
      <ul class="cv-scan-list" data-scans-list></ul>
      <p class="cv-note"><?= Lang::e('scanin.list.note') ?></p>
    </section>
    <?php /* GIS: imported GIS layers (gis-vector-ui.js fills the list; hidden until there is one) */ ?>
    <section class="cv-sec cv-gis-layers" data-gis-layers hidden>
      <h2 class="cv-h"><?= Lang::e('v3d.show.gis') ?></h2>
      <ul class="cv-gis-list" data-gis-list></ul>
      <p class="cv-note"><?= Lang::e('ui.gis.note') ?></p>
    </section>
    <section class="cv-sec" data-af-open>
      <h2 class="cv-h" data-surface-h><?= Lang::e('ui.surface') ?></h2>
      <dl class="cv-dl" data-surface-info></dl>
      <div data-surface-report></div>
      <div class="cv-props cv-mt" data-surface-opts>
        <label for="cv-maxedge"><?= Lang::e('ui.maxedge') ?></label>
        <div class="cv-row"><input type="number" id="cv-maxedge" class="cv-input" min="0" step="any" data-maxedge><span class="cv-unit" data-unit></span></div>
      </div>
      <p class="cv-note"><?= Lang::e('ui.maxedge.note') ?></p>
      <div class="cv-props cv-mt" data-grid-opts>
        <label for="cv-gridmethod"><?= Lang::e('ui.grid.method') ?></label>
        <div class="cv-row"><select id="cv-gridmethod" class="cv-input" data-grid-method></select></div>
        <label for="cv-gridstep"><?= Lang::e('ui.grid.step') ?></label>
        <div class="cv-row"><input type="number" id="cv-gridstep" class="cv-input" min="0" step="any" data-grid-step><span class="cv-unit" data-unit></span></div>
        <label for="cv-gridpower"><?= Lang::e('ui.grid.power') ?></label>
        <div class="cv-row"><input type="number" id="cv-gridpower" class="cv-input" min="1" max="10" step="any" data-grid-power></div>
        <label for="cv-gridq"><?= Lang::e('ui.grid.q') ?></label>
        <div class="cv-row"><input type="number" id="cv-gridq" class="cv-input" min="0.01" max="100" step="any" data-grid-q></div>
        <label for="cv-gridacc"><?= Lang::e('ui.grid.acc') ?></label>
        <div class="cv-row"><input type="number" id="cv-gridacc" class="cv-input" min="0" max="100" step="any" data-grid-acc></div>
      </div>
      <p class="cv-note"><?= Lang::e('ui.grid.note') ?></p>
      <div data-surface-apply></div>
      <div class="cv-links" data-surface-actions></div>
      <div class="cv-mt" data-xsurfaces hidden></div>
    </section>
    <section class="cv-sec" data-af-open>
      <h2 class="cv-h"><?= Lang::e('ui.display') ?></h2>
      <div class="cv-props">
        <label for="cv-showsurf"><?= Lang::e('ui.surface') ?></label>
        <select id="cv-showsurf" class="cv-select" data-show-surface>
          <option value="eg"><?= Lang::e('surface.eg') ?></option>
          <option value="fg"><?= Lang::e('ui.display.fg') ?></option>
        </select>
        <label for="cv-es-surface"><?= Lang::e('es.field') ?></label>
        <select id="cv-es-surface" class="cv-select" data-es-part="surface"></select>
        <label for="cv-interval"><?= Lang::e('ui.display.interval') ?></label>
        <div class="cv-row"><select id="cv-interval" class="cv-select" data-interval></select></div>
        <label for="cv-major"><?= Lang::e('ui.display.major') ?></label>
        <select id="cv-major" class="cv-select" data-major>
          <option value="2"><?= Lang::e('ui.display.major.2') ?></option>
          <option value="4"><?= Lang::e('ui.display.major.4') ?></option>
          <option value="5"><?= Lang::e('ui.display.major.5') ?></option>
          <option value="10"><?= Lang::e('ui.display.major.10') ?></option>
        </select>
        <label for="cv-smooth"><?= Lang::e('ui.display.smooth') ?></label>
        <select id="cv-smooth" class="cv-select" data-contour-smooth>
          <option value="none"><?= Lang::e('ui.display.smooth.none') ?></option>
          <option value="light"><?= Lang::e('ui.display.smooth.light') ?></option>
          <option value="strong"><?= Lang::e('ui.display.smooth.strong') ?></option>
        </select>
        <label for="cv-bands"><?= Lang::e('ui.display.bands') ?></label>
        <select id="cv-bands" class="cv-select" data-bandcount>
          <option value="5">5</option><option value="8">8</option><option value="10">10</option><option value="12">12</option>
        </select>
      </div>
      <p class="cv-note"><?= Lang::e('ui.display.smooth.note') ?></p>
      <fieldset class="cv-checks" data-checks>
        <legend class="visually-hidden"><?= Lang::e('v3d.show') ?></legend>
        <div class="cv-es-check"><label><input type="checkbox" data-show="contours"> <?= Lang::e('ui.show.contours') ?></label><select class="cv-select" data-es-part="contours" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.contours') ?>"></select></div>
        <div class="cv-es-check"><label><input type="checkbox" data-show="labels"> <?= Lang::e('ui.show.labels') ?></label><select class="cv-select" data-es-part="labels" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.labels') ?>"></select></div>
        <div class="cv-es-check"><label><input type="checkbox" data-show="triangles"> <?= Lang::e('ui.show.triangles') ?></label><select class="cv-select" data-es-part="triangles" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.triangles') ?>"></select></div>
        <label><input type="checkbox" data-show="bands"> <?= Lang::e('ui.show.bands') ?></label>
        <label title="<?= Lang::e('ui.show.aspect.title') ?>"><input type="checkbox" data-show="aspect"> <?= Lang::e('ui.show.aspect') ?></label>
        <label title="<?= Lang::e('sx.su914.show.title') ?>"><input type="checkbox" data-show="cutfill"> <?= Lang::e('sx.su914.show') ?></label>
        <div class="cv-es-check"><label><input type="checkbox" data-show="slopes"> <?= Lang::e('ui.show.slopes') ?></label><select class="cv-select" data-es-part="slopes" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.slopes') ?>"></select></div>
        <div class="cv-es-check"><label><input type="checkbox" data-show="points"> <?= Lang::e('ui.show.points') ?></label><select class="cv-select" data-es-part="points" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.points') ?>"></select></div>
        <div class="cv-es-check"><label><input type="checkbox" data-show="pointLabels"> <?= Lang::e('ui.show.pointlabels') ?></label><select class="cv-select" data-es-part="pointLabels" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.pointlabels') ?>"></select></div>
        <div class="cv-es-check"><label><input type="checkbox" data-show="breaklines"> <?= Lang::e('ui.show.breaklines') ?></label><select class="cv-select" data-es-part="breaklines" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.breaklines') ?>"></select></div>
        <label title="<?= Lang::e('ui.show.grades.title') ?>"><input type="checkbox" data-show="gradeOverlay"> <?= Lang::e('ui.show.grades') ?></label>
        <div class="cv-es-check"><label><input type="checkbox" data-show="outline"> <?= Lang::e('ui.show.outline') ?></label><select class="cv-select" data-es-part="edge" aria-label="<?= Lang::e('es.field') ?>: <?= Lang::e('ui.show.outline') ?>"></select></div>
        <label><input type="checkbox" data-show="pipes"> <?= Lang::e('ui.show.pipes') ?></label>
        <?php /* 0.13 FX.800: the plan's view attributes, saved with the project */ ?>
        <label title="<?= Lang::e('ui.show.construction.title') ?>"><input type="checkbox" data-show="construction"> <?= Lang::e('ui.show.construction') ?></label>
        <label title="<?= Lang::e('ui.show.text.title') ?>"><input type="checkbox" data-show="textLabels"> <?= Lang::e('ui.show.text') ?></label>
        <label title="<?= Lang::e('ui.show.dimensions.title') ?>"><input type="checkbox" data-show="dimensions"> <?= Lang::e('ui.show.dimensions') ?></label>
        <label title="<?= Lang::e('cg.check.title') ?>"><input type="checkbox" data-cg-check> <?= Lang::e('cg.check') ?></label>
      </fieldset>
      <div class="cv-actions"><button type="button" class="btn-line btn-sm-cc" data-es-prefs="surface"><i class="bi bi-sliders" aria-hidden="true"></i> <?= Lang::e('es.prefs') ?></button></div>
      <div class="cv-legend" data-legend hidden></div>
    </section>
  </aside>

  <section class="cv-stage" aria-label="<?= Lang::e('ui.stage') ?>" data-stage>
    <div class="cv-plan" data-plan>
      <canvas class="cv-canvas" data-base aria-hidden="true"></canvas>
      <canvas class="cv-canvas cv-over" data-over tabindex="0" aria-label="<?= Lang::e('ui.plan.canvas') ?>"></canvas>
      <?php /* touch (0.4 S.8): Enter / Backspace / Esc as buttons while a line is being drawn; shown only on a touch screen */ ?>
      <div class="cv-draftbar" role="group" aria-label="<?= Lang::e('touch.draft') ?>" data-draftbar hidden>
        <button type="button" class="cv-tool" data-draft-act="finish"><i class="bi bi-check2" aria-hidden="true"></i><span><?= Lang::e('touch.finish') ?></span></button>
        <button type="button" class="cv-tool" data-draft-act="arc" aria-pressed="false" hidden><i class="bi bi-bezier2" aria-hidden="true"></i><span><?= Lang::e('fl.arc.btn') ?></span></button>
        <button type="button" class="cv-tool" data-draft-act="back"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i><span><?= Lang::e('touch.back') ?></span></button>
        <button type="button" class="cv-tool" data-draft-act="cancel"><i class="bi bi-x-lg" aria-hidden="true"></i><span><?= Lang::e('touch.cancel') ?></span></button>
      </div>
      <div class="cv-hint" data-hint>
        <div class="cv-hint-head">
          <p class="cv-hint-h"><?= Lang::e('ui.hint.h') ?></p>
          <button type="button" class="cv-hint-close" data-hint-close aria-label="<?= Lang::e('ui.hint.close') ?>" title="<?= Lang::e('ui.hint.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <ol>
          <li><?= $__lx('ui.hint.1', ['open' => '<strong>' . Lang::e('ui.tb.open') . '</strong>']) ?></li>
          <li><?= $__lx('ui.hint.2', ['points' => '<em>' . Lang::e('ui.points') . '</em>', 'breaklines' => '<strong>' . Lang::e('ui.hint.breaklines') . '</strong>']) ?></li>
          <li><?= $__lx('ui.hint.3', ['alignment' => '<strong>' . Lang::e('ui.tb.alignment') . '</strong>', 'enter' => '<kbd>Enter</kbd>', 'profile' => '<strong>' . Lang::e('ui.tb.profile') . '</strong>']) ?><?php /* i18n-ignore: a key name */ ?></li>
          <li><?= $__lx('ui.hint.4', ['pad' => '<strong>' . Lang::e('ui.tb.pad') . '</strong>', 'enter' => '<kbd>Enter</kbd>']) ?><?php /* i18n-ignore: a key name */ ?></li>
        </ol>
        <p class="cv-hint-foot"><?= Lang::e('ui.hint.foot') ?></p>
        <p class="cv-hint-foot d-flex flex-wrap gap-2"><button type="button" class="btn-line btn-sm-cc" data-sample><i class="bi bi-lightning-charge" aria-hidden="true"></i> <?= Lang::e('ui.hint.sample') ?></button></p>
        <p class="cv-hint-foot"><?= Lang::e('ui.hint.paper') ?> <button type="button" class="cv-linkbtn" data-cmd="scan-start"><?= Lang::e('ui.hint.scan') ?></button></p>
        <?php /* recent files (host.js 1.4): the shell fills it with files it can reopen; empty = hidden */ ?>
        <div data-recent-files data-max="5"></div>
      </div>
      <div class="cv-drop" data-drop hidden><span><i class="bi bi-box-arrow-in-down-right" aria-hidden="true"></i> <?= Lang::e('ui.drop.gis') ?></span></div>
      <div class="cv-busy" data-busy hidden><span data-busy-text><?= Lang::e('ui.busy') ?></span></div>
      <div class="cv-toolhint" data-toolhint hidden></div>
      <div class="cv3" data-view3d role="region" aria-label="<?= Lang::e('ui.view3d') ?>" hidden></div>
    </div>
    <div class="cv-profile" data-profile-panel hidden>
      <div class="cv-profile-bar">
        <h2 class="cv-h"><?= Lang::e('ui.tb.profile') ?></h2>
        <label class="visually-hidden" for="cv-prof-al"><?= Lang::e('sec.alignment') ?></label>
        <select id="cv-prof-al" class="cv-select cv-prof-al" data-prof-al></select>
        <button type="button" class="btn-line btn-xs-cc cv-toggle" data-pvi-add aria-pressed="false" title="<?= Lang::e('ui.pvi.add.title') ?>"><?= Lang::e('ui.pvi.add') ?></button>
        <?php /* CV.3 (#1534): snap while adding and dragging PVIs (Alt = free) — civilcraft.js profSnapOn */ ?>
        <button type="button" class="btn-line btn-xs-cc cv-toggle" data-prof-snap aria-pressed="true" title="<?= Lang::e('ui.prof.snap.title') ?>"><?= Lang::e('ui.prof.snap') ?></button>
        <?php /* 0.5 WL.20: feature lines in the profile (crossings; alongside within a distance) — civilcraft.js renderProfile */ ?>
        <button type="button" class="btn-line btn-xs-cc cv-toggle" data-prof-fl aria-pressed="true" title="<?= Lang::e('ui.prof.fl.title') ?>"><?= Lang::e('ui.prof.fl') ?></button>
        <label class="cv-prof-within" title="<?= Lang::e('ui.prof.fl.within.title') ?>"><?= Lang::e('ui.prof.fl.within') ?> <input type="text" inputmode="decimal" class="cv-input" data-prof-fl-within placeholder="0"></label>
        <span class="cv-note cv-prof-read" data-prof-read></span>
        <button type="button" class="cv-x" data-prof-close aria-label="<?= Lang::e('ui.prof.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-prof-canvas">
        <canvas class="cv-canvas" data-prof tabindex="0" aria-label="<?= Lang::e('ui.prof.canvas') ?>"></canvas>
      </div>
    </div>
    <div class="cv-profile cv-sections" data-sections-panel hidden>
      <div class="cv-profile-bar">
        <h2 class="cv-h"><?= Lang::e('sec.title') ?></h2>
        <label class="visually-hidden" for="cv-sec-al"><?= Lang::e('sec.alignment') ?></label>
        <select id="cv-sec-al" class="cv-select cv-prof-al" data-sec-al></select>
        <button type="button" class="cv-x" data-sec-prev aria-label="<?= Lang::e('sec.prev') ?>" title="<?= Lang::e('sec.prev') ?>"><i class="bi bi-chevron-left" aria-hidden="true"></i></button>
        <label class="visually-hidden" for="cv-sec-sta"><?= Lang::e('sec.station.label') ?></label>
        <select id="cv-sec-sta" class="cv-select cv-sec-sta" data-sec-sta></select>
        <button type="button" class="cv-x" data-sec-next aria-label="<?= Lang::e('sec.next') ?>" title="<?= Lang::e('sec.next') ?>"><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
        <label class="visually-hidden" for="cv-sec-ve"><?= Lang::e('sec.ve.label') ?></label>
        <select id="cv-sec-ve" class="cv-select cv-sec-ve" data-sec-ve>
          <option value="0"><?= Lang::e('sec.ve.fit') ?></option>
          <?php /* i18n-ignore: factors */ ?><option value="1">1×</option><option value="2">2×</option><option value="5">5×</option><option value="10">10×</option>
        </select>
        <?php /* CV.3 (#1534): what the volumes are measured to, measuring, fit the view — sections-ui.js */ ?>
        <label class="visually-hidden" for="cv-sec-basis"><?= Lang::e('sec.basis.label') ?></label>
        <select id="cv-sec-basis" class="cv-select cv-sec-basis" data-sec-basis title="<?= Lang::e('sec.basis.title') ?>">
          <option value="bottom"><?= Lang::e('sec.basis.bottom') ?></option>
          <option value="top"><?= Lang::e('sec.basis.top') ?></option>
        </select>
        <button type="button" class="btn-line btn-xs-cc cv-toggle" data-sec-measure aria-pressed="false" title="<?= Lang::e('sec.measure.title') ?>"><?= Lang::e('sec.measure') ?></button>
        <button type="button" class="btn-line btn-sm-cc" data-sec-fit title="<?= Lang::e('sec.fit.title') ?>"><?= Lang::e('sec.fit') ?></button>
        <button type="button" class="btn-line btn-sm-cc" data-sec-csv title="<?= Lang::e('sec.csv.title') ?>"><?= Lang::e('sec.csv') ?></button>
        <span class="cv-note cv-prof-read" data-sec-read></span>
        <button type="button" class="cv-x" data-sec-close aria-label="<?= Lang::e('sec.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-prof-canvas">
        <canvas class="cv-canvas" data-sec tabindex="0" aria-label="<?= Lang::e('sec.canvas') ?>"></canvas>
      </div>
    </div>
  </section>

  <aside class="cv-panel cv-right" aria-label="<?= Lang::e('ui.props') ?>">
    <?php /* an assistant is connected (0.4 X.12, AGENTS-SPEC §7): civilcraft.js fills and shows it; never over the plan */ ?>
    <div class="cv-assist-banner" role="status" data-assist-banner hidden><p></p><button type="button" class="btn-line btn-sm-cc" data-assist-disconnect><?= Lang::e('assist.disconnect') ?></button></div>
    <section class="cv-sec">
      <h2 class="cv-h" data-props-h><?= Lang::e('ui.props.project') ?></h2>
      <div data-props></div>
    </section>
  </aside>

  <footer class="cv-status" aria-label="<?= Lang::e('ui.status') ?>">
    <output class="cv-coords" data-coords><?= Lang::e('ui.status.coords') ?></output>
    <output class="cv-latlon" data-latlon title="<?= Lang::e('ui.status.latlon') ?>" hidden></output><?php /* GIS: gis-crs-ui.js */ ?>
    <output class="cv-elev" data-elev></output>
    <output class="cv-staoff" data-staoff></output>
    <span class="cv-status-msg" data-status role="status" aria-live="polite"></span>
  </footer>

  <dialog class="cv-dialog" data-import aria-labelledby="cv-import-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-import-h"><?= Lang::e('ui.imp.h') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <div class="cv-props">
          <span class="k"><?= Lang::e('ui.imp.file') ?></span><span class="v" data-imp-file></span>
          <label for="cv-imp-format"><?= Lang::e('ui.imp.columns') ?></label>
          <select id="cv-imp-format" class="cv-select" data-imp-format>
            <option value="auto"><?= Lang::e('ui.imp.detect') ?></option>
            <option value="PNEZD"><?= Lang::e('ui.imp.pnezd') ?></option>
            <option value="PENZD"><?= Lang::e('ui.imp.penzd') ?></option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="PNEZ">PNEZ</option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="PENZ">PENZ</option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="NEZD">NEZD</option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="ENZD">ENZD</option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="NEZ">NEZ</option>
            <?php /* i18n-ignore: a column-order code */ ?><option value="ENZ">ENZ</option>
          </select>
          <label for="cv-imp-second" data-imp-second-label hidden><?= Lang::e('ui.imp.second') ?></label>
          <select id="cv-imp-second" class="cv-select" data-imp-second hidden aria-describedby="cv-imp-second-note"></select>
          <label for="cv-imp-unit" data-imp-unit-label hidden><?= Lang::e('ui.imp.unit') ?></label>
          <select id="cv-imp-unit" class="cv-select" data-imp-unit hidden>
            <option value="m"><?= Lang::e('ui.imp.unit.m') ?></option>
            <option value="usft"><?= Lang::e('ui.imp.unit.usft') ?></option>
            <option value="ft"><?= Lang::e('ui.imp.unit.ft') ?></option>
          </select>
        </div>
        <p class="cv-note" id="cv-imp-second-note" data-imp-second-note hidden><?= Lang::e('ui.imp.second.note') ?></p>
        <p class="cv-note" data-imp-summary></p>
        <div class="cv-imp-preview" data-imp-preview></div>
        <div data-imp-bad></div>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
        <button type="button" class="btn-plot btn-sm-cc" data-imp-ok><?= Lang::e('ui.imp.ok') ?></button>
      </div>
    </form>
  </dialog>

  <?php /* owner 2026-12-12: Save as…: one place to choose the format; each choice runs the command that format already had */ ?>
  <dialog class="cv-dialog" data-saveas aria-labelledby="cv-saveas-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-saveas-h"><?= Lang::e('ui.saveas.h2') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <p class="cv-note"><?= Lang::e('ui.saveas.note') ?></p>
        <ul class="cv-saveas" style="list-style:none;margin:0;padding:0;display:grid;gap:.375rem">
          <?php foreach ([['save', 'save', 'native'], ['save-older', 'clock-history', 'older'], ['landxml', 'filetype-xml', 'landxml'], ['dwg', 'file-earmark-ruled', 'dwg'], ['pdf', 'printer', 'pdf'], ['ifc', 'boxes', 'ifc'], ['machine', 'truck-flatbed', 'machine']] as [$__c, $__i, $__k]) { ?>
          <li><button type="button" class="btn-line btn-sm-cc" style="width:100%;text-align:left" data-cmd="<?= $__c ?>" data-saveas-opt><i class="bi bi-<?= $__i ?>" aria-hidden="true"></i> <strong><?= Lang::e('ui.saveas.' . $__k) ?></strong> <span class="cv-note"><?= Lang::e('ui.saveas.' . $__k . '.d') ?></span></button></li>
          <?php } ?>
        </ul>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
      </div>
    </form>
  </dialog>

  <dialog class="cv-dialog" data-dwg aria-labelledby="cv-dwg-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-dwg-h"><?= Lang::e('ui.dwg.h2') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <div class="cv-props">
          <label for="cv-dwg-format"><?= Lang::e('ui.dwg.format') ?></label>
          <select id="cv-dwg-format" class="cv-select" data-dwg-format>
            <option value="AC1015"><?= Lang::e('ui.dwg.2000') ?></option>
            <option value="AC1018">2004</option>
            <option value="AC1021">2007</option>
            <option value="AC1024">2010</option>
            <option value="AC1027">2013</option>
            <option value="AC1032"><?= Lang::e('ui.dwg.2018') ?></option>
            <option value="DXF"><?= Lang::e('ui.dwg.dxf') ?></option>
          </select>
        </div>
        <p class="cv-note"><?= Lang::e('ui.dwg.note2') ?></p>
        <label class="cv-check" data-dwg-map-row hidden><input type="checkbox" data-dwg-map checked> <?= Lang::e('map.out.dwg') ?></label>
        <label class="cv-check" title="<?= Lang::e('ui.out.cons.title') ?>"><input type="checkbox" data-include-cons> <?= Lang::e('ui.out.cons') ?></label>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
        <button type="button" class="btn-plot btn-sm-cc" data-dwg-go><?= Lang::e('ui.dwg.go2') ?></button>
        <?php /* the DXF export's own command (registry export.dxf, keys people bound): clicked by the shell, never shown */ ?><button type="button" hidden data-cmd="dxf" aria-label="<?= Lang::e('ui.tb.dxf.title') ?>"></button>
      </div>
    </form>
  </dialog>

  <?php /* 0.7.1 71.24: Export › IFC (ifc-civil-ui.js fills the summary, the losses and the notes) */ ?>
  <dialog class="cv-dialog" data-ifc aria-labelledby="cv-ifc-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-ifc-h"><?= Lang::e('ifc.h') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <div class="cv-props">
          <label for="cv-ifc-schema"><?= Lang::e('ifc.schema') ?></label>
          <select id="cv-ifc-schema" class="cv-select" data-ifc-schema>
            <option value="IFC4X3_ADD2"><?= Lang::e('ifc.s.43') ?></option>
            <option value="IFC4"><?= Lang::e('ifc.s.4') ?></option>
            <option value="IFC2X3"><?= Lang::e('ifc.s.2x3') ?></option>
          </select>
        </div>
        <p class="cv-note" data-ifc-summary></p>
        <p class="cv-note"><strong><?= Lang::e('ifc.loses') ?></strong></p>
        <ul class="cv-note" data-ifc-losses></ul>
        <div data-ifc-notes></div>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-ifc-ids title="<?= Lang::e('ids.menu.title') ?>"><?= Lang::e('ids.menu') ?></button><?php /* 0.7.1 71.25: ids-ui.js */ ?>
        <button type="button" class="btn-line btn-sm-cc" data-ifc-open><?= Lang::e('ifc.open') ?></button>
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
        <button type="button" class="btn-plot btn-sm-cc" data-ifc-go><?= Lang::e('ifc.go') ?></button>
      </div>
    </form>
  </dialog>

  <?php /* 0.7.1 71.24: opening an .ifc file (ifc-civil-ui.js) */ ?>
  <dialog class="cv-dialog" data-ifc-in aria-labelledby="cv-ifc-in-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-ifc-in-h"><?= Lang::e('ifc.in.h') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <div class="cv-props">
          <span class="k"><?= Lang::e('ui.imp.file') ?></span><span class="v" data-ifc-in-file></span>
          <label for="cv-ifc-in-eg"><?= Lang::e('ifc.in.eg') ?></label>
          <select id="cv-ifc-in-eg" class="cv-select" data-ifc-in-eg></select>
        </div>
        <p class="cv-note" data-ifc-in-found></p>
        <label class="cv-check"><input type="checkbox" data-ifc-in-refs checked> <?= Lang::e('ifc.in.refs') ?></label>
        <p class="cv-note"><?= Lang::e('ifc.in.refs.note') ?></p>
        <ul class="cv-note" data-ifc-in-notes></ul>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
        <button type="button" class="btn-plot btn-sm-cc" data-ifc-in-ok><?= Lang::e('ifc.in.ok') ?></button>
      </div>
    </form>
  </dialog>

  <dialog class="cv-dialog" data-plot aria-labelledby="cv-plot-h">
    <form method="dialog" class="cv-dlg">
      <div class="cv-dlg-head">
        <h2 class="cv-h" id="cv-plot-h"><?= Lang::e('ui.plot.h') ?></h2>
        <button type="button" class="cv-x" data-close aria-label="<?= Lang::e('ui.close') ?>"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="cv-dlg-body">
        <div class="cv-props">
          <label for="cv-plot-area"><?= Lang::e('ui.plot.area') ?></label>
          <select id="cv-plot-area" class="cv-select" data-plot-area>
            <option value="all"><?= Lang::e('ui.plot.all') ?></option>
            <option value="view"><?= Lang::e('ui.plot.view') ?></option>
          </select>
          <label for="cv-plot-paper"><?= Lang::e('ui.plot.paper') ?></label>
          <select id="cv-plot-paper" class="cv-select" data-plot-paper></select>
          <label for="cv-plot-scale"><?= Lang::e('ui.plot.scale') ?></label>
          <select id="cv-plot-scale" class="cv-select" data-plot-scale></select>
          <label for="cv-plot-ink"><?= Lang::e('ui.plot.ink') ?></label>
          <select id="cv-plot-ink" class="cv-select" data-plot-ink>
            <option value="color"><?= Lang::e('ui.plot.color') ?></option>
            <option value="mono"><?= Lang::e('ui.plot.mono') ?></option>
          </select>
        </div>
        <label class="cv-check" data-plot-map-row hidden><input type="checkbox" data-plot-map checked> <?= Lang::e('map.out.pdf') ?></label>
        <label class="cv-check" title="<?= Lang::e('ui.out.cons.title') ?>"><input type="checkbox" data-include-cons> <?= Lang::e('ui.out.cons') ?></label>
        <p class="cv-note" data-plot-info></p>
      </div>
      <div class="cv-dlg-foot">
        <button type="button" class="btn-line btn-sm-cc" data-close><?= Lang::e('ui.cancel') ?></button>
        <button type="button" class="btn-plot btn-sm-cc" data-plot-go><?= Lang::e('ui.plot.go') ?></button>
      </div>
    </form>
  </dialog>
</main>

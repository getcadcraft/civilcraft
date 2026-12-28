/* SPDX-License-Identifier: Apache-2.0 */
/**
 * command-ui.js: civilcraft.js's 1 bindings for this topic, moved out of init() unchanged (0.11 PERF.71 round two, perf-finish-11 r2 civil-detail; no behaviour change).
 * mountCommand(ctx) is called once by init(); ctx carries what the closure shared with this code: values by name, and
 * accessors for the variables init() assigns (read and written as ctx.<name>, exactly as the closure's own variable was).
 */
import { Project } from './project.js';
import { newProjectUnits } from './units.js';
import { t } from './i18n.js';

export function mountCommand(ctx) {
  const { ST, ui, view, secUi, deleteSelected, copyPoints, pasteFromButton, duplicatePoints, selectAll, selectNone, gisLoad, refresh, rebind, showProfile, setTool, say, openHostFiles, ifcUi, confirmDiscard, is3D, show3D } = ctx;

  async function command(c) {
    switch (c) {
      case 'new': case 'close': if (await confirmDiscard()) { ST.project = new Project(); ST.project.state.units = newProjectUnits(); ST.projectTarget = null; rebind(); ST.sel = null; ST.selPvi = -1; ST.lastReport = null; refresh(); view.fit(null); say(t(c === 'close' ? 'cv.close.done' : 'cv.new.done')); window.dispatchEvent(new CustomEvent('cc-doc-new')); } break;   // 0.12 DI.1: the new drawing starts today, by the signed-in person; 0.12 FX.666 (m-1711): Close is the same, back to an empty project (asks about unsaved changes)
      // MW.670: the plain input gives Recent files nothing to reopen. In the browser the picker offers the types that input takes
      // (pictures, world files and shapefile parts too); the desktop dialog keeps its own list.
      case 'open': if (ctx.fileHost.caps.recentReopen) await openHostFiles(await ctx.fileHost.openFile({ types: ctx.fileHost.kind === 'desktop' ? ctx.OPEN_TYPES : [{ description: ctx.OPEN_TYPES[0].description, extensions: ui.file.accept.split(',') }], multiple: true })); else ui.file.click(); break;
      case 'save': await ctx.saveProject(); break;
      case 'save-as': ui.saveas?.showModal(); break;   // owner 2026-12-12: the format list; its choices are the commands below
      case 'save-older': ctx.saveOlder(); break;   // 0.11 DC.27 (a choice in Save as…)
      case 'landxml': ctx.exportLandXml(); break;
      case 'dxf': ctx.exportDxf(); break;
      case 'machine': ctx.machineOut(); break;   // MW.1324
      case 'dwg': ctx.dwgDialog(); break;
      case 'pdf': ctx.plotDialog(); break;
      case 'ifc': (await ifcUi())?.exportDialog(); break;   // 0.7.1 71.24
      case 'select': setTool('select'); break;
      case 'measure': setTool(ST.tool === 'measure' ? 'select' : 'measure'); break;   // 0.7 PL.10
      case 'alignment': case 'pad': case 'breakline': case 'boundary': case 'pipe': case 'feature': case 'mass': if (is3D()) await show3D(false); setTool(ST.tool === c ? 'select' : c); break;
      case 'profile': showProfile(ui.profPanel.hidden); break;
      case 'sections': secUi.toggle(); break;   // 0.4 V13
      case 'grades': {   // 0.5 WL.21: the grade and elevation overlay (screen only), from E or Display
        const on = !ST.project.state.display.gradeOverlay;
        ST.project.setDisplay('gradeOverlay', on);
        say(t(on ? ((ST.project.state.features || []).length ? 'fl.grades.on' : 'fl.grades.none') : 'fl.grades.off'));
        break;
      }
      case 'undo': { const l = ST.project.undo(); say(l ? t('cv.undo.done', { what: l }) : t('cv.undo.none')); break; }
      case 'redo': { const l = ST.project.redo(); say(l ? t('cv.redo.done', { what: l }) : t('cv.redo.none')); break; }
      case 'delete': deleteSelected(); break;
      case 'copy': copyPoints(false); break;
      case 'cut': copyPoints(true); break;
      case 'paste': await pasteFromButton(false); break;
      case 'paste-in-place': await pasteFromButton(true); break;
      case 'duplicate': duplicatePoints(); break;
      case 'parcel-row': if (is3D()) await show3D(false); ctx.pcUi.openRow(); break;   // MW.836: a parcel along an alignment (parcels-ui.js)
      case 'select-all': selectAll(); break;
      case 'select-none': selectNone(); break;
      case 'my-objects': ctx.myObjects().open(); break;   // 0.13 PO.3
      case 'fit': if (is3D()) ctx.view3d.view.fit(); else ctx.fitAll(); break;
      case 'view3d': await show3D(!is3D()); break;
      case 'render': await show3D(true); await ctx.view3d?.openRender(); break;   // Render a picture (render-civil.js)
      default:
        if (c.startsWith('dw-')) { if (is3D()) await show3D(false); ctx.dwUi.command(c); break; }   // 0.14 FX.958: the Drawing tab
        if (ctx.ptUi.command(c)) { if (is3D()) await show3D(false); break; }   // 0.15 MW.835: table-parcels, table-courses, table-points
        if (ctx.cgUi.command(c)) { if (is3D()) await show3D(false); break; }   // coord-grid
        if (ctx.dpUi.command(c) || ctx.pgUi.command(c)) break;   // 0.12 CV.7 / CV.8: design-point, point-groups
        if (ctx.sfUi.command(c) || ctx.soUi.command(c) || ctx.cpUi.command(c) || ctx.svUi.command(c) || ctx.ofUi.command(c)) break;   // 0.13.1 s-2582 / s-2578: edit-boundary, sf-*, station-offset; MW.284: surface-volume
        if (ctx.lsUi.command(c)) { refresh(); break; }   // 0.7 LD: landscape, ls-*
        if (ctx.plUi.command(c)) { refresh(); break; }   // 0.7 PL: powerlines, pl-*
        if (ctx.wmUi.command(c) || ctx.issUi.command(c) || ctx.utUi.command(c) || ctx.pkUi.command(c) || ctx.fcUi.command(c) || ctx.ecUi.command(c)) break;   // 0.8 LC.16: water
        if (ctx.mtUi.command(c) || ctx.syUi.command(c) || ctx.xfUi.command(c)) break;   // 0.12 SU.2032: measure-3d, measure-sta, label-soe, label-point, label-slope, labels
        if (ctx.geoUi.command(c)) break;   // 0.8 round 2 (civil-geo_PART_2): geo-soil, geo-road, geo-survey, geo-mine, geo-link, geo-rail
        if (ctx.moUi.command(c)) break;   // 0.8 EG.58 (civil_PART_3): mass-options
        if (ctx.solarUi.command(c)) break;   // 0.8 EG.15 (civil_PART_3): solar
        if (ctx.abUi.command(c)) break;   // MW.866: asbuilt
        if (ctx.esUi.command(c)) break;   // s-3037: element-styles
        if (ctx.egUi.command(c)) break;   // 0.8 round 2: eg-rain, eg-earthwork, eg-route, eg-site, eg-pond, eg-progress
        if (ctx.rvUi.command(c)) { refresh(); break; }   // 0.8 SU.957: river, river-xs, river-results
        if (ctx.pfUi.command(c)) { refresh(); break; }   // 0.8 SU.914: free-section, ramp
        if (ctx.gdUi.command(c)) break;   // 0.8 SU.911: ground-contours
        if (ctx.tpUi.command(c)) break;
        if (ctx.coUi.command(c)) break;   // 0.13 FX.780: corridors (the Corridors panel, corridors-ui.js)
        if (ctx.ixUi.command(c)) break;   // s-3311: intersection-corridors, curve-return (intersection-ui.js)
        if (ctx.oaUi.command(c)) break;   // 0.13 WB.11: offset-alignment (the Offset alignment panel, offset-alignment-ui.js)
        if (ctx.alflUi.command(c)) break;   // MW.172: alignment-from-line (alignment-from-line-ui.js)
        if (ctx.slUi.command(c)) break;   // 0.13 FX.803: sample-lines (the Sample lines panel, samples-ui.js)
        if (ctx.fqUi.command(c)) break;   // s-3311: fl-boundary, fl-quickft (feature-quick-ui.js)
        if (ctx.fltUi.command(c)) break;   // 0.13 FX.802: fl-trim, fl-extend, fl-break, fl-join, fl-reverse, fl-terrain, fl-group, fl-offset, fl-slope, fl-long, fl-team
        if (ctx.fgUi.command(c)) break;   // 0.13 FX.777: feature-groups (the Feature groups dialog, feature-groups-ui.js)
        if (ctx.tnUi.command(c)) break;   // 0.12 SU.2115: terrains (the Terrains explorer, terrains-ui.js)
        if (ctx.mgUi.command(c)) break;   // 0.12 #2167: surface-merge   // 0.9 SU.1110 + WB.6: corridor-templates, terrain-templates
        if (ctx.msUi.command(c)) break;   // 0.7 LC.1: mass
        if (ctx.GIS_CMDS.has(c) || ctx.gisReg.commands.has(c)) { try { await gisLoad(); } catch { break; } await ctx.gisReg.commands.get(c)?.(); }
        break;
    }
  }

  return { command };
}

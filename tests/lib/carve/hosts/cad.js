/* SPDX-License-Identifier: Apache-2.0 */
/**
 * hosts/cad.js — the CadCraft adapter of the Router carving add-on (copied to cadcraft/dev/addons/carving/host.js by tools/carve/sync.mjs).
 * 0.9 SU.886, session `carve-09`. The add-on's engine (lib/) and panel (main.js) know nothing of CadCraft; this file is all that does.
 *
 *   detect(api, { t }) → the host, or null when the api has no drawing to read and write (no api.doc.change)
 *   host.id = 'cad'
 *   host.shapes({ selection, layers }) → { closed: [{ layer, pts: [[x, y]] }], open: [...], layers: [{ name, closed, open }], skipped: { kind: n }, mmPer }
 *       the drawing as CadCraft's Laser reads it (laser-cad.js drawingInput: lines, arcs, circles, polylines with bulges, ellipses, splines and hatch
 *       loops, blocks expanded, layers that show), in millimetres, arcs flattened to chords no further than 0.01 mm from the arc; `selection` = only
 *       what is selected; `layers` = a Set of layer names or null for all
 *   host.draw(ops, { origin, relief }) → { n } the toolpaths as polylines on layers CARVE-… (one undo step; redrawing replaces them), host.erase(), host.count()
 *       MW.96: `relief` = { id, record } keeps the lines as that relief: every line carries { v, relief: id } through api.data and the first and last line of each
 *       operation the whole record; only the lines of that id are replaced. Without `relief`, only the lines that belong to no relief are replaced (and erase() takes only those).
 *   host.kept() → [{ relief, name, settings, pic, n }]   host.eraseRelief(id) → n lines   host.reliefOfSelection() → id | null
 *   host.has3d() → bool    host.mesh({ picked }) → Promise<{ format: 'drawing', n, pos: Float64Array(9n) } | null>   MW.639: the open drawing's 3D solids as triangles (api.solids.mesh)
 *   host.units() → millimetres in one drawing unit    host.selectionSize()
 *   host.start(app) → adds the commands CARVE, CARVEDRAW, CARVEGCODE (the panel's actions without the panel)
 */
import { drawingInput } from '../../laser-cad.js';
import { flattenBulges } from './lib/geom.js';
import { cleanKept, markOf } from './lib/kept.js';

export const LAYERS = { 'CARVE-CLEAR': { color: 5, lineweight: 0.25 }, 'CARVE-VCARVE': { color: 1, lineweight: 0.25 }, 'CARVE-ENGRAVE': { color: 2, lineweight: 0.25 }, 'CARVE-ROUGH': { color: 8, lineweight: 0.13 }, 'CARVE-FINISH': { color: 3, lineweight: 0.13 } };
const LAYER_OF = { clear: 'CARVE-CLEAR', vcarve: 'CARVE-VCARVE', engrave: 'CARVE-ENGRAVE', rough: 'CARVE-ROUGH', finish: 'CARVE-FINISH' };

export function detect(api, { t }) {
  if (!api || !api.doc || typeof api.doc.change !== 'function' || !api.data || typeof api.data.set !== 'function') return null;
  const doc = () => api.doc;
  const carve = (d) => [...d.model.values()].filter((e) => String(e.layer).startsWith('CARVE-'));   // by layer: it survives undo, redo, DXF and DWG
  const reliefOf = (e) => { try { const v = api.data.get(e); return v && typeof v.relief === 'string' ? v.relief : null; } catch { return null; } };
  const mine = (d) => carve(d).filter((e) => !reliefOf(e));   // MW.96: the lines that belong to no relief
  const per = () => { const d = doc(); const u = d.meta && d.meta.units; const i = { '': 1, inches: 25.4, feet: 304.8, millimeters: 1, centimeters: 10, meters: 1000, yards: 914.4 }; return i[String(u || '')] ?? 1; };
  const host = {
    id: 'cad',
    units: () => per(),
    selectionSize: () => (api.selection ? api.selection().length : 0),
    shapes({ selection = false, layers = null, ids = null } = {}) {
      const d = doc();
      const only = ids ? new Set(ids.map(Number)) : selection ? new Set((api.selection ? api.selection() : []).map(Number)) : null;   // MW.506: ids = the shapes a cut was made for
      const inp = drawingInput(d, { only: only && only.size ? only : null, tol: 0.01 });
      const out = { closed: [], open: [], layers: [], skipped: inp.skipped || {}, mmPer: inp.mmPer };
      for (const s of inp.shapes) {
        if (String(s.layer).startsWith('CARVE-')) continue;   // our own toolpaths are not shapes to carve
        let row = out.layers.find((l) => l.name === s.layer);
        if (!row) out.layers.push((row = { name: s.layer, closed: 0, open: 0 }));
        row[s.closed ? 'closed' : 'open'] += s.loops.length;
        if (layers && !layers.has(s.layer)) continue;
        for (const l of s.loops) (s.closed ? out.closed : out.open).push({ layer: s.layer, pts: flattenBulges(l, s.closed, 0.01) });
      }
      return out;
    },
    /** MW.639: does the drawing have 3D solids to read (the 3D tab's, or another program's)? */
    has3d: () => { const d = doc(); try { return !!(d.model3d && !d.model3d.empty) || !!(d.solids && d.solids.length); } catch { return false; } },
    /** MW.639: the 3D solids as a model the depth map takes: { format: 'drawing', n, pos: Float64Array(9n) } in drawing units; { picked: true } = those picked on the 3D tab. */
    async mesh({ picked = false } = {}) {
      if (!api.solids || typeof api.solids.mesh !== 'function') return null;
      const r = await api.solids.mesh({ picked });
      const pos = Float64Array.from(r.positions);
      return { format: 'drawing', n: r.count, pos, picked: r.picked };
    },
    count: () => mine(doc()).length,
    erase() {
      const d = doc(); let n = 0;
      d.change(t('cad.erase.label'), () => { for (const e of mine(d)) { d.remove(e.id); n++; } });
      return n;
    },
    kept() { return cleanKept(carve(doc()).map((e) => { try { return api.data.get(e); } catch { return null; } })); },
    eraseRelief(id) {
      const d = doc(); let n = 0;
      d.change(t('cad.erase.label'), () => { for (const e of carve(d)) if (reliefOf(e) === id) { d.remove(e.id); n++; } });
      return n;
    },
    reliefOfSelection() {
      const d = doc(), have = new Set(host.kept().map((k) => k.relief));
      for (const id of api.selection ? api.selection() : []) { const e = d.model.get(Number(id)) || d.model.get(id); const r = e && String(e.layer).startsWith('CARVE-') ? reliefOf(e) : null; if (r && have.has(r)) return r; }
      return null;
    },
    draw(ops, { origin = [0, 0], relief = null } = {}) {
      const d = doc(), f = 1 / per();
      for (const [name, l] of Object.entries(LAYERS)) if (!d.layers.has(name)) d.addLayer({ name, ...l });
      let n = 0;
      d.change(t('cad.draw.label'), () => {
        for (const e of relief ? carve(d).filter((x) => reliefOf(x) === relief.id) : mine(d)) d.remove(e.id);
        for (const op of ops) {
          const layer = LAYER_OF[op.id] || 'CARVE-VCARVE';
          const paths = op.paths.filter((p) => p.length >= 2);
          paths.forEach((p, i) => {
            let ent = { type: 'poly', layer, closed: false, pts: p.map((q) => ({ x: (q[0] + origin[0]) * f, y: (q[1] + origin[1]) * f })) };
            if (relief) ent = api.data.set(ent, i === 0 || i === paths.length - 1 ? relief.record : markOf(relief.id));
            d.add(ent); n++;
          });
        }
      });
      return { n };
    },
    /** MW.506: a job of several cuts in one undo step: groups = [{ ops, relief: { id, record } }]; every line of jobId (ids <jobId>.<n>) goes, then the groups are drawn. */
    drawCuts(groups, jobId) {
      const d = doc(), f = 1 / per(), mineJob = (x) => { const r = reliefOf(x); return !!r && r.startsWith(jobId + '.'); };
      for (const [name, l] of Object.entries(LAYERS)) if (!d.layers.has(name)) d.addLayer({ name, ...l });
      let n = 0;
      d.change(t('cad.draw.label'), () => {
        for (const e of carve(d).filter(mineJob)) d.remove(e.id);
        for (const { ops, relief } of groups) {
          const all = [];
          for (const op of ops) for (const p of op.paths.filter((q) => q.length >= 2)) all.push([LAYER_OF[op.id] || 'CARVE-VCARVE', p]);
          all.forEach(([layer, p], i) => {
            let ent = { type: 'poly', layer, closed: false, pts: p.map((q) => ({ x: q[0] * f, y: q[1] * f })) };
            ent = api.data.set(ent, i === 0 || i === all.length - 1 ? relief.record : markOf(relief.id));
            d.add(ent); n++;
          });
        }
      });
      return { n };
    },
    start(app) {
      const say = (s) => { try { api.print(s); } catch { /* no history */ } };
      api.commands.add('CARVE', [], async () => { const r = app.run(); say(r.ok ? t(r.summary.tiles ? 'cmd.carve.tiles' : 'cmd.carve.done', r.summary) : r.message); }, { help: () => t('cmd.carve.help') });
      api.commands.add('CARVEDRAW', [], async () => { const r = app.run(); if (!r.ok) { say(r.message); return; } const dr = app.draw(); say(t('cad.draw.done', { n: dr.n })); }, { help: () => t('cmd.carvedraw.help') });
      api.commands.add('CARVEGCODE', [], async () => { const r = app.run(); if (!r.ok) { say(r.message); return; } app.download(); say(t(r.summary.tiles ? 'cmd.gcode.tiles' : 'cmd.gcode.done', r.summary)); }, { help: () => t('cmd.carvegcode.help') });
    },
  };
  return host;
}

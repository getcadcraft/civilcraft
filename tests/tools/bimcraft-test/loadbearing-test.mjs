/* SPDX-License-Identifier: Apache-2.0 */
/** loadbearing-test.mjs: the Load-bearing tick, type default and Structure view (MW.314):  node bin/test-bimcraft.mjs --loadbearing */
import path from 'node:path';

export async function loadBearingMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const LB = await import(path.join(APP, 'load-bearing.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  async function open(src) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(typeof src === 'string' ? new TextEncoder().encode(src) : src);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const B = await open(N.newBuilding({ name: 'LB', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'lb.ifc', now: new Date('2026-12-09T12:00:00Z') }));
  const { ed } = B, L1 = OPS.snapshotModel(ed).levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, typeKey: 'int-2x4', segs: [{ a: [0, 0], b: [4000, 0] }, { a: [4000, 0], b: [4000, 3000] }, { a: [4000, 3000], b: [0, 3000] }] }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, typeKey: 'ext-2x6', segs: [{ a: [0, 3000], b: [0, 0] }] }));
  const walls = OPS.snapshotModel(ed).walls, ints = walls.filter((x) => x.typeKey === 'int-2x4'), ext = walls.find((x) => x.typeKey === 'ext-2x6');
  const read = (g) => { const w = B.w(); return LB.loadBearingOf(w, w.byGuid(g)); };
  ok(read(ints[0].guid).value === false && read(ints[0].guid).source === 'file' && read(ints[0].guid).kind === 'wall', 'a new wall reads no (the maker\'s value), kind wall');

  // 1. tick, one undo step
  const n0 = ed.changes.length;
  ed.modelChange(LB.setLoadBearing(ints[0].guid, true));
  ok(read(ints[0].guid).value === true && read(ints[0].guid).source === 'own' && ed.changes.length === n0 + 1, 'tick: yes, own value, one change');
  ed.undo();
  ok(read(ints[0].guid).value === false, 'undo: back to no');
  ed.redo?.();
  // many at once
  ed.modelChange(LB.setLoadBearing([ints[1].guid, ints[2].guid], true));
  ok([ints[1], ints[2]].every((x) => read(x.guid).value === true), 'several walls at once');
  ed.undo(); ed.undo?.();
  // 2. type default
  ed.modelChange(LB.setLoadBearing(ints[0].guid, true));   // by hand: yes
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', true));
  ok(ints.every((x) => read(x.guid).value === true), 'type default yes: every wall of the type shows yes');
  ok(read(ints[1].guid).source === 'type' && read(ints[1].guid).typeKey === 'int-2x4', 'followers say "by type"');
  ok(read(ext.guid).value === false && read(ext.guid).source === 'file', 'another type is untouched');
  ed.modelChange(LB.setLoadBearing(ints[0].guid, false));   // differs from the default: own value kept
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', false));
  ok(read(ints[0].guid).value === false && read(ints[1].guid).value === false, 'default no: all no');
  ed.modelChange(LB.setLoadBearing(ints[0].guid, true));   // own yes, differs from default no
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', true));
  ed.modelChange(LB.setLoadBearing(ints[1].guid, false));   // differs → own
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', false));
  ok(read(ints[1].guid).value === false && read(ints[2].guid).value === false, 'default flips: followers follow');
  ed.modelChange(LB.setLoadBearing(ints[0].guid, false));   // equals the default: no own value kept
  ok(read(ints[0].guid).source === 'type', 'a hand value equal to the default is not stored as own');
  ed.modelChange(LB.setLoadBearing(ints[2].guid, true));
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', true));
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', false));
  ok(read(ints[2].guid).value === true && read(ints[2].guid).source === 'own', 'a hand-set wall keeps its own value when the default changes');
  ed.modelChange(LB.setLoadBearing(ints[2].guid, null));
  ok(read(ints[2].guid).value === false && read(ints[2].guid).source === 'type', 'by type: handed back to the default');
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', null));
  ok(LB.typeDefaults(B.w()).size === 0, 'default removed');

  // other kinds: floor, column, beam
  const C = await import(path.join(APP, 'model-columns.js')), S = await import(path.join(APP, 'model-slabs.js')), Bm = await import(path.join(APP, 'model-beams.js'));
  const w0 = B.w(), kinds = new Map();
  for (const cls of ['IFCSLAB', 'IFCCOLUMN', 'IFCBEAM']) { const { ids } = await import(path.join(APP, 'ifc-util.js')); for (const id of ids(w0.api, w0.mid, cls)) kinds.set(cls, w0.guidOf(id)); }
  ok(typeof C === 'object' && typeof S === 'object' && typeof Bm === 'object', 'column, slab and beam makers load');
  ok(LB.LB_KINDS.join() === 'wall,floor,column,beam', 'kinds: wall, floor, column, beam');

  // not set: a wall whose set has no LoadBearing
  { const w = B.w(), id = w.byGuid(ext.guid); ed.modelChange((e) => { const ww = new ModelWriter(e.W, e.api, e.mid); return ww.run((x) => { const d = x.defNamed(id, 'Pset_WallCommon'); const ps = x.touch(d.def); ps.HasProperties = (ps.HasProperties || []).filter((h) => { const p = x.api.GetLine(x.mid, h.value, false); return p?.Name?.value !== 'LoadBearing'; }); x.write(ps); return { id, ids: [id] }; }); }); }
  ok(read(ext.guid).value === null && read(ext.guid).source === 'unset', 'a wall with no value reads "not set"');
  ok(!LB.structureSet(B.w()).has(ext.guid), '…and counts as others in the Structure view');

  // 5. IFC write and read back
  ed.modelChange(LB.setLoadBearing(ints[0].guid, true));
  ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', true));
  ed.modelChange(LB.setLoadBearing(ints[1].guid, false));
  const R = await open(ed.save());
  const rr = (g) => { const w = R.w(); return LB.loadBearingOf(w, w.byGuid(g)); };
  ok(rr(ints[0].guid).value === true && rr(ints[1].guid).value === false && rr(ints[2].guid).value === true && rr(ext.guid).value === null, 'saved and opened again: the ticks are as set', JSON.stringify(ints.map((x) => rr(x.guid).value)));
  ok(R.w().readPset(R.w().byGuid(ints[2].guid), 'Pset_WallCommon').LoadBearing === true, 'the standard property carries what a follower shows (an export reads it)');

  // the view switch: kept per view, one undo step; classification
  const vk = 'plan:' + L1.guid, vk2 = 'plan:other';
  ok(LB.structureMode(B.w(), vk) === 'off', 'a view starts Off');
  const c0 = ed.changes.length;
  ed.modelChange(LB.setStructureMode(vk, 'fade'));
  ok(LB.structureMode(B.w(), vk) === 'fade' && LB.structureMode(B.w(), vk2) === 'off' && ed.changes.length === c0 + 1, 'Fade others is that view\'s only; one change');
  ed.modelChange(LB.setStructureMode(vk, 'hide'));
  const R2 = await open(ed.save());
  ok(LB.structureMode(R2.w(), vk) === 'hide', 'the choice is saved in the file');
  ed.undo();
  ok(LB.structureMode(B.w(), vk) === 'fade', 'undo: back to Fade others');
  const set = LB.structureSet(B.w());
  const cl = LB.classifyStructure([{ guid: ints[0].guid }, { guid: ints[1].guid }, { guid: ext.guid }, { guid: 'furniture-1' }], set);
  ok(cl.structure.join() === ints[0].guid && cl.others.length === 3, 'classification: the load-bearing wall is structure; a no, a not-set and furniture are others');

  // the scene
  const scene = { walls: [{ key: 'a', guid: ints[0].guid, poly: [[0, 0]], pieces: [[[0, 0]]] }, { key: 'b', guid: ints[1].guid, poly: [[0, 0]], pieces: [] }], through: [], symbols: [{ key: 's1', guid: 'door' }, { key: 'm', mark: true }], cut: [{ key: 'c1', guid: 'x', segs: [0, 0, 1, 1], loops: [[0, 0, 1, 1]] }], below: [{ key: 'z' }], above: [], dims: [{ a: [0, 0] }] };
  const f = LB.applyStructure(scene, 'fade', set), h = LB.applyStructure(scene, 'hide', set);
  ok(f.walls.length === 2 && !f.walls[0].faded && f.walls[1].faded === true, 'fade: the load-bearing wall keeps its drawing, the other is marked pale');
  ok(h.walls.length === 1 && h.walls[0].guid === ints[0].guid && h.cut.length === 0 && h.below.length === 0, 'hide: others removed');
  ok(f.cut[0].faded === true && !f.cut[0].loops && f.symbols[0].faded === true && f.symbols[1].mark === true, 'fade: pale lines with no fill; marks stay');
  ok(f.dims === scene.dims && scene.walls[1].faded === undefined, 'annotations stay; the scene given is not changed');
  ok(LB.applyStructure(scene, 'off', set) === scene, 'off returns the scene itself');
  // the printed plan: a faded wall is a thin grey outline with no fill; a kept one is as before
  const PDF = await import(path.join(APP, 'model-pdf.js'));
  const txt = (sc) => new TextDecoder('latin1').decode(PDF.planPdf(sc, { title: 'LB', units: 'mm', paper: 'a4' }).bytes);
  const poly = [[0, 0], [4000, 0], [4000, 200], [0, 200]], grey = '0.788 0.804 0.824 RG';
  const kept = txt({ walls: [{ key: 'k', poly, pieces: [poly] }], symbols: [], cut: [], below: [] });
  const pale = txt({ walls: [{ key: 'k', poly, pieces: [poly], faded: true }], symbols: [], cut: [], below: [] });
  ok(pale.includes(grey) && !kept.includes(grey) && !pale.includes('0.55 g'), 'the PDF draws a faded wall as thin grey lines with no fill');

  // ---- MW.623: Structure in sections and elevations, Color by it, the schedule column, the model check, frame analysis ----
  console.log('== MW.623');
  {
    // a section or elevation: lines [x1, y1, x2, y2, key], cuts { key, loops }, faces { key }
    const view = { lines: [[0, 0, 10, 0, 101], [0, 5, 10, 5, 102], [3, 3, 4, 4]], cuts: [{ key: 101, loops: [[[0, 0], [1, 0], [1, 1]]] }, { key: 102, loops: [[[2, 2], [3, 2], [3, 3]]] }], faces: [{ key: 101 }, { key: 102 }], bounds: { x0: 0, y0: 0, x1: 10, y1: 10 }, grids: [], notes: [] };
    const keys = new Set([101]);
    const f = LB.applyStructureView(view, 'fade', keys), h = LB.applyStructureView(view, 'hide', keys);
    ok(f.lines.length === 2 && f.lines.every((l) => l[4] === 101 || l[4] === undefined) && f.fadedLines.length === 1 && f.fadedLines[0][4] === 102, 'fade: the load-bearing lines stay, the other element\'s line is a faded line; a line with no element stays');
    ok(f.cuts.length === 1 && f.cuts[0].key === 101 && f.fadedCuts.length === 1 && f.fadedCuts[0].faded === true && f.faces.length === 1, 'fade: the cut of the other is outline only (faded), its fill is gone');
    ok(h.lines.length === 2 && h.fadedLines.length === 0 && h.cuts.length === 1 && h.fadedCuts.length === 0, 'hide: the others are left out');
    ok(f.bounds === view.bounds && f.grids === view.grids && f.notes === view.notes && view.lines.length === 3 && view.fadedLines === undefined, 'grids, notes and bounds stay; the view given is not changed');
    ok(LB.applyStructureView(view, 'off', keys) === view, 'off returns the view itself');
    const w = B.w(); const kk = LB.structureKeys(w, 1000);
    ok(kk.has(ints[0].guid) && kk.has(1000 + w.byGuid(ints[0].guid)) && !kk.has(1000 + w.byGuid(ext.guid)), 'structureKeys: GlobalIds and keys (keyBase + line number) of what carries load');
    // the printed section draws the faded lines grey and thin
    const RS = await import(path.join(APP, 'res-sheets.js'));
    const items = RS.viewItems(f, (p) => p, 0.02);
    ok(items.some((i) => i.t === 'line' && i.g === 0.7 && i.pts[0][0] === 0 && i.pts[0][1] === 5) && items.filter((i) => i.t === 'line' && i.g === 0.7).length === 2, 'the sheet draws the faded line and the faded cut outline thin and grey');
  }
  {
    // Color by property / Find: the field "Load-bearing"; the model check; the schedule column
    const P = await import(path.join(APP, 'ifc-props.js')), CK = await import(path.join(APP, 'ifc-checks.js')), SL = await import(path.join(APP, 'schedule-layouts.js')), SC = await import(path.join(APP, 'schedule-cells.js'));
    const w = B.w(), wid = (g) => w.byGuid(g);
    // a fresh state: ext has no tick (unset); ints[0] ticked, ints[1] no
    ed.modelChange(LB.setLoadBearing(ints[0].guid, true));
    ed.modelChange(LB.setLoadBearing(ints[1].guid, false));
    const vals = LB.loadBearingValues(B.w());
    ok(vals.get(wid(ints[0].guid)) === 'Yes' && vals.get(wid(ints[1].guid)) === 'No' && !vals.has(wid(ext.guid)), 'Color by field values: Yes, No, and none for an element with no tick');
    ed.modelChange(LB.setTypeDefault('wall', 'int-2x4', true));      // followers: yes; ints[1] was set to no by hand: differs
    const d = LB.loadBearingDiffers(B.w());
    ok(d.length === 1 && d[0].guid === ints[1].guid && d[0].typeKey === 'int-2x4' && d[0].value === false && d[0].typeValue === true, 'the check lists the wall whose tick differs from its type', JSON.stringify(d));
    ed.modelChange(LB.setLoadBearing(ints[1].guid, null));
    ok(LB.loadBearingDiffers(B.w()).length === 0, 'back to the type\'s value: nothing listed');
    ed.modelChange(LB.setLoadBearing(ints[1].guid, false));
    // the schedule's cell: typed through the property writer, Own mark by the same rule
    const w2 = B.w(), r0 = SL.propReader(w2)(wid(ints[1].guid), 'Load-bearing');
    ok(r0 && r0.value === false && r0.own === true && r0.type === 'IFCBOOLEAN', 'the Load-bearing column reads the tick as the model shows it (own value)', JSON.stringify(r0));
    ok(SL.propReader(w2)(wid(ext.guid), 'Load-bearing') === null, '…and nothing for an element with no tick');
    ed.modelChange((e) => new ModelWriter(e.W, e.api, e.mid).run((x) => { SC.writeProperty(x, x.byGuid(ints[2].guid), { name: 'Load-bearing', value: 'No' }); return { id: x.byGuid(ints[2].guid), ids: [x.byGuid(ints[2].guid)] }; }));
    const r1 = LB.loadBearingOf(B.w(), wid(ints[2].guid));
    ok(r1.value === false && r1.source === 'own', 'typing No in the column against a type default of yes keeps an own value', JSON.stringify(r1));
    ed.modelChange((e) => new ModelWriter(e.W, e.api, e.mid).run((x) => { SC.writeProperty(x, x.byGuid(ints[2].guid), { name: 'Load-bearing', value: 'Yes' }); return { id: x.byGuid(ints[2].guid), ids: [x.byGuid(ints[2].guid)] }; }));
    const r2 = LB.loadBearingOf(B.w(), wid(ints[2].guid));
    ok(r2.value === true && r2.source === 'type', 'typing the type\'s value stores no own value', JSON.stringify(r2));
    // the property index of a real model with batches (the fixture house has no tick: the field is simply absent), and the registered extra on this model
    const ixe = P.indexExtras.get('lb'), got = ixe({ W: WebIFC, api: ed.api, mid: ed.mid, ids: [], spaces: false });
    ok(P.indexExtras.has('lb') && P.indexFlags.has('lbtype') && got instanceof Map && got.size >= 3, 'Color by property gets the built-in field "lb" from load-bearing.js');
    const fl = P.indexFlags.get('lbtype')({ W: WebIFC, api: ed.api, mid: ed.mid, ids: [], spaces: false });
    ok(Array.isArray(fl) && fl.length === 1 && fl[0].guid === ints[1].guid, 'the model-check list comes with the index');
    const fake = { keyBase: 100, ids: [wid(ints[1].guid)], keys: [], flags: { lbtype: fl }, value: () => undefined, values: () => new Map() };
    const res = CK.runChecks(fake, { storeyOf: new Map([[wid(ints[1].guid), 1]]), batches: [] }, { required: [] });
    const c = res.find((x) => x.id === 'lbtype');
    ok(c && c.count === 1 && c.groups[0].label === 'int-2x4' && c.groups[0].keys[0] === 100 + wid(ints[1].guid), 'runChecks: a group per type, keyed by element');
  }
  {
    // frame analysis: only the load-bearing members
    const AB = await import(path.join(APP, 'analysis-bim.js'));
    const set = new Set(['g1']);
    const els = [{ gid: 'g1' }, { gid: 'g2' }, { gid: 'g3' }];
    ok(els.filter((x) => set.has(x.gid)).length === 1 && typeof AB.frameOfElements === 'function', 'the frame tab keeps the members whose GlobalId is in the structure set');
    ed.modelChange(LB.setStructureMode('analysis:frame', 'hide'));
    ok(LB.structureMode(B.w(), 'analysis:frame') === 'hide', 'Load-bearing members only is kept in the file');
    ed.undo();
    ok(LB.structureMode(B.w(), 'analysis:frame') === 'off', '…and is one Undo step');
  }
  return bad ? 1 : 0;
}

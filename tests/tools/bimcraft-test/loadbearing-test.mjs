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
  return bad ? 1 : 0;
}

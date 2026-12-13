/* SPDX-License-Identifier: Apache-2.0 */
/**
 * elements-set-test.mjs — 0.14 MW.511 lane 1: elements_set (elements-set.js), DOM-free. Run by
 *   node bin/test-bimcraft.mjs --elementsset
 * On the house fixture: dry run changes nothing; one call = ONE undo step "Assistant: set X on N elements"; Undo takes all back, Redo
 * puts all again; the GlobalIds are the same before and after; skipped reasons are element_set's words; a shared property set is
 * copied for the element that changes (the other sharers keep their value); the 20000 cap; busy refusal; element_set unchanged.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function elementsSetMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 400) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const { IfcEditor } = await imp('ifc-edit.js');
  const AG = await imp('agents.js');
  const P = await imp('ifc-props.js');
  const { createDispatcher } = await imp('host.js');
  const { ModelWriter } = await imp('model-write.js');

  const bytes = new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/showcase/bimcraft-house.ifc')));
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  const model = await quiet((b) => engine.load(b))(bytes);
  const ed = new IfcEditor(WebIFC, engine);
  const ix = P.propertyIndex(WebIFC, ed.api, ed.mid, model);
  const w = new ModelWriter(ed.W, ed.api, ed.mid);
  const guid = (k) => ix.value('guid', k - ix.keyBase);
  const walls = ix.keys.filter((k) => ix.value('cls', k - ix.keyBase) === 'IfcWall').map(guid);
  const doors = ix.keys.filter((k) => ix.value('cls', k - ix.keyBase) === 'IfcDoor').map(guid);
  ok(walls.length >= 6 && doors.length >= 1, walls.length + ' walls and ' + doors.length + ' doors in the house');

  // every wall gets its own FireRating; three walls share ONE property set; a door has none
  const own = (g, v) => { const id = w.byGuid(g); w.run(() => w.upsertPset(id, 'Pset_WallCommon', [['FireRating', 'IFCLABEL', v]])); };
  walls.forEach((g, i) => own(g, 'EI ' + (i * 10)));
  let shared = null;
  w.run(() => { shared = w.pset('Shared_Test', [['Zone', 'IFCLABEL', 'A']]); for (const g of walls.slice(0, 3)) w.relate(w.byGuid(g), shared); });
  ed.reindex();
  ed.changes.length = 0;

  let busy = null, refreshed = 0;
  const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
  for (const def of AG.modelTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }), index: () => ix, busy: () => busy, refresh: () => { refreshed++; } })) d.tool(def);
  const call = async (name, a = {}) => { const r = await d.call(name, a); if (r.isError) throw new Error(name + ': ' + (r.content?.[0]?.text || 'error')); return r.structuredContent; };
  const callErr = async (name, a = {}) => { const r = await d.call(name, a); return r.isError ? (r.content?.[0]?.text || 'error') : ''; };
  const val = (g, set, name) => { const id = w.byGuid(g) || AG.productIds(ed).get(g); const ref = AG.propRef(ed, id, set, name); return ref ? ed.api.GetLine(ed.mid, ref.propId, false).NominalValue.value : null; };
  const guidsNow = () => [...AG.productIds(ed).keys()].sort().join(',');

  const list = (await d.list?.()) || null;
  const g0 = guidsNow(), before = walls.map((g) => val(g, 'Pset_WallCommon', 'FireRating'));

  // 1. dry run
  const dry = await call('elements_set', { filter: { class: 'IfcWall' }, property: 'FireRating', set: 'Pset_WallCommon', value: 'EI 60', dryRun: true });
  ok(dry.dryRun === true && dry.changed === 0 && dry.wouldChange === walls.length - before.filter((v) => v === 'EI 60').length, 'dry run counts what would change', dry);
  ok(dry.preview.length === Math.min(50, dry.wouldChange) && dry.preview.every((p) => p.after === 'EI 60' && typeof p.before === 'string'), 'dry run lists value before and after');
  ok(ed.changes.length === 0 && walls.every((g, i) => val(g, 'Pset_WallCommon', 'FireRating') === before[i]), 'the dry run changed nothing, no undo step');

  // 2. real call: one step, label, values, ids kept, undo, redo
  const r = await call('elements_set', { filter: { class: 'IfcWall' }, property: 'FireRating', set: 'Pset_WallCommon', value: 'EI 60' });
  ok(r.changed === walls.length - before.filter((v) => v === 'EI 60').length && r.skipped.length === 0, 'changed N walls, none skipped', r);
  ok(ed.changes.length === 1 && ed.changes[0].label === 'Assistant: set Pset_WallCommon.FireRating on ' + r.changed + ' elements', 'ONE undo step with the label', ed.changes.map((c) => c.label));
  ok(refreshed === 1, 'the page was told once, at the end', refreshed);
  ok(walls.every((g) => val(g, 'Pset_WallCommon', 'FireRating') === 'EI 60'), 'every wall has the value');
  ok(guidsNow() === g0, 'the GlobalId list is the same before and after');
  ed.undo();
  ok(walls.every((g, i) => val(g, 'Pset_WallCommon', 'FireRating') === before[i]) && ed.changes.length === 0, 'one Undo takes all back');
  ed.redo();
  ok(walls.every((g) => val(g, 'Pset_WallCommon', 'FireRating') === 'EI 60') && ed.changes.length === 1, 'Redo puts all again');
  ed.undo();

  // 3. skipped reasons, the same words as element_set
  const mixed = await call('elements_set', { guids: [walls[0], doors[0], 'NOSUCHGUID0000000000000'], property: 'FireRating', value: 'EI 90' });
  const one = await call('element_set', { guid: doors[0], property: 'FireRating', value: 'EI 90' }).catch((e) => e.message);
  const oneErr = String(one).replace(/^element_set: /, '');
  const doorSkip = mixed.skipped.find((s) => s.guid === doors[0]);
  ok(mixed.changed === 1 && mixed.skipped.length === 2, 'a wall changes; a door without it and an unknown id are skipped', mixed);
  ok(doorSkip && doorSkip.reason === oneErr, 'the door\'s reason is the one element_set gives', [doorSkip, oneErr]);
  ok(mixed.skipped.some((s) => s.reason === 'No element with GlobalId NOSUCHGUID0000000000000.'), 'an unknown GlobalId says so');
  ed.undo();

  // 4. a shared property set: the changed walls get their own copy, the other sharer keeps its value
  const sh = walls.slice(0, 2), third = walls[2];
  const rs = await call('elements_set', { guids: sh, property: 'Zone', set: 'Shared_Test', value: 'B' });
  ok(rs.changed === 2 && sh.every((g) => val(g, 'Shared_Test', 'Zone') === 'B') && val(third, 'Shared_Test', 'Zone') === 'A', 'a shared set is copied for the changed elements; the third keeps A', rs);
  ed.undo();
  ok(walls.slice(0, 3).every((g) => val(g, 'Shared_Test', 'Zone') === 'A'), 'Undo gives the shared value back to all');

  // 5. an attribute on many elements
  const names0 = walls.map((g) => ed.api.GetLine(ed.mid, AG.productIds(ed).get(g), false).Name?.value ?? null);
  const rn = await call('elements_set', { filter: { class: 'IfcWall' }, attribute: 'Description', value: 'Checked' });
  ok(rn.changed === walls.length && ed.changes.length === 1 && ed.changes[0].label === 'Assistant: set Description on ' + walls.length + ' elements', 'Description on every wall: one step', [rn, ed.changes.map((c) => c.label)]);
  ed.undo();
  ok(guidsNow() === g0 && ed.changes.length === 0, 'undone, ids kept');
  void names0;

  // 6. refusals: busy, the cap, no elements, both ways of choosing
  busy = 'drawing walls';
  ok(/drawing walls/.test(await callErr('elements_set', { guids: [walls[0]], attribute: 'Tag', value: 'x' })) && ed.changes.length === 0, 'refused while the person is in a command');
  busy = null;
  ok(!!(await callErr('elements_set', { guids: Array.from({ length: 20001 }, (_, i) => 'G' + i), attribute: 'Tag', value: 'x' })), 'more than 20000 elements is refused');
  ok(/No element matches/.test(await callErr('elements_set', { filter: { class: 'IfcNoSuchThing' }, attribute: 'Tag', value: 'x' })), 'a filter with no match is refused');
  ok(/guids or filter/.test(await callErr('elements_set', { attribute: 'Tag', value: 'x' })), 'neither guids nor filter is refused');
  ok(/one of them/.test(await callErr('elements_set', { guids: [walls[0]], value: 'x' })), 'neither attribute nor property is refused');
  ok(ed.changes.length === 0, 'refusals changed nothing');

  // 7. element_set still the same
  const es = await call('element_set', { guid: walls[0], attribute: 'Tag', value: 'T-1' });
  ok(es.changed === true && es.undo === 'Assistant: set Tag = T-1', 'element_set is unchanged', es);
  ed.undo();

  // 7b. typeName: doors take a door type; a wall type skips doors with the reason
  const doorsNow = (await call('elements_set', { guids: doors, typeName: 'door-double', dryRun: true }));
  ok(doorsNow.dryRun && doorsNow.skipped.length === 0 && doorsNow.wouldChange >= 1, 'typeName dry run on doors', doorsNow);
  const rt = await call('elements_set', { guids: [...doors, walls[0]], typeName: 'door-double' });
  ok(rt.changed >= 1 && rt.skipped.length === 1 && rt.skipped[0].guid === walls[0] && /not built for this kind/.test(rt.skipped[0].reason), 'a wall is skipped with "not built for this kind" when the type is a door type', rt);
  ok(ed.changes.length === 1 && /^Assistant: set type door-double on \d+ element/.test(ed.changes[0].label), 'one step for the doors', ed.changes.map((c) => c.label));
  { const now = new Set(guidsNow().split(',')); ok(doors.every((g) => now.has(g)) && walls.every((g) => now.has(g)), 'the doors\' and walls\' GlobalIds are kept after a type change (the voids the wall cuts for them are made again, as a person\'s own type change does)'); }
  ed.undo();
  ok(/No type/.test(await callErr('elements_set', { guids: [walls[0]], typeName: 'nosuchtype' })), 'an unknown type is refused');

  // 7c. 0.15 MW.619: level and material (model-relevel.js); the house fixture's own elements are not drawn with BimCraft's tools
  const lvs = (await imp('model-levels.js')).readLevels(new ModelWriter(WebIFC, ed.api, ed.mid));
  ok(/No level/.test(await callErr('elements_set', { guids: [walls[0]], level: 'Nowhere' })), 'an unknown level is refused');
  ok(/No project material/.test(await callErr('elements_set', { guids: [walls[0]], material: 'Nothing' })), 'an unknown material is refused');
  ok(/one of them/.test(await callErr('elements_set', { guids: [walls[0]], level: 'x', material: 'y' })), 'a level and a material together are refused');
  if (lvs.length) {
    const dl = await call('elements_set', { guids: [walls[0], 'nope'], level: lvs[0].name, dryRun: true });
    ok(dl.dryRun && dl.changed === 0 && dl.skipped.length === 2 && dl.skipped.some((x) => x.reason === 'No element with this GlobalId.'), 'level dry run names each element that cannot move, with the reason', dl);
  }

  // 7d. 0.15 MW.619 resume: sizes by the ops Properties uses
  { const n0 = ed.changes.length, g1 = guidsNow();
    const ds = await call('elements_set', { filter: { class: 'IfcDoor' }, size: { width: 1000 }, dryRun: true });
    ok(ds.dryRun && ds.changed === 0 && ds.wouldChange + ds.unchanged + ds.skipped.length === doors.length && ds.preview.every((x) => x.after.width === 1000) && ed.changes.length === n0, 'size dry run lists the doors with width before and after and changes nothing', ds);
    if (ds.wouldChange) {
      const rs = await call('elements_set', { filter: { class: 'IfcDoor' }, size: { width: 1000 } });
      ok(rs.changed === ds.wouldChange && ed.changes.length === n0 + 1 && /^Assistant: set size on \d+ element/.test(ed.changes[ed.changes.length - 1].label), 'the real call changes them in ONE undo step', rs);
      ed.undo();
      ok(ed.changes.length === n0 && guidsNow() === g1, 'Undo takes the sizes back and the GlobalIds are the same');
    }
    const wt = await call('elements_set', { guids: [walls[0]], size: { thickness: 300 }, dryRun: true });
    ok(wt.wouldChange === 0 && wt.skipped.length === 1 && wt.skipped[0].guid === walls[0], 'a wall in a thickness change is skipped with a reason', wt);
    ok(/Nothing changed/.test(await callErr('elements_set', { guids: [walls[0]], size: { width: 5 } })), 'a size out of range is refused');
    ok(/one of them/.test(await callErr('elements_set', { guids: [walls[0]], size: { width: 500 }, level: 'x' })), 'a size and a level together are refused');
  }

  // 8. a large call is quick (the lookup is built once)
  const many = walls.concat(doors);
  const t0 = Date.now();
  await call('elements_set', { guids: many, attribute: 'Tag', value: 'bulk' });
  ok(Date.now() - t0 < 5000, 'a call over ' + many.length + ' elements is quick', Date.now() - t0);

  console.log('\nelements_set: ' + good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}

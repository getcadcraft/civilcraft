#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * object-sets.mjs — objects kept under a name (0.14 MW.379; object-sets.js), no page: the store (add, unique names, add to,
 * take from, delete), objects that are gone (lost, Remove lost), hide and show by path, the file round trip, a damaged list,
 * an older file written back unchanged, and one undo step per change.
 *   node tools/modelcraft-test/object-sets.mjs      on its own
 *   run({ok, section, APP})                         from bin/test-modelcraft.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, section, APP }) {
  const L = (f) => import(pathToFileURL(path.join(APP, f)));
  const M = await L('model.js'), OS = await L('object-sets.js');
  section('Objects kept under a name (0.14 MW.379)');

  const model = new M.Model();
  const ids = [];
  model.change('three boxes', (mm) => {
    for (let n = 0; n < 3; n++) {
      M.addPolygon(mm.root, M.rectPts([n * 3, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2));
      const f = [...mm.root.faces.keys()].pop();
      M.pushPull(mm.root, f, 1);
      ids.push(mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'group', 'Box' + (n + 1)));
    }
  });
  ok(ids.length === 3 && ids.every((i) => model.root.insts.has(i)), 'three objects made');
  const empty = model.snapshot();
  ok(!empty.includes('objectSets'), 'a model with no sets writes no new key');

  let a = null;
  model.change('save', (m) => { a = OS.addSet(m, { name: 'boxes', items: ids.map((i) => [i]) }); });
  ok(a && a.id === 'S1' && a.items.length === 3 && model.objectSets.length === 1, 'a set of three objects');
  ok(model.undoStack.length >= 1 && (model.undo(), model.objectSets.length === 0), 'undo takes the set back (one step)');
  model.redo();
  ok(model.objectSets.length === 1 && OS.resolve(model, model.objectSets[0]).found.length === 3, 'redo brings it back, 3 found');

  model.change('second', (m) => { OS.addSet(m, { name: 'BOXES', items: [[ids[0]]] }); });
  ok(model.objectSets[1].name === 'BOXES 2', 'a taken name gets a number');
  ok(OS.addSet(model, { name: 'x', items: [] }) === null && OS.addSet(model, { name: ' ', items: [[ids[0]]] }) === null, 'no items or no name: no set');
  model.change('rename', (m) => OS.renameSet(m, 'S2', 'first'));
  ok(model.objectSets[1].name === 'first', 'rename');

  // add and take
  let n1 = 0, n2 = 0;
  model.change('add', (m) => { n1 = OS.addItems(m, 'S2', [[ids[0]], [ids[1]], [ids[1]]]); });
  ok(n1 === 1 && model.objectSets[1].items.length === 2, 'add: one new, one already in, one twice: 2 items');
  model.change('take', (m) => { n2 = OS.removeItems(m, 'S2', [[ids[1]], [999]]); });
  ok(n2 === 1 && model.objectSets[1].items.length === 1, 'take out one; an object that is not in changes nothing');

  // hide and show
  const paths = ids.map((i) => [i]);
  model.change('hide', (m) => OS.setHidden(m, paths.slice(0, 2), true));
  ok(OS.isHidden(model, paths[0]) && OS.isHidden(model, paths[1]) && !OS.isHidden(model, paths[2]), 'hide two of three');
  model.change('show', (m) => OS.setHidden(m, paths, false));
  ok(!paths.some((p) => OS.isHidden(model, p)), 'show: all back');

  // the file
  const text = model.snapshot();
  ok(text.includes('objectSets'), 'the file holds the sets');
  const back = new M.Model(); back.load(JSON.parse(text));
  ok(JSON.stringify(back.objectSets) === JSON.stringify(model.objectSets), 'sets survive a save and open');
  const j = JSON.parse(text); j.objectSets = 'nope';
  const bad = new M.Model(); bad.load(j);
  ok(bad.objectSets.length === 0, 'a key that is not a list is left out');
  j.objectSets = [{ id: 'S1', name: 'a', items: [[1], [], 'x', [1, [2]]] }, { id: 'zz', name: 'b', items: [[1]] }, { id: 'S2', name: 'A', items: [[2]] }];
  const dm = new M.Model(); dm.load(j);
  ok(dm.objectSets.length === 2 && dm.objectSets[0].items.length === 1 && dm.objectSets[1].name === 'A 2', 'damaged items and sets are left out, a doubled name is numbered');
  const old = new M.Model(); old.load(JSON.parse(empty));
  ok(old.snapshot() === empty, 'an older file reads and writes the same');

  // lost objects
  model.change('delete a box', (m) => { m.root.insts.delete(ids[2]); });
  const r = OS.resolve(model, model.objectSets[0]);
  ok(r.found.length === 2 && r.lost === 1, 'an object deleted: 2 found, 1 lost');
  let gone = 0;
  model.change('lost', (m) => { gone = OS.removeLost(m, 'S1'); });
  ok(gone === 1 && model.objectSets[0].items.length === 2 && OS.resolve(model, model.objectSets[0]).lost === 0, 'Remove lost clears it');
  model.undo();
  ok(OS.resolve(model, model.objectSets[0]).lost === 1, 'undo brings the lost one back into the list');

  // inside an object
  ok(OS.instAt(model, [ids[0]]) !== null && OS.instAt(model, [ids[0], 12345]) === null && OS.instAt(model, [4242]) === null, 'a path names a placement, or nothing');

  model.change('delete', (m) => OS.removeSet(m, 'S1'));
  ok(model.objectSets.length === 1 && model.objectSets[0].id === 'S2', 'delete a set');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await import('./fixtures.mjs').catch(() => {});
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
  await run({ ok, section: (s) => console.log(s), APP });
  console.log(`object sets: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

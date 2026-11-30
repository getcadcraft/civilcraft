/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --clash-ids` (0.12 AC.22, lane bim-checks): clash_check and ids_check (check-tools.js) through host.js's dispatcher,
 * on the clash fixture (ifc-fixture.mjs: walls W-101..104 on Level 1 and W-201/202 on Level 2, slab S-201, a door, a desk). Known clashes:
 * five wall corners and four walls into the slab, each overlapping 0.1 m. Known IDS failures: two walls (W-105 bare and the one
 * without Fixture_Data) have no Fixture_Data.Zone; every wall has a name.
 */
import path from 'node:path';

export const IDS_TEXT = `<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <info><title>Checks test IDS</title><version>1</version></info>
  <specifications>
    <specification name="Walls have a name" ifcVersion="IFC4 IFC2X3 IFC4X3_ADD2" identifier="W-NAME">
      <applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability>
      <requirements><attribute><name><simpleValue>Name</simpleValue></name></attribute></requirements>
    </specification>
    <specification name="Walls have a zone" ifcVersion="IFC4 IFC2X3 IFC4X3_ADD2" identifier="W-ZONE">
      <applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability>
      <requirements><property dataType="IFCLABEL"><propertySet><simpleValue>Fixture_Data</simpleValue></propertySet><baseName><simpleValue>Zone</simpleValue></baseName></property></requirements>
    </specification>
  </specifications>
</ids>`;

export async function checksMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const P = await import(path.join(APP, 'ifc-props.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const K = await import(path.join(APP, 'check-tools.js'));
  const { idsSession } = await import(path.join(APP, 'ids/session.js'));
  const { clashes } = await import(path.join(APP, 'clash.js'));
  const { prepareClash } = await import(path.join(APP, 'clash-run.js'));
  const { createDispatcher } = await import(path.join(APP, 'host.js'));
  const { fixtureIfc } = await import(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };

  const bytes = new TextEncoder().encode(fixtureIfc());
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  const model = await quiet((b) => engine.load(b))(bytes);
  const ed = new IfcEditor(WebIFC, engine);
  const ix = P.propertyIndex(WebIFC, ed.api, ed.mid, model);
  const keysOf = (cls) => [...model.classOf.keys()].filter((k) => model.classOf.get(k) === cls);
  const sources = [{ value: 'pick', label: 'Selection (0)', keys: () => [] }, { value: 'all', label: 'Everything', keys: () => [...model.classOf.keys()].filter((k) => model.classOf.get(k) !== 'IfcSpace') }];
  for (const c of new Set(model.classOf.values())) sources.push({ value: 'cls:' + c, label: c, keys: () => keysOf(c) });
  let loaded = null;
  const app = {
    index: () => ix, name: () => 'clash-fixture.ifc',
    checks: {
      clash: () => ({ sources: () => sources, input: () => ({ batches: model.batches, matrixOf: () => null, models: [] }) }),
      ids: () => ({ session: { state: { record: loaded } }, ifc: () => ed.api.file(ed.mid) }),
    },
  };
  const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read'] });
  for (const def of K.checkTools(app)) d.tool(def);
  const call = async (name, a) => { const r = await d.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
  const timings = {};
  const timed = async (k, fn) => { const t0 = performance.now(); const x = await fn(); timings[k] = Math.round(performance.now() - t0); return x; };

  console.log('== clash_check');
  ok(d.list().map((t) => t.name).sort().join() === 'clash_check,ids_check', 'both tools listed, read only');
  ok(d.list().every((t) => t.outputSchema && t.outputSchema.type === 'object'), 'both declare an output schema');
  let x = await timed('clash walls x everything', () => call('clash_check', { a: 'cls:IfcWall', b: 'all' }));
  ok(!x.r.isError && x.v.total === 9 && x.v.truncated === false && x.v.stopped === null, 'walls against everything: nine clashes (5 corners + 4 into the slab): ' + x.v?.total);
  const pairs = Object.fromEntries(x.v.byPair.map((p) => [p.pair, p.count]));
  ok(pairs['Slab × Wall'] === 4 && pairs['Wall × Wall'] === 5, 'summary by pair of classes: ' + JSON.stringify(pairs));
  const c0 = x.v.clashes[0];
  ok(Math.abs(c0.depthMm - 100) < 1 && c0.a.guid && c0.b.guid && /^W-|^S-/.test(c0.a.name) && c0.storey !== undefined && c0.pointMm.length === 3, 'a row has both elements (GlobalId, name), a point and the depth 100 mm: ' + JSON.stringify(c0));
  // the tool runs the same functions as the panel: compare with a direct run
  const src = (v) => sources.find((s) => s.value === v).keys();
  const direct = clashes(...(() => { const p = prepareClash({ batches: model.batches, matrixOf: () => null, ka: src('cls:IfcWall'), kb: src('all'), models: [], joined: true }); return [p.A, p.B]; })(), { tolerance: 0.01 });
  ok(direct.length === x.v.total && direct.every((c) => x.v.clashes.some((r) => r.a.id === c.a && r.b.id === c.b)), 'same clashes as clashes() on prepareClash() directly (' + direct.length + ')');
  x = await call('clash_check', { a: 'cls:IfcWall', b: 'all', toleranceMm: 150 });
  ok(x.v.total === 0 && x.v.clashes.length === 0, 'tolerance 150 mm drops them all (each overlaps 100 mm)');
  x = await call('clash_check', { a: 'cls:IfcWall', b: 'cls:IfcFurniture' });
  ok(x.v.total === 0, 'walls against the furniture: none');
  x = await call('clash_check', { a: 'cls:IfcWall', b: 'all', limit: 4 });
  ok(x.v.returned === 4 && x.v.next === 4 && x.v.total === 9, 'a page of 4, next 4');
  const p2 = await call('clash_check', { a: 'cls:IfcWall', b: 'all', limit: 4, offset: 4 }), p3 = await call('clash_check', { a: 'cls:IfcWall', b: 'all', limit: 4, offset: 8 });
  ok(p2.v.returned === 4 && p3.v.returned === 1 && p3.v.next === null, 'pages follow: 4 + 4 + 1, then next is null');
  x = await call('clash_check', { a: 'cls:IfcWall', b: 'all', maxElements: 10 });
  ok(x.v.truncated === true && /cut to its first 10/.test(x.v.notes.join(' ')) && /Narrow/.test(x.v.notes.join(' ')), 'maxElements cuts the set and says truncated, with advice');
  x = await call('clash_check', { a: 'cls:IfcWall', b: 'all', maxSeconds: 1 });
  ok(x.v.stopped === null, 'a small model finishes inside its time budget');
  // the abort and progress hooks (ctx.signal / ctx.progress): the dispatcher of this lane does not give them yet; call run() with them directly
  const def = K.checkTools(app).find((t) => t.name === 'clash_check');
  const ticks = [];
  let r = def.run({ a: 'cls:IfcWall', b: 'all' }, { signal: { aborted: true }, progress: (a, b) => ticks.push([a, b]) });
  ok(r.stopped === 'cancelled' && r.truncated === true, 'an aborted ctx.signal stops the loop and says cancelled');
  r = def.run({ a: 'cls:IfcWall', b: 'all' }, { progress: (a, b) => ticks.push([a, b]) });
  ok(ticks.length > 0 && r.total === 9, 'ctx.progress is called as the pairs are checked (' + ticks.length + ' calls)');
  x = await call('clash_check', { a: 'set:nothing', b: 'all' });
  ok(x.r.isError && /cls:IfcWall/.test(x.text) && /Use one of/.test(x.text), 'an unknown set: an error that lists the sets');
  x = await call('clash_check', { toleranceMm: -1 });
  ok(x.r.isError, 'a bad tolerance is refused by the schema');
  const offApp = { ...app, checks: { clash: () => null, ids: () => null } };
  const d2 = createDispatcher({ server: { name: 'bimcraft', version: 't' }, allowed: () => ['read'] });
  for (const def2 of K.checkTools(offApp)) d2.tool(def2);
  const none = await d2.call('clash_check', {});
  ok(none.isError && /No IFC model is open/.test(none.content[0].text), 'no model open: an error that says so');

  console.log('== ids_check');
  x = await call('ids_check', {});
  ok(x.r.isError && /No IDS is loaded/.test(x.text) && /idsText/.test(x.text), 'no IDS loaded and none passed: an error that says what to do');
  x = await timed('ids_check idsText', () => call('ids_check', { idsText: IDS_TEXT }));
  ok(!x.r.isError && x.v.source === 'argument' && x.v.specifications === 2 && x.v.passed === 1 && x.v.failed === 1, 'passed text: 2 specifications, 1 pass, 1 fail: ' + JSON.stringify([x.v?.specifications, x.v?.passed, x.v?.failed]));
  const byName = Object.fromEntries(x.v.specs.map((s) => [s.identifier, s]));
  ok(byName['W-NAME'].status === 'pass' && byName['W-ZONE'].status === 'fail' && byName['W-ZONE'].failed === 2, 'names pass; the zone requirement fails for the walls without one');
  ok(x.v.total === 2 && x.v.failingObjects === 2 && x.v.failures.every((f) => f.class === 'IfcWall' && f.guid && f.spec === 'Walls have a zone' && /Zone/.test(f.failed[0].requirement)), 'the failing walls, each with the requirement that failed');
  x = await call('ids_check', { idsText: IDS_TEXT, limit: 1 });
  ok(x.v.returned === 1 && x.v.next === 1, 'failing objects are paged');
  x = await call('ids_check', { idsText: IDS_TEXT, onlyFailing: true });
  ok(x.v.specs.length === 1 && x.v.specs[0].identifier === 'W-ZONE', 'onlyFailing lists the failing specification only');
  x = await call('ids_check', { idsText: '<not-an-ids>this is not an IDS file at all</not-an-ids>' });
  ok(x.r.isError && /not an IDS/.test(x.text), 'text that is not an IDS: an error');
  // the loaded one: through the same session the dialog holds
  const s = idsSession({ ifc: () => ed.api.file(ed.mid) });
  loaded = s.load(IDS_TEXT, 'client.ids');
  x = await timed('ids_check loaded', () => call('ids_check', {}));
  ok(x.v.source === 'loaded' && x.v.ids.file === 'client.ids' && x.v.failed === 1 && x.v.total === 2, 'the IDS the person loaded is checked the same way (file client.ids)');
  const direct2 = await s.run(); void direct2;
  ok(s.state.result.counts.failedElements === x.v.failingObjects, 'same counts as the session the dialog uses (' + s.state.result.counts.failedElements + ')');
  console.log('   timings (ms): ' + JSON.stringify(timings));
  engine.close?.();
  console.log(bad ? '\n' + bad + ' FAILED, ' + good + ' passed' : '\nall ' + good + ' checks passed');
  return bad ? 1 : 0;
}

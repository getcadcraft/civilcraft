#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** Zipped IFC in and out, IFC XML out, IFC as JSON both ways (ifc-pack.js, ifcxml-write.js, ifcxml-read.js, ifc/json.js). Small files only:  node tools/bimcraft-test/ifc-packagings-test.mjs */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const { packIfc, unpackIfcZip, zipOne } = await import(DEV + '/ifc-pack.js');
const { stepToIfcxml } = await import(DEV + '/ifcxml-write.js');
const { ifcxmlToStep } = await import(DEV + '/ifcxml-read.js');
const { stepToIfcJson, ifcJsonToStep, compressGuid } = await import(DEV + '/ifc/json.js');
const { scanStep, parseParams } = await import(DEV + '/ifc/step.js');
const { IfcSession } = await import(ROOT + '/tools/cli/headless/ifc.mjs');

const enc = new TextEncoder();
let done = 0;
const test = async (name, fn) => { try { await fn(); done++; console.log('ok   ' + name); } catch (e) { console.log('FAIL ' + name + '\n' + e.stack); process.exitCode = 1; } };

/** Every instance as one text with its references followed (instance numbers do not matter), sorted. */
function shape(bytes) {
  const ix = scanStep(bytes), at = new Map(), memo = new Map();
  for (let i = 0; i < ix.count; i++) at.set(ix.ids[i], i);
  const of = (id) => {
    let s = memo.get(id);
    if (s !== undefined) return s;
    memo.set(id, '(cycle)');
    const i = at.get(id);
    s = ix.names[ix.types[i]] + JSON.stringify(parseParams(bytes, ix.starts[i], ix.ends[i]), (k, v) => (v && typeof v === 'object' && v.ref !== undefined ? { to: hash(of(v.ref)) } : v));
    memo.set(id, s);
    return s;
  };
  const hash = (s) => { let h = 0; for (let k = 0; k < s.length; k++) h = (Math.imul(h, 31) + s.charCodeAt(k)) | 0; return h + ':' + s.length; };
  return [...at.keys()].map(of).sort();
}

const sample = new Uint8Array(fs.readFileSync(DEV + '/samples/sample-house.ifc'));

await test('.ifczip: one .ifc of the same name, the same bytes back, smaller', async () => {
  const z = await packIfc('ifczip', sample, 'sample-house');
  assert.equal(z.name, 'sample-house.ifczip');
  assert.ok(z.data.length < sample.length / 2);
  const u = await unpackIfcZip(z.data);
  assert.equal(u.name, 'sample-house.ifc');
  assert.deepEqual(u.data, sample);
});

await test('.ifczip: refused in words when broken or without a model', async () => {
  await assert.rejects(unpackIfcZip(enc.encode('not a zip at all, not at all')), { code: 'open.ifczip.broken' });
  await assert.rejects(unpackIfcZip(await zipOne('readme.txt', enc.encode('x'))), { code: 'open.ifczip.none' });
});

await test('.ifcxml: the sample house goes out and comes back with every instance the same', async () => {
  const w = stepToIfcxml(sample, { name: 'sample-house' });
  assert.deepEqual(w.issues, []);
  const r = ifcxmlToStep(new TextDecoder().decode(w.data), { name: 'sample-house' });
  assert.deepEqual(r.issues, []);
  assert.equal(r.entities, w.entities);
  assert.deepEqual(shape(enc.encode(r.text)), shape(sample));
  const a = (await IfcSession.open(sample, 'a.ifc')).summary(), b = (await IfcSession.open(enc.encode(r.text), 'b.ifc')).summary();
  assert.equal(b.elements, a.elements);
  assert.deepEqual(b.storeys.map((s) => [s.name, s.elements]), a.storeys.map((s) => [s.name, s.elements]));
});

const HARD = (schema) => `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('h.ifc','2026-01-01T00:00:00',('A & B'),('<Org>'),'p','o','');
FILE_SCHEMA(('${schema}'));
ENDSEC;
DATA;
#1=IFCCARTESIANPOINT((0.,1.E-7,-2.5));
#2=IFCCARTESIANPOINT((1.,0.,0.));
#3=IFCPERSON($,'O''Brien <x> & "y"',$,('two words','x'),$,$,$,$);
#4=IFCPROPERTYSINGLEVALUE('  padded  ',$,IFCTEXT('line one\\X\\0Aline \\X2\\00E9\\X0\\ two '),$);
#5=IFCPROPERTYLISTVALUE('list',$,(IFCLABEL('a b'),IFCREAL(2.5),IFCBOOLEAN(.F.),IFCLOGICAL(.U.),IFCINTEGER(7)),$);
#6=IFCINDEXEDPOLYCURVE(#7,(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,1))),.F.);
#7=IFCCARTESIANPOINTLIST2D(((0.,0.),(1.,0.),(0.,1.)));
#8=IFCBSPLINESURFACEWITHKNOTS(1,1,((#1,#2),(#2,#1)),.UNSPECIFIED.,.F.,.F.,.U.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.);
#9=IFCSITE('0000000000000000000001',$,'S',$,$,$,$,$,$,(51,30,0),(0,7,0,5),$,$,$);
#10=IFCPROPERTYSET('0000000000000000000002',$,'Pset_X',$,(#4,#5));
ENDSEC;
END-ISO-10303-21;
`;

for (const schema of ['IFC4', 'IFC4X3_ADD2']) {
  await test('.ifcxml ' + schema + ': texts, typed and nested lists, a surface\'s grid of points', async () => {
    const src = enc.encode(schema === 'IFC4' ? HARD(schema) : HARD(schema).replace('(0.,1.)));\n#8', '(0.,1.)),$);\n#8'));
    const w = stepToIfcxml(src, { name: 'h' });
    assert.deepEqual(w.issues, []);
    const r = ifcxmlToStep(new TextDecoder().decode(w.data));
    assert.deepEqual(r.issues, []);
    assert.equal(r.schema, schema);
    assert.deepEqual(shape(enc.encode(r.text)), shape(src));
  });
}

await test('.ifcxml: an IFC2X3 model is not written as it is', () => {
  assert.throws(() => stepToIfcxml(enc.encode(HARD('IFC2X3'))), { code: 'ifcxml.err.2x3' });
});

await test('cadcraft info reads .ifczip and .ifcxml', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw926-'));
  try {
    const counts = [];
    for (const [f, data] of [['s.ifc', sample], ['s.ifczip', (await packIfc('ifczip', sample, 's')).data], ['s.ifcxml', (await packIfc('ifcxml', sample, 's')).data]]) {
      fs.writeFileSync(path.join(dir, f), data);
      counts.push(/\n(\d+) elements; storeys: (.*)\n/.exec(execFileSync('node', [ROOT + '/tools/cli/cadcraft.mjs', 'info', path.join(dir, f)], { encoding: 'utf8' }))[0]);
    }
    assert.equal(counts[1], counts[0]);
    assert.equal(counts[2], counts[0]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

/** Instances counted by type. */
const byType = (bytes) => { const ix = scanStep(bytes), c = {}; for (let i = 0; i < ix.count; i++) { const n = ix.names[ix.types[i]]; c[n] = (c[n] || 0) + 1; } return c; };

await test('JSON: the sample house goes out and comes back with every instance the same; a wall has type, globalId and name', async () => {
  const w = await packIfc('ifcjson', sample, 'sample-house');
  assert.equal(w.name, 'sample-house.json');
  assert.deepEqual(w.issues, []);
  const doc = JSON.parse(new TextDecoder().decode(w.data));
  assert.equal(doc.type, 'ifcJSON');
  const wall = doc.data.find((o) => /^IfcWall(StandardCase)?$/.test(o.type) && o.name);
  assert.ok(wall.globalId.length === 22 && wall.name && wall.objectPlacement.ref && wall.representation.ref);
  assert.equal(stepToIfcJson(sample).entities, doc.data.length);
  const r = ifcJsonToStep(doc, { name: 'sample-house' });
  assert.deepEqual(r.issues, []);
  assert.deepEqual(byType(enc.encode(r.text)), byType(sample));
  assert.deepEqual(shape(enc.encode(r.text)), shape(sample));
  const a = (await IfcSession.open(sample, 'a.ifc')).summary(), b = (await IfcSession.open(enc.encode(r.text), 'b.ifc')).summary();
  assert.equal(b.elements, a.elements);
});

for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']) {
  await test('JSON ' + schema + ': texts, typed and nested lists, booleans', () => {
    let text = HARD(schema === 'IFC2X3' ? 'IFC2X3' : schema);
    if (schema === 'IFC4X3_ADD2') text = text.replace('(0.,1.)));\n#8', '(0.,1.)),$);\n#8');
    if (schema === 'IFC2X3') text = text.split('\n').filter((l) => !/^#[678]=|^#10=/.test(l)).join('\n');   // entities IFC2X3 does not have
    const src = enc.encode(text), w = stepToIfcJson(src, { name: 'h' });
    assert.deepEqual(w.issues, []);
    const r = ifcJsonToStep(new TextDecoder().decode(w.data));
    assert.deepEqual(r.issues, []);
    assert.equal(r.schema, schema);
    assert.deepEqual(shape(enc.encode(r.text)), shape(src));
  });
}

await test('JSON from elsewhere: nested instances and a 36-character GUID; other files are refused in words', () => {
  const r = ifcJsonToStep({ type: 'ifcJSON', schemaIdentifier: 'IFC4', data: [{ type: 'IfcSite', globalId: '00000000-0000-0000-0000-000000000001', name: 'S', objectPlacement: { type: 'IfcLocalPlacement', relativePlacement: { type: 'IfcAxis2Placement3D', location: { type: 'IfcCartesianPoint', coordinates: [0, 0, 1.5] } } } }] });
  assert.deepEqual(r.issues, []);
  assert.equal(r.entities, 4);
  assert.match(r.text, /IFCSITE\('0000000000000000000001',\$,'S',\$,\$,#2,/);
  assert.match(r.text, /IFCCARTESIANPOINT\(\(0\.,0\.,1\.5\)\)/);
  assert.equal(compressGuid('ffffffff-ffff-ffff-ffff-ffffffffffff'), '3$$$$$$$$$$$$$$$$$$$$$');
  assert.throws(() => ifcJsonToStep('{'), { code: 'ifcjson.err.json' });
  assert.throws(() => ifcJsonToStep('{"a":1}'), { code: 'ifcjson.err.root' });
});

await test('cadcraft convert a.ifc a.json --as ifcjson, and back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw964-'));
  const cli = (...a) => execFileSync('node', [ROOT + '/tools/cli/cadcraft.mjs', ...a], { encoding: 'utf8', cwd: dir });
  try {
    fs.writeFileSync(path.join(dir, 'a.ifc'), sample);
    cli('convert', 'a.ifc', 'a.json', '--as', 'ifcjson');
    assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'a.json'), 'utf8')).data.length > 100);
    cli('convert', 'a.json', 'b.ifc');
    assert.deepEqual(byType(new Uint8Array(fs.readFileSync(path.join(dir, 'b.ifc')))), byType(sample));
    const info = (f) => /\n(\d+) elements; storeys: (.*)\n/.exec(cli('info', f))[0];
    assert.equal(info('a.json'), info('a.ifc'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- IFC in SQLite and HDF5 (ifc-rows.js, ifc-sqlite.js, ifc-hdf5.js) ----
const { stepToIfcSqlite, ifcSqliteToStep, loadSql, SQLITE_LAYOUT } = await import(DEV + '/ifc-sqlite.js');
const { stepToIfcHdf5, ifcHdf5ToStep, loadH5 } = await import(DEV + '/ifc-hdf5.js');
const DB_FORMS = [['SQLite', stepToIfcSqlite, ifcSqliteToStep], ['HDF5', stepToIfcHdf5, ifcHdf5ToStep]];

for (const [label, write, read] of DB_FORMS) {
  await test(label + ': the sample house goes out and comes back with every instance the same', async () => {
    const w = await write(sample);
    assert.deepEqual(w.issues, []);
    const r = await read(w.data);
    assert.equal(r.entities, w.entities);
    assert.deepEqual(shape(enc.encode(r.text)), shape(sample));
    const a = (await IfcSession.open(sample, 'a.ifc')).summary(), b = (await IfcSession.open(enc.encode(r.text), 'b.ifc')).summary();
    assert.equal(b.elements, a.elements);
  });
  for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']) {
    await test(label + ' ' + schema + ': texts, typed and nested lists, booleans, a list longer than 255 bytes', async () => {
      let text = HARD(schema);
      if (schema === 'IFC4X3_ADD2') text = text.replace('(0.,1.)));\n#8', '(0.,1.)),$);\n#8');
      if (schema === 'IFC2X3') text = text.split('\n').filter((l) => !/^#[678]=|^#10=/.test(l)).join('\n');
      text = text.replace('ENDSEC;\nEND-ISO', '#11=IFCCARTESIANPOINT((0.,0.,0.));\n#12=IFCPOLYLINE((' + Array(120).fill('#11').join(',') + '));\n#13=IFCPERSON(\'' + 'é'.repeat(200) + '\',$,$,$,$,$,$,$);\nENDSEC;\nEND-ISO');
      const src = enc.encode(text), r = await read((await write(src)).data);
      assert.equal(r.schema, schema);
      assert.deepEqual(shape(enc.encode(r.text)), shape(src));
    });
  }
}

await test('SQLite: COUNT(*) on the wall tables is the wall count, and the inverse table finds what points at a wall', async () => {
  const S = await loadSql(), db = new S.Database((await stepToIfcSqlite(sample)).data);
  const one = (sql) => db.exec(sql)[0].values[0][0];
  const want = byType(sample);
  for (const [up, name] of [['IFCWALL', 'IfcWall'], ['IFCWALLSTANDARDCASE', 'IfcWallStandardCase']]) if (want[up]) assert.equal(one('SELECT COUNT(*) FROM "' + name + '"'), want[up]);
  assert.ok((want.IFCWALL || 0) + (want.IFCWALLSTANDARDCASE || 0) > 0);
  const wall = want.IFCWALL ? 'IfcWall' : 'IfcWallStandardCase';
  assert.equal(one('SELECT value FROM ifc_database WHERE key = \'layout\''), SQLITE_LAYOUT);
  assert.ok(one('SELECT COUNT(*) FROM ifc_reference r JOIN "' + wall + '" w ON r.to_id = w.ifc_id') > 0);
  db.close();
});

await test('HDF5: a population group with one compound dataset per entity type; a wall\'s name reads straight from it', async () => {
  const h5 = await loadH5(), w = await stepToIfcHdf5(sample);
  h5.FS.writeFile('t.h5', w.data);
  const f = new h5.File('t.h5', 'r'), g = f.get('population');
  const name = g.keys().includes('IfcWall_instances') ? 'IfcWall_instances' : 'IfcWallStandardCase_instances';
  const d = g.get(name), at = d.metadata.compound_type.members.findIndex((m) => m.name === 'Name');
  assert.equal(d.value.length, byType(sample)[name.split('_')[0].toUpperCase()]);
  assert.ok(String(d.value[0][at]).length > 0);
  f.close();
});

await test('SQLite and HDF5: other files are refused by name; text that would break out of its record is refused', async () => {
  const S = await loadSql(), db = new S.Database();
  db.run('CREATE TABLE t (a)');
  await assert.rejects(ifcSqliteToStep(db.export()), { code: 'ifcdb.err.notifc' });
  db.run('CREATE TABLE ifc_database (key TEXT, value TEXT); INSERT INTO ifc_database VALUES (\'layout\', \'other 9\')');
  await assert.rejects(ifcSqliteToStep(db.export()), { code: 'ifcdb.err.layout' });
  db.close();
  await assert.rejects(ifcSqliteToStep(enc.encode('not a database')), { code: 'ifcdb.err.notsqlite' });
  await assert.rejects(ifcHdf5ToStep(enc.encode('not hdf5 at all')), { code: 'ifcdb.err.nothdf' });
  const h5 = await loadH5(), f = new h5.File('u.h5', 'w');
  f.create_dataset({ name: 'x', data: [1, 2], dtype: '<i', shape: [2] });
  f.close();
  await assert.rejects(ifcHdf5ToStep(h5.FS.readFile('u.h5')), { code: 'ifcdb.err.h5notifc' });
  const bad = new S.Database((await stepToIfcSqlite(sample)).data);
  bad.run('UPDATE IfcCartesianPoint SET Coordinates = \'(0.,0.));#1=IFCWALL($\'');
  await assert.rejects(ifcSqliteToStep(bad.export()), { code: 'ifcdb.err.value' });
  bad.close();
});

await test('cadcraft convert a.ifc a.sqlite / a.h5, and back; info reads both; a non-IFC database is refused in words', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw965-'));
  const cli = (...a) => execFileSync('node', [ROOT + '/tools/cli/cadcraft.mjs', ...a], { encoding: 'utf8', cwd: dir, stdio: 'pipe' });
  try {
    fs.writeFileSync(path.join(dir, 'a.ifc'), sample);
    const info = (f) => /\n(\d+) elements; storeys: (.*)\n/.exec(cli('info', f))[0];
    for (const [ext, back] of [['sqlite', 'b.ifc'], ['h5', 'c.ifc']]) {
      cli('convert', 'a.ifc', 'a.' + ext);
      cli('convert', 'a.' + ext, back);
      assert.deepEqual(byType(new Uint8Array(fs.readFileSync(path.join(dir, back)))), byType(sample));
      assert.equal(info('a.' + ext), info('a.ifc'));
    }
    fs.writeFileSync(path.join(dir, 'x.sqlite'), 'not a database');
    assert.throws(() => cli('convert', 'x.sqlite', 'x.ifc'), (e) => /not a SQLite database/.test(String(e.stderr) + String(e.stdout)));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

console.log(done + ' passed' + (process.exitCode ? ', some FAILED' : ''));

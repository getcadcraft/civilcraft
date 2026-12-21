/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --cityjson-mass` (MW.966): a CityJSON file with two buildings comes in as masses with their attributes; Develop builds them. */
import fs from 'node:fs';
import path from 'node:path';

export async function cityjsonMassMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const C = await import(path.join(APP, 'cityjson-mass.js'));
  const M = await import(path.join(APP, 'model-site-mass.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const S = await import(path.join(APP, 'model-slabs.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const text = fs.readFileSync(path.join(ROOT, 'tools/bimcraft-test/fixtures/two-buildings.city.json'), 'utf8');
  console.log('== read');
  ok(C.roofKindOf('3100') === 'gable' && C.roofKindOf(1000) === 'flat' && C.roofKindOf('hipped') === 'hip' && C.roofKindOf('Pultdach') === 'shed' && C.roofKindOf('zzz') === '', 'roof types: code list numbers and words');
  const r = C.cityjsonToModel(text, { title: 'two' });
  ok(r.masses === 2 && r.facts.objects === 2, 'two buildings, two masses');
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(r.text));
  const ed = new IfcEditor(WebIFC, engine), W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const masses = M.readMasses(W());
  const a = masses.find((m) => m.name.includes('gabled')), b = masses.find((m) => m.name.includes('plain'));
  ok(masses.length === 2 && a && b, 'both are read as masses');
  ok(a.floors === 2 && Math.abs(a.floorHeight - 3000) < 1 && a.roofKind === 'gable' && a.pitch === 35, 'the gabled one: 2 floors of 3 m to the eaves, gable at 35 degrees (' + a.floors + ', ' + a.floorHeight + ', ' + a.pitch + ')');
  ok(a.attrs?.roofType === '3100' && a.attrs?.function === 'dwelling' && a.attrs?.yearOfConstruction === '1987' && a.attrs?.id === 'gabled', 'attributes kept on the mass');
  ok(b.floors === 3 && b.roofKind === '' && b.pts.length === 4, 'the plain one: 3 floors from storeysAboveGround, no roof stated');
  console.log('== develop');
  ed.modelChange(M.developMass({ guid: a.guid, roof: true }), { label: 'a' });
  let D = S.readDerived(W()), s = OPS.snapshotModel(ed);
  ok(s.walls.length === 8 && D.floors.length === 2 && D.roofs.length === 1 && D.roofs[0].pitch === 35, 'gabled: 8 walls, 2 slabs, the gable roof (' + s.walls.length + ', ' + D.floors.length + ', ' + D.roofs.length + ')');
  ed.modelChange(M.developMass({ guid: b.guid, roof: false }), { label: 'b' });
  D = S.readDerived(W()); s = OPS.snapshotModel(ed);
  ok(s.walls.length === 20 && D.floors.length === 5 && M.readMasses(W()).length === 0, 'plain: 12 more walls and 3 slabs, no masses left (' + s.walls.length + ', ' + D.floors.length + ')');
  ed.undo(); ed.undo();
  ok(M.readMasses(W()).length === 2 && OPS.snapshotModel(ed).walls.length === 0, 'two undos bring both masses back');
  console.log('== classes, attributes, surfaces, colors (MW.1063)');
  const K = await import(path.join(APP, 'cityjson-classes.js'));
  const { cityClassesFixture } = await import('./city-classes-fixture.mjs');
  const { solidsToIfc } = await import(path.join(APP, 'step-ifc.js'));
  const table = { Road: 'IFCCIVILELEMENT', Railway: 'IFCCIVILELEMENT', TransportSquare: 'IFCCIVILELEMENT', Waterway: 'IFCCIVILELEMENT', Bridge: 'IFCCIVILELEMENT', BridgePart: 'IFCCIVILELEMENT', BridgeInstallation: 'IFCCIVILELEMENT', BridgeConstructiveElement: 'IFCCIVILELEMENT',
    Tunnel: 'IFCCIVILELEMENT', TunnelPart: 'IFCCIVILELEMENT', TunnelInstallation: 'IFCCIVILELEMENT', TunnelHollowSpace: 'IFCCIVILELEMENT', WaterBody: 'IFCGEOGRAPHICELEMENT', PlantCover: 'IFCGEOGRAPHICELEMENT', SolitaryVegetationObject: 'IFCGEOGRAPHICELEMENT',
    TINRelief: 'IFCGEOGRAPHICELEMENT', LandUse: 'IFCGEOGRAPHICELEMENT', CityFurniture: 'IFCFURNISHINGELEMENT', BuildingInstallation: 'IFCBUILDINGELEMENTPROXY', BuildingConstructiveElement: 'IFCBUILDINGELEMENTPROXY',
    GenericCityObject: 'IFCBUILDINGELEMENTPROXY', OtherConstruction: 'IFCBUILDINGELEMENTPROXY', Building: 'IFCBUILDINGELEMENTPROXY' };
  ok(Object.entries(table).every(([t, c]) => K.cityjsonClass(t).ifc === c && K.cityjsonClass(t).known), 'the type table: ' + Object.keys(table).length + ' types, 1.1 (GenericCityObject, OtherConstruction) and 2.0 (Waterway, TunnelHollowSpace) among them');
  const xu = K.cityjsonClass('+Thing'), xz = K.cityjsonClass("x\u0000'y");
  ok(!xu.known && xu.ifc === 'IFCBUILDINGELEMENTPROXY' && !xz.known && !/[\u0000-\u001f]/.test(xz.otype), 'an extension type and an unlisted type are proxies, not known');
  ok(K.cityjsonClass('WaterBody').otype === 'WATER' && K.cityjsonClass('TINRelief').predef === '.TERRAIN.' && K.cityjsonClass('toString').known === false, 'water is USERDEFINED WATER, terrain is TERRAIN; an inherited name is not a type');
  const sc = { WallSurface: ['IFCWALL', null], RoofSurface: ['IFCROOF', null], GroundSurface: ['IFCSLAB', '.BASESLAB.'], FloorSurface: ['IFCSLAB', '.FLOOR.'], ClosureSurface: ['IFCBUILDINGELEMENTPROXY', null] };
  ok(Object.entries(sc).every(([k, [c, p]]) => K.surfaceClass(k).ifc === c && K.surfaceClass(k).predef === p), 'surface kinds: wall, roof, slabs, the rest a proxy');
  const rows = K.cityRows('i', Object.fromEntries([...Array(80).keys()].map((n) => ['k' + n, n === 3 ? 'v\u0001' + 'x'.repeat(400) : 'v' + n])), 'Road');
  ok(rows.length === 60 && rows[0][0] === 'id' && rows[1][1] === 'Road' && rows[5][1].length === 250 && !/[\u0000-\u001f]/.test(rows[5][1]) && K.cityRows('i', { ['n'.repeat(300)]: 1 })[1][0].length === 100, 'attribute rows: 60 at most, values 250, names 100, control characters out');
  const fix = JSON.stringify(cityClassesFixture());
  const m1 = C.cityjsonToModel(fix, { title: 'cls' });
  ok(m1.masses === 1 && /IFCBUILDINGELEMENTPROXY\('[^']+',\$,'Building withground','Building mass'/.test(m1.text), 'default: the building with a ground surface is still ONE mass');
  const has = (t, re) => re.test(t);
  ok(has(m1.text, /IFCCIVILELEMENT\('[^']+',\$,'Road road1','CityJSON','Road',#\d+,#\d+,\$\);/) && has(m1.text, /IFCGEOGRAPHICELEMENT\('[^']+',\$,'WaterBody pond1','CityJSON','WATER',#\d+,#\d+,\$,\.USERDEFINED\.\);/)
    && has(m1.text, /IFCGEOGRAPHICELEMENT\([^\n]*'SolitaryVegetationObject tree1','CityJSON','VEGETATION'/) && has(m1.text, /IFCGEOGRAPHICELEMENT\([^\n]*'TINRelief terrain1','CityJSON','TERRAIN'[^\n]*\.TERRAIN\.\);/) && has(m1.text, /IFCCIVILELEMENT\([^\n]*'Bridge bridge1'/), 'road, water, plant, terrain and bridge come in under their classes');
  ok(has(m1.text, /IFCBUILDINGELEMENTPROXY\([^\n]*'\+NoiseBarrier ext1','CityJSON','\+NoiseBarrier'/) && m1.issues.some((i) => i.key === 'unknowntypes' && i.n === 1 && i.names === '+NoiseBarrier'), 'the extension type is a proxy and reported as unknown by name');
  ok(has(m1.text, /IFCWALL\([^\n]*'Building noground walls'/) && has(m1.text, /IFCROOF\([^\n]*'Building noground roof'/) && !has(m1.text, /IFCSLAB/) && m1.issues.some((i) => i.key === 'nofootprint'), 'the building with no ground surface: walls and a roof as separate elements');
  const psets = (t) => [...t.matchAll(/IFCPROPERTYSET\('[^']+',\$,'CadCraft_CityModel'/g)].length;
  ok(psets(m1.text) === 9 && has(m1.text, /IFCPROPERTYSINGLEVALUE\('surface',\$,IFCLABEL\('asphalt'\)/) && has(m1.text, /IFCPROPERTYSINGLEVALUE\('type',\$,IFCLABEL\('Road'\)/) && has(m1.text, /IFCPROPERTYSINGLEVALUE\('depth',\$,IFCLABEL\('2 m'\)/), 'every object has the attribute set with id, type and its attributes (' + psets(m1.text) + ' sets)');
  ok(has(m1.text, /IFCCOLOURRGB\(\$,0\.25,0\.25,0\.28\)/) && has(m1.text, /IFCCOLOURRGB\(\$,0\.1,0\.35,0\.85\)/) && has(m1.text, /IFCSURFACESTYLESHADING\(#\d+,0\.3\)/), 'road and water in their own colors, water 30 percent transparent');
  const m2 = C.cityjsonToModel(fix, { title: 'cls', buildings: 'surfaces' });
  ok(m2.masses === 0 && !has(m2.text, /Building mass/) && has(m2.text, /IFCSLAB\([^\n]*'Building withground ground'[^\n]*\.BASESLAB\./) && has(m2.text, /IFCWALL\([^\n]*'Building withground walls'/) && has(m2.text, /IFCROOF\([^\n]*'Building withground roof'/) && has(m2.text, /IFCWALL\([^\n]*'Building noground walls'/)
    && has(m2.text, /IFCELEMENTASSEMBLY\('[^']+',\$,'Building withground'/), 'Keep the surfaces: wall, roof and ground of both buildings under one assembly each, no mass');
  ok(/IfcCivilElement/.test(m2.facts.counts) && /3 IfcGeographicElement/.test(m2.facts.counts) && /1 IfcSlab/.test(m2.facts.counts), 'the facts count objects by class (' + m2.facts.counts + ')');
  const mix = cityClassesFixture(); mix.CityObjects.road1.geometry[0].material = { visual: { values: [0, 1] } }; mix.CityObjects.road1.geometry[0].boundaries.push([[0, 1, 2, 3]]);
  const m3 = C.cityjsonToModel(JSON.stringify(mix));
  ok(m3.issues.some((i) => i.key === 'mixedcolors' && i.n >= 1), 'two colors in one element: counted');
  const plain = cityClassesFixture(); for (const o of Object.values(plain.CityObjects)) { if (o.type === 'Building') for (const g of o.geometry) { delete g.semantics; delete g.material; } }
  const m4 = C.cityjsonToModel(JSON.stringify(plain), { buildings: 'surfaces' });
  ok(has(m4.text, /IFCBUILDINGELEMENTPROXY\([^\n]*'Building withground','CityJSON','Building'/) && !has(m4.text, /IFCWALL/), 'a building with no semantics is one proxy');
  const ev = JSON.stringify(cityClassesFixture()).replace('Main Street', "a'b\\u0001\\\\c");
  ok(has(C.cityjsonToModel(ev).text, /IFCLABEL\('a''b \\\\c'\)/), 'attribute text is escaped for the IFC string');
  const sol = [{ name: 'a', positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }], plainText = solidsToIfc(sol, { title: 't' });
  ok(/IFCBUILDINGELEMENTPROXY\('[^']+',\$,'a','',\$,#\d+,#\d+,\$,\$\);/.test(plainText) && !/PROPERTYSET|STYLEDITEM/.test(plainText), 'a plain solid (STEP, OBJ readers) is written as before');
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(new TextEncoder().encode(m1.text));
  const ed2 = new IfcEditor(WebIFC, eng2), cnt = (t) => ed2.api.GetLineIDsWithType(ed2.mid, t).size();
  ok(cnt(WebIFC.IFCCIVILELEMENT) === 2 && cnt(WebIFC.IFCGEOGRAPHICELEMENT) === 3 && cnt(WebIFC.IFCWALL) === 1 && cnt(WebIFC.IFCROOF) === 1, 'the reader loads them as civil elements, geographic elements, wall and roof');
  console.log('== command line (MW.1063)');
  const cp = await import('node:child_process'), os = await import('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cj1063-'));
  fs.writeFileSync(path.join(tmp, 'fixture.city.json'), fix); fs.writeFileSync(path.join(tmp, 'plain.json'), '{"a":1}');
  const cli = (...a) => { const r = cp.spawnSync('node', [path.join(ROOT, 'tools/cli/cadcraft.mjs'), 'convert', ...a], { encoding: 'utf8', timeout: 60000, cwd: tmp }); return r; };
  const c1 = cli('fixture.city.json', 'out.ifc'), c2 = cli('fixture.city.json', 'out2.ifc', '--buildings', 'surfaces'), c3 = cli('plain.json', 'out3.ifc', '--buildings', 'masses'), c4 = cli('fixture.city.json', 'out4.ifc', '--buildings', 'x');
  const o1 = fs.readFileSync(path.join(tmp, 'out.ifc'), 'utf8'), o2 = fs.readFileSync(path.join(tmp, 'out2.ifc'), 'utf8');
  ok(c1.status === 0 && /IFCCIVILELEMENT/.test(o1) && /Building mass/.test(o1) && /IFCWALL/.test(o1), 'convert city.json to ifc: classes and one mass');
  ok(c2.status === 0 && !/Building mass/.test(o2) && /IFCSLAB/.test(o2), '--buildings surfaces: no mass, surfaces');
  ok(c3.status === 1 && /not a CityJSON file/.test(c3.stderr) && !fs.existsSync(path.join(tmp, 'out3.ifc')), 'a plain JSON file is refused in words, exit 1, nothing written');
  ok(c4.status === 2 && /masses or surfaces/.test(c4.stderr), 'a wrong --buildings word is a usage error, exit 2');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(good + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}

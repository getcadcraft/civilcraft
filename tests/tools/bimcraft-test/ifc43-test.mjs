/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc43-test.mjs: IFC 4.3 in BimCraft (IFC 4.3 across the suite, 0.11), DOM-free:
 *   node bin/test-bimcraft.mjs --ifc43
 * 1. The save choice (ifc-schema-pick.js): IFC4 -> 4.3 through convertIfc with every note shown; a 2x3 file goes to IFC4 or 4.3 (upgrade23.js), never back.
 * 2. A 4.3 model opened and edited through the real editing API (walls, doors, floors, roof, columns, grids, annotations, pset edits,
 *    Report as, handover documents, delete, undo), saved, and conformed against its own schema (lib/ifc/conform.js) and IfcOpenShell.
 * 3. CivilCraft's 4.3 file (alignments + corridor): listed with start station, length, profile, cant; every alignment line byte for byte
 *    through a save that edited something else; conform and IfcOpenShell no worse than before.
 */
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export async function ifc43Mode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { conform } = await imp('lib/ifc/conform.js');
  const { convertIfc, schemaOf } = await imp('lib/ifc/convert.js');
  const dec = (b) => new TextDecoder('latin1').decode(b);
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const py = path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), val = path.join(ROOT, 'tools/ifc-test/ifcopenshell-errors.py');
  const haveOs = fs.existsSync(py) && fs.existsSync(val);
  const osErrors = (bytes) => { if (!haveOs) return null; const tmp = path.join('/tmp', 'ifc43-' + process.pid + '-' + Math.random().toString(36).slice(2) + '.ifc'); fs.writeFileSync(tmp, bytes); try { return Number(execFileSync(py, ['-I', val, tmp], { encoding: 'utf8' }).trim()); } finally { fs.rmSync(tmp, { force: true }); } };
  const lv = (n, h) => N.stackLevels(n, h, (i) => 'Level ' + (i + 1));
  const ifc4 = new TextEncoder().encode(N.newBuilding({ name: 'Four three', levels: lv(2, 3000), fileName: 'm.ifc', now: new Date('2026-11-01T12:00:00Z') }));

  const up0 = () => convertIfc(ifc4, 'IFC4X3_ADD2').bytes;
  const SP = await import(path.join(APP, 'ifc-schema-pick.js'));
  const { IFC2X3_SMALL } = await import(path.join(ROOT, 'tools/bimcraft-test/ops-test.mjs'));

  console.log('== The save choice (ifc-schema-pick.js)');
  ok(SP.fileSchemaName(ifc4) === 'IFC4' && SP.fileSchemaName(up0()) === 'IFC4X3' && SP.fileSchemaName('IFC4X3_ADD2') === 'IFC4X3' && SP.fileSchemaName(new TextEncoder().encode(IFC2X3_SMALL)) === 'IFC2X3', 'the file family is read from FILE_SCHEMA or a schema name');
  ok(SP.choicesFor('IFC4').map((c) => c.key).join() === 'IFC4,IFC4X3_ADD2' && SP.choicesFor('IFC4X3').map((c) => c.key).join() === 'IFC4X3_ADD2' && SP.choicesFor('IFC2X3').map((c) => c.key).join() === 'IFC2X3,IFC4,IFC4X3_ADD2', 'an IFC4 file: IFC4 or 4.3; a 4.3 file: 4.3 only (no downgrade); an IFC2X3 file: IFC2x3, IFC4 or 4.3');
  ok(SP.choicesFor('IFC4').every((c) => /^ifc\.schema\./.test(c.label)) && SP.defaultKeyFor('IFC4', '') === 'IFC4' && SP.defaultKeyFor('IFC4', 'IFC4X3_ADD2') === 'IFC4X3_ADD2' && SP.defaultKeyFor('IFC4X3', 'IFC4') === 'IFC4X3_ADD2' && SP.defaultKeyFor('IFC2X3', 'IFC4X3_ADD2') === 'IFC2X3', 'the default stays IFC4 (a remembered pick of 4.3 is kept for the next IFC4 file); a 4.3 file stays 4.3; a 2x3 file stays 2x3');
  const small = new Uint8Array(fs.readFileSync(path.join(ROOT, 'fixtures/bimcraft/small-house.ifc')));
  const same = await SP.convertForSave(small, 'IFC4');
  ok(same.ok && !same.converted && same.bytes === small && same.problems.length === 0, 'IFC4 saved as IFC4: the bytes as they are, cc-ifc\'s converter not involved');
  const r43 = await SP.convertForSave(small, 'IFC4X3_ADD2');
  ok(r43.ok && r43.converted && r43.schema === 'IFC4X3' && SP.fileSchemaName(r43.bytes) === 'IFC4X3' && conform(r43.bytes).ok, 'IFC4 saved as IFC 4.3: converted, and it conforms to the 4.3 schema', conform(r43.bytes).errors?.slice(0, 3));
  ok(Array.isArray(r43.problems) && r43.problems.every((p) => p.code && p.severity && p.text), 'every note carries a code, a severity and words', r43.problems.slice(0, 2));
  const own = await SP.convertForSave(r43.bytes, 'IFC4X3_ADD2');
  ok(own.ok && !own.converted && own.bytes === r43.bytes, 'a 4.3 file saved as 4.3: unchanged');
  const x23 = new TextEncoder().encode(IFC2X3_SMALL);
  const r23 = await SP.convertForSave(x23, 'IFC4X3_ADD2');
  const x23c = await import(path.join(ROOT, 'lib/ifc/conform.js'));
  ok(r23.ok && r23.converted && r23.schema === 'IFC4X3' && x23c.conform(r23.bytes).ok, 'an IFC2X3 file asked for 4.3: moved up through IFC4 and conforms to 4.3', r23.problems.filter((p) => p.severity === 'error'));
  const r23b = await SP.convertForSave(x23, 'IFC4');
  ok(r23b.ok && r23b.converted && r23b.schema === 'IFC4' && x23c.conform(r23b.bytes).ok, 'an IFC2X3 file asked for IFC4: moved to IFC4 and conforms', r23b.problems.filter((p) => p.severity === 'error'));
  const d43 = await SP.convertForSave(r43.bytes, 'IFC4');
  ok(!d43.ok && d43.bytes === r43.bytes, 'a 4.3 file asked for IFC4: refused (no downgrade), unchanged');
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  for (const k of ['ifc.schema.label', 'ifc.schema.43', 'ifc.schema.4', 'ifc.schema.2x3', 'ifc.schema.note.43', 'ifc.schema.problems', 'ifc.schema.save.43', 'ifc.schema.save.keep', 'ifc.schema.problems.title', 'ifc.schema.failed', 'ifc.schema.more', 'ifc.schema.sev.error', 'ifc.schema.sev.warning', 'ifc.schema.sev.info']) ok(typeof en[k] === 'string', 'language file: ' + k);
  ok(en['ifc.schema.43'] === 'IFC 4.3 (ADD2)' && en['ifc.schema.4'] === 'IFC4 (ADD2 TC1)' && en['ifc.schema.problems'] === '{n} notes about the conversion', 'the words are the suite\'s shared ones');

  console.log('== Report as: the open file\'s schema table decides');
  const RC = await import(path.join(APP, 'report-as-core.js'));
  const { schemaFor } = await imp('lib/ifc/schema.js');
  const s43 = schemaFor('IFC4X3');
  let badType = 0, badClass = 0;
  for (const g of ['horizontal', 'vertical', 'linear']) for (const drawn of { horizontal: ['IfcSlab'], vertical: ['IfcWall'], linear: ['IfcColumn'] }[g]) for (const c of RC.classesFor(drawn, 'IFC4X3_ADD2')) {
    const e = s43.entity(c.cls.toUpperCase());
    if (!e || e.abstract) { badClass++; continue; }
    const a = e.attrs.find((x) => x.name === 'PredefinedType'), en2 = a ? new Set(String(s43.table.typ[a.t.tname][2]).split(';')) : null;
    for (const ty of c.types) if (!en2 || !en2.has(ty)) badType++;
  }
  ok(badType === 0 && badClass === 0, 'every class and predefined type "Report as" offers for a 4.3 file is in the 4.3 schema', { badType, badClass });
  ok(RC.TARGETS.IfcBuildingElementProxy.v4.includes('PROVISIONFORSPACE') && !RC.TARGETS.IfcBuildingElementProxy.v4.includes('PROVISIONSPACE') && RC.targetOk('IfcBuildingElementProxy', 'PROVISIONFORSPACE', 'IFC4') && RC.targetOk('IfcBuildingElementProxy', 'PROVISIONFORSPACE', 'IFC4X3_ADD2'), 'the proxy type is PROVISIONFORSPACE in IFC4 and 4.3 (it was misspelt)');

  console.log('== A 4.3 model, edited through the real editing API');
  const up = convertIfc(ifc4, 'IFC4X3_ADD2');
  ok(up.converted && schemaOf(up.bytes) === 'IFC4X3' && conform(up.bytes).ok, 'a new building moved to 4.3 conforms', conform(up.bytes).errors?.slice(0, 3));
  const baseOs = osErrors(up.bytes);
  const ed = await open(up.bytes);
  ok(/^IFC4X3/.test(ed.api.GetModelSchema(ed.mid)), 'it opens as IFC4X3');
  const snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0].guid, L2 = snap.levels[1].guid;
  const step = (label, o) => { try { return ed.modelChange(o, { label }); } catch (e) { ok(false, label + ' threw', e.key || e.message); return null; } };
  const P = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
  step('walls', OPS.drawWalls({ storey: L1, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: L2 }));
  const walls = OPS.snapshotModel(ed).walls;
  step('door', OPS.placeOpening({ wall: walls[0].guid, typeKey: 'door-single', offset: 1000, face: 'left' }));
  step('window', OPS.placeOpening({ wall: walls[1].guid, typeKey: 'win-double-hung', face: 'right' }));
  step('floor', OPS.placeFloor({ storey: L1, seed: [3000, 2000], mode: 'room', kind: 'concrete' }));
  step('ceiling', OPS.placeCeiling({ storey: L1, seed: [3000, 2000], mode: 'room', height: 2700 }));
  step('roof', OPS.placeRoof({ storey: L1, seed: [3000, 2000], pitch: 30, overhang: 300, edges: '' }));
  const MC = await import(path.join(APP, 'model-columns.js')), MG = await import(path.join(APP, 'model-grids.js')), RP = await import(path.join(APP, 'model-ramps.js'));
  const DR = await import(path.join(APP, 'drafting.js')), WP = await import(path.join(APP, 'model-workplane.js')), SC = await import(path.join(APP, 'model-site-constraints.js'));
  const MEP = await import(path.join(APP, 'mep-model.js')), RA = await import(path.join(APP, 'report-as.js')), HD = await import(path.join(APP, 'handover-docs.js'));
  const MP = await import(path.join(APP, 'model-picture.js'));
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const frame = { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] };
  step('columns', MC.placeColumns({ storey: L1, points: [[1000, 1000], [5000, 1000]], width: 300, depth: 300 }));
  step('grid', MG.placeGrid({ storey: L1, axes: MG.gridLayout({ origin: [0, 0], angle: 0, u: { count: 3, spacing: 4000 }, v: { count: 2, spacing: 5000 }, extend: 1500 }) }));
  step('ramp', RP.placeRamp({ storey: L1, start: [8000, 0], angle: 90, rise: 600, width: 1200 }));
  step('drafting lines', DR.addDrafting({ level: L1, view: 'plan:' + L1, kind: 'lines', pts: [[0, 0], [2000, 0], [2000, 1500]] }));
  step('drafting hatch', DR.addDrafting({ level: L1, view: 'plan:' + L1, kind: 'hatch', pts: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]], pattern: 'cross', scale: 2 }));
  step('picture', MP.addPicture({ storey: L1, bytes: png, name: 'site.png' }));
  step('site constraint', SC.addConstraint({ storey: L1, kind: 'servitude', shape: 'strip', pts: [[30000, 0], [30000, 30000]], width: 3000, servitude: 'sewer', name: 'Sewer' }));
  step('pipe run', MEP.placeRun({ storey: L1, kind: 'pipe', system: 'cw', mat: 'copper', cls: 'L', size: '1/2', points: [[0, 0, 2400], [10000, 0, 2400]], slope: 0 }));
  step('model line', WP.addModelLine({ storey: L1, kind: 'polyline', pts: [[0, 0], [1000, 0], [1000, 1000]], frame }));
  step('model text', WP.addModelText({ storey: L1, text: 'Note', at: [100, 100], frame, polys: [{ outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] }] }));
  step('reference plane', WP.addRefPlane({ storey: L1, length: 3000, frame }));
  step('handover document', HD.addHandoverOp({ kind: 'completion', title: 'Completion certificate', location: 'cert.pdf' }));
  const F = await import(path.join(APP, 'model-floors.js')), { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  step('drawn floor', F.placeDrawnFloor({ storey: L1, points: [[0, 5000], [3000, 5000], [3000, 7000], [0, 7000]], kind: 'concrete', thickness: 200 }));
  const slabGuid = F.readDrawnFloors(new ModelWriter(ed.W, ed.api, ed.mid))[0]?.guid;
  step('report a floor as a covering', RA.setReportAs([slabGuid], { cls: 'IfcCovering', type: 'FLOORING' }));
  step('change a wall', OPS.changeWall(walls[2].guid, { height: 2800 }));
  step('delete a wall', OPS.removeWalls([walls[3].guid]));
  const out1 = ed.save();
  const t1 = dec(out1);
  ok(schemaOf(out1) === 'IFC4X3', 'saved: still FILE_SCHEMA IFC4X3_ADD2 (no downgrade)');
  const c1 = conform(out1);
  ok(c1.ok, 'after walls, doors, floor, ceiling, roof, columns, grid, ramp, drafting, picture, site, pipe, model lines and text, reference plane, handover document, Report as, edit and delete: the 4.3 file conforms', c1.errors?.slice(0, 8));
  ok(/#\d+=IFCCOVERING\([^;]*\.FLOORING\./.test(t1), 'Report as wrote the floor as IfcCovering FLOORING in the 4.3 file');
  ok(!/IFCSLABSTANDARDCASE|IFCCOLUMNSTANDARDCASE|IFCPRESENTATIONSTYLEASSIGNMENT|IFCCALENDARDATE/.test(t1), 'no class 4.3 dropped is written');
  ok(/IFCANNOTATION\([^;]*,\.USERDEFINED\.\);/.test(t1) || /IFCANNOTATION\([^;]*\$\);/.test(t1), 'IfcAnnotation lines carry their 4.3 PredefinedType slot');
  ok(!/IFCCOUNTMEASURE\(\d+\.\)/.test(t1) && !/IFCQUANTITYCOUNT\([^;]*,\d+\.,\$\)/.test(t1), 'no count is written with a decimal point (IfcCountMeasure is an integer in 4.3)');
  {
    const L = await import(path.join(APP, 'libitem.js'));
    const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/library/fixtures/plate-variants.item.json'), 'utf8'));
    const mk = (cls, predefined, n) => ({ ...base, uuid: '5555555' + n + '-5555-4555-8555-555555555555', version: 1, license: { id: 'CC0-1.0', holder: 'Test' }, ifc: { class: cls, predefined } });
    const inf = ed.placer().info();
    let made = 0;
    for (const [i, [cls, pd]] of [['IfcBuildingElementProxy', 'NOTDEFINED'], ['IfcBoiler', 'WATER'], ['IfcFurniture', 'TABLE'], ['IfcLightFixture', 'POINTSOURCE']].entries()) {
      try { ed.placeItem(mk(cls, pd, i), { storey: inf.storeys[0].id, x: 1000 + i * 2500, y: 6000, rot: 0, itemNumber: String(i + 1), quantity: 1, library: 'librarycraft', sha256: 'a'.repeat(64) }); made++; }
      catch (e) { ok(false, 'Library item ' + cls + ' placed in the 4.3 file', e.key || e.message); }
    }
    ok(made === 4, 'four Library items (proxy, boiler, table, light) placed in the 4.3 file through placeItem');
    const t2 = dec(ed.save());
    ok(/IFCBOILER\(/.test(t2) && /IFCFURNITURE\(/.test(t2) && conform(ed.save()).ok, 'they are written with their own 4.3 classes and the file conforms', conform(ed.save()).errors?.slice(0, 4));
  }
  const out1b = ed.save();
  const e1 = await open(out1);
  ok(/^IFC4X3/.test(e1.api.GetModelSchema(e1.mid)) && OPS.snapshotModel(e1).walls.length === 3, 'the saved 4.3 file reopens as 4.3 with its three walls');
  ed.undo(); ed.undo();
  const out2 = ed.save();
  ok(conform(out2).ok, 'after two undos the file conforms again', conform(out2).errors?.slice(0, 3));
  const osAfter = osErrors(out1b);
  if (haveOs) ok(osAfter <= baseOs, 'IfcOpenShell: the edited 4.3 file has no more errors than the file it started from (' + baseOs + ' -> ' + osAfter + ')');
  else console.log('  (IfcOpenShell venv not on this machine: skipped)');

  console.log('== CivilCraft\'s 4.3 file: alignments listed, drawn, carried');
  const AL = await import(path.join(APP, 'alignments-bim.js')), A3 = await import(path.join(APP, 'alignments-3d.js'));
  const civil = new Uint8Array(fs.readFileSync(path.join(ROOT, 'tools/civilcraft-test/fixtures/ifc/demo-4x3.ifc')));
  const ec = await open(civil);
  ok(/^IFC4X3/.test(ec.api.GetModelSchema(ec.mid)), 'it opens as IFC4X3');
  const file = ec.api.file(ec.mid);
  const als = AL.readAlignments(file);
  ok(als.length === 1 && als[0].name === 'Main road', 'one alignment, named', als.map((a) => a.name));
  ok(Math.abs(als[0].length - 918.885) < 0.01 && als[0].start === 1000 && Math.abs(als[0].end - 1918.885) < 0.01, 'length 918.885 m, start station 1+000.00, end 1+918.89', { length: als[0].length, start: als[0].start });
  ok(AL.stationText(1000) === '1+000.00' && AL.stationText(1918.8861) === '1+918.89' && AL.stationText(12.5) === '0+012.50', 'stations are written 1+000.00');
  ok(als[0].hasProfile && als[0].segments.vertical === 5 && als[0].segments.horizontal === 8 && !als[0].hasCant && als[0].referents.length === 31, 'it has a vertical profile (5 segments), 8 horizontal segments, no cant, 31 referents', als[0]);
  const withCant = new TextEncoder().encode(dec(civil).replace('ENDSEC;\nEND-ISO-10303-21;', "#9001=IFCALIGNMENTCANT('2pqLRWCm5yF_iun5pHshw1',$,$,$,$,$,$,1.5);\n#9002=IFCRELNESTS('2rdpD8Q5A3gGR1GmUJNKO1',$,$,$,#118,(#9001));\nENDSEC;\nEND-ISO-10303-21;"));
  ok(withCant.length > civil.length && AL.readAlignments((await open(withCant)).api.file(0)).some((a) => a.hasCant), 'an alignment with an IfcAlignmentCant nested in it is listed with cant');
  const ln = A3.alignmentLines(file);
  ok(ln.length === 1 && ln[0].pts.length > 50 && ln[0].pts.every((q) => q.every(Number.isFinite)), 'the alignment is sampled into a line for the 3D view', ln[0]?.pts.length);
  const span = Math.hypot(ln[0].pts[0][0] - ln[0].pts.at(-1)[0], ln[0].pts[0][1] - ln[0].pts.at(-1)[1]) / 1000;
  ok(span > 500 && span < 1000, 'the line runs the length of the road (' + Math.round(span) + ' m chord, in millimetres)');
  ok(A3.alignmentLines(ed.api.file(ed.mid)).length === 0, 'a building has no alignment lines');
  const lines = (b) => { const m = new Map(); for (const l of dec(b).split('\n')) { const x = /^#(\d+)=/.exec(l); if (x) m.set(x[1], l); } return m; };
  const before = lines(civil);
  const kerb = [...before].find(([, l]) => /^#\d+=IFCKERB\(/.test(l))[0];
  ec.setAttribute(Number(kerb), 'Name', 'Kerb, edited');
  const saved = ec.save();
  const after = lines(saved);
  const changed = [...before.keys()].filter((k) => before.get(k) !== after.get(k));
  const ALIGN = /^#\d+=(IFCALIGNMENT\w*|IFCREFERENT|IFCCURVESEGMENT|IFCGRADIENTCURVE|IFCSEGMENTEDREFERENCECURVE|IFCRELNESTS|IFCRELPOSITIONS|IFCLINEARPLACEMENT|IFCPOINTBYDISTANCEEXPRESSION|IFCPROPERTYSET|IFCPROPERTYSINGLEVALUE|IFCRELDEFINESBYPROPERTIES)\(/;
  const alignLines = [...before].filter(([, l]) => ALIGN.test(l)).map(([k]) => k);
  ok(alignLines.length > 100, 'there are ' + alignLines.length + ' alignment, referent, curve-segment, nesting and property lines to keep');
  ok(alignLines.every((k) => before.get(k) === after.get(k)), 'after a save that renamed a kerb every one of them is byte for byte as it was');
  ok(changed.length === 1 && changed[0] === kerb && after.size === before.size, 'the only line that changed is the kerb\'s (' + changed.join(',') + ' of ' + before.size + ')');
  ok(schemaOf(saved) === 'IFC4X3', 'the saved file is still IFC4X3_ADD2');
  const cb = conform(civil), ca = conform(saved);
  ok(ca.errors.length <= cb.errors.length, 'conform: ' + cb.errors.length + ' errors before, ' + ca.errors.length + ' after', ca.errors.slice(0, 3));
  if (haveOs) { const ob = osErrors(civil), oa = osErrors(saved); ok(oa <= ob, 'IfcOpenShell: ' + ob + ' errors before, ' + oa + ' after'); }
  const e2c = await open(saved);
  ok(AL.readAlignments(e2c.api.file(e2c.mid))[0].start === 1000, 'the saved file lists the same alignment');

  console.log('== An IFC4 model edited and saved as IFC 4.3');
  const e3 = await open(ifc4);
  e3.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(e3).levels[0].guid, segs: [{ a: [0, 0], b: [3000, 0] }], typeKey: 'ext-2x6' }), { label: 'wall' });
  const r3 = await SP.convertForSave(e3.save(), 'IFC4X3_ADD2');
  ok(r3.ok && conform(r3.bytes).ok && (await open(r3.bytes)).api.GetModelSchema(0).startsWith('IFC4X3'), 'an IFC4 model edited and saved as 4.3 conforms and opens as 4.3', conform(r3.bytes).errors?.slice(0, 3));

  console.log(good + ' passed, ' + bad + ' failed');
  return bad ? 1 : 0;
}

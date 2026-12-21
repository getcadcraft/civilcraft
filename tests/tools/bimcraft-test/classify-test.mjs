/* SPDX-License-Identifier: Apache-2.0 */
/**
 * classify-test.mjs — classification codes on drawn elements, on a real IFC model (0.10 BK.94, session bk-content-10), DOM-free:
 *   node bin/test-bimcraft.mjs --classify
 * A 6000 x 4000 room on one level: four walls, a door, a window, a floor, a roof. Codes are set on elements and on a type, saved,
 * reopened, read by the file reader other code uses (ifc/api.js getClassifications, roundtrip.js classificationIndex), in IFC4 and IFC2X3.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function classifyMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, n = 0;
  const ok = (cond, label, detail = '') => { n++; if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const CM = await import(path.join(APP, 'classify-model.js'));
  const CO = await import(path.join(APP, 'classify-ops.js'));
  const C = await import(path.join(APP, 'classify/classify.js'));
  const SCH = await import(path.join(APP, 'model-schedule.js'));
  const CS = await import(path.join(APP, 'classify-schedule.js'));
  const RT = await import(path.join(APP, 'roundtrip.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const dec = (b) => new TextDecoder().decode(b);
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  const count = (txt, re) => (txt.match(re) || []).length;
  const data = (f) => JSON.parse(fs.readFileSync(path.join(APP, 'classify/data', f), 'utf8'));

  // ---------------------------------------------------------------------------------------------------- the packs (data, not code)
  console.log('== the code lists are data packs');
  const index = data('index.json');
  const packs = index.packs.map((p) => C.readPack(fs.readFileSync(path.join(APP, 'classify/data', p.file), 'utf8')));
  ok(packs.length === 3 && packs.every((p) => p.ok), 'three bundled packs read and pass the pack check', packs.map((p) => p.error));
  ok(packs.every((p) => p.pack.system === 'uniclass' && p.pack.redistributable === true && p.pack.source.licence === 'CC BY-ND 4.0' && /^https:\/\/identifier\.buildingsmart\.org\//.test(p.pack.source.url) && /^\d{4}-\d\d-\d\d$/.test(p.pack.source.fetched) && p.pack.edition && p.pack.verified === false),
    'each bundled pack is Uniclass and says its source address, licence (CC BY-ND 4.0), edition and fetch date; none is marked verified');
  ok(index.packs.every((p, i) => p.rows === packs[i].pack.rows.length) && packs[0].pack.rows.length === 81 && packs[1].pack.rows.length === 2272 && packs[2].pack.rows.length === 7547, 'row counts as fetched: EF 81, Ss 2272, Pr 7547');
  ok(C.SYSTEMS.map((s) => s.id).join() === 'uniclass,omniclass,uniformat' && C.SYSTEMS.filter((s) => s.bundled).map((s) => s.id).join() === 'uniclass' && !index.packs.some((p) => p.system !== 'uniclass'),
    'three systems; only Uniclass has a bundled table (OmniClass and UniFormat: none in the app)');
  const px = C.packIndex(packs.map((p) => p.pack));
  ok(px.find('uniclass', 'EF_25_10')?.title === 'Walls' && px.find('uniclass', 'ef_30_10')?.title === 'Roofs' && px.find('uniclass', 'Ss_25_30_95')?.title === 'Window systems' && px.find('uniclass', 'XX_99') === null && px.find('omniclass', '21-02 20') === null,
    'lookup: EF_25_10 Walls, EF_30_10 Roofs, Ss_25_30_95 Window systems; an unknown code and a system with no pack give nothing');
  const hits = px.search('uniclass', 'curtain wall', 10);
  ok(hits.length > 0 && hits.some((h) => h.code === 'Ss_25_10_20') && px.search('uniclass', 'EF_25', 10)[0].code === 'EF_25' && px.search('omniclass', 'wall').length === 0, 'search by words and by the start of a code', hits.slice(0, 3));
  // an office's own table from CSV (made-up rows: these are NOT real codes of any publisher)
  const csv = 'My office table\r\nIssued 2026\r\n\r\nNumber,Title,Notes\r\n"99-01 00 00","Test, walls",x\r\n99-02 00 00,Test roofs,\r\n99-02 00 00,Twice,\r\n=SUM(1),bad,\r\n,empty code,\r\n';
  const own = C.packFromCsv(csv, { system: 'omniclass', name: 'Office table', edition: '2026', source: 'Our licensed copy' });
  ok(own.ok && own.pack.rows.length === 3 && own.pack.rows[0][0] === '99-01 00 00' && own.pack.rows[0][1] === 'Test, walls' && own.skipped === 2 && own.columns.header && own.pack.redistributable === false && own.pack.system === 'omniclass',
    'CSV import: the header row is found under two title lines, quoted commas kept, a repeated code and an empty code skipped; the pack is marked not redistributable', own.ok ? [own.pack.rows, own.skipped] : own.error);
  const again = C.readPack(JSON.stringify(own.pack));
  ok(again.ok && JSON.stringify(again.pack) === JSON.stringify(own.pack) && C.packFromCsv(C.packToCsv(own.pack), { system: 'omniclass', name: 'Office table', edition: '2026', source: 'Our licensed copy' }).pack.rows.length === 3, 'a pack file reads back the same; CSV out and in keeps the rows');
  ok(C.packFromCsv('A1010;Standard Foundations\nA1020;Special Foundations\n', { system: 'uniformat' }).pack?.rows.length === 2 && C.packFromCsv('', { system: 'uniformat' }).ok === false && C.packFromCsv('a,b', { system: 'nope' }).error === 'system', 'CSV without a header: first two columns; semicolons read; nothing to read and an unknown system are refused');
  ok(!C.readPack({ format: C.PACK_FORMAT, version: 1, system: 'uniclass', source: { name: 'x' }, rows: [['A', '<script>x</script>']] }).ok && !C.readPack({ format: C.PACK_FORMAT, version: 1, system: 'uniclass', rows: [['A', 'b']] }).ok && !C.readPack({ format: C.PACK_FORMAT, version: 2, system: 'uniclass', source: { name: 'x' }, rows: [['A', 'b']] }).ok && C.readPack('{').error === 'json',
    'refused: markup in a title, a pack that does not say its source, another version, broken JSON');
  ok(C.systemOf('Uniclass 2015') === 'uniclass' && C.systemOf('Uniclass2015 Ss') === 'uniclass' && C.systemOf('OmniClass Table 21') === 'omniclass' && C.systemOf('UNIFORMAT II') === 'uniformat' && C.systemOf('Our office codes') === null && C.systemOf('') === null, 'a file\'s classification name is read as its system');
  ok(C.codeLooksRight('uniclass', 'EF_25_10') && !C.codeLooksRight('uniclass', '21-02 20') && C.codeLooksRight('omniclass', '21-02 20 10') && C.codeLooksRight('uniformat', 'B2010') && C.codeLooksRight('uniformat', '') && C.cleanCode('  B2010\u0007 \n') === 'B2010', 'the shape hint knows each system; a code is cleaned of control characters');
  const defs = C.readDefaults(data('defaults-uniclass.json'));
  ok(defs && defs.verified === false && Object.values(defs.classes).every((c) => px.find('uniclass', c)) && C.defaultFor(defs, 'IfcWallStandardCase') === 'EF_25_10' && C.defaultFor(defs, 'IfcSlab', 'ROOF') === 'EF_30_10' && C.defaultFor(defs, 'IfcSlab', 'FLOOR') === 'EF_30_20' && C.defaultFor(defs, 'IfcCovering', 'CEILING') === null,
    'default codes by class: every one is a code of the bundled table; wall EF_25_10, roof slab EF_30_10, floor slab EF_30_20, no default where the table has no fit (ceiling); marked unverified');

  // ---------------------------------------------------------------------------------------------------- a drawn model
  for (const schema of ['IFC4', 'IFC2X3']) {
    console.log('== ' + schema + ': codes on drawn elements');
    let ed;
    if (schema === 'IFC4') ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Classified', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-11-11T12:00:00Z') })));
    else ed = await boot(fs.readFileSync(path.join(ROOT, 'tools/detailcraft-test/fixtures', 'ios-steel-ifc2x3.ifc')));
    const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const L1 = OPS.snapshotModel(ed).levels[0];
    const before0 = count(dec(ed.save()), /IFCRELASSOCIATESCLASSIFICATION\(/g);
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }));
    let snap = OPS.snapshotModel(ed);
    const [s, e, nn, wv] = snap.walls;
    ed.modelChange(OPS.placeOpening({ wall: s.guid, typeKey: 'door-single', offset: 1000, sill: 0 }));
    ed.modelChange(OPS.placeOpening({ wall: nn.guid, typeKey: 'win-fixed', offset: 2000, width: 1500, height: 1200, sill: 900 }));
    ed.modelChange(OPS.placeFloor({ storey: L1.guid, seed: [3000, 2000], mode: 'building' }));
    ed.modelChange(OPS.placeRoof({ storey: L1.guid, seed: [3000, 2000], pitch: 30 }));
    snap = OPS.snapshotModel(ed);
    const door = snap.openings.find((o) => o.kind === 'door'), win = snap.openings.find((o) => o.kind === 'window');
    const floor = snap.derived.floors[0], roof = snap.derived.roofs[0];
    ok(snap.walls.length === 4 && door && win && floor && roof, 'four walls, a door, a window, a floor and a roof are drawn');
    ok(count(dec(ed.save()), /IFCRELASSOCIATESCLASSIFICATION\(/g) === before0 && CM.readProjectClassification(W()).systems.length === 0, 'nothing is classified until someone says so (no relation written, no system chosen)');
    const codes = (g) => { const w = W(); return CM.codesOf(w, CM.anyByGuid(w)(g)); };

    // an element's own code
    let steps = ed.changes.length;
    ed.modelChange(CO.setClassification([s.guid], { system: 'uniclass', code: 'EF_25_10', title: 'Walls' }), { label: 'Classification' });
    ok(ed.changes.length === steps + 1 && codes(s.guid).effective.uniclass?.code === 'EF_25_10' && codes(s.guid).effective.uniclass.from === 'element' && codes(s.guid).effective.uniclass.title === 'Walls' && !codes(e.guid).effective.uniclass, 'one wall gets EF_25_10 (one undo step); the other walls have none');
    // three systems side by side, typed codes with no table behind them
    ed.modelChange(CO.setClassification([s.guid], { system: 'uniformat', code: 'B2010' }));
    ed.modelChange(CO.setClassification([s.guid], { system: 'omniclass', code: '21-02 20 10' }));
    let c = codes(s.guid);
    ok(c.effective.uniclass.code === 'EF_25_10' && c.effective.uniformat.code === 'B2010' && c.effective.omniclass.code === '21-02 20 10', 'the same wall carries a code in each of the three systems (the two with no bundled table take the typed code)', c.effective);
    // several elements at once share one reference
    ed.modelChange(CO.setClassification([e.guid, nn.guid, wv.guid], { system: 'uniformat', code: 'B2010' }));
    let txt = dec(ed.save());
    ok(count(txt, /IFCCLASSIFICATIONREFERENCE\([^;]*'B2010'/g) === 1 && count(txt, /IFCCLASSIFICATION\(/g) === (schema === 'IFC4' ? 3 : 3) && [e, nn, wv].every((x) => codes(x.guid).effective.uniformat?.code === 'B2010'),
      'three more walls get B2010: one IfcClassificationReference for the code, one IfcClassification per system', [count(txt, /IFCCLASSIFICATIONREFERENCE\([^;]*'B2010'/g), count(txt, /IFCCLASSIFICATION\(/g)]);
    ok(schema === 'IFC4' ? /IFCCLASSIFICATION\('NBS',\$,\$,'Uniclass 2015',\$,\$,\$\)/.test(txt) && /IFCCLASSIFICATIONREFERENCE\(\$,'EF_25_10','Walls',#\d+,\$,\$\)/.test(txt)
      : /IFCCLASSIFICATION\('NBS','not stated',\$,'Uniclass 2015'\)/.test(txt) && /IFCCLASSIFICATIONREFERENCE\(\$,'EF_25_10','Walls',#\d+\)/.test(txt),
      schema + ' lines as the schema writes them (system name, publisher, code in ' + (schema === 'IFC4' ? 'Identification' : 'ItemReference') + ', title in Name)', (txt.match(/IFCCLASSIFICATION(REFERENCE)?\([^;]*/g) || []).slice(0, 4));

    // a code on the TYPE: every element of the type reads it; an element's own code overrides
    ed.modelChange(CO.setClassification([e.guid], { system: 'uniclass', code: 'Ss_25_10_32', title: 'Framed wall structure systems', target: 'type' }));
    c = codes(e.guid);
    ok(c.typeId && c.type.uniclass?.code === 'Ss_25_10_32' && c.effective.uniclass.from === 'type' && codes(nn.guid).effective.uniclass?.code === 'Ss_25_10_32' && codes(wv.guid).effective.uniclass?.from === 'type',
      'a code set on the wall type is read by every wall of that type (from: type)', c.effective);
    ok(codes(s.guid).effective.uniclass.code === 'EF_25_10' && codes(s.guid).effective.uniclass.from === 'element' && codes(s.guid).type.uniclass.code === 'Ss_25_10_32', 'the wall with its own code keeps it: the element overrides its type');
    ed.modelChange(CO.setClassification([s.guid], { system: 'uniclass', code: '' }));
    ok(codes(s.guid).effective.uniclass.code === 'Ss_25_10_32' && codes(s.guid).effective.uniclass.from === 'type', 'clearing the wall\'s own code shows the type\'s again');
    ed.undo();
    ok(codes(s.guid).effective.uniclass.code === 'EF_25_10' && codes(s.guid).effective.uniclass.from === 'element', 'undo brings the wall\'s own code back');
    ed.redo(); ed.undo();
    // door, window, floor, roof
    ed.modelChange(CO.setClassification([door.guid, win.guid], { system: 'uniclass', code: 'EF_25_30', title: 'Doors and windows' }));
    ed.modelChange(CO.setClassification([floor.guid], { system: 'uniclass', code: 'EF_30_20', title: 'Floors' }));
    ed.modelChange(CO.setClassification([roof.guid], { system: 'uniclass', code: 'EF_30_10', title: 'Roofs' }));
    ok(codes(door.guid).effective.uniclass?.code === 'EF_25_30' && codes(win.guid).effective.uniclass?.code === 'EF_25_30' && codes(floor.guid).effective.uniclass?.code === 'EF_30_20' && codes(roof.guid).effective.uniclass?.code === 'EF_30_10', 'door, window, floor and roof take codes too');
    let threw = '';
    try { ed.modelChange(CO.setClassification([s.guid], { system: 'nope', code: 'X' })); } catch (x) { threw = x.key || x.message; }
    ok(threw === 'classify.err.system', 'an unknown system is refused', threw);
    threw = '';
    try { ed.modelChange(CO.setClassification(['0000000000000000000000'], { system: 'uniclass', code: 'X' })); } catch (x) { threw = x.key || x.message; }
    ok(threw === 'model.err.gone', 'an element that is not there is refused', threw);

    // schedules: optional columns
    const fmt = { fmtLen: (v) => String(Math.round(v)), fmtArea: (v) => String(Math.round(v)), t: (k) => k };
    const loops = new Map(snap.levels.map((l) => [l.id, OPS.loopsOf(ed, l.id)]));
    const plain = SCH.schedules(OPS.snapshotModel(ed), loops, fmt);
    const w0 = W();
    const withCols = CS.addClassificationColumns(SCH.schedules(OPS.snapshotModel(ed), loops, fmt), { systems: ['uniclass', 'uniformat'], codes: (sys) => CM.effectiveCodes(w0, sys), label: (sys) => C.systemById(sys).name, varies: 'varies' });
    ok(withCols.doors.head.length === plain.doors.head.length + 2 && withCols.doors.head.at(-2) === 'Uniclass' && withCols.doors.rows[0].at(-2) === 'EF_25_30' && withCols.doors.rows[0].at(-1) === '' && withCols.windows.rows[0].at(-2) === 'EF_25_30',
      'schedules: a Uniclass and a UniFormat column are added to doors and windows when asked (EF_25_30; no UniFormat code = empty)', [withCols.doors.head, withCols.doors.rows[0]]);
    ok(withCols.walls.rows.length === plain.walls.rows.length && withCols.walls.rows[0].at(-2) === 'varies' && withCols.walls.rows[0].at(-1) === 'B2010' && plain.walls.head.length + 2 === withCols.walls.head.length,
      'walls by type: the type row shows the code when its walls agree (B2010) and "varies" when they differ (one wall has its own Uniclass code)', withCols.walls.rows[0]);
    ok(JSON.stringify(SCH.schedules(OPS.snapshotModel(ed), loops, fmt).doors.head) === JSON.stringify(plain.doors.head), 'without the option the schedules are as before');

    // MW.1147: group a schedule by a classification system in one choice (the project setting for code columns stays OFF)
    {
      const SL = await import(path.join(APP, 'schedule-layouts.js'));
      const w1 = W(), sn = OPS.snapshotModel(ed), lay = { units: 'mm', t: (k) => ({ 'model.sch.total': 'Total', 'sched.subtotal': 'Subtotal', 'sched.novalue': '—', 'sched.cls.none': 'No code' }[k] || k), standard: {} };
      const mk = (systems) => { const a = SCH.schedules(sn, loops, fmt); CS.offerClassGroups(a, { systems: systems.map((x) => ({ id: x, name: C.systemById(x).name })), codes: (sys) => CM.effectiveCodes(w1, sys) }); return a; };
      const all = mk(['uniclass', 'uniformat']);
      const tab = (k) => SL.describeSchedule(k, all[k], sn);
      const grp = (k, layout) => SL.layOut(tab(k), layout, lay).laid;
      const heads = (l) => l.lines.filter((x) => x.kind === 'group').map((x) => x.label);
      const wt = tab('walls'), plainLaid = SL.layOut(wt, {}, lay).laid;
      ok(wt.cls && wt.cls.systems.map((x) => x.id).join() === 'uniclass,uniformat' && !wt.head.includes('Uniclass'), 'group by system: the walls schedule is offered both systems, with no code column added (setting off)');
      const g = grp('walls', { groupBy: 'cls:uniclass' });
      ok(heads(g).join('|') === 'EF_25_10 Walls|Ss_25_10_32 Framed wall structure systems', 'walls: headings read "<code> <title>"', heads(g));
      const ci = g.colIds.indexOf('count'), li = g.colIds.indexOf('length');
      const rowsOf = g.lines.filter((x) => x.kind === 'row'), subs = g.lines.filter((x) => x.kind === 'subtotal'), tot = g.lines.find((x) => x.kind === 'total');
      ok(rowsOf.length === 2 && rowsOf[0].vals[ci] === 1 && rowsOf[1].vals[ci] === 3 && subs.length === 2 && subs[1].vals[ci] === 3 && !rowsOf.some((x) => x.cells.includes('varies')),
        'one wall type, one wall with its own code and three with the type\'s: the type row appears under each code with its own count (1 and 3), a subtotal each, no "varies" group', rowsOf.map((x) => x.cells));
      const sumv = (ls, j) => ls.reduce((a, x) => a + (x.vals[j] || 0), 0), pr = plainLaid.lines.filter((x) => x.kind === 'row');
      ok(sumv(rowsOf, ci) === sumv(pr, ci) && sumv(rowsOf, li) === sumv(pr, li) && sumv(rowsOf, g.colIds.indexOf('net')) === sumv(pr, plainLaid.colIds.indexOf('net')) && sumv(rowsOf, g.colIds.indexOf('gross')) === sumv(pr, plainLaid.colIds.indexOf('gross')) && sumv(rowsOf, g.colIds.indexOf('deductions')) === sumv(pr, plainLaid.colIds.indexOf('deductions')),
        'the parts add up to the unsplit row: no wall counted twice, none dropped (count, length, gross, deductions, net)');
      ok(rowsOf.flatMap((x) => x.ids).sort().join() === pr.flatMap((x) => x.ids).sort().join() && tot && tot.vals[ci] === sumv(pr, ci), 'the elements of the parts are the elements of the row; the grand total is the same as ungrouped');
      ok(subs[0].vals[li] === rowsOf[0].vals[li], 'a subtotal is the figures of the rows under its heading');
      const gd = grp('doors', { groupBy: 'cls:uniclass' }), gu = grp('doors', { groupBy: 'cls:uniformat' });
      ok(heads(gd).join('|') === 'EF_25_30 Doors and windows' && heads(gu).join('|') === 'No code' && grp('windows', { groupBy: 'cls:uniclass' }).lines.some((x) => x.label === 'EF_25_30 Doors and windows') && heads(grp('rooms', { groupBy: 'cls:uniclass' })).join('|') === 'No code',
        'doors, windows and rooms group too; the two systems group by their own codes; elements with no code come under "No code"', [heads(gd), heads(gu)]);
      ok(heads(grp('walls', { groupBy: 'cls:uniformat' })).join('|') === 'B2010', 'UniFormat on the walls: all four carry B2010, one group, nothing split');
      const no = grp('walls', { groupBy: 'cls:nope' });
      ok(heads(no).length === 0 && JSON.stringify(no.lines.map((x) => x.cells)) === JSON.stringify(plainLaid.lines.map((x) => x.cells)), 'a set-up naming a system the project no longer has: no grouping, the schedule as it was');
      ok(JSON.stringify(grp('walls', { groupBy: null }).lines.map((x) => x.cells)) === JSON.stringify(plainLaid.lines.map((x) => x.cells)) && JSON.stringify(SL.layOut(tab('walls'), { groupBy: 'type' }, lay).laid.head) === JSON.stringify(SL.layOut(wt, { groupBy: 'type' }, lay).laid.head), 'No grouping: exactly as before; grouping by an ordinary column still works');
      const sf = SL.flat(g);
      ok(sf.rows.length === g.lines.length - 1 && sf.total && sf.ids.length === sf.rows.length && /^EF_25_10 Walls/.test(sf.rows[0][0]), 'the flat schedule (sheet, CSV, workbook) carries the same groups and subtotals');
      const sh = SL.sheetOf(g, 'mm');
      ok(JSON.stringify(sh).includes('EF_25_10 Walls') && JSON.stringify(sh).includes('Subtotal'), 'the workbook sheet has the headings and subtotals');
      ok(!SL.describeSchedule('walls', SCH.schedules(sn, loops, fmt).walls, sn).cls && ((await SL.layOut(SL.describeSchedule('walls', SCH.schedules(sn, loops, fmt).walls, sn), { groupBy: 'cls:uniclass' }, lay)).laid.lines.every((x) => x.kind !== 'group')), 'a project with no system is not offered the choice');
      // the setting ON: the columns and the old way still work
      const on = CS.addClassificationColumns(mk(['uniclass', 'uniformat']), { systems: ['uniclass', 'uniformat'], codes: (sys) => CM.effectiveCodes(w1, sys), label: (x) => C.systemById(x).name, varies: 'varies' });
      const t2 = SL.describeSchedule('walls', on.walls, sn), g2 = SL.layOut(t2, { groupBy: 'cls:uniclass' }, lay).laid, old = SL.layOut(t2, { groupBy: 'uniclass' }, lay).laid;
      const uc = g2.head.indexOf('Uniclass');
      ok(old.lines.some((x) => x.label === 'Uniclass: varies'), 'setting on: grouping by the column the old way still gives the "varies" group');
      ok(uc >= 0 && g2.lines.filter((x) => x.kind === 'row').map((x) => x.cells[uc]).join() === 'EF_25_10,Ss_25_10_32' && !g2.lines.some((x) => x.cells.includes('varies')), 'setting on: the group by choice splits the rows and the code column of each part says its own code', g2.lines.map((x) => x.cells));
    }

    // save, reopen: the round trip, read three ways
    const bytes = ed.save();
    txt = dec(bytes);
    const ed2 = await boot(bytes);
    const w2 = new ModelWriter(WebIFC, ed2.api, ed2.mid);
    const find2 = CM.anyByGuid(w2);
    const c2 = (g) => CM.codesOf(w2, find2(g)).effective;
    ok(c2(s.guid).uniclass.code === 'EF_25_10' && c2(s.guid).uniclass.from === 'element' && c2(s.guid).uniformat.code === 'B2010' && c2(s.guid).omniclass.code === '21-02 20 10' && c2(e.guid).uniclass.code === 'Ss_25_10_32' && c2(e.guid).uniclass.from === 'type'
      && c2(door.guid).uniclass.code === 'EF_25_30' && c2(floor.guid).uniclass.code === 'EF_30_20' && c2(roof.guid).uniclass.code === 'EF_30_10' && c2(roof.guid).uniclass.title === 'Roofs',
      'saved and reopened: every code, its title, its system and where it comes from (element or type) are as set');
    const rt = RT.classificationIndex(ed2.api, ed2.mid);
    const sid = find2(s.guid), tid = CM.codesOf(w2, find2(e.guid)).typeId;
    ok((rt.get(sid) || []).some((x) => x.system === 'Uniclass 2015' && x.code === 'EF_25_10' && x.name === 'Walls') && (rt.get(sid) || []).some((x) => x.system === 'UniFormat' && x.code === 'B2010') && (rt.get(tid) || []).some((x) => x.code === 'Ss_25_10_32'),
      'the round-trip reader (roundtrip.js classificationIndex) finds them on the element and on the type', rt.get(sid));
    const viaApi = await ed2.model.api.properties?.getClassifications?.(ed2.mid, find2(e.guid));
    if (viaApi) ok(viaApi.some((x) => x.system === 'Uniclass 2015' && x.code === 'Ss_25_10_32') && viaApi.some((x) => x.system === 'UniFormat' && x.code === 'B2010'), 'the file reader (ifc/api.js getClassifications) gives a wall its own code and its type\'s', viaApi);
    else ok(false, 'the file reader (ifc/api.js getClassifications) is reachable', Object.keys(ed2.model.api || {}).slice(0, 12));
    ok(dec(ed2.save()).length === txt.length, 'saving the reopened file again writes the same number of bytes (nothing is duplicated on reopen)', [dec(ed2.save()).length, txt.length]);
    if (schema === 'IFC4') {
      // the IFC5 alpha (IFCX) export carries the codes of drawn elements too
      const IX = await import(path.join(APP, 'ifcx-bimcraft.js'));
      const eng3 = await quiet(IfcModel.create)(WebIFC, null);
      const M3 = await quiet((b) => eng3.load(b))(bytes);
      const out = await IX.bimIfcx([{ mi: 0, ifc: eng3, model: M3, name: 'c.ifc', visible: true }], { name: 'c' });
      const withCode = out.file.data.filter((nd) => nd.attributes && nd.attributes['uniclass::class']);
      ok(withCode.some((nd) => nd.attributes['uniclass::class'].code === 'EF_25_10' && nd.attributes['uniformat::class']?.code === 'B2010' && nd.attributes['omniclass::class']?.code === '21-02 20 10') && withCode.some((nd) => nd.attributes['uniclass::class'].code === 'Ss_25_10_32') && withCode.some((nd) => nd.attributes['uniclass::class'].code === 'EF_30_20') && withCode.filter((nd) => nd.attributes['uniclass::class'].code === 'EF_25_30').length === 2,
        'IFCX export (lab option): the drawn elements carry their codes (a wall\'s own, the type\'s, the floor\'s, the door\'s and window\'s) under uniclass / uniformat / omniclass; the roof\'s code sits on the IfcRoof, which that export does not write as an element', withCode.map((nd) => Object.fromEntries(Object.entries(nd.attributes).filter(([k]) => k.endsWith('::class')).map(([k, v]) => [k, v.code]))));
    }

    // project setting + defaults by class
    console.log('== ' + schema + ': the project\'s system and default codes');
    const table = Object.fromEntries(Object.entries(defs.classes).map(([k, v]) => [k, [v, px.find('uniclass', v).title]]));
    steps = ed.changes.length;
    ed.modelChange(CO.setProjectClassification({ version: 1, systems: ['uniclass', 'uniformat'], defaults: true, defaultCodes: { uniclass: table }, editions: { uniclass: 'v1.6 (31 July 2019)' } }), { label: 'Project classification' });
    const rec = CM.readProjectClassification(W());
    ok(ed.changes.length === steps + 1 && rec.systems.join() === 'uniclass,uniformat' && rec.defaults === true && rec.defaultCodes.uniclass.IfcWall[0] === 'EF_25_10', 'the project record holds the systems in use and the default codes (one undo step)');
    // a NEW wall drawn after: it has no type code (int-2x4 is another type) and gets the default
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }));
    const part = OPS.snapshotModel(ed).walls.find((x) => ![s.guid, e.guid, nn.guid, wv.guid].includes(x.guid));
    ok(codes(part.guid).effective.uniclass?.code === 'EF_25_10' && codes(part.guid).effective.uniclass.from === 'default', 'a wall drawn afterwards carries the default EF_25_10 (from: default) with nobody typing it', codes(part.guid).effective);
    ok(codes(e.guid).effective.uniclass.code === 'Ss_25_10_32' && codes(e.guid).effective.uniclass.from === 'type' && !codes(e.guid).fallback.uniclass && codes(s.guid).effective.uniclass.from === 'element' && !codes(s.guid).fallback.uniclass, 'walls that have their own or their type\'s code get no default');
    txt = dec(ed.save());
    ok(count(txt, /IFCRELASSOCIATESCLASSIFICATION\('[^']*',#?\d*\$?,'CadCraft default'/g) + count(txt, /IFCRELASSOCIATESCLASSIFICATION\([^;]*'CadCraft default'/g) > 0, 'the default is a real association in the file (relation named "CadCraft default"), so other software reads it');
    ed.modelChange(CO.setClassification([part.guid], { system: 'uniclass', code: 'Ss_25_10_30', title: 'Framed partition systems' }));
    ok(codes(part.guid).effective.uniclass.code === 'Ss_25_10_30' && codes(part.guid).effective.uniclass.from === 'element' && !codes(part.guid).fallback.uniclass, 'its own code replaces the default (the default relation is gone)');
    ed.modelChange(CO.setClassification([part.guid], { system: 'uniclass', code: '' }));
    ok(codes(part.guid).effective.uniclass?.code === 'EF_25_10' && codes(part.guid).effective.uniclass.from === 'default', 'clearing it brings the default back');
    ed.modelChange(CO.setProjectClassification({ ...rec, defaults: false }));
    ok(!codes(part.guid).effective.uniclass && !/'CadCraft default'/.test(dec(ed.save())) && codes(s.guid).effective.uniclass.code === 'EF_25_10', 'defaults switched off: the default relations are removed, typed codes stay');
    ed.undo();
    ok(codes(part.guid).effective.uniclass?.from === 'default', 'undo switches them on again');
    const ed3 = await boot(ed.save());
    const w3 = new ModelWriter(WebIFC, ed3.api, ed3.mid);
    const r3 = CM.readProjectClassification(w3);
    ok(r3.systems.join() === 'uniclass,uniformat' && r3.defaults && CM.codesOf(w3, CM.anyByGuid(w3)(part.guid)).effective.uniclass.from === 'default', 'reopened: the project setting and the default (still marked a default) come back');
  }

  // ---------------------------------------------------------------------------------------------------- an imported file's codes
  console.log('== codes an imported file already has');
  {
    const ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Imported', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'i.ifc', now: new Date('2026-11-11T12:00:00Z') })));
    const L1 = OPS.snapshotModel(ed).levels[0];
    ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: 'int-2x4', height: 2700 }));
    const g = OPS.snapshotModel(ed).walls[0].guid;
    // what another program writes: its own IfcClassification names, a nested reference, and an office system that is none of the three
    ed.modelChange(OPS.op((w) => {
      const id = w.byGuid(g);
      const u = w.make('IFCCLASSIFICATION', w.L('Other program'), w.L('2015'), null, w.L('Uniclass2015 Ss'), null, null, null);
      const parent = w.make('IFCCLASSIFICATIONREFERENCE', null, w.T('IFCIDENTIFIER', 'Ss_25'), w.L('Wall and barrier systems'), w.H(u), null, null);
      const ref = w.make('IFCCLASSIFICATIONREFERENCE', null, w.T('IFCIDENTIFIER', 'Ss_25_13_50'), w.L('Masonry wall systems'), w.H(parent), null, null);
      w.make('IFCRELASSOCIATESCLASSIFICATION', w.guid(), w.ownerHistory(), null, null, [w.H(id)], w.H(ref));
      const o = w.make('IFCCLASSIFICATION', w.L('Office'), null, null, w.L('Our office codes'), null, null, null);
      const oref = w.make('IFCCLASSIFICATIONREFERENCE', null, w.T('IFCIDENTIFIER', 'W-01'), w.L('Wall one'), w.H(o), null, null);
      w.make('IFCRELASSOCIATESCLASSIFICATION', w.guid(), w.ownerHistory(), null, null, [w.H(id)], w.H(oref));
      return { id, ids: [id] };
    }));
    const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    let c = CM.codesOf(W(), W().byGuid(g));
    ok(c.effective.uniclass?.code === 'Ss_25_13_50' && c.others.length === 1 && c.others[0].systemName === 'Our office codes' && c.others[0].code === 'W-01', 'a code under another spelling of the system and under a nested reference is read as Uniclass; an office system is listed apart, untouched', c);
    ed.modelChange(CO.setClassification([g], { system: 'uniclass', code: 'Ss_25_10_30', title: 'Framed partition systems' }));
    c = CM.codesOf(W(), W().byGuid(g));
    const txt = dec(ed.save());
    ok(c.effective.uniclass.code === 'Ss_25_10_30' && c.others[0]?.code === 'W-01' && (txt.match(/IFCCLASSIFICATION\(/g) || []).length === 2 && !/'Ss_25_13_50'/.test(txt) && /'W-01'/.test(txt),
      'changing it reuses the file\'s own IfcClassification (no second Uniclass), replaces the old code and leaves the office code alone', [(txt.match(/IFCCLASSIFICATION\(/g) || []).length]);
  }

  // ---------------------------------------------------------------------------------------------------- 0.14 MW.517: proposed by an assistant
  console.log('== codes an assistant proposes, a person accepts');
  {
    const CP = await import(path.join(APP, 'classify-propose.js'));
    const AG = await import(path.join(APP, 'agents.js'));
    const { createDispatcher } = await import(path.join(APP, 'host.js'));
    const mk = async () => boot(new TextEncoder().encode(N.newBuilding({ name: 'Proposed', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'p.ifc', now: new Date('2026-12-09T12:00:00Z') })));
    const ed = await mk(), ed2 = await mk();
    const L1 = OPS.snapshotModel(ed).levels[0];
    const draw = (e) => { e.modelChange(OPS.drawWalls({ storey: OPS.snapshotModel(e).levels[0].guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }));
      const sn = OPS.snapshotModel(e); e.modelChange(OPS.placeOpening({ wall: sn.walls[0].guid, typeKey: 'door-single', offset: 1000, sill: 0 })); e.modelChange(OPS.placeFloor({ storey: OPS.snapshotModel(e).levels[0].guid, seed: [3000, 2000], mode: 'building' })); };
    draw(ed); draw(ed2);
    const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
    const snap = OPS.snapshotModel(ed), walls = snap.walls.map((x) => x.guid), door = snap.openings.find((o) => o.kind === 'door').guid;
    const table = C.packIndex(packs.map((p) => p.pack)), defaults = C.readDefaults(data('defaults-uniclass.json'));
    const d = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
    for (const def of AG.modelTools({ ed: () => ed, apply: async (label, op) => ed.modelChange(op, { label: 'Assistant: ' + label }), classTables: async () => ({ table, defaults }) })) d.tool(def);
    const call = async (name, a = {}) => { const r = await d.call(name, a, { client: { name: 'TestAssistant' } }); if (r.isError) throw new Error(name + ': ' + (r.content?.[0]?.text || 'error')); return r.structuredContent; };
    const listed = AG.modelTools({ ed: () => ed, apply: async () => ({}) }).filter((x) => /^classification_/.test(x.name));
    ok(listed.map((x) => x.name + ':' + x.group + ':' + !!x.untrusted).join() === 'classification_candidates:read:true,classification_propose:edit:false,classification_proposals:read:true', 'three tools: names, groups, the readers marked untrusted', listed.map((x) => x.name));
    ok(listed.every((x) => x.inputSchema?.type === 'object' && x.inputSchema.additionalProperties === false) && listed[1].inputSchema.properties.proposals.items.properties.reason.maxLength === 200 && listed[0].inputSchema.properties.limit.maximum === 500, 'schemas: objects without extra properties, reason at most 200 characters, a page of at most 500');

    const cw = await call('classification_candidates', { system: 'uniclass', filter: { kind: 'wall' } });
    const cd = await call('classification_candidates', { system: 'uniclass', filter: { kind: 'door' } });
    ok(cw.elements.length === 4 && cw.elements.every((e) => e.kind === 'wall' && e.codes.length > 0 && e.codes.length <= 12 && e.level === 'Level 1' && e.codes[0].code === 'EF_25_10') && cw.left === 0 && cw.after === null, 'candidates for walls: four unclassified walls, up to 12 codes each, the table\'s own link first, the level named', cw.elements[0]);
    ok(cw.elements.every((e) => e.codes.every((c) => !/\bdoors?\b/i.test(c.title) || /\bwalls?\b/i.test(c.title))), 'candidates for walls are not codes for doors');
    ok(cd.elements.length === 1 && cd.elements[0].guid === door && cd.elements[0].codes[0].code === 'EF_25_30', 'candidates for doors: the door, with the door code first', cd.elements[0]);
    const page = await call('classification_candidates', { system: 'uniclass', limit: 2 }), page2 = await call('classification_candidates', { system: 'uniclass', limit: 2, after: page.after });
    ok(page.elements.length === 2 && page.left > 0 && page.after && page2.elements.every((e) => !page.elements.some((x) => x.guid === e.guid)) && page.total === page2.total, 'paged: the second page starts after the first, the count left is told');

    const before = dec(ed.save()), steps0 = ed.changes.length;
    const props = [walls[0], walls[1], walls[2], walls[3]].map((g, i) => ({ id: g, code: 'EF_25_10', reason: i ? 'wall ' + i : '<b>wall</b> one' })).concat([{ id: door, code: 'EF_25_30', reason: 'a door' }, { id: snap.derived.floors[0].guid, code: 'ZZ_99_99', reason: 'no such code' }]);
    const pr = await call('classification_propose', { system: 'uniclass', proposals: props });
    ok(pr.taken.length === 5 && pr.refused.length === 1 && /ZZ_99_99/.test(pr.refused[0].reason) && pr.open === 5, 'six proposals, one with a code that is not in the table: five taken, one refused with the reason', pr);
    const txtAfter = dec(ed.save());
    ok(ed.changes.length === steps0 && CM.codesOf(W(), W().byGuid(walls[0])).effective.uniclass === undefined && count(txtAfter, /IFCRELASSOCIATESCLASSIFICATION\(/g) === count(before, /IFCRELASSOCIATESCLASSIFICATION\(/g), 'the model is unchanged: no undo step, no code on a wall, no classification relation');
    const sr = await call('steps_recent', {}).catch(() => null);
    ok(!sr || sr.counts.done === steps0, 'steps_recent shows no new step');
    ok(/CadCraft_ClassificationProposals/.test(txtAfter), 'the proposals are in the file, in the project\'s own property set');
    const lst = await call('classification_proposals', {});
    ok(lst.open === 5 && lst.proposals.every((p) => p.by === 'TestAssistant' && p.at && p.state === 'open') && lst.proposals.find((p) => p.id === walls[0]).reason === '<b>wall</b> one', 'classification_proposals: five open, by the assistant\'s name, the reason kept as plain text');
    const rep = await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[2], code: 'EF_25_30', reason: 'second thought' }] });
    ok(rep.taken[0].replaced === 'EF_25_10' && rep.open === 5 && (await call('classification_proposals', {})).proposals.filter((p) => p.id === walls[2]).length === 1, 'a second proposal for the same element and system replaces the first (still five open)');
    await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[2], code: 'EF_25_10', reason: 'back' }] });
    const cw2 = await call('classification_candidates', { system: 'uniclass', filter: { kind: 'wall' } });
    ok(cw2.elements.filter((e) => e.proposed).length === 4, 'candidates say which elements already carry a proposal', cw2.elements.map((e) => e.proposed));

    const keys = CP.openProposals(W()).map((p) => CP.proposalKey(p));
    ok(keys.length === 5, 'five open proposals in the list', keys.length);
    const rowOf = (g) => CP.openProposals(W()).find((p) => p.guid === g);
    ok(rowOf(walls[0]).code === 'EF_25_10' && rowOf(walls[0]).title === 'Walls', 'a row has the code and its title from the table');
    CO.changeProposal(ed, 'uniclass|' + walls[3], 'EF_25_30', 'Doors and windows');
    ok(ed.changes.length === steps0 && rowOf(walls[3]).code === 'EF_25_30', 'changing a proposal\'s code is not an undo step');
    ed.modelChange(CO.acceptProposals(keys), { label: 'Accept 5' });
    ok(ed.changes.length === steps0 + 1, 'accept all five: ONE step in the Changes list');
    ok(CM.codesOf(W(), W().byGuid(walls[0])).own.uniclass?.code === 'EF_25_10' && CM.codesOf(W(), W().byGuid(walls[3])).own.uniclass.code === 'EF_25_30' && CM.codesOf(W(), W().byGuid(door)).own.uniclass.code === 'EF_25_30' && CP.openProposals(W()).length === 0, 'the codes are on the elements and the proposals are gone');
    ed2.modelChange(CO.setClassification([OPS.snapshotModel(ed2).walls[0].guid], { system: 'uniclass', code: 'EF_25_10', title: 'Walls' }));
    const lineOf = (t, code) => (t.match(new RegExp('^#\\d+ ?= ?IFCCLASSIFICATIONREFERENCE\\([^\\n]*' + code + '[^\\n]*$', 'm')) || [''])[0].replace(/#\d+/g, '#');
    const refAccepted = lineOf(dec(ed.save()), 'EF_25_10'), refHand = lineOf(dec(ed2.save()), 'EF_25_10');
    ok(refAccepted !== '' && refAccepted === refHand, 'the reference an accepted code writes is the one the hand path writes, byte for byte (ids aside)', [refAccepted, refHand]);
    ed.undo();
    ok(ed.changes.length === steps0 && CM.codesOf(W(), W().byGuid(walls[0])).own.uniclass === undefined && CP.openProposals(W()).length === 5 && dec(ed.save()).includes('CadCraft_ClassificationProposals'), 'one undo takes all five codes off and the five proposals are back');
    ed.redo();
    ok(CM.codesOf(W(), W().byGuid(walls[1])).own.uniclass?.code === 'EF_25_10' && CP.openProposals(W()).length === 0, 'redo gives the codes again');
    ed.undo();

    CO.declineProposals(ed, ['uniclass|' + walls[1]]);
    ok(!CP.openProposals(W()).some((p) => p.guid === walls[1]) && ed.changes.length === steps0, 'declined: it leaves the list, no undo step');
    const again = await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[1], code: 'EF_25_10', reason: 'again' }] });
    ok(again.refused.length === 1 && /eclined/.test(again.refused[0].reason) && again.taken.length === 0, 'proposing the same code for it again is refused as declined', again);
    const diff = await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[1], code: 'EF_25_30', reason: 'other' }] });
    ok(diff.taken.length === 1, 'a different code for it is taken');
    CO.declineProposals(ed, ['uniclass|' + walls[1]]);
    const dd = await call('classification_candidates', { system: 'uniclass', filter: { kind: 'wall' } });
    ok(dd.elements.find((e) => e.guid === walls[1]).declined === 'EF_25_30', 'candidates mark the element "declined: <code>"');
    ok((await call('classification_proposals', { state: 'declined' })).declined === 1, 'the declined list can be read');

    ed.modelChange(CO.setClassification([walls[2]], { system: 'uniclass', code: 'EF_25_10', title: 'Walls' }));
    ok(!CP.readProposals(W()).some((p) => p.guid === walls[2] && p.state === 'open'), 'a code accepted by hand while a proposal waits closes the proposal');
    const stale = await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[2], code: 'EF_25_10', reason: 'has one' }] });
    ok(stale.refused.length === 1 && /already has/.test(stale.refused[0].reason), 'an element that has a code is refused');
    ed.undo();

    const re = await boot(ed.save()), wr = new ModelWriter(WebIFC, re.api, re.mid);
    ok(CP.openProposals(wr).length >= 3 && CP.readProposals(wr).some((p) => p.state === 'declined' && p.guid === walls[1]), 'saved and reopened: open proposals and declined ones are still there', CP.readProposals(wr).length);
    ok(CM.codesOf(wr, wr.byGuid(walls[0])).own.uniclass === undefined, 'reopened: still no code on the wall');
    const odd = await call('classification_propose', { system: 'uniclass', proposals: [{ id: walls[0], code: 'EF_25_10', reason: 'a\u0007b\nc' }] });
    ok(odd.taken.length === 1 && !/[\u0000-\u001f]/.test((await call('classification_proposals', {})).proposals.find((p) => p.id === walls[0]).reason), 'control characters in a reason are taken out');
    const d2 = createDispatcher({ server: { name: 'bimcraft', title: 'BimCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
    for (const def of AG.modelTools({ ed: () => ed, apply: async () => ({}) })) d2.tool(def);
    const nt = await d2.call('classification_propose', { system: 'omniclass', proposals: [{ id: walls[0], code: '21-02 20 10', reason: 'x' }] });
    ok(!nt.isError && nt.structuredContent.taken.length === 0 && nt.structuredContent.refused.length === 1 && /table/.test(nt.structuredContent.refused[0].reason), 'with no code table for the system the proposal is refused, saying why', nt.structuredContent);
  }

  console.log(`\n${n - bad} ok, ${bad} failed`);
  return bad ? 1 : 0;
}

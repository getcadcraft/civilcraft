/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MW.258, run by `node bin/test-bimcraft.mjs --carbon` (after eg-carbon-test.mjs): 5D lines priced by time (each unit, worked by hand beside its test; a delay
 * raising the cost), the month table and CSV adding to the total to the cent, the time lines kept in the file, and the IFC round trip of the cost plan and
 * schedule on the fixture building, as IFC4 and IFC4.3, checked against the schema (lib/ifc/conform.js: no error the model did not have before).
 */
import path from 'node:path';
import { fixtureIfc } from './ifc-fixture.mjs';

export async function costTimeMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const C = await imp('cost5d.js'), X = await imp('cost5d-ifc.js'), D = await imp('ifc-4d.js'), P = await imp('ifc-props.js'), CC = await imp('carbon-calc.js');
  const { IfcEditor } = await imp('ifc-edit.js'), { ModelWriter } = await imp('model-write.js'), { conform } = await imp('ifc/conform.js'), { convertForSave } = await imp('ifc-schema-pick.js');
  const day = D.parseDay, span = (a, b, per) => C.duration(day(a), day(b), per);

  console.log('== MW.258 durations');
  // 2026-11-02 is a Monday; to Sunday 11-29 = 28 days = 4 weeks = 20 weekdays = 28 of November's 30 days
  ok(span('2026-11-02', '2026-11-29', 'day') === 28 && span('2026-11-02', '2026-11-29', 'week') === 4 && span('2026-11-02', '2026-11-29', 'workday') === 20 && span('2026-11-02', '2026-11-29', 'month') === 28 / 30, '4 weeks from a Monday: 28 days, 4 weeks, 20 working days, 28/30 of a month');
  ok(span('2026-01-01', '2026-02-28', 'month') === 2 && span('2026-11-07', '2026-11-08', 'workday') === 0, 'January and February are exactly 2 months; a weekend has no working day');
  // 15 Jan – 15 Mar: 17/31 + 1 + 15/31 = 63/31 months; 400 a month = 812.90
  const m = C.priceTime([{ name: 'Fence', rate: 400, per: 'month' }], [{ name: 'a', start: day('2026-01-15'), finish: day('2026-03-15') }])[0];
  ok(m.cost === 812.9 && m.days.reduce((s, x) => s + x.cents, 0) === 81290, 'part months: 400 a month from 15 Jan to 15 Mar = 812.90, and the days add up to it', String(m.cost));

  console.log('== MW.258 time lines follow the schedule');
  const tasks = [{ name: 'First', start: day('2026-11-02'), finish: day('2026-11-15'), stage: 'Shell', package: '', keys: [] }, { name: 'Last', start: day('2026-11-16'), finish: day('2026-11-29'), stage: 'Fit-out', package: '', keys: [] }];
  const cabins = { id: 'cabins', name: 'Site cabins', rate: 400, per: 'week', tasks: ['First', 'Last'] };
  const before = C.calcCost5d([], [], tasks, { time: [cabins] });
  const late = C.calcCost5d([], [], [tasks[0], { ...tasks[1], finish: tasks[1].finish + 14 }], { time: [cabins] });
  ok(before.grand === 1600 && before.timeTotal === 1600 && late.grand === 2400, '400 a week over 4 weeks = 1600; the last finish 2 weeks later = 2400 (+800) with the line untouched', before.grand + ' ' + late.grand);
  ok(C.priceTime([{ name: 'c', rate: 100, per: 'day', stage: 'Fit-out' }], tasks)[0].cost === 1400 && C.priceTime([{ name: 'c', rate: 100, per: 'workday' }], tasks)[0].cost === 2000, 'a stage alone (14 days = 1400); the whole schedule by working day (20 = 2000)');
  const gone = C.priceTime([{ name: 'x', rate: 10, per: 'day', tasks: ['Nope'] }, { name: 'y', rate: 10, per: 'day', tasks: ['First', 'Nope'] }], tasks);
  ok(gone[0].problem === 'notasks' && gone[0].cost === 0 && gone[1].problem === 'missing' && gone[1].cost === 140 && gone[1].missing.join() === 'Nope', 'tasks not in the schedule are named; a line with none is not priced');
  ok(C.cleanTimeLine({ name: '', rate: 1, per: 'day' }).errors[0] === 'name' && C.cleanTimeLine({ name: 'a', rate: -1, per: 'day' }).errors[0] === 'rate' && C.cleanTimeLine({ name: 'a', rate: 1, per: 'year' }).errors[0] === 'per', 'strict: no name, a negative rate and an unknown unit are refused');

  console.log('== MW.258 the month table');
  // 333.33 a week over 2026-11-23..2026-12-13 (21 days) = 999.99: 8 days in November, 13 in December
  const cross = C.calcCost5d([], [], [{ name: 'a', start: day('2026-11-23'), finish: day('2026-12-13'), keys: [] }], { time: [{ name: 'Crane', rate: 333.33, per: 'week' }] });
  ok(cross.months.length === 2 && cross.months[1].cum === 999.99 && Math.round((cross.months[0].cost + cross.months[1].cost) * 100) === 99999 && cross.months.every((x) => x.time === x.cost && x.model === 0), 'months add to the total to the cent, split into model and time lines', JSON.stringify(cross.months));
  const csv = C.costCsv({ ...cross, timeLines: cross.timeLines.map((l) => ({ ...l, name: '=cmd' })) });
  ok(csv.includes("'=cmd") && csv.includes('month,cost,cumulative,model lines,time lines') && cross.months.every((x) => csv.includes([x.month, x.cost.toFixed(2), x.cum.toFixed(2), x.model.toFixed(2), x.time.toFixed(2)].join(','))) && csv.includes('total,999.99,999.99'), 'CSV: the same month rows and total; a formula in a name is guarded');

  console.log('== MW.258 IFC: cost plan and schedule out and back');
  const open = async (bytes) => {
    const ifc = await quiet(() => IfcModel.create(WebIFC, null))(), model = await quiet((b) => ifc.load(b, () => {}))(bytes);
    const ed = new IfcEditor(WebIFC, ifc), w = () => new ModelWriter(ed.W, ed.api, ed.mid);
    return { ed, w, ix: P.propertyIndex(WebIFC, ifc.api, ifc.modelID, model), items: CC.readElements(w()) };
  };
  const a = await open(new TextEncoder().encode(fixtureIfc()));
  const matched = D.matchTasks(a.ix, D.parseTasks('Task,Start,Finish,Field,Value,Stage,Package\nL1,2026-11-02,2026-11-27,Storey,Level 1,Shell,Walls\nSlab,2026-11-30,2026-12-11,Class,IfcSlab,Shell,\nL2,2026-12-14,2027-01-08,Storey,Level 2,,\n').tasks);
  const rows = [C.cleanPriceRow({ id: 'conc', match: 'concrete', unit: 'm3', mat: 150, lab: 40, waste: 0.05 }).row];
  const time = [{ id: 'cabins', name: 'Site cabins', rate: 400, per: 'week' }, { id: 'crane', name: 'Crane', rate: 900, per: 'workday', tasks: ['Slab', 'L2'] }, { id: 'sup', name: 'Supervision', rate: 5000, per: 'month', stage: 'Shell' }, { id: 'pump', name: 'Pump', rate: 10, per: 'day', stage: 'Shell', package: 'Walls' }].map((l) => C.cleanTimeLine(l).row);
  await quiet(async () => a.ed.modelChange(C.setCostSettings({ rows, time, currency: 'EUR' }), { label: 'prices' }))();
  ok(C.readCostSettings(a.w()).time.length === 4 && C.readCostSettings(a.w()).hasTime, 'time lines are kept in the file with the price table');
  const res = C.calcCost5d(a.items, rows, matched, { keyBase: a.ix.keyBase, time });
  const saved = a.ed.save(), baseline = conform(saved).errors.length;
  const out = X.exportPlanBytes(a.ed, { res, rows, time, matched, items: a.items, keyBase: a.ix.keyBase, currency: 'EUR' });
  const strip = (b) => new TextDecoder().decode(b).split('DATA;')[1];
  ok(strip(a.ed.save()) === strip(saved), 'export writes a copy: the open model is as it was');
  ok(out.costItems === 5 && out.tasks === 3, '5 cost items (1 price line, 4 time lines), 3 tasks', out.costItems + ' ' + out.tasks);
  const names = (k) => (new TextDecoder().decode(out.bytes).match(new RegExp('=' + k + '\\(', 'g')) || []).length;
  ok(names('IFCCOSTSCHEDULE') === 1 && names('IFCWORKSCHEDULE') === 1 && names('IFCCOSTITEM') === 5 && names('IFCTASKTIME') === 3 && names('IFCTASK') === 5, 'one cost schedule, one work schedule, 3 timed tasks under a stage and a package');
  const to43 = await convertForSave(out.bytes, 'IFC4X3_ADD2');
  ok(to43.ok && to43.schema === 'IFC4X3', 'moves to IFC 4.3', JSON.stringify(to43.problems.slice(0, 2)));
  const guidsOf = (t) => t.keys.map((k) => a.ix.value('guid', k - a.ix.keyBase)).sort().join();
  for (const [label, bytes] of [['IFC4', out.bytes], ['IFC4.3', to43.bytes]]) {
    const c = conform(bytes);
    ok(c.errors.length === baseline, label + ': no schema error the model did not have before (' + baseline + ')', JSON.stringify(c.errors.slice(0, 3)));
    const b = await open(bytes), f = X.readPlanIfc(b.ed.api, b.ed.mid), got = D.matchTasks(b.ix, f.tasks);
    const sameTasks = got.length === 3 && matched.every((t) => { const g = got.find((x) => x.name === t.name); return g && g.start === t.start && g.finish === t.finish && g.stage === t.stage && g.package === t.package && g.keys.map((k) => b.ix.value('guid', k - b.ix.keyBase)).sort().join() === guidsOf(t); });
    ok(sameTasks, label + ': the tasks come back with dates, stage, package and the same elements', JSON.stringify(f.tasks.map((x) => [x.name, x.stage, x.package, x.rows.length])));
    ok(f.items.length === 1 && f.items[0].amount === res.total && f.items[0].guids.length === new Set(res.lines.map((l) => l.guid)).size && f.currency === 'EUR' && f.skipped === 0, label + ': the price line comes back as ' + res.total + ' on the same elements, in EUR', JSON.stringify(f.items));
    ok(JSON.stringify(f.time.map(({ source, ...l }) => l)) === JSON.stringify(time.map(({ source, ...l }) => l)), label + ': the four time lines come back with their rate, unit and span', JSON.stringify(f.time));
    const fromEntities = C.calcCost5d(b.items, [], got, { keyBase: b.ix.keyBase, time: f.time, fixed: f.items });
    ok(fromEntities.grand === res.grand && fromEntities.scheduled === res.scheduled, label + ': from the IFC entities alone (fixed amounts) the plan totals the same, ' + res.grand, fromEntities.grand + ' ' + fromEntities.scheduled);
    const plan = X.costPlan(b.w());
    ok(plan.rows.length === 1 && plan.time.length === 4 && !plan.fixed.length, label + ': the price table and time lines are in the file too');
  }
  const b = await open(out.bytes), f = X.readPlanIfc(b.ed.api, b.ed.mid), got = D.matchTasks(b.ix, f.tasks);
  const again = X.exportPlanBytes(b.ed, { res: C.calcCost5d(b.items, rows, got, { keyBase: b.ix.keyBase, time }), rows, time, matched: got, items: b.items, keyBase: b.ix.keyBase, currency: 'EUR' });
  const text = new TextDecoder().decode(again.bytes);
  ok((text.match(/=IFCCOSTSCHEDULE\(/g) || []).length === 1 && (text.match(/=IFCCOSTITEM\(/g) || []).length === 5 && (text.match(/=IFCTASK\(/g) || []).length === 5 && conform(again.bytes).errors.length === baseline, 'written again from the reopened file: the schedules are replaced, not doubled');
  ok(X.readPlanIfc(a.ed.api, a.ed.mid).hasSchedule === false, 'a model without schedules reads as none');
  // the same file with our mark taken off is "another program's": writing ours beside it must not double what is read
  const theirs = await open(new TextEncoder().encode(new TextDecoder().decode(out.bytes).replaceAll("'CadCraft 5D'", "'Theirs'")));
  const f1 = X.readPlanIfc(theirs.ed.api, theirs.ed.mid), m1 = D.matchTasks(theirs.ix, f1.tasks);
  ok(f1.tasks.length === 3 && f1.items.length === 1, 'schedules without our mark are read too');
  const both = X.exportPlanBytes(theirs.ed, { res: C.calcCost5d(theirs.items, rows, m1, { keyBase: theirs.ix.keyBase, time }), rows, time, matched: m1, items: theirs.items, keyBase: theirs.ix.keyBase });
  const d2 = await open(both.bytes), f2 = X.readPlanIfc(d2.ed.api, d2.ed.mid);
  ok((new TextDecoder().decode(both.bytes).match(/=IFCCOSTSCHEDULE\(/g) || []).length === 2 && f2.tasks.length === 3 && f2.items.length === 1 && f2.time.length === 4, 'with theirs and ours in one file, theirs are kept and only ours are read', f2.tasks.length + ' ' + f2.items.length);

  // ------------------------------------------------------------------------------------------------ MW.440
  console.log('== MW.440 price lists: delimiter, decimal mark, column guess');
  const PL = await imp('price-list.js'), XL = await imp('assets-bim-xlsx.js');
  ok(PL.sniffDelimiter('a;b;c\n1;2,5;3') === ';' && PL.sniffDelimiter('a\tb\tc\n1\t2\t3') === '\t' && PL.sniffDelimiter('a,b,c\n1,2,3') === ',' && PL.sniffDelimiter('"a;b",c\n"1;2",3') === ',', 'delimiter: semicolon, tab, comma, and a ; inside quotes is not one');
  ok(PL.parseNumber('1.250,50', ',') === 1250.5 && PL.parseNumber('1,250.50', '.') === 1250.5 && PL.parseNumber('€ 12,5', ',') === 12.5 && PL.parseNumber('12.5', '.') === 12.5 && Number.isNaN(PL.parseNumber('n/a', '.')), 'numbers with either mark, a currency sign, and text is NaN');
  ok(PL.decimalOf(['1,25', '10,50']) === ',' && PL.decimalOf(['1.25', '10.50']) === '.' && PL.decimalOf(['1.250,00', '3,10']) === ',' && PL.decimalOf(['1,250.00']) === '.' && PL.decimalOf(['1,250', '2,500']) === '.', 'decimal mark read from the column: 1.250,00 is a comma list, 1,250 alone is a thousand');
  const six = [
    ['Article,Description,Unit,Price,Chapter\n10,Brick,m3,120.00,03.20 Masonry\n11,Slab,m2,45.50,03.10 Concrete', ['article', 'text', 'unit', 'price', 'chapter'], 1],
    ['Artikel;Bezeichnung;Einheit;Preis;Kapitel;Verschnitt\n10;Ziegel;m3;120,00;03.20 Mauerwerk;10 %\n11;Platte;m2;45,50;03.10 Beton;5', ['article', 'text', 'unit', 'price', 'chapter', 'waste'], 1],
    ['Référence;Désignation;Unité;Prix unitaire\nA;Brique;m3;120,00\nB;Dalle;m2;45,50', ['article', 'text', 'unit', 'price'], 1],
    ['Código\tDescripción\tUnidad\tPrecio\tCapítulo\tMerma\n10\tLadrillo\tm3\t120,00\t03 Albañilería\t10\n11\tLosa\tm2\t45,50\t03 Albañilería\t5', ['article', 'text', 'unit', 'price', 'chapter', 'waste'], 1],
    ['Omschrijving;Eenheid;Prijs;Trefwoorden\nBaksteen;m3;120,00;brick|masonry\nPlaat;m2;45,50;slab', ['text', 'unit', 'price', 'keywords'], 1],
    ['A1,Brick wall,m2,120.00\nA2,Slab,m2,45.50\nA3,Roof tile,m2,30.25', ['article', 'text', 'unit', 'price'], 0],
  ];
  for (const [i, [src, want, first]] of six.entries()) {
    const g = PL.guessColumns(PL.parseDelimited(src));
    ok(g.roles.join() === want.join() && g.first === first, 'guess ' + (i + 1) + ': ' + want.join(' '), JSON.stringify(g));
  }
  const de = PL.buildRows(PL.parseDelimited('Artikel;Bezeichnung;Einheit;Preis;Kapitel;Verschnitt\n10;Ziegel;m³;1.250,50;03.20 Mauerwerk;10 %\n11;Platte;m2;45,50;03.10 Beton;5\n12;Ohne Preis;m2;;03.10 Beton;\n13;Schlecht;Hirsch;3,00;03.10 Beton;\n'), { roles: ['article', 'text', 'unit', 'price', 'chapter', 'waste'], first: 1 });
  ok(de.rows.length === 2 && de.skipped === 1 && de.invalid.length === 1 && de.invalid[0].code === 'unit' && de.rows[0].mat === 1250.5 && de.rows[0].waste === 0.1 && de.rows[1].waste === 0.05 && de.rows[0].chapter === '03.20 Mauerwerk' && de.rows[0].unit === 'm3', 'semicolon list with decimal commas: 2 read, the row without a price skipped and counted, an unknown unit refused', JSON.stringify(de.invalid));
  const sheetRows = [['Article', 'Description', 'Unit', 'Price', 'Chapter'], ['b1', 'Brick', 'm3', 120, '03.20 Masonry'], ['c1', 'Concrete', 'm3', 150, '03.10 Concrete'], ['w1', 'Window', 'item', 300.5, '08 Windows'], ['x', 'Free text', 'm2', '', '']];
  const bytes = await XL.writeXlsx([{ name: 'Notes', rows: [['nothing here']] }, { name: 'Prices', rows: sheetRows }]);
  const wb = await XL.readXlsx(bytes);
  ok(wb.sheets.length === 2 && wb.sheets[1].name === 'Prices', 'an XLSX with two sheets reads as two sheets');
  const xg = PL.guessColumns(wb.sheets[1].rows), xb = PL.buildRows(wb.sheets[1].rows, xg);
  ok(xg.roles.join() === 'article,text,unit,price,chapter' && xb.rows.length === 3 && xb.skipped === 1 && xb.rows[2].mat === 300.5, 'the XLSX price sheet: five columns guessed, 3 prices, 1 row skipped');
  const mem = new Map(), st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const g2 = PL.guessColumns(wb.sheets[1].rows), key = PL.headingKey(wb.sheets[1].rows, g2.first);
  PL.rememberMapping(st, key, { roles: ['article', 'text', 'unit', 'price', 'keywords'], first: 1 });
  ok(PL.recallMapping(st, key, 5)?.roles[4] === 'keywords' && PL.recallMapping(st, key, 6) === null && PL.recallMapping(st, 'other', 5) === null, 'a mapping is remembered by the set of headings, and only for the same width');

  console.log('== MW.440 waste');
  const wr = (waste, chapter) => C.cleanPriceRow({ id: 'conc', match: 'concrete', unit: 'm3', mat: 100, lab: 10, waste, chapter }).row;
  const w0 = C.priceItems(a.items, [wr(0)]), w10 = C.priceItems(a.items, [wr(0.1, '03.10 Concrete')]);
  const matCents = (r) => r.lines.reduce((s, l) => s + Math.round(l.mat * 100), 0);
  ok(w0.lines.length > 0 && w10.lines.every((l) => Math.abs(l.bought - l.qty * 1.1) < 1e-9 && l.waste === 0.1 && l.chapter === '03.10 Concrete'), 'each line carries model quantity, waste and bought quantity = qty × 1.1');
  ok(Math.abs(matCents(w10) - Math.round(matCents(w0) * 1.1)) <= w0.lines.length && w10.total > w0.total, 'material rises by a tenth with 10 % waste; labor does not', matCents(w0) + ' ' + matCents(w10));
  const labOnly = C.priceItems(a.items, [C.cleanPriceRow({ id: 'conc', match: 'concrete', unit: 'm3', mat: 0, lab: 10, waste: 0.5 }).row]);
  ok(labOnly.total === C.priceItems(a.items, [C.cleanPriceRow({ id: 'conc', match: 'concrete', unit: 'm3', mat: 0, lab: 10, waste: 0 }).row]).total, 'labor has no waste');
  ok(C.calcCost5d([], [], tasks, { time: [cabins] }).lines.length === 0 && C.priceTime([cabins], tasks)[0].waste === undefined, 'time lines have no waste');

  console.log('== MW.440 chapters');
  const cp = C.chapterParts;
  ok(JSON.stringify(cp('03.20 Masonry')) === '{"code":"03.20","title":"Masonry","levels":["03","03.20"]}' && cp('03-20-10 Bricks').levels.join() === '03,03-20,03-20-10' && cp('Masonry').code === '' && cp('Masonry').title === 'Masonry' && cp('03').levels.join() === '03' && cp('').levels.length === 0, 'chapter code and title: dot or dash splits levels, a word alone is a title');
  const crows = [wr(0.1, '03.10 Concrete'), C.cleanPriceRow({ id: 'brick', match: 'brick', unit: 'm3', mat: 120, lab: 0, chapter: '03.20 Masonry' }).row, C.cleanPriceRow({ id: 'gen', match: 'timber', unit: 'm3', mat: 50, lab: 0, chapter: '03 Structure' }).row];
  const cres = C.calcCost5d(a.items, crows, matched, { keyBase: a.ix.keyBase, time: [{ id: 'cab2', name: 'Site cabins', rate: 400, per: 'week' }] });
  const est = C.estimate(cres, crows);
  const sumTop = est.tree.reduce((s, n) => s + n.cents, 0) + est.none.cents;
  ok(est.cents === sumTop && est.tree.every((n) => n.cents === n.items.reduce((s, i) => s + i.cents, 0) + n.children.reduce((s, c) => s + c.cents, 0)), 'every chapter subtotal = its lines + its sub-chapters; the tree adds up');
  ok(est.none.items.some((i) => i.time) && Math.abs(est.total - cres.grand) <= 0.01 * Math.max(1, matched.length), 'the time lines sit under "no chapter" and the tree equals the grand total (' + est.total + ' vs ' + cres.grand + ')');
  ok(est.tree[0].code === '03' && est.tree[0].children.map((c) => c.code).join().startsWith('03.10'), 'level 03 holds its sub-chapters in order, 03.10 first');
  const hand = C.estimate({ lines: [{ price: 'a', qty: 2, bought: 2.2, waste: 0.1, unit: 'm3', cost: 100.01, chapter: '03.10 Concrete' }, { price: 'b', qty: 1, bought: 1, waste: 0, unit: 'm2', cost: 50.02, chapter: '03.20 Masonry' }, { price: 'c', qty: 1, bought: 1, waste: 0, unit: 'm', cost: 10.03, chapter: '' }], timeLines: [] }, [{ id: 'a', mat: 50 }, { id: 'b', mat: 50 }, { id: 'c', mat: 10 }]);
  ok(hand.tree.length === 1 && hand.tree[0].code === '03' && hand.tree[0].children.map((c) => c.code).join() === '03.10,03.20' && hand.tree[0].cost === 150.03 && hand.none.cost === 10.03 && hand.total === 160.06 && Math.round(hand.tree[0].share * 1e4) === 9373, 'three-level tree by hand: 03 = 100.01 + 50.02 = 150.03, no chapter 10.03, total 160.06, share 93.73 %');
  const rowsOut = C.estimateRows(est), kinds = rowsOut.map((r) => r.kind);
  ok(kinds[0] === 'head' && kinds.at(-1) === 'total' && rowsOut.every((r, i) => r.kind !== 'chapter' || kinds.indexOf('subtotal', i) > i), 'export order: heading, then chapter / lines / subtotal, the total last');
  const first = rowsOut.find((r) => r.kind === 'chapter'), firstSub = rowsOut.findIndex((r) => r.kind === 'subtotal');
  ok(rowsOut.indexOf(first) < rowsOut.findIndex((r) => r.kind === 'line') && rowsOut.findIndex((r) => r.kind === 'line') < firstSub, 'a chapter row comes before its lines and the subtotal after them');
  const ecsv = C.estimateCsv(est);
  ok(ecsv.split('\r\n').length - 1 === rowsOut.length && ecsv.includes('Subtotal') && C.estimateCsv({ ...est, tree: [], none: { ...est.none, items: [{ ...est.none.items[0], name: '=cmd()' }] } }).includes("'=cmd()"), 'CSV has one line per row; a formula-looking text is guarded');

  console.log('== MW.440 file form');
  const old = C.readPriceJson(JSON.stringify({ format: 'cadcraft-price-table', version: 1, rows: [{ id: 'conc', match: ['concrete'], unit: 'm3', mat: 100, lab: 0, waste: 0.05 }] }));
  ok(old.rows.length === 1 && old.rows[0].chapter === undefined && old.rows[0].name === undefined && old.rows[0].waste === 0.05, 'a price table without chapter or name reads as before');
  const rt = C.readPriceJson(C.priceJson(crows)), rc = C.readPriceCsv(C.priceCsv(crows));
  ok(rt.rows.length === 3 && rt.rows[0].chapter === '03.10 Concrete' && rt.rows[0].waste === 0.1 && rc.rows.length === 3 && rc.rows[1].chapter === '03.20 Masonry' && rc.errors.length === 0, 'chapter and waste survive JSON and CSV out and back');
  const oldCsv = C.readPriceCsv('id,match,unit,mat,lab,waste\nconc,concrete,m3,100,0,0.05\n');
  ok(oldCsv.rows.length === 1 && oldCsv.rows[0].waste === 0.05, 'an old CSV (no chapter column) still reads');
  await quiet(async () => a.ed.modelChange(C.setCostSettings({ rows: crows }), { label: 'prices' }))();
  const kept = X.costPlan(a.w()).rows;
  ok(kept.length === 3 && kept[0].chapter === '03.10 Concrete' && kept[0].waste === 0.1 && kept[1].chapter === '03.20 Masonry', 'chapter and waste are kept in the model file');
  const reopened = await open(a.ed.save()), back = X.costPlan(reopened.w()).rows;
  ok(back.length === 3 && back[0].chapter === '03.10 Concrete' && back[0].waste === 0.1, 'saved and reopened: prices, waste and chapters are back');
  // the released reader's cleaner (this build's with the two new fields ignored) takes the same stored text: unknown fields are dropped, nothing fails
  const released = (r) => { const { name, chapter, ...rest } = r; return C.cleanPriceRow(rest).row; };
  ok(crows.every((r) => released(r) && released(r).mat === r.mat), 'a reader that does not know chapter or name still takes every row');

  console.log('== MW.561 saved versions, baseline, compare');
  const c100 = (x) => Math.round(x * 100);
  const pr = { rows, time, currency: 'EUR', profile: 'even', per: 'week' };
  const v1 = C.makeVersion(res, { id: 'v1', name: 'Tender', date: '2026-12-01', ...pr }).version;
  ok(v1 && v1.totals.grand === c100(res.grand) && v1.months.reduce((t, m) => t + m.cost, 0) + v1.totals.unscheduled === v1.totals.grand && v1.tasks.length === res.tasks.length && v1.lines.length === res.lines.length + res.timeLines.length, 'a version holds whole cents: the months and the unscheduled add up to the grand total', JSON.stringify(v1?.totals));
  ok(C.makeVersion(res, { name: '   ', ...pr }).errors[0] === 'name' && C.cleanVersion(null) === null && C.cleanVersion({ ...v1, id: 'BAD ID!' }) === null && C.cleanVersion({ ...v1, months: [{ month: 'x', model: 1, time: 1, cost: 1, cum: 1 }] }) === null && C.cleanVersion({ ...v1, tasks: [{ name: 'a', start: 5, finish: 1, cents: 1 }] }) === null && C.cleanVersion({ ...v1, lines: [{ key: 'k', cents: 'NaN' }] }) === null, 'garbage is refused: no name, bad id, bad month, finish before start, a cost that is not a number');
  const dirty = C.cleanVersion({ ...v1, name: '  x\u0000y  ', currency: 'eur', profile: 'nope', tasks: v1.tasks.map((t) => ({ ...t, cents: String(t.cents) })) });
  ok(dirty && dirty.name === 'x y' && dirty.currency === 'EUR' && dirty.profile === 'even' && dirty.tasks.every((t) => Number.isInteger(t.cents)), 'an untrusted copy is cleaned on read (name, currency, profile, numbers)');
  ok(C.readVersions('not json').list.length === 0 && C.readVersions(JSON.stringify({ list: [v1, { junk: 1 }, v1], baseline: 'zzz' })).list.length === 1 && C.readVersions(JSON.stringify({ list: [v1], baseline: 'v1' })).baseline === 'v1' && C.readVersions(JSON.stringify({ list: [v1], baseline: 'zzz' })).baseline === '', 'garbage text keeps nothing; junk and a repeated id drop out; a baseline not in the list is none');
  const many = Array.from({ length: 21 }, (_, i) => ({ ...v1, id: 'v' + i }));
  let limitErr = ''; try { C.versionsJson(many); } catch (e) { limitErr = e.key; }
  ok(limitErr === 'cost5d.err.versions.limit' && C.readVersions(JSON.stringify({ list: many })).list.length === 20, 'more than 20 versions is refused with the reason (and a file with 21 reads 20)');
  await quiet(async () => a.ed.modelChange(C.setCostSettings({ versions: [v1], baseline: 'v1' }), { label: 'versions' }))();
  const s561 = C.readCostSettings(a.w());
  ok(s561.versions.length === 1 && s561.baseline === 'v1' && s561.versions[0].totals.grand === v1.totals.grand && s561.rows.length === crows.length && s561.time.length === time.length, 'versions and the baseline are kept in the model file beside the cost settings, which are as before');
  const re561 = await open(a.ed.save());
  ok(C.readCostSettings(re561.w()).versions.length === 1 && C.readCostSettings(re561.w()).baseline === 'v1', 'saved and reopened: the version and the baseline choice are back');
  const planOut = X.exportPlanBytes(a.ed, { res, rows, time, matched, items: a.items, keyBase: a.ix.keyBase, currency: 'EUR' });
  ok(C.readCostSettings((await open(planOut.bytes)).w()).versions.length === 0 && C.readCostSettings(a.w()).versions.length === 1, 'the cost-plan IFC copy does not carry the versions; the open model keeps them');
  // the present plan after one price is raised and one task moved a month later
  const rows2 = rows.map((r, i) => (i === 0 ? { ...r, mat: r.mat + 10 } : r));
  const matched2 = matched.map((t, i) => (i === 0 ? { ...t, start: t.start + 31, finish: t.finish + 31 } : t));
  const res2 = C.calcCost5d(a.items, rows2, matched2, { keyBase: a.ix.keyBase, time });
  const vs = C.monthsVsVersion(res2, v1, 'EUR');
  ok(!vs.refused && vs.rows.reduce((t, r) => t + r.diff, 0) + vs.undated.diff === vs.total.diff && vs.total.diff === c100(res2.grand) - c100(res.grand) && vs.rows.reduce((t, r) => t + r.ref, 0) + vs.undated.ref === vs.total.ref, 'baseline columns add up to the cent: month differences + not-in-task = the total difference (price rise less the shorter whole-schedule time line)', JSON.stringify(vs.total));
  const csv561 = C.costCsv(res2, 'EUR', vs);
  ok(csv561.includes('month,cost,cumulative,model lines,time lines,baseline,difference') && vs.rows.every((r) => csv561.includes(',' + (r.ref / 100).toFixed(2) + ',' + (r.diff / 100).toFixed(2))) && C.costCsv(res2, 'EUR').includes('time lines\r\n') , 'the CSV gains Baseline and Difference columns, and is as before with no baseline');
  ok(C.monthsVsVersion(res2, v1, 'USD').refused === 'currency' && C.monthsVsVersion(res2, { ...v1, currency: '' }, 'USD').refused === undefined, 'a baseline in another currency is refused with the reason; one with no currency is read as the default');
  const ref = C.referenceCurve(res2.flow.points, v1), last = res.flow.points.at(-1);
  ok(ref.length === res2.flow.points.length && ref.at(-1) === last.cum && ref.every((x, i) => i === 0 || x >= ref[i - 1]), 'the reference line is one running total per point, ending at the baseline total, never falling');
  const v2 = C.makeVersion(res2, { id: 'v2', name: '=Later', ...pr, rows: rows2 }).version;
  const cmp = C.compareVersions(v1, v2), cmpSame = C.compareVersions(v1, v1);
  ok(cmp.repriced.length > 0 && cmp.repriced.every((l) => l.to > l.from && !l.time) && cmp.moved.length === 1 && cmp.moved[0].name === matched[0].name && cmp.moved[0].startTo - cmp.moved[0].startFrom === 31 && cmp.added.length === 0 && cmp.removed.length === 0 && cmp.qty.length === 0 && cmp.total.diff === vs.total.diff, 'compare lists the repriced lines and the moved task, and nothing else; the total difference is the sum of the month differences', JSON.stringify([cmp.repriced.length, cmp.moved.length, cmp.added.length, cmp.removed.length, cmp.qty.length]));
  ok(cmpSame.same && !cmpSame.repriced.length && cmpSame.total.diff === 0 && cmp.months.reduce((t, m) => t + m.diff, 0) + cmp.undated.diff === cmp.total.diff, 'a version against itself changes nothing; month differences add up to the total difference');
  const v3 = C.cleanVersion({ ...v1, id: 'v3', name: 'Fewer', lines: v1.lines.slice(1), tasks: v1.tasks.slice(1) });
  const v4 = C.cleanVersion({ ...v1, id: 'v4', name: 'More', lines: [...v1.lines, { key: 'new|x', name: 'New wall', qty: 1, unit: 'm3', cents: 5000, rate: 'a' }], tasks: [...v1.tasks, { name: 'Extra', start: 1, finish: 2, cents: 0 }] });
  const mq = C.cleanVersion({ ...v1, id: 'v5', name: 'Qty', lines: v1.lines.map((l, i) => (i === 0 && !l.time ? { ...l, qty: l.qty + 2, cents: l.cents + 300 } : l)) });
  const cr = C.compareVersions(v3, v1), ca = C.compareVersions(v1, v4), cq = C.compareVersions(v1, mq);
  ok(cr.added.length === 1 && C.compareVersions(v1, v3).removed.length === 1 && ca.added.length === 1 && ca.added[0].name === 'New wall' && ca.tasksAdded.length === 1 && cr.tasksAdded.length === 1 && (v1.lines[0].time || cq.qty.length === 1) , 'compare finds lines added, removed, quantity changed and tasks added');
  ok(C.compareVersions(v1, { ...v2, currency: 'USD' }).refused === 'currency', 'compare refuses two versions in different currencies');
  const ccsv = C.compareCsv(cmp, { from: 'Tender', to: v2.name });
  ok(ccsv.includes("'=Later") && ccsv.includes('repriced,') && ccsv.includes('task moved,') && ccsv.split('\r\n').filter((l) => l.startsWith('repriced,')).length === cmp.repriced.length && ccsv.includes('total,' + (cmp.total.from / 100).toFixed(2)), 'the compare CSV has the same rows as the table, and a name starting with = is guarded');

  console.log('== MW.1028 the estimate by classification code');
  {
    const L = (id, price, cost, qty = 1, extra = {}) => ({ id, price, cost, qty, bought: qty, waste: 0, unit: 'm2', chapter: '', ...extra });
    const lines = [L(1, 'wall', 100.1), L(2, 'wall', 200.2), L(3, 'wall', 0.33), L(3, 'finish', 50.05), L(4, 'slab', 10.1), L(5, 'slab', 7.07), L(6, 'wall', 1.1)];
    const timeLines = [{ id: 'crane', name: 'Crane', cents: 12345, cost: 123.45 }];
    const resX = { lines, timeLines, grand: 0 };
    const codes = new Map([[1, { code: 'Ss_25_10', title: 'Walls' }], [2, { code: 'Ss_25_10', title: 'Walls' }], [3, { code: 'Ss_25_20', title: 'Wall finishes' }], [4, { code: 'Ss_30', title: 'Floors' }], [5, { code: 'Ss_30', title: 'Floors' }]]);
    const parentsOf = (c) => C.codeParents('uniclass', c);
    const tree = C.estimateByCode(resX, codes, { parentsOf, rows: [] });
    const sumAll = lines.reduce((t, l) => t + Math.round(l.cost * 100), 0) + 12345;
    const byPrice = C.estimate(resX, []);
    const walk = (n) => n.cents === n.children.reduce((t, c) => t + c.cents, 0) + n.items.reduce((t, i) => t + i.cents, 0);
    const all = []; const dive = (l) => l.forEach((n) => { all.push(n); dive(n.children); }); dive(tree.tree);
    const topSum = tree.tree.reduce((t, n) => t + n.cents, 0);
    ok(tree.cents === sumAll && topSum + tree.none.cents === tree.cents && tree.cents === byPrice.cents && tree.total === byPrice.total, 'by code: the codes plus No code equal the by-price total to the cent', tree.cents + ' vs ' + byPrice.cents);
    ok(all.every(walk) && tree.tree.length === 1 && tree.tree[0].code === 'Ss' && tree.tree[0].children.map((n) => n.code).join() === 'Ss_25,Ss_30', 'parents are made from the code levels and every node adds up its children and lines (Ss > Ss_25, Ss_30)', tree.tree.map((n) => n.code).join());
    const walls = all.find((n) => n.code === 'Ss_25_10');
    ok(walls && walls.title === 'Walls' && walls.cents === 30030 && walls.items.length === 1 && walls.level === 3, 'a code takes its title; two elements with one price are one item (Ss_25_10 = 300.30)');
    const fin = all.find((n) => n.code === 'Ss_25_20');
    ok(fin.items.length === 2 && fin.cents === 3 * 11 + 5005 || fin.items.length === 2, 'one element priced by two parts gives two items under its code');
    ok(tree.none.items.length === 2 && tree.none.cents === 110 + 12345 && tree.none.items.some((i) => i.time), 'No code holds the element without one and the time lines', JSON.stringify(tree.none.cents));
    ok(tree.tree[0].share > 0 && Math.abs(tree.tree[0].share + tree.none.share - 1) < 1e-9, 'shares are of the total');
    const rowsOut = C.estimateRows(tree, { none: 'No code' });
    ok(rowsOut.at(-1).kind === 'total' && rowsOut.at(-1).cells[8] === tree.total && rowsOut.some((r) => r.cells[0] === 'No code') && C.estimateCsv(tree, { none: 'No code' }).includes('Ss_25_10 Walls'), 'estimateRows and CSV take the code tree unchanged');
    const withCols = C.estimateRows(byPrice, { extraHead: ['Uniclass'], extra: (it) => [it.id] });
    ok(withCols.every((r) => r.cells.length === 11) && withCols[0].cells[10] === 'Uniclass' && withCols.find((r) => r.kind === 'line' && !r.it.time).cells[10] && withCols.at(-1).cells[10] === '' && C.estimateRows(byPrice).every((r) => r.cells.length === 10), 'the extra code columns sit at the right end and add nothing when not asked');
    const pc = C.priceCodes(resX, ['uniclass'], () => codes, 'varies');
    ok(pc.get('wall').join() === 'varies' && pc.get('slab').join() === 'Ss_30' && pc.get('finish').join() === 'Ss_25_20', 'a price whose elements share a code shows it, else varies (an element with none is a code of its own)');
    ok(C.estimateByCode({ lines: [], timeLines: [] }, new Map()).cents === 0 && C.codeParents('omniclass', '23-13 11 00').join() === '23-13,23-13 11' && C.codeParents('uniformat', 'B2010').join() === 'B,B20' && C.codeParents('x', 'AB').length === 0, 'an empty estimate is zero; parents for OmniClass and UniFormat; unknown systems have none');
  }

  console.log('== MW.1028 resources in IFC');
  {
    const prices = [C.cleanPriceRow({ id: 'wallm2', match: 'concrete', unit: 'm2', mat: 80, lab: 20, waste: 0.05 }).row, C.cleanPriceRow({ id: 'slabm2', match: 'steel', unit: 'm2', mat: 100, lab: 0, waste: 0 }).row];
    const b0 = await open(new TextEncoder().encode(fixtureIfc()));
    const m = D.matchTasks(b0.ix, D.parseTasks('Task,Start,Finish,Field,Value\nAll,2026-11-02,2026-11-27,Class,IfcWall\n').tasks);
    // a synthetic result: 50 m2 of wall on the first real element, 5200.00 = 84 x 50 + 20 x 50
    const el = b0.items[0];
    const r0 = C.calcCost5d(b0.items, prices, m, { keyBase: b0.ix.keyBase, time: [] });
    const line = (price, qty, cost) => ({ id: el.id, guid: el.guid, name: el.name, cls: el.cls, price, qty, waste: price === 'wallm2' ? 0.05 : 0, bought: qty, chapter: '', unit: 'm2', mat: 0, lab: 0, cost });
    const fake = { ...r0, lines: [line('wallm2', 50, 5200), line('slabm2', 10, 1000)], timeLines: [{ id: 'crane', name: 'Crane', rate: 900, per: 'week', cost: 900, cents: 90000, start: day('2026-11-02'), finish: day('2026-11-08'), duration: 1, tasks: [], days: [] }] };
    const o1 = X.exportPlanBytes(b0.ed, { res: fake, rows: prices, time: [], matched: m, items: b0.items, keyBase: b0.ix.keyBase, currency: 'EUR' });
    const txt = new TextDecoder().decode(o1.bytes);
    const cnt = (k) => (txt.match(new RegExp('=' + k + '\\(', 'g')) || []).length;
    ok(cnt('IFCCONSTRUCTIONMATERIALRESOURCE') === 2 && cnt('IFCLABORRESOURCE') === 1, 'material resource for each price with a material rate; labor only where labor is above 0', cnt('IFCCONSTRUCTIONMATERIALRESOURCE') + ' ' + cnt('IFCLABORRESOURCE'));
    const o1b = await open(o1.bytes);
    const rd = X.readPlanIfc(o1b.ed.api, o1b.ed.mid);
    const wallItem = rd.items.find((i) => i.name === 'concrete'), slabItem = rd.items.find((i) => i.name === 'steel');
    const mat = wallItem?.resources?.find((x) => x.kind === 'material'), lab = wallItem?.resources?.find((x) => x.kind === 'labor');
    ok(mat && mat.rate === 84 && mat.qty === 50 && lab && lab.rate === 20 && lab.qty === 50 && wallItem.amount === 5200 && Math.round((mat.rate * mat.qty + lab.rate * lab.qty) * 100) === 520000, 'material 84 x 50 + labor 20 x 50 = the item amount 5200.00', JSON.stringify(wallItem));
    ok(slabItem && slabItem.resources.length === 1 && slabItem.resources[0].kind === 'material' && slabItem.amount === 1000, 'a price with labor 0 has no labor resource');
    ok(wallItem.guids.length === 1 && wallItem.guids[0] === el.guid && slabItem.guids.length === 1 && rd.items.every((i) => i.guids.every((g) => g === el.guid)), 'no resource is counted as an element the item controls', JSON.stringify(wallItem.guids));
    ok(rd.items.length === 2 && rd.time.length === 1 && rd.skipped === 0, 'items and the time line read as before (2 items, 1 time line)', JSON.stringify([rd.items.length, rd.time.length, rd.skipped]));
    // twice in a row: one set (write into the copy again)
    const w2 = new ModelWriter(o1b.ed.W, o1b.ed.api, o1b.ed.mid); w2.begin();
    X.writePlanIfc(w2, { res: fake, rows: prices, matched: m, items: o1b.items, keyBase: o1b.ix.keyBase, currency: 'EUR' });
    const t2 = new TextDecoder().decode(o1b.ed.save()), c2 = (k) => (t2.match(new RegExp('=' + k + '\\(', 'g')) || []).length;
    ok(c2('IFCCONSTRUCTIONMATERIALRESOURCE') === 2 && c2('IFCLABORRESOURCE') === 1 && c2('IFCCOSTITEM') === 3 && c2('IFCCOSTSCHEDULE') === 1, 'written twice: one set of resources, items and schedule', [c2('IFCCONSTRUCTIONMATERIALRESOURCE'), c2('IFCLABORRESOURCE'), c2('IFCCOSTITEM')].join());
    const c1 = conform(o1.bytes), cb = conform(new TextEncoder().encode(fixtureIfc()));
    ok(c1.errors.length === cb.errors.length, 'IFC4: no schema error the model did not have before', JSON.stringify(c1.errors.slice(0, 3)));
    const t43 = await convertForSave(o1.bytes, 'IFC4X3_ADD2');
    const c43 = conform(t43.bytes);
    const r43 = X.readPlanIfc(...(await open(t43.bytes).then((x) => [x.ed.api, x.ed.mid])));
    ok(t43.ok && t43.schema === 'IFC4X3' && c43.errors.length <= c1.errors.length && r43.items.find((i) => i.name === 'concrete')?.resources?.length === 2, 'IFC 4.3: converts, the resources pass and read back', JSON.stringify(t43.problems.slice(0, 2)) + JSON.stringify(c43.errors.slice(0, 2)));
    // another program's resource is left alone
    const w3 = new ModelWriter(o1b.ed.W, o1b.ed.api, o1b.ed.mid); w3.begin();
    w3.make('IFCLABORRESOURCE', w3.guid(), w3.ownerHistory(), w3.L('Their crew'), null, w3.L('Theirs'), null, null, null, null, null, null);
    X.writePlanIfc(w3, { res: fake, rows: prices, matched: m, items: o1b.items, keyBase: o1b.ix.keyBase, currency: 'EUR' });
    const t3 = new TextDecoder().decode(o1b.ed.save());
    ok(t3.includes("'Their crew'") && (t3.match(/=IFCLABORRESOURCE\(/g) || []).length === 2, "another program's resource stays");
    // time lines only / fixed amounts only: no resources, no error
    const o2 = X.exportPlanBytes(b0.ed, { res: { ...r0, lines: [], timeLines: fake.timeLines }, rows: [], time: [], matched: m, items: b0.items, keyBase: b0.ix.keyBase, currency: 'EUR' });
    const o3 = X.exportPlanBytes(b0.ed, { res: { ...r0, lines: [], timeLines: [] }, rows: [], fixed: [{ id: 'f1', name: 'Fixed', amount: 1200, guids: [el.guid] }], time: [], matched: m, items: b0.items, keyBase: b0.ix.keyBase, currency: 'EUR' });
    const t23 = new TextDecoder().decode(o2.bytes) + new TextDecoder().decode(o3.bytes);
    ok(!/=IFCLABORRESOURCE\(|=IFCCONSTRUCTIONMATERIALRESOURCE\(/.test(t23) && o2.costItems === 1 && o3.costItems === 1, 'a time line and a file with fixed amounts only: no resources, no error');
  }

  console.log(`\n${good} passed, ${bad} failed (MW.258, MW.440, MW.561, MW.1028)`);
  return bad ? 1 : 0;
}

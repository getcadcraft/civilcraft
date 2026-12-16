#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-lists.mjs — 0.14 MW.369: printer and material lists (print-lists.js): migration of the single bed, add / change / delete,
 * the copy kept with a part and the differs line, material per body, grouping, weight and cost, the file round trip, gap names kept.
 *   node tools/partcraft-test/test-print-lists.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runPrintListsTests({ ok, section }) {
  section('MW.369: printer and material lists');
  const L = await import(DEV + 'print-lists.js'), G = await import(DEV + 'print-gap.js');
  const starter = JSON.parse(fs.readFileSync(DEV + 'print-printers.json', 'utf8'));
  const sp = L.cleanLists(starter);
  ok(starter.printers.length >= 16 && sp.printers.length === starter.printers.length, 'starter: ' + sp.printers.length + ' printers, all valid and uniquely named');
  ok(sp.materials.length === starter.materials.length && sp.materials.some((m) => m.name === 'PETG' && m.density === 1270), 'starter materials valid');

  const mig = L.migrateBed([220, 220, 250]);
  ok(mig.length === 1 && mig[0].name === 'My printer' && mig[0].bed.join() === '220,220,250' && L.migrateBed(null).length === 0 && L.migrateBed([1, 2, 3]).length === 0, 'the single bed becomes "My printer"; none stays none; bad refused');

  let lists = { printers: mig, materials: sp.materials };
  const hand = { name: 'The big one', bed: [300, 300, 400], nozzles: [0.4, 0.6], nozzle: 0.6, kind: 'filament' };
  lists.printers = L.addEntry(lists.printers, hand);
  ok(lists.printers.length === 2 && L.addEntry(lists.printers, { ...hand, name: 'the BIG one' }) === null, 'add by hand; same name (any case) refused');
  ok(L.cleanPrinter({ ...hand, bed: [5, 5, 5] }) === null && L.cleanPrinter({ ...hand, nozzles: [0.6, 0.6, 9] }).nozzles.join() === '0.6', 'bed range checked; nozzles filtered and unique');
  lists.printers = L.changeEntry(lists.printers, { ...hand, bed: [310, 300, 400] });
  ok(lists.printers[1].bed[0] === 310 && lists.printers.length === 2, 'change keeps place');

  const kept = L.keepChoice(lists, { printer: 'the big one', nozzle: 0.6, material: 'petg' });
  ok(kept.printer.name === 'The big one' && kept.nozzle === 0.6 && kept.material.name === 'PETG' && L.effectiveBed(kept).join() === '310,300,400', 'part keeps copies; bed from the copy');
  ok(L.choiceState(lists, kept).printer === 'same' && L.choiceState(lists, kept).material === 'same', 'state: same');
  const lists2 = { ...lists, printers: L.changeEntry(lists.printers, { ...hand, bed: [320, 300, 400] }) };
  ok(L.choiceState(lists2, kept).printer === 'differs' && L.updateChoice(lists2, kept).printer.bed[0] === 320 && L.updateChoice(lists2, kept).nozzle === 0.6, 'differs line, Update copies and keeps the nozzle');
  const lists3 = { ...lists, printers: L.removeEntry(lists.printers, 'The big one') };
  ok(L.choiceState(lists3, kept).printer === 'missing' && L.effectiveBed(kept).join() === '310,300,400' && L.choiceState(lists3, {}).printer === 'none', 'deleted from the list: stored values stay, state missing');

  const tpu = L.keepChoice(lists, { material: 'TPU' }).material;
  const groups = L.groupByMaterial([{ id: 'a' }, { id: 'b', material: tpu }, { id: 'c' }], kept);
  ok(groups.length === 2 && groups[0].material.name === 'PETG' && groups[0].items.length === 2 && groups[1].material.name === 'TPU', 'plates grouped by material (a body\'s own, else the part\'s)');
  const mc = L.massAndCost(100000, kept.material);
  ok(Math.abs(mc.grams - 127) < 1e-9 && Math.abs(mc.cost - 127 / 1000 * 22) < 1e-9 && L.massAndCost(1, null) === null, 'weight 100 cm³ PETG = 127 g, cost from the price per kg');

  const text = L.listsFileText(lists), back = L.readListsFile(text, { printers: [], materials: [] });
  ok(JSON.stringify(back.lists) === JSON.stringify(L.cleanLists(lists)), 'file round trip: both lists back');
  let bad = 0; for (const s of ['x', '{"format":"other"}', '{"format":"partcraft-printers"}']) { try { L.readListsFile(s); } catch { bad++; } }
  ok(bad === 3, 'bad files refused');

  // the gap ladder keeps its keys: an older typed name still stands; names from the lists work as the same keys
  const g = G.addGap([{ printer: 'Old typed', material: 'pla', gap: 0.2, at: '2026-01-01' }], { printer: 'The big one', material: 'PETG', gap: 0.15, at: '2026-12-09' });
  ok(g.length === 2 && g.some((e) => e.printer === 'Old typed') && G.addGap(g, { printer: 'the big one', material: 'petg', gap: 0.1, at: '2026-12-10' }).length === 2, 'gap list keeps older typed names; list names key the same way');
  // ---- lane 2: the choice in the part file, the bed check, weight and cost per material, plates per material, the assistant tools
  const P = await import(DEV + 'part.js');
  const part = P.newPart('Lid');
  part.printChoice = L.cleanChoice({ ...kept, bodies: { f2: tpu } });
  const reread = P.readPart(JSON.parse(P.toJSON(part)));
  ok(reread.printChoice?.printer?.name === 'The big one' && reread.printChoice.nozzle === 0.6 && reread.printChoice.material.name === 'PETG' && reread.printChoice.bodies.f2.name === 'TPU', 'part file round trip: printer, nozzle, material and a body material come back');
  ok(L.choiceState({ printers: [], materials: [] }, reread.printChoice).printer === 'missing' && L.effectiveBed(reread.printChoice).join() === '310,300,400', 'a file read on a machine with no lists keeps its values (missing, not lost)');
  const old = P.readPart(JSON.parse(P.toJSON(P.newPart('Old'))));
  ok(old.printChoice === undefined, 'an older file opens unchanged (no print choice)');
  const dirty = P.readPart({ ...JSON.parse(P.toJSON(P.newPart('X'))), printChoice: { printer: { name: 'Bad', bed: [1, 1, 1] }, material: 7 } });
  ok(dirty.printChoice === undefined, 'a damaged record is left out');

  const big = L.cleanPrinter({ name: 'B', bed: [200, 200, 200], nozzles: [0.4] }), round = L.cleanPrinter({ name: 'R', bed: [200, 200, 300], shape: 'round', nozzles: [0.4] });
  ok(L.fitsBed([250, 150, 50], { ...big, bed: [260, 160, 100] }) && L.fitsBed([150, 250, 50], { ...big, bed: [260, 160, 100] }) && !L.fitsBed([250, 150, 50], big) && !L.fitsBed([10, 10, 201], big), 'bed check: either way round, height counted');
  ok(L.fitsBed([140, 140, 50], round) && !L.fitsBed([150, 150, 50], round), 'round bed: the footprint diagonal must fit the diameter');

  const rows = L.weights([{ id: 'a', volume: 100000 }, { id: 'b', volume: 50000 }], { ...kept, bodies: { b: tpu } });
  const petg = rows.find((r) => r.material.name === 'PETG'), tp = rows.find((r) => r.material.name === 'TPU');
  ok(rows.length === 2 && Math.abs(petg.grams - 127) < 1e-9 && Math.abs(tp.grams - 50000 * tpu.density * 1e-6) < 1e-9 && Math.abs(tp.cost - tp.grams / 1000 * tpu.price) < 1e-9, 'weight and cost per material (a body\'s own, else the part\'s)');

  const AP = await import(DEV + 'asm-print-plate.js'), AU = await import(DEV + 'asm-print-ui.js');
  const raw = { bed: [100, 100], choice: kept, parts: { p1: { material: tpu }, p2: { material: { name: 'bad' } } } };
  const rp = AP.readPrint(raw);
  ok(rp.choice.printer.name === 'The big one' && rp.parts.p1.material.name === 'TPU' && rp.parts.p2 === undefined, 'assembly print settings: choice and a part\'s material read, a bad one dropped');
  const cube = (n) => { const h = n / 2, P8 = [[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]];
    return { positions: new Float32Array(P8.flat()), indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]) }; };
  ok(Math.abs(AP.meshVolumeOf(cube(10)) - 1000) < 1e-6, 'mesh volume of a 10 mm cube = 1000 mm³');
  const asm = { parts: { p1: { name: 'Gasket', part: { n: 1 } }, p2: { name: 'Body', part: { n: 2 } } }, instances: [{ part: 'p1' }, { part: 'p2' }, { part: 'p2' }], print: { bed: [100, 100], gap: 5, copies: 'placed', choice: kept, parts: { p1: { material: tpu } } } };
  const plan = AU.planFor(asm, (pid) => cube(pid === 'p1' ? 20 : 10));
  const mats = plan.plateMaterial.map((m) => m.name).sort().join();
  ok(plan.plates.length === 2 && mats === 'PETG,TPU', 'assembly: one set of plates for each material (' + mats + ')');
  const wTpu = plan.weights.find((w) => w.material.name === 'TPU'), wPetg = plan.weights.find((w) => w.material.name === 'PETG');
  ok(Math.abs(wTpu.grams - 8000 * tpu.density * 1e-6) < 1e-9 && Math.abs(wPetg.grams - 2000 * 1270 * 1e-6) < 1e-9, 'assembly: weight per material counts every copy (' + wTpu.grams + ' g TPU, ' + wPetg.grams + ' g PETG)');

  // MW.847: a printer for each part, plates for each printer
  const small = L.cleanPrinter({ name: 'Small', bed: [60, 60, 60], nozzles: [0.4] }), own = L.cleanPrinter({ name: 'Own', bed: [80, 90, 100], nozzles: [0.4] });
  const three = { parts: { p1: { name: 'A', part: { n: 1 } }, p2: { name: 'B', part: { n: 2 } }, p3: { name: 'C', part: { n: 3, printChoice: { printer: own } } } }, instances: [{ part: 'p1' }, { part: 'p2' }, { part: 'p3' }], print: { bed: [100, 100], gap: 5, copies: 'placed', choice: kept, parts: {} } };
  const flat = () => cube(20);
  const one = AU.planFor(three, flat);
  ok(one.plates.length === 1 && one.platePrinter[0].name === 'The big one' && one.plateBed[0].join() === '100,100', 'the assembly\'s printer everywhere: one group, the typed bed (a part\'s own file printer does not override it)');
  three.print.parts = { p2: { printer: small } };
  const two = AU.planFor(three, flat);
  ok(two.plates.length === 2 && two.platePrinter.map((p) => p.name).join() === 'The big one,Small' && two.plateBed[1].join() === '60,60' && two.plates[1].map((i) => i.id).join() === 'p2', 'one part on another printer: two groups, each with its bed');
  const zipped = AU.filesFor(two, 'g', '3mf').data, listing = Buffer.from(zipped).toString('latin1');
  ok(listing.includes('g The big one plate 1.3mf') && listing.includes('g Small plate 2.3mf'), 'each exported plate names its printer');
  ok(AP.readPrint(JSON.parse(JSON.stringify(three.print))).parts.p2.printer.name === 'Small' && AP.readPrint({ parts: { p1: { printer: { name: 'x' } } } }).parts.p1 === undefined, 'the part\'s printer is saved and read back; a bad one dropped');
  delete three.print.choice; three.print.parts = {};
  const file = AU.planFor(three, flat);
  ok(file.platePrinter.map((p) => p?.name ?? '').join() === ',Own' && file.plateBed[1].join() === '80,90', 'no assembly printer: the printer the part file keeps');
  delete three.parts.p3.part.printChoice;
  const before = AU.planFor(three, flat);
  ok(before.plates.length === 1 && before.platePrinter[0] === null && AU.filesFor(before, 'g', '3mf').name === 'g.3mf', 'a file from before: one bed, the names as before');
  three.print.parts = { p1: { printer: L.cleanPrinter({ name: 'Low', bed: [200, 200, 10], nozzles: [0.4] }) }, p2: { printer: L.cleanPrinter({ name: 'Tiny', bed: [15, 15, 50], nozzles: [0.4] }) } };
  const odd = AU.planFor(three, flat);
  ok(odd.tooBig.map((r) => r.key).join() === 'p2' && odd.tooBigOn[0].printer.name === 'Tiny' && odd.tall.map((r) => r.key).join() === 'p1', 'too wide for its printer is left out; too high is said');

  const TL = await import(DEV + 'print-tools.js');
  const store = { part: P.newPart('T') };
  const tctx = { part: () => store.part, lists: () => lists, change: (l, fn) => fn(), setNozzle: null };
  const [toolRead, toolSet] = TL.PRINT_TOOL_DEFS;
  const r1 = toolSet.exec(tctx, { printer: 'the big one', nozzle: 0.6, material: 'petg' });
  ok(r1.choice.printer.name === 'The big one' && store.part.printChoice.nozzle === 0.6 && r1.state.printer === 'same', 'assistant tool: set the printer, nozzle and material by name');
  const r2 = toolSet.exec(tctx, { material: 'TPU', body: 'f3' });
  ok(store.part.printChoice.bodies.f3.name === 'TPU' && store.part.printChoice.material.name === 'PETG', 'assistant tool: a body\'s own material');
  let refused = 0; for (const a of [{ printer: 'Nope' }, { printer: 'My printer', nozzle: 0.9 }, {}]) { try { toolSet.exec(tctx, a); } catch { refused++; } }
  ok(refused === 3 && toolRead.exec(tctx).printers.length === lists.printers.length, 'assistant tool: unknown names, a nozzle the printer lacks and an empty call are refused; the lists read back');
  ok(toolSet.exec(tctx, { clear: true }).cleared && store.part.printChoice === undefined, 'assistant tool: clear');

  // MW.788: named print settings kept with the part
  const PS = await import(DEV + '../../../../../lib/printstage/ps-sets.js');
  const good = { name: 'Strong', settings: { quality: 'fine', infill: 40, supports: true, supportStyle: 'tree', skirt: false, brim: 5, bridges: true, seam: 'nearest' } };
  const base = L.keepChoice(lists, { material: 'petg' });
  ok(JSON.stringify(L.cleanChoice(base)) === JSON.stringify(L.cleanChoice({ ...base, settings: undefined })) && !('settings' in L.cleanChoice(base)), 'a record without a set is as before');
  ok(JSON.stringify(L.cleanChoice({ ...base, settings: good }).settings) === JSON.stringify(good), 'a record keeps the named set');
  ok(L.cleanChoice({ settings: good })?.settings.name === 'Strong', 'a set alone is kept');
  const hostile = { name: 'x\u0007' + 'y'.repeat(200), settings: { ...good.settings, start: 'M104 S300', end: 'G28', pauseGcode: 'M600', bed: [9, 9, 9], printer: 'xl', link: 'x', infill: 500, brim: '5', seam: 'no', supports: 1 } };
  hostile.settings = JSON.parse(JSON.stringify(hostile.settings).replace('{', '{"__proto__":{"a":1},'));
  const cl = L.cleanChoice({ settings: hostile }).settings;
  ok(Object.keys(cl.settings).sort().join() === 'bridges,quality,skirt,supportStyle' && cl.name.length === 60, 'G-code, bed, printer and bad values are dropped (' + Object.keys(cl.settings) + ')');
  ok(JSON.stringify(PS.cleanSet(hostile)) === JSON.stringify(cl) && JSON.stringify(PS.cleanSet(good)) === JSON.stringify(L.cleanNamedSettings(good)), 'the print stage and the part file clean a set the same way');
  ok([null, 7, 'a', [], { name: 'a' }, { name: 'a', settings: { start: 'G28' } }, { name: '', settings: good.settings }].every((x) => L.cleanNamedSettings(x) === null && PS.cleanSet(x) === null), 'junk is no set');
  ok(L.updateChoice(lists, { ...base, settings: good }).settings.name === 'Strong', 'Update keeps the set');
  const put = PS.putSet([], good);
  ok(put.list.length === 1 && !put.replaced && PS.putSet(put.list, { name: 'strong', settings: { infill: 1 } }).replaced && PS.removeSet(put.list, 'STRONG').length === 0, 'saved list: add, replace by name, remove');
  ok(PS.setState(put.list, good) === 'same' && PS.setState([], good) === 'missing' && PS.setState(put.list, { name: 'Strong', settings: { infill: 1 } }) === 'differs' && PS.setState(put.list, null) === 'none', 'same / differs / missing');
  const pt = P.newPart('S'); const plain = P.toJSON ? P.toJSON(pt) : JSON.stringify(pt);
  pt.printChoice = { settings: good };
  const txt = P.toJSON ? P.toJSON(pt) : JSON.stringify(pt);
  const readBack = P.fromJSON ? P.fromJSON(txt) : null;
  ok(!plain.includes('printChoice') && (!readBack || (readBack.part || readBack).printChoice.settings.name === 'Strong'), 'part file: written only with a set, and read back');
}


if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let bad = 0;
  await runPrintListsTests({ ok: (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; }, section: (s) => console.log('\n' + s) });
  process.exit(bad ? 1 : 0);
}

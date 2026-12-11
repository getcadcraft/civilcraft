/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sheet-own-notes-test.mjs: general notes of your own, the symbol legend and the wrapping keynote legend on sheets (MW.222), DOM-free:
 *   node bin/test-bimcraft.mjs --ownnotes
 * The markup, the fields, wrapping, columns and overflow (sheet-own-notes.js), the keynote wrap (keynotes.js), what the symbol legend
 * collects (sheet-legend.js), composeSheet and its PDF, and the note sets and sheet records in the IFC (older sheets unchanged).
 */
import path from 'node:path';

export async function ownNotesMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) + ')' : '')); };
  const load = (f) => import(path.join(APP, f));
  const N = await load('sheet-own-notes.js'), K = await load('keynotes.js'), SL = await load('sheet-legend.js'), RS = await load('res-sheets.js'), V = await load('views-model.js');
  const { missing } = await load('i18n.js');

  console.log('== markup and fields');
  const TEXT = '# General\n1. Dimensions are in millimetres.\n7. Check {project.name} on site.\n- a bullet\n   that goes on\n\nA paragraph\nof two lines.\n# Next\n1) again';
  const b = N.parseMarkup(TEXT);
  ok(b.map((x) => x.type).join() === 'heading,num,num,bullet,para,heading,num', 'headings, numbered lines, bullet, paragraph', b.map((x) => x.type));
  ok(b[1].n === 1 && b[2].n === 2 && b[6].n === 1, 'numbered lines are renumbered, from 1 after each heading');
  ok(b[3].text === 'a bullet that goes on' && b[4].text === 'A paragraph of two lines.' && b[4].gap === true, 'an indented line continues; plain lines join; a blank line separates');
  const f = N.fillFields('P {project.name}, {client.name}, {constructor}, <b>{date}</b>', { 'project.name': 'Casa', date: '2026-12-07' });
  ok(f.text === 'P Casa, {client.name}, {constructor}, <b>2026-12-07</b>' && f.unfilled.join() === 'client.name,constructor', 'fields by name from the values given only; the others stay as written and are listed', f);
  ok(N.cleanSet({ id: 'x', name: ' a\u0000b ', text: 'y'.repeat(9000) }).text.length === N.MAX_SET_TEXT && N.cleanSet({ id: 'x' }).id === '', 'a set is cleaned and capped');
  ok(N.cleanPlaced([{ set: 'notes-1', columns: 9 }, { set: 'bad' }, { set: 'notes-2', x: 5, y: 'z' }]).map((p) => p.set + ':' + p.columns + ':' + (p.x ?? '-')).join() === 'notes-1:4:-,notes-2:1:-', 'placements cleaned: columns 1 to 4, a place only with both numbers');

  console.log('== wrap, columns, overflow');
  const six = { text: '# Heading\n' + Array.from({ length: 6 }, (_, i) => (i + 1) + '. Note number ' + (i + 1) + ' says that every dimension is checked on site before work starts.').join('\n') };
  const one = N.layOutNotes(six, { width: 68, columns: 1, size: 7 });
  const two = N.layOutNotes(six, { width: 138, columns: 2, size: 7 });
  const room = (s, size) => s.length * size * 25.4 / 72 * 0.52;
  ok(one.columns.length === 1 && one.columns[0].length > 12 && one.columns[0].every((l) => l.dx + room(l.s, l.size) <= one.colWidth + 1e-9), 'one column: every line wraps inside the width', one.columns[0].length);
  ok(two.columns.length === 2 && two.height < one.height * 0.65 && two.overflow === 0, 'two columns balance a set that fits', [two.columns.map((c) => c.length), two.height, one.height]);
  const tight = N.layOutNotes(six, { width: 68, columns: 1, height: 30, size: 7 });
  ok(tight.overflow > 0 && tight.height <= 30 + 1e-9 && tight.overflow + tight.columns[0].length === one.columns[0].length, 'what does not fit is counted, line for line', [tight.overflow, tight.columns[0].length]);
  const flow = N.layOutNotes(six, { width: 138, columns: 2, height: 18, size: 7 });
  ok(flow.columns.length === 2 && flow.overflow > 0 && flow.height <= 18 + 1e-9, 'a full column flows into the next, then counts the rest', flow.overflow);
  for (let h = 8; h < 60; h += 1.5) {
    const l = N.layOutNotes({ text: 'a\n\nb\n\nc\n\n# Head\nafter it\n\nd' }, { width: 142, columns: 4, height: h, size: 7 });
    const last = l.columns.map((c) => c[c.length - 1]?.s);
    if (last.includes('Head')) { ok(false, 'a heading is never the last line of a column', [h, last]); break; }
  }
  const starts = two.columns[1][0];
  ok(starts.mark || two.columns[0].length > 0 && two.columns[1].filter((l, i) => i < 2 && !l.mark).length !== 1, 'no single line of a note is sent over to the next column', starts);
  ok(N.wrapText('x'.repeat(200), 30, 7).every((s) => room(s, 7) <= 30), 'a word longer than the column is cut to it');

  console.log('== keynote legend wrap');
  const long = 'Face brick to match existing, laid in stretcher bond with flush joints, weep holes at 900 centres above every flashing and opening head, sample first';
  const lg = K.buildLegend([{ kind: 'classification', key: 'A1', text: long }, ...['B', 'C', 'D', 'E', 'F'].map((k) => ({ kind: 'layer', key: k }))]);
  ok(long.length >= 145 && lg[0].text.length === long.length, 'a ' + long.length + '-character keynote is kept whole');
  const plain = K.legendItems(lg, { x: 100, y: 200, title: 'Keynotes' });
  ok(plain.length === 1 + lg.length * 2 && plain[2].s === long && K.legendHeight(lg, { title: 'Keynotes' }) === 12 + 6 * 10, 'without options: one line an entry, as before');
  const wr = K.legendItems(lg, { x: 100, y: 200, title: 'Keynotes', width: 68 });
  ok(wr.length > plain.length && wr.filter((i) => i.x === 107).every((i) => room(i.s, 7) <= 61 + 1e-9) && wr.filter((i) => i.x === 100 && i.bold && /^\d+$/.test(i.s)).length === 6, 'with a width the entry wraps and the number keeps its column');
  const col = K.legendLayout(lg, { title: 'Keynotes', width: 68, maxHeight: 60 });
  ok(col.columns.length === 2 && col.height <= 60, 'at 60 mm the legend continues in a second column', [col.columns.map((c) => c.length), col.height]);
  ok(K.legendItems(lg, { x: 100, y: 200, title: 'Keynotes', width: 68, maxHeight: 60 }).some((i) => i.x === 172), 'the second column stands beside the first');

  console.log('== the sheet');
  const scene = {
    walls: [{ poly: [[0, 0], [4000, 0], [4000, 200], [0, 200]], pieces: [[[0, 0], [4000, 0], [4000, 200], [0, 200]]] }],
    symbols: [{ opening: 'door', poly: [[500, 0], [1400, 900]], lines: [] }, { opening: 'window', poly: [[2000, 0], [3000, 200]], lines: [] }, { legend: 'section', poly: [[0, -500], [4000, -400]], lines: [] }],
    rooms: [], dims: [], cut: [],
  };
  const view = { bounds: { x0: 0, y0: 0, x1: 4000, y1: 3000 }, notes: [{ t: 'tag', of: 'door', shape: 'box', s: 'D1', x: 1, y: 1 }, { t: 'tag', of: 'window', shape: 'hex', s: 'W1', x: 2, y: 1 }] };
  const col1 = SL.collectSymbols([{ scene }, { view }]);
  ok(col1.map((e) => e.key).join() === 'door,window,tag-door,tag-window,section,fill:wall', 'the legend lists what the views draw, once each, in order', col1.map((e) => e.key));
  ok(SL.collectSymbols([{ scene }, { scene }]).length === 4 && SL.collectSymbols([]).length === 0, 'two views of the same kinds add nothing; no views, nothing');
  ok(SL.collectSymbols([{ scene: { ...scene, crop: [5000, 5000, 6000, 6000] } }]).length === 0, 'what a crop leaves out is not listed');
  const layered = { walls: [{ poly: [[0, 0]], layers: [{ fill: 'diagonal', color: '#aa5533', fillColor: '#333333', materialName: 'Brick', polys: [[[0, 0]]] }, { fill: 'none', polys: [] }] }] };
  ok(SL.collectSymbols([{ scene: layered }]).map((e) => e.name).join() === 'Brick', 'a layered wall lists its materials\' fills');

  const input = { plans: [{ ref: 'L1', title: 'Level 1', scene }], elevations: [], sections: [], schedules: [], noteSets: [{ id: 'notes-1', name: 'General', text: six.text + '\n7. Project {project.name}, {client.name}.' }] };
  const base = { number: 'A-1', title: 'T', views: [{ kind: 'plan', ref: 'L1', x: 150, y: 150, ratio: 50 }] };
  const opts = { paper: 'a3', units: 'mm', project: 'Casa Uno', date: '2026-12-07', info: {} };
  const before = RS.composeSheet(base, input, opts);
  const spec = { ...base, ownNotes: [{ set: 'notes-1', columns: 2 }], symbolLegend: {} };
  const sh = RS.composeSheet(spec, input, opts);
  const texts = sh.items.filter((i) => i.t === 'text').map((i) => i.s);
  ok(JSON.stringify(sh.items.slice(0, before.items.length)) === JSON.stringify(before.items) && before.blocks === undefined, 'a sheet without the new options is drawn as before');
  ok(sh.blocks.map((x) => x.key).join() === 'symbols,notes:0' && texts.includes('Symbols') && texts.includes('Door') && texts.includes('Section mark') && texts.includes('Wall, cut'), 'composeSheet draws the symbol legend and the notes');
  ok(/Casa Uno/.test(texts.join(' ')) && texts.join(' ').includes('{client.name}') && sh.unfilled.join() === 'client.name' && sh.overflow.length === 0, 'the project name fills in; an empty field stays and is reported', sh.unfilled);
  const [sb, nb] = sh.blocks.map((x) => x.box);
  ok(nb[3] <= sb[1] && nb[2] <= 420 - 10 && nb[0] === 420 - 12 - 140 && nb[1] >= 28, 'the notes stand under the symbol legend, inside the frame, two columns wide', [sb, nb]);
  const moved = RS.composeSheet({ ...spec, ownNotes: [{ set: 'notes-1', columns: 1, x: 20, y: 280, width: 90 }] }, input, opts);
  ok(moved.blocks[1].box[0] === 20 && moved.blocks[1].box[3] === 280 && moved.blocks[1].box[2] === 110, 'a dragged block stands where it was put');
  const squeezed = RS.composeSheet({ ...spec, ownNotes: [{ set: 'notes-1', columns: 1, x: 20, y: 50 }] }, input, opts);
  ok(squeezed.overflow.length === 1 && squeezed.overflow[0].n > 0 && squeezed.overflow[0].name === 'General', 'near the foot of the sheet the lines that do not fit are reported', squeezed.overflow);
  ok(RS.composeSheet({ ...spec, ownNotes: [{ set: 'notes-9', columns: 1 }] }, input, opts).blocks.length === 1, 'a set that is gone draws nothing');
  const legend = [{ n: 1, kind: 'layer', key: 'A', text: long }];
  const oldL = RS.composeSheet({ ...base, legend }, input, opts), newL = RS.composeSheet({ ...base, legend, legendFit: { max: 0 } }, input, opts);
  ok(oldL.items.some((i) => i.s === long) && !newL.items.some((i) => i.s === long) && newL.items.some((i) => i.s?.startsWith('Face brick')), 'a legend saved before prints one line; one set to wrap wraps');
  const six2 = RS.composeSheet({ ...base, legend: lg, legendFit: { max: 60 } }, input, opts);
  const xs = six2.items.filter((i) => i.bold && /^\d$/.test(i.s || '') && i.size === 7).map((i) => i.x);
  ok(new Set(xs).size === 2 && Math.max(...six2.items.filter((i) => i.x !== undefined && i.align === 'left').map((i) => i.x)) < 410, 'two legend columns, the whole block inside the sheet', [...new Set(xs)]);
  ok(RS.sideWidth({ legend: [] }, 'a3') === 0 && RS.sideWidth({ legend }, 'a3') === RS.LEGEND_W && RS.sideWidth(spec, 'a3') === 140, 'Arrange for me keeps the views out of what stands in the column');
  const pdf = new TextDecoder('latin1').decode(RS.setPdf([RS.composeSheet({ ...spec, legend, legendFit: { max: 60 } }, input, opts)], { paper: 'a3', title: 't' }));
  ok(pdf.startsWith('%PDF') && pdf.includes('(Symbols)') && pdf.includes('Casa') && pdf.includes('(Heading)') && pdf.includes('(Face brick'), 'all three are in the PDF', [pdf.includes('(Symbols)'), pdf.includes('Casa'), pdf.includes('(Heading)'), pdf.includes('(Face brick')]);

  console.log('== calculation blocks (MW.565)');
  const DT = await load('doc-template.js');
  const { createCalcs } = await import(path.join(ROOT, 'public_html/assets/scripts/calc.js'));
  const csrc = DT.docSource({ ixs: [], calc: () => createCalcs() });
  const CTEXT = '# Areas of the plan\nspan = 6 m\nwide = span * 2\nbad = span + 2 kN\ndoors = [count IfcDoor]\nper = wide / doors\nnonsense\ntotal = {{count IfcDoor}}';
  const cr = DT.calcRows(CTEXT, csrc);
  ok(cr.rows[0].note === 'Areas of the plan' && cr.rows[1].name === 'span' && cr.rows[1].text === '6 m' && cr.rows[2].text === '12 m', 'the same function as the document block works the lines out, notes kept', cr.rows.slice(0, 3));
  ok(cr.rows[3].error && !cr.rows[3].text && cr.rows[4].text === '0' && cr.rows.find((r) => r.name === 'per')?.error, 'units that do not add and a division by zero carry their reason', cr.rows.slice(3, 6));
  ok(cr.rows.some((r) => r.formula === 'nonsense' && r.error === 'not a calculation'), 'a line that is not a calculation is shown with that reason, not run');
  ok(DT.calcRows('x = 1', DT.docSource({ ixs: [] })).error === 'no engine', 'without the engine the answer says so');
  const inj = DT.calcRows('a = 1\n{{/calc}}\n{{project}}\nb = 2', csrc);
  ok(inj.rows.filter((r) => r.name).map((r) => r.name).join() === 'a,b', 'a template tag inside a set cannot leave the block', inj.rows);
  ok(N.cleanCalcSet({ id: 'notes-1', name: ' a\u0000b ', text: 'y'.repeat(9000) }).id === '' && N.cleanCalcSet({ id: 'calc-3', name: 'A', text: 'x' }).id === 'calc-3' && N.cleanCalcSet({ text: 'y'.repeat(9000) }).text.length === N.MAX_CALC_TEXT, 'a calc set is cleaned and capped; its id is calc-<n>');
  ok(N.cleanCalcPlaced([{ set: 'calc-1', width: 5 }, { set: 'notes-1' }, { set: 'calc-2', x: 5, y: 'z' }]).map((p) => p.set + ':' + (p.width ?? '-') + ':' + (p.x ?? '-')).join() === 'calc-1:40:-,calc-2:-:-', 'placed blocks are cleaned: width kept at 40 or more, a place needs both x and y');
  const cl = N.layOutCalc({ name: 'Areas' }, cr, { width: 120 });
  const ctexts = cl.lines.map((l) => l.s);
  ok(ctexts[0] === 'Areas' && cl.lines[0].bold && ctexts.includes('span') && ctexts.includes('6 m') && ctexts.includes('Areas of the plan') && cl.overflow === 0, 'the table: title on top, name, formula and result in three columns', ctexts.slice(0, 8));
  const xs3 = new Set(cl.lines.filter((l) => l.s === 'span' || l.s === 'span * 2' || l.s === '12 m').map((l) => l.dx));
  ok(xs3.size === 3 && cl.rules.length > 4 && cl.lines.every((l) => l.dy > 0 && l.dy <= cl.height + 1e-9), 'three columns with rules, every line inside the block', [...xs3]);
  ok(ctexts.some((s) => /^\?/.test(s)), 'a failing line shows its reason in the result cell', ctexts.filter((s) => /^\?/.test(s)));
  const tcl = N.layOutCalc({ name: 'Areas' }, cr, { width: 120, height: 14 });
  ok(tcl.overflow > 0 && tcl.height <= 14 + 1e-9, 'rows that do not fit are counted', tcl.overflow);
  ok(N.layOutCalc({ name: 'E' }, { rows: [], error: 'no engine' }, {}).lines.some((l) => l.s === 'no engine'), 'an empty answer with a reason prints the reason');
  const items = N.calcItems(cl, { x: 10, y: 200 });
  ok(items.some((i) => i.t === 'line') && items.filter((i) => i.t === 'text').every((i) => i.y < 200 && i.x >= 10), 'sheet items hang below y');
  let runs = 0;
  const cinput = { ...input, calcSets: [{ id: 'calc-1', name: 'Areas', text: CTEXT }], calcRun: (text) => { runs++; return DT.calcRows(text, csrc); } };
  const cspec = { ...base, calcBlocks: [{ set: 'calc-1' }] };
  const c1 = RS.composeSheet(cspec, cinput, opts), c2 = RS.composeSheet({ ...cspec, number: 'A-2', calcBlocks: [{ set: 'calc-1', x: 20, y: 280, width: 100 }] }, cinput, opts);
  ok(c1.blocks.map((x) => x.key).join() === 'calc:0' && c1.items.some((i) => i.s === '12 m') && c2.blocks[0].box[0] === 20 && c2.blocks[0].box[3] === 280 && runs === 2, 'composeSheet draws the table, worked out again on each sheet and each draw; the same set stands on two sheets', runs);
  ok(JSON.stringify(RS.composeSheet(base, cinput, opts).items) === JSON.stringify(before.items) && RS.sideWidth(cspec, 'a3') === N.CALC_W, 'a sheet without a block is drawn as before; the column keeps its width for one');
  const cinput2 = { ...cinput, calcRun: (text) => DT.calcRows(text.replace('span = 6 m', 'span = 7 m'), csrc) };
  ok(RS.composeSheet(cspec, cinput2, opts).items.some((i) => i.s === '14 m') && !RS.composeSheet(cspec, cinput2, opts).items.some((i) => i.s === '12 m'), 'the numbers follow the model: nothing is kept');
  ok(RS.composeSheet({ ...cspec, calcBlocks: [{ set: 'calc-9' }] }, cinput, opts).blocks.length === 0 && !RS.composeSheet(cspec, { ...input, calcSets: cinput.calcSets }, opts).items.some((i) => i.s === '12 m'), 'a set that is gone draws nothing; with no runner the block says so instead of a number');
  const cpdf = new TextDecoder('latin1').decode(RS.setPdf([c1, c2], { paper: 'a3', title: 't' }));
  ok(cpdf.startsWith('%PDF') && (cpdf.match(/\(Areas\)/g) || []).length >= 2 && cpdf.includes('(12 m)'), 'the PDF of two sheets shows both tables');

  console.log('== kept in the IFC');
  const { ModelWriter } = await load('model-write.js');
  const { IfcEditor } = await load('ifc-edit.js');
  const NM = await load('new-model.js');
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((x) => eng.load(x))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await boot(new TextEncoder().encode(NM.newBuilding({ name: 'Notes house', levels: NM.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'n.ifc', now: new Date('2026-12-07T12:00:00Z') })));
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const hard = '# Título "x" \\ y\n1. line with \'quotes\', 50 %, Ø12 and <script>';
  const id = ed.modelChange(V.saveNoteSet({ name: 'General', text: hard })).noteSet;
  const id2 = ed.modelChange(V.saveNoteSet({ name: 'Electrical', text: 'e' })).noteSet;
  const s1 = ed.modelChange(V.saveSheet({ number: 'A-1', title: 'A', paper: 'a3', views: [], ownNotes: [{ set: id, columns: 2 }, { set: id2, columns: 1, x: 10, y: 100 }], symbolLegend: {}, legend, legendFit: { max: 60 } })).sheet;
  const s2 = ed.modelChange(V.saveSheet({ number: 'A-2', title: 'B', paper: 'a3', views: [] })).sheet;
  ed = await boot(ed.save());
  ok(id === 'notes-1' && id2 === 'notes-2' && V.readNoteSets(W()).find((x) => x.id === id).text === hard, 'a set comes back letter for letter after save and reopen', V.readNoteSets(W()));
  let a = V.readSheets(W()).find((x) => x.id === s1);
  const c = V.readSheets(W()).find((x) => x.id === s2);
  ok(a.ownNotes.length === 2 && a.ownNotes[1].x === 10 && a.symbolLegend && a.legendFit.max === 60, 'the sheet keeps its notes, symbol legend and wrap');
  ok(!('ownNotes' in c) && !('symbolLegend' in c) && !('legendFit' in c), 'a sheet without them reads as an older file does');
  ed.modelChange(V.saveNoteSet({ id, name: 'General', text: 'changed' }));
  ok(V.readNoteSets(W()).find((x) => x.id === id).text === 'changed' && V.readNoteSets(W()).length === 2, 'editing a set keeps its id');
  ed.modelChange(V.deleteNoteSet(id));
  a = V.readSheets(W()).find((x) => x.id === s1);
  ok(V.readNoteSets(W()).length === 1 && a.ownNotes.length === 1 && a.ownNotes[0].set === id2, 'deleting a set takes it off its sheets');
  let why = '';
  try { for (let i = 0; i < 25; i++) ed.modelChange(V.saveNoteSet({ name: 'n' + i, text: '' })); } catch (e) { why = e.key || e.message; }
  ok(V.readNoteSets(W()).length === N.MAX_SETS && why === 'model.err.ns.many', 'at most 20 sets', why);
  const cid = ed.modelChange(V.saveCalcSet({ name: 'Areas', text: CTEXT })).calcSet;
  const cid2 = ed.modelChange(V.saveCalcSet({ name: 'Loads', text: 'q = 5 kN/m' })).calcSet;
  const sc1 = ed.modelChange(V.saveSheet({ number: 'C-1', title: 'C', paper: 'a3', views: [], calcBlocks: [{ set: cid }, { set: cid2, x: 10, y: 100, width: 90 }] })).sheet;
  const sc2 = ed.modelChange(V.saveSheet({ number: 'C-2', title: 'D', paper: 'a3', views: [], calcBlocks: [{ set: cid }] })).sheet;
  ed = await boot(ed.save());
  ok(cid === 'calc-1' && V.readCalcSets(W()).find((x) => x.id === cid).text === CTEXT , 'a calc set comes back letter for letter after save and reopen, beside the note sets');
  ok(V.readSheets(W()).find((x) => x.id === sc1).calcBlocks.length === 2 && V.readSheets(W()).find((x) => x.id === sc2).calcBlocks[0].set === cid && !('calcBlocks' in V.readSheets(W()).find((x) => x.id === s2)), 'the same set on two sheets is kept; a sheet without one reads as an older file does');
  ed.modelChange(V.deleteCalcSet(cid));
  ok(V.readCalcSets(W()).length === 1 && V.readSheets(W()).find((x) => x.id === sc1).calcBlocks.length === 1 && !('calcBlocks' in V.readSheets(W()).find((x) => x.id === sc2)), 'deleting a calc set takes it off every sheet that shows it');
  why = '';
  try { for (let i = 0; i < 25; i++) ed.modelChange(V.saveCalcSet({ name: 'c' + i, text: '' })); } catch (e) { why = e.key || e.message; }
  ok(V.readCalcSets(W()).length === N.MAX_CALC_SETS && why === 'model.err.cs.many', 'at most 20 calc sets', why);
  const miss = missing().filter((k) => /^(sleg|ns|cs|sheet\.own|sheet\.calc|model\.err\.(ns|cs))\./.test(k));
  ok(!miss.length, 'every string used is in the language file', miss);
  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}

/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --responsibilities` (0.14 MW.406 lane 1): the responsibilities store (responsibilities.js), no DOM. */
import fs from 'node:fs';
import path from 'node:path';

export async function responsibilitiesMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const R = await import(path.join(APP, 'responsibilities.js'));
  const PI = await import(path.join(APP, 'project-info.js'));
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  const t = (k) => en[k] ?? k;
  let bad = 0;
  const ok = (c, label) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + label); };
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  const throwsKey = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  const text = N.newBuilding({ name: 'Sample house', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-01T12:00:00Z') });
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return { eng, ed: new IfcEditor(WebIFC, eng) }; };
  const { ed } = await open(new TextEncoder().encode(text));
  const W = (e = ed) => new ModelWriter(e.W, e.api, e.mid);
  const save = (tb) => ed.modelChange(R.saveOp(tb), { label: 'Responsibilities', verb: 'Saved' });

  console.log('== Starter list');
  const st = R.starterTable(t);
  const nTasks = st.groups.reduce((n, g) => n + g.tasks.length, 0);
  ok(st.groups.length === 5 && nTasks === 30, 'five headings, 30 tasks (' + st.groups.length + '/' + nTasks + ')');
  ok(st.groups.every((g) => g.name && !g.name.startsWith('resp.') && g.tasks.every((k) => k.name && !k.name.startsWith('resp.'))), 'every starter word is in lang/en.json');
  ok(new Set(st.groups.flatMap((g) => g.tasks.map((k) => k.name))).size === 30, 'task names are all different');
  ok(R.readResponsibilities(W()).groups.length === 0, 'a project with none reads an empty table');

  console.log('== Clean (untrusted)');
  const h = R.cleanTable({ parties: [{ id: 'p1', name: ' Architect ' }, { id: 'p1', name: 'architect' }, { name: '' }, 'junk', { id: '../x', name: 'Contractor\u0000', role: 'Builds' }],
    groups: [{ name: '  ', tasks: [] }, { id: 'g1', name: 'Fire', tasks: [{ id: 't1', name: 'Drawings', cells: { p1: 'a', p2: 'r', zz: 'R', p3: 'X' } }, { name: '' }, 5] }] });
  ok(h.table.parties.map((p) => p.name).join() === 'Architect,Contractor' && h.table.parties[1].id === 'p2', 'blank, duplicate and junk parties dropped; hostile id replaced');
  ok(JSON.stringify(h.table.groups[0].tasks[0].cells) === '{"p1":"A","p2":"R"}', 'cells: letters upper-cased; unknown party and bad letter dropped');
  ok(h.errors.length >= 7, 'each said (' + h.errors.length + ')');
  ok(R.cleanTable('{bad').errors[0].key === 'resp.err.json' && throwsKey(() => R.saveOp('{bad')) === 'resp.err.json', 'broken JSON said and refused');
  const longName = 'x'.repeat(300);
  ok(R.cleanTable({ parties: [{ name: longName }] }).table.parties[0].name.length === 120, 'names cut at 120 characters');
  ok(R.cleanTable({ parties: Array.from({ length: 70 }, (_, i) => ({ name: 'P' + i })) }).table.parties.length === 60, 'at most 60 parties');
  ok(throwsKey(() => R.saveOp({ parties: Array.from({ length: 70 }, (_, i) => ({ name: 'P' + i })) })) === 'resp.err.toomanyparties', 'too many parties refuses the save');
  const many = { groups: [{ name: 'G', tasks: Array.from({ length: 1100 }, (_, i) => ({ name: 'Task ' + i })) }] };
  ok(R.cleanTable(many).table.groups[0].tasks.length === 1000, 'at most 1,000 tasks');

  console.log('== Issues and filter');
  let tb = { parties: [{ id: 'p1', name: 'Architect', role: '' }, { id: 'p2', name: 'Structural engineer', role: '' }, { id: 'p3', name: 'Contractor', role: '' }],
    groups: [{ id: 'g1', name: 'Design', tasks: [
      { id: 't1', name: 'Fire strategy drawings', note: '', cells: { p2: 'R', p1: 'A', p3: 'I' } },
      { id: 't2', name: 'Nobody does this', note: '', cells: { p1: 'A' } },
      { id: 't3', name: 'Two approve', note: '', cells: { p1: 'R', p2: 'A', p3: 'A' } },
      { id: 't4', name: 'Empty', note: '', cells: {} }] }, { id: 'g2', name: 'Site', tasks: [{ id: 't5', name: 'Inspections', note: '', cells: { p3: 'R' } }] }] };
  const iss = R.issues(tb);
  ok(iss.map((i) => i.task + ':' + i.kinds.join('+')).join() === 't2:noR,t3:manyA,t4:noR', 'no R and more than one A found (' + iss.map((i) => i.task + ':' + i.kinds.join('+')).join() + ')');
  ok(R.filterByParty(tb, 'p3').groups.map((g) => g.tasks.map((k) => k.id).join('+')).join() === 't1+t3,t5', 'filter by party: only tasks with a letter for it');
  ok(R.filterByParty(tb, 'p3').groups.length === 2 && R.filterByParty({ ...tb, groups: [tb.groups[1]] }, 'p1').groups.length === 0, 'a heading left with no task is dropped');

  console.log('== Write to the model, read back, undo');
  tb.groups[0].tasks[0].name = "Fire engineer's Αθήνα σχέδια";   // apostrophe and Greek
  tb.parties[2].name = 'Εργολάβος';
  save(tb);
  let back = R.readResponsibilities(W());
  ok(JSON.stringify(back) === JSON.stringify(R.cleanTable(tb).table), 'the table reads back as written');
  ok(back.groups[0].tasks[0].name === "Fire engineer's Αθήνα σχέδια" && back.parties[2].name === 'Εργολάβος', 'an apostrophe and Greek letters survive');
  const ifc = Buffer.from(ed.save()).toString('latin1');
  ok(/IFCPROPERTYSET\('[^']*',#\d+,'CadCraft_Responsibilities'/.test(ifc), 'the project has the property set CadCraft_Responsibilities');
  ok(/'cadcraft-responsibilities 1'/.test(ifc), 'Format is written');
  const n0 = ed.changes.length;
  tb.groups[0].tasks[1].cells.p2 = 'R';
  save(tb);
  ok(ed.changes.length === n0 + 1 && R.issues(R.readResponsibilities(W())).every((i) => i.task !== 't2'), 'one change, one undo step');
  ed.undo();
  ok(R.issues(R.readResponsibilities(W())).some((i) => i.task === 't2') && R.readResponsibilities(W()).groups[0].tasks[1].cells.p2 === undefined, 'undo takes it back');
  ed.redo();
  ok(R.readResponsibilities(W()).groups[0].tasks[1].cells.p2 === 'R', 'redo');
  ed.undo();
  const re = await open(ed.save());
  ok(R.readResponsibilities(W(re.ed)).groups[0].tasks[0].name.includes('Αθήνα') && R.readResponsibilities(W(re.ed)).parties.length === 3, 'all there after save and reopen');

  console.log('== Project information is not touched');
  const pi0 = JSON.stringify(PI.readProjectInfo(W()));
  const pinfo = PI.readProjectInfo(W());
  pinfo.groups.push({ id: 'responsibilities', name: 'Responsibilities', fields: [{ key: 'responsibilities.lead', name: 'Lead', kind: 'text', value: 'Ana' }] });
  ed.modelChange(PI.saveInfoOp(pinfo), { label: 'Project information', verb: 'Saved' });
  ok(R.readResponsibilities(W()).groups.length === 2, 'a project information group named Responsibilities leaves the table alone');
  ok(PI.infoValue(PI.readProjectInfo(W()), 'responsibilities.lead') === 'Ana', 'and the information group keeps its value');
  save(R.readResponsibilities(W()));
  ok(PI.infoValue(PI.readProjectInfo(W()), 'responsibilities.lead') === 'Ana' && !PI.readProjectInfo(W()).groups.some((g) => g.foreign && /Responsib/.test(g.name) && g.name === 'CadCraft_Responsibilities'), 'saving the table leaves the information alone and the table is not shown there as a group');
  ok(pi0.length > 0, 'project information read before');

  console.log('== A table of 1,000 tasks');
  const big = { parties: tb.parties, groups: [{ id: 'g1', name: 'Big', tasks: Array.from({ length: 1000 }, (_, i) => ({ id: 't' + (i + 1), name: 'Task ' + i + " it's αβ", note: '', cells: { p1: 'A', p2: i % 7 ? 'R' : 'C', p3: 'I' } })) }] };
  save(big);
  const bb = R.readResponsibilities(W());
  ok(bb.groups[0].tasks.length === 1000 && bb.groups[0].tasks[999].name === "Task 999 it's αβ" && bb.groups[0].tasks[999].cells.p2 === 'R', '1,000 tasks write and read back');
  const re2 = await open(ed.save());
  ok(R.readResponsibilities(W(re2.ed)).groups[0].tasks.length === 1000, '... and after save and reopen');
  ed.undo();

  console.log('== CSV');
  save(tb);
  const csv = R.tableCsv(tb);
  const lines = csv.split('\r\n');
  ok(lines[0] === "Heading,Task,Note,Architect,Structural engineer,Εργολάβος" && lines.length === 7, 'CSV out: one row a task, one column a party');
  ok(lines[1].endsWith(',A,R,I') && lines[1].includes("Fire engineer's"), 'letters are the stored R, A, C, I');
  const cleared = R.tableCsv({ ...tb, groups: tb.groups.map((g) => ({ ...g, tasks: g.tasks.map((k) => ({ ...k, cells: {} })) })) });
  const r1 = R.readTableCsv(csv, R.cleanTable({ ...tb, groups: tb.groups.map((g) => ({ ...g, tasks: g.tasks.map((k) => ({ ...k, cells: { ...k.cells, p1: undefined, p2: undefined } })) })) }).table);
  ok(r1.changed > 0 && canon(r1.table) === canon(R.cleanTable(tb).table) && r1.errors.length === 0, 'CSV in: cleared cells come back');
  ok(R.readTableCsv(cleared, R.cleanTable(tb).table).changed === 9 && Object.keys(R.readTableCsv(cleared, R.cleanTable(tb).table).table.groups[0].tasks[0].cells).length === 0, 'an empty CSV cell clears it');
  const withUnknown = csv.replace('Εργολάβος', 'Εργολάβος,Surveyor').replace(/\r\n/g, ',X\r\n').replace(',X\r\n', ',Surveyor\r\n') + 'Nowhere,No such task,,R,R,R,R\r\n';
  const r2 = R.readTableCsv(withUnknown, R.cleanTable(tb).table);
  ok(r2.notRead.some((x) => x.why === 'party' && x.name === 'Surveyor') && r2.notRead.some((x) => x.why === 'task' && x.name.includes('No such task')), 'a party and a task that are not there are named as not read');
  ok(R.readTableCsv(csv.replace('Fire strategy', 'Fire strategy').replace(',A,R,I', ',Q,R,I'), R.cleanTable(tb).table).notRead.some((x) => x.why === 'letter'), 'a letter that is not R, A, C or I is named');
  ok(R.readTableCsv('', tb).errors[0].key === 'resp.err.csvhead', 'empty CSV said');
  ok(R.tableCsv({ parties: [], groups: [{ name: '=1+1', tasks: [{ name: 'x', cells: {} }] }] }).includes("\"'=1+1\""), 'a formula-like text is quoted with a leading \'');
  const fm = R.readTableCsv(R.tableCsv({ parties: [{ id: 'p1', name: 'A' }], groups: [{ name: '=H', tasks: [{ name: '+t', note: '@n', cells: {} }] }] }), { parties: [{ id: 'p1', name: 'A', role: '' }], groups: [{ id: 'g1', name: '=H', tasks: [{ id: 't1', name: '+t', note: '', cells: {} }] }] });
  ok(fm.notRead.length === 0 && fm.table.groups[0].tasks[0].note === '@n', 'the leading \' is taken off on the way in');

  console.log('== Not sent to an assistant');
  const agentFiles = fs.readdirSync(APP).filter((n) => /(^|-)agents?(-[a-z0-9]+)?\.js$|^ask-tools\.js$|^assistants-wire\.js$|^bim-agent\.js$/.test(n));
  ok(agentFiles.length > 5 && !agentFiles.some((n) => /responsibilities|CadCraft_Responsibilities/i.test(fs.readFileSync(path.join(APP, n), 'utf8'))), 'no assistant file reads the table');
  console.log(bad ? `FAIL: ${bad}` : 'responsibilities: all ok');
  return bad ? 1 : 0;
}

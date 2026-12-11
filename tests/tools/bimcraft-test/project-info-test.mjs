/* SPDX-License-Identifier: Apache-2.0 */
/** `node bin/test-bimcraft.mjs --project-info` (0.13 MW.83 lane 1): the project information store (project-info.js), no DOM. */
import path from 'node:path';

export async function projectInfoMode({ APP, ROOT, WebIFC, IfcModel, quiet, args = [] }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const PI = await import(path.join(APP, 'project-info.js'));
  const PT = await import(path.join(APP, 'project-template.js'));
  let bad = 0;
  const ok = (c, label) => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + label); };
  const throwsKey = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };
  const text = N.newBuilding({ name: 'Sample house', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 't.ifc', now: new Date('2026-12-01T12:00:00Z') });
  const open = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return { eng, ed: new IfcEditor(WebIFC, eng) }; };
  const { eng, ed } = await open(new TextEncoder().encode(text));
  const W = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const save = (info) => ed.modelChange(PI.saveInfoOp(info), { label: 'Project information', verb: 'Saved' });

  console.log('== Ready groups');
  let info = PI.readProjectInfo(W());
  ok(info.groups.map((g) => g.name).join() === 'Project,Site,Client,Design team,Approvals', 'five ready groups');
  ok(PI.infoValue(info, 'project.name') === 'Sample house', 'Project shows the name the project already has');
  ok(info.groups[0].fields.slice(0, 3).map((f) => f.key).join() === 'project.name,project.longname,project.phase', 'name, long name, phase are the first fields');

  console.log('== Save: fill, add a group, move a field');
  const f = (g, k) => g.fields.find((x) => x.key === k);
  f(info.groups[2], 'client.name').value = 'Ana Ruiz';
  info.groups.push({ id: PI.newGroupId(info, 'Permit'), name: 'Permit', fields: [] });
  const pg = info.groups[5];
  pg.fields.push({ key: PI.newKey(info, 'permit', 'Number'), name: 'Number', kind: 'text', value: 'BP-2026-114' });
  pg.fields.push({ key: PI.newKey(info, 'permit', 'Granted'), name: 'Granted', kind: 'date', value: '2026-12-02' });
  save(info);
  info = PI.readProjectInfo(W());
  ok(PI.infoValue(info, 'client.name') === 'Ana Ruiz' && PI.infoValue(info, 'permit.number') === 'BP-2026-114' && PI.infoValue(info, 'permit.granted') === '2026-12-02', 'values read back');
  // move Number to Approvals; the key stays
  const num = info.groups[5].fields.shift();
  info.groups[4].fields.push(num);
  save(info);
  info = PI.readProjectInfo(W());
  ok(info.groups[4].fields.some((x) => x.key === 'permit.number' && x.value === 'BP-2026-114') && info.groups[5].fields.length === 1, 'a field moved to another group keeps its key and value');
  // rename keeps the key
  info.groups[2].fields[0].name = 'Full name';
  info.groups[2].name = 'Customer';
  save(info);
  info = PI.readProjectInfo(W());
  ok(info.groups[2].name === 'Customer' && PI.infoValue(info, 'client.name') === 'Ana Ruiz' && info.groups[2].fields[0].name === 'Full name', 'rename of a field and a group keeps key and value');

  console.log('== Project attributes are the IfcProject');
  info.groups[0].fields[0].value = 'Hill house';
  info.groups[0].fields[2].value = 'Design';
  save(info);
  const pid = ed.api.GetLineIDsWithType(ed.mid, WebIFC.IFCPROJECT).get(0), line = ed.api.GetLine(ed.mid, pid, false);
  ok(line.Name.value === 'Hill house' && line.Phase.value === 'Design', 'name and phase written to the IfcProject attributes');
  ok(PI.readProjectInfo(W()).groups[0].fields[0].value === 'Hill house', 'read back');
  const ifcText = Buffer.from(ed.save()).toString('latin1');
  ok(/IFCPROPERTYSET\('[^']*',#\d+,'Customer'/.test(ifcText) || /'Customer'/.test(ifcText), 'plain property set named as the group in the file');
  ok(/'Permit'/.test(ifcText), 'a set for each group (Permit)');
  ok(/IFCPROPERTYSINGLEVALUE\('Full name'/.test(ifcText) && /IFCPROPERTYSINGLEVALUE\('Number'/.test(ifcText), 'plain properties');

  console.log('== Undo and redo');
  const n = ed.changes.length;
  save((() => { const i = PI.readProjectInfo(W()); i.groups[2].fields[0].value = 'Someone else'; return i; })());
  ok(PI.infoValue(PI.readProjectInfo(W()), 'client.name') === 'Someone else', 'edit applied');
  ed.undo();
  ok(PI.infoValue(PI.readProjectInfo(W()), 'client.name') === 'Ana Ruiz', 'undo restores');
  ed.redo();
  ok(PI.infoValue(PI.readProjectInfo(W()), 'client.name') === 'Someone else', 'redo');
  ed.undo();

  console.log('== Reopen the saved file');
  const re = await open(ed.save());
  const info2 = PI.readProjectInfo(new ModelWriter(re.ed.W, re.ed.api, re.ed.mid));
  ok(PI.infoValue(info2, 'client.name') === 'Ana Ruiz' && PI.infoValue(info2, 'permit.number') === 'BP-2026-114' && info2.groups.length === 6, 'all there after save and reopen');

  console.log('== Hostile input and limits');
  const h = PI.cleanInfo({ groups: [
    { name: '  ', fields: [] }, { name: 'A\u0000B', fields: [{ name: 'x', kind: 'date', value: 'not a date' }, { name: 'X', kind: 'text' }, { name: 'l', kind: 'link', value: 'javascript:alert(1)' }, { name: 'n', kind: 'number', value: 'abc' }] },
    { name: 'a b', fields: [] }, 'junk', { name: 'Evil', id: '../..', fields: [{ name: 'k', key: '__proto__.x', kind: 'weird', value: 'v' }] },
  ] });
  ok(h.info.groups.map((g) => g.name).join() === 'Project,A B,Evil', 'blank, duplicate and junk groups dropped, Project added');
  ok(h.info.groups[2].id === 'evil' && h.info.groups[2].fields[0].key === 'evil.k' && h.info.groups[2].fields[0].kind === 'text', 'hostile id and key replaced; unknown kind is text');
  ok(h.errors.length >= 6, 'each said (' + h.errors.length + ')');
  ok(throwsKey(() => PI.saveInfoOp({ groups: [{ name: 'G', fields: [{ name: 'D', kind: 'date', value: '2026-13-45' }] }] })) === 'pi.err.date', 'a bad date refuses the save');
  const many = { groups: Array.from({ length: 50 }, (_, i) => ({ name: 'G' + i, fields: [] })) };
  ok(PI.cleanInfo(many).info.groups.length === PI.LIMITS.groups + 1 && PI.cleanInfo(many).errors.some((e) => e.key === 'pi.err.toomanygroups'), 'at most 40 groups (plus Project)');
  const fl = { groups: [{ name: 'F', fields: Array.from({ length: 600 }, (_, i) => ({ name: 'f' + i })) }] };
  ok(PI.cleanInfo(fl).info.groups.flatMap((g) => g.fields).length <= PI.LIMITS.fields + 3, 'at most 500 fields');
  ok(PI.cleanInfo('{bad').errors[0].key === 'pi.err.json', 'broken JSON said');

  console.log('== A set from another program');
  ed.modelChange((e) => { const w = new ModelWriter(e.W, e.api, e.mid); return w.run(() => { w.upsertPset(pid, 'Pset_Other', [['Owner', 'IFCLABEL', 'Town hall'], ['Floors', 'IFCINTEGER', 3]]); return { id: pid, ids: [pid] }; }); });
  info = PI.readProjectInfo(W());
  const fg = info.groups.find((g) => g.foreign);
  ok(fg && fg.name === 'Pset_Other' && fg.fields.map((x) => x.name + '=' + x.value).join() === 'Owner=Town hall,Floors=3', 'shows as a group of text');
  fg.fields[0].value = 'City hall';
  save(info);
  info = PI.readProjectInfo(W());
  ok(info.groups.find((g) => g.foreign).fields[0].value === 'City hall' && PI.infoValue(info, 'client.name') === 'Ana Ruiz', 'edited as text; the rest unharmed');

  console.log('== CSV');
  const csv = PI.infoCsv(info);
  ok(csv.split('\r\n')[0] === 'Group,Field,Key,Kind,Value' && csv.includes('permit.number') && csv.includes('BP-2026-114'), 'CSV out: one row a field (stable key)');
  const edited = csv.replace('Ana Ruiz', '"Bo ""B"" Li, Jr."');
  const back = PI.readInfoCsv(edited, info);
  ok(back.changed === 1 && PI.infoValue(back.info, 'client.name') === 'Bo "B" Li, Jr.', 'CSV in: the changed value taken (quotes, comma)');
  const badCsv = PI.readInfoCsv(csv.replace('2026-12-02', 'someday') + 'X,Y,z.q,text,1\r\n', info);
  ok(badCsv.errors.length === 2 && badCsv.changed === 0, 'bad date and unknown row said');
  ok(PI.readInfoCsv('', info).errors[0].key === 'pi.err.csvhead', 'empty CSV said');
  ok(PI.infoCsv({ groups: [{ name: 'G', fields: [{ key: 'g.a', name: 'a', kind: 'text', value: '=1+1' }] }] }).includes('"\'=1+1"'), 'a formula-like value quoted, with a leading \'');

  console.log('== Template');
  save(info);
  const tpl = await PT.templateBytes(ed.save(), { WebIFC, IfcModel, name: 'Standard', now: new Date('2026-12-03T12:00:00Z') });
  const made = await PT.newFromTemplate(tpl, { WebIFC, IfcModel, name: 'New job', now: new Date('2026-12-03T12:00:00Z') });
  const t2 = await open(made.bytes);
  const ti = PI.readProjectInfo(new ModelWriter(t2.ed.W, t2.ed.api, t2.ed.mid));
  ok(ti.groups.some((g) => g.name === 'Permit') && ti.groups.some((g) => g.name === 'Customer'), 'groups kept');
  ok(ti.groups.flatMap((g) => g.fields).some((x) => x.key === 'permit.granted') && PI.infoValue(ti, 'client.name') === null && PI.infoValue(ti, 'permit.number') === null, 'fields kept, values empty');
  ok(PI.infoValue(ti, 'project.name') === 'New job', 'the new project has the new name');

  console.log('== Lane 2: title blocks, documents, headings, assistant');
  const TB = await import(path.join(APP, 'title-block.js'));
  const TS = await import(path.join(APP, 'title-svg.js'));
  const TT = await import(path.join(APP, 'tables/table.js'));
  const words = { yes: 'Yes', no: 'No' };
  const imap = PI.infoMap(PI.readProjectInfo(W()), words);
  ok(imap['client.name'] === 'Ana Ruiz' && imap['permit.number'] === 'BP-2026-114', 'infoMap: the printed values by key');
  const design = TS.designSvg([{ k: 'rect', x0: 10, y0: 10, x1: 200, y1: 140, w: 0.5 }, { k: 'text', x0: 20, y0: 30, s: '{{@client.name}} / {{@permit.number}}', size: 4 }, { k: 'area', x0: 12, y0: 12, x1: 198, y1: 100 }], { w: 210, h: 150 });
  const parsed = TS.parseTitleSvg(design);
  ok(parsed.ok && TS.fieldKey('@Client.Name') === '@client.name' && parsed.fields.some((x) => x.key === '@client.name'), 'a {{@group.field}} word is a field of the block under its key');
  const tbText = (o) => TB.titleBlockItems({ place: 'svg', svg: design }, { PW: 420, PH: 297, ...o }).items.filter((i) => i.t === 'text').map((i) => i.s).join('|');
  ok(tbText({ info: imap }).includes('Ana Ruiz / BP-2026-114'), 'a title block takes the project values when the sheet typed none');
  ok(tbText({ info: imap, fields: { '@client.name': 'Typed here' } }).includes('Typed here / BP-2026-114'), 'a value typed on the sheet wins');
  ok(tbText({ info: imap, fields: { '@client.name': '' } }).includes('Ana Ruiz'), 'an empty typed value falls back to the project');
  ok(!tbText({}).includes('Ana'), 'no info, no change for an existing sheet');
  const strip = TB.titleBlockItems({ place: 'bottom', fields: [{ key: 'client' }] }, { PW: 420, PH: 297, project: 'P', fields: { client: '' }, info: imap }).items.filter((i) => i.t === 'text').map((i) => i.s).join('|');
  ok(!strip.includes('Ana'), 'a built-in block is as before (the words are for designs)');
  ok(TT.fillTitle('{schedule} - {@client.name} / {@permit.number}', { schedule: 'Doors', '@client.name': 'Ana Ruiz', '@permit.number': 'BP-1' }) === 'Doors - Ana Ruiz / BP-1', 'a schedule heading takes {@group.field}');
  ok(TT.fillTitle('{@nope.x}', {}) === '{@nope.x}', 'an unknown heading word is left as written');
  const fs = await import('node:fs');
  const agentFiles = fs.readdirSync(APP).filter((n) => /(^|-)agents?(-[a-z0-9]+)?\.js$|^ask-tools\.js$|^assistants-wire\.js$|^bim-agent\.js$/.test(n));
  ok(agentFiles.includes('agents.js') && agentFiles.length > 5, 'found the files that build the assistant context (' + agentFiles.length + ')');
  ok(!agentFiles.some((n) => /project-info|CadCraft_ProjectInfo|projectinfo/i.test(fs.readFileSync(path.join(APP, n), 'utf8'))), 'no assistant file reads the project information');
  const PR = await import(path.join(APP, 'ifc-props.js'));
  const eng3 = await quiet(IfcModel.create)(WebIFC, null);
  const model3 = await quiet((b) => eng3.load(b))(ed.save());
  const ed3 = new IfcEditor(WebIFC, eng3);
  const idx = PR.propertyIndex(WebIFC, ed3.api, ed3.mid, model3);
  ok(idx && !/Ana Ruiz|BP-2026-114|City hall/.test(JSON.stringify(idx, (k, v) => (v instanceof Map ? [...v] : v instanceof Set ? [...v] : v))) && PI.infoValue(PI.readProjectInfo(new ModelWriter(ed3.W, ed3.api, ed3.mid)), 'client.name') === 'Ana Ruiz', 'the property index an assistant reads holds none of the project information (and the file does hold it)');
  console.log(bad ? `FAIL: ${bad}` : 'project-info: all ok');
  return bad ? 1 : 0;
}

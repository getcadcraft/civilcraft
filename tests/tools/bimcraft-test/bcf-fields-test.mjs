#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * bcf-fields-test.mjs: MW.235, issue fields, several views and made issues, DOM-free:  timeout 120 node tools/bimcraft-test/bcf-fields-test.mjs
 * Every new field in BCF 2.1 and 3.0, three views, a comment's view link, what is not edited kept, the source key that stops twins.
 * 2.1 output is validated against the buildingSMART XSDs when tools/markupcraft-test/venv exists; the buildingSMART 3.0 sample
 * files in ../testfiles/bcf3 (outside the repository) are read, written and read again when they are there.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const B = await import(path.join(APP, 'bcf.js'));
const F = await import(path.join(APP, 'issue-fields.js'));
let bad = 0, good = 0;
const ok = (c, label, detail = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== '' ? ' (' + JSON.stringify(detail).slice(0, 400) + ')' : '')); };
const g = () => B.newGuid();
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const el = (n) => ('0Mw235Element000000' + String(n).padStart(3, '0')).slice(-22);
const view = (x, sel = []) => ({ guid: g(), camera: { kind: 'perspective', viewPoint: [x, -5, 3], direction: [0, 1, 0], up: [0, 0, 1], fov: 50, aspect: 1.5 }, selection: sel, visibility: { defaultVisible: true, exceptions: [] }, coloring: sel.length ? [{ color: 'FF0000', components: sel }] : [], clipping: [{ location: [0, 0, x], direction: [0, 0, 1] }], snapshot: png });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bcf-fields-'));
const validate = (bytes, label) => {
  const py = path.join(ROOT, 'tools/markupcraft-test/venv/bin/python');
  if (!fs.existsSync(py)) return console.log('  (skipped: schema check needs tools/markupcraft-test/venv)');
  const f = path.join(tmp, 'x.bcf'); fs.writeFileSync(f, bytes);
  let r; try { r = JSON.parse(execFileSync(py, [path.join(ROOT, 'tools/markupcraft-test/bcf_check.py'), f], { encoding: 'utf8' })); } catch (e) { r = JSON.parse(e.stdout || '{}'); }
  ok(r.ok, label, (r.errors || []).slice(0, 4));
};

console.log('== every field, three views, in 2.1 and 3.0');
const base = { guid: g(), title: 'Door clash', status: 'In progress', type: 'Issue', author: 'ann', created: '2026-12-01T09:00:00Z', modified: '2026-12-02T10:00:00Z', modifiedAuthor: 'bob', description: 'Fix it', priority: 'High', labels: ['Fire', 'Level 1 & 2'], assignedTo: 'Carl <c@example.com>', dueDate: B.dueStamp('2026-03-01'), comments: [], viewpoints: [view(1, [el(1)]), view(2), view(3)] };
base.comments.push({ guid: g(), date: base.created, author: 'ann', text: 'see view 2', viewpoint: base.viewpoints[1].guid });
for (const version of ['2.1', '3.0']) {
  const bytes = await B.writeBcf({ topics: [base], file: { name: 'a.ifc' }, version });
  const r = await B.readBcf(bytes), t = r.topics[0];
  ok(r.version === version && r.notes.length === 0, version + ': version and no notes', r.notes);
  const fields = ['title', 'status', 'type', 'author', 'created', 'modified', 'modifiedAuthor', 'description', 'priority', 'assignedTo', 'dueDate'];
  ok(fields.every((k) => t[k] === base[k]) && JSON.stringify(t.labels) === JSON.stringify(base.labels), version + ': every field comes back', fields.filter((k) => t[k] !== base[k]));
  ok(t.viewpoints.length === 3 && t.viewpoints.every((v, i) => v.guid === base.viewpoints[i].guid && v.camera.viewPoint[0] === i + 1 && v.snapshot && v.clipping[0].location[2] === i + 1), version + ': three views in order, with cameras, pictures and section planes');
  ok(t.viewpoints[0].selection[0] === el(1) && t.viewpoints[0].coloring[0].color === 'FF0000' && t.viewpoints[0].coloring[0].components[0] === el(1), version + ': picked and colored elements');
  ok(t.comments[0].viewpoint === base.viewpoints[1].guid, version + ': the comment still points at its view');
  ok(B.dueDay(t.dueDate) === '2026-03-01', version + ': the due day is the day picked');
  if (version === '2.1') validate(bytes, '2.1: valid against the buildingSMART 2.1 schemas');
  else {
    const files = await B.unzip(bytes), m = new TextDecoder().decode(files.get(base.guid + '/markup.bcf'));
    ok(/<Labels><Label>Fire<\/Label>/.test(m) && /<Comments><Comment /.test(m) && /<Viewpoints><ViewPoint /.test(m) && m.indexOf('<Viewpoints>') < m.indexOf('</Topic>') && files.has('extensions.xml') && /<Header><Files><File /.test(m), '3.0: labels, comments, views inside Topic, Header/Files, extensions.xml');
    ok(/<AspectRatio>1.5<\/AspectRatio>/.test(new TextDecoder().decode(files.get(base.guid + '/viewpoint.bcfv'))), '3.0: the camera has its aspect ratio');
  }
}
ok(B.dueDay('2026-03-01T00:00:00+02:00') === '2026-03-01' && B.dueDay('') === '' && B.dueStamp('') === '', 'a due date from another zone shows the day written');

console.log('== what is not edited here survives a save');
const enc = new TextEncoder();
const guid = g(), vg = g();
const foreign = B.zip([
  { name: 'bcf.version', data: enc.encode('<Version VersionId="2.1"/>') },
  { name: 'project.bcfp', data: enc.encode('<ProjectExtension><Project ProjectId="' + g() + '"><Name>P</Name></Project><ExtensionSchema>extensions.xsd</ExtensionSchema></ProjectExtension>') },
  { name: guid + '/markup.bcf', data: enc.encode('<Markup><Header><File IfcProject="' + el(9) + '" isExternal="false"><Filename>arch.ifc</Filename></File></Header><Topic Guid="' + guid + '" TopicStatus="Open" ServerAssignedId="7" FromElsewhere="yes"><ReferenceLink>https://example.com/1</ReferenceLink><Title>t</Title><Index>4</Index><CreationDate>2026-01-01T00:00:00Z</CreationDate><CreationAuthor>a</CreationAuthor><Stage>Design</Stage><RelatedTopic Guid="' + vg + '"/><OtherTool><Thing n="1">x &amp; y</Thing></OtherTool></Topic><Viewpoints Guid="' + vg + '"><Viewpoint>v.bcfv</Viewpoint></Viewpoints></Markup>') },
  { name: guid + '/v.bcfv', data: enc.encode('<VisualizationInfo Guid="' + vg + '"><Components><Selection><Component IfcGuid="' + el(1) + '"><OriginatingSystem>Tool</OriginatingSystem><AuthoringToolId>42</AuthoringToolId></Component></Selection><Visibility DefaultVisibility="true"/></Components></VisualizationInfo>') },
  { name: guid + '/note.txt', data: enc.encode('kept') },
]);
const read = (await B.readBcf(foreign)).topics[0];
const edited = F.editTopic(read, { title: 'new title', assignedTo: 'z' }, { author: 'me', now: '2026-12-08T00:00:00Z' });
const out = await B.unzip(await B.writeBcf({ topics: [edited], file: { name: 'mine.ifc' } }));
const mk = new TextDecoder().decode(out.get(guid + '/markup.bcf'));
ok(['ServerAssignedId="7"', 'FromElsewhere="yes"', '<ReferenceLink>https://example.com/1</ReferenceLink>', '<Index>4</Index>', '<Stage>Design</Stage>', '<RelatedTopic Guid="' + vg + '"/>', '<OtherTool><Thing n="1">x &amp; y</Thing></OtherTool>', 'arch.ifc', 'isExternal="false"'].every((x) => mk.includes(x)), 'attributes, links, index, stage, related topics, unknown elements and the header are kept', mk);
ok(!mk.includes('mine.ifc') && mk.includes('<ModifiedDate>2026-12-08T00:00:00Z</ModifiedDate><ModifiedAuthor>me</ModifiedAuthor>'), 'an edit sets ModifiedDate and ModifiedAuthor');
ok(new TextDecoder().decode(out.get(guid + '/viewpoint.bcfv')).includes('<AuthoringToolId>42</AuthoringToolId>') && out.has(guid + '/note.txt') && out.has('project.bcfp'), 'the view as written by the other program, its other files and the project file are kept');
ok(F.editTopic(read, { title: read.title, labels: [] }, { author: 'me', now: 'x' }) === read, 'nothing changed: not stamped');

console.log('== views, filters, late');
const who = { author: 'me', now: '2026-12-08T00:00:00Z' };
const moved = F.moveView(base, 2, -1, who), removed = F.removeView(base, 1, who);
ok(moved.viewpoints[1] === base.viewpoints[2] && removed.viewpoints.length === 2 && removed.comments[0].viewpoint === null && base.viewpoints.length === 3, 'move and delete a view (the comment link to a deleted view goes)');
const list = [base, { ...base, guid: g(), title: 'B', assignedTo: '', labels: [], dueDate: '', status: 'Open' }, { ...base, guid: g(), title: 'A', dueDate: B.dueStamp('2027-01-01'), status: 'Closed' }];
ok(F.isLate(base, '2026-12-08') && !F.isLate(list[2], '2028-01-01') && !F.isLate(base, '2026-03-01'), 'late: past its day and not closed');
ok(F.filterSort(list, { label: 'Fire' }).length === 2 && F.filterSort(list, { due: 'late' }, '2026-12-08').length === 1 && F.filterSort(list, { due: 'undated' }).length === 1 && F.filterSort(list, { person: base.assignedTo, status: 'Closed' }).length === 1, 'filters by label, due, person and status');
ok(F.filterSort(list, { sort: 'due' }).map((t) => t.title).join() === 'Door clash,A,B' && F.filterSort(list, { sort: 'title' }).map((t) => t.title).join() === 'A,B,Door clash', 'sorting; no value goes last');

console.log('== made issues: one per failing rule, no twins');
const result = { specs: [
  { index: 0, name: 'Walls have a fire rating', identifier: '', status: 'fail', failed: 2, applicable: 3, failures: [{ guid: el(2), facets: [{ text: 'FireRating' }] }, { guid: el(3), facets: [{ text: 'FireRating' }] }] },
  { index: 1, name: 'Passing', status: 'pass', failures: [] },
  { index: 2, name: 'Doors', status: 'fail', failed: 1, applicable: 1, failures: [{ guid: el(4), facets: [{ text: 'Mark' }] }] },
] };
const items = () => F.idsItems(result, { ids: 'Client', describe: (s, req) => s.failed + ' of ' + s.applicable + ': ' + req.join() });
const opts = { ...who, guid: g, view: (c) => view(0, c) };
const first = F.mergeMade([], items(), opts);
ok(first.added === 2 && first.topics.length === 2 && first.topics[0].viewpoints[0].selection.join() === [el(2), el(3)].join(), 'two failing rules, two issues with their elements');
const again = F.mergeMade(first.topics, items(), opts);
ok(again.added === 0 && again.updated === 0 && again.same === 2 && again.topics.length === 2 && again.topics[0] === first.topics[0], 'run again: nothing new, nothing touched');
let kept = F.editTopic(first.topics[0], { title: 'My own title', assignedTo: 'dee', labels: ['x'] }, who);
kept = F.addView(kept, view(5), who);
const via = (await B.readBcf(await B.writeBcf({ topics: [kept, first.topics[1]], version: '3.0' }))).topics;
result.specs[0].failures.pop(); result.specs[0].failed = 1;
const third = F.mergeMade(via, items(), opts);
const a = third.topics.find((t) => t.title === 'My own title');
ok(third.added === 0 && third.updated === 1 && third.same === 1 && a && a.assignedTo === 'dee' && a.description === '1 of 3: FireRating' && a.viewpoints.length === 2 && a.viewpoints[0].selection.join() === el(2) && a.viewpoints[0].guid === kept.viewpoints[0].guid, 'after a trip through BCF 3.0: the same issue is updated, own title, person and views stay', third);
const topic = (title, pairs) => ({ title, description: pairs.length + ' hits', type: 'Clash', status: 'Open', pairs, viewpoints: [{ selection: pairs.flatMap((p) => p.split('|')) }] });
const P = [el(1) + '|' + el(2), el(1) + '|' + el(3), el(4) + '|' + el(5)];
const c1 = F.mergeMade([], F.clashItems([topic('Group', P.slice(0, 2)), topic('Lone', [P[2]])]), opts);
const c2 = F.mergeMade(c1.topics, F.clashItems([topic('Group', P.slice(0, 2)), topic('Lone', [P[2]])]), opts);
ok(c1.added === 2 && c2.added === 0 && c2.same === 2, 'clash: one per group and lone pair, no twins');
const c3 = F.mergeMade(c1.topics, F.clashItems([topic('Group', [P[0], P[2]]), topic('Rest', [P[1]])]), opts);
ok(c3.added === 0 && c3.updated === 2 && c3.topics.length === 2, 'regrouped: the same two issues follow their pairs');

const samples = path.join(ROOT, '../testfiles/bcf3');
if (fs.existsSync(samples)) {
  console.log('== buildingSMART BCF 3.0 sample files: read, write, read');
  const pick = (t) => JSON.stringify([t.title, t.status, t.type, t.priority, t.labels, t.assignedTo, t.dueDate, t.description, t.refs, t.kept.related, t.kept.stage, t.kept.index, t.kept.documents.map((d) => [d.documentGuid, d.url]), t.comments.map((c) => [c.text, c.viewpoint]), t.viewpoints.map((v) => [v.guid, v.selection, v.visibility, v.camera?.fov, v.camera?.aspect])]);
  const names = fs.readdirSync(samples).filter((n) => /\.bcf(zip)?$/.test(n));
  const wrong = [];
  for (const n of names) {
    try {
      const x = await B.readBcf(new Uint8Array(fs.readFileSync(path.join(samples, n))));
      const y = await B.readBcf(await B.writeBcf({ topics: x.topics, version: '3.0' }));
      if (x.topics.map(pick).join() !== y.topics.map(pick).join()) wrong.push(n);
      validate(await B.writeBcf({ topics: x.topics.map((t) => ({ ...t, viewpoints: t.viewpoints.map((v) => ({ ...v, raw: null, camera: v.camera && { ...v.camera, fov: v.camera.fov && Math.max(45, Math.min(60, v.camera.fov)) } })) })), version: '2.1' }), n + ' written as 2.1 is valid 2.1');
    } catch (e) { wrong.push(n + ': ' + e.message); }
  }
  ok(!wrong.length, names.length + ' files keep their fields, links, documents, comments and views', wrong);
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? '\n' + bad + ' FAILED, ' + good + ' passed' : '\nall ' + good + ' checks passed');
process.exit(bad ? 1 : 0);

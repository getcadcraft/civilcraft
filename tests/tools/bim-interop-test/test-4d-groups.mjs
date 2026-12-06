#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// 0.6 WL.6 (session bim-interop): stages and work packages in BimCraft's 4D schedule (ifc-4d.js), on the public fixture.
//   node tools/bim-interop-test/test-4d-groups.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  if (spec === 'manifold-3d') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)}, shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
(await import(pathToFileURL(path.join(APP, 'i18n.js')).href)).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const D = await import(pathToFileURL(path.join(APP, 'ifc-4d.js')).href);
const P = await import(pathToFileURL(path.join(APP, 'ifc-props.js')).href);
const WebIFC = await import(pathToFileURL(path.join(APP, 'ifc/api.js')).href);
const { IfcModel } = await import(pathToFileURL(path.join(APP, 'ifc-model.js')).href);
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);

let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) pass++; else { fail++; console.log('  FAIL', what, extra ?? ''); } };
const quiet = async (fn) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(); } finally { console.log = l; console.warn = w; console.error = e; } };

console.log('== parsing Stage and Package');
const csv = '﻿Task,Start,Finish,Field,Value,Stage,Work package\r\n'
  + 'L1 slab,2026-11-02,2026-11-04,Class,IfcSlab,Structure,Frame\r\n'
  + 'L1 walls,2026-11-05,2026-11-13,Storey,Level 1,Structure,Frame\r\n'
  + 'L2 walls,2026-11-16,2026-11-27,Storey,Level 2,Structure,Upper\r\n'
  + 'Doors,2026-11-30,2026-12-04,Class,IfcDoor,Fit-out,Joinery\r\n'
  + 'Windows,2026-11-30,2026-12-02,Class,IfcWindow,,Glazing\r\n'
  + 'L1 walls,2026-11-05,2026-11-13,Class,IfcColumn,,\r\n'
  + 'L1 walls,2026-11-05,2026-11-13,Class,IfcBeam,Fit-out,Frame\r\n';
const p = D.parseTasks(csv);
ok(p.tasks.length === 5, '5 tasks', p.tasks.map((t) => t.name));
ok(p.errors.length === 1 && p.errors[0].message === 'group-differs' && p.errors[0].line === 8, 'a task moved to another stage on a later line is refused with its line', p.errors);
const l1 = p.tasks.find((t) => t.name === 'L1 walls');
ok(l1.stage === 'Structure' && l1.package === 'Frame' && l1.rows.length === 2, 'a blank stage/package on a later row keeps the task\'s own', l1);
ok(D.parseTasks('Task;Start;Finish;Field;Value;Phase;WBS\r\nA;2026-01-01;2026-01-02;Class;IfcWall;P1;1.1\r\n').tasks[0].stage === 'P1', 'aliases Phase and WBS');
const plain = D.parseTasks('Task,Start,Finish,Field,Value\nA,2026-01-01,2026-01-02,Class,IfcWall\n');
ok(plain.errors.length === 0 && plain.tasks[0].stage === '' && D.groupsOf(plain.tasks).length === 0, 'a list without the columns has no groups (0.4 lists unchanged)');
const late = D.parseTasks('Task,Start,Finish,Field,Value,Stage\nA,2026-01-01,2026-01-02,Class,IfcWall,\nA,2026-01-01,2026-01-02,Class,IfcSlab,S2\n');
ok(late.errors.length === 0 && late.tasks[0].stage === 'S2', 'a stage given only on a later row fills the task in');

console.log('== groups');
const g = D.groupsOf(p.tasks);
ok(g.map((x) => x.kind[0] + ':' + x.name + '/' + x.tasks).join(' ') === 's:Structure/3 p:Frame/2 p:Upper/1 s:Fit-out/1 p:Joinery/1 p:Glazing/1', 'stages by first start, each followed by its packages; packages with no stage last', g.map((x) => x.kind[0] + ':' + x.name + '/' + x.tasks).join(' '));
const st = g.find((x) => x.name === 'Structure');
ok(D.dayText(st.start) === '2026-11-02' && D.dayText(st.finish) === '2026-11-27', 'a group spans its tasks');
ok(D.inGroup(p.tasks, st.key).length === 3 && D.inGroup(p.tasks, g.find((x) => x.name === 'Frame').key).map((t) => t.name).join() === 'L1 slab,L1 walls', 'inGroup: a stage and a package');
ok(D.inGroup(p.tasks, g.find((x) => x.name === 'Glazing').key).map((t) => t.name).join() === 'Windows', 'a package with no stage');
ok(D.inGroup(p.tasks, '').length === 5 && D.inGroup(p.tasks, 'x:nope').length === 0, "'' = every task; an unknown key = none");
const same = D.parseTasks('Task,Start,Finish,Field,Value,Stage,Package\nA,2026-01-01,2026-01-02,Class,IfcWall,S1,Shared\nB,2026-01-03,2026-01-04,Class,IfcSlab,S2,Shared\n');
ok(D.groupsOf(same.tasks).filter((x) => x.kind === 'package').length === 2, 'a package name in two stages is two packages');
ok(JSON.stringify(D.groupState(D.inGroup(p.tasks, st.key), D.parseDay('2026-11-10'))) === '{"done":1,"now":1,"todo":1}', 'groupState: done, under way, to come');

console.log('== played as one, on the fixture');
const ifc = await quiet(() => IfcModel.create(WebIFC, null));
const m = await quiet(() => ifc.load(new TextEncoder().encode(fixtureIfc())));
const ix = P.propertyIndex(WebIFC, ifc.api, ifc.modelID, m);
const matched = D.matchTasks(ix, p.tasks);
const frame = D.inGroup(matched, g.find((x) => x.name === 'Frame').key);
const keys = D.groupKeys(frame);
const union = new Set(frame.flatMap((t) => t.keys));
ok(keys.length === union.size && keys.length > 0, 'groupKeys = every element of its tasks, once (' + keys.length + ')');
const day = D.parseDay('2026-11-06');
const all = D.statusAt(matched, day), only = D.statusAt(frame, day);
ok([...only.keys()].every((k) => union.has(k)) && only.size === union.size, 'statusAt over a group paints only that group');
ok([...only.values()].includes('progress') && [...only.values()].includes('built'), 'on 2026-11-06 Frame has built (slab) and in-progress (walls) elements');
ok(D.span(frame).first === D.parseDay('2026-11-02') && D.span(frame).last === D.parseDay('2026-11-13'), 'Play runs over the group\'s own span');
ok(all.size >= only.size, 'every task paints at least as much as one group');
ifc.close();

console.log('== the page side');
const js = fs.readFileSync(path.join(APP, 'bimcraft.js'), 'utf8');
ok(/data-4d-group/.test(js) && /fdSetGroup/.test(js) && /data-4d-group-pick/.test(js), 'bimcraft.js: group picker, set, pick');
const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')), es = JSON.parse(fs.readFileSync(path.join(APP, 'lang/es-MX.json'), 'utf8'));
for (const k of ['fd.group', 'fd.group.all', 'fd.group.stage', 'fd.group.package', 'fd.group.package.in', 'fd.group.state', 'fd.group.pick', 'fd.status.group', 'fd.err.group-differs'])
  ok(k in en && k in es, 'en + es-MX: ' + k);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

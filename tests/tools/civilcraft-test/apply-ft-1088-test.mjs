#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply-ft-1088-test.mjs — FX.1088: feature templates wait for Apply (draft + pending copy), and are saved/reopened that way. DOM-free.
 *   node tools/civilcraft-test/apply-ft-1088-test.mjs
 * A new feature template is a draft with no template chosen: it makes no grading item and no rebuild; Apply (commit) makes it one; a change to an applied one waits as
 * a pending copy that costs no rebuild; discard drops it; a file keeps drafts under their own key and pending copies in the object.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), AD = await mod('apply-draft.js'), TP = await mod('templates.js');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, x !== '' ? JSON.stringify(x).slice(0, 300) : ''); } };
const p = new PJ.Project();
const pts = []; let n = 1; for (let x = -10; x <= 110; x += 5) for (let y = -10; y <= 70; y += 5) pts.push({ n: String(n++), x, y, z: 100 + 0.01 * x });
p.setPoints(pts, 'x');
const ex = TP.exampleTemplates('ft').find((x) => x.kind === 'pavement');
p.change('tpl', (s) => { (s.templates ||= []).push({ ...ex, id: 'tp1' }); });
const tpl = p.state.templates.find((y) => y.kind === 'pavement');
p.change('seed', (s) => { s.features = [{ id: 'f1', name: 'Line', pts: [{ x: 10, y: 10, z: 100 }, { x: 80, y: 10, z: 100 }, { x: 80, y: 50, z: 100 }], closed: false, use: 'off' }]; s.seq = 50; });
const tid = tpl?.id;
ok(!!tid, 'the project has a pavement template');
const deps0 = p.featureTemplateDeps();
p.change('add', (s) => { (s.featureTemplates ||= []).push({ id: 'ft1', name: 'T', line: 'f1', side: 'both', on: true, draft: true }); });
ok(p.ftApplied().length === 0 && p.featureTemplateDeps() === deps0 && p.featureTemplateItems().length === 0, 'a draft is not worked out: no item, same deps');
// pick a template on the draft: still a draft
p.change('pick', (s) => AD.edit(s.featureTemplates[0], (z) => { z.tpl = tid; }, { auto: false }));
ok(p.state.featureTemplates[0].draft && p.featureTemplateItems().length === 0 && p.featureTemplateDeps() === deps0, 'choosing a template changes nothing computed');
// file round trip of a draft
const j = JSON.parse(JSON.stringify(p.toJSON()));
ok(!j.featureTemplates && j.featureTemplateDrafts?.length === 1 && !('draft' in j.featureTemplateDrafts[0]), 'the file holds the draft under its own key', Object.keys(j));
const p2 = PJ.Project.fromJSON(j).project;
ok(p2.state.featureTemplates?.length === 1 && p2.state.featureTemplates[0].draft === true && p2.state.featureTemplates[0].tpl === tid && p2.ftApplied().length === 0, 'reopened: still a draft, not computed');
// apply
p.change('apply', (s) => AD.commit(s.featureTemplates[0]));
ok(!p.state.featureTemplates[0].draft && p.ftApplied().length === 1 && p.featureTemplateItems().length === 1 && p.featureTemplateDeps() !== deps0, 'Apply makes it a grading item');
const deps1 = p.featureTemplateDeps();
// pending change
p.change('side', (s) => AD.edit(s.featureTemplates[0], (z) => { z.side = 'L'; }, { auto: false }));
ok(p.state.featureTemplates[0].pend?.side === 'L' && p.state.featureTemplates[0].side === 'both' && p.featureTemplateDeps() === deps1, 'a change waits on a pending copy: same deps, applied side still both');
ok(AD.changedFields(p.state.featureTemplates[0]).join() === 'side', 'the note names the side', AD.changedFields(p.state.featureTemplates[0]));
p.change('discard', (s) => AD.drop(s.featureTemplates[0]));
ok(!p.state.featureTemplates[0].pend, 'discard drops it');
p.change('side2', (s) => AD.edit(s.featureTemplates[0], (z) => { z.side = 'R'; }, { auto: false }));
p.change('apply2', (s) => AD.commit(s.featureTemplates[0]));
ok(p.state.featureTemplates[0].side === 'R' && !p.state.featureTemplates[0].pend && p.featureTemplateDeps() !== deps1, 'Apply of a pending change takes it and rebuilds');
// a pending copy rides in the file
p.change('side3', (s) => AD.edit(s.featureTemplates[0], (z) => { z.side = 'L'; }, { auto: false }));
const p3 = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
ok(p3.state.featureTemplates[0].pend?.side === 'L' && p3.state.featureTemplates[0].side === 'R', 'reopened: the pending change is kept', p3.state.featureTemplates[0]);
p.change('discard2', (s) => AD.drop(s.featureTemplates[0]));
// auto mode
p.change('auto', (s) => AD.edit(s.featureTemplates[0], (z) => { z.side = 'both'; }, { auto: true }));
ok(p.state.featureTemplates[0].side === 'both' && !p.state.featureTemplates[0].pend, 'apply-at-once keeps the old behavior');
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

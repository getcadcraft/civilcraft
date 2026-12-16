#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-standards.mjs: MW.697 in the lab: save a project's standards as one file and read them into another project.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw697 --lab --timeout 1500 -- tools/bimcraft-test/browser-standards.mjs
 * Real clicks and keys; the models are read back through the app's own modules. Fails on any console error (429 lines are counted apart).
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0, limited = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, JSON.stringify(a) + ' != ' + JSON.stringify(b));
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* private window */ } });
await ctx.addCookies(labCookie());
const heard = (s) => { if (/\b429\b|Too Many Requests/i.test(s)) limited++; else problems.push(s); };
const shot = async (page, name) => { fs.mkdirSync('tmp/mw697-shots', { recursive: true }); await page.screenshot({ path: 'tmp/mw697-shots/' + name + '.png' }); };

async function project(name) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') heard('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
  page.on('pageerror', (e) => heard('pageerror: ' + e.message));
  page.setDefaultTimeout(45000);
  const P = { page, name };
  P.wait = (ms) => page.waitForTimeout(ms);
  P.settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  P.click = (sel) => page.evaluate((s) => { const n = document.querySelector(s); if (!n) throw new Error('no ' + s); n.click(); }, sel);   // groups may be folded
  P.undo = async (key = 'Control+z') => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press(key); await P.wait(1500); await P.settled(); };
  P.standards = () => page.evaluate(async () => {
    const u = (m) => import('/assets/apps/bimcraft/dev/' + m);
    const [MW, H, V] = await Promise.all(['model-write.js', 'hatch-patterns.js', 'views-model.js'].map(u));
    const ed = window.bimcraftRes.api.ed(), w = new MW.ModelWriter(ed.W, ed.api, ed.mid);
    return { patterns: H.readPatterns(w).map((p) => [p.name, p.description]), templates: V.readTemplates(w).map((t) => [t.name, t.cut]) };
  });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
  if (!P.named) console.log('machine (' + name + '): ' + await machine(page));
  await page.click('[data-empty] [data-new]');
  await page.fill('[data-new-name]', name);
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 });
  await P.settled();
  return P;
}
async function save(P) {
  await P.page.bringToFront();
  const [dl] = await Promise.all([P.page.waitForEvent('download'), P.click('[data-std-save]')]);
  const file = 'tmp/mw697-shots/' + dl.suggestedFilename();
  fs.mkdirSync('tmp/mw697-shots', { recursive: true });
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename(), doc: JSON.parse(fs.readFileSync(file, 'utf8')) };
}
async function read(P, file) {
  await P.page.bringToFront();
  const [chooser] = await Promise.all([P.page.waitForEvent('filechooser'), P.click('[data-std-read]')]);
  await chooser.setFiles(file);
  await P.page.waitForSelector('dialog[data-std-dialog][open]');
  await P.wait(200);
}
const rows = (P) => P.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-std-dialog] [data-std-item]')].map((r) => [r.dataset.stdItem + ':' + r.dataset.stdName, r.dataset.stdStatus])));
const row = (section, name) => `[data-std-item="${section}"][data-std-name="${name}"]`;
const bring = async (P) => { await P.page.click('[data-std-ok]'); await P.wait(1500); await P.settled(); };
const closeDlg = async (P) => { await P.page.click('[data-std-dialog] button[value="cancel"]'); await P.wait(200); };

try {
  console.log('== project A: a hatch pattern and a view template');
  const A = await project('Project A');
  ok(await A.page.isVisible('[data-std-save]') && await A.page.isVisible('[data-std-read]'), 'Save standards and Read standards are beside Save');
  await A.click('[data-mtool="dhatch"]');
  await A.wait(400);
  await A.click('[data-dr-patterns]');
  await A.page.waitForSelector('[data-pat-dlg]');
  await A.page.fill('[data-pat-name]', 'FENCE');
  await A.page.fill('[data-pat-desc]', 'posts');
  await A.page.click('[data-pat-save]');
  await A.wait(800); await A.settled();
  await A.page.click('[data-pat-close]');
  await A.click('[data-mtool="select"]');
  await A.click('[data-pb-newtpl]');
  await A.page.waitForSelector('dialog[data-vt-dialog]');
  await A.page.fill('[data-vt-name]', 'Working plan');
  await A.page.click('[data-vt-ok]');
  await A.wait(1200); await A.settled();
  const inA = await A.standards();
  same([inA.patterns.map((p) => p[0]), inA.templates.map((t) => t[0])], [['FENCE'], ['Working plan']], 'A has the pattern and the template');
  const first = await save(A);
  same([first.name, first.doc.format, first.doc.version, first.doc.sections.hatchPatterns?.map((p) => p.name), first.doc.sections.viewTemplates?.map((t) => t.name)],
    [first.name, 'cadcraft-standards', 1, ['FENCE'], ['Working plan']], 'Save standards downloads the file');
  ok(/\.ccstandards\.json$/.test(first.name), 'its name ends in .ccstandards.json', first.name);

  console.log('== project B: read, tick, both appear, one Undo takes both back');
  const B = await project('Project B');
  same(await B.standards(), { patterns: [], templates: [] }, 'B starts with neither');
  await read(B, first.file);
  let r = await rows(B);
  same([r['hatchPatterns:FENCE'], r['viewTemplates:Working plan']], ['new', 'new'], 'both are listed as new');
  ok(await B.page.isDisabled('[data-std-ok]'), 'nothing is ticked: Bring in waits');
  await B.page.check(row('hatchPatterns', 'FENCE') + ' [data-std-tick]');
  await B.page.check(row('viewTemplates', 'Working plan') + ' [data-std-tick]');
  await shot(B.page, '1-new');
  await bring(B);
  const inB = await B.standards();
  same(inB, inA, 'both appear in B');
  ok(await B.page.isVisible('[data-pb-tpl="Working plan"]') || await B.page.evaluate(() => !!document.querySelector('[data-pb-tpl="Working plan"]')), 'the project browser lists the template');
  await B.undo();
  same(await B.standards(), { patterns: [], templates: [] }, 'one Undo takes both back');
  await B.undo('Control+y');
  same(await B.standards(), inA, 'Redo brings both back');

  console.log('== change one in A, read again: differs, Replace');
  await A.page.bringToFront();
  await A.click('[data-pb-tpl="Working plan"]');
  await A.page.waitForSelector('dialog[data-vt-dialog]');
  await A.page.fill('[data-vt-name]', 'Working plan');
  await A.page.fill('dialog[data-vt-dialog] [data-vt-cut]', '1500 mm');
  await A.page.click('[data-vt-ok]');
  await A.wait(1200); await A.settled();
  same((await A.standards()).templates, [['Working plan', 1500]], 'the template is changed in A');
  const second = await save(A);
  await read(B, second.file);
  r = await rows(B);
  same([r['viewTemplates:Working plan'], r['hatchPatterns:FENCE']], ['differs', undefined], 'the changed one differs; the unchanged one needs no choice');
  ok(/FENCE/.test(await B.page.textContent('[data-std-section="hatchPatterns"] [data-std-same]')), 'the unchanged one is named as already the same');
  const choice = row('viewTemplates', 'Working plan') + ' [data-std-action]';
  same([await B.page.inputValue(choice), await B.page.isDisabled('[data-std-ok]')], ['keep', true], 'it is kept unless chosen otherwise');
  await B.page.selectOption(choice, 'rename');
  ok((await B.page.inputValue(row('viewTemplates', 'Working plan') + ' [data-std-newname]')) === 'Working plan (2)', 'a free new name is offered');
  await B.page.selectOption(choice, 'replace');
  await shot(B.page, '2-differs');
  await bring(B);
  same((await B.standards()).templates, [['Working plan', 1500]], 'Replace takes the file\'s template');
  await B.undo();
  same((await B.standards()).templates, inA.templates, 'one Undo puts mine back');

  console.log('== a newer file and a wrong file');
  const newer = { ...second.doc, version: 9, sections: { ...second.doc.sections, lineStyles: [{ name: 'Fence' }] } };
  fs.writeFileSync('tmp/mw697-shots/newer.ccstandards.json', JSON.stringify(newer));
  await read(B, 'tmp/mw697-shots/newer.ccstandards.json');
  ok(!!(await B.page.$('[data-std-newer]')) && /lineStyles/.test(await B.page.textContent('[data-std-leftout]')), 'a newer file: said, and what is unknown is listed and left out');
  await shot(B.page, '3-newer');
  await closeDlg(B);
  fs.writeFileSync('tmp/mw697-shots/wrong.ccstandards.json', '{"hello":1}');
  const [chooser] = await Promise.all([B.page.waitForEvent('filechooser'), B.click('[data-std-read]')]);
  await chooser.setFiles('tmp/mw697-shots/wrong.ccstandards.json');
  await B.wait(800);
  ok(!(await B.page.$('dialog[data-std-dialog]')) && await B.page.evaluate(() => /not a BimCraft standards file/.test(document.body.innerText)), 'a wrong file is refused with the reason');
  const help = await B.page.evaluate(async () => (await (await fetch('/assets/apps/bimcraft/dev/help/help.js')).text()).includes('share-project-standards'));
  ok(help, 'the help topic is in the app');
} catch (e) {
  ok(false, 'the run finished', e.message);
  for (const [i, p] of ctx.pages().entries()) await shot(p, 'error-' + i).catch(() => {});
} finally {
  if (problems.length) console.log(problems.slice(0, 10).join('\n'));
  ok(!problems.length, 'no console errors', problems.length);
  console.log(`browser-standards: ${pass} ok, ${fail} failed; ${limited} rate-limit (429) lines set aside`);
  await browser.close();
  process.exit(fail ? 1 : 0);
}

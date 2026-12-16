#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: fixtures/showcase/bimcraft-house.ifc tools/bimcraft-test/mw681-empty.ifc
/**
 * browser-mw681-batch-dry.mjs — MW.681: the dry run of a whole batch in /lab/bimcraft, through window.bimcraftControl.
 *   tools/gpu-remote/run.sh --session mw681 --lab -- tools/bimcraft-test/browser-mw681-batch-dry.mjs
 * Opens an empty new building (mw681-empty.ifc) and the showcase house; fails on any console error.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  console.log(await machine(page));
  const open = async (file) => {
    await page.setInputFiles('[data-file]', path.join(REPO, file));
    await page.waitForFunction((n) => new RegExp('^Opened .*' + n).test(document.querySelector('[data-status]')?.textContent || ''), path.basename(file, '.ifc'), { timeout: 90000 });
    await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'edit'] }));
  };
  await open('tools/bimcraft-test/mw681-empty.ifc');   // a new building: two levels, nothing drawn
  const rpc = (method, params) => page.evaluate(([m, p]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: p }, 'mw681', { name: 'Test script', version: '1' }), [method, params]);
  const call = async (name, args) => (await rpc('tools.call', { name, arguments: args })).result;
  const val = async (name, args) => (await call(name, args))?.structuredContent;
  const state = async () => {
    const info = await val('app_info', {}), steps = await val('steps_recent', { limit: 100 }), model = await val('model_describe', {});
    return JSON.stringify({ changes: info.changes, unsaved: info.unsaved, elements: info.elements, steps, model });
  };

  const def = ((await rpc('tools.list', {})).result.tools || []).find((t) => t.name === 'ifc_batch');
  ok(!!def && !!def.inputSchema.properties.dry_run && !!def.inputSchema.properties.preview, 'the page lists ifc_batch with dry_run and preview', JSON.stringify(def)?.slice(0, 200));
  const level = (await val('model_describe', {})).levels[0].name;
  const three = [
    { tool: 'walls_add', args: { level, points: [[0, 30000], [5000, 30000]] } },
    { tool: 'opening_add', args: { wall: '$1.walls.0', kind: 'door' } },
    { tool: 'element_set', args: { guid: '$1.walls.0', attribute: 'Name', value: 'Garden wall' } }];

  console.log('== 1. wall, door in it, rename: dry run');
  const s0 = await state();
  let t0 = Date.now();
  const d = await val('ifc_batch', { steps: three, dry_run: true });
  console.log('     dry run took ' + (Date.now() - t0) + ' ms');
  ok(d?.dryRun === true && d.made?.map((x) => x.kind).join() === 'IfcWall,IfcDoor' && d.changed.length === 0 && d.removed.length === 0 && d.refused.length === 0, 'one wall and one door made and nothing else', JSON.stringify(d));
  ok(d?.made?.[0]?.name === 'Garden wall' && d.made[0].step === 1 && d.made[1].step === 2 && /^[0-9A-Za-z_$]{22}$/.test(d.made[0].guid), 'each with name, GlobalId and step', JSON.stringify(d?.made));
  ok(await state() === s0, 'the model and the undo list are unchanged', (await state()).slice(0, 300));
  const pv = await val('ifc_batch', { steps: three, preview: true });
  ok(pv?.preview === true && pv.applied === false && pv.would?.counts?.made === 2 && await state() === s0, 'preview: true gives the same list and changes nothing', JSON.stringify(pv)?.slice(0, 300));

  console.log('== 2. the second step is refused');
  const bad = await val('ifc_batch', { dry_run: true, steps: [three[0], { tool: 'opening_add', args: { wall: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'door' } }] });
  ok(bad?.refused?.length === 1 && bad.refused[0].step === 2 && bad.refused[0].tool === 'opening_add' && bad.refused[0].why.length > 5 && /stop at step 2/.test(bad.note), 'the reply names step 2 and why', JSON.stringify(bad?.refused));
  console.log('     why: ' + bad?.refused?.[0]?.why);
  ok(await state() === s0, 'nothing changed');

  console.log('== the sample house: existing elements');
  const emptyBefore = JSON.parse(s0);
  const real = await val('ifc_batch', { steps: three, label: 'garden wall' });
  const s1 = JSON.parse(await state());
  ok(real?.undoSteps === 1 && s1.changes === emptyBefore.changes + 1 && s1.steps.done[0].label === 'Assistant: garden wall' && s1.elements !== emptyBefore.elements, 'for real: applied as one step named after the batch', JSON.stringify({ real, c: [emptyBefore.changes, s1.changes] }).slice(0, 600));
  await val('undo', {});
  const s2 = JSON.parse(await state());
  ok(JSON.stringify(s2.model) === JSON.stringify(emptyBefore.model) && s2.changes === emptyBefore.changes, 'one Undo takes the whole batch back', JSON.stringify(s2.model).slice(0, 300));
  const r = await call('ifc_batch', { steps: [three[0], { tool: 'opening_add', args: { wall: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'door' } }] });
  const s3 = JSON.parse(await state());
  ok(r?.isError && /Step 2 \(opening_add\) was refused: .*Nothing was changed\./.test(r.content[0].text) && JSON.stringify(s3.model) === JSON.stringify(emptyBefore.model) && s3.changes === emptyBefore.changes && JSON.stringify(s3.steps) === JSON.stringify(s2.steps), 'a real batch with a refused step changes nothing and keeps the redo list', r?.content?.[0]?.text);

  await open('fixtures/showcase/bimcraft-house.ifc');
  const h0 = await state();
  const level2 = (await val('model_describe', {})).levels[0].name;
  t0 = Date.now();
  const hd = await val('ifc_batch', { dry_run: true, steps: [{ tool: 'walls_add', args: { level: level2, points: [[0, 30000], [5000, 30000]] } }, three[1], three[2]] });
  console.log('     dry run took ' + (Date.now() - t0) + ' ms; counts ' + JSON.stringify(hd?.counts));
  ok(hd?.made?.some((x) => x.kind === 'IfcDoor' && x.step === 2) && hd.made.some((x) => x.kind === 'IfcWall' && x.name === 'Garden wall') && await state() === h0, 'the house: the wall and door are listed, nothing changed', JSON.stringify(hd?.counts));
  const walls = (await val('walls_list', { level: level2 })).walls;
  const host = walls.find((w) => w.openings.length) || walls[0];
  const s0h = h0;
  t0 = Date.now();
  const del = await val('ifc_batch', { dry_run: true, steps: [{ tool: 'elements_delete', args: { guids: [host.guid] } }, { tool: 'model_save', args: {} }] });
  console.log('     dry run took ' + (Date.now() - t0) + ' ms; counts ' + JSON.stringify(del?.counts));
  ok(del?.removed?.some((x) => x.guid === host.guid && x.step === 1) && host.openings.every((o) => del.removed.some((x) => x.guid === o.guid)), 'a delete lists the wall and what is in it as removed', JSON.stringify(del).slice(0, 500));
  ok(del?.refused?.length === 1 && del.refused[0].step === 2 && /save the model/.test(del.refused[0].why), 'the save step is refused and listed', JSON.stringify(del?.refused));
  const ren = await val('ifc_batch', { dry_run: true, steps: [{ tool: 'element_set', args: { guid: walls[0].guid, attribute: 'Name', value: 'Renamed' } }] });
  ok(ren?.changed?.length === 1 && ren.changed[0].guid === walls[0].guid && ren.changed[0].name === 'Renamed' && ren.made.length === 0, 'a rename of a wall is one change', JSON.stringify(ren));
  ok(await state() === s0h, 'still nothing changed');

  await page.screenshot({ path: path.join(REPO, 'tmp/mw681-lab.png') });

  console.log('== help');
  const help = await page.evaluate(async () => (await fetch('/assets/apps/bimcraft/dev/help/help.js', { cache: 'no-store' })).text());
  ok(/dry_run/.test(help) && /--dry-run/.test(help), 'the compiled help served to the lab says both');
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  // the account's library sign-in answers 429 when many test browsers sign in at once: not this page's code
  for (let i = problems.length - 1; i >= 0; i--) if (/status of 429 .*\/api\/(account\/library-session|library\/connect-auto)/.test(problems[i])) problems.splice(i, 1);
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

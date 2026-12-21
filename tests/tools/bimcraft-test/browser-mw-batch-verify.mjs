#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/bimcraft-test/mw681-empty.ifc
/**
 * browser-mw-batch-verify.mjs — MW.1124: after Apply the card stays as a receipt (compared with the plan, Design checks findings, click to select
 * and zoom, Close); the direct run answers with verified; a forced difference reads "Differs from the plan".
 *   tools/gpu-remote/run.sh --session mw1124 --lab -- tools/bimcraft-test/browser-mw-batch-verify.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };

const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { delete window.showSaveFilePicker; });   // Save as IFC downloads instead of opening the system's dialog
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  console.log(await machine(page));
  await page.setInputFiles('[data-file]', path.join(REPO, 'tools/bimcraft-test/mw681-empty.ifc'));
  await page.waitForFunction(() => /^Opened .*mw681-empty/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'edit'] }));
  const once = (method, params) => page.evaluate(([m, p]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: m, params: p }, 'mw1124', { name: 'Test script', version: '1' }), [method, params]);
  // the app says it is busy for a moment after a file is opened or saved: ask again, as its message says
  const rpc = async (method, params) => {
    let r = await once(method, params);
    for (let i = 0; i < 60 && /opening or saving a file/.test(r?.result?.content?.[0]?.text || ''); i++) { await page.waitForTimeout(1000); r = await once(method, params); }
    return r;
  };
  const call = async (name, args) => (await rpc('tools.call', { name, arguments: args })).result;
  const val = async (name, args) => (await call(name, args))?.structuredContent;
  const state = async () => {
    const info = await val('app_info', {}), steps = await val('steps_recent', { limit: 100 }), model = await val('model_describe', {}), walls = await val('walls_list', { level });
    return JSON.stringify({ changes: info.changes, unsaved: info.unsaved, elements: info.elements, steps, model, walls });
  };
  // the bytes Save as IFC writes, without the header (it carries the time)
  const save = async () => {
    await page.waitForTimeout(700);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);   // Save as IFC in either layout: the button it names is not on screen in both
    const s = fs.readFileSync(await dl.path(), 'latin1');
    return s.slice(s.indexOf('DATA;'));
  };
  // Save writes nothing while nothing is unsaved: so rename a wall, save, take the rename back and save the model as it was
  const bytes = async (guid) => {
    await val('element_set', { guid, attribute: 'Name', value: 'probe' });
    await save();
    await val('undo', {});
    return save();
  };
  const card = page.locator('[data-batch-plan]'), rec = page.locator('[data-batch-receipt]');
  const level = (await val('model_describe', {})).levels[0].name;
  const setup = (await rpc('tools.call', { name: 'ifc_batch', arguments: { steps: [
    { tool: 'walls_add', args: { level, points: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000], [20000, 0]] } }] } })).result?.structuredContent;
  const roomWalls = setup?.steps?.[0]?.result?.walls || [];
  ok(roomWalls.length === 4, 'a closed room of four walls', JSON.stringify(setup)?.slice(0, 300));
  await val('floor_add', { level, points: [[20000, 0], [26000, 0], [26000, 4000], [20000, 4000]] });
  const d0 = await val('opening_add', { wall: roomWalls[0], kind: 'door', offset: 1000 });
  const door = d0?.door || d0?.guid || d0?.guids?.[0] || d0?.openings?.[0];
  ok(!!door, 'a door in the room', JSON.stringify(d0)?.slice(0, 300));
  const steps = [
    { tool: 'walls_add', args: { level, points: [[23000, 0], [23000, 4000]] } },
    { tool: 'walls_add', args: { level, points: [[0, 8000], [5000, 8000]] } },
    { tool: 'opening_change', args: { guid: door, offset: 3000 } }];
  const stateOf = async () => { const i = await val('app_info', {}); return JSON.stringify({ c: i.changes, e: i.elements }); };

  console.log('== 1. direct run answers with verified');
  const direct = await val('ifc_batch', { steps: [{ tool: 'walls_add', args: { level, points: [[0, 12000], [3000, 12000]] } }], label: 'one wall' });
  ok(direct?.verified && direct.verified.made === 1 && direct.verified.as_planned === null && Array.isArray(direct.verified.differs), 'verified without a plan', JSON.stringify(direct?.verified)?.slice(0, 300));
  await val('undo', {});

  console.log('== 2. preview, real click on Apply, receipt');
  await val('ifc_batch', { steps, preview: true, label: 'partition and door' });
  await card.waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  const s0 = await stateOf();
  const P = await page.evaluate(() => { const c = document.querySelector('[data-batch-plan]').batchPlan.planned.counts; return { made: c.made, changed: c.changed, removed: c.removed }; });   // the dry run's own counts (a wall is more than one element: its type link, its door void ...)
  console.log('     the plan says', JSON.stringify(P));
  ok(P.made >= 2 && P.changed >= 1, 'the plan counts the two new walls and the moved door at least', JSON.stringify(P));
  await page.click('[data-batch-apply]');
  await rec.waitFor({ timeout: 30000 });
  const head = await page.locator('[data-receipt-head]').textContent();
  ok(head.trim() === `Applied as planned: ${P.made} made, ${P.changed} changed, ${P.removed} removed`, 'receipt heading: the counts of the plan', head);
  ok(await card.count() === 0 && await rec.isVisible(), 'the card stays (as a receipt)');
  ok(await page.locator('[data-receipt-say][role="status"]').count() === 1, 'live region');
  const info = JSON.parse(await stateOf()), before = JSON.parse(s0);
  ok(info.c === before.c + 1, 'one undo step', s0 + ' ' + info.c);
  const text = await rec.innerText();
  console.log('     ' + text.replace(/\n+/g, ' / '));
  await page.screenshot({ path: path.join(REPO, 'tmp/mw1124-receipt.png') });
  const groups = page.locator('[data-receipt-group]');
  const gn = await groups.count();
  ok(gn >= 1 && /no door|door/i.test(await groups.first().getAttribute('data-receipt-group')), 'findings grouped under the check title', await rec.innerText());
  if (gn) {
    await val('selection_set', { guids: [] }).catch(() => {});
    const camBefore = await page.evaluate(() => JSON.stringify(window.bimcraftControl && 0));
    const go = groups.first().locator('[data-receipt-go]').first();
    await go.click();
    await page.waitForTimeout(1200);
    const sel = await val('selection_get', {});
    ok(sel?.selected?.length >= 1, 'a click on a finding selects the element', JSON.stringify(sel)?.slice(0, 200));
  }
  await page.click('[data-receipt-close]');
  ok(await rec.count() === 0, 'Close removes the card');
  await val('undo', {});

  console.log('== 3. forced difference');
  await val('ifc_batch', { steps, preview: true });
  await card.waitFor({ timeout: 20000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => { const p = document.querySelector('[data-batch-plan]').batchPlan.planned; p.counts.made += 1; p.counts.changed += 1; p.changed.push({ kind: 'IfcWall', name: 'Phantom wall', guid: 'AAAAAAAAAAAAAAAAAAAAAA' }); p.made.push({ kind: 'IfcWall', name: 'Extra wall', guid: 'x' }); });
  await page.click('[data-batch-apply]');
  await rec.waitFor({ timeout: 30000 });
  const h2 = await page.locator('[data-receipt-head]').textContent();
  const diff = await page.locator('[data-receipt-differs]').innerText();
  ok(h2.trim() === `Differs from the plan: ${P.made} made, ${P.changed} changed, ${P.removed} removed` && /Phantom wall/.test(diff) && /Extra wall/.test(diff), 'Differs from the plan, with the elements', h2 + ' | ' + diff);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw1124-differs.png') });
  await val('undo', {});

  console.log('== 4. second proposal replaces the receipt; discard as before');
  await val('ifc_batch', { steps: [steps[1]], preview: true });
  await card.waitFor({ timeout: 20000 });
  ok(await rec.count() === 0, 'the receipt was replaced by the new plan');
  await page.click('[data-batch-discard]');
  ok(await card.count() === 0 && await rec.count() === 0, 'Discard closes');
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
  await page.screenshot({ path: path.join(REPO, 'tmp/mw768-fail.png') }).catch(() => {});
} finally {
  const heard = problems.length;
  for (let i = problems.length - 1; i >= 0; i--) if (/status of 429 .*\/api\/(account\/library-session|library\/connect-auto)/.test(problems[i])) problems.splice(i, 1);
  console.log('     429 rate-limit console lines set aside: ' + (heard - problems.length));
  ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
  await browser.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

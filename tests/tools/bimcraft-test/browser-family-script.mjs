#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-family-script.mjs — MW.968 in the real /lab page: a family made by a Lua script (Shelf), placed, its values in Properties,
 * the width handle dragged in the plan and in 3D, one Undo, shelves changed on one element, Save as IFC and reopen, an endless loop.
 *   tools/gpu-remote/run.sh --session mw968 --lab -- tools/bimcraft-test/browser-family-script.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = 'tmp/mw968';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const screen = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await screen(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const els = () => page.evaluate(() => window.bimcraftFamilies.state.elements.map((e) => ({ id: e.id, guid: e.guid, typeId: e.typeId, x: e.x, y: e.y, values: e.values })));
const el = async (guid) => (await els()).find((e) => e.guid === guid);
const pick = async (guid) => { const e = await el(guid); await page.evaluate((id) => { window.bimcraftVis.pick([]); window.bimcraftVis.pick([window.bimcraftRes.api.kb() + id]); }, e.id); await page.waitForSelector('[data-mp-script="width"]', { timeout: 20000 }); };
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false);
const undo = async () => { await page.click('[data-act="undo"]'); await settled(); };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); localStorage.setItem('cc-addons:bimcraft', JSON.stringify({ off: {}, on: { python: true } })); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  const runnerUp = await page.waitForFunction(() => typeof window.ccScriptRun === 'function', null, { timeout: 90000 }).then(() => true, () => false);   // the add-ons load one after another
  ok(runnerUp, 'with the scripting add-on on, the app has its script runner', runnerUp ? '' : await page.evaluate(() => ({ loader: !!window.ccAddons, python: window.ccAddons?.list().find((x) => x.id === 'python'), n: window.ccAddons?.list().length })));
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Scripts'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== 1. the Shelf family from a script');
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-new]');
  await page.fill('[data-fam-newnm]', 'Shelf');
  await page.selectOption('[data-fam-newkind]', 'furniture').catch(() => {});
  await page.click('[data-fam-newok]');
  await page.waitForSelector('[data-fam-editor]');
  const key = await page.getAttribute('[data-fam-editor]', 'data-fam-editor');
  await page.click('[data-fe-tab="script"]');
  await page.click('[data-fe-scriptstart]');
  ok(await until(() => /Built: 7 parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || '')), 'the starter script builds (7 parts)', await page.textContent('[data-fe-err]'));
  ok((await page.$$eval('[data-fam-editor] [role="tab"]:not([hidden])', (b) => b.filter((x) => x.offsetParent).map((x) => x.dataset.feTab))).sort().join() === 'script,types', 'a script family shows Script and Types', await page.$$eval('[data-fam-editor] [role="tab"]', (b) => b.filter((x) => x.offsetParent).map((x) => x.dataset.feTab)));
  ok(await until(() => /\d+ kB/.test(document.querySelector('[data-fe-pvstate]')?.textContent || '')), 'the preview draws it', await page.textContent('[data-fe-pvstate]'));
  await page.waitForTimeout(2500);
  await shot('1-editor');
  // a wrong line says its number
  const good = await page.inputValue('[data-fe-script]');
  await page.fill('[data-fe-script]', good + 'nothing()\n');
  await page.click('[data-fe-scriptrun]');
  const line = good.split('\n').length;
  ok(await until((n) => (document.querySelector('[data-fe-err]')?.textContent || '').startsWith('Line ' + n + ':'), line), 'a script error names its line ' + line, await page.textContent('[data-fe-err]'));
  await page.fill('[data-fe-script]', good);
  await page.click('[data-fe-save]');
  ok(await until(() => !document.querySelector('[data-fam-editor]')), 'saved and closed', await page.textContent('[data-fe-err]').catch(() => ''));
  await settled();
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.evaluate((k) => window.bimcraftFamilies.api.startPlace(k), key);
  await page.waitForTimeout(400);
  await planClick(1000, 1000); await settled();
  await planClick(4000, 1000); await settled();
  await page.keyboard.press('Escape');
  await page.click('[data-mtool="select"]').catch(() => {});
  let list = await els();
  ok(list.length === 2, 'two shelves placed', list.length);
  const [a, b] = list.sort((p, q) => p.x - q.x);
  await pick(a.guid);
  const props = await page.$$eval('[data-mp-script]', (n) => n.map((x) => x.dataset.mpScript));
  ok(props.join() === 'width,depth,shelves', 'Properties shows width, depth and shelves', props);
  await shot('2-properties');

  console.log('== 2. the width handle in the plan, one Undo');
  const [hx, hy] = await screen(a.x + 900, a.y), [tx, ty] = await screen(a.x + 1300, a.y);
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move((hx + tx) / 2, hy, { steps: 5 }); await page.mouse.move(tx, ty, { steps: 5 });
  ok(await until(() => (window.bimcraftFamilies.state.hot?.boxes?.length || 0) === 7), 'while dragging, the script rebuilds and its outline follows');
  await page.mouse.up();
  ok(await until((g) => Math.abs((window.bimcraftFamilies.state.elements.find((e) => e.guid === g)?.values.width || 0) - 1300) < 40, a.guid), 'dragging the handle changes the width', (await el(a.guid))?.values);
  await settled();
  ok((await el(b.guid)).values.width === 900, 'the other shelf keeps its width');
  await shot('3-dragged');
  await undo();
  ok((await el(a.guid)).values.width === 900, 'one Undo restores the width', (await el(a.guid)).values);

  console.log('== 3. the handle in 3D');
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.waitForTimeout(800);
  await pick(a.guid);
  ok(await until(() => !!window.bimcraftFamilies.api.grips3d()), 'the picked shelf shows its handle in 3D', await page.evaluate(() => window.bimcraftFamilies.api.grips3d()));
  await page.waitForTimeout(500);
  const g = await page.evaluate(() => { const v = window.bimcraftPicture.viewer(), p = v.grips?.[0]?.p; if (!p) return null; const s = v.project(v.ifcPoint(p).toArray()), t = v.project(v.ifcPoint([p[0] + 0.4, p[1], p[2]]).toArray()); return s && t ? { s, t } : null; });
  ok(!!g, 'the handle has a place on the screen', g);
  if (g) {
    await page.mouse.move(g.s.x, g.s.y); await page.mouse.down(); await page.mouse.move(g.t.x, g.t.y, { steps: 10 }); await page.mouse.up();
    ok(await until((id) => (window.bimcraftFamilies.state.elements.find((e) => e.guid === id)?.values.width || 0) > 1000, a.guid), 'dragging it in 3D makes the shelf wider', (await el(a.guid))?.values);
    await settled();
    await shot('4-3d');
    await undo();
    ok((await el(a.guid)).values.width === 900, 'one Undo restores it');
  }
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await page.waitForTimeout(500);

  console.log('== 4. shelves 3 to 5 on one element');
  const before = await els(), tb = before.find((e) => e.guid === b.guid).typeId;
  await pick(a.guid);
  await page.fill('[data-mp-script="shelves"]', '5');
  await page.press('[data-mp-script="shelves"]', 'Tab');
  ok(await until((id) => window.bimcraftFamilies.state.elements.find((e) => e.guid === id)?.values.shelves === 5, a.guid), 'that shelf has five shelves', (await el(a.guid))?.values);
  await settled();
  ok((await el(b.guid)).values.shelves === 3 && (await el(b.guid)).typeId === tb && (await el(a.guid)).typeId !== tb, 'only it changed');

  console.log('== 5. Save as IFC, reopen');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join(SHOTS, 'scripts.ifc');
  await dl.saveAs(file);
  ok(fs.statSync(file).size > 2000, 'saved as IFC', fs.statSync(file).size);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => typeof window.ccScriptRun === 'function', null, { timeout: 90000 }).catch(() => {});
  await page.setInputFiles('input[data-file]', file);
  await page.waitForTimeout(6000);
  await page.click('[data-model-layout="plan"]').catch(() => {});   // the plan reads the model's elements
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 60000 }).catch(() => {});
  ok(await until(() => window.bimcraftFamilies?.state.elements.length === 2), 'reopened: both shelves are family elements again', (await els()).length);
  await settled();
  list = await els();
  ok(list.some((e) => e.values.shelves === 5) && list.some((e) => e.values.shelves === 3), 'with their values', list.map((e) => e.values));
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await page.waitForTimeout(500);
  const five = list.find((e) => e.values.shelves === 5);
  await pick(five.guid);
  await page.fill('[data-mp-script="depth"]', '450'); await page.press('[data-mp-script="depth"]', 'Tab');
  ok(await until((id) => window.bimcraftFamilies.state.elements.find((e) => e.guid === id)?.values.depth === 450, five.guid), 'still editable after reopening', (await el(five.guid))?.values);
  await settled();

  console.log('== 6. an endless loop');
  const snap = JSON.stringify(await els());
  await page.evaluate((k) => window.bimcraftFamilies.api.editFamily(k), key);
  await page.waitForSelector('[data-fe-script]');
  const src = await page.inputValue('[data-fe-script]');
  await page.fill('[data-fe-script]', src + 'while true do end\n');
  await page.click('[data-fe-save]');
  ok(await until(() => /was stopped/.test(document.querySelector('[data-fe-err]')?.textContent || '')), 'the loop is stopped with a message', await page.textContent('[data-fe-err]').catch(() => ''));
  await shot('5-loop');
  await page.click('[data-fe-cancel]');
  await settled();
  ok(JSON.stringify(await els()) === snap, 'the model is unchanged');

  console.log('== 6b. the same in Python');
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-new]');
  await page.fill('[data-fam-newnm]', 'Py shelf');
  await page.selectOption('[data-fam-newkind]', 'furniture').catch(() => {});
  await page.click('[data-fam-newok]');
  await page.waitForSelector('[data-fam-editor]');
  await page.click('[data-fe-tab="script"]');
  await page.click('[data-fe-scriptstartpy]');
  ok(await page.waitForFunction(() => /Built: 7 parts/.test(document.querySelector('[data-fe-scriptout]')?.textContent || ''), null, { timeout: 100000 }).then(() => true, () => false), 'the Python starter builds (7 parts)', await page.textContent('[data-fe-err]'));
  await page.click('[data-fe-save]');
  ok(await until(() => !document.querySelector('[data-fam-editor]')), 'saved', await page.textContent('[data-fe-err]').catch(() => ''));
  await settled();
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));

  console.log('== 7. without the add-on');
  await page.evaluate(() => { delete window.ccScriptRun; });
  await pick(five.guid);
  await page.fill('[data-mp-script="shelves"]', '7'); await page.press('[data-mp-script="shelves"]', 'Tab');
  ok(await until(() => /scripting add-on[^.]* is not added/.test(document.querySelector('[data-status]')?.textContent || '')), 'a new value says the add-on is not added', await page.textContent('[data-status]'));
  ok((await el(five.guid)).values.shelves === 5, 'and the element keeps its shape');
  console.log('machine: ' + await machine(page));
} catch (e) {
  ok(false, 'run stopped: ' + e.message.split('\n')[0]);
  await shot('stopped').catch(() => {});
}
ok(!problems.length, 'no console errors', problems.slice(0, 5));
await browser.close();
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// CabinetCraft "Fill wall" and the slatted panel in the real /lab/bimcraft page. On the workstation:
//   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session cabinet-fillrun --lab --timeout 1200 -- tools/addons-test/browser-cabinet-fillrun.mjs
// A 3650 wall is filled with floor cabinets (widths add up, one countertop, one Undo); a wall with a window gets wall cabinets that leave it free; a 2000 slatted panel
// is fitted with whole slats; the model is saved as IFC, reopened and both are still listed. No console errors.
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve('tmp/shots');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { step = m.slice(0, 60); if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
let step = 'start';
page.on('console', (m) => { if (m.type() === 'error') { if (!/status of 429/.test(m.text())) problems.push(step + ' console: ' + m.text().split('\n')[0]); console.log('  CONSOLE after ' + step + ': ' + m.text().split('\n').join(' / ').slice(0, 2500)); } });
page.on('pageerror', (e) => problems.push(step + ' pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const click = (s) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, s);
const say = () => page.evaluate(() => document.querySelector('[data-cc-msg]')?.textContent || '');
const waitSay = (re, ms = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-cc-msg]')?.textContent || ''), re.source, { timeout: ms });
const put = (key, value) => page.evaluate(([key, value]) => { const e = document.querySelector('[data-cc-fill="' + key + '"]'); if (!e) throw new Error('no field ' + key); if (e.type === 'checkbox') { if (e.checked !== value) e.click(); } else { e.value = String(value); e.dispatchEvent(new Event('change', { bubbles: true })); } }, [key, value]);
const wallBy = (len) => page.evaluate((len) => { const s = document.querySelector('[data-cc-fill="wall"]'); const o = [...s.options].find((o) => o.textContent.replace(/[\s,]/g, '').includes(len)); if (!o) throw new Error('no wall ' + len + ' in ' + [...s.options].map((o) => o.textContent).join(' | ')); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.textContent; }, len);
const sets = () => page.evaluate(() => [...document.querySelectorAll('[data-cc-fill-set]')].map((e) => e.querySelector('span').textContent));
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const planClick = async (x, y) => { await page.evaluate(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await settled(); };
const fillTab = async () => { await page.evaluate(() => document.querySelector('[data-addon="cabinetcraft"][role="tab"], [data-rtab="addon-cabinetcraft-cabinetcraft"]')?.click()); await page.waitForSelector('[data-cc-view="fill"]', { state: 'attached', timeout: 30000 }); await click('[data-cc-view="fill"]'); };
const undo = async (redo = false) => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press(redo ? 'Control+Shift+z' : 'Control+z'); await settled(); await page.waitForTimeout(500); };

try {
  const url = BASE + '/lab/bimcraft?space=paper';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cc-addon:bimcraft:cabinetcraft:')) localStorage.removeItem(k); localStorage.setItem('bimcraft.model.units', 'mm'); });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'cabinetcraft' && a.state !== 'loading'), null, { timeout: 60000 });
  console.log('machine: ' + await machine(page));
  await click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Fill run'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 60000 });
  await settled();
  for (const [a, b] of [[[0, 0], [3650, 0]], [[0, 4000], [5000, 4000]]]) {
    await page.click('[data-mtool="wall"]'); await planClick(...a); await planClick(...b); await page.keyboard.press('Escape'); await settled(); await page.keyboard.press('Escape');
  }
  await page.click('[data-mtool="window"]'); await planClick(2500, 4000); await page.keyboard.press('Escape'); await settled();
  await page.evaluate(() => window.ccAddons.loader.setEnabled('cabinetcraft', true));
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'cabinetcraft')?.state === 'active', null, { timeout: 30000 });
  await fillTab();
  await page.waitForSelector('[data-cc-fill="wall"]');
  await shot('01-fill-view');

  // 1. a 3650 wall, floor cabinets 600, range 450 to 650
  ok(true, 'wall: ' + await wallBy('3650mm'));
  await click('[data-cc-fill-do]');
  await waitSay(/cabinets placed|fill the|No |Check/);
  console.log('  said: ' + await say());
  await settled();
  let list = await sets();
  ok(list.length === 1 && /F1: 6 cabinets 608\.3( \+ 608\.3){5}, 0 fillers, 1 countertops, 3650 mm/.test(list[0]), 'six equal cabinets, one countertop, 3650 in all', list);
  await shot('02-filled');
  // 2. one Undo removes the run
  await undo(); await fillTab();
  list = await sets();
  ok(list.length === 0, 'one Undo removes the run', list);
  await undo(true); await fillTab();
  ok((await sets()).length === 1, 'Redo brings it back');
  // the filler rule
  await put('rule', 'filler');
  await click('[data-cc-fill-do]');
  await waitSay(/F2: /);
  console.log('  said: ' + await say());
  ok(/6 × 600\)\. Fillers: 50\./.test(await say()), 'filler rule: six cabinets of 600 and a 50 mm filler', await say());
  // a run with a filler must save (the filler has a real height)
  const [fdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), click('[data-save]')]);
  const ffile = path.join(OUT, 'fillrun-filler.ifc');
  await fdl.saveAs(ffile);
  ok(/wallfill:F2/.test(fs.readFileSync(ffile, 'utf8')), 'the model with a filler saves as IFC');
  await undo(); await fillTab();
  ok((await sets()).length === 1, 'one Undo removes the second run only');
  await put('rule', 'equal');

  // 3. wall cabinets over a window leave it free and say so
  await wallBy('5000mm');
  await put('tpl', 'wall-door'); await put('max', 600); await put('target', 500); await put('min', 300);
  await click('[data-cc-fill-do]');
  await waitSay(/F2: /);
  const said3 = await say();
  console.log('  said: ' + said3);
  ok(/Left free: a window \(/.test(said3), 'wall cabinets leave the window free and say so', said3);
  await settled(); await shot('03-window');
  await click('[data-cc-fill-remove="F2"]'); await waitSay(/taken out/); await settled();

  // 4. a 2000 slatted panel, 40 mm slats, 20 mm gaps, on the other side of the 3650 wall
  await wallBy('3650mm');
  // the stretch is picked with two clicks on the plan
  await click('[data-cc-fill-pick]');
  await planClick(500, 0); await planClick(2500, 0);
  await page.waitForSelector('[data-cc-fill="from"]', { timeout: 15000 });
  const picked = await page.evaluate(() => ['from', 'to'].map((k) => Number(document.querySelector('[data-cc-fill="' + k + '"]').value)));
  ok(Math.abs(picked[0] - 500) < 30 && Math.abs(picked[1] - 2500) < 30, 'two clicks on the plan give the stretch', picked);
  await put('other', true); await put('from', 500); await put('to', 2500);
  await click('[data-cc-slat-do]');
  await waitSay(/S1: /);
  const said4 = await say();
  console.log('  said: ' + said4);
  ok(/S1: 34 slats, each 2400 mm long, gap 19\.4 mm/.test(said4), '34 whole slats 2400 long, gap 19.4', said4);
  await settled(); await shot('04-slats');
  const [csv] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click('[data-cc-fill-csv]')]);
  const text = fs.readFileSync(await csv.path(), 'utf8');
  ok(/S1,S1,Slat,34,2400,40,20/.test(text) && /S1,S1,Backing board,1,2400,2000,12/.test(text) && /Countertop,1,3650,/.test(text), 'the wall list gives slat count and length', text.slice(0, 700));

  // Fill again: the same run made anew from its stored values, one undo step
  await click('[data-cc-fill-again="F1"]');
  await waitSay(/F1: 6 cabinets/);
  console.log('  said: ' + await say());
  await settled();
  ok((await sets()).length === 2, 'Fill again keeps the run under its number', await sets());
  // 5. save as IFC, reopen
  const before = await sets();
  step = 'save';
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), click('[data-save]')]);
  const file = path.join(OUT, 'fillrun.ifc');
  await dl.saveAs(file);
  const ifc = fs.readFileSync(file, 'utf8');
  const furniture = (ifc.match(/=\s*IFCFURNITURE\(/g) || []).length;
  ok(furniture >= 7 && /'SlatCount'/.test(ifc) && /wallfill:F1/.test(ifc) && (ifc.match(/=\s*IFCBUILDINGELEMENTPROXY\(/g) || []).length >= 1, 'the IFC has ' + furniture + ' IfcFurniture, the countertop and the property sets');
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.list().some((a) => a.id === 'cabinetcraft' && a.state !== 'loading'), null, { timeout: 60000 });
  await page.setInputFiles('[data-file]', file);
  await page.waitForFunction(() => /Opened .*element/.test([...document.querySelectorAll('[data-status], [role="status"]')].map((e) => e.textContent).join(' ')), null, { timeout: 120000 });
  await page.waitForTimeout(2000);
  await page.waitForFunction(() => window.ccAddons.list().find((a) => a.id === 'cabinetcraft')?.state === 'active', null, { timeout: 30000 }).catch(() => page.evaluate(() => window.ccAddons.loader.setEnabled('cabinetcraft', true)));
  await fillTab();
  const after = await sets();
  ok(after.length === 2 && JSON.stringify(after) === JSON.stringify(before), 'reopened: both are there, unchanged', { before, after });
  await shot('05-reopened');
} catch (e) { ok(false, 'the run broke: ' + (e && e.message || e)); console.log('  last said: ' + await say().catch(() => '')); await shot('error').catch(() => {}); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 5));
await browser.close();
console.log(`\nbrowser-cabinet-fillrun: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

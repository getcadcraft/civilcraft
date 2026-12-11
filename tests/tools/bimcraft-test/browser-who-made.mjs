#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-who-made.mjs — MW.531 in the real page (/lab/bimcraft, headless): Changes and Undo say who made each step.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-who-made.mjs [--shots <dir>]   (run as root)
 * A wall drawn by the person, a step by an add-on (the unsigned fixture "MEP maker", developer mode), a step by an assistant
 * (the page's control channel): Changes lists three steps with the right names, the Undo button names the newest, the filter
 * shows only the add-on's or only the person's. A step with no maker (an older file's) reads as before.
 */
import fs from 'node:fs';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';

const FIX = path.join(REPO, 'tools/addons-test/bimcraft/mepmaker');
const rd = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const files = { 'addon.json': rd('addon.json'), 'main.js': rd('main.js') };
try { files['lang/en.json'] = rd('lang/en.json'); } catch (e) { /* none */ }
const pkg = { manifest: JSON.parse(files['addon.json']), files };
const L = await openLab({ tag: 'bimwho', units: 'mm', settings: { assistants: { enabled: true, groups: ['read', 'edit'] } } });
const { page, ok, inPage } = L;
let failed = 0;
try {
  await inPage(() => localStorage.setItem('cc-addons-dev', '1'));
  await page.reload({ waitUntil: 'networkidle' });
  const ready = () => page.waitForFunction(() => !!window.ccAddons && !!window.bimcraftControl, null, { timeout: 60000 });
  await ready();
  ok((await inPage(async (p) => window.ccAddons.installPackage(p), pkg)).ok, 'the fixture add-on is installed (developer mode)');
  await page.reload({ waitUntil: 'networkidle' }); await ready();
  await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'zz-test.mepmaker' && a.state === 'active'), null, { timeout: 30000 });
  await L.newBuilding({ name: 'Who', levels: 1, height: '3000 mm' });
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await L.frame(-1000, -2000, 8000, 3000);
  const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(200); await L.settled(); };
  await page.mouse.move(5, 5); await page.waitForTimeout(400);
  await L.tool('wall'); await planClick(0, 0); await planClick(6000, 0); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  // the add-on's step
  const lv = await inPage(async () => (await window.bimcraftControl.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'model_describe', arguments: {} } }, 'w')).result.structuredContent.levels[0].guid);
  const r1 = await inPage(async (l) => { try { await globalThis.__testMepMaker.mep.placeEquipment({ storey: l, kind: 'pump', x: 2000, y: 2000, tag: 'P-1' }); return null; } catch (e) { return e.message; } }, lv);
  ok(r1 === null, 'the add-on wrote a pump', r1);
  await L.settled();
  // the assistant's step, through the control channel (what a connected assistant's call arrives on)
  const a = await inPage(async () => (await window.bimcraftControl.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'walls_add', arguments: { points: [[0, 3000], [6000, 3000]] } } }, 'w')).result);
  ok(!a.isError, 'the assistant added a wall', JSON.stringify(a).slice(0, 200)); await L.settled();
  const list = () => inPage(() => [...document.querySelectorAll('[data-change-list] li')].map((li) => li.textContent.trim()));
  let rows = await list();
  console.log('   Changes:', JSON.stringify(rows), await inPage(() => JSON.stringify(window.bimcraftRes.api.ed().changes.map((x) => x.by || null))), await inPage(() => document.querySelectorAll('[data-change-filter]').length));
  ok(rows.length === 4 && /Drawing details/.test(rows[3]), 'Changes shows the three steps and the new building\'s own', JSON.stringify(rows));
  ok(/^Assistant: /.test(rows[0]) && /^MEP maker: /.test(rows[1]) && !/^(Assistant|MEP maker)/.test(rows[2]) && true, 'newest first: the assistant\'s with its name, the add-on\'s with its listed name, yours with none');
  ok(await inPage(() => { const c = window.bimcraftRes.api.ed().changes; return c.map((x) => x.by?.kind || 'person').join(); }) === 'person,person,addon,assistant', 'each step carries who made it (host-set)');
  ok((await inPage(() => document.querySelector('[data-undo]').title)).startsWith('Assistant: '), 'the Undo button names the step it takes back');
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'addons'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 1 && /^MEP maker: /.test(rows[0]), 'filter Add-ons: only the add-on\'s step', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'mine'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 2 && rows.every((x) => !/^(Assistant|MEP maker)/.test(x)), 'filter Mine: only yours (the wall and the new building\'s own)', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'assistants'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 1 && /^Assistant: /.test(rows[0]), 'filter Assistants: only the assistant\'s', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await L.shot('who-made-changes');
  // a step with no maker (as an older file's) reads as before; three Undo clicks take all three back
  for (let i = 0; i < 4; i++) { await page.click('[data-act="undo"]'); await page.waitForTimeout(500); await L.settled(); }
  ok(await inPage(() => window.bimcraftRes.api.ed().changes.length) === 0, 'Undo four times: all four steps are taken back');
  failed += L.done();
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); await L.shot('who-made-stopped'); L.done(); failed++; } finally { await L.close(); }
process.exit(failed ? 1 : 0);

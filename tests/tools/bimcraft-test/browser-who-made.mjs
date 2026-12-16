#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-who-made.mjs — MW.531 in the real page (/lab/bimcraft, headless): Changes and Undo say who made each step.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-who-made.mjs [--shots <dir>]   (run as root)
 * A wall drawn by the person, a step by an add-on (the unsigned fixture "MEP maker", developer mode), a step by an assistant
 * (the page's control channel): Changes lists three steps with the right names, the Undo button names the newest, the filter
 * shows only the add-on's or only the person's. A step with no maker (an older file's) reads as before.
 * Then the save: the assistant saves, the list is kept, Undo x3 takes the three steps back (unsaved), Redo x3 returns to the saved
 * state, and the saved file and an older IFC open with nothing unsaved.
 *   tools/gpu-remote/run.sh --session mw531 --lab --with tools/addons-test/bimcraft/mepmaker -- tools/bimcraft-test/browser-who-made.mjs   (workstation)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
import * as gpu from '../gpu-remote/browser.mjs';
import { fixtureIfc } from './ifc-fixture.mjs';

const FIX = path.join(REPO, 'tools/addons-test/bimcraft/mepmaker');
const rd = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const files = { 'addon.json': rd('addon.json'), 'main.js': rd('main.js') };
try { files['lang/en.json'] = rd('lang/en.json'); } catch (e) { /* none */ }
const pkg = { manifest: JSON.parse(files['addon.json']), files };
if (gpu.remote) process.env.BK_WAIT = 'load';   // over the internet the lab page never goes network-idle in time
const L = await openLab({ tag: 'bimwho', units: 'mm', settings: { assistants: { enabled: true, groups: ['read', 'edit', 'save'] } }, launcher: gpu.remote ? gpu : null });
const { page, ok, inPage } = L;
let failed = 0;
try {
  await inPage(() => localStorage.setItem('cc-addons-dev', '1'));
  await page.reload({ waitUntil: 'load' });
  const ready = () => page.waitForFunction(() => !!window.ccAddons && !!window.bimcraftControl, null, { timeout: 60000 });
  await ready();
  ok((await inPage(async (p) => window.ccAddons.installPackage(p), pkg)).ok, 'the fixture add-on is installed (developer mode)');
  await page.reload({ waitUntil: 'load' }); await ready();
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
  ok(rows.length === 4 && !/^(Assistant|MEP maker)/.test(rows[3]), 'Changes shows the three steps and the new building\'s own', JSON.stringify(rows));   // the new building's own step is whatever the app writes first (the ready-made schemes today)
  ok(/^Assistant: /.test(rows[0]) && /^MEP maker: /.test(rows[1]) && !/^(Assistant|MEP maker)/.test(rows[2]) && true, 'newest first: the assistant\'s with its name, the add-on\'s with its listed name, yours with none');
  ok(await inPage(() => { const c = window.bimcraftRes.api.ed().changes; return c.map((x) => x.by?.kind || 'person').join(); }) === 'person,person,addon,assistant', 'each step carries who made it (host-set)');
  ok((await inPage(() => document.querySelector('[data-undo]').title)).startsWith('Assistant: '), 'the Undo button names the step it takes back');
  const titles = () => inPage(() => ['undo', 'redo'].map((n) => { const b = document.querySelector(`[data-toolbar] [data-act="${n}"]`); return b.title || b.getAttribute('data-bs-title') || ''; }));   // the tooltip engine keeps a button's words in data-bs-title and takes the title away
  ok(/^Undo[^:]*: Assistant: /.test((await titles())[0]), 'the toolbar Undo names the step and who made it', JSON.stringify(await titles()));
  await page.click('[data-toolbar] [data-act="undo"]'); await L.settled(); await page.waitForTimeout(500);
  await page.mouse.move(700, 400); await page.waitForTimeout(600);   // the tooltip of a hovered button takes its title away: read it with the pointer off the button
  ok(/^Undo[^:]*: MEP maker: /.test((await titles())[0]) && /^Redo[^:]*: Assistant: /.test((await titles())[1]), 'after one Undo: Undo names the add-on\'s step, Redo the assistant\'s', JSON.stringify(await titles()));
  await page.click('[data-toolbar] [data-act="redo"]'); await L.settled(); await page.waitForTimeout(500);
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'addons'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 1 && /^MEP maker: /.test(rows[0]), 'filter Add-ons: only the add-on\'s step', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'mine'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 2 && rows.every((x) => !/^(Assistant|MEP maker)/.test(x)), 'filter Mine: only yours (the wall and the new building\'s own)', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'assistants'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  rows = await list(); ok(rows.length === 1 && /^Assistant: /.test(rows[0]), 'filter Assistants: only the assistant\'s', JSON.stringify(rows));
  await inPage(() => { const s = document.querySelector('[data-change-filter]'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await L.shot('who-made-changes');
  // the assistant saves; the list is kept and every step can still be undone
  await inPage(() => { window.showSaveFilePicker = undefined; });   // a plain download: no system dialog in a test browser
  const st = () => inPage(async () => {
    const e = window.bimcraftRes.api.ed(), info = (await window.bimcraftControl.handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'app_info', arguments: {} } }, 'w')).result.structuredContent;
    return { n: e.changes.length, dirty: e.dirty, unsaved: info.unsaved, count: info.changes, save: document.querySelector('[data-save]')?.textContent.trim(), off: document.querySelector('[data-save]')?.disabled, undoOff: document.querySelector('[data-undo]').disabled, title: document.title };
  });
  let s0 = await st(); console.log('   before save:', JSON.stringify(s0));
  ok(s0.unsaved && s0.count === 4 && /\(4\)/.test(s0.save), 'before the save: 4 unsaved steps', JSON.stringify(s0));
  const dl = page.waitForEvent('download', { timeout: 60000 });
  const saved = await inPage(async () => (await window.bimcraftControl.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'model_save', arguments: {} } }, 'w')).result);
  const file = path.join(os.tmpdir(), 'mw531-' + process.pid + '.ifc'); await (await dl).saveAs(file);
  await L.settled(); await page.waitForTimeout(800);
  s0 = await st(); console.log('   after save:', JSON.stringify(s0), JSON.stringify(saved.structuredContent));
  ok(!saved.isError && saved.structuredContent.saved === true && /IFCWALL/.test(fs.readFileSync(file, 'latin1')), 'the assistant saved the model as a new IFC');
  ok(s0.n === 4 && !s0.dirty && !s0.unsaved && s0.count === 0 && !s0.undoOff && s0.off && !/\(/.test(s0.save), 'after the save: the list is kept, Undo is on, nothing unsaved, Save off', JSON.stringify(s0));
  ok((await list()).length === 4, 'Changes still lists the steps');
  await L.shot('who-made-saved');
  const press = async (act, n) => { for (let i = 0; i < n; i++) { await page.click(`[data-act="${act}"]`); await page.waitForTimeout(500); await L.settled(); } await page.waitForTimeout(500); };
  const wallsN = () => inPage(() => window.bimcraftPlan.state.data.walls.length);
  const w0 = await wallsN();
  await press('undo', 3);
  s0 = await st(); console.log('   after 3 undos:', JSON.stringify(s0), 'walls', w0, '->', await wallsN());
  ok(s0.n === 1 && s0.dirty && s0.unsaved && s0.count === 3 && /\(3\)/.test(s0.save) && !s0.off && (await wallsN()) === 0, 'Undo three times: the wall, the pump and the assistant\'s wall are gone, and the model is unsaved', JSON.stringify(s0));
  await L.shot('who-made-undone');
  await press('redo', 3);
  s0 = await st(); console.log('   after 3 redos:', JSON.stringify(s0));
  ok(s0.n === 4 && !s0.dirty && !s0.unsaved && s0.off && (await wallsN()) === w0, 'Redo three times: back to the saved state', JSON.stringify(s0));
  // the saved file, and an IFC made before this build, open with nothing unsaved and no steps
  const older = path.join(os.tmpdir(), 'mw531-older-' + process.pid + '.ifc'); fs.writeFileSync(older, fixtureIfc());
  for (const [f, what] of [[file, 'the saved file'], [older, 'an IFC made elsewhere']]) {
    const before = await inPage(() => { window.__mw531ed = window.bimcraftRes.api.ed(); return true; });
    await page.setInputFiles('[data-file]', f);
    await page.waitForFunction(() => { const e = window.bimcraftRes.api.ed(); return e && e !== window.__mw531ed; }, null, { timeout: 90000 });
    await page.waitForTimeout(2500); await L.settled();
    s0 = await st(); console.log('   opened', what, JSON.stringify(s0));
    ok(before && s0.n === 0 && !s0.dirty && !s0.unsaved && s0.off && s0.undoOff && (await list()).length === 1, what + ' opens with no steps and nothing unsaved', JSON.stringify(s0));
  }
  fs.rmSync(file, { force: true }); fs.rmSync(older, { force: true });
  // the lab's own rate limit (429) is the test machine's, not the build's: set those console lines aside and say how many
  const limited = L.problems.filter((p) => /status of 429/.test(p)).length;
  for (let i = L.problems.length - 1; i >= 0; i--) if (/status of 429/.test(L.problems[i])) L.problems.splice(i, 1);
  console.log('   429 rate-limit console lines set aside:', limited);
  failed += L.done();
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); await L.shot('who-made-stopped'); L.done(); failed++; } finally { await L.close(); }
process.exit(failed ? 1 : 0);

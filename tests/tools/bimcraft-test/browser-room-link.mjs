#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
// gpu-with: tools/bimcraft-test
/**
 * browser-room-link.mjs — MW.686 in the real /lab/bimcraft page: Draw a room with a ceiling; drag one wall out 1 m (floor and ceiling
 * follow, 16.00 m², one Undo); untick Keep linked for the ceiling and drag the wall back; save and open again; Make floor and ceiling.
 *   tools/gpu-remote/run.sh --session mw686 --lab -- tools/bimcraft-test/browser-room-link.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/mw686'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('bimcraft.model.units', 'm'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(300); };
const planDrag = async (a, b) => { const p = await at(...a), q = await at(...b); await page.mouse.move(...p, { steps: 2 }); await page.mouse.down(); await page.mouse.move(...q, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(300); await settled(); };
const tool = async (name) => { await page.evaluate((n) => document.querySelector('[data-mtool="' + n + '"]').click(), name); await settled(); };
/** Each room with what it holds, and the size of every floor's and ceiling's stored outline (read from the model in the page). */
const model = () => page.evaluate(async () => {
  const at = (f) => import('/assets/apps/bimcraft/dev/' + f);   // the lab's own build
  const [MS, MW, { ModelWriter }] = await Promise.all([at('model-slabs.js'), at('model-walls.js'), at('model-write.js')]);
  const ed = window.bimcraftLive.editor, w = new ModelWriter(ed.W, ed.api, ed.mid), D = MS.readDerived(w);
  const size = (x) => { const s = MW.storedShape(w, x.id).points, xs = s.map((q) => q[0]), ys = s.map((q) => q[1]); return Math.round(Math.max(...xs) - Math.min(...xs)) + 'x' + Math.round(Math.max(...ys) - Math.min(...ys)); };
  return { rooms: D.spaces.map((s) => ({ name: s.name, seed: s.seed, floorLink: s.floorLink, ceilingLink: s.ceilingLink })).sort((a, b) => a.name.localeCompare(b.name)),
    floors: D.floors.map((x) => ({ guid: x.guid, size: size(x), seed: x.seed })), ceilings: D.ceilings.map((x) => ({ guid: x.guid, size: size(x), seed: x.seed })) };
});
const props = () => page.evaluate(() => ({ area: document.querySelector('[data-mp-rarea]')?.textContent || '', vol: document.querySelector('[data-mp-rvol]')?.textContent || '',
  floor: document.querySelector('[data-mp-linkfloor]')?.textContent || '', ceiling: document.querySelector('[data-mp-linkceiling]')?.textContent || '',
  keepFloor: document.querySelector('[data-mp-keepfloor]')?.checked ?? null, keepCeiling: document.querySelector('[data-mp-keepceiling]')?.checked ?? null, make: document.querySelector('[data-mp-makelinked]')?.textContent || '' }));
/** Click in a room until Properties shows the room (a click on a floor there may come first). */
const pickRoom = async (x, y) => {
  await tool('select'); await page.keyboard.press('Escape');
  for (let i = 0; i < 4; i++) { await planClick(x + i * 40, y); if (await page.$('[data-mp-rarea]')) return true; }
  return false;
};
const dragWall = async (from, to) => { await tool('select'); await page.keyboard.press('Escape'); await planClick(1000, from); await planDrag([2000, from], [2000, to]); };
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(600); await settled(); };

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]');
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-levels]', '1');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  console.log('machine: ' + await machine(page));

  console.log('== 1. Draw a room with a ceiling, 4 x 3 m');
  if (!(await page.isVisible('[data-mtool="drawroom"]'))) await page.click('[data-space-tools] > summary');
  await page.click('[data-mtool="drawroom"]'); await settled();
  ok(await page.isVisible('[data-rd-ceiling]') && !(await page.isChecked('[data-rd-ceiling]')), 'the options row has a Ceiling tick, off to start');
  await page.check('[data-rd-ceiling]');
  await page.selectOption('[data-rd-type]', 'generic-100');
  await shot('1-options');
  await planDrag([0, 0], [4000, 3000]);
  let m = await model();
  ok(m.rooms.length === 1 && m.floors.length === 1 && m.ceilings.length === 1 && m.rooms[0].floorLink === m.floors[0].guid && m.rooms[0].ceilingLink === m.ceilings[0].guid, 'one room holding its floor and ceiling', m);
  ok(await pickRoom(2000, 1500), 'the room is picked');
  let p = await props();
  ok(/12[.,]00/.test(p.area) && p.keepFloor === true && p.keepCeiling === true && /linked to the room/.test(p.floor) && !p.make, 'Properties: 12.00 m², floor and ceiling, both Keep linked', p);
  await page.evaluate(() => document.querySelector('[data-mp-linkceiling]').scrollIntoView({ block: 'end' })); await page.waitForTimeout(200);
  await shot('2-room-props');

  console.log('== 2. drag one wall out 1 m');
  await dragWall(3050, 4050);
  m = await model();
  ok(m.floors[0].size === '4000x4000' && m.ceilings[0].size === '4000x4000', 'floor and ceiling outlines follow', m);
  await pickRoom(2000, 1500); p = await props();
  ok(/16[.,]00/.test(p.area), 'the room reads 16.00 m²', p);
  await shot('3-wall-out');
  await undo();
  m = await model();
  ok(m.floors[0].size === '4000x3000' && m.ceilings[0].size === '4000x3000', 'one Undo puts all back', m);
  await page.click('[data-act="redo"]'); await page.waitForTimeout(600); await settled();

  console.log('== 3. let the ceiling go, move the wall back');
  await pickRoom(2000, 1500);
  await page.click('[data-mp-keepceiling]'); await page.waitForTimeout(600); await settled();
  await pickRoom(2000, 1500); p = await props();
  ok(p.keepCeiling === false && /kept where it is/.test(p.ceiling) && p.keepFloor === true, 'Keep linked is off for the ceiling, on for the floor', p);
  await dragWall(4050, 3050);
  m = await model();
  ok(m.ceilings[0].size === '4000x4000' && m.floors[0].size === '4000x3000' && !m.rooms[0].ceilingLink, 'the ceiling stays, the floor follows', m);
  await pickRoom(2000, 1500); p = await props();
  ok(/12[.,]00/.test(p.area), 'the room reads 12.00 m² again', p);
  await shot('4-ceiling-stays');

  console.log('== 4. save, open again');
  const b64 = await page.evaluate(() => { const bytes = window.bimcraftLive.editor.save(); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); });
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached' });
  await page.setInputFiles('[data-file]', { name: 'mw686.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(b64, 'base64') });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor);
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(1500); await settled();
  const re = await model();
  ok(re.rooms[0].floorLink === m.rooms[0].floorLink && re.rooms[0].floorLink && !re.rooms[0].ceilingLink && re.ceilings[0].size === '4000x4000', 'the reopened file holds the links', re);
  await pickRoom(2000, 1500); p = await props();
  ok(p.keepFloor === true && p.keepCeiling === false, 'and Properties shows them', p);
  await shot('5-reopened');
  await page.click('[data-mp-keepceiling]'); await page.waitForTimeout(600); await settled();
  m = await model();
  ok(m.ceilings[0].size === '4000x3000' && m.rooms[0].ceilingLink, 'ticked again: the ceiling takes the room outline', m);

  console.log('== 5. Make floor and ceiling on a room that has neither');
  if (!(await page.isVisible('[data-mtool="drawroom"]'))) await page.click('[data-space-tools] > summary');
  await page.click('[data-mtool="drawroom"]'); await settled();
  await page.uncheck('[data-rd-floor]');
  await page.selectOption('[data-rd-type]', 'generic-100');
  await planDrag([4100, 0], [7100, 3000]);
  ok(await pickRoom(5600, 1500), 'the second room is picked');
  p = await props();
  ok(p.make === 'Make floor and ceiling' && /None/.test(p.floor) && /None/.test(p.ceiling), 'it has neither, and the button', p);
  await page.click('[data-mp-makelinked]'); await page.waitForTimeout(600); await settled();
  await pickRoom(5600, 1500); p = await props();
  m = await model();
  ok(p.keepFloor === true && p.keepCeiling === true && m.floors.length === 2 && m.ceilings.length === 2, 'both made and linked', { p, m });
  await shot('6-made');
  await undo();
  m = await model();
  ok(m.floors.length === 1 && m.ceilings.length === 1, 'one Undo takes both away', m);
} catch (e) {
  ok(false, 'the run stopped', String(e.message || e).slice(0, 600));
  await shot('error').catch(() => {});
}
ok(!problems.length, 'no console or page errors', problems.slice(0, 6));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

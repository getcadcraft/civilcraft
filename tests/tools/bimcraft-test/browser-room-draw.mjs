#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-room-draw.mjs — MW.265 in the real page, /lab, headless: Draw a room by dragging (4 x 3 m), one Undo; a second room against it;
 * Inside faces against Wall centers; Join rooms (with the question about a door); Finish walls round a room with a door, Flip, one Undo.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-room-draw.mjs [--shots <dir>]   as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimroomdraw'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const planDrag = async (a, b, name) => { const p = await at(...a), q = await at(...b); await page.mouse.move(...p, { steps: 2 }); await page.mouse.down(); await page.mouse.move(...q, { steps: 8 }); if (name) await shot(name); await page.mouse.up(); await settled(); };
const model = () => page.evaluate(() => { const s = window.bimcraftPlan.state, d = s.data; return {
  walls: d.walls.map((w) => ({ guid: w.guid, id: w.id, a: w.a, b: w.b, t: w.t })), floors: d.derived.floors.length, openings: d.openings.length,
  rooms: d.derived.spaces.map((x) => ({ name: x.name, seed: x.seed })).sort((a, b) => a.name.localeCompare(b.name)),
  areas: (s.loops?.rooms || []).map((r) => r.area).sort((a, b) => b - a) }; });
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const rooms = async (name) => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click('[data-space-tools] > summary'); await page.click(`[data-mtool="${name}"]`); await settled(); };
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Rooms'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== 1. Draw a room: drag 4 by 3 m');
  await rooms('drawroom');
  ok(await page.isVisible('[data-rd-mode]') && await page.$eval('[data-rd-mode]', (s) => s.value) === 'inside', 'the options row shows; sizes are to inside faces');
  await page.selectOption('[data-rd-type]', 'generic-100');
  await planDrag([0, 0], [4000, 3000], '1-dragging');
  let m = await model();
  ok(m.walls.length === 4 && m.floors === 1 && m.rooms.length === 1 && m.rooms[0].name === 'Room 1', 'four walls, a floor, Room 1', m);
  ok(near(m.areas[0], 12e6, 100), 'its area is 12 m² clear', m.areas);
  await shot('2-room1');
  await undo();
  m = await model();
  ok(!m.walls.length && !m.floors && !m.rooms.length, 'one Undo removes all of it', m);
  await page.click('[data-act="redo"]'); await page.waitForTimeout(400); await rebuilt(); await settled();

  console.log('== 2. a second room against the first');
  await rooms('drawroom');
  await planDrag([4100, 0], [7100, 3000]);
  m = await model();
  ok(m.walls.length === 7 && m.rooms.length === 2 && m.floors === 2, 'three new walls only; two rooms, two floors', { w: m.walls.length, r: m.rooms.length, f: m.floors });
  ok(m.walls.filter((w) => near(w.a[0], 4050) && near(w.b[0], 4050)).length === 1, 'the shared wall is one wall');
  ok(near(m.areas[0], 12e6, 100) && near(m.areas[1], 9e6, 100), 'both rooms have their areas (12 and 9 m²)', m.areas);
  await shot('3-two-rooms');

  console.log('== 3. Wall centers (two clicks, typed second corner)');
  await page.selectOption('[data-rd-mode]', 'center');
  await planClick(0, 4000);
  await page.fill('[data-model-typed]', '@4000,3000'); await page.press('[data-model-typed]', 'Enter'); await settled();
  m = await model();
  ok(m.rooms.length === 3 && m.areas.some((a) => near(a, 3900 * 2900, 5000)), 'to centers, 4000 x 3000 clears 3.9 x 2.9 m', m.areas);
  await undo();
  await page.selectOption('[data-rd-mode]', 'inside');

  console.log('== 4. Join rooms, with a door in the shared wall');
  await page.click('[data-mtool="door"]'); await settled();
  await planClick(4050, 1500); await settled();
  ok((await model()).openings === 1, 'a door in the shared wall');
  await rooms('joinrooms');
  await planClick(2000, 1500); await planClick(5600, 1500);
  await page.waitForSelector('dialog[data-delete-guard][open]');
  ok((await page.$$eval('dialog[data-delete-guard] p', (p) => p.length)) >= 3, 'the question lists the door');
  await shot('4-join-ask');
  await page.click('[data-delete-guard-yes]'); await page.waitForTimeout(400); await settled();
  m = await model();
  ok(m.walls.length === 6 && m.openings === 0 && m.rooms.length === 1 && m.floors === 1 && near(m.areas[0], 21.3e6, 1000), 'one room of 21.3 m², the shared wall and its door gone', m);
  await shot('5-joined');

  console.log('== 5. Finish walls on a room with a door');
  await undo();
  m = await model();
  ok(m.rooms.length === 2 && m.walls.length === 7, 'one Undo gives the two rooms back', { r: m.rooms.length, w: m.walls.length });
  await rooms('finishwalls');
  ok(await page.$eval('[data-rf-type]', (s) => s.value) === 'generic-100@25', 'the thin lining is offered first');
  await planClick(2000, 1500); await settled();
  m = await model();
  const lin = () => m.walls.filter((w) => near(w.t, 25));
  ok(lin().length === 4 && near(m.areas.find((a) => a > 10e6) ?? 0, 3950 * 2950, 100), 'a lining on every side inside the room', { n: lin().length, a: m.areas });
  await shot('6-linings');
  // pick the lining on the shared wall and flip it
  await page.click('[data-mtool="select"]'); await settled();
  const target = lin().find((w) => near(w.a[0], 3987.5) && near(w.b[0], 3987.5));
  { const [px, py] = await at(3987.5, 900); await page.mouse.move(px, py); for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); } }   // a 25 mm lining needs a closer look
  await shot('6b-linings-close');
  await planClick(3987.5, 700); await settled();
  ok(await page.isVisible('[data-mp-finflip]'), 'Properties of a finish wall has Flip', target);
  await shot('7-properties');
  await page.click('[data-mp-finflip]'); await page.waitForTimeout(400); await settled();
  m = await model();
  const moved = m.walls.find((w) => w.guid === target?.guid);
  ok(moved && near(moved.a[0], 4112.5) && near(moved.b[0], 4112.5), 'Flip moves it to the other face of its wall', moved);
  await shot('8-flipped');
  await page.click('[data-mp-finselect]'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => /4 finish walls picked/.test(document.body.innerText)), 'Select the room\'s finish walls picks all four');
  await undo(); await undo();
  m = await model();
  ok(m.walls.length === 7 && !lin().length && m.openings === 1, 'after undoing the flip, one Undo removes the linings', { w: m.walls.length });
} catch (e) {
  ok(false, 'the run stopped', String(e.message || e).slice(0, 600));
  await shot('error');
}
ok(!problems.length, 'no console or page errors', problems.slice(0, 6));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

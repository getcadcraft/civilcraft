#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1162: CadCraft's m3d/ copy of ModelCraft's kernel re-synced (tools/modelcraft-test/m3d-sync.mjs). On the lab page: the 3D tab opens, a typed
 *  rectangle is extruded by click + typed height, undo/redo work, no console errors. Also runs on the workstation.
 *  tools/gpu-remote/run.sh --session f2-1162 --lab --timeout 600 -- tools/cadcraft-test/browser-fx1162-m3d.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' - ' + x : '')); } };
fs.mkdirSync('tmp/shots/fx1162', { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 from ' + r.url()); });
const ws = (f, a) => page.evaluate(f, a);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(120); };
const solids = () => ws(() => { const m = window.cadcraft.doc.model3d; return [...m.root.insts.values()].map((i) => { const b = m.bbox(m.def(i.def), i.m); return { max: b.max.map((x) => x / m.k) }; }); });
try {
  await page.goto(BASE + '/lab/cadcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 90000 });
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log(await machine(page));
  await typeCmd('REC'); await typeCmd('0,0'); await typeCmd('@1000,600');
  await typeCmd('ZOOM'); await typeCmd('E');
  await page.click('[data-tabs] [role="tab"]:has-text("3D")');
  await page.waitForFunction(() => window.cadcraft.host.ws3d?.active === true, null, { timeout: 30000 });
  await page.waitForTimeout(400);
  ok(await page.getAttribute('[data-tabs] [role="tab"]:has-text("3D")', 'aria-selected') === 'true', 'the 3D tab opens on the re-synced kernel');
  await page.click('[aria-label="3D"] [data-cmd="EXTRUDE"]');
  const p = await ws(() => { const w = window.cadcraft.host.ws3d, k = w.k, r = document.querySelector('.cc-3d-over').getBoundingClientRect(); const q = w.cam.project([500 * k, 300 * k, 0]); return { x: r.left + q[0], y: r.top + q[1] }; });
  await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(150);
  await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  await page.keyboard.type('400'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  let s = await solids();
  ok(s.length === 1 && Math.abs(s[0].max[2] - 400) < 1e-6 && Math.abs(s[0].max[0] - 1000) < 1e-6, 'a click inside the rectangle and 400 extrudes a 1000 x 600 x 400 solid', JSON.stringify(s));
  await page.screenshot({ path: 'tmp/shots/fx1162/extruded.png' });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  ok((await solids()).length === 0, 'Ctrl+Z takes the solid away');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(200);
  ok((await solids()).length === 1, 'Ctrl+Y brings it back');
  const j = await ws(() => JSON.stringify(window.cadcraft.doc.model3d.toJSON()));
  ok(j.length > 50, 'the 3D model writes to JSON');
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

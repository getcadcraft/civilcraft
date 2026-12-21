#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// MW.1197: SuperCad Studio's page (/lab/supercadstudio) still starts its CadCraft panel (no ?embed= there: no listener, no reduced bars), and its ?embed=1 frames are as before.
import { start, ok, finish } from './msg1206-harness.mjs';
const H = await start('mw1197s', 'embed-studio');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const T = await H.open({ lunits: 0 });
  const studio = await T.ctx.newPage();
  const errs = []; studio.on('pageerror', (e) => errs.push(e.message));
  await studio.goto('https://getcadcraft.com/lab/supercadstudio', { waitUntil: 'load' });
  await studio.waitForFunction(() => window.superWindow && window.superWindow.ready, null, { timeout: 60000 }).catch(() => {});
  await wait(4000);
  // open the CadCraft panel the way the page does for a person: bring the 2D view to the front
  await studio.evaluate(() => { const sw = window.superWindow; if (sw && sw.M) { sw.M.showPanel(sw.state, 'cad'); sw.M.setActiveTab(sw.state, 'cad'); sw.render(); } }).catch(() => {});
  await studio.waitForFunction(() => { const p = document.querySelector('[data-panel="cad"]'); return !!window.cadcraft?.commands && !!p && p.getBoundingClientRect().width > 200; }, null, { timeout: 60000 }).catch(() => {});
  await wait(3000);
  const info = await studio.evaluate(() => ({
    title: document.title, cadcraft: !!window.cadcraft?.commands, embedBar: !!document.querySelector('.cc-embed-bar'), embedLook: document.body.classList.contains('embed-look'),
    panels: [...document.querySelectorAll('[data-panel]')].map((e) => e.dataset.panel + ':' + (e.dataset.mount || '')).slice(0, 12), frames: [...document.querySelectorAll('iframe')].map((f) => f.src.replace(location.origin, '')),
    cc: !!document.querySelector('.cc-tools'), body: document.body.className.slice(0, 120) }));
  console.log('   ' + JSON.stringify(info));
  const frames = studio.frames().map((f) => f.url().replace('https://getcadcraft.com', ''));
  console.log('   frames: ' + JSON.stringify(frames));
  ok(!info.embedBar && !info.embedLook, 'no reduced view and no embed bar in Studio');
  ok(info.cadcraft || frames.some((u) => /\/lab\/cadcraft/.test(u)), 'a CadCraft panel started in Studio (page or frame)', JSON.stringify(info));
  for (const f of studio.frames()) if (/embed=1/.test(f.url())) ok(await f.evaluate(() => document.body.classList.contains('app-embedded') && !document.getElementById('cc-embed')).catch(() => false), 'embed=1 frame as before: ' + f.url());
  ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));
} finally { await H.done(); }
finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-entity-info-fx1104.mjs: FX.1104, Entity info of a large component with a modifier stack, headless Chromium at /lab/modelcraft:
 * the Modifiers stack comes before the (empty) User text box and its first modifier is in view without scrolling the panel.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-entity-info-fx1104.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
await page.selectOption('[data-units]', 'm');
const a = await ev(() => window.__box([0, 0, 0], [30, 20, 40], 'component'));
await frame();
await ev((a) => { window.modelcraft.host.setSel([{ t: 'i', id: a }]); document.querySelector('.mc-tools [data-act="extents"]').click(); }, a);
await frame(); await frame();
await page.waitForSelector('.mc-mods [data-mod-add]', { timeout: 10000 });
await page.selectOption('.mc-mods [data-mod-add]', 'array'); await frame();
await page.selectOption('.mc-mods [data-mod-add]', 'scale'); await frame(); await frame();
const r = await ev(() => {
  const mods = document.querySelector('.mc-mods'), ut = document.querySelector('[data-user-text]');
  const first = mods.querySelector('[data-mod-add]');
  const vp = document.querySelector('[data-info]').closest('[data-panel], aside') || document.body;
  return { order: !!(mods.compareDocumentPosition(ut) & Node.DOCUMENT_POSITION_FOLLOWING), top: mods.getBoundingClientRect().top, addTop: first.getBoundingClientRect().top, vh: innerHeight };
});
console.log('  ' + JSON.stringify(r));
ok(r.order, 'the Modifiers stack comes before the User text box');
ok(r.top < 600, 'the Modifiers stack starts in view without scrolling (top ' + Math.round(r.top) + ' px of ' + r.vh + ')');
await shot('1104-entity-info');
await finish('entity-info-fx1104');

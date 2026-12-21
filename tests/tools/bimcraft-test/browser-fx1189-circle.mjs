#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1189-circle.mjs: FX.1189 finding 2 in the real /lab page: Wall, Shape "Circle" must leave the tool options bar with its controls (not blank).
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1189-circle.mjs --shots tmp/f1shots
 */
import { openLab } from './bk-page.mjs';
const L = await openLab({ tag: 'fx1189', units: 'mm' });
const { page, ok, inPage } = L;
let code = 1;
const row = () => inPage(() => { const r = document.querySelector('[data-mopts="wall"]'); if (!r) return { there: false };
  const b = r.getBoundingClientRect(); const vis = [...r.querySelectorAll('input, select, button')].filter((n) => { const q = n.getBoundingClientRect(); const s = getComputedStyle(n); return q.width > 0 && q.height > 0 && s.visibility !== 'hidden' && !n.closest('[hidden]'); });
  return { there: true, hidden: r.hidden, w: Math.round(b.width), h: Math.round(b.height), controls: vis.length, text: vis.map((n) => n.getAttribute('aria-label') || n.textContent.trim()).slice(0, 12) }; });
try {
  await L.newBuilding({ name: 'Circle', levels: 1, height: '3000 mm' });
  await page.waitForTimeout(1000);
  await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click());
  await L.tool('wall'); await page.waitForTimeout(600);
  const straight = await row(); console.log('  straight: ' + JSON.stringify(straight));
  await L.shot('wall-straight');
  await page.selectOption('[data-model-wallshape]', 'circle'); await page.waitForTimeout(800);
  const circle = await row(); console.log('  circle:   ' + JSON.stringify(circle));
  await L.shot('wall-circle');
  ok(circle.there && !circle.hidden && circle.h > 10 && circle.controls >= 2, 'Wall, Shape Circle: the options bar is not blank (' + circle.controls + ' controls)');
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-1213b.mjs — SCRIPT (s-2849) in the CadCraft lab page, classic and PRO-cad1: the Run script… control is there,
 * the file picker takes a .scr, the drawing gets what the script draws, it is ONE undo step, and a dropped .scr runs too.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-script-1213b.mjs     (root)
 */
import fs from 'node:fs';
import path from 'node:path';
import { start, ok, finish, REPO } from './msg1209-harness.mjs';
const SCR = path.join(REPO, 'tmp/msg1213b/lead/scr/box.scr');
const lab = await start('scr1213', 'script');
const count = (cc) => cc(() => { const k = {}; for (const e of window.cadcraft.doc.entities.values()) k[e.type] = (k[e.type] || 0) + 1; return k; });
for (const layout of ['classic', 'pro-cad1']) {
  console.log('\n######## ' + layout);
  const s = await lab.open({ url: '/lab/cadcraft' + (layout === 'pro-cad1' ? '?workspace=pro-cad1' : '') });
  const { page, cc } = s;
  // where is Run script…? every control a person could click for it
  const where = await cc(() => [...document.querySelectorAll('button, [role="menuitem"], a')].filter((b) => b.dataset.cmd === 'SCRIPT' || /tools\.script/.test(Object.values(b.dataset).join(' ')) || /Run script/.test(b.textContent || b.getAttribute('aria-label') || '')).map((b) => ({ text: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 40), visible: !!b.offsetParent, cmd: b.dataset.cmd || '', data: Object.entries(b.dataset).map(([k, v]) => k + '=' + v).join(' ').slice(0, 80) })));
  console.log('  controls:', JSON.stringify(where));
  ok(where.length > 0, 'a Run script… control exists in this layout');
  const before = await cc(() => window.cadcraft.doc.undoStack.length);
  let chooser;
  for (const name of (await page.locator('[role="tab"]:visible').allTextContents()).map((x) => x.trim()).filter(Boolean)) {   // the tab that carries it (PRO: Manage; classic: Model)
    if (await page.locator('button:visible', { hasText: /Run script/ }).count()) break;
    await page.getByRole('tab', { name, exact: true }).first().click().catch(() => {}); await page.waitForTimeout(250);
  }
  const vis = page.locator('button:visible, [role="menuitem"]:visible', { hasText: /Run script/ }).first();
  if (await vis.count()) [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), vis.click()]);
  else { ok(layout === 'classic', 'Run script… is on screen in this layout (classic: it is in View › More beside Load application; typed SCRIPT here)'); [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), s.typeCmd('SCRIPT')]); }
  if (layout !== 'classic') ok(await vis.count() > 0, 'Run script… is on screen and was clicked');
  ok(/\.scr/.test(chooser.element ? await chooser.element().getAttribute('accept') : ''), 'the picker asks for .scr files');
  await chooser.setFiles(SCR);
  await page.waitForFunction(() => window.cadcraft.doc.entities.size >= 3, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(600);
  const k = await count(cc);
  ok(k.poly === 1 && k.circle === 1 && k.line === 1, 'the script drew a rectangle, a circle and a line: ' + JSON.stringify(k));
  const u = await cc(() => ({ n: window.cadcraft.doc.undoStack.length, label: window.cadcraft.doc.undoStack[window.cadcraft.doc.undoStack.length - 1]?.label }));
  ok(u.n === before + 1 && /^SCRIPT box\.scr/.test(u.label || ''), 'ONE undo step: ' + JSON.stringify(u));
  ok(/SCRIPT box\.scr: done/.test(await s.history()), 'the command line says it is done');
  await s.shot(layout + '-1-ran');
  await s.key('Control+z'); await page.waitForTimeout(400);
  ok(await cc(() => window.cadcraft.doc.entities.size === 0), 'Ctrl+Z takes the whole script back');
  // a .scr dropped on the drawing
  const b64 = fs.readFileSync(SCR).toString('base64');
  await cc(async (b) => { const bin = Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)); const dt = new DataTransfer(); dt.items.add(new File([bin], 'box.scr', { type: 'text/plain' })); const t = document.querySelector('[data-over]'); for (const type of ['dragenter', 'dragover', 'drop']) t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt })); }, b64);
  await page.waitForFunction(() => window.cadcraft.doc.entities.size >= 3, null, { timeout: 20000 }).catch(() => {});
  ok(JSON.stringify(await count(cc)) === JSON.stringify(k), 'a .scr dropped on the drawing runs too: ' + JSON.stringify(await count(cc)));
  await s.shot(layout + '-2-dropped');
  await s.ctx.close();
}
await lab.done();


finish();

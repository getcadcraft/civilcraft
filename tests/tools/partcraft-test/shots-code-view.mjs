#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shots-code-view.mjs — MW.936 tutorial pictures for partcraft/code-view-walkthrough, from /lab/partcraft in the PRO-cad1 Ribbon
 * layout, on the sample part. Writes PNGs to tmp/shots/partcraft-code-view-tutorial/; convert to WebP into assets/help/img/partcraft/.
 *   tools/gpu-remote/run.sh --session mw936doc --lab -- tools/partcraft-test/shots-code-view.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-code-view-tutorial');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await quietInit(ctx);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'pro-cad1'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async (ms = 500) => { await pc(() => window.partcraft.built()); await page.waitForTimeout(ms); };
const TA = '[data-code-panel] textarea';

// an orange ring round a control or line, with the step's numbered disc on its corner
async function shot(n, loc) {
  // the same stretch of text in every picture from step 2 on: the line above the Extrude1 block at the top
  if (n > 1) await pc((s) => { const ta = document.querySelector(s), lines = ta.value.split('\n'), at = lines.findIndex((l) => l.startsWith('extrude Extrude1')); ta.scrollTop = Math.max(0, at - 2) * (parseFloat(getComputedStyle(ta).lineHeight) || 20); ta.dispatchEvent(new Event('scroll')); }, TA);
  await lift(); await page.waitForTimeout(500);
  const b = await loc.first().boundingBox();
  await pc(({ b, n }) => {
    const add = (css, text) => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; if (text) d.textContent = text; document.body.appendChild(d); };
    add(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px`);
    add(`width:46px;height:46px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial,sans-serif;text-align:center;left:${Math.max(4, b.x - 50)}px;top:${Math.max(4, b.y - 26)}px`, String(n));
  }, { b, n });
  await page.screenshot({ path: path.join(OUT, n + '.png') });
  await pc(() => document.querySelectorAll('[data-hw-ring]').forEach((x) => x.remove()));
  console.log('shot ' + n + ' · ' + await page.textContent('[data-code-note]').catch(() => ''));
}
const retype = async (after, find, put) => {
  await page.focus(TA);
  await pc(([sel, after, find]) => { const ta = document.querySelector(sel); const a = ta.value.indexOf(after), i = ta.value.indexOf(find, a); ta.setSelectionRange(i, i + find.length); }, [TA, after, find]);
  await page.keyboard.type(put);
};

await page.goto(BASE + '/lab/partcraft?shot=1&workspace=pro-cad1', { waitUntil: 'load' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await settle(1500);
console.log('machine: ' + await machine(page));
await page.click('[data-hint-sample]'); await settle(2000);
await page.getByText('View', { exact: true }).first().click(); await settle(600);
const code = page.locator('button:visible', { hasText: /^\s*Code( view)?\s*$/ }).first();
console.log('button label: ' + JSON.stringify(await code.textContent()));
await code.click(); await settle(600);
await pc((s) => { document.querySelector(s).spellcheck = false; }, TA);   // no browser spelling marks in the pictures
// the panel is at the bottom (its default): draw the part in the strip above it, so the picture shows the drawing
const lift = () => pc(() => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(); const k = 0.55; v.camera.setViewOffset(r.width * k, r.height * k, (r.width * k - r.width) / 2, r.height * k / 2 - r.height * 0.27, r.width, r.height); v.camera.updateProjectionMatrix(); v.render?.(); v.requestRender?.(); v.invalidate?.(); });
await pc(() => window.partcraft.view.fit()); await settle(900); await lift(); await settle(900);
console.log(await page.inputValue(TA));
await page.waitForFunction(() => !/Starting up/.test(document.body.innerText), null, { timeout: 60000 }); await page.waitForTimeout(1500);
await shot(1, code);

// 2: depth changed with the mouse
await page.locator('.pc-node', { hasText: 'Extrude1' }).first().click(); await settle();
await page.getByRole('tab', { name: 'Properties' }).click().catch(() => {});
const boxes = page.locator('[data-props] input').filter({ visible: true });
let depth = null;
for (let i = 0; i < await boxes.count(); i++) if (Number.parseFloat(await boxes.nth(i).inputValue()) === 25) { depth = boxes.nth(i); break; }
if (!depth) throw new Error('no depth box');
await depth.click(); await depth.fill('30'); await depth.press('Enter'); await settle(900);
await shot(2, page.locator('[data-code-panel] .cs-line.is-new'));

// 3: depth typed in the text
await retype('extrude Extrude1', '30', '40'); await page.waitForTimeout(1800); await settle(900);
await shot(3, page.locator('[data-code-panel] .cs-line', { hasText: /^\s*depth 40\s*$/ }));

// 4: a comment above the step
await page.focus(TA);
await pc((sel) => { const ta = document.querySelector(sel); const i = ta.value.indexOf('extrude Extrude1'); ta.setSelectionRange(i, i); }, TA);
await page.keyboard.type('# the upright, do not thin'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
await page.waitForTimeout(1800); await settle(900);
await shot(4, page.locator('[data-code-panel] .cs-line', { hasText: 'the upright' }));

// 5: a mistake
await retype('extrude Extrude1', '40', 'banana('); await page.waitForTimeout(1800); await settle(900);
await shot(5, page.locator('[data-code-note]'));
await browser.close();

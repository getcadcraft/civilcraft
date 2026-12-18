#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shots-script-components.mjs — pictures of the tutorial partcraft/script-components (MW.933), from /lab/partcraft in PRO-cad1 Ribbon.
 * Also checks what the tutorial says: the folders, an input changed in Properties, a parameter, the Code view.
 *   tools/gpu-remote/run.sh --session mw933doc --lab -- tools/partcraft-test/shots-script-components.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const ring = (r) => '  circle outer c ' + r + '\n  circle inner c bore / 2\n';
const DECK = [
  'pcscript 1', 'part "Mounting deck"', 'param front = 8', '',
  'sketch Plate', '  on top', '  point a 0, 0', '  point b 96, 0', '  point c 96, 64', '  point d 0, 64',
  '  line l1 a b', '  line l2 b c', '  line l3 c d', '  line l4 d a', 'extrude Deck', '  sketch Plate', '  depth 4', '',
  'component Standoff(height = 10 in 4..40, bore = 3.4, flange = yes)',
  'sketch Foot', '  on top', '  point c 0, 0', ring(7) + 'extrude Flange', '  sketch Foot', '  depth 2', '  buildWhen "flange"',
  'sketch Ring', '  on top', '  point c 0, 0', ring(4) + 'extrude Body', '  sketch Ring', '  depth = height', 'end', '',
  'component Row(height = 10 in 4..40, spread = 30)',
  'use Standoff(height = height) at (0, 0, 0)', 'use Standoff(height = height) at (spread, 0, 0)', 'use Standoff(height = height) at (spread * 2, 0, 0)', 'end', '',
  'use Row(height = front) at (18, 4, -14) as Front',
  'use Row(height = 20) at (18, 4, -50) as Back',
  'use Standoff(height = 30, flange = no) at (48, 4, -32) as Mast', '',
].join('\n');

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-components-doc');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'mounting-deck.pcscript'), DECK);
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await quietInit(ctx);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
const built = async () => { await page.evaluate(() => window.partcraft.built()); await page.waitForTimeout(700); };
const state = () => page.evaluate(() => {
  const { part, regen } = window.partcraft;
  return { folders: (part.folders || []).map((f) => f.name + (f.use ? ' ' + JSON.stringify(f.use.args) : '')), depths: part.features.filter((f) => f.type === 'extrude').map((f) => f.depth).join(),
    bad: [...regen.results.values()].filter((r) => r.status !== 'ok').map((r) => r.message || r.status) };
});
const mark = async (loc, n, right = false) => {
  const b = await loc.first().boundingBox();
  if (!b) throw new Error('nothing to ring for step ' + n);
  await page.evaluate(({ b, n, right }) => {
    const d = document.createElement('div'); d.dataset.hwRing = '';
    d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px #fff;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px`;
    const c = document.createElement('div'); c.dataset.hwRing = ''; c.textContent = n;
    c.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;width:46px;height:46px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial;text-align:center;left:${right ? b.x + b.width + 6 : Math.max(4, b.x - 50)}px;top:${Math.max(4, b.y - 26)}px`;
    document.body.append(d, c);
  }, { b, n, right });
};
const shot = async (n) => {
  await page.evaluate(() => { for (const e of document.querySelectorAll('body *')) if (e.textContent.trim() === 'Staff' && ['BUTTON', 'A'].includes(e.tagName)) e.style.visibility = 'hidden'; });
  await page.screenshot({ path: path.join(OUT, `script-components-${n}.png`) });
  await page.evaluate(() => document.querySelectorAll('[data-hw-ring]').forEach((e) => e.remove()));
};
const tab = (name) => page.locator(':is(button, [role="tab"]):visible').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();
const openTab = async (id, name) => { try { await page.click(id, { timeout: 4000 }); } catch { await tab(name).click(); } await page.waitForTimeout(500); };
const fit = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Escape'); await page.waitForTimeout(300); };
const step = async (label, fn) => { try { await fn(); console.log('ok   ' + label); } catch (e) { console.log('FAIL ' + label + ': ' + e.message.split('\n')[0]); await page.screenshot({ path: path.join(OUT, 'fail-' + label.replace(/\W+/g, '-') + '.png') }); } };

await page.goto(BASE + '/lab/partcraft?workspace=pro-cad1', { waitUntil: 'load' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await built();
console.log('machine: ' + await machine(page));
await page.getByText('No thanks', { exact: true }).click({ timeout: 2000 }).catch(() => {});
await step('open', async () => {
  await openTab('#pc-tab-params', 'Parameters');
  await page.setInputFiles('[data-script-file]', path.join(OUT, 'mounting-deck.pcscript'));
  await page.waitForTimeout(900);
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary')) await b.click();
  await built(); await fit();
  console.log(JSON.stringify(await state()));
  const open = page.locator('[data-script-save]:visible').first();
  await open.scrollIntoViewIfNeeded({ timeout: 8000 }); await page.waitForTimeout(300);
  await mark(page.locator('button:visible', { hasText: 'Open script' }), 1, true);
  await shot(1);
});
await step('history', async () => {
  console.log(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.pc-folder, [data-folder]')].map((e) => [e.className, e.dataset.folder, e.getClientRects().length, Math.round(e.getBoundingClientRect().top), e.closest('[hidden]')?.className ?? null]))));
  // give the tree the room: the panel over it is dragged shorter by its own scrolling
  await page.locator('.pc-node.pc-folder[data-folder="d2"]:visible').first().scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.locator('.pc-node.pc-folder[data-folder="d2"]:visible').first().click({ timeout: 5000 }); await page.waitForTimeout(600);
  if (!await page.locator('[data-comp-input="height"]').isVisible()) await tab('Properties').click();
  await page.waitForTimeout(500);
  await mark(page.locator('.pc-node.pc-folder[data-folder="d2"]'), 2);
  await shot(2);
});
await step('input', async () => {
  await page.fill('[data-comp-input="height"]', '28'); await page.press('[data-comp-input="height"]', 'Tab'); await built();
  console.log(JSON.stringify(await state()));
  // how long a rebuild takes after an input changes, a few times over
  for (const v of ['22', '28', '36', '28']) {
    const t0 = Date.now();
    await page.fill('[data-comp-input="height"]', v); await page.press('[data-comp-input="height"]', 'Tab'); await page.evaluate(() => window.partcraft.built());
    const wall = Date.now() - t0; await page.waitForTimeout(500);
    console.log('height ' + v + ': ' + wall + ' ms wall; ' + await page.locator('text=/Rebuilt in/').first().textContent());
  }
  await mark(page.locator('[data-comp-input="height"]'), 3, true);
  await shot(3);
});
await step('parameter', async () => {
  await openTab('#pc-tab-params', 'Parameters');
  await page.getByText('Global parameters drive', { exact: false }).first().scrollIntoViewIfNeeded().catch(() => {});
  const inputs = page.locator('input:visible');
  let box = null;
  for (let i = 0; i < await inputs.count(); i++) if (await inputs.nth(i).inputValue() === '8') { box = inputs.nth(i); break; }
  if (!box) throw new Error('no parameter box holding 8');
  await box.evaluate((e) => e.setAttribute('data-doc-param', ''));
  await box.fill('16'); await box.press('Tab'); await built();
  console.log(JSON.stringify(await state()));
  await mark(page.locator('[data-doc-param], input[value="16"]:visible'), 4, true).catch(() => {});
  await shot(4);
});
await step('code view', async () => {
  await tab('View').click(); await page.waitForTimeout(500);
  await page.locator('button:visible').filter({ hasText: /^\s*Code( view)?\s*$/ }).first().click({ timeout: 8000 });
  await page.waitForTimeout(900);
  const area = page.locator('textarea:visible').first();
  const text = await area.inputValue();
  console.log('--- code view text ---\n' + text.split('\n').filter((l) => /^(component|use|end|param)/.test(l)).join('\n'));
  await area.fill(text.replace('circle outer c 7', 'circle outer c 6'));
  await area.press('Control+Enter'); await page.waitForTimeout(1500); await built();
  console.log('definition edited: ' + await page.evaluate(() => (window.partcraft.part.components || []).map((c) => /outer c (\d)/.exec(c.text)?.[1]).join() + ' | radii ' + window.partcraft.part.features.filter((f) => f.name.endsWith('.Foot')).map((f) => f.sketch.entities.filter((e) => e.type === 'circle').map((e) => e.r).join('/')).join(' ')));
  console.log('status: ' + await page.textContent('[data-status]'));
  await area.evaluate((e) => { const i = e.value.split('\n').findIndex((l) => l.startsWith('component Standoff')); e.scrollTop = Math.max(0, i - 1) * parseFloat(getComputedStyle(e).lineHeight); });
  await page.waitForTimeout(400);
  await mark(page.locator('button:visible').filter({ hasText: /^\s*Code view\s*$/ }), 5, true);
  await shot(5);
});
console.log('errors: ' + (problems.join(' | ') || 'none'));
await browser.close();

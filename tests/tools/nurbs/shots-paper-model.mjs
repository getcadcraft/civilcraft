#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shots-paper-model.mjs — the steps and pictures of the PartCraft tutorial "paper-model" (MW.945), done in the lab as a reader does them.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw945doc --lab -- tools/nurbs/shots-paper-model.mjs
 * PNGs land in tmp/shots/paper-model/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/paper-model');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; try { for (const k of ['cadcraft.tour', 'cc-newhere']) localStorage.setItem(k, 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* private */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot ' + n); };
const unring = () => page.evaluate(() => document.querySelectorAll('[data-hw-ring]').forEach((e) => e.remove()));
// the ring and the numbered disc, as the other tutorial pictures have them; inside an open dialog so they sit above it
const ring = (loc, n, anchor = 'tl', pad = 4) => loc.first().evaluate((el, [n, anchor, pad]) => {
  const r = el.getBoundingClientRect(), host = el.closest('dialog[open]') || document.body;
  const add = (css, text) => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;margin:0;' + css; if (text) d.textContent = text; host.appendChild(d); };
  add(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);box-sizing:border-box;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px`);
  add(`width:38px;height:38px;box-sizing:border-box;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;font:700 21px/32px Arial,sans-serif;text-align:center;left:${Math.max(2, (anchor[1] === 'r' ? r.right + pad : r.left - pad) - 19)}px;top:${Math.max(2, (anchor[0] === 'b' ? r.bottom + pad : r.top - pad) - 19)}px`, String(n));
}, [n, anchor, pad]);
const step = async (name, fn) => { try { await fn(); console.log('ok ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 4).join(' | ')); await shot('fail-' + name); throw e; } };
try {
  await page.goto(BASE + '/lab/partcraft?shot=1&workspace=pro-cad1&space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText);
  await page.waitForTimeout(2500);
  for (const x of await page.locator('[data-hint-close]:visible').all()) await x.click().catch(() => {});
  await shot('a-start');
  console.log('tabs: ' + JSON.stringify(await page.locator('.ws-ribbon-tabs [role=tab]').allInnerTexts()));
  console.log('cone buttons: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('button,[role=menuitem],option')].filter((e) => /^(Cone|More|Surfaces|Unfold body|Ready shapes)$/.test(e.textContent.trim())).map((e) => ({ t: e.textContent.trim(), tag: e.tagName, vis: !!e.getBoundingClientRect().width, at: [Math.round(e.getBoundingClientRect().x), Math.round(e.getBoundingClientRect().y)], data: JSON.stringify({ ...e.dataset }) })))));
  const cone = page.getByRole('button', { name: 'Pyramid', exact: true }).locator('visible=true');
  await step('cone', async () => { await cone.first().click(); await page.waitForTimeout(2000); });
  const field = (label) => page.locator(`xpath=//*[normalize-space(text())="${label}"]/following::input[1]`).locator('visible=true').first();
  await step('sizes', async () => {
    console.log('fields: ' + await page.evaluate(() => [...document.querySelectorAll('label')].filter((l) => l.getBoundingClientRect().width).map((l) => l.textContent.trim().slice(0, 50)).join(' | ')));
    for (const [l, v] of [['Diameter across corners (mm)', '60'], ['Height (mm)', '50']]) { await field(l).fill(v); await field(l).press('Enter'); await page.waitForTimeout(900); }
    await page.getByRole('button', { name: 'Fit', exact: true }).locator('visible=true').first().click().catch(() => console.log('no Fit button'));
    await page.waitForTimeout(1200);
  });
  await ring(field('Diameter across corners (mm)'), 1, 'tr'); await ring(field('Height (mm)'), 1, 'br'); await shot('1'); await unring();
  await shot('b-before-surfaces');
  console.log('workspace select: ' + await page.evaluate(() => { const s = document.querySelector('[data-workspace]'); const r = s.getBoundingClientRect(); return JSON.stringify({ w: r.width, x: r.x, y: r.y, o: [...s.options].map((o) => o.value) }); }));
  await step('surfaces', async () => {
    await page.locator('.ws-ribbon-tabs').getByRole('tab', { name: 'Studies' }).click(); await page.waitForTimeout(600);
    await page.getByRole('button', { name: /^Surfaces\s*workspace$/ }).locator('visible=true').first().click();
    await page.waitForSelector('[data-nurbs-unfold]'); await page.waitForTimeout(1500);
  });
  await page.locator('[data-nurbs-unfold]').first().scrollIntoViewIfNeeded();
  await ring(page.locator('[data-nurbs-unfold]'), 2, 'bl'); await shot('2'); await unring();
  await step('unfold', async () => { await page.locator('[data-nurbs-unfold]').first().click(); await page.waitForSelector('dialog[data-unfold][open]'); await page.waitForTimeout(800); });
  console.log('report: ' + await page.textContent('[data-unfold-report]'));
  const net = async (n) => { await page.locator('dialog[data-unfold]').screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot ' + n); };
  await ring(page.locator('[data-unfold-preview]'), 3, 'tl', 0); await net('3'); await unring();
  await step('cut', async () => {
    const at = await page.evaluate(() => { const l = document.querySelector('[data-unfold-edge][data-state="fold"]'); return l.dataset.unfoldEdge; });
    await page.locator(`[data-unfold-edge="${at}"]`).first().click({ force: true }); await page.waitForTimeout(700);
    console.log('after cut: ' + await page.textContent('[data-unfold-report]') + ' / ' + await page.textContent('[data-unfold-told]'));
    await ring(page.locator(`[data-unfold-edge="${at}"]`), 4, 'tl', 6); await net('4'); await unring();
    await page.locator('[data-unfold-reset]').click(); await page.waitForTimeout(500);
    console.log('after reset: ' + await page.textContent('[data-unfold-report]'));
  });
  await page.selectOption('[data-unfold-paper]', 'A4');
  await ring(page.locator('[data-unfold-save="pdf"]'), 5, 'tr'); await net('5'); await unring();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-unfold-save="pdf"]')]);
  const pdf = fs.readFileSync(await dl.path(), 'latin1');
  console.log('saved ' + dl.suggestedFilename() + ' pages ' + (pdf.match(/\/Type \/Page /g) || []).length + ' — ' + await page.textContent('[data-unfold-told]'));
} catch (e) { console.log('threw ' + e.message.split('\n')[0]); process.exitCode = 1; }
await browser.close();

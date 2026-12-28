#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gh-d2.mjs — GitHub detailcraft#32, #33, #46 in the real lab app: a part drawing issued with a revision letter, a stock length for some
 * profiles on the cut list, and drawings and lists in feet and inches with weights in pounds. No console errors.
 *
 *   tools/gpu-remote/run.sh --session gh-d2 --lab -- tools/detailcraft-test/browser-gh-d2.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

fs.mkdirSync('tmp/gh-d2', { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: `tmp/gh-d2/${n}.png` });
const text = (sel) => page.locator(sel).first().innerText();
// the report panel's tab, opened by script (a folded panel would swallow a click)
const tab = (name) => page.evaluate((n) => document.querySelector(`.dc-tabs [data-tab="${n}"]`).click(), name);
const rep = () => page.evaluate(() => document.querySelector('#dc-rep, [data-rep]')?.textContent || '');
const openShop = () => page.evaluate(() => document.querySelector('[data-act="shop"]').click());
const units = (v) => page.evaluate((u) => { const s = document.querySelector('[data-app-settings] [name="dcSheetUnits"]'); s.value = u; s.dispatchEvent(new Event('change', { bubbles: true })); }, v);

try {
  await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.detailcraft?.model, null, { timeout: 30000 });
  await page.evaluate(() => window.detailcraft.model.change('gh', (tx) => {
    const c = tx.addMember({ type: 'column', profile: 'W12x65', material: 'A992', start: [0, 0, 0], end: [0, 0, 4500], phase: 1 });
    const b = tx.addMember({ type: 'beam', profile: 'W16x26', material: 'A992', start: [0, 0, 4000], end: [5000, 0, 4000], phase: 1 });
    tx.addConnection({ type: 'endplate', beam: b, end: 'start', column: c });
  }));
  await page.waitForTimeout(1500);

  // ---- #32: issue a part drawing
  await openShop();
  await page.waitForSelector('dialog[data-shop][open]');
  const st0 = await text('[data-shop-issue-status]');
  await page.locator('[data-shop-issue-one]').click();
  await page.waitForTimeout(800);
  const st1 = await text('[data-shop-issue-status]');
  ok(st0 !== st1, `part drawing issue: "${st0}" -> "${st1}"`);
  await shot('1-part-issued');
  await page.locator('[data-shop-close]').click();
  await page.evaluate(() => window.detailcraft.model.change('gh2', (tx) => { const m = window.detailcraft.model.state.members.find((x) => x.type === 'column'); tx.updateMember(m.id, { end: [0, 0, 4600] }); }));
  await page.waitForTimeout(1000);
  const issues = await page.evaluate(() => JSON.stringify(window.detailcraft.model.state.issues).slice(0, 400));
  console.log('  issues: ' + issues);
  await openShop();
  await page.waitForSelector('dialog[data-shop][open]');
  const opts = await page.locator('[data-shop-sheet] option').allInnerTexts();
  console.log('  sheets: ' + opts.join(' | '));
  console.log('  status after change: ' + await text('[data-shop-issue-status]'));
  await shot('2-part-after-change');
  await page.locator('[data-shop-close]').click();

  // ---- #33: a stock length for some profiles
  await tab('nest');
  await page.waitForSelector('[data-nest-stock-by]');
  const before = await rep();
  const by = page.locator('[data-nest-stock-by]');
  await by.fill('W12*: 8000'); await by.press('Enter'); await by.blur();
  await page.waitForTimeout(1500);
  const after = await rep();
  ok(before !== after && /8000/.test(after), 'the cut list takes 8000 mm bars for W12*');
  await shot('3-stock-per-profile');
  await by.fill('nonsense'); await by.press('Enter'); await by.blur();
  await page.waitForTimeout(800);
  ok(/Cannot read/.test(await page.evaluate(() => document.body.innerText)), 'a rule that cannot be read is said');
  await page.locator('[data-nest-stock-by]').fill(''); await page.locator('[data-nest-stock-by]').press('Enter'); await page.locator('[data-nest-stock-by]').blur();

  // ---- #46: feet and inches
  await units('ftin');
  await tab('bom');
  await page.waitForTimeout(1000);
  const bom = await rep();
  ok(/Length \(ft-in\)/.test(bom) && /\blb\b/.test(bom) && /'-/.test(bom), 'the material list is in feet and inches and pounds');
  await shot('4-bom-ftin');
  await openShop();
  await page.waitForSelector('dialog[data-shop][open]');
  await page.waitForTimeout(1200);
  await shot('5-shop-ftin');
  await page.locator('[data-shop-close]').click();
  await page.evaluate(() => document.querySelector('[data-act="drawings"]').click());
  await page.waitForTimeout(2500);
  const picker = page.locator('dialog[open] select').first();
  const names = await picker.locator('option').allInnerTexts();
  console.log('  drawing sheets: ' + names.join(' | '));
  for (let i = 0; i < names.length; i += 2) { await picker.selectOption({ index: i }); await page.waitForTimeout(1200); await shot('6-drawings-ftin-' + i); }
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.evaluate(() => (window.ccSettings?.open ? window.ccSettings.open() : document.querySelector('[data-act="settings"], [data-settings-open]')?.click()));
  await page.waitForTimeout(800);
  await page.locator('dialog[open]').getByText('Drawings', { exact: true }).first().click();
  await page.evaluate(() => document.querySelector('[name="dcSheetUnits"]')?.scrollIntoView({ block: 'center' }));
  await shot('7-setting');
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await units('mm');
  await tab('bom');
  await page.waitForTimeout(800);
  ok(/Length \(mm\)/.test(await rep()), 'back in millimeters');
} finally {
  await browser.close();
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 4).join(' | ') : ''));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

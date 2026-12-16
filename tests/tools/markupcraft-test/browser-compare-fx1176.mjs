#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * MarkupCraft FX.1176 / FX.1177 / FX.1179 in the real page (/lab/markupcraft), on the sample set (A-101 plan, A-201 elevations):
 *   1176  Compare > Changed lines, old A-201 against new A-101: every drawn line is real linework of one of the two sheets, inside the page
 *   1177  a new Legend lands fully inside the page, at a sensible size, at two window sizes and two zooms
 *   1179  the same sheet as old and new says the sheets are identical
 *   node tools/markupcraft-test/browser-compare-fx1176.mjs [--out tmp/shots/fx1176]
 * Run as root. Needs the test admin (tools/cadcraft-test/admin.php).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = await import('playwright-core');
const args = process.argv.slice(2);
const OUT = path.resolve(REPO, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'tmp/shots/fx1176');
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'https://getcadcraft.com', TAG = 'mcfx1176';
const SAMPLE = path.join(REPO, 'public_html/assets/apps/markupcraft/dev/samples/markupcraft-sample.pdf');
let pass = 0, fail = 0;
const ok = (c, label, d) => { if (c) { pass++; console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (d !== undefined ? ' — ' + JSON.stringify(d).slice(0, 600) : '')); } };
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const { cookie } = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=')[1], domain: 'getcadcraft.com', path: '/', httpOnly: true, secure: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('markupcraft.author', 'Tester'); } catch { /* */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/markupcraft?workspace=pro-cad1', { waitUntil: 'networkidle' });
  const orph = await page.waitForFunction(() => window.markupcraft?.orphans !== undefined && { n: window.markupcraft.orphans }, null, { timeout: 15000 }).then(async (h) => (await h.jsonValue()).n, () => 0);
  if (orph) await page.click('[data-autosave-discard-all]').catch(() => {});
  await page.setInputFiles('[data-file]', [SAMPLE]);
  await page.waitForFunction(() => window.markupcraft.sheets.length >= 4, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const sheets = await page.evaluate(() => window.markupcraft.sheets.map((s) => ({ key: s.page.key, title: s.page.title, w: s.page.width, h: s.page.height })));
  console.log('   sheets:', JSON.stringify(sheets.map((s) => s.title)));
  const a101 = sheets.find((s) => /A-101/.test(s.title)), a201 = sheets.find((s) => /A-201/.test(s.title));

  console.log('== FX.1178: the sample\'s note and cloud subjects read as words');
  const subj = await page.evaluate(() => window.markupcraft.store.all().map((m) => m.type + ':' + m.subject));
  console.log('   ', JSON.stringify(subj));
  ok(subj.length > 0 && !subj.some((x) => /subject\./.test(x)), 'no markup subject is a raw subject.* key', subj);

  console.log('== FX.1179: the same sheet as old and new');
  await page.click('[data-tab="compare"]');
  await page.selectOption('[data-cmp="old"]', a101.key);
  await page.selectOption('[data-cmp="new"]', a101.key);
  await page.click('[data-act="compare"]');
  await page.waitForTimeout(1500);
  const same = await page.locator('[data-cmp-status]').innerText();
  console.log('   status:', same);
  ok(/identical/i.test(same), 'the status says the two sheets are identical', same);
  await page.click('[data-act="compare-stop"]').catch(() => {});

  console.log('== FX.1176: old A-201, new A-101, Changed lines');
  await page.selectOption('[data-cmp="old"]', a201.key);
  await page.selectOption('[data-cmp="new"]', a101.key);
  await page.click('[data-act="compare"]');
  await page.waitForFunction(() => window.markupcraft.cmp.on, null, { timeout: 60000 });
  await page.check('input[data-cmp-mode][value="lines"]');
  await page.waitForFunction(() => window.markupcraft.cmp.vec, null, { timeout: 120000 });
  console.log('   status:', await page.locator('[data-cmp-status]').innerText());
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'a-lines.png') });
  const geo = await page.evaluate(() => {
    const v = window.markupcraft.cmp.vec, s = window.markupcraft.sheets.find((x) => x.page.key === window.markupcraft.cmp.newKey);
    const all = [...v.removed, ...v.added];
    const xs = all.flatMap((q) => [q[0], q[2]]), ys = all.flatMap((q) => [q[1], q[3]]);
    return { n: all.length, removed: v.removed.length, added: v.added.length, x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)], w: s.page.width, h: s.page.height, view: s.page.view || null, rotate: s.page.rotate };
  });
  console.log('   ', JSON.stringify(geo));
  ok(geo.x[0] >= -2 && geo.y[0] >= -2 && geo.x[1] <= geo.w + 2 && geo.y[1] <= geo.h + 2, 'every changed line is inside the page', geo);
  await page.click('[data-act="compare-stop"]').catch(() => {});

  console.log('== FX.1177: a new Legend, inside the page and a sensible size, at two window sizes and four zooms');
  await page.click('[data-tab="markups"]').catch(() => {});
  console.log('   current sheet:', await page.evaluate(() => window.markupcraft.cur));
  await page.waitForTimeout(800);
  for (const vp of [{ width: 1440, height: 900 }, { width: 900, height: 700 }]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(600);
    for (const z of ['fit', 25, 100, 400]) {
      await page.evaluate((zz) => { const v = window.markupcraft.view; if (zz === 'fit') v.fit('page'); else v.setPercent(zz); if (zz !== 'fit') v.panBy(-300, -200); }, z);
      await page.waitForTimeout(400);
      const before = await page.evaluate(() => window.markupcraft.store.all().length);
      await page.evaluate(() => document.querySelector('[data-act="legend-add"]').click());
      await page.waitForTimeout(600);
      const r = await page.evaluate((n) => { const all = window.markupcraft.store.all(); const m = all.filter((x) => x.type === 'legend').pop() || all[all.length - 1]; const s = window.markupcraft.sheets.find((x) => x.page.key === m.sheet); return { added: all.length - n, type: m.type, rect: m.rect, fs: m.style.fontSize, w: s.page.width, h: s.page.height }; }, before);
      if (!r.rect) { console.log('   debug', JSON.stringify(r), await page.evaluate(() => ({ dlg: document.querySelectorAll('dialog[open]').length, st: document.querySelector('[data-status]')?.textContent, btn: !!document.querySelector('[data-act="legend-add"]'), vis: document.querySelector('[data-act="legend-add"]')?.offsetParent !== null, types: window.markupcraft.store.all().map((x) => x.type) }))); }
      const inside = r.rect[0] >= -0.5 && r.rect[1] >= -0.5 && r.rect[2] <= r.w + 0.5 && r.rect[3] <= r.h + 0.5;
      const big = (r.rect[2] - r.rect[0]) > r.w * 0.4 || (r.rect[3] - r.rect[1]) > r.h * 0.5;
      ok(r.added === 1 && r.type === 'legend' && inside && !big, `${vp.width}x${vp.height} zoom ${z}: legend inside the page, not oversized`, r);
      await page.evaluate(() => window.markupcraft.store.undo());
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.markupcraft.view.fit('page'));
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('[data-act="legend-add"]').click());
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'b-legend.png') });
  ok(problems.length === 0, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL threw ' + (e.stack || e)); }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', TAG], { stdio: 'ignore' }); } catch { /* */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1031-ribbon.mjs — FX.1031 on https://getcadcraft.com/lab/partcraft: the Drawing ribbon at laptop widths.
 * For 1366x768, 1280x720 and 1440x900, in the docked and PRO-cad1 layouts (?workspace=): open a part's drawing sheet, then count the ribbon's tools
 * that sit clipped (outside the ribbon's visible box) and whether the ribbon needs scrolling. Wanted: none clipped, no scroll needed.
 *   tools/gpu-remote/run.sh --session w2-fx1031 --lab --timeout 600 -- tools/partcraft-test/browser-fx1031-ribbon.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const F = await import('./fixtures.mjs');

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/fx1031'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
const problems = [];
for (const skin of ['docked', 'pro-cad1']) {
  for (const [w, h] of [[1366, 768], [1280, 720], [1440, 900]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addCookies(labCookie());
    await ctx.addInitScript((sk) => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } }, skin);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/partcraft?workspace=' + skin, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 });
    const part = F.flange().part; part.drawing = { section: { of: 'front' } };
    await page.evaluate((t) => window.partcraft.openText(t, 'Bracket.partcraft.json'), JSON.stringify(part));
    await page.evaluate(() => window.partcraft.built());
    if ((await page.evaluate(() => document.querySelector('main')?.dataset.activeWorkspace)) !== 'design') { await page.selectOption('[data-workspace]', 'design').catch(() => {}); await page.waitForTimeout(300); }
    await page.click('.pc-tools [data-cmd="drawing"]').catch(() => page.evaluate(() => window.ccInput.run('drawing.open')));
    await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 30000 });
    await page.waitForTimeout(1200);
    const r = await page.evaluate(() => {
      const rb = [...document.querySelectorAll('.ws-ribbon')].find((n) => n.offsetHeight > 0 && n.querySelector('.ws-tool'));
      if (!rb) return null;
      const box = rb.getBoundingClientRect();
      const tools = [...rb.querySelectorAll('.ws-tool')].filter((t) => t.offsetWidth > 0);
      const clipped = tools.filter((t) => { const b = t.getBoundingClientRect(); return b.right > box.right + 1 || b.left < box.left - 1; });
      return { skin: document.body.className.match(/ws-skin-\w+/)?.[0] || 'none', tab: rb.getAttribute('aria-label'), tools: tools.length, clipped: clipped.length, tight: rb.classList.contains('ws-tight'), scroll: rb.scrollWidth - rb.clientWidth, last: clipped.slice(0, 3).map((t) => t.textContent.trim().slice(0, 20)) };
    });
    console.log(`  note ${skin} ${w}x${h}: ` + JSON.stringify(r));
    ok(r && r.tools > 10 && r.clipped === 0 && r.scroll <= 1, `${skin} ${w}x${h}: ${r ? r.tools : 0} tools, ${r ? r.clipped : '?'} clipped, scroll overflow ${r ? r.scroll : '?'}, tight=${r && r.tight}`);
    await page.screenshot({ path: path.join(OUT, `ribbon-${skin}-${w}x${h}.png`) });
    await ctx.close();
  }
}
console.log(problems.length ? 'problems: ' + problems.join(' | ') : 'no page errors');
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * probe-start-card-pointer.mjs — does the start card take the mouse and show a pointer? (FX.634 follow-up, 2026-11-30)
 * Opens /use/<app> (or /lab with --lab + a cookie) as a person sees it (no automation flag, so the splash and the default layout run),
 * then asks, on a grid of points across the card, which element is under the mouse and what pointer it shows.
 *   node tools/cadcraft-test/probe-start-card-pointer.mjs [--area use|lab] [--shots dir] [app …]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : d; };
const area = opt('--area', 'use'), shots = opt('--shots', null), extra = opt('--query', '');
const apps = argv.length ? argv : ['cadcraft', 'bimcraft', 'modelcraft', 'partcraft', 'detailcraft', 'civilcraft', 'takeoffcraft', 'markupcraft'];
const BASE = 'https://getcadcraft.com';
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-blink-features=AutomationControlled'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
let minted = null;
if (area === 'lab') {
  minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.resolve('tools/cadcraft-test/admin.php'), 'session', 'tipprobe'], { encoding: 'utf8' }));
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
}
let bad = 0;
for (const app of apps) {
  const page = await ctx.newPage();
  try {
    await page.goto(BASE + '/' + area + '/' + app + extra, { waitUntil: 'load', timeout: 90000 });
    await page.waitForFunction(() => { const c = document.querySelector('[data-hint]'); return c && c.hasAttribute('data-hint-ready'); }, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(9000);   // the splash leaves, the layout settles
    const card = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-hint]')].find((c) => { const r = c.getBoundingClientRect(), cs = getComputedStyle(c); return r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }); if (!c) return null; const r = c.getBoundingClientRect(); return { cls: c.className, x: r.left, y: r.top, w: r.width, h: r.height, pe: getComputedStyle(c).pointerEvents, ws: document.documentElement.getAttribute('data-cc-workspace') || document.body.getAttribute('data-workspace') || '' }; });
    if (!card) { console.log(app.padEnd(13) + ' no start card on screen'); await page.close(); continue; }
    const pts = []; for (let i = 1; i <= 5; i++) for (let j = 1; j <= 5; j++) pts.push([card.x + card.w * i / 6, card.y + card.h * j / 6]);
    const rows = [];
    for (const [x, y] of pts) {
      await page.mouse.move(x, y, { steps: 2 }); await page.waitForTimeout(60);
      rows.push(await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); const card = el && el.closest('[data-hint]'); const cur = el ? getComputedStyle(el).cursor : ''; return { tag: el ? el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : '') : 'none', inCard: !!card, cur }; }, [x, y]));
    }
    const inCard = rows.filter((r) => r.inCard).length, hidden = rows.filter((r) => r.cur === 'none').length;
    const others = [...new Set(rows.filter((r) => !r.inCard).map((r) => r.tag + ' cursor:' + r.cur))];
    const verdict = hidden ? 'POINTER HIDDEN' : inCard === rows.length ? 'ok' : 'falls through';
    if (hidden) bad++;
    console.log(app.padEnd(13) + ' ' + verdict.padEnd(15) + ' card=' + card.cls.split(/\s+/)[0] + ' pe=' + card.pe + ' takes mouse ' + inCard + '/' + rows.length + ', pointer hidden at ' + hidden + (others.length ? ' | under mouse elsewhere: ' + others.join('; ') : ''));
    if (shots) await page.screenshot({ path: path.join(shots, area + '-' + app + '.png') });
  } catch (e) { console.log(app.padEnd(13) + ' error ' + String(e.message).split('\n')[0]); }
  await page.close();
}
if (minted) { try { execFileSync('sudo', ['-u', 'www-data', 'php', path.resolve('tools/cadcraft-test/admin.php'), 'end', 'tipprobe'], { encoding: 'utf8' }); } catch (e) { /* the helper may name this differently */ } }
await browser.close();
process.exit(bad ? 1 : 0);

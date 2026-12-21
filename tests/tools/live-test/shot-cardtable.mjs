import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
import { chromium } from 'playwright-core';
const REPO = '/var/www/CADCRAFT/getcadcraft.com', OUT = process.argv[2];
const cache = '/root/.cache/ms-playwright';
const build = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: path.join(cache, build, 'chrome-linux64/chrome'), args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
for (const [id, cmd, cls] of [['game-hearts', 'HEARTS', 'cards'], ['game-spades', 'SPADES', 'spades']]) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2, serviceWorkers: 'block', reducedMotion: 'reduce' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons);
  await page.evaluate((id) => window.ccAddons.loader.setEnabled(id, true), id);
  await page.evaluate((c) => window.cadcraft.engine.text(c), cmd);
  await page.waitForSelector(`dialog.${cls}-dlg[open]`);
  const click = (t) => page.evaluate((t) => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent === t && !x.disabled); if (b) b.click(); return !!b; }, t);
  console.log(id, 'solo', await click('Play the computer'));
  await page.waitForTimeout(500);
  for (let i = 0; i < 9; i++) { await page.evaluate(() => { const b = [...document.querySelectorAll('dialog[open] button:not([disabled])')].find((x) => /[♣♦♥♠]$|^[0-9]$|^Nil$/.test(x.textContent)); if (b) b.click(); }); await page.waitForTimeout(700); }
  await page.screenshot({ path: path.join(OUT, id + '.png') });
  console.log(id, 'errors', errs.slice(0, 3));
  await ctx.close();
}
await browser.close();

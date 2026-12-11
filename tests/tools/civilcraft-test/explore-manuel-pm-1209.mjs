import fs from 'node:fs'; import path from 'node:path';
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const [url, locale] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
const page = await ctx.newPage();
await page.goto((url.startsWith('http') ? '' : 'https://getcadcraft.com') + url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 60000 });
await page.waitForTimeout(2500);
const tabs = await page.$$eval('[data-ws-tab]', (e) => e.map((x) => x.dataset.wsTab));
const all = {};
for (const tb of tabs) {
  await page.click('[data-ws-tab="' + tb + '"]'); await page.waitForTimeout(500);
  const r = await page.evaluate(() => [...document.querySelectorAll('[data-ws-command]')].map((b) => [b.dataset.wsCommand, b.getAttribute('aria-disabled'), b.classList.contains('ws-notbuilt'), b.title.split(': ').slice(1).join(': ').slice(0, 60)]));
  all[tb] = r.filter((x) => x[1] === 'true' || x[2]);
  console.log(tb, 'buttons', r.length, 'disabled/notbuilt', all[tb].length, JSON.stringify(all[tb]));
  await page.screenshot({ path: '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1209-civ-manuel-pm/x-' + (process.argv[4]||'') + locale + '-' + tb + '.png' });
}
await page.screenshot({ path: '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1209-civ-manuel-pm/x-' + (process.argv[4]||'') + locale + '.png' });
await browser.close();

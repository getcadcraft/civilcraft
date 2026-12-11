import fs from 'node:fs'; import path from 'node:path';
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const U = 'http://127.0.0.1:8731/apps/civilcraft/index.html';
async function run(label, query, locale) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} });
  const page = await ctx.newPage();
  await page.goto(U + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.civilcraft?.project, null, { timeout: 60000 }); await page.waitForTimeout(2500);
  const out = await page.evaluate(async () => {
    const r = { lang: document.documentElement.lang, ws: document.documentElement.getAttribute('data-cc-ws-boot') };
    r.notbuilt = [...document.querySelectorAll('[data-ws-command]')].filter((b) => b.classList.contains('ws-notbuilt')).length;
    r.ribbonButtons = document.querySelectorAll('[data-ws-command]').length;
    const padBtn = document.querySelector('.cv-tools [data-cmd="pad"]'); if (padBtn) { padBtn.click(); await new Promise((x) => setTimeout(x, 300)); r.toolAfterPadClick = window.civilcraft.tool; }
    return r;
  });
  console.log(label, JSON.stringify(out));
  await page.screenshot({ path: '/var/www/CADCRAFT/getcadcraft.com/tmp/shots/msg1209-civ-manuel-pm/pack-' + label + '.png' });
  await ctx.close();
}
await run('es-ribbon', '?workspace=pro-cad1', 'es-ES');
await run('en-ribbon', '?workspace=pro-cad1', 'en-US');
await run('es-classic', '?workspace=classic', 'es-ES');
await run('es-toolbox', '?workspace=toolbox', 'es-ES');
await browser.close();

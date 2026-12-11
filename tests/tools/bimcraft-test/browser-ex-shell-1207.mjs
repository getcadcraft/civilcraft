#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ex-shell-1207.mjs: FX.882 point 1, the PRO status bar with a long and a short message, every app, lab and /use.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-ex-shell-1207.mjs [--apps a,b] [--where lab,use] [--widths 1280,1440,1920] [--out dir]
 * Signs in with a minted session (tools/cadcraft-test/admin.php session exshell). Writes one shot per app, place and width.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'cadcraft,bimcraft,modelcraft,markupcraft,takeoffcraft,detailcraft,partcraft,civilcraft').split(',');
const WHERE = arg('--where', 'lab,use').split(',');
const WIDTHS = arg('--widths', '1280,1440,1920').split(',').map(Number);
const OUT = arg('--out', path.join(REPO, 'tmp/shots/ex-shell'));
fs.mkdirSync(OUT, { recursive: true });
const LONG = 'Showing Wall W-014 (Level 1, 3200 mm, concrete) and Door D-102 (Level 1, 900 x 2100 mm, timber), everything else see-through. Press Esc or choose Show everything to see the whole model again; this line is long on purpose.';
const SHORT = 'Ready.';
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'exshell'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
try {
  for (const w of WHERE) for (const app of APPS) for (const W of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: W, height: 900 } });
    await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch (e) { /* none */ } });
    const page = await ctx.newPage();
    try {
      await page.goto('https://getcadcraft.com/' + (w === 'lab' ? 'lab/' : 'use/') + app + '?workspace=pro-cad1', { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForSelector('.ws-statusbar', { timeout: 20000 });
      await page.waitForTimeout(800);
      const res = {};
      for (const [k, txt] of [['short', SHORT], ['long', LONG]]) {
        res[k] = await page.evaluate((t) => {
          const bar = document.querySelector('.ws-statusbar'), slot = bar.querySelector('.ws-status-slot'), lab = bar.querySelector('[data-ws-layout-label]');
          const st = slot.firstElementChild;
          if (st) st.textContent = t; else slot.textContent = t;
          const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; };
          const kids = [...bar.children].map((c) => ({ c: (c.className || c.tagName).toString().slice(0, 28), r: r(c), vis: getComputedStyle(c).display !== 'none' }));
          const sk = st || slot;
          return { vw: innerWidth, bar: r(bar), lab: r(lab), slot: r(slot), st: r(sk), stScroll: sk.scrollWidth > sk.clientWidth + 1, kids, layout: bar.scrollWidth > bar.clientWidth + 1, hasTitle: !!lab?.getAttribute('title') };
        }, txt);
        await page.screenshot({ path: path.join(OUT, `${w}-${app}-${W}-${k}.png`), clip: { x: 0, y: 900 - 120, width: W, height: 120 } });
      }
      const L = res.long, S = res.short;
      const offscreen = !L.lab || L.lab[1] > L.vw + 1 || L.lab[0] < 0;
      const moved = !L.lab || !S.lab || L.lab[0] !== S.lab[0];
      const tail = L.kids.filter((k) => k.vis).map((k) => k.c + ':' + (k.r || []).join('-')).join(' | ');
      if (offscreen || moved) bad++;
      console.log(`${offscreen || moved ? 'BAD ' : 'ok  '} ${w} ${app} ${W}: label short ${S.lab} long ${L.lab}; slot long ${L.slot}; textOverflow ${L.stScroll}; barScroll ${L.layout}`);
      if (arg('--v', '') ) console.log('      ' + tail);
    } catch (e) { bad++; console.log('ERR  ' + w + ' ' + app + ' ' + W + ' ' + e.message.split('\n')[0]); }
    await ctx.close();
  }
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'exshell']); } catch (e) { /* none */ }
}
console.log(bad ? bad + ' bad' : 'all ok');

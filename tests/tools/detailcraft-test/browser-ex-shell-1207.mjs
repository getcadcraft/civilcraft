#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * FX.882 point 2: how often the window-size box (dialog.shell-fit, data-why) opens over DetailCraft's start card at 1440 x 900 (PRO-cad1).
 *   flock /var/lock/cmp-browser.lock node tools/detailcraft-test/browser-ex-shell-1207.mjs [lab|use] [starts=20] [shotdir]
 * Each start is a fresh browser context (a start card, nothing remembered). Prints per start: dialog open?, why, the measure at 4 s,
 * and the measure the shell took when it asked (recorded by wrapping ccFit.ask before the page's own timer fires).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const where = process.argv[2] || 'lab', N = Number(process.argv[3] || 20), SH = process.argv[4];
const app = process.argv[5] || 'detailcraft';
const THR = Number(process.argv[6] || 1);   // CPU slow-down factor (CDP Emulation.setCPUThrottlingRate): a busy machine, as when several example runs share a host
if (SH) fs.mkdirSync(SH, { recursive: true });
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'exshell'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let shown = 0;
try {
  for (let i = 1; i <= N; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage();
    if (THR > 1) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THR }); }
    if (process.env.TRACE) await page.addInitScript(() => { const t0 = performance.now(); window.__tr = []; const iv = setInterval(() => { const m = window.ccFit?.measure?.(); window.__tr.push([Math.round(performance.now() - t0), m ? (m.tight ? 'T' : 'ok') + ':' + m.height + '/' + Math.round(m.top * 100) : '-']); if (performance.now() - t0 > 4300) clearInterval(iv); }, 250); });
    await page.goto('https://getcadcraft.com/' + (where === 'lab' ? 'lab/' : 'use/') + app + '?workspace=pro-cad1', { waitUntil: 'load' });
    await page.waitForTimeout(4500);
    const r = await page.evaluate(() => { const d = document.querySelector('dialog.shell-fit'); const m = window.ccFit?.measure?.(); return { open: !!d?.open, why: d?.dataset.why || '', text: d?.open ? d.querySelector('[data-fit-why]')?.textContent : '', m: m && { tight: m.tight, share: +m.share.toFixed(3), top: +m.top.toFixed(3), h: m.height, area: +m.area.toFixed(3), why: m.why }, fit: typeof window.ccFit, tr: (window.__tr || []).map((x) => x.join('=')).join(' ') }; });
    if (r.open) { shown++; if (SH) await page.screenshot({ path: path.join(SH, `${where}-${app}-start${i}.png`) }); }
    console.log(i, JSON.stringify(r));
    await ctx.close();
  }
} finally { await browser.close(); execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'exshell']); }
console.log(`${where} ${app} cpu x${THR}: ${shown} of ${N} starts showed the box`);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// Probe (FX.846 point 1): the alignment Properties at several window sizes and layouts: can the name be typed, are all rows reachable.
// flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/probe-alprops-1206.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/msg1206-civil-profiles'); fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cp1206'], { encoding: 'utf8' }) || '{}');
const points = []; { let n = 1; for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) points.push([String(n++), x, y, 100, 'G']); }
const FILE = JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'cp1206', units: 'ft', points, seq: 900,
  alignments: [{ id: 'a1', name: 'Main St', start: 0, pis: [{ x: 10, y: 120, r: 0 }, { x: 80, y: 120, r: 60 }, { x: 110, y: 60, r: 40 }, { x: 190, y: 60, r: 0 }], pvis: [{ sta: 0, z: 100 }, { sta: 100, z: 103 }, { sta: 200, z: 100 }], corridor: { on: true } }] });
const sizes = (process.env.SIZES || '1700x1000,1280x720,1024x640,800x600').split(',').map((s) => s.split('x').map(Number));
const wss = (process.env.WS || 'standard,docked,toolbox,pro-cad1,duncan').split(',');
admin('up'); const sess = admin('session'); const t0 = Date.now();
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
  await ctx.addInitScript((w) => { try { if (w) localStorage.setItem('cc-workspace', w); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch {} }, process.env.FRESH || '');
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto((process.env.URL || 'https://getcadcraft.com/lab/civilcraft'), { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.evaluate(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'cp1206.civilcraft.json'); }, FILE);
  await page.waitForFunction(() => window.civilcraft.project.points.length >= 300); await page.waitForTimeout(500);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await page.waitForTimeout(200); }
  for (const ws of wss) {
    if (!process.env.FRESH && ws !== 'default') { await page.evaluate((w) => window.ccShellWorkspace.set(w), ws); await page.waitForTimeout(1200); }
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
      await page.evaluate(() => { window.civilcraft.select(null); window.civilcraft.select({ kind: 'alignment', id: 'a1' }); }); await page.waitForTimeout(500);
      const info = await page.evaluate(() => {
        const nProps = document.querySelectorAll('[data-props]').length; const p = document.querySelector('[data-props]'); if (!p) return { noProps: true };
        const r = p.getBoundingClientRect(); const vis = r.width > 0 && r.height > 0;
        let box = null; for (let n = p; n && n !== document.body; n = n.parentElement) { const cs = getComputedStyle(n); if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) { box = n; break; } }
        const nameIn = p.querySelector('[data-pg-row="name"]'); const nr0 = nameIn?.getBoundingClientRect(); nameIn?.scrollIntoView({ block: 'nearest' }); const nr = nameIn?.getBoundingClientRect(); const top = nr && document.elementFromPoint(nr.left + nr.width / 2, nr.top + nr.height / 2); const covered = nameIn ? (top !== nameIn ? (top ? top.tagName + '.' + String(top.className).slice(0, 40) + '#' + (top.id || '') + ' in ' + (top.closest('[class*=dock],[class*=palette],[role=dialog]')?.className || '').toString().slice(0, 40) : 'none') : false) : null; const rowsSeen = ['name','start','minR'].map((k) => { const e = p.querySelector('[data-pg-row="' + k + '"]'); if (!e) return 0; e.scrollIntoView({ block: 'nearest' }); const q = e.getBoundingClientRect(); const t2 = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return t2 === e ? 1 : 0; }).join(''); const ir = nameIn?.getBoundingClientRect();
        const clipped = [...p.querySelectorAll('input,select,button')].filter((e) => { const q = e.getBoundingClientRect(); return q.width > 0 && (q.right > innerWidth + 1 || q.left < -1); }).length;
        return { covered, rowsSeen, nProps, vis, rect: [r.left, r.top, r.width, r.height].map(Math.round), scrollBox: box ? [box.scrollHeight, box.clientHeight] : null, ph: p.scrollHeight, nameBox: ir ? [Math.round(ir.left), Math.round(ir.top), Math.round(ir.width), Math.round(ir.height)] : null, nameVal: nameIn?.value, clipped, inputs: p.querySelectorAll('input').length, rows: [...p.querySelectorAll('[data-pg-row]')].map((e) => e.getAttribute('data-pg-row')).join(',') };
      });
      let typed = null;
      if (info.nameBox) {
        const nm = page.locator('[data-props] [data-pg-row="name"]').first();
        try { await nm.click({ timeout: 2000 }); await nm.press('Control+a'); await page.keyboard.type('Zed ' + w, { delay: 20 }); await page.keyboard.press('Enter'); await page.waitForTimeout(400); } catch (e) { typed = 'ERR ' + e.message.split('\n')[0]; }
        typed = typed || await page.evaluate(() => window.civilcraft.project.state.alignments[0].name);
        await page.evaluate(() => { window.civilcraft.project.state.alignments[0].name = 'Main St'; });
      }
      console.log(ws, w + 'x' + h, JSON.stringify(info), 'typed->', typed);
      if (process.env.SHOT && w === sizes[0][0]) await page.screenshot({ path: path.join(SHOTS, 'p1-' + ws + '-' + w + '.png') });
    }
  }
  console.log('errors', errs.slice(0, 5));
} finally { await browser.close(); admin('down'); console.log('wall', ((Date.now() - t0) / 1000).toFixed(0) + 's'); }

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ai-1217.mjs — FX.1342 / FX.1343, every app, with Studio's window channel stood in for: (released, /use) where a person switches
 * assistants on; (lab) the AI button and its copy button are there in classic and PRO-cad1, and with assistants off the copy button still
 * copies the standard server settings and opens Settings at Assistants. Nothing is switched on by either.
 *   node tools/cadcraft-test/browser-ai-1217.mjs <use|lab> [--apps a,b] [--shots <dir>]      (run as root; test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const AREA = args[0] === 'use' ? 'use' : 'lab';
const SHOTS = opt('--shots', null);
const APPS = opt('--apps', 'cadcraft,bimcraft,modelcraft,markupcraft,takeoffcraft,civilcraft,detailcraft,partcraft').split(',');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });

async function open(app, layout) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => {
    try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off']]) localStorage.setItem(k, v); } catch {}
    window.cadcraftStudio = { id: 'app-test', on: () => () => {}, post: () => {}, peers: async () => [], close: () => {} };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/' + AREA + '/' + app + (layout ? '?workspace=' + layout : ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('[data-settings-open]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { ctx, page, errors };
}
/** The open Settings dialog: its tab, the Assistants entry of the list, and the switch's label. */
const readSettings = (page) => page.evaluate(() => {
  const dlg = document.querySelector('dialog.shell-settings[open]') || document.querySelector('dialog[open]');
  if (!dlg) return null;
  const tab = dlg.querySelector('[data-settings-tab][aria-selected="true"]');
  const box = [...dlg.querySelectorAll('[data-assist-on-label], label')].find((n) => /AI assistant|assistants and scripts|Let assistants/i.test(n.textContent) && n.getClientRects().length);
  const nav = [...dlg.querySelectorAll('nav button')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim());
  return { tab: tab && tab.textContent.trim(), label: box ? box.textContent.trim() : null, nav };
});

try {
  for (const app of APPS) {
    for (const layout of AREA === 'use' ? [null] : [null, 'pro-cad1']) {
      const name = app + ' ' + (layout || 'classic');
      console.log('\n== ' + AREA + ' ' + name);
      let s;
      try { s = await open(app, layout); } catch (e) { ok(false, name + ': page starts', e.message.split('\n')[0]); continue; }
      const { ctx, page, errors } = s;
      try {
        if (AREA === 'use') {
          await page.evaluate(() => document.querySelector('[data-settings-open]').click());
          await page.waitForTimeout(600);
          await page.evaluate(() => { const c = document.querySelector('[data-assistants-settings] fieldset, [data-assistants-folders]'); const p = c && c.closest('[data-settings-pane]'); const t = document.querySelector('[data-settings-tab="' + (p ? p.getAttribute('data-settings-pane') : 'app') + '"]'); if (t) t.click(); });
          await page.waitForTimeout(400);
          const nav = page.locator('dialog[open] nav button:visible', { hasText: /^(Assistants|AI assistants|Help while you draw)$/ });
          if (await nav.count()) await nav.first().click();
          await page.waitForTimeout(500);
          const r = await readSettings(page);
          console.log('  path: tab "' + (r && r.tab) + '" · list ' + JSON.stringify(r && r.nav) + ' · switch ' + JSON.stringify(r && r.label));
          ok(!!(r && r.label), name + ': Settings has the assistants switch', JSON.stringify(r));
          if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'use-' + app + '.png') });
        } else {
          await page.waitForSelector('[data-assist-copy]:visible', { timeout: 20000 }).catch(() => {});   // the big apps wire Studio's channel late
          await page.waitForTimeout(500);
          const see = await page.evaluate(() => ['[data-assist-indicator]', '[data-assist-copy]'].map((q) => { const n = document.querySelector(q); if (!n) return 'missing'; const r = n.getBoundingClientRect(); if (!r.width) return 'hidden'; const h = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return h === n || n.contains(h) ? 'seen' : 'covered'; }));
          ok(see[0] === 'seen' && see[1] === 'seen', name + ': the AI button and its copy button are on screen', see.join(' / '));
          if (see[1] === 'seen') {
            await page.click('[data-assist-copy]');
            await page.waitForTimeout(4200);   // the hub does not answer here: 3 s
            const text = await page.evaluate(() => navigator.clipboard.readText());
            ok(/"@getcadcraft\/mcp",\s*"connect"/.test(text) && !/Bearer/.test(text), name + ': copy gives the standard settings, no key in them', text.slice(0, 120));
            const r = await readSettings(page);
            ok(!!(r && r.label), name + ': Settings opens at the assistants switch', JSON.stringify(r));
            const on = await page.evaluate((a) => { try { return !!JSON.parse(localStorage.getItem('cadcraft.assistants.' + a) || '{}').enabled; } catch { return false; } }, app);
            ok(!on, name + ': assistants are still off');
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, app + '-' + (layout || 'classic') + '.png') });
          }
        }
        ok(!errors.length, name + ': no page errors', errors.slice(0, 2).join(' | '));
      } catch (e) { ok(false, name, e.message.split('\n')[0]); } finally { await ctx.close(); }
    }
  }
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

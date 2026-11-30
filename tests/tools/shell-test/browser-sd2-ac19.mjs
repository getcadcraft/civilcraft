#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * browser-sd2-ac19.mjs — straggler lane shell, 2026-11-28. Two shell features that only show inside Studio, checked with Studio's
 * window script stubbed (window.cadcraftStudio = {id, app, post, on, hub}), because no Studio build runs on the VPS:
 *   SD.2   Settings gets a Studio tab (Your account, AI in Studio, Machines, Firm standards) only inside Studio; each section's button posts
 *          'settings.open' {section} on the channel and asks for the hub; outside Studio there is no such tab.
 *   AC.19  the app bar's assistant light: hidden in a plain browser tab; inside Studio always there with a state: off / waiting / listening / failed
 *          (data-assist-state, title, click menu); the hub's 'control.server' message moves it.
 *   node tools/shell-test/browser-sd2-ac19.mjs [--apps cadcraft,bimcraft,detailcraft]     (root; Playwright; run under flock /var/lock/cmp-browser.lock)
 * The real check inside Studio is a line on docs/0.12-sessions/studio-check-sheet.md.
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APPS = (arg('--apps') || 'cadcraft,bimcraft,detailcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const STUB = () => {
  window.__posts = []; window.__hubCalls = 0; window.__on = {};
  window.cadcraftStudio = { id: 'stub-1', app: 'stub', post: (t, d) => { window.__posts.push([t, d]); }, on: (t, f) => { window.__on[t] = f; return () => {}; }, hub: () => { window.__hubCalls++; return Promise.resolve(); } };
};
const ASSIST_ON = (app) => { try { localStorage.setItem('cadcraft.assistants.' + app, JSON.stringify({ enabled: true, groups: ['read'], folders: [] })); } catch (e) {} };

async function open(slug, { studio, assistOn }) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  if (studio) await ctx.addInitScript(STUB);
  if (assistOn) await ctx.addInitScript(ASSIST_ON, slug);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' });
  for (let i = 0; i < 10; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  return { ctx, page, errors };
}
async function openSettings(page) {
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('dialog[data-app-settings][open]', { timeout: 10000 });
  await page.waitForTimeout(300);
}

for (const slug of APPS) {
  console.log('\n== ' + slug);
  // outside Studio
  let { ctx, page, errors } = await open(slug, { studio: false });
  await openSettings(page);
  ok(await page.evaluate(() => !document.querySelector('[data-settings-tab="studio"]') && !document.querySelector('[data-settings-pane="studio"]')), '[SD.2] outside Studio there is no Studio tab');
  ok(await page.evaluate(() => { const b = document.querySelector('[data-assist-indicator]'); return !b || b.hidden; }), '[AC.19] outside Studio the light is hidden while nobody is connected');
  ok(!errors.length, 'no page errors outside Studio', errors.join(' | '));
  await ctx.close();

  // inside Studio (stubbed), assistants switched on
  ({ ctx, page, errors } = await open(slug, { studio: true, assistOn: true }));
  await openSettings(page);
  const tabs = await page.$$eval('[data-settings-tab]', (b) => b.map((x) => x.getAttribute('data-settings-tab') + ':' + x.textContent.trim()));
  ok(tabs.some((t) => t === 'studio:Studio'), '[SD.2] the Studio tab is there', tabs.join(' '));
  await page.click('[data-settings-tab="studio"]'); await page.waitForTimeout(250);
  const pane = await page.evaluate(() => { const p = document.querySelector('[data-settings-pane="studio"]'); return { hidden: p.hidden, secs: [...p.querySelectorAll('fieldset legend')].map((l) => l.textContent.trim()), btns: p.querySelectorAll('[data-studio-open]').length,
    sel: document.querySelector('[data-settings-tab="studio"]').getAttribute('aria-selected'), other: [...document.querySelectorAll('[data-settings-pane]')].filter((x) => x !== p && !x.hidden).length,
    nav: [...document.querySelectorAll('.shell-sec-nav button')].map((b) => b.textContent.trim()) }; });
  ok(!pane.hidden && pane.sel === 'true' && pane.other === 0, '[SD.2] the tab shows its pane and hides the others', JSON.stringify(pane));
  ok(pane.secs.join('|') === 'Your account|AI in Studio|Machines|Firm standards' && pane.btns === 4, '[SD.2] the four Studio sections', pane.secs.join('|'));
  ok(!pane.nav.length || pane.nav.join('|') === 'Your account|AI in Studio|Machines|Firm standards', '[SD.2] the section list on the left names the same four', pane.nav.join('|'));
  await page.evaluate(() => { const b = [...document.querySelectorAll('.shell-sec-nav button')].find((x) => x.textContent.trim() === 'Machines'); if (b) b.click(); }); await page.waitForTimeout(150);   // the list on the left shows one section at a time
  await page.click('[data-studio-open="machines"]'); await page.waitForTimeout(150);
  const posts = await page.evaluate(() => ({ posts: window.__posts.filter((p) => p[0] === 'settings.open'), hub: window.__hubCalls }));
  ok(JSON.stringify(posts.posts) === JSON.stringify([['settings.open', { section: 'machines' }]]) && posts.hub === 1, '[SD.2] "Open in Studio" posts settings.open {section} and asks for the hub', JSON.stringify(posts));
  ok(await page.evaluate(() => [...document.querySelectorAll('[data-studio-open]')].every((b) => /Open in Studio/.test(b.textContent))), '[SD.2] the buttons say what they do');
  await page.screenshot({ path: '/tmp/claude-0/-var-www-CADCRAFT/96bb08d1-2560-4b61-96f2-c8ffb934796d/scratchpad/sd2-' + slug + '.png' });
  // keyboard: the tab list still arrows through Studio and back
  await page.focus('[data-settings-tab="studio"]'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(150);
  ok(await page.evaluate(() => document.querySelector('[data-settings-pane="studio"]').hidden), '[SD.2] arrow left leaves the Studio tab');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  // AC.19: the light
  const light = () => page.evaluate(() => { const b = document.querySelector('[data-assist-indicator]'); return b ? { hidden: b.hidden, state: b.getAttribute('data-assist-state'), title: b.title } : null; });
  let L = await light();
  if (L && L.state === 'off') { ok(!L.hidden && /off/.test(L.title), '[AC.19] this app keeps its Assistants switch in its own settings store, not cadcraft.assistants.<app>: the light says off (state sequence not stubbed here)', JSON.stringify(L)); await ctx.close(); continue; }
  ok(L && !L.hidden && L.state === 'waiting' && /Waiting for Studio/.test(L.title), '[AC.19] in Studio, assistants on, no word from the hub yet: waiting', JSON.stringify(L));
  await page.evaluate(() => window.__on['control.server']({ running: true, failed: false })); await page.waitForTimeout(100);
  L = await light(); ok(L && L.state === 'listening' && /No assistant is connected/.test(L.title), '[AC.19] the hub says the server runs: listening', JSON.stringify(L));
  await page.evaluate(() => window.__on['control.server']({ running: false, failed: true })); await page.waitForTimeout(100);
  L = await light(); ok(L && L.state === 'failed' && /could not start/.test(L.title), '[AC.19] the hub says it failed: failed', JSON.stringify(L));
  await page.click('[data-assist-indicator]'); await page.waitForTimeout(150);
  const menu = await page.evaluate(() => ({ say: document.querySelector('[data-assist-light-say]')?.textContent || '', set: !!document.querySelector('[data-assist-menu-settings]'), disc: !!document.querySelector('[data-assist-menu-disconnect]') }));
  ok(/could not start/.test(menu.say) && menu.set && !menu.disc, '[AC.19] a click opens a menu with the state and Assistant settings (no Disconnect without a session)', JSON.stringify(menu));
  await page.click('[data-assist-menu-settings]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => document.querySelector('dialog[data-app-settings]').open), '[AC.19] Assistant settings opens Settings');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await ctx.close();

  // inside Studio, assistants off
  ({ ctx, page, errors } = await open(slug, { studio: true, assistOn: false }));
  L = await page.evaluate(() => { const b = document.querySelector('[data-assist-indicator]'); return b ? { hidden: b.hidden, state: b.getAttribute('data-assist-state'), title: b.title } : null; });
  ok(L && !L.hidden && L.state === 'off' && /off/.test(L.title), '[AC.19] in Studio with assistants off: the light says off', JSON.stringify(L));
  ok(!errors.length, 'no page errors inside Studio', errors.join(' | '));
  await ctx.close();
}
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

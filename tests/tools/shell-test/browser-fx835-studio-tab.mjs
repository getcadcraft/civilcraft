#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * browser-fx835-studio-tab.mjs — FX.835 (admin message m-1898): "Studio did not answer. Switch to the Studio window and open Settings there."
 * sent a person round in a circle. Checks, in /lab pages with Studio's window script stubbed (no Studio build runs on the VPS):
 *   A  hub there and it answers 'settings.shown'  -> no note
 *   B  hub there and nothing answers (the released 0.12 hub)  -> after 2 s the exact steps, never the old circular sentence
 *   C  the shell says it is the suite but this window has no channel  -> the exact steps, no "did not answer"
 *   D  a desktop copy with no hub at all (a one-app edition, SuperCad Studio)  -> no hub buttons; the file-server settings with the folder
 *      the person types, a copy button, and the help link
 *   E  a plain browser tab  -> no Studio tab (as before)
 *   node tools/shell-test/browser-fx835-studio-tab.mjs [--apps cadcraft,markupcraft,takeoffcraft]   (root; Playwright; under flock /var/lock/cmp-browser.lock)
 * The real check inside Studio is a line on docs/0.13-sessions/studio-check-sheet.md.
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APPS = (arg('--apps') || 'cadcraft,markupcraft,takeoffcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

// the words (static): every new key is in en.json, lower-case keys, and the old circular sentence is no longer printed by the code
const en = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/lang/shell/en.json'), 'utf8'));
const NEW = ['ai.path', 'nohub', 'nohub.copied', 'nohub.copy', 'nohub.copyfail', 'nohub.folder', 'nohub.folder.ph', 'nohub.help', 'nohub.needs', 'nohub.window', 'nowindow', 'steps'].map((k) => 'shell.settings.studio.' + k);
ok(NEW.every((k) => typeof en[k] === 'string' && en[k] && k === k.toLowerCase()), 'the 12 new keys are in en.json', NEW.filter((k) => !en[k]).join(' '));
ok(/\{path\}/.test(en['shell.settings.studio.steps']) && /\{path\}/.test(en['shell.settings.studio.nowindow']), 'the steps name the path');
ok(!/studio\.gone/.test(fs.readFileSync(path.join(REPO, 'public_html/assets/scripts/app-settings.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')), 'app-settings.js no longer prints the circular note');

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const HUB = (answers) => (answers) => {   // the flag travels as the init script's argument (a closure does not reach the page)
  window.__posts = []; window.__hub = 0; window.__on = {};
  window.cadcraftStudio = { id: 'stub-1', app: 'stub', hub: () => { window.__hub++; return Promise.resolve(); }, on: (t, f) => { window.__on[t] = f; return () => {}; },
    post: (t, d) => { window.__posts.push([t, d]); if (t === 'settings.open' && window.__answers) setTimeout(() => window.__on['settings.shown'] && window.__on['settings.shown']({ section: d.section }), 50); } };
  window.__answers = answers;
};
const HUB_FN = HUB();
const HUB_ANSWERS = [HUB_FN, true], HUB_SILENT = [HUB_FN, false];
const SUITE_NO_CHANNEL = () => { window.__ccShellFlags = Object.freeze({ account: true, suite: true }); window.ccEdition = 'desktop'; window.cadcraftDesktop = {}; };
const ONE_APP = () => { window.__ccShellFlags = Object.freeze({ account: false, suite: false }); window.ccEdition = 'desktop'; window.cadcraftDesktop = {}; };

async function open(slug, init) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  if (Array.isArray(init)) await ctx.addInitScript(init[0], init[1]); else if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' });
  for (let i = 0; i < 10; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('dialog[data-app-settings][open]', { timeout: 10000 });
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}
const say = (page) => page.evaluate(() => { const n = document.querySelector('[data-studio-say]'); return n && !n.hidden ? n.textContent.trim() : ''; });
const pick = async (page, name) => { await page.evaluate((n) => { const b = [...document.querySelectorAll('.shell-sec-nav button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, name); await page.waitForTimeout(150); };
const NAME = { account: 'Your account', ai: 'AI in Studio', machines: 'Machines', standards: 'Firm standards' };
const goStudio = async (page) => { await page.click('[data-settings-tab="studio"]'); await page.waitForTimeout(250); };

for (const slug of APPS) {
  console.log('\n== ' + slug);
  let r = await open(slug, HUB_ANSWERS); await goStudio(r.page);
  await pick(r.page, NAME['ai']); await r.page.click('[data-studio-open="ai"]'); await r.page.waitForTimeout(2600);
  ok(JSON.stringify(await r.page.evaluate(() => window.__posts)) === JSON.stringify([['settings.open', { section: 'ai' }]]) && await r.page.evaluate(() => window.__hub) === 1, '[A] posts settings.open {ai} and asks for the hub');
  ok(await say(r.page) === '', '[A] the hub answered: no note');
  ok(!r.errors.length, '[A] no page errors', r.errors.join(' | ')); await r.ctx.close();

  r = await open(slug, HUB_SILENT); await goStudio(r.page);
  await pick(r.page, NAME['ai']); await r.page.click('[data-studio-open="ai"]'); await r.page.waitForTimeout(2600);
  let t = await say(r.page);
  ok(/Settings, then the Studio tab, then AI in Studio, then Connect your AI/.test(t) && !/did not answer/.test(t), '[B] nothing answered: the exact steps are said', t);
  await pick(r.page, NAME['machines']); await r.page.click('[data-studio-open="machines"]'); await r.page.waitForTimeout(2600);
  t = await say(r.page);
  ok(/then Machines\./.test(t), '[B] each section names its own path', t);
  await r.ctx.close();

  r = await open(slug, SUITE_NO_CHANNEL); await goStudio(r.page);
  ok(await r.page.evaluate(() => document.querySelectorAll('[data-studio-open]').length) === 4, '[C] the suite flag keeps the four buttons');
  await pick(r.page, NAME['ai']); await r.page.click('[data-studio-open="ai"]'); await r.page.waitForTimeout(300);
  t = await say(r.page);
  ok(/cannot reach the Studio window/.test(t) && /Connect your AI/.test(t) && !/did not answer/.test(t), '[C] a window with no channel says the steps at once', t);
  await r.ctx.close();

  r = await open(slug, ONE_APP); await goStudio(r.page);
  const d = await r.page.evaluate(() => ({ btns: document.querySelectorAll('[data-studio-open]').length, cfg: document.querySelector('[data-studio-config]')?.textContent || '',
    help: document.querySelector('[data-studio-help]')?.getAttribute('href') || '', secs: [...document.querySelectorAll('[data-settings-pane="studio"] legend')].map((l) => l.textContent.trim()) }));
  ok(d.btns === 0 && d.secs.join('|') === 'AI in Studio', '[D] a one-app copy has no hub buttons, only the AI section', JSON.stringify(d.secs));
  ok(/"@getcadcraft\/mcp"/.test(d.cfg) && /"--root"/.test(d.cfg) && /<folder>/.test(d.cfg), '[D] the file-server settings are shown', d.cfg);
  ok(/^\/tutorials\/basics\/connect-ai-(windows|macos|linux)$/.test(d.help), '[D] the help link', d.help);
  await r.page.fill('[data-studio-folder]', 'C:\\Users\\me\\Jobs'); await r.page.waitForTimeout(100);
  const cfg = await r.page.evaluate(() => document.querySelector('[data-studio-config]').textContent);
  let parsed = null; try { parsed = JSON.parse(cfg); } catch { /* checked below */ }
  ok(parsed && parsed.mcpServers.cadcraft.args.at(-1) === 'C:\\Users\\me\\Jobs' && parsed.mcpServers.cadcraft.command === 'npx', '[D] the typed folder is in valid JSON (backslashes escaped)', cfg);
  await r.page.click('[data-studio-copy]'); await r.page.waitForTimeout(300);
  ok(/Copied/.test(await say(r.page)), '[D] copy says it copied', await say(r.page));
  ok(!(await r.page.evaluate(() => document.body.innerText)).includes('Studio did not answer'), '[D] the circular sentence is nowhere');
  await r.page.screenshot({ path: path.join(process.env.SHOT_DIR || '/tmp', 'fx835-' + slug + '.png') });
  ok(!r.errors.length, '[D] no page errors', r.errors.join(' | ')); await r.ctx.close();

  const plain = await (async () => { const c = await browser.newContext({ viewport: { width: 1400, height: 900 } }); await c.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    const p = await c.newPage(); await p.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' }); await p.evaluate(() => document.querySelector('[data-settings-open]')?.click()); await p.waitForTimeout(500);
    const has = await p.evaluate(() => !!document.querySelector('[data-settings-tab="studio"]')); await c.close(); return has; })();
  ok(plain === false, '[E] a plain browser tab has no Studio tab');
}
await browser.close();
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

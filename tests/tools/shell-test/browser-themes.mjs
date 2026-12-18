#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-themes.mjs — Settings › Global › Color theme in the lab: make a theme from Light, see it live, keep it over a reload
 * before first paint, follow it in another app, flag low contrast, export / delete / import, leave the website alone.
 *
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/shell-test/browser-themes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.resolve('tmp/themes-shots');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true, colorScheme: 'light' });
await ctx.addCookies(labCookie());
const problems = [];
const watch = (p) => p.on('pageerror', (e) => problems.push(p.url() + ': ' + e.message));
const page = await ctx.newPage(); watch(page);
const URL1 = BASE + '/lab/cadcraft?workspace=pro-cad1';
const ready = async (p) => { await p.waitForFunction(() => window.ccShellSettingsAt && window.ccShellThemes && !document.documentElement.hasAttribute('data-cc-ws-boot'), null, { timeout: 90000 }); await p.waitForTimeout(1500); };
const openEd = async (p) => { await p.evaluate(() => window.ccShellSettingsAt('[data-theme-editor]')); await p.waitForSelector('[data-theme-saveas]', { state: 'visible' }); };
const tok = (p, n) => p.evaluate((n2) => getComputedStyle(document.documentElement).getPropertyValue('--' + n2).trim().toLowerCase(), n);
const bodyTok = (p, n) => p.evaluate((n2) => getComputedStyle(document.body).getPropertyValue('--' + n2).trim().toLowerCase(), n);
const painted = (p, hex) => p.evaluate((h) => { const rgb = 'rgb(' + [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)).join(', ') + ')';
  return [...document.querySelectorAll('body *')].filter((e) => !e.closest('dialog, input') && e.getClientRects().length && getComputedStyle(e).backgroundColor === rgb).length; }, hex);
const setColor = async (p, name, hex) => { await p.locator(`[data-theme-token="${name}"]`).fill(hex); };
const state = (p) => p.evaluate(() => { const g = JSON.parse(localStorage.getItem('cc-settings-global') || '{}'); return { theme: g.theme, names: Object.keys(g.themes || {}), tokens: (g.themes || {}).Sand && g.themes.Sand.tokens, attr: document.documentElement.getAttribute('data-cc-theme'), space: document.documentElement.getAttribute('data-space') }; });

await page.goto(URL1, { waitUntil: 'load' });
await ready(page);
ok(await page.evaluate(() => !document.documentElement.hasAttribute('data-cc-theme')), 'starts with the built-in colors');
const builtPanels = await painted(page, '#ffffff');
await openEd(page);
await page.locator('[data-theme-name]').fill('Sand');
await page.locator('[data-theme-base]').selectOption('paper');
await page.locator('[data-theme-saveas]').click();
let st = await state(page);
ok(st.theme === 'Sand' && st.attr === 'Sand' && st.space === 'paper', 'Sand saved from Light and in use', JSON.stringify(st));
await setColor(page, 'pro-panel', '#f1e4c6');
await setColor(page, 'sheet-2', '#f5ead0');
await setColor(page, 'sheet', '#efe3c4');
await setColor(page, 'action', '#7a4a12');
const red = await tok(page, 'layer-red');
await setColor(page, 'select', '#0a6b52');
await setColor(page, 'warn', '#7a5200');
await setColor(page, 'danger', '#5a1010');
ok(await bodyTok(page, 'pro-panel') === '#f1e4c6' && await tok(page, 'action') === '#7a4a12' && await tok(page, 'select') === '#0a6b52' && await tok(page, 'warn') === '#7a5200' && await tok(page, 'layer-red') === red, 'the colors change at once', await bodyTok(page, 'pro-panel'));
await page.screenshot({ path: path.join(SHOTS, '1-editor.png') });
ok((await page.locator('[data-theme-contrast]').getAttribute('data-ok')) === '1', 'no contrast warning for these colors', await page.locator('[data-theme-contrast]').innerText());
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
const n1 = await painted(page, '#f1e4c6');
ok(n1 > 0, 'panels are painted sand, no reload', 'elements ' + n1 + ', white panels before ' + builtPanels);
await page.screenshot({ path: path.join(SHOTS, '2-cadcraft-sand.png') });

// reload: the colors are there before the app's own scripts run
await page.route('**/*.{js,mjs}', (r) => r.abort());
await page.route(/\.(js|mjs)\?/, (r) => r.abort());
await page.reload({ waitUntil: 'domcontentloaded' });
ok(await tok(page, 'sheet-2') === '#f5ead0' && await tok(page, 'action') === '#7a4a12' && (await page.evaluate(() => document.documentElement.getAttribute('data-space'))) === 'paper', 'with every script file blocked the theme is already on (written into <head>)', await tok(page, 'sheet-2'));
await page.unrouteAll({ behavior: 'ignoreErrors' });
await ctx.addInitScript(() => { new MutationObserver((_, o) => { if (document.body) { window.__first = getComputedStyle(document.documentElement).getPropertyValue('--sheet-2').trim(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
await page.reload({ waitUntil: 'load' });
await ready(page);
ok((await page.evaluate(() => window.__first)) === '#f5ead0', 'reload: Sand already when <body> appears', await page.evaluate(() => window.__first));
ok((await state(page)).attr === 'Sand' && await bodyTok(page, 'pro-panel') === '#f1e4c6', 'still Sand after the app has loaded');

// another tab, another app
const bim = await ctx.newPage(); watch(bim);
await bim.goto(BASE + '/lab/bimcraft?workspace=pro-cad1', { waitUntil: 'load' });
await ready(bim);
ok((await state(bim)).attr === 'Sand' && await bodyTok(bim, 'pro-panel') === '#f1e4c6' && (await painted(bim, '#f1e4c6')) > 0, 'BimCraft in another tab is Sand too');
await bim.screenshot({ path: path.join(SHOTS, '3-bimcraft-sand.png') });
await openEd(page);
await setColor(page, 'pro-panel', '#e8d9b4');
await bim.waitForTimeout(800);
ok(await bodyTok(bim, 'pro-panel') === '#e8d9b4', 'a change in one tab reaches the other', await bodyTok(bim, 'pro-panel'));

// low contrast
await setColor(page, 'ink', '#d8ccae');
ok((await page.locator('[data-theme-contrast]').getAttribute('data-ok')) === '0' && /Text on Panels and cards: \d\.\d\d : 1/.test(await page.locator('[data-theme-contrast]').innerText()), 'low-contrast text is flagged', await page.locator('[data-theme-contrast]').innerText());
await page.bringToFront();
await page.locator('[data-theme-contrast]').scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(SHOTS, '4-contrast.png') });
const label = await page.evaluate(() => getComputedStyle(document.querySelector('.shell-theme-color span')).color);
ok(label === 'rgb(23, 32, 43)', 'the editor itself stays readable while text is flagged', label);
const delText = await page.evaluate(() => getComputedStyle(document.querySelector('[data-theme-delete] span')).color);
ok(delText === 'rgb(255, 255, 255)', 'the Delete button keeps its white label', delText);
await setColor(page, 'ink', '#2a2010');
// the darker side panel chosen in the other-tab step leaves its secondary text under 4.5 : 1: still listed, and the Text pair is gone
const after = await page.locator('[data-theme-contrast]').innerText();
ok(!/^Text on /m.test(after) && /Panel secondary text on Side panels/.test(after), 'a pair leaves the list when it is readable again; the others stay', after);
await setColor(page, 'pro-muted', '#3d4550');
ok((await page.locator('[data-theme-contrast]').getAttribute('data-ok')) === '1', 'and the flag goes when everything is readable', await page.locator('[data-theme-contrast]').innerText());

await page.bringToFront();
// export, delete, import
const want = (await state(page)).tokens;
const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-theme-export]').click()]);
const file = path.join(os.tmpdir(), 'mw971-' + dl.suggestedFilename());
await dl.saveAs(file);
const j = JSON.parse(fs.readFileSync(file, 'utf8'));
ok(dl.suggestedFilename() === 'Sand.theme.json' && j.name === 'Sand' && j.base === 'paper' && j.tokens.action === '#7a4a12', 'export', dl.suggestedFilename());
await page.locator('[data-theme-delete]').click();
ok((await state(page)).theme === 'Sand', 'one click on Delete only asks');
await page.locator('[data-theme-delete]').click();
st = await state(page);
ok(st.theme === '' && st.names.length === 0 && st.attr === null && await tok(page, 'action') !== '#7a4a12', 'deleted: built-in colors', JSON.stringify(st));
await page.locator('[data-theme-file]').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'color-theme', version: 1, name: 'Bad', base: 'paper', tokens: { ink: 'url(x)' } })) });
await page.waitForTimeout(400);
ok(/is not a color/.test(await page.locator('[data-theme-msg]').innerText()) && (await state(page)).names.length === 0, 'a file with something else than a color is refused', await page.locator('[data-theme-msg]').innerText());
await page.locator('[data-theme-file]').setInputFiles(file);
await page.waitForTimeout(600);
st = await state(page);
ok(st.theme === 'Sand' && st.attr === 'Sand' && JSON.stringify(st.tokens) === JSON.stringify(want), 'import: Sand is back', JSON.stringify(st));

// reset colors, Light / Dark turn it off, back again from the list
await page.locator('[data-theme-reset]').click();
ok(Object.keys((await state(page)).tokens).length === 0 && await tok(page, 'action') !== '#7a4a12', 'Reset colors');
await page.locator('[data-theme-file]').setInputFiles(file);
await page.waitForTimeout(600);
ok((await state(page)).theme === 'Sand 2', 'a second import of the same name is kept beside the first');
await page.locator('[data-theme-use]').selectOption('');
ok((await state(page)).attr === null, '"Built-in colors" turns it off');
await page.locator('[data-theme-use]').selectOption('Sand 2');
ok((await state(page)).attr === 'Sand 2' && await tok(page, 'action') === '#7a4a12', 'picking it again turns it on');
await page.evaluate(() => window.ccShellSettingsAt('input[name="theme"]') || document.querySelector('[data-app-settings] input[name="theme"][value="model"]').closest('fieldset').scrollIntoView());
ok(await page.evaluate(() => ![...document.querySelectorAll('[data-app-settings] input[name="theme"]')].some((r) => r.checked)), 'with a theme on, none of Light / Dark / System is picked');
await page.locator('[data-app-settings] input[name="theme"][value="model"]').check({ force: true });
st = await state(page);
ok(st.attr === null && st.space === 'model' && st.theme === '' && st.names.includes('Sand 2') && await tok(page, 'sheet') === '#1d232b', 'choosing Dark turns the theme off and keeps it saved', JSON.stringify(st));
await page.locator('[data-app-settings] input[name="theme"][value="paper"]').check({ force: true });
ok((await state(page)).attr === null && await page.locator('[data-app-settings] input[name="theme"][value="paper"]').isChecked(), 'choosing Light stays the plain Light');

// the sun and moon in the app bar turn a theme off too
await openEd(page);
await page.locator('[data-theme-use]').selectOption('Sand 2');
const sun = await page.evaluate(() => { const b = document.querySelector('.space-toggle button[value="model"]'); if (!b) return false; b.click(); return true; });
await page.waitForTimeout(600);
st = await state(page);
if (sun) ok(st.attr === null && st.theme === '' && st.space === 'model', 'the moon button turns the theme off', JSON.stringify(st));
else console.log('  note: no sun / moon buttons on this page');
if (sun) await page.evaluate(() => document.querySelector('.space-toggle button[value="paper"]').click());

// Reset in Settings keeps the saved themes
await openEd(page);
await page.locator('[data-theme-use]').selectOption('Sand 2');
await page.locator('[data-settings-reset]').click();
st = await state(page);
ok(st.attr === null && st.names.length === 2, 'Settings reset turns it off and keeps the saved themes', JSON.stringify(st));

// the website looks as before
await openEd(page);
await page.locator('[data-theme-use]').selectOption('Sand 2');
const site = await ctx.newPage(); watch(site);
await site.goto(BASE + '/pricing', { waitUntil: 'load' });
ok(await site.evaluate(() => !document.documentElement.hasAttribute('data-cc-theme') && !document.getElementById('cc-theme-style') && !window.ccTheme), '/pricing has no theme code on it');
ok(await tok(site, 'sheet-2') === '#ffffff' && await tok(site, 'action') !== '#7a4a12', '/pricing keeps its own colors', await tok(site, 'sheet-2') + ' ' + await tok(site, 'action'));

// leave this browser profile as found
await page.locator('[data-theme-use]').selectOption('');
ok(problems.length === 0, 'no page errors', problems.join(' | '));
console.log(`${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

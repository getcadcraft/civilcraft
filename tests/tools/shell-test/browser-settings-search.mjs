#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-settings-search.mjs: MW.11 on the lab pages (headless Chromium): the search box at the top of Settings.
 *   node tools/shell-test/browser-settings-search.mjs [--apps partcraft,cadcraft,bimcraft] [--out <dir>] [--state <file>]
 * For each app: open Settings (Ctrl+,), type a word held by a label, one held only by help text, and one held by a section name;
 * read back which sections and rows stay, that a section folded in the list is shown, that a <details> opens and goes back,
 * that nonsense says "No settings match", that Esc clears (and the dialog stays open), a second Esc closes it, and that a tab
 * click ends the search. Uses a saved staff session (--state) because every fresh sign-in counts against the sign-in limit.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'partcraft,cadcraft,bimcraft').split(',');
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw11')));
fs.mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };
const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');
async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    await p.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'domcontentloaded' });
    const live = !/\/login/.test(new URL(p.url()).pathname);
    await p.close();
    if (live) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  await c.storageState({ path: STATE });
  return c;
}

// what a page shows now: the fieldsets in view (legend text), rows kept in them
const view = (page) => page.evaluate(() => {
  const d = document.querySelector('dialog[data-app-settings]');
  const vis = (e) => e.getClientRects().length > 0;
  const sets = [...d.querySelectorAll('fieldset.shell-set')].filter(vis);
  return {
    open: d.open, searching: d.classList.contains('shell-searching'),
    sets: sets.map((f) => (f.querySelector(':scope > legend')?.textContent || '').trim()),
    leaves: sets.reduce((n, f) => n + [...f.querySelectorAll('label, p, .shell-row')].filter(vis).length, 0),
    nav: vis(d.querySelector('.shell-sec-nav')),
    none: (() => { const n = d.querySelector('[data-settings-search-none]'); return n && !n.hidden ? n.textContent : ''; })(),
    msg: d.querySelector('[data-settings-search-msg]')?.textContent || '',
    value: d.querySelector('[data-settings-search]')?.value,
  };
});

try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
  for (const app of APPS) {
    console.log('== ' + app);
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    await page.goto(`${BASE}/lab/${app}?space=paper`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('dialog[data-app-settings][data-shell-search]', { state: 'attached', timeout: 60000 });
    await page.waitForFunction(() => document.querySelector('[data-settings-search]'), null, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.keyboard.press('Control+Comma');
    await page.waitForFunction(() => document.querySelector('dialog[data-app-settings]')?.open, null, { timeout: 15000 });
    const box = page.locator('[data-settings-search]');
    ok(await box.isVisible(), 'search box visible at the top of Settings');
    const base = await view(page);
    ok(!base.searching && base.nav && base.sets.length === 1, `before: list shown, one section in view (${base.sets})`);

    // a word held by a label (Theme section), typed like a person
    await box.click(); await page.keyboard.type('theme', { delay: 20 }); await page.waitForTimeout(300);
    let v = await view(page);
    ok(v.searching && !v.nav && v.sets.length >= 1, `"theme": search mode, list steps aside, sections: ${v.sets.join(' | ')}`);
    ok(v.sets.some((s) => /theme|appearance/i.test(s)) && v.leaves > 0 && /match/.test(v.msg), `"theme": a theme section with ${v.leaves} rows; "${v.msg}"`);
    await page.screenshot({ path: path.join(OUT, `${app}-theme.png`) });

    // a word that is only in help text: the setting's hint, not its title (Settings > Global > Tooltips line)
    await box.fill(''); await page.keyboard.type('theme, language, sizes', { delay: 20 }); await page.waitForTimeout(300);
    v = await view(page);
    ok(v.sets.length >= 1 && v.leaves >= 1 && v.leaves <= 3, `"theme, language, sizes" (a hint line only): ${v.sets.join(' | ')} / ${v.leaves} rows`);
    await page.screenshot({ path: path.join(OUT, `${app}-help-text.png`) });

    // narrowing: fewer rows with more words
    await box.fill('toolbar'); await page.waitForTimeout(250);
    const a = await view(page);
    await box.fill('toolbar labels'); await page.waitForTimeout(250);
    const b = await view(page);
    ok(a.leaves >= b.leaves && b.leaves >= 1, `"toolbar" ${a.leaves} rows, "toolbar labels" ${b.leaves} rows`);

    // a folded <details> holding a match opens, and goes back when cleared
    const det = await page.evaluate(() => {
      const d = document.querySelector('dialog[data-app-settings]');
      const f = [...d.querySelectorAll('[data-settings-pane] details')].find((x) => !x.closest('.shell-dlg-ver') && !x.open && x.querySelector('input, select, label, p'));
      if (!f) return null;
      const w = [...f.querySelectorAll('label, p, button')].map((n) => n.textContent.trim()).find((t) => t.length > 5);
      return w ? { word: w.split(/\s+/)[0].replace(/[^\p{L}\p{N}]/gu, ''), idx: [...d.querySelectorAll('details')].indexOf(f) } : null;
    });
    if (det && det.word.length > 3) {
      await box.fill(det.word); await page.waitForTimeout(300);
      const o = await page.evaluate((i) => document.querySelectorAll('dialog[data-app-settings] details')[i].open, det.idx);
      await box.fill(''); await page.waitForTimeout(200);
      const c = await page.evaluate((i) => document.querySelectorAll('dialog[data-app-settings] details')[i].open, det.idx);
      ok(o === true && c === false, `folded <details> opened by "${det.word}" (${o}) and closed again on clear (${!c})`);
    } else {
      // no app has a folded <details> in Settings today: add one the way an add-on's section could, and look for its inner word
      await page.evaluate(() => { const fs = document.querySelector('dialog[data-app-settings] [data-settings-pane="general"] fieldset.shell-set'); const d = document.createElement('details'); d.setAttribute('data-test-fold', ''); d.innerHTML = '<summary>Advanced extras</summary><label class="shell-row"><input type="checkbox"> <span>Quokkafrobnicate widget</span></label><p class="shell-hint-text">Other line</p>'; fs.appendChild(d); });
      await page.waitForTimeout(150);
      await box.fill('quokkafrobnicate'); await page.waitForTimeout(400);
      const r = await page.evaluate(() => { const d = document.querySelector('[data-test-fold]'); const vis = (e) => e.getClientRects().length > 0; return { open: d.open, label: vis(d.querySelector('label')), other: vis(d.querySelector('p')) }; });
      await box.fill(''); await page.waitForTimeout(200);
      const c = await page.evaluate(() => document.querySelector('[data-test-fold]').open);
      ok(r.open && r.label && !r.other && c === false, `folded <details> added late opens for its match (${JSON.stringify(r)}), non-matching line hidden, closed again on clear`);
      await page.evaluate(() => document.querySelector('[data-test-fold]').remove());
    }

    // nothing matches
    await box.fill('zzqxv'); await page.waitForTimeout(300);
    v = await view(page);
    ok(/No settings match/.test(v.none) && v.sets.length === 0, `nonsense: "${v.none}", no section shown`);
    await page.screenshot({ path: path.join(OUT, `${app}-none.png`) });

    // Esc clears and keeps the dialog; a second Esc closes it
    await box.focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    v = await view(page);
    ok(v.open && v.value === '' && !v.searching && v.nav && v.sets.length === 1, `Esc: box empty, dialog still open, list back (${v.sets})`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(!(await view(page)).open, 'second Esc closes the dialog');

    // reopen: empty box; a tab click ends a search
    await page.keyboard.press('Control+Comma');
    await page.waitForFunction(() => document.querySelector('dialog[data-app-settings]')?.open);
    ok((await view(page)).value === '', 'reopened: box empty');
    await box.fill('mouse'); await page.waitForTimeout(250);
    const tab = page.locator('dialog[data-app-settings] [data-settings-tab]').first();
    if (await tab.count()) { await tab.click(); await page.waitForTimeout(250); v = await view(page); ok(!v.searching && v.value === '' && v.sets.length === 1, 'a tab click ends the search'); }
    ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' / ') : ''));
    await page.close();
  }
  await ctx.close();
} catch (e) { fail++; console.log('  FAIL  ' + (e.stack || e)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

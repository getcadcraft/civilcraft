#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-basis.mjs — Design checks: every finding says what it rests on (0.14 MW.595), in the lab: headless, real clicks.
 *   node tools/bimcraft-test/browser-basis.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session sxtags), so the shared admin-login
 * throttle is never touched. Fails on any console error. Opens the showcase house (fixtures/showcase/bimcraft-house.ifc).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimbasis'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() === 429) console.log('  429: ' + r.url()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /, 90000);
  await page.evaluate(() => { try { localStorage.removeItem(Object.keys(localStorage).find((k) => /design.*limits/i.test(k)) || 'x'); } catch (e) { /* none */ } });

  console.log('== 1. our own findings: our starting figure; a typed limit: your figure');
  await page.click('[data-rtab="design"]');
  await page.waitForSelector('[data-design-group]');
  // a tight head room over every opening forces findings of a kind that rests on a limit
  await page.click('[data-design-limits] summary');
  for (const k of ['topRoom', 'endRoom', 'stairWidth', 'headroom']) { await page.fill('[data-design-limit="' + k + '"]', k === 'stairWidth' ? '2000 mm' : k === 'headroom' ? '4000 mm' : '1900 mm'); await page.press('[data-design-limit="' + k + '"]', 'Enter'); await page.waitForTimeout(500); }
  const rows = await page.$$eval('[data-design-finding]', (l) => l.filter((x) => ['openings', 'rooms', 'stairs', 'edges', 'living'].includes(x.dataset.source)).map((x) => ({ id: x.dataset.designFinding, basis: x.querySelector('[data-design-basis]')?.textContent || null })));
  console.log('  rows: ' + JSON.stringify(rows) + ' limits: ' + await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => /limit/i.test(k))))));
  ok(rows.length > 0, rows.length + ' own findings listed');
  ok(rows.every((r) => r.basis && r.basis.length > 5), 'each of our findings has a basis line', JSON.stringify(rows.filter((r) => !r.basis).slice(0, 3)));
  ok(rows.some((r) => /our starting figure, not from a standard/.test(r.basis || '')), 'one says "our starting figure, not from a standard"');
  const yours = rows.filter((r) => /^(nearhead|nearend|stairnarrow|stairhead):/.test(r.id));
  ok(yours.length > 0 && yours.every((r) => /your figure/.test(r.basis)), 'the opening findings, over a typed limit, say "your figure": ' + yours.length, JSON.stringify(yours.slice(0, 2)));
  await shot(page, 'basis-own');

  console.log('== 2. the Dome generator: its findings show their method');
  await page.waitForFunction(() => !!window.ccAddons?.list().some((x) => x.id === 'dome'), null, { timeout: 30000 });
  await page.evaluate(() => window.ccAddons.loader.setEnabled('dome', true));
  await page.waitForFunction(() => !!window.ccDome && !!document.querySelector('[data-rtab="addon-dome-dome"]'), null, { timeout: 30000 });
  await page.click('[data-rtab="addon-dome-dome"]');
  await page.waitForFunction(() => !!window.ccDome.panel && !!document.querySelector('[data-dome-panel] svg.dome-pic'), null, { timeout: 30000 });
  await page.evaluate(() => window.ccDome.panel.set({ openings: [{ kind: 'door', az: 0, width: 1000, height: 2100, sill: 0 }] }));
  await page.waitForTimeout(2500);
  await page.click('[data-rtab="design"]');
  await page.waitForSelector('[data-design-group="dome"] [data-design-finding]', { timeout: 30000 });
  const dr = await page.$$eval('[data-design-group="dome"] [data-design-finding]', (l) => l.map((x) => x.querySelector('[data-design-basis]')?.textContent || null));
  ok(dr.length > 0 && dr.every((x) => /method/i.test(x || '')), 'dome findings (' + dr.length + ') each name their method', JSON.stringify(dr.slice(0, 2)));
  await shot(page, 'basis-dome');

  console.log('== 3. the Problems flag: the same line');
  const prob = await page.evaluate(() => (window.ccProblems?.store?.list({ accepted: 'show' }) || []).filter((p) => /^design\./.test(p.code || '')).map((p) => p.text));
  ok(prob.length > 0 && prob.every((x) => /Basis: |Basis not given/.test(x)), 'design entries in Problems end with a basis (' + prob.length + ')', JSON.stringify(prob.slice(0, 1)).slice(0, 300));

  console.log('== 4. an add-on that gives no basis: "Basis not given"');
  const nb = await page.evaluate(async () => {
    const base = '/assets/apps/bimcraft/dev/', txt = await (await fetch(base + 'design-checks-ui.js', { cache: 'force-cache' })).text();   // the page's own import names the versioned file: the same module instance
    const m = /design-hook\.js(\?v=\d+)?/.exec(txt), url = m ? base + m[0] : null;
    if (!url) return 'no module url';
    const H = await import(url);
    H.setDesignProvider({ id: 'nobasis', label: 'Test add-on', check: () => ({ findings: [{ id: 'nb:1', level: 'look', title: 'A test finding', why: 'Why.' }, { id: 'nb:2', level: 'look', title: 'Another', why: 'Why.', basis: { kind: 'clause', text: 'Test document, clause 1.2', doc: 'Test document', clause: '1.2' } }] }) });
    return 'ok';
  });
  ok(nb === 'ok', 'test provider added', nb);
  await page.waitForSelector('[data-design-finding="nb:1"]', { timeout: 10000 });
  ok(/Basis not given/.test(await page.textContent('[data-design-finding="nb:1"] [data-design-basis]')), 'no basis: "Basis not given"');
  ok(/Test document, clause 1\.2/.test(await page.textContent('[data-design-finding="nb:2"] [data-design-basis]')), 'a clause basis shows the document and clause');
  await shot(page, 'basis-test-addon');
} catch (e) {
  ok(false, 'ran to the end', e.message);
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
process.exit(fail ? 1 : 0);

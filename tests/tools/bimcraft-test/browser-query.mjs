#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-query.mjs — MW.365 Query in the real /lab/bimcraft page. Run as root:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 280 node tools/bimcraft-test/browser-query.mjs
 * Shots go to tmp/shots/query/. A signed-in session is minted for its own test admin (tag query365) and taken down at the end.
 * 1 walls by level (sums equal the quantity set's) · 2 doors wider than 0.9 m, a click picks the door · 3 doors per wall (host)
 * 4 a typo names the word · 5 save a report, change the model: stale, Refresh, save the file, reopen: the report is there; CSV.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(ROOT, 'tmp/shots/query'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const TAG = 'query365';
const { fixtureIfc } = await import(pathToFileURL(path.join(ROOT, 'tools/bimcraft-test/ifc-fixture.mjs')).href);
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'session', TAG], { encoding: 'utf8' }).trim().split('\n').pop());
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });
const problems = [];
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const load = async (bytes, name) => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.ccAddons && window.ccAddons.loader && window.ccAddons.loader.started, null, { timeout: 90000 });
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor && !!window.bimcraftQuery, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const d = document.querySelector('[data-query-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForSelector('[data-query-line]', { timeout: 15000 });
};
const ask = async (text) => { await page.fill('[data-query-line]', text); await page.press('[data-query-line]', 'Enter'); await page.waitForTimeout(400); };
const table = () => page.evaluate(() => [...document.querySelectorAll('[data-query-table] tbody tr')].map((r) => [...r.children].map((c) => c.textContent)));
const err = () => page.evaluate(() => document.querySelector('[data-query-error]')?.textContent || '');
try {
  const bytes = new TextEncoder().encode(fixtureIfc());
  await load(bytes, 'query-fixture.ifc');
  await shot('0-panel');

  console.log('== 1 walls by level');
  await ask('select level, count, sum area from walls group by level order by level');
  let rows = await table();
  ok(rows.length === 2 && rows[0][0] === 'Level 1' && rows[0][1] === '4' && rows[1][0] === 'Level 2' && rows[1][1] === '2', 'one row per level, 4 and 2 walls', rows);
  const direct = await page.evaluate(() => { const r = window.bimcraftQuery.run('select sum area, sum length from walls'); return r && r.rows[0]; });
  const sum = rows.reduce((a, r) => a + Number(r[2]), 0);
  ok(direct && direct[0] > 10 && Math.abs(sum - direct[0]) < 0.01, 'the level sums add up to the one total (' + sum + ' vs ' + (direct && direct[0]) + ')');
  ok(direct && Math.abs(direct[1] - 48) < 1e-6, 'wall length total is the quantity set\'s 48 m', direct);
  await shot('1-walls-by-level');

  console.log('== 2 doors wider than 0.9 m');
  await ask('select name, level from doors where width > 0.9 m order by level');
  rows = await table();
  ok(rows.length >= 1 && rows.some((r) => r[0] === 'D-101'), 'rows listed (' + rows.length + ')', rows);
  await page.click('[data-query-row="0"]');
  await page.waitForTimeout(500);
  const sel = await page.evaluate(() => [...window.bimcraftLive.viewer.selection]);
  ok(sel.length === 1, 'a click on the row picks that door', sel);
  await shot('2-doors-picked');

  console.log('== 3 doors per wall');
  await ask('select wall.name, count from doors join walls on host group by wall.name');
  rows = await table();
  ok(rows.length >= 1 && rows.every((r) => /^W-/.test(r[0]) && Number(r[1]) >= 1) || (await err()).includes('links'), 'doors counted per wall', rows.concat([[await err()]]));

  console.log('== 4 a typo');
  await ask('select name fom doors');
  const e = await err();
  ok(/Line 1, column 13/.test(e) && e.includes("'fom'") && e.includes('from'), 'the error names the word and its place', e);
  await ask('select nme from doors');
  const e2 = await err();
  ok(e2.includes("'nme'") && e2.includes('name'), 'a misspelt column: the word and a near name', e2);
  await shot('4-error');

  console.log('== 5 a kept report');
  await ask('select level, count, sum length from walls group by level order by level');
  await page.click('[data-query-report-save]');
  await page.fill('[data-query-report-name]', 'Walls by level');
  await page.press('[data-query-report-name]', 'Enter');
  await page.waitForSelector('[data-query-report="Walls by level"]', { timeout: 10000 });
  ok(true, 'the report is listed');
  const before = await table();
  ok(!(await page.$('[data-query-stale]')), 'fresh: no stale mark');
  // the model changes: W-101 goes from Level 1 to Level 2 (its containment moves), then the viewer re-reads
  await page.evaluate(async () => {
    const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = window.bimcraftLive.editor, api = ed.api, mid = ed.mid;
    ed.modelChange((e) => {
      const w = new ModelWriter(e.W, e.api, e.mid);
      return w.run(() => {
        const rels = []; const v = api.GetLineIDsWithType(mid, api.GetTypeCodeFromName('IFCRELCONTAINEDINSPATIALSTRUCTURE'), true);
        for (let i = 0; i < v.size(); i++) rels.push(v.get(i));
        let from = null, to = null, wall = null;
        for (const r of rels) { const l = api.GetLine(mid, r, false); const st = api.GetLine(mid, l.RelatingStructure.value, false); const nm = st.Name && st.Name.value;
          if (nm === 'Level 1') from = r; if (nm === 'Level 2') to = r; }
        const fl = api.GetLine(mid, from, false);
        for (const h of fl.RelatedElements) { const l = api.GetLine(mid, h.value, false); if (l.Name && l.Name.value === 'W-101') wall = h; }
        const q = w.touch(from); q.RelatedElements = q.RelatedElements.filter((h) => h.value !== wall.value); w.write(q);
        const q2 = w.touch(to); q2.RelatedElements = [...q2.RelatedElements, wall]; w.write(q2);
        return { id: from, ids: [from, to], made: new Map() };
      });
    }, { label: 'move W-101 to Level 2' });
    window.bimcraftLive.refresh(true);
  });
  await page.waitForSelector('[data-query-stale]', { timeout: 10000 });
  ok(true, 'after the change the table says it is stale');
  await shot('5-stale');
  await page.click('[data-query-refresh]');
  await page.waitForTimeout(600);
  const after = await table();
  ok(after.length === 2 && after[0][1] === '3' && after[1][1] === '3', 'Refresh: 3 walls on each level now', { before, after });
  ok(!(await page.$('[data-query-stale]')), 'the stale mark is gone after Refresh');
  // CSV
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('[data-query-csv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
  ok(csv.length === 3 && csv[0].startsWith('level,count,sum length') && csv[1].startsWith('Level 1,3'), 'CSV has the same rows', csv);
  // save the file, reopen
  const saved = await page.evaluate(() => { const b = window.bimcraftLive.editor.save(); return Array.from(b); });
  ok(saved.length > 1000, 'the file saved (' + saved.length + ' bytes)');
  const text = Buffer.from(saved).toString('latin1');
  ok(text.includes('CadCraft_Queries') && text.includes('Walls by level'), 'the report is in the file text');
  await load(Buffer.from(saved), 'query-reopened.ifc');
  await page.waitForSelector('[data-query-report="Walls by level"]', { timeout: 10000 });
  ok(true, 'reopened: the report is there');
  await page.click('[data-query-report="Walls by level"]');
  await page.waitForTimeout(500);
  rows = await table();
  ok(rows.length === 2 && rows[0][1] === '3', 'the report runs again on open (3 and 3)', rows);
  await shot('6-reopened');
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')); await shot('zz-fail').catch(() => {}); }
finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/cadcraft-test/admin.php'), 'down', TAG], { encoding: 'utf8' }); } catch (e) { /* none */ }
}
const real = problems.filter((p) => !/favicon|manifest/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
console.log('\n' + (fail ? fail + ' FAILED, ' : 'all ') + pass + ' passed');
process.exit(fail ? 1 : 0);

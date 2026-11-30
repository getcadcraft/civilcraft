#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-roadstd.mjs — fx367-12, 0.12 FX.367 in the real /lab page: choose ICTAAL, ICTAVRU or ARP in an alignment's properties, see the findings with their
 * citations on a made-up alignment, and the same findings in the shell's Problems list.
 *   Run as root: nice -n 10 timeout 300 node tools/civilcraft-test/browser-roadstd.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(REPO, 'tmp/shots/civilcraft-roadstd'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'cv11'], { encoding: 'utf8' }) || '{}');
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 200)); });
  await page.goto('https://getcadcraft.com/lab/civilcraft?space=paper', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await page.click('[data-sample]'); await page.waitForSelector('[data-import][open]'); await page.click('[data-imp-ok]');
  await page.waitForFunction(() => window.civilcraft.project.points.length === 276);
  await page.evaluate(() => { window.civilcraft.project.change('units', (s) => { s.units = 'm'; }); window.civilcraft.command('fit'); });
  await page.waitForTimeout(400);
  const aid = await page.evaluate(() => {
    const p = window.civilcraft.project, id = p.nextId('a'), b = p.eg().surface.bounds, x0 = b.minX + 40, y0 = (b.minY + b.maxY) / 2;
    p.change('alignment', (s) => { s.alignments.push({ id, name: 'Test road', start: 0, pis: [{ x: x0, y: y0, r: 0 }, { x: x0 + 700, y: y0, r: 300 }, { x: x0 + 700 + 500 * Math.cos(Math.PI / 6), y: y0 + 500 * Math.sin(Math.PI / 6), r: 0 }],
      pvis: [{ sta: 0, z: 100 }, { sta: 300, z: 121, L: 200 }, { sta: 700, z: 100 }] }); });
    return id;
  });
  await page.evaluate((id) => window.civilcraft.select({ kind: 'alignment', id }), aid);
  await page.waitForTimeout(600);
  const open3 = (name) => page.evaluate((n) => { const h = [...document.querySelectorAll('h3')].find((x) => x.textContent.trim() === n); h?.click(); }, name);
  await open3('Check against a national standard'); await page.waitForTimeout(300);
  ok(await page.$('#cv-rdstd-std') !== null, 'the block is in the alignment properties');
  const opts = await page.$$eval('#cv-rdstd-std option', (o) => o.map((x) => x.value));
  ok(opts.join() === ',ictaal-2015,ictavru-2009,arp-1994', 'the list offers ICTAAL, ICTAVRU and ARP', opts);
  // ARP: nothing entered, said why
  await page.selectOption('#cv-rdstd-std', 'arp-1994'); await page.waitForTimeout(300);
  const arpTxt = await page.$eval('[data-rdstd-status]', (e) => e.textContent);
  ok(/No value entered/.test(arpTxt) && /not available/.test(arpTxt), 'ARP says no value is entered and why', arpTxt);
  ok(await page.$$eval('#cv-rdstd-cat option', (o) => o.length) === 1, 'ARP offers no category');
  await page.selectOption('#cv-rdstd-std', 'ictaal-2015'); await page.waitForTimeout(300);
  ok(/Not yet checked by a road engineer/.test(await page.$eval('[data-rdstd-status]', (e) => e.textContent)), 'ICTAAL shows the unchecked status line');
  const cats = await page.$$eval('#cv-rdstd-cat option', (o) => o.map((x) => x.value));
  ok(cats.includes('L1') && cats.includes('L2') && cats.includes('R70'), 'ICTAAL categories listed', cats);
  const pick = async (std, cat) => {
    if (await page.$eval('#cv-rdstd-std', (e) => e.value) !== std) { await page.selectOption('#cv-rdstd-std', std); await page.waitForTimeout(250); }
    await page.selectOption('#cv-rdstd-cat', cat); await page.waitForTimeout(700);
    return page.evaluate(() => ({ n: document.querySelector('[data-rdstd-findings]')?.dataset.rdstdFindings, rules: [...document.querySelectorAll('[data-rdstd-rule]')].map((e) => e.dataset.rdstdRule), text: [...document.querySelectorAll('[data-rdstd-rule]')].map((e) => e.textContent).join(' | '), values: document.querySelector('[data-rdstd-values]')?.textContent || '' }));
  };
  const L2 = await pick('ictaal-2015', 'L2');
  ok(L2.rules.includes('rdstd.rmin') && L2.rules.includes('rdstd.nospiral') && L2.rules.includes('rdstd.grade') && L2.rules.includes('rdstd.crest'), 'ICTAAL L2: radius, transition, grade and crest findings', L2.rules);
  ok(/Tableau 3-1/.test(L2.text) && /p\. 16/.test(L2.text) && /Tableau 3-2/.test(L2.text) && /p\. 17/.test(L2.text), 'each finding names its table and page', L2.text.slice(0, 400));
  ok(/600|400/.test(L2.values) && /Tableau 3-1/.test(L2.values) && /PDF page 18/.test(L2.values), 'the value list shows the numbers with page and PDF page');
  const saved = await page.evaluate((id) => window.civilcraft.project.state.alignments.find((a) => a.id === id).roadStd, aid);
  ok(saved && saved.id === 'ictaal-2015' && saved.cat === 'L2', 'the choice is stored on the alignment', saved);
  await page.waitForFunction(() => window.ccProblems?.store.list().some((p) => p.code === 'rdstd.rmin'), null, { timeout: 8000 }).catch(() => {});
  const pr = await page.evaluate(() => window.ccProblems?.store.list().filter((p) => /^rdstd\./.test(p.code)).map((p) => ({ code: p.code, text: p.text, req: p.req, found: p.found })));
  ok(pr && pr.some((p) => p.code === 'rdstd.rmin' && p.found?.value === 300 && p.req?.value === 400 && /Tableau 3-1/.test(p.text)), 'the shell Problems list carries the finding with value and citation', pr && pr.map((p) => p.code));
  const L1 = await pick('ictaal-2015', 'L1');
  ok(L1.rules.includes('rdstd.rmin') && /600 m/.test(L1.text), 'ICTAAL L1: minimum is 600', L1.text.slice(0, 200));
  const B70 = await pick('ictaal-2015', 'B70-ramp');
  ok(!B70.rules.includes('rdstd.rmin'), 'ICTAAL one-lane 70 km/h ramp (Rm 125): R 300 is not under the minimum', B70.rules);
  const A80 = await pick('ictavru-2009', 'A80');
  ok(A80.rules.includes('rdstd.rmin') === false && A80.rules.includes('rdstd.nospiral') && /ICTAVRU/.test(A80.text) && /p\. 29|p\. 30/.test(A80.text), 'ICTAVRU A 80: R 300 is above Rm 240 but under 400, so a transition is asked; cites ICTAVRU', A80.rules.join() + ' ' + A80.text.slice(0, 300));
  ok(/ICTAVRU/.test(await page.$eval('[data-rdstd-status]', (e) => e.textContent + (document.querySelector('[data-rdstd-status]')?.nextElementSibling?.textContent || ''))), 'status block names ICTAVRU');
  const U60 = await pick('ictavru-2009', 'U60');
  ok(U60.rules.every((r) => r !== 'rdstd.rmin') && U60.rules.includes('rdstd.grade') === true, 'ICTAVRU U 60: R 300 passes; the 21 m rise in 300 m (7 %) is over 6 %', U60.rules);
  await page.evaluate(() => document.querySelector('#cv-rdstd-std')?.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'ictavru-u60.png') });
  await page.selectOption('#cv-rdstd-std', ''); await page.waitForTimeout(500);
  const none = await page.evaluate((id) => window.civilcraft.project.state.alignments.find((a) => a.id === id).roadStd, aid);
  ok(none === undefined, 'choosing no standard clears it');
  await page.evaluate(() => window.civilcraft.project.undo()); await page.waitForTimeout(300);
  ok(await page.evaluate((id) => !!window.civilcraft.project.state.alignments.find((a) => a.id === id).roadStd, aid), 'one undo brings the choice back');
  ok(problems.length === 0, 'no page errors', problems);
} finally {
  await browser.close();
  admin('down');
}
console.log('civilcraft roadstd page: ' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

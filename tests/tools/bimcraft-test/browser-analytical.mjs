#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-analytical.mjs — the analytical model shown, locked, saved as JSON and written into the IFC (MW.388), in the lab.
 *   node tools/bimcraft-test/browser-analytical.mjs        (run as root; uses tools/frame/admin.php for the test admin)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(x).slice(0, 200) : '')); } };
const DC = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const dl = (f) => import(pathToFileURL(path.join(DC, f)).href);
(await dl('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(DC, 'lang/en.json'), 'utf8')) });
fs.mkdirSync(path.join(ROOT, 'tmp/mw388'), { recursive: true });
const ifcFile = path.join(ROOT, 'tmp/mw388/Frame sample.ifc');
{
  const { sampleModel } = await dl('sample.js'), { writeIfc } = await dl('ifc.js'), { build } = await dl('build.js'), { markParts, markFootings } = await dl('marks.js'), { bendingSchedule } = await dl('rebar.js');
  const st = sampleModel().state || sampleModel(), built = build(st), marks = markParts(built, { perPhase: false });
  marks.footingMark = markFootings(st.footings, { perPhase: false });
  fs.writeFileSync(ifcFile, writeIfc(st, built, marks, bendingSchedule(st.footings), { now: new Date('2026-10-16T00:00:00Z') }));
}
const { chromium } = await import('playwright-core');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const exe = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1])).map((d) => path.join(cache, d, 'chrome-linux64/chrome')).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(ROOT, 'tools/frame/admin.php'), cmd], { encoding: 'utf8' }));
const SESSION = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const issues = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ck = SESSION.cookie.split('=');
  await ctx.addCookies([{ name: ck[0], value: ck.slice(1).join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.assistants.bimcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); } catch { /* */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  const openIfc = async (pg, file) => {
    await pg.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await pg.setInputFiles('[data-file]', file);
    await pg.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
    await pg.click('[data-rtab="analysis"]');
    await pg.waitForSelector('[data-fa-am]', { timeout: 20000 });
  };
  const counts = async (pg) => pg.$eval('[data-fa-am-counts]', (e) => e.textContent);
  await openIfc(page, ifcFile);
  // 1. show before any run
  ok(!(await page.evaluate(() => window.bimcraftAnalyticalDrawn)), 'nothing is drawn until Show is switched on');
  await page.check('[data-fa-am-show]');
  await page.waitForFunction(() => !!window.bimcraftAnalyticalDrawn, null, { timeout: 15000 });
  const drawn = await page.evaluate(() => window.bimcraftAnalyticalDrawn);
  const c0 = await counts(page);
  const num = (re, s) => Number((re.exec(s) || [])[1]);
  ok(drawn.lines === num(/(\d+) members/, c0) && drawn.nodes === num(/(\d+) nodes/, c0) && drawn.supports === num(/(\d+) supports/, c0) && drawn.lines > 0, 'lines, nodes and supports are drawn, the same as the panel counts: ' + c0 + ' drawn ' + JSON.stringify(drawn));
  ok(drawn.moves > 0 && drawn.labels === Math.min(drawn.moves, 200), 'carried ends have a marker with the distance (' + drawn.moves + ' markers)');
  await page.screenshot({ path: path.join(ROOT, 'tmp/mw388/show.png') });
  // 2. move a node 100 mm and lock it; change something elsewhere; it stays
  const sel = '[data-fa-am-node]';
  const opts = await page.$$eval(sel + ' option', (o) => o.map((x) => x.value));
  const node = opts[Math.min(3, opts.length - 1)];
  await page.selectOption(sel, node);
  await page.waitForTimeout(500);
  console.log('inputs', await page.$$eval('[data-fa-am-pos]', (e) => e.map((x) => x.outerHTML + '=' + x.value)), opts.slice(0, 4));
  await page.evaluate(() => window.bimcraftControl.configure({ enabled: true, groups: ['read', 'edit', 'save', 'export'] }));
  const get0 = await page.evaluate(() => window.bimcraftControl.call('analytical_model_get', {}, { client: { name: 'test' } }).then((r) => r, (e) => ({ err: String(e.message || e) })));
  const nodes0 = (get0.model || get0.structuredContent?.model || get0.data?.model || get0).nodes;
  if (!nodes0) console.log('GET0', JSON.stringify(get0).slice(0, 400));
  const x0 = nodes0.find((n) => n.id === node).x;
  await page.fill('[data-fa-am-pos="x"]', (x0 + 100) + ' mm');
  await page.dispatchEvent('[data-fa-am-pos="x"]', 'change');
  await page.click('[data-fa-am-lock]');
  await page.waitForTimeout(1500);
  if (0) console.log('status:', await page.$eval('[data-status]', (e) => e.textContent), '| note:', await page.$eval('[data-fa-am-counts]', (e) => e.textContent), '| x', await page.inputValue('[data-fa-am-pos="x"]'));
  await page.waitForSelector('[data-fa-am-lockrow]', { timeout: 15000 });
  const pins = await page.waitForFunction(() => window.bimcraftAnalyticalDrawn?.pins >= 1, null, { timeout: 15000 }).then(() => true, () => false);
  ok(pins, 'the locked node is drawn with a pin');
  const rows = await page.$$eval('[data-fa-am-lockrow] td', (t) => t.map((x) => x.textContent));
  ok(rows.length >= 2, 'the lock is listed: ' + rows.slice(0, 2).join(' → '));
  const json1 = await page.evaluate(() => window.bimcraftControl.call('analytical_model_get', {}, { client: { name: 'test' } }).then((r) => r, (e) => ({ err: String(e.message || e) })));
  const m1 = (json1.model || json1.structuredContent?.model || json1.data?.model || json1);
  const nodes1 = m1.nodes || [];
  ok(nodes1.some((n) => Math.abs(n.x - (x0 + 100)) < 1 || Math.abs(n.x - (x0 + 100) * 1) < 1), 'the assistant tool gives the model with the node at +100 mm');
  // change a load elsewhere: a new case in settings re-makes the model
  await page.evaluate(() => window.bimcraftAnalysis.changed());
  await page.waitForTimeout(500);
  const rows2 = await page.$$eval('[data-fa-am-lockrow]', (t) => t.length);
  ok(rows2 === 1 && await page.evaluate(() => window.bimcraftAnalyticalDrawn?.pins >= 1), 'after the model is made again the lock and its pin are still there');
  // 3. save JSON: same counts
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fa-am-save]')]);
  const j = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  const c1 = await counts(page);
  ok(j.format === 'cadcraft-analytical-model' && j.nodes.length === num(/(\d+) nodes/, c1) && j.members.length === num(/(\d+) members/, c1) && j.supports.length === num(/(\d+) supports/, c1), 'JSON file: ' + j.nodes.length + ' nodes, ' + j.members.length + ' members, ' + j.supports.length + ' supports = the panel (' + c1 + ')');
  // reactions before the round trip (free the lock first so both runs are on the same model)
  await page.click('[data-fa-am-free-all]');
  await page.waitForFunction(() => !document.querySelector('[data-fa-am-lockrow]'), null, { timeout: 15000 });
  await page.click('[data-fa-run]');
  await page.waitForSelector('[data-fa-reactions] tbody tr', { timeout: 60000 });
  const react1 = await page.$$eval('[data-fa-reactions] tbody tr', (r) => r.map((x) => x.textContent));
  const c2 = await counts(page);
  // 4. write into the IFC, save, open in a new window
  await page.click('[data-fa-am-ifc]');
  await page.waitForSelector('[data-fa-am-infile]', { timeout: 15000 });
  if (!(await page.isVisible('[data-save]'))) { await page.click('section.bc-sec:has([data-save]) [data-af="closed"]'); await page.waitForSelector('[data-save]', { state: 'visible', timeout: 10000 }); }
  if (0) console.log('before save:', await page.$eval('[data-save]', (e) => e.textContent + '|' + e.disabled), await page.$eval('[data-status]', (e) => e.textContent));
  const [sv] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(async () => { console.log('after:', await page.$eval('[data-status]', (e) => e.textContent), issues, (await page.evaluate(() => [...document.querySelectorAll('dialog[open], [role=dialog], .modal')].map((d) => d.innerText.replace(/\s+/g, ' ').slice(0, 400))))); return null; }), page.click('[data-save]')]);
  if (!sv) { await page.waitForTimeout(3000); console.log('later:', await page.$eval('[data-status]', (e) => e.textContent)); await page.screenshot({ path: path.join(ROOT, 'tmp/mw388/save.png') }); process.exit(2); }
  const out = path.join(ROOT, 'tmp/mw388/with-analytical.ifc');
  fs.copyFileSync(await sv.path(), out);
  const txt = fs.readFileSync(out, 'utf8');
  ok(/IFCSTRUCTURALCURVEMEMBER\(/i.test(txt) && /IFCSTRUCTURALPOINTCONNECTION\(/i.test(txt) && /IFCSTRUCTURALANALYSISMODEL\(/i.test(txt), 'the saved IFC holds the structural analysis records');
  const page2 = await ctx.newPage();
  page2.on('pageerror', (e) => issues.push('pageerror2: ' + e.message));
  await openIfc(page2, out);
  const info = await page2.$eval('[data-fa-am-infile]', (e) => e.textContent);
  ok(/The file holds an analytical model/.test(info) && num(/(\d+) members/, info) === num(/(\d+) members/, c2) && num(/(\d+) supports/, info) === num(/(\d+) supports/, c2), 'the new window says the file holds the records: ' + info);
  await page2.click('[data-fa-run]');
  await page2.waitForSelector('[data-fa-reactions] tbody tr', { timeout: 60000 });
  const react2 = await page2.$$eval('[data-fa-reactions] tbody tr', (r) => r.map((x) => x.textContent));
  ok(JSON.stringify(react1) === JSON.stringify(react2) && react1.length > 0, 'Run in the new window gives the same reactions (' + react1.length + ' supports)');
  await page2.screenshot({ path: path.join(ROOT, 'tmp/mw388/window2.png') });
} finally {
  await browser.close();
  admin('down');
}
ok(!issues.length, 'no console errors', issues.slice(0, 3).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

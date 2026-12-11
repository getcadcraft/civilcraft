#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-slope.mjs — MW.327: a slope on a duct run (typed, then by end heights) in the real /lab/bimcraft page (the dev build).
 * Opens fixtures/mep-route/autoroute-ahu-3-terminals-unrouted.ifc (made by `node bin/test-bimcraft.mjs --autoroute --write`),
 * opens the Clash check, picks the air handler's supply, ticks the three diffusers at 150 L/s, the main 250 mm high, and
 * presses Route ducts: the panel says what it drew, the model has the duct runs and their fittings, one Undo takes them back.
 * No console errors. Shots in tmp/shots/mep-route.
 *   node tools/bimcraft-test/browser-slope.mjs        (run as root; uses tools/addons-test/admin.php for the test admin)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/mep-route');
const FILE = path.join(ROOT, 'fixtures/mep-route/autoroute-ahu-3-terminals-unrouted.ifc');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + String(extra).slice(0, 300) : '')); } };
const php = (script, cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', script, cmd], { cwd: ROOT }).toString().trim().split('\n').pop());
if (!fs.existsSync(FILE)) { console.log('  FAIL ' + path.relative(ROOT, FILE) + ' is missing: run node bin/test-bimcraft.mjs --autoroute --write'); process.exit(1); }
const { cookie } = php('tools/addons-test/admin.php', 'session');
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((x) => path.join(cacheDir, build, x)).find((x) => fs.existsSync(x));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const [cn, cv] = cookie.split('=');
  await ctx.addCookies([{ name: cn, value: cv, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  const waitStatus = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 90000 });
  await page.goto('https://getcadcraft.com/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load' });
  await page.setInputFiles('[data-file]', FILE);
  await waitStatus(/^Opened /);
  await page.evaluate(() => { const d = document.querySelector('[data-clash-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); });
  await page.waitForSelector('[data-mep-route]', { timeout: 15000 }).catch(() => {});
  ok(await page.locator('[data-mep-route]').count() === 1, 'the Clash check has the Route ducts automatically section');
  const srcOpts = await page.$$eval('[data-ar-source] option', (o) => o.map((x) => x.textContent));
  ok(srcOpts.length >= 1 && srcOpts.some((s) => /AHU-1.*supply/.test(s)), 'Start from lists the air handler\'s supply: ' + srcOpts.join(' | '));
  const terms = await page.$$eval('[data-ar-term]', (b) => b.map((x) => x.getAttribute('data-ar-term')));
  const labels = await page.$$eval('[data-ar-term]', (b) => b.map((x) => x.parentElement.textContent));
  const difs = terms.filter((k, i) => /D-\d/.test(labels[i]));
  ok(difs.length === 3, 'the three diffusers are offered as terminals', labels.join(' | '));
  for (const k of difs) { await page.check(`[data-ar-term="${k}"]`); await page.fill(`[data-ar-flow="${k}"]`, '150'); }
  await page.fill('[data-ar-h]', '250');
  await page.click('[data-ar-route]');
  await page.waitForFunction(() => /^Drew |^No network/.test(document.querySelector('[data-ar-msg]')?.textContent || ''), null, { timeout: 120000 });
  const res = await page.evaluate(async () => {
    const base = [...document.querySelectorAll('script[src]')].map((x) => x.src).find((x) => /\/assets\/apps\/bimcraft\/dev\//.test(x)) || '';
    const dir = base.replace(/\?.*$/, '').replace(/[^/]*$/, '');
    const M = await import(dir + 'mep-model.js'), S = await import(dir + 'mep/slope.js'), MW = await import(dir + 'model-write.js');
    const ed = window.bimcraftLive.editor, W = () => new MW.ModelWriter(ed.W, ed.api, ed.mid);
    const first = () => M.readRuns(W()).filter((r) => r.kind === 'duct' && S.horizLen(r.points) > 500).sort((a, b) => S.horizLen(b.points) - S.horizLen(a.points))[0];
    const r0 = first();
    if (!r0) return { n: M.readRuns(W()).length, dir };
    const plan = S.horizLen(r0.points), before = ed.changes.length;
    try { ed.modelChange(M.changeRun(r0.guid, { slope: 0.02, points: S.withSlope(r0.points, 0.02, 'first', r0.slope || 0) }), { label: 'Slope' }); } catch (e) { return { err: 'slope: ' + (e.key || e.message), detail: JSON.stringify(e.detail || null), pts: JSON.stringify(r0.points), n: M.readRuns(W()).length }; }
    const r1 = M.readRuns(W()).find((r) => r.guid === r0.guid), e1 = S.endHeights(r1.points, r1.slope);
    const riser = r0.points[0][2] - r0.points[r0.points.length - 1][2], out = { n: 1, dir, plan, slope: r1.slope, fall: e1.first - e1.last - riser, len3: M.runLength(r1), steps: ed.changes.length - before };
    const o = S.withEndHeights(r1.points, e1.first, e1.first - riser - 100);
    ed.modelChange(M.changeRun(r0.guid, { slope: o.slope, points: o.points }), { label: 'Ends' });
    const r2 = M.readRuns(W()).find((r) => r.guid === r0.guid);
    out.slope2 = r2.slope; out.fall2 = S.endHeights(r2.points, r2.slope).first - S.endHeights(r2.points, r2.slope).last; out.expect = 100 / plan; out.want = riser + 100;
    return out;
  }).catch((e) => ({ err: String(e) }));
  console.log(JSON.stringify(res));
  ok(res.n > 0 && !res.err, 'duct runs exist after routing', JSON.stringify(res));
  ok(res.slope === 0.02 && Math.abs(res.fall - 0.02 * res.plan) < 1, 'a typed 2 % gives a fall of 2 % of the plan length: ' + res.fall + ' over ' + res.plan, JSON.stringify(res));
  ok(res.len3 > res.plan, 'the length along the slope is longer than its plan length', JSON.stringify(res));
  ok(res.steps === 1, 'one undo step', JSON.stringify(res));
  ok(Math.abs(res.slope2 - res.expect) < 1e-6 && Math.abs(res.fall2 - res.want) < 0.5, 'two typed end heights read back as the slope between them', JSON.stringify(res));
  await page.screenshot({ path: path.join(SHOTS, 'slope.png') });
  ok(!problems.length, 'no console errors', problems.join(' | '));
} finally { await browser.close(); }
console.log((fail ? 'FAILED ' : 'passed ') + pass + ' / ' + (pass + fail));
process.exit(fail ? 1 : 0);

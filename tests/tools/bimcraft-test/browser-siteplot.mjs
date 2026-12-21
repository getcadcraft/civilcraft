#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-siteplot.mjs: MW.1047 plot limits in the real page (/lab), headless:
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/bimcraft-test/browser-siteplot.mjs [--shots tmp/shots]
 * A 20 000 x 30 000 mm site (600 m2), a two-level house of 10 x 12 m (walls 2700 high, centre lines), no roof.
 * Steps: the figures, three limits passed (Problems), limits raised, measured from the upper level, undo, no site outline, clearing, inch units.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const wait = (ms) => page.waitForTimeout(ms);
const settle = async () => { await wait(900); await settled(); await wait(400); };
const commit = async (mod, fn, args) => { await page.evaluate(async ([mod, fn, args]) => { const M = await import('/assets/apps/bimcraft/dev/' + mod), A = window.bimcraftRes.api; A.commit(M[fn](...args), { label: 'test', verb: 'changed' }); }, [mod, fn, args]); await settle(); };
const siteProblems = () => page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.site' }).map((p) => ({ code: p.code, severity: p.severity, text: p.text })));
const waitProblems = (n) => page.waitForFunction((n) => window.ccProblems.store.list({ source: 'bimcraft.site' }).length === n, n, { timeout: 15000 }).catch(() => {});
const dlg = '[data-sp-dialog]';
const table = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-sp-row]')].map((r) => [r.dataset.spRow, { have: r.querySelector('[data-sp-have]').textContent, limit: r.querySelector('[data-sp-limit]').textContent, diff: r.querySelector('[data-sp-diff]').textContent }])));
const open = async () => { await page.click('[data-sp-open]'); await page.waitForSelector(dlg + '[open]'); };
const save = async () => { await page.click('[data-sp-save]'); await settle(); };
const closeD = async () => { await page.click('[data-sp-close]'); await wait(300); };
const fillAll = async (h, c, r, ref = '') => { await page.fill('[data-sp-height]', h); await page.fill('[data-sp-cov]', c); await page.fill('[data-sp-ratio]', r); await page.fill('[data-sp-ref]', ref); };
const undo = async () => { await page.click('[data-act="undo"]'); await wait(400); await settle(); };
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Plot limits'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await wait(300);
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints);
  const lv = await page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => l.guid));
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="bline"]'); await settled();
  // 6: no site outline yet
  console.log('== 6: no site outline');
  await open();
  let T = await table();
  ok(/Draw the site outline first/.test(await page.textContent(dlg)) && T.coverage.have === 'not measured' && T.ratio.have === 'not measured', 'the dialog asks for the outline; coverage and ratio not measured', T);
  await closeD();
  // the building and the site, as the tools write them
  await commit('model-site.js', 'setSiteOutline', [{ storey: lv[0], points: [[0, 0], [20000, 0], [20000, 30000], [0, 30000]] }]);
  for (const g of lv) await commit('model-ops.js', 'drawWalls', [{ storey: g, segs: [{ a: [5000, 5000], b: [15000, 5000] }, { a: [15000, 5000], b: [15000, 17000] }, { a: [15000, 17000], b: [5000, 17000] }, { a: [5000, 17000], b: [5000, 5000] }], typeKey: 'int-2x4', height: 2700 }]);
  console.log('== 1: the figures');
  await open();
  T = await table();
  ok(/600\.00 m²/.test(await page.textContent(dlg)), 'plot area 600 m²');
  ok(/^2\d\.\d percent$|^20(\.\d)? percent$/.test(T.coverage.have), 'coverage about 20 percent', T.coverage);
  ok(/^0\.4\d?$/.test(T.ratio.have) || /^0\.4$/.test(T.ratio.have), 'ratio about 0.4', T.ratio);
  ok(/5\.7/.test(T.height.have) || /5700/.test(T.height.have), 'height 5.7 m (two levels: 3000 + 2700 to the top)', T.height);
  await shot('1-figures');
  console.log('== 2: limits typed, saved');
  await fillAll('5000', '15', '0.3', 'Plan 12-B');
  T = await table();
  ok(/over/.test(T.height.diff) && /over/.test(T.coverage.diff) && /over/.test(T.ratio.diff), 'the table says over for each before saving', T);
  await save(); await waitProblems(3);
  const P = await siteProblems();
  ok(P.length === 3 && P.every((p) => p.severity === 'warning' && /Plan 12-B/.test(p.text)), 'three warnings in Problems, each with the reference', P);
  ok(P.some((p) => /covers \d+(\.\d)? percent of the plot; the limit is 15 percent \(Plan 12-B\)/.test(p.text)), 'the coverage line reads as the brief says', P.map((p) => p.text));
  await shot('2-problems');
  console.log('== 3: limits raised');
  await fillAll('9000', '40', '0.8', 'Plan 12-B');
  T = await table();
  ok(/left/.test(T.height.diff) && /left/.test(T.coverage.diff) && /left/.test(T.ratio.diff), 'the table says left for each', T);
  await save(); await waitProblems(0);
  ok((await siteProblems()).length === 0, 'the warnings are gone');
  console.log('== 4: measured from the upper level');
  const h0 = (await table()).height.have;
  await page.selectOption('[data-sp-from]', lv[1]);
  const h1 = (await table()).height.have;
  ok(/5700/.test(h0) && /2700/.test(h1), 'height drops by one storey', [h0, h1]);
  await save();
  console.log('== 5: undo');
  await closeD(); await undo();
  await open();
  ok((await page.inputValue('[data-sp-from]')) === '', 'one undo takes the last save back (measured from the lowest level again)');
  await closeD();
  console.log('== 8: inch units');
  await page.selectOption('[data-model-units]', 'ftin');
  await wait(300);
  await open();
  const hv = await page.inputValue('[data-sp-height]'), TI = await table(), txt = await page.textContent(dlg);
  ok(/'/.test(hv) && /ft²/.test(txt) && /'/.test(TI.height.have), 'height in feet and inches, areas in square feet', { hv, h: TI.height.have });
  ok(await page.inputValue('[data-sp-cov]') === '40' && await page.inputValue('[data-sp-ratio]') === '0.8', 'percent and ratio are the same numbers');
  await closeD();
  await page.selectOption('[data-model-units]', 'mm');
  console.log('== 7: clearing');
  await commit('model-site-plot.js', 'setPlot', [{ maxHeight: 5000, maxCoverage: 15, maxRatio: 0.3 }]); await waitProblems(3);
  await open(); await fillAll('', '', '', ''); await save(); await waitProblems(0);
  ok((await siteProblems()).length === 0, 'cleared: no warnings');
  const has = await page.evaluate(async () => { const M = await import('/assets/apps/bimcraft/dev/model-site-plot.js'), W = window.bimcraftRes.api; return JSON.stringify(M.readPlot(W.writer ? W.writer() : null)); }).catch(() => 'n/a');
  void has;
  await closeD();
  const shared = [...throttled].every((u) => /hardware|\/api\/library\/connect-auto|\/api\/account\/library-session/.test(u));
  const real = problems.filter((p) => !(/status of 429/.test(p) && throttled.size && shared));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  await shot('stopped').catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

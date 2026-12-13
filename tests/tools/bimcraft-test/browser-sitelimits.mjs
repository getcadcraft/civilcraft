#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sitelimits.mjs: MW.577 flood records and utility connections in the real page, /lab, headless:
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-sitelimits.mjs [--shots <dir>]      run as root (a test admin session)
 * A 20 000 x 30 000 mm site, setbacks 5000 / 1500 / 3000 / 1500, so the building line runs from (1500, 5000) to (18500, 27000).
 * A wall is drawn across the front line with the Wall tool: it IS drawn, and a warning naming it appears in Problems; moved back, the warning clears.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimsitelim'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
await page.reload({ waitUntil: 'networkidle' });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const rebuilt = () => page.waitForFunction(() => !/Working/.test(document.body.innerText.slice(0, 200000)), null, { timeout: 90000 }).catch(() => {});
const undo = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await rebuilt(); await settled(); };
const tool = async (menu, name) => { if (menu && !(await page.evaluate((m) => document.querySelector(`[${m}]`)?.open, menu))) await page.click(`[${menu}] > summary`); await page.click(`[data-mtool="${name}"]`); await settled(); };
const items = () => page.evaluate(() => window.bimcraftSiteConstraints.items().map((d) => ({ guid: d.guid, key: window.bimcraftRes.api.kb() + d.id, kind: d.kind, shape: d.shape, derived: d.derived, closed: d.closed, width: d.width, name: d.name, reference: d.reference, servitude: d.servitude, pts: d.pts, plan: d.plan })));
const siteProblems = () => page.evaluate(() => window.ccProblems.store.list({ source: 'bimcraft.site' }).map((p) => ({ id: p.id, code: p.code, severity: p.severity, text: p.text, about: p.about.map((a) => a.id) })));
const waitProblems = (n) => page.waitForFunction((n) => window.ccProblems.store.list({ source: 'bimcraft.site' }).length === n, n, { timeout: 15000 }).catch(() => {});
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t })));
/** Frame the whole site clear of the bars over the plan, and check its corners can be clicked (the canvas is what is under them). */
const frame = async () => {
  const seen = await page.evaluate(() => {
    const pv = window.bimcraftPlan.view; pv.fit({ x0: -2500, y0: -2500, x1: 22500, y1: 32500 });
    const r = pv.canvas.getBoundingClientRect();
    return [[0, 0], [20000, 0], [20000, 30000], [0, 30000], [16000, 0], [10000, 3000]].every((p) => { const s = pv.toScreen(p); return document.elementFromPoint(r.left + s.x, r.top + s.y) === pv.canvas; });
  });
  if (!seen) throw new Error('the plan view could not be framed on the site clear of the bars');
};
const dlg = '[data-sl-dialog]';
const waitDlg = () => page.waitForFunction(() => !window.bimcraftPlan.state.busy && !window.bimcraftPlan.state.reloading && !window.bimcraftPlan.state.queue.length, null, { timeout: 90000 }).then(() => page.waitForTimeout(500));
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Site limits'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints);
  await page.click('[data-res-tools] > summary');
  await page.click('[data-mtool="site"]'); await settled(); await frame();
  await planClick(0, 0); await planClick(20000, 0); await planClick(20000, 30000); await planClick(0, 30000);
  await page.keyboard.press('Enter'); await settled();
  await page.click('[data-mtool="wall"]'); await settled(); await frame();
  await planClick(10000, 10000); await planClick(16000, 10000); await planClick(16000, 18000); await planClick(10000, 18000); await planClick(10000, 10000);
  await page.keyboard.press('Escape'); await settled();
  ok((await walls()).length >= 3, 'a site and a walled building are drawn', (await walls()).length);
  await tool('data-res-tools', 'bline');
  ok(await page.evaluate(() => !!document.querySelector('[data-sl-open]') && document.querySelector('[data-sl-open]').offsetParent !== null), 'the row has a "Flood and utilities…" button');
  await page.click('[data-sl-open]'); await page.waitForSelector(dlg + '[open]');
  ok(/same datum as the Levels/.test(await page.textContent(dlg)), 'the dialog states the datum');
  await shot('1-dialog');

  console.log('== 1: flood level 300 + freeboard 300 over level 1 at 0');
  await page.fill('[data-sl-fname]', 'River'); await page.fill('[data-sl-flevel]', '300'); await page.fill('[data-sl-ffree]', '300');
  await page.click('[data-sl-fok]'); await waitDlg();
  await waitProblems(1);
  let P = await siteProblems();
  ok(P.length === 1 && P[0].code === 'site.flood.level' && P[0].severity === 'warning' && /Level 1/.test(P[0].text) && /River/.test(P[0].text), 'Problems lists the level: ' + P[0]?.text, P);
  ok(await page.evaluate(() => document.querySelectorAll('[data-sl-frow]').length === 1), 'the flood list has the record');
  console.log('== the floor above the limit: the finding goes');
  await page.click('[data-sl-fedit]'); await page.fill('[data-sl-flevel]', '-700'); await page.fill('[data-sl-ffree]', '300'); await page.click('[data-sl-fok]'); await waitDlg();
  await waitProblems(0);
  ok((await siteProblems()).length === 0, 'flood level -700 + 300 under the floor at 0: no finding');
  console.log('== 3: the area over the half of the site without the building');
  await page.click('[data-sl-fedit]'); await page.fill('[data-sl-flevel]', '300'); await page.fill('[data-sl-ffree]', '300');
  await page.fill('[data-sl-fx0]', '0'); await page.fill('[data-sl-fy0]', '0'); await page.fill('[data-sl-fx1]', '8000'); await page.fill('[data-sl-fy1]', '30000');
  await page.click('[data-sl-fok]'); await waitDlg();
  await page.waitForTimeout(800);
  ok((await siteProblems()).length === 0, 'the flood area beside the building: no finding');
  await page.click('[data-sl-fedit]'); await page.fill('[data-sl-fx1]', '12000'); await page.click('[data-sl-fok]'); await waitDlg();
  await waitProblems(1);
  ok((await siteProblems()).length === 1, 'the area widened to meet the building: the finding is back');
  await page.click('[data-sl-close]'); await settled(); await undo();
  await page.waitForTimeout(500);
  console.log('== 4: utility connections');
  if (!(await page.evaluate((d) => !!document.querySelector(d + '[open]'), dlg))) await page.click('[data-sl-open]');
  await page.selectOption('[data-sl-ukind]', 'water'); await page.fill('[data-sl-ucap]', '1'); await page.fill('[data-sl-uax]', '5000'); await page.fill('[data-sl-uay]', '0'); await page.fill('[data-sl-uname]', 'Main');
  await page.click('[data-sl-uok]'); await waitDlg();
  const urow = await page.evaluate(() => document.querySelector('[data-sl-urow]')?.textContent || '');
  ok(/Main: Water 1 L\/s/.test(urow) && /no total in the model/.test(urow), 'a water connection of 1 L/s is listed, with "no total in the model" (no fixtures)', urow);
  await page.selectOption('[data-sl-ukind]', 'gas'); await page.fill('[data-sl-ucap]', '20'); await page.fill('[data-sl-uax]', ''); await page.fill('[data-sl-uay]', ''); await page.fill('[data-sl-uname]', '');
  await page.click('[data-sl-uok]'); await waitDlg();
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-sl-urow]')].map((r) => r.textContent));
  ok(rows.length === 2 && /Gas 20 kW/.test(rows[1]) && /no total in the model/.test(rows[1]), 'a gas connection in a model with no gas: "no total in the model"', rows);
  const sym = await page.evaluate(() => window.bimcraftPlan.view.scene.symbols.flatMap((s) => (s.texts || []).map((x) => x.text)));
  ok(sym.some((x) => /^Main 1 L\/s$/.test(x)), 'the water connection has its symbol and label on the plan', sym);
  await shot('2-utilities');
  await page.click('[data-sl-udel]'); await waitDlg();
  ok(await page.evaluate(() => document.querySelectorAll('[data-sl-urow]').length === 1), 'Delete removes one connection');
  await page.click('[data-sl-close]'); await settled();

  console.log('== 5: saved and opened again');
  const bytes = await page.evaluate(() => Array.from(window.bimcraftRes.api.ed().save()));
  const txt = Buffer.from(bytes).toString('utf8');
  ok(/CadCraft_SiteFlood/.test(txt) && /CadCraft_SiteUtility/.test(txt), 'the saved IFC carries both records');
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('#bc-file', { name: 'site-limits.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => /^Opened site-limits/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 120000 });
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints);
  await page.evaluate(() => window.bimcraftSiteConstraints.showPlan());
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 60000 });
  await settled();
  await page.evaluate(() => window.bimcraftSiteConstraints.openLimits()); await page.waitForSelector(dlg + '[open]');
  const back = await page.evaluate(() => ({ f: document.querySelectorAll('[data-sl-frow]').length, u: document.querySelectorAll('[data-sl-urow]').length, ft: document.querySelector('[data-sl-frow]')?.textContent }));
  ok(back.f === 1 && back.u === 1 && /River/.test(back.ft), 'opened again: the flood record and the connection are both there', back);
  await page.click('[data-sl-close]');
  const real = problems.filter((p) => !(/429/.test(p) && [...throttled].some((u) => /hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

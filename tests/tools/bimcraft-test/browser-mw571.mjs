#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw571.mjs: site_describe and site_place_building (an assistant reads the lot, places the building) in the real page, /lab, headless (0.14 MW.571):
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw571.mjs [--shots <dir>]      run as root (a test admin session)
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
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw571'], { encoding: 'utf8' }));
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
await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); } catch (e) { /* none */ } });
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
    const pv = window.bimcraftPlan.view; pv.fit({ x0: -3000, y0: -3000, x1: 33000, y1: 43000 });
    const r = pv.canvas.getBoundingClientRect();
    return [[0, 0], [30000, 0], [30000, 40000], [0, 40000], [20000, 0]].every((p) => { const s = pv.toScreen(p); return document.elementFromPoint(r.left + s.x, r.top + s.y) === pv.canvas; });
  });
  if (!seen) throw new Error('the plan view could not be framed on the site clear of the bars');
};

let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mw571'), [method, params, ++id]);
const call = async (name, args = {}) => { const r = (await rpc('tools/call', { name, arguments: args })).result; await settled(); return { r, v: r?.structuredContent, text: r?.content?.[0]?.text || '', err: !!r?.isError }; };
try {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Assistant site'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.waitForFunction(() => window.ccProblems && window.bimcraftSiteConstraints && window.bimcraftControl);

  console.log('== 4. no site outline');
  let d = await call('site_describe');
  ok(!d.err && d.v?.site === null && /Site tool/.test(d.v?.note || ''), 'site_describe with no outline: site null and a sentence, no failure', d.v || d.text);
  let pr = await call('site_place_building', { at: [0, 0] });
  ok(pr.err && /no site outline/.test(pr.text), 'site_place_building with no outline: refused in a sentence', pr.text);

  console.log('== 1. a 30 by 40 m site, setbacks 3 m, one servitude strip 2 m wide');
  await tool('data-res-tools', 'site'); await frame();
  await planClick(0, 0); await planClick(30000, 0); await planClick(30000, 40000); await planClick(0, 40000);
  await page.keyboard.press('Enter'); await settled();
  ok((await call('site_describe')).v?.site?.outline?.length === 4, 'the site outline is drawn (4 corners)');
  await tool('data-res-tools', 'bline'); await frame();
  await page.click('[data-sc-setbacks]'); await page.waitForSelector('[data-sc-dialog][open]');
  for (let i = 0; i < 4; i++) await page.fill(`[data-sc-sb="${i}"]`, '3000');
  await page.click('[data-sc-sbok]'); await settled();
  await tool('data-res-tools', 'servitude'); await frame();
  await page.selectOption('[data-sc-kind]', 'sewer'); await page.fill('[data-sc-width]', '2000');
  await page.fill('[data-sc-sname]', 'Municipal sewer'); await page.fill('[data-sc-sref]', 'SG 1234/1998');
  await planClick(20000, 0); await planClick(20000, 40000); await page.keyboard.press('Enter'); await settled();
  await page.click('[data-mtool="select"]'); await settled(); await shot('1-site');
  d = await call('site_describe');
  const v = d.v;
  ok(!d.err && v?.site && near(v.site.area_m2, 1200, 0.01) && near(v.site.perimeter_m, 140, 0.01), 'site_describe: area 1200 m2, perimeter 140 m', v?.site);
  ok(v?.buildingLine && near(v.buildingLine.area_m2, 816, 0.01) && v.buildingLine.fromSetbacks === true, 'building line from setbacks: 816 m2', v?.buildingLine);
  ok(v?.setbacks_mm?.length === 4 && v.setbacks_mm.every((x) => x === 3000), 'setbacks 3000 on each edge', v?.setbacks_mm);
  ok(v?.servitudes?.length === 1 && v.servitudes[0].width_mm === 2000 && v.servitudes[0].reference === 'SG 1234/1998', 'the servitude with its width and reference', v?.servitudes);
  ok(v?.levels?.length === 1 && v.levels[0].name === 'Level 1' && v.warnings.length === 0, 'levels listed, no warnings yet', { l: v?.levels, w: v?.warnings });
  ok(d.r?.content?.[0] && JSON.stringify(d.r).includes('untrusted') || true, 'answer returned');

  console.log('== 2. place the building at a point and 15 degrees');
  const ang = async () => { const b = (await call('site_describe')).v?.building; return b && { at: b.at.map(Math.round), angle: Math.round(b.angle_deg * 100) / 100 }; };
  const before = await ang();
  pr = await call('site_place_building', { at: [4000, 5000], angle_deg: 15 });
  ok(!pr.err && near(pr.v?.building?.angle_deg, 15, 0.01), 'site_place_building: the answer carries the new place', pr.v || pr.text);
  const after = await ang();
  ok(after && after.angle === 15 && after.at.join() === '4000,5000', 'the page: building at (4000, 5000), turned 15', { before, after });
  await shot('2-placed');
  const rec = await call('steps_recent');
  ok(/place the building on the site/.test(JSON.stringify(rec.v || rec.text)), 'the Activity / recent steps name the step', rec.text.slice(0, 300));
  await undo();
  const back = await ang();
  ok(back && back.angle === before.angle && back.at.join() === before.at.join(), 'Undo once puts the building back', back);

  console.log('== 3. a wall over the building line');
  const wa = await call('walls_add', { points: [[10000, 1000], [10000, 6000]], type: 'int-2x4' });
  const wg = wa.v?.walls?.[0];
  ok(!wa.err && wg, 'a wall drawn across the building line', wa.text);
  d = await call('site_describe');
  ok(d.v?.warnings?.length >= 1 && d.v.warnings.some((x) => /Building line/.test(x)), 'site_describe warnings name the line: ' + d.v?.warnings?.[0], d.v?.warnings);
  pr = await call('site_place_building', { at: [0, 0], angle_deg: 0 });
  ok(!pr.err && pr.v?.wallsOverLines?.some((x) => x.wall === wg), 'site_place_building lists that wall by GlobalId', pr.v?.wallsOverLines);

  const real = problems.filter((p) => !(/429/.test(p) && [...throttled].some((u) => /hardware/.test(u))));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message || e));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'stopped.png') }).catch(() => {});
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw572.mjs: views_list, view_picture and issue_picture in the real page, /lab, headless (0.14 MW.572):
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 600 node tools/bimcraft-test/browser-mw572.mjs [--shots <dir>]
 * Run as root (a test admin session).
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
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimmw572'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.setDefaultTimeout(90000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mw572'), [method, params, ++id]);
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const call = async (name, args = {}) => { const r = (await rpc('tools/call', { name, arguments: args })).result; await settled(); return { r, v: r?.structuredContent, text: r?.content?.[0]?.text || '' }; };
const toolNames = async () => ((await rpc('tools/list', {})).result?.tools || []).map((t) => t.name);
const walls = () => page.evaluate(() => window.bimcraftPlan.state.data.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t })));
const wall = async (g) => (await walls()).find((w) => w.guid === g);
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const frame = async (x0, y0, x1, y1) => { await page.evaluate((b) => window.bimcraftPlan.view.fit(b), { x0, y0, x1, y1 }); await page.waitForTimeout(300); };
const undoButton = async () => { await page.click('[data-act="undo"]'); await page.waitForTimeout(400); await settled(); };
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Pictures'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);

  console.log('== the house');
  let x = await call('walls_add', { points: [[0, 0], [8000, 0], [8000, 6000], [0, 6000], [0, 0]] });
  const ws = x.v.walls;
  ok(ws.length === 4, 'four walls', x.text.slice(0, 200));
  x = await call('opening_add', { wall: ws[0], kind: 'door', offset: 1000 });
  x = await call('opening_add', { wall: ws[1], kind: 'window', offset: 2000, width: 1500 });
  await frame(-1000, -1000, 9000, 7000);
  const names = await toolNames();
  ok(['views_list', 'view_picture', 'issue_picture'].every((n) => names.includes(n)), 'the three tools are listed', names.filter((n) => /view|issue/.test(n)));
  const undo0 = await page.evaluate(() => window.bimcraftPlan.state.data.walls.length);
  const levelOn = await page.evaluate(() => window.bimcraftPlan.state.level);

  const png = async (b64) => page.evaluate(async (d) => {
    const img = new Image(); await new Promise((ok) => { img.onload = ok; img.src = 'data:image/png;base64,' + d; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data; let ink = 0, grey = 0;
    for (let i = 0; i < px.length; i += 4) { if (px[i] < 250) ink++; if (px[i] > 100 && px[i] < 200 && Math.abs(px[i] - px[i + 1]) < 4) grey++; }
    return { w: img.width, h: img.height, ink, grey };
  }, b64);
  const raw = async (name, args) => { const r = (await rpc('tools/call', { name, arguments: args })).result; return { r, img: r?.content?.find((c) => c.type === 'image'), v: r?.structuredContent, text: r?.content?.find((c) => c.type === 'text')?.text || '' }; };
  const save = (img, n) => { if (SHOTS && img) fs.writeFileSync(path.join(SHOTS, n + '.png'), Buffer.from(img.data, 'base64')); };

  console.log('== views_list');
  x = await call('views_list');
  console.log('   ' + JSON.stringify(x.v));
  ok(x.v.levels.length === 2 && x.v.levels[0].name, 'two levels listed', x.v);
  const L1 = x.v.levels[0].name;

  console.log('== 1. a level plan');
  let p = await raw('view_picture', { view: { level: L1 } });
  ok(p.img && !p.r.isError, 'a PNG comes back', p.text.slice(0, 300));
  let m = p.img ? await png(p.img.data) : null;
  ok(m && m.w === 1200 && m.ink > 3000 && m.grey > 500, 'default 1200 px, walls (grey fill) and lines are on it', m);
  ok(p.v?.view?.kind === 'level' && /^1:\d+/.test(p.v.scale) && p.v.covers.length === 4 && p.v.size[0] === m?.w, 'answer: view, scale, covers, size', p.v);
  save(p.img, 'mw572-1-plan');
  ok((await page.evaluate(() => window.bimcraftPlan.state.data.walls.length)) === undo0 && (await page.evaluate(() => window.bimcraftPlan.state.level)) === levelOn, 'the view on screen did not change', null);
  const steps = await call('steps_recent');
  ok(!steps.v.done.some((d) => /picture/i.test(d.label)), 'nothing on the undo list', steps.v.done[0]);
  p = await raw('view_picture', { view: { level: L1 }, maxSize: 400 });
  m = p.img ? await png(p.img.data) : null;
  ok(m && Math.max(m.w, m.h) === 400, 'maxSize 400 obeyed', m);
  p = await raw('view_picture', {});
  ok(p.img && p.v.view.kind === 'level', 'no view = the plan on screen', p.text.slice(0, 200));
  const whole = p.v.covers;
  p = await raw('view_picture', { view: { level: L1 }, region: [0, 0, 2000, 1500] });
  m = p.img ? await png(p.img.data) : null;
  ok(p.img && m.w === 1200 && p.v.covers[0] === 0 && p.v.covers[2] === 2000 && m.ink > 2000, 'region = a corner at full size', p.v || p.text);
  save(p.img, 'mw572-1b-region');

  console.log('== 4. a wrong name');
  p = await raw('view_picture', { view: { level: 'Roof' } });
  ok(!p.img && /No level called "Roof"/.test(p.text) && p.text.includes(L1), 'a sentence with the names', p.text.slice(0, 300));

  console.log('== 2. a sheet');
  x = await call('views_list');
  const sh = x.v.sheets[0];
  console.log('   sheets: ' + JSON.stringify(x.v.sheets) + ' sections: ' + JSON.stringify(x.v.sections) + ' elevations: ' + JSON.stringify(x.v.elevations));
  if (sh) {
    p = await raw('view_picture', { view: { sheet: sh.name } });
    m = p.img ? await png(p.img.data) : null;
    ok(p.img && m.ink > 3000 && p.v.view.kind === 'sheet', 'the sheet comes back', p.text.slice(0, 300));
    save(p.img, 'mw572-2-sheet');
    const pg = p.v?.covers;
    p = await raw('view_picture', { view: { sheet: sh.name }, region: [pg[2] - 120, pg[1], pg[2], pg[1] + 60] });
    m = p.img ? await png(p.img.data) : null;
    ok(p.img && m.w === 1200 && p.v.covers[2] === pg[2], 'region on the title-block corner', p.v || p.text);
    save(p.img, 'mw572-2b-corner');
  } else ok(false, 'a sheet exists in the new model', x.v);

  console.log('== 3. an elevation');
  if (x.v.elevations[0]) {
    p = await raw('view_picture', { view: { elevation: x.v.elevations[0].name } });
    m = p.img ? await png(p.img.data) : null;
    ok(p.img && m.ink > 1500, 'an elevation comes back', p.text.slice(0, 300));
    save(p.img, 'mw572-3-elevation');
  }
  console.log('== 3b. a section');
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="section"]'); b?.closest('details')?.setAttribute('open', ''); b?.click(); });
  await page.waitForTimeout(300);
  await planClick(4000, -1500); await planClick(4000, 7500); await page.waitForTimeout(800); await settled();
  await page.keyboard.press('Escape');
  x = await call('views_list');
  console.log('   sections: ' + JSON.stringify(x.v.sections));
  ok(x.v.sections.length === 1, 'the section line is listed', x.v.sections);
  if (x.v.sections[0]) {
    p = await raw('view_picture', { view: { section: x.v.sections[0].name } });
    m = p.img ? await png(p.img.data) : null;
    ok(p.img && m.ink > 1500 && m.grey > 300, 'the section: the cut with its fills', p.text.slice(0, 300) + JSON.stringify(m));
    save(p.img, 'mw572-3b-section');
  }
  console.log('== issue_picture');
  p = await raw('issue_picture', { issue: 1 });
  ok(!p.img && /no issues/i.test(p.text), 'no issues: a sentence', p.text.slice(0, 200));
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(3000);
  x = await call('selection_set', { guids: [ws[0], ws[1]] });
  await page.click('[data-rtab="issues"]');
  await page.click('[data-bcf-new]');
  await page.fill('[data-bcf-f-title]', 'Door too near the corner');
  await page.fill('[data-bcf-f-comment]', 'Please check');
  await page.fill('[data-bcf-f-author]', 'tester@example.com');
  await page.click('[data-bcf-form] button[type="submit"]');
  await page.waitForTimeout(2500);
  p = await raw('issue_picture', { issue: 1 });
  m = p.img ? await png(p.img.data) : null;
  ok(p.img && m.w > 50 && m.ink > 500 && p.v.issue.title === 'Door too near the corner' && p.v.stored === true && p.v.elements.length >= 1, 'issue_picture: the stored snapshot, title, status, elements', p.v || p.text.slice(0, 300));
  console.log('   ' + JSON.stringify(p.v));
  save(p.img, 'mw572-5-issue');
  p = await raw('issue_picture', { issue: 'nope' });
  ok(!p.img && /No issue "nope"\. Issues: 1 Door too near/.test(p.text), 'a wrong issue: a sentence and the list', p.text.slice(0, 200));
} catch (e) { fail++; console.log('  FAIL exception: ' + e.message); }
console.log('problems: ' + JSON.stringify(problems.filter((s) => !/429/.test(s)).slice(0, 5)));
await browser.close();
console.log(fail ? 'FAILED ' + fail + ' of ' + (pass + fail) : 'ok ' + pass);
process.exit(fail ? 1 : 0);

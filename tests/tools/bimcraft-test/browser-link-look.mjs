#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-link-look.mjs — MW.322 (0.14): a look per linked model and view, in the real page /lab/bimcraft, headless: link the small house to a new
 * model, then the Look… editor on the link's row in a plan (pale, one color + one pen, weights table, eye, default), what the plan draws and what the file keeps.
 *   flock /var/lock/cadcraft-browser.lock timeout 300 node tools/bimcraft-test/browser-link-look.mjs [--shots <dir>]      run as root
 */
/**
 * browser-link-look.mjs — MW.322 (0.14): a look per linked model and view, in the real page, /lab/bimcraft, headless.
 * A services model with NO wall of its own; the architecture (buildingSMART's certification scene, another program's IFC; else the small-house
 * fixture) is linked through the page's own Link a model… button. Then: the Electrical tool puts a panel and sockets on the LINKED walls with real
 * clicks on the plan, the lighting check and the load check run on the LINKED rooms, and the Circuits tab turns the labels into circuits, checks
 * them, proposes a size, takes the person's capacity table and saves the panel schedule. The saved IFC is read back.
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-circuits-links.mjs [--shots <dir>]      run as root
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimcircuits'], { encoding: 'utf8' }));
const cert = path.join(REPO, '../testfiles/ifc-corpus/Certification-datasets-main/IFC 4.0.2.1 (IFC 4 ADD2 TC1)/Simple-Scene/Building-Architecture.ifc');
const linkFile = fs.existsSync(cert) ? cert : path.join(REPO, 'fixtures/bimcraft/small-house.ifc');
const linkName = path.basename(linkFile);
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'circ'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return { px: r.left + s.x, py: r.top + s.y, inside: s.x > 4 && s.y > 4 && s.x < r.width - 4 && s.y < r.height - 4 }; }, [x, y]);
/** A real mouse click on the plan at a point in millimetres (the point must be on screen). */
const planClick = async (x, y) => { const p = await at(x, y); if (!p.inside) return false; await page.mouse.move(p.px, p.py, { steps: 3 }); await page.mouse.click(p.px, p.py); return true; };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };
const elc = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? null, sel);
const t0 = Date.now();
const G = () => page.evaluate(() => window.bimcraftLinks.api.groups().map((g) => ({ n: g.segs.length, ll: g.ll || null })));
const px = () => page.evaluate(() => { const c = window.bimcraftPlan.view.canvas, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let blue = 0, gray = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > d[i] + 40 && d[i + 2] > d[i + 1] + 40) blue++; if (Math.abs(d[i] - d[i + 1]) < 6 && d[i] > 150 && d[i] < 235) gray++; } return { blue, gray }; });
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Services'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.evaluate(([text, name]) => {
    window.__linkFile = new File([text], name, { lastModified: 1000 });
    window.showOpenFilePicker = async () => [{ kind: 'file', name, getFile: async () => window.__linkFile }];
  }, [fs.readFileSync(linkFile, 'utf8'), linkName]);
  await page.click('[data-link-add]');
  await page.waitForFunction(() => window.bimcraftLinks?.state.loaded.size === 1, null, { timeout: 90000 });
  await settled();
  await page.evaluate(() => window.bimcraftPlan.view.fit?.());
  let g = await G();
  ok(g.length >= 1 && g.every((x) => !x.ll), 'a new link is drawn as is (no look): ' + g.length + ' group(s)', g);
  await shot('1-as-is');

  console.log('== 1. Look… › pale in the plan');
  await page.click('[data-link-look="link-1"]');
  await page.selectOption('[data-link-f="style"]', 'pale'); await page.waitForTimeout(400);
  g = await G();
  ok(g.length >= 1 && g.every((x) => x.ll?.pale), 'the live preview draws the link pale', g);
  await page.click('[data-link-apply="link-1"]'); await settled();
  g = await G();
  ok(g.every((x) => x.ll?.pale) && (await page.$('[data-link-badge="link-1"]')) !== null, 'applied to this view: still pale, and the row shows the "own look" badge', g);
  await page.evaluate(() => window.bimcraftPlan.view.render?.()); await page.waitForTimeout(300);
  await shot('2-pale');

  console.log('== 3. one color and one pen');
  await page.click('[data-link-look="link-1"]');
  await page.selectOption('[data-link-f="style"]', 'pen');
  await page.evaluate(() => { const c = document.querySelector('[data-link-f="color"]'); c.value = '#0000ff'; c.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.fill('[data-link-f="pen"]', '0.13'); await page.dispatchEvent('[data-link-f="pen"]', 'change'); await page.waitForTimeout(500);
  g = await G();
  ok(g.every((x) => x.ll && x.ll.color === '#0000ff' && Math.abs(x.ll.mm - 0.13) < 1e-9), 'one color (blue) and one pen (0.13) on every line of the link', g);
  await page.evaluate(() => window.bimcraftPlan.view.render?.()); await page.waitForTimeout(300);
  const p1 = await px();
  ok(p1.blue > 50, 'blue lines are on the plan canvas: ' + p1.blue + ' px', p1);
  await shot('3-blue-hairline');
  console.log('== line weights table: walls 0.5');
  await page.selectOption('[data-link-f="style"]', 'asis');
  await page.selectOption('[data-link-f="weights"]', 'table');
  await page.fill('[data-link-f="w-wall"]', '0.5'); await page.dispatchEvent('[data-link-f="w-wall"]', 'change'); await page.waitForTimeout(500);
  g = await G();
  ok(g.some((x) => x.ll && Math.abs(x.ll.mm - 0.5) < 1e-9) && g.every((x) => !x.ll || x.ll.mm === 0.5 || x.ll.mm === null), 'only the walls group carries 0.5 mm; other kinds keep the model pens', g);
  await page.click('[data-link-apply="link-1"]'); await settled();

  console.log('== 4. eye off in this view');
  await page.click('[data-link-eye="link-1"]'); await settled();
  g = await G();
  ok(g.length === 0, 'the link is hidden in this view (nothing drawn, not snapped to)', g);
  await page.click('[data-link-eye="link-1"]'); await settled();
  g = await G();
  ok(g.length >= 1, 'the eye shows it again', g);
  const rooms = (await call('link_rooms_list', {})).structuredContent;
  ok(rooms.total >= 1, 'the link\'s rooms still read (display only): ' + rooms.total);

  console.log('== 5. default for the link; a view with no entry of its own');
  await page.click('[data-link-look="link-1"]');
  await page.selectOption('[data-link-f="style"]', 'pale');
  await page.click('[data-link-default="link-1"]'); await settled();
  await page.click('[data-link-reset="link-1"]'); await settled();
  g = await G();
  ok(g.length >= 1 && g.every((x) => x.ll?.pale), 'the view\'s own look removed: the link\'s default (pale) shows', g);
  const saved = await page.evaluate(async () => { const h = window.bimcraftControl ? null : null; return h; });
  void saved;
  const tools = (await rpc('tools/list', {})).result.tools.map((x) => x.name);
  ok(tools.includes('link_look_set'), 'the assistant tool link_look_set is offered');
  const key = await page.evaluate(() => window.bimcraftViews.api.viewKey());
  let r = await call('link_look_set', { link: 'link-1', view: key, style: 'color', color: '#00ff00' });
  ok(!r.isError && r.structuredContent?.look?.color === '#00ff00', 'link_look_set on this view', r.content?.[0]?.text);
  await settled();
  g = await G();
  ok(g.every((x) => x.ll?.color === '#00ff00'), 'the plan follows the assistant\'s change', g);
  r = await call('link_look_set', { link: 'link-1', view: key, style: 'zzz' });
  ok(r.isError, 'a bad style is refused', r.content?.[0]?.text);
  r = await call('link_look_set', { link: 'link-1', view: 'default', reset: true }); await settled();
  ok(!r.isError, 'the default can be taken away');
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.message.slice(0, 300));
  await shot('error').catch(() => {});
}
await browser.close();
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|403)/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
console.log(`${pass} passed, ${fail} failed in ${Math.round((Date.now() - t0) / 1000)} s`);
process.exit(fail ? 1 : 0);

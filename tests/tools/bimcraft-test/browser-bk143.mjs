#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-bk143.mjs: session sheets-detail-12 (0.12 W1.8), BK.143 in the real page, /lab/bimcraft, headless. One new building, then an assistant call
 * (walls_add through bimcraftControl, the same path as the agents) must leave the new walls unverified; unverified_list names them; the model's own
 * elements stay as they were; undo takes the marks back with the walls.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-bk143.mjs   (root: a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 500) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bk143'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|net::ERR/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const shot = async (name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); localStorage.setItem('cc-tours', 'off'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Bim12'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  const di = await page.evaluate(() => { const i = window.ccDocInfo?.info?.get?.() || {}; return { created: i.created || 0, day: new Date(i.created || 0).toDateString(), today: new Date().toDateString() }; });
  ok(di.created > 0 && di.day === di.today, 'DI.1: File > New building starts the drawing\'s details today (created ' + di.day + ')', di);
  const about = await page.evaluate(async () => { try { await window.ccInput.run('app.about'); } catch (e) { return String(e); } await new Promise((r) => setTimeout(r, 500)); const d = document.querySelector('[data-about]'); return d ? (d.open ?? !d.hidden) : 'no dialog'; });
  ok(about === true, 'ABT.1: ccInput.run("app.about") opens the About dialog', about);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const level = (await call('model_describe', {})).structuredContent.levels[0];

  const u0 = (await call('unverified_list', {})).structuredContent;
  console.log('   before', JSON.stringify({ n: u0.unverified, by: u0.bySource }));
  const r = await call('walls_add', { level: level.guid, points: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]], closed: true });
  ok(!r.isError, 'an assistant call draws four walls', r.content?.[0]?.text); await settled();
  const u1 = (await call('unverified_list', {})).structuredContent;
  ok(u1.unverified - u0.unverified >= 4, 'the four new walls are unverified (' + u0.unverified + ' -> ' + u1.unverified + ')', u1.bySource);
  const walls = u1.elements.filter((e) => /Wall/.test(e.class) && /Made by an assistant/.test(e.note || ''));
  ok(walls.length >= 4, 'unverified_list names them as walls "Made by an assistant"', u1.elements.slice(0, 3));
  ok(!u1.elements.some((e) => !/Made by an assistant/.test(e.note || '') && /Wall/.test(e.class) && !u0.elements.some((o) => o.id === e.id)), 'no other new element was marked');
  const marks = await call('walls_list', {}).catch(() => null);
  // a person's side: the wall's Properties shows the Verification state
  await page.click('[data-mtool="select"]'); await settled();
  const [px, py] = await at(4000, 0);
  await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled();
  await page.waitForTimeout(500);
  const props = (await page.textContent('[data-props]')).replace(/\s+/g, ' ');
  console.log('   props:', props.slice(0, 200));
  ok(/unverified|Unverified/i.test(props), 'the picked wall\'s Properties shows it as unverified');
  await shot('bk143-props');
  // undo takes walls and marks away in one step
  await page.keyboard.press('Control+z'); await settled();
  const u2 = (await call('unverified_list', {})).structuredContent;
  ok(u2.unverified === u0.unverified, 'undo takes the marks back with the walls (' + u2.unverified + ' left)', u2.unverified);
  ok(!problems.length, 'no page errors', problems);
} catch (e) { fail++; console.log('  FAIL run stopped: ' + (e.stack || e).toString().slice(0, 700)); }
finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

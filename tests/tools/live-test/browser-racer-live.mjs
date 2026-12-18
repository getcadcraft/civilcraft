#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
/**
 * browser-racer-live.mjs — Blueprint Racer for two people over TeamWork (FX.1331), in two real /lab/cadcraft windows joined through
 * the Rust session server (plain, loopback). Run as root: node tools/live-test/browser-racer-live.mjs [--shots <dir>]
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(here, '../..');
const si = process.argv.indexOf('--shots'), SHOTS = si >= 0 ? process.argv[si + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const cache = '/root/.cache/ms-playwright';
const build = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const TOKEN = 'rl-' + Math.random().toString(36).slice(2);
const srv = spawn(path.join(here, 'server/target/release/live-server'), ['--bind', '127.0.0.1:0', '--app', 'cadcraft', '--auto-approve', '--plain', '--token', TOKEN], { stdio: ['pipe', 'pipe', 'inherit'] });
const { addr } = JSON.parse(await new Promise((r) => readline.createInterface({ input: srv.stdout }).once('line', r)));
const browser = await chromium.launch({ executablePath: path.join(cache, build, 'chrome-linux64/chrome'), args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const problems = [];
async function open(name, role) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* none */ } });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(name + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /\] live /.test(m.text())) problems.push(name + ' console: ' + m.text()); });
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons && (window.ccAddons.list().find((a) => a.id === 'game-racer') || {}).state !== undefined);
  const wired = await page.evaluate(() => !!(window.ccLive && typeof window.ccLive.on === 'function'));
  await page.evaluate(async ({ addr, name, role, TOKEN }) => {
    const { LiveClient, webSocketTransport } = await import('/assets/apps/cadcraft/dev/live-client.js');
    const adapter = { app: 'cadcraft', schema: 1, onLocalChange() {}, invert: () => [], apply() {}, touched: () => [], load() {}, snapshot: () => new Uint8Array(0) };
    const c = new LiveClient({ transport: webSocketTransport(`ws://${addr}/live`), adapter, name, secure: false, ...(role ? { role, token: TOKEN } : {}) });
    window.ccLive = { client: c, on: () => () => {} };   // the add-on finds its session here
    window.__live = c;
    c.connect();
    await window.ccAddons.loader.setEnabled('game-racer', true);
  }, { addr, name, role, TOKEN });
  await page.waitForFunction(() => window.__live.status === 'live', null, { timeout: 8000 });
  return { page, wired };
}
const press = (p, text) => p.evaluate((t) => { const b = [...document.querySelectorAll('.race-dlg button')].find((x) => x.textContent === t && !x.hidden); if (b) b.click(); return !!b; }, text);
const tick = (p) => p.evaluate(() => { const c = document.getElementById('race-together'); c.checked = true; c.dispatchEvent(new Event('change')); });
const state = (p) => p.evaluate(() => { const r = window.ccRacer && window.ccRacer.race(); return r ? { t: r.t, cars: r.cars.map((c) => ({ name: c.name, remote: !!c.remote, x: c.x, y: c.y, finished: c.finished, place: c.place })), live: window.ccRacer.live() } : null; });
try {
  const A = await open('Ada', 'host'), B = await open('Bram', '');
  ok(A.wired && B.wired, 'the lab page offers its TeamWork session to add-ons (window.ccLive)');
  for (const P of [A, B]) {
    await P.page.evaluate(() => window.cadcraft.engine.text('RACE'));
    await P.page.waitForSelector('dialog.race-dlg[open]');
    await P.page.waitForFunction(() => !document.querySelector('[data-for="race-together"]').hidden, null, { timeout: 5000 });
  }
  ok(true, 'both see "Race the people in this session"');
  const before = await A.page.evaluate(() => [...window.cadcraft.doc.model.values()].length);
  await tick(A.page); await tick(B.page);
  await A.page.waitForFunction(() => /Ready: Bram/.test(document.querySelector('.race-card').textContent), null, { timeout: 5000 }).catch(async (e) => {
    for (const P of [A, B]) console.log(await P.page.evaluate(() => JSON.stringify({ role: window.__live.role, addons: window.__live.addons, mine: window.__live.addonState, peers: [...window.__live.peers.values()], presence: [...window.__live.presence], text: document.querySelector('.race-card').textContent.slice(0, 300), perms: window.ccAddons.list().find((a) => a.id === 'game-racer') })));
    throw e;
  });
  ok(true, 'Ada sees that Bram is ready');
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await A.page.screenshot({ path: path.join(SHOTS, 'live-lobby.png') }); }
  await A.page.evaluate(() => { document.getElementById('race-laps').value = '2'; });
  ok(await press(A.page, 'Start for everyone ready'), 'Ada starts');
  await B.page.waitForFunction(() => window.ccRacer.race() && window.ccRacer.live(), null, { timeout: 5000 });
  await A.page.waitForTimeout(600);
  let a = await state(A.page), b = await state(B.page);
  ok(a && b && a.live.id === b.live.id, 'the same race in both windows');
  ok(a.cars.length === 2 && b.cars.length === 2 && a.cars.some((c) => c.remote && c.name === 'Bram') && b.cars.some((c) => c.remote && c.name === 'Ada'), 'each has its own car and the other person’s', JSON.stringify([a.cars, b.cars]));
  ok(Math.abs(a.t - b.t) < 1.2, 'the lights run together', `${a.t} / ${b.t}`);
  ok((await A.page.evaluate(() => [...window.cadcraft.doc.model.values()].length)) === before, 'a shared race draws nothing into the drawing');
  // Ada drives; Bram sees the car move where Ada has it
  await A.page.waitForTimeout(3200);
  const start = (await state(B.page)).cars.find((c) => c.remote);
  await A.page.keyboard.down('ArrowUp'); await A.page.waitForTimeout(2000);
  if (SHOTS) await B.page.screenshot({ path: path.join(SHOTS, 'live-bram.png') });
  await A.page.keyboard.up('ArrowUp');
  await A.page.waitForTimeout(2500);
  a = await state(A.page); b = await state(B.page);
  const mine = a.cars.find((c) => !c.remote), seen = b.cars.find((c) => c.remote);
  ok(Math.hypot(seen.x - start.x, seen.y - start.y) > 5, 'Bram sees Ada’s car move', `${Math.hypot(seen.x - start.x, seen.y - start.y)} m`);
  ok(Math.hypot(seen.x - mine.x, seen.y - mine.y) < 4, 'and where Ada has it', `${Math.hypot(seen.x - mine.x, seen.y - mine.y)} m apart`);
  // the host's switch stops it
  await A.page.evaluate(() => window.__live.setAddons(false));
  await B.page.waitForTimeout(4500);
  b = await state(B.page);
  ok(b.cars.length === 1, 'host switch off: the other car leaves the track', String(b.cars.length));
  ok(!problems.length, 'no errors in either window', problems.slice(0, 5).join(' | '));
} catch (e) {
  ok(false, 'the run', e.message + ' | ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close(); srv.kill();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

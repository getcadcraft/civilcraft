#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
/**
 * browser-hearts-live.mjs — Card Table: Hearts (FX.1331's sample for makers) played by two real /lab/cadcraft windows through the
 * Rust session server: private hands, a whole hand of 13 tricks, computer seats. Run as root:
 *   node tools/live-test/browser-hearts-live.mjs [--shots <dir>]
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
const TOKEN = 'hl-' + Math.random().toString(36).slice(2);
const srv = spawn(path.join(here, 'server/target/release/live-server'), ['--bind', '127.0.0.1:0', '--app', 'cadcraft', '--auto-approve', '--plain', '--token', TOKEN], { stdio: ['pipe', 'pipe', 'inherit'] });
const { addr } = JSON.parse(await new Promise((r) => readline.createInterface({ input: srv.stdout }).once('line', r)));
const browser = await chromium.launch({ executablePath: path.join(cache, build, 'chrome-linux64/chrome'), args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--disable-background-timer-throttling'] });
const problems = [];
async function open(name, role) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(name + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /\] live /.test(m.text())) problems.push(name + ' console: ' + m.text()); });
  await page.goto('https://getcadcraft.com/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons && (window.ccAddons.list().find((a) => a.id === 'game-hearts') || {}).state !== undefined);
  await page.evaluate(async ({ addr, name, role, TOKEN }) => {
    const { LiveClient, webSocketTransport } = await import('/assets/apps/cadcraft/dev/live-client.js');
    const adapter = { app: 'cadcraft', schema: 1, onLocalChange() {}, invert: () => [], apply() {}, touched: () => [], load() {}, snapshot: () => new Uint8Array(0) };
    const c = new LiveClient({ transport: webSocketTransport(`ws://${addr}/live`), adapter, name, secure: false, ...(role ? { role, token: TOKEN } : {}) });
    window.ccLive = { client: c, on: () => () => {} };
    window.__live = c; window.__heard = [];
    c.on('addon-message', (m) => window.__heard.push(m));
    c.connect();
    await window.ccAddons.loader.setEnabled('game-hearts', true);
  }, { addr, name, role, TOKEN });
  await page.waitForFunction(() => window.__live.status === 'live', null, { timeout: 8000 });
  await page.evaluate(() => window.cadcraft.engine.text('HEARTS'));
  await page.waitForSelector('dialog.cards-dlg[open]');
  return page;
}
const press = (p, text) => p.evaluate((t) => { const b = [...document.querySelectorAll('.cards-dlg button')].find((x) => x.textContent === t && !x.disabled); if (b) b.click(); return !!b; }, text);
const hand = (p) => p.evaluate(() => [...document.querySelectorAll('.cards-row button')].filter((x) => /[♣♦♥♠]$/.test(x.textContent)).map((b) => b.textContent));
try {
  const A = await open('Ada', 'host'), B = await open('Bram', '');
  ok(await press(A, 'Play the computer'), 'Ada plays the computer');
  const solo = Date.now();
  while (!(await A.evaluate(() => /Hand over/.test(document.querySelector('.cards-dlg').textContent))) && Date.now() - solo < 90000) {
    await A.evaluate(() => { const b = [...document.querySelectorAll('.cards-dlg button:not([disabled])')].find((x) => /[♣♦♥♠]$/.test(x.textContent)); if (b) b.click(); });
    await A.waitForTimeout(150);
  }
  ok(await press(A, 'Next hand'), 'a whole hand against the computer, and the next one offered');
  for (const P of [A, B]) await press(P, 'Play over TeamWork');
  ok(await press(A, 'Sit down') && await press(B, 'Sit down'), 'both sit down');
  await A.waitForFunction(() => /At the table: You, Bram/.test(document.querySelector('.cards-dlg').textContent), null, { timeout: 5000 });
  ok(await press(A, 'Deal'), 'Ada deals');
  await B.waitForFunction(() => [...document.querySelectorAll('.cards-row button')].filter((x) => /[♣♦♥♠]$/.test(x.textContent)).length > 0, null, { timeout: 5000 });
  await A.waitForTimeout(100);
  const [ha, hb] = [await hand(A), await hand(B)];
  ok(ha.length >= 12 && hb.length >= 12 && !ha.some((c) => hb.includes(c)), 'each sees their own cards only', `${ha.length} / ${hb.length}`);
  ok((await A.evaluate(() => window.__heard.filter((m) => m.d && m.d.hand && m.c !== window.__live.c).length)) === 0, 'nobody else’s hand reaches a window');
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await B.screenshot({ path: path.join(SHOTS, 'hearts-bram.png') }); }
  // play the whole hand: whoever has an allowed card presses it
  const done = () => A.evaluate(() => /Hand over/.test(document.querySelector('.cards-dlg').textContent));
  const t0 = Date.now();
  while (!(await done()) && Date.now() - t0 < 90000) {
    for (const P of [A, B]) await P.evaluate(() => { const b = [...document.querySelectorAll('.cards-row button:not([disabled])')].find((x) => /[♣♦♥♠]$/.test(x.textContent)); if (b) b.click(); });
    await A.waitForTimeout(150);
  }
  ok(await done(), 'a whole hand is played out');
  await B.waitForFunction(() => /Hand over/.test(document.querySelector('.cards-dlg').textContent), null, { timeout: 5000 });
  const table = await B.evaluate(() => window.__live.addons.data['game-hearts'].keys.table[0]);
  const sum = table.taken.reduce((a, b) => a + b, 0);
  ok(table.tricks === 13 && sum === 26 && table.counts.every((n) => n === 0), '13 tricks, 26 points, no cards left', JSON.stringify(table.taken));
  ok((await hand(B)).length === 0, 'Bram’s hand is empty');
  ok(!problems.length, 'no errors in either window', problems.slice(0, 5).join(' | '));
} catch (e) {
  ok(false, 'the run', e.message + ' | ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close(); srv.kill();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

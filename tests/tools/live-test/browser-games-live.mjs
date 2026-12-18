#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// runs-as: root
// lane: browser
/**
 * browser-games-live.mjs — the Spades and Chess add-ons in real /lab/cadcraft windows: against the computer, then two people over
 * the Rust session server. Run as root:
 *   node tools/live-test/browser-games-live.mjs [--shots <dir>]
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
  await page.waitForFunction(() => !!window.cadcraft && !!window.ccAddons && (window.ccAddons.list().find((a) => a.id === 'game-chess') || {}).state !== undefined);
  await page.evaluate(async ({ addr, name, role, TOKEN }) => {
    const { LiveClient, webSocketTransport } = await import('/assets/apps/cadcraft/dev/live-client.js');
    const adapter = { app: 'cadcraft', schema: 1, onLocalChange() {}, invert: () => [], apply() {}, touched: () => [], load() {}, snapshot: () => new Uint8Array(0) };
    const c = new LiveClient({ transport: webSocketTransport(`ws://${addr}/live`), adapter, name, secure: false, ...(role ? { role, token: TOKEN } : {}) });
    window.ccLive = { client: c, on: () => () => {} };
    window.__live = c; window.__heard = [];
    c.on('addon-message', (m) => window.__heard.push(m));
    c.connect();
    for (const id of ['game-spades', 'game-chess']) await window.ccAddons.loader.setEnabled(id, true);
  }, { addr, name, role, TOKEN });
  await page.waitForFunction(() => window.__live.status === 'live', null, { timeout: 8000 });
  return page;
}
const press = (p, dlg, text) => p.evaluate(([d, t]) => { const b = [...document.querySelectorAll(d + ' button')].find((x) => x.textContent === t && !x.disabled); if (b) b.click(); return !!b; }, [dlg, text]);
const show = async (p, cmd, dlg) => { await p.evaluate((c) => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); window.cadcraft.engine.text(c); }, cmd); await p.waitForSelector(dlg + '[open]'); };
const says = (p, dlg, re, ms = 8000) => p.waitForFunction(([d, r]) => new RegExp(r).test(document.querySelector(d).textContent), [dlg, re], { timeout: ms });
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
/** Whoever may act in Spades presses one button: a bid, else an allowed card. */
const spadesAct = (p) => p.evaluate(() => { const d = document.querySelector('.spades-dlg'); const bids = [...d.querySelectorAll('button')].filter((b) => /^(Nil|1[0-3]|[1-9])$/.test(b.textContent)); if (bids.length) { bids[3].click(); return; } const c = [...d.querySelectorAll('button:not([disabled])')].find((b) => /[♣♦♥♠]$/.test(b.textContent)); if (c) c.click(); });
async function spadesHand(pages) {
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    if (await pages[0].evaluate(() => /Hand over|win the game/.test(document.querySelector('.spades-dlg').textContent))) return true;
    for (const P of pages) await spadesAct(P);
    await pages[0].waitForTimeout(150);
  }
  return false;
}
const sq = (p, s) => p.click(`.chess-board button[data-sq="${s}"]`);
const piece = (p, s) => p.evaluate((q) => document.querySelector(`.chess-board button[data-sq="${q}"]`).getAttribute('aria-label'), s);
try {
  const A = await open('Ada', 'host'), B = await open('Bram', '');
  console.log('== against the computer');
  await show(A, 'CHESS', '.chess-dlg');
  ok(await press(A, '.chess-dlg', 'Play the computer') && await press(A, '.chess-dlg', 'Start'), 'Chess starts against the computer');
  await sq(A, 'e2'); await sq(A, 'e4');
  ok(await piece(A, 'e4') === 'e4 white pawn', 'my move is made');
  await says(A, '.chess-dlg', 'Your turn');
  ok((await A.evaluate(() => [...document.querySelectorAll('.chess-board button')].filter((b) => /black/.test(b.getAttribute('aria-label')) && +b.dataset.sq[1] < 7).length)) === 1, 'the computer answers with a move');
  await shot(A, 'chess-computer');
  await show(A, 'SPADES', '.spades-dlg');
  ok(await press(A, '.spades-dlg', 'Play the computer'), 'Spades deals against the computer');
  await says(A, '.spades-dlg', 'Your bid');
  await shot(A, 'spades-computer');
  ok(await spadesHand([A]), 'a whole hand with three computer seats');
  console.log('== over TeamWork');
  await show(A, 'CHESS', '.chess-dlg'); await show(B, 'CHESS', '.chess-dlg');
  for (const P of [A, B]) ok(await press(P, '.chess-dlg', 'Play over TeamWork') && await press(P, '.chess-dlg', 'Sit down'), 'chess: sits down');
  await says(A, '.chess-dlg', 'At the table: You, Bram');
  ok(await press(A, '.chess-dlg', 'Start'), 'chess: Ada starts');
  await says(B, '.chess-dlg', 'White: Ada\\. Black: You');
  ok(true, 'chess: Bram plays Black against Ada');
  await sq(A, 'f2'); await sq(A, 'f3'); await says(B, '.chess-dlg', 'Your turn');
  await sq(B, 'e7'); await sq(B, 'e5'); await says(A, '.chess-dlg', 'Your turn');
  await sq(A, 'g2'); await sq(A, 'g4'); await says(B, '.chess-dlg', 'Your turn');
  await shot(B, 'chess-teamwork');
  await sq(B, 'd8'); await sq(B, 'h4');
  await says(A, '.chess-dlg', 'Checkmate: Bram won');
  ok(true, 'chess: a game played to checkmate, seen by both');
  await show(A, 'SPADES', '.spades-dlg'); await show(B, 'SPADES', '.spades-dlg');
  for (const P of [A, B]) ok(await press(P, '.spades-dlg', 'Play over TeamWork') && await press(P, '.spades-dlg', 'Sit down'), 'spades: sits down');
  await says(A, '.spades-dlg', 'At the table: You, Bram');
  ok(await press(A, '.spades-dlg', 'Deal'), 'spades: Ada deals');
  await says(B, '.spades-dlg', 'You \\+|\\+ You');
  const cards = (p) => p.evaluate(() => [...document.querySelectorAll('.spades-dlg button')].map((b) => b.textContent).filter((x) => /[♣♦♥♠]$/.test(x)));
  await B.waitForFunction(() => [...document.querySelectorAll('.spades-dlg button')].filter((b) => /[♣♦♥♠]$/.test(b.textContent)).length === 13, null, { timeout: 8000 });
  const [ha, hb] = [await cards(A), await cards(B)];
  ok(ha.length === 13 && hb.length === 13 && !ha.some((c) => hb.includes(c)), 'spades: each sees only their own cards');
  ok(/Ada \+ You|You \+ Ada/.test(await B.evaluate(() => document.querySelector('.spades-dlg').textContent)), 'spades: Bram is Ada’s partner');
  ok(await spadesHand([A, B]), 'spades: a whole hand played');
  ok(!problems.length, 'no errors in either window', problems.slice(0, 5).join(' | '));
} catch (e) {
  ok(false, 'the run', e.message.split('\n')[0] + ' | ' + problems.slice(0, 5).join(' | '));
} finally {
  await browser.close(); srv.kill();
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

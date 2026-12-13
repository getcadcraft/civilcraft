#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-select-why.mjs — FX.723 (m-1743): a click that takes more than one object says why (one block, or a group), Properties
 * offers Explode / Ungroup, and EXPLODE on grouped objects points to UNGROUP. Lab CadCraft, headless.
 *
 *   node tools/cadcraft-test/browser-select-why.mjs [--shots <dir>]
 *
 * Run as root (test admin cctest+cadcraft@projectz.xyz through tools/cadcraft-test/admin.php, disabled again at the end).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });   // 429 = the server's rate limit on repeated test runs
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const log = async () => ((await page.textContent('[data-history]').catch(() => '')) || '');
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const sel = () => page.evaluate(() => [...window.cadcraft.host.selection].map((id) => window.cadcraft.doc.get(id)?.type));
const why = () => page.evaluate(() => document.querySelector('[data-props-why]')?.innerText.replace(/\s+/g, ' ') || '');
const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };

async function start(kind) {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  await page.evaluate((kind) => {
    const { doc } = window.cadcraft;
    const ents = [];
    for (let i = 0; i < 8; i++) { ents.push({ type: 'line', layer: '0', x1: 0, y1: i * 50, x2: 600, y2: i * 50 }); ents.push({ type: 'circle', layer: '0', cx: 100 + i * 60, cy: 500, r: 25 }); }
    doc.change('seed', () => {
      if (kind === 'block') { doc.blocks.set('PLAN', { name: 'PLAN', base: { x: 0, y: 0 }, entities: ents }); doc.add({ type: 'insert', layer: '0', color: null, block: 'PLAN', x: 0, y: 0, sx: 1, sy: 1, rot: 0 }); }
      else for (const e of ents) doc.add(kind === 'group' ? { ...e, xd: { CADCRAFT_GROUP: [[1000, 'FLOOR'], [1070, 1], [1000, '']] } } : e);
    });
  }, kind);
  await typeCmd('ZOOM'); await typeCmd('E');
  await page.keyboard.press('Escape');
  const p = await screen(300, 100);
  await page.mouse.move(p.x, p.y - 30); await page.mouse.move(p.x, p.y); await page.waitForTimeout(250);
  // the status line is cleared after 4 s: catch what a click writes there
  await page.evaluate(() => { window.__hints = []; const all = document.querySelectorAll('*'); new MutationObserver((ms) => { for (const m of ms) { const s = (m.target.textContent || '').trim(); if (s && s.length < 300) window.__hints.push(s); } }).observe(document.body, { childList: true, characterData: true, subtree: true }); });
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(500);
  return p;
}
const hinted = (re) => page.evaluate((src) => window.__hints.some((s) => new RegExp(src).test(s)), re.source);

try {
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);

  console.log('\n== a drawing that is one block');
  let p = await start('block');
  ok((await sel()).join() === 'insert', 'one click selects the block');
  ok(await hinted(/A block: its objects select as one\. Explode \(X\) breaks it up\./), 'the status line says it is a block and names Explode');
  ok(/This is a block \(PLAN\)/.test(await why()), 'Properties says it is a block, by name', await why());
  await shot('block-clicked');
  await page.click('[data-why-explode]'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.cadcraft.doc.entities.size === 16 && ![...window.cadcraft.doc.entities.values()].some((e) => e.type === 'insert')), 'the Explode button breaks it into its 16 objects');
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(400);
  ok((await sel()).join() === 'line', 'a click now selects one line');
  ok((await why()) === '', 'and Properties shows no note for a plain line');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => [...window.cadcraft.doc.entities.values()].filter((e) => e.type === 'insert').length === 1), 'Ctrl+Z brings the block back');

  console.log('\n== a drawing whose objects are in one group');
  p = await start('group');
  ok((await sel()).length === 16, 'one click selects the 16 grouped objects');
  ok(await hinted(/16 objects selected, in group FLOOR\. UNGROUP takes it apart\./), 'the status line names the group and UNGROUP');
  ok(/These objects are in a group \(FLOOR\)/.test(await why()), 'Properties says they are in a group, by name', await why());
  await shot('group-clicked');
  await typeCmd('EXPLODE');
  ok(/These objects are in a group, not a block.*UNGROUP/.test((await log()).slice(-400)), 'EXPLODE on them points to UNGROUP', (await log()).slice(-200));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  p = await screen(300, 100);   // the command history grew: the drawing moved on the page
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(400);
  await page.click('[data-why-ungroup]'); await page.waitForTimeout(400);
  ok(await page.evaluate(() => ![...window.cadcraft.doc.entities.values()].some((e) => e.xd?.CADCRAFT_GROUP?.some((r) => r[1] === 'FLOOR'))), 'the Ungroup button takes the group apart');
  ok(await page.evaluate(() => window.cadcraft.doc.entities.size === 16), 'its objects stay');
  await page.keyboard.press('Escape');
  p = await screen(300, 100);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(400);
  ok((await sel()).join() === 'line', 'a click now selects one line');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  p = await screen(300, 100);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(400);
  ok((await sel()).length === 16, 'Ctrl+Z brings the group back');
  await page.keyboard.press('Escape');
  await typeCmd('PICKSTYLE'); await typeCmd('0');
  p = await screen(300, 100);
  await page.mouse.click(p.x, p.y); await page.waitForTimeout(400);
  ok((await sel()).length === 1 && (await why()) === '', 'with PICKSTYLE 0 a click selects one object and there is no note');

  console.log('\n== plain objects');
  p = await start('plain');
  ok((await sel()).join() === 'line', 'one click selects one line');
  ok(!(await hinted(/A block:|objects selected, in group/)) && (await why()) === '', 'no hint and no note');
  await typeCmd('EXPLODE');
  ok(/Only polylines, block references and dimensions explode/.test((await log()).slice(-300)), 'EXPLODE on a line keeps its usual message');

  ok(!problems.length, 'no console or page errors', problems.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { encoding: 'utf8' });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-paste-own-fx764.mjs — FX.764 / FX.765: Ctrl+V after a copy in CadCraft pastes the OBJECTS (following the pointer until placed),
 * not the picture Copy also puts on the system clipboard; a picture from another program still pastes as a picture.
 * Headless Chromium with clipboard-read / clipboard-write granted, real Ctrl+C / Ctrl+V key presses, against /lab/cadcraft.
 *   node tools/cadcraft-test/browser-paste-own-fx764.mjs [--shots <dir>]      (run as root; test admin session; under the browser lock)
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
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline'); } catch {} });

async function openTab() {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return page;
}
const over = (page, x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
async function pointAt(page, x, y) { const p = await over(page, x, y); await page.mouse.move(p.x - 4, p.y - 3); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); return p; }
const count = (page) => page.evaluate(() => window.cadcraft.doc.all().length);
const types = (page) => page.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).sort().join(','));
const running = (page) => page.evaluate(() => window.cadcraft.engine.running || '');

async function drawAndCopy(page) {
  await page.evaluate(() => {
    const { doc, host } = window.cadcraft;
    host.zoomWindow({ x: -20, y: -20 }, { x: 200, y: 140 });
    doc.change('fx764 setup', () => {
    const a = doc.add({ type: 'line', x1: 0, y1: 0, x2: 40, y2: 0 });
    const b = doc.add({ type: 'circle', cx: 20, cy: 25, r: 10 });
    const c = doc.add({ type: 'text', x: 60, y: 10, h: 5, rot: 0, s: 'Plain text', ha: 'left', va: 'baseline', wf: 1 });
    const d = doc.add({ type: 'text', x: 60, y: 40, h: 4, rot: 0, s: 'Line one\nLine two', mt: 'Line one\\PLine two', ha: 'left', va: 'baseline', wf: 1 });
    window.__ids = [a.id, b.id, c.id, d.id];
    });
  });
  await page.waitForTimeout(300);
}
async function copyIds(page, ids) {
  await page.evaluate((ids) => { window.cadcraft.host.systemCopied = null; window.cadcraft.host.setSelection(new Set(ids)); }, ids);
  await page.mouse.move(600, 400);
  await page.keyboard.press('Control+c');
  await page.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
}

try {
  console.log('== same drawing: objects, TEXT, MTEXT');
  const p1 = await openTab();
  await p1.evaluate(() => { localStorage.removeItem('cadcraft.clipboard'); localStorage.removeItem('cadcraft.sysclip'); });
  await drawAndCopy(p1);
  const ids = await p1.evaluate(() => window.__ids);
  await copyIds(p1, ids);
  const sys = await p1.evaluate(async () => { const items = await navigator.clipboard.read(); return items.flatMap((i) => i.types); });
  ok(sys.includes('image/png'), 'Copy put a PNG on the system clipboard (' + sys.join(', ') + ')');
  const n0 = await count(p1);
  await pointAt(p1, 120, 80);
  await p1.keyboard.press('Control+v');
  await p1.waitForTimeout(800);
  ok(await count(p1) === n0 && await running(p1) === 'PASTECLIP', 'Ctrl+V starts PASTECLIP (follows the pointer), nothing placed yet; no picture added', 'count ' + await count(p1) + ' running ' + await running(p1));
  const prev = await p1.evaluate(() => { const v = window.cadcraft.engine; return JSON.stringify(Object.keys(v).filter((k) => /prev/i.test(k))); });
  if (SHOTS) await p1.screenshot({ path: path.join(SHOTS, 'ctrlv-following.png') });
  const hang = await pointAt(p1, 120, 80);
  await p1.mouse.click(hang.x, hang.y);
  await p1.waitForTimeout(500);
  ok(await count(p1) === n0 + 4 && !(await types(p1)).includes('picture') && !(await types(p1)).includes('image'), 'a click places the four objects (' + await types(p1) + ')');
  // where the pasted objects went: the copy's lower-left (base) is at the click; the plain text keeps its offset to the others
  const geo = await p1.evaluate((ids) => { const all = window.cadcraft.doc.all(); const src = all.filter((e) => ids.includes(e.id)); const neu = all.filter((e) => !ids.includes(e.id)); return { src: src.map((e) => [e.type, e.x ?? e.x1 ?? e.cx, e.y ?? e.y1 ?? e.cy]), neu: neu.map((e) => [e.type, e.x ?? e.x1 ?? e.cx, e.y ?? e.y1 ?? e.cy]) }; }, ids);
  const moved = geo.neu.every((n) => !geo.src.some((s) => s[0] === n[0] && Math.abs(s[1] - n[1]) < 1e-6 && Math.abs(s[2] - n[2]) < 1e-6));
  ok(moved, 'the pasted copies are NOT on top of their sources (they went where the pointer was)', JSON.stringify(geo));
  const tx = geo.neu.filter((n) => n[0] === 'text').sort((a, b) => a[2] - b[2]);
  const sx = geo.src.filter((n) => n[0] === 'text').sort((a, b) => a[2] - b[2]);
  ok(tx.length === 2 && Math.abs((tx[0][1] - sx[0][1]) - (tx[1][1] - sx[1][1])) < 1e-6, 'TEXT and MTEXT moved together by the same offset (insertion points keep their layout)', JSON.stringify([tx, sx]));
  const mt = await p1.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'text' && e.mt).length);
  ok(mt === 2, 'the MTEXT kept its formatting codes on the copy');

  console.log('== TEXT alone and MTEXT alone: hangs by its insertion point');
  for (const [name, idx] of [['TEXT', 2], ['MTEXT', 3]]) {
    await p1.evaluate(() => { const d = window.cadcraft.doc; d.change('fx764 clean', () => d.all().filter((e) => !window.__ids.includes(e.id)).forEach((e) => d.remove(e.id))); });
    await copyIds(p1, [ids[idx]]);
    const before = await count(p1);
    await pointAt(p1, 150, 110);
    await p1.keyboard.press('Control+v');
    await p1.waitForTimeout(700);
    ok(await running(p1) === 'PASTECLIP' && await count(p1) === before, name + ': Ctrl+V waits for a point (hovering), not placed on its source');
    const hp = await pointAt(p1, 150, 110);
    await p1.mouse.click(hp.x, hp.y); await p1.waitForTimeout(400);
    const t = await p1.evaluate((ids) => window.cadcraft.doc.all().filter((e) => !ids.includes(e.id)).map((e) => [e.x, e.y, e.s]), ids);
    ok(t.length === 1 && Math.abs(t[0][0] - 150) < 0.5 && Math.abs(t[0][1] - 110) < 0.5, name + ': the pasted text sits at the clicked point', JSON.stringify(t));
  }

  console.log('== between two drawings (tabs)');
  await copyIds(p1, ids);
  const p2 = await openTab();
  const m0 = await count(p2);
  await p2.bringToFront();
  await pointAt(p2, 50, 50);
  await p2.keyboard.press('Control+v');
  await p2.waitForTimeout(900);
  ok(await running(p2) === 'PASTECLIP' && await count(p2) === m0, 'the other drawing: Ctrl+V starts PASTECLIP for the copied objects', 'running ' + await running(p2) + ' n ' + await count(p2));
  const hp2 = await pointAt(p2, 50, 50);
  await p2.mouse.click(hp2.x, hp2.y); await p2.waitForTimeout(400);
  ok(await count(p2) === m0 + 4 && (await types(p2)) === 'circle,line,text,text', 'the four objects arrived in the other drawing (' + await types(p2) + ')');

  console.log('== a picture from another program still pastes as a picture');
  await p2.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 37; c.height = 23; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 37, 23);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });
  const k0 = await count(p2);
  await pointAt(p2, 90, 90);
  await p2.keyboard.press('Control+v');
  await p2.waitForTimeout(900);
  const added = await p2.evaluate(() => window.cadcraft.doc.all().slice(-1)[0]?.type);
  ok(await count(p2) === k0 + 1 && /image|picture|pic|insert/.test(added || ''), 'a foreign 37 x 23 PNG pastes as a picture (' + added + ')', 'n ' + (await count(p2)) + ' ' + added);
  ok(await running(p2) === '', 'no paste is left running');

  console.log('== Ctrl+Shift+V still pastes in place');
  await copyIds(p1, [ids[0]]);
  await p1.bringToFront();
  const j0 = await count(p1);
  await p1.keyboard.press('Control+Shift+v'); await p1.waitForTimeout(500);
  ok(await count(p1) === j0 + 1, 'Ctrl+Shift+V pastes the object at its original place');

  console.log('\nproblems: ' + (problems.length ? '\n' + problems.join('\n') : 'none'));
  ok(problems.length === 0, 'no console errors');
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

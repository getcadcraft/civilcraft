#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cad-paste-floor-1211.mjs — FX.1076 (request s-2729): in the lab, make three floors, draw a wall (and a loose line) on each,
 * copy from floor 2 and paste on floor 3, copy from floor 3 and paste on the ground floor (typed PASTECLIP, PASTEORIG and Ctrl+V), and
 * read back each pasted object's floor. Both layouts (the default and ?workspace=pro-cad1).
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-paste-floor-1211.mjs [--shots <dir>] [--area lab|use]
 * Run as root; test admin through tools/cadcraft-test/admin.php (tag cpastefloor). Shots default to tmp/shots/msg1211-cad-paste-floor/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : path.join(REPO, 'tmp/shots/msg1211-cad-paste-floor');
const AREA = args.includes('--area') ? args[args.indexOf('--area') + 1] : 'lab';
fs.mkdirSync(SHOTS, { recursive: true });
const t0 = Date.now();
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'cpastefloor'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

async function open(ws) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline'); localStorage.removeItem('cadcraft.clipboard'); } catch {} });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(ws + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(ws + ' pageerror: ' + e.message));
  await page.goto(BASE + '/' + AREA + '/cadcraft' + (ws === 'pro-cad1' ? '?workspace=pro-cad1' : ''), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  return { ctx, page };
}

try {
  for (const ws of ['classic', 'pro-cad1']) {
    console.log('\n== ' + ws + ' (' + AREA + ')');
    const { ctx, page } = await open(ws);
    const cc = (fn, arg) => page.evaluate(fn, arg);
    const shot = (n) => page.screenshot({ path: path.join(SHOTS, ws + '-' + n + '.png') });
    const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(220); };
    const hist = () => cc(() => [...document.querySelectorAll('[data-history] > *')].map((e) => e.textContent.trim()).slice(-4).join(' | '));
    // floors through the module's own functions (the same ones the Floors panel calls), three floors, ground active
    await cc(async () => { const F = await import('/assets/apps/cadcraft/dev/floors.js'); const d = window.cadcraft.doc; F.enableFloors(d, ['Ground floor', 'First floor']); F.addFloor(d, 'Second floor'); window.cadcraft.host.zoomWindow({ x: -50, y: -50 }, { x: 400, y: 300 }); });
    const floorsOf = () => cc(async () => { const F = await import('/assets/apps/cadcraft/dev/floors.js'); const d = window.cadcraft.doc; return d.all().map((e) => ({ id: e.id, type: e.type, floor: F.floorOf(d, e), tag: F.floorIdOf(e) })); });
    const setActive = (id) => cc(async (id) => { const F = await import('/assets/apps/cadcraft/dev/floors.js'); F.setActiveFloor(window.cadcraft.doc, id); }, id);
    const sel = (ids) => cc((ids) => window.cadcraft.host.setSelection(new Set(ids)), ids);
    const known = new Set();
    const fresh = async () => { const all = await floorsOf(); const r = all.filter((e) => !known.has(e.id)); r.forEach((e) => known.add(e.id)); return r; };
    const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
    const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(120); await page.mouse.click(p.x, p.y); await page.waitForTimeout(200); };

    // a wall and a plain line on each floor, drawn with the commands
    const made = {};
    for (const [i, fid] of ['f1', 'f2', 'f3'].entries()) {
      await setActive(fid);
      await typeCmd('WALL'); await typeCmd('0,' + (i * 80)); await typeCmd('300,' + (i * 80)); await typeCmd('');
      await typeCmd('L'); await typeCmd('0,' + (i * 80 + 30)); await typeCmd('200,' + (i * 80 + 30)); await typeCmd('');
      await page.keyboard.press('Escape');
      made[fid] = await fresh();
    }
    ok(made.f1.length >= 2 && made.f2.length >= 2 && made.f3.length >= 2, 'drew a wall and a line on each of the three floors', JSON.stringify(Object.values(made).map((a) => a.length)) + ' ' + (await hist()));
    ok(made.f1.every((e) => e.floor === 'f1') && made.f2.every((e) => e.floor === 'f2') && made.f3.every((e) => e.floor === 'f3'), 'each floor holds its own: ' + JSON.stringify(Object.fromEntries(Object.entries(made).map(([k, v]) => [k, v.map((e) => e.floor + (e.tag ? '' : '*'))]))));
    ok(made.f2.some((e) => e.type === 'insert'), 'the wall is there on the first floor (a wall is a block reference)');

    // 1. copy from floor 2 -> paste on floor 3 (typed PASTECLIP)
    await setActive('f2'); await sel(made.f2.map((e) => e.id));
    await typeCmd('COPYCLIP');
    await setActive('f3');
    await typeCmd('PASTECLIP'); await clickAt(60, 140);
    const p1 = await fresh();
    ok(p1.length === made.f2.length && p1.every((e) => e.floor === 'f3'), 'copy on floor 2, PASTECLIP on floor 3: ' + p1.length + ' objects, all on floor 3', JSON.stringify(p1.map((e) => e.floor)) + ' ' + (await hist()));
    await shot('1-paste-f3');
    // one undo step
    const n1 = (await floorsOf()).length;
    await page.keyboard.press('Escape'); await typeCmd('U');
    ok((await floorsOf()).length === n1 - p1.length, 'one undo takes the whole paste away');
    await typeCmd('REDO').catch(() => {});

    // 2. copy from floor 3 -> paste on the ground floor (PASTEORIG)
    await setActive('f3'); const f3now = (await floorsOf()).filter((e) => e.floor === 'f3').map((e) => e.id);
    await sel(f3now); await typeCmd('COPYCLIP');
    await setActive('f1'); known.clear(); (await floorsOf()).forEach((e) => known.add(e.id));
    await typeCmd('PASTEORIG');
    const p2 = await fresh();
    ok(p2.length === f3now.length && p2.every((e) => e.floor === 'f1'), 'copy on floor 3, PASTEORIG on the ground floor: all on ground', JSON.stringify(p2.map((e) => e.floor + ':' + e.tag)) + ' ' + (await hist()));
    await shot('2-paste-ground');

    // 3. Ctrl+C / Ctrl+V with the keyboard: from floor 2 to floor 3 again
    await setActive('f2'); const f2ids = (await floorsOf()).filter((e) => e.floor === 'f2').map((e) => e.id);
    await page.keyboard.press('Escape'); await clickAt(390, 290);   // focus the drawing on empty ground, as a person would
    await sel(f2ids);
    await page.keyboard.press('Control+c'); await page.waitForTimeout(250);
    await setActive('f3');
    await page.keyboard.press('Control+v'); await page.waitForTimeout(400);
    console.log('  info before click:', await cc(() => window.cadcraft.engine.running + ' / ' + document.querySelector('[data-prompt]')?.textContent));
    await clickAt(120, 220);
    if (await cc(() => window.cadcraft.engine.running === 'PASTECLIP')) { await page.waitForTimeout(500); await clickAt(130, 230); }
    console.log('  info after click:', await cc(() => window.cadcraft.engine.running + ' / ' + document.querySelector('[data-prompt]')?.textContent));
    const p3 = await fresh();
    ok(p3.length >= f2ids.length && p3.every((e) => e.floor === 'f3'), 'Ctrl+C on floor 2, Ctrl+V on floor 3: ' + p3.length + ' objects, all on floor 3', JSON.stringify(p3.map((e) => e.floor)) + ' ' + (await hist()));
    await shot('3-ctrl-v-f3');

    // 4. the Properties of a pasted object name its floor (what the person looked at)
    await setActive('f3'); await sel(p3.length ? [p3[0].id] : []); await page.waitForTimeout(500);
    const prop = await cc(() => [...document.querySelectorAll('[class*=prop]')].map((e) => e.textContent).join(' ').match(/Floor[^A-Z]{0,40}[A-Za-z ]+/)?.[0] || '');
    console.log('  info Properties floor text: ' + JSON.stringify(prop.slice(0, 80)));
    await shot('4-properties');
    await ctx.close();
  }
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 3).join(' || '));
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed; ' + Math.round((Date.now() - t0) / 1000) + ' s');
process.exit(fail ? 1 : 0);

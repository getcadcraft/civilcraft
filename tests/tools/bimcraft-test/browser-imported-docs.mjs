#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-imported-docs.mjs — suggestion #1993 (2026-11-24) in the lab: Documents on a model OPENED from another program (Revit's Duplex sample, IFC 2x3).
 *   flock /var/lock/cadcraft-browser.lock timeout 600 node tools/bimcraft-test/browser-imported-docs.mjs [--shots <dir>]
 * Run as root (a session minted for its own test admin). Headless, real clicks for Tag Room. Checks:
 *   the Schedules (doors, windows, walls by type, rooms) list the file's own elements and IfcSpaces;
 *   Tag Room on Level 1: a click inside an imported room tags it (no "No closed room here"), the tag is drawn, Tag all untagged does the rest;
 *   the drawing set has a plan of every level with something on it and a framing plan of each level with beams, members or columns.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const FILE = path.join(REPO, '..', 'testfiles/samples/Ifc2x3_Duplex_Architecture.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
if (!fs.existsSync(FILE)) { console.log('skip: ' + FILE + ' is not here'); process.exit(0); }

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimimported'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'm'); } catch (e) { /* none */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = () => page.textContent('[data-status]');
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };

try {
  const t0 = Date.now();
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.getAttribute('data-bc-start') === 'ok', null, { timeout: 120000 });
  await page.setInputFiles('[data-file]', FILE);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 240000 });
  console.log('  (opened in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  await page.click('[data-model-toggle]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();

  console.log('== Schedules');
  const sch = await page.evaluate(() => { const s = window.bimcraftRes.api.schedules(); return Object.fromEntries(['doors', 'windows', 'walls', 'rooms'].map((k) => [k, { n: s[k].rows.length, first: s[k].rows[0], total: s[k].total }])); });
  ok(sch.doors.n === 14, 'Doors: ' + sch.doors.n + ' rows (the file has 14); first ' + JSON.stringify(sch.doors.first));
  ok(sch.windows.n === 24, 'Windows: ' + sch.windows.n + ' rows (24)');
  ok(sch.walls.n >= 5 && sch.walls.total[2] === '57', 'Walls by type: ' + sch.walls.n + ' types, ' + sch.walls.total[2] + ' walls (57)');
  const widths = await page.evaluate(() => { const s = window.bimcraftRes.api.schedules(); return ['doors', 'windows', 'walls', 'rooms'].map((k) => [k, s[k].head.length, Math.min(...s[k].rows.map((r) => r.length)), Math.max(...s[k].rows.map((r) => r.length))]); });
  ok(widths.every(([, h, a, b]) => a === h && b === h), 'every row has as many cells as its heading: ' + JSON.stringify(widths));
  ok(sch.rooms.n === 21, 'Rooms: ' + sch.rooms.n + ' rows (21 IfcSpaces); first ' + JSON.stringify(sch.rooms.first));
  // the Schedules panel shows them (the Rooms table)
  const panelRows = await page.evaluate(() => { const sel = document.querySelector('[data-msched-kind]'); if (!sel) return -1; sel.value = 'rooms'; sel.dispatchEvent(new Event('change', { bubbles: true })); return document.querySelectorAll('[data-msched-table] tbody tr, [data-msched] tbody tr').length; });
  ok(panelRows === -1 || panelRows >= 21, 'the Schedules panel lists the rooms (' + panelRows + ' rows drawn)');

  console.log('== Tag Room on an imported room');
  const lv1 = await page.evaluate(() => { const A = window.bimcraftRes.api; const l = A.S.data.levels.find((x) => x.name === 'Level 1'); return l && l.id; });
  await page.evaluate((id) => window.bimcraftRes.api.goLevel(id), lv1);
  await settled();
  const rooms = await page.evaluate(() => window.bimcraftSpaces.read() && null);
  const target = await page.evaluate(() => {
    // the first imported room of this level and a point in it (its label point), through the same reader the tool uses
    const A = window.bimcraftRes.api;
    return import(new URL('imported-host.js', document.querySelector('script[type="module"][src*="/bimcraft/dev/start-guard.js"]').src).href.replace(/\?.*$/, ''))
      .then((m) => { const r = m.openedRooms(A.host, A.S.level, new Set())[0]; return r && { guid: r.guid, seed: r.seed, number: r.number, name: r.name }; });
  });
  ok(!!target, 'Level 1 has imported rooms; first: ' + JSON.stringify(target));
  await page.evaluate(() => { const b = document.querySelector('[data-mtool="tagroom"]'); b.closest('details') && (b.closest('details').open = true); b.click(); });
  await planClick(target.seed[0], target.seed[1]);
  await settled();
  const st1 = await status();
  ok(!/No closed room here/.test(st1), 'the click does not say "No closed room here" (status: ' + st1 + ')');
  const tags1 = await page.evaluate(() => window.bimcraftSpaces.read().tags.map((x) => ({ target: x.target, anchor: x.anchor })));
  ok(tags1.length === 1 && tags1[0].target === target.guid && tags1[0].anchor, 'one tag on that room, with its label point kept on the tag');
  const drawn = await page.evaluate(() => (window.bimcraftPlan.view.scene.symbols || []).filter((s) => (s.texts || []).length).map((s) => s.texts.map((x) => x.text).join(' | ')));
  ok(drawn.some((x) => x.includes(target.number) || (target.name && x.includes(target.name))), 'the tag is drawn on the plan: ' + drawn.slice(0, 3).join(' / '));
  await shot(page, '1993-01-tag-one');
  await page.click('[data-sp-tagall]');
  await settled();
  const tagsAll = await page.evaluate(() => window.bimcraftSpaces.read().tags.length);
  const lvRooms = await page.evaluate(() => window.bimcraftRes.api.schedules().rooms.rows.filter((r) => r[2] === 'Level 1').length);
  ok(tagsAll === lvRooms, 'Tag all untagged: ' + tagsAll + ' tags for the ' + lvRooms + ' rooms of Level 1');
  await shot(page, '1993-02-tag-all');

  console.log('== Drawing set');
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]')?.click());
  await page.waitForSelector('[data-res-shlist] button', { timeout: 240000 });
  const titles = await page.$$eval('[data-res-shlist] button', (b) => b.map((x) => x.textContent.trim()));
  console.log('  (sheets: ' + titles.join(' · ') + ')');
  for (const lv of ['T/FDN', 'Level 1', 'Level 2', 'Roof']) ok(titles.some((x) => x.includes(lv + ' plan')), 'a plan of ' + lv);
  const framing = titles.filter((x) => /^S-1\d\d .*framing plan/.test(x));
  ok(framing.length >= 1, 'framing plans: ' + framing.join(', '));
  ok(titles.some((x) => /Room|Door|Window/.test(x)) || titles.some((x) => /^A-4/.test(x)), 'a schedules sheet (A-4xx) is in the set');
  const fi = titles.findIndex((x) => /framing plan/.test(x));
  await page.click(`[data-res-shlist] button[data-sheet="${fi}"]`);
  const lines = await page.evaluate(() => document.querySelectorAll('[data-res-shview] svg path, [data-res-shview] svg line, [data-res-shview] svg polyline').length);
  ok(lines > 10, 'the framing plan sheet draws its beams (' + lines + ' paths)');
  await shot(page, '1993-03-framing');
  ok(!problems.length, 'no console errors', problems.slice(0, 4).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot(page, 'zz-error');
  if (problems.length) console.log('  console: ' + problems.slice(0, 6).join('\n  '));
} finally {
  await browser.close();
  try { execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'down', 'bimimported']); } catch (e) { /* none */ }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

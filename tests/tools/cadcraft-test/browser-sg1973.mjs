#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sg1973.mjs — in /lab/cadcraft (suggestion 1973), with the mouse: DIMLINEAR snaps to two plan walls' centre lines, moving
 * a wall keeps the dimension on it, Edit by dimension (WALLDIM) moves the wall, and the Intersection snap works on crossing walls.
 *   node tools/cadcraft-test/browser-sg1973.mjs [--shots <dir>]      (run as root; test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si >= 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft?.commands);
  await page.waitForTimeout(600);
  const cc = (fn, a) => page.evaluate(fn, a);
  await cc(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); window.cadcraft.doc.meta.units = 'millimeters'; window.cadcraft.host.zoomWindow({ x: -500, y: -700 }, { x: 4500, y: 3700 }); });
  const enter = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
  const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  // aim a few pixels beside the target: only the object snap can land the click on it
  const clickNear = async (x, y, dx = 3, dy = 2) => { const p = await screen(x, y); await page.mouse.move(p.x + dx + 4, p.y + dy); await page.mouse.move(p.x + dx, p.y + dy); await page.waitForTimeout(250); await page.mouse.click(p.x + dx, p.y + dy); await page.waitForTimeout(250); };
  const walls = () => cc(async () => { const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'); return window.cadcraft.doc.all().filter(W.isWall).map((e) => { const m = W.model(e); return { id: m.id, a: m.a, b: m.b, t: m.t }; }); });
  const dim = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'dim').pop() || null);
  for (const s of ['WALL', '#0,0', '#4000,0', '#4000,3000', '#0,3000', 'C']) await enter(s);
  for (const s of ['WALL', '#1500,0', '#1500,3000', '']) await enter(s);
  await page.keyboard.press('Escape');
  let ws = await walls();
  const part = ws.find((w) => near(w.a.x, 1500, 1e-3) && near(w.b.x, 1500, 1e-3));
  const west = ws.find((w) => near(w.a.x, 0, 1e-3) && near(w.b.x, 0, 1e-3));
  ok(ws.length === 5 && part && west, 'setup: a room and a partition, drawn with WALL', ws.map((w) => [w.a, w.b]));

  await cc(() => window.cadcraft.host.zoomWindow({ x: -300, y: 900 }, { x: 2200, y: 2100 }));   // close enough that a wall is wider than the snap aperture
  await page.waitForTimeout(400);
  await enter('DLI');
  await clickNear(0, 1500); await clickNear(1500, 1500);
  await clickNear(750, 1900, 0, 0);
  let d = await dim();
  ok(d && near(d.p1.x, 0) && near(d.p1.y, 1500) && near(d.p2.x, 1500) && near(d.p2.y, 1500), 'DLI clicked beside the two centre-line middles: both points are exactly on the centre lines', d && [d.p1, d.p2]);
  ok(d?.assoc?.p1 && d?.assoc?.p2, 'and the dimension is tied to both walls', d?.assoc);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '1-dim.png') });

  await enter('WALLDIM');
  const mid = await cc(() => { const e = window.cadcraft.doc.all().filter((x) => x.type === 'dim').pop(); return e.loc; });
  await clickNear(750, mid.y, 0, 0);
  await enter('1800');
  d = await dim(); ws = await walls();
  const p2 = ws.find((w) => w.id === part.id);
  ok(p2 && near(p2.a.x, 1800, 1e-3) && near(p2.b.x, 1800, 1e-3) && near(d.p2.x, 1800, 1e-3) && near(d.p1.x, 0), 'Edit by dimension 1500 -> 1800: the partition moves and the dimension reads 1800', { wall: p2 && [p2.a, p2.b], dim: [d.p1, d.p2] });
  ok(!!d.assoc?.p2, 'still tied afterwards', d.assoc);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '2-edited.png') });
  await cc((id) => { const doc = window.cadcraft.doc, e = doc.get(id); doc.change('MOVE', () => doc.update(id, { ...e, x: e.x + 200 })); }, part.id);
  d = await dim();
  ok(near(d.p2.x, 2000, 1e-3), 'moving the wall afterwards moves the dimension with it (2000)', d.p2);

  // Intersection snap on two crossing walls, apart from the room
  await cc(() => window.cadcraft.host.zoomWindow({ x: 5000, y: -200 }, { x: 8000, y: 2200 }));
  for (const s of ['WALL', '#5500,1000', '#7500,1000', '', 'WALL', '#6500,100', '#6500,1900', '']) await enter(s);
  await page.keyboard.press('Escape');
  await enter('LINE'); await clickNear(6500, 1000);
  const marker = await cc(() => JSON.stringify(window.cadcraft.view.snap({ x: 6504, y: 1003 }, { kinds: new Set(['int']), px: 10 })));
  await enter('#7000,500'); await enter('');
  const ln = await cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').pop());
  ok(ln && near(ln.x1, 6500) && near(ln.y1, 1000), 'a click beside the crossing of two centre lines starts the line exactly there', ln);
  ok(/Wall center: intersection/.test(marker) || /"kind":"int"/.test(marker), 'the Intersection marker', marker);
  ok(!errors.length, 'no page errors', errors.slice(0, 3));
  await ctx.close();
} finally { await browser.close(); }
console.log(`browser-sg1973: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

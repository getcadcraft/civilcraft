#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sg2322.mjs — in /lab/cadcraft (suggestion 2322): Edit by dimension (WALLDIM) on a dimension between a door and a wall slides the
 * door along its wall to the typed value; the end on the door may be a jamb on the centre line (tied to the wall) or the open leaf's tip.
 * Too far → refused, nothing changed. One undo puts the door and the dimension back. Wall-to-wall stays as it was (browser-sg1973.mjs).
 *   node tools/cadcraft-test/browser-sg2322.mjs [--shots <dir>]      (run as root; test admin session)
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
  await cc(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); window.cadcraft.doc.meta.units = 'millimeters'; window.cadcraft.host.zoomWindow({ x: -500, y: -1200 }, { x: 4500, y: 3200 }); });
  const enter = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
  const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x + 4, p.y); await page.mouse.move(p.x, p.y); await page.waitForTimeout(250); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); };
  const walls = () => cc(async () => { const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'); return window.cadcraft.doc.all().filter(W.isWall).map((e) => { const m = W.model(e); return { id: m.id, a: m.a, b: m.b, t: m.t, ops: m.ops }; }); });
  const dims = () => cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'dim'));
  const door = async () => (await walls()).find((w) => w.ops.length)?.ops[0];

  for (const s of ['WALL', '#0,0', '#4000,0', '#4000,3000', '#0,3000', 'C']) await enter(s);
  await page.keyboard.press('Escape');
  let ws = await walls();
  const south = ws.find((w) => near(w.a.y, 0, 1e-3) && near(w.b.y, 0, 1e-3));
  ok(ws.length === 4 && south, 'setup: a room drawn with WALL', ws.map((w) => [w.a, w.b]));
  // a 900 door in the south wall, centre 2000 from its start (jambs at x 1550 and 2450 whichever way the wall runs)
  await cc(async (id) => {
    const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'), doc = window.cadcraft.doc, e = doc.get(id), m = W.model(e);
    const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y), at = m.a.x < m.b.x ? 2000 : L - 2000;
    doc.change('DOOR', () => doc.update(id, W.canonical(e, { ...m, ops: [{ k: 'door', st: 'single', at, w: 900, hinge: 's', sw: 1 }] })));
  }, south.id);
  const jambs = async () => { const w = (await walls()).find((x) => x.ops.length), o = w.ops[0], dir = Math.sign(w.b.x - w.a.x); return [w.a.x + dir * (o.at - o.w / 2), w.a.x + dir * (o.at + o.w / 2)].sort((p, q) => p - q); };
  let j = await jambs();
  ok(near(j[0], 1550, 1e-6) && near(j[1], 2450, 1e-6), 'setup: the door spans 1550 to 2450', j);

  // 1. a dimension from the door's east jamb, on the wall's centre line, to the east wall: 1550 → 1000
  for (const s of ['DLI', '#2450,0', '#4000,0', '#3200,-700']) await enter(s);
  let d = (await dims()).pop();
  ok(d && near(d.p1.x, 2450) && near(d.p2.x, 4000), 'setup: DLI from the jamb to the east wall', d && [d.p1, d.p2, d.assoc]);
  const before = JSON.stringify({ w: await walls(), d });
  await enter('WALLDIM'); await clickAt(3200, -700); await enter('1000');
  d = (await dims()).find((x) => x.id === d.id); j = await jambs();
  ok(near(j[1], 3000, 1e-6) && near(j[0], 2100, 1e-6), 'Edit by dimension 1550 → 1000: the door slides 550 east (2100 to 3000)', j);
  ok(near(d.p1.x, 3000, 1e-6) && near(d.p2.x - d.p1.x, 1000, 1e-6), 'the dimension now reads 1000 from the moved jamb', [d.p1, d.p2]);
  ws = await walls();
  ok(ws.length === 4 && ws.every((w) => [w.a, w.b].every((p) => [0, 4000].includes(Math.round(p.x)) && [0, 3000].includes(Math.round(p.y)))), 'no wall moved', ws.map((w) => [w.a, w.b]));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '1-jamb.png') });
  await enter('UNDO');
  d = (await dims()).find((x) => x.id === d.id);
  ok(JSON.stringify({ w: await walls(), d }) === before, 'one undo puts the door and the dimension back');
  await enter('REDO');

  // 2. as in the report: from the tip of the open door leaf (off the wall) to the east wall, the first end being the door
  const tipX = j[0];   // a point straight in from the west jamb, 700 into the room
  for (const s of ['DLI', `#${tipX},700`, '#4000,700', '#3000,1400']) await enter(s);
  let d2 = (await dims()).pop();
  ok(d2 && near(d2.p2.x - d2.p1.x, 4000 - tipX), 'setup: DLI from a point in line with the west jamb, 700 off the wall', d2 && [d2.p1, d2.p2]);
  await enter('WALLDIM'); await clickAt(3000, 1400); await enter('2000');
  j = await jambs(); d2 = (await dims()).find((x) => x.id === d2.id);
  ok(near(j[0], 2000, 1e-6) && near(j[1], 2900, 1e-6), 'Edit by dimension 1900 → 2000 from the leaf: the door slides 100 west (2000 to 2900)', j);
  ok(near(d2.p2.x - d2.p1.x, 2000, 1e-6), 'and that dimension reads 2000', [d2.p1, d2.p2]);

  // 3. too far: past the end of the wall → refused, nothing changes
  const kept = JSON.stringify(await door());
  await enter('WALLDIM'); await clickAt(3000, 1400); await enter('4500');
  ok(JSON.stringify(await door()) === kept, 'a value that would push the door past the wall\'s end is refused; the door stays', await door());
  const said = await cc(() => document.body.innerText.includes('past the end of its wall'));
  ok(said, 'and the command line says why');

  // 4. a dimension across the door itself (jamb to jamb) moves nothing
  for (const s of ['DLI', `#${j[0]},0`, `#${j[1]},0`, `#${(j[0] + j[1]) / 2},-400`]) await enter(s);
  await enter('WALLDIM'); await clickAt((j[0] + j[1]) / 2, -400); await enter('1200');
  ok(JSON.stringify(await door()) === kept, 'jamb to jamb of the same door: nothing moves');
  ok(!errors.length, 'no page errors', errors.slice(0, 3));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, '2-leaf.png') });
  await ctx.close();
} finally { await browser.close(); }
console.log(`browser-sg2322: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

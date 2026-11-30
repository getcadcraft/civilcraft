#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-imtaar-1126.mjs — the CadCraft lab fixes from one member's emails of 2026-11-20 and 2026-11-24 (contact message 1589), headless in
 * /lab/cadcraft, in the layout he uses (PRO-cad1 Ribbon), in a feet-and-inches drawing:
 *   - FX.529 POLYGON with a clicked, slanted radius point draws a level bottom side (it turned with the point);
 *   - FX.530 WALLJOIN joins two walls that do not meet (his picture: one across, one up, short of the corner), and makes a T;
 *   - FX.531 4 1/2" typed with a space at the wall thickness prompt (the space sent 4"); Space twice / a click send the whole number; the
 *     "Wall thickness …" line reads in feet and inches; a decimal drawing keeps Space = Enter.
 *
 *   node tools/cadcraft-test/browser-imtaar-1126.mjs [--shots <dir>]      (run as root; test admin session)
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
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

async function open(layout, lunits, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript((l) => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); localStorage.removeItem('cadcraft.cmdline');
    if (l) localStorage.setItem('cc-workspace', l); else localStorage.removeItem('cc-workspace'); } catch {} }, layout);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push((layout || 'default') + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push((layout || 'default') + ' pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const cc = (fn, arg) => page.evaluate(fn, arg);
  await cc((lu) => { const m = window.cadcraft.doc.meta; m.units = lu === 4 ? 'inches' : 'millimeters'; m.lunits = lu; m.luprec = 4; window.cadcraft.host.zoomWindow({ x: -80, y: -80 }, { x: 420, y: 380 }); }, lunits);
  await page.waitForTimeout(300);
  const key = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(120); };
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await key('Enter'); await page.waitForTimeout(100); };
  const screen = (x, y) => cc(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
  const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x - 3, p.y - 2); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); await page.mouse.click(p.x, p.y); await page.waitForTimeout(200); };
  const walls = () => cc(async () => { const W = await import('/assets/apps/cadcraft/dev/plan2d/walls.js'); return window.cadcraft.doc.all().filter(W.isWall).map((e) => { const m = W.model(e); return { id: m.id, a: m.a, b: m.b, t: m.t, jn: m.jn, jo: m.jo }; }); });
  const prompt = () => cc(() => document.querySelector('[data-prompt], .cc-prompt')?.textContent || '');
  const history = () => cc(() => document.querySelector('.cc-history')?.textContent || '');
  const shot = async (n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  return { ctx, page, cc, key, typeCmd, clickAt, walls, prompt, history, shot };
}

try {
  console.log('\n== FX.529 POLYGON: a clicked, slanted radius point (PRO-cad1, feet and inches)');
  {
    const T = await open('pro-cad1', 4);
    await T.typeCmd('POLYGON'); await T.typeCmd('6'); await T.clickAt(100, 100); await T.typeCmd('I');
    await T.clickAt(130, 117);   // up and to the right: the old POLYGON put a corner here and came out tilted
    const p = await T.cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'poly').pop()?.pts.map((v) => ({ x: v.x, y: v.y })));
    const lo = Math.min(...p.map((v) => v.y)), bottom = p.filter((v) => near(v.y, lo, 1e-6));
    ok(p.length === 6 && bottom.length === 2, 'POLYGON 6, Inscribed, a clicked radius point up and to the right: the bottom side is level', JSON.stringify(p));
    const r = Math.hypot(30, 17);
    ok(p.every((v) => near(Math.hypot(v.x - 100, v.y - 100), r, 1e-3)), 'the clicked point sets the size: every corner on the radius ' + r.toFixed(3));
    await T.shot('polygon');
    await T.typeCmd('POLYGON'); await T.typeCmd('5'); await T.clickAt(250, 100); await T.typeCmd('C'); await T.typeCmd('20');
    const q = await T.cc(() => window.cadcraft.doc.all().filter((e) => e.type === 'poly').pop()?.pts.map((v) => ({ x: v.x, y: v.y })));
    const lq = Math.min(...q.map((v) => v.y));
    ok(q.length === 5 && q.filter((v) => near(v.y, lq)).length === 2 && near(lq, 80, 1e-3), 'POLYGON 5, Circumscribed, radius 20 typed: a level bottom side 20 below the centre', JSON.stringify(q));
    await T.ctx.close();
  }

  console.log('\n== FX.531 4 1/2" at the wall thickness prompt; FX.530 WALLJOIN (PRO-cad1, feet and inches)');
  {
    const T = await open('pro-cad1', 4);
    const { page } = T;
    await T.typeCmd('WALL');
    await T.typeCmd('T');
    await page.keyboard.type('4'); await T.key('Space');
    const held = await T.cc(() => document.querySelector('[data-cmd-input]').value);
    ok(/Type the fraction/.test(await T.cc(() => document.body.innerText)), 'the status bar says to type the fraction or press Space');
    ok(held === '4 ', 'after 4 and Space the line still holds "4 " (waiting for the fraction)', JSON.stringify(held));
    await page.keyboard.type('1/2'); await T.key('Enter');
    await T.typeCmd('#100,300'); await T.typeCmd('#300,300'); await T.key('Enter'); await T.key('Escape');
    let w = await T.walls();
    ok(!/Type the fraction/.test(await T.cc(() => document.body.innerText)), 'the "Type the fraction" hint is gone once the value is sent');
    ok(w.length === 1 && near(w[0].t, 4.5), 'WALL thickness 4 1/2" typed with a space: the wall is 4.5 in thick', JSON.stringify(w.map((x) => x.t)));
    await T.typeCmd('WALL');
    const h = await T.history();
    ok(/Wall thickness 0'-4 1\/2"/.test(h) && !/Wall thickness 4\.5/.test(h), 'the "Wall thickness" line reads 0\'-4 1/2", not 4.5', h.slice(-200));
    await T.typeCmd('T'); await page.keyboard.type('6'); await T.key('Space'); await T.key('Space');
    ok(/Start of the wall/.test(await T.prompt()), 'Space twice sends the whole number (6") and the prompt moves on');
    await T.typeCmd('T'); await page.keyboard.type('5'); await T.key('Space');
    await T.clickAt(0, 100);   // a click while the space is held: 5 goes first, the click is the wall's start
    await T.clickAt(0, 250); await T.key('Enter'); await T.key('Escape');
    w = await T.walls();
    const v = w.find((x) => near(x.a.x, 0, 1) && near(x.b.x, 0, 1));
    ok(v && near(v.t, 5) && near(Math.min(v.a.y, v.b.y), 100, 1) && near(Math.max(v.a.y, v.b.y), 250, 1), 'a click while the space is held: thickness 5", and the click starts the wall', JSON.stringify(w));
    await T.shot('walls-before-join');

    // FX.530: his picture — one wall across (100..300 at y 300), one up (y 100..250 at x 0); neither reaches the corner (0, 300)
    await T.typeCmd('WALLJOIN');
    await T.clickAt(200, 300); await T.clickAt(0, 180);
    w = await T.walls();
    const hz = w.find((x) => near(x.a.y, 300, 1) && near(x.b.y, 300, 1)), up = w.find((x) => near(x.a.x, 0, 1) && near(x.b.x, 0, 1));
    const ends = (x) => [x.a, x.b];
    ok(hz && up && ends(hz).some((p) => near(p.x, 0, 1e-3) && near(p.y, 300, 1e-3)) && ends(up).some((p) => near(p.x, 0, 1e-3) && near(p.y, 300, 1e-3)), 'WALLJOIN: both walls run to the corner (0, 300)', JSON.stringify(w.map((x) => [x.a, x.b])));
    ok(hz?.jn?.length > 0 && up?.jn?.length > 0, 'WALLJOIN: the two walls carry a join record (a real corner)', JSON.stringify([hz?.jn, up?.jn]));
    ok(/Walls joined at a corner/.test(await T.history()), 'WALLJOIN says "Walls joined at a corner."');
    await T.shot('walls-joined');
    // a T: a third wall below, ending short of the across wall's middle
    await T.typeCmd('WALL'); await T.typeCmd('#200,150'); await T.typeCmd('#200,270'); await T.key('Enter'); await T.key('Escape');
    await T.typeCmd('WJ');
    await T.clickAt(200, 200); await T.clickAt(120, 300);
    w = await T.walls();
    const st = w.find((x) => near(x.a.x, 200, 1) && near(x.b.x, 200, 1));
    ok(st && ends(st).some((p) => near(p.y, 300, 1e-6)) && w.find((x) => near(x.a.y, 300, 1) && near(x.b.y, 300, 1) && near(Math.max(x.a.x, x.b.x), 300, 1e-6)), 'WJ makes a T: the short wall ends on the across wall\'s centre line, the across wall stays whole', JSON.stringify(w.map((x) => [x.a, x.b])));
    ok(/a T/.test(await T.history()), 'WJ says it made a T');
    await T.shot('walls-tee');
    await T.ctx.close();
  }

  console.log('\n== a decimal drawing: Space is Enter as before');
  {
    const T = await open(null, 2);
    await T.typeCmd('WALL'); await T.typeCmd('T');
    await T.page.keyboard.type('120'); await T.key('Space');
    ok(/Start of the wall/.test(await T.prompt()) && (await T.cc(() => document.querySelector('[data-cmd-input]').value)) === '', 'decimal drawing: 120 then Space sends 120 at once');
    await T.key('Escape');
    await T.ctx.close();
  }
} catch (e) { fail++; console.log('  FAIL threw: ' + (e.stack || e)); }
await browser.close();
const real = problems.filter((p) => !/429|favicon|ERR_|Failed to load resource/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

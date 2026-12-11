#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pline-grips.mjs — polyline side grips and the grip menu (MW.191) in the lab, headless, with the real mouse and keys:
 * a side dragged, an arc dragged and given a radius, Lengthen, Add vertex, Convert to arc / line, a refused Remove vertex,
 * one Undo for each, DXF written and read back.
 *
 *   node tools/cadcraft-test/browser-pline-grips.mjs [--shots <dir>]      (run as root; test admin cctest+cadcraft@projectz.xyz)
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
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const screen = (x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const v = window.cadcraft.view; const s = v.toScreen(x, y); return { x: r.left + (v.x0 || 0) + s.x, y: r.top + (v.y0 || 0) + s.y }; }, [x, y]);
const moveTo = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y, { steps: 4 }); await page.waitForTimeout(120); };
const clickAt = async (x, y) => { await moveTo(x, y); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(200); };
const drag = async (x, y, x2, y2) => { await moveTo(x, y); await page.mouse.down(); await moveTo(x2, y2); await page.mouse.up(); await page.waitForTimeout(250); };
const ent = (id) => page.evaluate((id) => window.cadcraft.doc.get(id), id);
const undoN = () => page.evaluate(() => window.cadcraft.doc.undoStack.length);
const undo = async () => { await page.evaluate(() => window.cadcraft.doc.undo()); await page.waitForTimeout(150); };
const select = async (id) => { await page.evaluate((id) => window.cadcraft.host.setSelection(new Set(id ? [id] : [])), id); await page.waitForTimeout(250); };
const gripsNow = () => page.evaluate(() => window.cadcraft.view.state.grips.map((g) => ({ key: g.key, x: g.x, y: g.y, bar: g.bar })));
const history = () => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
const menu = () => page.evaluate(() => { const m = document.querySelector('[data-pl-menu]'); return m ? { key: m.dataset.plMenu, items: [...m.querySelectorAll('button')].map((b) => b.textContent) } : null; });
const hoverMenu = async (x, y) => { await page.mouse.move(5, 5); await moveTo(x, y); await page.waitForTimeout(900); return menu(); };
const pick = async (mode) => { await page.click(`[data-pl-menu] [data-pl-mode="${mode}"]`); await page.waitForTimeout(200); };
const typeIn = async (s) => { await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(300); };
const seg = (id, i) => page.evaluate(async ([id, i]) => { const P = await import('/assets/apps/cadcraft/dev/pline-grips.js'); return P.segRadius(window.cadcraft.doc.get(id), i); }, [id, i]);
const same = (a, b) => JSON.stringify(a.pts) === JSON.stringify(b.pts) && a.closed === b.closed;

try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.removeItem('cadcraft.settings'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);

  const ids = await page.evaluate(() => {
    const { doc } = window.cadcraft, out = {};
    const P = (pts, closed) => ({ type: 'poly', layer: '0', closed, pts: pts.map(([x, y, b = 0]) => ({ x, y, b })) });
    doc.change('seed', () => {
      out.rect = doc.add(P([[0, 0], [100, 0], [100, 60], [0, 60]], true));
      out.open = doc.add(P([[150, 0], [180, 0, 0.4], [240, 0], [240, 50]], false));
      out.tri = doc.add(P([[290, 0], [350, 0], [320, 50]], true));
      out.many = doc.add(P(Array.from({ length: 600 }, (_, i) => [i * 0.6, -60 - (i % 2)]), false));
      out.fh = doc.add(P(Array.from({ length: 500 }, (_, i) => [i * 0.6, -80 - (i % 2)]), false));
      out.hatch = doc.add({ type: 'hatch', layer: '0', solid: true, pattern: 'SOLID', loops: [[0, 100, 20, 100, 20, 120, 0, 120]] });
    });
    for (const k in out) if (out[k] && typeof out[k] === 'object') out[k] = out[k].id;
    return out;
  });
  await page.evaluate(() => window.cadcraft.host.zoomWindow({ x: -30, y: -100 }, { x: 390, y: 150 }));
  await page.waitForTimeout(400);

  console.log('\n== 1. a side of the rectangle');
  await select(ids.rect);
  let g = await gripsNow();
  ok(g.length === 8 && g.filter((x) => x.bar !== undefined).length === 4, 'four vertex grips and four bars', JSON.stringify(g.map((x) => x.key)));
  await shot('01-rect-grips');
  const rect0 = await ent(ids.rect);
  let n = await undoN();
  await drag(50, 60, 50, 80);
  let e = await ent(ids.rect);
  ok(e.closed && near(e.pts[2].y, 80, 1e-3) && near(e.pts[3].y, 80, 1e-3) && near(e.pts[2].x, 100) && near(e.pts[3].x, 0), 'top bar dragged up 20: 100 × 80, closed, corners square', JSON.stringify(e.pts));
  ok(await undoN() === n + 1, 'one undo step');
  await shot('02-rect-100x80');
  await undo();
  ok(same(await ent(ids.rect), rect0), 'Undo restores it');

  console.log('\n== 2. the arc of the open polyline');
  await select(ids.open);
  const open0 = await ent(ids.open);
  const mid = (await gripsNow()).find((x) => x.key === 'm1');
  await moveTo(mid.x, mid.y); await page.mouse.down(); await moveTo(210, -25);
  const tag = await page.evaluate(() => document.querySelector('.cc-plgrip-tag')?.textContent || '');
  ok(/^Radius \d/.test(tag), 'while dragging, the radius is shown at the pointer', tag);
  await shot('03-arc-drag');
  n = await undoN();
  await page.mouse.up(); await page.waitForTimeout(250);
  e = await ent(ids.open);
  ok(e.pts[1].b > 0.4 && near(e.pts[1].x, 180) && near(e.pts[2].x, 240) && await undoN() === n + 1, 'the bulge followed, ends stayed, one undo step', JSON.stringify(e.pts));
  ok(!(await page.$('.cc-plgrip-tag')), 'the label goes with the drag');
  await undo();
  ok(same(await ent(ids.open), open0), 'Undo restores it');
  await select(ids.open);
  await clickAt(mid.x, mid.y);
  await moveTo(210, -20);
  n = await undoN();
  await typeIn('20');
  let h = await history();
  ok(/at least 30/.test(h) && await undoN() === n, 'a radius under half the chord is refused in words, nothing changes', h.slice(-200));
  await typeIn('40');
  e = await ent(ids.open);
  ok(near(await seg(ids.open, 1), 40, 1e-9) && e.pts[1].b > 0 && near(e.pts[1].x, 180) && near(e.pts[2].x, 240) && await undoN() === n + 1, 'typed 40: radius 40, ends did not move, one undo step', JSON.stringify([await seg(ids.open, 1), e.pts]));
  await shot('04-radius-40');
  await undo();

  console.log('\n== 3. Lengthen');
  await select(ids.open);
  let m = await hoverMenu(240, 50);
  ok(m && m.key === 'v3' && m.items.join('|') === 'Stretch vertex|Lengthen|Add vertex|Remove vertex', 'hover on the last vertex opens its menu', JSON.stringify(m));
  await shot('05-vertex-menu');
  await pick('lengthen');
  n = await undoN();
  await typeIn('25');
  e = await ent(ids.open);
  ok(near(e.pts[3].x, 240) && near(e.pts[3].y, 75) && await undoN() === n + 1, 'typed 25: the last segment is 25 longer in its own direction', JSON.stringify(e.pts[3]));
  await undo();
  ok(same(await ent(ids.open), open0), 'Undo restores it');
  await select(ids.open);
  await hoverMenu(240, 50); await pick('lengthen');
  await clickAt(255, 70);
  e = await ent(ids.open);
  ok(near(e.pts[3].x, 240) && near(e.pts[3].y, 70, 0.5), 'Lengthen by a click follows the segment direction', JSON.stringify(e.pts[3]));
  await undo();

  console.log('\n== 4. Add vertex, Convert');
  await select(ids.rect);
  m = await hoverMenu(50, 60);
  ok(m && m.key === 'm2' && m.items.join('|') === 'Stretch|Add vertex|Convert to arc', 'hover on a bar opens its menu', JSON.stringify(m));
  await shot('06-bar-menu');
  await pick('addv');
  n = await undoN();
  await clickAt(70, 75);
  e = await ent(ids.rect);
  ok(e.pts.length === 5 && near(e.pts[3].x, 70, 0.5) && near(e.pts[3].y, 75, 0.5) && await undoN() === n + 1, 'a vertex appears where clicked, one undo step', JSON.stringify(e.pts));
  await undo();
  ok(same(await ent(ids.rect), rect0), 'Undo restores it');
  await select(ids.rect);
  await hoverMenu(50, 60); await pick('toarc');
  n = await undoN();
  await clickAt(50, 78);
  e = await ent(ids.rect);
  const through = await page.evaluate(async (e) => { const G = await import('/assets/apps/cadcraft/dev/geom.js'); const a = G.bulgeArc(e.pts[2], e.pts[3], e.pts[2].b); return Math.hypot(50 - a.cx, 78 - a.cy) - a.r; }, e);
  ok(Math.abs(e.pts[2].b) > 0.1 && Math.abs(through) < 0.5 && await undoN() === n + 1, 'Convert to arc: an arc through the pointer', JSON.stringify([e.pts[2].b, through]));
  await shot('07-to-arc');
  await select(ids.rect);
  const am = (await gripsNow()).find((x) => x.key === 'm2');
  m = await hoverMenu(am.x, am.y);
  ok(m && m.items.includes('Convert to line'), 'an arc side offers Convert to line', JSON.stringify(m));
  n = await undoN();
  await pick('toline');
  e = await ent(ids.rect);
  ok(e.pts[2].b === 0 && await undoN() === n + 1, 'Convert to line at once, one undo step');
  await undo(); await undo();
  ok(same(await ent(ids.rect), rect0), 'two Undos restore the rectangle');
  await select(ids.open);
  const om = (await gripsNow()).find((x) => x.key === 'm1');
  await hoverMenu(om.x, om.y); await pick('addv');
  await clickAt(195, -14);
  e = await ent(ids.open);
  const c = await page.evaluate(async (e) => { const G = await import('/assets/apps/cadcraft/dev/geom.js'); return [1, 2].map((i) => { const a = G.bulgeArc(e.pts[i], e.pts[i + 1], e.pts[i].b); return [a.cx, a.cy, a.r]; }); }, e);
  ok(e.pts.length === 5 && c[0].every((v, i) => near(v, c[1][i], 1e-6)), 'Add vertex on the arc: two arcs of the same circle', JSON.stringify(c));
  await undo();

  console.log('\n== 5. Remove vertex');
  await select(ids.tri);
  await hoverMenu(320, 50);
  n = await undoN();
  await pick('removev');
  h = await history();
  ok(/at least three vertices/.test(h) && (await ent(ids.tri)).pts.length === 3 && await undoN() === n, 'a closed triangle refuses in words', h.slice(-160));
  await shot('08-refused');
  await select(ids.rect);
  await hoverMenu(100, 60);
  n = await undoN();
  await pick('removev');
  ok((await ent(ids.rect)).pts.length === 3 && await undoN() === n + 1, 'a rectangle corner is removed');
  await undo();
  ok(same(await ent(ids.rect), rect0), 'Undo restores it');

  console.log('\n== Ctrl steps, Esc, ordinary grips');
  await select(ids.rect);
  await clickAt(100, 60);
  await page.keyboard.press('Control'); await page.waitForTimeout(150);
  let said = await page.evaluate(() => document.querySelector('.cc').textContent);
  ok(/Add vertex: Click where the new vertex goes/.test(said), 'Ctrl on a hot grip steps to the next action');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(same(await ent(ids.rect), rect0), 'Esc drops it, nothing changed');
  await select(ids.rect);
  await drag(100, 60, 120, 70);
  e = await ent(ids.rect);
  ok(e.pts.length === 4 && near(e.pts[2].x, 120, 0.5) && near(e.pts[2].y, 70, 0.5), 'a vertex grip still drags its vertex', JSON.stringify(e.pts[2]));
  await undo();
  await select(ids.rect);
  await hoverMenu(50, 60);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(!(await menu()), 'Esc closes the menu');

  console.log('\n== 6. DXF round trip');
  await select(ids.open);
  await hoverMenu(240, 50); await pick('lengthen'); await typeIn('25');
  const back = await page.evaluate(async (ids) => {
    const D = await import('/assets/apps/cadcraft/dev/dxf.js');
    const { doc } = window.cadcraft;
    const read = D.readDxf(D.writeDxf(doc).text);
    const all = read.entities;
    const want = ids.map((id) => doc.get(id));
    return want.map((w) => { const f = all.find((x) => x.type === 'poly' && x.pts.length === w.pts.length && Math.abs(x.pts[0].x - w.pts[0].x) < 1e-6 && Math.abs(x.pts[0].y - w.pts[0].y) < 1e-6); return !!f && !!f.closed === !!w.closed && f.pts.every((p, i) => Math.abs(p.x - w.pts[i].x) < 1e-6 && Math.abs(p.y - w.pts[i].y) < 1e-6 && Math.abs((p.b || 0) - (w.pts[i].b || 0)) < 1e-6); });
  }, [ids.rect, ids.open, ids.tri]);
  ok(back.every(Boolean), 'DXF written and read back: same shapes', JSON.stringify(back));

  console.log('\n== large polylines, hatch');
  await select(ids.fh);
  ok((await gripsNow()).length === 999, '500 vertices: middle grips shown');
  const ms = await page.evaluate(() => { const v = window.cadcraft.view; const run = (n) => { const t = performance.now(); for (let i = 0; i < n; i++) { v.render(); } return (performance.now() - t) / n; }; const withG = run(30); const keep = v.state.grips; v.state.grips = []; const without = run(30); v.state.grips = keep; return { withG, without, drew: true }; });
  console.log('       redraw with 999 grips', ms.withG.toFixed(2), 'ms; without grips', ms.without.toFixed(2), 'ms', '(each = one full overlay frame)');
  await select(ids.many);
  h = await history();
  ok((await gripsNow()).length === 600 && /only up to 500 vertices/.test(h), '600 vertices: vertex grips only, said in the history', h.slice(-180));
  await select(ids.hatch);
  g = await gripsNow();
  ok(g.length === 5 && g.some((x) => x.key === 'o'), 'a hatch still shows its own grips', JSON.stringify(g.map((x) => x.key)));
  ok(!problems.length, 'no page errors', problems.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('99-error'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

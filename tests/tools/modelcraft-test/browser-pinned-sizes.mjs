#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pinned-sizes.mjs — pinned sizes (0.14 MW.466): pin a size in Entity info, it stays drawn in the view.
 * Steps 1 to 4 of the brief with the real mouse and keyboard in Chromium: pin Width of a 400 x 300 x 200 mm group, a line with 400 mm;
 * click empty space, it stays; scale to 500, move, turn: it follows; View, Pinned sizes off and on; the file holds the pin;
 * delete and Undo; nothing snaps to it; a click on the number selects the group. (Outliner note kept below for the shared set-up:
 * in Studio 0.6 on macOS a drag showed the green + and the drop did nothing). The Outliner drags with pointer events now, so a
 * desktop web view's own file-drop handling can't swallow it. In Chromium and WebKit (Playwright's builds), with the real
 * mouse: a row dropped on another row's top edge goes before it, on its bottom edge after it (the order); on a group's middle
 * goes inside it; on a row's edge inside a group goes into that group at that place; on the Outliner heading goes to the top
 * level, last; each drop is one undo step (Ctrl+Z takes back exactly that) and nothing moves in the world; Esc during a drag
 * drops nothing; the click that ends a drag selects nothing else; rows are not HTML-draggable; no console errors.
 * Chromium also: a finger held on a row then moved drags it; a finger moved at once only scrolls (nothing moves).
 *
 *   node tools/modelcraft-test/browser-pinned-sizes.mjs [--browsers chromium] [--out <dir>] [--keep-admin]
 * Run as root (ModelCraft's test admin via tools/modelcraft-test/admin.php). Shots in tmp/shots/pinned-sizes. Real macOS WebKit
 * (Safari, Studio's WKWebView) is not on this box: Playwright's WebKit is the Linux port of the same engine.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/pinned-sizes')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');   // the same signed-in state as browser-render.mjs / browser-anim.mjs
const KEEP_ADMIN = process.argv.includes('--keep-admin');
const BROWSERS = arg('--browsers', 'chromium').split(',').filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });

const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

/** Signed-in cookies, from the shared state file when it still opens the lab, else a fresh sign-in (in Chromium). */
async function storage() {
  const chromium = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
  try {
    if (fs.existsSync(STATE)) {
      const c = await chromium.newContext({ storageState: STATE });
      const p = await c.newPage();
      const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
      const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
      await c.close();
      if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
    }
    const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
    const c = await chromium.newContext();
    const p = await c.newPage();
    await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
    await p.fill('input[name="email"]', admin.email);
    await p.fill('input[name="password"]', admin.password);
    await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
    await c.storageState({ path: STATE });
    fs.chmodSync(STATE, 0o600);
    return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  } finally { await chromium.close(); }
}

const undo = async (page) => { await page.keyboard.press('Control+z'); await page.waitForTimeout(150); };

const hits = (page) => page.evaluate(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return (window.modelcraft.view.pinHits || []).map((h) => ({ x: r.left + h.x + h.w / 2, y: r.top + h.y + h.h / 2, text: h.text, axis: h.axis, id: h.id })); });
const grp = (page) => page.evaluate(() => { const mc = window.modelcraft; const [id, i] = [...mc.model.root.insts][0] || []; return i ? { id, m: i.m.slice(), pins: i.pins || null } : null; });
const sel = (page) => page.evaluate(() => window.modelcraft.host.sel.map((s) => s.t + s.id).join());
const cards = (page) => page.evaluate(() => { document.querySelector('[data-hint-close]')?.click(); document.querySelector('[data-guide-close]')?.click(); });
const shot = (page, n) => page.screenshot({ path: path.join(OUT, n + '.png') });

for (const name of BROWSERS) {
  console.log(`\n== ${name}`);
  let browser;
  try { browser = await pw[name].launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); }
  catch (e) { ok(false, `${name} starts`, e.message.split('\n')[0]); continue; }
  const ctx = await browser.newContext({ storageState: await storage(), viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 60000 });
    await cards(page);
    // 1. a 400 x 300 x 200 mm box made a group, selected
    await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
      const mc = window.modelcraft;
      mc.model.change('b', (m) => {
        m.units = 'mm';
        M.addPolygon(m.root, [[0, 0, 0], [0.4, 0, 0], [0.4, 0.3, 0], [0, 0.3, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.2);
        m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
      }, []);
      mc.cam.standard('iso', mc.model.bbox());
      mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]);
      mc.view.invalidate();
    });
    await cards(page);
    await page.waitForSelector('[data-pin="x"]', { timeout: 10000 });
    ok(await page.locator('[data-pin]').count() === 3, 'Entity info shows three pins, beside Width, Depth and Height');
    ok(await page.locator('[data-pin="x"]').getAttribute('aria-pressed') === 'false', 'a pin starts not pressed (aria-pressed false)');
    ok((await page.locator('[data-pin="x"]').getAttribute('title')) !== null, 'the pin has a title from the language files');
    ok((await hits(page)).length === 0, 'nothing is drawn before a pin');
    await page.click('[data-pin="x"]');
    await page.waitForTimeout(300);
    ok(await page.locator('[data-pin="x"]').getAttribute('aria-pressed') === 'true', 'pinned: the button is pressed');
    let h = await hits(page);
    ok(h.length === 1 && /400/.test(h[0].text) && /mm/.test(h[0].text), 'a line with 400 mm is drawn', JSON.stringify(h.map((x) => x.text)));
    await shot(page, '1-pinned');
    // 2. click empty space: the line stays
    await page.mouse.click(300, 800);
    await page.waitForTimeout(300);
    ok((await sel(page)) === '', 'empty space clicked: nothing selected');
    h = await hits(page);
    ok(h.length === 1, 'the size stays when the group is not selected');
    // scale to 500 wide
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
    await page.waitForSelector('#mc-size0');
    await page.fill('#mc-size0', '500');
    await page.press('#mc-size0', 'Enter');
    await page.waitForTimeout(300);
    h = await hits(page);
    ok(h.length === 1 && /500/.test(h[0].text), 'scaled to 500 wide: it reads 500 mm', h[0] && h[0].text);
    // move and turn: the line follows (read from the camera: the line's end is on the box's own side)
    const geo = () => page.evaluate(() => {
      const mc = window.modelcraft, vp = mc.cam.viewProj(); const [id, i] = [...mc.model.root.insts][0];
      const d = mc.model.def(i.def), bb = mc.model.bbox(d);
      const w = (p) => [0, 1, 2].map((r) => i.m[r] * p[0] + i.m[4 + r] * p[1] + i.m[8 + r] * p[2] + i.m[12 + r]);
      const a = mc.cam.project(w([bb.min[0], bb.min[1], bb.max[2]]), vp), b = mc.cam.project(w([bb.max[0], bb.min[1], bb.max[2]]), vp);
      const r = mc.ui.over.getBoundingClientRect(); return { a, b, off: [r.left, r.top], hits: (mc.view.pinHits || []).length, m: i.m.slice() };
    });
    const before = await geo();
    await page.evaluate(() => {
      const mc = window.modelcraft, id = [...mc.model.root.insts.keys()][0];
      const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
      mc.model.change('turn and move', (m) => { const i = m.root.insts.get(id); const sx = Math.hypot(i.m[0], i.m[1], i.m[2]); i.m[0] = c * sx; i.m[1] = s * sx; i.m[4] = -s; i.m[5] = c; i.m[12] += 1; i.m[13] += 0.5; }, [mc.model.root.id]);
      mc.host.setSel([]); mc.cam.standard('iso', mc.model.bbox()); mc.view.invalidate();
    });
    await cards(page);
    await page.waitForTimeout(400);
    const after = await geo();
    h = await hits(page);
    ok(after.hits === 1 && /500/.test(h[0].text), 'moved and turned: still 500 mm', h[0] && h[0].text);
    await shot(page, '2-turned');
    // the drawn line is along the box's own side: sample the overlay between the projected ends of that side
    const onSide = await page.evaluate((g) => {
      const c = window.modelcraft.ui.over, ctx = c.getContext('2d'), r = c.getBoundingClientRect(), k = c.width / r.width;
      const px = (t) => { const x = (g.a[0] + (g.b[0] - g.a[0]) * t) * k, y = (g.a[1] + (g.b[1] - g.a[1]) * t) * k; const d = ctx.getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data; for (let q = 3; q < d.length; q += 4) if (d[q] > 0) return true; return false; };
      return [0.15, 0.3, 0.85].every(px);
    }, after);
    ok(onSide, 'the overlay has ink along the turned box\'s own side');
    // 3. View, Pinned sizes off / on
    await page.click('[data-view-menu] > summary');
    ok(await page.locator('[data-pinned-sizes]').getAttribute('aria-checked') === 'true', 'View, Pinned sizes is ticked (on by default)');
    await page.click('[data-pinned-sizes]');
    await page.waitForTimeout(300);
    ok((await hits(page)).length === 0, 'Pinned sizes off: gone');
    await page.click('[data-view-menu] > summary');
    ok(await page.locator('[data-pinned-sizes]').getAttribute('aria-checked') === 'false', 'the tick is off');
    await page.click('[data-pinned-sizes]');
    await page.waitForTimeout(300);
    ok((await hits(page)).length === 1, 'Pinned sizes on: back');
    // saved with the design
    const saved = await page.evaluate(() => { const f = window.modelcraft.file(); const s = JSON.stringify(f); return { has: /"pins":\["x"\]/.test(s), n: (s.match(/"pins"/g) || []).length }; });
    ok(saved.has && saved.n === 1, 'the saved file holds the pin once', JSON.stringify(saved));
    const reload = await page.evaluate(() => { const mc = window.modelcraft, snap = mc.model.snapshot(); mc.model.change('clear', (m) => { m.root.insts.clear(); }, [mc.model.root.id]); mc.model.restore(snap); mc.view.invalidate(); return [...mc.model.root.insts.values()][0].pins; });
    await page.waitForTimeout(300);
    ok(JSON.stringify(reload) === '["x"]' && (await hits(page)).length === 1, 'reopened from the saved text: the pin is still there');
    // 4. nothing snaps to it; the number selects the group
    await page.evaluate(() => window.modelcraft.host.setSel([]));
    h = await hits(page);
    await page.mouse.move(h[0].x, h[0].y);
    await page.mouse.click(h[0].x, h[0].y);
    await page.waitForTimeout(300);
    ok((await sel(page)).startsWith('i'), 'a click on the number selects the group', await sel(page));
    // line tool: the marker at the pin's middle is the same with pins on and off (nothing infers to a pin)
    const marker = async (x, y) => { await page.mouse.move(x - 7, y - 3); await page.mouse.move(x, y); await page.waitForTimeout(250); return page.evaluate(() => { const m = window.modelcraft.host.overlayState?.marker; return m ? m.kind + ':' + m.p.map((v) => Math.round(v * 1e4)).join(',') : 'none'; }); };
    await page.evaluate(() => { window.modelcraft.host.setSel([]); });
    await page.keyboard.press('l');
    await page.waitForTimeout(200);
    const tool = await page.evaluate(() => window.modelcraft.tools.name);
    const g2 = await geo();
    const mx = g2.off[0] + (g2.a[0] + g2.b[0]) / 2, my = g2.off[1] + (g2.a[1] + g2.b[1]) / 2 - 9;
    const withPin = await marker(mx, my);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); });
    // turn the pins off through the menu and compare
    await page.click('[data-view-menu] > summary'); await page.click('[data-pinned-sizes]'); await page.waitForTimeout(200);
    await page.keyboard.press('l'); await page.waitForTimeout(150);
    const withoutPin = await marker(mx, my);
    ok(tool === 'line' && withPin === withoutPin, 'nothing snaps to a pinned size (the Line tool marker is the same with pins on or off)', `${tool} ${withPin} / ${withoutPin}`);
    await page.click('[data-view-menu] > summary'); await page.click('[data-pinned-sizes]'); await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.click('[data-tool="select"]');
    // delete the group: gone; Undo: back
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
    await page.keyboard.press('Delete');
    await page.waitForTimeout(300);
    ok((await hits(page)).length === 0 && !(await grp(page)), 'group deleted: the size is gone');
    await undo(page);
    await page.waitForTimeout(300);
    ok((await hits(page)).length === 1, 'Undo: back');
    // pin and unpin are undo steps
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
    await page.waitForSelector('[data-pin="y"]');
    await page.click('[data-pin="y"]');
    await page.waitForTimeout(250);
    ok((await hits(page)).length === 2, 'Depth pinned too: two sizes drawn');
    await page.mouse.click(300, 800);
    await undo(page);
    ok((await hits(page)).length === 1 && (await grp(page)).pins.join() === 'x', 'Undo takes back the pin');
    await shot(page, '3-final');
    ok(errors.length === 0, 'no console errors', errors.slice(0, 3).join(' | '));
  } catch (e) { ok(false, `${name} run`, e.message.split('\n')[0]); try { await shot(page, 'error'); } catch {} }
  await browser.close();
}
if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down'], { stdio: 'ignore' }); } catch { /* none */ } }
console.log(`\npinned-sizes browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

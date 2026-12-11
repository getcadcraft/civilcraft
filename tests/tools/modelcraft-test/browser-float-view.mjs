#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-float-view.mjs — a view of the model in its own window (0.14 MW.156), headless Chromium at /lab/modelcraft.
 *   1  View > Float a view opens a window with the model, its title the name; orbit there turns that view only
 *   2  a move and a colour change in the main window show in the floating view without a click there
 *   3  Top, then wire: that view changes, the main camera, style and picture stay
 *   4  a tall narrow window and one larger than the main view: round stays round, the main canvas keeps its size and picture
 *   5  three windows; a fourth is refused in words; Put back and the window's own close do the same
 *   6  save, reload, open: the offer; one click opens them with their cameras and names
 *   7  idle: nothing drawn, Speed meter says Resting; four views and a floating view together
 *   8  select and draw in the main view with a floating view open; keys in the window reach the model; a blocked pop-up is said in words
 * No console errors.   node tools/modelcraft-test/browser-float-view.mjs [--out <dir>]   Run as root. Shots in tmp/shots/float-view.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/float-view')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}


const problems = [];
const watch = (p, who) => { p.on('response', (r) => { if (r.status() >= 400) { console.log('  note ' + r.status() + ' ' + r.url()); if (r.status() !== 429 || !r.url().endsWith('/api/v1/hardware')) problems.push(who + ' ' + r.status() + ' ' + r.url()); } }); p.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(who + ' console: ' + m.text()); }); p.on('pageerror', (e) => problems.push(who + ' pageerror: ' + e.message)); };
/** Pixels of the floating canvas: count and box of the red, green and blue ones. */
const look = (pop) => pop.evaluate(() => {
  const c = document.querySelector('[data-float-canvas]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const mk = () => ({ n: 0, x0: 1e9, x1: -1, y0: 1e9, y1: -1, sx: 0, sy: 0 }), out = { red: mk(), green: mk(), blue: mk(), w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight };
  let hash = 0;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const r = d[i], g = d[i + 1], b = d[i + 2], x = p % c.width, y = (p / c.width) | 0;
    hash = (hash * 31 + r + g * 3 + b * 7) | 0;
    const k = r > 90 && r > g * 2 && r > b * 2 ? 'red' : g > 90 && g > r * 2 && g > b * 2 ? 'green' : b > 90 && b > r * 2 && b > g * 2 ? 'blue' : null;
    if (!k) continue;
    const o = out[k]; o.n++; o.sx += x; o.sy += y; o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x); o.y0 = Math.min(o.y0, y); o.y1 = Math.max(o.y1, y);
  }
  for (const k of ['red', 'green', 'blue']) { const o = out[k]; o.cx = o.n ? o.sx / o.n : 0; o.cy = o.n ? o.sy / o.n : 0; }
  out.hash = hash;
  return out;
});
const mainState = (page) => page.evaluate(() => { const mc = window.modelcraft; mc.view.draw(); return { cam: JSON.stringify(mc.cam.toJSON()), style: mc.view.style.mode, w: mc.ui.gl.width, h: mc.ui.gl.height, cw: mc.ui.gl.clientWidth, pic: mc.ui.gl.toDataURL() }; });
const same = (a, b) => a.cam === b.cam && a.style === b.style && a.w === b.w && a.h === b.h && a.cw === b.cw && a.pic === b.pic;
const settle = (page) => page.waitForTimeout(500);
const shut = (page) => page.evaluate(() => { for (const d of document.querySelectorAll('details.mc-menu[open]')) d.open = false; });
const says = (page, re) => page.evaluate((s) => new RegExp(s).test(document.body.innerText), re.source);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page, 'main');
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.floats && window.ccInput?.current(), null, { timeout: 60000 });
    await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; window.modelcraft.view.invalidate(); });
  };
  await open();
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('clear', (mm) => { mm.root.faces.clear(); mm.root.edges.clear(); mm.root.verts.clear(); mm.root.insts.clear(); });
    const solid = (name, pts, h, color) => m.change(name, (mm) => {
      const before = new Set(mm.root.faces.keys());
      M.addPolygon(mm.root, pts, [0, 0, 1]);
      M.pushPull(mm.root, [...mm.root.faces.keys()].find((f) => !before.has(f)), h);
      const mine = [...mm.root.faces.keys()].filter((f) => !before.has(f));
      M.paintFaces(mm.root, mine, color);
      return mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group');
    });
    window.__red = solid('red', [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], 2, '#ff0000');
    window.__green = solid('green', [[5, 0, 0], [6, 0, 0], [6, 1, 0], [5, 1, 0]], 1, '#00ff00');
    solid('disc', Array.from({ length: 64 }, (_, i) => [-5 + 2 * Math.cos(i * Math.PI / 32), 2 * Math.sin(i * Math.PI / 32), 0]), 0.4, '#0000ff');
    mc.host.changed?.(); mc.cam.fit(m.bbox()); mc.view.invalidate();
  });
  await settle(page);
  const float = async () => {
    await page.click('[data-view-menu] summary');
    const [pop] = await Promise.all([ctx.waitForEvent('page'), page.click('[data-float-view]')]);
    watch(pop, 'window');
    await pop.waitForSelector('[data-float-canvas]');
    await page.waitForTimeout(600);
    return pop;
  };

  console.log('== 1: open and orbit');
  const m0 = await mainState(page);
  const pop = await float();
  ok(await pop.title() === 'Floating view 1 - ModelCraft', 'the window title has the name: ' + await pop.title());
  const a = await look(pop);
  ok(a.red.n > 200 && a.green.n > 50 && a.blue.n > 200, `the window shows the model (red ${a.red.n}, green ${a.green.n}, blue ${a.blue.n} px)`);
  const box = await pop.locator('[data-float-canvas]').boundingBox();
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await pop.mouse.move(mid.x, mid.y); await pop.mouse.down(); await pop.mouse.move(mid.x + 160, mid.y + 20, { steps: 6 }); await pop.mouse.up();
  await settle(page);
  const b = await look(pop);
  ok(b.hash !== a.hash, 'a drag in the window turns that view');
  ok(same(m0, await mainState(page)), 'the main view keeps its camera, style, size and picture');
  const eye = () => page.evaluate(() => JSON.stringify(window.modelcraft.floats.camera(0).eye));
  let e0 = await eye(); await pop.mouse.wheel(0, -240); await settle(page);
  ok(e0 !== await eye(), 'the wheel zooms it');
  e0 = await eye(); await pop.mouse.move(mid.x, mid.y); await pop.mouse.down({ button: 'right' }); await pop.mouse.move(mid.x - 60, mid.y, { steps: 4 }); await pop.mouse.up({ button: 'right' }); await settle(page);
  ok(e0 !== await eye(), 'a right drag pans it');
  await pop.screenshot({ path: path.join(OUT, '01-window.png') });
  await page.screenshot({ path: path.join(OUT, '01-main.png') });

  console.log('== 2: follows edits');
  await pop.click('[data-float-std="top"]'); await settle(page);
  const c = await look(pop);
  await page.evaluate(() => { const m = window.modelcraft.model; m.change('move', (mm) => { const i = mm.root.insts.get(window.__red); i.m = i.m.slice(); i.m[13] += 3; }); window.modelcraft.view.invalidate(); });
  await settle(page);
  const d = await look(pop);
  ok(c.red.n > 100 && d.red.cy < c.red.cy - 10, `a moved solid moves in the window (red middle ${c.red.cy.toFixed(0)} -> ${d.red.cy.toFixed(0)} px down)`);
  await page.evaluate(() => { const m = window.modelcraft.model; m.change('paint', (mm) => { const g = mm.def(mm.root.insts.get(window.__green).def); for (const f of g.faces.values()) f.color = '#ff0000'; }, [m.def(m.root.insts.get(window.__green).def).id]); window.modelcraft.view.invalidate(); });
  await settle(page);
  const e = await look(pop);
  ok(d.green.n > 50 && e.green.n === 0 && e.red.n > d.red.n, `a colour change shows in the window (green ${d.green.n} -> ${e.green.n}, red ${d.red.n} -> ${e.red.n})`);

  console.log('== 3: Top and wire');
  ok(await page.evaluate(() => window.modelcraft.floats.camera(0).persp === false), 'Top is a parallel view');
  const m1 = await mainState(page);
  await pop.selectOption('[data-float-mode]', 'wire'); await settle(page);
  const f = await look(pop);
  ok(f.red.n < e.red.n / 10 && f.blue.n < e.blue.n / 10, `wire display: the faces are gone (red ${e.red.n} -> ${f.red.n})`);
  await pop.screenshot({ path: path.join(OUT, '03-top-wire.png') });
  const m2 = await mainState(page);
  ok(m2.style === 'shaded' && same(m1, m2), 'the main view keeps its camera, style and picture');
  for (const mode of ['hidden', 'xray', 'shaded', '']) { await pop.selectOption('[data-float-mode]', mode); await settle(page); }
  ok((await look(pop)).red.n > e.red.n * 0.9 && same(m1, await mainState(page)), 'back to the main style: faces again, main untouched');
  await page.selectOption('[data-mode]', 'wire').catch(() => page.evaluate(() => { const s = window.modelcraft.ui.mode; s.value = 'wire'; s.dispatchEvent(new Event('change')); }));
  await settle(page);
  ok((await look(pop)).red.n < e.red.n / 10, 'a display change in the main window shows in a view that follows it');
  await pop.selectOption('[data-float-mode]', 'shaded'); await settle(page);
  ok((await look(pop)).red.n > e.red.n * 0.9, 'and a view with its own style keeps it');
  await page.evaluate(() => { const s = window.modelcraft.ui.mode; s.value = 'shaded'; s.dispatchEvent(new Event('change')); });
  await pop.selectOption('[data-float-mode]', ''); await settle(page);

  console.log('== 4: window shapes');
  const m3 = await mainState(page);
  for (const [w, h] of [[340, 820], [1500, 1300], [900, 400]]) {
    await pop.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
    await pop.click('[data-float-fit]'); await page.waitForTimeout(700);
    const s = await look(pop), bw = s.blue.x1 - s.blue.x0 + 1, bh = s.blue.y1 - s.blue.y0 + 1;
    ok(Math.abs(s.w / s.h - s.cw / s.ch) < 0.01 && s.cw > w - 20, `${w} x ${h}: the picture is drawn at the window's shape (${s.w} x ${s.h} in ${s.cw} x ${s.ch})`);
    ok(s.blue.n > 100 && Math.abs(bw / bh - 1) < 0.06, `${w} x ${h}: the round disc stays round (${bw} x ${bh} px)`);
    ok(same(m3, await mainState(page)), `${w} x ${h}: the main view keeps its size and picture`);
    await pop.screenshot({ path: path.join(OUT, `04-${w}x${h}.png`) });
  }

  console.log('== 7: resting');
  await page.evaluate(() => { const v = window.modelcraft.view; window.__draws = 0; const was = v.renderFloatTo.bind(v); v.renderFloatTo = (...x) => { window.__draws++; return was(...x); }; });
  await page.click('[data-view-menu] summary'); await page.click('[data-speed-meter]');
  await page.waitForTimeout(1800);
  ok(/Resting/.test(await page.textContent('[data-speed="fps"]')), 'Speed meter with a floating view open and idle: Resting');
  ok(await page.evaluate(() => window.__draws) === 0, 'nothing moving: the floating view is not drawn');
  const o = await page.locator('[data-over]').boundingBox();
  await page.mouse.move(o.x + 300, o.y + 300); await page.mouse.move(o.x + 500, o.y + 350, { steps: 10 }); await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.__draws) === 0, 'moving the pointer over the main view does not redraw it');
  await page.click('[data-speed-meter-box] [data-speed-close]');
  await page.evaluate(() => window.ccInput.run('camera.views4'));
  await page.waitForTimeout(900);
  ok(await page.evaluate(() => window.modelcraft.viewports.layout) === 'four', 'four views on');
  await page.evaluate(() => { const m = window.modelcraft.model; m.change('move', (mm) => { const i = mm.root.insts.get(window.__red); i.m = i.m.slice(); i.m[13] -= 3; }); window.modelcraft.view.invalidate(); });
  const before4 = await look(pop); await page.waitForTimeout(600);
  const four = await look(pop);
  ok(four.red.n > 100 && four.blue.n > 100, 'with four views the floating view still shows the model');
  await page.screenshot({ path: path.join(OUT, '07-four.png') });
  const panes = await page.evaluate(() => [...document.querySelectorAll('.mc-pane:not([hidden]) canvas')].map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i] > d[i + 1] * 2 && d[i] > d[i + 2] * 2) n++; return n; }));
  ok(panes.length === 3 && panes.every((n) => n > 20), 'and the other three panes show it: ' + panes.join(', '));
  await page.evaluate(() => window.ccInput.run('camera.views4'));
  await page.waitForTimeout(500);

  console.log('== 8: the main view works as before');
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.standard('top', mc.model.bbox()); mc.view.invalidate(); });
  await settle(page);
  const redAt = await page.evaluate(() => { const mc = window.modelcraft, p = mc.cam.project([1, 1, 2]), r = mc.ui.over.getBoundingClientRect(); return { x: r.left + p[0], y: r.top + p[1] }; });
  await page.evaluate(() => window.ccInput.run('draw.select')).catch(() => {});
  await page.keyboard.press('Space');
  await page.mouse.click(redAt.x, redAt.y);
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.modelcraft.host.sel.some((s) => s.t === 'i' && s.id === window.__red)), 'a click in the main view selects the solid');
  const faces0 = await page.evaluate(() => window.modelcraft.model.root.faces.size);
  const p0 = await page.evaluate(() => { const mc = window.modelcraft, p = mc.cam.project([-6, -5, 0]), q = mc.cam.project([-4, -4, 0]), r = mc.ui.over.getBoundingClientRect(); return [r.left + p[0], r.top + p[1], r.left + q[0], r.top + q[1]]; });
  await page.keyboard.press('r');
  await page.waitForFunction(() => window.modelcraft.tools.name === 'rect', null, { timeout: 10000 }).catch(() => {});
  await page.mouse.move(p0[0], p0[1]); await page.waitForTimeout(300);
  await page.mouse.click(p0[0], p0[1]); await page.waitForTimeout(700);
  await page.mouse.move(p0[2], p0[3], { steps: 5 }); await page.waitForTimeout(300);
  await page.mouse.click(p0[2], p0[3]);
  await page.waitForTimeout(800);
  console.log('  note tool ' + await page.evaluate((p) => window.modelcraft.tools.name + ', under the pointer: ' + [0, 2].map((i) => document.elementFromPoint(p[i], p[i + 1])?.className).join(' / '), p0));
  await page.screenshot({ path: path.join(OUT, '08-rect.png') });
  const faces1 = await page.evaluate(() => window.modelcraft.model.root.faces.size);
  ok(faces1 === faces0 + 1, `the Rectangle tool draws (${faces0} -> ${faces1} faces)`);
  await pop.locator('[data-float-canvas]').click();
  await pop.keyboard.press('Control+z');
  await page.waitForTimeout(500);
  ok(await page.evaluate(() => window.modelcraft.model.root.faces.size) === faces0, 'Undo typed in the floating window undoes in the model');
  await page.keyboard.press('Space');

  console.log('== 5: three, a fourth, put back');
  await pop.setViewportSize({ width: 720, height: 520 });
  await pop.fill('[data-float-name]', 'From the back');
  await pop.press('[data-float-name]', 'Enter');
  ok(await pop.title() === 'From the back - ModelCraft', 'renaming changes the window title: ' + await pop.title());
  const pop2 = await float(), pop3 = await float();
  ok(await page.evaluate(() => window.modelcraft.floats.list().length) === 3, 'three are open');
  await pop2.click('[data-float-std="front"]');
  await pop3.selectOption('[data-float-mode]', 'xray');
  const pages = ctx.pages().length;
  await page.click('[data-view-menu] summary'); await page.click('[data-float-view]');
  await page.waitForTimeout(500);
  ok(ctx.pages().length === pages && await says(page, /3 floating views are open, which is the most/), 'a fourth is refused in words');
  await page.click('[data-view-menu] summary');
  const listed = await page.$$eval('[data-float-close]', (l) => l.map((x) => x.textContent));
  ok(listed.length === 3 && listed[0] === 'Put back: From the back', 'the View menu lists them: ' + listed.join(' | '));
  await page.screenshot({ path: path.join(OUT, '05-menu.png') });
  await shut(page);   // a long menu can lie over its own button
  const saved = await page.evaluate(() => window.modelcraft.fileText());
  const kept = JSON.parse(saved).view.floats;
  ok(kept.length === 3 && kept[0].name === 'From the back' && kept[1].cam.persp === false && kept[2].mode === 'xray', 'the file keeps three with names, cameras and styles');
  await Promise.all([pop3.waitForEvent('close'), pop3.click('[data-float-back]')]);
  ok(await page.evaluate(() => window.modelcraft.floats.list().length) === 2, 'Put back in the window closes it');
  await Promise.all([pop2.waitForEvent('close'), pop2.close({ runBeforeUnload: true })]);
  await page.waitForTimeout(400);
  ok(await page.evaluate(() => window.modelcraft.floats.list().length) === 1, "the window's own close is the same");
  await page.click('[data-view-menu] summary');
  await Promise.all([pop.waitForEvent('close'), page.click('[data-float-close="0"]')]);
  ok(await page.evaluate(() => window.modelcraft.floats.list().length === 0 && !window.modelcraft.view.floats), 'Put back in the menu closes the last; nothing is hooked');
  const again = await float();
  ok(await page.evaluate(() => window.modelcraft.floats.list().length) === 1 && (await look(again)).blue.n > 100, 'a slot opens again after Put back');

  console.log('== 6: save, reload, open');
  const file = path.join(OUT, 'floats.modelcraft');
  fs.writeFileSync(file, saved);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await Promise.all([again.waitForEvent('close'), open()]);
  ok(true, 'leaving the main page closes the floating window');
  const n0 = ctx.pages().length;
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForSelector('[data-float-offer]');
  await page.waitForTimeout(600);
  ok(ctx.pages().length === n0, 'no window opens by itself');
  ok(await page.textContent('[data-float-offer-open]') === 'Open the 3 floating views', 'the offer: ' + await page.textContent('[data-float-offer-open]'));
  await page.screenshot({ path: path.join(OUT, '06-offer.png') });
  await page.click('[data-float-offer-open]');
  await page.waitForTimeout(1500);
  const wins = ctx.pages().filter((p) => p !== page);
  const titles = (await Promise.all(wins.map((p) => p.title()))).sort();
  ok(wins.length === 3 && titles[2] === 'From the back - ModelCraft', 'one click opens them with their names: ' + titles.join(' | '));
  const back = JSON.parse(await page.evaluate(() => window.modelcraft.fileText())).view.floats;
  ok(JSON.stringify(back) === JSON.stringify(kept), 'with their cameras and styles');
  ok(!(await page.$('[data-float-offer]')), 'the offer is gone');
  for (const w of wins) ok((await look(w)).hash !== 0, 'a reopened window has a picture');
  await page.evaluate(() => { window.modelcraft.model.dirty = false; window.modelcraft.floats.closeAll(); });
  await page.waitForTimeout(500);

  console.log('== 8b: a blocked pop-up');
  await page.evaluate(() => { window.__open = window.open; window.open = () => null; });
  await page.click('[data-view-menu] summary'); await page.click('[data-float-view]');
  ok(await says(page, /browser did not open the window/) && await page.evaluate(() => window.modelcraft.floats.list().length) === 0, 'said in words, no slot taken');
  await page.evaluate(() => { window.open = window.__open; });
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

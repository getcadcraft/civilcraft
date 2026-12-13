#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-selfilter.mjs: MW.10 on the page as it ships (https://getcadcraft.com/lab/modelcraft, headless Chromium): the selection filter
 * (faces, edges, vertices, objects) in the Select tool. A box and a group on the ground; real mouse moves, clicks and window drags with
 * each filter, what the hover and the selection are read back from the page; the key (Shift+F), the menu, the "on" look, vertices as a
 * selection, and a drawing tool that must not be changed by the filter.
 *   node tools/modelcraft-test/browser-selfilter.mjs [--out <dir>] [--state <file>]
 * Run as root (ModelCraft's test admin via tools/modelcraft-test/admin.php, shared with other builders). The Library's own 429 lines excused.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mc-selfilter')));
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');   // a saved staff session: signing in again on every run trips the sign-in limit
async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, acceptDownloads: true, storageState: STATE });
    const p = await c.newPage();
    await p.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'domcontentloaded' });
    const live = !/\/login/.test(new URL(p.url()).pathname);
    await p.close();
    if (live) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  await c.storageState({ path: STATE });
  return c;
}

try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  // a box (4 x 3 x 2.5 m) at the origin and a group holding a 2 x 2 x 2 box at x = 7
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    m.change('group', (mm) => {
      const before = new Set(mm.root.faces.keys());
      M.addPolygon(mm.root, M.rectPts([7, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2));
      M.pushPull(mm.root, [...mm.root.faces.keys()].filter((k) => !before.has(k)).pop(), 2);
      mm.makeGroup(mm.root, [...mm.root.faces.keys()].filter((k) => !before.has(k)).map((id) => ({ t: 'f', id })), 'group', 'G');
    });
    mc.cam.fit(m.bbox(), [-0.62, -1, 0.5]);
    mc.afterHistory();
  });
  await page.waitForTimeout(600);
  // the canvas moves and resizes when the info panel changes with the selection: where a world point is on the page is read fresh every time
  const rect = () => page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const over = await rect();
  const scr = (p) => page.evaluate((p) => window.modelcraft.cam.project(p).slice(0, 2), p);
  const W = { face: [2, 0, 1.25], edge: [2, 0, 0], corner: [4, 0, 0], gface: [8, 0, 1], gedge: [8, 0, 0] };
  const S = {};   // the same, in the canvas (read again by to())
  const to = async (k) => { const o = await rect(); const q = await scr(W[k]); S[k] = q; return [o.x + q[0], o.y + q[1]]; };
  const hover = () => page.evaluate(() => { const o = window.modelcraft.host.overlayState; return o && o.hover ? o.hover.t : null; });
  const at = async (k) => { const [x, y] = await to(k); await page.mouse.move(x + 2, y + 2); await page.mouse.move(x, y);
    // the page may be slow to take the move (software GL): wait until it has, then a moment for the hover to settle
    await page.waitForFunction(([x0, y0, ox, oy]) => { const m = window.modelcraft.host.mouse; return m && Math.abs(m.x - (x0 - ox)) < 1 && Math.abs(m.y - (y0 - oy)) < 1; }, [x, y, (await rect()).x, (await rect()).y], { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(250); return hover(); };
  const click = async (k) => { const [x, y] = await to(k); await page.mouse.move(x, y); await page.waitForTimeout(80); await page.mouse.click(x, y); await page.waitForTimeout(150); };
  const sel = () => page.evaluate(() => window.modelcraft.host.sel.map((s) => s.t));
  const dlg = () => page.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.innerText.replace(/\s+/g, ' ').slice(0, 120) : null; });
  const msg = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
  const setF = (l) => page.evaluate((l) => window.modelcraft.selFilter.set(l), l);
  const active = () => page.evaluate(() => window.modelcraft.selFilter.active);
  await page.click('[data-tool="select"]');
  await page.evaluate(() => window.modelcraft.host.setSel([]));

  console.log('== the control, and no filter');
  ok(await page.locator('.sf[data-selfilter]').count() === 1, 'one selection filter control on the view');
  ok(/Select: All/.test(await page.textContent('[data-sf-text]')) && await page.getAttribute('[data-sf-button]', 'aria-pressed') === 'false', 'it says "Select: All" and is not pressed');
  ok(await at('face') === 'f' && await at('edge') === 'e' && await at('gface') === 'i', 'off: a face is a face, an edge an edge, the group is an object, as always');
  await page.screenshot({ path: path.join(OUT, '1-off.png') });

  console.log('== the key and the "on" look');
  await page.locator('[data-over]').focus();
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'faces' && /Select: Faces only/.test(await page.textContent('[data-sf-text]')) && await page.getAttribute('[data-sf-button]', 'aria-pressed') === 'true', 'Shift+F: Faces; the button says "Select: Faces only" and is pressed');
  ok(await page.locator('[data-sf-outline]').isVisible() && await page.evaluate(() => document.querySelector('.sf').parentElement.dataset.sfKinds === 'faces'), 'an outline round the view shows while it is on');
  ok(/only Faces can be picked/.test(await msg()), 'the message line says it: "' + (await msg()).trim() + '"');
  await page.screenshot({ path: path.join(OUT, '2-faces.png') });

  console.log('== Faces');
  ok(await at('face') === 'f' && await at('edge') === 'f', 'hover on a face and on an edge: always the face behind');
  ok(await at('gface') === null && await at('gedge') === null, 'the group is passed over (it is an object)');
  await click('face'); ok((await sel()).join() === 'f', 'a click selects the face');
  await click('edge'); ok((await sel()).join() === 'f', 'a click on an edge selects a face');
  await click('gface'); ok((await sel()).length === 0, 'a click on the group selects nothing');

  console.log('== Edges');
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'edges', 'Shift+F: Edges (tool ' + (await page.evaluate(() => window.modelcraft.tools.name)) + ')');
  { const r = [await at('face'), await at('edge'), await at('gedge')]; ok(r[0] === null && r[1] === 'e' && r[2] === null, 'hover: nothing on a face, the edge on an edge, nothing on the group: ' + JSON.stringify(r)); }
  await click('edge'); ok((await sel()).join() === 'e', 'a click selects the edge');

  console.log('== Vertices');
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'vertices', 'Shift+F: Vertices');
  { const r = [await at('face'), await at('edge'), await at('corner')]; ok(r[0] === null && r[1] === null && r[2] === 'v', 'hover: only the corner lights: ' + JSON.stringify(r)); }
  await page.screenshot({ path: path.join(OUT, '3-vertices.png') });
  await click('corner');
  const vs = await page.evaluate(() => window.modelcraft.host.sel);
  ok(vs.length === 1 && vs[0].t === 'v' && vs[0].p.join() === '4,0,0', 'a click selects the corner: ' + JSON.stringify(vs));
  await page.screenshot({ path: path.join(OUT, '4-vertex-selected.png') });
  // keys that act on a selection must leave a corner alone (nothing to move, copy or delete) and never throw
  const faces0 = await page.evaluate(() => window.modelcraft.model.root.faces.size);
  for (const k of ['Delete', 'Control+c', 'Control+x', 'Shift+G', 'g']) { await page.keyboard.press(k); await page.waitForTimeout(100); }
  ok(await page.evaluate(() => window.modelcraft.model.root.faces.size) === faces0 && errs.length === 0, 'Delete, copy, cut and group on a selected corner change nothing and raise no error');

  console.log('== Objects');
  await page.keyboard.press('Shift+F');
  ok((await active()).join() === 'objects', 'Shift+F: Objects');
  ok(await at('face') === null && await at('edge') === null && await at('gface') === 'i' && await at('gedge') === 'i', 'hover: the group lights from its face or its edge, the loose box does not');
  await click('gface'); ok((await sel()).join() === 'i', 'a click selects the group');

  console.log('== window drag');
  const drag = async () => {
    const o = await rect();
    const P = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((i) => scr([i & 1 ? 4 : 0, i & 2 ? 3 : 0, i & 4 ? 2.5 : 0])));   // the box's eight corners on the page: a window round all of them, not the group
    const x0 = Math.min(...P.map((q) => q[0])) - 25, x1 = Math.max(...P.map((q) => q[0])) + 25, y0 = Math.min(...P.map((q) => q[1])) - 25, y1 = Math.max(...P.map((q) => q[1])) + 25;
    await page.mouse.move(o.x + x0, o.y + y0); await page.mouse.down(); await page.mouse.move(o.x + x1, o.y + y1, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(250);
  };
  const kinds = async () => { const l = await sel(); const c = {}; for (const k of l) c[k] = (c[k] || 0) + 1; return c; };
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await setF([]); await drag(); const all = await kinds();
  ok(all.f >= 1 && all.e >= 1, 'no filter: a window round the box takes faces and edges: ' + JSON.stringify(all));
  for (const [f, want] of [['faces', 'f'], ['edges', 'e'], ['vertices', 'v']]) {
    await page.evaluate(() => window.modelcraft.host.setSel([])); await setF([f]); await drag();
    const c = await kinds();
    ok(Object.keys(c).join() === want && c[want] >= 1, `${f}: the same window takes only ${want}: ${JSON.stringify(c)}`);
    if (f === 'vertices') ok(c.v === 8, 'vertices: all 8 corners of the box');
  }
  await page.screenshot({ path: path.join(OUT, '5-window-vertices.png') });

  console.log('== the menu, two kinds at once');
  await page.keyboard.press('Shift+Alt+F');
  ok(!(await page.evaluate(() => window.modelcraft.selFilter.isOn())), 'Shift+Alt+F: everything again');
  await page.click('[data-sf-button]');
  ok(await page.locator('[data-sf-menu]').isVisible() && await page.locator('[data-sf-menu] input[type=checkbox]').count() === 4, 'the menu opens with four check boxes');
  await page.check('[data-sf-menu] [data-sf="faces"]'); await page.check('[data-sf-menu] [data-sf="objects"]');
  ok((await active()).join() === 'faces,objects' && /Select: Faces, Objects only/.test(await page.textContent('[data-sf-text]')), 'Faces and Objects: "' + (await page.textContent('[data-sf-text]')) + '"');
  await page.screenshot({ path: path.join(OUT, '6-menu.png') });
  await page.keyboard.press('Escape');
  { const o = await rect(); await page.mouse.click(o.x + o.w - 40, o.y + o.h - 40); }
  ok(await at('face') === 'f' && await at('edge') === 'f' && await at('gface') === 'i', 'Faces + Objects: a face, the face behind an edge, the group');
  await page.click('[data-sf-button]'); await page.click('[data-sf-all]');
  ok(!(await page.evaluate(() => window.modelcraft.selFilter.isOn())) && await at('edge') === 'e', '"Pick everything" turns it off');
  await page.keyboard.press('Escape');

  console.log('== other tools');
  await page.click('[data-tool="line"]');
  await setF(['vertices']);
  ok(/Select tool/.test(await msg()), 'with the Line tool the message says the filter works in the Select tool: "' + (await msg()).trim() + '"');
  await page.click('[data-tool="select"]');
  await setF([]);

  ok(errs.length === 0, 'no console errors (WebGPU and the Library\'s 429 lines excused)' + (errs.length ? ': ' + errs.join(' | ') : ''));
} catch (err) { fail++; console.log('  FAIL ' + (err && err.stack ? err.stack : err)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

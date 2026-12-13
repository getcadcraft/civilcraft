#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-clarify.mjs: MW.12 on the page as it ships (https://getcadcraft.com/lab/modelcraft, headless Chromium): the selection filter
 * "clarify selection" in the Select tool: Shift+L and a held click list what is under the pointer front to back, the model is drawn see-through while a row with something in front of it is on, a row picks a face hidden behind another; the selection filter's kinds are respected. A box and a group on the ground.
 *   node tools/modelcraft-test/browser-clarify.mjs [--out <dir>] [--state <file>]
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
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mc-clarify')));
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
  const rect = () => page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const scr = (p) => page.evaluate((p) => window.modelcraft.cam.project(p).slice(0, 2), p);
  const to = async (p) => { const o = await rect(); const q = await scr(p); return [o.x + q[0], o.y + q[1]]; };
  const rows = async () => { await page.waitForSelector('[data-clarify]', { timeout: 3000 }).catch(() => console.log('   (the list did not open)')); return page.$$eval('[data-clarify-row]', (els) => els.map((e) => ({ text: e.textContent.trim(), sel: e.getAttribute('aria-selected') }))); };
  const isOpen = () => page.locator('[data-clarify]').count().then((n) => n === 1);
  const sel = () => page.evaluate(() => window.modelcraft.host.sel.map((s) => s.t + ':' + s.id));
  const mode = () => page.evaluate(() => window.modelcraft.view.style.mode);
  const ov = () => page.evaluate(() => { const o = window.modelcraft.host.overlayState; return o ? { hover: o.hover?.t, faces: o.faces?.length ?? 0 } : null; });
  const msgs = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
  const setF = (l) => page.evaluate((l) => window.modelcraft.selFilter.set(l), l);
  await page.click('[data-tool="select"]');
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  const front = await to([2, 0, 1.25]);
  await page.mouse.move(front[0] + 2, front[1] + 2); await page.mouse.move(front[0], front[1]); await page.waitForTimeout(300);
  await page.locator('[data-over]').focus();

  console.log('== the key');
  await page.mouse.click(front[0], front[1]); await page.waitForTimeout(250);
  const plain = await sel();
  ok(plain.length === 1 && /^f:/.test(plain[0]), 'a plain click picks the front face: ' + plain);
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  ok(await page.locator('.cl').count() === 0 && await mode() === 'shaded', 'no list yet; the style is shaded');
  await page.keyboard.press('Shift+L');
  ok(await isOpen(), 'Shift+L opens the list at the pointer');
  let r = await rows();
  console.log('   rows: ' + JSON.stringify(r));
  const faces = r.filter((x) => /^Face/.test(x.text));
  ok(faces.length >= 2, `it lists the front face and a face hidden behind it (${faces.length} face rows)`);
  ok(r[0].sel === 'true', 'the nearest row is on');
  ok(await mode() === 'shaded', 'on the nearest row nothing is in front: the model is not see-through');
  ok((await ov())?.hover === 'f' && (await ov()).faces > 0, 'the row is lit in the view: ' + JSON.stringify(await ov()));
  await page.screenshot({ path: path.join(OUT, '1-open.png') });

  console.log('== see through to the hidden face');
  await page.keyboard.press('ArrowDown');
  r = await rows();
  ok(r[1].sel === 'true' && r[0].sel === 'false', 'Down moves to the second row');
  ok(await mode() === 'xray', 'with a face in front of it, the model is drawn see-through (X-ray)');
  ok((await ov())?.hover === 'f', 'the hidden row is lit: ' + JSON.stringify(await ov()));
  await page.screenshot({ path: path.join(OUT, '2-seethrough.png') });
  await page.keyboard.press('Enter');
  ok(!(await isOpen()) && await mode() === 'shaded', 'Enter closes the list and the style is back to shaded');
  const hidden = await sel();
  ok(hidden.length === 1 && /^f:/.test(hidden[0]) && hidden[0] !== plain[0], 'it picked the hidden face, not the front one: ' + hidden + ' vs ' + plain);
  await page.screenshot({ path: path.join(OUT, '3-picked-hidden.png') });

  console.log('== Esc, and a click on a row');
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await page.mouse.move(front[0], front[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape');
  ok(!(await isOpen()) && await mode() === 'shaded' && (await sel()).length === 0, 'Esc closes, puts the style back and picks nothing');
  await page.keyboard.press('Shift+L');
  await page.locator('[data-clarify-row="1"]').click();
  ok(!(await isOpen()) && (await sel())[0] === hidden[0], 'a click on a row picks it: ' + (await sel()));

  console.log('== a held click');
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await page.mouse.move(front[0], front[1]); await page.mouse.down(); await page.waitForTimeout(800);
  ok(await isOpen(), 'press and hold still for half a second: the list opens');
  await page.mouse.up(); await page.waitForTimeout(300);
  ok(await isOpen() && (await sel()).length === 0, 'letting go keeps it open and the press picks nothing: ' + (await sel()));
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok((await sel())[0] === plain[0], 'Enter on the first row picks the front face, as a click would');
  await page.mouse.move(front[0], front[1]); await page.mouse.down(); await page.mouse.move(front[0] + 40, front[1]); await page.waitForTimeout(800); await page.mouse.up();
  ok(!(await isOpen()), 'press then drag does not open the list');

  console.log('== the selection filter');
  await page.mouse.move(front[0], front[1]); await page.waitForTimeout(200);
  await setF(['faces']);
  await page.keyboard.press('Shift+L'); await page.waitForTimeout(250); r = await rows();
  ok(r.length >= 2 && r.every((x) => /^Face/.test(x.text)), 'Faces only: just faces are listed ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  await setF(['edges']);
  const eg = await to([2, 0, 0]);
  await page.mouse.move(eg[0], eg[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L'); await page.waitForTimeout(250); r = await rows();
  ok(r.length >= 1 && r.every((x) => /^Edge/.test(x.text)), 'Edges only: only edges, and the edge behind the face too: ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  await setF(['vertices']);
  const cn = await to([4, 0, 0]);
  await page.mouse.move(cn[0], cn[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L'); await page.waitForTimeout(250); r = await rows();
  ok(r.length >= 1 && r.every((x) => /^Corner/.test(x.text)), 'Vertices only: corners ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok((await sel())[0]?.startsWith('v:'), 'Enter picks the corner: ' + (await sel()));
  await setF(['objects']);
  const gp = await to([8, 0, 1]);
  await page.mouse.move(gp[0], gp[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L'); await page.waitForTimeout(250); r = await rows();
  ok(r.length >= 1 && r.every((x) => /^Object/.test(x.text)), 'Objects only: the group ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  await setF([]);
  await page.mouse.move(gp[0], gp[1]); await page.waitForTimeout(200);
  await page.keyboard.press('Shift+L'); await page.waitForTimeout(250); r = await rows();
  ok(r.some((x) => /^Object/.test(x.text)), 'filter off: the group is one object (its faces are not reachable until it is opened), as a click sees it ' + JSON.stringify(r.map((x) => x.text)));
  await page.keyboard.press('Escape');
  console.log('== other tools');
  await page.click('[data-tool="line"]');
  await page.mouse.move(front[0], front[1]); await page.keyboard.press('Shift+L');
  ok(!(await isOpen()), 'with the Line tool the key does nothing (the helper works in the Select tool)');
  await page.click('[data-tool="select"]');

  ok(errs.length === 0, 'no console errors (WebGPU and the Library\'s 429 lines excused)' + (errs.length ? ': ' + errs.join(' | ') : ''));
} catch (err) { fail++; console.log('  FAIL ' + (err && err.stack ? err.stack : err)); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

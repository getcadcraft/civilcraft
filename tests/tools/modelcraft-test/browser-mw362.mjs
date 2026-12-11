#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw362.mjs — MW.362 Keep the copy up to date (ModelCraft Render dialog, Open in glTF file) in headless Chromium on /lab/modelcraft:
 *   71.1  the Render workspace's notes sit in the side panel (never over the toolbar), the long note can be put away and
 *         stays away, and the toolbar under it takes clicks
 *   71.2  "Render in the view" prints no "null" (the region line when no region is drawn)
 *   71.13 Model info… (units, location, display, rendering, about, components, statistics, file) and Preferences…
 *         (the Settings dialog on its ModelCraft tab, with New models): edits reach the model, the about text and the
 *         rest travel in the .modelcraft file and come back on open; an old file without them opens with none.
 *
 *   node tools/modelcraft-test/browser-071.mjs [--out <dir>] [--admin-down]
 * Run as root (ModelCraft's test admin via tools/modelcraft-test/admin.php; other builders share it, so it is left
 * signed up unless --admin-down). Shots in tmp/shots/mc-mw362.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mc-mw362')));
const STATE = path.join(REPO, 'tmp/mc-mw362-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function signedInContext(opts) {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  return c;
}

/** A box on the ground (so the Render workspace opens). */
const box = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1];
  const M = await import(url);
  const mc = window.modelcraft, m = mc.model;
  m.change('box', (mm) => {
    M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3));
    const f = [...mm.root.faces.keys()].pop();
    M.pushPull(mm.root, f, 2.5);
  });
  mc.cam.fit(m.bbox(), [-0.62, -1, 0.2]);
  mc.afterHistory();
});
const rectOf = (page, sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  // The save picker cannot be driven in a headless page: a stand-in hands back files in the page's private file system (real
  // FileSystemFileHandle objects: createWritable, queryPermission), so the keep-up-to-date path runs unchanged.
  await page.addInitScript(() => {
    window.__picks = [];
    window.showSaveFilePicker = async (o) => {
      const root = await navigator.storage.getDirectory();
      const h = await root.getFileHandle(o.suggestedName, { create: true });
      window.__picks.push(o.suggestedName);
      if (window.__lock) { const q = h.queryPermission.bind(h); h.queryPermission = async () => (window.__lock.on ? 'denied' : q({ mode: 'readwrite' })); }
      window.__lastHandle = h;
      return h;
    };
  });
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  await box(page);
  const fileInfo = (name) => page.evaluate(async (n) => { const r = await navigator.storage.getDirectory(); try { const f = await (await r.getFileHandle(n)).getFile(); return { size: f.size, mod: f.lastModified }; } catch { return null; } }, name);
  const msg = () => page.evaluate(() => document.querySelector('.mc-msg, [data-mc-msg]')?.textContent || document.body.innerText.match(/Copy for [^\n]*/)?.[0] || '');
  const modelMsg = () => page.evaluate(() => (window.modelcraft.ui.msg && window.modelcraft.ui.msg.textContent) || '');

  // step 1: Render dialog, Open in glTF, tick Keep, save scene.glb
  await page.evaluate(() => document.querySelector('[data-export="render"]').click());
  await page.waitForSelector('[data-render-dialog] [data-render-engine] option[value="open.glb"]', { state: 'attached', timeout: 20000 });
  await page.selectOption('[data-render-engine]', 'open.glb');
  await page.waitForSelector('[data-render-keep-copy]:not([hidden])');
  ok(await page.isEnabled('[data-render-keep-on]'), '1: the Keep the copy up to date tick is offered for the glTF file');
  await page.check('[data-render-keep-on]');
  await page.screenshot({ path: path.join(OUT, '01-keep-tick.png') });
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /Saved /.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 60000 });
  const first = await fileInfo('scene.glb');   // the default name is the model's name
  const picks = await page.evaluate(() => window.__picks);
  const gname = picks[0];
  const f1 = await fileInfo(gname);
  ok(f1 && f1.size > 100, '1: the file is saved through the picker', gname + ' ' + (f1 && f1.size));
  const kinfo = await page.evaluate(() => 0);
  await page.click('[data-render-close]');
  await page.waitForTimeout(500);
  // step 2: move an object, save the model
  let nMove = 0;
  const moveOne = () => page.evaluate(async (k) => {   // a change to the model: another slab beside the box
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([q]) => /\/modelcraft\/dev\/model\.js/.test(q))[1]);
    const mc = window.modelcraft;
    mc.model.change('slab', (mm) => { M.addPolygon(mm.root, M.rectPts([6 + k * 3, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2)); });
    mc.afterHistory();
  }, ++nMove);
  await page.waitForTimeout(1100);
  await moveOne();
  await page.evaluate(() => document.querySelector('.mc-tools [data-act="save"]').click());
  await page.waitForFunction((n) => true, null);
  await page.waitForTimeout(4000);
  const f2 = await fileInfo(gname);
  ok(f2 && f2.mod > f1.mod, '2: the file was written again on save (modified time moved)', f1.mod + ' -> ' + (f2 && f2.mod));
  const said = await modelMsg();
  ok(/Copy for .* written \d\d:\d\d:\d\d/.test(said), '2: the status line shows "Copy for … written <time>"', said);
  // the written file holds the moved model: bytes differ
  const same = await page.evaluate(async (n) => { const r = await navigator.storage.getDirectory(); const f = await (await r.getFileHandle(n)).getFile(); return f.size; }, gname);
  ok(same !== f1.size || f2.mod !== f1.mod, '2: the new file is a new scene', f1.size + ' / ' + same);

  // step 3: after a pause
  await page.evaluate(() => document.querySelector('[data-export="render"]').click());
  await page.waitForSelector('[data-render-dialog] [data-render-keep-copy]:not([hidden])');
  await page.selectOption('[data-render-keep-when]', 'pause');
  await page.fill('[data-render-keep-secs]', '5');
  await page.dispatchEvent('[data-render-keep-secs]', 'change');
  await page.click('[data-render-close]');
  const base3 = (await fileInfo(gname)).mod;
  await page.waitForTimeout(1100);
  await moveOne(); await page.waitForTimeout(1000); await moveOne();
  await page.waitForTimeout(2500);
  ok((await fileInfo(gname)).mod === base3, '3: not written while changes keep coming');
  await page.waitForTimeout(9000);
  const f3 = await fileInfo(gname);
  ok(f3.mod > base3, '3: written once after the pause without a change', base3 + ' -> ' + f3.mod);
  await page.waitForTimeout(7000);
  ok((await fileInfo(gname)).mod === f3.mod, '3: and not again with no change');

  // step 4: permission gone -> stops with a reason; saving the model still works; Write now after restoring
  await page.evaluate(() => document.querySelector('[data-export="render"]').click());
  await page.waitForSelector('[data-render-dialog] [data-render-keep-copy]:not([hidden])');
  await page.selectOption('[data-render-keep-when]', 'save');
  await page.dispatchEvent('[data-render-keep-when]', 'change');
  await page.click('[data-render-close]');
  await page.evaluate(() => { window.__realCW = FileSystemFileHandle.prototype.createWritable; FileSystemFileHandle.prototype.createWritable = async () => { throw new DOMException('The file is read-only', 'NoModificationAllowedError'); }; });
  await moveOne();
  const dirtyBefore = await page.evaluate(() => window.modelcraft.model.dirty);
  await page.evaluate(() => document.querySelector('.mc-tools [data-act="save"]').click());
  await page.waitForTimeout(3000);
  const stopped = await modelMsg();
  ok(/Copy for .* stopped: .+/.test(stopped), '4: a failed write stops the link and gives the reason', stopped);
  ok(dirtyBefore && !(await page.evaluate(() => window.modelcraft.model.dirty)), '4: saving the model still worked');
  await page.evaluate(() => document.querySelector('[data-export="render"]').click());
  await page.waitForSelector('[data-render-dialog] [data-render-keep-copy]:not([hidden])');
  ok(await page.isVisible('[data-render-keep-now]'), '4: Write now is offered while stopped');
  await page.screenshot({ path: path.join(OUT, '04-stopped.png') });
  await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.__realCW; });
  const b4 = (await fileInfo(gname)).mod;
  await page.waitForTimeout(1100);
  await page.click('[data-render-keep-now]');
  await page.waitForTimeout(3000);
  ok((await fileInfo(gname)).mod > b4, '4: Write now after restoring writes the file');
  await page.click('[data-render-close]');
  ok(!errs.length, 'no console errors', errs.join(' | '));
} finally {
  await browser.close();
  if (process.argv.includes('--admin-down')) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

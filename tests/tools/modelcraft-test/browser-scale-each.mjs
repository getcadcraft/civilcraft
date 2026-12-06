#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scale-each.mjs — Scale each (0.13 MW.66), headless Chromium at /lab/modelcraft:
 *   1  ten groups in a row, Scale each, same 0.5: each half size, middles unchanged
 *   2  one undo brings all ten back
 *   3  random 0.6–1.4 seed 7: Cancel, reopen with seed 7 gives the same sizes; New seed gives others
 *   4  gradient 0.5–1.5 along the row rises evenly; radial: smallest in the middle
 *   5  height only about the base: footprint kept, standing on the ground
 *   6  two placements of one component, select one, same 2: only that one doubles
 *   7  loose unconnected faces only: nothing is scaled, nothing changes
 * No console errors.   node tools/modelcraft-test/browser-scale-each.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/scale-each.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/scale-each')));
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

const sizesOf = (page) => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts.entries()].sort((a, b) => a[1].m[12] - b[1].m[12]).map(([id, i]) => { const b = m.bbox(m.def(i.def), i.m); return { id, w: +(b.max[0] - b.min[0]).toFixed(5), h: +(b.max[2] - b.min[2]).toFixed(5), d: +(b.max[1] - b.min[1]).toFixed(5), mid: [0, 1, 2].map((k) => +((b.min[k] + b.max[k]) / 2).toFixed(5)), z0: +b.min[2].toFixed(5) }; }); });
const openDialog = async (page, ids) => {
  await page.evaluate((ids) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))); window.ccInput.run('modify.scale-each'); }, ids);
  await page.waitForSelector('dialog[data-dialog="scale-each"][open]');
};
const setv = async (page, sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); };
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="scale-each"]'));
const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  const ids = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, out = [];
    for (let k = 0; k < 10; k++) out.push(mc.model.change('box', (m) => {
      M.addPolygon(m.root, [[k * 5, 0, 0], [k * 5 + 2, 0, 0], [k * 5 + 2, 2, 0], [k * 5, 2, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 3);
      return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
    }));
    document.querySelector('[data-hint]').hidden = true;
    document.querySelector('.mc-tools [data-act="extents"]').click();
    return out;
  });
  const s0 = await sizesOf(page), steps0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  ok(s0.length === 10 && s0.every((s) => s.w === 2), 'ten boxes in a row, each 2 wide');

  console.log('== 1 and 2: same 0.5, one undo');
  await openDialog(page, ids);
  await setv(page, '[data-e-from]', '0.5');
  ok(/10 objects, factor/.test(await page.textContent('[data-e-line]')), 'the line says: ' + await page.textContent('[data-e-line]'));
  ok((await sizesOf(page)).every((s) => s.w === 1), 'the preview already shows half size');
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  await page.click('[data-e-apply]'); await gone(page);
  let s1 = await sizesOf(page);
  ok(s1.every((s, i) => s.w === 1 && s.h === 1.5 && s.mid.every((v, k) => Math.abs(v - s0[i].mid[k]) < 1e-4)), 'each half size, middles unchanged (gaps wider)');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0 + 1, 'one undo step');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(JSON.stringify(await sizesOf(page)) === JSON.stringify(s0), 'undo once: all ten are back');

  console.log('== 3: random, seed 7, Cancel, again');
  await openDialog(page, ids);
  await page.selectOption('[data-e-mode]', 'random');
  await setv(page, '[data-e-from]', '0.6'); await setv(page, '[data-e-to]', '1.4'); await setv(page, '[data-e-seed]', '7');
  const r1 = (await sizesOf(page)).map((s) => s.w);
  ok(new Set(r1).size > 5, 'sizes differ: ' + r1.join(' '));
  await page.click('[data-key="cancel"]'); await gone(page);
  ok(JSON.stringify(await sizesOf(page)) === JSON.stringify(s0) && await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0, 'Cancel puts all back, no undo step');
  await openDialog(page, ids);
  await page.selectOption('[data-e-mode]', 'random');
  await setv(page, '[data-e-from]', '0.6'); await setv(page, '[data-e-to]', '1.4'); await setv(page, '[data-e-seed]', '7');
  ok(JSON.stringify((await sizesOf(page)).map((s) => s.w)) === JSON.stringify(r1), 'seed 7 again: the same sizes');
  await page.click('[data-e-new-seed]');
  ok(JSON.stringify((await sizesOf(page)).map((s) => s.w)) !== JSON.stringify(r1), 'New seed: other sizes');
  await page.click('[data-key="cancel"]'); await gone(page);

  console.log('== 4: gradient');
  await openDialog(page, ids);
  await page.selectOption('[data-e-mode]', 'gradient');
  await setv(page, '[data-e-from]', '0.5'); await setv(page, '[data-e-to]', '1.5');
  let g = (await sizesOf(page)).map((s) => s.w / 2);
  ok(g.every((f, i) => Math.abs(f - (0.5 + i / 9)) < 1e-3), 'along the row (ends): rises evenly 0.5 → 1.5: ' + g.map((v) => v.toFixed(2)).join(' '));
  await page.screenshot({ path: path.join(OUT, '02-gradient.png') });
  await page.selectOption('[data-e-dir]', 'radial');
  g = (await sizesOf(page)).map((s) => s.w / 2);
  const mn = g.indexOf(Math.min(...g));
  ok(mn === 4 || mn === 5, 'radial from the middle: smallest in the middle: ' + g.map((v) => v.toFixed(2)).join(' '));
  await page.click('[data-key="cancel"]'); await gone(page);

  console.log('== 5: height only, base middle');
  await openDialog(page, ids);
  await setv(page, '[data-e-from]', '2');
  await page.selectOption('[data-e-axes]', 'height'); await page.selectOption('[data-e-anchor]', 'base');
  await page.click('[data-e-apply]'); await gone(page);
  ok((await sizesOf(page)).every((s) => s.w === 2 && s.d === 2 && s.h === 6 && s.z0 === 0), 'footprint kept, twice as tall, standing on the ground');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 6: two placements of one component');
  const comp = await page.evaluate(() => {
    const m = window.modelcraft.model, r = m.root, first = [...r.insts.keys()][0], def = r.insts.get(first).def;
    const second = m.change('place', (mm) => mm.place(mm.root, def, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 20, 0, 1]));
    return { first, second };
  });
  await openDialog(page, [comp.first]);
  await setv(page, '[data-e-from]', '2');
  await page.click('[data-e-apply]'); await gone(page);
  const w = await page.evaluate((c) => { const m = window.modelcraft.model; return [c.first, c.second].map((id) => { const i = m.root.insts.get(id), b = m.bbox(m.def(i.def), i.m); return +(b.max[0] - b.min[0]).toFixed(4); }); }, comp);
  ok(w[0] === 4 && w[1] === 2, 'only the selected placement doubled: ' + w.join(', '));

  console.log('== 7: loose faces only');
  const loose = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const m = window.modelcraft.model;
    return m.change('face', (mm) => { M.addPolygon(mm.root, [[0, 60, 0], [2, 60, 0], [2, 62, 0], [0, 62, 0]], [0, 0, 1]); return [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })); });
  });
  const steps = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const before = JSON.stringify(await sizesOf(page));
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('modify.scale-each'); }, loose);
  await page.waitForTimeout(800);
  ok(!(await page.$('dialog[data-dialog="scale-each"]')), 'no dialog opens');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps && JSON.stringify(await sizesOf(page)) === before, 'nothing changed');
  const say = await page.evaluate(() => document.body.innerText.match(/Nothing can be scaled each[^\n]*/)?.[0]);
  ok(!!say, 'it says so: ' + say);
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

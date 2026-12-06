#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-wrap.mjs — Wrap (0.13 MW.105), headless Chromium at /lab/modelcraft:
 *   1  two boxes apart, Wrap > Convex hull: one new group "Wrap", closed, the size of the selection, the boxes kept, one undo
 *   2  Box with margin 2: 4 larger each way, closed
 *   3  Keep the originals off: the selection is gone, the solid stands in its place; one undo brings everything back
 *   4  nothing selected, and a single flat face: said in words
 *   5  a group moved inside another group: the hull stands where the group is seen
 *   6  four cylinders at the corners of a rectangle: a block with round corners, flat sides whole faces
 * No console errors.   node tools/modelcraft-test/browser-wrap.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/wrap.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/wrap')));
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
const imp = (page, re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
const info = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d), pr = M.solidProblems(d); return { id, name: d.name, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(4)), min: b.min.map((v) => +v.toFixed(4)), closed: si.closed, faces: d.faces.size, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; });
});
const wrap = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.wrap'); }, sel);
  await page.waitForTimeout(700);
};
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="wrap"]'));
const text = (page) => page.evaluate(() => document.body.innerText);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  const ids = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'], mc = window.modelcraft, out = [];
    for (const x of [0, 5]) out.push(mc.model.change('box', (m) => {
      M.addPolygon(m.root, [[x, 0, 0], [x + 2, 0, 0], [x + 2, 2, 0], [x, 2, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 3);
      return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
    }));
    document.querySelector('[data-hint]').hidden = true;
    return out;
  });
  const sel = ids.map((id) => ({ t: 'i', id }));
  const steps0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  ok((await info(page)).length === 2, 'two boxes drawn');

  console.log('== nothing selected');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.ccInput.run('edit.wrap'); });
  await page.waitForTimeout(600);
  ok(!(await page.$('dialog[data-dialog="wrap"]')), 'no dialog');
  ok(/Select the objects to wrap first/.test(await text(page)), 'it says: select the objects to wrap first');

  console.log('== 1: convex hull');
  await wrap(page, sel);
  await page.waitForSelector('dialog[data-dialog="wrap"][open]');
  const line = await page.textContent('[data-w-line]');
  ok(/8 corners, 12 triangles/.test(line), 'the line says: ' + line);
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  await page.click('[data-w-apply]'); await gone(page);
  let all = await info(page);
  ok(all.length === 3, 'one new object, the boxes still there');
  const w = all.find((o) => o.name === 'Wrap');
  ok(!!w && w.closed && w.bad === 0, 'Wrap is closed, no problems');
  ok(w && w.size.join() === '7,2,3', 'size is the size of the selection: ' + w?.size.join(' x '));
  ok(w && w.faces === 6, 'six flat faces (a block): ' + w?.faces);
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0 + 1, 'one undo step');
  ok(await page.evaluate((id) => window.modelcraft.host.sel.length === 1 && window.modelcraft.host.sel[0].id !== id, ids[0]), 'the new solid is selected');
  ok(/Wrap made one solid/.test(await text(page)), 'a line is printed');
  await page.screenshot({ path: path.join(OUT, '02-done.png') });
  await page.evaluate(() => window.modelcraft.model.undo());
  ok((await info(page)).length === 2, 'undo: back to the two boxes');

  console.log('== 2: box with margin 2');
  await wrap(page, sel);
  await page.waitForSelector('dialog[data-dialog="wrap"][open]');
  await page.selectOption('[data-w-shape]', 'box');
  await page.fill('[data-w-margin]', '2 m'); await page.dispatchEvent('[data-w-margin]', 'input');
  await page.click('[data-w-apply]'); await gone(page);
  const bx = (await info(page)).find((o) => o.name === 'Wrap');
  ok(bx && bx.size.join() === '11,6,7' && bx.closed && bx.bad === 0, 'box 4 larger each way, closed: ' + bx?.size.join(' x '));
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 3: keep the originals off');
  await wrap(page, sel);
  await page.waitForSelector('dialog[data-dialog="wrap"][open]');
  await page.uncheck('[data-w-keep]');
  await page.click('[data-w-apply]'); await gone(page);
  all = await info(page);
  ok(all.length === 1 && all[0].name === 'Wrap' && all[0].size.join() === '7,2,3', 'the selection is gone, the solid stands in its place');
  await page.evaluate(() => window.modelcraft.model.undo());
  all = await info(page);
  ok(all.length === 2 && !all.some((o) => o.name === 'Wrap'), 'one Undo brings everything back');

  console.log('== 4: a single flat face');
  const face = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'];
    return window.modelcraft.model.change('face', (mm) => { M.addPolygon(mm.root, [[0, 60, 0], [2, 60, 0], [2, 62, 0], [0, 62, 0]], [0, 0, 1]); return [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })).slice(-1); });
  });
  await wrap(page, face);
  ok(/These all lie in one plane/.test(await text(page)), 'it says: these all lie in one plane');
  ok(await page.evaluate(() => document.querySelector('[data-w-apply]')?.disabled === true), 'OK is off');
  await page.click('[data-key="cancel"]'); await gone(page);
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 5: a group moved inside another group');
  const outer = await page.evaluate(() => {
    const V = window.__M['/modelcraft/dev/vec\\.js'], m = window.modelcraft.model;
    const a = [...m.root.insts.keys()][0];
    const o = m.change('outer', (mm) => mm.makeGroup(mm.root, [{ t: 'i', id: a }], 'group'));
    m.change('move', (mm) => { mm.root.insts.get(o).m = V.translation([100, 0, 0]); });
    return o;
  });
  const stepsN = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await wrap(page, [{ t: 'i', id: outer }]);
  await page.waitForSelector('dialog[data-dialog="wrap"][open]');
  await page.click('[data-w-apply]'); await gone(page);
  const nw = (await info(page)).find((o) => o.name === 'Wrap');
  ok(nw && Math.abs(nw.min[0] - 100) < 1e-3, 'the hull stands where the group is seen (x from ' + nw?.min[0] + ')');
  await page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n - 2) m.undo(); }, stepsN);

  console.log('== 6: four cylinders at the corners');
  const cyl = await page.evaluate(() => {
    const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model, out = [];
    for (const [x, y] of [[0, 20], [10, 20], [0, 30], [10, 30]]) out.push(m.change('cyl', (mm) => {
      const pts = []; for (let k = 0; k < 24; k++) pts.push([x + Math.cos(k * Math.PI / 12), y + Math.sin(k * Math.PI / 12), 0]);
      M.addPolygon(mm.root, pts, [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 3);
      return mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
    }));
    return out;
  });
  await wrap(page, cyl.map((id) => ({ t: 'i', id })));
  await page.waitForSelector('dialog[data-dialog="wrap"][open]');
  const l6 = await page.textContent('[data-w-line]');
  await page.click('[data-w-apply]'); await gone(page);
  const rb = (await info(page)).find((o) => o.name === 'Wrap');
  ok(rb && rb.closed && rb.bad === 0 && rb.size.join() === '12,12,3', 'block with round corners, closed: ' + rb?.size.join(' x ') + '; ' + l6);
  ok(rb && rb.faces <= 40, 'flat sides are whole faces (' + rb?.faces + ' faces)');
  await page.screenshot({ path: path.join(OUT, '03-round-block.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

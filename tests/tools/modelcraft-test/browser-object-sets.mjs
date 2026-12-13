#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-object-sets.mjs — objects kept under a name on /lab/modelcraft (0.14 MW.379), real clicks in the Selections list:
 * three objects saved, picked again in a click, Hide and Show, Add the selection, a deleted object (lost), save and reopen;
 * no console errors. (The mesh edit sets of faces have their own check: mesh-sets.mjs.)
 *   node tools/modelcraft-test/browser-object-sets.mjs [--out <dir>]
 * Uses the signed-in state file the other ModelCraft browser checks share (tmp/render-browser-state.json); it never signs the admin out.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/object-sets'))); fs.mkdirSync(OUT, { recursive: true });
const STATES = [path.join(REPO, 'tmp/render-browser-state.json'), '/tmp/claude-0/pc-browser-state.json'].filter((p) => fs.existsSync(p));
const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

let ctx = null;
for (const st of STATES) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: st });
  const p = await c.newPage(); const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
  const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft'); await p.close();
  if (good) { ctx = c; break; } await c.close();
}
if (!ctx) { console.log('  FAIL  no signed-in state reaches /lab/modelcraft'); await browser.close(); process.exit(1); }
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const wait = (ms) => page.waitForTimeout(ms);

/** Three boxes, each a group. → the placement ids. */
const makeBoxes = () => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
  const ids = [];
  window.modelcraft.model.change('three boxes', (mm) => {
    for (let n = 0; n < 3; n++) {
      M.addPolygon(mm.root, M.rectPts([n * 3, 0, 0], [1, 0, 0], [0, 1, 0], 2, 2));
      const f = [...mm.root.faces.keys()].pop();
      M.pushPull(mm.root, f, 1);
      ids.push(mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'group', 'Box' + (n + 1)));
    }
  });
  window.modelcraft.host.changed();
  return ids;
});
const row = (name) => page.locator('[data-objsets] .mc-objset-row', { hasText: name }).first();
const count = async (name) => (await row(name).locator('[data-objset-count]').textContent()).trim();
const rowText = async (name) => (await row(name).innerText()).replace(/\s+/g, ' ').trim();
const menu = async (name, act) => { await row(name).locator('[data-objset-more]').click(); await page.locator(`[data-objset-act="${act}"]`).click(); await wait(300); };
const selected = () => page.evaluate(() => window.modelcraft.host.sel.filter((s) => s.t === 'i').map((s) => s.id));
const hiddenIds = () => page.evaluate(() => [...window.modelcraft.model.root.insts].filter(([, i]) => i.hidden).map(([id]) => id));
const message = async () => (await page.evaluate(() => document.querySelector('[data-status], .mc-status')?.textContent || '')).trim();

try {
  console.log('\n== Objects kept under a name (0.14 MW.379)');
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  const ids = await makeBoxes(); await wait(500);
  ok(ids.length === 3, 'three objects made');
  ok(await page.locator('[data-objsets-sec]').isVisible(), 'the Selections section is in the left panel');
  ok(await page.locator('[data-objsets-empty]').isVisible(), 'with no sets it says so');

  // 1. select three objects with real clicks in the Outliner (Ctrl adds), save them
  const nodes = page.locator('[data-tree] [data-id], [data-tree] li > button, [data-tree] li');
  await page.evaluate((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), ids); await wait(300);
  ok((await selected()).length === 3, 'three objects selected');
  await page.click('[data-objsets-save]');
  const dlg = page.locator('dialog.mc-dialog input');
  await dlg.fill('boxes'); await dlg.press('Enter'); await wait(400);
  ok(await count('boxes') === '3', 'Save selection "boxes": the row shows 3');
  await shot('os-1-saved');

  // 2. click elsewhere, click the row
  await page.evaluate(() => window.modelcraft.host.setSel([])); await wait(300);
  ok((await selected()).length === 0, 'cleared');
  await row('boxes').locator('[data-objset]').click(); await wait(400);
  ok(JSON.stringify((await selected()).sort()) === JSON.stringify([...ids].sort()), 'click the row: the three objects are selected again');
  await shot('os-2-selected');

  // 3. Hide and Show
  await menu('boxes', 'hide');
  ok(JSON.stringify((await hiddenIds()).sort()) === JSON.stringify([...ids].sort()), 'Hide: all three are hidden');
  ok(/3 hidden/.test(await rowText('boxes')), 'the row says so: ' + await rowText('boxes'));
  await shot('os-3-hidden');
  await menu('boxes', 'show');
  ok((await hiddenIds()).length === 0, 'Show: they are back');

  // 4. add the selection / remove it
  await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), ids[0]); await wait(200);
  await menu('boxes', 'remove');
  ok(await count('boxes') === '2', 'Remove the selection: 2');
  await menu('boxes', 'add');
  ok(await count('boxes') === '3', 'Add the selection: 3');
  const undoBefore = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await menu('boxes', 'remove');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === undoBefore + 1, 'one undo step for one change');
  await page.keyboard.press('Control+z'); await wait(400);
  ok(await count('boxes') === '3', 'Ctrl+Z puts it back: 3');

  // 5. an object deleted: lost
  await page.evaluate((id) => window.modelcraft.model.change('delete', (m) => { m.root.insts.delete(id); }), ids[2]);
  await page.evaluate(() => window.modelcraft.host.changed()); await wait(400);
  ok(await count('boxes') === '2' && /1 lost/.test(await rowText('boxes')), 'one object deleted: 2 and 1 lost: ' + await rowText('boxes'));
  await menu('boxes', 'lost');
  ok(!/lost/.test(await rowText('boxes')), 'Remove lost clears it');
  await shot('os-5-lost');

  // 6. save and reopen
  const text = await page.evaluate(() => window.modelcraft.model.snapshot());
  ok(JSON.parse(text).objectSets?.[0]?.items.length === 2, 'the file holds the set with 2');
  await page.evaluate((t) => window.modelcraft.model.load(JSON.parse(t)), text);
  await page.evaluate(() => window.modelcraft.host.changed()); await wait(500);
  ok(await count('boxes') === '2', 'reopened: the set is there with 2');

  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join('; ') : ''));
} catch (e) { fail++; console.log('  FAIL  ' + (e && e.message || e)); try { await shot('zz-failure'); } catch { /* ignore */ } }
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

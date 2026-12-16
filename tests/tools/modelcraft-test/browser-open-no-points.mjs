#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-open-no-points.mjs: 0.15 MW.731, File > Open without restore points and Remove all points, in /lab/modelcraft (headless Chromium).
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/modelcraft-test/browser-open-no-points.mjs [--state <file>] [--out <dir>]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/modelcraft-mw731')));
const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

console.log('== the reader of the file data (no page)');
const R = await import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/modelcraft/dev/restore-mc.js')).href);
{
  const j = { format: 'modelcraft', addons: { restorepoints: { list: [{ id: 'a' }, { id: 'b' }] }, other: { k: 1 } } };
  const size = JSON.stringify(j.addons.restorepoints.list).length;
  const c = R.stripPoints(j);
  ok(c.n === 2 && c.size === size && !j.addons.restorepoints && j.addons.other.k === 1, 'count and size; other add-on data stays');
  ok(R.stripPoints({ format: 'modelcraft' }).n === 0, 'a file with no points');
  for (const bad of [null, 'x', 5, { list: 'x' }]) { const b = { addons: { restorepoints: bad } }; ok(R.stripPoints(b).n === 0 && !b.addons, 'a broken entry does not stop the open: ' + JSON.stringify(bad)); }
}

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...(fs.existsSync(STATE) ? { storageState: STATE } : {}) });
  await ctx.addInitScript(() => { try { delete window.showOpenFilePicker; delete window.showSaveFilePicker; localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('modelcraft.tour', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    if (/\/login/.test(new URL(page.url()).pathname)) {
      const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
      await page.fill('input[name="email"]', admin.email);
      await page.fill('input[name="password"]', admin.password);
      await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
      await ctx.storageState({ path: STATE });
      await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    }
    await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.restore);
  };
  await open();
  const made = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft;
    mc.model.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    mc.afterHistory();
    for (const n of ['one', 'two', 'three']) await mc.restore.create(n);
    return mc.fileText();
  });
  const withPts = path.join(OUT, 'three.modelcraft'); fs.writeFileSync(withPts, made);
  ok(JSON.parse(made).addons.restorepoints.list.length === 3, 'a model file with 3 restore points');

  const status = () => page.textContent('[data-msg]');
  const count = () => page.evaluate(() => window.modelcraft.restore.list().length);
  const faces = () => page.evaluate(() => window.modelcraft.model.root.faces.size);
  const editClick = async (act) => { await page.evaluate(() => { document.querySelector('details[data-edit-menu]').open = true; }); await page.click(`.mc-tools [data-act="${act}"]`); };
  const openVia = async (act, file) => {
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), act === 'open' ? page.click('.mc-tools [data-act="open"]') : editClick(act)]);
    await ch.setFiles(file); await page.waitForTimeout(1200);
  };
  const save = () => page.click('.mc-tools [data-act="save"]');

  console.log('== 1. Open without restore points');
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await open();
  page.on('filechooser', () => console.log('     (file chooser)'));
  await page.waitForTimeout(1500);
  await openVia('open-no-points', withPts);
  let st = await status();
  const line = /without its restore points: 3 left out, [\d.]+ (KB|MB)/.exec(st);
  ok(!!line, 'the status line says 3 points were left out and a size: ' + st);
  ok((await count()) === 0 && (await faces()) === 6, 'the model opened and holds no points');
  await editClick('restore-points');
  await page.waitForSelector('[data-restore-dialog][open]');
  ok((await page.textContent('[data-restore-dialog]')).includes('No restore points yet') && !(await page.isVisible('[data-restore-remove-all]')), 'the list is empty');
  await page.click('[data-restore-dialog] .mc-dialog-foot button:has-text("Close")');

  console.log('== 2. the question at Save');
  let got = 0; const f = () => got++; page.on('download', f);
  await save();
  await page.waitForSelector('dialog[open] button[data-key="without"]');
  ok((await page.textContent('dialog[open]')).includes('This file had 3 restore points'), 'Save asks, with the count');
  await page.screenshot({ path: path.join(OUT, 'ask.png') });
  await page.click('dialog[open] button[data-key="cancel"]');
  await page.waitForTimeout(1200); page.off('download', f);
  ok(got === 0 && fs.readFileSync(withPts, 'utf8') === made, 'Cancel writes nothing and the file is untouched');
  await save();
  await page.waitForSelector('dialog[open] button[data-key="without"]');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] button[data-key="without"]')]);
  const saved = path.join(OUT, 'saved.modelcraft'); await d1.saveAs(saved);
  const text = fs.readFileSync(saved, 'utf8');
  ok(text.length < made.length && !/"restorepoints"/.test(text), `Save without them writes a smaller file (${made.length} → ${text.length} characters)`);
  const [d2] = await Promise.all([page.waitForEvent('download'), save()]);
  ok(!!d2 && !(await page.$('dialog[open] button[data-key="without"]')), 'the next Save asks nothing');
  await openVia('open', saved);
  ok((await count()) === 0 && (await faces()) === 6, 'opened again with plain Open: no points');
  await openVia('open', withPts);
  ok((await count()) === 3, 'the first file, plain Open: 3 points');
  await openVia('open-no-points', withPts);
  await save(); await page.waitForSelector('dialog[open] button[data-key="new"]');
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] button[data-key="new"]')]);
  ok(/\(copy\)\.modelcraft$/.test(d3.suggestedFilename()), 'Save as a new file: ' + d3.suggestedFilename());
  await openVia('open-no-points', saved);
  ok(/there are no restore points in this file/.test(await status()), 'a file with no points says so');
  const [d4] = await Promise.all([page.waitForEvent('download'), save()]);
  ok(!!d4 && !(await page.$('dialog[open] button[data-key="without"]')), 'and Save asks nothing');

  console.log('== 5. Remove all points');
  await openVia('open', withPts);
  await editClick('restore-points');
  await page.waitForSelector('[data-restore-dialog][open]');
  await page.click('[data-restore-remove-all]');
  await page.waitForSelector('dialog[open] button[data-key="remove"]');
  ok(/All 3 restore points/.test(await page.textContent('dialog[open]:has(button[data-key="remove"])')), 'it asks, with the count');
  await page.click('dialog[open] button[data-key="remove"]');
  await page.waitForFunction(() => !document.querySelectorAll('[data-restore-row]').length);
  ok((await count()) === 0, 'the list is empty');
  await page.screenshot({ path: path.join(OUT, 'removed.png') });
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
} catch (e) { fail++; console.log('  FAIL ' + e.stack); const pg = browser.contexts()[0]?.pages()[0]; if (pg) { await pg.screenshot({ path: path.join(OUT, 'zz.png') }); console.log(await pg.evaluate(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join(' / ') + ' | ' + (document.querySelector('[data-status]')?.textContent || '') + ' | inputs ' + document.querySelectorAll('input[type=file]').length)); } if (errs.length) console.log(errs.join('\n')); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

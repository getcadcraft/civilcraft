#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-component-kinds.mjs: MW.593 in the lab at 1280x800: the sample stair add-on installed (developer mode), placed from its toolbar button,
 * changed in Entity info, undone, mirrored, saved, opened again without the add-on, exported. Run as root: node tools/modelcraft-test/browser-component-kinds.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw593')));
const STATE = path.join(REPO, 'tmp/render-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

const pw = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const newest = (re) => fs.readdirSync(cacheDir).filter((d) => re.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const chromeExe = (() => { const b = newest(/^chromium-\d+$/); return b && ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, b, s)).find((p) => fs.existsSync(p)); })();
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function storage(chromium) {
  if (fs.existsSync(STATE)) {
    const c = await chromium.newContext({ storageState: STATE, ignoreHTTPSErrors: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await c.close();
    if (good) return JSON.parse(fs.readFileSync(STATE, 'utf8'));
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await chromium.newContext({ ignoreHTTPSErrors: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  return JSON.parse(fs.readFileSync(STATE, 'utf8'));
}



const STAIR = path.resolve(REPO, '../repos/addons/examples/stair');
const files = Object.fromEntries(['addon.json', 'main.js', 'build.js', 'lang/en.json'].map((f) => [f, fs.readFileSync(path.join(STAIR, f), 'utf8')]));
const manifest = JSON.parse(files['addon.json']);
const browser = await pw.chromium.launch({ executablePath: chromeExe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ storageState: await storage(browser), viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: true, acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
page.on('dialog', (d) => d.accept());
await page.addInitScript(() => { try { localStorage.setItem('cc-addons-dev', '1'); delete window.showSaveFilePicker; delete window.showOpenFilePicker; } catch {} });
const ready = async () => { await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.view?.renderer && window.ccAddons, null, { timeout: 60000 }); };
const msg = () => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const state = () => page.evaluate(() => { const m = window.modelcraft.model; return [...m.defs.values()].filter((d) => d.made).map((d) => { const b = m.bbox(d); return { id: d.id, steps: d.made.inputs.steps, h: b.max[2] - b.min[2], faces: d.faces.size }; }); });
const insts = () => page.evaluate(() => [...window.modelcraft.model.root.insts].map(([id, i]) => ({ id, def: i.def })));
const info = () => page.evaluate(() => (document.querySelector('[data-info]')?.innerText || ''));
await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' }); await ready();
const inst = await page.evaluate((p) => window.ccAddons.installPackage(p), { manifest, files });
ok(inst.ok, 'sample add-on installed', JSON.stringify(inst));
await page.reload({ waitUntil: 'load' }); await ready();
await page.waitForFunction((id) => window.ccAddons.list().some((a) => a.id === id && a.state === 'active'), manifest.id, { timeout: 30000 });
const btn = page.locator(`[data-addon-tool="${manifest.id}:stair"]`);
await btn.waitFor({ state: 'attached' });
await page.screenshot({ path: path.join(OUT, '0-loaded.png') });
ok(await btn.isVisible(), 'the Stair button is on the toolbar');
// 1. place
await btn.click();
await page.waitForFunction(() => /Click where Stair goes/.test(document.body.innerText), null, { timeout: 20000 });
const box = await page.locator('[data-over]').boundingBox();
await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.6);
await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.6);
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
ok((await insts()).length === 1, 'a stair is placed', await msg());
await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
await page.waitForSelector('[data-kind-box] #mc-kind-steps');
const t1 = await info();
ok(/Rise/.test(t1) && /Run/.test(t1) && /Width/.test(t1) && /Steps/.test(t1), 'Entity info shows rise, run, width, steps');
let s = (await state())[0];
ok(s.steps === 10 && Math.abs(s.h - 1.75) < 1e-9, '10 steps, 1.75 m high', JSON.stringify(s));
await page.screenshot({ path: path.join(OUT, '1-placed.png') });
// 2. change and undo
const setSteps = async (v) => { const f = page.locator('#mc-kind-steps'); await f.fill(String(v)); await f.press('Enter'); await page.waitForFunction((v) => [...window.modelcraft.model.defs.values()].some((d) => d.made?.inputs.steps === v), v); await page.waitForTimeout(300); };
await setSteps(12);
s = (await state())[0];
ok(s.steps === 12 && Math.abs(s.h - 2.1) < 1e-9, '12 steps rebuilt in place', JSON.stringify(s));
await page.screenshot({ path: path.join(OUT, '2-twelve.png') });
await page.locator('[data-over]').focus();
await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
s = (await state())[0];
ok(s.steps === 10 && Math.abs(s.h - 1.75) < 1e-9, 'Undo brings 10 back', JSON.stringify(s));
ok(await page.locator('#mc-kind-steps').inputValue() === '10', 'the field reads 10');
// a refused value
await page.locator('#mc-kind-steps').fill('99'); await page.locator('#mc-kind-steps').press('Enter'); await page.waitForTimeout(300);
ok(/cannot be more than 40/.test(await msg()) && (await state())[0].steps === 10, 'a value over the limit is refused with a reason', await msg());
// 3. Mirror modifier
const addSel = page.locator('[data-info] select').filter({ has: page.locator('option', { hasText: 'Add a modifier' }) }).first();
await addSel.selectOption('mirror');
await page.waitForTimeout(600);
const stacked = await page.evaluate(() => { const m = window.modelcraft.model, i = [...m.root.insts.values()][0], d = m.def(i.def); return d.mods && { src: d.mods.src, n: d.insts.size }; });
ok(stacked && stacked.n === 2, 'Mirror added', JSON.stringify(stacked));
await page.waitForSelector('#mc-kind-steps');
await setSteps(6);
const after = await page.evaluate(() => { const m = window.modelcraft.model, i = [...m.root.insts.values()][0], b = m.bbox(m.def(i.def)); return { h: b.max[2] - b.min[2], x0: b.min[0], x1: b.max[0] }; });
ok(Math.abs(after.h - 1.05) < 1e-9 && Math.abs(after.x0 + after.x1) < 1e-9, 'under Mirror, still changed by its inputs; both halves follow', JSON.stringify(after));
await page.screenshot({ path: path.join(OUT, '3-mirrored.png') });
// 4. save, remove the add-on, reopen
let saved = path.join(OUT, 'stair.modelcraft');
await page.locator('[data-over]').focus();
const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await page.keyboard.press('Control+s');
await page.waitForTimeout(1000);
const dlg = page.locator('dialog[open] button[type="submit"]').first();
if (await dlg.count()) await dlg.click();
const got = await dl;
if (got) { await got.saveAs(saved); console.log('  saved by download: ' + got.suggestedFilename()); }
else { fs.writeFileSync(saved, JSON.stringify(await page.evaluate(() => window.modelcraft.file()))); console.log('  NOTE: no download from Save; wrote the file from the model: ' + await msg()); }
await page.evaluate((id) => window.ccAddons.uninstall(id), manifest.id);
await page.evaluate(() => window.modelcraft.model.dirty = false);
await page.reload({ waitUntil: 'load' }); await ready();
await page.waitForTimeout(1500);
ok(await page.locator(`[data-addon-tool="${manifest.id}:stair"]`).count() === 0, 'the add-on is gone');
await page.setInputFiles('[data-file-open]', saved);
await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.made));
await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
await page.waitForSelector('[data-kind-missing]');
s = (await state())[0];
ok(s.steps === 6 && s.faces > 0, 'the stair shows with its values', JSON.stringify(s));
ok(/Stair sample/.test(await page.locator('[data-kind-missing]').innerText()) && await page.locator('#mc-kind-steps').count() === 0, 'Entity info names the add-on; no fields to change', await page.locator('[data-kind-missing]').innerText());
await page.screenshot({ path: path.join(OUT, '4-without.png') });
// the export button of the app itself, without the add-on
for (const fmt of ['obj', 'stl']) {
  const d = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await page.evaluate((f) => document.querySelector(`[data-export="${f}"]`)?.click(), fmt);
  await page.waitForTimeout(500);
  const ask = page.locator('dialog[open] button[type="submit"]').first();
  if (await ask.count()) await ask.click();
  const file = await d;
  const out = path.join(OUT, 'stair.' + fmt);
  if (file) await file.saveAs(out);
  ok(!!file && fs.statSync(out).size > 200, 'export ' + fmt.toUpperCase() + ' works without the add-on', file ? file.suggestedFilename() + ', ' + fs.statSync(out).size + ' bytes' : await msg());
}
// a second add-on: curve and face inputs picked in the model, a choice and a tick, and a build that never ends (stopped, old shape kept)
const probe = {
  'addon.json': JSON.stringify({ id: 'com.example.probe', name: 'Probe', version: '0.1.0', apps: ['modelcraft'], api: '1.4', license: 'Apache-2.0', entry: './main.js', permissions: ['components', 'toolbar'] }),
  'main.js': `export function activate(api) { api.components.addKind({ id: 'post', name: 'Post', module: 'build.js', inputs: [
    { key: 'base', label: 'Base', type: 'face' }, { key: 'path', label: 'Path', type: 'curve' },
    { key: 'top', label: 'Top', type: 'choice', options: ['flat', 'tall'], default: 'flat' }, { key: 'hang', label: 'Never end', type: 'bool', default: false }] }); }`,
  'build.js': `export function build(i) { if (i.hang) for (;;) {} const h = i.top === 'tall' ? 2000 : 1000;
    const pts = i.base ? i.base.pts.map((p) => [p[0], p[1]]) : [[0, 0], [100, 0], [100, 100], [0, 100]];
    return { prism: { pts, z0: 0, z1: h + (i.path ? i.path.pts.length : 0) } }; }`,
};
await page.evaluate((p) => window.ccAddons.installPackage(p), { manifest: JSON.parse(probe['addon.json']), files: probe });
await page.evaluate(() => window.modelcraft.model.dirty = false);
await page.reload({ waitUntil: 'load' }); await ready();
await page.waitForFunction(() => window.ccAddons.list().some((a) => a.id === 'com.example.probe' && a.state === 'active'), null, { timeout: 30000 });
await page.locator('[data-addon-tool="com.example.probe:post"]').click();
await page.waitForFunction(() => /Click where Post goes/.test(document.body.innerText));
await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.75);
await page.waitForTimeout(300); await page.keyboard.press('Escape');
const post = () => page.evaluate(() => { const m = window.modelcraft.model, d = [...m.defs.values()].find((x) => x.made?.kind === 'post'); const b = m.bbox(d); return { base: d.made.inputs.base, top: d.made.inputs.top, hang: d.made.inputs.hang, size: [0, 1, 2].map((q) => b.max[q] - b.min[q]) }; });
const select = () => page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); });
await select(); await page.waitForSelector('#mc-kind-top');
await page.locator('#mc-kind-top').selectOption('tall');
await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.inputs.top === 'tall'));
ok(Math.abs((await post()).size[2] - 2) < 1e-9, 'a choice rebuilds it', JSON.stringify(await post()));
await select(); await page.waitForSelector('#mc-kind-hang');
const t0 = Date.now();
await page.locator('#mc-kind-hang').check();
await page.waitForSelector('[data-kind-error]', { timeout: 20000 });
const took = (Date.now() - t0) / 1000;
ok(/longer than 5 seconds/.test(await page.locator('[data-kind-error]').innerText()) && (await post()).hang === false && took < 9, 'a build that never ends is stopped, the old shape stays', took.toFixed(1) + ' s: ' + await page.locator('[data-kind-error]').innerText());
await page.screenshot({ path: path.join(OUT, '5-stopped.png') });
// curve and face: picked in the model with a real click, then taken from the selection when the kind is placed
await page.evaluate(async () => {
  const M = await import(performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/modelcraft\/[^?]*\/?model\.js/.test(n) || /\/model\.js($|\?)/.test(n))), mc = window.modelcraft;
  mc.model.change('face', (m) => { const P = [[-3, -3, 0], [-1, -3, 0], [-1, -1, 0], [-3, -1, 0]]; for (let i = 0; i < 4; i++) M.addEdge(m.root, P[i], P[(i + 1) % 4]); M.addEdge(m.root, [-4, 0.5, 0], [-3, 0.5, 0]); M.addEdge(m.root, [-3, 0.5, 0], [-2.5, 1.2, 0]); });
  mc.cam.standard('top', { min: [-4, -4, 0], max: [2, 2, 2] }); mc.host.setSel([]); mc.view.invalidate();
});
await page.waitForTimeout(800);
const at = async (p) => { const o = await page.locator('[data-over]').boundingBox(); const q = await page.evaluate((p) => window.modelcraft.cam.project(p), p); return [o.x + q[0], o.y + q[1]]; };
const faces = await page.evaluate(() => window.modelcraft.model.root.faces.size);
ok(faces === 1, 'a loose square face in the model', String(faces));
const pick = async (input, p, want) => {
  await select(); await page.waitForSelector('#mc-kind-' + input);
  await page.locator('#mc-kind-' + input).click();
  await page.waitForTimeout(300);
  const [x, y] = await at(p);
  await page.mouse.move(x, y); await page.mouse.click(x, y);
  await page.waitForFunction(([k, n]) => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'post' && d.made.inputs[k]?.pts.length === n), [input, want], { timeout: 10000 }).catch(() => {});
};
await pick('base', [-2.4, -2.4, 0], 4);
let q = await post();
ok(q.base?.pts.length === 4 && Math.abs(q.size[0] - 2) < 1e-9 && Math.abs(q.size[1] - 2) < 1e-9, 'Pick: a clicked face becomes the input', JSON.stringify(q) + ' ' + await msg());
await pick('path', [-3.5, 0.5, 0], 3);
const path5 = await page.evaluate(() => [...window.modelcraft.model.defs.values()].find((d) => d.made?.kind === 'post').made.inputs.path);
ok(path5?.pts.length === 3 && !path5.closed, 'Pick: a clicked edge takes the line of edges it is in', JSON.stringify(path5) + ' ' + await msg());
await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'f', id: [...mc.model.root.faces.keys()][0] }]); });
const n0 = (await insts()).length;
await page.locator('[data-addon-tool="com.example.probe:post"]').click();
await page.waitForFunction((n) => window.modelcraft.model.root.insts.size > n, n0, { timeout: 15000 });
const placed = await page.evaluate(() => { const m = window.modelcraft.model, i = [...m.root.insts.values()].at(-1), b = m.bbox(m.def(i.def), i.m); return { min: b.min, max: b.max }; });
ok(Math.abs(placed.min[0] + 3) < 1e-9 && Math.abs(placed.min[1] + 3) < 1e-9 && Math.abs(placed.max[0] + 1) < 1e-9, 'placing with a face selected stands on that face', JSON.stringify(placed));
await page.screenshot({ path: path.join(OUT, '6-face.png') });
ok(errs.length === 0, 'no console errors', errs.slice(0, 4).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

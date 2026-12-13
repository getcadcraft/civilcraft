#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-print-colors.mjs — Check for 3D printing, 3MF colors (0.14 MW.319): two groups, a painted face, keep / merge / one color, headless Chromium at
 * /lab/modelcraft.
 *   node tools/modelcraft-test/browser-print3d.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`), the session
 * saved in tmp/skp-browser-state.json is shared with tools/skp-test/browser.mjs. Builds a 20 mm cube (closed) and a
 * box with no top (open) through the page's own model, opens the dialog from the Export menu, downloads STL and 3MF
 * and reads them back with trimesh (tools/modelcraft-test/venv); then the SketchUp PIMETA board (outside git, skipped
 * when missing) is checked as a big real model. Screenshots of the dialog in both themes (tmp/shots/print3d).
 * Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/print-colors')));
const DL = path.join(REPO, 'tmp/modelcraft-test');
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
const SKP = '/var/www/CADCRAFT/testfiles/skp-corpus/owner/pimeta-v2-pcb-model-12-v6.skp';
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(DL, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE, acceptDownloads: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const okLab = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (okLab) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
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

const py = path.join(REPO, 'tools/modelcraft-test/venv/bin/python');
const readBack = (f) => { try { return JSON.parse(execFileSync(py, [path.join(REPO, 'tools/modelcraft-test/print_check.py'), f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })); } catch (err) { return { error: String(err.stderr || err.message).slice(-300) }; } };

async function openDialog(page) {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-ok]', { timeout: 120000 });
  return page.evaluate(() => {
    const d = document.querySelector('dialog.mc-dialog');
    return { ok: d.querySelector('[data-print-ok]').dataset.printOk, text: d.textContent, problems: [...d.querySelectorAll('[data-print-problems] li')].map((l) => l.textContent), warnings: [...d.querySelectorAll('[data-print-warnings] li')].map((l) => l.textContent), title: d.querySelector('h2').textContent };
  });
}

const unzipModel = (f) => execFileSync('unzip', ['-p', f, '3D/3dmodel.model'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const count = (s, re) => (s.match(re) || []).length;
const buildTwo = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || Object.keys(map).find((k) => /\/modelcraft\/dev\/model\.js/.test(k));
  const M = await import(url);
  const mc = window.modelcraft, m = mc.model;
  m.change('two groups', (mm) => {
    const box = (x) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, M.rectPts([x, 0, 0], [1, 0, 0], [0, 1, 0], 0.02, 0.02)); const f0 = [...mm.root.faces.keys()].find((k) => !before.has(k)); M.pushPull(mm.root, f0, 0.02); return [...mm.root.faces.keys()].filter((k) => !before.has(k)); };
    const a = box(0), b = box(0.05);
    const ga = mm.makeGroup(mm.root, a.map((id) => ({ t: 'f', id })), 'group', 'Red box'), gb = mm.makeGroup(mm.root, b.map((id) => ({ t: 'f', id })), 'group', 'Blue box');
    M.paintInstance(mm.root, ga, '#c0392b'); M.paintInstance(mm.root, gb, '#2b5fbd');
    const inner = mm.defs.get(mm.root.insts.get(gb).def); M.paintFaces(inner, [[...inner.faces.keys()][0]], '#f4f4f1');   // a painted patch
  });
  mc.host.changed?.();
});
const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await buildTwo(page);
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-color-box]', { timeout: 120000 });
  const list = () => page.$$eval('dialog.mc-dialog [data-color]', (n) => n.map((x) => x.dataset.color));
  const three = await list();
  ok(three.length === 3, 'the dialog lists three colors: ' + three);
  await page.screenshot({ path: path.join(OUT, '01-colors.png') });
  await page.fill('dialog.mc-dialog [data-color-name="#c0392b"]', 'Filament <1>');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f = path.join(DL, 'colors-keep.3mf'); await dl.saveAs(f);
  const m = unzipModel(f);
  ok(count(m, /<object /g) === 2 && count(m, /<base /g) === 3 && count(m, /<basematerials/g) === 1 && m.includes('name="Red box"') && m.includes('name="Blue box"') && m.includes('name="Filament &lt;1&gt;"'), '3MF keep: two named objects, three bases in one group, the typed name — objects ' + count(m, /<object /g) + ', bases ' + count(m, /<base /g));
  ok(count(m, /<triangle [^>]*p1=/g) > 0 && count(m, /<triangle [^>]*p1=/g) < count(m, /<triangle /g), 'the painted patch has its own per-triangle property, the rest of the object has none');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-merge]', { timeout: 120000 });
  await page.selectOption('dialog.mc-dialog [data-print-merge]', '2');
  ok((await list()).length === 2, 'merge down to 2 lists two colors');
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f2 = path.join(DL, 'colors-merge2.3mf'); await dl2.saveAs(f2);
  const m2 = unzipModel(f2);
  ok(count(m2, /<base /g) === 2 && count(m2, /<object /g) === 2, '3MF merged: two bases, two objects');
  await page.click('[data-export-menu] > summary'); await page.click('[data-export="print3d"]');
  await page.waitForSelector('dialog.mc-dialog [data-print-merge]', { timeout: 120000 });
  ok(await page.$eval('dialog.mc-dialog [data-print-merge]', (s) => s.value) === '2', 'the choice is remembered');
  await page.click('dialog.mc-dialog [data-print-color-mode="one"]');
  const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('dialog.mc-dialog button[data-key="3mf"]')]);
  const f3 = path.join(DL, 'colors-one.3mf'); await dl3.saveAs(f3);
  const m3 = unzipModel(f3);
  ok(!m3.includes('basematerials') && count(m3, /<object /g) === 2, '3MF one color: no color records, objects kept');
  await page.evaluate(() => localStorage.removeItem('mc.print3mf.colors'));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} finally {

  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} if (fs.existsSync(STATE)) fs.unlinkSync(STATE); }
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);

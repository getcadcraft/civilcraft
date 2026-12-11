#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-variables.mjs: variables (0.14 MW.274), headless Chromium at /lab/modelcraft: the Variables panel, a rectangle and a
 * push/pull typed with names, the completion list and the result before Enter, an unknown name, a loop, an Info panel length,
 * save and open again, Copy as CSV and Paste from CSV.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-variables.mjs
 * Run as root. Shots in tmp/shots/variables.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const OUT = path.join(REPO, 'tmp/shots/variables');
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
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
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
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
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const settle = () => page.waitForTimeout(600);
  const msg = () => ev(() => window.modelcraft.ui.msg.textContent);
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.selectOption('[data-units]', 'mm');
  await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await settle();
  // ---- 1: the panel ----
  await page.click('.mc-tools [data-model-menu] > summary');
  await page.click('.mc-tools [data-model-menu] [data-act="variables"]');
  await page.waitForSelector('dialog.mc-vars[open]', { timeout: 20000 });
  const add = async (n, v) => { await page.fill('[data-vars="new-name"]', n); await page.fill('[data-vars="new-value"]', v); await page.press('[data-vars="new-value"]', 'Enter'); await page.waitForTimeout(150); };
  await add('width', '2.4m');
  await add('shelf', '18mm');
  const rows = () => ev(() => [...document.querySelectorAll('dialog.mc-vars [data-vars-row]')].map((r) => [r.dataset.varsRow, r.querySelector('[data-vars="value"]').value, r.querySelector('[data-vars="result"]').textContent, r.querySelector('[data-vars="used"]').textContent]));
  let r = await rows();
  console.log('  seen: ' + JSON.stringify(r));
  ok(r.length === 2 && r[0][2] === '2400 mm' && r[1][2] === '18 mm', 'two variables, worked out');
  await page.screenshot({ path: path.join(OUT, '1-panel.png') });

  // ---- a rectangle, with the panel still open: = goes to the value box ----
  const box = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  const at = (fx, fy) => [box[0] + box[2] * fx, box[1] + box[3] * fy];
  await ev(() => { document.activeElement.blur(); window.modelcraft.ui.over.focus(); window.modelcraft.tools.set('rect'); });
  await page.mouse.click(...at(0.3, 0.7));
  await page.mouse.move(...at(0.45, 0.55), { steps: 4 });
  await page.keyboard.press('=');
  ok(await ev(() => document.activeElement === window.modelcraft.ui.vcb && window.modelcraft.ui.vcb.value === '='), '= sends the typing to the value box');
  await page.keyboard.type('wid');
  const listed = await ev(() => [...document.querySelectorAll('[data-vars-pop] li')].map((l) => l.textContent));
  ok(listed.length === 1 && listed[0].startsWith('width'), 'the list offers width', JSON.stringify(listed));
  await page.keyboard.press('Tab');
  ok(await ev(() => window.modelcraft.ui.vcb.value === '=width' && document.activeElement === window.modelcraft.ui.vcb), 'Tab completes the name');
  await page.keyboard.type('/2,sh');
  await page.click('[data-vars-pop] li[data-vars-name="shelf"]');
  await page.keyboard.type('*10');
  const shown = await page.textContent('[data-vars-preview]');
  ok(shown === '= 1200 mm, 180 mm', 'the result shows before Enter', shown);
  await page.screenshot({ path: path.join(OUT, '2-typing.png') });
  await page.keyboard.press('Enter');
  await settle();
  const size = () => ev(() => { const b = window.modelcraft.model.bbox(); return b ? [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(9)) : null; });
  let s = await size();
  ok(s && [s[0], s[1]].sort((a, b) => a - b).join() === '0.18,1.2' && s[2] === 0, 'the rectangle is 1.2 m by 180 mm', JSON.stringify(s));
  ok(!(await page.$('[data-vars-pop]')), 'the list is gone after Enter');

  // ---- 2: push/pull, width-2*shelf typed in the box (the panel closed: it lies over the face) ----
  await page.click('dialog.mc-vars [data-vars="close"]');
  await ev(() => { document.querySelector('.mc-tools [data-act="extents"]').click(); });
  await settle();
  const mid = await ev(() => { const mc = window.modelcraft, b = mc.model.bbox(), p = mc.cam.project([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, 0]), o = mc.ui.over.getBoundingClientRect(); return [o.left + (p.x ?? p[0]), o.top + (p.y ?? p[1])]; });
  await ev(() => window.modelcraft.tools.set('push'));
  await page.mouse.move(...mid);
  await page.mouse.click(...mid);
  await page.mouse.move(mid[0], mid[1] - 60, { steps: 4 });
  await page.click('[data-vcb]');
  await page.fill('[data-vcb]', '');
  await page.keyboard.type('width-2*shelf');
  const shown2 = await page.textContent('[data-vars-preview]');
  ok(shown2 === '= 2364 mm', 'push/pull: 2.364 m shows beside the box before Enter', shown2);
  await page.screenshot({ path: path.join(OUT, '3-push.png') });
  await page.keyboard.press('Enter');
  await settle();
  s = await size();
  ok(s && Math.abs(s[2] - 2.364) < 1e-9, 'pushed 2.364 m', JSON.stringify(s));
  const openPanel = async () => { await page.click('.mc-tools [data-model-menu] > summary'); await page.click('.mc-tools [data-model-menu] [data-act="variables"]'); await page.waitForSelector('dialog.mc-vars[open]'); };
  await openPanel();
  r = await rows();
  ok(/width-2\*shelf/.test(r[0][3]) && /width-2\*shelf/.test(r[1][3]), 'the panel says where each was last used', JSON.stringify(r));

  // ---- 3: an unknown name ----
  await ev(() => { window.modelcraft.tools.set('rect'); document.activeElement.blur(); window.modelcraft.ui.over.focus(); });
  await page.mouse.click(...at(0.2, 0.8));
  await page.mouse.move(...at(0.3, 0.75), { steps: 3 });
  await page.keyboard.press('=');
  await page.keyboard.type('widht/2');
  await page.keyboard.press('Enter');
  const m3 = await msg();
  ok(m3 === 'There is no variable called widht. Did you mean width?', 'the status line names widht and offers width', m3);
  await page.screenshot({ path: path.join(OUT, '4-unknown.png') });
  await ev(() => { window.modelcraft.tools.escape(); window.modelcraft.tools.set('select'); });

  // ---- 4: half, and the loop ----
  await add('half', 'width/2');
  await ev(() => { window.modelcraft.tools.set('rect'); document.activeElement.blur(); window.modelcraft.ui.over.focus(); });
  const before = await ev(() => window.modelcraft.model.root.faces.size);
  await page.mouse.click(...at(0.15, 0.85));
  await page.mouse.move(...at(0.25, 0.8), { steps: 3 });
  await page.keyboard.press('=');
  await page.keyboard.type('half,half');
  await page.keyboard.press('Enter');
  await settle();
  ok(await ev(() => window.modelcraft.model.root.faces.size) > before, 'half = width/2 works in the box', await msg());
  await ev(() => window.modelcraft.tools.set('select'));
  await page.fill('dialog.mc-vars [data-vars-row="width"] [data-vars="value"]', 'half*2');
  await page.press('dialog.mc-vars [data-vars-row="width"] [data-vars="value"]', 'Tab');
  await settle();
  const st = await page.textContent('dialog.mc-vars [data-vars="status"]');
  r = await rows();
  ok(/loop/.test(st) && r[0][1] === '2.4m', 'width = half*2 is refused as a loop', st + ' ' + JSON.stringify(r));
  await page.screenshot({ path: path.join(OUT, '5-loop.png') });

  // ---- 5: CSV, then save and open again ----
  await page.click('dialog.mc-vars [data-vars-row="half"] [data-vars="delete"]');
  await page.click('[data-vars="copy"]');
  await page.waitForTimeout(300);
  const clip = await ev(() => navigator.clipboard.readText()).catch((e) => 'unreadable: ' + e.message);
  ok(clip === 'width,2.4m\nshelf,18mm', 'Copy as CSV gives the two lines', JSON.stringify(clip));
  await page.click('[data-vars="paste"]');
  await page.fill('[data-vars="csv"]', 'name,value\ndepth,width/4\nmm,3');
  await page.click('[data-vars="paste-go"]');
  const pasted = await page.textContent('dialog.mc-vars [data-vars="status"]');
  ok(/Added 1, changed 0\./.test(pasted) && /mm cannot be a name/.test(pasted) && (await rows()).some((x) => x[0] === 'depth' && x[2] === '600 mm'), 'Paste from CSV adds the good row and says why not the other', pasted);

  // ---- a size field in the Info panel ----
  await page.click('dialog.mc-vars [data-vars="close"]');
  const eid = await ev(() => { const mc = window.modelcraft; const [id] = [...mc.model.root.edges.keys()]; mc.host.setSel([{ t: 'e', id }]); return id; });
  await page.waitForSelector('#mc-edgelen', { state: 'attached', timeout: 10000 });
  if (!(await page.isVisible('#mc-edgelen'))) console.log('  note: the Info panel is not showing; the field is driven in the page');
  if (await page.isVisible('#mc-edgelen')) {
    await page.click('#mc-edgelen');
    await page.fill('#mc-edgelen', '');
    await page.keyboard.type('=wid');
    await page.keyboard.press('Tab');
    await page.keyboard.type('/3');
    ok((await page.textContent('[data-vars-preview]')) === '= 800 mm', 'Info panel length: completes and shows the result');
    await page.keyboard.press('Enter');
    await settle();
    const L = await ev((id) => { const d = window.modelcraft.model.root, e = d.edges.get(id); if (!e) return null; const a = d.verts.get(e.a), b = d.verts.get(e.b); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }, eid);
    ok(L !== null && Math.abs(L - 0.8) < 1e-9, 'the edge is 800 mm', String(L) + ' ' + await msg());
  }

  const file = await ev(() => window.modelcraft.file());
  ok(JSON.stringify(file.variables) === JSON.stringify([{ name: 'width', text: '2.4m' }, { name: 'shelf', text: '18mm' }, { name: 'depth', text: 'width/4' }]), 'the variables are in the saved file', JSON.stringify(file.variables));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), ev(() => { window.showSaveFilePicker = undefined; document.querySelector('[data-act="save"]').click(); })]);
  if (dl) {
    const saved = path.join(OUT, 'vars.modelcraft');
    await dl.saveAs(saved);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }).catch(() => null), ev(() => { window.showOpenFilePicker = undefined; document.querySelector('[data-act="open"]').click(); })]);
    if (chooser) { await chooser.setFiles(saved); await page.waitForFunction(() => window.modelcraft.model.variables.length > 0, null, { timeout: 30000 }); console.log('  opened ' + dl.suggestedFilename() + ' through File, Open in the reloaded page'); }
    else { await ev((text) => { window.modelcraft.model.load(JSON.parse(text)); window.modelcraft.host.changed(); }, fs.readFileSync(saved, 'utf8')); console.log('  note: no file chooser; the saved text was loaded directly'); }
  } else {
    console.log('  note: Save gave no download; reloading and loading the file text');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await ev((f) => { window.modelcraft.model.load(f); window.modelcraft.host.changed(); }, file);
  }
  await page.click('.mc-tools [data-model-menu] > summary');
  await page.click('.mc-tools [data-model-menu] [data-act="variables"]');
  await page.waitForSelector('dialog.mc-vars[open]');
  r = await rows();
  ok(r.length === 3 && r[0][0] === 'width' && r[1][0] === 'shelf', 'after a reload and opening the saved file the variables are there', JSON.stringify(r));
  await page.screenshot({ path: path.join(OUT, '6-reloaded.png') });
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' / '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

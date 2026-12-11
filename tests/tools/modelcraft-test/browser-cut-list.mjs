#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cut-list.mjs: the Cut list (0.14 MW.247), headless Chromium at /lab/modelcraft: the Model menu, the lines and
 * board feet, a turned board, a sheet, a click on a line, Save CSV, Copy, prices, millimeters, the text in the model.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-cut-list.mjs
 * Run as root. Shots in tmp/shots/cut-list.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const OUT = path.join(REPO, 'tmp/shots/cut-list');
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
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
  const settle = () => page.waitForTimeout(700);
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.selectOption('[data-units]', 'in');   // the status bar's units list
  // the groups: a 1.5 x 3.5 x 96 in board, three copies of it, a 0.75 x 5.5 x 48 in one (inches)
  const ids = await ev(async () => {
    window.ccInput.setStyle('modelcraft');
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    const M = window.__M = await load('model\\.js');
    window.__V = await load('vec\\.js');
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    const mc = window.modelcraft, IN = 0.0254;
    window.__box = (a, b, c, x) => mc.model.change('box', (m) => {
      const f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys()), i0 = new Set(m.root.insts.keys());
      M.addPolygon(m.root, [[x, 0, 0], [x + a * IN, 0, 0], [x + a * IN, b * IN, 0], [x, b * IN, 0]], [0, 0, 1]);
      M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), c * IN);
      m.makeGroup(m.root, [...m.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
      return [...m.root.insts.keys()].find((k) => !i0.has(k));
    });
    const first = window.__box(1.5, 3.5, 96, 0);
    const four = [first];
    for (let k = 1; k <= 3; k++) mc.model.change('copy', (m) => { const i = m.root.insts.get(first), before = new Set(m.root.insts.keys()); m.place(m.root, i.def, window.__V.mmul(window.__V.translation([k * 0.2, 0, 0]), i.m)); four.push([...m.root.insts.keys()].find((x) => !before.has(x))); });
    const six = window.__box(0.75, 5.5, 48, 1.2);
    mc.afterHistory(); mc.host.setSel([]);
    document.querySelector('.mc-tools [data-act="extents"]').click();
    return { four, six };
  });
  await settle();

  // ---- 1: the menu, the list ----
  await page.click('.mc-tools [data-model-menu] > summary');
  await page.click('.mc-tools [data-model-menu] [data-act="cut-list"]');
  await page.waitForSelector('dialog.mc-cutl[open] [data-cutl="boards"]', { timeout: 20000 });
  const rows = () => ev(() => [...document.querySelectorAll('dialog.mc-cutl [data-cutl="boards"] tbody tr')].map((r) => [...r.cells].map((c) => c.textContent)));
  const total = () => ev(() => [...document.querySelectorAll('dialog.mc-cutl [data-cutl-total="all"] td')].map((c) => c.textContent));
  let r = await rows();
  console.log('  seen: ' + JSON.stringify(r) + ' total ' + JSON.stringify(await total()));
  ok(r.length === 2, 'two board lines');
  const two = r.find((x) => x[0].startsWith('2x4')), one = r.find((x) => x[0].startsWith('1x6'));
  ok(two && two[1] === '4' && two[2] === '96"' && two[3] === '21.33', '2x4, 4, 96", 21.33 board feet', JSON.stringify(two));
  ok(one && one[1] === '1' && one[2] === '48"' && one[3] === '2.00', '1x6, 1, 48", 2.00 board feet', JSON.stringify(one));
  ok((await total())[2] === '23.33', 'total 23.33 board feet');
  ok(/nominal size/.test(await page.textContent('[data-cutl-note="basis"]')), 'the note says named lumber counts by nominal size');
  await page.screenshot({ path: path.join(OUT, '1-list.png') });

  // ---- 2: one 2x4 turned by 37 degrees ----
  await ev((id) => { const mc = window.modelcraft; mc.model.change('turn', (m) => { const i = m.root.insts.get(id); i.m = window.__V.mmul(window.__V.rotation([0, 0, 1], 37 * Math.PI / 180), i.m); }); mc.afterHistory(); }, ids.four[2]);
  await settle();
  r = await rows();
  ok(r.length === 2 && r.find((x) => x[0].startsWith('2x4'))?.[1] === '4', 'turned 37 degrees: still one line of 4', JSON.stringify(r));

  // ---- 4: click the line, save the CSV ----
  await page.click('dialog.mc-cutl [data-cutl="boards"] tbody tr:has-text("2x4")');
  await frame();
  const sel = await ev(() => window.modelcraft.host.sel.map((s) => s.t + s.id).sort());
  ok(JSON.stringify(sel) === JSON.stringify(ids.four.map((i) => 'i' + i).sort()), 'click on the 2x4 line selects the four parts', JSON.stringify(sel));
  await settle();
  ok((await total())[1] === '5', 'the list still covers the whole model after the click');
  await page.screenshot({ path: path.join(OUT, '2-selected.png') });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('[data-cutl="csv"]')]);
  const file = path.join(OUT, 'cut-list.csv');
  await dl.saveAs(file);
  const csv = fs.readFileSync(file, 'utf8');
  console.log('  CSV ' + dl.suggestedFilename() + ':\n' + csv.replace(/^﻿/, '').replace(/\r/g, '').replace(/^/gm, '    | '));
  ok(/^2x4,,[^,]*,4,.*,21\.33,nominal size\r$/m.test(csv) && /^1x6,,[^,]*,1,.*,2,nominal size\r$/m.test(csv) && /^Total,5,23\.33,/m.test(csv), 'the file holds the lines and the totals');
  await page.click('[data-cutl="copy"]');
  await page.waitForTimeout(300);
  const clip = await ev(() => navigator.clipboard.readText()).catch((e) => 'unreadable: ' + e.message);
  ok(/2x4\t\t/.test(clip) && /23\.33/.test(clip), 'Copy puts tabbed rows on the clipboard', clip.slice(0, 200));

  // ---- price, waste, stock ----
  await page.fill('[data-cutl="waste"]', '10'); await page.press('[data-cutl="waste"]', 'Tab');
  await page.fill('[data-cutl="price"]', '1.5'); await page.press('[data-cutl="price"]', 'Tab');
  await frame();
  ok((await total())[3] === '25.67' && (await total())[5] === '38.50', 'waste 10 % and 1.50 a board foot: 25.67 and 38.50', JSON.stringify(await total()));
  const buy = await page.textContent('[data-cutl="buy"]');
  ok(/4 × 2x4, 96" long/.test(buy) && /1 × 1x6, 96" long/.test(buy), 'to buy: four 2x4 and one 1x6 at 8 feet', buy);
  ok(await ev(() => window.modelcraft.file().addons?.cutlist?.settings?.waste === '10'), 'the settings are in the file');
  ok(await ev(() => !window.modelcraft.file().usesAddons), 'and no add-on is recorded for them');

  // ---- 3: a panel of 0.75 x 24 x 48 ----
  await ev(() => { window.__box(0.75, 24, 48, 2); window.modelcraft.afterHistory(); });
  await settle();
  const sheets = await ev(() => [...document.querySelectorAll('dialog.mc-cutl [data-cutl="sheets"] tbody tr')].map((x) => [...x.cells].map((c) => c.textContent)));
  ok(sheets.length === 1 && sheets[0][1] === '1' && sheets[0][2] === '8', 'sheet goods: 1 panel, 8 sq ft', JSON.stringify(sheets));
  ok((await rows()).length === 2, 'and the boards are as before');
  await page.screenshot({ path: path.join(OUT, '3-sheet.png') });

  // ---- 5: millimeters ----
  await page.selectOption('[data-units]', 'mm');
  await settle();
  r = await rows();
  const heads = await ev(() => [...document.querySelectorAll('dialog.mc-cutl [data-cutl="boards"] th')].map((c) => c.textContent));
  console.log('  seen in mm: ' + JSON.stringify(heads) + ' ' + JSON.stringify(r));
  ok(heads[3] === 'Cubic meters' && r.every((x) => !/\dx\d/.test(x[0]) && / mm/.test(x[0])) && r.some((x) => /2438\.4 mm/.test(x[2])), 'mm: sizes in mm, cubic meters, no lumber names');
  await page.check('[data-cutl="names"]');
  await frame();
  ok((await rows()).some((x) => x[0].startsWith('2x4')), 'Lumber names ticked: 2x4 again');
  await page.screenshot({ path: path.join(OUT, '4-mm.png') });
  await page.selectOption('[data-units]', 'in');
  await settle();

  // ---- the menu-bar layouts name it too ----
  const listed = await ev(async () => { const { STYLES } = await import('/assets/apps/modelcraft/dev/input-modelcraft.js'); return ['pushpull', 'modeler'].every((k) => STYLES[k].menus.some((m) => JSON.stringify(m).includes('organize.cut-list'))); });
  ok(listed, 'Cut list is in the Tools and Object menus of the menu-bar layouts');

  // ---- selection, and the text in the model ----
  await ev((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), ids.six);
  await page.click('[data-cutl="selection"]');
  await frame();
  ok((await total())[1] === '1' && /Selection: 1 part\./.test(await page.textContent('[data-cutl="scope"]')), 'Selection lists the selected part only');
  await page.click('[data-cutl="all"]');
  await frame();
  const defs0 = await ev(() => window.modelcraft.model.defs.size), inst0 = await ev(() => window.modelcraft.model.root.insts.size);
  await page.click('[data-cutl="place"]');
  await page.waitForFunction(() => !document.querySelector('dialog.mc-cutl'), null, { timeout: 30000 });
  ok(await ev(() => window.modelcraft.model.defs.size) === defs0 + 1, 'Place in the model makes the text object');
  const box = await ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return [b.left + b.width * 0.5, b.top + b.height * 0.8]; });
  await page.mouse.move(box[0], box[1]); await page.mouse.down(); await page.mouse.up();
  await settle();
  ok(await ev(() => window.modelcraft.model.root.insts.size) === inst0 + 1, 'a click puts it in the model');
  await ev(() => document.querySelector('.mc-tools [data-act="extents"]').click());
  await settle();
  await page.screenshot({ path: path.join(OUT, '5-text.png') });
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' / '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

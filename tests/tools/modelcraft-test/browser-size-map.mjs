#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-size-map.mjs: MW.80 in headless Chromium on /lab/modelcraft, Model info > Size (the map of what makes a file big).
 *   1 the map shows, its total within 2% of the file Save writes; 2 the pictures are the largest, the component one box;
 *   3 click the component's box: 50 placements selected, Where used says 50; 4 double-click goes inside, the breadcrumb back;
 *   5 the largest list sorts, a row marks its box; 6 Purge unused and Undo; 7 keyboard; 8 a new model: nothing to show.
 *
 *   node tools/modelcraft-test/browser-size-map.mjs [--out <dir>] [--admin-down]
 * Run as root (test admin via admin.php, shared; left signed up unless --admin-down). Shots in tmp/shots/mc-size-map.
 */
/**
 * browser-071.mjs — ModelCraft 0.7.1 rows 71.1, 71.2 and 71.13 in headless Chromium on /lab/modelcraft:
 *   71.1  the Render workspace's notes sit in the side panel (never over the toolbar), the long note can be put away and
 *         stays away, and the toolbar under it takes clicks
 *   71.2  "Render in the view" prints no "null" (the region line when no region is drawn)
 *   71.13 Model info… (units, location, display, rendering, about, components, statistics, file) and Preferences…
 *         (the Settings dialog on its ModelCraft tab, with New models): edits reach the model, the about text and the
 *         rest travel in the .modelcraft file and come back on open; an old file without them opens with none.
 *
 *   node tools/modelcraft-test/browser-071.mjs [--out <dir>] [--admin-down]
 * Run as root (ModelCraft's test admin via tools/modelcraft-test/admin.php; other builders share it, so it is left
 * signed up unless --admin-down). Shots in tmp/shots/mc-size-map.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mc-size-map')));
const STATE = path.join(REPO, 'tmp/mc-size-map-browser-state.json');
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

try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  // the model: a component placed 50 times, an unused component, two big pictures on two faces (kept when a face uses them)
  const built = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const url = Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1];
    const M = await import(url);
    const mc = window.modelcraft, m = mc.model;
    const png = (n) => 'iVBORw0KGgo' + btoa(String.fromCharCode(...Array.from({ length: 300 }, (_, i) => (i * n) % 251))).repeat(Math.round(n / 400));
    const a = m.addImage({ name: 'Wall photo', mime: 'image/png', data: png(900000) });
    const b = m.addImage({ name: 'Floor photo', mime: 'image/png', data: png(500000).replace(/A/g, 'B') });
    m.change('build', (mm) => {
      M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 1));
      const f = [...mm.root.faces.keys()].pop();
      M.pushPull(mm.root, f, 1);
      const id = mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'component', 'Chair');
      const comp = mm.root.insts.get(id).def;
      for (let i = 1; i < 50; i++) mm.place(mm.root, comp, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3 * i, 5, 0, 1]);
      for (const [k, img] of [[0, a], [1, b]]) {
        M.addPolygon(mm.root, M.rectPts([0, 20 + 4 * k, 0], [1, 0, 0], [0, 1, 0], 2, 2));
        const fid = [...mm.root.faces.keys()].pop();
        mm.root.faces.get(fid).color = 'img:' + img + '|1,0,0,0,0,1,0,0|#aabbcc';
      }
      const d = mm.newDef('component', 'Spare stool');
      M.addPolygon(d, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1));
    });
    mc.afterHistory();
    return { images: m.imagesJSON().length, defs: m.defs.size, imgBytes: a.length };
  });
  ok(built.images === 2 && built.defs === 3, 'model built: two pictures in use, three definitions', JSON.stringify(built));
  await page.screenshot({ path: path.join(OUT, '00-model.png') });

  const fileSize = await page.evaluate(() => new Blob([window.modelcraft.fileText()]).size);
  await page.evaluate(() => { document.querySelector('[data-model-menu]').open = true; });
  await page.click('[data-act="model-info"]');
  await page.waitForSelector('[data-model-info][open]');
  await page.click('[data-mi-tab="size"]');
  await page.waitForSelector('[data-sz-svg]', { timeout: 30000 });
  // 1
  const tot = Number(await page.$eval('[data-sz-total]', (n) => n.dataset.szBytes));
  ok(Math.abs(tot - fileSize) / fileSize < 0.02, '1: the total is within 2% of the file Save writes', `${tot} vs ${fileSize}`);
  console.log('  info  ' + (await page.$eval('[data-sz-total]', (n) => n.textContent)));
  await page.screenshot({ path: path.join(OUT, '01-size.png') });
  ok(await page.evaluate(() => !document.querySelector('[data-model-info]').matches(':modal')), '3: the dialog is not modal on the Size tab');
  // 2
  const names = () => page.$$eval('[data-sz-box]', (ns) => ns.map((n) => ({ name: n.dataset.szName, label: n.getAttribute('aria-label'), kind: n.dataset.szKind, placed: n.dataset.szPlaced })));
  const crumbN = () => page.$$eval('[data-sz-crumb]', (ns) => ns.length);
  const top = await names();
  ok(top.length >= 3, '2: boxes at the top level', top.map((x) => x.name).join(', '));
  const rows = await page.$$eval('[data-sz-row]', (ns) => ns.map((n) => n.dataset.szRow));
  ok(/photo/.test(rows[0]) && /photo/.test(rows[1]), '2: the two pictures head the largest list', rows.slice(0, 4).join(', '));
  // 5: a click on a row marks its box (the level opens)
  await page.click('[data-sz-row]:nth-child(1)');
  ok((await crumbN()) >= 2, '5: a click on a row opens its level', String(await crumbN()));
  const mk = await page.$$eval('.mc-sz-box.is-picked', (ns) => ns.map((n) => n.dataset.szName));
  ok(mk.length === 1 && /photo/.test(mk[0]), '5: the marked box is the picture', mk.join());
  const pics = await names();
  ok(pics.length === 2 && pics.every((p) => /, \d+(\.\d)? (MB|KB), /.test(p.label)), '2: each picture is a box with name and size', pics.map((p) => p.label).join(' | '));
  await page.screenshot({ path: path.join(OUT, '02-pictures.png') });
  await page.click('[data-sz-crumb="0"]');
  // 5: sort
  await page.click('[data-sz-sort="name"]');
  const byName = await page.$$eval('[data-sz-row]', (ns) => ns.map((n) => n.dataset.szRow));
  ok(byName.join() === [...byName].sort((x, y) => x.localeCompare(y)).join(), '5: sort by name', byName.join(', '));
  await page.click('[data-sz-sort="size"]');
  const bySize = await page.$$eval('[data-sz-row]', (ns) => ns.map((n) => n.dataset.szRow));
  ok(/photo/.test(bySize[0]), '5: sort by size puts the largest first', bySize.slice(0, 3).join(', '));
  // 3: the component
  await page.click('[data-sz-row="Chair"]');
  const sel = await page.evaluate(() => window.modelcraft.host.sel.length + ':' + window.modelcraft.host.sel.every((s) => s.t === 'i'));
  ok(sel === '50:true', '3: click the component: its 50 placements are selected in the model', sel);
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await page.click('[data-sz-where]');
  const wu = await page.$eval('[data-sz-status]', (n) => n.textContent);
  ok(/50 placements selected/.test(wu) && (await page.evaluate(() => window.modelcraft.host.sel.length)) === 50, '3: Where used says 50', wu);
  ok((await page.$eval('[data-sz-placed]', (n) => n.dataset.szPlaced)) === '50', '3: the component is ONE box, marked placed 50 times', JSON.stringify((await names()).filter((x) => x.placed)));
  await page.screenshot({ path: path.join(OUT, '03-component.png') });
  // 4: double-click a box with parts; the breadcrumb back
  await page.click('[data-sz-crumb="0"]');
  const nb = (await page.$$('[data-sz-box]')).length;
  await (await page.$('[data-sz-box][data-sz-kind="image"]')).dblclick();
  await page.waitForTimeout(150);
  const inner = await names();
  ok((await crumbN()) === 2 && inner.length >= 1, '4: double-click goes inside (breadcrumb has two steps)', inner.map((x) => x.name).join(', '));
  await page.screenshot({ path: path.join(OUT, '04-inside.png') });
  await page.click('[data-sz-crumb="0"]');
  ok((await crumbN()) === 1 && (await page.$$('[data-sz-box]')).length === nb, '4: the breadcrumb goes back');
  // 7: keyboard only
  await page.focus('[data-sz-box][tabindex="0"]');
  const aria = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  ok(/, \d+(\.\d)? (B|KB|MB), /.test(aria || ''), '7: the focused box is named with its size and share', aria);
  const before = await page.evaluate(() => document.activeElement.dataset.szBox);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp');
  const after = await page.evaluate(() => document.activeElement.dataset.szBox);
  ok(after !== undefined, '7: arrows move between boxes (focus stays on a box)', before + ' … ' + after);
  const insideable = await page.$$eval('[data-sz-box]', (ns) => ns.findIndex((n) => /Enter goes inside/.test(n.getAttribute('aria-label'))));
  await page.focus(`[data-sz-box="${insideable}"]`);
  await page.keyboard.press('Enter');
  ok((await crumbN()) === 2 && (await page.evaluate(() => document.activeElement.closest('[data-sz-svg]') !== null)), '7: Enter goes inside, focus stays on the map');
  await page.keyboard.press('Backspace');
  ok((await crumbN()) === 1, '7: Backspace goes up');
  // 6: purge, then undo
  const nDefs = await page.evaluate(() => window.modelcraft.model.defs.size);
  await page.click('[data-sz-purge]');
  await page.waitForSelector('[data-sz-svg]', { timeout: 15000 });
  await page.waitForTimeout(400);
  const nDefs2 = await page.evaluate(() => window.modelcraft.model.defs.size);
  const tot2 = Number(await page.$eval('[data-sz-total]', (n) => n.dataset.szBytes));
  ok(nDefs2 === nDefs - 1 && tot2 < tot, '6: Purge unused removed the unused component; the total went down', `${nDefs}→${nDefs2}, ${tot}→${tot2}`);
  await page.evaluate(() => window.modelcraft.model.undo());
  await page.click('[data-sz-remeasure]');
  await page.waitForTimeout(600);
  const nDefs3 = await page.evaluate(() => window.modelcraft.model.defs.size);
  const tot3 = Number(await page.$eval('[data-sz-total]', (n) => n.dataset.szBytes));
  ok(nDefs3 === nDefs && Math.abs(tot3 - tot) / tot < 0.001, '6: Undo brings it back and the map shows it again', `${nDefs3}, ${tot3}`);
  await page.screenshot({ path: path.join(OUT, '05-purged-undone.png') });
  // 8: a new empty model
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.click('[data-act="new"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector('[data-model-menu]').open = true; });
  await page.click('[data-act="model-info"]');
  await page.waitForSelector('[data-model-info][open]');
  await page.click('[data-mi-tab="size"]');
  await page.waitForSelector('[data-sz-empty]', { timeout: 15000 });
  ok(true, '8: a new model says there is nothing to show yet', await page.$eval('[data-sz-empty]', (n) => n.textContent));
  await page.screenshot({ path: path.join(OUT, '06-empty.png') });
  ok(!errs.length, 'no console errors', errs.join(' | '));
} finally {
  await browser.close();
  if (process.argv.includes('--admin-down')) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

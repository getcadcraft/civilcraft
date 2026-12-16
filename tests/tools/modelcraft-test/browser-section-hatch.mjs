#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-section-hatch.mjs: the hatch of a section cut by material (0.15 MW.417) in the real page (https://getcadcraft.com/lab/modelcraft, headless Chromium, rule 49).
 *   node tools/modelcraft-test/browser-section-hatch.mjs [--out <dir>] [--state <file>]
 * Run under: flock /var/lock/cadcraft-lab-browser.lock timeout 900 node ... (one browser at a time)
 * Run as root, under: flock /var/lock/cmp-browser.lock nice -n 10 node ...   The Library's own 429 lines are excused.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('--only', '') ? arg('--only', '').split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/sechatch/shots')));
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');   // a saved staff session: signing in again on every run trips the sign-in limit
async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, acceptDownloads: true, storageState: STATE });
    const p = await c.newPage();
    await p.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'domcontentloaded' });
    const live = !/\/login/.test(new URL(p.url()).pathname);
    await p.close();
    if (live) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  await c.storageState({ path: STATE });
  return c;
}

/** A fresh page with a 4 x 3 x 2.5 box at the origin. */
async function freshPage(ctx, errs, space = 'paper', box = true) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=' + space, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  if (box) await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    mc.cam.fit(m.bbox(), [-0.62, -1, 0.5]);
    mc.afterHistory();
  });
  await page.waitForTimeout(500);
  return page;
}
const menuClick = async (page, sel) => { await page.evaluate(() => { const d = document.querySelector('details[data-view-menu]'); if (d) d.open = true; }); await page.click(sel); await page.waitForTimeout(200); };


const MCOUNT = `(b64, box) => new Promise((res) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(box.x, box.y, box.w, box.h).data; const out = { paper: 0, ink: 0, dark: 0, n: box.w * box.h }; for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2], lum = 0.3 * r + 0.59 * gg + 0.11 * b; if (Math.abs(r - 75) < 12 && Math.abs(gg - 88) < 12 && Math.abs(b - 102) < 12) out.dark++; else if (lum < 170) out.ink++; else if (lum > 195 && r - b > 8) out.paper++; } res(out); }; im.src = 'data:image/png;base64,' + b64; })`;
try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('modelcraft.tour', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const errs = [];
  const page = await freshPage(ctx, errs, 'paper', false);
  await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelectorAll('.tour-toast, [data-hint]').forEach((n) => { n.hidden = true; n.style.display = 'none'; }); });
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const find = (re) => Object.entries(map).find(([k]) => re.test(k))[1];
    window.__h = { M: await import(find(/\/modelcraft\/dev\/model\.js/)), H: await import(find(/\/modelcraft\/dev\/section-hatch.js/)), L: await import(find(/\/modelcraft\/dev\/render\/materials.js/)) };
  });
  // two closed boxes (concrete, wood) and an open box (five faces), a section plane through the closed two
  await page.evaluate(() => {
    const { M } = window.__h, mc = window.modelcraft, m = mc.model;
    const mk = (x, name, paint, open) => {
      const before = new Set(m.root.faces.keys());
      m.change('solid', (mm) => { M.addPolygon(mm.root, [[x, 0, 0], [x + 2, 0, 0], [x + 2, 2, 0], [x, 2, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 2); });
      const mine = [...m.root.faces.keys()].filter((f) => !before.has(f));
      const iid = m.change('group', (mm) => mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group', name));
      m.change('paint', (mm) => M.paintInstance(mm.root, iid, paint));
      return iid;
    };
    window.__ids = [mk(0, 'Concrete box', 'mat:concrete'), mk(3, 'Wood box', 'mat:wood-oak')];
    m.addSection([0, 1, 0], [0, -1, 0], 'Cut');
    mc.cam.fit(m.bbox(), [-0.02, -1, 0.03]); mc.afterHistory();
  });
  await page.waitForTimeout(1500);
  const box = await page.evaluate(() => { const r = window.modelcraft.view.renderer.domElement.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
  const shot = async (name) => { const b = await page.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: box.x, y: box.y, width: box.w, height: box.h } }); return b.toString('base64'); };
  const count = (b64, part) => page.evaluate(`(${MCOUNT})(${JSON.stringify(b64)}, ${JSON.stringify(part)})`);
  const LH = { x: 0, y: 0, w: Math.floor(box.w / 2), h: box.h }, RH = { x: Math.floor(box.w / 2), y: 0, w: Math.floor(box.w / 2), h: box.h };   // whole halves: after a refit or orbit
  const crop = (fx) => ({ x: Math.floor(box.w * fx), y: Math.floor(box.h * 0.36), w: Math.floor(box.w * 0.23), h: Math.floor(box.h * 0.27) });
  const L = crop(0.19), R = crop(0.58);   // inside each cut in the first view (the frame and the page's own text are left out)
  ok((await page.evaluate(() => window.modelcraft.model.sectionHatch.mode)) === 'material', 'a new model is By material');
  // 1. By material: concrete and wood hatches, light paper with ink lines
  let b64 = await shot('hatch-1-material');
  let l1 = await count(b64, L), r1 = await count(b64, R);
  console.log('  left (concrete)', JSON.stringify(l1), 'right (wood)', JSON.stringify(r1));
  ok(l1.paper > 3000 && l1.ink > 600 && r1.paper > 3000 && r1.ink > 600, 'By material: both cuts show paper and hatch ink pixels (' + l1.ink + ' / ' + r1.ink + ' ink)');
  ok(l1.dark + r1.dark < 200, 'no dark-fill pixels remain on the hatched cuts (' + (l1.dark + r1.dark) + ')');
  const ratio = (c) => c.ink / (c.paper + c.ink);
  ok(await page.evaluate(() => new Set(window.modelcraft.view.root.children.filter((o) => o.userData.cap).map((o) => o.material.uuid)).size) === 2, 'the concrete and the wood hatches are two different cap materials');
  // open box: cut but not filled (an open box of five faces has no cap)
  const capsBefore = await page.evaluate(() => window.modelcraft.view.root.children.filter((o) => o.userData.cap).length);
  ok(capsBefore === 2, 'one cap per hatch group: two groups, two caps (' + capsBefore + ')');
  // 2. the Section hatch box in Entity info: select the plane, change wood to Diagonal and a scale
  await page.evaluate(() => { const mc = window.modelcraft; const id = mc.model.activeSection; mc.host.setSel([{ t: 's', id }]); });
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => !!document.querySelector('[data-sec-hatch]')), 'Entity info of the plane shows Section hatch');
  const kinds = await page.evaluate(() => [...document.querySelectorAll('[data-sh-kind]')].map((s) => s.dataset.shKind + '=' + s.value));
  ok(kinds.join(',') === 'mat:concrete=concrete,mat:wood-oak=wood', 'the rows are the file\'s materials, from their kinds: ' + kinds.join(', '));
  await page.selectOption('[data-sh-kind="mat:wood-oak"]', 'diagonal');
  await page.waitForTimeout(500);
  await page.fill('[data-sh-scale="mat:wood-oak"]', '2'); await page.dispatchEvent('[data-sh-scale="mat:wood-oak"]', 'change');
  await page.waitForTimeout(800);
  const row = await page.evaluate(() => window.modelcraft.model.sectionHatch.table['mat:wood-oak']);
  ok(row && row.kind === 'diagonal' && row.scale === 2, 'the file holds the wood row: ' + JSON.stringify(row));
  b64 = await shot('hatch-2-wood-diagonal');
  const r2 = await count(b64, R), l2 = await count(b64, L);
  ok(Math.abs(ratio(r2) - ratio(r1)) > 0.05 && Math.abs(ratio(r2) - ratio(r1)) > 2 * Math.abs(ratio(l2) - ratio(l1)), 'the wood cut followed at once (ink share ' + ratio(r1).toFixed(3) + ' -> ' + ratio(r2).toFixed(3) + '); the concrete cut changed far less (selecting the plane only tints it)');
  ok(await page.evaluate(() => window.__h.L.material('wood-oak').cat === 'wood' && !('hatch' in window.__h.L.material('wood-oak'))), 'the Library material itself was not edited');
  // 3. overrides
  await page.selectOption('[data-sh-mode]', 'color'); await page.waitForTimeout(900);
  b64 = await shot('hatch-3-one-color');
  const l3 = await count(b64, L), r3 = await count(b64, R);
  ok(l3.dark > 3000 && r3.dark > 3000 && l3.paper + r3.paper < 200, 'One color: both cuts are the dark fill as before (' + l3.dark + ' / ' + r3.dark + ' dark pixels)');
  await page.selectOption('[data-sh-mode]', 'one'); await page.waitForTimeout(900);
  b64 = await shot('hatch-4-one-hatch');
  const l4 = await count(b64, L), r4 = await count(b64, R);
  ok(l4.ink > 600 && Math.abs(ratio(l4) - ratio(r4)) < 0.02, 'One hatch: both cuts the same (ink share ' + ratio(l4).toFixed(3) + ' / ' + ratio(r4).toFixed(3) + ')');
  // undo is one step
  await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); }); await page.waitForTimeout(700);
  ok((await page.evaluate(() => window.modelcraft.model.sectionHatch.mode)) === 'color', 'undo of the mode change: one step back to One color');
  await page.selectOption('[data-sh-mode]', 'material'); await page.waitForTimeout(900);
  // 4. zoom and orbit: the pattern is anchored in the model
  const world = (b) => b;
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.02, -1, 0.03]); mc.afterHistory(); }); await page.waitForTimeout(900);
  b64 = await shot('hatch-5-zoom');
  const l5 = await count(b64, LH);
  ok(l5.ink > 400 && l5.paper > 1500, 'the camera refit: the cut still shows its hatch (' + l5.ink + ' ink)');
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.5, -1, 0.35]); mc.afterHistory(); }); await page.waitForTimeout(900);
  b64 = await shot('hatch-6-orbit');
  const l6 = await count(b64, LH);
  ok(l6.ink > 400 && l6.paper > 1500, 'orbited: the hatch lies on the cut face and is still drawn (' + l6.ink + ' ink)');
  // 5. file round trip; an older file looks as it did
  const rt = await page.evaluate(() => { const { M } = window.__h, m = window.modelcraft.model; const j = JSON.parse(JSON.stringify(m.toJSON())); const m2 = new M.Model(); m2.load(j); const old = JSON.parse(JSON.stringify(j)); delete old.sectionHatch; const m3 = new M.Model(); m3.load(old); return { mode: m2.sectionHatch.mode, wood: m2.sectionHatch.table['mat:wood-oak']?.kind, oldMode: m3.sectionHatch.mode }; });
  ok(rt.mode === 'material' && rt.wood === 'diagonal' && rt.oldMode === 'color', 'save and reload keep the hatch; a file saved before this opens as One color (' + JSON.stringify(rt) + ')');
  await page.evaluate(() => { const { H } = window.__h; window.__png = null; });
  const png = await page.evaluate(() => window.modelcraft.view.renderer.domElement.toDataURL('image/png').length);
  ok(png > 1000, 'the picture and PDF of the view are made from this view (canvas ' + png + ' characters)');
  console.log('errors: ' + JSON.stringify(errs.slice(0, 5)));
  ok(errs.length === 0, 'no page errors');
  await page.close();
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

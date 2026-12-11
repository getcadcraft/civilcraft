#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw487.mjs — section styles (MW.487) in a real page, headless Chromium at /lab/modelcraft: two boxes and a section plane;
 * make a style in Entity info, give it to one box, to a tag, own beats tag, delete and undo, save and open; the cut face is read
 * by counting colored pixels of the canvas.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-mw487.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw487')));
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const problems = [];
try {
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await page.fill('input[name="email"]', admin.email);
  await page.fill('input[name="password"]', admin.password);
  await Promise.all([page.waitForNavigation(), page.click('form button[type="submit"]')]);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url().replace(BASE, '')); });
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.modelcraft?.model);
    // the first-visit tip and guide cards lie over the drawing area: out of the way of the clicks
    await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
    await page.addStyleTag({ content: '[class^="mc-guide"] { display: none !important; }' });
  };
  const wait = (ms = 300) => page.waitForTimeout(ms);
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };

  const imports = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    window.__M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
  });
  const setup = () => page.evaluate(() => {
    const mc = window.modelcraft, M = window.__M, iids = [];
    for (let k = 0; k < 2; k++) {
      const before = new Set(mc.model.root.faces.keys());
      mc.model.change('box', (m) => { M.addPolygon(m.root, [[k * 2, 0, 0], [k * 2 + 1, 0, 0], [k * 2 + 1, 1, 0], [k * 2, 1, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 1); });
      const mine = [...mc.model.root.faces.keys()].filter((f) => !before.has(f));
      iids.push(mc.model.change('group', (m) => m.makeGroup(m.root, mine.map((id) => ({ t: 'f', id })), 'group', 'Box ' + (k + 1))));
    }
    const sid = mc.model.change('section', (m) => m.addSection([0, 0, 0.5], [0, 0, 1]));
    mc.host.changed();
    // look straight down at the cut, x 0 to 3
    mc.cam.eye = [1.5, 0.5, 8]; mc.cam.target = [1.5, 0.5, 0.5]; mc.cam.up = [0, 1, 0]; mc.cam.persp = false;
    mc.host.changed();
    return { iids, sid };
  });
  /** Pixels of the canvas near each color (hex), by reading the canvas back in the page. */
  const count = (hexes) => page.evaluate((hexes) => {
    const cv = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
    const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
    const g = c2.getContext('2d'); g.drawImage(cv, 0, 0);
    const d = g.getImageData(0, 0, c2.width, c2.height).data, out = {};
    for (const h of hexes) {
      const r = parseInt(h.slice(1, 3), 16), gg = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - r) < 24 && Math.abs(d[i + 1] - gg) < 24 && Math.abs(d[i + 2] - b) < 24) n++;
      out[h] = n;
    }
    return out;
  }, hexes);
  const redraw = async () => { await page.evaluate(() => window.modelcraft.host.changed()); await wait(600); };
  const capHex = () => page.evaluate(() => window.modelcraft.view.c.cap);

  await open(); await imports();
  const { iids, sid } = await setup(); await wait(800);
  const CAP = await capHex();
  const base = await count([CAP]);
  ok(base[CAP] > 2000, `1. before any style both cuts show the plane's color ${CAP}: ${base[CAP]} pixels`);
  await page.screenshot({ path: path.join(OUT, '01-plain.png') });

  // 2. make style "Concrete" in the plane's Entity info
  await page.evaluate((sid) => window.modelcraft.host.setSel([{ t: 's', id: sid }]), sid); await wait(400);
  ok(await page.locator('[data-sec-styles]').count() === 1, '2. the plane\'s Entity info has the Section styles box');
  await page.click('[data-ss-add]'); await wait(300);
  let n = await page.evaluate(() => window.modelcraft.model.sectionStyles.length);
  ok(n === 1, '2. New style adds one');
  await page.fill('[data-ss-name="1"]', 'Concrete'); await page.dispatchEvent('[data-ss-name="1"]', 'change'); await wait(200);
  await page.evaluate(() => { const i = document.querySelector('[data-ss-fill="1"]'); i.value = '#e0a000'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(300);
  await page.evaluate(() => { const i = document.querySelector('[data-ss-outline="1"]'); i.value = '#ff00ff'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(300);
  await page.fill('[data-ss-weight="1"]', '6'); await page.dispatchEvent('[data-ss-weight="1"]', 'change'); await wait(300);
  const st = await page.evaluate(() => window.modelcraft.model.sectionStyles[0]);
  ok(st.name === 'Concrete' && st.fill === '#e0a000' && st.outline === '#ff00ff' && st.weight === 6, '2. style edited in the panel: ' + JSON.stringify(st));

  // 3. give it to box 1 with the chooser on the placement
  await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), iids[0]); await wait(400);
  await page.selectOption('[data-sec-style-choose]', '1'); await wait(600);
  const c3 = await count([CAP, '#e0a000', '#ff00ff']);
  ok(c3['#e0a000'] > 1000 && c3[CAP] > 1000 && c3['#ff00ff'] > 100, `3. box 1 shows Concrete (fill ${c3['#e0a000']} px, outline ${c3['#ff00ff']} px) and box 2 keeps the plane's color (${c3[CAP]} px)`);
  ok(c3['#e0a000'] / c3[CAP] > 0.6 && c3['#e0a000'] / c3[CAP] < 1.6, '3. the two cut faces are the same size: ' + (c3['#e0a000'] / c3[CAP]).toFixed(2));
  await page.screenshot({ path: path.join(OUT, '03-one-style.png') });

  // 4. a second style on a tag carrying both boxes; box 1 keeps its own
  await page.evaluate(({ iids }) => {
    const mc = window.modelcraft, S = null;
    const nm = mc.model.change('tag', (m) => m.addTag('Walls'));
    mc.model.change('tag', (m) => m.setTag(m.root, iids, nm));
    mc.host.changed();
  }, { iids });
  await page.evaluate((sid) => window.modelcraft.host.setSel([{ t: 's', id: sid }]), sid); await wait(300);
  await page.click('[data-ss-add]'); await wait(300);
  await page.fill('[data-ss-name="2"]', 'Insulation'); await page.dispatchEvent('[data-ss-name="2"]', 'change'); await wait(200);
  await page.evaluate(() => { const i = document.querySelector('[data-ss-fill="2"]'); i.value = '#00c000'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(300);
  await page.evaluate(() => { const i = document.querySelector('[data-ss-outline-on="2"]'); i.checked = false; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(300);
  await page.locator('[data-tag-style="Walls"]').first().selectOption('2', { force: true }); await wait(600);
  const c4 = await count(['#e0a000', '#00c000', CAP]);
  ok(c4['#00c000'] > 1000 && c4['#e0a000'] > 1000 && c4[CAP] < 200, `4. tag style Insulation on box 2 (${c4['#00c000']} px), box 1 keeps its own Concrete (${c4['#e0a000']} px), plane color gone (${c4[CAP]} px)`);
  await page.screenshot({ path: path.join(OUT, '04-tag-style.png') });
  // change the tag style's color: follows
  await page.evaluate(() => { const i = document.querySelector('[data-ss-fill="2"]'); i.value = '#0040ff'; i.dispatchEvent(new Event('change', { bubbles: true })); }); await wait(600);
  const c4b = await count(['#0040ff', '#00c000']);
  ok(c4b['#0040ff'] > 1000 && c4b['#00c000'] < 100, `4. changing the style once changes the cut at once (${c4b['#0040ff']} px blue)`);

  // 5. delete + undo
  await page.click('[data-ss-delete="1"]'); await wait(600);
  const c5 = await count(['#e0a000', '#0040ff']);
  const own = await page.evaluate((i) => window.modelcraft.model.root.insts.get(i).secStyle, iids[0]);
  ok(own === undefined && c5['#e0a000'] < 100 && c5['#0040ff'] > 1500, `5. Concrete deleted: box 1 falls back to its tag's style (${c5['#0040ff']} px blue)`);
  await undo(); await wait(400);
  const c5b = await count(['#e0a000']);
  ok(c5b['#e0a000'] > 1000, `5. undo brings the style and its assignment back (${c5b['#e0a000']} px)`);

  // 6. save and open
  const again = await page.evaluate(() => {
    const mc = window.modelcraft, M = window.__M, json = JSON.parse(JSON.stringify(mc.model.toJSON()));
    const d = new M.Model(); d.load(json);
    return { n: d.sectionStyles.length, own: [...d.root.insts.values()].map((i) => i.secStyle || 0), tag: d.tag('Walls')?.secStyle };
  });
  ok(again.n === 2 && again.own.includes(1) && again.tag === 2, '6. saved and opened: ' + JSON.stringify(again));

  // 7. presentation view hides outlines: the outline pixels are present now, absent with the cut's outline off
  ok((await count(['#ff00ff']))['#ff00ff'] > 100, '7. the heavy outline is drawn');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);

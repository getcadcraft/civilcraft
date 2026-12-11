#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw212.mjs — the Array modifier around an axis on a group (MW.212) in a real page, headless Chromium at /lab/modelcraft:
 * add it, pick the center, change count and angle, refuse 100000, undo one change at a time, edit the source, save and open
 * again; then the setting that keeps Rotate and Move arrays live.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-mw212.mjs [--out <dir>] [--keep-admin]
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
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/mw212')));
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
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US', acceptDownloads: true });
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

  /** A new box 0.5 × 0.5 × 0.5 with its lowest corner at (2, 0, 0), grouped and selected. */
  const makeGroup = () => page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const mc = window.modelcraft;
    mc.model.change('box', (m) => { M.addPolygon(m.root, [[2, 0, 0], [2.5, 0, 0], [2.5, 0.5, 0], [2, 0.5, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), 0.5); });
    const iid = mc.model.change('group', (m) => m.makeGroup(m.root, [...m.root.faces.keys()].map((id) => ({ t: 'f', id })), 'group', 'Post'));
    mc.host.changed(); mc.host.setSel([{ t: 'i', id: iid }]);
    return iid;
  });
  /** The selected placement: its stack and the world position of each copy's origin. */
  const state = (iid) => page.evaluate((iid) => {
    const mc = window.modelcraft, inst = mc.model.root.insts.get(iid), d = mc.model.def(inst.def), W = inst.m;
    const at = [...d.insts.values()].map((c) => [0, 1, 2].map((r) => W[r] * c.m[12] + W[4 + r] * c.m[13] + W[8 + r] * c.m[14] + W[12 + r]));
    const bb = mc.model.bbox(mc.model.root);
    return { stacked: !!d.mods && !Array.isArray(d.mods), ops: d.mods?.ops || [], src: d.mods?.src, n: d.insts.size, at, top: bb.max[2], undo: mc.model.undoStack.length, insts: mc.model.root.insts.size };
  }, iid);
  const ring = (at, step) => at.every((p, i) => Math.hypot(p[0] - 2 * Math.cos(step * i * Math.PI / 180), p[1] - 2 * Math.sin(step * i * Math.PI / 180), p[2]) < 1e-9);
  const screen = (p) => page.evaluate((p) => { const r = document.querySelector('[data-over]').getBoundingClientRect(), q = window.modelcraft.cam.project(p); return { x: r.x + q[0], y: r.y + q[1], in: q[0] > 5 && q[1] > 5 && q[0] < r.width - 5 && q[1] < r.height - 5 }; }, p);
  const clickAt = async (p) => { const s = await screen(p); await page.mouse.move(s.x, s.y); await wait(120); await page.mouse.click(s.x, s.y); await wait(); };
  const field = async (k, v) => { await page.fill('#mc-mod-0-' + k, String(v)); await page.press('#mc-mod-0-' + k, 'Enter'); await wait(); };
  const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };
  const typed = async (text) => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(); };
  const said = () => page.evaluate(() => document.body.innerText);

  await open();
  await page.evaluate(() => localStorage.removeItem('modelcraft.settings'));
  await open();
  // 1. add the array to a group, around blue about the origin
  const iid = await makeGroup();
  await wait();
  await page.selectOption('[data-mod-add]', 'array'); await wait();
  const modes = await page.$$eval('#mc-mod-0-mode option', (o) => o.map((x) => x.textContent));
  ok(modes.join('|') === 'In a line|Around an axis', '1. Arrange offers: ' + modes.join(', '));
  await page.selectOption('#mc-mod-0-mode', 'radial'); await wait();
  const rows = await page.$$eval('.mc-mod-props label', (l) => l.map((x) => x.textContent));
  ok(rows.join('|') === 'Arrange|Copies|Angle (degrees)|Fill the angle|Axis|Center', '1. its fields: ' + rows.join(', '));
  await field('count', 8);
  await page.click('[data-mod-pick="0"]'); await wait();
  ok((await said()).includes('Click the point the axis goes through'), '1. Pick says what to click');
  const o = await screen([0, 0, 0]);
  ok(o.in, '1. the origin is in view');
  await clickAt([0, 0, 0]);
  let s = await state(iid);
  ok(s.stacked && s.n === 8 && JSON.stringify(s.ops[0].params.center) === '[-2,0,0]' && s.ops[0].params.axis === 'z' && s.ops[0].params.angle === 360, '1. eight copies, center picked at the origin = ' + JSON.stringify(s.ops[0]?.params.center) + ' from the source');
  ok(ring(s.at, 45), '1. they stand every 45° on a circle of radius 2');
  const sum = await page.textContent('[data-array-sum="0"]');
  ok(sum === '8 copies over 360° around Z (blue)', '1. Entity info says: ' + sum);
  await page.click('[data-array-sum="0"]'); await wait(150);
  ok(await page.evaluate(() => document.activeElement?.id === 'mc-mod-0-count'), '1. that line goes to the Copies box');
  await page.evaluate(() => document.activeElement?.blur());
  await page.click('button:has-text("Extents")'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '01-ring-8.png') });
  // 2. twelve, then twelve over a half turn
  await field('count', 12);
  s = await state(iid);
  ok(s.n === 12 && ring(s.at, 30), '2. Copies 12: twelve, every 30°');
  await field('angle', 180);
  s = await state(iid);
  ok(s.n === 12 && s.ops[0].params.fill === true && ring(s.at, 180 / 11), '2. Angle 180 with Fill on: twelve over a half turn, the last at ' + s.at[11].map((x) => +x.toFixed(3)));
  await page.screenshot({ path: path.join(OUT, '02-half.png') });
  await page.uncheck('#mc-mod-0-fill'); await field('angle', 20);
  s = await state(iid);
  ok(s.n === 12 && s.ops[0].params.fill === false && ring(s.at, 20), '2. Fill off, Angle 20: 20° from each to the next');
  // 6. too many is refused in words
  const before = await state(iid);
  await field('count', 100000);
  s = await state(iid);
  ok(s.n === 12 && s.undo === before.undo && (await said()).includes('Type a value from 1 to 1000.') && await page.inputValue('#mc-mod-0-count') === '12', '6. Copies 100000 is refused ("Type a value from 1 to 1000."), nothing changes');
  // 4. undo steps back one change at a time
  await undo(); s = await state(iid);
  ok(s.ops[0].params.angle === 180 && s.ops[0].params.fill === false, '4. undo: the angle is 180 again');
  await undo(); s = await state(iid);
  ok(s.ops[0].params.fill === true, '4. undo: Fill is on again');
  await undo(); s = await state(iid);
  ok(s.ops[0].params.angle === 360 && s.n === 12, '4. undo: 360 again');
  await undo(); s = await state(iid);
  ok(s.n === 8 && ring(s.at, 45), '4. undo: eight again');
  // 3. pull a face of the source: every copy changes
  await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), iid); await wait();
  await page.click('[data-mod-edit-source]'); await wait();
  await page.evaluate(() => window.modelcraft.tools.set('push'));
  await clickAt([2.25, 0.25, 0.5]);
  await page.mouse.move((await screen([2.25, 0.25, 0.9])).x, (await screen([2.25, 0.25, 0.9])).y); await wait();
  await typed('0.5m');
  await page.evaluate(() => { const mc = window.modelcraft; mc.tools.set('select'); while (mc.host.path.length) mc.host.closeContext(); }); await wait();
  s = await state(iid);
  const tops = await page.evaluate((id) => { const d = window.modelcraft.model.def(window.modelcraft.model.root.insts.get(id).def); return [...d.insts.values()].map((c) => window.modelcraft.model.bbox(window.modelcraft.model.def(c.def), c.m).max[2]); }, iid);
  ok(s.n === 8 && tops.length === 8 && tops.every((z) => Math.abs(z - 1) < 1e-9), '3. one face of the source pulled 0.5 m: all eight are 1 m tall (' + tops.join(' ') + ')');
  await page.click('button:has-text("Extents")'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '03-pulled.png') });
  // 4. save, open again
  const text = await page.evaluate(() => JSON.stringify(window.modelcraft.model.toJSON()));
  const file = path.join(OUT, 'ring.modelcraft');
  fs.writeFileSync(file, text);
  await open();
  await page.setInputFiles('input[type="file"][accept*=".modelcraft"]', file); await wait(1200);
  const re = await page.evaluate(() => [...window.modelcraft.model.root.insts.keys()][0]);
  await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), re); await wait();
  s = await state(re);
  ok(s.stacked && s.n === 8 && ring(s.at, 45) && JSON.stringify(s.ops[0].params.center) === '[-2,0,0]' && await page.inputValue('#mc-mod-0-count') === '8', '4. reloaded and opened: the same ring, Copies box says 8');
  await field('count', 6);
  ok((await state(re)).n === 6, '4. and it is still editable (6)');

  // 5. the setting: off at the start; the tip names it
  const rotateCopy = async (deg) => {
    await page.evaluate(() => { document.activeElement?.blur(); window.modelcraft.tools.set('rotate'); });
    const c = await screen([0, 0, 0]), r = await screen([2, 0, 0]);
    await page.mouse.move(c.x, c.y); await wait(120);
    await page.keyboard.down('Control'); await page.mouse.click(c.x, c.y); await page.keyboard.up('Control'); await wait();
    await page.mouse.move(r.x, r.y); await wait(120);
    await page.mouse.click(r.x, r.y); await wait();
    await typed(String(deg));
  };
  await open();
  let g = await makeGroup(); await wait();
  await rotateCopy(30);
  ok((await said()).includes('Settings can keep such arrays editable.'), '5. setting off: the tip after a rotated copy mentions Settings');
  await typed('11x');
  s = await state(g);
  ok(!s.stacked && s.insts === 12, '5. setting off: 11x makes separate copies (' + s.insts + ' things)');
  await open();
  await page.keyboard.press('Control+Comma');
  await page.waitForSelector('[data-app-settings][open]');
  await page.click('[data-app-settings] [data-settings-tab="app"]').catch(() => {});
  await wait();
  await page.locator('[data-app-settings] .shell-sec-nav button', { hasText: /^Arrays$/ }).click();
  const box = page.locator('[data-app-settings] input[name="mcLiveArrays"]');
  ok(!(await box.isChecked()), '5. "Arrays made with Rotate and Move stay live" is off at the start');
  await box.check(); await box.scrollIntoViewIfNeeded(); await wait();
  ok((await page.textContent('[data-app-settings]')).includes('makes an Array modifier on it instead'), '5. the setting says what it changes');
  await page.screenshot({ path: path.join(OUT, '04-setting.png') });
  await page.keyboard.press('Escape'); await wait();
  g = await makeGroup(); await wait();
  await rotateCopy(30);
  ok((await said()).includes('A typed count makes a live Array modifier (Settings).'), '5. setting on: the tip says the count makes a modifier');
  await typed('11x');
  s = await state(g);
  const p = s.ops[0]?.params || {};
  ok(s.stacked && s.insts === 1 && p.mode === 'radial' && p.count === 12 && p.angle === 30 && p.fill === false && ring(s.at, 30), '5. 11x: one group with an Array of ' + p.count + ', ' + p.angle + '° apart, ' + s.insts + ' thing in the model');
  ok(await page.textContent('[data-array-sum="0"]') === '12 copies, 30° apart, around Z (blue)', '5. Entity info: ' + await page.textContent('[data-array-sum="0"]'));
  await page.click('button:has-text("Extents")'); await wait(500);
  await page.screenshot({ path: path.join(OUT, '05-live-ring.png') });
  await typed('5x');
  s = await state(g);
  ok(s.stacked && s.n === 6, '5. a different number right after replaces it (6 copies)');
  await undo(); s = await state(g);
  ok(!s.stacked && s.insts === 1, '5. one undo gives back the single group');
  // Move: a row
  await open();
  g = await makeGroup(); await wait();
  await page.evaluate(() => { document.activeElement?.blur(); window.modelcraft.tools.set('move'); });
  const a = await screen([2, 0, 0]), b = await screen([1, 0, 0]);
  await page.mouse.move(a.x, a.y); await wait(120);
  await page.keyboard.down('Control'); await page.mouse.click(a.x, a.y); await page.keyboard.up('Control'); await wait();
  await page.mouse.move(b.x, b.y); await wait();
  await typed('1m');
  await typed('3x');
  s = await state(g);
  ok(s.stacked && s.n === 4 && s.ops[0].params.mode === 'linear' && s.at.every((q, i) => Math.abs(q[0] - (2 - i)) < 1e-9 && Math.abs(q[1]) < 1e-9), 'Move: 3x keeps a live row of 4, 1 m apart (' + s.at.map((q) => +q[0].toFixed(3)).join(' ') + ')');
  await page.evaluate(() => localStorage.removeItem('modelcraft.settings'));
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

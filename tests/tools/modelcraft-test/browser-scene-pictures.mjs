#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scene-pictures.mjs (0.14 MW.267) on /lab/modelcraft: the picture on a tab (hover, keyboard, long press), Update with a hidden
 * object, a locked scene, the list's pictures, the old mark, View > Scene tabs with Page Down, save and reopen, reload, and an older file.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-scene-pictures.mjs [--out <dir>]     (root)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/scene-pictures')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
try {
  const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const ready = () => page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.scenePics, null, { timeout: 90000 });
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await ready();
  const modUrl = await page.evaluate(() => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; return Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1]; });
  // a long tall red block at one side, a low block at the other
  const ids = await page.evaluate(async (u) => {
    const M = await import(u), mc = window.modelcraft;
    const box = (name, x, y, w, d, h) => mc.model.change(name, (m) => {
      M.addPolygon(m.root, [[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), h);
      return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group', name);
    });
    const a = box('Tower', 0, 0, 2, 2, 5), b = box('Slab', 4, 0, 4, 3, 1);
    document.querySelector('[data-hint]').hidden = true;
    return [a, b];
  }, modUrl);
  const look = (eye, target = [3, 1, 1.5]) => page.evaluate(([e, t]) => { const mc = window.modelcraft; mc.cam.set({ ...mc.cam.toJSON(), eye: e, target: t }); mc.view.invalidate(); }, [eye, target]);
  const camNow = () => page.evaluate(() => JSON.stringify(window.modelcraft.cam.toJSON()));
  const pic = (i) => page.evaluate((k) => window.modelcraft.scenePics.picOf(k)?.u || '', i);
  const save64 = (u, name) => { if (u) fs.writeFileSync(path.join(OUT, name + (u.startsWith('data:image/webp') ? '.webp' : '.jpg')), Buffer.from(u.split(',')[1], 'base64')); };
  const wait = (ms) => page.waitForTimeout(ms);
  const tab = (i) => page.locator('[data-scenebar] button').nth(i);
  const card = page.locator('.mc-scenecard');
  const current = () => page.evaluate(() => [...document.querySelectorAll('[data-scenes] li')].findIndex((li) => li.classList.contains('is-cur')));

  // 1. two scenes from different sides
  await look([3, -16, 6]); await wait(300);
  const c1 = await camNow();
  await page.evaluate(() => document.querySelector('[data-scene-add]').click());
  ok(await camNow() === c1, 'Add scene: the camera does not move');
  await look([20, 9, 9]); await wait(300);
  await page.evaluate(() => document.querySelector('[data-scene-add]').click());
  const p1 = await pic(0), p2 = await pic(1);
  save64(p1, 'scene1'); save64(p2, 'scene2');
  ok(p1 && p2 && p1 !== p2, 'both scenes have their own picture');
  ok(p1.length <= 20000 && p2.length <= 20000, 'each under the cap', p1.length + ', ' + p2.length);
  await tab(0).click(); await wait(1200);
  const at1 = await camNow();
  await tab(1).hover(); await wait(150);
  ok(await card.isHidden(), 'no card before the pointer has rested');
  await wait(600);
  ok(await card.isVisible() && await card.locator('img').getAttribute('src') === p2, 'resting on the second tab shows its picture');
  ok((await card.textContent()).includes('Scene 2'), 'with its name');
  ok(await camNow() === at1 && await current() === 0, 'the view stays on the first scene');
  await page.screenshot({ path: path.join(OUT, '1-hover.png') });
  await page.mouse.move(800, 600); await wait(200);
  ok(await card.isHidden(), 'the card goes when the pointer leaves');
  // keyboard focus and long press
  await tab(0).focus(); await page.keyboard.press('Tab'); await wait(200);
  ok(await card.isVisible() && (await card.textContent()).includes('Scene 2'), 'keyboard focus on a tab shows it');
  await page.keyboard.press('Escape'); await wait(100);
  ok(await card.isHidden(), 'Esc closes it');
  await page.evaluate(() => document.activeElement.blur());
  await tab(1).dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true }); await wait(750);
  ok(await card.isVisible(), 'a long press shows it');
  await tab(1).dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await tab(1).dispatchEvent('click', { bubbles: true }); await wait(300);
  ok(await card.isHidden() && await current() === 0, 'lifting the finger hides it and does not change scene');

  // 2. hide the tower, Update scene 2 (locked first: the camera stays)
  await page.evaluate(() => document.querySelectorAll('[data-scenes] li')[1].querySelector('[data-scene-lock]').click());
  await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('hide', (m) => { m.root.insts.get(id).hidden = true; }); mc.view.invalidate(); }, ids[0]);
  await look([-14, -10, 12]); await wait(300);
  const moved = await camNow();
  await page.evaluate(() => document.querySelectorAll('[data-scenes] li')[1].querySelectorAll('.mc-scene-acts button')[0].click());
  await wait(200);
  const p2h = await pic(1);
  save64(p2h, 'scene2-hidden');
  ok(p2h && p2h !== p2, 'Update takes a new picture');
  ok(await camNow() === moved, 'a locked scene: your camera does not move');
  await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('show', (m) => { delete m.root.insts.get(id).hidden; }); mc.view.invalidate(); }, ids[0]);

  // 3. the list as small pictures
  await page.evaluate(() => { try { window.ccAutoFocus?.get('auto-modelcraft-right')?.reveal('scenes', true); } catch { /* no auto focus */ } });
  await page.selectOption('[data-scene-view]', 'small'); await wait(300);
  ok(await page.locator('[data-scenes] .mc-scene-pic img').count() === 2, 'the list set to small pictures shows both');
  await page.locator('[data-scenes]').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: path.join(OUT, '3-list.png') });
  await page.selectOption('[data-scene-view]', 'large'); await wait(200);
  await page.screenshot({ path: path.join(OUT, '3-list-large.png') });
  await page.selectOption('[data-scene-view]', 'small');

  // the old mark, and a visit clears it
  await page.evaluate((id) => { const mc = window.modelcraft; mc.model.change('move', (m) => { m.root.insts.get(id).m[13] += 2; }); mc.view.invalidate(); document.querySelector('[data-scenebar] button').dispatchEvent(new Event('x')); }, ids[1]);
  await page.evaluate(() => window.modelcraft.scenePics.tick()); await wait(2500);
  const marks = () => page.locator('[data-scenebar] [data-scene-old]').count();
  ok(await marks() === 2, 'after a model change both tabs have the old mark', String(await marks()));
  const before = await pic(0);
  await tab(0).click(); await wait(2500);
  ok(await marks() === 1 && await pic(0) !== before, 'visiting a scene takes its picture again and clears its mark', String(await marks()));

  // 4. tabs off, Page Down, on again
  const menu = async () => { await page.evaluate(() => { document.querySelector('[data-view-menu]').open = true; document.querySelector('[data-scene-tabs]').click(); }); await wait(300); };
  await menu();
  ok(await page.locator('[data-scenebar]').isHidden(), 'View > Scene tabs off: the tabs go');
  ok(await page.getAttribute('[data-scene-tabs]', 'aria-checked') === 'false' && !(await page.isChecked('[data-scene-tabs-check]')), 'the menu and the list agree');
  await page.locator('canvas[data-over], [data-over]').first().focus().catch(() => {});
  const i0 = await current();
  await page.keyboard.press('PageDown'); await wait(1200);
  ok(await current() !== i0, 'Page Down still changes scene', i0 + ' → ' + await current());
  await page.screenshot({ path: path.join(OUT, '4-tabs-off.png') });
  await menu();
  ok(await page.locator('[data-scenebar]').isVisible(), 'on again: they are back');
  await menu();

  // reload: the autosave copy, or the saved file
  const text = await page.evaluate(() => window.modelcraft.fileText());
  const j = JSON.parse(text);
  ok(j.scenes.length === 2 && j.scenes.every((s) => s.pic?.u && !('pid' in s)) && j.view.sceneTabs === false, 'the file keeps the pictures and the tabs choice');
  const file = path.join(OUT, 'two-scenes.modelcraft');
  fs.writeFileSync(file, text);
  await page.reload({ waitUntil: 'load' }); await ready(); await wait(1500);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction(() => window.modelcraft.model.scenes.length === 2, null, { timeout: 20000 }); await wait(600);
  ok(await page.locator('[data-scenebar]').isHidden(), 'reload and open: the tabs are still off');
  ok(await pic(0) === j.scenes[0].pic.u && await pic(1) === j.scenes[1].pic.u, 'and the pictures are the saved ones');
  ok(await page.locator('[data-scenes] .mc-scene-pic img').count() === 2, 'the list choice is remembered');

  // 5. a file from before: no pictures, no tabs key
  for (const s of j.scenes) delete s.pic;
  delete j.view.sceneTabs;
  const oldFile = path.join(OUT, 'older.modelcraft');
  fs.writeFileSync(oldFile, JSON.stringify(j));
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.setInputFiles('[data-file-open]', oldFile);
  await page.waitForFunction(() => window.modelcraft.model.scenes.length === 2, null, { timeout: 20000 });
  const openCam = await camNow();
  await page.waitForFunction(() => window.modelcraft.scenePics.picOf(0) && window.modelcraft.scenePics.picOf(1), null, { timeout: 20000 });
  ok(await page.locator('[data-scenebar]').isVisible(), 'an older model opens with its tabs');
  ok(await camNow() === openCam, 'the pictures are made without moving the view');
  ok(await page.evaluate(() => !window.modelcraft.model.dirty), 'and without marking the model changed');
  const ms = await page.evaluate(() => { const mc = window.modelcraft, s = mc.model.scenes[0], t = performance.now(); mc.scenePics.shoot(s); return performance.now() - t; });
  console.log('  one picture: ' + ms.toFixed(0) + ' ms (software GL)');
  await tab(1).hover(); await wait(700);
  ok(await card.locator('img').count() === 1, 'hover shows the new picture');
  await page.screenshot({ path: path.join(OUT, '5-older.png') });
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

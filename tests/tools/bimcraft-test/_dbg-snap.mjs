#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw637.mjs: BimCraft, hosting a library item on any face (MW.637), in /lab/bimcraft: a column side, a sloped roof, the underside
 * of a floor; Save as IFC and reopen; one Undo; floor and ceiling placing as before; the plan view. Real pointer events; the camera is aimed
 * through window.bimcraftPlacing. Fixture: node tools/bimcraft-test/fixtures/mw637/make.mjs
 *   tools/gpu-remote/run.sh --session mw637 --lab -- tools/bimcraft-test/browser-mw637.mjs
 */
// gpu-with: tools/bimcraft-test/fixtures/mw637
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IFC = path.join(ROOT, 'tools/bimcraft-test/fixtures/mw637/faces.ifc'), OUT = path.join(ROOT, 'tmp/mw637');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 500) : '')); } };
const step = async (name, fn) => { if (!name.startsWith('4c')) return; console.log('== ' + name); try { await fn(); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + String(e.message || e).split('\n')[0]); try { await page.screenshot({ path: path.join(OUT, 'fail-' + name.slice(0, 2) + '.png') }); } catch { /* ignore */ } } };
const near = (a, b, e) => Math.abs(a - b) <= e;

const browser = await launch({ webgl: true });
const issues = [];
let page;
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* another origin */ } });
  page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
  const status = async () => (await page.textContent('[data-status]')) || '';
  const readout = async () => (await page.textContent('[data-place-at]')).replace(/\s+/g, ' ').trim();
  const items = () => page.evaluate(() => window.bimcraftPlacing.items());
  const view = async (v) => { await page.$eval(`[data-model-layout="${v}"]`, (b) => b.click()); await page.waitForTimeout(500); };
  const open = async (file) => {
    await page.setInputFiles('[data-file]', file);
    await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
    await page.waitForSelector('dialog[data-autosave-dialog][open] [data-autosave-later]', { timeout: 2500 }).then(() => page.click('dialog[data-autosave-dialog][open] [data-autosave-later]')).catch(() => {});
  };
  const startItem = async () => {
    await page.click('[data-rtab="library"]');
    if (await page.$('.bc-lib-detail')) await page.click('.bc-lib-detail .bc-linkbtn >> nth=0');
    await page.click('.bc-lib-src:text-is("Library")');
    await page.waitForSelector('.bc-lib-search');
    await page.fill('.bc-lib-search', 'Parametric table');
    await page.press('.bc-lib-search', 'Enter');
    await page.click('.bc-lib-card:has-text("Parametric table, rectangular")');
    await page.waitForSelector('[data-lib-pb-form]');
    const menu = await page.$('[data-lib-place]');
    await menu.click();
    await page.waitForSelector('[data-placebar]', { state: 'visible' });
  };
  /** Aim the camera, point at the target and click; answer the one question. → { read, at } */
  const clickFace = async (eye, target, { click = true, shot = '' } = {}) => {
    await page.evaluate(([e, t]) => window.bimcraftPlacing.look(e, t), [eye, target]);
    await page.waitForTimeout(600);
    const p = await page.evaluate((t) => window.bimcraftPlacing.screen(t), target);
    await page.mouse.move(p.x - 6, p.y - 4); await page.mouse.move(p.x, p.y, { steps: 3 });
    await page.waitForTimeout(350);
    const r = { read: await readout(), at: await page.evaluate(() => window.bimcraftPlacing.at()) };
    if (shot) await page.screenshot({ path: path.join(OUT, shot + '.png') });
    if (click) {
      const before = (await items()).length;
      await page.mouse.down(); await page.mouse.up();
      await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
      await page.keyboard.press('Enter');
      await page.waitForFunction((n) => window.bimcraftPlacing.items().length > n, before);
      await page.waitForTimeout(900);
    }
    return r;
  };
  const newest = async () => (await items()).sort((a, b) => b.id - a.id)[0];
  const tiltOf = (it) => Math.acos(Math.max(-1, Math.min(1, it.z[2]))) * 180 / Math.PI;
  const stop = async () => { await page.click('[data-place-stop]'); await page.waitForTimeout(300); };

  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await open(IFC);
  await view('3d');
  const kept = {};

  await step('1. Mount On a face, a column side: it stands off the face, turned to it', async () => {
    await startItem();
    await page.selectOption('[data-place-mount]', 'face');
    await page.waitForTimeout(400);
    ok(/Point at any face/.test(await status()), 'the status says what Face does and switches off', await status());
    ok(await page.isDisabled('[data-place-snap]') && await page.isDisabled('[data-place-xy]'), 'Wall snap and typed X, Y are off');
    const r = await clickFace([16000, 2000, 900], [9250, 2000, 900], { shot: '1-ghost-column' });
    ok(/on a face tilted 90/.test(r.read), 'readout: ' + r.read);
    const it = await newest();
    ok(near(it.z[0], 1, 1e-6) && near(it.z[2], 0, 1e-6), 'its Z points out of the east face', it);
    ok(near(it.o[0], 9250, 2) && near(it.o[1], 2000, 40) && near(it.o[2], 900, 40), 'its base is on the face', it.o.map(Math.round));
    kept.column = it;
    await page.screenshot({ path: path.join(OUT, '1-placed-column.png') });
  });

  await step('2a. a sloped roof face: it tilts to the slope', async () => {
    const r = await clickFace([3000, -9000, 14000], [3000, 1000, 4300], { shot: '2-ghost-roof' });
    const it = await newest();
    ok(near(tiltOf(it), 35, 0.2) && it.z[1] < 0, 'tilted ' + tiltOf(it).toFixed(2) + '° like the 35° roof, facing south; ' + r.read, it);
    ok(near(it.x[2], 0, 1e-6), 'its X stays level');
    kept.roof = it;
    await page.screenshot({ path: path.join(OUT, '2-placed-roof.png') });
  });

  await step('2b. the underside of a floor: it hangs', async () => {
    const r = await clickFace([3000, 1200, -9000], [3000, 2500, 2850], { shot: '3-ghost-under' });
    const it = await newest();
    ok(near(it.z[2], -1, 1e-6), 'its Z points down; ' + r.read, it);
    ok(it.o[2] > 2000 && it.o[2] < 3050, 'at the underside of the floor', it.o.map(Math.round));
    kept.under = it;
    await page.screenshot({ path: path.join(OUT, '3-placed-under.png') });
  });

  await step('4a. one Undo removes the last one', async () => {
    await stop();
    const n = (await items()).length;
    await page.keyboard.press('Control+z');
    await page.waitForFunction((m) => window.bimcraftPlacing.items().length === m, n - 1);
    ok(true, 'one Ctrl+Z took the hung item away (' + n + ' → ' + (n - 1) + ')');
    await page.waitForTimeout(3000);   // the model is loading again after the Undo
    await page.keyboard.press('Control+y');
    await page.waitForFunction((m) => window.bimcraftPlacing.items().length === m, n);
    ok(true, 'Redo brings it back');
    await page.waitForTimeout(800);
    const back = (await items()).find((i) => near(i.z[2], -1, 1e-6));
    ok(!!back, 'still hanging after Redo');
  });

  await step('the plan view of the tilted items draws', async () => {
    const before = issues.length;
    await view('plan');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '4-plan.png') });
    ok(issues.length === before, 'no error drawing the plan', issues.slice(before));
    await view('3d');
  });

  await step('3. Save as IFC and reopen: position, tilt and class are kept', async () => {
    const before = await items();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-save]')]);
    const file = path.join(OUT, 'saved.ifc');
    await dl.saveAs(file);
    await page.reload({ waitUntil: 'networkidle' });
    await open(file);
    const after = await items();
    ok(after.length === before.length && after.length === 3, 'three items in the reopened file', after.length);
    for (const b of before) {
      const a = after.find((i) => i.o.every((v, k) => near(v, b.o[k], 0.01)));
      ok(!!a && a.z.every((v, k) => near(v, b.z[k], 1e-6)) && a.x.every((v, k) => near(v, b.x[k], 1e-6)) && a.cls === b.cls, 'same place, tilt and class ' + b.cls + ' (tilt ' + Math.round(tiltOf(b)) + '°)', { b, a });
    }
  });

  await step('4b. floor and ceiling placing as before', async () => {
    await view('3d');
    await startItem();
    ok(await page.inputValue('[data-place-mount]') === 'floor', 'Mount starts on the floor');
    const p = await page.$eval('[data-canvas]', (c) => { const r = c.getBoundingClientRect(); return { x: r.x + r.width * 0.5, y: r.y + r.height * 0.5 }; });
    for (const mount of ['floor', 'ceiling']) {
      await page.selectOption('[data-place-mount]', mount);
      const n = (await items()).length;
      await page.mouse.move(p.x - 30, p.y); await page.mouse.move(p.x + (mount === 'floor' ? 0 : 40), p.y, { steps: 3 });
      await page.waitForTimeout(350);
      ok(!/on a face/.test(await readout()), mount + ': the usual readout: ' + await readout());
      await page.mouse.down(); await page.mouse.up();
      await page.waitForSelector('dialog.bc-dialog [data-ask-number]');
      await page.keyboard.press('Enter');
      await page.waitForFunction((m) => window.bimcraftPlacing.items().length > m, n);
      await page.waitForTimeout(900);
      const it = await newest();
      ok(near(it.z[2], 1, 1e-9), mount + ': upright', it);
      if (mount === 'floor') ok(near(it.o[2], 0, 1), 'floor: on the level', it.o.map(Math.round));
      else ok(it.o[2] > 1000, 'ceiling: up at the ceiling', it.o.map(Math.round));
    }
    await stop();
  });

  await step('4c. wall hosting (Wall snap) as before', async () => {
    await view('3d');
    await startItem();
    await page.selectOption('[data-place-mount]', 'floor');
    console.log('   DBG storeys', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-placebar] select')].map((s) => [s.getAttribute('data-place-storey') !== null, s.className, s.value, [...s.options].map((o) => o.value + ':' + o.textContent)]))));
    await page.waitForTimeout(500);   // the placing bar is drawn again after the Mount box
    if (await page.getAttribute('[data-place-snap]', 'aria-pressed') !== 'true') await page.$eval('[data-place-snap]', (b) => b.click());
    await page.waitForTimeout(300);
    await page.evaluate(() => window.bimcraftPlacing.look([3000, 2490, 20000], [3000, 2500, 0]));
    await page.waitForTimeout(600);
    const p = await page.evaluate(() => window.bimcraftPlacing.screen([500, 2500, 0]));
    await page.mouse.move(p.x + 4, p.y); await page.mouse.move(p.x, p.y, { steps: 3 });
    await page.waitForTimeout(400);
    const at = await page.evaluate(() => window.bimcraftPlacing.at());
    ok(!!at && at.snapped, 'the ghost snaps to the wall: ' + await readout(), [at, await status(), await page.getAttribute('[data-place-snap]', 'aria-pressed')]);
    await stop();
  });

  ok(!issues.length, 'no console or page errors', issues.slice(0, 6));
} finally {
  await browser.close();
}
console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);

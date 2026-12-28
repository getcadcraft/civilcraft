#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/civilcraft-test/fixtures/element-views.civilcraft.json
/**
 * browser-element-views.mjs: element styles (FX.1401) in the profile, cross section and 3D views of /lab/civilcraft. The fixture gives each
 * element a loud color of its own; each view's canvas is searched for those colors (pixels near the color) and photographed.
 *   tools/gpu-remote/run.sh --session civil-fx1401 --lab --timeout 600 -- tools/civilcraft-test/browser-element-views.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = process.env.CC_SHOTS || path.resolve('tmp/shots/civilcraft-element-views');
fs.mkdirSync(SHOTS, { recursive: true });
const project = fs.readFileSync(path.join(HERE, 'fixtures/element-views.civilcraft.json'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
const COLORS = { ground: '#00c000', active: '#ff00ff', feature: '#ff8000', alignment: '#0000ff', feature_point: '#ff0000', base: '#ffff00' };
const browser = await launch({ webgl: true });
const problems = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('civilcraft.view3d', JSON.stringify({ show: { cbodies: true, roads: false }, color: 'single' })); } catch { /* */ } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  const E = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms = 500) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
  const cmd = async (c) => { await E((c) => window.civilcraft.command(c), c); await wait(900); };
  /** Pixels near each color on the canvases inside `sel`. */
  const count = (sel) => E(([sel, colors]) => {
    const root = document.querySelector(sel);
    const out = Object.fromEntries(Object.keys(colors).map((k) => [k, 0]));
    for (const c of root?.querySelectorAll('canvas') || []) {
      if (!c.width || !c.height) continue;
      const t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
      const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, t.width, t.height).data;
      const want = Object.entries(colors).map(([k, h]) => [k, parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 200) continue;
        for (const [k, r, gr, b] of want) if (Math.abs(d[i] - r) < 40 && Math.abs(d[i + 1] - gr) < 40 && Math.abs(d[i + 2] - b) < 40) out[k]++;
      }
    }
    return out;
  }, [sel, COLORS]);

  await page.goto(BASE + '/lab/civilcraft?workspace=classic', { waitUntil: 'networkidle' });
  await wait(800);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await wait(150); }
  await page.waitForFunction(() => window.civilcraft?.project);
  await E(async (f) => { window.civilcraft.project.saved = window.civilcraft.project.version; await window.civilcraft.openText(f, 'views.civilcraft.json'); }, project);
  await wait(2000);
  if (await page.$('.nh-offer [data-k="no"]')) { await page.click('.nh-offer [data-k="no"]'); await wait(200); }
  await E(() => window.civilcraft.command('fit')); await wait();
  await shot('00-plan');

  console.log('profile');
  await E(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await wait();
  await cmd('profile'); await wait(800);
  const p = await count('[data-profile-panel]');
  console.log('  info ' + JSON.stringify(p));
  ok(p.ground > 100, 'profile: the existing ground takes its style', p);
  ok(p.active > 100, 'profile: the design profile takes its style', p);
  ok(p.feature > 50, 'profile: the feature line takes its style', p);
  await page.locator('[data-profile-panel]').screenshot({ path: path.join(SHOTS, '01-profile.png') });
  await cmd('profile');

  console.log('cross section');
  await cmd('sections'); await wait(800);
  await page.locator('[data-sec-next]').click(); await wait(300); await page.locator('[data-sec-next]').click(); await wait(600);
  const s = await count('[data-sections-panel]');
  console.log('  info ' + JSON.stringify(s));
  ok(s.ground > 100, 'section: the existing ground takes its style', s);
  ok(s.base > 300, 'section: the styled component is filled with its style', s);
  ok(s.feature_point > 10, 'section: the template point mark takes its Template feature color', s);
  await page.locator('[data-sections-panel]').screenshot({ path: path.join(SHOTS, '02-section.png') });
  await cmd('sections');

  console.log('3D');
  await E(() => window.civilcraft.select(null)); await wait(300);   // a selected alignment tints its corridor in the selection color
  await cmd('view3d'); await wait(4000);
  const hues = async (png) => E(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 48, c.width, c.height - 48).data, out = { alignment: 0, feature: 0, feature_point: 0, base: 0, active: 0 };   // below the panel's bar
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      if (B > 180 && R < 90 && G < 90) out.alignment++;
      else if (R > 200 && G > 100 && G < 190 && B < 110) out.feature++;
      else if (R > 190 && G < 80 && B < 80) out.feature_point++;
      else if (R > 110 && G > 110 && B < 0.45 * G) out.base++;
      else if (R > 110 && B > 110 && G < 0.45 * R) out.active++;
    }
    return out;
  }, png.toString('base64'));
  let v = await hues(await page.locator('[data-view3d]').screenshot());
  console.log('  info ' + JSON.stringify(v));
  await page.locator('[data-view3d]').screenshot({ path: path.join(SHOTS, '03-3d.png') });
  const sel = page.locator('[data-view3d] select').first();
  for (const [value, n] of [['front', '04-3d-front'], ['top', '05-3d-top']]) {
    const opts = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value));
    const want = opts.find((o) => o.toLowerCase().includes(value));
    if (!want) { console.log('  info views: ' + opts.join(',')); continue; }
    await sel.selectOption(want); await wait(1500);
    const box = await page.locator('[data-view3d]').boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.5);
    for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -200); await wait(150); }
    await wait(1200);
    const more = await hues(await page.locator('[data-view3d]').screenshot({ path: path.join(SHOTS, n + '.png') }));
    for (const k of Object.keys(more)) v[k] = Math.max(v[k], more[k]);
  }
  console.log('  info ' + JSON.stringify(v));
  ok(v.alignment > 30, '3D: the alignment takes its style', v);
  ok(v.feature > 10, '3D: the feature line takes its style', v);
  ok(v.feature_point > 30, '3D: the corridor line of a styled template point takes its color', v);
  ok(v.base > 100, '3D: the component solid takes its style color', v);
  ok(v.active > 30, '3D: the pad wall takes its Pad wall color', v);   // #ff00ff, the wall's color in 3D (the profile's is the same)
  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 8));
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + (e.stack || e.message).slice(0, 900));
  console.log('  problems: ' + JSON.stringify(problems.slice(0, 8)));
} finally { await browser.close(); }
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

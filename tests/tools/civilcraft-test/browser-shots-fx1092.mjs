#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// lane: heavy
// gpu-with: fixtures/showcase/civilcraft-hillside.civilcraft.json
// time-limit: 600
/**
 * browser-shots-fx1092.mjs — pictures for FX.1092 and the 3D shading rows: the Cedar Ridge model in CivilCraft's 3D view with "Cut and fill" on, at twice the
 * pixels, close to a pad corner and over the road, with Sun on and off and Render on. Writes tmp/shots/fx1092/*.png; LOOK at them (no pass or fail).
 *   tools/gpu-remote/run.sh --session <name> --lab --timeout 600 -- tools/civilcraft-test/browser-shots-fx1092.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { launch, labCookie, BASE } = await import(pathToFileURL(path.join(REPO, 'tools/gpu-remote/browser.mjs')).href);
const OUT = path.join(REPO, 'tmp/shots/fx1092'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FILE = path.join(REPO, 'fixtures/showcase/civilcraft-hillside.civilcraft.json');
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-fit', 'never'); } catch (e) { /* none */ } });
  const page = await ctx.newPage(); page.setDefaultTimeout(180000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/civilcraft?shot=1&workspace=pro-cad1`, { waitUntil: 'load', timeout: 180000 }); await sleep(3000);
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await sleep(150); }
  await page.waitForFunction(() => window.civilcraft?.project && window.civilcraft.openText, null, { timeout: 120000 });
  await page.evaluate(([t, n]) => window.civilcraft.openText(t, n), [fs.readFileSync(FILE, 'utf8'), path.basename(FILE)]);
  await page.waitForFunction(() => window.civilcraft.project.points.length > 0, null, { timeout: 120000 }); await sleep(2500);
  await page.evaluate(() => window.civilcraft.command('view3d')); await sleep(7000);
  await page.selectOption('[data-3d-color]', 'cutfill'); await sleep(3000);
  // close the side panel so the view is wide
  const cam = (c) => page.evaluate((c) => { const v = window.civilcraft.view3d, k = v.view.cam, sc = v.scene, ex = v.state.exag; const t = [c.t[0] - sc.origin.x, c.t[1] - sc.origin.y, (c.t[2] - sc.origin.z) * ex]; k.target = t; k.eye = [t[0] + c.d[0], t[1] + c.d[1], t[2] + c.d[2] * ex / 5]; v.view.invalidate(); }, c);
  const pad = await page.evaluate(() => { const p = window.civilcraft.project.state.pads?.[0] || window.civilcraft.project.pads?.()?.[0]; const q = p?.pts?.[0]; return q ? { x: q.x, y: q.y, z: p.z } : null; });
  console.log('pad corner', JSON.stringify(pad));
  const shoot = async (n) => { await sleep(2500); await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('wrote', n); };
  const click = (name) => page.locator('[data-view3d]').getByText(name, { exact: true }).first().click();
  await page.selectOption('[data-3d-exag]', '2'); await sleep(2500);
  if (pad) {
    await cam({ t: [pad.x, pad.y, pad.z], d: [-60, -90, 70] }); await shoot('pad-plain');
    await click('Sun'); await sleep(2500); await shoot('pad-sun');
    await click('Render'); await sleep(3000); await shoot('pad-sun-render');
    await cam({ t: [pad.x + 40, pad.y + 40, pad.z], d: [-30, -45, 40] }); await shoot('pad-sun-render-close');
    await click('Sun'); await sleep(1500); await shoot('pad-render-close');
  }
  console.log('errors', JSON.stringify(errs));
} finally { await browser.close(); }
console.log('\n0 passed, 0 failed (pictures only)');

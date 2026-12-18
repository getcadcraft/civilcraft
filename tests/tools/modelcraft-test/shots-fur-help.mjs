#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// Step pictures for the help topic modelcraft/fur-and-hair, "Worked example: a furry ball" (MW.984), from /lab/modelcraft.
//   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw984doc --lab --timeout 280 -- tools/modelcraft-test/shots-fur-help.mjs
// Writes tmp/shots/fur-help/fur-and-hair-<n>.png; convert to public_html/assets/help/img/modelcraft/*.webp.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/fur-help');
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({ webgl: true, webgpu: true });
let page;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror ' + e.message));
  const wait = (ms = 700) => page.waitForTimeout(ms);
  await page.goto(BASE + '/lab/modelcraft?shot=1&workspace=pro-cad1', { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => window.modelcraft?.view);
  await wait(2500);
  for (const name of ['Skip the tour', 'No thanks']) await page.getByRole('button', { name, exact: true }).first().click({ timeout: 4000 }).catch(() => {});
  await page.locator('[data-guide-close]').first().click({ timeout: 2000 }).catch(() => {});
  const tidy = () => page.evaluate(() => { document.querySelectorAll('.nh-offer').forEach((n) => n.remove()); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  // the orange ring and step disc of the other tutorials
  const ring = (loc, n) => loc.first().boundingBox().then((b) => { if (!b) throw new Error('no box for step ' + n); return page.evaluate(([b, n]) => {
    const add = (css, text) => { const d = document.createElement('div'); d.dataset.ring = ''; d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;' + css; d.textContent = text || ''; (document.querySelector('dialog[open]') || document.body).appendChild(d); };
    add(`left:${b.x - 5}px;top:${b.y - 5}px;width:${b.width + 10}px;height:${b.height + 10}px;border:4px solid #e8590c;border-radius:8px`);
    add(`left:${b.x - 19}px;top:${b.y - 19}px;width:28px;height:28px;border-radius:50%;background:#e8590c;color:#fff;font:700 16px/28px system-ui;text-align:center`, String(n));
  }, [b, n]); });
  const shot = async (n) => { await tidy(); await wait(900); await page.screenshot({ path: path.join(OUT, `fur-and-hair-${n}.png`) }); await page.evaluate(() => document.querySelectorAll('[data-ring]').forEach((d) => d.remove())); console.log('shot', n); };
  const screen = (p) => page.evaluate((p) => { const s = window.modelcraft.cam.project(p), r = document.querySelector('[data-gl]').getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, p);
  const drag = async (from, to) => { const A = await screen(from), B = await screen(to); await page.mouse.move(...A); await page.mouse.down(); await page.mouse.move(...B, { steps: 30 }); await page.mouse.up(); await wait(600); };
  const view = (box, persp) => page.evaluate(([box, persp]) => { const mc = window.modelcraft; mc.cam.persp = persp; mc.cam.standard('front', box); mc.view.invalidate(); }, [box, persp]);

  await page.mouse.click(1000, 800); await wait();   // closes the "Start modeling" card
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click({ timeout: 1500 }).catch(() => {});
  // a ball: the Shapes shelf (as in the Shapes help topic): Sphere, then one click on the ground
  await page.evaluate(() => window.modelcraft.tools.set('shapes')); await wait();
  await page.getByRole('button', { name: 'Sphere', exact: true }).filter({ visible: true }).last().click(); await wait();
  const gl = await page.locator('[data-gl]').boundingBox();
  await page.mouse.move(gl.x + gl.width * 0.62, gl.y + gl.height * 0.72, { steps: 8 }); await wait(400);
  await page.mouse.down(); await wait(120); await page.mouse.up(); await wait(900);
  await page.screenshot({ path: path.join(OUT, 'place.png') });
  await page.keyboard.press('Escape'); await page.keyboard.press('Space'); await wait();
  const got = await page.evaluate(() => { const mc = window.modelcraft, ids = [...mc.model.root.insts.keys()]; mc.host.setSel([{ t: 'i', id: ids.at(-1) }]); mc.host.changed(); return { n: ids.length, box: mc.model.bbox() }; });
  console.log('placed', JSON.stringify(got));
  const { min, max } = got.box, cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2, r = (max[2] - min[2]) / 2, cz = min[2] + r;
  const frame = { min: [cx - r * 1.9, cy - r, min[2] - r * 0.3], max: [cx + r * 1.9, cy + r, max[2] + r * 0.3] };
  await view(frame, false); await wait();
  // the ribbon has no Grow menu: right-click the selected ball, Fur and hair
  await page.locator('.ws-ribbon-tabs').getByRole('tab', { name: 'Make', exact: true }).click(); await wait(400);
  const mid = await screen([cx, cy - r, cz]);
  await page.mouse.click(...mid, { button: 'right' }); await wait(700);
  await page.screenshot({ path: path.join(OUT, 'context.png') });
  await page.getByRole('menuitem', { name: 'Fur and hair' }).filter({ visible: true }).first().click({ timeout: 8000 });
  await page.waitForSelector('[data-fur]', { timeout: 15000 });
  await view(frame, false); await wait(1200);
  await page.locator('#mc-fur-length').evaluate((e) => e.scrollIntoView({ block: 'center' })); await wait();
  await ring(page.locator('#mc-fur-length'), 1); await shot(1);

  const front = (fx, fz) => [cx + fx * r, cy - r * 0.93, cz + fz * r];
  await page.click('[data-fur-tool="comb"]'); await wait();
  for (const z of [0.3, 0, -0.3]) await drag(front(-0.65, z), front(0.65, z));
  await page.mouse.move(1000, 850);
  await ring(page.locator('[data-fur-tool="comb"]'), 2); await shot(2);

  await page.evaluate(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()].at(-1) }]); mc.host.changed(); });
  await page.waitForSelector('[data-fur]');
  await page.click('[data-fur-tool="length"]'); await wait();
  await drag(front(-0.25, 0.5), front(0.25, 0.5)); await drag(front(-0.25, 0.4), front(0.25, 0.4));
  await page.mouse.move(1000, 850);
  await ring(page.locator('[data-fur-tool="length"]'), 3); await shot(3);

  await page.evaluate(() => { const mc = window.modelcraft; mc.tools.set('select'); });
  await view(frame, true); await wait();
  await page.evaluate(() => document.querySelector('[data-export="render"]').click());   // the same command from any layout
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-quality]', 'draft').catch(() => {});
  await page.selectOption('[data-render-mode]', 'hq');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 150000 });
  console.log(await page.textContent('[data-render-status]'));
  const data = await page.evaluate(async () => [...new Uint8Array(await (await (await fetch(document.querySelector('[data-render-image]').src)).blob()).arrayBuffer())]);
  fs.writeFileSync(path.join(OUT, 'fur-and-hair-4.png'), Buffer.from(data));
  console.log('shot 4');
} catch (e) {
  console.log('FAILED ' + e.message);
  await page?.screenshot({ path: path.join(OUT, 'fail.png') });
  process.exitCode = 1;
} finally { await browser.close(); }

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * render-mw1145.mjs — 0.16 MW.1145 in the real lab ModelCraft page: Paint colors' Linear edge, and the painted colors in a rendered
 * picture. A subdivided sphere (Mesh workspace) is filled white, a red Linear dab goes on its middle; the picture rendered in the High
 * quality mode (the WGSL tracer on the graphics card) has the red in the middle and a white sphere around it; Show › Off renders without
 * the paint; Colors alone renders the same as Over; the file saved and opened again renders the same.
 *   node tools/gpu-remote/render-mw1145.mjs [--mode hq|fast] [--shots dir]
 *   on the GPU workstation: tools/gpu-remote/run.sh --session mw1145 --lab -- tools/gpu-remote/render-mw1145.mjs --mode hq
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from './browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const MODE = arg('--mode', 'hq'), SHOTS = path.resolve(arg('--shots', path.join(REPO, 'tmp/shots/mw1145')));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({ webgl: true, webgpu: MODE === 'hq' });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 300) => page.waitForTimeout(ms);
const set = async (id, v) => { await page.selectOption(id, v); await wait(150); };
const num = async (id, v) => { await page.fill(id, String(v)); await page.press(id, 'Tab'); await wait(150); };
const stroke = async (x0, y0, x1, y1, n = 14) => { await page.mouse.move(x0, y0); await page.mouse.down(); for (let i = 1; i <= n; i++) { await page.mouse.move(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); await wait(16); } await page.mouse.up(); await wait(); };
const centre = () => page.evaluate(() => { const b = document.querySelector('[data-over]').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
const clear = () => page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); });

/** Render with the dialog as it is → {status, red, white, n}: the picture's reddish and neutral light pixels. */
async function render() {
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 900000 });
  const status = await page.textContent('[data-render-status]');
  const stats = await page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]');
    if (!img) return null;
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let red = 0, mid = [0, 0, 0], midN = 0;
    for (let y = 0; y < bmp.height; y++) for (let x = 0; x < bmp.width; x++) {
      const i = (y * bmp.width + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
      if (r > 60 && r > 1.7 * gg && r > 1.7 * b) red++;
      if (Math.abs(x - bmp.width / 2) < bmp.width * 0.02 && Math.abs(y - bmp.height / 2) < bmp.height * 0.02) { mid[0] += r; mid[1] += gg; mid[2] += b; midN++; }
    }
    return { w: bmp.width, h: bmp.height, red, mid: mid.map((v) => Math.round(v / midN)) };
  });
  return { status, ...stats };
}
async function openDialogAndSet() {
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-size]', 'view');
  await page.selectOption('[data-render-mode]', MODE).catch(() => {});
  await page.selectOption('[data-render-quality]', 'draft');
}
const closeDialog = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('[data-render-dialog][open]')).catch(() => {}); await wait(200); };
try {
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
  await clear();
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.selectOption('[data-workspace]', 'mesh'); await wait();
  await page.click('[data-mesh-add="uvsphere"]'); await wait();
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-all'));
  await page.click('[data-cmd="mesh-subdivide"]'); await wait(600);
  await page.keyboard.press('Escape'); await page.click('button:has-text("Extents")'); await wait();
  await page.click('[data-cmd="mesh-paintcolors"]'); await wait();
  const edges = await page.$$eval('#mc-colors-edge option', (os) => os.map((o) => o.value + '=' + o.textContent.trim()));
  ok(edges.join() === 'soft=Soft,linear=Linear,even=Even,hard=Hard faces', 'the Edge list: Soft, Linear, Even, Hard faces', edges.join(' '));
  await page.fill('#mc-colors-color', '#ffffff'); await page.click('[data-colors="fill"]'); await wait();
  await page.fill('#mc-colors-color', '#ff0000'); await set('#mc-colors-edge', 'linear'); await num('#mc-colors-radius', 60);
  const o = await centre();
  await page.mouse.move(o.x, o.y); await page.waitForTimeout(100);
  const ring = await page.evaluate(() => window.modelcraft.tools.tool.set.edge);
  await stroke(o.x - 30, o.y, o.x + 30, o.y, 10);
  const w = await page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.mesh && x.mesh.faceCount), m = d.mesh, a = m.attrArray('color'); let mixed = 0, red = 0, white = 0; for (let h = 0; h < m.nh; h++) { if (m.heDead(h)) continue; const g = a[h * 4 + 1]; if (g < 0.3) red++; else if (g > 0.99) white++; else mixed++; } return { mixed, red, white }; });
  ok(ring === 'linear' && w.mixed > 0 && w.red > 0 && w.white > 0, 'a Linear dab: red in the middle, a blend, white outside', JSON.stringify(w));
  await page.screenshot({ path: path.join(SHOTS, '01-linear-dab.png') });
  await page.keyboard.press('Escape'); await wait();
  console.log('   ' + await machine(page));
  await openDialogAndSet();
  const over = await render();
  await page.screenshot({ path: path.join(SHOTS, '02-render-over.png') });
  ok(/^Done/.test(over.status), MODE + ' rendered', over.status.slice(0, 90));
  ok(over.red > 150 && over.mid[0] > 1.7 * over.mid[1], MODE + ': the painted middle is red in the picture', 'red pixels ' + over.red + ', middle ' + over.mid);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-render-save]')]);
  await dl.saveAs(path.join(SHOTS, 'over-' + MODE + '.png'));
  await closeDialog();
  // the 3D view's switch: Colors alone renders like Over (a render has no look of its own for it), Off renders without the paint
  await page.click('[data-cmd="mesh-paintcolors"]'); await wait();
  await set('#mc-colors-show', 'alone'); await page.keyboard.press('Escape'); await wait();
  await openDialogAndSet();
  const alone = await render();
  ok(alone.red > 150 && Math.abs(alone.red - over.red) < 0.15 * over.red + 20, MODE + ': Colors alone renders as Over', 'red ' + alone.red + ' vs ' + over.red);
  await closeDialog();
  await page.click('[data-cmd="mesh-paintcolors"]'); await wait();
  await set('#mc-colors-show', 'off'); await page.keyboard.press('Escape'); await wait();
  await openDialogAndSet();
  const off = await render();
  await page.screenshot({ path: path.join(SHOTS, '03-render-off.png') });
  ok(off.red < 10 && !(off.mid[0] > 1.7 * off.mid[1]), MODE + ': Off renders without the painted colors', 'red pixels ' + off.red + ', middle ' + off.mid);
  await closeDialog();
  await page.click('[data-cmd="mesh-paintcolors"]'); await wait();
  await set('#mc-colors-show', 'over'); await page.keyboard.press('Escape'); await wait();
  // save, reopen, render again: the same picture
  const saved = path.join(SHOTS, 'painted.modelcraft');
  fs.writeFileSync(saved, await page.evaluate(() => JSON.stringify(window.modelcraft.model.toJSON())));
  await page.reload({ waitUntil: 'networkidle' });
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await clear();
  await page.setInputFiles('[data-file-open]', saved); await wait(800);
  if (await page.$('dialog[open] button[value="discard"]')) { await page.click('dialog[open] button[value="discard"]'); await wait(800); }
  await page.click('button:has-text("Extents")'); await wait();
  await openDialogAndSet();
  const again = await render();
  ok(again.red > 150 && Math.abs(again.red - over.red) < 0.15 * over.red + 20, MODE + ': saved, opened again, rendered: the same red', 'red ' + again.red + ' vs ' + over.red);
  await page.screenshot({ path: path.join(SHOTS, '04-render-reopened.png') });
} catch (e) { ok(false, 'the run stopped: ' + e.message); try { await page.screenshot({ path: path.join(SHOTS, 'error.png') }); } catch { /* */ } }
ok(!problems.length, 'no console errors', problems.slice(0, 3).join(' | '));
console.log(`\nrender-mw1145 ${MODE}: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

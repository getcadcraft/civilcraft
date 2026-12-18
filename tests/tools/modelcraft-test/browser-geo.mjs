#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-geo.mjs — color by height, slope and position (shading/geo.js) in a real page at /lab/modelcraft: a bumpy terrain,
 * the ready terrain material, the same colors in the shaded view, a fast render and a high-quality render; the object moved up
 * with Measured from = Object (colors stay) and World (colors change).
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw928 --lab --timeout 280 -- tools/modelcraft-test/browser-geo.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { terrainItem } from './pt-scenes.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/geo');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const withModule = (page, re, fn, a) => page.evaluate(async ({ re, src, a }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const url = Object.entries(map).find(([k]) => new RegExp(re).test(k))?.[1];
  const M = await import(url);
  // eslint-disable-next-line no-new-func
  return new Function('M', 'mc', 'a', 'return (' + src + ')(M, mc, a)')(M, window.modelcraft, a);
}, { re: re.source, src: fn.toString(), a });

/**
 * A picture of the terrain from straight above → the color class at its middle (the hill's top), 0.55 (its side) and 0.85 (the
 * plain) of the way out in four directions. The terrain's extent is that of the colored (green) or, with no green, any non-background pixels.
 */
async function sample(page, png, name) {
  fs.writeFileSync(path.join(OUT, name + '.png'), png);
  return page.evaluate(async (b64) => {
    const bm = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d');
    g.drawImage(bm, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const at = (x, y) => { const k = (Math.round(y) * c.width + Math.round(x)) * 4; return [d[k], d[k + 1], d[k + 2]]; };
    const cls = ([r, gg, b]) => (gg > r + 10 && gg > b + 10 ? 'green' : Math.max(r, gg, b) - Math.min(r, gg, b) < 40 ? (r + gg + b) / 3 > 190 ? 'white' : 'gray' : 'other');
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    // the terrain's square: columns and rows with many such pixels (a thin colored axis line does not count). With no green
    // (all snow) the square is the one of anything that differs from the corner's background.
    const bg = at(4, c.height - 4);
    for (const is of [(p) => cls(p) === 'green', (p) => Math.max(...p) - Math.min(...p) < 30 && Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]) > 40]) {
      const cols = new Map(), rows = new Map();
      for (let y = 6; y < c.height - 6; y += 2) for (let x = 0; x < c.width; x += 2) if (x > c.width * 0.2 && x < c.width * 0.8 && is(at(x, y))) { cols.set(x, (cols.get(x) || 0) + 1); rows.set(y, (rows.get(y) || 0) + 1); }
      for (const [x, n] of cols) if (n > 30) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      for (const [y, n] of rows) if (n > 30) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 - x0 > 100 && y1 - y0 > 100) break;
      x0 = y0 = 1e9; x1 = y1 = -1;
    }
    return { box: x1 < 0 ? null : [x0, y0, x1, y1], w: c.width, h: c.height, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, half: (x1 - x0) / 2,
      at: x1 < 0 ? null : [0, 0.55, 0.85].map((f) => {
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
        const px = [[f, 0], [-f, 0], [0, f], [0, -f]].map(([a, b]) => at(cx + a * hx, cy + b * hy));
        return { cls: [...new Set(px.map(cls))].join('+'), rgb: px[0].join(',') };
      }),
      middle: at(c.width / 2, c.height / 2).join(',') };
  }, png.toString('base64'));
}
const say = (s) => (s.at ? s.at.map((a, i) => ['top', 'side', 'plain'][i] + ' ' + a.cls + ' ' + a.rgb).join('; ') : 'no green anywhere; middle ' + s.middle);
const isSnow = (s) => !!s.at && s.at[2].cls === 'white' && s.at[0].cls === 'white';
const isTerrain = (s) => !!s.at && s.at[0].cls === 'white' && s.at[1].cls === 'gray' && s.at[2].cls === 'green';

const problems = [];
const browser = await launch({ webgpu: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  console.log(await machine(page));
  const item = terrainItem('', 32);
  const iid = await withModule(page, /\/modelcraft\/dev\/model\.js/, (M, mc, pos) => {
    const m = mc.model;
    const id = m.change('terrain', (mm) => {
      for (let i = 0; i < pos.length; i += 9) M.addPolygon(mm.root, [pos.slice(i, i + 3), pos.slice(i + 3, i + 6), pos.slice(i + 6, i + 9)]);
      // a level or sloping triangle drawn into a model may come out facing down: turn those up
      const up = (f) => { const v = f.loops[0].map((i) => mm.root.verts.get(i)); return v.reduce((s, a, k) => { const b = v[(k + 1) % v.length]; return s + (a[0] - b[0]) * (a[1] + b[1]); }, 0); };
      const down = [...mm.root.faces].filter(([, f]) => up(f) < 0).map(([k]) => k);
      M.reverseFaces(mm.root, down);
      return mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group', 'Terrain');
    });
    mc.host.changed(); mc.host.setSel([{ t: 'i', id }]);
    return id;
  }, item.pos);
  ok(!!iid, 'a bumpy terrain made into a group');
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.evaluate(() => window.modelcraft.setWorkspace('shading'));
  await page.waitForSelector('[data-shading-lib]');
  await page.selectOption('[data-shading-lib]', 'ready:terrain');
  await page.waitForTimeout(600);
  const note = await page.locator('[data-shading-geo]').textContent().catch(() => '');
  ok(/height/.test(note) && /slope/.test(note), 'the panel says what the material follows', note);
  await withModule(page, /\/modelcraft\/dev\/model\.js/, (M, mc, id) => mc.host.setSel([{ t: 'i', id }]), iid);
  await page.getByRole('button', { name: 'Paint with it' }).first().click();
  await page.waitForTimeout(600);
  const painted = await page.evaluate((id) => window.modelcraft.model.root.insts.get(id).color, iid);
  ok(/^mat:m/.test(painted || ''), 'Paint with it paints the terrain', String(painted));
  const options = await page.locator('[data-ne-add] option').evaluateAll((o) => o.map((x) => x.value));
  ok(['position', 'normal', 'height', 'slope'].every((k) => options.includes(k)), 'the four input nodes are in Add a node');
  await page.screenshot({ path: path.join(OUT, 'shading-workspace.png') });

  /** Back to modeling, seen from straight above (parallel), and a picture of the 3D view. */
  const topView = async (name) => {
    await page.evaluate(() => { const mc = window.modelcraft; mc.setWorkspace('model'); mc.host.setSel([]); });
    await page.waitForTimeout(300);
    await page.evaluate((id) => {
      const mc = window.modelcraft, i = mc.model.root.insts.get(id), z = i.m[14];
      mc.cam.persp = false; mc.cam.standard('top', { min: [-7, -7, z], max: [7, 7, z + 3.1] }); mc.view.style.edges = false; mc.view.style.grid = false; mc.view.style.axes = false; mc.view.invalidate();
    }, iid);
    await page.waitForTimeout(900);
    return sample(page, await page.locator('[data-gl]').first().screenshot(), name);
  };
  const s0 = await topView('view-object');
  ok(isTerrain(s0), 'shaded view: white top, gray sides, green plain', say(s0));

  const render = async (mode, name, snow = false) => {
    await page.evaluate(() => document.querySelector('[data-export="render"]').click());
    await page.waitForSelector('[data-render-go]');
    await page.selectOption('[data-render-mode]', mode);
    if (await page.locator('[data-render-ground]').isChecked()) await page.locator('[data-render-ground]').evaluate((e) => e.click());
    if (mode === 'hq') await page.evaluate(() => { for (const s of document.querySelectorAll('[data-render-dialog] select')) if ([...s.options].some((o) => o.value === '1') && [...s.options].some((o) => o.value === '60')) { s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
    await page.click('[data-render-go]');
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => /^(Done|Stopped)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 100000 }).catch(() => {});
    await page.waitForTimeout(500);
    const status = await page.locator('[data-render-status]').textContent();
    const s = await sample(page, await page.locator('[data-render-pic] canvas, [data-render-pic] img').first().screenshot(), name);
    await page.evaluate(() => { const d = document.querySelector('[data-render-dialog]'); d.close(); d.remove(); });
    ok(snow ? isSnow(s) : isTerrain(s), (mode === 'hq' ? 'Render' : 'Fast render') + (snow ? ': World, all above the snow line' : ': white top, gray sides, green plain'), say(s) + ' | ' + status);
  };
  await render('fast', 'render-fast');
  await render('hq', 'render-hq');

  // up 3 m
  await withModule(page, /\/modelcraft\/dev\/model\.js/, (M, mc, id) => {
    mc.model.change('up', (mm) => { const i = mm.root.insts.get(id), m = i.m.slice(); m[14] += 3; i.m = m; mm.root.v = (mm.root.v || 0) + 1; });
    mc.host.changed(); mc.view.invalidate();
  }, iid);
  const s1 = await topView('view-object-up');
  ok(isTerrain(s1), 'Object: moved up 3 m, the colors stay', say(s1));
  await page.evaluate(() => window.modelcraft.setWorkspace('shading'));
  await page.waitForSelector('.cc-ne-node[data-type="height"] select');
  for (const type of ['height', 'slope']) { await page.locator(`.cc-ne-node[data-type="${type}"] select`).first().selectOption('world'); await page.waitForTimeout(500); }
  const s2 = await topView('view-world-up');
  ok(isSnow(s2), 'World: the same object 3 m up is all above the snow line', say(s2));
  await render('fast', 'render-fast-world', true);
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);

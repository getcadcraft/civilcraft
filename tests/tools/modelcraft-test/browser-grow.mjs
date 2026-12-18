#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-grow.mjs — Grow (dev/grow/) in a real page at /lab/modelcraft: Broadleaf from the menu with seeds 7, 7, 8, the branch
 * angle and droop sliders dragged, a lawn on a 10 x 10 m face (count, frame time, Render), a vine along drawn lines,
 * save and reopen, Convert to mesh, the help topic.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw983 --lab --timeout 280 -- tools/modelcraft-test/browser-grow.mjs
 * (browser-pt.mjs --only planting renders the pt-scenes.mjs scene; give run.sh --with public_html/assets/apps/modelcraft/dev/grow)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/grow');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && r.status() !== 429) console.log('  http ' + r.status() + ' ' + r.url()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.modelcraft?.view);
    await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  };
  await open();
  console.log(await machine(page));

  /** The last grown object: its recipe, triangles and a sum over its points. */
  const facts = () => page.evaluate(() => {
    const mc = window.modelcraft, d = [...mc.model.defs.values()].filter((x) => x.grow).pop();
    if (!d) return null;
    const m = d.shown, b = m.bounds();
    let sum = 0;
    for (let v = 0; v < m.nv * 3; v++) sum += m.P[v] * ((v % 3) + 1);
    return { id: d.id, grow: { ...d.grow, tris: d.grow.tris?.length }, faces: m.faceCount, triangles: m.triangulate().tri.length / 3, sum, min: b?.min, max: b?.max, stored: d.mesh.faceCount };
  });
  const grow = async (kind) => {
    await page.click('[data-grow-menu] summary');
    await page.click('[data-grow-menu] [data-act="grow-' + kind + '"]');
    await page.waitForTimeout(500);
  };
  const type = async (sel, value) => { await page.locator(sel).fill(value); await page.locator(sel).press('Enter'); await page.waitForTimeout(350); };
  const frameAll = (dir) => page.evaluate((dir) => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), dir); mc.view.invalidate(); }, dir);
  const frames = () => page.evaluate(async () => {
    const mc = window.modelcraft, dt = [];
    let last = performance.now();
    for (let i = 0; i < 40; i++) {
      mc.cam.fit(mc.model.bbox(), [-0.6 + i * 0.004, -1, 0.45]); mc.view.invalidate();
      const now = await new Promise((r) => requestAnimationFrame(r));
      dt.push(now - last); last = now;
    }
    const s = dt.slice(3).sort((a, b) => a - b);
    return { median: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)] };
  });

  // ---- a tree, by seed ----
  await grow('broadleaf');
  await page.waitForSelector('[data-grow]');
  await type('#mc-grow-seed', '7');
  const a = await facts();
  ok(a?.grow.preset === 'broadleaf' && a.grow.seed === 7 && a.triangles > 1000 && a.stored === 0, 'Grow › Broadleaf, seed 7: a tree', a?.triangles + ' triangles');
  await type('#mc-grow-seed', '8');
  const b = await facts();
  ok(b.triangles !== a.triangles, 'seed 8 is different', b.triangles + ' triangles');
  await type('#mc-grow-seed', '7');
  const c = await facts();
  ok(c.triangles === a.triangles && c.sum === a.sum, 'seed 7 again: the same triangle count and points', c.triangles + ' triangles');
  await frameAll([-0.6, -1, 0.3]); await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, '1-tree.png') });

  // ---- the sliders, dragged with the mouse ----
  for (const [id, key] of [['#mc-grow-angle', 'angle'], ['#mc-grow-droop', 'droop']]) {
    await page.locator(id).scrollIntoViewIfNeeded();
    const before = await facts(), r = await page.locator(id).boundingBox();
    const x = (f) => r.x + r.width * f, y = r.y + r.height / 2;
    await page.mouse.move(x(0.5), y); await page.mouse.down();
    await page.mouse.move(x(0.7), y, { steps: 4 }); await page.waitForTimeout(250);
    const mid = await facts();
    await page.mouse.move(x(0.92), y, { steps: 4 }); await page.waitForTimeout(250);
    const further = await facts();
    await page.mouse.up(); await page.waitForTimeout(400);
    const after = await facts();
    ok(mid.sum !== before.sum && further.sum !== mid.sum && further.grow[key] > mid.grow[key], key + ' slider changes the tree while it is dragged', before.grow[key] + ' → ' + mid.grow[key] + ' → ' + further.grow[key]);
    ok(after.sum === further.sum, key + ': kept when let go');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
    const back = await facts();
    ok(back.sum === before.sum, key + ': one undo step', String(back.grow[key]));
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()].pop() }]); mc.host.changed(); });
    await page.waitForSelector('[data-grow]');
  }
  const made = await page.locator('[data-grow-made]').textContent();
  ok(/triangles/.test(made), 'the panel counts what was made', made);

  // ---- the other plants ----
  for (const kind of ['conifer', 'shrub', 'palm']) {
    await open();
    await grow(kind);
    const f = await facts();
    ok(f?.grow.preset === kind && f.triangles > 300, 'Grow › ' + kind, f?.triangles + ' triangles');
    await frameAll([-0.6, -1, 0.3]); await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, '1-' + kind + '.png') });
  }

  // ---- a lawn on a 10 x 10 m face ----
  await open();
  await page.evaluate(() => window.modelcraft.view && document.querySelector('[data-views], body'));
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = false; mc.cam.standard('top', { min: [-2, -2, 0], max: [12, 12, 0] }); mc.view.invalidate(); });
  const screen = (p) => page.evaluate((p) => { const s = window.modelcraft.cam.project(p), r = document.querySelector('[data-gl]').getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, p);
  await page.evaluate(() => window.modelcraft.tools.set('rect'));
  const p0 = await screen([0, 0, 0]), p1 = await screen([5, 4, 0]);
  await page.mouse.move(p0[0], p0[1]); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150);
  await page.mouse.move(p1[0], p1[1], { steps: 4 }); await page.waitForTimeout(150);
  await page.keyboard.type('10m,10m'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const face = await page.evaluate(() => { const d = window.modelcraft.model.root; window.modelcraft.tools.set('select'); const f = [...d.faces.keys()]; const vs = [...d.verts.values()]; window.modelcraft.host.setSel(f.map((id) => ({ t: 'f', id }))); window.modelcraft.host.changed(); return { n: f.length, w: Math.max(...vs.map((v) => v[0])) - Math.min(...vs.map((v) => v[0])), h: Math.max(...vs.map((v) => v[1])) - Math.min(...vs.map((v) => v[1])) }; });
  ok(face.n === 1 && Math.abs(face.w - 10) < 1e-6 && Math.abs(face.h - 10) < 1e-6, 'a 10 x 10 m face drawn and picked', face.w + ' x ' + face.h);
  await grow('lawn');
  await page.waitForSelector('[data-grow]');
  const l = await facts();
  const amount = await page.locator('#mc-grow-amount').inputValue();
  ok(amount === 'medium' && l.faces === 90000 && l.triangles === 150000 && l.min[2] > -1e-9, 'Lawn at medium density: 15,000 blades rooted on it', l.triangles + ' triangles; ' + (await page.locator('[data-grow-made]').textContent()));
  const ft = await frames();
  ok(ft.median < 50, 'frame time with the lawn, shaded view', 'median ' + ft.median.toFixed(1) + ' ms, 95% ' + ft.p95.toFixed(1) + ' ms');
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.standard('iso', { min: [4.5, 4.5, 0], max: [5.5, 5.5, 0.2] }); mc.view.invalidate(); });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, '2-lawn.png') });
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-quality]', 'draft').catch(() => {});
  const t0 = Date.now();
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 90000 });
  const status = await page.textContent('[data-render-status]');
  const greenShare = () => page.evaluate(async () => {
    const img = document.querySelector('[data-render-image]');
    if (!img) return 0;
    const bmp = await createImageBitmap(await (await fetch(img.src)).blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] * 1.08 && d[i + 1] > d[i + 2] * 1.08) n++;
    return n / (d.length / 4);
  });
  const green = await greenShare();
  ok(/^Done/.test(status) && green > 0.1, 'the lawn shows in Render', status + '; ' + Math.round(green * 100) + '% of the picture green; ' + (Date.now() - t0) + ' ms');
  await page.screenshot({ path: path.join(OUT, '3-render.png') });
  await page.evaluate(() => document.querySelector('[data-render-dialog]').close());

  // ---- the same lawn's kind under the path tracer (High quality) ----
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.selectOption('[data-render-mode]', 'hq');
  await page.selectOption('[data-render-size]', 'view').catch(() => {});
  await page.selectOption('[data-render-quality]', 'draft').catch(() => {});
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 90000 });
  const hq = await page.textContent('[data-render-status]');
  await page.screenshot({ path: path.join(OUT, '3-render-hq.png') });
  await page.waitForTimeout(1500);
  const hqGreen = await greenShare();
  ok(/^Done/.test(hq) && hqGreen > 0.02, 'the lawn shows with the path tracer (High quality)', hq + ' ' + (hqGreen * 100).toFixed(1) + '% green');
  await page.locator('[data-render-image]').screenshot({ path: path.join(OUT, '3-render-hq-picture.png') });
  await page.selectOption('[data-render-mode]', 'fast');
  await page.evaluate(() => document.querySelector('[data-render-dialog]').close());

  // ---- a tree in Render ----
  await open();
  await grow('broadleaf');
  await frameAll([-0.6, -1, 0.3]); await page.waitForTimeout(600);
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
  await page.click('[data-export="render"]');
  await page.waitForSelector('[data-render-dialog][open]');
  await page.click('[data-render-go]');
  await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.screenshot({ path: path.join(OUT, '3-tree-render.png') });
  ok(/^Done/.test(await page.textContent('[data-render-status]')), 'a tree renders');
  await page.evaluate(() => document.querySelector('[data-render-dialog]').close());

  // ---- a vine along drawn lines ----
  await open();
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = false; mc.cam.standard('front', { min: [-3, 0, -0.5], max: [4, 0, 4] }); mc.view.invalidate(); window.modelcraft.tools.set('line'); });
  const way = [[0, 0, 0], [0, 0, 1.5], [1, 0, 2.5], [2.5, 0, 2.5]];
  for (const p of way) { const s = await screen(p); await page.mouse.move(s[0], s[1]); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(150); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const drawn = await page.evaluate(() => { const mc = window.modelcraft, d = mc.model.root; mc.tools.set('select'); mc.host.setSel([...d.edges.keys()].map((id) => ({ t: 'e', id }))); mc.host.changed(); const vs = [...d.verts.values()]; return { n: d.edges.size, max: [0, 1, 2].map((k) => Math.max(...vs.map((v) => v[k]))), min: [0, 1, 2].map((k) => Math.min(...vs.map((v) => v[k]))) }; });
  await grow('vine');
  const v = await facts();
  ok(drawn.n === 3 && v?.grow.preset === 'vine' && v.grow.path?.length === 4, 'a vine along the drawn line', drawn.n + ' edges, ' + v?.triangles + ' triangles');
  const reach = await page.evaluate(() => { const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.grow), i = [...mc.model.root.insts.values()].find((x) => x.def === d.id), at = d.grow.path.map((p) => p.map((x, k) => x + i.m[12 + k])), m = d.shown; return at.map((p) => { let best = 1e9; for (let q = 0; q < m.nv; q++) best = Math.min(best, Math.hypot(m.P[q * 3] + i.m[12] - p[0], m.P[q * 3 + 1] + i.m[13] - p[1], m.P[q * 3 + 2] + i.m[14] - p[2])); return best; }); });
  ok(reach.every((x) => x < 0.15), 'the stem passes each point of the line', reach.map((x) => x.toFixed(3)).join(', '));
  await frameAll([-0.2, -1, 0.15]); await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, '4-vine.png') });

  // ---- save, reopen, Convert to mesh ----
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'grow.modelcraft');
  await dl.saveAs(file);
  await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.grow), null, { timeout: 30000 });
  const r = await facts();
  ok(r.triangles === v.triangles && r.sum === v.sum, 'saved and reopened: the same vine, still grown from its settings', fs.statSync(file).size + ' bytes');
  await page.evaluate(() => { const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.grow); mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts].find(([, i]) => i.def === d.id)[0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-grow-mesh]');
  await page.click('[data-grow-mesh]'); await page.waitForTimeout(500);
  const after = await page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.mesh); return { grow: !!d.grow, faces: d.mesh.faceCount }; });
  ok(!after.grow && after.faces === v.faces, 'Convert to mesh', after.faces + ' faces');

  // ---- help ----
  await open();
  await page.keyboard.press('F1');
  await page.waitForSelector('.help-panel .help-search', { timeout: 15000 });
  await page.fill('.help-panel .help-search', 'grow');
  await page.locator('.help-panel .help-search').dispatchEvent('input');
  await page.click('.help-panel a.help-topic-link[href$="/grow-and-blades"]');
  await page.waitForSelector('.help-panel .help-topic');
  const text = await page.locator('.help-panel .help-topic').innerText();
  ok(/A lawn/.test(text) && /A hedge/.test(text) && /Branch angle/.test(text) && !/\{\{/.test(text), 'the Grow and blades help topic is found and reads with the app words');
  await page.screenshot({ path: path.join(OUT, '5-help.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);

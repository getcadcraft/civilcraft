#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fur.mjs — Fur and hair (dev/grow/fur*.js) in a real page at /lab/modelcraft: fur from the Grow menu on a ball,
 * combed with real drags, a bald patch painted, the shaded view and Render, a skinned pose, cards, save and reopen, the help.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw984 --lab --timeout 280 -- tools/modelcraft-test/browser-fur.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/fur');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true, webgpu: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url().replace(BASE, '')); });
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
    await page.waitForFunction(() => window.modelcraft?.view);
    await page.evaluate(() => {
      const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      window.__mod = (f) => import(Object.entries(map).find(([k]) => k.split('?')[0].endsWith('/modelcraft/dev/' + f))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    });
  };
  await open();
  console.log(await machine(page));

  /** A ball of radius 1 m as a mesh object standing on the ground, picked. */
  await page.evaluate(async () => {
    const { Mesh } = await window.__mod('mesh.js');
    const U = 48, V = 32, p = [], fc = [], fi = [];
    for (let j = 1; j < V; j++) for (let i = 0; i < U; i++) { const a = (i / U) * 2 * Math.PI, b = (j / V) * Math.PI - Math.PI / 2; p.push(Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)); }
    const south = p.length / 3; p.push(0, 0, -1, 0, 0, 1);
    for (let j = 0; j < V - 2; j++) for (let i = 0; i < U; i++) { const a = j * U + i, b = j * U + ((i + 1) % U); fc.push(4); fi.push(a, b, b + U, a + U); }
    for (let i = 0; i < U; i++) { const n = (i + 1) % U, top = (V - 2) * U; fc.push(3, 3); fi.push(south, n, i, south + 1, top + i, top + n); }
    const mesh = Mesh.fromArrays({ nv: p.length / 3, nf: fc.length, p: Float64Array.from(p), fc: Int32Array.from(fc), fi: Int32Array.from(fi), fm: new Int32Array(fc.length).fill(-1), paints: [] });
    const mc = window.modelcraft;
    let id;
    mc.model.change('ball', (m) => { const d = m.newMeshDef(mesh, 'Ball'); id = m.place(m.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1]); });
    mc.host.setSel([{ t: 'i', id }]); mc.host.changed();
    mc.cam.persp = false; mc.cam.standard('front', { min: [-1.7, -1, -0.2], max: [1.7, 1, 2.4] }); mc.view.invalidate();
  });
  await page.click('[data-grow-menu] summary');
  await page.click('[data-grow-menu] [data-act="grow-fur"]');
  await page.waitForSelector('[data-fur]', { timeout: 15000 });

  /** The coat: strand count and each strand's root, its way out from the ball's centre and its lean toward +x. */
  const coat = () => page.evaluate(async () => {
    const { furOf } = await window.__mod('grow/fur-grown.js');
    const d = [...window.modelcraft.model.defs.values()].find((x) => x.fur);
    if (!d) return null;
    const G = furOf(d), K = G.segs + 1, S = [];
    let sum = 0;
    for (let i = 0; i < G.pts.length; i++) sum += G.pts[i] * ((i % 7) + 1);
    for (let i = 0; i < G.n; i++) {
      const r = i * K * 3, t = r + G.segs * 3, v = [0, 1, 2].map((k) => G.pts[t + k] - G.pts[r + k]), l = Math.hypot(...v), b = [0, 1, 2].map((k) => G.bases[i * 3 + k]), bl = Math.hypot(...b);
      S.push({ b, out: (v[0] * b[0] + v[1] * b[1] + v[2] * b[2]) / l / bl, x: v[0] / l });
    }
    return { n: G.n, sum, S, guides: d.fur.guides.length, layers: [d.mesh.hasAttr('fur.length'), d.mesh.hasAttr('fur.density')], seed: d.fur.seed };
  });
  const front = (c, x, z) => c.S.filter((s) => s.b[1] < 0 && Math.hypot(s.b[0] - x, s.b[2] - z) < 0.2);
  const mean = (a, k) => a.reduce((s, x) => s + x[k], 0) / (a.length || 1);
  const a = await coat();
  ok(a.n > 4000 && a.n < 8000, 'Grow › Fur and hair on a ball', a.n + ' strands');
  ok(mean(a.S, 'out') > 0.85, 'the strands stand out', mean(a.S, 'out').toFixed(3));
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '1-ball.png') });

  // ---- comb sideways with a real drag ----
  const screen = (p) => page.evaluate((p) => { const s = window.modelcraft.cam.project(p), r = document.querySelector('[data-gl]').getBoundingClientRect(); return [r.left + s[0], r.top + s[1]]; }, p);
  const drag = async (from, to) => {
    const A = await screen(from), B = await screen(to);
    await page.mouse.move(A[0], A[1]); await page.mouse.down();
    await page.mouse.move(B[0], B[1], { steps: 24 }); await page.mouse.up(); await page.waitForTimeout(500);
  };
  await page.click('[data-fur-tool="comb"]');
  await drag([-0.5, -0.86, 1.0], [0.5, -0.86, 1.0]);
  const c = await coat();
  ok(c.guides >= 3 && c.n === a.n, 'comb drag lays guides', c.guides + ' guides');
  ok(mean(front(c, 0, 0), 'x') > 0.7 && mean(front(c, 0, 0), 'out') < 0.7, 'combing sideways lays the neighbors over', 'lean +x ' + mean(front(a, 0, 0), 'x').toFixed(2) + ' → ' + mean(front(c, 0, 0), 'x').toFixed(2));
  ok(Math.abs(mean(front(c, 0, 0.75), 'out') - mean(front(a, 0, 0.75), 'out')) < 0.05, 'strands far from the comb stay');
  await page.screenshot({ path: path.join(OUT, '2-combed.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  ok((await coat()).guides === 0, 'a stroke is one undo step');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(500);
  ok((await coat()).guides === c.guides, 'redo');

  // ---- paint length to zero ----
  await page.evaluate(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-fur]');
  await page.click('[data-fur-tool="length"]');
  const before = await coat();
  await drag([-0.2, -0.82, 1.55], [0.2, -0.82, 1.55]);
  const bald = await coat();
  const near = (k) => k.S.filter((s) => s.b[1] < 0 && Math.hypot(s.b[0], s.b[2] - 0.55) < 0.12).length;
  ok(bald.layers[0] && near(before) > 10 && near(bald) === 0, 'painting length to zero makes a bald patch', near(before) + ' → ' + near(bald) + ' strands there; ' + before.n + ' → ' + bald.n);
  await page.screenshot({ path: path.join(OUT, '3-bald.png') });
  await page.evaluate(() => window.modelcraft.tools.set('select'));

  // ---- curl and clumping sliders ----
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-fur]');
  const set = (id, v) => page.locator(id).evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  await set('#mc-fur-curl', 0.5); await set('#mc-fur-clump', 0.6); await page.waitForTimeout(500);
  const curly = await coat();
  ok(curly.sum !== bald.sum && curly.n === bald.n, 'curl and clumping change the strands');
  await page.screenshot({ path: path.join(OUT, '4-curl-clump.png') });
  await set('#mc-fur-curl', 0); await set('#mc-fur-clump', 0); await page.waitForTimeout(500);

  // ---- render ----
  const render = async (shot, mode = 'hq') => {
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
    await page.selectOption('[data-render-quality]', 'draft').catch(() => {});
    await page.selectOption('[data-render-mode]', mode);
    const t0 = Date.now();
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 150000 });
    const status = await page.textContent('[data-render-status]');
    const r = await page.evaluate(async () => {
      const img = document.querySelector('[data-render-image]');
      if (!img) return null;
      const bmp = await createImageBitmap(await (await fetch(img.src)).blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d');
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > d[i + 2] * 1.3 && d[i] > d[i + 1] * 1.1) n++;
      const data = [...new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer())];
      return { data, brown: n / (d.length / 4), url: cv.width + 'x' + cv.height, png: img.src.startsWith('blob:') };
    });
    await page.screenshot({ path: path.join(OUT, shot) });
    if (r?.data) fs.writeFileSync(path.join(OUT, 'image-' + shot), Buffer.from(r.data));
    await page.evaluate(() => document.querySelector('[data-render-dialog]').close());
    return { status, ...r, ms: Date.now() - t0 };
  };
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.standard('front', { min: [-1.4, -1, -0.1], max: [1.4, 1, 2.3] }); mc.view.invalidate(); });
  await page.waitForTimeout(500);
  const r0 = await render('5-render-fast.png', 'fast');
  ok(/^Done/.test(r0.status) && r0.brown > 0.03, 'Fast render shows the strands', r0.status + '; ' + Math.round(r0.brown * 100) + '% fur colour');
  const r1 = await render('5-render.png');
  ok(/^Done/.test(r1.status) && r1.brown > 0.03, 'High-quality render (path tracer) shows the strands', r1.status + '; ' + Math.round(r1.brown * 100) + '% fur colour; ' + r1.ms + ' ms');

  // ---- pose a skinned mesh: two bones, the upper one bent ----
  const posed = await page.evaluate(async () => {
    const [R, W, D, A, FG] = await Promise.all(['anim/rig.js', 'anim/weights.js', 'anim/deform.js', 'render/anim.js', 'grow/fur-grown.js'].map((f) => window.__mod(f)));
    const mc = window.modelcraft, def = [...mc.model.defs.values()].find((x) => x.fur);
    const bone = (id, parent, z0, z1) => ({ id, name: id, parent, head: [0, 0, z0], tail: [0, 0, z1], roll: 0, deform: true });
    const rig = { id: 'r1', def: def.id, mode: 'lbs', bones: [bone('b1', '', -1, 0), bone('b2', 'b1', 0, 1)] };
    mc.model.meshEdit(def.id, 'weights', (m) => W.writeWeights(m, rig, W.autoWeights(m, rig)));
    const before = FG.furOf(def), top = (G) => { let b = 0; for (let i = 0; i < G.n; i++) if (G.bases[i * 3 + 2] > G.bases[b * 3 + 2]) b = i; return [G.bases[b * 3], G.bases[b * 3 + 1], G.bases[b * 3 + 2]]; };
    const t0 = top(before), n0 = before.n;
    const d = D.deformerOf(mc.model);
    const { skin } = R.poseMatrices(rig, (id) => ({ location: [0, 0, 0], rotation: id === 'b2' ? [0, 0, 60] : [0, 0, 0], scale: [1, 1, 1] }));
    d.skinWith(def.id, rig, R.skinMatrixArray(rig, skin));
    mc.view.invalidate();
    const after = FG.furOf(def), P = def.shown.P;
    let far = 0;
    for (let i = 0; i < after.n; i += 7) {
      let best = 1e9;
      for (let v = 0; v < def.shown.nv; v++) best = Math.min(best, Math.hypot(P[v * 3] - after.bases[i * 3], P[v * 3 + 1] - after.bases[i * 3 + 1], P[v * 3 + 2] - after.bases[i * 3 + 2]));
      far = Math.max(far, best);
    }
    return { n0, n: after.n, t0, moved: Math.max(...Array.from({ length: after.n }, (_, i) => Math.hypot(after.bases[i * 3] - before.bases[i * 3], after.bases[i * 3 + 1] - before.bases[i * 3 + 1], after.bases[i * 3 + 2] - before.bases[i * 3 + 2]))), far };
  });
  ok(posed.n === posed.n0 && posed.moved > 0.3 && posed.far < 0.12, 'posing a rigged mesh moves the fur with it', 'moved up to ' + posed.moved.toFixed(2) + ' m, roots within ' + posed.far.toFixed(3) + ' m of the posed surface');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, '6-posed.png') });
  const r2 = await render('7-render-posed.png');
  ok(/^Done/.test(r2.status) && r2.brown > 0.03, 'Render of the posed fur', r2.status);
  await page.evaluate(async () => { const D = await window.__mod('anim/deform.js'); D.deformerOf(window.modelcraft.model).clear(); });

  // ---- cards, save and reopen, help ----
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'fur.modelcraft');
  await dl.saveAs(file);
  const saved = await coat();
  await open();
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.fur), null, { timeout: 30000 });
  const again = await coat();
  ok(again.n === saved.n && again.sum === saved.sum && again.layers[0], 'saved and reopened: the same coat, comb and paint kept', again.n + ' strands, ' + fs.statSync(file).size + ' bytes');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-fur-cards]');
  await page.click('[data-fur-cards]'); await page.waitForTimeout(800);
  const cards = await page.evaluate(() => { const m = window.modelcraft.model, d = [...m.defs.values()]; return { fur: d.some((x) => x.fur), insts: m.root.insts.size, faces: d.filter((x) => x.mesh).map((x) => x.mesh.faceCount) }; });
  ok(!cards.fur && cards.insts === 2 && cards.faces.some((n) => n > 1000), 'Convert to cards', cards.faces.join(' and ') + ' faces');
  await page.screenshot({ path: path.join(OUT, '8-cards.png') });
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  ok((await coat())?.n === saved.n, 'Undo brings the fur back');
  await page.evaluate(() => { window.modelcraft.setWorkspace('model'); });
  await page.keyboard.press('Escape');
  await page.keyboard.press('F1');
  await page.waitForSelector('.help-panel .help-search', { timeout: 15000 });
  await page.fill('.help-panel .help-search', 'fur and hair');
  await page.locator('.help-panel .help-search').dispatchEvent('input');
  await page.click('.help-panel a.help-topic-link[href$="/fur-and-hair"]');
  await page.waitForSelector('.help-panel .help-topic');
  const text = await page.locator('.help-panel .help-topic').innerText();
  ok(/Paint length/.test(text) && /Tip color/.test(text) && !/\{\{/.test(text), 'the Fur and hair help topic is found and reads with the app words');
  await page.screenshot({ path: path.join(OUT, '9-help.png') });
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.filter((p) => !p.startsWith("console: Failed to load")).slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);

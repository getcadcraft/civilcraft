#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
/**
 * browser-mw633.mjs — MW.633 (0.15) in the real /lab/modelcraft page: baked normal and occlusion maps.
 *   bake  UV workspace > Bake maps…: the bake runs on the working card (not in the dialog), in a worker of the page's pool; the page keeps
 *         drawing while it runs; Stop brings the dialog back and changes nothing; a finished bake puts the maps on the mesh.
 *   uv2   a mesh whose first UV set is a decoy and whose second set is the real layout: the bake into the second set shows in the 3D view
 *         and in the Fast render (and the color box is off: the paint reads the first set).
 *   pt    (GPU) the High quality (path traced) render shows the baked normal map (surface detail on a flat quad) and the occlusion map
 *         (darker sky light, the sun's part stays), on the second set too.
 * Here (SwiftShader): rows bake and uv2. The path tracer needs the GPU:
 *   tools/gpu-remote/run.sh --session mw633 --lab -- tools/modelcraft-test/browser-mw633.mjs --row pt --shots tmp/shots/mw633
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/modelcraft-test/browser-mw633.mjs [--row bake,uv2] [--shots dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROW = arg('--row', 'bake,uv2');
const want = (r) => ROW.split(',').includes(r);
const SHOTS = arg('--shots', path.join(REPO, 'tmp/shots/mw633'));
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m + (extra ? ' (' + extra + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };

const browser = await launch({ webgl: true, webgpu: want('pt') });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block', locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* private window */ }
  // which workers the page starts (the bake must not run on the page)
  window.__workers = [];
  const W = window.Worker;
  window.Worker = class extends W { constructor(u, o) { super(u, o); window.__workers.push(String(u)); } };
});
const problems = [];
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const IMPORTS = `const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => import(Object.entries(map).find(([k]) => re.test(k))[1]);`;
const lum = (b64) => page.evaluate(async (d) => { const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + d)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const w = Math.round(bmp.width * 0.12), h = Math.round(bmp.height * 0.12), px = g.getImageData(Math.round(bmp.width * 0.33 - w / 2), Math.round(bmp.height * 0.63 - h / 2), w, h).data; /* the middle of the flat quad (the first placed mesh, lower left in this camera) */ let s = 0, q = 0, n = 0; for (let i = 0; i < px.length; i += 4) { const v = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]; s += v; q += v * v; n++; } return { mean: s / n, sd: Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) }; }, b64);

async function open() {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await page.addStyleTag({ content: '.tour-toast, .nh-offer, [data-hint] { display: none !important; }' });
}
/** A bumpy detailed mesh (Sculpt) and a flat quad (Low): its first UV set a decoy when `decoy`, its second set the real layout. */
async function scene({ decoy }) {
  return page.evaluate(`(async (decoy) => {
    ${IMPORTS}
    const { Mesh } = await find(/\\/modelcraft\\/dev\\/mesh\\.js$/);
    const mc = window.modelcraft, m = mc.model;
    m.change('clear', (mm) => { mm.root.insts.clear(); mm.root.edges.clear(); mm.root.faces.clear(); mm.purge(); });
    const hi = new Mesh(), n = 80;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = i / n * 4, y = j / n * 4; hi.addVertex(x, y, 0.16 * Math.sin(x * Math.PI * 2) * Math.cos(y * Math.PI * 2)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) hi.addFace([j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i]);
    const lo = new Mesh(), vs = [lo.addVertex(0, 0, 0), lo.addVertex(4, 0, 0), lo.addVertex(4, 4, 0), lo.addVertex(0, 4, 0)];
    const f = lo.addFace(vs), real = [[0, 0], [1, 0], [1, 1], [0, 1]], fake = [[0.9, 0.9], [0.9, 0.9], [0.9, 0.9], [0.9, 0.9]];
    const setUv = (name, uv) => { lo.addAttr(name, 'corner', 2); const a = lo.attrArray(name); lo.faceCorners(f, []).forEach((h, i) => { a[h * 2] = uv[i][0]; a[h * 2 + 1] = uv[i][1]; }); };
    setUv('uv', decoy ? fake : real);
    if (decoy) setUv('uv.1', real);
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const r = m.change('two meshes', (mm) => { const dh = mm.newMeshDef(hi, 'Sculpt'), dl = mm.newMeshDef(lo, 'Low'); const J = I.slice(); J[12] = 6; return { hi: dh.id, lo: dl.id, loIid: mm.place(mm.root, dl.id, I), hiIid: mm.place(mm.root, dh.id, J) }; });
    mc.host.changed();
    return r;
  })(${JSON.stringify(decoy)})`);
}
async function openBake(made) {
  await page.evaluate((iid) => { const h = window.modelcraft.host; h.path = []; h.setSel([{ t: 'i', id: iid }]); h.changed(); }, made.loIid);
  await page.selectOption('[data-workspace]', 'mesh'); await page.waitForTimeout(500);
  await page.selectOption('[data-workspace]', 'uv'); await page.waitForTimeout(700);
  await page.click('[data-uv-bake]');
  await page.waitForSelector('dialog[data-dialog="bake"][open]');
  await page.evaluate((id) => { const s = document.querySelector('[data-bk-high]'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); }, made.hi);
}
/** Frame gaps of the page (requestAnimationFrame) while `fn` runs: the longest and the count. */
async function watchFrames() {
  await page.evaluate(() => { const w = (window.__frames = { last: performance.now(), max: 0, n: 0, on: true }); const tick = (t) => { if (!w.on) return; w.max = Math.max(w.max, t - w.last); w.last = t; w.n++; requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
}
const frames = () => page.evaluate(() => { const w = window.__frames; w.on = false; return { max: Math.round(w.max), n: w.n }; });
const snapshot = (name) => page.screenshot({ path: path.join(SHOTS, name) });
const bakeState = (id) => page.evaluate((id) => { const mc = window.modelcraft, d = mc.model.defs.get(id); return { maps: d.maps ? { ...d.maps } : null, images: mc.model.images.size }; }, id);

try {
  // ---------------------------------------------------------------------------------------------- bake off the page
  if (want('bake')) {
    console.log('== MW.633: the bake on the working card, in a worker');
    await open();
    const made = await scene({ decoy: false });
    await openBake(made);
    await page.selectOption('[data-bk-size]', '1024'); await page.fill('[data-bk="rays"]', '16');
    ok(await page.evaluate(() => !document.querySelector('[data-bk-progress]') && !!document.querySelector('[data-bk-go]')), 'the dialog has no progress bar of its own any more');
    await snapshot('bake-dialog.png');
    const before = await bakeState(made.lo);
    // Stop
    await page.click('[data-bk-go]');
    await page.waitForSelector('[data-shell-busy]', { timeout: 15000 });
    ok(await page.evaluate(() => !document.querySelector('dialog[data-dialog="bake"][open]')), 'Bake: the dialog is out of the way, the working card is up');
    const title = await page.textContent('.shell-busy-title');
    ok(/Baking maps/.test(title), 'the card is titled', title);
    await snapshot('bake-card.png');
    await page.click('[data-shell-busy-stop]');
    await page.waitForSelector('[data-shell-busy]', { state: 'detached', timeout: 30000 });
    await page.waitForSelector('dialog[data-dialog="bake"][open]', { timeout: 10000 });
    const afterStop = await bakeState(made.lo);
    ok(JSON.stringify(afterStop) === JSON.stringify(before) && !afterStop.maps, 'Stop: the dialog is back as it was, nothing changed', JSON.stringify(afterStop));
    // a whole bake, the page watched
    await watchFrames();
    const t0 = Date.now();
    await page.click('[data-bk-go]');
    await page.waitForSelector('[data-shell-busy]', { timeout: 15000 });
    const seen = new Set();
    let fillMax = 0;
    for (let i = 0; i < 600; i++) {
      const s = await page.evaluate(() => { const c = document.querySelector('[data-shell-busy]'); if (!c) return null; const b = c.querySelector('[role="progressbar"]'); return { v: Number(b?.getAttribute('aria-valuenow') || 0), stage: c.querySelector('[data-shell-busy-stage]')?.textContent, count: c.querySelector('[data-shell-busy-count]')?.textContent }; });
      if (!s) break;
      fillMax = Math.max(fillMax, s.v); seen.add(s.stage + ' | ' + s.count);
      await page.waitForTimeout(100);
    }
    const secs = (Date.now() - t0) / 1000, fr = await frames();
    const workers = await page.evaluate(() => window.__workers);
    ok(fillMax > 0, 'the card shows progress from the worker', 'highest ' + fillMax + ' of 100; ' + [...seen].join(' / '));
    ok(workers.some((u) => /pool-worker\.js/.test(u)), 'the bake ran in a worker of the page\'s pool', workers.join(', '));
    ok(fr.n > 10 && fr.max < 600, 'the page kept drawing while it baked', fr.n + ' frames, longest gap ' + fr.max + ' ms, ' + secs.toFixed(1) + ' s in all');
    await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="bake"]'), null, { timeout: 30000 });
    const st = await bakeState(made.lo);
    ok(st.maps && st.maps.normal && st.maps.occlusion && st.images >= before.images + 3, 'a finished bake: normal and occlusion maps on the mesh, three pictures kept', JSON.stringify(st));
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); });
    await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(600);
    await page.evaluate(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.3, -0.5, 1]); mc.view.invalidate(); });
    await page.waitForTimeout(1200);
    await snapshot('bake-view.png');
    // one Undo takes it all back
    await page.evaluate(() => window.modelcraft.model.undo());
    const un = await bakeState(made.lo);
    ok(!un.maps, 'Undo: the maps are gone in one step', JSON.stringify(un));
  }

  // ---------------------------------------------------------------------------------------------- second UV set
  const fastRender = async (name) => {
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
    await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
    await page.selectOption('[data-render-mode]', 'fast').catch(() => {});
    const prev = await page.evaluate(() => document.querySelector('[data-render-image]')?.src || '');
    await page.click('[data-render-go]');
    await page.waitForFunction((p) => { const i = document.querySelector('[data-render-image]'); return i && i.src && i.src !== p && /^(Done|Stopped)/.test(document.querySelector('[data-render-status]')?.textContent || ''); }, prev, { timeout: 240000 });
    const d = await page.evaluate(async () => { const b = await (await fetch(document.querySelector('[data-render-image]').src)).blob(); return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(b); }); });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(d, 'base64'));
    const s = await lum(d);
    await page.evaluate(() => document.querySelector('[data-render-dialog]')?.close?.());
    await page.waitForTimeout(300);
    return s;
  };
  const setMaps = async (id, maps) => { await page.evaluate(([id2, mp]) => { const mc = window.modelcraft; mc.model.meshEdit(id2, 'maps', (me, d) => { d.maps = mp; }); mc.host.changed(); mc.view.invalidate(); }, [id, maps]); await page.waitForTimeout(900); };
  const viewShot = async (name) => { const box = await page.evaluate(() => { const r = window.modelcraft.view.renderer.domElement.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }); const b = await page.screenshot({ clip: box, path: path.join(SHOTS, name) }); return lum(b.toString('base64')); };
  if (want('uv2') || want('pt')) {
    await open();
    const made = await scene({ decoy: true });
    await openBake(made);
    // the color box follows the set: off for the second set
    ok(await page.evaluate(() => { const s = document.querySelector('[data-bk-set]'); return s.value === 'uv.1' && document.querySelector('[data-bk-map="color"]').disabled; }), 'a mesh with two sets bakes the second by default, and the color box is off (the paint reads the first)');
    await page.selectOption('[data-bk-size]', '1024'); await page.fill('[data-bk="rays"]', '16');
    await page.click('[data-bk-go]');
    await page.waitForFunction(() => !document.querySelector('dialog[data-dialog="bake"]') && !document.querySelector('[data-shell-busy]'), null, { timeout: 240000 });
    const st = await bakeState(made.lo);
    ok(st.maps?.set === 'uv.1' && st.maps.normal && st.maps.occlusion, 'the maps belong to the second set', JSON.stringify(st));
    await page.selectOption('[data-workspace]', 'model'); await page.waitForTimeout(600);
    await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.fit(mc.model.bbox(), [-0.3, -0.5, 1]); mc.host.changed(); mc.view.invalidate(); });
    await page.waitForTimeout(1500);
    const maps = st.maps;
    if (want('uv2')) {
      console.log('== MW.633: the second UV set in the view and the Fast render');
      const vOn = await viewShot('uv2-view-maps.png');
      await setMaps(made.lo, null);
      const vOff = await viewShot('uv2-view-plain.png');
      await setMaps(made.lo, maps);
      ok(vOn.sd > vOff.sd * 2 + 4, '3D view: the second set shows the baked detail', JSON.stringify({ on: vOn, off: vOff }));
      const rOn = await fastRender('uv2-fast-maps.png');
      await setMaps(made.lo, null);
      const rOff = await fastRender('uv2-fast-plain.png');
      await setMaps(made.lo, maps);
      ok(rOn.sd > rOff.sd * 2 + 4, 'Fast render: the second set shows the baked detail', JSON.stringify({ on: rOn, off: rOff }));
    }
    if (want('pt')) {
      console.log('== MW.633: baked maps in the High quality (path traced) render');
      console.log('   ' + await machine(page));
      const hq = async (name, quality = 'good') => {
        await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
        await page.click('[data-export="render"]');
        await page.waitForSelector('[data-render-dialog][open]');
        await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-mode]', 'hq'); await page.selectOption('[data-render-quality]', quality);
        const prev = await page.evaluate(() => document.querySelector('[data-render-image]')?.src || '');
        await page.click('[data-render-go]');
        await page.waitForFunction((p) => { const i = document.querySelector('[data-render-image]'); return i && i.src && i.src !== p && /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''); }, prev, { timeout: 600000 });
        const status = await page.textContent('[data-render-status]');
        const d = await page.evaluate(async () => { const b = await (await fetch(document.querySelector('[data-render-image]').src)).blob(); return await new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.readAsDataURL(b); }); });
        fs.writeFileSync(path.join(SHOTS, name), Buffer.from(d, 'base64'));
        const s = await lum(d);
        await page.evaluate(() => document.querySelector('[data-render-dialog]')?.close?.());
        await page.waitForTimeout(400);
        return { ...s, status };
      };
      const pOn = await hq('pt-maps.png');
      ok(/^Done/.test(pOn.status), 'High quality render finished', pOn.status);
      await setMaps(made.lo, null);
      const pOff = await hq('pt-plain.png');
      await setMaps(made.lo, { occlusion: maps.occlusion, set: 'uv.1' });
      const pAo = await hq('pt-ao.png');
      await setMaps(made.lo, { normal: maps.normal, set: 'uv.1' });
      const pN = await hq('pt-normal.png');
      ok(pOn.sd > pOff.sd * 1.5 + 2 && pN.sd > pOff.sd * 1.5 + 2, 'path traced: the baked normal map gives the flat quad its surface detail', JSON.stringify({ both: pOn, normal: pN, plain: pOff }));
      ok(pAo.mean < pOff.mean - 0.5 && pAo.mean > pOff.mean * 0.5, 'path traced: the occlusion map darkens the sky\'s light a little, the sun stays', JSON.stringify({ ao: pAo, plain: pOff }));
    }
  }
} catch (err) {
  fail++;
  console.log('  FAIL run: ' + (err.stack || err.message));
} finally {
  await browser.close();
}
ok(!problems.length, 'no console errors', problems.slice(0, 5).join(' | '));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

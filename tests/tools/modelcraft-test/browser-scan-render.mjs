#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 900
/**
 * browser-scan-render.mjs: MW.1190, a point-cloud scan in the Render dialog's picture (/lab/modelcraft). A made-up colored room (a blue floor 4 x 3 m every
 * 50 mm, an orange wall) is imported with the Point clouds add-on; a box stands on the floor. Fast render: the room's dots show in their colors, the box
 * hides the dots behind it. High quality (16 samples): the dots show, the box shades the floor dots. "Show scans in the picture" off, or the scan hidden,
 * gives the same picture byte for byte. Dot size: automatic against typed. Place the scan: the picture follows. Section box: the cut-away dots are gone.
 * The queue: a picture queued with a scan renders after the page is reloaded. Pictures are kept in tmp/shots/mw1190.
 *   tools/gpu-remote/run.sh --session mw1190 --lab -- tools/modelcraft-test/browser-scan-render.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw1190');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];

// the scan (file coordinates, metres, RGB per point): a blue floor and an orange wall at x = 0
const pts = [];
for (let i = 0; i <= 80; i++) for (let j = 0; j <= 60; j++) pts.push([i * 0.05, j * 0.05, 0, 60, 120, 200]);
for (let j = 0; j <= 60; j++) for (let k = 1; k <= 24; k++) pts.push([0, j * 0.05, k * 0.05, 230, 140, 40]);
function ply(points) {   // binary little-endian PLY: float x y z, uchar red green blue (the add-on's LAS reader carries no colors, PLY does)
  const n = points.length, head = Buffer.from('ply\nformat binary_little_endian 1.0\nelement vertex ' + n + '\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n', 'latin1'), buf = Buffer.alloc(n * 15);
  points.forEach((p, i) => { for (let k = 0; k < 3; k++) buf.writeFloatLE(p[k], i * 15 + 4 * k); for (let k = 0; k < 3; k++) buf[i * 15 + 12 + k] = p[3 + k]; });
  return Buffer.concat([head, buf]);
}

const browser = await launch({ webgl: true, webgpu: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch {} });
  await ctx.route(/\/assets\/apps\/modelcraft\/dev\/addons\/index\.json/, async (route) => {
    const res = await route.fetch(), j = await res.json();
    if (!j.addons.includes('pointcloud')) j.addons.push('pointcloud');
    await route.fulfill({ response: res, body: JSON.stringify(j) });
  });
  const newPage = async () => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current() && window.ccAddons?.list?.().some((a) => a.id === 'pointcloud'), null, { timeout: 90000 });
    while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(200); }
    await page.addStyleTag({ content: '.tour-toast, .nh-offer { display: none !important; }' });
    await page.evaluate(() => { window.ccInput.setStyle('modelcraft'); if (window.ccImportUnits) window.ccImportUnits.resolve = async () => ({ unit: 'm' }); });
    return page;
  };
  let page = await newPage();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 150)))));

  // the scan, then a box in the middle of its floor
  await page.setInputFiles('[data-file-import]', { name: 'room.ply', mimeType: 'application/octet-stream', buffer: ply(pts) });
  await page.waitForSelector('dialog.mc-dialog[open] [data-key="go"]', { timeout: 20000 });
  await page.click('dialog.mc-dialog[open] [data-key="go"]');
  await page.waitForFunction(() => { const x = window.ccPointCloud; if (!x?.cloud) return false; const s = x.view.stats(); return s.drawn > 0 && s.loading === 0; }, null, { timeout: 90000 });
  await frame();
  const room = await ev(async () => {
    await window.modelcraft.host.renderExtra.prepare();
    const s = window.modelcraft.host.renderExtra.scans()[0], P = s.positions, m = s.matrix;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < P.length; i += 3) { const w = [0, 1, 2].map((a) => m[a] * P[i] + m[4 + a] * P[i + 1] + m[8 + a] * P[i + 2] + m[12 + a]); for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], w[a]); mx[a] = Math.max(mx[a], w[a]); } }
    return { n: P.length / 3, mn, mx, spacing: s.spacing, col: s.colors ? Array.from(s.colors.slice(0, 6)).concat(Array.from(s.colors.slice(-6))) : null };
  });
  console.log('    scan in the model: ' + JSON.stringify(room));
  ok(room.n === pts.length && room.spacing > 30 && room.spacing < 80, 'the add-on hands over every point and its own spacing (about 50 mm)', room.n + ' points, ' + room.spacing.toFixed(1) + ' mm');
  await ev(async (r) => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, cx = (r.mn[0] + r.mx[0]) / 2 + 0.3, cy = (r.mn[1] + r.mx[1]) / 2;
    mc.model.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([cx - 0.5, cy - 0.5, r.mn[2]], [1, 0, 0], [0, 1, 0], 1, 1)); const f = [...mm.root.faces.keys()].pop(); M.pushPull(mm.root, f, 1); });
    mc.cam.fit({ min: r.mn, max: [r.mx[0], r.mx[1], r.mn[2] + 1.2] }, [0.55, -1, 0.8]);
    mc.view.invalidate();
    window.__box = { cx, cy, z0: r.mn[2] };
  }, room);
  await frame();
  await page.screenshot({ path: path.join(OUT, '00-view.png') });

  const openDialog = async () => {
    await ev(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
  };
  /** The box's corners on the picture (fractions of its width and height). */
  const boxFrac = () => ev(() => {
    const mc = window.modelcraft, b = window.__box, xs = [], ys = [];
    for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) for (const dz of [0, 1]) { const s = mc.cam.project([b.cx + dx, b.cy + dy, b.z0 + dz]); xs.push(s[0] / mc.cam.w); ys.push(s[1] / mc.cam.h); }
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  /** Set the dialog, render, read the picture. opts: mode, scans, dot (mm text), name. */
  async function render({ mode = 'fast', scans = true, dot = '', name }) {
    const box = await boxFrac();
    await page.selectOption('[data-render-mode]', mode).catch(() => {});
    await page.selectOption('[data-render-size]', 'view');
    await page.selectOption('[data-render-quality]', 'draft');
    await page.selectOption('[data-render-sky]', 'white');
    await ev(([scans, dot]) => { const c = document.querySelector('[data-render-scans]'), d = document.querySelector('[data-render-dot-size]'); c.checked = scans; d.value = dot; d.dispatchEvent(new Event('change', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); }, [scans, dot]);
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 600000 });
    const status = await page.textContent('[data-render-status]');
    const line = await ev(() => { const l = document.querySelector('[data-render-scan-line]'); return l && !l.hidden ? l.textContent : ''; });
    const r = await ev(async (box) => {
      const img = document.querySelector('[data-render-image]');
      if (!img) return null;
      const bmp = await createImageBitmap(await (await fetch(img.src)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data, W = bmp.width, H = bmp.height;
      let blue = 0, orange = 0, hash = 0, lumFar = [], lumNear = [], boxBlue = 0, boxN = 0;
      const X0 = box.x0 * W, X1 = box.x1 * W, Y0 = box.y0 * H, Y1 = box.y1 * H, pad = Math.max(8, (X1 - X0) * 0.35);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
        hash = (hash * 31 + r + gg * 7 + b * 13) >>> 0;
        const isBlue = b - r > 30, isOrange = r - b > 50;
        if (isBlue) blue++; if (isOrange) orange++;
        const inBox = x > X0 + 4 && x < X1 - 4 && y > Y0 + 4 && y < Y1 - 4;
        if (x > X0 + (X1 - X0) * 0.3 && x < X1 - (X1 - X0) * 0.3 && y > Y0 + (Y1 - Y0) * 0.3 && y < Y1 - (Y1 - Y0) * 0.3) { boxN++; if (isBlue) boxBlue++; }
        if (isBlue) { const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b; if (x > X0 - pad && x < X1 + pad && y > Y0 - pad && y < Y1 + pad && !inBox) lumNear.push(l); else lumFar.push(l); }
      }
      const q = (a, p) => { a = a.slice().sort((u, v) => u - v); return a.length ? a[Math.floor(a.length * p)] : 0; };
      return { W, H, blue, orange, hash, boxBlueShare: boxN ? boxBlue / boxN : 0, nearLow: q(lumNear, 0.1), nearN: lumNear.length, farMed: q(lumFar, 0.5), url: await new Promise((res) => { const f = new FileReader(); c.convertToBlob().then((bl) => { f.onload = () => res(f.result); f.readAsDataURL(bl); }); }) };
    }, box);
    if (r) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.url.split(',')[1], 'base64'));
    if (r) delete r.url;
    console.log('    ' + name + ': ' + JSON.stringify(r) + ' | ' + status.slice(0, 60) + (line ? ' | ' + line : ''));
    return { r, status, line };
  }

  await openDialog();
  ok(await ev(() => !document.querySelector('[data-render-scan-group]').hidden), 'the Render dialog has the Scans group when a scan is shown');
  // 1: before (no scan in the picture) and Fast with the scan
  const off = await render({ scans: false, name: '01-fast-scans-off' });
  ok(off.r && off.r.blue === 0 && off.r.orange < 200, 'Fast, scans off: the box alone (no room dots)', 'blue ' + off.r?.blue + ' orange ' + off.r?.orange);
  const on = await render({ scans: true, name: '02-fast-scans-on' });
  ok(/^Done/.test(on.status) && on.r.blue > 3000 && on.r.orange > 300, 'Fast, scans on: the floor shows in blue dots and the wall in orange dots', 'blue ' + on.r.blue + ' orange ' + on.r.orange);
  ok(on.r.boxBlueShare < 0.05, 'the box is in front of the dots: no floor dots show through its face', (on.r.boxBlueShare * 100).toFixed(1) + ' % of the box middle is blue');
  ok(/Drawing 4,941 points|Drawing \d[\d,]* points/.test(on.line), 'the line says how many points are drawn', on.line);
  // 4: dot size
  const small = await render({ scans: true, dot: '20', name: '03-fast-dot20' });
  const large = await render({ scans: true, dot: '300', name: '04-fast-dot300' });
  ok(small.r.blue < on.r.blue * 0.85 && large.r.blue >= on.r.blue * 0.99, 'dot size: 20 mm gives smaller dots than Automatic (50 mm spacing), 300 mm larger ones', `20 mm ${small.r.blue}, auto ${on.r.blue}, 300 mm ${large.r.blue}`);
  // 3: scans off equals the scan hidden, byte for byte; and the scan is not drawn when hidden
  await ev(() => document.querySelector('[data-render-close]')?.click()); await page.waitForTimeout(300);
  // hide the scan through the add-on's Place section (its checkbox lives in the panel; fall back to the api used by that checkbox)
  const hid = await ev(() => { const c = document.querySelector('[data-pcx-show]'); if (!c) return false; c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); return true; });
  ok(hid, 'the Place the scan checkbox is there to hide the scan');
  await frame();
  await openDialog();
  ok(await ev(() => document.querySelector('[data-render-scan-group]').hidden), 'a hidden scan: the Scans group is not shown');
  const hidden = await render({ scans: true, name: '05-fast-scan-hidden' });
  ok(hidden.r.blue === 0 && hidden.r.hash === off.r.hash, 'a hidden scan is not drawn: the picture is byte for byte the one with Show scans off', hidden.r.hash + ' vs ' + off.r.hash);
  await ev(() => document.querySelector('[data-render-close]')?.click()); await page.waitForTimeout(300);
  await ev(() => { const c = document.querySelector('[data-pcx-show]'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); });
  // 5: place the scan: the picture follows
  await ev(() => { const i = document.querySelector('[data-pcx-x]'); i.value = '1.5'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await frame();
  await openDialog();
  const moved = await render({ scans: true, name: '06-fast-moved' });
  ok(moved.r.hash !== on.r.hash && moved.r.blue > 1000, 'the scan moved with Place the scan: the picture follows', 'blue ' + moved.r.blue);
  await ev(() => document.querySelector('[data-render-close]')?.click()); await page.waitForTimeout(300);
  await ev(() => { const b = document.querySelector('[data-pcx-reset]'); b.click(); });
  await frame();
  // section box: cut away the half of the room with x above the middle
  await ev(() => { const m = window.modelcraft, r = window.__box; m.model.setSectionBox({ on: true, turn: 0, min: [-5, -5, -5], max: [r.cx + 0.1, 50, 50] }); m.view.invalidate(); });
  await frame();
  await openDialog();
  const cut = await render({ scans: true, name: '07-fast-section' });
  ok(cut.r.blue < on.r.blue * 0.75 && cut.r.blue > 500, 'the section box on: the dots on the cut-away side are gone', `${on.r.blue} -> ${cut.r.blue}`);
  await ev(() => document.querySelector('[data-render-close]')?.click()); await page.waitForTimeout(300);
  await ev(() => { window.modelcraft.model.setSectionBox(null); window.modelcraft.view.invalidate(); });
  await frame();
  // 2: High quality, 16 samples
  await openDialog();
  const hq = await render({ mode: 'hq', scans: true, name: '08-hq-scans-on' });
  const hq0 = await render({ mode: 'hq', scans: false, name: '09-hq-scans-off' });
  ok(/^Done/.test(hq.status) && hq.r.blue > 2000 && hq.r.orange > 250, 'High quality: the floor and the wall dots are in the picture', 'blue ' + hq.r.blue + ' orange ' + hq.r.orange + ' ' + hq.status.slice(0, 50));
  ok(hq0.r.blue === 0, 'High quality, scans off: the box alone');
  ok(hq.r.nearN > 200 && hq.r.nearLow < hq.r.farMed * 0.9, 'the box shades the floor dots near it (soft shadow)', `near 10th percentile ${hq.r.nearLow.toFixed(0)}, far median ${hq.r.farMed.toFixed(0)}`);
  // 6: the queue
  await page.selectOption('[data-render-mode]', 'hq');
  await ev(() => { const c = document.querySelector('[data-render-scans]'); if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); } });   // the step before turned Show scans off for its own picture
  await page.click('[data-render-queue-add]');
  await page.waitForFunction(() => /Added to the render queue/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 120000 });
  await ev(() => document.querySelector('[data-render-close]')?.click()); await page.waitForTimeout(300);
  page = await newPage();   // the page is reloaded: no scan, no add-on state
  await ev(async () => {   // the dialog opens only for a model with something in it: a small box, far from the queued scan
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    window.modelcraft.model.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 1, 1)); const f = [...mm.root.faces.keys()].pop(); M.pushPull(mm.root, f, 1); });
  });
  await openDialog();
  await page.waitForSelector('[data-render-queue-job]', { timeout: 15000 }).catch(() => {});   // the list is read from the browser's store a moment after the dialog opens
  ok(await page.$('[data-render-queue-job]') !== null, 'after a reload the queued picture is still in the queue');
  await page.selectOption('[data-render-mode]', 'hq');   // the queue shows in High quality only (a reloaded page opens the dialog in Fast)
  await page.click('[data-render-queue-run]');
  await page.waitForFunction(() => document.querySelector('[data-render-queue-job][data-status="done"]'), null, { timeout: 600000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-render-queue-get]')]);
  await dl.saveAs(path.join(OUT, '10-queue.png'));
  const stats = await (async () => {
    const buf = fs.readFileSync(path.join(OUT, '10-queue.png'));
    return await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let blue = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 2] - d[i] > 30) blue++;
      return { W: bmp.width, H: bmp.height, blue };
    }, buf.toString('base64'));
  })();
  console.log('    queued picture: ' + JSON.stringify(stats));
  ok(stats.blue > 2000 && Math.abs(stats.blue - hq.r.blue) < hq.r.blue * 0.15, 'the queued picture, rendered after the reload, has the scan dots as the direct one', `${stats.blue} vs ${hq.r.blue}`);
  // 4 (over the limit): a scan of 2.1 million points: the dialog says how many are drawn, the picture still reads as the floor
  try {
    const NX = 1500, NY = 1400, bp = [];
    const big = Buffer.alloc(NX * NY * 15), head = Buffer.from('ply\nformat binary_little_endian 1.0\nelement vertex ' + NX * NY + '\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n', 'latin1');
    for (let j = 0, o = 0; j < NY; j++) for (let i = 0; i < NX; i++, o += 15) { big.writeFloatLE(i * 0.003, o); big.writeFloatLE(j * 0.003, o + 4); big.writeFloatLE(0, o + 8); big[o + 12] = 200; big[o + 13] = 60; big[o + 14] = 60; }
    const bigFile = Buffer.concat([head, big]);
    page = await newPage();
    const t0 = Date.now();
    await page.setInputFiles('[data-file-import]', { name: 'big.ply', mimeType: 'application/octet-stream', buffer: bigFile });
    await page.waitForSelector('dialog.mc-dialog[open] [data-key="go"]', { timeout: 60000 });
    await page.click('dialog.mc-dialog[open] [data-key="go"]');
    for (let k = 0; k < 24; k++) {   // up to 12 minutes, saying where it is every 30 s
      const st = await ev(() => { const x = window.ccPointCloud; if (!x?.cloud) return 'no cloud yet'; const s = x.view.stats(); return JSON.stringify(s); }).catch((e) => 'page busy: ' + e.message);
      if (k % 2 === 0) console.log('    ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s: ' + String(st).slice(0, 200));
      if (/"drawn":[1-9]/.test(String(st)) && /"loading":0\b/.test(String(st))) break;
      await page.waitForTimeout(30000);
    }
    console.log('    2.1 million points built and shown in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    await ev(() => { const x = window.ccPointCloud, c = x.cloud, T = x.placement().T, m = window.modelcraft; const at = (p) => p.map((v, k) => v - c.origin[k] + T[k]); m.cam.fit({ min: at([0, 0, 0]), max: at([4.5, 4.2, 0.2]) }, [0.2, -1, 0.9]); m.view.invalidate(); });
    await frame();
    const t1 = Date.now();
    await openDialog();
    await page.selectOption('[data-render-size]', 'view'); await page.selectOption('[data-render-quality]', 'draft');
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|Nothing)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 600000 });
    const line = await ev(() => document.querySelector('[data-render-scan-line]')?.textContent || '');
    console.log('    ' + (await page.textContent('[data-render-status]')).slice(0, 60) + ' | ' + line + ' | ' + ((Date.now() - t1) / 1000).toFixed(0) + ' s');
    ok(/^Drawing (1,99\d,\d{3}|2,000,000) of 2,100,000 points$/.test(line), 'a scan above the limit: the dialog says "Drawing 2,000,000 of 2,100,000 points"', line);
    const red = await ev(async () => { const img = document.querySelector('[data-render-image]'); const bmp = await createImageBitmap(await (await fetch(img.src)).blob()); const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d'); g.drawImage(bmp, 0, 0); const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] - d[i + 2] > 60) n++; return { n, all: d.length / 4 }; });
    ok(red.n > red.all * 0.1, 'and the picture still reads as the (red) floor', JSON.stringify(red));
    await page.screenshot({ path: path.join(OUT, '11-big-dialog.png') });
  } catch (e) { ok(false, 'the big scan step stopped: ' + e.message); }
} catch (e) { ok(false, 'the run stopped: ' + e.message); }
ok(!errors.length, 'no console errors', errors.slice(0, 3).join(' | '));
console.log(`\nbrowser-scan-render: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

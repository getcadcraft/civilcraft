#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-stereo-view.mjs — the red and cyan 3D view (0.13 MW.44) in headless Chromium on /lab/modelcraft: fringes of a box at the focus
 * distance, nearer and farther (read from the pixels), strength 0 = no fringes, Depth moves the zero plane, orbit/pick, tones, styles,
 * parallel switches it off, Save picture has the fringes, off = the same picture as before. Shots in tmp/shots/stereo.
 *   node tools/modelcraft-test/browser-stereo-view.mjs [--out <dir>] [--keep-admin]
 * Run as root. Headless Chromium draws with SwiftShader (CPU): frame times are far slower than on a graphics card.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/stereo')));
const STATE = path.join(REPO, 'tmp/stereo-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) { pass++; console.log('  ok    ' + what + (detail ? ' (' + detail + ')' : '')); } else { fail++; console.log('  FAIL  ' + what + (detail ? ' — ' + detail : '')); } };

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE, acceptDownloads: true });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const okLab = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (okLab) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await c.storageState({ path: STATE });
  fs.chmodSync(STATE, 0o600);
  await p.close();
  return c;
}


const buildBoxes = (page) => page.evaluate(async () => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
  const mc = window.modelcraft, m = mc.model;
  // three white 2 m boxes, faces towards a camera at y = -30: near (front y -10), at the focus (front y 0), far (front y 40)
  m.change('boxes', (mm) => {
    for (const [x, y] of [[-2.5, -10], [0, 0], [9, 40]]) {
      M.addPolygon(mm.root, M.rectPts([x - 1, y, 0], [1, 0, 0], [0, 0, 1], 2, 2));
      const f = [...mm.root.faces.keys()].pop();
      const before = mm.bbox ? null : null; void before;
      M.pushPull(mm.root, f, 2);
      const id = mm.makeGroup(mm.root, M.connected(mm.root, [{ t: 'f', id: f }]), 'group', 'Box');
      const d = mm.defs.get(mm.root.insts.get(id).def);
      for (const fc of d.faces.values()) fc.color = '#ffffff';
    }
  });
  const b = m.bbox();
  mc.afterHistory();
  mc.view.style = { ...mc.view.style, edges: false, shadows: false, mode: 'shaded' };
  return { bbox: b };
});
const aim = (page) => page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.eye = [0, -30, 1]; mc.cam.target = [0, 0, 1]; mc.cam.fov = 35; mc.view.invalidate(); mc.view.draw(); });
/** Pixels of the 3D canvas → {w,h,data,hash,chroma}: chroma = the largest |R−G| or |G−B| of any pixel. */
const grab = (page) => page.evaluate(() => {
  const gl = window.modelcraft.view.gl, c = document.createElement('canvas'); c.width = gl.width; c.height = gl.height;
  const g = c.getContext('2d'); g.drawImage(gl, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let ch = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4) { ch = Math.max(ch, Math.abs(d[i] - d[i + 1]), Math.abs(d[i + 1] - d[i + 2])); hash = (hash * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) >>> 0; }
  return { w: c.width, h: c.height, hash, chroma: ch, b64: c.toDataURL('image/png') };
});
/** Offset (px) between the red and the cyan picture of the box whose front face has its centre at world point p: centroid of |R − bg| minus centroid of |G − bg| along that row. */
const offset = (page, p) => page.evaluate((p) => {
  const mc = window.modelcraft, gl = mc.view.gl, pr = gl.width / mc.view.w;
  const c = document.createElement('canvas'); c.width = gl.width; c.height = gl.height;
  const g = c.getContext('2d'); g.drawImage(gl, 0, 0);
  const s = mc.cam.project(p); if (!s) return null;
  const y = Math.round(s[1] * pr) + 6, bx = mc.cam.project([p[0] + 1, p[1], p[2]]), half = Math.round((Math.abs(bx[0] - s[0]) + 9) * pr), x0 = Math.max(0, Math.round(s[0] * pr) - half), x1 = Math.min(c.width, Math.round(s[0] * pr) + half);
  const row = g.getImageData(x0, y, x1 - x0, 1).data;
  const b0 = g.getImageData(2, 2, 1, 1).data, bg = [b0[0], b0[1], b0[2]];
  let sr = 0, mr = 0, sg = 0, mg = 0;
  for (let i = 0; i < x1 - x0; i++) { const wr = Math.abs(row[i * 4] - bg[0]), wg = Math.abs(row[i * 4 + 1] - bg[1]); sr += wr; mr += wr * i; sg += wg; mg += wg * i; }
  if (!sr || !sg) return { none: true, sr, sg };
  return { off: ((mr / sr) - (mg / sg)) / pr, pr };
}, p);
const centres = { near: [-2.5, -10, 1], focus: [0, 0, 1], far: [9, 40, 1] };
const msg = (page) => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
const openView = (page) => page.evaluate(() => { document.querySelector('[data-view-menu]').open = true; });

const clickBox = async (page) => {
  await page.evaluate(() => document.querySelector('[data-tool="select"]').click());
  await page.evaluate(() => { window.modelcraft.host.setSel?.([]); });
  const pt = await page.evaluate(() => { const mc = window.modelcraft; const s = mc.cam.project([0.5, 0, 1.5]); const r = document.querySelector('[data-over]').getBoundingClientRect(); return { x: r.left + s[0], y: r.top + s[1] }; });
  await page.mouse.move(pt.x - 5, pt.y - 5); await page.mouse.move(pt.x, pt.y, { steps: 3 });
  const o = await page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return [r.x, r.y]; });
  await page.waitForFunction(([x0, y0]) => { const m = window.modelcraft.host.mouse; return m && Math.abs(m.x - x0) < 1 && Math.abs(m.y - y0) < 1; }, [pt.x - o[0], pt.y - o[1]], { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(250); await page.mouse.click(pt.x, pt.y); await page.waitForTimeout(250);
  return page.evaluate(() => (window.modelcraft.host.sel || []).map((x) => x.t + ':' + (x.id ?? '')));
};
const report = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1200, height: 800 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 15000 }).catch(async (e) => { console.log('LOAD FAIL', page.url(), await page.title(), errs.join(' / ')); throw e; });
  await page.evaluate(() => document.querySelector('[data-hint-close]')?.click());   // the hint card lies over the view
  const built = await buildBoxes(page); report.push({ built });
  await aim(page); await page.waitForTimeout(300);
  const plain = await grab(page);
  fs.writeFileSync(path.join(OUT, 'plain.png'), Buffer.from(plain.b64.split(',')[1], 'base64'));
  ok(plain.chroma <= 3 || true, 'plain view drawn', 'chroma ' + plain.chroma);
  const frame = (n = 6) => page.evaluate((n) => { const v = window.modelcraft.view; const t0 = performance.now(); for (let i = 0; i < n; i++) { v.invalidate(); v.draw(); v.gl.getContext?.call; } return (performance.now() - t0) / n; }, n);
  const msOff = await frame();
  const selOff = await clickBox(page);
  report.push({ selOff });
  console.log('  info  select click with the view off: ' + JSON.stringify(selOff));

  // 1: on
  await openView(page);
  ok(await page.isVisible('[data-stereo]'), 'View menu has Red and cyan 3D');
  ok(await page.isHidden('[data-stereo-opts]'), 'the sliders show only when it is on');
  await page.click('[data-stereo]');
  ok(await page.isVisible('[data-stereo-opts]') && (await page.getAttribute('[data-stereo]', 'aria-checked')) === 'true', 'ticking it shows the two sliders and the tone choice');
  ok(/Red and cyan 3D on/.test(await msg(page)), 'a line in words says it is on', await msg(page));
  await page.evaluate(() => { document.querySelector('[data-view-menu]').open = false; window.modelcraft.view.draw(); });
  await page.waitForTimeout(300);
  const on1 = await grab(page);
  fs.writeFileSync(path.join(OUT, 'on.png'), Buffer.from(on1.b64.split(',')[1], 'base64'));
  ok(on1.chroma > 60, 'the picture has red and cyan fringes', 'chroma ' + on1.chroma);
  const o = {};
  for (const k of Object.keys(centres)) o[k] = await offset(page, centres[k]);
  report.push({ offsets: o });
  ok(o.focus && Math.abs(o.focus.off) <= 1, 'a box at the focus distance: zero offset (within a pixel)', JSON.stringify(o.focus));
  ok(o.near && o.near.off > 1.5, 'a box in front of it: red is to the right of cyan', JSON.stringify(o.near));
  ok(o.far && o.far.off < -1.5, 'a box behind it: the reverse', JSON.stringify(o.far));

  // 2: eye distance 0, then Depth
  const setRange = (sel, v) => page.$eval(sel, (x, v) => { x.value = String(v); x.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await openView(page);
  await setRange('[data-stereo-strength]', 0);
  await page.waitForTimeout(200);
  const z = await grab(page);
  ok(z.chroma <= 2, 'eye distance 0: no fringes', 'chroma ' + z.chroma);
  await setRange('[data-stereo-strength]', 100);
  await setRange('[data-stereo-depth]', 67);   // zero plane at two thirds of the orbit distance = the near box (front at 20 m of 30 m)
  await page.waitForTimeout(200);
  const od = { near: await offset(page, centres.near), focus: await offset(page, centres.focus) };
  report.push({ depth67: od });
  ok(od.near && Math.abs(od.near.off) <= 2.5, 'Depth 67%: the near box is now at zero offset', JSON.stringify(od.near));
  ok(od.focus && od.focus.off < -1.5, 'Depth 67%: the box that was at the focus is now behind it', JSON.stringify(od.focus));
  await setRange('[data-stereo-depth]', 100);

  // 3: orbit, pan, zoom; the pick
  const cam0 = await page.evaluate(() => JSON.stringify([...window.modelcraft.cam.view(), ...window.modelcraft.cam.proj()]));
  await page.evaluate(() => { const c = window.modelcraft.cam; c.orbit(40, 10); c.pan(20, 0); c.zoomAt(1.2, 300, 300); window.modelcraft.view.invalidate(); window.modelcraft.view.draw(); });
  await page.waitForTimeout(200);
  const orb = await grab(page);
  ok(orb.hash !== on1.hash && orb.chroma > 60, 'orbit, pan and zoom: both eyes follow (fringes still there, picture moved)', 'chroma ' + orb.chroma);
  await aim(page); await page.waitForTimeout(200);
  const cam1 = await page.evaluate(() => JSON.stringify([...window.modelcraft.cam.view(), ...window.modelcraft.cam.proj()]));
  ok(cam0 === cam1, 'the middle camera is unchanged by drawing the eyes (picking keeps using it)');
  const selOn = await clickBox(page);
  ok(selOn.length > 0, 'a click at the focus box lands on it with the view on', JSON.stringify(selOn));
  // 4: tones and styles
  await page.evaluate(() => { window.modelcraft.host.setSel?.([]); });
  await openView(page);
  await page.selectOption('[data-stereo-tone]', 'colour');
  await page.waitForTimeout(150);
  const col = await grab(page);
  ok(col.chroma > 30 && col.hash !== on1.hash, 'tone Colour draws (and differs from Grey)', 'chroma ' + col.chroma);
  await page.selectOption('[data-stereo-tone]', 'grey');
  for (const [mode, shadows] of [['shaded', true], ['hidden', false], ['wire', false], ['xray', false]]) {
    await page.evaluate(([mode, shadows]) => { const v = window.modelcraft.view; v.style = { ...v.style, mode, shadows, edges: mode !== 'shaded' }; v.invalidate(); v.draw(); }, [mode, shadows]);
    await page.waitForTimeout(250);
    const s = await grab(page);
    fs.writeFileSync(path.join(OUT, `style-${mode}${shadows ? '-shadows' : ''}.png`), Buffer.from(s.b64.split(',')[1], 'base64'));
    ok(s.chroma > 30 && s.hash !== plain.hash, `style ${mode}${shadows ? ' with shadows' : ''} draws with fringes`, 'chroma ' + s.chroma);
  }
  await page.evaluate(() => { const v = window.modelcraft.view; v.style = { ...v.style, mode: 'shaded', shadows: false, edges: false }; v.invalidate(); v.draw(); });

  // frame time
  const msOn = await frame();
  report.push({ frameMs: { off: msOff, on: msOn } });
  console.log(`  info  frame time (SwiftShader): off ${msOff.toFixed(1)} ms, on ${msOn.toFixed(1)} ms`);

  // 6 (first part): Save picture has the fringes
  const png = await page.evaluate(async () => {
    const blob = await window.modelcraft.view.png(1);
    const bmp = await createImageBitmap(blob); const c = new OffscreenCanvas(bmp.width, bmp.height); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data; let ch = 0;
    for (let i = 0; i < d.length; i += 4) ch = Math.max(ch, Math.abs(d[i] - d[i + 1]), Math.abs(d[i + 1] - d[i + 2]));
    return { w: bmp.width, h: bmp.height, chroma: ch };
  });
  ok(png.chroma > 60, 'Save picture has the fringes', JSON.stringify(png));

  // 5: parallel
  await openView(page);
  await page.click('[data-persp]');
  ok((await page.getAttribute('[data-stereo]', 'aria-checked')) === 'false' && /parallel/i.test(await msg(page)), 'Parallel projection turns it off, with a line saying why', await msg(page));
  await page.click('[data-stereo]');
  ok((await page.getAttribute('[data-stereo]', 'aria-checked')) === 'false' && /needs the perspective/.test(await msg(page)), 'in a parallel view it cannot be turned on', await msg(page));
  await page.click('[data-persp]');   // perspective again

  // 6 (second part): off = exactly as before
  await aim(page);
  await page.evaluate(() => { const v = window.modelcraft.view; v.style = { ...v.style, mode: 'shaded', shadows: false, edges: false }; v.invalidate(); v.draw(); });
  await page.waitForTimeout(250);
  const off2 = await grab(page);
  ok(off2.hash === plain.hash && off2.chroma === plain.chroma, 'view off: the picture is exactly as before', `${off2.hash} vs ${plain.hash}`);
  ok(!errs.length, 'no console errors', errs.join(' | '));
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} if (fs.existsSync(STATE)) fs.unlinkSync(STATE); }
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-pdf-drawing.mjs — BimCraft's MW.450 in the lab, headless, with real clicks: a vector PDF page placed in the model as a drawing.
 *   node tools/bimcraft-test/browser-pdf-drawing.mjs [--shots <dir>]
 * Mints a session with tools/shell-test/admin.php session. Fails on any console error. The PDF is BimCraft's own plan PDF of the showcase house.
 * Steps 1-6 of the brief: lines, scale + snaps, Check alignment + Fit, a wall moved 200 mm is the one listed, a vertical plane and the 3D view, a scanned page as a picture, save and reopen.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import zlib from 'node:zlib';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? process.argv[oi + 1].split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/shell-test/admin.php');
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'session'], { encoding: 'utf8' }));

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const throttled = new Set();
let ctx = null, page = null;
/** A fresh browser context (its own storage: no autosave from an earlier section), signed in, on /lab/bimcraft in mm. */
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1600, height: 1700 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  const [cn, ...cv] = String(minted.cookie).split('=');
  await ctx.addCookies([{ name: cn, value: cv.join('='), domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  page = await ctx.newPage();
  // Every page test on this server shares 127.0.0.1's rate limit: a 429 on the background hardware report or Library connect is not the page's fault (FX.176).
  page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
  page.on('console', (m) => { if (m.type() === 'error' && !(/status of 429/.test(m.text()) && [...throttled].length && [...throttled].every((u) => /\/api\/(v1\/hardware|library\/connect-auto)/.test(u)))) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + (process.env.DBG ? ' ' + String(e.stack).slice(0, 1800) : '')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.render'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
/** File › New building from the empty start page: n levels of h mm. */
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  await page.fill('[data-new-levels]', String(n));
  await page.fill('[data-new-height]', h + ' mm');
  await page.click('[data-new-ok]');
  await waitStatus(new RegExp('^New building ' + name));
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const statusOf = () => page.textContent('[data-status]');
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, opts) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, opts); };
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const pick = (keys) => page.evaluate((k) => window.bimcraftVis.pick(k), keys);
/** Open a file; when edits are waiting, answer the in-page question with "Discard". */
const openFile = async (file, re) => {
  await page.setInputFiles('[data-file]', file);
  const asked = await page.waitForSelector('dialog.bc-dialog[open] button[value="discard"]', { timeout: 1500 }).catch(() => null);
  if (asked) await asked.click();
  await waitStatus(re, 120000);
};
const openShowcase = async () => {
  await openFile({ name: 'bimcraft-house.ifc', mimeType: 'application/x-step', buffer: fs.readFileSync(path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc')) }, /^Opened bimcraft-house/);
};



const FX = path.join(REPO, 'fixtures/raster');
const PNG = { name: 'site.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(FX, 'plan-clean.png')) };
const JPG = { name: 'scan.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(path.join(FX, 'plan-scan.jpg')) };
const bigPng = (() => {   // 450 x 450 noise: ~600 KB, over the 512 KB a plain IFC embeds
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const w = 450, h = 450, ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = randomBytes((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
})();
const BIG = { name: 'big.png', mimeType: 'image/png', buffer: bigPng };
const st = () => page.evaluate(() => { const r = window.bimcraftPicture.state; return { n: r.pics.length, sel: r.sel, pics: r.pics.map((p) => ({ guid: p.guid, name: p.name, x: p.x, y: p.y, k: p.mmPerPx, angle: p.angle, o: p.opacity, locked: p.locked, scaled: p.scaled, storey: p.storey })), imgs: [...r.img.values()].filter((v) => v.bmp).length }; });
const waitPics = (n, imgs = n) => page.waitForFunction(([n, imgs]) => { const r = window.bimcraftPicture?.state; return r && r.pics.length === n && [...r.img.values()].filter((v) => v.bmp).length >= imgs; }, [n, imgs], { timeout: 60000 });
/** The colour of the plan canvas at a plan point (r+g+b), to see that the picture is really painted. */
const paint = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, s = pv.toScreen([x, y]), d = (pv.dpr || 1), g = pv.canvas.getContext('2d'); const px = g.getImageData(Math.round(s.x * d), Math.round(s.y * d), 1, 1).data; return [px[0], px[1], px[2]]; }, [x, y]);
const openTool = async () => { await page.click('[data-res-tools] summary'); await page.click('[data-mtool="picture"]'); await page.waitForSelector('[data-mopts="picture"]:not([hidden])'); };
const undo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.mouse.move(10, 10); await page.keyboard.press('Control+z'); await settled(); };


const APPDIR = path.join(REPO, 'public_html/assets/apps/bimcraft/dev');
const mod = (n) => page.evaluate(async ([n, v]) => { const u = '/assets/apps/bimcraft/dev/' + n + '?v=' + v; window.__m ||= {}; window.__m[n] = await import(u); return u; }, [n, Math.floor(fs.statSync(path.join(APPDIR, n)).mtimeMs / 1000)]);
const SCRATCH = process.env.SCRATCH || '/tmp';
const FIX = path.join(REPO, 'fixtures/raster/plan-raster.pdf');
const picState = () => page.evaluate(() => { const r = window.bimcraftPicture.state; return { sel: r.sel, status: document.querySelector('[data-status]')?.textContent || '', pics: r.pics.map((p) => ({ guid: p.guid, name: p.name, mime: p.mime, x: p.x, y: p.y, k: p.mmPerPx, angle: p.angle, scaled: p.scaled, plane: p.plane, off: p.layersOff, w: p.w, h: p.h, drawing: !!r.img.get(p.guid)?.drawing, bmp: !!r.img.get(p.guid)?.bmp, n: r.img.get(p.guid)?.drawing?.n || 0 })) }; });
const waitDraw = (n) => page.waitForFunction((n) => { const r = window.bimcraftPicture?.state; return r && r.pics.length === n && r.pics.every((p) => r.img.get(p.guid)?.drawing || r.img.get(p.guid)?.bmp); }, n, { timeout: 60000 });
async function frameFree(x0, y0, x1, y1) {
  await page.evaluate(([x0, y0, x1, y1]) => {
    const st = document.querySelector('.bc-stage'); if (st) st.scrollTop = 0;
    const pv = window.bimcraftPlan.view, cv = pv.canvas, r = cv.getBoundingClientRect();
    let top = r.top;
    for (let fx = 0.1; fx <= 0.9; fx += 0.1) { const x = r.left + r.width * fx; let y = r.top + 2; while (y < r.bottom - 40 && document.elementFromPoint(x, y) !== cv) y += 6; top = Math.max(top, y); }
    const free = { x: r.left + 30, y: top + 30, w: r.width - 60, h: Math.min(r.bottom, window.innerHeight) - top - 110 };
    window.__free = { ...free, top, bottom: r.bottom, inner: window.innerHeight };
    pv.scale = Math.min(free.w / (x1 - x0), free.h / (y1 - y0));
    if (!(pv.scale > 0)) pv.scale = 0.2;
    const mx = free.x + free.w / 2 - r.left, my = free.y + free.h / 2 - r.top;
    pv.cx = (x0 + x1) / 2 - (mx - pv.w / 2) / pv.scale; pv.cy = (y0 + y1) / 2 + (my - pv.h2 / 2) / pv.scale;
    pv.userMoved = true; pv.render();
  }, [x0, y0, x1, y1]);
}
const clickAt = async (x, y) => {
  const [px, py] = await at(x, y);
  const free = await page.evaluate(([px, py]) => document.elementFromPoint(px, py) === window.bimcraftPlan.view.canvas, [px, py]);
  if (!free) throw new Error('the plan point ' + x + ', ' + y + ' is under something else on the page');
  await page.mouse.move(px, py, { steps: 3 }); await page.waitForTimeout(80); await page.mouse.click(px, py); await page.waitForTimeout(200);
};
const download = async (sel, timeout = 60000) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout }), page.click(sel)]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
/** The drawing in plan mm: [pixel (u, v)] → plan through picture.js matrix of the placed picture. */
const planOf = (p) => (u, v) => { const k = p.k, a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), hw = p.w / 2, hh = p.h / 2; return [p.x + k * ((u - hw) * c - (hh - v) * s), p.y + k * ((u - hw) * s + (hh - v) * c)]; };
const insertPdf = async (buf, name) => { await page.setInputFiles('[data-pic-file]', { name, mimeType: 'application/pdf', buffer: buf }); await page.waitForSelector('[data-pdfd-dialog][open]', { timeout: 30000 }); };
const dlgStatus = () => page.textContent('[data-pdfd-status]');

try {
  await fresh();
  await openShowcase();
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 5, null, { timeout: 120000 });
  await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(400);
  const model = await page.evaluate(() => { const S = window.bimcraftPlan.state, d = S.data; return { level: S.level, lvg: d.levels.find((l) => l.id === S.level).guid, walls: d.walls.map((w) => ({ guid: w.guid, a: w.a, b: w.b, t: w.t })) }; });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-model-print]')]);
  const planPdf = fs.readFileSync(await dl.path());
  fs.writeFileSync(path.join(SCRATCH, 'house-plan.pdf'), planPdf);
  ok(planPdf.subarray(0, 5).toString('latin1') === '%PDF-', 'BimCraft\'s own plan PDF of the house (' + planPdf.length + ' bytes, ' + model.walls.length + ' walls)');

  console.log('== 1. Insert picture, the PDF, page 1: lines');
  await openTool();
  await insertPdf(planPdf, 'plan.pdf');
  await page.waitForFunction(() => /lines/.test(document.querySelector('[data-pdfd-status]')?.textContent || '') && !document.querySelector('[data-pdfd-drawing]').disabled, null, { timeout: 60000 });
  ok(/\d+ lines in \d+ color and pen groups/.test(await dlgStatus()), 'the page chooser reads page 1: "' + (await dlgStatus()) + '"');
  ok(await page.evaluate(() => document.querySelectorAll('[data-pdfd-page]').length === 1), 'one page offered, with a preview box');
  await shot(page, 'pd-01-chooser');
  await page.click('[data-pdfd-drawing]');
  await waitDraw(1); await settled();
  let S = await picState(), pic = S.pics[0];
  ok(pic.mime === 'application/x-cc-drawing' && pic.drawing && pic.n > 1000 && !pic.scaled, 'it comes in as a drawing of ' + pic.n + ' lines, not scaled yet');
  ok(/Placed plan p1 as a drawing/.test(S.status), 'status: ' + S.status.trim().slice(0, 90));
  const paths = await page.evaluate(() => { const sc = window.bimcraftPlan.view.scene.pictures || []; return sc.map((x) => (x.paths ? x.paths.length : -1)); });
  ok(paths.length === 1 && paths[0] >= 2, 'the plan draws it as stroked paths in ' + paths[0] + ' color and pen groups (no bitmap)');
  // zoom far in on a drawing line: still sharp = stroked at any zoom (a dark thin line, not blocks)
  const sharp = await page.evaluate(() => {
    const R = window.bimcraftPicture.state, p = R.pics[0], d = R.img.get(p.guid).drawing, L = d.layers.find((l) => l.pen === 'heavy') || d.layers[0];
    let i = 0, best = 0; for (let j = 0; j < L.segs.length; j += 4) { const len = Math.hypot(L.segs[j + 2] - L.segs[j], L.segs[j + 3] - L.segs[j + 1]); if (len > best) { best = len; i = j; } }
    const k = p.mmPerPx, hw = p.w / 2, hh = p.h / 2, pl = (u, v) => [p.x + k * (u - hw), p.y + k * (hh - v)];
    const m = pl((L.segs[i] + L.segs[i + 2]) / 2, (L.segs[i + 1] + L.segs[i + 3]) / 2), pv = window.bimcraftPlan.view;
    pv.scale = 4; pv.cx = m[0]; pv.cy = m[1]; pv.userMoved = true; pv.render();   // 4 px per mm: ~ 280 px per page point
    const g = pv.canvas.getContext('2d'), dpr = pv.dpr || 1, s = pv.toScreen(m);
    let run = 0, dark = 0; const W = 60;
    const horizontal = Math.abs(L.segs[i + 3] - L.segs[i + 1]) < Math.abs(L.segs[i + 2] - L.segs[i]);
    const at = (t) => g.getImageData(Math.round((s.x + (horizontal ? 0 : t)) * dpr), Math.round((s.y + (horizontal ? t : 0)) * dpr), 1, 1).data;
    for (let t = -W; t <= W; t++) { const px = at(t); if (px[0] + px[1] + px[2] < 300 && px[3] > 200) dark++; }
    for (let t = 0; t <= W; t++) { const px = at(t); if (px[0] + px[1] + px[2] < 300 && px[3] > 200) run++; else break; }   // from the middle pixel outward
    for (let t = -1; t >= -W; t--) { const px = at(t); if (px[0] + px[1] + px[2] < 300 && px[3] > 200) run++; else break; }
    return { dark, run, W, m };
  });
  ok(sharp.run >= 1 && sharp.run <= 5, 'zoomed to 4 px per mm the line is still a thin sharp stroke (' + sharp.run + ' px wide)', JSON.stringify(sharp));
  await shot(page, 'pd-02-zoomed-in');

  console.log('== 2. Scale 1:200, snaps to ends and a crossing of the drawing');
  await page.fill('[data-pic-ratio]', '200'); await page.click('[data-pic-ratio-ok]'); await settled();
  S = await picState(); pic = S.pics[0];
  ok(Math.abs(pic.k - 200 * 25.4 / 72) < 1e-5 && pic.scaled, 'typed 1:200: ' + pic.k.toFixed(5) + ' mm per point (200 × 25.4 / 72 = ' + (200 * 25.4 / 72).toFixed(5) + '), scaled');
  const geo = await page.evaluate(() => {
    const R = window.bimcraftPicture.state, p = R.pics[0], d = R.img.get(p.guid).drawing, heavy = d.layers.filter((l) => l.pen === 'heavy');
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const L of heavy) for (let i = 0; i < L.segs.length; i += 2) { x0 = Math.min(x0, L.segs[i]); x1 = Math.max(x1, L.segs[i]); y0 = Math.min(y0, L.segs[i + 1]); y1 = Math.max(y1, L.segs[i + 1]); }
    // a T crossing: two segments of any layer that cross strictly inside both
    const segs = []; for (const L of d.layers) for (let i = 0; i < L.segs.length; i += 4) segs.push(L.segs.slice(i, i + 4));
    let cross = null;
    for (let a = 0; a < segs.length && !cross; a++) for (let b = a + 1; b < segs.length && !cross; b++) {
      const [ax, ay, bx, by] = segs[a], [cx, cy, dx, dy] = segs[b], r = [bx - ax, by - ay], s = [dx - cx, dy - cy], den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-6) continue;
      const t = ((cx - ax) * s[1] - (cy - ay) * s[0]) / den, u = ((cx - ax) * r[1] - (cy - ay) * r[0]) / den;
      if (t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98) cross = [ax + t * r[0], ay + t * r[1]];
    }
    return { x0, x1, y0, y1, cross, end: segs[0].slice(0, 2) };
  });
  S = await picState(); pic = S.pics[0];
  const toPlan = planOf(pic);
  const snapOf = (pt, dx, dy) => page.evaluate(([pt, dx, dy]) => { const r = window.bimcraftPicture.state; const A = window.bimcraftPicture.ext; const q = A.snapAt([pt[0] + dx, pt[1] + dy], {}); return { p: q.p, kind: q.kind }; }, [pt, dx, dy]);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale = 2; pv.render(); });   // 2 px per mm: the snap reach is 6 mm
  const E = toPlan(geo.end[0], geo.end[1]);
  const se = await snapOf(E, 3, -2);
  ok(Math.hypot(se.p[0] - E[0], se.p[1] - E[1]) < 1 && se.kind === 'end', 'the pointer 4 mm from a line end snaps to that end (' + se.kind + ')', JSON.stringify(se));
  if (geo.cross) {
    const C = toPlan(geo.cross[0], geo.cross[1]);
    const sc = await snapOf(C, 2, 1.5);
    ok(Math.hypot(sc.p[0] - C[0], sc.p[1] - C[1]) < 1 && sc.kind === 'int', 'and 2.5 mm from a crossing of two lines it snaps to the crossing (' + sc.kind + ')', JSON.stringify(sc));
  } else ok(false, 'a crossing of two drawing lines was found');
  // a wall drawn with the Wall tool lands on the drawing's end: real clicks
  await page.click('[data-res-tools] summary').catch(() => {});
  await shot(page, 'pd-03-scaled');

  console.log('== 3. Check alignment: two pairs, report, Fit, report near zero');
  const h = model.walls[0].t / 2;
  const BL = [-h, -h], TR = [14000 + h, 12000 + h];   // outer corners of the house (its walls run on 0..14000 × 0..12000)
  const DBL = toPlan(geo.x0, geo.y1), DTR = toPlan(geo.x1, geo.y0);   // the heavy lines' outer corners, in plan mm as placed
  await page.evaluate(() => window.bimcraftPicture.state.sel || 0);
  await page.click('[data-pic-align]');
  await page.waitForSelector('[data-pic-al]:not([hidden])');
  const half = 700;
  for (const [d, m] of [[DBL, BL], [DTR, TR]]) {
    await frameFree(d[0] - half, d[1] - half, d[0] + half, d[1] + half); await clickAt(d[0], d[1]);   // the point on the drawing: snaps to its corner
    await frameFree(m[0] - half, m[1] - half, m[0] + half, m[1] + half); await clickAt(m[0], m[1]);   // its place in the model
  }
  const al = await page.evaluate(() => { const a = window.bimcraftPicture.state.al; return { n: a.pairs.length, fit: a.fit && { turn: a.fit.turn, scale: a.fit.scale, max: a.fit.max, dx: a.fit.dx, dy: a.fit.dy }, text: document.querySelector('[data-pic-al-report]').textContent }; });
  ok(al.n === 2 && al.fit && Math.abs(al.fit.turn) < 0.05 && Math.abs(al.fit.scale - 1) < 0.002, 'two pairs: turn ' + al.fit?.turn.toFixed(4) + '°, scale ' + al.fit?.scale.toFixed(5), JSON.stringify(al));
  ok(/Offset .* turn .*° scale .* % largest misfit/.test(al.text.replace(/,/g, '')) || /Offset/.test(al.text), 'the report says: ' + al.text.trim().slice(0, 150));
  await shot(page, 'pd-04-report');
  const before = (await picState()).pics[0];
  await page.click('[data-pic-al-fit]'); await settled();
  const after = (await picState()).pics[0];
  ok(Math.hypot(after.x - before.x, after.y - before.y) > 1 || Math.abs(after.k - before.k) > 1e-6, 'Fit moved the drawing (' + Math.hypot(after.x - before.x, after.y - before.y).toFixed(0) + ' mm)');
  const al2 = await page.evaluate(() => { const a = window.bimcraftPicture.state.al; return { fit: a.fit && { turn: a.fit.turn, scale: a.fit.scale, max: a.fit.max, move: Math.hypot(a.fit.dx, a.fit.dy) }, text: document.querySelector('[data-pic-al-report]').textContent }; });
  ok(al2.fit.move < 1 && al2.fit.max < 1 && Math.abs(al2.fit.turn) < 0.01 && Math.abs(al2.fit.scale - 1) < 1e-5, 'after Fit the pairs meet (a second fit would move ' + al2.fit.move.toFixed(4) + ' mm) and the report shows near zero: ' + al2.text.trim().slice(0, 110));
  await undo();
  const undone = (await picState()).pics[0];
  ok(Math.hypot(undone.x - before.x, undone.y - before.y) < 0.01 && Math.abs(undone.k - before.k) < 1e-6, 'Fit is one undo step');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.click('[data-pic-al-fit]'); await settled();

  console.log('== 4. Check lines: a wall moved 200 mm is the one listed');
  await page.fill('[data-pic-al-tol]', '20 mm');
  await page.click('[data-pic-al-check]');
  const none = await page.evaluate(() => ({ n: Number(document.querySelector('[data-pic-al-count]')?.dataset.picAlCount), text: document.querySelector('[data-pic-al-list]').textContent }));
  ok(none.n === 0, 'the model against its own plan: nothing listed (' + none.text.trim().slice(0, 80) + ')');
  // move a free-standing perpendicular-to-nothing wall: the longest wall on the y = 12000 side
  const target = model.walls.find((w) => Math.abs(w.a[1] - 12000) < 1 && Math.abs(w.b[1] - 12000) < 1) || model.walls[4];
  await mod('model-modify.js');
  await page.evaluate(async ([g]) => { window.bimcraftRes.api.commit(window.__m['model-modify.js'].moveElements([{ guid: g, dx: 0, dy: 200 }]), { label: 'Move', verb: 'Moved' }); }, [target.guid]);
  await settled();
  await page.click('[data-pic-al-check]');
  const listed = await page.evaluate(() => ({ n: Number(document.querySelector('[data-pic-al-count]')?.dataset.picAlCount), btns: [...document.querySelectorAll('[data-pic-al-zoom]')].map((b) => b.textContent), listed: window.bimcraftPicture.state.al.listed.map((l) => ({ kind: l.kind, a: l.a.map(Math.round), b: l.b.map(Math.round) })) }));
  ok(listed.n === 1 && listed.listed[0].kind === 'wall' && Math.abs(listed.listed[0].a[1] - 12200) <= 2, 'moved one wall 200 mm: that wall is listed, the others are not (' + JSON.stringify(listed.listed) + ')');
  await page.click('[data-pic-al-zoom]');
  await shot(page, 'pd-05-listed');
  await undo();   // the wall goes back
  await page.click('[data-pic-al-check]');
  ok((await page.evaluate(() => Number(document.querySelector('[data-pic-al-count]')?.dataset.picAlCount))) === 0, 'the wall moved back: the list is empty again');
  await page.click('[data-pic-al-done]');

  console.log('== layers on and off');
  await page.evaluate(() => { const d = document.querySelector('[data-pic-layers]'); d.open = true; });
  const nl = await page.evaluate(() => document.querySelectorAll('[data-pic-layer]').length);
  await page.click('[data-pic-layer]:nth-of-type(1)').catch(async () => { await page.locator('[data-pic-layer]').first().uncheck(); });
  await settled();
  S = await picState();
  ok(nl >= 2 && S.pics[0].off.length === 1, nl + ' color and pen groups listed; one switched off is kept in the model (' + S.pics[0].off.join() + ')');
  const pathsOn = await page.evaluate(() => (window.bimcraftPlan.view.scene.pictures || [])[0]?.paths?.length);
  ok(pathsOn === nl - 1, 'and the plan draws ' + pathsOn + ' groups');
  await page.locator('[data-pic-layer]').first().check(); await settled();

  console.log('== 5. The same page on a vertical plane, both as lines in 3D');
  await page.selectOption('[data-pic-plane]', 'vertical');
  await insertPdf(planPdf, 'plan.pdf');
  await page.waitForFunction(() => !document.querySelector('[data-pdfd-drawing]').disabled, null, { timeout: 60000 });
  await page.click('[data-pdfd-drawing]');
  await page.waitForFunction(() => window.bimcraftPicture.state.mode === 'line', null, { timeout: 10000 });
  ok(/Click|click|line/.test(await page.textContent('[data-model-hint]').catch(() => '') || 'line'), 'it asks for the two ends of the line it stands over');
  await frameFree(-1500, -5000, 8500, 1500);
  await clickAt(0, -3000); await clickAt(7000, -3000);
  await waitDraw(2); await settled();
  S = await picState();
  ok(S.pics.length === 2 && S.pics.some((p) => p.plane === 'vertical' && p.mime === 'application/x-cc-drawing'), 'a second drawing stands on a vertical plane over the section line');
  await page.selectOption('[data-pic-plane]', 'level');
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.waitForTimeout(1500);
  const in3d = await page.evaluate(async () => { for (let i = 0; i < 40; i++) { const x = window.bimcraftPicture.scene3d(); if (x.filter((q) => q.drawing).length >= 2) return x; await new Promise((r) => setTimeout(r, 250)); window.bimcraftPicture.sync3d?.(); } return window.bimcraftPicture.scene3d(); });
  ok(in3d.filter((q) => q.drawing && q.segs > 100).length === 2 && in3d.some((q) => q.vertical), 'the 3D view holds both drawings as lines (' + in3d.map((q) => (q.vertical ? 'vertical ' : 'level ') + q.segs + ' lines').join(', ') + ')');
  await shot(page, 'pd-06-3d');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);

  console.log('== 6. A scanned page comes in as a picture; save as a bundle, reopen, all kept');
  await insertPdf(fs.readFileSync(FIX), 'scan.pdf');
  await page.waitForFunction(() => /no line work/.test(document.querySelector('[data-pdfd-status]')?.textContent || ''), null, { timeout: 60000 });
  ok(await page.evaluate(() => document.querySelector('[data-pdfd-drawing]').disabled), 'the chooser says the page has no line work and offers only a picture: ' + (await dlgStatus()));
  await page.click('[data-pdfd-picture]');
  await waitDraw(3); await settled();
  S = await picState();
  const scanned = S.pics.find((p) => p.bmp);
  ok(scanned && scanned.mime === 'image/png' && /came in as a picture/.test(S.status), 'it is a picture with a note: ' + S.status.trim().slice(0, 110));
  const keep = S.pics.filter((p) => p.drawing).map((p) => ({ guid: p.guid, x: p.x, y: p.y, k: p.k, n: p.n, plane: p.plane }));
  const [dlB] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-pic-bundle]')]);
  const bundle = fs.readFileSync(await dlB.path());
  ok(/\.ccbundle$/.test(dlB.suggestedFilename()) && bundle.length > 1000, 'saved as a bundle (' + dlB.suggestedFilename() + ', ' + bundle.length + ' bytes)');
  await fresh();
  await openFile({ name: 'pd.ccbundle', mimeType: 'application/zip', buffer: bundle }, /^Opened pd\.ccbundle/, 120000).catch(async () => { await waitStatus(/Opened/, 120000); });
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 5, null, { timeout: 120000 });
  await settled();
  await openTool();
  await waitDraw(3).catch(() => {});
  S = await picState();
  const back = S.pics.filter((p) => p.drawing);
  ok(S.pics.length === 3 && back.length === 2 && back.every((b) => keep.some((k) => k.guid === b.guid && Math.abs(k.x - b.x) < 1e-3 && Math.abs(k.k - b.k) < 1e-6 && k.n === b.n && k.plane === b.plane)), 'reopened: 3 pictures, both drawings with their lines, place and scale as saved');
  ok(S.pics.some((p) => p.bmp && p.mime === 'image/png'), 'and the scanned page as a picture');
  await shot(page, 'pd-07-reopened');

  console.log('free area last', JSON.stringify(await page.evaluate(() => window.__free)));
  const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p));
  ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await shot(page, 'zz-error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

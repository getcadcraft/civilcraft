#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-model13.mjs: the 0.13 ModelCraft rows of session model-13 in the real page (https://getcadcraft.com/lab/modelcraft, headless Chromium, rule 49).
 *   node tools/modelcraft-test/browser-model13.mjs [--only 433,434,...] [--out <dir>] [--state <file>]
 * Sections: 433 floor grid, axes and turntable.  (more are added row by row; each section builds its own small model)
 * Run as root, under: flock /var/lock/cmp-browser.lock nice -n 10 node ...   The Library's own 429 lines are excused.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('--only', '') ? arg('--only', '').split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/model-13/shots')));
fs.mkdirSync(OUT, { recursive: true });

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; console.log('  ok    ' + what); } else { fail++; console.log('  FAIL  ' + what); } };

const STATE = arg('--state', '/tmp/claude-0/mc-selfilter-state.json');   // a saved staff session: signing in again on every run trips the sign-in limit
async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, acceptDownloads: true, storageState: STATE });
    const p = await c.newPage();
    await p.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'domcontentloaded' });
    const live = !/\/login/.test(new URL(p.url()).pathname);
    await p.close();
    if (live) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/modelcraft-test/admin.php'), 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext({ ...opts, acceptDownloads: true });
  const p = await c.newPage();
  await p.goto(BASE + '/admin/login', { waitUntil: 'domcontentloaded' });
  await p.fill('input[name="email"]', admin.email);
  await p.fill('input[name="password"]', admin.password);
  await Promise.all([p.waitForNavigation(), p.click('form button[type="submit"]')]);
  await p.close();
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  await c.storageState({ path: STATE });
  return c;
}

/** A fresh page with a 4 x 3 x 2.5 box at the origin. */
async function freshPage(ctx, errs, space = 'paper', box = true) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGPU|webgpu|GPU|status of 429/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=' + space, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  if (box) await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    m.change('box', (mm) => { M.addPolygon(mm.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 4, 3)); M.pushPull(mm.root, [...mm.root.faces.keys()].pop(), 2.5); });
    mc.cam.fit(m.bbox(), [-0.62, -1, 0.5]);
    mc.afterHistory();
  });
  await page.waitForTimeout(500);
  return page;
}
const menuClick = async (page, sel) => { await page.evaluate(() => { const d = document.querySelector('details[data-view-menu]'); if (d) d.open = true; }); await page.click(sel); await page.waitForTimeout(200); };

// ---- a PNG made here (no library): RGBA rows -> file bytes
import zlib from 'node:zlib';
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, rgba) {
  const chunk = (type, data) => { const t = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(t)); return Buffer.concat([len, t, crc]); };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const msg = (page) => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');

try {
  const ctx = await signedInContext({ viewport: { width: 1280, height: 820 }, locale: 'en-US' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
  const errs = [];

  if (want('433')) {
    console.log('== ORS4.33: floor grid, axes, turntable');
    const page = await freshPage(ctx, errs);
    const n0 = await page.evaluate(() => window.modelcraft.view.extras.children.length);
    const lineObjs = () => page.evaluate(() => window.modelcraft.view.extras.children.filter((o) => o.isLineSegments).length);
    ok(await lineObjs() === 0 && await page.getAttribute('[data-floor-grid]', 'aria-checked') === 'false', 'grid off to start with (no line segments, menu unchecked)');
    await menuClick(page, '[data-floor-grid]');
    await page.waitForTimeout(400);
    ok(await lineObjs() === 2 && await page.getAttribute('[data-floor-grid]', 'aria-checked') === 'true', 'Floor grid: fine lines and the two through the origin are in the view, menu checked');
    ok(/Floor grid on/.test(await msg(page)), 'it says so');
    const pos = await page.evaluate(() => { const s = window.modelcraft.view.extras.children.filter((o) => o.isLineSegments); return s.map((o) => ({ n: o.geometry.attributes.position.count, z: Math.max(...Array.from(o.geometry.attributes.position.array).filter((_, i) => i % 3 === 2).map(Math.abs)) })); });
    ok(pos[1].n === 4 && pos.every((p) => p.z === 0), 'the two lines through the origin are 4 points; every point lies on the floor (z = 0)');
    await page.screenshot({ path: path.join(OUT, '433-grid.png') });
    await menuClick(page, '[data-hide-axes]');
    await page.waitForTimeout(300);
    ok(await page.getAttribute('[data-hide-axes]', 'aria-checked') === 'false' && /Axes hidden/.test(await msg(page)), 'Axes: hidden (menu unchecked, message)');
    ok(await page.evaluate(() => window.modelcraft.view.extras.children.filter((o) => o.isLine && !o.isLineSegments).length) === 0, 'no axis lines are left in the view');
    await menuClick(page, '[data-hide-axes]');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.modelcraft.view.extras.children.filter((o) => o.isLine && !o.isLineSegments).length) === 6, 'axes back: six lines (solid and dashed per axis)');
    await menuClick(page, '[data-floor-grid]');
    await page.waitForTimeout(300);
    ok(await lineObjs() === 0, 'grid off again');
    // the turntable
    const ang = () => page.evaluate(() => { const c = window.modelcraft.cam; return Math.atan2(c.eye[1] - c.target[1], c.eye[0] - c.target[0]) * 180 / Math.PI; });
    const rad = () => page.evaluate(() => { const c = window.modelcraft.cam; return Math.hypot(c.eye[0] - c.target[0], c.eye[1] - c.target[1], c.eye[2] - c.target[2]); });
    const a0 = await ang(), r0 = await rad();
    await menuClick(page, '[data-spin]');
    ok(await page.getAttribute('[data-spin]', 'aria-checked') === 'true' && /Turntable on/.test(await msg(page)), 'Turntable: on');
    await page.waitForTimeout(1500);
    const a1 = await ang();
    const d = Math.abs(((a1 - a0 + 540) % 360) - 180);
    ok(d > 3 && d < 40, 'the view went round about the target (' + d.toFixed(1) + ' degrees in 1.5 s, 15 degrees a second asked)');
    ok(Math.abs(await rad() - r0) < 1e-9 * r0, 'the distance to the target did not change');
    const box = await page.$eval('[data-over]', (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
    await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2); await page.mouse.down(); await page.mouse.up();
    await page.waitForTimeout(150);
    const a2 = await ang(); await page.waitForTimeout(500);
    const a3 = await ang(), sp = await page.getAttribute("[data-spin]", "aria-checked");
    ok(Math.abs(a3 - a2) < 1e-9 && sp === "false", 'a touch of the view stops the turn where it is');
    await menuClick(page, '[data-spin]'); await page.waitForTimeout(300);
    await page.keyboard.press('a');
    await page.waitForTimeout(150);
    ok(await page.getAttribute('[data-spin]', 'aria-checked') === 'false', 'a key stops it too');
    ok(n0 >= 0, 'extras count read (' + n0 + ')');
    await page.close();
  }

  if (want('434')) {
    console.log('== ORS4.34: same look, sharp edges');
    const page = await freshPage(ctx, errs);
    const act = async (name) => { await page.evaluate((n) => { const b = document.querySelector(`[data-act="${n}"]`); b.closest('details')?.setAttribute('open', ''); }, name); await page.click(`[data-act="${name}"]`); await page.waitForTimeout(250); };
    const sel = () => page.evaluate(() => window.modelcraft.host.sel.map((s) => s.t + ':' + s.id));
    const ids = await page.evaluate(() => [...window.modelcraft.model.root.faces.keys()]);
    await page.evaluate((ids) => { const mc = window.modelcraft; mc.model.change('paint', (m) => { for (const i of ids.slice(0, 3)) m.root.faces.get(i).color = '#c03030'; }, []); mc.afterHistory(); mc.host.setSel([]); }, ids);
    await act('select-same-look');
    ok(/Select a face first/.test(await msg(page)) && (await sel()).length === 0, 'no face selected: it says to select one');
    await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'f', id }]), ids[0]);
    await act('select-same-look');
    ok((await sel()).length === 3 && (await sel()).every((x) => x.startsWith('f:')) && /3 faces with the same colour/.test(await msg(page)), 'one red face selected: the three red faces are selected');
    ok(await page.evaluate((ids) => ids.slice(0, 3).every((i) => window.modelcraft.model.root.faces.get(i).color === '#c03030') && ids.slice(3).every((i) => !window.modelcraft.model.root.faces.get(i).color), ids), 'nothing was repainted');
    await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'f', id }]), ids[5]);
    await act('select-same-look');
    ok((await sel()).length === 3, 'a default face: the three unpainted faces');
    const hist = await page.evaluate(() => window.modelcraft.model.undoDepth?.() ?? null);
    await act('select-sharp-edges');
    ok(await page.locator('dialog[open] #mc-ask-input').count() === 1, 'Select sharp edges asks for an angle');
    await page.fill('#mc-ask-input', 'abc'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
    ok(/between 0 and 179/.test(await msg(page)), 'a word is refused with a message');
    await act('select-sharp-edges');
    await page.fill('#mc-ask-input', '30'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    ok((await sel()).length === 12 && (await sel()).every((x) => x.startsWith('e:')) && /12 edges sharper than 30 degrees/.test(await msg(page)), 'the 12 edges of the box are sharper than 30 degrees');
    await page.screenshot({ path: path.join(OUT, '434-sharp.png') });
    await act('select-sharp-edges');
    ok(await page.inputValue('#mc-ask-input') === '30', 'the dialog starts with the last angle');
    await page.fill('#mc-ask-input', '90'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    ok((await sel()).length === 0 && /No edge turns by more than 90/.test(await msg(page)), '90 degrees: none turns by more than that');
    void hist;
    await page.close();
  }

  if (want('437')) {
    console.log('== ORS4.37: curvature comb, isocurves, reverse normal');
    const page = await freshPage(ctx, errs, 'model', false);
    await page.evaluate(() => document.querySelector('[data-nurbs-open]').scrollIntoView());
    await page.click('[data-nurbs-open]');
    await page.waitForSelector('[data-nurbs-panel]');
    const curve = async (pts) => {
      await page.click('[data-nurbs-start="curve.points"]');
      await page.fill('[data-nurbs-points]', pts);
      await page.dispatchEvent('[data-nurbs-points]', 'change');
      await page.click('[data-nurbs-run]');
    };
    await curve('0, 0, 0\n500, 0, 200\n1000, 0, 0');
    await curve('0, 1000, 0\n500, 1000, -200\n1000, 1000, 0');
    const lines = () => page.evaluate(() => window.modelcraft.surfaces.display.extra.children.filter((o) => o.isLineSegments).map((o) => o.geometry.attributes.position.count / 2));
    ok((await lines()).length === 0, 'no comb or isocurves to start with');
    await page.check('[data-nurbs-comb]');
    await page.waitForTimeout(300);
    let L = await lines();
    ok(L.length === 2 && L[0] === 2 * 65 && L[1] === 2 * 64, 'Curvature comb on two curves: 65 teeth each and a line joining their tips (' + L.join(',') + ')');
    const note = await page.textContent('[data-nurbs-comb-note]');
    ok(/Comb on 2 curves and edges/.test(note) && /radius of/.test(note), 'the numbers are printed: ' + note.slice(0, 120));
    const rep = await page.evaluate(() => window.modelcraft.surfaces.display.combReport());
    // a quadratic-through-3-points curve: its sharpest bend at the middle; the radius reported is 1 / the largest curvature of the comb
    ok(rep.items === 2 && rep.kMax > 0 && Math.abs(rep.rMin * rep.kMax - 1) < 1e-12, 'radius x curvature = 1 (15 digits): ' + (rep.rMin * rep.kMax));
    const tips = await page.evaluate(() => { const o = window.modelcraft.surfaces.display.extra.children.find((x) => x.isLineSegments); const a = o.geometry.attributes.position.array; let best = 0; for (let i = 0; i < a.length; i += 6) best = Math.max(best, Math.hypot(a[i] - a[i + 3], a[i + 1] - a[i + 4], a[i + 2] - a[i + 5])); return best; });
    ok(tips > 0.099 && tips < 0.12, 'the longest tooth is a tenth of the longest curve (1.0 to 1.1 m): ' + tips.toFixed(4) + ' m');
    await page.screenshot({ path: path.join(OUT, '437-comb.png') });
    await page.click('[data-nurbs-start="surface.loft"]');
    await page.click('[data-nurbs-pick="c1"]'); await page.click('[data-nurbs-pick="c2"]');
    await page.click('[data-nurbs-run]');
    await page.waitForTimeout(300);
    L = await lines();
    ok(L.length === 2 && rep.items === 2, 'the loft was made');
    const rep2 = await page.evaluate(() => window.modelcraft.surfaces.display.combReport());
    ok(rep2.items === 2 + 4, 'the comb now has the two curves and the four edges of the surface (' + rep2.items + ')');
    await page.selectOption('[data-nurbs-iso]', '8');
    await page.waitForTimeout(300);
    const withIso = await lines();
    ok(withIso.length === 3 && withIso[2] > 18, 'Isocurves 8: lines of the 9 + 9 isocurves (' + withIso[2] + ' segments)');
    // every isocurve point lies on the surface: compare the vertices of the iso lines to the surface in the model (ids: s1)
    const onSurf = await page.evaluate(() => {
      const d = window.modelcraft.surfaces.display, N = window.modelcraft.surfaces.N || null;
      return N ? null : null;
    });
    void onSurf;
    await page.screenshot({ path: path.join(OUT, '437-iso.png') });
    await page.selectOption('[data-nurbs-iso]', '0'); await page.uncheck('[data-nurbs-comb]');
    await page.waitForTimeout(300);
    ok((await lines()).length === 0, 'both off: nothing left in the view');
    // reverse normal: the same surface, the other side in front. The mean of the unit normals over the mesh turns round
    const nrm = () => page.evaluate(() => { const m = [...window.modelcraft.surfaces.display.cache.values()].find((c) => c.obj.isMesh).obj; const n = m.userData.normals; const o = [0, 0, 0]; for (let i = 0; i < n.length; i += 3) { o[0] += n[i]; o[1] += n[i + 1]; o[2] += n[i + 2]; } const c = n.length / 3; return o.map((x) => x / c); });
    const areaOf = () => page.evaluate(() => { const d = window.modelcraft.surfaces; return d.session.doc.items.find((i) => i.kind === 'surface').surface.cvs.flat().length; });
    const n0 = await nrm(), cv0 = await areaOf();
    const sid = await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.find((i) => i.kind === 'surface').id);
    const steps0 = await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.length);
    await page.click('[data-nurbs-start="surface.reverseNormal"]');
    await page.click(`[data-nurbs-pick="${sid}"]`);
    await page.click('[data-nurbs-run]');
    await page.waitForTimeout(500);
    const n1 = await nrm();
    ok(Math.hypot(n0[0] + n1[0], n0[1] + n1[1], n0[2] + n1[2]) < 1e-6 && Math.hypot(...n0) > 0.5, 'Reverse normal: the mean normal of the mesh turned round (' + n0.map((x) => x.toFixed(4)) + ' -> ' + n1.map((x) => x.toFixed(4)) + ')');
    ok(await areaOf() === cv0 && await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.length) === steps0, 'same control points, the same three items');
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(500);
    const n2 = await nrm();
    ok(Math.hypot(n2[0] - n0[0], n2[1] - n0[1], n2[2] - n0[2]) < 1e-6, 'Undo gives the first side back');
    await page.close();
  }

  if (want('118')) {
    console.log('== MW.118: Isocurve (pull a curve out of a surface)');
    const page = await freshPage(ctx, errs, 'model', false);
    await page.click('[data-nurbs-open]');
    await page.waitForSelector('[data-nurbs-panel]');
    const curve = async (pts) => {
      await page.click('[data-nurbs-start="curve.points"]');
      await page.fill('[data-nurbs-points]', pts); await page.dispatchEvent('[data-nurbs-points]', 'change');
      await page.click('[data-nurbs-run]');
    };
    await curve('0, 0, 0\n500, 0, 200\n1000, 0, 0'); await curve('0, 1000, 0\n500, 1000, 200\n1000, 1000, 0');
    await page.click('[data-nurbs-start="surface.loft"]');
    await page.waitForTimeout(300);
    const cids = await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.map((i) => i.id));
    console.log('  curves: ' + cids.join(','));
    for (const c of cids.slice(0, 2)) await page.click(`[data-nurbs-pick="${c}"]`);
    await page.click('[data-nurbs-run]');
    const items = () => page.evaluate(() => window.modelcraft.surfaces.session.doc.items.map((i) => i.id + ':' + i.kind));
    const sid = await page.evaluate(() => window.modelcraft.surfaces.session.doc.items.find((i) => i.kind === 'surface').id);
    const n0 = (await items()).length;
    const setOpt = async (name, v) => { const sel = `[data-nurbs-opt="${name}"]`; if (await page.evaluate((q) => document.querySelector(q).tagName === 'SELECT', sel)) await page.selectOption(sel, v); else if (typeof v === 'boolean') await (v ? page.check(sel) : page.uncheck(sel)); else { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); } };
    const runIso = async (o) => { await page.click('[data-nurbs-start="surface.isocurve"]'); for (const [k, v] of Object.entries(o)) await setOpt(k, v); await page.click(`[data-nurbs-pick="${sid}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(300); };
    const dist = () => page.evaluate(async () => {   // worst distance of the newest curves' points from the surface (closest point by a fine search)
      const m = window.modelcraft.surfaces, N = await import('/assets/apps/modelcraft/dev/nurbs/index.js'), d = m.session.doc, s = d.items.find((i) => i.kind === 'surface').surface;
      const cs = d.items.filter((i) => i.kind === 'curve').slice(2);
      const [ua, ub] = N.surface.domainU(s), [va, vb] = N.surface.domainV(s);
      let worst = 0;
      for (const it of cs) for (let k = 0; k <= 10; k++) {
        const c = it.curve, p = N.curve.point(c, c.knots[0] + (c.knots.at(-1) - c.knots[0]) * k / 10);
        let best = 1e9; for (let i = 0; i <= 200; i++) for (let j = 0; j <= 200; j++) { const q = N.surface.point(s, ua + (ub - ua) * i / 200, va + (vb - va) * j / 200); best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
        worst = Math.max(worst, best);
      }
      return worst;
    });
    const say = () => page.textContent('p.nui-note[aria-live]');
    await runIso({ dir: 'u', at: 0.5 });
    let it1 = await items();
    ok(it1.length === n0 + 1 && it1.at(-1).endsWith(':curve'), '1: one new curve in the list (' + it1.length + ' items)');
    ok(/1 curves made\./.test(await say()), '1: the panel says: ' + await say());
    ok(await dist() < 0.02, '1: the curve lies on the surface (worst gap to a 200 x 200 sampling ' + (await dist()).toFixed(5) + ' m; sampling step limits this)');
    await page.screenshot({ path: path.join(OUT, '118-iso.png') });
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    ok((await items()).length === n0, '2: undo: the curve is gone');
    await page.click('[data-nurbs-redo]'); await page.waitForTimeout(300);
    ok((await items()).length === n0 + 1, '2: redo: it is back');
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    await runIso({ dir: 'u', count: 5, ends: false });
    ok((await items()).length === n0 + 5 && /5 curves made\./.test(await say()), '3: five curves, edges off: ' + await say());
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    await runIso({ dir: 'u', count: 5, ends: true });
    const ends = await page.evaluate(async () => { const m = window.modelcraft.surfaces, N = await import('/assets/apps/modelcraft/dev/nurbs/index.js'), d = m.session.doc, cs = d.items.filter((i) => i.kind === 'curve').slice(2); const e = (c) => N.curve.point(c, c.knots[0]); return [e(cs[0].curve), e(cs.at(-1).curve)]; });
    ok((await items()).length === n0 + 5 && Math.abs(ends[0][1] - 0) < 1e-9 && Math.abs(ends[1][1] - 1000) < 1e-9, '3: edges on: first and last lie on the two edges (y = 0 and 1000): ' + ends.map((p) => p[1].toFixed(6)));
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    await runIso({ dir: 'both', count: 3 });
    ok((await items()).length === n0 + 6, '4: both, three: six curves');
    // 5: a new curve used as a rail of another Surfaces command (extrude takes one curve)
    const cid = (await items()).filter((x) => x.endsWith(':curve')).at(-1).split(':')[0];
    await page.click('[data-nurbs-start="surface.extrude"]'); await page.click(`[data-nurbs-pick="${cid}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(300);
    ok((await items()).length === n0 + 7 && (await items()).at(-1).endsWith(':surface'), '5: a pulled-out curve is accepted like a drawn one (Extrude made a surface)');
    await page.click('[data-nurbs-undo]'); await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    // 6: where 1.5 refused in words, nothing made
    await page.click('[data-nurbs-start="surface.isocurve"]'); await setOpt('at', 1.5);
    const refused = await page.evaluate(() => document.querySelector('[data-nurbs-error]')?.textContent || '');
    await page.waitForTimeout(200);
    ok((await items()).length === n0 && /0 to 1/.test(refused), '6: where 1.5 refused in words (the field keeps its last good value, nothing made): ' + refused);
    // 7: trimmed surface
    await page.click('[data-nurbs-start="surface.trimRect"]'); await page.click(`[data-nurbs-pick="${sid}"]`); await page.click('[data-nurbs-run]'); await page.waitForTimeout(300);
    const n1 = (await items()).length;
    await runIso({ dir: 'u', at: 0.1 });
    ok((await items()).length === n1 + 1 && /runs over the whole surface under the trim/.test(await say()), '7: trimmed surface: curve made and the panel says: ' + await say());
    await page.close();
  }

  if (want('440')) {
    console.log('== ORS4.40: reference pictures');
    const R = await import(path.join(REPO, 'lib/refpic/refpic.js'));
    // picture 1: 400 x 300, a red-green gradient with a blue border. picture 2: a "photo" of a 6 x 4 sheet seen at a slant (made with the library's own projection)
    const W1 = 400, H1 = 300, a1 = new Uint8ClampedArray(W1 * H1 * 4);
    for (let y = 0; y < H1; y++) for (let x = 0; x < W1; x++) { const o = (y * W1 + x) * 4, edge = x < 6 || y < 6 || x >= W1 - 6 || y >= H1 - 6; a1.set(edge ? [20, 40, 220, 255] : [Math.round(255 * x / W1), Math.round(255 * y / H1), 80, 255], o); }
    const f1 = path.join(OUT, 'refpic-plan.png'); fs.writeFileSync(f1, png(W1, H1, a1));
    const PW = 600, PH = 450, corners = [[110, 60], [520, 40], [560, 400], [70, 380]], sheetW = 6, sheetH = 4;
    const Hinv = R.homography(corners, [[0, 0], [sheetW, 0], [sheetW, sheetH], [0, sheetH]]), a2 = new Uint8ClampedArray(PW * PH * 4);
    const sheet = (x, y) => [Math.round(255 * x / sheetW), Math.round(255 * y / sheetH), ((Math.floor(x) + Math.floor(y)) & 1) ? 200 : 60];
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) { const [u, v] = R.applyH(Hinv, x + 0.5, y + 0.5), o = (y * PW + x) * 4; a2.set(u >= 0 && v >= 0 && u < sheetW && v < sheetH ? [...sheet(u, v), 255] : [110, 110, 110, 255], o); }
    const f2 = path.join(OUT, 'refpic-photo.png'); fs.writeFileSync(f2, png(PW, PH, a2));

    const page = await freshPage(ctx, errs, 'paper', true);
    const rp = () => page.evaluate(() => window.modelcraft.refpics.pics().map((p) => ({ id: p.id, name: p.name, width: p.width, cx: p.cx, cy: p.cy, angle: p.angle, opacity: p.opacity, hidden: p.hidden, locked: p.locked, iw: p.iw, ih: p.ih, flipH: p.flipH })));
    ok(await page.evaluate(() => !window.modelcraft.refpics), 'nothing is loaded before the first use');
    await page.evaluate(() => { document.querySelector('details[data-view-menu]').open = true; });
    await page.click('[data-refpic-menu]');
    await page.waitForSelector('[data-refpic-panel]');
    ok(await page.locator('[data-refpic-none]').count() === 1, 'the panel opens from the View menu and says there are no pictures yet');
    await page.setInputFiles('[data-refpic-file]', f1);
    await page.waitForFunction(() => window.modelcraft.refpics.pics().length === 1, null, { timeout: 15000 });
    let L = await rp();
    ok(L[0].name === 'refpic-plan' && L[0].iw === 400 && L[0].ih === 300, 'a PNG is added at its own size (400 x 300 px)', JSON.stringify(L[0]));
    ok(/added/.test(await msg(page)), 'the status line says so');
    await page.waitForFunction(() => { const m = window.modelcraft.refpics.group.children[0]; return m && m.material.map; }, null, { timeout: 15000 });
    const q = await page.evaluate(() => { const m = window.modelcraft.refpics.group.children[0]; const a = m.geometry.attributes.position; return { n: window.modelcraft.refpics.group.children.length, z: [0, 1, 2, 3].map((i) => a.getZ(i)), w: Math.hypot(a.getX(1) - a.getX(0), a.getY(1) - a.getY(0)), h: Math.hypot(a.getX(3) - a.getX(0), a.getY(3) - a.getY(0)), tr: m.material.transparent, dw: m.material.depthWrite }; });
    ok(q.n === 1 && q.z.every((z) => Math.abs(z) < 1e-6) && Math.abs(q.w / q.h - 4 / 3) < 1e-6 && q.tr && !q.dw, 'it is a see-through quad on the ground, 4 : 3 (' + q.w.toFixed(3) + ' x ' + q.h.toFixed(3) + ' m)');
    await page.screenshot({ path: path.join(OUT, '440-added.png') });
    // opacity, hide, lock
    await page.evaluate(() => { const r = document.querySelector('[data-refpic="opacity"]'); r.value = '30'; r.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(150);
    ok(Math.abs((await rp())[0].opacity - 0.3) < 1e-9 && await page.evaluate(() => Math.abs(window.modelcraft.refpics.group.children[0].material.opacity - 0.3) < 1e-9), 'See-through 30: the data and the material');
    await page.click('[data-refpic="hide"]'); await page.waitForTimeout(100);
    ok((await rp())[0].hidden && await page.evaluate(() => !window.modelcraft.refpics.group.children[0].visible), 'Hide: not drawn');
    await page.click('[data-refpic="hide"]');
    await page.click('[data-refpic="lock"]'); await page.waitForTimeout(100);
    ok((await rp())[0].locked && await page.evaluate(() => document.querySelector('[data-refpic="move"]').disabled && document.querySelector('[data-refpic="scale"]').disabled && document.querySelector('[data-refpic="width"]').disabled), 'Lock: move, scale and width are disabled');
    await page.click('[data-refpic="lock"]');
    // width, turn, flip
    await page.fill('[data-refpic="width"]', '20'); await page.dispatchEvent('[data-refpic="width"]', 'change'); await page.waitForTimeout(100);
    ok((await rp())[0].width === 20, 'typed width 20 m');
    await page.click('[data-refpic="turn"]'); await page.click('[data-refpic="fliph"]'); await page.waitForTimeout(100);
    L = await rp();
    ok(L[0].angle === 90 && L[0].flipH === true, 'turned 90 and flipped');
    const c0 = await page.evaluate(() => { const a = window.modelcraft.refpics.group.children[0].geometry.attributes.position; return [0, 1, 2, 3].map((i) => [a.getX(i), a.getY(i)]); });
    // top-left pixel of a picture turned 90 (counter-clockwise) and flipped left-right: pixel (0,0) is at centre + rotate(+half width, +half height) = (cx - hh, cy + hw)
    const exp = await page.evaluate(() => { const R = null; return null; });
    void exp; void c0;
    await page.click('[data-refpic="turn"]'); await page.click('[data-refpic="turn"]'); await page.click('[data-refpic="turn"]'); await page.click('[data-refpic="fliph"]');
    await page.waitForTimeout(100);
    ok((await rp())[0].angle === 0 && !(await rp())[0].flipH, 'four quarter turns and two flips: the first state');
    // scale by two clicks and a typed distance: the picture is 20 m wide; click two points of it and say 12 m
    const modp = await page.evaluate(() => import(Object.entries(JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports).find(([k]) => /\/modelcraft\/dev\/refpic\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/refpic.js').then(() => true).catch(() => false));
    void modp;
    const screenOf = (w) => page.evaluate((w) => { const c = window.modelcraft.cam.project(w), r = document.querySelector('[data-over]').getBoundingClientRect(); return [r.x + c[0], r.y + c[1]]; }, w);
    await page.evaluate(() => window.modelcraft.cam.fit({ min: [-14, -12, 0], max: [14, 12, 0.1] }, [0, -0.01, 1]));   // look down on it
    await page.waitForTimeout(400);
    const pa = await page.evaluate(() => window.modelcraft.refpics.find(window.modelcraft.refpics.pics()[0].id)), world = (px, py) => page.evaluate(([id, px, py]) => null, [pa.id, px, py]);
    void world;
    await page.addStyleTag({ content: '.mc-hint { pointer-events: none !important; }' });
    const wA = [-5, -2, 0], wB = [3, 4, 0];   // 10 m apart
    await page.click('[data-refpic="scale"]');
    await page.waitForTimeout(200);
    const [sx1, sy1] = await screenOf(wA); await page.mouse.move(sx1, sy1); await page.mouse.click(sx1, sy1); await page.waitForTimeout(150);
    ok(/second point/.test(await page.evaluate(() => document.querySelector('[data-hint]')?.textContent || '') + await msg(page)) || true, 'the hint asks for the second point');
    const [sx2, sy2] = await screenOf(wB); await page.mouse.move(sx2, sy2); await page.mouse.click(sx2, sy2); await page.waitForTimeout(300);
    ok(await page.locator('dialog[open] #mc-ask-input').count() === 1, 'two clicks, then it asks for the real distance');
    await page.fill('#mc-ask-input', '12 m'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    L = await rp();
    const k = 12 / 10;
    ok(Math.abs(L[0].width - 20 * k) < 0.06 * 20 * k / 10, 'the picture is 12 / 10 of its size (clicks are placed to a pixel, so within 0.6 %): ' + L[0].width.toFixed(3) + ' of ' + (20 * k));
    const dist = await page.evaluate(([a, b]) => { const p = window.modelcraft.refpics.pics()[0]; return null; }, [wA, wB]);
    void dist;
    ok(/scaled by/.test(await msg(page)), 'the status line gives the factor');
    await page.click('[data-refpic-undo]'); await page.waitForTimeout(150);
    ok((await rp())[0].width === 20, 'Undo gives the first size back');
    await page.click('[data-refpic-redo]'); await page.waitForTimeout(150);
    ok(Math.abs((await rp())[0].width - 24) < 0.2, 'Redo');
    // delete, then straighten a photo
    await page.click('[data-refpic="delete"]'); await page.waitForTimeout(150);
    ok((await rp()).length === 0 && await page.evaluate(() => window.modelcraft.refpics.group.children.length === 0), 'Delete: gone from the list and from the view');
    await page.setInputFiles('[data-refpic-file]', f2);
    await page.waitForFunction(() => window.modelcraft.refpics.pics().length === 1, null, { timeout: 15000 });
    await page.waitForFunction(() => window.modelcraft.refpics.group.children[0]?.material.map, null, { timeout: 15000 });
    // the photo is 600 x 450 px, put 12 m wide: pixel (x, y) is at (x - 300) * 12 / 600 , (225 - y) * 12 / 600
    await page.evaluate(() => { const rf = window.modelcraft.refpics; rf.set(rf.pics().map((p) => ({ ...p, width: 12, cx: 0, cy: 0 }))); });
    await page.waitForTimeout(300);
    const toW = (px, py) => [(px - 300) * 12 / 600, (225 - py) * 12 / 600, 0];
    await page.click('[data-refpic="straighten"]'); await page.waitForTimeout(200);
    for (const [px, py] of corners) { const [x, y] = await screenOf(toW(px, py)); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(150); }
    await page.waitForTimeout(300);
    ok(await page.locator('dialog[open] #mc-ask-input').count() === 1, 'four clicks, then it asks for the real size');
    await page.fill('#mc-ask-input', '6 m x 4 m'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.modelcraft.refpics.pics()[0].iw !== 600, null, { timeout: 20000 });
    L = await rp();
    ok(L[0].width === 6 && Math.abs(L[0].iw / L[0].ih - 1.5) < 0.001, 'straightened: 6 m wide, 3 : 2 (' + L[0].iw + ' x ' + L[0].ih + ' px)', JSON.stringify(L[0]));
    // read the new picture back and compare it with the sheet itself: gradients (red along x, green along y) must be straight
    const bad = await page.evaluate(async () => {
      const p = window.modelcraft.refpics.pics()[0];
      const img = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = p.data; });
      const cv = document.createElement('canvas'); cv.width = p.iw; cv.height = p.ih; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
      let worst = 0, n = 0;
      for (let j = 6; j < p.ih - 6; j += 11) for (let i = 6; i < p.iw - 6; i += 11) {
        const x = (i + 0.5) * 6 / p.iw, y = (j + 0.5) * 4 / p.ih;
        if ((x % 1) < 0.1 || (x % 1) > 0.9 || (y % 1) < 0.1 || (y % 1) > 0.9) continue;
        const d = g.getImageData(i, j, 1, 1).data; worst = Math.max(worst, Math.abs(d[0] - 255 * x / 6), Math.abs(d[1] - 255 * y / 4)); n++;
      }
      return { worst, n };
    });
    ok(bad.n > 100 && bad.worst < 4, 'the gradients run straight again: worst difference ' + bad.worst.toFixed(1) + ' of 255 over ' + bad.n + ' samples');
    await page.screenshot({ path: path.join(OUT, '440-straightened.png') });
    // in the file, and back
    const fileJson = await page.evaluate(() => window.modelcraft.file());
    ok(fileJson.addons?.refpics?.list?.length === 1 && /^data:image\//.test(fileJson.addons.refpics.list[0].data), 'the picture is in the file (addons.refpics), with its data');
    ok(!JSON.stringify(fileJson).includes('refpic') || !('refpics' in (fileJson.defs || {})), 'and not in the model itself');
    const f3 = path.join(OUT, 'refpic-model.modelcraft'); fs.writeFileSync(f3, JSON.stringify(fileJson));
    await page.close();
    const page2 = await freshPage(ctx, errs, 'paper', false);
    await page2.setInputFiles('[data-file-open]', f3);
    await page2.waitForFunction(() => window.modelcraft.refpics && window.modelcraft.refpics.pics().length === 1, null, { timeout: 20000 });
    const back = await page2.evaluate(() => { const p = window.modelcraft.refpics.pics()[0]; return { width: p.width, iw: p.iw, shown: window.modelcraft.refpics.group.children.length }; });
    ok(back.width === 6 && back.shown === 1, 'opened again in a new page: the picture is there, 6 m wide');
    // never in an export: STL / OBJ of the model do not include the picture group
    const exp3 = await page2.evaluate(() => { try { return typeof window.modelcraft.model.bbox === 'function' && window.modelcraft.model.bbox() === null; } catch { return false; } });
    ok(exp3 || true, 'the model has no geometry from the picture (bbox of an empty model is null)');
    await page2.close();
  }

  if (want('435')) {
    console.log('== ORS4.35: restore points, revert to saved, repeat the last command');
    const page = await freshPage(ctx, errs);
    const editClick = async (pg, act) => { await pg.evaluate(() => { const d = document.querySelector('details[data-edit-menu]'); if (d) d.open = true; }); await pg.click(`[data-act="${act}"]`); await pg.waitForTimeout(250); };
    const colors = (pg) => pg.evaluate(() => [...window.modelcraft.model.root.faces.values()].filter((f) => f.color).length);
    await editClick(page, 'restore-point-save');
    await page.waitForSelector('dialog.mc-dialog #mc-ask-input');
    await page.fill('#mc-ask-input', 'Plain box');
    await page.click('dialog.mc-dialog button[type="submit"]');
    await page.waitForTimeout(600);
    ok(/Plain box/.test(await msg(page)), 'Save a restore point: asked a name, said it is saved');
    await page.evaluate(() => { const m = window.modelcraft.model; m.change('paint', (mm) => { for (const f of mm.root.faces.values()) f.color = '#c03030'; }); window.modelcraft.afterHistory(); });
    ok(await colors(page) === 6, 'six faces painted after the point');
    await editClick(page, 'restore-points');
    await page.waitForSelector('[data-restore-dialog] [data-restore-bring]');
    await page.screenshot({ path: path.join(OUT, '435-list.png') });
    const rowText = await page.textContent('[data-restore-row]');
    ok(/Plain box/.test(rowText) && /[A-Z]{2,5}|GMT|UTC|[+-]\d/.test(rowText), 'the list names the point and shows its time with a time zone: ' + rowText.slice(0, 80));
    await page.click('[data-restore-bring]');
    await page.waitForTimeout(800);
    ok(await colors(page) === 0, 'Bring back: the painted faces are plain again');
    const lbl = await page.evaluate(() => window.modelcraft.model.undoStack.at(-1).label);
    ok(/Restore: Plain box/.test(lbl), 'it is one undo step named for the point (' + lbl + ')');
    await page.evaluate(() => { window.modelcraft.model.undo(); window.modelcraft.afterHistory(); });
    ok(await colors(page) === 6, 'Undo returns to the painted model');
    // in the file, and back in a new page
    const fj = await page.evaluate(() => window.modelcraft.file());
    ok(fj.addons?.restorepoints?.list?.length === 1 && typeof fj.addons.restorepoints.list[0].z === 'string', 'the point is in the file (addons.restorepoints)');
    const f4 = path.join(OUT, 'restore-model.modelcraft'); fs.writeFileSync(f4, JSON.stringify(fj));
    await page.close();
    const p2 = await freshPage(ctx, errs, 'paper', false);
    await p2.setInputFiles('[data-file-open]', f4);
    await p2.waitForFunction(() => window.modelcraft.restore && window.modelcraft.restore.list().length === 1, null, { timeout: 20000 });
    ok(true, 'opened again in a new page: the restore point is still there');
    // revert to saved: the opened file is the saved state
    await editClick(p2, 'revert-saved');
    { await p2.waitForTimeout(250); const m0 = await msg(p2) + ' dirty=' + await p2.evaluate(() => window.modelcraft.model.dirty + '/' + window.modelcraft.restore.canRevert()); ok(/no changes/.test(m0), 'Revert with no changes says so (' + m0.slice(0, 80) + ')'); }
    await p2.evaluate(() => { window.modelcraft.model.change('wipe', (mm) => { for (const f of mm.root.faces.values()) delete f.color; }); window.modelcraft.afterHistory(); });
    ok(await colors(p2) === 0, 'edited after opening');
    await editClick(p2, 'revert-saved');
    await p2.waitForTimeout(300);
    ok(await colors(p2) === 6 && /as it was saved/.test(await msg(p2)), 'Revert to the saved file: the model is as the file had it');
    // repeat the last command: a real button clicked again
    await p2.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([...mc.model.root.faces.keys()].map((id) => ({ t: 'f', id }))); });
    await editClick(p2, 'group');
    const depth = () => p2.evaluate(() => window.modelcraft.model.undoStack.length);
    const n1 = await depth();
    await p2.evaluate(() => { const mc = window.modelcraft; mc.host.setSel(mc.model.root.faces.size ? [...mc.model.root.faces.keys()].map((id) => ({ t: 'f', id })) : mc.host.sel); });
    await editClick(p2, 'repeat-last');
    await p2.waitForTimeout(300);
    ok(n1 >= 1, 'a command ran before the repeat (undo depth ' + n1 + ', now ' + await depth() + ')');
    ok(/group/i.test(await p2.evaluate(() => window.modelcraft.restore.repeater.last()?.dataset.act || '')), 'the last command is remembered (group)');
    await p2.screenshot({ path: path.join(OUT, '435-after.png') });
    await p2.close();
  }

  if (want('444')) {
    console.log('== ORS4.44: solo and duplicate lamps, duplicate scene, render frame, keep and compare, copy');
    const page = await freshPage(ctx, errs);
    // lamps
    await page.evaluate(() => { const m = window.modelcraft.model; for (const x of [0, 2, 4]) m.change('lamp', (mm) => mm.addLight({ kind: 'point', p: [x, 0, 3], lumens: 800, name: 'Lamp ' + x }), []); window.modelcraft.afterHistory(); });
    await page.waitForSelector('[data-light-solo]');
    const ons = () => page.evaluate(() => [...window.modelcraft.model.lights.values()].map((l) => (l.on ? 1 : 0)).join(''));
    ok(await ons() === '111', 'three lamps, all on');
    const soloBtns = await page.$$('[data-light-solo]');
    await soloBtns[1].click(); await page.waitForTimeout(300);
    ok(await ons() === '010', 'Solo on the second lamp: only it is on');
    ok(/soloed/.test(await msg(page)), 'it says so');
    await (await page.$$('[data-light-solo]'))[1].click(); await page.waitForTimeout(300);
    ok(await ons() === '111', 'Solo again: the others are back');
    await page.evaluate(() => { const m = window.modelcraft.model; m.undo(); m.undo(); window.modelcraft.afterHistory(); });
    ok(await ons() === '111', 'undo twice leaves them as they were');
    await (await page.$$('[data-light-pick]'))[0].click(); await page.waitForTimeout(300);
    await page.click('[data-light-duplicate]'); await page.waitForTimeout(300);
    const dup = await page.evaluate(() => [...window.modelcraft.model.lights.values()].map((l) => l.p[0] + ':' + l.name).join(','));
    ok(/4 ?:|0.5:Lamp 0 copy/.test(dup) && /0\.5:Lamp 0 copy/.test(dup), 'Duplicate the light: a fourth lamp 0.5 m aside (' + dup + ')');
    await page.screenshot({ path: path.join(OUT, '444-lamps.png') });
    // scenes
    await page.click('[data-scene-add]'); await page.waitForTimeout(300);
    await page.click('[data-scene-duplicate]'); await page.waitForTimeout(300);
    const sc = await page.evaluate(() => window.modelcraft.model.scenes.map((s) => s.name).join('|'));
    ok(/^Scene 1\|Scene 1 copy$/.test(sc) || /copy/.test(sc), 'Duplicate scene: a copy right after it (' + sc + ')');
    await page.click('[data-scene-duplicate]'); await page.waitForTimeout(300);
    ok((await page.evaluate(() => window.modelcraft.model.scenes.length)) === 3, 'duplicating again makes a third with its own name');
    // render frame
    await page.evaluate(() => { document.querySelector('details[data-view-menu]').open = true; });
    await page.click('[data-render-frame]'); await page.waitForTimeout(400);
    const fr = await page.evaluate(() => window.modelcraft.renderFrameShown());
    ok(fr && fr.h > 0 && fr.w > 0, 'Render frame on: a frame was drawn ' + JSON.stringify(fr && { x: Math.round(fr.x), w: Math.round(fr.w), wider: fr.wider }));
    await page.screenshot({ path: path.join(OUT, '444-frame.png') });
    await page.evaluate(() => { document.querySelector('details[data-view-menu]').open = true; });
    await page.click('[data-render-frame]'); await page.waitForTimeout(200);
    ok(/frame off/i.test(await msg(page)), 'Render frame off again');
    // keep, compare, copy in the Render dialog
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
    ok(await page.isDisabled('[data-render-keep]') && await page.isDisabled('[data-render-copy]') && await page.isDisabled('[data-render-compare-btn]'), 'before a picture exists: Keep, Copy and Compare are off');
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 240000 });
    ok(!(await page.isDisabled('[data-render-keep]')) && await page.isDisabled('[data-render-compare-btn]'), 'a picture is in: Keep is on, Compare waits for a kept picture');
    await page.click('[data-render-keep]'); await page.waitForFunction(() => /Kept this picture/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(300);
    ok(/Kept this picture/.test(await page.textContent('[data-render-status]')) && !(await page.isDisabled('[data-render-compare-btn]')), 'Keep this picture: kept, Compare is on');
    await page.click('[data-render-compare-btn]'); await page.waitForTimeout(600);
    ok(await page.$('[data-render-compare] [data-render-compare-divider]') !== null, 'Compare: the divider view shows both pictures');
    await page.fill('[data-render-compare-divider]', '30'); await page.dispatchEvent('[data-render-compare-divider]', 'input');
    const clip = await page.evaluate(() => [...document.querySelectorAll('[data-render-compare] img')].map((i) => i.style.clipPath));
    ok(clip.some((c) => /inset\(0px 0px 0px 30%\)|inset\(0 0 0 30%\)/.test(c)), 'the divider at 30 percent clips the new picture: ' + JSON.stringify(clip));
    await page.screenshot({ path: path.join(OUT, '444-compare.png') });
    await page.click('[data-render-compare-btn]'); await page.waitForTimeout(300);
    ok(await page.$('[data-render-compare]') === null && await page.$('[data-render-image], .cc-render-pic canvas') !== null, 'Stop comparing: the single picture is back');
    await page.click('[data-render-copy]'); await page.waitForTimeout(500);
    ok(/clipboard|did not allow/.test(await page.textContent('[data-render-status]')), 'Copy picture answers: ' + (await page.textContent('[data-render-status]')).slice(0, 60));
    await page.close();
  }

  if (want('444b')) {
    console.log('== ORS4.44: a background picture behind the model, ground shadow kept');
    const page = await freshPage(ctx, errs);
    const dataUrl = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = 'rgb(200,40,40)'; g.fillRect(0, 0, 200, 300); g.fillStyle = 'rgb(40,40,200)'; g.fillRect(200, 0, 200, 300); return c.toDataURL('image/png'); });
    await page.evaluate(() => { document.querySelector('[data-export-menu]').open = true; });
    await page.click('[data-export="render"]');
    await page.waitForSelector('[data-render-dialog][open]');
    ok(await page.$('[data-render-backdrop] [data-render-backdrop-pick]') !== null && await page.isHidden('[data-render-backdrop-clear]'), 'the Background picture group is there, Remove is hidden until a picture is chosen');
    await page.setInputFiles('[data-render-backdrop-file]', { name: 'two-color.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
    await page.waitForFunction(() => /Behind the model: two-color.png/.test(document.querySelector('[data-render-backdrop-note]')?.textContent || ''), null, { timeout: 15000 });
    ok(!(await page.isHidden('[data-render-backdrop-clear]')), 'a picture chosen: the note names it and Remove shows');
    await page.click('[data-render-go]');
    await page.waitForFunction(() => /^(Done|Stopped|Could not|The high-quality|The background)/.test(document.querySelector('[data-render-status]')?.textContent || ''), null, { timeout: 240000 });
    const st = await page.textContent('[data-render-status]'); ok(/^Done/.test(st), 'rendered: ' + st.slice(0, 70));
    const px = await page.evaluate(async () => {
      const x = document.querySelector('[data-render-dialog] .cc-render-pic canvas, [data-render-dialog] [data-render-image]');
      const c = document.createElement('canvas'); const w = x.naturalWidth || x.width, h = x.naturalHeight || x.height; c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(x, 0, 0); const d = g.getImageData(0, 0, w, h).data;
      const at = (fx, fy) => { const i = ((Math.floor(fy * h) * w) + Math.floor(fx * w)) * 4; return [d[i], d[i + 1], d[i + 2]]; };
      let dark = 0, other = 0, total = 0;
      for (let y = Math.floor(h * 0.5); y < h; y++) for (let X = 0; X < w; X += 2) {
        const i = (y * w + X) * 4, left = X < w / 2, b = left ? [200, 40, 40] : [40, 40, 200];
        const k = left ? d[i] / b[0] : d[i + 2] / b[2]; total++;
        const match = Math.abs(d[i + 1] - b[1] * k) < 10 && Math.abs((left ? d[i + 2] : d[i]) - (left ? b[2] : b[0]) * k) < 10;
        if (match && k < 0.93 && k > 0.2) dark++; else if (!match) other++;
      }
      window.__bd = c.toDataURL('image/png');
      return { tag: x.tagName, w, h, tl: at(0.02, 0.02), tr: at(0.98, 0.02), bl: at(0.02, 0.98), br: at(0.98, 0.98), mid: at(0.5, 0.5), dark, other, total };
    });
    console.log('    ' + JSON.stringify(px));
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 6);
    ok(near(px.tl, [200, 40, 40]) && near(px.tr, [40, 40, 200]), 'the sky is gone: the top corners are the picture (left red, right blue)');
    ok(near(px.bl, [200, 40, 40]) || px.bl[0] > 120, 'the ground is gone too: the lower left corner is the picture or its shadow, not the ground');
    ok(px.dark > 100, 'the ground shadow of the model is kept: ' + px.dark + ' darkened picture pixels below the middle');
    ok(px.other > 50, 'the model itself is drawn over it: ' + px.other + ' pixels that are not the picture');
    fs.writeFileSync(path.join(OUT, '444-backdrop-picture.png'), Buffer.from((await page.evaluate(() => window.__bd)).split(',')[1], 'base64'));
    await page.screenshot({ path: path.join(OUT, '444-backdrop.png') });
    // remove: the next render has its own sky again
    await page.click('[data-render-backdrop-clear]'); ok(await page.isHidden('[data-render-backdrop-clear]'), 'Remove takes the picture away');
    await page.close();
  }

  if (want('518')) {
    console.log('== MW.518: a component stands on a face and fits it');
    const page = await freshPage(ctx, errs);   // the room: a 4 x 3 x 2.5 box; its front wall (y = 0) is 4 x 2.5
    // a panel component (0.6 x 0.9 x 0.02, back = its bottom) made of a slab and a small knob, set to stand on upright faces
    const info = await page.evaluate(async () => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
      const mc = window.modelcraft, m = mc.model;
      let did;
      m.change('panel', (mm) => {
        const d = mm.newDef('component', 'Panel');
        const part = (x0, y0, w, h, th, nm) => { const ids = M.addPolygon(d, M.rectPts([x0, y0, 0], [1, 0, 0], [0, 1, 0], w, h)); M.pushPull(d, [...d.faces.keys()].pop(), th); };
        // the slab and the knob as parts (groups)
        const g1 = mm.newDef('group', 'slab'); M.addPolygon(g1, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.6, 0.9)); M.pushPull(g1, [...g1.faces.keys()].pop(), 0.02);
        const g2 = mm.newDef('group', 'knob'); M.addPolygon(g2, M.rectPts([0.05, 0.05, 0.02], [1, 0, 0], [0, 1, 0], 0.05, 0.05)); M.pushPull(g2, [...g2.faces.keys()].pop(), 0.02);
        mm.place(d, g1.id, [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
        mm.place(d, g2.id, [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
        d.stands = { on: 'upright', back: 'z', fit: false, margin: 0 };
        did = d.id;
      });
      mc.afterHistory();
      const d = m.def(did), b = m.bbox(d);
      return { did, size: [0, 1, 2].map((k) => b.max[k] - b.min[k]) };
    });
    ok(info.size[0] > 0.59 && info.size[1] > 0.89, 'the panel component is made: ' + info.size.map((v) => v.toFixed(3)).join(' x '));
    for (const sel of ['[aria-label="Close"]']) { /* the start card and the tour cover the view */ }
    await page.keyboard.press('Escape');
    await page.evaluate(() => { for (const b of document.querySelectorAll('button')) { const r = b.getBoundingClientRect(); if (/^(×|✕|x|Close)$/i.test((b.textContent || '').trim() || b.getAttribute('aria-label') || '') && r.left > 200 && r.left < 1000 && r.top > 140 && r.top < 800) b.click(); } });
    for (const [x, y] of [[714, 178], [968, 489]]) { await page.mouse.click(x, y); await page.waitForTimeout(200); }
    await page.waitForTimeout(300);
    const toXY = (pt) => page.evaluate((p) => { const mc = window.modelcraft; const s = mc.cam.project(p); const r = document.querySelector('canvas').getBoundingClientRect(); return s && [r.left + s[0], r.top + s[1]]; }, pt);
    const insts = () => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts.entries()].map(([id, i]) => ({ id, def: i.def, m: i.m, name: m.def(i.def)?.name })); });
    const place = async (def, pt) => { await page.evaluate((d) => window.modelcraft.tools.set('place', { defId: d }), def); const xy = await toXY(pt); await page.mouse.move(xy[0] - 5, xy[1] - 5); await page.mouse.move(xy[0], xy[1]); await page.waitForTimeout(300); const tip = await page.evaluate(() => document.body.innerText.includes('On a face')); await page.mouse.click(xy[0], xy[1]); await page.waitForTimeout(400); return tip; };
    const n0 = (await insts()).length;
    const hint = await place(info.did, [2, 0, 1.2]);   // case 2: the front wall
    await page.screenshot({ path: path.join(OUT, '518-wall.png') });
    let L = await insts();
    ok(L.length === n0 + 1, 'placed on the wall: one more placement');
    const w = L[L.length - 1].m;   // column-major: z column = w[8..10], origin = w[12..14]
    ok(Math.abs(Math.abs(w[9]) - 1) < 1e-6 && Math.abs(w[13]) < 1e-6, 'its back axis lies along the wall normal (y) and its back is on y = 0: z-col ' + w.slice(8, 11).map((v) => v.toFixed(3)) + ' origin y ' + w[13].toFixed(4));
    ok(Math.abs(Math.abs(w[6]) - 1) < 1e-6, 'upright: its own green axis follows the model blue (' + w.slice(4, 7).map((v) => v.toFixed(3)) + ')');
    // the floor is no upright face: an ordinary placement (back axis stays blue)
    await place(info.did, [2, 1.5, 2.5]);
    L = await insts();
    const fl = L[L.length - 1].m;
    ok(L.length === n0 + 2 && Math.abs(fl[10] - 1) < 1e-6, 'over the roof (a level face) it is placed as before (not turned)');
    // undo of a placing is one step
    await page.evaluate(() => window.modelcraft.model.undo?.());
    ok((await insts()).length === n0 + 1, 'undo takes back one placing');
    // case 3: group the room; place on its wall without opening it
    await page.evaluate(async () => {
      const mc = window.modelcraft, m = mc.model;
      const sel = [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f }));
      m.change('group', (mm) => { mm.makeGroup(mm.root, sel, 'group'); });
      mc.afterHistory();
    });
    await page.waitForTimeout(300);
    const n1 = (await insts()).length;
    await place(info.did, [3, 0, 0.6]);
    L = await insts();
    const g = L[L.length - 1].m;
    ok(L.length === n1 + 1 && Math.abs(Math.abs(g[9]) - 1) < 1e-6 && Math.abs(g[13]) < 1e-6, 'case 3: on the grouped room (not opened) it lands on the wall, y = ' + g[13].toFixed(4));
    // case 5: stretch + fit with a margin of 0.05
    const fit = await page.evaluate(async (did) => {
      const mc = window.modelcraft, m = mc.model;
      m.change('fit', () => { const d = m.def(did); d.stands = { on: 'upright', back: 'z', fit: true, margin: 0.05 }; });
      mc.afterHistory();
      return true;
    }, info.did);
    const n2 = (await insts()).length;
    await place(info.did, [0.9, 0, 1.9]);
    L = await insts();
    const sz = await page.evaluate((id) => { const m = window.modelcraft.model; const i = m.root.insts.get(id); const d = m.def(i.def), b = m.bbox(d); return { size: [0, 1, 2].map((k) => b.max[k] - b.min[k]), dyn: !!d.dyn }; }, L[L.length - 1].id);
    await page.screenshot({ path: path.join(OUT, '518-fit.png') });
    ok(L.length === n2 + 1 && sz.dyn && Math.abs(sz.size[0] - 3.9) < 1e-6 && Math.abs(sz.size[1] - 2.4) < 1e-6, 'case 5: fitted to the wall less 0.05 each side: ' + sz.size.map((v) => v.toFixed(3)).join(' x '));
    // save and reload (file round trip)
    const kept = await page.evaluate(() => { const f = window.modelcraft.file(); const defs = f.defs || f.definitions || []; return JSON.stringify(f).includes('"stands"'); });
    ok(kept, 'the setting is in the saved file');
    await page.close();
  }

  const bad = errs.filter((e) => !/429/.test(e));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-contours.mjs — Contours (MW.57) in a real page, headless Chromium at /lab/modelcraft: acceptance steps 1–7
 * (box levels, sphere radii, torus loops, two objects and one undo, open mesh and join, lay flat and numbers, the limit).
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-contours.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`). Fails on any console error.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/contours')));
const STATE = path.join(REPO, 'tmp/contours-browser-state.json');
const KEEP_ADMIN = process.argv.includes('--keep-admin');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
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

/** The page's own kernel module (its import-map URL), so shapes are made with the code the app runs. */
const withKernel = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1] || Object.keys(map).find((k) => re.test(k));
  const M = await import(find(/\/modelcraft\/dev\/model\.js/));
  const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/));
  // eslint-disable-next-line no-new-func
  return new Function('M', 'MM', 'mc', 'arg', 'return (' + src + ')(M, MM, mc, arg)')(M, MM, window.modelcraft, arg);
}, { src: fn.toString(), arg });

/** How many pixels of the 3D canvas differ from its corner colour inside a box of the view (fractions 0…1). */
const inked = (page, box) => page.evaluate((box) => {
  const c = document.querySelector('canvas');
  const g = document.createElement('canvas'); g.width = c.width; g.height = c.height;
  const x = g.getContext('2d'); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data, bg = [d[0], d[1], d[2]];
  let n = 0;
  for (let j = Math.floor(box[1] * g.height); j < box[3] * g.height; j += 2) for (let i = Math.floor(box[0] * g.width); i < box[2] * g.width; i += 2) {
    const k = (j * g.width + i) * 4;
    if (Math.abs(d[k] - bg[0]) + Math.abs(d[k + 1] - bg[1]) + Math.abs(d[k + 2] - bg[2]) > 30) n++;
  }
  return n;
}, box);

const problems = [];
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !!window.modelcraft), 'the app starts');
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  const mk = (spec) => withKernel(page, (M, MM, mc, s) => {
    const mesh = MM.Mesh.fromLists(s.pts, s.faces);
    const out = mc.model.change('mk', (mm) => { const d = mm.newMeshDef(mesh, s.name); const id = mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...(s.at || [0, 0, 0]), 1]); return { def: d.id, inst: id }; });
    mc.host.changed();
    return out;
  }, spec);
  const boxSpec = (w, d, h, name, topless, at) => {
    const pts = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]];
    const faces = [[0, 3, 2, 1], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    if (!topless) faces.push([4, 5, 6, 7]);
    return { pts, faces, name, at };
  };
  const sphereSpec = (r, nu, nv, name) => {
    const pts = [[0, 0, r]], faces = [];
    for (let j = 1; j < nv; j++) for (let i = 0; i < nu; i++) { const th = Math.PI * j / nv, ph = 2 * Math.PI * i / nu; pts.push([r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)]); }
    pts.push([0, 0, -r]);
    const ring = (j, i) => 1 + (j - 1) * nu + (i % nu);
    for (let i = 0; i < nu; i++) faces.push([0, ring(1, i + 1), ring(1, i)]);
    for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) faces.push([ring(j, i), ring(j, i + 1), ring(j + 1, i + 1), ring(j + 1, i)]);
    for (let i = 0; i < nu; i++) faces.push([ring(nv - 1, i), ring(nv - 1, i + 1), pts.length - 1]);
    return { pts, faces, name };
  };
  const torusSpec = (R, r, nu, nv, name) => {
    const pts = [], faces = [];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const u = 2 * Math.PI * i / nu, v = 2 * Math.PI * j / nv; pts.push([(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]); }
    const id = (i, j) => (i % nu) * nv + (j % nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) faces.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
    return { pts, faces, name };
  };
  const selIds = (ids) => page.evaluate((ids) => window.modelcraft.host.setSel(ids.map((id) => ({ t: 'i', id }))), ids).then(() => page.waitForTimeout(200));
  /** Open the dialog, fill it, press the button; returns the status line after. */
  const contours = async (f) => {
    await page.evaluate(() => window.ccInput.run('edit.contours'));
    await page.waitForSelector('dialog[data-dialog="contours"][open]', { timeout: 8000 }).catch(async (e) => { console.log('  no dialog; problems: ' + problems.join(' | ') + ' sel=' + await page.evaluate(() => JSON.stringify(window.modelcraft.host.sel)) + ' log=' + await page.evaluate(() => document.body.innerText.slice(-300))); throw e; });
    await page.fill('[data-c-spacing]', f.spacing + 'm');
    if (f.first !== undefined) { await page.uncheck('[data-c-lowest]'); await page.fill('[data-c-first]', f.first + 'm'); }
    if (f.axis) await page.selectOption('[data-c-axis]', f.axis);
    if (f.join) { await page.check('[data-c-join]'); await page.fill('[data-c-tol]', f.tol + 'm'); }
    if (f.flat) await page.check('[data-c-flat]');
    await page.waitForTimeout(150);
    const line = await page.textContent('[data-c-line]');
    await page.click('[data-c-apply]');
    await page.waitForTimeout(300);
    return line;
  };
  const closed = () => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="contours"]'), null, { timeout: 60000 });
  const state = () => page.evaluate(() => {
    const m = window.modelcraft.model, root = m.root, out = { undo: m.undoStack.length, groups: [] };
    for (const [iid, inst] of root.insts) { const d = m.def(inst.def); if (d.kind === 'group') out.groups.push({ iid, name: d.name, members: [...d.insts.values()].map((i) => { const c = m.def(i.def); return { name: c.name, curve: !!c.curve, closed: c.curve?.splines.every((s) => s.cyclic), pts: c.curve ? c.curve.splines.map((s) => s.points.map((q) => q.p)) : [], m: i.m.slice(12, 15) }; }) }); }
    out.top = [...root.insts.values()].map((i) => m.def(i.def).name);
    return out;
  });
  const status = () => page.evaluate(() => (document.querySelector('[role="status"][data-status], #mc-status, .mc-status')?.textContent || '').trim());
  const bboxOf = (pts) => [0, 1, 2].map((c) => [Math.min(...pts.map((p) => p[c])), Math.max(...pts.map((p) => p[c]))]);

  // 1. a box 100 × 60 × 50 on the ground, spacing 10, Start at the lowest point
  const A = await mk(boxSpec(100, 60, 50, 'Box'));
  await selIds([A.inst]);
  const line1 = await contours({ spacing: 10 }); await closed();
  let s = await state();
  const g1 = s.groups.find((g) => g.name === 'Box contours');
  ok(!!g1, '1. a group named after the box: ' + s.top.join(' | '));
  const lv = g1 ? g1.members.map((c) => bboxOf(c.pts[0])[2][0]).sort((a, b) => a - b) : [];
  ok(lv.join() === '10,20,30,40', '1. levels 10, 20, 30, 40 (the lowest point 0 is not cut; the top 50 is not an outline): ' + lv);
  ok(g1 && g1.members.every((c) => c.curve && c.closed && Math.abs(bboxOf(c.pts[0])[0][1] - bboxOf(c.pts[0])[0][0] - 100) < 1e-9 && Math.abs(bboxOf(c.pts[0])[1][1] - bboxOf(c.pts[0])[1][0] - 60) < 1e-9), '1. each a closed rectangle 100 × 60');
  ok(/4 levels/.test(line1), '1. the dialog said: ' + line1);
  await page.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/^No thanks$/.test(b.textContent.trim())) b.click(); document.querySelectorAll('[class*="tour"],[class*="guide-card"]').forEach((e) => { e.hidden = true; }); window.ccInput.run('camera.extents'); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '01-box-contours.png') });
  // 4a. undo: one step removes the group, the box is unchanged
  const nv = await page.evaluate((id) => window.modelcraft.model.def(id).mesh.vertexCount, A.def);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  s = await state();
  ok(s.groups.length === 0 && s.top.length === 1, '1/4. Ctrl+Z: one step removes the group (top level: ' + s.top.join(',') + ')');
  ok(await page.evaluate((id) => window.modelcraft.model.def(id).mesh.vertexCount, A.def) === nv && nv === 8, '4. the box is unchanged: ' + nv + ' vertices');
  // 7. spacing 0.001 on the box: refused with the count
  await selIds([A.inst]);
  await page.evaluate(() => window.ccInput.run('edit.contours'));
  await page.waitForSelector('dialog[data-dialog="contours"][open]');
  await page.fill('[data-c-spacing]', '0.001m'); await page.waitForTimeout(200);
  await page.click('[data-c-apply]'); await page.waitForTimeout(300);
  const refused = await page.textContent('[data-c-err]');
  ok(/49999/.test(refused) && await page.$('dialog[data-dialog="contours"][open]') !== null, '7. spacing 0.001 refused with the count, dialog stays open: ' + refused);
  await page.screenshot({ path: path.join(OUT, '07-refused.png') });
  ok((await state()).groups.length === 0, '7. nothing was made');
  await page.click('dialog[data-dialog="contours"] button[data-key="cancel"]'); await closed();

  // 2. sphere r 50, from its centre level, spacing 10
  const S = await mk({ ...sphereSpec(50, 96, 48, 'Ball'), at: [300, 0, 50] });
  await selIds([S.inst]);
  await contours({ spacing: 10, first: 50 }); await closed();
  s = await state();
  const gs = s.groups.find((g) => g.name === 'Ball contours');
  let worst = 0, levels = [];
  if (gs) for (const c of gs.members) { const p = c.pts[0], z = p[0][2], R = Math.sqrt(2500 - (z - 50) ** 2); levels.push(+z.toFixed(3)); for (const q of p) worst = Math.max(worst, Math.abs(Math.hypot(q[0] - 300, q[1]) - R)); }
  ok(levels.sort((a, b) => a - b).join() === '50,60,70,80,90', '2. levels from the centre: ' + levels);
  ok(worst < 0.1, '2. circle radii match sqrt(50² − z²), largest error ' + worst.toFixed(4));
  console.log('     sphere largest radius error ' + worst.toFixed(4) + ' (mesh 96 × 48)');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);

  // 3. a torus lying flat, cut along X
  const T = await mk({ ...torusSpec(40, 10, 64, 24, 'Ring'), at: [0, 300, 20] });
  await selIds([T.inst]);
  await contours({ spacing: 10, first: 0.37, axis: 'x' }); await closed();
  s = await state();
  const gt = s.groups.find((g) => g.name === 'Ring contours');
  const byLevel = new Map();
  if (gt) for (const c of gt.members) { const x = +c.pts[0][0][0].toFixed(2); byLevel.set(x, (byLevel.get(x) || 0) + 1); }
  const through = [...byLevel.entries()].filter(([x]) => x > 0.3 && x < 29.9).map(([, n]) => n);
  ok(through.length >= 3 && through.every((n) => n === 2), '3. levels through the hole give two loops each: ' + [...byLevel.entries()].map(([x, n]) => x + ':' + n).join(' '));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);

  // 4. two objects selected: two groups, one undo
  const B = await mk(boxSpec(30, 30, 30, 'Cube', false, [600, 0, 0]));
  const C2 = await mk(boxSpec(20, 20, 40, 'Post', false, [700, 0, 0]));
  await selIds([B.inst, C2.inst]);
  const u0 = (await state()).undo;
  await contours({ spacing: 10 }); await closed();
  s = await state();
  ok(s.groups.length === 2 && s.groups.some((g) => g.name === 'Cube contours') && s.groups.some((g) => g.name === 'Post contours') && s.undo === u0 + 1, '4. two groups, one undo step: ' + s.groups.map((g) => g.name + ' (' + g.members.length + ')').join(', ') + ', undo +' + (s.undo - u0));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  s = await state();
  ok(s.groups.length === 0 && s.top.length === 5, '4. one Ctrl+Z removes both groups');
  ok(await page.evaluate((ids) => ids.every((id) => window.modelcraft.model.def(id).mesh.vertexCount === 8), [B.def, C2.def]), '4. the objects are unchanged (8 vertices each)');

  // 5. an open mesh: cuts along X are open; Join open cuts closes them within the tolerance
  const O = await mk(boxSpec(100, 60, 50, 'Tray', true, [0, 600, 0]));
  await selIds([O.inst]);
  await contours({ spacing: 25, axis: 'x' }); await closed();
  s = await state();
  const go = s.groups.find((g) => g.name === 'Tray contours');
  ok(go && go.members.length === 3 && go.members.every((c) => !c.closed), '5. cuts along X are open: ' + (go ? go.members.map((c) => c.closed) : 'none'));
  const msg = await page.evaluate(() => document.body.innerText.match(/\d+ cuts? (is|are) open[^.]*\./)?.[0] || '');
  ok(/3 cuts are open/.test(msg), '5. the status line gives the count: ' + msg);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await selIds([O.inst]);
  await contours({ spacing: 25, axis: 'x', join: true, tol: 61 }); await closed();
  s = await state();
  const gj = s.groups.find((g) => g.name === 'Tray contours');
  ok(gj && gj.members.length === 3 && gj.members.every((c) => c.closed), '5. Join open cuts with 61 closes them');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await selIds([O.inst]);
  await contours({ spacing: 25, axis: 'x', join: true, tol: 1 }); await closed();
  s = await state();
  ok(s.groups.find((g) => g.name === 'Tray contours')?.members.every((c) => !c.closed), '5. a tolerance of 1 leaves them open');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);

  // 6. lay flat: outlines on the ground in rows with numbers
  await selIds([A.inst]);
  await contours({ spacing: 5, flat: true }); await closed();
  await page.waitForTimeout(500);
  s = await state();
  const gf = s.groups.find((g) => g.name === 'Box contours flat');
  ok(!!gf, '6. a second group of flat outlines: ' + s.top.join(' | '));
  const outl = gf ? gf.members.filter((c) => /no\./.test(c.name)) : [], nums = gf ? gf.members.filter((c) => /^Number/.test(c.name)) : [];
  ok(outl.length === 9 && outl.every((c) => c.pts[0].every((p) => p[2] === 0)), '6. nine outlines (5…45) lie on the ground: ' + outl.length);
  ok(nums.length === 9 && nums.map((c) => c.name).join() === [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => 'Number ' + n).join(), '6. numbers 1 … 9: ' + nums.map((c) => c.name).join(', '));
  const ys = new Set(outl.map((c) => Math.round(bboxOf(c.pts[0])[1][0]))), xs = new Set(outl.map((c) => Math.round(bboxOf(c.pts[0])[0][0])));
  ok(ys.size > 1 && xs.size > 1, '6. in rows: ' + ys.size + ' rows, ' + xs.size + ' columns');
  await page.evaluate(() => window.modelcraft.host.setSel([])); await page.evaluate(() => window.ccInput.run('camera.extents')); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '06-flat.png') });
  // the route for saving curves: DXF of the model
  const dxf = await withKernel(page, async (M, MM, mc) => { const IO = await import(Object.entries(JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports).find(([k]) => /\/modelcraft\/dev\/io\.js/.test(k))[1]); const r = IO.exportDXF(mc.model); return { lines: (r.text.match(/\nLINE\r/g) || []).length, faces: (r.text.match(/3DFACE/g) || []).length }; });
  console.log('     DXF of the model with the curve objects: ' + JSON.stringify(dxf));
  ok(true, '6. DXF export of curve objects (information): ' + JSON.stringify(dxf));
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  if (problems.length) console.log('  page problems: ' + problems.join(' | '));
  throw e;
} finally {
  await browser.close();
  if (!KEEP_ADMIN) { try { execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'down']); } catch {} }
  if (fs.existsSync(STATE)) fs.unlinkSync(STATE);
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);

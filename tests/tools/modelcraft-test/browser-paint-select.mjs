#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-paint-select.mjs — Paint select and selection sets (0.14) in a real page: headless Chromium at /lab/modelcraft.
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-paint-select.mjs [--out <dir>] [--keep-admin]
 * Run as root: ModelCraft's test admin (`sudo -u www-data php tools/modelcraft-test/admin.php up|down`); the session is
 * kept in tmp/paint-select-browser-state.json while it runs. Screenshots in tmp/shots/paint-select. Fails on any console error.

 * Steps: paint a patch of a UV sphere (front only), Ctrl+drag removes, the option off takes the back, undo one stroke, a set
 * from the patch, clear and Select, extrude and move, save and reopen (the file's JSON), Remesh drops the set.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/paint-select')));
const STATE = path.join(REPO, 'tmp/paint-select-browser-state.json');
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

const problems = [];
const withKernel = (page, fn, arg) => page.evaluate(async ({ src, arg }) => {
  const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
  const find = (re) => Object.entries(map).find(([k]) => re.test(k))?.[1] || Object.keys(map).find((k) => re.test(k));
  const M = await import(find(/\/modelcraft\/dev\/model\.js/));
  const MM = await import(find(/\/modelcraft\/dev\/mesh\.js/));
  return new Function('M', 'MM', 'mc', 'arg', 'return (' + src + ')(M, MM, mc, arg)')(M, MM, window.modelcraft, arg);
}, { src: fn.toString(), arg });
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
try {
  const ctx = await signedInContext({ viewport: { width: 1400, height: 900 }, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !!window.modelcraft), 'the app starts');
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  await page.selectOption('[data-workspace]', 'mesh'); await wait();
  await page.click('[data-mesh-add="uvsphere"]'); await wait();
  await page.click('button:has-text("Extents")'); await wait();
  await page.click('[data-mesh-mode="face"]'); await wait(200);
  const rect = await page.evaluate(() => { const r = document.querySelector('[data-gl]').getBoundingClientRect(); return { x: r.left, y: r.top }; });
  const scr = (w) => page.evaluate((w) => { const s = window.modelcraft.cam.project(w); return { x: s[0], y: s[1] }; }, w);
  const centre = await page.evaluate(() => { const tl = window.modelcraft.tools.tool, W = tl.world, b = tl.mesh.bounds(); const c = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]; return [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]]; });
  const o = await scr(centre);
  const P = (x, y) => [rect.x + x, rect.y + y];
  const st = () => page.evaluate(() => { const tl = window.modelcraft.tools.tool; const mc = window.modelcraft, me = tl.mesh, W = tl.world, fs = tl.sel.faces(); let front = 0, back = 0; const eye = mc.cam.eye; for (const f of fs) { const c = me.faceCenter(f), w = [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]]; const n = me.faceNormal(f); const toEye = [eye[0] - w[0], eye[1] - w[1], eye[2] - w[2]]; if (n[0] * toEye[0] + n[1] * toEye[1] + n[2] * toEye[2] > 0) front++; else back++; } return { n: fs.length, front, back, op: tl.op?.kind || null, steps: mc.model.undoStack.length, r: tl.brush().r }; });
  const drag = async (x0, y0, x1, y1, ctrl) => { if (ctrl) await page.keyboard.down('Control'); await page.mouse.move(...P(x0, y0)); await page.mouse.down(); await page.mouse.move(...P(x1, y1), { steps: 10 }); await page.mouse.up(); if (ctrl) await page.keyboard.up('Control'); await wait(150); };
  await page.mouse.move(...P(o.x, o.y));

  // 7. Lasso select (MW.566): a loop, Shift adds, Ctrl removes, Esc drops, the same for points and edges, then Take set
  const loop = async (cx, cy, rad, mods = {}, esc = false) => {
    const pts = []; for (let i = 0; i < 24; i++) pts.push([cx + rad * Math.cos(i / 24 * 2 * Math.PI), cy + rad * Math.sin(i / 24 * 2 * Math.PI)]);
    if (mods.shift) await page.keyboard.down('Shift'); if (mods.ctrl) await page.keyboard.down('Control');
    await page.mouse.move(...P(...pts[0])); await page.mouse.down();
    for (const q of pts.slice(1)) await page.mouse.move(...P(...q), { steps: 2 });
    if (esc) { await page.keyboard.press('Escape'); await wait(100); }
    await page.mouse.up();
    if (mods.shift) await page.keyboard.up('Shift'); if (mods.ctrl) await page.keyboard.up('Control');
    await wait(200);
  };
  const within = (cx, cy, rad) => page.evaluate(({ cx, cy, rad }) => { const tl = window.modelcraft.tools.tool, W = tl.world, me = tl.mesh; let bad = 0; for (const f of tl.sel.faces()) { const c = me.faceCenter(f), w = [W[0] * c[0] + W[4] * c[1] + W[8] * c[2] + W[12], W[1] * c[0] + W[5] * c[1] + W[9] * c[2] + W[13], W[2] * c[0] + W[6] * c[1] + W[10] * c[2] + W[14]], sc = window.modelcraft.cam.project(w); if (Math.hypot(sc[0] - cx, sc[1] - cy) > rad * 1.02 + 2) bad++; } return bad; }, { cx, cy, rad });
  await page.keyboard.press('w'); await wait(200);
  let s = await st();
  ok(s.op === 'lasso', '7. key W starts Lasso select');
  const steps7 = s.steps;
  await loop(o.x, o.y - 60, 55);
  s = await st();
  ok(s.n > 3 && s.back === 0 && await within(o.x, o.y - 60, 55) === 0, `7. a loop round the top: ${s.n} faces, none on the back, all inside the loop`);
  ok(s.steps === steps7 && s.op === 'lasso', '7. selecting makes no model undo step; the tool stays on');
  ok(await page.evaluate(() => !window.modelcraft.tools.host.overlayState?.lasso), '7. the loop leaves no mark after release');
  await page.screenshot({ path: path.join(OUT, '07-lasso.png') });
  const n1 = s.n;
  await loop(o.x, o.y + 40, 40, { shift: true });
  s = await st(); const n2 = s.n;
  ok(n2 > n1, `7. Shift + a second loop adds (${n1} → ${n2})`);
  await loop(o.x, o.y + 40, 40, { ctrl: true });
  s = await st();
  ok(s.n === n1, `7. Ctrl + the same loop removes it again (${n2} → ${s.n})`);
  await loop(o.x - 40, o.y, 40, {}, true);
  s = await st();
  ok(s.n === n1 && s.op === 'lasso', `7. Esc during a loop changes nothing (${s.n} faces, tool still on)`);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  await page.uncheck('#mc-ps-facing'); await wait(100);
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  await loop(o.x, o.y, 50);
  s = await st();
  ok(s.back > 0, `7. "Only what faces the view" off: the loop takes ${s.back} faces on the back too (${s.n} in all, facing ${await page.evaluate(() => window.modelcraft.tools.tool.brush().facing)}, op ${s.op})`);
  await page.check('#mc-ps-facing'); await wait(100);
  for (const [mode, key] of [['vert', 'verts'], ['edge', 'edges']]) {
    await page.click(`[data-mesh-mode="${mode}"]`); await wait(150);
    await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
    await page.keyboard.press('w').catch(() => {}); await wait(100);
    if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
    await loop(o.x, o.y - 20, 60);
    const nn = await page.evaluate((k) => window.modelcraft.tools.tool.sel.counts()[k], key);
    ok(nn > 3, `7. ${mode} mode: the same loop selects ${nn} ${key}`);
  }
  await page.click('[data-mesh-mode="face"]'); await wait(150);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  // two sets from lassos, then Take set from one face of the band
  await loop(o.x, o.y - 70, 35);
  await page.fill('#mc-set-name', 'cap'); await page.click('[data-set-act="new"]'); await wait(300);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  if (!(await st()).op) await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  await loop(o.x, o.y + 20, 35);
  const bandN = (await st()).n;
  await page.fill('#mc-set-name', 'band'); await page.click('[data-set-act="new"]'); await wait(300);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  const one = await page.evaluate(() => { const tl = window.modelcraft.tools.tool, m = tl.mesh; const ids = require_members(tl); return ids; function require_members(tl) { const a = tl.mesh.attrArray('set.f.band'); for (let f = 0; f < tl.mesh.nf; f++) if (a[f] && !tl.mesh.faceDead(f)) return f; return -1; } });
  await page.evaluate((f) => { const tl = window.modelcraft.tools.tool; tl.sel.pickFace(f, 'set'); tl.selChanged(); }, one);
  ok((await st()).n === 1, '7. one face of the band is selected');
  await page.click('[data-set-act="takeset"]'); await wait(300);
  s = await st();
  ok(s.n === bandN, `7. Take set: the whole band is selected (${s.n} of ${bandN} faces)`);
  await page.screenshot({ path: path.join(OUT, '07-take-set.png') });
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; const me = tl.mesh, a = tl.mesh.attrArray('set.f.band'), b = tl.mesh.attrArray('set.f.cap'); let free = -1; for (let f = 0; f < me.nf; f++) if (!me.faceDead(f) && !a[f] && !b[f]) { free = f; break; } tl.sel.pickFace(free, 'set'); tl.selChanged(); window.__say = null; const o = tl.h.print; tl.h.print = (m) => { window.__say = m; return o.call(tl.h, m); }; });
  await page.click('[data-set-act="takeset"]'); await wait(300);
  const said = await page.evaluate(() => window.__say);
  ok(/no set/i.test(said || ''), `7. a face in no set: the status line says "${said}"`);
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; tl.command('select-none'); tl.setOp('delete', 'cap'); tl.setOp('delete', 'band'); tl.op?.cancel?.(); });
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none')); await wait(150);
  ok(await page.evaluate(() => window.modelcraft.tools.tool.sets().length === 0), '7. test sets removed');
  // orbit with the lasso tool active still works with the usual button
  await page.evaluate(() => window.modelcraft.tools.tool.command('lasso-select'));
  const eye0 = await page.evaluate(() => ({ eye: window.modelcraft.cam.eye.slice(), target: window.modelcraft.cam.target.slice() }));
  await page.mouse.move(...P(o.x + 200, o.y)); await page.mouse.down({ button: 'middle' }); await page.mouse.move(...P(o.x + 260, o.y + 20), { steps: 6 }); await page.mouse.up({ button: 'middle' }); await wait(200);
  const eye1 = await page.evaluate(() => window.modelcraft.cam.eye.slice());
  ok(Math.hypot(eye1[0] - eye0.eye[0], eye1[1] - eye0.eye[1], eye1[2] - eye0.eye[2]) > 1e-3, '7. orbit with the middle button works while the lasso tool is on');
  await page.evaluate((e) => { window.modelcraft.cam.set({ eye: e.eye, target: e.target }); }, eye0).catch(() => {});
  await page.keyboard.press('Escape'); await wait(100);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));

  // 1. paint select: the circle, a stroke on the front, none on the back
  await page.keyboard.press('c'); await wait(200);
  s = await st();
  ok(s.op === 'paintselect', '1. key C starts Paint select');
  await page.mouse.move(...P(o.x - 60, o.y)); await wait(100);
  ok(await page.evaluate(() => (window.modelcraft.tools.host.overlayState?.brush?.r > 0)), '1. a circle follows the pointer (the overlay has the brush)');
  await page.screenshot({ path: path.join(OUT, '01-circle.png') });
  const r0 = s.r;
  await page.mouse.wheel(0, -120); await wait(150);
  s = await st();
  ok(s.r > r0, `1. the wheel sizes the circle (${r0} → ${s.r} px)`);
  await page.keyboard.press(']'); await page.keyboard.press('['); await page.keyboard.press('['); await wait(100);
  const r1 = (await st()).r;
  ok(r1 < s.r, `1. [ ] size it too (${s.r} → ${r1})`);
  const steps0 = s.steps;
  await drag(o.x - 70, o.y - 20, o.x + 70, o.y - 20);
  s = await st();
  ok(s.n > 5 && s.back === 0 && s.front === s.n, `1. a drag across the front: ${s.n} faces selected, ${s.back} on the back`);
  ok(s.steps === steps0, '1. no model undo step is made by selecting');
  await page.screenshot({ path: path.join(OUT, '02-stroke.png') });
  const nA = s.n;
  await drag(o.x - 20, o.y - 40, o.x + 20, o.y - 40, true);
  s = await st();
  ok(s.n < nA && s.n > 0, `1. Ctrl+drag over part of it takes those away (${nA} → ${s.n})`);
  // 3. undo removes only the last stroke
  await page.keyboard.press('Control+z'); await wait(200);
  s = await st();
  ok(s.n === nA && s.op === 'paintselect', `3. Ctrl+Z undoes the last stroke only (back to ${s.n} faces, still painting)`);
  await page.keyboard.press('Control+z'); await wait(200);
  s = await st();
  ok(s.n === 0, `3. Ctrl+Z again undoes the first stroke (${s.n} faces)`);
  // 2. the facing option off
  await page.keyboard.press('Escape'); await wait(150);
  ok((await st()).op === null, '1. Esc ends Paint select');
  await page.uncheck('#mc-ps-facing'); await wait(100);
  await page.keyboard.press('c'); await wait(150);
  await page.fill('#mc-ps-size', '90').catch(() => {});
  await page.keyboard.press('c').catch(() => {});
  await wait(100);
  await page.evaluate(() => { const tl = window.modelcraft.tools.tool; if (!tl.op) tl.command('paint-select'); tl.brush().r = 90; });
  await drag(o.x - 40, o.y, o.x + 40, o.y);
  s = await st();
  ok(s.back > 0, `2. "Only what faces the view" off: ${s.back} faces on the back are taken too (${s.front} on the front)`);
  await page.screenshot({ path: path.join(OUT, '03-back-taken.png') });
  await page.keyboard.press('Escape'); await wait(100);
  await page.check('#mc-ps-facing'); await wait(100);
  // 6. points and edges paint the same way
  for (const [mode, key] of [['vert', 'verts'], ['edge', 'edges']]) {
    await page.click(`[data-mesh-mode="${mode}"]`); await wait(150);
    await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
    await page.keyboard.press('c'); await wait(150);
    await drag(o.x - 60, o.y - 10, o.x + 60, o.y - 10);
    const n = await page.evaluate((k) => window.modelcraft.tools.tool.sel.counts()[k], key);
    ok(n > 3, `6. ${mode} mode: the same drag selects ${n} ${key}`);
    await page.keyboard.press('Escape'); await wait(100);
  }
  // 4. a set from the patch
  await page.click('[data-mesh-mode="face"]'); await wait(150);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none'));
  await page.evaluate(() => { window.modelcraft.tools.tool.brush().r = 40; });
  await page.keyboard.press('c'); await wait(100);
  await drag(o.x - 60, o.y - 30, o.x + 60, o.y - 30);
  await page.keyboard.press('Escape'); await wait(100);
  const patch = await st();
  await page.fill('#mc-set-name', 'Top'); await page.click('[data-set-act="new"]'); await wait(300);
  ok(await page.evaluate(() => document.querySelector('#mc-set-pick')?.textContent.includes('top (' )), `4. Selection sets > New, name "Top": the list shows "${await page.evaluate(() => document.querySelector('#mc-set-pick')?.textContent)}"`);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none')); await wait(100);
  ok((await st()).n === 0, '4. selection cleared');
  await page.click('[data-set-act="select"]'); await wait(200);
  s = await st();
  ok(s.n === patch.n, `4. Select: the patch is back (${s.n} of ${patch.n} faces)`);
  await page.screenshot({ path: path.join(OUT, '04-set-selected.png') });
  // extrude and move with the real tools
  const e0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.keyboard.press('p'); await wait(150);
  await page.mouse.move(...P(o.x, o.y - 30)); await page.mouse.move(...P(o.x, o.y - 80), { steps: 5 }); await page.mouse.down(); await page.mouse.up(); await wait(300);
  await page.keyboard.press('m'); await wait(150);
  await page.mouse.move(...P(o.x, o.y - 80)); await page.mouse.move(...P(o.x + 60, o.y - 80), { steps: 5 }); await page.mouse.down(); await page.mouse.up(); await wait(300);
  const e1 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  ok(e1 >= e0 + 2, `4. extruded and moved (${e1 - e0} undo steps)`);
  await page.evaluate(() => window.modelcraft.tools.tool.command('select-none')); await wait(100);
  await page.click('[data-set-act="select"]'); await wait(200);
  s = await st();
  ok(s.n >= patch.n, `4. after extrude and move the set still selects its faces (${s.n}, was ${patch.n}; the side faces made by the extrude join it)`);
  await page.screenshot({ path: path.join(OUT, '05-after-extrude.png') });
  // 5. save, reopen
  const file = await page.evaluate(() => JSON.stringify(window.modelcraft.model.toJSON()));
  const reopened = await withKernel(page, (M, MM, mc, f) => { const x = new M.Model(); x.load(JSON.parse(f)); const d = [...x.defs.values()].find((d) => d.mesh); return d ? d.mesh.attrNames().filter((n) => n.startsWith('set.')) : null; }, file);
  ok(reopened && reopened.includes('set.f.top'), `5. the file holds the set and it reopens (${JSON.stringify(reopened)})`);
  // new page = a reopened file
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await p2.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'networkidle' });
  const viaApp = await p2.evaluate((f) => { const mc = window.modelcraft; mc.model.load(JSON.parse(f)); const d = [...mc.model.defs.values()].find((d) => d.mesh); return d.mesh.attrNames().filter((n) => n.startsWith('set.')); }, file);
  ok(viaApp.includes('set.f.top'), '5. a fresh page loading the file has the set');
  await p2.close();
  // remesh drops the set and the panel says so
  await page.click('[data-cmd="mesh-remesh"]');
  await page.waitForSelector('#mc-ask-input');
  await page.press('#mc-ask-input', 'Enter');
  await page.waitForFunction(() => window.modelcraft.tools.tool.droppedSets?.length > 0, null, { timeout: 30000 }).catch(() => {});
  await wait(400);
  const note = await page.evaluate(() => document.querySelector('[data-sets-dropped]')?.textContent || '');
  ok(/top/.test(note), `5. Remesh: the panel says "${note}"`);
  ok(await page.evaluate(() => window.modelcraft.tools.tool.sets().length === 0), '5. the set is gone from the list');
  await page.screenshot({ path: path.join(OUT, '06-remesh-dropped.png') });
  await page.keyboard.press('Control+z'); await wait(400);
  ok(await page.evaluate(() => window.modelcraft.tools.tool.sets().length === 1), '5. undoing the Remesh brings the set back');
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

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-deform.mjs — the Deform modifier (MW.26) in a real page, headless Chromium at /lab/modelcraft: the eight
 * acceptance steps (add, twist, bend, taper, stretch, limits, off / undo / Apply, save and reload).
 *   flock /var/lock/cadcraft-browser.lock node tools/modelcraft-test/browser-deform.mjs [--out <dir>] [--keep-admin]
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
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/deform')));
const STATE = path.join(REPO, 'tmp/deform-browser-state.json');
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
  // a bar along axis ax (0 red, 2 blue), length len, n segments, w across, centred across
  const makeBar = (spec) => withKernel(page, (M, MM, mc, s) => {
    const ax = s.ax, i1 = (ax + 1) % 3, i2 = (ax + 2) % 3, pts = [], faces = [];
    for (let r = 0; r <= s.n; r++) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[ax] = (s.len * r) / s.n; q[i1] = (a * s.w) / 2; q[i2] = (b * s.w) / 2; pts.push(q); }
    for (let r = 0; r < s.n; r++) for (let k = 0; k < 4; k++) faces.push([r * 4 + k, r * 4 + (k + 1) % 4, (r + 1) * 4 + (k + 1) % 4, (r + 1) * 4 + k]);
    faces.push([3, 2, 1, 0], [s.n * 4, s.n * 4 + 1, s.n * 4 + 2, s.n * 4 + 3]);
    const mesh = MM.Mesh.fromLists(pts, faces);
    const out = mc.model.change('bar', (mm) => { const d = mm.newMeshDef(mesh, s.name); const id = mm.place(mm.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return { def: d.id, inst: id }; });
    mc.host.changed();
    mc.host.setSel([{ t: 'i', id: out.inst }]);
    return out;
  }, spec);
  const sel = (o) => page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), o.inst).then(() => page.waitForTimeout(250));
  const info = (o) => page.evaluate((id) => { const d = window.modelcraft.model.def(id), s = d.shown, b = s.bounds(); const P = (v) => [s.P[v * 3], s.P[v * 3 + 1], s.P[v * 3 + 2]]; return { mods: d.mods.length, params: d.mods[0]?.params, max: b.max, min: b.min, vol: s.info().volume, own: d.mesh.info().volume, P: Array.from({ length: s.nv }, (_, v) => P(v)), undo: window.modelcraft.model.undoStack.length }; }, o.def);
  const near = (a, b, e) => a.every((x, i) => Math.abs(x - b[i]) < e);
  const setField = async (k, v) => { await page.fill('#mc-mod-0-' + k, String(v)); await page.press('#mc-mod-0-' + k, 'Enter'); await page.waitForTimeout(300); };
  const pick = async (k, v) => { await page.selectOption('#mc-mod-0-' + k, v); await page.waitForTimeout(300); };

  // 1. a tall box with 20 segments along blue; Deform is in the add list and shows kind, axis, angle
  const A = await makeBar({ ax: 2, len: 3, w: 1, n: 20, name: 'Tall' });
  await page.click('button:has-text("Extents")'); await page.waitForTimeout(300);
  const opts = await page.$$eval('[data-mod-add] option', (o) => o.map((x) => x.value));
  ok(opts.includes('deform'), '1. Add a modifier lists Deform');
  await page.selectOption('[data-mod-add]', 'deform'); await page.waitForTimeout(400);
  const shows = await page.evaluate(() => ['kind', 'axis', 'angle', 'factor', 'lo', 'hi'].map((k) => !!document.querySelector('#mc-mod-0-' + k)));
  ok(shows[0] && shows[1] && shows[2] && !shows[3] && shows[4] && shows[5], '1. the panel shows kind, axis, angle, the limits (and no factor for a twist): ' + shows.join(','));
  const lab = await page.evaluate(() => [...document.querySelectorAll('.mc-mod-props label')].map((l) => l.textContent).join(' | '));
  ok(/Leave .*alone/.test(lab), '1. the lock rows name the axes: ' + lab);
  await page.screenshot({ path: path.join(OUT, '01-deform-panel.png') });
  // 2. twist, blue, 90 (the default is twist, blue, 90)
  let i = await info(A);
  // the top ring's first corner (index 80): (-0.5, -0.5, 3) → (0.5, -0.5, 3); the bottom corner stays
  ok(near(i.P[80], [0.5, -0.5, 3], 1e-6) && near(i.P[0], [-0.5, -0.5, 0], 1e-9) && Math.abs(i.max[2] - 3) < 1e-9, '2. twist blue 90: top corner ' + i.P[80].map((x) => x.toFixed(3)) + ', height ' + i.max[2]);
  ok(Math.abs(i.own - 3) < 1e-9, '2. the mesh itself is not changed (volume ' + i.own + ')');
  await page.screenshot({ path: path.join(OUT, '02-twist.png') });
  // 6. limits 0.5 to 1: the lower half is straight
  await setField('lo', 0.5);
  i = await info(A);
  ok(near(i.P[40], [-0.5, -0.5, 1.5], 1e-9) && near(i.P[20], [-0.5, -0.5, 0.75], 1e-9) && near(i.P[80], [0.5, -0.5, 3], 1e-6), '6. limits 0.5 to 1: the lower half is straight (' + i.P[20].map((x) => x.toFixed(3)) + '), the top is turned');
  await setField('lo', 0);
  // 4. taper, blue, 0.5
  await pick('kind', 'taper');
  ok(await page.evaluate(() => !!document.querySelector('#mc-mod-0-factor') && !document.querySelector('#mc-mod-0-angle')), '4. taper shows the factor, not the angle');
  await setField('factor', 0.5);
  i = await info(A);
  ok(near(i.P[80], [-0.25, -0.25, 3], 1e-9) && near(i.P[0], [-0.5, -0.5, 0], 1e-9), '4. taper 0.5: the top is half as wide and deep (' + i.P[80].map((x) => x.toFixed(3)) + ')');
  await page.screenshot({ path: path.join(OUT, '03-taper.png') });
  await setField('factor', 1);
  i = await info(A);
  ok(near(i.P[80], [-0.5, -0.5, 3], 1e-12) && Math.abs(i.vol - 3) < 1e-9, '4. factor 1 gives the box back');
  // 5. stretch 0.5
  await pick('kind', 'stretch');
  await setField('factor', 0.5);
  i = await info(A);
  ok(Math.abs(i.max[2] - 4.5) < 1e-9 && Math.abs(i.vol / 3 - 1) < 0.02, '5. stretch 0.5: ' + (i.max[2] / 3).toFixed(3) + ' times as tall, volume ' + (i.vol / 3).toFixed(4) + ' of before');
  await page.screenshot({ path: path.join(OUT, '04-stretch.png') });
  // 7. off: the box is back; undo steps one change at a time; Apply makes it permanent
  await page.uncheck('#mc-mod-0-on'); await page.waitForTimeout(300);
  i = await info(A);
  ok(Math.abs(i.max[2] - 3) < 1e-9 && near(i.P[80], [-0.5, -0.5, 3], 1e-12), '7. turned off: the box is back');
  await page.check('#mc-mod-0-on'); await page.waitForTimeout(300);
  const u0 = (await info(A)).undo;
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  i = await info(A);
  ok(i.undo === u0 - 1 && i.mods === 1, '7. Ctrl+Z steps back one change (the switch)');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  i = await info(A);
  ok(i.mods === 1 && i.params.kind === 'stretch' && i.params.factor === 0.5 && i.undo === u0 - 2, '7. a second Ctrl+Z undoes the other switch: still stretch 0.5');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  i = await info(A);
  ok(i.params.kind === 'stretch' && i.params.factor === 0, '7. the next Ctrl+Z takes the factor back to 0 (one change at a time): ' + JSON.stringify(i.params));
  await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
  await page.click('[data-mod-apply="0"]'); await page.waitForTimeout(400);
  i = await info(A);
  ok(i.mods === 0 && Math.abs(i.own - i.vol) < 1e-9 && Math.abs(i.max[2] - 4.5) < 1e-9, '7. Apply: the mesh itself is now 4.5 m tall, the stack is empty');
  // 8. save, reload: the modifier and its numbers are there
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await sel(A);
  await pick('kind', 'twist'); await setField('angle', 135); await pick('axis', 'z'); await setField('hi', 0.8);
  const file = await page.evaluate(() => JSON.stringify(window.modelcraft.model.toJSON()));
  const re = await withKernel(page, (M, MM, mc, f) => { const x = new M.Model(); x.load(JSON.parse(f)); const d = [...x.defs.values()].find((d) => d.mods?.length); return d && d.mods[0]; }, file);
  ok(re && re.type === 'deform' && re.params.kind === 'twist' && re.params.angle === 135 && re.params.hi === 0.8 && re.params.axis === 'z', '8. saved and opened again: ' + JSON.stringify(re && re.params));
  // 3. bend 180 about red on a long bar
  const B = await makeBar({ ax: 0, len: 6, w: 0.2, n: 60, name: 'Long' });
  await page.click('button:has-text("Extents")'); await page.waitForTimeout(300);
  await page.selectOption('[data-mod-add]', 'deform'); await page.waitForTimeout(400);
  await pick('kind', 'bend'); await pick('axis', 'x'); await setField('angle', 180);
  i = await info(B);
  const ring = (k) => [0, 1, 2, 3].reduce((c, j) => c.map((x, q) => x + i.P[k * 4 + j][q] / 4), [0, 0, 0]);
  let len = 0; for (let k = 1; k <= 60; k++) { const a = ring(k - 1), b = ring(k); len += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  const R = 6 / Math.PI, e0 = ring(0), e1 = ring(60);
  ok(Math.abs(len / 6 - 1) < 0.01 && Math.abs(e1[0] - e0[0]) < 1e-6 && Math.abs(e1[1] - e0[1] - 2 * R) < 1e-6, `3. bend 180: centre line ${(len / 6 * 100).toFixed(2)} % of the bar, the ends ${(e1[1] - e0[1]).toFixed(3)} m apart (2R = ${(2 * R).toFixed(3)}), facing each other`);
  await page.screenshot({ path: path.join(OUT, '05-bend.png') });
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

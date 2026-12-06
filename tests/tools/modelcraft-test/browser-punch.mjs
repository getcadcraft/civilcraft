#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-punch.mjs — Punch (0.13 MW.107), headless Chromium at /lab/modelcraft:
 *   1  a plate 100 x 100 x 10 and a cylinder radius 10 standing above it: Punch along Z: a round hole, volume fell by pi r2 t, cylinder kept
 *   2  the cylinder moved 30 along X, punch again: a second hole; one Undo removes only the second
 *   3  Gap 1: the hole has radius 11        4  Direction X, cylinder beside the plate: a slot 20 wide from edge to edge
 *   5  a ring as the punch: ring cut, the plug a loose piece in the same group, the line says so
 *   6  a punch whose shadow misses: refused, the plate named, nothing changes
 *   7  Keep the punch off: the punch is gone; one Undo brings it back, the plate uncut
 *   8  two plates stacked with a space: both cut in one step     9  a loose face in the selection: refused in words
 * No console errors.   node tools/modelcraft-test/browser-punch.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/punch.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/punch')));
const STATE = path.join(REPO, 'tmp/skp-browser-state.json');
fs.mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const { chromium } = createRequire(path.join(REPO, 'tools/modelcraft-test/package.json'))('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const adminPhp = path.join(REPO, 'tools/modelcraft-test/admin.php');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function signedInContext(opts) {
  if (fs.existsSync(STATE)) {
    const c = await browser.newContext({ ...opts, storageState: STATE });
    const p = await c.newPage();
    const r = await p.goto(BASE + '/lab/modelcraft', { waitUntil: 'domcontentloaded' });
    const good = r && r.status() === 200 && p.url().includes('/lab/modelcraft');
    await p.close();
    if (good) return c;
    await c.close();
  }
  const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', adminPhp, 'up'], { encoding: 'utf8' }));
  const c = await browser.newContext(opts);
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
const imp = (page, re) => page.evaluate(async (re) => { const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports; window.__M = window.__M || {}; window.__M[re] = await import(Object.entries(map).find(([k]) => new RegExp(re).test(k))[1]); }, re);
const info = (page) => page.evaluate(() => {
  const M = window.__M['/modelcraft/dev/model\\.js'], m = window.modelcraft.model;
  return [...m.root.insts.entries()].map(([id, i]) => { const d = m.def(i.def), b = m.bbox(d, i.m), si = M.solidInfo(d), pr = M.solidProblems(d); return { id, name: d.name, size: [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(4)), min: b.min.map((v) => +v.toFixed(4)), closed: si.closed, vol: +Math.abs(si.volume).toFixed(9), faces: d.faces.size, bad: (pr.holes?.length || 0) + (pr.extra?.length || 0) + (pr.stray?.length || 0) }; });
});

const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="punch"]'));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.punch'); }, sel);
  await page.waitForTimeout(700);
};
const open = async (page, sel) => { await run(page, sel); await page.waitForSelector('dialog[data-dialog="punch"][open]'); };
const line = (page) => page.textContent('[data-pu="line"]');
const errTxt = (page) => page.textContent('[data-pu="err"]');
const box = (page, lo, hi) => page.evaluate(([lo, hi]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), hi[2] - lo[2]);
    return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [lo, hi]);
// a solid from triangles (a prism over a 64-gon, or a tube), placed as a group at the origin
const prism = (page, name, r, r0, z0, z1, at) => page.evaluate(([name, r, r0, z0, z1, at]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], V = window.__M['/modelcraft/dev/vec\\.js'];
  const N = 64, ring = (rr, z) => Array.from({ length: N }, (_, i) => [at[0] + rr * Math.cos(2 * Math.PI * i / N), at[1] + rr * Math.sin(2 * Math.PI * i / N), z]);
  const polys = [], oT = ring(r, z1), oB = ring(r, z0), iT = r0 ? ring(r0, z1) : null, iB = r0 ? ring(r0, z0) : null;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    polys.push([oB[i], oB[j], oT[j]], [oB[i], oT[j], oT[i]]);   // outer wall, outward
    if (r0) {
      polys.push([iB[i], iT[j], iB[j]], [iB[i], iT[i], iT[j]]);   // inner wall, facing in
      polys.push([oT[i], oT[j], iT[j]], [oT[i], iT[j], iT[i]]);   // top ring
      polys.push([oB[i], iB[j], oB[j]], [oB[i], iB[i], iB[j]]);   // bottom ring
    } else {
      const c1 = [at[0], at[1], z1], c0 = [at[0], at[1], z0];
      polys.push([c1, oT[i], oT[j]], [c0, oB[j], oB[i]]);
    }
  }
  return window.modelcraft.model.change('solid', (m) => { const nd = M.meshDef(m, polys, name, 'group'); return m.place(m.root, nd.id, V.translation([0, 0, 0])); });
}, [name, r, r0, z0, z1, at]);
const one = async (page, id) => (await info(page)).find((o) => o.id === id);
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const near = (a, b, t = 1e-8) => Math.abs(a - b) <= t;
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, f) => page.screenshot({ path: path.join(OUT, f) });
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  await imp(page, '/modelcraft/dev/model\\.js'); await imp(page, '/modelcraft/dev/vec\\.js');
  await page.evaluate(() => { window.modelcraft.model.units = 'mm'; });
  await page.evaluate(() => { document.querySelector('[data-hint]').hidden = true; });
  const N0 = await undoN(page);
  const R = 0.01, T = 0.01, A64 = 0.5 * 64 * R * R * Math.sin(2 * Math.PI / 64);
  const plate = await box(page, [-0.05, -0.05, 0], [0.05, 0.05, T]);
  const cyl = await prism(page, 'Punch cyl', R, 0, 0.05, 0.08, [0, 0]);
  const PV = 0.1 * 0.1 * T;
  const sel = (...ids) => ids.map((id) => ({ t: 'i', id }));
  let p0 = await one(page, plate);
  ok(near(p0.vol, PV) && p0.closed, 'plate 100 x 100 x 10 drawn, closed');
  const NA = await undoN(page);

  console.log('== 1: Punch along Z');
  await open(page, sel(cyl, plate));
  ok(/Punch cyl/.test(await page.textContent('[data-pu="who"]')), 'the window names the punch: ' + await page.textContent('[data-pu="who"]'));
  const l1 = await line(page);
  ok(/Cuts 1 solid, takes away/.test(l1), 'the line says: ' + l1);
  await shot(page, '01-dialog.png');
  await page.click('[data-pu="apply"]'); await gone(page);
  let p1 = await one(page, plate), c1 = await one(page, cyl);
  const fell = PV - p1.vol;
  ok(near(fell, A64 * T, 1e-9), `plate volume fell by ${fell.toExponential(5)} (64-gon ${(A64 * T).toExponential(5)}, pi r2 t ${(Math.PI * R * R * T).toExponential(5)})`);
  ok(Math.abs(fell / (Math.PI * R * R * T) - 1) < 0.003, 'within the facet error of pi r2 t');
  ok(p1.closed && p1.bad === 0 && near(p1.size[0], 0.1, 1e-9), 'plate closed, no problems, still 100 wide');
  ok(near(c1.min[2], 0.05, 1e-9) && c1.vol > 0, 'the cylinder is where it was');
  ok((await undoN(page)) === NA + 1, 'one undo step');
  ok(/Punch: cut 1 solid/.test(await text(page)), 'a line is printed');
  await shot(page, '02-done.png');

  console.log('== 2: cylinder moved 30 along X, punch again');
  await page.evaluate(([id]) => { const V = window.__M['/modelcraft/dev/vec\\.js']; window.modelcraft.model.change('move', (m) => { m.root.insts.get(id).m = V.translation([0.03, 0, 0]); }); }, [cyl]);
  const NB = await undoN(page);
  await open(page, sel(cyl, plate)); await page.click('[data-pu="apply"]'); await gone(page);
  const p2 = await one(page, plate);
  ok(near(PV - p2.vol, 2 * A64 * T, 1e-9) && p2.closed, 'a second hole: volume fell by two holes');
  await page.evaluate(() => window.modelcraft.model.undo());
  const p2b = await one(page, plate);
  ok(near(p2b.vol, p1.vol, 1e-12), 'one Undo removes only the second hole');
  await page.evaluate(() => window.modelcraft.model.undo());   // the move
  await page.evaluate(() => window.modelcraft.model.undo());   // the first punch
  p0 = await one(page, plate);
  ok(near(p0.vol, PV), 'back to the uncut plate');

  console.log('== 3: Gap 1');
  await open(page, sel(cyl, plate));
  await page.fill('[data-pu="gap"]', '1 mm');
  const l3 = await line(page);
  await page.click('[data-pu="apply"]'); await gone(page);
  const p3 = await one(page, plate);
  const f3 = (PV - p3.vol) / T;
  ok(Math.abs(f3 / (Math.PI * 0.011 * 0.011) - 1) < 0.003, `hole area ${f3.toExponential(5)} vs pi 11^2 = ${(Math.PI * 0.011 * 0.011).toExponential(5)}: radius 11 (${l3})`);
  await reset(page, NA);

  console.log('== 4: Direction X, the cylinder beside the plate');
  const side = await prism(page, 'Side cyl', R, 0, -0.005, 0.025, [-0.1, 0]);
  await open(page, sel(side, plate));
  await page.selectOption('[data-pu="dir"]', 'x');
  const l4 = await line(page);
  await shot(page, '03-dir-x.png');
  await page.click('[data-pu="apply"]'); await gone(page);
  const p4 = await one(page, plate);
  ok(near(PV - p4.vol, 0.02 * T * 0.1, 1e-9) && p4.closed, `a slot 20 wide edge to edge: volume fell by ${(PV - p4.vol).toExponential(5)} (want ${(0.02 * T * 0.1).toExponential(5)}); ${l4}`);
  await shot(page, '04-slot.png');
  await reset(page, NA);

  console.log('== 5: a ring as the punch');
  const ring = await prism(page, 'Ring', 0.02, 0.012, 0.05, 0.08, [0, 0]);
  await open(page, sel(ring, plate));
  const l5 = await line(page);
  ok(/Loose pieces left in the group: 1/.test(l5), 'the line says the plug stays: ' + l5);
  await page.click('[data-pu="apply"]'); await gone(page);
  const p5 = await one(page, plate);
  const ringA = 0.5 * 64 * (0.02 * 0.02 - 0.012 * 0.012) * Math.sin(2 * Math.PI / 64);
  ok(near(PV - p5.vol, ringA * T, 1e-9) && p5.closed, `ring cut: volume fell by ${(PV - p5.vol).toExponential(5)} (want ${(ringA * T).toExponential(5)}); the plug is a piece of the same group`);
  ok(/Loose pieces left in the group: 1/.test(await text(page)), 'the printed line says so');
  await shot(page, '05-ring.png');
  await reset(page, NA);

  console.log('== 6: a shadow that misses');
  const far = await prism(page, 'Far cyl', R, 0, 0.05, 0.08, [0.5, 0]);
  await open(page, sel(far, plate));
  const e6 = await errTxt(page);
  ok(/Plate|Group/.test(e6) && /does not meet/.test(e6), 'refused, the plate is named: ' + e6);
  ok(await page.evaluate(() => document.querySelector('[data-pu="apply"]').disabled), 'OK is off');
  await page.click('[data-key="cancel"]'); await gone(page);
  p0 = await one(page, plate);
  ok(near(p0.vol, PV) && (await undoN(page)) === NA + 1, 'nothing changes (only the drawing of the far cylinder is on the undo stack)');
  await reset(page, NA);

  console.log('== 7: Keep the punch off');
  const NC = await undoN(page);
  await open(page, sel(cyl, plate));
  await page.uncheck('[data-pu="keep"]');
  await page.click('[data-pu="apply"]'); await gone(page);
  ok(!(await one(page, cyl)) && (await one(page, plate)).vol < PV, 'the punch is gone, the plate is cut');
  ok((await undoN(page)) === NC + 1, 'one undo step');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(!!(await one(page, cyl)) && near((await one(page, plate)).vol, PV), 'one Undo brings the punch back and the plate uncut');
  await reset(page, NA);

  console.log('== 8: two plates stacked with a space');
  const upper = await box(page, [-0.05, -0.05, 0.02], [0.05, 0.05, 0.03]);
  const cyl8 = await prism(page, 'Tall punch', R, 0, 0.06, 0.09, [0, 0]);
  const NE = await undoN(page);
  await open(page, sel(cyl8, plate, upper));
  const l8 = await line(page);
  ok(/Cuts 2 solids/.test(l8), 'the line says: ' + l8);
  await page.click('[data-pu="apply"]'); await gone(page);
  const [pa, pb] = [await one(page, plate), await one(page, upper)];
  ok(near(PV - pa.vol, A64 * T, 1e-9) && near(PV - pb.vol, A64 * T, 1e-9) && pa.closed && pb.closed, 'both plates cut');
  ok((await undoN(page)) === NE + 1, 'one undo step for both');
  await reset(page, NA);

  console.log('== 9: something that is not a solid');
  await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js']; window.modelcraft.model.change('face', (m) => { M.addPolygon(m.root, [[0.2, 0.2, 0], [0.25, 0.2, 0], [0.25, 0.25, 0]], [0, 0, 1]); }); });
  const faceId = await page.evaluate(() => [...window.modelcraft.model.root.faces.keys()].at(-1));
  await run(page, [{ t: 'i', id: cyl }, { t: 'i', id: plate }, { t: 'f', id: faceId }]);
  await page.waitForTimeout(300);
  ok(!(await page.$('dialog[data-dialog="punch"][open]')) && /not a closed solid/.test(await text(page)), 'a face in the selection: refused in words');
  await run(page, sel(plate));
  ok(!(await page.$('dialog[data-dialog="punch"][open]')) && /Select two or more solids/.test(await text(page)), 'one solid only: refused in words');
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

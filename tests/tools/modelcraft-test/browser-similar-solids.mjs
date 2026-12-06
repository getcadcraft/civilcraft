#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-similar-solids.mjs — Select similar solids (0.13 MW.110), headless Chromium at /lab/modelcraft:
 *   1  box 30 x 20 x 10, three copies (one turned 37 deg about Z, one tipped 90 deg about X), a second box drawn again, a 30 x 20 x 12:
 *      Same shape finds 5; tolerance 25 finds 6     2  one copy scaled by 2 drops out at 0.1      3  a mirrored L is found with its original
 *   4  Size: Volume smaller than / Longest side between     5  a loose face with the solids: the window says 1 thing is not a solid
 *   6  nothing selected, or only a loose face: refused in words; OK, then Hide hides exactly the found; the undo list is not changed
 * No console errors.   node tools/modelcraft-test/browser-punch.mjs [--out <dir>]
 * Run as root. Shots in tmp/shots/similar.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/similar')));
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

const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="similar"]'));
const selOf = (page) => page.evaluate(() => window.modelcraft.host.sel.map((s) => s.t + ':' + s.id));
const run = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.select-similar-solids'); }, sel);
  await page.waitForTimeout(700);
};
const open = async (page, sel) => { await run(page, sel); if (!(await page.$('dialog[data-dialog="similar"][open]'))) console.log('  debug: ' + JSON.stringify((await text(page)).slice(-300)) + ' problems=' + problems.join('|')); await page.waitForSelector('dialog[data-dialog="similar"][open]'); };
const line = (page) => page.textContent('[data-sim="line"]');
const set = async (page, k, v) => { const e = await page.$(`[data-sim="${k}"]`); if (e.constructor && (await e.evaluate((n) => n.tagName)) === 'SELECT') await page.selectOption(`[data-sim="${k}"]`, v); else await page.fill(`[data-sim="${k}"]`, v); await page.waitForTimeout(150); };
const box = (page, lo, hi) => page.evaluate(([lo, hi]) => {
  const M = window.__M['/modelcraft/dev/model\\.js'];
  return window.modelcraft.model.change('board', (m) => {
    M.addPolygon(m.root, [[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 0, 1]); M.pushPull(m.root, [...m.root.faces.keys()].at(-1), hi[2] - lo[2]);
    return m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group');
  });
}, [lo, hi]);
// another placement of the same definition: the matrix is a rotation (axis, angle) about the first corner, a scale, or a mirror, then a move
const copy = (page, iid, o) => page.evaluate(([iid, o]) => {
  const V = window.__M['/modelcraft/dev/vec\\.js'], m = window.modelcraft.model;
  return m.change('copy', (mm) => {
    const inst = mm.root.insts.get(iid);
    let mat = inst.m;
    if (o.rot) mat = V.mmul(V.rotation(o.rot[0], o.rot[1], o.about || [0, 0, 0]), mat);
    if (o.scale) mat = V.mmul(V.scaling(o.scale), mat);
    if (o.mirror) mat = V.mmul([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], mat);
    mat = V.mmul(V.translation(o.at || [0, 0, 0]), mat);
    return mm.place(mm.root, inst.def, mat);
  });
}, [iid, o]);
// an L-shaped prism from triangles, one definition
const Lsolid = (page, at) => page.evaluate((at) => {
  const M = window.__M['/modelcraft/dev/model\\.js'], V = window.__M['/modelcraft/dev/vec\\.js'];
  const poly = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]].map(([x, y]) => [x / 1000, y / 1000]), polys = [], h = 0.005;
  const P = (p, z) => [p[0], p[1], z];
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 3], [0, 3, 5], [3, 4, 5]]) polys.push([P(poly[a], h), P(poly[b], h), P(poly[c], h)], [P(poly[a], 0), P(poly[c], 0), P(poly[b], 0)]);   // caps from the corners only: edges meet exactly
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; polys.push([P(a, 0), P(b, 0), P(b, h)], [P(a, 0), P(b, h), P(a, h)]); }
  return window.modelcraft.model.change('L', (m) => { const nd = M.meshDef(m, polys, 'L solid', 'group'); return m.place(m.root, nd.id, V.translation(at)); });
}, at);
const undoN = (page) => page.evaluate(() => window.modelcraft.model.undoStack.length);
const reset = (page, n) => page.evaluate((n) => { const m = window.modelcraft.model; while (m.undoStack.length > n) m.undo(); }, n);
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, f) => page.screenshot({ path: path.join(OUT, f) });
const hiddenIds = (page) => page.evaluate(() => [...window.modelcraft.model.root.insts].filter(([, i]) => i.hidden).map(([id]) => id).sort());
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
  const sel = (...ids) => ids.map((id) => ({ t: 'i', id }));
  const N0 = await undoN(page);

  console.log('== 1: Same shape');
  const first = await box(page, [0, 0, 0], [0.03, 0.02, 0.01]);
  const c1 = await copy(page, first, { at: [0, 0.1, 0] });
  const c2 = await copy(page, first, { rot: [[0, 0, 1], 37 * Math.PI / 180], at: [0.1, 0, 0] });
  const c3 = await copy(page, first, { rot: [[1, 0, 0], Math.PI / 2], at: [0.2, 0, 0] });
  const drawn = await box(page, [0.3, 0, 0], [0.33, 0.02, 0.01]);
  const tall = await box(page, [0.4, 0, 0], [0.43, 0.02, 0.012]);
  const NA = await undoN(page);
  await open(page, sel(first));
  ok(/5 solids found/.test(await line(page)), 'the window says: ' + await line(page));
  await shot(page, '01-dialog.png');
  await page.click('[data-sim="apply"]'); await gone(page);
  let s = (await selOf(page)).sort();
  ok(s.length === 5 && !s.includes('i:' + tall) && [first, c1, c2, c3, drawn].every((i) => s.includes('i:' + i)), 'selection: the first, three copies, the one drawn again; not the 12 high');
  ok(/5 similar solids selected/.test(await text(page)), 'one line printed');
  ok((await undoN(page)) === NA, 'no undo step');

  console.log('== 2: tolerance 25');
  await open(page, sel(first)); await set(page, 'tol', '25');
  ok(/6 solids found/.test(await line(page)), 'tolerance 25: ' + await line(page));
  await set(page, 'tol', '0.1');
  ok(/5 solids found/.test(await line(page)), 'back to 0.1: 5 found');
  await set(page, 'tol', 'abc');
  ok(/must be a number/.test(await page.textContent('[data-sim="err"]')) && await page.$eval('[data-sim="apply"]', (b) => b.disabled), 'a bad tolerance is refused in words, OK disabled');
  await set(page, 'tol', '25');
  await page.click('[data-key="cancel"]'); await gone(page);
  s = (await selOf(page)).sort();
  ok(s.length === 1 && s[0] === 'i:' + first, 'Cancel leaves the selection as it was');

  console.log('== 3: a copy scaled by 2; a mirrored L');
  const big = await copy(page, first, { scale: 2, at: [0.5, 0, 0] });
  await open(page, sel(first)); await set(page, 'tol', '0.1');
  ok(/5 solids found/.test(await line(page)), 'scaled copy not found at 0.1: ' + await line(page));
  await page.click('[data-key="cancel"]'); await gone(page);
  const L1 = await Lsolid(page, [0.6, 0, 0]);
  const L2 = await copy(page, L1, { mirror: true, at: [0.7, 0, 0] });
  await open(page, sel(L1));
  ok(/2 solids found/.test(await line(page)), 'the L with its mirror image: ' + await line(page));
  await page.click('[data-sim="apply"]'); await gone(page);
  s = (await selOf(page)).sort();
  ok(s.length === 2 && s.includes('i:' + L1) && s.includes('i:' + L2), 'both Ls selected');

  console.log('== 4: by size');
  await open(page, sel(first)); await set(page, 'by', 'size');
  const vol = await page.inputValue('[data-sim="v1"]');
  ok(Math.abs(Number(vol) - 6000) < 1e-3, 'Volume prefilled in mm³ from the first solid: ' + vol);
  await set(page, 'v1', String(6000 + 1));
  const lv = await line(page);
  ok(/7 solids found/.test(lv), 'Smaller than first volume + 1: the five 30 x 20 x 10 and the two Ls (2500 mm³): ' + lv);
  // the five 30 x 20 x 10 (first, c1, c2, c3, drawn) have volume 6000; tall 7200; big 48000; the Ls 2 x (30x10+10x20)x5 = 2500
  await set(page, 'v1', String(2501));
  await set(page, 'cmp', 'between'); await set(page, 'v1', '5999'); await set(page, 'v2', '6001');
  ok(/5 solids found/.test(await line(page)), 'Between 5999 and 6001: the five 30 x 20 x 10 ones: ' + await line(page));
  await page.click('[data-sim="apply"]'); await gone(page);
  s = (await selOf(page)).sort();
  ok(s.length === 5 && [first, c1, c2, c3, drawn].every((i) => s.includes('i:' + i)), 'selection: the 30 x 20 x 10 ones only (not the 12 high)');
  await open(page, sel(first)); await set(page, 'by', 'size'); await set(page, 'what', 'longest'); await set(page, 'cmp', 'between'); await set(page, 'v1', '25'); await set(page, 'v2', '35');
  const l35 = await line(page);
  ok(/Longest/.test(await page.textContent('[data-dialog="similar"]')) && /(\d+) solids found/.test(l35), 'Longest side between 25 and 35: ' + l35);
  const n35 = Number(/(\d+)/.exec(l35)[1]);
  await set(page, 'v2', '37');
  const n37 = Number(/(\d+)/.exec(await line(page))[1]);
  ok(n37 === n35 + 1, `the copy turned 37 deg stands 36 long: out at 35 (${n35}), in at 37 (${n37}) (the brief said all six at 35; see the log)`);
  await page.click('[data-key="cancel"]'); await gone(page);

  console.log('== 5: a loose face with a solid');
  await page.evaluate(() => { const M = window.__M['/modelcraft/dev/model\\.js']; window.modelcraft.model.change('face', (m) => { M.addPolygon(m.root, [[0.8, 0.2, 0], [0.85, 0.2, 0], [0.85, 0.25, 0]], [0, 0, 1]); }); });
  const faceId = await page.evaluate(() => [...window.modelcraft.model.root.faces.keys()].at(-1));
  await open(page, [{ t: 'i', id: first }, { t: 'f', id: faceId }]);
  ok(/1 thing is not a solid/.test(await page.textContent('[data-sim="skip"]')) && /5 solids found/.test(await line(page)), 'the window says 1 thing is not a solid and still works: ' + await page.textContent('[data-sim="skip"]') + ' / ' + await line(page));
  await shot(page, '05-skip.png');
  await page.click('[data-key="cancel"]'); await gone(page);

  console.log('== 6: refused; Hide the found; undo list');
  await run(page, []);
  ok(!(await page.$('dialog[data-dialog="similar"][open]')) && /Select a solid first/.test(await text(page)), 'nothing selected: refused in words');
  await run(page, [{ t: 'f', id: faceId }]);
  ok(!(await page.$('dialog[data-dialog="similar"][open]')) && /Nothing selected is a closed solid/.test(await text(page)), 'only a loose face: refused in words');
  const NC = await undoN(page);
  await open(page, sel(first)); await set(page, 'tol', '0.1');
  await page.click('[data-sim="apply"]'); await gone(page);
  ok((await undoN(page)) === NC, 'the command leaves the undo list unchanged');
  const found = (await selOf(page)).map((x) => x.slice(2)).sort();
  await page.evaluate(() => window.ccInput.run('edit.hide'));
  await page.waitForTimeout(400);
  const hid = (await hiddenIds(page)).map(String);
  ok(hid.length === found.length && hid.every((id) => found.includes(id)), `Hide hides exactly the found solids (${hid.length})`);
  ok((await undoN(page)) === NC + 1, 'only Hide added an undo step');
  await shot(page, '06-hidden.png');
  await page.evaluate(() => window.modelcraft.model.undo());
  await open(page, sel(first)); await set(page, 'tol', '0.1');
  ok(/5 solids found/.test(await line(page)), 'after Undo of the hide: found again');
  await page.click('[data-key="cancel"]'); await gone(page);
  await reset(page, N0);
} catch (e) {
  fail++; console.log('  FAIL crash — ' + (e && e.stack || e));
} finally {
  ok(problems.length === 0, 'no console errors', problems.slice(0, 3).join(' | '));
  await browser.close();
  console.log(`${pass} ok, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

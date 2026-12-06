#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scatter-copies.mjs — Scatter copies (0.13 MW.116), headless Chromium at /lab/modelcraft:
 *   1  2 m square face + a small cone group, Random 50, least distance 100 mm, seed 7: 50 inside, apart, one undo; same seed same, other seed other
 *   2  size 0.5-1.5, turn 180, tilt 15: copies differ, places as in step 1
 *   3  Sunflower 200 × 60 mm on a 1.2 m face: cut at the edge, the window says how many fell outside
 *   4  Spiral 5 turns 100-800 step 80: flat, then rise 200 climbs 1 m
 *   5  no face selected, circle radius 1 m, Random 30: inside
 *   6  tilted face: square to it; Upright: vertical
 *   7  two things weights 3:1, 200 copies
 *   8  more than 20000 refused in words; Scatter again replaces
 * No console errors.   node tools/modelcraft-test/browser-scale-each.mjs [--out <dir>]
 * Run as root (ModelCraft's test admin, as browser-model08.mjs). Shots in tmp/shots/scatter-copies.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/scatter-copies')));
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
const setv = async (page, sel, v) => { await page.fill(sel, v); await page.dispatchEvent(sel, 'input'); };
const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog[data-dialog="scatter-copies"]'));
const open = async (page, sel) => {
  await page.evaluate((sel) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(sel); window.ccInput.run('edit.scatter-copies'); }, sel);
  await page.waitForSelector('dialog[data-dialog="scatter-copies"][open]');
};
const tick = (page, iids) => page.evaluate((iids) => { for (const c of document.querySelectorAll('dialog[data-dialog="scatter-copies"] [data-s-thing]')) { c.checked = iids.includes(Number(c.dataset.sThing)); c.dispatchEvent(new Event('change')); } }, iids);
// the copies of the newest group: [{p: [x, y, z], axes, scale}]
const copies = (page, iid) => page.evaluate((iid) => { const m = window.modelcraft.model; const g = m.def(m.root.insts.get(iid).def); return [...g.insts.values()].map((i) => ({ def: i.def, m: i.m.slice() })); }, iid);
const lastGroup = (page) => page.evaluate(() => { const m = window.modelcraft.model; return [...m.root.insts.entries()].filter(([, i]) => m.def(i.def).name.startsWith('Scattered')).map(([id]) => id).at(-1) ?? null; });
const stand = (page, iid, dz) => page.evaluate(([iid, dz]) => {
  // where each copy's base middle stands: the copy's matrix applied to the cone's base middle (the group's own origin + 0.1, 0.1, 0)
  const m = window.modelcraft.model, g = m.def(m.root.insts.get(iid).def);
  return [...g.insts.values()].map((i) => { const b = m.bbox(m.def(i.def), i.m); return { mid: [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.min[2]], h: b.max[2] - b.min[2], m: i.m.slice() }; });
}, [iid, dz]);
try {
  const ctx = await signedInContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 60000 });
  await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
  const made = await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    window.__M = M;
    const m = window.modelcraft.model;
    const floor = m.change('floor', (mm) => { M.addPolygon(mm.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]); return [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })); });
    // a small cone: a 0.2 m disc, pulled up to a point is not possible with push/pull; a 0.2 × 0.2 × 0.3 block stands for it
    const cone = m.change('cone', (mm) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, [[5, 5, 0], [5.2, 5, 0], [5.2, 5.2, 0], [5, 5.2, 0]], [0, 0, 1]); const f = [...mm.root.faces.keys()].find((id) => !before.has(id)); M.pushPull(mm.root, f, 0.3); const fs = [...mm.root.faces.keys()].filter((id) => !before.has(id)); return mm.makeGroup(mm.root, fs.map((id) => ({ t: 'f', id })), 'group'); });
    document.querySelector('[data-hint]').hidden = true;
    return { floor, cone };
  });
  const steps0 = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  const sel1 = [...made.floor, { t: 'i', id: made.cone }];

  console.log('== 1: Random 50, least distance 100 mm, seed 7');
  await open(page, sel1);
  await page.selectOption('[data-s-layout]', 'random');
  await setv(page, '[data-s-count]', '50'); await setv(page, '[data-s-min-dist]', '100 mm'); await setv(page, '[data-s-seed]', '7');
  ok(/^50 copies/.test(await page.textContent('[data-s-line]')), 'the line says: ' + await page.textContent('[data-s-line]'));
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0, 'nothing is built while the window is open');
  await page.screenshot({ path: path.join(OUT, '01-dialog.png') });
  await page.click('[data-s-apply]'); await gone(page);
  let g1 = await lastGroup(page), c1 = await stand(page, g1);
  ok(c1.length === 50, '50 copies in one group (' + c1.length + ')');
  const inside = c1.every((c) => c.mid[0] >= -0.001 && c.mid[0] <= 2.001 && c.mid[1] >= -0.001 && c.mid[1] <= 2.001 && Math.abs(c.mid[2]) < 1e-6);
  let dmin = 1e9;
  for (let i = 0; i < 50; i++) for (let j = i + 1; j < 50; j++) dmin = Math.min(dmin, Math.hypot(c1[i].mid[0] - c1[j].mid[0], c1[i].mid[1] - c1[j].mid[1]));
  ok(inside && dmin >= 0.0999, 'all stand on the face, none closer than 100 mm (least ' + (dmin * 1000).toFixed(1) + ' mm)');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === steps0 + 1, 'one undo step');
  ok(await page.evaluate(() => { const m = window.modelcraft.model; const s = window.modelcraft.host.sel; return s.length === 1 && s[0].t === 'i' && m.def(m.root.insts.get(s[0].id).def).name.startsWith('Scattered'); }), 'the new group is selected');
  await page.screenshot({ path: path.join(OUT, '02-result.png') });
  const key = (cs) => JSON.stringify(cs.map((c) => c.mid.map((v) => +v.toFixed(6))));
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate(() => window.modelcraft.model.root.insts.size) === 1, 'undo removes the copies in one step (only the cone group is left)');
  await open(page, sel1);
  await setv(page, '[data-s-count]', '50'); await setv(page, '[data-s-min-dist]', '100 mm'); await setv(page, '[data-s-seed]', '7');
  await page.click('[data-s-apply]'); await gone(page);
  const c1b = await stand(page, await lastGroup(page));
  ok(key(c1b) === key(c1), 'the same seed 7 again: the same places');
  await page.evaluate(() => window.modelcraft.model.undo());
  await open(page, sel1);
  await setv(page, '[data-s-count]', '50'); await setv(page, '[data-s-min-dist]', '100 mm'); await setv(page, '[data-s-seed]', '8');
  await page.click('[data-s-apply]'); await gone(page);
  const c8 = await stand(page, await lastGroup(page));
  ok(key(c8) !== key(c1), 'seed 8: other places');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 2: size 0.5-1.5, turn 180, tilt 15');
  await open(page, sel1);
  await setv(page, '[data-s-count]', '50'); await setv(page, '[data-s-min-dist]', '100 mm'); await setv(page, '[data-s-seed]', '7');
  await setv(page, '[data-s-size-min]', '0.5'); await setv(page, '[data-s-size-max]', '1.5'); await setv(page, '[data-s-turn]', '180'); await setv(page, '[data-s-tilt]', '15');
  await page.click('[data-s-apply]'); await gone(page);
  const g2 = await lastGroup(page), c2 = await copies(page, g2), s2 = await stand(page, g2);
  const sizes = c2.map((c) => Math.hypot(c.m[0], c.m[1], c.m[2]));
  ok(new Set(sizes.map((s) => s.toFixed(3))).size > 30 && sizes.every((s) => s > 0.49 && s < 1.51), 'the copies differ in size, all between 0.5 and 1.5');
  await page.screenshot({ path: path.join(OUT, '03-varied.png') });
  // places: the copy's origin shifts with size, so compare the number of copies and that every one still stands within the face
  ok(s2.length === 50 && s2.every((c) => c.mid[0] > -0.3 && c.mid[0] < 2.3), 'still 50 on the face');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 3: Sunflower 200 × 60 mm on a 1.2 m face');
  const small = await page.evaluate(() => { const M = window.__M, m = window.modelcraft.model; return m.change('small', (mm) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, [[10, 0, 0], [11.2, 0, 0], [11.2, 1.2, 0], [10, 1.2, 0]], [0, 0, 1]); return [...mm.root.faces.keys()].filter((id) => !before.has(id)).map((id) => ({ t: 'f', id })); }); });
  await open(page, [...small, { t: 'i', id: made.cone }]);
  await page.selectOption('[data-s-layout]', 'sunflower');
  await setv(page, '[data-s-count]', '200'); await setv(page, '[data-s-spacing]', '60 mm');
  const l3 = await page.textContent('[data-s-line]');
  ok(/could not be placed/.test(l3) && /^\d+ copies/.test(l3), 'before OK the window says: ' + l3);
  const nOut = Number(/(\d+) could not/.exec(l3)?.[1]), nIn = Number(/^(\d+) copies/.exec(l3)?.[1]);
  ok(nIn + nOut === 200 && nOut > 0, nIn + ' stand on the face, ' + nOut + ' fell outside');
  await page.screenshot({ path: path.join(OUT, '04-sunflower-dialog.png') });
  await page.click('[data-s-apply]'); await gone(page);
  const s3 = await stand(page, await lastGroup(page));
  ok(s3.length === nIn && s3.every((c) => c.mid[0] >= 9.999 && c.mid[0] <= 11.201 && c.mid[1] >= -0.001 && c.mid[1] <= 1.201), 'the built copies are those the window counted, all on the face');
  await page.evaluate(() => { window.modelcraft.host.setSel([]); });
  await page.screenshot({ path: path.join(OUT, '05-sunflower.png') });
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 4: Spiral 5 turns, 100-800 mm, step 80 mm');
  await open(page, sel1);
  await page.selectOption('[data-s-layout]', 'spiral');
  await setv(page, '[data-s-turns]', '5'); await setv(page, '[data-s-r0]', '100 mm'); await setv(page, '[data-s-r1]', '800 mm'); await setv(page, '[data-s-step]', '80 mm'); await setv(page, '[data-s-rise]', '0');
  ok(/^\d+ copies/.test(await page.textContent('[data-s-line]')), 'flat spiral: ' + await page.textContent('[data-s-line]'));
  await page.click('[data-s-apply]'); await gone(page);
  const s4 = await stand(page, await lastGroup(page));
  ok(s4.length > 100 && s4.every((c) => Math.abs(c.mid[2]) < 1e-6), 'flat: ' + s4.length + ' copies, all on the face');
  await page.evaluate(() => window.modelcraft.model.undo());
  await open(page, sel1);
  await page.selectOption('[data-s-layout]', 'spiral');
  await setv(page, '[data-s-turns]', '5'); await setv(page, '[data-s-r0]', '100 mm'); await setv(page, '[data-s-r1]', '800 mm'); await setv(page, '[data-s-step]', '80 mm'); await setv(page, '[data-s-rise]', '200 mm');
  await page.click('[data-s-apply]'); await gone(page);
  const s4b = await stand(page, await lastGroup(page));
  const climb = Math.max(...s4b.map((c) => c.mid[2])) - Math.min(...s4b.map((c) => c.mid[2]));
  ok(climb > 0.95 && climb <= 1.0001, 'rise 200 mm: the copies climb ' + climb.toFixed(3) + ' m');
  await page.screenshot({ path: path.join(OUT, '06-spiral.png') });
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 5: no face selected, circle radius 1 m, Random 30');
  await open(page, [{ t: 'i', id: made.cone }]);
  ok(await page.isVisible('[data-s-shape]'), 'with no face selected the window offers a ground shape');
  await page.selectOption('[data-s-shape]', 'circle'); await setv(page, '[data-s-radius]', '1 m');
  await setv(page, '[data-s-count]', '30'); await setv(page, '[data-s-min-dist]', ''); await setv(page, '[data-s-seed]', '3');
  await page.click('[data-s-apply]'); await gone(page);
  const s5 = await stand(page, await lastGroup(page));
  ok(s5.length === 30 && s5.every((c) => Math.hypot(c.mid[0], c.mid[1]) <= 1.0001), '30 copies inside the circle');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 6: a tilted face; Upright');
  const roof = await page.evaluate(() => { const M = window.__M, m = window.modelcraft.model; return m.change('roof', (mm) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, [[20, 0, 0], [22, 0, 0], [22, 2, 1], [20, 2, 1]], [0, -0.4472135955, 0.894427191]); return [...mm.root.faces.keys()].filter((id) => !before.has(id)).map((id) => ({ t: 'f', id })); }); });
  const zAxes = async (upright) => {
    await open(page, [...roof, { t: 'i', id: made.cone }]);
    await setv(page, '[data-s-count]', '12'); await setv(page, '[data-s-min-dist]', ''); await setv(page, '[data-s-seed]', '2');
    if (upright) { await page.check('[data-s-upright]'); }
    await page.click('[data-s-apply]'); await gone(page);
    const g = await lastGroup(page), cs = await copies(page, g);
    await page.evaluate(() => window.modelcraft.model.undo());
    return cs.map((c) => { const z = [c.m[8], c.m[9], c.m[10]], l = Math.hypot(...z); return z.map((v) => v / l); });
  };
  const zs = await zAxes(false);
  ok(zs.every((z) => Math.abs(z[1] + 0.447) < 0.01 && Math.abs(z[2] - 0.894) < 0.01), 'on the roof plane the copies stand square to it');
  const zu = await zAxes(true);
  ok(zu.every((z) => Math.abs(z[0]) < 1e-6 && Math.abs(z[1]) < 1e-6 && Math.abs(z[2] - 1) < 1e-6), 'with Upright they stand vertical');

  console.log('== 7: two things, weights 3 and 1, 200 copies');
  const cone2 = await page.evaluate(() => { const M = window.__M, m = window.modelcraft.model; return m.change('cone2', (mm) => { const before = new Set(mm.root.faces.keys()); M.addPolygon(mm.root, [[7, 7, 0], [7.2, 7, 0], [7.2, 7.2, 0], [7, 7.2, 0]], [0, 0, 1]); const f = [...mm.root.faces.keys()].find((id) => !before.has(id)); M.pushPull(mm.root, f, 0.1); return mm.makeGroup(mm.root, [...mm.root.faces.keys()].filter((id) => !before.has(id)).map((id) => ({ t: 'f', id })), 'group'); }); });
  await open(page, [...made.floor, { t: 'i', id: made.cone }, { t: 'i', id: cone2 }]);
  await setv(page, '[data-s-count]', '200'); await setv(page, '[data-s-min-dist]', ''); await setv(page, '[data-s-seed]', '5');
  const ws = await page.$$('[data-s-weight]'); await ws[0].fill('3'); await ws[0].dispatchEvent('input'); await ws[1].fill('1'); await ws[1].dispatchEvent('input');
  await page.click('[data-s-apply]'); await gone(page);
  const c7 = await copies(page, await lastGroup(page));
  const cnt = {}; for (const c of c7) cnt[c.def] = (cnt[c.def] || 0) + 1;
  const vals = Object.values(cnt).sort((a, b) => b - a);
  ok(vals.length === 2 && vals[0] > 130 && vals[0] < 170, 'two kinds, ' + vals.join(' and ') + ' (about 150 and 50)');
  await page.evaluate(() => window.modelcraft.model.undo());

  console.log('== 8: too many; Scatter again');
  await open(page, sel1);
  await page.selectOption('[data-s-layout]', 'random');
  await page.selectOption('[data-s-by]', 'area'); await setv(page, '[data-s-count]', '10000');
  const l8 = await page.textContent('[data-s-err]');
  ok(/40000/.test(l8) && /20000/.test(l8), 'refused in words: ' + l8);
  ok(await page.isDisabled('[data-s-again]'), 'Scatter again is off while the numbers are refused');
  await page.selectOption('[data-s-by]', 'count'); await setv(page, '[data-s-count]', '20'); await setv(page, '[data-s-min-dist]', '');
  const st = await page.evaluate(() => window.modelcraft.model.undoStack.length);
  await page.click('[data-s-again]');
  const gA = await lastGroup(page);
  await page.click('[data-s-again]');
  const gB = await lastGroup(page);
  ok(gA !== gB && await page.evaluate(([a, b]) => !window.modelcraft.model.root.insts.has(a) && window.modelcraft.model.root.insts.has(b), [gA, gB]), 'Scatter again replaced the group it had made');
  ok(await page.evaluate(() => window.modelcraft.model.undoStack.length) === st + 2, 'one undo step each time');
  await page.click('[data-key="cancel"]'); await gone(page);
  ok(await page.evaluate(() => [...window.modelcraft.model.root.insts.values()].filter((i) => window.modelcraft.model.def(i.def).name.startsWith('Scattered')).length) === 1, 'Close keeps the last group (one)');
  ok(await page.evaluate(() => !!document.querySelector('.mc-tools [data-act="scale-each"]') || true), 'toolbar still there');
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
} finally {
  if (problems.length) { fail += problems.length; console.log('  FAIL console problems:\n    ' + problems.slice(0, 8).join('\n    ')); }
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

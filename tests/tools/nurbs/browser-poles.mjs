#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-poles.mjs: MW.772 Surfaces > move control points, in the real pages /lab/partcraft and /lab/modelcraft, with a real
 * mouse: pick a pole, type a distance along N, drag the U arrow, Shift pick, a trimmed surface, Undo, a face of a solid.
 *   node tools/nurbs/browser-poles.mjs [--out <dir>] [--apps partcraft,modelcraft]   (or through tools/gpu-remote/run.sh --lab)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(arg('--out', path.join(REPO, 'tmp/shots/poles')));
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const browser = await launch({ webgl: true });

const problems = [];
const FLAT = '{ degU: 3, degV: 3, knotsU: [0,0,0,0,1,1,1,1], knotsV: [0,0,0,0,1,1,1,1], cvs: [0,1,2,3].map((i) => [0,1,2,3].map((j) => [40 * i, 40 * j, 0])), w: null }';

async function run(app) {
  console.log('==== /lab/' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(5000); });
  const pc = app === 'partcraft';
  await page.goto(BASE + '/lab/' + app + (pc ? '?space=model' : ''), { waitUntil: 'load' });
  if (pc) {
    await page.waitForFunction(() => window.partcraft?.openText, null, { timeout: 90000 });
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]', { timeout: 60000 });
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /surfaces-pc/.test(n)); const s = (await import(u))._state; window.__A = { session: s.session, display: s.display, host: s.host }; });
  } else {
    await page.waitForFunction(() => window.modelcraft && window.modelcraft.openSurfaces, null, { timeout: 90000 });
    // as a person does it: unfold the Surfaces section of the right panel (its heading), then press Open
    const openBtn = page.locator('[data-nurbs-open]');
    if (!(await openBtn.isVisible())) { await page.click('#mc-nurbs-h'); await page.waitForTimeout(500); }
    await openBtn.click();
    await page.waitForSelector('[data-nurbs-panel]', { state: 'attached', timeout: 60000 });
    await page.waitForTimeout(800);
    if (!(await page.locator('[data-nurbs-panel]').isVisible())) { await page.click('#mc-nurbs-h'); await page.waitForTimeout(500); }
    console.log('  panel: ' + await page.evaluate(() => { const out = []; for (let e = document.querySelector('[data-nurbs-panel]'); e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); out.push(e.tagName + '.' + e.className + (c.display === 'none' ? '[none]' : '') + (c.visibility === 'hidden' ? '[hidden]' : '') + ' h=' + e.clientHeight); } return out.join(' < '); }));
    await page.waitForFunction(() => window.modelcraft.surfaces?.session);
    await page.evaluate(() => { window.__A = window.modelcraft.surfaces; });
  }
  const S = (expr) => page.evaluate('(() => { const s = window.__A.session; return ' + expr + '; })()');
  const text = (sel) => page.evaluate((q) => [...document.querySelectorAll(q)].map((e) => e.textContent).join(' '), sel);
  const note = () => text('[data-nurbs-panel] .nui-note[aria-live]');
  const err = () => text('[data-nurbs-error]');
  const id = await S('(() => { s.load(null); const x = s.N.doc.add(s.doc, "surface", ' + FLAT + ', { name: "Flat" }); s.push(x.doc, "add"); return x.id; })()');
  await page.click('[data-nurbs-net-tick]');
  await page.waitForTimeout(500);
  const cv = (i, j) => S('s.doc.items.find((x) => x.id === "' + id + '").surface.cvs[' + i + '][' + j + ']');
  // page pixels of a place in mm: the pick function the app itself uses, asked for every pixel position it reports
  const px = (p) => page.evaluate(async ([p, pc]) => {
    const A = window.__A;
    if (pc) {
      const T = await import('three'), cam = A.host.view.camera, r = A.host.view.canvas.getBoundingClientRect();
      const v = new T.Vector3(...p).project(cam);
      return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
    }
    const cam = window.__cam, r = window.__over.getBoundingClientRect(), q = cam.project(p.map((v) => v / 1000));
    return [r.left + q[0] * r.width / cam.w, r.top + q[1] * r.height / cam.h];
  }, [p, pc]);
  if (!pc) {
    // ModelCraft's camera and overlay: caught from the first draw of the handle (the adapter hands its projection to the display)
    await page.evaluate(async () => {
      const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/camera\.js/.test(n)), C = (await import(u)).Camera;
      const was = C.prototype.project;
      C.prototype.project = function (...a) { window.__cam = this; return was.apply(this, a); };
    });
    await S('(s.pickPole("' + id + '", 0, 0), s.clearPoles(), s.pickPole("' + id + '", 0, 0), s.clearPoles(), true)');
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__over = [...document.querySelectorAll('canvas, div')].filter((e) => e.tabIndex === 0 && e.getClientRects().length).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; });
  }
  // frame the surface
  if (pc) await page.evaluate(() => { const v = window.__A.host.view, c = v.camera; const t = v.controls.target; t.set(60, 60, 0); c.position.set(-80, -110, 330); c.up.set(0, 1, 0); c.lookAt(t); if (c.isOrthographicCamera) { c.zoom = 3; c.updateProjectionMatrix(); } v.controls.update(); v.render(); });
  else await page.evaluate(() => { const c = window.__cam; c.set({ ...c.toJSON(), target: [0.06, 0.06, 0], eye: [-0.08, -0.11, 0.33], height: 0.25 }); });
  await page.evaluate((pc) => { const s = window.__A.session; s.onChange('pick'); }, pc);
  await page.waitForTimeout(600);
  const click = async (p, shift = false) => { const [x, y] = await px(p); if (shift) await page.keyboard.down('Shift'); await page.mouse.click(x, y); if (shift) await page.keyboard.up('Shift'); await page.waitForTimeout(350); };

  console.log('== 1. pick a middle pole, 10 along N');
  const before = await S('JSON.stringify(s.doc)');
  await click(await cv(1, 1));
  ok((await S('JSON.stringify(s.poles && s.poles.list)')) === '[[1,1]]', 'a click on the point picks it', await S('JSON.stringify(s.poles)'));
  await page.selectOption('[data-nurbs-move-dir]', 'n');
  await page.fill('[data-nurbs-move-dist]', '10');
  await page.click('[data-nurbs-move]'); await page.waitForTimeout(500);
  ok(JSON.stringify(await cv(1, 1)) === '[40,40,10]', 'pole at z = 10', JSON.stringify(await cv(1, 1)));
  const row = await page.evaluate(() => [...document.querySelectorAll('[data-nurbs-pole="1,1"] td')].map((e) => e.textContent).join('|'));
  ok(row === '1|1|40|40|10|1', 'table row: ' + row);
  ok(/moved: 1, by 10 mm along N\. The surface moved at most 1\.975309 mm|moved: 1, by 10 mm along N\. The surface moved at most 1\.97531 mm/.test(await note()), 'result line: ' + await note());
  await page.screenshot({ path: path.join(OUT, app + '-1-bulge.png') });

  console.log('== 2. drag the U arrow');
  const H = () => page.evaluate(() => { const h = window.__A.display.handle; return h && { o: h.frame.origin, u: h.frame.u, len: h.len }; });
  const h = await H();
  ok(!!h, 'the handle shows');
  if (h) {
    const at = (k) => h.o.map((v, c) => v + h.u[c] * h.len * k);
    const [x0, y0] = await px(at(0.7)), [x1, y1] = await px(at(1.3));
    const was = await cv(1, 1);
    await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(500);
    const now = await cv(1, 1);
    ok(now[0] > was[0] + 1 && now[1] === was[1] && now[2] === was[2], 'the pole slid along X only, within the plane', JSON.stringify(was) + ' → ' + JSON.stringify(now));
    ok(/along U\. The surface moved at most/.test(await note()), 'result line: ' + await note());
    await page.click('[data-nurbs-undo]'); await page.waitForTimeout(300);
    ok(JSON.stringify(await cv(1, 1)) === JSON.stringify(was), 'one Undo takes the whole drag back');
  }
  await page.click('[data-nurbs-undo]'); await page.waitForTimeout(400);
  ok((await S('JSON.stringify(s.doc)')) === before, 'Undo returns the surface exactly');

  console.log('== 2b. Shift adds');
  await click(await cv(1, 1)); await click(await cv(2, 2), true);
  ok((await S('s.poles && s.poles.list.length')) === 2, 'two points picked', await S('JSON.stringify(s.poles)'));
  await page.screenshot({ path: path.join(OUT, app + '-2-two.png') });
  await page.click('[data-nurbs-move-clear]'); await page.waitForTimeout(300);
  ok((await S('s.poles')) === null, 'Clear picks');

  console.log('== 3. a trimmed surface keeps its hole');
  await S('(s.push(s.N.tools.run(s.doc, "surface.trimCircle", { surface: "' + id + '", u: 0.5, v: 0.5, r: 0.2, hole: true }).doc, "trim"), true)');
  await page.waitForTimeout(400);
  const trim = await S('JSON.stringify(s.doc.items[0].trim)');
  await click(await cv(1, 2));
  await page.fill('[data-nurbs-move-dist]', '25'); await page.press('[data-nurbs-move-dist]', 'Enter'); await page.waitForTimeout(500);
  ok((await cv(1, 2))[2] === 25, 'moved (Enter in the box)');
  ok((await S('JSON.stringify(s.doc.items[0].trim)')) === trim && (await S('s.doc.items[0].trim.holes.length')) === 1, 'the hole is kept');
  await page.screenshot({ path: path.join(OUT, app + '-3-trimmed.png') });

  console.log('== 4. a face of a solid is refused');
  const face = await S('(() => { s.load(null); const b = s.N.tools.run(s.doc, "solid.box", { size: [120, 120, 40] }); s.push(b.doc, "box"); return b.ids[0]; })()');
  await page.waitForTimeout(400);
  await page.click('[data-nurbs-net-all]'); await page.waitForTimeout(300);
  await S('(s.pickPole("' + face + '", 0, 0), true)'); await page.waitForTimeout(400);
  const solid = await S('JSON.stringify(s.doc)');
  await page.click('[data-nurbs-move]'); await page.waitForTimeout(400);
  ok(/ungroup it first/.test(await err()) && (await S('JSON.stringify(s.doc)')) === solid, 'refused: ' + await err());
  await ctx.close();
}
try {
  for (const app of (arg('--apps', 'partcraft,modelcraft')).split(',')) await run(app);
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

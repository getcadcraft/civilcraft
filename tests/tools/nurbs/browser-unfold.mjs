#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-unfold.mjs — 0.16 MW.945: Surfaces › Unfold body in /lab/partcraft (cube, truncated cone with lids, sphere; preview, cut and
 * join by clicking, DXF / SVG / tiled PDF), the DXF opened in /lab/cadcraft, and the button in /lab/modelcraft.
 *   tools/gpu-remote/run.sh --session mw945 --lab -- tools/nurbs/browser-unfold.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/unfold');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; try { for (const k of ['cadcraft.tour', 'cc-newhere']) localStorage.setItem(k, 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* private window */ } });
const watch = (page) => {
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebGL|GPU stall|GL_|429|Too Many/i.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  return page;
};

try {
  const page = watch(await ctx.newPage());
  await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft?.openText);
  console.log(await machine(page));
  const open = async (kind, sizes) => {
    await page.evaluate(async ([kind, sizes]) => {
      const found = (n) => performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.split('?')[0].endsWith(n)) || '/assets/apps/partcraft/dev' + n;
      const P = await import(found('/part.js')), Sh = await import(found('/shape.js'));
      const part = P.newPart(kind);
      P.addFeature(part, 'shape', { ...Sh.SHAPE_DEFAULTS.shape(kind), ...sizes });
      await window.partcraft.openText(JSON.stringify(part), kind + '.partcraft');
    }, [kind, sizes]);
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  };
  const surfaces = async () => {
    if (!await page.locator('[data-workspace]').isVisible()) {
      await page.screenshot({ path: path.join(OUT, '0-state.png') });
      console.log('  state: ' + await page.evaluate(() => { const e = document.querySelector('[data-workspace]'), why = []; for (let n = e; n; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || n.hidden) why.push(n.tagName + '.' + n.className + ' ' + cs.display + ' ' + cs.visibility); } return JSON.stringify({ v: e?.value, why, dialogs: [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent.slice(0, 80)), w: innerWidth }); }));
    }
    await page.evaluate(() => { const e = document.querySelector('[data-workspace]'); e.value = 'surfaces'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForSelector('[data-nurbs-unfold]');
  };
  const rep = () => page.textContent('[data-unfold-report]');
  const counts = () => page.evaluate(() => { const q = (c) => document.querySelectorAll('[data-unfold-preview] .' + c).length; return { cut: q('nui-net-cut'), fold: q('nui-net-fold'), num: q('nui-net-num'), bend: q('nui-net-bend') }; });
  const save = async (kind) => { const [dl] = await Promise.all([page.waitForEvent('download'), page.click(`[data-unfold-save="${kind}"]`)]); return [dl.suggestedFilename(), fs.readFileSync(await dl.path(), 'latin1')]; };
  const unfold = async () => { await page.click('[data-nurbs-unfold]'); await page.waitForSelector('dialog[data-unfold][open]'); };
  const close = () => page.click('[data-unfold-close]');

  console.log('== 1. cube 20 mm');
  await open('box', { length: 20, width: 20, height: 20 });
  await surfaces();
  await unfold();
  let r = await rep(), c = await counts();
  ok(/Pieces: 1\. Faces: 6\. Folds: 5\. Tabs: 7\. Numbered pairs: 7\./.test(r), 'cube report: ' + r.slice(0, 200));
  ok(c.cut === 1 && c.fold === 12 && c.num === 14, 'cube drawing: one outline, 5 folds + 7 tab folds, 14 numbers', JSON.stringify(c));
  await page.screenshot({ path: path.join(OUT, '1-cube.png') });
  const key = await page.getAttribute('[data-unfold-edge][data-state="fold"]', 'data-unfold-edge');
  const hit = async (sel, mods = []) => page.click(sel, { modifiers: mods, force: true });
  await hit(`[data-unfold-edge="${key}"]`);
  ok(await page.locator(`[data-unfold-edge="${key}"][data-state="cut"]`).count() === 2 && /Folds: 5\./.test(await rep()), 'a clicked fold line is cut there (shows twice), still 5 folds');
  await hit(`[data-unfold-edge="${key}"]`);
  ok(await page.locator(`[data-unfold-edge="${key}"][data-state="fold"]`).count() === 1, 'a clicked cut edge is joined there again — ' + await page.textContent('[data-unfold-told]'));
  await page.click('[data-unfold-reset]');
  const before = await page.getAttribute('[data-unfold-preview] .nui-net-cut', 'points');
  await hit('[data-unfold-edge][data-state="cut"]', ['Shift']);
  ok(before !== await page.getAttribute('[data-unfold-preview] .nui-net-cut', 'points') && /other side/.test(await page.textContent('[data-unfold-told]')), 'Shift+click moves the tabs to the other side');
  await page.click('[data-unfold-opt="tabs"]');
  ok(/Tabs: 0\./.test(await rep()), 'tabs off');
  await page.click('[data-unfold-opt="tabs"]');
  await page.click('[data-unfold-reset]');
  const [dn, dxf] = await save('dxf');
  ok(/\.dxf$/.test(dn) && /\nCUT\n/.test(dxf) && /\nFOLD\n/.test(dxf), 'DXF ' + dn + ' has CUT and FOLD');
  fs.writeFileSync(path.join(OUT, 'cube.dxf'), dxf, 'latin1');
  const [sn, svg] = await save('svg');
  const w = +(svg.match(/width="([\d.]+)mm"/) || [])[1];
  ok(/\.svg$/.test(sn) && w > 60 && w < 90 && /id="FOLD"/.test(svg), 'SVG ' + sn + ' at true size, ' + w + ' mm wide');
  await page.selectOption('[data-unfold-paper]', 'A7');
  const [pn, pdf] = await save('pdf');
  const pages = (pdf.match(/\/Type \/Page /g) || []).length;
  ok(/\.pdf$/.test(pn) && pdf.startsWith('%PDF') && pages >= 2, 'tiled PDF on A7: ' + pages + ' pages — ' + await page.textContent('[data-unfold-told]'));
  fs.writeFileSync(path.join(OUT, 'cube.pdf'), pdf, 'latin1');
  await close();

  console.log('== 2. truncated cone 60 / 20, height 40');
  await open('cone', { diameter: 60, diameter2: 20, height: 40 });
  await unfold();
  r = await rep();
  ok(/Pieces: 1\. Faces: 3\./.test(r) && /Numbered pairs: 3\./.test(r), 'cone: three faces joined in one piece — ' + r.slice(0, 260));
  await page.screenshot({ path: path.join(OUT, '2-cone.png') });
  const [, cdxf] = await save('dxf');
  fs.writeFileSync(path.join(OUT, 'cone.dxf'), cdxf, 'latin1');
  // true size: the cut lines of the drawing against the cone's own numbers
  const lens = await page.evaluate(() => {
    const by = new Map();
    for (const l of document.querySelectorAll('[data-unfold-edge][data-state="cut"]')) {
      const k = l.dataset.unfoldEdge, d = Math.hypot(l.x2.baseVal.value - l.x1.baseVal.value, l.y2.baseVal.value - l.y1.baseVal.value);
      by.set(k, d);
    }
    return [...by.values()];
  });
  const slant = Math.hypot(20, 40), seam = lens.filter((x) => x > 30), top = lens.filter((x) => x < 1.5), bot = lens.filter((x) => x >= 1.5 && x < 30);
  const seg = (rad) => 2 * rad * Math.sin(Math.PI / 64);
  ok(seam.length === 1 && Math.abs(seam[0] / slant - 1) < 0.001, 'seam ' + seam[0]?.toFixed(3) + ' vs slant ' + slant.toFixed(3));
  const rimT = top.reduce((a, b) => a + b, 0) + seg(10), rimB = bot.reduce((a, b) => a + b, 0) + seg(30);
  ok(Math.abs(rimT / (2 * Math.PI * 10) - 1) < 0.001 && Math.abs(rimB / (2 * Math.PI * 30) - 1) < 0.001, 'rims ' + rimT.toFixed(3) + ' and ' + rimB.toFixed(3) + ' against 62.832 and 188.496 (' + top.length + ' + ' + bot.length + ' steps)');
  await close();

  console.log('== 3. sphere 50');
  await open('sphere', { diameter: 50 });
  await unfold();
  r = await rep();
  ok(/curves both ways/.test(r) && /Largest stretch: \d+(\.\d+)? %/.test(r), 'sphere: flat strips and the largest stretch — ' + r.slice(0, 320));
  await page.screenshot({ path: path.join(OUT, '3-sphere.png') });
  await page.keyboard.press('Escape');
  ok(await page.locator('dialog[data-unfold]').count() === 0, 'Escape closes the dialog');

  console.log('== 4. the DXF in CadCraft');
  const cc = watch(await ctx.newPage());
  await cc.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await cc.waitForFunction(() => !!window.cadcraft?.commands);
  await cc.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await cc.setInputFiles('[data-file]', path.join(OUT, 'cube.dxf'));
  await cc.waitForFunction(() => window.cadcraft.doc.layers.has('CUT') && window.cadcraft.doc.entities.size > 0);
  await cc.waitForTimeout(800);
  const d = await cc.evaluate(() => {
    const doc = window.cadcraft.doc, out = {};
    for (const e of doc.entities.values()) { const o = (out[e.layer] ||= { n: 0, pts: [], types: {} }); o.n++; o.types[e.type] = (o.types[e.type] || 0) + 1; if (e.type === 'line') { (o.lens ||= []).push(Math.hypot(e.x2 - e.x1, e.y2 - e.y1)); o.pts.push([e.x1, e.y1], [e.x2, e.y2]); } for (const p of e.pts || e.points || e.vertices || [e.a, e.b, e.p1, e.p2].filter(Boolean)) o.pts.push([p.x ?? p[0], p.y ?? p[1]]); }
    return { out, units: doc.units, ins: doc.header?.INSUNITS ?? doc.settings?.units };
  });
  const L = d.out, all = [...(L.CUT?.pts || [])];
  const wx = Math.max(...all.map((p) => p[0])) - Math.min(...all.map((p) => p[0])), wy = Math.max(...all.map((p) => p[1])) - Math.min(...all.map((p) => p[1]));
  ok(L.CUT && L.FOLD && L.FOLD.n === 12, 'CadCraft has layers CUT and FOLD (12 fold lines)', JSON.stringify(Object.fromEntries(Object.entries(L).map(([k, v]) => [k, v.types]))));
  ok(Math.abs(wx - w + 2) < 0.01 && wy > 60, '1:1: the cut outline is ' + wx.toFixed(3) + ' by ' + wy.toFixed(3) + ' (SVG page ' + w + ' wide, 1 margin each side)');
  const n20 = (L.FOLD?.lens || []).filter((x) => Math.abs(x - 20) < 0.001).length;
  ok(n20 === 12, 'every fold line is 20.000 long in CadCraft (' + n20 + ' of 12)');
  await cc.screenshot({ path: path.join(OUT, '4-cadcraft.png') });

  console.log('== 5. ModelCraft');
  const mc = watch(await ctx.newPage());
  await mc.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await mc.waitForFunction(() => window.modelcraft?.model && window.ccProblems);
  const press = (sel) => mc.evaluate((q) => document.querySelector(q).click(), sel);
  await press('[data-nurbs-open]');
  await mc.waitForSelector('[data-nurbs-unfold]', { state: 'attached' });
  // a 20 mm box in the model (meters), selected by nothing: everything shown is the body
  await mc.evaluate(async () => {
    const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.split('?')[0].endsWith('/modelcraft/dev/model.js')) || '/assets/apps/modelcraft/dev/model.js';
    const M = await import(u), m = window.modelcraft.model;
    m.change('box', () => { const d = m.root; for (const id of [...d.insts.keys()]) d.insts.delete(id); const before = new Set(d.faces.keys()); M.addPolygon(d, M.rectPts([1, 1, 0], [1, 0, 0], [0, 1, 0], 0.02, 0.03)); const f = [...d.faces.keys()].find((k) => !before.has(k)); M.pushPull(d, f, 0.01); });
  });
  await press('[data-nurbs-unfold]');
  await mc.waitForSelector('[data-unfold-report]');
  const mr = await mc.textContent('[data-unfold-report]');
  ok(/Pieces: 1\. Faces: 6\. Folds: 5\. Tabs: 7\./.test(mr), 'ModelCraft: a 20 x 30 x 10 box unfolds — ' + mr.slice(0, 200));
  await mc.screenshot({ path: path.join(OUT, '5-modelcraft.png') });
} catch (e) {
  fail++; console.log('  FAIL threw: ' + (e && e.stack || e));
} finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log((fail ? 'FAILED' : 'ok') + ' - ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

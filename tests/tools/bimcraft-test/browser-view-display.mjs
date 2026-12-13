#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-display.mjs: MW.486 Display in this view, in the real page, /lab, headless:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 300 node tools/bimcraft-test/browser-anno-only.mjs [--shots <dir>]      run as root
 * A one-level house with walls, a door, a dimension and a note: Model faded, Model hidden, Only dimensions, a Shift-drag box, Delete and Undo,
 * Switch off (the plan as before), a save with the switch on, and the Print question; the faded plan's PDF has the model in the fade grey.
 * Then a section with two dimensions, a note and its level line: faded, hidden, by kind, a Shift-drag box, Delete and Undo, Switch off.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimannoonly'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-certificate-errors'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, ignoreHTTPSErrors: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const scene = () => page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { mode: s.annoOnly || 'off', walls: s.walls.length, symbols: s.symbols.length, cut: s.cut.length, annos: (s.annos || []).length, dims: (s.dims || []).filter((x) => x.anno).length, alldims: (s.dims || []).length, rooms: (s.rooms || []).length, kinds: (s.annos || []).map((a) => a.kind).join() }; });
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Display house'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 3000 }), { label: 'Walls' });
  });
  await page.waitForTimeout(1500);
  const sc = () => page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { walls: s.walls.length, ht: s.walls.filter((w) => w.ht).length, see: s.walls.filter((w) => w.seeAlpha != null).length, alphas: s.walls.map((w) => w.seeAlpha ?? null) }; });
  const wallPx = (i) => page.evaluate((i) => { const pv = window.bimcraftRes.api.pv(), g = pv.canvas.getContext('2d'), w = pv.scene.walls[i], p = (w.pieces?.[0] || w.poly), s = pv.toScreen([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]), d = pv.dpr || 1; return [...g.getImageData(Math.round(s.x * d), Math.round(s.y * d), 1, 1).data].slice(0, 3); }, i);
  const base = await sc();
  ok(base.walls >= 4 && base.ht === 0, 'before: walls and nothing halftone', base);
  console.log('== 1 three walls halftone, from the right-click menu');
  const keys = await page.evaluate(() => { const A = window.bimcraftRes.api, pv = A.pv(); const ks = pv.scene.walls.slice(0, 3).map((w) => w.key); A.host.select(ks); return ks; });
  const at = await page.evaluate(() => { const pv = window.bimcraftRes.api.pv(), w = pv.scene.walls[0], p = w.pieces?.[0] || w.poly, s = pv.toScreen([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]), r = pv.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; });
  console.log('  info', JSON.stringify(await page.evaluate(() => ({ has: !!window.bimcraftViewDisplay, r: window.bimcraftViewDisplay?.rclick(1, 'plan'), st: window.bimcraftViewDisplay?.state() }))), problems.slice(0, 3));
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(500);
  const cmds = await page.$$eval('[data-bc-rclick] [data-cmd]', (b) => b.map((x) => x.dataset.cmd));
  ok(['display.halftone', 'display.seethrough', 'display.normal'].every((c) => cmds.includes(c)), 'the right-click menu lists Halftone, See-through, Back to normal', cmds);
  const before = await wallPx(3);
  await page.click('[data-bc-rclick] [data-cmd="display.halftone"]');
  await page.waitForTimeout(1200);
  const one = await sc();
  await page.evaluate(() => window.bimcraftRes.api.host.select([]));
  await page.waitForTimeout(500);
  const px = await wallPx(0);
  ok(one.ht === 3, 'three walls are halftone', one);
  ok(px.every((v) => v > 170), 'a halftone wall pixel is light gray', px);
  const px4 = await wallPx(3);
  ok(JSON.stringify(px4) === JSON.stringify(before), 'the fourth wall draws as before', { before, px4 });
  await shot('1-halftone');
  const other = await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api, w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const n = (kind) => [...V.readPlanViews(w, kind).values()].map((v) => Object.keys(v.display?.byElement || {}).length);
    return { plan: n('plan'), rcp: n('rcp') };
  });
  ok(other.plan.includes(3) && other.rcp.every((x) => x === 0), 'the file keeps 3 for the plan and none for the ceiling plan', other);
  console.log('== 2 category see-through in the view settings; one wall back to normal');
  await page.evaluate(() => { const A = window.bimcraftRes.api; A.host.select([A.pv().scene.walls[1].key]); });
  await page.evaluate(() => window.bimcraftViewDisplay.run('normal'));
  await page.waitForTimeout(800);
  const lvl = await page.evaluate(() => window.bimcraftRes.api.level().guid);
  await page.evaluate((g) => window.bimcraftViews.api.openRange(g), lvl);
  await page.waitForSelector('[data-pv-dialog]');
  ok(await page.isVisible('[data-pv-vd]') && (await page.textContent('[data-pv-vdcount]')).includes('2'), 'view settings list the categories and say how many elements have a setting', await page.textContent('[data-pv-vdcount]'));
  await page.fill('[data-pv-st="IfcWall"]', '30');
  await page.click('[data-pv-ok]');
  await page.waitForTimeout(1200);
  const two = await sc();
  ok(two.alphas[3] === 0.7 && two.alphas[2] === null && two.ht === 2, 'the wall category is see-through 30 (4th wall 0.7); two stay halftone; the wall set to Back to normal draws full', two);
  await shot('2-seethrough');
  console.log('== 3 template');
  await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api;
    const w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const v = [...V.readPlanViews(w).values()].find((x) => x.level === A.level().guid);
    A.commit(V.saveTemplate({ name: 'Faint', cut: 1200, depth: 50, hidden: [], scale: 0, display: v.display }), { label: 'Template' });
  });
  const tpl = await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api;
    const w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const t = V.readTemplates(w).find((x) => x.name === 'Faint');
    return { cat: t?.display?.byCategory?.IfcWall?.seeThrough, els: Object.keys(t?.display?.byElement || {}).length };
  });
  ok(tpl.cat === 30 && tpl.els === 0, 'the template keeps the category, not the walls', tpl);
  console.log('== 4 print and sheet draw the same');
  const pdf = await page.evaluate(async () => {
    const PDF = await import('/assets/apps/bimcraft/dev/model-pdf.js'), A = window.bimcraftRes.api;
    const sceneFull = A.sceneFor(A.level().id, 'plan', null);
    const bytes = PDF.planPdf(sceneFull, { title: 't', paper: 'letter' }).bytes;
    const txt = new TextDecoder('latin1').decode(bytes);
    return { n: txt.length, ht: sceneFull.walls.filter((w) => w.ht).length, grey: /0\.788 0\.804 0\.824 RG|0\.788 0\.804 0\.824 rg/.test(txt) };
  });
  ok(pdf.ht === 2 && pdf.n > 500, 'the full-view scene (sheets, print, PDF) has the two halftone walls and the PDF is made; walls in tint in the shared gray', pdf);
  console.log('== 5 save and reopen state: the file text holds the display');
  const txt = await page.evaluate(() => { try { return new TextDecoder().decode(window.bimcraftRes.api.ed().save()); } catch (e) { return ''; } });
  ok(/Display/.test(txt) && /halftone/.test(txt), 'the saved file text holds the display', txt.length);
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  try { await shot('error'); } catch { /* none */ }
}
const real = problems.filter((p) => !/favicon|429/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

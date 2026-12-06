#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-anno-only.js: MW.77 Annotations only, in the real page, /lab, headless:
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 300 node tools/bimcraft-test/browser-anno-only.mjs [--shots <dir>]      run as root
 * A one-level house with walls, a door, a dimension and a note: Model faded, Model hidden, Only dimensions, a Shift-drag box, Delete and Undo,
 * Switch off (the plan as before), a save with the switch on, and the Print question.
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
const pixel = (fn) => page.evaluate(fn);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Anno house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), PA = await import('/assets/apps/bimcraft/dev/plan-annos.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0], view = 'plan:' + L.guid;
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' });
    const pt = (p) => ({ k: 'p', p });
    A.commit(PA.savePlanAnno({ kind: 'dim', view, level: L.guid, axis: 'x', offset: -600, refs: [pt([0, 0]), pt([6000, 0])] }), { label: 'Dimension' });
    A.commit(PA.savePlanAnno({ kind: 'dim', view, level: L.guid, axis: 'y', offset: 700, refs: [pt([6000, 0]), pt([6000, 4000])] }), { label: 'Dimension' });
    A.commit(PA.savePlanAnno({ kind: 'text', view, level: L.guid, p: [1500, 2000], text: 'Check door tags', rot: 0 }), { label: 'Note' });
  });
  await page.waitForTimeout(1500);
  const base = await scene();
  ok(base.mode === 'off' && base.walls >= 4 && base.dims === 2 && base.annos === 1 && base.kinds === 'text', 'before: the plan has walls, two dimensions and a note', base);
  ok(!!(await page.$('[data-ao-bar]')) && (await page.$$eval('[data-ao-mode] option', (o) => o.map((x) => x.textContent))).join() === 'Off,Model faded,Model hidden', 'the view bar offers Off, Model faded, Model hidden');
  await shot('0-before');

  console.log('== 1 Model faded');
  const colourOfWalls = () => page.evaluate(() => { const pv = window.bimcraftRes.api.pv(); const c = pv.canvas, g = c.getContext('2d'); const w = pv.scene.walls[0]; const q = (w.pieces?.[0] || w.poly)[0]; const s = pv.toScreen([ (q[0] + (w.pieces?.[0] || w.poly)[2][0]) / 2, (q[1] + (w.pieces?.[0] || w.poly)[2][1]) / 2 ]); const d = pv.dpr || 1; return [...g.getImageData(Math.round(s.x * d), Math.round(s.y * d), 1, 1).data].slice(0, 3); });
  const wallInk = await colourOfWalls();
  await page.selectOption('[data-ao-mode]', 'fade');
  await page.waitForTimeout(800);
  const fade = await scene();
  const wallFade = await colourOfWalls();
  ok(fade.mode === 'fade' && fade.walls === base.walls && fade.annos === base.annos && fade.dims === base.dims && fade.alldims === base.alldims, 'faded: walls still in the scene, annotations all there', fade);
  ok(wallFade.every((v) => v > 170) && wallFade.some((v, i) => v !== wallInk[i]), 'the wall pixel is light grey now', { wallInk, wallFade });
  ok(await page.isVisible('[data-ao-banner]') && /Annotations only/.test(await page.textContent('[data-ao-banner]')), 'the banner shows with Switch off');
  await shot('1-faded');

  console.log('== 2 Model hidden');
  await page.selectOption('[data-ao-mode]', 'hide');
  await page.waitForTimeout(800);
  const hide = await scene();
  ok(hide.walls === 0 && hide.cut === 0 && hide.annos === base.annos && hide.dims === 2, 'hidden: no model, annotations stay', hide);
  await shot('2-hidden');

  console.log('== 3 Only dimensions');
  await page.selectOption('[data-ao-kind]', 'dims');
  await page.waitForTimeout(600);
  const dd = await scene();
  ok(dd.annos === 0 && dd.dims === 2 && dd.rooms === 0, 'only dimensions: the note and tags go', dd);
  await shot('3-dims');
  await page.selectOption('[data-ao-kind]', 'all');

  console.log('== 4 Shift-drag box, Delete, Undo');
  const box = await page.evaluate(() => { const pv = window.bimcraftRes.api.pv(), r = pv.canvas.getBoundingClientRect(), tl = pv.toScreen([-1500, 5500]), br = pv.toScreen([7500, -1500]); return { x0: r.left + tl.x, y0: r.top + tl.y, x1: r.left + br.x, y1: r.top + br.y }; });
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x0, box.y0); await page.mouse.down(); await page.mouse.move((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, { steps: 4 }); await page.mouse.move(box.x1, box.y1, { steps: 4 }); await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.waitForTimeout(500);
  const picked = await page.evaluate(() => [...(window.bimcraftRes.api.host.viewer()?.selection || [])].length);
  ok(picked === 3, 'the box selected the two dimensions and the note only (no walls)', picked);
  const nBefore = (await scene()).dims;
  await page.evaluate(() => { const A = window.bimcraftRes.api; const k = A.pv().scene.dims.find((x) => x.anno).key; A.host.select([k]); });
  await page.keyboard.press('Delete');
  await page.waitForTimeout(800);
  const nDel = (await scene()).dims;
  ok(nDel === nBefore - 1, 'Delete removed one dimension', { nBefore, nDel });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(800);
  ok((await scene()).dims === nBefore, 'Undo brought it back', await scene());

  console.log('== 7 Print question');
  await page.selectOption('[data-ao-mode]', 'hide');
  await page.waitForTimeout(500);
  const pdfs = [];
  for (const [btn, label] of [['[data-ao-print-shown]', 'shown'], ['[data-ao-print-full]', 'full']]) {
    const dl = page.waitForEvent('download', { timeout: 60000 });
    await page.click('[data-model-print]');
    await page.waitForSelector('[data-ao-print]');
    await page.click(btn);
    const d = await dl; const f = '/tmp/ao-' + label + '.pdf'; await d.saveAs(f); pdfs.push(fs.statSync(f).size);
    await page.waitForTimeout(500);
  }
  ok(pdfs.length === 2 && pdfs[0] > 500 && pdfs[1] > 500 && pdfs[1] > pdfs[0], 'both answers give a PDF, the full view is the larger (has the model)', pdfs);
  await page.click('[data-model-print]'); await page.waitForSelector('[data-ao-print]'); await page.click('[data-ao-print-cancel]');
  await page.waitForTimeout(300);
  ok(!(await page.$('[data-ao-print]')), 'Cancel prints nothing and closes the question');

  console.log('== 6 Save with the switch on');
  const saved = await page.evaluate(() => { const A = window.bimcraftRes.api; const t = new TextDecoder('latin1').decode(A.ed().save()); const m = t.match(/.{30}(annoOnly|anno_only|Annotations only).{30}/); return { n: t.length, has: !!m, at: m && m[0] }; });
  ok(!saved.has, 'the saved file has nothing of the switch', saved);

  console.log('== 5 Switch off');
  await page.click('[data-ao-off]');
  await page.waitForTimeout(800);
  const off = await scene();
  ok(off.mode === 'off' && JSON.stringify({ ...off }) === JSON.stringify({ ...base }), 'switched off: the scene is exactly as before', { off, base });
  ok(!(await page.isVisible('[data-ao-banner]')) && (await page.inputValue('[data-ao-mode]')) === 'off', 'the banner is gone and the control reads Off');
  const wallBack = await colourOfWalls();
  ok(JSON.stringify(wallBack) === JSON.stringify(wallInk), 'the wall pixel is back to its own ink', { wallBack, wallInk });
  await shot('5-off');
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  try { await shot('error'); } catch { /* none */ }
}
const real = problems.filter((p) => !/favicon|429/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

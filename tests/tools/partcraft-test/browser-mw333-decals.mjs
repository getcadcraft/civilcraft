#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw333-decals.mjs — 0.14 MW.333 in the lab page /lab/partcraft (mesh kernel): Render workspace > Decals: add a PNG with
 * see-through parts on the top face (a real click in the view), type its size and angle, render with the fast engine and the path
 * tracer (the decal is in both, the finish shows through), change a dimension (the decal moves with its face), undo, hide, remove,
 * save, reload, and the same part twice in an assembly.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw333-decals.mjs [--no-hq] [--out <dir>]
 *   or on the workstation:  tools/gpu-remote/run.sh --session mw333 --lab -- tools/partcraft-test/browser-mw333-decals.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : path.join(REPO, 'tmp/shots/partcraft-mw333');
fs.mkdirSync(out, { recursive: true });
const HQ = !process.argv.includes('--no-hq');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true, webgpu: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const shot = async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(out, n + '.png') }); };
const h = { problems, statusText: () => page.textContent('[data-status]'), failed: async (e) => { fail++; console.log('  FAIL ' + (e && e.stack ? e.stack : e)); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); },
  open: async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await page.evaluate(() => window.partcraft.built()); },
  finish: async () => { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
console.log('machine: ' + await machine(page));
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');
const state0 = (fn, a) => page.evaluate(`(${fn})(window.partcraft.WS.getWorkspace('render')._state, ${JSON.stringify(a ?? null)})`);
const decals = () => pc(() => window.partcraft.part.decals || null);
const status = () => h.statusText();

// a 60 × 30 × 20 block; the picture: red, a yellow square in its top-left corner, the right quarter see-through
const part = P.newPart('Block');
{ const s1 = S.newSketch(); S.addRect(s1, [0, 0], [60, 30]); const a = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s1 }); P.addFeature(part, 'extrude', { sketch: a.id, op: 'add', depth: 20 }); }
part.material = { name: 'Aluminium 6061-T6', density: 2.7 };
const png = await pc(() => {
  const c = document.createElement('canvas'); c.width = 200; c.height = 100;
  const g = c.getContext('2d');
  g.fillStyle = '#d01818'; g.fillRect(0, 0, 150, 100);
  g.fillStyle = '#ffd800'; g.fillRect(0, 0, 40, 40);
  return c.toDataURL('image/png').split(',')[1];
});
const pngFile = path.join(out, 'mw333-logo.png');
fs.writeFileSync(pngFile, Buffer.from(png, 'base64'));

/** What the picture on the card shows: pixels near the decal's red, yellow, and the bare finish; and the picture's own size. */
const colours = () => page.evaluate(async () => {
  const img = document.querySelector('[data-pcrender-image]');
  await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let red = 0, yellow = 0, n = 0, rx = 0, ry = 0, yx = 0, yy = 0;
  for (let i = 0; i < d.length; i += 4) {
    n++;
    const r = d[i], gr = d[i + 1], b = d[i + 2];
    const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width);
    if (r > 120 && gr < 70 && b < 70 && r - gr > 80) { red++; rx += px; ry += py; }
    else if (r > 150 && gr > 120 && b < 80 && r - b > 100) { yellow++; yx += px; yy += py; }
  }
  return { w: c.width, h: c.height, red, yellow, n, red_at: [rx / Math.max(1, red), ry / Math.max(1, red)], yellow_at: [yx / Math.max(1, yellow), yy / Math.max(1, yellow)] };
});
const renderNow = async (timeout = 120000) => {
  await state0((S) => { S.last = null; });
  await page.click('[data-pcrender-go]');
  await page.waitForFunction(() => { const S = window.partcraft.WS.getWorkspace('render')._state; return S.last && !S.running && document.querySelector('[data-pcrender-save]'); }, null, { timeout });
  return state0((S) => S.last);
};

try {
  console.log('\n== 1 add a decal');
  await pc(() => { try { localStorage.removeItem('cc-pc-render'); } catch { /* none */ } });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), P.toJSON(part));
  await pc(() => window.partcraft.built());
  await pc(() => { window.partcraft.view.view('top'); window.partcraft.view.fit(); });
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcdecals]');
  ok(/Decals/.test(await page.textContent('[data-pcdecals] h3')) && await page.isVisible('[data-pcdecal-add]'), 'the Render panel has a Decals block with Add decal…');
  await page.setInputFiles('[data-pcdecal-file]', pngFile);
  await page.waitForSelector('[data-pcdecal-waiting]');
  ok(/Click a flat or round face/.test(await status()), 'after choosing the picture the app waits for a face: ' + (await status()));
  // a real click on the top face (the view looks straight down at the block)
  const box = await page.$eval('[data-partcraft] canvas', (c) => { const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(box.x, box.y);
  await page.waitForSelector('[data-pcdecal]');
  let d = (await decals());
  ok(d && d.items.length === 1 && /^f\d+\.(end|start)|top|side/.test(d.items[0].faceRef.name), 'a decal was added on the clicked face: ' + JSON.stringify(d?.items[0]?.faceRef));
  ok(d && Math.abs(d.items[0].width / d.items[0].height - 2) < 0.01 && d.items[0].u === 0 && d.items[0].v === 0, `at the middle, the picture's proportions (${d?.items[0]?.width} × ${d?.items[0]?.height} mm)`);
  await page.waitForFunction(() => window.partcraft.WS.getWorkspace('render')._state.decals.group?.children.length === 1, null, { timeout: 15000 });
  ok(true, 'it is drawn on the face in the view');
  await shot('mw333-1-added');

  console.log('\n== 2 type its size, angle and place');
  await page.waitForSelector('[data-pcdecal-width]');
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await page.waitForTimeout(250); };
  await set('[data-pcdecal-width]', 24);
  await set('[data-pcdecal-angle]', 30);
  await set('[data-pcdecal-u]', 5);
  d = await decals();
  ok(d.items[0].width === 24 && d.items[0].angle === 30 && d.items[0].u === 5, 'typed width 24, angle 30, offset 5: ' + JSON.stringify({ w: d.items[0].width, a: d.items[0].angle, u: d.items[0].u }));
  await shot('mw333-2-typed');
  await set('[data-pcdecal-width]', 20); await set('[data-pcdecal-height]', 10); await set('[data-pcdecal-angle]', 0); await set('[data-pcdecal-u]', 0);

  console.log('\n== 3 the pictures');
  await state0((S) => { S.override = { w: 240, h: 160 }; });
  await page.selectOption('[data-pcrender-quality]', 'draft');
  await page.selectOption('[data-pcrender-lighting]', 'softbox');
  let r = await renderNow(), c = await colours();
  console.log(`    fast ${r.w}×${r.h}: red ${c.red}, yellow ${c.yellow} of ${c.n}`);
  ok(r.engine === 'fast' && c.red > 40, 'the fast engine shows the decal (red pixels: ' + c.red + ')');
  ok(c.yellow > 3, 'its yellow corner is there too (' + c.yellow + ')');
  ok(c.yellow_at[0] < c.red_at[0] && c.yellow_at[1] < c.red_at[1], `the picture is the right way up: yellow corner (${c.yellow_at.map((x) => x.toFixed(0))}) is up and left of the red's middle (${c.red_at.map((x) => x.toFixed(0))})`);
  await shot('mw333-3-fast');
  await page.click('[data-pcrender-close]');
  const top0 = await page.evaluate(() => { const g = window.partcraft.WS.getWorkspace('render')._state.decals.group; return g.children.length; });
  if (HQ) {
    try {
      await page.selectOption('[data-pcrender-engine]', 'hq');
      await page.selectOption('[data-pcrender-minutes]', '1');
      r = await renderNow(240000); c = await colours();
      console.log(`    ${r.engine} ${r.w}×${r.h}, ${r.passes} passes: red ${c.red}, yellow ${c.yellow}`);
      ok(c.yellow === 0 || (c.yellow_at[0] < c.red_at[0] && c.yellow_at[1] < c.red_at[1]), 'and the same way up in the path tracer');
      ok(/^pt-/.test(r.engine) && c.red > 30, `the path tracer shows the decal (${r.engine}, red pixels ${c.red})`);
      await shot('mw333-3-pathtraced');
      await page.click('[data-pcrender-close]');
    } catch (e) { ok(false, 'path tracer: ' + e.message.split('\n')[0] + ' | ' + (await status())); }
    await page.selectOption('[data-pcrender-engine]', 'fast');
  }
  // with the decal hidden the picture has no red
  await page.check('[data-pcdecal-hide]'); await page.waitForTimeout(300);
  r = await renderNow(); c = await colours();
  ok(c.red < 5, 'with the decal hidden the picture has no red (' + c.red + ')');
  await page.click('[data-pcrender-close]');
  await page.uncheck('[data-pcdecal-hide]'); await page.waitForTimeout(300);

  console.log('\n== 4 the face moves');
  const yTop = () => page.evaluate(() => { const m = window.partcraft.WS.getWorkspace('render')._state.decals.group.children[0]; m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y; });
  const y0 = await yTop();
  await page.selectOption('[data-workspace]', 'design');
  await pc(() => { const p = window.partcraft.part, f = p.features.find((x) => x.type === 'extrude'); window.partcraft.commit('depth', () => { f.depth = 35; }); });
  await pc(() => window.partcraft.built());
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcdecal]');
  await page.waitForFunction((z) => { const g = window.partcraft.WS.getWorkspace('render')._state.decals.group; if (!g?.children[0]) return false; const m = g.children[0]; m.geometry.computeBoundingBox(); return m.geometry.boundingBox.max.y > z + 10; }, y0, { timeout: 15000 });
  const y1 = await yTop();
  ok(y1 - y0 > 14 && y1 - y0 < 16, `the extrude went from 20 to 35 mm and the decal moved with the face (${y0.toFixed(2)} → ${y1.toFixed(2)} mm)`);
  ok(!(await page.$('[data-pcdecal-lost]')), 'no "Face not found" note');
  await shot('mw333-4-moved');

  console.log('\n== 5 undo, hide, remove');
  await set('[data-pcdecal-angle]', 45);
  ok((await decals()).items[0].angle === 45, 'angle 45');
  await page.click('.pc-tools [data-cmd="undo"]').catch(async () => { await page.keyboard.press('Control+z'); });
  await page.waitForTimeout(400);
  ok((await decals()).items[0].angle === 0, 'undo gives the angle back (0)');
  await page.check('[data-pcdecal-hide]'); await page.waitForTimeout(300);
  ok((await decals()).items[0].hidden === true && await state0((S) => !S.decals.group), 'hide: kept in the part, gone from the view');
  await page.uncheck('[data-pcdecal-hide]'); await page.waitForTimeout(300);
  await page.click('[data-pcdecal-remove]'); await page.waitForTimeout(300);
  ok((await decals()) === null && !(await page.$('[data-pcdecal]')), 'remove: the decal and its picture are gone from the part');
  await page.click('.pc-tools [data-cmd="undo"]'); await page.waitForTimeout(400);
  ok((await decals())?.items.length === 1, 'undo brings the removed decal back');

  console.log('\n== 6 save, reload, an assembly');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const saved = JSON.parse(text);
  ok(saved.decals && saved.decals.items.length === 1 && /^data:image\/png;base64,/.test(Object.values(saved.decals.pictures)[0].src), 'the part file carries the decal and its picture (' + text.length + ' bytes)');
  await page.selectOption('[data-workspace]', 'design');
  await pc((t) => window.partcraft.openText(t, 'Block2.partcraft.json'), text);
  await pc(() => window.partcraft.built());
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcdecal]');
  ok((await decals()).items.length === 1 && await page.isVisible('[data-pcdecal-select]'), 'opened again: the decal is in the list');
  await page.selectOption('[data-workspace]', 'design');
  await page.click('.pc-tools [data-cmd="asm-new"]');
  await page.waitForFunction(() => window.partcraft.mode === 'assembly');
  await pc(() => window.partcraft.asmBuilt());
  await page.click('.pc-tools [data-cmd="asm-insert-copy"]');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 2);
  await pc(() => window.partcraft.asmBuilt());
  await page.selectOption('[data-workspace]', 'render');
  await page.waitForSelector('[data-pcrender-finish]');
  await state0((S) => { S.override = { w: 240, h: 160 }; });
  r = await renderNow(); c = await colours();
  console.log(`    assembly: red ${c.red}, yellow ${c.yellow}`);
  ok(c.red > 40, 'the assembly picture shows the decal on the placed parts (red ' + c.red + ')');
  await shot('mw333-6-assembly');
  await page.click('[data-pcrender-close]');

  console.log('\n== 7 nothing else broke');
  const bad = h.problems.filter((p) => !/GPU stall|WebGL.*performance|GL Driver Message|favicon/i.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 6).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

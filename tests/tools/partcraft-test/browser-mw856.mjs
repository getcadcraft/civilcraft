#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw856.mjs — 0.15 MW.856: the chord tolerance of a mesh export and the hover edge width, at /lab/partcraft.
 *   tools/gpu-remote/run.sh --session mw856 --lab -- tools/partcraft-test/browser-mw856.mjs
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw856');
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const pc = (fn, a) => page.evaluate(fn, a);
const wait = (ms = 250) => page.waitForTimeout(ms);
const settle = async () => { await pc(() => window.partcraft.built()); await wait(300); await pc(() => window.partcraft.built()); };
const shot = async (name) => { await wait(400); await page.screenshot({ path: path.join(out, name + '.png') }); };
const ready = async () => { await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await settle(); };
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await wait(400); if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]'); await settle(); await wait(500); };
const status = () => pc(() => [...document.querySelectorAll('[data-status], .pc-status')].map((e) => e.textContent).join(' '));
/** Export menu › the format, by real clicks → the downloaded bytes. */
const exportAs = async (cmd, name) => {
  await page.click(`.pc-tools details:has([data-cmd="${cmd}"]) > summary`);
  const got = page.waitForEvent('download', { timeout: 60000 });
  await page.click(`.pc-tools [data-cmd="${cmd}"]`);
  const dl = await got, f = path.join(out, name);
  await dl.saveAs(f);
  await wait(300);
  return fs.readFileSync(f);
};
/** A binary STL of the cylinder (radius 100 about its own axis): triangles and the worst side-facet edge midpoint. */
const stray = (b) => {
  const n = b.readUInt32LE(80), V = [];
  for (let t = 0; t < n; t++) V.push([0, 1, 2].map((k) => [0, 1, 2].map((c) => b.readFloatLE(84 + t * 50 + 12 + k * 12 + c * 4))));
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const v of V) for (const p of v) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); }
  const axis = [0, 1, 2].findIndex((c) => Math.abs(hi[c] - lo[c] - 50) < 1e-3), [a, c2] = [0, 1, 2].filter((c) => c !== axis);
  const mid = [(lo[a] + hi[a]) / 2, (lo[c2] + hi[c2]) / 2];
  let worst = 0;
  for (const v of V) {
    if (v[0][axis] === v[1][axis] && v[1][axis] === v[2][axis]) continue;
    for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(Math.hypot((v[k][a] + v[(k + 1) % 3][a]) / 2 - mid[0], (v[k][c2] + v[(k + 1) % 3][c2]) / 2 - mid[1]) - 100));
  }
  return { n, worst: +worst.toFixed(5) };
};
const typeTol = async (v) => { const i = page.locator('[data-props] input[data-chord-tol]'); await i.fill(v); await i.press('Enter'); await settle(); };
const viewFacts = () => pc(async () => ({ tris: window.partcraft.regen.mesh.indices.length / 3, part: JSON.stringify((await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part)) }));
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
/** Point at the box's edge and count the hover-coloured pixels across it, from the canvas itself. */
const hoverEdge = async () => {
  const at = await pc(() => { const rg = window.partcraft.regen; const e = rg.edges.map((x, i) => ({ x, i })).find(({ i }) => { const s = []; for (let k = 0; k < rg.mesh.segEdge.length; k++) if (rg.mesh.segEdge[k] === i) s.push([...rg.mesh.edgeSegs.slice(k * 6, k * 6 + 6)]); return s.length === 1 && Math.abs(s[0][0] - s[0][3]) > 30 && s[0][1] > 19 && s[0][2] > 0; }); const k = rg.mesh.segEdge.indexOf(e.i); const s = rg.mesh.edgeSegs.slice(k * 6, k * 6 + 6); return [(s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2]; });
  const [x, y] = await toPage(at);
  await page.mouse.move(x - 60, y - 60); await wait(200);
  await page.mouse.move(x, y, { steps: 4 }); await wait(700);
  const png = await page.screenshot({ clip: { x: x - 2, y: y - 40, width: 4, height: 80 } });
  const count = await page.evaluate(async (data) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(1, 0, 1, img.height).data;
    let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] - d[i] > 60 && d[i + 2] - d[i] > 60) n++;   // the hover teal; the part and the lines are gray
    return n;
  }, png.toString('base64'));
  return { count, x, y };
};
const setSlider = async (v) => {
  await page.click('[data-settings-open]');
  await page.waitForSelector('[data-app-settings][open], [data-app-settings].show');
  await page.locator('[data-app-settings]').getByText('Edge under the pointer', { exact: true }).first().click();   // the section list
  await wait(300);
  const i = page.locator('input[name="pcHoverEdge"]');
  await i.scrollIntoViewIfNeeded();
  await i.focus();
  await i.press('Home');
  for (let k = 0; k < v; k++) await i.press('ArrowRight');
  const said = await page.locator('[data-pc-hover-out]').textContent();
  await shot('settings-' + v);
  await page.keyboard.press('Escape'); await wait(500);
  return said;
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  if (await page.$('input[type="password"]')) throw new Error('the lab session was not accepted: the page asks to sign in');
  await ready();
  console.log(await machine(page));

  console.log('\n== 1. a cylinder of radius 100: STL with a chord tolerance');
  const cyl = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Drum'), sk = S.newSketch(); S.addCircle(sk, [0, 0], 100);
    P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }).id, depth: 50 });
    return P.toJSON(part);
  });
  await open(cyl, 'Drum.partcraft.json');
  const was = await viewFacts();
  ok(await page.locator('[data-props] input[data-chord-tol]').isVisible() && (await page.locator('[data-props] input[data-chord-tol]').inputValue()) === '', 'the box stands beside Curves, empty');
  const plain = await exportAs('export-stl', 'plain.stl');
  console.log('  none: ' + JSON.stringify(stray(plain)) + ' | ' + (await status()));
  const reference = Buffer.from(await pc(async () => [...(await import('/assets/apps/partcraft/dev/export.js')).stlBinary(window.partcraft.regen.mesh, 'Drum')]));
  ok(plain.subarray(84).equals(reference.subarray(84)), 'nothing typed: the triangles of the view, as before');
  await shot('1-before');
  await typeTol('0.05');
  const fine = await exportAs('export-stl', 'fine.stl');
  const a = stray(fine), said = await status();
  ok(a.worst <= 0.05, 'tolerance 0.05: every side facet midpoint within 0.05 mm: ' + JSON.stringify(a));
  ok(/Chord tolerance 0\.05 mm: 100 facets per turn/.test(said), 'the status line says: ' + said);
  await shot('1-fine');
  await typeTol('0.5');
  const b = stray(await exportAs('export-stl', 'coarse.stl'));
  ok(b.worst <= 0.5 && b.n < a.n, 'tolerance 0.5: fewer triangles: ' + JSON.stringify(b));
  await typeTol('0.001');
  const c = stray(await exportAs('export-stl', 'capped.stl')), capped = await status();
  ok(/capped at 512 facets/.test(capped) && c.worst < 0.002, 'tolerance 0.001: the cap is said: ' + capped + ' ' + JSON.stringify(c));
  await typeTol('0.05');
  const obj = (await exportAs('export-obj', 'fine.obj')).toString();
  ok((obj.match(/^v /gm) || []).length === 200, 'OBJ follows the tolerance too: ' + (obj.match(/^v /gm) || []).length + ' points');
  const now = await viewFacts();
  ok(now.tris === was.tris && now.part === was.part, 'the view (' + now.tris + ' triangles) and the saved part are unchanged');
  await pc(() => { window.mw856Ev = []; const box = document.querySelector('[data-props] input[data-chord-tol]'); window.mw856Box = box; for (const ty of ['input', 'change', 'keydown']) document.addEventListener(ty, (e) => window.mw856Ev.push(ty + ' ' + e.target.id + ' ' + JSON.stringify(e.target.value) + (e.key ? ' ' + e.key : '')), true); });
  await typeTol('abc');
  console.log('  refused: ' + (await pc(() => { const e = document.querySelector('[data-props] input[data-chord-tol]'); return JSON.stringify({ now: e.id + ' ' + e.value, same: e === window.mw856Box, was: window.mw856Box.id + ' ' + window.mw856Box.value, events: window.mw856Ev, status: document.querySelector('[data-status]')?.textContent }); })));
  const kept = await page.locator('[data-props] input[data-chord-tol]').inputValue();
  const stored = await pc(() => JSON.parse(localStorage.getItem('partcraft.settings')).chordTol);
  ok(kept === '0.05' && stored === 0.05, `words in the box are refused, the value stays: box "${kept}", stored ${stored}`);
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await open(cyl, 'Drum.partcraft.json');
  ok((await page.locator('[data-props] input[data-chord-tol]').inputValue()) === '0.05', 'the tolerance is kept after reload');
  await typeTol('');
  const again = await exportAs('export-stl', 'again.stl');
  ok(again.equals(plain), 'box emptied: the file is the same as before, byte for byte');

  console.log('\n== 2. an assembly of two drums');
  const asmText = await pc(async (src) => {
    const A = await import('/assets/apps/partcraft/dev/assembly.js'), P = await import('/assets/apps/partcraft/dev/part.js');
    const asm = A.newAssembly('Pair'), one = A.insertPart(asm, P.readPart(src));
    A.insertPart(asm, null, { pid: one.part, place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 400, 0, 0, 1] });
    return A.toJSON(asm);
  }, cyl);
  await open(asmText, 'Pair.assembly.json'); await wait(1500);
  const asmPlain = await exportAs('export-stl', 'asm.stl');
  await pc(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); s.chordTol = 0.05; const v = JSON.stringify(s); localStorage.setItem('partcraft.settings', v); window.dispatchEvent(new StorageEvent('storage', { key: 'partcraft.settings', newValue: v })); });
  const asmFine = await exportAs('export-stl', 'asm-fine.stl');
  ok(asmFine.readUInt32LE(80) === 2 * a.n && asmPlain.readUInt32LE(80) === 2 * stray(plain).n, `assembly STL: ${asmPlain.readUInt32LE(80)} → ${asmFine.readUInt32LE(80)} triangles; ` + (await status()));
  await pc(() => { const v = JSON.stringify({ ...JSON.parse(localStorage.getItem('partcraft.settings') || '{}'), chordTol: null }); localStorage.setItem('partcraft.settings', v); window.dispatchEvent(new StorageEvent('storage', { key: 'partcraft.settings', newValue: v })); });

  console.log('\n== 3. hover edge width');
  const boxText = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Block'), sk = S.newSketch(); S.addRect(sk, [-30, -20], [30, 20]);
    P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }).id, depth: 30 });
    return P.toJSON(part);
  });
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await open(boxText, 'Block.partcraft.json');
  await pc(() => { const v = window.partcraft.view; v.view('front'); v.fit(); }); await wait(900);
  const h0 = await hoverEdge(); await shot('3-hover-standard');
  ok(h0.count > 0, 'at Standard the edge under the pointer is drawn, ' + h0.count + ' px across');
  const s8 = await setSlider(8);
  const h8 = await hoverEdge(); await shot('3-hover-8');
  ok(s8 === '+8 px' && h8.count >= h0.count + 6 && h8.count <= h0.count + 10, `slider at 8 (${s8}): ${h0.count} → ${h8.count} px across`);
  await pc(() => window.partcraft.view.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, bubbles: true, clientX: 700, clientY: 450 })));
  await wait(800); await pc(() => { const v = window.partcraft.view; v.view('front'); v.fit(); v.camera.zoom *= 0.6; v.camera.updateProjectionMatrix(); v.render(); }); await wait(900);
  const z8 = await hoverEdge(); await shot('3-hover-8-zoomed-out');
  await page.mouse.click(z8.x, z8.y); await wait(500); await page.mouse.move(z8.x + 250, z8.y - 200); await wait(500); await shot('3-picked');
  const picked = await pc(() => ({ hover: !!window.partcraft.view.hover, hl: !!window.partcraft.view.hl, wide: window.partcraft.view.hl?.material?.customProgramCacheKey?.() === 'pc-wide-edge' }));
  ok(picked.hl && !picked.wide, 'the picked edge keeps its own look: ' + JSON.stringify(picked));
  await page.keyboard.press('Escape'); await wait(400);
  await page.reload({ waitUntil: 'networkidle' }); await ready(); await open(boxText, 'Block.partcraft.json');
  await pc(() => { const v = window.partcraft.view; v.view('front'); v.fit(); }); await wait(900);
  const after = await hoverEdge();
  ok(Math.abs(after.count - h8.count) <= 1 && (await pc(() => window.partcraft.view.hoverExtra)) === 8, 'after reload still 8: ' + after.count + ' px');
  ok(z8.count >= h0.count && z8.count <= h8.count + 1, 'zoomed out, the added pixels stay pixels: ' + z8.count);
  const s0 = await setSlider(0);
  const back = await hoverEdge();
  ok(s0 === 'Standard' && Math.abs(back.count - h0.count) <= 1, 'back at Standard: ' + back.count + ' px');

  const help = await pc(async () => { const t = await (await fetch('/assets/apps/partcraft/dev/help/help.js', { cache: 'no-store' })).text(); return t.includes('Chord tolerance of a mesh export') && t.includes('Edge under the pointer'); });
  ok(help, 'the help bundle tells of both');
  const errs = problems.filter((x) => !/429/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await shot('failed').catch(() => {}); }
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

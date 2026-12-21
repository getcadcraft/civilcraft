#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-quad-remesh.mjs: ModelCraft MW.1199, Quad remesh in the Mesh workspace, in the lab. A mesh ball is added and remeshed fine
 * (some tens of thousands of triangles), Quad remesh… is pressed, 800 typed, OK: the faces, the four-sided share, closed, volume,
 * the status line; one Ctrl+Z and Ctrl+Y; save and reopen; a second run with a ring of edges selected and Follow the selected edges.
 * Pictures of the new mesh with its edges are kept in tmp/mw1199 to be looked at. On the GPU workstation:
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1199 --lab --timeout 600 -- tools/modelcraft-test/browser-quad-remesh.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw1199');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok    ' : '  FAIL  ') + what + (detail ? ' (' + detail + ')' : '')); };

const browser = await launch({ webgl: true });
const errs = [];
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (/error|warn/.test(m.type()) && !/favicon|Failed to load resource|GL Driver|Service Worker registration|powerPreference|429|No available adapters/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.view && window.modelcraft.host, null, { timeout: 90000, polling: 250 });
  return { ctx, page };
}
const stats = (page) => page.evaluate(() => {
  const m = window.modelcraft.tools.tool.mesh, I = m.info(); let quads = 0, tris = 0, other = 0;
  for (let f = 0; f < m.nf; f++) { if (m.faceDead(f)) continue; const n = m.faceSize(f); if (n === 4) quads++; else if (n === 3) tris++; else other++; }
  return { faces: m.faceCount, quads, tris, other, closed: I.closed, vol: I.volume, steps: window.modelcraft.model.undoStack.length };
});
const msg = (page) => page.evaluate(() => document.querySelector('[data-msg]')?.textContent || '');
/** Remesh the mesh being edited at a size that gives some tens of thousands of triangles: a seventy-fifth of its size, finer if it is not. */
async function fineRemesh(page) {
  let div = 75;
  for (let k = 0; k < 3; k++) {
    const f0 = await page.evaluate(() => window.modelcraft.tools.tool.mesh.faceCount);
    const mm = await page.evaluate(() => { const b = window.modelcraft.tools.tool.mesh.bounds(); return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) * 1000; });   // the model's own length is metres
    await page.click('[data-cmd="mesh-remesh"]');
    await page.waitForSelector('#mc-ask-input');
    await page.fill('#mc-ask-input', (mm / div).toPrecision(4) + ' mm');
    await page.press('#mc-ask-input', 'Enter');
    await page.waitForFunction((n) => window.modelcraft.tools.tool.mesh.faceCount !== n, f0, { timeout: 60000, polling: 250 }).catch(() => {});
    await page.waitForTimeout(300);
    const f1 = await page.evaluate(() => window.modelcraft.tools.tool.mesh.faceCount);
    console.log(`  remesh at a ${div}th of ${mm.toPrecision(4)} mm: ${f1} triangles`);
    if (f1 >= 15000) return;
    div *= 1.6;
  }
}
/** The start card closed and the view zoomed on the mesh, for the picture. */
async function closeUp(page) {
  if (await page.locator('text=Start modeling').first().isVisible().catch(() => false)) await page.mouse.click(714, 177).catch(() => {});   // the card's X
  await page.mouse.move(776, 548);
  for (let k = 0; k < 3; k++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(150); }
  await page.waitForTimeout(500);
}
const step = async (name, fn) => { try { await fn(); } catch (e) { ok(false, name, String(e.message || e).split('\n')[0]); } };

const { ctx, page } = await open();
console.log('  machine: ' + await machine(page));
let before, saved;
await step('add and remesh a ball', async () => {
  await page.selectOption('[data-workspace]', 'mesh');
  await page.waitForTimeout(300);
  await page.click('[data-mesh-add="icosphere"]');
  await page.waitForTimeout(400);
  await fineRemesh(page);
  before = await stats(page);
  ok(before.faces >= 15000 && before.closed, `a mesh ball, remeshed fine: ${before.faces} triangles, closed`);
});
await step('quad remesh to 800', async () => {
  await page.click('[data-cmd="mesh-quadremesh"]');
  await page.waitForSelector('[data-dialog="quad-remesh"] #mc-quad-faces');
  const dflt = await page.inputValue('#mc-quad-faces');
  ok(['500', '1000', '2000', '5000', '10000'].includes(dflt), `the dialog offers a count to start with (${dflt})`);
  ok(await page.locator('#mc-quad-sharp').isDisabled() && await page.locator('#mc-quad-sel').isDisabled(), 'the two ticks are off: nothing sharp, nothing selected');
  const gl = (await page.locator('#mc-quad-guide option').allTextContents()).join('|');
  ok(/none/i.test(gl.split('|')[0]), 'the guide list starts with None', gl);
  await page.fill('#mc-quad-faces', '800');
  const t0 = Date.now();
  await page.click('[data-quad-apply]');
  await page.waitForFunction((n) => window.modelcraft.tools.tool.mesh.faceCount !== n, before.faces, { timeout: 90000, polling: 250 }).catch(async (e) => { console.log('  no change after 90 s; stats ' + JSON.stringify(await stats(page).catch((x) => String(x))) + '; status line: ' + await msg(page) + ' | busy card: ' + await page.locator('.shell-busy').count() + ' | dialog open: ' + await page.locator('[data-dialog="quad-remesh"]').count()); throw e; });
  const secs = (Date.now() - t0) / 1000;
  const a = await stats(page), say = await msg(page);
  ok(Math.abs(a.faces - 800) / 800 <= 0.1, `${a.faces} faces for 800 asked (${secs.toFixed(1)} s)`);
  ok(a.quads / a.faces >= 0.8 && a.other === 0, `${(100 * a.quads / a.faces).toFixed(1)}% four-sided, ${a.tris} three-sided`);
  ok(a.closed, 'closed');
  ok(Math.abs(a.vol / before.vol - 1) <= 0.03, `volume ${a.vol.toFixed(4)} against ${before.vol.toFixed(4)}`);
  ok(a.steps === before.steps + 1, 'one undo step');
  ok(new RegExp(`${a.faces}\\s+faces`).test(say) && /four-sided/.test(say) && /start again/.test(say), 'the status line names the count', say);
  await closeUp(page);
  await page.screenshot({ path: path.join(OUT, '1-quad-800.png') });
  saved = { stats: a };
});
await step('undo and redo', async () => {
  await page.locator('canvas.mc-over').first().hover();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(600);
  let s = await stats(page);
  ok(s.faces === before.faces, `Ctrl+Z brings the triangles back (${s.faces})`);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(600);
  s = await stats(page);
  ok(s.faces === saved.stats.faces && s.quads === saved.stats.quads, `Ctrl+Y brings the new faces (${s.faces})`);
});
await step('save and reopen', async () => {
  const text = await page.evaluate(() => window.modelcraft.fileText());
  const b = await open();
  await b.page.setInputFiles('[data-file-open]', { name: 'mw1199.modelcraft', mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
  await b.page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.mesh), null, { timeout: 60000, polling: 250 });
  const n = await b.page.evaluate(() => { const d = [...window.modelcraft.model.defs.values()].find((x) => x.mesh); let q = 0; for (let f = 0; f < d.mesh.nf; f++) if (!d.mesh.faceDead(f) && d.mesh.faceSize(f) === 4) q++; return { faces: d.mesh.faceCount, quads: q }; });
  ok(n.faces === saved.stats.faces && n.quads === saved.stats.quads, `saved and reopened: the same ${n.faces} faces`);
  await b.ctx.close();
});
await step('a ring of selected edges is followed', async () => {
  // a fresh ball, remeshed, with the edges of its equator selected before the command
  await page.click('[data-cmd="mesh-done"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const mc = window.modelcraft; mc.model.change('clear', (m) => { m.root.insts.clear(); m.root.edges.clear(); m.root.faces.clear(); m.purge(); }); mc.host.setSel([]); mc.host.changed(); });
  await page.selectOption('[data-workspace]', 'mesh');
  await page.waitForTimeout(300);
  await page.click('[data-mesh-add="icosphere"]');
  await page.waitForTimeout(400);
  await fineRemesh(page);
  const n = await page.evaluate(() => {
    const tl = window.modelcraft.tools.tool, m = tl.mesh, b = m.bounds(), zc = (b.min[2] + b.max[2]) / 2;
    tl.sel.setMode('edge'); tl.sel.clear();
    let cnt = 0;
    for (let h = 0; h < m.nh; h++) { if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a = m.hV[h], c = m.head(h); if (m.P[a * 3 + 2] <= zc && m.P[c * 3 + 2] > zc) { tl.sel.pickEdge(h, 'add'); cnt++; } }
    tl.selChanged();
    return cnt;
  });
  ok(n > 20, `a ring of ${n} edges selected`);
  await page.click('[data-cmd="mesh-quadremesh"]');
  await page.waitForSelector('[data-dialog="quad-remesh"] #mc-quad-faces');
  ok(await page.isChecked('#mc-quad-sel') && !(await page.locator('#mc-quad-sel').isDisabled()), 'Follow the selected edges is ticked and on');
  const f0 = (await stats(page)).faces;
  await page.fill('#mc-quad-faces', '800');
  await page.click('[data-quad-apply]');
  await page.waitForFunction((x) => window.modelcraft.tools.tool.mesh.faceCount !== x, f0, { timeout: 90000, polling: 250 }).catch(async () => { console.log('  no change after 90 s; status line: ' + await msg(page)); });
  const a = await stats(page);
  console.log('  status line: ' + await msg(page));
  ok(Math.abs(a.faces - 800) / 800 <= 0.1 && a.closed, `with the ring followed: ${a.faces} faces, closed, ${(100 * a.quads / a.faces).toFixed(1)}% four-sided`);
  // rows along the ring: the share of edges near the equator that lie level
  const lvl = await page.evaluate(() => {
    const m = window.modelcraft.tools.tool.mesh, b = m.bounds(), zc = (b.min[2] + b.max[2]) / 2, r = (b.max[2] - b.min[2]) / 2; let near = 0, level = 0;
    for (let h = 0; h < m.nh; h++) { if (m.heDead(h) || m.edgeOf(h) !== h) continue; const a2 = m.hV[h], c = m.head(h), za = m.P[a2 * 3 + 2], zb = m.P[c * 3 + 2]; if (Math.abs((za + zb) / 2 - zc) < 0.06 * r) { near++; if (Math.abs(za - zb) < 0.02 * r) level++; } }
    return { near, level };
  });
  console.log(`  rows along the ring: ${lvl.level} of ${lvl.near} edges at the equator lie level (looked at in the picture too)`);
  ok(lvl.near > 10, 'there are edges at the equator');
  await closeUp(page);
  await page.screenshot({ path: path.join(OUT, '2-quad-ring.png') });
});
ok(errs.length === 0, 'no page errors', errs.slice(0, 5).join(' | '));
await ctx.close();
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

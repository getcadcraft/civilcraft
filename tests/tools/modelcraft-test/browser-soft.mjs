#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-soft.mjs — soft shapes (dev/soft/) in a real page at /lab/modelcraft: add from the context menu, a second ball 1.5
 * radii away with blend 0.3 (one skin with a waist), drag one with the mouse with 20 shapes (frame times), a carving capsule,
 * save and reopen, a modifier, Convert to mesh, STL export (closed).
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw982 --lab --timeout 280 -- tools/modelcraft-test/browser-soft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/soft');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m + (d ? ' (' + d + ')' : '')); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const problems = [];
const browser = await launch({ webgl: true });   // (the formula part is at the end)
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, locale: 'en-US', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  let jobAsked = 0;
  ctx.on('request', (r) => { if (r.url().includes('/soft/soft-job.js')) jobAsked++; });
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) console.log('  http ' + r.status() + ' ' + r.url()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.view);
  console.log(await machine(page));
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });

  /** The soft object's facts from its shown mesh. */
  const facts = () => page.evaluate(() => {
    const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.mesh);
    if (!d) return null;
    const m = d.shown, I = m.info(), b = m.bounds(), at = Array.from({ length: m.nv }, (_, i) => i), vs = [];
    const find = (i) => { while (at[i] !== i) i = at[i] = at[at[i]]; return i; };
    for (let f = 0; f < m.nf; f++) { m.faceVerts(f, vs); for (const v of vs) at[find(v)] = find(vs[0]); }
    return { id: d.id, soft: d.soft, closed: I.closed, faces: I.faces, volume: Math.abs(I.volume), min: b?.min, max: b?.max, pieces: new Set(at.map((_, i) => find(i))).size, tool: mc.tools.name };
  });
  const screen = (p) => page.evaluate((p) => {
    const mc = window.modelcraft, d = [...mc.model.defs.values()].find((x) => x.soft), m = mc.model.root.insts.values().next().value.m;
    void d;
    const w = [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);
    const s = mc.cam.project(w), r = document.querySelector('[data-gl]').getBoundingClientRect();
    return [r.left + s[0], r.top + s[1]];
  }, p);
  const type = async (sel, value) => { await page.locator(sel).fill(value); await page.locator(sel).press('Enter'); await page.waitForTimeout(150); };
  const frame = () => page.evaluate(() => { const mc = window.modelcraft, i = [...mc.model.root.insts.values()][0]; mc.cam.standard('front', null); mc.cam.persp = false; mc.cam.standard('front', { min: [i.m[12] - 3, i.m[13] - 3, i.m[14] - 1], max: [i.m[12] + 5, i.m[13] + 3, i.m[14] + 3] }); mc.view.invalidate(); });

  // ---- add from the context menu ----
  const box = await page.locator('[data-gl]').first().boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.3, { button: 'right' });
  await page.click('[data-ctx="soft-new"]');
  await page.waitForSelector('[data-soft]');
  let s = await facts();
  ok(!!s?.soft && s.closed && s.tool === 'softedit', 'Add soft shapes from the context menu: a ball, its panel, the tool on', s && s.faces + ' faces');

  // ---- two balls, 1.5 radii apart, blend 0.3 ----
  await type('#mc-soft-r', '1 m');
  await type('#mc-soft-p-x', '0 m'); await type('#mc-soft-p-z', '1 m');
  await page.click('[data-soft-add="ball"]');
  await page.waitForTimeout(200);
  await type('#mc-soft-blend', '0.3 m');
  s = await facts();
  const [a, b] = s.soft.shapes;
  ok(Math.abs(b.p[0] - a.p[0] - 1.5) < 1e-9 && s.soft.blend === 0.3 && a.r === 1 && b.r === 1, 'two balls 1.5 radii apart, blend 0.3');
  ok(s.closed && s.pieces === 1 && s.max[0] - s.min[0] > 3.45, 'one closed skin over both', 'width ' + (s.max[0] - s.min[0]).toFixed(3));
  await frame(); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, '1-peanut.png') });

  // ---- drag the second ball by its skin ----
  const from = await screen([b.p[0] + 0.6, b.p[1], b.p[2] + 0.3]);
  const before = s.max[0];
  await page.mouse.move(from[0], from[1]); await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(from[0] + i * 8, from[1]);
  await page.mouse.up(); await page.waitForTimeout(300);
  s = await facts();
  ok(s.soft.shapes[1].p[0] > b.p[0] + 0.1 && s.max[0] > before + 0.1 && s.closed, 'dragging the skin moves that ball and the skin follows', 'x ' + b.p[0] + ' → ' + s.soft.shapes[1].p[0].toFixed(3));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  s = await facts();
  ok(Math.abs(s.soft.shapes[1].p[0] - b.p[0]) < 1e-9, 'one undo step puts it back');

  // ---- 20 shapes, frame times while dragging ----
  for (let i = 0; i < 18; i++) await page.click('[data-soft-add="' + ['ball', 'capsule', 'box'][i % 3] + '"]');
  await page.waitForTimeout(400);
  s = await facts();
  ok(s.soft.shapes.length === 20 && s.closed, '20 shapes, closed', s.faces + ' faces');
  await page.evaluate(() => { const mc = window.modelcraft, i = [...mc.model.root.insts.values()][0], d = [...mc.model.defs.values()].find((x) => x.soft); const bb = d.shown.bounds(); mc.cam.persp = false; mc.cam.standard('front', { min: [bb.min[0] + i.m[12], bb.min[1] + i.m[13], bb.min[2] + i.m[14] - 0.5], max: [bb.max[0] + i.m[12], bb.max[1] + i.m[13], bb.max[2] + i.m[14] + 1] }); mc.view.invalidate(); });
  if (!(await page.evaluate(() => window.modelcraft.tools.name === 'softedit'))) await page.click('[data-soft-edit]');
  await page.waitForTimeout(600);
  const first = s.soft.shapes[0];
  const h = await screen(first.p);
  await page.evaluate(() => { window.__dt = []; window.__run = true; let last = performance.now(); const tick = (now) => { window.__dt.push(now - last); last = now; if (window.__run) requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await page.mouse.move(h[0], h[1]); await page.mouse.down();
  const t0 = Date.now();
  for (let i = 1; i <= 40; i++) { await page.mouse.move(h[0], h[1] - i * 2); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); }
  const perMove = (Date.now() - t0) / 40;
  const dt = await page.evaluate(() => { window.__run = false; return window.__dt.slice(2); });
  const ms = await page.locator('[data-soft-ms]').textContent();
  await page.screenshot({ path: path.join(OUT, '2-dragging-20.png') });
  await page.mouse.up(); await page.waitForTimeout(500);
  s = await facts();
  const sorted = dt.slice().sort((x, y) => x - y), med = sorted[sorted.length >> 1], p95 = sorted[Math.floor(sorted.length * 0.95)];
  ok(s.soft.shapes[0].p[2] > first.p[2] + 0.05, 'a shape of the 20 dragged by its handle', 'z ' + first.p[2] + ' → ' + s.soft.shapes[0].p[2].toFixed(3));
  ok(med < 50, 'interactive with 20 shapes: frame time', 'median ' + med.toFixed(1) + ' ms, 95% ' + p95.toFixed(1) + ' ms, ' + perMove.toFixed(0) + ' ms per mouse step with two frames; panel: ' + ms);

  // ---- a carving capsule ----
  await page.evaluate(() => { window.modelcraft.setWorkspace('model'); });
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');   // the drag and three shapes
  for (let i = 0; i < 25; i++) { if ((await facts()).soft?.shapes.length <= 2) break; await page.keyboard.press('Control+z'); await page.waitForTimeout(60); }
  await page.waitForTimeout(400);
  s = await facts();
  ok(s.soft?.shapes.length === 2, 'undone back to the two balls');
  const whole = s.volume;
  await page.waitForSelector('[data-soft-add="capsule"]');
  await page.click('[data-soft-add="capsule"]'); await page.waitForTimeout(200);
  await page.selectOption('#mc-soft-op', 'carve'); await page.waitForTimeout(200);
  await type('#mc-soft-r', '0.3 m');
  await type('#mc-soft-p-x', '-1.5 m'); await type('#mc-soft-p-y', '0 m'); await type('#mc-soft-p-z', '2 m');
  await type('#mc-soft-q-x', '3 m'); await type('#mc-soft-q-y', '0 m'); await type('#mc-soft-q-z', '2 m');
  s = await facts();
  ok(s.closed && s.pieces === 1 && s.volume < whole - 0.2 && s.max[2] < 2.01, 'the carving capsule makes a groove', 'volume ' + whole.toFixed(2) + ' → ' + s.volume.toFixed(2));
  await page.evaluate(() => { const mc = window.modelcraft; mc.cam.persp = true; mc.cam.standard('iso', { min: [-1.5, -1.5, 0], max: [3, 1.5, 2.5] }); mc.view.invalidate(); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, '3-groove.png') });

  // ---- finer than the page makes at once: the worker ----
  const at64 = s.faces;
  await type('#mc-soft-fineness', '160');
  await page.waitForTimeout(2500);
  const fine = await facts();
  ok(fine.faces > at64 * 4 && fine.closed && jobAsked > 0, 'fineness 160 is made in the background worker', at64 + ' → ' + fine.faces + ' faces, worker script requests ' + jobAsked);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  s = await facts();

  // ---- leave the tool, double-click opens it again ----
  await page.evaluate(() => window.modelcraft.tools.set('select'));
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([]); mc.cam.persp = false; mc.cam.standard('front', { min: [-1.5, -1.5, 0], max: [3, 1.5, 2.5] }); mc.view.invalidate(); });
  await page.waitForTimeout(500);
  const mid = await screen([0, 0, 0.8]);
  await page.mouse.dblclick(mid[0], mid[1]); await page.waitForTimeout(500);
  ok((await facts()).tool === 'softedit' && await page.locator('[data-soft]').count() === 1, 'a double-click on the skin reopens the tool and its panel');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await facts()).tool === 'select', 'Esc leaves it');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-soft]');
  await page.screenshot({ path: path.join(OUT, '3b-panel.png') });

  // ---- save, reopen ----
  const carved = s;
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'soft.modelcraft');
  await dl.saveAs(file);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.view);
  await page.setInputFiles('[data-file-open]', file);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.soft), null, { timeout: 30000 });
  s = await facts();
  ok(s.soft.shapes.length === 3 && s.soft.shapes[2].op === 'carve' && s.faces === carved.faces && s.closed, 'saved and reopened: still editable soft shapes, the same skin', s.faces + ' faces');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  await page.waitForSelector('[data-soft]');

  // ---- the modifier stack ----
  await page.evaluate(() => { const d = document.querySelector('.mc-mods:not(.mc-soft)'); d?.scrollIntoView(); });
  const adder = page.locator('[data-mod-add]');
  if (await adder.count()) {
    await adder.first().selectOption('array'); await page.waitForTimeout(400);
    const two = await facts();
    ok(two.faces === carved.faces * 3 && !!two.soft, 'the modifier stack takes it (Array of 3)', two.faces + ' faces');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  } else ok(false, 'the Modifiers section is shown');

  // ---- Convert to mesh, Solid, STL ----
  await page.getByRole('button', { name: 'Convert to mesh', exact: true }).first().click();
  await page.waitForTimeout(500);
  s = await facts();
  ok(!s.soft && s.closed && s.faces === carved.faces, 'Convert to mesh: a closed mesh', s.faces + ' faces');
  const info = await page.evaluate(() => document.body.innerText.match(/Solid[\s:]*\n?\s*(Yes|No)/i)?.[1]);
  ok(/yes/i.test(info || ''), 'Entity info says Solid: Yes', String(info));
  await page.screenshot({ path: path.join(OUT, '4-mesh.png') });
  const [stl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.querySelector('[data-export="stl"]').click()).then(async () => { const go = page.locator('dialog[open] button[data-go], dialog[open] button.btn-magenta'); await page.waitForTimeout(800); if (await go.count()) await go.first().click(); })]);
  const sf = path.join(OUT, 'soft.stl');
  await stl.saveAs(sf);
  const buf = fs.readFileSync(sf), n = buf.length >= 84 ? buf.readUInt32LE(80) : 0;
  const edges = new Map();
  if (84 + n * 50 === buf.length) {
    for (let i = 0; i < n; i++) {
      const v = [0, 1, 2].map((k) => buf.subarray(84 + i * 50 + 12 + k * 12, 84 + i * 50 + 24 + k * 12).toString('hex'));
      for (let k = 0; k < 3; k++) { const x = v[k], y = v[(k + 1) % 3]; edges.set(x + y, (edges.get(x + y) || 0) + 1); }
    }
  }
  const unpaired = [...edges].filter(([k, c]) => c !== 1 || edges.get(k.slice(24) + k.slice(0, 24)) !== 1).length;
  ok(n > 500 && edges.size === n * 3 && unpaired === 0, 'the STL is closed, every edge shared by two triangles', n + ' triangles, ' + unpaired + ' bad edges');

  // ---- the Mesh panel's button, and a double-click reopens the tool ----
  await page.evaluate(() => { window.modelcraft.host.setSel([]); window.modelcraft.setWorkspace('mesh'); });
  await page.waitForTimeout(500);
  if (await page.locator('[data-mesh-soft]').count()) {
    await page.locator('[data-mesh-soft]').click(); await page.waitForTimeout(500);
    ok(await page.evaluate(() => window.modelcraft.workspace === 'model' && window.modelcraft.tools.name === 'softedit'), 'the Mesh panel button adds soft shapes too');
  } else ok(false, 'the Mesh panel add list');

  // ---- the help topic ----
  await page.evaluate(() => { window.modelcraft.setWorkspace('model'); });
  await page.keyboard.press('Escape');
  await page.keyboard.press('F1');
  await page.waitForSelector('.help-panel .help-search', { timeout: 15000 });
  await page.fill('.help-panel .help-search', 'soft shapes');
  await page.locator('.help-panel .help-search').dispatchEvent('input');
  await page.click('.help-panel a.help-topic-link[href$="/soft-shapes"]');
  await page.waitForSelector('.help-panel .help-topic');
  const text = await page.locator('.help-panel .help-topic').innerText();
  ok(/Add soft shapes/.test(text) && /Blend radius/.test(text) && !/\{\{/.test(text), 'the Soft shapes help topic is found and reads with the app words');
  await page.screenshot({ path: path.join(OUT, '5-help.png') });

  // ---- a formula shape: add, move its slider, blend with a ball, carve, save and reopen ----
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.view);
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  const b2 = await page.locator('[data-gl]').first().boundingBox();
  await page.mouse.click(b2.x + b2.width * 0.75, b2.y + b2.height * 0.3, { button: 'right' });
  await page.click('[data-ctx="soft-new"]');
  await page.waitForSelector('[data-soft]');
  await type('#mc-soft-r', '1 m'); await type('#mc-soft-p-x', '0 m'); await type('#mc-soft-p-z', '1 m'); await type('#mc-soft-blend', '0.2 m');
  const ball = (await facts()).volume;
  await page.click('[data-soft-add="formula"]'); await page.waitForSelector('[data-soft-formula]');
  let q = await facts();
  ok(q.soft.shapes.length === 2 && q.soft.shapes[1].type === 'formula' && q.closed && q.pieces === 1 && q.volume > ball, 'a formula shape beside the ball, blended into one closed skin', q.volume.toFixed(2));
  ok(await page.locator('[data-soft-slider="r"]').count() === 1 && /cells about/.test(await page.locator('[data-soft-cell]').textContent()), 'its parameter has a slider and the panel says the cell size');
  const before2 = q.volume;
  await page.locator('[data-soft-slider="r"]').evaluate((i) => { i.value = String(Number(i.max) * 0.5); i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await page.waitForTimeout(500); q = await facts();
  ok(q.volume !== before2 && q.closed, 'moving the slider changes the skin', before2.toFixed(2) + ' → ' + q.volume.toFixed(2));
  await page.locator('[data-soft-expr]').fill('length(x, y, z) - r + 0.05 * sin(x*freq)'); await page.locator('[data-soft-expr]').blur();
  await page.waitForTimeout(500);
  ok(await page.locator('[data-soft-slider="freq"]').count() === 1, 'a new name in the formula gets its own slider');
  await page.locator('[data-soft-expr]').fill('length(x,y,z) - '); await page.locator('[data-soft-expr]').blur();
  await page.waitForTimeout(500);
  const errText = await page.locator('[data-soft-formula-error]').textContent().catch(() => '');
  ok(/Character \d+/.test(errText || ''), 'a formula that cannot be read says where', errText);
  await page.screenshot({ path: path.join(OUT, '6-formula-error.png') });
  await page.selectOption('[data-soft-ready]', 'gyroid'); await page.waitForTimeout(900);
  q = await facts();
  ok(q.closed && /sin\(x\*k\)/.test(q.soft.shapes[1].expr), 'the gyroid starter meshes closed', q.faces + ' faces');
  await page.evaluate(() => { const mc = window.modelcraft; const d = [...mc.model.defs.values()].find((x) => x.soft), i = [...mc.model.root.insts.values()][0], bb = d.shown.bounds(); mc.cam.persp = true; mc.cam.standard('iso', { min: [bb.min[0] + i.m[12], bb.min[1] + i.m[13], bb.min[2] + i.m[14]], max: [bb.max[0] + i.m[12], bb.max[1] + i.m[13], bb.max[2] + i.m[14]] }); mc.view.invalidate(); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, '7-gyroid.png') });
  await page.selectOption('#mc-soft-op', 'carve'); await page.waitForTimeout(900);
  q = await facts();
  ok(q.closed && q.volume < ball && q.volume > 0, 'carving the ball with it', ball.toFixed(2) + ' → ' + q.volume.toFixed(2));
  await page.screenshot({ path: path.join(OUT, '8-gyroid-carve.png') });
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);
  const f2 = path.join(OUT, 'formula.modelcraft');
  await dl2.saveAs(f2);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.view);
  await page.setInputFiles('[data-file-open]', f2);
  await page.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.soft), null, { timeout: 30000 });
  const r2 = await facts();
  ok(r2.soft.shapes[1].type === 'formula' && r2.soft.shapes[1].op === 'carve' && r2.faces === q.faces, 'saved and reopened: the formula is still there, the same skin', r2.faces + ' faces');
} catch (e) {
  fail++; console.log('  FAIL ' + e.stack);
} finally {
  await browser.close();
}
console.log(problems.slice(0, 8).join('\n'));
console.log(`\n${pass} passed, ${fail} failed, ${problems.length} page problems`);
process.exit(fail ? 1 : 0);

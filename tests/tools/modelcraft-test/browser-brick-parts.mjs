#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-brick-parts.mjs: MW.906, the brick building pieces of the Shapes shelf at /lab/modelcraft. Brick arch: placed by drag,
 * Insert and click; the bricks per ring in the panel; rise, legs and rings; the Opening piece subtracted from a wall with the solid
 * tools; many small bricks on a wide span; Recently used and the sizes kept.
 * MW.907, brick capping: the counts, placed on top of a wall box, length 10 under 2 s, the other sizes, Recently used.
 *   tools/gpu-remote/run.sh --session mw906 --lab -- tools/modelcraft-test/browser-brick-parts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw906');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  const open = async () => {
    const page = await ctx.newPage();
    const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
    page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
    await page.selectOption('[data-units]', 'm');
    return page;
  };
  let page = await open();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const items = () => ev(() => { const mc = window.modelcraft, m = mc.model, c = m.context([]); return [...c.def.insts.values()].map((i) => { const d = m.def(i.def), bb = m.bbox(d, i.m); return { shape: d.shape, name: d.name, min: bb.min, size: bb.max.map((v, k) => v - bb.min[k]), faces: d.mesh?.faceCount }; }); });
  const field = (k) => `[data-sh-size="${k}"]`;
  const set = async (k, v) => { await page.fill(field(k), v); await page.press(field(k), 'Enter'); await frame(); };
  const choose = async (k, label) => { await page.selectOption(field(k), { label }); await frame(); };
  const note = () => ev(() => document.querySelector('[data-sh-brick]')?.textContent || '');
  const warns = () => ev(() => [...document.querySelectorAll('[data-sh-brick-warn]')].map((e) => e.textContent.trim()));
  const overBox = () => ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const look = async (dir = [-0.35, -1, 0.3]) => { await ev((d) => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), d); mc.host.changed(); }, dir); await frame(); };
  const clear = () => ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.setSel([]); mc.host.changed(); });
  const openShelf = async () => {
    const btn = page.locator('[data-tool="shapes"]:visible, [data-cmd="draw.shapes"]:visible').first();
    if (await btn.count()) await btn.click(); else await ev(() => window.modelcraft.tools.set('shapes'));
    await page.waitForSelector('[data-sh-panel]');
  };
  const pickArch = async () => { await openShelf(); await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="brickArch"]'); };

  // 1. drag into the view, Insert, click
  await openShelf();
  await page.click('[data-sh-group="building"]');
  const tile = page.locator('[data-sh-shape="brickArch"]');
  ok(await tile.count() === 1 && /Brick arch/.test(await tile.textContent()), 'the shelf has Brick arch under Building pieces');
  await tile.scrollIntoViewIfNeeded();
  const t = await tile.boundingBox(); let b = await overBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.w * 0.6, b.y + b.h * 0.6, { steps: 12 }); await page.mouse.up(); await frame(); await frame();
  let d = await items();
  ok(d.length === 1 && d[0].shape?.id === 'brickArch', 'dragged into the view: one brick arch', JSON.stringify(d.map((q) => q.shape?.id)));
  ok(Math.abs(d[0].size[0] - (2 * 0.94)) < 0.01 && Math.abs(d[0].size[1] - 0.1025) < 1e-6, 'two rings on a 1 m span: 1.88 m wide, 102.5 mm deep', JSON.stringify(d[0].size));
  ok(/Ring 1: 25 bricks; ring 2: 35 bricks\. 60 in all\./.test(await note()), 'the panel gives the bricks of each ring', await note());
  ok((await warns()).length === 0, 'no warning at the start sizes');
  ok(await page.inputValue(field('rise')) === '100 %' && await page.inputValue(field('joint')) === '10 mm' || (await page.inputValue(field('joint'))).length > 0, 'the sizes show', (await ev(() => [...document.querySelectorAll('[data-sh-size]')].map((e) => e.dataset.shSize + '=' + e.value).join(' '))));
  await page.locator('[data-sh-brick]').scrollIntoViewIfNeeded(); await look(); await shot('1-arch');
  await look([0, -1, 0]); await shot('1b-front');
  await clear(); await pickArch();
  await page.click('[data-sh-insert]'); await frame();
  ok((await items()).length === 1, 'Insert in the middle of the view places one');
  await clear(); await pickArch();
  b = await overBox();
  await page.mouse.click(b.x + b.w * 0.45, b.y + b.h * 0.65); await frame();
  ok((await items()).length === 1, 'a click on the ground places one');

  // 2. rings, rise, legs: the placed arch follows
  await set('rings', '1'); d = await items();
  ok(/Ring 1: 25 bricks\. 25 in all\./.test(await note()) && d.length === 1 && d[0].shape.sizes.rings === 1, 'one ring', await note());
  await set('rings', '3'); d = await items();
  ok(/ring 3: \d+ bricks\./.test(await note()) && d[0].shape.sizes.rings === 3, 'three rings', await note());
  await look([0, -1, 0]); await shot('2-three-rings');
  await set('rise', '50 %'); await set('legs', '0.6'); d = await items();
  ok(d[0].shape.sizes.rise === 0.5 && d[0].shape.sizes.legs === 0.6 && Math.abs(d[0].min[2]) < 1e-6, 'segmental arch on straight legs, standing on the ground', JSON.stringify([d[0].min, d[0].size]));
  await look(); await shot('3-segmental-legs');
  await set('brickl', '0.9'); await set('span', '0.3');
  ok((await warns()).length === 1, 'long bricks on a short span: a warning, still built', (await warns()).join());

  // 3. many small bricks on a wide span
  await clear(); await openShelf(); await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="arch"]'); await pickArch();
  await set('span', '5'); await set('brickt', '0.02'); await set('rings', '3');
  const t0 = await ev(() => performance.now());
  await page.click('[data-sh-insert]'); await frame();
  const took = (await ev(() => performance.now())) - t0;
  d = await items();
  ok(d.length === 1 && took < 2000, 'span 5 with 20 mm bricks, 3 rings: placed within 2 s', Math.round(took) + ' ms, ' + d[0]?.faces + ' faces');
  ok(/fewer, wider bricks/.test(await note()), 'the note says the rings were capped', await note());
  await look(); await shot('4-many');

  // 4. sizes kept when the panel is reopened; Recently used
  await ev(() => window.modelcraft.tools.set('select')); await frame();
  await openShelf();
  ok(await page.inputValue(field('span')) === '5 m', 'reopened panel keeps the sizes', await page.inputValue(field('span')));
  await page.click('[data-sh-group="recent"]');
  ok(await page.locator('[data-sh-tiles] [data-sh-shape="brickArch"]').count() === 1, 'listed under Recently used');

  // 5. the Opening piece, taken from a wall with the solid tools
  await clear(); await openShelf(); await page.click('[data-sh-group="basic"]'); await page.click('[data-sh-shape="box"]');
  await set('width', '1.6'); await set('depth', '0.1025'); await set('height', '1.2');
  await page.click('[data-sh-insert]'); await frame();
  await pickArch(); await set('span', '1'); await set('brickt', '0.065'); await set('brickl', '0.215'); await set('rings', '2'); await set('rise', '100 %'); await set('legs', '0');
  await choose('piece', 'Opening');
  ok(await note() === '', 'the Opening piece has no brick count');
  await page.click('[data-sh-insert]'); await frame();
  // both at the same point
  await ev(() => { const mc = window.modelcraft; mc.model.change('at origin', () => { for (const i of mc.model.context([]).def.insts.values()) i.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }); mc.tools.set('select'); mc.host.setSel([]); mc.host.changed(); });
  d = await items();
  ok(d.length === 2 && d[1].shape.sizes.piece === 1 && Math.abs(d[0].size[1] - 0.1025) < 1e-6 && Math.abs(d[1].size[1] - 0.1045) < 1e-6 && Math.abs(d[1].size[2] - 0.5) < 1e-6, 'a wall box and the Opening piece at the same point', JSON.stringify(d.map((q) => q.size)));
  await look([0, -1, 0.001]);
  const at = async (p) => { const s = await ev((p) => window.modelcraft.cam.project(p, window.modelcraft.cam.viewProj()), p); const o = await overBox(); return { x: o.x + s[0], y: o.y + s[1] }; };
  await page.click('[data-solid-menu] summary'); await page.click('[data-solid-menu] [data-act="solid-subtract"]'); await frame();
  let c = await at([0.05, -0.0523, 0.2]); await page.mouse.click(c.x, c.y); await frame();
  c = await at([0.65, -0.05125, 0.9]); await page.mouse.click(c.x, c.y);
  await page.waitForFunction(() => /Subtracted/.test(document.querySelector('[data-msg]').textContent), null, { timeout: 30000 }).catch(() => {});
  ok(/Subtracted/.test(await page.textContent('[data-msg]')), 'Solids, Subtract: the opening taken from the wall', await page.textContent('[data-msg]'));
  d = await items();
  ok(d.length === 1, 'one wall with a hole is left', JSON.stringify(d.map((q) => [q.name, q.size])));
  const hole = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const PM = await import(Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/print-mc.js'))?.[1] || '/assets/apps/modelcraft/dev/print-mc.js');
    const tris = PM.printTriangles(window.modelcraft.model, { path: [], sel: [] }).tris;   // millimetres
    let vol = 0; const radii = [];
    for (const { p: [a, b, c] } of tris) {
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (const q of [a, b, c]) { const r = Math.hypot(q[0], q[2]); if (r < 600) radii.push(r); }
    }
    return { vol: vol / 1e9, n: radii.length, lo: Math.min(...radii), hi: Math.max(...radii) };
  });
  // the opening as the facets draw it is a hair under a true half disc
  const want = 1.6 * 1.2 * 0.1025 - (Math.PI * 0.25 / 2) * 0.1025;
  ok(Math.abs(hole.vol / want - 1) < 0.001, 'the wall lost the half disc: ' + hole.vol.toFixed(5) + ' m3, expected ' + want.toFixed(5));
  ok(hole.n > 20 && Math.abs(hole.lo - 500) < 0.01 && Math.abs(hole.hi - 500) < 0.01, 'the hole edge is on the 500 mm underside radius', JSON.stringify(hole));
  await ev(() => window.modelcraft.host.setSel([])); await look(); await shot('5-wall-hole');
  await pickArch(); await choose('piece', 'Arch'); await page.click('[data-sh-insert]'); await frame();
  await ev(() => { const mc = window.modelcraft, all = [...mc.model.context([]).def.insts.values()]; mc.model.change('at origin', () => { all.at(-1).m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }); mc.tools.set('select'); mc.host.setSel([]); mc.host.changed(); });
  await look([0, -1, 0.001]); await shot('6-arch-over-hole');
  await look(); await shot('7-arch-over-hole-angle');

  // 6. MW.907: the brick capping
  await clear(); await openShelf(); await page.click('[data-sh-group="basic"]'); await page.click('[data-sh-shape="box"]');
  await set('width', '2'); await set('depth', '0.215'); await set('height', '1');
  await page.click('[data-sh-insert]'); await frame();
  await ev(() => { const mc = window.modelcraft; mc.model.change('at origin', () => { for (const i of mc.model.context([]).def.insts.values()) i.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }); mc.host.setSel([]); mc.host.changed(); });
  await openShelf(); await page.click('[data-sh-group="building"]');
  const cap = page.locator('[data-sh-shape="brickCap"]');
  ok(await cap.count() === 1 && /Brick capping/.test(await cap.textContent()), 'the shelf has Brick capping under Building pieces');
  await cap.click();
  const capNote = () => ev(() => document.querySelector('[data-sh-cap]')?.textContent || '');
  ok(/2 courses of 9 and 10 bricks, 27 on edge; height .*\. 4 bricks are cut at the ends\./.test(await capNote()), 'the panel counts the bricks and the cut ones', await capNote());
  console.log('  sizes: ' + await ev(() => [...document.querySelectorAll('[data-sh-size]')].map((e) => e.dataset.shSize + '=' + e.value).join(' | ')));
  await page.locator('[data-sh-cap]').scrollIntoViewIfNeeded();
  await look([0, -0.0001, 1]);
  c = await at([0, 0, 1]); await page.mouse.click(c.x, c.y); await frame();
  d = await items();
  ok(d.length === 2 && d[1].shape?.id === 'brickCap', 'a click on the top of the wall places it', JSON.stringify(d.map((q) => q.shape?.id)));
  const off = d.length === 2 ? [0, 1, 2].map((k) => d[1].min[k] - [-1, -0.1075, 1][k]) : [];
  ok(d.length === 2 && Math.abs(off[2]) < 1e-6 && Math.abs(off[0]) < 0.006 && Math.abs(off[1]) < 0.006, 'on top of the wall, at the point clicked (off in m)', JSON.stringify(off));
  ok(Math.abs(d[1].size[0] - 2) < 1e-6 && Math.abs(d[1].size[1] - 0.215) < 1e-6 && Math.abs(d[1].size[2] - 0.2525) < 1e-6, '2 m x 215 mm x 252.5 mm', JSON.stringify(d[1]?.size));
  await ev(() => window.modelcraft.host.setSel([])); await look(); await shot('8-capping-on-wall');
  await look([0, -1, 0]); await shot('9-capping-front');
  await clear(); await openShelf(); await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="brickCap"]');
  await set('length', '10');
  const t1 = await ev(() => performance.now());
  await page.click('[data-sh-insert]'); await frame();
  const took10 = (await ev(() => performance.now())) - t1;
  d = await items();
  ok(d.length === 1 && took10 < 2000 && Math.abs(d[0].size[0] - 10) < 1e-6, 'length 10 placed within 2 s', Math.round(took10) + ' ms, ' + d[0]?.faces + ' faces');
  await set('length', '2'); await set('wall', '0.33'); await set('courses', '0'); d = await items();
  ok(d[0].shape.sizes.courses === 0 && Math.abs(d[0].size[1] - 0.33) < 1e-6 && Math.abs(d[0].size[2] - 0.1025) < 1e-6, 'only bricks on edge on a 330 mm wall', await capNote());
  ok(/^27 bricks on edge; height 102\.5 mm\./.test(await capNote()), 'the note with only bricks on edge', await capNote());
  await look([-0.6, -0.5, 0.8]); await shot('10-edge-only-wide');
  await set('courses', '3'); await choose('edge', 'No'); d = await items();
  ok(/3 courses of /.test(await capNote()) && !/on edge/.test(await capNote()) && Math.abs(d[0].size[2] - 0.215) < 1e-6, 'three lengthwise courses, no bricks on edge', await capNote());
  await look(); await shot('11-three-courses');
  await set('wall', '0.1'); d = await items();
  ok(Math.abs(d[0].size[1] - 0.1) < 1e-6, 'a wall thinner than a brick', JSON.stringify(d[0].size));
  await ev(() => window.modelcraft.tools.set('select')); await frame(); await openShelf(); await page.click('[data-sh-group="recent"]');
  ok(await page.locator('[data-sh-tiles] [data-sh-shape="brickCap"]').count() === 1, 'listed under Recently used');
  ok(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  await browser.close();
}
console.log(`browser-brick-parts: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

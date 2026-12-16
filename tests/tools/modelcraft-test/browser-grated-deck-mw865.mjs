#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-grated-deck-mw865.mjs: MW.865, the Grated deck of the Shapes shelf at /lab/modelcraft: drag it into the view (railings on
 * three sides, a ladder opening), change bar and gap (the bar count follows), Check for 3D printing on both styles (one piece), a
 * 0.4 mm bar (the thin warning), save, reopen in a fresh page and change a size of the reopened deck.
 *   tools/gpu-remote/run.sh --session mw865 --lab -- tools/modelcraft-test/browser-grated-deck-mw865.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw865');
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
  const decks = () => ev(() => { const mc = window.modelcraft, m = mc.model, c = m.context([]); return [...c.def.insts.values()].map((i) => { const d = m.def(i.def), bb = m.bbox(d, i.m); return { shape: d.shape, size: bb.max.map((v, k) => v - bb.min[k]), faces: d.mesh?.faceCount }; }); });
  const field = (k) => `[data-sh-size="${k}"]`;
  const set = async (k, v) => { await page.fill(field(k), v); await page.press(field(k), 'Enter'); await frame(); };
  const choose = async (k, label) => { await page.selectOption(field(k), { label }); await frame(); };
  const note = () => ev(() => document.querySelector('[data-sh-deck]')?.textContent || '');
  const warns = () => ev(() => [...document.querySelectorAll('[data-sh-deck-thin]')].map((e) => e.textContent.trim()));
  const overBox = () => ev(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
  const look = async () => { await ev(() => { const mc = window.modelcraft; mc.cam.fit(mc.model.bbox(), [-0.62, -1, 0.75]); mc.host.changed(); }); await frame(); };
  const openShelf = async () => {
    const btn = page.locator('[data-tool="shapes"]:visible, [data-cmd="draw.shapes"]:visible').first();
    if (await btn.count()) await btn.click(); else { console.log('  (no visible Shapes button: tool set by code)'); await ev(() => window.modelcraft.tools.set('shapes')); }
    await page.waitForSelector('[data-sh-panel]');
  };

  // 1. drag the deck into the view
  await openShelf();
  await page.click('[data-sh-group="building"]');
  const tile = page.locator('[data-sh-shape="gratedDeck"]');
  ok(await tile.count() === 1 && /Grated deck/.test(await tile.textContent()), 'the shelf has Grated deck under Building pieces');
  await tile.scrollIntoViewIfNeeded();
  const t = await tile.boundingBox(); let b = await overBox();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2); await page.mouse.down();
  await page.mouse.move(b.x + b.w * 0.6, b.y + b.h * 0.6, { steps: 12 }); await page.mouse.up(); await frame(); await frame();
  let d = await decks();
  ok(d.length === 1 && d[0].shape?.id === 'gratedDeck', 'dragged into the view: one grated deck', String(d.length));
  const sz = d[0]?.shape.sizes || {};
  ok(sz.railfront === 1 && sz.railleft === 1 && sz.railright === 1 && sz.railback === 0 && sz.ladder === 1, 'railings on three sides and a ladder opening at the front', JSON.stringify(sz));
  ok(Math.abs(d[0].size[0] - 2) < 1e-9 && Math.abs(d[0].size[1] - 1) < 1e-9 && Math.abs(d[0].size[2] - 1.03) < 1e-9, '2 x 1 m, 1.03 m to the top of the rail', JSON.stringify(d[0].size));
  ok(/^Bars: 22\./.test(await note()), 'the panel says 22 bars', await note());
  ok((await warns()).length === 0, 'no thin warning at the start sizes');
  ok(await page.inputValue(field('minprint')) === '0.8 mm', 'smallest printable size reads 0.8 mm', await page.inputValue(field('minprint')));
  await look(); await shot('1-deck');

  // 2. bar and gap: the number of bars follows
  const faces0 = d[0].faces;
  await set('bar', '0.02');
  ok(/^Bars: 17\./.test(await note()), 'bar 20 mm: 17 bars', await note());
  d = await decks();
  ok(d.length === 1 && d[0].shape.sizes.bar === 0.02 && d[0].faces < faces0, 'the placed deck was rebuilt with fewer bars', faces0 + ' -> ' + d[0].faces + ' faces');
  await set('gap', '0.1');
  ok(/^Bars: 6\./.test(await note()), 'gap 100 mm: 6 bars', await note());
  await look(); await shot('2-wide-gap');
  await set('bar', '8 mm'); await set('gap', '30 mm');
  ok(/^Bars: 22\./.test(await note()), 'back to 8 mm and 30 mm: 22 bars', await note());

  // 3. both styles pass the print check as one piece
  const check = async (name) => {
    await ev(() => document.querySelector('[data-export="print3d"]').click());
    await page.waitForSelector('[data-print-ok]', { timeout: 90000 });
    const r = await ev(() => { const v = document.querySelector('[data-print-ok]'); return { ok: v.dataset.printOk, text: v.textContent, rows: [...document.querySelectorAll('[data-prep-kind]')].map((e) => e.dataset.prepKind), facts: document.querySelector('.mc-print-facts')?.textContent }; });
    await shot(name);
    await page.keyboard.press('Escape'); await frame();
    return r;
  };
  // the number of pieces the dialog's own check counts (it names them only when there is a problem)
  const pieces = () => ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const load = (f) => import(Object.entries(map).find(([k]) => k.endsWith('/modelcraft/dev/' + f))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    const P = await load('print3d.js'), PM = await load('print-mc.js'), mc = window.modelcraft;
    const r = P.printCheck(P.meshFromTriangles(PM.printTriangles(mc.model, { path: [], sel: [] }).tris));
    return { ok: r.ok, shells: r.shells, open: r.open, nonManifold: r.nonManifold, self: r.selfIntersections, warnings: r.warnings.map((w) => w.kind) };
  });
  await ev(() => window.modelcraft.host.setSel([]));
  for (const [style, label] of [['grating', 'Open grating'], ['relief', 'Raised bars on a solid plate']]) {
    if (style === 'relief') {
      await openShelf();
      await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="gratedDeck"]');
      await ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.setSel([]); mc.host.changed(); });
      await choose('deckstyle', label);
      await page.click('[data-sh-insert]'); await frame();
      d = await decks();
      ok(d.length === 1 && d[0].shape.sizes.deckstyle === 1, 'a deck with raised bars on a solid plate was inserted', JSON.stringify(d[0]?.shape.sizes.deckstyle));
      await look(); await shot('3-relief');
      await ev(() => window.modelcraft.host.setSel([]));
    }
    const r = await check('4-printcheck-' + style), p = await pieces();
    ok(r.ok === '1', label + ': Check for 3D printing passes', r.text + ' | ' + r.rows.join());
    ok(p.ok && p.shells === 1 && !p.open && !p.nonManifold && !p.self, label + ': one watertight piece', JSON.stringify(p));
  }

  // 4. a 0.4 mm bar is warned about, not refused
  await openShelf();
  await page.click('[data-sh-group="building"]'); await page.click('[data-sh-shape="gratedDeck"]');
  await ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.setSel([]); mc.host.changed(); });
  await choose('deckstyle', 'Open grating');
  await page.click('[data-sh-insert]'); await frame();
  await set('bar', '0.4 mm');
  let w = await warns();
  d = await decks();
  ok(w.length === 1 && /bars.*0\.4 mm.*0\.8 mm/.test(w[0]), '0.4 mm bar: the thin warning', w.join(' | '));
  ok(d.length === 1 && Math.abs(d[0].shape.sizes.bar - 0.0004) < 1e-12 && await page.inputValue(field('bar')) === '0.4 mm', 'the deck was still built with a 0.4 mm bar, and the box reads 0.4 mm', JSON.stringify([d[0]?.shape.sizes.bar, await page.inputValue(field('bar'))]));
  await set('railh', '1.1');
  d = await decks();
  ok(Math.abs(d[0].shape.sizes.bar - 0.0004) < 1e-12 && Math.abs(d[0].shape.sizes.minprint - 0.0008) < 1e-12, 'changing another size keeps the small ones exactly', JSON.stringify([d[0].shape.sizes.bar, d[0].shape.sizes.minprint]));
  await page.locator('[data-sh-deck-thin]').scrollIntoViewIfNeeded(); await look(); await shot('5-thin');
  await set('bar', '8 mm');
  ok((await warns()).length === 0, '8 mm bar: the warning goes away');

  // 5. save, reopen in a fresh page, the sizes are still editable
  await set('gap', '50 mm');
  const before = (await decks())[0].shape.sizes;
  await ev(() => window.modelcraft.tools.set('select'));
  const dl = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.keyboard.press('Control+s');
  const file = await dl;
  let text;
  if (file) { const p = path.join(OUT, 'deck.modelcraft'); await file.saveAs(p); text = fs.readFileSync(p); console.log('  (saved with Ctrl+S: ' + file.suggestedFilename() + ', ' + text.length + ' bytes)'); }
  else { console.log('  (no download from Ctrl+S: the file text the app would write is used)'); text = Buffer.from(await ev(() => JSON.stringify(window.modelcraft.file()))); }
  await page.close();
  page = await open();
  await ev(() => { const mc = window.modelcraft; mc.model.change('clear', () => mc.model.context([]).def.insts.clear()); mc.host.changed(); });
  await page.setInputFiles('[data-file-open]', { name: 'deck.modelcraft', mimeType: 'application/octet-stream', buffer: text });
  await page.waitForTimeout(1500);
  const confirm = page.locator('dialog[open] .btn-plot');
  if (await confirm.count()) { await confirm.first().click(); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => { const m = window.modelcraft.model; return [...m.context([]).def.insts.values()].some((i) => m.def(i.def).shape?.id === 'gratedDeck'); }, null, { timeout: 30000 });
  d = await decks();
  ok(d.length === 1 && JSON.stringify(d[0].shape.sizes) === JSON.stringify(before), 'reopened: the deck has the same sizes', JSON.stringify(d[0]?.shape.sizes));
  // select it, drag its length handle: the panel then shows the reopened deck's sizes
  await ev(() => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: [...mc.model.context([]).def.insts.keys()][0] }]); });
  await look(); await frame();
  const h = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const H = await import(Object.entries(map).find(([k]) => /shapes-shelf-handles\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/shapes-shelf-handles.js');
    const mc = window.modelcraft, q = H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel);
    if (!q) return null;
    const vp = mc.cam.viewProj();
    return q.list.map((x) => ({ k: x.k, s: mc.cam.project(x.p, vp), e: mc.cam.project([x.p[0] + x.axis[0], x.p[1] + x.axis[1], x.p[2] + x.axis[2]], vp) }));
  });
  ok(!!h && h.map((x) => x.k).join() === 'length,width,thickness', 'the reopened deck has size handles', JSON.stringify(h && h.map((x) => x.k)));
  if (h) {
    await openShelf();
    const q = h.find((x) => x.k === 'length'), dx = q.e[0] - q.s[0], dy = q.e[1] - q.s[1];
    b = await overBox();
    await page.mouse.move(b.x + q.s[0], b.y + q.s[1]); await frame(); await page.mouse.down();
    await page.mouse.move(b.x + q.s[0] + dx * 0.4, b.y + q.s[1] + dy * 0.4, { steps: 8 }); await page.mouse.up(); await frame(); await frame();
    d = await decks();
    const len = d[0].shape.sizes.length;
    ok(len > 2.1 && await page.inputValue(field('length')) !== '2 m', 'its length was changed by the handle and the panel shows it', len + ' / ' + await page.inputValue(field('length')));
    ok(d[0].shape.sizes.gap === before.gap && d[0].shape.sizes.bar === before.bar, 'the other sizes are kept');
    await look(); await shot('6-reopened');
  }
  ok(errors.length === 0, 'no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.stack);
} finally {
  await browser.close();
}
console.log(`browser-grated-deck-mw865: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

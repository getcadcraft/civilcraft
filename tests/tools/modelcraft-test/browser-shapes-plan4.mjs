#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-shapes-plan4.mjs: newer Shapes shelf shapes at /lab/modelcraft. MW.997, the trapezohedron: its tile under Basic solids after
 * the double pyramid, placed by click and by drag, in Recently used, the width, depth and height handles, Entity info (closed solid with a
 * volume), 3 and 24 sides, subtracted from a box.
 * MW.998, the head form: tile, click, drag, the note's distance round the brow, Entity info, handles, Recently used, hollowed with Solidify and
 * cut with a box.
 * MW.999, Choose tabs: hiding tabs, the row and the tiles, search marks, reload, keyboard, the last box, Show all, bad stored values and
 * keeping a shape while My shapes is hidden.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw997 --lab --timeout 900 -- tools/modelcraft-test/browser-shapes-plan4.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', ignoreHTTPSErrors: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
fs.mkdirSync('tmp', { recursive: true });
const shot = (n) => page.screenshot({ path: 'tmp/' + n + '.png' });
const ev = (fn, arg) => page.evaluate(fn, arg);
const frame = () => ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));

/** Placements at the root: id, box, closed, volume. */
const things = () => ev(() => {
  const m = window.modelcraft.model;
  return [...m.context([]).def.insts].map(([id, i]) => {
    const d = m.def(i.def), b = m.bbox(d, i.m), s = d.mesh ? null : window.__M.solidInfo(d);
    return { id, size: b.max.map((v, k) => v - b.min[k]), min: b.min, max: b.max, shape: d.shape?.id || null, faces: d.shape && d.mesh ? d.mesh.faceCount ?? null : s?.faces ?? null };
  });
});
const overBox = () => ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
const clickView = async (fx, fy) => { const b = await overBox(); await page.mouse.click(b.x + b.w * fx, b.y + b.h * fy); await frame(); };
const clickAt = async (p) => { const b = await overBox(); const s = await ev((q) => window.modelcraft.cam.project(q, window.modelcraft.cam.viewProj()), p); await page.mouse.move(b.x + s[0], b.y + s[1], { steps: 3 }); await page.mouse.click(b.x + s[0], b.y + s[1]); await page.waitForTimeout(500); };
const size = async (k, v) => { await page.fill(`[data-sh-size="${k}"]`, v); await page.press(`[data-sh-size="${k}"]`, 'Enter'); await frame(); };
const info = () => ev(() => [...document.querySelectorAll('.k')].filter((e) => e.offsetParent).map((k) => k.textContent + ': ' + (k.nextElementSibling?.value || k.nextElementSibling?.textContent || '')).join(' | '));
const select = (id) => ev((i) => { window.modelcraft.host.setSel([{ t: 'i', id: i }]); }, id);
const clear = () => ev(() => { const m = window.modelcraft.model; m.change('rm', (mm) => { const c = mm.context([]).def; for (const id of [...c.insts.keys()]) c.insts.delete(id); mm.purge(); }); window.modelcraft.host.setSel([]); window.modelcraft.host.changed(); });

try {
  await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await ev(async () => {
    window.ccInput.setStyle('modelcraft');
    const h = document.querySelector('[data-hint]'); if (h) h.hidden = true;
    localStorage.removeItem('cc-mc-recent-shapes');
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const load = (f) => import(Object.entries(map).find(([k]) => new RegExp('/modelcraft/dev/' + f).test(k))?.[1] || '/assets/apps/modelcraft/dev/' + f);
    window.__M = await load('model\\.js');
    window.__H = await load('shapes-shelf-handles\\.js');
    window.modelcraft.tools.set('shapes');
  });
  await page.selectOption('[data-units]', 'm');
  await page.waitForSelector('[data-sh-panel]');
  console.log('machine: ' + await machine(page));

  // the tile
  await page.click('[data-sh-group="basic"]');
  const tiles = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick));
  ok(tiles[tiles.indexOf('shape:bipyramid') + 1] === 'shape:trapezohedron', 'the tile is under Basic solids after the double pyramid');
  const label = await page.textContent('[data-sh-pick="shape:trapezohedron"] span');
  ok(label === 'Trapezohedron', 'the tile has its name', label);
  await page.fill('[data-sh-search]', 'trapezo');
  ok((await page.$$('[data-sh-tiles] [data-sh-pick="shape:trapezohedron"]')).length === 1, 'search by name finds it');
  await page.fill('[data-sh-search]', '');

  // place by click
  await page.click('[data-sh-pick="shape:trapezohedron"]');
  ok(await page.inputValue('[data-sh-size="sides"]') === '5', 'sides starts at 5');
  await clickView(0.45, 0.65);
  let t = await things();
  ok(t.length === 1 && t[0].size.every((v) => Math.abs(v - 1) < 1e-6) && Math.abs(t[0].min[2]) < 1e-6, 'a click places a 1 x 1 x 1 m shape standing on the ground', JSON.stringify(t));
  await shot('mw997-1-placed');
  // place by drag
  await ev(() => { const dt = new DataTransfer(), b = document.querySelector('[data-sh-pick="shape:trapezohedron"]'), o = window.modelcraft.ui.over, r = o.getBoundingClientRect(); const at = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width * 0.68, clientY: r.top + r.height * 0.7 }; b.dispatchEvent(new DragEvent('dragstart', at)); o.dispatchEvent(new DragEvent('dragover', at)); o.dispatchEvent(new DragEvent('drop', at)); });
  await frame();
  ok((await things()).length === 2, 'a drag from the shelf places another', String((await things()).length));
  await page.click('[data-sh-group="recent"]');
  const recent = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick));
  ok(recent[0] === 'shape:trapezohedron', 'it is under Recently used', recent.join());

  // Entity info
  await clear();
  await page.click('[data-sh-group="basic"]'); await page.click('[data-sh-pick="shape:trapezohedron"]');
  await clickView(0.5, 0.65);
  t = await things();
  await select(t[0].id); await page.waitForTimeout(700);
  let text = await info();
  ok(/Solid[^|]*: (Yes|Closed)|closed solid/i.test(text) && /Volume[^|]*: [\d.,]+/.test(text), 'Entity info shows a closed solid with a volume', text);
  await shot('mw997-2-info');

  // handles
  const H = () => ev(() => { const mc = window.modelcraft; const h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(); return { sizes: { ...h.sizes }, list: h.list.map((q) => ({ k: q.k, s: mc.cam.project(q.p, vp) })) }; });
  let h = await H();
  ok(!!h && ['width', 'depth', 'height'].every((k) => h.list.some((q) => q.k === k)), 'handles for width, depth and height', JSON.stringify(h && h.list.map((q) => q.k)));
  if (h) for (const [k, axis] of [['width', 0], ['depth', 1], ['height', 2]]) {
    h = await H();
    const q = h.list.find((x) => x.k === k), b = await overBox(), before = h.sizes[k];
    // drag outward: away from the middle of the shape on screen
    const mid = await ev((o) => { const mc = window.modelcraft, m = mc.model, i = m.context([]).def.insts.get(o), bb = m.bbox(m.def(i.def), i.m); return mc.cam.project(bb.min.map((v, j) => (v + bb.max[j]) / 2), mc.cam.viewProj()); }, t[0].id);
    const d = [q.s[0] - mid[0], q.s[1] - mid[1]], l = Math.hypot(...d) || 1;
    const x = b.x + q.s[0], y = b.y + q.s[1];
    await page.mouse.move(x, y); await frame(); await page.mouse.down(); await page.mouse.move(x + (d[0] / l) * 60, y + (d[1] / l) * 60, { steps: 10 }); await frame(); await page.mouse.up(); await frame();
    h = await H();
    const now = (await things())[0];
    ok(h && h.sizes[k] > before + 1e-6 && Math.abs(now.size[axis] - h.sizes[k]) < 1e-6, `the ${k} handle drags it`, before + ' -> ' + (h && h.sizes[k]) + ' box ' + JSON.stringify(now.size));
  }
  await shot('mw997-3-dragged');

  // 3 and 24 sides
  for (const n of ['3', '24']) {
    await clear();
    await page.evaluate(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]');
    await page.click('[data-sh-group="basic"]'); await page.click('[data-sh-pick="shape:trapezohedron"]');
    await size('sides', n); await size('width', '1'); await size('depth', '1'); await size('height', '1');
    await clickView(0.5, 0.65);
    t = await things();
    await select(t[0].id); await page.waitForTimeout(700);
    text = await info();
    ok(t.length === 1 && t[0].size.every((v) => Math.abs(v - 1) < 1e-6) && /Volume[^|]*: [\d.,]+/.test(text), `${n} sides: placed, closed with a volume`, JSON.stringify(t[0]?.size) + ' ' + text);
    await shot('mw997-4-sides' + n);
  }

  // subtract from a box
  await clear();
  await page.evaluate(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]');
  await page.click('[data-sh-group="basic"]'); await page.click('[data-sh-pick="shape:trapezohedron"]');
  await size('sides', '5');
  await clickView(0.5, 0.65);
  t = await things();
  const die = t[0], cx = (die.min[0] + die.max[0]) / 2, cy = (die.min[1] + die.max[1]) / 2;
  const boxId = await ev(([x, y]) => window.modelcraft.model.change('box', (m) => {
    const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys()), i0 = new Set(m.root.insts.keys());
    M.addPolygon(m.root, [[x - 0.2, y - 0.8, 0], [x + 1.6, y - 0.8, 0], [x + 1.6, y + 0.8, 0], [x - 0.2, y + 0.8, 0]], [0, 0, 1]);
    M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), 0.5);
    m.makeGroup(m.root, [...m.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
    return [...m.root.insts.keys()].find((k) => !i0.has(k));
  }), [cx, cy]);
  // a placed shape is a mesh object: Entity info, Convert to geometry, then the solid tools take it (as for every shelf shape)
  await ev(() => { window.modelcraft.tools.set('select'); });
  await select(die.id); await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'Convert to geometry' }).click(); await page.waitForTimeout(500);
  const conv = await ev(() => [...window.modelcraft.model.root.insts].map(([, i]) => { const d = window.modelcraft.model.def(i.def); return { mesh: !!d.mesh, closed: d.mesh ? null : window.__M.solidInfo(d).closed, faces: d.faces?.size ?? null }; }));
  ok(conv.every((c) => !c.mesh && c.closed) && conv.some((c) => c.faces === 10), 'Convert to geometry gives a closed group with the ten kite faces', JSON.stringify(conv));
  await ev(() => { window.modelcraft.host.setSel([]); window.modelcraft.host.changed(); });
  await frame();
  await page.click('[data-solid-menu] summary'); await page.click('[data-solid-menu] [data-act="solid-subtract"]'); await page.waitForTimeout(300);
  await clickAt([cx, cy, 0.85]);
  await clickAt([cx + 1.3, cy, 0.5]);
  await page.waitForFunction(() => /Subtracted/.test(document.querySelector('[data-msg]').textContent), null, { timeout: 30000 }).catch(() => {});
  const msg = await page.textContent('[data-msg]');
  const after = await ev(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([, i]) => { const d = m.def(i.def); if (d.mesh) return { mesh: true }; const s = window.__M.solidInfo(d); return { closed: s.closed, volume: Math.abs(s.volume ?? 0) }; }); });
  ok(/Subtracted/.test(msg) && after.length === 1 && after[0].closed && after[0].volume < 1.8 * 1.6 * 0.5 - 0.01, 'the shape subtracts from a box: one closed solid with a hole in it', msg + ' ' + JSON.stringify(after) + ' box ' + boxId);
  await shot('mw997-5-subtracted');
  await ev(() => localStorage.removeItem('cc-mc-recent-shapes'));
} catch (e) {
  ok(false, 'the run stopped', e.message.split('\n').slice(0, 4).join(' / '));
  await shot('mw997-stopped').catch(() => {});
}
/* MW.998: the head form. */
try {
  const PICK = '[data-sh-pick="shape:headForm"]';
  const open = async () => { await ev(() => { window.modelcraft.tools.set('select'); window.modelcraft.tools.set('shapes'); }); await page.waitForSelector('[data-sh-panel]'); await page.click('[data-sh-group="basic"]'); };
  const look = (view = 'iso') => ev((v) => { const mc = window.modelcraft, m = mc.model; let lo = null, hi = null; for (const [, i] of m.context([]).def.insts) { const b = m.bbox(m.def(i.def), i.m); lo = lo ? lo.map((x, k) => Math.min(x, b.min[k])) : b.min.slice(); hi = hi ? hi.map((x, k) => Math.max(x, b.max[k])) : b.max.slice(); } mc.cam.standard(v, { min: lo, max: hi }); mc.view.invalidate(); }, view);
  const note = () => page.textContent('[data-sh-head]');
  await ev(() => { localStorage.removeItem('cc-mc-recent-shapes'); });
  await clear(); await open();
  const tiles = await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick));
  ok(tiles.includes('shape:headForm') && await page.textContent(PICK + ' span') === 'Head form', 'head: the tile is under Basic solids with its name', tiles.slice(-3).join());
  await page.click(PICK);
  const n0 = await note(), w0 = await page.inputValue('[data-sh-size="width"]');
  ok(/Around the head at the brow: [\d.]+ ?(mm|m)\b/.test(n0), 'head: the note gives the way round the brow', n0);
  await size('width', '175 mm');
  const n1 = await note();
  ok(n1 !== n0, 'head: the note changes with the width', n0 + ' / ' + n1);
  await size('width', w0);
  ok(await note() === n0, 'head: and back');
  await clickView(0.5, 0.65);
  let t = await things();
  const want = [0.155, 0.195, 0.29];
  ok(t.length === 1 && t[0].size.every((v, k) => Math.abs(v - want[k]) < 1e-6) && Math.abs(t[0].min[2]) < 1e-6, 'head: a click places a 155 x 195 x 290 mm head on the ground', JSON.stringify(t));
  await ev(() => { const dt = new DataTransfer(), b = document.querySelector('[data-sh-pick="shape:headForm"]'), o = window.modelcraft.ui.over, r = o.getBoundingClientRect(); const at = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width * 0.62, clientY: r.top + r.height * 0.65 }; b.dispatchEvent(new DragEvent('dragstart', at)); o.dispatchEvent(new DragEvent('dragover', at)); o.dispatchEvent(new DragEvent('drop', at)); });
  await frame();
  ok((await things()).length === 2, 'head: a drag from the shelf places another', String((await things()).length));

  await clear(); await open(); await page.click(PICK); await clickView(0.55, 0.65);
  t = await things();
  await select(t[0].id); await look(); await page.waitForTimeout(700);
  let text = await info();
  ok(/Solid[^|]*: (Yes|Closed)|closed solid/i.test(text) && /Volume[^|]*: [\d.,]+/.test(text), 'head: Entity info shows a closed solid with a volume', text);
  await shot('mw998-1-placed');
  for (const v of ['front', 'right']) { await look(v); await frame(); await shot('mw998-2-' + v); }
  await look(); await frame();

  const H = () => ev(() => { const mc = window.modelcraft; const h = window.__H.shapeHandlesOf(mc.model, mc.host.path, mc.host.sel); if (!h) return null; const vp = mc.cam.viewProj(); return { sizes: { ...h.sizes }, list: h.list.map((q) => ({ k: q.k, s: mc.cam.project(q.p, vp) })) }; });
  let h = await H();
  ok(!!h && ['width', 'depth', 'height'].every((k) => h.list.some((q) => q.k === k)), 'head: handles for width, depth and height', JSON.stringify(h && h.list.map((q) => q.k)));
  if (h) for (const [k, axis] of [['width', 0], ['depth', 1], ['height', 2]]) {
    await look(); await frame();
    h = await H();
    const q = h.list.find((x) => x.k === k), b = await overBox(), before = h.sizes[k];
    const to = await ev((a) => { const mc = window.modelcraft, m = mc.model, i = m.context([]).def.insts.values().next().value, bb = m.bbox(m.def(i.def), i.m); const c = bb.min.map((v, j) => (v + bb.max[j]) / 2); const vp = mc.cam.viewProj(), s0 = mc.cam.project(c, vp), p = c.slice(); p[a] += 0.05; const s1 = mc.cam.project(p, vp); const l = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) || 1; return [(s1[0] - s0[0]) / l, (s1[1] - s0[1]) / l]; }, axis);
    const x = b.x + q.s[0], y = b.y + q.s[1];
    await page.mouse.move(x, y); await frame(); await page.mouse.down(); await page.mouse.move(x + to[0] * 60, y + to[1] * 60, { steps: 10 }); await frame(); await page.mouse.up(); await frame();
    h = await H();
    const now = (await things())[0], expect = h && (k === 'height' ? 0.06 + h.sizes.height : h.sizes[k]);
    ok(h && h.sizes[k] > before + 1e-6 && Math.abs(now.size[axis] - expect) < 1e-6, `head: the ${k} handle drags it`, before + ' -> ' + (h && h.sizes[k]) + ' box ' + JSON.stringify(now.size));
  }

  // recently used keeps the sizes over a reopened panel
  await clear(); await open(); await page.click(PICK);
  await size('depth', '195 mm'); await size('height', '230 mm'); await size('width', '175 mm'); await size('flat', '20 %'); await clickView(0.55, 0.65);
  t = await things();
  ok(Math.abs(t[0].size[0] - 0.175) < 1e-6 && Math.abs(t[0].size[2] - (0.06 + 0.8 * 0.23)) < 1e-6, 'head: typed width and flat top are placed', JSON.stringify(t[0].size));
  await select(t[0].id); await look(); await frame(); await shot('mw998-3-flat');
  await open(); await page.click('[data-sh-pick="shape:box"]');
  await page.click('[data-sh-group="recent"]');
  ok(await page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l[0]?.dataset.shPick) === 'shape:headForm', 'head: it is under Recently used');
  await page.click('[data-sh-tiles] ' + PICK);
  const kept = [await page.inputValue('[data-sh-size="width"]'), await page.inputValue('[data-sh-size="flat"]')];
  ok(/175 ?mm|0\.175/.test(kept[0]) && kept[1] === '20 %', 'head: Recently used brings back its sizes', kept.join(' / '));

  // hollow with Solidify, then cut an opening with a box
  await clear(); await open(); await page.click(PICK); await size('width', w0); await size('flat', '0 %'); await clickView(0.55, 0.65);
  t = await things();
  const head = t[0];
  await ev(() => window.modelcraft.tools.set('select'));
  await select(head.id); await look(); await page.waitForTimeout(700);
  const add = page.locator('select:has(option[value="solidify"])').first();
  await add.selectOption('solidify'); await page.waitForTimeout(1500);
  await page.getByLabel(/^Thickness/).first().fill('4 mm'); await page.getByLabel(/^Thickness/).first().press('Enter'); await page.waitForTimeout(1500);
  await shot('mw998-4-solidify');
  const mods = () => ev(() => { const m = window.modelcraft.model, i = m.context([]).def.insts.values().next().value, d = m.def(i.def); return { mods: (d.mods || []).map((x) => ({ ...x })), mesh: !!d.mesh, verts: d.mesh?.vertexCount }; });
  console.log('  modifier: ' + JSON.stringify(await mods()));
  await page.getByRole('button', { name: /^Apply/ }).first().click(); await page.waitForTimeout(1500);
  const hollow = (await things())[0], vol = await info();
  console.log('  after Apply: ' + JSON.stringify(await mods()) + ' box ' + JSON.stringify(hollow.size) + ' ' + vol);
  ok((await mods()).mods.length === 0 && /Solid: Yes/.test(vol) && hollow.size.every((v, k) => Math.abs(v - head.size[k]) < 1e-6), 'head: Solidify and Apply hollow it into a closed wall', vol);
  await page.getByRole('button', { name: 'Convert to geometry' }).click(); await page.waitForTimeout(2500);
  const state = () => ev(() => { const m = window.modelcraft.model; return [...m.root.insts].map(([id, i]) => { const d = m.def(i.def); if (d.mesh) return { mesh: true }; const q = window.__M.solidInfo(d); return { id, closed: q.closed, volume: Math.abs(q.volume ?? 0), faces: d.faces.size }; }); });
  const conv = await state();
  ok(conv.length === 1 && conv[0].closed && conv[0].volume > 0, 'head: Convert to geometry gives a closed group', JSON.stringify(conv));
  const [cx, cy] = [(head.min[0] + head.max[0]) / 2, (head.min[1] + head.max[1]) / 2], front = head.min[1] - 0.03;
  await ev(([x, y0, y1]) => window.modelcraft.model.change('box', (m) => {
    const M = window.__M, f0 = new Set(m.root.faces.keys()), e0 = new Set(m.root.edges.keys());
    M.addPolygon(m.root, [[x - 0.045, y0, 0.14], [x + 0.045, y0, 0.14], [x + 0.045, y1, 0.14], [x - 0.045, y1, 0.14]], [0, 0, 1]);
    M.pushPull(m.root, [...m.root.faces.keys()].find((k) => !f0.has(k)), 0.07);
    m.makeGroup(m.root, [...m.root.faces.keys()].filter((k) => !f0.has(k)).map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].filter((k) => !e0.has(k)).map((id) => ({ t: 'e', id }))), 'group');
  }), [cx, front, cy - 0.04]);
  await ev(() => { window.modelcraft.host.setSel([]); window.modelcraft.host.changed(); });
  await look(); await frame();
  await page.click('[data-solid-menu] summary'); await page.click('[data-solid-menu] [data-act="solid-subtract"]'); await page.waitForTimeout(300);
  await clickAt([cx, front, 0.175]);
  await clickAt([cx, cy, 0.29]);
  await page.waitForFunction(() => /Subtracted/.test(document.querySelector('[data-msg]').textContent), null, { timeout: 30000 }).catch(() => {});
  const msg = await page.textContent('[data-msg]'), after = await state();
  ok(/Subtracted/.test(msg) && after.length === 1 && after[0].closed && after[0].volume < conv[0].volume - 1e-6, 'head: a box takes an opening out of it', msg + ' ' + JSON.stringify(after));
  await look('front'); await frame(); await shot('mw998-5-cut-front');
  await look(); await frame(); await shot('mw998-6-cut');
  await ev(() => localStorage.removeItem('cc-mc-recent-shapes'));
} catch (e) {
  ok(false, 'head: the run stopped', e.message.split('\n').slice(0, 4).join(' / '));
  await shot('mw998-stopped').catch(() => {});
}
// MW.999: choose which tabs of the shelf show
try {
  const groups = () => page.$$eval('[data-sh-group]', (l) => l.map((b) => b.dataset.shGroup));
  const tileIds = () => page.$$eval('[data-sh-tiles] [data-sh-pick]', (l) => l.map((b) => b.dataset.shPick).join());
  const box = (g) => page.locator(`[data-sh-tab-box="${g}"]`);
  const boxes = () => page.$$eval('[data-sh-tab-box]', (l) => l.map((b) => b.dataset.shTabBox + (b.checked ? '+' : '-') + (b.disabled ? '!' : '')));
  const pressed = () => page.$$eval('[data-sh-group][aria-pressed="true"]', (l) => l.map((b) => b.dataset.shGroup).join());
  const KEY = 'cc-mc-hidden-tabs';
  const open = async () => {
    await page.goto(BASE + '/lab/modelcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await ev(() => { window.ccInput.setStyle('modelcraft'); const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; window.modelcraft.tools.set('shapes'); });
    await page.waitForSelector('[data-sh-panel]');
  };
  const reopen = async () => { await ev(() => window.modelcraft.tools.set('select')); await ev(() => window.modelcraft.tools.set('shapes')); await page.waitForSelector('[data-sh-panel]'); };
  await ev((k) => { localStorage.removeItem(k); localStorage.removeItem('cc-mc-my-shapes'); localStorage.removeItem('cc-mc-recent-shapes'); }, KEY);
  await open();
  const every = await groups();
  await page.click('[data-sh-group="basic"]');
  await page.click('[data-sh-choose]');
  ok(every.length === 8 && (await boxes()).join() === every.map((g) => g + '+').join() && await page.getAttribute('[data-sh-choose]', 'aria-expanded') === 'true', 'tabs 1: every tab shows and is listed ticked', (await boxes()).join());
  const before = await tileIds();
  await box('building').uncheck(); await box('starters').uncheck();
  ok((await groups()).join() === every.filter((g) => g !== 'building' && g !== 'starters').join() && await tileIds() === before && await pressed() === 'basic', 'tabs 2: two leave the row, the rest keep their order, the tiles stay', (await groups()).join());
  await shot('mw999-2-list');
  await box('basic').uncheck();
  ok(await pressed() === 'flat' && /shape:star/.test(await tileIds()), 'tabs 3: hiding the tab in view takes the first one still shown', await pressed());
  await box('basic').check();

  // 4: search
  await page.fill('[data-sh-search]', 'stair');
  const from = await page.$$eval('[data-sh-tiles] [data-sh-pick^="shape:"]', (l) => l.map((b) => b.dataset.shPick + '=' + (b.querySelector('[data-sh-from]')?.textContent || '')));
  ok(from.includes('shape:entryStair=On the tab Building pieces') && from.some((f) => f.startsWith('shape:stairs=On the tab')), 'tabs 4: the stairs are found and marked', from.join(' '));
  await shot('mw999-4-search');
  await clear();
  await page.click('[data-sh-tiles] [data-sh-pick="shape:stairs"]'); await page.click('[data-sh-insert]'); await frame();
  const put = await things();
  ok(put.length === 1 && put[0].shape === 'stairs' && !(await groups()).includes('building'), 'tabs 4: placed, and Building pieces stays hidden', JSON.stringify(put.map((p) => p.shape)));
  await page.fill('[data-sh-search]', '');

  // 5: reopen and reload
  const two = every.filter((g) => g !== 'building' && g !== 'starters').join();
  await reopen();
  ok((await groups()).join() === two, 'tabs 5: the same after closing and opening the shelf', (await groups()).join());
  await open();
  ok((await groups()).join() === two, 'tabs 5: the same after a reload', (await groups()).join());

  // 9: keyboard
  await page.focus('[data-sh-group="mine"]'); await page.keyboard.press('Tab');
  const onBtn = await ev(() => document.activeElement.matches('[data-sh-choose]'));
  await page.keyboard.press('Space');
  const opened = await page.isVisible('[data-sh-tab-list]');
  await page.keyboard.press('Tab');
  const onBox = await ev(() => document.activeElement.dataset.shTabBox);
  await page.keyboard.press('Space');
  const off = !(await groups()).includes('basic');
  await page.keyboard.press('Space');
  const back = (await groups()).includes('basic');
  ok(onBtn && opened && onBox === 'basic' && off && back, 'tabs 9: Tab reaches the button and the boxes, Space changes them', JSON.stringify({ onBtn, opened, onBox, off, back }));
  await page.keyboard.press('Escape');
  ok(!(await page.isVisible('[data-sh-tab-list]')) && await ev(() => document.activeElement.matches('[data-sh-choose]')) && await page.isVisible('[data-sh-panel]'), 'tabs 9: Esc closes the list and focus is back on the button');

  // 6: one must stay, Show all
  await page.click('[data-sh-choose]');
  for (const g of every) if (g !== 'flat' && await box(g).isChecked()) await box(g).uncheck();
  ok((await groups()).join() === 'flat' && await box('flat').isDisabled() && await box('flat').getAttribute('title') === 'One tab must stay', 'tabs 6: the last box is disabled with the reason', (await boxes()).join());
  await shot('mw999-6-one');
  await page.click('[data-sh-tabs-all]');
  ok((await groups()).join() === every.join() && (await boxes()).join() === every.map((g) => g + '+').join() && await ev((k) => localStorage.getItem(k), KEY) === null, 'tabs 6: Show all brings every tab back', (await boxes()).join());

  // 7: bad stored values
  for (const bad of ['{broken', '"text"', '7', '["nope"]', JSON.stringify(every)]) {
    await ev(([k, v]) => localStorage.setItem(k, v), [KEY, bad]);
    await reopen();
    ok((await groups()).join() === every.join(), 'tabs 7: all tabs with the stored value ' + bad.slice(0, 20), (await groups()).join());
  }
  await ev(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(every)]);
  await open();
  ok((await groups()).join() === every.join(), 'tabs 7: all tabs after a reload with a list of every tab');

  // 8: keeping a shape while My shapes is hidden (hidden from another window: the name box is on that tab)
  await ev((k) => localStorage.removeItem(k), KEY);
  await reopen();
  await page.click('[data-sh-group="basic"]'); await clear();
  await page.click('[data-sh-tiles] [data-sh-pick="shape:box"]'); await page.click('[data-sh-insert]'); await frame();
  await select((await things())[0].id);
  await page.click('[data-sh-group="mine"]');
  await ev((k) => localStorage.setItem(k, '["mine"]'), KEY);
  await page.fill('[data-sh-keep-name]', 'My block'); await page.click('[data-sh-keep-btn]');
  await page.waitForSelector('[data-sh-tiles] [data-sh-pick^="mine:"]');
  ok(!(await groups()).includes('mine') && await pressed() === '' && await ev((k) => localStorage.getItem(k), KEY) === '["mine"]', 'tabs 8: kept, shown for the moment, the choice unchanged', (await groups()).join() + ' / ' + await pressed());
  await reopen();
  ok(/mine:/.test(await tileIds()) && await pressed() === '', 'tabs 8: opening the shelf again still shows it for the moment');
  await page.click('[data-sh-group="flat"]');
  await page.fill('[data-sh-search]', 'My block');
  ok((await page.textContent('[data-sh-tiles] [data-sh-from="mine"]').catch(() => '')) === 'On the tab My shapes', 'tabs 8: the search finds it and names its tab');
  await page.fill('[data-sh-search]', '');
  await page.click('[data-sh-choose]'); await shot('mw999-8-kept');
  await clear();
  await ev((k) => { localStorage.removeItem(k); localStorage.removeItem('cc-mc-my-shapes'); localStorage.removeItem('cc-mc-recent-shapes'); }, KEY);
} catch (e) {
  ok(false, 'tabs: the run stopped', e.message.split('\n').slice(0, 4).join(' / '));
  await shot('mw999-stopped').catch(() => {});
}
ok(problems.length === 0, 'no console errors in the whole run', problems.slice(0, 3).join(' | '));
console.log(`browser-shapes-plan4: ${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

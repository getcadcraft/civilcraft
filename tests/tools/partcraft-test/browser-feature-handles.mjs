#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-feature-handles.mjs — MW.692 on the page (/lab/partcraft): the size arrows of a Fillet, Chamfer, Hole (diameter and depth), Shell,
 * Linear pattern (spacing and count) and Circular pattern (count), dragged with the mouse; one undo step each, Esc, a typed value, a typed
 * equation (then no arrow), a refused radius. On the mesh kernel, then with Exact Solids.
 *   tools/gpu-remote/run.sh --session mw692 --lab -- tools/partcraft-test/browser-feature-handles.mjs     (or here: node <this file>)
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch {} });
const page = await ctx.newPage(), problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
async function open(exact) {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  if (exact) await pc(() => window.partcraft.exactReady()); else await built();
}

/** Open a part made here: a 40 × 30 × 10 box down from the top plane, then what `kind` adds. → the id of the feature to select. */
const make = (kind) => pc(async (kind) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('Handles'), sk = S.newSketch();
  const small = kind === 'lpattern' || kind === 'cpattern';
  S.addRect(sk, small ? [20, 0] : [0, 0], small ? [26, 5] : [40, 30]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 10, reverse: kind === 'hole' });
  const load = async () => { window.partcraft.openText(P.toJSON(part), 'MW692.partcraft.json'); await window.partcraft.built(); };
  let f;
  if (kind === 'fillet' || kind === 'chamfer') {
    await load();
    // the upright edge nearest the default view's eye
    const up = window.partcraft.regen.edges.filter((q) => q.type === 'line' && Math.abs(q.a[1] - q.b[1]) > 9).sort((a, b) => (b.at[0] + b.at[2]) - (a.at[0] + a.at[2]))[0];
    f = P.addFeature(part, kind, { edges: [{ faces: [...up.faces], at: [...up.at] }], ...(kind === 'fillet' ? { r: 2 } : { d: 2 }) });
  } else if (kind === 'draft') {
    await load();
    const side = window.partcraft.regen.faces.filter((q) => q.type === 'plane' && q.name?.includes('.side:') && Math.abs(q.n[0]) > 0.9 && q.n[0] > 0)[0];
    f = P.addFeature(part, 'draft', { faces: [{ name: side.name, at: [...side.at] }], neutral: { kind: 'fixed', n: [0, 1, 0], o: [0, 0, 0] }, angle: 5 });
  } else if (kind === 'offsetsurf') {
    const FM = await import('/assets/apps/partcraft/dev/form.js');
    const fp = P.addFeature(part, 'form', { cage: FM.plane(2, 2, 100, 100), op: 'new' });
    f = P.addFeature(part, 'offsetsurf', { sheet: fp.id, d: 5 });
  } else if (kind === 'split') {
    f = P.addFeature(part, 'split', { body: null, tool: { kind: 'fixed', o: [20, 0, 0], n: [1, 0, 0] }, keep: 'both', offset: 0 });
  } else if (kind === 'hole') {
    const h = S.newSketch(); S.addPoint(h, 20, 15);
    const hs = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: h });
    f = P.addFeature(part, 'hole', { sketch: hs.id, kind: 'simple', d: 6, depth: 5, through: false });
  } else if (kind === 'shell') {
    await load();
    const top = window.partcraft.regen.faces.filter((q) => q.type === 'plane' && q.n[1] > 0.9)[0];
    f = P.addFeature(part, 'shell', { faces: [{ name: top.name, at: [...top.at] }], t: 2 });
  } else if (kind === 'lpattern') f = P.addFeature(part, 'lpattern', { seeds: [e.id], count: 3, spacing: 20, dir: { kind: 'world', axis: 'x' } });
  else f = P.addFeature(part, 'cpattern', { seeds: [e.id], count: 4, angle: 360, axis: { kind: 'world', axis: 'y' } });
  await load();
  return f.id;
}, kind);

const state = (id) => pc((id) => {
  const pcx = window.partcraft, f = pcx.part.features.find((x) => x.id === id), r = pcx.regen.results.get(id);
  return { f: { ...f }, status: r?.status, message: r?.message, undo: pcx.undoDepth, shape: JSON.stringify([pcx.regen.stats?.volume, pcx.regen.stats?.bbox, (pcx.regen.sheets || []).map((q) => [...q.positions].reduce((a, v) => a + v, 0).toFixed(3))]), all: [...pcx.regen.results].map(([k, x]) => k + ' ' + x.status + ' ' + (x.message || '')).join('; '),
    boxes: Object.fromEntries([...document.querySelectorAll('[data-handle-box]:not([hidden])')].map((b) => [b.dataset.handleBox, b.value])) };
}, id);
const select = async (id) => { await page.click(`.pc-tree [data-id="${id}"]`); await built(); await page.waitForTimeout(150); };
/** Screen points: the grip of the arrow for `key`, and where the pointer goes to move `delta` model units along it. */
const points = (key, delta) => pc(([key, delta]) => {
  const hd = window.partcraft.handles, it = hd.items.find((q) => q.h.key === key), k = hd.size();
  const V = it.anchor.constructor, dir = new V(...it.h.dir), grip = it.anchor.clone().addScaledVector(dir, -k * 0.7);
  const scr = (p) => { const q = p.clone().project(hd.view.camera), r = hd.view.canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; };
  return { from: scr(grip), to: scr(grip.clone().addScaledVector(dir, delta)) };
}, [key, delta]);
/** Drag the arrow of `key` by `delta` model units. → the state while the button is still down. */
async function drag(id, key, delta, { release = true } = {}) {
  const p = await points(key, delta);
  const under = await pc(([x, y]) => document.elementFromPoint(x, y)?.tagName, [p.from.x, p.from.y]);
  if (under !== 'CANVAS') ok(false, `${key}: the arrow's grip is covered by ${under}`);
  await page.mouse.move(p.from.x, p.from.y); await page.mouse.down();
  await page.mouse.move((p.from.x + p.to.x) / 2, (p.from.y + p.to.y) / 2, { steps: 4 });
  await page.mouse.move(p.to.x, p.to.y, { steps: 6 });
  await page.waitForTimeout(250); await built();
  const mid = await state(id);
  if (release) { await page.mouse.up(); await page.waitForTimeout(250); await built(); await built(); }
  return mid;
}
const undo = async () => { await page.keyboard.press('Control+z'); await built(); await page.waitForTimeout(150); };
const statusText = () => pc(() => document.querySelector('[data-status]')?.textContent || '');
const type = async (key, text) => { const box = page.locator(`[data-handle-box="${key}"]`); await box.fill(text); await box.press('Enter'); await built(); await page.waitForTimeout(150); };
const shot = (n) => page.screenshot({ path: `tmp/shots/partcraft/mw692-${n}.png` }).catch(() => {});

/** One size: its arrow and box, a drag from `v0` to `v1`, live, one undo step, Mod+Z back. */
async function size(L, id, key, v0, v1, delta, tol = 0) {
  let r = await state(id);
  ok(parseFloat(r.boxes[key]) === v0, `${L} ${key}: an arrow with a box reading ${r.boxes[key]}`);
  const u0 = r.undo, shape0 = r.shape;
  const mid = await drag(id, key, delta);
  r = await state(id);
  ok((v1 === null ? r.f[key] !== v0 : Math.abs(r.f[key] - v1) <= tol) && mid.f[key] === r.f[key] && mid.shape !== shape0, `${L} ${key}: dragged ${v0} -> ${r.f[key]}, the part followed while dragging`);
  // the count's arrow is past the last copy, which can be out of the view after adding copies: then its box is hidden until the view shows it
  ok(r.status === 'ok' && r.undo === u0 + 1 && parseFloat(await pc((k) => window.partcraft.handles.items.find((q) => q.h.key === k).box.value, key)) === r.f[key], `${L} ${key}: built, one undo step, box ${r.boxes[key] ?? '(out of the view)'}; status "${await statusText()}"`);
  await shot(`${L.replace(/\W/g, '')}-${key}`);
  await undo();
  r = await state(id);
  ok(r.f[key] === v0 && parseFloat(r.boxes[key]) === v0, `${L} ${key}: Mod+Z puts back ${r.f[key]}`);
}

/** Esc in the middle of a drag: the value and the undo depth stay as they were, the part goes back. */
async function escDrag(L, id, key, v0, delta) {
  const r0 = await state(id);
  await drag(id, key, delta, { release: false }); await page.keyboard.press('Escape'); await page.mouse.up(); await built(); await page.waitForTimeout(200);
  const r = await state(id);
  ok(r.f[key] === v0 && r.undo === r0.undo && r.shape === r0.shape, `${L} ${key}: Esc while dragging keeps ${v0}, no undo step, the part went back (${r.f[key]})`);
}

async function suite(L, exact) {
  console.log('\n== ' + L);
  let id = await make('fillet'); await select(id);
  await size(L + ' fillet', id, 'r', 2, 5, 3, 0.11);
  // Esc in a drag
  let r = await state(id); const u = r.undo;
  await drag(id, 'r', 3, { release: false }); await page.keyboard.press('Escape'); await page.mouse.up(); await built(); await page.waitForTimeout(150);
  r = await state(id); ok(r.f.r === 2 && r.undo === u, `${L} fillet: Esc while dragging keeps 2, no undo step`);
  // too big: refused
  await drag(id, 'r', 80);
  r = await state(id);
  ok(r.f.r === 2 && r.status === 'ok' && r.undo === u, `${L} fillet: a radius that does not fit is refused (r ${r.f.r}, ${r.status}): "${await statusText()}"`);
  await type('r', '3');
  r = await state(id); ok(r.f.r === 3 && r.undo === u + 1, `${L} fillet: typed 3 in the arrow's box -> ${r.f.r}`);
  await type('r', '=1+3');
  r = await state(id);
  ok(r.f.r === 4 && !('r' in r.boxes), `${L} fillet: typed =1+3 -> ${r.f.r}, and the driven radius has no arrow`);
  ok(await pc(() => !window.partcraft.handles.h), `${L} fillet: no arrow at all on it`);

  id = await make('chamfer'); await select(id);
  await escDrag(L + ' chamfer', id, 'd', 2, 3);
  await size(L + ' chamfer', id, 'd', 2, 5, 3, 0.11);

  id = await make('hole'); await select(id);
  r = await state(id); ok(Object.keys(r.boxes).sort().join() === 'd,depth', `${L} hole: two arrows (${Object.keys(r.boxes).join()})`);
  await shot(L + '-hole');
  await escDrag(L + ' hole', id, 'd', 6, 2);
  await size(L + ' hole', id, 'd', 6, 10, 2, 0.11);
  await escDrag(L + ' hole', id, 'depth', 5, 3);
  await size(L + ' hole', id, 'depth', 5, 8, 3, 0.11);

  id = await make('shell'); await select(id);
  await escDrag(L + ' shell', id, 't', 2, 2);
  await size(L + ' shell', id, 't', 2, 4, 2, 0.11);

  id = await make('draft'); await select(id);
  r = await state(id); ok(Object.keys(r.boxes).join() === 'angle', `${L} draft: an angle arrow (${Object.keys(r.boxes).join()}; ${r.status} ${r.message || ''})`);
  await escDrag(L + ' draft', id, 'angle', 5, -8);
  await size(L + ' draft', id, 'angle', 5, null, -8);
  await type('angle', '3'); r = await state(id); ok(r.f.angle === 3 && r.status === 'ok', `${L} draft: typed 3 -> ${r.f.angle}`);

  // Split needs Exact Solids (the mesh kernel leaves a Split out of the build, so it has no arrow there): only in the exact pass
  if (exact) {
    id = await make('split'); await select(id);
    r = await state(id); ok(Object.keys(r.boxes).join() === 'offset', `${L} split: an offset arrow (${Object.keys(r.boxes).join()}; ${r.status} ${r.message || ''})`);
    await escDrag(L + ' split', id, 'offset', 0, 5);
    await size(L + ' split', id, 'offset', 0, null, 5);
  }
  if (exact) {
    id = await make('offsetsurf'); await select(id);
    r = await state(id);
    // The web lab builds no surface feature ("needs an exact kernel, which this version of PartCraft does not have"), so there is no surface to
    // offset and no arrow here: the arrow's maths is in test-pu.mjs. Checked only where a Form is built.
    if (r.status === 'skipped' && /Form1/.test(r.message || '')) console.log(`  --   ${L} offset surface: not checked here (${r.message})`);
    else {
    ok(Object.keys(r.boxes).join() === 'd', `${L} offset surface: a distance arrow (${Object.keys(r.boxes).join()}; ${r.status} ${r.message || ''})`);
    await shot(L + '-offsetsurf');
    await escDrag(L + ' offset surface', id, 'd', 5, 4);
    await size(L + ' offset surface', id, 'd', 5, 9, 4, 0.6);
    }
  }

  id = await make('lpattern'); await select(id);
  r = await state(id); ok(Object.keys(r.boxes).sort().join() === 'count,spacing', `${L} linear pattern: two arrows (${Object.keys(r.boxes).join()})`);
  await shot(L + '-lpattern');
  await escDrag(L + ' linear pattern', id, 'spacing', 20, 5);
  await size(L + ' linear pattern', id, 'spacing', 20, 25, 5, 1);
  await size(L + ' linear pattern', id, 'count', 3, 5, 40);
  await page.evaluate(() => window.partcraft.view.fit?.()); await page.waitForTimeout(300);
  await drag(id, 'count', -80);
  r = await state(id); ok(r.f.count === 2, `${L} linear pattern: the count stops at 2 (${r.f.count})`);

  id = await make('cpattern'); await select(id);
  r = await state(id); ok(Object.keys(r.boxes).join() === 'count', `${L} full circle: a count arrow only (${Object.keys(r.boxes).join()})`);
  const u1 = r.undo;
  const info = await pc(() => { const h = window.partcraft.handles.h; return { gain: h.gain, base: h.base, dir: h.dir, step: window.partcraft.regen.results.get(h.id).pattern?.step }; });
  console.log('  count arrow ' + JSON.stringify(info));
  await escDrag(L + ' full circle', id, 'count', 4, 1.6 / info.gain);
  await drag(id, 'count', 1.6 / info.gain);
  r = await state(id); ok(r.f.count > 4 && Number.isInteger(r.f.count) && r.undo === u1 + 1 && r.status === 'ok', `${L} full circle: dragged the count 4 -> ${r.f.count}`);
}
/** The two arrows there were before (0.6): an Extrude's depth and a Revolve's angle still work through the same code. */
async function older() {
  console.log('\n== Extrude and Revolve arrows, as before');
  const ids = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Older'), a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 25 });
    window.partcraft.openText(P.toJSON(part), 'MW692a.partcraft.json'); await window.partcraft.built();
    return { e: e.id };
  });
  await select(ids.e);
  await size('extrude', ids.e, 'depth', 25, 35, 10, 0);
  const rid = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Turn'), a = S.newSketch(); S.addRect(a, [10, 0], [20, 10]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const rv = P.addFeature(part, 'revolve', { sketch: s.id, op: 'add', angle: 90, axis: { kind: 'world', axis: 'y' } });
    window.partcraft.openText(P.toJSON(part), 'MW692r.partcraft.json'); await window.partcraft.built();
    return rv.id;
  });
  await select(rid);
  let r = await state(rid);
  ok(parseFloat(r.boxes.angle) === 90, `revolve: its curved arrow's box reads ${r.boxes.angle} (${r.all})`);
  await type('angle', '180');
  r = await state(rid); ok(r.f.angle === 180 && r.status === 'ok', `revolve: typed 180 -> ${r.f.angle}`);
}
try {
  await open(false);
  console.log(await machine(page));
  await suite('mesh', false);
  await older();
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await open(true);
  await suite('exact', true);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ':\n    ' + problems.join('\n    ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('zz-failure'); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

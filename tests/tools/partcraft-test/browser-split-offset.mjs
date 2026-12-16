#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-split-offset.mjs — MW.703 on the page (/lab/partcraft, Exact Solids on, no OpenCascade): a Split's cut dragged by the arrow on it,
 * typed in the box beside the arrow and in the panel, Esc, undo, an offset outside the body, save and open again.
 *   tools/gpu-remote/run.sh --session mw703 --lab -- tools/partcraft-test/browser-split-offset.mjs     (or here: node <this file>)
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; p.off = { ...(p.off || {}), print3d: 'user' }; delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage(), problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = async () => { await pc(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await pc(() => window.partcraft.built()); await page.waitForTimeout(200); };
try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc(() => window.partcraft.exactReady());

  const state = () => pc(() => {
    const p = window.partcraft, f = p.part.features.find((x) => x.type === 'split'), r = f && p.regen.results.get(f.id), box = document.querySelector('[data-handle-box]:not([hidden])');
    return { offset: f?.offset, status: r?.status, warning: r?.warning || '', message: r?.message || '', undo: p.undoDepth, box: box?.value ?? null, label: box?.getAttribute('aria-label') || '', arrow: !!p.handles.items.find((q) => q.h.kind === 'offset'),
      lengths: (p.regen.bodies || []).map((b) => +(b.bbox.max[0] - b.bbox.min[0]).toFixed(6)), ends: (p.regen.bodies || []).map((b) => [+b.bbox.min[0].toFixed(6), +b.bbox.max[0].toFixed(6)]), bar: document.querySelector('[data-status]')?.textContent || '', krn: p.regen.krn?.engine };
  });
  const sizes = (s) => [...s.lengths].sort((a, b) => b - a).join('/');
  /** The box centred on the Right plane, `len` long (x), 40 × 40. */
  const boxText = (len) => pc((len) => {
    const { P, S } = window.partcraft, part = P.newPart('Offset'), sk = S.newSketch();
    S.addRect(sk, [-len / 2, 0], [len / 2, 40]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 40 });
    return P.toJSON(part);
  }, len);
  const openText = async (t) => { await pc((t) => window.partcraft.openText(t, 'Offset.partcraft.json'), t); await built(); await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(150); };
  const splitId = () => pc(() => window.partcraft.part.features.find((x) => x.type === 'split')?.id);
  const select = async () => { await page.click(`.pc-tree [data-id="${await splitId()}"]`); await built(); };
  const points = (delta) => pc((delta) => {
    const hd = window.partcraft.handles, it = hd.items.find((q) => q.h.kind === 'offset'), k = hd.size();
    const V = it.anchor.constructor, dir = new V(...it.h.dir), grip = it.anchor.clone().addScaledVector(dir, -k * 0.7);
    const scr = (p) => { const q = p.clone().project(hd.view.camera), r = hd.view.canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; };
    return { from: scr(grip), to: scr(grip.clone().addScaledVector(dir, delta)) };
  }, delta);
  async function drag(delta, { release = true } = {}) {
    const p = await points(delta);
    await page.mouse.move(p.from.x, p.from.y); await page.mouse.down();
    await page.mouse.move((p.from.x + p.to.x) / 2, (p.from.y + p.to.y) / 2, { steps: 5 }); await page.mouse.move(p.to.x, p.to.y, { steps: 8 });
    await built();
    const mid = await state();
    if (release) { await page.mouse.up(); await built(); }
    return mid;
  }
  const typeBox = async (sel, text) => { const b = page.locator(sel).first(); await b.fill(text); await b.press('Enter'); await built(); };
  const undo = async () => { await page.keyboard.press('Control+z'); await built(); };

  console.log('\n== 1: Split at the middle, drag the arrow 20 mm, undo');
  await openText(await boxText(100));
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="split"]'); await built();
  await page.locator('[data-props] [data-split-tool]').selectOption('base:right'); await built();
  await select();
  let s = await state();
  ok(s.krn === 'nurbs' && s.status === 'ok' && sizes(s) === '50/50' && s.offset === 0, `built by Exact Solids, two pieces ${sizes(s)}, offset ${s.offset} (${s.message})`);
  ok(s.arrow && s.box === '0 mm' && /Offset of the cut/.test(s.label), `with the Split picked: an arrow on the cut, its box reads "${s.box}" (${s.label})`);
  ok(await page.locator('[data-props] label', { hasText: /^Offset$/ }).count() === 1, 'the panel has an Offset box');
  await page.screenshot({ path: 'tmp/mw703-arrow.png' });
  const u0 = s.undo;
  const mid = await drag(20, { release: false });
  ok(mid.offset === 20 && sizes(mid) === '70/30' && /Dragging the cut/.test(mid.bar), `while dragging: offset ${mid.offset}, pieces ${sizes(mid)} ("${mid.bar}")`);
  await page.screenshot({ path: 'tmp/mw703-drag.png' });
  await page.mouse.up(); await built(); s = await state();
  ok(s.offset === 20 && sizes(s) === '70/30' && s.undo === u0 + 1, `let go: ${sizes(s)}, one undo step (${s.undo - u0}); "${s.bar}"`);
  await undo(); s = await state();
  ok(s.offset === 0 && sizes(s) === '50/50', `Undo: back to ${sizes(s)}`);

  console.log('\n== 2: type 15 beside the grip; Esc during a drag');
  await select();
  await typeBox('[data-handle-box]:not([hidden])', '15'); s = await state();
  ok(s.offset === 15 && sizes(s) === '65/35' && s.box === '15 mm', `typed 15: ${sizes(s)}, box "${s.box}"`);
  const u1 = s.undo;
  const m2 = await drag(-25, { release: false });
  await page.keyboard.press('Escape'); await built(); await page.mouse.up(); await built(); s = await state();
  ok(m2.offset === -10 && s.offset === 15 && sizes(s) === '65/35' && s.undo === u1, `drag to ${m2.offset}, Esc: offset ${s.offset}, ${sizes(s)}, no undo step`);
  await typeBox('[data-props] [data-param-key$=".offset"]', '-15'); s = await state();
  ok(s.offset === -15 && sizes(s) === '65/35' && s.ends.some(([a, b]) => a === -50 && b === -15), `typed -15 in the panel: the cut is on the other side (${JSON.stringify(s.ends)})`);
  await typeBox('[data-handle-box]:not([hidden])', '15');

  console.log('\n== 3: the box made 200 mm long: the cut stays 15 from the Right plane');
  await pc(() => { const p = window.partcraft, sk = p.part.features.find((f) => f.type === 'sketch').sketch; for (const e of sk.entities) if (e.type === 'point' && Math.abs(Math.abs(e.x) - 50) < 1e-9) e.x *= 2; p.rebuild(); });
  await built(); await select(); s = await state();
  ok(s.offset === 15 && JSON.stringify([...s.ends].sort((a, b) => a[0] - b[0])) === '[[-100,15],[15,100]]' && s.arrow, `200 long: pieces ${JSON.stringify(s.ends)}, arrow there`);

  console.log('\n== 4: offset 120 is outside the body');
  await typeBox('[data-props] [data-param-key$=".offset"]', '120'); s = await state();
  ok(s.status === 'ok' && /outside Extrude1: it is kept whole/.test(s.warning) && s.lengths.join() === '200', `warned "${s.warning}", one body ${s.lengths} long`);
  ok((await page.textContent('body')).includes('it is kept whole'), 'the warning is on screen');
  ok(s.arrow, 'the arrow is still offered, so it can be dragged back');
  await page.screenshot({ path: 'tmp/mw703-outside.png' });
  await undo(); s = await state();
  ok(s.offset === 15 && s.lengths.length === 2, `Undo: offset ${s.offset}, two pieces`);

  console.log('\n== 5: save and open again; a file without an offset');
  const txt = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await openText(await boxText(100));
  await openText(txt); s = await state();
  ok(JSON.parse(txt).version === 78 && s.offset === 15 && sizes(s) === '115/85', `file version ${JSON.parse(txt).version}; reopened: offset ${s.offset}, ${sizes(s)}`);
  const old = JSON.parse(txt); delete old.features.find((f) => f.type === 'split').offset; old.version = 8;
  await openText(JSON.stringify(old)); s = await state();
  ok(s.status === 'ok' && s.offset === 0 && sizes(s) === '100/100', `a file without an offset: opens, cut on the plane (${sizes(s)})`);

  console.log('\n== an equation, and equal pieces');
  await select();
  await typeBox('[data-handle-box]:not([hidden])', '=10+10'); s = await state();
  ok(s.offset === 20 && !s.arrow && sizes(s) === '120/80', `=10+10 typed beside the grip: offset ${s.offset}, ${sizes(s)}, no arrow while an equation drives it`);
  await undo(); await select(); s = await state();
  ok(s.offset === 0 && s.arrow, 'Undo: the number and the arrow are back');
  await typeBox('[data-props] [data-param-key$=".pieces"]', '4'); s = await state();
  ok(s.lengths.length === 4 && !s.arrow && await page.locator('[data-props] label', { hasText: /^Offset$/ }).count() === 0, `Pieces 4: ${s.lengths.join()}, no arrow and no Offset box`);
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { ok(false, e.stack || String(e)); await page.screenshot({ path: 'tmp/mw703-failure.png' }).catch(() => {}); }
console.log('  ' + await machine(page));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

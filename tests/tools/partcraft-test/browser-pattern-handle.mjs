#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-pattern-handle.mjs — MW.540 lane 3 on the page (/lab/partcraft): the spacing arrow of a Linear pattern and the angle arrow of a
 * part-turn Circular pattern, on the mesh kernel and with Exact Solids on. Drag the arrow with the mouse (whole mm, the box follows, one
 * undo step), type 12.5 (the arrow moves), Esc puts the value back; save and open again.
 *   tools/gpu-remote/run.sh --session mw540 --lab -- tools/partcraft-test/browser-pattern-handle.mjs     (or here: node <this file>)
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
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  if (exact) await pc(() => window.partcraft.exactReady()); else await built();
}
const mk = (type, extra, step) => pc(async ([type, extra]) => {
  const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
  const part = P.newPart('PatternHandle'), sk = S.newSketch(); S.addRect(sk, [0, 0], [10, 5]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const e = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 4 });
  const p = P.addFeature(part, type, { seeds: [e.id], ...extra });
  window.partcraft.openText(P.toJSON(part), 'MW540h.partcraft.json');
  return p.id;
}, [type, extra]);
const feat = (id) => pc((id) => { const f = window.partcraft.part.features.find((x) => x.id === id); return { spacing: f.spacing, angle: f.angle, undo: window.partcraft.undoDepth, box: document.querySelector('[data-handle-box]:not([hidden])')?.value ?? null, field: document.querySelector(`[data-param-key="${id}.spacing"], [data-param-key="${id}.angle"]`)?.value ?? null, bad: [...window.partcraft.regen.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message) }; }, id);
const grip = () => pc(() => { const hd = window.partcraft.handles, k = hd.size(), a = hd.anchor.clone(); if (hd.h.dir) a.addScaledVector(new a.constructor(...hd.h.dir), -k * 0.7); const q = a.project(hd.view.camera), r = hd.view.canvas.getBoundingClientRect(); return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height }; });
async function suite(label) {
  console.log('\n== ' + label);
  const id = await mk('lpattern', { count: 4, spacing: 20, dir: { kind: 'world', axis: 'x' } });
  await built();
  await page.click(`.pc-tree [data-id="${id}"]`);
  await page.waitForSelector('[data-handle-box]:not([hidden])', { timeout: 8000 });
  let r = await feat(id), u0 = r.undo;
  ok(/^20/.test(r.box || ''), `[${label}] the arrow's box reads ${r.box}`);
  const g = await grip();
  await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(g.x + 20, g.y, { steps: 4 }); await page.mouse.move(g.x + 55, g.y, { steps: 6 });
  const mid = await feat(id); await page.mouse.up(); await built();
  r = await feat(id);
  ok(mid.spacing !== 20 && Number.isInteger(mid.spacing) && r.spacing === mid.spacing, `[${label}] the drag sets whole millimetres: 20 -> ${r.spacing}`);
  ok(parseFloat(r.box) === r.spacing && parseFloat(r.field) === r.spacing, `[${label}] the box (${r.box}) and the panel field (${r.field}) follow`);
  ok(r.undo === u0 + 1 && !r.bad.length, `[${label}] one undo step (${r.undo - u0}); builds: ${r.bad.join()}`);
  await page.screenshot({ path: `tmp/shots/partcraft/mw540-handle-${label}.png` }).catch(() => {});
  await page.fill('[data-handle-box]', '12.5'); await page.press('[data-handle-box]', 'Enter'); await built();
  r = await feat(id);
  ok(r.spacing === 12.5 && /12\.5/.test(r.box || ''), `[${label}] typed 12.5: spacing ${r.spacing}, the arrow's box ${r.box}`);
  const g2 = await grip(); ok(g2.x < g.x + 55, `[${label}] the arrow moved with it (x ${Math.round(g2.x)})`);
  // Esc during a drag puts it back
  await page.mouse.move(g2.x, g2.y); await page.mouse.down(); await page.mouse.move(g2.x + 40, g2.y, { steps: 5 }); await page.keyboard.press('Escape'); await page.mouse.up(); await built();
  r = await feat(id);
  ok(r.spacing === 12.5, `[${label}] Esc in a drag keeps 12.5 (${r.spacing})`);
  // save and open again
  const text = await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); return P.toJSON(window.partcraft.part); });
  await pc((t) => window.partcraft.openText(t, 'again.partcraft.json'), text); await built();
  r = await feat(id); ok(r.spacing === 12.5, `[${label}] opened again: spacing ${r.spacing}`);
  // circular, part of a turn
  const cid = await mk('cpattern', { count: 4, angle: 180, axis: { kind: 'world', axis: 'y' } }); await built();
  await page.click(`.pc-tree [data-id="${cid}"]`).catch(() => {});
  await page.waitForSelector('[data-handle-box]:not([hidden])', { timeout: 8000 });
  r = await feat(cid); ok(/^180/.test(r.box || ''), `[${label}] circular: the arrow's box reads ${r.box}`);
  await page.fill('[data-handle-box]', '120'); await page.press('[data-handle-box]', 'Enter'); await built();
  r = await feat(cid); ok(r.angle === 120 && !r.bad.length, `[${label}] circular: typed 120 -> angle ${r.angle}`);
  const full = await mk('cpattern', { count: 4, angle: 360, axis: { kind: 'world', axis: 'y' } }); await built();
  await page.click(`.pc-tree [data-id="${full}"]`).catch(() => {});
  await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.handles.items.map((q) => q.h.key).join() === 'count'), `[${label}] a full circle has no angle arrow, only the count's (MW.692)`);
}
try {
  await open(false);
  console.log(await machine(page));
  await suite('mesh');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await open(true);
  await suite('exact');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ':\n    ' + problems.join('\n    ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await page.screenshot({ path: 'tmp/shots/partcraft/zz-mw540-failure.png' }).catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

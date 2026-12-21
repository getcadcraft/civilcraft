#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-shape-lock.mjs — MW.678 (lock a body's shape) on the page as it ships, https://getcadcraft.com/lab/partcraft, with the
 * Exact Solids add-on on: two boxes as two bodies; lock the first from its menu; Fillet on its edge is off; Combine subtract with
 * it as the tool; unlock, undo, redo; a through cut, an edit of its own extrude and an assistant's edit are taken back; moving it
 * is not; save and open again.
 *   tools/gpu-remote/run.sh --session mw678 --lab -- tools/partcraft-test/browser-shape-lock.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw678/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, r = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const problems = [];

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel');
    const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}');
    p.off = { ...(p.off || {}), print3d: 'user' }; p.on = { ...(p.on || {}), 'exact-solids': true }; delete p.on.print3d;
    localStorage.setItem(k, JSON.stringify(p));
  } catch { /* no storage */ }
});
const page = await ctx.newPage();
// the shared test account is rate limited when several runs sign in at once: those calls are reported, not counted against the app
page.on('response', (r) => { if (r.status() === 429) console.log('  note 429 ' + new URL(r.url()).pathname); });
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));

const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(400); await pc(() => window.partcraft.built()); };
const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => ({ id: b.id, volume: b.volume, x: b.bbox.min[0] })));
const vol = async (id) => (await bodies()).find((b) => b.id === id)?.volume;
const lockedNow = () => pc(() => Object.entries(window.partcraft.part.bodyInfo || {}).filter(([, e]) => e.shapeLocked).map(([k]) => k).join());
const statusText = () => pc(() => document.body.innerText);
const nfeat = () => pc(() => window.partcraft.part.features.length);
const fillet = () => pc(() => { const b = document.querySelector('.pc-tools [data-cmd="fillet"]'); return { off: b.disabled, title: b.title }; });
const screenOf = (p) => pc((p) => {
  const v = window.partcraft.view, cam = v.camera;
  const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam);
  const r = v.canvas.getBoundingClientRect();
  return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
}, p);
const clickWorld = async (p, o = {}) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y, o); await page.waitForTimeout(250); };
const emptyClick = async () => { await page.keyboard.press('Escape'); const r = await page.locator('.pc-stage canvas').first().boundingBox(); await page.mouse.click(r.x + 14, r.y + r.height - 14); await page.waitForTimeout(250); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"], [data-cmd="undo"]'); await settle(); };
const redo = async () => { await page.click('.pc-tools [data-cmd="redo"], [data-cmd="redo"]'); await settle(); };

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await page.waitForTimeout(700);
  await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close());

  // A = [0,100]×[0,50]×[0,20] (f2, 100000), B = [60,140]×[10,40]×[0,30] (f4, 72000); they share 24000
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Lock');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addRect(b, [60, 10], [140, 40]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: b });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 30, op: 'new' });
    window.partcraft.openText(P.toJSON(part), 'Lock.partcraft.json');
  });
  await settle();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(300);
  ok((await bodies()).length === 2 && near(await vol('f2'), 100000) && near(await vol('f4'), 72000), 'two bodies, 100000 and 72000');

  console.log('\n== 1. lock body 1 from its menu');
  const [mx, my] = await screenOf([20, 25, 20]);
  await page.mouse.click(mx, my, { button: 'right' });
  await page.waitForSelector('[data-body-menu="f2"]', { timeout: 5000 });
  const items = await pc(() => document.querySelector('[data-body-menu="f2"]').innerText);
  ok(/Lock the shape/.test(items), `right-click on body 1: ${items.replace(/\n/g, ' | ')}`);
  await page.click('[data-body-menu="f2"] >> text=Lock the shape');
  await page.waitForTimeout(400);
  ok((await lockedNow()) === 'f2', 'body 1 is locked');
  await emptyClick();
  await page.waitForSelector('[data-body-list]');
  ok(await page.locator('[data-body-row="f2"] [data-body-lock-tag] .bi-lock-fill').count() === 1 && await page.locator('[data-body-row="f4"] [data-body-lock-tag]').count() === 0, 'the Bodies list shows the lock icon on body 1 only');
  ok((await page.textContent('[data-body-lock="f2"]')).trim() === 'Unlock' && (await page.textContent('[data-body-lock="f4"]')).trim() === 'Lock', 'its button says Unlock, the other Lock');

  await page.locator('[data-body-list]').screenshot({ path: path.join(OUT, 'bodies-list.png') });
  await clickWorld([30, 0, 20]);   // the top front edge of body 1
  const pick = await pc(() => window.partcraft.pick?.kind);
  let f = await fillet();
  ok(f.off && /locked/i.test(f.title), `edge of body 1 picked (${pick}): Fillet off, tip "${f.title}"`);
  const panelBtn = await pc(() => { const b = document.querySelector('[data-props] [data-shape-tool="fillet"]'); return b ? { off: b.disabled, title: b.title } : null; });
  ok(panelBtn && panelBtn.off && /locked/i.test(panelBtn.title), `the panel's Fillet button is off too (${panelBtn?.title})`);
  const others = await pc(() => ['chamfer', 'shell', 'hole'].map((c) => document.querySelector(`.pc-tools [data-cmd="${c}"]`)).every((b) => b && b.disabled));
  ok(others, 'Chamfer, Shell and Hole are off as well');
  await shot('locked-edge');
  await emptyClick();
  await clickWorld([125, 10, 30]);   // an edge of body 2
  f = await fillet();
  ok(!f.off && !/locked/i.test(f.title), `edge of body 2: Fillet is on ("${f.title}")`);

  console.log('\n== 2. Combine subtract with body 1 as the tool');
  await emptyClick();
  await page.click('[data-features-menu] > summary'); await page.click('[data-features-menu] [data-cmd="combine"]'); await settle();
  if (await page.locator('[data-combine-apply]').count()) { await page.click('[data-combine-apply]'); await settle(); }   // 0.16 MW.1152: Combine waits for Apply
  let last = await pc(() => window.partcraft.part.features.at(-1));
  ok(last.type === 'combine' && last.target === 'f4' && JSON.stringify(last.tools) === '["f2"]' && last.keep === true, `Combine: body 2 changes, body 1 is the tool and is kept (${last.target} ← ${last.tools}, keep ${last.keep})`);
  ok(await pc(() => document.querySelector('[data-props] select[data-target] option[value="f2"]')?.disabled === true), 'the Target list greys the locked body');
  await page.locator('[data-props] select', { has: page.locator('option[value="intersect"]') }).first().selectOption('cut'); await settle();
  ok(near(await vol('f2'), 100000) && near(await vol('f4'), 48000), `Cut: body 1 stays ${await vol('f2')}, body 2 is ${await vol('f4')} (72000 − 24000)`);
  ok(await pc(() => [...document.querySelectorAll('[data-props] label')].some((l) => /Keep the tool/.test(l.textContent) && l.querySelector('input')?.disabled && l.querySelector('input').checked)), 'Keep the tool bodies is ticked and greyed');
  await shot('combine-tool');

  console.log('\n== 3. unlock, undo, redo');
  await emptyClick();
  await page.click('[data-body-lock="f2"]'); await page.waitForTimeout(300);
  ok((await lockedNow()) === '' && await page.locator('[data-body-lock-tag]').count() === 0, 'one click unlocks');
  await undo();
  ok((await lockedNow()) === 'f2', 'undo: locked again');
  await redo();
  ok((await lockedNow()) === '', 'redo: unlocked');
  await undo();
  ok((await lockedNow()) === 'f2', 'and locked');

  console.log('\n== changes that reach the locked body without being pointed at it');
  const n0 = await nfeat(), v0 = await vol('f2');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const c = S.newSketch(); S.addCircle(c, [20, 25], 5);
    window.partcraft.commit('Cut through', () => { const part = window.partcraft.part; const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: c }); P.addFeature(part, 'extrude', { sketch: s.id, op: 'cut', end: 'through', depth: 100, reverse: true }); });
  });
  await settle();
  ok((await nfeat()) === n0 && near(await vol('f2'), v0), `a through cut into body 1 is taken back (${await nfeat()} features, ${await vol('f2')})`);
  ok(/was taken back/.test(await statusText()), 'and the status line says why');
  await shot('cut-taken-back');
  await pc(() => window.partcraft.selectFeature('f2')); await page.waitForTimeout(300);
  const depth = page.locator('[data-props] input[data-param-key="f2.depth"]').first();
  await depth.fill('25'); await depth.press('Enter'); await settle();
  ok((await pc(() => window.partcraft.part.features.find((x) => x.id === 'f2').depth)) === 20 && near(await vol('f2'), v0), 'typing a new depth into its own Extrude is taken back');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'suggest', 'edit', 'save', 'export'] }));
  const ai = await pc(async () => { try { const r = await window.partcraft.control.call('param_set', { name: 'Extrude1.depth', value: 33 }); return { err: !!r.isError, text: JSON.stringify(r.content).slice(0, 300) }; } catch (e) { return { err: true, text: String(e.message || e) }; } });
  await settle();
  ok(ai.err && /locked/i.test(ai.text) && (await pc(() => window.partcraft.part.features.find((x) => x.id === 'f2').depth)) === 20, `an assistant's edit is refused with the reason: ${ai.text}`);

  console.log('\n== moving it as a whole is allowed');
  const x0 = (await bodies()).find((b) => b.id === 'f2').x, n1 = await nfeat();
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.commit('Move body', () => P.addFeature(window.partcraft.part, 'movebody', { bodies: ['f2'], mode: 'translate', dx: -250 })); });
  await settle();
  const x1 = (await bodies()).find((b) => b.id === 'f2')?.x;
  ok((await nfeat()) === n1 + 1 && near(x1, x0 - 250, 1e-6) && near(await vol('f2'), v0), `Move body 250 mm: kept (x ${x0} → ${x1})`);
  await undo();

  console.log('\n== 3b. save and open again');
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.__saved = P.toJSON(window.partcraft.part); });
  const saved = await pc(() => JSON.parse(window.__saved));
  ok(saved.bodyInfo?.f2?.shapeLocked === true && saved.version >= 75, `the file holds the lock (version ${saved.version})`);
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.partcraft.openText(P.toJSON(P.newPart('Empty')), 'Empty.partcraft.json'); });
  await settle();
  await pc(() => window.partcraft.openText(window.__saved, 'Lock.partcraft.json'));
  await settle(); await emptyClick();
  ok((await lockedNow()) === 'f2' && await page.locator('[data-body-row="f2"] [data-body-lock-tag]').count() === 1, 'opened again: still locked, with the icon');
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'), part = window.partcraft.part; window.partcraft.commit('Depth', () => { part.features.find((x) => x.id === 'f2').depth = 40; }); });
  await settle();
  ok(near(await vol('f2'), v0), 'the lock holds in the opened file');
  await shot('reopened');
  await page.click('[data-body-lock="f2"]'); await page.waitForTimeout(300);
  await pc(() => { const part = window.partcraft.part; window.partcraft.commit('Depth', () => { part.features.find((x) => x.id === 'f2').depth = 40; }); });
  await settle();
  ok(near(await vol('f2'), 200000), `unlocked, the same change goes through (${await vol('f2')})`);
  console.log('\n== a part of one body');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('One'), a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    window.partcraft.openText(P.toJSON(part), 'One.partcraft.json');
  });
  await settle(); await emptyClick();
  await page.click('[data-body-lock="f2"]'); await page.waitForTimeout(400);
  ok((await lockedNow()) === 'f2' && await page.locator('[data-part-look] [data-body-lock-tag]').count() === 1, 'one body: Lock under See-through and picking');
  const off = await pc(() => ['fillet', 'chamfer', 'shell', 'hole', 'cut-extrude'].map((c) => document.querySelector(`.pc-tools [data-cmd="${c}"]`)?.disabled));
  ok(off.every((x) => x === true), `every body locked, nothing picked: Fillet, Chamfer, Shell, Hole and Cut are off (${off})`);
  await shot('one-body');
  await page.click('[data-body-lock="f2"]'); await page.waitForTimeout(400);
  const on = await pc(() => ['fillet', 'cut-extrude'].map((c) => document.querySelector(`.pc-tools [data-cmd="${c}"]`)?.disabled));
  ok((await lockedNow()) === '' && on.every((x) => x === false), 'unlocked: on again');
  console.log('\n== Exact Solids off');
  await page.click('[data-body-lock="f2"]'); await page.waitForTimeout(300);
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.__saved = P.toJSON(window.partcraft.part); });
  const w2 = await ctx.browser().newContext({ viewport: { width: 1440, height: 900 } });
  await w2.addCookies(labCookie());
  await w2.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; delete p.on['exact-solids']; delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
  const p2 = await w2.newPage();
  p2.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await p2.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await p2.waitForTimeout(1000);
  await p2.evaluate((t) => { document.querySelector('dialog[data-autosave-dialog]')?.close(); window.partcraft.openText(t, 'One.partcraft.json'); }, await pc(() => window.__saved));
  await p2.evaluate(() => window.partcraft.built()); await p2.waitForTimeout(1500);
  ok(/lock is not checked while Exact Solids is off/.test(await p2.evaluate(() => document.body.innerText)), 'with the add-on off, the status line says the lock is not checked');
  await w2.close();
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); await shot('failed').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

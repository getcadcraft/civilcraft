#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-elev-crop.mjs — MW.1043 on the real /lab/bimcraft page: the crop frame of an open section and of the north elevation.
 *   1 Crop: a dashed frame with eight handles round the whole drawing   2 drag the left handle: cropped, multiple of 10, undo / redo
 *   3 Crop on again: whole building, veiled; a corner dragged outward grows the crop   4 Esc in a drag writes nothing; Esc again turns Crop off
 *   5 an edge stops 100 mm short of its opposite   6 Looks this far   7 a scope box locks the frame; Use a crop of its own, one undo
 *   8 the north elevation: Crop works, no depth box
 *   tools/gpu-remote/run.sh --session elevcrop --lab -- tools/bimcraft-test/browser-elev-crop.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc } from './ifc-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/shots/elevcrop'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const t0 = Date.now();
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1300 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-workspace', 'standard'], ['cc-fit', 'never'], ['bimcraft.units', 'mm']]) localStorage.setItem(k, v); performance.setResourceTimingBufferSize(5000); } catch (e) { /* another origin */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const wait = (ms = 400) => page.waitForTimeout(ms);
const ev = (f, a) => page.evaluate(f, a);
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 120000 }).then(() => wait(200));
const click = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);
const go = async (sel) => { await click(sel); await wait(); await settled(); };
const at = (x, y) => ev(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await wait(80); };
const tool = async (name) => { await click('[data-mtool="' + name + '"]'); await wait(250); };
const frame = async () => { await ev(() => { const v = window.bimcraftPlan.view; v.resize(); v.fitPage({ x0: -5000, y0: -5000, x1: 27000, y1: 17000 }); v.render(); }); await wait(300); };
/** What the open elevation or section draws: its bounds, grids, match lines, scale. */
const viewNow = () => ev(() => { const v = window.bimcraftElevEdit.state.view; return v ? { b: v.bounds, crop: v.crop || null, grids: (v.grids || []).map((g) => ({ tag: g.tag, x: g.x, y0: g.y0 ?? null, y1: g.y1 ?? null })), match: (v.notes || []).filter((n) => n.t === 'match').map((n) => n.text), lines: v.lines.length } : null; });
const openView = async (sel) => { await go(sel); await page.waitForFunction(() => !!window.bimcraftElevEdit.state.view, null, { timeout: 90000 }); await wait(500); return viewNow(); };
const closeView = async () => { await ev(() => document.querySelector('[data-ev-close]')?.click()); await wait(400); };
const width = (v) => (v?.b ? Math.round(v.b.x1 - v.b.x0) : null);
/** The view's settings as the served module works them out (what the sheets draw). */

const ownCrop = (key) => ev(async (k) => {
  const src = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/scope-views\.js(\?|$)/.test(n));
  const [PV, MW] = await Promise.all([import(src.replace('scope-views.js', 'projected-views.js')), import(src.replace('scope-views.js', 'model-write.js'))]);
  const ed = window.bimcraftLive.editor;
  return PV.readOwnProjectedView(new MW.ModelWriter(ed.W, ed.api, ed.mid), k).crop;
}, key);
const depthOf = (guid) => ev(async (g) => {
  const src = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/scope-views\.js(\?|$)/.test(n));
  const [RS, MW] = await Promise.all([import(src.replace('scope-views.js', 'res-sheets.js')), import(src.replace('scope-views.js', 'model-write.js'))]);
  const ed = window.bimcraftLive.editor;
  return RS.readSectionLines(new MW.ModelWriter(ed.W, ed.api, ed.mid)).find((s) => s.guid === g)?.depth;
}, guid);
const handle = (h) => ev((h) => { const e = document.querySelector('[data-ev-crop-h="' + h + '"]'); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, h);
const frameNow = () => ev(() => document.querySelector('[data-ev-crop-frame]')?.dataset.evCropFrame?.split(',').map(Number) || null);
const dragH = async (h, dx, dy, { release = true } = {}) => {
  const [x, y] = await handle(h);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 3 }); await page.mouse.move(x + dx, y + dy, { steps: 3 });
  if (release) { await page.mouse.up(); await wait(900); await settled(); }
};
const undo = async () => { await click('[data-undo]'); await wait(700); await settled(); };
const redo = async () => { await ev(() => { document.activeElement?.blur?.(); document.body.focus(); }); await page.keyboard.press('Control+y'); await wait(900); await settled(); };
const viewCrop = () => ev(() => window.bimcraftElevEdit.state.view?.crop || null);
const lines = () => ev(() => (window.bimcraftElevEdit.state.view?.lines || []).length);
const cropOn = async (on) => { const pressed = await ev(() => document.querySelector('[data-ev-crop]').getAttribute('aria-pressed') === 'true'); if (pressed !== on) { await click('[data-ev-crop]'); await wait(900); await settled(); } };
const focusStage = () => ev(() => document.querySelector('.bc-ev-stage')?.focus());
const settingsOf = (key) => ev(async (k) => {
  const src = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/scope-views\.js(\?|$)/.test(n));
  const [SV, MW] = await Promise.all([import(src), import(src.replace('scope-views.js', 'model-write.js'))]);
  const L = window.bimcraftLive, ed = L.editor, WebIFC = ed.W;
  const s = SV.viewSettings(new MW.ModelWriter(WebIFC, ed.api, ed.mid), k);
  return { scale: s.scale, crop: s.crop, box: s.box, miss: s.miss };
}, key);
const newModel = async () => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 90000 }).catch(() => {});
  if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 120000 });
  await settled(); await wait(400);
};
const loadFile = async (bytes, name) => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 90000 });
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 120000 });
  await wait(1500);
  await ev(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.$('[data-pb-plan]'))) await click('[data-model-toggle]');
  await page.waitForSelector('[data-pb-plan]', { state: 'attached', timeout: 60000 });
  await settled();
};

try {
  await newModel();
  console.log('== ' + await machine(page));
  const levels = await ev(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  const [L1, L2] = levels;
  await go('[data-pb-plan="' + L1.guid + '"]');
  await click('[data-model-layout="plan"]').catch(() => {}); await wait(600);
  await frame();
  await tool('wall');
  for (const p of [[0, 0], [20000, 0], [20000, 12000], [0, 12000], [0, 0]]) await planClick(...p);
  await wait(1500); await settled();
  await page.keyboard.press('Escape'); await tool('select'); await wait(800); await settled();
  await frame(); await tool('section');
  await planClick(-3000, 6000); await planClick(23000, 6000); await wait(1200); await settled();
  await tool('select');
  const secGuid = await ev(() => document.querySelector('[data-pb-section]')?.dataset.pbSection);
  ok(!!secGuid, 'walls and a section across the building');
  const KEY = 'section:' + secGuid, SEC = '[data-pb-section="' + secGuid + '"]';

  // ---- 1 the frame
  const whole = await openView(SEC);
  ok(await ev(() => !!document.querySelector('[data-ev-crop]')) && await ev(() => !!document.querySelector('[data-ev-depth]')), 'the section has Crop and Looks this far');
  await cropOn(true);
  const hs = await ev(() => [...document.querySelectorAll('[data-ev-crop-h]')].map((e) => e.dataset.evCropH).sort());
  const f0 = await frameNow();
  ok(hs.length === 8 && !!f0, 'Crop on: a frame with eight handles', [hs, f0]);
  ok(await ev(() => !!document.querySelector('[data-ev-crop-veil]')), 'the outside is veiled');
  ok(f0 && Math.abs(f0[0] - whole.b.x0) < 20 && Math.abs(f0[2] - whole.b.x1) < 20, 'the frame lies round the whole drawing', [f0, whole.b]);
  await shot('1-frame');

  // ---- 2 drag the left handle in
  await dragH('l', 150, 0);
  const own = await ownCrop(KEY);
  ok(!!own && own[0] % 10 === 0 && own[0] > f0[0] + 100, 'left handle dragged in: the crop has four figures, the left a multiple of 10', own);
  await cropOn(false);
  const vc = await viewCrop();
  ok(!!vc && Math.abs(vc.x0 - own[0]) < 1, 'Crop off: the view is cropped there', [vc, own]);
  const crop1 = own;
  await undo();
  ok((await ownCrop(KEY)) === null, 'Ctrl+Z (one step): the crop is gone');
  await redo();
  ok(JSON.stringify(await ownCrop(KEY)) === JSON.stringify(crop1), 'redo: back', await ownCrop(KEY));

  // ---- 3 grow by a corner
  await cropOn(true);
  const f1 = await frameNow();
  ok(Math.abs(f1[0] - crop1[0]) < 1 && await ev(() => document.querySelectorAll('[data-ev-crop-h]').length === 8), 'Crop on again: the frame is the crop', f1);
  await dragH('bl', -250, 120);
  const g1 = await ownCrop(KEY);
  ok(g1[0] < crop1[0] && g1[1] < crop1[1], 'a corner dragged outward: the crop grows', [g1, crop1]);

  // ---- 4 Esc in a drag
  await focusStage();
  await dragH('r', -200, 0, { release: false });
  await page.keyboard.press('Escape'); await wait(500);
  await page.mouse.up(); await wait(900); await settled();
  ok(JSON.stringify(await ownCrop(KEY)) === JSON.stringify(g1), 'Esc in a drag: nothing written', await ownCrop(KEY));
  ok(await ev(() => document.querySelector('[data-ev-crop]').getAttribute('aria-pressed') === 'true') && await ev(() => !!window.bimcraftElevEdit.state.dlg), 'Esc in a drag keeps Crop on and the view open');
  await focusStage(); await page.keyboard.press('Escape'); await wait(600);
  ok(await ev(() => document.querySelector('[data-ev-crop]').getAttribute('aria-pressed') === 'false') && await ev(() => !!window.bimcraftElevEdit.state.dlg), 'Esc again: Crop is off');

  // ---- 5 the minimum
  await cropOn(true);
  const f2 = await frameNow();
  await dragH('l', 5000, 0);
  const m = await ownCrop(KEY);
  ok(m && Math.abs((m[2] - m[0]) - 100) < 1, 'an edge dragged past its opposite stops 100 mm short', m);
  await undo();
  await cropOn(false);

  // ---- 6 depth
  const n0 = await lines();
  await page.fill('[data-ev-depth]', '4000 mm'); await page.press('[data-ev-depth]', 'Enter'); await wait(1200); await settled();
  const n1 = await lines();
  ok((await depthOf(secGuid)) === 4000, 'Looks this far 4000: the section line holds 4000', await depthOf(secGuid));
  ok(n1 < n0, 'what lies further behind is not drawn', [n0, n1]);
  await page.fill('[data-ev-depth]', '0'); await page.press('[data-ev-depth]', 'Enter'); await wait(1200); await settled();
  ok((await depthOf(secGuid)) === 0 && (await lines()) === n0, 'typed 0: everything again', [await depthOf(secGuid), await lines()]);
  await closeView();

  // ---- 7 a scope box
  await frame(); await tool('scopebox');
  await planClick(-1000, -1000); await planClick(10000, 13000); await wait(800); await settled();
  await go('[data-pb-scopebox="box-1"]');
  await page.fill('[data-sb-name]', 'Wing A');
  await page.click('[data-sb-ok]'); await wait(800); await settled();
  // clear the own crop first so only the box is left, then follow the box
  await go('[data-pb-projected="' + KEY + '"]');
  await page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-1');
  await page.click('[data-pj-save]'); await wait(1500); await settled();
  await openView(SEC);
  await cropOn(true);
  const hint = await ev(() => document.querySelector('[data-ev-hint]')?.textContent || '');
  ok(/Wing A/.test(hint) && await ev(() => document.querySelectorAll('[data-ev-crop-h]').length === 0) && await ev(() => !!document.querySelector('[data-ev-crop-own]')), 'a scope box crop: the frame is locked and the hint names the box', hint);
  const boxCrop = (await settingsOf(KEY)).crop, ownBefore = await ownCrop(KEY);
  await click('[data-ev-crop-own]'); await wait(1200); await settled();
  const after = await settingsOf(KEY);
  ok(after.box === null && !!(await ownCrop(KEY)) && await ev(() => document.querySelectorAll('[data-ev-crop-h]').length === 8), 'Use a crop of its own: handles appear, the view no longer follows the box', [after.box, await ownCrop(KEY)]);
  await undo();
  const back = await settingsOf(KEY);
  ok(back.box === 'box-1' && JSON.stringify(await ownCrop(KEY)) === JSON.stringify(ownBefore) && JSON.stringify(back.crop) === JSON.stringify(boxCrop), 'ONE Ctrl+Z restores the scope box crop', [back.box, back.crop, boxCrop]);
  await closeView();

  // ---- 8 the north elevation
  await go('[data-pb-plan="' + L1.guid + '"]');
  await openView('[data-pb-elev="north"]');
  ok(await ev(() => !!document.querySelector('[data-ev-crop]') && !document.querySelector('[data-ev-depth]')), 'the north elevation has Crop and no depth box');
  await cropOn(true);
  await dragH('t', 0, 60);
  const en = await ownCrop('elevation:north');
  ok(!!en && en[3] % 10 === 0, 'north elevation: a drag writes its crop', en);
  await closeView();
} catch (e) {
  ok(false, 'the run stopped', e.message.slice(0, 600));
  await shot('stopped').catch(() => {});
}
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
console.log(`\n${pass} ok, ${fail} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
await browser.close();
process.exit(fail ? 1 : 0);

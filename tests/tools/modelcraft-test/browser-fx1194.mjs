#!/usr/bin/env node
// gpu-with: tools/modelcraft-test
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1194.mjs: ModelCraft ground grid (FX.1194): on in a new model by default, Settings > ModelCraft > New models turns that
 * off (kept after a reload, the open model unchanged), the corner switch for the open model, the cell under the pointer on the
 * ground, the line to the ground from a face or from the air, nothing of grid or cue in a picture or the file. Dark and light.
 *   tools/gpu-remote/run.sh --session fx1194 --lab --timeout 600 -- tools/modelcraft-test/browser-fx1194.mjs
 */
import { start, ok } from './mw-1209-lib.mjs';
const T = await start();
const { ev, frame, shot, page } = T;
const st = () => ev(() => ({ on: !!window.modelcraft.view.ui().floorGrid, pressed: document.querySelector('[data-grid-btn]')?.getAttribute('aria-pressed'), menu: document.querySelector('[data-floor-grid]')?.getAttribute('aria-checked'), step: window.modelcraft.view.floorStep, setting: window.modelcraft.settings.newGrid, box: document.querySelector('input[name="mcNewGrid"]')?.checked }));
// a fresh profile (a new browser context): no stored settings
let s = await st();
ok(s.on && s.pressed === 'true' && s.menu === 'true' && s.step > 0 && s.setting === true, 'fresh profile: the new model shows the grid', JSON.stringify(s));
ok(await ev(() => !!document.querySelector('[data-grid-btn]') && document.querySelector('[data-grid-btn]').getBoundingClientRect().width > 10), 'the corner switch is visible');
await ev(() => window.__box([0, 0, 0], [2, 2, 1]));
await frame();
await shot('grid-on');
await ev(() => { document.documentElement.dataset.space = 'paper'; }); await frame();
await shot('grid-on-paper');
await ev(() => { document.documentElement.dataset.space = 'model'; }); await frame();
const cue = (marker) => ev((m) => { const v = window.modelcraft.view; window.modelcraft.host.overlay({ marker: m }); v.draw(); return v.groundCue; }, marker);
let c = await cue({ p: [1.2, 0.7, 0], kind: 'ground' });
ok(c && c.kind === 'ground' && Array.isArray(c.cell), 'on the ground: the cell under the point', JSON.stringify(c));
await shot('cue-ground');
c = await cue({ p: [1, 1, 1], kind: 'face' });
ok(c && c.kind === 'face' && Math.abs(c.height - 1) < 1e-6, 'on a face: line to the ground, different mark', JSON.stringify(c));
await shot('cue-face');
c = await cue({ p: [3, 3, 2.5], kind: 'free' });
ok(c && c.kind === 'air', 'in the air: dashed line, ring', JSON.stringify(c));
c = await cue({ p: [1e6, 0, 0], kind: 'ground' });
ok(!c, 'outside the grid: no cue');
// never in the file or a picture
const file = await ev(() => JSON.stringify(window.modelcraft.file()));
ok(!/floorGrid|floor_grid|groundCue/i.test(file), 'the grid is not in the saved file');
const pic = await ev(async () => { const v = window.modelcraft.view; window.modelcraft.host.overlay({ marker: { p: [1.2, 0.7, 0], kind: 'ground' } }); const calls = []; const orig = v.drawGroundCue; v.drawGroundCue = function (...a) { calls.push(!!this.toPicture); return orig.apply(this, a); }; try { await v.png(1); } finally { v.drawGroundCue = orig; } return { onScreen: calls.filter((x) => !x).length, inPicture: calls.filter((x) => x).length }; });
ok(pic.inPicture === 0 && pic.onScreen >= 1, 'a picture of the view draws no cue (screen draws ' + pic.onScreen + ', picture ' + pic.inPicture + ')');
await ev(() => window.modelcraft.host.overlay(null));
// the grid lines themselves stay out of a picture
const lines = await ev(async () => { const v = window.modelcraft.view, r = v.renderer; const seen = []; const orig = r.render; r.render = function (sc, ...a) { if (sc === v.scene) seen.push(v.extras.children.filter((o) => o.userData.viewOnly).map((o) => o.visible)); return orig.call(this, sc, ...a); }; let from; const png = v.draw; v.draw = function (...a) { const x = png.apply(this, a); from ??= seen.length; return x; }; try { await v.png(1); } finally { r.render = orig; v.draw = png; } return { picture: seen.slice(from, from + 1), screen: seen[from + 1] };   /* the two draws png() makes */ });
ok(lines.picture.length >= 1 && lines.picture.every((p) => p.length === 2 && p.every((x) => !x)) && lines.screen?.length === 2 && lines.screen.every((x) => x), 'a picture draws no grid lines, the screen keeps them', JSON.stringify(lines));
// the corner switch changes the open model only
await page.click('[data-grid-btn]'); await frame(); s = await st();
ok(!s.on && s.pressed === 'false' && s.setting === true, 'corner switch: off for the open model, the setting unchanged', JSON.stringify(s));
const ready = async () => { await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 }); await frame(); };
const newModel = async () => { await ev(() => { window.modelcraft.model.dirty = false; document.querySelector('[data-act="new"]').click(); }); await frame(); };
const openSettings = async () => { await page.click('[data-settings-open]'); await page.click('[data-settings-tab="app"]'); await page.locator('.shell-sec-nav button', { hasText: 'New models' }).click(); await page.locator('input[name="mcNewGrid"]').scrollIntoViewIfNeeded({ timeout: 10000 }); };
const closeSettings = async () => { await page.keyboard.press('Escape'); await frame(); };
await newModel(); s = await st();
ok(s.on && s.step > 0, 'New: the grid is on again', JSON.stringify(s));
await openSettings(); await shot('settings-dark');
ok((await st()).box === true, 'the setting is shown, ticked');
await page.click('input[name="mcNewGrid"]'); await closeSettings(); s = await st();
ok(s.setting === false && s.on, 'turned off: the open model keeps its grid', JSON.stringify(s));
await newModel(); s = await st();
ok(!s.on && s.pressed === 'false' && s.menu === 'false' && s.step === 0, 'New with the setting off: no grid', JSON.stringify(s));
await shot('new-off');
await ev(() => { window.modelcraft.model.dirty = false; }); await page.reload({ waitUntil: 'load' }); await ready(); s = await st();
ok(s.setting === false && s.box === false && !s.on && s.step === 0, 'after a reload the choice is kept: new model without the grid', JSON.stringify(s));
await openSettings(); await page.click('input[name="mcNewGrid"]'); await closeSettings();
await ev(() => { window.modelcraft.model.dirty = false; }); await page.reload({ waitUntil: 'load' }); await ready(); s = await st();
ok(s.setting === true && s.on && s.step > 0, 'turned on again: kept after a reload, grid on', JSON.stringify(s));
// light theme
await ev(() => { document.documentElement.dataset.space = 'paper'; }); await frame();
await shot('new-light');
await openSettings(); await shot('settings-light'); await closeSettings();
await T.finish('fx1194');

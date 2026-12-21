#!/usr/bin/env node
// gpu-with: tools/modelcraft-test
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1194.mjs: ModelCraft floor grid (FX.1194): the corner switch, the choice kept on this computer (not in the file),
 * the cell under the pointer on the ground, the line to the ground from a face or from the air, nothing of it in a picture.
 *   tools/gpu-remote/run.sh --session fx1194 --lab --timeout 600 -- tools/modelcraft-test/browser-fx1194.mjs
 */
import { start, ok } from './mw-1209-lib.mjs';
const T = await start();
const { ev, frame, shot, page } = T;
const st = () => ev(() => ({ on: !!window.modelcraft.view.ui().floorGrid, pressed: document.querySelector('[data-grid-btn]')?.getAttribute('aria-pressed'), menu: document.querySelector('[data-floor-grid]')?.getAttribute('aria-checked'), step: window.modelcraft.view.floorStep, ls: localStorage.getItem('modelcraft.floorGrid') }));
await ev(() => { localStorage.removeItem('modelcraft.floorGrid'); });
let s = await st();
ok(await ev(() => !!document.querySelector('[data-grid-btn]') && document.querySelector('[data-grid-btn]').getBoundingClientRect().width > 10), 'the corner switch is visible');
ok(!s.on && s.pressed === 'false', 'grid off to start (default is the owner\'s call)', JSON.stringify(s));
await ev(() => window.__box([0, 0, 0], [2, 2, 1]));
await page.click('[data-grid-btn]'); await frame(); s = await st();
ok(s.on && s.pressed === 'true' && s.menu === 'true' && s.step > 0 && s.ls === '1', 'one click: grid on, menu entry agrees, kept', JSON.stringify(s));
await shot('grid-on');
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
// kept: reload with it on
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 90000 });
await frame(); s = await st();
ok(s.on && s.pressed === 'true', 'after a reload the grid is still on (kept on this computer)', JSON.stringify(s));
await page.click('[data-grid-btn]'); await frame(); s = await st();
ok(!s.on && s.ls === '0', 'one click: off again', JSON.stringify(s));
await T.finish('fx1194');

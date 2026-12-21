#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-fx1192-esc.mjs: FX.1192 item 1, picking Cylinder (Make tab) then Esc leaves no undo step and no unsaved mark; real keys.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-fx1192-esc.mjs   Run as root. */
import { ok, start, results, problems } from './mw-1209-lib.mjs';
const { page, ev, frame, finish } = await start();
const st = () => ev(() => { const m = window.modelcraft.model; return { undo: m.undoStack.length, defs: m.defs.size, dirty: !!(m.dirty ?? m.isDirty?.()), title: document.title, tool: window.modelcraft.tools.name }; });
const b = await st(); console.log('  before', JSON.stringify(b));
await ev(() => window.ccInput.run('beginner.cylinder')); await frame();
await page.waitForFunction(() => window.modelcraft.tools.name === 'place', null, { timeout: 15000 }).catch(() => {});   // the pick can take a moment on a slow link (the test's own timing)
const a = await st(); console.log('  picked', JSON.stringify(a));
await page.keyboard.press('Escape'); await frame();
const c = await st(); console.log('  after Esc', JSON.stringify(c));
ok(c.undo === b.undo, 'Esc after Cylinder leaves no undo step', JSON.stringify([b.undo, c.undo]));
ok(c.dirty === b.dirty, 'no unsaved mark', JSON.stringify([b.dirty, c.dirty]));
ok(c.defs === b.defs, 'no leftover definition', JSON.stringify([b.defs, c.defs]));
// pick again, click the ground: one step is kept (the shape), Ctrl+Z takes it away
await ev(() => window.ccInput.run('beginner.cylinder')); await frame();
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(box.x, box.y); await page.mouse.move(box.x + 5, box.y + 5); await frame();
await page.mouse.click(box.x + 5, box.y + 5); await frame();
await page.mouse.move(box.x + 60, box.y + 60); await page.mouse.click(box.x + 60, box.y + 60); await frame();
const d = await st(); console.log('  placed', JSON.stringify(d));
ok(d.undo >= 1 && d.dirty, 'placing still counts: undo step and unsaved mark', JSON.stringify(d));
const insts = await ev(() => window.modelcraft.model.root.insts.size);
ok(insts === 1, 'one cylinder placed', String(insts));
await page.keyboard.press('Control+z'); await frame();
const e2 = await ev(() => window.modelcraft.model.root.insts.size);
ok(e2 === 0, 'Ctrl+Z removes it', String(e2));
// pick, switch to another shape, Esc
await ev(() => window.ccInput.run('beginner.box')); await frame();
await ev(() => window.ccInput.run('beginner.cone')); await frame();
await page.keyboard.press('Escape'); await frame();
const bc = await st(); console.log('  box-cone-Esc', JSON.stringify(bc));
ok(bc.undo === 0 && bc.defs === 1 && !bc.dirty, 'box then cone then Esc leaves nothing behind', JSON.stringify(bc));
// the Shapes shelf: open it, pick Cylinder (its tile), Esc: nothing added either
await ev(() => window.ccInput.run('draw.shapes')); await frame();
const sh0 = await st();
const tile = await page.$('[data-sh-pick="shape:cylinder"], [data-sh-pick*="ylinder"]');
if (tile) { await tile.click(); await frame(); }
await page.keyboard.press('Escape'); await frame();
const sh1 = await st();
ok(sh1.undo === sh0.undo && sh1.defs === sh0.defs, 'Shapes shelf: Cylinder then Esc adds no step' + (tile ? '' : ' (no tile found)'), JSON.stringify([sh0, sh1]));
await finish('fx1192-esc');

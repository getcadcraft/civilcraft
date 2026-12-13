#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-model-report-move-fx1103.mjs: FX.1103, the Model report panel at /lab/modelcraft can be moved by its title bar and resized at its corner,
 * stays inside the drawing area, and comes back where it was left when it is opened again.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-model-report-move-fx1103.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start({ viewport: { width: 1440, height: 900 } });
await page.selectOption('[data-units]', 'm');
await ev(() => { for (let i = 0; i < 30; i++) window.__box([i * 3, 0, 0], [i * 3 + 1, 1, 1 + i % 4], i % 2 ? 'group' : 'component'); });
await frame();
const openIt = async () => { await page.click('.mc-tools [data-model-menu] > summary'); await page.click('.mc-tools [data-model-menu] [data-act="model-report"]'); await page.waitForSelector('dialog.mc-mrep[open] [data-mrep="table"]'); await frame(); };
const box = () => ev(() => { const r = document.querySelector('dialog.mc-mrep').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, sx: 0, sy: 0 }; });
await openIt();
const b0 = await box();
console.log('  opened ' + JSON.stringify(b0));
const g = await page.$eval('dialog.mc-mrep .mc-dialog-head', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
await page.mouse.move(g.x, g.y); await page.mouse.down(); await page.mouse.move(g.x - 300, g.y + 60, { steps: 8 }); await page.mouse.up(); await frame();
const b1 = await box();
ok(Math.abs((b1.x - b0.x) + 300) < 3 && Math.abs((b1.y - b0.y) - 60) < 3, 'dragging the title bar moves the panel by the drag', JSON.stringify(b1));
// resize: the corner
await page.mouse.move(b1.x + b1.w - 4, b1.y + b1.h - 4); await page.mouse.down(); await page.mouse.move(b1.x + b1.w + 120, b1.y + b1.h + 20, { steps: 8 }); await page.mouse.up(); await frame();
const b2 = await box();
ok(b2.w > b1.w + 60, 'dragging the lower right corner makes it wider', b1.w + ' -> ' + b2.w);
// far outside: kept inside the drawing area
await page.mouse.move(b2.x + 40, b2.y + 10); await page.mouse.down(); await page.mouse.move(-500, -500, { steps: 5 }); await page.mouse.up(); await frame();
const b3 = await box();
ok(b3.x + b3.w >= 60 && b3.y >= -1, 'a strip of it (the title bar) always stays on the screen', JSON.stringify(b3));
await page.mouse.move(b3.x + 40, b3.y + 10); await page.mouse.down(); await page.mouse.move(b3.x + 200, b3.y + 80, { steps: 5 }); await page.mouse.up(); await frame();
const b4 = await box();
// the panel still works while moved: the table is there and Close works
ok(await ev(() => document.querySelectorAll('dialog.mc-mrep [data-mrep="table"] tbody tr').length) >= 1, 'the report is still drawn in the moved panel');
await page.click('dialog.mc-mrep [data-mrep="close"]'); await frame();
await openIt();
const b5 = await box();
ok(Math.abs(b5.x - b4.x) < 3 && Math.abs(b5.y - b4.y) < 3 && Math.abs(b5.w - b4.w) < 3, 'opened again it is where it was left', JSON.stringify([b4, b5]));
await shot('1103-model-report-moved');
await finish('model-report-move-fx1103');

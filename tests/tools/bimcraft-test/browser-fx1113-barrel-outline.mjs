#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1113-barrel-outline.mjs: FX.1113 in the real /lab page. A barrel roof, and the glazed roof made from it, over a round (24-sided) building and an
 * L-shaped one: the Roof tool places it (no "needs a rectangle" refusal), the file holds BARREL_ROOF cut to the outline (INTERSECTION), the glazed one has panes
 * and bars, and the 3D view draws it (look at shots 1 to 4).
 *   tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1113-barrel-outline.mjs --shots tmp/f1113shots
 */
import { openLab } from './bk-page.mjs';
const L = await openLab({ tag: 'fx1113', units: 'mm', viewport: { width: 1500, height: 1000 } });
const { page, ok, inPage } = L;
const wait = async (ms = 500) => { await page.waitForTimeout(ms); await L.settled(); await page.waitForTimeout(300); };
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(150); await L.settled(); };
const roofs = () => inPage(() => window.bimcraftPlan.state.data.derived.roofs.map((r) => ({ guid: r.guid, id: r.id, shape: r.shape })));
const saveText = () => inPage(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
const status = () => inPage(() => document.querySelector('[data-status]')?.textContent || '');
const ring = (n, a, b) => Array.from({ length: n }, (_, i) => [Math.round(a * Math.cos(2 * Math.PI * i / n)), Math.round(b * Math.sin(2 * Math.PI * i / n))]);
let code = 1;
async function building(name, pts, seed) {
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  if (await page.isVisible('[data-empty] [data-new]')) await L.newBuilding({ name, levels: 1, height: '3000 mm' });
  else {   // a model is open already: File, New building
    await inPage(() => document.querySelector('.bc-left [data-new]').click()); await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
    await L.waitStatus(new RegExp('^New building ' + name)); await wait(1200);
  }
  await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click()); await wait();
  await L.tool('wall'); await L.frame(-8000, -8000, 12000, 10000);
  for (const q of [...pts, pts[0]]) await planClick(q[0], q[1]);
  await page.keyboard.press('Escape'); await wait(600);
  ok((await inPage(() => window.bimcraftPlan.state.data.walls.length)) === pts.length, name + ': ' + pts.length + ' walls drawn');
  await L.tool('roof');
  await page.selectOption('[data-model-rfshape]', 'barrel'); await page.waitForTimeout(300);
  await page.fill('[data-model-rfrise]', '1500'); await page.press('[data-model-rfrise]', 'Enter'); await wait(300);
  await page.fill('[data-model-rfover]', '0'); await page.press('[data-model-rfover]', 'Enter'); await wait(300);
  await planClick(seed[0], seed[1]); await wait(1200);
  const r = await roofs(), st = await status();
  ok(r.length === 1 && r[0].shape?.kind === 'barrel', name + ': a barrel roof is placed over it (not refused)', JSON.stringify(r) + ' | ' + st);
  const txt = await saveText();
  ok(/\.BARREL_ROOF\./.test(txt) && /IFCBOOLEANRESULT\(\.INTERSECTION\./.test(txt), name + ': saved as BARREL_ROOF, cut to the outline');
  await inPage(() => document.querySelector('[data-model-layout="3d"]')?.click()); await wait(1800);
  await L.shot(name + '-1-barrel-3d');
  // glazed: Properties
  await L.tool('select');
  await inPage((id) => { const A = window.bimcraftRes.api; A.host.select([A.kb() + id]); }, r[0].id); await wait(600);
  await page.click('[data-rtab="props"]').catch(() => {});
  await page.waitForSelector('[data-mp-rfglazed]', { state: 'attached', timeout: 20000 });
  await page.locator('[data-mp-rfglazed]').check(); await wait(1500);
  const t2 = await saveText(), panes = (t2.match(/IFCPLATE\(/g) || []).length;
  ok(panes > 10 && /IFCMEMBER\([^;]*'Glazing bars'/.test(t2), name + ': glazed: ' + panes + ' panes and the glazing bars');
  const sh = (await roofs())[0]?.shape;
  ok(sh?.barsAlong > 0 && sh?.barsAcross > 0, name + ': the roof keeps the glazing settings', JSON.stringify(sh));
  await wait(800);
  await L.shot(name + '-2-glazed-3d');
}
try {
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '';   // one outline a page: a second New building waits on a save prompt
  if (!only || only === 'round') await building('Round', ring(24, 4500, 4500), [0, 0]);
  if (!only || only === 'lshape') await building('Lshape', [[0, 0], [9000, 0], [9000, 4000], [4000, 4000], [4000, 8000], [0, 8000]], [2000, 2000]);
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);

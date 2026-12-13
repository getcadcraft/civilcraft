#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-imtaar-1711.mjs — Imtaar's precision fixes in the lab (0.12.2 FX.728 to FX.732, lane imtaar), real mouse and keys, headless.
 * His sequence, in the ribbon layout (the lab's default) and again in the classic layout:
 *   new building; Floor plans > Level 1 in a tab; a rectangle of walls; Delete a wall (gone; Undo brings it back; a pinned wall refuses);
 *   click a dimension of a selected wall and type 3000 (and 10'-0" in an imperial drawing); drag a wall with a typed 1500;
 *   Elevations > North, then back to the floor plan from its tab, from the project browser (double-click and click); grid lines: pick one,
 *   click a figure, type its spacing.
 *   flock /var/lock/cmp-browser.lock node tools/bimcraft-test/browser-imtaar-1711.mjs [--classic] [--shots dir]
 */
import { openLab } from './bk-page.mjs';

const classic = process.argv.includes('--classic');
const layout = classic ? 'classic' : 'docked';
const imperial = process.argv.includes('--imperial');
const L = await openLab({ tag: 'imtaar1711', units: imperial ? 'ftin' : 'mm' });
const { page, ok, inPage } = L;
const near = (a, b, e = 1.5) => Math.abs(a - b) <= e;
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const walls = async () => (await L.walls()).map((w) => ({ ...w, a: w.a.map((v) => Math.round(v * 10) / 10), b: w.b.map((v) => Math.round(v * 10) / 10) }));
const undo = async () => { await inPage(() => document.querySelector('[data-act="undo"]')?.click()); await page.waitForTimeout(700); await L.settled(); };
const evOpen = () => inPage(() => window.bimcraftElevEdit?.state?.key || null);
const planOn = () => inPage(() => { const wrap = document.querySelector('[data-plan-wrap]'); return !!wrap && !wrap.querySelector('[data-ev-dialog]'); });
const errsBefore = () => L.problems.length;
let code = 1;
try {
  await inPage((l) => { try { if (l === 'docked') localStorage.setItem('cc-workspace', 'docked'); else localStorage.removeItem('cc-workspace'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-newhere', 'done'); } catch (e) { /* none */ } }, layout);
  await page.reload({ waitUntil: 'networkidle' });
  const lay = await inPage(() => document.querySelector('main')?.dataset.wsLayout || 'classic');
  ok(lay === layout, 'the ' + layout + ' layout is on', lay);
  console.log('== New building, Level 1, a rectangle of walls');
  await L.newBuilding({ name: 'Imtaar', levels: 2, height: '3000 mm' });
  await page.waitForTimeout(1200);
  if (classic) await inPage(() => document.querySelector('[data-model-layout="plan"]')?.click());
  else { await inPage(() => { document.querySelector('[data-pb-group="plans"]').open = true; }); await page.locator('button[data-pb-plan]').last().dblclick(); await page.waitForTimeout(1000); }
  ok(await inPage(() => window.bimcraftPlan.state.kind) === 'plan', 'a floor plan is open');
  if (!classic) ok(await inPage(() => [...document.querySelectorAll('[role=tab]')].some((t) => /^Level 1/.test(t.textContent.trim()))), 'Level 1 opened in a tab');
  await L.tool('wall'); await L.frame(-6000, -6000, 12000, 10000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) { await L.mouseClick(x, y); await page.waitForTimeout(200); }
  await page.keyboard.press('Escape'); await L.settled(); await L.tool('select');
  await inPage(() => window.bimcraftPlan.view.fit?.()); await page.waitForTimeout(500);
  let W = await walls();
  ok(W.length === 4, 'four walls drawn', W.length);
  const south = () => walls().then((ws) => ws.find((w) => near(w.a[1], ws.reduce((m, x) => Math.min(m, x.a[1], x.b[1]), 1e9), 5) && near(w.b[1], w.a[1], 5)));
  const pickSouth = async () => { const s = await south(); await L.mouseClick((s.a[0] + s.b[0]) / 2, s.a[1]); await page.waitForTimeout(500); return s; };
  await L.shot('01-walls');

  if (imperial) {
    console.log("== a feet-and-inches drawing: 10'-0\"");
    const s0i = await pickSouth();
    const itemsI = await inPage(() => window.bimcraftTempDims.list());
    const sideI = itemsI.find((d) => /^side/.test(d.id));
    ok(!!sideI && /'/.test(sideI.text), 'the figure reads in feet and inches', sideI?.text);
    await page.mouse.click(sideI.x, sideI.y); await page.waitForTimeout(300);
    await page.fill('[data-tdim-input]', "10'-0\""); await page.keyboard.press('Enter'); await page.waitForTimeout(700); await L.settled();
    const Wi = await walls();
    const mi = Wi.find((w) => near(w.a[1], w.b[1], 3) && near(w.a[1], 4000 - 3048, 2));
    ok(!!mi, "typing 10'-0\" put the wall 3048 mm from the far wall", JSON.stringify(Wi.map((w) => [w.a, w.b])));
    await L.shot('12-imperial');
    const real = L.problems.filter((p) => !/favicon|ERR_ABORTED|429|connect-auto|Too Many/i.test(p));
    ok(real.length === 0, 'no console errors', real.slice(0, 3).join(' | '));
    code = 0;
    throw Object.assign(new Error('done'), { done: true });
  }
  console.log('== FX.728 Delete on a selected wall');
  let s0 = await pickSouth();
  ok(await inPage(() => window.bimcraftVis?.viewer?.()?.selection?.size ?? window.bimcraftPlan.view.selection.size) === 1, 'one wall is selected');
  await page.keyboard.press('Delete'); await page.waitForTimeout(700); await L.settled();
  W = await walls();
  ok(W.length === 3, 'Delete removed the selected wall', W.length);
  await L.shot('02-deleted');
  await undo();
  W = await walls();
  ok(W.length === 4, 'one Undo brings the wall back', W.length);
  const chg = (await L.changes()).length;
  s0 = await pickSouth();
  await page.keyboard.press('Delete'); await page.waitForTimeout(700); await L.settled();
  ok((await L.changes()).length === chg + 1, 'the delete is one undo step', (await L.changes()).length - chg);
  await undo();
  // a pinned wall refuses
  await pickSouth();
  await inPage(() => (document.querySelector('.ws-tool[data-ws-command="pin"]') || document.querySelector('[data-mod-run="pin"]'))?.click()); await page.waitForTimeout(600); await L.settled();
  ok(await inPage(() => window.bimcraftModify?.pinState?.().pinned) === 1, 'the wall is pinned');
  await page.keyboard.press('Delete'); await page.waitForTimeout(700); await L.settled();
  ok((await walls()).length === 4 && /pinned/i.test(await status()), 'Delete refuses a pinned wall with the pin message', await status());
  await L.shot('03-pinned-refused');
  console.log('== FX.729 click a dimension of the selected wall and type');
  // the pinned wall refuses a typed figure too
  await pickSouth();
  let items = await inPage(() => window.bimcraftTempDims.list());
  const side = items.find((d) => /^side/.test(d.id));
  ok(!!side, 'the selected wall shows the distance to the next parallel wall', JSON.stringify(items.map((d) => d.id + ':' + d.text)));
  await page.mouse.click(side.x, side.y); await page.waitForTimeout(400);
  ok(await inPage(() => !!document.querySelector('[data-tdim-input]')), 'clicking the figure opens a field on it');
  ok(await inPage(() => { const i = document.querySelector('[data-tdim-input]'); return getComputedStyle(i).backgroundColor === 'rgb(255, 255, 255)'; }), 'the field is white');
  await L.shot('04-field');
  await page.fill('[data-tdim-input]', '3000'); await page.keyboard.press('Enter'); await page.waitForTimeout(600); await L.settled();
  ok(/pinned/i.test(await status()), 'a pinned wall refuses the typed figure', await status());
  W = await walls(); ok(near(W.find((w) => near(w.a[1], s0.a[1], 5) && near(w.b[1], s0.b[1], 5)).a[1], s0.a[1], 1), 'and did not move');
  await inPage(() => (document.querySelector('.ws-tool[data-ws-command="unpin"]') || document.querySelector('[data-mod-run="unpin"]'))?.click()); await page.waitForTimeout(500); await L.settled();
  await pickSouth();
  items = await inPage(() => window.bimcraftTempDims.list());
  const side2 = items.find((d) => /^side/.test(d.id));
  // Esc cancels
  await page.mouse.click(side2.x, side2.y); await page.waitForTimeout(300);
  await page.fill('[data-tdim-input]', '2000'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(await inPage(() => !document.querySelector('[data-tdim-input]')), 'Esc closes the field');
  W = await walls(); ok(near(W.find((w) => near(w.a[1], s0.a[1], 5) && near(w.b[1], s0.b[1], 5)).a[1], s0.a[1], 1), 'and changes nothing');
  // a nonsense value is refused in words
  await page.mouse.click(side2.x, side2.y); await page.waitForTimeout(300);
  await page.fill('[data-tdim-input]', 'abc'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  ok(/length/i.test(await status()), 'text that is not a length is refused in words', await status());
  await page.keyboard.press('Escape');
  // the real edit
  const c1 = (await L.changes()).length;
  await page.mouse.click(side2.x, side2.y); await page.waitForTimeout(300);
  await page.fill('[data-tdim-input]', '3000'); await page.keyboard.press('Enter'); await page.waitForTimeout(700); await L.settled();
  W = await walls();
  const moved = W.find((w) => near(w.a[1], s0.a[1] + 1000, 3) && near(w.b[1], s0.a[1] + 1000, 3));
  ok(!!moved, 'typing 3000 moved the wall so the distance to the far wall is 3000', JSON.stringify(W.map((w) => [w.a, w.b])));
  const far = W.find((w) => near(w.a[1], 4000, 3) && near(w.b[1], 4000, 3));
  ok(far && moved && near(far.a[1] - moved.a[1], 3000, 1), 'measured: 3000 between them', moved && far ? far.a[1] - moved.a[1] : '');
  ok(W.every((w) => [w.a, w.b].every((q) => W.some((x) => x !== w && [x.a, x.b].some((r) => near(r[0], q[0], 2) && near(r[1], q[1], 2))))), 'the joined walls followed (the four walls still meet at their corners)');
  ok((await L.changes()).length === c1 + 1, 'one undo step', (await L.changes()).length - c1);
  await L.shot('05-typed-3000');
  await undo();
  W = await walls(); ok(!!W.find((w) => near(w.a[1], s0.a[1], 3) && near(w.b[1], s0.a[1], 3)), 'Undo puts the wall back');
  // the length figure the plan shows
  await pickSouth();
  items = await inPage(() => window.bimcraftTempDims.list());
  const len = items.find((d) => d.id.startsWith('shown:') && near(d.value, 6000, 2) && d.y > 0);
  const lens = items.filter((d) => d.id.startsWith('shown:') && near(d.value, 6000, 2));
  ok(lens.length >= 1, 'the plan\'s length figures are clickable', lens.length);
  // pick the figure that belongs to the selected wall: it is the one nearest below the wall (south)
  const southFig = lens.sort((a, b) => b.y - a.y)[0];
  await page.mouse.click(southFig.x, southFig.y); await page.waitForTimeout(300);
  ok(await inPage(() => !!document.querySelector('[data-tdim-input]')), 'clicking a length figure opens the field');
  await page.fill('[data-tdim-input]', '5000'); await page.keyboard.press('Enter'); await page.waitForTimeout(700); await L.settled();
  W = await walls();
  ok(W.some((w) => near(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 5000, 2)), 'typing 5000 made that wall 5000 long', W.map((w) => Math.round(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]))).join());
  await L.shot('06-length-5000');
  await undo();
  W = await walls(); ok(W.filter((w) => near(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), 6000, 2)).length === 2, 'Undo gives the 6000 back');
  console.log('== FX.730 a typed distance while dragging a wall');
  s0 = await pickSouth();
  const [gx, gy] = await L.at((s0.a[0] + s0.b[0]) / 2, s0.a[1]);
  await page.mouse.move(gx, gy); await page.mouse.down(); await page.mouse.move(gx, gy - 40, { steps: 6 }); await page.waitForTimeout(300);
  await page.keyboard.type('1500'); await page.waitForTimeout(300);
  ok(await inPage(() => /1500/.test(window.bimcraftPlan.view.overlay?.hud?.text || '')), 'the typed number shows in the readout');
  await L.shot('07-drag-typed');
  await page.keyboard.press('Enter'); await page.waitForTimeout(500); await page.mouse.up(); await page.waitForTimeout(700); await L.settled();
  W = await walls();
  ok(W.some((w) => near(w.a[1], s0.a[1] + 1500, 2) && near(w.b[1], s0.a[1] + 1500, 2)), 'Enter put the wall exactly 1500 along the drag', JSON.stringify(W.map((w) => [w.a[1], w.b[1]])));
  await undo();
  W = await walls(); ok(W.some((w) => near(w.a[1], s0.a[1], 2) && near(w.b[1], s0.a[1], 2)), 'Undo puts it back');

  console.log('== FX.731 Elevations > North, then the floor plan again');
  await inPage(() => { document.querySelector('[data-pb-group="elev"]').open = true; });
  await page.click('[data-pb-elev="north"]'); await page.waitForTimeout(900);
  ok((await evOpen()) === 'elevation:north', 'the north elevation opens');
  await L.shot('08-elevation');
  const planFrom = async (how, label) => {
    if (how === 'tab') { const tabs = await page.$$('[role=tab]'); for (const t of tabs) { if (/^Level 1/.test((await t.textContent()).trim()) && await t.isVisible()) { await t.click(); break; } } }
    else if (how === 'dblclick') await page.locator('button[data-pb-plan]').last().dblclick();
    else await page.locator('button[data-pb-plan]').last().click();
    await page.waitForTimeout(700); await L.settled();
    ok((await evOpen()) === null && await planOn(), 'the floor plan opens from ' + label, await evOpen());
  };
  if (!classic) {
    await planFrom('tab', 'its tab');
    await page.click('[data-pb-elev="north"]'); await page.waitForTimeout(700);
    ok((await evOpen()) === 'elevation:north', 'north again');
    await planFrom('dblclick', 'the project browser (double-click)');
    await page.click('[data-pb-elev="north"]'); await page.waitForTimeout(700);
    await planFrom('click', 'the project browser (one click)');
  } else {
    await planFrom('click', 'the project browser');
  }
  // the elevation symbol on the plan
  await L.frame(-6000, -6000, 12000, 10000);
  const mk = await inPage(() => { const s = window.bimcraftPlan.view.scene.symbols.find((x) => x.key === 'elevmark:north'); if (!s) return null; const xs = s.poly.map((q) => q[0]), ys = s.poly.map((q) => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; });
  if (mk) { await L.mouseClick(...mk); await page.waitForTimeout(900); ok((await evOpen()) === 'elevation:north', 'the north symbol on the plan opens the north view'); await planFrom(classic ? 'click' : 'tab', classic ? 'the project browser' : 'its tab'); }
  else ok(false, 'the north symbol is on the plan');
  await inPage(() => document.querySelector('[data-pb-rcp]')?.click()); await page.waitForTimeout(600);
  await page.click('[data-pb-elev="north"]'); await page.waitForTimeout(600);
  await inPage(() => document.querySelector('[data-pb-rcp]')?.click()); await page.waitForTimeout(600);
  ok((await evOpen()) === null, 'a ceiling plan row still takes the pane back');
  await planFrom(classic ? 'click' : 'dblclick', 'the project browser after a ceiling plan');
  await L.shot('09-back-on-plan');

  console.log('== FX.732 grid lines');
  await L.tool('grid'); await page.waitForTimeout(300);
  for (const [a, b] of [[[0, -2000], [0, 6000]], [[3000, -2000], [3000, 6000]], [[7000, -2000], [7000, 6000]]]) { await L.mouseClick(...a); await page.waitForTimeout(200); await L.mouseClick(...b); await page.waitForTimeout(300); await L.settled(); }
  await page.keyboard.press('Escape'); await L.tool('select'); await L.settled();
  const axes = () => inPage(() => (window.bimcraftGrids.state.grids?.find((g) => g.own)?.axes || []).map((x) => ({ tag: x.tag, x: Math.round(x.a[0] * 10) / 10 })));
  ok((await axes()).length === 3, 'three grid lines drawn', JSON.stringify(await axes()));
  await L.mouseClick(3000, 2000); await page.waitForTimeout(600);
  ok(await inPage(() => window.bimcraftGrids.pickedAxes().map((x) => x.tag).join()) === '2', 'a grid line is picked');
  items = await inPage(() => window.bimcraftTempDims.list());
  const gi = items.filter((d) => d.id.startsWith('grid'));
  ok(gi.length === 2 && gi.some((d) => near(d.value, 3000, 2)) && gi.some((d) => near(d.value, 4000, 2)), 'picking it shows the spacing to the lines each side (3000 and 4000)', JSON.stringify(gi.map((d) => d.text)));
  await L.shot('10-grid-picked');
  const g3 = gi.find((d) => near(d.value, 3000, 2));
  const c2 = (await L.changes()).length;
  await page.mouse.click(g3.x, g3.y); await page.waitForTimeout(400);
  await page.fill('[data-tdim-input]', '2500'); await page.keyboard.press('Enter'); await page.waitForTimeout(700); await L.settled();
  const A2 = await axes();
  ok(A2.some((a) => a.tag === '2' && near(a.x, 2500, 2)) && A2.some((a) => a.tag === '1' && near(a.x, 0, 2)) && A2.some((a) => a.tag === '3' && near(a.x, 7000, 2)), 'typing 2500 set the spacing to line 1; the other lines stayed', JSON.stringify(A2));
  ok((await L.changes()).length === c2 + 1, 'one undo step', (await L.changes()).length - c2);
  await L.shot('11-grid-2500');
  await undo();
  ok((await axes()).some((a) => a.tag === '2' && near(a.x, 3000, 2)), 'Undo puts the line back');
  const real = L.problems.filter((p) => !/favicon|ERR_ABORTED|429|connect-auto|Too Many/i.test(p));
  ok(real.length === 0, 'no console errors', real.slice(0, 3).join(' | '));
  console.log('problems seen (filtered):', L.problems.length - real.length);
  code = 0;
} catch (e) { if (!e.done) console.log('FAIL: ' + (e.stack || e)); }
finally { await L.close(); }
process.exit(code);

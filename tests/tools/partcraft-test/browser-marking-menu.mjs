#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-marking-menu.mjs: MW.22 lane 1 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, mesh kernel):
 * the marking menu. Real right-button pointer events. Off: a right drag pans and a right click opens nothing. Then it is switched on in
 * Settings (the real dialog): right click opens the ring, a move to the right and a release runs that command, a right drag still pans,
 * a quick flick runs the command without a ring, the face ring, the sketch ring (a running tool: a right click ends the chain, no ring),
 * the key (Shift+M) with the arrow keys, Enter and Esc, the roles in the DOM, a slot edited in Settings that survives a reload, and Reset.
 *   node tools/partcraft-test/browser-marking-menu.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot } = h;
const L = (s) => s;
try {
  const PM = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const SK = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  {
    const p = PM.newPart('MM'), sk = SK.newSketch(); SK.addRect(sk, [0, 0], [40, 30]);
    const s = PM.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    PM.addFeature(p, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 20 });
    await pc(([t]) => window.partcraft.openText(t, 'MM.partcraft.json'), [PM.toJSON(p)]);
  }
  await built(); await page.waitForTimeout(400);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(300);
  const box = await page.locator('canvas[data-gl]').boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  const target = () => pc(() => window.partcraft.view.controls.target.toArray().map((v) => +v.toFixed(4)).join(','));
  const ring = () => page.locator('.mm-ring');
  const rightDrag = async ([x, y], [x2, y2], ms = 400) => {
    await page.mouse.move(x, y); await page.mouse.down({ button: 'right' });
    for (let i = 1; i <= 6; i++) { await page.mouse.move(x + (x2 - x) * i / 6, y + (y2 - y) * i / 6); await page.waitForTimeout(ms / 6); }
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(150);
  };
  const rightClick = async ([x, y]) => { await page.mouse.move(x, y); await page.mouse.click(x, y, { button: 'right' }); await page.waitForTimeout(200); };
  const openSettings = async () => {
    if (!(await page.locator('dialog[data-app-settings][open]').count())) { await page.keyboard.press('Control+,'); await page.waitForTimeout(500); }
    await page.locator('dialog[data-app-settings] [data-settings-tab="app"]').click();
    await page.waitForTimeout(300);
    await page.locator('dialog[data-app-settings] nav, dialog[data-app-settings] [data-settings-nav]').getByText('Marking menu', { exact: true }).first().click();
    await page.waitForTimeout(300);
  };
  const empty = at(0.5, 0.5);   // a right click picks nothing, so the middle of the view will do

  console.log('\n== 1. setting off');
  ok(await pc(() => window.partcraft.settings.markMenu) === false, L('the setting is off by default'));
  const t0 = await target();
  await rightDrag(empty, [empty[0] + 80, empty[1] + 30]);
  ok(await target() !== t0, L('off: a right drag pans (target moved)'));
  await rightClick(empty);
  ok(await ring().count() === 0, L('off: a right click opens no ring'));
  await page.keyboard.press('Shift+M'); await page.waitForTimeout(150);
  ok(await ring().count() === 0, L('off: Shift+M opens no ring'));

  console.log('\n== 2. switch it on in Settings');
  await openSettings();
  const cb = page.locator('input[name="pcMarkMenu"]');
  ok(await cb.count() === 1, L('Settings has the Marking menu checkbox'));
  await cb.scrollIntoViewIfNeeded().catch(() => {});
  await shot('markmenu-1-settings');
  await cb.check();
  await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.settings.markMenu) === true, L('checked: the setting is on'));
  ok(/Marking menu is on/.test(await h.statusText()), L('the status line says so: "' + (await h.statusText()).trim() + '"'));
  ok(await page.locator('[data-pc-mm-grid] select').count() === 8, L('the slot editor shows eight slots'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] [data-close], dialog[open] .btn-close').first().click().catch(() => {});
  await page.waitForTimeout(200);

  console.log('\n== 3. 3D view, nothing picked');
  await rightClick(empty);
  ok(await ring().count() === 1, L('a right click opens the ring'));
  ok(await page.locator('.mm-ring[role="menu"]').count() === 1 && await page.locator('.mm-ring [role="menuitem"]').count() === 8, L('role="menu" with eight role="menuitem"'));
  ok(/3D view/.test(await ring().getAttribute('aria-label')), L('the menu has a name: ' + await ring().getAttribute('aria-label')));
  await shot('markmenu-2-ring');
  const names = await page.locator('.mm-ring [role="menuitem"]').allTextContents();
  console.log('   ring: ' + names.join(' | '));
  const hubAt = await pc(() => { const r = document.querySelector('.mm-hub').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  ok(await page.locator('.mm-ring [data-slot="2"][data-cmd="view.measure"]').count() === 1, L('the right slot is Measure'));
  await page.mouse.move(hubAt[0] + 90, hubAt[1]); await page.waitForTimeout(100);
  ok(await page.locator('.mm-ring .mm-on[data-cmd="view.measure"]').count() === 1, L('moving right lights Measure'));
  await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' }); await page.waitForTimeout(500);
  ok(await ring().count() === 0, L('release closes the ring'));
  const mode3 = await pc(() => ({ mode: window.partcraft.mode, st: document.querySelector('[data-status]')?.textContent }));
  console.log('   after run: ' + JSON.stringify(mode3));
  ok(await pc(() => window.partcraft.measure?.active ?? document.querySelector('[data-cmd="view-measure"]')?.getAttribute('aria-pressed') === 'true') === true || /easure|pick/i.test(mode3.st || ''), L('releasing there started Measure (its panel opens): ' + mode3.st));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('\n== 4. a right drag still pans, no ring');
  const t1 = await target();
  await rightDrag(empty, [empty[0] + 90, empty[1] + 40]);
  ok(await target() !== t1 && await ring().count() === 0, L('the drag panned and opened no ring'));

  console.log('\n== 5. a ring near the window corner stays inside the window');
  await page.mouse.move(box.x + 6, box.y + 6); await page.mouse.click(box.x + 6, box.y + 6, { button: 'right' }); await page.waitForTimeout(250);
  const inside = await pc(() => { const r = document.querySelector('.mm-ring'); if (!r) return null; return [...r.querySelectorAll('.mm-item')].every((b) => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }); });
  ok(inside === true, L('every slot inside the window in the top left corner'));
  await shot('markmenu-3-corner');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(await ring().count() === 0, L('Esc closes the ring'));
  await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4, { button: 'right' }); await page.waitForTimeout(250);
  const inside2 = await pc(() => [...document.querySelectorAll('.mm-ring .mm-item')].every((b) => { const q = b.getBoundingClientRect(); return q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight; }));
  ok(inside2, L('and in the bottom right corner'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);

  console.log('\n== 6. flick');
  const f0 = await target();
  await page.mouse.move(empty[0], empty[1] + 60); await page.mouse.down({ button: 'right' });
  await page.mouse.move(empty[0], empty[1] + 20); await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(150);
  ok(await ring().count() === 0, L('no ring was drawn'));
  ok(await page.locator('.mm-flash').count() >= 1, L('the command name flashed: ' + await page.locator('.mm-flash').first().textContent().catch(() => '')));
  ok(await target() === f0, L('the view is where it was'));
  await page.waitForTimeout(1300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);   // the flick began "Sketch" (choose a plane): put it away

  console.log('\n== 7. a face picked: the face ring');
  const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const face = await proj([20, 15, 20]);
  await page.mouse.move(face[0], face[1]); await page.waitForTimeout(250); await page.mouse.click(face[0], face[1]); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.pick?.kind) === 'face', L('a face is picked'));
  await rightClick(empty);
  ok(/face/i.test((await ring().getAttribute('aria-label')) || ''), L('the face ring opens: ' + await ring().getAttribute('aria-label')));
  ok(await page.locator('.mm-ring [data-cmd="feature.shell"]').count() === 1, L('it holds Shell'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);

  console.log('\n== 8. in a sketch');
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features.find((f) => f.type === 'sketch').id, true)); await page.waitForTimeout(800);
  ok(await pc(() => window.partcraft.mode) === 'sketch', L('a sketch is open (the app starts it with the Line tool)'));
  await pc(() => window.partcraft.editor.setTool('select')); await page.waitForTimeout(150);
  const skc = at(0.5, 0.5);
  await rightClick(skc);
  ok(/sketch/i.test((await ring().getAttribute('aria-label')) || ''), L('no tool running: the sketch ring opens: ' + await ring().getAttribute('aria-label')));
  ok(await page.locator('.mm-ring [data-cmd="sketch.line"]').count() === 1, L('it holds Line'));
  await shot('markmenu-4-sketch');
  await page.mouse.move(skc[0], skc[1] - 90); await page.waitForTimeout(80);
  await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' }); await page.waitForTimeout(400);
  ok(await pc(() => window.partcraft.editor.tool) === 'line', L('moving up and releasing starts Line (tool: ' + await pc(() => window.partcraft.editor.tool) + ')'));
  await page.mouse.click(skc[0] - 60, skc[1] - 20); await page.waitForTimeout(150);
  await page.mouse.click(skc[0] + 20, skc[1] - 40); await page.waitForTimeout(150);
  await page.mouse.move(skc[0] + 60, skc[1] + 40); await page.waitForTimeout(100);
  const stepBefore = await pc(() => !!window.partcraft.editor.step);
  await rightClick([skc[0] + 60, skc[1] + 40]);
  ok(await ring().count() === 0, L('Line running: a right click opens no ring'));
  ok(stepBefore && await pc(() => !window.partcraft.editor.step), L('and it ended the chain (step before: ' + stepBefore + ')'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('\n== 9. the key, arrow keys, Enter, Esc, focus');
  await pc(() => window.partcraft.editor.setTool?.('select')); await page.waitForTimeout(100);
  await page.mouse.move(skc[0], skc[1]); await page.waitForTimeout(100);
  await page.keyboard.press('Shift+M'); await page.waitForTimeout(250);
  ok(await ring().count() === 1, L('Shift+M opens the ring at the pointer'));
  const focus1 = await pc(() => document.activeElement?.getAttribute('role'));
  ok(focus1 === 'menuitem', L('focus is on an item (role ' + focus1 + ')'));
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80);
  ok(await page.locator('.mm-ring .mm-on[data-slot="1"]').count() === 1, L('the arrow key moves round the ring (slot 1)'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok(await ring().count() === 0, L('Esc closes it'));
  ok(await pc(() => document.activeElement && !document.activeElement.closest('.mm-ring')), L('focus left the ring: ' + await pc(() => document.activeElement?.tagName)));
  await page.keyboard.press('Shift+M'); await page.waitForTimeout(200);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80);
  await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok(await ring().count() === 0 && await pc(() => window.partcraft.editor.tool) === 'rect', L('Enter runs the slot (tool: ' + await pc(() => window.partcraft.editor.tool) + ')'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click('[data-cmd="exit-sketch"]').catch(() => {}); await page.waitForTimeout(600);

  console.log('\n== 10. edit a slot in Settings, reload, reset');
  await openSettings();
  await page.selectOption('select[name="pcMarkCtx"]', 'view');
  await page.selectOption('[data-pc-mm-grid] select[data-slot="0"]', 'view.measure');
  await page.waitForTimeout(200);
  ok(await pc(() => window.partcraft.settings.markRings.view?.[0]) === 'view.measure', L('Measure is stored in the top slot of the 3D ring'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await pc(() => document.querySelectorAll('dialog.shell-recover[open]').forEach((d) => d.close()));   // the "recover your work" offer after a reload: not ours
  await page.waitForTimeout(200);
  await openSettings();
  ok(await page.inputValue('[data-pc-mm-grid] select[data-slot="0"]') === 'view.measure', L('after a reload the editor still shows Measure on top'));
  await pc(() => document.querySelector('dialog[data-app-settings]').close()); await page.waitForTimeout(300);
  const box2 = await page.locator('canvas[data-gl]').boundingBox();
  await page.mouse.click(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5, { button: 'right' }); await page.waitForTimeout(250);
  ok(await page.locator('.mm-ring [data-slot="0"]').getAttribute('data-cmd') === 'view.measure', L('and the ring has Measure on top'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await openSettings();
  await page.click('[data-pc-mm-reset]'); await page.waitForTimeout(200);
  ok(await page.inputValue('[data-pc-mm-grid] select[data-slot="0"]') === 'sketch.new' && await pc(() => Object.keys(window.partcraft.settings.markRings).length) === 0, L('Reset brings the default (New sketch) back'));
  console.log('\n== 11. open by the key only');
  await openSettings();
  await page.locator('input[name="pcMarkOpen"][value="key"]').check({ force: true }).catch(async () => { await page.locator('label:has(input[value="key"][name="pcMarkOpen"])').click(); });
  await pc(() => document.querySelector('dialog[data-app-settings]').close()); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.settings.markOpen) === 'key', L('"key only" is stored'));
  await page.mouse.click(box2.x + box2.width * 0.5, box2.y + box2.height * 0.5, { button: 'right' }); await page.waitForTimeout(250);
  ok(await ring().count() === 0, L('key only: a right click opens no ring'));
  await page.keyboard.press('Shift+M'); await page.waitForTimeout(250);
  ok(await ring().count() === 1, L('key only: Shift+M still opens it'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  // leave the lab as found
  await pc(() => { const s = JSON.parse(localStorage.getItem('partcraft.settings') || '{}'); delete s.markMenu; delete s.markRings; localStorage.setItem('partcraft.settings', JSON.stringify(s)); });
  const bad = h.problems.filter((x) => !/status of 429/.test(x));   // the Library's hourly connect limit answers 429 now and then: excused
  ok(bad.length === 0, L('no console errors: ' + bad.slice(0, 3).join(' / ')));
} catch (e) { await h.failed(e); }
await h.finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-replace.mjs: 0.16 FX.1326 in /lab/bimcraft, real clicks: Replace… and the right-click menu built from what is picked.
 * A wall with a door: right-click the door in the plan (Replace…, Change to window, Change to opening above a separator, then Move…);
 * Change to window puts a window on the same center, the opening count stays, Ctrl+Z gives the door back; the same from the 3D view;
 * the Replace… dialog applies another door type; a wall's Replace… opens Swap type; a furniture piece is replaced by another one in the
 * same place and turn; empty space is unchanged (Paste, Paste in place, Select all, Fit). Two passes: Paper theme / motion as usual, then
 * Model theme with reduced motion. Screenshots with --shots.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session fx1326 --lab -- tools/bimcraft-test/browser-replace.mjs --shots tmp/fx1326
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const MENU = 'ul.shell-panel-menu[data-bc-rclick]';
let page = null, tag = '';

const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, tag + name + '.png') }); };
const menuCmds = () => page.$$eval(MENU + ' [role="menuitem"]', (bs) => bs.map((b) => b.dataset.cmd));
const menuTexts = () => page.$$eval(MENU + ' [role="menuitem"]', (bs) => bs.map((b) => b.textContent.trim()));
/** The menu's children in order: command ids, and '-' for a separator. */
const menuShape = () => page.$$eval(MENU + ' > li', (ls) => ls.map((l) => (l.getAttribute('role') === 'separator' ? '-' : l.querySelector('[role="menuitem"]').dataset.cmd)));
const closeMenu = async () => { if (await page.$(MENU)) { await page.keyboard.press('Escape'); await page.waitForFunction((s) => !document.querySelector(s), MENU, { timeout: 3000 }); } };
const openings = () => page.evaluate(() => window.bimcraftPlan.state.data.openings.map((o) => ({ guid: o.guid, id: o.id, kind: o.kind, typeKey: o.typeKey, width: o.width, height: o.height, offset: o.offset, sill: o.sill, wall: o.wall })));
const center = (o) => o.offset + o.width / 2;
const status = () => page.textContent('[data-status]');
const undo = async () => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(300); };
const pickKeys = async (keys) => { await page.evaluate((k) => window.bimcraftVis.pick(k), keys); await page.waitForTimeout(200); };
const keyOf = (o) => page.evaluate((id) => window.bimcraftRes.api.kb() + id, o.id);
const rclickPlanAt = async (x, y) => { await planClick(x, y, { button: 'right' }); await page.waitForSelector(MENU, { timeout: 5000 }); };
const doorPlanSpot = async (o) => [center(o), 0];

async function setup(space, reduced) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/bimcraft?space=' + space + '&workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Replace'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="wall"]'); await settled();
  await planClick(0, 0); await planClick(6000, 0); await page.keyboard.press('Escape'); await settled();
  await page.click('[data-model-fit]'); await page.waitForTimeout(300);
  await page.click('[data-mtool="door"]'); await settled();
  await planClick(2500, 0); await settled();
  await page.keyboard.press('Escape'); await page.click('[data-mtool="select"]'); await settled();
  return ctx;
}

async function pass1(space, reduced) {
  tag = space + (reduced ? '-reduced-' : '-');
  console.log('\n######## ' + space + ' theme, reduced motion ' + (reduced ? 'ON' : 'off'));
  const ctx = await setup(space, reduced);
  console.log('  machine: ' + await machine(page));
  let ops = await openings();
  ok(ops.length === 1 && ops[0].kind === 'door', 'a wall with one door', ops);
  const door = ops[0], c0 = center(door), n0 = ops.length;

  console.log('== right-click the door in the plan');
  await rclickPlanAt(...(await doorPlanSpot(door)));
  const shape = await menuShape();
  const cut = shape.indexOf('-');
  ok(shape.slice(0, 3).join() === 'modify.replace,opening.towindow,opening.toopening' && shape[cut + 1] === 'modify.move', 'Replace…, Change to window, Change to opening first (then the old extras), a separator, then Move…', shape);
  ok(shape.filter((x) => x === '-').length === 3 && shape.at(-1) === 'modify.pin' && shape.at(-2) === '-', 'three separators: after the context group, after Modify, before Pin', shape);
  ok(!shape.includes('opening.todoor'), 'no Change to door on a door');
  const texts = await menuTexts();
  ok(texts[0] === 'Replace…' && texts[1] === 'Change to window' && texts[2] === 'Change to opening' && texts.includes('Move'), 'the words', texts);
  const seps = await page.$$eval(MENU + ' [role="separator"]', (ss) => ss.map((s) => { const r = s.getBoundingClientRect(); return { h: r.height, w: r.width, vis: getComputedStyle(s).borderTopWidth }; }));
  ok(seps.length === 3 && seps.every((s) => s.w > 50 && s.vis !== '0px'), 'the separators are drawn (width and a line)', seps);
  const box = await page.$eval(MENU, (u) => { const r = u.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, sh: u.scrollHeight, ch: u.clientHeight }; });
  ok(box.l >= 0 && box.t >= 0 && box.l + box.w <= 1440 && box.t + box.h <= 900 && box.sh <= box.ch + 1, 'the menu is inside the window and nothing is clipped', box);
  await shot('1-door-menu');
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');   // Replace… is focused; six more entries: past the old extras and over the separator
  const focus = await page.evaluate(() => document.activeElement?.dataset?.cmd);
  ok(focus === 'modify.move', 'arrow keys skip the separator (the sixth ArrowDown lands on Move, focus on ' + focus + ')');
  await closeMenu();

  console.log('== Change to window from the menu, then Ctrl+Z');
  await rclickPlanAt(...(await doorPlanSpot(door)));
  await page.click(MENU + ' [data-cmd="opening.towindow"]'); await settled(); await page.waitForTimeout(500);
  ops = await openings();
  ok(ops.length === n0 && ops[0].kind === 'window' && ops[0].wall === door.wall && Math.abs(center(ops[0]) - c0) < 0.6, 'a window stands at the same center on the same wall; the opening count is unchanged', ops);
  const sched = await page.evaluate(() => { const w = window.bimcraftPlan.state.data.walls[0]; return (w.holes || []).length + ':' + window.bimcraftPlan.state.data.openings.filter((o) => o.wall === w.id).length; });
  ok(sched === '0:1', 'the wall still hosts one opening (as a window)', sched);
  ok(/window/i.test(await status()), 'the status line says it', await status());
  await shot('2-after-window');
  await undo();
  ops = await openings();
  ok(ops.length === 1 && ops[0].kind === 'door' && ops[0].guid === door.guid, 'Ctrl+Z gives the very same door back', ops);

  console.log('== the same from the 3D view');
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso')); await page.waitForTimeout(700);
  const dkey = await keyOf(door);
  const spot = await page.evaluate((k) => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect();
    for (let y = 0.1; y < 0.95; y += 0.01) for (let x = 0.05; x < 0.95; x += 0.01) { const px = r.left + r.width * x, py = r.top + r.height * y, h = v.hitAt(px, py); if (h && h.id === k) return [px, py]; }
    return null;
  }, dkey);
  ok(!!spot, '3D: the door can be hit', spot);
  if (spot) {
    await page.mouse.move(spot[0], spot[1]); await page.mouse.click(spot[0], spot[1], { button: 'right' });
    await page.waitForSelector(MENU, { timeout: 5000 });
    const s3 = await menuShape();
    ok(s3.slice(0, 3).join() === 'modify.replace,opening.towindow,opening.toopening' && s3.includes('-'), '3D: Replace…, Change to window, Change to opening, then a separator', s3);
    await shot('3-door-menu-3d');
    await page.click(MENU + ' [data-cmd="opening.towindow"]'); await settled(); await page.waitForTimeout(500);
    ops = await openings();
    ok(ops.length === 1 && ops[0].kind === 'window' && Math.abs(center(ops[0]) - c0) < 0.6, '3D: Change to window: a window at the same center', ops);
    await undo();
    ops = await openings();
    ok(ops.length === 1 && ops[0].kind === 'door' && ops[0].guid === door.guid, '3D: Ctrl+Z gives the door back');
  }
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(600);

  console.log('== the Replace… dialog');
  await rclickPlanAt(...(await doorPlanSpot(door)));
  await page.click(MENU + ' [data-cmd="modify.replace"]');
  await page.waitForSelector('dialog[data-replace-dialog][open]', { timeout: 5000 });
  const title = await page.textContent('[data-replace-dialog] h2');
  ok(title.trim() === 'Replace 1 door', 'the title says what is replaced', title);
  const groups = await page.$$eval('[data-replace-group]', (g) => g.map((x) => x.dataset.replaceGroup));
  ok(groups.join() === 'door,window,opening', 'a list grouped by kind: doors, windows, wall opening', groups);
  const rows = await page.$$eval('[data-replace-dialog] label.bc-replace-row', (ls) => ls.map((l) => l.textContent.replace(/\s+/g, ' ').trim()));
  ok(rows.length >= 20 && rows.every((x) => /\d/.test(x) || /opening/i.test(x)), 'every choice shows the size it would give', rows.slice(0, 3));
  ok(await page.isDisabled('[data-replace-ok]'), 'Replace waits for a choice');
  const dbox = await page.$eval('[data-replace-dialog]', (d) => { const r = d.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  ok(dbox.t >= 0 && dbox.t + dbox.h <= 900 && dbox.l >= 0 && dbox.l + dbox.w <= 1440, 'the dialog fits the window', dbox);
  await shot('4-dialog');
  await page.check('input[value="door:door-double"]');
  await shot('5-dialog-chosen');
  await page.click('[data-replace-ok]'); await settled(); await page.waitForTimeout(600);
  ops = await openings();
  ok(ops.length === 1 && ops[0].kind === 'door' && ops[0].typeKey === 'door-double' && Math.abs(center(ops[0]) - c0) < 0.6, 'another door type, same center', ops);
  const sel = await page.evaluate(() => [...document.querySelector('[data-canvas]').viewer.selection]);
  ok(sel.length === 1 && sel[0] === await keyOf(ops[0]), 'the new door is the pick', sel);
  ok(/replaced/i.test(await status()), 'the status line says what was done: ' + await status());
  await undo();
  ok((await openings())[0].guid === door.guid, 'one Ctrl+Z gives the first door back');
  await page.keyboard.press('Escape');

  console.log('== a window pick: Replace… offers windows first; Change to door');
  await pickKeys([await keyOf((await openings())[0])]);
  await page.evaluate(() => window.bimcraftReplace.change('window')); await settled(); await page.waitForTimeout(400);
  const win = (await openings())[0];
  ok(win.kind === 'window', 'a window (through the command)');
  await pickKeys([await keyOf(win)]);
  await rclickPlanAt(center(win), 0);
  const sw = await menuShape();
  ok(sw.slice(0, 3).join() === 'modify.replace,opening.todoor,opening.toopening' && sw.includes('-'), 'a window: Replace…, Change to door, Change to opening, separator', sw);
  await closeMenu(); await undo();

  console.log('== a wall: Replace… opens Swap type');
  await rclickPlanAt(5400, 0);
  const wm = await menuShape();
  ok(wm[0] === 'modify.replace' && wm.includes('wall.split') && !wm.includes('opening.towindow'), 'a wall: Replace… first, Split in the modify group', wm);
  await page.click(MENU + ' [data-cmd="modify.replace"]'); await page.waitForTimeout(500);
  ok(await page.evaluate(() => !!document.querySelector('[data-typeswap]') && window.bimcraftTypeSwap.state.open), 'Swap type opened (no second type swap was written)');
  await page.evaluate(() => window.bimcraftTypeSwap.close());

  console.log('== furniture replaced by another piece');
  const made = await page.evaluate(async () => {
    const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, '');
    const F = await import(base + 'family-ops.js'), api = window.bimcraftRes.api, st = api.S.data.levels[0].guid;
    api.commit(F.placeFamily({ storey: st, family: 'fam-table', x: 2000, y: 3000, rot: 30 }), { label: 'table', verb: 'Placed' });
    return st;
  });
  await settled(); await page.waitForTimeout(500);
  const fread = () => page.evaluate(async () => {
    const base = [...document.scripts].map((x) => x.src).find((u) => /\/bimcraft\.js/.test(u)).replace(/[^/]*$/, '');
    const [F, { ModelWriter }] = await Promise.all([import(base + 'family-ops.js'), import(base + 'model-write.js')]);
    const ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid), kb = window.bimcraftRes.api.kb();
    return F.readFamilyElements(w).filter((e) => /^fam-/.test(e.family)).map((e) => ({ key: kb + e.id, guid: e.guid, family: e.family, x: e.x, y: e.y, rot: e.rot, storey: e.storey }));
  });
  let fe = await fread();
  ok(fe.length === 1 && fe[0].family === 'fam-table', 'a table stands in the plan', fe);
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('[data-canvas]').viewer.view('iso')); await page.waitForTimeout(700);
  const fspot = await page.evaluate((k) => {
    const v = document.querySelector('[data-canvas]').viewer, r = v.canvas.getBoundingClientRect();
    for (let y = 0.1; y < 0.95; y += 0.01) for (let x = 0.05; x < 0.95; x += 0.01) { const px = r.left + r.width * x, py = r.top + r.height * y, h = v.hitAt(px, py); if (h && h.id === k) return [px, py]; }
    return null;
  }, fe[0].key);
  ok(!!fspot, 'the table can be hit in the 3D view', fspot);
  if (fspot) {
    await page.mouse.move(fspot[0], fspot[1]); await page.mouse.click(fspot[0], fspot[1], { button: 'right' });
    await page.waitForSelector(MENU, { timeout: 5000 });
    const fm = await menuShape();
    ok(fm[0] === 'modify.replace' && fm[1] === '-' && !fm.includes('opening.towindow'), 'furniture: Replace… above a separator, nothing for doors', fm);
    await page.click(MENU + ' [data-cmd="modify.replace"]');
    await page.waitForSelector('dialog[data-replace-dialog][open]');
    ok((await page.textContent('[data-replace-dialog] h2')).trim() === 'Replace 1 piece of furniture', 'furniture dialog title');
    await shot('6-furniture-dialog');
    await page.check('input[value="furniture:fam-sofa"]');
    await page.click('[data-replace-ok]'); await settled(); await page.waitForTimeout(600);
    const after = await fread();
    ok(after.length === 1 && after[0].family === 'fam-sofa' && Math.abs(after[0].x - 2000) < 0.6 && Math.abs(after[0].y - 3000) < 0.6 && Math.abs(after[0].rot - 30) < 0.01 && after[0].storey === fe[0].storey, 'the sofa stands where the table stood, same turn, same level', after);
    await undo();
    fe = await fread();
    ok(fe.length === 1 && fe[0].family === 'fam-table', 'Ctrl+Z gives the table back');
  }

  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(600);
  console.log('== empty space is unchanged');
  await page.click('[data-mtool="select"]'); await settled();
  await rclickPlanAt(3000, 7000);
  const em = await menuShape();
  ok(em.join() === 'edit.paste,edit.paste-in-place,edit.select-all,view.planfit', 'Paste, Paste in place, Select all, Fit (one group, no separator)', em);
  await shot('7-empty-menu');
  await closeMenu();

  console.log('== Modify menu has Replace…, with the reason when nothing is picked');
  await page.evaluate(() => window.bimcraftVis.pick([]));
  await page.click('[data-modify-menu] summary');
  await page.click('[data-modify-menu] [data-mod-run="replace"]'); await page.waitForTimeout(300);
  ok(/pick/i.test(await status()) && !(await page.$('dialog[data-replace-dialog][open]')), 'nothing picked: the status line says what to pick', await status());
  await ctx.close();
}

try {
  await pass1('paper', false);
  await pass1('model', true);
} catch (e) {
  fail++; console.log('  FAIL ' + (e && e.stack || e));
  if (SHOTS && page) await page.screenshot({ path: path.join(SHOTS, tag + 'zz-failure.png') }).catch(() => {});
}
const real = problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on the test's page loads
if (real.length < problems.length) console.log('       rate limited (429) loads: ' + (problems.length - real.length));
ok(real.length === 0, 'no console errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

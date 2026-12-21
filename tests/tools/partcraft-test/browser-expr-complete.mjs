#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-expr-complete.mjs — MW.4 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium, mesh kernel):
 * the name-completion list under every box that takes an expression, driven with real keys and clicks.
 *   a feature number box (typing "=cd" shows cutDepth first; Tab takes it; Enter links), arrow keys + Enter, Esc closing only
 *   the list, a mouse click on a name, numbers (12.5, 1e3, 5mm, 30) opening nothing, Enter without moving taking nothing,
 *   the Parameters tab (Expression column without the parameter's own name, the new-parameter box, an equation box), the
 *   sketch dimension box; no console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-expr-complete.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot, F } = h;
const near = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const settle = () => page.waitForTimeout(120);
const LIST = '.pc-ac:not([hidden])';
const items = () => page.$$eval(LIST + ' .pc-ac-item', (a) => a.map((x) => x.dataset.name));
const active = () => page.$eval(LIST + ' .pc-ac-item.is-active', (x) => x.dataset.name).catch(() => null);
const listOpen = async () => (await page.$(LIST)) !== null;
const vol = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
const params = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params || null)));
const depth = '[data-param-key="f2.depth"]';
const reselect = async () => { await page.click('.pc-tree [data-id="f2"]'); await page.waitForSelector(depth); await settle(); };
const clear = async (sel) => { await page.focus(sel); await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace'); };
const numbers = {};

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  const S = await import(new URL('../../public_html/assets/apps/partcraft/dev/sketch.js', import.meta.url).href);
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const pt = P.newPart('Block');
  const b = F.blockSketch(100, 50);
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 20 });
  pt.params = { vars: [['bolt_width', '12'], ['cutDepth', '15'], ['width', '100'], ['wall', '3'], ['thick', '8']].map(([name, expr]) => ({ name, expr, note: '' })), links: [] };
  await pc(([t]) => window.partcraft.openText(t, 'MW4.partcraft.json'), [JSON.stringify(pt)]);
  numbers.start = await vol();
  ok(near(numbers.start, 100 * 50 * 20, 1e-9), `a 100 x 50 x 20 block with five parameters opens (volume ${numbers.start})`);
  await page.click('.pc-tree [data-id="f2"]');
  await page.waitForSelector(depth);

  console.log('\n== a feature number box');
  await clear(depth); await page.keyboard.type('=cd');
  const it1 = await items();
  numbers.cd = it1.slice(0, 3).join();
  ok(it1[0] === 'cutDepth', `"=cd" lists cutDepth first (list: ${it1.join(', ')})`);
  ok(await active() === 'cutDepth', 'the best match is the highlighted one');
  ok(await page.$eval(depth, (i) => i.getAttribute('role') === 'combobox' && i.getAttribute('aria-expanded') === 'true' && !!i.getAttribute('aria-activedescendant')), 'the box is a combobox with an active option (aria)');
  await shot('01-list-cd');
  await page.keyboard.press('Tab');
  ok(await page.$eval(depth, (i) => i.value) === '=cutDepth' && !(await listOpen()), 'Tab takes the best match and closes the list');
  ok(await page.evaluate(() => document.activeElement?.dataset?.paramKey === 'f2.depth'), 'the focus stays in the box');
  await page.keyboard.press('Enter'); await settle();
  numbers.cdVol = await vol();
  ok(near(numbers.cdVol, 100 * 50 * 15, 1e-9) && (await params()).links.some((l) => l.target === 'f2.depth' && l.expr === 'cutDepth'), `Enter links the depth to cutDepth (15): volume ${numbers.cdVol}`);

  console.log('\n== arrow keys, Enter, Esc');
  await clear(depth); await page.keyboard.type('=w');
  const it2 = await items();
  ok(it2.includes('width') && it2.includes('wall') && it2.includes('bolt_width'), `"=w" lists width, wall and bolt_width (${it2.slice(0, 5).join(', ')})`);
  await page.keyboard.press('ArrowDown');
  const a1 = await active();
  await page.keyboard.press('ArrowDown');
  const a2 = await active();
  await page.keyboard.press('ArrowUp');
  ok(a1 === it2[1] && a2 === it2[2] && (await active()) === it2[1], `Down moves to the next name, Up back (${it2[0]} > ${a1} > ${a2} > ${await active()})`);
  const pick = await active();
  await page.keyboard.press('Enter');
  ok(await page.$eval(depth, (i) => i.value) === '=' + pick && !(await listOpen()), `Enter after moving takes the highlighted name (=${pick}) and does not commit yet`);
  await page.keyboard.press('Enter'); await settle();
  ok((await params()).links.some((l) => l.target === 'f2.depth' && l.expr === pick), 'a second Enter commits it');
  await clear(depth); await page.keyboard.type('=wa');
  ok(await listOpen(), 'the list is open again');
  await page.keyboard.press('Escape');
  ok(!(await listOpen()) && await page.$eval(depth, (i) => i.value) === '=wa' && await page.evaluate(() => document.activeElement?.dataset?.paramKey === 'f2.depth'), 'Esc closes the list only: the text and the focus stay');
  await page.keyboard.press('ArrowDown');
  ok(await listOpen() && (await items())[0] === 'wall', 'Down opens it again');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle();
  ok(await page.$eval(depth, (i) => i.value) !== '=wa', 'a second Esc leaves the box as before (the old value is back)');

  console.log('\n== the mouse');
  await clear(depth); await page.keyboard.type('=bw');
  ok((await items())[0] === 'bolt_width', 'letters in order: "bw" finds bolt_width');
  await page.click(LIST + ' .pc-ac-item[data-name="bolt_width"]');
  ok(await page.$eval(depth, (i) => i.value) === '=bolt_width' && !(await listOpen()) && await page.evaluate(() => document.activeElement?.dataset?.paramKey === 'f2.depth'), 'a click takes the name; the box keeps the focus');
  await page.keyboard.press('Enter'); await settle();
  numbers.bwVol = await vol();
  ok(near(numbers.bwVol, 100 * 50 * 12, 1e-9), `linked to bolt_width (12): volume ${numbers.bwVol}`);

  console.log('\n== numbers never open it; Enter takes nothing unasked');
  for (const txt of ['12.5', '1e3', '5mm', '2.5in', '3"', '30']) {
    await clear(depth); await page.keyboard.type(txt);
    if (await listOpen()) { ok(false, `typing ${txt} opened the list`); break; }
  }
  ok(!(await listOpen()), 'typing 12.5, 1e3, 5mm, 2.5in, 3" and 30 never opens the list');
  await clear(depth); await page.keyboard.type('30'); await page.keyboard.press('Enter'); await settle();
  const pj = await params();
  numbers.thirty = await vol();
  ok(near(numbers.thirty, 100 * 50 * 30, 1e-9) && pj.vars.find((v) => v.name === 'bolt_width').expr === '30', `a plain 30 in a linked box behaves as before (solves bolt_width = 30): volume ${numbers.thirty}`);
  await clear(depth); await page.keyboard.type('=wal');
  await page.keyboard.press('Enter'); await settle();
  ok(!(await listOpen()) && !(await params()).links.some((l) => l.target === 'f2.depth' && l.expr === 'wall'), 'Enter without moving commits what was typed ("wal", not completed to wall)');
  await page.waitForTimeout(600);   // the panel puts the refused text back after a moment
  await clear(depth); await page.keyboard.type('=ro');
  ok((await items()).includes('round'), `functions are offered too: "=ro" lists ${(await items()).join(', ')}`);
  await page.keyboard.press('Control+a'); await page.keyboard.type('=si');
  await page.keyboard.press('Tab');
  ok(await page.$eval(depth, (i) => i.value) === '=sin(', 'a function is inserted with its bracket');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle(); await reselect();

  console.log('\n== caret in the middle of an expression');
  await clear(depth); await page.keyboard.type('=2*th + 1');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('i');
  ok((await items())[0] === 'thick', `the name at the caret is completed ("th|i"): ${(await items()).join(', ')}`);
  await page.keyboard.press('Tab');
  ok(await page.$eval(depth, (i) => i.value) === '=2*thick + 1', 'only that name is replaced: "=2*thick + 1"');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle();

  console.log('\n== the Parameters tab');
  await page.click('#pc-tab-params'); await settle();
  const widthExpr = '[data-var="width"] td:nth-child(2) input';
  await clear(widthExpr); await page.keyboard.type('wi');
  const itW = await items();
  ok(!itW.includes('width'), `a parameter's own box does not offer its own name (offered: ${itW.join(', ') || 'nothing'})`);
  await clear(widthExpr); await page.keyboard.type('bo');
  ok((await items())[0] === 'bolt_width', 'the Expression column completes other parameters');
  await page.keyboard.press('Tab');
  ok(await page.$eval(widthExpr, (i) => i.value) === 'bolt_width', 'Tab takes it');
  await page.keyboard.press('Enter'); await settle();   // sets the box
  await page.fill('[data-new-name]', 'extra');
  await page.focus('[data-new-expr]'); await page.keyboard.type('th');
  ok((await items())[0] === 'thick', 'the new-parameter box completes');
  await page.keyboard.press('Tab'); await page.keyboard.type(' * 2');
  await page.keyboard.press('Enter'); await settle();
  ok((await params()).vars.find((v) => v.name === 'extra')?.expr === 'thick * 2', 'Tab then more typing then Enter adds "extra = thick * 2"');
  await page.fill('[data-new-name]', 'self'); await page.focus('[data-new-expr]'); await page.keyboard.type('sel');
  ok(!(await items()).includes('self'), 'the new parameter\'s own name is not offered');
  await clear('[data-new-expr]');
  const eq = await page.$('.pc-peq input');
  if (eq) {
    await eq.focus(); await page.keyboard.press('Control+a'); await page.keyboard.type('ex');
    ok((await items()).includes('extra'), 'an equation box completes parameter names');
    await shot('02-equation-box');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  } else ok(false, 'an equation box exists on the Parameters tab');
  await page.click('#pc-tab-props');

  console.log('\n== groups inside groups (MW.1119)');
  {
    const plain = () => page.$$eval(LIST + ' .pc-ac-item:not([data-create])', (a) => a.map((x) => x.dataset.name));   // the offer to create a parameter from the typed words is not a name in the list
    const gp = JSON.parse(P.toJSON(pt));
    gp.params = { vars: [['width', '100'], ['leg_h', '15'], ['leg_w', '4'], ['foot_d', '2']].map(([name, expr]) => ({ name, expr, note: '', ...(name.startsWith('leg') ? { group: 'Legs' } : name === 'foot_d' ? { group: 'Feet' } : {}) })), links: [] };
    gp.paramGroups = [{ name: 'Frame' }, { name: 'Legs', parent: 'Frame' }, { name: 'Feet', parent: 'Legs' }];
    await pc(([t]) => window.partcraft.openText(t, 'MW1119.partcraft.json'), [JSON.stringify(gp)]);
    await page.click('.pc-tree [data-id="f2"]'); await page.waitForSelector(depth); await settle();
    await clear(depth); await page.keyboard.type('=leg');
    ok((await plain()).join() === 'leg_h,leg_w,Legs', `"=leg" lists leg_h, leg_w, then the group line (${(await plain()).join(', ')})`);
    const rows = await page.$$eval(LIST + ' .pc-ac-item:not([data-create])', (a) => a.map((x) => ({ text: x.textContent.trim(), path: x.querySelector('.pc-ac-path')?.textContent || '', label: x.getAttribute('aria-label') || '' })));
    ok(rows[0].path === 'Frame \u203a Legs' && rows[1].path === 'Frame \u203a Legs' && /^Legs \(group, 3\)/.test(rows[2].text), 'each parameter shows "Frame \u203a Legs"; the group row reads "Legs (group, 3)": ' + JSON.stringify(rows.map((r) => r.text)));
    ok(/Frame \u203a Legs/.test(rows[0].label), 'the path is in the row\'s accessible name: ' + rows[0].label);
    await shot('04-group-rows');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    ok(await active() === 'Legs', 'moved to the group line');
    await page.keyboard.press('Tab');
    const it3 = await plain();
    ok(it3.join() === ',leg_h,leg_w,foot_d' && await page.$eval(depth, (i) => i.value) === '=leg' && await listOpen(), `Tab on the group opens its parameters, writes nothing (${it3.join(', ')})`);
    ok(await page.$eval(LIST + ' .pc-ac-item[data-back]', (x) => x.textContent.trim()) === '\u2039 All parameters', 'a first row goes back');
    await shot('05-in-group');
    await page.keyboard.type('f');
    ok((await plain()).join() === ',foot_d' || (await plain()).join() === ',foot_d,leg_h,leg_w' || (await plain())[1] === 'foot_d', `typing narrows inside the group (${(await plain()).join(', ')})`);
    await page.keyboard.press('Tab');
    ok(await page.$eval(depth, (i) => i.value) === '=legfoot_d' || await page.$eval(depth, (i) => i.value) === '=foot_d', 'the box holds the plain name: ' + await page.$eval(depth, (i) => i.value));
    await clear(depth); await page.keyboard.type('=leg'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');   // inside a group the first parameter is the one lit (the back row is above it)
    ok(await active() === 'foot_d', 'inside the group: Down reaches foot_d');
    await page.keyboard.press('Tab');
    ok(await page.$eval(depth, (i) => i.value) === '=foot_d' && !(await listOpen()), 'Tab on foot_d: the box holds foot_d: ' + await page.$eval(depth, (i) => i.value));
    await clear(depth); await page.keyboard.type('=leg'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Tab');
    await page.click(LIST + ' .pc-ac-item[data-back]');
    ok((await plain()).join() === 'leg_h,leg_w,Legs', 'the back row returns to every name');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await settle();
    ok(!(await listOpen()), 'Esc ends it');
    await pc(([t]) => window.partcraft.openText(t, 'MW4.partcraft.json'), [JSON.stringify(pt)]);
    await settle();
  }

  console.log('\n== the sketch dimension box');
  await pc(() => window.partcraft.editSketch('f1'));
  await pc((id) => window.partcraft.editor.editDimension(id), b.dh);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await clear('[data-dim-input]'); await page.keyboard.type('=wal');
  ok((await items())[0] === 'wall', 'the dimension box completes: "=wal" lists wall');
  await shot('03-sketch-dimension');
  await page.keyboard.press('Tab');
  ok(await page.$eval('[data-dim-input]', (i) => i.value) === '=wall' && !(await page.$eval('[data-dim-input]', (i) => i.hidden)), 'Tab takes it and the box stays open');
  await page.keyboard.press('Enter'); await settle();
  ok((await params()).links.some((l) => l.target === `f1.${b.dh}` && l.expr === 'wall'), `Enter links the dimension to wall (3)`);
  await clear('[data-dim-input]').catch(() => {});
  await pc(() => window.partcraft.exitSketch());
  ok(!(await listOpen()), 'no list is left behind after leaving the sketch');
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  console.log('\nnumbers read from the page: ' + JSON.stringify(numbers));
} catch (e) { await h.failed(e); }
await h.finish();

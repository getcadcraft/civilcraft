#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// (run with --with for the dev *.js files and lang/en.json)
/**
 * browser-name-offer.mjs — MW.830 on the page as it ships (https://getcadcraft.com/lab/partcraft, mesh kernel): a name typed in a
 * size box that is no parameter yet offers to create it. A feature box, the completion list's "Create" entry, two names with
 * a cancel, names that are never offered, a sketch dimension box, an angle box, one Undo, configurations.
 *   PC_EXACT=0 node tools/partcraft-test/browser-name-offer.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot, F } = h;
const near = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const settle = () => page.waitForTimeout(250);
const OFFER = '[data-name-offer]';
const offerText = () => page.$eval(OFFER, (x) => x.textContent).catch(() => null);
const vol = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
const params = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params || { vars: [], links: [] })));
const names = async () => (await params()).vars.map((v) => `${v.name}=${v.expr}`).join(' ');
const linkOf = async (key) => (await params()).links.find((l) => l.target === key)?.expr ?? null;
const box = (key) => `input[data-param-key="${key}"]:visible, [data-param-key="${key}"] input:visible`;
const statusText = () => page.textContent('[data-status]');
const type = async (key, text) => {
  await page.locator(box(key)).first().click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(text);
};
const enter = async () => { await page.keyboard.press('Enter'); await settle(); };
const select = async (id, key) => { await page.click(`.pc-tree [data-id="${id}"]`); await page.locator(box(key)).first().waitFor(); await settle(); };
const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); await built(); };
const items = () => page.$$eval('.pc-ac:not([hidden]) .pc-ac-item', (a) => a.map((x) => x.textContent));
const numbers = {};
const refused = [];
page.on('response', (r) => { if (r.status() >= 400) refused.push(r.status() + ' ' + r.url()); });

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  const S = await import(new URL('../../public_html/assets/apps/partcraft/dev/sketch.js', import.meta.url).href);
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const make = (extra = {}, more = null) => {
    const pt = P.newPart('Box');
    const b = F.blockSketch(60, 40);
    const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 10, ...extra });
    if (more) Object.assign(pt, more);
    return { pt, b };
  };
  const openPart = async (pt, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [JSON.stringify(pt), name]); await built(); await settle(); };
  const first = make();
  await openPart(first.pt, 'MW830.partcraft.json');
  ok(near(await vol(), 24000), 'a 60 x 40 x 10 box opens');

  console.log('\n== the distance box: a new name');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'height');
  ok((await items()).some((x) => x.startsWith('Create height')), `the list's last entry is Create height (${(await items()).join(' | ')})`);
  await enter();
  const q = await offerText();
  ok(q?.includes('There is no parameter called height. Create it?'), `the question shows under the box: ${q}`);
  ok((await names()) === '' && (await linkOf('f2.depth')) === null, 'nothing is created before Create');
  ok(await page.evaluate(() => document.activeElement?.hasAttribute('data-name-create')), 'the Create button has the focus');
  await shot('01-offer');
  await page.click('[data-name-create]'); await settle();
  numbers.made = await names();
  ok(numbers.made === 'height=10mm' && (await linkOf('f2.depth')) === 'height', `Create adds height = 10mm and links the distance (${numbers.made}, link ${await linkOf('f2.depth')})`);
  ok(!(await offerText()), 'the question is gone');
  numbers.box = await page.locator(box('f2.depth')).first().evaluate((i) => ({ value: i.value, driven: i.classList.contains('is-driven'), title: i.title }));
  ok(numbers.box.driven && numbers.box.title.includes('height'), `the box is driven by height (${JSON.stringify(numbers.box)})`);
  await shot('02-created');
  await page.click('#pc-tab-params'); await settle();
  const row = await page.$eval('[data-var="height"]', (tr) => [...tr.querySelectorAll('input')].map((i) => i.value).join(' | ') + ' | ' + tr.textContent);
  ok(/10mm/.test(row), `Parameters lists height = 10 mm (${row})`);
  await shot('03-parameters');

  console.log('\n== one Undo takes both back');
  await undo();
  ok((await names()) === '' && (await linkOf('f2.depth')) === null && near(await vol(), 24000), `after one Undo: no parameter, no equation (${await names()})`);
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await settle();
  ok((await names()) === 'height=10mm' && (await linkOf('f2.depth')) === 'height', 'Redo brings both back');

  console.log('\n== height 14 in Parameters');
  const expr = '[data-var="height"] td:nth-child(2) input';
  await page.fill(expr, '14'); await page.press(expr, 'Enter'); await settle();
  numbers.v14 = await vol();
  ok(near(numbers.v14, 60 * 40 * 14), `the box grows: volume ${numbers.v14}`);
  await page.click('#pc-tab-props');

  console.log('\n== two names, cancel on the second');
  await select('f2', 'f2.depth');
  await type('f2.depth', '2 * wall + gap'); await enter();
  ok((await offerText())?.includes('called wall'), 'wall is asked first');
  await page.click('[data-name-create]'); await settle();
  const q2 = await offerText();
  ok(q2?.includes('called gap') && q2.includes('wall'), `then gap, saying wall waits: ${q2}`);
  ok((await names()) === 'height=10mm'.replace('10mm', '14') || (await params()).vars.length === 1, 'still nothing new');
  await page.click('[data-name-cancel]'); await settle();
  numbers.cancel = await statusText();
  ok((await params()).vars.length === 1 && (await linkOf('f2.depth')) === 'height' && near(await vol(), 33600), 'cancel leaves the part unchanged');
  ok(/wall/.test(numbers.cancel) && /gap/.test(numbers.cancel), `and says which: ${numbers.cancel}`);

  console.log('\n== two names, both accepted (Enter on the button), one Undo');
  await select('f2', 'f2.depth');
  await type('f2.depth', '2 * wall + gap'); await enter();
  await page.keyboard.press('Enter'); await settle();
  ok((await offerText())?.includes('called gap'), 'Enter on the button accepts wall');
  await page.keyboard.press('Enter'); await settle();
  numbers.two = await names();
  ok(/wall=14mm gap=14mm/.test(numbers.two) && (await linkOf('f2.depth')) === '2 * wall + gap', `both created with the box's value (${numbers.two})`);
  numbers.v42 = await vol();
  ok(near(numbers.v42, 60 * 40 * 42), `volume ${numbers.v42}`);
  await undo();
  ok((await params()).vars.length === 1 && (await linkOf('f2.depth')) === 'height' && near(await vol(), 33600), 'one Undo removes wall, gap and the equation');

  console.log('\n== never offered');
  for (const text of ['sin', '1abc', '2 * sin + gap', 'pi +']) {
    await openPart(make().pt, 'MW830b.partcraft.json');
    await select('f2', 'f2.depth');
    await type('f2.depth', text); await enter();
    const s = await statusText();
    ok(!(await offerText()) && (await params()).vars.length === 0 && s.length > 0, `"${text}": no offer, the usual error (${s})`);
  }

  console.log('\n== Esc, a click elsewhere, name = value');
  await openPart(make().pt, 'MW830c.partcraft.json');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'deep'); await enter();
  await page.keyboard.press('Escape'); await settle();
  ok(!(await offerText()) && (await params()).vars.length === 0, 'Esc cancels');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'deep'); await enter();
  ok(!!(await offerText()), 'the same name typed again asks again');
  await page.mouse.click(700, 500); await settle();
  ok(!(await offerText()) && (await params()).vars.length === 0, 'a click elsewhere cancels');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'width = 40'); await enter();
  await page.click('[data-name-create]'); await settle();
  ok((await names()) === 'width=40mm' && (await linkOf('f2.depth')) === 'width' && near(await vol(), 96000), `width = 40 creates width with 40 (${await names()})`);

  console.log('\n== the completion list entry');
  const withSets = () => make({}, { params: { vars: [{ name: 'base', expr: '1', fav: true }], links: [] }, configs: { rows: [{ name: 'S', values: { base: 1 } }, { name: 'L', values: { base: 2 } }], active: 'S' } }).pt;
  await openPart(withSets(), 'MW830d.partcraft.json');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'bas');
  const l1 = await items();
  ok(l1[0].startsWith('base') && l1[l1.length - 1].startsWith('Create bas'), `matches first, Create last (${l1.join(' | ')})`);
  await type('f2.depth', 'rise');
  await page.keyboard.press('Tab'); await settle();
  ok((await params()).vars.length === 1, 'Tab alone creates nothing');
  await page.keyboard.press('Escape'); await settle();
  await openPart(withSets(), 'MW830e.partcraft.json');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'rise');
  await shot('04-list-entry');
  await page.click('.pc-ac-item[data-create]'); await settle();
  ok((await names()) === 'base=1 rise=10mm' && (await linkOf('f2.depth')) === 'rise' && !(await offerText()), `a click on Create rise creates and links (${await names()})`);
  const cfg = await pc(() => window.partcraft.part.configs.rows.map((r) => r.values.rise));
  ok(cfg.join() === '10,10', `each configuration has the new value (${cfg})`);
  await page.click('#pc-tab-params'); await settle();
  ok(!!(await page.$('[data-var="rise"]')), 'the Parameters tab lists it without a reload');
  await page.click('#pc-tab-props');
  await openPart(make().pt, 'MW830f.partcraft.json');
  await select('f2', 'f2.depth');
  await type('f2.depth', 'lift');
  await page.keyboard.press('ArrowDown'); await enter();
  ok((await names()) === 'lift=10mm' && (await linkOf('f2.depth')) === 'lift', `arrow and Enter on the entry creates (${await names()})`);

  console.log('\n== an angle box');
  await openPart(make({ taper: 5 }).pt, 'MW830g.partcraft.json');
  await select('f2', 'f2.taper');
  const vt = await vol();
  await type('f2.taper', 'lean'); await enter();
  ok((await offerText())?.includes('5deg'), `the question offers 5deg: ${await offerText()}`);
  await page.click('[data-name-create]'); await settle();
  ok((await names()) === 'lean=5deg' && (await linkOf('f2.taper')) === 'lean' && near(await vol(), vt), `lean is an angle of 5 (${await names()})`);

  console.log('\n== a sketch dimension box');
  const s = make();
  await openPart(s.pt, 'MW830h.partcraft.json');
  const key = `f1.${s.b.dh}`;
  await pc(() => window.partcraft.editSketch('f1'));
  await pc((id) => window.partcraft.editor.editDimension(id), s.b.dh);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.keyboard.press('Control+a'); await page.keyboard.type('tall');
  ok((await items()).some((x) => x.startsWith('Create tall')), 'the dimension box lists Create tall');
  await enter();
  ok((await offerText())?.includes('called tall'), `the question shows under the dimension box: ${await offerText()}`);
  await shot('05-dimension');
  await page.click('[data-name-create]'); await settle();
  const made = (await params()).vars.find((v) => v.name === 'tall');
  ok(!!made && (await linkOf(key)) === 'tall', `tall is created and drives the dimension (${await names()})`);
  numbers.dim = made?.expr;
  await undo();
  ok((await params()).vars.length === 0 && (await linkOf(key)) === null, 'one Undo takes both back in the sketch');
  await pc((id) => window.partcraft.editor.editDimension(id), s.b.dh);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.keyboard.press('Control+a'); await page.keyboard.type('up');
  await page.keyboard.press('ArrowDown'); await enter();
  ok((await params()).vars.some((v) => v.name === 'up') && (await linkOf(key)) === 'up', `the list entry works in the dimension box (${await names()})`);
  await pc(() => window.partcraft.exitSketch());

  console.log('refused requests: ' + JSON.stringify(refused));
  ok(!h.problems.filter((x) => !/status of 429/.test(x)).length, 'no console errors (a rate-limit answer aside)' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  console.log('\nnumbers read from the page: ' + JSON.stringify(numbers));
} catch (e) { await h.failed(e); }
await h.finish();

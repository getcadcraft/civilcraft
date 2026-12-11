#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw162.mjs — 0.14 MW.162 (a color of its own for a sketch) in the lab: https://getcadcraft.com/lab/partcraft (headless
 * Chromium, the shipped mesh kernel). Two sketches shown: right-click the first in the history › a swatch; the second keeps the usual
 * color; select shows the selection color; the open sketch draws as before; Usual color, Undo, Redo; several at once; Other…; the
 * keyboard; a right click on the lines in the view (a right drag only pans); save, reload, open; a light and a dark theme.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw162.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TMP = path.join(REPO, 'tmp/mw162/browser'); fs.mkdirSync(TMP, { recursive: true });
const a = cliArgs();
if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/mw162/shots');
const h = await startHarness({ ...a, exact: false });
const { page, ok, pc, built, shot, tool } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const BLUE = '#0e92cc', RED = '#d93a3a';

const row = (id) => `[data-tree] .pc-node[data-id="${id}"], .pc-tree .pc-node[data-id="${id}"]`;
const dot = (id) => pc((i) => document.querySelector(`.pc-node[data-id="${i}"] .pc-sk-dot`)?.dataset.skDot || null, id);
/** The colors of the lines the 3D view draws for each shown sketch. */
const drawn = () => pc(() => {
  const out = {};
  for (const l of window.partcraft.host.view.extra.children) { const id = l.userData.sketch; if (id) (out[id] ||= new Set()).add('#' + l.material.color.getHexString()); }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].join()]));
});
const colors = () => pc(() => window.partcraft.part.features.filter((f) => f.type === 'sketch').map((f) => f.color || null));
const menu = () => page.locator('.pc-skc-menu');
const openRow = async (id) => { await page.click(row(id), { button: 'right' }); await wait(150); };
const swatch = async (c) => { await page.click(`.pc-skc-menu [data-sk-color="${c}"]`); await wait(250); };
const deselect = async () => { await pc(() => window.ccPickers.partcraft.clear()); await wait(200); };
const undo = async () => { await page.keyboard.press('Control+z'); await built(); await wait(200); };
const redo = async () => { await page.keyboard.press('Control+y'); await built(); await wait(200); };
const openText = async (t) => { await pc((x) => window.partcraft.openText(x, 'Two.partcraft.json'), t); await built(); await wait(300); };
/** Page coordinates of a point of a front-plane sketch. */
const at = (p) => pc((q) => {
  const v = window.partcraft.host.view, c = v.camera, r = v.canvas.getBoundingClientRect();
  const w = c.position.clone().set(q[0], q[1], 0).project(c);
  return [r.left + (w.x + 1) / 2 * r.width, r.top + (1 - w.y) / 2 * r.height];
}, p);
const sketchPicture = () => pc(() => document.querySelector('[data-sketch-canvas]').toDataURL());
const openSketch = async (id) => { await page.dblclick(row(id)); await page.waitForFunction(() => window.partcraft.mode === 'sketch'); await built(); await wait(500); await page.mouse.move(2, 2); await wait(200); };
const leaveSketch = async () => { for (let i = 0; i < 4 && (await pc(() => window.partcraft.mode)) === 'sketch'; i++) { await page.keyboard.press('Escape'); await wait(200); } await built(); };

try {
  console.log('\n== MW.162: a color of its own for a sketch');
  const json = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Two');
    const s1 = S.newSketch(); S.addRect(s1, [0, 0], [80, 50]);
    const s2 = S.newSketch(); S.addCircle(s2, [40, 25], 12);
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
    P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s2 });
    return P.toJSON(P.readPart(P.toJSON(part)));
  });
  await openText(json);
  const [one, two] = await pc(() => window.partcraft.part.features.map((f) => f.id));
  await deselect();
  const usual = await drawn();
  ok(usual[one] && usual[one] === usual[two], 'two sketches shown, both in the usual color ' + usual[one]);
  ok((await pc(() => window.partcraft.P.toJSON(window.partcraft.part))) === json, 'a part with no colored sketch saves the same text as before');
  await openSketch(one); const asBefore = await sketchPicture(); await leaveSketch(); await deselect();

  // 1. right-click the first in the history › a swatch
  await openRow(one);
  ok(await menu().isVisible() && (await menu().locator('[data-sk-color]').count()) === 8, 'right-click on the row opens the menu with eight colors');
  ok(await menu().locator('[data-sk-usual]').isDisabled(), 'Usual color is off while the sketch has none');
  await shot('01-menu');
  await swatch(BLUE);
  let d = await drawn();
  ok(d[one] === BLUE && d[two] === usual[two], `1/2: the first takes the color (${d[one]}), the second keeps the usual one`);
  ok((await dot(one)) === BLUE && (await dot(two)) === null, 'the first row has a dot, the second none');
  ok(!(await menu().count()), 'the menu closes');
  ok(/not exported/i.test(await h.statusText()), 'the status says it is not exported: ' + (await h.statusText()));
  await shot('02-blue');

  // 2. select shows the selection color
  await page.click(row(one)); await wait(250);
  const selected = (await drawn())[one];
  ok(selected !== BLUE && selected !== usual[one], 'selected: drawn in the selection color ' + selected);
  await deselect();
  ok((await drawn())[one] === BLUE, 'deselected: its own color again');

  // 3. the open sketch
  await openSketch(one);
  const bar = await pc(() => { const n = document.querySelector('[data-sketch-name]'); return { has: n.classList.contains('has-color'), dot: getComputedStyle(n, '::before').backgroundColor }; });
  ok(bar.has && bar.dot === 'rgb(14, 146, 204)', 'editor: a dot of the color beside the name ' + JSON.stringify(bar));
  ok((await sketchPicture()) === asBefore, '3: the open sketch is drawn pixel for pixel as it was without a color');
  ok(Object.keys(await drawn()).length === 0, 'the editor draws no other sketches behind');
  await shot('03-editing');
  await leaveSketch(); await deselect();

  // 4. Usual color, undo, redo
  await openRow(one); await page.click('.pc-skc-menu [data-sk-usual]'); await wait(250);
  ok((await drawn())[one] === usual[one] && (await dot(one)) === null, '4: Usual color brings it back');
  await undo(); await deselect();
  ok((await drawn())[one] === BLUE && (await dot(one)) === BLUE, 'Undo: blue again');
  await undo(); await deselect();
  ok((await drawn())[one] === usual[one] && (await dot(one)) === null, 'Undo again: no color');
  await redo(); await deselect();
  ok((await drawn())[one] === BLUE, 'Redo: blue');

  // several at once, one undo step
  await page.click(row(one)); await page.click(row(two), { modifiers: ['Control'] }); await wait(200);
  await openRow(two);
  ok(/2 sketches/.test(await menu().locator('.pc-skc-head').textContent()), 'two selected: the menu says 2 sketches');
  await swatch(RED);
  ok((await colors()).join() === [RED, RED].join(), 'both take the color');
  await undo();
  ok(JSON.stringify(await colors()) === JSON.stringify([BLUE, null]), 'one Undo takes both back');
  await deselect();

  // Other…, the keyboard
  await openRow(two);
  await pc(() => { const i = document.querySelector('.pc-skc-menu input[type=color]'); i.value = '#123456'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(250);
  ok((await colors())[1] === '#123456' && (await drawn())[two] === '#123456', 'Other…: any color');
  await page.focus(row(two)); await page.keyboard.press('Shift+F10'); await wait(200);
  if (!(await menu().count())) { await page.focus(row(two)); await page.keyboard.press('ContextMenu'); await wait(200); }
  const byKey = (await menu().count()) === 1;
  if (!byKey) await pc((i) => document.querySelector(`.pc-node[data-id="${i}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), two);   // headless Chromium may send no event for the keys
  console.log('    (menu key in headless Chromium: ' + (byKey ? 'opened' : 'no event; sent by script') + ')');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await wait(250);
  const kc = (await colors())[1];
  ok(!!kc && kc !== '#123456', 'arrows and Enter choose a color: ' + kc);
  await openRow(two); await page.keyboard.press('Escape'); await wait(150);
  ok(!(await menu().count()) && (await colors())[1] === kc, 'Escape closes the menu and changes nothing');
  await openRow(two); await page.click('.pc-skc-menu [data-sk-usual]'); await wait(200);

  // the 3D view
  await page.click('.pc-tools [data-cmd="view-front"]').catch(() => pc(() => window.partcraft.host.view.view('front')));
  await wait(600); await deselect();
  const [lx, ly] = await at([20, 0]);
  await page.mouse.click(lx, ly, { button: 'right' }); await wait(200);
  ok((await menu().count()) === 1 && /Sketch1|1/.test(await menu().locator('.pc-skc-head').textContent()), 'right click on the first sketch’s line in the view opens its menu');
  await shot('04-view-menu');
  await swatch('#2e9e44');
  ok((await colors())[0] === '#2e9e44', 'a color chosen there is set');
  const [mx, my] = await at([60, 40]);
  await page.mouse.click(mx, my, { button: 'right' }); await wait(200);
  ok(!(await menu().count()), 'right click away from any sketch line opens nothing');
  const [px, py] = await at([20, 0]);
  await page.mouse.move(px, py); await page.mouse.down({ button: 'right' }); await page.mouse.move(px + 40, py + 20, { steps: 4 }); await page.mouse.up({ button: 'right' }); await wait(200);
  ok(!(await menu().count()), 'a right drag on a line pans and opens nothing');

  // 5. save, reload, open
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const file = path.join(TMP, dl.suggestedFilename()); await dl.saveAs(file);
  const saved = fs.readFileSync(file, 'utf8');
  ok(JSON.parse(saved).features[0].color === '#2e9e44' && !('color' in JSON.parse(saved).features[1]), '5: the saved file holds the color on the first sketch only');
  await h.open();
  await openText(saved); await deselect();
  d = await drawn();
  ok(d[one] === '#2e9e44' && d[two] === usual[two] && (await dot(one)) === '#2e9e44', 'reload and open: kept, in the view and the history');

  // a used sketch
  await page.click(row(one)); await tool('extrude').catch(() => {}); await built(); await wait(400);
  const used = await pc(() => window.partcraft.part.features.some((f) => f.type === 'extrude'));
  if (used) {
    await deselect();
    await openRow(one); await swatch(RED);
    ok((await dot(one)) === RED && !(await drawn())[one] && /history/.test(await h.statusText()), 'a used sketch: the dot shows it and the status says why the view does not');
  } else console.log('    (extrude not made: used-sketch note not checked)');

  // 6. a light and a dark theme
  await openText(saved); await deselect();
  for (const theme of ['paper', 'model']) {
    await pc((t) => { document.documentElement.setAttribute('data-space', t); window.dispatchEvent(new Event('resize')); }, theme);
    await wait(300); await deselect();
    await openRow(one); await shot('05-theme-' + theme);
    const bg = await pc(() => getComputedStyle(document.querySelector('.pc-skc-menu')).backgroundColor);
    console.log(`    theme ${theme}: menu background ${bg}`);
    await page.keyboard.press('Escape'); await wait(150);
  }

  const bad = h.problems.filter((p) => !/status of (429|401|403)/.test(p));
  ok(!bad.length, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();

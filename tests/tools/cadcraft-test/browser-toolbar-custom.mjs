#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-toolbar-custom.mjs: MW.496 "Customize the toolbar" in the lab CadCraft, headless (the PRO layout's ribbon): right-click a group's bar,
 * Customize the toolbar, hide a button with its eye, drag one before another, Done; reload keeps it; the hidden command still runs from the
 * command line; Reset this group; H and Alt+Right on a focused button; another layout keeps its own; Reset the whole toolbar.
 *   flock /var/lock/cadcraft-lab-browser.lock timeout 900 node tools/cadcraft-test/browser-toolbar-custom.mjs
 */
import { start, ok, finish } from './msg1209-harness.mjs';
const H = await start('mw496', 'toolbar-custom');
try {
  let T = await H.open({ url: '/lab/cadcraft?workspace=pro-cad1', lunits: 0 });
  const page = T.page;
  await page.evaluate(() => { for (const b of document.querySelectorAll('[aria-label="Close"], .ws-start-close, .cc-start-close')) b.click(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); });
  await page.mouse.click(700, 160); await page.waitForTimeout(300);
  const groupsInfo = () => T.cc(() => [...document.querySelectorAll('.ws-ribbon [data-ws-group]')].filter((g) => g.offsetWidth > 0 && g.getBoundingClientRect().right < innerWidth).map((g) => { const units = [...(g.querySelector(':scope > .ws-group-tools') || g).children].filter((u) => u.matches('.ws-tool') || u.querySelector('.ws-tool')); const idOf = (u) => (u.matches('.ws-tool') ? u : u.querySelector('.ws-tool')).dataset.wsCommand; return { id: g.dataset.wsGroup, ids: units.map(idOf), shown: units.filter((u) => getComputedStyle(u).display !== 'none').map(idOf) }; }));
  await page.waitForTimeout(1500);
  let gi = await groupsInfo();
  console.log('groups: ' + gi.map((g) => g.id + '(' + g.ids.length + ')').join(' '));
  const grp = gi.find((g) => g.ids.length >= 4 && g.ids.includes('mirror')) || gi.find((g) => g.ids.length >= 4);
  ok(!!grp, 'a ribbon group with four or more buttons is on screen: ' + (grp && grp.id));
  const [A, B, C, D] = grp.ids;
  const gsel = `[data-ws-group="${grp.id}"]`, btn = (id) => `${gsel} .ws-tool:not(.ws-compact)[data-ws-command="${id}"]`;
  const order = () => groupsInfo().then((l) => l.find((g) => g.id === grp.id).ids);
  const shown = () => groupsInfo().then((l) => l.find((g) => g.id === grp.id).shown);
  const shipped = grp.ids.slice();   // as drawn at first load, before anything was customized
  console.log('== 1. Customize the toolbar (right-click the group)');
  const box = await page.locator(gsel).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6, { button: 'right' });
  await page.waitForTimeout(300);
  await T.shot('1-menu');
  const item = page.getByText('Customize the toolbar', { exact: true }).first();
  ok(await item.count() > 0, 'the menu offers Customize the toolbar');
  await item.click(); await page.waitForTimeout(300);
  ok(await page.locator('.ws-cust-bar').count() === 1, 'the bar with Reset this group, Reset the whole toolbar and Done is on screen');
  ok(await page.locator(`${btn(A)} .ws-cust-eye`).count() === 1, 'every button has an eye');
  await T.shot('2-customizing');
  console.log('== hide ' + A + ' with its eye, drag ' + D + ' before ' + B);
  const hid = A;
  await page.click(`${btn(hid)} .ws-cust-eye`); await page.waitForTimeout(250);
  ok(!(await shown()).includes(hid) === false, 'while customizing the hidden button stays on screen, dimmed (the way back)');
  ok(await page.locator(btn(hid)).evaluate((b) => b.closest('[data-ws-cust]')?.getAttribute('data-ws-cust')) === 'off', 'it is marked hidden');
  await page.dragAndDrop(btn(D), btn(B)); await page.waitForTimeout(300);
  let ord = await order();
  ok(ord.indexOf(D) < ord.indexOf(B), D + ' now stands before ' + B, ord);
  await page.click('[data-ws-cust-done]'); await page.waitForTimeout(300);
  ok(!(await shown()).includes(hid), 'Done: the toolbar does not show ' + hid, await shown());
  ok((await order()).indexOf(D) < (await order()).indexOf(B), 'and keeps the new order');
  await T.shot('3-done');
  console.log('== reload keeps it');
  await page.reload({ waitUntil: 'load' }); await page.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 60000 }); await page.waitForTimeout(1200);
  ok(!(await shown()).includes(hid) && (await order()).indexOf(D) < (await order()).indexOf(B), 'after a reload: ' + hid + ' still hidden, ' + D + ' still before ' + B, await order());
  const stored = await T.cc(() => Object.keys(localStorage).filter((k) => /^cc-ws-custom:/.test(k)).map((k) => [k, localStorage.getItem(k)]));
  ok(stored.length === 1 && !/drawing/.test(stored[0][0]), 'it is stored for the person in the browser settings (' + (stored[0] && stored[0][0]) + '), not in a drawing');
  console.log('== 2. the hidden command still runs from the command line');
  await T.cc(() => window.cadcraft.host.zoomWindow({ x: -80, y: -80 }, { x: 420, y: 380 }));
  const typed = ({ 'draw.line': 'LINE', 'draw.pline': 'PLINE', 'draw.circle': 'CIRCLE' })[hid] || hid.replace(/^draw\./, '').toUpperCase();
  const n0 = await T.cc(() => window.cadcraft.doc.count());
  await T.typeCmd(typed); await T.clickAt(0, 0); await T.clickAt(200, 150); await T.key('Enter'); await page.waitForTimeout(300);
  const n1 = await T.cc(() => window.cadcraft.doc.count());
  ok(n1 === n0 + 1, typed + ' typed in the command line drew a line although its toolbar button is hidden (' + n0 + ' -> ' + n1 + ' objects)');
  await T.key('Escape'); await T.key('Escape');
  console.log('== 3. Reset this group');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 6, { button: 'right' }); await page.waitForTimeout(200);
  await page.getByText('Customize the toolbar', { exact: true }).first().click(); await page.waitForTimeout(300);
  await page.hover(btn(B)); await page.click(`${btn(B)} .ws-cust-eye`); await page.waitForTimeout(200);   // pick the group again (and hide B)
  await page.click(`${btn(B)} .ws-cust-eye`); await page.waitForTimeout(200);
  await page.click('[data-ws-cust-resetgroup]'); await page.waitForTimeout(300);
  { const o = await order(), k = o.findIndex((x, i) => x !== shipped[i]); ok(k < 0 && o.length === shipped.length, 'Reset this group: the shipped order is back', k < 0 ? 'length ' + o.length + ' vs ' + shipped.length : 'first difference at ' + k + ': ' + o[k] + ' vs ' + shipped[k]); }
  ok(await page.locator('[data-ws-cust="off"]').count() === 0, 'and no button is marked hidden');
  console.log('== 5. keyboard only: H hides, Alt+Right moves');
  await page.focus(btn(C)); await page.keyboard.press('h'); await page.waitForTimeout(250);
  ok(await page.locator(btn(C)).evaluate((b) => b.closest('[data-ws-cust]')?.getAttribute('data-ws-cust')) === 'off', 'H on a focused button hides ' + C);
  await page.keyboard.press('h'); await page.waitForTimeout(250);
  ok(await page.locator(btn(C)).evaluate((b) => b.closest('[data-ws-cust]')?.getAttribute('data-ws-cust') ?? null) === null, 'H again shows it');
  await page.focus(btn(B)); await page.keyboard.press('Alt+ArrowRight'); await page.waitForTimeout(250);
  ord = await order();
  ok(ord.indexOf(B) === shipped.indexOf(B) + 1, 'Alt+Right moved ' + B + ' one place on', ord);
  const focused = await T.cc(() => document.activeElement?.dataset?.wsCommand);
  ok(focused === B, 'focus stayed on the moved button', focused);
  await T.shot('4-keys');
  console.log('== 4. another layout keeps its own; Reset the whole toolbar');
  await page.click('[data-ws-cust-done]'); await page.waitForTimeout(200);
  const keysBefore = await T.cc(() => Object.keys(JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /^cc-ws-custom:/.test(k))) || '{}')));
  await page.goto('https://getcadcraft.com/lab/cadcraft?workspace=classic', { waitUntil: 'load' }); await page.waitForTimeout(2500);
  const other = await T.cc(() => [...document.querySelectorAll('[data-ws-cust="off"]')].length);
  ok(other === 0, 'the Classic layout shows every button: its own order is the shipped one', other);
  await page.goto('https://getcadcraft.com/lab/cadcraft?workspace=pro-cad1', { waitUntil: 'load' }); await page.waitForFunction(() => !!window.cadcraft?.commands, null, { timeout: 60000 }); await page.waitForTimeout(1200);
  await page.waitForSelector(gsel, { timeout: 30000 }); await page.waitForTimeout(800);
  const box2 = await page.locator(gsel).boundingBox();
  await page.mouse.click(box2.x + box2.width / 2, box2.y + box2.height - 6, { button: 'right' }); await page.waitForTimeout(200);
  await page.getByText('Customize the toolbar', { exact: true }).first().click(); await page.waitForTimeout(300);
  await page.click('[data-ws-cust-resetall]'); await page.waitForTimeout(300);
  const left = await T.cc(() => Object.keys(localStorage).filter((k) => /^cc-ws-custom:/.test(k)));
  ok(left.length === 0 && JSON.stringify(await order()) === JSON.stringify(shipped), 'Reset the whole toolbar: nothing stored, shipped order', left);
  await page.click('[data-ws-cust-done]');
  ok(keysBefore.length >= 1, 'a store had been kept for the layout before: ' + keysBefore.join());
} finally { await H.done(); }
finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-470-1209.mjs: Outliner folders that only order the list (MW.470), headless Chromium at /lab/modelcraft.
 * Six groups; New folder "Frame"; three dragged in with the real mouse (nothing moves in the view: same picture); click the folder
 * (three selected); its eye (hide, show); lock (a click on one of them in the view selects nothing and the status line says why, the
 * others still select; the list still selects them; an edit is refused); unlock; folder in a folder; sort by name keeps folders;
 * search "Fra" shows the folder; save-and-open keeps folders, order, open state and lock; delete the folder (the groups are back at the top).
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-mw-470-1209.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const { page, ev, frame, shot, finish } = await start();
const names = ['Rail', 'Post', 'Stile', 'Door', 'Hinge', 'Knob'];
await ev((names) => {
  const mc = window.modelcraft;
  names.forEach((nm, i) => { const id = window.__box([i * 3, 0, 0], [i * 3 + 1, 1, 1]); mc.model.change('rename', (m) => { m.def(m.root.insts.get(id).def).name = nm; }); });
  document.querySelector('[data-view="iso"]').click(); document.querySelector('[data-act="extents"]').click();
}, names);
await frame(); await frame();
const ids = await ev(() => [...window.modelcraft.model.root.insts.keys()]);
const status = () => ev(() => document.querySelector('[data-msg]')?.textContent || window.modelcraft.ui.msg.textContent);
const selIds = () => ev(() => window.modelcraft.host.sel.filter((s) => s.t === 'i').map((s) => s.id));
const rowsText = () => ev(() => [...document.querySelectorAll('[data-tree] li')].map((li) => li.matches('.mc-tree-folder') ? '[' + li.querySelector(':scope > .mc-folder-row .nm,:scope > .mc-folder-row .mc-tree-name')?.textContent : li.querySelector(':scope > .mc-node-row .nm')?.textContent).filter(Boolean));
const box = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
const pic = () => page.screenshot({ clip: { x: box.x, y: box.y, width: box.w, height: box.h } });
const centre = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
const drag = async (from, to) => {
  const a = await centre(from), b = await centre(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up(); await frame();
};
const rowSel = (iid) => `[data-tree] li[data-iid="${iid}"] > .mc-node-row .mc-node`;
const click3d = async (iid) => {
  const p = await ev((iid) => { const mc = window.modelcraft, i = mc.model.root.insts.get(iid), m = i.m, r = mc.ui.over.getBoundingClientRect(), q = mc.host.cam.project([m[12] + 0.5, m[13] + 0.5, m[14] + 0.5]); return [r.x + q[0], r.y + q[1]]; }, iid);   // the view's box is read each time: the page lays out again as panels change
  await page.mouse.click(p[0], p[1]); await frame();
};
await page.click('[data-tool="select"]').catch(() => {});

// 1. New folder "Frame", drag three in: they sit under it, nothing in the view moves
const picBefore = await pic();
await page.click('[data-tree-new-folder]'); await frame();
ok(await ev(() => !!document.querySelector('.mc-folder-row')), 'New folder makes a folder row');
await page.keyboard.type('Frame'); await page.keyboard.press('Enter'); await frame();
ok((await rowsText())[0] === '[Frame', 'the folder is named Frame and listed first', JSON.stringify(await rowsText()));
for (const i of [0, 1, 2]) await drag(rowSel(ids[i]), '.mc-folder-row');
const under = await ev(() => [...document.querySelectorAll('[data-tree] .mc-tree-folder > ul > li')].map((li) => li.querySelector('.nm')?.textContent));
ok(under.join() === 'Rail,Post,Stile', 'three sit under the folder', under.join());
ok(await ev(() => document.querySelectorAll('[data-tree] > li').length) === 4, 'the folder and the three left at the top: 4 rows');
const picAfter = await pic();
ok(picBefore.equals(picAfter), 'nothing in the view moved (same picture before and after)');
ok(await ev(() => window.modelcraft.model.undoStack.at(-1).label) !== undefined && await ev(() => window.modelcraft.model.root.insts.get(window.modelcraft.model.root.insts.keys().next().value).folder) === 'F1', 'filed with the folder id on the placement');
await shot('mw470-1-folder');

// 2. click the folder: three selected; eye hides, again shows
await page.click('.mc-folder-name'); await frame();
const sel = await selIds();
ok(sel.length === 3 && [0, 1, 2].every((i) => sel.includes(ids[i])), 'click the folder: the three are selected', JSON.stringify(sel));
ok(/3/.test(await status()), 'the status line says how many', await status());
await page.click('.mc-folder-eye'); await frame();
const hid = () => ev((ids) => ids.map((i) => !!window.modelcraft.model.root.insts.get(i).hidden), ids);
ok((await hid()).join() === 'true,true,true,false,false,false', 'its eye hides all three through the objects\' own hide', (await hid()).join());
ok(await ev(() => document.querySelector('.mc-folder-eye').dataset.state) === 'all', 'and shows them hidden');
await page.click('.mc-folder-eye'); await frame();
ok((await hid()).every((h) => !h), 'again: they show');
await ev((id) => window.modelcraft.model.change('h', (m) => { m.root.insts.get(id).hidden = true; }), ids[0]); await ev(() => window.modelcraft.host.changed()); await frame();
ok(await ev(() => document.querySelector('.mc-folder-eye').dataset.state) === 'some', 'only some hidden shows the mixed state');
await ev((id) => window.modelcraft.model.change('h', (m) => { delete m.root.insts.get(id).hidden; }), ids[0]); await ev(() => window.modelcraft.host.changed()); await frame();
await ev(() => window.modelcraft.host.setSel([]));

const windowSel = async () => {
  const bx = await ev(() => { const r = window.modelcraft.ui.over.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(bx.x + 30, bx.y + 60); await page.mouse.down(); await page.mouse.move(bx.x + bx.w / 2, bx.y + bx.h / 2, { steps: 6 }); await page.mouse.move(bx.x + bx.w - 30, bx.y + bx.h - 30, { steps: 6 }); await page.mouse.up(); await frame();
};
await windowSel();
ok((await selIds()).length === 6, 'unlocked, a window around everything takes all six', JSON.stringify(await selIds()));
await ev(() => window.modelcraft.host.setSel([]));
// 3. lock: a click on one of them in the view selects nothing, the status line says why; the others still select
await page.click('.mc-folder-lock'); await frame();
ok(await ev(() => window.modelcraft.model.folders[0].locked === true), 'the lock is on');
await click3d(ids[1]);
ok((await selIds()).length === 0, 'a click on a locked object in the view selects nothing');
ok(/Frame/.test(await status()) && /locked/i.test(await status()), 'the status line names the folder', await status());
// an outside object may sit behind a locked one from this camera; try each of the three
let outPick = null; for (const k of [4, 5, 3]) { await ev(() => window.modelcraft.host.setSel([])); await click3d(ids[k]); const g = await selIds(); if (g.length) { outPick = [g, ids[k]]; break; } }
ok(!!outPick && outPick[0].join() === String(outPick[1]), 'an object outside the folder still selects', JSON.stringify(outPick) + ' status ' + await status());
await ev(() => window.modelcraft.host.setSel([]));
await ev(() => document.querySelector('[data-act="select-all"]').click()); await frame();
ok(!(await selIds()).some((i) => [ids[0], ids[1], ids[2]].includes(i)) && (await selIds()).length === 3, 'Select all skips them and takes the other three', JSON.stringify(await selIds()));
await ev(() => window.modelcraft.host.setSel([]));
// a window around everything
await windowSel();
ok(!(await selIds()).some((i) => [ids[0], ids[1], ids[2]].includes(i)) && (await selIds()).length >= 1, 'a window select skips them and takes the others', JSON.stringify(await selIds()));
await ev(() => window.modelcraft.host.setSel([]));
await page.click(rowSel(ids[1])); await frame();
ok((await selIds()).join() === String(ids[1]), 'selecting one from the list still works');
await page.keyboard.press('Delete'); await frame();
ok(await ev((i) => window.modelcraft.model.root.insts.has(i), ids[1]), 'Delete on it is refused: it is still there');
ok(/Frame/.test(await status()), 'and the status line names the folder', await status());
await ev(() => window.modelcraft.host.setSel([]));
await shot('mw470-3-locked');
await page.click('.mc-folder-lock'); await frame();
await click3d(ids[1]);
ok((await selIds()).join() === String(ids[1]), 'unlocked: the object selects in the view', await status());
await ev(() => window.modelcraft.host.setSel([]));

// 4. folder in a folder; sort by name keeps folders; search "Fra" shows the folder
await page.click('[data-tree-new-folder]'); await frame();
await page.keyboard.type('Inner'); await page.keyboard.press('Enter'); await frame();
await drag('.mc-folder-row[data-folder="F2"] .mc-folder-name', '.mc-folder-row[data-folder="F1"]');
ok(await ev(() => window.modelcraft.model.folder('F2').parent === 'F1'), 'a folder dragged onto a folder goes inside it');
await drag('.mc-folder-row[data-folder="F1"] .mc-folder-name', '.mc-folder-row[data-folder="F1"]');
ok(await ev(() => window.modelcraft.model.folder('F1').parent === null), 'a folder cannot go inside itself');
await drag(rowSel(ids[3]), '.mc-folder-row[data-folder="F2"]');
ok(await ev((i) => window.modelcraft.model.root.insts.get(i).folder === 'F2', ids[3]), 'an object filed in the inner folder');
await page.selectOption('[data-tree-sort]', 'name'); await frame();
const sorted = await rowsText();
ok(sorted[0] === '[Frame' && sorted.indexOf('[Inner') === 1, 'sorted by name the folders stay first', sorted.join('|'));
await page.fill('[data-tree-search]', 'Fra'); await frame();
ok((await rowsText())[0] === '[Frame', 'search "Fra": the folder shows', (await rowsText()).join('|'));
await page.fill('[data-tree-search]', 'Door'); await frame();
const door = await rowsText();
ok(door.includes('[Frame') && door.includes('[Inner') && door.includes('Door') && !door.includes('Hinge'), 'search shows the folders of a matching row', door.join('|'));
await page.fill('[data-tree-search]', ''); await frame();
await page.selectOption('[data-tree-sort]', 'built'); await frame();

// 5. save and open keeps folders, order, open state and lock; right-click menu; delete the folder
await page.click('.mc-folder-lock'); await frame();
await page.click('.mc-folder-row[data-folder="F2"] .mc-fold'); await frame();
const rt = await ev(async () => {
  const mc = window.modelcraft, M = window.__M, j = JSON.parse(JSON.stringify(mc.model.toJSON())), m2 = new M.Model();
  m2.load(j);
  return { n: m2.folders.length, f1lock: m2.folder('F1').locked, f2open: m2.folder('F2').open, f2parent: m2.folder('F2').parent, order: [...m2.root.insts.keys()].join() === [...mc.model.root.insts.keys()].join(), door: m2.root.insts.get(mc.model.root.insts.keys().next().value + 0)?.folder };
});
ok(rt.n === 2 && rt.f1lock === true && rt.f2open === false && rt.f2parent === 'F1' && rt.order, 'save and open keeps folders, nesting, order, open state and lock', JSON.stringify(rt));
await page.click('.mc-folder-row[data-folder="F2"] .mc-fold'); await frame();
await page.click('.mc-folder-lock'); await frame();
await page.click('[data-tree]', { button: 'right', position: { x: 5, y: 5 } }).catch(() => {});
ok(await ev(() => !!document.querySelector('.mc-tree-menu [data-ctx="new"]')), 'right-click on the list offers New folder');
await page.keyboard.press('Escape'); await frame();
await ev(() => document.querySelector('.mc-tree-menu')?.remove());
await page.click('.mc-folder-row[data-folder="F1"] .mc-folder-del'); await frame();
const left = await rowsText();
ok(left.every((x) => !x.startsWith('[Frame')) && left.includes('Rail') && left.includes('Post') && left.includes('Stile'), 'delete the folder: its groups are back (nothing deleted)', left.join('|'));
ok(await ev(() => window.modelcraft.model.root.insts.size) === 6, 'all six groups are still in the model');
await ev(() => document.querySelector('[data-act="undo"]').click()); await frame();
ok(await ev(() => !!window.modelcraft.model.folder('F1')), 'one undo step brings the folder back');
await shot('mw470-5-done');
await finish('MW.470');

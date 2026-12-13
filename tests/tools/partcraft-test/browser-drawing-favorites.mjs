#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-favorites.mjs — MW.330 drawing Favorites in the lab page https://getcadcraft.com/lab/partcraft (headless Chromium):
 * a surface finish kept as "Ra 1.6 machined", placed again twice, applied to a plain one (one undo), a frame and a weld symbol in
 * their own groups, the list after a reload, save to a file, remove, load it back, and "From this file" with Keep.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-drawing-favorites.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(100); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const clickAtView = async (u, v) => { const s = await pc(([u, v]) => window.partcraft.drawing.sheet.maps.front.toSheet(u, v), [u, v]); const p = await toScreen(s[0], s[1]); await page.mouse.click(p[0], p[1]); await wait(200); await settled(); };
  const menu = async (cmd) => { const direct = page.locator(`[data-cmd="dr-${cmd}"]:visible`).first(); if (await direct.count()) await direct.click(); else { await page.click('[data-annot-menu] > summary'); await page.click(`[data-annot-menu] [data-cmd="dr-${cmd}"]`); } await wait(200); };
  const pdraw = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.drawing || {})));
  const esc = async () => { await page.focus('[data-sheet] svg'); await page.keyboard.press('Escape'); await wait(150); };
  const favs = () => pc(() => JSON.parse(localStorage.getItem('partcraft.drawingFavorites') || '[]'));
  const setRa = async (v) => {  await pc((v) => { const k = [...document.querySelectorAll('.pc-props label, .pc-props .k')].find((e) => /^Ra/.test(e.textContent)); const i = document.getElementById(k.htmlFor) || k.nextElementSibling.querySelector('input') || k.nextElementSibling; i.value = String(v); i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await wait(250); await settled(); };
  const pickFile = async (file) => { /* the panel's own file input is created on click: use the chooser */ };
  void pickFile;
  const openPart = async () => {
    await h.open(); await pc(() => window.partcraft.built()); await wait(1500);
    await pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { if (x.close) x.close(); x.remove(); } });
    const json = await pc(() => {
      const { P, S } = window.partcraft; const part = P.newPart('Plate');
      const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
      return P.toJSON(part);
    });
    h.page.once('dialog', (dlg) => dlg.accept());
    await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), json); await wait(500);
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await built();
    await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled();
  };
  await page.evaluate(() => { try { localStorage.removeItem('partcraft.drawingFavorites'); } catch {} });
  await openPart();

  console.log('-- 1 a finish, kept as a favorite');
  await menu('finish'); await clickAtView(10, 10); await setRa(1.6);
  let d = await pdraw();
  ok(d.notes.length === 1 && d.notes[0].kind === 'finish' && d.notes[0].ra === 1.6, 'a finish symbol with Ra 1.6 is placed');
  await page.click('[data-fav-add]'); await page.waitForSelector('dialog[open] [data-fav-name]');
  const sug = await page.inputValue('dialog[open] [data-fav-name]');
  ok(/Ra 1\.6/.test(sug), 'the suggested name comes from the content: ' + sug);
  await page.fill('dialog[open] [data-fav-name]', 'Ra 1.6 machined'); await page.click('dialog[open] button[data-key="ok"]'); await wait(300);
  ok(await page.isVisible('[data-fav-group="finish"] [data-fav-place]'), 'it appears in the Favorites list under Surface finish');
  ok(await page.isVisible('[data-fav-group="finish"] svg.pc-fav-pic line'), 'with its picture');
  await shot('favorite-added');

  console.log('-- 2 place it twice');
  for (const [u, v] of [[30, 10], [50, 10]]) { await page.click('[data-fav-place]'); await wait(150); await clickAtView(u, v); }
  d = await pdraw();
  const fins = d.notes.filter((q) => q.kind === 'finish');
  ok(fins.length === 3 && fins.every((q) => q.ra === 1.6 && q.process === fins[0].process), 'three finishes with the same settings');
  ok(d.favorites?.length === 1 && d.favorites[0].name === 'Ra 1.6 machined', 'the favorite is also written in the drawing');

  console.log('-- 3 a plain finish, Apply');
  await menu('finish'); await clickAtView(70, 10); await setRa(3.2);
  const plainId = (await pdraw()).notes.at(-1).id;
  const before = await pc(() => window.partcraft.hist?.length ?? null);
  await page.click('[data-fav-apply]'); await wait(300); await settled();
  d = await pdraw();
  ok(d.notes.find((q) => q.id === plainId).ra === 1.6, 'Apply changed the plain finish to Ra 1.6');
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(300); await settled();
  d = await pdraw();
  ok(d.notes.find((q) => q.id === plainId).ra === 3.2, 'one undo brings Ra 3.2 back');
  void before;

  console.log('-- 4 a frame and a weld symbol');
  await menu('fcf'); await clickAtView(20, 16); await page.click('[data-fav-add]'); await page.fill('dialog[open] [data-fav-name]', 'Flat frame'); await page.click('dialog[open] button[data-key="ok"]'); await wait(300);
  await esc();
  await menu('weld'); await clickAtView(70, 16); await page.click('[data-fav-add]'); await page.fill('dialog[open] [data-fav-name]', 'Fillet weld'); await page.click('dialog[open] button[data-key="ok"]'); await wait(300);
  await esc();
  ok(await page.isVisible('[data-fav-group="fcf"]') && await page.isVisible('[data-fav-group="weld"]') && await page.isVisible('[data-fav-group="finish"]'), 'each kind has its group');
  await shot('three-groups');
  await page.fill('[data-fav-search]', 'weld'); await wait(300);
  ok(await page.locator('[data-fav-place]').count() === 1, 'the search box narrows the list by name');
  await page.fill('[data-fav-search]', ''); await wait(300);

  console.log('-- 4b right-click menu');
  { const s = await pc(() => window.partcraft.drawing.sheet.maps.front.toSheet(70, 10)); const p = await toScreen(s[0] + 1, s[1] + 3); const n0 = (await favs()).length;
    await page.mouse.click(p[0], p[1], { button: 'right' }); await wait(300);
    const shown = await page.isVisible('[data-fav-menu-add]');
    ok(shown, 'a right-click on a symbol offers Add to favorites');
    if (shown) { await page.click('[data-fav-menu-add]'); await page.waitForSelector('dialog[open] [data-fav-name]'); await page.fill('dialog[open] [data-fav-name]', 'Menu one'); await page.click('dialog[open] button[data-key="ok"]'); await wait(300); ok((await favs()).length === n0 + 1, 'the menu entry kept it'); const id = (await favs()).find((x) => x.name === 'Menu one')?.id; if (id) { await page.click(`[data-fav-remove="${id}"]`); await wait(300); } } }

  console.log('-- 5 reload');
  await pc(() => window.partcraft.drawing && 0);
  await page.reload(); await page.waitForSelector('[data-partcraft]'); await wait(1500);
  ok((await favs()).length === 3, 'the list is still in the browser after reload: ' + (await favs()).length);
  await openPart();
  await page.waitForSelector('[data-fav-panel]');
  ok(await page.locator('[data-fav-place]').count() === 3, 'the favorites are there in another drawing');
  await page.click('[data-fav-place][data-fav-place="f1"]'); await wait(150); await clickAtView(20, 20);
  d = await pdraw();
  ok(d.notes.length === 1 && d.favorites?.length === 1, 'a new drawing places from it and keeps its own copy');

  console.log('-- 6 save, remove, load');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-fav-save]')]);
  const fp = path.join(REPO, 'tmp/fav/favorites.pcfav.json'); await dl.saveAs(fp);
  const j = JSON.parse(fs.readFileSync(fp, 'utf8'));
  ok(j.app === 'PartCraft' && j.favorites.length === 3, 'the file holds three favorites');
  await page.click('[data-fav-remove="f2"]'); await wait(300);
  ok((await favs()).length === 2, 'one removed');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-fav-load]')]);
  await chooser.setFiles(fp); await wait(600);
  ok((await favs()).length === 3, 'loading the file brings it back');

  console.log('-- 7 from this file, Keep');
  for (let i = 0; i < 6 && await page.locator('[data-fav-remove]').count(); i++) { await page.locator('[data-fav-remove]').first().click(); await wait(250); }
  ok((await favs()).length === 0, 'the list is emptied through Remove');
  await wait(300);
  const vis = await page.isVisible('[data-fav-from-file] [data-fav-keep]');
  ok(vis, 'with an empty list the drawing\'s favorite shows under From this file');
  if (vis) { await page.click('[data-fav-from-file] [data-fav-keep]'); await wait(300); ok((await favs()).length === 1, 'Keep copies it to the list'); }
  await shot('from-this-file');
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors: ' + h.problems.join(' | '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/fav/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

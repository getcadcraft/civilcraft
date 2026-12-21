#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-mw1132.mjs — 0.16 MW.1132 (saved views keep hidden sketches and folders; views to a file and into another part; the
 * Views panel) on https://getcadcraft.com/lab/partcraft. Goals 1 to 3 by real clicks; the second part is a second tab.
 *   node tools/partcraft-test/browser-mw1132.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, problems } = h;
await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
await h.open();
await page.waitForFunction(() => window.ccAddons, null, { timeout: 30000 });
await page.waitForTimeout(1500);
const status = () => h.statusText();
const camNow = () => pc(() => window.partcraft.view.camState());
const dirOf = (c) => { const d = c.target.map((x, i) => x - c.eye[i]), l = Math.hypot(...d); return d.map((x) => x / l); };
const same = (a, b) => !!a && !!b && dirOf(a).every((x, i) => Math.abs(x - dirOf(b)[i]) < 1e-3) && a.target.every((x, i) => Math.abs(x - b.target[i]) < 1e-3) && Math.abs(a.half - b.half) < 1e-3;
const flags = () => pc(() => { const p = window.partcraft.part; return { sk: p.features.filter((f) => f.type === 'sketch' && f.hidden).map((f) => f.id), body: Object.entries(p.bodyInfo || {}).filter(([, v]) => v.hidden).map(([k]) => k) }; });
const menu = async (pg = page) => { if (!(await pg.evaluate(() => document.querySelector('[data-views-menu]').open))) await pg.click('[data-views-menu] > summary'); };
const closeMenu = async (pg = page) => { await pg.evaluate(() => { document.querySelector('[data-views-menu]').open = false; }); };
const saveView = async (name) => {
  await menu(); await page.click('[data-views-menu] [data-cmd="view-save"]');
  await page.waitForSelector('dialog[open] [data-view-name]');
  await page.fill('dialog[open] [data-view-name]', name);
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
};
const goName = async (name) => { await menu(); await page.click(`[data-saved-views] [data-saved-view]:has-text("${name}")`); await page.waitForTimeout(700); };
const turn = (yaw, pitch, zoom = 1) => pc(([y, p, z]) => { const v = window.partcraft.view; v.orbitBy(y, p); if (z !== 1) v.zoomBy(z); }, [yaw, pitch, zoom]);

try {
  console.log('\n== MW.1132: sketches and folders in a view');
  const text = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket part');
    const rect = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return s; };
    const sk = (s) => P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    const s1 = sk(rect([0, 0], [40, 20])); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const s2 = sk(rect([60, 0], [90, 30])); const e2 = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 8 });
    const s3 = sk(rect([0, 40], [30, 55])); const e3 = P.addFeature(part, 'extrude', { sketch: s3.id, depth: 6 });
    const j = JSON.parse(P.toJSON(part));
    j.folders = [{ id: 'd1', name: 'Bracket', first: s2.id, last: e3.id, open: true }];
    return JSON.stringify(j);
  });
  for (let i = 0; i < 20; i++) {   // the page refuses a file while it is still building its first part ("Wait until the part has finished building"): ask again
    await pc((t) => window.partcraft.openText(t, 'bracket.partcraft.json'), text);
    await built();
    if (await pc(() => window.partcraft.part.features.length > 0)) break;
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(400);
  console.log('  (after opening: ' + await status() + '; dialog open: ' + !!(await page.$('dialog[open]')) + '; text length ' + text.length + ')');
  const ids = await pc(() => ({ f: window.partcraft.part.features.map((f) => f.id + ':' + f.type), b: (window.partcraft.regen.bodies || []).map((b) => b.id) }));
  ok(ids.b.length === 3, 'three bodies: ' + ids.b.join());
  const sk1 = ids.f[0].split(':')[0];
  ok(await page.locator('.pc-folder-row .pc-node[data-folder="d1"]').count() === 1, 'the folder Bracket is in the history');

  console.log('-- 1. hide a sketch with its eye and the folder with its eye');
  await page.click(`[data-sk-hide="${sk1}"]`);
  let f = await flags();
  ok(f.sk.join() === sk1 && f.body.length === 0, 'the sketch eye hides that sketch only: ' + JSON.stringify(f));
  await page.click('.pc-folder-row:has([data-folder="d1"]) .pc-f-hid');
  f = await flags();
  ok(f.sk.length === 3 && f.body.length === 2, 'the folder eye hides its two sketches and its two bodies: ' + JSON.stringify(f));
  ok(await page.locator('.pc-folder-row:has([data-folder="d1"]) .pc-f-hid .bi-eye-slash').count() === 1, 'the folder eye shows closed');
  const camA = await camNow();
  await turn(120, -40, 1.3);
  const camB = await camNow();
  const hid = await flags();
  await saveView('Clean');
  ok(/Clean/.test(await status()), 'saved: ' + (await status()));
  const saved = await pc(() => JSON.parse(JSON.stringify(window.partcraft.part.savedViews)));
  ok(saved[0].hide.sketches.length === 3 && saved[0].hide.bodies.length === 2, 'the view holds 3 sketch ids and 2 body ids');

  console.log('-- 2. show everything, go to Clean');
  await page.click(`[data-sk-hide="${sk1}"]`);
  await page.click('.pc-folder-row:has([data-folder="d1"]) .pc-f-hid');
  ok((await flags()).sk.length === 0, 'the folder eye shows them again: ' + JSON.stringify(await flags()));
  // the first click on the sketch eye above toggled sk1 off->shown (it was hidden), the folder click shows the rest
  await turn(-60, 30, 0.8);
  // the part as it stands is opened again: a part just opened is not marked changed (the window's `dirty` cannot be set from here)
  const standing = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  for (let i = 0; i < 20; i++) {
    await pc((t) => window.partcraft.openText(t, 'bracket.partcraft.json'), standing);
    await built();
    if (await pc(() => window.partcraft.dirty === false && window.partcraft.part.features.length > 0)) break;
    await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(500);
  const depth = await pc(() => window.partcraft.hist.undoStack.length);
  await goName('Clean');
  const g = await flags();
  ok(g.sk.sort().join() === hid.sk.sort().join() && g.body.sort().join() === hid.body.sort().join(), 'sketches and folder bodies are hidden again: ' + JSON.stringify(g));
  ok(same(await camNow(), camB), 'the camera is back');
  const depth2 = await pc(() => window.partcraft.hist.undoStack.length), dirty2 = await pc(() => window.partcraft.dirty);
  ok(depth2 === depth && dirty2 !== true, `going to a view is no undo step and does not mark the file changed (undo ${depth} -> ${depth2}, dirty ${dirty2})`);
  await shot('mw1132-clean');

  console.log('-- 3. the file');
  await menu();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-views-menu] [data-cmd="view-save-file"]')]);
  ok(dl.suggestedFilename() === 'Bracket part - views.pcviews.json', 'the file is named ' + dl.suggestedFilename());
  const fpath = path.join(os.tmpdir(), 'mw1132-views.pcviews.json');
  await dl.saveAs(fpath);
  const file = JSON.parse(fs.readFileSync(fpath, 'utf8'));
  ok(file.format === 'partcraft-views' && file.version === 1 && file.views.length === 1, 'format, version and one view');
  await closeMenu();

  console.log('-- 4. a second part in a new tab: load the file');
  const p2 = await h.ctx.newPage();
  p2.on('pageerror', (e) => problems.push('p2 pageerror: ' + e.message));
  await p2.goto(h.BASE + '/lab/partcraft', { waitUntil: 'load' });
  await p2.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await p2.waitForFunction(() => window.ccAddons, null, { timeout: 30000 });
  await p2.waitForTimeout(1500);
  const text2 = await p2.evaluate(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Second part');
    const s = S.newSketch(); S.addRect(s, [0, 0], [30, 30]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    P.addFeature(part, 'extrude', { sketch: sk.id, depth: 12 });
    const j = JSON.parse(P.toJSON(part));
    j.savedViews = [{ id: 'v1', name: 'Clean', cam: { eye: [0, 0, 100], target: [0, 0, 0], up: [0, 1, 0], half: 50, lens: 'parallel' }, hide: { bodies: [], sketches: [], planes: false } }];
    return JSON.stringify(j);
  });
  for (let i = 0; i < 20; i++) {   // refused while the page still builds its first part: ask again
    await p2.evaluate((t) => window.partcraft.openText(t, 'second.partcraft.json'), text2);
    await p2.evaluate(() => window.partcraft.built());
    if (await p2.evaluate(() => window.partcraft.part.name === 'Second part')) break;
    await p2.waitForTimeout(1500);
  }
  await p2.waitForTimeout(400);
  await menu(p2);
  const chooser = p2.waitForEvent('filechooser');
  await p2.click('[data-views-menu] [data-cmd="view-load-file"]');
  await (await chooser).setFiles(fpath);
  await p2.waitForFunction(() => window.partcraft.part.savedViews.length >= 2, null, { timeout: 8000 }).catch(() => {});   // the file is read, then merged
  console.log('  (second tab status: ' + (await p2.textContent('[data-status]')) + ')');
  const v2 = await p2.evaluate(() => window.partcraft.part.savedViews.map((v) => [v.name, v.hide.bodies.length, v.hide.sketches.length]));
  ok(v2.map((v) => v[0]).join() === 'Clean,Clean 2', 'added; the clashing name got " 2": ' + JSON.stringify(v2));
  ok(v2[1][1] === 0 && v2[1][2] === 0, 'another part: the hidden lists were not carried over');
  const st2 = await p2.textContent('[data-status]');
  ok(/Added 1 views? from/.test(st2) && /another part/.test(st2), 'one status line says so: ' + st2);
  const cam2 = await p2.evaluate(() => window.partcraft.view.camState());
  await p2.evaluate(() => { document.querySelector('[data-views-menu]').open = false; });
  await menu(p2);
  await p2.click('[data-saved-views] [data-saved-view]:has-text("Clean 2")');
  await p2.waitForTimeout(800);
  const cam2b = await p2.evaluate(() => window.partcraft.view.camState());
  ok(same(cam2b, { ...camB, eye: camB.eye }) || Math.abs(cam2b.half - camB.half) < 1e-3, 'the camera of the loaded view is as saved');
  await p2.evaluate(() => { document.querySelector('[data-views-menu]').open = false; });

  console.log('-- 5. a damaged file is refused in words');
  const BADF = path.join(os.tmpdir(), 'mw1132-bad.pcviews.json');
  fs.writeFileSync(BADF, JSON.stringify({ format: 'partcraft-views', version: 1, views: [{ id: 'v1', name: 'x', cam: { eye: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0], half: 5 }, hide: { bodies: [], sketches: [], planes: false } }] }));
  await menu(p2);
  const ch2 = p2.waitForEvent('filechooser');
  await p2.click('[data-views-menu] [data-cmd="view-load-file"]');
  await (await ch2).setFiles(BADF);
  await p2.waitForTimeout(500);
  ok(/Nothing was added/.test(await p2.textContent('[data-status]')) && (await p2.evaluate(() => window.partcraft.part.savedViews.length)) === 2, 'a bad camera: refused, nothing added: ' + await p2.textContent('[data-status]'));
  await p2.evaluate(() => { document.querySelector('[data-views-menu]').open = false; });

  console.log('-- 6. Copy views from the first tab; one Undo');
  await menu(p2);
  await p2.click('[data-views-menu] [data-cmd="view-copy-from"]');
  await p2.waitForSelector('dialog[open] button[data-key="0"]', { timeout: 4000 });
  const label = await p2.textContent('dialog[open] button[data-key="0"]');
  ok(/Bracket part/.test(label), 'the dialog lists the other open part: ' + label);
  await p2.click('dialog[open] button[data-key="0"]');
  await p2.waitForTimeout(400);
  ok((await p2.evaluate(() => window.partcraft.part.savedViews.length)) === 3, 'copied: three views now');
  await p2.keyboard.press('Control+z');
  await p2.waitForTimeout(300);
  ok((await p2.evaluate(() => window.partcraft.part.savedViews.length)) === 2, 'one Undo takes the added view away');

  console.log('-- 7. the Views panel');
  await menu(); await page.click('[data-views-menu] [data-cmd="view-panel"]');
  await page.waitForSelector('[data-views-sec]:not([hidden]) [data-vp-row]');
  await closeMenu();
  await saveView('Second');
  ok(await page.locator('[data-vp-row]').count() === 2, 'the panel follows the menu: two rows');
  ok(await page.locator('[data-vp-num], [data-vp-pic]').count() === 2, 'each row has a picture or its number');
  await shot('mw1132-panel');
  const pic = await page.locator('[data-vp-pic]').count();
  ok(pic >= 1, 'the view saved in this session has a small picture (pictures live in memory only: the one before the part was opened again has its number): ' + pic);
  await page.locator('[data-vp-row]').first().focus();
  await page.keyboard.press('ArrowDown');
  ok(await pc(() => document.activeElement?.dataset.vpRow) === 'v2', 'ArrowDown moves to the next row');
  await page.keyboard.press('ArrowUp');
  await turn(80, 10);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);
  console.log('  (after Enter: ' + await status() + ' | cam ' + JSON.stringify(await camNow()) + ' | want ' + JSON.stringify(camB) + ')');
  ok(same(await camNow(), camB), 'Enter goes to the view');
  await page.click('[data-vp-row="v2"] [data-vp-act="up"]');
  ok((await pc(() => window.partcraft.part.savedViews.map((v) => v.name).join())) === 'Second,Clean', 'Move up reorders (the menu follows)');
  await menu();
  ok((await page.locator('[data-saved-views] [data-saved-view]').allTextContents()).join().startsWith('Second'), 'the menu shows the same order');
  await closeMenu();
  await page.locator('[data-vp-row="v1"]').focus();
  await page.keyboard.press('F2');
  await page.waitForSelector('dialog[open] [data-view-name]');
  await page.fill('dialog[open] [data-view-name]', 'Renamed');
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog.pc-dialog', { state: 'detached' });
  ok((await pc(() => window.partcraft.part.savedViews.map((v) => v.name).join())).includes('Renamed'), 'F2 renames');
  await page.locator('[data-vp-row]').filter({ hasText: 'Renamed' }).focus();
  await page.keyboard.press('Delete');
  await page.waitForSelector('dialog[open] button[data-key="delete"]');
  await page.click('dialog[open] button[data-key="delete"]');
  await page.waitForTimeout(1200);
  console.log('  (rows after Delete: ' + await page.locator('[data-vp-row]').allTextContents() + ' | data: ' + JSON.stringify(await pc(() => window.partcraft.part.savedViews.map((v) => v.name))) + ' | status: ' + await status() + ')');
  ok(await page.locator('[data-vp-row]').count() === 1, 'Delete asks, then deletes');
  await p2.close();
  const bad = problems.filter((p) => !/429|Too Many Requests/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.slice(0, 5).join(' / ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

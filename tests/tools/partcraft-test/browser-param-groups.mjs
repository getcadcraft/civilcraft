#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-param-groups.mjs — MW.673 (parameter groups) on the page as it ships: https://getcadcraft.com/lab/partcraft, the mesh kernel.
 * A part with 8 parameters: groups Size and Holes made under the table, 3 moved into each (the list, and one drag), 2 stay on top;
 * Holes folded; saved, the page loaded again, opened: folded and order kept. A grouped favorite with Favorites only; delete and Undo;
 * move and rename a group; the CSV export and name completion follow the same order.
 *   PC_EXACT=0 node tools/partcraft-test/browser-param-groups.mjs [--state <file>]
 *   tools/gpu-remote/run.sh --session mw673 --lab -- tools/partcraft-test/browser-param-groups.mjs --remote
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw673/shots'); fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  const open = async () => {
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    await page.evaluate(() => window.partcraft.built());
  };
  await open();
  h = { page, ctx, OUT, ok, problems, open,
    finish: async () => { console.log('machine: ' + await machine(await browser.newPage())); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
} else {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const { state } = cliArgs();
  h = await startHarness({ state, out: path.join(REPO, 'tmp/mw673/shots'), exact: false });
  fs.mkdirSync(h.OUT, { recursive: true });
}
const { page, ok } = h;
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(200); };
const shot = async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(h.OUT, n + '.png') }); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => { document.querySelector('dialog[data-autosave-dialog]')?.close(); }); };
/** The table as it is seen: "#Main", "#Size-" (folded) and the parameter names. */
const table = () => page.$$eval('[data-vars] tbody tr', (l) => l.filter((r) => r.offsetParent !== null).map((r) => (r.dataset.mainHead !== undefined ? '#Main' : r.dataset.groupHead !== undefined ? '#' + r.dataset.groupHead + (r.dataset.open === '1' ? '+' : '-') : r.dataset.var || '')).filter(Boolean).join(' '));
const data = () => pc(() => { const p = window.partcraft.part; return { groups: p.paramGroups || [], vars: p.params.vars.map((v) => v.name + ':' + (v.group || '')) }; });
const addGroup = async (name) => { await page.fill('[data-new-group]', name); await page.click('[data-add-group]'); await settle(); };
const move = async (v, g) => { await page.selectOption(`[data-group-of="${v}"]`, g); await settle(); };
const head = (g, what) => page.click(`[data-group-head="${g}"] [data-group-${what}]`);
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };

try {
  await noRecover();
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [-50, -25], [50, 25]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    part.params = { vars: [['width', 100], ['depth', 50], ['thick', 10], ['bolt', 6], ['pitch', 30], ['edge', 8], ['fit', 0.2], ['wall', 2]].map(([name, v]) => ({ name, expr: String(v) })), links: [{ target: e.id + '.depth', expr: 'thick' }] };
    window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
  });
  await settle(); await noRecover();
  await page.click('#pc-tab-params');
  const version = await pc(async () => JSON.parse((await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part)).version);
  ok(await table() === 'width depth thick bolt pitch edge fit wall' && await page.locator('[data-group-of]').count() === 0, 'no groups: the table as before, no group lists');

  console.log('\n== 1. groups, move, fold, save, load the page again, open');
  await addGroup('Size'); await addGroup('Holes');
  ok(await table() === '#Main width depth thick bolt pitch edge fit wall #Size+ #Holes+', 'two empty groups under the main ones: ' + await table());
  await addGroup('size');
  ok((await data()).groups.length === 2 && /already a group/.test(await page.textContent('[data-status]')), 'a taken name is refused: ' + await page.textContent('[data-status]'));
  for (const v of ['width', 'depth']) await move(v, 'Size');
  await page.setViewportSize({ width: 1440, height: 1800 });   // the grip and the head both in sight: a drag cannot scroll the panel here
  await page.dragAndDrop('[data-grip="thick"]', '[data-group-head="Size"]'); await settle();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const v of ['bolt', 'pitch', 'edge']) await move(v, 'Holes');
  let t = await table();
  ok(t === '#Main fit wall #Size+ width depth thick #Holes+ bolt pitch edge', '3 in each (one dragged), 2 on top: ' + t);
  await shot('mw673-1-groups');
  await head('Holes', 'toggle'); await settle();
  t = await table();
  ok(t === '#Main fit wall #Size+ width depth thick #Holes-' && await page.locator('tr[data-var="bolt"]').count() === 0, 'Holes folded: its rows are hidden: ' + t);
  await head('Holes', 'caret'); await settle(); ok(/#Holes\+ bolt/.test(await table()), 'the caret opens it');
  await head('Holes', 'caret'); await settle();
  await head('Holes', 'up'); await settle();
  t = await table();
  ok(t === '#Main fit wall #Holes- #Size+ width depth thick', 'Holes moved up: ' + t);
  await shot('mw673-2-folded');
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === version, 'the file version is not raised: ' + version);
  await h.open(); await noRecover();
  await pc((x) => window.partcraft.openText(x, 'Plate.partcraft.json'), saved); await settle(); await noRecover();
  await page.click('#pc-tab-params');
  t = await table();
  ok(t === '#Main fit wall #Holes- #Size+ width depth thick', 'page loaded again and the file opened: folded and order kept: ' + t);

  console.log('\n== 2. a grouped favorite, Favorites only');
  await page.click('[data-fav="depth"]'); await settle();
  ok(/#Size\+ depth width thick/.test(await table()), 'the favorite is first in its group: ' + await table());
  await page.click('[data-fav="wall"]'); await settle();
  await head('Holes', 'toggle'); await settle(); await page.click('[data-fav="edge"]'); await settle();
  await page.check('[data-fav-only]'); await settle();
  t = await table();
  ok(t === '#Main wall #Holes+ edge #Size+ depth', 'only favorites, under their group heads: ' + t);
  await shot('mw673-3-favorites');
  await page.uncheck('[data-fav-only]'); await settle();

  console.log('\n== 3. delete Size, Undo');
  await head('Size', 'delete'); await settle();
  t = await table();
  let d = await data();
  ok(t === '#Main depth wall width thick fit #Holes+ edge bolt pitch' && d.groups.length === 1, 'Size deleted: its parameters are on top: ' + t);
  await shot('mw673-4-deleted');
  await undo();
  t = await table(); d = await data();
  ok(t === '#Main wall fit #Holes+ edge bolt pitch #Size+ depth width thick' && d.groups.length === 2 && d.vars.includes('thick:Size'), 'Undo brings Size back with its parameters: ' + t);

  console.log('\n== rename, the same order elsewhere');
  await head('Size', 'rename'); await page.fill('[data-group-name-box]', 'Outline'); await page.press('[data-group-name-box]', 'Enter'); await settle();
  d = await data();
  ok(d.groups.map((g) => g.name).join() === 'Holes,Outline' && d.vars.includes('width:Outline'), 'renamed, members follow: ' + JSON.stringify(d.groups));
  await head('Outline', 'rename'); await page.press('[data-group-name-box]', 'Escape'); await settle();
  ok(await page.locator('[data-group-name-box]').count() === 0 && (await data()).groups[1].name === 'Outline', 'Esc leaves the name');
  const order = 'wall,fit,edge,bolt,pitch,depth,width,thick';
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-params-export]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')[0]).join();
  ok(csv === order, 'CSV export in the listing order: ' + csv);
  const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-table-export]')]);
  const cols = fs.readFileSync(await dl2.path(), 'utf8').split(/\r?\n/)[0].replace(/^﻿/, '');
  ok(cols === 'name,' + order, 'design table columns in the same order: ' + cols);
  await page.fill('[data-new-expr]', ''); await page.click('[data-new-expr]'); await page.press('[data-new-expr]', 'Control+Space'); await page.waitForTimeout(200);
  const offered = await page.$$eval('[role="listbox"] [role="option"]', (l) => l.filter((x) => x.getClientRects().length).map((x) => x.textContent.trim()));
  ok(offered.length > 2 && offered[0].startsWith('wall') && offered[1].startsWith('edge') && offered[2].startsWith('depth'), 'name completion: favorites, in the listing order: ' + offered.slice(0, 5).join(' | '));
  await page.keyboard.press('Escape');
  await page.click('#pc-tab-params'); await shot('mw673-5-end');
  console.log('\n== 4. groups inside groups (MW.1119)');
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Table'), sk = S.newSketch(); S.addRect(sk, [-50, -25], [50, 25]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    part.params = { vars: ['width', 'leg_h', 'leg_w', 'foot_d'].map((name, i) => ({ name, expr: String(10 + i) })), links: [] };
    window.partcraft.openText(P.toJSON(part), 'Table.partcraft.json');
  });
  await settle(); await noRecover();
  await page.click('#pc-tab-params');
  for (const g of ['Frame', 'Legs', 'Feet']) await addGroup(g);
  await move('leg_h', 'Legs'); await move('leg_w', 'Legs'); await move('foot_d', 'Feet');
  const inside = async (g, p) => { await page.selectOption(`[data-group-head="${g}"] [data-group-inside]`, { label: p }); await settle(); };
  ok(await page.locator('[data-group-head="Frame"] [data-group-inside]').count() === 1 && await page.locator('[data-group-head="Frame"] [data-group-out]').count() === 0, 'every group has Put inside…; a top group has no Take out');
  await inside('Legs', 'Frame');
  const opts = await page.$$eval('[data-group-head="Legs"] [data-group-inside] option', (o) => o.map((x) => x.textContent).join('|'));
  ok(opts === 'Put inside…|Feet', 'the list of Legs leaves out its own parent and itself: ' + opts);
  await inside('Feet', 'Frame \u203a Legs');
  t = await table();
  ok(t === '#Main width #Frame+ #Legs+ leg_h leg_w #Feet+ foot_d', 'Frame › Legs › Feet in tree order: ' + t);
  ok(await page.$eval('[data-group-head="Feet"] .pc-pgroup-box', (b) => parseFloat(getComputedStyle(b).paddingInlineStart) > parseFloat(getComputedStyle(document.querySelector('[data-group-head="Legs"] .pc-pgroup-box')).paddingInlineStart)), 'deeper groups are indented');
  ok((await page.$$eval('[data-group-of="leg_h"] option', (o) => o.map((x) => x.textContent))).includes('Frame \u203a Legs'), "the parameter's group menu lists groups by path");
  await shot('mw1119-1-tree');
  await head('Frame', 'toggle'); await settle();
  t = await table();
  ok(t === '#Main width #Frame-', 'Frame folded hides everything inside: ' + t);
  ok(/Frame \(3\)/.test(await page.textContent('[data-group-head="Frame"]')), 'the folded line says 3: ' + (await page.textContent('[data-group-head="Frame"]')).trim());
  await head('Frame', 'toggle'); await settle();
  const savedTree = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await h.open(); await noRecover();
  await pc((x) => window.partcraft.openText(x, 'Table.partcraft.json'), savedTree); await settle(); await noRecover();
  await page.click('#pc-tab-params');
  ok(await table() === '#Main width #Frame+ #Legs+ leg_h leg_w #Feet+ foot_d', 'saved and opened again: the same tree: ' + await table());
  await head('Feet', 'out'); await settle();
  ok(/#Frame\+ #Legs\+ leg_h leg_w #Feet\+ foot_d/.test(await table()) && (await data()).groups.find((g) => g.name === 'Feet').parent === undefined, 'Take out puts Feet at the top: ' + await table());
  await undo();
  ok((await data()).groups.find((g) => g.name === 'Feet').parent === 'Legs', 'Undo puts Feet back inside Legs');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await settle();
  ok((await data()).groups.find((g) => g.name === 'Feet').parent === undefined, 'Redo takes it out again');
  await undo();
  await head('Legs', 'delete'); await settle();
  ok((await data()).groups.find((g) => g.name === 'Feet').parent === 'Frame', 'deleting Legs moves Feet up to Frame');
  await undo();

  const errs = h.problems.filter((p) => !/favicon|404|status of 429/.test(p));
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join(' | '));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); await shot('mw673-stopped').catch(() => {}); }
await h.finish();

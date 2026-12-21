#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-near.mjs — ModelCraft Find nearby (0.16 MW.1196) in the real page (/lab/modelcraft): six groups A..F, Find nearby 150 mm and 500 mm,
 * a row click (the two closest points), Select all, a component placed three times, a group open for editing, the messages for nothing / faces /
 * a bad distance, and 2,000 small boxes timed.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1196mc --lab --timeout 600 -- tools/modelcraft-test/browser-near.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1196mc'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const errors = [];
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  await page.addInitScript(() => window.addEventListener('unhandledrejection', (e) => console.error('unhandled: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason))));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer && window.ccInput, null, { timeout: 60000 });
  return page;
}
const status = (page) => page.evaluate(() => window.modelcraft.ui.msg.textContent);
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('dialog[data-dialog="near"] [data-near="row"]')].map((b) => ({ name: b.firstChild.textContent, label: b.lastChild.textContent, dist: Number(b.dataset.dist), touching: b.dataset.touching === '1', id: b.dataset.id })));
const find = async (page, text) => {
  await page.fill('[data-near="dist"]', text);
  await page.click('[data-near="go"]');
  await page.waitForTimeout(150);
};
const names = (r) => r.map((x) => x.name).join(',');
try {
  const page = await open();
  // groups at the model level: cubes of 1 m (centered in x and y, standing on z 0)
  const build = (defs) => page.evaluate(async (specs) => {
    const P = await import('/assets/apps/modelcraft/dev/mesh/primitives.js'), M = window.modelcraft.model, ids = {};
    M.change('near model', (x) => {
      for (const s of specs) {
        const d = x.newMeshDef(P.makePrimitive('cube', { size: s.size || 1 }), s.name);
        if (s.kind) x.defs.get(d.id).kind = s.kind;
        const id = x.place(x.root, d.id, s.m || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, s.x, s.y || 0, 0, 1]);
        x.root.insts.get(id).name = s.name; ids[s.name] = id;
      }
    });
    return ids;
  }, defs);
  const s = Math.SQRT1_2, cx = 0.5 + 0.145 * s;
  const ids = await build([{ name: 'A', x: 0 }, { name: 'B', x: 1.05 }, { name: 'C', x: 1.4 }, { name: 'E', x: -1 }, { name: 'F', x: 6 },
    { name: 'D', m: [3 * s, -3 * s, 0, 0, 0.05 * s, 0.05 * s, 0, 0, 0, 0, 1, 0, cx, cx, 0, 1] }]);
  const select = (ids_) => page.evaluate((a) => { window.modelcraft.host.path = []; window.modelcraft.host.setSel(a.map((id) => ({ t: 'i', id }))); }, ids_);
  const run = () => page.evaluate(() => window.ccInput.run('edit.select-near'));
  const closeP = () => page.evaluate(() => document.querySelector('dialog[data-dialog="near"]')?.close());

  console.log('== goal 1: six groups, A selected');
  const menu = await page.evaluate(() => window.ccInput.commands?.get?.('edit.select-near') ? 'registered' : (window.ccInput.run ? 'run exists' : ''));
  ok(!!menu, 'the command is registered: ' + menu);
  await select([ids.A]); await run();
  await page.waitForSelector('dialog[data-dialog="near"][open]', { timeout: 8000 }).catch(async () => { console.log('  debug: status=' + JSON.stringify(await status(page)) + ' sel=' + JSON.stringify(await page.evaluate(() => window.modelcraft.host.sel)) + ' errors=' + JSON.stringify(errors)); throw new Error('panel did not open'); });
  await find(page, '150 mm');
  let r = await rows(page);
  ok(names(r) === 'E,B,D', '150 mm: E, B, D in that order: ' + names(r) + ' ' + r.map((x) => x.label).join(' | '));
  ok(r[0].touching && /touching/.test(r[0].label) && Math.abs(r[1].dist - 0.05) < 1e-9 && Math.abs(r[2].dist - 0.12) < 1e-6, 'E touching, B 50 mm, D 120 mm (bar whose box overlaps A)');
  console.log('  line: ' + await page.textContent('[data-near="line"]'));
  await page.screenshot({ path: path.join(OUT, 'near-150.png') });
  await find(page, '500 mm');
  r = await rows(page);
  ok(/^E,B,D,C$|^E,B,C,D$/.test(names(r)) && Math.abs(r.find((x) => x.name === 'C').dist - 0.4) < 1e-9, '500 mm adds C at 400 mm: ' + names(r));
  await find(page, '150 mm'); r = await rows(page);

  console.log('== goal 2: a row click and Select all');
  await page.click('[data-near="row"][data-id="' + ids.B + '"]');
  const one = await page.evaluate(() => ({ sel: window.modelcraft.host.sel.map((x) => x.t + ':' + x.id), ov: window.modelcraft.host.overlayState }));
  ok(one.sel.length === 1 && one.sel[0] === 'i:' + ids.B, 'the row highlights (selects) B');
  ok(one.ov?.lines?.length === 1 && one.ov.points?.length === 2 && Math.abs(one.ov.lines[0].a[0] - 0.5) < 1e-9 && Math.abs(one.ov.lines[0].b[0] - 0.55) < 1e-9, 'a line between the two closest points (x 0.5 and 0.55): ' + JSON.stringify(one.ov?.lines?.[0]));
  await page.screenshot({ path: path.join(OUT, 'near-row-B.png') });
  const undoBefore = await page.evaluate(() => window.modelcraft.model.undoStack?.length ?? window.modelcraft.model.history?.length ?? null);
  await page.click('[data-near="all"]');
  const all = await page.evaluate(() => ({ sel: window.modelcraft.host.sel.map((x) => x.t + ':' + x.id).sort(), ov: window.modelcraft.host.overlayState }));
  ok(JSON.stringify(all.sel) === JSON.stringify([ids.E, ids.B, ids.D].map((i) => 'i:' + i).sort()) && !all.sel.includes('i:' + ids.A), 'Select all: E, B and D selected, A not');
  ok(!all.ov, 'the line is gone after Select all');
  const undoAfter = await page.evaluate(() => window.modelcraft.model.undoStack?.length ?? window.modelcraft.model.history?.length ?? null);
  ok(undoBefore === undoAfter, 'a selection is not an edit: no undo step (' + undoBefore + ' = ' + undoAfter + ')');
  // Hide must see the selection
  await closeP();
  await page.evaluate(() => window.ccInput.run('edit.hide'));
  const hid = await page.evaluate((i) => [i.E, i.B, i.D, i.A].map((id) => !!window.modelcraft.model.root.insts.get(id).hidden), ids);
  ok(hid.join() === 'true,true,true,false', 'Hide acts on the three selected: ' + hid);
  await page.evaluate(() => window.ccInput.run('edit.unhide-all'));

  console.log('== goal 4: messages');
  await page.evaluate(() => window.modelcraft.host.setSel([]));
  await run();
  ok(/Select one group or component/.test(await status(page)), 'nothing selected: ' + await status(page));
  ok(!(await page.$('dialog[data-dialog="near"][open]')), 'no panel opened');
  const face = await page.evaluate(async () => {
    const MM = await import('/assets/apps/modelcraft/dev/model.js'), M = window.modelcraft.model;
    M.change('loose face', (x) => MM.addPolygon(x.root, [[3, 3, 0], [4, 3, 0], [4, 4, 0], [3, 4, 0]], [0, 0, 1]));
    const id = [...M.root.faces.keys()].at(-1);
    window.modelcraft.host.path = []; window.modelcraft.host.setSel([{ t: 'f', id }]);
    return id;
  });
  await run();
  ok(/not faces or edges/.test(await status(page)) && !(await page.$('dialog[data-dialog="near"][open]')), 'a face selected: ' + await status(page));
  await select([ids.A, ids.B]); await run();
  ok(/just one group or component/.test(await status(page)), 'two objects selected: ' + await status(page));
  await select([ids.A]); await run();
  await page.waitForSelector('dialog[data-dialog="near"][open]');
  await find(page, '0');
  ok(/above zero/.test(await page.textContent('[data-near="err"]')) && (await rows(page)).length === 0, 'distance 0: the field\'s own error, no rows: ' + await page.textContent('[data-near="err"]'));
  await find(page, 'abc');
  ok(/above zero/.test(await page.textContent('[data-near="err"]')) && (await rows(page)).length === 0, 'a word: the field\'s own error, no rows');
  await closeP();
  await select([ids.F]); await run();
  await page.waitForSelector('dialog[data-dialog="near"][open]');
  await find(page, '1 m');
  ok(/Nothing is within/.test(await page.textContent('[data-near="line"]')) && (await rows(page)).length === 0, 'nothing near F within 1 m: ' + await page.textContent('[data-near="line"]'));
  await closeP();

  console.log('== goal 3: a component placed three times; a group open for editing');
  const page2 = await open();
  const ids2 = await page2.evaluate(async () => {
    const P = await import('/assets/apps/modelcraft/dev/mesh/primitives.js'), M = window.modelcraft.model, out = { copies: [] };
    const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    M.change('copies', (x) => {
      const a = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'A'); out.A = x.place(x.root, a.id, at(0, 0, 0)); x.root.insts.get(out.A).name = 'A';
      const k = x.newMeshDef(P.makePrimitive('cube', { size: 0.1 }), 'Peg'); x.defs.get(k.id).kind = 'component';
      [[0, -0.56], [0.2, -0.59], [-0.2, -0.62]].forEach(([px, py]) => { const id = x.place(x.root, k.id, at(px, py - 0.05 + 0.0, 0)); x.root.insts.get(id).name = 'Peg'; out.copies.push(id); });
    });
    window.modelcraft.host.path = []; window.modelcraft.host.setSel([{ t: 'i', id: out.A }]);
    return out;
  });
  await page2.evaluate(() => window.ccInput.run('edit.select-near'));
  await page2.waitForSelector('dialog[data-dialog="near"][open]');
  await find(page2, '150 mm');
  const r3 = await rows(page2);
  ok(r3.length === 3 && r3.every((x) => x.name === 'Peg') && new Set(r3.map((x) => x.id)).size === 3, 'three copies, three lines, each its own id');
  ok(r3.map((x) => x.dist.toFixed(4)).join() === '0.0600,0.0900,0.1200', 'each with its own distance: ' + r3.map((x) => x.dist.toFixed(4)).join());
  await page2.screenshot({ path: path.join(OUT, 'near-copies.png') });
  // a group open for editing: A and a peg inside a group, an outsider next to the group
  await page2.evaluate(() => document.querySelector('dialog[data-dialog="near"]')?.close());
  const grp = await page2.evaluate((i) => {
    const M = window.modelcraft.model, host = window.modelcraft.host, out = {};
    M.change('make group', (x) => { out.G = x.makeGroup(x.root, [{ t: 'i', id: i.A }, { t: 'i', id: i.copies[0] }], 'group', 'Grp'); });
    const def = M.context([out.G]).def;
    out.inner = [...def.insts].map(([id, n]) => ({ id, name: n.name }));
    host.path = [out.G];
    host.setSel([{ t: 'i', id: out.inner.find((q) => q.name === 'A').id }]);
    return out;
  }, ids2);
  await page2.evaluate(() => window.ccInput.run('edit.select-near'));
  await page2.waitForSelector('dialog[data-dialog="near"][open]');
  await find(page2, '500 mm');
  const r4 = await rows(page2);
  ok(r4.length === 1 && r4[0].name === 'Peg' && r4[0].id === String(grp.inner.find((q) => q.name === 'Peg').id), 'in the open group only that level is searched (the two other pegs outside are not listed): ' + names(r4));

  console.log('== goal 5: 2,000 small boxes');
  const page3 = await open();
  const ids3 = await page3.evaluate(async () => {
    const P = await import('/assets/apps/modelcraft/dev/mesh/primitives.js'), M = window.modelcraft.model, out = [];
    M.change('grid', (x) => {
      const k = x.newMeshDef(P.makePrimitive('cube', { size: 0.1 }), 'Box'); x.defs.get(k.id).kind = 'component';
      for (let i = 0; i < 2000; i++) { const id = x.place(x.root, k.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 50) * 0.2, Math.floor(i / 50) * 0.2, 0, 1]); out.push(id); }
    });
    window.modelcraft.host.path = []; window.modelcraft.host.setSel([{ t: 'i', id: out[1025] }]);
    return out.length;
  });
  await page3.evaluate(() => window.ccInput.run('edit.select-near'));
  await page3.waitForSelector('dialog[data-dialog="near"][open]');
  const t = await page3.evaluate(async () => {
    const field = document.querySelector('[data-near="dist"]'); field.value = '250 mm';
    const t0 = performance.now(); document.querySelector('[data-near="go"]').click();
    return { ms: performance.now() - t0, n: document.querySelectorAll('[data-near="row"]').length };
  });
  console.log('  timing: ' + ids3 + ' boxes, 250 mm: ' + t.ms.toFixed(0) + ' ms, ' + t.n + ' rows');
  ok(t.ms < 2000 && t.n === 8, '2,000 boxes answered in ' + t.ms.toFixed(0) + ' ms (limit 2000), 8 neighbors');
} catch (e) { console.log('  FAIL error: ' + e.message); fail++; }
console.log(`\n${pass} ok, ${fail} failed; page errors: ${errors.length}`);
for (const e of errors.slice(0, 5)) console.log('  ' + e);
await browser.close();
process.exit(fail ? 1 : 0);

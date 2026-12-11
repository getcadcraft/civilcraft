#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * 0.13 PO.3 in ModelCraft's real /lab page: Edit > More > My objects, keep an object file, "Put it in the model" adds the object's box to the model at its own
 * place and size (millimetres in the file, metres in the model; hand numbers below), one undo takes it away, "Save the file" downloads the same object, remove.
 * Same steps as the other apps' tests (tools/sheets-detail-12/myobj-common.mjs).
 *   flock /var/lock/cmp-browser.lock nice -n 10 timeout 400 node tools/modelcraft-test/browser-myobj-model.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { run, ok, panelSteps, ITEM, OUT } from '../sheets-detail-12/myobj-common.mjs';
await run('modelcraft', async (page, { shot }) => {
  await page.goto('https://getcadcraft.com/lab/modelcraft', { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  const n = await page.locator('[data-edit-menu] [data-act="my-objects"]').count();
  ok(n === 1, 'ModelCraft: Edit > More has My objects', n);
  const open = async () => { await page.evaluate(() => { const d = document.querySelector('[data-edit-menu]'); if (d) d.open = true; }); await page.click('[data-edit-menu] [data-act="my-objects"]'); };
  const sent = JSON.parse(fs.readFileSync(ITEM, 'utf8'));
  await panelSteps(page, shot, { appName: 'ModelCraft', open, use: async (card) => {
    const before = await page.evaluate(() => window.modelcraft.model.root.insts.size);
    await page.click(card + ' [data-myobj-use="model"]');
    await page.waitForFunction((b) => window.modelcraft.model.root.insts.size === b + 1, before, { timeout: 15000 });
    const got = await page.evaluate(() => {
      const mc = window.modelcraft, m = mc.model, [iid, inst] = [...m.root.insts].pop(), d = m.def(inst.def);
      const b = m.bbox(d, inst.m);
      return { name: d.name, min: b.min, max: b.max, sel: mc.host.sel.map((s) => s.id).includes(iid), faces: d.faces.size, units: m.units };
    });
    const mm = (v) => v.map((x) => Math.round(x * 1e6) / 1000);   // metres -> mm, to the micrometre
    // the fixture's box: x -215.9..215.9, y -381..0, z 558.8..863.6 mm (w 431.8, d 381, h 304.8)
    ok(/^SD12 test sink(#\d+)?$/.test(got.name) && got.faces === 6, 'ModelCraft: one group named for the object (the model adds #n) with 6 faces', got);
    ok(JSON.stringify(mm(got.min)) === JSON.stringify([-215.9, -381, 558.8]) && JSON.stringify(mm(got.max)) === JSON.stringify([215.9, 0, 863.6]), 'ModelCraft: its box is the object\'s own (431.8 x 381 x 304.8 mm, rim from 558.8 mm) in metres', [mm(got.min), mm(got.max)]);
    ok(got.sel, 'ModelCraft: the new group is selected');
    await page.evaluate(() => { window.modelcraft.model.undo(); });
    ok(await page.evaluate((b) => window.modelcraft.model.root.insts.size === b, before), 'ModelCraft: one undo takes it away');
    await shot('modelcraft-put-in-model');
    // Save the file (open the panel again if "Put it in the model" closed it)
    if (!(await page.isVisible('dialog[data-myobj][open]'))) await open();
    await page.waitForSelector(card, { timeout: 15000 });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(card + ' [data-myobj-use="file"]')]);
    const f = path.join(OUT, 'model-object.item.json'); await d.saveAs(f);
    const back = JSON.parse(fs.readFileSync(f, 'utf8'));
    ok(/SD12 test sink\.item\.json$/.test(d.suggestedFilename()) && back.name === 'SD12 test sink' && JSON.stringify(back.body) === JSON.stringify(sent.body), 'ModelCraft: Save the file downloads "' + d.suggestedFilename() + '" with the same body', back.body);
  } });

  // ---- 0.14 MW.503: folders, drag into the view, kept on this computer ----
  page.on('pageerror', (e) => console.log('  page error: ' + e.message.slice(0, 300)));
  const D = 'dialog[data-myobj][open]', card = (n) => D + ' [data-myobj-card]:has-text("' + n + '")';
  const names = ['SD12 Basin', 'SD12 Tap', 'SD12 Oven', 'SD12 Bin', 'SD12 Chair'];
  const files = names.map((n, i) => ({ name: n.replace(/\W+/g, '_') + '.item.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...sent, name: n, body: { ...sent.body, h: 300 + i * 10 } })) }));
  if (!(await page.isVisible(D))) await open();
  await page.waitForSelector(D + ' [data-myobj-keep]:not([hidden])', { timeout: 15000 });
  await page.setInputFiles(D + ' [data-myobj-file]', files);
  await page.waitForSelector(card('SD12 Chair'), { timeout: 40000 });
  await page.fill(D + ' [data-myobj-q]', '');   // the shared steps left a search in the box
  ok(await page.locator(D + ' [data-myobj-card]').count() >= 5, 'MW.503 case 1: five objects in My objects');
  const mkFolder = async (btn, name) => { await page.click(btn); await page.fill(D + ' [data-myobj-ask-input]', name); await page.press(D + ' [data-myobj-ask-input]', 'Enter'); await page.waitForSelector('li[data-myobj-folder="' + name + '"], li[data-myobj-folder$="/' + name + '"]', { timeout: 10000 }); };
  const drag = async (from, to) => { const a = await page.locator(from).first().boundingBox(), b = await page.locator(to).first().boundingBox(); await page.mouse.move(a.x + 20, a.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 30, b.y + 6, { steps: 8 }); await page.mouse.up(); };
  await mkFolder(D + ' [data-myobj-newfolder]', 'Kitchen').catch(async (e) => { console.log('  ask: ' + (await page.locator(D + ' [data-myobj-ask]').innerHTML()).slice(0, 400) + ' | say: ' + (await page.textContent(D + ' [data-myobj-say]')) + ' | list: ' + (await page.locator(D + ' [data-myobj-list]').innerHTML()).slice(0, 300)); throw e; });
  const inFolder = (f, n) => 'li[data-myobj-folder="' + f + '"] [data-myobj-card]:has-text("' + n + '")';
  await drag(card('SD12 Basin'), '[data-myobj-dropfolder="Kitchen"]');
  await page.waitForSelector(inFolder('Kitchen', 'SD12 Basin'), { timeout: 15000 });
  await drag(card('SD12 Tap'), '[data-myobj-dropfolder="Kitchen"]');
  await page.waitForSelector(inFolder('Kitchen', 'SD12 Tap'), { timeout: 15000 });
  ok(true, 'MW.503 case 1: two objects dragged into Kitchen');
  await page.click('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-newin]'); await page.fill(D + ' [data-myobj-ask-input]', 'Sinks'); await page.press(D + ' [data-myobj-ask-input]', 'Enter');
  await page.waitForSelector('li[data-myobj-folder="Kitchen/Sinks"]', { timeout: 10000 });
  await drag(card('SD12 Oven'), '[data-myobj-dropfolder="Kitchen/Sinks"]');
  await page.waitForSelector(inFolder('Kitchen/Sinks', 'SD12 Oven'), { timeout: 15000 });
  ok(true, 'MW.503 case 1: "Sinks" inside Kitchen holds one more');
  // it is filed on the account: a fresh list shows the same folders
  const served = await page.evaluate(async () => { const t = JSON.parse(sessionStorage.getItem('modelcraft.library.token')).token; const r = await fetch('/api/v1/library/my-items?per=100', { headers: { Authorization: 'Bearer ' + t } }); return (await r.json()).data.items.filter((i) => /^SD12/.test(i.name)).map((i) => i.name + '=' + i.folder).sort(); });
  ok(served.includes('SD12 Oven=Kitchen/Sinks') && served.includes('SD12 Basin=Kitchen'), 'MW.503: the folders are on the account, not only in the page', served);
  await shot('modelcraft-myobj-folders');
  // case 2: search, then remove Sinks
  await page.fill(D + ' [data-myobj-q]', 'oven');
  await page.waitForSelector(card('SD12 Oven'), { timeout: 10000 });
  ok(/in Kitchen\/Sinks/.test(await page.textContent(card('SD12 Oven'))) && await page.locator(D + ' [data-myobj-card]').count() === 1, 'MW.503 case 2: search "oven" finds it, in its folder');
  await page.fill(D + ' [data-myobj-q]', '');
  await page.waitForSelector('li[data-myobj-folder="Kitchen/Sinks"]');
  await page.click('li[data-myobj-folder="Kitchen/Sinks"] > .myobj-frow [data-myobj-folder-remove]');
  await page.waitForSelector(inFolder('Kitchen', 'SD12 Oven'), { timeout: 15000 });
  ok(await page.locator('li[data-myobj-folder="Kitchen/Sinks"]').count() === 0, 'MW.503 case 2: Remove "Sinks": its object is in Kitchen again, not deleted');
  // case 3: drag from the list onto the top of a box in the view; undo removes it
  await page.click(card('SD12 Chair') + ' [data-myobj-use="model"]');
  await page.waitForFunction(() => window.modelcraft.model.root.insts.size >= 1, null, { timeout: 15000 });
  const box = await page.evaluate(() => { const mc = window.modelcraft, [iid, inst] = [...mc.model.root.insts].pop(), b = mc.model.bbox(mc.model.def(inst.def), inst.m); mc.cam.fit({ min: b.min.map((v) => v - 0.5), max: b.max.map((v) => v + 0.5) }); mc.view.invalidate?.(); return { min: b.min, max: b.max }; });
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  if (!(await page.isVisible(D))) await open();
  await page.waitForSelector(card('SD12 Bin'));
  const top = await page.evaluate((b) => { const mc = window.modelcraft, r = mc.ui.over.getBoundingClientRect(), s = mc.cam.project([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]]); return { x: r.left + s[0], y: r.top + s[1] }; }, box);
  const src = await page.locator(card('SD12 Bin')).first().boundingBox();
  await page.mouse.move(src.x + 20, src.y + 10); await page.mouse.down();
  await page.mouse.move(src.x + 60, src.y + 40, { steps: 4 });
  await page.mouse.move(5, 5, { steps: 6 });
  await page.mouse.move(top.x, top.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction((b) => window.modelcraft.model.root.insts.size === b + 1, before, { timeout: 15000 });
  const landed = await page.evaluate(() => { const mc = window.modelcraft, [iid, inst] = [...mc.model.root.insts].pop(), b = mc.model.bbox(mc.model.def(inst.def), inst.m); return { min: b.min, max: b.max, sel: mc.host.sel.map((s) => s.id).includes(iid), name: mc.model.def(inst.def).name }; });
  ok(Math.abs(landed.min[2] - box.max[2]) < 0.002 && landed.max[2] > box.max[2] + 0.2, 'MW.503 case 3: it stands on the box top (its base at the top face)', [landed.min[2], box.max[2]]);
  ok(/Bin/.test(landed.name) && landed.sel, 'MW.503 case 3: one group, selected', landed);
  await shot('modelcraft-myobj-dropped');
  await page.evaluate(() => window.modelcraft.model.undo());
  ok(await page.evaluate((b) => window.modelcraft.model.root.insts.size === b, before), 'MW.503 case 3: one undo removes it');
  // case 4: keep Kitchen on this computer; the mark shows with the size; the connection to the library goes: Kitchen still lists and one can be put in the model
  if (!(await page.isVisible(D))) await open();
  await page.waitForSelector('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-local]', { timeout: 15000 });
  await page.click('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-local]');
  await page.waitForSelector('[data-myobj-folder-kept="Kitchen"]', { timeout: 30000 });
  const mark = await page.textContent('[data-myobj-folder-kept="Kitchen"]');
  ok(/On this computer \d/.test(mark), 'MW.503 case 4: the mark shows with the room taken', mark);
  await shot('modelcraft-myobj-kept');
  await page.context().route('**/api/v1/library/**', (r) => r.abort('internetdisconnected'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await open();
  await page.waitForSelector(D + ' [data-myobj-offline]:not([hidden])', { timeout: 20000 });
  await page.waitForSelector(inFolder('Kitchen', 'SD12 Basin'), { timeout: 15000 });
  ok(await page.locator(D + ' [data-myobj-card]').count() === 3 && !(await page.locator(card('SD12 Chair')).count()), 'MW.503 case 4: with no connection only Kitchen lists, its three objects', await page.locator(D + ' [data-myobj-card]').count());
  await shot('modelcraft-myobj-offline');
  const b4 = await page.evaluate(() => window.modelcraft.model.root.insts.size);
  await page.click(card('SD12 Basin') + ' [data-myobj-use="model"]');
  await page.waitForFunction((b) => window.modelcraft.model.root.insts.size === b + 1, b4, { timeout: 15000 });
  ok(true, 'MW.503 case 4: an object is put in the model with no connection');
  // case 5: connection back, Refresh; the same folders show after a reload; Stop keeping frees the room
  await page.context().unroute('**/api/v1/library/**');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });
  await open();
  await page.waitForSelector('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-refresh]', { timeout: 20000 });
  await page.click('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-refresh]');
  await page.waitForFunction(() => /Refreshed "Kitchen"/.test(document.querySelector('dialog[data-myobj] [data-myobj-say]')?.textContent || ''), null, { timeout: 30000 });
  ok(await page.locator(D + ' .myobj-say.err').count() === 0, 'MW.503 case 5: Refresh with the connection back says no error');
  await page.click('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-stop]');
  await page.waitForSelector('li[data-myobj-folder="Kitchen"] > .myobj-frow [data-myobj-keep-local]', { timeout: 10000 });
  ok(await page.locator('[data-myobj-folder-kept]').count() === 0, 'MW.503: Stop keeping takes the mark away');
  // tidy: the test objects go (the helper also removes anything named SD12)
  for (const n of names) { if (await page.locator(card(n)).count()) { await page.click(card(n) + ' [data-myobj-remove]'); await page.click(card(n) + ' [data-myobj-remove-yes]'); await page.waitForSelector(card(n), { state: 'detached', timeout: 15000 }); } }
  await page.evaluate(() => { try { localStorage.removeItem('cadcraft.myobjects.emptyfolders'); } catch {} });
}, { width: 1600, height: 1000 });

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-params-share.mjs — 0.14 MW.227 on the page (the mesh kernel): Export and Import of the parameter list with its
 * report and one Undo, favourites, one shared file linked to two parts (kept file handle, Update, the "changed" line after a
 * reload, Unlink), and a hole pattern with Build when holes > 0; save and reopen keep all of it. The file picker is stood in
 * for by files in the browser's private file system (real handles, so keeping and re-reading them is real); Import also goes
 * through the plain file input once.
 *   flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-params-share.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, F } = h;

const handles = () => page.evaluate(() => {
  window.__fsa = window.__fsa || window.showOpenFilePicker;
  window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle(window.__pick)];
});
const put = (name, text) => page.evaluate(async ([name, text]) => {
  const h = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
  const w = await h.createWritable(); await w.write(text); await w.close();
  window.__pick = name;
}, [name, text]);
const settle = async () => { await page.waitForTimeout(150); await built(); await page.waitForTimeout(150); };
const open = async (part, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [typeof part === 'string' ? part : JSON.stringify(part), name]); await settle(); };
const params = () => page.click('#pc-tab-params');
const cur = () => pc(() => JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)));
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const setValue = async (name, v) => { const i = page.locator(`tr[data-var="${name}"] input.pc-pval`); await i.fill(v); await i.press('Tab'); await settle(); };
const rows = () => page.$$eval('[data-vars] tr[data-var]', (l) => l.map((r) => r.dataset.var));

try {
  const P = await import('../../public_html/assets/apps/partcraft/dev/part.js');
  const S = await import('../../public_html/assets/apps/partcraft/dev/sketch.js');
  const block = F.blockSketch(100, 50);
  const a = P.newPart('Plate A');
  const s1 = P.addFeature(a, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: block.sk });
  const e1 = P.addFeature(a, 'extrude', { sketch: s1.id, depth: 10 });
  const sk = S.newSketch(); S.addPoint(sk, 15, 15);
  const s2 = P.addFeature(a, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
  const h1 = P.addFeature(a, 'hole', { sketch: s2.id, d: 6, through: true });
  const pat = P.addFeature(a, 'lpattern', { seeds: [h1.id], dir: { kind: 'world', axis: 'x' }, count: 4, spacing: 18 });
  a.params = { vars: [{ name: 'width', expr: '100' }, { name: 'height', expr: '10' }, { name: 'holes', expr: '4', note: 'in a row' }],
    links: [{ target: s1.id + '.' + block.dw, expr: 'width' }, { target: e1.id + '.depth', expr: 'height' }, { target: pat.id + '.count', expr: 'holes' }] };
  await open(a, 'Plate A.partcraft.json');
  await params();

  console.log('\n== 1. Export, change width in the file, Import, Apply, Undo');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-params-export]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(csv.replace(/^﻿/, '') === 'name,value or formula,unit,note,source\r\nwidth,100,,,\r\nheight,10,,,\r\nholes,4,,in a row,\r\n', `saved ${dl.suggestedFilename()}: ${JSON.stringify(csv)}`);
  const v0 = await vol();
  await page.evaluate(() => { window.__fsa = window.showOpenFilePicker; delete Window.prototype.showOpenFilePicker; window.showOpenFilePicker = undefined; });
  const changed = csv.replace('width,100', 'width,120') + '2bad,1,,,\r\nx,nope + 1,,,\r\n<img src=x onerror=alert(1)>,1,,,\r\n';
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-params-import]')]);
  await chooser.setFiles({ name: 'sizes.csv', mimeType: 'text/csv', buffer: Buffer.from(changed) });
  await page.waitForSelector('[data-share-report]');
  const report = await page.textContent('[data-share-report]');
  ok(/width: 100 → 120/.test(report) && /Changed: 1\. Same: 2\. Not read: 3\./.test(report) && /2bad/.test(report) && /nope/.test(report) && !(await page.$('[data-share-report] img')), 'the report: ' + report);
  await shot('mw227-1-report');
  ok((await cur()).params.vars[0].expr === '100', 'nothing changed before Apply');
  await page.click('.pc-dialog button[data-key="apply"]');
  await settle();
  const v1 = await vol();
  ok((await cur()).params.vars[0].expr === '120' && v1 > v0 * 1.15, `applied, rebuilt: volume ${v0.toFixed(0)} → ${v1.toFixed(0)}`);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await settle();
  ok((await cur()).params.vars[0].expr === '100' && Math.abs((await vol()) - v0) < 1e-3, 'one Undo puts it back');

  console.log('\n== 2. favourites');
  await params();
  await page.click('[data-fav="holes"]'); await settle();
  await page.click('[data-fav="width"]'); await settle();
  await page.check('[data-fav-only]');
  ok((await rows()).join() === 'width,holes', 'Favorites only: ' + (await rows()).join());
  await shot('mw227-2-favourites');
  await page.uncheck('[data-fav-only]');
  await page.fill('[data-new-expr]', ''); await page.focus('[data-new-expr]'); await page.keyboard.press('Control+Space');
  await page.waitForTimeout(150);
  const list = await page.$$eval('[role="listbox"] [role="option"]', (l) => l.map((x) => x.textContent));
  ok(/^(width|holes)/.test(list[0]) && /^(width|holes)/.test(list[1]), 'completion lists favourites first: ' + list.slice(0, 3).join(' | '));
  await page.keyboard.press('Escape');

  console.log('\n== 4. Build when holes > 0');
  await page.click(`[role="treeitem"][data-id="${pat.id}"]`);
  await page.click('#pc-tab-props').catch(() => {});
  await page.fill('[data-build-when]', 'holes > 0'); await page.press('[data-build-when]', 'Enter');
  await settle();
  ok((await cur()).features.at(-1).buildWhen === 'holes > 0' && (await page.textContent('[data-when-state]')).includes('holds'), 'the condition is set and holds');
  const vFour = await vol();
  await params();
  await setValue('holes', '0');
  const node = () => page.$eval(`[role="treeitem"][data-id="${pat.id}"]`, (n) => ({ off: n.classList.contains('is-whenoff'), mark: n.querySelector('[data-when-mark]')?.dataset.whenMark, opacity: getComputedStyle(n).opacity }));
  const off = await node(), vOne = await vol();
  ok(off.off && off.mark === 'off' && Number(off.opacity) < 0.8 && vOne > vFour + 100, `holes 0: the pattern is gone (${vFour.toFixed(0)} → ${vOne.toFixed(0)}), tree dimmed with the mark ${JSON.stringify(off)}`);
  const errs = await page.$$eval('[data-links] .pc-perr', (l) => l.map((x) => x.textContent));
  ok(!errs.length, 'no complaint about a count of 0: ' + errs.join(';'));
  await shot('mw227-4-off');
  const used = await page.textContent('tr[data-uses-of="holes"]');
  ok(/\(Build when\)/.test(used), 'where used of holes: ' + used);
  await setValue('holes', '4');
  const on = await node();
  ok(!on.off && on.mark === 'on' && Math.abs((await vol()) - vFour) < 1e-3, 'holes 4: back');

  console.log('\n== 3. a shared file, two parts');
  await handles();
  const shared = 'name,value or formula,unit,note,source\r\nwidth,100,,project width,\r\ngap,width / 10,,,\r\n';
  await put('project.csv', shared);
  await page.click('[data-params-link]');
  await page.waitForSelector('[data-shared="project.csv"]'); await settle();
  ok((await page.getAttribute('[data-shared-front]', 'data-shared-front')) === 'width', 'part A: its own width wins, and the panel says so');
  await page.click('tr[data-var="width"] button.is-danger');
  await settle();
  ok((await page.textContent('[data-shared-value="width"]')) === '100' && !(await page.$('.pc-dialog[open]')), 'deleting the local width takes the shared one, with no question');
  const savedA = (await cur());

  const b = P.newPart('Plate B');
  const blockB = F.blockSketch(60, 30);
  const sb = P.addFeature(b, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: blockB.sk });
  P.addFeature(b, 'extrude', { sketch: sb.id, depth: 5 });
  await open(b, 'Plate B.partcraft.json');
  await params();
  await put('project.csv', shared);
  await page.click('[data-params-link]');
  await page.waitForSelector('[data-shared="project.csv"]'); await settle();
  await page.click(`[role="treeitem"][data-id="${sb.id}"]`);
  await page.click('#pc-tab-props').catch(() => {});
  const dim = `[data-param-key="${sb.id}.${blockB.dw}"]`;
  await page.fill(dim, '=width/2'); await page.press(dim, 'Enter');
  await settle();
  const dimValue = () => pc(([s, c]) => window.partcraft.part.features.find((f) => f.id === s).sketch.constraints.find((k) => k.id === c).value, [sb.id, blockB.dw]);
  ok((await dimValue()) === 50, '=width/2 in a sketch dimension: ' + (await dimValue()));
  const savedB = await cur();

  await put('project.csv', shared.replace('width,100', 'width,140'));
  await params();
  await page.click('[data-params-update]'); await settle();
  ok((await dimValue()) === 70 && (await page.textContent('[data-shared-value="width"]')) === '140', 'Update: part B takes 140, the dimension 70');
  await shot('mw227-3-shared');

  console.log('\n== 5. save, reload, reopen');
  ok(savedA.version === 30 && savedA.params.shared.name === 'project.csv' && savedA.params.vars.find((v) => v.name === 'holes').fav === true && savedA.features.at(-1).buildWhen === 'holes > 0' && !JSON.stringify(savedA).includes('handle'), 'part A file: version 30, link, favourite, condition');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await handles();
  await open(savedA, 'Plate A.partcraft.json');
  await params();
  await page.waitForSelector('[data-shared-changed]', { timeout: 10000 });
  ok(true, 'part A reopened: "' + (await page.textContent('[data-shared-changed]')) + '"');
  ok((await rows()).join() === 'holes,height' && (await page.getAttribute('[data-fav="holes"]', 'aria-pressed')) === 'true', 'favourite and link kept');
  await shot('mw227-5-changed');
  const vBefore = await vol();
  await page.click('[data-params-update]'); await settle();
  ok((await page.textContent('[data-shared-value="width"]')) === '140' && (await vol()) > vBefore * 1.2, 'Update from the kept file handle: part A takes 140 too and rebuilds');
  ok((await node()).mark === 'on', 'the condition is kept');
  await open(savedB, 'Plate B.partcraft.json');
  await params();
  await page.click('[data-params-unlink]'); await settle();
  const unl = await cur();
  ok(!unl.params.shared && unl.params.vars.map((v) => v.name).join() === 'width,gap' && (await rows()).join() === 'width,gap', 'Unlink: the shared rows are parameters of the part');
  await open(P.toJSON(b), 'Plain.partcraft.json');
  const plain = await cur();
  ok(plain.version < 30 && !/"shared"|"fav"|buildWhen/.test(JSON.stringify(plain)), 'a part with none saves as before (version ' + plain.version + ')');
  console.log('\n== 6. 0.14 MW.556: an assembly of two plates that link one file: Update all, one Undo');
  {
    const I = await import('../../public_html/assets/apps/partcraft/dev/i18n.js');
    I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(new URL('../../public_html/assets/apps/partcraft/dev/lang/en.json', import.meta.url), 'utf8')) });
    const A = await import('../../public_html/assets/apps/partcraft/dev/assembly.js');
    const PS = await import('../../public_html/assets/apps/partcraft/dev/params-share.js');
    const PPm = await import('../../public_html/assets/apps/partcraft/dev/params-part.js');
    const csv = (w) => `name,value or formula,unit,note,source\r\nwidth,${w},,,\r\n`;
    const mk = (id) => {
      const pt = P.newPart('Plate');
      const sk1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(100, 50).sk });
      const ex = P.addFeature(pt, 'extrude', { sketch: sk1.id, depth: 10 });
      pt.params = { vars: [], links: [{ target: ex.id + '.depth', expr: 'width / 10' }], shared: PS.readSharedText(csv(100), 'plates.csv', id).shared };
      PPm.applyPartParams(pt);
      return pt;
    };
    const asm = A.newAssembly('Plates');
    const i1 = A.insertPart(asm, mk('platea0001')), i2 = A.insertPart(asm, mk('plateb0002'));
    i2.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 200, 0, 0, 1];
    await page.reload({ waitUntil: 'networkidle' });
    await handles();
    await pc((t) => window.partcraft.openText(t, 'Plates.partcraft-asm.json'), A.toJSON(asm));
    await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300);
    const depths = () => pc(() => Object.values(window.partcraft.asm.parts).map((p) => p.part.features.find((f) => f.type === 'extrude').depth));
    ok((await depths()).join() === '10,10', 'the assembly opened with two plates, depth 10 each');
    ok(await page.locator('[data-asm-shared-file="plates.csv"]').count() === 1, 'the Shared parameters block lists the file once');
    await put('plates.csv', csv(150));
    await page.click('[data-asm-shared-update="plates.csv"]');
    await page.waitForFunction(() => window.partcraft.asm && Object.values(window.partcraft.asm.parts).every((p) => p.part.features.find((f) => f.type === 'extrude').depth === 15), null, { timeout: 15000 });
    await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300);
    const line = await page.evaluate(() => document.body.innerText);
    ok((await depths()).join() === '15,15', 'both plates changed after one Update');
    ok(/Updated from plates\.csv: 2 parts rebuilt\. width 100 → 150/.test(line), 'the status line names the value and the parts');
    await shot('asm-shared-updated');
    await page.click('.pc-tools [data-cmd="undo"]'); await page.waitForTimeout(400);
    await pc(() => window.partcraft.asmBuilt());
    ok((await depths()).join() === '10,10', 'one Undo takes both plates back');
  }

  console.log('\n== 7. 0.15 MW.556: a file linked to the assembly itself: =gap in a slider, =n in a pattern, Update all, Follow, reopen, without the file');
  {
    const A = await import('../../public_html/assets/apps/partcraft/dev/assembly.js');
    const csv = (gap, n) => `name,value or formula\r\ngap,${gap}\r\nn,${n}\r\n`;
    const block = () => { const pt = P.newPart('Block'); const sk1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(20, 20).sk }); P.addFeature(pt, 'extrude', { sketch: sk1.id, depth: 5 }); return pt; };
    const asm = A.newAssembly('Gaps');
    const a1 = A.insertPart(asm, block()), a2 = A.insertPart(asm, block()), a3 = A.insertPart(asm, block());
    a3.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1];
    const end = (i) => ({ inst: i.id, plane: { kind: 'base', name: 'top' } });
    const joint = A.addJoint(asm, 'slider', end(a1), end(a2));
    await page.reload({ waitUntil: 'networkidle' });
    await handles();
    const idle = async () => { await page.waitForTimeout(250); await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(250); };
    await pc((t) => window.partcraft.openText(t, 'Gaps.partcraft-asm.json'), A.toJSON(asm));
    await idle();
    const now = () => pc(() => { const a = window.partcraft.asm; const p = a.patterns?.[0]; return { offset: a.joints[0].offset, expr: a.joints[0].expr?.offset, n: p?.count, copies: p?.copies.length, nexpr: p?.expr?.count, z: a.shared?.vars.map((v) => v.name + '=' + v.expr).join(), follow: a.follow }; });
    const status = () => page.textContent('[data-status]');
    const root = async () => { await page.locator('canvas').first().click({ position: { x: 20, y: 200 } }); await page.waitForTimeout(300); };   // a click on nothing: the assembly's own panel
    await root();
    await put('sizes.csv', csv(2, 4));
    await page.click('[data-asm-shared-link]'); await idle();
    ok((await now()).z === 'gap=2,n=4', 'the file is linked to the assembly itself: ' + (await status()));
    await page.locator('.pc-node-name', { hasText: joint.name }).first().click(); await page.waitForTimeout(200);
    const off = page.locator('[data-joint-value="offset"]');
    await off.fill('=gapp'); await off.press('Tab'); await page.waitForTimeout(200);
    ok(/sizes\.csv has no value called gapp/.test(await page.textContent('[data-formula-note="offset"]')) && (await now()).expr === undefined, 'a bad name is refused in words in the field');
    await off.fill('= gap'); await off.press('Tab'); await idle();
    let v = await now();
    ok(v.offset === 2 && v.expr === 'gap', 'Offset "= gap" puts the slider at 2 mm: ' + JSON.stringify(v));
    ok(await page.locator('[data-joint-range="offset"]').isDisabled(), 'the drag slider is off while a formula gives the value');
    await shot('asm-formula-joint');
    await page.locator(`[data-inst="${a3.id}"]`).first().click(); await page.waitForTimeout(200);
    await page.click('[data-pattern-linear]'); await idle();
    await page.fill('[data-pattern-count]', '=n'); await page.press('[data-pattern-count]', 'Tab'); await idle();
    await page.fill('[data-pattern-spacing]', '=gap * 15'); await page.press('[data-pattern-spacing]', 'Tab'); await idle();
    v = await now();
    ok(v.n === 4 && v.copies === 3 && v.nexpr === 'n', 'a pattern count "= n" follows n = 4: ' + JSON.stringify(v));
    await root();
    await put('sizes.csv', csv(5, 2));
    await page.click('[data-asm-shared-update="sizes.csv"]'); await idle();
    v = await now();
    ok(v.offset === 5 && v.n === 2 && v.copies === 1, 'Update all after gap = 5, n = 2: the joint moves and the pattern follows: ' + JSON.stringify(v));
    ok(/Updated from sizes\.csv.*gap 2 → 5/.test(await status()), 'the status line names the change: ' + (await status()));
    await shot('asm-formula-updated');
    await page.click('.pc-tools [data-cmd="undo"]'); await idle();
    v = await now();
    ok(v.offset === 2 && v.n === 4 && v.copies === 3, 'one Undo puts them back: ' + JSON.stringify(v));

    await root();
    await page.check('[data-asm-shared-follow="sizes.csv"]'); await idle();
    v = await now();
    ok(v.follow?.[0] === 'sizes.csv' && v.offset === 5, 'ticking Follow reads the file as it is now: ' + JSON.stringify(v));
    await put('sizes.csv', csv(7, 3));
    await page.waitForFunction(() => window.partcraft.asm.joints[0].offset === 7, null, { timeout: 8000 }).catch(() => {}); await idle();
    v = await now();
    ok(v.offset === 7 && v.n === 3, 'Follow: the changed file is read by itself: ' + JSON.stringify(v));
    ok(/sizes\.csv changed and was read again.*gap 5 → 7/.test(await status()), 'the line says what changed: ' + (await status()));
    await shot('asm-follow');
    await page.click('.pc-tools [data-cmd="undo"]'); await idle(); await page.waitForTimeout(4500);
    v = await now();
    ok(v.offset === 5 && v.n === 2, 'Undo takes the re-read back and Follow does not redo it: ' + JSON.stringify(v));

    const saved = await pc(async () => JSON.stringify(window.partcraft.asm));
    const version = JSON.parse(saved);
    ok(!!version.shared && version.joints[0].expr.offset === 'gap', 'the assembly holds the link and the formula');
    await page.reload({ waitUntil: 'networkidle' });
    await handles();
    await pc(() => new Promise((done) => { const r = indexedDB.deleteDatabase('cadcraft-partcraft-shared'); r.onsuccess = r.onerror = r.onblocked = () => done(); }));
    await pc((t) => window.partcraft.openText(t, 'Gaps.partcraft-asm.json'), A.toJSON(version));
    await idle(); await root(); await page.waitForTimeout(400);
    v = await now();
    ok(v.offset === 5 && v.expr === 'gap' && v.nexpr === 'n' && v.z === 'gap=5,n=2', 'reopened: link, formulas and kept values are there: ' + JSON.stringify(v));
    ok(await page.locator('[data-asm-shared-away="sizes.csv"]').isVisible(), 'without the file the assembly says it is not at hand');
    await shot('asm-file-away');
  }

  console.log('\n== 8. 0.15 MW.556: a part opened on its own follows its file: the tick, one Undo, waits while a sketch is open, reopen');
  {
    const csv = (w) => `name,value or formula\r\nwidth,${w}\r\n`;
    const pt = P.newPart('Strip');
    const sk1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(100, 50).sk });
    const ex = P.addFeature(pt, 'extrude', { sketch: sk1.id, depth: 10 });
    pt.params = { vars: [], links: [{ target: ex.id + '.depth', expr: 'width / 10' }] };
    await page.reload({ waitUntil: 'networkidle' });
    await handles();
    await open(pt, 'Strip.partcraft.json');
    await params();
    const depth = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'extrude').depth);
    const follows = () => pc(() => window.partcraft.part.params.shared?.follow === true);
    const status = () => page.textContent('[data-status]');
    const waitDepth = (d) => page.waitForFunction((d) => window.partcraft.part.features.find((f) => f.type === 'extrude').depth === d, d, { timeout: 8000 }).catch(() => {});
    await put('own.csv', csv(100));
    await page.click('[data-params-link]');
    await page.waitForSelector('[data-shared="own.csv"]'); await settle();
    ok(await page.locator('[data-share-follow]').count() === 1 && !(await follows()), 'the file line has a Follow the file tick, off at first');
    await put('own.csv', csv(120)); await page.waitForTimeout(4500);
    ok((await depth()) === 10, 'not ticked: the part waits for Update');
    await page.check('[data-share-follow]'); await waitDepth(12); await settle();
    ok((await follows()) && (await depth()) === 12, 'ticking reads the file as it is now: depth ' + (await depth()));
    const v12 = await vol();
    await put('own.csv', csv(150)); await waitDepth(15); await settle();
    ok((await depth()) === 15 && (await vol()) > v12 * 1.2, 'the changed file is read by itself and the part rebuilds');
    ok(/own\.csv changed and was read again\. width 120 → 150/.test(await status()), 'the line says what changed: ' + (await status()));
    ok(await page.locator('[data-share-follow]').isChecked(), 'the tick stays');
    await shot('part-follow');
    await pc(() => document.activeElement?.blur());
    await page.keyboard.press('Control+z'); await settle(); await page.waitForTimeout(4500);
    ok((await depth()) === 12 && (await follows()), 'one Undo takes the re-read back and Follow does not redo it: depth ' + (await depth()));
    await page.dblclick(`[role="treeitem"][data-id="${sk1.id}"]`); await page.waitForTimeout(300);
    const inSketch = () => pc(() => window.partcraft.mode);
    ok((await inSketch()) === 'sketch', 'a sketch is open: mode ' + (await inSketch()));
    await put('own.csv', csv(180)); await page.waitForTimeout(4500);
    ok((await depth()) === 12, 'nothing is rebuilt while the sketch is edited');
    await page.click('[data-cmd="exit-sketch"]').catch(() => page.keyboard.press('Escape'));
    await waitDepth(18); await settle();
    ok((await inSketch()) === 'model' && (await depth()) === 18, 'after the sketch is closed the file is read: depth ' + (await depth()));
    const saved = await cur();
    ok(saved.params.shared.follow === true, 'the tick is in the saved part');
    await page.reload({ waitUntil: 'networkidle' });
    await handles();
    await pc(() => new Promise((done) => { const r = indexedDB.deleteDatabase('cadcraft-partcraft-shared'); r.onsuccess = r.onerror = r.onblocked = () => done(); }));
    await open(saved, 'Strip.partcraft.json'); await params(); await page.waitForTimeout(400);
    ok(await page.locator('[data-share-follow]').isChecked() && await page.locator('[data-share-away]').isVisible(), 'reopened without the file: the tick is kept and a line says the file is not at hand');
    await shot('part-follow-away');
    await page.uncheck('[data-share-follow]'); await settle();
    ok(!(await follows()), 'unticked: off');
  }

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

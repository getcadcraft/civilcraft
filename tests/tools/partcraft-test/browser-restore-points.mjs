#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev
/**
 * browser-restore-points.mjs — 0.14 MW.357: restore points of a part, in /lab/partcraft (mesh kernel). Add "A"; add a fillet and a hole, add "B";
 * the list shows B then A with pictures and times; Look at A (the part without the fillet and hole is shown, history unchanged); Restore A
 * (fillet and hole gone, one Undo brings them back, B still listed); Save, reload, open the file: both points are there and Restore works;
 * a point at every save makes one automatic point per save; an old part file opens without points; Revert to the saved file; assistant tools.
 *   node tools/partcraft-test/browser-restore-points.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs, BASE } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { ok, page, pc, F } = h;
const status = () => h.statusText();
const names = () => page.$$eval('dialog[data-restore-dialog] [data-restore-row-name]', (n) => n.map((x) => x.textContent));
const feats = () => pc(() => window.partcraft.part.features.length);
const vol = () => pc(async () => { await window.partcraft.built(); return window.partcraft.regen.stats?.volume; });
const typeName = async (name) => { await page.fill('dialog[data-restore-name] , dialog:has([data-restore-name]) [data-restore-name]', name).catch(async () => { await page.fill('[data-restore-name]', name); }); await page.click('dialog:has([data-restore-name]) button[data-key="ok"]'); };

try {
  console.log('\n== 1. a part, point A, a fillet and a hole, point B');
  await pc(async () => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Block');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 20 });
    await window.partcraft.openText(P.toJSON(part), 'Block.partcraft.json');
  });
  await h.built();
  const nA = await feats(), vA = await vol();
  ok(nA === 2 && vA > 0, `the block is built (${nA} features, ${vA?.toFixed(0)} mm³)`);
  await h.tool('restore-points').catch(() => pc(() => document.querySelector('[data-cmd="restore-points"]').click()));
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  ok((await page.textContent('dialog[data-restore-dialog]')).includes('No restore points yet'), 'the list starts empty and says what a point is');
  await page.click('[data-restore-add]');
  await page.waitForSelector('dialog:has([data-restore-name])');
  await typeName('A');
  await page.waitForFunction(() => document.querySelectorAll('[data-restore-row]').length === 1);
  ok(JSON.stringify(await names()) === '["A"]', 'point A is listed');
  await page.click('[data-restore-close]');
  const undoBefore = await pc(() => window.partcraft.undoDepth);

  await pc(async () => {   // a fillet on a vertical edge, then a hole in the top face
    const { P, S, commit } = window.partcraft;
    await window.partcraft.built();
    const e = window.partcraft.regen.edges.find((x) => x.type === 'line' && Math.abs(x.a[0] - x.b[0]) < 1e-6 && Math.abs(x.a[2] - x.b[2]) < 1e-6 && Math.abs(x.a[1] - x.b[1]) > 15);
    commit('Fillet', () => P.addFeature(window.partcraft.part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((x) => +x.toFixed(6)) }], r: 3 }));
    await window.partcraft.built();
    const ex = window.partcraft.part.features.find((f) => f.type === 'extrude');
    const hk = S.newSketch(); S.addPoint(hk, 30, 20);
    commit('Hole', () => { const s2 = P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: hk }); P.addFeature(window.partcraft.part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 20, through: true }); });
    await window.partcraft.built();
  });
  const nB = await feats(), vB = await vol();
  ok(nB > nA && vB < vA - 1, `a fillet and a hole are added (${nB} features, ${vB?.toFixed(0)} mm³)`);
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  await page.click('[data-restore-add]');
  await page.waitForSelector('dialog:has([data-restore-name])');
  await typeName('B');
  await page.waitForFunction(() => document.querySelectorAll('[data-restore-row]').length === 2);
  ok(JSON.stringify(await names()) === '["B","A"]', 'the list shows B then A (newest first)');
  const pics = await page.$$eval('dialog[data-restore-dialog] [data-restore-pic]', (i) => i.map((x) => ({ w: x.naturalWidth, h: x.naturalHeight, jpeg: x.src.startsWith('data:image/jpeg') })));
  ok(pics.length === 2 && pics.every((p) => p.jpeg && p.w === 160 && p.h === 120), 'both rows have a 160 x 120 JPEG picture', pics);
  const whens = await page.$$eval('[data-restore-row-when]', (n) => n.map((x) => x.textContent));
  ok(whens.every((w) => /\d{2}:\d{2}.*[A-Z]{2,5}|GMT|UTC/.test(w)), 'each row shows a time with its zone', whens);
  await h.shot('restore-list');

  console.log('\n== 2. Look at A');
  const histBefore = await pc(() => ({ d: window.partcraft.undoDepth, f: window.partcraft.part.features.length }));
  await page.locator('[data-restore-row]').nth(1).locator('[data-restore-look]').click();   // the second row is A
  await page.waitForSelector('[data-restore-look-leave]');
  await page.waitForTimeout(400);
  const look = await pc(() => ({ d: window.partcraft.undoDepth, f: window.partcraft.part.features.length, hidden: window.partcraft.view.partVisible === false, ghost: window.partcraft.view.overlays.has('restore-look'), tris: (() => { const o = window.partcraft.view.overlays.get('restore-look'); const m = o && o.children[0]; return m ? m.geometry.index.count / 3 : 0; })() }));
  ok(look.ghost && look.hidden && look.tris > 0, `the point's solid is shown as a ghost (${look.tris} triangles), the current part is hidden`);
  ok(look.d === histBefore.d && look.f === histBefore.f, 'the history and the part are not changed by looking');
  const ban = await page.textContent('.pc-restore-look'); ok(/Looking at .A./.test(ban) && /Nothing has changed/.test(ban), 'a banner says which point is shown', ban);
  await h.shot('restore-look');
  await page.click('[data-restore-look-leave]');
  ok(await pc(() => window.partcraft.view.partVisible === true && !window.partcraft.view.overlays.has('restore-look')), 'Leave shows the part again');

  console.log('\n== 3. Restore A, Undo, B still listed');
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  await page.locator('[data-restore-row]').nth(1).locator('[data-restore-bring]').click();
  await page.waitForFunction(() => !document.querySelector('dialog[data-restore-dialog][open]'));
  await h.built();
  const nR = await feats(), vR = await vol();
  ok(nR === nA && h.near(vR, vA, 1e-6 * vA + 1e-6), `the fillet and hole are gone (${nR} features, ${vR?.toFixed(1)} mm³ = A's ${vA?.toFixed(1)})`);
  ok(await pc(() => window.partcraft.hist.undoStack[window.partcraft.hist.undoStack.length - 1].label) === 'Restore: A', 'it is one undo step named "Restore: A"');
  await pc(() => window.partcraft.undoRedo(true));
  await h.built();
  ok((await feats()) === nB && h.near(await vol(), vB, 1e-6 * vB + 1e-6), 'Undo brings the fillet and the hole back');
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  ok(JSON.stringify(await names()) === '["B","A"]', 'B (and A) are still in the list');
  await page.click('[data-restore-close]');

  console.log('\n== 4. Save, reload, open the file');
  const [dl] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="save"]').click())]);
  const fs = await import('node:fs');
  const file = out + '/restore-saved.partcraft.json';
  await dl.saveAs(file);
  const text = fs.readFileSync(file, 'utf8');
  ok(/"restorepoints"/.test(text), `the saved file carries the points (${(text.length / 1024).toFixed(0)} KB)`);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text);
  await h.built();
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  ok(JSON.stringify(await names()) === '["B","A"]', 'after a reload and open both points are there');
  ok((await page.$$('[data-restore-pic]')).length === 2, 'with their pictures');
  await page.locator('[data-restore-row]').nth(1).locator('[data-restore-bring]').click();
  await page.waitForFunction(() => !document.querySelector('dialog[data-restore-dialog][open]'));
  await h.built();
  ok((await feats()) === nA && h.near(await vol(), vA, 1e-6 * vA + 1e-6), 'Restore A works on the reopened file');

  console.log('\n== 5. a point at every save; an old file');
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  await page.check('[data-restore-auto]');
  await page.click('[data-restore-close]');
  let last = text;
  for (let i = 0; i < 3; i++) {
    await pc(() => window.partcraft.commit('Rename', () => { window.partcraft.part.name = 'Block ' + Math.random().toString(36).slice(2, 6); }));
    const [d] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="save"]').click())]);
    await d.saveAs(file); last = fs.readFileSync(file, 'utf8');
    await page.waitForTimeout(1100);   // the point's time is in milliseconds; keep ids apart
  }
  const autos = await pc(() => window.partcraft.restore.list().filter((p) => p.auto).length);
  ok(autos === 3, `three saves made three automatic points (${autos})`);
  ok((JSON.parse(last).addonData.restorepoints.list.filter((p) => p.auto).length) >= 2, 'and the saved file carries them');
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  ok((await page.$$('[data-restore-row]')).length === 5 && (await page.textContent('dialog[data-restore-dialog]')).includes('at a save'), 'the list shows them with a tag');
  await page.click('[data-restore-close]');
  const old = JSON.parse(text); delete old.addonData;
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft.json'), JSON.stringify(old));
  await h.built();
  ok((await feats()) === nB && await pc(() => window.partcraft.restore.list().length === 0 && !window.partcraft.part.addonData), 'an old part file with no points opens unchanged');

  console.log('\n== 6. Revert to the saved file');
  await pc(() => window.partcraft.commit('Rename', () => { window.partcraft.part.name = 'Changed'; }));
  await pc(() => document.querySelector('[data-cmd="revert-saved"]').click());
  await page.waitForSelector('dialog button[data-key="revert"]');
  await page.click('dialog button[data-key="revert"]');
  await page.waitForFunction(() => window.partcraft.part.name !== 'Changed');
  ok(await pc(() => window.partcraft.part.name) === 'Block', 'after asking, the part is back as the file has it');
  await pc(() => window.partcraft.undoRedo(true));
  ok(await pc(() => window.partcraft.part.name) === 'Changed', 'Undo returns to where it was');

  console.log('\n== 7. assistant tools');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw357', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
  }, [name, args]);
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text);
  await h.built();
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const l0 = await call('restore_points_list');
  ok(!l0.isError && l0.data.count === 2, 'restore_points_list lists the two points', l0.text?.slice(0, 200));
  const depth0 = await pc(() => window.partcraft.undoDepth);
  const add = await call('restore_point_add', { name: 'By assistant' });
  ok(!add.isError && (await pc(() => window.partcraft.undoDepth)) === depth0 + 1, 'restore_point_add makes one undo step', add.text?.slice(0, 200));
  ok((await call('restore_points_list')).data.count === 3, 'and the point is listed');
  await pc(() => window.partcraft.commit('Rename', () => { window.partcraft.part.name = 'Edited'; }));
  const depth1 = await pc(() => window.partcraft.undoDepth);
  const back = await call('restore_point_restore', { id: 'By assistant' });
  ok(!back.isError && (await pc(() => window.partcraft.undoDepth)) === depth1 + 1 && await pc(() => window.partcraft.part.name) === 'Block', 'restore_point_restore brings it back in one undo step', back.text?.slice(0, 200));
  ok((await call('restore_points_list')).data.count === 3, 'the points stay');
  await h.shot('restore-end');
  console.log('\n== 8. 0.15 MW.731: Open without restore points; Remove all');
  const nodeFs = await import('node:fs');
  await h.ctx.addInitScript(() => { try { delete window.showOpenFilePicker; delete window.showSaveFilePicker; } catch { /* no picker */ } });
  await h.open();
  const made = await pc(async () => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Three'); const sk = S.newSketch(); S.addRect(sk, [0, 0], [50, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 12 });
    await window.partcraft.openText(P.toJSON(part), 'Three.partcraft.json'); await window.partcraft.built();
    for (const n of ['one', 'two', 'three']) await window.partcraft.restore.add(n);
    return P.toJSON(window.partcraft.part);
  });
  const withPts = out + '/Three.partcraft.json'; nodeFs.writeFileSync(withPts, made);
  const none = JSON.parse(made); delete none.addonData;
  const noPts = out + '/None.partcraft.json'; nodeFs.writeFileSync(noPts, JSON.stringify(none));
  const asmFile = out + '/Some.partcraft-asm.json'; nodeFs.writeFileSync(asmFile, '{"format":"partcraft-assembly"}');
  await h.open();
  const openVia = async (cmd, file) => {
    if (cmd === 'open-no-points') await page.click('details[data-import-menu] > summary');
    const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.click(`.pc-tools [data-cmd="${cmd}"]`)]);
    await ch.setFiles(file); await page.waitForTimeout(900); await h.built();
  };
  const count = () => pc(() => window.partcraft.restore.list().length);
  const save = () => page.click('.pc-tools [data-cmd="save"]');
  const noDownload = async (fn) => { let got = 0; const f = () => got++; page.on('download', f); await fn(); await page.waitForTimeout(1200); page.off('download', f); return got === 0; };

  await openVia('open-no-points', withPts);
  let st = await status();
  ok(/without its restore points: 3 left out, \d+(\.\d)? (KB|MB)/.test(st), 'the status line says 3 points were left out and a size: ' + st);
  ok((await count()) === 0 && (await feats()) === 2, 'the part opened and holds no points');
  ok(await pc(() => (window.partcraft.part.openReport?.items || []).some((i) => i.code === 'restore.left_out' && /3/.test(i.text))), 'the Open report has a line');
  await h.tool('restore-points').catch(() => pc(() => document.querySelector('[data-cmd="restore-points"]').click()));
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  ok((await page.textContent('dialog[data-restore-dialog]')).includes('No restore points yet') && !(await page.isVisible('[data-restore-remove-all]')), 'the Restore points window is empty');
  await page.click('[data-restore-close]');

  ok(await noDownload(async () => { await save(); await page.waitForSelector('dialog button[data-key="without"]'); ok((await page.textContent('dialog[open]')).includes('This file had 3 restore points'), 'Save asks, with the count'); await h.shot('mw731-ask'); await page.click('dialog button[data-key="cancel"]'); }), 'Cancel writes nothing');
  ok(nodeFs.readFileSync(withPts, 'utf8') === made, 'the file on disk is untouched');

  // New with unsaved changes, "Save first", then Cancel at the question: the part stays
  await pc(() => window.partcraft.commit('Rename', () => { window.partcraft.part.name = 'Edited'; }));
  await page.click('.pc-tools [data-cmd="new"]');
  await page.click('dialog button[data-key="save"]');
  await page.click('dialog button[data-key="cancel"]');
  await page.waitForTimeout(500);
  ok(await pc(() => window.partcraft.part.name === 'Edited'), 'Save first then Cancel keeps the part');

  await save(); await page.waitForSelector('dialog button[data-key="without"]');
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="without"]')]);
  const savedFile = out + '/Saved.partcraft.json'; await d1.saveAs(savedFile);
  const savedText = nodeFs.readFileSync(savedFile, 'utf8');
  ok(savedText.length < made.length && !/"restorepoints"/.test(savedText), `Save without them writes a smaller file (${made.length} → ${savedText.length} characters)`);
  const [d2] = await Promise.all([page.waitForEvent('download'), save()]);
  ok(!!d2 && !(await page.$('dialog button[data-key="without"]')), 'the next Save asks nothing');
  await openVia('open', savedFile);
  ok((await count()) === 0 && (await feats()) === 2, 'opened again with plain Open: no points');
  await openVia('open', withPts);
  ok((await count()) === 3, 'the first file, plain Open: 3 points');

  await openVia('open-no-points', withPts);
  await save(); await page.waitForSelector('dialog button[data-key="new"]');
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('dialog button[data-key="new"]')]);
  ok(/\(copy\)/.test(d3.suggestedFilename()), 'Save as a new file: ' + d3.suggestedFilename());

  await openVia('open-no-points', noPts);
  st = await status();
  ok(/there are no restore points in this file/.test(st), 'a file with no points says so: ' + st);
  const [d4] = await Promise.all([page.waitForEvent('download'), save()]);
  ok(!!d4 && !(await page.$('dialog button[data-key="without"]')), 'and Save asks nothing');
  await openVia('open-no-points', asmFile);
  ok(/takes a PartCraft part file only/.test(await status()), 'another kind of file is refused');

  console.log('\n== 9. Remove all points');
  await openVia('open', withPts);
  await pc(() => document.querySelector('[data-cmd="restore-points"]').click());
  await page.waitForSelector('dialog[data-restore-dialog][open]');
  await page.click('[data-restore-remove-all]');
  await page.waitForSelector('dialog button[data-key="remove"]');
  ok(/All 3 restore points/.test(await page.textContent('dialog:has(button[data-key="remove"])')), 'it asks, with the count');
  await page.click('dialog button[data-key="remove"]');
  await page.waitForFunction(() => !document.querySelectorAll('[data-restore-row]').length);
  ok((await count()) === 0, 'the list is empty');
  await page.click('[data-restore-close]');
  await pc(() => window.partcraft.undoRedo(true));
  ok((await count()) === 3, 'one Undo brings the 3 points back');

  console.log('\n== 10. an autosave copy after such an open');
  await pc((t) => window.partcraft.openText(t, 'Three.partcraft.json'), made);   // clean again (Remove all left it changed)
  await h.built();
  await openVia('open-no-points', withPts);
  await pc(() => window.partcraft.commit('Rename', () => { window.partcraft.part.name = 'Kept copy'; }));
  await page.waitForTimeout(6000);
  page.once('dialog', (d) => d.accept());
  await h.open('/lab/partcraft?autosave=offer');
  await page.waitForTimeout(1500);
  await page.locator('[data-autosave-recover]').first().click();
  await page.waitForFunction(() => window.partcraft.part.name === 'Kept copy', null, { timeout: 15000 });
  await h.built();
  ok((await count()) === 0, 'the recovered copy holds no restore points');
  const [d5] = await Promise.all([page.waitForEvent('download'), save()]);
  ok(!!d5 && !(await page.$('dialog button[data-key="without"]')), 'and Save does not ask again');
  console.log('\n== 11. MW.1025: tick several, delete them together');
  await h.open('/lab/partcraft');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(old));
  await h.built();
  const openList = async () => { await pc(() => document.querySelector('[data-cmd="restore-points"]').click()); await page.waitForSelector('dialog[data-restore-dialog][open]'); };
  await pc(async () => {   // twelve points, every fourth one automatic
    const R = window.partcraft.restore;
    for (let i = 1; i <= 12; i++) {
      if (i % 4) await R.add('N' + i);
      else { await openAuto(true); await R.beforeSave(); await openAuto(false); }
      await new Promise((r) => setTimeout(r, 5));
    }
    async function openAuto(on) { R.open(); const b = document.querySelector('[data-restore-auto]'); b.checked = on; b.dispatchEvent(new Event('change')); document.querySelector('[data-restore-close]').click(); await new Promise((r) => setTimeout(r, 30)); }
  });
  const points = () => pc(() => window.partcraft.restore.list().map((p) => ({ id: p.id, name: p.name, at: p.at, img: p.img, z: p.z, auto: !!p.auto })));
  const all12 = await points();
  ok(all12.length === 12 && all12.filter((p) => p.auto).length === 3, 'twelve points, three of them automatic');
  const saveText = async () => { const [d] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="save"]').click())]); const f = out + '/mw1025.partcraft.json'; await d.saveAs(f); return nodeFs.readFileSync(f, 'utf8'); };
  const full = await saveText();
  await openList();
  const box = (i) => page.locator('[data-restore-tick]').nth(i);
  const state = () => pc(() => { const d = document.querySelector('dialog[data-restore-dialog]'); const h = d.querySelector('[data-restore-tick-all]'), b = d.querySelector('[data-restore-remove-selected]'); return { ticked: [...d.querySelectorAll('[data-restore-tick]')].map((x) => (x.checked ? 1 : 0)).join(''), all: h.indeterminate ? 'mixed' : h.checked ? 'all' : 'none', button: b.textContent, disabled: b.disabled, say: d.querySelector('[data-restore-tick-say]').textContent }; });
  let s0 = await state();
  ok(s0.disabled && s0.button === 'Delete selected' && s0.all === 'none', 'nothing ticked: the button is disabled', s0);
  await box(2).click(); await box(7).click({ modifiers: ['Shift'] });
  await page.waitForTimeout(600);
  let s1 = await state();
  ok(s1.ticked === '001111110000' && s1.button === 'Delete selected (6)' && !s1.disabled && s1.all === 'mixed', 'tick 3, Shift+click 8: six ticked, the head box mixed', s1);
  ok(s1.say === '6 restore points ticked', 'the count is read out once', s1.say);
  await h.shot('mw1025-ticked');
  await page.click('[data-restore-tick-all]'); ok((await state()).ticked === '1'.repeat(12), 'head box: all ticked');
  await page.click('[data-restore-tick-all]'); ok((await state()).ticked === '0'.repeat(12), 'head box again: none');
  await page.locator('[data-restore-row-name]').nth(4).click({ modifiers: ['Control'] });
  ok((await state()).ticked === '000010000000', 'Ctrl+click on a name ticks that row only');
  await page.locator('[data-restore-row-name]').nth(4).click({ modifiers: ['Control'] });
  await box(2).click(); await box(7).click({ modifiers: ['Shift'] });
  const rows = await page.$$eval('[data-restore-row]', (r) => r.map((x) => ({ name: x.querySelector('[data-restore-row-name]').textContent, size: x.querySelector('[data-restore-row-when]').textContent.split(' · ').pop() })));
  const rowKB = rows.slice(2, 8).map((r) => parseFloat(r.size));
  const noteBefore = await page.textContent('[data-restore-note]');
  await page.click('[data-restore-remove-selected]');
  await page.waitForSelector('dialog button[data-key="remove"]');
  const q = await page.textContent('dialog:has(button[data-key="remove"])');
  const named = +(/about (\d+) KB smaller/.exec(q)?.[1]);
  console.log('   rows ' + rowKB.join(' + ') + ' = ' + rowKB.reduce((x, y) => x + y, 0) + ' KB; question: ' + q);
  ok(/Delete 6 restore points\?/.test(q) && Math.abs(named - rowKB.reduce((x, y) => x + y, 0)) <= 3, 'the question names 6 and the sum of the six rows (rounding)');
  await h.shot('mw1025-ask');
  await page.click('dialog:has(button[data-key="remove"]) button[data-key="cancel"]');
  ok((await state()).ticked === '001111110000' && (await points()).length === 12, 'No: nothing changes, the ticks stay');
  await page.click('[data-restore-remove-selected]');
  await page.click('dialog button[data-key="remove"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-restore-row]').length === 6);
  const keep = rows.filter((_, i) => i < 2 || i > 7).map((r) => r.name);
  ok(JSON.stringify(await names()) === JSON.stringify(keep), 'six rows gone, the others in the same order');
  console.log('   list line before: ' + noteBefore + ' | after: ' + await page.textContent('[data-restore-note]'));
  s0 = await state(); ok(s0.disabled && s0.all === 'none', 'after it nothing is ticked');
  await page.click('[data-restore-close]');
  const cut = await saveText();
  console.log(`   file ${(full.length / 1024).toFixed(1)} KB -> ${(cut.length / 1024).toFixed(1)} KB (${((full.length - cut.length) / 1024).toFixed(1)} KB smaller, named ${named})`);
  ok(Math.abs((full.length - cut.length) / 1024 - named) <= 4, 'the saved file is smaller by about the size named');
  await pc(() => window.partcraft.undoRedo(true));
  await page.waitForFunction(() => window.partcraft.restore.list().length === 12);
  ok(JSON.stringify(await points()) === JSON.stringify(all12), 'one Undo: all twelve with names, pictures and dates');
  await pc(() => window.partcraft.undoRedo(false));
  await page.waitForFunction(() => window.partcraft.restore.list().length === 6).catch(() => {});
  ok((await points()).length === 6, 'Redo removes them again');
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), cut); await h.built();
  ok((await points()).length === 6, 'reopened: the deleted points are not in the file');

  console.log('\n== 12. MW.1025: a set that holds the point looked at; the single delete; keyboard');
  await openList();
  await page.locator('[data-restore-look]').nth(1).click();
  await page.waitForSelector('[data-restore-look-leave]');
  await openList();
  await box(1).click();
  await page.click('[data-restore-remove-selected]');
  await page.click('dialog button[data-key="remove"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-restore-row]').length === 5);
  ok(await pc(() => !window.partcraft.restore.isLooking() && window.partcraft.view.partVisible === true && !document.querySelector('.pc-restore-look')), 'Look is left first, the part is shown');
  await page.locator('[data-restore-delete]').first().click();
  ok((await points()).length === 4, 'the single Delete works as before');
  await box(0).focus();
  await page.keyboard.press('Space');
  ok((await state()).ticked === '1000', 'Space ticks');
  const tabTo = async (sel) => { for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (await page.evaluate((q) => !!document.activeElement?.matches(q), sel)) return true; } return false; };
  const third = await box(2).getAttribute('data-restore-tick');
  ok(await tabTo(`[data-restore-tick="${third}"]`), 'Tab reaches the third box');
  await page.keyboard.press('Shift+Space');
  ok((await state()).ticked === '1110', 'Shift+Space ticks the range', await state());
  ok(await tabTo('[data-restore-remove-selected]'), 'Tab reaches Delete selected');
  await page.keyboard.press('Enter');
  await page.waitForSelector('dialog button[data-key="remove"]');
  ok(await tabTo('button[data-key="remove"]'), 'Tab reaches Yes');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('[data-restore-row]').length === 1);
  ok((await points()).length === 1, 'deleted by keyboard only');
  ok(await pc(() => !!document.activeElement?.matches('[data-restore-tick-all]')), 'the focus goes to the head box');
  await page.click('[data-restore-close]');

  if (h.problems.length) console.log('   page problems:\n    ' + h.problems.join('\n    '));
  ok(h.problems.filter((p) => !/favicon|Failed to load resource/.test(p)).length === 0, 'no page errors');
} catch (e) { await h.failed(e); }
await h.finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-tabs.mjs: MW.1209 on the page (/lab/partcraft): several parts and assemblies open, one tab each. The Goal by real clicks and keys:
 * no strip with one file; Open adds a tab, B in front; each tab keeps its own undo steps, view and unsaved mark; Save writes the file in front;
 * New; an untouched new part is reused; Close by the x asks with Close's words; an assembly and a part; drag, Ctrl+Tab, tooltip, scroll;
 * a killed page offers both changed tabs; a sketch is left by a tab change; the times of a tab change.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-tabs.mjs [--state <file>] [--out <dir>]
 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current
import { startHarness, cliArgs, BASE } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fixtures } from './mw181-fixtures.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false, width: 1100 });
const { ctx, ok, shot } = h;
let page = h.page;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const url = (p) => (process.platform === 'win32' ? 'file:///' + p.replace(/\\/g, '/') : p);
const P = await import(url(DEV + 'part.js')), S = await import(url(DEV + 'sketch.js')), A = await import(url(DEV + 'assembly.js'));
const F = await fixtures(url(DEV));
const pc = (fn, a) => page.evaluate(fn, a);
const textOf = (part) => P.toJSON(part);
const nameIt = (part, name) => { part.name = name; return part; };

const strip = () => pc(() => { const n = document.querySelector('[data-ptabs]'); return { hidden: n.hidden, tabs: [...n.querySelectorAll('[data-ptab-open]')].map((b) => ({ id: b.dataset.ptabOpen, name: b.querySelector('.pc-ptab-name').textContent, on: b.getAttribute('aria-selected') === 'true', dirty: !!b.querySelector('[data-ptab-dirty]'), title: b.title })) }; });
const names = async () => (await strip()).tabs.map((t) => t.name + (t.on ? '*' : '') + (t.dirty ? '!' : '')).join(',');
const tab = (name) => page.locator('[data-ptab-open]', { has: page.locator('.pc-ptab-name', { hasText: new RegExp('^' + name + '$') }) });
const open = async (text, name) => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await pc(() => window.partcraft.built()); await page.waitForTimeout(250); };
const asmReady = () => pc(() => window.partcraft.asmBuilt());
const cur = () => pc(() => ({ mode: window.partcraft.mode, name: window.partcraft.mode === 'assembly' ? window.partcraft.asm.name : window.partcraft.part.name, undo: window.partcraft.undoDepth, dirty: window.partcraft.dirty, asmDirty: window.partcraft.asmDirty, n: window.partcraft.part.features.length }));
const cam = () => pc(() => window.partcraft.view3d.camState());
const rename = (name) => pc((n) => window.partcraft.commit('Rename', () => { window.partcraft.part.name = n; }), name);
// the camera is put back through the view's own settle step, which tilts a view straight down by a hair (0.0002 rad): within 0.05 mm of the eye and 1e-3 of the up vector is the same camera
const sameCam = (a, b) => a.eye.every((v, i) => Math.abs(v - b.eye[i]) < 0.05) && a.target.every((v, i) => Math.abs(v - b.target[i]) < 1e-6) && a.up.every((v, i) => Math.abs(v - b.up[i]) < 1e-3) && Math.abs(a.half - b.half) < 1e-6;
const timeSwitch = async (name) => { const t0 = Date.now(); await tab(name).click(); await page.waitForFunction((n) => document.querySelector('[data-ptab-open][aria-selected="true"] .pc-ptab-name')?.textContent === n, name, { timeout: 60000 }); await pc(() => window.partcraft.built()); return Date.now() - t0; };

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  console.log('\n== 1. one file: no strip');
  await open(textOf(nameIt(F.bracket({ name: 'Alpha' }), 'Alpha')), 'Alpha.partcraft.json');
  let s = await strip();
  ok(s.hidden && s.tabs.length === 0, 'one file open: no strip');
  ok((await cur()).name === 'Alpha', 'the open file replaced the untouched new part (no neighbor)');
  await pc(() => window.partcraft.view3d.view('front')); await rename('Alpha 2');
  const camA = await cam(); const a1 = await cur();
  ok(a1.undo === 1 && a1.dirty, 'Alpha has one undo step and is changed');

  console.log('\n== 2. Open a second file: a strip of two tabs, B in front');
  await open(textOf(nameIt(F.bracketB(), 'Beta')), 'Beta.partcraft.json');
  s = await strip();
  ok(!s.hidden && s.tabs.length === 2 && await names() === 'Alpha 2!,Beta*', 'two tabs, Alpha 2 marked changed, Beta in front: ' + await names());
  ok((await cur()).undo === 0 && !(await cur()).dirty, 'Beta has no undo steps of Alpha');
  await pc(() => window.partcraft.view3d.view('top')); const camB = await cam();
  await shot('mw1209-1-two-tabs');
  await tab('Alpha 2').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Alpha 2'); await pc(() => window.partcraft.built()); await page.waitForTimeout(300);
  ok(sameCam(await cam(), camA), 'Alpha comes back at the view it had');
  ok((await cur()).undo === 1 && (await cur()).dirty, 'Alpha: its undo step and changed mark are back');
  await page.locator('[data-gl]').focus(); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok((await cur()).name === 'Alpha' && (await cur()).undo === 0, 'Ctrl+Z in Alpha undid Alpha\'s step');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
  await tab('Beta').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Beta'); await pc(() => window.partcraft.built());
  { const cb = await cam(); ok((await cur()).name === 'Beta' && sameCam(cb, camB), 'Beta comes back at its own view, untouched by Alpha\'s undo' + (sameCam(cb, camB) ? '' : ' was ' + JSON.stringify(camB) + ' now ' + JSON.stringify(cb))); }

  console.log('\n== 3. changes in both, marks, Save writes the file in front');
  await rename('Beta 2');
  await tab('Alpha 2').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Alpha 2'); await pc(() => window.partcraft.built());
  ok(await names() === 'Alpha 2*!,Beta 2!', 'both keep changes and marks: ' + await names());
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  ok(/Alpha 2\.partcraft\.json$/.test(dl.suggestedFilename()), 'Save in Alpha writes Alpha\'s file: ' + dl.suggestedFilename());
  await page.waitForTimeout(400);
  ok(await names() === 'Alpha 2*,Beta 2!', 'Alpha is saved, Beta still marked: ' + await names());
  const tip = (await strip()).tabs[1].title;
  ok(/Beta 2/.test(tip), 'a tab has a tooltip with its name: ' + tip);

  console.log('\n== 4. New: a third tab; an untouched new part is reused');
  await pc(() => window.partcraft.run('new')); await page.waitForTimeout(800);
  ok((await strip()).tabs.length === 3 && (await cur()).n === 0, 'New makes a third tab with an empty part: ' + await names());
  await pc(() => window.partcraft.run('new')); await page.waitForTimeout(800);
  ok((await strip()).tabs.length === 3, 'New again with the untouched one in front: no fourth tab');
  await open(textOf(nameIt(F.block(), 'Gamma')), 'Gamma.partcraft.json');
  ok(await names() === 'Alpha 2,Beta 2!,Gamma*', 'Open reused the untouched new part: ' + await names());

  console.log('\n== 5. Ctrl+Tab, drag, scroll');
  await page.locator('[data-gl]').focus();
  await pc(() => { window.__keys = []; document.addEventListener('keydown', (e) => { if (e.key === 'Tab') window.__keys.push({ key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, target: e.target.tagName + '.' + (e.target.className || '').toString().slice(0, 20), def: e.defaultPrevented }); }, true); });
  const tk = Date.now(); await page.keyboard.press('Control+Tab'); await page.waitForFunction(() => window.partcraft.part.name === 'Alpha 2', null, { timeout: 20000 }).catch(async () => console.log('  diag keys: ' + JSON.stringify(await pc(() => window.__keys)) + ' now ' + await names()));
  await pc(() => window.partcraft.built()); console.log('  info: Ctrl+Tab took ' + (Date.now() - tk) + ' ms');
  ok((await strip()).tabs.find((t) => t.on).name === 'Alpha 2', 'Ctrl+Tab goes to the next (round the end)');
  await page.keyboard.press('Control+Shift+Tab'); await page.waitForFunction(() => window.partcraft.part.name === 'Gamma'); await pc(() => window.partcraft.built());
  ok((await strip()).tabs.find((t) => t.on).name === 'Gamma', 'Ctrl+Shift+Tab goes back');
  const bb = await tab('Gamma').boundingBox(), b0 = await tab('Alpha 2').boundingBox();
  await page.mouse.move(bb.x + 20, bb.y + 10); await page.mouse.down(); await page.mouse.move(bb.x + 10, bb.y + 10, { steps: 2 });
  await page.mouse.move(b0.x + 5, bb.y + 10, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  ok((await strip()).tabs.map((t) => t.name).join(',') === 'Gamma,Alpha 2,Beta 2', 'dragging Gamma to the start moves it: ' + await names());
  ok((await cur()).name === 'Gamma', 'a drag does not change the tab in front');
  await shot('mw1209-2-dragged');

  console.log('\n== 6. an assembly in one tab, one of its parts in another');
  const asm = A.newAssembly('Frame'); const one = A.insertPart(asm, F.bracket({ name: 'Bracket' }));
  await open(A.toJSON(asm), 'Frame.partcraft-asm.json'); await asmReady();
  ok((await cur()).mode === 'assembly' && (await strip()).tabs.length === 4, 'the assembly opens in a fourth tab');
  await pc(() => window.partcraft.commitAsm('Rename', () => { window.partcraft.asm.name = 'Frame 2'; })).catch(() => {});
  const asmCur = await cur();
  await open(textOf(nameIt(F.bracket({ name: 'Bracket' }), 'Bracket')), 'Bracket.partcraft.json');
  await rename('Bracket 2');
  ok((await cur()).mode !== 'assembly' && (await cur()).undo === 1 && (await strip()).tabs.length === 5, 'the part opens in a fifth tab with its own history');
  await tab('Frame 2').or(tab('Frame')).click(); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await asmReady(); await page.waitForTimeout(300);
  const back = await cur();
  ok(back.mode === 'assembly' && back.name === asmCur.name, 'the assembly is back: ' + back.name);
  await shot('mw1209-3-assembly');

  console.log('\n== 7. a sketch is left by a tab change');
  await tab('Gamma').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Gamma'); await pc(() => window.partcraft.built());
  const sk = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); if (f) window.partcraft.editSketch(f.id); return window.partcraft.mode; });
  ok(sk === 'sketch', 'a sketch is open in Gamma');
  await tab('Beta 2').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Beta 2'); await pc(() => window.partcraft.built());
  ok((await cur()).mode === 'model', 'choosing another tab left the sketch');
  await tab('Gamma').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Gamma'); await pc(() => window.partcraft.built());
  ok((await cur()).mode === 'model' && (await cur()).n > 0, 'Gamma is back as a part in the model view');

  console.log('\n== 8. Close by the x asks with the words Close uses');
  await tab('Beta 2').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Beta 2'); await pc(() => window.partcraft.built());
  await page.locator('[data-ptab="' + (await strip()).tabs.find((t) => t.name === 'Beta 2').id + '"] [data-ptab-close]').click();
  await page.waitForSelector('dialog.pc-dialog[open]');
  const q = await page.textContent('dialog.pc-dialog[open]');
  ok(/has changes that are not saved/.test(q) && /Beta 2/.test(q), 'the question: ' + q.replace(/\s+/g, ' ').trim().slice(0, 100));
  await page.click('dialog.pc-dialog[open] button[data-key="cancel"]'); await page.waitForTimeout(300);
  ok((await strip()).tabs.length === 5, 'Cancel keeps the tab');
  await page.locator('[data-ptab="' + (await strip()).tabs.find((t) => t.name === 'Beta 2').id + '"] [data-ptab-close]').click();
  await page.waitForSelector('dialog.pc-dialog[open]'); await page.click('dialog.pc-dialog[open] button[data-key="discard"]'); await page.waitForTimeout(800);
  ok((await strip()).tabs.length === 4 && !(await names()).includes('Beta'), 'Discard closes it: ' + await names());

  console.log('\n== 9. two changed tabs, the page killed, Recover lists both');
  await tab('Gamma').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Gamma'); await pc(() => window.partcraft.built());
  await rename('Kill One');
  await tab('Alpha 2').click(); await page.waitForFunction(() => window.partcraft.part.name === 'Alpha 2'); await pc(() => window.partcraft.built());
  await rename('Kill Two');
  await page.waitForTimeout(3800);
  await page.close();
  page = await ctx.newPage();
  page.on('pageerror', (e) => h.problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-autosave-dialog]', { timeout: 20000 });
  const rec = await page.textContent('[data-autosave-dialog]');
  ok(/Kill One/.test(rec) && /Kill Two/.test(rec), 'Recover your work lists both: ' + rec.replace(/\s+/g, ' ').trim().slice(0, 140));
  await page.screenshot({ path: path.join(h.OUT, 'mw1209-4-recover.png') });   // the harness's shot() holds the page that was closed
  for (const r of await page.$$('[data-autosave-dialog] [data-autosave-recover]')) { if (await r.isVisible()) { await r.click().catch(() => {}); await page.waitForTimeout(1500); } }
  await page.waitForTimeout(1500);
  const rs = await pc(() => [...document.querySelectorAll('[data-ptab-open] .pc-ptab-name')].map((n) => n.textContent));
  console.log('    tabs after recovering: ' + JSON.stringify(rs));
  ok(rs.length >= 2, 'recovered copies open in tabs of their own');

  console.log('\n== 10. the strip scrolls when full, and 12 is the limit');
  const many = F.bracket({ name: 'A very long part name to fill the strip' });
  for (let i = 0; i < 14; i++) { await pc(([t, n]) => window.partcraft.openText(t, n), [textOf(nameIt(F.bracket({ name: 'x' }), 'Part number ' + i + ' with a long name')), 'p' + i + '.partcraft.json']); await page.waitForTimeout(150); }
  await pc(() => window.partcraft.built());
  const sc = await pc(() => { const l = document.querySelector('.pc-ptab-list'); return { sw: l.scrollWidth, cw: l.clientWidth, n: l.querySelectorAll('[data-ptab-open]').length }; });
  ok(sc.n === 12, 'no more than 12 tabs: ' + sc.n);
  ok(sc.sw > sc.cw, 'the strip scrolls: ' + sc.sw + ' > ' + sc.cw);
  const said = await page.textContent('[data-status]');
  ok(/most that can be open/.test(said), 'the limit is said in words: ' + said.trim());

  console.log('\n== 11. last tab closing leaves a new empty part');
  for (let i = 0; i < 20; i++) {
    const c = await pc(() => document.querySelectorAll('[data-ptab-open]').length);
    if (!c) break;
    await pc(() => document.querySelector('.pc-ptab-wrap.is-on [data-ptab-close]')?.click());
    await page.waitForTimeout(500);
    if (await page.$('dialog.pc-dialog[open]')) { await page.click('dialog.pc-dialog[open] button[data-key="discard"]'); await page.waitForTimeout(500); }
    if (await page.$('dialog.pc-dialog[open]')) { await page.click('dialog.pc-dialog[open] button[data-key="discard"]'); await page.waitForTimeout(500); }
  }
  // the strip has gone with the second to last tab; the last file is closed with File > Close, which leaves a new empty part
  if ((await cur()).n > 0) { await pc(() => { window.partcraft.run('close'); }); await page.waitForTimeout(600);   /* not awaited: it waits for the answer to the question */ if (await page.$('dialog.pc-dialog[open]')) { await page.click('dialog.pc-dialog[open] button[data-key="discard"]'); await page.waitForTimeout(600); } }
  s = await strip();
  ok(s.hidden && (await cur()).n === 0, 'closed down to one empty part: no strip, ' + (await cur()).n + ' features');

  console.log('\n== 12. times of a tab change');
  const big = P.newPart('Big'); const plate = P.addFeature(big, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: (() => { const k = S.newSketch(); S.addRect(k, [-100, -100], [100, 100]); return k; })() });
  const ex = P.addFeature(big, 'extrude', { sketch: plate.id, depth: 10 });
  for (let i = 0; i < 99; i++) { const k = S.newSketch(); S.addPoint(k, -90 + (i % 10) * 18, -90 + Math.floor(i / 10) * 18); const sk = P.addFeature(big, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: k }); P.addFeature(big, 'hole', { sketch: sk.id, kind: 'simple', d: 4, through: true }); }
  await open(textOf(nameIt(F.bracket({ name: 'Small' }), 'Small')), 'Small.partcraft.json');
  await open(textOf(big), 'Big.partcraft.json');
  const nBig = (await cur()).n;
  const tSmall = await timeSwitch('Small'), tBig = await timeSwitch('Big');
  console.log(`    tab change: small part ${tSmall} ms, ${nBig}-feature part ${tBig} ms`);
  ok(nBig >= 200 && tSmall < 20000 && tBig < 60000, `tab change times: ${tSmall} ms (small), ${tBig} ms (${nBig} features)`);

  { const bad = h.problems.filter((x) => !/status of 429/.test(x)); ok(bad.length === 0, 'no console errors: ' + JSON.stringify(bad).slice(0, 400)); }
} catch (err) { await h.failed(err); }
await h.finish();

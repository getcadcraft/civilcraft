#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-param-words.mjs — MW.1149 on the page as it ships: https://getcadcraft.com/lab/partcraft, the mesh kernel. A plate with a sketch text
 * ACME cut through: a Word parameter in the table and linked to the text's Words (real clicks and keys), one undo step; a Choice parameter linked to
 * the Font; configurations holding their own words; save and open; refusals in words; search finds words and choices; a group heading dragged
 * above another by its grip (real mouse events), one undo step, the buttons still work.
 *   tools/gpu-remote/run.sh --session mw1149 --lab -- tools/partcraft-test/browser-param-words.mjs --remote
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/mw1149/shots'); fs.mkdirSync(OUT, { recursive: true });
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
  h = await startHarness({ state, out: path.join(REPO, 'tmp/mw1149/shots'), exact: false });
  fs.mkdirSync(h.OUT, { recursive: true });
}
const { page, ok } = h;
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(250); };
const shot = async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(h.OUT, n + '.png') }); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => { document.querySelector('dialog[data-autosave-dialog]')?.close(); }); };
const status = () => page.textContent('[data-status]').catch(() => '');
const fontIs = (name) => page.waitForFunction((n) => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); const r = f?.sketch?.texts?.[0]; return !!r && r.font === n && (r.loops || []).length > 0; }, name, { timeout: 15000 }).catch(() => {});   // a font that is not loaded yet is fetched first: the letters follow a moment after the choice
const rec = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); const r = f.sketch.texts[0]; return { text: r.text, font: r.font, n: r.loops.length, pts: r.loops.reduce((a, l) => a + l.length, 0), sid: f.id, id: r.id }; });
const vol = () => pc(() => window.partcraft.regen.stats.volume);
const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const redo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+Shift+z'); await settle(); };
const addParam = async (name, kind, value, choices) => {
  await page.fill('[data-new-name]', name);
  await page.selectOption('[data-new-kind]', kind);
  if (kind === 'choice') await page.fill('[data-new-choices]', choices); else await page.fill('[data-new-expr]', value);
  await page.click('[data-add-var]'); await settle();
};
const pickText = async () => {
  const r = await rec();
  await pc((sid) => window.partcraft.editSketch(sid, true), r.sid);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch', null, { timeout: 15000 });
  await page.click('[data-right-tabs] [data-tab="props"]');
  await pc(() => { const e = window.partcraft.editor; e.sel.clear(); e.sel.add(e.sk.texts[0].id); e.host.changed(); e.draw(); });
  await page.waitForSelector('[data-text-words]', { timeout: 10000 });
};
const part_ = async (n, title, fn) => { console.log('\n== ' + title); try { await fn(); } catch (e) { ok(false, 'section ' + n + ' stopped: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ').slice(0, 700)); await shot('mw1149-stop-' + n).catch(() => {}); } };
const leave = async () => { await pc(() => window.partcraft.exitSketch()); await settle(); await page.click('#pc-tab-params'); await page.waitForTimeout(200); };

try {
  await noRecover();
  await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'), TF = await import('/assets/apps/partcraft/dev/text-font.js');
    const font = await TF.ensureFont('sans', false, false);
    const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [-60, -30], [60, 30]);
    TF.addText(sk, { text: 'ACME', font: 'sans', size: 12, x: -25, y: -6 }, font);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 8 });
    window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
  });
  await settle(); await noRecover();
  await page.click('#pc-tab-params');
  const v0 = await vol(), r0 = await rec();
  let r = null;

  await part_(1, '1. Add parameter, Kind Word', async () => {
  await addParam('label', 'word', 'ACME');
  ok(await page.locator('input[data-text-value="label"]').count() === 1 && await page.inputValue('input[data-text-value="label"]') === 'ACME', 'the row shows a text box holding ACME');
  ok(await page.locator('tr[data-var="label"] .pc-pslider-open').count() === 0 && await page.locator('tr[data-var="label"] [aria-label^="Formula"]').count() === 0 && await page.locator('[data-kind-mark="label"]').count() === 1, 'no formula box, no slider button, a kind mark instead');
  await shot('mw1149-1-word');
  });
  await part_(2, '2. link the sketch text Words; type BOLT 7', async () => {
  await pickText();
  ok(await page.locator('[data-text-link-pick$=".text"]').count() === 1, 'the Words have a link picker');
  await page.selectOption('[data-text-link-pick$=".text"]', 'label'); await settle();
  ok(await page.locator('[data-text-linked$=".text"]').count() === 1 && await page.locator('[data-text-words]').evaluate((e) => e.readOnly), 'linked: the mark shows, the words box follows the parameter: ' + await status());
  await leave();
  const depth0 = await pc(() => window.partcraft.part.params.wlinks.length);
  await page.fill('input[data-text-value="label"]', 'BOLT 7'); await page.keyboard.press('Enter'); await settle();
  r = await rec();
  ok(r.text === 'BOLT 7' && r.pts !== r0.pts, 'the engraving reads BOLT 7 after one rebuild: ' + r.text);
  ok(await vol() !== v0, 'the built volume changed');
  await undo();
  r = await rec();
  ok(r.text === 'ACME' && r.pts === r0.pts && await page.inputValue('input[data-text-value="label"]') === 'ACME', 'one undo step gives ACME back (letters too)');
  await redo(); r = await rec();
  ok(r.text === 'BOLT 7', 'redo gives BOLT 7');
  await shot('mw1149-2-bolt');
  await page.fill('input[data-text-value="label"]', 'NOPE'); await page.keyboard.press('Escape'); await settle();
  ok(await page.inputValue('input[data-text-value="label"]') === 'BOLT 7' && (await rec()).text === 'BOLT 7', 'Esc restores the old word');
  ok(depth0 === 1, 'one link in the file');
  });
  await part_(3, '3. Add parameter, Kind Choice, linked to the Font', async () => {
  await addParam('face', 'choice', '', 'Sans\nSerif\nMono');
  ok(await page.locator('select[data-text-value="face"] option').count() === 3 && await page.inputValue('select[data-text-value="face"]') === 'Sans', 'a picker with three choices, the first chosen');
  await addParam('odd', 'choice', '', 'Sans\nComic');
  await pickText();
  await page.selectOption('[data-text-link-pick$=".font"]', 'odd'); await page.waitForTimeout(400);
  ok(/not a font of the app/.test(await status()) && /sans, serif, mono/.test(await status()) && await page.locator('[data-text-linked$=".font"]').count() === 0, 'a choice that is no font is refused, naming the fonts: ' + await status());
  await page.selectOption('[data-text-link-pick$=".font"]', 'face'); await settle();
  ok(await page.locator('[data-text-linked$=".font"]').count() === 1, 'Font linked to face');
  await leave();
  const ptsSans = (await rec()).pts;
  await page.selectOption('select[data-text-value="face"]', 'Serif'); await fontIs('serif'); await settle();
  r = await rec();
  console.log('  (status: ' + await status() + ')');
  console.log('  (diag: ' + JSON.stringify(await pc(() => { const w = window.partcraft; const p = w.part; return { wlinks: p.params.wlinks, vars: p.params.vars.map((v) => [v.name, v.kind, v.text]), fonts: p.features.filter((f) => f.type === 'sketch').flatMap((f) => (f.sketch.texts || []).map((x) => [x.id, x.font, x.text, (x.loops || []).length])), problems: (document.querySelector('[data-problems-count]')?.textContent) || null }; })) + ')');
  ok(r.font === 'serif' && r.pts !== ptsSans && r.n > 0, 'picking Serif sets the text in that font: ' + r.font);
  await shot('mw1149-3-serif');
  await undo(); ok((await rec()).font === 'sans', 'undo: Sans back');
  await redo();
  });
  await part_(4, '4. configurations hold their own words', async () => {
  await page.fill('[data-config-new]', 'Serif BOLT'); await page.keyboard.press('Enter'); await settle();
  await page.fill('input[data-text-value="label"]', 'ACME'); await page.keyboard.press('Enter'); await settle();
  await page.selectOption('select[data-text-value="face"]', 'Mono'); await fontIs('mono'); await settle();
  await page.fill('[data-config-new]', 'Mono ACME'); await page.keyboard.press('Enter'); await settle();
  await page.click('[data-config-apply="Serif BOLT"]'); await fontIs('serif'); await settle();
  r = await rec();
  ok(r.text === 'BOLT 7' && r.font === 'serif', 'switching configuration changes the engraving: ' + r.text + ' ' + r.font);
  await page.click('[data-config-apply="Mono ACME"]'); await fontIs('mono'); await settle();
  r = await rec();
  ok(r.text === 'ACME' && r.font === 'mono', 'and back: ' + r.text + ' ' + r.font);
  });
  await part_(5, '5. save, reopen; script and Code view read back', async () => {
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const sc = await pc(async () => {
    const SC = await import('/assets/apps/partcraft/dev/script.js'), P = await import('/assets/apps/partcraft/dev/part.js');
    const text = SC.partToScript(window.partcraft.part).text, back = SC.scriptToPart(text).part;
    return { text, same: JSON.stringify(back.params.vars) === JSON.stringify(window.partcraft.part.params.vars) && JSON.stringify(back.params.wlinks) === JSON.stringify(window.partcraft.part.params.wlinks) };
  });
  ok(/#@word label/.test(sc.text) && /#@word face/.test(sc.text) && /#@textlink \S+\.text label/.test(sc.text) && /#@textlink \S+\.font face/.test(sc.text) && sc.same, 'the part script holds both parameters and both links and reads back the same');
  await h.open(); await noRecover();
  await pc((x) => window.partcraft.openText(x, 'Plate.partcraft.json'), saved); await settle(); await noRecover();
  await page.click('#pc-tab-params');
  r = await rec();
  ok(await page.inputValue('input[data-text-value="label"]') === 'ACME' && await page.inputValue('select[data-text-value="face"]') === 'Mono' && r.font === 'mono', 'reopened: the same values and the same letters');
  await pc(() => document.querySelector('#pc-tab-code, [data-code-view]')?.click?.());
  });
  await part_(6, '6. refusals in words', async () => {
  await page.fill('[data-new-name]', 'm'); await page.selectOption('[data-new-kind]', 'number'); await page.fill('[data-new-expr]', 'label * 2'); await page.click('[data-add-var]'); await page.waitForTimeout(300);
  ok(/label is a word, not a number/.test(await status()) && await page.locator('tr[data-var="m"]').count() === 0, 'label * 2 is refused: ' + await status());
  await page.fill('input[data-text-value="label"]', 'x'.repeat(201)); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  ok(/200 characters/.test(await status()) && (await rec()).text === 'ACME', 'a word of 201 characters is refused: ' + await status());
  await page.fill('[data-choices-box="face"]', ''); await page.click('[data-choices-save="face"]'); await page.waitForTimeout(300);
  ok(/at least one/.test(await status()), 'an empty list of choices is refused: ' + await status());
  await page.fill('[data-choices-box="face"]', Array.from({ length: 51 }, (_, i) => 'sans' + i).join('\n')); await page.click('[data-choices-save="face"]'); await page.waitForTimeout(300);
  ok(/at most 50/.test(await status()), 'more than 50 choices are refused: ' + await status());
  });
  await part_(7, '7. search', async () => {
  await page.fill('[data-find]', 'acme'); await page.waitForTimeout(450);
  ok(await page.locator('tr[data-var="label"]').count() === 1 && await page.locator('tr[data-var="face"]').count() === 0, 'a word is found by its value');
  await page.fill('[data-find]', 'mono'); await page.waitForTimeout(450);
  ok(await page.locator('tr[data-var="face"]').count() === 1, 'a choice is found by its current choice');
  await page.fill('[data-find]', ''); await page.waitForTimeout(450);
  });
  await part_(8, '8. groups dragged into your own order', async () => {
  await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); window.__tmp = 1; });
  for (const g of ['A', 'B']) { await page.fill('[data-new-group]', g); await page.click('[data-add-group]'); await settle(); }
  await page.selectOption('[data-group-of="label"]', 'A'); await settle();
  await page.selectOption('[data-group-of="face"]', 'B'); await settle();
  const heads = () => page.$$eval('[data-vars] tbody tr[data-group-head]', (l) => l.map((r) => r.dataset.groupHead + (r.dataset.open === '1' ? '+' : '-')).join(' '));
  await page.click('[data-group-head="A"] [data-group-toggle]'); await settle();
  ok(await heads() === 'A- B+', 'A folded, B open: ' + await heads());
  await page.setViewportSize({ width: 1440, height: 1800 });
  ok(await page.locator('[data-group-grip="B"]').count() === 1, 'the heading has a grip');
  await page.dragAndDrop('[data-group-grip="B"]', '[data-group-head="A"]'); await settle();
  await page.setViewportSize({ width: 1440, height: 900 });
  ok(await heads() === 'B+ A-', 'B is first, the fold state of both kept: ' + await heads());
  await undo(); ok(await heads() === 'A- B+', 'one undo step puts A first again: ' + await heads());
  await page.click('[data-group-head="B"] [data-group-up]'); await settle();
  ok(await heads() === 'B+ A-', 'the Up button still works');
  await page.click('[data-group-head="B"] [data-group-down]'); await settle();
  ok(await heads() === 'A- B+', 'the Down button still works');
  await page.keyboard.press('Tab'); await page.waitForTimeout(100);
  ok(await heads() === 'A- B+', 'with the keyboard nothing changes');
  await page.setViewportSize({ width: 1440, height: 1800 });
  await page.dragAndDrop('[data-grip="face"]', '[data-group-head="A"]'); await settle();
  await page.setViewportSize({ width: 1440, height: 900 });
  ok(await pc(() => window.partcraft.part.params.vars.find((v) => v.name === 'face').group) === 'A', 'dragging a parameter into a group works as before');
  await shot('mw1149-4-groups');
  });
  const real = h.problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on a busy workstation day is no error of the page
  ok(real.length === 0, 'no console errors' + (real.length ? ': ' + real.slice(0, 3).join(' | ') : ''));
} catch (e) {
  ok(false, 'run failed: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
  await shot('mw1149-fail').catch(() => {});
}
await h.finish();

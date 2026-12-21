#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d tools/gpu-remote
/**
 * browser-project-policy.mjs — 0.16 MW.1080 at https://getcadcraft.com/lab/partcraft: a design policy kept in the project folder
 * (partcraft-policy.json). Acceptance 1 to 7: save as suggested; New follows it, not the person's own default; required, an
 * opened design that differs, Apply policy and one Undo; check-in question with its three answers; suggested asks nothing;
 * a damaged file and a newer one; remove. The folder is a real one in the browser's private file system.
 *   tools/gpu-remote/run.sh --session mw1080 --lab -- tools/partcraft-test/browser-project-policy.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const step = (m) => console.log(`  .. ${Math.round(process.uptime())} s ${m}`);
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addCookies([{ name: 'cc_lang', value: 'en', url: BASE }]);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cadcraft.vault.who', JSON.stringify({ user: 'Ana', machine: 'WS1' })); const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d; localStorage.setItem(k, JSON.stringify(p)); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
page.on('console', (m) => { if (m.type() === 'error' && !/429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const T = (ms = 300) => page.waitForTimeout(ms);
const settle = async () => { await page.evaluate(() => window.partcraft.built()); await T(300); };
const P = '[data-vault-panel]';
const FILE = 'partcraft-policy.json';

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle();

  // the project folder: a vault with two millimeter designs, in the browser's private file system
  await page.evaluate(async () => {
    const { memoryFs, browserFs } = await import('/assets/apps/partcraft/dev/vault/vault-fs.js');
    const { initVault } = await import('/assets/apps/partcraft/dev/vault/vault.js');
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('PolicyJob', { recursive: true }).catch(() => {});
    window.__dir = await root.getDirectoryHandle('PolicyJob', { create: true });
    window.showDirectoryPicker = async () => window.__dir;
    const Pt = window.partcraft.P, m = memoryFs(), te = (s) => new TextEncoder().encode(s);
    await m.write('Bracket.partcraft.json', te(Pt.toJSON(Pt.newPart('Bracket'))));
    await m.write('Pin.partcraft.json', te(Pt.toJSON(Pt.newPart('Pin'))));
    const v = (await initVault(m, { name: 'PolicyJob' }, { user: 'Ana', machine: 'WS1' })).vault;
    await v.add('Bracket.partcraft.json'); await v.add('Pin.partcraft.json');
    const fsx = browserFs(window.__dir);
    for (const [p, f] of m.files) await fsx.write(p, f.bytes);
    const M = await import('/assets/apps/partcraft/dev/own-materials.js');
    M.saveCards(M.putCard(M.loadCards(), M.readCard({ name: 'PETG', density: 1270, E: 2100, nu: 0.38, yield: 50 })));
  });
  await page.reload({ waitUntil: 'networkidle' });   // the card is read at start
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle();
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    window.__dir = await root.getDirectoryHandle('PolicyJob');
    window.showDirectoryPicker = async () => window.__dir;
    window.__read = async (n) => { try { return await (await (await window.__dir.getFileHandle(n)).getFile()).text(); } catch { return null; } };
    window.__put = async (n, s) => { const w = await (await window.__dir.getFileHandle(n, { create: true })).createWritable(); await w.write(s); await w.close(); };
  });
  step('page ready');

  const state = () => page.evaluate(() => { const q = window.partcraft.part; return { name: q.name, unit: q.sizeUnits || null, material: q.material?.name || null, gap: q.printClearance ?? null, switch: document.querySelector('[data-unit-switch]')?.value }; });
  const blockText = () => page.evaluate(() => document.querySelector('[data-policy-line]')?.textContent || '');
  const noticeText = () => page.evaluate(() => { const n = document.querySelector('[data-policy-notice]'); return n && !n.hidden ? n.textContent : ''; });
  const dlgButton = async (key) => { await page.locator(`dialog[open] button[data-key="${key}"]`).click(); await T(500); };
  const openDocs = async () => { await page.evaluate(() => window.partcraft.run('documents')); await page.locator(P).waitFor(); await T(300); };
  const closeDocs = async () => { await page.keyboard.press('Escape'); await T(300); };
  const rowAct = async (name, act) => {
    const row = page.locator(P + ' .cc-vault-row', { hasText: name });
    if (!(await row.locator(`[data-vault-act="${act}"]`).count())) await row.locator('.cc-vault-name').click();
    await row.locator(`[data-vault-act="${act}"]`).click(); await T(600);
  };
  const props = async () => { await page.evaluate(() => window.partcraft.selectFeature(null)); await T(400); };

  // Acceptance 1: choose the folder; set the design up; Save as the policy, suggested
  await page.evaluate(() => { window.partcraft.settings.newDesignDefaults = { v: 1, grid: false }; });   // the person's own default: millimeters
  await page.evaluate(() => { const q = window.partcraft.part; q.material = null; });
  await props();
  ok((await page.locator('[data-policy-block]').count()) === 0, '0: no project folder chosen: no policy block');
  await openDocs();
  await page.locator(P + ' [data-vault-pick], ' + P + ' .cc-vault-folder button').first().click(); await T(900);
  await closeDocs();
  await props(); await T(2000);
  ok(/no policy/.test(await blockText()), '1: the block says no policy: ' + (await blockText()));
  await page.selectOption('[data-unit-switch]', 'infrac'); await settle();
  await page.locator('[data-props] [data-part-unit-step] select, [data-props] select[data-part-unit-step]').first().selectOption('8'); await settle();
  await page.locator('[data-props] [data-part-material] select, [data-props] select[data-part-material]').first().selectOption('c0'); await settle();
  await page.evaluate(() => { window.partcraft.part.printClearance = 0.3; });
  await props();
  await page.locator('[data-policy-save]').click(); await T(400);
  await dlgButton('suggested'); await T(1500);
  const file1 = await page.evaluate(() => window.__read('partcraft-policy.json'));
  const j1 = file1 && JSON.parse(file1);
  ok(j1 && j1.kind === 'design-policy' && j1.mode === 'suggested' && j1.defaults.material.name === 'PETG' && j1.defaults.printClearance === 0.3 && j1.defaults.sizeUnits.unit === 'in' && typeof j1.by === 'string' && j1.by.length > 0, '1: partcraft-policy.json is in the folder: ' + (file1 || '').replace(/\s+/g, ' ').slice(0, 160));
  ok(/suggested policy, saved by .+ on /.test(await blockText()), '1: the block names the policy: ' + (await blockText()));

  // Acceptance 2: New follows the policy, not the person's own default
  await page.click('.pc-tools [data-cmd="new"]');
  if (await page.locator('dialog[open] button[data-key="discard"]').count()) await dlgButton('discard');
  await settle();
  let s = await state();
  ok(s.unit?.unit === 'in' && s.unit.step === 8 && s.material === 'PETG' && s.gap === 0.3, '2: New is in inches (eighths) with PETG and clearance 0.3: ' + JSON.stringify(s));
  ok((await page.evaluate(() => JSON.stringify(window.partcraft.settings.newDesignDefaults))) === '{"v":1,"grid":false}', '2: the person\'s own default is unchanged');
  await props();
  ok(/start from this policy/.test(await page.locator('[data-policy-new]').innerText()), '2: the line under the buttons says which was used');

  // Keyboard: the block's buttons are reached with Tab
  await page.locator('[data-policy-save]').focus();
  await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-policy-apply]')), '7: Tab goes from Save to Apply policy');
  await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-policy-remove]')), '7: and on to Remove the policy');

  // Acceptance 3: required; open a millimeter design from the folder; Apply policy; one Undo
  await page.locator('[data-policy-save]').click(); await T(400);
  ok(await page.locator('dialog[open] button[data-key="replace"]').count() === 1, '3: saving over a policy asks the replace question');
  await dlgButton('replace'); await dlgButton('required'); await T(1500);
  ok(/required policy/.test(await blockText()), '3: the block says required: ' + (await blockText()));
  await openDocs(); await rowAct('Pin', 'open'); await T(2500);
  s = await state();
  ok(s.name === 'Pin' && s.unit === null, '3: Pin opened in millimeters (not changed by itself): ' + JSON.stringify(s));
  const note = await noticeText();
  ok(/does not follow the project policy/.test(note) && /Units/.test(note) && /and 1 more|Material|Print clearance/.test(note), '3: the line says what differs: ' + note);
  ok(await page.locator('[data-policy-notice-apply]').count() === 1 && await page.locator('[data-policy-notice-later]').count() === 1, '3: Apply policy and Not now are there');
  await page.locator('[data-policy-notice-apply]').focus(); await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-policy-notice-later]')), '7: Tab reaches the line\'s buttons');
  const depth0 = await page.evaluate(() => window.partcraft.undoDepth);
  await page.locator('[data-policy-notice-apply]').click(); await settle();
  s = await state();
  ok(s.unit?.unit === 'in' && s.material === 'PETG' && s.gap === 0.3, '3: Apply policy: the design is in inches with PETG: ' + JSON.stringify(s));
  ok((await page.evaluate(() => window.partcraft.undoDepth)) === depth0 + 1, '3: one undo step');
  ok(await noticeText() === '', '3: the line is gone');
  await page.click('.pc-tools [data-cmd="undo"]'); await settle(); await T(2500);
  s = await state();
  ok(s.unit === null && s.material === null && s.gap === null, '3: one Undo returns millimeters: ' + JSON.stringify(s));
  ok(/does not follow/.test(await noticeText()), '3: and the line is back');
  await page.locator('[data-policy-notice-later]').click(); await T(300);
  ok(await noticeText() === '', '3: Not now hides it');

  // Acceptance 4: check in the differing design
  await openDocs();
  await rowAct('Pin', 'checkout');
  await rowAct('Pin', 'checkin');
  await page.locator(P + ' [data-vault-prompt] input').fill('first'); await page.keyboard.press('Enter'); await T(1200);
  const askText = await page.locator('dialog.pc-dialog[open]').last().innerText();
  ok(/does not follow the project policy/.test(askText) && /Check in anyway\?/.test(askText), '4: the question appears: ' + askText.replace(/\s+/g, ' ').slice(0, 160));
  ok(await page.locator('dialog[open] button[data-key="apply"]').count() === 1 && await page.locator('dialog[open] button[data-key="anyway"]').count() === 1 && await page.locator('dialog[open] button[data-key="cancel"]').count() === 1, '4: Apply policy and check in, Check in anyway, Cancel');
  await dlgButton('cancel');
  ok(await page.locator(P + ' .cc-vault-row', { hasText: 'Pin' }).locator('[data-vault-act="checkin"]').count() === 1, '4: Cancel leaves it checked out');
  await rowAct('Pin', 'checkin');
  await page.locator(P + ' [data-vault-prompt] input').fill('anyway'); await page.keyboard.press('Enter'); await T(1200);
  await dlgButton('anyway'); await T(1000);
  ok(await page.locator(P + ' .cc-vault-row', { hasText: 'Pin' }).locator('[data-vault-act="checkin"]').count() === 0, '4: Check in anyway checks it in');
  await closeDocs();

  // Acceptance 5: suggested mode: no line, no question
  await props();
  await page.locator('[data-policy-save]').click(); await T(400);
  await dlgButton('replace'); await dlgButton('suggested'); await T(2200);
  ok(/suggested policy/.test(await blockText()), '5: the policy is suggested again');
  await openDocs(); await rowAct('Pin', 'open'); await T(2500);
  ok(await noticeText() === '', '5: opening a differing design shows no line');
  await openDocs();
  await rowAct('Pin', 'checkout'); await rowAct('Pin', 'checkin');
  await page.locator(P + ' [data-vault-prompt] input').fill('suggested'); await page.keyboard.press('Enter'); await T(1500);
  ok(await page.locator('dialog[open]:not([data-vault-panel])').filter({ hasText: 'project policy' }).count() === 0 && await page.locator(P + ' .cc-vault-row', { hasText: 'Pin' }).locator('[data-vault-act="checkin"]').count() === 0, '5: check-in asks nothing and goes through');
  await closeDocs();

  // Acceptance 6: a damaged file, and one of a newer version
  const good = await page.evaluate(() => window.__read('partcraft-policy.json'));
  for (const [what, text] of [['damaged', '{ "app": "PartCraft", '], ['newer', JSON.stringify({ ...JSON.parse(good), version: 2 })]]) {
    await page.evaluate(([n, x]) => window.__put(n, x), [FILE, text]); await T(2500);
    await props();
    ok(/could not be read/.test(await blockText()), `6: ${what}: the block says it could not be read: ${await blockText()}`);
    await page.locator('[data-policy-save]').click(); await T(400);
    ok(await page.locator('dialog[open] button[data-key="replace"]').count() === 1, `6: ${what}: saving asks the replace question`);
    await dlgButton('cancel');
    ok((await page.evaluate(() => window.__read('partcraft-policy.json'))) === text, `6: ${what}: nothing was overwritten`);
  }
  s = await state();
  ok(s.name === 'Pin', '6: the open design is unchanged');

  // Acceptance 7: remove the policy: the file is gone, New follows the person's own default
  await page.evaluate(([n, x]) => window.__put(n, x), [FILE, good]); await T(2500); await props();
  ok(/suggested policy/.test(await blockText()), '7: a good file reads again');
  await page.locator('[data-policy-remove]').click(); await T(400);
  await dlgButton('cancel');
  ok((await page.evaluate(() => window.__read('partcraft-policy.json'))) !== null, '7: Remove asks first (Cancel keeps it)');
  await page.locator('[data-policy-remove]').click(); await T(400); await dlgButton('remove'); await T(1500);
  ok((await page.evaluate(() => window.__read('partcraft-policy.json'))) === null, '7: the file is gone');
  ok(/no policy/.test(await blockText()), '7: the block says no policy');
  await page.click('.pc-tools [data-cmd="new"]');
  if (await page.locator('dialog[open] button[data-key="discard"]').count()) await dlgButton('discard');
  await settle();
  s = await state();
  ok(s.unit === null && s.material === null, '7: New follows the person\'s own default again: ' + JSON.stringify(s));
} catch (e) {
  fail++; console.log('  FAIL error: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '));
  try { await page.screenshot({ path: '/tmp/mw1080-fail.png' }); } catch { /* none */ }
}
ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(`project-policy browser: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

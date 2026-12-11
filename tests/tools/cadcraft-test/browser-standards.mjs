#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * Check standards (MW.240) in /lab/cadcraft: STANDARDS › Save, a second drawing, attach the file, CHECKSTANDARDS lists three
 * findings, Fix each and Undo three times, Ignore, the checks switched and reordered and kept over a reload.
 * Run: flock /var/lock/cadcraft-browser.lock node tools/cadcraft-test/browser-standards.mjs
 */
import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os';
import { start, ok, finish } from './msg1206-harness.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'standards-'));
const H = await start('mw240standards', 'standards');
const t0 = Date.now();
try {
  console.log('== 1: a model drawing, STANDARDS, Save standards');
  let file;
  {
    const T = await H.open({});
    const { page, cc } = T;
    await cc(() => { const d = window.cadcraft.doc; d.change('setup', () => { d.addLayer({ name: 'WALL', color: 1 }); d.addLayer({ name: 'TEXT', color: 3 }); d.setStyle('textStyles', 'TEXT', { font: '', h: 2.5, wf: 1, obl: 0 }); }); });
    await T.typeCmd('STANDARDS');
    const dlg = page.locator('dialog[data-stds-files]');
    ok(await dlg.isVisible(), 'the Standards files window opens');
    await dlg.locator('[data-stds-name]').fill('Office');
    const dl = page.waitForEvent('download');
    await dlg.locator('[data-stds-save]').click();
    const got = await dl;
    file = path.join(dir, got.suggestedFilename());
    await got.saveAs(file);
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    ok(got.suggestedFilename() === 'Office.ccstandards' && j.format === 'cadcraft-standards' && j.version === 1, 'Office.ccstandards is saved', got.suggestedFilename());
    ok(j.layers.find((l) => l.name === 'WALL')?.color === 1 && j.textStyles.find((s) => s.name === 'TEXT')?.h === 2.5, 'WALL red and the TEXT style at 2.5 are in it');
    await T.shot('1-saved');
    await T.ctx.close();
  }

  console.log('== 1: another drawing, attach, CHECKSTANDARDS');
  const T = await H.open({});
  const { page, cc } = T;
  await cc(() => { const d = window.cadcraft.doc; d.change('setup', () => { d.addLayer({ name: 'WALL', color: 5 }); d.addLayer({ name: 'JUNK', color: 7 }); d.add({ type: 'line', layer: 'JUNK', x1: 0, y1: 0, x2: 100, y2: 0 }); d.add({ type: 'line', layer: '0', color: 1, x1: 0, y1: 50, x2: 100, y2: 50 }); }); });
  const state = () => cc(() => { const d = window.cadcraft.doc; return { wall: d.layers.get('WALL')?.color, junk: d.layers.has('JUNK'), lines: [...d.model.values()].map((e) => [e.layer, e.color]) }; });
  const before = await state();
  await T.typeCmd('STANDARDS');
  const files = page.locator('dialog[data-stds-files]');
  const chooser = page.waitForEvent('filechooser');
  await files.locator('[data-stds-attach]').click();
  await (await chooser).setFiles(file);
  await files.locator('li[data-stds-file="Office.ccstandards"]').waitFor();
  ok(/ready/.test(await files.locator('li[data-stds-file]').textContent()), 'attached and ready');
  await T.shot('2-attached');
  await files.locator('[data-stds-check]').click();
  const panel = page.locator('dialog[data-stds-check-panel]');
  await panel.locator('[data-stds-count]').waitFor();
  const rows = panel.locator('li[data-stds-finding]');
  const keys = () => rows.evaluateAll((a) => a.map((n) => n.dataset.stdsFinding));
  const words = await rows.locator('[data-stds-go]').allTextContents();
  ok((await rows.count()) === 3, 'three findings', words.join(' | '));
  console.log('       ' + words.join(' | '));
  await T.shot('3-findings');

  console.log('== click a finding: select and zoom');
  await panel.locator('li[data-stds-finding="own-color:0"] [data-stds-go]').click();
  const sel = await cc(() => [...window.cadcraft.host.selection].map((id) => window.cadcraft.doc.get(id)?.color));
  ok(sel.length === 1 && sel[0] === 1, 'the red line is selected', JSON.stringify(sel));
  await T.shot('4-selected');

  console.log('== 2: Fix, Fix, Fix; Undo three times');
  await panel.locator('li[data-stds-finding="layer-diff:wall:color"] [data-stds-fix]').click();
  ok((await state()).wall === 1, 'Fix on WALL: red');
  const junk = panel.locator('li[data-stds-finding="layer-extra:junk"]');
  await junk.locator('[data-stds-fix]').click();
  ok((await state()).junk === true && /Choose the layer/.test(await panel.locator('[data-stds-status]').textContent()), 'Fix on JUNK asks for a layer first');
  await junk.locator('[data-stds-target]').selectOption('WALL');
  await junk.locator('[data-stds-fix]').click();
  let s = await state();
  ok(s.junk === false && s.lines[0][0] === 'WALL', 'the line moved to WALL and JUNK is gone', JSON.stringify(s));
  await panel.locator('li[data-stds-finding="own-color:0"] [data-stds-fix]').click();
  s = await state();
  ok(s.lines[1][1] === null && (await rows.count()) === 0 && /No findings/.test(await panel.locator('[data-stds-count]').textContent()), 'the red line is ByLayer; no findings left', JSON.stringify(s));
  await T.shot('5-fixed');
  for (let i = 0; i < 3; i++) await T.typeCmd('U');
  await page.waitForTimeout(500);
  ok(JSON.stringify(await state()) === JSON.stringify(before), 'Undo three times restores all', JSON.stringify(await state()));
  ok((await rows.count()) === 3, 'the open panel follows the Undo');

  console.log('== 3: Ignore');
  await panel.locator('li[data-stds-finding="layer-extra:junk"] [data-stds-ignore]').click();
  await T.typeCmd('CHECKSTANDARDS');
  await page.waitForTimeout(400);
  ok(!(await keys()).includes('layer-extra:junk'), 'the next check leaves it out');
  await panel.locator('[data-stds-ignored] summary').click();
  const ig = await panel.locator('li[data-stds-ignored-row="layer-extra:junk"]').textContent();
  const rec = await cc(() => window.cadcraft.doc.meta.standards.ignored[0]);
  ok(ig.includes(rec.user) && ig.includes(rec.date) && /JUNK/.test(ig) && rec.user && /^\d{4}-\d\d-\d\d$/.test(rec.date), 'listed under Ignored with a name and date', ig);
  await T.shot('6-ignored');

  console.log('== 4: switch a check off, reorder two, save the set, reload');
  await panel.locator('[data-stds-routines] summary').click();
  const order = () => panel.locator('li[data-stds-routine]').evaluateAll((a) => a.map((n) => n.dataset.stdsRoutine + (n.querySelector('input').checked ? '' : ':off')));
  const first = await order();
  await panel.locator('li[data-stds-routine="overrides"] input').uncheck();
  ok(!(await keys()).includes('own-color:0'), 'a check switched off finds nothing');
  await panel.locator('li[data-stds-routine="layers-diff"] [data-stds-up]').click();
  await panel.locator('li[data-stds-routine="units"]').dragTo(panel.locator('li[data-stds-routine="styles"]'));
  const set = await order();
  ok(set[0] === 'layers-diff' && set.indexOf('units') === 2 && set.includes('overrides:off'), 'arrow and drag reorder', JSON.stringify(set) + ' from ' + JSON.stringify(first));
  await panel.locator('[data-stds-set-name]').fill('Issue');
  await panel.locator('[data-stds-set-save]').click();
  await T.shot('7-set');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands);
  await page.waitForTimeout(600);
  await cc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await T.typeCmd('CHECKSTANDARDS');
  await panel.locator('[data-stds-count]').waitFor();
  await panel.locator('[data-stds-routines] summary').click();
  ok(JSON.stringify(await order()) === JSON.stringify(set) && (await panel.locator('[data-stds-set]').inputValue()) === 'Issue', 'the set is kept after a reload', JSON.stringify(await order()));

  console.log('== 5: drawing_check\'s engine on the same drawing; a missing file; save and open');
  const r = await cc(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/agents\.js(\?|$)/.test(n));
    const A = await import(url);
    const { Doc } = await import(url.replace('agents.js', 'doc.js'));
    const d = new Doc();
    d.change('setup', () => { d.addLayer({ name: 'WALL', color: 5 }); d.addLayer({ name: 'JUNK' }); d.add({ type: 'line', layer: 'JUNK', x1: 0, y1: 0, x2: 100, y2: 0 }); d.add({ type: 'line', layer: '0', color: 1, x1: 0, y1: 50, x2: 100, y2: 50 }); });
    return A.checkDrawing(d, { layers: { allowed: ['WALL'] }, objects: { colorByLayer: true } });
  });
  ok(r.ok === false && r.findings.length === 2 && r.findings[0].rule === 'layers.allowed' && r.findings[0].message === 'Layer "JUNK" is not in the allowed list.' && r.findings[1].message === '1 object(s) have their own color instead of ByLayer.', 'the same findings and words as before', JSON.stringify(r));
  await cc(() => { const d = window.cadcraft.doc; d.change('setup', () => d.setMeta({ standards: { files: [{ name: 'gone.ccstandards' }], ignored: [] } })); });
  await page.waitForTimeout(600);
  ok(/not found/.test(await panel.locator('[data-stds-missing="gone.ccstandards"]').textContent()), 'a missing file is reported and the app\'s own checks still run');
  await T.shot('8-missing');
  const buttons = await cc(() => ['CHECKSTANDARDS', 'STANDARDS'].map((c) => !!document.querySelector(`[data-tb-key="View"] [data-cmd="${c}"]`)));
  ok(buttons.every(Boolean), 'both commands have a toolbar entry');
  const folds = await panel.locator('summary').evaluateAll((a) => a.map((n) => ({ inner: n.querySelectorAll('.bi').length, caret: getComputedStyle(n, '::after').content, right: getComputedStyle(n, '::after').right })));
  ok(folds.length > 0 && folds.every((f) => !f.inner && f.caret !== 'none' && f.right === '0px'), 'each fold has one caret, at the right', JSON.stringify(folds));
  const help = await cc(async () => (await (await fetch('/assets/apps/cadcraft/dev/help/help.js', { cache: 'reload' })).text()).includes('Check a drawing against standards'));
  ok(help, 'the help has the topic');
  await T.ctx.close();
} catch (err) { ok(false, 'the run stopped', String(err && err.stack || err).slice(0, 900)); }
await H.done();
console.log('\n' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
fs.rmSync(dir, { recursive: true, force: true });
finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-props.mjs — 0.14 MW.146: a person's own properties on a part, in headless Chromium at /lab/partcraft by clicks
 * (mesh kernel, PC_EXACT=0): Edit fields…, a pick list, undo, save and reopen, a choice taken away, Save / Load fields…, a refused
 * value, the parts list of an assembly (part numbers, Columns…, CSV) and of its drawing sheet. Steps 1 to 7 of
 * docs/market-builds/MW.146.md.
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-part-props.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const P = await import(new URL('part.js', DEV).href), A = await import(new URL('assembly.js', DEV).href), S = await import(new URL('sketch.js', DEV).href);
  const settle = () => page.waitForTimeout(250);
  const fields = () => pc(() => (window.partcraft.part.props?.fields || []).map((f) => ({ name: f.name, kind: f.kind, value: f.value, stale: !!f.stale, choices: f.choices })));
  const blank = (name) => { const p = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [0, 0], [40, 20]); const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(p, 'extrude', { sketch: s.id, depth: 5 }); return P.toJSON(p); };
  const open = async (text, name = 'x.partcraft.json') => { await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]); await built(); await settle(); };
  const finish = () => page.locator('[data-pprops] select[data-pprop="Finish"]');
  const options = () => finish().evaluate((s) => [...s.options].map((o) => o.textContent));
  const done = async () => { await page.click('dialog[open] button[data-key="done"]'); await settle(); };

  console.log('\n== step 1: a new part, three fields');
  await open(blank('Bracket'));
  ok(await page.locator('[data-pprops-none]').count() === 1 && (await page.textContent('[data-pprops]')).includes('Properties of the part'), 'Properties of the part shows no fields');
  await page.click('[data-pprops-edit]');
  await page.click('[data-pp-ready="number"]');
  await page.click('[data-pp-ready="description"]');
  await page.selectOption('[data-pp-new-kind]', 'pick');
  await page.fill('[data-pp-new-name]', 'Finish');
  await page.fill('[data-pp-new-choices]', 'Raw\nAnodised\nPainted');
  await page.click('[data-pp-add]');
  await shot('pprops-1-editor');
  await done();
  let f = await fields();
  ok(f.map((x) => x.name).join() === 'Part number,Description,Finish' && f[2].kind === 'pick', 'three fields: ' + f.map((x) => x.name).join(', '));
  ok((await options()).join('|') === '(none)|Raw|Anodised|Painted', 'Finish is a drop-down of the three and an empty choice: ' + (await options()).join('|'));

  console.log('== step 2: pick, undo, save and reopen');
  await finish().selectOption('Anodised'); await settle();
  ok((await fields())[2].value === 'Anodised', 'Anodised picked');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle();
  ok((await fields())[2].value === '' && (await finish().inputValue()) === '', 'one Undo clears it');
  await finish().selectOption('Anodised'); await settle();
  await page.locator('[data-pprops] input[data-pprop="Part number"]').fill('AB-1');
  await page.locator('[data-pprops] input[data-pprop="Part number"]').press('Tab'); await settle();
  await shot('pprops-2-panel');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await open(blank('Other'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 30000 });
  await built();
  await open(saved);
  f = await fields();
  ok(f.length === 3 && f[0].value === 'AB-1' && f[2].value === 'Anodised' && (await finish().inputValue()) === 'Anodised', 'saved, page reloaded, opened: fields and values are back');

  console.log('== step 3: Anodised taken out of the choices');
  await page.click('[data-pprops-edit]');
  const box = page.locator('[data-pp-field="Finish"] [data-pp-choices]');
  ok((await box.inputValue()) === 'Raw\nAnodised\nPainted', 'the editor shows the choices, one per line');
  await shot('pprops-3-editor-choices');
  await box.fill('Raw\nPainted'); await box.blur(); await settle();
  await done();
  ok((await options()).join('|') === '(none)|Raw|Painted|Anodised (no longer offered)' && (await finish().inputValue()) === 'Anodised', 'the value shows "Anodised (no longer offered)"');
  await shot('pprops-3-stale');
  await finish().selectOption('Painted'); await settle();
  ok((await fields())[2].value === 'Painted' && (await options()).join('|') === '(none)|Raw|Painted', 'Painted picked; Anodised cannot be picked again');

  console.log('== step 4: Save fields…, Load fields… in another part');
  await page.click('[data-pprops-edit]');
  await page.locator('[data-pp-field="Finish"] [data-pp-choices]').fill('Raw\nAnodised\nPainted');
  await page.locator('[data-pp-field="Finish"] [data-pp-choices]').blur(); await settle();
  await done();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pprops-save]')]);
  const tpl = fs.readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(tpl).cadcraft === 'part-property-fields' && !tpl.includes('AB-1'), `${dl.suggestedFilename()}: names and choices, no values`);
  await open(blank('Plate'));
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-pprops-load]')]);
  await chooser.setFiles({ name: 'fields.json', mimeType: 'application/json', buffer: Buffer.from(tpl) });
  await page.waitForSelector('[data-pprops-report]');
  f = await fields();
  ok(f.map((x) => x.name).join() === 'Part number,Description,Finish' && f.every((x) => x.value === '') && f[2].choices.join() === 'Raw,Anodised,Painted', 'the same three fields appear, empty');
  const empty = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));

  console.log('== step 5: a value that is not a choice');
  const bad = JSON.parse(saved); bad.props.fields[2].value = 'Blue';
  await pc((t) => { window.partcraft.openText(t, 'Blue.partcraft.json'); }, JSON.stringify(bad));
  await page.waitForSelector('dialog[open]');
  const said = await page.textContent('dialog[open]');
  await shot('pprops-5-refused');
  await page.click('dialog[open] button[data-key="cancel"]'); await settle();
  ok(/Finish cannot be "Blue": it is not one of its choices/.test(said) && (await fields())[2].value === '', 'a hand-edited file is refused in words; the open part stays');
  const script = await pc(async (t) => {
    const SC = await import('/assets/apps/partcraft/dev/script.js'), part = window.partcraft.P.readPart(JSON.parse(t));
    const text = SC.partToScript(part).text.replace('"value":"Anodised"', '"value":"Blue"');
    try { SC.scriptToPart(text); return 'opened'; } catch (e) { return e.message; }
  }, saved);
  ok(/Finish cannot be "Blue"/.test(script), 'a script that sets Blue is refused: ' + script);

  console.log('== step 6: two parts in an assembly');
  const one = (name, number, value) => { const p = P.readPart(JSON.parse(empty)); p.name = name; p.props.fields[0].value = number; p.props.fields[2].value = value; return p; };
  const asm = A.newAssembly('Frame');
  A.insertPart(asm, one('Bracket', 'AB-1', 'Anodised'));
  A.insertPart(asm, one('Plate', 'AB-2', 'Painted')).place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 60, 0, 0, 1];
  await open(A.toJSON(asm), 'Frame.partcraft-asm.json');
  const column = (i) => page.$$eval('table[data-bom] tbody tr', (trs, i) => trs.map((tr) => tr.children[i]?.textContent), i);
  ok((await column(2)).join() === 'AB-1,AB-2', 'the bill of materials shows the part numbers: ' + (await column(2)).join(', '));
  await page.click('[data-bom-columns]');
  const offered = await page.$$eval('dialog[open] [data-pprop-column]', (x) => x.map((e) => e.dataset.ppropColumn));
  ok(offered.includes('Finish'), 'Columns… offers Finish: ' + offered.join(', '));
  await page.locator('dialog[open] [data-pprop-column="Finish"] input').check();
  await page.click('dialog[open] button[data-key="ok"]'); await settle();
  ok((await column(8)).join() === 'Anodised,Painted', 'the column shows ' + (await column(8)).join(', '));
  await page.locator('[data-bom-csv]').scrollIntoViewIfNeeded();
  await shot('pprops-6-bom');
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]);
  const csv = fs.readFileSync(await d2.path(), 'utf8').split('\r\n');
  ok(csv[0].endsWith(',Finish') && /AB-1.*,Anodised$/.test(csv[1]) && /AB-2.*,Painted$/.test(csv[2]), 'the CSV has it: ' + csv.slice(0, 3).join(' / '));

  console.log('== step 6b: the parts list on the drawing sheet');
  await page.click('[data-asm-sheet]');
  await page.waitForSelector('[data-pl-columns]', { timeout: 30000 });
  await page.locator('[data-pl-columns]').click();
  await page.locator('dialog[open] [data-pprop-column="Finish"] input').check();
  await page.click('dialog[open] button[data-key="ok"]'); await settle(); await page.waitForTimeout(600);
  ok((await pc(() => window.partcraft.asm.drawing?.partsList?.props || [])).join() === 'Finish', 'kept with the drawing\'s parts list');
  const sheetText = await pc(() => document.body.innerHTML);
  ok(/>Anodised</.test(sheetText) && />Finish</.test(sheetText), 'the sheet draws the Finish column');
  await shot('pprops-7-sheet');
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click('[data-pl-csv]')]);
  const csv2 = fs.readFileSync(await d3.path(), 'utf8').split(/\r?\n/);
  ok(/Finish$/.test(csv2[0]) && /Anodised$/.test(csv2[1]) && /Painted$/.test(csv2[2]), 'its CSV has it: ' + csv2.slice(0, 3).join(' / '));

  console.log('== step 7: a part saved before');
  const old = fs.readFileSync(new URL('samples/sample-bracket.partcraft.json', DEV), 'utf8');
  const once = await pc((t) => window.partcraft.P.toJSON(window.partcraft.P.readPart(JSON.parse(t))), old);
  ok(once === P.toJSON(P.readPart(JSON.parse(old))) && !JSON.parse(once).props, 'a part without fields saves with no new key');
  const errors = h.problems.filter((x) => !/status of 429/.test(x));   // the server's rate limit on the app's background calls when many checks run from one host
  ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : '') + (h.problems.length > errors.length ? ` (${h.problems.length - errors.length} rate-limit message(s) set aside)` : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

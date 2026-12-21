#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-params.mjs — PartCraft's parameters in headless Chromium: the Parameters tab (keyboard tabs), variables added
 * in the table, a feature field linked by typing =thick (ƒ marker in its label), the parameter changed (forward), a
 * number typed into the driven field (backward), the "which parameter?" dialog for a field two parameters drive, one
 * undo step each, a sketch dimension linked from the Properties panel and from the sketch's own dimension box, a
 * design table imported, a row applied (one undo step) and exported; the rows saved in the part as configurations (save
 * current values, rename, delete + undo, reopen; 0.4 P18), the rollback bar stepped by [ ] End and its
 * buttons, a script saved and opened again, the Model theme; exact volumes throughout; no console errors.
 * 0.14 MW.127: where a size came from (runSources; alone with --sources-only): the Source column, the guess mark on the row and
 * on a field that rests on it, the Problems note and its click, one-step undo, "Does the source still hold?", Guesses only,
 * and the sources back after save + reload, a design table into a copy without them, and a script.
 * 0.14 MW.541: link, page and quote on a source and Precise mode (runPrecise; alone with --precise-only).
 * 0.14 MW.145: configuration rules (runRules; alone with --rules-only).
 *   node tools/partcraft-test/browser-params.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out tmp/shots/partcraft-params]
 * Uses the shared PartCraft test admin through browser-harness.mjs (never runs admin.php down).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, F, nearRel } = h;
  const vol = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
  const params = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params || null)));
  const varExpr = async (n) => (await params())?.vars.find((v) => v.name === n)?.expr;
  const depthSel = '[data-param-key="f2.depth"]';
  const tab = (t) => page.click(`#pc-tab-${t}`);
  const settle = () => page.waitForTimeout(120);

  console.log('\n== parameters: the tab, variables, a linked field');
  await pc(() => window.partcraft.exactReady());
  const bp = await (async () => {
    const S = await import(new URL('../../public_html/assets/apps/partcraft/dev/sketch.js', import.meta.url).href);
    const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
    const pt = P.newPart('Block');
    const b = F.blockSketch(100, 50);
    const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 20 });
    return { pt, dw: b.dw, dh: b.dh, S };
  })();
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(bp.pt));
  ok(nearRel(await vol(), 100000, 1e-9), 'a 100 × 50 × 20 block opens: 100000');
  await tab('params');
  const tabs = await page.evaluate(() => ({ sel: document.querySelector('#pc-tab-params').getAttribute('aria-selected'), props: document.querySelector('#pc-sec-props').hidden, params: document.querySelector('#pc-sec-params').hidden }));
  ok(tabs.sel === 'true' && tabs.props && !tabs.params, 'the Parameters tab shows its panel and hides Properties');
  await page.focus('#pc-tab-params'); await page.keyboard.press('ArrowLeft');
  ok(await page.evaluate(() => document.activeElement.id === 'pc-tab-props' && !document.querySelector('#pc-sec-props').hidden), 'arrow keys move between the tabs');
  await page.keyboard.press('ArrowRight');
  for (const [n, e] of [['thick', '20'], ['w', '100'], ['extra', '5']]) {
    await page.fill('[data-new-name]', n); await page.fill('[data-new-expr]', e); await page.press('[data-new-expr]', 'Enter'); await settle();
  }
  ok((await params())?.vars.map((v) => v.name + '=' + v.expr).join() === 'thick=20,w=100,extra=5', 'three variables added from the table (Enter)');
  const bad = await (async () => { await page.fill('[data-new-name]', 'sin'); await page.fill('[data-new-expr]', '3'); await page.press('[data-new-expr]', 'Enter'); await settle(); return h.statusText(); })();
  ok(/function, constant or unit/.test(bad) && (await params()).vars.length === 3, `a reserved name is refused with the reason ("${bad.trim()}")`);
  await page.fill('[data-new-name]', '');

  await page.click('.pc-tree [data-id="f2"]');
  await tab('props');
  await page.fill(depthSel, '=thick'); await page.press(depthSel, 'Enter');
  await built(); await settle();
  const linked = await page.evaluate((s) => { const i = document.querySelector('[data-param-key="f2.depth"]'); const lab = i.previousElementSibling; return { fx: !!lab.querySelector('.pc-fx'), title: lab.querySelector('.pc-fx')?.title, adj: lab.nextElementSibling === i, driven: i.classList.contains('is-driven') }; }, depthSel);
  ok((await params()).links.some((l) => l.target === 'f2.depth' && l.expr === 'thick'), 'typing =thick into Extrude1\'s depth links it');
  ok(linked.fx && /= thick/.test(linked.title) && linked.adj && linked.driven, 'the field shows ƒ in its label with the equation in the title; label + input stay neighbours');
  await shot('01-linked-field');
  await tab('params');
  await page.fill('[data-var="thick"] td:nth-child(2) input', '30'); await page.press('[data-var="thick"] td:nth-child(2) input', 'Enter');
  ok(nearRel(await vol(), 150000, 1e-9) && (await pc(() => window.partcraft.part.features[1].depth)) === 30, 'forward: thick = 30 rebuilds the block to 150000');
  await shot('02-panel');
  await tab('props');
  await page.fill(depthSel, '25'); await page.press(depthSel, 'Enter');
  ok(nearRel(await vol(), 125000, 1e-9) && (await varExpr('thick')) === '25', 'backward: 25 typed into the driven depth sets thick = 25 (125000)');

  console.log('\n== parameters: two drivers, the dialog, undo');
  await page.fill(depthSel, '=thick + extra'); await page.press(depthSel, 'Enter'); await built(); await settle();
  ok(nearRel(await vol(), 150000, 1e-9), 'depth = thick + extra = 30 (150000)');
  const steps0 = await pc(() => window.partcraft.hist.undoStack.length);
  await page.fill(depthSel, '40'); await page.press(depthSel, 'Enter');
  await page.waitForSelector('dialog.pc-dialog[open]');
  const dlg = await page.evaluate(() => ({ h: document.querySelector('dialog.pc-dialog h2').textContent, keys: [...document.querySelectorAll('dialog.pc-dialog button')].map((b) => b.dataset.key) }));
  ok(/Which parameter/.test(dlg.h) && dlg.keys.join() === 'cancel,thick,extra', `40 typed: an in-page dialog asks which parameter (${dlg.keys.slice(1).join(', ')})`);
  await shot('03-which-parameter');
  await page.click('dialog.pc-dialog button[data-key="extra"]');
  await page.waitForFunction(() => window.partcraft.part.params.vars.find((v) => v.name === 'extra').expr !== '5', null, { timeout: 5000 }).catch(() => {});
  ok(nearRel(await vol(), 200000, 1e-9) && (await varExpr('extra')) === '15' && (await varExpr('thick')) === '25', 'extra picked: extra = 15, thick stays 25 (200000)');
  ok((await pc(() => window.partcraft.hist.undoStack.length)) === steps0 + 1, 'that was one undo step');
  await page.click('.pc-gl'); await page.keyboard.press('Control+z');
  ok(nearRel(await vol(), 150000, 1e-9) && (await varExpr('extra')) === '5', 'Ctrl+Z: extra back to 5, the block back to 150000');
  await page.keyboard.press('Control+y');
  ok(nearRel(await vol(), 200000, 1e-9), 'Ctrl+Y: redone');

  console.log('\n== parameters: sketch dimensions');
  await page.click('.pc-tree [data-id="f2"]');
  const dimSel = `[data-param-key="f1.${bp.dw}"]`;
  await page.fill(dimSel, '=w'); await page.press(dimSel, 'Enter'); await built(); await settle();
  await tab('params');
  await page.fill('[data-var="w"] td:nth-child(2) input', '120'); await page.press('[data-var="w"] td:nth-child(2) input', 'Enter');
  ok(nearRel(await vol(), 120 * 50 * 40, 1e-9), 'a sketch dimension linked from the Properties panel (=w); w = 120 widens the block (240000)');
  await tab('props');
  await pc(() => window.partcraft.editSketch('f1'));
  await pc((id) => window.partcraft.editor.editDimension(id), bp.dh);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.fill('[data-dim-input]', '=w / 2'); await page.press('[data-dim-input]', 'Enter');
  await built(); await settle();
  ok((await params()).links.some((l) => l.target === `f1.${bp.dh}` && l.expr === 'w / 2'), 'in the sketch, "=w / 2" typed in the dimension box links that dimension');
  await shot('04-sketch-dimension');
  await pc(() => window.partcraft.exitSketch());
  ok(nearRel(await vol(), 120 * 60 * 40, 1e-9), 'the block is 120 × 60 × 40 = 288000');

  console.log('\n== parameters: design table');
  await tab('params');
  await page.setInputFiles('[data-table-file]', { name: 'sizes.csv', mimeType: 'text/csv', buffer: Buffer.from('name,thick,w\nshort,10,80\ntall,50,100\n') });
  await page.waitForSelector('[data-rows] [data-row="1"]');
  const rowNames = () => page.evaluate(() => [...document.querySelectorAll('[data-configs] [data-config-name]')].map((i) => i.value).join());
  ok((await rowNames()) === 'short,tall' && (await page.textContent('[data-rows]')).includes('thick 50, w 100'), 'a CSV design table lists its rows (configurations; the names in their own boxes)');
  const s1 = await pc(() => window.partcraft.hist.undoStack.length);
  await page.click('[data-rows] [data-row="1"] [data-config-apply]');
  ok(nearRel(await vol(), 100 * 50 * 65, 1e-9) && (await pc(() => window.partcraft.hist.undoStack.length)) === s1 + 1, 'Apply "tall": thick 50, w 100 → 100 × 50 × 65 = 325000, one undo step');
  await shot('05-design-table');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-table-export]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(/^name,thick,w\r\nshort,10,80\r\ntall,50,100\r\n$/.test(csv), 'Export CSV gives the table back');
  // 0.4 P18: the rows are configurations saved in the part
  const cfgs = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.configs || null)));
  let cf = await cfgs();
  ok(cf && cf.rows.map((r) => r.name).join() === 'short,tall' && cf.active === 'tall' && (await page.getAttribute('[data-config="tall"] [data-config-state]', 'data-config-state')) === 'active', 'the imported rows are configurations saved in the part; tall is marked active');
  await pc(() => window.partcraft.commit('thick', () => { window.partcraft.part.params.vars.find((v) => v.name === 'thick').expr = '30'; }));
  await built(); await settle();
  ok((await page.getAttribute('[data-config="tall"] [data-config-state]', 'data-config-state')) === 'changed', 'thick changed by hand: tall says "active, changed since"');
  await page.fill('[data-config-new]', 'mid'); await page.click('[data-config-save]'); await built(); await settle();
  cf = await cfgs();
  const extraNow = await pc(() => Number(window.partcraft.part.params.vars.find((v) => v.name === 'extra').expr));
  ok(cf.rows.length === 3 && cf.active === 'mid' && JSON.stringify(cf.rows[2].values) === JSON.stringify({ thick: 30, w: 100, extra: extraNow }), `Save current values as "mid": a third row with every driving parameter (${JSON.stringify(cf.rows[2]?.values)})`);
  await page.fill('[data-config-name="mid"]', 'middle'); await page.press('[data-config-name="mid"]', 'Enter'); await built(); await settle();
  cf = await cfgs();
  ok(cf.rows[2].name === 'middle' && cf.active === 'middle', 'typing a new name in its box renames it (still active)');
  await page.click('[data-config-delete="short"]'); await built(); await settle();
  ok((await cfgs()).rows.length === 2, 'Delete removes a configuration');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await cfgs()).rows.map((r) => r.name).join() === 'short,tall,middle', 'Ctrl+Z brings it back');
  await page.click('[data-config-apply="short"]'); await built();
  const pv = await pc(() => Object.fromEntries(window.partcraft.part.params.vars.map((v) => [v.name, v.expr])));
  ok(pv.thick === '10' && pv.w === '80' && (await cfgs()).active === 'short' && (await vol()) < 325000, `Apply short from the saved list: thick 10, w 80 (the part shrinks to ${(await vol()).toFixed(0)})`);
  const back = await pc(() => { const { P } = window.partcraft; return JSON.parse(JSON.stringify(P.readPart(P.toJSON(window.partcraft.part)).configs)); });
  ok(back && back.rows.map((r) => r.name).join() === 'short,tall,middle' && back.active === 'short', 'saved in the part file and read back: the three configurations, short active');
  await shot('05b-configurations');
  await page.click('[data-config-apply="tall"]'); await built();
  ok(nearRel(await vol(), 100 * 50 * 65, 1e-9), 'Apply tall again: 325000, as the next steps expect');

  console.log('\n== configurations that turn features off (0.6 LC.14)');
  const vol0 = () => pc(() => window.partcraft.regen?.stats?.volume || 0);   // nothing built = no stats
  await tab('props');
  await page.click('.pc-tree [data-id="f2"]');
  await page.click('.pc-actions button:has-text("Suppress")'); await built();
  ok((await pc(() => !!window.partcraft.part.features[1].suppressed)) && (await vol0()) === 0, 'Extrude1 suppressed from its Properties: nothing solid');
  await tab('params');
  await page.fill('[data-config-new]', 'sketch only'); await page.click('[data-config-save]');
  await page.click('dialog[open] button[data-key="anyway"]'); await built(); await settle();   // 0.16 MW.1123: a part with nothing solid asks first ("Save anyway")
  const so = (await cfgs()).rows.find((r) => r.name === 'sketch only');
  ok(so && JSON.stringify(so.off) === '["f2"]' && (await page.getAttribute('[data-config="sketch only"] [data-config-off]', 'data-config-off')) === 'Extrude1', 'Save current values records Extrude1 as turned off, and the row says so');
  const stepsF = await pc(() => window.partcraft.hist.undoStack.length);
  await page.click('[data-config-apply="tall"]'); await built();
  ok(!(await pc(() => !!window.partcraft.part.features[1].suppressed)) && nearRel(await vol(), 325000, 1e-9) && (await pc(() => window.partcraft.hist.undoStack.length)) === stepsF + 1, 'Apply tall (saved with everything on): Extrude1 back on, 325000, one undo step');
  await page.click('[data-config-apply="sketch only"]'); await built();
  ok((await pc(() => !!window.partcraft.part.features[1].suppressed)) && (await vol0()) === 0 && (await page.getAttribute('[data-config="sketch only"] [data-config-state]', 'data-config-state')) === 'active', 'Apply "sketch only": Extrude1 off again, the row active');
  ok((await pc(() => { const { P } = window.partcraft; return JSON.parse(P.toJSON(window.partcraft.part)).version; })) === 4, 'the part file is version 4 now');
  await shot('05c-configuration-features');
  await page.click('[data-config-apply="tall"]'); await built();
  await page.click('[data-config-delete="sketch only"]'); await built(); await settle();
  ok(nearRel(await vol(), 325000, 1e-9) && !(await cfgs()).rows.some((r) => r.off), 'tall again and the row deleted: 325000, nothing turned off, as the next steps expect');

  console.log('\n== rollback both ways');
  await page.click('.pc-gl');
  await page.keyboard.press('[');
  await built();
  const rolled = await pc(() => ({ rb: window.partcraft.part.rollback, st: window.partcraft.regen.results.get('f2')?.status, v: window.partcraft.regen.stats?.volume || 0 }));
  ok(rolled.rb === 1 && rolled.st === 'rolled' && rolled.v === 0, '[ rolls back one feature: Extrude1 is below the bar, nothing solid is built');
  await page.keyboard.press('[');
  ok((await pc(() => window.partcraft.part.rollback)) === 0, '[ again: nothing built');
  await page.keyboard.press(']');
  ok((await pc(() => window.partcraft.part.rollback)) === 1, '] rolls forward one');
  await page.keyboard.press('End');
  ok((await pc(() => window.partcraft.part.rollback)) === null && nearRel(await vol(), 325000, 1e-9), 'End rolls to the end: 325000 again');
  ok(await page.isDisabled('[data-roll="forward"]') && await page.isDisabled('[data-roll="end"]'), 'at the end, the forward buttons are off');
  await page.click('[data-roll="back"]');
  ok((await pc(() => window.partcraft.part.rollback)) === 1, 'the history\'s "Roll back one feature" button');
  await shot('06-rolled-back');
  await page.click('[data-roll="end"]');
  ok((await pc(() => window.partcraft.part.rollback)) === null, 'its "Roll to the end" button');

  console.log('\n== scripts from the panel');
  await tab('params');
  const [sd] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const script = fs.readFileSync(await sd.path(), 'utf8');
  ok(/^param thick = 50$/m.test(script) && /^  depth = thick \+ extra$/m.test(script) && /= w \/ 2/.test(script), 'Save as script writes the history with its parameters and equations');
  await page.setInputFiles('[data-script-file]', { name: 'edited.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script.replace('param thick = 50', 'param thick = 5')) });
  await page.waitForFunction(() => window.partcraft.part.params?.vars.find((v) => v.name === 'thick')?.expr === '5');
  ok(nearRel(await vol(), 100 * 50 * 20, 1e-9), 'Open script on an edited copy (thick = 5): the part opens built from the text (100 × 50 × 20)');

  console.log('\n== look');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'model'));
  await page.click('.pc-tree [data-id="f2"]');
  await tab('props');
  await shot('07-model-theme-field');
  await tab('params');
  await shot('08-model-theme-panel');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'paper'));
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

export async function runSources(h) {
  const { page, ok, pc, built, shot, F } = h;
  const settle = () => page.waitForTimeout(150);
  const tab = (t) => page.click(`#pc-tab-${t}`);
  const vars = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params?.vars || [])));
  const fromOf = async (n) => (await vars()).find((v) => v.name === n)?.from || null;
  const srcMap = async () => Object.fromEntries((await vars()).filter((v) => v.from).map((v) => [v.name, v.from.kind + '|' + (v.from.how || '')]));
  const depth = () => pc(() => window.partcraft.hist.undoStack.length);
  const row = (n) => page.locator(`[data-params] tr[data-var="${n}"]`);
  const guessEntry = () => pc(() => { const p = window.ccProblems.store.list().find((x) => x.code === 'param.guess'); return p ? { severity: p.severity, about: p.about.map((a) => a.id).join() } : null; });
  const entryText = async () => ((await page.locator('[data-problems-list] [data-problem="partcraft.params:guess"] .ccp-msg').count()) ? page.textContent('[data-problems-list] [data-problem="partcraft.params:guess"] .ccp-msg') : null);
  const add = async (n, e) => { await page.fill('[data-new-name]', n); await page.fill('[data-new-expr]', e); await page.press('[data-new-expr]', 'Enter'); await settle(); };

  console.log('\n== where a size came from: the table');
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const pt = P.newPart('Knob');
  const b = F.blockSketch(20, 20);
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 10 });
  await pc((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), JSON.stringify(pt));
  await built();
  await tab('params');
  await add('shaft', '6');
  await add('grip', '30');
  await page.selectOption('[data-source-kind="shaft"]', 'measured'); await settle();
  await page.fill('[data-source-how="shaft"]', 'caliper'); await page.press('[data-source-how="shaft"]', 'Tab'); await settle();
  await page.selectOption('[data-source-kind="grip"]', 'guess'); await built(); await settle();
  ok(JSON.stringify(await srcMap()) === '{"shaft":"measured|caliper","grip":"guess|"}', '1: shaft is Measured, caliper; grip is a Guess');
  ok((await row('grip').getAttribute('class')).includes('is-guess') && (await row('grip').locator('[data-guess-mark]').count()) === 1 && !(await row('shaft').getAttribute('class')).includes('is-guess') && (await row('shaft').locator('[data-guess-mark]').count()) === 0, '1: the grip row is tinted and marked, the shaft row is not');
  await shot('s1-table');

  console.log('\n== where a size came from: Problems');
  let e = await guessEntry();
  ok(e && e.severity === 'note' && e.about === 'grip', '2: one note about grip');
  await tab('props');
  await page.click('[data-problems-open]'); await page.waitForSelector('[data-problems-panel]:not([hidden])'); await settle();
  ok((await entryText()) === '1 size is still a guess: grip', `2: Problems says "${await entryText()}"`);
  await shot('s2-problems');
  await page.click('[data-problems-list] [data-problem="partcraft.params:guess"] [data-problem-show]'); await settle();
  ok(await pc(() => !document.querySelector('#pc-sec-params').hidden && !!document.querySelector('tr.is-shown[data-var="grip"]') && document.activeElement?.dataset.sourceKind === 'grip'), '2: clicking it opens Parameters on the grip row');
  ok(await pc(() => { const s = document.querySelector('[data-source-kind="grip"]'), r = s.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === s; }), '2: the row is in view, not under the Problems card');
  ok(await pc(() => window.scrollY === 0 && document.documentElement.scrollTop === 0 && document.body.scrollTop === 0 && document.querySelector('[data-problems-open]').getBoundingClientRect().top >= 0), '2: only the panel scrolled, the page and the app bar did not move');
  await shot('s2b-row-shown');
  await page.click('[data-problems-close]');
  await tab('props');
  await page.click('[data-problems-open]'); await settle();
  await page.click('[data-problems-list] [data-problem="partcraft.params:guess"] [data-problem-fix="show-grip"]'); await settle();
  ok(await pc(() => !document.querySelector('#pc-sec-params').hidden && !!document.querySelector('tr.is-shown[data-var="grip"]')), '2: its "Show grip" button does the same');
  await page.click('[data-problems-close]');

  console.log('\n== where a size came from: where it is used');
  await tab('props');
  await page.click('.pc-tree [data-id="f2"]');
  await page.fill('[data-param-key="f2.depth"]', '=grip'); await page.press('[data-param-key="f2.depth"]', 'Enter'); await built(); await settle();
  const mk = () => pc(() => { const i = document.querySelector('[data-param-key="f2.depth"]'); const m = i?.previousElementSibling?.querySelector('[data-guess-mark]'); return m ? { text: m.textContent, tip: m.getAttribute('title') || m.getAttribute('data-bs-title') || m.getAttribute('data-bs-original-title') || window.ccTooltips?.tipOf(m) } : null; });
  const m = await mk();
  ok(m && m.text === 'guess' && /grip is still a guess/.test(String(m.tip)), `3: Extrude1's depth field carries the mark (${JSON.stringify(m)})`);
  await shot('s3-field-mark');
  await tab('params');
  ok((await page.locator('[data-params] [data-links] li[data-target="f2.depth"] [data-guess-mark]').count()) === 1, '3: and so does its line in Equations');
  await add('half', 'grip / 2');
  ok((await row('half').locator('[data-guess-mark]').count()) === 1 && !(await row('half').getAttribute('class')).includes('is-guess'), '3: a parameter worked out from grip is marked in its expression cell');

  console.log('\n== where a size came from: measured at last, undo');
  const d0 = await depth();
  await page.selectOption('[data-source-kind="grip"]', 'measured'); await built(); await settle();
  ok((await guessEntry()) === null && (await page.locator('[data-params] [data-guess-mark]').count()) === 0 && (await depth()) === d0 + 1, '4: grip Measured: no mark, no Problems entry, one undo step');
  await tab('props'); await page.click('.pc-tree [data-id="f2"]'); await settle();
  ok((await mk()) === null, '4: the depth field has no mark either');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await fromOf('grip'))?.kind === 'guess' && (await guessEntry())?.about === 'grip' && (await mk()) !== null, '4: one Undo brings the guess, its mark and the entry back');

  console.log('\n== where a size came from: a changed value');
  await tab('params');
  const setShaft = async (v) => { const sel = '[data-params] tr[data-var="shaft"] td:nth-child(2) input'; await page.fill(sel, v); await page.press(sel, 'Enter'); await built(); await settle(); };
  ok((await page.locator('[data-source-ask]').count()) === 0, '5: nothing is asked yet');
  await setShaft('6.2');
  ok((await page.locator('[data-source-ask="shaft"]').count()) === 1 && /Does the source still hold\?/.test(await page.textContent('[data-source-ask="shaft"]')), '5: shaft changed: "Does the source still hold?"');
  await shot('s5-ask');
  await page.click('[data-source-keep="shaft"]'); await settle();
  ok((await page.locator('[data-source-ask]').count()) === 0 && (await fromOf('shaft'))?.how === 'caliper', '5: Keep leaves the source and closes the question');
  await setShaft('6.4');
  await page.click('[data-source-clear="shaft"]'); await built(); await settle();
  ok((await fromOf('shaft')) === null && (await page.locator('[data-source-ask]').count()) === 0, '5: Clear removes the source');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await fromOf('shaft'))?.how === 'caliper', '5: and Undo brings it back');
  await setShaft('6.5');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await page.locator('[data-source-ask]').count()) === 0, '5: undoing the value change takes the question away');
  const sg = '[data-params] tr[data-var="grip"] td:nth-child(2) input';
  await page.fill(sg, '31'); await page.press(sg, 'Enter'); await built(); await settle();
  ok((await page.locator('[data-source-ask]').count()) === 0, '5: a changed guess asks nothing');

  console.log('\n== where a size came from: Guesses only');
  await page.check('[data-guess-only]'); await settle();
  const names = () => page.evaluate(() => [...document.querySelectorAll('[data-params] tr[data-var]')].map((r) => r.dataset.var).join());
  ok((await names()) === 'grip', '6: Guesses only shows only grip');
  await shot('s6-guesses-only');
  await page.uncheck('[data-guess-only]'); await settle();
  ok((await names()) === 'shaft,grip,half', '6: unticked, the whole table is back');

  console.log('\n== where a size came from: carried with the part');
  const want = '{"shaft":"measured|caliper","grip":"guess|"}';
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const [save] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.keyboard.press('Control+s')]);
  const savedFile = save ? fs.readFileSync(await save.path(), 'utf8') : null;
  await h.open();
  // the shell offers the unsaved work it kept: closed here, the saved file is what is checked
  await page.waitForTimeout(800);
  await pc(() => { for (const d of document.querySelectorAll('dialog[data-autosave-dialog][open]')) d.close(); });
  await pc((t) => window.partcraft.openText(t, 'Knob.partcraft.json'), savedFile || saved); await built();
  ok(JSON.stringify(await srcMap()) === want, `7: saved (${savedFile ? 'Ctrl+S file' : 'file text'}), page reloaded, opened: the sources are back`);
  await tab('params');
  const [cd] = await Promise.all([page.waitForEvent('download'), page.click('[data-table-export]')]);
  const csv = fs.readFileSync(await cd.path(), 'utf8');
  ok(csv.split('\r\n')[0] === 'name,shaft,grip,shaft source,shaft source note,shaft source link,shaft source page,shaft source quote,grip source,grip source note,grip source link,grip source page,grip source quote', `7: Export CSV has the source columns (${csv.split('\r\n')[0]})`);
  const copy = JSON.parse(savedFile || saved);
  for (const v of copy.params.vars) delete v.from;
  await pc((t) => window.partcraft.openText(t, 'Copy.partcraft.json'), JSON.stringify(copy)); await built(); await tab('params'); await settle();
  ok(Object.keys(await srcMap()).length === 0, '7: a copy without sources');
  const d1 = await depth();
  await page.setInputFiles('[data-table-file]', { name: 'sizes.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.waitForSelector('[data-rows] [data-row="0"]'); await built(); await settle();
  ok(JSON.stringify(await srcMap()) === want && (await depth()) === d1 + 1, '7: Import CSV into it: the sources are back, in one step');
  const [sd] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const script = fs.readFileSync(await sd.path(), 'utf8');
  await pc((t) => window.partcraft.openText(t, 'Other.partcraft.json'), JSON.stringify(copy)); await built(); await tab('params'); await settle();
  await page.setInputFiles('[data-script-file]', { name: 'knob.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script) });
  await page.waitForFunction(() => window.partcraft.part.params?.vars.some((v) => v.from), null, { timeout: 8000 }).catch(() => {});
  await built(); await settle();
  ok(JSON.stringify(await srcMap()) === want, '7: Save as script, open the script: the sources are back');
  await tab('params');
  await page.selectOption('[data-source-kind="shaft"]', 'guess'); await built(); await settle();
  await page.click('[data-problems-open]'); await settle();
  ok((await entryText()) === '2 sizes are still guesses: shaft, grip' && (await page.locator('[data-problems-list] [data-problem-fix]').count()) === 2, `two guesses: "${await entryText()}", a Show button each`);
  await page.click('[data-problems-close]');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'model'));
  await shot('s8-model-theme');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'paper'));
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

// 0.14 MW.145: configuration rules (config-rules.js): refuse, set, off, conflict, configurations and the design table, rename
// and delete, save + reload and the script (alone with --rules-only)
export async function runRules(h) {
  const { page, ok, pc, built, shot, F } = h;
  const settle = () => page.waitForTimeout(200);
  const tab = (t) => page.click(`#pc-tab-${t}`);
  const part = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part)));
  const val = async (n) => (await part()).params.vars.find((v) => v.name === n)?.expr;
  const note = async () => ((await page.locator('[data-rules] [data-rule-note]').count()) ? page.textContent('[data-rules] [data-rule-note]') : '');
  const states = () => page.evaluate(() => [...document.querySelectorAll('[data-rule-list] [data-rule]')].map((r) => r.dataset.ruleState).join());
  const add = async (n, e) => { await page.fill('[data-new-name]', n); await page.fill('[data-new-expr]', e); await page.press('[data-new-expr]', 'Enter'); await settle(); };
  const type = async (n, v) => { const s = `[data-params] tr[data-var="${n}"] td:nth-child(3) input`; await page.fill(s, String(v)); await page.press(s, 'Enter'); await built(); await settle(); };
  const rule = async ({ when, then = 'refuse', target, value, message = '' }) => {
    await page.fill('[data-rule-when]', when);
    await page.selectOption('[data-rule-then]', then); await settle();
    if (target) await page.selectOption('[data-rule-target]', target);
    if (value !== undefined) await page.fill('[data-rule-value]', value);
    await page.fill('[data-rule-message]', message);
    await page.click('[data-rule-save]'); await built(); await settle();
  };
  const dropRules = async () => { while (await page.locator('[data-rule-delete]').count()) { await page.locator('[data-rule-delete]').first().click(); await built(); await settle(); } };
  const undo = async () => { await page.click('.pc-gl'); await page.keyboard.press('Control+z'); await built(); await settle(); };
  const why = 'Black is not made longer than 1000 mm';
  const when = 'finish == 2 and len > 1000';

  console.log('\n== rules: refuse');
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const pt = P.newPart('Shelf');
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(100, 60).sk });
  P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 10 });
  const s2 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(20, 20).sk });
  const holes = P.addFeature(pt, 'extrude', { sketch: s2.id, depth: 30, name: 'Holes' });
  await pc((t) => window.partcraft.openText(t, 'Shelf.partcraft.json'), JSON.stringify(pt)); await built();
  await tab('params');
  await add('len', '800');
  await add('finish', '1');
  const steps = await pc(() => window.partcraft.hist.undoStack.length);
  await rule({ when, message: why });
  ok((await part()).rules?.length === 1 && (await states()) === 'ok' && (await pc(() => window.partcraft.hist.undoStack.length)) === steps + 1, '1: a refusing rule is added in one step, state OK');
  await type('finish', 2);
  ok((await val('finish')) === '2', '1: finish 2 is accepted');
  await type('len', 1200);
  ok((await val('len')) === '800' && (await note()).includes(why) && (await h.statusText()).includes(why), `1: len 1200 is refused and len stays 800 ("${(await h.statusText()).trim()}")`);
  ok((await page.inputValue('[data-params] tr[data-var="len"] td:nth-child(3) input')) === '800', '1: the box shows 800 again');
  await shot('r1-refused');

  console.log('\n== rules: set');
  await page.click('[data-rule-edit="r1"]'); await settle();
  await page.selectOption('[data-rule-then]', 'set'); await settle();
  await page.selectOption('[data-rule-target]', 'len');
  await page.fill('[data-rule-value]', '1000');
  await page.click('[data-rule-save]'); await built(); await settle();
  ok((await part()).rules[0].then === 'set', '2: the rule now sets len to 1000');
  await type('len', 1200);
  ok((await val('len')) === '1000' && (await note()).includes('len set to 1000') && (await note()).includes(why), `2: 1200 typed gives 1000 and a line says why ("${await note()}")`);
  await shot('r2-set');
  await undo();
  ok((await val('len')) === '800', '2: one Undo restores 800');

  console.log('\n== rules: configurations and the design table');
  await dropRules();
  await rule({ when, message: why });
  await type('finish', 2);
  await page.fill('[data-config-new]', 'Short'); await page.click('[data-config-save]'); await built(); await settle();
  await type('finish', 1); await type('len', 1500);
  await page.fill('[data-config-new]', 'Long'); await page.click('[data-config-save]'); await built(); await settle();
  await page.uncheck('[data-rule-on="r1"]'); await built(); await settle();
  await type('finish', 2);
  await page.check('[data-rule-on="r1"]'); await built(); await settle();
  ok((await states()) === 'breached', '3: with 1500 and finish 2 the rule shows Breached now');
  await page.click('[data-config-update="Long"]'); await built(); await settle();
  let cfg = (await part()).configs;
  ok(cfg.rows.find((r) => r.name === 'Long').values.finish === 1 && (await h.statusText()).includes(why), '3: Update of Long with finish 2 is refused with the reason');
  await page.click('[data-config-apply="Short"]'); await built(); await settle();
  ok((await val('len')) === '800' && (await val('finish')) === '2', '3: Short applies');
  await page.setInputFiles('[data-table-file]', { name: 'sizes.csv', mimeType: 'text/csv', buffer: Buffer.from('name,len,finish\nA,900,1\nBad,1500,2\nC,700,2\n') });
  await page.waitForSelector('[data-config="Bad"]'); await built(); await settle();
  cfg = (await part()).configs;
  ok(cfg.rows.map((r) => r.name).join() === 'Short,Long,A,Bad,C' && (await page.locator('[data-config-breach]').count()) === 1 && (await page.textContent('[data-config-breach="Bad"]')).includes(why), '3: the table comes in; only Bad is marked, with the reason');
  ok((await page.getAttribute('[data-config-breach="Bad"]', 'title')) !== null || (await page.getAttribute('[data-config-breach="Bad"]', 'data-bs-original-title')) !== null, '3: the mark has a tooltip');
  await page.click('[data-config-apply="Bad"]'); await built(); await settle();
  ok((await val('len')) === '800' && (await note()).includes(why), '3: applying Bad is refused');
  await page.click('[data-rule-check]'); await settle();
  const report = await page.textContent('[data-rule-report]');
  ok(report.includes('Bad: ' + why) && !report.includes('Long:'), '3: Check all names Bad only');
  await shot('r3-configurations');

  console.log('\n== rules: turn a feature off');
  await dropRules();
  await type('finish', 1);
  await rule({ when: 'len > 1200', then: 'off', target: holes.id, message: 'Long shelves have no holes' });
  const off = async () => !!(await part()).features.find((f) => f.id === holes.id).suppressed;
  await type('len', 1300);
  ok((await off()) && (await note()).includes('Holes turned off'), '4: at 1300 the holes are off');
  await shot('r4-off');
  await type('len', 1000);
  ok(!(await off()), '4: at 1000 they are on again');

  console.log('\n== rules: conflict');
  await dropRules();
  await rule({ when: 'len > 1100', then: 'set', target: 'len', value: '900' });
  await rule({ when: 'len > 1100', then: 'set', target: 'len', value: '950' });
  ok((await states()) === 'conflict,conflict', '5: both rules show Conflict');
  await type('len', 1200);
  ok((await val('len')) === '1200' && (await note()).includes('conflict'), `5: neither is applied ("${await note()}")`);
  await shot('r5-conflict');

  console.log('\n== rules: helpers, completion, rename and delete');
  await dropRules();
  await type('len', 800);
  await page.click('[data-rule-helper="range"]'); await settle();
  await page.selectOption('[data-rule-helper-name]', 'len');
  await page.fill('[data-rule-helper-a]', '100'); await page.fill('[data-rule-helper-b]', '2000');
  await page.click('[data-rule-helper-put]'); await settle();
  ok((await page.inputValue('[data-rule-when]')) === 'len < 100 or len > 2000', 'Range… writes the condition');
  await page.fill('[data-rule-when]', '');
  await page.click('[data-rule-helper="oneof"]'); await settle();
  await page.selectOption('[data-rule-helper-name]', 'finish');
  await page.fill('[data-rule-helper-a]', '1, 2, 3');
  await page.click('[data-rule-helper-put]'); await settle();
  ok((await page.inputValue('[data-rule-when]')) === 'not (finish == 1 or finish == 2 or finish == 3)', 'One of… writes the condition');
  await page.fill('[data-rule-when]', '');
  await page.locator('[data-rule-when]').pressSequentially('fin');
  await page.waitForSelector('.pc-ac-item[data-name="finish"]', { timeout: 5000 });
  await page.keyboard.press('Tab');
  ok((await page.inputValue('[data-rule-when]')) === 'finish', 'names complete in the condition box');
  await rule({ when, message: why });
  await rule({ when: 'len > 1200', then: 'off', target: holes.id });
  const nameBox = '[data-params] tr[data-var="len"] td:nth-child(1) input';
  await page.fill(nameBox, 'length'); await page.press(nameBox, 'Enter'); await built(); await settle();
  let rules = (await part()).rules;
  ok(rules[0].when === 'finish == 2 and length > 1000' && rules[1].when === 'length > 1200', '6: renaming len to length: the rules follow');
  await page.click('[data-params] tr[data-var="finish"] button.btn-danger'); await built(); await settle();
  rules = (await part()).rules;
  ok(rules[0].on === false && (await states()) === 'broken,ok', '6: deleting finish: its rule shows Broken and is off');
  await shot('r6-broken');

  console.log('\n== rules: carried with the part');
  const want = JSON.stringify(rules);
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const [save] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.keyboard.press('Control+s')]);
  const file = save ? fs.readFileSync(await save.path(), 'utf8') : saved;
  await h.open();
  await page.waitForTimeout(800);
  await pc(() => { for (const d of document.querySelectorAll('dialog[data-autosave-dialog][open]')) d.close(); });
  await pc((t) => window.partcraft.openText(t, 'Shelf.partcraft.json'), file); await built(); await tab('params'); await settle();
  ok(JSON.stringify((await part()).rules) === want, `7: saved (${save ? 'Ctrl+S file' : 'file text'}), page reloaded, opened: rules kept`);
  const [sd] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const script = fs.readFileSync(await sd.path(), 'utf8');
  await pc((t) => window.partcraft.openText(t, 'Other.partcraft.json'), JSON.stringify(pt)); await built(); await tab('params'); await settle();
  await page.setInputFiles('[data-script-file]', { name: 'shelf.pcscript', mimeType: 'text/plain', buffer: Buffer.from(script) });
  await page.waitForFunction(() => window.partcraft.part.rules?.length, null, { timeout: 8000 }).catch(() => {});
  await built(); await settle();
  ok(JSON.stringify((await part()).rules) === want, '7: Save as script, open the script: rules kept');
  await tab('params');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'model'));
  await page.locator('[data-rules]').scrollIntoViewIfNeeded();
  await shot('r7-model-theme');
  await page.evaluate(() => document.documentElement.setAttribute('data-space', 'paper'));
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** 0.14 MW.541: link, page and quote on a source, and Precise mode (alone with --precise-only). */
export async function runPrecise(h) {
  const { page, ok, pc, built, shot, F } = h;
  const settle = () => page.waitForTimeout(150);
  const tab = (t) => page.click(`#pc-tab-${t}`);
  const vars = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.params?.vars || [])));
  const varOf = async (n) => (await vars()).find((v) => v.name === n);
  const add = async (n, e) => { await page.fill('[data-new-name]', n); await page.fill('[data-new-expr]', e); await page.press('[data-new-expr]', 'Enter'); await settle(); };
  const status = () => page.evaluate(() => document.querySelector('#pc-status, [data-status]')?.textContent || '');
  console.log('\n== source link, page and quote; Precise mode');
  const P = await import(new URL('../../public_html/assets/apps/partcraft/dev/part.js', import.meta.url).href);
  const pt = P.newPart('Shaft');
  const b = F.blockSketch(20, 20);
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 10 });
  await pc((t) => window.partcraft.openText(t, 'Shaft.partcraft.json'), JSON.stringify(pt));
  await built(); await tab('params');
  await add('shaft', '6'); await add('grip', '30');
  ok(await page.locator('[data-source-link="shaft"]').count() === 0, '1: no Link box while the parameter has no source');
  await page.selectOption('[data-source-kind="shaft"]', 'datasheet'); await settle();
  await page.fill('[data-source-link="shaft"]', 'https://example.com/ds.pdf?a=1&b=<2>'); await page.press('[data-source-link="shaft"]', 'Tab'); await settle();
  await page.fill('[data-source-page="shaft"]', '12'); await page.press('[data-source-page="shaft"]', 'Tab'); await settle();
  await page.fill('[data-source-quote="shaft"]', 'Shaft diameter 6,00 "h7"'); await page.press('[data-source-quote="shaft"]', 'Tab'); await settle();
  const f1 = (await varOf('shaft')).from;
  ok(f1.kind === 'datasheet' && f1.link === undefined && f1.page === '12', '1: page and quote entered; a link with < > in it is not kept');
  await page.fill('[data-source-link="shaft"]', 'https://example.com/ds.pdf'); await page.press('[data-source-link="shaft"]', 'Tab'); await settle();
  const a = page.locator('[data-source-open="shaft"]');
  const f2 = (await varOf('shaft')).from;
  ok(f2.link === 'https://example.com/ds.pdf' && f2.page === '12' && f2.quote === 'Shaft diameter 6,00 "h7"', '1: the three fields are in the part');
  ok(await a.getAttribute('target') === '_blank' && (await a.getAttribute('rel')).includes('noopener') && await a.getAttribute('href') === 'https://example.com/ds.pdf', '1: the link opens in a new tab (target _blank, noopener)');
  await page.fill('[data-source-link="shaft"]', 'javascript:alert(1)'); await page.press('[data-source-link="shaft"]', 'Tab'); await settle();
  ok(!(await varOf('shaft')).from.link && await page.locator('[data-source-open="shaft"]').count() === 0, '1: a javascript: link is not kept and gives no link');
  await page.fill('[data-source-link="shaft"]', 'https://example.com/ds.pdf'); await page.press('[data-source-link="shaft"]', 'Tab'); await settle();
  await page.selectOption('[data-source-kind="grip"]', 'guess'); await settle();
  ok(await page.locator('[data-source-link="grip"]').count() === 0, '1: no Link box on a guess');

  // 2: save, reload
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await h.open();
  await pc(() => { for (const d of document.querySelectorAll('dialog[data-autosave-dialog][open]')) d.close(); });
  await pc((t) => window.partcraft.openText(t, 'Shaft.partcraft.json'), saved); await built(); await tab('params'); await settle();
  const f3 = (await varOf('shaft')).from;
  ok(f3.link === 'https://example.com/ds.pdf' && f3.page === '12' && f3.quote === 'Shaft diameter 6,00 "h7"', '2: saved, page reloaded, opened: the three fields are back');
  ok(await page.inputValue('[data-source-quote="shaft"]') === 'Shaft diameter 6,00 "h7"', '2: and drawn in their boxes');

  // 3-5: Precise mode
  await shot('p1-source-fields');
  ok(await pc(() => window.ccProblems.store.list().filter((p) => p.code === 'param.unsourced').length) === 0, '3: Precise off: no unsourced entry');
  await page.check('[data-precise]'); await built(); await settle();
  ok((await pc(() => window.partcraft.part.params.precise)) === true, '3: Precise mode is on in the part');
  const ent = await pc(() => { const p = window.ccProblems.store.list().find((x) => x.code === 'param.unsourced'); return p ? { severity: p.severity, about: p.about.map((x) => x.id).join() } : null; });
  ok(ent && ent.about === 'grip' && ent.severity === 'warning', '3: Problems lists the unsourced parameter (grip)');
  await tab('props'); await page.click('[data-problems-open]'); await page.waitForSelector('[data-problems-panel]:not([hidden])'); await settle();
  ok(/no source: grip/.test(await page.textContent('[data-problems-list] [data-problem="partcraft.params:precise"] .ccp-msg')), '3: Problems says "1 size has no source: grip"');
  await page.click('[data-problems-list] [data-problem="partcraft.params:precise"] [data-problem-fix="show-grip"]'); await settle();
  await page.click('[data-problems-close]');
  ok(await pc(() => !document.querySelector('#pc-sec-params').hidden && !!document.querySelector('tr.is-shown[data-var="grip"]')), '3: clicking goes to its row');
  const g = '[data-params] tr[data-var="grip"] td:nth-child(2) input';
  await page.fill(g, '31'); await page.press(g, 'Enter'); await built(); await settle();
  const msg = await status();
  ok((await varOf('grip')).expr === '30' && /grip/.test(msg) && /source/i.test(msg), `4: changing grip is refused: "${msg.trim().slice(0, 120)}"`);
  const d = await pc(() => window.partcraft.hist.undoStack.length);
  await page.fill('[data-params] tr[data-var="grip"] td:nth-child(3) input', '32'); await page.press('[data-params] tr[data-var="grip"] td:nth-child(3) input', 'Enter'); await built(); await settle();
  ok((await varOf('grip')).expr === '30', '4: typing a value in the Value box is refused too');
  await page.selectOption('[data-source-kind="grip"]', 'drawing'); await settle();
  await page.fill(g, '31'); await page.press(g, 'Enter'); await built(); await settle();
  ok((await varOf('grip')).expr === '31', '4: with a source (Drawing) the value is accepted');
  await shot('p2-precise');
  // exports say so and go on
  await page.selectOption('[data-source-kind="grip"]', ''); await settle();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), pc(() => document.querySelector('[data-script-save]')?.click())]);
  ok(!!dl, '4: an export still goes on in Precise mode');
  await page.uncheck('[data-precise]'); await built(); await settle();
  ok(await pc(() => window.ccProblems.store.list().filter((p) => p.code === 'param.unsourced').length) === 0, '5: Precise off: no Problems line');
  await page.fill(g, '40'); await page.press(g, 'Enter'); await built(); await settle();
  ok((await varOf('grip')).expr === '40', '5: values change freely');
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** 0.15 MW.690: the picture parameter's rows beside the number rows (the whole feature: browser-picture-params.mjs). Alone with --pictures-only. */
export async function runPictures(h) {
  const { page, ok, pc, built } = h;
  console.log('\n== MW.690: picture parameter rows');
  const json = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), PR = await import('/assets/apps/partcraft/dev/params.js');
    const part = P.newPart('Pics');
    part.params = PR.emptyParams();
    PR.setVar(part.params, 'w', '10');
    part.picParams = [{ name: 'logo', items: [{ name: 'one', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>' }], chosen: 0 }];
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Pics.partcraft.json'), json); await built();
  await page.click('#pc-tab-params');
  ok(await page.locator('[data-var="w"]').count() === 1 && await page.locator('[data-pic="logo"]').count() === 1, 'the table lists the number and the picture parameter');
  await page.fill('[data-pic-new]', 'w'); await page.press('[data-pic-new]', 'Enter');
  ok(/already a parameter/.test(await h.statusText()), 'a picture parameter cannot take a number\'s name: ' + (await h.statusText()).trim());
  await page.fill('[data-var="w"] td:nth-child(2) input', 'logo'); await page.press('[data-var="w"] td:nth-child(2) input', 'Enter'); await page.waitForTimeout(150);
  ok(/picture parameter/.test(await h.statusText()) && (await pc(() => window.partcraft.part.params.vars[0].expr)) === '10', 'a formula naming it is refused');
  await page.click('[data-pic-delete="logo"]'); await built();
  ok(await page.locator('[data-pic="logo"]').count() === 0 && !(await pc(() => window.partcraft.part.picParams)), 'an unused one is deleted');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { state, out } = cliArgs();
  const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/shots/partcraft-params') });
  try { if (process.argv.includes('--pictures-only')) await runPictures(h); else if (process.argv.includes('--precise-only')) await runPrecise(h); else if (process.argv.includes('--rules-only')) await runRules(h); else { if (!process.argv.includes('--sources-only')) { await run(h); await runRules(h); } await runSources(h); await runPrecise(h); await runPictures(h); } } catch (e) { await h.failed(e); }
  await h.finish();
}

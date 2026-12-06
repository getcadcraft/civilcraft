#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-expect.mjs — MW.52 in /lab/partcraft: the Expectations block of the Parameters tab. A 100 x 40 x 10 box driven by
 * width; expectations added in the block (size x <= 120, volume between 39000, 41000, bodies = 1: all met); width 150 (size x and
 * volume fail in words, the part still builds, the failures appear in the shell's Problems list when it has one); undo (met again);
 * Save as script: three expect lines; Open script: the same three, the same ticks; the file edited by hand to
 * `expect size x <= width + 20`; a shelled box with 2 mm walls and wall >= 3 (exact kernel, skipped with PC_EXACT=0); mass with
 * no material is "not measured"; `expect colour = red` is refused with its line and nothing is replaced; the rollback bar says
 * "checked at the rollback bar"; no console errors.
 *   node tools/partcraft-test/browser-expect.mjs [--state file] [--out dir]      (PC_EXACT=0 for the mesh kernel only)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

const BOX = `pcscript 1
part "Box"
param width = 100
sketch Sketch1
  on top
  point p1 0, 0
  point p2 100, 0
  point p3 100, 40
  point p4 0, 40
  line l1 p1 p2
  line l2 p2 p3
  line l3 p3 p4
  line l4 p4 p1
  coincident p1 O
  horizontal l1
  horizontal l3
  vertical l2
  vertical l4
  distance l1 = width
  distance l2 40
extrude Extrude1
  sketch Sketch1
  depth 10
`;

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  const SC = await import(DEV + 'script.js');
  const settle = () => page.waitForTimeout(250);
  const exact = process.env.PC_EXACT !== '0';
  const TMP = fs.mkdtempSync('/tmp/pc-expect-b-');
  const openBox = async (text, name = 'Box.partcraft.json') => {
    await pc(([t, n]) => window.partcraft.openText(t, n), [JSON.stringify(SC.scriptToPart(text).part), name]);
    await built(); await settle();
  };
  const states = () => page.evaluate(() => [...document.querySelectorAll('[data-expect]')].map((r) => ({ id: r.dataset.expect, state: r.dataset.expectState, text: r.querySelector('[data-expect-text]').textContent })));
  const addOne = async (kind, op, v, v2) => {
    await page.selectOption('[data-expects] .pc-expect-new select:nth-of-type(1)', kind);
    await page.selectOption('[data-expects] .pc-expect-new select:nth-of-type(2)', op);
    await page.fill('[data-expect-new-value]', v);
    if (v2 !== undefined) await page.fill('[data-expect-new-value2]', v2);
    await page.click('[data-expect-add]'); await built(); await settle();
  };
  const setWidth = async (w) => { await page.fill('[data-var="width"] td:nth-child(2) input', String(w)); await page.keyboard.press('Tab'); await built(); await settle(); };
  const partExpects = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.expects || null)));

  console.log('\n== acceptance 1: a 100 x 40 x 10 box, three expectations');
  await openBox(BOX);
  await page.click('#pc-tab-params'); await settle();
  ok((await page.textContent('[data-expects] .pc-props-sub')) === 'Expectations', 'the Parameters tab has an Expectations block under the parameters');
  ok((await page.textContent('[data-expects]')).includes('No expectations yet.'), 'an empty list says so');
  await addOne('size x', '<=', '120');
  await addOne('volume', 'between', '39000', '41000');
  await addOne('bodies', '=', '1');
  let st = await states();
  ok(st.length === 3 && st.every((x) => x.state === 'ok'), `all three met: ${st.map((x) => x.state).join()}`);
  ok(st.every((x) => /✓/.test(x.text)), 'each shows a tick with the measured value');
  const ex = await partExpects();
  ok(ex && ex.length === 3 && ex[1].op === 'between' && ex[1].value2 === 41000, 'the part holds the three expectations');
  await shot('01-three-met');

  console.log('\n== acceptance 2: width = 150');
  await setWidth(150);
  st = await states();
  ok(st[0].state === 'fail' && /Expected size x <= 120, it is 150/.test(st[0].text), `size x fails in words: "${st[0].text}"`);
  ok(st[1].state === 'fail' && /60000/.test(st[1].text), `volume fails: "${st[1].text}"`);
  ok(st[2].state === 'ok', 'bodies still met');
  ok(await pc(() => [...window.partcraft.regen.results.values()].every((r) => r.status === 'ok') && Math.abs(window.partcraft.regen.stats.volume - 60000) < 1e-3), 'the part still builds (volume 60000)');
  const probs = () => page.evaluate(() => (window.ccProblems?.store?.list?.() || []).filter((p) => p.code === 'expect.failed').length);
  ok((await probs()) === 2, 'the two failed expectations are in the shell Problems list');
  await shot('02-failed');
  await page.click('.pc-gl'); await page.keyboard.press('Control+z'); await built(); await settle();
  st = await states();
  ok(await pc(() => window.partcraft.part.params.vars[0].expr) === '100' && st.every((x) => x.state === 'ok'), 'undo: width 100 and every expectation ticks again');
  ok((await probs()) === 0, 'after undo they are gone from the Problems list');
  await page.click('#pc-tab-params');

  console.log('\n== acceptance 3: Save as script, Open script, a hand edit');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const file = path.join(TMP, 'box.pcscript'); await dl.saveAs(file);
  let text = fs.readFileSync(file, 'utf8');
  ok((text.match(/^expect /gm) || []).length === 3 && /expect size x <= 120/.test(text) && /expect volume between 39000, 41000/.test(text) && /expect bodies = 1/.test(text), 'the script file has three expect lines');
  await pc(() => window.partcraft.newPart && window.partcraft.newPart());
  await openBox('part "Other"\n'.replace('part "Other"', 'pcscript 1\npart "Other"'), 'Other.partcraft.json').catch(() => {});
  await page.setInputFiles('[data-script-file]', file); await built(); await settle();
  await page.click('#pc-tab-params'); await settle();
  st = await states();
  ok(st.length === 3 && st.every((x) => x.state === 'ok'), 'Open script: the same three, the same ticks');
  const hand = text.replace('expect size x <= 120', 'expect size x <= width + 20');
  fs.writeFileSync(file, hand);
  await page.setInputFiles('[data-script-file]', file); await built(); await settle();
  await page.click('#pc-tab-params'); await settle();
  ok((await partExpects())[0].expr === 'width + 20', 'the hand-edited script opens with the expression');
  for (const w of [60, 100, 400]) { await setWidth(w); st = await states(); ok(st[0].state === 'ok', `size x <= width + 20 passes at width ${w}`); }
  await setWidth(100);

  console.log('\n== acceptance 5: mass with no material');
  await addOne('mass', '<=', '50');
  st = await states();
  const nm = st[st.length - 1];
  ok(nm.state === 'nm' && /not measured/.test(nm.text) && !/✓/.test(nm.text), `mass <= 50: "${nm.text}" (not a failure, not a tick)`);

  console.log('\n== edit and delete in the block');
  await page.selectOption('[data-expect="e1"] select:nth-of-type(2)', '>='); await built(); await settle();
  ok((await partExpects())[0].op === '>=', 'the comparison of a row can be changed');
  const stepsBefore = await pc(() => window.partcraft.hist.undoStack.length);
  await page.click('[data-expect-delete="e4"]'); await built(); await settle();
  ok((await partExpects()).length === 3 && (await pc(() => window.partcraft.hist.undoStack.length)) === stepsBefore + 1, 'delete removes the row in one undo step');
  await page.fill('[data-expect-new-value]', 'nosuchname');
  await page.click('[data-expect-add]'); await settle();
  ok((await partExpects()).length === 3 && /nosuchname|unknown|no value/i.test(await h.statusText()), `a bad expression is refused with a reason ("${(await h.statusText()).trim()}")`);

  console.log('\n== rollback bar');
  await pc(() => window.partcraft.part.rollback !== undefined);
  await page.click('.pc-gl'); await page.keyboard.press('['); await built(); await settle(); await page.click('#pc-tab-params'); await settle();
  ok(await page.locator('[data-expect-bar]').count() === 1 && /rollback bar/.test(await page.textContent('[data-expect-bar]')), 'with the bar above the end the list says it is checked at the rollback bar');
  await page.click('.pc-gl'); await page.keyboard.press('End'); await built(); await settle();

  console.log('\n== acceptance 6: expect colour = red');
  await page.click('#pc-tab-params');
  const before = await pc(() => JSON.stringify(window.partcraft.part));
  fs.writeFileSync(file, BOX + '\nexpect colour = red\n');
  await page.setInputFiles('[data-script-file]', file); await settle();
  const msg = await page.evaluate(() => document.querySelector('dialog.pc-dialog[open]')?.textContent || '');
  ok(/line \d+/i.test(msg) && /colour/.test(msg), `an error with its line number: "${msg.trim().slice(0, 120)}"`);
  await page.evaluate(() => document.querySelector('dialog.pc-dialog[open] button')?.click());
  ok((await pc(() => JSON.stringify(window.partcraft.part))) === before, 'nothing was replaced');

  console.log('\n== acceptance 4: a shelled box with 2 mm walls');
  if (!exact) console.log('  (skipped: PC_EXACT=0, the mesh kernel has no shell)');
  else {
    const shelled = BOX.replace('depth 10', 'depth 30') + '\nshell Shell1\n  faces json [{"name":"f2.end"}]\n  t 2\nexpect wall >= 3\nexpect wall >= 1.2\n';
    await openBox(shelled, 'Shelled.partcraft.json');
    await page.click('#pc-tab-params'); await settle();
    st = await states();
    ok(st.length === 2 && st[0].state === 'fail' && /Expected wall >= 3, it is 2/.test(st[0].text), `wall >= 3 on 2 mm walls: "${st[0] && st[0].text}"`);
    ok(st[1].state === 'ok', 'wall >= 1.2 holds');
    await shot('03-wall');
  }
  ok(!h.problems.length, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  fs.rmSync(TMP, { recursive: true, force: true });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { state, out } = cliArgs();
  const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/shots/partcraft-expect') });
  try { await run(h); } catch (e) { await h.failed(e); }
  await h.finish();
}

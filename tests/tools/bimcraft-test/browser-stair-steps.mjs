#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.601: riser numbers in sections and elevations and a tag on one tread, in the real /lab/bimcraft page.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw601 --lab --timeout 900 --with tools/cadcraft-test -- tools/bimcraft-test/browser-stair-steps.mjs */
// gpu-with: tools/bimcraft-test/ifc-fixture.mjs
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
fs.mkdirSync('tmp', { recursive: true });
const T = await start('mw601', 'mw601', { viewport: { width: 1600, height: 1300 } });
const { page, ok, shot } = T;
page.setDefaultTimeout(90000); page.setDefaultNavigationTimeout(90000);
const R = 177.8, G = 254, X0 = 1000, Y0 = 2500;
const all = (n) => Array.from({ length: n }, (_, i) => String(i + 1)).join(' ');
const near = (a, b, e = 3) => Math.abs(a - b) <= e;
const vm = () => page.evaluate(() => window.bimcraftElevMarks.marks());
const vseen = () => page.evaluate(() => window.bimcraftElevMarks.seen().filter((e) => e.of === 'step'));
const texts = async () => (await vm()).filter((m) => m.of === 'step').sort((a, b) => a.step - b.step).map((m) => m.text);
const planMarks = () => page.evaluate(() => window.bimcraftAnnos.marks().filter((m) => m.of === 'step').map((m) => m.text));
const hintText = () => page.evaluate(() => document.querySelector('[data-ev-hint]')?.textContent || '');
const evTool = async (n) => { await page.click('[data-ev-tool="' + n + '"]'); await page.waitForTimeout(400); };
const evAt = (x, y) => page.evaluate(([x, y]) => { const s = document.querySelector('[data-ev-svg]'), p = new DOMPoint(x, -y).matrixTransform(s.getScreenCTM()); return [p.x, p.y]; }, [x, y]);
const evClick = async (x, y) => { await page.evaluate(() => document.querySelector('.bc-ev-stage').scrollIntoView({ block: 'nearest' })); const [a, b] = await evAt(x, y); await page.mouse.click(a, b); await page.waitForTimeout(300); await T.settled(); await page.waitForTimeout(500); };
const clickStep = async (k) => { const e = (await vseen()).find((s) => s.step === k); await evClick((e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2); };
const open = async (key) => { await page.evaluate((k) => window.bimcraftElevEdit.open(k), key); await page.waitForSelector('[data-ev-tool="vrisers"]'); await page.waitForTimeout(1500); };
const shut = async () => { await page.click('[data-ev-close]'); await page.waitForTimeout(400); };
const undo = async (redo) => { await page.keyboard.press(redo ? 'Control+y' : 'Control+z'); await page.waitForTimeout(400); await T.settled(); await page.waitForTimeout(700); };
const number = async (choice) => { await evTool('vrisers'); await page.selectOption('[data-evm-every]', choice); await clickStep(3); };
const appUrl = (file) => page.evaluate((f) => { const names = [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href).concat(performance.getEntriesByType('resource').map((e) => e.name)); return new URL(f, names.find((n) => /\/assets\/apps\/bimcraft\/[^/]+\/[^/]+\.js/.test(n))).href; }, file);
const stairOp = async (kind, arg) => {
  const u = await appUrl('res-stair.js');
  await page.evaluate(async ([u, kind, arg]) => {
    const RS = await import(u), S = window.bimcraftPlan.state, A = window.bimcraftRes.api, lv = S.data.levels.find((l) => l.id === S.level);
    const op = kind === 'place' ? RS.placeStair({ level: lv.guid, ...arg }) : kind === 'change' ? RS.changeStair(arg.guid, arg.ch) : RS.removeStairs([arg.guid]);
    A.commit(op, { label: 'Stair', verb: 'Changed' });
  }, [u, kind, arg]);
  await T.settled(); await page.waitForTimeout(800);
};
try {
  await T.newPlan();
  await page.evaluate(() => localStorage.setItem('bimcraft.model.units', 'ftin'));
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(800);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.6; pv.render(); });
  await T.tool('wall');   // three sides of a room: the south side stays open, so the south elevation sees the stair
  for (const [x, y] of [[0, 0], [0, 4000], [7000, 4000], [7000, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await stairOp('place', { kind: 'straight', start: [X0, Y0], angle: 0, width: 1000, riserMax: R, tread: G, railings: 'both', top: 'rise', rise: 16 * R, well: false });
  const res = await appUrl('res-sheets.js');
  await page.evaluate(async (u) => { const RS = await import(u), S = window.bimcraftPlan.state, lv = S.data.levels.find((l) => l.id === S.level); window.bimcraftRes.api.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, 1000], b: [8000, 1000] }), { label: 'Section A', verb: 'Placed' }); }, res);
  await T.settled();
  await page.waitForSelector('[data-pb-section]', { state: 'attached' });
  const sec = await page.evaluate(() => 'section:' + document.querySelector('[data-pb-section]').dataset.pbSection);

  console.log('== 1. section: Number risers, every riser');
  await open(sec);
  let S = await vseen();
  ok(S.length === 16, 'the section sees the 16 steps of the stair', S.length);
  const guid = S[0]?.guid;
  await number('all');
  ok((await texts()).join(' ') === all(16), '1 to 16', (await texts()).join(' '));
  let M = (await vm()).sort((a, b) => a.step - b.step);
  ok(M.every((m, i) => near(m.to[0], X0 + i * G) && near(m.to[1], (i + 0.5) * R) && m.box[2] < m.to[0] && m.box[0] > m.to[0] - 500), 'each number stands beside its own riser, on the clear side', M.slice(0, 3).map((m) => [m.to, m.box]));
  ok((await page.$$('[data-ev-vmark-step]')).length === 16, 'and is drawn');
  await shot('1-section-all');
  await undo(false); ok((await vm()).length === 0, 'one Undo takes all 16 away', (await vm()).length);
  await undo(true); ok((await vm()).length === 16, 'Redo brings them back', (await vm()).length);

  console.log('== 2. every fifth, first and last');
  await number('fifth');
  ok((await texts()).join(' ') === '5 10 15', 'every fifth: 5, 10, 15', await texts());
  await shot('2-section-fifth');
  await undo(false); ok((await texts()).join(' ') === all(16), 'one Undo: 1 to 16 again');
  await number('ends');
  ok((await texts()).join(' ') === '1 16', 'first and last: 1 and 16', await texts());
  await number('fifth');
  ok((await texts()).join(' ') === '5 10 15', 'back to every fifth', await texts());

  console.log('== 3. Tag tread on step 7, with going and rise');
  await evTool('vtread');
  ok(await page.evaluate(() => !!document.querySelector('[data-evm-going]')?.checked && !!document.querySelector('[data-evm-rise]')?.checked), 'the row under the bar has the two ticks');
  await clickStep(7);
  M = await vm();
  const tag = M.find((m) => m.step === 7);
  ok(tag && tag.text === '7, 10", 7"' && tag.leader, 'step 7 reads number, going, rise, on a leader', tag);
  await shot('3-section-tag');

  console.log('== 4. the same on a plan');
  await shut();
  await T.tool('tagTread');
  await T.planClick(X0 + 6.5 * G, Y0); await T.settled(); await page.waitForTimeout(600);
  ok((await planMarks()).join('|') === '7, 10", 7"', 'Tag tread on the plan: step 7 with going and rise', await planMarks());
  await shot('4-plan-tag');
  await undo(false); ok((await planMarks()).length === 0, 'one Undo takes the plan tag away');
  await undo(true); ok((await planMarks()).length === 1, 'Redo brings it back');
  await page.evaluate(() => document.querySelector('[data-mtool="select"]')?.click()); await page.waitForTimeout(300);

  console.log('== 5. elevation: every riser');
  await open('elevation:south');
  ok((await vm()).length === 0, 'the elevation has none of the section\'s marks');
  await number('all');
  ok((await texts()).join(' ') === all(16), '1 to 16 in the elevation', (await texts()).join(' '));
  await shot('5-elevation-all');
  await shut();

  console.log('== 6. the sheet, PDF and DXF');
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]').click());
  await page.waitForSelector('[data-sh-dialog]');
  await page.click('[data-sh-dialog] [data-sh-add="' + sec + '"]'); await page.waitForTimeout(2000);
  const stage = () => page.$$eval('[data-sh-dialog] [data-sh-stage] > svg:first-child text', (n) => n.map((x) => x.textContent));
  let st = await stage();
  const tagText = '7, 10", 7"', want = ['5', '10', '15', tagText];
  ok(want.every((s) => st.includes(s)), 'the section on the sheet carries 5, 10, 15 and the tag', st.slice(0, 60));
  await shot('6-sheet');
  const pdfP = page.waitForEvent('download', { timeout: 90000 });
  await page.click('[data-sh-dialog] [data-sh-pdf]');
  await (await pdfP).saveAs('tmp/mw601-sheet.pdf');
  const pdf = fs.readFileSync('tmp/mw601-sheet.pdf', 'latin1');
  const inPdf = want.map((s) => [s, pdf.includes('(' + s.replace(/[\\()]/g, '\\$&') + ')')]);
  ok(pdf.startsWith('%PDF') && inPdf.every((x) => x[1]), 'the PDF of the sheet holds them', inPdf);
  await page.click('[data-sh-dialog] [data-sh-save]'); await page.waitForSelector('[data-sh-dialog]', { state: 'detached' }); await T.settled();
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-shcad]', { state: 'visible' });
  await page.click('[data-res-shcad]'); await page.waitForSelector('[data-cad-format]');
  const dxfVal = await page.evaluate(() => [...document.querySelectorAll('[data-cad-format] option')].find((o) => /dxf/i.test(o.value + o.textContent))?.value);
  if (dxfVal) await page.selectOption('[data-cad-format]', dxfVal);
  const dxfP = page.waitForEvent('download', { timeout: 120000 });
  await page.click('[data-cad-save]');
  await (await dxfP).saveAs('tmp/mw601.dxf');
  const dxf = fs.readFileSync('tmp/mw601.dxf', 'latin1');
  const asText = (x) => (dxf.match(new RegExp('\\n\\s*1\\r?\\n' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\r?\\n)', 'g')) || []).length;
  ok(want.every((s) => asText(s) >= 1), 'the DXF of the drawing set holds them as text', want.map((s) => [s, asText(s)]));
  await page.evaluate(() => document.querySelector('[data-res-sheets-dlg]')?.close());

  console.log('== 7. the stair changes to 18 risers');
  await stairOp('change', { guid, ch: { rise: 18 * R } });
  await open(sec);
  M = await vm();
  const t18 = M.find((m) => m.step === 7);
  ok((await vseen()).length === 18 && t18?.text === tagText && near(t18.to[0], X0 + 6 * G), 'the tag is still on step 7', t18);
  ok((await texts()).join('|') === ['5', tagText, '10', '15'].join('|'), 'and the numbers on their steps', await texts());
  await number('all');
  ok((await vm()).length === 18 && (await texts()).filter((s) => s !== tagText).join(' ') === all(18).split(' ').filter((s) => s !== '7').join(' '), 'Number risers again adds the new ones, leaving the tag', await texts());
  await undo(false); ok((await vm()).length === 4, 'one Undo');
  await shot('7-eighteen');
  await shut();

  console.log('== 8. save and reopen');
  const snapshot = () => page.evaluate(() => JSON.stringify(window.bimcraftElevMarks.marks().map((m) => [m.step, m.text, m.offset, m.shape, m.leader]).sort((a, b) => a[0] - b[0])));
  await open(sec); const before = await snapshot(); await shut();
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  await (await dl).saveAs('tmp/mw601-saved.ifc');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', 'tmp/mw601-saved.ifc');
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 3, null, { timeout: 120000 });
  await T.settled(); await page.waitForTimeout(1000);
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(800);
  ok((await planMarks()).join('|') === tagText, 'the plan tag is back', await planMarks());
  await open(sec);
  ok((await snapshot()) === before, 'and the section\'s marks as they were', [before, await snapshot()]);
  await shut();

  console.log('== 9. delete the stair');
  await stairOp('remove', { guid });
  ok((await planMarks()).join('|') === '?', 'plan: the tag reads ?', await planMarks());
  await shot('9-plan-gone');
  await open(sec);
  ok((await texts()).join(' ') === '? ? ? ?', 'section: every mark of the stair reads ?', await texts());
  await shot('9-section-gone');
  await shut();
  await undo(false);
  ok((await planMarks()).join('|') === tagText, 'one Undo brings the stair and the words back', await planMarks());
} catch (e) { ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 600)); await shot('error').catch(() => {}); }
console.log('   429 console lines are set aside by the harness');
await T.finish();

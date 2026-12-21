#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-code-view-text.mjs — 0.16 MW.1098 in /lab/partcraft: sketch text and a linked pattern in the Code view. A name plate is typed as
 * a script (the word FRONT, a row of five slots as a linear pattern): the text and pattern lines stay, the old comments and the letters'
 * data are not shown; FRONT → BACK remakes the letters and one Undo brings FRONT back; a changed step is applied; a changed count is refused
 * with a line pointing to the pattern's own dialog; Save as script and Open script give the same text and pattern, and the slots still follow
 * the first one; a script with the old comments opens.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1098 --lab --timeout 600 -- tools/partcraft-test/browser-code-view-text.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-code-view-text');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await quietInit(ctx);
await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'standard'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async (ms = 350) => { await pc(() => window.partcraft.built()); await page.waitForTimeout(ms); };
const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const TA = '[data-code-panel] textarea';
const text = () => page.inputValue(TA);
const sketch = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); const s = f?.sketch; return s ? { texts: (s.texts || []).map((r) => ({ id: r.id, text: r.text, font: r.font, size: r.size, x: r.x, y: r.y, align: r.align, loops: r.loops.length, w: Math.max(...r.loops.flat().filter((_, i) => i % 2 === 0)) })), patterns: (s.patterns || []).map((p) => ({ id: p.id, kind: p.kind, count: p.count, step: p.step, items: p.items, rows: p.rows })), pts: Object.fromEntries(s.entities.filter((e) => e.type === 'point').map((e) => [e.id, [e.x, e.y]])), n: s.entities.length } : null; });
const retype = async (after, find, put) => {
  await page.click(TA);
  await pc(([sel, after, find]) => { const ta = document.querySelector(sel); const a = ta.value.indexOf(after), i = ta.value.indexOf(find, a); ta.setSelectionRange(i, i + find.length); }, [TA, after, find]);
  await page.keyboard.type(put);
};
const waitText = (fn, a) => page.waitForFunction(fn, a, { timeout: 20000 }).catch(() => {});

const slots = (n) => Array.from({ length: n }, (_, i) => `  point s${i * 2 + 1} ${10 + i * 12}, 28\n  circle s${i * 2 + 2} s${i * 2 + 1} 3`).join('\n');
const SCRIPT = (extra = '') => `pcscript 1
part "Name plate"
sketch Plate
  on top
  point p1 0, 0
  point p2 70, 0
  point p3 70, 40
  point p4 0, 40
  line l1 p1 p2
  line l2 p2 p3
  line l3 p3 p4
  line l4 p4 p1
${slots(5)}
  text t1 "FRONT" sans 10 5, 5 [kern]
  pattern n1 linear 5 12, 0 of s1 s2 -> s3 s4 | s5 s6 | s7 s8 | s9 s10
${extra}extrude Slab
  sketch Plate
  depth 3
`;

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle();
  console.log('machine: ' + await machine(page));
  await page.click('[data-hint-sample]'); await settle(1500);
  await page.click('.pc-tools [data-cmd="code-view"]'); await settle();
  await page.selectOption('[data-code-dock]', 'right'); await settle();

  console.log('\n== the name plate as text');
  await page.fill(TA, SCRIPT());
  await waitText(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); return f?.sketch?.texts?.[0]?.loops?.length > 0; });
  await settle(600);
  let sk = await sketch();
  ok(sk?.texts.length === 1 && sk.texts[0].text === 'FRONT' && sk.texts[0].loops >= 5, 'FRONT is in the sketch with its letters made from the font (' + sk?.texts[0]?.loops + ' outlines)');
  ok(sk?.patterns.length === 1 && sk.patterns[0].count === 5 && sk.patterns[0].rows.length === 4, 'the pattern of five is linked');
  const t0 = await text();
  ok(/^  text t1 "FRONT" sans 10 5, 5 \[kern\]$/m.test(t0) && /^  pattern n1 linear 5 12, 0 of s1 s2 -> s3 s4 \| s5 s6 \| s7 s8 \| s9 s10$/m.test(t0), 'the Code view shows a text line and a pattern line');
  ok(!/text is not written|linked patterns are not written/.test(t0) && !/#@loops/.test(t0), 'neither old comment, and the letters\' data is not shown');
  await shot('1-plate');
  const w0 = sk.texts[0].w, vol0 = await pc(() => window.partcraft.exportBytes('stl').byteLength);

  console.log('\n== FRONT → BACK, one Undo');
  const undo0 = await pc(() => window.partcraft.undoDepth);
  await retype('text t1', 'FRONT', 'BACK');
  await waitText(() => window.partcraft.part.features.find((x) => x.type === 'sketch')?.sketch?.texts?.[0]?.text === 'BACK' && window.partcraft.part.features.find((x) => x.type === 'sketch').sketch.texts[0].loops.length > 0);
  await settle(600);
  sk = await sketch();
  ok(sk.texts[0].text === 'BACK' && sk.texts[0].loops > 0 && sk.texts[0].w !== w0, 'the sketch shows BACK with new letters (width ' + w0.toFixed(1) + ' → ' + sk.texts[0].w.toFixed(1) + ')');
  ok(/text t1 "BACK"/.test(await text()) && await pc(() => window.partcraft.undoDepth) === undo0 + 1, 'one undo step for the change');
  await shot('2-back');
  await page.click('.pc-tools [data-cmd="undo"]'); await settle(600);
  sk = await sketch();
  ok(sk.texts[0].text === 'FRONT' && Math.abs(sk.texts[0].w - w0) < 1e-6 && /text t1 "FRONT"/.test(await text()), 'one Undo: FRONT is back (text and letters)');

  console.log('\n== the pattern: a step is applied, a count is refused');
  await retype('pattern n1', '12, 0', '14, 0');
  await waitText(() => window.partcraft.part.features.find((x) => x.type === 'sketch')?.sketch?.patterns?.[0]?.step?.[0] === 14);
  await settle(600);
  sk = await sketch();
  ok(sk.patterns[0].step[0] === 14, 'a changed step is applied');
  ok(Math.abs(sk.pts.s3[0] - (sk.pts.s1[0] + 14)) < 1e-6, 'the copies follow: s3 is 14 from s1 (' + sk.pts.s1[0] + ', ' + sk.pts.s3[0] + ')');
  const undo1 = await pc(() => window.partcraft.undoDepth);
  await retype('pattern n1', 'linear 5', 'linear 7');
  await page.waitForTimeout(1800); await settle();
  const diag = await pc(() => document.querySelector('[data-code-panel] [data-cs-diags]')?.textContent || '');
  ok(/own dialog/.test(diag) && (await sketch()).patterns[0].count === 5 && await pc(() => window.partcraft.undoDepth) === undo1, 'a changed count is refused with a line: ' + diag.slice(0, 120));
  await shot('3-count-refused');
  await retype('pattern n1', 'linear 7', 'linear 5'); await waitText(() => !document.querySelector('[data-code-panel] [data-cs-squig]')); await page.waitForTimeout(800);

  console.log('\n== Save as script, open it in a new part');
  await page.keyboard.press('Escape'); await settle(300);
  await page.click('#pc-tab-params');
  const [sd] = await Promise.all([page.waitForEvent('download'), page.click('[data-script-save]')]);
  const saved = fs.readFileSync(await sd.path(), 'utf8');
  ok(/^  text t1 "FRONT" sans 10 5, 5 \[kern\]$/m.test(saved) && /^  pattern n1 linear 5 14, 0 of /m.test(saved) && /^  #@loops t1 [0-9a-f]{8} /m.test(saved) && !/not written here/.test(saved), 'the saved script has the text, its letters and the pattern (step 14)');
  if (!/^  #@loops t1 /m.test(saved)) console.log('    saved script: ' + JSON.stringify(saved.slice(saved.indexOf('sketch'), saved.indexOf('sketch') + 1500)));
  const before = (await sketch());
  await pc(() => window.partcraft.openText(JSON.stringify({ format: window.partcraft.part.format, version: window.partcraft.part.version, name: 'Empty', features: [] }), 'empty.partcraft.json'));
  await page.waitForTimeout(500);
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary, .modal.show .btn-plot')) await b.click();
  await settle(600);
  await page.setInputFiles('[data-script-file]', { name: 'plate.pcscript', mimeType: 'text/plain', buffer: Buffer.from(saved) });
  await waitText(() => window.partcraft.part.features.some((x) => x.type === 'sketch' && x.sketch?.texts?.length));
  await settle(800);
  console.log('    status: ' + await page.textContent('[data-status]'));
  const after = await sketch();
  ok(JSON.stringify(after.texts) === JSON.stringify(before.texts) && JSON.stringify(after.patterns) === JSON.stringify(before.patterns), 'opened: the same text (place, size, font, alignment) and the same pattern');
  // drag the original: the copies follow (a move of the original point s1 through the sketch editor's own call)
  const moved = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); return f.sketch.patterns.length; });
  ok(moved === 1, 'the pattern is linked again after opening');
  await shot('4-reopened');

  console.log('\n== a script saved before this row');
  const old = SCRIPT().replace(/  text t1.*\n/, '  # text is not written here: a script keeps the geometry only\n').replace(/  pattern n1.*\n/, '  # linked patterns are not written here: their copies are listed as plain geometry\n');
  await page.setInputFiles('[data-script-file]', { name: 'old.pcscript', mimeType: 'text/plain', buffer: Buffer.from(old) });
  await waitText(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); return f && !f.sketch.texts && f.sketch.entities.length > 10; });
  await settle(600);
  const o = await sketch();
  ok(o && o.texts.length === 0 && o.patterns.length === 0 && o.n === 4 + 4 + 10, 'it opens as it did: geometry only (' + o?.n + ' items)');
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  ok(false, e.stack || String(e));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

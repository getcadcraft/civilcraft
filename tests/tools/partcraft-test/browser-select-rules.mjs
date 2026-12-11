#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-select-rules.mjs — faces and edges picked by rule (0.14 MW.309) on the page: a part script with `edges where vertical`,
 * `edges where of top and not round` and `faces where top` opened as a file and rebuilt; the box length changed and the same edges
 * found; a rule that finds nothing fails on its step with words; Select by rule in the Edit group's More menu (count, lit marks,
 * Select, Copy for script); no console errors.
 *   PC_EXACT=0 node tools/partcraft-test/browser-select-rules.mjs [--state <file>] [--out <dir>]   (the mesh kernel)
 *   node tools/partcraft-test/browser-select-rules.mjs …                                           (the exact kernel's override)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built, shot } = h;
const KRN = process.env.PC_KRN === '1';   // the Exact Solids add-on on (with PC_EXACT=0)
const kernel = KRN ? 'krn' : process.env.PC_EXACT === '0' ? 'mesh' : 'exact';

const script = (len, steps, hole = true) => `pcscript 1\npart "Rules"\nparam length = ${len}\nsketch Plate\n  on top\n  point p1 0, 0\n  point p2 length, 0\n  point p3 length, 30\n  point p4 0, 30\n  line l1 p1 p2\n  line l2 p2 p3\n  line l3 p3 p4\n  line l4 p4 p1\n${hole ? '  point hc 10, 10\n  circle c1 hc 4\n' : ''}extrude Block\n  sketch Plate\n  depth 20\n${steps}`;
const openScript = async (text, name = 'Rules.pcscript') => {
  await page.keyboard.press('Escape');
  await page.click('#pc-tab-params');
  await page.setInputFiles('[data-script-file]', { name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await built();
  await page.waitForTimeout(600);
};
const state_ = async () => { await page.waitForFunction(() => window.partcraft?.regen?.faces && window.partcraft.regen.results, null, { timeout: 60000 }); return pc(() => { const p = window.partcraft; return { faces: p.regen.faces.length, edges: p.regen.edges.length, bad: [...p.regen.results.entries()].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ': ' + (r.message || r.error || r.status)), vol: p.regen.stats?.volume }; }); };
const status = async () => (await h.statusText()).trim();
const openBox = async () => { await page.click('.pc-tools [data-edit-menu] > summary'); await page.click('.pc-tools [data-cmd="select-by-rule"]'); await page.waitForSelector('.pc-rule-box'); await page.waitForTimeout(250); };
const typeRule = async (s) => { await page.fill('.pc-rule-box input', s); await page.waitForTimeout(250); };
const count = () => page.textContent('.pc-rule-box [data-rule-count]');

try {
  console.log(`\n== Select by rule (0.14 MW.309), ${kernel} kernel`);
  if (KRN) { await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); }); await h.open(); }
  else ok((await pc(() => window.partcraft.useExact)) === (kernel === 'exact'), `the ${kernel} kernel is the one running`);

  // 1. fillet the upright edges
  await openScript(script(40, 'fillet Corners\n  edges where vertical\n  r 2\n'));
  let s = await state_();
  ok(s.bad.length === 0 && s.faces === 11, `fillet … edges where vertical builds: ${s.faces} faces (7 + 4 rounds) ${JSON.stringify(s.bad)}`);
  await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  await shot(`sr-1-fillet-${kernel}`);
  // 2. longer box, same edges
  await openScript(script(70, 'fillet Corners\n  edges where vertical\n  r 2\n'));
  s = await state_();
  ok(s.bad.length === 0 && s.faces === 11, `box length 40 → 70: the same four edges are found again (${s.faces} faces)`);
  // 3. chamfer the outer top rim only
  await openScript(script(40, 'chamfer Rim\n  edges where of top and not round\n  d 1\n'));
  s = await state_();
  ok(s.bad.length === 0 && s.faces === 11, `chamfer … of top and not round: the outer rim only, ${s.faces} faces ${JSON.stringify(s.bad)}`);
  await shot(`sr-3-chamfer-${kernel}`);
  // 4. shell open at the top
  await openScript(script(40, 'shell Hollow\n  faces where top\n  t 2\n', false));
  s = await state_();
  ok(s.bad.length === 0 && s.vol > 0 && s.vol < 40 * 30 * 20 * 0.5, `shell … faces where top: hollow, volume ${Math.round(s.vol)}  ${JSON.stringify(s.bad)}`);
  await shot(`sr-4-shell-${kernel}`);
  // 5. nothing found
  await openScript(script(40, 'fillet Corners\n  edges where length > 9999\n  r 1\n'));
  s = await state_();
  ok(s.bad.length === 1 && /found no edges/.test(s.bad[0]), `length > 9999: the step fails in words: ${JSON.stringify(s.bad)}`);
  // 7. an old script runs unchanged
  await openScript(script(40, 'fillet Corners\n  edge f2.side:l1 f2.side:l2\n  r 1\n'));
  s = await state_();
  ok(s.bad.length === 0 && s.faces === 8, `an old script (one explicit edge) builds as before: ${s.faces} faces ${JSON.stringify(s.bad)}`);

  // 6. Select by rule
  await openScript(script(40, '', false));
  await openBox();
  await typeRule('faces where sides');
  ok(/^4 faces match/.test(await count()), 'faces where sides on a plain box: ' + await count());
  ok((await pc(() => window.partcraft.view.marks.length)) === 1, 'the faces are lit in the view (one overlay of marks)');
  await shot(`sr-6-faces-${kernel}`);
  await page.click('.pc-rule-box [data-rule-select]'); await page.waitForTimeout(300);
  ok((await pc(() => window.partcraft.multi.filter((m) => m.kind === 'face').length)) === 4, 'Select makes them the selection (4 faces); status: ' + await status());
  await typeRule('edges where vertical');
  ok(/^4 edges match/.test(await count()), 'edges where vertical: ' + await count());
  await typeRule('edges where vertcal');
  ok(/not a rule word/.test(await count()), 'a bad rule says so: ' + await count());
  await typeRule('edges where length > 9999');
  ok(/^0 edges match/.test(await count()) && (await pc(() => window.partcraft.view.marks.length)) === 0, 'no match counts 0 and lights nothing: ' + await count());
  await typeRule('edges where of top and not round');
  await ctxGrant();
  await page.click('.pc-rule-box [data-rule-copy]'); await page.waitForTimeout(300);
  ok(/edges where of top and not round/.test(await status()), 'Copy for script: ' + await status());
  await page.click('.pc-rule-box [data-rule-close]');
  ok((await page.locator('.pc-rule-box').count()) === 0, 'Close removes the box');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
async function ctxGrant() { try { await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* the status line says if copying was refused */ } }
await h.finish();

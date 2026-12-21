#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-config-builds.mjs — 0.16 MW.1123: a configuration row is built and checked before it is saved, and rows that do not build
 * are named with the feature that fails. A block with parameters width and r and a fillet of radius r on an edge, exact kernel, by real
 * clicks and typing on /lab/partcraft: Save with a radius that is too large asks (Save anyway / Cancel), Cancel keeps no row, a good radius
 * saves without a question, three pasted rows come in and the bad one gets a mark naming the fillet, the status line counts it, Check all
 * lists it, and the assistant's config_save answers builds: false with the failing feature. The open part's undo list is the same after
 * the side builds.
 *   tools/gpu-remote/run.sh --session mw1123 --lab --timeout 600 -- tools/partcraft-test/browser-mw-config-builds.mjs
 *   (or from the VPS shell: node tools/partcraft-test/browser-mw-config-builds.mjs [--state <file>] [--out <dir>])
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = cliArgs();
const out = process.argv.includes('--out') ? args.out : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/mw-config-builds');
const h = await startHarness({ state: args.state, out });
const { page, ctx, ok, pc, shot, built } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
try {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: h.BASE });
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc(() => window.partcraft.exactReady());
  console.log('\n== the block with a fillet of radius r');
  const json = await pc(async () => {
    const { P, S } = window.partcraft, PR = await import('/assets/apps/partcraft/dev/params.js');
    const part = P.newPart('Block'), sk = S.newSketch();
    S.addRect(sk, [0, 0], [40, 30]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 20 });
    part.params = PR.emptyParams();
    PR.setVar(part.params, 'width', '20'); PR.setVar(part.params, 'r', '2');
    part.params.links = [{ target: `${ex.id}.depth`, expr: 'width' }];
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json); await built();
  const rounded = await pc(async (j) => {
    const { P } = window.partcraft, part = JSON.parse(j);
    const e = window.partcraft.regen.edges.find((x) => x.type === 'line' && Math.abs(x.a[1] - x.b[1]) > 9);
    const fl = P.addFeature(part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }], r: 2 });
    part.params.links.push({ target: `${fl.id}.r`, expr: 'r' });
    return JSON.stringify(part);
  }, json);
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), rounded); await built();
  await pc(() => document.querySelectorAll('[data-autosave-dialog]').forEach((d) => { d.close(); d.remove(); }));
  const failing = () => pc(() => [...window.partcraft.regen.results.values()].filter((r) => r.status === 'error').length);
  ok(await failing() === 0, 'with r = 2 every feature builds');
  await page.click('#pc-tab-params');
  const rows = () => pc(() => (window.partcraft.part.configs?.rows || []).map((r) => r.name).join());
  const setR = async (v) => { const i = page.locator('[data-var="r"] td:nth-child(2) input'); await i.fill(v); await i.press('Enter'); await wait(300); await built(); };
  const name = async (n) => { await page.fill('[data-config-new]', n); };
  const undo0 = await pc(() => window.partcraft.undoDepth);

  console.log('\n== 1. Save with a radius the block does not allow');
  await setR('100');
  ok(await failing() >= 1, 'r = 100: the fillet fails in the part');
  const depthBad = await pc(() => window.partcraft.undoDepth);
  await name('Big'); await page.click('[data-config-save]');
  await page.waitForSelector('dialog[open] button[data-key="anyway"]');
  const said = await page.textContent('dialog[open]');
  ok(/does not build/.test(said) && /Fillet/.test(said), 'the question names the fillet and its reason: ' + said.replace(/\s+/g, ' ').slice(0, 200));
  await shot('mw1123-1-ask');
  await page.click('dialog[open] button[data-key="cancel"]'); await wait();
  ok(await rows() === '', 'Cancel: no row');
  await setR('2');
  await name('Small'); await page.click('[data-config-save]'); await wait(500);
  ok(await page.locator('dialog[open]').count() === 0 && await rows() === 'Small', 'r back to 2: Save keeps the row with no question');
  await setR('100');
  await name('Big'); await page.click('[data-config-save]');
  await page.waitForSelector('dialog[open] button[data-key="anyway"]');
  await page.click('dialog[open] button[data-key="anyway"]'); await wait(800);
  ok(await rows() === 'Small,Big', 'Save anyway keeps the row');
  await page.waitForSelector('[data-config-no-build="Big"]', { timeout: 20000 });
  const bigMark = await page.textContent('[data-config-no-build="Big"]');
  ok(/Fillet/.test(bigMark) && await page.locator('[data-config-no-build="Small"]').count() === 0, 'the row kept anyway carries the mark: ' + bigMark.trim());
  await setR('2');

  console.log('\n== 2. paste three rows, one with the large r');
  await pc(() => navigator.clipboard.writeText('name\twidth\tr\nA\t20\t2\nB\t20\t100\nC\t30\t3\n'));
  await page.focus('[data-config-table]'); await page.keyboard.press('Control+v');
  await page.waitForSelector('[data-config-no-build="B"]', { timeout: 30000 });
  await wait(300);
  const status = await h.statusText();
  ok(await rows() === 'Small,Big,A,B,C', 'the three rows came in: ' + await rows());
  ok(/1 of 3 rows does not build: B: Fillet/.test(status), 'the status line says one of three does not build: ' + status.trim());
  const mark = await page.textContent('[data-config-no-build="B"]');
  const aria = await page.getAttribute('[data-config-no-build="B"]', 'aria-label');
  ok(/Does not build: Fillet/.test(mark) && aria === mark && await page.locator('[data-config-no-build="A"], [data-config-no-build="C"]').count() === 0, 'only B has the mark, the reason in its text and its name: ' + mark.trim());
  await shot('mw1123-2-pasted');

  console.log('\n== 3. Check all');
  await page.click('[data-rule-check]');
  await page.waitForFunction(() => /does not build/.test(document.querySelector('[data-rule-report]')?.textContent || '') && !document.querySelector('[data-cbuild-stop]'), null, { timeout: 60000 });
  const report = await page.textContent('[data-rule-report]');
  ok(/B: does not build: Fillet/.test(report) && /Big: does not build/.test(report) && !/A: does not build/.test(report) && !/C: does not build/.test(report), 'Check all lists the failing rows with the feature: ' + report.replace(/\s+/g, ' ').slice(0, 220));
  await shot('mw1123-3-check-all');

  console.log('\n== 4. the open part is not touched, nothing in the file');
  const undo1 = await pc(() => window.partcraft.undoDepth);
  const cfgSaved = await pc(() => JSON.stringify(window.partcraft.part.configs));
  ok(!/builds|cbuild|noBuild/i.test(cfgSaved), 'no build result is written into the configurations');
  ok(undo1 - undo0 >= 0 && await failing() === 0 && depthBad >= undo0, 'the side builds left the open part building (undo depth ' + undo0 + ' to ' + undo1 + ')');
  const dBefore = await pc(() => window.partcraft.undoDepth);
  await page.click('[data-rule-check]'); await page.waitForFunction(() => !document.querySelector('[data-cbuild-stop]'), null, { timeout: 60000 }); await wait(300);
  ok(await pc(() => window.partcraft.undoDepth) === dBefore, 'Check all adds no undo step');

  console.log('\n== 5. the assistant\'s config_save');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const call = (n, a) => pc(async ([n, a]) => { const r = await window.partcraft.control.call(n, a); return { err: !!r.isError, data: r.structuredContent, text: JSON.stringify(r.content) }; }, [n, a]);
  const bad = await call('config_save', { name: 'Tool big', values: { r: 100 } });
  ok(!bad.err && bad.data?.builds === false && /Fillet/.test(bad.data?.fails?.feature || ''), 'config_save with r = 100: builds false, fails ' + JSON.stringify(bad.data?.fails));
  const good = await call('config_save', { name: 'Tool small', values: { r: 3 } });
  ok(!good.err && good.data?.builds === true, 'config_save with r = 3: builds true');
  ok((await rows()).includes('Tool big'), 'the row that does not build is still saved');
} catch (e) { ok(false, 'test stopped: ' + (e.stack || e)); await shot('mw1123-error').catch(() => {}); }
await h.finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-checks.mjs — 0.14 MW.397: checks an assistant records about the part, in headless Chromium at /lab/partcraft.
 * The assistant's calls go as MCP messages through the window's own channel (host.js control.handle); the person's steps are clicks
 * and keys. A 40 mm block with a hole: check_add "the block is 40 mm wide" holds; the width made 42 → Out of date at once; Check again →
 * Broken (found 42, limit 40 ± 0.1); undo twice → Out of date; Check again → Holds; a limit not met → Broken; the hole deleted → "the
 * face is not there any more"; the tick Check again after every change → Broken with no press; save and reopen; checks_list = the card.
 * Steps 1 to 7 of docs/market-builds/MW.397.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-checks.mjs [--state file] [--out dir]     (PC_EXACT unset: the exact kernel too)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const settle = () => page.waitForTimeout(300);
  const rebuilt = async () => { await built(); await settle(); };
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const C = window.partcraft.control;
    const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw397', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
  }, [name, args]);
  const rows = () => page.$$eval('[data-check-row]', (rs) => rs.map((r) => ({ id: r.dataset.checkRow, state: r.dataset.checkState, word: r.querySelector('[data-check-word]').textContent, text: r.textContent })));
  const row = async (id) => (await rows()).find((r) => r.id === id);
  const width = (w) => pc((w) => window.partcraft.commit('Width ' + w, () => {
    const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch;
    for (const e of sk.entities) if (e.type === 'point' && Math.abs(e.x - 40) < 1e-9 || e.type === 'point' && Math.abs(e.x - 42) < 1e-9) e.x = w;
  }), w);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await rebuilt(); };

  console.log('\n== a 40 mm block with a hole');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Checks');
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addPoint(b, 20, 15);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Checks.partcraft.json'), json);
  await rebuilt();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const spots = await pc(() => {
    const f = window.partcraft.regen.faces;
    const side = (s) => f.findIndex((x) => x.type === 'plane' && x.n && Math.abs(x.n[0] - s) < 1e-6);
    const wall = f.findIndex((x) => x.type === 'cylinder');
    return { left: f[side(-1)].name, right: f[side(1)].name, leftAt: f[side(-1)].at, rightAt: f[side(1)].at, wall: f[wall].name, wallAt: f[wall].at };
  });
  console.log('  faces:', JSON.stringify(spots));
  await page.evaluate(() => document.querySelector('[data-cmd="view-checks"]').click());
  await page.waitForSelector('[data-checks]');
  ok(/No checks yet/.test(await page.textContent('[data-checks]')), 'the Checks card opens (from the Evaluate tab) and says there are none');

  console.log('== step 1: check_add, it holds');
  const add = await call('check_add', { text: 'the block is 40 mm wide', kind: 'distance', a: { name: spots.left, at: spots.leftAt }, b: { name: spots.right, at: spots.rightAt }, value: 40, tol: 0.1 });
  ok(!add.isError && add.data.check.state === 'holds' && /^Holds/.test(add.data.result), 'check_add: ' + add.text.slice(0, 90));
  ok(add.untrusted, 'its text is marked as text from the file');
  await settle();
  let r1 = await row('c1');
  ok(r1 && r1.state === 'holds' && r1.word === 'Holds' && /Found 40 mm/.test(r1.text) && /40 ± 0\.1 mm/.test(r1.text) && /Helper/.test(r1.text), 'the card lists it as Holds with 40 mm: ' + r1?.text);
  ok(/Face of/.test(r1.text), 'it says what it is on');
  await shot('checks-1-holds');

  console.log('== step 2: the width made 42');
  await width(42); await rebuilt();
  r1 = await row('c1');
  ok(r1.state === 'stale' && r1.word === 'Out of date', 'the card says Out of date at once: ' + r1.word);
  ok((await pc(() => window.partcraft.part.checks[0].state)) === 'stale', 'and the part keeps it as stale');
  await shot('checks-2-stale');
  await page.click('[data-checks-verify]'); await settle();
  r1 = await row('c1');
  ok(r1.state === 'broken' && r1.word === 'Broken' && /Found 42 mm/.test(r1.text) && /40 ± 0\.1 mm/.test(r1.text), 'Check again: Broken, found 42 mm, limit 40 ± 0.1: ' + r1.text);
  await shot('checks-2-broken');

  console.log('== step 3: undo');
  await undo();   // Check again
  ok((await row('c1')).state === 'stale', 'undo of Check again: Out of date');
  await undo();   // the width
  r1 = await row('c1');
  ok(r1.state === 'stale' && r1.word === 'Out of date', 'undo of the width: Out of date (not known to hold): ' + r1.word);
  await page.click('[data-checks-verify]'); await settle();
  r1 = await row('c1');
  ok(r1.state === 'holds' && /Found 40 mm/.test(r1.text), 'Check again: Holds');

  console.log('== step 4: a limit the part does not meet');
  const bad = await call('check_add', { text: 'the block is 50 mm wide', kind: 'distance', a: { name: spots.left, at: spots.leftAt }, b: { name: spots.right, at: spots.rightAt }, value: 50, tol: 0.1 });
  ok(!bad.isError && bad.data.check.state === 'broken' && /^Broken/.test(bad.data.result), 'stored Broken and the result says so: ' + bad.data.result);
  await settle();
  ok((await row('c2')).state === 'broken', 'the card shows it Broken');

  console.log('== step 5: the hole deleted');
  const rad = await call('check_add', { text: 'the hole is 4 mm in radius', kind: 'size', a: { name: spots.wall, at: spots.wallAt }, which: 'radius', value: 4, tol: 0.05 });
  ok(rad.data.check.state === 'holds', 'hole radius holds: ' + rad.data.result);
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await rebuilt();
  ok((await row('c3')).state === 'stale', 'after the delete the hole check is Out of date');
  await page.click('[data-checks-verify]'); await settle();
  const r3 = await row('c3');
  ok(r3.state === 'broken' && /The face is not there any more\./.test(r3.text), 'Check again: Broken, "the face is not there any more": ' + r3.text);
  await shot('checks-5-lost');

  console.log('== step 6: Check again after every change');
  await page.click('[data-checks-verify]'); await settle();
  ok((await row('c1')).state === 'holds', 'c1 holds again (width 40)');
  await page.check('[data-checks-auto]');
  await settle();
  ok((await pc(() => window.partcraft.part.checksAuto)) === true, 'the tick is kept in the part');
  await width(42); await rebuilt();
  r1 = await row('c1');
  ok(r1.state === 'broken' && /Found 42 mm/.test(r1.text), 'the width changed: Broken straight away, nothing pressed: ' + r1.word);
  await shot('checks-6-auto');

  console.log('== step 7: save, reload, open; checks_list = the card');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Checks.partcraft.json'), saved);
  await rebuilt();
  const after = await rows();
  ok(after.length === 3 && after.map((r) => r.state).join() === 'broken,broken,broken', 'reopened: three checks and their states: ' + after.map((r) => r.state));
  ok((await pc(() => window.partcraft.part.checksAuto)) === true, 'the tick came back');
  const list = await call('checks_list', {});
  ok(!list.isError && list.data.checks.length === 3 && list.data.checks.every((c, i) => c.state === after[i].state && c.id === after[i].id) && list.data.counts.broken === 3, 'checks_list returns the same as the card: ' + JSON.stringify(list.data.counts));
  ok(list.data.checks[0].found === 42, 'c1 found 42');
  const tab = await page.textContent('[data-checks-tab]');
  ok(/3 broken/.test(tab), 'the card heading counts them: ' + tab);
  const rm = await call('check_remove', { id: 'c2' });
  ok(!rm.isError && rm.data.counts.all === 2, 'check_remove');
  await settle();
  ok((await rows()).length === 2, 'the card follows');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

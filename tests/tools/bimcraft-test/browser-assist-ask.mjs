#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-assist-ask.mjs — MW.1067 in the real page (/lab/bimcraft): how often the assistant asks (Just do it / Balanced / Ask me),
 * chosen in the Suggestions panel, for the app and pinned for one file. The assistant is the test's stand-in: it calls the page's control
 * channel (window.bimcraftControl.handle) as a connected assistant's calls arrive.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1067 --lab --timeout 600 -- tools/bimcraft-test/browser-assist-ask.mjs
 *   (or here, as root: node tools/bimcraft-test/browser-assist-ask.mjs)
 */
import { openLab } from './bk-page.mjs';
import * as G from '../gpu-remote/browser.mjs';

const remote = !!process.env.CC_LAB_COOKIE;
const L = await openLab({ tag: 'mw1067', units: 'mm', settings: { assistants: { enabled: true, groups: ['read', 'suggest', 'edit'] } }, launcher: remote ? { launch: G.launch, labCookie: G.labCookie } : null });
const { page, ok, inPage } = L;
let failed = 0;
try {
  await L.newBuilding({ name: 'Ask', levels: 1, height: '3000 mm' });
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  let id = 0;
  const rpc = (method, params) => inPage(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'mw1067'), [method, params, ++id]);
  const call = async (name, args = {}) => { const r = (await rpc('tools/call', { name, arguments: args })).result; await L.settled(); return r; };
  const sc = (r) => r.structuredContent || {};
  const walls = async () => (await L.walls()).length;
  const rec = () => inPage(() => JSON.parse(localStorage.getItem('cadcraft.assistants.bimcraft') || 'null'));
  const panel = async () => { await inPage(() => window.ccSuggest.open()); await page.waitForSelector('.cct-sg-ask'); };
  const pickAsk = async (k) => { await page.check('[data-k="ask-' + k + '"]'); await page.waitForTimeout(150); };
  const wallsAdd = (y, n = 1) => call('walls_add', { points: Array.from({ length: n + 1 }, (_, i) => [i * 500, y + (i % 2) * 400]) });

  console.log('== 1. edit allowed, no choice made');
  const r1 = await wallsAdd(0);
  ok(!r1.isError && sc(r1).suggested === undefined && (await walls()) === 1, 'walls_add is applied as before (no suggested in the answer)', JSON.stringify(sc(r1)).slice(0, 200));
  await panel();
  ok(await page.isChecked('[data-k="ask-never"]'), 'the panel shows Just do it when nothing was chosen');

  console.log('== 2. Balanced, limit 10');
  await pickAsk('balanced');
  ok(await page.inputValue('[data-k="ask-over"]') === '10', 'Balanced shows the limit box with 10');
  const probe = await call('walls_add', { points: [[0, 3000], [6000, 3000]], preview: true });
  console.log('  info preview of walls_add:', JSON.stringify(sc(probe).would || sc(probe)).slice(0, 200));
  const r2 = await wallsAdd(3000);
  ok(!r2.isError && sc(r2).suggested === undefined && (await walls()) === 2, 'one added wall is applied at once', JSON.stringify(sc(r2)).slice(0, 200));
  const w = await L.walls();
  const r3 = await call('elements_delete', { guids: [w[1].guid] });
  ok(sc(r3).suggested === true && sc(r3).applied === false && (await walls()) === 2, 'a delete comes back suggested, not applied, and the wall is still there', JSON.stringify(sc(r3)).slice(0, 250));
  ok((sc(r3).notes || []).join(' ').includes('balanced'), 'the answer says Balanced held it');
  ok((await page.locator('.cct-sg-item').count()) === 1, 'the delete is listed in the Suggestions panel');
  const undoBefore = (await L.changes()).length;

  // 11 elements: a zigzag of 11 walls (done under Just do it), then set a description on them
  await pickAsk('never');
  const r4 = await wallsAdd(6000, 11);
  ok(!r4.isError && sc(r4).suggested === undefined, 'Just do it: 11 walls added at once');
  const all = await L.walls();
  const g11 = all.slice(-11).map((x) => x.guid), g10 = g11.slice(0, 10);
  await pickAsk('balanced');
  const r5 = await call('elements_set', { guids: g11, attribute: 'Description', value: 'ask' });
  ok(sc(r5).suggested === true, 'elements_set on 11 elements is held', JSON.stringify(sc(r5)).slice(0, 300));
  const r6 = await call('elements_set', { guids: g10, attribute: 'Description', value: 'ask' });
  ok(!r6.isError && sc(r6).suggested === undefined, 'elements_set on 10 elements is applied', JSON.stringify(sc(r6)).slice(0, 300));
  await page.fill('[data-k="ask-over"]', '5'); await page.dispatchEvent('[data-k="ask-over"]', 'change'); await page.waitForTimeout(200);
  const r7 = await call('elements_set', { guids: g10.slice(0, 6), attribute: 'Description', value: 'ask2' });
  ok(sc(r7).suggested === true, 'with the limit at 5, six elements are held');
  await page.fill('[data-k="ask-over"]', '10'); await page.dispatchEvent('[data-k="ask-over"]', 'change'); await page.waitForTimeout(200);

  console.log('== 3. Ask me for every change / Just do it');
  await pickAsk('always');
  const r8 = await wallsAdd(9000);
  const n8 = await walls();
  ok(sc(r8).suggested === true && n8 === all.length, 'Ask me: the one-wall call is held', JSON.stringify(sc(r8)).slice(0, 200));
  await pickAsk('never');
  const r9 = await call('elements_delete', { guids: [all[all.length - 1].guid] });
  ok(!r9.isError && sc(r9).suggested === undefined && (await walls()) === all.length - 1, 'Just do it: the delete is applied');

  console.log('== 4. pin Ask me on this file while the app is Balanced');
  await pickAsk('balanced');
  ok(await page.isDisabled('[data-k="project-ask-never"]') && !(await page.isDisabled('[data-k="project-ask-always"]')), 'under Balanced, "Just do it" is disabled for the file');
  await page.check('[data-k="project-ask-always"]'); await page.waitForTimeout(200);
  const r10 = await wallsAdd(12000);
  ok(sc(r10).suggested === true, 'the file is pinned to Ask me: the one-wall call is held here');
  const rr = await rec();
  const keys = Object.keys(rr.projects || {});
  ok(keys.length === 1 && rr.projects[keys[0]].ask === 'always' && rr.ask === 'balanced', 'the pin is stored for the file only; the app stays Balanced', JSON.stringify(rr).slice(0, 200));
  const other = await inPage(async (k) => { const P = await import('/assets/scripts/assist-perms.js'); const r = JSON.parse(localStorage.getItem('cadcraft.assistants.bimcraft')); const hand = { ...r, projects: { x: { groups: ['read', 'suggest', 'edit'], ask: 'never' } } }; return { other: P.askMode(r, 'doc:Other').mode, hand: P.askMode(hand, 'x').mode }; }, null);
  ok(other.other === 'balanced' && other.hand === 'balanced', 'another file reads Balanced; a hand-edited "Just do it" under Balanced reads Balanced', JSON.stringify(other));
  await page.check('[data-k="project-ask-same"]'); await page.waitForTimeout(200);

  console.log('== 5. accept the held delete; reload keeps the choice');
  const before = (await L.changes()).length;
  const wBefore = await walls();
  const del = await inPage(() => { const st = window.ccSuggest.store; for (const set of st.list()) for (const it of set.items) if (it.tool === 'elements_delete' && it.state === 'pending') return it.id; return null; });
  ok(!!del, 'the held delete is still waiting in the store');
  await page.locator('[data-item="' + del + '"] [data-k="accept-item"]').click();
  await page.waitForTimeout(600); await L.settled();
  const after = await L.changes();
  ok((await walls()) === wBefore - 1 && after.length === before + 1 && /^Assistant/.test(after[after.length - 1] || ''), 'Accept applies the held delete as one undo step: "' + after[after.length - 1] + '"', JSON.stringify([wBefore, await walls(), before, after.length]));
  await page.reload({ waitUntil: 'networkidle' });
  const rec2 = await rec();
  ok(rec2 && rec2.ask === 'balanced' && rec2.askOver === 10, 'after a reload the choice and the limit are kept', JSON.stringify(rec2).slice(0, 200));
  await L.shot('assist-ask');
  L.problems.splice(0, L.problems.length, ...L.problems.filter((x) => !/status of 429/.test(x)));   // the lab's sign-in and library endpoints answer 429 after the many page loads of a test day: not this feature
  failed += L.done();
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); await L.shot('assist-ask-stopped'); L.done(); failed++; } finally { await L.close(); }
process.exit(failed ? 1 : 0);

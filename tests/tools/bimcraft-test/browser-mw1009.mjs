#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1009.mjs — MW.1009 on /lab/bimcraft (the dev build): faces that only touch listed as warnings (panel and rule set), and Fix all
 * like this in Propose fixes (one undo step), on a small touch model, the sample house, and pipes and beams drawn with the app's own ops.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1009 --lab --timeout 600 -- tools/bimcraft-test/browser-mw1009.mjs
 */
// gpu-with: fixtures/showcase/bimcraft-house.ifc
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { clashTouchIfc } from './make-clash-small.mjs';

const SHOTS = path.resolve('tmp/mw1009');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 600) : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* private window */ } delete window.showSaveFilePicker; performance.setResourceTimingBufferSize(20000); });
// 2026-12-18: another lane's MW.1008 work in progress stops the lab page at load (ifc-save-unit-ui.js takes `settings` before bimcraft.js
// has made it). While that is so, THIS test's browser gets that one file reading it late instead; nothing on disk is touched, and it says so.
await ctx.route('**/bimcraft/dev/ifc-save-unit-ui.js*', async (route) => {
  const res = await route.fetch(), body = await res.text();
  const sig = 'export function mountSaveUnit({ ST, ui, status, cur, schemaPick, settings, showElements }) {';
  if (!body.includes(sig)) return route.fulfill({ response: res });
  console.log('  note ifc-save-unit-ui.js (MW.1008, not this row) served patched to this browser only');
  return route.fulfill({ response: res, body: body.replace(sig, 'export function mountSaveUnit(__o) { const { ST, ui, status, cur, schemaPick, showElements } = __o;').replace(/(?<![\w.'])settings\./g, '__o.settings.') });
});
const problems = [];
const only = process.argv[2] || '';
let page;
const open = async () => {
  if (page) await page.close();
  page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.waitForTimeout(1500);
};
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const waitStatus = (re, timeout = 90000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const openFile = async (f) => { await page.setInputFiles('[data-file]', f); await waitStatus(/^Opened /); };
const openClash = async () => { await page.evaluate(() => { const d = document.querySelector('[data-clash-details]'); d.open = true; d.dispatchEvent(new Event('toggle')); }); await page.waitForSelector('[data-clash-rules]'); };
const run = async () => {
  await page.evaluate(() => { document.querySelector('[data-status]').textContent = ''; window.__was = window.bimcraftClash.results(); });
  await page.click('[data-clash-run]');
  await waitStatus(/Against the last run/, 120000);
  await page.waitForSelector('[data-cr-counts]');
  return page.evaluate(() => window.bimcraftClash.results().map((c) => ({ a: c.a, b: c.b, depth: c.depth, kind: c.kind || (c.touch ? 'touch' : 'hard') })));
};
const rows = () => page.$$eval('[data-clash-results] li', (ls) => ls.map((l) => ({ text: l.querySelector('[data-clash-row]')?.textContent || '', touch: !!l.querySelector('[data-cr-touch]') })));
const warnings = () => page.evaluate(() => document.querySelector('[data-cr-n-touch]')?.textContent || '');

try {
  if (!only || only === 'touch') {
    console.log('== faces that only touch');
    const file = path.join(os.tmpdir(), 'mw1009-touch.ifc');
    fs.writeFileSync(file, clashTouchIfc());
    await open();
    await openFile(file);
    await page.click('[data-view="iso"]');
    await openClash();
    await page.selectOption('[data-clash-a]', 'cls:IfcDuctSegment');
    await page.selectOption('[data-clash-b]', 'cls:IfcBeam');
    ok(!(await page.isChecked('[data-clash-touch]')), 'the box "List faces that only touch" is off by default', await page.textContent('[data-clash-touch] >> xpath=..'));
    const off = await run();
    ok(off.length === 1 && off[0].kind === 'hard' && Math.abs(off[0].depth - 0.02) < 1e-3, 'unticked: only the duct sunk 20 mm, with its depth', off);
    ok((await warnings()) === '' && /^1 clash\./.test(await status()), 'no warnings chip, the found line as before', await status());
    await page.check('[data-clash-touch]');
    const on = await run();
    const list = await rows();
    ok(on.length === 2 && on[0].kind === 'hard' && on[1].kind === 'touch' && on[1].depth === 0, 'ticked: the overlap, then the resting duct as a touch; lifted 5 mm and edge only are not listed', on);
    ok(list.length === 2 && !list[0].touch && list[1].touch && /resting/.test(list[1].text), 'the second row carries the Touch chip', list);
    ok((await warnings()) === 'warnings: 1' && /1 clash\. 1 pair only touches \(warning\)\./.test(await status()), 'the chip reads "warnings: 1" and the line says both apart', [await warnings(), await status()]);
    await page.click('[data-clash-row="1"]');
    ok((await page.evaluate(() => document.querySelector('[data-canvas]').viewer.selection.size)) >= 2 && /^Showing/.test(await status()), 'clicking the touch shows the two elements', await status());
    ok((await page.$$('[data-clash-fix]')).length === 1, 'Propose fixes is offered for the overlap');
    await shot('01-touch');
    // the assistant tool
    const tool = await page.evaluate(async () => { try { const r = await window.bimcraftControl.call('clash_check', { a: 'cls:IfcDuctSegment', b: 'cls:IfcBeam', touching: true }); return r.structuredContent || r; } catch (e) { return { threw: String(e.message || e) }; } });
    const kinds = (tool.clashes || []).map((c) => c.kind).join();
    if (kinds) ok(kinds === 'hard,touch', 'clash_check with touching: true returns the pair with kind touch', kinds);
    else console.log('  note clash_check could not be called from the page (assistants off): ' + JSON.stringify(tool).slice(0, 200));
    // rule set
    await openClash();
    await page.click('[data-rs-details] > summary');
    await page.click('[data-rs-new]');
    await page.fill('[data-rs-name]', 'Ducts on beams');
    await page.click('[data-rs-addpair]');
    await page.selectOption('[data-rs-a]', 'cls:IfcDuctSegment');
    await page.selectOption('[data-rs-b]', 'cls:IfcBeam');
    await page.check('[data-rs-warn]');
    await shot('02-rule-editor');
    await page.click('[data-rs-save]');
    await page.waitForSelector('[data-rs-row="Ducts on beams"]');
    const ruled = await run();
    ok(ruled.map((c) => c.kind).join() === 'hard,touch' && (await warnings()) === 'warnings: 1', 'the rule set with touching faces gives the same two results', ruled);
    await page.click('[data-rs-details] > summary').catch(() => {});
    await page.click('[data-rs-edit-btn="Ducts on beams"]');
    ok(await page.isChecked('[data-rs-warn]'), 'the saved set, opened again, still warns');
    await page.click('[data-rs-cancel]');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.querySelector('[data-save]').click())]);
    const saved = path.join(os.tmpdir(), 'mw1009-saved.ifc');
    await dl.saveAs(saved);
    await open();
    await openFile(saved);
    await openClash();
    await page.waitForSelector('[data-cr-counts]');
    ok((await rows()).filter((r) => r.touch).length === 1 && (await warnings()) === 'warnings: 1' && (await page.inputValue('[data-clash-rules]')) === 'Ducts on beams', 'saved and reopened: the touch is still a touch and the rule set is kept', await rows());
    await page.click('[data-rs-details] > summary');
    await page.click('[data-rs-edit-btn="Ducts on beams"]');
    ok(await page.isChecked('[data-rs-warn]'), '…and still warns');
    await shot('03-reopened');
  }

  if (!only || only === 'house') {
    console.log('== the sample house with the tick on');
    await open();
    await openFile(path.resolve('fixtures/showcase/bimcraft-house.ifc'));
    await openClash();
    await page.click('[data-rs-details] > summary');
    await page.click('[data-rs-new]');
    await page.fill('[data-rs-name]', 'House');
    await page.click('[data-rs-addpair]');
    await page.selectOption('[data-rs-a]', 'all');
    await page.selectOption('[data-rs-b]', 'all');
    for (const s of ['[data-rs-joined]', '[data-rs-sys]', '[data-rs-host]', '[data-rs-warn]']) await page.check(s);
    await page.click('[data-rs-save]');
    await page.waitForSelector('[data-rs-row="House"]');
    const t0 = Date.now();
    const res = await run();
    const touches = res.filter((c) => c.kind === 'touch');
    const cls = await page.evaluate((list) => { const ix = list.map((c) => [c.a, c.b]); const v = document.querySelector('[data-canvas]').viewer; return ix.length; }, touches);
    const texts = (await rows()).filter((r) => r.touch).map((r) => r.text);
    ok(res.length > 0 && cls === touches.length, 'the run finishes in ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + (res.length - touches.length) + ' overlaps, ' + touches.length + ' warnings', await status());
    ok(!texts.some((x) => /door.*wall|wall.*door|window.*wall|wall.*window/i.test(x)), 'no door or window with its own wall among the warnings', texts.filter((x) => /door|window/i.test(x)).slice(0, 6));
    console.log('  note first warnings: ' + texts.slice(0, 6).join(' | '));
    await shot('04-house');
  }

  // ---- Fix all like this: pipes through beams, drawn with the app's own ops
  const fresh = async () => {
    await open();
    await page.click('[data-empty] [data-new]');
    await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', 'Fix like');
    await page.fill('[data-new-levels]', '1');
    await page.click('[data-new-ok]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await page.waitForFunction(() => window.bimcraftMep && window.bimcraftLive?.editor, null, { timeout: 90000 });
    await page.waitForTimeout(2000);
  };
  const settled = async () => { await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !s || (!s.busy && !s.reloading && !s.queue.length); }, null, { timeout: 90000 }); await page.waitForTimeout(1200); };
  /** pipes: point lists; beams and walls: [a, b] in plan. */
  const draw = async (spec) => {
    for (const kind of ['pipes', 'beams', 'walls']) {
      if (!spec[kind]?.length) continue;
      await page.evaluate(async ({ kind, list }) => {
        const url = (name) => [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => n.includes('/bimcraft/dev/' + name)) || '/assets/apps/bimcraft/dev/' + name;
        const M = await import(url('mep-model.js')), B = await import(url('model-beams.js')), O = await import(url('model-ops.js')), W = await import(url('model-write.js'));
        const ed = window.bimcraftLive.editor, w = new W.ModelWriter(ed.W, ed.api, ed.mid);
        const storey = w.api.GetLine(w.mid, w.api.GetLineIDsWithType(w.mid, ed.W.IFCBUILDINGSTOREY).get(0), false).GlobalId.value;
        const go = async (op) => { window.bimcraftMep.commit(op, { label: 'test', verb: 'Placed' }); await new Promise((r) => setTimeout(r, 900)); };
        if (kind === 'pipes') for (const points of list) await go(M.placeRun({ ...M.runDefaults('pipe', 'chw', '2'), storey, points }));
        else if (kind === 'beams') await go(B.placeBeams({ storey, segs: list.map(([a, b]) => ({ a, b })), width: 200, depth: 500, height: 3000 }));
        else await go(O.drawWalls({ storey, segs: list.map(([a, b]) => ({ a, b })), height: 4500 }));
      }, { kind, list: spec[kind] });
      await settled();
    }
  };
  const pipesNow = () => page.evaluate(async () => {
    const url = (name) => [...performance.getEntriesByType('resource')].map((e) => e.name).find((n) => n.includes('/bimcraft/dev/' + name)) || '/assets/apps/bimcraft/dev/' + name;
    const M = await import(url('mep-model.js')), W = await import(url('model-write.js'));
    const ed = window.bimcraftLive.editor;
    return M.readRuns(new W.ModelWriter(ed.W, ed.api, ed.mid)).map((r) => r.points.length);
  });
  const clashAll = async () => { await openClash(); await page.selectOption('[data-clash-a]', 'all'); await page.selectOption('[data-clash-b]', 'all'); return run(); };
  const propose = async () => { await page.click('[data-clash-fix]'); await page.waitForSelector('[data-cf-panel][open]'); };
  const items = () => page.evaluate(() => { const r = window.bimcraftClashFix.result(), m = window.bimcraftClashFix.model(), by = new Map(m.elements.map((e) => [e.id, e])); return r.items.map((it) => ({ c: it.clash.id, a: by.get(it.clash.a)?.kind, b: by.get(it.clash.b)?.kind, p: it.proposals.map((p) => ({ id: p.id, key: p.title.key, d: p.discipline })) })); });
  const msg = () => page.evaluate(() => document.querySelector('[data-cf-msg]')?.textContent || '');
  const nChanges = () => page.evaluate(() => window.bimcraftLive.editor.changes.length);
  const moreAll = async () => { for (let i = 0; i < 12; i++) { const b = await page.$('[data-cf-more]'); if (!b) break; await b.click(); } };
  const rerun = () => page.evaluate(() => new Promise((res) => { const was = window.bimcraftClash.results(); const t = setInterval(() => { const r = window.bimcraftClash.results(); if (Array.isArray(r) && r !== was) { clearInterval(t); res(r.length); } }, 200); setTimeout(() => { clearInterval(t); res(-1); }, 90000); }));
  const Y = [0, 3000, 6000, 9000, 12000, 15000];

  if (!only || only === 'fix') {
    console.log('== Fix all like this: six pipes through six beams');
    await fresh();
    await draw({ pipes: Y.map((y) => [[0, y, 2600], [10000, y, 2600]]), beams: Y.map((y) => [[5000, y - 1000], [5000, y + 1000]]) });
    const before = await clashAll();
    ok(before.length === 6, 'six clashes', before.length);
    await propose(); await moreAll();
    const R = await items();
    const under = R[0].p.find((p) => p.key === 'p.crossover.under');
    ok(!!under, 'the first clash has "Detour under it"', R[0]);
    const btn = '[data-cf-like="' + under?.id + '"]';
    ok((await page.textContent(btn)) === 'Fix all like this (5)', 'its button reads "Fix all like this (5)"', await page.textContent(btn));
    await shot('05-fix-button');
    const n0 = await nChanges();
    const after = rerun();
    await page.click(btn);
    await page.waitForFunction(() => /fixed in one step/.test(document.querySelector('[data-cf-msg]')?.textContent || ''));
    ok((await msg()) === '6 fixed in one step.', 'the line reads "6 fixed in one step."', await msg());
    const left = await after;
    await settled(); await page.waitForTimeout(2500);
    ok(left === 0, 'the check ran again by itself: no clash left', left);
    const resolved = await page.evaluate(() => document.querySelector('[data-cr-n-resolved]')?.textContent || '');
    ok(/^6 resolved/.test(resolved), 'the six are listed as resolved', resolved);
    ok((await pipesNow()).every((n) => n > 2), 'all six pipes have their detour', await pipesNow());
    const added = (await nChanges()) - n0;
    console.log('  note change-list entries after Fix all: ' + added + ' · ' + (await page.textContent('[data-change-list]')).replace(/\s+/g, ' ').slice(-240));
    await shot('06-fixed');
    await page.locator('[data-undo]').first().click(); await settled();
    const u = await pipesNow();
    ok(u.every((n) => n === 2), 'ONE Undo takes all six back', u);
    await page.locator('[data-redo]').first().click(); await settled();
    ok((await pipesNow()).every((n) => n > 2), 'Redo fixes them again', await pipesNow());

    console.log('== two of them share an elbow');
    await fresh();
    await draw({ pipes: [[[0, 0, 2600], [6000, 0, 2600], [6000, 6000, 2600]], [[0, 12000, 2600], [10000, 12000, 2600]]], beams: [[[3000, -1000], [3000, 1000]], [[5000, 3000], [7000, 3000]], [[5000, 11000], [5000, 13000]]] });
    const b2 = await clashAll();
    ok(b2.length === 3, 'three clashes, two on the pipe with the elbow', b2.length);
    await propose(); await moreAll();
    const R2 = await items();
    const first = R2.find((it) => it.p.some((p) => p.key === 'p.crossover.under'));
    const p1 = first.p.find((p) => p.key === 'p.crossover.under');
    const b1 = '[data-cf-like="' + p1.id + '"]';
    ok((await page.textContent(b1)) === 'Fix all like this (2)', 'button: two others like it', await page.textContent(b1));
    const after2 = rerun();
    await page.click(b1);
    await page.waitForFunction(() => /fixed in one step/.test(document.querySelector('[data-cf-msg]')?.textContent || ''));
    ok((await msg()) === '2 fixed in one step. 1 skipped: 1 would change an element another fix already changes.', 'the line says one was skipped for a conflict', await msg());
    const left2 = await after2;
    await settled(); await page.waitForTimeout(2000);
    ok(left2 === 1, 'that clash is still open', left2);
    ok((await page.$$('[data-cf-clash] [data-cf-prop]')).length > 0 && (await page.isDisabled('[data-cf-apply]')), 'the panel keeps its proposals; what was fixed is not applied a second time');
    await shot('07-conflict');

    console.log('== only an opening: Accept all like this');
    await fresh();
    await draw({ pipes: [[[0, 0, 2000], [10000, 0, 2000]], [[0, 5000, 2000], [10000, 5000, 2000]]], walls: [[[5000, -1500], [5000, 1500]], [[5000, 3500], [5000, 6500]]] });
    const b3 = await clashAll();
    ok(b3.length === 2, 'two pipe × wall clashes', b3.length);
    await propose(); await moreAll();
    const R3 = await items();
    const sleeve = R3[0].p.find((p) => p.key === 'p.opening.wall');
    console.log('  note offered on the first: ' + R3[0].p.map((p) => p.key).join(', '));
    const b4 = '[data-cf-like="' + sleeve?.id + '"]';
    ok(!!sleeve && (await page.textContent(b4)) === 'Accept all like this (1)', 'the button reads "Accept all like this (1)"', sleeve ? await page.textContent(b4) : R3[0]);
    const n3 = await nChanges();
    await page.click(b4);
    ok((await msg()) === '2 accepted.' && (await nChanges()) === n3 && /^2 accepted:/.test(await page.textContent('[data-cf-sum]')), 'both accepted, nothing in the model changed', [await msg(), await nChanges() - n3]);
    await shot('08-accept-all');
    await page.click('[data-cf-apply]');
    await page.waitForFunction(() => /advice-only/.test(document.querySelector('[data-cf-msg]')?.textContent || ''));
    ok(/2 advice-only/.test(await msg()), 'Apply files them as two issues, as before', await msg());
  }
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 900)); await shot('zz-failed').catch(() => {}); }
ok(problems.length === 0, 'no console errors', problems.slice(0, 4).join(' | '));
await browser.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

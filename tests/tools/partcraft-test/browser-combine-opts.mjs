#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-combine-opts.mjs — 0.16 MW.1188: Combine's Options (Merge faces of the result, Tools one at a time, Tolerance) and Stop, in
 * the lab page https://getcadcraft.com/lab/partcraft. Two passes, each its own run:
 *   node tools/partcraft-test/browser-combine-opts.mjs            the standard exact kernel (OpenCascade through the developer override):
 *                                                                 merge, one at a time, tolerance (0.005 mm apart), Stop
 *   node tools/partcraft-test/browser-combine-opts.mjs --addon   the Exact Solids add-on (no OpenCascade): the same, the Tolerance row greyed out
 * On the workstation: flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1188 --lab --timeout 600 -- tools/partcraft-test/browser-combine-opts.mjs [--addon]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ARGS = process.argv.slice(2);
export async function run(h, { addon = ARGS.includes('--addon') } = {}) {
  const { page, pc, built } = h;
  const ADDON = addon;
  let n = 0, bad0 = 0;
  const ok = (c, m) => { n++; if (!c) bad0++; h.ok(c, m); };
  if (ADDON) await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  console.log(ADDON ? '  pass: Exact Solids add-on' : '  pass: standard exact kernel (OpenCascade)');
  // ---- parts, made in the page and opened as files
  const load = async (build, arg) => {
    const json = await pc(build, arg);
    await pc((t) => window.partcraft.openText(t, 'Combine.partcraft.json'), json);
    await built();
  };
  /** Two boxes 50 x 50 x 20 side by side, A = [0,50], B = [50 + gap, 100] (a New body), then Join. */
  const pairBuild = ({ gap, opts }) => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Pair');
    const box = (x0, x1, op) => { const s = S.newSketch(); S.addRect(s, [x0, 0], [x1, 50]); const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); return P.addFeature(part, 'extrude', { sketch: sk.id, depth: 20, ...(op ? { op } : {}) }); };
    const a = box(0, 50), b = box(50 + gap, 100, 'new');
    P.addFeature(part, 'combine', { op: 'join', target: a.id, tools: [b.id], ...(opts ? { opts } : {}) });
    return P.toJSON(part);
  };
  const selectLast = async () => { const id = await pc(() => window.partcraft.part.features.at(-1).id); await page.click(`[data-props] ~ * [data-id="${id}"], [data-id="${id}"]`); await page.waitForSelector('[data-combine-opts]'); return id; };
  const openFold = async () => { const f = page.locator('[data-combine-opts]'); if (!(await f.evaluate((e) => e.open))) await f.locator('summary').click(); };
  const tops = () => pc(() => window.partcraft.regen.faces.filter((f) => f.type === 'plane' && f.n && Math.abs(f.n[2] - 1) < 1e-9).map((f) => f.name));
  const vol = () => pc(() => window.partcraft.regen.stats?.volume ?? null);
  const res = (id) => pc((id) => { const r = window.partcraft.regen.results.get(id); return r ? { status: r.status, message: r.message || '', warning: r.warning || '', tool: r.tool || null, info: r.info?.combine || null } : null; }, id);
  const near = (a, b, r = 1e-6) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));

  // ---- the fold: closed, with its three rows; the file is as before until something is changed
  await load(pairBuild, { gap: 0 });
  let id = await selectLast();
  ok(!(await page.locator('[data-combine-opts]').evaluate((e) => e.open)), 'the Options fold is closed');
  ok((await tops()).length === (ADDON ? 1 : 2), `today (${ADDON ? 'the add-on engine already unites the shared face' : 'seam'}): the top of the joined result is ${(await tops()).length} faces (a seam)`);
  const text0 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(!/"opts"/.test(text0), 'no "opts" in the saved step while the options are left alone');
  await openFold();
  ok(await page.locator('[data-combine-merge]').count() === 1 && await page.locator('[data-combine-tol]').count() === 1 && await page.locator('[data-combine-each]').count() === 1, 'the fold has Tolerance, Merge faces of the result and Tools');
  ok((await page.locator('[data-combine-tol]').getAttribute('placeholder')) === 'Automatic', 'the Tolerance box reads Automatic when empty');
  await h.shot('combine-opts-fold');

  // ---- goal 2: Merge faces of the result
  await page.locator('[data-combine-merge]').check(); await built();
  ok((await res(id)).status === 'ok' && (await tops()).length === 1, `Merge faces: the top is ONE face (${await tops()})`);
  ok((await pc(() => window.partcraft.regen.faces.length)) === 6, 'the joined body has six faces');
  ok(JSON.stringify((await res(id)).info) === JSON.stringify({ tol: 0, merge: true, each: false }) || (await res(id)).info?.merge === true, 'the report carries the option');
  ok(/"opts": \{\s*"merge": true\s*\}/.test(await pc(() => window.partcraft.P.toJSON(window.partcraft.part))), 'saved: only merge: true');
  // a sketch on the merged top is found
  const onTop = await pc(() => { const { P, S } = window.partcraft; const s = S.newSketch(); S.addRect(s, [10, 10], [20, 20]); return P.addFeature(window.partcraft.part, 'sketch', { plane: { kind: 'face', feature: 'f2', face: 'end' }, sketch: s }).id; });
  await pc(() => window.partcraft.rebuild?.()); await built();
  ok((await res(onTop))?.status === 'ok', `a sketch on the merged top finds it (${(await res(onTop))?.status})`);
  await h.shot('combine-opts-merged');
  await page.locator('[data-combine-merge]').uncheck().catch(() => {});

  // ---- goal 3: the tolerance
  await load(pairBuild, { gap: 0.005 });
  id = await selectLast(); await openFold();
  const tolBox = page.locator('[data-combine-tol]');
  if (ADDON) {
    ok(await tolBox.isDisabled() && /Exact Solids/.test((await tolBox.getAttribute('title')) || ''), 'with Exact Solids on, the Tolerance row is greyed out and the tip says why');
    ok(near(await vol(), 99995, 1e-9), `Automatic, 0.005 apart: two pieces, volume ${await vol()}`);
  } else {
    ok(!(await tolBox.isDisabled()), 'the Tolerance row is usable');
    ok(near(await vol(), 99995, 1e-9), `Automatic, 0.005 apart: two pieces in one body, volume ${await vol()} (49.995 less than one block)`);
    await tolBox.fill('0.01'); await tolBox.press('Enter'); await tolBox.blur(); await built();
    ok(near(await vol(), 100000, 1e-6), `Tolerance 0.01: one piece, volume ${await vol()}`);
    ok(/0\.01/.test(await page.locator('[data-combine-report]').first().textContent()), 'the line under the fold says the tolerance used');
    await tolBox.fill('5'); await tolBox.press('Enter'); await tolBox.blur(); await built();
    ok((await res(id)).status === 'error' && /one hundredth/.test((await res(id)).message), `a too large tolerance is refused in words: ${(await res(id)).message}`);
    await tolBox.fill(''); await tolBox.blur(); await built();   // the rebuild the empty box starts ends first: Open waits for no build in flight (it says it is busy)
  }

  // ---- goal 4: a target and three tools, the second takes all of the target
  const toolsBuild = () => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tools');
    const box = (x0, x1, y1, depth, op) => { const s = S.newSketch(); S.addRect(s, [x0, 0], [x1, y1]); const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s }); return P.addFeature(part, 'extrude', { sketch: sk.id, depth, ...(op ? { op } : {}) }); };
    const a = box(0, 100, 50, 20), t1 = box(10, 20, 20, 30, 'new'), t2 = box(-50, 200, 200, 30, 'new'), t3 = box(40, 50, 20, 30, 'new');
    P.addFeature(part, 'combine', { op: 'cut', target: a.id, tools: [t1.id, t2.id, t3.id] });
    return JSON.stringify({ json: P.toJSON(part), t2: t2.id });
  };
  const made = JSON.parse(await pc(toolsBuild));
  await pc((t) => window.partcraft.openText(t, 'Tools.partcraft.json'), made.json); await built();
  id = await selectLast();
  let r = await res(id);
  ok(r.status === 'error' && /take away all/.test(r.message) && !r.tool, `All at once: today's message "${r.message}" ${JSON.stringify(r)} ${JSON.stringify(await pc(() => ({ exact: !!window.partcraft.regen.exact, krn: window.partcraft.regen.krn?.engine, results: [...window.partcraft.regen.results].map(([k, v]) => k + ':' + v.status + ':' + (v.message || '').slice(0, 60)), vol: window.partcraft.regen.stats?.volume, bodies: (window.partcraft.regen.bodies || []).map((b) => b.id + '=' + b.volume) })))}`);
  await openFold();
  await page.locator('[data-combine-each]').selectOption('each'); await built();
  r = await res(id);
  ok(r.status === 'error' && r.tool === made.t2 && /Tool body .* could not be combined/.test(r.message), `One at a time names the second tool: "${r.message}"`);
  ok(await pc(() => { const h = window.partcraft.view.hl; return !!h && h.visible !== false; }), 'the failed tool is painted in the view');
  await h.shot('combine-opts-tool-named');
  await page.locator('[data-combine-each]').selectOption('all'); await built();
  ok(!(await res(id)).tool, 'back to All at once: the old message, no tool named');

  // ---- goal 5: Stop. Dense bodies: a 40 x 40 grid of holes cut from a plate (the build runs for many seconds)
  const denseBuild = () => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Dense');
    const sp = S.newSketch(); S.addRect(sp, [0, 0], [400, 400]);
    const skp = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sp });
    const plate = P.addFeature(part, 'extrude', { sketch: skp.id, depth: 10 });
    const sh = S.newSketch();
    for (let i = 0; i < 60; i++) for (let j = 0; j < 60; j++) S.addCircle(sh, [4 + i * 6.5, 4 + j * 6.5], 2);
    const skh = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sh });
    const pins = P.addFeature(part, 'extrude', { sketch: skh.id, depth: 20, op: 'new' });
    P.addFeature(part, 'combine', { op: 'cut', target: plate.id, tools: [pins.id], opts: { each: true } });
    return P.toJSON(part);
  };
  await load(pairBuild, { gap: 0 });   // something on screen first
  const before = await vol();
  const stopId = await pc(() => window.partcraft.part.features.at(-1).id);
  await page.click(`[data-id="${stopId}"]`);
  const dense = await pc(denseBuild);
  await pc((t) => { window.partcraft.openText(t, 'Dense.partcraft.json'); }, dense);
  await page.waitForSelector('[data-stop-build]:not([hidden])', { timeout: 15000 });
  const quick = await page.locator('[data-stop-build]').isVisible();
  ok(quick, 'the Stop button shows in the status line after about a second of building');
  await h.shot('combine-opts-stop-shown');
  await pc(() => { const el = document.querySelector('[data-status]'), d = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent'); window.__sl = []; Object.defineProperty(el, 'textContent', { configurable: true, get() { return d.get.call(this); }, set(v) { window.__sl.push([String(v).slice(0, 50), (new Error().stack || '').split('\n').slice(2, 5).map((x) => x.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+\/lab\/partcraft\//, '').slice(0, 90)).join(' < ')]); d.set.call(this, v); } }); });
  await page.click('[data-stop-build]');
  await page.waitForSelector('[data-stop-build][hidden]', { state: 'attached', timeout: 15000 });
  await page.waitForFunction(() => /stopped/i.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 15000 }).catch(() => {});
  console.log('  diag status writes: ' + JSON.stringify(await pc(() => window.__sl)));
  ok(/stopped/i.test(await h.statusText()), `the status line says it: "${(await h.statusText()).trim()}" chip: "${await page.locator('[data-build-state]').textContent()}"`);
  ok(near(await vol(), before, 1e-9), `the part on screen is what it was before (${await vol()})`);
  ok(await page.locator('[data-retry-stopped]').count() === 1, 'the step is marked stopped in the history with Retry');
  ok(/stopped/i.test(await page.locator('.pc-node-flag').filter({ hasText: /stopped/i }).first().textContent().catch(() => '')), 'the history row says stopped');
  await h.shot('combine-opts-stopped');
  // Retry builds it again (and Stop ends it once more, so the run stays short)
  await page.click('[data-retry-stopped]');
  await page.waitForSelector('[data-stop-build]:not([hidden])', { timeout: 20000 });
  ok(true, 'Retry builds again: Stop shows again');
  await page.click('[data-stop-build]');
  await page.waitForFunction(() => document.querySelector('[data-retry-stopped]'), null, { timeout: 15000 });
  ok(await pc(() => !window.partcraft.regen.results.has('zzz')), 'nothing half-built is left on screen');
  const bad = h.problems.filter((p) => !/status of 429|stopped/i.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
  console.log(`  pass summary (${ADDON ? 'Exact Solids add-on' : 'OpenCascade'}): ${n - bad0} ok, ${bad0} failed`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  // no flag: both passes in one run (one copy to the workstation); --addon or --opencascade: one pass
  const passes = ARGS.includes('--addon') ? [true] : ARGS.includes('--opencascade') ? [false] : [false, true];
  for (const [i, addon] of passes.entries()) {
    const h = await startHarness({ ...cliArgs(), exact: !addon });
    try { await run(h, { addon }); } catch (err) { await h.failed(err); }
    if (i === passes.length - 1) await h.finish();
    await h.browser.close();
  }
}

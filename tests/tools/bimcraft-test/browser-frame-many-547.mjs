#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with:
/* i18n-ignore-file — developer test. */
/**
 * browser-frame-many-547.mjs (0.14 MW.547): frame analysis ends, feet and loads for SEVERAL picked members, in the lab, headless, real clicks.
 *   tools/gpu-remote/run.sh --session fm547 --lab -- tools/bimcraft-test/browser-frame-many-547.mjs     (or on the VPS: node ... [--shots <dir>])
 * Portal frame (2 bays of 6 m); pick 3 rafters + 2 columns; Start/Far end Pinned in one change; Mixed after one differs; feet; one undo; a line load on 3 beams; the run changes.
 * Then (0.15) the dragged point load: 10 kN on a 6 m eave beam, its handle dragged to the middle in the 3D view, run, Undo, typed distance, feet.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : path.join(REPO, 'tmp/shots/frame-many-547');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { if (!localStorage.getItem('cc-newhere')) localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cadcraft.assistants.bimcraft', JSON.stringify({ enabled: true, groups: ['read', 'edit'] })); const st = JSON.parse(localStorage.getItem('bimcraft.settings') || '{}'); st.assistants = { ...(st.assistants || {}), enabled: true, groups: ['read', 'edit'] }; localStorage.setItem('bimcraft.settings', JSON.stringify(st)); } catch (e) { /* none */ } });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const names = () => page.evaluate(async () => {
  const ed = window.bimcraftStructure.api.ed();
  const AB = await import('/assets/apps/bimcraft/dev/analysis-bim.js');
  const r = AB.readFrameElements(ed.W, ed.api, ed.mid);
  return r.elements.map((e) => ({ name: e.name, gid: e.gid, type: e.type }));
});
const pick = (list) => page.evaluate((n) => { const keys = n.map((x) => window.bimcraftKeys(x)); if (keys.some((k) => k == null)) return { err: 'unknown ' + n.join(',') }; window.bimcraftVis.pick(keys); return { selected: keys.length }; }, list);
const val = (sel) => page.inputValue(sel).catch(() => null);
const reactions = () => page.evaluate(() => document.querySelector('[data-fa-reactions]')?.textContent || '');
const run = async () => {
  await page.click('[data-fa-run]');
  await page.waitForFunction(() => /Analy[sz]ed \d+ members/i.test(document.querySelector('[data-status]')?.textContent || '') || document.querySelector('[data-fa-error]'), null, { timeout: 90000 });
  await page.waitForTimeout(800);
  if (await page.locator('[data-fa-error]').count()) return 'ERROR ' + await page.textContent('[data-fa-error]');
  return await page.locator('[data-fa-summary]').count() ? await page.textContent('[data-fa-summary]') : 'ERROR no summary: ' + await page.textContent('[data-status]');
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Shed'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '4000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  if (!(await page.isVisible('[data-portal-frame]'))) await page.click('[data-res-tools] > summary');
  await page.click('[data-portal-frame]');
  await page.waitForSelector('[data-pf-dlg][open]');
  await page.click('[data-pf-new]');
  await page.waitForSelector('[data-pf-field="span"]');
  await page.fill('[data-pf-field="bays"]', '2'); await page.fill('[data-pf-field="bay"]', '6000 mm'); await page.press('[data-pf-field="bay"]', 'Tab');
  await page.click('[data-pf-apply]');
  await page.waitForSelector('[data-pf-dlg]', { state: 'detached' });
  await settled();
  const els = await names();
  const rafters = els.filter((e) => /^Rafter /.test(e.name)).slice(0, 3), cols = els.filter((e) => /^Column /.test(e.name)).slice(0, 2);
  ok(rafters.length === 3 && cols.length === 2, 'the frame has rafters and columns to pick', { r: rafters.length, c: cols.length });
  await page.click('[data-rtab="analysis"]');
  await page.waitForSelector('[data-fa-run]');
  const sum0 = await run();
  ok(!/ERROR/.test(sum0), 'the first run works: ' + sum0.slice(0, 80));
  const rep0 = await reactions();
  // 1. three rafters: Start and Far end Pinned
  const r1 = await pick(rafters.map((e) => e.name));
  ok(!r1.err, 'selection_set took 3 rafters', r1);
  await page.waitForSelector('[data-fa-end="start"]', { timeout: 15000 });
  ok(/3/.test(await page.locator('.fa-row:has([data-fa-end="start"]) .fa-lead').first().textContent()), 'the Ends line shows the count: ' + (await page.locator('.fa-row:has([data-fa-end="start"]) .fa-lead').first().textContent()));
  const v0 = [await val('[data-fa-end="start"]'), await val('[data-fa-end="end"]')];
  ok(v0.every((v) => v !== 'mixed'), 'all three alike: no Mixed', v0);
  await page.selectOption('[data-fa-end="start"]', 'pinned');
  await page.waitForTimeout(400);
  await page.selectOption('[data-fa-end="end"]', 'pinned');
  await page.waitForTimeout(400);
  ok(await val('[data-fa-end="start"]') === 'pinned' && await val('[data-fa-end="end"]') === 'pinned', 'Start and Far end read Pinned for the 3');
  for (const r of rafters) { await pick([r.name]); await page.waitForTimeout(300); ok(await val('[data-fa-end="start"]') === 'pinned' && await val('[data-fa-end="end"]') === 'pinned', r.name + ' alone: pinned both ends'); }
  await shot('01-pinned');
  const sum1 = await run();
  const rep1 = await reactions();
  ok(!/ERROR/.test(sum1), 'the run after the change works: ' + sum1.slice(0, 60));
  // 2. Mixed
  await pick([rafters[0].name]); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-end="end"]', 'rule'); await page.waitForTimeout(300);
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'mixed' && await val('[data-fa-end="start"]') === 'pinned', 'Far end shows Mixed when they differ, Start still Pinned');
  // 3. one undo for the several-member change
  await page.selectOption('[data-fa-end="end"]', 'rigid'); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'rigid', 'choosing Rigid writes all three');
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); });
  await page.waitForTimeout(600);
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-end="end"]') === 'mixed', 'one undo takes all three back (Mixed again)', await val('[data-fa-end="end"]'));
  // 4. columns: different feet -> Mixed -> Pinned
  await pick([cols[0].name]); await page.waitForTimeout(300);
  await page.waitForSelector('[data-fa-base]');
  await page.selectOption('[data-fa-base]', 'fixed'); await page.waitForTimeout(300);
  await pick([cols[1].name]); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-base]', 'pinned'); await page.waitForTimeout(300);
  await pick(cols.map((e) => e.name)); await page.waitForTimeout(400);
  ok(await val('[data-fa-base]') === 'mixed', 'Foot shows Mixed for two columns that differ');
  await page.selectOption('[data-fa-base]', 'pinned'); await page.waitForTimeout(400);
  ok(await val('[data-fa-base]') === 'pinned', 'Foot Pinned written to both');
  await pick([cols[0].name]); await page.waitForTimeout(300);
  ok(await val('[data-fa-base]') === 'pinned', 'the first column alone is pinned too');
  await shot('02-feet');
  // 5. a line load on three picked beams at once
  await pick(rafters.map((e) => e.name)); await page.waitForTimeout(400);
  await page.fill('[data-fa-load="value"]', '12');
  await page.click('[data-fa-load-add]');
  await page.waitForTimeout(600);
  const status = await page.textContent('[data-status]');
  ok(/3/.test(status), 'the load went on 3 members: ' + status);
  const sum2 = await run();
  const rep2 = await reactions();
  ok(!/ERROR/.test(sum2) && rep2 !== rep1, 'the run with the new load changes the reactions');
  await shot('03-load');
  // 6. the dragged point load (0.15): a 6 m beam, pinned, 10 kN at 1 m
  await page.evaluate(async () => { const U = await import('/assets/apps/bimcraft/dev/model-units.js'); U.setDisplayUnits('m'); window.dispatchEvent(new CustomEvent('bimcraft-units')); });
  const lengths = await page.evaluate(() => { const p = window.bimcraftAnalysis.panel, m = p.result.frame.model, at = new Map(m.nodes.map((n) => [n.id, n])); const out = {}; for (const x of m.members) { const i = at.get(x.i), j = at.get(x.j), g = x.id.replace(/\.\d+$/, ''); out[g] = (out[g] || 0) + Math.hypot(j.x - i.x, j.y - i.y, j.z - i.z); } return out; });
  const beam = els.find((e) => e.type === 'beam' && !/^Rafter /.test(e.name) && Math.abs(lengths[e.gid] - 6000) < 1);
  ok(!!beam, 'a beam of exactly 6 m: ' + beam?.name, Object.values(lengths).slice(0, 20));
  await pick([beam.name]); await page.waitForTimeout(400);
  await page.selectOption('[data-fa-end="start"]', 'pinned'); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-end="end"]', 'pinned'); await page.waitForTimeout(300);
  await page.selectOption('[data-fa-load="kind"]', 'point'); await page.waitForTimeout(300);
  await page.fill('[data-fa-load="value"]', '10'); await page.fill('[data-fa-load="a"]', '1');
  await page.click('[data-fa-load-add]'); await page.waitForTimeout(600);
  const at = () => page.locator('[data-fa-point-at]').first().inputValue();
  ok(await at() === '1', 'the list has the distance field: 1 (m)', await at());
  /** Where the member's |My| peaks, mm along it, and how large (kNm). */
  const peak = () => page.evaluate(async (gid) => {
    const S = await import('/assets/apps/bimcraft/dev/frame/frame-solve.js'), r = window.bimcraftAnalysis.panel.result, sol = r.sol;
    const key = Object.keys(sol.results).find((k) => k.startsWith('combo:')) || Object.keys(sol.results)[0];
    const k = sol.prep.mem.findIndex((_, i) => r.frame.model.members[i].id === gid), d = S.diagram(sol.prep, sol.results[key], k, 24);
    let b = 0; d.My.forEach((v, i) => { if (Math.abs(v) > Math.abs(d.My[b])) b = i; });
    return { x: d.x[b], M: Math.abs(d.My[b]) / 1e6 };
  }, beam.gid);
  await run();
  const p0 = await peak();
  ok(Math.abs(p0.x - 1000) < 200, 'before the drag the moment peaks near 1 m', p0);
  await page.click('[data-model-layout="3d"]'); await page.waitForTimeout(600);
  await page.click('[data-view="iso"]').catch(() => {});
  await page.waitForTimeout(900);
  // the one point load on the frame
  const handle = () => page.evaluate(() => window.bimcraftLoadHandles()[0] || null);
  await page.waitForFunction(() => window.bimcraftLoadHandles().length > 0, null, { timeout: 8000 }).catch(() => {});
  console.log('  handles ' + JSON.stringify(await page.evaluate(() => ({ list: window.bimcraftLoadHandles(), dom: document.querySelectorAll('.fa-load-handle').length }))));
  let h = await handle();
  ok(await page.locator('.fa-load-handle').count() >= 1 && !!h?.at, 'the 3D view shows a handle for the point load', h);
  const top = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.className, h.at);
  ok(/fa-load-handle/.test(top), 'the handle is on top at its place', top);
  await shot('04-handle');
  await page.mouse.move(h.at.x, h.at.y); await page.mouse.down();
  await page.mouse.move((h.at.x + h.mid.x) / 2, (h.at.y + h.mid.y) / 2, { steps: 4 });
  const during = await at();
  ok(Number(during) > 1 && Number(during) < 3, 'the field follows while dragging', during);
  await page.mouse.move(h.mid.x + 3, h.mid.y + 2, { steps: 4 });
  ok(await at() === '3', 'near the middle it snaps: the field reads 3 (m)', await at());
  await page.mouse.up(); await page.waitForTimeout(900);
  const h1 = await handle();
  ok(await at() === '3' && Math.abs(h1.a - h1.L / 2) < 0.01, 'released: the load is stored at 3 m', h1);
  ok(Math.hypot(h1.mid.x - h.mid.x, h1.mid.y - h.mid.y) < 1, 'neither the beam nor the camera moved', { was: h.mid, is: h1.mid });
  await shot('05-middle');
  await run();
  const p1 = await peak();
  ok(Math.abs(p1.x - h1.L / 2) < 130 && p1.M > p0.M, 'the run: the moment peak moved to the middle', p1);
  await page.evaluate(() => { document.querySelector('[data-act="undo"]')?.click(); });
  await page.waitForTimeout(900);
  await pick([beam.name]); await page.waitForTimeout(500);
  ok(await at() === '1' && (await handle()).a === 1000, 'one Undo puts the load back at 1 m', await at());
  await page.fill('[data-fa-point-at]', '2.5'); await page.press('[data-fa-point-at]', 'Tab'); await page.waitForTimeout(900);
  ok(await at() === '2.5' && (await handle()).a === 2500, 'typing in the field moves the load and the handle', await at());
  await page.fill('[data-fa-point-at]', '9'); await page.press('[data-fa-point-at]', 'Tab'); await page.waitForTimeout(600);
  ok(await at() === '2.5' && /0/.test(await page.textContent('[data-status]')), 'a distance off the member is refused: ' + await page.textContent('[data-status]'));
  h = await handle();
  await page.mouse.move(h.at.x, h.at.y); await page.mouse.down(); await page.mouse.move(h.mid.x + 40, h.mid.y + 10, { steps: 4 }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(600);
  ok(await at() === '2.5' && (await handle()).a === 2500, 'Escape during a drag leaves the load where it was', await at());
  await page.evaluate(async () => { const U = await import('/assets/apps/bimcraft/dev/model-units.js'); U.setDisplayUnits('ftin'); window.dispatchEvent(new CustomEvent('bimcraft-units')); });
  await page.waitForTimeout(800);
  h = await handle();
  await page.mouse.move(h.at.x, h.at.y); await page.mouse.down(); await page.mouse.move(h.mid.x, h.mid.y, { steps: 6 });
  const ft = await at();
  await page.mouse.up(); await page.waitForTimeout(800);
  ok(/^9'[- ]?10/.test(ft) && Math.abs((await handle()).a - h.L / 2) < 0.01, 'in feet the middle reads 9 ft 10 in: ' + ft);
  await shot('06-feet');
  await page.click('[data-rtab="props"]').catch(() => {}); await page.waitForTimeout(500);
  ok(await page.locator('.fa-load-handle:visible').count() === 0, 'leaving the Analysis tab takes the handles away');
  ok(problems.length === 0, 'no console error', problems.slice(0, 3));
  // 7. DetailCraft mounts the same panel (no handle there: the typed distance only)
  await page.goto(BASE + '/lab/detailcraft?space=paper', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.detailcraft && window.detailcraft.view, null, { timeout: 60000 });
  await page.evaluate(() => window.detailcraft.act('sample'));
  await page.waitForFunction(() => window.detailcraft.built.parts.length === 25);
  await page.click('[data-tab="analysis"]');
  const dbeam = await page.evaluate(() => window.detailcraft.model.state.members.find((m) => m.type === 'beam').id);
  await page.evaluate((id) => window.detailcraft.select({ kind: 'member', id }), dbeam);
  await page.waitForFunction(() => !document.querySelector('[data-fa-load-add]').disabled);
  await page.selectOption('[data-fa-load="kind"]', 'point');
  await page.fill('[data-fa-load="value"]', '10'); await page.fill('[data-fa-load="a"]', '1000');
  await page.click('[data-fa-load-add]'); await page.waitForTimeout(600);
  ok(await val('[data-fa-point-at]') === '1000', 'DetailCraft: the panel mounts and lists the point load with its distance (mm)', await val('[data-fa-point-at]'));
  await page.fill('[data-fa-point-at]', '1500'); await page.press('[data-fa-point-at]', 'Tab'); await page.waitForTimeout(600);
  ok(await val('[data-fa-point-at]') === '1500' && await page.locator('.fa-load-handle').count() === 0, 'DetailCraft: a typed distance is stored; no handle');
  await shot('07-detailcraft');
  ok(problems.length === 0, 'no console error', problems.slice(0, 3));
} catch (e) { fail++; console.log('  DEBUG', JSON.stringify(await page.evaluate(async () => ({ ends: document.querySelectorAll('[data-fa-end]').length, loads: document.querySelectorAll('[data-fa-load]').length, sel: await window.bimcraftControl.call('selection_get', {}, { client: { name: 'test' } }).then((r) => JSON.stringify(r).slice(0, 300), (x) => String(x)), tab: document.querySelector('[data-rpane=analysis]')?.hidden, txt: (document.querySelector('[data-rpane=analysis]')?.innerText || '').slice(0, 600) })).catch((x) => String(x)))); console.log('  FAIL exception ' + (e.stack || e).toString().split('\n').slice(0, 4).join(' | ')); await shot('err').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

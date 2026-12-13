#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.607: marks for ducts, pipes, air terminals and equipment, and Tag all untagged over several kinds, in the real /lab/bimcraft page.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-tag-services.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import fs from 'node:fs';
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim607', 'mw607');
const { page, ok, shot } = T;
page.setDefaultTimeout(120000); page.setDefaultNavigationTimeout(120000);
const status = () => page.evaluate(() => document.querySelector('[data-status]')?.textContent || '');
const marks = () => page.evaluate(() => window.bimcraftAnnos.marks());
const near = (a, b, e = 2) => Math.abs(a - b) <= e;
try {
  await T.newPlan();
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.tagall'); } catch (e) { /* none */ } });
  console.log('== a door, two duct runs, a short duct, a pipe run, three diffusers, one piece of equipment');
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [6000, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await T.tool('door'); await T.planClick(1500, 0); await T.settled();
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const placed = await page.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map((r) => r.name);
    const mm = '/assets/apps/bimcraft/dev/mep-model.js', ee = '/assets/apps/bimcraft/dev/mep/equipment.js';
    if (!mm || !ee) return { err: 'modules not found', urls: urls.filter((u) => /mep/.test(u)).slice(0, 5) };
    const M = await import(mm), E = await import(ee), st = window.bimcraftPlan.state.data.levels[0].guid, C = window.bimcraftMep.commit;
    const duct = (pts, w, h, system = 'supply') => ({ storey: st, kind: 'duct', system, shape: 'rect', w, h, flow: 0, points: pts, ends: [null, null] });
    await C(M.placeRun(duct([[1000, 3000], [5000, 3000], [5000, 4500]], 600, 300)), { label: 'duct', verb: 'drew' });
    await C(M.placeRun(duct([[1000, 5500], [4000, 6500]], 250, 250, 'return')), { label: 'duct', verb: 'drew' });
    await C(M.placeRun(duct([[1000, 8000], [1400, 8000]], 300, 200)), { label: 'short duct', verb: 'drew' });
    const d = M.runDefaults('pipe', 'san');
    await C(M.placeRun({ storey: st, kind: 'pipe', system: 'san', mat: d.mat, cls: d.cls, size: d.size, slope: d.slope, points: [[7000, 1000], [7000, 5000]], ends: [null, null], insulation: 0 }), { label: 'pipe', verb: 'drew' });
    for (const [x, y] of [[2000, 2000], [3500, 2000], [5000, 2000]]) await C(E.placeEquipment({ storey: st, kind: 'diffuser', values: {}, x, y, z: 2700, rot: 0, tag: '' }), { label: 'diffuser', verb: 'placed' });
    await C(E.placeEquipment({ storey: st, kind: 'boiler', values: {}, x: 9000, y: 2000, z: 0, rot: 0, tag: 'B-1' }), { label: 'boiler', verb: 'placed' });
    return { ok: true };
  });
  ok(placed.ok, 'services placed through the model', placed);
  await T.settled(); await page.waitForTimeout(800);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale *= 0.4; pv.render(); });
  await shot('01-services');
  const svc = await page.evaluate(() => { const S = window.bimcraftPlan.state.data; return { walls: S.walls.length }; });
  ok(svc.walls === 1, 'plan has its wall', svc);

  console.log('== 1. mark a duct by hand');
  await T.tool('tagMark');
    await T.planClick(3000, 3000); await T.settled();
  let M = await marks();
  ok(M.length === 1 && M[0].of === 'duct' && M[0].text === '600×300 SA', 'a duct mark says size and system: ' + M[0]?.text, M);
  const a0 = M[0].handle;
  ok(near(a0[0], 3000, 5) && a0[1] > 3000, 'the mark sits beside the run, at the middle of its longest piece', a0);
  await shot('02-duct-mark');
  console.log('   move the run: the mark follows');
  const moved = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js');
    const run = window.bimcraftMep.state.runs.find((r) => r.kind === 'duct' && Math.round(r.w) === 600);
    if (!run) return { err: 'run not found', n: window.bimcraftMep.state.runs.length, k: window.bimcraftMep.state.runs.slice(0, 4).map((r) => [r.kind, r.w, r.size]) };
    await window.bimcraftMep.commit(M.changeRun(run.guid, { points: run.points.map((q) => [q[0] + 500, q[1] + 300, q[2]]) }), { label: 'move', verb: 'moved' });
    return { ok: true };
  });
  await T.settled(); await page.waitForTimeout(600);
  M = await marks();
  ok(moved.ok && near(M[0].handle[0], a0[0] + 500, 5) && near(M[0].handle[1], a0[1] + 300, 5), 'the mark follows the moved run', [moved, a0, M[0]?.handle]);

  console.log('== 2. Tag all untagged: ducts, pipes, terminals');
  await T.tool('tagAll');
  await page.evaluate(() => { for (const k of ['door', 'window', 'wall', 'fixture', 'equipment']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && c.checked) c.click(); } for (const k of ['duct', 'pipe', 'terminal']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && !c.checked) c.click(); } });
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => document.querySelector('[data-all-info]')?.textContent || '');
  console.log('   info: ' + info);
  ok(/1 pipe\b/.test(info) && /3 air terminals/.test(info) && /[12] ducts?/.test(info) && /short/.test(info), 'the panel counts each kind and the short runs left out', info);
  await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled();
  const st2 = await status();
  M = await marks();
  console.log('   status: ' + st2);
  const by = (k) => M.filter((x) => x.of === k);
  ok(by('duct').length === 2 && by('pipe').length === 1 && by('terminal').length === 3, 'every duct, pipe and terminal now has a mark', M.map((x) => x.of));
  ok(/3 air terminals/.test(st2) && /1 pipe\b/.test(st2), 'the message counts each kind', st2);
  ok(by('pipe')[0].text.includes('SAN') && /%/.test(by('pipe')[0].text), 'a drain pipe says size, system and slope: ' + by('pipe')[0]?.text);
  ok(by('terminal').every((x) => /\S/.test(x.text)), 'terminal marks carry words: ' + by('terminal').map((x) => x.text).join(' | '));
  await shot('03-tag-all');
  await page.keyboard.press('Control+z'); await T.settled();
  M = await marks();
  ok(M.length === 1, 'one Undo removes all of them', M.length);
  await page.keyboard.press('Control+y'); await T.settled();
  ok((await marks()).length === 6, 'Redo brings them back', (await marks()).length);

  console.log('== 3. doors, fixtures and equipment in the same step');
  await page.evaluate(() => { for (const k of ['door', 'fixture', 'equipment']) { const c = document.querySelector('[data-all-' + k + ']'); if (c && !c.checked) c.click(); } });
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('[data-all-ok]').click()); await T.settled();
  M = await marks();
  ok(M.some((x) => x.of === 'door') && M.some((x) => x.of === 'equipment'), 'doors and equipment were marked in one step: ' + [...new Set(M.map((x) => x.of))].join(','), M.map((x) => x.of));
  console.log('   status: ' + await status());
  const remembered = await page.evaluate(() => localStorage.getItem('bimcraft.tagall'));
  ok(/"allDuct":true/.test(remembered || ''), 'the ticked kinds are remembered', remembered);

  console.log('== 4. a leader on one terminal, Tag like this one');
  const term = (await marks()).filter((x) => x.of === 'terminal');
  await page.evaluate((g) => window.bimcraftAnnos.items(), 0);
  await T.tool('tagLike');
  await T.planClick(term[0].top[0], term[0].top[1]); await page.waitForTimeout(300);
  const L = await page.evaluate(() => window.bimcraftAnnos.like());
  ok(L.example, 'a terminal mark picked as the example', L);
  await page.evaluate(() => document.querySelector('[data-like-replace]')?.click()); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('[data-like-ok]')?.click()); await T.settled();
  M = await marks();
  const tt = M.filter((x) => x.of === 'terminal');
  ok(tt.length === 3 && tt.every((x) => x.shape === tt[0].shape && x.leader === tt[0].leader && JSON.stringify(x.offset) === JSON.stringify(tt[0].offset)), 'the other terminals match shape, leader and place', tt.map((x) => [x.shape, x.leader, x.offset]));
  await shot('04-like');

  console.log('== 5. print to PDF, save, reopen');
  const before = JSON.stringify((await marks()).map((x) => [x.element, x.offset, x.shape, x.leader, x.text]).sort());
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.evaluate(() => document.querySelector('[data-save]').click());
  const saved = await dl; const ifc = '/tmp/mw607-saved.ifc'; await saved.saveAs(ifc);
  const pdfP = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-model-print]');
  const pdfD = await pdfP; await pdfD.saveAs('/tmp/mw607-plan.pdf');
  const pdf = fs.readFileSync('/tmp/mw607-plan.pdf', 'latin1');
  ok(pdf.startsWith('%PDF'), 'the PDF is made');
  console.log('   PDF has SAN: ' + /SAN/.test(pdf) + ' 600: ' + /600/.test(pdf));
  ok(/SA/.test(pdf) && /SAN/.test(pdf), 'the PDF carries the service marks');
  await page.goto('https://getcadcraft.com/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', ifc);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length >= 1, null, { timeout: 120000 });
  await T.settled();
  await page.click('[data-model-layout="plan"]').catch(() => {}); await page.waitForTimeout(600);
  await page.waitForFunction(() => window.bimcraftAnnos && window.bimcraftAnnos.marks().length > 0, null, { timeout: 30000 }).catch(() => {});
  const after = JSON.stringify((await marks()).map((x) => [x.element, x.offset, x.shape, x.leader, x.text]).sort());
  ok(before === after, 'after save and reload every mark is where it was put (' + (await marks()).length + ')', before === after ? '' : [before.slice(0, 160), after.slice(0, 160)]);
  await shot('05-reloaded');
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); }
await T.finish();

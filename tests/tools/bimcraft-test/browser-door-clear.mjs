#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-door-clear.mjs — the Design checks group "Door clearance" (door-clear.js) in the real page, /lab/bimcraft.
 * A room, a hinged door, runs, a column and a sliding door are made with the app's own operations; findings, Show (the tinted
 * area on the plan), the landing limit, a raised pipe and the counts are worked in the page.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1041 --lab --timeout 600 -- tools/bimcraft-test/browser-door-clear.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1041');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x).slice(0, 700) : '')); } };
const issues = [];
const browser = await launch({ webgl: true });
let page;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 60000 });
const settled = async () => { await quiet(); await page.waitForTimeout(300); await quiet(); };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const watch = () => {
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) issues.push('console: ' + m.text()); });
  page.on('pageerror', (e) => issues.push('pageerror: ' + e.message));
};
/** Run one of the app's own operations: body is the source of a function (M, level, A) → op. M = the modules by short name. */
async function commit(body) {
  const r = await page.evaluate(async (src) => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /bimcraft\/dev\/res-ui\.js/.test(n));
    const dir = url.slice(0, url.lastIndexOf('/') + 1);
    const load = (f) => import(dir + f);
    const M = { OPS: await load('model-ops.js'), MM: await load('mep-model.js'), CL: await load('model-columns.js'), EQ: await load('mep/equipment.js') };
    const A = window.bimcraftRes.api;
    try { await A.commit((0, eval)('(' + src + ')')(M, A.level().guid, A), { label: 'test', verb: 'test' }); return null; } catch (e) { return String(e.message || e); }
  }, body);
  await settled();
  if (r) throw new Error('commit: ' + r);
}
async function fresh(ctx) {
  page = await ctx.newPage(); watch();
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.designlimits'); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Doors'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
}
const room = () => commit(`(M, L) => M.OPS.drawWalls({ storey: L, segs: [[[0, 0], [6000, 0]], [[6000, 0], [6000, 4000]], [[6000, 4000], [0, 4000]], [[0, 4000], [0, 0]]].map(([a, b]) => ({ a, b })), typeKey: 'int-2x4', height: 2700 })`);
const door = (typeKey, extra = '') => commit(`(M, L, A) => { const south = A.S.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1); return M.OPS.placeOpening({ wall: south.guid, typeKey: '${typeKey}', offset: 2000, width: ${typeKey === 'door-sliding' ? 1800 : 900}, height: 2000, ${extra} }); }`);
const pipe = (z) => commit(`(M, L) => M.MM.placeRun({ storey: L, ...M.MM.runDefaults('pipe', 'cw'), points: [[1500, 500, ${z}], [3500, 500, ${z}]] })`);
const listed = async () => {
  await page.click('[data-rtab="design"]');
  await page.waitForTimeout(1100);
  await page.waitForSelector('[data-design-group="doorclear"]');
  return page.$$eval('[data-design-group="doorclear"] [data-design-finding]', (l) => l.map((x) => ({ id: x.dataset.designFinding, level: x.dataset.level, title: x.querySelector('strong').textContent, figs: x.querySelector('.bc-design-figs')?.textContent || '' })));
};
const again = async () => { await page.click('[data-rtab="design"]'); await page.waitForTimeout(1100); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addCookies(labCookie());

  console.log('== 1: a hinged door and a pipe run 300 above the floor across its swing');
  await fresh(ctx);
  await room(); await door('door-single', "hand: 'a', face: 'left'");
  let l = await listed();
  ok(l.length === 0, 'the door alone: the group lists nothing', l);
  const head = await page.textContent('[data-design-group="doorclear"]');
  ok(/1 door\(s\) against 0/.test(head), 'the looked-at line counts 1 door against 0 things', head.slice(0, 300));
  await pipe(300);
  l = await listed();
  ok(l.length === 1 && l[0].level === 'act' && /pipe run stands \d+ mm into the swing/.test(l[0].title) && /Reaches in: \d+ mm/.test(l[0].figs), 'one finding to act on, naming the door and the pipe run, a figure in mm', l);
  await page.click('[data-design-group="doorclear"] [data-design-show]'); await page.waitForTimeout(900);
  const drawn = await page.evaluate(() => { const d = window.bimcraftPlan?.view?.livingDraw; return d ? { kind: d.kind, n: d.points?.length } : null; });
  ok(drawn && drawn.kind === 'area' && drawn.n >= 3, 'Show puts the swing area on the plan (livingDraw kind area)', drawn);
  await shot('1-swing');
  const cnt = await page.getAttribute('[data-design-count]', 'data-act');
  ok(Number(cnt) >= 1, 'the finding counts in the panel total (act ' + cnt + ')');

  console.log('== 2: the pipe raised over the door head');
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /bimcraft\/dev\/res-ui\.js/.test(n));
    const dir = url.slice(0, url.lastIndexOf('/') + 1), MM = await import(dir + 'mep-model.js'), A = window.bimcraftRes.api;
    const g = A.S.data?.runs?.[0]?.guid || null;
    window.__runGuid = g;
  });
  const guid = await page.evaluate(() => window.__runGuid);
  if (guid) {
    await commit(`(M) => M.MM.changeRun(${JSON.stringify(guid)}, { points: [[1500, 500, 2300], [3500, 500, 2300]] })`);
    l = await listed();
    ok(l.length === 0, 'at 2,300 over a 2,000 door: the finding is gone after Check again', l);
  } else {
    // no run list in the page state: undo the pipe, draw a high one
    await page.keyboard.press('Control+z'); await settled(); await pipe(2300);
    l = await listed();
    ok(l.length === 0, 'a pipe at 2,300 over a 2,000 door: no finding', l);
  }

  console.log('== 3: a column 400 in front, on the side the door does not swing to');
  await commit(`(M, L) => M.CL.placeColumns({ storey: L, points: [[2450, -400]], shape: 'rect', width: 300, depth: 300, height: 2500, topLevel: '' })`);
  l = await listed();
  ok(l.length === 1 && l[0].level === 'look' && /column stands \d+ mm on the landing/.test(l[0].title), 'a finding to look at (landing) naming the column', l);
  await shot('3-landing');
  await page.evaluate(() => { document.querySelector('[data-design-limits]').open = true; });
  await page.fill('[data-design-limit="doorLanding"]', '0'); await page.press('[data-design-limit="doorLanding"]', 'Enter'); await page.waitForTimeout(900);
  l = await page.$$eval('[data-design-group="doorclear"] [data-design-finding]', (x) => x.length);
  ok(l === 0, 'landing typed as 0: the landing finding is gone', l);
  await page.fill('[data-design-limit="doorLanding"]', ''); await page.press('[data-design-limit="doorLanding"]', 'Enter'); await page.waitForTimeout(900);
  await page.close();

  console.log('== 4: a sliding door with a duct across its landing');
  await fresh(ctx);
  await room(); await door('door-sliding');
  await commit(`(M, L) => M.MM.placeRun({ storey: L, ...M.MM.runDefaults('duct', 'supply'), points: [[1500, 600, 100], [4200, 600, 100]] })`);
  l = await listed();
  ok(l.length === 1 && l[0].level === 'look' && /duct run stands \d+ mm on the landing/.test(l[0].title), 'a landing finding and no swing finding for the sliding door', l);
  await shot('4-sliding');
  await page.close();

  ok(issues.length === 0, 'no console or page errors', issues.slice(0, 8));
} catch (e) {
  fail++;
  console.log('  FAIL the run stopped: ' + e.stack.split('\n').slice(0, 4).join(' | '));
  console.log('  issues:', JSON.stringify(issues.slice(0, 8)));
  try { await shot('stopped'); } catch (x) { /* no page */ }
} finally {
  await browser.close();
}
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

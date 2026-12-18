#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-beam-bearing.mjs — the Design checks group "Beam bearing" (beam-bearing.js) in the real page, /lab/bimcraft.
 * Walls and beams are made with the app's own operations; findings, Show, the figures, the switch, saving and reopening are worked
 * in the page.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1001 --lab -- tools/bimcraft-test/browser-beam-bearing.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1001');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + JSON.stringify(x).slice(0, 600) : '')); } };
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

/** Run one of the app's own operations: body is the source of a function (M, level) → op. */
async function commit(body) {
  await page.evaluate(async (src) => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /bimcraft\/dev\/res-ui\.js/.test(n));
    const dir = url.slice(0, url.lastIndexOf('/') + 1);
    const load = (f) => import(dir + f);
    const M = { BM: await load('model-beams.js'), OPS: await load('model-ops.js') };
    const A = window.bimcraftRes.api;
    await A.commit((0, eval)('(' + src + ')')(M, A.level().guid), { label: 'test', verb: 'test' });
  }, body);
  await settled();
}
async function fresh(units, ctx) {
  page = await ctx.newPage(); watch();
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.evaluate((u) => { localStorage.setItem('bimcraft.model.units', u); localStorage.removeItem('bimcraft.designlimits'); }, units);
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Bearing'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
}
// two walls with 6000 between their faces; T = 114.3 (int-2x4), so the faces are at +57.15 and 6057.15 ...
const H = 57.15, FAR = 6000 + 2 * H;
const walls = (height) => commit(`(M, L) => M.OPS.drawWalls({ storey: L, segs: [0, ${FAR}].map((x) => ({ a: [x, -2000], b: [x, 2000] })), typeKey: 'int-2x4', height: ${height} })`);
// (a steel beam is a W12X26: 310 deep, so its underside is at 2690)
const beam = (inA, inB, material = 'concrete') => commit(`(M, L) => M.BM.placeBeams({ storey: L, segs: [{ a: [${H - inA}, 0], b: [${FAR - H + inB}, 0] }], height: 3000, ...${JSON.stringify(material === 'steel' ? { shape: 'steel', section: 'W12X26', material: 'steel' } : { shape: 'rect', width: 300, depth: 500, material })} })`);
const undo = async () => { await page.keyboard.press('Control+z'); await settled(); };
/** The Beam bearing group as it stands, read fresh. */
async function listed() {
  await page.click('[data-rtab="design"]');
  await page.waitForTimeout(1100);   // the tab reads the model again after an edit
  await page.waitForSelector('[data-design-group="bearing"]');
  return page.$$eval('[data-design-group="bearing"] [data-design-finding]', (l) => l.map((x) => ({ id: x.dataset.designFinding, level: x.dataset.level, title: x.querySelector('strong').textContent, figs: x.querySelector('.bc-design-figs')?.textContent || '', basis: x.querySelector('[data-design-basis]').textContent })));
}
const openLimits = () => page.evaluate(() => { document.querySelector('[data-design-limits]').open = true; });
const typeFig = async (k, v) => { await openLimits(); await page.fill('[data-bearing-limit="' + k + '"]', v); await page.press('[data-bearing-limit="' + k + '"]', 'Enter'); await settled(); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addCookies(labCookie());

  console.log('== 1: 100 mm on one wall, 40 mm on the other');
  await fresh('mm', ctx);
  await walls(2500); await beam(100, 40);
  let l = await listed();
  ok(l.length === 1 && l[0].level === 'act' && /end on the right side: sits 40 mm, needs 75 mm/.test(l[0].title) && /precast/.test(l[0].basis), 'one finding, the 40 mm end, need 75', l);
  await page.click('[data-design-group="bearing"] [data-design-show]'); await page.waitForTimeout(900);
  const said = await page.textContent('[data-status]');
  const sel = await page.evaluate(() => window.bimcraftViewer?.selection?.size ?? window.bimcraftRes.api.host.view3d?.()?.selection?.size ?? null);
  ok(/\b2\b/.test(said), 'Show picks the beam and its wall (' + said + ')', [said, sel]);
  await shot('1-finding-shown');
  await undo(); await beam(100, 80);
  ok((await listed()).length === 0, 'lengthened to 80 mm in: no finding');

  console.log('== 3: 100 mm short of its wall');
  await undo(); await beam(100, -100);
  l = await listed();
  ok(l.length === 1 && l[0].level === 'look' && /resting on nothing/.test(l[0].title), 'listed as resting on nothing', l);
  await shot('3-nothing');

  console.log('== 7: a steel beam 60 mm in; the typed figure, Reset, save and reopen');
  await undo(); await undo(); await walls(2700); await beam(100, 60, 'steel');
  l = await listed();
  ok(l.length === 1 && /sits 60 mm, needs 100 mm/.test(l[0].title), 'steel: need 100', l);
  await typeFig('steelMin', '50 mm');
  ok((await listed()).length === 0, 'typed 50: it goes');
  await openLimits(); await page.click('[data-design-limits-reset]'); await settled();
  l = await listed();
  ok(l.length === 1 && /needs 100 mm/.test(l[0].title), 'Reset: it is back', l);
  await typeFig('steelMin', '5 mm');
  const refused = await page.textContent('[data-bearing-limit-from="steelMin"]');
  ok(/between/i.test(refused) && (await listed()).length === 1, 'a figure out of range is refused and said', refused);
  await typeFig('steelMin', '55 mm');
  await shot('7-figures');
  const b64 = await page.evaluate(() => { const b = window.bimcraftRes.api.ed().save(); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); });
  const saved = path.join(OUT, 'bearing.ifc');
  fs.writeFileSync(saved, Buffer.from(b64, 'base64'));
  await page.close();

  console.log('== 9: reopen');
  page = await ctx.newPage(); watch();
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 120000 });
  await page.setInputFiles('[data-file]', saved);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  l = await listed(); await openLimits();
  const back = await page.inputValue('[data-bearing-limit="steelMin"]');
  ok(/55/.test(back) && l.length === 0, 'the typed figure is back after reopening (' + back + ') and applies', [back, l]);
  await page.uncheck('[data-bearing-on]'); await settled();
  await typeFig('steelMin', '');
  ok((await listed()).length === 0 && (await page.$('[data-bearing-off]')) !== null, 'the group turned off: no findings, and it says so');
  await openLimits(); await page.check('[data-bearing-on]'); await settled();
  ok((await listed()).length === 1, 'on again: listed');
  await page.click('[data-design-help]'); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => /Beam bearing/.test(document.body.textContent)), 'the help topic opens with the section');
  await shot('9-help');
  await page.close();

  console.log('== 2, 4, 5, 6, 8: long span, girder, continuous and cantilever, 30 degrees and skew, a wall too low');
  const wallsAt = (segs, height = 2500) => commit(`(M, L) => M.OPS.drawWalls({ storey: L, segs: ${JSON.stringify(segs)}, typeKey: 'int-2x4', height: ${height} })`);
  const beamsAt = (segs) => commit(`(M, L) => M.BM.placeBeams({ storey: L, segs: ${JSON.stringify(segs)}, shape: 'rect', width: 300, depth: 500, height: 3000, material: 'concrete' })`);
  const up = (x) => ({ a: [x, -2000], b: [x, 2000] });
  const scene = async (make) => { await page.close(); await fresh('mm', ctx); await make(); };
  await scene(async () => { await wallsAt([up(0), up(16000 + 2 * H)]); await beamsAt([{ a: [H - 100, 0], b: [16000 + H + 80, 0] }]); });
  l = await listed();
  ok(l.length === 1 && /sits 80 mm, needs 89 mm/.test(l[0].title), '2. 16 m: the 80 mm end needs 89', l);
  await scene(async () => { await wallsAt([up(6000)]); await beamsAt([{ a: [0, -2000], b: [0, 2000] }]); await beamsAt([{ a: [6000 + 30, 0], b: [0, 0] }]); });
  await listed(); await typeFig('concreteMin', '200 mm');
  l = await listed();
  ok(l.some((x) => /sits 150 mm/.test(x.title)) && l.some((x) => /onto the beam|Seat: 150 mm/.test(x.figs + x.title)), '4. framing into a 300 girder to its center line: seat 150', l);
  await scene(async () => { await wallsAt([up(0), up(3000), up(FAR)]); await beamsAt([{ a: [H - 100, 0], b: [FAR - H + 110, 0] }]); });
  ok((await listed()).length === 0, '5. continuous over a middle wall: nothing listed');
  await undo(); await beamsAt([{ a: [H - 100, 0], b: [FAR + 1200, 0] }]);
  ok((await listed()).length === 0 && /Free ends/.test(await page.textContent('[data-design-group="bearing"]')), '5. a cantilever past its last wall: no finding, said as a free end');
  const c = Math.cos(Math.PI / 6), R = (x, y) => [x * c - y * 0.5, x * 0.5 + y * c];
  await scene(async () => { await wallsAt([0, FAR].map((x) => ({ a: R(x, -2000), b: R(x, 2000) }))); await beamsAt([{ a: R(H - 150, 0), b: R(FAR - H + 40, 0) }]); });
  l = await listed();
  ok(l.length === 1 && /sits 40 mm, needs 75 mm/.test(l[0].title), '6. walls at 30 degrees: the same seats', l);
  await scene(async () => { await wallsAt([up(0)]); await beamsAt([{ a: [-H, -H], b: [3000, 3000] }]); });
  await listed(); await typeFig('concreteMin', '200 mm');
  l = await listed();
  ok(l.some((x) => /sits 162 mm/.test(x.title)), '6. skewed 45 degrees over a 114.3 wall to the far face: seat 162 along the beam', l);
  await scene(async () => { await wallsAt([up(0)], 2200); await wallsAt([up(FAR)]); await beamsAt([{ a: [H - 100, 0], b: [FAR - H + 110, 0] }]); });
  l = await listed();
  ok(l.length === 1 && /end on the left side: resting on nothing/.test(l[0].title), '8. a wall topped 300 under the beam carries nothing', l);
  await shot('8-low-wall');
  await page.close();

  console.log('== 10: an inch project');
  await fresh('ftin', ctx);
  await walls(2500); await beam(100, 40);
  l = await listed(); await openLimits();
  const ph = await page.evaluate(() => ['concreteMin', 'steelMin'].map((k) => document.querySelector('[data-bearing-limit="' + k + '"]').placeholder));
  ok(/3"/.test(ph[0]) && /4"/.test(ph[1]) && l.length === 1 && /needs (0'-)?3"/.test(l[0].title), 'shows 3" and 4" (' + ph.join(', ') + ')', [ph, l]);
  await shot('10-inch');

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

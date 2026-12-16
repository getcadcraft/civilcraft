#!/usr/bin/env node
// lane: browser
// time-limit: 300
// gpu-with: fixtures/showcase/bimcraft-house.ifc
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-layer-plan.mjs — BK.128 (0.15): a model layer switched off in SuperCad Studio's Model layers panel also leaves BimCraft's 2D plan.
 * The panel calls window.bimcraftLayerSets.off(guids); here the test makes that call itself in /lab/bimcraft and reads the plan's scene.
 *   node tools/bimcraft-test/browser-layer-plan.mjs     (ws11a: tools/gpu-remote/run.sh --lab -- tools/bimcraft-test/browser-layer-plan.mjs)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const browser = await launch({});
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
let n429 = 0;
page.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) { if (/status of 429/.test(m.text())) n429++; else problems.push('console: ' + m.text()); } });
// a 404 on an add-on's language or help file for the site's language (zh has no print3d / electrical file) is a gap of that add-on, not of this page: any other 404 still fails
page.on('response', (r) => { if (r.status() === 404 && !/\/(lang\/[\w-]+\.json|help\/help\.[\w-]+\.js)(\?|$)/.test(r.url())) problems.push('404: ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const scene = () => page.evaluate(() => { const s = window.bimcraftPlan.view.scene; return { walls: s.walls.length, guids: s.walls.map((w) => w.guid).filter(Boolean), symbols: (s.symbols || []).filter((x) => x.guid).length, symGuids: (s.symbols || []).map((x) => x.guid).filter(Boolean), edges: (s.wallEdges || []).length }; });
try {
  await page.goto((BASE || 'https://getcadcraft.com') + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
  await page.setInputFiles('[data-file]', HOUSE);
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });   // not the status words: they follow the browser's language
  await page.waitForTimeout(2000);
  await page.evaluate(() => { document.activeElement?.blur?.(); if (!(window.bimcraftPlan?.view && window.bimcraftPlan.state.on)) document.querySelector('[data-model-draw], [data-model-toggle]')?.click(); });
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 60000 });
  await page.waitForTimeout(2500);
  console.log('== the plan, then a layer off through the hook Super calls');
  const full = await scene();
  ok(full.walls >= 2 && full.guids.length >= 2, 'the plan shows walls with their guids (' + full.walls + ', symbols ' + full.symbols + ')');
  const hook = await page.evaluate(() => typeof window.bimcraftLayerSets?.off);
  ok(hook === 'function', 'window.bimcraftLayerSets.off is there');
  const gone = full.guids.slice(0, 2);
  await page.evaluate((g) => window.bimcraftLayerSets.off(g), gone);
  await page.waitForTimeout(800);
  const off = await scene();
  ok(off.walls === full.walls - gone.length && gone.every((g) => !off.guids.includes(g)), 'two walls off: they leave the plan (' + full.walls + ' -> ' + off.walls + ')');
  ok(full.edges === 0 || off.edges > 0, 'the joined outline is made again (' + full.edges + ' -> ' + off.edges + ')');
  if (full.symGuids.length) {
    const sg = full.symGuids.slice(0, 1);
    await page.evaluate((g) => window.bimcraftLayerSets.off(g), sg);
    await page.waitForTimeout(800);
    const o2 = await scene();
    ok(!o2.symGuids.includes(sg[0]) && o2.walls === full.walls, 'a door or window off: it leaves, its wall stays');
  }
  await page.evaluate(() => window.bimcraftLayerSets.off([]));
  await page.waitForTimeout(800);
  const back = await scene();
  ok(back.walls === full.walls && back.symbols === full.symbols, 'switched on again: the plan is as it was');
  const dwg = await page.evaluate(async () => {
    const C = await import('/assets/apps/bimcraft/dev/plan-cad.js'), g = window.bimcraftPlan.view.scene.walls.map((w) => w.guid).filter(Boolean).slice(0, 1);
    window.bimcraftLayerSets.off(g); await new Promise((r) => setTimeout(r, 600));
    const m = C.planCad(window.bimcraftPlan.view.scene, { units: 'mm', ratio: 100 }), mm = m.model || m;
    window.bimcraftLayerSets.off([]);
    return mm.blocks.flatMap((b) => b.entities).length;
  });
  ok(dwg > 0, 'the DWG of the plan with a layer off still writes (' + dwg + ' entities)');
} catch (e) { ok(false, 'ran to the end', e.message); }
ok(problems.length === 0, 'no console errors (' + n429 + ' 429 lines set aside)', problems.slice(0, 4).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

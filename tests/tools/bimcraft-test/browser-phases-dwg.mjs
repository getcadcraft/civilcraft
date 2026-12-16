#!/usr/bin/env node
// lane: browser
// time-limit: 300
// gpu-with: fixtures/showcase/bimcraft-house.ifc
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-phases-dwg.mjs — MW.548 (0.15): the DWG and DXF of a plan seen through a phase view: the other phases on layer A-PALE (thin gray, no fill), what comes out dashed.
 * Takes the real plan scene of the house in /lab/bimcraft, gives its walls a phase each, and writes it with plan-cad.js as the DWG button does.
 *   node tools/bimcraft-test/browser-phases-dwg.mjs     (ws11a: tools/gpu-remote/run.sh --lab -- tools/bimcraft-test/browser-phases-dwg.mjs)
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
  console.log('== the house plan, its walls given a phase each, written as DWG and DXF');
  const out = await page.evaluate(async () => {
    const C = await import('/assets/apps/bimcraft/dev/plan-cad.js'), sc = window.bimcraftPlan.view.scene;
    const walls = sc.walls.map((w, i) => ({ ...w, phase: i % 3 === 0 ? 'demolish' : i % 3 === 1 ? 'existing' : 'new' }));
    const syms = (sc.symbols || []).map((s, i) => (s.guid ? { ...s, phase: i % 2 ? 'demolish' : 'new' } : s));
    const count = (m, layer, type) => (m.model || m).blocks.flatMap((b) => b.entities).filter((e) => e.layer === layer && (!type || e.type === type)).length;
    const mk = (o) => C.planCad({ ...sc, walls, symbols: syms, ...o }, { units: 'mm', ratio: 100 });
    const all = mk({}), hide = mk({ phaseView: 'result' }), pale = mk({ phaseView: 'result', phasePale: true }), demo = mk({ phaseView: 'demo' });
    const dxf = new TextDecoder().decode(C.cadFile(pale, 'dxf').bytes), dwg = C.cadFile(pale, 'dwg').bytes;
    return { n: walls.length, demolish: walls.filter((w) => w.phase === 'demolish').length, allPale: count(all, 'A-PALE'), hidePale: count(hide, 'A-PALE'), hidePhas: count(hide, 'A-WALL-PHAS'), palePale: count(pale, 'A-PALE'), palePhas: count(pale, 'A-WALL-PHAS'), paleFill: count(pale, 'A-PALE', 'HATCH'), demoPale: count(demo, 'A-PALE'), demoPhas: count(demo, 'A-WALL-PHAS'), dxfLayer: dxf.includes('A-PALE'), dwgMagic: String.fromCharCode(...dwg.slice(0, 6)), dwgBytes: dwg.length };
  });
  console.log('   ' + JSON.stringify(out));
  ok(out.n >= 3 && out.demolish >= 1, 'the plan has walls to give phases (' + out.n + ' walls, ' + out.demolish + ' to come out)');
  ok(out.allPale === 0, 'Everything: nothing is pale');
  ok(out.hidePale === 0 && out.hidePhas > 0, 'result, hide: no pale layer; the existing and new walls are in their phase pens (' + out.hidePhas + ')');
  ok(out.palePale >= 1 && out.paleFill === 0, 'result, pale: the walls that come out are on layer A-PALE as outlines, no fill (' + out.palePale + ')');
  ok(out.palePhas === out.hidePhas, 'pale changes only the walls that were hidden: the others are as before');
  ok(out.demoPale >= 1 && out.demoPhas >= 1, 'what comes out: the existing walls pale, the demolition drawn in its pen (' + out.demoPale + ' pale, ' + out.demoPhas + ')');
  ok(out.dxfLayer && /^AC10/.test(out.dwgMagic) && out.dwgBytes > 5000, 'the DXF names A-PALE and the DWG is a real file (' + out.dwgMagic + ', ' + out.dwgBytes + ' bytes)');
} catch (e) { ok(false, 'ran to the end', e.message); }
ok(problems.length === 0, 'no console errors (' + n429 + ' 429 lines set aside)', problems.slice(0, 4).join(' | '));
await browser.close();
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

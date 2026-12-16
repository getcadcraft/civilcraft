#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
// gpu-with: tools/gpu-remote
/**
 * browser-fair.mjs: 0.15 ORS4.37 Surfaces > Fair surface in the real lab pages /lab/modelcraft and /lab/partcraft: a wavy 9 x 9 sheet,
 * the button, a pick, the tolerance box, Run; the panel says how far it moved and the roughness before and after; the surface moved
 * no farther than the tolerance (measured here from the page's own surface), one Undo gives the wavy sheet back; a typed tolerance of 0
 * is refused. Shots in tmp/shots/fair.
 *   tools/gpu-remote/run.sh --session fair --lab -- tools/nurbs/browser-fair.mjs      (or: flock <lock> node tools/nurbs/browser-fair.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/fair');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const SURF = `(() => { let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5; const k = [0,0,0,0,1/6,2/6,3/6,4/6,5/6,1,1,1,1];
  return { degU: 3, degV: 3, knotsU: k, knotsV: k, w: null, cvs: Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => [i * 100, j * 100, 50 * Math.sin(i / 8 * Math.PI) * Math.sin(j / 8 * Math.PI) + (i % 8 && j % 8 ? 8 * rnd() : 0)])) }; })()`;

async function check(app) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; performance.setResourceTimingBufferSize(5000); });
  let S;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft && window.modelcraft.openSurfaces);
    await page.evaluate(() => window.modelcraft.openSurfaces());
    await page.waitForSelector('[data-nurbs-panel]', { state: 'attached' });
    S = (expr) => page.evaluate('(() => { const s = window.modelcraft.surfaces.session; return ' + expr + '; })()');
  } else {
    await page.goto(BASE + '/lab/partcraft?space=model', { waitUntil: 'load' });
    await page.waitForFunction(() => window.partcraft?.openText);
    await page.selectOption('[data-workspace]', 'surfaces');
    await page.waitForSelector('[data-nurbs-panel]');
    await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/surfaces-pc\.js/.test(n)); window.__pcS = (await import(u))._state; });
    S = (expr) => page.evaluate('(() => { const s = window.__pcS.session; return ' + expr + '; })()');
  }
  const js = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);   // the panel's groups may be folded: click as the page's own script would
  const setv = (sel, v) => page.evaluate(([q, x]) => { const e = document.querySelector(q); e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
  page.on('response', (r) => { if (r.status() === 404) console.log('  http 404 ' + r.url().slice(0, 140)); });
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  await S('(s.load(null), true)');
  const sid = await S(`(() => { const a = s.N.doc.add(s.doc, "surface", ${SURF}, { name: "Wavy" }); s.push(a.doc, "t"); return a.id; })()`);
  await page.waitForTimeout(400);
  const label = await page.textContent('[data-nurbs-start="surface.fair"]');
  ok(label.trim() === 'Fair surface', 'the button reads "Fair surface"', label);
  const z0 = await S(`JSON.stringify(s.doc.items.find((i) => i.id === "${sid}").surface.cvs.map((r) => r.map((p) => p[2])))`);
  await js('[data-nurbs-start="surface.fair"]');
  await setv('[data-nurbs-opt="tol"]', '2');
  await js(`[data-nurbs-pick="${sid}"]`);
  await js('[data-nurbs-run]');
  await page.waitForTimeout(600);
  const said = await note();
  ok(/Faired in \d+ passes\./.test(said) && /Roughness/.test(said) && /limit 2 mm/.test(said), 'the panel says: ' + said.slice(0, 220));
  const m = /moved at most ([\d.]+) mm/.exec(said), b = /: ([\d.e+-]+) before, ([\d.e+-]+) after/.exec(said);
  ok(m && Number(m[1]) <= 2.0001 && Number(m[1]) > 0, 'moved at most the tolerance: ' + (m && m[1]));
  ok(b && Number(b[2]) < Number(b[1]), 'rougher before than after: ' + (b && b[1] + ' -> ' + b[2]));
  const moved = await S(`(() => { const it = s.doc.items.find((i) => i.id === "${sid}"); const w = JSON.parse('${z0}'); let d = 0; it.surface.cvs.forEach((r, i) => r.forEach((p, j) => { d = Math.max(d, Math.abs(p[2] - w[i][j])); })); return d; })()`);
  ok(moved > 0 && moved <= 8, 'the page\'s surface has really changed (largest control point move ' + moved.toFixed(3) + ' mm)');
  await page.screenshot({ path: path.join(OUT, app + '-fair.png') });
  await js('[data-nurbs-undo]'); await page.waitForTimeout(300);
  const z1 = await S(`JSON.stringify(s.doc.items.find((i) => i.id === "${sid}").surface.cvs.map((r) => r.map((p) => p[2])))`);
  ok(z1 === z0, 'one Undo gives the wavy sheet back');
  await js('[data-nurbs-start="surface.fair"]');
  await setv('[data-nurbs-opt="tol"]', '0');
  await page.waitForTimeout(300);
  const err = await page.evaluate(() => document.querySelector('[data-nurbs-panel] [role="alert"], [data-nurbs-panel] .nui-error')?.textContent || '');
  ok(/Type a number/i.test(err), 'a typed tolerance of 0 is refused: ' + err.slice(0, 90));
  await ctx.close();
}
try { await check('modelcraft'); await check('partcraft'); }
catch (e) { fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); }
finally {
  for (const p of problems) { fail++; console.log('  FAIL ' + p); }
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

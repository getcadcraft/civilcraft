#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 240
// gpu-with: tools/gpu-remote
/**
 * browser-rebuild-surface.mjs: MW.1035 Surfaces > Rebuild surface in /lab/modelcraft and /lab/partcraft: a loft of 5 curves of 24 points; Spans 6 x 4 gives 9 x 7
 * control points and a result line; 1 x 1 spans with a 0.001 mm tolerance is refused and changes nothing (no history step); Fewest within a
 * tolerance; Undo; a trimmed surface keeps its trim (PartCraft); a save-and-reopen round trip keeps the new surface.
 *   tools/gpu-remote/run.sh --session mw1035 --lab -- tools/nurbs/browser-rebuild-surface.mjs      (or: flock <lock> node tools/nurbs/browser-rebuild-surface.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/shots/rebuild-surface');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' - ' + d : '')); } };
const browser = await launch({ webgl: true });
const problems = [];

const mk = `(() => { const N = s.N; let d = s.doc; for (let k = 0; k < 5; k++) d = N.tools.run(d, 'curve.points', { points: Array.from({ length: 24 }, (_, i) => [i * 100 / 23, (1 + 0.3 * k) * (Math.sin(i * 0.7) * 10 + 2 * Math.cos(i * 0.3)), k * 15]), degree: 3 }).doc;
  const r = N.tools.run(d, 'surface.loft', { curves: d.items.map((i) => i.id) }); s.push(r.doc, 'test loft'); return r.ids[0]; })()`;

async function check(app) {
  console.log('== ' + app);
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  page.on('console', (m) => { if (m.type() === 'error' && !/WebGL|GPU stall|GL_|status of 429/i.test(m.text())) problems.push(app + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(app + ' pageerror: ' + e.message));
  await page.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  let S;
  if (app === 'modelcraft') {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model);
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
  const js = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  const setv = async (sel, v) => { await page.waitForSelector(sel, { state: 'attached', timeout: 8000 }); await page.evaluate(([q, x]) => { const e = document.querySelector(q); e.value = x; e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]); await page.waitForTimeout(150); };
  const note = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] .nui-note[aria-live]')].map((e) => e.textContent).join(' '));
  const err = () => page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] [role="alert"], [data-nurbs-panel] .nui-error')].map((e) => e.textContent).join(' '));
  await S('(s.load(null), true)');
  const sid = await S(mk);
  await page.waitForTimeout(400);
  const size = () => S(`(() => { const g = s.doc.items.find((i) => i.id === "${sid}").surface; return g.cvs.length + 'x' + g.cvs[0].length; })()`);
  const was = await size();
  const rebuild = async (o) => {
    if (!(await page.$('[data-nurbs-opt="by"]'))) await js('[data-nurbs-start="surface.rebuild"]');   // a click on the running command's button would close it
    for (const [k, v] of Object.entries(o)) await setv(`[data-nurbs-opt="${k}"]`, String(v));
    if (await page.$(`[data-nurbs-pick="${sid}"]`)) await js(`[data-nurbs-pick="${sid}"]`);   // after a refusal the card keeps its pick
    await js('[data-nurbs-run]');
    await page.waitForTimeout(700);
  };
  const steps = () => S('s.past.length');
  console.log('  loft size ' + was);
  // 1: spans 6 x 4
  let n0 = await steps();
  await js('[data-nurbs-start="surface.rebuild"]');
  const fields = await page.evaluate(() => [...document.querySelectorAll('[data-nurbs-panel] [data-nurbs-opt]')].map((e) => e.dataset.nurbsOpt));
  ok(['method', 'by', 'nu', 'nv', 'du', 'dv', 'tol'].every((k) => fields.includes(k)), 'the card shows method, size choice, sizes, degrees, tolerance: ' + fields.join(','));
  await rebuild({ by: 'spans', nu: 6, nv: 4 });
  let said = await note();
  ok(await size() === '9x7' && /Rebuilt: 9 × 7 control points, degree 3 × 3, 6 × 4 spans \(was /.test(said) && /Greatest distance from the surface as it was: [\d.e-]+ mm/.test(said), 'spans 6 x 4 -> 9 x 7; line: ' + said.slice(0, 260));
  await page.screenshot({ path: path.join(OUT, app + '-rebuilt.png') });
  const dist = Number((/as it was: ([\d.e-]+) mm/.exec(said) || [])[1]);
  // 8: undo
  await js('[data-nurbs-undo]'); await page.waitForTimeout(300);
  ok(await size() === was && await steps() === n0, 'one Undo puts the old surface back');
  // 2: a tolerance that fits, then one that does not
  await rebuild({ by: 'spans', nu: 6, nv: 4, tol: String(Math.ceil(dist * 2 * 1e5) / 1e5) });
  said = await note();
  ok(await size() === '9x7' && /allowed\./.test(said), 'a tolerance that fits: rebuilt, line says "allowed": ' + said.slice(-90));
  await js('[data-nurbs-undo]'); await page.waitForTimeout(300);
  n0 = await steps();
  const sz = await size();
  await rebuild({ by: 'spans', nu: 1, nv: 1, tol: 0.001 });
  const e2 = await err() + ' ' + await note();
  ok(/Not rebuilt: the nearest surface of that size is [\d.]+ mm away, more than the 0.001 mm allowed/.test(e2), 'the refusal names both numbers: ' + e2.slice(0, 200));
  ok(await size() === sz && await steps() === n0, 'refused: the surface and the history are unchanged');
  // 6: points under degree + 1
  await rebuild({ by: 'points', nu: 3, nv: 3, tol: 0 });
  ok(/at least/.test(await err() + ' ' + await note()) && await size() === sz, 'degree 3 with 3 points refused');
  // 3: fewest within tolerance
  await rebuild({ method: 'tolerance', tol: 0.5 });
  const big = await size(); const nb = big.split('x').map(Number);
  ok(/Rebuilt:/.test(await note()), 'fewest within 0.5: ' + big + ' ' + (await note()).slice(0, 120));
  await js('[data-nurbs-undo]'); await page.waitForTimeout(300);
  await rebuild({ method: 'tolerance', tol: 0.05 });
  const sm = (await size()).split('x').map(Number);
  const d05 = Number((/as it was: ([\d.e-]+) mm/.exec(await note()) || [])[1]);
  ok(d05 <= 0.05 && nb[0] * nb[1] <= sm[0] * sm[1], `0.05 gives ${sm.join('x')} within ${d05}; 0.5 gave no more points (${big})`);
  await js('[data-nurbs-undo]'); await page.waitForTimeout(300);
  // 8: save and reopen keeps the new surface
  await rebuild({ by: 'spans', nu: 6, nv: 4 });
  const keep = await S(`(() => { const text = JSON.stringify(s.doc); s.load(null); s.load(s.N.doc.cleanDoc(JSON.parse(text))); const g = s.doc.items.find((i) => i.id === "${sid}").surface; return g.cvs.length + 'x' + g.cvs[0].length; })()`);
  ok(keep === '9x7', 'saved and reopened: the new surface is kept (' + keep + ')');
  if (app === 'partcraft') {
    // 7: a trimmed surface keeps its trim
    await S('(s.load(null), true)');
    const id2 = await S(mk.replace('return r.ids[0]', "const t = N.tools.run(r.doc, 'surface.trimCircle', { surface: r.ids[0], u: 0.5, v: 0.5, r: 0.2, hole: true }); s.push(t.doc, 'trim'); return r.ids[0]"));
    const trim0 = await S(`JSON.stringify(s.doc.items.find((i) => i.id === "${id2}").trim)`);
    await js('[data-nurbs-start="surface.rebuild"]');
    await setv('[data-nurbs-opt="by"]', 'spans'); await setv('[data-nurbs-opt="nu"]', '6'); await setv('[data-nurbs-opt="nv"]', '4');
    await js(`[data-nurbs-pick="${id2}"]`); await js('[data-nurbs-run]'); await page.waitForTimeout(700);
    const trim1 = await S(`JSON.stringify(s.doc.items.find((i) => i.id === "${id2}").trim)`);
    ok(trim0 && trim0 !== 'null' && trim1 === trim0, 'trimmed surface: rebuilt and the trim is kept, unchanged');
    await page.screenshot({ path: path.join(OUT, app + '-trimmed.png') });
  }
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

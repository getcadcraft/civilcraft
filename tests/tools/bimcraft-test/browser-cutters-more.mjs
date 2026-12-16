#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-cutters-more.mjs — the Cutting solid (MW.375) in the lab, what browser-cutters.mjs does not click: the word CUTTER typed
 * in a command-line layout, a click on a wall face in 3D, an outline, a sleeve sized from a picked round duct, the walls schedule's net
 * area and the help topic.
 *   tools/gpu-remote/run.sh --session mw375 --lab -- tools/bimcraft-test/browser-cutters-more.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const rel = (a, b, e = 0.03) => Math.abs(a - b) <= e * Math.abs(b);
fs.mkdirSync('tmp/mw375', { recursive: true });
const browser = await launch({ webgl: true });
/** A signed-in tab on the lab; `layout` sets the workspace before the page's own scripts. */
async function tab(query, layout) {
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1300 } });
  await ctx.addCookies(labCookie());
  if (layout) await ctx.addInitScript((l) => { try { localStorage.setItem('cc-workspace', l); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch (e) { /* none */ } }, layout);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.goto(BASE + '/lab/bimcraft' + query, { waitUntil: 'networkidle' });
  return { ctx, page, errors };
}
try {
  console.log('== CUTTER typed in the Duncan layout (a layout with a command line)');
  {
    const d = await tab('', 'duncan');
    await d.page.click('[data-empty] [data-new]'); await d.page.waitForSelector('dialog.bc-new'); await d.page.click('[data-new-ok]');
    await d.page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 60000 }); await d.page.waitForTimeout(1500);
    const box = await d.page.evaluate(() => { const r = window.bimcraftPlan.view.canvas.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await d.page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });   // the drawing commands work with Draw on
    await d.page.waitForTimeout(500);
    await d.page.mouse.move(...box);
    await d.page.keyboard.type('CUTTER'); await d.page.keyboard.press('Enter'); await d.page.waitForTimeout(800);
    ok(await d.page.evaluate(() => window.bimcraftPlan.state.tool) === 'cutter', 'the word starts the tool', await d.page.evaluate(() => window.bimcraftPlan.state.tool));
    ok(!d.errors.length, 'no page error', d.errors);
    await d.ctx.close();
  }
  const { page, errors } = await tab('?space=paper&workspace=standard', 'standard');   // the classic window: its own tool rows
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.cutters.hide'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log(await machine(page));
  const settled = async () => { await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }); await page.waitForTimeout(500); };
  await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.evaluate(() => document.querySelector('[data-model-layout="plan"]')?.click()); await page.waitForTimeout(800);
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 60000 }); await settled();
  const commit = (src) => page.evaluate(async (src) => {
    const M = {};
    for (const [k, f] of [['OPS', 'model-ops'], ['MW', 'model-walls'], ['MEP', 'mep-model']]) M[k] = await import('/assets/apps/bimcraft/dev/' + f + '.js');
    const A = window.bimcraftPicture.ext, lv = A.S.data.levels;
    A.commit(new Function('M', 'lv', 'return ' + src)(M, lv), { label: 'Test', verb: 'Drew' });
  }, src);
  const read = () => page.evaluate(async () => {
    const CM = await import('/assets/apps/bimcraft/dev/cutters-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const ed = window.bimcraftPicture.ext.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid);
    return { wall: CM.candidatesOf(w).filter((e) => e.kind === 'wall').reduce((s, e) => s + CM.volumeOf(w, e.id), 0), list: CM.readCutters(w) };
  });
  const at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await settled(); };
  const tool = async (n) => { await page.evaluate((n) => { const b = document.querySelector('[data-mtool="' + n + '"]'); b.closest('details')?.setAttribute('open', ''); b.click(); }, n); await page.waitForTimeout(300); };
  await commit(`M.OPS.drawWalls({ storey: lv[0].guid, segs: [{ a: [0, 0], b: [8000, 0] }], typeKey: M.MW.typeAt('int-2x4', 200), height: 3000 })`); await settled();
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.scale = 0.08; pv.cx = 1500; pv.cy = 0; pv.userMoved = true; pv.render(); });

  await tool('cutter');
  ok(await page.isVisible('[data-mopts="cutter"]'), 'the options row shows', await page.evaluate(() => { const r = document.querySelector('[data-mopts="cutter"]'), chain = []; for (let e = r; e && e !== document.body; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === 'none') chain.push(e.tagName + '.' + e.className + (e.hidden ? ' hidden' : '')); const s = window.bimcraftPlan.state; return { row: !!r, chain, tool: s.tool, on: s.on, layout: s.layout, btn: !!document.querySelector('[data-mtool="cutter"]') }; }));
  console.log('== an outline, clicked in the plan');
  const v0 = (await read()).wall;
  await page.selectOption('[data-cutter-shape]', 'outline');
  await page.fill('[data-cutter-height]', '800'); await page.press('[data-cutter-height]', 'Tab');
  await page.fill('[data-cutter-base]', '1000'); await page.press('[data-cutter-base]', 'Tab');
  for (const q of [[1000, -500], [2000, -500], [2000, 500], [1000, 500]]) await planClick(...q);
  await page.keyboard.press('Enter'); await settled();
  let r = await read();
  ok(r.list.length === 1 && r.list[0].shape === 'outline' && rel(v0 - r.wall, 1 * 0.2 * 0.8), 'a 1000 × 800 outline cuts 0.16 m³ right through (' + (v0 - r.wall).toFixed(4) + ')', r.list);

  console.log('== the walls schedule takes the through cut off the net area');
  const sch = await page.evaluate(() => window.bimcraftPicture.ext.schedules().walls);
  const num = (name) => parseFloat(String(sch.total[sch.head.indexOf(name)]).replace(',', '.'));
  ok(rel(num('Gross area') - num('Net area'), 0.8, 0.02) && rel(num('Deductions'), 0.8, 0.02), 'gross − net = 1 × 0.8 = 0.8 m²', sch);

  console.log('== a sleeve sized from a picked round duct');
  await commit(`M.MEP.placeRun({ storey: lv[0].guid, kind: 'duct', system: 'supply', shape: 'round', w: 200, points: [[6000, -1500, 1200], [6000, -600, 1200]] })`); await settled();
  await tool('select');
  const picked = await page.evaluate(async () => {
    const M = await import('/assets/apps/bimcraft/dev/mep-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const A = window.bimcraftPicture.ext, ed = A.ed(), run = M.readRuns(new ModelWriter(ed.W, ed.api, ed.mid))[0];
    if (!run) return null;
    A.host.select([A.kb() + (run.parts[0] ?? run.id)]); A.renderProps();
    return { w: M.sectionOf(run).w };
  });
  await tool('cutter'); await page.waitForTimeout(300);
  const dia = await page.inputValue('[data-cutter-diameter]');
  ok(!!picked && await page.inputValue('[data-cutter-preset]') === 'round' && parseFloat(dia) === Math.round(picked.w + 50), 'round sleeve, diameter = the duct + 25 mm all round', [picked, dia]);

  console.log('== a click on the wall face in 3D');
  await tool('select'); await page.evaluate(() => window.bimcraftPicture.ext.host.select([]));   // a picked duct would set the sleeve again
  await page.evaluate(() => document.querySelector('[data-model-layout="split"]').click()); await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-toolbar] [data-view="front"]').click()); await page.waitForTimeout(1500);
  await tool('cutter');   // the sizes are typed with the tool in hand: its row shows only then
  await page.selectOption('[data-cutter-preset]', 'free'); await page.selectOption('[data-cutter-shape]', 'box');
  for (const [a, v] of [['width', '600'], ['depth', '300'], ['height', '400']]) { await page.fill('[data-cutter-' + a + ']', v); await page.press('[data-cutter-' + a + ']', 'Tab'); }
  ok(await page.evaluate(() => window.bimcraftPlan.state.on && window.bimcraftPlan.state.tool === 'cutter'), 'split view, the tool in hand');
  const pt = await page.evaluate(async () => {
    const { apply4 } = await import('/assets/apps/bimcraft/dev/ifc-util.js');
    const A = window.bimcraftPicture.ext, ed = A.ed(), p = apply4(ed.api.GetCoordinationMatrix(ed.mid), 4, 1.5, 0.1);
    const q = A.host.viewer().project(p);
    return q && [q.x, q.y];
  });
  const b4 = await read();
  if (pt) { await page.mouse.click(pt[0], pt[1]); await settled(); }
  r = await read();
  ok(r.list.length === b4.list.length + 1 && rel(b4.wall - r.wall, 0.6 * 0.4 * 0.15, 0.05), 'a recess where the face was clicked: 0.036 m³ (' + (b4.wall - r.wall).toFixed(4) + ')', [pt, r.list.length]);
  await page.screenshot({ path: 'tmp/mw375/11-3d.png' });

  console.log('== the help topic');
  const help = await page.evaluate(async () => { const t = await (await fetch('/assets/apps/bimcraft/dev/help/help.js', { cache: 'no-store' })).text(); return t.includes('cutting-solids') && t.includes('Sleeves for pipes and ducts'); });
  ok(help, 'Cutting solids is in the app’s help');
  ok(!errors.length, 'no page error', errors);
} catch (e) { fail++; console.log('  FAIL script: ' + (e.stack || e.message)); }
console.log(pass + ' ok, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);

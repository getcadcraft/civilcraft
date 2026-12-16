#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test */
/**
 * browser-mw685-plan-regions.mjs — MW.685 on the real /lab/bimcraft page (a new model, walls and windows drawn by hand):
 *   1 two windows with a sill at 1.6 m on a plan cut at 1.2 m; Plan region at 1.8 m round one: only that one is cut; overlap
 *     note; copy to another plan; saved and opened again: still so
 *   2 south elevation with depth cueing: the wall further back paler on screen and in the drawing set's PDF
 *   node tools/bimcraft-test/browser-mw685-plan-regions.mjs                 here
 *   tools/gpu-remote/run.sh --session mw685 --lab -- tools/bimcraft-test/browser-mw685-plan-regions.mjs     on the workstation
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tmp/shots/mw685'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1200 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-workspace', 'standard'], ['cc-fit', 'never'], ['bimcraft.units', 'mm']]) localStorage.setItem(k, v); } catch (e) { /* another origin */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push(m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 500) => page.waitForTimeout(ms);
const ev = (f, a) => page.evaluate(f, a);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => wait(300));
const click = async (sel) => { await ev((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel); await wait(); await settled(); };
const at = (x, y) => ev(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 3 }); await page.mouse.click(px, py); await wait(150); };
const tool = async (n) => { await ev((x) => document.querySelector('[data-mtool="' + x + '"]').click(), n); await wait(300); };
const frame = async () => { await ev(() => { const v = window.bimcraftPlan.view; v.resize(); v.fitPage({ x0: -3000, y0: -3000, x1: 12000, y1: 12000 }); v.render(); }); await wait(); };
/** Is the middle of each window cut out of the wall on the plan shown? */
const opened = () => ev(() => {
  const S = window.bimcraftPlan.state, sc = window.bimcraftPlan.view.scene;
  const inside = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < p[i][0] + (y - p[i][1]) / (p[j][1] - p[i][1]) * (p[j][0] - p[i][0])) c = !c; return c; };
  return S.data.openings.filter((o) => o.storey === S.level).sort((a, b) => a.offset - b.offset).map((o) => {
    const w = S.data.walls.find((x) => x.id === o.wall), L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
    // across the whole thickness: the reference line may be a face
    const hit = [-0.3, 0.3].map((k) => [w.a[0] + u[0] * (o.offset + o.width / 2) - u[1] * w.t * k, w.a[1] + u[1] * (o.offset + o.width / 2) + u[0] * w.t * k]);
    const poly = w.outline || null;
    const covered = sc.walls.some((s) => s.guid === w.guid && (s.pieces || [s.poly]).some((p) => hit.some((q) => inside(q[0], q[1], p))));
    return { x: Math.round(w.a[0] + u[0] * (o.offset + o.width / 2)), sill: o.sill, cut: !covered };
  });
});

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 }).catch(() => {});
  if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
  await settled();
  console.log(await machine(page));
  const levels = await ev(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  const L1 = levels[0], L2 = levels[1];
  ok(!!L2, 'a new model with two levels', levels);
  await click('[data-pb-plan="' + L1.guid + '"]');
  await ev(() => document.querySelector('[data-model-layout="plan"]')?.click()); await wait(800);
  await frame();
  // an L-shaped building: the wall at y = 5000 stands 5 m behind the one at y = 0, seen from the south
  await tool('wall');
  for (const p of [[0, 0], [4000, 0], [4000, 5000], [9000, 5000], [9000, 9000], [0, 9000], [0, 0]]) await planClick(...p);
  await wait(1500); await settled();
  await page.keyboard.press('Escape'); await tool('select'); await frame();
  await tool('window');
  await ev(() => Object.assign(window.bimcraftPlan.state.open.window, { sill: 1600, height: 600, width: 800 }));
  await planClick(1000, 0); await wait(900); await settled();
  await planClick(3000, 0); await wait(900); await settled();
  await tool('select'); await frame();
  let w = await opened();
  ok(w.length === 2 && w.every((x) => x.sill === 1600 && !x.cut), '1.2 m cut: neither window (sill 1.6 m) is cut out of the wall', w);
  await shot('1-before');

  console.log('== plan region');
  await tool('planregion');
  ok(await page.isVisible('[data-pr-cut]'), 'the Plan region tool and its row');
  await page.fill('[data-pr-cut]', '1800mm'); await page.press('[data-pr-cut]', 'Enter');
  const x1 = w[0].x;
  for (const p of [[x1 - 700, -700], [x1 + 700, -700], [x1 + 700, 700], [x1 - 700, 700], [x1 - 700, -700]]) await planClick(...p);
  await wait(1200); await settled();
  let regions = await ev(() => window.bimcraftPlanRegions.list());
  ok(regions.length === 1 && regions[0].cut === 1800 && regions[0].pts.length === 4, 'a region drawn, cut at 1800', regions);
  w = await opened();
  ok(w[0].cut && !w[1].cut, 'the window inside the region is cut, the other is not', w);
  await shot('2-region-tool');
  await tool('select'); await wait();
  const outline = await ev(() => { const s = window.bimcraftPlan.view.overlay; return (s?.dashed || []).length + (s?.lines || []).length; });
  ok(outline === 0, 'no outline once the tool is off', outline);
  await shot('3-region-no-outline');
  const sheetScene = await ev((guid) => { const i = window.bimcraftRes.api.ask('sheetInput'); const p = i.plans.find((x) => x.ref === guid); return p.scene.walls.reduce((n, x) => n + (x.pieces || []).length, 0); }, L1.guid);
  const shownScene = await ev(() => window.bimcraftPlan.view.scene.walls.reduce((n, x) => n + (x.pieces || []).length, 0));
  ok(sheetScene === shownScene, 'the sheets draw the plan with its region', [sheetScene, shownScene]);

  // overlap note, copy to plans, delete
  await tool('planregion');
  for (const p of [[x1, 500], [x1 + 1500, 500], [x1 + 1500, 1800], [x1, 1800], [x1, 500]]) await planClick(...p);
  await wait(1200); await settled();
  ok(/overlap/i.test(await page.textContent('[data-pr-note]')), 'overlapping regions: the row says the last drawn wins', await page.textContent('[data-pr-note]'));
  ok((await ev(() => window.bimcraftPlanRegions.list())).length === 2, 'a second region drawn');
  await shot('3b-overlap');
  await click('[data-pr-del]'); await wait(800);
  ok((await ev(() => window.bimcraftPlanRegions.list())).length === 1, 'Delete region removes the picked one');
  await click('[data-pr-copy]');
  await page.check('[data-pr-to="' + L2.guid + '"]'); await page.click('[data-pr-ok]'); await wait(1200); await settled();
  await tool('select');
  await click('[data-pb-plan="' + L2.guid + '"]');
  await tool('planregion');
  regions = await ev(() => window.bimcraftPlanRegions.list());
  ok(regions.length === 1 && regions[0].cut === 1800, 'Copy to plans: the other level has it', regions);
  await tool('select');

  // save, open again
  const bytes = await ev(() => Array.from(window.bimcraftLive.editor.save()));
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('[data-file]', { name: 'mw685.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 }); await wait(2500);
  await ev(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await ev(() => window.bimcraftPlan?.view && window.bimcraftPlan.state.on))) await ev(() => document.querySelector('[data-model-draw], [data-model-toggle]')?.click());
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 60000 }); await settled();
  const l1 = await ev(() => window.bimcraftPlan.state.data.levels[0].guid);
  await click('[data-pb-plan="' + l1 + '"]');
  await ev(() => document.querySelector('[data-model-layout="plan"]')?.click()); await wait(800);
  await frame();
  w = await opened();
  ok(w.length === 2 && w[0].cut && !w[1].cut, 'saved and opened again: still cut inside the region only', w);
  await shot('4-reopened');

  console.log('== depth cueing');
  await click('[data-pb-projected="elevation:south"]');
  await page.check('[data-pj-cue]');
  await page.fill('[data-pj-cue-near]', '0mm'); await page.fill('[data-pj-cue-far]', '5000mm'); await page.fill('[data-pj-cue-faint]', '30');
  await shot('5-dialog');
  await page.click('[data-pj-save]'); await wait(1500); await settled();
  await click('[data-pb-elev="south"]'); await wait(2000);
  const paths = await ev(() => [...document.querySelectorAll('[data-ev-cue]')].map((p) => ({ shade: Number(p.getAttribute('data-ev-cue')), opacity: getComputedStyle(p).strokeOpacity, len: p.getAttribute('d').length })));
  ok(paths.some((p) => Math.abs(p.shade - 0.3) < 0.05 && Math.abs(Number(p.opacity) - p.shade) < 0.001), 'the elevation draws the wall further back paler', paths);
  await shot('6-elevation');
  const pdf = await ev(() => { const r = window.bimcraftRes.api.ask('setPdfBytes', {}); return r ? new TextDecoder('latin1').decode(r.bytes) : ''; });
  const greys = [...new Set([...pdf.matchAll(/ w (0\.\d+) G /g)].map((m) => Number(m[1])))];
  ok(greys.some((g) => Math.abs(g - 0.7) < 0.05), 'the drawing set PDF strokes it in the same grey', greys);
  if (pdf) fs.writeFileSync(path.join(SHOTS, 'set.pdf'), Buffer.from(pdf, 'latin1'));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message));
  await shot('error').catch(() => {});
}
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 5));
console.log(`\n${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.613 (lanes of 2026-12-12 and -13) in the real /lab/bimcraft page: two picked eaves, an outlet clicked on a gutter with a real pointer click,
 * the Gutters and downpipes schedule, gutters on a barrel and a mansard roof, Keep on roof type then a new roof of that type, an elevation and a section of a guttered roof.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw613 --lab --timeout 600 -- tools/bimcraft-test/browser-gutters613b.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), SHOTS = path.join(REPO, 'tmp/shots/mw613');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); } catch { /* another origin */ } });
const page = await ctx.newPage(), problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.setDefaultTimeout(90000);
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(150));
const T = {
  ok, shot, settled,
  newPlan: async () => {
    await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
    await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 }).catch(() => {});
    if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
    await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 90000 });
    await settled(); await page.waitForTimeout(400);
  },
  planClick: async (x, y) => {
    const [px, py] = await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
    await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(60);
  },
  tool: (name) => page.evaluate((n) => { document.querySelector('[data-mtool="' + n + '"]').click(); }, name).then(() => page.waitForTimeout(250)),
  finish: async () => {
    ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
    console.log(`\n${pass} ok, ${fail} failed`);
    await browser.close();
    process.exit(fail ? 1 : 0);
  },
};
const facts = () => page.evaluate(async () => {
  const U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const w = new W.ModelWriter(e.W, e.api, e.mid), roofs = S.readDerived(w).roofs;
  const segs = U.ids(e.api, e.mid, 'IFCPIPESEGMENT').map((id) => e.api.GetLine(e.mid, id, false)), k = (x) => x.PredefinedType?.value;
  return { n: roofs.length, guid: roofs[0]?.guid, gutters: roofs[0]?.gutters, nG: segs.filter((x) => k(x) === 'GUTTER').length, nP: segs.filter((x) => k(x) === 'RIGIDSEGMENT').length, set: roofs[0] ? w.readPset(roofs[0].id, 'CadCraft_RoofGutters') : null, shape: roofs[0]?.shape?.kind || '' };
});
const pickRoof = () => page.evaluate(async () => {
  const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
  const r = S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs[0];
  window.bimcraftVis.pick([window.bimcraftRes.api.kb() + r.parts[0]]);
});
try {
  await T.newPlan();
  await T.tool('wall');
  for (const [x, y] of [[0, 0], [8000, 0], [8000, 6000], [0, 6000], [0, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), st = window.bimcraftPlan.state.data.levels[0].guid;
    e.modelChange(O.placeRoof({ storey: st, seed: [4000, 3000], pitch: 30, overhang: 600, fascia: 150 }), { label: 'Roof' });
  });
  await page.evaluate(() => window.bimcraftRes.api.refresh()); await T.settled(); await page.waitForTimeout(800);
  await T.tool('select');
  await pickRoof(); await page.waitForTimeout(800);
  console.log('== 1. a hip roof, gutters on, then only two eaves');
  await page.check('[data-mp-rfgutters]'); await T.settled(); await page.waitForTimeout(1200);
  let f = await facts();
  ok(f.nG === 4 && f.nP === 4, 'four gutters and four downpipes', [f.nG, f.nP]);
  await pickRoof(); await page.waitForTimeout(700);
  const eaveIds = await page.$$eval('[data-mp-rfguteave]', (xs) => xs.map((x) => x.getAttribute('data-mp-rfguteave')));
  ok(eaveIds.length === 4, 'the panel lists the four eaves with a tick each', eaveIds.length);
  for (const id of eaveIds.slice(2)) { await page.uncheck('[data-mp-rfguteave="' + id + '"]'); await T.settled(); await page.waitForTimeout(900); await pickRoof(); await page.waitForTimeout(600); }
  f = await facts();
  ok(f.nG === 2 && f.nP === 2 && Array.isArray(f.gutters.edges) && f.gutters.edges.length === 2, 'two picked eaves: two gutters and two downpipes', [f.nG, f.nP, f.gutters?.edges]);
  console.log('== 2. place an outlet by clicking on a gutter');
  const aim = await page.evaluate(async () => {
    const R = await import('/assets/apps/bimcraft/dev/res-roof.js'), G = await import('/assets/apps/bimcraft/dev/res-gutters.js'), MO = await import('/assets/apps/bimcraft/dev/model-ops.js'), L = await import('/assets/apps/bimcraft/dev/model-rooms.js');
    const e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed(), snap = MO.snapshotModel(e), r = snap.derived.roofs[0], wl = snap.levels.find((l) => l.guid === r.walls);
    const o = L.loopAt(MO.loopsOf(e, wl.id).outlines, r.seed), plan = R.roofGeometry(o.poly, R.edgeKinds(o.poly, snap.walls.filter((w) => w.storey === wl.id), r), { thickness: r.thickness, fascia: r.fascia, soffit: r.soffit });
    const run = G.gutterRuns(plan, r.gutters)[0], off = 38.1 + r.gutters.width / 2;
    return { edge: run.edge, x: run.a[0] + run.u[0] * run.len * 0.25 + run.out[0] * off, y: run.a[1] + run.u[1] * run.len * 0.25 + run.out[1] * off };
  });
  await pickRoof(); await page.waitForTimeout(700);
  await page.click('[data-mp-rfgutoutlet]'); await page.waitForTimeout(300);
  await T.planClick(aim.x, aim.y); await T.settled(); await page.waitForTimeout(1200);
  f = await facts();
  console.log('   ' + JSON.stringify({ aim, outlets: f.gutters?.outlets, nG: f.nG, nP: f.nP }));
  ok(f.gutters.outlets.length === 1 && f.gutters.outlets[0].edge === aim.edge && Math.abs(f.gutters.outlets[0].t - 0.25) < 0.03, 'the click put one outlet a quarter along its gutter', f.gutters.outlets);
  ok(f.nP === 1 && f.nG === 3, 'one downpipe; that gutter is in two pieces and the other picked eave is one level piece', [f.nG, f.nP]);
  await shot('10-outlet');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(900);
  f = await facts();
  ok(f.gutters.outlets.length === 0 && f.nP === 2, 'one Undo takes the outlet back', [f.gutters.outlets, f.nP]);
  console.log('== 3. the schedule');
  await page.evaluate(() => { const s = document.querySelector('[data-msched-kind]'); if (s) { s.value = 'gutters'; s.dispatchEvent(new Event('change', { bubbles: true })); } });
  await page.waitForTimeout(800);
  const rows = await page.$$eval('[data-msched] tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
  const foot = await page.$$eval('[data-msched] tfoot td', (c) => c.map((x) => x.textContent));
  console.log('   ' + JSON.stringify(rows) + ' ' + JSON.stringify(foot));
  ok(rows.length === 1 && rows[0][5] === '2' && foot[5] === '2', 'the Gutters and downpipes schedule: one roof, two downpipes, the same in the total row', rows);
  await shot('11-schedule');
  console.log('== 4. a barrel roof');
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-rfshape]', 'barrel'); await T.settled(); await page.waitForTimeout(1500);
  f = await facts();
  console.log('   ' + JSON.stringify({ shape: f.shape, nG: f.nG, nP: f.nP, set: f.set }));
  ok(f.shape === 'barrel' && f.nG >= 1 && f.nP >= 1, 'a barrel roof carries gutters on its eaves', f);
  await pickRoof(); await page.waitForTimeout(700);
  ok(await page.locator('[data-mp-rfgutters]').count() === 1, 'the Rainwater rows are in the panel of a barrel roof');
  await shot('12-barrel');
  console.log('== 5. a mansard roof');
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-rfshape]', 'mansard'); await T.settled(); await page.waitForTimeout(1500);
  f = await facts();
  ok(f.shape === 'mansard' && f.nG >= 1 && f.nP >= 1, 'a mansard roof keeps gutters on its eaves', [f.shape, f.nG, f.nP]);
  await shot('13-mansard');
  console.log('== 6. Keep on roof type, then a new roof of that type');
  for (let i = 0; i < 2; i++) { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await T.settled(); await page.waitForTimeout(900); }
  f = await facts();
  ok(f.shape === '' && f.nG === 2, 'two Undos: the hip roof with its two picked eaves again', [f.shape, f.nG]);
  await pickRoof(); await page.waitForTimeout(700);
  await page.selectOption('[data-mp-eltype="roof"]', 'roof-generic'); await T.settled(); await page.waitForTimeout(1200);
  const set = async (act) => { await pickRoof(); await page.waitForTimeout(600); await act(); await T.settled(); await page.waitForTimeout(900); };
  const typeIn = async (sel, v) => { await page.fill(sel, v); await page.press(sel, 'Enter'); };
  await set(() => page.selectOption('[data-mp-rfgutprofile]', 'box'));
  await set(() => typeIn('[data-mp-rfgutwidth]', '150 mm'));
  await set(() => typeIn('[data-mp-rfgutfall]', '1'));
  await set(() => page.selectOption('[data-mp-rfgutpipe]', 'square'));
  await set(() => typeIn('[data-mp-rfgutpipesize]', '100 mm'));
  await set(() => page.click('[data-mp-rfguttype]'));
  await page.evaluate(() => window.bimcraftPlan.view.fit({ x0: -2000, y0: -3000, x1: 20000, y1: 9000 })); await page.waitForTimeout(300);
  await T.tool('wall');
  for (const [x, y] of [[12000, 0], [18000, 0], [18000, 6000], [12000, 6000], [12000, 0]]) { await T.planClick(x, y); await T.settled(); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await T.tool('roof');
  await page.selectOption('[data-eltype-new="roof"] >> nth=0', 'roof-generic', { force: true });
  await T.planClick(15000, 3000); await T.settled(); await page.waitForTimeout(1500);
  const roofs = await page.evaluate(async () => {
    const S = await import('/assets/apps/bimcraft/dev/model-slabs.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), e = window.bimcraftLive?.editor || window.bimcraftRes.api.ed();
    return S.readDerived(new W.ModelWriter(e.W, e.api, e.mid)).roofs.map((r) => ({ typeKey: r.typeKey, gutters: r.gutters, totals: r.gutterTotals }));
  });
  console.log('   ' + JSON.stringify(roofs));
  const g2 = roofs[1]?.gutters;
  ok(roofs.length === 2 && roofs[1].typeKey === 'roof-generic' && g2?.profile === 'box' && g2.width === 150 && g2.fall === 0.01 && g2.pipe === 'square' && g2.pipeSize === 100, 'the new roof of the type has the same gutter shape, width, fall and downpipe', g2);
  ok(g2?.edges === 'all' && g2.outlets.length === 0 && roofs[1].totals?.pipes === 4, '… on all its eaves (picked eaves stay with the first roof): four downpipes', [g2?.edges, roofs[1]?.totals]);
  await shot('14-type');
  console.log('== 7. an elevation and a section through the guttered roofs');
  const view = (dir, cut) => page.evaluate(async ({ dir, cut }) => {
    const V = await import('/assets/apps/bimcraft/dev/res-views.js'), P = await import('/assets/apps/bimcraft/dev/model-plan.js'), U = await import('/assets/apps/bimcraft/dev/ifc-util.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js');
    const A = window.bimcraftRes.api, e = window.bimcraftLive?.editor || A.ed(), model = A.host.model(), ifc = A.host.ifc(), w = new W.ModelWriter(e.W, e.api, e.mid);
    const M = P.viewerToPlan(ifc.api.GetCoordinationMatrix(model.modelID), w.storeyWorld(A.S.data.levels[0].id));
    const v = V.projectView(V.modelTriangles(model, M, {}), { dir, ...(cut ? { cut: { o: cut } } : {}) });
    const kb = A.kb(), kind = new Map(U.ids(e.api, e.mid, 'IFCPIPESEGMENT').map((id) => [kb + id, e.api.GetLine(e.mid, id, false).PredefinedType?.value]));
    const n = (keys, k) => new Set(keys.filter((x) => kind.get(x) === k)).size;
    const lines = v.lines.map((l) => l[4]), cuts = v.cuts.map((c) => c.key);
    return { gutterLines: n(lines, 'GUTTER'), pipeLines: n(lines, 'RIGIDSEGMENT'), gutterCuts: n(cuts, 'GUTTER') };
  }, { dir, cut });
  const south = await view([0, 1], null), sec = await view([1, 0], [4000, 3000]);
  console.log('   ' + JSON.stringify({ south, sec }));
  ok(south.gutterLines >= 2 && south.pipeLines >= 2, 'the south elevation draws the gutter profiles and downpipes', south);
  ok(sec.gutterCuts >= 1 && sec.pipeLines >= 1, 'a section through x = 4000 cuts a gutter and draws a downpipe beyond', sec);
  await T.tool('section');
  await T.planClick(4000, -2000); await T.planClick(4000, 8000); await T.settled();
  await page.waitForFunction(() => window.bimcraftRes.state.secs.length === 1);
  await page.click('[data-res-sheetsopen]', { force: true }).catch(() => page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click()));
  await page.waitForSelector('[data-res-shlist] button', { timeout: 120000 });
  const sheets = await page.$$eval('[data-res-shlist] button', (b) => b.map((x) => x.textContent));
  console.log('   ' + JSON.stringify(sheets));
  for (const [num, name] of [['A-201', '15-elevation'], ['A-301', '16-section']]) {
    const i = sheets.findIndex((x) => x.startsWith(num));
    ok(i >= 0, 'Sheets has ' + num, sheets);
    if (i >= 0) { await page.click('[data-res-shlist] button[data-sheet="' + i + '"]'); await page.waitForTimeout(600); await page.locator('[data-res-shview]').screenshot({ path: path.join(SHOTS, name + '.png') }); }
  }
} catch (e) { T.ok(false, 'script error: ' + (e.stack || e).toString().slice(0, 500)); await shot('99-error').catch(() => {}); }
await T.finish();

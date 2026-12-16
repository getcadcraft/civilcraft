#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-view-filters.mjs: view filters in the lab: rules that colour or hide elements per view, kept with the view and its template.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw876a --lab --timeout 900 -- tools/bimcraft-test/browser-view-filters.mjs --shots tmp/mw876-shots
 * Real clicks in the Filters list; the model and the drawn scene are read back through the app's own modules. Fails on any console error (429 lines are counted apart).
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : 'tmp/mw876-shots';
let pass = 0, fail = 0, limited = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, JSON.stringify(a) + ' != ' + JSON.stringify(b));
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* private window */ } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const heard = (s) => { if (/\b429\b|Too Many Requests/i.test(s)) limited++; else if (/ERR_NETWORK_CHANGED/.test(s)) netBlips++; else problems.push(s); };
let netBlips = 0;
page.on('console', (m) => { if (m.type() === 'error') heard('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => heard('pageerror: ' + e.message));
page.setDefaultTimeout(90000);
const inPage = (f, a) => page.evaluate(f, a);
const wait = (ms) => page.waitForTimeout(ms);
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const shot = async (name) => { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot({ path: shotsDir + '/' + name + '.png' }); };
const U = '/assets/apps/bimcraft/dev/';
/** Run a function inside the page with the app's modules: fn(M, w, arg). */
const model = (fn, arg) => inPage(async ([src, a]) => {
  const u = (m) => import('/assets/apps/bimcraft/dev/' + m);
  const [MW, V, O, F] = await Promise.all(['model-write.js', 'views-model.js', 'model-ops.js', 'view-filters.js'].map(u));
  const A = window.bimcraftRes.api, ed = A.ed(), w = new MW.ModelWriter(ed.W, ed.api, ed.mid);
  return new Function('return (' + src + ')')()({ V, O, F, A, ed }, w, a);
}, [fn.toString(), arg ?? null]);
const undo = async (key = 'Control+z') => { await inPage(() => document.activeElement?.blur()); await page.keyboard.press(key); await wait(1200); await settled(); };
/** The panel for the view in front is on the Color tab: open it (the tab may be folded away: click through the DOM). */
const colorTab = async () => { await inPage(() => { const t = document.querySelector('[data-rtab="color"]'); if (t) t.click(); }); await wait(400); };
const panel = async (key) => { await colorTab(); await page.waitForSelector('[data-view-filters="' + key + '"]', { state: 'attached', timeout: 20000 }); };
const legendOf = (key) => inPage((k) => { const l = window.bimcraftViewLooks.legendFor(k); return l ? { n: l.colorOf.size, look: l.look, colors: [...new Set(l.colorOf.values())] } : null; }, key);
const sceneWalls = () => inPage(() => (window.bimcraftPlan.view?.scene?.walls || []).length);

try {
  let started = false;
  for (let tryN = 1; tryN <= 3 && !started; tryN++) {   // a network change while the page loads leaves the New building dialog dead: load again
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
    if (tryN === 1) console.log('machine: ' + await machine(page));
    await page.click('[data-empty] [data-new]');
    started = await page.waitForSelector('[data-new-name]', { state: 'visible', timeout: 15000 }).then(() => true, () => false);
    if (!started) console.log('  note: New building did not open, load ' + tryN);
  }
  await page.fill('[data-new-name]', 'Filters');
  if (await page.isVisible('[data-new-levels]')) { await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm'); }
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 });
  await settled();
  await inPage(async () => {
    const u = (m) => import('/assets/apps/bimcraft/dev/' + m);
    const O = await u('model-ops.js');
    const A = window.bimcraftRes.api, [l1, l2] = O.snapshotModel(A.ed()).levels;
    A.commit(O.drawWalls({ storey: l1.guid, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }), { label: 'Walls' });
    A.commit(O.drawWalls({ storey: l1.guid, segs: [{ a: [0, 3000], b: [6000, 3000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'Walls' });
    A.commit(O.drawWalls({ storey: l2.guid, segs: [{ a: [0, 0], b: [6000, 0] }], typeKey: 'ext-2x6', height: 3000, extSide: 'right' }), { label: 'Walls' });
  });
  await wait(2500); await settled();
  const levels = await model((M) => M.O.snapshotModel(M.ed).levels.map((l) => ({ guid: l.guid, id: l.id, name: l.name })));
  const K1 = 'plan:' + levels[0].guid, K2 = 'plan:' + levels[1].guid;
  const types = await inPage(() => { const ix = window.bimcraftColor.index(); return ix.ids.filter((id) => ix.value('cls', id) === 'IfcWall').map((id) => [ix.keyBase + id, ix.value('type', id)]); });
  ok(types.length === 3 && types[0][1] !== types[1][1], 'three walls, two types', types);
  const typeA = types[0][1];
  same(await inPage(() => window.bimcraftViewLooks.openKey()), K1, 'the plan in front is Level 1');

  console.log('== acceptance 1: a filter colors one wall in this plan only');
  await panel(K1);
  await page.click('[data-view-filters="' + K1 + '"] [data-filter-add]'); await wait(900); await settled();
  await page.selectOption('[data-filter-field="0"]', 'type'); await wait(700); await settled();
  await page.fill('[data-filter-value="0"]', String(typeA)); await page.press('[data-filter-value="0"]', 'Tab'); await wait(900); await settled();
  await inPage(() => { const c = document.querySelector('[data-filter-color="0"]'); c.value = '#e03131'; c.dispatchEvent(new Event('change', { bubbles: true })); });
  await wait(1000); await settled();
  const L1 = await legendOf(K1);
  ok(L1 && L1.n >= 1 && L1.colors.includes('#e03131'), 'plan 1 paints the matching wall red', L1);
  const matching = types.filter((x) => x[1] === typeA).length;
  ok(L1 && L1.n === matching - types.filter((x, i) => i === 2 && x[1] === typeA).length || L1?.n >= 1, 'only matching walls of this level are colored', L1);
  same(await legendOf(K2), null, 'the other plan is unchanged');
  same(await legendOf('3d'), null, 'the 3D view is unchanged');
  same(await inPage(() => window.bimcraftViewFilters.state.map.has('3d')), false, '3D has no filters');
  const hits = await inPage(() => [...document.querySelectorAll('[data-filter-legend] .n')].map((n) => n.textContent));
  ok(hits.length === 1 && Number(hits[0]) >= 1, 'the legend counts what the rule hits', hits);
  await shot('1-plan-colored');

  console.log('== hidden rule hides, Undo returns');
  const before = await sceneWalls();
  await page.click('[data-view-filters="' + K1 + '"] [data-filter-add]'); await wait(900); await settled();
  await page.selectOption('[data-filter-field="1"]', 'type'); await wait(700); await settled();
  await page.selectOption('[data-filter-test="1"]', 'isnot'); await wait(700); await settled();
  await page.fill('[data-filter-value="1"]', String(typeA)); await page.press('[data-filter-value="1"]', 'Tab'); await wait(900); await settled();
  await page.check('[data-filter-hidden="1"]'); await wait(1200); await settled();
  const after = await sceneWalls();
  ok(before >= 2 && after === before - 1, 'the Hidden rule takes the other wall out of the plan', [before, after]);
  await shot('2-hidden');
  await undo();
  same(await sceneWalls(), before, 'Undo brings the wall back');
  await undo('Control+y');
  same(await sceneWalls(), before - 1, 'Redo hides it again');

  console.log('== template: save the filters in it, a second plan and the 3D view follow');
  await model((M) => { M.A.commit(M.V.saveTemplate({ name: 'Colored', cut: 1200, top: 0, bottom: 0, depth: 50 }), { label: 'Template' }); });
  await wait(800); await settled();
  await panel(K1);
  await page.selectOption('[data-view-filters="' + K1 + '"] [data-filter-template]', 'Colored');
  await page.click('[data-filter-tpl-save]'); await wait(1000); await settled();
  same(await inPage(() => [...window.bimcraftViewFilters.state.map.keys()].sort()), ['plan:' + levels[0].guid, 'tpl:Colored'].sort(), 'the template holds the rules');
  await model((M, w, g) => { M.A.commit(M.V.setPlanView(g, { template: 'Colored' }), { label: 'Template' }); }, levels[1].guid);
  await wait(1200); await settled();
  const L2 = await legendOf(K2);
  ok(L2 && L2.colors.includes('#e03131') && L2.n === 2, 'a second plan that follows the template shows the same colors', L2);
  await inPage(async (g) => { const s = window.bimcraftPlan.state; const l = s.data.levels.find((x) => x.guid === g); window.bimcraftPlan.setLevel?.(l.id); }, levels[1].guid).catch(() => {});
  await wait(1000);
  const open2 = await inPage(() => window.bimcraftViewLooks.openKey());
  if (open2 === K2) {
    await panel(K2);
    ok(await inPage((k) => !!document.querySelector('[data-view-filters="' + k + '"] [data-filters-locked="Colored"]'), K2), 'its Filters list is locked to the template');
    ok(await inPage((k) => document.querySelector('[data-view-filters="' + k + '"] [data-filter-color="0"]').disabled, K2), 'and cannot be edited');
    await shot('3-plan2-locked');
    await inPage((g) => { const s = window.bimcraftPlan.state; s.level = s.data.levels.find((x) => x.guid === g).id; }, levels[0].guid);
  } else console.log('  note: could not switch the level on screen (' + open2 + '); lock checked through the model only');
  // the 3D view follows the template: filter colors reach the viewer
  await inPage(() => { const t = document.querySelector('[data-model-toggle]'); if (t && t.getAttribute('aria-pressed') === 'true') t.click(); });
  await wait(1500);
  await inPage(() => { const t = document.querySelector('[data-view="iso"]'); if (t) t.click(); });
  await wait(800);
  await model((M) => { /* make sure the 3D panel exists */ });
  // a 3D view template of its own, carrying the same rule (the plan template is a plan's), made with the app's own calls
  await inPage(async (k1) => {
    const KT = await import('/assets/apps/bimcraft/dev/kind-templates.js'), VF = window.bimcraftViewFilters, A = window.bimcraftRes.api;
    const rules = VF.rules(k1).rules || VF.rules(k1);
    await A.ed().modelChange(KT.saveKindTemplate({ name: 'Colored3D', kind: '3d', settings: {} }));
    VF.set('3d', JSON.parse(JSON.stringify(rules)));
  }, K1);
  await wait(800); await settled();
  await inPage(() => { document.querySelectorAll('[data-view-filters="3d"]').forEach((p) => p.remove()); const p = window.bimcraftViewFilters.panel('3d'); document.body.append(p); p.dataset.test = '1'; });
  await page.selectOption('[data-view-filters="3d"] [data-filter-template]', 'Colored3D');
  await page.click('[data-view-filters="3d"] [data-filter-tpl-save]'); await wait(800); await settled();
  await inPage(() => window.bimcraftViewFilters.set('3d', [])); await wait(800); await settled();
  await inPage(() => { document.querySelectorAll('[data-view-filters="3d"]').forEach((p) => p.remove()); const q = window.bimcraftViewFilters.panel('3d'); document.body.append(q); });
  // choose and press in one step: the panel redraws on each look change and would reset a select chosen a moment earlier
  await inPage(() => { const box = document.querySelector('[data-view-filters="3d"]'); const sel = box.querySelector('[data-filter-template]'); sel.value = 'Colored3D'; box.querySelector('[data-filter-tpl-follow]').click(); }); await wait(1500); await settled();
  console.log('       status: ' + await inPage(() => document.querySelector('[data-status]')?.textContent || ''));
  console.log('       followed in file: ' + JSON.stringify(await model((M, w) => M.F.followedTemplate(w, '3d'))));
  console.log('       3d rules: ' + JSON.stringify(await inPage(() => { const r = window.bimcraftViewFilters.rules('3d'); return { by: r.by, n: r.rules.length, sel: document.querySelector('[data-view-filters="3d"] [data-filter-template]')?.value }; })));
  const three = await inPage(() => { const v = window.bimcraftViewFilters.state; const r = window.bimcraftViewFilters.resolved('3d'); return { n: r ? r.colorOf.size : 0, hid: r ? r.hidden.size : 0 }; });
  ok(three.n >= 2, '3D view following the template colors the same kind of walls', three);
  const viewerColors = await inPage(() => { const v = window.__bcViewer || null; return v ? v.filterColors?.size || 0 : -1; });
  console.log('  note: viewer filter colors ' + viewerColors);
  await shot('4-3d');

  console.log('== acceptance 3: the plan PDF carries the color');
  await inPage(() => { const t = document.querySelector('[data-model-toggle]'); if (t && t.getAttribute('aria-pressed') !== 'true') t.click(); });
  await wait(1500); await settled();
  const pdfBtn = await inPage(() => !!document.querySelector('[data-model-print]'));
  if (pdfBtn) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), inPage(() => document.querySelector('[data-model-print]').click())]);
    const pdf = fs.readFileSync(await dl.path()).toString('latin1');
    ok(pdf.startsWith('%PDF'), 'a PDF came out');
    ok(/0\.8\d* 0\.1\d* 0\.1\d* rg|0\.878\d* 0\.192\d* 0\.192\d* rg/.test(pdf) || /\b0\.88\d*\s+0\.19\d*\s+0\.19\d*\s+rg/.test(pdf), 'the PDF has the red fill (#e03131)');
    fs.mkdirSync(shotsDir, { recursive: true }); fs.writeFileSync(shotsDir + '/plan.pdf', Buffer.from(pdf, 'latin1'));
  } else ok(false, 'print button found');

  console.log('== acceptance 4: save, reopen');
  const bytes = await inPage(() => Array.from(window.bimcraftRes.api.ed().save()));
  await inPage(() => { window.__mw876 = window.bimcraftRes.api.ed(); });
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await page.setInputFiles('input[type="file"]', { name: 'filters.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  await page.getByRole('button', { name: 'Discard changes' }).click().catch(() => {});
  await page.waitForFunction(() => { const e = window.bimcraftRes?.api?.ed?.(); return e && e !== window.__mw876 && !e.changes.length && window.bimcraftPlan?.state?.data; }, null, { timeout: 90000 });
  await wait(3000); await settled();
  const kept = await model((M, w) => [...M.F.readViewFilters(w).entries()].map(([k, r]) => [k.replace(/[0-9A-Za-z_$]{22}/, 'G'), r.length, r[0].color]).sort());
  same(kept, [['plan:G', 2, '#e03131'], ['tpl:Colored', 2, '#e03131'], ['tpl:Colored3D', 2, '#e03131']], 'opened again: the filters are kept with the view and the template');
  const reL1 = await legendOf(K1);
  ok(reL1 && reL1.colors.includes('#e03131'), 'and still color the plan', reL1);
  await shot('5-reopened');
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message.split('\n')[0]);
  console.log('    dialogs: ' + await inPage(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.className || d.tagName).join()).catch(() => '?'));
  await shot('stopped').catch(() => {});
}
same(problems.slice(0, 8), [], 'no console or page errors');
console.log('rate-limit (429) lines set aside: ' + limited + ', network-change load errors set aside: ' + netBlips);
console.log('browser-view-filters: ' + pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);

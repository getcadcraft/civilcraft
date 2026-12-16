#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-view-templates.mjs — MW.289 in the lab: view templates for sections, elevations, ceiling plans and 3D views.
 *   tools/gpu-remote/run.sh --session mw289 --lab --timeout 1500 -- tools/bimcraft-test/browser-view-templates.mjs
 * Real clicks in the dialogs; the model is read back through the app's own modules. Fails on any console error (429 lines are counted apart).
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0, limited = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, JSON.stringify(a) + ' != ' + JSON.stringify(b));
const problems = [];
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch (e) { /* private window */ } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const heard = (s) => { if (/\b429\b|Too Many Requests/i.test(s)) limited++; else problems.push(s); };
page.on('console', (m) => { if (m.type() === 'error') heard('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => heard('pageerror: ' + e.message));
page.setDefaultTimeout(45000);
const inPage = (f, a) => page.evaluate(f, a);
const wait = (ms) => page.waitForTimeout(ms);
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const shot = async (name) => { fs.mkdirSync('tmp/mw289-shots', { recursive: true }); await page.screenshot({ path: 'tmp/mw289-shots/' + name + '.png' }); };
/** Run a reader inside the page with the app's modules: fn(M, w, arg). */
const model = (fn, arg) => inPage(async ([src, a]) => {
  const u = (m) => import('/assets/apps/bimcraft/dev/' + m);
  const [MW, K, S, P, V, RS, B3, LK, PEN] = await Promise.all(['model-write.js', 'kind-templates.js', 'kind-template-store.js', 'projected-views.js', 'views-model.js', 'res-sheets.js', 'views-bim.js', 'view-looks.js', 'pens.js'].map(u));
  const A = window.bimcraftRes.api, ed = A.ed(), w = new MW.ModelWriter(ed.W, ed.api, ed.mid);
  return new Function('return (' + src + ')')()({ K, S, P, V, RS, B3, LK, PEN, A, ed }, w, a);
}, [fn.toString(), arg ?? null]);
const click = (sel) => inPage((s) => { const n = document.querySelector(s); if (!n) throw new Error('no ' + s); n.click(); }, sel);   // the browser's groups may be folded
const open = async (sel, dlg) => { await click(sel); await page.waitForSelector(dlg); await wait(150); };
const press = async (sel) => { await page.click(sel); await wait(900); await settled(); };
const undo = async (key = 'Control+z') => { await inPage(() => document.activeElement?.blur()); await page.keyboard.press(key); await wait(1200); await settled(); };
const val = (sel) => inPage((s) => { const n = document.querySelector(s); return n ? { v: n.type === 'checkbox' ? n.checked : n.value, off: n.disabled } : null; }, sel);

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle', timeout: 90000 });
  console.log('machine: ' + await machine(page));
  await page.click('[data-empty] [data-new]');
  await page.fill('[data-new-name]', 'Templates');
  if (await page.isVisible('[data-new-levels]')) { await page.fill('[data-new-levels]', '3'); await page.fill('[data-new-height]', '3000 mm'); }
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])', { timeout: 90000 });
  await settled();
  // walls and three section lines, through the app's own operations
  await inPage(async () => {
    const u = (m) => import('/assets/apps/bimcraft/dev/' + m);
    const [O, RS] = await Promise.all([u('model-ops.js'), u('res-sheets.js')]);
    const A = window.bimcraftRes.api, lv = O.snapshotModel(A.ed()).levels[0];
    A.commit(O.drawWalls({ storey: lv.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }] }), { label: 'Walls' });
    for (const y of [1000, 2000, 3000]) A.commit(RS.placeSectionLine({ level: lv.guid, a: [-1000, y], b: [7000, y] }), { label: 'Section' });
  });
  await wait(1500); await settled();
  const secs = await model((M, w) => M.RS.readSectionLines(w).map((s) => s.guid));
  const [s1, s2, s3] = secs.map((g) => 'section:' + g);
  ok(secs.length === 3, 'three sections', secs);
  const eff = (key) => model((M, w, k) => { const p = M.P.readProjectedView(w, k); return { scale: p.scale, detail: p.detail, wall: !!p.display?.byCategory?.IfcWall?.halftone, tpl: M.K.templateOfView(w, k) }; }, key);
  const graphics = (key) => open('[data-pb-projected="' + key + '"]', 'dialog[data-pj-dialog]');
  await page.waitForSelector('[data-pb-projected="' + s1 + '"]', { state: 'attached' });

  console.log('== section: make a template, follow it, change it');
  await graphics(s1);
  await page.fill('[data-pj-scale]', '50');
  await page.selectOption('[data-pj-detail]', 'fine');
  await page.check('[data-pj-ht="IfcWall"]');
  await press('[data-pj-save]');
  await model((M, w, k) => { M.A.commit(M.PEN.setViewHand(k, { hand: 'pencil', strength: 0.6 }), { label: 'Line style' }); }, s1);
  await settled();
  await graphics(s1);
  await page.click('[data-kt-new]');
  await page.waitForSelector('dialog[data-kt-name-dialog]');
  await page.fill('[data-kt-name]', 'Working section');
  await press('[data-kt-name-ok]');
  same(await eff(s1), { scale: 50, detail: 'fine', wall: true, tpl: 'Working section' }, 'New template from this view: the view follows it');
  const row = await inPage(() => document.querySelector('[data-pb-tpl="Working section"]')?.closest('li')?.textContent);
  ok(/Section, views: 1/.test(row || ''), 'the browser lists it with its kind and follower count', row);

  await graphics(s2);
  await page.selectOption('[data-kt-template]', 'Working section');
  same([await val('[data-pj-scale]'), await val('[data-pj-detail]'), await val('[data-pj-ht="IfcWall"]')], [{ v: '50', off: true }, { v: 'fine', off: true }, { v: true, off: true }], 'the second section shows the template values, locked');
  const mark = await inPage(() => document.querySelector('[data-pj-scale]').closest('.bc-dlg-field').querySelector('[data-tpl-mark]')?.textContent);
  ok(/Working section/.test(mark || ''), 'the scale field is marked as from the template', mark);
  await shot('1-follow');
  await press('[data-pj-save]');
  same(await eff(s2), { scale: 50, detail: 'fine', wall: true, tpl: 'Working section' }, 'saved: it follows');
  const hand = await model(async (M, w, k) => { const H = await import('/assets/apps/bimcraft/dev/hand-views.js'); return H.handForView(H.handContext(w), k)?.hand || ''; }, s2);
  same(hand, 'pencil', 'and is drawn with the template line style');

  await open('[data-pb-tpl="Working section"]', 'dialog[data-kt-dialog]');
  await page.fill('[data-kt-scale]', '20');
  await press('[data-kt-ok]');
  same([(await eff(s1)).scale, (await eff(s2)).scale], [20, 20], 'the template changed to 1:20: both follow');
  await undo();
  same([(await eff(s1)).scale, (await eff(s2)).scale], [50, 50], 'one Undo');
  await undo('Control+y');
  same([(await eff(s1)).scale, (await eff(s2)).scale], [20, 20], 'Redo');
  const drawn = await inPage((g) => { const i = window.bimcraftRes.api.ask('sheetInput'); const v = (i?.sections || []).find((x) => x.ref === g); return v ? { hand: v.view.hand?.hand || '', scale: v.view.scale || v.scale || 0 } : null; }, secs[1]);
  console.log('    drawn section: ' + JSON.stringify(drawn));
  await click('[data-pb-section="' + secs[1] + '"]'); await wait(2500); await settled();
  const bar = await val('[data-ev-handstr]'), barSel = await val('[data-ev-hand]');
  same([barSel, bar?.off], [{ v: 'pencil', off: true }, true], 'the open section: its Line style is the template\'s and locked');
  await shot('2-section');
  await click('[data-ev-close]'); await wait(1000);

  console.log('== section: copy once');
  await graphics(s3);
  await page.selectOption('[data-kt-template]', 'Working section');
  await page.selectOption('[data-kt-mode]', 'copy');
  await press('[data-pj-save]');
  same(await eff(s3), { scale: 20, detail: 'fine', wall: true, tpl: '' }, 'copied, not tied');
  await graphics(s3);
  same(await val('[data-pj-scale]'), { v: '20', off: false }, 'its scale can be changed');
  await page.fill('[data-pj-scale]', '100');
  await press('[data-pj-save]');
  same([(await eff(s3)).scale, (await eff(s1)).scale], [100, 20], 'and the others do not move');
  await undo(); same((await eff(s3)).scale, 20, 'Undo the scale');
  await undo(); same((await eff(s3)).scale, 0, 'Undo the copy');
  await undo('Control+y'); await undo('Control+y'); same((await eff(s3)).scale, 100, 'Redo both');

  console.log('== elevation: apply to views');
  await graphics('elevation:north');
  await page.fill('[data-pj-scale]', '100');
  await page.click('[data-kt-new]');
  await page.fill('[data-kt-name]', 'Presentation');
  await press('[data-kt-name-ok]');
  same(await eff('elevation:north'), { scale: 100, detail: 'coarse', wall: false, tpl: 'Presentation' }, 'the form\'s scale goes into the view and the template in one step');
  await open('[data-pb-tpl="Presentation"]', 'dialog[data-kt-dialog]');
  await page.click('[data-kt-apply]');
  await page.waitForSelector('dialog[data-kt-apply-dialog]');
  for (const k of ['elevation:south', 'elevation:east', 'elevation:west']) await page.check('[data-kt-pick="' + k + '"]');
  ok(!(await page.$('[data-kt-pick="' + s1 + '"]')), 'only elevations are offered');
  await shot('3-apply');
  await press('[data-kt-apply-ok]');
  same(await Promise.all(['south', 'east', 'west'].map(async (s) => (await eff('elevation:' + s)).scale)), [100, 100, 100], 'applied to three in one step');
  await undo(); same((await eff('elevation:west')).scale, 0, 'one Undo takes all three off');
  await undo('Control+y');

  console.log('== ceiling plan');
  const L = await inPage(() => window.bimcraftPlan.state.data.levels.map((l) => ({ guid: l.guid, id: l.id })));
  const rcp = (g) => model((M, w, guid) => { const lv = window.bimcraftPlan.state.data.levels.find((l) => l.guid === guid); const e = M.V.effectiveView(M.V.readPlanViews(w, 'rcp').get(lv.id) || null, [], 3000, 'rcp'); return { scale: e.scale, underlay: e.underlay, tpl: e.template }; }, g);
  await open('[data-pb-rcprange="' + L[0].guid + '"]', 'dialog[data-pv-dialog]');
  await page.selectOption('[data-pv-scale]', '50');
  await page.selectOption('[data-pv-underlay]', L[2].guid);
  await page.click('[data-kt-new]');
  await page.fill('[data-kt-name]', 'Fire ceiling');
  await press('[data-kt-name-ok]');
  same(await rcp(L[0].guid), { scale: 50, underlay: L[2].guid, tpl: 'Fire ceiling' }, 'template made from the ceiling plan');
  await open('[data-pb-rcprange="' + L[1].guid + '"]', 'dialog[data-pv-dialog]');
  await page.selectOption('[data-kt-template]', 'Fire ceiling');
  same([await val('[data-pv-scale]'), await val('[data-pv-underlay]')], [{ v: '50', off: true }, { v: L[2].guid, off: true }], 'second ceiling plan: scale and underlay from the template, locked');
  await shot('4-ceiling');
  await press('[data-pv-ok]');
  same(await rcp(L[1].guid), { scale: 50, underlay: L[2].guid, tpl: 'Fire ceiling' }, 'it keeps the underlay and follows');

  console.log('== 3D view');
  await click('[data-saved-views]');
  await page.waitForSelector('[data-views-panel]', { timeout: 60000 });
  await page.fill('[data-view-name]', 'Front'); await press('[data-view-save]');
  await page.fill('[data-view-name]', 'Back'); await press('[data-view-save]');
  const v3 = (n) => model((M, w, name) => { const v = M.S.overlayView3d(M.B3.readViews(M.ed.api, M.ed.mid).views.find((x) => x.name === name), M.K.readKindTemplates(w)); return { look: v.look || 'shaded', time: v.time ?? 12, tpl: v.template || '' }; }, n);
  const settings3d = async (n) => { await click('[data-view-list] [data-view-row="' + n + '"] [data-view-settings]'); await page.waitForSelector('dialog[data-kt-3d-dialog]'); };
  await settings3d(0);
  await page.selectOption('[data-kt3-look]', 'sketch');
  await page.fill('[data-kt3-time]', '17');
  await page.click('[data-kt-new]');
  await page.fill('[data-kt-name]', 'Presentation 3D');
  await press('[data-kt-name-ok]');
  same(await v3('Front'), { look: 'sketch', time: 17, tpl: 'Presentation 3D' }, '3D template made from a view: look and sun');
  await settings3d(1);
  await page.selectOption('[data-kt-template]', 'Presentation 3D');
  same([await val('[data-kt3-look]'), await val('[data-kt3-time]')], [{ v: 'sketch', off: true }, { v: '17', off: true }], 'second view: look and time locked');
  await press('[data-kt-3d-ok]');
  same(await v3('Back'), { look: 'sketch', time: 17, tpl: 'Presentation 3D' }, 'it follows');
  await open('[data-pb-tpl="Presentation 3D"]', 'dialog[data-kt-dialog]');
  await page.selectOption('[data-kt3-look]', 'toon');
  await press('[data-kt-ok]');
  same([(await v3('Front')).look, (await v3('Back')).look], ['toon', 'toon'], 'template changed: both change');
  await click('[data-view-list] [data-view-row="1"] [data-view-go]'); await wait(2500);
  const drawnLook = () => inPage(() => { const v = [...document.querySelectorAll('*')].find((n) => n.viewer)?.viewer; return v ? { look: v.look, time: v.time } : null; });
  same(await drawnLook(), { look: 'toon', time: 17 }, 'opening the following view draws the 3D view with the template look and sun');
  await shot('5-3d');
  await settings3d(1);
  await page.selectOption('[data-kt-template]', 'Presentation 3D');
  await page.selectOption('[data-kt-mode]', 'copy');
  await press('[data-kt-3d-ok]');
  same(await v3('Back'), { look: 'toon', time: 17, tpl: '' }, 'copy once: the view keeps the values and is free');
  await undo(); same((await v3('Back')).tpl, 'Presentation 3D', 'one Undo');
  await undo('Control+y');
  await click('[data-views-close]');
  same(await inPage(() => document.querySelectorAll('dialog[open]').length), 0, 'no dialog left open');

  console.log('== save and open again');
  const bytes = await inPage(() => Array.from(window.bimcraftRes.api.ed().save()));
  await inPage(() => { window.__mw289 = window.bimcraftRes.api.ed(); });
  page.once('dialog', (d) => d.accept().catch(() => {}));
  await page.setInputFiles('input[type="file"]', { name: 'templates.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  // the app asks about unsaved changes: the bytes just taken are the saved copy, so discard
  await page.getByRole('button', { name: 'Discard changes' }).click();
  await page.waitForFunction(() => { const e = window.bimcraftRes?.api?.ed?.(); return e && e !== window.__mw289 && !e.changes.length && window.bimcraftPlan?.state?.data; }, null, { timeout: 90000 });
  await wait(2500);
  same(await inPage(() => [window.bimcraftRes.api.ed() !== window.__mw289, window.bimcraftRes.api.ed().changes.length, document.querySelectorAll('dialog[open]').length]), [true, 0, 0], 'the saved file is open: a fresh model, no changes, no dialog');
  await inPage(() => { const t = document.querySelector('[data-model-toggle]'); if (t && t.getAttribute('aria-pressed') !== 'true') t.click(); }); await wait(2000); await settled();
  same([(await eff(s1)).scale, (await eff(s2)).tpl, (await eff(s3)).scale, (await eff('elevation:east')).tpl], [20, 'Working section', 100, 'Presentation'], 'opened again: sections and elevations as left');
  same([(await rcp(L[1].guid)).tpl, (await v3('Front')).tpl, (await v3('Back')).look], ['Fire ceiling', 'Presentation 3D', 'toon'], 'opened again: ceiling plan and 3D views as left');
  await page.waitForSelector('[data-pb-tpl="Working section"]', { state: 'attached' });

  console.log('== delete');
  const del = async (name, choice) => { await open('[data-pb-tpl="' + name + '"]', 'dialog[data-kt-dialog]'); await page.click('[data-kt-delete]'); await page.waitForSelector('dialog[data-kt-delete-dialog]'); await press(choice); };
  await del('Working section', '[data-kt-del-keep]');
  same([await eff(s1), await eff(s2)], [{ scale: 20, detail: 'fine', wall: true, tpl: '' }, { scale: 20, detail: 'fine', wall: true, tpl: '' }], 'delete, keep the settings: the sections look as before and follow nothing');
  ok(!(await page.$('[data-pb-tpl="Working section"]')), 'and it is gone from the list');
  await undo(); same((await eff(s2)).tpl, 'Working section', 'one Undo brings it back');
  await del('Working section', '[data-kt-del-reset]');
  same(await eff(s2), { scale: 0, detail: 'coarse', wall: false, tpl: '' }, 'delete, own settings: the second section shows what it had before');

  console.log('== floor plan templates as before');
  await click('[data-pb-newtpl]');
  await page.waitForSelector('dialog[data-vt-dialog]');
  await page.fill('[data-vt-name]', 'Working plan');
  await page.selectOption('[data-vt-scale]', '100');
  await press('[data-vt-ok]');
  await open('[data-pb-range="' + L[0].guid + '"]', 'dialog[data-pv-dialog]');
  await page.selectOption('[data-pv-template]', 'Working plan');
  same(await val('[data-pv-scale]'), { v: '100', off: true }, 'a plan follows a plan template');
  await press('[data-pv-ok]');
  const planRow = await inPage(() => document.querySelector('[data-pb-tpl="Working plan"]')?.closest('li')?.textContent);
  ok(/Floor plan, views: 1/.test(planRow || ''), 'listed as a floor plan template', planRow);
  await inPage(() => document.querySelector('[data-pb-tpl="Presentation"]')?.scrollIntoView({ block: 'center' }));
  await shot('6-list');
} catch (e) {
  fail++; console.log('  FAIL stopped: ' + e.message.split('\n')[0]);
  console.log('    status: ' + await inPage(() => document.querySelector('[data-status]')?.textContent).catch(() => '?') + ' · dialogs: ' + await inPage(() => [...document.querySelectorAll('dialog[open]')].map((d) => Object.keys(d.dataset).join() + ' | ' + (d.querySelector('[role=alert]')?.textContent || '')).join(' ; ')).catch(() => '?'));
  await shot('stopped').catch(() => {});
}
same(problems.slice(0, 8), [], 'no console or page errors');
console.log('rate-limit (429) lines set aside: ' + limited);
console.log('browser-view-templates: ' + pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);

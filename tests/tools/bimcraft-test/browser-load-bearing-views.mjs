#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.623: Load-bearing beyond the plan, in the real /lab/bimcraft page, headless:
 * Structure in a section and an elevation (fade and hide, one Undo), in the 3D view (Show menu), a Load-bearing column in Schedules (read, typed, one Undo),
 * Color by Load-bearing, the model check "differs from its type", and Frame analysis "Load-bearing members only".
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 timeout 290 node tools/bimcraft-test/browser-load-bearing-views.mjs   (as root; shots in tmp/shots/mw-bim-1209/) */
import { start } from './mw-bim-harness.mjs';
const T = await start('mwbim623', 'mw623');
const { page, ok, shot } = T;
page.setDefaultTimeout(60000);
const E = '/assets/apps/bimcraft/dev/';
try {
  await T.newPlan();
  const G = await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), LB = await import(E + 'load-bearing.js'), RS = await import(E + 'res-sheets.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000], }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' });
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [3000, 0], b: [3000, 4000] }], typeKey: 'int-2x4', height: 2700 }), { label: 'Wall' });
    await new Promise((r) => setTimeout(r, 1500));
    const W = A.S.data.walls;
    const south = W.find((w) => w.typeKey === 'ext-2x6' && Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1), mid = W.find((w) => w.typeKey === 'int-2x4');
    A.commit(LB.setLoadBearing([south.guid, mid.guid], true), { label: 'Tick' });
    A.commit(RS.placeSectionLine({ guid: '0LbSection000000000001', level: L.guid, a: [1500, -1500], b: [1500, 5500] }), { label: 'Section' });
    return { south: south.guid, mid: mid.guid, level: L.guid, all: W.map((w) => w.guid) };
  }, E);
  await T.settled(); await page.waitForTimeout(1500);
  const svg = () => page.evaluate(() => ({ cuts: document.querySelectorAll('[data-ev-svg] .ev-cut').length, faded: document.querySelectorAll('[data-ev-svg] [data-ev-structure-faded]').length, lines: [...document.querySelectorAll('[data-ev-svg] path.ev-ln')].reduce((n, p) => n + (p.getAttribute('d') || '').split('M').length - 1, 0) }));
const drawn = () => page.waitForFunction(() => document.querySelectorAll('[data-ev-svg] .ev-cut, [data-ev-svg] path.ev-ln, [data-ev-svg] [data-ev-structure-faded]').length > 0, null, { timeout: 30000 }).catch(() => {}).then(() => page.waitForTimeout(300));
  const mode = () => page.evaluate(() => window.bimcraftStructure?.mode?.());

  console.log('== 1. a section');
  await page.evaluate(() => window.bimcraftRes.api.ask('sheetInput')); await page.waitForTimeout(500);
  await page.evaluate(() => window.bimcraftElevEdit.open('section:0LbSection000000000001'));
  await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await drawn();
  const s0 = await svg();
  ok(s0.cuts >= 2 && s0.faded === 0, 'Off: the section cuts the two outside walls, nothing is faded', s0);
  ok(await page.isVisible('[data-st-mode]') && !(await page.isDisabled('[data-st-mode]')), 'the Structure control is on the bar with the section open');
  await page.selectOption('[data-st-mode]', 'fade'); await drawn();
  const s1 = await svg();
  ok(s1.cuts === 1 && s1.faded >= 1, 'Fade others: the ticked south wall keeps its cut, the north wall is a grey outline', s1);
  await shot('1-section-fade');
  await page.selectOption('[data-st-mode]', 'hide'); await drawn();
  const s2 = await svg();
  ok(s2.cuts === 1 && s2.faded === 0, 'Hide others: the north wall is gone', s2);
  await shot('2-section-hide');
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled(); await page.waitForTimeout(1000);
  const s3 = await svg();
  ok(s3.cuts === 1 && s3.faded >= 1 && await page.inputValue('[data-st-mode]') === 'fade', 'one Undo: back to Fade others', s3);
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(500);

  console.log('== 2. an elevation (east): the east wall is not ticked');
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:east'));
  await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await drawn();
  const e0 = await svg();
  ok(e0.faded === 0 && e0.lines > 0, 'Off: the east elevation draws the east wall', e0);
  await page.selectOption('[data-st-mode]', 'fade'); await drawn();
  const e1 = await svg();
  ok(e1.faded >= 1 && e1.lines < e0.lines, 'Fade others: the east wall is grey', e1);
  await page.selectOption('[data-st-mode]', 'hide'); await drawn();
  const e2 = await svg();
  ok(e2.faded === 0 && e2.lines + e2.cuts <= e1.lines + e1.cuts, 'Hide others: it is gone', e2);
  await page.selectOption('[data-st-mode]', 'off'); await page.waitForTimeout(800);
  await page.evaluate(() => window.bimcraftElevEdit.close()); await page.waitForTimeout(500);

  console.log('== 3. the sheet input carries the same switch');
  const sheet = await page.evaluate(async (E) => {
    const LB = await import(E + 'load-bearing.js'), A = window.bimcraftRes.api, ed = A.ed();
    const { ModelWriter } = await import(E + 'model-write.js');
    const key = 'section:0LbSection000000000001';
    A.commit(LB.setStructureMode(key, 'fade'), { label: 'Structure' });
    const input = A.ask ? A.ask('sheetInput') : null;
    const sec = (input?.sections || []).find((x) => x.ref === '0LbSection000000000001');
    return { has: !!sec, faded: sec?.view?.fadedCuts?.length ?? -1, structure: sec?.view?.structure || '', cuts: sec?.view?.cuts?.length ?? -1 };
  }, E);
  ok(sheet.has && sheet.structure === 'fade' && sheet.faded >= 1 && sheet.cuts === 1, 'the section a sheet or PDF draws is faded too (view.structure fade, one cut kept, the other outlined)', sheet);
  await page.evaluate(async (E) => { const LB = await import(E + 'load-bearing.js'); window.bimcraftRes.api.commit(LB.setStructureMode('section:0LbSection000000000001', 'off'), { label: 'Structure' }); }, E);

  console.log('== 4. the 3D view');
  const menu = await page.evaluate(() => [...document.querySelectorAll('[data-vis-structure]')].map((b) => b.dataset.visStructure + ':' + b.textContent.trim()));
  ok(menu.length === 3 && /Structure: Fade others/.test(menu.join('|')), 'the Show menu offers Structure: Off, Fade others, Hide others', menu);
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelector('[data-vis-structure="fade"]').click()); await page.waitForTimeout(1200);
  const v1 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer.vis; return { iso: v.isolated?.size || 0, ghost: v.ghost, status: document.querySelector('[data-status]')?.textContent || '' }; });
  ok(v1.iso >= 2 && v1.ghost === true, 'Fade others: the ticked walls are solid, the rest see-through', v1);
  await page.evaluate(() => document.querySelector('[data-vis-structure="hide"]').click()); await page.waitForTimeout(600);
  const v2 = await page.evaluate(() => { const v = document.querySelector('[data-canvas]').viewer.vis; return { iso: v.isolated?.size || 0, ghost: v.ghost }; });
  ok(v2.iso === v1.iso && v2.ghost === false, 'Hide others: the rest is left out', v2);
  await page.evaluate(() => document.querySelector('[data-vis-structure="off"]').click()); await page.waitForTimeout(600);
  const v3 = await page.evaluate(() => document.querySelector('[data-canvas]').viewer.vis.plain);
  ok(v3 === true, 'Off: everything is shown again');
  await shot('4-3d');

  console.log('== 5. Color by Load-bearing');
  const cf = await page.evaluate(async () => {
    const ix = window.bimcraftColor.index();
    const f = ix.fields.find((x) => x.id === 'lb');
    const c = f ? (await import('/assets/apps/bimcraft/dev/ifc-props.js')).colorBy(ix, 'lb') : null;
    return { field: !!f, legend: c ? c.legend.map((l) => l.label + ':' + l.count) : null };
  });
  ok(cf.field && cf.legend.some((l) => /^Yes:2/.test(l)) && cf.legend.some((l) => /^No:/.test(l)), 'the property index has the field Load-bearing: Yes for the two ticked walls, No for the rest', cf);
  const lbl = await page.evaluate(() => [...document.querySelectorAll('[data-color-field] option')].map((o) => o.textContent));
  ok(lbl.length === 0 || lbl.includes('Load-bearing'), 'the Color by list names it Load-bearing', lbl.slice(0, 12));

  console.log('== 6. the model check');
  const chk0 = await page.evaluate(() => window.bimcraftChecks.run().find((c) => c.id === 'lbtype'));
  ok(chk0 && chk0.count === 0, 'no wall differs from its type yet', chk0);
  await page.evaluate(async (E) => {
    const LB = await import(E + 'load-bearing.js'), A = window.bimcraftRes.api;
    A.commit(LB.setTypeDefault('wall', 'int-2x4', false), { label: 'Type default' });   // the middle wall is ticked yes by hand: it differs
  }, E);
  await T.settled(); await page.waitForTimeout(800);
  const chk1 = await page.evaluate(() => { const c = window.bimcraftChecks.run().find((x) => x.id === 'lbtype'); return c && { count: c.count, groups: c.groups.map((g) => g.label + ':' + g.keys.length) }; });
  ok(chk1 && chk1.count === 1 && chk1.groups[0] === 'int-2x4:1', 'the check lists the wall whose tick differs from its type', chk1);
  const shown = await page.evaluate(() => [...document.querySelectorAll('[data-checks-pick]')].map((b) => b.textContent));
  ok(shown.some((s) => /int-2x4 \(1\)/.test(s)), 'the Model checks panel shows the group', shown);
  await shot('6-check');

  console.log('== 7. a Load-bearing column in Schedules');
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  await page.evaluate(() => { const h = document.querySelector('[data-msched-sec] [data-af="closed"]'); if (h) h.click(); });
  await page.waitForTimeout(300);
  await page.selectOption('[data-msched-kind]', 'walls'); await page.waitForTimeout(400);
  await page.fill('[data-sched-prop]', 'Load-bearing'); await page.click('[data-sched-prop-add]'); await page.waitForTimeout(600);
  const tbl = () => page.evaluate(() => ({ head: [...document.querySelectorAll('[data-msched] thead th')].map((x) => x.textContent), rows: [...document.querySelectorAll('[data-msched] tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent)) }));
  let S = await tbl();
  const col = S.head.indexOf('Load-bearing');
  ok(col > 0 && S.rows.length === 2, 'the column is added to the Walls schedule', S);
  const byRow = Object.fromEntries(S.rows.map((r) => [r[0], r[col]]));
  console.log('   rows: ' + JSON.stringify(byRow));
  ok(/^(varies|…)$/.test(byRow['Exterior 2×6'] || '') && byRow['Interior 2×4'] === 'Yes', 'the outside type varies (one of four is ticked), the inside type reads its own Yes', byRow);
  await shot('7-schedule');
  // the inside type has one wall: its cell can be typed
  const rowIdx = S.rows.findIndex((r) => /2x4|nside|Interior|int/i.test(r[0]));
  const cell = page.locator('[data-msched] tbody tr').nth(rowIdx >= 0 ? rowIdx : 0).locator('td[data-cell]').nth(col);
  const typable = await cell.getAttribute('data-edit');
  console.log('   cell: ' + JSON.stringify(await cell.evaluate((td) => ({ text: td.textContent, cell: td.dataset.cell, edit: td.dataset.edit }))));
  ok(typable !== null, 'the inside type\'s cell can be typed in (one wall behind it)');
  await cell.click(); await page.waitForTimeout(200);
  await page.keyboard.press('F2'); await page.waitForSelector('[data-cell-input]', { timeout: 5000 });
  await page.keyboard.press('Control+A'); await page.keyboard.type('No'); await page.keyboard.press('Enter'); await T.settled(); await page.waitForTimeout(900);
  const lbNow = await page.evaluate(async (E) => { const LB = await import(E + 'load-bearing.js'); const { ModelWriter } = await import(E + 'model-write.js'); const ed = window.bimcraftRes.api.ed(), w = new ModelWriter(ed.W, ed.api, ed.mid); return w.byGuid ? LB.loadBearingOf(w, w.byGuid(window.__mid))?.value : null; }, E).catch(() => null);
  void lbNow;
  console.log('   status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent || ''));
  console.log('   cell now: ' + (await cell.textContent()) + ' input open: ' + await page.locator('[data-cell-input]').count());
  const chk2 = await page.evaluate(() => window.bimcraftChecks.run().find((x) => x.id === 'lbtype').count);
  ok(chk2 === 0, 'typing No (the type default) in the column puts the wall back on its type: nothing to list', chk2);
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await T.settled(); await page.waitForTimeout(900);
  const chk3 = await page.evaluate(() => window.bimcraftChecks.run().find((x) => x.id === 'lbtype').count);
  ok(chk3 === 1, 'one Undo: the wall differs from its type again', chk3);

  console.log('== 8. Frame analysis: Load-bearing members only');
  const beams = await page.evaluate(async (E) => {
    const OPS = await import(E + 'model-ops.js'), LB = await import(E + 'load-bearing.js'), C = await import(E + 'model-columns.js'), B = await import(E + 'model-beams.js'), W = await import(E + 'model-write.js');
    const A = window.bimcraftRes.api, ed = A.ed(), L = OPS.snapshotModel(ed).levels[0];
    A.commit(C.placeColumns({ storey: L.guid, points: [[0, 6000], [4000, 6000]], width: 300, depth: 300 }), { label: 'Columns' });
    const cols = C.readColumns(new W.ModelWriter(ed.W, ed.api, ed.mid));
    return { n: cols.length, guids: cols.map((c) => c.guid) };
  }, E);
  await T.settled(); await page.waitForTimeout(800);
  const fm = () => page.evaluate(() => { const f = window.bimcraftAnalysis.frameModel?.(); return f ? { members: f.members.length, nodes: f.nodes.length } : null; }).catch((e) => ({ err: String(e) }));
  const f0 = await fm();
  console.log('   frame, all: ' + JSON.stringify(f0) + ' columns: ' + beams.n);
  ok(f0 && f0.members >= 2, 'the analytical model has the two columns', f0);
  await page.evaluate(async (E) => { const LB = await import(E + 'load-bearing.js'); }, E);
  await page.evaluate(async ([E, g]) => { const LB = await import(E + 'load-bearing.js'); window.bimcraftRes.api.commit(LB.setLoadBearing([g], false), { label: 'Untick' }); }, [E, beams.guids[1]]);
  await T.settled(); await page.waitForTimeout(600);
  await page.evaluate(async (E) => { const LB = await import(E + 'load-bearing.js'); window.bimcraftRes.api.commit(LB.setStructureMode('analysis:frame', 'hide'), { label: 'Only' }); window.bimcraftAnalysis.changed?.(); }, E);
  await page.waitForTimeout(600);
  const f1 = await fm();
  ok(f1 && f1.members < f0.members && f1.members >= 1, 'Load-bearing members only: the unticked column is left out', { f0, f1 });
} catch (e) { ok(false, 'threw ' + (e.stack || e.message || e).toString().slice(0, 500)); }
await T.finish();

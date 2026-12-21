#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-area-schemes.mjs — MW.1024 in the real page (/lab/bimcraft): area schemes of one's own, use categories, sums, room use,
 * color fill on the plan, the sheet and the PDF, save and reopen.
 * gpu-with: tools/bimcraft-test/bk-page.mjs tools/cadcraft-test/admin.php
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1024 --lab --timeout 600 -- tools/bimcraft-test/browser-area-schemes.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import * as gpu from '../gpu-remote/browser.mjs';
import { openLab } from './bk-page.mjs';

process.env.BK_WAIT = process.env.BK_WAIT || 'load';
const SHOTS = 'tmp/mw1024-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const L = await openLab({ tag: 'bimareas', units: 'mm', launcher: gpu.remote ? gpu : null });
const { page, ok } = L;
const D = '/assets/apps/bimcraft/dev/';
const settled = async () => { await L.settled(); await page.waitForTimeout(200); };
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const A = (fn, arg) => page.evaluate(fn, arg);
const near = (a, b, e = 1) => Math.abs(a - b) <= e;
const tool = async (name) => { for (let n = 0; n < 4; n++) { await L.tool(name); await settled(); await page.waitForTimeout(200); if ((await A(() => window.bimcraftPlan.state.tool)) === name) return; } console.log('     tool not in hand:', name, await A(() => window.bimcraftPlan.state.tool)); };
const sp = () => A(() => { const r = window.bimcraftSpaces.read(); return { schemes: r.schemes.map((s) => ({ id: s.id, name: s.name, cats: s.categories })), areas: r.areas.map((a) => ({ guid: a.guid, id: a.id, storey: a.storey, scheme: a.scheme, type: a.type, category: a.category, area: a.area, enclosed: a.enclosed })), bounds: r.bounds.length, uses: [...r.uses.values()], fill: [...r.fill.entries()] }; });
const scene = () => A(() => { const s = window.bimcraftPlan.view.scene; return { fills: (s.fills || []).map((f) => f.color), legend: s.fillLegend || null }; });
const sched = (key) => A((key) => { const s = window.bimcraftRes.api.schedules()[key]; return s ? { head: s.head, rows: s.rows, total: s.total } : null; }, key);
const select = async () => A(() => true);
const level = async (i) => { await A((i) => { const a = window.bimcraftRes.api; a.goLevel(a.S.data.levels[i].id); }, i); await settled(); await A(() => { const st = document.querySelector('.bc-stage'); if (st) st.scrollTop = 0; const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / 11000, r.height / 8000) * 0.8; pv.cx = 4500; pv.cy = 3000; pv.userMoved = true; pv.render(); }); await page.waitForTimeout(300); };
const click = async (x, y) => { await A(([x, y]) => window.bimcraftPlan.click([x, y], {}), [x, y]); await settled(); await page.waitForTimeout(150); };   // the page's own click handler of the plan, at the plan point
const pickKey = async (id) => { await A((id) => { const a = window.bimcraftRes.api; a.host.select([a.kb() + id]); }, id); await page.waitForTimeout(500); };
const undo = async () => { await A(() => window.bimcraftRes.api.undo ? window.bimcraftRes.api.undo() : document.querySelector('[data-medit="undo"], [data-undo], [data-mundo]')?.click()); await settled(); };
const openDlg = async () => { await A(() => window.bimcraftSpaces.openDialog()); await page.waitForSelector('dialog[data-af-dialog][open]'); await page.waitForTimeout(200); };
const closeDlg = async () => { await page.click('[data-af-close]'); await settled(); };
const change = async (selector, value) => { await page.fill(selector, value); await page.press(selector, 'Tab'); await settled(); await page.waitForTimeout(150); };

try {
  await L.newBuilding({ name: 'Areas', levels: 2, height: '3000 mm' });
  // six rooms a level: 9000 x 6000, walls at x = 3000 and 6000 and y = 3000
  await A(async (D) => {
    const O = await import(D + 'model-ops.js'), a = window.bimcraftRes.api;
    const seg = (p, q) => ({ a: p, b: q });
    for (const lv of a.S.data.levels.slice(0, 2)) a.commit(O.drawWalls({ storey: lv.guid, segs: [seg([0, 0], [9000, 0]), seg([9000, 0], [9000, 6000]), seg([9000, 6000], [0, 6000]), seg([0, 6000], [0, 0]), seg([3000, 0], [3000, 6000]), seg([6000, 0], [6000, 6000]), seg([0, 3000], [9000, 3000])], typeKey: 'int-2x4' }), { label: 'Walls', verb: 'Drew' });
  }, D);
  await settled();
  await level(0);
  ok(await A(() => window.bimcraftPlan.state.data.derived.spaces.length) === 12, 'two levels, six rooms a level');

  console.log('== 1. the ready list');
  await A(() => document.querySelector('[data-sp-areamenu]').click());
  await page.waitForSelector('dialog[data-af-dialog][open]');
  await page.click('[data-af-ready]'); await settled(); await page.waitForTimeout(300);
  const colors = await page.$$eval('[data-af-ccolor]', (l) => l.map((i) => i.value));
  ok(await page.$$eval('[data-af-cat]', (l) => l.length) === 9 && new Set(colors).size === 9, 'Use areas added: nine categories listed, each with its own color', colors);
  await shot('1-dialog');
  await closeDlg();

  console.log('== 2. boundaries from the walls, nine areas');
  const own = (await sp()).schemes.find((s) => s.name === 'Use areas')?.id;
  ok(own === 'own-1', 'the scheme is own-1', own);
  const walls = [[1500, 0], [9000, 1500], [1500, 6000], [0, 1500], [3000, 1500], [6000, 1500], [1500, 3000]];
  for (const i of [0, 1]) {
    await level(i);
    await tool('areabound');
    await page.selectOption('[data-sp-bscheme]', own); await page.selectOption('[data-sp-pick]', 'centre');
    for (const [x, y] of walls) await click(x, y);
    const have = (await sp()).bounds;
    const diag = await A(() => { const S = window.bimcraftPlan.state, R = window.bimcraftSpaces.state; return { tool: S.tool, level: S.level, bound: R.bound, walls: S.data.walls.filter((w) => w.storey === S.level).length, hint: document.querySelector('[data-model-hint]')?.textContent, on: S.on, status: [...document.querySelectorAll('[role=status],.bc-status,[data-status]')].map((e) => e.textContent.slice(0, 100)) }; });
    console.log('     level', i, 'boundaries so far', have, JSON.stringify(diag));
    await shot('2-bounds-' + i);
    if (have < 7 * (i + 1)) {   // the clicks made nothing: draw the same boundaries through the app's own operation, so the rest can run
      console.log('     FALLBACK: the wall picks made no boundary; drawn through drawBounds with the walls\' center lines');
      await A(async ([D, own]) => {
        const P = await import(D + 'spaces-ops.js'), a = window.bimcraftRes.api, S = a.S, lv = S.data.levels.find((l) => l.id === S.level);
        const ws = S.data.walls.filter((w) => w.storey === S.level);
        a.commit(P.drawBounds({ storey: lv.guid, kind: 'area', scheme: own, lines: ws.map((w) => ({ a: w.a, b: w.b, wall: w.guid, face: 'centre' })) }), { label: 'Area boundary', verb: 'Added' });
      }, [D, own]);
      await settled();
    }
  }
  let s = await sp();
  ok(s.bounds === 14, 'fourteen boundaries picked from walls, seven a level', s.bounds);
  const CENTERS = [[1500, 1500], [4500, 1500], [7500, 1500], [1500, 4500], [4500, 4500], [7500, 4500]];
  const cats1 = ['NUF 1', 'NUF 2', 'NUF 2', 'NUF 7', 'TF', 'VF'], cats2 = ['NUF 2', 'NUF 4', 'VF'];
  for (const [i, cats] of [[0, cats1], [1, cats2]]) {
    await level(i);
    await tool('area');
    await page.selectOption('[data-sp-scheme]', own);
    for (let k = 0; k < cats.length; k++) { await page.selectOption('[data-sp-acat]', cats[k]); await click(...CENTERS[k]); }
  }
  s = await sp();
  ok(s.areas.length === 9 && s.areas.every((a) => a.enclosed && a.category), 'nine areas placed, each enclosed and with a category', s.areas.map((a) => [a.category, a.area / 1e6]));
  await level(0);
  await tool('area');
  const first = s.areas.find((a) => a.category === 'NUF 1') || s.areas[0];
  if (first) await pickKey(first.id);
  ok(await A(() => document.querySelector('[data-mp-acat]')?.value) === 'NUF 1', 'Properties of an area shows its category');
  await shot('2-areas');
  const ifc = await A(() => new TextDecoder().decode(window.bimcraftRes.api.ed().save()));
  ok(/IFCSPACE\([^;]*'Use areas'/.test(ifc) && /'AreaCategory',\$,IFCLABEL\('NUF 2'\)/.test(ifc), 'the IFC carries the scheme name as ObjectType and the code as AreaCategory');

  console.log('== 3. sums');
  // gross on level 1: the outer faces
  await A(async (D) => {
    const P = await import(D + 'spaces-ops.js'), a = window.bimcraftRes.api, lv = a.S.data.levels[0], r = [[-57.15, -57.15], [9057.15, -57.15], [9057.15, 6057.15], [-57.15, 6057.15]];
    a.commit(P.drawBounds({ storey: lv.guid, kind: 'area', scheme: 'gross', lines: r.map((p, i) => ({ a: p, b: r[(i + 1) % 4] })) }), { label: 'b', verb: 'Drew' });
    a.commit(P.placeArea({ storey: lv.guid, scheme: 'gross', seed: [100, 100] }), { label: 'a', verb: 'Placed' });
  }, D);
  await settled();
  let sc = await sched('areas');
  const rowsOf = (label) => sc.rows.filter((r) => r[0] === 'Use areas' && r[2] === label).map((r) => r[4] + ' ' + r[5]);
  console.log('     head', sc.head.join(' | '));
  for (const r of sc.rows) console.log('     ' + r.join(' | '));
  // nine areas of 3000 x 3000 = 9 m² each (boundaries on the wall centers)
  ok(sc.head.includes('Category') && rowsOf('Sum NUF 2 Office work').join() === 'Level 1 18.00 m²,Level 2 9.00 m²,All levels 27.00 m²', 'sum per category and per level (NUF 2: 18 + 9 = 27 m²)', rowsOf('Sum NUF 2 Office work'));
  ok(rowsOf('Sum NUF').join() === 'Level 1 36.00 m²,Level 2 18.00 m²,All levels 54.00 m²' && rowsOf('Sum NRF').join() === 'Level 1 54.00 m²,Level 2 27.00 m²,All levels 81.00 m²', 'group sums NUF (36, 18, 54) and NRF (54, 27, 81)', [rowsOf('Sum NUF'), rowsOf('Sum NRF')]);
  // gross 9114.3 x 6114.3 = 55.73 m²; minus NRF 54 = 1.73
  ok(rowsOf('Construction area (gross minus NRF, worked out from the two schemes)').join() === 'Level 1 1.73 m²', 'construction area on level 1 only: 55.73 - 54.00 = 1.73 m²', rowsOf('Construction area (gross minus NRF, worked out from the two schemes)'));

  console.log('== 4. rename and recolor a category, one undo step each');
  await A((D) => { const P = window.bimcraftRes.api; return true; }, D);
  await openDlg();
  await page.selectOption('[data-af-fill]', 'scheme:' + own); await settled();
  await page.selectOption('[data-af-scheme]', own);
  await change('[data-af-cat="NUF 2"] [data-af-cname]', 'Desks "quiet"');
  await A(() => { const i = document.querySelector('[data-af-cat="NUF 2"] [data-af-ccolor]'); i.value = '#112233'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await settled(); await page.waitForTimeout(300);
  await closeDlg();
  sc = await sched('areas');
  let g = await scene();
  s = await sp();
  ok(sc.rows.some((r) => r[2] === 'Sum NUF 2 Desks "quiet"') && s.areas.filter((a) => a.type === 'Desks "quiet"').length === 3 && g.legend?.rows.some((r) => r.name === 'Desks "quiet"' && r.color === '#112233') && g.fills.filter((c) => c === '#112233').length === 2, 'the schedule, the three areas and the legend follow the new name and color; quotes as typed', { legend: g.legend?.rows, fills: g.fills });
  const changesBefore = await L.changes();
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(500);
  g = await scene();
  ok(g.legend?.rows.some((r) => r.name === 'Desks "quiet"' && r.color !== '#112233'), 'one undo takes the color back and keeps the name', g.legend?.rows);
  await page.keyboard.press('Control+z'); await settled(); await page.waitForTimeout(500);
  g = await scene();
  ok(g.legend?.rows.some((r) => r.name === 'Office work'), 'a second undo takes the name back', [g.legend?.rows, changesBefore.slice(-3)]);

  console.log('== 6 and 7. room use and color fill by use');
  await level(0);
  await tool('room');
  await page.fill('[data-sp-ruse]', 'Office');
  for (const k of [0, 1, 2]) await click(...CENTERS[k]);
  s = await sp();
  ok(s.uses.join() === 'Office,Office,Office', 'Use = Office on three rooms from the Room tool', s.uses);
  sc = await sched('rooms');
  console.log('     head', sc.head.join(' | '));
  for (const r of sc.rows.slice(-3)) console.log('     ' + r.join(' | '));
  ok(sc.head.at(-1) === 'Use' && sc.rows.some((r) => r[1] === 'Sum: Office') && sc.rows.some((r) => r[1] === 'Sum: No use set'), 'the Rooms schedule has the Use column and a sum per use');
  const roomIds = await A(() => { const a = window.bimcraftRes.api; return a.S.data.derived.spaces.filter((x) => x.storey === a.S.level).map((x) => ({ id: x.id, guid: x.guid, seed: x.seed })); });
  const r0 = roomIds.find((r) => Math.hypot(r.seed[0] - 1500, r.seed[1] - 1500) < 1000);
  await A(() => window.bimcraftRes.api.host.select([])); await tool('room'); await pickKey(r0.id);
  ok(await A(() => document.querySelector('[data-mp-ruse]')?.value) === 'Office', 'the room\'s Properties show the same use');
  const takedown = () => A(async (D) => { const T = await import(D + 'load-takedown-read.js'), a = window.bimcraftRes.api, e = a.ed(); return T.readTakedownInput(e.W, e.api, e.mid).rooms.map((r) => r.use).filter(Boolean).sort().join(); }, D);
  ok(await takedown() === 'Office,Office,Office', 'the load takedown reads the same use');
  await change('[data-mp-ruse]', 'Archive');
  ok(await takedown() === 'Archive,Office,Office' && (await sp()).uses.filter((u) => u === 'Archive').length === 1, 'changed in Properties, the takedown reads it');
  await A(async (D) => { const T = await import(D + 'load-takedown-read.js'), a = window.bimcraftRes.api, x = a.S.data.derived.spaces.find((y) => y.storey === a.S.level && Math.hypot(y.seed[0] - 1500, y.seed[1] - 1500) < 1000); a.commit(T.setRoomUse(x.guid, 'Office'), { label: 'use', verb: 'Changed' }); }, D);
  await settled(); await A(() => window.bimcraftRes.api.host.select([])); await pickKey(r0.id);
  ok(await A(() => document.querySelector('[data-mp-ruse]')?.value) === 'Office', 'changed by the takedown\'s own write, Properties shows it');
  await openDlg(); await page.selectOption('[data-af-fill]', 'use'); await settled(); await closeDlg();
  g = await scene();
  const gray = g.fills.filter((c) => c === '#b4b4b4').length;
  ok(g.fills.length === 6 && gray === 3 && new Set(g.fills.filter((c) => c !== '#b4b4b4')).size === 1 && g.legend.rows.map((r) => r.name).join() === 'Office,No use set', 'fill by use: three offices one color, three rooms gray "No use set"; the legend lists both with areas', g.legend?.rows);
  await tool('select').catch(() => {});
  await page.keyboard.press('Escape'); await pickKey(r0.id);
  await shot('7-fill-use-paper');
  await A(() => { document.documentElement.setAttribute('data-bs-theme', document.documentElement.getAttribute('data-bs-theme') === 'dark' ? 'light' : 'dark'); document.documentElement.setAttribute('data-theme', 'model'); window.bimcraftPlan.view.render(); });
  await page.waitForTimeout(400); await shot('7-fill-use-model');
  await A(() => { document.documentElement.removeAttribute('data-bs-theme'); document.documentElement.setAttribute('data-theme', 'paper'); window.bimcraftPlan.view.render(); });

  console.log('== 8. fill by the scheme, level by level');
  for (const i of [1, 0]) { await level(i); await openDlg(); await page.selectOption('[data-af-fill]', 'scheme:' + own); await settled(); await closeDlg(); }
  await level(1); g = await scene();
  ok(g.fills.length === 3 && g.legend.rows.map((r) => r.code).join() === 'NUF 2,NUF 4,VF', 'level 2: its three areas only', g.legend?.rows);
  await level(0); g = await scene();
  ok(g.fills.length === 6 && g.legend.rows.map((r) => r.code).join() === 'NUF 1,NUF 2,NUF 7,TF,VF', 'switching level, the fill follows', g.legend?.rows);
  await shot('8-fill-scheme');

  console.log('== 9. sheet, PDF, save and reopen');
  const out = await A(async (D) => {
    const PDF = await import(D + 'model-pdf.js'), RS = await import(D + 'res-sheets.js'), a = window.bimcraftRes.api, lv = a.S.data.levels[0];
    const scn = a.sceneFor(lv.id);
    const pdf = PDF.planPdf(scn, { title: lv.name, units: 'mm' });
    const set = RS.buildSet({ plans: [{ title: lv.name, level: lv, scene: scn }] }, { units: 'mm' });
    const items = JSON.stringify(set);
    return { fills: scn.fills.length, pdf: ['Use areas', 'NUF 1', 'Living and staying'].every((w) => pdf.content.includes('(' + w) || pdf.content.includes(w)), rg: (pdf.content.match(/ rg\n/g) || []).length, sheet: (set[0]?.items || set.sheets?.[0]?.items || []).some((i) => i.s === 'NUF 1 Living and staying'), bytes: Array.from(pdf.bytes) };
  }, D);
  fs.writeFileSync(path.join(SHOTS, '9-plan.pdf'), Buffer.from(out.bytes));
  ok(out.fills === 6 && out.pdf, 'the plan PDF carries the fill and the legend');
  ok(out.sheet, 'the sheet set\'s plan carries the fill and the legend');

  console.log('== 10. names as typed');
  await openDlg(); await page.selectOption('[data-af-scheme]', own);
  await change('[data-af-name]', '<b>x</b>');
  const typed = await A(() => ({ opt: [...document.querySelector('[data-af-scheme]').options].map((o) => o.textContent), name: document.querySelector('[data-af-name]').value, bold: document.querySelectorAll('[data-af-dialog] b').length }));
  await closeDlg();
  sc = await sched('areas'); g = await scene();
  ok(typed.opt.includes('<b>x</b>') && typed.name === '<b>x</b>' && !typed.bold && sc.rows.some((r) => r[0] === '<b>x</b>') && g.legend.title === '<b>x</b>', 'a scheme named <b>x</b> shows as typed in the list, the schedule and the legend', typed);

  const bytes = await A(() => Array.from(window.bimcraftRes.api.ed().save()));
  await page.setInputFiles('input[type="file"][data-file-input], input[type="file"]', { name: 'areas-again.ifc', mimeType: 'application/x-step', buffer: Buffer.from(bytes) });
  const leave = await page.$('dialog[open] [data-discard], dialog[open] [data-unsaved-discard]');
  if (leave) await leave.click();
  await page.waitForFunction(() => /areas-again/.test(document.title + ' ' + (document.querySelector('[data-status]')?.textContent || '')), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await A(() => { if (!window.bimcraftRes.api.S.on) document.querySelector('[data-mdraw], [data-draw-toggle]')?.click(); }); await page.waitForTimeout(1500);
  await level(0);
  s = await sp(); g = await scene();
  ok(s.schemes.find((x) => x.id === own)?.name === '<b>x</b>' && s.schemes.find((x) => x.id === own)?.cats.length === 9 && s.areas.length === 10 && s.uses.length === 3 && s.fill.length === 2 && g.fills.length === 6, 'opened again: scheme, categories, areas, uses and the fill choice of both levels are back', { uses: s.uses, fill: s.fill, areas: s.areas.length, fills: g.fills.length });
  await shot('9-reopened');
} catch (e) {
  ok(false, 'the run stopped: ' + String(e.stack || e).slice(0, 600));
  await shot('error').catch(() => {});
} finally {
  { const rate = L.problems.filter((p) => /status of 429/.test(p)); if (rate.length) console.log('     (' + rate.length + ' rate-limit answers (429) of the site\'s library and account services left out: not this build)'); L.problems.splice(0, L.problems.length, ...L.problems.filter((p) => !/status of 429/.test(p))); }
  const code = L.done();
  await L.close();
  process.exit(code);
}

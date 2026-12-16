#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/shell-test/admin.php
/**
 * browser-sheet-turn.mjs: MW.669 on the REAL /lab/bimcraft page: a placed view turned on one sheet, and "view / sheet" on section heads and
 * elevation markers. On the workstation: tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-sheet-turn.mjs
 *   1 the Level 1 plan on two sheets, turned 90 on the second: only that viewport turns (stage and PDF), the view and sheet one are unchanged
 *   2 a section on A301 as view 3: the head reads 3 / A301; moved to A302: 1 / A302; taken off: the letter alone
 *   3 the same for a placed elevation marker and one of the four side markers
 *   4 save as IFC, reopen: turn and references kept
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 700) + ')' : '')); } };
const shots = path.join('tmp', 'mw669-shots');
fs.mkdirSync(shots, { recursive: true });

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => {
  try { for (const [k, v] of Object.entries({ 'cc-autofocus': 'off', 'bimcraft.model.units': 'mm', 'bimcraft.sheets.paper': 'a3', 'cc-fit': 'never', 'cc-newhere': 'skipped', 'cc-tours': 'off' })) localStorage.setItem(k, v); } catch (e) { /* private mode */ }
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
const D = '[data-sh-dialog]', APP = BASE + '/assets/apps/bimcraft/dev/';
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && s.data && !s.busy && !s.reloading && !(s.queue || []).length; }, null, { timeout: 120000 }).then(() => page.waitForTimeout(700));
const shot = (name) => page.screenshot({ path: path.join(shots, name + '.png') });
const commit = async (mod, fn, spec) => { await page.evaluate(async ([u, f, s]) => { const m = await import(u); window.bimcraftRes.api.commit(m[f](s), { label: 'Test', verb: 'Placed' }); }, [APP + mod, fn, spec]); await settled(); };
/** The mark labels on the plan now shown, as 'name|ref' lines. */
const labels = () => page.evaluate(() => (window.bimcraftPlan.view.scene.rooms || []).filter((r) => r.label).map((r) => r.label.join('|')));
const newSheet = async (number) => { await page.evaluate(() => window.bimcraftViews.api.openSheet(null)); await page.waitForSelector(D + '[open]'); await page.fill(D + ' [data-sh-number]', number); };
const openSheet = async (number) => { await page.evaluate((n) => window.bimcraftViews.api.openSheet(window.bimcraftViews.state.sheets.find((x) => x.number === n).id), number); await page.waitForSelector(D + '[open]'); await page.waitForTimeout(600); };
const save = async () => { await page.click(D + ' [data-sh-save]'); await page.waitForSelector(D, { state: 'detached' }); await settled(); };
const close = async () => { await page.click(D + ' button[value="cancel"]'); await page.waitForSelector(D, { state: 'detached' }); };
const add = async (sel) => { await page.click(D + ' ' + sel); await page.waitForTimeout(700); };
const sheetsNow = () => page.evaluate(() => window.bimcraftViews.state.sheets.map((s) => ({ number: s.number, views: s.views.map((v) => ({ kind: v.kind, ref: v.ref, turn: v.turn || 0 })) })));
const scale100 = async () => { await page.fill(D + ' [data-sh-scale-typed]', '1:100'); await page.press(D + ' [data-sh-scale-typed]', 'Enter'); await page.waitForTimeout(700); };
const texts = () => page.$$eval(D + ' [data-sh-stage] > svg:first-child text', (n) => n.map((x) => x.textContent).filter((v) => /^1:/.test(v)));
const viewBox = () => page.evaluate(() => { const r = document.querySelector('[data-sh-dialog] [data-sh-view="0"]'); return { w: +r.getAttribute('width'), h: +r.getAttribute('height') }; });
/** The extent of the heavy wall outlines (0.5 mm lines) in the sheet's PDF, in mm. */
const pdfWalls = async (name) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(D + ' [data-sh-pdf]')]);
  const file = path.join(shots, name + '.pdf'); await dl.saveAs(file);
  const text = fs.readFileSync(file).toString('latin1');
  const xs = [], ys = [];
  for (const m of text.matchAll(/\n1\.417 w [^\n]*d\n((?:[-\d.]+ [-\d.]+ [ml]\n)+)S/g)) { const pts = m[1].trim().split('\n').map((q) => q.split(' ').slice(0, 2).map((v) => Number(v) * 25.4 / 72)), px = pts.map((q) => q[0]), py = pts.map((q) => q[1]); if (Math.max(...px) - Math.min(...px) > 200 || Math.max(...py) - Math.min(...py) > 150) continue; xs.push(...px); ys.push(...py); }   // not the sheet's frame
  return xs.length ? { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : null;
};

/** The DXF files a sheet-set publish wrote (a stored zip) → { sheet number: the wall layer's extent } in mm. */
const dxfWalls = async () => {
  await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click());
  await page.waitForSelector('[data-res-sheets-dlg][open]');
  await page.selectOption('[data-res-shwhich]', 'own');
  await page.waitForFunction(() => document.querySelectorAll('[data-res-shlist] button').length >= 1, null, { timeout: 120000 });
  if (!(await page.isVisible('[data-shs]'))) await page.click('[data-res-shsets]');
  await page.waitForSelector('[data-shs] [data-shs-set]');
  await page.selectOption('[data-shs-out]', 'cad-each'); await page.selectOption('[data-shs-cad]', 'dxf');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('[data-shs-publish]')]);
  const file = path.join(shots, 'sheets-dxf.zip'); await dl.saveAs(file);
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('[data-res-sheets-dlg]').close());
  const buf = fs.readFileSync(file), out = {};
  for (let i = 0; i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50;) {
    const n = buf.readUInt16LE(i + 26), sz = buf.readUInt32LE(i + 18), name = buf.slice(i + 30, i + 30 + n).toString('utf8'), lines = buf.slice(i + 30 + n, i + 30 + n + sz).toString('latin1').split(/\r?\n/);
    const xs = [], ys = [];
    let inEnts = false, wall = false;
    for (let k = 0; k + 1 < lines.length; k += 2) {
      const code = Number(lines[k]), v = lines[k + 1].trim();
      if (code === 2 && v === 'ENTITIES') inEnts = true;
      if (code === 0) { wall = false; if (v === 'ENDSEC') inEnts = false; }
      if (code === 8) wall = v === 'A-WALL';
      if (inEnts && wall && (code === 10 || code === 11)) xs.push(Number(v));
      if (inEnts && wall && (code === 20 || code === 21)) ys.push(Number(v));
    }
    if (xs.length) out[name.split(' ')[0]] = { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    i += 30 + n + sz;
  }
  return out;
};

try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  console.log('   ' + await machine(page));
  await page.click('[data-empty] [data-new]').catch(async () => { await page.click('[data-new]'); });
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Turn house'); await page.fill('[data-new-levels]', '1'); await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 120000 }); await settled();
  const level = await page.evaluate(() => { const S = window.bimcraftPlan.state; return S.data.levels.find((l) => l.id === S.level).guid; });
  await commit('model-ops.js', 'drawWalls', { storey: level, typeKey: 'concrete-200', extSide: 'right', segs: [[[0, 0], [8000, 0]], [[8000, 0], [8000, 5000]], [[8000, 5000], [0, 5000]], [[0, 5000], [0, 0]]].map(([a, b]) => ({ a, b })), height: 3000 });
  await commit('res-sheets.js', 'placeSectionLine', { level, a: [-1000, 2500], b: [9000, 2500] });
  await commit('res-sheets.js', 'placeElevationMarker', { level, at: [4000, 1200], toward: [4000, 3000] });
  const l0 = await labels();
  ok(l0.includes('A') && !l0.some((x) => / \/ /.test(x)), 'before any sheet the marks carry no reference', l0);

  console.log('== 1 one placed view turned');
  await newSheet('A-910'); await add('[data-sh-add^="plan:"]');
  await scale100();
  const a0 = await viewBox(), pdfA0 = await pdfWalls('sheet1-before');
  await save();
  await newSheet('A-920'); await add('[data-sh-add^="plan:"]');
  ok(await page.isVisible(D + ' [data-sh-turn]'), 'the chosen view has Turn on this sheet');
  await scale100();
  await page.click(D + ' [data-sh-turn-step="90"]'); await page.waitForTimeout(700);
  const b90 = await viewBox();
  ok(await page.inputValue(D + ' [data-sh-turn]') === '90' && Math.abs(b90.w - a0.h) < 0.1 && Math.abs(b90.h - a0.w) < 0.1 && a0.w > a0.h, 'turned 90: the viewport\'s width and height change places', { a0, b90 });
  await shot('turn-90');
  await page.fill(D + ' [data-sh-turn]', '30'); await page.press(D + ' [data-sh-turn]', 'Enter'); await page.waitForTimeout(700);
  const b30 = await viewBox();
  ok(b30.w > a0.w * 0.86 && b30.h > a0.h, 'a typed 30 degrees draws too', { a0, b30 });
  await shot('turn-30');
  await page.fill(D + ' [data-sh-turn]', 'abc'); await page.press(D + ' [data-sh-turn]', 'Tab'); await page.waitForTimeout(300);
  ok(/angle/.test(await page.textContent(D)) , 'letters are refused in words');
  await page.fill(D + ' [data-sh-turn]', '90'); await page.press(D + ' [data-sh-turn]', 'Enter'); await page.waitForTimeout(700);
  const pdfB = await pdfWalls('sheet2-turned');
  ok(pdfA0 && pdfB && pdfA0.w > pdfA0.h && Math.abs(pdfB.w - pdfA0.h) < 0.2 && Math.abs(pdfB.h - pdfA0.w) < 0.2, 'the PDF of the second sheet shows the walls turned', { pdfA0, pdfB });
  await save();
  let st = await sheetsNow();
  const bySheet = (n) => st.find((s) => s.number === n);
  ok(bySheet('A-920').views[0].turn === 90 && bySheet('A-910').views[0].turn === 0, 'saved on the second sheet only', st);
  await openSheet('A-910');
  const a1 = await viewBox(), pdfA1 = await pdfWalls('sheet1-after');
  ok(Math.abs(a1.w - a0.w) < 0.1 && Math.abs(a1.h - a0.h) < 0.1 && pdfA1 && Math.abs(pdfA1.w - pdfA0.w) < 0.2, 'sheet one is unchanged', { a0, a1, pdfA1 });
  await close();
  const planTurn = await page.evaluate(() => ({ scene: window.bimcraftPlan.view.scene.turn || 0, views: [...window.bimcraftViews.state.views.values()].map((v) => v.turnDeg || 0) }));
  ok(!planTurn.scene && planTurn.views.every((d) => !d), 'the plan view itself is not turned', planTurn);
  const cad = await dxfWalls(), c1 = cad['A-910'], c2 = cad['A-920'];
  ok(c1 && c2 && c1.w > c1.h && Math.abs(c2.w - c1.h) < 1 && Math.abs(c2.h - c1.w) < 1, 'the DXF of the second sheet is turned too, the first sheet\'s is not', cad);

  console.log('== 2 and 3 where each view is placed');
  await newSheet('A301'); await add('[data-sh-add^="plan:"]'); await add('[data-sh-add="elevation:north"]'); await add('[data-sh-add^="section:"]');
  const opts = await page.$$eval(D + ' [data-sh-add]', (n) => n.map((x) => x.getAttribute('data-sh-add')));
  const marker = opts.filter((k) => /^(elevation|section):/.test(k) && !/:(north|east|south|west)$/.test(k));
  ok(marker.length === 2, 'the sheet offers the section and the placed marker', opts);
  await add('[data-sh-add="' + marker.find((k) => k !== opts.filter((x) => x.startsWith('section:'))[0]) + '"]');
  await save();
  st = await sheetsNow();
  const views = bySheet('A301').views;
  const lv = await labels();
  ok(views.length === 4 && lv.filter((x) => x === 'A|3 / A301').length === 2, 'the section head (both ends) reads A with 3 / A301', { views, lv });
  ok(lv.includes('4 / A301'), 'the placed elevation marker reads 4 / A301', lv);
  ok(lv.includes('2 / A301'), 'the north side marker reads 2 / A301', lv);
  await page.evaluate(() => { const pv = window.bimcraftPlan.view; pv.cx = 4000; pv.cy = 2500; pv.scale = 0.055; pv.render(); }); await page.waitForTimeout(500);
  await shot('marks-a301');

  // the sheet with the plan, drawn large, to look at where the references sit
  await openSheet('A301');
  const svg = await page.$eval(D + ' [data-sh-stage] > svg:first-child', (n) => n.outerHTML);
  await close();
  const big = await ctx.newPage();
  await big.setViewportSize({ width: 1800, height: 1270 });
  await big.setContent('<style>body{margin:0}svg{width:1800px;height:auto}</style>' + svg);
  await big.screenshot({ path: path.join(shots, 'sheet-refs.png') }); await big.close();
  console.log('   moved to another sheet, then taken off');
  await openSheet('A301');
  await page.focus(D + ' [data-sh-view="2"]'); await page.keyboard.press('ArrowRight'); await page.click(D + ' [data-sh-remove]'); await page.waitForTimeout(500);
  await save();
  await newSheet('A302'); await add('[data-sh-add^="section:"]'); await save();
  const lv2 = await labels();
  ok(lv2.filter((x) => x === 'A|1 / A302').length === 2 && !lv2.some((x) => /^A\|3 \/ A301/.test(x)) && lv2.includes('3 / A301'), 'moved: the head reads 1 / A302 (the marker, now third, reads 3 / A301)', lv2);
  await openSheet('A302');
  await page.focus(D + ' [data-sh-view="0"]'); await page.keyboard.press('ArrowRight'); await page.click(D + ' [data-sh-remove]'); await page.waitForTimeout(500);
  await save();
  const lv3 = await labels();
  ok(lv3.filter((x) => x === 'A').length === 2, 'taken off: the head shows its letter alone', lv3);
  await openSheet('A302'); await add('[data-sh-add^="section:"]'); await save();

  console.log('== 4 save as IFC and reopen');
  const before = { sheets: await sheetsNow(), labels: (await labels()).filter((x) => /\//.test(x)).sort() };
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.evaluate(() => document.querySelector('[data-save], [data-model-save], [data-file-save]').click())]);
  const ifc = path.join(shots, 'turn-house.ifc'); await dl.saveAs(ifc);
  ok(fs.statSync(ifc).size > 3000, 'the IFC is saved', fs.statSync(ifc).size);
  await page.goto(BASE + '/lab/bimcraft?reopen=1', { waitUntil: 'networkidle' });
  ok(await page.evaluate(() => !(window.bimcraftViews?.state?.sheets || []).length), 'a fresh page holds no sheets');
  await page.setInputFiles('[data-file]', ifc); await page.waitForTimeout(5000);
  await page.evaluate(() => { const b = document.querySelector('[data-model-toggle]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  await settled();
  await page.waitForFunction(() => (window.bimcraftViews?.state?.sheets || []).length >= 5, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const again = page;
  const after = await again.evaluate(() => ({ sheets: window.bimcraftViews.state.sheets.map((s) => ({ number: s.number, views: s.views.map((v) => ({ kind: v.kind, ref: v.ref, turn: v.turn || 0 })) })), labels: (window.bimcraftPlan.view.scene.rooms || []).filter((r) => r.label).map((r) => r.label.join('|')).filter((x) => /\//.test(x)).sort() }));
  ok(JSON.stringify(after.sheets) === JSON.stringify(before.sheets), 'reopened: the sheets and the turn are kept', after.sheets);
  ok(before.labels.length >= 4 && JSON.stringify(after.labels) === JSON.stringify(before.labels), 'reopened: the references are kept', { before: before.labels, after: after.labels });
  await again.screenshot({ path: path.join(shots, 'reopened.png') });
  ok(!errors.length, 'no page errors', errors.slice(0, 3));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e.message).split('\n').slice(0, 5).join(' | '));
  try { await shot('fail'); } catch (e2) { /* the page is gone */ }
} finally {
  console.log(`\nsheet turn in the browser: ${pass} passed, ${fail} failed`);
  await browser.close();
}
process.exit(fail ? 1 : 0);

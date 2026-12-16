#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-anno-heads.mjs — MW.698 in the real /lab page: a head drawn in the family editor, a grid type using it, two grid lines set to
 * it, plan / sheet / PDF / DXF, the type changed to one end, and level and section heads.
 *   tools/gpu-remote/run.sh --session mw698 --lab -- tools/bimcraft-test/browser-anno-heads.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = 'tmp/mw698';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };
const planClick = async (x, y) => { const [px, py] = await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const gridTool = async () => { if (!(await page.isVisible('[data-mtool="grid"]'))) await page.click('[data-res-tools] > summary'); await page.click('[data-mtool="grid"]'); await settled(); };
const download = async (click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), click()]); const p = await d.path(); return { name: d.suggestedFilename(), text: fs.readFileSync(p, 'latin1') }; };
/** Closed six-sided outlines and the words in the sheet preview. */
const sheetCount = async () => {
  await page.click('[data-res-sheetsopen]').catch(async () => { await page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click()); });
  await page.waitForSelector('[data-res-sheets-dlg][open] [data-res-shview] svg', { timeout: 120000 });
  await page.waitForTimeout(800);
  return page.evaluate(() => { const svg = document.querySelector('[data-res-shview] svg'); return { hex: [...svg.querySelectorAll('polyline')].filter((p) => p.getAttribute('points').trim().split(/\s+/).length === 7).length, texts: [...svg.querySelectorAll('text')].map((t) => t.textContent) }; });
};
const closeSheets = async () => { await page.click('[data-res-shclose]'); await settled(); };
/** The plan's grid lines as the scene draws them. */
const planGrids = () => page.evaluate(() => (window.bimcraftPlan.view.scene.grids || []).map((x) => ({ tag: x.tag, a: x.a, b: x.b, start: x.style ? (typeof x.style.start === 'object' ? x.style.start.length : x.style.start) : null, end: x.style ? (typeof x.style.end === 'object' ? x.style.end.length : x.style.end) : null })));
const planPdfText = async () => (await download(() => page.click('[data-model-print]'))).text;
const hexPaths = (pdf) => (pdf.match(/(?:[\d.-]+ [\d.-]+ m\n)(?:[\d.-]+ [\d.-]+ l\n){6}S/g) || []).length;
const planDxf = async () => {
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[open] [data-cad-format], dialog[open] select', { timeout: 20000 });
  const d = await download(() => page.evaluate(() => { const dlg = [...document.querySelectorAll('dialog[open]')].pop(); const s = dlg.querySelector('select'); if (s) { const o = [...s.options].find((o) => /dxf/i.test(o.value)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } } (dlg.querySelector('[data-cad-ok]') || dlg.querySelector('.btn-plot')).click(); }));
  return d;
};
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Heads'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  if (!(await page.isVisible('[data-mtool="wrect"]'))) await page.click('[data-wall-shapes] > summary');
  await page.click('[data-mtool="wrect"]'); await planClick(0, 0); await planClick(8000, 6000); await settled();

  console.log('== 1. a grid head in the family editor: a hexagon with a label field');
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-new]');
  await page.fill('[data-fam-newnm]', 'Hex head');
  await page.selectOption('[data-fam-newkind]', 'annotation_head');
  await page.click('[data-fam-newok]');
  await page.waitForSelector('[data-fam-editor]');
  ok((await page.$$('[data-fam-editor] [role="tab"]')).length === 2, 'a head has the Parameters and Plan symbol tabs only');
  await page.click('[data-fe-sympart="p1"]'); await page.click('[data-fe-symrm]');
  await page.click('[data-fe-symhex]');
  ok(await page.isVisible('[data-fe-headnote]'), 'the label fields are named in the editor');
  ok((await page.$$('[data-fe-sympts] tbody tr')).length === 6, 'a polygon with six points');
  await page.waitForTimeout(700);
  ok(Number(await page.getAttribute('[data-fe-view]', 'data-fe-headdrawn')) >= 3, 'the head is drawn flat in the editor');
  ok(await page.evaluate(() => { const c = document.querySelector('[data-fe-3d]'), d = c.getContext('2d').getImageData(c.width / 2 - 12, c.height / 2 - 20, 24, 40).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] < 100) n++; return n; }) > 40, 'its label shows inside the hexagon');
  await shot('1-editor');
  await page.click('[data-fe-save]'); await settled();
  ok(await page.$('[data-fam-editor]') === null, 'saved');
  const famKey = await page.evaluate(() => window.bimcraftFamilies.state.fams.find((f) => f.name === 'Hex head')?.key);
  ok(!!famKey, 'the family is in the project', famKey);

  console.log('== 2. grid type Hex at both ends, two lines set to it');
  await gridTool();
  await page.click('[data-grid-place]'); await page.waitForSelector('[data-grid-dialog]');
  await page.fill('[data-gp-nu]', '2'); await page.fill('[data-gp-su]', '4000'); await page.fill('[data-gp-nv]', '2'); await page.fill('[data-gp-sv]', '3000');
  await page.click('[data-gp-ok]'); await planClick(2000, 1500); await settled();
  await gridTool();
  await page.click('[data-grid-heads]'); await page.waitForSelector('[data-head-dialog]');
  await page.fill('[data-head-name]', 'Hex');
  await page.selectOption('[data-head-start]', famKey); await page.selectOption('[data-head-end]', famKey);
  await page.click('[data-head-save]'); await settled();
  const typeId = await page.$eval('[data-head-type]', (s) => s.value);
  ok(!!typeId, 'the type is made', typeId);
  ok(!/\bnull\b/.test(await page.textContent('[data-head-body]')), 'the dialog says no stray words');
  await page.selectOption('[data-head-use="1"]', typeId); await settled();
  await page.selectOption('[data-head-use="A"]', typeId); await settled();
  await shot('2a-dialog');
  await page.click('[data-head-close]'); await settled();
  let G = await planGrids();
  ok(G.filter((x) => x.start === 2 && x.end === 2).map((x) => x.tag).sort().join() === '1,A' && G.filter((x) => x.start === null).length === 2, 'plan: 1 and A carry the head at both ends, 2 and B the built-in bubble', G);
  await page.click('[data-mtool="select"]'); await settled();
  await shot('2b-plan');
  const g1 = G.find((x) => x.tag === '1');
  await planClick(g1.a[0], 4500); await settled();
  ok(await page.inputValue('[data-mp-gridtype]').catch(() => '') === typeId, 'picking line 1: Properties shows Grid type Hex');
  let S = await sheetCount();
  ok(S.hex === 4 && S.texts.filter((s) => s === 'A').length === 2 && S.texts.filter((s) => s === '1').length >= 2, 'sheet: four hexagons, with A and 1', S);
  await shot('2c-sheet');
  await closeSheets();
  let pdf = await planPdfText();
  ok(hexPaths(pdf) === 4 && /\(A\) Tj/.test(pdf), 'plan PDF: four hexagons', hexPaths(pdf));
  let dxf = await planDxf();
  ok(/\.dxf$/i.test(dxf.name) && /A-GRID-IDEN/.test(dxf.text), 'plan DXF written with the heads layer', dxf.name);

  console.log('== 3. the type changed to one end only');
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-heads]'); await page.waitForSelector('[data-head-dialog]');
  await page.selectOption('[data-head-end]', 'none'); await page.click('[data-head-save]'); await settled();
  await page.click('[data-head-close]'); await settled();
  G = await planGrids();
  ok(G.filter((x) => x.start === 2 && x.end === 'none').length === 2, 'plan: both lines of the type changed', G);
  await shot('3a-plan');
  S = await sheetCount();
  ok(S.hex === 2, 'sheet: two hexagons', S.hex);
  await shot('3b-sheet');
  const set = await download(() => page.click('[data-res-shpdf]'));
  ok(/\.pdf$/i.test(set.name) && set.text.startsWith('%PDF'), 'the drawing set PDF downloads', set.name);
  await closeSheets();
  pdf = await planPdfText();
  ok(hexPaths(pdf) === 2, 'plan PDF: two hexagons', hexPaths(pdf));

  console.log('== level and section heads');
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-heads]'); await page.waitForSelector('[data-head-dialog]');
  for (const kind of ['level', 'section']) {
    if (kind === 'section') {
      await page.click('[data-head-close]'); await settled();
      await page.evaluate(async () => {
        const u = [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)) || location.href;
        const R = await import(new URL('./res-sheets.js', u)), A = window.bimcraftRes.api;
        A.commit(R.placeSectionLine({ level: A.S.data.levels[0].guid, a: [-1000, 3000], b: [9000, 3000], name: 'S' }), { label: 'S', verb: 'made' });
      });
      await settled();
      await page.evaluate(() => window.bimcraftFamilies.api.openList());
      await page.click('[data-famlist-heads]'); await page.waitForSelector('[data-head-dialog]');
    }
    await page.click(`[data-head-kind="${kind}"]`);
    await page.fill('[data-head-name]', kind + ' hex');
    if (kind === 'section') await page.selectOption('[data-head-start]', famKey);
    await page.selectOption('[data-head-end]', famKey);
    await page.click('[data-head-save]'); await settled();
    await page.selectOption('[data-head-useall]', await page.$eval('[data-head-type]', (s) => s.value)); await settled();
  }
  await page.click('[data-head-close]'); await settled();
  ok(await page.evaluate(() => (window.bimcraftPlan.view.scene.heads || []).length) === 2, 'plan: the section line has a head at each end');
  await shot('4a-plan-section');
  S = await sheetCount();
  const kinds = await page.$$eval('[data-res-shlist] li', (l) => l.map((x) => x.textContent.trim()));
  let found = 0;
  for (let i = 0; i < kinds.length; i++) {
    await page.evaluate((i) => { const li = document.querySelectorAll('[data-res-shlist] li')[i]; (li.querySelector('button') || li).click(); }, i);
    await page.waitForTimeout(400);
    const hex = await page.evaluate(() => [...document.querySelectorAll('[data-res-shview] svg polyline')].filter((p) => p.getAttribute('points').trim().split(/\s+/).length === 7).length);
    console.log('   sheet ' + i + ' ' + kinds[i].slice(0, 60) + ': ' + hex + ' hexagons');
    if (/levation|ection/i.test(kinds[i]) && hex > 0) { found++; if (found === 1) await shot('4b-sheet-elevation'); }
  }
  ok(found > 0, 'elevation / section sheets draw level and grid heads', found);
  await closeSheets();
  const real = problems.filter((m) => !/status of 429/.test(m));   // rate limiting of side requests, not the app
  if (real.length < problems.length) console.log('   (' + (problems.length - real.length) + ' x HTTP 429 set aside)');
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL ' + e.message.slice(0, 600)); console.log(problems.slice(0, 5)); await shot('zz-error').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

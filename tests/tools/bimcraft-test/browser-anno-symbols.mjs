#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-anno-symbols.mjs — MW.748 in the real /lab page: a tag head drawn in the family editor and set on the door tag style; a symbol
 * placed in a plan and in a section, selected, turned, dragged, deleted; a 1:50 plan and a 1:100 section on one sheet; save, reopen, DXF.
 *   tools/gpu-remote/run.sh --session mw748 --lab -- tools/bimcraft-test/browser-anno-symbols.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
const SHOTS = 'tmp/mw748';
const SEC = '2Xk9fQm1T3xvN0aBcDeF01';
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
const screenOf = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await screenOf(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
const tool = async (name) => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click('[data-annot-tools] > summary'); await page.click(`[data-mtool="${name}"]`); await settled(); };
const download = async (click) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), click()]); const p = await d.path(); return { name: d.suggestedFilename(), path: p, text: fs.readFileSync(p, 'latin1') }; };
const symbols = () => page.evaluate(() => (window.bimcraftPlan.view.scene.annos || []).filter((a) => a.kind === 'symbol').map((a) => ({ at: a.prims[0].at })));
const planAnnos = () => page.evaluate(() => (window.bimcraftPlan.view.scene.annos || []).map((a) => ({ kind: a.kind, t: a.prims[0].t, words: (a.prims[0].geom || []).filter((g) => g.kind === 'text').map((g) => g.text) })));
const planDxf = async () => {
  await page.click('[data-model-cad]');
  await page.waitForSelector('dialog[open] [data-cad-format], dialog[open] select', { timeout: 20000 });
  return download(() => page.evaluate(() => { const dlg = [...document.querySelectorAll('dialog[open]')].pop(); const s = dlg.querySelector('select'); if (s) { const o = [...s.options].find((o) => /dxf/i.test(o.value)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } } (dlg.querySelector('[data-cad-ok]') || dlg.querySelector('.btn-plot')).click(); }));
};
const dxfTexts = (s) => { const l = s.split(/\r?\n/).map((x) => x.trim()), out = []; for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === '1') out.push(l[i + 1]); return out; };
const newFamily = async (name, category) => {
  await page.evaluate(() => window.bimcraftFamilies.api.openList());
  await page.click('[data-famlist-new]');
  await page.fill('[data-fam-newnm]', name);
  await page.selectOption('[data-fam-newkind]', category);
  await page.click('[data-fam-newok]');
  await page.waitForSelector('[data-fam-editor]');
};
const saveFamily = async () => { await page.waitForTimeout(600); await page.click('[data-fe-save]'); await settled(); };
const famKey = (name) => page.evaluate((n) => window.bimcraftFamilies.state.fams.find((f) => f.name === n)?.key, name);
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log(await machine(page));
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Symbols'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  if (!(await page.isVisible('[data-mtool="wrect"]'))) await page.click('[data-wall-shapes] > summary');
  await page.click('[data-mtool="wrect"]'); await planClick(0, 0); await planClick(8000, 6000); await settled();
  await page.evaluate(async (SEC) => {
    const u = [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)) || location.href;
    const O = await import(new URL('./model-ops.js', u)), R = await import(new URL('./res-sheets.js', u)), A = window.bimcraftRes.api;
    const south = A.S.data.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
    A.commit(O.placeOpening({ wall: south.guid, typeKey: 'door-single', offset: 2000 }), { label: 'door', verb: 'made' });
    A.commit(R.placeSectionLine({ level: A.S.data.levels[0].guid, a: [-1000, 3000], b: [9000, 3000], name: 'S', guid: SEC }), { label: 'S', verb: 'made' });
  }, SEC);
  await settled();

  console.log('== 1. a tag head with {Mark}, set on the door tag style');
  await newFamily('Hex tag', 'annotation_tag');
  ok(await page.isVisible('[data-fe-headnote]') && /\{Mark\}/.test(await page.textContent('[data-fe-headnote]')), 'the editor names the tag fields');
  await page.click('[data-fe-sympart="p1"]'); await page.click('[data-fe-symrm]');
  await page.click('[data-fe-symhex]');
  await page.waitForTimeout(700);
  ok(Number(await page.getAttribute('[data-fe-view]', 'data-fe-headdrawn')) >= 3, 'the head is drawn flat in the editor');
  await shot('1a-editor');
  await saveFamily();
  const tagKey = await famKey('Hex tag');
  await page.click('[data-pb-anno]'); await page.waitForSelector('[data-anno-dialog]');
  await page.selectOption('[data-tag-head="door"]', tagKey);
  ok(await page.isDisabled('[data-tag-shape="door"]') && !(await page.isDisabled('[data-tag-shape="window"]')), 'the door shape list is off while a head is chosen');
  await shot('1b-anno-sizes');
  await page.click('[data-anno-ok]'); await settled();
  await tool('tagAll');
  await page.click('[data-all-ok]'); await settled();
  let annos = await planAnnos();
  ok(annos.some((a) => a.kind === 'mark' && a.t === 'paper' && a.words.some((w) => /\S/.test(w) && !/\{/.test(w))), 'the door mark in the plan is the head, with the mark written in', annos);
  await page.click('[data-mtool="select"]'); await settled();
  await shot('1c-plan-mark');

  console.log('== 2. a symbol: placed in the plan, turned, dragged, deleted, placed in a section');
  await newFamily('North', 'annotation_symbol');
  await page.click('[data-fe-symadd="text"]');
  await page.fill('[data-fe-symtext]', 'N'); await page.press('[data-fe-symtext]', 'Tab');
  await saveFamily();
  const symKey = await famKey('North');
  ok(!!tagKey && !!symKey, 'both families are in the project', [tagKey, symKey]);
  await tool('annoSymbol');
  ok(await page.inputValue('[data-pa-symopt]') === symKey, 'the options row offers the symbol');
  await planClick(4000, 4500); await settled();
  let S = await symbols();
  ok(S.length === 1 && Math.abs(S[0].at[0] - 4000) < 200 && Math.abs(S[0].at[1] - 4500) < 200, 'placed in the plan', S);
  await page.click('[data-mtool="select"]'); await settled();
  await planClick(4000, 4500); await settled();
  ok(await page.isVisible('[data-pa-symrot]'), 'a click picks it: Properties shows its angle');
  await page.click('[data-pa-symturn]'); await settled();
  ok(await page.inputValue('[data-pa-symrot]') === '90', 'turned to 90');
  { const a = await screenOf(4000, 4500), b = await screenOf(2500, 1500); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up(); await settled(); }
  S = await symbols();
  ok(Math.abs(S[0].at[0] - 2500) < 200 && Math.abs(S[0].at[1] - 1500) < 200, 'dragged to a new place', S);
  await shot('2a-plan-symbol');
  await page.keyboard.press('Delete'); await settled();
  ok((await symbols()).length === 0, 'Delete removes it');
  await page.keyboard.press('Control+z'); await settled();
  ok((await symbols()).length === 1, 'undo brings it back');

  const secGuid = 'section:' + SEC;
  await page.evaluate((k) => window.bimcraftElevEdit.open(k), secGuid); await page.waitForSelector('[data-ev-dialog] [data-ev-svg]'); await page.waitForTimeout(800);
  await page.click('[data-ev-tool="symbol"]');
  const svgPoint = (x, y) => page.evaluate(([x, y]) => { const svg = document.querySelector('[data-ev-svg]'); svg.scrollIntoView({ block: 'center' });   // under the toolbar's rows: bring it on screen
    const m = svg.getScreenCTM(); const p = new DOMPoint(x, -y).matrixTransform(m); return [p.x, p.y]; }, [x, y]);
  await page.mouse.click(...(await svgPoint(3000, 1500))); await settled();
  ok((await page.$$('[data-ev-symbol]')).length === 1, 'placed in the section');
  await page.click('[data-ev-tool="select"]');
  { const a = await svgPoint(3000, 1500), b = await svgPoint(6000, 2000); await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 8 }); await page.mouse.up(); await settled(); }
  const box = () => page.evaluate(() => { const r = document.querySelector('[data-ev-symbol]'); return r ? [Number(r.getAttribute('x')) + Number(r.getAttribute('width')) / 2, -(Number(r.getAttribute('y')) + Number(r.getAttribute('height')) / 2)] : null; });
  let b0 = await box();
  ok(b0 && Math.abs(b0[0] - 6000) < 100 && Math.abs(b0[1] - 2000) < 100, 'dragged in the section, to where the pointer let go', b0);
  await page.fill('[data-ev-symrot]', '45'); await page.press('[data-ev-symrot]', 'Tab'); await settled();
  ok(await page.inputValue('[data-ev-symrot]') === '45', 'turned in the section');
  await shot('2b-section-symbol');
  await page.click('[data-ev-delete]'); await settled();
  ok((await page.$$('[data-ev-symbol]')).length === 0, 'Delete removes it in the section');
  await page.keyboard.press('Control+z'); await settled();
  ok((await page.$$('[data-ev-symbol]')).length === 1, 'undo brings it back in the section');
  if ((await page.$$('[data-ev-symbol]')).length === 0) { await page.click('[data-ev-tool="symbol"]'); await page.mouse.click(...(await svgPoint(3000, 1500))); await settled(); }
  await page.click('[data-ev-close]'); await settled();

  console.log('== 3. a 1:50 plan and a 1:100 section on one sheet');
  await page.click('[data-pb-newsheet]'); await page.waitForSelector('[data-sh-dialog]');
  const planKey = await page.evaluate(() => 'plan:' + window.bimcraftRes.api.S.data.levels[0].guid);
  await page.click(`[data-sh-add="${planKey}"]`); await page.waitForTimeout(1500);
  await page.selectOption('[data-sh-scale]', '50'); await page.waitForTimeout(1500);
  await page.click(`[data-sh-add="${secGuid}"]`); await page.waitForTimeout(1500);
  await page.selectOption('[data-sh-scale]', '100'); await page.waitForTimeout(2000);
  const sizes = await page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] svg polyline')].filter((p) => p.getAttribute('points').trim().split(/\s+/).length === 49).map((p) => { const b = p.getBBox(); return [Math.round(b.width * 100) / 100, Math.round(b.height * 100) / 100]; }));
  const words = await page.evaluate(() => [...document.querySelectorAll('[data-sh-dialog] svg text')].map((t) => t.textContent));
  await shot('3a-sheet');
  ok(sizes.length === 2 && Math.abs(sizes[0][0] - sizes[1][0]) < 0.02 && sizes[0][0] > 0, 'the symbol is the same size in both views', sizes);
  ok(words.filter((w) => w === 'N').length >= 2, 'its letter is on the sheet in both', words.filter((w) => w.length < 4));
  const sheetPdf = await download(() => page.click('[data-sh-pdf]'));
  ok(sheetPdf.text.startsWith('%PDF'), 'the sheet PDF downloads', sheetPdf.name);
  await page.click('[data-sh-dialog] button[value="cancel"]').catch(() => page.keyboard.press('Escape')); await settled();

  console.log('== 4. save, reopen, DXF');
  const saved = await download(() => page.click('[data-save]'));
  ok(/CadCraft_PlanAnno/.test(saved.text) && /CadCraft_ViewSymbols/.test(saved.text), 'the IFC holds the symbols', saved.name);
  const keep = path.join(SHOTS, 'symbols.ifc');
  fs.copyFileSync(saved.path, keep);
  const second = await ctx.newPage();
  second.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await second.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await second.setInputFiles('[data-file]', keep);
  await second.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 });
  await second.waitForSelector('[data-model-layout="plan"]', { timeout: 60000 });
  await second.click('[data-model-layout="plan"]');
  await second.waitForFunction(() => window.bimcraftPlan?.state?.data?.walls?.length, null, { timeout: 90000 });
  await second.waitForFunction(() => (window.bimcraftPlan.view.scene?.annos || []).some((a) => a.kind === 'symbol'), null, { timeout: 30000 }).catch(() => {});
  const again = await second.evaluate(() => (window.bimcraftPlan.view.scene?.annos || []).map((a) => a.kind).sort());
  await second.screenshot({ path: path.join(SHOTS, '4a-reopened.png') });
  ok(again.includes('symbol') && again.includes('mark'), 'reopened: the symbol and the head mark are drawn', again);
  await second.close();
  const dxf = await planDxf();
  const t = dxfTexts(dxf.text);
  fs.copyFileSync(dxf.path, path.join(SHOTS, 'plan.dxf'));
  ok(t.includes('N') && t.some((w) => /^D?\d+$/.test(w)) && /LWPOLYLINE/.test(dxf.text), 'plan DXF: the symbol and the tag head as lines and text', t.slice(0, 20));
  // the drawing set as one DXF: the section's symbol goes out too, beside the plan's
  await page.click('[data-res-sheetsopen]').catch(() => page.evaluate(() => document.querySelector('[data-res-sheetsopen]').click()));
  await page.waitForSelector('[data-res-shcad]', { state: 'visible', timeout: 90000 });
  await page.click('[data-res-shcad]');
  await page.waitForSelector('dialog[open] [data-cad-format]', { timeout: 30000 });
  await page.selectOption('dialog[open] [data-cad-format]', 'dxf');
  const setDxf = await download(() => page.evaluate(() => { const dlg = document.querySelector('[data-cad-format]').closest('dialog'); (dlg.querySelector('[data-cad-ok]') || dlg.querySelector('.btn-plot')).click(); }));
  fs.copyFileSync(setDxf.path, path.join(SHOTS, 'set.dxf'));
  const st = dxfTexts(setDxf.text);
  ok(st.filter((w) => w === 'N').length >= 2, 'drawing set DXF: the symbol of the plan and of the section, as text and lines', st.filter((w) => w.length < 4).slice(0, 30));
  const real = problems.filter((m) => !/status of 429/.test(m));
  ok(real.length === 0, 'no console errors', real.slice(0, 5));
} catch (e) { fail++; console.log('  FAIL ' + e.message.slice(0, 900)); console.log(problems.slice(0, 8)); await shot('zz-error').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

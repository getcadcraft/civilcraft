#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hand-lines.mjs — MW.69 hand-drawn line styles in /lab/bimcraft, headless, real clicks.
 *   node tools/bimcraft-test/browser-hand-lines.mjs [--shots <dir>]
 * Steps: Pens › Line style on a plan (walls, doors drawn uneven; Ruled again exactly as before), no change on redraw / pan / zoom,
 * the model's own values (walls, snap) untouched, the style kept in the file and carried by Duplicate; redraw time before and after.
 */
/**
 * browser-views09.mjs — BimCraft 0.9 D8.12 (working style, A–D) and SU.1123 in the lab, headless, real clicks (session `bim-views-09`).
 *   node tools/bimcraft-test/browser-views09.mjs [--shots <dir>] [--only w,a,b,c,d,s,t]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session bimviews09). Fails on any console error.
 *   w   Settings › BimCraft › Working style: presets, one default changed on its own (Custom)
 *   a   Duplicate a plan as an own copy and as a linked one from the project browser; the copy's own view range; Up; Delete
 *   b   Pens: every category in For, Apply keeps them in the IFC, Keep these in the file (the old browser store), Print through a pen
 *       table and the plan Print in monochrome
 *   c   Report as in Properties: search, class, type, Apply; saved as the reported class
 *   d   Save as template, then New building › Start from the template
 *   s   SU.1123: sheet formats and title blocks in the sheet editor, rename a family from the browser, edit in the south elevation
 *   t   D8.14-17: portrait sheets, a typed scale, move a view (typed place, arrow keys), an SVG title block imported or drawn
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const oi = process.argv.indexOf('--only');
const ONLY = oi > 0 ? process.argv[oi + 1].split(',') : null;
const want = (k) => !ONLY || ONLY.includes(k);

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

import { launch, labCookie } from '../gpu-remote/browser.mjs';   // here (SwiftShader) or on the workstation (run.sh --lab)
const adminPhp = path.join(REPO, 'tools/cadcraft-test/admin.php');
const browser = await launch({ webgl: true });
const problems = [];
let limited = 0;
let ctx = null, page = null;
async function fresh() {
  if (ctx) await ctx.close();
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch (e) { /* private window */ } });   // tests-10: the side panel folds to one open section (shell, 2026-11-09); a page test clicks any section, so folding is off
  await ctx.addCookies(labCookie());
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) { console.log('  (http ' + r.status() + ' ' + r.url() + ')'); if (r.status() === 429 && /\/api\/v1\/hardware/.test(r.url())) limited++; } });   // the hardware note is rate-limited when tests run back to back
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message + (process.env.V09_DEBUG ? ' @ ' + String(e.stack || '').split('\n').slice(1, 9).map((l) => l.replace(/https:\/\/getcadcraft.com\/assets\/apps\/bimcraft\/dev\//, '').trim()).join(' | ') : '')));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.workstyle'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
}
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
async function newBuilding(name, n = 2, h = 3000) {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', name);
  if (await page.isVisible('[data-new-levels]')) { await page.fill('[data-new-levels]', String(n)); await page.fill('[data-new-height]', h + ' mm'); }
  await page.click('[data-new-ok]');
  await waitStatus(/^New building /);
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await settled();
}
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
// a click on the plan at a plan point; through the plan's own click handler, since the Draw bar can sit over a fitted empty plan's origin
const planClick = async (x, y) => { await page.evaluate(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); };
const room = async (x0, y0, x1, y1) => {
  for (let tryN = 0; tryN < 2; tryN++) {
    const n0 = await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0);
    await page.mouse.move(5, 5); await page.waitForTimeout(400);   // the status line fades before the first click
    // the room in the middle of the plan's canvas (dev's floating Draw bar can leave a fitted empty plan's origin under it)
    await page.evaluate(([x0, y0, x1, y1]) => { const st = document.querySelector('.bc-stage'); if (st) st.scrollTop = 0; const pv = window.bimcraftPlan.view; const r = pv.canvas.getBoundingClientRect(); pv.scale = Math.min(r.width / (x1 - x0), r.height / 2 / (y1 - y0)) * 0.7; pv.cx = (x0 + x1) / 2; pv.cy = (y0 + y1) / 2 - r.height * 0.15 / pv.scale; pv.render(); }, [x0, y0, x1, y1]);
    await tool('wall'); await planClick(x0, y0); await planClick(x1, y0); await planClick(x1, y1); await planClick(x0, y1); await planClick(x0, y0); await page.keyboard.press('Escape'); await settled();
    // a plan click can land on the Materials button of the Draw bar (the bar overlaps the fitted empty plan): close what it opened
    await page.evaluate(() => document.querySelectorAll('dialog[data-material-library][open]').forEach((d) => d.close()));
    if ((await page.evaluate(() => window.bimcraftPlan.state.data?.walls.length || 0)) > n0) return;
    if (process.env.V09_DEBUG) { const [px, py] = await at(x0, y0); console.log('    (room: no wall', px, py, await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? e.tagName + '.' + e.className + ' ' + (e.getAttribute('data-status') !== null) : null; }, [px, py]), JSON.stringify(await page.evaluate(() => ({ tool: window.bimcraftPlan.state.tool, on: window.bimcraftPlan.state.on, st: document.querySelector('[data-status]')?.textContent }))), ')'); await shot(page, 'room-' + tryN); }
  }
};
const download = async (sel) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(sel)]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };
/** A Draw tool inside its menu (the Build menu is a <details>), as a person opens the menu and picks it. */
const tool = async (name) => { await page.evaluate((n) => { const b = document.querySelector(`[data-mtool="${n}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); b.closest('details')?.removeAttribute('open'); }, name); };
const levels = () => page.evaluate(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
/** A module of the build, read in the page (ops are plain functions of the editor). */
const M = (name) => `/assets/apps/bimcraft/dev/${name}`;
const inPage = (fn, arg) => page.evaluate(fn, arg);

try {
  await fresh();
  await newBuilding('Hand test');
  await room(0, 0, 8000, 5000);
  await tool('door'); await planClick(4000, 0); await page.keyboard.press('Escape'); await settled();
  const L = await levels();
  const grab = () => page.evaluate(() => { const c = window.bimcraftPlan.view.canvas; return c.toDataURL(); });
  const timeDraw = (n = 10) => page.evaluate((n) => { const v = window.bimcraftPlan.view; const t0 = performance.now(); for (let i = 0; i < n; i++) v.draw(); return (performance.now() - t0) / n; }, n);
  const vs = await inPage(() => { const v = window.bimcraftPlan.view; return [v.cx, v.cy, v.scale]; });
  const restore = () => inPage((a) => { const v = window.bimcraftPlan.view; [v.cx, v.cy, v.scale] = a; v.draw(); }, vs);
  const ruled = await grab(), tRuled = await timeDraw();
  const walls0 = await inPage(() => JSON.stringify(window.bimcraftPlan.view.scene.walls.map((w) => w.poly)));
  await shot(page, 'h-00-ruled');
  await tool('pens');
  await page.waitForSelector('[data-pen-hand]');
  ok((await page.$$eval('[data-pen-hand] option', (o) => o.filter((x) => !x.hidden).map((x) => x.textContent))).join() === 'Ruled,Steady hand,Loose,Pencil,Ink', 'Pens › Line style lists Ruled and the four hands');
  const shots = {};
  for (const h of ['steady', 'loose', 'pencil', 'ink']) {
    await page.selectOption('[data-pen-hand]', h);
    await settled();
    shots[h] = await grab();
    await shot(page, 'h-01-' + h);
  }
  ok(ruled !== shots.steady && shots.steady !== shots.loose && shots.loose !== shots.pencil && shots.pencil !== shots.ink && shots.steady !== shots.ink, 'Steady hand, Loose, Pencil, Ink each draw differently from Ruled and from each other');
  await page.selectOption('[data-pen-hand]', 'steady'); await settled();
  const again = await grab();
  await inPage(() => window.bimcraftPlan.view.draw());
  ok((await grab()) === again && again === shots.steady, 'a redraw gives the same picture (no shimmer)');
  // pan and back: the picture moves, then returns to the same pixels
  await inPage(() => { const v = window.bimcraftPlan.view; window.__c = [v.cx, v.cy, v.scale]; v.cx += 1300; v.scale *= 1.5; v.draw(); v.cx = window.__c[0]; v.cy = window.__c[1]; v.scale = window.__c[2]; v.draw(); });
  ok((await grab()) === shots.steady, 'pan and zoom away and back: the same pixels');
  const tHand = await timeDraw();
  console.log('  redraw time (ms per draw, sample house): ruled ' + tRuled.toFixed(2) + ', steady hand ' + tHand.toFixed(2));
  ok(await inPage((w) => JSON.stringify(window.bimcraftPlan.view.scene.walls.map((x) => x.poly)) === w, walls0), 'the model\'s walls are the same points as with Ruled (measure and snap read these)');
  ok(await inPage(() => window.bimcraftPlan.view.scene.hand?.hand === 'steady'), 'the scene carries the view\'s hand');
  // kept in the file with the view
  const inFile = await inPage(async (u) => { const P = await import(u); const ed = window.bimcraftRes.api.ed(); const { ModelWriter } = await import(u.replace('pens.js', 'model-write.js')); return [...P.readViewHands(new ModelWriter(ed.W, ed.api, ed.mid))]; }, M('pens.js'));
  ok(inFile.length === 1 && inFile[0][0] === 'plan:' + L[0].guid && inFile[0][1].hand === 'steady', 'kept in the IFC with the view', JSON.stringify(inFile));
  // strength 0 equals ruled
  await page.fill('[data-pen-handstr]', '0'); await page.dispatchEvent('[data-pen-handstr]', 'change'); await settled();
  const s0 = await inPage(() => { const v = window.bimcraftPlan.view; return { hand: v.scene.hand || null, view: [v.cx, v.cy, v.scale, v.w, v.h2] }; });
  await restore();
  ok(!s0.hand && (await grab()) === ruled, 'Strength 0 is exactly the ruled drawing', JSON.stringify(s0) + ' was ' + JSON.stringify(vs));
  await page.fill('[data-pen-handstr]', '60'); await page.dispatchEvent('[data-pen-handstr]', 'change'); await settled();
  // duplicate carries it
  await page.click(`[data-pb-dup="plan:${L[0].guid}"]`);
  await page.waitForSelector('[data-dup-dialog][open]');
  await page.fill('[data-dup-name]', 'Hand copy');
  await page.click('[data-dup-ok]');
  await settled();
  await page.waitForSelector('[data-pb-copy]');
  const dupHand = await inPage(async (u) => { const P = await import(u); const ed = window.bimcraftRes.api.ed(); const { ModelWriter } = await import(u.replace('pens.js', 'model-write.js')); return [...P.readViewHands(new ModelWriter(ed.W, ed.api, ed.mid))].length; }, M('pens.js'));
  ok(dupHand === 2, 'Duplicate: the copy has the style too', String(dupHand));
  // back to Ruled in the first view: exactly as before
  await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled();
  await tool('pens');
  await page.selectOption('[data-pen-hand]', ''); await settled(); await restore();
  ok((await grab()) === ruled, 'Ruled again: the drawing is exactly as before (same pixels)');
  await shot(page, 'h-02-ruled-again');

  // ---- lane 2: a section, an elevation, sheets, both PDFs, callout, view template, export window ----
  const commit = (mod, fn, args) => page.evaluate(async ([u, fn, args]) => { const X = await import(u); let why = null; window.bimcraftRes.api.commit(X[fn](...args), { label: 'test', verb: 'Changed', onError: (e, w) => { why = w || String(e); } }); return why; }, [M(mod), fn, args]);
  const G = 'plan:' + L[0].guid, SEC = '1HandSectionTest000000';
  ok(!(await commit('res-sheets.js', 'placeSectionLine', [{ guid: SEC, level: L[0].guid, a: [-1000, 2500], b: [9000, 2500], look: 'left' }])), 'a section line across the room');
  await settled();
  const sheetPdf = async (name) => {
    await page.evaluate(() => window.bimcraftViews.api.openSheet(null));
    await page.waitForSelector('[data-sh-dialog][open]');
    await page.click(`[data-sh-add="plan:${L[0].guid}"]`);
    await page.click(`[data-sh-add="section:${SEC}"]`);
    // the two views side by side, at 1:50
    for (const [i, x] of [[0, 110], [1, 310]]) {
      await page.focus(`[data-sh-view="${i}"]`); await page.keyboard.press('ArrowRight');
      await page.fill('[data-sh-scale-typed]', '1:50'); await page.press('[data-sh-scale-typed]', 'Enter');
      await page.fill('[data-sh-pos="x"]', x + ' mm'); await page.press('[data-sh-pos="x"]', 'Tab');
      await page.fill('[data-sh-pos="y"]', '150 mm'); await page.press('[data-sh-pos="y"]', 'Tab');
    }
    await shot(page, name);
    const f = await download('[data-sh-pdf]');
    const svg = await page.$eval('[data-sh-stage] svg', (n) => n.outerHTML);
    await page.evaluate(() => document.querySelector('[data-sh-dialog]').close());
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, name + '.pdf'), f.bytes);
    return { pdf: f.bytes.toString('latin1'), svg };
  };
  const planPdfNow = async () => { await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled(); const f = await download('[data-model-print]'); return f.bytes.toString('latin1'); };
  const texts = (x) => (x.match(/BT .*? ET/g) || []).join('|');
  const points = (x) => (x.match(/ l\n/g) || []).length;
  const ruledSheet = await sheetPdf('h-10-sheet-ruled'), ruledPlan = await planPdfNow();
  // plan: Loose at full strength
  await tool('pens'); await page.selectOption('[data-pen-hand]', 'loose'); await settled();
  await page.fill('[data-pen-handstr]', '100'); await page.dispatchEvent('[data-pen-handstr]', 'change'); await settled();
  await page.keyboard.press('Escape');
  const handPlan = await planPdfNow();
  ok(points(handPlan) > points(ruledPlan) * 2 && texts(handPlan) === texts(ruledPlan), 'plan PDF: wavering lines, text and dimension figures as ruled', points(ruledPlan) + ' to ' + points(handPlan));
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'h-11-plan.pdf'), Buffer.from(handPlan, 'latin1'));
  // the section on screen
  await page.evaluate((k) => window.bimcraftElevEdit.open(k), 'section:' + SEC);
  await page.waitForSelector('[data-ev-hand]');
  const evRuled = await page.$eval('[data-ev-svg]', (n) => n.innerHTML);
  ok((await page.$$('[data-ev-handln]')).length === 0, 'section view: ruled to start');
  await shot(page, 'h-12-section-ruled');
  await page.selectOption('[data-ev-hand]', 'loose'); await settled();
  await page.fill('[data-ev-handstr]', '100'); await page.dispatchEvent('[data-ev-handstr]', 'change'); await settled();
  await page.waitForSelector('[data-ev-handln]', { state: 'attached' });
  await shot(page, 'h-13-section-loose');
  ok((await page.$eval('[data-ev-handln]', (n) => n.getAttribute('d').split('L').length)) > 50, 'section view: Loose draws uneven paths');
  await page.click('[data-ev-close]');
  const handSheet = await sheetPdf('h-14-sheet-loose');
  ok(points(handSheet.pdf) > points(ruledSheet.pdf) * 2 && texts(handSheet.pdf) === texts(ruledSheet.pdf), 'sheet PDF with the plan and the section: wavering lines, every text where it was', points(ruledSheet.pdf) + ' to ' + points(handSheet.pdf));
  ok((handSheet.svg.match(/<polyline/g) || []).length > 0 && handSheet.svg !== ruledSheet.svg, 'the sheet\'s on-screen drawing (SVG) shows it too');
  // the section Ruled again, then Pencil
  await page.evaluate((k) => window.bimcraftElevEdit.open(k), 'section:' + SEC);
  await page.selectOption('[data-ev-hand]', ''); await settled();
  ok((await page.$eval('[data-ev-svg]', (n) => n.innerHTML)) === evRuled, 'section view Ruled again: the same drawing as before');
  await page.selectOption('[data-ev-hand]', 'pencil'); await settled();
  await shot(page, 'h-15-section-pencil');
  await page.click('[data-ev-close]');
  // an elevation
  await page.evaluate(() => window.bimcraftElevEdit.open('elevation:south'));
  await page.selectOption('[data-ev-hand]', 'pencil'); await settled();
  await page.waitForSelector('[data-ev-handln]', { state: 'attached' });
  ok((await page.$$('[data-ev-handln]')).length >= 2, 'elevation view: Pencil, two passes');
  await shot(page, 'h-16-elevation-pencil');
  await page.click('[data-ev-close]');
  // a duplicated elevation keeps the style on its sheet drawing
  ok(!(await commit('view-copies.js', 'duplicateView', [{ of: 'elevation:south', mode: 'own', name: 'South copy' }])), 'duplicate the South elevation');
  await settled();
  const copied = await inPage(() => (window.bimcraftRes.api.ask('sheetInput').elevations || []).filter((e) => e.ref === 'south' || e.title === 'South copy').map((e) => e.view.hand?.hand || ''));
  ok(copied.join() === 'pencil,pencil', 'the copy has the elevation\'s Pencil', copied.join());
  // measuring and snapping in the hand-drawn plan give the model's own points
  await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled();
  const snapAtCorner = async () => { await tool('wall'); await page.evaluate(() => window.bimcraftPlan.move([40, 30])); const p = await page.evaluate(() => { const s = window.bimcraftPlan.state; return JSON.stringify(s.last?.snap?.p || null); }); await page.keyboard.press('Escape'); return p; };
  const snapHand = await snapAtCorner();
  ok(await inPage(() => window.bimcraftPlan.view.scene.hand?.hand === 'loose'), 'the plan is by hand while snapping');
  await tool('pens'); await page.selectOption('[data-pen-hand]', ''); await settled(); await page.keyboard.press('Escape');
  const snapRuled = await snapAtCorner();
  ok(snapHand === snapRuled && snapHand !== 'null', 'the snapped point near a corner is the same by hand and ruled', snapHand + ' / ' + snapRuled);
  console.log('  snapped: ' + snapHand.slice(0, 120));
  // the same sheet, everything ruled again, is the PDF of before
  await page.evaluate((k) => window.bimcraftElevEdit.open(k), 'section:' + SEC);
  await page.selectOption('[data-ev-hand]', ''); await settled(); await page.click('[data-ev-close]');
  await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled();
  const back = await sheetPdf('h-17-sheet-ruled-again');
  ok(back.pdf === ruledSheet.pdf, 'the same sheet with Ruled is byte for byte the PDF of before', back.pdf.length + ' / ' + ruledSheet.pdf.length);
  // callout: follows its parent, can be ruled of its own
  await tool('pens'); await page.selectOption('[data-pen-hand]', 'ink'); await settled(); await page.keyboard.press('Escape');
  ok(!(await commit('views-model.js', 'saveCallout', [{ name: 'Corner', parent: G, crop: [-500, -500, 3000, 3000], scale: 20 }])), 'a callout of the plan');
  await settled();
  await page.click('[data-pb-callout]'); await settled(); await tool('pens');
  const co = () => page.evaluate(() => ({ drawn: window.bimcraftPlan.view.scene.hand?.hand || '', value: document.querySelector('[data-pen-hand]').value, first: document.querySelector('[data-pen-hand]').options[0].textContent }));
  let c = await co();
  ok(c.drawn === 'ink' && c.value === '' && c.first === 'As the parent view', 'the callout follows the parent\'s Ink', JSON.stringify(c));
  await page.selectOption('[data-pen-hand]', 'ruled'); await settled(); c = await co();
  ok(c.drawn === '' && c.value === 'ruled', 'the callout set Ruled stays ruled', JSON.stringify(c));
  await page.selectOption('[data-pen-hand]', ''); await settled(); c = await co();
  ok(c.drawn === 'ink', 'As the parent view again: Ink', JSON.stringify(c));
  await page.keyboard.press('Escape');
  await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled();
  // view template
  await page.click('[data-pb-newtpl]'); await page.waitForSelector('[data-vt-dialog][open]');
  await page.fill('[data-vt-name]', 'Sketch set'); await page.selectOption('[data-vt-hand]', 'steady'); await page.click('[data-vt-ok]'); await settled();
  ok(!(await commit('views-model.js', 'setPlanView', [L[0].guid, { template: 'Sketch set' }])), 'the plan takes the template');
  await settled(); await tool('pens');
  const tp = () => page.evaluate(() => ({ drawn: window.bimcraftPlan.view.scene.hand?.hand || '', off: document.querySelector('[data-pen-hand]').disabled, note: document.querySelector('[data-pen-handnote]').textContent }));
  let q = await tp();
  ok(q.drawn === 'steady' && q.off && /Sketch set/.test(q.note), 'the template\'s Steady hand wins over the view\'s Ink, and the Pens row says so', JSON.stringify(q));
  await shot(page, 'h-18-template');
  await page.keyboard.press('Escape');
  await page.click('[data-pb-tpl="Sketch set"]'); await page.waitForSelector('[data-vt-dialog][open]');
  await page.click('[data-vt-delete]'); await settled(); await tool('pens'); q = await tp();
  ok(q.drawn === 'steady' && !q.off, 'template deleted: the plan keeps its style as its own', JSON.stringify(q));
  await page.keyboard.press('Escape');
  // MW.1143 goal 1: a room's four elevations on a sheet waver like the plan, and are ruled again when the plan is
  {
    const sg = await page.evaluate(() => window.bimcraftPlan.state.data.derived.spaces[0]?.guid);
    ok(!!sg, 'MW.1143: the room has a space to draw elevations of');
    await page.click(`[data-pb-plan="${L[0].guid}"]`); await settled();
    const setPlanHand = async (h) => { await tool('pens'); await page.selectOption('[data-pen-hand]', h); await settled(); if (h) { await page.fill('[data-pen-handstr]', '100'); await page.dispatchEvent('[data-pen-handstr]', 'change'); await settled(); } await page.keyboard.press('Escape'); };
    const roomSheet = async (name) => {
      await page.evaluate(() => window.bimcraftViews.api.openSheet(null));
      await page.waitForSelector('[data-sh-dialog][open]');
      let i = 0;
      for (const side of ['north', 'east', 'south', 'west']) {
        await page.click(`[data-sh-add="interior:${sg}:${side}"]`);
        await page.focus(`[data-sh-view="${i}"]`); await page.keyboard.press('ArrowRight');
        await page.fill('[data-sh-scale-typed]', '1:50'); await page.press('[data-sh-scale-typed]', 'Enter');
        await page.fill('[data-sh-pos="x"]', (60 + (i % 2) * 190) + ' mm'); await page.press('[data-sh-pos="x"]', 'Tab');
        await page.fill('[data-sh-pos="y"]', (70 + Math.floor(i / 2) * 110) + ' mm'); await page.press('[data-sh-pos="y"]', 'Tab');
        i++;
      }
      await shot(page, name);
      const f = await download('[data-sh-pdf]');
      const svg = await page.$eval('[data-sh-stage] svg', (n) => n.outerHTML);
      await page.evaluate(() => document.querySelector('[data-sh-dialog]').close());
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, name + '.pdf'), f.bytes);
      return { pdf: f.bytes.toString('latin1'), svg };
    };
    await setPlanHand('');
    const ruledRoom = await roomSheet('h-20-room-ruled');
    await setPlanHand('loose');
    const looseRoom = await roomSheet('h-21-room-loose');
    const polys = (svg) => [...svg.matchAll(/<polyline[^>]*points="([^"]+)"/g)].map((m) => m[1].trim().split(/\s+/).map((q) => q.split(',').map(Number)));
    const wav = polys(looseRoom.svg).filter((p) => p.length >= 8);
    const lens = wav.map((p) => Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1]) || 1);
    const devs = await page.evaluate(async ([u, lens]) => { const X = await import(u); return lens.map((l) => X.maxDev('loose', 1, l)); }, [M('hand-lines.js'), lens]);
    let bent = 0, worst = 0;
    for (const [wi, p] of wav.entries()) {
      const [x0, y0] = p[0], [x1, y1] = p[p.length - 1], Ln = Math.hypot(x1 - x0, y1 - y0) || 1;
      const dv = Math.max(...p.map(([x, y]) => Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / Ln));
      if (dv > 0.01) bent++;
      worst = Math.max(worst, dv / (2 * (devs[wi] || 1)));   // from the chord, which itself is off the true line by at most maxDev
    }
    ok(wav.length >= 8 && bent >= wav.length * 0.9 && worst <= 1.05, 'room elevations on the sheet: points of a line are not on one straight line, within maxDev (' + wav.length + ' strokes, worst ' + worst.toFixed(2) + ')');
    ok(looseRoom.svg !== ruledRoom.svg && looseRoom.pdf.length > ruledRoom.pdf.length * 1.3, 'room elevations: the sheet PDF has more points than the ruled one', ruledRoom.pdf.length + ' to ' + looseRoom.pdf.length);
    await setPlanHand('');
    const backRoom = await roomSheet('h-22-room-ruled-again');
    ok(backRoom.pdf === ruledRoom.pdf && backRoom.svg === ruledRoom.svg, 'plan set back to Ruled: the room elevations sheet is what it was (byte for byte)');
    await setPlanHand('steady');   // the style the plan had before this block (the export window's note below needs a hand-drawn view)
  }
  // the export window
  await page.click('[data-model-cad]'); await page.waitForSelector('[data-cad-note]');
  const note = await page.textContent('[data-cad-note]');
  ok(/written ruled/.test(note), 'DWG / DXF window says lines are written ruled', note);
  await page.click('[data-cad-cancel]');

  const real = problems.filter((p) => !/favicon|ERR_ABORTED/.test(p) && !(/status of 429/.test(p) && limited-- > 0));
  ok(!real.length, 'no console errors', real.slice(0, 5).join(' | '));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  if (problems.length) console.log('  console: ' + problems.slice(0, 5).join(' | '));
  await shot(page, 'zz-error').catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

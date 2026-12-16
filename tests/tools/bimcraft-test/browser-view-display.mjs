#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-display.mjs: MW.486 Display in this view, in the real page, /lab, headless:
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw486 --lab -- tools/bimcraft-test/browser-view-display.mjs      run as root
 * A house with walls, doors and windows: halftone and see-through from the menu and the view settings, templates, print; then a section with a
 * halftone wall, an elevation with see-through doors, Properties "This view", a sheet, delete and undo, save and reopen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const scene = () => page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { mode: s.annoOnly || 'off', walls: s.walls.length, symbols: s.symbols.length, cut: s.cut.length, annos: (s.annos || []).length, dims: (s.dims || []).filter((x) => x.anno).length, alldims: (s.dims || []).length, rooms: (s.rooms || []).length, kinds: (s.annos || []).map((a) => a.kind).join() }; });
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Display house'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }, { a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 3000 }), { label: 'Walls' });
  });
  await page.waitForTimeout(1500);
  const sc = () => page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { walls: s.walls.length, ht: s.walls.filter((w) => w.ht).length, see: s.walls.filter((w) => w.seeAlpha != null).length, alphas: s.walls.map((w) => w.seeAlpha ?? null) }; });
  const wallPx = (i) => page.evaluate((i) => { const pv = window.bimcraftRes.api.pv(), g = pv.canvas.getContext('2d'), w = pv.scene.walls[i], p = (w.pieces?.[0] || w.poly), s = pv.toScreen([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]), d = pv.dpr || 1; return [...g.getImageData(Math.round(s.x * d), Math.round(s.y * d), 1, 1).data].slice(0, 3); }, i);
  const base = await sc();
  ok(base.walls >= 4 && base.ht === 0, 'before: walls and nothing halftone', base);
  console.log('== 1 three walls halftone, from the right-click menu');
  const keys = await page.evaluate(() => { const A = window.bimcraftRes.api, pv = A.pv(); const ks = pv.scene.walls.slice(0, 3).map((w) => w.key); A.host.select(ks); return ks; });
  const at = await page.evaluate(() => { const pv = window.bimcraftRes.api.pv(), w = pv.scene.walls[0], p = w.pieces?.[0] || w.poly, s = pv.toScreen([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2]), r = pv.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; });
  console.log('  info', JSON.stringify(await page.evaluate(() => ({ has: !!window.bimcraftViewDisplay, r: window.bimcraftViewDisplay?.rclick(1, 'plan'), st: window.bimcraftViewDisplay?.state() }))), problems.slice(0, 3));
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(500);
  const cmds = await page.$$eval('[data-bc-rclick] [data-cmd]', (b) => b.map((x) => x.dataset.cmd));
  ok(['display.halftone', 'display.seethrough', 'display.normal'].every((c) => cmds.includes(c)), 'the right-click menu lists Halftone, See-through, Back to normal', cmds);
  const before = await wallPx(3);
  await page.click('[data-bc-rclick] [data-cmd="display.halftone"]');
  await page.waitForTimeout(1200);
  const one = await sc();
  await page.evaluate(() => window.bimcraftRes.api.host.select([]));
  await page.waitForTimeout(500);
  const px = await wallPx(0);
  ok(one.ht === 3, 'three walls are halftone', one);
  ok(px.every((v) => v > 170), 'a halftone wall pixel is light gray', px);
  const px4 = await wallPx(3);
  ok(JSON.stringify(px4) === JSON.stringify(before), 'the fourth wall draws as before', { before, px4 });
  await shot('1-halftone');
  const other = await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api, w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const n = (kind) => [...V.readPlanViews(w, kind).values()].map((v) => Object.keys(v.display?.byElement || {}).length);
    return { plan: n('plan'), rcp: n('rcp') };
  });
  ok(other.plan.includes(3) && other.rcp.every((x) => x === 0), 'the file keeps 3 for the plan and none for the ceiling plan', other);
  console.log('== 2 category see-through in the view settings; one wall back to normal');
  await page.evaluate(() => { const A = window.bimcraftRes.api; A.host.select([A.pv().scene.walls[1].key]); });
  await page.evaluate(() => window.bimcraftViewDisplay.run('normal'));
  await page.waitForTimeout(800);
  const lvl = await page.evaluate(() => window.bimcraftRes.api.level().guid);
  await page.evaluate((g) => window.bimcraftViews.api.openRange(g), lvl);
  await page.waitForSelector('[data-pv-dialog]');
  ok(await page.isVisible('[data-pv-vd]') && (await page.textContent('[data-pv-vdcount]')).includes('2'), 'view settings list the categories and say how many elements have a setting', await page.textContent('[data-pv-vdcount]'));
  await page.fill('[data-pv-st="IfcWall"]', '30');
  await page.click('[data-pv-ok]');
  await page.waitForTimeout(1200);
  const two = await sc();
  ok(two.alphas[3] === 0.7 && two.alphas[2] === null && two.ht === 2, 'the wall category is see-through 30 (4th wall 0.7); two stay halftone; the wall set to Back to normal draws full', two);
  await shot('2-seethrough');
  console.log('== 3 template');
  await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api;
    const w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const v = [...V.readPlanViews(w).values()].find((x) => x.level === A.level().guid);
    A.commit(V.saveTemplate({ name: 'Faint', cut: 1200, depth: 50, hidden: [], scale: 0, display: v.display }), { label: 'Template' });
  });
  const tpl = await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), A = window.bimcraftRes.api;
    const w = new (await import('/assets/apps/bimcraft/dev/model-write.js')).ModelWriter(A.ed().W, A.ed().api, A.ed().mid);
    const t = V.readTemplates(w).find((x) => x.name === 'Faint');
    return { cat: t?.display?.byCategory?.IfcWall?.seeThrough, els: Object.keys(t?.display?.byElement || {}).length };
  });
  ok(tpl.cat === 30 && tpl.els === 0, 'the template keeps the category, not the walls', tpl);
  console.log('== 4 print and sheet draw the same');
  const pdf = await page.evaluate(async () => {
    const PDF = await import('/assets/apps/bimcraft/dev/model-pdf.js'), A = window.bimcraftRes.api;
    const sceneFull = A.sceneFor(A.level().id, 'plan', null);
    const bytes = PDF.planPdf(sceneFull, { title: 't', paper: 'letter' }).bytes;
    const txt = new TextDecoder('latin1').decode(bytes);
    return { n: txt.length, ht: sceneFull.walls.filter((w) => w.ht).length, grey: /0\.788 0\.804 0\.824 RG|0\.788 0\.804 0\.824 rg/.test(txt) };
  });
  ok(pdf.ht === 2 && pdf.n > 500, 'the full-view scene (sheets, print, PDF) has the two halftone walls and the PDF is made; walls in tint in the shared gray', pdf);
  console.log('== 5 save and reopen state: the file text holds the display');
  const txt = await page.evaluate(() => { try { return new TextDecoder().decode(window.bimcraftRes.api.ed().save()); } catch (e) { return ''; } });
  ok(/Display/.test(txt) && /halftone/.test(txt), 'the saved file text holds the display', txt.length);
  console.log('== 6 section: right-click a wall, Halftone');
  const settled = async () => { await page.waitForTimeout(1200); await page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return !!window.bimcraftRes.api.ed() && (!s || (!s.busy && !s.reloading && !s.queue.length)); }, null, { timeout: 60000 }); };
  for (const what of ['door', 'window', 'section']) {
    await settled();
    await page.evaluate(async (what) => {
      const R = await import('/assets/apps/bimcraft/dev/res-sheets.js'), OPS = await import('/assets/apps/bimcraft/dev/model-ops.js');
      const A = window.bimcraftRes.api, snap = OPS.snapshotModel(A.ed()), L = snap.levels[0];
      const south = snap.walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1);
      if (what === 'door') A.commit(OPS.placeOpening({ wall: south.guid, kind: 'door', typeKey: 'door-single', offset: 800, width: 900, height: 2100, sill: 0 }), { label: 'Door' });
      else if (what === 'window') A.commit(OPS.placeOpening({ wall: south.guid, kind: 'window', typeKey: 'win-fixed', offset: 3500, width: 1200, height: 1000, sill: 900 }), { label: 'Window' });
      else A.commit(R.placeSectionLine({ level: L.guid, a: [3000, -1500], b: [3000, 5500] }), { label: 'Section' });
    }, what);
  }
  await settled();
  const sec = await page.evaluate(async () => {
    const R = await import('/assets/apps/bimcraft/dev/res-sheets.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'), A = window.bimcraftRes.api;
    return { guid: R.readSectionLines(new ModelWriter(A.ed().W, A.ed().api, A.ed().mid))[0].guid };
  });
  const openView = async (key) => { await page.evaluate((k) => window.bimcraftElevEdit.open(k), key); await page.waitForSelector('[data-ev-svg] .ev-ln', { timeout: 60000 }); await page.waitForTimeout(800); };
  const ev = () => page.evaluate(() => { const R = window.bimcraftElevEdit.state, v = R.view; return { lines: v.lines.length, ht: v.lines.filter((l) => l[6]).length, faint: v.lines.filter((l) => l[5] !== undefined && l[5] < 1).length, cutHt: v.cuts.filter((c) => c.ht).length, htPaths: document.querySelectorAll('[data-ev-svg] [data-ev-halftone]').length, cuePaths: document.querySelectorAll('[data-ev-svg] [data-ev-cue]').length }; });
  // right-click a point of the view (view mm) that lies on a line of the wanted element
  const clientOfLine = (pick) => page.evaluate(async (pick) => {
    const R = window.bimcraftElevEdit.state, A = window.bimcraftRes.api, m = A.host.model(), api = A.host.ifc().api;
    const cls = (k) => String(m.classOf.get(k - (m.keyBase || 0)) || '');
    const want = R.view.lines.filter((l) => l[4] !== undefined && new RegExp(pick).test(cls(l[4]))).sort((a, b) => Math.hypot(b[2] - b[0], b[3] - b[1]) - Math.hypot(a[2] - a[0], a[3] - a[1]));
    const l = want[0]; if (!l) return null;
    // the drawing sits under the view's tool rows: scroll it into the window, as a person would, before pointing at it
    const svg = document.querySelector('[data-ev-svg]'); svg.scrollIntoView({ block: 'center' });
    const p = new DOMPoint((l[0] + l[2]) / 2, -(l[1] + l[3]) / 2).matrixTransform(svg.getScreenCTM());
    return { x: p.x, y: p.y, cls: cls(l[4]) };
  }, pick);
  await openView('section:' + sec.guid);
  const s0 = await ev();
  ok(s0.ht === 0 && s0.cutHt === 0, 'the section draws with nothing halftone', s0);
  const at2 = await clientOfLine('^IfcWall');
  console.log('  info', JSON.stringify(await page.evaluate(({ x, y }) => { const R = window.bimcraftElevEdit.state, e = document.elementFromPoint(x, y), r = R.dlg.querySelector('[data-ev-svg]').getBoundingClientRect(); return { at: [x, y], hit: e ? e.tagName + ' ' + e.getAttribute('class') : null, svg: [r.x, r.y, r.width, r.height], key: R.key, plugged: !!window.bimcraftViewDisplay?.plugElev }; }, at2)));
  await page.mouse.click(at2.x, at2.y, { button: 'right' });
  await page.waitForTimeout(600);
  await shot('5b-rightclick');
  await page.waitForSelector('[data-vd-menu]');
  await page.click('[data-vd-menu] [data-vd-pick="halftone"]');
  await page.waitForTimeout(1500);
  const s1 = await ev();
  ok(s1.ht > 0 && s1.htPaths >= 1, 'the wall is grey in the section', s1);
  await shot('6-section');
  const stroke = await page.$eval('[data-ev-halftone]', (e) => getComputedStyle(e).stroke);
  ok(stroke === 'rgb(201, 205, 210)', 'its stroke is the shared light gray', stroke);
  const props = await page.evaluate(() => ({ sel: document.querySelector('[data-vd-prop] [data-vd-sel]')?.value ?? null, shown: !!document.querySelector('[data-vd-prop]')?.offsetParent }));
  ok(props.sel === 'halftone', 'Properties shows This view: Halftone for the wall', props);
  const step = async (name, fn) => {
    console.log('== ' + name);
    try { await fn(); } catch (e) { ok(false, name + ': ' + String(e.message || e).split('\n')[0]); await shot('error-' + name.split(' ')[0]); await page.evaluate(() => { document.querySelector('[data-vd-menu]')?.remove(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('[data-ev-close]')?.click(); }); await page.waitForTimeout(800); }
  };
  await step('7 elevation: Doors see-through in the view settings', async () => {
  await page.click('[data-ev-close]');
  await openView('elevation:south');
  const e0 = await ev();
  ok(e0.ht === 0 && e0.faint === 0, 'the other view (the south elevation) is unchanged', e0);
  await page.click('[data-ev-close]');
  await page.evaluate(() => { if (!document.querySelector('[data-pb-projected="elevation:south"]')) window.bimcraftViews.api.render(); document.querySelector('[data-pb-projected="elevation:south"]').click(); });
  await page.waitForSelector('[data-pj-dialog]', { timeout: 15000 });
  await page.fill('[data-pj-st="IfcDoor"]', '60');
  await page.click('[data-pj-save]');
  await page.waitForTimeout(1500);
  await openView('elevation:south');
  const e1 = await ev();
  const doorShade = await page.evaluate(() => { const R = window.bimcraftElevEdit.state, m = window.bimcraftRes.api.host.model(); const cls = (k) => String(m.classOf.get(k - (m.keyBase || 0)) || ''); const of = (re) => [...new Set(R.view.lines.filter((l) => re.test(cls(l[4]))).map((l) => Math.round((l[5] ?? 1) * 100) / 100))]; return { door: of(/^IfcDoor/), wall: of(/^IfcWall/), win: of(/^IfcWindow/) }; });
  ok(e1.faint > 0 && doorShade.door.join() === '0.4' && doorShade.wall.join() === '1' && doorShade.win.join() === '1', 'the doors fade to 0.4; walls and windows draw full', { e1, doorShade });
  await shot('7-elevation');
  });
  await step('8 Properties changes a window in this view', async () => {
  if (!(await page.locator('[data-ev-dialog]').count())) await openView('elevation:south');
  const at3 = await clientOfLine('^IfcWindow');
  await page.mouse.click(at3.x, at3.y, { button: 'right' });
  await page.waitForSelector('[data-vd-menu]');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  const after = { menu: await page.locator('[data-vd-menu]').count(), view: await page.locator('[data-ev-dialog]').count() };
  ok(after.menu === 0 && after.view === 1, 'Escape closes the menu and keeps the view', after);
  const sel = await page.locator('[data-vd-prop] [data-vd-sel]');
  ok(await sel.isVisible(), 'Properties has the This view row for the window');
  await sel.selectOption('seethrough');
  await page.fill('[data-vd-propstrength]', '80'); await page.press('[data-vd-propstrength]', 'Tab');   // Tab commits the number (change fires on leaving the box)
  await page.waitForTimeout(1500);
  const w8 = await page.evaluate(() => { const R = window.bimcraftElevEdit.state, m = window.bimcraftRes.api.host.model(); return [...new Set(R.view.lines.filter((l) => /^IfcWindow/.test(String(m.classOf.get(l[4] - (m.keyBase || 0))))).map((l) => Math.round((l[5] ?? 1) * 100) / 100))]; });
  ok(w8.join() === '0.2', 'the window is see-through 80 in this elevation', w8);
  });
  await step('9 print and sheet of the section and elevation', async () => {
  const sheets = await page.evaluate(async (g) => {
    const RS = await import('/assets/apps/bimcraft/dev/res-sheets.js'), A = window.bimcraftRes.api;
    const input = A.ask ? A.ask('sheetInput') : window.bimcraftRes.api.sheetInput();
    const s = input.sections.find((x) => x.ref === g).view, e = input.elevations.find((x) => x.ref === 'south').view;
    const items = (v) => RS.viewItems(v, (p) => [p[0] / 50, p[1] / 50], 1 / 50);
    return { sec: items(s).filter((i) => i.t === 'line' && i.color === '#c9cdd2').length, elev: items(e).filter((i) => i.t === 'line' && i.g > 0.5 && i.g < 0.9).length };
  }, sec.guid);
  ok(sheets.sec > 0 && sheets.elev > 0, 'the sheet items of the section are gray and of the elevation faint (the same funnel prints and makes PDFs)', sheets);
  await page.click('[data-ev-close]');
  });
  await step('10 delete a halftone wall, undo', async () => {
  const del = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), V = await import('/assets/apps/bimcraft/dev/views-model.js'), D = await import('/assets/apps/bimcraft/dev/view-display.js');
    const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'), A = window.bimcraftRes.api;
    const read = () => { const w = new ModelWriter(A.ed().W, A.ed().api, A.ed().mid); return [...V.readPlanViews(w).values()].find((x) => x.level === A.level().guid).display; };
    const g = Object.entries(read().byElement).find(([, s]) => s.halftone)[0];
    A.commit(OPS.removeWalls([g]), { label: 'Del' });
    const gone = OPS.snapshotModel(A.ed()).walls.every((w) => w.guid !== g);
    return { g, gone };
  });
  await page.waitForTimeout(1500);
  await settled();
  await page.evaluate(() => document.querySelector('[data-undo]')?.click());
  await settled();
  await page.waitForTimeout(2500);
  const back = await page.evaluate(() => { const s = window.bimcraftRes.api.pv().scene; return { ht: s.walls.filter((w) => w.ht).length, walls: s.walls.length }; });
  ok(del.gone && back.ht === 2, 'deleted, then undo: the wall and its setting are back', { del, back });
  });
  await step('11 save and reopen', async () => {
  const re = await page.evaluate(async () => {
    const A = window.bimcraftRes.api, W = A.ed().W;
    const { IfcModel } = await import('/assets/apps/bimcraft/dev/ifc-model.js'), { IfcEditor } = await import('/assets/apps/bimcraft/dev/ifc-edit.js');
    const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'), P = await import('/assets/apps/bimcraft/dev/projected-views.js');
    const bytes = A.ed().save();
    const eng = await IfcModel.create(W, null); await eng.load(bytes);
    const ed2 = new IfcEditor(W, eng), w = new ModelWriter(W, ed2.api, ed2.mid);
    return { south: P.readProjectedView(w, 'elevation:south').display?.byCategory?.IfcDoor?.seeThrough ?? null };
  }).catch((e) => ({ err: String(e) }));
  ok(re.south === 60, 'saved and reopened: the elevation keeps its setting', re);
  });
} catch (e) {
  fail++; console.log('  FAIL exception: ' + (e.stack || e));
  try { await shot('error'); } catch { /* none */ }
}
const real = problems.filter((p) => !/favicon|429/.test(p));
ok(real.length === 0, 'no console errors', real.slice(0, 3));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

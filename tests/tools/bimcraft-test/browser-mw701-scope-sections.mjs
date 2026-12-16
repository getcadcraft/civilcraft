#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * browser-mw701-scope-sections.mjs — MW.701 on the real /lab/bimcraft page (a new model, walls, grids and a section drawn by hand):
 *   1 scope box "Wing A" on half the plan; a section across the building set to Crop from Wing A stops at it; box resized: it follows
 *   2 a grid set to show in Wing A stops at the box in that section and in the south elevation cropped by it
 *   3 the south elevation duplicated as dependent; the parent's scale changes the child's; its crop stays its own
 *   4 the section split into 2 dependents with a match line; placed on two sheets; PDF, DXF and DWG
 *   5 saved and opened again; an older file opens as before
 *   tools/gpu-remote/run.sh --session mw701 --lab -- tools/bimcraft-test/browser-mw701-scope-sections.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
import { fixtureIfc } from './ifc-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/shots/mw701'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + (typeof d === 'string' ? d : JSON.stringify(d)) + ')' : '')); } };
const t0 = Date.now();
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1300 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cc-autofocus', 'off'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-workspace', 'standard'], ['cc-fit', 'never'], ['bimcraft.units', 'mm']]) localStorage.setItem(k, v); performance.setResourceTimingBufferSize(5000); } catch (e) { /* another origin */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const wait = (ms = 400) => page.waitForTimeout(ms);
const ev = (f, a) => page.evaluate(f, a);
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 120000 }).then(() => wait(200));
const click = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);
const go = async (sel) => { await click(sel); await wait(); await settled(); };
const at = (x, y) => ev(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await wait(80); };
const tool = async (name) => { await click('[data-mtool="' + name + '"]'); await wait(250); };
const frame = async () => { await ev(() => { const v = window.bimcraftPlan.view; v.resize(); v.fitPage({ x0: -5000, y0: -5000, x1: 27000, y1: 17000 }); v.render(); }); await wait(300); };
/** What the open elevation or section draws: its bounds, grids, match lines, scale. */
const viewNow = () => ev(() => { const v = window.bimcraftElevEdit.state.view; return v ? { b: v.bounds, crop: v.crop || null, grids: (v.grids || []).map((g) => ({ tag: g.tag, x: g.x, y0: g.y0 ?? null, y1: g.y1 ?? null })), match: (v.notes || []).filter((n) => n.t === 'match').map((n) => n.text), lines: v.lines.length } : null; });
const openView = async (sel) => { await go(sel); await page.waitForFunction(() => !!window.bimcraftElevEdit.state.view, null, { timeout: 90000 }); await wait(500); return viewNow(); };
const closeView = async () => { await ev(() => document.querySelector('[data-ev-close]')?.click()); await wait(400); };
const width = (v) => (v?.b ? Math.round(v.b.x1 - v.b.x0) : null);
/** The view's settings as the served module works them out (what the sheets draw). */
const settingsOf = (key) => ev(async (k) => {
  const src = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/scope-views\.js(\?|$)/.test(n));
  const [SV, MW] = await Promise.all([import(src), import(src.replace('scope-views.js', 'model-write.js'))]);
  const L = window.bimcraftLive, ed = L.editor, WebIFC = ed.W;
  const s = SV.viewSettings(new MW.ModelWriter(WebIFC, ed.api, ed.mid), k);
  return { scale: s.scale, crop: s.crop, box: s.box, miss: s.miss };
}, key);
const newModel = async () => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 90000 }).catch(() => {});
  if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view, null, { timeout: 120000 });
  await settled(); await wait(400);
};
const loadFile = async (bytes, name) => {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-file]', { state: 'attached', timeout: 90000 });
  await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 120000 });
  await wait(1500);
  await ev(() => document.querySelector('[data-rcpt-close]')?.click());
  if (!(await page.$('[data-pb-plan]'))) await click('[data-model-toggle]');
  await page.waitForSelector('[data-pb-plan]', { state: 'attached', timeout: 60000 });
  await settled();
};

try {
  await newModel();
  console.log('== ' + await machine(page));
  const levels = await ev(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  const [L1, L2] = levels;
  await go('[data-pb-plan="' + L1.guid + '"]');
  await click('[data-model-layout="plan"]').catch(() => {}); await wait(600);
  await frame();
  await tool('wall');
  for (const p of [[0, 0], [20000, 0], [20000, 12000], [0, 12000], [0, 0]]) await planClick(...p);
  await wait(1500); await settled();
  await page.keyboard.press('Escape'); await tool('select'); await wait(800); await settled();
  for (const x of [5000, 15000]) { await frame(); await tool('grid'); await planClick(x, -3000); await planClick(x, 15000); await wait(700); await settled(); await tool('select'); }
  await frame(); await tool('section');
  await planClick(-3000, 6000); await planClick(23000, 6000); await wait(1200); await settled();
  await tool('select');
  const secGuid = await ev(() => document.querySelector('[data-pb-section]')?.dataset.pbSection);
  ok(!!secGuid, 'walls, two grid lines and a section across the building');
  const SEC = '[data-pb-section="' + secGuid + '"]';

  // ---- 1 the box and the section
  await frame(); await tool('scopebox');
  await planClick(-1000, -1000); await planClick(10000, 13000); await wait(800); await settled();
  await go('[data-pb-scopebox="box-1"]');
  await page.fill('[data-sb-name]', 'Wing A');
  await page.selectOption('[data-sb-bottom]', L1.guid); await page.selectOption('[data-sb-top]', L2.guid);
  await page.click('[data-sb-ok]'); await wait(800); await settled();
  const box = () => ev(() => window.bimcraftScopeBoxes.state.boxes[0]);
  let B = await box();
  ok(B.name === 'Wing A' && B.top === L2.guid, 'Wing A on half the plan, Level 1 to Level 2', B);
  const whole = await openView(SEC);
  ok(width(whole) > 19000, 'the section shows the whole building before', width(whole));
  await shot('1a-section-whole'); await closeView();
  const settings = async (key, fill) => {
    await go('[data-pb-projected="' + key + '"]');
    await fill();
    await page.click('[data-pj-save]'); await wait(1500); await settled();
  };
  await settings('section:' + secGuid, () => page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-1'));
  let v = await openView(SEC);
  const x1 = () => B.at[0] + B.w / 2;
  ok(!!v.crop && Math.abs(v.b.x1 - x1()) < 5 && v.b.x0 >= B.at[0] - B.w / 2 - 5 && v.b.y0 > -5 && v.b.y1 <= 3600, 'Crop from Wing A: the section stops at the box (sides and levels)', [v.b, B.at, B.w]);
  await shot('1b-section-cropped'); await closeView();
  await go('[data-pb-plan="' + L1.guid + '"]');
  const resize = async (w) => { await go('[data-pb-scopebox="box-1"]'); await page.fill('[data-sb-w]', w + ' mm'); await page.click('[data-sb-ok]'); await wait(800); await settled(); B = await box(); };
  await resize(8000);
  v = await openView(SEC);
  ok(Math.abs(v.b.x1 - x1()) < 5 && x1() < 9100, 'the box made narrower: the section changes', [v.b, x1()]);
  await closeView();
  await resize(11000);

  // ---- 2 the grids
  await go('[data-pb-plan="' + L1.guid + '"]'); await frame();
  for (const x of [5000, 15000]) {
    await planClick(x, 9000); await wait(600);
    const sel = await page.$('[data-mp-gridshowin]');
    if (sel) { await sel.selectOption('box-1'); await wait(800); await settled(); } else ok(false, 'a picked grid has Show in', x);
    await page.keyboard.press('Escape'); await wait(300); await frame();
  }
  await settings('elevation:south', () => page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-1'));
  const inBox = (x) => x.grids.length === 1 && Math.abs(x.grids[0].x - 5000) < 100 && x.grids[0].y0 !== null && Math.abs(x.grids[0].y0) < 1 && x.grids[0].y1 > 2000 && x.grids[0].y1 <= 3600;
  v = await openView(SEC);
  ok(inBox(v), 'section: the grid in Wing A stops at the box; the one set to it but outside is gone', v.grids);
  await closeView();
  v = await openView('[data-pb-elev="south"]');
  ok(inBox(v) && Math.abs(v.b.x1 - x1()) < 5, 'south elevation cropped to the box: the grid stops at it too', [v.grids, v.b]);
  await shot('2-elevation-cropped'); await closeView();

  // ---- 2b a section line that misses a box says so
  await go('[data-pb-plan="' + L1.guid + '"]'); await frame(); await tool('scopebox');
  await planClick(22000, 9000); await planClick(26000, 13000); await wait(800); await settled();
  await go('[data-pb-projected="section:' + secGuid + '"]');
  await page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-2'); await wait(300);
  ok(await page.isVisible('[data-pj-dialog] [data-sb-miss]'), 'a box the section line misses: the settings say so');
  await shot('2b-miss');
  await page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-1');
  ok(!(await page.isVisible('[data-pj-dialog] [data-sb-miss]')), 'back on Wing A: the note goes');
  await ev(() => document.querySelector('[data-pj-dialog]').close()); await wait(400);

  // ---- 3 a dependent elevation
  await go('[data-pb-dup="elevation:south"]');
  await click('[data-dup-mode="dependent"]');
  await page.fill('[data-dup-name]', 'South part');
  await page.click('[data-dup-ok]'); await wait(1500); await settled();
  const dep = await ev(() => window.bimcraftViews.api.copies().find((c) => c.name === 'South part'));
  ok(dep?.mode === 'dependent' && dep.base === 'elevation:south', 'Duplicate as dependent makes a child of the south elevation', dep);
  ok(!!(await page.$('[data-pb-deps="elevation:south"] [data-pb-copy="' + dep.id + '"]')), 'listed under its parent');
  await go('[data-pb-cpedit="' + dep.id + '"]');
  await page.selectOption('[data-cp-dialog] [data-sb-crop]', '');
  await page.fill('[data-cp-crop]', '0, 0, 4000, 3000');
  await shot('3-child-settings');
  await page.click('[data-cp-ok]'); await wait(1500); await settled();
  const c0 = await settingsOf('callout:' + dep.id);
  await settings('elevation:south', () => page.fill('[data-pj-scale]', '100'));
  const c1 = await settingsOf('callout:' + dep.id), p1 = await settingsOf('elevation:south');
  ok(c0.scale !== 100 && c1.scale === 100 && p1.scale === 100, 'the parent\'s scale changes the child\'s', [c0, c1, p1]);
  ok(c1.crop?.join() === '0,0,4000,3000' && p1.crop?.join() !== c1.crop?.join(), 'the child\'s crop stays its own', [c1.crop, p1.crop]);

  // ---- 4 split the long section in two
  await settings('section:' + secGuid, () => page.selectOption('[data-pj-dialog] [data-sb-crop]', ''));
  await go('[data-pb-split="section:' + secGuid + '"]');
  ok(!!(await page.$('[data-split-dialog]')), 'Split into dependent views opens on the section');
  await shot('4a-split');
  await page.click('[data-split-ok]'); await wait(2000); await settled();
  const kids = await ev((k) => window.bimcraftViews.api.copies().filter((c) => c.of === k).map((c) => ({ id: c.id, name: c.name, mode: c.mode, crop: c.range.crop })), 'section:' + secGuid);
  ok(kids.length === 2 && kids.every((c) => c.mode === 'dependent' && c.crop) && Math.abs(kids[0].crop[2] - kids[1].crop[0]) < 1, 'two dependent sections side by side', kids);
  ok(!!(await page.$('[data-pb-deps="section:' + secGuid + '"] [data-pb-copy="' + kids[1].id + '"]')), 'listed under the section');
  const place = async (child, number) => {
    await go('[data-pb-newsheet]');
    const num = await page.$('[data-sh-number]');
    if (num) await num.fill(number);
    await click('[data-sh-add="section:' + child + '"]');
    await wait(800);
    await click('dialog[open] [data-sh-save]'); await wait(1200); await settled();
  };
  await place(kids[0].id, 'A-301'); await place(kids[1].id, 'A-302');
  v = await openView(SEC);
  ok(v.match.length === 1 && /A-301/.test(v.match[0]) && /A-302/.test(v.match[0]), 'the parent section shows the match line with both sheets', v.match);
  ok(!!(await page.$('[data-ev-match]')), 'drawn in the open view');
  await shot('4b-parent-matchline'); await closeView();
  await go('[data-pb-set]');
  await page.selectOption('[data-res-shwhich]', 'own');
  await page.waitForFunction(() => document.querySelectorAll('[data-sheet]').length >= 2 && !document.querySelector('[data-res-shprogress]'), null, { timeout: 120000 });
  await wait(1000);
  const sheetsShown = await page.$$('[data-sheet]');
  for (let i = 0; i < sheetsShown.length; i++) { await sheetsShown[i].click(); await wait(800); await shot('4c-sheet-' + (i + 1)); }
  const grab = async (sel, pick) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), (async () => { await click(sel); if (pick) await pick(); })()]);
    return fs.readFileSync(await dl.path());
  };
  const pdf = await grab('[data-res-shpdf]');
  fs.writeFileSync(path.join(OUT, 'sheets.pdf'), pdf);
  const text = pdf.toString('latin1');
  ok(/Match line, see A-302/.test(text) && /Match line, see A-301/.test(text), 'the sheet PDF carries both parts with their match lines', pdf.length);
  const cad = (fmt) => grab('[data-res-shcad]', async () => {
    await page.waitForSelector('[data-cad-dlg]', { timeout: 30000 });
    await page.selectOption('[data-cad-format]', fmt);
    await page.click('[data-cad-save]');
  });
  const dxf = (await cad('dxf')).toString('utf8');
  fs.writeFileSync(path.join(OUT, 'set.dxf'), dxf);
  ok((dxf.match(/Match line, see A-30[12]/g) || []).length === 2 && dxf.includes('South part'), 'the set DXF carries both parts and the dependent elevation', dxf.match(/Match line[^\r\n]*/g));
  await wait(800);
  const dwg = await cad('dwg');
  fs.writeFileSync(path.join(OUT, 'set.dwg'), dwg);
  ok(dwg.length > 2000 && dwg.subarray(0, 2).toString() === 'AC', 'the set DWG is written', dwg.length);
  await ev(() => document.querySelector('dialog[open]')?.close()); await wait(500);

  // ---- 5 saved and opened again
  await settings('section:' + secGuid, () => page.selectOption('[data-pj-dialog] [data-sb-crop]', 'box-1'));
  const before = await openView(SEC); await closeView();
  const bytes = await ev(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
  ok(/crop:section:/.test(bytes) && /dependent/.test(bytes), 'the file holds what follows the box and the dependents');
  await loadFile(Buffer.from(bytes, 'utf8'), 'mw701.ifc');
  const back = await openView(SEC);
  ok(width(back) === width(before) && back.grids.length === 1, 'opened again: the section still stops at the box', [before.b, back.b]);
  await shot('5-reopened'); await closeView();
  const again = await ev(() => window.bimcraftViews.api.copies().filter((c) => c.mode === 'dependent').map((c) => c.name));
  ok(again.length === 3, 'opened again: the three dependent views are there', again);
  await loadFile(fixtureIfc(), 'older.ifc');
  const old = await openView('[data-pb-elev="south"]');
  ok(!!old && !old.crop && old.match.length === 0, 'an older file opens as before: no crop, no match line', old && old.b);
} catch (e) {
  ok(false, 'the run stopped', e.message.slice(0, 600));
  await shot('stopped').catch(() => {});
}
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 4));
console.log(`\n${pass} ok, ${fail} failed, ${Math.round((Date.now() - t0) / 1000)} s`);
await browser.close();
process.exit(fail ? 1 : 0);

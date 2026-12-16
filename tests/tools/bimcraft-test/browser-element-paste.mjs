#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-element-paste.mjs — MW.813 in the real page, /lab: four walls of a wall type of our own with a door and a window, a
 * floor, a column and a beam are copied (Select all, Ctrl+C), pasted in place into a new model in the same tab and in a second
 * tab, pasted to two chosen levels (one Undo removes it), onto a model with no level of that name and a same-named type that
 * differs; then saved as IFC, opened again and changed with the wall tools.
 *
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw813 --lab --timeout 900 -- tools/bimcraft-test/browser-element-paste.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.join('tmp', 'mw813');
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
const problems = [];
const throttled = new Set();

/** One tab with BimCraft and the helpers that drive it. */
async function tab(first) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  if (first) {
    await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); localStorage.removeItem('bimcraft.clipboard'); });
    await page.reload({ waitUntil: 'networkidle' });
  }
  const T = { page };
  T.quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
  T.settled = async () => { await T.quiet(); await page.waitForTimeout(400); await T.quiet(); };
  T.status = () => page.textContent('[data-status]');
  T.shot = (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
  T.at = (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
  T.click = async (x, y) => { const [px, py] = await T.at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); };
  T.tool = async (name) => { if (!(await page.isVisible(`[data-mtool="${name}"]`))) await page.click('[data-res-tools] > summary'); await page.click(`[data-mtool="${name}"]`); await T.settled(); };
  /** The unsaved-work question, when it is asked. */
  T.discard = async () => {
    await page.waitForTimeout(700);
    const b = page.locator('dialog[open] button', { hasText: /discard|without saving|don.t save/i }).first();
    if (await b.count()) await b.click();
  };
  T.newModel = async (name, levels) => {
    await page.evaluate(() => document.querySelector('[data-new]').click());
    await page.waitForSelector('dialog.bc-new');
    if (await page.isVisible('[data-new-where-opt="file"]')) await page.click('[data-new-where-opt="file"] input');
    await page.fill('[data-new-name]', name); await page.fill('[data-new-levels]', String(levels)); await page.fill('[data-new-height]', '3000 mm');
    await page.click('[data-new-ok]');
    await T.discard();
    await page.waitForFunction((n) => (window.bimcraftPlan?.state?.data?.levels?.length === n) && !window.bimcraftPlan.state.data.walls.length, levels, { timeout: 90000 });
    await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await T.settled();
    await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(500);
  };
  /** The model as the readers see it. */
  T.model = () => page.evaluate(async () => {
    const base = '/assets/apps/bimcraft/dev/';
    const [W, C, B, A, O] = await Promise.all(['model-write.js', 'model-columns.js', 'model-beams.js', 'wall-assemblies.js', 'model-ops.js'].map((f) => import(base + f)));
    const ed = window.bimcraftGrids.api.ed();
    const s = O.snapshotModel(ed), w = new W.ModelWriter(ed.W, ed.api, ed.mid);
    const r = (v) => Math.round(v);
    return {
      levels: s.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name, elevation: l.elevation })),
      walls: s.walls.map((x) => ({ id: x.id, guid: x.guid, storey: x.storey, a: x.a.map(r), b: x.b.map(r), typeKey: x.typeKey, t: r(x.t), h: r(x.height) })),
      openings: s.openings.map((x) => ({ storey: x.storey, kind: x.kind, wall: x.wallGuid, offset: r(x.offset), width: r(x.width), sill: r(x.sill) })),
      floors: s.derived.floors.map((x) => ({ storey: x.storey, t: r(x.thickness) })),
      columns: C.readColumns(w).map((x) => ({ storey: x.storey, at: x.at.map(r) })),
      beams: B.readBeams(w).map((x) => ({ storey: x.storey, a: x.a.map(r), b: x.b.map(r) })),
      types: A.readAssemblies(w).map((x) => ({ key: x.key, name: x.name, layers: x.layers.map((l) => l.t) })),
    };
  });
  /** A wall type of this model's own, written as the wall type editor writes it. */
  T.wallType = async (key, name, insulation) => {
    await page.evaluate(async ([key, name, t]) => {
      const base = '/assets/apps/bimcraft/dev/';
      const [A, O] = await Promise.all(['wall-assemblies.js', 'model-ops.js'].map((f) => import(base + f)));
      window.bimcraftGrids.api.commit(O.op((w) => { A.writeAssembly(w, { version: 1, key, name, exterior: true, layers: [{ mat: 'brick', t: 102, function: 'finish', core: false }, { mat: 'insulation', t, function: 'insulation', core: false }, { mat: 'block', t: 140, function: 'structure', core: true }] }); return { id: null, ids: [] }; }));
    }, [key, name, insulation]);
    await T.settled();
  };
  T.menu = async (act) => { await page.click('[data-edit-menu] > summary'); await page.click(`[data-edit-menu] [data-act="${act}"]`); };
  T.pasted = async () => { await page.waitForTimeout(700); await T.settled(); await page.waitForTimeout(400); };
  return T;
}

const sig = (m) => JSON.stringify([m.walls.map((w) => [w.a, w.b]).sort(), m.openings.map((o) => [o.kind, o.offset, o.width, o.sill]).sort(), m.columns.map((c) => c.at), m.beams.map((b) => [b.a, b.b])]);
const inWalls = (m) => m.openings.every((o) => m.walls.some((w) => w.guid === o.wall && w.storey === o.storey));

let A;
try {
  A = await tab(true);
  const P = A.page;
  console.log('== 1 Draw and copy');
  await A.newModel('Source', 2);
  await A.wallType('wall-mw813', 'Cavity 813', 80);
  await A.tool('wall');
  await P.selectOption('[data-model-walltype]', 'wall-mw813');
  await P.selectOption('[data-model-wallref]', 'center');
  await P.selectOption('[data-model-walltop]', 'level');
  for (const p of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await A.click(p[0], p[1]);
  await P.keyboard.press('Enter'); await A.settled(); await P.keyboard.press('Escape');
  await A.tool('door'); await A.click(1500, 0); await A.settled(); await P.keyboard.press('Escape');
  await A.tool('window'); await A.click(4200, 0); await A.settled(); await P.keyboard.press('Escape');
  await A.tool('floor'); await A.click(1500, 2000); await A.settled(); await P.keyboard.press('Escape');
  await A.tool('column'); await A.click(3000, 2000); await A.settled(); await P.keyboard.press('Escape');
  await A.tool('beam'); await A.click(0, 3000); await A.click(6000, 3000); await A.page.keyboard.press('Enter'); await A.settled(); await P.keyboard.press('Escape'); await P.keyboard.press('Escape');
  const src = await A.model();
  ok(src.walls.length === 4 && src.openings.length === 2 && src.floors.length === 1 && src.columns.length === 1 && src.beams.length === 1 && src.walls.every((w) => w.typeKey === 'wall-mw813' && w.t === 322), 'drawn: four walls of our type, a door, a window, a floor, a column, a beam', { w: src.walls.length, o: src.openings.length, f: src.floors.length, c: src.columns.length, b: src.beams.length });
  await A.shot('1-source');
  await P.click('[data-mtool="select"]'); await A.settled();
  await P.keyboard.press('Control+a'); await P.waitForTimeout(600);
  await P.keyboard.press('Control+c'); await P.waitForTimeout(800);
  const copied = await A.status();
  ok(/Copied 9 elements/.test(copied), 'Select all, Ctrl+C: nine elements copied', copied);
  const stored = await P.evaluate(() => JSON.parse(localStorage.getItem('bimcraft.clipboard') || 'null'));
  ok(stored?.kind === 'drawn' && stored.count === 9, 'the copy is kept in the browser for other tabs', stored && [stored.kind, stored.count]);

  console.log('== 2 Paste in place: a new model in the same tab');
  await A.newModel('Same tab', 2);
  await P.keyboard.press('Control+Shift+V'); await A.pasted();
  let m = await A.model();
  const st2 = await A.status();
  ok(sig(m) === sig(src) && m.floors.length === 1, 'the same positions', { got: sig(m), want: sig(src) });
  ok(m.types.length === 1 && m.types[0].name === 'Cavity 813' && m.types[0].layers.join() === '102,80,140' && m.walls.every((w) => w.typeKey === 'wall-mw813' && w.t === 322), 'the wall type is there with its layers', m.types);
  ok(inWalls(m), 'door and window in their walls', m.openings);
  ok(/^Pasted\. /.test(st2) && /4 walls, 2 doors and windows/.test(st2), 'the status line counts them', st2);
  await A.shot('2a-same-tab');

  console.log('== 2b Paste in place: a second tab');
  const B = await tab(false);
  await B.newModel('Second tab', 2);
  await B.page.click('[data-mtool="select"]'); await B.settled();
  await B.page.keyboard.press('Control+Shift+V'); await B.pasted();
  m = await B.model();
  ok(sig(m) === sig(src) && m.types[0]?.layers.join() === '102,80,140' && inWalls(m), 'the second tab makes the same', { got: sig(m), status: await B.status() });
  await B.shot('2b-second-tab');

  console.log('== 3 Paste to two chosen levels, one Undo');
  await B.newModel('Two levels', 3);
  await B.menu('paste-levels');
  await B.page.waitForSelector('[data-paste-dialog]');
  ok(await B.page.isDisabled('[data-paste-ok]'), 'nothing ticked: Paste waits');
  await B.page.check('[data-paste-level="Level 2"]'); await B.page.check('[data-paste-level="Level 3"]');
  await B.shot('3a-dialog');
  await B.page.click('[data-paste-ok]'); await B.pasted();
  m = await B.model();
  const per = (list) => m.levels.map((l) => list.filter((x) => x.storey === l.id).length).join();
  ok(per(m.walls) === '0,4,4' && per(m.openings) === '0,2,2' && per(m.floors) === '0,1,1' && per(m.columns) === '0,1,1' && per(m.beams) === '0,1,1' && inWalls(m), 'made on both levels', { walls: per(m.walls), openings: per(m.openings), floors: per(m.floors), columns: per(m.columns), beams: per(m.beams), status: await B.status() });
  await B.page.click('[data-act="undo"]'); await B.pasted();
  m = await B.model();
  ok(!m.walls.length && !m.openings.length && !m.floors.length && !m.columns.length && !m.beams.length && !m.types.length, 'one Undo removes the whole paste', { w: m.walls.length, o: m.openings.length, t: m.types.length });

  console.log('== 3b Paste puts them on the level in view');
  await B.page.selectOption('[data-model-level]', String(m.levels[1].id)); await B.settled();
  await B.page.click('[data-mtool="select"]'); await B.settled();
  await B.page.keyboard.press('Control+v'); await B.pasted();
  m = await B.model();
  ok(per(m.walls) === '0,4,0', 'on the level in view', per(m.walls));

  console.log('== 4 A level of another name, a same-named type that differs');
  await B.newModel('Other names', 2);
  await B.page.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/model-ops.js'), L = await import('/assets/apps/bimcraft/dev/model-levels.js');
    window.bimcraftGrids.api.commit(O.op((w) => { const ls = L.readLevels(w); ls.forEach((l, i) => L.setLevel(w, l.guid, { name: ['Ground', 'Upper'][i] })); return { id: null, ids: [] }; }));
  });
  await B.settled();
  await B.wallType('wall-theirs', 'Cavity 813', 150);
  await B.page.click('[data-mtool="select"]'); await B.settled();
  await B.page.keyboard.press('Control+Shift+V'); await B.pasted();
  m = await B.model();
  const st4 = await B.status();
  ok(/no level .Level 1.: .Ground. was used/.test(st4), 'the level used is named', st4);
  ok(/already has .Cavity 813. and it differs/.test(st4) && m.types.length === 1 && m.types[0].layers.join() === '102,150,140' && m.walls.length === 4 && m.walls.every((w) => w.typeKey === 'wall-theirs'), 'this model\'s own type is kept, used and said', { types: m.types, st4 });
  await B.shot('4-said');

  console.log('== 5 Save as IFC, open again, edit with the wall tools');
  await A.page.bringToFront();
  const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 60000 }), P.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join(SHOTS, 'pasted.ifc');
  await dl.saveAs(file);
  ok(fs.statSync(file).size > 1000, 'saved as IFC', fs.statSync(file).size);
  const C = await tab(false);
  await C.page.setInputFiles('[data-file]', file);
  await C.page.waitForFunction(() => window.bimcraftGrids?.api?.ed?.(), null, { timeout: 90000 });
  await C.page.waitForTimeout(1500);
  if (!(await C.page.isVisible('[data-plan-wrap]'))) await C.page.click('[data-model-toggle]');
  await C.page.waitForSelector('[data-plan-wrap]:not([hidden])'); await C.settled();
  await C.page.click('[data-model-layout="plan"]'); await C.page.waitForTimeout(700);
  m = await C.model();
  ok(m.walls.length === 4 && m.openings.length === 2 && inWalls(m) && m.walls.every((w) => w.typeKey === 'wall-mw813'), 'reopened: the walls, door and window are drawn elements', { w: m.walls.length, o: m.openings.length });
  await C.tool('wall');
  await C.page.selectOption('[data-model-walltype]', 'wall-mw813');
  await C.click(0, 6000); await C.click(6000, 6000); await C.page.keyboard.press('Enter'); await C.settled(); await C.page.keyboard.press('Escape');
  m = await C.model();
  ok(m.walls.length === 5 && m.walls.every((w) => w.typeKey === 'wall-mw813'), 'the wall tool draws on with the pasted type', m.walls.length);
  await C.page.click('[data-mtool="select"]'); await C.settled();
  const north = m.walls.find((w) => w.a[1] === 4000 && w.b[1] === 4000);
  await C.click(1200, 4000); await C.settled();
  await C.page.waitForSelector('[data-model-match-btn]', { timeout: 20000 });
  await C.page.selectOption('[data-mp-type]', 'int-2x4'); await C.pasted();
  m = await C.model();
  ok(m.walls.find((w) => w.guid === north.guid)?.typeKey === 'int-2x4', 'a pasted wall takes another type in Properties', m.walls.map((w) => w.typeKey));
  await C.shot('5-reopened');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); try { await A?.shot('error'); let i = 0; for (const p of ctx.pages()) await p.screenshot({ path: path.join(SHOTS, 'error-tab' + (i++) + '.png') }); } catch (x) { /* no shot */ } }
const real = problems.filter((p) => !(throttled.size && /429/.test(p)));
ok(!real.length, 'no console or page errors', real.slice(0, 6));
await browser.close();
console.log(`element-paste browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

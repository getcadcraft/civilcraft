#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-insert-model.mjs — MW.1064 in the real page, /lab: model A (two levels, walls with a door, floors, a stair, a ramp, a free
 * railing and a gable roof; made through the app's own operations) is saved as IFC; in a new model B, More > Insert from a model
 * file… lists its levels, inserts both, one Undo / Redo, again shifted 20 m (new ids, the second stair edited alone), level 2 only
 * (no stair, said), Copy and Paste of the four kinds between tabs, a roof alone skipped, refusals in words.
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1064 --lab --timeout 600 -- tools/bimcraft-test/browser-insert-model.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = path.join('tmp', 'mw1064');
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


const KINDS_JS = `
  const base = '/assets/apps/bimcraft/dev/';
  const [W, O, ST, RM, RR, SL] = await Promise.all(['model-write.js', 'model-ops.js', 'res-stair.js', 'model-ramps.js', 'res-railing.js', 'model-slabs.js'].map((f) => import(base + f)));
  const ed = window.bimcraftGrids.api.ed();
  const w = new W.ModelWriter(ed.W, ed.api, ed.mid), D = SL.readDerived(w), s = O.snapshotModel(ed);
`;
/** What the model holds of each kind, with ids. */
const kinds = (P) => P.evaluate(`(async () => { ${KINDS_JS}
  const guids = (l) => l.map((x) => x.guid);
  return { levels: s.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })), walls: s.walls.map((x) => ({ guid: x.guid, storey: x.storey, a: x.a.map(Math.round) })), openings: guids(s.openings), floors: D.floors.map((x) => ({ guid: x.guid, storey: x.storey })),
    stairs: ST.readStairs(w).map((x) => ({ guid: x.guid, storey: x.storey, start: x.start.map(Math.round), width: Math.round(x.width), parts: x.parts.length })), ramps: RM.readRamps(w).map((x) => ({ guid: x.guid, start: x.start.map(Math.round), parts: x.parts.length })),
    railings: RR.readRailings(w).map((x) => ({ guid: x.guid, storey: x.storey })), roofs: D.roofs.map((x) => ({ guid: x.guid, parts: x.parts.length })), rooms: D.spaces.length }; })()`);
const allIds = (k) => [...k.walls, ...k.floors, ...k.stairs, ...k.ramps, ...k.railings, ...k.roofs].map((x) => x.guid).concat(k.openings);

let A;
try {
  A = await tab(true);
  const P = A.page;
  console.log('== 1 Model A: two levels, walls, door, floors, stair, ramp, railing, roof');
  await A.newModel('Source', 2);
  await P.evaluate(`(async () => { ${KINDS_JS}
    const [L1, L2] = s.levels.map((l) => l.guid);
    const api = window.bimcraftGrids.api, rect = [[0, 0], [6000, 0], [6000, 5000], [0, 5000]], segs = rect.map((p, i) => ({ a: p, b: rect[(i + 1) % 4] }));
    api.commit(O.drawWalls({ storey: L1, segs, typeKey: 'ext-2x6', topLevel: L2 }), { label: 'walls 1', verb: 'drawn' });
    api.commit(O.drawWalls({ storey: L2, segs, typeKey: 'ext-2x6', height: 2700 }), { label: 'walls 2', verb: 'drawn' });
    const front = O.snapshotModel(api.ed()).walls.find((x) => x.storey === s.levels[0].id && Math.abs(x.a[1]) < 1 && Math.abs(x.b[1]) < 1);
    api.commit(O.placeOpening({ wall: front.guid, typeKey: 'door-single', offset: 500, width: 900, height: 2100 }), { label: 'door', verb: 'placed' });
    api.commit(O.placeFloor({ storey: L1, seed: [3000, 2500], mode: 'room', kind: 'concrete', thickness: 200 }), { label: 'floor 1', verb: 'placed' });
    api.commit(O.placeFloor({ storey: L2, seed: [3000, 2500], mode: 'room', kind: 'concrete', thickness: 200 }), { label: 'floor 2', verb: 'placed' });
    api.commit(ST.placeStair({ level: L1, start: [1000, 2500], angle: 0, kind: 'straight', width: 1000, tread: 250, riserMax: 190 }), { label: 'stair', verb: 'placed' });
    api.commit(RM.placeRamp({ storey: L1, start: [-3000, 1000], angle: 0, rise: 600, width: 1200 }), { label: 'ramp', verb: 'placed' });
    api.commit(RR.placeRailing({ level: L2, points: [[500, 4500], [5500, 4500]] }), { label: 'railing', verb: 'placed' });
    api.commit(O.placeRoof({ storey: L2, seed: [3000, 2500], pitch: 30, gables: [] }), { label: 'roof', verb: 'placed' });
  })()`);
  await A.settled();
  const a = await kinds(P);
  ok(a.walls.length === 8 && a.openings.length === 1 && a.floors.length === 2 && a.stairs.length === 1 && a.ramps.length === 1 && a.railings.length === 1 && a.roofs.length === 1 && a.roofs[0].parts > 0, 'model A holds every kind', { w: a.walls.length, s: a.stairs.length, r: a.roofs.length });
  await A.shot('1-source');
  const [dl] = await Promise.all([P.waitForEvent('download', { timeout: 60000 }), P.evaluate(() => document.querySelector('[data-save]').click())]);
  const file = path.join(SHOTS, 'source.ifc');
  await dl.saveAs(file);
  ok(fs.statSync(file).size > 1000, 'saved as IFC', fs.statSync(file).size);

  console.log('== 2 Insert into model B');
  const B = await tab(false);
  await B.newModel('Target', 2);
  await B.page.click('[data-mtool="select"]'); await B.settled();
  await B.menu('insert-model');
  await B.page.waitForSelector('[data-insert-dialog]');
  ok(await B.page.isDisabled('[data-insert-ok]'), 'no file yet: Insert waits');
  await B.page.setInputFiles('[data-insert-file]', file);
  await B.page.waitForSelector('[data-insert-level]', { timeout: 60000 });
  const listed = await B.page.$$eval('[data-insert-levels] label', (ls) => ls.map((l) => l.textContent));
  ok(listed.length === 2 && listed.some((t) => /Level 1/.test(t) && /4 walls/.test(t) && /1 stair/.test(t) && /1 ramp/.test(t)) && listed.some((t) => /Level 2/.test(t) && /1 roof/.test(t) && /1 railing/.test(t)), 'the dialog lists both levels with counts', listed);
  ok(!(await B.page.isDisabled('[data-insert-ok]')), 'levels ticked: Insert is ready');
  await B.shot('2a-dialog');
  await B.page.click('[data-insert-ok]'); await B.pasted();
  let b = await kinds(B.page);
  const st = await B.status();
  ok(b.walls.length === 8 && b.openings.length === 1 && b.floors.length === 2 && b.stairs.length === 1 && b.ramps.length === 1 && b.railings.length === 1 && b.roofs.length === 1 && b.roofs[0].parts > 0, 'B shows walls, door, floors, stair, ramp, railing and roof', { w: b.walls.length, s: b.stairs.length, r: b.roofs.length, st });
  ok(b.stairs[0].start.join() === a.stairs[0].start.join() && b.ramps[0].start.join() === a.ramps[0].start.join() && b.stairs[0].parts > 0, 'the stair and ramp are in the same places, with their parts', { a: a.stairs[0].start, b: b.stairs[0].start });
  ok(/Pasted\./.test(st) && /1 stair/.test(st) && /1 ramp/.test(st) && /1 railing/.test(st) && /1 roof/.test(st), 'the result line counts each kind', st);
  ok(b.rooms >= 2, 'B lists its rooms by itself', b.rooms);
  await B.shot('2b-inserted');

  console.log('== 3 One Undo, Redo');
  await B.page.click('[data-act="undo"]'); await B.pasted();
  let u = await kinds(B.page);
  ok(!u.walls.length && !u.stairs.length && !u.ramps.length && !u.railings.length && !u.roofs.length && !u.floors.length, 'one Undo removes everything', { w: u.walls.length, s: u.stairs.length });
  await B.page.click('[data-act="redo"]'); await B.pasted();
  u = await kinds(B.page);
  ok(u.walls.length === 8 && u.stairs.length === 1 && u.roofs.length === 1, 'Redo brings it back');

  console.log('== 4 Again, shifted 20 m');
  await B.menu('insert-model');
  await B.page.waitForSelector('[data-insert-dialog]');
  await B.page.setInputFiles('[data-insert-file]', file);
  await B.page.waitForSelector('[data-insert-level]', { timeout: 60000 });
  await B.page.fill('[data-insert-x]', '20 m');
  await B.page.click('[data-insert-ok]'); await B.pasted();
  b = await kinds(B.page);
  const ids = allIds(b);
  ok(b.stairs.length === 2 && b.roofs.length === 2 && b.walls.length === 16 && new Set(ids).size === ids.length, 'a second set, no duplicate ids', { stairs: b.stairs.length, n: ids.length, unique: new Set(ids).size });
  ok(Math.abs(Math.abs(b.stairs[1].start[0] - b.stairs[0].start[0]) - 20000) <= 1, 'the second stair stands 20 m beside the first', b.stairs.map((x) => x.start));
  await B.page.evaluate(`(async () => { ${KINDS_JS} const x = ST.readStairs(w); window.bimcraftGrids.api.commit(ST.changeStair(x[1].guid, { width: 1300 }), { label: 'width', verb: 'changed' }); })()`);
  await B.settled();
  b = await kinds(B.page);
  ok(b.stairs[1].width === 1300 && b.stairs[0].width === 1000, 'the second stair is edited alone', b.stairs.map((x) => x.width));

  console.log('== 5 Level 2 only');
  const C = await tab(false);
  await C.newModel('Upper', 2);
  await C.page.click('[data-mtool="select"]'); await C.settled();
  await C.menu('insert-model');
  await C.page.waitForSelector('[data-insert-dialog]');
  await C.page.setInputFiles('[data-insert-file]', file);
  await C.page.waitForSelector('[data-insert-level]', { timeout: 60000 });
  await C.page.uncheck('[data-insert-level="Level 1"]');
  await C.page.click('[data-insert-ok]'); await C.pasted();
  const c = await kinds(C.page), stc = await C.status();
  ok(c.walls.length === 4 && c.roofs.length === 1 && c.railings.length === 1 && !c.stairs.length && !c.ramps.length, 'the walls, railing and roof of level 2 come; no stair', { w: c.walls.length, s: c.stairs.length, r: c.roofs.length });
  ok(/Left out/.test(stc) && /1 stair/.test(stc) && /starts on/.test(stc), 'the result says the stair was left out', stc);
  await C.shot('5-level2');

  console.log('== 6 Copy and Paste of the four kinds between tabs; a roof alone');
  await P.bringToFront();
  await P.click('[data-mtool="select"]'); await A.settled();
  await P.keyboard.press('Control+a'); await P.waitForTimeout(600);
  await P.keyboard.press('Control+c'); await P.waitForTimeout(800);
  const copied = await A.status();
  const D = await tab(false);
  await D.newModel('Pasted', 2);
  await D.page.click('[data-mtool="select"]'); await D.settled();
  await D.page.keyboard.press('Control+Shift+V'); await D.pasted();
  const d = await kinds(D.page);
  ok(d.stairs.length === 1 && d.ramps.length === 1 && d.roofs.length === 1 && d.railings.length === 1 && d.walls.length === 8, 'Select all, Copy in one tab; Paste in place in another makes stair, ramp, roof and railing', { copied, d: [d.stairs.length, d.ramps.length, d.roofs.length, d.walls.length] });
  const E = await tab(false);
  await E.newModel('Empty', 2);
  await E.page.evaluate(() => {   // the roof alone: the copied clip with only its roof left (a pick of the roof alone is not driven from the page)
    const clip = JSON.parse(localStorage.getItem('bimcraft.clipboard'));
    clip.data = { ...clip.data, walls: [], hosted: [], loose: [], niches: [], floors: [], ceilings: [], wallOpenings: [], stairs: [], ramps: [], railings: [] };
    clip.count = clip.data.roofs.length;
    localStorage.setItem('bimcraft.clipboard', JSON.stringify(clip));
  });
  await E.page.click('[data-mtool="select"]'); await E.settled();
  await E.page.keyboard.press('Control+Shift+V'); await E.pasted();
  const solo = await E.status(), eK = await kinds(E.page);
  ok(!eK.roofs.length && /roof/i.test(solo) && /walls were not copied/.test(solo), 'a roof alone is skipped: its walls were not copied', solo);

  console.log('== 7 Refusals in words');
  await E.menu('insert-model');
  await E.page.waitForSelector('[data-insert-dialog]');
  fs.writeFileSync(path.join(SHOTS, 'junk.ifc'), 'this is not a model');
  await E.page.setInputFiles('[data-insert-file]', path.join(SHOTS, 'junk.ifc'));
  await E.page.waitForFunction(() => document.querySelector('[data-insert-err]')?.textContent.length > 0, null, { timeout: 30000 });
  ok(/could not be read as a model/.test(await E.page.textContent('[data-insert-err]')), 'a file that is not a model is refused in words');
  ok(await E.page.isDisabled('[data-insert-ok]'), 'and Insert stays off');
  await E.page.keyboard.press('Escape');
  // a model with fixed shapes only: a new empty model saved as IFC has no drawn elements
  await C.page.bringToFront();
  await C.newModel('Nothing drawn', 1);
  const [dl2] = await Promise.all([C.page.waitForEvent('download', { timeout: 60000 }), C.page.evaluate(() => document.querySelector('[data-save]').click())]);
  const empty = path.join(SHOTS, 'empty.ifc'); await dl2.saveAs(empty);
  await E.page.bringToFront();
  await E.menu('insert-model');
  await E.page.waitForSelector('[data-insert-dialog]');
  await E.page.setInputFiles('[data-insert-file]', empty);
  await E.page.waitForFunction(() => document.querySelector('[data-insert-err]')?.textContent.length > 0, null, { timeout: 30000 });
  ok(/no drawn elements/.test(await E.page.textContent('[data-insert-err]')) && /Make editable/.test(await E.page.textContent('[data-insert-err]')), 'a file with no drawn elements is refused, naming Make editable', await E.page.textContent('[data-insert-err]'));
  await E.shot('7-refused');
  await E.page.keyboard.press('Escape');
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e)); try { let i = 0; for (const p of ctx.pages()) await p.screenshot({ path: path.join(SHOTS, 'error-tab' + (i++) + '.png') }); } catch (e2) { /* nothing */ } }
const real = problems.filter((p) => !(throttled.size && /429/.test(p)));
ok(!real.length, 'no console or page errors', real.slice(0, 6));
await browser.close();
console.log(`insert-model browser: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

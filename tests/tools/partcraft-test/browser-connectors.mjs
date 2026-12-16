#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-connectors.mjs — MW.370 lane 1: connectors on a part at https://getcadcraft.com/lab/partcraft, by real clicks:
 * on a face, on a round edge and a hole wall, on a straight edge, a corner and a typed place; the folder, the marks, flip, follow, hide, delete, reopen;
 * then an assembly: fastened and revolute joints picked connector to connector, follow, Undo, reopen, a deleted connector.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw370 --lab -- tools/partcraft-test/browser-connectors.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw370/shots'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-3) => !!a && a.every((v, i) => Math.abs(v - b[i]) < e);
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); localStorage.setItem('cc-workspace', 'standard'); } catch { /* private */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
let limited = 0;
page.on('console', (m) => { if (m.type() === 'error' && /429|Too Many/.test(m.text())) limited++; if (m.type() === 'error' && !/\/api\/(library|account)\//.test(m.location()?.url || '') && !/429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const conns = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.connectors || [])));
const screen3d = (p) => pc((p) => { const v = new window.partcraft.host.THREE.Vector3(...p).project(window.partcraft.view.camera), r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, p);
const click = async (p3) => { const [x, y] = await screen3d(p3); await page.mouse.click(x, y); await page.waitForTimeout(200); };
const addFromMenu = async () => {
  await page.click('[data-features-menu] summary');
  await page.click('[data-features-menu] [data-cmd="connector"]');
  await page.waitForTimeout(300);
};
const open = async (text) => {
  await pc((t) => window.partcraft.openText(t, 'connectors.partcraft.json'), text);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await noRecover();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);
};
const panelText = () => pc(() => [...document.querySelectorAll('[data-connector-at], [data-connector-lost]')].map((e) => e.textContent).join(' | '));
const frameOf = (i) => pc(async (i) => { const C = await import('/assets/apps/partcraft/dev/connectors.js'); return C.frame(window.partcraft.part.connectors[i]); }, i);

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await noRecover();
  console.log('machine: ' + await machine(page));
  // a 60 x 40 x 10 plate with two 8 mm holes
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Bracket');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addPoint(b, 15, 20); S.addPoint(b, 45, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
    return P.toJSON(part);
  });
  await open(json);
  const geo = await pc(() => {
    const r = window.partcraft.regen;
    return { top: r.faces.find((f) => f.name === 'f2.end'), walls: r.faces.filter((f) => f.axis).map((f) => ({ name: f.name, at: f.at, o: f.axis.o, d: f.axis.d, r: f.r })), rims: (r.edges || []).filter((e) => e.circ && e.faces.includes('f2.end')).map((e) => ({ at: e.at, c: e.circ.c, r: e.circ.r, faces: e.faces })) };
  });
  console.log('  faces: top ' + JSON.stringify(geo.top?.at) + ', walls ' + geo.walls.length + ', rims ' + geo.rims.length);

  console.log('-- 1. a connector on the top face, by the menu');
  await click([30, 10, -6]);
  ok(await page.locator('[data-features-menu] summary').isVisible(), 'the More menu is there');
  await addFromMenu();
  let c = await conns();
  ok(c.length === 1 && c[0].ref?.at === 'face' && c[0].place.kind === 'face' && Math.abs(c[0].place.o[1] - 10) < 1e-6 && near(c[0].place.n, [0, 1, 0]), 'on the top face, pointing out: ' + JSON.stringify(c[0]?.place));
  ok(await page.isVisible('[data-connectors-folder]') && await page.isVisible('[data-connector-item="c1"]'), 'the Connectors folder lists it');

  console.log('-- 2. connectors on the two hole rims');
  const rims = [...geo.rims].sort((a, b) => a.c[0] - b.c[0]);
  for (const [i, rim] of rims.entries()) {
    await click(rim.at);
    await addFromMenu();
    c = await conns();
    const got = c[i + 1];
    ok(got?.ref?.at === 'edge' && got.place.kind === 'axis' && near(got.place.o, rim.c) && near(got.place.d, [0, 1, 0]), `rim ${i + 1}: centre ${rim.c.join(', ')} → ${JSON.stringify(got?.place)}`);
  }
  console.log('-- 2b. the wall of a hole');
  await pc(() => window.partcraft.view.view('top'));
  await pc(() => window.partcraft.view.fit());
  await page.waitForTimeout(400);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);
  await click([15, 8.5, -23.9]);
  const picked = await pc(() => window.partcraft.regen.faces.length && document.querySelector('.pc-props, .pc-dl')?.textContent.slice(0, 80));
  await addFromMenu();
  c = await conns();
  const wall = c[c.length - 1];
  ok(wall?.ref?.at === 'round' && wall.place.kind === 'axis' && Math.abs(wall.place.o[0] - 15) < 1e-3 && Math.abs(wall.place.o[2] + 20) < 1e-3, 'on the hole axis from its wall: ' + JSON.stringify(wall?.place) + ' ' + picked);
  if (wall?.ref?.at === 'round') { await page.click(`[data-connector-item="${wall.id}"]`); await page.click(`[data-connector-delete="${wall.id}"]`); await page.waitForTimeout(200); }
  console.log('-- 3. one with nothing picked: typed, then offset');
  await page.keyboard.press('Escape');
  await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return r; });
  const corner = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + 30, r.top + 120]; });
  await page.mouse.click(corner[0], corner[1]);
  await page.waitForTimeout(200);
  await addFromMenu();
  c = await conns();
  ok(c.length === 4 && c[3].place.kind === 'typed', 'typed connector added: ' + JSON.stringify(c[3]?.place));
  const setField = async (label, v) => { const id = await pc((l) => [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === l)?.htmlFor, label); await page.fill('#' + id, v); await page.press('#' + id, 'Enter'); await page.waitForTimeout(200); };
  await setField('X', '60'); await setField('Y', '10'); await setField('Offset', '5'); await setField('Name', 'corner');
  c = await conns();
  ok(c[3].place.origin[0] === 60 && c[3].offset === 5 && c[3].name === 'corner', 'typed position, offset and name kept');
  await page.click('[data-connector-item="c2"]'); await setField('Name', 'bolt A');
  await page.click('[data-connector-item="c3"]'); await setField('Name', 'bolt B');
  await shot('01-marks');

  console.log('-- 4. flip and suggested joint');
  await page.click('[data-connector-item="c1"]');
  const before = await frameOf(0);
  const flip = page.locator('.pc-check', { hasText: 'Flip direction' }).locator('input');
  await flip.check(); await page.waitForTimeout(200);
  const after = await frameOf(0);
  ok(near(after.z, before.z.map((v) => -v)), 'Flip turns the axis over: ' + before.z + ' → ' + after.z);
  ok((await panelText()).includes('-1'), 'the panel says the direction: ' + await panelText());
  const jid = await pc(() => [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Suggested joint')?.htmlFor);
  await page.selectOption('#' + jid, 'revolute'); await page.waitForTimeout(200);
  ok((await conns())[0].kind === 'revolute', 'suggested joint kept');
  await shot('02-flipped');

  console.log('-- 5. a click on a mark selects it; name on hover');
  await page.click('[data-connectors-folder]'); await page.click('[data-connectors-folder]');
  await page.keyboard.press('Escape');
  const [mx, my] = await screen3d([45, 10, -20]);
  await page.mouse.move(mx, my); await page.waitForTimeout(200);
  ok(await pc(() => document.querySelector('.pc-conn-tag')?.textContent === 'bolt B' && !document.querySelector('.pc-conn-tag').hidden), 'the name shows on hover');
  await page.mouse.click(mx, my); await page.waitForTimeout(200);
  ok(await page.getAttribute('[data-connector-item="c3"]', 'aria-selected') === 'true', 'a click on the mark selects bolt B');

  console.log('-- 6. move a hole in the sketch: its connector follows');
  await pc(() => {
    const pt = window.partcraft.part.features.find((f) => f.id === 'f3').sketch.entities.filter((e) => e.type === 'point' && Math.abs(e.x - 45) < 1e-6)[0];
    const next = JSON.parse(window.partcraft.P.toJSON(window.partcraft.part));
    next.features.find((f) => f.id === 'f3').sketch.entities.find((e) => e.id === pt.id).x = 50;
    window.__next = JSON.stringify(next);
  });
  await open(await pc(() => window.__next));
  c = await conns();
  ok(near(c[2].place.o, [50, 10, -20]) && near(c[1].place.o, [15, 10, -20]) && !c[2].lost, 'bolt B moved with its hole to ' + c[2].place.o.join(', ') + ', bolt A stayed');

  console.log('-- 7. save and reopen');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const was = await conns();
  await open(saved);
  c = await conns();
  ok(JSON.stringify(c) === JSON.stringify(was) && c.length === 4, 'the same four connectors after reopening');
  ok(await page.isVisible('[data-connector-item="c1"]') && await page.isVisible('[data-connector-item="c4"]'), 'listed again');
  await shot('03-reopened');

  console.log('-- 8. hide all, delete, undo, a removed hole');
  await page.click('[data-connectors-all]'); await page.waitForTimeout(200);
  ok((await conns()).every((x) => x.hidden), 'hide all hides every mark');
  await shot('04-hidden');
  await page.click('[data-connectors-all]'); await page.waitForTimeout(200);
  ok((await conns()).every((x) => !x.hidden), 'show all brings them back');
  await page.click('[data-connector-item="c2"]');
  await page.click('[data-connector-delete="c2"]'); await page.waitForTimeout(200);
  ok((await conns()).length === 3, 'bolt A deleted');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle();
  ok((await conns()).some((x) => x.name === 'bolt A'), 'undo brings it back');
  const noHole = await pc(() => { const j = JSON.parse(window.partcraft.P.toJSON(window.partcraft.part)); j.features.find((f) => f.type === 'hole').suppressed = true; return JSON.stringify(j); });
  await open(noHole);
  c = await conns();
  ok(c.filter((x) => x.lost).length === 2 && !c[0].lost, 'with the holes gone the two bolt connectors are marked, the face one is not');
  await page.click('[data-connector-item="c2"]');
  ok(await page.isVisible('[data-connector-lost="c2"]'), 'the panel says what happened');
  await shot('05-lost');
  console.log('-- 9. a straight edge and a corner, by clicks');
  await open(json);
  await click([30, 10, 0]);
  await addFromMenu();
  c = await conns();
  ok(c.length === 1 && c[0].ref?.at === 'edge' && c[0].place.kind === 'edge' && near(c[0].place.a.map((v, i) => (v + c[0].place.b[i]) / 2), [30, 10, 0]), 'straight edge: at its middle, along it: ' + JSON.stringify(c[0]?.place));
  await page.click('[data-sf-button]'); await page.check('[data-sf="points"]'); await page.click('[data-sf-button]');
  await page.keyboard.press('Escape');
  await click([60, 10, 0]);
  await addFromMenu();
  c = await conns();
  ok(c.length === 2 && c[1].ref?.at === 'vertex' && near(c[1].place.p, [60, 10, 0]), 'corner: on the vertex: ' + JSON.stringify(c[1]?.place));
  await shot('06-edge-corner');
  await page.click('[data-sf-button]'); await page.uncheck('[data-sf="points"]'); await page.click('[data-sf-button]');

  console.log('-- 10. a plate with two named connectors');
  const plateJson = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [80, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 8 });
    const b = S.newSketch(); S.addPoint(b, 20, 20); S.addPoint(b, 60, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 8, through: true });
    return P.toJSON(part);
  });
  await open(plateJson);
  await click([24, 8, -20]); await addFromMenu();
  await click([64, 8, -20]); await addFromMenu();
  await page.click('[data-connector-item="c1"]'); await setField('Name', 'seat');
  await page.click('[data-connector-item="c2"]'); await setField('Name', 'pivot');
  const kid = await pc(() => [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Suggested joint')?.htmlFor);
  await page.selectOption('#' + kid, 'revolute'); await page.waitForTimeout(200);
  c = await conns();
  ok(c.length === 2 && c[0].name === 'seat' && c[1].kind === 'revolute' && near(c[0].place.o, [20, 8, -20]) && near(c[1].place.o, [60, 8, -20]), 'plate: seat and pivot on the hole rims, pivot suggests revolute');
  const plate = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));

  console.log('-- 11. an assembly: a fastened joint, connector to connector');
  const asmText = await pc(async ([plate, br]) => {
    const A = await import('/assets/apps/partcraft/dev/assembly.js'), V = await import('/assets/apps/partcraft/dev/vec.js'), { P } = window.partcraft;
    const asm = A.newAssembly('Connector joints');
    A.insertPart(asm, P.readPart(JSON.parse(plate)));
    const one = A.insertPart(asm, P.readPart(JSON.parse(br)), { place: V.translation([10, 60, 0]) });
    A.insertPart(asm, null, { pid: one.part, place: V.translation([10, -60, 0]) });
    return A.toJSON(asm);
  }, [plate, saved]);
  const openAsm = async (text) => {
    await pc((t) => window.partcraft.openText(t, 'Connector joints.partcraft-asm.json'), text);
    if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await page.waitForTimeout(500); await settle(); await noRecover();
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
    await page.waitForTimeout(600);
  };
  const wait = async () => { await page.waitForTimeout(700); await settle(); await page.waitForTimeout(300); };
  await openAsm(asmText);
  const state = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  /** A connector of an instance as it is drawn: { o, z } in world coordinates. */
  const worldOf = (inst, id) => pc(async ([inst, id]) => {
    const AC = await import('/assets/apps/partcraft/dev/asm-connectors.js'), V = await import('/assets/apps/partcraft/dev/vec.js');
    const asm = window.partcraft.asm, i = asm.instances[inst], m = window.partcraft.view.instances.find((x) => x.id === i.id).matrix;
    const f = AC.connectorFrame(AC.connectorIn(asm.parts[i.part].part, id), null);
    return { o: V.applyMat(m, f.o), z: V.applyDir(m, f.z) };
  }, [inst, id]);
  const meet = async (a, ai, b, bi) => { const p = await worldOf(a, ai), q = await worldOf(b, bi); return { ok: near(p.o, q.o) && near(p.z, q.z.map((v) => -v)), words: p.o.map((v) => v.toFixed(3)) + ' / ' + q.o.map((v) => v.toFixed(3)) }; };
  const pickMark = async (inst, id) => { const [x, y] = await screen3d((await worldOf(inst, id)).o); await page.mouse.move(x, y); await page.waitForTimeout(150); const tag = await pc(() => { const e = document.querySelector('[data-asm-connector-tag]'); return e && !e.hidden ? e.textContent : ''; }); await page.mouse.click(x, y); await page.waitForTimeout(300); return tag; };
  const startJoint = async () => { await page.click('.pc-tools [data-cmd="asm-joint"]'); await page.waitForTimeout(300); };
  await startJoint();
  ok(await page.isVisible('[data-joint-connectors]') && +(await page.getAttribute('[data-joint-connectors]', 'data-joint-connectors')) === 10, 'joint started: the marks of all three parts are offered (10)');
  await shot('07-joint-marks');
  const tag = await pickMark(1, 'c2');
  ok(tag.includes('bolt A') && tag.includes('Bracket'), 'the mark names itself on hover: ' + tag);
  await pickMark(0, 'c1'); await wait();
  let as = await state();
  ok(as.joints.length === 1 && as.joints[0].type === 'rigid' && as.joints[0].a.con === 'c2' && as.joints[0].b.con === 'c1', 'a rigid joint on the two connectors: ' + JSON.stringify(as.joints[0] && [as.joints[0].type, as.joints[0].a, as.joints[0].b]));
  let mm = await meet(1, 'c2', 0, 'c1');
  ok(mm.ok, 'holes line up, faces together: ' + mm.words);
  const panel = () => pc(() => [...document.querySelectorAll('.pc-props-sub')].map((e) => e.textContent).join(' | '));
  ok((await panel()).includes('connector bolt A') && (await panel()).includes('connector seat'), 'the joint lists both connector names: ' + await panel());
  await page.click('.pc-tools [data-cmd="undo"]'); await wait();
  ok((await state()).joints.length === 0, 'one Undo takes the joint away');
  await page.click('.pc-tools [data-cmd="redo"]'); await wait();
  ok((await state()).joints.length === 1, 'Redo brings it back');

  console.log('-- 12. a revolute joint, suggested by the pivot');
  await startJoint();
  await pickMark(2, 'c2');
  await pickMark(0, 'c2'); await wait();
  as = await state();
  ok(as.joints.length === 2 && as.joints[1].type === 'revolute' && as.joints[1].b.con === 'c2', 'revolute, because the connector suggests it');
  mm = await meet(2, 'c2', 0, 'c2');
  ok(mm.ok, 'its holes line up: ' + mm.words);
  const angle = page.locator('[data-joint-value="angle"]').first();
  await angle.fill('40'); await angle.press('Enter'); await wait();
  mm = await meet(2, 'c2', 0, 'c2');
  ok(mm.ok && (await state()).joints[1].angle === 40, 'turned to 40 degrees it stays on the pivot');
  await shot('08-joined');

  console.log('-- 13. move the connector in the part');
  const before2 = await worldOf(1, 'c3');
  const editBracket = async () => {
    const id = (await state()).instances[1].id;
    if (!await page.isVisible(`[data-inst="${id}"]`)) await page.click('[data-twist]');   // copies of one part are folded into one row
    await page.click(`[data-inst="${id}"]`);
    await page.click('.pc-tools [data-cmd="asm-edit"]'); await wait();
  };
  const back = async () => { await page.click('.pc-tools [data-cmd="asm-back"]'); await wait(); };
  await editBracket();
  await page.click('[data-connector-item="c2"]'); await setField('Offset', '6');
  await back();
  mm = await meet(1, 'c2', 0, 'c1');
  const after2 = await worldOf(1, 'c3');
  ok(mm.ok && Math.abs(Math.hypot(...after2.o.map((v, i) => v - before2.o[i])) - 6) < 1e-3, 'the assembly follows: the bracket moved 6 mm, the connectors still meet');
  await page.click('.pc-tools [data-cmd="undo"]'); await wait();
  const undone = await worldOf(1, 'c3');
  ok(near(undone.o, before2.o), 'one Undo puts the part and the assembly back');
  await page.click('.pc-tools [data-cmd="redo"]'); await wait();

  console.log('-- 14. save and reopen');
  const asmSaved = await pc(async () => (await import('/assets/apps/partcraft/dev/assembly.js')).toJSON(window.partcraft.asm));
  const was2 = await state(), pos = await worldOf(2, 'c3');
  await openAsm(asmSaved);
  as = await state();
  ok(JSON.parse(asmSaved).version === 31 && JSON.stringify(as.joints) === JSON.stringify(JSON.parse(asmSaved).joints) && as.joints.length === was2.joints.length, 'the same two joints after reopening (file version 31)');
  ok(near((await worldOf(2, 'c3')).o, pos.o) && (await meet(1, 'c2', 0, 'c1')).ok, 'parts in the same places');

  console.log('-- 15. delete the connector in the part');
  await editBracket();
  await page.click('[data-connector-item="c2"]');
  await page.click('[data-connector-delete="c2"]'); await page.waitForTimeout(200);
  await back();
  as = await state();
  const jid1 = as.joints[0].id;
  await page.click(`[data-joint="${jid1}"]`); await page.waitForTimeout(300);
  const said = await pc(() => document.body.innerText);
  ok(said.includes('the connector "bolt A" is no longer on the part') && (await panel()).includes('connector bolt A (deleted)'), 'the joint reports its lost end by name');
  ok(as.joints.length === 2, 'both joints are kept');
  await shot('09-lost-end');
  await page.click('.pc-tools [data-cmd="undo"]'); await wait();
  ok((await meet(1, 'c2', 0, 'c1')).ok, 'Undo brings the connector back and the joint holds again');
  ok(problems.length === 0, 'no console or page errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`429 lines set aside: ${limited}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

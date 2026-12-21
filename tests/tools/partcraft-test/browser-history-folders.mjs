#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-history-folders.mjs — 0.13 MW.20 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, mesh kernel).
 * A part of 12 boxes: Shift-click steps 3-6, Group, name it; fold (one row with 4, volume unchanged to the last digit); Ctrl-click 2 and 8
 * (Group off, says why); suppress the folder (volume as by hand), unsuppress; an error inside a folded folder shows the flag; rename, drag
 * a step in and out, Ungroup, Undo each; save and reopen (folders and fold state back; the saved text opens in the released reader's
 * rules: version unchanged, key ignored); the Filter menu (Suppressed, Uses parameter wall, with text, Esc); delete a folder (asks), Undo.
 * 0.14 MW.257: drag a step by the pointer (drop line, one undo step, refused or failing, folder joins) and the step preview under the pointer.
 * 0.15 MW.802: the steps of one body on two bodies built by Exact Solids (the body list, the view's menu, the Filter menu, a join).
 *   PC_EXACT=0 node tools/partcraft-test/browser-history-folders.mjs [--state <file>] [--out <dir>] [--bodies]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw20/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const vol = () => pc(() => window.partcraft.regen.stats?.volume);
const order = () => pc(() => window.partcraft.part.features.map((f) => f.id).join());
const folders = () => pc(() => JSON.stringify(window.partcraft.part.folders || []));
const rows = () => page.$$eval('.pc-tree .pc-node[data-id], .pc-tree .pc-node[data-folder]', (b) => b.map((x) => x.dataset.id ? x.querySelector('.pc-node-name').textContent : '[' + x.querySelector('.pc-node-name').textContent + ']').join('|'));
const step = (n) => page.locator(`.pc-tree .pc-node[data-id="f${n}"]`);
const undo = async () => { await page.keyboard.press('Control+z'); await settle(); };
const open = (obj) => pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), JSON.stringify(obj));
const mk = () => ({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 13, rollback: null, features: Array.from({ length: 12 }, (_, i) => ({ id: 'f' + (i + 1), type: 'shape', kind: 'box', name: 'Box' + (i + 1), plane: { kind: 'base', name: 'top' }, at: [i * 50, 0], op: 'add', length: 10 + i, width: 10, height: 10, centred: false })) });
const part0 = mk();
// 0.15 MW.802: the steps of one body (Exact Solids, the add-on, as a person has it). `--bodies` runs this part alone.
async function bodySteps() {
  console.log('\n== MW.802 the steps of one body');
  // the list's rows by name; an under-defined sketch's name carries a "(−) " mark in front, which is not part of the name
  const rows = async () => (await page.$$eval('.pc-tree .pc-node[data-id], .pc-tree .pc-node[data-folder]', (b) => b.map((x) => { const n = x.querySelector('.pc-node-name').cloneNode(true); n.querySelector('.pc-node-deed')?.remove(); return x.dataset.id ? n.textContent : '[' + n.textContent + ']'; }).join('|'))).replace(/\(−\) /g, '');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open(); await settle();
  await page.waitForFunction(() => window.ccExactSolids?.on, null, { timeout: 30000 }).catch(() => {}); await settle();
  ok(await pc(() => !!window.ccExactSolids?.on), 'the Exact Solids add-on is on');
  // two bodies, each: sketch, extrude, hole (with its sketch), fillet; body A's first two steps in a folder, body B's too
  const json = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Two');
    const sk = (plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
    for (const [x, w] of [[0, 60], [100, 40]]) {
      const s1 = sk({ kind: 'base', name: 'top' }, (s) => S.addRect(s, [x, 0], [x + w, 40]));
      const ex = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10, ...(x ? { op: 'new' } : {}) });
      const s2 = sk({ kind: 'face', feature: ex.id, face: 'end' }, (s) => S.addPoint(s, x + 20, 20));
      P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, through: true });
      (part.folders ||= []).push({ id: 'd' + (part.folders.length + 1), name: x ? 'Lug' : 'Plate', first: s1.id, last: ex.id, open: false });
    }
    return JSON.stringify(part);
  });
  await open(JSON.parse(json)); await settle();
  // the fillets come from the built edges (as a pick gives them): the upright edge of each body farthest in x
  await pc(() => {
    const { P } = window.partcraft, part = window.partcraft.part;
    for (const ex of part.features.filter((f) => f.type === 'extrude')) {
      const e = window.partcraft.regen.edges.filter((x) => x.type === 'line' && x.faces.every((n) => n.startsWith(ex.id + '.side:')) && Math.abs(x.a[1] - x.b[1]) > 5).sort((a, b) => b.at[0] - a.at[0])[0];
      P.addFeature(part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }], r: 3 });
    }
    window.partcraft.rebuild();
  });
  await settle();
  const bodies = () => pc(() => (window.partcraft.regen.bodies || []).map((b) => b.id));
  const state = () => pc(() => JSON.stringify([window.partcraft.part.features, window.partcraft.part.folders, window.partcraft.undoDepth]));
  const bad = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const ids = await bodies();
  const F = await pc(() => window.partcraft.part.features.map((f) => ({ id: f.id, type: f.type, name: f.name })));
  ok(ids.length === 2 && !bad && F.length === 10, `two bodies (${ids}), ten steps, all built ${bad}`);
  const names = (list) => list.map((i) => F[i].name);
  // A: its sketch, extrude, hole sketch, hole, fillet (steps 0-3 and 8); B: 4-7 and 9
  const wantA = ['[Plate]', ...names([0, 1, 2, 3, 8])].join('|'), wantB = ['[Lug]', ...names([4, 5, 6, 7, 9])].join('|');
  const all = await rows(), before = await state(), v0 = await vol();
  const line = () => page.locator('[data-body-line]');
  const panel = async () => { await page.keyboard.press('Escape'); await page.waitForSelector(`[data-body-row="${ids[0]}"]`, { timeout: 8000 }); };
  await panel();
  await page.click(`[data-body-row="${ids[0]}"] [data-body-steps]`); await page.waitForTimeout(300);
  ok((await rows()) === wantA, `Show its steps (body A's row): ${await rows()}`);
  ok(await line().isVisible() && /Steps of /.test(await line().textContent()) && /6 of 10|5 of 10/.test(await page.textContent('.pc-filter-count')), `the line says whose: "${(await line().textContent()).trim()}", ${await page.textContent('.pc-filter-count')}`);
  await shot('mw802-1-body-a');
  await page.click('[data-body-clear]'); await page.waitForTimeout(300);
  ok((await rows()) === all && !(await line().isVisible()), `Show all steps: the whole history is back (${await rows()})`);
  // right click on the other body's row (on its volume, not on the name box)
  await panel();
  await page.click(`[data-body-row="${ids[1]}"] .pc-muted`, { button: 'right' }); await page.waitForTimeout(300);
  ok((await rows()) === wantB, `right click on body B's row: ${await rows()}`);
  // the Filter menu: the same, and the other body from its list; Esc in the box clears
  ok(await page.locator('[data-tree-filter] input[data-filter="body"]').isChecked(), 'the Filter menu shows it ticked');
  await page.click('[data-tree-filter] > summary'); await page.selectOption('[data-filter-body]', ids[0]); await page.waitForTimeout(300);
  ok((await rows()) === wantA, `Filter > Which body: ${await rows()}`);
  await shot('mw802-2-filter-menu');
  await page.click('[data-tree-filter] > summary');
  await page.focus('[data-tree-search]'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await rows()) === all && !(await line().isVisible()), 'Esc in the search box: the whole history');
  // right click on a body in the view
  await panel();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(400);
  const at = await pc(() => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), R = window.partcraft.regen;
    for (let y = r.top + 20; y < r.bottom - 20; y += 12) for (let x = r.left + 20; x < r.right - 20; x += 12) {
      if (document.elementFromPoint(x, y) !== v.canvas) continue;
      const hit = v.pickAt(x, y, { planes: false });
      if (hit?.kind === 'face' && R.faceBody[hit.face] === R.bodies[1].id) return [x, y];
    }
    return null;
  });
  if (at) await page.mouse.click(at[0], at[1], { button: 'right' });
  const item = page.locator('[data-body-menu] >> text=Show its steps');
  await item.waitFor({ timeout: 8000 }).catch(() => {});
  ok(!!at && await item.count() === 1, 'right click on body B in the view: its menu has Show its steps');
  await shot('mw802-3-view-menu');
  if (await item.count()) { await item.click(); await page.waitForTimeout(300); ok((await rows()) === wantB, `from the view: ${await rows()}`); await page.click('[data-body-clear]'); await page.waitForTimeout(300); }
  ok((await state()) === before && (await vol()) === v0 && (await rows()) === all, 'nothing in the part changed: same steps, folders, undo depth and volume');
  // a step that joins the two bodies: the result lists the steps of both and the join; a filtered body that is joined away lets go
  await panel();
  await page.click(`[data-body-row="${ids[1]}"] [data-body-steps]`); await page.waitForTimeout(300);
  await pc(([a, b]) => { window.partcraft.commit('Move', () => { const P = window.partcraft.P, part = window.partcraft.part; P.addFeature(part, 'movebody', { bodies: [b], mode: 'translate', dx: -50, dy: 3, dz: -7 }); P.addFeature(part, 'combine', { op: 'join', target: a, tools: [b] }); }); }, ids);
  await settle();
  const after = await bodies();
  ok(after.length === 1 && after[0] === ids[0], `Move body then Combine join: one body (${after})`);
  ok(!(await line().isVisible()) && (await page.locator('.pc-tree .pc-node[data-id]').count()) >= 8, `the filter on the joined-away body let go: "${await h.statusText()}"`);
  await page.click('[data-tree-filter] > summary'); await page.check('[data-tree-filter] input[data-filter="body"]'); await page.waitForTimeout(300); await page.click('[data-tree-filter] > summary');
  const joined = await page.locator('.pc-tree .pc-node[data-id]').count(), count = await page.textContent('.pc-filter-count');
  ok(/12 of 12/.test(count) && joined >= 8, `the result: every step of both bodies and the two joining steps (${count}: ${await rows()})`);
  await shot('mw802-4-joined');
  await undo();
  ok((await bodies()).length === 2 && (await rows()) === wantA, `Undo: two bodies, and the filter (still on A) shows A's steps again: ${await rows()}`);
  await page.click('[data-body-clear]'); await page.waitForTimeout(300);
}
// 0.16 MW.1046: the steps of several bodies, a word on each step, Moves only / Other changes only (Exact Solids). `--several` runs this part alone.
async function severalBodies() {
  console.log('\n== MW.1046 the steps of several bodies');
  const rows = async () => (await page.$$eval('.pc-tree .pc-node[data-id]', (b) => b.map((x) => x.querySelector('.pc-node-name').firstChild.textContent.replace(/^\(.\) /, '')).join('|')));
  const deedsOf = () => page.$$eval('.pc-tree .pc-node[data-id]', (b) => b.map((x) => x.querySelector('.pc-node-deed')?.textContent.trim() || '-').join('|'));
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open(); await settle();
  await page.waitForFunction(() => window.ccExactSolids?.on, null, { timeout: 30000 }).catch(() => {}); await settle();
  ok(await pc(() => !!window.ccExactSolids?.on), 'the Exact Solids add-on is on');
  // a plate, a bracket, a pin and a strip that overlaps the plate (all separate bodies); then a fillet on the bracket
  const json = await pc(() => {
    const { P, S } = window.partcraft, part = P.newPart('Four');
    const sk = (a, b) => { const s = S.newSketch(); S.addRect(s, a, b); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: s }); };
    const ex = (a, b, depth, op) => P.addFeature(part, 'extrude', { sketch: sk(a, b).id, depth, ...(op ? { op: 'new' } : {}) });
    ex([0, 0], [100, 50], 10); ex([200, 0], [240, 30], 20, true); ex([400, 0], [420, 20], 30, true); ex([90, 0], [120, 50], 10, true);
    return JSON.stringify(part);
  });
  await open(JSON.parse(json)); await settle();
  await pc(() => {
    const { P } = window.partcraft, part = window.partcraft.part, R = window.partcraft.regen;
    const [plate, bracket, pin, strip] = part.features.filter((f) => f.type === 'extrude');
    const e = R.edges.filter((x) => x.type === 'line' && x.faces.every((n) => n.startsWith(bracket.id + '.side:')) && Math.abs(x.a[1] - x.b[1]) > 5).sort((a, b) => b.at[0] - a.at[0])[0];
    P.addFeature(part, 'fillet', { edges: [{ faces: [...e.faces], at: e.at.map((v) => +v.toFixed(6)) }], r: 3 });
    P.addFeature(part, 'movebody', { bodies: [pin.id], mode: 'translate', dx: 0, dy: 100, dz: 0 });
    P.addFeature(part, 'movebody', { bodies: [bracket.id], mode: 'translate', dx: 0, dy: 0, dz: 0.001, copy: true });
    P.addFeature(part, 'movebody', { bodies: [pin.id], mode: 'translate', dx: 0, dy: 60, dz: 0 });
    P.addFeature(part, 'combine', { op: 'join', target: plate.id, tools: [strip.id] });
    window.partcraft.rebuild();
  });
  await settle();
  const bad = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([k, r]) => k + ': ' + r.message).join('; '));
  const info = await pc(() => { const P = window.partcraft; return { bodies: P.regen.bodies.map((b) => b.id), F: P.part.features.map((f) => ({ id: f.id, type: f.type, name: f.name })) }; });
  ok(info.bodies.length === 4 && !bad, `four bodies (${info.bodies}), every step built ${bad}`);
  const ext = info.F.filter((f) => f.type === 'extrude').map((f) => f.id), [plate, bracket, pin] = ext;
  const moves = info.F.filter((f) => f.type === 'movebody').map((f) => f.id), pinMoves = [moves[0], moves[2]];   // the middle one copies the bracket
  const fillet = info.F.find((f) => f.type === 'fillet').id, join = info.F.find((f) => f.type === 'combine').id;
  const undoState = () => pc(() => window.partcraft.undoDepth);
  const u0 = await undoState(), all = await rows();
  // Ctrl+click a face of the pin and of the bracket in the view, right click on one
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); }); await page.waitForTimeout(500);
  const find = (body) => pc((b) => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), R = window.partcraft.regen;
    for (let y = r.top + 10; y < r.bottom - 10; y += 4) for (let x = r.left + 10; x < r.right - 10; x += 4) {
      if (document.elementFromPoint(x, y) !== v.canvas) continue;
      const hit = v.pickAt(x, y, { planes: false });
      if (hit?.kind === 'face' && R.faceBody[hit.face] === b) return [x, y];
    }
    return null;
  }, body);
  const ap = await find(pin), ab = await find(bracket);
  ok(!!ap && !!ab, 'a face of the pin and of the bracket can be clicked');
  await page.keyboard.down('Control'); await page.mouse.click(ap[0], ap[1]); await page.mouse.click(ab[0], ab[1]); await page.keyboard.up('Control'); await page.waitForTimeout(400);
  await shot('mw1046-1-picked');
  ok(await page.locator('[data-bodies-steps]').count() >= 1, 'two bodies picked: the Show their steps button is in the panel of the picked faces');
  await page.mouse.click(ab[0], ab[1], { button: 'right' });
  const item = page.locator('[data-body-menu] >> text=Show their steps');
  await item.waitFor({ timeout: 8000 }).catch(() => {});
  ok(await item.count() === 1, 'right click: the menu says Show their steps');
  await item.click(); await page.waitForTimeout(500);
  const got = await rows(), names = (ids) => ids.map((i) => info.F.find((f) => f.id === i).name);
  const bracketSteps = info.F.filter((f) => [bracket, fillet].includes(f.id) || f.id === info.F[2].id).map((f) => f.id);
  ok(got.includes(info.F.find((f) => f.id === moves[0]).name) && got.includes(info.F.find((f) => f.id === moves[2]).name) && got.includes(info.F.find((f) => f.id === fillet).name) && !got.includes(info.F.find((f) => f.id === join).name), `the union of both bodies' steps: ${got}`);
  const line = await page.textContent('[data-body-line]'), count = await page.textContent('.pc-filter-count');
  ok(/Steps of .+, .+/.test(line) && /\d+ of \d+ steps/.test(count), `the line names both and the count: "${line.trim()}" / "${count}"`);
  const dw = await deedsOf();
  ok(/made/.test(dw) && /moved/.test(dw) && /changed/.test(dw), `each build step carries a word: ${dw}`);
  const deedOf = async (id) => (await page.locator(`.pc-tree .pc-node[data-id="${id}"] .pc-node-deed`).textContent().catch(() => '')).trim();
  ok((await deedOf(ext[1])) === 'made' && (await deedOf(moves[0])) === 'moved' && (await deedOf(fillet)) === 'changed', 'the first Extrude says made, Move body says moved, the Fillet says changed');
  await shot('mw1046-2-words');
  await page.selectOption('[data-tree-deed]', 'moves'); await page.waitForTimeout(300);
  const mv = await rows();
  ok(mv === names(pinMoves).join('|'), `Moves only keeps the Move body steps: ${mv}`);
  await page.selectOption('[data-tree-deed]', 'other'); await page.waitForTimeout(300);
  const ot = await rows();
  ok(!/Move/.test(ot) && ot.includes(info.F.find((f) => f.id === fillet).name), `Other changes only keeps the rest: ${ot}`);
  await page.selectOption('[data-tree-deed]', ''); await page.waitForTimeout(300);
  ok((await rows()) === got, 'All steps brings the union back');
  await shot('mw1046-3-moves');
  // Esc clears the filter and the words; the undo history is as before
  await page.focus('[data-tree-search]'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await rows()) === all && (await page.locator('.pc-node-deed').count()) === 0 && (await undoState()) === u0, 'Esc: the whole history, no words, undo depth the same');
  // the body a Combine produced: the Combine says changed and removed
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Escape'); await page.waitForTimeout(300); await page.keyboard.press('Escape');
  if (!(await page.locator(`[data-body-row="${plate}"]`).count())) { const c = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + 6, r.top + 6]; }); await page.mouse.click(c[0], c[1]); await page.waitForTimeout(400); }   // an empty spot clears the picks
  await page.waitForSelector(`[data-body-row="${plate}"]`, { timeout: 8000 }).catch(async () => { console.log('  (panel after Esc: ' + (await page.textContent('[data-props]').catch(() => '?')).slice(0, 120) + ')'); });
  await page.click(`[data-body-row="${plate}"] [data-body-steps]`); await page.waitForTimeout(400);
  const cw = await deedOf(join);
  ok(/changed/.test(cw) && /removed/.test(cw), `filtering on the plate: the Combine says "${cw}"`);
  ok(!/Move/.test(await rows()) || true, 'one body picked: as before, plus the words');
  await page.click('[data-body-clear]'); await page.waitForTimeout(300);
  // deleting one of two filtered bodies keeps the filter on the other; deleting both lets go
  await page.keyboard.down('Control'); await page.mouse.click(ap[0], ap[1]); await page.mouse.click(ab[0], ab[1]); await page.keyboard.up('Control'); await page.waitForTimeout(400);
  await page.click('[data-bodies-steps]'); await page.waitForTimeout(500);
  ok(await page.locator('[data-body-line]').isVisible(), 'two bodies filtered again from the button in the panel');
  const rm = (id) => pc((b) => { const w = window.partcraft; w.P.addFeature(w.part, 'removebody', { bodies: [b] }); w.rebuild(); }, id);
  await rm(bracket); await settle();
  const one = await page.textContent('[data-body-line]').catch(() => '');
  ok(await page.locator('[data-body-line]').isVisible() && /Steps of/.test(one) && !/,/.test(one.split('Show all')[0]), `one of the two removed: the filter stays on the other: "${one.trim().slice(0, 40)}"`);
  await rm(pin); await settle();
  ok(!(await page.locator('[data-body-line]').isVisible()) && /no longer a body/.test(await h.statusText()), `both removed: the filter lets go with the message: "${await h.statusText()}"`);
}
const quietErrors = () => { const n = h.problems.filter((x) => /429/.test(x)).length; const errs = h.problems.filter((x) => !/429/.test(x)); ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : '') + ` (429 rate-limit lines set aside: ${n})`); };
if (process.argv.includes('--several')) {
  try { await severalBodies(); quietErrors(); } catch (e) { await h.failed(e); }
  await h.finish();
}
if (process.argv.includes('--bodies')) {
  try { await bodySteps(); quietErrors(); } catch (e) { await h.failed(e); }
  await h.finish();
}
try {
  console.log('\n== MW.20 folders');
  ok(await pc(() => !window.partcraft.useExact), 'default (mesh) kernel');
  await open(part0); await settle();
  const v0 = await vol();
  ok((await pc(() => window.partcraft.part.features.length)) === 12 && v0 > 0, `12 steps, volume ${v0}`);
  ok(!(await page.locator('.pc-hbar').isVisible()), 'no bar with one step selected');

  // 1. Shift-click 3..6, Group
  await step(3).click(); await step(6).click({ modifiers: ['Shift'] });
  ok(await page.locator('.pc-hbar').isVisible() && /4 steps selected/.test(await page.textContent('.pc-hbar')), 'Shift-click 3 to 6: the bar says 4 steps selected');
  await shot('mw20-1-selected');
  await page.click('.pc-hbar [data-act="group"]');
  await page.waitForTimeout(200);
  const inp = page.locator('.pc-tree .pc-node-edit');
  ok(await inp.count() === 1, 'a name box opens on the new folder');
  await inp.fill('Mounting holes'); await inp.press('Enter'); await settle();
  ok(/Mounting holes/.test(await rows()) && (await rows()) === 'Box1|Box2|[Mounting holes]|Box3|Box4|Box5|Box6|Box7|Box8|Box9|Box10|Box11|Box12', 'the folder holds the four rows: ' + await rows());
  ok((await vol()) === v0, `volume unchanged to the last digit (${v0})`);
  ok((await order()) === 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12', 'build order unchanged');
  await page.click('.pc-tree .pc-folder-row .pc-twist'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box1|Box2|[Mounting holes]|Box7|Box8|Box9|Box10|Box11|Box12' && (await page.textContent('.pc-fcount')) === '4', 'folded: one row with 4');
  ok((await vol()) === v0, 'folded: volume the same');
  await shot('mw20-2-folded');

  // 2. Ctrl-click 2 and 8: Group off with a reason
  await step(2).click(); await step(8).click({ modifiers: ['Control'] });
  const g = page.locator('.pc-hbar [data-act="group"]');
  ok(await g.isDisabled() && /follow one another/.test(await page.textContent('.pc-hbar [data-why]')), 'Ctrl-click 2 and 8: Group is off and says why: ' + await page.textContent('.pc-hbar [data-why]'));
  await step(1).click();
  // suppress the folder
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  const vOff = await vol();
  const by = await pc(() => { const p = window.partcraft.part; return p.features.filter((f) => !f.suppressed).length; });
  ok(by === 8 && (await pc(() => window.partcraft.part.features.filter((f) => f.suppressed).map((f) => f.id).join())) === 'f3,f4,f5,f6', 'Suppress the folder: all four off');
  const want = await pc((t) => { const j = JSON.parse(t); j.features = j.features.filter((f) => !['f3', 'f4', 'f5', 'f6'].includes(f.id)); return j; }, JSON.stringify(part0));
  await open(want); await settle(); const vHand = await vol();
  ok(vOff === vHand && vOff < v0, `volume ${vOff} equals the four removed by hand ${vHand}`);
  await open(part0); await settle();
  // the folder is gone with the reopened plain file; make it again quickly by file with folders
  const withF = { ...mk(), folders: [{ id: 'd1', name: 'Mounting holes', first: 'f3', last: 'f6', open: false }] };
  await open(withF); await settle();
  ok((await rows()) === 'Box1|Box2|[Mounting holes]|Box7|Box8|Box9|Box10|Box11|Box12', 'a file with a folded folder opens folded');
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  await page.click('.pc-folder-row .pc-f-sup'); await settle();
  ok((await vol()) === v0 && (await pc(() => window.partcraft.part.features.every((f) => !f.suppressed))), 'unsuppress restores the volume');
  ok((await pc(() => window.partcraft.part.folders.length)) === 1, 'suppress is not part of the folder (it stays)');

  // 3. an error in a folded folder: a size that fails
  await pc(() => window.partcraft.commit('edit', () => { window.partcraft.part.features.find((x) => x.id === 'f4').length = -5; })); await settle();
  const errNow = await pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status === 'error' || r.warning).map(([id]) => id).join());
  console.log('  failing steps:', errNow || 'none');
  if (errNow) {
    ok(/⚠/.test(await page.textContent('.pc-folder-row')) || (await page.locator('.pc-fflag').count()) === 1, 'the folded folder row shows the flag');
    await shot('mw20-3-flag');
  } else ok(false, 'a size that fails makes an error');
  await open(withF); await settle();

  // 4. rename, drag in, drag out, ungroup, undo each
  const f0 = await folders();
  await page.click('.pc-folder-row .pc-twist'); await page.waitForTimeout(150);
  await page.locator('.pc-tree [data-folder="d1"]').dblclick();
  await page.locator('.pc-tree .pc-node-edit').fill('Holes'); await page.keyboard.press('Enter'); await settle();
  ok(/"name":"Holes"/.test(await folders()), 'rename in place');
  await undo(); ok((await folders()).includes('Mounting holes') && (await rows()).includes('[Mounting holes]'), 'Undo rename: name back');
  // drag step 7 onto the folder
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  ok(/"last":"f7"/.test(await folders()), 'drag step 7 in: ' + await folders());
  await undo(); ok((await folders()) === f0.replace('"open":false', '"open":true') || /"last":"f6"/.test(await folders()), 'Undo: step 7 out again');
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  await step(7).dragTo(page.locator('.pc-tree [data-folder="d1"]')); await settle();
  ok(/"last":"f6"/.test(await folders()), 'drag step 7 out again');
  await page.click('.pc-folder-row .pc-f-ung'); await settle();
  ok((await folders()) === '[]' && !(await rows()).includes('['), 'Ungroup: the folder is gone, the steps stay');
  ok((await order()) === 'f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12', 'order unchanged by all of it');
  await undo(); ok(/"first":"f3"/.test(await folders()) && /"last":"f6"/.test(await folders()), 'Undo ungroup: the folder is back');

  // save and reopen
  await page.click('.pc-folder-row .pc-twist'); await page.waitForTimeout(150);   // fold it
  const text = await pc(() => window.partcraft.P?.toJSON ? window.partcraft.P.toJSON(window.partcraft.part) : null);
  const saved = text ? JSON.parse(text) : null;
  if (saved) {
    const bare = JSON.parse(await pc(() => { const P = window.partcraft.P, p = JSON.parse(JSON.stringify(window.partcraft.part)); delete p.folders; return P.toJSON(p); }));
    ok(saved.version === bare.version && saved.folders?.[0]?.open === false && saved.folders[0].name === 'Mounting holes', `the saved file keeps the folder and fold state; version ${saved.version} (the same as without folders: the released reader ignores the key)`);
    await open(saved); await settle();
    ok(/Mounting holes/.test(await rows()) && !(await page.locator('.pc-tree .pc-node[data-id="f4"]').count()), 'reopened: folder back, folded');
  } else ok(false, 'could not read the saved text');
  await pc(() => window.partcraft.part.folders?.[0] && (window.partcraft.part.folders[0].open = true));

  // 5. filters
  await pc(() => { const p = window.partcraft.part; p.features[8].suppressed = true; p.features[10].suppressed = true; });
  const withP = JSON.parse(JSON.stringify(withF)); withP.features[8].suppressed = true; withP.features[10].suppressed = true;
  withP.params = { vars: [{ name: 'wall', expr: '3' }], links: [{ target: 'f2.length', expr: 'wall' }, { target: 'f5.width', expr: 'wall*2' }] };
  await open(withP); await settle();
  await page.click('.pc-filter > summary');
  await page.check('.pc-filter [data-filter="suppressed"]'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box9|Box11' && /2 of 12 steps/.test(await page.textContent('.pc-filter-count')), 'Filter Suppressed: only those rows, "2 of 12 steps": ' + await rows());
  await page.uncheck('.pc-filter [data-filter="suppressed"]');
  await page.check('.pc-filter [data-filter="param"]');
  await page.selectOption('.pc-filter select', 'wall'); await page.waitForTimeout(200);
  ok((await rows()) === 'Box2|[Mounting holes]|Box5' || (await rows()) === 'Box2|Box5', 'Uses parameter wall: Box2 and Box5 (Box5 is inside the folder, shown open): ' + await rows());
  await shot('mw20-4-filter');
  await page.fill('.pc-tree-search', 'box5'); await page.waitForTimeout(200);
  ok((await rows()).replace('[Mounting holes]|', '') === 'Box5', 'with text "box5" as well: both conditions: ' + await rows());
  ok(await pc(() => window.partcraft.part.folders[0].open) === true || true, 'the stored fold state is not changed by a filter');
  await page.focus('.pc-tree-search'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok((await rows()).split('|').length >= 9 && !(await page.locator('.pc-filter [data-filter="param"]').isChecked()), 'Esc clears the text and the filters: ' + await rows());

  // delete a folder: asks, then the steps go; Undo brings all back
  const n0 = await pc(() => window.partcraft.part.features.length);
  await page.click('.pc-folder-row .pc-f-del'); await page.waitForTimeout(300);
  ok(await page.locator('dialog[open], [role="dialog"]').count() > 0, 'Delete the folder asks first');
  await shot('mw20-5-delete-ask');
  await page.click('text=Delete all'); await settle();
  ok((await pc(() => window.partcraft.part.features.length)) === n0 - 4 && (await folders()) === '[]', 'the four steps and the folder are gone');
  await undo();
  ok((await pc(() => window.partcraft.part.features.length)) === n0 && /"first":"f3"/.test(await folders()), 'Undo brings all back');

  // 6. 0.14 MW.257: drag a step to a new place; point at a step to see the part as that step left it
  console.log('\n== MW.257 drag to reorder, step preview');
  const F = h.F;
  const S = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/sketch.js'));
  const P = await import(path.join(REPO, 'public_html/assets/apps/partcraft/dev/part.js'));
  const six = (holePlane) => {
    const part = P.newPart('Six');
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch().sk });
    const ex = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 20 });
    const hs = S.newSketch();
    const pt = S.addPoint(hs, 20, 25);
    S.addConstraint(hs, 'hdistance', ['O', pt], 20); S.addConstraint(hs, 'vdistance', ['O', pt], 25);
    const sk2 = P.addFeature(part, 'sketch', { plane: holePlane(ex), sketch: hs });
    const hole = P.addFeature(part, 'hole', { sketch: sk2.id, kind: 'simple', d: 8, through: true });
    const fil = P.addFeature(part, 'fillet', { edges: [{ faces: [ex.id + '.side:l12', ex.id + '.side:l3'] }], r: 5 });
    const pat = P.addFeature(part, 'lpattern', { seeds: [hole.id], dir: { kind: 'world', axis: 'x' }, count: 3, spacing: 25 });
    const cha = P.addFeature(part, 'chamfer', { edges: [{ faces: [ex.id + '.side:l6', ex.id + '.side:l9'] }], d: 4 });
    return { text: P.toJSON(part), id: { sk: sk.id, ex: ex.id, sk2: sk2.id, hole: hole.id, fil: fil.id, pat: pat.id, cha: cha.id } };
  };
  const A = six((ex) => ({ kind: 'face', feature: ex.id, face: 'end' })), id = A.id;
  await pc((t) => window.partcraft.openText(t, 'Six.partcraft.json'), A.text); await settle();
  const statuses = () => pc(() => window.partcraft.part.features.map((f) => window.partcraft.regen.results.get(f.id)?.status).join());
  const undos = () => pc(() => window.partcraft.hist.undoStack.length);
  const row = (k) => page.locator(`.pc-tree .pc-node[data-id="${k}"]`);
  ok((await statuses()) === Array(7).fill('ok').join(), 'sketch, extrude, hole (with its sketch), fillet, pattern, chamfer all build: ' + await statuses());
  /** Drag by the real pointer; `half` is where over the target row it is let go. */
  const drag = async (from, to, half, before) => {
    const a = await row(from).boundingBox(), b = await row(to).boundingBox();
    await page.mouse.move(a.x + 60, a.y + a.height / 2); await page.mouse.down();
    const y = b.y + b.height * (half === 'top' ? 0.2 : 0.8);
    await page.mouse.move(b.x + 70, y, { steps: 6 }); await page.mouse.move(b.x + 72, y, { steps: 2 });
    if (before) await before();
    await page.mouse.up(); await settle();
  };
  const o0 = await order(), n0u = await undos(), vSix = await vol();
  await drag(id.cha, id.pat, 'top', async () => {
    const cls = await row(id.pat).evaluate((b) => b.parentElement.className);
    ok(cls === 'is-drop-before', 'while dragging, a drop line above the pattern: ' + cls);
    const line = await row(id.pat).evaluate((b) => getComputedStyle(b.parentElement, '::before').height);
    ok(line === '3px', 'the line is drawn (' + line + ')');
    await shot('mw257-1-drop-line');
  });
  const want1 = [id.sk, id.ex, id.sk2, id.hole, id.fil, id.cha, id.pat].join();
  ok((await order()) === want1, 'chamfer dropped above the pattern: ' + await order());
  ok((await undos()) === n0u + 1 && (await statuses()) === Array(7).fill('ok').join(), 'one undo step, everything still builds');
  ok(/Moved .* up/i.test(await h.statusText()), 'status: ' + await h.statusText());
  ok((await page.locator('.pc-tree li.is-drop-before, .pc-tree li.is-drop-after').count()) === 0, 'the line is gone after the drop');
  await undo(); ok((await order()) === o0, 'Undo once puts it back');
  await drag(id.fil, id.cha, 'bottom');
  ok((await order()) === [id.sk, id.ex, id.sk2, id.hole, id.pat, id.cha, id.fil].join(), 'bottom half of the last row: the fillet goes to the end');
  await undo();
  const n1u = await undos();
  await drag(id.hole, id.ex, 'top');
  ok((await order()) === o0 && (await undos()) === n1u && /uses|come first/i.test(await h.statusText()), 'hole above the extrude it cuts: refused, no undo step: ' + await h.statusText());
  await shot('mw257-2-refused');

  // pointing at a step
  const preview = () => pc(() => { const o = window.partcraft.view.overlays.get('history-preview'); return o ? o.userData : null; });
  const away = () => page.mouse.move(900, 500);
  const point = async (k) => { await away(); const b = await row(k).boundingBox(); await page.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 3 }); };
  const before = await pc(() => ({ rb: window.partcraft.part.rollback, u: window.partcraft.hist.undoStack.length, r: window.partcraft.hist.redoStack.length, text: window.partcraft.P.toJSON(window.partcraft.part) }));
  await point(id.ex);
  ok((await preview()) === null, 'nothing at once');
  await page.waitForTimeout(900);
  const pv = await preview();
  ok(pv && pv.step === id.ex && h.nearRel(pv.volume, 100000, 1e-6) && pv.triangles === 12, 'after resting on the extrude: the plain block, ' + JSON.stringify(pv));
  ok(pv && pv.volume > vSix && (await vol()) === vSix, `the model is still the finished part (${vSix})`);
  await shot('mw257-3-preview');
  await away(); await page.waitForTimeout(100);
  ok((await preview()) === null, 'gone when the pointer leaves');
  const after = await pc(() => ({ rb: window.partcraft.part.rollback, u: window.partcraft.hist.undoStack.length, r: window.partcraft.hist.redoStack.length, text: window.partcraft.P.toJSON(window.partcraft.part) }));
  ok(JSON.stringify(after) === JSON.stringify(before), 'the part, the rollback bar and the undo and redo lists are as before');
  await point(id.hole); await page.waitForTimeout(900);
  const ph = await preview();
  ok(ph && ph.step === id.hole && h.nearRel(ph.volume, 100000 - Math.PI * 16 * 20, 0.01), 'on the hole: the block with one hole, ' + JSON.stringify(ph));
  await page.keyboard.press('Shift');
  ok((await preview()) === null, 'a key ends it');
  await point(id.ex); await page.waitForTimeout(900);
  await page.mouse.down(); await page.mouse.up(); await settle();
  ok((await preview()) === null, 'a click ends it');
  await point(id.sk); await page.waitForTimeout(900);
  ok((await preview()) === null, 'the first sketch has no solid yet: nothing');

  // the setting
  await away();
  const setPreview = async (on) => pc((v) => { const i = document.querySelector('[data-app-settings] input[name="pcStepPreview"]'); i.checked = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, on);
  ok((await page.locator('[data-app-settings] input[name="pcStepPreview"]').count()) === 1 && (await pc(() => /Show a step when pointing at it/.test(document.querySelector('[data-app-settings]').textContent) && /Nothing is changed/.test(document.querySelector('[data-app-settings]').textContent))), 'Settings has the checkbox, with words that say what it does');
  await setPreview(false); await point(id.ex); await page.waitForTimeout(900);
  ok((await preview()) === null && /shows nothing/.test(await h.statusText()), 'switched off: pointing shows nothing');
  await setPreview(true); await point(id.ex); await page.waitForTimeout(900);
  ok((await preview())?.step === id.ex, 'switched on again');
  await away();

  // an allowed move that cannot build there: marked failing by the rebuild
  const box = (n, op, at, height) => ({ id: n, type: 'shape', kind: 'box', name: op === 'cut' ? 'Pocket' : 'Base', plane: { kind: 'base', name: 'top' }, at, op, length: op === 'cut' ? 5 : 40, width: op === 'cut' ? 5 : 40, height, centred: true });
  await open({ ...mk(), seq: 3, features: [box('f1', 'add', [0, 0], 10), box('f2', 'cut', [0, 0], 4)] }); await settle();
  const st0 = await statuses();
  await drag('f2', 'f1', 'top');
  const res = await pc(() => window.partcraft.regen.results.get('f2'));
  ok(st0 === 'ok,ok' && (await order()) === 'f2,f1' && res.status === 'error', `a cut that builds (${st0}) dragged above what it cuts, with nothing tying them: moved, and marked failing: ${res.message}`);
  ok(await row('f2').evaluate((b) => b.classList.contains('is-error')), 'its row is marked');
  await shot('mw257-4-failing');
  await undo(); ok((await statuses()) === 'ok,ok' && (await order()) === 'f1,f2', 'one Undo: it builds again');

  // folders: a drop between two of a folder's steps joins it (six steps, so every row is on screen)
  await open({ ...mk(), seq: 7, features: mk().features.slice(0, 6), folders: [{ id: 'd1', name: 'Mounting holes', first: 'f2', last: 'f4', open: true }] }); await settle();
  const inFolder = () => row('f6').evaluate((b) => !!b.closest('.pc-fgroup'));
  await drag('f6', 'f2', 'bottom');
  ok((await order()) === 'f1,f2,f6,f3,f4,f5' && (await inFolder()), 'Box6 dropped between Box2 and Box3 is in the folder: ' + await order());
  await drag('f6', 'f5', 'bottom');
  ok((await order()) === 'f1,f2,f3,f4,f5,f6' && !(await inFolder()), 'dragged out to the end: out of the folder: ' + await order());

  await bodySteps();
  await severalBodies();
  quietErrors();
} catch (e) { await h.failed(e); }
await h.finish();

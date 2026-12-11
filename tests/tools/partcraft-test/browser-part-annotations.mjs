#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-annotations.mjs — 0.14 MW.405: datum flags and tolerance frames on the faces of the part, in the lab by clicks (mesh kernel,
 * PC_EXACT=0, and the exact kernel with --exact): a block with a through hole; Datum on the bottom and a side face; Tolerance frame on the
 * top face and on the hole; the Annotations folder in the tree; hide; a taller block, the hole deleted and undone; save and reopen; Add
 * annotations on a drawing view; undo steps. Steps 1 to 8 of docs/market-builds/MW.405.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-annotations.mjs [--state file] [--out dir]
 *   tools/gpu-remote/run.sh --session mw405 --lab -- tools/partcraft-test/browser-part-annotations.mjs --remote [--exact]   (the workstation)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const anns = () => pc(() => (window.partcraft.part.annotations || []).map((a) => ({ id: a.id, kind: a.kind, letter: a.letter, char: a.char, tol: a.tol, dia: a.dia, datums: (a.datums || []).map((d) => d.letter), lost: !!a.lost, hidden: !!a.hidden, at: a.at, off: a.off })));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const cmd = (c) => page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), c);
  const clickAt = async (p) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await wait(250); };
  const rebuilt = async () => { await built(); await wait(300); };
  const symBox = (id) => page.$eval(`[data-annot-id="${id}"] .pc-annot-sym`, (g) => { const r = g.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.left, y: r.top }; });
  const rows = () => page.$$eval('[data-annot-item]', (rs) => rs.map((r) => ({ id: r.dataset.annotItem, text: r.textContent, warn: r.classList.contains('is-warn') || /⚠/.test(r.textContent), lost: r.classList.contains('is-lost'), hidden: r.classList.contains('is-off'), sel: r.getAttribute('aria-selected') })));
  const dlg = (name) => page.locator(`[data-annot-dialog] [data-annot="${name}"]`);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(250); };

  console.log('\n== part annotations: a block with a through hole');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Tolerances');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 20, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Tolerances.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const geo = () => pc(() => {
    const r = window.partcraft.regen, E = r.edges.flatMap((e) => [e.a, e.b]);
    const lo = [0, 1, 2].map((i) => Math.min(...E.map((p) => p[i]))), hi = [0, 1, 2].map((i) => Math.max(...E.map((p) => p[i])));
    const wall = r.faces.find((f) => f.type === 'cylinder');
    const ax = wall ? wall.axis.d.map(Math.abs).indexOf(Math.max(...wall.axis.d.map(Math.abs))) : 1;   // the hole's axis: the block's height direction
    return { lo, hi, ax, faces: r.faces.length, wall: wall ? { r: wall.r, o: wall.axis.o, d: wall.axis.d, at: wall.at } : null };
  });
  const g = await geo();
  ok(g.faces > 0 && g.wall, `the block has named faces and a hole (axis along ${'xyz'[g.ax]}; ${g.faces} faces)`);
  // a point on the face at the high end of the hole's axis, away from the hole; and the low end; and a side face
  const other = [0, 1, 2].filter((i) => i !== g.ax);
  const mid = (i) => (g.lo[i] + g.hi[i]) / 2, frac = (i, f) => g.lo[i] + (g.hi[i] - g.lo[i]) * f;
  const P3 = (axVal, f0, f1) => { const p = [0, 0, 0]; p[g.ax] = axVal; p[other[0]] = frac(other[0], f0); p[other[1]] = frac(other[1], f1); return p; };
  const topPt = P3(g.hi[g.ax], 0.15, 0.15), botPt = P3(g.lo[g.ax], 0.15, 0.15);
  const sideAxis = other[1]; const sidePt = (() => { const p = [0, 0, 0]; p[g.ax] = mid(g.ax); p[other[0]] = frac(other[0], 0.5); p[sideAxis] = g.hi[sideAxis]; return p; })();   // the side face seen from the iso camera
  const wallPt = (() => { const th = Math.atan2(-1, -1); const p = [...g.wall.o]; p[g.ax] = g.hi[g.ax] - 2; p[other[0]] += g.wall.r * Math.cos(th); p[other[1]] += g.wall.r * Math.sin(th); return p; })();
  const fitIso = () => pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await shot('annot-0-block');

  console.log('== step 1: Datum on the bottom face, Datum on a side face');
  await cmd('view-datum');
  ok(await pc(() => window.partcraft.annot.tool === 'datum'), 'the Datum command is on');
  await pc(() => { window.partcraft.view.view('bottom'); window.partcraft.view.fit(); });
  await clickAt(botPt);
  let A = await anns();
  ok(A.length === 1 && A[0].kind === 'datum' && A[0].letter === 'A', 'flag A stands on the bottom face: ' + JSON.stringify(A.map((a) => a.letter)));
  ok(!(await pc(() => window.partcraft.annot.tool)), 'the command ends after one flag');
  await fitIso();
  await cmd('view-datum'); await clickAt(sidePt);
  A = await anns();
  ok(A.length === 2 && A[1].letter === 'B', 'on a side face B is offered: ' + JSON.stringify(A.map((a) => a.letter)));
  ok((await page.$$('[data-annot-kind="datum"]')).length >= 1, 'a datum flag is drawn over the view');
  await shot('annot-1-datums');

  console.log('== step 2: Tolerance frame on the top face: flatness 0.05; orbit');
  await cmd('view-tolframe'); await clickAt(topPt);
  await page.waitForSelector('[data-annot-dialog="fcf"]');
  ok(await dlg('char').inputValue() === 'flatness' && await dlg('tol').inputValue() === '0.05', 'the box offers flatness 0.05');
  await page.click('[data-annot-apply]'); await wait();
  A = await anns();
  const fl = A.find((a) => a.kind === 'fcf');
  ok(fl && fl.char === 'flatness' && fl.tol === 0.05, 'the frame is on the top face: flatness 0.05');
  const sym = await symBox(fl.id), before = await pc((p) => { const v = window.partcraft.view, q = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera), r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, fl.at);
  ok(sym.w > 40 && sym.h > 10, `the frame shows (${Math.round(sym.w)} x ${Math.round(sym.h)} px)`);
  await pc(() => { const c = window.partcraft.view.controls; c.rotateLeft?.(0.6); c.rotateUp?.(0.3); c.update(); window.partcraft.view.render(); });
  await wait(300);
  const sym2 = await symBox(fl.id);
  const after = await pc((p) => { const v = window.partcraft.view, q = v.camera.position.clone().set(p[0], p[1], p[2]).project(v.camera), r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, fl.at);
  ok(Math.hypot(after[0] - before[0], after[1] - before[1]) > 5, 'orbit: the view really turned (the pinned point moved on screen)');
  ok(Math.abs(sym2.w - sym.w) < 0.5 && Math.abs(sym2.h - sym.h) < 0.5, `orbit: the frame keeps its size and faces the reader (${Math.round(sym2.w)} x ${Math.round(sym2.h)} px)`);
  await shot('annot-2-orbit');
  await fitIso();

  console.log('== step 3: Tolerance frame on the hole: position, diameter, 0.1, datums A and B; B changed to C');
  await cmd('view-tolframe');
  // the hole's wall seen from the iso camera: take the hit the app itself gets there
  const hit = await (async () => { const [x, y] = await screenOf(wallPt); return pc(([x, y]) => { const h = window.partcraft.view.pickAt(x, y, { planes: false }); return h ? { kind: h.kind, face: h.face } : null; }, [x, y]); })();
  const isWall = hit && hit.kind === 'face' && (await pc((i) => window.partcraft.regen.faces[i]?.type, hit.face)) === 'cylinder';
  console.log('  hole wall pick at iso:', JSON.stringify(hit), isWall);
  await clickAt(wallPt);
  await page.waitForSelector('[data-annot-dialog="fcf"]', { timeout: 5000 }).catch(() => {});
  ok(await page.$('[data-annot-dialog="fcf"]') !== null, 'the hole\'s face took a frame (box open)');
  await dlg('char').selectOption('position');
  await dlg('tol').fill('0.1'); await dlg('tol').press('Tab');
  ok(await dlg('dia').isChecked(), 'the diameter sign is ticked for position');
  await dlg('datum1').selectOption('A'); await dlg('datum2').selectOption('B');
  await page.click('[data-annot-apply]'); await wait();
  A = await anns();
  const pos = A.find((a) => a.char === 'position');
  ok(pos && pos.dia && pos.tol === 0.1 && pos.datums.join() === 'A,B', 'position, diameter, 0.1 to A and B: ' + JSON.stringify(pos && [pos.char, pos.dia, pos.tol, pos.datums]));
  ok((await rows()).every((r) => !r.warn), 'no row is marked: flags A and B both stand');
  await page.dblclick(`[data-annot-item="${pos.id}"]`);
  await page.waitForSelector('[data-annot-dialog="fcf"]');
  await dlg('datum2').selectOption('C'); await page.click('[data-annot-apply]'); await wait();
  let rs = await rows();
  ok(rs.find((r) => r.id === pos.id).warn && rs.filter((r) => r.warn).length === 1, 'changed to C: the row is marked (no flag C)');
  ok(/C/.test(await page.$eval(`[data-annot-item="${pos.id}"]`, (b) => b.title)), 'its hover text says which flag is missing: ' + await page.$eval(`[data-annot-item="${pos.id}"]`, (b) => b.title));
  await shot('annot-3-marked');
  await page.dblclick(`[data-annot-item="${pos.id}"]`);
  await page.waitForSelector('[data-annot-dialog="fcf"]');
  await dlg('datum2').selectOption('B'); await page.click('[data-annot-apply]'); await wait();
  ok((await rows()).every((r) => !r.warn), 'back to B: the mark is gone');

  console.log('== step 4: the Annotations folder; select; Hide');
  ok(await page.isVisible('[data-annot-folder]') && /4/.test(await page.textContent('[data-annot-folder]')), 'the tree has Annotations: ' + (await page.textContent('[data-annot-folder]')));
  rs = await rows();
  ok(rs.length === 4, 'four rows: ' + rs.map((r) => r.text.trim()).join(' | '));
  await page.click(`[data-annot-item="${fl.id}"]`); await wait();
  ok(await pc(() => (window.partcraft.view.marks || []).length > 0), 'click on a row lights up its face');
  ok((await rows()).find((r) => r.id === fl.id).sel === 'true', 'the row is selected');
  const nOver = () => page.$$eval('[data-annot-id]', (s) => s.length);
  const n0 = await nOver();
  await page.click(`[data-annot-item="${fl.id}"]`, { button: 'right' });
  await page.click('[data-annot-act="hide"]'); await wait();
  ok((await nOver()) === n0 - 1 && (await rows()).length === 4 && (await rows()).find((r) => r.id === fl.id).hidden, 'Hide: gone from the view, still in the list');
  await page.click(`[data-annot-item="${fl.id}"]`, { button: 'right' });
  await page.click('[data-annot-act="hide"]'); await wait();
  ok((await nOver()) === n0, 'Show: back in the view');
  await page.click('[data-annot-show]'); await wait();
  ok((await nOver()) === 0 && (await rows()).length === 4, 'Show annotations off: none in the view, all in the list');
  await page.click('[data-annot-show]'); await wait();
  ok((await nOver()) === n0, 'Show annotations on again');

  console.log('== step 5: taller block, then the hole deleted and undone');
  const topAt = (await anns()).find((a) => a.id === fl.id).at, posAt = (await anns()).find((a) => a.id === pos.id).at;
  await pc(() => window.partcraft.selectFeature('f2'));
  const depth = page.locator('[data-props] label', { hasText: 'Depth' }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  await depth.fill('30'); await depth.press('Enter');
  await rebuilt();
  A = await anns();
  const top2 = A.find((a) => a.id === fl.id).at;
  ok(Math.abs(Math.abs(top2[g.ax] - topAt[g.ax]) - 10) < 1e-6 && Math.abs(top2[other[0]] - topAt[other[0]]) < 1e-9, `the top frame rides with the face (${topAt[g.ax]} → ${top2[g.ax]} along ${'xyz'[g.ax]})`);
  ok(A.every((a) => !a.lost), 'nothing lost after the change');
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await rebuilt();
  A = await anns();
  ok(A.find((a) => a.id === pos.id).lost && A.filter((a) => a.lost).length === 1, 'hole deleted: its frame is Lost');
  ok(await page.$eval(`[data-annot-id="${pos.id}"]`, (e) => e.classList.contains('is-lost') && getComputedStyle(e.querySelector('.pc-annot-line,.pc-annot-leader')).strokeDasharray !== 'none'), 'drawn dashed');
  ok((await rows()).find((r) => r.id === pos.id).lost && (await rows()).length === 4, 'still listed, marked lost');
  await undo(); await rebuilt();
  A = await anns();
  ok(A.every((a) => !a.lost), 'Undo: found again');
  ok(await pc(() => window.partcraft.regen.faces.some((f) => f.type === 'cylinder')), 'the hole is back');
  await shot('annot-5-undo');

  console.log('== step 6: save, reload, open');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const keys = JSON.parse(saved);
  ok(Array.isArray(keys.annotations) && keys.annotations.length === 4, 'the file JSON has the key `annotations` with 4');
  await pc((t) => window.partcraft.openText(t, 'Tolerances.partcraft.json'), saved);
  await rebuilt();
  A = await anns();
  ok(A.length === 4 && (await rows()).length === 4 && (await nOver()) === 4, 'reopened: all four are there, in the list and in the view');
  ok(JSON.stringify(A.map((a) => [a.kind, a.letter, a.char, a.tol, a.datums])) === JSON.stringify([['datum', 'A', undefined, undefined, []], ['datum', 'B', undefined, undefined, []], ['fcf', undefined, 'flatness', 0.05, []], ['fcf', undefined, 'position', 0.1, ['A', 'B']]]), 'with the values they had');
  const script = await pc(() => (window.partcraft.partToScript ? window.partcraft.partToScript(window.partcraft.part) : null));
  if (script !== null) ok(!/flatness|datum/i.test(script), 'Save as script leaves them out');

  console.log('== step 7: a drawing: Add annotations on the top view');
  await fitIso();
  const view = await pc(() => { const r = window.partcraft.regen; const w = r.faces.find((f) => f.type === 'cylinder'); const d = w.axis.d; const std = { front: [0, 0, 1], top: [0, 1, 0], right: [1, 0, 0] }; return Object.entries(std).find(([, v]) => Math.abs(v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) > 0.97)[0]; });
  console.log('  the hole is seen end-on in the ' + view + ' view');
  await h.tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 40000 });
  await wait(500);
  await pc((v) => { window.partcraft.drawing.view = v; }, view);
  await pc(() => window.partcraft.renderProps?.());
  const addBtn = page.locator('[data-props] [data-draw="view-annotations"]');
  if (!(await addBtn.count())) await page.locator(`[data-draw-view="${view}"], [data-view-row="${view}"] button`).first().click().catch(() => {});
  ok(await addBtn.count() === 1, 'the view\'s panel has Add annotations');
  await addBtn.click(); await wait(500);
  const notes = () => pc(() => (window.partcraft.part.drawing?.notes || []).map((n) => ({ id: n.id, kind: n.kind, view: n.view, src: n.src, char: n.char, letter: n.letter, at: n.at })));
  let N = await notes();
  const status = await h.statusText();
  ok(N.length === 2 && N.every((n) => n.view === view && n.src), `the flatness frame and the hole's frame are drawing symbols (${N.length}): ` + JSON.stringify(N.map((n) => [n.kind, n.char, n.src])));
  ok(/2 added, 2 skipped/.test(status), 'the status says how many: ' + status);
  ok(N.some((n) => n.char === 'flatness') && N.some((n) => n.char === 'position'), 'flatness and position');
  await shot('annot-7-drawing');
  await pc(() => { window.partcraft.drawing.view = null; });
  await pc((v) => { window.partcraft.drawing.view = v; }, view); await pc(() => window.partcraft.renderProps?.());
  await page.locator('[data-props] [data-draw="view-annotations"]').click(); await wait(400);
  N = await notes();
  ok(N.length === 2, 'run again: nothing is added twice');
  ok(/0 added, 4 skipped/.test(await h.statusText()), 'the status says 0 added: ' + await h.statusText());
  await undo();
  ok((await notes()).length === 0, 'the run that added nothing made no undo step: Undo takes back the first run, all in one step');
  await h.tool('drawing').catch(() => {});

  console.log('== step 8: undo steps');
  await pc(() => { const w = window.partcraft; if (w.mode === 'drawing') w.leaveDrawing?.(); });
  await wait(300);
  if (await pc(() => window.partcraft.mode !== 'model')) await page.click('[data-cmd="drawing"]').catch(() => {});
  await pc((t) => window.partcraft.openText(t, 'Tolerances.partcraft.json'), json);
  await rebuilt(); await fitIso();
  const count = async () => (await anns()).length;
  await cmd('view-datum'); await clickAt(botPt); ok(await count() === 1, 'add: one annotation');
  const id1 = (await anns())[0].id;
  await page.dblclick(`[data-annot-item="${id1}"]`); await page.waitForSelector('[data-annot-dialog="datum"]');
  await dlg('letter').selectOption('E'); await page.click('[data-annot-apply]'); await wait();
  ok((await anns())[0].letter === 'E', 'edit: letter E');
  await page.click(`[data-annot-item="${id1}"]`, { button: 'right' }); await page.click('[data-annot-act="hide"]'); await wait();
  ok((await anns())[0].hidden, 'hide');
  await page.click(`[data-annot-item="${id1}"]`, { button: 'right' }); await page.click('[data-annot-act="delete"]'); await wait();
  ok(await count() === 0, 'delete');
  await undo(); ok(await count() === 1 && (await anns())[0].hidden, 'undo 1: the delete only');
  await undo(); ok((await anns())[0] && !(await anns())[0].hidden && (await anns())[0].letter === 'E', 'undo 2: the hide only');
  await undo(); ok((await anns())[0].letter === 'A', 'undo 3: the edit only');
  await undo(); ok(await count() === 0, 'undo 4: the add');
  console.log('== step 9 (MW.478): Check annotations on the block with a hole');
  await pc((t) => window.partcraft.openText(t, 'Tolerances.partcraft.json'), json);
  await rebuilt(); await fitIso();
  const tagRows = () => page.$$eval('[data-annot-check] [data-annot-issue]', (r) => r.map((x) => ({ code: x.dataset.annotIssue, id: x.dataset.annotId, text: x.textContent, fix: x.querySelector('[data-annot-fix]')?.dataset.annotFix || '' })));
  const letterOf = (id) => pc((id) => window.partcraft.part.annotations.find((a) => a.id === id)?.letter, id);
  // datum A on the bottom; a second flag on a side, its letter changed to A
  await cmd('view-datum'); await pc(() => { window.partcraft.view.view('bottom'); window.partcraft.view.fit(); }); await clickAt(botPt); await fitIso();
  await cmd('view-datum'); await clickAt(sidePt);
  const flagB = (await anns())[1].id;
  await page.dblclick(`[data-annot-item="${flagB}"]`); await page.waitForSelector('[data-annot-dialog="datum"]');
  await dlg('letter').selectOption('A'); await page.click('[data-annot-apply]'); await wait();
  // a position frame on the hole naming B; a flatness frame on the hole's round face
  await cmd('view-tolframe'); await clickAt(wallPt); await page.waitForSelector('[data-annot-dialog="fcf"]');
  await dlg('char').selectOption('position'); await dlg('tol').fill('0.1'); await dlg('tol').press('Tab'); await dlg('datum1').selectOption('B');
  await page.click('[data-annot-apply]'); await wait();
  await cmd('view-tolframe'); await clickAt(wallPt); await page.waitForSelector('[data-annot-dialog="fcf"]'); await page.click('[data-annot-apply]'); await wait();   // flatness 0.05 (the default)
  // a perpendicularity frame, and a size note with limits: the edit box refuses what is wrong, so these two are made wrong in the data
  await cmd('view-tolframe'); await clickAt(topPt); await page.waitForSelector('[data-annot-dialog="fcf"]');
  await dlg('char').selectOption('perpendicularity'); await page.click('[data-annot-apply]'); await wait();
  // (the Size note command asks for its text in the box after the click, but a note with no text or limit is refused at the click; so the note is put in the data here)
  await pc(() => { const part = window.partcraft.part, f = part.annotations.find((x) => x.char === 'perpendicularity'); part.annotations.push({ id: 'szchk', kind: 'size', on: JSON.parse(JSON.stringify(f.on)), at: [...f.at], off: [46, -34], text: '10', upper: 0.3, lower: 0.1 }); window.partcraft.annot.refresh(); window.partcraft.renderAll?.(); });
  A = await anns();
  const perpId = A.find((a) => a.char === 'perpendicularity').id, sizeId = 'szchk', flatId = A.find((a) => a.char === 'flatness').id, posId = A.find((a) => a.char === 'position').id;
  await pc(([p, z]) => { const part = window.partcraft.part; part.annotations.find((a) => a.id === p).datums = []; const s = part.annotations.find((a) => a.id === z); [s.upper, s.lower] = [s.lower, s.upper]; }, [perpId, sizeId]);
  await page.click(`[data-annot-item="${flatId}"]`, { button: 'right' }); await page.click('[data-annot-act="hide"]'); await wait();
  console.log('  annotations: ' + (await rows()).map((r) => r.text.trim()).join(' | '));
  await page.click('[data-annot-check-open]'); await page.waitForSelector('[data-annot-check]');
  let T = await tagRows();
  const has = (c, id) => T.some((r) => r.code === c && (!id || r.id === id));
  console.log('  the list: ' + T.map((r) => r.code + (r.fix ? '/' + r.fix : '')).join(', '));
  ok(has('twice') && has('kind_face', flatId) && has('needs_datum', perpId) && has('size_limits', sizeId) && has('hidden'), 'the list shows twice, kind_face, needs_datum, size_limits and hidden');
  ok(T.filter((r) => r.code === 'hidden').length === 1 && /1/.test(T.find((r) => r.code === 'hidden').text), 'hidden is one line with the count: ' + T.find((r) => r.code === 'hidden')?.text);
  ok(!T.find((r) => r.code === 'kind_face').fix && !T.find((r) => r.code === 'needs_datum').fix, 'kind_face and needs_datum have no fix button');
  ok(T.some((r) => r.code === 'no_flag' && r.id === posId), 'the position frame naming B: no flag B');
  await shot('annot-9-check');
  await page.click(`[data-annot-issue="size_limits"] [data-annot-goto]`); await wait();
  ok((await rows()).find((r) => r.id === sizeId).sel === 'true', 'a click on a line selects that annotation');
  await page.click(`[data-annot-issue="needs_datum"] [data-annot-goto]`); await page.waitForSelector('[data-annot-dialog="fcf"]');
  ok(true, 'a click on a line with no fix opens the edit box'); await page.click('[data-annot-cancel]');
  // the fixes, each one undo step
  await page.click('[data-annot-fix="next_letter"]'); await wait();
  ok(await letterOf(flagB) === 'B', 'the second flag became B');
  T = await tagRows();
  ok(!has('twice') && !has('no_flag'), 'twice and the position frame\'s no-flag line are gone: ' + T.map((r) => r.code).join());
  await page.click('[data-annot-fix="swap"]'); await wait();
  ok(await pc((z) => { const a = window.partcraft.part.annotations.find((x) => x.id === z); return a.upper === 0.3 && a.lower === 0.1; }, sizeId), 'the limits are swapped');
  await page.click('[data-annot-fix="show_all"]'); await wait();
  ok((await anns()).every((a) => !a.hidden), 'Show all: the hidden one is back');
  await undo();
  ok((await anns()).find((a) => a.id === flatId).hidden && await pc((z) => window.partcraft.part.annotations.find((x) => x.id === z).upper, sizeId) === 0.3, 'Undo takes back Show all only');
  await undo();
  ok(await pc((z) => window.partcraft.part.annotations.find((x) => x.id === z).upper, sizeId) === 0.1, 'Undo takes back the swap only');
  ok(await letterOf(flagB) === 'B', 'the new letter is still there');
  await undo(); ok(await letterOf(flagB) === 'A', 'Undo takes back the new letter');
  T = await tagRows(); ok(has('twice'), 'the list was rechecked after the undo: twice is back');
  await page.click('[data-annot-fix="next_letter"]'); await page.click('[data-annot-fix="swap"]'); await page.click('[data-annot-fix="show_all"]'); await wait();
  // the hole gone: the annotations on it lost their face
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Delete'); await rebuilt();
  await page.waitForSelector('[data-annot-check]');
  T = await tagRows();
  console.log('  after the hole is gone: ' + T.map((r) => r.code + (r.fix ? '/' + r.fix : '')).join(', '));
  ok(has('lost', posId) && has('lost', flatId) && T.filter((r) => r.code === 'lost').every((r) => r.fix === 'repick'), 'the list says the annotations on the hole lost their face, each with Pick again');
  await shot('annot-9-lost');
  // Pick again: each onto the top face; then fix the rest in the data
  for (const id of [posId, flatId]) {
    await page.click(`[data-annot-issue="lost"][data-annot-id="${id}"] [data-annot-fix="repick"]`);
    ok(await pc(() => window.partcraft.annot.tool === 'repick'), 'Pick again waits for a click');
    await clickAt(topPt); await wait();
  }
  ok((await anns()).every((a) => !a.lost), 'both picked onto the top face: nothing lost');
  await pc(([p, id]) => { const a = window.partcraft.part.annotations; a.find((x) => x.id === p).datums = [{ letter: 'A', mod: '' }]; }, [perpId]);
  await pc(() => window.partcraft.annot.api.openCheck()); await pc(() => window.partcraft.annot.api.openCheck());   // close and open: a fresh check
  T = await tagRows();
  console.log('  what is left: ' + T.map((r) => r.code).join(', '));
  ok(T.every((r) => ['no_flag', 'twice'].includes(r.code)) || T.length === 0, 'only datum-letter lines can be left');
  for (let k = 0; k < 6 && (await tagRows()).length; k++) { const f = page.locator('[data-annot-check] [data-annot-fix]').first(); if (await f.count()) await f.click(); else { const id = (await tagRows())[0].id; await page.click(`[data-annot-item="${id}"]`, { button: 'right' }); await page.click('[data-annot-act="delete"]'); } await wait(); }
  const clearTxt = await page.textContent('[data-annot-clear]').catch(() => null);
  ok(clearTxt && /Nothing wrong, \d+ annotations checked/.test(clearTxt), 'nothing wrong: "' + clearTxt + '"');
  await shot('annot-9-clear');
  await page.click('[data-annot-check-close]');
  ok(await page.$('[data-annot-check]') === null, 'the list closes');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  if (process.argv.includes('--remote')) {
    // the workstation: the shared launcher, the lab session cookie from run.sh --lab
    const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
    const { exactInit, quietInit } = await import('./browser-harness.mjs');
    const OUT = path.join(REPO, 'tmp/shots/partcraft-annotations'); fs.mkdirSync(OUT, { recursive: true });
    let pass = 0, fail = 0;
    const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
    const exact = process.argv.includes('--exact');
    const browser = await launch({ webgl: true });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    await ctx.addCookies(labCookie());
    await quietInit(ctx);
    if (exact) await exactInit(ctx); else await ctx.addInitScript(() => { try { localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
    if (exact) await page.evaluate(() => window.partcraft.exactReady()); else await page.evaluate(() => window.partcraft.built());
    const h = { page, ok, problems, BASE, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
      shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + (exact ? '-exact' : '') + '.png') }); },
      tool: (c) => page.click(`.pc-tools [data-cmd="${c}"]`), statusText: () => page.textContent('[data-status]') };
    try { console.log('machine: ' + await machine(await browser.newPage())); await run(h); } catch (e) { fail++; console.log('  FAIL ' + (e.stack || e.message)); await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {}); }
    await browser.close();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

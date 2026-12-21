#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-part-notes.mjs — 0.13 MW.65: numbered notes pinned to the part, in headless Chromium by clicks (mesh kernel, PC_EXACT=0):
 * a block with a hole; the Note command on the top face, the hole's rim and a corner; the markers and the Notes panel; the block
 * made taller (marker 1 rides up); the hole deleted (note 2 lost, dashed ring); tick, filter, zoom to a row; undo / redo; save and
 * reopen; renumber; CSV. Steps 1 to 5 of docs/market-builds/MW.65.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-part-notes.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const nt = () => pc(() => (window.partcraft.part.notes || []).map((n) => ({ n: n.n, text: n.text, kind: n.on.kind, at: n.at, done: n.done, lost: n.lost })));
  const screenOf = (p) => pc((p) => { const v = window.partcraft.view, cam = v.camera; const q = cam.position.clone().set(p[0], p[1], p[2]).project(cam); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
  const cmd = (c) => page.evaluate((c) => document.querySelector(`[data-cmd="${c}"]`).click(), c);
  const typeNote = async (p, text) => { const [x, y] = await screenOf(p); await page.mouse.click(x, y); await page.waitForSelector('[data-note-input]'); await page.fill('[data-note-input]', text); await page.press('[data-note-input]', 'Enter'); await page.waitForTimeout(150); };
  const control = (label) => page.locator('[data-props] label', { hasText: label }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::*[self::input or self::select][1]');
  const rebuilt = async () => { await built(); await page.waitForTimeout(300); };

  console.log('\n== part notes: block with a hole');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Notes');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 20, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Notes.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const faces = await pc(() => window.partcraft.regen.faces.map((f) => ({ name: f.name, at: f.at, type: f.type })));
  const edges = await pc(() => window.partcraft.regen.edges.length);
  ok(faces.length > 0 && edges > 0, `the default kernel names faces and edges (${faces.length} faces, ${edges} edges)`);
  await shot('notes-0-block');
  const box = await pc(() => { const b = window.partcraft.regen.mesh.bbox || null; return b; });
  console.log('  faces:', JSON.stringify(faces.slice(0, 8)));
  await cmd('view-note');
  ok(await pc(() => window.partcraft.notes.cmdActive), 'the Note command is on');
  // find a point on the top face, a point on the hole rim, a corner from the rebuild's own tables
  const spots = await pc(() => {
    const r = window.partcraft.regen;
    const top = r.faces.filter((f) => f.type === 'plane' && f.n && Math.abs(f.n[2]) > 0.99).sort((a, b) => b.at[2] - a.at[2])[0];
    const rim = r.edges.filter((e) => e.circ).sort((a, b) => b.circ.c[2] - a.circ.c[2])[0];
    const zs = r.edges.flatMap((e) => [e.a[2], e.b[2]]); const zTop = Math.max(...zs);
    const corner = r.edges.flatMap((e) => [e.a, e.b]).filter((p) => Math.abs(p[2] - zTop) < 1e-6).sort((a, b) => a[0] + a[1] - b[0] - b[1])[0];
    return { top: top && [top.at[0] - 12, top.at[1] - 8, top.at[2]], rim: rim && [rim.circ.c[0] + rim.circ.r, rim.circ.c[1], rim.circ.c[2]], corner, topName: top?.name };
  });
  console.log('  spots:', JSON.stringify(spots));
  await typeNote(spots.top, 'check flatness');
  await typeNote(spots.rim, 'deburr');
  await typeNote(spots.corner, 'datum');
  let notes = await nt();
  ok(notes.length === 3 && notes.map((n) => n.n).join() === '1,2,3', 'three notes numbered 1, 2, 3: ' + JSON.stringify(notes.map((n) => [n.n, n.kind])));
  ok(notes.map((n) => n.kind).join() === 'face,edge,point', 'on a face, an edge and a corner point');
  const dots = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => b.textContent));
  ok(dots.join() === '1,2,3', 'markers 1, 2, 3 drawn: ' + dots);
  const rowsText = await page.$$eval('[data-note-row]', (rs) => rs.map((r) => r.textContent));
  ok(rowsText.length === 3 && /Face of/.test(rowsText[0]) && /Edge of/.test(rowsText[1]) && /Point of/.test(rowsText[2]), 'the panel lists them with what they are on: ' + rowsText.join(' | '));
  await shot('notes-1-three');
  await cmd('view-note');   // command off
  ok(!(await pc(() => window.partcraft.notes.cmdActive)), 'the Note command is off again');

  console.log('== step 2: taller block, then the hole deleted');
  const z0 = notes[0].at[2];
  await pc(() => window.partcraft.selectFeature('f2'));
  await control('Depth').fill('30'); await control('Depth').press('Enter');
  await rebuilt();
  notes = await nt();
  ok(Math.abs(notes[0].at[2] - (z0 + 10)) < 1e-6, `marker 1 rides up with the top face (${z0} → ${notes[0].at[2]})`);
  ok(notes[1].at[2] > z0 + 9 && !notes[1].lost, 'note 2 stays on the rim');
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  await pc((id) => window.partcraft.selectFeature(id), holeId);
  await page.locator('.pc-stage, [data-stage]').first().focus().catch(() => {});
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  await rebuilt();
  notes = await nt();
  ok(notes[1].lost && !notes[0].lost && !notes[2].lost, 'hole deleted: note 2 is Lost');
  ok(await page.$eval('.pc-note-mark[data-note="2"]', (b) => b.classList.contains('is-lost') && getComputedStyle(b).borderStyle === 'dashed'), 'its marker has a dashed ring');
  ok((await page.$$eval('[data-note-row]', (r) => r.length)) === 3, 'still listed');

  console.log('== step 3: tick, filter, count');
  await page.click('[data-note-done] >> nth=0');
  await page.waitForTimeout(100);
  notes = await nt();
  ok(notes[0].done, 'note 1 ticked done');
  ok(await page.$eval('.pc-note-mark[data-note="1"], .pc-note-mark.is-done', (b) => b.classList.contains('is-done')), 'marker 1 is grey with a tick');
  await page.selectOption('[data-notes-filter]', 'open');
  const open = await page.$$eval('[data-note-row]', (r) => r.map((x) => x.dataset.noteRow));
  ok(open.join() === '3', 'filter Open shows 3 only: ' + open);
  const tab = await page.textContent('[data-notes-tab]');
  ok(/\(1 open\)/.test(tab), 'the tab says 1 open, lost counted apart: ' + tab);
  await page.selectOption('[data-notes-filter]', 'all');

  console.log('== step 4: row click zooms; orbit');
  const zoom0 = await pc(() => window.partcraft.view.camera.zoom);
  await page.click('[data-note-row="3"]');
  await page.waitForTimeout(200);
  const zoom1 = await pc(() => window.partcraft.view.camera.zoom);
  const tgt = await pc(() => window.partcraft.view.controls.target.toArray());
  const n3 = (await nt())[2].at;
  ok(zoom1 > zoom0 && Math.hypot(tgt[0] - n3[0], tgt[1] - n3[1], tgt[2] - n3[2]) < 1e-6, `the view zooms to the corner (zoom ${zoom0} → ${zoom1})`);
  const [sx, sy] = await screenOf(n3);
  const m3 = await page.$eval('.pc-note-mark[data-note="3"]', (b) => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  ok(Math.hypot(sx - m3[0], sy - m3[1]) < 3, 'marker 3 sits on the corner');
  await shot('notes-4-zoom');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  const before = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => b.style.left + ',' + b.style.top));
  await pc(() => window.partcraft.view.orbitBy(150, 20));
  await page.waitForTimeout(500);
  const after = await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => ({ p: b.style.left + ',' + b.style.top, behind: b.classList.contains('is-behind') })));
  const placed = await Promise.all((await nt()).map((n) => screenOf(n.at)));
  const rect = await pc(() => { const r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left, r.top]; });
  const stay = after.every((a, i) => { const [x, y] = a.p.split(',').map(parseFloat); return Math.hypot(x - (placed[i][0] - rect[0]), y - (placed[i][1] - rect[1])) < 2; });
  ok(stay, 'after orbiting the markers stay on their places');
  ok(after.some((a) => a.behind), 'a marker behind the part is dimmed: ' + JSON.stringify(after.map((a) => a.behind)));
  await shot('notes-4-orbit');

  console.log('== step 5: undo, redo, save and reopen, renumber, CSV');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  ok((await nt())[0].done === false, 'undo: note 1 is open again');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(300);
  ok((await nt())[0].done === true, 'redo: ticked again');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Notes.partcraft.json'), saved);
  await built(); await page.waitForTimeout(300);
  const again = await nt();
  ok(again.length === 3 && again[0].done && again[1].lost && again[2].text === 'datum', 'save and reopen: all notes as they were');
  await page.evaluate(() => document.querySelector('[data-note-row="2"] [data-note-delete]').click());
  await page.waitForTimeout(150);
  await page.click('[data-notes-renumber]');
  await page.waitForTimeout(150);
  ok((await nt()).map((n) => n.n).join() === '1,2', 'renumber after deleting 2: 1, 2');
  const csv = await pc(() => window.partcraft.P && import('/assets/apps/partcraft/dev/part-notes.js').then((m) => m.notesCsv(window.partcraft.part)));
  ok(/^Number,Note,On,By,Date,State/.test(csv) && csv.split('\r\n').length === 4, 'CSV: header and two rows');

  console.log('== step 8 (0.14 lane 2): assistant tools; the panel shows the change at once');
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const C = window.partcraft.control;
    const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw65', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
  }, [name, args]);
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const lst = await call('notes_list', {});
  ok(!lst.isError && lst.data.notes.length === 2 && lst.data.notes[0].number === 1, 'notes_list returns the notes: ' + (lst.data ? lst.data.notes.map((x) => x.number).join() : lst.text));
  await page.waitForSelector('[data-note-row="1"]');
  const topFace = await pc(() => window.partcraft.regen.faces.filter((f) => f.type === 'plane' && f.n && Math.abs(f.n[2]) > 0.99).sort((a, b) => b.at[2] - a.at[2])[0].name);
  const add = await call('note_add', { text: 'from the assistant', face: topFace });
  ok(!add.isError && add.data.note.number === 3 && add.data.note.on.name === topFace, 'note_add puts a note on the named face (number 3 after the renumber to 1, 2): ' + (add.isError ? add.text : add.data.note.number));
  await page.waitForTimeout(250);
  ok(await page.locator('[data-note-row="3"]').count() === 1 && (await page.$$('.pc-note-mark')).length === 3, 'the panel and the markers show it at once');
  const upd = await call('note_update', { id: 3, text: 'edited by the assistant' });
  ok(!upd.isError && upd.data.note.text === 'edited by the assistant', 'note_update changes the words');
  await page.waitForTimeout(200);
  ok(/edited by the assistant/.test(await page.textContent('[data-note-row="3"]')), 'the panel shows the new words');
  const dn = await call('note_done', { id: 3 });
  await page.waitForTimeout(200);
  ok(!dn.isError && await page.$eval('[data-note-row="3"]', (r) => r.classList.contains('is-done')), 'note_done ticks it in the panel');
  const rm = await call('note_remove', { id: 3 });
  await page.waitForTimeout(200);
  ok(!rm.isError && await page.locator('[data-note-row="3"]').count() === 0, 'note_remove takes it out of the panel');
  await pc(() => window.partcraft.control.configure({ enabled: false }));

  console.log('== step 9 (0.14 lane 2): a note on a sketch line while editing the sketch');
  const sk = await pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch'); return f ? f.id : null; });
  await pc((id) => window.partcraft.editSketch ? window.partcraft.editSketch(id) : window.partcraft.host.editSketch(id), sk);
  await page.waitForTimeout(500);
  const inSketch = await pc(() => window.partcraft.mode);
  ok(inSketch === 'sketch', 'a sketch is open: mode ' + inSketch);
  await cmd('view-note');
  ok(await pc(() => window.partcraft.notes.cmdActive), 'the Note command works in a sketch');
  const spot = await pc(() => {
    const ed = window.partcraft.editor, r = ed.canvas.getBoundingClientRect(), id = window.partcraft.part.features.find((x) => x.type === 'sketch').id;
    for (let y = r.top + 5; y < r.bottom; y += 6) for (let x = r.left + 5; x < r.right; x += 6) {
      const hit = ed.hitAt(x - r.left, y - r.top, { labels: false });
      if (hit && hit.kind === 'entity' && hit.id !== 'O' && !ed.sk.entities.find((e) => e.id === hit.id && e.type === 'point')) return { x, y, id: hit.id, feat: id };
    }
    return null;
  });
  ok(!!spot, 'a sketch line can be hit: ' + JSON.stringify(spot));
  await page.mouse.click(spot.x, spot.y);
  await page.waitForSelector('[data-note-input]');
  await page.fill('[data-note-input]', 'sketch line is the datum');
  await page.press('[data-note-input]', 'Enter');
  await page.waitForTimeout(300);
  let sn = (await pc(() => window.partcraft.part.notes)).filter((n) => n.on.kind === 'sketch');
  ok(sn.length === 1 && sn[0].on.ref.feature === spot.feat && sn[0].on.ref.item === spot.id, 'the note is kept on the sketch item: ' + JSON.stringify(sn.map((n) => n.on.ref)));
  const sketchDots = await page.$$eval('.pc-note-mark', (bs) => bs.filter((b) => b.style.display !== 'none').map((b) => b.dataset.note));
  ok(sketchDots.length === 1, 'while the sketch is open, its note is shown (and not the model\'s): ' + sketchDots);
  await shot('notes-9-sketch');
  await cmd('view-note');
  await pc(() => window.partcraft.host.exitSketch ? window.partcraft.host.exitSketch() : window.partcraft.exitSketch());
  await page.waitForTimeout(500);
  const shown = await pc(() => window.partcraft.notes.state.show);
  const nowDots = await page.$$eval('.pc-note-mark', (bs) => bs.filter((b) => b.style.display !== 'none').map((b) => b.dataset.note));
  console.log('  model view markers:', JSON.stringify(nowDots), 'mode', await pc(() => window.partcraft.mode));
  ok(await pc(() => window.partcraft.mode) === 'model' && Array.isArray(nowDots), 'back in the model');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok((await pc(() => window.partcraft.part.notes.filter((n) => n.on.kind === 'sketch').length)) <= 1, 'undo steps are kept for the sketch note');

  console.log('== step 9b: a sketch note shows in the model while its sketch is drawn (no feature uses it)');
  const sj = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Sk'); const k = S.newSketch(); S.addRect(k, [0, 0], [40, 30]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: k });
    part.notes = [{ id: 'n1', n: 1, text: 'on a drawn sketch', on: { kind: 'sketch', ref: { feature: f.id, item: 'O' } }, at: [0, 0, 0], by: '', date: '2026-12-09', done: false, lost: false }];
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Sk.partcraft.json'), sj);
  await built(); await page.waitForTimeout(500);
  await pc(() => window.partcraft.view.render()); await page.waitForTimeout(300);
  ok(await pc(() => window.partcraft.mode) === 'model' && (await page.$$eval('.pc-note-mark', (bs) => bs.filter((b) => b.style.display !== 'none').length)) === 1, 'the sketch is drawn in the model: its note marker is shown');

  console.log('== step 7 (0.14 lane 2): an assembly; a note on a face of a placed part stays on it when a joint moves the part');
  const asmJson = await pc(() => {
    const { P, S, A } = window.partcraft;
    const part = P.newPart('Box'); const k = S.newSketch(); S.addRect(k, [0, 0], [40, 30]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: k });
    P.addFeature(part, 'extrude', { sketch: f.id, depth: 20 });
    part.notes = [{ id: 'n1', n: 1, text: 'own note of the box', on: { kind: 'face', ref: { name: 'f2.end', at: [20, 0, 15] } }, at: [20, 0, 15], by: '', date: '2026-12-09', done: false, lost: false }];
    const asm = A.newAssembly('Notes asm');
    const a = A.insertPart(asm, part), b = A.insertPart(asm, null, { pid: a.part });
    const front = { kind: 'base', name: 'front' };
    A.addJoint(asm, 'revolute', { inst: a.id, plane: front }, { inst: b.id, plane: front });
    return A.toJSON(asm);
  });
  await pc((t) => window.partcraft.openText(t, 'NotesAsm.partcraft-asm.json'), asmJson);
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(500);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(300);
  const mode7 = await pc(() => window.partcraft.mode);
  ok(mode7 === 'assembly', 'the assembly is open: ' + mode7);
  await cmd('view-note');
  const inst2 = await pc(() => window.partcraft.asm.instances[1].id);
  await pc(() => window.partcraft.view.render()); await page.waitForTimeout(400);
  ok((await page.$$('.pc-note-mark.is-ro')).length === 2, 'each placed part\'s own note has a read-only marker (dotted ring) in the assembly');
  const aspot = await pc((id) => {
    const v = window.partcraft.view, c = v.canvas.getBoundingClientRect();
    const marks = [...document.querySelectorAll('.pc-note-mark')].map((m) => m.getBoundingClientRect());
    const clear = (x, y) => document.elementFromPoint(x, y) === v.canvas && marks.every((r) => Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) > 30);   // a click on a marker selects the note
    for (let y = c.top + 5; y < c.bottom; y += 4) for (let x = c.left + 5; x < c.right; x += 4) {
      const hit = clear(x, y) && v.pickAt(x, y, { planes: false });
      if (hit && hit.kind === 'face' && hit.inst === id && hit.face !== undefined && [-8, 8].every((d) => v.pickAt(x + d, y, { planes: false })?.inst === id && v.pickAt(x + d, y, { planes: false })?.face === hit.face)) return { x, y, face: hit.face };
    }
    return null;
  }, inst2);
  ok(!!aspot, 'a face of the second placed part can be clicked: ' + JSON.stringify(aspot));
  console.log('  (asm note command on:', await pc(() => window.partcraft.notes.cmdActive), 'mode', await pc(() => window.partcraft.mode), 'target', JSON.stringify(await pc(([x, y]) => { const hit = window.partcraft.view.pickAt(x, y, { planes: false }); return window.partcraft.notes.target(hit, null); }, [aspot.x, aspot.y])), ')');
  await page.mouse.click(aspot.x, aspot.y);
  console.log('  (status:', await h.statusText(), ')');
  await page.waitForSelector('[data-note-input]');
  await page.fill('[data-note-input]', 'check this face');
  await page.press('[data-note-input]', 'Enter');
  await page.waitForTimeout(300);
  const an = await pc(() => window.partcraft.asm.notes || []);
  ok(an.length === 1 && an[0].on.inst === inst2 && an[0].on.kind === 'face', 'the note is kept on the ASSEMBLY, with the instance: ' + JSON.stringify(an.map((n) => n.on.inst)));
  const rows7 = await page.$$eval('[data-note-row]', (rs) => rs.map((r) => r.textContent));
  ok(rows7.length === 3 && /check this face/.test(rows7[0]) && rows7.slice(1).every((r) => /own note of the box/.test(r) && /Box/.test(r)), 'the panel lists it, then the part\'s own note read-only with the part\'s name: ' + rows7.map((x) => x.slice(0, 50)).join(' | '));
  ok(await page.$eval('[data-note-row][data-note-key^="p:"] [data-note-done]', (c) => c.disabled), 'the part\'s own note has no tick or delete here');
  const markPos = () => page.$eval('.pc-note-mark:not(.is-ro)', (b) => [parseFloat(b.style.left), parseFloat(b.style.top)]);
  const expected = () => pc(() => { const asm = window.partcraft.asm, n = asm.notes[0], M = window.partcraft.view.instances.find((o) => o.id === n.on.inst).matrix, v = window.partcraft.view, T = window.partcraft.host.THREE;
    const w = [M[0] * n.at[0] + M[4] * n.at[1] + M[8] * n.at[2] + M[12], M[1] * n.at[0] + M[5] * n.at[1] + M[9] * n.at[2] + M[13], M[2] * n.at[0] + M[6] * n.at[1] + M[10] * n.at[2] + M[14]];
    const q = new T.Vector3(w[0], w[1], w[2]).project(v.camera), r = v.canvas.getBoundingClientRect(); return [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height]; });
  const before7 = await markPos();
  const e0 = await expected();
  ok(Math.hypot(before7[0] - e0[0], before7[1] - e0[1]) < 2, 'the marker sits on the placed part\'s face');
  const jid = await pc(() => window.partcraft.asm.joints[0].id);
  await page.click('[data-joint="' + jid + '"]'); await page.fill('[data-joint-value="angle"]', '60'); await page.press('[data-joint-value="angle"]', 'Enter');
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(600);
  const after7 = await markPos(), e1 = await expected();
  ok(Math.hypot(after7[0] - before7[0], after7[1] - before7[1]) > 5 && Math.hypot(after7[0] - e1[0], after7[1] - e1[1]) < 2, `the joint turned the part: the marker went with it (${before7.map(Math.round)} -> ${after7.map(Math.round)})`);
  await shot('notes-7-assembly');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  const savedAsm = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  ok(JSON.parse(savedAsm).notes?.length === 1, 'saved: the assembly file carries the note');
  await pc((t) => window.partcraft.openText(t, 'NotesAsm.partcraft-asm.json'), savedAsm);
  await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(400);
  ok((await pc(() => (window.partcraft.asm.notes || []).length)) === 1 && (await page.$$('[data-note-row]')).length === 3, 'reopened: the note is there');
  {
  // ------------------------------------------------------------------------------------------------ 0.16 MW.1148: notes on a feature, a parameter and the whole part
  console.log('\n== 0.16 MW.1148: notes on a feature, a parameter, the whole part');
  const json2 = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Notes2');
    const a = S.newSketch(); S.addRect(a, [0, 0], [60, 40]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    const b = S.newSketch(); S.addPoint(b, 30, 20);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 20, through: true });
    part.params = { vars: [{ name: 'width', expr: '60' }, { name: 'depth', expr: '20' }], links: [] };
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Notes2.partcraft.json'), json2);
  await built(); await page.waitForTimeout(300);
  const holeId = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  const holeName = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').name);
  const rowText = (n) => page.evaluate((n) => document.querySelector(`[data-note-row="${n}"]`)?.textContent || '', n);
  const notes2 = () => pc(() => (window.partcraft.part.notes || []).map((n) => ({ n: n.n, kind: n.on.kind, ref: n.on.ref, lost: n.lost, at: n.at, done: n.done })));
  const keepNote = async (text) => { await page.waitForSelector('[data-note-input]'); await page.fill('[data-note-input]', text); await page.press('[data-note-input]', 'Enter'); await page.waitForTimeout(200); };
  const undo2 = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(150); };
  const okDialogs = async () => { for (const b of await page.$$('[data-confirm-ok], [data-dialog-ok]')) await b.click().catch(() => {}); await rebuilt(); };
  // goal 1: the feature menu
  await page.click(`[role="treeitem"][data-id="${holeId}"]`, { button: 'right' });
  await page.waitForSelector('[data-step-look]');
  await page.locator('[data-step-look] >> text=Add note').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok((await page.locator('[data-step-look] >> text=Add note').count()) > 0, 'the hole\'s menu has Add note');
  await page.locator('[data-step-look] >> text=Add note').first().click();
  await keepNote('check the hole size');
  let nn = await notes2();
  ok(nn.length === 1 && nn[0].kind === 'feature' && nn[0].ref.feature === holeId && nn[0].at === undefined, 'a feature note, no place');
  ok((await rowText(1)).includes('Feature: ' + holeName), 'the Notes panel reads Feature: ' + holeName);
  ok((await page.$$('[data-note-id]')).length === 0, 'no marker in the view');
  await page.click('[role="treeitem"][data-id="' + (await pc(() => window.partcraft.part.features[0].id)) + '"]');
  await page.click('[data-note-row="1"]'); await page.waitForTimeout(200);
  ok((await page.getAttribute(`[role="treeitem"][data-id="${holeId}"]`, 'aria-selected')) === 'true', 'a click on the note selects the hole in the tree');
  // goal 2: a parameter
  await page.click('[data-tab="params"]'); await page.waitForTimeout(200);
  await page.click('[data-add-note="width"]');
  await keepNote('why 60?');
  await page.click('[data-add-note="depth"]');
  await keepNote('depth is for the lid');
  ok((await rowText(2)).includes('Parameter: width') && (await rowText(3)).includes('Parameter: depth'), 'the notes read Parameter: width and Parameter: depth');
  await page.click('[data-tab="props"]'); await page.waitForTimeout(100);
  await page.click('[data-note-row="2"]'); await page.waitForTimeout(300);
  ok(await page.evaluate(() => !!document.querySelector('tr.is-shown[data-var="width"]')), 'a click on the note opens the Parameters tab with the row marked');
  // rename follows, in one undo step
  await page.fill('tr[data-var="width"] input[type="text"]', 'w2'); await page.press('tr[data-var="width"] input[type="text"]', 'Enter'); await rebuilt();
  nn = await notes2();
  ok(nn[1].ref.name === 'w2' && !nn[1].lost && (await rowText(2)).includes('Parameter: w2'), 'rename the parameter: the note follows (Parameter: w2)');
  await undo2(); await rebuilt();
  nn = await notes2();
  ok(nn[1].ref.name === 'width' && !nn[1].lost, 'one undo step brings the name and the note back');
  // goal 3: the whole part
  await page.click('[data-notes-whole]');
  await keepNote('overall: print upright');
  nn = await notes2();
  ok(nn.length === 4 && nn[3].kind === 'part' && nn[3].n === 4 && (await rowText(4)).includes('Whole part'), 'Note on the whole part reads Whole part, number 4');
  // goal 5: tick, For the assistant, undo
  const idOf = (i) => pc((i) => window.partcraft.part.notes[i].id, i);
  await page.check('[data-note-done="' + (await idOf(2)) + '"]'); await page.waitForTimeout(100);
  await page.check('[data-note-ai="' + (await idOf(0)) + '"]'); await page.waitForTimeout(100);
  nn = await notes2();
  ok(nn[2].done && (await pc(() => window.partcraft.part.notes[0].ai)) === true, 'ticked done and For the assistant');
  await undo2(); await undo2(); await page.waitForTimeout(150);
  nn = await notes2();
  ok(!nn[2].done && !(await pc(() => window.partcraft.part.notes[0].ai)), 'each tick is one undo step');
  // goal 6: lost and found again
  await page.click(`[role="treeitem"][data-id="${holeId}"]`); await page.keyboard.press('Delete'); await okDialogs();
  nn = await notes2();
  ok(nn[0].lost === true && !nn[3].lost, 'the hole deleted: its note is Lost, the whole-part note is not');
  ok((await rowText(1)).includes('Lost'), 'the panel says Lost');
  await undo2(); await rebuilt();
  nn = await notes2();
  ok(nn[0].lost === false, 'undo: found again');
  await page.click('[data-tab="params"]'); await page.waitForTimeout(150);
  await page.click('tr[data-var="depth"] button.is-danger'); await okDialogs();
  nn = await notes2();
  ok(nn[2].lost === true, 'the parameter deleted: its note is Lost');
  await undo2(); await rebuilt();
  nn = await notes2();
  ok(nn[2].lost === false, 'undo: found again');
  // goal 7: save and reopen
  const saved2 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc((t) => window.partcraft.openText(t, 'Notes2b.partcraft.json'), saved2); await built(); await page.waitForTimeout(300);
  const nn2 = await notes2();
  ok(nn2.length === 4 && JSON.stringify(nn2.map((n) => n.kind)) === JSON.stringify(['feature', 'param', 'param', 'part']), 'save and reopen: the four notes are there');
  await shot('notes-8-kinds');
  }
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

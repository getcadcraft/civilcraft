#!/usr/bin/env node
// gpu-with: public_html/assets/apps/partcraft/dev
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-note-assistant.mjs — 0.14 MW.251: a note ticked For the assistant, read, answered and marked done by an assistant, in
 * headless Chromium at /lab/partcraft (mesh kernel, PC_EXACT=0). The person's steps are clicks; the assistant's calls go as MCP
 * messages through the window's own assistant channel (host.js control.handle), as a connected assistant's do.
 * Acceptance steps 1 to 5 of docs/market-builds/MW.251.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-note-assistant.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const settle = () => page.waitForTimeout(250);
  const notes = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.notes || [])));
  const rowText = (n) => page.textContent(`[data-note-row="${n}"]`);
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const C = window.partcraft.control;
    const r = await C.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw251', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent, untrusted: !!r.result._meta?.['com.getcadcraft/untrusted'] };
  }, [name, args]);
  const undo = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle(); };

  console.log('\n== 1. a block with a hole; a note on the hole\'s face, ticked For the assistant');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Ask');
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addPoint(b, 20, 15);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
    return JSON.stringify(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Ask.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await settle();
  await pc(() => document.querySelector('[data-cmd="view-note"]').click());
  // a screen point where the view's own pick says "the wall of the hole"
  const spot = await pc(() => {
    const v = window.partcraft.view, r = window.partcraft.regen, c = v.canvas.getBoundingClientRect();
    const wall = r.faces.findIndex((f) => /wall/.test(f.name));
    for (let y = c.top + 5; y < c.bottom; y += 4) for (let x = c.left + 5; x < c.right; x += 4) {
      const hit = v.pickAt(x, y, { planes: false });
      if (hit && hit.kind === 'face' && hit.face === wall && [-6, 6].every((d) => v.pickAt(x + d, y, { planes: false })?.face === wall)) return { x, y, name: r.faces[wall].name };
    }
    return { name: r.faces[wall]?.name };
  });
  ok(!!spot.x, 'the hole\'s face can be clicked: ' + JSON.stringify(spot));
  await page.mouse.click(spot.x, spot.y);
  await page.waitForSelector('[data-note-input]');
  await page.fill('[data-note-input]', 'make this an M6 thread');
  await page.press('[data-note-input]', 'Enter');
  await settle();
  await pc(() => document.querySelector('[data-cmd="view-note"]').click());
  let n = await notes();
  ok(n.length === 1 && n[0].on.kind === 'face' && n[0].on.ref.name === spot.name, `note 1 is on the face ${spot.name}: ` + JSON.stringify(n.map((x) => x.on.ref.name)));
  ok(/For the assistant/.test(await rowText(1)), 'the row has the For the assistant tick');
  await page.click('[data-note-ai]');
  await settle();
  ok((await notes())[0].ai === true && await page.isChecked('[data-note-ai]'), 'ticked');
  await shot('note-ai-1-ticked');

  console.log('== 2. the assistant, once allowed, finds it');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const list = await call('notes_list', { filter: 'open', for_assistant: true });
  ok(!list.isError && list.data.notes.length === 1 && list.data.notes[0].on.name === spot.name && list.data.notes[0].text === 'make this an M6 thread', 'notes_list returns it with the face\'s stable name', list.text);
  ok(list.untrusted, 'its text is marked as text from the file');

  console.log('== 3. answer, done');
  const vol = await pc(() => window.partcraft.regen.stats.volume);
  const rep = await call('note_reply', { id: 1, text: 'Set the hole to an M6 thread. Please check.' });
  ok(!rep.isError && rep.data.note.replies[0].by === 'Helper', 'note_reply, signed with the assistant\'s name: ' + rep.text.slice(0, 80));
  const done = await call('note_done', { id: 1 });
  ok(!done.isError && done.data.note.done, 'note_done');
  await settle();
  let row = await rowText(1);
  const time = await page.textContent('[data-note-replies] li small');
  ok(/Set the hole to an M6 thread/.test(row) && /Helper · /.test(time) && /\d{1,2}:\d{2}/.test(time), 'the panel shows the answer under the note with a name and time: ' + time);
  ok(await page.$eval('[data-note-row="1"]', (r) => r.classList.contains('is-done')) && await page.isVisible('[data-note-reopen]'), 'the note is done and has Open again');
  ok(await page.$eval('[data-note-replies] li span', (e) => getComputedStyle(e).textDecorationLine === 'none'), 'the answer is not struck through');
  ok(await pc(() => window.partcraft.regen.stats.volume) === vol, 'the model is unchanged');
  await shot('note-ai-3-done');
  const dry = await call('note_reply', { id: 1, text: 'preview only', preview: true });
  await built(); await settle();
  ok(!dry.isError && (await notes())[0].replies.length === 1, 'a preview call leaves nothing behind', dry.text);

  console.log('== 4. Open again, then Undo back through each change');
  await page.click('[data-note-reopen]');
  await settle();
  n = await notes();
  ok(!n[0].done && !(await page.isVisible('[data-note-reopen]')), 'Open again: it is open');
  await undo(); ok((await notes())[0].done === true, 'undo 1: done again');
  await undo(); n = await notes(); ok(!n[0].done && n[0].replies.length === 1, 'undo 2: open, the answer still there');
  await undo(); n = await notes(); ok(!n[0].replies && n[0].ai, 'undo 3: the answer is gone');
  await undo(); n = await notes(); ok(!n[0].ai && n.length === 1, 'undo 4: the tick is gone');
  for (let i = 0; i < 3; i++) { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await built(); await settle(); }
  n = await notes();
  ok(n[0].ai && n[0].done && n[0].replies.length === 1, 'redo three: ticked, answered, done', JSON.stringify(n));

  console.log('== 5. save, reopen; note_add');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  await pc(() => window.partcraft.openText(window.partcraft.P.toJSON(window.partcraft.P.newPart('Empty')), 'Empty.partcraft.json'));
  await built(); await settle();
  await pc((t) => window.partcraft.openText(t, 'Ask.partcraft.json'), saved);
  await built(); await settle();
  n = await notes();
  ok(n.length === 1 && n[0].ai && n[0].done && n[0].replies.length === 1 && n[0].replies[0].by === 'Helper', 'save and reopen: tick, answer and state kept');
  row = await rowText(1);
  ok(/Set the hole to an M6 thread/.test(row) && await page.isChecked('[data-note-ai]'), 'and shown in the panel');
  const faces = await call('faces_list', { facing: [0, 0, 1] });
  const top = faces.data.faces[0];
  const add = await call('note_add', { text: 'check the depth here', face: top.handle });
  await settle();
  ok(!add.isError && add.data.note.number === 2 && add.data.note.on.name === top.name, 'note_add pins note 2 on ' + top.name, add.text);
  ok((await page.$$eval('.pc-note-mark', (bs) => bs.map((b) => b.dataset.note))).join() === '1,2' && /Helper/.test(await rowText(2)), 'marker 2 is drawn and the row is signed');
  await shot('note-ai-5-added');
  // ------------------------------------------------------------------------------------------------ 0.16 MW.1148: notes on a feature, a parameter, the whole part
  console.log('\n== 6. 0.16 MW.1148: the assistant adds notes on a feature, a parameter and the whole part');
  await pc(() => { const p = window.partcraft.part; p.params = { vars: [{ name: 'depth', expr: '20' }], links: [] }; });
  const fid = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').id);
  const fname = await pc(() => window.partcraft.part.features.find((f) => f.type === 'hole').name);
  const r1 = await call('note_add', { text: 'hole: check size', feature: fid });
  const r2 = await call('note_add', { text: 'why this depth', parameter: 'depth' });
  const r3 = await call('note_add', { text: 'print upright', part: true });
  await settle();
  ok(!r1.isError && r1.data.note.on.kind === 'feature' && r1.data.note.on.feature === fname && r1.data.note.on.feature_id === fid, 'note_add feature: on.kind feature with id and name', r1.text);
  ok(!r2.isError && r2.data.note.on.kind === 'param' && r2.data.note.on.parameter === 'depth' && !r3.isError && r3.data.note.on.kind === 'part', 'note_add parameter and part', r2.text + r3.text);
  const lst = await call('notes_list', {});
  ok(lst.data.notes.slice(-3).map((x) => x.on.kind).join() === 'feature,param,part', 'notes_list returns what each is about');
  const bad1 = await call('note_add', { text: 'x', feature: 'f99' }), bad2 = await call('note_add', { text: 'x', parameter: 'nope' }), bad3 = await call('note_add', { text: 'x', body: 'f1' }), bad4 = await call('note_add', { text: 'x', feature: fid, part: true });
  ok(bad1.isError && /f99/.test(bad1.text) && bad2.isError && /nope/.test(bad2.text) && bad3.isError && bad4.isError && /exactly one/.test(bad4.text), 'a wrong feature, parameter or body, or two targets, is refused in words');
  const num = r1.data.note.number;
  await call('note_reply', { id: num, text: 'checked' }); await call('note_done', { id: num }); await call('note_update', { id: num, text: 'hole: size checked' });
  await settle();
  n = await notes();
  const mine = n.find((x) => x.n === num);
  ok(mine.done && mine.replies.length === 1 && mine.text === 'hole: size checked', 'reply, done and update work on a feature note');
  ok(/Feature: /.test(await rowText(num)) && /Whole part/.test(await rowText(r3.data.note.number)), 'the panel reads Feature: and Whole part');
  await call('note_remove', { id: r3.data.note.number }); await settle();
  ok((await notes()).length === n.length - 1, 'note_remove works on a whole-part note');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

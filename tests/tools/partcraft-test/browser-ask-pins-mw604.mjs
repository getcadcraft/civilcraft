#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ask-pins-mw604.mjs — 0.15 MW.604: a pinned selection, a measurement sent and a picture on a note, in headless Chromium at
 * /lab/partcraft (mesh kernel, PC_EXACT=0). The person's steps are clicks; the assistant's calls go through the window's own
 * assistant channel (partcraft.control). Acceptance 1 to 5 of docs/market-builds/MW.604.md.
 *   PC_EXACT=0 node tools/partcraft-test/browser-ask-pins-mw604.mjs [--state file] [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const settle = () => page.waitForTimeout(400);
  const call = (name, args = {}) => pc(async ([name, args]) => { const r = await window.partcraft.control.call(name, args); return { err: !!r.isError, data: r.structuredContent, content: r.content }; }, [name, args]);
  console.log('\n== 1. a block with a hole; pin its wall');
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Block'), bs = S.newSketch();
    S.addRect(bs, [0, 0], [100, 60]);
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: bs });
    const ex = P.addFeature(part, 'extrude', { sketch: sk.id, op: 'add', end: 'blind', depth: 10 });
    const hs = S.newSketch(); S.addPoint(hs, 50, 30);
    const hsk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: hs });
    P.addFeature(part, 'hole', { sketch: hsk.id, kind: 'simple', d: 16, through: true });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), json);
  await built();
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
  await settle();
  await pc(() => window.ccAsk.open());
  const find = (want) => pc((want) => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), R = window.partcraft.regen;
    const hit = (x, y) => { if (document.elementFromPoint(x, y) !== v.canvas) return false; const h = v.pickAt(x, y); if (!h || h.kind !== want.kind) return false; if (want.kind === 'face') return R.faces[h.face]?.type === want.type && (!want.flat || true); const e = R.edges[h.edge]; return !!e && e.type === 'line' && Math.abs(e.len - want.len) < 1e-6; };
    for (let y = r.top + 4; y < r.bottom - 4; y += 4) for (let x = r.left + 4; x < r.right - 4; x += 4) if (hit(x, y) && hit(x + 1, y + 1)) return [x, y];
    return null;
  }, want);
  const click = async (pt, mod) => { if (mod) await page.keyboard.down(mod); await page.mouse.click(pt[0], pt[1]); if (mod) await page.keyboard.up(mod); await settle(); };
  const line = () => pc(() => { const el = document.querySelector('[data-k="selection"]'); return el && !el.hidden ? el.textContent : ''; });
  const chip = () => pc(() => document.querySelector('[data-k="seltools-chip"]')?.textContent || '');
  const btns = () => pc(() => [...document.querySelectorAll('[data-k^="seltool-"]')].map((b) => b.dataset.k.replace('seltool-', '') + (b.disabled ? '(off)' : '')));
  const pinsN = () => pc(() => window.partcraft.view.pinMarks?.length || 0);
  const cyl = await find({ kind: 'face', type: 'cylinder' });
  ok(!!cyl, 'the hole\'s wall can be clicked');
  ok((await btns()).join() === 'pin(off)', 'with nothing selected only a disabled Pin shows: ' + (await btns()).join());
  await click(cyl);
  ok((await line()) === 'With your question: 1 face' && (await btns()).join() === 'pin', 'one face selected: Pin is on: ' + (await btns()).join());
  await page.click('[data-k="seltool-pin"]'); await settle();
  ok((await chip()) === '1 pinned', 'the chip says "' + (await chip()) + '"');
  ok((await btns()).join() === 'pin,pin-add,unpin', 'Pin, Add to pinned and Unpin: ' + (await btns()).join());
  ok((await pinsN()) >= 1, 'the pinned wall is outlined in the view (own layer): ' + (await pinsN()));
  const undoN = await pc(() => window.partcraft.undoDepth);
  await shot('pins-1-pinned');

  console.log('== 2. select something else; the pin stays');
  const e100 = await find({ kind: 'edge', len: 100 });
  ok(!!e100, 'a long edge can be clicked');
  await click(e100);
  ok((await line()) === 'With your question: 1 edge' && (await chip()) === '1 pinned', 'the line follows the new selection, the chip stays: "' + (await line()) + '" / "' + (await chip()) + '"');
  const ctxs = await pc(() => { const c = window.ccAssist.context(); return { sel: c.selection?.map((x) => x.kind), pinned: c.pinned?.map((x) => x.kind + ':' + !!x.pinned) }; });
  ok(ctxs.sel?.join() === 'edge' && ctxs.pinned?.join() === 'face:true', 'the Ask context sends the edge and, apart, the pinned face: ' + JSON.stringify(ctxs));
  let r = await call('selection_pinned');
  ok(!r.err && r.data.pinned.length === 1 && r.data.pinned[0].kind === 'face' && r.data.pinned[0].geom.type === 'cylinder' && r.data.lost === 0, 'selection_pinned returns the cylinder face: ' + JSON.stringify(r.data).slice(0, 160));
  r = await call('selection_get');
  ok(!r.err && r.data.selection.length === 1 && r.data.selection[0].kind === 'edge' && !r.data.selection[0].pinned, 'selection_get returns the new selection, not pinned');
  await page.click('[data-k="seltool-pin-add"]'); await settle();
  ok((await chip()) === '2 pinned', 'Add to pinned: "' + (await chip()) + '"');
  await shot('pins-2-two');

  console.log('== 3. a rebuild; the pins are still on the same things');
  const before = (await call('selection_pinned')).data.pinned.map((x) => x.ref.name || x.ref.faces.join('|'));
  const ps = await call('param_set', { name: 'Extrude1.depth', value: 14 });
  await built(); await settle();
  const after = (await call('selection_pinned')).data;
  ok(!ps.err && after.pinned.length === 2 && after.lost === 0 && after.pinned.map((x) => x.ref.name || x.ref.faces.join('|')).join() === before.join(), 'after the depth changed to 14 the same face and edge are pinned: ' + JSON.stringify(ps.data || ps.content).slice(0, 100));
  ok((await pinsN()) >= 1, 'and the outline is drawn again: ' + (await pinsN()));
  await shot('pins-3-rebuilt');

  console.log('== 4. Measure two faces, Send to the assistant');
  await pc(() => document.querySelector('[data-cmd="select-none"]')?.click());
  await pc(() => document.querySelector('[data-cmd="view-measure"]').click());
  await settle();
  const top = await pc(() => {
    const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), R = window.partcraft.regen, out = [];
    for (let y = r.top + 4; y < r.bottom - 4; y += 6) for (let x = r.left + 4; x < r.right - 4; x += 6) { const h = v.pickAt(x, y); if (h && h.kind === 'face' && document.elementFromPoint(x, y) === v.canvas) { const f = R.faces[h.face]; if (f && f.type === 'plane' && !out.some((o) => o.face === h.face)) out.push({ face: h.face, x, y }); } }
    return out;
  });
  ok(top.length >= 2, 'two flat faces can be clicked: ' + top.length);
  for (const f of top.slice(0, 2)) { await page.mouse.click(f.x, f.y); await settle(); }
  await page.waitForSelector('[data-measure-send]:not([disabled])', { timeout: 8000 }).catch(() => {});
  const rowsBefore = await pc(() => [...document.querySelectorAll('.pc-measure-dl dt')].map((d) => d.textContent + ' ' + d.nextElementSibling.textContent));
  ok(rowsBefore.length >= 3, 'the card shows the readout: ' + rowsBefore.slice(0, 3).join(' | '));
  ok((await call('measure_last')).data.measurement === null, 'measure_last: nothing sent yet');
  await page.click('[data-measure-send]'); await settle();
  const ml = (await call('measure_last')).data.measurement;
  ok(ml && ml.rows.length === rowsBefore.length && ml.rows.some(([k]) => /istance/i.test(k)) , 'measure_last returns the rows the card shows: ' + JSON.stringify(ml && ml.rows).slice(0, 200));
  const cm = await pc(() => window.ccAssist.context().measurement);
  ok(!!cm && cm.rows.length === ml.rows.length, 'the Ask context carries it too');
  ok((await page.textContent('[data-measure-send]')).trim() === 'Sent to the assistant', 'the button says it was sent');
  await shot('pins-4-measure');
  await pc(() => document.querySelector('[data-measure-close]')?.click());

  console.log('== 5. a note with a picture of the view');
  await pc(() => document.querySelector('[data-cmd="view-note"]').click());
  const wall = await find({ kind: 'face', type: 'cylinder' });
  await page.mouse.click(wall[0], wall[1]);
  await page.waitForSelector('[data-note-input]');
  ok(await page.isVisible('[data-note-keep-pic]'), 'the note box has the tick Keep a picture of the view');
  await page.fill('[data-note-input]', 'see how it looks here');
  await page.check('[data-note-keep-pic]');
  await page.press('[data-note-input]', 'Enter');
  await settle();
  const note = await pc(() => { const n = window.partcraft.part.notes[0]; return { has: !!n.pic, len: n.pic?.length || 0, head: n.pic?.slice(0, 23) }; });
  ok(note.has && note.head === 'data:image/jpeg;base64,' && note.len < 90000, 'the note carries a small JPEG: ' + note.len + ' characters');
  await pc(() => document.querySelector('[data-cmd="view-note"]').click());
  ok(await page.isVisible('[data-note-pic]'), 'the picture shows under the note in the panel');
  const nl = (await call('notes_list')).data.notes[0];
  ok(nl.has_picture === true && !JSON.stringify(nl).includes('base64'), 'notes_list says has_picture without the picture');
  const np = await call('note_picture', { id: nl.id });
  ok(!np.err && np.content.some((c) => c.type === 'image' && c.mimeType === 'image/jpeg' && c.data.length > 500), 'note_picture returns the image');
  await shot('pins-5-note');

  console.log('== 6. undo, save and reopen, Unpin');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).askPins?.length === 2 && !!JSON.parse(saved).notes[0].pic, 'the file holds the pins and the picture');
  await pc((t) => window.partcraft.openText(t, 'Block2.partcraft.json'), saved);
  await built(); await settle();
  await pc(() => window.ccAsk.open());
  ok((await call('selection_pinned')).data.pinned.length === 2 && (await chip()) === '2 pinned', 'after reopening the two pins are back, chip "' + (await chip()) + '"');
  ok((await pinsN()) >= 1, 'and outlined again: ' + (await pinsN()));
  ok((await pc(() => window.ccAssist.context().measurement)) == null, 'a measurement sent earlier is not carried into another file');
  const d0 = await pc(() => window.partcraft.undoDepth);
  await page.click('[data-k="seltool-unpin"]'); await settle();
  ok((await chip()) === '' && (await btns()).join() === 'pin(off)' && (await pinsN()) === 0, 'Unpin: the chip and the outline are gone: ' + (await btns()).join());
  ok((await pc(() => window.partcraft.undoDepth)) === d0 + 1 && (await call('selection_pinned')).data.pinned.length === 0, 'Unpin is one undo step and the tool answers empty');
  await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await built(); await settle();
  ok((await chip()) === '2 pinned' && (await pinsN()) >= 1, 'Ctrl+Z brings the pins back: "' + (await chip()) + '"');
  // the Edit menu commands run the same code
  await pc(() => document.querySelector('[data-cmd="ask-unpin"]').click()); await settle();
  ok((await chip()) === '', 'the Edit menu item Unpin does the same');
  await shot('pins-6-end');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

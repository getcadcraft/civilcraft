#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-note-marks-mw700.mjs — 0.15 MW.700: drawing on the picture kept on a note, at https://getcadcraft.com/lab/partcraft
 * (mesh kernel), by real clicks, drags and keys; the assistant's calls go as MCP messages through the window's own channel.
 * Acceptance 1 to 5 of docs/market-builds/MW.700.md.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw700 --lab -- tools/partcraft-test/browser-note-marks-mw700.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const WSQ = process.argv[2] || '';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw700/shots' + (WSQ ? '-' + WSQ : '')); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.removeItem('partcraft.exactKernel'); localStorage.setItem('cc-workspace', 'standard'); localStorage.removeItem('cc-workspace-app'); localStorage.setItem('cc-hint-closed:partcraft', '1'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\/api\/(library|account)\//.test(m.location()?.url || '') && !/429|Too Many/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async () => { await pc(() => window.partcraft.built()); await page.waitForTimeout(300); await pc(() => window.partcraft.built()); };
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const notes = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.notes || [])));
const kinds = async () => ((await notes())[0]?.marks || []).map((m) => m.kind).join();
const cmd = (c) => pc((c) => document.querySelector(`[data-cmd="${c}"]`).click(), c);
const ctrlZ = async () => { await pc(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await settle(); };
const open = async (text) => {
  await pc((t) => window.partcraft.openText(t, 'Marks.partcraft.json'), text);
  if (await page.$('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
  await settle(); await noRecover();
};
const load = async () => {
  await page.goto(BASE + '/lab/partcraft' + (WSQ ? '?workspace=' + WSQ : ''), { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle(); await noRecover();
};
const screen3d = (p) => pc((p) => { const v = new window.partcraft.host.THREE.Vector3(...p).project(window.partcraft.view.camera), r = window.partcraft.view.canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, p);
/** A spot of the 3D view → the same spot on the picture in the box (as fractions, so any size works). */
const onPicture = async (p3) => {
  const [x, y] = await screen3d(p3);
  return pc(([x, y]) => { const a = window.partcraft.view.canvas.getBoundingClientRect(), b = document.querySelector('[data-mark-canvas]').getBoundingClientRect(); return [b.left + (x - a.left) / a.width * b.width, b.top + (y - a.top) / a.height * b.height]; }, [x, y]);
};
const drag = async (a, b) => { await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 3 }); await page.mouse.move(b[0], b[1], { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(100); };
const tool = (k) => page.click(`[data-mark-tool="${k}"]`);
const camera = () => pc(() => window.partcraft.view.camera.matrixWorld.elements.map((v) => v.toFixed(4)).join());
/** How many pixels of a picture (data address) are close to a color. */
const count = (src, rgb) => pc(async ([src, rgb]) => {
  const i = new Image(); await new Promise((r, f) => { i.onload = r; i.onerror = f; i.src = src; });
  const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0;
  for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - rgb[0]) < 60 && Math.abs(d[k + 1] - rgb[1]) < 60 && Math.abs(d[k + 2] - rgb[2]) < 60) n++;
  return n;
}, [src, rgb]);
const RED = [224, 32, 27], BLUE = [21, 96, 214];
const call = (name, args = {}) => pc(async ([name, args]) => {
  const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw700', { name: 'Helper', version: '1' });
  return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, content: r.result.content, data: r.result.structuredContent };
}, [name, args]);
const thumb = async () => { await page.waitForSelector('img[data-note-pic][data-marked]'); return pc(() => { const i = document.querySelector('img[data-note-pic]'); return { src: i.src, marked: i.dataset.marked, shown: i.getBoundingClientRect().height > 20 }; }); };

try {
  await load();
  console.log('machine: ' + await machine(page));
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Marks');
    const a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const b = S.newSketch(); S.addPoint(b, 20, 15);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: b });
    P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 8, depth: 10, through: true });
    return JSON.stringify(part);
  });
  await open(json);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);

  console.log('\n== 1. a note on a face with the picture, drawn on before Keep');
  await cmd('view-note');
  const [fx, fy] = await screen3d([8, 8, 10]);
  await page.mouse.click(fx, fy);
  await page.waitForSelector('[data-note-input]');
  await page.fill('[data-note-input]', 'this hole');
  await page.click('[data-note-keep-pic]');
  await page.waitForSelector('[data-mark-canvas]');
  await page.waitForTimeout(400);
  const size = await pc(() => { const c = document.querySelector('[data-mark-canvas]'); return [c.width, c.height]; });
  ok(Math.max(...size) === 480 && await page.isVisible('[data-mark-tool="arrow"]') && await page.isVisible('[data-mark-undo]'), 'the picture shows in the box with its tools, ' + size.join(' x '));
  const inside = await pc(() => { const b = document.querySelector('[data-note-box]').getBoundingClientRect(), s = document.querySelector('[data-note-box]').parentElement.getBoundingClientRect(); return b.left >= s.left - 1 && b.top >= s.top - 1 && b.right <= s.right + 1 && b.bottom <= s.bottom + 1; });
  ok(inside, 'the box fits inside the view');
  // taken once, when the tick is set: the view turned afterwards does not change it
  const first = await pc(() => document.querySelector('[data-mark-canvas]').toDataURL());
  await page.click('[data-note-keep-pic]');
  await pc(() => window.partcraft.view.view('top'));
  await page.click('[data-note-keep-pic]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(400);
  ok(await pc(() => document.querySelector('[data-mark-canvas]').toDataURL()) === first, 'the picture is taken once, when the tick is set');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);

  const rim = [];
  for (let i = 0; i < 16; i++) rim.push(await onPicture([20 + 6 * Math.cos(i * Math.PI / 8), 15 + 6 * Math.sin(i * Math.PI / 8), 10]));
  const lo = [Math.min(...rim.map((p) => p[0])), Math.min(...rim.map((p) => p[1]))], hi = [Math.max(...rim.map((p) => p[0])), Math.max(...rim.map((p) => p[1]))];
  const cam = await camera();
  await tool('oval');
  await page.click('[data-mark-color="red"]');
  await drag(lo, hi);
  await tool('arrow');
  const tail = [hi[0] + 70, lo[1] - 40], tip = [hi[0] - 2, (lo[1] + hi[1]) / 2 - 8];
  await drag(tail, tip);
  ok(await pc(() => document.querySelector('[data-mark-canvas]').dataset.marks) === '2' && await camera() === cam, 'a circle and an arrow; dragging on the picture leaves the view alone');
  await page.click('[data-mark-undo]');
  ok(await pc(() => document.querySelector('[data-mark-canvas]').dataset.marks) === '1', 'Undo last stroke: the arrow goes');
  await drag(tail, tip);
  await page.mouse.click(tail[0], tail[1]);   // a click without a drag
  ok(await pc(() => document.querySelector('[data-mark-canvas]').dataset.marks) === '2', 'the arrow drawn again; a click alone draws nothing');
  await page.mouse.click(fx, fy);   // beside the box: must not throw the drawing away
  ok(await page.isVisible('[data-mark-canvas]') && /drawing first/.test(await page.textContent('[data-status]')), 'a click in the view does not discard the drawing');
  await shot('1-box');
  await page.click('[data-note-keep]');
  await settle();
  await cmd('view-note');
  let n = await notes();
  ok(n.length === 1 && n[0].pic && await kinds() === 'oval,arrow' && n[0].marks.every((m) => m.color === 'red' && m.width === 3), 'Keep: the note has the clean picture and the two marks');

  console.log('== 2. the panel shows the picture with the marks');
  let t = await thumb();
  const cleanRed = await count(n[0].pic, RED), markedRed = await count(t.src, RED);
  ok(t.marked === '2' && t.shown && markedRed > cleanRed + 150, `thumbnail drawn with marks (red pixels ${cleanRed} clean, ${markedRed} shown)`);
  await shot('2-panel');

  console.log('== 3. save, reload, open the file');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const marks = JSON.stringify(n[0].marks);
  await load();
  await open(saved);
  n = await notes();
  ok(n.length === 1 && JSON.stringify(n[0].marks) === marks, 'the marks are still there after a reload');
  if (!(await page.isVisible('[data-notes]'))) await cmd('view-notes');
  t = await thumb();
  ok(t.marked === '2', 'and drawn in the panel');

  console.log('== 4. draw more from the panel; one Undo takes back only the box');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.click('[data-note-pic-open]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(400);
  ok(await pc(() => document.querySelector('[data-mark-canvas]').dataset.marks) === '2', 'it opens with its two marks');
  await tool('box');
  await page.click('[data-mark-color="blue"]');
  await page.click('[data-mark-width="7"]');
  const r = await pc(() => { const b = document.querySelector('[data-mark-canvas]').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  await drag([r[0] + 20, r[1] + 20], [r[0] + 120, r[1] + 80]);
  ok(await kinds() === 'oval,arrow,box', 'a blue box added');
  // Ctrl+Z inside the box takes a stroke off the picture, not a step off the model
  await page.keyboard.press('Control+z'); await settle();
  ok(await kinds() === 'oval,arrow' && await page.isVisible('[data-mark-canvas]'), 'Ctrl+Z in the open box removes the last stroke');
  await drag([r[0] + 20, r[1] + 20], [r[0] + 120, r[1] + 80]);
  await shot('4-editor');
  await page.click('[data-note-close]');
  ok(!(await page.isVisible('[data-mark-canvas]')) && await kinds() === 'oval,arrow,box', 'closed with three marks');
  ok((await thumb()).marked === '3', 'thumbnail has three');
  const features = await pc(() => window.partcraft.part.features.length);
  await ctrlZ();
  ok(await kinds() === 'oval,arrow' && await pc(() => window.partcraft.part.features.length) === features, 'one Undo removes only the box');
  await page.waitForFunction(() => document.querySelector('img[data-note-pic]')?.dataset.marked === '2');
  ok(true, 'and the thumbnail follows');

  console.log('== 5. the assistant gets the marks');
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  const list = await call('notes_list');
  ok(!list.isError && list.data.notes[0].marked === true && list.data.notes[0].has_picture === true, 'notes_list shows the note as marked');
  const pic = await call('note_picture', { id: 1 });
  const img = pic.content?.find((c) => c.type === 'image');
  ok(!pic.isError && img?.mimeType === 'image/jpeg' && pic.data?.marked === true, 'note_picture returns a JPEG flagged marked');
  const got = 'data:image/jpeg;base64,' + img.data;
  const gotRed = await count(got, RED), gotBlue = await count(got, BLUE), baseBlue = await count((await notes())[0].pic, BLUE);
  ok(gotRed > cleanRed + 150 && gotBlue < baseBlue + 50, `marks drawn in, the undone box not (red ${gotRed} vs ${cleanRed}, blue ${gotBlue} vs ${baseBlue})`);
  fs.writeFileSync(path.join(OUT, '5-note-picture.jpg'), Buffer.from(img.data, 'base64'));

  console.log('== Clear, and a smaller window');
  await page.click('[data-note-pic-open]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(300);
  await page.click('[data-mark-clear]'); await page.waitForTimeout(150);
  ok(!('marks' in (await notes())[0]) && await page.isDisabled('[data-mark-undo]'), 'Clear removes every mark');
  await page.keyboard.press('Escape');
  ok(!(await page.isVisible('[data-mark-canvas]')), 'Esc closes the box');
  await ctrlZ();
  ok(await kinds() === 'oval,arrow', 'one Undo brings the cleared marks back');
  await page.click('[data-note-pic-open]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(300);
  await page.click('[data-mark-undo]'); await page.click('[data-mark-undo]'); await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  ok(!(await page.isVisible('[data-mark-canvas]')), 'Esc also closes it after Undo last stroke emptied the picture');
  await ctrlZ(); await ctrlZ();
  ok(await kinds() === 'oval,arrow', 'two Undos bring both strokes back');
  await page.click('[data-note-pic-open]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(300);
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Escape');
  ok(!(await page.isVisible('[data-mark-canvas]')), 'Esc closes it with the focus elsewhere');
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.waitForTimeout(500);
  await page.click('[data-note-pic-open]');
  await page.waitForSelector('[data-mark-canvas]'); await page.waitForTimeout(400);
  const fit = await pc(() => { const b = document.querySelector('[data-note-box]').getBoundingClientRect(), s = document.querySelector('[data-note-box]').parentElement.getBoundingClientRect(), c = document.querySelector('[data-mark-canvas]'); const k = c.getBoundingClientRect(); return { inside: b.left >= s.left - 1 && b.top >= s.top - 1 && b.right <= s.right + 1 && b.bottom <= s.bottom + 1, ratio: Math.abs(k.width / k.height - c.width / c.height) }; });
  ok(fit.inside && fit.ratio < 0.02, 'at 1024 x 640 the box stays inside the view and the picture keeps its shape: ' + JSON.stringify(fit));
  await shot('6-small');
  await page.click('[data-note-close]');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(500);

  console.log('== a plain note, and a picture kept with Enter and no drawing');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(400);
  await cmd('view-note');
  await page.waitForTimeout(300);
  if (await page.isVisible('[data-notes]')) await cmd('view-notes');   // the Note command opens the Notes panel, which covers the right of the part: close it so the clicks reach the part
  for (const [text, ticked, p] of [['plain words', false, [32, 8, 10]], ['picture only', true, [32, 22, 10]]]) {
    if (await page.isVisible('[data-notes]')) { await cmd('view-notes'); await page.waitForTimeout(200); }   // keeping a note opens the Notes panel again, over the part
    const [x, y] = await screen3d(p);
    await page.mouse.click(x, y);
    await page.waitForSelector('[data-note-input]');
    await page.fill('[data-note-input]', text);
    if (ticked) { await page.click('[data-note-keep-pic]'); await page.waitForSelector('[data-mark-canvas]'); await page.focus('[data-note-input]'); }
    await page.press('[data-note-input]', 'Enter');
    await settle();
  }
  await cmd('view-note');
  n = await notes();
  ok(n.length === 3 && !('pic' in n[1]) && !('marks' in n[1]) && !!n[2].pic && !('marks' in n[2]), 'Enter keeps both: no picture key on the plain one, no marks key without a drawing');
  ok(problems.length === 0, 'no console or page errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

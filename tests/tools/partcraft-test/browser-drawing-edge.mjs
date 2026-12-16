#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-edge.mjs — MW.726 the edge symbol of a drawing, in the lab page https://getcadcraft.com/lab/partcraft (headless
 * Chromium): place it on an edge and drag it out, set it up in the panel, make it general, move the view, export PDF, SVG, DXF
 * and DWG, undo, save and open again, and a file with a size of 0 or 50.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-drawing-edge.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const settled = async () => { await wait(150); await page.waitForFunction(() => window.partcraft.drawing?.sheet && window.partcraft.drawing.data && !window.partcraft.drawing.pending, null, { timeout: 30000 }); await wait(150); };
  const toScreen = (x, y) => pc(([x, y]) => { const g = document.querySelector('[data-sheet] svg g').getScreenCTM(); const p = new DOMPoint(x, y).matrixTransform(g); return [p.x, p.y]; }, [x, y]);
  const drag = async (from, to) => { const a = await toScreen(...from), b = await toScreen(...to); await page.mouse.move(a[0], a[1]); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 }); await page.mouse.up(); await wait(300); await settled(); };
  const note = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.drawing?.notes?.[0] || null)));
  const laid = () => pc(() => { const s = window.partcraft.drawing.sheet; return JSON.parse(JSON.stringify({ n: s.notes[0], texts: s.texts.map((t) => t.text), front: s.maps.front, val: (() => { const q = s.texts.find((t) => /^[±+-]0\.[35]$/.test(t.text)); return q ? [q.x, q.y] : null; })() })); });
  const near = (a, b, tol = 0.05) => Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol;
  /** The panel open on the symbol: click the corner of its mark, where its value is written. */
  const pick = async (dbl = false) => { await page.keyboard.press('Escape'); await wait(200); const v = (await laid()).val; const p = await toScreen(v[0] + 1, v[1] + 1); await (dbl ? page.mouse.dblclick(p[0], p[1]) : page.mouse.click(p[0], p[1])); await wait(400); };
  const field = async (name, value) => {
    const i = page.locator(`[data-edge-field="${name}"]`);
    if (await i.evaluate((e) => e.tagName === 'SELECT')) await i.selectOption(value);
    else { await i.fill(value); await i.press('Tab'); }
    await wait(300); await settled();
  };
  const openText = async (json) => {
    await pc((t) => { window.partcraft.openText(t, 'Plate.partcraft.json'); }, json); await wait(800);   // not awaited: a refused file waits on its message box
    if (await page.isVisible('dialog[open] button[data-key="discard"]')) await page.click('dialog[open] button[data-key="discard"]');
    await wait(500);
  };
  const enter = async () => { await tool('drawing'); await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 }); await settled(); };

  page.on('dialog', (d) => d.accept().catch(() => {}));
  await h.open(); await built(); await wait(1500);
  await pc(() => { const x = document.querySelector('[data-autosave-dialog]'); if (x) { if (x.close) x.close(); x.remove(); } });
  const plate = await pc(() => {
    const { P, S } = window.partcraft; const part = P.newPart('Plate');
    const a = S.newSketch(); S.addRect(a, [0, 0], [100, 50]);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
    return P.toJSON(part);
  });
  await openText(plate); await built(); await enter();

  console.log('-- 1 place it on an edge of the front view and drag it out');
  const direct = page.locator('[data-cmd="dr-edge"]:visible').first();
  ok(await direct.count() === 1, 'the Edge tool is in the Drawing toolbar');
  await direct.click(); await wait(300);
  { const m = (await laid()).front; const p = await toScreen(m.x + m.w * 0.3, m.y + m.h); await page.mouse.click(p[0], p[1]); await wait(300); await settled(); }
  let n = await note(), s = await laid();
  ok(n?.kind === 'edge' && n.state === 'removed' && n.size === 0.3 && n.view === 'front' && !!n.ref, 'placed on the edge, material removed 0.3, holding the edge');
  ok(s.texts.includes('-0.3'), 'the sheet writes -0.3');
  { const b = s.n.box, off0 = [...n.off]; await drag([b[0] + 0.1, b[1] + 1], [b[0] + 12, b[1] + 16]); n = await note(); s = await laid(); ok(n.off[0] > off0[0] + 8 && n.off[1] > off0[1] + 10 && Math.abs(s.n.anchor[1] - (s.front.y + s.front.h)) < 0.3, 'dragged out: the symbol moves, the leader stays on the edge ' + JSON.stringify(n.off)); }
  await shot('1-placed');

  console.log('-- 2 set it up');
  await pick(true);
  ok(await page.isVisible('[data-edge-field="state"]'), 'double-click shows its settings in the panel');
  await field('state', 'burr'); await field('size', '0.5'); await field('size-min', '0.2');
  s = await laid(); n = await note();
  ok(n.size === 0.5 && n.sizeMin === 0.2 && s.texts.includes('+0.5') && s.texts.includes('+0.2'), 'Burr may stay 0.5 and 0.2: +0.5 and +0.2');
  ok(await pc(() => { const t = window.partcraft.drawing.sheet.texts; return t.find((q) => q.text === '+0.5').y > t.find((q) => q.text === '+0.2').y; }), '+0.5 is over +0.2');
  await shot('2-burr');
  await field('size', '50'); n = await note();
  ok(n.size === 0.5 && /0\.01 to 10/.test(await h.statusText()), 'a size of 50 typed in the panel is refused in words: ' + await h.statusText());
  await field('state', 'either'); s = await laid();
  ok(s.texts.includes('±0.5') && !s.texts.includes('+0.5') && !s.texts.includes('±0.2'), 'Either: ±0.5');
  await field('dir', 'h'); await field('note', 'all sharp'); n = await note();
  ok(n.dir === 'h' && n.note === 'all sharp', 'direction and note are set');
  await page.focus('[data-sheet] svg'); await page.keyboard.press('Control+z'); await wait(300); await settled(); n = await note();
  ok(n.note === '' && n.dir === 'h', 'one undo takes back one change (the note)');
  await page.keyboard.press('Control+y'); await wait(300); await settled();
  ok((await note()).note === 'all sharp', 'redo brings it back');

  console.log('-- 3 the general one');
  if (!await page.isVisible('[data-edge-field="state"]')) await pick();
  const before = await laid();
  await page.getByLabel(/General: all other edges/).check(); await wait(400); await settled();
  n = await note(); s = await laid();
  ok(n.general === true && !n.ref, 'General is on and it no longer holds the edge');
  ok(near(s.val, before.val) && s.n.anchor[0] === 0, 'it stands where it was, on the sheet: ' + s.val + ' / ' + before.val);
  const leaderLines = () => pc(() => { const d = window.partcraft.part.drawing.notes[0]; return d.general; });
  ok(await leaderLines(), 'no leader: it is the general form');
  { const b = s.n.box; await drag([b[0] + 0.1, b[1] + 1], [250, 75]); s = await laid(); ok(Math.abs(s.n.box[0] - 250) < 3, 'dragged beside the title block: ' + s.n.box.map((v) => v.toFixed(1))); }
  ok(s.n.box[2] < s.n.box[0] + 40 && s.n.box[0] > 200, 'no leader back to the view');
  await shot('3-general');

  console.log('-- 4 move the view');
  const genBox = (await laid()).n.box, genVal = (await laid()).val;
  const moveFront = async (dx, dy) => { const m = (await laid()).front; const c = [m.x + m.w / 2, m.y + m.h / 2]; await page.keyboard.press('Escape'); await wait(200); await drag(c, [c[0] + dx, c[1] + dy]); };
  let f0 = (await laid()).front;
  await moveFront(25, 15); s = await laid();
  ok(Math.abs(s.front.x - f0.x - 25) < 3 && Math.abs(s.front.y - f0.y - 15) < 3, 'the front view moved');
  ok(Math.abs(s.n.box[0] - genBox[0]) < 0.01 && Math.abs(s.n.box[1] - genBox[1]) < 0.01, 'the general symbol stayed');
  await pick();
  await page.getByLabel(/General: all other edges/).uncheck(); await wait(400); await settled();
  s = await laid(); n = await note();
  ok(n.general === false && near(s.val, genVal) && s.n.anchor[0] > 0, 'General off: a leader again, the symbol in place ' + s.val + ' / ' + genVal);
  // bring it near the front view again, so that its leader is short, then move the view
  { const m = s.front; await page.keyboard.press('Escape'); await wait(200); const v = (await laid()).val; await drag([v[0] + 1, v[1] + 1], [m.x + m.w + 15, m.y + m.h + 14]); }
  s = await laid(); const own = s.val; f0 = s.front;
  await moveFront(-15, -10); s = await laid();
  ok(near([s.val[0] - own[0], s.val[1] - own[1]], [s.front.x - f0.x, s.front.y - f0.y]) && Math.abs(s.front.x - f0.x + 15) < 3, 'the symbol with a leader follows its view');

  console.log('-- 5 export');
  await pick();
  await field('state', 'burr');
  await page.keyboard.press('Escape'); await wait(200); await page.keyboard.press('Escape'); await wait(200);
  fs.mkdirSync(h.OUT, { recursive: true });
  for (const kind of ['pdf', 'svg', 'dxf', 'dwg']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate((k) => document.querySelector(`[data-cmd="dr-${k}"]`).click(), kind)]);
    const file = path.join(h.OUT, 'edge.' + kind); await dl.saveAs(file);
    if (kind === 'dwg') { ok(fs.statSync(file).size > 1000 && fs.readFileSync(file).subarray(0, 6).toString() === 'AC1015', 'DWG downloaded (R2000)'); continue; }
    const text = kind === 'pdf' ? execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }) : fs.readFileSync(file, 'utf8');
    ok(/\+0\.5/.test(text) && /\+0\.2/.test(text) && /all sharp/.test(text), kind.toUpperCase() + ' holds +0.5, +0.2 and the note');
  }

  console.log('-- 6 save, open again, refused files');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const was = await note();
  await openText(plate); await built();
  await openText(saved); await built(); await enter();
  const sorted = (o) => JSON.stringify(o, Object.keys(o || {}).sort());
  ok(sorted(await note()) === sorted(was) && (await laid()).texts.includes('+0.5'), 'saved and opened again: every field kept ' + JSON.stringify(was));
  for (const size of [0, 50]) {
    const j = JSON.parse(saved); j.drawing.notes[0].size = size; delete j.drawing.notes[0].sizeMin;
    const msg = await pc((t) => { try { window.partcraft.P.readPart(t); return ''; } catch (e) { return e.message; } }, JSON.stringify(j));
    await openText(JSON.stringify(j));
    const shown = await pc(() => document.body.innerText);
    ok(/0\.01 to 10/.test(msg) && /0\.01 to 10/.test(shown), `a file with a size of ${size} is refused in words: ${msg}`);
    await pc(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  }
  await shot('6-refused');
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors: ' + h.problems.join(' | '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/edge-symbol/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

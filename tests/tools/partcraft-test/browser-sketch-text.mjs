#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-sketch-text.mjs — MW.7 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium): the Text tool in a
 * sketch. A text is placed with a real click, its words, size, font and style are typed into the panel, the letters are Extruded and
 * the volume is read back against the outlines' own area, the text is edited (words, then font and style, then a drag), a Cut is made
 * with it, and the part is saved and opened again (and edited once more afterwards). First on the mesh kernel, then with Exact Solids on.
 *   PC_EXACT=0 node tools/partcraft-test/browser-sketch-text.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/source-sans-font public_html/assets/vendor/poppins-font

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, built, shot } = h;
const near = (a, b, r = 1e-4) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const numbers = {};

const area = (flat) => { let s = 0; const n = flat.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += flat[2 * j] * flat[2 * i + 1] - flat[2 * i] * flat[2 * j + 1]; return s / 2; };
const readPart = () => pc(() => {
  const r = window.partcraft.regen, sk = window.partcraft.part.features.find((f) => f.type === 'sketch')?.sketch;
  return {
    vol: r.stats?.volume ?? null, min: r.stats?.bbox.min, max: r.stats?.bbox.max,
    bad: [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message),
    krn: r.krn ? `${r.krn.engine}/${r.krn.method}${r.krn.fallback ? ' FALLBACK ' + r.krn.fallback : ''}` : 'mesh (no krn)',
    texts: (sk?.texts || []).map((t) => ({ ...t, loops: t.loops })),
  };
});
const inkArea = (t) => t.loops.reduce((a, l) => a + area(l), 0);

async function suite(label) {
  const L = (s) => `[${label}] ${s}`;
  console.log(`\n== ${label}: a part with one sketch on the Front plane`);
  const sid = await pc(() => {
    const w = window.partcraft;
    const f = w.commit('MW7 sketch', () => w.P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' } }));
    w.editSketch(f.id, true);
    return f.id;
  });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  ok(true, L('the sketch is open'));

  console.log(`\n== ${label}: the Text tool`);
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  ok(await pc(() => window.partcraft.editor.tool === 'text'), L('the Text command turns the tool on'));
  ok(/Text: click/.test(await h.statusText()), L('the status line says what to do: "' + (await h.statusText()) + '"'));
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  let r = await readPart();
  ok(r.texts.length === 1 && r.texts[0].text === 'Text' && r.texts[0].loops.length >= 4, L(`one click puts "${r.texts[0]?.text}" in the sketch (${r.texts[0]?.loops.length} outlines), selected`));
  ok(await page.locator('[data-text]').count() === 1, L('the panel shows the text block'));
  await shot(`text-${label}-1-placed`);

  console.log(`\n== ${label}: typing into the panel`);
  const words = page.locator('[data-text-words]');
  await words.fill('Hello\nWorld'); await words.dispatchEvent('change'); await page.waitForTimeout(300);
  r = await readPart();
  ok(r.texts[0].text === 'Hello\nWorld' && r.texts[0].loops.length >= 10, L(`the words changed to two lines: ${r.texts[0].loops.length} outlines`));
  const size = page.locator('[data-text-field="size"]');
  await size.fill('12'); await size.dispatchEvent('change'); await page.waitForTimeout(300);
  await page.locator('[data-text-field="x"]').fill('5'); await page.locator('[data-text-field="x"]').dispatchEvent('change'); await page.waitForTimeout(200);
  await page.locator('[data-text-field="y"]').fill('20'); await page.locator('[data-text-field="y"]').dispatchEvent('change'); await page.waitForTimeout(200);
  await page.locator('[data-text-flag="bold"]').check(); await page.waitForTimeout(400);
  r = await readPart();
  const t0 = r.texts[0];
  ok(t0.size === 12 && t0.x === 5 && t0.y === 20 && t0.bold === true, L(`size 12, anchor (5, 20), bold: ${JSON.stringify({ size: t0.size, x: t0.x, y: t0.y, bold: t0.bold })}`));
  await page.locator('[data-text-words]').fill('Hole'); await page.locator('[data-text-words]').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.locator('[data-fp-button]').click(); await page.locator('[data-fp-value="serif"]').click(); await page.waitForTimeout(500);
  await page.getByLabel('Align', { exact: true }).selectOption('center'); await page.waitForTimeout(300);
  r = await readPart();
  ok(r.texts[0].text === 'Hole' && r.texts[0].font === 'serif' && r.texts[0].align === 'center', L(`words "Hole", serif, centred: ${r.texts[0].font}/${r.texts[0].align}`));
  await shot(`text-${label}-2-edited`);

  console.log(`\n== ${label}: Extrude the letters`);
  const eid = await pc((id) => { const w = window.partcraft; w.exitSketch(); return w.commit('MW7 extrude', () => w.P.addFeature(w.part, 'extrude', { sketch: id, op: 'add', end: 'blind', depth: 5 })).id; }, sid);
  await built();
  r = await readPart();
  let ink = inkArea(r.texts[0]);
  ok(!r.bad.length && near(r.vol, ink * 5), L(`volume ${r.vol?.toFixed(4)} = ink area ${ink.toFixed(4)} x 5${r.bad.length ? ' ' + r.bad : ''}`));
  numbers[label] = { engine: r.krn, volume: r.vol, ink, bbox: [r.min, r.max] };
  ok(near(r.max[2] - r.min[2], 5), L(`depth 5: z ${r.min[2].toFixed(3)}..${r.max[2].toFixed(3)}`));
  // "Hole" in bold serif has an o and e: the volume is below the solid outer outlines
  const outer = r.texts[0].loops.filter((l) => area(l) > 0).reduce((a, l) => a + area(l), 0);
  ok(r.vol < outer * 5 - 1, L(`the inside of the o is empty: ${r.vol.toFixed(2)} < ${(outer * 5).toFixed(2)} (outer outlines only)`));
  await shot(`text-${label}-3-extruded`);

  console.log(`\n== ${label}: edit the text afterwards (words, font, style)`);
  await pc((id) => window.partcraft.editSketch(id), sid);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  // a real click on the letters selects the text again
  const at = await pc(() => { const w = window.partcraft, sk = w.part.features.find((f) => f.type === 'sketch').sketch, t = sk.texts[0]; const l = w.S.textLoopsFor ? null : null; void l; const loops = (w.editor.sk.texts[0].loops); const a = (t.angle || 0) * Math.PI / 180; const p = [t.x + loops[0][0], t.y + loops[0][1]]; void a; return w.editor.toScreen(p); });
  const box = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(box.x + at[0], box.y + at[1]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 5000 });
  ok(await page.locator('[data-text]').count() === 1, L('a click on the letters selects the text and shows its panel'));
  await page.locator('[data-text-words]').fill('Hello World 08'); await page.locator('[data-text-words]').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.locator('[data-fp-button]').click(); await page.locator('[data-fp-value="mono"]').click(); await page.waitForTimeout(500);   // MW.655: the font list
  await page.locator('[data-text-flag="italic"]').check(); await page.waitForTimeout(400);
  await pc(() => window.partcraft.exitSketch()); await built();
  r = await readPart();
  const t1 = r.texts[0];
  ink = inkArea(t1);
  ok(t1.text === 'Hello World 08' && t1.font === 'mono' && t1.italic === true && !r.bad.length && near(r.vol, ink * 5), L(`edited: "${t1.text}", ${t1.font}${t1.italic ? ' italic' : ''}, volume ${r.vol?.toFixed(4)} = ink ${ink.toFixed(4)} x 5`));
  numbers[label].edited = { text: t1.text, volume: r.vol };
  ok(r.vol > numbers[label].volume, L('more letters, more material'));
  await shot(`text-${label}-4-edited-extrude`);

  console.log(`\n== ${label}: a Cut with text`);
  // a slab under the letters (z 0..5, bigger than they are) so the cut meets material everywhere
  await pc(() => {
    const w = window.partcraft;
    const g = w.commit('MW7 slab sketch', () => { const sk = w.S.newSketch(); w.S.addRect(sk, [-150, -50], [250, 100]); return w.P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); });
    w.commit('MW7 slab', () => w.P.addFeature(w.part, 'extrude', { sketch: g.id, op: 'add', end: 'blind', depth: 5 }));
  });
  await built();
  ok(near((await readPart()).vol, 400 * 150 * 5, 1e-9), L('the slab 400 x 150 x 5 covers the letters: ' + (await readPart()).vol));
  await pc((id) => {
    const w = window.partcraft;
    const g = w.commit('MW7 text on top', () => {
      const sk = w.S.newSketch();
      return w.P.addFeature(w.part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 5], n: [0, 0, 1] }, sketch: sk });
    });
    window.__cutSketch = g.id;
    void id;
  }, sid);
  await pc(() => window.partcraft.editSketch(window.__cutSketch, true));
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setTool('text'));
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.5);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 15000 });
  await page.locator('[data-text-words]').fill('0'); await page.locator('[data-text-words]').dispatchEvent('change'); await page.waitForTimeout(300);
  await page.locator('[data-text-field="size"]').fill('3'); await page.locator('[data-text-field="size"]').dispatchEvent('change'); await page.waitForTimeout(300);
  await pc(() => window.partcraft.exitSketch());
  const volBefore = (await readPart()).vol;
  await pc(() => { const w = window.partcraft; w.commit('MW7 cut', () => w.P.addFeature(w.part, 'extrude', { sketch: window.__cutSketch, op: 'cut', end: 'blind', depth: 2 })); });
  await built();
  const cutInk = await pc(() => { const sk = window.partcraft.part.features.find((f) => f.id === window.__cutSketch).sketch, t = sk.texts[0]; let s = 0; for (const l of t.loops) { const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += (l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]) / 2; } return s; });
  r = await readPart();
  ok(!r.bad.length && near(volBefore - r.vol, cutInk * 2, 1e-3), L(`the cut removed ${(volBefore - r.vol).toFixed(4)} = ink ${cutInk.toFixed(4)} x 2 (volume ${volBefore.toFixed(3)} -> ${r.vol.toFixed(3)})`));
  numbers[label].cut = { removed: volBefore - r.vol, ink: cutInk };

  console.log(`\n== ${label}: save and open again`);
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  ok(j.version === 44 && j.features.find((f) => f.type === 'sketch').sketch.texts.length === 1, L(`the file holds the text (version ${j.version})`));
  const volSaved = r.vol;
  await pc((tx) => window.partcraft.openText(tx, 'MW7.partcraft.json'), text); await built();
  r = await readPart();
  ok(!r.bad.length && near(r.vol, volSaved, 1e-9) && r.texts[0].text === 'Hello World 08' && r.texts[0].font === 'mono', L(`reopened: volume ${r.vol?.toFixed(4)} = ${volSaved.toFixed(4)}, text "${r.texts[0]?.text}" still text`));
  // still editable as text after the reopen
  await pc((id) => window.partcraft.editSketch(id), sid);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  const at2 = await pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
  await page.mouse.click(box.x + at2[0], box.y + at2[1]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 5000 });
  await page.locator('[data-text-words]').fill('Again'); await page.locator('[data-text-words]').dispatchEvent('change'); await page.waitForTimeout(400);
  await pc(() => window.partcraft.exitSketch()); await built();
  r = await readPart();
  ok(!r.bad.length && r.texts[0].text === 'Again' && inkArea(r.texts[0]) !== inkArea(t1), L(`edited after reopening: "${r.texts[0].text}", ink ${inkArea(r.texts[0]).toFixed(3)} (was ${inkArea(t1).toFixed(3)}), volume ${r.vol?.toFixed(4)}`));
  console.log('  undo list: ' + JSON.stringify(await pc(() => window.partcraft.hist.undoStack.map((x) => x.label).slice(-4))));
  // undo steps back
  await pc(() => window.partcraft.undoRedo(true)); await built();
  r = await readPart();
  ok(r.texts[0].text !== 'Again', L(`undo steps back the words ("${r.texts[0].text}")`));
  numbers[label].reopened = { volume: volSaved };
}

// ---------------------------------------------------------------- MW.37: stencil bridges (steps 1 to 8 of the brief)
async function stencilSuite() {
  const L = (m) => `[stencil] ${m}`;
  console.log('\n== stencil: a 120 x 40 x 3 plate, "boa8" 20 mm cut through');
  const ids = await pc(() => {
    const w = window.partcraft, { P, S } = w;
    const base = w.commit('MW37 plate sketch', () => { const sk = S.newSketch(); S.addRect(sk, [-10, -20], [110, 20]); return P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); });
    const ex = w.commit('MW37 plate', () => P.addFeature(w.part, 'extrude', { sketch: base.id, op: 'add', end: 'blind', depth: 3 }));
    const tx = w.commit('MW37 text sketch', () => P.addFeature(w.part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 3], n: [0, 0, 1] } }));
    w.editSketch(tx.id, true);
    return { tx: tx.id };
  });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  const fill = async (sel, v) => { const e = page.locator(sel); await e.fill(String(v)); await e.dispatchEvent('change'); await page.waitForTimeout(350); };
  await fill('[data-text-words]', 'boa8');
  await fill('[data-text-field="size"]', 20); await fill('[data-text-field="x"]', 5); await fill('[data-text-field="y"]', -8);
  const sk = () => pc(() => { const f = window.partcraft.part.features.filter((x) => x.type === 'sketch')[1]; return JSON.parse(JSON.stringify(f.sketch.texts[0])); });
  let t0 = await sk();
  ok(t0.text === 'boa8' && t0.size === 20 && !t0.stencil, L(`text "${t0.text}", size ${t0.size}, no stencil`));
  await pc(() => window.partcraft.exitSketch());
  await pc((id) => window.partcraft.commit('MW37 cut', () => window.partcraft.P.addFeature(window.partcraft.part, 'extrude', { sketch: id, op: 'cut', end: 'through' })), ids.tx);
  await built();
  let r = await readPart();
  ok(!r.bad.length, L('step 1: the cut builds' + (r.bad.length ? ' ' + r.bad : '')));
  const info1 = await pc(() => ({ bodies: window.partcraft.regen.stats.bodies, vol: window.partcraft.regen.stats.volume }));
  ok(info1.bodies > 1, L(`step 1: plain letters cut through: ${info1.bodies} pieces (the middles fall out as separate pieces), volume ${info1.vol.toFixed(3)}`));
  const plainVol = info1.vol;

  console.log('\n== stencil: tick, width 1.5');
  await pc((id) => window.partcraft.editSketch(id, true), ids.tx);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  const pick = () => pc(() => { const e = window.partcraft.editor; e.sel.clear(); e.sel.add(e.sk.texts[0].id); e.host.changed(); e.draw(); });
  await pick();
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 5000 });
  ok(await page.locator('[data-text-stencil]').count() >= 1, L('the panel shows the Stencil bridges tick'));
  await page.locator('input[type="checkbox"][data-text-stencil]').check(); await page.waitForTimeout(500);
  ok(await page.locator('[data-text-stencil="width"]').count() === 1, L('ticking shows Width, count, direction and height'));
  await fill('[data-text-stencil="width"]', 1.5);
  const line = (await page.locator('[data-text-stencil-info]').textContent()).trim();
  ok(/^5 insides bridged/.test(line), L(`step 2: the panel says "${line}"`));
  await shot('stencil-1-panel');
  await pc(() => window.partcraft.exitSketch()); await built();
  r = await readPart();
  const info2 = await pc(() => ({ bodies: window.partcraft.regen.stats.bodies, vol: window.partcraft.regen.stats.volume }));
  ok(!r.bad.length && info2.bodies === 1, L(`step 2: the cut plate is ${info2.bodies} piece, volume ${info2.vol.toFixed(3)} (plain cut ${plainVol.toFixed(3)})`));
  const bars = await pc(async () => {
    const TX = await import('/assets/apps/partcraft/dev/sketch-text.js');
    const rec = window.partcraft.part.features.filter((x) => x.type === 'sketch')[1].sketch.texts[0];
    const sr = TX.stencilOf(rec);
    return { n: sr.bars.length, widths: sr.bars.map((l) => { let a = 1e9, b = -1e9; for (let i = 0; i < l.length; i += 2) { a = Math.min(a, l[i]); b = Math.max(b, l[i]); } return b - a; }), area: sr.bars.reduce((s, l) => { let q = 0; const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) q += l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]; return s + q / 2; }, 0) };
  });
  ok(bars.n === 5 && bars.widths.every((x) => Math.abs(x - 1.5) < 1e-3), L(`step 2: ${bars.n} bars, widths measured ${bars.widths.map((x) => x.toFixed(4)).join(', ')}`));
  ok(near(info2.vol - plainVol, bars.area * 3, 2e-4), L(`step 2: material gained ${(info2.vol - plainVol).toFixed(3)} = bars ${bars.area.toFixed(3)} x 3`));
  await shot('stencil-2-plate');
  const stClick = async () => { await pc((id) => window.partcraft.editSketch(id, true), ids.tx); await page.waitForFunction(() => window.partcraft.mode === 'sketch'); await pick(); await page.waitForTimeout(200); };
  const leave = async () => { await pc(() => window.partcraft.exitSketch()); await built(); return pc(() => ({ bodies: window.partcraft.regen.stats.bodies, vol: window.partcraft.regen.stats.volume, bad: [...window.partcraft.regen.results].filter(([, x]) => x.status !== 'ok').length })); };

  console.log('\n== stencil: two per inside, angle 90');
  await stClick();
  await page.locator('select[data-text-stencil="count"]').selectOption('2'); await page.waitForTimeout(500);
  t0 = await sk();
  const two = await pc(async () => { const TX = await import('/assets/apps/partcraft/dev/sketch-text.js'); const sr = TX.stencilOf(window.partcraft.part.features.filter((x) => x.type === 'sketch')[1].sketch.texts[0]); return { bars: sr.bars.length, bridged: sr.bridged }; });
  ok(t0.stencil.count === 2 && two.bars >= 5 && two.bars <= 10, L(`step 3: two per inside: ${two.bars} bars for ${two.bridged} insides (an inside with room on one side only gets one: the b and 8 inner sides touch the next inside)`));
  await fill('[data-text-stencil="angle"]', 90);
  const ang = await pc(async () => { const TX = await import('/assets/apps/partcraft/dev/sketch-text.js'); const sr = TX.stencilOf(window.partcraft.part.features.filter((x) => x.type === 'sketch')[1].sketch.texts[0]); return sr.bars.map((l) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < l.length; i += 2) { a = Math.min(a, l[i]); b = Math.max(b, l[i]); c = Math.min(c, l[i + 1]); d = Math.max(d, l[i + 1]); } return [b - a, d - c]; }); });
  ok(ang.length > 0 && ang.every(([dx, dy]) => Math.abs(dy - 1.5) < 1e-3 && dx > dy), L(`step 3: angle 90, the bars run sideways: ${ang.map(([dx, dy]) => dx.toFixed(2) + 'x' + dy.toFixed(2)).join(' ')}`));
  let inf = await leave();
  ok(!inf.bad && inf.bodies === 1, L(`step 3: one piece (${inf.bodies}), volume ${inf.vol.toFixed(3)}`));
  await shot('stencil-3-sideways');

  console.log('\n== stencil: height 1');
  await stClick();
  await fill('[data-text-stencil="angle"]', 0);
  await page.locator('select[data-text-stencil="count"]').selectOption('1'); await page.waitForTimeout(400);
  const before = (await leave()).vol;
  await stClick();
  await fill('[data-text-stencil="height"]', 1);
  inf = await leave();
  ok(!inf.bad && inf.bodies === 1, L(`step 4: height 1 builds, one piece`));
  ok(near(before - inf.vol, bars.area * 2, 2e-4), L(`step 4: the bars are cut down 2 from the sketch side: volume ${before.toFixed(3)} to ${inf.vol.toFixed(3)} = bars ${bars.area.toFixed(3)} x 2`));
  const levels = await pc(() => { const p = window.partcraft.regen.mesh.positions, hit = new Set(); for (let i = 0; i < p.length; i += 3) hit.add(+p[i + 2].toFixed(3)); return [...hit].sort((a, b) => a - b); });
  const zTop = levels[levels.length - 1], zLow = levels[0];
  ok(Math.abs((zTop - zLow) - 3) < 1e-3 && levels.some((z) => Math.abs(z - (zLow + 1)) < 1e-3), L(`step 4: faces at the plate's ${zLow}, ${zLow + 1} (bar tops, 1 above the far side) and ${zTop}`));
  await pc(() => { const w = window.partcraft; w.settings; });
  await shot('stencil-4-height');

  console.log('\n== stencil: boat, size 30; untick; undo and redo');
  await stClick();
  await fill('[data-text-words]', 'boat'); await fill('[data-text-field="size"]', 30);
  const boat = (await page.locator('[data-text-stencil-info]').textContent()).trim();
  ok(/^3 insides bridged/.test(boat), L(`step 5: "boat" at 30: "${boat}"`));
  await page.locator('input[type="checkbox"][data-text-stencil]').uncheck(); await page.waitForTimeout(400);
  t0 = await sk();
  ok(!t0.stencil && await page.locator('[data-text-stencil="width"]').count() === 0, L('step 5: untick: plain outlines (no stencil, settings gone)'));
  await pc(() => window.partcraft.undoRedo(true)); await page.waitForTimeout(300);
  ok((await sk()).stencil?.width === 1.5, L('step 5: undo brings the stencil back'));
  await pc(() => window.partcraft.undoRedo(false)); await page.waitForTimeout(300);
  ok(!(await sk()).stencil, L('step 5: redo unticks again'));
  await pc(() => window.partcraft.exitSketch());

  console.log('\n== stencil: "ij"');
  await stClick();
  await fill('[data-text-words]', 'ij'); await fill('[data-text-field="size"]', 20);
  await page.locator('input[type="checkbox"][data-text-stencil]').check(); await page.waitForTimeout(500);
  const none = (await page.locator('[data-text-stencil-info]').textContent()).trim();
  ok(/No insides/.test(none), L(`step 6: "ij": "${none}"`));
  t0 = await sk();
  ok(t0.loops.length === 4, L(`step 6: the dots stay their own outlines (${t0.loops.length} loops)`));

  console.log('\n== stencil: DXF of the sketch, save and reload');
  await fill('[data-text-words]', 'boa8');
  const dxf = await pc(async () => {
    const w = window.partcraft, XP = await import('/assets/apps/partcraft/dev/export.js');
    const f = w.part.features.filter((x) => x.type === 'sketch')[1];
    const d = XP.dxfSketch(f.sketch), TX = await import('/assets/apps/partcraft/dev/sketch-text.js');
    return { polylines: (d.text.match(/POLYLINE/g) || []).length, plain: f.sketch.texts[0].loops.length, bridged: TX.allTextLoops(f.sketch).length };
  });
  ok(dxf.polylines === dxf.bridged && dxf.bridged < dxf.plain, L(`step 7: the sketch DXF holds the ${dxf.bridged} bridged outlines (plain letters: ${dxf.plain})`));
  await pc(() => window.partcraft.exitSketch()); await built();
  const stBefore = JSON.stringify((await sk()).stencil);
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  const vSaved = (await pc(() => window.partcraft.regen.stats.volume));
  await pc((j) => { const w = window.partcraft; w.liveReplace(w.P.readPart(j)); }, saved);
  await built();
  const re = await pc(() => ({ vol: window.partcraft.regen.stats.volume, st: window.partcraft.part.features.filter((x) => x.type === 'sketch')[1].sketch.texts[0].stencil }));
  ok(near(re.vol, vSaved, 1e-9) && JSON.stringify(re.st) === stBefore && re.st.width > 0, L(`step 8: save and reload: same volume ${re.vol.toFixed(3)}, stencil ${JSON.stringify(re.st)}`));
  const oldFile = JSON.parse(saved); delete oldFile.features.filter((x) => x.type === 'sketch')[1].sketch.texts[0].stencil;
  await pc((j) => { const w = window.partcraft; w.liveReplace(w.P.readPart(j)); }, JSON.stringify(oldFile));
  await built();
  const old = await pc(() => ({ bodies: window.partcraft.regen.stats.bodies, bad: [...window.partcraft.regen.results].filter(([, x]) => x.status !== 'ok').length }));
  ok(!old.bad && old.bodies > 1, L(`step 8: a file with text from before opens unchanged (plain letters, ${old.bodies} pieces)`));
}

/** 0.14 MW.550: kerning, letter spacing, equal-width figures through the panel (acceptance 1 to 5). */
async function spacingSuite() {
  const L = (s) => `[spacing] ${s}`;
  console.log('\n== spacing: a sketch with one text');
  const sid = await pc(() => { const w = window.partcraft; const f = w.commit('MW550 sketch', () => w.P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' } })); w.editSketch(f.id, true); return f.id; });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  const rec = () => pc(() => { const t = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch.texts[0]; let x0 = 1e9, x1 = -1e9; for (const l of t.loops) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); } return { kern: t.kern, tracking: t.tracking, tabular: t.tabular, width: x1 - x0, n: t.loops.length, font: t.font }; });
  const set = async (sel, v) => { const e = page.locator(sel); await e.fill(String(v)); await e.dispatchEvent('change'); await page.waitForTimeout(400); };
  const reselect = async () => {
    const at = await pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
    const box = await page.locator('canvas[data-sketch-canvas]').boundingBox();
    await page.mouse.click(box.x + at[0], box.y + at[1]);
    await page.waitForSelector('[data-text-flag="kern"]', { timeout: 5000 });
  };
  ok((await rec()).kern === true, L('new text has Kerning on'));
  await set('[data-text-words]', 'AVATAR To.'); await set('[data-text-field="size"]', 20);
  await page.locator('[data-fp-button]').click(); await page.locator('[data-fp-value="serif"]').click(); await page.waitForTimeout(500);
  const on = await rec();
  await page.locator('[data-text-flag="kern"]').uncheck(); await page.waitForTimeout(400);
  const off = await rec();
  ok(on.width < off.width - 0.2, L(`step 1: serif 20 mm "AVATAR To.": kerning on ${on.width.toFixed(2)} mm < off ${off.width.toFixed(2)} mm`));
  await shot('spacing-1-kern');
  await page.locator('[data-text-flag="kern"]').check(); await page.waitForTimeout(400);
  await set('[data-text-field="tracking"]', 50);
  const w50 = await rec();
  ok(w50.tracking === 50 && w50.width > on.width + 5, L(`step 2: spacing 50: ${w50.width.toFixed(2)} mm (was ${on.width.toFixed(2)})`));
  await set('[data-text-field="tracking"]', -10);
  const refused = await rec();
  ok(refused.tracking === 50 && /cross/i.test(await h.statusText()), L(`step 2: serif -10 would make serifs cross: refused in words, the text stays at 50: "${await h.statusText()}"`));
  await set('[data-text-field="tracking"]', -5);
  const wm = await rec();
  ok(wm.tracking === -5 && wm.width < on.width, L(`step 2: spacing -5: ${wm.width.toFixed(2)} mm < ${on.width.toFixed(2)}`));
  await pc(() => window.partcraft.exitSketch());
  await pc((id) => window.partcraft.commit('MW550 extrude', () => window.partcraft.P.addFeature(window.partcraft.part, 'extrude', { sketch: id, op: 'add', end: 'blind', depth: 3 })).id, sid);
  await built();
  const r = await readPart();
  ok(!r.bad.length && near(r.vol, inkArea(r.texts[0]) * 3), L(`step 2: Extrude builds every letter, volume ${r.vol?.toFixed(3)} = ink x 3`));
  await pc((id) => window.partcraft.editSketch(id), sid); await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await reselect();
  // step 3: figures
  await set('[data-text-field="tracking"]', 0);
  await page.locator('[data-fp-button]').click(); await page.locator('[data-fp-value="sans"]').click(); await page.waitForTimeout(500);
  await page.locator('[data-text-flag="tabular"]').check(); await page.waitForTimeout(300);
  await set('[data-text-words]', '1111');
  const a = await rec(); await set('[data-text-words]', '8888'); const b = await rec();
  ok(a.tabular === true && Math.abs(a.width - b.width) < 0.5 * 20 * 0.2, L(`step 3: "1111" ${a.width.toFixed(2)} mm and "8888" ${b.width.toFixed(2)} mm with Equal-width figures (ink widths differ only by the side space of the 1; the cells are equal)`));
  // step 4: stencil with spacing
  await set('[data-text-words]', 'boat'); await set('[data-text-field="tracking"]', 20);
  await page.locator('[data-text-stencil]').first().check(); await page.waitForTimeout(500);
  const info = (await page.locator('[data-text-stencil-info]').textContent()).trim();
  await pc(() => window.partcraft.exitSketch()); await built();
  const r4 = await readPart();
  ok(/bridged/.test(info) && !r4.bad.length, L(`step 4: stencil with spacing 20: "${info}"; builds, no errors`));
  // step 5: save, reload, undo
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc((j) => { const w = window.partcraft; w.liveReplace(w.P.readPart(j)); }, saved); await built();
  const re = await rec();
  ok(re.kern === true && re.tracking === 20 && re.tabular === true, L(`step 5: save and reload keeps the three settings: ${JSON.stringify({ kern: re.kern, tracking: re.tracking, tabular: re.tabular })}`));
  await pc((id) => window.partcraft.editSketch(id), sid); await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await reselect();
  await set('[data-text-field="tracking"]', 80);
  await page.locator('[data-text-flag="tabular"]').uncheck(); await page.waitForTimeout(300);
  await page.locator('[data-text-flag="kern"]').uncheck(); await page.waitForTimeout(300);
  let x = await rec();
  ok(!x.kern && !x.tabular && x.tracking === 80, L('step 5: three edits made'));
  await pc(() => window.partcraft.undoRedo(true)); await page.waitForTimeout(400); x = await rec();
  ok(x.kern === true && !x.tabular && x.tracking === 80, L('step 5: undo 1 brings Kerning back'));
  await pc(() => window.partcraft.undoRedo(true)); await page.waitForTimeout(400); x = await rec();
  ok(x.kern === true && x.tabular === true && x.tracking === 80, L('step 5: undo 2 brings Equal-width figures back'));
  await pc(() => window.partcraft.undoRedo(true)); await page.waitForTimeout(400); x = await rec();
  ok(x.tracking === 20, L('step 5: undo 3 brings spacing back to 20'));
  await shot('spacing-5-undone');
}

// ---------------------------------------------------------------- MW.1118: a font tried on the text while the list is moved through
async function tryFontSuite() {
  const L = (m) => `[try] ${m}`;
  console.log('\n== try: arrows over the font list draw the text in that font, nothing is written');
  await pc(() => {
    const w = window.partcraft;
    const f = w.commit('MW1118 sketch', () => w.P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' } }));
    w.editSketch(f.id, true);
  });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  const fill = async (sel, v) => { const e = page.locator(sel); await e.fill(String(v)); await e.dispatchEvent('change'); await page.waitForTimeout(350); };
  await fill('[data-text-words]', 'Hello');
  const state = () => pc(() => { const w = window.partcraft; return { json: w.P.toJSON(w.part), undo: w.hist.undoStack.length, font: w.editor.sk.texts[0].font, tryLoops: w.editor.textTry ? JSON.stringify(w.editor.textTry.loops) : null, ownLoops: JSON.stringify(w.editor.sk.texts[0].loops) }; });
  const button = page.locator('[data-fp-button]');
  const base = await state();
  ok(base.font === 'sans' && base.tryLoops === null, L('the text is "Hello" in sans, no try showing'));
  // fonts loaded by a try (counted through the network)
  const fontReqs = [], sampleReqs = []; page.on('request', (rq) => { if (/\.(ttf|otf|woff2?)(\?|$)/.test(rq.url())) (rq.resourceType() === 'font' ? sampleReqs : fontReqs).push(rq.url()); });   // a fetch is the try loading a font; type 'font' is the list drawing its own sample words (MW.702), not the try
  await button.click(); await page.waitForTimeout(300);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(700);
  const mid = await state();
  const onValue = await pc(() => document.querySelector('[data-fp-list] .is-active')?.dataset.fpValue);
  ok(mid.tryLoops !== null && mid.tryLoops !== base.ownLoops, L(`resting on "${onValue}" draws the text in it (the points the view holds differ)`));
  ok(mid.json === base.json && mid.undo === base.undo && mid.font === 'sans', L('nothing written: the part JSON, the undo depth and the text\'s own font are unchanged'));
  await shot('try-1-resting');
  // ten quick moves: only the last is made
  const before = fontReqs.length;
  for (let i = 0; i < 10; i++) { await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40); }
  await page.waitForTimeout(800);
  const quick = await state();
  ok(fontReqs.length - before <= 2, L(`ten quick moves: the try fetched ${fontReqs.length - before} font files (at most 2; the list drew ${sampleReqs.length} sample fonts)`));
  ok(quick.json === base.json && quick.undo === base.undo, L('still nothing written after ten moves'));
  // pointer resting on a row
  const row = page.locator('[data-fp-list] [data-fp-value="mono"]'); await row.scrollIntoViewIfNeeded();
  const bb = await row.boundingBox(); await page.mouse.move(bb.x + 20, bb.y + 5); await page.mouse.move(bb.x + 24, bb.y + 6); await page.waitForTimeout(700);
  const ptr = await state();
  ok(ptr.tryLoops !== null && ptr.tryLoops !== quick.tryLoops && ptr.json === base.json, L('the pointer resting on a row draws that font, nothing written'));
  // Esc restores
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const esc = await state();
  ok(esc.tryLoops === null && esc.font === 'sans' && esc.json === base.json && esc.undo === base.undo, L('Escape: the try is gone, the text is sans, JSON and undo depth unchanged'));
  // Enter chooses with one step
  await button.click(); await page.waitForTimeout(300);
  await page.locator('[data-fp-list] [data-fp-value="serif"]').scrollIntoViewIfNeeded();
  await pc(() => document.querySelector('[data-fp-search]').focus());
  const rowS = page.locator('[data-fp-list] [data-fp-value="serif"]'); const sb = await rowS.boundingBox();
  await page.mouse.move(sb.x + 20, sb.y + 5); await page.mouse.move(sb.x + 24, sb.y + 6); await page.waitForTimeout(600);
  await page.keyboard.press('Enter'); await page.waitForTimeout(1000);
  const done = await state();
  ok(done.font === 'serif' && done.undo === base.undo + 1 && done.tryLoops === null, L(`a choice: serif, one undo step (${base.undo} to ${done.undo}), no try left`));
  await shot('try-2-chosen');
}

// ---------------------------------------------------------------- MW.655: the font list, this computer's fonts, a missing one, four more fonts
async function fontSuite() {
  const L = (m) => `[fonts] ${m}`;
  console.log('\n== fonts: the list');
  try { await ctx.grantPermissions(['local-fonts'], { origin: h.BASE }); } catch { /* an older bundled Chromium does not know the permission; the page's font list is then the built-in set */ }
  const ids = await pc(() => {
    const w = window.partcraft, { P, S } = w;
    const base = w.commit('MW655 plate sketch', () => { const sk = S.newSketch(); S.addRect(sk, [-10, -20], [150, 30]); return P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); });
    w.commit('MW655 plate', () => P.addFeature(w.part, 'extrude', { sketch: base.id, op: 'add', end: 'blind', depth: 3 }));
    const tx = w.commit('MW655 text sketch', () => P.addFeature(w.part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 3], n: [0, 0, 1] } }));
    w.editSketch(tx.id, true);
    return { tx: tx.id };
  });
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  const cv = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  const fill = async (sel, v) => { const e = page.locator(sel); await e.fill(String(v)); await e.dispatchEvent('change'); await page.waitForTimeout(350); };
  await fill('[data-text-words]', 'Boa8 fjord'); await fill('[data-text-field="size"]', 15); await fill('[data-text-field="x"]', 0); await fill('[data-text-field="y"]', 0);
  const rec = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editor.sk.texts[0])));
  const button = page.locator('[data-fp-button]'), search = page.locator('[data-fp-search]');
  // MW.702: a row's words are drawn when it scrolls into view, so each shown row is scrolled to before the list is read
  const rows = () => pc(async () => {
    const list = document.querySelector('[data-fp-list]'), shown = [...list.querySelectorAll('[data-fp-value]')].filter((o) => !o.hidden && !o.parentElement.hidden), frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    const top = list.scrollTop;
    for (const o of shown) { o.scrollIntoView({ block: 'nearest' }); await frame(); }
    list.scrollTop = top;
    return shown.map((o) => { const w = o.querySelector('.cc-fp-sample'); return { value: o.dataset.fpValue, label: (o.querySelector('.cc-fp-name') || o).textContent, sample: w ? w.textContent : null, face: (w || o).style.fontFamily }; });
  });
  await button.click();
  let list = await rows();
  ok(list.length === 19 && list.every((r) => r.face), L(`1: nineteen bundled fonts, each row in its own face: ${list.map((r) => r.label + ' [' + r.face + ']').join('; ')}`));
  const loaded = await pc(async () => { await document.fonts.ready; return [...document.fonts].filter((f) => f.family.replace(/"/g, '').startsWith('PC ')).map((f) => f.family.replace(/"/g, '') + ':' + f.status); });
  ok(loaded.length === 19 && loaded.every((x) => x.endsWith(':loaded')), L('1: the preview faces loaded: ' + loaded.join(', ')));
  await search.fill('sten');
  list = await rows();
  ok(list.length === 1 && list[0].value === 'stencil', L(`1: search "sten" leaves ${list.map((r) => r.label)}`));
  await search.fill('');
  await shot('fonts-1-list');

  console.log('\n== fonts: each row writes the words (MW.702)');
  const wordsBox = page.locator('[data-text-words]'), open = () => page.locator('[data-fp-pop]:not([hidden])').count();
  await page.keyboard.press('Escape');
  await fill('[data-text-words]', 'Hello 42');
  await button.click();
  list = await rows();
  ok(list.length === 19 && list.every((r) => r.sample === 'Hello 42' && r.face && r.label), L(`702.1: every row writes "Hello 42" in its font, name beside: ${list.map((r) => r.sample + ' | ' + r.label + ' [' + r.face + ']').join('; ')}`));
  await shot('fonts-702-1-words');
  await search.fill('stencil');
  list = await rows();
  ok(list.length === 1 && list[0].value === 'stencil' && list[0].sample === 'Hello 42', L(`702.1: search "stencil" leaves ${list.map((r) => r.sample + ' | ' + r.label)}`));
  await shot('fonts-702-2-search');
  await search.fill('');
  await wordsBox.click(); await wordsBox.fill('AB');
  list = await rows();
  ok(await open() === 1 && list.length === 19 && list.every((r) => r.sample === 'AB'), L(`702.2: typing "AB" with the list open: ${list.map((r) => r.sample).join(',')}`));
  await shot('fonts-702-3-typed');
  await wordsBox.fill('');
  list = await rows();
  ok(await open() === 1 && list.every((r) => r.sample === null && r.face && r.label), L(`702.3: empty text: names in their own face (${list.map((r) => r.label).slice(0, 3).join(', ')} …)`));
  await shot('fonts-702-4-empty');
  await wordsBox.fill('The quick brown fox jumps over the lazy dog');
  list = await rows();
  ok(list.every((r) => r.sample === 'The quick brown fox jump\u2026'), L(`702: long words are cut: "${list[0].sample}"`));
  // words typed with the list open are applied with the picked font
  await wordsBox.fill('AB');
  await page.locator('[data-fp-value="stencil"]').click(); await page.waitForTimeout(1200);
  let got = await rec();
  ok(got.text === 'AB' && got.font === 'stencil' && await open() === 0, L(`702: a pick applies both: text "${got.text}", font ${got.font}`));
  // words typed, focus moved into the list, then a click outside: the words are applied when the list closes
  await button.click(); await wordsBox.click(); await wordsBox.fill('Hello 42'); await search.click();
  ok(await open() === 1 && (await rec()).text === 'AB', L('702: the list stays open while the words box is left for the search box'));
  await page.mouse.click(5, 450); await page.waitForTimeout(1000);
  got = await rec();
  ok(await open() === 0 && got.text === 'Hello 42', L(`702: closing the list applies the words: "${got.text}"`));
  await fill('[data-text-words]', 'Boa8 fjord');
  await button.click(); await page.locator('[data-fp-value="sans"]').click(); await page.waitForTimeout(700);
  await button.click();

  console.log('\n== fonts: this computer');
  await page.locator('[data-fp-local]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-fp-value^="local:"]').length > 0, null, { timeout: 15000 });
  list = await rows();
  const local = list.filter((r) => r.value.startsWith('local:'));
  ok(local.length > 3 && local.every((r) => r.face.includes(r.label) && r.sample === 'Boa8 fjord'), L(`2: ${local.length} installed fonts listed, each writing the words in its own face (${local.slice(0, 6).map((r) => r.label).join(', ')} …)`));
  const pick = local.find((r) => r.label === 'DejaVu Serif') || local[0];
  await search.fill(pick.label.toLowerCase());
  await shot('fonts-2-computer');
  const before = (await rec()).loops.join();
  await page.locator(`[data-fp-value="${pick.value}"]`).click(); await page.waitForTimeout(800);
  let t1 = await rec();
  ok(t1.family === pick.label && t1.font === 'sans' && t1.loops.join() !== before, L(`2: "${pick.label}" picked: family ${t1.family}, stand-in ${t1.font}, ${t1.loops.length} outlines differ from Sans-serif`));
  ok(/on this computer/.test(await page.locator('[data-text-font-note]').textContent()), L('2: the panel says it is a computer font and what stands in for it'));
  // a computer font with PostScript (CFF) outlines is read too (0.15 MW.708), then the first pick is put back
  const cff = await pc(async () => { for (const f of await window.queryLocalFonts()) { const tag = new TextDecoder().decode((await (await f.blob()).arrayBuffer()).slice(0, 4)); if (tag === 'OTTO') return f.family; } return null; });
  if (cff) {
    const was = (await rec()).loops.join();
    await button.click(); await page.locator(`[data-fp-value="local:${cff}"]`).click(); await page.waitForTimeout(1000);
    const x = await rec();
    ok(x.family === cff && x.loops.join() !== was, L(`2: "${cff}" (PostScript outlines) sets the text: ${x.loops.length} outlines`));
    await button.click(); await page.locator(`[data-fp-value="local:${pick.value.slice(6)}"]`).click(); await page.waitForTimeout(1000);
    ok((await rec()).loops.join() === was, L(`2: "${pick.label}" picked again: the same letters as before`));
  }
  await pc(() => window.partcraft.exitSketch()); await built();
  await pc((id) => window.partcraft.commit('MW655 emboss', () => window.partcraft.P.addFeature(window.partcraft.part, 'extrude', { sketch: id, op: 'add', end: 'blind', depth: 1 })), ids.tx);
  await built();
  const ink = () => pc((id) => { const t = window.partcraft.part.features.find((f) => f.id === id).sketch.texts[0]; let s = 0; for (const l of t.loops) { const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) s += (l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]) / 2; } return s; }, ids.tx);
  const vol = () => pc(() => ({ v: window.partcraft.regen.stats.volume, bad: [...window.partcraft.regen.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message) }));
  const plate = 160 * 50 * 3;
  let r = await vol(), a = await ink();
  ok(!r.bad.length && near(r.v, plate + a), L(`2: the computer font embosses: volume ${r.v.toFixed(3)} = plate + ${a.toFixed(3)}`));
  await pc(() => window.partcraft.view.view('top')); await shot('fonts-3-embossed');

  console.log('\n== fonts: opened where the font is missing');
  const text = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const j = JSON.parse(text);
  ok(j.version === 65, L(`the file says version ${j.version}`));
  j.features.filter((f) => f.type === 'sketch').at(-1).sketch.texts[0].family = 'Not Installed Grotesk';
  const volSaved = r.v;
  await pc((tx) => window.partcraft.openText(tx, 'MW655.partcraft.json'), JSON.stringify(j)); await built();
  await page.waitForFunction(() => /Not Installed Grotesk/.test(document.querySelector('[data-status]').textContent), null, { timeout: 5000 });
  const msg = await h.statusText();
  ok(/Liberation Sans/.test(msg), L(`3: the message names it: "${msg}"`));
  ok(near((await vol()).v, volSaved, 1e-9), L('3: the saved letters are unchanged on open'));
  await shot('fonts-4-missing');
  await pc((id) => window.partcraft.editSketch(id), ids.tx);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  const at = await pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
  const box = await page.locator('canvas[data-sketch-canvas]').boundingBox();
  await page.mouse.click(box.x + at[0], box.y + at[1]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 5000 });
  ok(/not on this computer/.test(await page.locator('[data-text-font-note]').textContent()), L('3: the panel says the font is not on this computer'));
  await fill('[data-text-words]', 'Boa8 fjord!'); await page.waitForTimeout(400);
  const t2 = await rec();
  ok(!t2.family && t2.font === 'sans' && /Liberation Sans/.test(await h.statusText()), L(`3: changed words are set in the bundled font: "${await h.statusText()}"`));

  console.log('\n== fonts: the four new ones, emboss and cut');
  for (const [key, bold] of [['rounded', false], ['condensed', true], ['stencil', true], ['script', false]]) {
    if (await pc(() => window.partcraft.mode !== 'sketch')) {
      await pc((id) => window.partcraft.editSketch(id), ids.tx);
      await page.waitForFunction(() => window.partcraft.mode === 'sketch');
    }
    await pc(() => { const e = window.partcraft.editor; e.sel.clear(); e.sel.add(e.sk.texts[0].id); window.partcraft.editor.host.changed(); });
    await page.locator('[data-fp-button]').waitFor();
    const bb = page.locator('[data-text-flag="bold"]');
    if (await bb.isChecked()) { await bb.uncheck(); await page.waitForTimeout(400); }
    await page.locator('[data-fp-button]').click(); await page.locator(`[data-fp-value="${key}"]`).click(); await page.waitForTimeout(700);
    if (bold) { await bb.check(); await page.waitForTimeout(600); }
    const x = await rec();
    ok(x.font === key && !!x.bold === bold && x.loops.length > 8, L(`4: ${key}${bold ? ' bold' : ''}: ${x.loops.length} outlines`));
    if (key === 'script' || key === 'rounded') ok(await bb.isDisabled(), L(`4: ${key} has no bold: the box is off and a note says why`));
    await pc(() => window.partcraft.exitSketch()); await built();
    r = await vol(); a = await ink();
    ok(!r.bad.length && near(r.v, plate + a), L(`4: ${key} embossed: ${r.v.toFixed(3)} = plate + ${a.toFixed(3)}${r.bad.length ? ' ' + r.bad : ''}`));
    await pc(() => window.partcraft.view.view('top')); await shot(`fonts-5-${key}`);
    const set = (op) => pc((v) => { const w = window.partcraft; w.commit('MW655 op', () => { const f = w.part.features.at(-1); f.op = v.op; f.depth = 1; f.dir = v.op === 'cut' ? f.dir : f.dir; }); }, { op });
    await set('cut'); await built();
    r = await vol();
    ok(!r.bad.length && near(r.v, plate - a), L(`4: ${key} cut: ${r.v.toFixed(3)} = plate - ${a.toFixed(3)}${r.bad.length ? ' ' + r.bad : ''}`));
    await shot(`fonts-6-${key}-cut`);
    await set('add'); await built();
  }
}

// ---------------------------------------------------------------- MW.708: a font file from disk (CFF and TrueType), a fresh profile, refusals, the joined script
async function fileSuite() {
  const L = (m) => `[file] ${m}`;
  const VENDOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/vendor');
  const bytes = (dir, file) => fs.readFileSync(path.join(VENDOR, dir, 'current', file));
  const otf = bytes('source-sans-font', 'SourceSans3-Regular.otf'), ttf = bytes('poppins-font', 'Poppins-Regular.ttf');
  const retag = (b, from, to) => { const c = Buffer.from(b); c.write(to, c.indexOf(from), 'latin1'); return c; };

  const setup = async (hx) => {
    const tx = await hx.pc(async () => {
      const w = window.partcraft, { P, S } = w;
      const base = w.commit('MW708 plate sketch', () => { const sk = S.newSketch(); S.addRect(sk, [-10, -20], [90, 30]); return P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk }); });
      w.commit('MW708 plate', () => P.addFeature(w.part, 'extrude', { sketch: base.id, op: 'add', end: 'blind', depth: 4 }));
      const t = w.commit('MW708 text sketch', () => P.addFeature(w.part, 'sketch', { plane: { kind: 'base', name: 'front' } }));
      w.editSketch(t.id, true);
      return t.id;
    });
    await hx.page.waitForFunction(() => window.partcraft.mode === 'sketch');
    await hx.pc(() => document.querySelector('[data-cmd="tool-text"]').click());
    const cv = await hx.page.locator('canvas[data-sketch-canvas]').boundingBox();
    await hx.page.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.55);
    await hx.page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
    for (const [sel, v] of [['[data-text-words]', 'Rag & Og'], ['[data-text-field="size"]', 10], ['[data-text-field="x"]', 0], ['[data-text-field="y"]', 0]]) await fill(hx, sel, v);
    return tx;
  };
  const fill = async (hx, sel, v) => { const e = hx.page.locator(sel); await e.fill(String(v)); await e.dispatchEvent('change'); await hx.page.waitForTimeout(350); };
  const rec = (hx) => hx.pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.filter((f) => f.type === 'sketch')[1].sketch.texts[0])));
  const pick = async (hx, name, buffer) => { await hx.page.locator('[data-text-font-file]').setInputFiles({ name, mimeType: 'font/otf', buffer }); await hx.page.waitForTimeout(900); };
  const select = async (hx, sid) => {
    await hx.pc((id) => window.partcraft.editSketch(id), sid);
    await hx.page.waitForFunction(() => window.partcraft.mode === 'sketch');
    const at = await hx.pc(() => { const w = window.partcraft, t = w.editor.sk.texts[0]; return w.editor.toScreen([t.x + t.loops[0][0], t.y + t.loops[0][1]]); });
    const box = await hx.page.locator('canvas[data-sketch-canvas]').boundingBox();
    await hx.page.mouse.click(box.x + at[0], box.y + at[1]);
    await hx.page.waitForFunction(() => window.partcraft.editor.sel.size === 1, null, { timeout: 8000 });
  };
  // emboss the text on the plate's top face (raised or cut), measured against the letters' own area
  const emboss = async (hx, sid, mode) => {
    await hx.pc(() => window.partcraft.exitSketch()); await hx.built();
    const before = await hx.pc(() => window.partcraft.regen.stats.volume);
    await hx.pc(async ([id, m]) => {
      const w = window.partcraft, B = await import('/assets/apps/partcraft/dev/brep.js');
      const top = w.regen.faces.filter((f) => f.type === 'plane').sort((a, b) => b.at[2] - a.at[2])[0];
      w.commit('MW708 emboss', () => w.P.addFeature(w.part, 'emboss', { sketch: id, faces: [B.faceRef(top)], mode: m, depth: 1, method: 'project', centre: false }));
    }, [sid, mode]);
    await hx.built();
    return hx.pc((b) => {
      const w = window.partcraft, t = w.part.features.filter((f) => f.type === 'sketch')[1].sketch.texts[0];
      let ink = 0; for (const l of t.loops) { const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) ink += (l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]) / 2; }
      return { delta: w.regen.stats.volume - b, ink, bodies: w.regen.stats.bodies, outers: t.loops.filter((l) => { let a = 0; const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) a += l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]; return a > 0; }).length, bad: [...w.regen.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message) };
    }, before);
  };
  const unemboss = (hx) => hx.pc(() => window.partcraft.undoRedo(true)).then(() => hx.built());

  console.log('\n== file: a CFF .otf from disk');
  const sid = await setup(h);
  const plain = await rec(h);
  ok(await page.locator('[data-text-use-file]').isVisible(), L('the panel offers "' + (await page.locator('[data-text-use-file]').textContent()) + '" under the font list'));
  await pick(h, 'My Face.otf', otf);
  let r = await rec(h);
  ok(r.file && r.fileName === 'My Face.otf' && r.loops.join() !== plain.loops.join(), L(`1: the text is set in ${r.fileName} (${r.loops.length} outlines); status "${await h.statusText()}"`));
  ok(/My Face\.otf/.test(await page.locator('[data-text-font-note]').textContent()), L('1: the panel note names the file: ' + (await page.locator('[data-text-font-note]').textContent())));
  ok(await page.locator('[data-text-flag="bold"]').isDisabled() && await page.locator('[data-text-flag="italic"]').isDisabled(), L('1: bold and italic are off (a file is one style)'));
  await shot('file-1-otf-panel');
  let e = await emboss(h, sid, 'raised');
  ok(!e.bad.length && near(e.delta, e.ink, 2e-3), L(`1: the .otf letters emboss: raised 1 adds ${e.delta.toFixed(4)} = letter area ${e.ink.toFixed(4)}${e.bad.length ? ' ' + e.bad : ''}`));
  await shot('file-2-otf-embossed');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  const vol = await pc(() => window.partcraft.regen.stats.volume), letters = (await rec(h)).loops.join();
  const j = JSON.parse(saved);
  ok(j.version === 80 && j.fontFiles?.length === 1 && j.fontFiles[0].size === otf.length, L(`1: the saved part (version ${j.version}) holds ${j.fontFiles?.[0]?.name}, ${j.fontFiles?.[0]?.size} bytes`));

  console.log('\n== file: reopened in a fresh profile without the file');
  const h2 = await startHarness({ state, out, exact: false });
  await h2.pc((tx) => window.partcraft.openText(tx, 'MW708.partcraft.json'), saved); await h2.built();
  r = await rec(h2);
  const vol2 = await h2.pc(() => window.partcraft.regen.stats.volume);
  ok(r.loops.join() === letters && near(vol2, vol, 1e-9) && r.fileName === 'My Face.otf', L(`1: same letters and volume ${vol2.toFixed(4)} = ${vol.toFixed(4)}`));
  await select(h2, sid);
  await fill(h2, '[data-text-words]', 'Again Qz');
  r = await rec(h2);
  ok(r.text === 'Again Qz' && r.file === j.fontFiles[0].id && r.loops.join() !== letters, L(`1: the words change in the kept file (${r.loops.length} outlines), "${await h2.statusText()}"`));
  await h2.shot('file-3-fresh-profile');

  console.log('\n== file: a TrueType .ttf from disk');
  await pick(h2, 'My Other.ttf', ttf);
  r = await rec(h2);
  ok(r.fileName === 'My Other.ttf' && r.file !== j.fontFiles[0].id, L(`2: set in ${r.fileName} (${r.loops.length} outlines)`));
  await h2.pc(() => window.partcraft.exitSketch()); await h2.built();   // the emboss that came with the part rebuilds with these letters
  e = await h2.pc(() => {
    const w = window.partcraft, t = w.part.features.filter((f) => f.type === 'sketch')[1].sketch.texts[0];
    let ink = 0; for (const l of t.loops) { const n = l.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) ink += (l[2 * j] * l[2 * i + 1] - l[2 * i] * l[2 * j + 1]) / 2; }
    return { delta: w.regen.stats.volume - 20000, ink, bad: [...w.regen.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message) };
  });
  ok(!e.bad.length && near(e.delta, e.ink, 2e-3), L(`2: the .ttf letters emboss the same way: ${e.delta.toFixed(4)} = letter area ${e.ink.toFixed(4)}${e.bad.length ? ' ' + e.bad : ''}`));
  const saved2 = await h2.pc(() => window.partcraft.P.toJSON(window.partcraft.part)), j2 = JSON.parse(saved2);
  ok(j2.fontFiles.length === 1 && j2.fontFiles[0].name === 'My Other.ttf', L('2: only the file in use is saved: ' + j2.fontFiles.map((x) => x.name).join()));
  const l2 = (await rec(h2)).loops.join();
  await h2.pc((tx) => window.partcraft.openText(tx, 'MW708b.partcraft.json'), saved2); await h2.built();
  ok((await rec(h2)).loops.join() === l2, L('2: reopened: the same letters'));

  console.log('\n== file: refusals');
  await select(h2, sid);
  const kept = await rec(h2);
  for (const [name, buf, want] of [['Two.otf', retag(otf, 'CFF ', 'CFF2'), /CFF2/], ['Var.ttf', retag(ttf, 'GDEF', 'fvar'), /variable font/], ['Not.ttf', Buffer.from('this is not a font at all, sorry'), /not a font/]]) {
    await pick(h2, name, buf);
    const said = await h2.statusText();
    ok(want.test(said) && JSON.stringify(await rec(h2)) === JSON.stringify(kept), L(`4: ${name} refused, the text unchanged: "${said}"`));
  }
  await h2.shot('file-4-refused');
  const problems2 = h2.problems.filter((x) => !/429/.test(x));
  ok(!problems2.length, L('no console errors in the fresh profile' + (problems2.length ? ': ' + problems2.join(' | ') : '')));
  await h2.browser.close();

  console.log('\n== file: the new fonts, the joined script');
  await h.open();
  const sid2 = await setup(h);
  await page.locator('[data-fp-button]').click(); await page.waitForTimeout(600);
  const rows = await pc(() => [...document.querySelectorAll('[data-fp-list] [data-fp-value]')].map((o) => ({ v: o.dataset.fpValue, label: (o.querySelector('.cc-fp-name') || o).textContent })));
  ok(rows.length === 19 && ['humanist', 'geometric', 'joined', 'formal'].every((v) => rows.some((x) => x.v === v)), L(`3: ${rows.length} fonts in the list: ${rows.map((x) => x.label).join('; ')}`));
  await page.locator('[data-fp-value="joined"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(700);
  await shot('file-5-list');
  const faces = await pc(async () => {
    const list = document.querySelector('[data-fp-list]'), out = [];
    for (const o of list.querySelectorAll('[data-fp-value]')) { o.scrollIntoView({ block: 'nearest' }); await new Promise((r) => setTimeout(r, 60)); out.push((o.querySelector('.cc-fp-sample') || o).style.fontFamily); }
    await document.fonts.ready;
    return { own: out, status: [...document.fonts].filter((f) => f.family.replace(/"/g, '').startsWith('PC ')).map((f) => f.status) };
  });
  ok(new Set(faces.own).size === 19 && faces.status.filter((x) => x === 'loaded').length === 19, L(`3: each row in its own face (${new Set(faces.own).size} faces, ${faces.status.filter((x) => x === 'loaded').length} loaded)`));
  await page.locator('[data-fp-value="joined"]').click(); await page.waitForTimeout(700);
  await fill(h, '[data-text-words]', 'hello');
  r = await rec(h);
  ok(r.font === 'joined' && !r.file, L(`3: set in the joined script, ${r.loops.length} outlines`));
  e = await emboss(h, sid2, 'raised');
  ok(!e.bad.length && e.outers === 1 && e.bodies === 1 && near(e.delta, e.ink, 2e-3), L(`3: "hello" embosses as one connected shape (${e.outers} outer outline, ${e.bodies} body): adds ${e.delta.toFixed(4)} = ${e.ink.toFixed(4)}`));
  await shot('file-6-joined-embossed');
  await unemboss(h);
  await pc((id) => window.partcraft.editSketch(id), sid2);
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  e = await emboss(h, sid2, 'cut');
  ok(!e.bad.length && e.bodies === 1 && near(-e.delta, e.ink, 2e-3), L(`3: and cuts cleanly: removes ${(-e.delta).toFixed(4)} = ${e.ink.toFixed(4)}, ${e.bodies} body${e.bad.length ? ' ' + e.bad : ''}`));
  await shot('file-7-joined-cut');
}

const PC_ONLY = process.env.PC_ONLY || ((process.argv.find((a) => a.startsWith('--only=')) || '').slice(7));   // run.sh does not pass env to the workstation: --only=try works too
try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  ok(await pc(() => !(window.ccExactSolids && window.ccExactSolids.on)), 'mesh kernel run: Exact Solids is off');
  if (PC_ONLY === 'try') { await tryFontSuite(); h.problems = h.problems.filter((p) => !/429/.test(p)); ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : '')); await h.finish(); process.exit(0); }
  if (PC_ONLY === 'files') { await fileSuite(); h.problems = h.problems.filter((p) => !/429/.test(p)); ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : '')); await h.finish(); process.exit(0); }
  if (PC_ONLY === 'fonts') { await fontSuite(); h.problems = h.problems.filter((p) => !/429/.test(p)); ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : '')); await h.finish(); process.exit(0); }
  if (PC_ONLY === 'spacing') { await spacingSuite(); h.problems = h.problems.filter((p) => !/429/.test(p)); ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : '')); await h.finish(); process.exit(0); }
  await suite('mesh');
  h.problems = h.problems.filter((p) => !/429/.test(p));   // the page's own Library auto-connect call is rate limited when the check runs again and again
  ok(h.problems.length === 0, 'no console errors on the mesh kernel' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));

  await h.open();
  await fileSuite();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  await h.open();
  await fontSuite();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  await h.open();
  await tryFontSuite();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  await h.open();
  await spacingSuite();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  await h.open();
  await stencilSuite();
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors in the stencil run' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));

  console.log('\n== Exact Solids on');
  await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  await pc(() => window.partcraft.exactReady && window.partcraft.exactReady());
  await suite('exact');
  ok(/exact/.test(numbers.exact.engine), 'the exact run really was built by the exact engine: ' + numbers.exact.engine);
  console.log('NUMBERS ' + JSON.stringify(numbers));
  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();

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
import { startHarness, cliArgs } from './browser-harness.mjs';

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
  await page.getByLabel('Font', { exact: true }).selectOption('serif'); await page.waitForTimeout(500);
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
  await page.getByLabel('Font', { exact: true }).selectOption('mono'); await page.waitForTimeout(500);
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
  ok(j.version === 8 && j.features.find((f) => f.type === 'sketch').sketch.texts.length === 1, L(`the file holds the text (version ${j.version})`));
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
  await page.getByLabel('Font', { exact: true }).selectOption('serif'); await page.waitForTimeout(500);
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
  await page.getByLabel('Font', { exact: true }).selectOption('sans'); await page.waitForTimeout(500);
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

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  ok(await pc(() => !(window.ccExactSolids && window.ccExactSolids.on)), 'mesh kernel run: Exact Solids is off');
  if (process.env.PC_ONLY === 'spacing') { await spacingSuite(); h.problems = h.problems.filter((p) => !/429/.test(p)); ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : '')); await h.finish(); process.exit(0); }
  await suite('mesh');
  h.problems = h.problems.filter((p) => !/429/.test(p));   // the page's own Library auto-connect call is rate limited when the check runs again and again
  ok(h.problems.length === 0, 'no console errors on the mesh kernel' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));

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

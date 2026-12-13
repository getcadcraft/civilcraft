#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-named-selections.mjs — selections kept by name on the page (0.14 MW.379), with real clicks in the 3D view and in the
 * Selections list: four hole faces saved, picked again in a click, Add the selection / Remove the selection, a rebuild and a
 * deleted hole (3 and 1 lost), Fillet taking a set of edges, an assembly's parts dragged onto a set, Hide and Show, save and reopen.
 *   node tools/partcraft-test/browser-named-selections.mjs [--state <file>] [--out <dir>]   (the exact kernel's override)
 */
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built, shot } = h;

const DEV = '../../public_html/assets/apps/partcraft/dev/';
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), A = await import(DEV + 'assembly.js');

/** A plate (len × 60 × 20) with four separate hole features and a Fillet with no edges yet. */
function plate(len, { holes = 4, fillet = false } = {}) {
  const part = P.newPart('Plate');
  const sk = S.newSketch(); S.addRect(sk, [0, 0], [len, 60]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 20 });
  for (let n = 1; n <= holes; n++) {
    const hk = S.newSketch(); S.addPoint(hk, n * len / 5, 30);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hk });
    P.addFeature(part, 'hole', { sketch: s.id, kind: 'simple', d: 14, depth: 20, through: true });
  }
  if (fillet) P.addFeature(part, 'fillet', { edges: [], radius: 1 });
  return part;
}
const open = async (text, name) => {
  await page.keyboard.press('Escape');
  await pc(([t, n]) => window.partcraft.openText(t, n), [text, name]);
  await built();
  await pc(() => { window.partcraft.view.setView?.('iso'); window.partcraft.view.fit(); });
  await page.waitForTimeout(700);
};
const proj = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
/** The place on the screen where a click lands on face i: a triangle of the face that the view really returns for that spot. */
const spotOnFace = (i) => pc((i) => {
  const v = window.partcraft.view, m = v.data, P = m.positions, I = m.indices, tf = m.triFace, r = v.canvas.getBoundingClientRect();
  const Vec = v.camera.position.constructor, tris = [];
  for (let k = 0; k < I.length / 3; k++) if (tf[k] === i) tris.push(k);
  const step = Math.max(1, Math.floor(tris.length / 120));
  for (let n = 0; n < tris.length; n += step) {
    const k = tris[n]; let c = [0, 0, 0];
    for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) c[a] += P[I[k * 3 + j] * 3 + a] / 3;
    const q = new Vec(c[0], c[1], c[2]).project(v.camera);
    const x = r.left + (q.x + 1) / 2 * r.width, y = r.top + (1 - q.y) / 2 * r.height;
    if (v.pickAt?.(x, y)?.face === i) return [x, y];
  }
  return null;
}, i);
async function ctrlClickFace(i) {
  const at = await spotOnFace(i);
  if (!at) return false;
  await page.mouse.move(at[0], at[1]); await page.waitForTimeout(150);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  await page.keyboard.down(mod); await page.mouse.click(at[0], at[1]); await page.keyboard.up(mod);
  await page.waitForTimeout(250);
  return true;
}
const faces = () => pc(() => window.partcraft.regen.faces.map((f, i) => ({ i, type: f.type, name: f.name })));
const pickedFaces = () => pc(() => window.partcraft.multi.filter((m) => m.kind === 'face').map((m) => m.face));
const row = (name) => page.locator('[data-selsets] .pc-selset-row', { hasText: name }).first();
const count = async (name) => (await row(name).locator('[data-selset-count]').textContent()).trim();
const rowText = async (name) => (await row(name).innerText()).replace(/\s+/g, ' ').trim();
const menu = async (name, act) => { await row(name).locator('[data-selset-more]').click(); await page.locator(`[data-selset-act="${act}"]`).click(); await page.waitForTimeout(250); };
const status = async () => (await h.statusText()).trim();
const clear = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(150); };
async function saveAs(name) {
  await page.click('[data-selsets-save]');
  const input = page.locator('dialog [data-selset-name]');
  await input.fill(name); await input.press('Enter');
  await page.waitForTimeout(300);
}

try {
  console.log('\n== Named selections (0.14 MW.379)');
  ok(await pc(() => window.partcraft.useExact), 'the exact kernel is running');
  await open(P.toJSON(plate(100)), 'Plate.partcraft.json');
  ok(await page.locator('[data-selsets-sec]').isVisible(), 'the Selections section is in the left panel');
  ok(await page.locator('[data-selsets-empty]').isVisible(), 'with no sets it says so');

  // 1. four hole faces saved, picked again in a click
  const fs = await faces();
  const holeFaces = fs.filter((f) => f.type === 'cylinder').map((f) => f.i);
  ok(holeFaces.length === 4, 'four round faces (the holes): ' + holeFaces.join());
  let got = 0; for (const i of holeFaces) if (await ctrlClickFace(i)) got++;
  let sel = await pickedFaces();
  if (got < 4 || sel.length < 4) { console.log('  note: only ' + sel.length + ' hole faces could be clicked; the rest are put in the selection by the page API'); await pc((hf) => { const pcft = window.partcraft; for (const i of hf) if (!pcft.multi.some((m) => m.face === i)) pcft.multi.push({ kind: 'face', face: i, ref: null, info: pcft.regen.faces[i] }); }, holeFaces); }
  sel = await pickedFaces();
  ok(sel.length === 4, 'four hole faces selected (' + got + ' by real Ctrl+clicks)');
  await saveAs('holes');
  ok(await count('holes') === '4', 'Save selection "holes": the row shows 4');
  await shot('ns-1-saved');
  await clear();
  ok((await pickedFaces()).length === 0, 'cleared: nothing selected');
  await row('holes').locator('[data-selset]').click(); await page.waitForTimeout(250);
  sel = await pickedFaces();
  ok(JSON.stringify([...sel].sort()) === JSON.stringify([...holeFaces].sort()), 'click the row: the four faces are selected again');
  ok(/holes: 4 selected/.test(await status()), 'status: ' + await status());
  await shot('ns-1-selected');

  // 2. add one more face, then take it out
  const top = fs.find((f) => f.type === 'plane' && f.i !== undefined && f.name && /top|end|plane/i.test(f.name)) || fs.find((f) => f.type === 'plane');
  await clear();
  const planeFaces = fs.filter((f) => f.type === 'plane').map((f) => f.i);
  let one = null;
  for (const i of planeFaces) { if (await ctrlClickFace(i)) { one = i; break; } }
  ok(one !== null && (await pickedFaces()).join() === String(one), 'one plane face selected: ' + one);
  await menu('holes', 'add');
  ok(await count('holes') === '5', 'Add the selection: 5 (' + await status() + ')');
  await menu('holes', 'remove');
  ok(await count('holes') === '4', 'Remove the selection: 4');
  await pc(() => window.partcraft.view.setHighlight(null));

  // undo is one step per change
  const undoBefore = await pc(() => window.partcraft.undoDepth);
  await menu('holes', 'add');
  ok((await pc(() => window.partcraft.undoDepth)) === undoBefore + 1 && await count('holes') === '5', 'one undo step for one change');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  ok(await count('holes') === '4', 'Ctrl+Z takes the face back out: 4');

  // 3. a bigger plate: the set still selects the four holes; a deleted hole: 3 and 1 lost
  const text = await pc(() => JSON.stringify(window.partcraft.part));
  const long = JSON.parse(text);
  const rect = long.features.find((f) => f.type === 'sketch').sketch;
  ok(!!long.selSets && long.selSets[0].items.length === 4, 'the file holds the set under selSets');
  const strip = (t) => JSON.stringify(t);
  const re = P.readPart(strip(long));
  const sk0 = re.features.find((f) => f.type === 'sketch').sketch;
  // stretch: move every sketch x by a factor through a new plate of the same feature ids
  const bigger = P.readPart(P.toJSON(plate(160)));
  bigger.selSets = long.selSets;
  await open(P.toJSON(bigger), 'Plate.partcraft.json');
  ok(await count('holes') === '4' && !/lost/.test(await rowText('holes')), 'a longer plate: the row still shows 4, none lost');
  await clear();
  await row('holes').locator('[data-selset]').click(); await page.waitForTimeout(250);
  ok((await pickedFaces()).length === 4, 'and the four holes are selected on the longer plate');
  await shot('ns-3-longer');
  const fewer = plate(160, { holes: 3 });
  fewer.selSets = long.selSets;
  await open(P.toJSON(fewer), 'Plate.partcraft.json');
  ok(await count('holes') === '3' && /1 lost/.test(await rowText('holes')), 'one hole deleted: the row says 3 and 1 lost: ' + await rowText('holes'));
  await shot('ns-3-lost');
  await menu('holes', 'lost');
  ok(!/lost/.test(await rowText('holes')) && await count('holes') === '3', 'Remove lost clears the 1 lost');
  ok(await pc(() => window.partcraft.part.selSets[0].items.length) === 3, 'and the file holds 3');

  // 4. Fillet: click a set of edges while it asks
  const withFillet = plate(100, { fillet: true });
  await open(P.toJSON(withFillet), 'Fillet.partcraft.json');
  const rims = await pc(async () => {
    const B = await import('/assets/apps/partcraft/dev/brep.js');
    const r = window.partcraft.regen;
    const circ = r.edges.map((e, i) => ({ e, i })).filter((x) => x.e.type === 'circle').slice(0, 4);
    return circ.map((x) => ({ i: x.i, ref: B.edgeRef(x.e) }));
  });
  ok(rims.length === 4, 'four round edges of the holes found: ' + rims.length);
  await pc((rs) => { for (const r of rs) window.partcraft.multi.push({ kind: 'edge', edge: r.i, ref: r.ref, info: window.partcraft.regen.edges[r.i] }); }, rims);
  await saveAs('rims');
  ok(await count('rims') === '4', 'a set of four edges saved ("rims" selected through the page API: no click reaches every round edge)');
  await clear();
  const fid = await pc(() => window.partcraft.part.features.find((f) => f.type === 'fillet').id);
  await pc((id) => window.partcraft.startPick(id), fid);
  await page.waitForTimeout(500);
  await row('rims').locator('[data-selset]').click(); await page.waitForTimeout(500);
  ok((await pc(() => window.partcraft.part.features.find((f) => f.type === 'fillet').edges.length)) === 4, 'Fillet asking for edges: clicking the set makes the four edges its pick');
  ok(/added to/.test(await status()), 'status: ' + await status());
  await shot('ns-4-fillet');
  await pc(() => window.partcraft.endPick());

  // 5. an assembly: two parts dragged onto a new set, Hide, Show, save, reopen
  const asm = A.newAssembly('Trio');
  const a = A.insertPart(asm, plate(60, { holes: 1 })), b = A.insertPart(asm, plate(60, { holes: 1 })), c = A.insertPart(asm, plate(60, { holes: 1 }));
  await open(A.toJSON(asm), 'Trio.partcraft-asm.json');
  await page.waitForTimeout(800);
  const insts = await pc(() => window.partcraft.asm.instances.map((i) => i.id));
  ok(insts.length === 3, 'an assembly of three parts');
  await page.locator(`[data-inst="${insts[0]}"]`).click(); await page.waitForTimeout(250);
  await saveAs('pair');
  ok(await count('pair') === '1', 'a new set "pair" from the first part');
  await page.locator(`[data-inst="${insts[1]}"]`).dragTo(row('pair'));
  await page.waitForTimeout(400);
  ok(await count('pair') === '2', 'the second part dragged from the tree onto the set: 2 (' + await status() + ')');
  const hiddenIds = () => pc(() => window.partcraft.asm.instances.filter((i) => i.hidden).map((i) => i.id));
  await menu('pair', 'hide');
  ok(JSON.stringify((await hiddenIds()).sort()) === JSON.stringify([insts[0], insts[1]].sort()), 'Hide: both parts are hidden, the third is not');
  await shot('ns-5-hidden');
  await menu('pair', 'show');
  ok((await hiddenIds()).length === 0, 'Show: they are back');
  const asmText = await pc(() => window.partcraft.asmText());
  await open(asmText, 'Trio.partcraft-asm.json');
  await page.waitForTimeout(600);
  ok(await count('pair') === '2', 'saved and reopened: the set is there with 2');
  ok(await page.locator('[data-selset-act="hide"]').count() === 0, 'the row menu is closed after reopening');

  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

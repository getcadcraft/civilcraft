#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-dwg3d.mjs — MW.587 on the page: Open a DWG with 3D solids and blocks: the solids are bodies, the blocks parts named after them,
 * placed as drawn, the note says what was read and left out; a DWG of one solid opens as a part and a hole cut through it drops the volume;
 * a DXF of twelve 3DFACEs is a mesh body, Export STL of it opens again; a DXF with no 3D content still opens as a sketch. No console errors.
 *   node tools/partcraft-test/browser-dwg3d.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';
import * as Fx from './dwg3d-fixture.mjs';

const { state, out } = cliArgs();
const TMP = path.join(out, 'dwg3d');
fs.mkdirSync(TMP, { recursive: true });
const full = Fx.model();
const ms = (m) => m.blocks[0].entities;
fs.writeFileSync(path.join(TMP, 'machine.dwg'), Fx.dwgBytes(full));
const one = Fx.model(); one.blocks = [{ name: '*Model_Space', entities: ms(one).filter((e) => e.type === '3DSOLID') }];
fs.writeFileSync(path.join(TMP, 'one-solid.dwg'), Fx.dwgBytes(one));
const faces = Fx.model(); faces.blocks = [{ name: '*Model_Space', entities: ms(faces).filter((e) => e.type === '3DFACE' && e.layer === 'FACES') }];
fs.writeFileSync(path.join(TMP, 'faces.dxf'), Fx.dxfText(faces));
const flat = Fx.model(); flat.blocks = [{ name: '*Model_Space', entities: [{ layer: '0', color: { index: 256 }, linetype: 'ByLayer', lineweight: -1, type: 'LINE', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } }, { layer: '0', color: { index: 256 }, linetype: 'ByLayer', lineweight: -1, type: 'LINE', start: { x: 10, y: 0, z: 0 }, end: { x: 10, y: 10, z: 0 } }] }];
fs.writeFileSync(path.join(TMP, 'flat.dxf'), Fx.dxfText(flat));

const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built } = h;
const openFile = async (name, sel = '[data-drawing3d]') => { await page.setInputFiles('[data-file]', path.join(TMP, name)); await page.waitForSelector(sel, { timeout: 60000 }); };
// "Open" in the dialog; a changed part or assembly already open asks first (Discard)
const clickOpen = async () => {
  await page.click('.pc-dialog button[data-key="open"]');
  await page.waitForTimeout(800);
  const d = await page.$('.pc-dialog button[data-key="discard"]');
  if (d) await d.click();
};
page.on('pageerror', (e) => console.log('  pageerror stack:', String(e.stack).split('\n').slice(0, 4).join(' / ')));
const near = (a, b, r = 1e-3) => Math.abs(a - b) <= Math.abs(b) * r + 1e-9;

try {
  console.log('\n== a DWG with solids and blocks');
  await openFile('machine.dwg');
  const kind = await page.getAttribute('[data-drawing3d]', 'data-drawing3d');
  const note = await page.textContent('[data-drawing3d-note]');
  ok(kind === 'assembly' && /4 solids, 1 mesh bodies, 4 parts, 6 placed/.test(note), 'the note under Open: ' + note.replace(/\s+/g, ' ').trim());
  ok(/Left out:.*LINE/.test(note) && /open surfaces kept as reference/.test(note), 'it says what was left out (2D) and the open sheet');
  const unit = await page.inputValue('[data-drawing3d-unit]');
  ok(unit === 'mm', 'the unit comes from the file: ' + unit);
  await page.screenshot({ path: path.join(out, 'dwg3d-dialog.png') });
  await clickOpen();
  await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asm.instances.length === 6, null, { timeout: 60000 });
  const asm = await pc(() => ({ mode: window.partcraft.mode, names: window.partcraft.asm.instances.map((i) => i.name), parts: Object.values(window.partcraft.asm.parts).map((p) => p.name + ':' + p.part.features.length), places: window.partcraft.asm.instances.map((i) => i.place.slice(12, 15).map((v) => Math.round(v * 100) / 100)) }));
  ok(asm.mode === 'assembly' && ['BRACKET', 'BRACKET<2>', 'PIN', 'PIN<2>', 'PLATE'].every((n) => asm.names.includes(n)), 'the blocks are parts named after them: ' + asm.names.join(', '));
  const b2 = asm.names.indexOf('BRACKET<2>'), pin2 = asm.names.indexOf('PIN<2>');
  ok(near(asm.places[b2][0], 50) && near(asm.places[b2][2], -100), 'BRACKET<2> at its insert point (50, 100): ' + asm.places[b2]);
  ok(asm.places[pin2] && asm.places.some((p) => near(p[0], 30) && near(p[1], 3) && near(p[2], -220)), 'the PIN inside PLATE sits where the block puts it: ' + JSON.stringify(asm.places));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'dwg3d-assembly.png') });
  ok(/Opened machine\.dwg/.test(await h.statusText()), 'the status bar: ' + (await h.statusText()).trim());

  console.log('  problems so far:', h.problems.length);
  console.log('\n== one solid opens as a part; a hole through it');
  await openFile('one-solid.dwg');
  const note2 = await page.textContent('[data-drawing3d-note]');
  ok(await page.getAttribute('[data-drawing3d]', 'data-drawing3d') === 'part' && /1 solids/.test(note2), 'one solid → a part: ' + note2.replace(/\s+/g, ' ').trim());
  await clickOpen();
  await page.waitForFunction(() => window.partcraft.part && window.partcraft.part.features.length === 1 && !window.partcraft.asm, null, { timeout: 60000 });
  await built();
  const v0 = await pc(() => window.partcraft.regen.stats.volume);
  ok(near(v0, 40 * 30 * 20, 1e-6), 'the body has the drawn volume ' + v0);
  const v1 = await pc(async () => {
    const p = window.partcraft, f = p.part.features[0];
    // a hole of Ø10 through the 20 mm height: a sketch on the top face (z = 20 → y = 20 in the scene), a cut through all
    const top = p.regen.candidates.get(f.id).find((c) => c.frame.n[1] > 0.999 && Math.abs(c.frame.o[1] - 20) < 1e-3);
    const sk = p.S.newSketch(); p.S.addCircle ? p.S.addCircle(sk, [20, 15], 5) : p.S.addRect(sk, [15, 10], [25, 20]);
    p.commit('hole', () => { const s = p.P.addFeature(p.part, 'sketch', { plane: { kind: 'face', feature: f.id, face: 'flat', entity: top.ref.entity }, sketch: sk }); p.P.addFeature(p.part, 'extrude', { sketch: s.id, op: 'cut', depth: 20 }); });
    await p.built();
    return p.regen.stats.volume;
  });
  ok(v1 < v0 - 100 && v1 > v0 * 0.9, `the cut works and the volume drops: ${v0.toFixed(1)} → ${v1.toFixed(1)} mm³`);

  console.log('  problems so far:', h.problems.length);
  console.log('\n== a DXF of 3D faces');
  await openFile('faces.dxf');
  const note3 = await page.textContent('[data-drawing3d-note]');
  ok(/0 solids, 1 mesh bodies, 1 parts/.test(note3), 'a mesh body: ' + note3.replace(/\s+/g, ' ').trim());
  await clickOpen();
  await page.waitForFunction(() => window.partcraft.part && window.partcraft.part.features.length === 1 && window.partcraft.part.features[0].mesh, null, { timeout: 60000 });
  await built();
  const v3 = await pc(() => window.partcraft.regen.stats.volume);
  ok(near(v3, 1000, 1e-6), 'the cube of faces is a solid of 1000 mm³: ' + v3);
  const stl = await pc(() => Array.from(window.partcraft.exportBytes('stl')));
  ok(stl.length === 84 + 50 * 12, 'Export STL: ' + stl.length + ' bytes (12 triangles)');
  await page.setInputFiles('[data-file]', { name: 'again.stl', mimeType: 'model/stl', buffer: Buffer.from(stl) });
  await page.waitForSelector('[data-mesh-import]', { timeout: 60000 });
  ok((await page.getAttribute('[data-mesh-closed]', 'data-mesh-closed')) === '1', 'the exported STL opens again and closes: ' + (await page.textContent('[data-mesh-import] p')).trim());
  await page.click('.pc-dialog button[data-key="cancel"]');

  console.log('  problems so far:', h.problems.length);
  console.log('\n== a DXF with no 3D content is still a sketch');
  await openFile('flat.dxf', '[data-dxf-summary]');
  ok(!(await page.$('[data-drawing3d]')), 'the sketch dialog comes, not the 3D one');
  await page.keyboard.press('Escape');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fixtures-several.mjs — MW.382: a folder of three parts and one assembly that uses two of them twice each, made from the
 * blocks every PartCraft test draws. Plate: material and a drawing (its parts list row and PDF). Pin: no drawing. Bracket:
 * on its own. Used by test-several-files.mjs; `node tools/partcraft-test/fixtures-several.mjs <dir>` writes the files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const P = await import(DEV + 'part.js');
const A = await import(DEV + 'assembly.js');
const F = await import('./fixtures.mjs');

function block(name, w, h, depth, extra = {}) {
  const part = P.newPart(name);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(w, h).sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth });
  return Object.assign(part, extra);
}

export function severalFiles() {
  const plate = block('Plate', 80, 50, 6, { material: { name: 'Aluminium', density: 2.7 } });
  plate.drawing = { section: null, detail: null, notes: [], rings: true };
  const pin = block('Pin', 8, 8, 20, { material: { name: 'Steel', density: 7.85 } });
  const bracket = block('Bracket', 40, 30, 10, { material: { name: 'Aluminium', density: 2.7 } });
  const asm = A.newAssembly('Stand');
  const a = A.insertPart(asm, plate), b = A.insertPart(asm, pin);
  const at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  a.place = at(0); b.place = at(100);
  A.insertPart(asm, plate, { pid: a.part, place: at(200) });
  A.insertPart(asm, pin, { pid: b.part, place: at(300) });
  return {
    parts: { plate, pin, bracket }, asm,
    files: [
      ['plate.partcraft.json', P.toJSON(plate)], ['pin.partcraft.json', P.toJSON(pin)], ['bracket.partcraft.json', P.toJSON(bracket)],
      ['stand.partcraft-asm.json', A.toJSON(asm)],
    ],
  };
}

/** More for the browser run: a sheet metal part (flat outline) and the assembly with a drawing of its own. */
export async function moreFiles() {
  const S = await import(DEV + 'sketch.js');
  const K = await import(DEV + 'kernel.js');
  const AS = await import(DEV + 'asm-sheet.js');
  const { default: Module } = await import(new URL('../../public_html/assets/vendor/manifold-3d/current/manifold.js', import.meta.url).href);
  const M = await Module(); M.setup();
  const sheet = P.newPart('Tray'), sk = S.newSketch();
  S.addRect(sk, [0, 0], [100, 60]);
  const ids = sk.entities.filter((e) => e.type === 'line').map((e) => e.id);
  const s = P.addFeature(sheet, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const base = P.addFeature(sheet, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44 });
  P.addFeature(sheet, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${ids[2]}`], at: [50, 60, 2] }, angle: 90, length: 20 });
  const { asm } = severalFiles();
  const builds = new Map(Object.entries(A.readAssembly(A.toJSON(asm)).parts).map(([pid, q]) => [pid, K.regenerate(q.part, M, { checkpoints: false })]));
  const read = A.readAssembly(A.toJSON(asm));
  read.name = 'Drawn';
  read.drawing = AS.asmDrawingNew(read, builds, A.placeAll(read, builds).world, M);
  return [['tray.partcraft.json', P.toJSON(sheet)], ['drawn.partcraft-asm.json', A.toJSON(read)]];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  fs.mkdirSync(path.join(dir, 'more'), { recursive: true });
  for (const [n, text] of severalFiles().files) fs.writeFileSync(path.join(dir, n), text);
  for (const [n, text] of await moreFiles()) fs.writeFileSync(path.join(dir, 'more', n), text);
}

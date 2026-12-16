/* SPDX-License-Identifier: Apache-2.0 */
/** MW.67: a crank on a fixed bar with one revolute joint (limits -90 to 90 degrees), and a block that can be put in its path. */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEV = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
const [A, P, S] = await Promise.all(['assembly.js', 'part.js', 'sketch.js'].map((f) => import(pathToFileURL(DEV + f).href)));

const bar = (name, at) => {
  const part = P.newPart(name);
  const sk = S.newSketch(); S.addRect(sk, [Math.min(...at) - 8, -8], [Math.max(...at) + 8, 8]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  const hk = S.newSketch(); for (const x of at) S.addPoint(hk, x, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hk });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, depth: 5, through: true });
  return { part, e: e1.id, h: h.id };
};

/** { asm, joint, crank, block }. blockAt: [x, y, z] mm to place the block (null = no block). The crank is 60 mm from hole to hole. */
export function crankAssembly(blockAt = null) {
  const asm = A.newAssembly('Crank');
  const base = bar('Base', [0]), arm = bar('Crank', [0, 60]);
  const ib = A.insertPart(asm, base.part), ic = A.insertPart(asm, arm.part);
  const joint = A.addJoint(asm, 'revolute', { inst: ib.id, plane: { kind: 'face', feature: base.e, face: 'end' }, axis: { feature: base.h, index: 0 } },
    { inst: ic.id, plane: { kind: 'face', feature: arm.e, face: 'start' }, axis: { feature: arm.h, index: 0 } }, { angle: 0 });
  joint.limits = { min: -90, max: 90 };
  joint.name = 'Crank pivot';
  const block = blockAt ? A.insertPart(asm, bar('Block', [0]).part, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, blockAt[0], blockAt[1], blockAt[2], 1] }) : null;
  return { asm, joint, crank: ic, block };
}

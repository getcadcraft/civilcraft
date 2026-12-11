/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mw178-fixture.mjs: the assembly of the MW.178 checks (a housing, a cover, a shaft and four screws), for test-mw178.mjs and
 * browser-mw178.mjs. `m` = the app's modules { A (assembly), P (part), S (sketch) }.
 */
const T = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

export function gearbox({ A, P, S }) {
  const TOP = { kind: 'base', name: 'top' };
  const prism = (part, draw, depth, extra = {}) => { const sk = S.newSketch(); draw(sk); const s = P.addFeature(part, 'sketch', { plane: TOP, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth, ...extra }); };
  const make = (name, draw, depth) => { const p = P.newPart(name); prism(p, draw, depth); return p; };
  const holes = (sk, r) => { for (const [x, z] of [[-35, 0], [35, 0], [0, -35], [0, 35]]) S.addCircle(sk, [x, z], r); };
  const block = (bore, hole) => (sk) => { S.addRect(sk, [-50, -50], [50, 50]); S.addCircle(sk, [0, 0], bore); holes(sk, hole); };
  const housing = make('Housing', block(12, 2.5), 40);
  const cover = make('Cover', block(12, 3.2), 10);
  const shaft = make('Shaft', (sk) => S.addCircle(sk, [0, 0], 12), 70);
  const screw = P.newPart('Screw M6');
  prism(screw, (sk) => S.addCircle(sk, [0, 0], 5), 5);
  prism(screw, (sk) => S.addCircle(sk, [0, 0], 3), 24, { reverse: true });
  const asm = A.newAssembly('Gearbox');
  const put = (part, places) => { const first = A.insertPart(asm, part); first.place = T(...places[0]); for (const q of places.slice(1)) A.insertPart(asm, null, { pid: first.part }).place = T(...q); return first.part; };
  const ids = { housing: put(housing, [[0, 0, 0]]), cover: put(cover, [[0, 40, 0]]), shaft: put(shaft, [[0, -5, 0]]), screw: put(screw, [[-35, 50, 0], [35, 50, 0], [0, 50, -35], [0, 50, 35]]) };
  for (const i of asm.instances) i.fixed = true;
  asm.parts[ids.screw].fastener = { kind: 'screw', by: 'hand' };
  return { asm, ids };
}

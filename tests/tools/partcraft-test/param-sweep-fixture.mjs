/* SPDX-License-Identifier: Apache-2.0 */
/** param-sweep-fixture.mjs — the part of MW.263's checks: a 100 × 60 plate, `thickness` thick, with a row of `holes` round holes
 * (d 6, 14 apart, a Hole feature patterned), both parameters; aluminum. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';

export async function holedPlate() {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const part = P.newPart('Holed plate');
  const sk = S.newSketch();
  const r = S.addRect(sk, [0, 0], [100, 60]);
  const l0 = sk.entities.find((e) => e.id === r.lines[0]);
  S.addConstraint(sk, 'coincident', [l0.p1, 'O']);
  S.addConstraint(sk, 'distance', [r.lines[0]], 100);
  S.addConstraint(sk, 'distance', [r.lines[1]], 60);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: 4 });
  const at = S.newSketch(); S.addPoint(at, 10, 30);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: at });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6, through: true });
  const row = P.addFeature(part, 'lpattern', { seeds: [hole.id], dir: { kind: 'world', axis: 'x' }, count: 2, spacing: 14 });
  part.material = { name: 'Aluminum', density: 2.7 };
  part.params = { vars: [{ name: 'thickness', expr: '4' }, { name: 'holes', expr: '2' }, { name: 'weight_note', expr: 'thickness * 2' }],
    links: [{ target: `${ex.id}.depth`, expr: 'thickness' }, { target: `${row.id}.count`, expr: 'holes' }] };
  return { part, ids: { sketch: s.id, extrude: ex.id, hole: hole.id, row: row.id } };
}

/* SPDX-License-Identifier: Apache-2.0 */
/** web-page-fixture.mjs — the part of MW.157's checks: a width × 20 box, `height` tall, with a round `hole` (a Hole feature, 10 in from the
 * corner) through it, each size a parameter. */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev') + '/';

export async function boxWithHole() {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const part = P.newPart('Box with hole');
  const sk = S.newSketch();
  const r = S.addRect(sk, [0, 0], [40, 20]);
  const l0 = sk.entities.find((e) => e.id === r.lines[0]);
  S.addConstraint(sk, 'coincident', [l0.p1, 'O']);
  const dw = S.addConstraint(sk, 'distance', [r.lines[0]], 40).id;
  S.addConstraint(sk, 'distance', [r.lines[1]], 20);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
  const at = S.newSketch(); S.addPoint(at, 10, 10);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: at });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 6, through: true });
  part.params = { vars: [{ name: 'width', expr: '40' }, { name: 'height', expr: '10' }, { name: 'hole', expr: '6' }],
    links: [{ target: `${s.id}.${dw}`, expr: 'width' }, { target: `${ex.id}.depth`, expr: 'height' }, { target: `${hole.id}.d`, expr: 'hole' }] };
  return { part, ids: { sketch: s.id, extrude: ex.id, hole: hole.id } };
}

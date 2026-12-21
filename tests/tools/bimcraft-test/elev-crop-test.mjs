/* SPDX-License-Identifier: Apache-2.0 */
import assert from 'node:assert/strict';
import { dragEdge, startFrame, cropOwner } from '../../public_html/assets/apps/bimcraft/dev/elev-crop.js';
export function run() {
  const c = [0, 0, 1000, 2000];
  assert.deepEqual(dragEdge(c, 'l', [123, 5000]), [120, 0, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'r', [1504, 0]), [0, 0, 1500, 2000]);
  assert.deepEqual(dragEdge(c, 't', [0, 2504]), [0, 0, 1000, 2500]);
  assert.deepEqual(dragEdge(c, 'b', [0, -300]), [0, -300, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'tl', [-200, 3000]), [-200, 0, 1000, 3000]);
  assert.deepEqual(dragEdge(c, 'tr', [1200, 3000]), [0, 0, 1200, 3000]);
  assert.deepEqual(dragEdge(c, 'bl', [-100, -100]), [-100, -100, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'br', [1300, -50]), [0, -50, 1300, 2000]);
  // an edge cannot pass its opposite: it stops min short
  assert.deepEqual(dragEdge(c, 'l', [5000, 0]), [900, 0, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'r', [-5000, 0]), [0, 0, 100, 2000]);
  assert.deepEqual(dragEdge(c, 't', [0, -5000]), [0, 0, 1000, 100]);
  assert.deepEqual(dragEdge(c, 'b', [0, 9000]), [0, 1900, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'l', [5000, 0], { min: 250 }), [750, 0, 1000, 2000]);
  assert.deepEqual(dragEdge(c, 'l', [123, 0], { snap: 0 }), [123, 0, 1000, 2000]);
  assert.deepEqual(c, [0, 0, 1000, 2000], 'input kept');
  assert.deepEqual(startFrame([1, 2, 3, 4], { x0: 0, y0: 0, x1: 9, y1: 9 }), [1, 2, 3, 4]);
  assert.deepEqual(startFrame(null, { x0: -1234, y0: 3, x1: 5004, y1: 3000 }), [-1230, 0, 5000, 3000]);
  assert.equal(startFrame(null, null), null);
  assert.deepEqual(cropOwner({ box: null }, 'section:abc'), { kind: 'own', name: '' });
  assert.deepEqual(cropOwner({ box: 'b1', boxName: 'Core' }, 'section:abc'), { kind: 'box', name: 'Core' });
  assert.deepEqual(cropOwner({ box: null }, 'section:abc', { template: { name: 'T1' } }), { kind: 'template', name: 'T1' });
  assert.deepEqual(cropOwner({}, 'callout:x', { copy: { mode: 'dependent', name: 'Part' } }), { kind: 'dependent', name: 'Part' });
  assert.deepEqual(cropOwner({}, 'callout:x', { copy: { mode: 'linked', name: 'L' } }), { kind: 'linked', name: 'L' });
  return 'elev-crop ok';
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(run());

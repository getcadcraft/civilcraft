/* SPDX-License-Identifier: Apache-2.0 */

// Original synthetic geometry for issue #12. Generate the survey grid in feet.
export function overlappingPads() {
  const ground = [];
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) {
    ground.push({ n: String(ground.length + 1), x, y, z: 100, d: 'G' });
  }
  const pad = (id, name, west, z) => ({
    id, name, z, cut: 2, fill: 3,
    pts: [[west, 40], [west + 40, 40], [west + 40, 80], [west, 80]].map(([x, y]) => ({ x, y, z })),
  });
  return { ground, earlier: pad('pd1', 'Pad A', 40, 110), later: pad('pd2', 'Pad B', 70, 106) };
}

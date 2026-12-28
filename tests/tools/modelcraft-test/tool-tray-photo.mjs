/* SPDX-License-Identifier: Apache-2.0 */
/** A made-up photo for the Tool tray tests: tools of known size on a white A4 page, seen at a slant on a gray table with soft shadow. */
// the tools, in mm from the page's middle, y up
export const TOOLS = [
  { name: 'bar', w: 90, h: 18, at: [-40, 70], test: (x, y) => Math.abs(x) <= 45 && Math.abs(y) <= 9 },
  { name: 'disc', w: 46, h: 46, at: [45, 20], test: (x, y) => x * x + y * y <= 23 * 23 },
  { name: 'ell', w: 70, h: 60, at: [-25, -55], test: (x, y) => x >= -35 && x <= 35 && y >= -30 && y <= 30 && (x <= -15 || y <= -10) },
];
export const PAGE = { w: 210, h: 297 };
// the page's corners in the photo: TL, TR, BR, BL
export const CORNERS = [{ x: 310, y: 170 }, { x: 1180, y: 215 }, { x: 1290, y: 1420 }, { x: 190, y: 1380 }];
export const SIZE = { w: 1500, h: 1600 };

export function photo(B, { table = 115 } = {}) {
  const { w, h } = SIZE, data = new Uint8Array(w * h * 3);
  const toPage = B.solveHomography(CORNERS, [{ x: -105, y: 148.5 }, { x: 105, y: 148.5 }, { x: 105, y: -148.5 }, { x: -105, y: -148.5 }]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0;
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const p = B.applyH(toPage, x + dx, y + dy);
      let v = table;
      if (Math.abs(p.x) <= 105 && Math.abs(p.y) <= 148.5) v = TOOLS.some((t) => t.test(p.x - t.at[0], p.y - t.at[1])) ? 35 : 238;
      sum += v;
    }
    // soft shadow across the picture
    const v = Math.round((sum / 4) * (1 - 0.18 * (x + y) / (w + h))), i = (y * w + x) * 3;
    data[i] = v; data[i + 1] = v; data[i + 2] = v;
  }
  return { w, h, channels: 3, data };
}

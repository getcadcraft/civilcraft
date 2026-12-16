/* SPDX-License-Identifier: Apache-2.0 */
// The designer session's artwork (VX.5e): ONE badge-style emblem, as data. browser-integration.mjs draws it with the real tools, in this order.
// Units are drawing units (millimeters in a new drawing); the emblem is centered on C. Kept so the same artwork can be redrawn after a change.
export const C = { x: 90, y: 66 };
export const BADGE = {
  layers: ['Background', 'Emblem', 'Text'],
  artboard: { name: 'Badge', x0: 40, y0: 16, x1: 140, y1: 116 },
  disc: { r: 36, gradient: { type: 'radial', stops: ['#fff3c4', '#e8a33a', '#a24b12'] } },
  ring: { rOuter: 42, rInner: 37, fill: '#1f3a5f' },          // made with Subtract front: the outer circle minus the inner one
  dashed: { r: 48.5, stroke: '#1f3a5f', width: 0.8, dash: 'dashed' },
  stripes: { count: 6, x0: 66, x1: 114, y0: 40, y1: 92, fills: ['#ffffff', '#d94f30'], clipR: 24 },   // vertical stripes clipped to a circle
  star: { r: 21, gradient: { type: 'linear', stops: ['#fff7d6', '#d9a31a'] } },
  shadow: { cx: 94, cy: 58, rx: 17, ry: 15, fill: '#d8bf9a', blend: 'multiply' },   // drawn before the star, so it falls behind it
  banner: { points: [[50, 52], [58, 46], [50, 40], [130, 40], [122, 46], [130, 52]], fill: '#c0392b', stroke: '#7d1f14', width: 0.5, box: [77, 49.5, 103, 42], text: 'STUDIO' },   // a filled ribbon with notched ends, drawn with the pen, and its own text
  text: 'HAND DRAWN IN THE STUDIO', textHeight: 3.2,   // on the ring's outer edge, centered at the top, reading left to right; no Reverse needed
  // the layer of each part, after it was moved through the bar
  onLayer: { Background: ['disc', 'stripes'], Emblem: ['ring', 'dashed', 'star', 'shadow', 'banner', 'bannerText'], Text: ['text'] },
};

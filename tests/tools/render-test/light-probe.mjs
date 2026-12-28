/* SPDX-License-Identifier: Apache-2.0 */
/**
 * light-probe.mjs — runs in a lab page (page.evaluate): a ball above a white ground seen from straight above, rendered by the
 * app's own renderer, and measured (MW.1559: Warmth and Shadow softness). base = '/assets/apps/<app>/dev/render/'.
 * → { width: the shadow edge from 10 % to 90 % of its darkness in dots, rb: red/blue of the lit ground, mean, engine, hash }
 */
export async function lightProbe({ base, settings, mode = 'fast', quality = 'good', size = 300, half = 1.4, keep = '' }) {
  const THREE = await import('three');
  const L = await import(base + 'looks.js');
  const el = (50 * Math.PI) / 180, sun = [Math.cos(el), 0, Math.sin(el)], H = 2;
  const cx = (-sun[0] * H) / sun[2];   // where the ball's shadow falls on the ground
  const ball = new THREE.SphereGeometry(0.5, 96, 64);
  const scene = {
    items: [{ geometry: ball, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, H, 1], look: 'default' }],
    up: [0, 0, 1], sun, lights: [], images: {}, groundAt: 0, defaultColor: '#808080', groundLook: { color: '#ffffff', rough: 1, metal: 0 },
    bounds: { min: [-0.5, -0.5, H - 0.5], max: [0.5, 0.5, H + 0.5] },
    camera: () => {
      const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
      cam.position.set(cx, 0, 20); cam.up.set(0, 1, 0); cam.lookAt(cx, 0, 0); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      return { world: cam.matrixWorld.toArray(), proj: cam.projectionMatrix.toArray() };
    },
  };
  const s = L.cleanSettings({ sky: 'clear', quality, mode, ground: true, exposure: -1.5, denoise: false, ...settings });   // a stop and a half down: at 0 a white ground sits at the top of the tone curve, which washes out its colour
  const R = await import(base + (mode === 'hq' ? 'render-pt.js' : 'render-core.js'));
  const r = mode === 'hq' ? await R.pathTraceStill(scene, s, { w: size, h: size, seconds: 90 }) : await R.renderStill(scene, s, { w: size, h: size });
  r.release?.();
  const bm = await createImageBitmap(r.blob), c = document.createElement('canvas');
  c.width = bm.width; c.height = bm.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bm, 0, 0);
  const d = g.getImageData(0, 0, size, size).data;
  // the line across the shadow, square to the sun: down from the middle of the picture, averaged over a band of columns
  const mid = size >> 1, band = Math.max(3, size >> 5), line = [];
  for (let y = mid; y < size; y++) {
    let v = 0;
    for (let x = mid - band; x < mid + band; x++) { const o = (y * size + x) * 4; v += 0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]; }
    line.push(v / (2 * band));
  }
  const smooth = line.map((_, i) => { const a = line.slice(Math.max(0, i - 1), i + 2); return a.reduce((x, y) => x + y, 0) / a.length; });
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const dark = med(smooth.slice(0, Math.max(4, size >> 5))), lit = med(smooth.slice(-Math.max(6, size >> 4)));
  const depth = smooth.map((v) => (lit - v) / Math.max(1e-6, lit - dark));
  // where the darkness falls through a level, between dots
  const at = (level) => { for (let i = 1; i < depth.length; i++) if (depth[i] < level && depth[i - 1] >= level) return i - 1 + (depth[i - 1] - level) / (depth[i - 1] - depth[i]); return NaN; };
  const rgb = [0, 0, 0];
  let n = 0, hash = 0;
  for (let y = size - (size >> 3); y < size - 3; y++) for (let x = 3; x < (size >> 2); x++) { const o = (y * size + x) * 4; for (let k = 0; k < 3; k++) rgb[k] += d[o + k]; n++; }
  for (let i = 0; i < d.length; i++) hash = (Math.imul(hash, 31) + d[i]) | 0;
  if (keep) window[keep] = c.toDataURL('image/png');
  return { width: at(0.1) - at(0.9), dark, lit, rb: rgb[0] / rgb[2], rgb: rgb.map((v) => Math.round(v / n)), mean: (rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722) / n, engine: r.engine || 'fast', passes: r.passes, ms: r.ms, hash };
}

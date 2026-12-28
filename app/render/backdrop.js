/* SPDX-License-Identifier: Apache-2.0 */
/**
 * backdrop.js — a picture behind the model in a rendered picture, with the ground shadows kept (0.16 ORS4.44). Part of the shared Render
 * dialog (canonical in modelcraft/dev/render/, copied to BimCraft and PartCraft by tools/render/sync.mjs; never edit a copy).
 *
 * The finished picture (fast or path traced) is not changed inside: a second, cheap pass over the same scene and camera finds
 *   M  where the model is (0 to 1, anti-aliased by a few jittered passes), and
 *   S  how dark the sun's and sky's shadow of the model falls on the ground (0 to 1, only where the model is not),
 * and the picture is laid over the background: model pixels from the render, everything else from the background picture, darkened by
 * the shadow. The sky and the ground of the render are what is replaced. Glass keeps what the render drew behind it.
 *
 *   coverRect(bw, bh, w, h)                       → {sx, sy, sw, sh}: the part of a bw x bh picture that fills w x h (cropped, not stretched)
 *   composeInto(pic, back, m, s, strength)        the pixels (RGBA, Uint8ClampedArray, same size) of `pic` mixed over `back` by m and s
 *   matte(scene, {w, h, passes, ground})          → {w, h, m: Float32Array, s: Float32Array}  (needs WebGL; the scene as render-core's)
 *   applyBackdrop(blob, scene, {image, strength, ground, w, h}) → Promise<Blob>   the picture over the background, a PNG
 */
import * as THREE from 'three';
import { sunHalfAngle } from './light-tune.js';
import { basis, hemisphere, sunDisc, halton, farPlane } from './looks.js';
import { STRENGTH_DEFAULT, coverRect, composeInto } from './backdrop-math.js';

export { STRENGTH_DEFAULT, coverRect, composeInto };
export const MATTE_MAX = 1600;

/** Where the model is and where its shadow falls, at most MATTE_MAX px on the long side. */
export function matte(scene, { w, h, passes = 40, ground = true, softness } = {}) {
  const discDeg = sunHalfAngle(softness, 1.5);
  const sc = Math.min(1, MATTE_MAX / Math.max(w, h)), mw = Math.max(1, Math.round(w * sc)), mh = Math.max(1, Math.round(h * sc));
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(mw, mh, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  const rt = new THREE.WebGLRenderTarget(mw, mh, { type: THREE.UnsignedByteType, depthBuffer: true });
  const disposables = [rt];
  try {
    const up = basis(scene.up || [0, 0, 1]).up, { e1, e2 } = basis(up), bb = scene.bounds;
    const c = bb ? [0, 1, 2].map((k) => (bb.min[k] + bb.max[k]) / 2) : [0, 0, 0];
    const R = bb ? Math.max(Math.hypot(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) / 2, 0.5) : 5;
    const clipping = (scene.clip || []).map((p) => new THREE.Plane(new THREE.Vector3(-p.n[0], -p.n[1], -p.n[2]), p.d));
    renderer.localClippingEnabled = clipping.length > 0;
    const three = new THREE.Scene();
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false, toneMapped: false, clippingPlanes: clipping });
    disposables.push(white);
    for (const it of scene.items) {
      if (it.lines || !it.geometry) continue;
      const o = new THREE.Mesh(it.geometry, white);
      o.matrixAutoUpdate = false;
      if (it.matrix) o.matrix.fromArray(it.matrix);
      o.castShadow = it.shadow !== false; o.receiveShadow = false;
      three.add(o);
    }
    three.updateMatrixWorld(true);
    if (ground) {
      const gm = new THREE.ShadowMaterial({ color: 0x000000, opacity: 1 });
      const g = new THREE.Mesh(new THREE.CircleGeometry(R * 40, 64), gm);
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...up));
      const lift = (c[0] * up[0] + c[1] * up[1] + c[2] * up[2]) - (scene.groundAt ?? 0) + R * 1e-4;
      g.position.set(c[0] - up[0] * lift, c[1] - up[1] * lift, c[2] - up[2] * lift);
      g.receiveShadow = true;
      three.add(g); disposables.push(gm, g.geometry);
    }
    const sunOn = !!scene.sun && (scene.sun[0] * up[0] + scene.sun[1] * up[1] + scene.sun[2] * up[2]) > 0.02;
    const mkLight = () => {
      const L = new THREE.DirectionalLight(0xffffff, 1);
      L.castShadow = true; L.shadow.mapSize.set(2048, 2048); L.shadow.bias = -0.0002; L.shadow.normalBias = R * 0.002;
      const sc2 = L.shadow.camera; sc2.left = -R * 1.6; sc2.right = R * 1.6; sc2.top = R * 1.6; sc2.bottom = -R * 1.6; sc2.near = R * 0.05; sc2.far = R * 8;
      sc2.updateProjectionMatrix();
      L.target.position.set(...c); three.add(L, L.target); L.target.updateMatrixWorld();
      return L;
    };
    const sun = sunOn ? mkLight() : null, sky = mkLight();
    const place = (L, d) => {
      L.position.set(c[0] + d[0] * R * 4, c[1] + d[1] * R * 4, c[2] + d[2] * R * 4);
      const a = Math.abs(d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2]), b = Math.abs(d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]);
      L.shadow.camera.up.set(...(a < b ? e1 : e2));
    };
    const cam = new THREE.Camera(); cam.matrixAutoUpdate = false;
    const spec = scene.camera(mw / mh), P0 = farPlane(spec.proj, R * 200);
    cam.matrix.fromArray(spec.world); cam.matrixWorld.fromArray(spec.world); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    // the sun's shadow (hard, from a small disc) and the sky's (soft, from the whole dome) are seen apart, then mixed 65 / 35; one pass each, alternately
    const N = mw * mh, sumR = new Float32Array(N), sumSun = new Float32Array(N), sumSky = new Float32Array(N), px = new Uint8Array(N * 4);
    const n = Math.max(2, passes | 0), nSun = sun ? Math.ceil(n / 2) : 0, nSky = n - nSun;
    let iSun = 0, iSky = 0;
    for (let i = 0; i < n; i++) {
      const a = halton(i + 1, 2), b = halton(i + 1, 3), jx = (a - 0.5) * 2 / mw, jy = (b - 0.5) * 2 / mh, e = P0.slice();
      for (let k = 0; k < 4; k++) { e[k * 4] += jx * e[k * 4 + 3]; e[k * 4 + 1] += jy * e[k * 4 + 3]; }
      cam.projectionMatrix.fromArray(e); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const useSun = !!sun && i % 2 === 0;
      if (sun) { sun.visible = useSun; if (useSun) place(sun, sunDisc(scene.sun, iSun++, discDeg)); }
      sky.visible = !useSun;
      if (!useSun) place(sky, hemisphere(iSky++, up));
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(three, cam);
      renderer.readRenderTargetPixels(rt, 0, 0, mw, mh, px);
      const sum = useSun ? sumSun : sumSky;
      for (let q = 0, p = 0; q < N; q++, p += 4) { sumR[q] += px[p]; sum[q] += px[p + 3]; }
    }
    // the render target's rows run bottom to top; the picture's top to bottom
    const m = new Float32Array(N), s = new Float32Array(N), ws = nSun ? 0.65 : 0;
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const from = (mh - 1 - y) * mw + x, to = y * mw + x;
      const M = Math.min(1, sumR[from] / (255 * n));
      m[to] = M;
      if (!ground) continue;
      const aSun = nSun ? sumSun[from] / (255 * nSun) : 0, aSky = nSky ? sumSky[from] / (255 * nSky) : 0;
      // the model's own pixels count as fully covered in each pass; take what is left over of that cover for the ground
      const cover = (v, mk) => Math.min(1, Math.max(0, (v - mk) / Math.max(1e-3, 1 - mk)));
      s[to] = (nSun ? ws * cover(aSun, M) : 0) + (nSky ? (1 - ws) * cover(aSky, M) : 0);
    }
    return { w: mw, h: mh, m, s };
  } finally {
    for (const d of disposables) d?.dispose?.();
    renderer.dispose(); renderer.forceContextLoss?.();
  }
}

/** Scale a matte plane (Float32, 0..1) to w x h with smooth sampling. */
function scalePlane(plane, pw, ph, w, h) {
  if (pw === w && ph === h) return plane;
  const a = document.createElement('canvas'); a.width = pw; a.height = ph;
  const g = a.getContext('2d'), id = g.createImageData(pw, ph);
  for (let i = 0, p = 0; i < plane.length; i++, p += 4) { const v = Math.round(plane[i] * 255); id.data[p] = v; id.data[p + 1] = v; id.data[p + 2] = v; id.data[p + 3] = 255; }
  g.putImageData(id, 0, 0);
  const b = document.createElement('canvas'); b.width = w; b.height = h;
  const bg = b.getContext('2d'); bg.imageSmoothingEnabled = true; bg.imageSmoothingQuality = 'high'; bg.drawImage(a, 0, 0, w, h);
  const d = bg.getImageData(0, 0, w, h).data, out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4] / 255;
  return out;
}

/** The picture over the background image. `image` = a decoded ImageBitmap / HTMLImageElement / canvas. → PNG blob. */
export async function applyBackdrop(blob, scene, { image, strength = STRENGTH_DEFAULT, ground = true, w, h, softness }) {
  const bmp = await createImageBitmap(blob);
  w = w || bmp.width; h = h || bmp.height;
  const pc = document.createElement('canvas'); pc.width = w; pc.height = h;
  const pg = pc.getContext('2d', { willReadFrequently: true }); pg.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  const bc = document.createElement('canvas'); bc.width = w; bc.height = h;
  const bg = bc.getContext('2d', { willReadFrequently: true });
  const iw = image.naturalWidth || image.width, ih = image.naturalHeight || image.height, r = coverRect(iw, ih, w, h);
  bg.imageSmoothingQuality = 'high'; bg.drawImage(image, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
  const mt = matte(scene, { w, h, ground, softness });
  const m = scalePlane(mt.m, mt.w, mt.h, w, h), s = ground ? scalePlane(mt.s, mt.w, mt.h, w, h) : null;
  const out = composeInto(pg.getImageData(0, 0, w, h).data, bg.getImageData(0, 0, w, h).data, m, s, strength);
  pg.putImageData(new ImageData(out, w, h), 0, 0);
  return new Promise((res, rej) => pc.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));   // i18n-ignore: a media type
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cpu-view.js (lib/safegfx; canonical, copied into apps by tools/safegfx/sync.mjs — edit HERE): MW.1618, the 3D view drawn by the processor
 * onto a 2D canvas, for a computer whose graphics card cannot be used. It stands where the app's WebGLRenderer stands and has the calls the
 * views make; it draws the scene the view already has (no three.js import: it reads matrixWorld, geometry and materials), so picking,
 * snapping and selection work as before. The pixels are worked out by cpu-raster.js, in a worker where the browser has one, else on the page
 * in time slices; while the camera moves the picture is drawn smaller, and in full when it rests.
 *
 *   createCpuView({ canvas, alpha, worker = true }) → renderer: render(scene, camera), setSize, setPixelRatio, setViewport, setClearColor,
 *       clippingPlanes, localClippingEnabled, dispose, isCpuView … The first render after setSize/setPixelRatio, and any render into a part
 *       of the canvas (setViewport), is drawn at once and in full (pictures of the view, the small views).
 *   buildJob(scene, camera, opts) → { job, geometries, sprites } (Node tests use it with cpu-raster.js)
 *
 * Not drawn: textures (the material's colour is), shadows, environment, post effects, custom shaders without a colour.
 */
import { rasterize, rasterizeNow, makeBuffers } from './cpu-raster.js';

const START_SCALE = 1 / 3, MIN_SCALE = 0.15, TARGET_MS = 80, REST_MS = 220, SLICE_MS = 30;
const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255;   // linear → sRGB, 0..255

function rgbOf(c, fallback = [160, 160, 160]) {
  if (!c) return fallback;
  if (typeof c.getHex === 'function') { const h = c.getHex(); return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }
  if (typeof c.r === 'number') return [enc(c.r), enc(c.g), enc(c.b)];
  return fallback;
}
const mul = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
const planeRow = (p) => [p.normal.x, p.normal.y, p.normal.z, p.constant];
const LIT = ['isMeshStandardMaterial', 'isMeshPhysicalMaterial', 'isMeshLambertMaterial', 'isMeshPhongMaterial', 'isMeshToonMaterial', 'isMeshMatcapMaterial', 'isMeshNormalMaterial'];

// ---------------------------------------------------------------- geometry, read again only when it changed
const attrs = new WeakMap();   // geometry → { sig, key, data }
let keys = 0;
const dropped = new Set();   // keys of disposed geometries, for the worker to forget
const version = (a) => (a ? (a.isInterleavedBufferAttribute ? a.data.version : a.version) + ':' + a.count : '-');

function copy3(attr) {
  const n = attr.count, out = new Float32Array(n * 3);
  if (!attr.isInterleavedBufferAttribute && !attr.normalized && attr.itemSize === 3 && attr.array instanceof Float32Array) out.set(attr.array.subarray(0, n * 3));
  else for (let i = 0; i < n; i++) { out[i * 3] = attr.getX(i); out[i * 3 + 1] = attr.getY(i); out[i * 3 + 2] = attr.itemSize > 2 ? attr.getZ(i) : 0; }
  return out;
}
function colors(attr) { if (!attr) return null; const c = copy3(attr); for (let i = 0; i < c.length; i++) c[i] = enc(c[i]); return c; }

/** The plain data of a three.js geometry (or of fat line segments), and the key it is kept under. */
function dataOf(geo) {
  const fat = geo.attributes.instanceStart, pos = fat || geo.attributes.position;
  if (!pos) return null;
  const col = fat ? geo.attributes.instanceColorStart : geo.attributes.color;
  const sig = version(pos) + '|' + version(col) + '|' + version(geo.index) + '|' + (geo.index?.array?.length || 0);
  let got = attrs.get(geo);
  if (got && got.sig === sig && got.pos === pos) return got;
  let data;
  if (fat) {
    const a = copy3(geo.attributes.instanceStart), b = copy3(geo.attributes.instanceEnd), n = a.length / 3;
    const both = (p, q) => { const o = new Float32Array(p.length * 2); for (let i = 0; i < n; i++) { o.set(p.subarray(i * 3, i * 3 + 3), i * 6); o.set(q.subarray(i * 3, i * 3 + 3), i * 6 + 3); } return o; };
    data = { pos: both(a, b), index: null, color: col ? both(colors(col), colors(geo.attributes.instanceColorEnd || col)) : null };
  } else {
    let index = null;
    if (geo.index) { index = new Uint32Array(geo.index.count); for (let i = 0; i < index.length; i++) index[i] = geo.index.getX(i); }
    data = { pos: copy3(pos), index, color: colors(col) };
  }
  if (!got) { const key = 'g' + (++keys); got = { key, rev: 0 }; geo.addEventListener?.('dispose', () => { dropped.add(key); attrs.delete(geo); }); }
  got = { sig, pos, key: got.key, rev: got.rev + 1, data };
  attrs.set(geo, got);
  return got;
}

// ---------------------------------------------------------------- the display list
/** What three.js would draw, as plain data for cpu-raster.js. */
export function buildJob(scene, camera, { w, h, pr = 1, clear = [0, 0, 0, 255], clippingPlanes = [], localClippingEnabled = true, self = null } = {}) {
  if (scene.matrixWorldAutoUpdate !== false) scene.updateMatrixWorld();
  if (!camera.parent && camera.matrixWorldAutoUpdate !== false) camera.updateMatrixWorld();
  const V = camera.matrixWorldInverse.elements, proj = Array.from(camera.projectionMatrix.elements);
  const opaque = [], through = [], sprites = [], geometries = new Map(), used = new Map(), lods = [];
  const bg = scene.background;
  const back = bg ? (bg.isColor || typeof bg.getHex === 'function' ? [...rgbOf(bg), 255] : [223, 233, 239, 255]) : clear;
  const global = (clippingPlanes || []).map(planeRow);

  const walk = (o) => {
    if (o.visible === false) return;
    if (o.isLOD && o.autoUpdate !== false) lods.push(o.update(camera));
    const inLayer = !o.layers || !camera.layers || o.layers.test(camera.layers);
    if (inLayer) {
      if (o.isSprite) sprites.push(o);
      else if ((o.isMesh || o.isLine || o.isPoints) && o.geometry && o.material) add(o);
    }
    for (const c of o.children) walk(c);
  };

  function add(o) {
    const many = Array.isArray(o.material), geo = o.geometry;
    if (Object.prototype.hasOwnProperty.call(o, 'onBeforeRender')) { try { o.onBeforeRender(self, scene, camera, geo, many ? o.material[0] : o.material, null); } catch { /* a shader-only hook */ } }
    const G = dataOf(geo);
    if (!G) return;
    const range = geo.drawRange || { start: 0, count: Infinity };
    const total = G.data.index ? G.data.index.length : G.data.pos.length / 3;
    const parts = many ? (geo.groups || []).map((g) => [o.material[g.materialIndex], g.start, g.count]) : [[o.material, 0, total]];
    const fat = !!geo.attributes.instanceStart;
    for (const [m, gs, gc] of parts) {
      if (!m || m.visible === false || m.isShadowMaterial) continue;
      let color = m.color || m.uniforms?.color?.value || m.uniforms?.uColor?.value || m.uniforms?.diffuse?.value;
      if (!color && m.isShaderMaterial && m.colorWrite !== false) continue;
      const opacity = m.transparent ? m.opacity ?? 1 : 1;
      if (opacity <= 0.001 && m.colorWrite !== false && !m.stencilWrite) continue;
      const start = fat ? 0 : Math.max(gs, range.start), count = fat ? total : Math.max(0, Math.min(gs + gc, range.start + range.count, total) - start);
      if (!count) continue;
      const kind = o.isPoints ? 'point' : o.isLine || fat ? 'line' : 'tri';
      const local = localClippingEnabled && m.clippingPlanes?.length ? m.clippingPlanes.map(planeRow) : null;
      const planes = local ? local.concat(global) : global.length ? global : null;
      const lineW = m.isLineMaterial ? m.linewidth : 1;
      const base = {
        g: G.key, kind, mode: fat ? 'soup' : o.isLineSegments ? 'soup' : o.isLineLoop ? 'loop' : 'strip', start, count,
        color: rgbOf(color), opacity, vc: !!(m.vertexColors && G.data.color),
        lit: kind === 'tri' && LIT.some((k) => m[k]), side: fat ? 2 : m.side ?? 0,
        width: kind === 'point' ? Math.max(2, (m.size || 1) * (m.sizeAttenuation === false || camera.isOrthographicCamera ? pr : 0) || 2 * pr) : Math.max(1, lineW * pr),
        depthTest: m.depthTest !== false, depthWrite: m.depthWrite !== false, colorWrite: m.colorWrite !== false,
        stencil: m.stencilWrite ? { func: m.stencilFunc, ref: m.stencilRef, mask: m.stencilFuncMask ?? 255, fail: m.stencilFail, zfail: m.stencilZFail, zpass: m.stencilZPass } : null,
        planes, any: !!(local && m.clipIntersection && !global.length),
        clearStencil: Object.prototype.hasOwnProperty.call(o, 'onAfterRender') && /clearStencil/.test(String(o.onAfterRender)),
      };
      used.set(G.key, G);
      geometries.set(G.key, G.data);
      const push = (world, tint) => {
        const mv = mul(V, world);
        const item = { ...base, mv, model: planes ? Array.from(world) : null, flip: det3(world) < 0 };
        if (tint) item.color = base.color.map((v, i) => (v * tint[i]) / 255);
        const see = m.transparent && opacity < 0.999;
        (see ? through : opaque).push({ item, order: o.renderOrder || 0, z: mv[14], n: opaque.length + through.length });
      };
      const world = o.matrixWorld.elements;
      if (o.isInstancedMesh) {
        const a = o.instanceMatrix.array, ic = o.instanceColor;
        for (let i = 0; i < o.count; i++) push(mul(world, a.subarray(i * 16, i * 16 + 16)), ic ? [enc(ic.getX(i)), enc(ic.getY(i)), enc(ic.getZ(i))] : null);
      } else push(world);
    }
  }
  walk(scene);
  opaque.sort((a, b) => a.order - b.order || a.n - b.n);
  through.sort((a, b) => a.order - b.order || a.z - b.z);
  return { job: { w, h, clear: back, proj, items: opaque.concat(through).map((x) => x.item) }, geometries, used, sprites };
}

/** Labels (sprites with a picture) are laid over the drawn view, without the depth test. */
function drawSprites(ctx, sprites, camera, W, H, x0 = 0, y0 = 0) {
  const V = camera.matrixWorldInverse.elements, P = camera.projectionMatrix.elements;
  for (const s of sprites) {
    const img = s.material?.map?.image;
    if (!img || !img.width || s.material.visible === false) continue;
    const e = s.matrixWorld.elements, v = mul(V, e);
    const [x, y, z] = [v[12], v[13], v[14]];
    const cw = P[3] * x + P[7] * y + P[11] * z + P[15];
    if (cw <= 0) continue;
    const px = ((P[0] * x + P[4] * y + P[8] * z + P[12]) / cw * 0.5 + 0.5) * W, py = (0.5 - (P[1] * x + P[5] * y + P[9] * z + P[13]) / cw * 0.5) * H;
    const attenuate = s.material.sizeAttenuation !== false, k = attenuate ? cw : 1;
    const sw = Math.hypot(e[0], e[1], e[2]) * Math.abs(P[0]) / k * W / 2, sh = Math.hypot(e[4], e[5], e[6]) * Math.abs(P[5]) / k * H / 2;
    if (!(sw > 0.5 && sh > 0.5) || sw > W * 4) continue;
    const c = s.center || { x: 0.5, y: 0.5 };
    try { ctx.drawImage(img, x0 + px - sw * c.x, y0 + py - sh * (1 - c.y), sw, sh); } catch { /* a picture that cannot be drawn */ }
  }
}

// ---------------------------------------------------------------- the renderer
export function createCpuView({ canvas, alpha = false, worker = true } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('the 3D view cannot be drawn: this canvas gives no 2D context');
  const doc = canvas.ownerDocument || globalThis.document;
  let W = canvas.width || 1, H = canvas.height || 1, cssW = W, cssH = H, pr = 1;
  let lastMove = 0, viewport = null, target = null, fresh = true, seq = 0, shown = 0, scale = START_SCALE, lastCam = '', rest = 0, dead = false;
  let busy = false, pending = null, W1 = null;
  const clearCol = { rgb: [0, 0, 0], a: alpha ? 0 : 1, obj: null };
  const sent = new Map();   // geometry key → the revision the worker has
  const mine = makeBuffers(), sliced = makeBuffers();
  let scratch = null;

  if (worker && typeof Worker === 'function' && typeof location !== 'undefined') {
    try {
      // started from a blob that imports the file: the app pages ask for cross-origin isolation, which a plain static file does not carry
      const url = URL.createObjectURL(new Blob(['import ' + JSON.stringify(new URL('./cpu-raster.js', import.meta.url).href) + ';'], { type: 'text/javascript' }));
      W1 = new Worker(url, { type: 'module' });
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      W1.onmessage = ({ data: m }) => { const p = busy; if (p && m.seq !== p.seq) return; busy = false; if (!m.error && p) present(p, m.w, m.h, m.data, m.ms); if (m.error) console.warn('cpu view: ' + m.error); next(); };
      W1.onerror = (e) => { e.preventDefault?.(); W1.terminate(); W1 = null; sent.clear(); const p = pending || busy; busy = false; pending = null; if (p) start(p); };
    } catch { W1 = null; }
  }

  function present(f, w, h, data, ms) {
    if (dead || f.seq < shown) return;
    shown = f.seq;
    const image = new ImageData(data instanceof Uint8ClampedArray && data.length === w * h * 4 ? data : new Uint8ClampedArray(data), w, h);
    const R = f.region;
    if (!R && w === canvas.width && h === canvas.height) ctx.putImageData(image, 0, 0);
    else {
      scratch ||= doc.createElement('canvas');
      if (scratch.width !== w || scratch.height !== h) { scratch.width = w; scratch.height = h; }
      scratch.getContext('2d').putImageData(image, 0, 0);
      const [x, y, rw, rh] = R || [0, 0, canvas.width, canvas.height];
      ctx.clearRect(x, y, rw, rh);
      ctx.drawImage(scratch, 0, 0, w, h, x, y, rw, rh);
    }
    const [x, y, rw, rh] = R || [0, 0, canvas.width, canvas.height];
    drawSprites(ctx, f.sprites, f.camera, rw, rh, x, y);
    canvas.dataset.cpuWorker = W1 ? '1' : '0';
    if (f.moving && ms > 0) scale = Math.min(1, Math.max(MIN_SCALE, scale * Math.min(1.25, Math.max(0.6, Math.sqrt(TARGET_MS / ms)))));
    canvas.dataset.cpuFrame = String(Number(canvas.dataset.cpuFrame || 0) + 1);
    canvas.dataset.cpuMs = String(Math.round(ms));
    canvas.dataset.cpuSize = w + 'x' + h;
  }
  function next() { if (pending && !busy && !dead) { const p = pending; pending = null; start(p); } }
  /** Hand a built job to the worker, or work it out on the page in slices. */
  function start(f) {
    busy = f;
    if (W1) {
      const add = [];
      for (const [key, G] of f.used) if (sent.get(key) !== G.rev) { add.push([key, G.data]); sent.set(key, G.rev); }
      const drop = [...dropped].filter((k) => sent.has(k) && !f.used.has(k));
      for (const k of drop) { sent.delete(k); dropped.delete(k); }
      W1.postMessage({ seq: f.seq, job: f.job, add, drop });
      return;
    }
    const t0 = performance.now(), it = rasterize(f.job, f.geometries, sliced, 1500);
    let spent = 0;
    const slice = () => {
      if (dead || busy !== f) return;   // passed over by a moving picture
      const s0 = performance.now();
      let r = it.next();
      while (!r.done && performance.now() - s0 < SLICE_MS) r = it.next();
      spent += performance.now() - s0;
      if (!r.done) { setTimeout(slice, 0); return; }
      busy = false;
      present(f, r.value.w, r.value.h, r.value.data.slice(), spent || performance.now() - t0);
      next();
    };
    setTimeout(slice, 0);
  }

  function frame(scene, camera, k, region, now) {
    const [rw, rh] = region ? [region[2], region[3]] : [canvas.width, canvas.height];
    const w = Math.max(1, Math.round(rw * k)), h = Math.max(1, Math.round(rh * k));
    const built = buildJob(scene, camera, { w, h, pr: pr * k, clear: [...clearCol.rgb, clearCol.a * 255], clippingPlanes: api.clippingPlanes, localClippingEnabled: api.localClippingEnabled, self: api });
    const f = { ...built, seq: ++seq, region, camera, moving: k < 1 };
    api.info.render.frame = seq;
    if (now) { const t0 = performance.now(); const out = rasterizeNow(f.job, f.geometries, mine); present(f, out.w, out.h, out.data.slice(), performance.now() - t0); }
    else if (busy && !(f.moving && !busy.moving)) pending = f;   // a moving picture does not wait for a full one
    else start(f);
  }

  const api = {
    isCpuView: true,
    domElement: canvas,
    localClippingEnabled: false, clippingPlanes: [],
    shadowMap: { enabled: false, type: 0, autoUpdate: false, needsUpdate: false },
    toneMapping: 0, toneMappingExposure: 1, outputColorSpace: 'srgb', autoClear: true, sortObjects: true,
    info: { render: { frame: 0, calls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0 }, programs: [], autoReset: true, reset() {} },
    capabilities: { isWebGL2: false, maxTextureSize: 4096, maxSamples: 0, getMaxAnisotropy: () => 1, logarithmicDepthBuffer: false },
    extensions: { get: () => null, has: () => false },
    properties: { get: () => ({}) },
    render(scene, camera) {
      if (dead || target) return;   // a render target needs the graphics card: nothing is drawn into it
      if (viewport && !(viewport[0] === 0 && viewport[1] === 0 && Math.abs(viewport[2] - cssW) < 1 && Math.abs(viewport[3] - cssH) < 1)) {
        const [x, y, vw, vh] = viewport;
        frame(scene, camera, 1, [Math.round(x * pr), Math.round(canvas.height - (y + vh) * pr), Math.max(1, Math.floor(vw * pr)), Math.max(1, Math.floor(vh * pr))], true);
        return;
      }
      if (!camera.parent && camera.matrixWorldAutoUpdate !== false) camera.updateMatrixWorld();
      const cam = camera.matrixWorld.elements.join() + '|' + camera.projectionMatrix.elements.join();
      const moved = cam !== lastCam;
      lastCam = cam;
      clearTimeout(rest);
      if (fresh) { fresh = false; frame(scene, camera, 1, null, true); return; }
      if (moved) {
        frame(scene, camera, scale, null, false);
        const t = performance.now(), gap = t - lastMove;   // a slow page sends its moves further apart: wait longer before the full picture
        lastMove = t;
        rest = setTimeout(() => { if (!dead) frame(scene, camera, 1, null, false); }, gap < 1500 ? Math.max(REST_MS, Math.min(900, gap * 2.5)) : REST_MS);
      } else frame(scene, camera, 1, null, false);
    },
    setSize(w, h, updateStyle) {
      cssW = w; cssH = h;
      const nw = Math.max(1, Math.floor(w * pr)), nh = Math.max(1, Math.floor(h * pr));
      if (canvas.width !== nw) canvas.width = nw;
      if (canvas.height !== nh) canvas.height = nh;
      if (updateStyle !== false && canvas.style) { canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; }
      viewport = null; fresh = true; shown = seq + 1;   // a frame still being worked out is of the old size
    },
    setPixelRatio(v) { pr = v > 0 ? v : 1; if (cssW && cssH) api.setSize(cssW, cssH, false); },
    getPixelRatio: () => pr,
    getSize: (v) => (v?.set ? v.set(cssW, cssH) : Object.assign(v || {}, { x: cssW, y: cssH, width: cssW, height: cssH })),
    getDrawingBufferSize: (v) => (v?.set ? v.set(canvas.width, canvas.height) : Object.assign(v || {}, { x: canvas.width, y: canvas.height })),
    setViewport(x, y, w, h) { viewport = typeof x === 'object' ? [x.x, x.y, x.z, x.w] : [x, y, w, h]; },
    getViewport: (v) => (v?.set ? v.set(...(viewport || [0, 0, cssW, cssH])) : v),
    getCurrentViewport: (v) => { const r = viewport || [0, 0, cssW, cssH]; const o = [r[0] * pr, r[1] * pr, r[2] * pr, r[3] * pr]; return v?.set ? v.set(...o) : Object.assign(v || {}, { x: o[0], y: o[1], z: o[2], w: o[3] }); },
    setScissor() {}, setScissorTest() {}, getScissorTest: () => false,
    setClearColor(c, a) { clearCol.rgb = typeof c === 'number' ? [(c >> 16) & 255, (c >> 8) & 255, c & 255] : typeof c === 'string' ? hexRgb(c) : rgbOf(c); clearCol.obj = c; if (a !== undefined) clearCol.a = a; },
    setClearAlpha(a) { clearCol.a = a; },
    getClearColor: (v) => (v?.setRGB ? v.setRGB(...clearCol.rgb.map((x) => x / 255), 'srgb') : v),
    getClearAlpha: () => clearCol.a,
    clear() {}, clearColor() {}, clearDepth() {}, clearStencil() {}, resetState() {}, initTexture() {}, compile() {}, compileAsync: () => Promise.resolve(),
    setRenderTarget(t) { target = t || null; }, getRenderTarget: () => target,
    readRenderTargetPixels() {}, copyFramebufferToTexture() {},
    setAnimationLoop(fn) { cancelAnimationFrame(api._loop); if (fn) { const tick = (t) => { api._loop = requestAnimationFrame(tick); fn(t); }; api._loop = requestAnimationFrame(tick); } },
    getContext: () => ({ getExtension: () => null, getParameter: () => null, finish() {}, flush() {}, isContextLost: () => false }),
    forceContextLoss() {},
    dispose() { dead = true; clearTimeout(rest); cancelAnimationFrame(api._loop); W1?.terminate(); W1 = null; sent.clear(); },
  };
  return api;
}

function hexRgb(s) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s.trim());
  if (!m) return [128, 128, 128];
  const x = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
}

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-plan-pieces.mjs — GH civilcraft#16: with Triangles on, a surface of 723,270 triangles took itself and everything drawn after it
 * off the plan. Chromium with the graphics card drops a stroke whose path holds more than 16 MB (9 bytes a point: 932,000 separate segments) and all that
 * follows it in the frame. The canvas here does the same, so this checks: a large layer and everything after it are drawn, each line once and unbroken; a
 * view zoomed in strokes only what it shows; a small layer is one path as before. PlanView.paint on a recording canvas, no browser.
 *   node bin/test-civilcraft-plan-pieces.mjs [--build dev]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

const LIMIT = 16 * 1024 * 1024;   // bytes of path data one stroke may hold
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
globalThis.window = { devicePixelRatio: 1 };
globalThis.ResizeObserver = class { observe() {} };
globalThis.requestAnimationFrame = () => 1;
// a path as its points and its segments (x0, y0, x1, y1, one after the other)
globalThis.Path2D = class {
  constructor() { this.points = 0; this.segs = []; this.at = null; this.from = null; }
  moveTo(x, y) { this.points++; this.at = this.from = [x, y]; }
  lineTo(x, y) { this.points++; this.segs.push(this.at[0], this.at[1], x, y); this.at = [x, y]; }
  closePath() { this.segs.push(this.at[0], this.at[1], this.from[0], this.from[1]); this.at = this.from; }
  arc() { this.points += 13; }
  addPath(p) { this.points += p.points; for (const v of p.segs) this.segs.push(v); }
  get bytes() { return this.points * 9; }
};
let log = [], lost = false;
const context = () => {
  const state = { strokeStyle: '', lineWidth: 1 }, stack = [];
  return new Proxy(state, {
    get(s, k) {
      if (k in s) return s[k];
      if (k === 'stroke') return (p) => { if (p && p.bytes > LIMIT) lost = true; if (p && !lost) log.push({ path: p, color: s.strokeStyle, width: s.lineWidth, cap: s.lineCap, join: s.lineJoin }); };
      if (k === 'fillText') return (t) => { if (!lost) log.push({ text: t }); };
      if (k === 'save') return () => stack.push({ ...s });
      if (k === 'restore') return () => Object.assign(s, stack.pop());
      if (k === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(s, k, v) { s[k] = v; return true; },
  });
};
const canvas = () => { const c = context(); return { width: 800, height: 600, style: {}, getContext: () => c, parentElement: { getBoundingClientRect: () => ({ width: 800, height: 600 }) } }; };

const { PlanView } = await import(pathToFileURL(path.join(APP, 'view.js')).href);
const layers = [{ name: 'C-TOPO-MAJR', token: '#111111' }, { name: 'C-TOPO-TINN', token: '#222222' }, { name: 'C-ROAD-SCTN', token: '#333333' }, { name: 'C-ROAD-CNTR', token: '#444444' }];
const poly = (layer, pts, closed = false) => ({ layer, kind: 'poly', pts, ...(closed ? { closed } : {}) });
const show = (items, { map = false } = {}) => { const v = new PlanView(canvas(), canvas(), { scene: () => ({ layers, items }), underlay: (c, w) => { w.mapPainted = map; } }); return v; };
const paint = (v) => { log = []; lost = false; v.dirtyBase = true; v.paint(); return log; };
const of = (color) => log.filter((s) => s.path && s.color === color);
const segsOf = (strokes) => strokes.reduce((n, s) => n + s.path.segs.length / 4, 0);

// a net of 610 x 610 points, three edges a point: 1,113,861 segments, each a line of its own as scene.js gives the triangles
const N = 610, STEP = 2, pt = Array.from({ length: N * N }, (_, i) => ({ x: (i % N) * STEP + ((i * 7) % 5) * 0.1, y: Math.floor(i / N) * STEP + ((i * 3) % 5) * 0.1 }));
const net = [];
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const a = j * N + i;
  if (i + 1 < N) net.push(poly('C-TOPO-TINN', [pt[a], pt[a + 1]]));
  if (j + 1 < N) net.push(poly('C-TOPO-TINN', [pt[a], pt[a + N]]));
  if (i + 1 < N && j + 1 < N) net.push(poly('C-TOPO-TINN', [pt[a], pt[a + N + 1]]));
}
// in the order a triangulation leaves them, from the middle outward: neighbors in the list are not neighbors on the ground
const mid = N * STEP / 2, far = (it) => Math.hypot(it.pts[0].x - mid, it.pts[0].y - mid);
net.sort((a, b) => far(a) - far(b));
const road = [poly('C-ROAD-SCTN', [{ x: 600, y: 500 }, { x: 600, y: 700 }]), poly('C-ROAD-CNTR', [{ x: 0, y: 600 }, { x: 1200, y: 600 }]), { layer: 'C-ROAD-CNTR', kind: 'text', x: 600, y: 600, mm: 2, text: '1+00' }];
{
  const v = show([poly('C-TOPO-MAJR', [{ x: 0, y: 0 }, { x: 1200, y: 1200 }]), ...net, ...road], { map: true });
  v.fit({ minX: 0, minY: 0, maxX: N * STEP, maxY: N * STEP });
  paint(v);
  ok(net.length > 932067 && segsOf(of('#222222')) === net.length, `whole view: ${segsOf(of('#222222'))} of ${net.length} triangle edges are drawn, each once`);
  ok(of('#111111').length === 1 && of('#444444').length === 1 && log.some((s) => s.text === '1+00'), 'whole view: the contour before the triangles, the alignment and its label after them are drawn');
  ok(of('#333333').length === 1 && of(v.colors.bg).length === 1, 'whole view: the sample line and its backing over a map are drawn');
  const T = of('#222222');
  ok(T.length > 0 && T.every((s) => s.path.points <= 50000 && s.cap === 'round' && s.join === 'round' && Math.abs(s.width * v.zoom - 0.6) < 1e-9), `whole view: ${T.length} pieces of at most 50,000 points, all 0.6 px wide with round ends and joins`);
  // zoomed in: every edge that shows is among what is stroked, and most of the rest is not
  const key = (p, i) => p.segs[i] + ',' + p.segs[i + 1] + ',' + p.segs[i + 2] + ',' + p.segs[i + 3];
  for (const [cx, cy, zoom] of [[610, 610, 10], [300, 900, 10], [2, 2, 25], [1219, 640, 8], [813.4, 406.7, 60]]) {
    v.cx = cx; v.cy = cy; v.zoom = zoom; paint(v);
    const W = 400 / zoom, H = 300 / zoom, drawn = new Set();
    for (const s of of('#222222')) for (let i = 0; i < s.path.segs.length; i += 4) drawn.add(key(s.path, i));
    const inView = net.filter(({ pts: [a, b] }) => Math.max(a.x, b.x) >= cx - W && Math.min(a.x, b.x) <= cx + W && Math.max(a.y, b.y) >= cy - H && Math.min(a.y, b.y) <= cy + H);
    ok(inView.length > 10 && inView.every(({ pts: [a, b] }) => drawn.has([a.x, a.y, b.x, b.y].join())), `at ${cx}, ${cy}, zoom ${zoom}: all ${inView.length} edges in view are stroked`);
    ok(drawn.size > 0 && drawn.size < net.length / 4, `at ${cx}, ${cy}, zoom ${zoom}: ${drawn.size} of ${net.length} edges are stroked`);
  }
  v.cx = 9000; paint(v);
  ok(of('#222222').length === 0 && !lost, 'beside the drawing: no triangle is stroked');
}

// one line of 130,000 points: in pieces, with no gap and no side missing; a closed one comes back to its first point
for (const closed of [false, true]) {
  const pts = Array.from({ length: 130000 }, (_, i) => { const a = i / 130000 * 2 * Math.PI; return { x: 500 * Math.cos(a), y: 500 * Math.sin(a) }; });
  const v = show([poly('C-TOPO-MAJR', pts, closed), ...road]); v.zoom = 0.5; paint(v);
  const S = of('#111111').flatMap((s) => s.path.segs), n = S.length / 4, tag = closed ? 'a closed line' : 'an open line';
  let broken = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (S[4 * i] !== a.x || S[4 * i + 1] !== a.y || S[4 * i + 2] !== b.x || S[4 * i + 3] !== b.y) broken++; }
  ok(n === (closed ? 130000 : 129999) && !broken, `${tag} of 130,000 points: ${n} sides, ${broken} out of place`);
  ok(of('#111111').length === 3, `${tag} of 130,000 points: three pieces`);
}

// an ordinary drawing: one path a layer, everything in it
{
  const v = show([poly('C-TOPO-MAJR', [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 9, y: 0 }], true), poly('C-TOPO-MAJR', [{ x: -5, y: 0 }, { x: 5, y: 9 }]), { layer: 'C-TOPO-MAJR', kind: 'arc', c: { x: 0, y: 0 }, r: 5, a0: 0, a1: 1 },
    { layer: 'C-TOPO-MAJR', kind: 'segs', segs: [[0, 1, 2, 3], [4, 5, 6, 7]] }, poly('C-TOPO-MAJR', []), ...road]);
  v.zoom = 10; paint(v);
  ok(of('#111111').length === 1 && segsOf(of('#111111')) === 6, `an ordinary drawing: one path a layer (${of('#111111').length}), ${segsOf(of('#111111'))} of 6 sides`);
  v.cx = 5000; paint(v);
  ok(of('#111111').length === 0 && of('#444444').length === 0, 'an ordinary drawing out of view: nothing is stroked');
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

// MW.1125: the pure part of maps-plan.js (plan box → map box, the matrix from drape pixels to the plan canvas). Node: node tools/bimcraft-test/maps-plan-test.mjs
import assert from 'node:assert/strict';
import { affineOf, applyA, mulA, invA, mapBoxOf, canvasSizeFor, drapeToCanvas, footprintGrow, growBounds, pxForPrint, creditLine } from '../../public_html/assets/apps/bimcraft/dev/maps-plan.js';
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
// plan mm → map units: the grid turned `deg` against map north, one plan mm = `per` map units, plan origin at map (E, N)
const planToMap = (deg, per, E, N) => { const r = deg * Math.PI / 180, c = Math.cos(r) * per, s = Math.sin(r) * per; return [c, s, -s, c, E, N]; };
let n = 0;
for (const [name, deg, per, E, N] of [['0°, metres', 0, 0.001, 500000, 4649776], ['30°, metres', 30, 0.001, 500123.5, 4649776.25], ['90°, metres', 90, 0.001, 12.5, -40], ['0°, international feet', 0, 0.001 / 0.3048, 2000000, 700000], ['30° in US feet', 30, 0.001 / (1200 / 3937), 2000000, 700000]]) {
  const A = planToMap(deg, per, E, N), bounds = [-5000, -3000, 25000, 17000], b2 = growBounds(bounds, footprintGrow(bounds));
  const box = mapBoxOf(A, b2), { w, h, k } = canvasSizeFor(b2, 1024);
  // the box is the bounding box of the four corners and holds every corner
  for (const p of [[b2[0], b2[1]], [b2[2], b2[1]], [b2[2], b2[3]], [b2[0], b2[3]]]) { const q = applyA(A, p); assert.ok(q[0] >= box.minX - 1e-9 && q[0] <= box.maxX + 1e-9 && q[1] >= box.minY - 1e-9 && q[1] <= box.maxY + 1e-9, name); }
  // a drape of that box, 900 px on the long side
  const dk = 900 / Math.max(box.maxX - box.minX, box.maxY - box.minY), dw = Math.round((box.maxX - box.minX) * dk), dh = Math.round((box.maxY - box.minY) * dk);
  const T = drapeToCanvas({ box, w: dw, h: dh, planToMap: A, bounds: b2, k });
  assert.ok(T, name);
  // a known plan point (the model's corner 0, 0) lies where the picture shows its map point: drape pixel of the map point → the canvas pixel of the plan point
  for (const pp of [[0, 0], [12000, 9000], [bounds[0], bounds[3]]]) {
    const m = applyA(A, pp), du = (m[0] - box.minX) * (dw / (box.maxX - box.minX)), dv = (box.maxY - m[1]) * (dh / (box.maxY - box.minY));
    const got = applyA(T, [du, dv]), want = [(pp[0] - b2[0]) * k, (b2[3] - pp[1]) * k];
    near(got[0], want[0], 1e-6, name + ' x'); near(got[1], want[1], 1e-6, name + ' y');
    // within a few millimetres of the model: the canvas pixel is worth 1/k mm
    assert.ok(Math.hypot(got[0] - want[0], got[1] - want[1]) / k < 0.01, name + ' mm');
  }
  const I = invA(A); const back = applyA(I, applyA(A, [123, 456])); near(back[0], 123, 1e-6, 'inv'); near(back[1], 456, 1e-6, 'inv');
  assert.ok(w <= 1024 && h <= 1024 && Math.max(w, h) === 1024, 'canvas size');
  n++;
}
// a 4×4 column-major matrix gives its flat part; a turned grid at 90° carries plan +x to map +y
const m4 = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 20, 0, 1];
assert.deepEqual(applyA(affineOf(m4), [1, 0]), [10, 21]);
// print size: 150 dpi at 1:100 of a 30 m plan = 300 mm = 1772 px; never above 4096, never below 1024
assert.equal(pxForPrint([0, 0, 30000, 20000], 100), 1772);
assert.equal(pxForPrint([0, 0, 3000000, 20000], 10), 4096);
assert.equal(pxForPrint([0, 0, 1000, 1000], 100), 1024);
// the credit line
const words = { credit: (s) => 'Map: ' + s, partial: () => 'map not complete' };
assert.equal(creditLine('© Example', true, words), 'Map: © Example');
assert.equal(creditLine('', true, words), '');
assert.equal(creditLine('', false, words), 'map not complete');
assert.equal(creditLine('© E', false, words), 'Map: © E · map not complete');
console.log('maps-plan-test: ok (' + n + ' turns/units)');

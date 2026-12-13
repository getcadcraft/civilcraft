#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-flow-curve.mjs — 0.15 MW.614: Deform › Flow along a curve (flow-curve.js, deform-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * A 10 x 10 x 100 bar laid along a quarter circle, a full circle (closed), stretched to a shorter curve, twisted; the refusals. Volumes are held to the
 * bar's area times the length it is laid along (a section square to the curve, its centroid on it: exact before faceting).
 *   node tools/partcraft-test/test-flow-curve.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), F = await import(DEV + 'flow-curve.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const PI = Math.PI;

console.log('== the curve');
{
  const R = 100;
  const pts = F.arcPoints([-R, 0, 0], [0, 0, 1], [0, 0, 0], PI / 2);
  const c = F.curveOf(pts, false, { w: [0, 1, 0], a: [0, 0, -1] });
  ok(rel(c.length, R * PI / 2, 1e-3), `quarter circle length ${c.length} (${R * PI / 2})`);
  ok(rel(c.minRadius, R, 1e-2), `tightest turn ${c.minRadius} (${R})`);
  const e = F.frameAt(c, c.length);
  ok(Math.hypot(e.p[0] + R, e.p[1] - R) < 0.2 && Math.abs(e.T[0] + 1) < 1e-3, `the end is at (-R, R) heading -x: ${e.p.map((v) => v.toFixed(3))}`);
  const past = F.frameAt(c, c.length + 10);
  ok(Math.abs(past.p[0] - (e.p[0] - 10)) < 0.05, 'beyond the end the curve goes on straight along the end tangent');
  const ring = F.chain([{ pts: F.arcPoints([0, 0, 0], [0, 0, 1], [50, 0, 0], PI) }, { pts: F.arcPoints([0, 0, 0], [0, 0, 1], [-50, 0, 0], PI) }]);
  ok(ring.closed && !ring.error, 'two half circles chain into a closed curve');
  ok(F.chain([{ pts: [[0, 0, 0], [10, 0, 0]] }, { pts: [[50, 0, 0], [60, 0, 0]] }]).error === 'deform.err.flow_gap', 'pieces that do not meet are a gap');
}

console.log('== the feature');
const part = (arc, props = {}, len = 100) => {
  const p = P.newPart('Bar');
  P.addFeature(p, 'shape', { kind: 'box', length: 10, width: 10, height: len });
  const sk = S.newSketch(); arc(sk);
  const s = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const f = P.addFeature(p, 'deform', { kind: 'flow', dir: { kind: 'world', axis: 'y' }, lo: 0, hi: len, amount: 0, curve: [{ sketch: s.id }], fit: 'keep', ...props });
  return { p, f };
};
const run = (m) => { const r = K.regenerate(m.p, M); return { r, x: r.results.get(m.f.id), v: r.stats?.volume ?? (r.mesh ? null : null) }; };
const volume = (r) => { const m = r.mesh, Pp = m.positions, I = m.indices; let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (Pp[a] * (Pp[b + 1] * Pp[c + 2] - Pp[b + 2] * Pp[c + 1]) - Pp[a + 1] * (Pp[b] * Pp[c + 2] - Pp[b + 2] * Pp[c]) + Pp[a + 2] * (Pp[b] * Pp[c + 1] - Pp[b + 1] * Pp[c])) / 6; } return v; };
const centroidAt = (r, f) => { const Pp = r.mesh.positions, pts = []; for (let i = 0; i < Pp.length; i += 3) pts.push([Pp[i], Pp[i + 1], Pp[i + 2]]); return pts; };
const quarter = (R) => (sk) => S.addArc(sk, [-R, 0], [0, 0], [-R, R]);
{
  const R = 200 / PI, m = part(quarter(R));
  const { r, x } = run(m);
  ok(x.status === 'ok', `flows along a quarter circle: ${x.status} ${x.message || ''}`);
  const v = volume(r);
  ok(rel(v, 10000, 3e-3), `volume ${v.toFixed(2)} (area x length = 10000)`);
  ok(x.info.deformed.flow && rel(x.info.deformed.flow.length, 100, 1e-3), `the step reports the curve length ${x.info.deformed.flow?.length}`);
  const pts = centroidAt(r), end = pts.filter((p) => p[1] > R - 5.2 && Math.hypot(p[0] + R, p[1] - R) < 20);
  ok(end.length > 0, 'the far end lies at the far end of the curve');
  const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0]);
  ok(Math.min(...ys) > -5.1 && Math.max(...ys) < R + 5.1 && Math.min(...xs) > -R - 5.1 && Math.max(...xs) < 5.1, 'the body stays within the curve plus half its thickness');
}
{
  const R = 100 / PI, m = part(quarter(R), { fit: 'stretch' });   // curve length 50
  const { r, x } = run(m);
  ok(x.status === 'ok' && rel(volume(r), 5000, 4e-3), `stretched to a 50 mm curve: volume ${x.status === 'ok' ? volume(r).toFixed(1) : x.message} (5000)`);
}
{
  const m = part((sk) => S.addCircle(sk, [0, 0], 50), {}, 100);
  const { r, x } = run(m);
  ok(x.status === 'ok' && rel(volume(r), 10000, 4e-3), `a closed curve (circle r 50), length kept: ${x.status === 'ok' ? volume(r).toFixed(1) : x.message}`);
  ok(x.status === 'ok' && x.info.deformed.flow.closed === true, 'the step says the curve is closed');
  const s = part((sk) => S.addCircle(sk, [0, 0], 50), { fit: 'stretch' });
  const y = run(s).x;
  ok(y.status === 'error' && /closes on itself/.test(y.message), `closed + stretch is refused: ${y.message}`);
  const t = part((sk) => S.addCircle(sk, [0, 0], 50), {}, 320);
  const z = run(t).x;
  ok(z.status === 'error' && /closes on itself/.test(z.message), `a body as long as the loop is refused: ${z.message}`);
}
{
  const m = part(quarter(200 / PI), { amount: 180 });
  const { r, x } = run(m);
  ok(x.status === 'ok' && rel(volume(r), 10000, 3e-3), `with a 180 degree twist: volume ${volume(r).toFixed(1)} (unchanged)`);
  const tight = run(part(quarter(4)));
  ok(tight.x.status === 'error' && /turns as tightly as/.test(tight.x.message), `a curve tighter than the body is thick: ${tight.x.message}`);
  const corner = run(part((sk) => { S.addLine(sk, [0, 0], [0, 50]); S.addLine(sk, [0, 50], [-50, 50]); }));
  ok(corner.x.status === 'error' && /turns as tightly/.test(corner.x.message), `a sharp corner is too tight: ${corner.x.message}`);
  const none = run(part(quarter(60), { curve: [] }));
  ok(none.x.status === 'error' && /needs a curve/.test(none.x.message), `no curve: ${none.x.message}`);
}
{
  const sp = part((sk) => S.addSpline(sk, [[0, 0], [0, 40], [-30, 80], [-80, 100], [-130, 100]]), {}, 100);
  const { r, x } = run(sp);
  ok(x.status === 'ok', `along a spline: ${x.status} ${x.message || ''}`);
  if (x.status === 'ok') { const L = x.info.deformed.flow.length; ok(rel(volume(r), 100 * Math.min(L, 100), 4e-3), `spline: volume ${volume(r).toFixed(1)} (area x ${Math.min(L, 100).toFixed(2)})`); }
  const text = P.toJSON(sp.p), back = P.readPart(JSON.parse(text)).features.at(-1);
  ok(back.kind === 'flow' && back.fit === 'keep' && back.curve.length === 1 && P.dependsOn(back).includes(sp.f.curve[0].sketch), 'saves, reads back and depends on its curve sketch');
}
console.log('== model edges');
{
  // the bar's own long edge as the curve (a straight chain): the bar's axis is put on that edge, so the whole bar moves over by half its width
  const p = P.newPart('Bar');
  P.addFeature(p, 'shape', { kind: 'box', length: 10, width: 10, height: 100 });
  const r0 = K.regenerate(p, M);
  const edge = r0.edges.find((e) => e.type === 'line' && Math.abs(Math.hypot(...e.a.map((v, k) => v - e.b[k])) - 100) < 1e-6);
  ok(!!edge, 'the bar has a 100 mm straight edge');
  const f = P.addFeature(p, 'deform', { kind: 'flow', dir: { kind: 'world', axis: 'y' }, lo: 0, hi: 100, amount: 0, curve: [{ edge: { faces: [...edge.faces], at: edge.at } }], fit: 'keep' });
  const r = K.regenerate(p, M), x = r.results.get(f.id);
  ok(x.status === 'ok', `a model edge as the curve: ${x.status} ${x.message || ''}`);
  if (x.status === 'ok') {
    ok(rel(volume(r), 10000, 1e-9), `volume kept: ${volume(r)}`);
    const Pp = r.mesh.positions; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < Pp.length; i += 3) { lo = Math.min(lo, Pp[i + 1]); hi = Math.max(hi, Pp[i + 1]); }
    ok(Math.abs(hi - lo - 100) < 1e-6, 'still 100 mm long along the edge');
  }
  const gone = P.addFeature(p, 'deform', { kind: 'flow', dir: { kind: 'world', axis: 'y' }, lo: 0, hi: 100, amount: 0, curve: [{ edge: { faces: ['zz.start', 'zz.end'] } }], fit: 'keep' });
  ok(/is gone/.test(K.regenerate(p, M).results.get(gone.id).message || ''), 'an edge that does not exist is refused');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

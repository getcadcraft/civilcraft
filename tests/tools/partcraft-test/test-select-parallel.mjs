#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-select-parallel.mjs — Select parallel edges (0.14 MW.120; select-parallel.js).
 *   - made-up edge records: both directions, the tolerance, curved seed and curved candidates (circle, spline, a bowed
 *     polyline), a zero-length edge, a list of one, a limit set;
 *   - real rebuilds on the mesh kernel: a 40 × 30 × 20 box (4 upright edges), the same box with a hole (round edge refused),
 *     a wedge (the sloped edge finds only the other sloped one), two separate blocks (the other block's edges stay out).
 *   node tools/partcraft-test/test-select-parallel.mjs [--verbose]    (or runSelectParallelTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runSelectParallelTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { parallelEdges, straightDir, bodyEdges } = await import(DEV + 'select-parallel.js');
  const same = (got, want) => Array.isArray(got) && JSON.stringify(got) === JSON.stringify(want);

  section('Select parallel edges: edge records (0.14 MW.120)');
  const line = (a, b, more = {}) => ({ a, b, type: 'line', faces: ['x', 'y'], ...more });
  const at = (deg) => [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180), 0];
  const E = [
    line([0, 0, 0], [10, 0, 0]),                 // 0 seed
    line([0, 5, 0], [4, 5, 0]),                  // 1 same way
    line([9, 0, 3], [2, 0, 3]),                  // 2 the other way round
    line([0, 0, 0], at(0.4).map((v) => v * 8)),  // 3 0.4° off: inside 0.5°
    line([0, 0, 0], at(0.6).map((v) => v * 8)),  // 4 0.6° off: outside
    line([0, 0, 0], [0, 7, 0]),                  // 5 square to it
    { a: [0, 0, 0], b: [6, 0, 0], type: 'circle' },   // 6 an arc whose chord runs the same way
    { a: [0, 0, 0], b: [6, 0, 0], type: 'curve' },    // 7 a spline whose chord runs the same way
    line([3, 3, 3], [3, 3, 3]),                  // 8 zero length
    { a: [0, 0, 0], b: [10, 0, 0], type: 'curve', pts: [[0, 0, 0], [5, 0.5, 0], [10, 0, 0]] },    // 9 a bowed polyline
    { a: [0, 0, 0], b: [10, 0, 0], type: 'curve', pts: [[0, 0, 0], [5, 1e-5, 0], [10, 0, 0]] },   // 10 a polyline that is straight
  ];
  ok(same(parallelEdges(E, 0), [1, 2, 3, 10]), 'both directions and within 0.5°; curves, a bowed polyline, zero length and the seed left out: ' + JSON.stringify(parallelEdges(E, 0)));
  ok(same(parallelEdges(E, 0, { tolDeg: 0.7 }), [1, 2, 3, 4, 10]) && same(parallelEdges(E, 0, { tolDeg: 0.1 }), [1, 2, 10]), 'the tolerance is the one asked for');
  ok(same(parallelEdges(E, 2), [0, 1, 3, 10]), 'from an edge drawn the other way round the same set comes back');
  for (const i of [6, 7, 8, 9]) ok(parallelEdges(E, i).error === 'curved', `seed ${i} (curved or no length) is refused`);
  ok(parallelEdges(E, 99).error === 'curved' && straightDir(null) === null, 'a seed that is not there is refused');
  ok(same(parallelEdges([line([0, 0, 0], [1, 0, 0])], 0), []), 'a list of one edge finds nothing');
  ok(same(parallelEdges(E, 0, { only: new Set([0, 2, 5, 6]) }), [2]), 'a limit set is honoured');

  section('Select parallel edges: real rebuilds, mesh kernel (0.14 MW.120)');
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), K = await import(DEV + 'kernel.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  /** One sketch on a base plane, extruded. */
  const solid = (plane, depth, draw) => {
    const part = P.newPart('Parallel'), sk = S.newSketch();
    draw(sk);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: plane }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth });
    return K.regenerate(part, M);
  };
  const len = (e) => Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]);
  /** The first straight edge along axis k (0 x, 1 y, 2 z). */
  const along = (r, k) => r.edges.findIndex((e) => e.type === 'line' && Math.abs(Math.abs(e.b[k] - e.a[k]) - len(e)) < 1e-6);

  const box = solid('top', 20, (sk) => S.addRect(sk, [0, 0], [40, 30]));
  const up = box.edges.findIndex((e) => Math.abs(len(e) - 20) < 1e-6);
  const found = parallelEdges(box.edges, up, { only: bodyEdges(box, up) });
  ok(found.length === 3 && found.every((i) => Math.abs(len(box.edges[i]) - 20) < 1e-6), `box 40 × 30 × 20: one 20 mm edge finds the other three (${found.length})`);

  const holed = solid('top', 20, (sk) => { S.addRect(sk, [0, 0], [40, 30]); S.addCircle(sk, [20, 15], 5); });
  const round = holed.edges.findIndex((e) => e.type === 'circle');
  ok(round >= 0 && parallelEdges(holed.edges, round).error === 'curved', 'box with a hole: the round edge is refused');
  const up2 = holed.edges.findIndex((e) => e.type === 'line' && Math.abs(len(e) - 20) < 1e-6);
  ok(parallelEdges(holed.edges, up2, { only: bodyEdges(holed, up2) }).length === 3, 'box with a hole: an upright edge still finds three');

  // a wedge: the side outline has one sloped line, extruded 30 mm
  const wedge = solid('front', 30, (sk) => { const p = [[0, 0], [40, 0], [40, 10], [0, 30]].map(([x, y]) => S.addPoint(sk, x, y)); p.forEach((id, i) => S.addLine(sk, id, p[(i + 1) % 4])); });
  const slopeLen = Math.hypot(40, 20);
  const slope = wedge.edges.findIndex((e) => Math.abs(len(e) - slopeLen) < 1e-6);
  const w = slope < 0 ? null : parallelEdges(wedge.edges, slope, { only: bodyEdges(wedge, slope) });
  ok(w && w.length === 1 && Math.abs(len(wedge.edges[w[0]]) - slopeLen) < 1e-6, `wedge: the sloped edge finds only the other sloped edge (${JSON.stringify(w)})`);

  const two = solid('top', 20, (sk) => { S.addRect(sk, [0, 0], [40, 30]); S.addRect(sk, [60, 0], [100, 30]); });
  const t0 = along(two, 0), body = bodyEdges(two, t0);
  ok(parallelEdges(two.edges, t0).length === 7 && parallelEdges(two.edges, t0, { only: body }).length === 3 && body.size === 12, `two separate blocks: only the picked block's edges (body of ${body?.size} edges)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  await runSelectParallelTests({
    ok: (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } },
    section: (t) => console.log('\n== ' + t),
  });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-decals-place.mjs — 0.15 MW.625: the maths of a decal placed by hand (decals-place.js): snaps to a face's middle, edges and right angles,
 * a corner dragged with the opposite corner fixed (and with the proportions kept), the angle from the ring's knob.
 *   node tools/partcraft-test/test-decals-place.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const PL = await import(DEV + 'decals-place.js'), DC = await import(DEV + 'decals-pc.js');
const d = (o = {}) => ({ u: 0, v: 0, angle: 0, width: 20, height: 10, ...o });
const ext = { u: [-30, 30], v: [-15, 15] };

console.log('== snaps');
{
  let s = PL.snapMove(d(), [0.8, -0.6], ext, 1);
  ok(s.u === 0 && s.v === 0 && s.hits.includes('u:middle') && s.hits.includes('v:middle'), 'near the middle: the middle');
  s = PL.snapMove(d(), [19.4, 4], ext, 1);   // right side would be at 29.4: 0.6 from the edge (20/2 = 10 half): u = 20
  ok(s.u === 20 && s.hits.includes('u:edge') && s.v === 4, `near the right edge: the side sits on it (u ${s.u})`);
  s = PL.snapMove(d(), [-19.2, -9.7], ext, 1);
  ok(s.u === -20 && s.v === -10, `the left and bottom edges: ${s.u}, ${s.v}`);
  s = PL.snapMove(d(), [10, 6], ext, 1);
  ok(s.u === 10 && s.v === 6 && s.hits.length === 0, 'far from everything: no snap');
  s = PL.snapMove(d({ angle: 90 }), [24.5, 0], ext, 1);   // turned a quarter: half extents swap (5, 10): edge at 25
  ok(near(s.u, 25) && near(PL.halfExtents(d({ angle: 90 }))[0], 5), `a turned decal snaps by its turned extent: ${s.u}`);
  const h45 = PL.halfExtents(d({ angle: 45 }));
  ok(near(h45[0], (10 + 5) * Math.SQRT1_2) && near(h45[1], h45[0]), 'half extents at 45 degrees');
  ok(PL.snapAngle(88).angle === 90 && PL.snapAngle(88).hit === 'right', '88 degrees: 90');
  ok(PL.snapAngle(-179).angle === 180 && PL.snapAngle(3).angle === 0, '-179: 180, 3: 0');
  ok(PL.snapAngle(40).hit === null && near(PL.snapAngle(40).angle, 40), '40 degrees: left alone');
}

console.log('== corner, ring');
{
  for (const angle of [0, 30, -75, 90]) {
    const x = d({ u: 3, v: -2, angle });
    const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const world = (q, sx, sy) => [q.u + sx * q.width / 2 * c - sy * q.height / 2 * s, q.v + sx * q.width / 2 * s + sy * q.height / 2 * c];
    const target = [12, 7];
    const r = PL.cornerSize(x, 1, 1, target);
    const n = { ...x, ...r };
    const fixed0 = world(x, -1, -1), fixed1 = world(n, -1, -1);
    ok(near(fixed0[0], fixed1[0], 1e-3) && near(fixed0[1], fixed1[1], 1e-3), `angle ${angle}: the opposite corner stays at (${fixed0.map((v) => v.toFixed(3))})`);
    // the dragged corner reaches the pointer when the pointer is in the quadrant (the corner is not turned back past the fixed one)
    const moved = world(n, 1, 1), local = [(target[0] - x.u) * c + (target[1] - x.v) * s, -(target[0] - x.u) * s + (target[1] - x.v) * c];
    if (local[0] > -x.width / 2 && local[1] > -x.height / 2) ok(near(moved[0], target[0], 1e-3) && near(moved[1], target[1], 1e-3), `angle ${angle}: the dragged corner is at the pointer`);
    const k = PL.cornerSize(x, 1, 1, target, true);
    ok(near(k.width / k.height, x.width / x.height, 1e-3), `angle ${angle}: Shift keeps the proportions (${k.width} x ${k.height})`);
  }
  ok(PL.cornerSize(d(), -1, -1, [999, 999]).width >= 0.01, 'never smaller than 0.01 mm');
  const x = d({ u: 2, v: 3, angle: 20 }), R = PL.ringRadius(x), kn = PL.knobAt(x, R);
  ok(near(PL.angleAt(x, kn), 20, 1e-9), 'the angle read back from the knob is the angle it sits at');
  ok(near(PL.angleAt(x, [2 + 5, 3]), -90, 1e-9) && near(PL.angleAt(x, [2, 3 + 5]), 0, 1e-9), 'a point to the right: -90; straight above: 0');
  ok(R > 0.5 * Math.hypot(20, 10), 'the ring lies outside the decal');
}

console.log('== a face in a build');
{
  // a 60 x 30 top face: its extent in the face's own frame
  const build = { faces: [{ name: 'f1.end', type: 'plane', n: [0, 1, 0], at: [0, 20, 0] }], mesh: { positions: new Float32Array([-30, 20, -15, 30, 20, -15, 30, 20, 15, -30, 20, 15]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), triFace: new Int32Array([0, 0]) } };
  const fr = DC.faceFrame(build, 0), e = PL.faceExtent(build, 0, fr);
  ok(fr && near(e.u[1] - e.u[0], 60, 1e-4) && near(e.v[1] - e.v[0], 30, 1e-4) || (near(e.u[1] - e.u[0], 30, 1e-4) && near(e.v[1] - e.v[0], 60, 1e-4)), `the face reaches ${(e.u[1] - e.u[0]).toFixed(2)} by ${(e.v[1] - e.v[0]).toFixed(2)} in its frame`);
  const uv = PL.frameUV(fr, [fr.o[0] + fr.u[0] * 4 + fr.v[0] * -7, fr.o[1] + fr.u[1] * 4 + fr.v[1] * -7, fr.o[2] + fr.u[2] * 4 + fr.v[2] * -7]);
  ok(near(uv[0], 4) && near(uv[1], -7), 'a world point comes back as its face coordinates');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

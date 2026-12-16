#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-spring.mjs — MW.677: the Printed spring (spring.js, spring-mesh.js) on the mesh kernel, in Node with manifold-3d: the four forms' outlines
 * (closed, not crossing themselves), sizes, one solid each, refusals in words, the print warnings, the rough stiffness against beam formulas, the file.
 *   node tools/partcraft-test/test-spring.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js'), Q = await import(DEV + 'spring.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const make = (props = {}) => { const part = P.newPart('S'); const f = P.addFeature(part, 'hardware', { kind: 'spring', ...props }); return { part, f }; };
const run = (b) => { const r = K.regenerate(b.part, M); return { r, x: r.results.get(b.f.id) }; };

/** Do two segments properly cross? */
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < -1e-18 && side(c, d, a) * side(c, d, b) < -1e-18;
function selfCrossings(p) {
  let n = 0;
  const box = p.map((a, i) => { const b = p[(i + 1) % p.length]; return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; });
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) {
    if (i === 0 && j === p.length - 1) continue;
    const A = box[i], B = box[j];
    if (A[1] < B[0] || B[1] < A[0] || A[3] < B[2] || B[3] < A[2]) continue;
    if (cross(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length])) n++;
  }
  return n;
}
const bbox = (r) => r.stats.bbox.max.map((v, i) => v - r.stats.bbox.min[i]);

// defaults
{
  const { f } = make();
  ok(f.spForm === 'spiral' && f.spTurns === 4 && f.spStrip === 1.2 && f.thick === 3 && f.op === 'new' && f.spGap === 1.5 && f.nozzle === 0.4, 'spiral defaults: 4 turns, 1.2 strip, 3 thick, new body');
  ok(H.HARDWARE_KINDS.includes('spring') && H.hardwareProblem(f) === null, 'the kind is known and its defaults are good');
}
// every form: closed outlines that do not cross themselves, one solid, no warning, the height, the sizes
const volumes = {};
for (const form of Q.SPRING_FORMS) {
  const b = make({ spForm: form }), shape = Q.springShape(b.f);
  const polys = shape.add.filter(Array.isArray);
  ok(polys.length > 0 && polys.every((p) => p.length >= 4 && selfCrossings(p) === 0), `${form}: ${polys.length} closed outline(s), none crosses itself`);
  const { r, x } = run(b);
  ok(x.status === 'ok' && !x.warning, `${form}: builds with no warning ${x.message || x.warning || ''}`);
  if (x.status !== 'ok') continue;
  ok(near(bbox(r)[1], 3, 1e-6), `${form}: ${bbox(r).map((v) => v.toFixed(2)).join(' x ')}, 3 high`);
  ok(r.stats.bodies === 1, `${form}: one piece (${r.stats.bodies})`);
  volumes[form] = r.stats.volume;
}
// spiral: more turns, a longer strip and more material; sizes respected
{
  const a = make({ spTurns: 4 }), c = make({ spTurns: 6 }), A = run(a), C = run(c);
  ok(C.r.stats.volume > A.r.stats.volume * 1.4, `6 turns ${C.r.stats.volume.toFixed(1)} > 4 turns ${A.r.stats.volume.toFixed(1)}`);
  const line = Q.spiralLine(a.f), end = line[line.length - 1], re = Math.hypot(...end);
  ok(near(re, 6 + 1.5 + 0.6 + 4 * 2.7, 1e-9), `the last turn ends at radius ${re}`);
  const len = Q.lineLength(Q.spiralLine(a.f, 360)), want = 2 * Math.PI * 4 * (Q.spiralStart(a.f) + re) / 2;
  ok(near(len, want, want * 0.001), `strip length ${len.toFixed(2)} ~ mean circle x turns ${want.toFixed(2)}`);
  const k = Q.springStiffness(a.f, 3600);
  ok(near(k.torque, 3600 * 3 * 1.2 ** 3 / 12 / len * Math.PI / 180, 1e-9), `spiral E I / L: ${k.torque.toFixed(4)} N mm per degree`);
  ok(Q.springStiffness(c.f, 3600).torque < k.torque, 'more turns are softer');
}
// serpentine and leaf: the envelope and the stiffness against plain formulas
{
  const s = make({ spForm: 'serpentine' }), S = run(s), L = Q.serpentineLength(s.f);
  ok(near(bbox(S.r)[0], L + 16, 1e-6) && near(bbox(S.r)[2], 20, 0.01), `serpentine ${bbox(S.r)[0]} long, ${bbox(S.r)[2]} across`);
  const s8 = { ...s.f, spBends: 8 };
  ok(Q.springStiffness(s8, 3600).rate < 0.6 * Q.springStiffness(s.f, 3600).rate, 'twice the bends, about half as stiff');
  const straight = { ...make({ spForm: 'leaf', spCamber: 0 }).f };
  ok(near(Q.springStiffness(straight, 3600).rate, 48 * 3600 * (3 * 1.2 ** 3 / 12) / 60 ** 3, 48 * 3600 * 0.432 / 60 ** 3 * 0.001), 'straight leaf: 48 E I / L^3');
  const Lf = run(make({ spForm: 'leaf' }));
  ok(near(bbox(Lf.r)[0], 70, 0.01) && near(bbox(Lf.r)[2], 13.6, 0.01), `leaf ${bbox(Lf.r)[0].toFixed(3)} x ${bbox(Lf.r)[2].toFixed(3)}: holes 60 apart plus the eyes, camber 8, half an eye and half the strip`);
  const c = make({ spForm: 'centering' }), C = run(c);
  ok(bbox(C.r)[0] <= 60 + 1e-6 && bbox(C.r)[0] > 59.9, 'centering ring 60 across');
  const flat = { ...c.f, spCurve: 0 }, La = 30 - 3 - 6;
  const want = 3 / 2 * (3600 * 3 * 1.2 / La + 12 * 3600 * (3 * 1.2 ** 3 / 12) / La ** 3);
  ok(near(Q.springStiffness(flat, 3600).rate, want, want * 1e-3), `straight arms: n/2 (E A / L + 12 E I / L^3) = ${want.toFixed(2)}`);
  ok(Q.springStiffness({ ...c.f, spArms: 6 }, 3600).rate > 1.99 * Q.springStiffness(c.f, 3600).rate, 'twice the arms, twice as stiff');
  ok(Q.springStiffness({ ...c.f, spCurve: 6 }, 3600).rate !== Q.springStiffness(c.f, 3600).rate && Number.isFinite(Q.springStiffness({ ...c.f, spCurve: 0 }, 3600).rate), 'straight arms still give a finite stiffness');
}
// many sizes: nothing crosses itself, one piece
{
  let bad = [];
  const sets = [{ spTurns: 1 }, { spTurns: 12, spGap: 0.4, spStrip: 0.8 }, { spTurns: 2.5, spHub: 20, spBore: 8 },
    { spForm: 'serpentine', spBends: 1 }, { spForm: 'serpentine', spBends: 7, spPitch: 3, spSpan: 30 }, { spForm: 'serpentine', spSpan: 9.2 },
    { spForm: 'leaf', spCamber: 30 }, { spForm: 'leaf', spLength: 120, spStrip: 3 }, { spForm: 'centering', spArms: 2 }, { spForm: 'centering', spArms: 8, spCurve: 3 }, { spForm: 'centering', spOuter: 90, spHub: 20, spCurve: 8 }];
  for (const s of sets) {
    const b = make(s), polys = Q.springShape(b.f).add.filter(Array.isArray), { x } = run(b);
    if (H.hardwareProblem(b.f) || x.status !== 'ok' || polys.some((p) => selfCrossings(p)) || K.regenerate(b.part, M).stats.bodies !== 1) bad.push(JSON.stringify(s) + ' ' + (x.message || ''));
  }
  ok(!bad.length, 'other sizes build as one piece: ' + bad.join('; '));
}
// refusals in words
for (const [props, key] of [[{ spGap: 0 }, 'spring_cross'], [{ spTurns: 0.5 }, 'spring_turns'], [{ spHub: 6, spBore: 5 }, 'spring_hub'], [{ spHole: 9 }, 'spring_hole'], [{ op: 'cut' }, 'spring_op'],
  [{ spForm: 'serpentine', spPitch: 1 }, 'spring_pitch'], [{ spForm: 'serpentine', spSpan: 6 }, 'spring_span'], [{ spForm: 'leaf', spCamber: 40 }, 'spring_camber'], [{ spForm: 'leaf', spLength: 9 }, 'spring_short'],
  [{ spForm: 'centering', spCurve: 30 }, 'spring_curve'], [{ spForm: 'centering', spArms: 12, spCurve: 2, spStrip: 4, spHub: 6, spBore: 0 }, 'spring_meet'], [{ spForm: 'centering', spOuter: 20 }, 'spring_ring']]) {
  const b = make(props), { x } = run(b);
  ok(x.status === 'error' && H.hardwareProblem(b.f)?.[0] === 'hardware.err.' + key && !/hardware\./.test(x.message), `${JSON.stringify(props)} refused: ${x.message}`);
}
// print warnings
{
  const thin = run(make({ spStrip: 0.5 }));
  ok(thin.x.status === 'ok' && /0\.5 mm wide/.test(thin.x.warning || '') && /0\.8 mm/.test(thin.x.warning), 'thin strip: ' + thin.x.warning);
  const tight = run(make({ spGap: 0.3 }));
  ok(/0\.3 mm/.test(tight.x.warning || '') && /fuse/.test(tight.x.warning), 'small gap: ' + tight.x.warning);
  ok(!run(make({ spStrip: 0.8, spGap: 0.4 })).x.warning, 'at the limits there is no warning');
}
// the material
{
  ok(Q.springModulus({}).E === 3600 && Q.springModulus({}).assumed, 'no material: PLA assumed');
  ok(Q.springModulus({ material: { name: 'ABS', density: 1.05 } }).E === 2300, 'a part of ABS');
  const u = Q.springModulus({ material: { name: 'Mystery', density: 1 } });
  ok(u.assumed && u.other === 'Mystery', 'an unknown material says so');
}
// the file: version, round trip, newer refused
{
  const b = make({ spForm: 'centering', spArms: 5, spCurve: 3, thick: 4 });
  const text = P.toJSON(b.part), j = JSON.parse(text);
  ok(j.version === P.fileVersion(b.part) && j.version >= 74 && j.version <= P.VERSION, `written as version ${j.version}`);
  const g = P.readPart(text).features[0];
  ok(g.kind === 'spring' && g.spForm === 'centering' && g.spArms === 5 && g.spCurve === 3 && g.thick === 4 && g.op === 'new', 'sizes kept');
  let said = ''; try { P.readPart({ ...j, version: P.VERSION + 1 }); } catch (e) { said = e.message; }
  ok(/newer/i.test(said), 'a newer file is refused: ' + said);
  for (const bad of [{ spForm: 'coil' }, { spArms: 99 }, { spStrip: 'x' }]) {
    const k = structuredClone(j); Object.assign(k.features[0], bad);
    let refused = false; try { P.readPart(k); } catch { refused = true; }
    ok(refused, 'damaged value refused: ' + JSON.stringify(bad));
  }
}
console.log(`test-spring: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

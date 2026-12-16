/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hole-shape.mjs — 0.15 MW.649: a Hole's Print shape (hole-shape.js) on the mesh kernel, in Node with manifold-3d: the outlines against hand
 * values, the automatic switch, which way the roof points, refusals in words, the file.
 *   node tools/partcraft-test/test-hole-shape.mjs [--verbose]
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
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), HS = await import(DEV + 'hole-shape.js'), S = await import(DEV + 'sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const volume = (mesh) => { const I = mesh.indices, p = mesh.positions; let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } return v; };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.abs(b);

// outlines: area of the faceted outline against the true-arc figure, and the top
for (const shape of ['teardrop', 'flatroof']) {
  const s = { shape, tip: 90, point: 90 }, o = HS.holeOutline(s, 20, 720);
  let a = 0; o.poly.forEach((p, i) => { const q = o.poly[(i + 1) % o.poly.length]; a += (p[0] * q[1] - q[0] * p[1]) / 2; });
  ok(a > 0 && near(a, HS.holeShapeArea(s, 20), 1e-4), `${shape} area ${a}`);
  const top = Math.max(...o.poly.map((p) => p[1]));
  ok(near(top, shape === 'teardrop' ? 10 * Math.SQRT2 : 10, 1e-9), `${shape} top ${top}`);
  if (shape === 'flatroof') ok(near(Math.abs(o.flats[2][0][0] - o.flats[2][1][0]), 20 * (Math.SQRT2 - 1), 1e-9), 'flat width 2 r (√2 − 1)');
}

/** A 60 × 40 × 10 (x, y, z) plate on the front plane with a hole through it along z (sideways: y is up), or along y (flat: top plane). */
function plate(hole, flat = false) {
  const part = P.newPart('H');
  const box = P.addFeature(part, 'shape', { kind: 'box', length: 60, width: 40, height: 40 });
  const sk = S.newSketch();
  S.addPoint(sk, 0, flat ? 0 : 20);
  const skf = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: flat ? 'top' : 'front' }, sketch: sk });
  const f = P.addFeature(part, 'hole', { sketch: skf.id, through: true, ...hole });
  return { part, box, f };
}
const run = (t) => { const r = K.regenerate(t.part, M); return { r, x: r.results.get(t.f.id) }; };
const solid = (() => { const t = plate({ d: 20 }); t.part.features.length = 1; return volume(K.regenerate(t.part, M).mesh); })();
const removed = (hole, flat) => { const t = plate(hole, flat); const q = run(t); return { t, ...q, v: q.x.status === 'ok' ? solid - volume(q.r.mesh) : null }; };

const round = removed({ d: 20 });
ok(round.x.status === 'ok' && round.v > 0, 'round hole: ' + (round.x.message || round.v));
const length = round.v / (Math.PI * 100);   // the drilled length, from the round hole
const tear = removed({ d: 20, printShape: 'auto' });
ok(tear.x.status === 'ok' && near(tear.v / round.v, HS.holeShapeArea({ shape: 'teardrop', tip: 90 }, 20) / (Math.PI * 100), 0.005), `auto, 20 mm: teardrop (${tear.x.message || tear.v / round.v}, length ${length})`);
const small = removed({ d: 10, printShape: 'auto' });
ok(small.x.status === 'ok' && near(small.v, round.v / 4, 0.005), 'auto, 10 mm: round');
const own = removed({ d: 10, printShape: 'auto', roundUpTo: 8 });
ok(own.v > small.v * 1.05, 'auto with round up to 8: the 10 mm hole is a teardrop');
const flat = removed({ d: 20, printShape: 'flatroof' });
ok(flat.x.status === 'ok' && flat.v > round.v && flat.v < tear.v, 'flat roof: more than round, less than teardrop');
ok(flat.r.faces.some((n) => n?.name?.startsWith(flat.t.f.id + '.roof:')), 'the roof faces have names');
const up = removed({ d: 20, printShape: 'teardrop', reverse: true }, true);
const upr = removed({ d: 20, reverse: true }, true);
ok(up.x.status === 'ok' && near(up.v, upr.v, 1e-9), 'a hole along the print direction stays round: ' + (up.x.message || up.v + ' / ' + upr.v + ' / ' + upr.x.message));
ok(HS.holeShapeAt({ printShape: 'teardrop' }, { x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, 20).point === 90, 'the roof points to +Y');

for (const [props, re, why] of [[{ kind: 'tapped', size: 'M8' }, /simple hole only/, 'tapped'], [{ kind: 'cbore', cboreD: 30, cboreDepth: 3 }, /simple hole only/, 'counterbore'],
  [{ kind: 'csink', csinkD: 30, csinkAngle: 90 }, /simple hole only/, 'countersink'], [{ taper: 3 }, /taper/, 'taper'], [{ far: 'cbore', farD: 30, farDepth: 2 }, /far side/, 'far side']]) {
  const q = removed({ d: 20, printShape: 'teardrop', ...props });
  ok(q.x.status === 'error' && re.test(q.x.message), `${why}: ${q.x.message}`);
}

const PP = await import(DEV + 'params-part.js');
own.t.part.params = { vars: [{ name: 'R', expr: '9' }], links: [{ target: own.t.f.id + '.roundUpTo', expr: 'R' }] }; PP.applyPartParams(own.t.part);
ok(own.t.f.roundUpTo === 9, 'a parameter drives Round up to');
delete own.t.part.params; own.t.f.roundUpTo = 8;
const txt = P.toJSON(own.t.part), back = P.readPart(txt), g = back.features.find((q) => q.type === 'hole');
ok(g.printShape === 'auto' && g.roundUpTo === 8 && P.fileVersion(own.t.part) === 57 && P.VERSION >= 57, 'save and reopen keeps it; version 57');
ok(P.fileVersion(round.t.part) < 57 && !('printShape' in round.t.f), 'a round hole writes nothing new');
for (const [k, v] of [['printShape', 'hex'], ['roofTip', 150], ['roundUpTo', -1]]) {
  const o = JSON.parse(txt); o.features.find((q) => q.type === 'hole')[k] = v; let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
  ok(err, `tampered ${k} refused: ${err}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

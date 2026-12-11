/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hardware-seatpad.mjs — 0.14 MW.525: the Seating pad kind of Printed hardware (seatpad.js, seatpad-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Defaults, refusals in words, a pad on a flat wall (volume against the hand value), on a curved wall (flat top at the set height, closed, one shell),
 * the wall found again after the wall moved, Cut, file round trip and version.
 *   node tools/partcraft-test/test-hardware-seatpad.mjs [--verbose]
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
const section = (t) => console.log('\n== ' + t);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js'), SP = await import(DEV + 'seatpad.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const vol = (mesh) => { const I = mesh.indices, p = mesh.positions; let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; return v; } return v; };
const volume = (mesh) => { const I = mesh.indices, p = mesh.positions; let v = 0; for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3; v += (p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])) / 6; } return v; };
/** Edges used by other than two triangles (0 for a closed manifold), by shared vertex index. */
const openEdges = (mesh) => { const m = new Map(), I = mesh.indices; for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; m.set(key, (m.get(key) || 0) + 1); } return [...m.values()].filter((c) => c !== 2).length; };
const box = (len, wid, hei) => { const part = P.newPart('S'); const b = P.addFeature(part, 'shape', { kind: 'box', length: len, width: wid, height: hei }); return { part, b }; };
const tube = (d) => { const part = P.newPart('T'); const b = P.addFeature(part, 'shape', { kind: 'tube', diameter: d, wall: 2, height: 60 }); return { part, b }; };
const bbox = (mesh) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < mesh.positions.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], mesh.positions[i + k]); hi[k] = Math.max(hi[k], mesh.positions[i + k]); } return { lo, hi }; };
const pad = (part, props) => P.addFeature(part, 'hardware', { kind: 'seatpad', ...props });
const run = (part, f) => { const r = build(part); return { r, x: r.results.get(f.id) }; };

section('Defaults, kind, fields');
{
  const part = P.newPart('D'); const f = pad(part, {});
  ok(H.HARDWARE_KINDS.includes('seatpad') && f.shape === 'round' && f.size === 12 && f.height === 3 && f.holeMode === 'none' && f.draft === 0 && f.fillet === 0 && f.facing === 'face' && f.op === 'add', 'defaults: round 12, height 3, no hole, no draft, no foot, square to the wall, Add');
  ok(H.hardwareFields('seatpad').join() === 'size,length,width,height,draft,fillet,hole,depth,sink,wall', 'fields listed');
  ok(!SP.seatpadShows({ ...f, shape: 'round' }, 'length') && SP.seatpadShows({ ...f, shape: 'rect' }, 'length') && !SP.seatpadShows({ ...f, op: 'cut' }, 'draft') && SP.seatpadShows({ ...f, op: 'cut' }, 'sink'), 'which fields show');
  const { part: p2, b } = box(60, 60, 20); const g = pad(p2, {}); const { x } = run(p2, g);
  ok(x.status === 'error' && /pick a point on a face/.test(x.message), 'no point: ' + x.message);
}

section('Refusals in words');
{
  const at = [30, 0, 0], dir = [1, 0, 0];
  const bad = (props, re, why) => { const { part } = box(60, 60, 20); const f = pad(part, { wallAt: [0, 40, 0], wallDir: [0, 1, 0], ...props }); const { x } = run(part, f); ok(x.status === 'error' && re.test(x.message), `${why}: ${x.message}`); };
  bad({ size: 0 }, /above zero/, 'size zero');
  bad({ draft: 45 }, /draft must be between 0 and 30/, 'draft too big');
  bad({ shape: 'rect', fillet: 1 }, /foot radius is for a round pad/, 'foot on a rectangle');
  bad({ holeMode: 'typed', hole: 11 }, /too wide/, 'hole wider than the pad');
  bad({ op: 'new' }, /Add \(a raised pad\) or a Cut/, 'New body');
  bad({ op: 'cut', sink: 0 }, /seat depth must be above zero/, 'seat depth zero');
  bad({ wallAt: [100, 40, 0] }, /no wall at the picked point/, 'no wall on the line');
  bad({ fillet: 4, height: 3 }, /foot radius does not fit/, 'foot taller than the pad');
  bad({ facing: 'plane', facePlane: 'right' }, /almost along the wall/, 'facing along the wall');
}

section('Pad on a flat wall: volume against the hand value');
{
  const { part } = box(60, 60, 20);
  const f = pad(part, { wallAt: [0, 40, 0], wallDir: [0, 1, 0], size: 12, height: 3 });   // the box's top is found by the line
  const r0 = build(part);
  const base = volume(build((() => { const q = box(60, 60, 20).part; return q; })()).mesh);
  const x = r0.results.get(f.id);
  ok(x.status === 'ok', 'builds: ' + (x.message || 'ok'));
  const hand = Math.PI * 36 * 3;
  ok(Math.abs(volume(r0.mesh) - base - hand) < 0.003 * hand, `added volume ${(volume(r0.mesh) - base).toFixed(3)} against hand ${hand.toFixed(3)} (the facets of a round pad lose a little)`);
  ok(openEdges(r0.mesh) === 0, 'closed solid, no open edges');
  ok(x.info?.seat && Math.abs(x.info.seat.high) < 1e-6 && Math.abs(x.info.seat.low) < 1e-6, 'wall under the pad is flat: low and high are both 0');
  const bb = bbox(r0.mesh), bb0 = bbox(build(box(60, 60, 20).part).mesh);
  ok(Math.abs((bb.hi[1] - bb0.hi[1]) - 3) < 1e-6 || Math.abs((bb.hi[2] - bb0.hi[2]) - 3) < 1e-6, 'the flat top stands 3 mm above the wall');
  // rectangle, drafted, with a hole
  const { part: p2 } = box(60, 60, 20);
  const g = pad(p2, { wallAt: [0, 40, 0], wallDir: [0, 1, 0], shape: 'rect', length: 16, width: 10, height: 4, draft: 10, holeMode: 'typed', hole: 3.2 });
  const y = run(p2, g);
  ok(y.x.status === 'ok' && openEdges(y.r.mesh) === 0, 'drafted rectangle with a hole builds closed: ' + (y.x.message || ''));
  const tg = Math.tan(10 * Math.PI / 180), A0 = 16 * 10, A1 = (16 + 8 * tg) * (10 + 8 * tg);
  const frustum = 4 / 3 * (A0 + A1 + Math.sqrt(A0 * A1)), holeV = Math.PI * 1.6 * 1.6 * 4, hand2 = frustum - holeV;   // the part above the wall: 4 mm
  const add = volume(y.r.mesh) - base;
  ok(Math.abs(add - hand2) < 0.005 * hand2, `a drafted pad with a hole adds ${add.toFixed(3)} mm3 (hand ${hand2.toFixed(3)})`);
  const z = run(p2, g); g.holeMode = 'none'; const z2 = run(p2, g);
  ok(volume(z2.r.mesh) > volume(z.r.mesh), 'a hole removes volume');
}

section('Pad on a curved wall (tube 80 across, wall 2, 60 high)');
const onTube = (d, props = {}) => {
  const { part } = tube(d); const r0 = build(part); const bb = bbox(r0.mesh);
  const ax = [0, 1, 2].find((k) => Math.abs(bb.hi[k] - bb.lo[k] - 60) < 1e-6);
  const c = [0, 1, 2].map((k) => (bb.hi[k] + bb.lo[k]) / 2), horiz = [0, 1, 2].filter((k) => k !== ax)[0];
  const at = [...c]; at[horiz] = bb.hi[horiz]; const dir = [0, 0, 0]; dir[horiz] = 1;
  const f = pad(part, { wallAt: at, wallDir: dir, size: 12, height: 3, holeMode: 'typed', hole: 3.2, ...props });
  return { part, f, ax, horiz, at, dir, base: volume(r0.mesh) };
};
{
  const t = onTube(80);
  const { r, x } = run(t.part, t.f);
  ok(x.status === 'ok', 'builds: ' + (x.message || 'ok'));
  ok(openEdges(r.mesh) === 0, 'closed solid on the curved wall, no open edges');
  const sag = 40 - Math.sqrt(40 * 40 - 6 * 6);
  ok(Math.abs(x.info.seat.high) < 0.02 && Math.abs(x.info.seat.low + sag) < 0.05, `the wall under the pad falls ${(-x.info.seat.low).toFixed(3)} mm from the centre to the edge (hand ${sag.toFixed(3)})`);
  const bb = bbox(r.mesh);
  ok(Math.abs(bb.hi[t.horiz] - (40 + 3)) < 0.02, `the flat top is 3 mm out: ${bb.hi[t.horiz].toFixed(3)} (hand 43)`);
  let flat = 0, tot = 0; for (let i = 0; i < r.mesh.positions.length; i += 3) { if (r.mesh.positions[i + t.horiz] > 42.9) { tot++; if (Math.abs(r.mesh.positions[i + t.horiz] - 43) < 1e-4) flat++; } }
  ok(tot > 0 && flat === tot, `all ${tot} vertices of the top lie in one plane (x = 43)`);
  const add = volume(r.mesh) - t.base;
  ok(add > 100 && add < Math.PI * 36 * (3 + sag + SP.SEAT_OVERLAP + 0.2), `the pad adds ${add.toFixed(2)} mm3 (less than its column of ${(Math.PI * 36 * (3 + sag + SP.SEAT_OVERLAP)).toFixed(1)})`);
  // the wall moves out: 100 across; the same stored point and line still carry the pad
  const t2 = onTube(80); const sk = t2.part.features[0]; sk.diameter = 100;
  const q = run(t2.part, t2.f);
  ok(q.x.status === 'ok' && Math.abs(bbox(q.r.mesh).hi[t2.horiz] - 53) < 0.02, `after 100 across the pad is still on the wall: top at ${bbox(q.r.mesh).hi[t2.horiz].toFixed(3)} (hand 53)`);
  ok(openEdges(q.r.mesh) === 0, 'still closed');
  // a foot radius and a draft
  const t3 = onTube(80, { fillet: 1.5, draft: 5 }); const w = run(t3.part, t3.f);
  ok(w.x.status === 'ok' && openEdges(w.r.mesh) === 0, 'foot radius 1.5 and draft 5 build closed: ' + (w.x.message || ''));
  // Cut: a flat seat 1 deep
  const t4 = onTube(80, { op: 'cut', sink: 1, holeMode: 'none' }); const c = run(t4.part, t4.f);
  ok(c.x.status === 'ok' && volume(c.r.mesh) < t4.base - 50 && openEdges(c.r.mesh) === 0, `Cut removes volume: ${(t4.base - volume(c.r.mesh)).toFixed(2)} mm3 and stays closed`);
  // over the top edge: half has no wall
  const t5 = onTube(80); const bb5 = bbox(build(t5.part).mesh); t5.f.wallAt = t5.at.slice(); t5.f.wallAt[t5.ax] = bb5.hi[t5.ax] - 1;
  const e = run(t5.part, t5.f);
  ok(e.x.status === 'error' && /not all over the wall/.test(e.x.message), 'over the top edge: ' + e.x.message);
  ok(!e.r.mesh || Math.abs(volume(e.r.mesh) - t5.base) < 1e-6, 'the part is unchanged');
  // too low for a concave sloped place: height under the highest wall point
  const t6 = onTube(80, { facing: 'axis', faceAxis: ['x', 'y', 'z'][t.horiz], size: 12, height: 0.05 });   // at 45° round the tube, the axis cuts the wall at a slant
  const oth = [0, 1, 2].filter((k) => k !== t6.ax && k !== t6.horiz)[0], c6 = t6.at.slice(), d6 = [0, 0, 0]; c6[t6.horiz] = t6.at[t6.horiz] - 40 + 40 * Math.SQRT1_2; c6[oth] = t6.at[oth] + 40 * Math.SQRT1_2; d6[t6.horiz] = Math.SQRT1_2; d6[oth] = Math.SQRT1_2;
  t6.f.wallAt = c6; t6.f.wallDir = d6; const lo = run(t6.part, t6.f);
  ok(lo.x.status === 'error' && /too low/.test(lo.x.message), 'a top below the rising wall: ' + lo.x.message);
  t6.f.height = 6; const hi6 = run(t6.part, t6.f);
  ok(hi6.x.status === 'ok' && openEdges(hi6.r.mesh) === 0, 'high enough, along an axis at a slant: builds closed: ' + (hi6.x.message || ''));
}

section('File, version, parameters');
{
  const SC = await import(DEV + 'script.js');
  const tt = onTube(80); const text = SC.partToScript(tt.part).text;
  ok(/seatpad/.test(text) && /wallAt/.test(text), 'to-script shows the feature, its kind and its point');
  const sb = SC.scriptToPart(text).part; const sg = sb.features.find((q) => q.kind === 'seatpad');
  ok(sg && sg.size === 12 && sg.holeMode === 'typed' && sg.wallAt.length === 3 && Math.abs(sg.wallAt[0] - tt.f.wallAt[0]) < 1e-9, 'the script reads back to the same pad');
  ok(run(sb, sg).x.status === 'ok', 'the part from the script builds the pad');
  const t = onTube(80); const txt = P.toJSON(t.part); const back = P.readPart(txt);
  const g = back.features.find((q) => q.kind === 'seatpad');
  ok(g && g.size === 12 && g.height === 3 && g.holeMode === 'typed' && g.hole === 3.2 && g.wallAt.length === 3 && g.facing === 'face', 'save and reopen keeps the fields and the point');
  ok(P.fileVersion(t.part) === 49 && P.VERSION >= 49, 'the file says version 49, so an older reader says newer');
  const o = JSON.parse(txt); const i = o.features.findIndex((q) => q.kind === 'seatpad');
  for (const [k, v] of [['shape', 'hex'], ['facing', 'up'], ['draft', 99], ['wallAt', [1, 2]], ['faceAxis', 'w'], ['sink', -1]]) {
    const o2 = JSON.parse(txt); o2.features[i][k] = v; let err = null; try { P.readPart(JSON.stringify(o2)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const r1 = run(back, g); ok(r1.x.status === 'ok', 'the reopened part builds');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-shapes.mjs — MW.17: the ready shapes (shape.js, shape-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Defaults, volumes against closed forms (with the percentage the facets leave), six named faces, a cylinder added on the box's top
 * face at a point, a sphere cut, a cone as the first body, a torus, edits and parameters, a fillet on a box edge surviving a size
 * change, suppress, save and open (version 8), tampered files, the Exact Solids rule, and the Tube profiles (0.15 MW.667).
 *   node tools/partcraft-test/test-shapes.mjs [--verbose]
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
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const pct = (a, b) => (100 * (a - b) / b);
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), SH = await import(DEV + 'shape.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const cylTrue = (d, h) => Math.PI * (d / 2) ** 2 * h;

section('Defaults and names');
{
  const part = P.newPart('S');
  const b = shape(part, 'box'), c = shape(part, 'cylinder'), k = shape(part, 'cone'), s = shape(part, 'sphere'), t = shape(part, 'torus');
  ok(b.length === 40 && b.width === 30 && b.height === 20 && b.centred === true && b.op === 'add', 'a new Box is 40 x 30 x 20, centred, Add');
  ok(c.diameter === 20 && c.height === 30 && !('length' in c), 'a new Cylinder is d20 h30');
  ok(k.diameter === 20 && k.diameter2 === 10 && k.height === 15, 'a new Cone is 20 to 10, h15');
  ok(s.diameter === 10 && t.diameter === 30 && t.diameter2 === 6, 'Sphere d10, Torus 30 / 6');
  ok([b, c, k, s, t].map((f) => f.name).join() === 'Box1,Cylinder1,Cone1,Sphere1,Torus1', 'names: ' + [b, c, k, s, t].map((f) => f.name).join());
  ok(JSON.stringify(b.plane) === '{"kind":"base","name":"top"}', 'placed on the top plane by default');
}

section('Box on the top plane, no sketch');
let boxPart, box;
{
  boxPart = P.newPart('Box'); box = shape(boxPart, 'box');
  const r = build(boxPart);
  ok(okAll(r) && r.stats.volume === 24000, `Box 40 x 30 x 20: volume ${r.stats.volume} = 24000 exactly`);
  ok(closed(r.mesh), 'closed mesh');
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(r.stats.faces === 6 && ['start', 'end', 'side:x0', 'side:x1', 'side:y0', 'side:y1'].every((n) => names.has(`${box.id}.${n}`)), `6 named faces: ${[...names].join(' ')}`);
  const bb = (() => { const P3 = r.mesh.positions; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P3.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P3[i + k]); hi[k] = Math.max(hi[k], P3[i + k]); } return { lo, hi }; })();
  ok(near(bb.lo[1], 0, 1e-6) && near(bb.hi[1], 20, 1e-6) && near(bb.hi[0], 20, 1e-6) && near(bb.lo[0], -20, 1e-6), `rises 20 from the top plane, centred: x ${bb.lo[0]}..${bb.hi[0]}, y ${bb.lo[1]}..${bb.hi[1]}`);
  const corner = P.newPart('C'); shape(corner, 'box', { centred: false, at: [5, 5], angle: 90 });
  const rc = build(corner); ok(okAll(rc) && rc.stats.volume === 24000, 'a corner-placed, turned box has the same volume');
}

section('Cylinder on the box top face, at a point, Add');
{
  const top = { kind: 'face', feature: box.id, face: 'end' };
  const cyl = shape(boxPart, 'cylinder', { plane: top, at: [3, -4] });
  const r = build(boxPart);
  const want = 24000 + cylTrue(20, 30);
  ok(okAll(r) && closed(r.mesh), 'the cylinder builds on the box face; closed');
  ok(near(r.stats.volume, want, want * 0.002), `volume ${r.stats.volume.toFixed(2)} vs 24000 + pi*100*30 = ${want.toFixed(2)}: ${pct(r.stats.volume, want).toFixed(3)} % (64 facets)`);
  const names = new Set((r.faces || []).map((f) => f.name));
  ok(names.has(`${cyl.id}.side`) && names.has(`${cyl.id}.end`) && names.has(`${box.id}.end`), 'faces of both stay named: ' + [...names].join(' '));
  // a fillet-free check of references: a second shape on the cylinder's end face
  const cap = shape(boxPart, 'sphere', { plane: { kind: 'face', feature: cyl.id, face: 'end' }, op: 'add' });
  ok(okAll(build(boxPart)), 'a shape can sit on the end face of another shape');
  P.deleteFeature?.(boxPart, cap.id);
  boxPart.features = boxPart.features.filter((f) => f.id !== cap.id);
  // deps: the cylinder depends on the box
  ok(P.dependsOn(cyl).includes(box.id), 'dependsOn names the box the face belongs to');
}

section('Sphere as Cut, Cone as New body, Torus');
{
  const part = P.newPart('Cut'); const b = shape(part, 'box');
  const s = shape(part, 'sphere', { op: 'cut', diameter: 10, plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r = build(part); const half = 4 / 3 * Math.PI * 125 / 2;
  ok(okAll(r) && closed(r.mesh), 'sphere cut builds, closed');
  ok(near(r.stats.volume, 24000 - half, 80), `volume ${r.stats.volume.toFixed(2)}: the top face dents by a hemisphere (${half.toFixed(2)})`);
  const cutBox = shape(P.newPart('x'), 'box');
  const p2 = P.newPart('New'); const k = shape(p2, 'cone', { op: 'new' });
  const r2 = build(p2); const cv = SH.shapeVolume(k);
  ok(okAll(r2) && closed(r2.mesh) && near(r2.stats.volume, cv, cv * 0.003), `Cone 20 to 10 h15 as the first (new) body: ${r2.stats.volume.toFixed(2)} vs ${cv.toFixed(2)} = ${pct(r2.stats.volume, cv).toFixed(3)} %`);
  const p3 = P.newPart('New2'); shape(p3, 'box'); const k2 = shape(p3, 'cone', { op: 'new', at: [100, 0] });
  const r3 = build(p3); ok(r3.results.get(k2.id).status === 'error' && /exact kernel/.test(r3.results.get(k2.id).message), 'New body next to a body on the mesh kernel says it needs Exact Solids: ' + r3.results.get(k2.id).message);
  const p4 = P.newPart('Tor'); const t = shape(p4, 'torus');
  const r4 = build(p4); const tv = SH.shapeVolume(t);
  ok(okAll(r4) && closed(r4.mesh) && near(r4.stats.volume, tv, tv * 0.01), `Torus 30 / 6: ${r4.stats.volume.toFixed(2)} vs 2 pi^2 R r^2 = ${tv.toFixed(2)}: ${pct(r4.stats.volume, tv).toFixed(3)} %`);
  const p5 = P.newPart('Sph'); const s5 = shape(p5, 'sphere'); const r5 = build(p5), sv = SH.shapeVolume(s5);
  ok(okAll(r5) && closed(r5.mesh) && near(r5.stats.volume, sv, sv * 0.01), `Sphere d10: ${r5.stats.volume.toFixed(2)} vs ${sv.toFixed(2)}: ${pct(r5.stats.volume, sv).toFixed(3)} %`);
  const p6 = P.newPart('Cut2'); shape(p6, 'box'); shape(p6, 'cylinder', { op: 'intersect', diameter: 10, height: 100, reverse: false });
  const r6 = build(p6); ok(okAll(r6) && r6.stats.volume > 0 && r6.stats.volume < 24000, 'Intersect keeps the overlap: ' + r6.stats.volume.toFixed(1));
  const p7 = P.newPart('Cut3'); const b7 = shape(p7, 'box'); shape(p7, 'cylinder', { op: 'cut', plane: { kind: 'face', feature: b7.id, face: 'end' }, diameter: 10, height: 5 });
  const r7 = build(p7), cut7 = cylTrue(10, 5);
  ok(okAll(r7) && near(r7.stats.volume, 24000 - cut7, cut7 * 0.003), `a Cut goes into the part: ${r7.stats.volume.toFixed(2)} vs ${(24000 - cut7).toFixed(2)}`);
}

section('Edits, parameters, fillet survives');
{
  const part = P.newPart('E'); const b = shape(part, 'box');
  let r = build(part);
  const ed = r.edges.find((e) => e.faces.includes(`${b.id}.end`) && e.faces.includes(`${b.id}.side:x1`));
  ok(!!ed, 'the edge between the top and the x1 side is listed');
  const fl = P.addFeature(part, 'fillet', { edges: [{ faces: [...ed.faces], at: ed.at }], r: 2 });
  r = build(part);
  const v0 = 24000 - (4 - Math.PI) * 30;
  ok(r.results.get(fl.id).status === 'ok' && near(r.stats.volume, v0, 2), `fillet r2 on a box edge: ${r.stats.volume.toFixed(2)} vs ${v0.toFixed(2)}`);
  b.height = 25; r = build(part);
  ok(r.results.get(fl.id).status === 'ok' && near(r.stats.volume, 30000 - (4 - Math.PI) * 30, 2), `the fillet survives height 25: ${r.stats.volume.toFixed(2)}`);
  b.height = 20; b.length = 50; r = build(part);
  ok(r.results.get(fl.id).status === 'ok', 'the fillet survives length 50 (' + r.stats.volume.toFixed(2) + ')');
  b.length = 40;
  part.features = part.features.filter((f) => f.id !== fl.id);
  b.height = 25; r = build(part); ok(r.stats.volume === 30000, 'height 25: volume 30000');
  b.height = 25; r = build(part); ok(r.stats.volume === 30000, 'height 25: volume 30000');
  b.length = 50; r = build(part); ok(r.stats.volume === 37500, 'length 50: 37500');
  b.width = 0; r = build(part); ok(r.results.get(b.id).status === 'error', 'width 0 is refused in words: ' + r.results.get(b.id).message);
  b.width = 30; b.length = 40; b.height = 20;
  const PP = await import(DEV + 'params-part.js');
  part.params = { vars: [{ name: 'h', expr: '35' }], links: [{ target: `${b.id}.height`, expr: 'h' }] };
  const ap = PP.applyPartParams(part);
  ok(ap.ok !== false && b.height === 35 && build(part).stats.volume === 42000, `a parameter drives the height: ${b.height}, volume ${build(part).stats.volume}`);
  ok(!!PP.PARAM_FIELDS.shape.length && !!PP.PARAM_FIELDS.shape.diameter, 'the sizes take parameters and equations (registered fields)');
  ok(PP.PARAM_FIELDS.shape.length.when(b) === true && PP.PARAM_FIELDS.shape.diameter.when(b) === false, 'a box shows length, not diameter');
}

section('Suppress, undo order, save and open (version 8)');
{
  const part = P.newPart('F'); const b = shape(part, 'box'); const c = shape(part, 'cylinder', { plane: { kind: 'face', feature: b.id, face: 'end' } });
  c.suppressed = true; let r = build(part); ok(r.stats.volume === 24000 && r.results.get(c.id).status === 'suppressed', 'suppressed: the cylinder is out');
  c.suppressed = false;
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a shape makes the file version 8');
  const back = P.readPart(JSON.stringify(j));
  const r2 = build(back); ok(okAll(r2) && near(r2.stats.volume, build(part).stats.volume, 1e-6), 'reopened: same volume');
  ok(back.features[1].plane.feature === b.id && back.features[1].kind === 'cylinder', 'the face reference and kind survive');
  for (const [what, edit] of [['kind', (f) => { f.kind = 'blob'; }], ['size', (f) => { f.height = -1; }], ['at', (f) => { f.at = [1]; }], ['plane', (f) => { f.plane = { kind: 'face', feature: 'f99', face: 'end' }; }], ['op', (f) => { f.op = 'melt'; }]]) {
    const bad = JSON.parse(JSON.stringify(j)); edit(bad.features[1]);
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }
}

section('MW.166: Tube, Pyramid, Wedge, Ellipsoid');
{
  const part = P.newPart('N');
  const made = ['tube', 'pyramid', 'wedge', 'ellipsoid'].map((k) => shape(part, k));
  ok(made.map((f) => f.name).join() === 'Tube1,Pyramid1,Wedge1,Ellipsoid1', 'names: ' + made.map((f) => f.name).join());
  // closed forms written out, not through shapeVolume
  const vol = {
    tube: (f) => Math.PI * ((f.diameter / 2) ** 2 - (f.diameter / 2 - f.wall) ** 2) * f.height,
    pyramid: (f) => { const A = f.base === 'rect' ? f.length * f.width : f.sides / 2 * (f.diameter / 2) ** 2 * Math.sin(2 * Math.PI / f.sides); const top = A * f.top ** 2; return f.height / 3 * (A + top + Math.sqrt(A * top)); },
    wedge: (f) => f.height / 6 * (f.length * f.width + 4 * ((f.length + f.topLength) / 2) * ((f.width + f.topWidth) / 2) + f.topLength * f.topWidth),
    ellipsoid: (f) => Math.PI / 6 * f.diameter * f.diameter2 * f.height,
  };
  ok(near(SH.shapeVolume(made[0]), 3392.9, 0.05), 'tube 20 / wall 2 / h30: ' + SH.shapeVolume(made[0]).toFixed(1) + ' mm3 = 3392.9');
  ok(near(SH.shapeVolume(made[3]), 4188.8, 0.05), 'ellipsoid 40 x 20 x 10: ' + SH.shapeVolume(made[3]).toFixed(1) + ' mm3 = 4188.8');
  const cases = {
    tube: [{}, { diameter: 100, wall: 0.1, height: 3 }, { diameter: 0.8, wall: 0.3, height: 500 }],
    pyramid: [{}, { sides: 3, diameter: 12, height: 80, top: 0.5 }, { base: 'rect', length: 200, width: 0.5, height: 7, top: 0.25 }, { sides: 12, top: 0 }],
    wedge: [{}, { topLength: 0 }, { length: 200, width: 3, height: 1, topLength: 200, topWidth: 0 }, { topLength: 40, topWidth: 30 }],
    ellipsoid: [{}, { diameter: 2, diameter2: 80, height: 6 }, { diameter: 10, diameter2: 10, height: 10 }],
  };
  for (const [kind, list] of Object.entries(cases)) for (const props of list) {
    const p = P.newPart(kind); const f = shape(p, kind, props); const r = build(p);
    const want = vol[kind](f), round = kind === 'tube' || kind === 'ellipsoid';
    ok(okAll(r) && closed(r.mesh), `${kind} ${JSON.stringify(props)}: builds, closed mesh ${okAll(r) ? '' : r.results.get(f.id).message}`);
    ok(near(SH.shapeVolume(f), want, 1e-9 * want), `  exact volume ${SH.shapeVolume(f)} = ${want}`);
    ok(round ? r.stats.volume < want && near(r.stats.volume, want, want * 0.012) : near(r.stats.volume, want, want * 1e-5), `  built ${r.stats.volume.toFixed(4)} (${pct(r.stats.volume, want).toFixed(4)} %)`);
    const names = r.faces.map((x) => x.name);
    ok(names.every((n) => n && n.startsWith(f.id + '.')) && new Set(names).size === names.length, '  every face named once: ' + names.map((n) => n.split('.')[1]).join(' '));
  }
  const faces = (kind, props) => { const p = P.newPart('x'); shape(p, kind, props); return build(p).faces.length; };
  ok(faces('tube') === 4 && faces('pyramid') === 5 && faces('pyramid', { top: 0.5 }) === 6 && faces('wedge') === 6 && faces('wedge', { topLength: 0 }) === 5, 'face counts: tube 4, pyramid 5, frustum 6, wedge 6, ridge 5');
  const coarse = P.newPart('c'); const e = shape(coarse, 'ellipsoid'); const v64 = build(coarse).stats.volume; coarse.resolution = 256; const v256 = build(coarse).stats.volume;
  ok(v64 < v256 && v256 < SH.shapeVolume(e), `finer Curves moves the ellipsoid closer: ${v64.toFixed(1)} → ${v256.toFixed(1)} (exact ${SH.shapeVolume(e).toFixed(1)})`);

  // placed on a face, cut, later features hold
  const p1 = P.newPart('On'); const b = shape(p1, 'box');
  const w = shape(p1, 'wedge', { plane: { kind: 'face', feature: b.id, face: 'end' }, at: [2, 3], length: 10, width: 8, height: 6, topLength: 0, topWidth: 8 });
  let r = build(p1);
  ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, 24000 + 240, 1e-3), 'a ridge wedge on the box top: ' + r.stats.volume);
  const pc1 = P.newPart('Cut'); const b1 = shape(pc1, 'box');
  const tu = shape(pc1, 'tube', { plane: { kind: 'face', feature: b1.id, face: 'end' }, op: 'cut', height: 5 });
  r = build(pc1); const ring = Math.PI * 36 * 5;
  ok(okAll(r) && closed(r.mesh) && near(24000 - r.stats.volume, ring, ring * 0.003), `tube cut 5 into a box: removed ${(24000 - r.stats.volume).toFixed(2)} vs ${ring.toFixed(2)}`);
  const ed = r.edges.find((x) => x.faces.includes(`${b1.id}.end`) && x.faces.includes(`${b1.id}.side:x1`));
  const fl = P.addFeature(pc1, 'fillet', { edges: [{ faces: [...ed.faces], at: ed.at }], r: 2 });
  tu.diameter = 16; r = build(pc1); ok(okAll(r) && r.results.get(fl.id).status === 'ok', 'the fillet holds when the tube changes');
  for (const [kind, face, entity, size] of [['pyramid', 'side', 's0', { top: 0.5 }], ['wedge', 'side', 'x1', {}], ['tube', 'end', undefined, {}], ['pyramid', 'end', undefined, { top: 0.4, base: 'rect' }]]) {
    const p = P.newPart('r'); const f = shape(p, kind, size);
    const top = shape(p, 'sphere', { diameter: 3, plane: { kind: 'face', feature: f.id, face, ...(entity ? { entity } : {}) } });
    const first = build(p); f.height += 7; const second = build(p);
    ok(okAll(first) && okAll(second) && P.readPart(P.toJSON(p)).features[1].plane.face === face, `a shape sits on ${kind} ${face}${entity ? ':' + entity : ''}, holds after a size change and reopens`);
  }

  // wrong sizes are refused in words
  for (const [kind, props, re] of [['tube', { wall: 15 }, /wall/i], ['tube', { wall: 10 }, /wall/i], ['pyramid', { sides: 13 }, /sides/i], ['pyramid', { sides: 4.5 }, /sides/i], ['pyramid', { top: 1 }, /top/i],
    ['wedge', { topLength: 41 }, /top/i], ['wedge', { topLength: 0, topWidth: 0 }, /pyramid/i], ['ellipsoid', { diameter2: 0 }, /zero/i]]) {
    const p = P.newPart('bad'); const f = shape(p, kind, props); const res = build(p).results.get(f.id);
    ok(res.status === 'error' && re.test(res.message), `${kind} ${JSON.stringify(props)} refused: ${res.message}`);
    ok(SH.shapeProblem(f) !== null && (() => { try { P.readPart(P.toJSON(p)); return true; } catch { return false; } })(), '  the part still saves and reopens');
  }

  // files
  const all = P.newPart('File');
  shape(all, 'tube'); shape(all, 'pyramid', { base: 'rect', top: 0.5, at: [60, 0] }); shape(all, 'wedge', { at: [-60, 0] }); shape(all, 'ellipsoid', { at: [0, 60] });
  const text = P.toJSON(all), back = P.readPart(text);
  ok(JSON.parse(text).version === 17 && P.VERSION >= 17, 'a part with a new kind says file version 17');
  ok(P.toJSON(back) === text, 'round trip: the same text');
  const old = P.newPart('Old'); for (const k of ['box', 'cylinder', 'cone', 'sphere', 'torus']) shape(old, k);
  const ot = P.toJSON(old);
  ok(JSON.parse(ot).version === 8 && !/"(wall|sides|top|topLength|topWidth|base)":/.test(ot) && P.toJSON(P.readPart(ot)) === ot, 'a part without them saves as before: version 8, no new keys');
  for (const [what, i, edit] of [['base', 1, (f) => { f.base = 'oval'; }], ['wall', 0, (f) => { delete f.wall; }], ['top', 1, (f) => { f.top = -1; }], ['topWidth', 2, (f) => { f.topWidth = 'a'; }]]) {
    const j = JSON.parse(text); edit(j.features[i]); let msg = ''; try { P.readPart(JSON.stringify(j)); } catch (err) { msg = err.message; }
    ok(msg.length > 0, `a bad ${what} is refused when opening ("${msg}")`);
  }

  // parameters
  const PP = await import(DEV + 'params-part.js');
  const pp = P.newPart('P'); const t1 = shape(pp, 'tube'), py = shape(pp, 'pyramid', { at: [60, 0] });
  pp.params = { vars: [{ name: 'w', expr: '3' }, { name: 'n', expr: '6' }], links: [{ target: `${t1.id}.wall`, expr: 'w' }, { target: `${py.id}.sides`, expr: 'n' }] };
  PP.applyPartParams(pp);
  ok(t1.wall === 3 && py.sides === 6 && okAll(build(pp)), `equations drive the wall and the number of sides (${t1.wall}, ${py.sides})`);
  const F = PP.PARAM_FIELDS.shape;
  ok(F.sides.when(py) && F.diameter.when(py) && !F.length.when(py) && F.wall.when(t1) && !F.wall.when(py), 'each kind lists its own sizes');

  // the handle and STEP
  const HM = await import(DEV + 'handle-math.js');
  const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], n: [0, 1, 0] };
  const hd = HM.shapeHandle(shape(P.newPart('h'), 'ellipsoid'), frame);
  ok(hd && hd.scale === 2 && near(HM.handleTip(hd)[1], 5, 1e-12), 'the ellipsoid arrow stands at half its height');
  const SX = await import(DEV + 'step-exact.js');
  for (const kind of ['tube', 'pyramid', 'wedge', 'ellipsoid']) {
    const p = P.newPart('s'); shape(p, kind); const rr = build(p);
    const out = SX.stepExact(rr, kind, {});
    const c = out.counts;
    ok(kind === 'ellipsoid' ? c.faceted > 0 : c.faceted === 0 && c.exact === c.faces, `STEP ${kind}: ${c.faces} faces, ${c.exact} exact, ${c.faceted} faceted, ${c.cylinder} cylinder`);
  }
}

section('MW.268: the marks of a face');
{
  const PM = await import(DEV + 'shape-marks.js');
  const marksOf = (r, name) => r.faces.map((f, i) => [f, i]).filter(([f]) => f.name === name).map(([, i]) => PM.faceMarks(PM.faceRecordAt(r, i)));
  const count = (m, kind) => m.filter((x) => x.kind === kind).length;
  const has = (m, kind, p) => m.some((x) => x.kind === kind && Math.hypot(x.p[0] - p[0], x.p[1] - p[1], x.p[2] - p[2]) < 1e-5);
  const tally = (m) => ['corner', 'circle', 'mid', 'arcmid', 'face'].map((k) => k + ' ' + count(m, k)).join(', ');
  // a rectangle: the box's top (top plane: y up)
  let part = P.newPart('m'); let b = shape(part, 'box'); let r = build(part);
  let [m] = marksOf(r, b.id + '.end');
  ok(m.length === 9 && count(m, 'corner') === 4 && count(m, 'mid') === 4 && has(m, 'face', [0, 20, 0]), 'rectangle: ' + tally(m));
  ok(has(m, 'corner', [-20, 20, -15]) && has(m, 'corner', [20, 20, 15]) && has(m, 'mid', [0, 20, 15]) && has(m, 'mid', [20, 20, 0]), 'rectangle: corners and edge middles where they should be');
  // a round hole off the middle
  shape(part, 'cylinder', { op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' }, at: [5, 3], diameter: 8, height: 10 }); r = build(part);
  [m] = marksOf(r, b.id + '.end');
  const hole = r.faces.find((f) => f.type === 'cylinder').axis.o;
  ok(okAll(r) && m.length === 10 && count(m, 'circle') === 1 && has(m, 'circle', [hole[0], 20, hole[2]]) && count(m, 'corner') === 4, 'face with a hole: a mark at the hole center: ' + tally(m));
  // the disc on a cylinder: its circle center and its own center are one mark
  part = P.newPart('d'); const c = shape(part, 'cylinder'); r = build(part);
  [m] = marksOf(r, c.id + '.end');
  ok(m.length === 1 && has(m, 'circle', [0, 30, 0]), 'a round face: one mark at its center: ' + tally(m));
  // an L: a corner notched out of the box
  part = P.newPart('L'); b = shape(part, 'box');
  shape(part, 'box', { op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' }, at: [0, 0], centred: false, length: 30, width: 30, height: 40 }); r = build(part);
  [m] = marksOf(r, b.id + '.end');
  ok(okAll(r) && m.length === 13 && count(m, 'corner') === 6 && count(m, 'mid') === 6 && count(m, 'face') === 1, 'L shape: ' + tally(m));
  // a slot across the top: two faces of one name keep their own marks
  part = P.newPart('2'); b = shape(part, 'box');
  shape(part, 'box', { op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' }, at: [0, 0], length: 6, width: 60, height: 5 }); r = build(part);
  const two = marksOf(r, b.id + '.end');
  ok(two.length === 2 && two.every((x) => x.length === 9), 'a slot splits the top in two, each with its own nine marks: ' + two.map((x) => x.length).join(' + '));
  // records given by hand: a side cut in two is one side; an arc gives ends, middle and center
  const line = (a, z) => ({ type: 'line', a, b: z, at: a.map((v, i) => (v + z[i]) / 2) });
  m = PM.faceMarks({ edges: [line([0, 0, 0], [4, 0, 0]), line([4, 0, 0], [10, 0, 0])] });
  ok(m.length === 3 && has(m, 'mid', [5, 0, 0]) && !has(m, 'corner', [4, 0, 0]), 'two collinear pieces of a side are one side');
  const q = Math.SQRT1_2;
  m = PM.faceMarks({ edges: [{ type: 'circle', a: [2, 0, 0], b: [0, 2, 0], at: [2 * q, 2 * q, 0], circ: { c: [0, 0, 0], r: 2 } }] });
  ok(m.length === 4 && count(m, 'corner') === 2 && has(m, 'arcmid', [2 * q, 2 * q, 0]) && has(m, 'circle', [0, 0, 0]), 'an arc: ' + tally(m));
  // reach, in screen units
  const flat = (p) => [p[0] * 10, p[1] * 10];
  const set = [{ p: [0, 0, 0], kind: 'corner' }, { p: [3, 0, 0], kind: 'mid' }];
  ok(PM.nearestMark(set, [8, 6], 12, flat) === set[0] && PM.nearestMark(set, [25, 0], 12, flat) === set[1], 'nearestMark takes the nearest in reach');
  ok(PM.nearestMark(set, [15, 0], 12, flat) === null && PM.nearestMark(set, [12, 0], 12, flat) === set[0] && PM.nearestMark([], [0, 0], 12, flat) === null, 'nearestMark: nothing beyond reach');
  // the waiting outline: every kind has one, as high as the shape
  const tall = { box: [0, 20], cylinder: [0, 30], cone: [0, 15], sphere: [-5, 5], torus: [-3, 3], tube: [0, 30], pyramid: [0, 25], wedge: [0, 20], ellipsoid: [-5, 5], dome: [0, 20] };
  for (const kind of SH.SHAPE_KINDS) {
    const w = PM.shapeOutline(SH.SHAPE_DEFAULTS.shape(kind)).flat().map((p) => p[2]);
    ok(w.length > 8 && near(Math.min(...w), tall[kind][0], 1e-9) && near(Math.max(...w), tall[kind][1], 1e-9), `outline of the ${kind}: ${Math.min(...w)} to ${Math.max(...w)}`);
  }
}

section('MW.458: a box as a frame, shapes cut to an angle, a hollow torus');
{
  const one = (kind, props) => { const part = P.newPart('W'); const f = shape(part, kind, props); const r = build(part); return { part, f, r, v: r.stats.volume }; };
  const rel = (a, b) => Math.abs(a - b) / b;
  // a ray along a mesh axis (the shape's Z is the mesh's y: the top plane is y up) a little off the middle of the other two: does it meet no triangle?
  const through = (mesh, axis) => { const P3 = mesh.positions; const [a, b] = [0, 1, 2].filter((k) => k !== axis); let hit = false;
    const mid = (k) => { let lo = 1e9, hi = -1e9; for (let i = k; i < P3.length; i += 3) { lo = Math.min(lo, P3[i]); hi = Math.max(hi, P3[i]); } return (lo + hi) / 2 + 0.37; }; const ma = mid(a), mb = mid(b);
    for (let i = 0; i < mesh.indices.length; i += 3) { const tri = [0, 1, 2].map((k) => { const x = mesh.indices[i + k] * 3; return [P3[x], P3[x + 1], P3[x + 2]]; });
      const sg = (p, q, x, y) => (x - q[a]) * (p[b] - q[b]) - (p[a] - q[a]) * (y - q[b]);
      const d1 = sg(tri[0], tri[1], ma, mb), d2 = sg(tri[1], tri[2], ma, mb), d3 = sg(tri[2], tri[0], ma, mb);
      if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) hit = true; }
    return !hit; };
  // the frame: twelve bars of 4 on 60 x 40 x 30 (counted by hand: 3840 + 2048 + 1408)
  let o = one('box', { length: 60, width: 40, height: 30, frame: true, bar: 4 });
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, 7296, 1e-6), `frame 60 x 40 x 30, bar 4: volume ${o.v} = 7296 (12 bars)`);
  ok(near(SH.shapeVolume(o.f), 7296, 1e-6), 'shapeVolume of the frame = 7296');
  ok([0, 1, 2].every((ax) => through(o.r.mesh, ax)), 'the frame is open to a ray along X, Y and Z ');
  // Z opening off: plates 60 x 40 x 4 top and bottom; the middle layer 22 high is an X and Y open frame
  o = one('box', { length: 60, width: 40, height: 30, frame: true, bar: 4, openZ: false });
  const X = 60 * 32 * 22, Y = 52 * 40 * 22, Cc = 52 * 32 * 22, want = 2 * 60 * 40 * 4 + (60 * 40 * 22 - (X + Y - Cc));
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, want, 1e-6), `Z opening off, plates stay: ${o.v} = ${want}`);
  ok(!through(o.r.mesh, 1) && through(o.r.mesh, 0) && through(o.r.mesh, 2), 'Z closed: no view along Z, still through along X and Y');
  o = one('box', { length: 60, width: 40, height: 30, frame: true, bar: 4, openX: false, openY: false, openZ: false });
  ok(near(o.v, 72000, 1e-6), 'all three openings off: the solid box');
  o = one('box', { length: 60, width: 40, height: 30, frame: true, bar: 4, radius: 8 });
  ok(okAll(o.r) && closed(o.r.mesh) && rel(o.v, SH.shapeVolume(o.f)) < 0.004 && o.v < 7296, `frame with radius 8: ${o.v.toFixed(1)} vs ${SH.shapeVolume(o.f).toFixed(1)} (${pct(o.v, SH.shapeVolume(o.f)).toFixed(3)} %)`);
  o = one('box', { length: 60, width: 40, height: 30, radius: 8 });
  const rv = (60 * 40 - (4 - Math.PI) * 64) * 30;
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, rv, rv * 0.002), `plain box with radius 8: ${o.v.toFixed(1)} vs ${rv.toFixed(1)}`);
  for (const rad of [3, 4, 5, 14]) {
    o = one('box', { length: 60, width: 40, height: 30, frame: true, bar: 4, radius: rad });
    ok(okAll(o.r) && rel(o.v, SH.shapeVolume(o.f)) < 0.006, `frame with radius ${rad}: ${pct(o.v, SH.shapeVolume(o.f)).toFixed(3)} % from the closed form`);
  }
  for (const [what, props, key] of [['bar as thick as half the smallest size', { frame: true, bar: 15 }, 'shape.err.bar'], ['bar of zero', { frame: true, bar: 0 }, 'shape.err.positive'], ['radius above half the width', { radius: 25 }, 'shape.err.radius'], ['negative radius', { radius: -1 }, 'shape.err.radius']]) {
    const part = P.newPart('R'); const f = shape(part, 'box', { length: 60, width: 40, height: 30, ...props }); const r = build(part);
    ok(r.results.get(f.id).status !== 'ok' && SH.shapeProblem(f) === key, `refused: ${what} (${SH.shapeProblem(f)})`);
  }
  // slices: volume x angle / 360
  for (const [kind, props, whole] of [['cylinder', { diameter: 20, height: 40 }, Math.PI * 100 * 40], ['cone', { diameter: 20, diameter2: 8, height: 15 }, Math.PI * 15 / 3 * (100 + 40 + 16)], ['cone', { diameter: 20, diameter2: 0, height: 15 }, Math.PI * 15 / 3 * 100], ['tube', { diameter: 20, wall: 2, height: 30 }, Math.PI * (100 - 64) * 30]]) {
    for (const [sw, st] of [[90, 0], [270, 30], [180, -45]]) {
      o = one(kind, { ...props, sweep: sw, start: st }); const w2 = whole * sw / 360;
      ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, w2, w2 * 0.004) && near(SH.shapeVolume(o.f), w2, w2 * 1e-12), `${kind} ${sw} deg from ${st}: ${o.v.toFixed(1)} vs ${w2.toFixed(1)} (${pct(o.v, w2).toFixed(3)} %)`);
    }
  }
  o = one('cylinder', { diameter: 40, height: 20, sweep: 90 });
  const names = new Set((o.r.faces || []).map((x) => x.name));
  ok(names.has(o.f.id + '.cut0') && names.has(o.f.id + '.cut1') && names.has(o.f.id + '.side'), 'a quarter cylinder names its two flat faces: ' + [...names].join(' '));
  // torus: half a ring, hollow, gutter
  const T0 = 2 * Math.PI * Math.PI * 30 * 36;
  o = one('torus', { diameter: 60, diameter2: 12, sweep: 180 });
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, T0 / 2, T0 * 0.005) && near(SH.shapeVolume(o.f), T0 / 2, 1e-6), `torus 60 / 12, 180 deg: ${o.v.toFixed(1)} vs ${(T0 / 2).toFixed(1)}`);
  const ann = Math.PI * (36 - 16), AV = 2 * Math.PI * 30 * ann;
  o = one('torus', { diameter: 60, diameter2: 12, sweep: 180, wall: 2 });
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, AV / 2, AV * 0.005), `half ring, wall 2: ${o.v.toFixed(1)} vs ${(AV / 2).toFixed(1)}`);
  o = one('torus', { diameter: 60, diameter2: 12, wall: 2 });
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, AV, AV * 0.012), `whole torus, wall 2 (an enclosed void): ${o.v.toFixed(1)} vs ${AV.toFixed(1)}`);
  o = one('torus', { diameter: 60, diameter2: 12, tubeSweep: 180, tubeStart: -90 });
  const seg = 2 * Math.PI * (30 * Math.PI * 36 / 2 + (2 / 3) * 216);   // the outer half of the tube circle: moment 2/3 r^3 outward
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, seg, seg * 0.012) && near(SH.shapeVolume(o.f), seg, 1e-6), `torus, tube angle 180 (outer half): ${o.v.toFixed(1)} vs ${seg.toFixed(1)}`);
  o = one('torus', { diameter: 60, diameter2: 12, tubeSweep: 180, tubeStart: 90, wall: 2 });
  const gutV = 2 * Math.PI * (30 * 0.5 * Math.PI * (36 - 16) + (216 - 64) / 3 * (Math.sin(3 * Math.PI / 2) - Math.sin(Math.PI / 2)));   // annular sector, 90 to 270 deg
  ok(okAll(o.r) && closed(o.r.mesh) && near(o.v, gutV, gutV * 0.008) && near(SH.shapeVolume(o.f), gutV, 1e-6), `torus, tube angle 180 with wall 2 (a gutter): ${o.v.toFixed(1)} vs ${gutV.toFixed(1)}`);
  for (const [what, kind, props, key] of [['torus wall as thick as the tube radius', 'torus', { wall: 6 }, 'shape.err.torus_wall'], ['sweep of 0', 'cylinder', { sweep: 0 }, 'shape.err.sweep'], ['sweep above 360', 'cone', { sweep: 400 }, 'shape.err.sweep'], ['tube sweep of 0', 'torus', { tubeSweep: 0 }, 'shape.err.tube_sweep']]) {
    const part = P.newPart('R'); const f = shape(part, kind, props); const r = build(part);
    ok(r.results.get(f.id).status !== 'ok' && SH.shapeProblem(f) === key, `refused: ${what} (${SH.shapeProblem(f)})`);
  }
  { const part = P.newPart('C'); const plate = shape(part, 'box', { length: 80, width: 80, height: 10 });
    shape(part, 'cylinder', { op: 'cut', plane: { kind: 'face', feature: plate.id, face: 'end' }, diameter: 40, height: 10, sweep: 90 });
    const r = build(part); const cutv = Math.PI * 400 * 10 / 4;
    ok(okAll(r) && near(r.stats.volume, 64000 - cutv, cutv * 0.01), `a quarter cylinder cut into a plate: ${r.stats.volume.toFixed(1)} vs ${(64000 - cutv).toFixed(1)}`); }
  { const part = P.newPart('V'); shape(part, 'box'); shape(part, 'cylinder', { sweep: 360, start: 0 });
    ok(P.fileVersion(part) === 8, 'whole values (360, 0) keep the file at version 8');
    const part2 = P.newPart('V2'); shape(part2, 'box', { frame: true, bar: 4, openZ: false, radius: 5 }); shape(part2, 'torus', { sweep: 200, start: 20, tubeSweep: 180, tubeStart: 10, wall: 1 }); shape(part2, 'cylinder', { sweep: 90 });
    ok(P.fileVersion(part2) === 41, 'a frame or a slice makes the file version 41');
    const j = JSON.parse(P.toJSON(part2)); ok(j.version === 41, 'written as 41');
    const back = P.readPart(JSON.stringify(j)); const bb = back.features[0], tb = back.features[1];
    ok(bb.frame === true && bb.bar === 4 && bb.openZ === false && bb.radius === 5 && tb.sweep === 200 && tb.start === 20 && tb.tubeSweep === 180 && tb.tubeStart === 10 && tb.wall === 1, 'frame, bar, opening, radius, sweep, start, tube sweep, tube start and wall are kept');
    ok(near(build(back).stats.volume, build(part2).stats.volume, 1e-6), 'reopened: same volume');
    const old = JSON.parse(JSON.stringify(j)); old.version = P.VERSION + 1; let msg = ''; try { P.readPart(JSON.stringify(old)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, 'a newer file is refused with a reason: "' + msg + '"');
    for (const [what, edit] of [['sweep above 360', (f) => { f.features[1].sweep = 400; }], ['frame not a switch', (f) => { f.features[0].frame = 'yes'; }], ['bar as text', (f) => { f.features[0].bar = 'x'; }]]) {
      const bad = JSON.parse(JSON.stringify(j)); edit(bad); let m2 = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { m2 = e.message; }
      ok(m2.length > 0, `a bad ${what} is refused when opening`);
    }
  }
}

section('Exact Solids: the rule');
{
  const KB = await import(DEV + 'krn-build.js');
  ok(KB.KRN_BUILT.has('shape'), 'shape is in KRN_BUILT: a whole Tube is built there (MW.667), other shapes fall back');
}

section('MW.667: Tube profiles and a solid bar');
{
  const area = { round: (s) => Math.PI * s * s / 4, square: (s, r = 0) => s * s - (4 - Math.PI) * r * r, hex: (s) => Math.sqrt(3) / 2 * s * s, oct: (s) => 2 * (Math.SQRT2 - 1) * s * s, poly: (s) => 6 * (s / 2) ** 2 * Math.tan(Math.PI / 6) };
  const KB = await import(DEV + 'krn-build.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const K2 = { N, reg, async smlib() { throw new Error('smlib not needed'); } };
  const exact = (part) => KB.buildExact(part, K2, { checkpoints: false });
  const tube = (props) => { const part = P.newPart('T'); const f = shape(part, 'tube', { diameter: 20, wall: 2, height: 30, across: 20, ...props }); return { part, f }; };
  const inArea = (f) => (f.inner === 'none' ? 0 : !f.inner || f.inner === 'same' ? area[f.outer || 'round'](((f.outer || 'round') === 'round' ? f.diameter : f.across) - 2 * f.wall, f.outer === 'square' ? Math.max(0, (f.corner || 0) - f.wall) : 0) : area[f.inner](f.bore, f.inner === 'square' ? Math.max(0, (f.corner || 0) - (f.across - f.bore) / 2) : 0));
  let pairs = 0, worstMesh = 0, worstExact = 0; const bad = [];
  for (const outer of SH.TUBE_OUTERS) for (const inner of SH.TUBE_INNERS) {
    const { part, f } = tube({ outer, inner, bore: 10, corner: outer === 'square' ? 3 : 0 });
    const want = (area[outer](20, f.corner) - inArea(f)) * 30;
    const r = build(part), x = await exact(part);
    const em = Math.abs(r.stats.volume - want) / want, ex = Math.abs(x.stats.volume - want) / want;
    worstMesh = Math.max(worstMesh, em); worstExact = Math.max(worstExact, ex); pairs++;
    if (!(okAll(r) && closed(r.mesh) && em < 0.006 && okAll(x) && ex < 1e-6 && Math.abs(SH.shapeVolume(f) - want) / want < 1e-12)) bad.push(`${outer}/${inner} mesh ${em} exact ${ex} closed-form ${SH.shapeVolume(f)} vs ${want}`);
  }
  ok(!bad.length, `${pairs} outside / inside pairs: closed, volumes right (mesh within ${(worstMesh * 100).toFixed(3)} %, exact within ${worstExact.toExponential(1)})` + bad.join('; '));
  // the faces keep their names in both builds
  { const { part, f } = tube({ outer: 'hex', inner: 'round', bore: 10 }); const want = ['start', 'end', 'inner', 'side:s0', 'side:s1', 'side:s2', 'side:s3', 'side:s4', 'side:s5'].map((n) => `${f.id}.${n}`).sort().join();
    const names = (r) => [...new Set(r.faces.map((q) => q.name))].sort().join();
    const mn = names(build(part)), xn = names(await exact(part));
    ok(mn === want && xn === want, `hex tube, round bore: ${mn} | ${xn}`); }
  // the angle cut: a slice of a flat-sided tube, area between two rays (a quarter of a square is a quarter of its area)
  { const { part, f } = tube({ outer: 'square', corner: 2, sweep: 90, start: 0 }); const want = (area.square(20, 2) - area.square(16, 0)) * 30 / 4; const r = build(part);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, want, want * 0.003) && near(SH.shapeVolume(f), want, 1e-9), `square tube cut to 90 deg: ${r.stats.volume.toFixed(2)} vs ${want.toFixed(2)}`); }
  { const { part, f } = tube({ outer: 'hex', inner: 'none', sweep: 100, start: 17 }); const r = build(part);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, SH.shapeVolume(f), 1e-3), `hex bar cut to 100 deg from 17: ${r.stats.volume.toFixed(3)} vs ${SH.shapeVolume(f).toFixed(3)}`); }
  { let msg = ''; try { await exact(tube({ outer: 'hex', sweep: 90 }).part); } catch (e) { msg = e.why || e.message; } ok(msg === 'feature_type', 'Exact Solids leaves a Tube cut to an angle to the mesh kernel'); }
  // refusals
  for (const [what, props, key] of [['wall 0.2', { outer: 'square', wall: 0.2 }, 'shape.err.tube_thin'], ['a bore leaving 0.2', { outer: 'square', inner: 'round', bore: 19.6 }, 'shape.err.tube_thin'], ['a bore as wide as the outside', { outer: 'square', inner: 'round', bore: 20 }, 'shape.err.tube_inside'],
    ['a square bore past a round outside', { inner: 'square', bore: 16 }, 'shape.err.tube_inside'], ['a corner past half', { outer: 'square', corner: 11 }, 'shape.err.tube_corner']]) ok(SH.shapeProblem(tube(props).f) === key, `${what}: ${SH.shapeProblem(tube(props).f)}`);
  ok(SH.shapeProblem(tube({ wall: 0.2 }).f) === null, 'a round tube of an older file with a thin wall still builds');
  // a square cut into a box, rounded corner radius the whole half side (four arcs, no flats)
  { const S = await import(DEV + 'sketch.js'); const p2 = P.newPart('C'); const sk = S.newSketch(); S.addRect(sk, [-20, -15], [20, 15]);
    const sf = P.addFeature(p2, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }), b = P.addFeature(p2, 'extrude', { sketch: sf.id, depth: 20 });
    shape(p2, 'tube', { plane: { kind: 'face', feature: b.id, face: 'end' }, op: 'cut', height: 5, outer: 'square', across: 20, inner: 'round', bore: 10, corner: 10, diameter: 20 });
    const want = 24000 - (area.round(20) - area.round(10)) * 5; const r = build(p2), x = await exact(p2);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, want, 8) && okAll(x) && near(x.stats.volume, want, want * 1e-6), `cut into a box, corner = half: ${r.stats.volume.toFixed(2)} / ${x.stats.volume.toFixed(2)} vs ${want.toFixed(2)}`); }
  // save and open
  { const { part } = tube({ outer: 'oct', inner: 'hex', bore: 10 }); const j = JSON.parse(P.toJSON(part)); const back = P.readPart(JSON.stringify(j)); const g = back.features[0];
    ok(j.version === 70 && g.outer === 'oct' && g.inner === 'hex' && g.across === 20 && g.bore === 10 && near(build(back).stats.volume, build(part).stats.volume, 1e-9), `saved as ${j.version} and read back the same`);
    for (const edit of [(q) => { q.outer = 'star'; }, (q) => { delete q.across; }, (q) => { q.bore = 'x'; }]) { const b2 = JSON.parse(JSON.stringify(j)); edit(b2.features[0]); let m = ''; try { P.readPart(JSON.stringify(b2)); } catch (e) { m = e.message; } ok(m.length > 0, 'a tampered tube is refused: ' + m); }
    ok(JSON.parse(P.toJSON(tube({}).part)).version === 17, 'a round tube is still written as 17'); }
}
section('MW.1026: polygon tubes and rounded ends');
{
  const TP = await import(DEV + 'tube-profile.js'), PP = await import(DEV + 'params-part.js'), PR = await import(DEV + 'params.js');
  const KB = await import(DEV + 'krn-build.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
  const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
  const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
  const K2 = { N, reg, async smlib() { throw new Error('smlib not needed'); } };
  const exact = (part) => KB.buildExact(part, K2, { checkpoints: false });
  const poly = (n, d) => n * (d / 2) ** 2 * Math.tan(Math.PI / n);
  const tube = (props) => { const part = P.newPart('T'); const f = shape(part, 'tube', { diameter: 40, wall: 4, height: 10, across: 40, ...props }); return { part, f }; };
  const names = (r) => [...new Set(r.faces.map((x) => x.name))].sort().join();
  const both = async (what, props, want, meshTol = 0.006) => {
    const { part, f } = tube(props), r = build(part), x = await exact(part);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, want, want * meshTol) && okAll(x) && near(x.stats.volume, want, want * 1e-6) && near(SH.shapeVolume(f), want, want * 1e-12), `${what}: mesh ${r.stats.volume.toFixed(3)}, exact ${x.stats.volume.toFixed(3)}, closed form ${SH.shapeVolume(f).toFixed(3)} vs ${want.toFixed(3)}`);
    ok(names(r) === names(x), `${what}: the same face names in both builds: ${names(r)} | ${names(x)}`);
    return { part, f, r, x };
  };
  for (const n of [3, 5, 6, 64]) {
    const segs = TP.tubeOutline({ kind: 'poly', size: 40, corner: 0, n }, 'side');
    ok(segs.length === n && segs.every((g, k) => g.id === `side:s${k}` && near(Math.hypot((g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2), 20, 1e-12) && near(Math.hypot(...g.b), 20 / Math.cos(Math.PI / n), 1e-12)) && near((segs[0].a[1] + segs[0].b[1]) / 2, -20, 1e-12), `${n} sides: flats 20 from the center, corners outside, s0 faces -v`);
    await both(`${n}-sided bar`, { outer: 'poly', sides: n, inner: 'none' }, poly(n, 40) * 10, 1e-6);
  }
  ok(Math.abs(poly(5, 40) * 10 - 14531) < 1, `pentagon bar: ${(poly(5, 40) * 10).toFixed(1)} = 14,531`);
  for (const [kind, n] of [['square', 4], ['hex', 6], ['oct', 8]]) ok(JSON.stringify(TP.tubeOutline({ kind, size: 40, corner: 0 }, 'side')) === JSON.stringify(TP.tubeOutline({ kind: 'poly', size: 40, corner: 0, n }, 'side')), `${kind} is the ${n}-sided polygon to the last digit`);
  { const h = tube({ outer: 'hex', inner: 'none' }), q = tube({ outer: 'poly', sides: 6, inner: 'none' }); ok(SH.shapeVolume(h.f) === SH.shapeVolume(q.f) && build(h.part).stats.volume === build(q.part).stats.volume, 'Polygon 6 = Hexagon'); }
  const ring = (poly(12, 40) - poly(12, 32)) * 10;
  { const { f } = await both('12-sided ring, wall 4', { outer: 'poly', sides: 12 }, ring, 1e-6); ok(near(TP.tubeWall(f), 4, 1e-12), 'thinnest wall ' + TP.tubeWall(f)); }
  await both('12-sided ring cut to 120', { outer: 'poly', sides: 12, sweep: 120 }, ring / 3, 1e-6);
  await both('64-sided ring cut to 90 from 7', { outer: 'poly', sides: 64, sweep: 90, start: 7 }, (poly(64, 40) - poly(64, 32)) * 10 / 4, 1e-4);
  await both('round 60 with an octagon bore', { diameter: 60, inner: 'poly', boreSides: 8, bore: 30 }, (Math.PI * 900 - poly(8, 30)) * 10);
  { const { part, f } = tube({ diameter: 60, inner: 'poly', boreSides: 8, bore: 30, sweep: 200, start: -30 }); const r = build(part), x = await exact(part), v = SH.shapeVolume(f);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, v, v * 0.006) && okAll(x) && near(x.stats.volume, v, v * 1e-6), `round 60, octagon bore, 200 deg: ${r.stats.volume.toFixed(2)} / ${x.stats.volume.toFixed(2)} vs ${v.toFixed(2)}`); }
  { const { part, f } = tube({ outer: 'poly', sides: 5, inner: 'none', sweep: 100 }); const r = build(part), x = await exact(part), v = SH.shapeVolume(f);
    ok(okAll(r) && okAll(x) && near(r.stats.volume, v, v * 1e-6) && near(x.stats.volume, v, v * 1e-6), `pentagon bar cut to 100: ${r.stats.volume.toFixed(3)} / ${x.stats.volume.toFixed(3)} vs ${v.toFixed(3)}`); }
  ok(TP.tubeSpecs(tube({ outer: 'poly', sides: 9, inner: 'poly', bore: 20 }).f).inner.n === 9 && TP.tubeSpecs(tube({ inner: 'poly', bore: 20 }).f).inner.n === 6, 'a polygon inside follows the outside count, else 6');
  { const { f } = tube({ outer: 'round', diameter: 40, inner: 'poly', boreSides: 3, bore: 12 }); const g = { ...f, bore: TP.tubeFitBore({ ...f, bore: 39 }) }; ok(TP.tubeWall(g) >= 4 - 1e-9, 'a triangle bore is fitted leaving the wall: ' + g.bore); }
  for (const [what, props, key] of [['2 sides', { outer: 'poly', sides: 2 }, 'shape.err.tube_sides'], ['65 sides', { outer: 'poly', sides: 65 }, 'shape.err.tube_sides'], ['2.4 sides', { outer: 'poly', sides: 2.4 }, 'shape.err.tube_sides'], ['65 inside sides', { inner: 'poly', boreSides: 65, bore: 10 }, 'shape.err.tube_sides']]) ok(SH.shapeProblem(tube(props).f) === key, `${what}: ${SH.shapeProblem(tube(props).f)}`);
  // a parameter drives Sides; a fraction and 70 are refused in words
  { const { part, f } = tube({ outer: 'poly', sides: 6, inner: 'none' }); const prm = { vars: [{ name: 'n', expr: '7' }], links: [{ target: f.id + '.sides', expr: 'n' }] };
    let a = PR.applyParams(part, prm, PP.partAdapter); ok(a.ok && f.sides === 7, `n = 7 drives Sides: ${f.sides} ${JSON.stringify(a.errors)}`);
    prm.vars[0].expr = '9'; a = PR.applyParams(part, prm, PP.partAdapter); ok(a.ok && f.sides === 9 && near(build(part).stats.volume, poly(9, 40) * 10, 0.01), 'n = 9: nine sides');
    for (const v of ['2.4', '70']) { prm.vars[0].expr = v; a = PR.applyParams(part, prm, PP.partAdapter); ok(!a.ok && f.sides === 9 && a.errors.length === 1, `n = ${v} refused: ${a.errors[0]?.message}`); } }
  { const { part, f } = tube({ inner: 'poly', bore: 20 }); const tg = PP.partAdapter.targets(part).get(f.id + '.boreSides'); ok(tg && tg.get() === 6 && tg.max === 64, 'boreSides can be driven before it is written'); }
  { const part = P.newPart('Py'); const f = shape(part, 'pyramid'); const tg = PP.partAdapter.targets(part).get(f.id + '.sides'); ok(tg.max === 12 && !tg.exact, "a pyramid's Sides keep their limits"); }
  // rounded ends
  const slice = (R, r, deg) => ((deg * Math.PI / 180) * (R * R - r * r) / 2 + Math.PI * ((R - r) / 2) ** 2) * 10;
  { const { f, x } = await both('round 60, wall 8, 90 deg, rounded ends', { diameter: 60, wall: 8, sweep: 90, roundEnds: true }, slice(30, 22, 90));
    ok(Math.abs(slice(30, 22, 90) - 3770) < 1, 'volume 3,770: ' + slice(30, 22, 90).toFixed(2));
    ok(names(x) === ['cut0', 'cut1', 'end', 'inner', 'side', 'start'].map((n) => `${f.id}.${n}`).sort().join(), 'names: ' + names(x));
    const L = TP.tubeLoop(f); ok(L.every((g, i) => near(Math.hypot(g.b[0] - L[(i + 1) % L.length].a[0], g.b[1] - L[(i + 1) % L.length].a[1]), 0, 1e-9)), 'the loop is closed');
    const P2 = TP.tubePoints(L, 20000); let ar = 0; for (let i = 0; i < P2.length; i++) { const u = P2[i], w = P2[(i + 1) % P2.length]; ar += (u[0] * w[1] - w[0] * u[1]) / 2; } ok(near(ar * 10, slice(30, 22, 90), 0.01), 'loop area ' + (ar * 10).toFixed(3)); }
  await both('round bore 20 in round 40, 300 deg from 40', { inner: 'round', bore: 20, sweep: 300, start: 40, roundEnds: true }, slice(20, 10, 300));
  ok(SH.shapeProblem(tube({ diameter: 60, wall: 8, sweep: 355, roundEnds: true }).f) === 'shape.err.tube_ends', '355 deg with rounded ends refused');
  ok(SH.shapeProblem(tube({ diameter: 60, wall: 8, sweep: 340, roundEnds: true }).f) === null, '340 deg is fine');
  ok(!TP.tubeRounded(tube({ outer: 'square', sweep: 90, roundEnds: true }).f) && !TP.tubeRounded(tube({ inner: 'none', sweep: 90, roundEnds: true }).f) && !TP.tubeRounded(tube({ roundEnds: true }).f), 'no rounded ends on a square tube, a solid bar or a whole ring');
  // the file
  const version = (props) => JSON.parse(P.toJSON(tube(props).part)).version;
  ok(version({ outer: 'poly', sides: 5 }) === 144 && version({ inner: 'poly', bore: 10 }) === 144 && version({ sweep: 90, roundEnds: true }) === 144, `polygon or rounded ends: version ${P.VERSION}`);
  { const j = JSON.parse(P.toJSON(tube({}).part)); ok(j.version === 17 && !['sides', 'boreSides', 'roundEnds'].some((k) => k in j.features[0]), 'a plain tube: version 17, no new key'); }
  { const { part } = tube({ outer: 'poly', sides: 7, inner: 'poly', boreSides: 5, bore: 20 }); const j = JSON.parse(P.toJSON(part)), g = P.readPart(JSON.stringify(j)).features[0];
    ok(g.sides === 7 && g.boreSides === 5 && near(build(P.readPart(JSON.stringify(j))).stats.volume, build(part).stats.volume, 1e-9), 'read back the same');
    for (const [k, v] of [['sides', 2], ['sides', 65], ['boreSides', 4.5]]) { const b = JSON.parse(JSON.stringify(j)); b.features[0][k] = v; let m = ''; try { P.readPart(JSON.stringify(b)); } catch (e) { m = e.message; } ok(/3 to 64/.test(m), `file with ${k} ${v} refused: ${m}`); } }
}

section('Foot and top flares (0.16 MW.1049)');
{
  const one = (kind, props, extra = null) => { const part = P.newPart('F'); if (extra) extra(part); const f = shape(part, kind, props); const r = build(part); return { part, f, r, v: r.stats?.volume, names: new Set((r.faces || []).map((x) => x.name)) }; };
  const pi = Math.PI;
  // closed forms worked out here, apart from shape.js: a rounded flare on a cylinder by the theorem of Pappus, a chamfer as a frustum difference
  const roundRing = (R, s) => 2 * pi * (R * s * s * (1 - pi / 4) + s ** 3 * (5 / 6 - pi / 4));
  const chamRing = (R, s, h) => pi * h / 3 * ((R + s) ** 2 + (R + s) * R + R * R) - pi * R * R * h;
  { const a = one('cylinder', { diameter: 20, height: 30, footFlare: 4 });
    const want = cylTrue(20, 30) + roundRing(10, 4);
    ok(okAll(a.r) && a.r.stats.status !== 'bad' && closed(a.r.mesh), 'cylinder + rounded foot flare builds, closed');
    ok(near(a.v, want, want * 0.003), `volume ${a.v.toFixed(2)} vs plate-free closed form ${want.toFixed(2)}: ${pct(a.v, want).toFixed(3)} %`);
    ok(near(SH.shapeVolume(a.f), want, 1e-9 * want), 'shapeVolume = cylinder + Pappus ring (exact)');
    ok(a.names.has(`${a.f.id}.foot`) && a.names.has(`${a.f.id}.side`) && a.names.has(`${a.f.id}.start`), 'faces foot, side, start named: ' + [...a.names].join(' '));
    ok(a.r.faces.filter((x) => x.name === `${a.f.id}.foot`).length === 1, 'the flare is one face');
    const c = one('cylinder', { diameter: 20, height: 30, footFlare: 4, topFlare: 2, footFlareKind: 'chamfer', footFlareHeight: 3, topFlareKind: 'chamfer' });
    const w2 = cylTrue(20, 30) + chamRing(10, 4, 3) + chamRing(10, 2, 2);
    ok(near(c.v, w2, w2 * 0.003) && near(SH.shapeVolume(c.f), w2, 1e-9 * w2) && c.names.has(`${c.f.id}.top`), `foot and top chamfers: ${c.v.toFixed(2)} vs ${w2.toFixed(2)}`); }
  { // on a plate, then changed and moved: the flare follows, no extra history step
    const part = P.newPart('Post'); const plate = shape(part, 'box', { length: 60, width: 40, height: 5 });
    const cyl = shape(part, 'cylinder', { diameter: 20, height: 30, plane: { kind: 'face', feature: plate.id, face: 'end' }, footFlare: 4 });
    let r = build(part); const n0 = part.features.length;
    ok(okAll(r) && near(r.stats.volume, 12000 + cylTrue(20, 30) + roundRing(10, 4), 60), `post on the plate: ${r.stats.volume.toFixed(1)}`);
    cyl.diameter = 26; cyl.at = [8, 3]; r = build(part);
    ok(okAll(r) && part.features.length === n0 && near(r.stats.volume, 12000 + cylTrue(26, 30) + roundRing(13, 4), 80), `diameter 26, moved: ${r.stats.volume.toFixed(1)}, ${part.features.length} features`); }
  { const e = one('box', { length: 30, width: 20, height: 20, radius: 3, footFlare: 3 });
    ok(okAll(e.r) && closed(e.r.mesh), 'rounded box + rounded flare builds, closed');
    const want = (30 * 20 - (4 - pi) * 9) * 20 + SH.flareVolume(e.f);
    ok(near(e.v, want, want * 0.003), `rounded box volume ${e.v.toFixed(2)} vs ${want.toFixed(2)}`);
    const sq = one('box', { length: 30, width: 20, height: 20, footFlare: 3, topFlare: 3, footFlareKind: 'chamfer', topFlareKind: 'chamfer', reverse: true });
    const w3 = 30 * 20 * 20 + 2 * (3 * (100 * 3 / 2 + 4 * 9 / 3));   // h (P s / 2 + kappa s^2 / 3), P = 100, kappa = 4 (sharp corners)
    ok(okAll(sq.r) && near(sq.v, w3, 1e-6 * w3) && near(SH.shapeVolume(sq.f), w3, 1e-9 * w3), `square box, chamfers both ends, reversed: ${sq.v.toFixed(3)} = ${w3}`);
    const sqr = one('box', { length: 30, width: 20, height: 20, footFlare: 3 });
    ok(okAll(sqr.r) && near(sqr.v, 12000 + SH.flareVolume(sqr.f), 12000 * 0.003), 'square box rounded flare: ' + sqr.v.toFixed(2)); }
  { const apoth = 10, tn = Math.tan(pi / 6), perim = 6 * 2 * apoth * tn, area = 6 * apoth * apoth * tn;
    const h = one('tube', { outer: 'hex', across: 20, inner: 'none', height: 20, footFlare: 2, footFlareKind: 'chamfer' });
    const want = area * 20 + 2 * (perim * 2 / 2 + 6 * tn * 4 / 3);
    ok(okAll(h.r) && near(h.v, want, 1e-6 * want), `hexagon bar, chamfer foot: ${h.v.toFixed(3)} = ${want.toFixed(3)} (hull is exact)`);
    ok(h.r.faces.filter((x) => x.name === `${h.f.id}.foot`).length === 1, 'the hexagon flare reads as one face');
    const hs = one('tube', { outer: 'hex', across: 20, inner: 'none', height: 20, footFlare: 2, topFlare: 2 });
    ok(okAll(hs.r) && closed(hs.r.mesh) && near(hs.v, SH.shapeVolume(hs.f), SH.shapeVolume(hs.f) * 0.004), 'hexagon bar, rounded foot and top: ' + hs.v.toFixed(2)); }
  { // as a cut: the pocket is wider at the face
    const part = P.newPart('Cut'); const blk = shape(part, 'box', { length: 60, width: 60, height: 40 });
    const cyl = shape(part, 'cylinder', { diameter: 20, height: 30, op: 'cut', plane: { kind: 'face', feature: blk.id, face: 'end' }, footFlare: 4 });
    const r = build(part), want = 144000 - cylTrue(20, 30) - roundRing(10, 4);
    ok(okAll(r) && near(r.stats.volume, want, want * 0.002), `flared pocket: ${r.stats.volume.toFixed(1)} vs ${want.toFixed(1)}`); }
  { // a fillet on another edge still builds after the flare size changes
    const part = P.newPart('FF'); const plate = shape(part, 'box', { length: 60, width: 40, height: 5 });
    const cyl = shape(part, 'cylinder', { diameter: 20, height: 30, plane: { kind: 'face', feature: plate.id, face: 'end' }, footFlare: 4 });
    let r = build(part); const ed = r.edges.find((e) => e.faces.includes(`${plate.id}.start`) && e.faces.includes(`${plate.id}.side:x1`));
    const fl = P.addFeature(part, 'fillet', { edges: [{ faces: [...ed.faces], at: ed.at }], r: 1 });
    r = build(part); ok(r.results.get(fl.id).status === 'ok' && okAll(r), 'fillet on a plate edge builds with the flared post');
    cyl.footFlare = 6; r = build(part);
    ok(r.results.get(fl.id).status === 'ok' && okAll(r) && r.faces.some((x) => x.name === `${cyl.id}.foot`), 'the fillet still builds after the flare size changes to 6'); }
  // limits
  { const mk = (kind, props) => SH.shapeProblem({ ...SH.SHAPE_DEFAULTS.shape(kind), ...props });
    ok(mk('cylinder', { footFlare: 12, topFlare: 20, footFlareKind: 'chamfer', footFlareHeight: 12 }) === 'shape.err.flare_height', 'heights adding up to the height are refused');
    ok(mk('cylinder', { footFlare: -1 }) === 'shape.err.flare_size' && mk('cylinder', { footFlare: 2e5 }) === 'shape.err.flare_size', 'size must be above 0 and at most 1e5');
    ok(mk('cylinder', { footFlare: 1, footFlareKind: 'cone' }) === 'shape.err.flare_kind', 'an unknown kind is refused');
    ok(mk('cone', { footFlare: 3 }) === null && !SH.shapeHasFlare({ ...SH.SHAPE_DEFAULTS.shape('cone'), footFlare: 3 }), 'a cone takes no flares');
    ok(!SH.shapeHasFlare({ ...SH.SHAPE_DEFAULTS.shape('box'), frame: true, footFlare: 3 }) && !SH.shapeHasFlare({ ...SH.SHAPE_DEFAULTS.shape('cylinder'), sweep: 90, footFlare: 3 }) && !SH.shapeHasFlare({ ...SH.SHAPE_DEFAULTS.shape('tube'), footFlare: 3 }), 'a frame, a slice and a hollow tube take none');
    for (const k of ['shape.err.flare_size', 'shape.err.flare_height', 'shape.err.flare_kind']) ok(I18N.t(k) !== k, k + ' has words'); }
  // the file
  { const plain = one('cylinder', { diameter: 20, height: 30 }), j = JSON.parse(P.toJSON(plain.part));
    ok(j.version !== 145 && !JSON.stringify(j).includes('Flare'), 'no flare: no new field, version ' + j.version);
    const fl = one('cylinder', { diameter: 20, height: 30, footFlare: 4, topFlare: 2, topFlareKind: 'chamfer', topFlareHeight: 3 }), jf = JSON.parse(P.toJSON(fl.part));
    ok(jf.version === 145 && P.VERSION >= 145, 'a flare: file version 145');
    const back = P.readPart(JSON.stringify(jf)), g = back.features[0];
    ok(g.footFlare === 4 && g.topFlareKind === 'chamfer' && g.topFlareHeight === 3 && near(build(back).stats.volume, fl.v, 1e-9), 'read back the same solid');
    for (const [k, v] of [['footFlare', -1], ['footFlare', 1e6], ['topFlareKind', 'x'], ['topFlareHeight', 0]]) { const b = JSON.parse(JSON.stringify(jf)); b.features[0][k] = v; let m = ''; try { P.readPart(JSON.stringify(b)); } catch (e) { m = e.message; } ok(m !== '', `a file with ${k} ${v} is refused`); } }
}

section('Dome shape (0.16 MW.1138)');
{
  const one = (props, extra = {}) => { const part = P.newPart('D'); const f = shape(part, 'dome', props); const r = build(part); return { part, f, r, v: r.stats ? r.stats.volume : NaN }; };
  const exact = (d, h, ell) => (ell ? 2 / 3 * Math.PI * (d / 2) ** 2 * h : Math.PI * h * (3 * (d / 2) ** 2 + h * h) / 6);
  // 1: the hemisphere
  const a = one({ diameter: 40, height: 20 });
  ok(okAll(a.r) && closed(a.r.mesh), 'hemisphere builds, closed');
  ok(near(SH.shapeVolume(a.f), 16755.16, 0.01) && a.v < 16755.2 && near(a.v, 16755.16, 16755.16 * 0.006), `hemisphere 40/20: mesh ${a.v.toFixed(2)} just under 16755.2 (${pct(a.v, 16755.16).toFixed(3)} %, 64 facets)`);
  const bb = a.r.stats.bbox;   // the Top plane's normal is the world's up axis (y)
  ok(near(bb.min[1], 0, 1e-6) && near(bb.max[1], 20, 1e-6) && near(bb.max[0], 20, 0.5), 'stands on the plane, 20 high, 40 across: up ' + bb.min[1].toFixed(4) + ' to ' + bb.max[1].toFixed(4));
  const names = new Set(a.r.faces.map((x) => x.name));
  ok(a.r.stats.faces === 2 && names.has(`${a.f.id}.side`) && names.has(`${a.f.id}.start`), 'two named faces: ' + [...names].join(' '));
  // 2: a slice of a sphere
  const b = one({ diameter: 40, height: 10 });
  ok(near(SH.shapeVolume(b.f), 6806.8, 0.1) && b.v < 6806.8 && near(b.v, 6806.8, 6806.8 * 0.006), `slice h10: ${b.v.toFixed(2)} under 6806.8`);
  const bad = one({ diameter: 40, height: 25 });
  ok(bad.r.results.get(bad.f.id).status !== 'ok' && /half its diameter/i.test(bad.r.results.get(bad.f.id).message || '') && /ellipsoid/i.test(bad.r.results.get(bad.f.id).message || ''), 'height 25 on the sphere form is refused in words naming the other form: ' + bad.r.results.get(bad.f.id).message);
  ok(SH.shapeProblem({ ...SH.SHAPE_DEFAULTS.shape('dome'), height: 0 }) === 'shape.err.positive' && SH.shapeProblem({ ...SH.SHAPE_DEFAULTS.shape('dome'), diameter: 0 }) === 'shape.err.positive', 'sizes not above 0 are refused');
  const thin = one({ diameter: 400, height: 1 }); ok(okAll(thin.r) && closed(thin.r.mesh) && thin.v < exact(400, 1) && near(thin.v, exact(400, 1), exact(400, 1) * 0.02), `a very flat slice (400 x 1) still builds: ${thin.v.toFixed(1)} vs ${exact(400, 1).toFixed(1)}`);
  // 3: half an ellipsoid
  const c = one({ diameter: 40, height: 30, form: 'ellipsoid' });
  ok(near(SH.shapeVolume(c.f), 25132.74, 0.01) && c.v < 25132.8 && near(c.v, 25132.74, 25132.74 * 0.006), `half ellipsoid 40/30: ${c.v.toFixed(2)} under 25132.7`);
  ok(okAll(c.r) && closed(c.r.mesh), 'half ellipsoid is closed');
  // 4: on a box top face
  { const part = P.newPart('B'); const box = shape(part, 'box', { length: 60, width: 60, height: 10 });
    const face = { kind: 'face', feature: box.id, face: 'end' };
    const cut = shape(part, 'dome', { diameter: 30, height: 8, op: 'cut', plane: face }); let r = build(part);
    const dish = exact(30, 8); ok(okAll(r) && near(r.stats.volume, 36000 - dish, dish * 0.01) && r.stats.volume > 36000 - dish - 1, `Cut: a dish in the face: ${r.stats.volume.toFixed(2)} vs ${(36000 - dish).toFixed(2)}`);
    cut.op = 'add'; r = build(part); ok(okAll(r) && near(r.stats.volume, 36000 + dish, dish * 0.01), `Add: a boss: ${r.stats.volume.toFixed(2)} vs ${(36000 + dish).toFixed(2)}`);
    cut.op = 'new'; r = build(part); ok(r.results.get(cut.id).status !== 'ok', 'New body on a mesh kernel part with a body is said, not built wrong'); }
  // reverse turns it over
  { const part = P.newPart('R'); const f = shape(part, 'dome', { diameter: 40, height: 20, reverse: true }); const r = build(part); const bx = r.stats.bbox;
    ok(near(bx.max[1], 0, 1e-6) && near(bx.min[1], -20, 1e-6), 'Reverse turns it over: up ' + bx.min[1].toFixed(3) + ' to ' + bx.max[1].toFixed(3)); }
  // curves setting
  { const part = P.newPart('c'); shape(part, 'dome', { diameter: 40, height: 10 }); const v64 = build(part).stats.volume; part.resolution = 256; const v256 = build(part).stats.volume;
    ok(v64 < v256 && v256 < 6806.85, `finer Curves moves the dome closer: ${v64.toFixed(1)} -> ${v256.toFixed(1)}`); }
  // 5: parameters, arrow, save and read
  { const part = P.newPart('p'); const f = shape(part, 'dome', { diameter: 40, height: 20 });
    const HM = await import(DEV + 'handle-math.js'); const frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
    const hd = HM.shapeHandle(f, frame); ok(hd && hd.key === 'height' && hd.value === 20 && hd.dir[2] === 1, 'the arrow drags the height');
    const fields = ['height', 'diameter'].map((k) => SH.shapeFields(f).includes(k)); ok(fields.every(Boolean) && !SH.shapeFields(f).includes('diameter2'), 'Properties lists diameter and height');
    ok(I18N.t('shape.field.' + SH.shapeFieldKey('dome', 'diameter')) !== 'shape.field.base' && I18N.t('shape.field.' + SH.shapeFieldKey('dome', 'height')) !== 'shape.field.height', 'size labels have words');
    const j = JSON.parse(P.toJSON(part)); ok(j.version === 157, 'a dome: file version 157 (' + j.version + ')');
    const back = P.readPart(JSON.stringify(j)); const g = back.features[0]; ok(g.kind === 'dome' && g.form === 'sphere' && g.diameter === 40 && g.height === 20 && near(build(back).stats.volume, build(part).stats.volume, 1e-9), 'read back the same shape');
    const e = one({ diameter: 40, height: 30, form: 'ellipsoid' }); const je = JSON.parse(P.toJSON(e.part)); const be = P.readPart(JSON.stringify(je)); ok(be.features[0].form === 'ellipsoid', 'the ellipsoid form survives save and read');
    const plain = P.newPart('q'); shape(plain, 'cylinder'); ok(JSON.parse(P.toJSON(plain)).version !== 157, 'no dome: no version 157');
    const bj = JSON.parse(JSON.stringify(j)); bj.features[0].form = 'cube'; let m = ''; try { P.readPart(JSON.stringify(bj)); } catch (er) { m = er.message; } ok(m && !/undefined/.test(m), 'a bad form in a file is refused in words: ' + m);
    for (const k of ['shape.err.dome_height', 'shape.err.dome_form', 'shape.ui.form', 'shape.ui.form_sphere', 'shape.ui.form_ellipsoid', 'shape.ui.note_dome', 'ui.tb.fmore.shape_dome', 'ui.tb.fmore.shape_dome.title']) ok(I18N.t(k) !== k, k + ' has words');
    ok(/Part of a sphere/.test(I18N.t('shape.ui.form_sphere')) && /Half ellipsoid/.test(I18N.t('shape.ui.form_ellipsoid')) && /Dome feature/.test(I18N.t('ui.tb.fmore.shape_dome.title')), 'form words and tooltip as the brief says'); }
  // a part script shows the dome as a line and reads it back
  { const SC = await import(DEV + 'script.js'); const part = P.newPart('s'); shape(part, 'dome', { diameter: 40, height: 10, form: 'ellipsoid' });
    const sr = SC.partToScript(part), text = typeof sr === 'string' ? sr : sr.text; ok(/dome/.test(text) && /form ellipsoid/.test(text) && /height 10/.test(text), 'the script has the dome as a step: ' + text.split('\n').filter((l) => /dome|form|height|diameter/.test(l)).join(' | '));
    const rb = SC.scriptToPart(text), back = rb.part || rb; const g = back.features.find((x) => x.type === 'shape'); ok(g && g.kind === 'dome' && g.form === 'ellipsoid' && g.diameter === 40 && g.height === 10, 'reads back: ' + JSON.stringify(g && [g.kind, g.form, g.diameter, g.height])); }
  // marks
  { const MK = await import(DEV + 'shape-marks.js'); const o = MK.shapeOutline({ ...SH.SHAPE_DEFAULTS.shape('dome') }); ok(o.length === 3 && o.every((l) => l.length > 10 && l.every((p) => p.every(Number.isFinite))), 'the outline for the view has a ring and two arcs');
    const top = Math.max(...o[1].map((p) => p[2])); ok(near(top, 20, 1e-9), 'outline arc reaches the height'); }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

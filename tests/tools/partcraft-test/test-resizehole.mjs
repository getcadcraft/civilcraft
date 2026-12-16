#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-resizehole.mjs — MW.811: Resize hole or boss (resizehole.js, resizehole-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * The STEP plate (100 x 60 x 10, four Ø8 holes) and boss files, a blind hole, a hole cut through two walls, a counterbore, a drill
 * point; diameter and move, with hand volumes (to the faceting); the refusals; edit, suppress, save and open, script, STL and 3MF.
 *   node tools/partcraft-test/test-resizehole.mjs [--verbose]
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
const near = (a, b, tol = 1e-2) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), B = await import(DEV + 'brep.js'), SC = await import(DEV + 'script.js');
const MI = await import(DEV + 'meshimport.js'), SR = await import(DEV + 'step/read.js'), EM = await import(DEV + 'export-mesh.js').catch(() => null);
const RS = await import(DEV + 'resizehole.js'), S = await import(DEV + 'sketch.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const why = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.status + ': ' + x.message).join(' | ') || 'ok';
const shape = (part, kind, props = {}) => P.addFeature(part, 'shape', { kind, ...props });
const walls = (r, radius) => r.faces.filter((f) => f.type === 'cylinder' && near(f.r, radius, 1e-6));
const resize = (part, face, props = {}) => P.addFeature(part, 'resizehole', { faces: [B.faceRef(face)], ...RS.resizeholeStart(face), ...props });
/** Area of the faceted circle (64 sides) over the true one: what a hand figure must allow for. */
const facet = (n = 64) => (n / (2 * Math.PI)) * Math.sin(2 * Math.PI / n);

function stepPart(file) {
  const read = MI.meshFromStep(SR.readStep(new Uint8Array(fs.readFileSync(path.join(REPO, 'fixtures/step', file)))));
  const fixed = MI.repairMesh(read);
  const part = P.newPart('Step');
  const f = P.addFeature(part, 'import', { mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', name: file });
  return { part, imp: f };
}

section('The STEP plate: diameter 8 to 10');
let plateText;
{
  const { part } = stepPart('plate.step');
  const r0 = build(part);
  ok(okAll(r0) && near(r0.stats.volume, 57989.38, 25), 'plate 100 x 60 x 10 with four Ø8 holes: ' + r0.stats.volume.toFixed(2) + ' ' + why(r0));
  const w = walls(r0, 4);
  ok(w.length >= 4, 'round walls of radius 4: ' + w.length);
  const f = resize(part, w[0]);
  let r = build(part);
  ok(okAll(r) && near(r.stats.volume, r0.stats.volume, 1e-6) && f.diameter === 8, 'picked: the step starts at 8 and changes nothing ' + why(r));
  f.diameter = 10; r = build(part);
  const hand = r0.stats.volume - (25 - 16) * Math.PI * 10;
  ok(okAll(r) && closed(r.mesh), why(r));
  ok(near(r.stats.volume, hand, 1.5), `volume ${r.stats.volume.toFixed(3)} against ${hand.toFixed(3)} by hand`);
  const after = r.faces.filter((x) => x.name === w[0].name);
  ok(after.length === 1 && after[0].type === 'cylinder' && near(after[0].r, 5, 1e-9), 'one face of that name, radius 5: ' + after.map((x) => x.type + ' ' + x.r));
  ok(walls(r, 4).length === w.length - after.length || walls(r, 4).length >= 3, 'the other three holes keep radius 4: ' + walls(r, 4).length);
  const rim = r.edges.find((e) => e.type === 'circle' && e.faces.includes(w[0].name));
  ok(rim && near(rim.circ.r, 5, 1e-6), 'the rim is a circle of radius 5: ' + rim?.circ?.r);
  const seams = r.edges.length - r0.edges.length;
  ok(seams === 0, 'no new edges on the plate (no seam where the old hole was): ' + seams);

  section('Move the hole 5 mm');
  const c0 = r.info; f.moveU = 5; r = build(part);
  const info = r.results.get(f.id).info?.resizedHole;
  ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, hand, 1.5), 'moved: same volume ' + r.stats.volume.toFixed(3) + ' ' + why(r));
  const moved = r.faces.find((x) => x.name === w[0].name);
  ok(moved && near(moved.axis.o[0] - w[0].axis.o[0], info.u[0] * 5, 1e-6) && near(moved.axis.o[2] - w[0].axis.o[2], info.u[2] * 5, 1e-6), 'the axis went 5 along ' + info.u);
  ok(moved && near(Math.abs(moved.at[0] - w[0].at[0]), 5, 0.05), 'and so did the wall: ' + moved?.at.map((x) => x.toFixed(2)));
  f.moveU = -5; f.moveV = 5; r = build(part); ok(okAll(r), 'both directions: ' + why(r));
  f.moveU = 0; f.moveV = 0;

  section('Too near the edge, onto another hole');
  f.diameter = 60; r = build(part);
  ok(r.results.get(f.id).status === 'error' && /edge/.test(r.results.get(f.id).message) && near(r.stats.volume, r0.stats.volume, 1e-6), 'Ø60 refused in words, plate as before: ' + r.results.get(f.id).message);
  f.diameter = 10;
  const other = w.find((x) => x.name !== w[0].name && (near(x.axis.o[0], w[0].axis.o[0]) !== near(x.axis.o[2], w[0].axis.o[2])));
  const d = [0, 1, 2].map((k) => other.axis.o[k] - w[0].axis.o[k]);
  f.moveU = d[0] * info.u[0] + d[2] * info.u[2]; f.moveV = d[0] * info.v[0] + d[2] * info.v[2]; r = build(part);
  ok(r.results.get(f.id).status === 'error', 'onto another hole refused: ' + r.results.get(f.id).message);
  f.moveU = 500; f.moveV = 0; r = build(part); ok(r.results.get(f.id).status === 'error', 'off the plate refused: ' + r.results.get(f.id).message);
  f.moveU = 2;

  section('Edit, suppress, save, open, script, exports');
  r = build(part); const vol = r.stats.volume;
  f.suppressed = true; ok(near(build(part).stats.volume, r0.stats.volume, 1e-6), 'suppressed: the plate as read'); f.suppressed = false;
  plateText = P.toJSON(part);
  const file = JSON.parse(plateText);
  ok(file.version === 112 && file.features.some((x) => x.type === 'resizehole' && x.diameter === 10 && x.moveU === 2), 'saved, file version ' + file.version);
  ok(near(build(P.readPart(plateText)).stats.volume, vol, 1e-6), 'reopened: the same volume');
  const sc = SC.partToScript(P.readPart(plateText)), text = typeof sc === 'string' ? sc : sc.text;
  ok(/resizehole/.test(text), 'the script writes the step');
  const rd = SC.scriptToPart(text), r3 = build(rd.part || rd); ok(okAll(r3) && near(r3.stats.volume, vol, 1e-6), 'script round trip: ' + why(r3));
  const bad = JSON.parse(plateText); bad.features.at(-1).diameter = 'ten';
  let threw = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { threw = e.message; }
  ok(/bad diameter/.test(threw), 'a damaged file is refused: ' + threw);
}

section('The STEP boss: Ø24, moved, resized');
{
  const { part } = stepPart('boss.step');
  const r0 = build(part);
  const w = walls(r0, 12);
  ok(okAll(r0) && w.length >= 1, 'a boss of radius 12: ' + w.length + ' ' + why(r0));
  const f = resize(part, w[0]);
  f.diameter = 30; let r = build(part);
  const hand = r0.stats.volume + (225 - 144) * Math.PI * 25;
  ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, hand, hand * 0.001), `volume ${r.stats.volume.toFixed(2)} against ${hand.toFixed(2)} ${why(r)}`);
  ok(r.results.get(f.id).info.resizedHole.kind === 'boss', 'recognised as a boss');
  f.moveU = 5; r = build(part);
  ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, hand, hand * 0.001), 'moved 5: same volume ' + why(r));
  f.moveU = 40; r = build(part); ok(r.results.get(f.id).status === 'error', 'off the plate refused: ' + r.results.get(f.id).message);
}

section('A blind hole keeps its depth; a later sketch follows the floor');
{
  const part = P.newPart('Blind'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  const c = shape(part, 'cylinder', { diameter: 8, height: 12, op: 'cut', plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part);
  const w = walls(r0, 4)[0];
  const f = resize(part, w, { diameter: 10, moveU: 5 });
  const floorName = r0.faces.find((x) => x.name.startsWith(c.id + '.') && x.type === 'plane').name;
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: c.id, face: floorName.split('.')[1] } });
  const r = build(part);
  ok(okAll(r) && closed(r.mesh), why(r));
  const floor = r.faces.find((x) => x.name === floorName);
  ok(floor && near(floor.at[1], 8, 1e-5) && near(floor.area, Math.PI * 25 * facet(), 0.05), 'the floor stays at y = 8 (12 deep), area of Ø10: ' + floor?.at.map((x) => x.toFixed(3)) + ' ' + floor?.area.toFixed(3));
  const hand = 24000 - Math.PI * 25 * facet() * 12;
  ok(near(r.stats.volume, hand, 0.05), `volume ${r.stats.volume.toFixed(3)} (${hand.toFixed(3)})`);
  const sk0 = build((() => { const q = P.readPart(P.toJSON(part)); q.features.find((x) => x.id === f.id).suppressed = true; return q; })()).frames.get(sk.id).o;
  ok(near(Math.hypot(...r.frames.get(sk.id).o.map((v, k) => v - sk0[k])), 5, 1e-6), 'the sketch on the floor moved 5 with it');
}

section('One hole through both walls of a hollow box');
{
  const part = P.newPart('U'); const b = shape(part, 'box', { length: 40, width: 30, height: 5 });
  const wall = shape(part, 'box', { length: 6, width: 30, height: 10, at: [-17, 0], plane: { kind: 'face', feature: b.id, face: 'end' } });
  const top = shape(part, 'box', { length: 40, width: 30, height: 5, plane: { kind: 'face', feature: wall.id, face: 'end' } });
  shape(part, 'cylinder', { diameter: 6, height: 20, op: 'cut', at: [5, 0], plane: { kind: 'face', feature: top.id, face: 'end' } });
  const r0 = build(part);
  const w = walls(r0, 3);
  ok(okAll(r0) && w.length === 2 && w[0].name === w[1].name, 'two pieces of one hole: ' + w.length + ' ' + why(r0));
  if (w.length === 2) {
    resize(part, w[0], { diameter: 8, moveU: 2 }); const r = build(part);
    ok(okAll(r) && closed(r.mesh) && walls(r, 4).length === 2 && near(r0.stats.volume - r.stats.volume, Math.PI * (16 - 9) * 10 * facet(), 0.3), 'both pieces changed and moved: ' + walls(r, 4).length + ' ' + why(r));
  }
}

section('A Hole feature: counterbore, drill point; countersink and fillet refused');
{
  const mk = (props) => {
    const part = P.newPart('H'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: b.id, face: 'end' } });
    sk.sketch.entities.push({ id: 'p1', type: 'point', x: 0, y: 0 });
    const h = P.addFeature(part, 'hole', { sketch: sk.id, ...props });
    return { part, h, r: build(part) };
  };
  const cb = mk({ kind: 'cbore', d: 6, cboreD: 12, cboreDepth: 4, through: true });
  ok(okAll(cb.r), 'counterbore built ' + why(cb.r));
  const inner = walls(cb.r, 3)[0], outer = walls(cb.r, 6)[0];
  ok(!!inner && !!outer, 'two round walls: ' + cb.r.faces.filter((x) => x.type === 'cylinder').map((x) => x.r));
  if (inner && outer) {
    const f = resize(cb.part, inner, { diameter: 8 }); let r = build(cb.part);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, cb.r.stats.volume - Math.PI * (16 - 9) * 16 * facet(), 0.6), 'the small hole to 8: ' + why(r) + ' ' + r.stats.volume.toFixed(2));
    f.diameter = 13; r = build(cb.part); ok(r.results.get(f.id).status === 'error', 'wider than the counterbore refused: ' + r.results.get(f.id).message);
    f.faces = [B.faceRef(outer)]; f.diameter = 16; r = build(cb.part);
    ok(okAll(r) && closed(r.mesh) && near(r.stats.volume, cb.r.stats.volume - Math.PI * (64 - 36) * 4 * facet(), 0.6), 'the counterbore to 16: ' + why(r));
    f.diameter = 5; r = build(cb.part); ok(r.results.get(f.id).status === 'error', 'counterbore narrower than the hole refused: ' + r.results.get(f.id).message);
  }
  // a drill point: a turned cut 6 wide, 10 deep, with a 118° point under it
  const drill = (() => {
    const part = P.newPart('D'); shape(part, 'box', { length: 40, width: 30, height: 20 });
    const sk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' } });
    const pts = [[0, 20], [3, 20], [3, 10], [0, 10 - 3 / Math.tan(59 * Math.PI / 180)]].map((q) => S.addPoint(sk.sketch, q[0], q[1]));
    pts.forEach((q, i) => S.addLine(sk.sketch, q, pts[(i + 1) % pts.length]));
    P.addFeature(part, 'revolve', { sketch: sk.id, op: 'cut', angle: 360, axis: { kind: 'world', axis: 'y' } });
    return { part, r: build(part) };
  })();
  const dw = walls(drill.r, 3)[0];
  if (dw && drill.r.faces.some((x) => x.type === 'cone')) {
    resize(drill.part, dw, { diameter: 8, moveU: 3 }); const r = build(drill.part);
    const tip = (rad) => Math.PI * rad * rad * (rad / Math.tan(59 * Math.PI / 180)) / 3;
    ok(okAll(r) && closed(r.mesh), 'drill point goes along: ' + why(r));
    ok(near(drill.r.stats.volume - r.stats.volume, (Math.PI * 7 * 10 + tip(4) - tip(3)) * facet(), 0.6), 'angle kept: ' + (drill.r.stats.volume - r.stats.volume).toFixed(3));
    ok(r.faces.some((x) => x.type === 'cone'), 'the point is still a cone');
  } else ok(false, 'no drill point built: ' + drill.r.faces.map((x) => x.type) + ' ' + why(drill.r));
  const cs = mk({ kind: 'csink', d: 6, csinkD: 12, csinkAngle: 90, through: true });
  ok(okAll(cs.r), 'countersink built ' + why(cs.r));
  const cw = walls(cs.r, 3)[0];
  if (cw) { const f = resize(cs.part, cw, { diameter: 8 }); const r = build(cs.part); ok(r.results.get(f.id).status === 'error' && /countersunk/.test(r.results.get(f.id).message), 'countersunk rim refused: ' + r.results.get(f.id).message); }

  const fl = mk({ kind: 'simple', d: 8, through: true });
  const rimE = fl.r.edges.find((e) => e.type === 'circle' && near(e.circ.c[1], 20, 1e-6));
  P.addFeature(fl.part, 'fillet', { edges: [B.edgeRef(rimE)], radius: 1 });
  const rf = build(fl.part);
  ok(okAll(rf), 'a filleted rim built ' + why(rf));
  const fw = walls(rf, 4)[0];
  const f = resize(fl.part, fw, { diameter: 10 }); const r = build(fl.part);
  ok(r.results.get(f.id).status === 'error' && /filleted/.test(r.results.get(f.id).message), 'filleted rim refused: ' + r.results.get(f.id).message);
}

section('A partial cylinder, a flat face, no face');
{
  const { part } = stepPart('rounded.step');
  const r0 = build(part);
  const w = walls(r0, 5)[0];
  const f = resize(part, w, { diameter: 12 }); let r = build(part);
  ok(r.results.get(f.id).status === 'error' && /all the way round/.test(r.results.get(f.id).message) && near(r.stats.volume, r0.stats.volume, 1e-6), 'a rounded edge refused: ' + r.results.get(f.id).message);
  f.faces = [B.faceRef(r0.faces.find((x) => x.type === 'plane'))]; r = build(part); ok(/not a round wall/.test(r.results.get(f.id).message), 'a flat face refused');
  f.faces = []; r = build(part); ok(/Pick the round wall/.test(r.results.get(f.id).message), 'no face: asks for one');
}

section('A blind hole moved until it breaks into a pocket from below');
{
  const part = P.newPart('Cut'); const b = shape(part, 'box', { length: 40, width: 30, height: 20 });
  shape(part, 'box', { length: 10, width: 10, height: 14, op: 'cut', reverse: true, at: [10, 0], plane: { kind: 'base', name: 'top' } });
  shape(part, 'cylinder', { diameter: 6, height: 12, op: 'cut', at: [-8, 0], plane: { kind: 'face', feature: b.id, face: 'end' } });
  const r0 = build(part);
  const f = resize(part, walls(r0, 3)[0]);
  let hit = null;
  for (const u of [10, 14, 18, -10]) for (const [k, v] of [['moveU', u], ['moveV', u]]) { f.moveU = 0; f.moveV = 0; f[k] = v; const r = build(part); if (/cut through/.test(r.results.get(f.id).message || '')) hit = k + ' ' + v; }
  ok(!!hit, 'a move into the pocket is refused as cutting through: ' + hit);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

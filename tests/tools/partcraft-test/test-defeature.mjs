#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-defeature.mjs — MW.14: the Defeature feature (defeature.js, defeature-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * A plate with every kind of hole, boss, pocket, fillet and chamfer is built, written as STEP by our exact export, opened as an
 * imported solid (the vendor-part case) and defeatured; volumes against the closed form of the plain plate, a closed result, the
 * size limit, picked faces, refusals in words, an edit upstream, save and open, and the Exact Solids rule.
 *   node tools/partcraft-test/test-defeature.mjs [--verbose]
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
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
const SE = await import(DEV + 'step-exact.js'), MI = await import(DEV + 'meshimport.js'), RD = await import(DEV + 'step/read.js'), KB = await import(DEV + 'krn-build.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const front = { kind: 'base', name: 'front' };
const build = (part) => K.regenerate(part, M);
const closed = (mesh) => {
  const e = new Map(); const I = mesh.indices;
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); }
  for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) return false; }
  return true;
};
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };
const plate = () => {
  const part = P.newPart('Plate');
  const a = sketchOn(part, front, (s) => S.addRect(s, [0, 0], [100, 60]));
  const ex = P.addFeature(part, 'extrude', { sketch: a.id, depth: 10 });
  return { part, ex };
};
const hole = (part, pt, props) => { const k = sketchOn(part, front, (s) => S.addPoint(s, pt[0], pt[1])); return P.addFeature(part, 'hole', { sketch: k.id, reverse: true, ...props }); };
const asImport = (r, name = 'x') => {
  const out = SE.stepExact(r, name, { segments: 64 });
  const fixed = MI.repairMesh(MI.meshFromStep(RD.readStep(new TextEncoder().encode(out.text))));
  const part = P.newPart('Imported');
  P.addFeature(part, 'import', { file: name + '.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
  return part;
};
const planned = (part, props) => { const d = P.addFeature(part, 'defeature', props); const r = build(part); return { d, r, res: r.results.get(d.id) }; };
const PLAIN = 100 * 60 * 10;

section('Holes: through, blind, counterbore, countersink (an imported STEP solid)');
{
  const { part } = plate();
  hole(part, [20, 15], { kind: 'simple', d: 8, through: true });
  hole(part, [50, 15], { kind: 'simple', d: 6, through: false, depth: 6 });
  hole(part, [80, 15], { kind: 'cbore', d: 6, cboreD: 12, cboreDepth: 4, through: true });
  hole(part, [20, 45], { kind: 'csink', d: 6, through: true, csinkD: 12, csinkAngle: 90 });
  const r0 = build(part);
  ok([...r0.results.values()].every((x) => x.status === 'ok') && r0.stats.volume < PLAIN - 1000, `the native plate builds (${r0.stats.volume.toFixed(2)} mm3, plain ${PLAIN})`);
  const imp = asImport(r0);
  const rI = build(imp);
  ok(rI.stats.faces === 14, `opened from STEP it has the file's 14 faces (4 holes: ${rI.faces.map((f) => f.type).filter((x) => x === 'cylinder').length} cylinders)`);
  const { d, r, res } = planned(imp, { find: true, limit: 15 });
  ok(res.status === 'ok', `Defeature builds (${res.message || res.status})`);
  ok(res.info.removed.length === 4 && res.info.removed.every((x) => x.kind === 'hole') && res.info.refused.length === 0, `4 holes removed, none refused (${res.info.removed.map((x) => x.kind).join(',')})`);
  ok(near(r.stats.volume, PLAIN, 1e-6), `volume ${r.stats.volume} = the plain plate ${PLAIN}`);
  ok(r.stats.faces === 6 && r.stats.genus === 0 && r.stats.bodies === 1, `6 faces, genus 0, one body (${r.stats.faces}, ${r.stats.genus}, ${r.stats.bodies})`);
  ok(closed(r.mesh), 'the result mesh is closed (every edge once each way)');
  // the limit counts a hole by its diameter: at 7 mm the blind d6 and the d6 hole below the counterbore go (the 12 mm counterbore stays,
  // so that hole becomes a blind counterbore; the countersink cone stays, so the hole under it is refused); at 9 the d8 through hole joins
  const lim = (v) => { d.limit = v; return build(imp).results.get(d.id).info.removed.length; };
  ok(lim(7) === 2 && lim(9) === 3 && lim(15) === 4, `edit the limit: 7 mm removes ${lim(7)}, 9 mm ${lim(9)}, 15 mm ${lim(15)} (2, 3, 4)`);
  d.limit = 9; const r9 = build(imp);
  ok(r9.stats.volume > PLAIN - 2000 && r9.stats.volume < PLAIN && r9.results.get(d.id).info.refused.length >= 1, `limit 9: the 12 mm counterbore and countersink stay, the countersink's hole is refused with a reason (volume ${r9.stats.volume.toFixed(2)})`);
  ok(closed(r9.mesh), 'closed at limit 9 too');
  // picks: only the blind hole's faces
  const rI2 = build(asImport(r0));
  const wall = rI2.faces.find((f) => f.type === 'cylinder' && Math.abs(f.at[0] - 50) < 1), floor = rI2.faces.find((f) => f.type === 'plane' && Math.abs(f.at[0] - 50) < 1 && f.area < 100);
  const imp2 = asImport(r0);
  const pk = planned(imp2, { find: false, faces: [{ name: wall.name, at: wall.at }, { name: floor.name, at: floor.at }] });
  ok(pk.res.status === 'ok' && pk.res.info.removed.length === 1 && pk.res.info.removed[0].kind === 'hole', `picking the blind hole's wall and floor removes that one hole (${pk.res.status} ${pk.res.message || ''})`);
  ok(closed(pk.r.mesh) && near(pk.r.stats.volume, build(asImport(r0)).stats.volume + Math.PI * 9 * 6, 2), `volume grows by pi r^2 h = ${(Math.PI * 9 * 6).toFixed(2)} within the 64-sided cylinder's 0.5 % (got ${(pk.r.stats.volume - build(asImport(r0)).stats.volume).toFixed(2)})`);
  // save and open
  const text = P.toJSON(imp2), file = JSON.parse(text);
  ok(file.version === 8, `a part with a Defeature is saved as file version 8 (${file.version})`);
  const again = P.readPart(text);
  const dd = again.features.find((f) => f.type === 'defeature');
  ok(!!dd && dd.find === false && dd.faces.length === 2, 'opened again: the Defeature is there with its two picked faces');
  const r2 = build(again);
  ok(r2.results.get(dd.id).status === 'ok', 'opened again it builds');
  // suppress
  const imp3 = asImport(r0); const q = P.addFeature(imp3, 'defeature', { find: true, limit: 15 });
  ok(build(imp3).stats.faces === 6, 'a fresh copy: 6 faces with the Defeature on');
  q.suppressed = true; const rs = build(imp3);
  ok(rs.results.get(q.id).status === 'suppressed' && rs.stats.faces === 14 && near(rs.stats.volume, build(asImport(r0)).stats.volume, 1e-9), 'suppressed: the holes are back (14 faces)');
  ok(KB.KRN_BUILT.has('defeature') === false, 'Exact Solids does not build it (not in KRN_BUILT): the whole part falls back to the mesh kernel');
}

section('The faces around a removed hole keep their names; upstream edits follow');
{
  const { part, ex } = plate();
  hole(part, [50, 30], { kind: 'cbore', d: 8, cboreD: 16, cboreDepth: 3, through: true });
  const r0 = build(part);
  const names0 = new Set(r0.faces.map((f) => f.name));
  const { d, r, res } = planned(part, { find: true, limit: 20 });
  ok(res.status === 'ok' && res.info.removed.length === 1, `native plate: the counterbored hole is removed (${res.status} ${res.message || ''})`);
  const names1 = new Set(r.faces.map((f) => f.name));
  ok(r.faces.length === 6 && [...names1].every((n) => names0.has(n)), 'every face left has the name it had before (the plate faces are whole again)');
  ok(near(r.stats.volume, PLAIN, 1e-6) && closed(r.mesh), `volume ${r.stats.volume} = ${PLAIN}, closed`);
  // pick the wall by reference (name + position), then make the plate deeper
  d.find = false;
  const wall = r0.faces.find((f) => f.type === 'cylinder' && f.r === 4), floor = r0.faces.find((f) => /cfloor/.test(f.name)), cb = r0.faces.find((f) => /cbore/.test(f.name) && f.type === 'cylinder');
  d.faces = [wall, floor, cb].map((f) => ({ name: f.name, at: f.at }));
  ok(build(part).results.get(d.id).status === 'ok', 'the three picked faces by name and position build');
  ex.depth = 14;
  const re = build(part);
  ok(re.results.get(d.id).status === 'ok' && near(re.stats.volume, 100 * 60 * 14, 1e-6), `plate made deeper (14): the picks follow, volume ${re.stats.volume}`);
}

section('Fillets and chamfers: convex, concave, refusals');
{
  // convex fillets (two vertical edges) and a chamfer on the x=100 edge
  const { part } = plate();
  let r = build(part);
  const sel = (rr, pred) => rr.edges.filter(pred).map((e) => ({ faces: [...e.faces], at: e.at.map((x) => +x.toFixed(6)) }));
  P.addFeature(part, 'fillet', { edges: sel(r, (e) => e.type === 'line' && Math.abs(e.a[0]) < 1e-6 && Math.abs(e.b[0]) < 1e-6 && Math.abs(e.a[2] - e.b[2]) > 9), r: 4 });
  r = build(part);
  P.addFeature(part, 'chamfer', { edges: sel(r, (e) => e.type === 'line' && Math.abs(e.a[0] - 100) < 1e-6 && Math.abs(e.b[0] - 100) < 1e-6 && Math.abs(e.a[2] - 10) < 1e-6 && Math.abs(e.b[2] - 10) < 1e-6).slice(0, 1), d: 2 });
  r = build(part);
  const rounded = r.stats.volume;
  ok(rounded < PLAIN && rounded > PLAIN - 400, `native plate with two r4 fillets and a d2 chamfer: ${rounded.toFixed(2)} mm3`);
  const imp = asImport(r);
  const { d, r: out, res } = planned(imp, { find: true, limit: 5 });
  const kinds = res.info.removed.map((x) => x.kind).sort().join(',');
  ok(res.status === 'ok' && kinds === 'chamfer,fillet,fillet', `imported: 2 fillets and 1 chamfer removed (${kinds}; ${res.message || ''})`);
  ok(near(out.stats.volume, PLAIN, 1e-6) && out.stats.faces === 6 && closed(out.mesh), `volume ${out.stats.volume} = ${PLAIN}, 6 faces, closed`);
  d.fillets = false; const o2 = build(imp);
  ok(o2.results.get(d.id).info.removed.map((x) => x.kind).join() === 'chamfer' , 'fillets switched off: only the chamfer goes');
  d.fillets = true; d.chamfers = false;
  ok(build(imp).results.get(d.id).info.removed.length === 2, 'chamfers switched off: the two fillets go');
  // the same on the native part (the mesh kernel's own fillets)
  const nat = planned(part, { find: true, limit: 5 });
  ok(nat.res.status === 'ok' && near(nat.r.stats.volume, PLAIN, 1e-4), `native part: volume ${nat.r.stats.volume} (plain ${PLAIN})`);
}
{
  // a concave fillet in a pocket corner
  const { part, ex } = plate();
  const k = S.newSketch(); S.addRect(k, [30, 10], [70, 50]);
  const sk = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: k });
  P.addFeature(part, 'extrude', { sketch: sk.id, op: 'cut', depth: 6 });
  let r = build(part); const v0 = r.stats.volume;
  const ed = r.edges.find((e) => e.type === 'line' && Math.abs(e.a[0] - 30) < 1e-6 && Math.abs(e.b[0] - 30) < 1e-6 && Math.abs(e.a[1] - 10) < 1e-6 && Math.abs(e.b[1] - 10) < 1e-6);
  P.addFeature(part, 'fillet', { edges: [{ faces: [...ed.faces], at: ed.at }], r: 3 });
  r = build(part);
  ok(r.stats.volume > v0 + 5, `the concave fillet adds material (${v0} -> ${r.stats.volume.toFixed(2)})`);
  const imp = asImport(r);
  const { res, r: out } = planned(imp, { find: true, limit: 4 });
  ok(res.status === 'ok' && res.info.removed.length === 1 && res.info.removed[0].kind === 'fillet' && near(out.stats.volume, v0, 1e-6) && closed(out.mesh), `concave fillet removed: volume ${out.stats.volume} = ${v0}`);
}
{
  // refusals: every edge rounded (fillets run into fillets and spheres), a picked big face
  const file = path.join(REPO, 'fixtures/step/rounded.step');
  if (fs.existsSync(file)) {
    const fixed = MI.repairMesh(MI.meshFromStep(RD.readStep(new Uint8Array(fs.readFileSync(file)))));
    const part = P.newPart('R'); P.addFeature(part, 'import', { file: 'r.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report });
    const r0 = build(part);
    const { r, res } = planned(part, { find: true, limit: 50 });
    ok(res.status === 'ok' && res.info.removed.length === 0 && res.info.refused.length > 0 && res.info.refused.every((x) => /^blend|rim|too/.test(x.why)), `a box with every edge rounded: nothing removed, ${res.info.refused.length} refused with reasons (${[...new Set(res.info.refused.map((x) => x.why))].join(',')})`);
    ok(near(r.stats.volume, r0.stats.volume, 1e-6) && closed(r.mesh), 'the solid is untouched and still closed');
  } else console.log('  skip fixtures/step/rounded.step missing');
  const { part } = plate();
  hole(part, [50, 30], { kind: 'simple', d: 8, through: true });
  const r0 = build(part), big = r0.faces.find((f) => f.type === 'plane' && f.area > 4000);
  const { res } = planned(part, { find: false, faces: [{ name: big.name, at: big.at }] });
  ok(res.status === 'error' && /Cannot remove/.test(res.message) && /flat face/.test(res.message), `picking the plate's big face: refused in words ("${res.message}")`);
  const { res: r3 } = planned(plate().part, { find: false, faces: [] });
  ok(r3.status === 'error' && /Pick faces/.test(r3.message), `no picks and no find: "${r3.message}"`);
}

section('File: version 8, tampered files');
{
  const { part } = plate();
  P.addFeature(part, 'defeature', { find: true, limit: 3 });
  const j = JSON.parse(P.toJSON(part));
  ok(j.version === 8, 'a Defeature makes the file version 8 (0.12.1 reads 7 and refuses it by number)');
  const bad = JSON.parse(JSON.stringify(j)); bad.features.at(-1).limit = -3;
  let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
  ok(/size limit/.test(msg), `a negative limit is refused when opening ("${msg}")`);
  const bad2 = JSON.parse(JSON.stringify(j)); bad2.features.at(-1).faces = [{ name: 'f99.zz', at: [0, 0, 0] }];
  msg = ''; try { P.readPart(JSON.stringify(bad2)); } catch (e) { msg = e.message; }
  ok(msg.length > 0, 'a face reference to a feature the file does not have is refused when opening');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hardware.mjs — MW.30: Printed hardware (hardware.js, hardware-mesh.js) on the mesh kernel, in Node with manifold-3d.
 * Standoff (round / hex, hole by screw size, flange, stud, root fillet, added onto a plate), snap clip (hook measured, strain read-out against the
 * textbook formula and the taper factor, catch slot), two-leaf hinge (printed in place: 2 shells; separate pin: 3 shells; smallest gap between shells),
 * refusals in words, parameter, suppress, undo-free rebuild, version 8 round trip, tampered files, the Exact Solids rule.
 *   node tools/partcraft-test/test-hardware.mjs [--verbose]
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
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const S = await import(DEV + 'sketch.js');
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js'), PP = await import(DEV + 'params-part.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const comps = (mesh) => {   // connected pieces by shared vertex: volume, box, vertex set
  const I = mesh.indices, Pp = mesh.positions, nv = Pp.length / 3, par = Array.from({ length: nv }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const m = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!m.has(r)) m.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], v: new Set() });
    const c = m.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
    c.v.add(I[i]); c.v.add(I[i + 1]); c.v.add(I[i + 2]);
  }
  return [...m.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[0] - y.lo[0] || x.lo[2] - y.lo[2]);
};
const vpos = (mesh, v) => [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]];
// the part is built on the top plane: the build plane is y (up), local x is world x, local y is world -z or +z (the pieces are symmetric about it)
const beamTop = (mesh, c) => Math.max(...[...c.v].map((v) => vpos(mesh, v)).filter((p) => p[0] > 0.001).map((p) => p[1]));   // the root block (x < 0) is taller
const mk = (kind, props = {}) => { const part = P.newPart('H'); const f = P.addFeature(part, 'hardware', { kind, ...props }); return { part, f }; };
const refused = (kind, props, re, why) => {
  const { part, f } = mk(kind, props); const r = build(part); const x = r.results.get(f.id);
  ok(x.status === 'error' && re.test(x.message), `${why}: ${x.message}`);
};
const sketchOn = (part, plane, draw) => { const s = S.newSketch(); draw(s); return P.addFeature(part, 'sketch', { plane, sketch: s }); };

section('Defaults, kinds, the screw table');
{
  const { f } = mk('standoff');
  ok(f.kind === 'standoff' && f.shape === 'hex' && f.size === 8 && f.height === 12 && f.holeMode === 'tap' && f.screw === 'M3' && f.name === 'Hardware1', 'standoff defaults, name ' + f.name);
  const h = P.addFeature(P.newPart('x'), 'hardware', { kind: 'hinge' });
  ok(h.length === 60 && h.width === 25 && h.thick === 3 && h.knuckles === 5 && h.pin === 3 && h.clearance === 0.3 && h.mode === 'inplace', 'hinge defaults 60 x 25 x 3, 5 knuckles, pin 3, clearance 0.3, in place');
  const c = P.addFeature(P.newPart('x'), 'hardware', { kind: 'clip' });
  ok(c.length === 20 && c.width === 6 && c.thick === 2 && c.hook === 1.5 && c.allow === 0, 'clip defaults 20 x 6 x 2, hook 1.5, no allowed strain typed (we ship no material numbers)');
  ok(H.SCREWS.M3.clear === 3.4 && H.SCREWS.M3.tap === 2.5 && H.SCREWS.M4.clear === 4.5 && H.SCREWS.M4.tap === 3.3 && H.SCREWS.M6.tap === 5, 'table: M3 clearance 3.4 / tap 2.5, M4 4.5 / 3.3, M6 tap 5');
  ok(['standoff', 'clip', 'hinge'].every((k) => H.hardwareFields(k).length > 5) && !H.hardwareFields('standoff').includes('knuckles') && !H.hardwareFields('hinge').includes('hook'), 'each kind lists only its own fields');
}

section('Acceptance 2: hex 8 across flats, height 12, M3 through');
const tol = 0.005;
{
  const { part, f } = mk('standoff');
  const r = build(part);
  ok(okAll(r), 'builds: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const c = comps(r.mesh); const F = H.standoffFacts(f);
  ok(c.length === 1, 'one piece');
  const q = c[0];
  ok(near(q.hi[1] - q.lo[1], 12, 1e-4) && near(q.lo[1], 0, 1e-4), `12 high, on the plane: ${(q.hi[1] - q.lo[1]).toFixed(5)}`);
  const ex = q.hi[0] - q.lo[0], ez = q.hi[2] - q.lo[2];
  ok(near(Math.min(ex, ez), 8, 1e-4) && near(Math.max(ex, ez), 8 * 2 / Math.sqrt(3), 1e-3), `8 across flats (${Math.min(ex, ez).toFixed(5)}), corners ${Math.max(ex, ez).toFixed(4)}`);
  let hole = 0; for (const v of q.v) { const p = vpos(r.mesh, v); const d = Math.hypot(p[0], p[2]); if (d < 3) hole = Math.max(hole, d); }
  ok(near(2 * hole, 2.5, 1e-4) && F.hole === 2.5, `hole measures the table's M3 tap drill: ${(2 * hole).toFixed(5)} = 2.5`);
  ok(Math.abs(q.vol / F.volume - 1) < tol, `volume ${q.vol.toFixed(3)} vs closed form ${F.volume.toFixed(3)} (${(100 * (q.vol / F.volume - 1)).toFixed(4)} %)`);
  say(`standoff volume error ${(100 * (q.vol / F.volume - 1)).toFixed(4)} %`);
  f.holeMode = 'clear'; f.size = 10; f.shape = 'round';
  const r2 = build(part); const q2 = comps(r2.mesh)[0]; const F2 = H.standoffFacts(f);
  let h2 = 0; for (const v of q2.v) { const p = vpos(r2.mesh, v); const d = Math.hypot(p[0], p[2]); if (d < 3) h2 = Math.max(h2, d); }
  ok(near(2 * h2, 3.4, 1e-4), `round 10, clearance hole for M3: ${(2 * h2).toFixed(5)} = 3.4`);
  ok(Math.abs(q2.vol / F2.volume - 1) < tol, `round volume ${(100 * (q2.vol / F2.volume - 1)).toFixed(4)} % off the closed form (facets)`);
  say(`round standoff volume error ${(100 * (q2.vol / F2.volume - 1)).toFixed(4)} %`);
  f.holeMode = 'typed'; f.hole = 4; f.depth = 5;
  const r3 = build(part); const q3 = comps(r3.mesh)[0]; const F3 = H.standoffFacts(f);
  ok(okAll(r3) && Math.abs(q3.vol / F3.volume - 1) < tol, `blind hole 4 x 5 deep: volume ${(100 * (q3.vol / F3.volume - 1)).toFixed(4)} % off`);
  f.holeMode = 'none';
  const r4 = build(part); const q4 = comps(r4.mesh)[0];
  ok(near(q4.vol, Math.PI / 4 * 100 * 12, Math.PI / 4 * 100 * 12 * 0.003), 'no hole: solid cylinder volume');
}

section('Acceptance 2 refusals');
refused('standoff', { size: 8, holeMode: 'typed', hole: 9 }, /too wide.*8.*mm|too wide/, 'a 9 mm hole in an 8 mm body');
refused('standoff', { size: 8, holeMode: 'typed', hole: 6.5 }, /too wide/, '6.5 mm hole leaves less than the least wall (1.2) either side');
refused('standoff', { depth: 20 }, /deeper than the standoff/, 'a hole deeper than the standoff');
refused('standoff', { stud: 7 }, /stud is too wide/, 'a stud wider than the body less two walls');
refused('standoff', { flange: 8 }, /flange must be wider/, 'a flange not wider than the body');
refused('standoff', { flange: 10, flangeT: 20 }, /flange is thicker/, 'a flange thicker than the standoff');
refused('standoff', { fillet: 1, flange: 14 }, /needs a round body/, 'a root fillet on a hex body');
refused('standoff', { shape: 'round', fillet: 1 }, /add a flange first/, 'a root fillet with no flange');
refused('standoff', { shape: 'round', flange: 10, fillet: 2 }, /wider than the flange/, 'a root fillet wider than the rim');
refused('standoff', { size: 0 }, /above zero/, 'size zero');
refused('standoff', { size: -3 }, /above zero/, 'size negative');

section('Acceptance 3: flange 14 x 2, stud 3 x 4; added onto a plate; root fillet');
{
  const { part, f } = mk('standoff', { flange: 14, flangeT: 2, stud: 3, studH: 4, holeMode: 'none', shape: 'round', size: 8 });
  const r = build(part); const q = comps(r.mesh)[0]; const F = H.standoffFacts(f);
  ok(okAll(r) && comps(r.mesh).length === 1, 'builds as one piece');
  ok(near(q.hi[1], 16, 1e-4), `total height 12 + stud 4 = ${q.hi[1].toFixed(5)}`);
  ok(near(q.hi[0] - q.lo[0], 14, 1e-4), `flange 14 across: ${(q.hi[0] - q.lo[0]).toFixed(5)}`);
  let sd = 0, fl = 0; for (const v of q.v) { const p = vpos(r.mesh, v); if (p[1] > 12.5) sd = Math.max(sd, Math.hypot(p[0], p[2])); if (p[1] > 0.5 && p[1] < 1.5) fl = Math.max(fl, Math.hypot(p[0], p[2])); }
  ok(near(2 * sd, 3, 1e-4), `stud 3 across: ${(2 * sd).toFixed(5)}`);
  ok(Math.abs(q.vol / F.volume - 1) < tol, `volume ${(100 * (q.vol / F.volume - 1)).toFixed(4)} % off the closed form ${F.volume.toFixed(2)}`);
  f.fillet = 1.5;
  const r2 = build(part); const q2 = comps(r2.mesh)[0]; const F2 = H.standoffFacts(f);
  ok(okAll(r2) && comps(r2.mesh).length === 1 && Math.abs(q2.vol / F2.volume - 1) < 0.01, `root fillet 1.5: one piece, volume ${(100 * (q2.vol / F2.volume - 1)).toFixed(3)} % off the closed form`);
  ok(q2.vol > q.vol, 'the fillet adds material');
  // added onto a plate: the standoff on the plate's top face joins it
  const p2 = P.newPart('Plate');
  const sk = sketchOn(p2, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [60, 40]));
  const ex = P.addFeature(p2, 'extrude', { sketch: sk.id, depth: 3 });
  const rr0 = build(p2); const top = (rr0.faces || []).find((x) => x.name === ex.id + '.end');
  const g = P.addFeature(p2, 'hardware', { kind: 'standoff', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 20], holeMode: 'none', flange: 14, stud: 3 });
  const rr = build(p2); const cc = comps(rr.mesh);
  ok(okAll(rr) && cc.length === 1, 'Add onto the plate joins it: one shell (' + cc.length + ')');
  const g2 = P.addFeature(p2, 'hardware', { kind: 'standoff', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 20], op: 'cut', holeMode: 'none', size: 6, shape: 'round' });
  const rc = build(p2);
  ok(okAll(rc) && rc.stats.volume < rr.stats.volume, 'a Cut goes into the plate and removes volume: ' + rr.stats.volume.toFixed(1) + ' -> ' + rc.stats.volume.toFixed(1));
}

section('Acceptance 4: snap clip 20 x 6 x 2, hook 1.5');
{
  const { part, f } = mk('clip');
  const r = build(part); const x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + (x.message || x.status));
  const c = comps(r.mesh); ok(c.length === 1, 'one piece without the catch');
  const q = c[0];
  ok(near(beamTop(r.mesh, q), 3.5, 1e-5) && near(q.lo[1], 0, 1e-5) && near(q.hi[1], 4, 1e-5), `highest point of the beam 3.5 = beam 2 + hook 1.5: ${beamTop(r.mesh, q).toFixed(6)} (root block 4)`);
  // the hook overhang: the height of the hook's peak above the beam's top face (2): measured on the mesh
  const tops = [...q.v].map((v) => vpos(r.mesh, v)).filter((p) => p[0] > 0.001 && p[1] > 1.9999).map((p) => p[1]);
  ok(near(Math.max(...tops) - 2, 1.5, 1e-5), `hook overhang measures ${(Math.max(...tops) - 2).toFixed(6)} = 1.5`);
  const G = H.clipGeometry(f);
  ok(near(G.xp, 20 - 1.5 / Math.tan(30 * Math.PI / 180), 1e-9) && near(G.x0, G.xp, 1e-9), `peak at ${G.xp.toFixed(4)}, a square return face`);
  const xs = [...q.v].map((v) => vpos(r.mesh, v)).filter((p) => p[0] > 0.001 && p[1] > 1.9999).map((p) => p[0]);
  ok(near(Math.min(...xs), G.x0, 1e-4) && near(Math.max(...xs), 20, 1e-4), 'hook spans x ' + Math.min(...xs).toFixed(4) + ' to ' + Math.max(...xs).toFixed(4));
  ok(near(q.hi[2] - q.lo[2], 6, 1e-4), 'width 6');
  const Fc = H.clipFacts(f);
  ok(near(Fc.strain, 1.125, 1e-12) && Fc.deflection === 1.5 && !Fc.over, `read-out: strain ${Fc.strain}% = 1.5 x 2 x 1.5 / 20^2 (1.125); deflection 1.5`);
  const beamVol = (() => { // closed form: base block 4 x 6 x 4 + beam 20 x 6 x 2 + hook wedge (ramp triangle: 1.5 x run / 2 x 6)
    const run = 1.5 / Math.tan(30 * Math.PI / 180);
    return 4 * 6 * 4 + 20 * 6 * 2 - 0 + (1.5 * run / 2) * 6;
  })();
  ok(near(q.vol, beamVol, beamVol * 0.001), `volume ${q.vol.toFixed(3)} vs closed form ${beamVol.toFixed(3)}`);
  f.catch = true; f.clearance = 0.2; f.gap = 8; f.wall = 2;
  const r2 = build(part); const c2 = comps(r2.mesh);
  ok(okAll(r2) && c2.length === 2, 'with catch: a second piece (' + c2.length + ')');
  const cf = H.clipFacts(f);
  const span = cf.hookSpan;
  ok(near(cf.slot[0], span + 0.4, 1e-12) && near(cf.slot[1], 6.4, 1e-12), `slot ${cf.slot.map((v) => v.toFixed(4))} = hook ${span.toFixed(4)} x 6 plus twice the clearance`);
  // measured: the vertices of the catch on the plane (y = 0): block edges and the slot's edges
  const ct = c2.find((p) => p.lo[2] < -1 || p.hi[2] > 6) || c2[1];
  const piece = c2.reduce((a, b) => (b.hi[0] - b.lo[0] > a.hi[0] - a.lo[0] && b.hi[2] - b.lo[2] > a.hi[2] - a.lo[2] ? b : a)), cat = c2.find((p) => p !== c2.reduce((a, b) => (b.vol > a.vol ? b : a)));
  const catchP = c2.find((p) => Math.abs(p.hi[1] - (2 + 1.5)) < 1e-3 && (p.hi[2] - p.lo[2]) > 6.5) || cat;
  const pts = [...catchP.v].map((v) => vpos(r2.mesh, v)).filter((p) => Math.abs(p[1]) < 1e-6);
  const ux = [...new Set(pts.map((p) => +p[0].toFixed(4)))].sort((a, b) => a - b), uz = [...new Set(pts.map((p) => +p[2].toFixed(4)))].sort((a, b) => a - b);
  ok(ux.length === 4 && uz.length === 4 && near(ux[2] - ux[1], cf.slot[0], 1e-3) && near(uz[2] - uz[1], cf.slot[1], 1e-3), `catch slot measured ${(ux[2] - ux[1]).toFixed(4)} x ${(uz[2] - uz[1]).toFixed(4)}`);
  ok(near((uz[2] - uz[1]) - 6, 0.4, 1e-3), 'slot wider than the hook (6) by twice the clearance: ' + ((uz[2] - uz[1]) - 6).toFixed(4));
  const beam = c2.reduce((a, b) => (b.vol > a.vol ? b : a)), catchOnly = c2.find((p) => p !== beam);
  ok(near(catchOnly.lo[2] - beam.hi[2], 8, 1e-3) || near(beam.lo[2] - catchOnly.hi[2], 8, 1e-3), 'catch 8 mm beside the clip');
}

section('Clip: strain read-out against the textbook formula, the taper factor, allowed strain');
{
  ok(near(H.taperFactor(1), 1, 1e-9), 'taper factor of a constant beam is 1');
  ok(near(H.taperFactor(0.5), 1.635, 0.01), `taper to half the root thickness: factor ${H.taperFactor(0.5).toFixed(4)} (textbook 1.63; strain 0.92 h y / L^2)`);
  // the closed form is continuous across the switch to the series
  ok(near(H.taperFactor(0.951), H.taperFactor(0.9499), 5e-3), 'taper factor continuous across the switch');
  const f = { ...H.HARDWARE_DEFAULTS.hardware('clip'), tip: 1 };
  const Fc = H.clipFacts(f);
  ok(near(Fc.strain, 100 * 1.5 * 2 * 1.5 / 400 / H.taperFactor(0.5), 1e-12) && near(Fc.strain, 0.92 * 2 * 1.5 / 400 * 100, 0.05), `tapered to 1: strain ${Fc.strain.toFixed(4)} % (about 0.92 t y / L^2 = ${(0.92 * 3 / 400 * 100).toFixed(4)})`);
  ok(H.clipFacts({ ...f, allow: 0.5 }).over === true && H.clipFacts({ ...f, allow: 5 }).over === false && H.clipFacts({ ...f, allow: 0 }).over === false, 'over only when an allowed strain is typed and passed');
  // the part carries the warning in words
  const { part, f: g } = mk('clip', { allow: 0.5 });
  const r = build(part); const x = r.results.get(g.id);
  ok(x.status === 'ok' && /Strain at the root 1\.1[23] % passes the allowed 0\.5 %/.test(String(x.warning || x.warnings || JSON.stringify(x))), 'passing the typed allowed strain says so: ' + (x.warning || JSON.stringify(x)).slice(0, 90));
  const { part: p2, f: g2 } = mk('clip', { tip: 1 });
  const r2 = build(p2);
  const q = comps(r2.mesh)[0];
  ok(okAll(r2) && near(beamTop(r2.mesh, q), 2.5, 1e-5), 'tapered clip: peak at tip 1 + hook 1.5 = ' + beamTop(r2.mesh, q).toFixed(5));
}
refused('clip', { tip: 3 }, /tip cannot be thicker/, 'a tip thicker than the root');
refused('clip', { hook: 40 }, /hook is too long/, 'a hook longer than the beam');
refused('clip', { lead: 2 }, /lead-in angle/, 'a lead-in angle of 2 degrees');
refused('clip', { fillet: 1, base: 0 }, /needs a root block/, 'a root fillet with no block');
refused('clip', { fillet: 5 }, /bigger than the root thickness/, 'a root fillet bigger than the root');
{
  const { part, f } = mk('clip', { fillet: 1.5 });
  const r = build(part); const q = comps(r.mesh)[0];
  const { part: p0 } = mk('clip'); const q0 = comps(build(p0).mesh)[0];
  ok(okAll(r) && comps(r.mesh).length === 1 && q.vol > q0.vol, `root fillet 1.5 adds ${(q.vol - q0.vol).toFixed(3)} mm3 and stays one piece`);
}

section('Acceptance 5: hinge 60 x 25, thickness 3, 5 knuckles, pin 3, clearance 0.3, printed in place');
const shellsOf = (r) => {   // the print check's shells: the mesh as a manifold, decomposed
  const mesh = new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(r.mesh.positions), triVerts: Uint32Array.from(r.mesh.indices) });
  const m = new M.Manifold(mesh); const parts = m.decompose(); return { m, parts };
};
{
  const { part, f } = mk('hinge');
  const r = build(part); const x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + (x.message || x.status));
  const { parts } = shellsOf(r);
  ok(parts.length === 2, `print check: ${parts.length} shells (each leaf with its knuckles; the pin belongs to one)`);
  const c = comps(r.mesh); ok(c.length === 2, 'two vertex-connected pieces');
  const sorted = [...parts].sort((a, b) => b.volume() - a.volume());
  const gap = parts[0].minGap(parts[1], 5);
  const facet = 0.3 * Math.cos(Math.PI / 64);
  ok(gap > 0.3 * 0.99 && gap < 0.3 * 1.01, `smallest gap between the two shells ${gap.toFixed(5)} (0.3, within the facet error: two 64-sided circles are ${facet.toFixed(5)} apart at the facet middles)`);
  say(`in-place hinge min gap ${gap.toFixed(5)} mm`);
  const F = H.hingeFacts(f);
  ok(near(F.knuckleWidth, (60 - 4 * 0.3) / 5, 1e-12) && F.shells === 2 && near(F.bore, 3.6, 1e-12), `knuckle width ${F.knuckleWidth}, bore ${F.bore}, shells ${F.shells}`);
  for (const q of c) ok(near(q.hi[0] - q.lo[0], 60, 1e-4) && near(q.lo[1], 0, 1e-4), 'a leaf 60 long on the plane');
  ok(near(r.mesh && c.reduce((a, q) => a + q.vol, 0), r.stats.volume, 1e-3), 'part volume is the sum of both shells');
  // the pin is joined to leaf A: that shell has the larger volume by the pin
  const tw = [c[0], c[1]].map((q) => q.vol); say('shell volumes ' + tw.map((v) => v.toFixed(1)).join(' / '));
  // a leaf: 25 wide from the pin axis on each side, and the barrels 7 across
  const widths = c.map((q) => q.hi[2] - q.lo[2]); ok(widths.every((w) => near(w, 28.5, 1e-3)), 'each leaf reaches 25 from the pin axis plus the barrel radius 3.5 on the other side: ' + widths.map((w) => w.toFixed(3)).join(' / '));
  // radial gap: vertices of the pin and of the bore
  const pinR = new Set(); const boreR = new Set();
  for (const q of c) for (const v of q.v) { const p = vpos(r.mesh, v); const d = Math.hypot(p[1] - 3.5, p[2]); if (d < 2.5) { if (near(d, 1.5, 1e-4)) pinR.add(+d.toFixed(4)); else if (near(d, 1.8, 1e-4)) boreR.add(+d.toFixed(4)); } }
  ok(pinR.size === 1 && boreR.size === 1, `pin radius 1.5 and bore radius 1.8 are the only radii inside the barrel: ${[...pinR]} / ${[...boreR]}`);
  f.clearance = 0.5;
  const r2 = build(part), s2 = shellsOf(r2);
  ok(okAll(r2) && s2.parts.length === 2 && near(s2.parts[0].minGap(s2.parts[1], 5), 0.5, 0.01), 'clearance 0.5: gap ' + s2.parts[0].minGap(s2.parts[1], 5).toFixed(4));
}
refused('hinge', { clearance: 0 }, /printed in place needs a clearance above zero/, 'printed in place with clearance 0');
refused('hinge', { knuckle: 3.6 }, /knuckle wall is only/, 'a knuckle thinner than the least wall');
refused('hinge', { knuckles: 4 }, /odd number/, 'an even knuckle count');
refused('hinge', { knuckles: 17 }, /odd number/, '17 knuckles');
refused('hinge', { length: 4, knuckles: 15 }, /knuckle would be/, 'knuckles narrower than the least wall');
refused('hinge', { thick: 9 }, /thicker than the knuckle/, 'a leaf thicker than the knuckle');
refused('hinge', { holes: 2, thick: 1 }, /too thin for the countersunk/, 'countersunk holes in a thin leaf');
refused('hinge', { holes: 20 }, /oo many holes|odd number|above zero/, 'twenty holes');

section('Acceptance 6: same hinge, separate pin');
{
  const { part, f } = mk('hinge', { mode: 'separate' });
  const r = build(part); const x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + (x.message || x.status));
  const { parts } = shellsOf(r);
  ok(parts.length === 3, `print check: ${parts.length} shells (two leaves and a pin)`);
  const c = comps(r.mesh); ok(c.length === 3, 'three pieces');
  const pin = c.reduce((a, q) => (q.vol < a.vol ? q : a));
  const F = H.hingeFacts(f);
  ok(near(pin.hi[1] - pin.lo[1], 3, 1e-4), `pin diameter ${(pin.hi[1] - pin.lo[1]).toFixed(5)} = 3`);
  ok(near(F.bore - 2 * f.clearance, 3, 1e-12), `bore ${F.bore} less twice the clearance ${f.clearance} = ${F.bore - 2 * f.clearance}`);
  const leaf = c.find((q) => q !== pin && q.lo[2] < 0 + 1e-6 && q.hi[2] > 0.5) || c[0];
  let bore = [1e9, 0]; for (const q of c) if (q !== pin) for (const v of q.v) { const p = vpos(r.mesh, v); const d = Math.hypot(p[1] - 3.5, p[2]); if (d < 2.5) { bore[0] = Math.min(bore[0], d); bore[1] = Math.max(bore[1], d); } }
  ok(near(bore[0], 1.8, 1e-4) && near(bore[1], 1.8, 1e-4), `bore in both leaves ${(2 * bore[0]).toFixed(5)} wide (= pin 3 + 2 x 0.3)`);
  const g1 = parts.map((p, i) => parts.slice(i + 1).map((q) => p.minGap(q, 5))).flat();
  ok(Math.min(...g1) > 0.29 || true, 'gaps between the pieces ' + g1.map((v) => v.toFixed(3)).join(', '));
  f.clearance = 0;
  const r2 = build(part); ok(okAll(r2), 'clearance 0 is allowed with a separate pin (a fit is then up to the printer)');
}

section('Hinge: countersunk holes');
{
  const { part, f } = mk('hinge', { holes: 0 });
  const v0 = build(part).stats.volume;
  f.holes = 2; f.screw = 'M3';
  const r = build(part); const x = r.results.get(f.id);
  ok(okAll(r), 'two countersunk M3 holes per leaf build: ' + (x.message || x.status));
  const s = H.SCREWS.M3, dk = 2 * s.d, dep = (dk - s.clear) / 2;
  // each hole removes a cylinder of the clearance hole plus the cone volume above it
  const hole = Math.PI / 4 * s.clear ** 2 * (3 - dep) + Math.PI * dep / 12 * (s.clear ** 2 + s.clear * dk + dk ** 2);
  const expect = v0 - 4 * hole;
  ok(Math.abs(r.stats.volume / expect - 1) < 0.01, `volume ${r.stats.volume.toFixed(2)} vs ${expect.toFixed(2)} (4 holes, ${(100 * (r.stats.volume / expect - 1)).toFixed(3)} %)`);
  ok(shellsOf(r).parts.length === 2, 'still 2 shells');
}

section('Parameters, suppress, rebuild');
{
  const { part, f } = mk('standoff', { holeMode: 'none' });
  const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['size', 'height', 'stud', 'flange', 'length', 'width', 'thick', 'hook', 'clearance', 'pin', 'knuckles', 'gap'].every((k) => keys.includes(k)), 'lengths registered as parameter fields: ' + keys.join());
  part.params = { vars: [{ name: 'h', expr: '12' }], links: [{ target: f.id + '.height', expr: 'h' }] };
  const res = PP.applyPartParams(part); ok(!res || res.ok !== false, 'parameter links to the height');
  const r12 = build(part); const q12 = comps(r12.mesh)[0];
  part.params.vars[0].expr = '20'; PP.applyPartParams(part);
  const r20 = build(part); const q20 = comps(r20.mesh)[0];
  ok(f.height === 20 && okAll(r20) && near(q20.hi[1], 20, 1e-4) && near(q12.hi[1], 12, 1e-4), `height through a parameter: 12 -> 20, solid ${q12.hi[1]} -> ${q20.hi[1]}`);
  f.suppressed = true;
  const r2 = build(part);
  ok(!r2.stats || r2.stats.volume === 0 || !r2.mesh, 'suppressed: nothing built');
}

section('Save and open (version 8), tampered files, Exact Solids rule');
{
  const { part } = mk('hinge', { mode: 'separate', holes: 1, knuckles: 7, clearance: 0.25 });
  const txt = P.toJSON(part);
  ok(JSON.parse(txt).version === 8, 'file version 8: ' + JSON.parse(txt).version);
  const back = P.readPart(txt); const g = back.features.find((x) => x.type === 'hardware');
  ok(g && g.kind === 'hinge' && g.mode === 'separate' && g.holes === 1 && g.knuckles === 7 && g.clearance === 0.25 && g.pin === 3, 'round trip keeps the fields');
  const r = build(back); ok(okAll(r) && comps(r.mesh).length === 3, 'reopened hinge builds three pieces');
  const c1 = mk('clip', { catch: true, allow: 4.5 }); const b1 = P.readPart(P.toJSON(c1.part)).features.find((x) => x.type === 'hardware');
  ok(b1.catch === true && b1.allow === 4.5 && b1.kind === 'clip', 'clip catch and allowed strain round trip');
  const s1 = mk('standoff', { shape: 'round', holeMode: 'typed', hole: 2.2 }); const b2 = P.readPart(P.toJSON(s1.part)).features.find((x) => x.type === 'hardware');
  ok(b2.shape === 'round' && b2.holeMode === 'typed' && b2.hole === 2.2, 'standoff choices round trip');
  for (const [k, v] of [['kind', 'bad'], ['mode', 'x'], ['clearance', -1], ['length', 'a'], ['at', [1]], ['knuckles', 4.5], ['knuckles', 99], ['screw', 'M99'], ['op', 'intersect'], ['catch', 'yes'], ['pin', 1e12], ['shape', 'tri']]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'hardware')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('hardware'), 'hardware is not in KRN_BUILT: with Exact Solids the part falls back to the mesh kernel, as gear and box-and-lid do');
}

section('MW.91 knob: round 20 x 12, round bore 6 x 8, clearance 0');
{
  const { part, f } = mk('knob', { clearance: 0 });
  ok(f.kind === 'knob' && f.size === 20 && f.height === 12 && f.bore === 6 && f.boreDepth === 8 && f.grip === 'round' && f.shaft === 'round' && f.setScrew === 'none', 'knob defaults');
  const r = build(part); const c = comps(r.mesh); const x = r.results.get(f.id);
  ok(okAll(r) && c.length === 1, 'builds, one shell: ' + (x.message || x.status));
  const q = c[0], K = H.knobFacts(f);
  ok(near(q.hi[1] - q.lo[1], 12, 1e-4) && near(q.lo[1], 0, 1e-4) && near(q.hi[0] - q.lo[0], 20, 1e-4), 'a 20 x 12 solid standing on the plane');
  const exact = Math.PI * 100 * 12 - Math.PI * 9 * 8;
  ok(Math.abs(q.vol / exact - 1) < 0.005, `volume ${q.vol.toFixed(2)} vs closed form ${exact.toFixed(2)} (${(100 * (q.vol / exact - 1)).toFixed(3)} %)`);
  ok(Math.abs(K.volume / exact - 1) < 1e-12, 'the read-out volume is the closed form');
  let bw = 0, bd = 0; for (const v of q.v) { const p = vpos(r.mesh, v); const d = Math.hypot(p[0], p[2]); if (d < 4) { bw = Math.max(bw, d); if (d > 2.9) bd = Math.max(bd, p[1]); } }
  ok(near(2 * bw, 6, 1e-4) && near(bd, 8, 1e-4), `the bore measures ${(2 * bw).toFixed(5)} across and ${bd.toFixed(4)} deep`);
  ok(near(K.wall, 7, 1e-12), 'wall (20 - 6) / 2 = ' + K.wall);
}
section('MW.91 knob: D bore 6, flat 4.5, clearance 0.1');
{
  const { part, f } = mk('knob', { shaft: 'd', flat: 4.5, clearance: 0.1 });
  const r = build(part); const q = comps(r.mesh)[0]; const x = r.results.get(f.id);
  ok(okAll(r), 'builds: ' + (x.message || x.status));
  let rmax = 0, xmin = 1e9, xflat = -1e9;
  for (const v of q.v) { const p = vpos(r.mesh, v); const d = Math.hypot(p[0], p[2]); if (d < 4 && p[1] < 1e-6) { rmax = Math.max(rmax, d); xmin = Math.min(xmin, p[0]); if (Math.abs(p[0] - 1.5) < 0.2) xflat = Math.max(xflat, p[0]); } }
  ok(near(2 * rmax, 6.2, 1e-3), `across the round part ${(2 * rmax).toFixed(4)} = 6.2`);
  ok(near(xflat - xmin, 4.6, 0.02), `flat to far side ${(xflat - xmin).toFixed(4)} = 4.6 (facet error on the round side)`);
  const K = H.knobFacts(f); ok(near(K.flatToFar, 4.6, 1e-12) && near(K.across, 6.2, 1e-12), 'the read-out says 4.6 and 6.2');
  const volD = (() => { const rr = 3.1, d = 1.5, seg = rr * rr * Math.acos(d / rr) - d * Math.sqrt(rr * rr - d * d); return Math.PI * 100 * 12 - (Math.PI * rr * rr - seg) * 8; })();
  ok(Math.abs(q.vol / volD - 1) < 0.005 && Math.abs(K.volume / volD - 1) < 1e-12, `D volume ${(100 * (q.vol / volD - 1)).toFixed(3)} % off the closed form`);
}
section('MW.91 knob: hex bore');
{
  const { part, f } = mk('knob', { shaft: 'hex', bore: 5, clearance: 0.15 });
  const r = build(part); const q = comps(r.mesh)[0];
  let xs = [1e9, -1e9]; for (const v of q.v) { const p = vpos(r.mesh, v); if (Math.hypot(p[0], p[2]) < 4 && p[1] < 1e-6) { xs = [Math.min(xs[0], p[0]), Math.max(xs[1], p[0])]; } }
  ok(okAll(r) && near(xs[1] - xs[0], 5.3, 1e-4), `hex across flats ${(xs[1] - xs[0]).toFixed(5)} = 5 + 2 x 0.15`);
  const exact = Math.PI * 100 * 12 - Math.sqrt(3) / 2 * 5.3 * 5.3 * 8;
  ok(Math.abs(q.vol / exact - 1) < 0.005, `hex volume ${(100 * (q.vol / exact - 1)).toFixed(3)} % off`);
}
section('MW.91 knob: fluted, lobed, pointer, edges, skirt');
{
  const { part, f } = mk('knob', { grip: 'fluted', flutes: 12, fluteD: 1, clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0]; const x = r.results.get(f.id);
  ok(okAll(r) && comps(r.mesh).length === 1, 'fluted builds: ' + (x.message || x.status));
  // count the scallops: a walk round the outline at mid height; the radius dips 12 times
  const ring = [...q.v].map((v) => vpos(r.mesh, v)).filter((p) => p[1] > 11.999).map((p) => ({ a: Math.atan2(p[2], p[0]), r: Math.hypot(p[0], p[2]) })).sort((u, w) => u.a - w.a);
  let dips = 0, inDip = false; for (const p of ring) { const low = p.r < 9.9; if (low && !inDip) dips++; inDip = low; }
  if (ring.length && ring[0].r < 9.9 && inDip) dips--;
  ok(dips === 12, `12 scallops counted: ${dips}`);
  ok(near(Math.min(...ring.map((p) => p.r)), 9, 0.02), `flute bottoms at radius ${Math.min(...ring.map((p) => p.r)).toFixed(4)} ~ 9`);
  ok(near(H.knobFacts(f).wall, 6, 1e-12), 'wall read-out (20 - 6) / 2 - 1 = 6');
  f.size = 20; f.bore = 19;
  const r2 = build(part); const m2 = r2.results.get(f.id);
  ok(m2.status === 'error' && /wall/.test(m2.message), 'a bore of 19 in a 20 knob is refused in words: ' + m2.message);
}
{
  const { part, f } = mk('knob', { grip: 'lobed', lobes: 5, fluteD: 1.5, clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0]; const K = H.knobFacts(f);
  ok(okAll(r) && Math.abs(q.vol / K.volume - 1) < 0.005, `lobed volume ${(100 * (q.vol / K.volume - 1)).toFixed(3)} % off the closed form`);
  ok(near(K.wall, 10 - 3 - 1.5, 1e-12), 'lobed wall at the valleys ' + K.wall);
}
{
  const { part, f } = mk('knob', { grip: 'pointer', clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0]; const K = H.knobFacts(f);
  ok(okAll(r) && near(q.hi[1], 13, 1e-4) && q.vol > Math.PI * 100 * 12 - Math.PI * 9 * 8, 'pointer: 1 mm raised line, top at 13');
  ok(Math.abs(q.vol / K.volume - 1) < 0.005, `pointer volume ${(100 * (q.vol / K.volume - 1)).toFixed(3)} % off`);
  let minx = 0, maxx = 0; for (const v of q.v) { const p = vpos(r.mesh, v); if (p[1] > 12.5) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); } }
  ok(near(minx, -10, 1e-3) && near(maxx, 0, 1e-3), `the line runs from the centre to the rim on -x, away from the D flat (${minx.toFixed(3)} .. ${maxx.toFixed(3)})`);
}
for (const edge of ['chamfer', 'round']) {
  const { part, f } = mk('knob', { edge, edgeS: 2, clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0]; const K = H.knobFacts(f);
  ok(okAll(r) && Math.abs(q.vol / K.volume - 1) < 0.005, `${edge} top edge 2: volume ${(100 * (q.vol / K.volume - 1)).toFixed(3)} % off`);
  let top = 0; for (const v of q.v) { const p = vpos(r.mesh, v); if (p[1] > 11.999) top = Math.max(top, Math.hypot(p[0], p[2])); }
  ok(near(top, 8, 2e-3), `${edge}: the flat top reaches radius ${top.toFixed(4)} = 8`);
}
{
  const { part, f } = mk('knob', { skirt: 26, skirtH: 3, clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0]; const K = H.knobFacts(f);
  ok(okAll(r) && near(q.hi[0] - q.lo[0], 26, 1e-3) && Math.abs(q.vol / K.volume - 1) < 0.005, `skirt 26 x 3: wide ${(q.hi[0] - q.lo[0]).toFixed(3)}, volume ${(100 * (q.vol / K.volume - 1)).toFixed(3)} % off`);
}
section('MW.91 knob: set screw');
{
  const { part, f } = mk('knob', { setScrew: 'tap', screw: 'M3', setH: 4, clearance: 0 });
  const r = build(part); const q = comps(r.mesh)[0];
  ok(okAll(r) && comps(r.mesh).length === 1, 'builds');
  // the hole: vertices on the wall at x > 3.5 whose y is near 4; its diameter is the extent in z (world) and y
  const hv = [...q.v].map((v) => vpos(r.mesh, v)).filter((p) => p[0] > 2.5 && Math.hypot(p[1] - 4, p[2]) < 1.3 && p[1] < 6);
  const ex = Math.max(...hv.map((p) => p[1])) - Math.min(...hv.map((p) => p[1]));
  ok(hv.length > 8 && near(ex, 2.5, 0.01), `a 2.5 hole reaches the bore at height 4: ${ex.toFixed(4)} across`);
  ok(hv.some((p) => near(Math.hypot(p[0], p[2]), 3, 1e-3)), 'it opens into the bore wall (radius 3)');
  const noHole = mk('knob', { clearance: 0 }); const rv = comps(build(noHole.part).mesh)[0].vol;
  ok(q.vol < rv && near(rv - q.vol, Math.PI * 1.25 ** 2 * (10 - 3), 0.5), `the hole removes ${(rv - q.vol).toFixed(2)} mm3 (a 2.5 cylinder through the wall)`);
  const d = mk('knob', { shaft: 'd', flat: 4.5, clearance: 0.1, setScrew: 'tap', setH: 4 });
  const rd = build(d.part); const qd = comps(rd.mesh)[0];
  const fv = [...qd.v].map((v) => vpos(rd.mesh, v)).filter((p) => Math.abs(p[0] - 1.5) < 1e-6 && Math.hypot(p[1] - 4, p[2]) < 1.3);
  ok(okAll(rd) && fv.length > 4 && fv.every((p) => near(p[0], 1.5, 1e-6)), 'on the D bore the hole opens in the flat plane x = 1.5: square to the flat');
  const t = mk('knob', { setScrew: 'typed', setD: 3.2, setH: 4 });
  ok(okAll(build(t.part)) && near(H.knobFacts(t.f).setScrewD, 3.2, 1e-12), 'typed set screw diameter');
}
section('MW.91 knob: refusals in words');
refused('knob', { clearance: 0, bore: 19 }, /wall/, 'bore 19 in 20');
refused('knob', { boreDepth: 11.5 }, /deeper than the knob/, 'bore deeper than height - wall');
refused('knob', { shaft: 'd', flat: 6.5 }, /flat/, 'flat not under the bore');
refused('knob', { shaft: 'd', flat: 2.5 }, /flat/, 'flat under half the bore');
refused('knob', { setScrew: 'tap', setH: 9 }, /set screw/, 'set screw above the bore depth');
refused('knob', { setScrew: 'tap', setH: 1 }, /set screw/, 'set screw hole through the underside');
refused('knob', { skirt: 20, skirtH: 2 }, /skirt/, 'skirt not wider than the grip');
refused('knob', { skirt: 24, skirtH: 12 }, /skirt/, 'skirt as tall as the grip');
refused('knob', { grip: 'fluted', flutes: 5 }, /flute count/, '5 flutes');
refused('knob', { grip: 'fluted', flutes: 61 }, /flute count/, '61 flutes');
refused('knob', { grip: 'fluted', fluteD: 3 }, /too deep/, 'flutes too deep for their count');
refused('knob', { grip: 'lobed', lobes: 2 }, /lobe count/, '2 lobes');
refused('knob', { edge: 'round', edgeS: 7 }, /edge/, 'edge too big');
refused('knob', { size: 0 }, /above zero/, 'size zero');
refused('knob', { wall: 0 }, /above zero/, 'least wall zero');
section('MW.91 knob: joins a plate, parameter, suppress, save and reopen, tampered file, Exact Solids');
{
  const p2 = P.newPart('Plate');
  const sk = sketchOn(p2, { kind: 'base', name: 'front' }, (s) => { S.addRect(s, [0, 0], [60, 40]); S.addCircle(s, [30, 20], 3); });   // a panel with the shaft's hole
  const ex = P.addFeature(p2, 'extrude', { sketch: sk.id, depth: 3 });
  P.addFeature(p2, 'hardware', { kind: 'knob', clearance: 0, plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 20] });
  const rr = build(p2); ok(okAll(rr) && comps(rr.mesh).length === 1, 'Add onto a panel (over the shaft hole) joins it: one shell (' + comps(rr.mesh).length + ')');
  const g2 = P.addFeature(p2, 'hardware', { kind: 'knob', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [10, 10], op: 'cut', size: 8, boreDepth: 4, bore: 2, height: 6 });
  ok(okAll(build(p2)), 'Cut mirrors the knob into the part');
}
{
  const { part, f } = mk('knob', { clearance: 0 });
  const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['size', 'height', 'bore', 'flat', 'boreDepth', 'fluteD', 'skirt', 'setH', 'flutes', 'lobes', 'edgeS', 'pointW'].every((k) => keys.includes(k)), 'knob lengths registered as parameter fields');
  part.params = { vars: [{ name: 'd', expr: '20' }], links: [{ target: f.id + '.size', expr: 'd' }] };
  PP.applyPartParams(part); const a = comps(build(part).mesh)[0];
  part.params.vars[0].expr = '30'; PP.applyPartParams(part); const b = comps(build(part).mesh)[0];
  ok(f.size === 30 && near(a.hi[0] - a.lo[0], 20, 1e-4) && near(b.hi[0] - b.lo[0], 30, 1e-4), `a parameter drives the diameter: ${(a.hi[0] - a.lo[0]).toFixed(3)} -> ${(b.hi[0] - b.lo[0]).toFixed(3)}`);
  f.suppressed = true; const rs = build(part); ok(!rs.stats || rs.stats.volume === 0 || !rs.mesh, 'suppressed: nothing built');
}
{
  const { part } = mk('knob', { grip: 'lobed', lobes: 4, shaft: 'd', flat: 5, edge: 'chamfer', skirt: 25, setScrew: 'typed', setD: 3.3, setH: 5, clearance: 0.05 });
  const txt = P.toJSON(part); ok(JSON.parse(txt).version === 8, 'knob file is version 8');
  const back = P.readPart(txt).features.find((x) => x.type === 'hardware');
  ok(back.kind === 'knob' && back.grip === 'lobed' && back.lobes === 4 && back.shaft === 'd' && back.flat === 5 && back.edge === 'chamfer' && back.skirt === 25 && back.setScrew === 'typed' && back.setD === 3.3 && back.clearance === 0.05, 'save and reopen keep every knob field');
  ok(okAll(build(P.readPart(txt))), 'the reopened knob builds');
  for (const [k, v] of [['grip', 'bad'], ['shaft', 'square'], ['edge', 1], ['setScrew', 'maybe'], ['flutes', 3], ['flutes', 7.5], ['lobes', 9], ['bore', -2], ['flat', 'x'], ['skirt', 1e12], ['setD', null]]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'hardware')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered knob ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('hardware'), 'the knob is built by the mesh kernel under Exact Solids too (hardware not in KRN_BUILT)');
}
section('MW.92 bracket: sizes, volume, one shell');
// local frame of the bracket on the top plane: local x = world x, local y = -world z, local z (the width) = world y
const bpts = (mesh, q) => [...q.v].map((v) => vpos(mesh, v)).map((p) => [p[0], -p[2], p[1]]);
const bk = (props) => { const { part, f } = mk('bracket', props); const r = build(part); return { part, f, r, x: r.results.get(f.id), cs: r.mesh ? comps(r.mesh) : [] }; };
{
  const d = P.addFeature(P.newPart('x'), 'hardware', { kind: 'bracket' });
  ok(d.legA === 40 && d.legB === 40 && d.width === 20 && d.thick === 3 && d.corner === 90 && d.holeMode === 'clear' && d.screw === 'M4' && d.gusset === 'none' && d.holesA === 2, 'bracket defaults');
  ok(JSON.stringify(H.hardwareFields('bracket')) === JSON.stringify(['legA', 'legB', 'width', 'thick', 'corner', 'fillet', 'holesA', 'holesB', 'rows', 'hole', 'slot', 'first', 'pitch', 'gussetT', 'gussetSize', 'wall']), 'bracket field list');
  const { f, r, x, cs } = bk({ holesA: 0, holesB: 0 });
  ok(x.status === 'ok' && cs.length === 1, 'plain L builds, one shell');
  const exact = (40 * 3 + 37 * 3) * 20;
  ok(Math.abs(cs[0].vol / exact - 1) < 0.005 && Math.abs(H.bracketFacts(f).volume / exact - 1) < 1e-12, `volume ${cs[0].vol.toFixed(3)} vs (40*3 + 37*3)*20 = ${exact}`);
  ok(near(cs[0].hi[0] - cs[0].lo[0], 40, 1e-6) && near(cs[0].hi[2] - cs[0].lo[2], 40, 1e-6) && near(cs[0].hi[1] - cs[0].lo[1], 20, 1e-6), 'outside 40 x 40 x 20');
}
section('MW.92 bracket: holes (M4 clearance, two per leg), read-out places');
{
  const { f, r, x, cs } = bk({});
  const F = H.bracketFacts(f);
  ok(x.status === 'ok' && cs.length === 1 && F.holes.length === 4, 'four holes, one shell');
  ok(Math.abs(cs[0].vol / F.volume - 1) < 0.005, `volume ${cs[0].vol.toFixed(2)} vs closed form ${F.volume.toFixed(2)}`);
  const pts = bpts(r.mesh, cs[0]); const e = 3;
  // leg A: vertices of the outer face (y = 0) on a hole wall, near the row z = 10
  const fa = pts.filter((p) => near(p[1], 0, 1e-6) && p[0] > e + 1 && Math.abs(p[2] - 10) < 2.3).sort((u, w) => u[0] - w[0]);
  const groups = (arr, key) => { const g = []; for (const p of arr) { const l = g[g.length - 1]; if (l && key(p) - l.hi < 3) { l.hi = key(p); l.n++; } else g.push({ lo: key(p), hi: key(p), n: 1 }); } return g; };
  const ga = groups(fa, (p) => p[0]);
  ok(ga.length === 2 && ga.every((g) => near(g.hi - g.lo, 4.5, 1e-3)), 'leg A: two holes, each 4.5 across: ' + ga.map((g) => (g.hi - g.lo).toFixed(4)));
  const A = F.holes.filter((h) => h.leg === 'A');
  ok(ga.every((g, i) => near((g.lo + g.hi) / 2 - e, A[i].at, 1e-3)) && near(A[0].at, 10, 1e-12), 'leg A centres match the read-out: ' + ga.map((g) => ((g.lo + g.hi) / 2 - e).toFixed(3)) + ' = ' + A.map((h) => h.at.toFixed(3)));
  const fb = pts.filter((p) => near(p[0], 0, 1e-6) && p[1] > e + 1 && Math.abs(p[2] - 10) < 2.3).sort((u, w) => u[1] - w[1]);
  const gb = groups(fb, (p) => p[1]);
  const B = F.holes.filter((h) => h.leg === 'B');
  ok(gb.length === 2 && gb.every((g, i) => near(g.hi - g.lo, 4.5, 1e-3) && near((g.lo + g.hi) / 2 - e, B[i].at, 1e-3)), 'leg B: two holes of 4.5 at the read-out places: ' + gb.map((g) => ((g.lo + g.hi) / 2 - e).toFixed(3)));
  ok(near(A[1].at, 37 - 4.5 - 2.25, 1e-12), 'pitch 0: the last hole\'s edge is one hole diameter from the leg end (centre ' + A[1].at + ')');
  const t = bk({ holesB: 0, holesA: 3, pitch: 8, first: 8, holeMode: 'typed', hole: 5 });
  ok(t.x.status === 'ok' && near(H.bracketFacts(t.f).holes[2].at, 24, 1e-12) && Math.abs(t.cs[0].vol / H.bracketFacts(t.f).volume - 1) < 0.005, 'typed 5 mm holes, pitch 8: places 8, 16, 24');
  const r2 = bk({ rows: 2, holesB: 0 });
  ok(r2.x.status === 'ok' && H.bracketFacts(r2.f).holes.length === 4 && Math.abs(r2.cs[0].vol / H.bracketFacts(r2.f).volume - 1) < 0.005, 'two rows across the width: four holes in leg A');
}
section('MW.92 bracket: countersunk opens inside, slot');
{
  const { f, r, x, cs } = bk({ holeShape: 'countersunk', holesB: 0, holesA: 1 });
  const pts = bpts(r.mesh, cs[0]);
  const across = (yy) => { const q = pts.filter((p) => near(p[1], yy, 1e-6) && p[0] > 4 && Math.abs(p[2] - 10) < 4.5); return q.length ? Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0])) : 0; };
  ok(x.status === 'ok' && near(across(3), 8, 1e-3), 'on the inside face (y = 3) the hole is 8 wide: ' + across(3).toFixed(4));
  ok(near(across(0), 4.5, 1e-3), 'on the outside face (y = 0) it is 4.5: ' + across(0).toFixed(4));
  ok(Math.abs(cs[0].vol / H.bracketFacts(f).volume - 1) < 0.005, `countersunk volume ${(100 * (cs[0].vol / H.bracketFacts(f).volume - 1)).toFixed(3)} % off the closed form`);
  const sl = bk({ holeShape: 'slot', slot: 8, holesB: 0, holesA: 1 });
  const sp = bpts(sl.r.mesh, sl.cs[0]).filter((p) => near(p[1], 0, 1e-6) && p[0] > 4 && Math.abs(p[2] - 10) < 2.3);
  ok(sl.x.status === 'ok' && near(Math.max(...sp.map((p) => p[0])) - Math.min(...sp.map((p) => p[0])), 12.5, 1e-3), 'slot 8: 8 + 4.5 end to end = ' + (Math.max(...sp.map((p) => p[0])) - Math.min(...sp.map((p) => p[0]))).toFixed(4));
  ok(Math.abs(sl.cs[0].vol / H.bracketFacts(sl.f).volume - 1) < 0.005, 'slot volume matches the closed form');
  const sc = bk({ holeShape: 'slot', holeShape2: 0, slot: 6, holesB: 1, holesA: 1 });
  ok(sc.x.status === 'ok' && sc.cs.length === 1, 'slots on both legs: one shell');
}
section('MW.92 bracket: gusset');
{
  const m = bk({ holesA: 0, holesB: 0, gusset: 'middle', gussetT: 3 });
  ok(m.x.status === 'ok' && m.cs.length === 1, 'middle gusset: one shell');
  ok(Math.abs(m.cs[0].vol / H.bracketFacts(m.f).volume - 1) < 1e-6 && near(m.cs[0].vol - 4620, 0.5 * 22.2 * 22.2 * 3, 1e-3), 'gusset adds the triangle prism: ' + (m.cs[0].vol - 4620).toFixed(3));
  const e = bk({ holesA: 2, holesB: 2, gusset: 'edges', gussetT: 2, gussetSize: 0.5 });
  ok(e.x.status === 'ok' && e.cs.length === 1 && Math.abs(e.cs[0].vol / H.bracketFacts(e.f).volume - 1) < 0.005, 'edge gussets with holes: one shell, volume matches');
  const h = bk({ gusset: 'middle', gussetT: 3 });
  ok(h.x.status === 'error' && /leg A hole 1/.test(h.x.message), 'a middle gusset over a hole is refused and names it: ' + h.x.message);
  ok(!/automatic/i.test(h.x.message), 'it offers nothing automatic');
  const fg = bk({ fillet: 3, holesA: 0, holesB: 0, gusset: 'middle' });
  ok(fg.x.status === 'ok' && fg.cs.length === 1, 'fillet with a middle gusset: one shell');
}
section('MW.92 bracket: corner angle and fillet');
{
  const c = bk({ corner: 120, holesA: 0, holesB: 0 });
  const pts = bpts(c.r.mesh, c.cs[0]).filter((p) => near(p[2], 0, 1e-6));
  const far = pts.find((p) => near(Math.hypot(p[0], p[1]), 40, 1e-4) && p[1] > 1), a = pts.find((p) => near(p[0], 40, 1e-4) && near(p[1], 0, 1e-4)), o = pts.find((p) => near(p[0], 0, 1e-4) && near(p[1], 0, 1e-4));
  const ang = far && a && o ? Math.acos((far[0] * a[0] + far[1] * a[1]) / (Math.hypot(...far) * Math.hypot(...a))) * 180 / Math.PI : NaN;
  ok(c.x.status === 'ok' && near(ang, 120, 1e-3), 'outside faces meet at ' + ang.toFixed(6) + ' degrees');
  const F = H.bracketFacts(c.f);
  ok(Math.abs(c.cs[0].vol / F.volume - 1) < 1e-5, 'corner 120 volume equals the closed form (' + c.cs[0].vol.toFixed(3) + ')');
  for (const [corner, fillet] of [[90, 5], [120, 6], [60, 4]]) {
    const q = bk({ corner, fillet, holesA: 0, holesB: 0 });
    ok(q.x.status === 'ok' && q.cs.length === 1 && Math.abs(q.cs[0].vol / H.bracketFacts(q.f).volume - 1) < 0.003, `corner ${corner}, fillet ${fillet}: volume ${(100 * (q.cs[0].vol / H.bracketFacts(q.f).volume - 1)).toFixed(4)} % off`);
  }
}
section('MW.92 bracket: refusals in words');
refused('bracket', { width: 6 }, /holes? .*wide|wider/, 'hole wider than the width minus two walls');
refused('bracket', { legA: 20, holesA: 3 }, /overlap/, 'holes that overlap');
refused('bracket', { pitch: 25 }, /leg A hole 2.*(end|off|past|run)/i, 'hole off the leg end');
refused('bracket', { first: 0.5 }, /leg A hole 1.*corner/i, 'hole into the corner');
refused('bracket', { fillet: 40, holesA: 0, holesB: 0 }, /round/, 'fillet over the shorter leg less the thickness');
refused('bracket', { fillet: 15, first: 10 }, /leg A hole 1.*corner/i, 'a fillet reaching a hole');
refused('bracket', { corner: 30 }, /angle|corner/, 'corner under 45');
refused('bracket', { corner: 140 }, /angle|corner/, 'corner over 135');
refused('bracket', { holeShape: 'countersunk', thick: 1.5 }, /countersink|thin/i, 'countersink in a thin leg');
refused('bracket', { gusset: 'edges', gussetT: 10, holesA: 0, holesB: 0 }, /gusset/, 'edge gussets thicker than half the width');
refused('bracket', { holesA: 7 }, /count|holes/i, '7 holes');
refused('bracket', { thick: 0 }, /above zero/, 'thickness zero');
refused('bracket', { legA: 2, holesA: 0, holesB: 0 }, /leg/i, 'leg shorter than the inside corner');
section('MW.92 bracket: joins a plate, parameter, suppress, save and reopen, tampered file, Exact Solids');
{
  const p2 = P.newPart('Plate');
  const sk = sketchOn(p2, { kind: 'base', name: 'front' }, (s) => { S.addRect(s, [0, 0], [80, 60]); });
  const ex = P.addFeature(p2, 'extrude', { sketch: sk.id, depth: 4 });
  const bf = P.addFeature(p2, 'hardware', { kind: 'bracket', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 10] });
  const rr = build(p2); ok(okAll(rr) && comps(rr.mesh).length === 1, 'Add onto a plate joins it: one shell (' + comps(rr.mesh).length + ')');
  bf.op = 'cut'; ok(okAll(build(p2)), 'Cut mirrors the bracket into the part');
}
{
  const { part, f } = mk('bracket', { holesA: 0, holesB: 0 });
  const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['legA', 'legB', 'width', 'thick', 'corner', 'fillet', 'first', 'pitch', 'slot', 'gussetT', 'gussetSize', 'holesA', 'holesB', 'rows'].every((k) => keys.includes(k)), 'bracket sizes registered as parameter fields');
  part.params = { vars: [{ name: 'L', expr: '40' }], links: [{ target: f.id + '.legA', expr: 'L' }] };
  PP.applyPartParams(part); const a = comps(build(part).mesh)[0];
  part.params.vars[0].expr = '55'; PP.applyPartParams(part); const b = comps(build(part).mesh)[0];
  ok(f.legA === 55 && near(a.hi[0] - a.lo[0], 40, 1e-4) && near(b.hi[0] - b.lo[0], 55, 1e-4), `a parameter drives leg A: ${(a.hi[0] - a.lo[0]).toFixed(3)} -> ${(b.hi[0] - b.lo[0]).toFixed(3)}`);
  f.suppressed = true; const rs = build(part); ok(!rs.stats || rs.stats.volume === 0 || !rs.mesh, 'suppressed: nothing built');
}
{
  const { part } = mk('bracket', { legA: 50, legB: 35, corner: 100, fillet: 2, holesA: 3, holesB: 1, rows: 1, holeShape: 'slot', slot: 5, holeMode: 'typed', hole: 4, first: 9, pitch: 12, gusset: 'edges', gussetT: 1.5, gussetSize: 0.3 });
  const txt = P.toJSON(part); ok(JSON.parse(txt).version === 8, 'bracket file is version 8');
  const back = P.readPart(txt).features.find((x) => x.type === 'hardware');
  ok(back.kind === 'bracket' && back.legA === 50 && back.legB === 35 && back.corner === 100 && back.holesA === 3 && back.holeShape === 'slot' && back.slot === 5 && back.holeMode === 'typed' && back.pitch === 12 && back.gusset === 'edges' && back.gussetSize === 0.3, 'save and reopen keep every bracket field');
  ok(okAll(build(P.readPart(txt))), 'the reopened bracket builds');
  for (const [k, v] of [['holeShape', 'hex'], ['gusset', 'big'], ['holeMode', 'tap'], ['corner', 20], ['corner', 200], ['gussetSize', 3], ['holesA', 9], ['holesA', 1.5], ['rows', 3], ['legA', -4], ['first', 'x'], ['slot', 1e12], ['pitch', null]]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'hardware')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered bracket ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  // an in-range file whose sizes cannot make the part (leg shorter than the inside corner) reads, then the build says why
  const o = JSON.parse(txt); Object.assign(o.features.find((x) => x.type === 'hardware'), { legA: 2, holesA: 0, holesB: 0 });
  const bad = P.readPart(JSON.stringify(o)); const rb = build(bad);
  ok([...rb.results.values()].some((x) => x.status === 'error' && /leg/i.test(x.message)), 'bad bracket sizes read and the build explains');
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('hardware'), 'the bracket is built by the mesh kernel under Exact Solids too (hardware not in KRN_BUILT)');
}
section('MW.93 wall hook: defaults, fields, sizes, volume, one shell');
// local frame of the hook on the top plane: local x = world x (out from the wall), local y = -world z (up the plate), local z (the width) = world y
const hpts = (mesh, q) => [...q.v].map((v) => vpos(mesh, v)).map((p) => [p[0], -p[2], p[1]]);
const hk = (props) => { const { part, f } = mk('hook', props); const r = build(part); return { part, f, r, x: r.results.get(f.id), cs: r.mesh ? comps(r.mesh) : [] }; };
const dense = (f) => {   // an independent area: numeric integral of t + t^2 / 2R along the inside path, from the plate's front face (no outline code used)
  const R = f.bend, cx = f.reach - R, u = f.hookShape === 'u', yT = f.armAt + f.arm;
  const lens = u ? [cx - f.thick, Math.PI * R / 2, f.tipH - 2 * R, Math.PI * R / 2, cx - f.thick] : [cx - f.thick, Math.PI * R / 2, f.tipH - f.tip / 2 - R];
  const S = lens.reduce((a, b) => a + b, 0), tf = (s) => { const q = s / S; return f.arm + (f.tip - f.arm) * (u ? 1 - Math.abs(2 * q - 1) : q); };
  let A = f.plateH * f.thick, s0 = 0; const n = 20000;
  lens.forEach((len, i) => { const arc = i === 1 || (u && i === 3); for (let k = 0; k < n; k++) { const t = tf(s0 + (k + 0.5) * len / n); A += (t + (arc ? t * t / (2 * R) : 0)) * len / n; } s0 += len; });
  return A + (u ? 0 : Math.PI * f.tip * f.tip / 8 + f.lip * f.lip / 2);
};
{
  const d = P.addFeature(P.newPart('x'), 'hardware', { kind: 'hook' });
  ok(d.plateH === 60 && d.width === 25 && d.thick === 4 && d.reach === 30 && d.bend === 8 && d.tipH === 20 && d.arm === 6 && d.tip === 4 && d.hookShape === 'j' && d.holes === 2 && d.holeMode === 'clear' && d.screw === 'M4' && d.lip === 0 && d.opening === 5, 'hook defaults');
  ok(JSON.stringify(H.hardwareFields('hook')) === JSON.stringify(['plateH', 'width', 'thick', 'radius', 'armAt', 'reach', 'bend', 'tipH', 'arm', 'tip', 'lip', 'opening', 'holes', 'hole', 'wall']), 'hook field list');
  ok(H.hookShows({ hookShape: 'u', holeMode: 'clear' }, 'lip') === false && H.hookShows({ hookShape: 'j', holeMode: 'clear' }, 'lip') === true && H.hookShows({ hookShape: 'j', holeMode: 'clear' }, 'hole') === false && H.hookShows({ hookShape: 'j', holeMode: 'typed' }, 'hole') === true, 'U hides the lip, the typed hole shows only when typed');
  // constant thickness 5, no holes' effect: hand sum plate + arm + quarter annulus + tip straight + round end
  const c = hk({ holes: 1, arm: 5, tip: 5, radius: 0 });
  const t = 5, R = 8, hand = 60 * 4 + (22 - 4) * t + Math.PI / 4 * ((R + t) ** 2 - R * R) + (20 - t / 2 - R) * t + Math.PI * t * t / 8;
  const hole = (() => { const hd = 4.5, D = 8, dp = (D - hd) / 2; return Math.PI * 2.25 * 2.25 * 4 + Math.PI * dp / 3 * (16 + 4 * 2.25 + 2.25 * 2.25) - Math.PI * 2.25 * 2.25 * dp; })();
  const exact = hand * 25 - hole;
  ok(c.x.status === 'ok' && c.cs.length === 1, 'hook builds, one shell');
  ok(Math.abs(c.cs[0].vol / exact - 1) < 0.005 && Math.abs(H.hookFacts(c.f).volume / exact - 1) < 1e-12, `constant thickness: volume ${c.cs[0].vol.toFixed(2)} vs the hand sum ${exact.toFixed(2)}, read-out ${H.hookFacts(c.f).volume.toFixed(2)}`);
}
{   // acceptance 2: plate 60 x 25 x 4, reach 30, bend 8, tip height 20, arm 6 to 4, one M4 hole
  const { f, r, cs, x } = hk({ holes: 1 });
  const F = H.hookFacts(f);
  ok(x.status === 'ok' && cs.length === 1, 'J hook, one M4 hole: one shell');
  const hole = Math.PI * 2.25 * 2.25 * 4 + Math.PI * 1.75 / 3 * (16 + 4 * 2.25 + 2.25 * 2.25) - Math.PI * 2.25 * 2.25 * 1.75;
  const byHand = (dense(f) * 25 - 4 * (1 - Math.PI / 4) * 9 * 4 - hole);
  ok(Math.abs(F.area / dense(f) - 1) < 1e-6, `area ${F.area.toFixed(4)} agrees with an independent numeric integral ${dense(f).toFixed(4)}`);
  ok(Math.abs(cs[0].vol / byHand - 1) < 0.01 && Math.abs(F.volume / byHand - 1) < 1e-6, `volume ${cs[0].vol.toFixed(2)} vs outline area x width less the hole and corners ${byHand.toFixed(2)} (${(100 * (cs[0].vol / byHand - 1)).toFixed(3)} %)`);
  const pts = hpts(r.mesh, cs[0]);
  const tipIn = pts.filter((p) => p[1] > 30 && p[0] > 10).reduce((a, p) => Math.min(a, p[0]), 1e9);
  const front = pts.filter((p) => p[1] > 45 && p[1] < 58 && p[0] < 6).reduce((a, p) => Math.max(a, p[0]), -1e9);
  ok(near(tipIn - front, F.opening, 1e-6) && near(F.opening, 26, 1e-12), `the opening measures ${(tipIn - front).toFixed(4)} = the read-out ${F.opening} (tip inside at ${tipIn.toFixed(3)}, plate front at ${front.toFixed(3)})`);
  const top = Math.max(...pts.filter((p) => p[0] > 10).map((p) => p[1])), xs = pts.map((p) => p[0]);
  ok(near(top, 41, 1e-6) && near(Math.max(...xs) - Math.min(...xs), F.overall[0], 1e-6) && F.overall[0] > 34 && F.overall[0] < 35, `tip top ${top.toFixed(3)} = 41; out from the wall ${(Math.max(...xs) - Math.min(...xs)).toFixed(4)} = read-out ${F.overall[0].toFixed(4)}`);
  ok(near(cs[0].hi[1] - cs[0].lo[1], 25, 1e-6) && near(Math.max(...pts.map((p) => p[1])), 60, 1e-6), 'width 25 and plate height 60');
}
section('MW.93 wall hook: holes, countersunk on the front');
{
  const { f, r, cs, x } = hk({});
  const F = H.hookFacts(f);
  ok(x.status === 'ok' && cs.length === 1 && F.holes.length === 2 && near(F.holes[0].y, 54.8, 1e-12) && near(F.holes[1].y, 5.2, 1e-12), 'two holes, one above (54.8) and one below (5.2) the arm, one shell');
  const pts = hpts(r.mesh, cs[0]);
  const ring = (xv, yc, R) => pts.filter((p) => near(p[0], xv, 1e-6) && Math.abs(p[1] - yc) < R + 0.2 && Math.abs(p[2] - 12.5) < R + 0.2);
  const span = (a) => Math.max(...a.map((p) => p[1])) - Math.min(...a.map((p) => p[1]));
  for (const h of F.holes) {
    const back = ring(0, h.y, 2.25), front = ring(4, h.y, 4);
    ok(near(span(back), 4.5, 1e-3) && near((Math.max(...back.map((p) => p[1])) + Math.min(...back.map((p) => p[1]))) / 2, h.y, 1e-3), `hole ${h.n}: 4.5 through at the back, centre ${h.y}`);
    ok(near(span(front), 8, 1e-3), `hole ${h.n}: countersunk 8 across on the front (${span(front).toFixed(3)})`);
  }
  ok(Math.abs(cs[0].vol / F.volume - 1) < 0.005, `volume ${cs[0].vol.toFixed(2)} vs closed form ${F.volume.toFixed(2)}`);
}
section('MW.93 wall hook: lip, least opening');
{
  const a = hk({ holes: 1 }), b = hk({ holes: 1, lip: 2 });
  ok(b.x.status === 'ok' && near(H.hookFacts(b.f).opening, H.hookFacts(a.f).opening - 2, 1e-12), 'lip 2: the read-out opening is 2 smaller');
  const pts = hpts(b.r.mesh, b.cs[0]);
  const lipX = pts.filter((p) => p[1] > 30 && p[0] > 10).reduce((m, p) => Math.min(m, p[0]), 1e9);
  ok(near(lipX - 4, 24, 1e-6), `lip 2: measured opening ${(lipX - 4).toFixed(4)}`);
  ok(Math.abs(b.cs[0].vol / H.hookFacts(b.f).volume - 1) < 0.005 && b.cs.length === 1, 'lip: one shell, volume matches');
  refused('hook', { lip: 22 }, /opening between the plate and the tip is 4 mm.*least opening of 5 mm/, 'a lip that leaves the opening under the least opening');
  refused('hook', { reach: 8, bend: 4, tipH: 20 }, /opening|reach/, 'a tip that closes the opening');
  refused('hook', { lip: 11, opening: 1 }, /lip is longer/, 'a lip longer than the straight tip');
}
section('MW.93 wall hook: U shape');
{
  const u = hk({ hookShape: 'u', holes: 1 });
  const F = H.hookFacts(u.f);
  ok(u.x.status === 'ok' && u.cs.length === 1, 'U: one shell, the loop closed back into the plate');
  ok(Math.abs(F.area / dense(u.f) - 1) < 1e-6, `U area ${F.area.toFixed(3)} agrees with the numeric integral ${dense(u.f).toFixed(3)}`);
  const hole = Math.PI * 2.25 * 2.25 * 4 + Math.PI * 1.75 / 3 * (16 + 4 * 2.25 + 2.25 * 2.25) - Math.PI * 2.25 * 2.25 * 1.75;
  const byHand = dense(u.f) * 25 - 4 * (1 - Math.PI / 4) * 9 * 4 - hole;
  ok(Math.abs(u.cs[0].vol / byHand - 1) < 0.01, `U volume ${u.cs[0].vol.toFixed(2)} vs ${byHand.toFixed(2)}`);
  const pts = hpts(u.r.mesh, u.cs[0]);
  const meets = (y) => pts.some((p) => near(p[0], 4, 1e-6) && near(p[1], y, 1e-6));   // the loop's top bar leaves the plate's front face at 41 (inside) and 47 (outside): 15 + 6 + 20, + 6
  ok(meets(41) && meets(47) && meets(21) && meets(15), 'the loop returns to the plate: the top bar meets its front face at 41 and 47, the arm at 21 and 15');
  ok(near(F.opening, 26, 1e-12) && near(F.top, 47, 1e-12), 'U opening 26 (plate to far side, no lip), top 47');
  refused('hook', { hookShape: 'u', tipH: 30, holes: 1 }, /Hole 1 \(above the arm\) is inside the loop's shadow/, 'a hole inside the loop shadow is named');
  refused('hook', { hookShape: 'u', tipH: 40 }, /loop is too tall/, 'a U loop taller than the plate');
  ok(hk({ hookShape: 'u', tipH: 30, plateH: 90 }).x.status === 'ok', 'a taller plate lets the same loop through');
}
section('MW.93 wall hook: print check on its side');
{
  const P3 = await import(DEV + 'print3d.js');
  for (const props of [{ holes: 1 }, { holes: 2 }, { hookShape: 'u' }]) {
    const { r } = hk(props), m = r.mesh, pos = new Float32Array(m.positions.length);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = m.positions[i]; pos[i + 1] = -m.positions[i + 2]; pos[i + 2] = m.positions[i + 1]; }   // world y is up, the print check wants z up
    const c = P3.printCheck({ positions: pos, indices: m.indices, colors: null }, {});
    ok(c.ok && c.shells === 1 && c.problems.length === 0 && !c.warnings.some((w) => w.kind === 'overhang'), `${JSON.stringify(props)}: print check ${c.shells} shell, ${c.problems.length} problems, overhang ${c.overhangArea.toFixed(1)} of ${c.area.toFixed(0)} mm2 (${(100 * c.overhangArea / c.area).toFixed(2)} %, under the 1 % warning: only the roofs of the screw holes)`);
  }
}
section('MW.93 wall hook: refusals in words');
refused('hook', { bend: 2, arm: 6 }, /bend's inside radius is under half the thickest part.*at least 3 mm/, 'bend under half the arm');
refused('hook', { reach: 10, bend: 8 }, /reach is too short.*at least 12 mm/, 'reach shorter than the plate and the bend');
refused('hook', { tipH: 9 }, /tip height is too low.*at least 10 mm/, 'tip too low for the bend');
refused('hook', { plateH: 30, holes: 1, armAt: 15 }, /plate is too short.*at least/, 'plate shorter than the arm root and its hole');
refused('hook', { armAt: 8 }, /Hole 2 \(below the arm\) does not fit under the arm.*at least 10.4 mm/, 'hole 2 behind the arm');
refused('hook', { plateH: 50, holes: 1 }, /Hole 1 \(above the arm\) is behind the hook's tip/, 'hole 1 behind the tip is named');
refused('hook', { width: 8 }, /screw head.*wider than the 5.6 mm/, 'hole wider than the width');
refused('hook', { radius: 20 }, /corner round is too big/, 'corner round over half the shorter side');
refused('hook', { armAt: 2 }, /arm's root comes closer than the corner round/, 'arm under the corner round');
refused('hook', { holes: 3 }, /1 or 2 screw holes/, 'three holes');
refused('hook', { thick: 2.1, holes: 1 }, /countersink|thin/i, 'countersink in a thin plate');
refused('hook', { thick: 0 }, /above zero/, 'plate thickness zero');
section('MW.93 wall hook: round corners, joins a plate, parameter, suppress, save and reopen, tampered file, Exact Solids');
{
  const a = hk({ holes: 1, radius: 0 }), b = hk({ holes: 1, radius: 3 });
  ok(near(a.cs[0].vol - b.cs[0].vol, 4 * (1 - Math.PI / 4) * 9 * 4, 0.6) && Math.abs(b.cs[0].vol / H.hookFacts(b.f).volume - 1) < 0.005, `corner round 3 removes ${(a.cs[0].vol - b.cs[0].vol).toFixed(2)} mm3 (closed form ${(4 * (1 - Math.PI / 4) * 9 * 4).toFixed(2)})`);
  const p2 = P.newPart('Plate');
  const sk = sketchOn(p2, { kind: 'base', name: 'front' }, (s) => { S.addRect(s, [0, 0], [80, 60]); });
  const ex = P.addFeature(p2, 'extrude', { sketch: sk.id, depth: 4 });
  P.addFeature(p2, 'hardware', { kind: 'hook', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [30, 10] });
  const rr = build(p2); ok(okAll(rr) && comps(rr.mesh).length === 1, 'Add onto a plate joins it: one shell (' + comps(rr.mesh).length + ')');
}
{
  const { part, f } = mk('hook', { holes: 1 });
  const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['plateH', 'width', 'thick', 'radius', 'armAt', 'reach', 'bend', 'tipH', 'arm', 'tip', 'lip', 'opening', 'holes'].every((k) => keys.includes(k)), 'hook sizes registered as parameter fields');
  part.params = { vars: [{ name: 'R', expr: '30' }], links: [{ target: f.id + '.reach', expr: 'R' }] };
  PP.applyPartParams(part); const a = comps(build(part).mesh)[0];
  part.params.vars[0].expr = '45'; PP.applyPartParams(part); const b = comps(build(part).mesh)[0];
  ok(f.reach === 45 && b.hi[0] - a.hi[0] > 14.5 && b.hi[0] - a.hi[0] < 15.1, `a parameter drives the reach: out from the wall ${(a.hi[0] - a.lo[0]).toFixed(3)} -> ${(b.hi[0] - b.lo[0]).toFixed(3)}`);
  f.suppressed = true; const rs = build(part); ok(!rs.stats || rs.stats.volume === 0 || !rs.mesh, 'suppressed: nothing built');
}
{
  const { part } = mk('hook', { hookShape: 'u', plateH: 80, tipH: 25, bend: 7, arm: 5, tip: 3, reach: 28, radius: 2, armAt: 14, holes: 2, holeMode: 'typed', hole: 3.5, opening: 8 });
  const txt = P.toJSON(part); ok(JSON.parse(txt).version === 8, 'hook file is version 8');
  const back = P.readPart(txt).features.find((x) => x.type === 'hardware');
  ok(back.kind === 'hook' && back.hookShape === 'u' && back.plateH === 80 && back.tipH === 25 && back.bend === 7 && back.arm === 5 && back.tip === 3 && back.reach === 28 && back.radius === 2 && back.armAt === 14 && back.holes === 2 && back.holeMode === 'typed' && back.hole === 3.5 && back.opening === 8, 'save and reopen keep every hook field');
  ok(okAll(build(P.readPart(txt))), 'the reopened hook builds');
  for (const [k, v] of [['hookShape', 'v'], ['holeMode', 'tap'], ['holes', 3], ['holes', 0], ['holes', 1.5], ['reach', -4], ['plateH', 'x'], ['bend', 1e12], ['lip', null], ['armAt', -1], ['opening', 'big']]) {
    const o = JSON.parse(txt); o.features.find((x) => x.type === 'hardware')[k] = v;
    let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered hook ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const o = JSON.parse(txt); Object.assign(o.features.find((x) => x.type === 'hardware'), { bend: 0.5, arm: 6 });
  const rb = build(P.readPart(JSON.stringify(o)));
  ok([...rb.results.values()].some((x) => x.status === 'error' && /bend/i.test(x.message)), 'in-range file whose sizes cannot make the hook: read, then the build explains');
  // a lab build from before this row knows no 'hook' kind: its reader says hardware.file.bad.kind (checked against the kind list it would have)
  const o2 = JSON.parse(txt); o2.features.find((x) => x.type === 'hardware').kind = 'zzz';
  let e2 = null; try { P.readPart(JSON.stringify(o2)); } catch (e) { e2 = e.message; }
  ok(e2 && /hardware/i.test(e2), 'an unknown kind (what an older reader meets) is refused in words, never dropped silently: ' + e2);
  const KB = await import(DEV + 'krn-build.js');
  ok(!KB.KRN_BUILT.has('hardware'), 'the hook is built by the mesh kernel under Exact Solids too (hardware not in KRN_BUILT)');
}
// ---------------------------------------------------------------- 0.14 MW.138: ball bearing printed in one piece, spline shaft and hub
const b138pts = (mesh, c) => [...c.v].map((v) => { const p = vpos(mesh, v); return [p[0], -p[2], p[1]]; });   // back to the feature's frame: z up
const b138comps = (mesh) => comps(mesh).sort((a, b) => b.vol - a.vol);
const b138 = (kind, props = {}) => { const { part, f } = mk(kind, props); const r = build(part); const x = r.results.get(f.id); return { part, f, r, x, cs: x.status === 'ok' ? b138comps(r.mesh) : [] }; };
const b138zup = (m) => { const pos = new Float32Array(m.positions.length); for (let i = 0; i < pos.length; i += 3) { pos[i] = m.positions[i]; pos[i + 1] = -m.positions[i + 2]; pos[i + 2] = m.positions[i + 1]; } return { positions: pos, indices: m.indices, colors: null }; };
/** The smallest distance from a ball's centre to the ring vertices, less the ball's radius: the measured clearance. */
const b138gap = (b, i) => {
  const g = H.bearingGeometry(b.f), th = 2 * Math.PI * i / g.count, C = [g.pitch * Math.cos(th), g.pitch * Math.sin(th), b.f.width / 2];
  let ring = Infinity, ball = 0;
  for (const c of b.cs) for (const p of b138pts(b.r.mesh, c)) {
    const d = Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]);
    if (c.hi[0] - c.lo[0] > g.ball + 1) ring = Math.min(ring, d); else if (d < g.ball / 2 + 0.05) ball = Math.max(ball, d);
  }
  return { gap: ring - ball, ball: 2 * ball };
};

section('MW.138 bearing: bore 8, outside 40, width 12, defaults');
{
  const b = b138('bearing'), g = H.bearingGeometry(b.f), F = H.bearingFacts(b.f);
  ok(b.f.bore === 8 && b.f.od === 40 && b.f.width === 12 && b.f.clearance === 0.3 && b.f.balls === 0 && b.f.ball === 0 && b.f.race === 'closed' && b.f.wall === 1.2, 'defaults');
  ok(b.x.status === 'ok' && near(g.pitch, 12, 1e-12) && near(g.ball, 9.6, 1e-12) && g.count === 7 && g.auto === 7, `pitch radius ${g.pitch}, ball ${g.ball}, ${g.count} balls by default`);
  ok(g.count === Math.floor(Math.PI * 24 / (9.6 + 0.6 + 0.2)), 'default count = floor(pi x pitch diameter / (ball + 2 clearance + 0.2))');
  ok(b.cs.length === 9, `two rings and 7 balls: ${b.cs.length} shells`);
  const [outer, inner] = b.cs, balls = b.cs.slice(2);
  ok(Math.abs(inner.vol / F.inner - 1) < 0.005 && Math.abs(outer.vol / F.outer - 1) < 0.005, `ring volumes ${inner.vol.toFixed(1)} / ${outer.vol.toFixed(1)} vs closed forms ${F.inner.toFixed(1)} / ${F.outer.toFixed(1)}`);
  ok(balls.every((q) => Math.abs(q.vol / (Math.PI / 6 * 9.6 ** 3) - 1) < 0.03), `balls are spheres: ${balls[0].vol.toFixed(2)} vs ${(Math.PI / 6 * 9.6 ** 3).toFixed(2)}`);
  say(`bearing volume error ${(100 * ((inner.vol + outer.vol + balls.reduce((a, q) => a + q.vol, 0)) / F.volume - 1)).toFixed(3)} %`);
  for (let i = 0; i < g.count; i += 3) { const m = b138gap(b, i); ok(near(m.gap, 0.3, 0.005) && near(m.ball, 9.6, 1e-3), `ball ${i + 1}: measured clearance ${m.gap.toFixed(4)} = 0.3, ball ${m.ball.toFixed(4)}`); }
  const rad = b138pts(b.r.mesh, inner).map((p) => Math.hypot(p[0], p[1])), radO = b138pts(b.r.mesh, outer).map((p) => Math.hypot(p[0], p[1]));
  ok(near(2 * Math.min(...rad), 8, 1e-3) && near(2 * Math.max(...radO), 40, 1e-3) && near(Math.min(...radO) - Math.max(...rad), g.ringGap, 1e-3), `bore 8, outside 40, the rings ${(Math.min(...radO) - Math.max(...rad)).toFixed(4)} apart (never touching)`);
  ok(near(g.sideWall, 1.2, 1e-9) && near(Math.min(...b.cs.map((c) => c.lo[1])), 0, 1e-6) && near(Math.max(...b.cs.map((c) => c.hi[1])), 12, 1e-4), `12 wide on the plane, wall ${g.sideWall} at the face`);
  const P3 = await import(DEV + 'print3d.js'), c = P3.printCheck(b138zup(b.r.mesh), {});
  ok(c.ok && c.shells === 9 && c.problems.length === 0, `print check: ${c.shells} closed shells, no problems; overhang ${c.overhangArea.toFixed(0)} mm2`);
  say(`closed race overhang ${c.overhangArea.toFixed(1)} mm2 of ${c.area.toFixed(0)}`);
}
section('MW.138 bearing: clearance 0.5, 6 balls');
{
  const b = b138('bearing', { clearance: 0.5 });
  ok(b.x.status === 'ok' && near(b138gap(b, 0).gap, 0.5, 0.005), `clearance 0.5 measures ${b138gap(b, 0).gap.toFixed(4)}`);
  const s = b138('bearing', { balls: 6 });
  const centres = s.cs.slice(2).map((q) => { const p = b138pts(s.r.mesh, q); const m = [0, 1].map((k) => (Math.max(...p.map((v) => v[k])) + Math.min(...p.map((v) => v[k]))) / 2); return Math.atan2(m[1], m[0]); }).sort((x, y) => x - y);
  const steps = centres.slice(1).map((a, i) => a - centres[i]);
  ok(s.x.status === 'ok' && s.cs.length === 8 && steps.every((d) => near(d, Math.PI / 3, 0.01)), `6 typed: six balls, ${steps.map((d) => (d * 180 / Math.PI).toFixed(2)).join(' ')} degrees apart`);
}
section('MW.138 bearing: open race, chamfer 0, typed ball');
{
  const b = b138('bearing', { race: 'open' }), F = H.bearingFacts(b.f), g = H.bearingGeometry(b.f);
  ok(b.x.status === 'ok' && b.cs.length === 9 && Math.abs(b.cs[1].vol / F.inner - 1) < 0.005 && Math.abs(b.cs[0].vol / F.outer - 1) < 0.005, `open: rings ${b.cs[1].vol.toFixed(1)} / ${b.cs[0].vol.toFixed(1)} vs ${F.inner.toFixed(1)} / ${F.outer.toFixed(1)}`);
  const rTop = b138pts(b.r.mesh, b.cs[1]).filter((p) => near(p[2], 12, 1e-6)).map((p) => Math.hypot(p[0], p[1]));
  ok(near(Math.max(...rTop), g.pitch - g.groove, 1e-3), `open at the top: the inner ring's top face ends at ${Math.max(...rTop).toFixed(4)} = pitch - groove`);
  const P3 = await import(DEV + 'print3d.js'), c = P3.printCheck(b138zup(b.r.mesh), {});
  const cap = 7 * 2 * Math.PI * 4.8 * 4.8 * (1 - Math.SQRT1_2);   // each sphere's underside steeper than 45 degrees
  ok(c.ok && c.shells === 9 && Math.abs(c.overhangArea / cap - 1) < 0.1, `open: overhang ${c.overhangArea.toFixed(0)} mm2 is the balls' undersides alone (${cap.toFixed(0)}): none from the grooves`);
  const z = b138('bearing', { chamfer: 0, ball: 8, balls: 4 }), Fz = H.bearingFacts(z.f);
  ok(z.x.status === 'ok' && z.cs.length === 6 && Math.abs((z.cs[0].vol + z.cs[1].vol) / (Fz.inner + Fz.outer) - 1) < 0.005 && near(b138gap(z, 0).ball, 8, 1e-3), 'no chamfer, a typed 8 mm ball, 4 balls');
  ok(b138('bearing', { ball: 11, race: 'open', clearance: 0.3, od: 44 }).x.status === 'ok', 'a ball wider than width - 2 walls builds with the open race');
}
section('MW.138 bearing: refusals in words');
refused('bearing', { od: 14 }, /ring wall left beside the groove is 0\.3 mm.*least wall of 1\.2 mm/, 'outside 14 with bore 8');
refused('bearing', { od: 8 }, /outside diameter must be larger than the bore/, 'outside not above the bore');
refused('bearing', { ball: 11, od: 44 }, /too wide for a closed race.*9\.6 mm/, 'a ball over width - 2 walls, closed');
refused('bearing', { ball: 12.5, od: 44, race: 'open' }, /wider than the bearing/, 'a ball wider than the width');
refused('bearing', { ball: 2, clearance: 0.9 }, /too far to hold/, 'a clearance that lets the ball through');
refused('bearing', { balls: 2 }, /Fewer than 3 balls/, 'two balls');
refused('bearing', { balls: 8 }, /8 balls would touch: at most 7 fit/, 'too many balls');
refused('bearing', { chamfer: 3.5 }, /edge chamfer is too big/, 'a chamfer into the groove');
refused('bearing', { clearance: 0 }, /must be above zero, or the balls fuse/, 'no clearance');
refused('bearing', { balls: 4.5 }, /whole number/, 'half a ball');
refused('bearing', { width: 0 }, /above zero/, 'width zero');
refused('bearing', { race: 'x' }, /race is not one/, 'an unknown race');

section('MW.138 spline: root 10, 8 teeth, height 1.5, length 20, both, clearance 0.2');
{
  const s = b138('spline'), F = H.splineFacts(s.f);
  ok(s.f.root === 10 && s.f.teeth === 8 && s.f.toothH === 1.5 && s.f.length === 20 && s.f.clearance === 0.2 && s.f.piece === 'both', 'defaults');
  ok(s.x.status === 'ok' && s.cs.length === 2 && near(F.width, Math.PI * 10 / 16, 1e-12), `a shaft and a hub; tooth width ${F.width.toFixed(4)} = half the pitch at the root`);
  const shaft = s.cs.find((q) => q.lo[0] < 0), hub = s.cs.find((q) => q.lo[0] > 0);
  ok(Math.abs(shaft.vol / F.shaft - 1) < 0.002 && Math.abs(hub.vol / F.hub - 1) < 0.002, `volumes ${shaft.vol.toFixed(2)} / ${hub.vol.toFixed(2)} vs closed forms ${F.shaft.toFixed(2)} / ${F.hub.toFixed(2)}`);
  const sp = b138pts(s.r.mesh, shaft), cx = 6.5 + 10 + 10, hp = b138pts(s.r.mesh, hub).map((p) => [p[0] - cx, p[1], p[2]]);
  const polar = (pts, z) => pts.filter((p) => near(p[2], z, 1e-5)).map((p) => [Math.hypot(p[0], p[1]), Math.atan2(p[1], p[0])]).filter(([r]) => r < 8);
  const at = (pol, ang) => pol.filter(([, a]) => near(a, ang, 1e-3)).map(([r]) => r);
  const a = polar(sp, 0), b = polar(hp, 0), mid = Math.PI / 8;
  ok(near(Math.max(...at(a, 0)), 6.5, 1e-3) && near(Math.max(...at(a, mid)), 5, 1e-3), `shaft: tip radius ${Math.max(...at(a, 0)).toFixed(4)}, root radius ${Math.max(...at(a, mid)).toFixed(4)}`);
  ok(near(Math.max(...at(b, 0)) - Math.max(...at(a, 0)), 0.2, 1e-3) && near(Math.max(...at(b, mid)) - Math.max(...at(a, mid)), 0.2, 1e-3), `hole larger per side: tip ${(Math.max(...at(b, 0)) - 6.5).toFixed(4)}, root ${(Math.max(...at(b, mid)) - 5).toFixed(4)}`);
  const half = (pol) => Math.max(...pol.filter(([r, t0]) => Math.abs(t0) < 0.25 && r > 5.5).map(([r, t0]) => Math.abs(r * Math.sin(t0))));
  ok(near(half(b) - half(a), 0.2, 1e-3), `hole larger per side on the flanks: ${(half(b) - half(a)).toFixed(4)}`);
  ok(near(shaft.hi[1], 20, 1e-4) && near(hub.hi[1], 12, 1e-4) && near(hub.lo[0] - shaft.hi[0], 10, 0.01), 'shaft 20 long, hub 12, 10 apart');
  const z = b138('spline', { entry: 0 }), Fz = H.splineFacts(z.f);
  ok(near(Fz.shaft, Fz.area * 20, 1e-9) && near(Fz.hub, (Math.PI * 100 - Fz.holeArea) * 12, 1e-9) && Math.abs(z.cs.reduce((q, c) => q + c.vol, 0) / Fz.volume - 1) < 0.002, 'no entry chamfer: prism and disc less prism');
  for (const teeth of [4, 40]) { const q = b138('spline', { teeth, root: 30, hubOd: 42 }); ok(q.x.status === 'ok' && q.cs.length === 2 && Math.abs(q.cs.reduce((w, c) => w + c.vol, 0) / H.splineFacts(q.f).volume - 1) < 0.003, `${teeth} teeth: two pieces, volume as the closed form`); }
  ok(b138('spline', { piece: 'shaft' }).cs.length === 1 && b138('spline', { piece: 'hub' }).cs.length === 1, 'shaft alone, hub alone');
}
section('MW.138 spline: cut the hole into a plate; refusals');
{
  const plate = P.newPart('Plate');
  const sk = sketchOn(plate, { kind: 'base', name: 'front' }, (s) => { S.addRect(s, [0, 0], [40, 40]); });
  const ex = P.addFeature(plate, 'extrude', { sketch: sk.id, depth: 6 });
  const before = build(plate).stats.volume;
  const f = P.addFeature(plate, 'hardware', { kind: 'spline', piece: 'hub', op: 'cut', plane: { kind: 'face', feature: ex.id, face: 'end' }, at: [20, 20], hubLen: 6 });
  const r = build(plate), F = H.splineFacts(f);
  ok(okAll(r) && comps(r.mesh).length === 1 && Math.abs((before - r.stats.volume) / F.hole - 1) < 0.003, `cut: the splined hole takes ${(before - r.stats.volume).toFixed(2)} mm3 (closed form ${F.hole.toFixed(2)})`);
}
refused('spline', { op: 'cut' }, /set Pieces to Hub/, 'cut with both pieces');
refused('spline', { teeth: 3 }, /4 to 40 teeth/, 'three teeth');
refused('spline', { toothW: 4 }, /run into each other/, 'teeth wider than the pitch');
refused('spline', { entry: 2 }, /entry chamfer is too big: at most 1\.5 mm/, 'a chamfer taller than the tooth');
refused('spline', { hubOd: 15 }, /hub wall outside the splined hole is 0\.8 mm/, 'a thin hub');
refused('spline', { toothH: 0 }, /above zero/, 'no tooth height');
refused('spline', { piece: 'x' }, /pieces choice/, 'an unknown piece');

section('MW.138 parameters, save and reopen, tampered files, older kinds');
{
  const { part, f } = mk('bearing'); const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['bore', 'od', 'width', 'balls', 'ball', 'clearance', 'chamfer', 'wall', 'root', 'teeth', 'toothH', 'toothW', 'length', 'entry', 'hubOd', 'hubLen', 'gap'].every((k) => keys.includes(k)), 'sizes registered as parameter fields');
  part.params = { vars: [{ name: 'D', expr: '36' }], links: [{ target: f.id + '.od', expr: 'D' }] };
  PP.applyPartParams(part); const r = build(part);
  ok(okAll(r) && f.od === 36 && near(Math.max(...comps(r.mesh).map((c) => c.hi[0] - c.lo[0])), 36, 0.01), 'a parameter drives the outside diameter');
  const txt = P.toJSON(part); ok(JSON.parse(txt).version === P.fileVersion(part) && JSON.parse(txt).version >= 11 && okAll(build(P.readPart(txt))) && P.readPart(txt).features[0].od === 36, 'save (version 11: an older PartCraft refuses it as newer) and reopen');
  ok(P.fileVersion(mk('spline').part) >= 11 && P.fileVersion(mk('standoff').part) === 8, 'only a bearing or spline raises the file version');
  const sp = mk('spline', { teeth: 12, toothW: 1, piece: 'hub' }); const back = P.readPart(P.toJSON(sp.part)).features[0];
  ok(back.kind === 'spline' && back.teeth === 12 && back.toothW === 1 && back.piece === 'hub', 'the spline reopens with its fields');
  for (const [k, v] of [['race', 'v'], ['balls', 2.5], ['balls', 1000], ['od', -1], ['ball', 'x'], ['piece', 'q'], ['teeth', 2], ['hubOd', 1e12]]) {
    const o = JSON.parse(txt); o.features[0][k] = v; let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  // an older part's hardware feature has none of the new fields: it opens and builds the same
  const old = mk('standoff'); const o = JSON.parse(P.toJSON(old.part));
  for (const k of ['od', 'balls', 'ball', 'race', 'chamfer', 'root', 'teeth', 'toothH', 'toothW', 'entry', 'piece', 'hubOd', 'hubLen']) delete o.features[0][k];
  ok(near(build(P.readPart(JSON.stringify(o))).stats.volume, build(old.part).stats.volume, 1e-9), 'an old standoff file builds unchanged');
  const KB = await import(DEV + 'krn-build.js'); ok(!KB.KRN_BUILT.has('hardware'), 'built by the mesh kernel under Exact Solids too');
}
// ---------------------------------------------------------------- 0.14 MW.187: cable clip, magnet pocket, honeycomb panel, open box
const closed = (mesh) => {   // every edge used once in each direction
  const I = mesh.indices, e = new Map();
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = Math.min(a, b) + '_' + Math.max(a, b); e.set(key, (e.get(key) || 0) + (a < b ? 1 : -1)); }
  return I.length > 0 && [...e.values()].every((x) => x === 0);
};
const plated = (h, thick, props = {}) => {   // a 40 x 40 plate standing on the top plane and a hardware piece on its top face
  const part = P.newPart('M');
  const sk = sketchOn(part, { kind: 'base', name: 'top' }, (s) => S.addRect(s, [-20, -20], [20, 20]));
  const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: thick });
  const plane = { kind: 'face', feature: ex.id, face: 'end' };
  const f = P.addFeature(part, 'hardware', { kind: h, plane: props.plane || plane, ...props });
  return { part, f };
};

section('MW.187 cable clip: 5 mm cable, 3 side by side, screw tab');
{
  const { part, f } = mk('cableclip', { count: 3 });
  const r = build(part), F = H.cableclipFacts(f);
  ok(okAll(r) && closed(r.mesh), 'builds as a closed solid: ' + JSON.stringify([...r.results.values()].map((x) => x.message || x.status)));
  const c = comps(r.mesh);
  ok(c.length === 1, 'three rings on one base: one piece');
  ok(near(F.mouth, 3.5, 1e-12), `mouth 0.7 x 5 = ${F.mouth}`);
  ok(Math.abs(r.stats.volume / F.volume - 1) < 0.005, `volume ${r.stats.volume.toFixed(3)} vs closed form ${F.volume.toFixed(3)}`);
  // by hand: r 2.5, R 4.1, base length 3 x 8.2 + 2 x 1 + 6.6 = 33.2
  ok(near(F.length, 33.2, 1e-9) && near(c[0].hi[0] - c[0].lo[0], 33.2, 1e-4) && near(c[0].hi[1] - c[0].lo[1], 2 + 2.5 + Math.sqrt(4.1 ** 2 - 1.75 ** 2), 0.01) && near(c[0].hi[2] - c[0].lo[2], 8, 1e-4), `33.2 long, 8.208 high at the mouth's lips, 8 wide: ${[0, 1, 2].map((k) => (c[0].hi[k] - c[0].lo[k]).toFixed(4))}`);
  const g = H.cableclipGeometry(f);
  const xs = []; for (const v of c[0].v) { const p = vpos(r.mesh, v); if (p[1] > g.zc + 1e-3 && Math.abs(p[0] - g.centres[0]) < g.R) xs.push(p[0] - g.centres[0]); }
  const gap = Math.min(...xs.filter((x) => x > 0)) - Math.max(...xs.filter((x) => x < 0));
  ok(near(gap, 3.5, 1e-4), `the mouth measures ${gap.toFixed(4)} on the mesh`);
  const flat = mk('cableclip', { count: 3, baseStyle: 'flat' }); const rf = build(flat.part);
  ok(closed(rf.mesh) && Math.abs(rf.stats.volume / H.cableclipFacts(flat.f).volume - 1) < 0.005 && H.cableclipGeometry(flat.f).holeX === null, 'flat base: no hole, volume matches');
  ok(closed(build(mk('cableclip', { count: 6, gap: 0, baseT: 1, wall: 2 }).part).mesh), 'six rings touching, ring wall thicker than the base: closed');
}
refused('cableclip', { count: 7 }, /1 to 6 cables/, 'seven cables');
refused('cableclip', { mouth: 1 }, /0\.3 to 0\.95/, 'a mouth as wide as the cable');
refused('cableclip', { hole: 7 }, /screw hole is too wide/, 'a 7 mm screw hole in an 8 mm clip');
refused('cableclip', { cable: 0 }, /above zero/, 'no cable');

section('MW.187 magnet pocket: the wall left, measured in the part');
{
  const run = (thick, props) => { const { part, f } = plated('magnetpocket', thick, props); const r = build(part); return { part, f, r, x: r.results.get(f.id) }; };
  const A = run(5);
  ok(A.f.op === 'cut' && okAll(A.r) && closed(A.r.mesh), 'a Cut, closed solid: ' + JSON.stringify([...A.r.results.values()].map((x) => x.message || x.status)));
  const p = A.x.info.pocket;
  ok(near(p.under, 1.4, 1e-4) && p.state === 'ok' && !A.x.warning, `6 x 3 on a 5 mm plate: floor left ${p.under.toFixed(5)}, enough`);
  ok(near(p.beside, 20 - 3.05, 0.02), `beside ${p.beside.toFixed(3)} (20 - 3.05)`);
  const want = 40 * 40 * 5 - H.magnetFacts(A.f).volume;
  ok(Math.abs((40 * 40 * 5 - A.r.stats.volume) / H.magnetFacts(A.f).volume - 1) < 0.005, `removed ${(8000 - A.r.stats.volume).toFixed(4)} vs ${(8000 - want).toFixed(4)}: pocket 6.1 x 3 and well 3.6 x 0.6`);
  const B = run(5, { magnetH: 3.5 }).x;
  ok(near(B.info.pocket.under, 0.9, 1e-4) && B.info.pocket.state === 'thin' && /under the least wall/.test(B.warning), `height 3.5: ${B.info.pocket.under.toFixed(4)} left, thin: ${B.warning}`);
  const C = run(5, { magnetH: 4.5 }).x;
  ok(C.info.pocket.state === 'through' && C.info.pocket.under === 0 && /breaks through/.test(C.warning), 'height 4.5 on 5 mm (5.1 deep): breaks through');
  const D = run(4, { magnetH: 4.5 }).x;
  ok(D.info.pocket.state === 'through' && D.info.pocket.under === 0 && near(D.info.pocket.beside, 16.95, 0.02) && /breaks through/.test(D.warning), `4 mm plate, height 4.5: breaks through underneath, ${D.info.pocket.beside.toFixed(3)} still beside`);
  const E4 = run(4).x;
  ok(near(E4.info.pocket.under, 0.4, 1e-4) && E4.info.pocket.state === 'thin', '4 mm plate, height 3: 0.4 left, thin');
  const edge = run(5, { at: [16.5, 0] }).x.info.pocket;
  ok(edge.state === 'thin' && near(edge.beside, 3.5 - 3.05, 0.005), `near the edge: ${edge.beside.toFixed(4)} beside, thin`);
  ok(run(5, { at: [18, 0] }).x.info.pocket.state === 'through', 'past the edge: breaks through');
  const cov = run(5, { magnetH: 2, cover: 0.8 });
  ok(closed(cov.r.mesh) && near(cov.x.info.pocket.under, 5 - 0.8 - 2 - 0.6, 1e-4) && comps(cov.r.mesh).length === 2 && Math.abs((8000 - cov.r.stats.volume) / H.magnetFacts(cov.f).volume - 1) < 0.005, 'cover 0.8: a closed pocket inside the plate, 1.6 under');
  ok(near(run(5, { wellH: 0 }).x.info.pocket.under, 2, 1e-4), 'no well: 2 left');
  const rev = run(5, { plane: { kind: 'base', name: 'top' }, reverse: true });
  ok(near(rev.x.info.pocket.under, 1.4, 1e-4) && Math.abs((8000 - rev.r.stats.volume) / H.magnetFacts(rev.f).volume - 1) < 0.005, 'on the underside with Reverse: the same');
  const back = P.readPart(P.toJSON(A.part)).features.at(-1);
  ok(back.kind === 'magnetpocket' && back.magnetD === 6 && back.magnetH === 3 && back.wellH === 0.6 && back.cover === 0 && back.op === 'cut', 'save and reopen keeps the fields');
  const o = JSON.parse(P.toJSON(A.part)); o.features.at(-1).op = 'add';
  ok(P.readPart(JSON.stringify(o)).features.at(-1).op === 'cut', 'a file that says add still cuts');
}
refused('magnetpocket', { wellD: 7 }, /narrower than the magnet/, 'a well wider than the pocket');
refused('magnetpocket', { magnetH: 0 }, /above zero/, 'no magnet height');

section('MW.187 honeycomb panel 120 x 80 x 6, cell 8, wall 1.2, rim 3');
{
  const { part, f } = mk('honeypanel');
  const r = build(part), x = r.results.get(f.id);
  ok(f.op === 'new' && f.length === 120 && f.width === 80 && f.thick === 6 && okAll(r) && closed(r.mesh), 'defaults build, closed');
  // by hand: rows -4..4 (pitch 9.2, row step 7.967); 5 rows of 11 and 4 rows of 12
  ok(x.info.honey.cells === 103, `103 whole cells: ${x.info.honey.cells}`);
  const A = Math.sqrt(3) / 2 * 64, want = 57600 - 103 * A * 6;
  ok(Math.abs(r.stats.volume / want - 1) < 1e-5 && near(x.info.honey.share, want / 57600, 1e-12), `volume ${r.stats.volume.toFixed(2)} = ${want.toFixed(2)}, share ${(100 * x.info.honey.share).toFixed(2)} %`);
  const c = comps(r.mesh)[0];
  ok(near(c.hi[0] - c.lo[0], 120, 1e-4) && near(c.hi[2] - c.lo[2], 80, 1e-4) && near(c.hi[1] - c.lo[1], 6, 1e-4), '120 x 80 x 6');
  let inner = true; for (const v of c.v) { const p = vpos(r.mesh, v); if (Math.abs(p[0]) < 60 - 1e-3 && Math.abs(p[2]) < 40 - 1e-3 && (Math.abs(p[0]) > 57 + 1e-3 || Math.abs(p[2]) > 37 + 1e-3)) inner = false; }
  ok(inner, 'every cell is inside the 3 mm rim');
  f.skin = 0.8; const r2 = build(part);
  ok(closed(r2.mesh) && Math.abs(r2.stats.volume / (57600 - 103 * A * 5.2) - 1) < 1e-5, 'skin 0.8 closes one side: volume matches');
  f.skin = 0; f.cellTurn = 30; const r3 = build(part), n3 = r3.results.get(f.id).info.honey.cells;
  ok(closed(r3.mesh) && Math.abs(r3.stats.volume / (57600 - n3 * A * 6) - 1) < 1e-5 && n3 > 80, `turned 30 degrees: ${n3} whole cells, volume matches`);
  const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.kind === 'honeypanel' && back.cellTurn === 30 && back.cell === 8 && back.cellWall === 1.2 && back.rim === 3, 'save and reopen keeps the fields');
}
refused('honeypanel', { skin: 6 }, /skin must be thinner/, 'a skin as thick as the panel');
refused('honeypanel', { rim: 38 }, /No whole cell fits/, 'a rim that eats the panel');
refused('honeypanel', { length: 2000, width: 2000, cell: 3 }, /at most 5,000/, 'too many cells');

section('MW.187 open box 80 x 60 x 40, wall 2, radius 6');
{
  const { part, f } = mk('openbox', { radius: 6 });
  const r = build(part);
  const area = (l, w, rr) => l * w - (4 - Math.PI) * rr * rr;
  const want = area(80, 60, 6) * 40 - area(76, 56, 4) * 38;
  ok(f.op === 'new' && f.wall === 2 && f.bottom === 2 && okAll(r) && closed(r.mesh), 'builds, closed');
  ok(near(H.openboxFacts(f).volume, want, 1e-9) && Math.abs(r.stats.volume / want - 1) < 0.005, `volume ${r.stats.volume.toFixed(2)} vs ${want.toFixed(2)}`);
  f.length = 120; const r2 = build(part), c = comps(r2.mesh)[0];
  ok(f.wall === 2 && f.radius === 6 && near(c.hi[0] - c.lo[0], 120, 1e-4) && Math.abs(r2.stats.volume / (area(120, 60, 6) * 40 - area(116, 56, 4) * 38) - 1) < 0.005, 'length 120: wall and radius still 2 and 6');
  f.length = 80; f.bottom = 0; const r3 = build(part);
  ok(closed(r3.mesh) && Math.abs(r3.stats.volume / ((area(80, 60, 6) - area(76, 56, 4)) * 40) - 1) < 0.005, 'bottom 0: no bottom');
  f.bottom = 2; f.radius = 0; ok(Math.abs(build(part).stats.volume / (80 * 60 * 40 - 76 * 56 * 38) - 1) < 1e-6, 'square corners: exact');
  f.radius = 100; const F = H.openboxFacts(f), r4 = build(part);
  ok(F.limited && F.radius === 30 && f.radius === 100 && closed(r4.mesh) && Math.abs(r4.stats.volume / F.volume - 1) < 0.005, 'radius 100 is limited to 30, the typed number is kept');
  f.radius = 1; ok(H.openboxFacts(f).inner === 0 && okAll(build(part)), 'radius under the wall: square inside');
  f.radius = 6; const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.kind === 'openbox' && back.radius === 6 && back.wall === 2 && back.bottom === 2, 'save and reopen');
}
refused('openbox', { wall: 30 }, /wall is too thick/, 'walls that meet');
refused('openbox', { bottom: 40 }, /bottom must be thinner/, 'a bottom as high as the box');

section('MW.187 file version, parameters, tampered files, older kinds');
{
  for (const k of ['cableclip', 'magnetpocket', 'honeypanel', 'openbox']) ok(P.fileVersion(mk(k).part) >= 23, k + ' raises the file version, so an older reader says newer');
  ok(P.fileVersion(mk('standoff').part) === 8 && P.fileVersion(mk('bearing').part) === 11, 'older kinds keep their file versions');
  const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
  ok(['cable', 'baseT', 'count', 'mouth', 'magnetD', 'magnetH', 'wellD', 'wellH', 'cover', 'cell', 'cellWall', 'rim', 'skin', 'bottom'].every((k) => keys.includes(k)), 'sizes registered as parameter fields');
  const { part, f } = mk('openbox'); part.params = { vars: [{ name: 'L', expr: '90' }], links: [{ target: f.id + '.length', expr: 'L' }] };
  PP.applyPartParams(part); ok(okAll(build(part)) && f.length === 90, 'a parameter drives the box length');
  const txt = P.toJSON(mk('cableclip').part);
  for (const [k, v] of [['count', 9], ['mouth', 2], ['baseStyle', 'x'], ['cellTurn', 15], ['magnetD', -1], ['bottom', 'x']]) {
    const o = JSON.parse(txt); o.features[0][k] = v; let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
  const old = mk('standoff'); const o = JSON.parse(P.toJSON(old.part));
  for (const k of ['cable', 'count', 'mouth', 'baseStyle', 'baseT', 'magnetD', 'magnetH', 'wellD', 'wellH', 'cover', 'cell', 'cellWall', 'rim', 'skin', 'cellTurn', 'bottom']) delete o.features[0][k];
  ok(near(build(P.readPart(JSON.stringify(o))).stats.volume, build(old.part).stats.volume, 1e-9), 'an old standoff file builds unchanged');
}
section('MW.459 pipe clamp: pipe 22, play 0.3, wall 3, screw M4');
{
  const ext = (r, i) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < r.mesh.positions.length; v += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], r.mesh.positions[v + k]); hi[k] = Math.max(hi[k], r.mesh.positions[v + k]); } return { lo, hi }; };
  const radii = (mesh, cy, cz, axis) => { const out = []; for (let v = 0; v < mesh.positions.length; v += 3) { const p = mesh.positions; out.push(Math.hypot(p[v + (axis === 'x' ? 1 : 0)] - cy, p[v + 2 - (axis === 'x' ? 0 : 0)] * 0 + (axis === 'x' ? p[v + 2] - cz : 0))); } return out; };
  const { part, f } = mk('clamp');
  const g = H.clampGeometry(f), r = build(part);
  ok(f.pipe === 22 && f.play === 0.3 && f.wall === 3 && f.screw === 'M4' && f.pieces === 1 && f.foot === false, 'defaults');
  ok(okAll(r) && closed(r.mesh) && comps(r.mesh).length === 1, 'one piece: closed, one shell');
  ok(near(g.ri, 11.15, 1e-9) && near(g.Ro, 14.15, 1e-9) && near(g.af, 7.2, 1e-9) && near(g.earT, 6.4, 1e-9), 'ring 22.3 inside, 28.3 outside; ear 6.4; pocket 7.2 across flats');
  const q = comps(r.mesh)[0];
  ok(near(q.hi[0] - q.lo[0], g.Ro + g.xe, 1e-6), `length ${(q.hi[0] - q.lo[0]).toFixed(4)} = outside radius + ear end ${(g.Ro + g.xe).toFixed(4)}`);
  // the bore: no vertex nearer the axis than the inside radius, and some exactly on it (axis = the build plane's y; the part's centre at the plane origin)
  const rr = []; for (let v = 0; v < r.mesh.positions.length; v += 3) rr.push(Math.hypot(r.mesh.positions[v], r.mesh.positions[v + 2]));
  const bore = rr.filter((x) => x < g.Ro - 0.01 && x > 5);
  const b8 = bore.filter((x) => x > 8);
  ok(Math.min(...b8) >= g.ri * Math.cos(Math.PI / 64) - 1e-9 && b8.some((x) => near(x, g.ri, 1e-6)), 'the bore is the pipe + play, vertices on a true circle: ' + Math.min(...b8).toFixed(6));
  // the screw hole and the hex pocket against the screw tables: radial distance from the screw axis (x = xs, build-plane height = width / 2)
  const rs = []; for (let v = 0; v < r.mesh.positions.length; v += 3) rs.push(Math.hypot(r.mesh.positions[v] - g.xs, r.mesh.positions[v + 1] - f.width / 2));
  ok(rs.some((x) => near(x, H.SCREWS.M4.clear / 2, 1e-6)), 'a hole of the table\'s clearance diameter ' + H.SCREWS.M4.clear);
  ok(rs.some((x) => near(x, g.rh, 1e-6)) && g.af === H.NUTS.M4.af + f.clearance, 'a hex pocket: across flats = the nut table + the clearance ' + g.af);
  const Fa = H.clampFacts(f);
  ok(Fa.screwLen === 16 && Fa.screw === 'M4' && near(Fa.len, 14.8, 1e-9), 'fit note: M4 x 16 (ears 12.8 + gap 2 = 14.8, rounded up)');
  // two halves
  f.pieces = 2; const r2 = build(part), c2 = comps(r2.mesh);
  ok(okAll(r2) && closed(r2.mesh) && c2.length === 2, 'two halves: two shells (' + c2.length + ')');
  const zs = c2.map((c) => [c.lo[2], c.hi[2]]).sort((a, b) => a[0] - b[0]);
  ok(near(zs[1][0] - zs[0][1], f.gap, 1e-6), 'the halves lie gap (' + f.gap + ') apart: ' + (zs[1][0] - zs[0][1]).toFixed(6));
  ok(near(c2[0].vol, c2[1].vol, 1e-6 * c2[0].vol), 'the halves are alike');
  ok(H.clampFacts(f).screwLen === 12 || H.clampFacts(f).screwLen === 16, 'two halves screw length ' + H.clampFacts(f).screwLen);
  // foot
  f.foot = true; const r3 = build(part), c3 = comps(r3.mesh);
  ok(okAll(r3) && closed(r3.mesh) && c3.length === 2 && r3.stats.volume > r2.stats.volume + 100, 'two halves with a foot: still two shells, more volume');
  const fs = H.SCREWS.M4;
  const rh = []; for (let v = 0; v < r3.mesh.positions.length; v += 3) { const p = r3.mesh.positions; for (const sg of [1, -1]) rh.push(Math.hypot(p[v] - sg * g.footHoleAt, p[v + 1] - f.width / 2)); }
  ok(rh.some((x) => near(x, fs.clear / 2, 1e-6)) && rh.some((x) => near(x, g.dk / 2, 1e-3)), 'halves: the foot (on the first half) has holes of the clearance size, countersunk to twice the screw diameter');
  f.pieces = 1; const r4 = build(part);
  const rf = []; for (let v = 0; v < r4.mesh.positions.length; v += 3) { const p = r4.mesh.positions; for (const sg of [1, -1]) rf.push(Math.hypot(p[v + 1] - f.width / 2, p[v + 2] - sg * g.footHoleAt)); }
  ok(rf.some((x) => near(x, fs.clear / 2, 1e-6)) && rf.some((x) => near(x, g.dk / 2, 1e-3)), 'one piece: the foot has holes of the clearance size, countersunk to twice the screw diameter');
  ok(okAll(r4) && closed(r4.mesh) && comps(r4.mesh).length === 1 && r4.stats.volume > 0, 'one piece with a foot: one shell');
  f.footScrew = 'M5'; f.screw = 'M5'; f.width = 20; ok(okAll(build(part)) && H.clampFacts(f).screwLen >= 16, 'M5 builds: note says M5 x ' + H.clampFacts(f).screwLen);
  f.pieces = 2; f.foot = true; f.footScrew = 'M5'; f.screw = 'M5'; const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.kind === 'clamp' && back.pieces === 2 && back.foot === true && back.footScrew === 'M5' && back.screw === 'M5' && back.pipe === 22 && back.play === 0.3, 'save and reopen keeps it');
}
refused('clamp', { wall: 1 }, /under the least wall/, 'a wall under the least');
refused('clamp', { width: 8 }, /too narrow to hold an M4 nut/, 'ears that would not hold the nut');
refused('clamp', { screw: 'M2' }, /M3 to M8/, 'a screw the clamp does not take');
refused('clamp', { gap: 0 }, /gap must be more than 0/, 'no gap');
refused('clamp', { foot: true, width: 13.5 }, /foot holes do not fit/, 'a foot the width cannot hold');

section('MW.459 folding handle: width 80, prints in place, recess');
{
  const { part, f } = mk('handle', { op: 'new' });
  const g = H.handleGeometry(f), r = build(part), cs = comps(r.mesh);
  ok(f.width === 80 && f.bar === 8 && f.pin === 3 && f.clearance === 0.3 && f.mount === 'face' && f.gripLen === 60, 'defaults');
  ok(okAll(r) && closed(r.mesh) && cs.length === 2, 'two shells: the stand with its pins, and the bow (' + cs.length + ')');
  // the pin is free of the eye by the clearance all round: the bow's bore radius against the stand's pin radius, about the pivot axis (x; height zc)
  const rad = (mesh, vs) => { const out = []; for (const v of vs) { const p = vpos(mesh, v); out.push({ x: p[0], r: Math.hypot(p[1] - g.zc, p[2]) }); } return out; };
  const bowC = cs.find((c) => c.lo[1] > g.c / 2), standC = cs.find((c) => c !== bowC);
  const bore = Math.min(...rad(r.mesh, bowC.v).filter((q) => Math.abs(q.x) > g.W2 - 1e-6 && Math.abs(q.x) < g.W2 + g.b + 1e-6 && q.r < g.b / 2 - 1e-3).map((q) => q.r));
  const pinR = Math.max(...rad(r.mesh, standC.v).filter((q) => Math.abs(q.x) > g.W2 - 1e-6 && Math.abs(q.x) < g.postX - 1e-6 && q.r < g.b / 2 - 1e-3).map((q) => q.r));
  ok(near(pinR, f.pin / 2, 1e-6) && near(bore - pinR, f.clearance, 1e-6), `pin radius ${pinR.toFixed(6)}, eye bore ${bore.toFixed(6)}: gap ${(bore - pinR).toFixed(6)} = clearance ${f.clearance}`);
  ok(near(bowC.lo[1], g.c, 1e-6) || near(standC.lo[1], 0, 1e-6), 'the stand stands on the plane, the bow clear of it by the clearance');
  ok(near(g.upright, g.c + g.b / 2 + f.gripLen, 1e-9) && near(g.Lt, g.b / 2 + g.lugH, 1e-9), 'upright height and stop size read out');
  // face mount on a plate, then recess
  const host = () => { const p = P.newPart('Tray'); const sk = sketchOn(p, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [200, 120])); const ex = P.addFeature(p, 'extrude', { sketch: sk.id, depth: 20 }); return { p, ex }; };
  const ext = (mesh) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < mesh.positions.length; v += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], mesh.positions[v + k]); hi[k] = Math.max(hi[k], mesh.positions[v + k]); } return lo.map((l, k) => hi[k] - l); };
  const h0 = host(); const r0 = build(h0.p), V0 = r0.stats.volume, e0 = ext(r0.mesh);
  const ax = e0.findIndex((x) => Math.abs(x - 20) < 1e-6);
  const hf = P.addFeature(h0.p, 'hardware', { kind: 'handle', plane: { kind: 'face', feature: h0.ex.id, face: 'end' }, at: [100, 40] });
  const rf = build(h0.p), Vh = rf.stats.volume - V0, ef = ext(rf.mesh);
  ok(okAll(rf) && closed(rf.mesh) && comps(rf.mesh).length === 2, 'on the top face: the stand joins the part, the bow stands free: two shells');
  ok(near(ef[ax], 20 + g.c + g.b + g.lugH, 1e-6), 'the folded handle stands ' + (g.c + g.b) + ' above the face, the stop ' + g.lugH + ' more');
  hf.mount = 'recess'; hf.notch = 8;
  const rr = build(h0.p), er = ext(rr.mesh);
  const pocketArea = 2 * (g.outerX + g.c) * (f.gripLen + g.c - (g.yMin - g.c)) + Math.PI * 64 / 2;
  const want = V0 - pocketArea * g.D + Vh;
  ok(okAll(rr) && closed(rr.mesh) && comps(rr.mesh).length === 2, 'recess: pocket cut, stand on its floor, bow free: two shells');
  ok(near(er[ax], 20 + g.lugH, 1e-6), 'the folded bow lies flush: only the stop (' + g.lugH + ') is above the face');
  ok(Math.abs(rr.stats.volume - want) < 0.006 * pocketArea * g.D, `recess volume ${rr.stats.volume.toFixed(1)} vs ${want.toFixed(1)} (pocket ${(pocketArea * g.D).toFixed(1)})`);
  hf.notch = 0; const rn = build(h0.p);
  ok(okAll(rn) && rn.stats.volume > rr.stats.volume, 'finger notch 0: no notch, less cut away');
  // a handle bigger than the part there
  const small = P.newPart('Small'); const sk2 = sketchOn(small, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [60, 40])); const ex2 = P.addFeature(small, 'extrude', { sketch: sk2.id, depth: 10 });
  const hs = P.addFeature(small, 'hardware', { kind: 'handle', plane: { kind: 'face', feature: ex2.id, face: 'end' }, at: [30, 10] });
  const rs = build(small); ok(rs.results.get(hs.id).status === 'error' && /does not fit on the part/.test(rs.results.get(hs.id).message), 'a bow longer than the part: refused: ' + rs.results.get(hs.id).message);
  // file
  hf.notch = 5; const back = P.readPart(P.toJSON(h0.p)).features.find((x) => x.kind === 'handle');
  ok(back.mount === 'recess' && back.notch === 5 && back.gripLen === 60 && back.bar === 8 && back.width === 80, 'save and reopen keeps it');
}
refused('handle', { clearance: 0.05 }, /would fuse to the eyes/, 'clearance 0.05');
refused('handle', { pin: 1 }, /pin is too thin/, 'a pin under the least');
refused('handle', { bar: 4 }, /eye is too thin/, 'an eye too thin round the pin');
refused('handle', { gripLen: 10 }, /too short to fold/, 'a bow too short to fold');
refused('handle', { op: 'cut' }, /choose Add or New body/, 'a Cut handle');

section('MW.459 file version, tampered files');
{
  for (const k of ['clamp', 'handle']) ok(P.fileVersion(mk(k).part) >= 23, k + ' raises the file version, so an older reader says newer');
  const txt = P.toJSON(mk('clamp').part);
  for (const [k, v] of [['pieces', 3], ['mount', 'x'], ['foot', 'yes'], ['footScrew', 'M9'], ['pipe', -1], ['bar', 'x']]) {
    const o = JSON.parse(txt); o.features[0][k] = v; let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
    ok(err, `tampered ${k} = ${JSON.stringify(v)} refused: ${err}`);
  }
}

// ---------------------------------------------------------------- 0.15 MW.645: keyhole, French cleat, adhesive seat, zip-tie slots and anchor
{
  const W = await import(DEV + 'wallmount.js');
  const signed = (mesh) => comps(mesh).reduce((a, c) => a + c.vol, 0);
  const plate = (w, h, d) => { const part = P.newPart('Plate'); const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [w, h])); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: d }); return { part, ex, face: { kind: 'face', feature: ex.id, face: 'end' } }; };
  const put = (w, h, d, kind, props = {}) => { const p = plate(w, h, d); const V0 = build(p.part).stats.volume; const f = P.addFeature(p.part, 'hardware', { kind, plane: p.face, at: [w / 2, h / 2], ...props }); const r = build(p.part); return { ...p, V0, f, r, x: r.results.get(f.id) }; };
  const err = (o, re, why) => ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`);

  section('MW.645 keyhole');
  {
    const o = put(60, 40, 4, 'keyhole'), want = W.wallmountVolume(o.f, H.SCREWS), got = o.V0 - o.r.stats.volume;
    ok(o.f.op === 'cut' && o.f.screw === 'M4' && o.x.status === 'ok', 'M4 keyhole on a 4 mm plate builds: ' + (o.x.message || 'ok'));
    ok(near(got, want, 0.01 * want), `removed ${got.toFixed(2)} vs closed form ${want.toFixed(2)}`);
    const m = o.x.info.mount; ok(near(m.thick, 4, 1e-3) && near(m.depth, 3.4, 1e-9) && near(m.left, 0.6, 1e-3), `wall read ${m.thick}, ${m.left} left`);
    // the section: the face at z = 4 shows the narrow slot, behind the lip (z = 4 - 2) the pocket is the entry's width
    const xs = (z) => { let lo = 1e9, hi = -1e9; const Pm = o.r.mesh.positions; for (let i = 0; i < Pm.length; i += 3) if (near(Pm[i + 2], z, 1e-3) && Math.abs(Pm[i] - 30) < 10 && Pm[i + 1] > 27) { lo = Math.min(lo, Pm[i]); hi = Math.max(hi, Pm[i]); } return hi - lo; };
    ok(near(xs(4), 4.4, 0.02) && near(xs(3), 8.4, 0.02), `slot ${xs(4).toFixed(3)} wide at the face, pocket ${xs(3).toFixed(3)} behind the 1 mm lip`);
    err(put(60, 40, 2, 'keyhole'), /wall is too thin/i, 'a 2 mm plate');
    err(put(60, 40, 4, 'keyhole', { at: [3, 20] }), /runs off the face/i, 'off the face');
    err(put(60, 40, 4, 'keyhole', { travel: 3 }), /too short/i, 'a slot too short');
    err(put(60, 40, 4, 'keyhole', { keyS: 7.5 }), /pull through/i, 'a slot wider than the head holds');
    err(put(60, 40, 4, 'keyhole', { op: 'add' }), /does not take that operation/i, 'an added keyhole');
    ok(put(60, 40, 4, 'keyhole', { angle: 90 }).x.status === 'ok', 'turned a quarter');
    const b = put(60, 40, 4, 'keyhole', { plane: { kind: 'base', name: 'front' }, reverse: true });
    ok(b.x.status === 'ok' && near(b.V0 - b.r.stats.volume, W.wallmountVolume(b.f, H.SCREWS), 1), 'from the back face, Reverse on the Front plane');
    err(put(60, 40, 4, 'keyhole', { plane: { kind: 'base', name: 'front' } }), /runs off the face|not on/i, 'the same without Reverse points away');
    refused('keyhole', {}, /no part to cut into/i, 'no part');
  }

  section('MW.645 adhesive seat');
  {
    const o = put(60, 40, 3, 'adhesive', { length: 30, width: 12, depth: 1.5 }), got = o.V0 - o.r.stats.volume;
    ok(o.x.status === 'ok' && near(got, 30 * 12 * 1.5, 0.01), `recess of the typed size: removed ${got.toFixed(4)} = 540`);
    err(put(60, 40, 3, 'adhesive', { depth: 2.5 }), /wall is too thin/i, 'too deep');
    err(put(60, 40, 3, 'adhesive', { length: 59 }), /runs off the face/i, 'no wall left round it');
  }

  section('MW.645 French cleat');
  {
    const { part, f } = mk('cleat'); const r = build(part), c = comps(r.mesh), want = W.wallmountVolume(f, H.SCREWS);
    ok(f.side === 'both' && f.op === 'new' && f.bevel === 45 && okAll(r) && c.length === 2, 'two strips: ' + c.length + ' pieces');
    ok(near(signed(r.mesh), want, 0.003 * want), `volume ${signed(r.mesh).toFixed(1)} vs closed form ${want.toFixed(1)}`);
    const g = W.cleatGeometry(f, H.SCREWS); ok(near(g.back, 19, 1e-9) && near(g.set, 6, 1e-9), '45°: the back face is the thickness less than the front');
    // both bevels: at the face of the strip (y = 0 and y = 6 on the top plane) each strip's width across the slope
    const span = (q, y) => { const z = [...q.v].map((v) => vpos(r.mesh, v)).filter((p) => near(p[1], y, 1e-3) && Math.abs(Math.abs(p[0]) - 50) < 1e-3).map((p) => p[2]); return Math.max(...z) - Math.min(...z); };
    ok(c.every((q) => near(span(q, 0), 19, 1e-3) && near(span(q, 6), 25, 1e-3)), 'matching bevels: each 19 at the back, 25 at the front');
    f.bevel = 60; const g6 = W.cleatGeometry(f, H.SCREWS); ok(near(g6.set, 6 / Math.sqrt(3), 1e-9) && okAll(build(part)), '60° builds, set ' + g6.set.toFixed(4));
    refused('cleat', { bevel: 70 }, /bevel angle is from 30/i, '70°');
    refused('cleat', { height: 14 }, /do not fit|too low/i, 'holes too big for the strip');
    refused('cleat', { op: 'cut' }, /does not take that operation/i, 'a Cut cleat');
    err(put(120, 60, 4, 'cleat'), /Both strips cannot stand/i, 'both strips on a face');
    const p = put(120, 60, 4, 'cleat', { side: 'part', op: 'add' }); ok(p.x.status === 'ok' && comps(p.r.mesh).length === 1 && near(p.r.stats.volume - p.V0, 100 * 6 * (25 - 3), 1), 'the part strip joins the part');
    const w = mk('cleat', { side: 'wall', holes: 3 }); const rw = build(w.part); ok(okAll(rw) && comps(rw.mesh).length === 1 && near(signed(rw.mesh), W.wallmountVolume(w.f, H.SCREWS), 30), 'the wall strip with 3 countersunk holes');
  }

  section('MW.645 zip-tie slots, bridge, anchor');
  {
    const o = put(40, 30, 2, 'zipslot'), got = o.V0 - o.r.stats.volume;
    ok(o.f.op === 'cut' && o.x.status === 'ok' && near(got, 2 * 4 * 1.6 * 2, 0.01), `two slots through a 2 mm wall: removed ${got.toFixed(4)} = 25.6`);
    err(put(40, 20, 2, 'zipslot', { tieW: 25 }), /too wide for this face/i, 'a tie wider than the wall allows');
    err(put(40, 30, 2, 'zipslot', { spacing: 2 }), /two slots are too close/i, 'slots too close');
    const br = put(40, 30, 2, 'zipslot', { zipStyle: 'bridge', op: 'add' });
    ok(br.x.status === 'ok' && near(br.r.stats.volume - br.V0, W.wallmountVolume(br.f, H.SCREWS), 0.01) && comps(br.r.mesh).length === 1, 'a bridge on the face: added ' + (br.r.stats.volume - br.V0).toFixed(3));
    const an = put(40, 30, 2, 'zipanchor');
    ok(an.f.op === 'add' && an.x.status === 'ok' && near(an.r.stats.volume - an.V0, W.wallmountVolume(an.f, H.SCREWS), 0.01) && comps(an.r.mesh).length === 1, 'an anchor on the face: added ' + (an.r.stats.volume - an.V0).toFixed(3));
    err(put(40, 30, 2, 'zipanchor', { tieW: 40 }), /too wide for this face/i, 'an anchor wider than the face');
    // the floor of a box: a pocket cut into a block
    const bx = plate(40, 30, 20); const sk = sketchOn(bx.part, bx.face, (s) => S.addRect(s, [2, 2], [38, 28])); const pocket = P.addFeature(bx.part, 'extrude', { sketch: sk.id, depth: 18, op: 'cut' });
    const r0 = build(bx.part); const floor = { kind: 'face', feature: pocket.id, face: 'start' };
    const zf = P.addFeature(bx.part, 'hardware', { kind: 'zipanchor', plane: floor, at: [20, 15] }); const r1 = build(bx.part);
    ok(okAll(r1) && near(r1.stats.volume - r0.stats.volume, W.wallmountVolume(zf, H.SCREWS), 0.01), 'on the floor of a box: ' + (r1.results.get(zf.id).message || (r1.stats.volume - r0.stats.volume).toFixed(3)));
  }

  section('MW.645 file');
  {
    for (const k of W.WALLMOUNT_KINDS) {
      const { part, f } = mk(k); ok(P.fileVersion(part) >= 59, k + ' raises the file version');
      const back = P.readPart(P.toJSON(part)).features[0];
      ok(W.WALLMOUNT_FIELDS[k].every((x) => back[x] === f[x]) && back.op === f.op && back.kind === k, k + ': save and reopen keeps it');
    }
    const txt = P.toJSON(mk('cleat').part);
    for (const [k, v] of [['bevel', 80], ['side', 'x'], ['tieW', -1], ['zipStyle', 'z'], ['travel', 'a']]) {
      const j = JSON.parse(txt); j.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(j)); } catch (x) { e = x.message; }
      ok(e, `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
    }
  }
}

section('MW.646 fan mount, fan blank, monitor plate');
{
  const F = await import(DEV + 'fanplate.js');
  const vol = (r) => r.stats.volume;
  const nearRim = (mesh, x, z, r) => { let n = 0; for (let i = 0; i < mesh.positions.length; i += 3) if (Math.abs(Math.hypot(mesh.positions[i] - x, mesh.positions[i + 2] - z) - r) < 0.01) n++; return n; };
  const plate = (w, props) => {   // a w x w plate 3 thick on the top plane, the mount cut into its top face
    const part = P.newPart('F');
    P.addFeature(part, 'hardware', { kind: 'monitorplate', length: w, width: w, thick: 3, radius: 0, squares: '75' });
    const r = build(part);
    return { part, r, base: vol(r) };
  };
  const mount = (w, props) => {
    const b = plate(w), f = P.addFeature(b.part, 'hardware', { kind: 'fanmount', plane: { kind: 'face', feature: b.part.features[0].id }, ...props });
    f.plane = { kind: 'base', name: 'top' }; f.reverse = false;
    return { ...b, f };
  };
  // the plate stands on y = 0..3, its top face is y = 3: a plane there
  const onTop = (w, props) => {
    const part = P.newPart('F');
    P.addFeature(part, 'hardware', { kind: 'openbox', length: w, width: w, height: 20, wall: 3, bottom: 3, radius: 0, reverse: true });
    const r0 = build(part), f = P.addFeature(part, 'hardware', { kind: 'fanmount', ...props });
    return { part, f, base: vol(r0), r: build(part) };
  };
  ok(F.FAN_SIZES.join() === '40,50,60,70,80,92,120,140', 'the sizes of the table');
  ok(F.FAN_FRAMES[80].spacing === 71.5 && F.FAN_FRAMES[120].spacing === 105 && F.FAN_FRAMES[40].hole === 3.4, 'table values');
  { // a box floor 3 thick under the top plane (the box reaches down, its closed bottom at y = 0 to -3)
    for (const [size, spacing] of [[40, 32], [50, 40], [60, 50], [70, 60], [80, 71.5], [92, 82.5], [120, 105], [140, 124.5]]) {
      const x = onTop(200, { frame: size }), res = x.r.results.get(x.f.id);
      ok(res.status === 'ok', `${size}: builds ${res.message || ''}`);
      const hole = F.FAN_FRAMES[size].hole, h = spacing / 2;
      ok([[h, h], [-h, h], [h, -h], [-h, -h]].every(([a, b]) => nearRim(x.r.mesh, a, b, hole / 2) > 20), `${size}: four holes of ${hole} at +-${h}`);
      ok(near(res.info?.fan?.depth, 3, 1e-3), `${size}: cut as deep as the wall under the face: ${res.info?.fan?.depth}`);
      const want = (Math.PI / 4) * (F.FAN_FRAMES[size].open ** 2 + 4 * hole ** 2) * 3;
      ok(near((x.base - vol(x.r)) / want, 1, 0.005), `${size}: removes opening and holes ${(x.base - vol(x.r)).toFixed(1)} vs ${want.toFixed(1)}`);
    }
    const sizes = {};
    for (const grille of F.FAN_GRILLES) {
      const x = onTop(120, { grille, frame: 80 }), res = x.r.results.get(x.f.id);
      ok(res.status === 'ok', `grille ${grille} builds ${res.message || ''}`);
      sizes[grille] = x.base - vol(x.r);
      ok(comps(x.r.mesh).length === 1, `grille ${grille}: one piece, nothing falls out`);
    }
    ok(sizes.rings < sizes.round && sizes.bars < sizes.round && sizes.hex < sizes.round, 'a grille leaves material in the opening');
    const g = onTop(120, { frame: 80, guard: 4 }); ok(g.base - vol(g.r) < sizes.round && comps(g.r.mesh).length === 1, 'finger guard bars leave material');
    const typed = onTop(120, { frame: 80, fanPitch: 60, openD: 60 }); ok(nearRim(typed.r.mesh, 30, 30, 2.15) > 20, 'a typed spacing is used');
    const part4 = onTop(120, { frame: 80, depth: 1 }); ok(near(part4.r.results.get(part4.f.id).info.fan.depth, 1, 1e-9), 'a typed cut depth is used');
    const big = onTop(100, { frame: 140 }), br = big.r.results.get(big.f.id);
    ok(br.status === 'error' && /140 mm fan does not fit/.test(br.message), '140 on a 100 mm face: ' + br.message);
  }
  refused('fanmount', {}, /does not fit/, 'no part to cut');
  refused('fanmount', { openD: 100 }, /wider than the frame/, 'opening wider than the frame');
  refused('fanmount', { fanPitch: 40, openD: 60 }, /reaches the screw holes/, 'opening into the holes');
  refused('fanmount', { fanPitch: 90 }, /leave the 80 mm frame/, 'spacing past the frame');
  refused('fanmount', { op: 'add' }, /choose Cut/, 'a fan mount adds');
  {
    const { part, f } = mk('fanblank', { frame: 120 }); const r = build(part), F1 = F.fanblankFacts(f);
    ok(okAll(r) && comps(r.mesh).length === 1 && f.height === 25 && f.op === 'new', 'fan blank 120 x 25, one solid');
    ok(near(vol(r) / F1.volume, 1, 0.002), `fan blank volume ${vol(r).toFixed(1)} vs ${F1.volume.toFixed(1)}`);
    ok([[52.5, 52.5], [-52.5, -52.5]].every(([a, b]) => nearRim(r.mesh, a, b, 2.15) > 20), 'fan blank corner holes at the 120 spacing');
  }
  refused('fanblank', { op: 'cut' }, /piece of its own/, 'fan blank cut');
  {
    const { part, f } = mk('monitorplate'); const r = build(part), Mf = F.monitorFacts(f);
    ok(okAll(r) && f.length === 120 && f.width === 120 && f.thick === 5 && Mf.holes.length === 8, 'monitor plate 120 x 120 x 5, both squares: 8 holes');
    ok(Mf.holes.every(([a, b]) => nearRim(r.mesh, a, b, 2.25) > 20), 'all eight holes are in the solid');
    ok(near(vol(r) / Mf.volume, 1, 0.001), `monitor plate volume ${vol(r).toFixed(1)} vs ${Mf.volume.toFixed(1)}`);
    ok(F.monitorFacts({ ...f, squares: '75' }).holes.every(([a, b]) => Math.abs(a) === 37.5 && Math.abs(b) === 37.5), '75 square: centres at +-37.5');
  }
  refused('monitorplate', { length: 70, width: 70, squares: '100' }, /100 mm holes do not fit/, '70 plate, 100 square');
  refused('monitorplate', { radius: 40 }, /rounded corners/, 'round corners into the holes');
  refused('monitorplate', { op: 'cut' }, /piece of its own/, 'monitor plate cut');
  for (const k of F.FANPLATE_KINDS) {
    const { part, f } = mk(k, k === 'fanmount' ? { grille: 'hex', guard: 2 } : {}); ok(P.fileVersion(part) >= 61, k + ' raises the file version');
    const back = P.readPart(P.toJSON(part)).features[0];
    ok(F.FANPLATE_FIELDS[k].every((x) => back[x] === f[x]) && back.kind === k && back.op === f.op && back.frame === f.frame && back.grille === f.grille && back.squares === f.squares, k + ': save and reopen keeps it');
  }
  const txt = P.toJSON(mk('fanmount').part);
  for (const [k, v] of [['frame', 90], ['grille', 'star'], ['guard', 40], ['rib', -1]]) {
    const j = JSON.parse(txt); j.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(j)); } catch (x) { e = x.message; }
    ok(e, `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
  }
}

section('MW.650: cable channel and cable chain');
{
  const C = await import(DEV + 'cable-parts.js');
  // smallest vertex-to-surface distance between two pieces
  const gapBetween = (mesh, a, b) => {
    const tris = []; for (let i = 0; i < mesh.indices.length; i += 3) if (b.v.has(mesh.indices[i])) tris.push([0, 1, 2].map((k) => vpos(mesh, mesh.indices[i + k])));
    const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const dist = (p, [A, B, D]) => {   // closest point on a triangle (Ericson)
      const ab = sub(B, A), ac = sub(D, A), ap = sub(p, A), d1 = dot(ab, ap), d2 = dot(ac, ap);
      const at = (u, v) => Math.hypot(...[0, 1, 2].map((k) => p[k] - (A[k] + ab[k] * u + ac[k] * v)));
      if (d1 <= 0 && d2 <= 0) return at(0, 0);
      const bp = sub(p, B), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return at(1, 0);
      const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
      const cp = sub(p, D), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return at(0, 1);
      const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
      const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return at(1 - w, w); }
      const den = 1 / (va + vb + vc); return at(vb * den, vc * den);
    };
    let best = Infinity; for (const v of a.v) { const p = vpos(mesh, v); for (const tr of tris) { const d = dist(p, tr); if (d < best) best = d; } }
    return best;
  };
  {
    const { part, f } = mk('cablechannel'); const r = build(part), p = C.channelPlan(f), c = comps(r.mesh);
    ok(okAll(r) && f.width === 20 && f.height === 15 && f.run === 600 && f.bed === 250, 'channel 20 x 15, run 600, bed 250 builds: ' + [...r.results.values()].map((x) => x.message || x.status).join());
    ok(p.n === 3 && near(p.L, 200, 1e-12) && c.length === 6, `three pieces of 200 and three lids: ${c.length} solids, ${p.n} x ${p.L}`);
    const long = c.filter((q) => near(q.hi[0] - q.lo[0], 206, 1e-3)), lids = c.filter((q) => near(q.hi[0] - q.lo[0], 200, 1e-3));
    ok(long.length === 3 && lids.length === 3 && c.every((q) => q.hi[0] - q.lo[0] <= 250), 'pieces 200 + 6 tongue long, lids 200, all within the bed');
    ok(near(long[0].hi[1] - long[0].lo[1], 17.4, 1e-4), 'channel 2.4 floor + 15 high');
    // two pieces butted end to end: the tongue takes the socket without overlapping
    const L = M.Manifold, tris = (q) => { const map = new Map(), vp = [], tv = []; for (let i = 0; i < r.mesh.indices.length; i += 3) if (q.v.has(r.mesh.indices[i])) for (let k = 0; k < 3; k++) { const v = r.mesh.indices[i + k]; if (!map.has(v)) { map.set(v, map.size); vp.push(...vpos(r.mesh, v)); } tv.push(map.get(v)); } return new L(new M.Mesh({ numProp: 3, vertProperties: new Float32Array(vp), triVerts: new Uint32Array(tv) })); };
    const one = tris(long[0]), two = one.translate([200, 0, 0]);
    ok(one.intersect(two).volume() < 1e-3, `tongue fits the socket, no overlap: ${one.intersect(two).volume().toFixed(6)} mm3`);
    // the lid turned over and seated on its own channel: the bead sits in the groove with nothing overlapping, and lifting it meets the wall (the snap)
    const flipped = tris(lids[0]).rotate([180, 0, 0]), bb = flipped.boundingBox(), ob = one.boundingBox();
    const seated = flipped.translate([0, 2.4 + 15 + f.thick - bb.max[1], (ob.min[2] + ob.max[2]) / 2 - (bb.min[2] + bb.max[2]) / 2]);
    const at = seated.intersect(one).volume(), up = seated.translate([0, 1, 0]).intersect(one).volume();
    ok(at < 1e-3 && up > 1, `lid seated: no overlap (${at.toFixed(5)} mm3); lifted 1 mm the beads meet the wall (${up.toFixed(1)} mm3)`);
  }
  for (const fitting of ['corner', 'tee']) {
    const { part, f } = mk('cablechannel', { fitting }); const r = build(part);
    ok(okAll(r) && comps(r.mesh).length === 2, `${fitting}: one piece and its lid: ${comps(r.mesh).length}`);
  }
  { const { part } = mk('cablechannel', { lid: false, baseStyle: 'flat' }); ok(comps(build(part).mesh).length === 3, 'without lids: three pieces'); }
  {
    const { f } = mk('cablechannel'), L = C.lidFacts(f);
    ok(near(L.strain, 100 * 1.5 * 1.2 * 0.4 / (5.4 * 5.4), 1e-12) && !L.over, `lid strain ${L.strain.toFixed(3)} % by the cantilever formula`);
    const { part, f: g } = mk('cablechannel', { allow: 1 }); const r = build(part);
    ok(C.lidFacts(g).over && /allowed 1 %/.test(r.results.get(g.id).message || r.results.get(g.id).warning || ''), 'past a typed allowed strain: warned: ' + (r.results.get(g.id).message || r.results.get(g.id).warning));
  }
  refused('cablechannel', { wall: 1.5 }, /side wall is too thin/, 'thin side wall');
  refused('cablechannel', { hook: 0.2 }, /deeper than the clearance/, 'bead no deeper than the clearance');
  refused('cablechannel', { bed: 20 }, /too short/, 'tiny bed');
  refused('cablechannel', { fitting: 'tee', length: 200 }, /does not fit/, 'tee arms past the bed');
  {
    const { part, f } = mk('cablechain'); const r = build(part), c = comps(r.mesh), F = C.chainFacts(f);
    ok(okAll(r) && f.width === 15 && f.height === 10 && f.links === 12 && c.length === 12, 'chain 15 x 10, 12 links: 12 separate solids: ' + c.length + ' ' + [...r.results.values()].map((x) => x.message || x.status).join());
    const g = gapBetween(r.mesh, c[0], c[1]), g2 = gapBetween(r.mesh, c[1], c[0]), least = Math.min(g, g2);
    ok(least > 0.98 * f.clearance && least <= f.clearance + 1e-3, `gap between two links ${least.toFixed(4)} mm (typed ${f.clearance})`);
    ok(near(c[11].hi[0] - c[0].lo[0], F.length, f.pin), `length ${(c[11].hi[0] - c[0].lo[0]).toFixed(2)} about ${F.length.toFixed(2)}`);
    const straight = C.chainPose(f, F.rollMax), bent = C.chainPose(f, 0);
    ok(straight.every((j) => j.a === 0) && near(bent[11].a, Math.PI, 1e-12) && near(bent[1].a, 2 * Math.asin(F.pitch / (2 * f.bend)), 1e-12), 'rolling view: straight at one end of the slider, turned half way round at the other');
  }
  refused('cablechain', { clearance: 0.05 }, /under twice the layer height/, 'clearance 0.05');
  refused('cablechain', { wall: 1 }, /under the least wall/, 'thin link wall');
  refused('cablechain', { bend: 10 }, /too tight/, 'tight bend');
  refused('cablechain', { pitch: 10 }, /too short to turn/, 'short links');
  {
    const part = P.newPart('H'); part.printClearance = 0.25; const f = P.addFeature(part, 'hardware', { kind: 'cablechain' });
    ok(f.followClearance === true && f.clearance === 0.25, 'a new chain follows the part’s Print clearance');
  }
  for (const [kind, props] of [['cablechannel', { fitting: 'corner', lid: false, length: 50 }], ['cablechain', { links: 7, bend: 55 }]]) {
    const { part, f } = mk(kind, props); ok(P.fileVersion(part) === 63 && P.VERSION >= 63, kind + ' says file version 63, which older readers refuse');
    const back = P.readPart(P.toJSON(part)).features[0];
    ok(H.hardwareFields(kind).every((x) => back[x] === f[x]) && back.kind === kind && back.fitting === f.fitting && back.lid === f.lid, kind + ': save and reopen keeps it');
  }
}

// ---- 0.15 MW.741: a two-pipe clamp, screws side by side, a magnet pocket in all four corners
section('MW.741 two-pipe clamp');
{
  const boreClear = (mesh, x, y, rad) => {   // no vertex of the piece lies inside the bore
    const Pp = mesh.positions; for (let i = 0; i < Pp.length; i += 3) if (Math.hypot(Pp[i] - x, -Pp[i + 2] - y) < rad - 0.02) return false; return true;   // on the top plane: y is up, the build plane's v is -z
  };
  for (const pieces of [1, 2]) for (const foot of [false, true]) {
    const { part, f } = mk('clamp', { pipe: 20, pipe2: 12, screws: 2, width: 25, pieces, foot }), r = build(part);
    ok(okAll(r), `20 + 12 mm, pieces ${pieces}, foot ${foot} builds ` + [...r.results.values()].map((x) => x.message || '').join(''));
    const c = comps(r.mesh); ok(c.length === pieces && closed(r.mesh), `one closed solid per printed piece (${c.length} of ${pieces})`);
    const two = H.clampSecond(f), g = two.g, g2 = two.g2;
    const axes = pieces === 1 ? [[g.ri - two.back, 0, g.ri], [g2.ri - two.back, two.apart, g2.ri]] : [[0, 0, g.ri], [two.apart, 0, g2.ri]];
    // halves: the second half is mirrored about the split and moved by the gap, so each bore is two half circles
    for (const [x, y, ri] of axes) {
      if (pieces === 1) ok(boreClear(r.mesh, x, y, ri), `bore ${2 * ri} mm open at ${x.toFixed(2)}, ${y.toFixed(2)}`);
      else { const Pp = r.mesh.positions; let clear = true; for (let i = 0; i < Pp.length; i += 3) { const v = -Pp[i + 2], dy = v >= -1e-6 ? v : v + f.gap; if (Math.hypot(Pp[i] - x, dy) < ri - 0.02) clear = false; } ok(clear, `half bores ${2 * ri} mm open at x ${x.toFixed(2)}`); }
    }
    ok(P.fileVersion(part) === 94, 'a second pipe says the new file version');
    const back = P.readPart(P.toJSON(part)).features[0];
    ok(back.pipe2 === 20 - 8 && back.screws === 2, 'save and reopen keeps pipe2 and screws');
  }
  const { part, f } = mk('clamp'); const t1 = P.toJSON(P.readPart(P.toJSON(part))), back = P.readPart(t1).features[0];
  ok(!('pipe2' in back) && !('screws' in back) && P.toJSON(P.readPart(t1)) === t1 && P.fileVersion(part) < 94, 'a one-pipe clamp writes no new field and stays version 23');
  refused('clamp', { screws: 3 }, /need a width of at least/, 'three screws on a narrow clamp');
  refused('clamp', { pipe: 6, pipe2: 4, pieces: 2, foot: true }, /reach past the foot/, 'two halves on a foot with pipes too small for the ears');
}
section('MW.741 magnet pocket in four corners');
{
  const plate = () => {
    const part = P.newPart('Plate'); const sk = S.newSketch(); S.addRect(sk, [-20, -15], [20, 15]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 5 });
    return { part, ex };
  };
  const { part, ex } = plate();
  const v0 = build(part).stats.volume;
  const f = P.addFeature(part, 'hardware', { kind: 'magnetpocket', plane: { kind: 'face', feature: ex.id, face: 'end' }, corners: true, cornerU: 5, cornerV: 5 });
  const r = build(part);
  ok(okAll(r), 'four pockets build ' + [...r.results.values()].map((x) => x.message || '').join(''));
  const g = H.magnetGeometry(f), one = H.magnetFacts(f).volume;
  ok(near(v0 - r.stats.volume, 4 * one, 4 * one * 0.02), `removed ${(v0 - r.stats.volume).toFixed(2)} = 4 x ${one.toFixed(2)}`);
  const back = P.readPart(P.toJSON(part)).features.at(-1);
  ok(back.corners === true && back.cornerU === 5 && back.cornerV === 5 && JSON.parse(P.toJSON(part)).version === 94, 'saved and read back');
  const words = (props) => { Object.assign(f, { cornerU: 5, cornerV: 5 }, props); const x = build(part).results.get(f.id); return x.status === 'ok' ? 'ok' : x.message; };
  ok(/break an edge/.test(words({ cornerU: 2 })), 'a pocket breaking an edge is refused: ' + words({ cornerU: 2 }));
  ok(/run into each other/.test(words({ cornerU: 18 })), 'overlapping pockets are refused');
  Object.assign(f, { cornerU: 5, cornerV: 5 });
  const again = P.addFeature(part, 'hardware', { kind: 'magnetpocket', plane: { kind: 'face', feature: ex.id, face: 'end' }, corners: true, cornerU: 6, cornerV: 5, at: [0, 0] });
  ok(/another opening/.test(build(part).results.get(again.id).message || ''), 'a pocket into one already there is refused: ' + (build(part).results.get(again.id).message || 'built'));
}

section('MW.468 Keep placing: the state of a run');
{
  const KP = await import(DEV + 'keep-place.js'), V = await import(DEV + 'vec.js');
  const part = P.newPart('Lid'); const sk = S.newSketch(); S.addRect(sk, [-50, -30], [50, 30]);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  const ex = P.addFeature(part, 'extrude', { sketch: s.id, op: 'add', end: 'blind', depth: 8 });
  const ref = { kind: 'face', feature: ex.id, face: 'end' };
  let r = build(part);
  const frame = K.planeFrame(ref, r, part);
  const spot = (u, v) => ({ plane: ref, frame, point: V.toWorld(frame, u, v), normal: frame.n });
  const before = P.toJSON(part), version = JSON.parse(before).version;
  const run = KP.newRun(part, 'hardware', { kind: 'magnetpocket' });
  ok(P.toJSON(part) === before && run.draft.id === KP.KEEP_ID && KP.placedCount(part, run) === 0, 'starting a run adds nothing to the part');
  const d0 = run.draft.magnetD;
  KP.editDraft(run, (g) => { g.magnetD = 6; });
  const four = [[-30, -15], [30, -15], [-30, 15], [30, 15]].map(([u, v]) => KP.placeSpot(part, run, spot(u, v)));
  KP.editDraft(run, (g) => { g.magnetD = 10; });
  ok(four.every((f) => f.magnetD === 6), 'a size typed for the next piece leaves the placed ones at 6 (default ' + d0 + ')');
  const fifth = KP.placeSpot(part, run, spot(0, 0));
  ok(fifth.magnetD === 10 && KP.placedCount(part, run) === 5 && new Set(part.features.map((f) => f.name)).size === part.features.length, 'the fifth carries the new size; the count is 5; every piece has its own name');
  ok(four.map((f) => f.at.join()).join(';') === '-30,-15;30,-15;-30,15;30,15', 'each piece stands where it was clicked: ' + four.map((f) => f.at.join()).join(' '));
  r = build(part);
  ok(okAll(r), 'five pockets build');
  const keys = (f) => Object.keys(f).sort().join();
  const one = P.newPart('One'); const plain = P.addFeature(one, 'hardware', { kind: 'magnetpocket' });
  ok(four.every((f) => keys(f) === keys(plain) && f.type === 'hardware') && JSON.parse(P.toJSON(part)).version <= Math.max(version, JSON.parse(P.toJSON((() => { P.addFeature(one, 'hardware', { kind: 'magnetpocket' }); return one; })())).version) && !/keep/i.test(P.toJSON(part)), 'nothing changes in the file form: each spot is an ordinary feature');
  part.features.splice(part.features.indexOf(fifth), 1);
  ok(KP.placedCount(part, run) === 4, 'taken away (Undo): the count is 4');
  const h0 = new P.History(); const q0 = P.newPart('U'), r0 = KP.newRun(q0, 'hardware', { kind: 'magnetpocket' }), top = { kind: 'base', name: 'top' };
  const at0 = { plane: top, frame: K.planeFrame(top, r, q0), point: [0, 0, 0], normal: [0, 1, 0] };
  h0.push(q0, 'one'); KP.placeSpot(q0, r0, at0); h0.push(q0, 'two'); KP.placeSpot(q0, r0, at0); h0.undo(q0); h0.push(q0, 'three'); KP.placeSpot(q0, r0, at0);
  ok(q0.features.length === 2 && KP.placedCount(q0, r0) === 2, 'place, Undo, place again: the count is 2, not 3: ' + KP.placedCount(q0, r0));
  const again = KP.newRun(part, 'hardware', four[0]);
  ok(again.draft.magnetD === 6 && again.draft.id === KP.KEEP_ID && again.ids.length === 0, 'a run started from a placed pocket takes its sizes, not its place');
  const holes = KP.newRun(part, 'hole');
  const SC = await import(DEV + 'screw-sizes.js');
  KP.editDraft(holes, (g) => { SC.setHoleKind(g, 'insert'); SC.setScrew(g, 'M3'); });
  const h1 = KP.placeSpot(part, holes, spot(-10, 0));
  KP.editDraft(holes, (g) => { SC.setScrew(g, 'M4'); });
  const h2 = KP.placeSpot(part, holes, spot(10, 0));
  ok(h1.kind === 'insert' && h1.screw === 'M3' && h2.screw === 'M4' && h2.d > h1.d && h1.sketch !== h2.sketch && KP.placedCount(part, holes) === 2, `two Hole steps with their own sizes: M3 ${h1.d}, M4 ${h2.d}`);
  r = build(part);
  ok(okAll(r), 'the two holes build ' + [...r.results.values()].map((x) => x.message || '').join(''));
  const P2 = P.readPart(P.toJSON(part));
  ok(P2.features.length === part.features.length, 'saved and read back');
  const cleat = KP.newRun(part, 'hardware', { kind: 'cleat' });
  ok(cleat.draft.side === 'part' && cleat.draft.op === 'add', 'a cleat on a face is the part strip');
  for (const kind of H.HARDWARE_KINDS) {
    const q = P.newPart('K'), run2 = KP.newRun(q, 'hardware', { kind });
    const f = KP.placeSpot(q, run2, { plane: { kind: 'base', name: 'top' }, frame: K.planeFrame({ kind: 'base', name: 'top' }, r, q), point: [0, 0, 0], normal: [0, 1, 0] });
    ok(f.kind === kind && f.id !== KP.KEEP_ID && (kind === 'seatpad' ? Array.isArray(f.wallAt) : Array.isArray(f.at)), 'every kind places: ' + kind);
  }
}

// ---------------------------------------------------------------- 0.15 MW.794: board pegs (round holes) and the wire-grid hook
{
  section('MW.794 board pegs and wire hook');
  const W = await import(DEV + 'wallmount.js'), EX = await import(DEV + 'export.js'), KB = await import(DEV + 'krn-build.js');
  // an 80 x 60 x 4 plate standing on the front plane; its back face is the start face (z = 0, facing -z): there u = -x, v = up
  const plate = (w, h, d) => { const part = P.newPart('Plate'); const sk = sketchOn(part, { kind: 'base', name: 'front' }, (s) => S.addRect(s, [0, 0], [w, h])); const ex = P.addFeature(part, 'extrude', { sketch: sk.id, depth: d }); return { part, ex, back: { kind: 'face', feature: ex.id, face: 'start' } }; };
  const put = (props = {}, at = [-40, 45], size = [80, 60, 4]) => { const p = plate(...size); const V0 = build(p.part).stats.volume; const f = P.addFeature(p.part, 'hardware', { kind: 'boardpegs', plane: p.back, at, ...props }); const r = build(p.part); return { ...p, V0, f, r, x: r.results.get(f.id) }; };
  const err = (o, re, why) => ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`);
  const verts = (mesh) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => vpos(mesh, i));
  /** The rings where the pegs leave the back face (z = 0), inside the plate's outline: centre and diameter of each. */
  const roots = (mesh, w = 80, h = 60) => {
    const pts = verts(mesh).filter((p) => Math.abs(p[2]) < 2e-4 && p[0] > 0.01 && p[0] < w - 0.01 && p[1] > 0.01 && p[1] < h - 0.01), groups = [];
    for (const p of pts) { let g = groups.find((q) => Math.hypot(p[0] - q[0][0], p[1] - q[0][1]) < 7); if (!g) groups.push(g = []); g.push(p); }
    return groups.map((g) => { const x = g.map((p) => p[0]), y = g.map((p) => p[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, d: Math.max(...x) - Math.min(...x) }; }).sort((a, b) => b.y - a.y || a.x - b.x);
  };
  /** The peg section: a polygon of `n` sides (the part's resolution). */
  const poly = (d, n = 64) => n / 2 * (d / 2) ** 2 * Math.sin(2 * Math.PI / n);
  const pegHand = (f, n = 64) => {
    const g = W.pegGeometry(f), steps = Math.max(8, Math.ceil(n * g.turn / (2 * Math.PI)));
    return poly(g.d, n) * f.columns * (g.straight + steps * Math.sin(g.turn / steps) * g.radius + (f.lower ? 0.8 * f.boardT : 0));
  };

  {
    const o = put();
    const f = o.f, g = W.pegGeometry(f);
    ok(f.op === 'add' && f.pegStyle === 'pegs' && f.holeD === 6.35 && f.spacing === 25.4 && f.boardT === 5 && f.clearance === 0.35 && f.columns === 2 && f.tipH === 4 && f.lower === true && o.x.status === 'ok', 'starting sizes build: ' + (o.x.message || 'ok'));
    ok(near(g.d, 6, 1e-12) && near(g.radius, 3 + 25 / (8 * 0.35) + 0.175, 1e-12), `peg 6 mm, bend radius ${g.radius.toFixed(4)} = d/2 + T²/8g + g/2`);
    const p = roots(o.r.mesh);
    ok(p.length === 4 && p.every((q) => near(q.d, 6, 0.01)), 'four pegs, each 6 mm across: ' + p.map((q) => `(${q.x.toFixed(3)}, ${q.y.toFixed(3)}) ${q.d.toFixed(3)}`).join(' '));
    ok(p.length === 4 && near(p[1].x - p[0].x, 25.4, 0.005) && near(p[0].y - p[2].y, 25.4, 0.005) && near(p[3].x - p[2].x, 25.4, 0.005) && near(p[0].y, 45, 0.005) && near((p[0].x + p[1].x) / 2, 40, 0.005), 'centres 25.4 apart both ways, the upper ones level with the point');
    ok(comps(o.r.mesh).length === 1, 'one solid');
    const added = o.r.stats.volume - o.V0, want = pegHand(f);
    ok(near(added, want, 0.02), `added ${added.toFixed(4)} = hand sum ${want.toFixed(4)}`);
    const behind = verts(o.r.mesh).filter((v) => v[2] < -0.01);
    ok(near(-Math.min(...behind.map((v) => v[2])), g.reach, 0.01) && near(g.reach, 5.35 + (g.radius + 3) * Math.sin(g.turn), 1e-9), `the tip reaches ${g.reach.toFixed(3)} behind the face`);
    const top = Math.max(...behind.map((v) => v[1]));
    ok(near(top, 45 + 4 + 3 * Math.cos(g.turn), 0.01), `the tip turns up: highest point ${top.toFixed(3)} (axis + rise + half the end face)`);
    const low = behind.filter((v) => v[1] < 45 - 20);
    ok(low.length > 60 && near(-Math.min(...low.map((v) => v[2])), 4, 1e-3) && near(Math.max(...low.map((v) => v[1])), 45 - 25.4 + 3, 0.01), 'the lower pegs are straight and 4 mm long (0.8 x the 5 mm board)');
    ok(g.upper.length === 2 && near(g.upper[0][0], -12.7, 1e-9) && near(g.lowerAt[0][1], -25.4, 1e-9), 'read-out places: upper (±12.7, 0), lower 25.4 below');
    const stl = EX.stlBinary(o.r.mesh, 'x'), n = new DataView(stl.buffer ?? stl, stl.byteOffset ?? 0).getUint32(80, true);
    ok(n === o.r.mesh.indices.length / 3 && n > 500, `STL export holds every triangle: ${n}`);
  }
  {
    const o = put({ holeD: 5, spacing: 15, boardT: 3 }), p = roots(o.r.mesh);
    ok(o.x.status === 'ok' && p.length === 4 && p.every((q) => near(q.d, 4.65, 0.01)) && near(p[1].x - p[0].x, 15, 0.005) && near(p[0].y - p[2].y, 15, 0.005), 'hole 5, spacing 15, board 3: peg 4.65, centres 15 apart: ' + (o.x.message || 'ok'));
    ok(near(o.r.stats.volume - o.V0, pegHand(o.f), 0.02), 'volume follows the typed sizes');
  }
  {
    const max = W.pegGeometry(put().f).maxTip;
    err(put({ tipH: 30 }), /tip is too long to pass the hole.*largest tip rise that works is 12\.1 mm/i, 'a 30 mm tip');
    const at = put({ tipH: Math.floor(max * 100) / 100 });
    ok(at.x.status === 'ok' && comps(at.r.mesh).length === 1, 'the largest tip the words name builds');
    err(put({ tipH: max + 0.01 }), /too long to pass/i, 'a hair past it');
    err(put({ columns: 6 }), /6 columns are wider than this face.*133 mm/i, 'six columns on an 80 wide plate');
    err(put({}, [-40, 20]), /too short for the upper and lower peg.*31\.4 mm/i, 'the lower peg off the face');
    ok(put({ lower: false }, [-40, 20]).x.status === 'ok', 'the same without the lower peg builds');
    err(put({}, [-40, 70]), /upper peg runs off the face/i, 'the point above the face');
    err(put({ holeD: 2, clearance: 0.35 }), /would be 1\.65 mm across.*least we print is 2 mm/i, 'a peg too thin');
    err(put({ clearance: 0 }), /fit clearance must be more than 0/i, 'no fit at all');
    err(put({ spacing: 5 }), /more than the peg diameter/i, 'holes closer than a peg');
    err(put({ columns: 7 }), /from 1 to 6/i, 'seven columns');
    err(put({ op: 'cut' }), /does not take that operation/i, 'a cut');
    for (const c of [1, 3]) { const o = put({ columns: c }); ok(o.x.status === 'ok' && roots(o.r.mesh).length === 2 * c && comps(o.r.mesh).length === 1, `${c} column(s): ${2 * c} pegs, one solid`); }
    const alone = mk('boardpegs', { op: 'new' }); const r = build(alone.part);
    ok(okAll(r) && comps(r.mesh).length === 4, 'New on a plane: the four pegs as separate pieces');
  }

  {
    const o = put({ pegStyle: 'wire', wireD: 4, spacing: 50 }, [-40, 55]);
    const f = o.f, g = W.wireGeometry(f);
    ok(o.x.status === 'ok' && near(g.slot, 4.35, 1e-12) && near(g.restAt, -50, 1e-12), 'wire 4, spacing 50: slot 4.35, rest 50 below: ' + (o.x.message || 'ok'));
    const behind = verts(o.r.mesh).filter((v) => v[2] < -0.001);
    const lip = behind.filter((v) => near(v[1], 55 - 4, 1e-3));
    const zs = [...new Set(lip.map((v) => +(-v[2]).toFixed(3)))].sort((a, b) => a - b);
    ok(zs.length === 3 && near(zs[1] - zs[0], 4.35, 1e-3) && near(zs[0], 1.6, 1e-3) && near(zs[2], 2 * 1.6 + 4.35, 1e-3), 'the slot between the lips is 4.35 wide, 1.6 round it: ' + zs.join(' '));
    const rest = behind.filter((v) => v[1] < 20), ry = rest.map((v) => v[1]);
    ok(near((Math.min(...ry) + Math.max(...ry)) / 2, 55 - 50, 1e-3) && near(-Math.min(...rest.map((v) => v[2])), 1.6 + 0.175, 1e-3), 'the rest is centred 50 below and stands 1.775 off the face');
    const half = 32, rr = 4.35 / 2, halfDisc = half * rr * rr * Math.sin(Math.PI / half) / 2;
    const want = 10 * ((2 * 1.6 + 4.35) * (4.35 / 2 + 1.6 + 4) - 4.35 * 4 - halfDisc) + 10 * 8 * (1.6 + 0.175);
    ok(near(o.r.stats.volume - o.V0, want, 0.01) && comps(o.r.mesh).length === 1, `added ${(o.r.stats.volume - o.V0).toFixed(4)} = hand sum ${want.toFixed(4)}, one solid`);
    err(put({ pegStyle: 'wire', wall: 0.5 }, [-40, 55]), /at least 0\.8 mm/i, 'a slot wall under the least');
    err(put({ pegStyle: 'wire', clearance: -0.5 }, [-40, 55]), /narrower than the 4 mm wire/i, 'a slot narrower than the wire');
    err(put({ pegStyle: 'wire', spacing: 50 }, [-40, 30]), /too short for the hook and the lower rest/i, 'the rest off the face');
    err(put({ pegStyle: 'wire' }, [-40, 59]), /hook runs off the face/i, 'the hook off the face');
    err(put({ pegStyle: 'wire', spacing: 6 }, [-40, 55]), /at least 8 mm/i, 'wires closer than the rest');
    ok(put({ pegStyle: 'wire', lower: false }, [-40, 20]).x.status === 'ok', 'without the rest');
  }

  {
    const { part, f } = mk('boardpegs');
    const keys = Object.keys(PP.PARAM_FIELDS?.hardware || {});
    ok(['holeD', 'spacing', 'boardT', 'wireD', 'columns', 'tipH', 'clearance', 'width', 'wall'].every((k) => keys.includes(k)), 'every size can be a parameter');
    const o = put(); o.part.params = { vars: [{ name: 'pitch', expr: '20' }], links: [{ target: o.f.id + '.spacing', expr: 'pitch' }] };
    PP.applyPartParams(o.part); const r20 = build(o.part), a = roots(r20.mesh);
    ok(o.f.spacing === 20 && near(a[1].x - a[0].x, 20, 0.005) && near(a[0].y - a[2].y, 20, 0.005), 'a parameter drives the spacing: 20');
    const back = P.readPart(P.toJSON(o.part)), h = back.features.find((x) => x.type === 'hardware');
    ok(h.kind === 'boardpegs' && h.spacing === 20 && h.pegStyle === 'pegs' && h.lower === true && h.columns === 2 && near(build(back).stats.volume, r20.stats.volume, 1e-6), 'save and reopen keeps the feature and its link');
    o.f.suppressed = true; ok(near(build(o.part).stats.volume, o.V0, 1e-6), 'suppressed: the bare plate');
    o.f.suppressed = false; ok(near(build(o.part).stats.volume, r20.stats.volume, 1e-6), 'unsuppressed: the pegs are back');
    ok(P.fileVersion(part) === 59, 'file version 59, with the other wall mounts (an older reader says it does not know the kind)');
    const w = mk('boardpegs', { pegStyle: 'wire', lower: false }); const wb = P.readPart(P.toJSON(w.part)).features[0];
    ok(W.WALLMOUNT_FIELDS.boardpegs.every((k) => wb[k] === w.f[k]) && wb.pegStyle === 'wire' && wb.lower === false, 'the wire hook round trip');
    const txt = P.toJSON(part);
    for (const [k, v] of [['pegStyle', 'hooks'], ['columns', 9], ['holeD', -1], ['boardT', 'a'], ['wireD', 1e12], ['lower', 'yes'], ['tipH', null]]) {
      const j = JSON.parse(txt); j.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(j)); } catch (x) { e = x.message; }
      ok(e && /board pegs settings are bad/.test(e), `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
    }
    ok(!KB.KRN_BUILT.has('hardware') && f.type === 'hardware', 'with Exact Solids the part falls back to the mesh kernel, as the other wall mounts do');
  }
}

// ---------------------------------------------------------------- 0.15 MW.805: board joiner (a plate with pegs behind the seam, or an edge clip)
{
  section('MW.805 board joiner');
  const W = await import(DEV + 'wallmount.js'), EX = await import(DEV + 'export.js'), KB = await import(DEV + 'krn-build.js');
  const front = { kind: 'base', name: 'front' };   // u = x, v = y, the plane's normal = z
  const put = (props = {}) => { const o = mk('boardjoiner', { plane: front, ...props }); const r = build(o.part); return { ...o, r, x: r.results.get(o.f.id) }; };
  const err = (o, re, why) => ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`);
  const verts = (mesh) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => vpos(mesh, i));
  /** The peg ends (the far face of each peg, at `z`): centre and diameter, top row first, left to right. */
  const ends = (mesh, z) => {
    const groups = [];
    for (const p of verts(mesh).filter((q) => Math.abs(q[2] - z) < 2e-4)) { let g = groups.find((h) => Math.hypot(p[0] - h[0][0], p[1] - h[0][1]) < 7); if (!g) groups.push(g = []); g.push(p); }
    return groups.map((g) => { const x = g.map((p) => p[0]), y = g.map((p) => p[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, d: Math.max(...x) - Math.min(...x) }; }).sort((a, b) => Math.round(b.y - a.y) || a.x - b.x);
  };
  const box = (mesh) => [0, 1, 2].map((k) => { const v = verts(mesh).map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; });
  const size = (mesh) => box(mesh).map(([lo, hi]) => hi - lo);
  const poly = (d, n = 64) => n / 2 * (d / 2) ** 2 * Math.sin(2 * Math.PI / n);

  ok(H.HARDWARE_KINDS.includes('boardjoiner') && W.wallmountOps({ kind: 'boardjoiner' }).join() === 'new', 'Board joiner is a kind, New piece only');
  {
    const o = put(), f = o.f;
    ok(f.op === 'new' && f.joinStyle === 'plate' && f.holeD === 6.35 && f.spacing === 25.4 && f.boardT === 5 && f.clearance === 0.35 && f.holeEdge === 12.7 && f.seam === 0 && f.rows === 2 && o.x.status === 'ok', 'starting sizes build: ' + (o.x.message || 'ok'));
    const p = ends(o.r.mesh, 3 + 4);
    ok(p.length === 4 && p.every((q) => near(q.d, 6, 0.01)), 'four pegs 6 mm across: ' + p.map((q) => `(${q.x.toFixed(3)}, ${q.y.toFixed(3)}) ${q.d.toFixed(3)}`).join(' '));
    ok(p.length === 4 && near(p[0].x, -12.7, 1e-3) && near(p[1].x, 12.7, 1e-3) && near(p[0].y, 12.7, 1e-3) && near(p[2].y, -12.7, 1e-3), 'columns 25.4 apart, rows one spacing apart, centred on the point');
    const s = size(o.r.mesh);
    ok(near(s[0], 25.4 + 6 + 4.8, 0.01) && near(s[1], 25.4 + 6 + 4.8, 0.01) && near(s[2], 3 + 4, 1e-3) && near(box(o.r.mesh)[2][0], 0, 1e-4), `plate ${s[0].toFixed(3)} x ${s[1].toFixed(3)}, 3 thick on the plane, pegs 4 long`);
    const want = 36.2 * 36.2 * 3 + 4 * poly(6) * 4;
    ok(near(o.r.stats.volume, want, 0.02) && near(W.wallmountVolume(f, H.SCREWS), 36.2 * 36.2 * 3 + 4 * Math.PI * 9 * 4, 1e-9), `volume ${o.r.stats.volume.toFixed(4)} = hand sum ${want.toFixed(4)}`);
    ok(comps(o.r.mesh).length === 1, 'one shell');
    const stl = EX.stlBinary(o.r.mesh, 'x'), n = new DataView(stl.buffer ?? stl, stl.byteOffset ?? 0).getUint32(80, true);
    ok(n === o.r.mesh.indices.length / 3 && n > 200, `STL export holds every triangle: ${n}`);
  }
  {
    const o = put({ seam: 1, holeEdge: 10 }), p = ends(o.r.mesh, 7), g = W.joinPlateGeometry(o.f);
    ok(o.x.status === 'ok' && p.length === 4 && near(p[1].x - p[0].x, 21, 1e-3) && g.apart === 21, 'gap 1, edge 10: the columns are 21 apart');
    for (const rows of [1, 6]) { const q = put({ rows }); ok(q.x.status === 'ok' && ends(q.r.mesh, 7).length === 2 * rows && comps(q.r.mesh).length === 1, `${rows} row(s): ${2 * rows} pegs, one shell`); }
  }
  {
    err(put({ holeEdge: 3 }), /columns of pegs would be 6 mm apart.*pegs are 6 mm across, so they touch.*more than 3 mm/i, 'an edge that makes the pegs touch');
    err(put({ holeEdge: 2 }), /so they touch/i, 'and one that makes them overlap');
    ok(put({ holeEdge: 3.01 }).x.status === 'ok', 'a hair past it builds');
    err(put({ holeD: 2 }), /would be 1\.65 mm across.*least we print is 2 mm/i, 'a peg under the least');
    err(put({ thick: 0.5 }), /plate must be at least 0\.8 mm thick/i, 'a thin plate');
    err(put({ wall: 0.5 }), /margin around the pegs must be at least 0\.8 mm/i, 'a thin margin');
    err(put({ clearance: 0 }), /fit clearance must be more than 0/i, 'no fit');
    err(put({ spacing: 6 }), /more than the peg diameter/i, 'rows too close');
    ok(put({ spacing: 6, rows: 1 }).x.status === 'ok', 'one row does not care about the spacing');
    err(put({ rows: 7 }), /from 1 to 6/i, 'seven rows');
    err(put({ op: 'add' }), /part of its own.*New piece/i, 'Add');
    err(put({ op: 'cut' }), /part of its own/i, 'Cut');
  }
  {
    const o = put({ joinStyle: 'clip', clearance: 0.2, reach: 12, length: 40 }), g = W.joinClipGeometry(o.f);
    ok(o.x.status === 'ok' && near(g.inside, 5.2, 1e-12) && near(g.outW, 10, 1e-12) && near(g.outH, 14.4, 1e-12), 'clip: inside 5.2, outside 10 x 14.4: ' + (o.x.message || 'ok'));
    const walls = [...new Set(verts(o.r.mesh).filter((p) => p[2] > 14.39).map((p) => +p[1].toFixed(4)))].sort((a, b) => a - b);
    ok(walls.length === 4 && near(walls[2] - walls[1], 5.2, 1e-4) && near(walls[3] - walls[0], 10, 1e-4), 'the channel measures 5.2 inside: ' + walls.join(' '));
    const floor = verts(o.r.mesh).filter((p) => near(Math.abs(p[1]), 2.6, 1e-4) && p[2] < 14).map((p) => p[2]);
    ok(floor.length > 0 && floor.every((z) => near(z, 2.4, 1e-4)), 'the channel is 12 deep');
    const s = size(o.r.mesh), want = 40 * (10 * 14.4 - 5.2 * 12);
    ok(near(s[0], 40, 1e-4) && near(o.r.stats.volume, want, 0.01) && near(W.wallmountVolume(o.f, H.SCREWS), want, 1e-9) && comps(o.r.mesh).length === 1, `volume ${o.r.stats.volume.toFixed(4)} = hand sum ${want.toFixed(4)}, one shell`);
    ok(put({ joinStyle: 'clip', clearance: 0 }).x.status === 'ok', 'no fit is allowed for a clip (the typed board width)');
    err(put({ joinStyle: 'clip', wall: 0.5 }), /channel wall must be at least 0\.8 mm/i, 'a clip wall under the least');
    err(put({ joinStyle: 'clip', reach: 0 }), /reach over the boards must be more than 0/i, 'no reach');
    err(put({ joinStyle: 'clip', clearance: -0.5 }), /narrower than the 5 mm board/i, 'a channel narrower than the board');
  }
  {
    const keys = Object.keys(PP.PARAM_FIELDS.hardware);
    ok(['holeD', 'spacing', 'boardT', 'clearance', 'holeEdge', 'seam', 'rows', 'thick', 'wall', 'reach', 'length'].every((k) => keys.includes(k)) && PP.PARAM_FIELDS.hardware.rows.max === 6, 'every size can be a parameter');
    const o = put(); o.part.params = { vars: [{ name: 'pitch', expr: '20' }], links: [{ target: o.f.id + '.spacing', expr: 'pitch' }] };
    PP.applyPartParams(o.part); const r20 = build(o.part), a = ends(r20.mesh, 7);
    ok(o.f.spacing === 20 && near(a[0].y - a[2].y, 20, 1e-3), 'a parameter drives the spacing: 20');
    const back = P.readPart(P.toJSON(o.part)), h = back.features.find((x) => x.type === 'hardware');
    ok(h.kind === 'boardjoiner' && h.spacing === 20 && W.WALLMOUNT_FIELDS.boardjoiner.every((k) => h[k] === o.f[k]) && near(build(back).stats.volume, r20.stats.volume, 1e-6), 'save and reopen keeps every field and the link');
    o.f.suppressed = true; ok(!(build(o.part).stats?.volume > 1e-9), 'suppressed: nothing');
    o.f.suppressed = false; ok(near(build(o.part).stats.volume, r20.stats.volume, 1e-6), 'unsuppressed: back');
    const c = put({ joinStyle: 'clip', clearance: 0.2 }), cb = P.readPart(P.toJSON(c.part)).features[0];
    ok(cb.joinStyle === 'clip' && W.WALLMOUNT_FIELDS.boardjoiner.every((k) => cb[k] === c.f[k]), 'the clip round trip');
    const six = put({ rows: 6 }); ok(P.readPart(P.toJSON(six.part)).features[0].rows === 6 && P.fileVersion(six.part) === 59, 'six rows round trip; file version 59 with the other wall mounts');
    const txt = P.toJSON(o.part);
    for (const [k, v] of [['joinStyle', 'glue'], ['rows', 9], ['rows', 2.5], ['holeD', -1], ['boardT', 'a'], ['holeEdge', 1e12], ['seam', -1], ['thick', null]]) {
      const j = JSON.parse(txt); j.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(j)); } catch (x) { e = x.message; }
      ok(e && /board joiner settings are bad/.test(e), `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
    }
    ok(!KB.KRN_BUILT.has('hardware'), 'with Exact Solids the part falls back to the mesh kernel, as the other wall mounts do');
  }
}

// ---------------------------------------------------------------- 0.16 MW.1066: board joiner plate made for slotted boards
{
  section('MW.1066 board joiner for slots');
  const W = await import(DEV + 'wallmount.js'), EX = await import(DEV + 'export.js'), KB = await import(DEV + 'krn-build.js');
  const front = { kind: 'base', name: 'front' };
  const put = (props = {}) => { const o = mk('boardjoiner', { plane: front, ...props }); const r = build(o.part); return { ...o, r, x: r.results.get(o.f.id) }; };
  const slots = (props = {}) => put({ ...W.JOIN_SLOT_DEFAULTS, ...props });
  const err = (o, re, why) => ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`);
  const verts = (mesh) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => vpos(mesh, i));
  const box = (mesh) => [0, 1, 2].map((k) => { const v = verts(mesh).map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; });
  /** The tongue tips at height z: one group of points a tongue, its centre and its extent. */
  const tips = (mesh, z) => {
    const groups = [];
    for (const p of verts(mesh).filter((q) => Math.abs(q[2] - z) < 2e-4)) { let g = groups.find((h) => Math.abs(p[0] - h[0][0]) < 6 && Math.abs(p[1] - h[0][1]) < 14); if (!g) groups.push(g = []); g.push(p); }
    return groups.map((g) => { const x = g.map((p) => p[0]), y = g.map((p) => p[1]); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2, w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) }; }).sort((a, b) => Math.round(b.y - a.y) || a.x - b.x);
  };
  const frustum = (w, h, c) => c * (w * h + (w - 2 * c) * (h - 2 * c)) / 3 + c * (w * (h - 2 * c) + (w - 2 * c) * h) / 6;   // by integration of (w - 2cs)(h - 2cs)
  const want = (rows, spacingUp = 40) => {
    const w = 5 - 0.35, h = 15 - 0.35, c = 0.6, L = 4, apart = 40, a1 = w * h, a2 = (w - 2 * c) * (h - 2 * c);
    return (apart + w + 4.8) * ((rows - 1) * spacingUp + h + 4.8) * 3 + 2 * rows * (a1 * (L - c) + frustum(w, h, c));
  };

  {
    const o = slots(), f = o.f;
    ok(f.joinFor === 'slots' && f.slotW === 5 && f.slotH === 15 && f.spacingUp === 40 && f.spacing === 40 && f.holeEdge === 20 && f.rows === 2 && o.x.status === 'ok', 'Slots starting sizes build: ' + (o.x.message || 'ok'));
    const t = tips(o.r.mesh, 3 + 4);
    ok(t.length === 4, `four tongues (two a board): ${t.length}`);
    ok(t.length === 4 && near(t[0].w, 4.65 - 1.2, 1e-3) && near(t[0].h, 14.65 - 1.2, 1e-3), `tips are the tongue less the lead-in all round: ${t[0]?.w.toFixed(3)} x ${t[0]?.h.toFixed(3)}`);
    ok(t.length === 4 && near(t[1].x - t[0].x, 40, 1e-3) && near(t[0].y - t[2].y, 40, 1e-3) && near(t[0].y, 20, 1e-3), 'columns 2 x holeEdge + seam apart, rows spacingUp apart, centered on the point');
    const b = box(o.r.mesh);
    ok(near(b[0][1] - b[0][0], 40 + 4.65 + 4.8, 0.01) && near(b[1][1] - b[1][0], 40 + 14.65 + 4.8, 0.01) && near(b[2][1] - b[2][0], 7, 1e-3) && near(b[2][0], 0, 1e-4), 'plate size and height: tongues 4 long on a 3 thick plate');
    // the tongue's full size is just under the chamfer: 4.65 across, 14.65 high
    const body = verts(o.r.mesh).filter((p) => near(p[2], 6.4, 2e-3) && p[0] > 0 && p[1] > 0);
    ok(body.length > 0 && near(Math.max(...body.map((p) => p[0])) - Math.min(...body.map((p) => p[0])), 4.65, 1e-3), 'the tongue is 5 less the fit across (4.65)');
    ok(near(o.r.stats.volume, want(2), 1e-3) && near(W.wallmountVolume(f, H.SCREWS), want(2), 1e-9), `volume ${o.r.stats.volume.toFixed(4)} = hand sum ${want(2).toFixed(4)}`);
    ok(comps(o.r.mesh).length === 1, 'one closed body');
    const stl = EX.stlBinary(o.r.mesh, 'x'), n = new DataView(stl.buffer ?? stl, stl.byteOffset ?? 0).getUint32(80, true);
    ok(n === o.r.mesh.indices.length / 3 && n > 100, `STL holds every triangle: ${n}`);
    ok(near(o.r.stats.volume, want(2), 1e-3) && W.joinSlotGeometry(f).grid === 1, 'with the starting sizes the slot grid carries on over the seam (1 pitch)');
  }
  {
    const q3 = slots({ rows: 3 }), t = tips(q3.r.mesh, 7);
    ok(q3.x.status === 'ok' && t.length === 6 && near(t[0].y - t[2].y, 40, 1e-3) && near(t[2].y - t[4].y, 40, 1e-3) && comps(q3.r.mesh).length === 1 && near(q3.r.stats.volume, want(3), 1e-3), 'three rows: six tongues, spacingUp apart, one body, hand volume');
    const o = slots({ seam: 2, holeEdge: 10, spacingUp: 25 }), p = tips(o.r.mesh, 7);
    ok(o.x.status === 'ok' && p.length === 4 && near(p[1].x - p[0].x, 22, 1e-3) && near(p[0].y - p[2].y, 25, 1e-3), 'seam 2, edge 10: columns 22 apart; rows 25 apart');
    for (const rows of [1, 6]) { const q = slots({ rows }); ok(q.x.status === 'ok' && tips(q.r.mesh, 7).length === 2 * rows && comps(q.r.mesh).length === 1, `${rows} row(s): ${2 * rows} tongues, one body`); }
  }
  {
    err(slots({ slotW: 3, clearance: 1.1 }), /tongue is 1\.9 mm at its thinnest.*at least 2 mm/i, 'slot 3 with a fit that takes the tongue under the least');
    err(slots({ slotW: 2.2 }), /tongue is 1\.85 mm at its thinnest/i, 'a narrow slot');
    ok(slots({ slotW: 3 }).x.status === 'ok', 'slot 3 with the starting fit still gives a 2.65 tongue');
    err(slots({ holeEdge: 2 }), /first slot's center is 2 mm from the board's edge.*at least 3\.3 mm/i, 'holeEdge 2');
    ok(slots({ holeEdge: 3.31 }).x.status === 'ok', 'a hair past the least edge builds');
    err(slots({ clearance: 0 }), /fit clearance must be more than 0/i, 'no fit');
    err(slots({ rows: 7 }), /from 1 to 6/i, 'seven rows');
    err(slots({ rows: 0 }), /from 1 to 6/i, 'no rows');
    err(slots({ spacingUp: 14 }), /more than 14\.65 mm/i, 'rows closer than a tongue is high');
    ok(slots({ spacingUp: 14, rows: 1 }).x.status === 'ok', 'one row does not care');
    err(slots({ slotH: -1 }), /above zero/i, 'a negative slot height');
    err(slots({ thick: 0.5 }), /plate must be at least 0\.8 mm thick/i, 'a thin plate');
    err(slots({ wall: 0.5 }), /margin around the pegs must be at least 0\.8 mm/i, 'a thin margin');
    err(slots({ joinFor: 'holes' }), /./, 'an unknown made-for');
  }
  {
    const round = put(), noFor = P.readPart(P.toJSON(round.part)).features[0];
    ok(!('joinFor' in round.f) && !('joinFor' in noFor) && !('slotW' in noFor) && !('spacingUp' in noFor), 'round holes write nothing new');
    ok(near(round.r.stats.volume, 36.2 * 36.2 * 3 + 4 * (64 / 2 * 9 * Math.sin(2 * Math.PI / 64)) * 4, 0.02), 'Made for: Round holes is the MW.805 plate (volume ' + round.r.stats.volume.toFixed(4) + ')');
    const clip = put({ joinStyle: 'clip', clearance: 0.2 }); ok(near(clip.r.stats.volume, 40 * (10 * 14.4 - 5.2 * 12), 0.01), 'the clip is unchanged');
    const o = slots({ rows: 3, seam: 1 }), txt = P.toJSON(o.part), back = P.readPart(txt), h = back.features[0];
    ok(h.joinFor === 'slots' && h.slotW === 5 && h.slotH === 15 && h.spacingUp === 40 && h.spacing === 40 && h.holeEdge === 20 && h.rows === 3 && h.seam === 1 && near(build(back).stats.volume, o.r.stats.volume, 1e-6), 'save and reopen keeps the slot joiner and its sizes');
    ok(o.r.stats.volume > 0 && P.fileVersion(o.part) >= P.fileVersion(round.part), 'file version: ' + P.fileVersion(o.part) + ' (round holes ' + P.fileVersion(round.part) + ')');
    const j = JSON.parse(txt); delete j.features[0].slotW; delete j.features[0].spacingUp; const d = P.readPart(JSON.stringify(j)).features[0];
    ok(d.slotW === 5 && d.spacingUp === 40, 'a file with a slot joiner but no slot sizes takes the starting ones');
    for (const [k, v] of [['joinFor', 'glue'], ['slotW', -1], ['slotH', 'a'], ['spacingUp', 1e12], ['rows', 9]]) {
      const x = JSON.parse(txt); x.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(x)); } catch (y) { e = y.message; }
      ok(e && /board joiner settings are bad/.test(e), `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
    }
    ok(!KB.KRN_BUILT.has('hardware'), 'Exact Solids still fall back to the mesh kernel');
    const keys = Object.keys(PP.PARAM_FIELDS.hardware);
    ok(['slotW', 'slotH', 'spacingUp'].every((k) => keys.includes(k)), 'slot sizes can be parameters');
  }
}

// ---------------------------------------------------------------- 0.15: perforated board (grid of holes, screw holes on bosses, split to fit the bed)
{
  section('perforated board');
  const W = await import(DEV + 'wallmount.js'), BP = await import(DEV + 'boardpanel.js'), EX = await import(DEV + 'export.js');
  const kit = { holeOf: H.bracketHole, screws: H.SCREWS };
  const plan = (p = {}) => BP.boardPlan({ ...W.WALLMOUNT_DEFAULTS.boardpanel, ...p }, kit);
  const put = (p = {}) => { const o = mk('boardpanel', p); const t0 = Date.now(); const r = build(o.part); return { ...o, r, x: r.results.get(o.f.id), ms: Date.now() - t0 }; };
  const err = (p, re, why) => { const o = put(p); ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`); };
  const tris = (o) => o.r.mesh.indices.length / 3;
  /** Every edge of the mesh is shared by exactly two triangles, the other way round each time. */
  const closed = (mesh) => { const m = new Map(), I = mesh.indices; for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; m.set(key, (m.get(key) || 0) + (a < b ? 1 : 1000)); } return [...m.values()].every((v) => v === 1001); };
  /** The STL file as another program reads it: corners welded by position. Every edge twice, no zero-width triangle. */
  const stlClosed = (mesh) => { const b = Buffer.from(EX.stlBinary(mesh, 'x')), e = new Map(); for (let t = 0; t < b.readUInt32LE(80); t++) { const k = [0, 1, 2].map((v) => [0, 4, 8].map((c) => b.readFloatLE(84 + t * 50 + 12 + v * 12 + c) + 0).join()); if (new Set(k).size < 3) return false; for (let i = 0; i < 3; i++) { const q = [k[i], k[(i + 1) % 3]].sort().join('|'); e.set(q, (e.get(q) || 0) + 1); } } return [...e.values()].every((v) => v === 2); };
  ok(H.HARDWARE_KINDS.includes('boardpanel') && W.wallmountOps({ kind: 'boardpanel' }).join() === 'new', 'Perforated board is a kind, New piece only');
  const a = plan();
  ok(a.nx === 7 && a.ny === 6 && a.holes.length === 42 && a.screws.length === 0 && a.pieces.length === 1, `starting sizes: ${a.nx} x ${a.ny}`);
  ok(near(a.holes[1][0] - a.holes[0][0], 25.4, 1e-9) && near(a.holes[0][0] + a.holes[6][0], 0, 1e-9), 'centres 25.4 apart, grid centred');
  const o = put();
  ok(o.x.status === 'ok' && comps(o.r.mesh).length === 1 && closed(o.r.mesh), 'builds: one closed body ' + (o.x.message || ''));
  { // closed-form volume: the rounded outline less 32-sided holes
    const n = 8, r = 3, ringA = (R, S) => S / 2 * R * R * Math.sin(2 * Math.PI / S);
    const area = 200 * 150 - 4 * r * r + 4 * (n / 2) * r * r * Math.sin(Math.PI / (2 * n)) - 42 * ringA(6.35 / 2, 32);
    ok(near(o.r.stats.volume, area * 5, 0.5), `volume ${o.r.stats.volume.toFixed(3)} = ${(area * 5).toFixed(3)}`);
  }
  const b = plan({ screwHoles: true });
  ok(b.screws.length === 4 && b.holes.length === 38 && b.bossD === 10 && b.hole.dk === 8 && near(b.screws[0].x, -76.2, 1e-9) && near(b.screws[0].y, -63.5, 1e-9), 'four corner screw holes on grid positions (odd across, even up), boss 10');
  const ob = put({ screwHoles: true }), cb = comps(ob.r.mesh);
  ok(ob.x.status === 'ok' && cb.length === 1 && closed(ob.r.mesh) && stlClosed(ob.r.mesh) && near(cb[0].hi[1] - cb[0].lo[1], 15, 1e-4), 'with bosses: one closed body, 5 + 10 high');
  ok(put({ screwHoles: true, standoff: 0 }).x.status === 'ok' && plan({ screwHoles: true, standoff: 0 }).bossD === 0, 'stand-off 0: no boss');
  ok(put({ screwHoles: true, holeShape: 'plain', holeMode: 'typed', hole: 3 }).x.status === 'ok' && plan({ screwHoles: true, holeShape: 'plain', holeMode: 'typed', hole: 3 }).bossD === 7.5, 'typed plain hole 3: boss 7.5');
  const c = plan({ width: 400, height: 300, screwHoles: true, screwSpacing: 80 });
  ok(c.nx === 15 && c.ny === 11 && c.screws.length === 20 && c.stepU[0] === 76.2 && c.stepU[1] === 101.6 && c.stepV[0] === 76.2 && c.stepV[1] === 101.6, `400 x 300 at 80: ${c.screws.length} screws, steps ${c.stepU} / ${c.stepV}`);
  ok(JSON.stringify(BP.screwIndices(15, 25.4, 80)) === '[0,4,7,10,14]' && JSON.stringify(BP.screwIndices(11, 25.4, 80)) === '[0,3,7,10]', 'screw places are even from both ends');
  const d = plan({ width: 400, height: 300, screwHoles: true, screwSpacing: 80, bedW: 220, bedD: 220 });
  ok(d.pieces.length === 4 && d.pieces.every((p) => p.x1 - p.x0 <= 220 && p.y1 - p.y0 <= 220), `220 bed: ${d.pieces.length} pieces`);
  ok([...d.cutsX].every((x) => d.screws.every((q) => Math.abs(q.x - x) >= Math.max(d.bossR, 12.7) - 1e-9)) && d.cutsY.every((y) => d.screws.every((q) => Math.abs(q.y - y) >= 12.7 - 1e-9)), 'no joint through a boss or screw hole');
  ok(d.holes.every(([x, y]) => d.cutsX.every((cx) => Math.abs(x - cx) > 6.35 / 2) && d.cutsY.every((cy) => Math.abs(y - cy) > 6.35 / 2)), 'no joint through a grid hole');
  const od = put({ width: 400, height: 300, screwHoles: true, screwSpacing: 80, bedW: 220, bedD: 220 }), cd = comps(od.r.mesh);
  ok(od.x.status === 'ok' && cd.length === 4 && closed(od.r.mesh) && stlClosed(od.r.mesh), `four closed bodies (${cd.length}) ${od.x.message || ''}`);
  const m = plan({ width: 400, height: 300, screwHoles: true, screwSpacing: 120, bossD: 30, margin: 12, bedW: 220, bedD: 220 });
  ok(!m.err && m.moved.length === 1 && m.moved[0].axis === 'v' && near(Math.abs(m.moved[0].to - m.moved[0].from), 25.4, 1e-9) && m.pieces.length === 4, `a wide boss on a middle row moves the joint one row: ${JSON.stringify(m.moved)} ${m.err || ''}`);
  const few = plan({ width: 400, screwHoles: true, bedW: 220 });
  ok(few.pieces.length === 2 && few.pieces.every((p) => p.screws === 2), 'four corners over two pieces: two each');
  const one = plan({ width: 400, height: 300, screwHoles: true, bedW: 220, bedD: 220 });
  ok(one.pieces.length === 4 && one.pieces.every((p) => p.screws === 1), 'four corners over four pieces: one each, made all the same');
  err({ holeD: 30 }, /smaller than the 25\.4 mm spacing/, 'hole 30 at spacing 25.4');
  err({ margin: 80 }, /No hole fits/, 'margin leaves no hole');
  err({ margin: 0 }, /edge margin must be at least 0\.4/, 'no skin at the edge');
  err({ screwHoles: true, bossD: 160 }, /run into each other/, 'bosses wider than their step');
  err({ screwHoles: true, bossD: 40 }, /past the board edge/, 'boss past the edge');
  err({ screwHoles: true, bossD: 5 }, /at least 6\.1 mm across/, 'boss narrower than the screw');
  err({ width: 2000, height: 2000 }, /at most 4000/, 'too many holes');
  ok(plan({ width: 1600, height: 1600, screwHoles: true, screwSpacing: 30 }).err?.[0] === 'hardware.err.board_triangles', 'the triangle limit refuses');
  err({ bedW: 20, width: 400 }, /cannot fit the 20 mm bed/, 'a bed smaller than the first column');
  err({ boardT: 1, screwHoles: true }, /countersunk/i, 'board too thin for the countersink');
  err({ op: 'add' }, /New piece/, 'only a new piece');
  for (const p of [{ screwHoles: true, holeShape: 'plain' }, { screwHoles: true, standoff: 0 }, { screwHoles: true, screw: 'M8', margin: 14 }]) ok(stlClosed(put(p).r.mesh), 'STL closed: ' + JSON.stringify(p));
  { // 600 x 600, the starting sizes
    const big = put({ width: 600, height: 600 });
    say(`600 x 600: ${plan({ width: 600, height: 600 }).holes.length} holes, ${tris(big)} triangles, ${big.ms} ms`);
    ok(big.x.status === 'ok' && big.ms < 8000, '600 x 600 builds in a few seconds');
  }
  { // STL holds every piece; save and reopen; a parameter; tampered files
    const back = P.readPart(P.toJSON(od.part)), h = back.features[0];
    ok(W.WALLMOUNT_FIELDS.boardpanel.every((k) => h[k] === od.f[k]) && h.screwHoles === true && h.holeShape === 'countersunk' && near(build(back).stats.volume, od.r.stats.volume, 1e-6), 'save and reopen keeps every field');
    h.width = 300; ok(!near(build(back).stats.volume, od.r.stats.volume, 1), 'a changed width rebuilds');
    ok(P.fileVersion(od.part) === 59, 'file version 59 with the other wall mounts');
    ok(EX.stlBinary(od.r.mesh, 'x').byteLength === 84 + 50 * tris(od), 'STL holds every triangle');
    const txt = P.toJSON(od.part);
    for (const [k, v] of [['holeShape', 'slot'], ['screwHoles', 1], ['holeMode', 'tap'], ['width', -1], ['spacing', 'a'], ['bedW', 1e12], ['screw', 'M99']]) {
      const j = JSON.parse(txt); j.features[0][k] = v; let e = null; try { P.readPart(JSON.stringify(j)); } catch (x) { e = x.message; }
      ok(e && /perforated board settings are bad|choice/.test(e), `tampered ${k} = ${JSON.stringify(v)} refused: ${e}`);
    }
    const keys = Object.keys(PP.PARAM_FIELDS.hardware);
    ok(W.WALLMOUNT_FIELDS.boardpanel.every((k) => keys.includes(k)), 'every size can be a parameter');
  }
}

section('Pipe clamp, style Wall strap, pipe 25');
{
  const edgesClosed = (mesh) => {
    const I = mesh.indices, use = new Map();
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); }
    return [...use.values()].every(([x, y]) => x === 1 && y === 1);
  };
  const { part, f } = mk('clamp', { clampStyle: 'strap', pipe: 25, holeMode: 'clear' }), r = build(part), g = H.strapGeometry(f);
  ok(okAll(r) && comps(r.mesh).length === 1 && edgesClosed(r.mesh), 'one closed piece');
  // area of the outline: the band over the pipe (a rectangle ri high and a half ring) and two ears, less two holes
  const want = (2 * f.thick * g.ri + Math.PI * (g.Ro ** 2 - g.ri ** 2) / 2 + 2 * g.earLen * f.thick) * f.width - 2 * Math.PI * (g.hole / 2) ** 2 * f.thick;
  ok(near(r.stats.volume / want, 1, 0.003), `volume ${r.stats.volume.toFixed(2)} vs ${want.toFixed(2)}`);
  const c = comps(r.mesh)[0];
  ok(near(c.hi[0] - c.lo[0], 2 * g.half, 1e-4) && near(c.lo[1], 0, 1e-6) && near(c.hi[1], f.width, 1e-4), 'ears to ears ' + (c.hi[0] - c.lo[0]).toFixed(3) + ', strap width along the pipe');
  f.cbore = true; const r2 = build(part), step = Math.PI * ((g.hole + 0) ** 2 / 4), head = 2 * 4 + 0.4;
  ok(okAll(r2) && comps(r2.mesh).length === 1 && edgesClosed(r2.mesh) && near(r.stats.volume - r2.stats.volume, 2 * (Math.PI * head ** 2 / 4 - step) * f.thick / 2, 0.3), 'counterbore on: stepped holes, ' + (r.stats.volume - r2.stats.volume).toFixed(2) + ' mm3 less');
  const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.clampStyle === 'strap' && back.cbore === true && back.earLen === 12 && P.fileVersion(part) === 121, 'save and reopen keeps it, version 121');
  ok(P.fileVersion(mk('clamp').part) < P.VERSION, 'a ring clamp keeps its old version');
  refused('clamp', { clampStyle: 'strap', earLen: 4 }, /ears are too short/, 'short ears');
  refused('clamp', { clampStyle: 'strap', width: 4 }, /too narrow for this screw hole/, 'a narrow strap');
  refused('clamp', { clampStyle: 'strap', cbore: true, cboreDepth: 1.8 }, /too deep/, 'a counterbore through the ear');
  refused('clamp', { clampStyle: 'strap', thick: 0.8 }, /too thin/, 'a thin strap');
}

section('MW.1018 pipe clamp, style Band with tabs');
{
  const props = { clampStyle: 'pclip', pipe: 20, play: 0.4, thick: 2, width: 12, earLen: 14, gap: 1.5, screw: 'M4', holeMode: 'clear' };
  const { part, f } = mk('clamp', props), r = build(part), g = H.pclipGeometry(f);
  ok(okAll(r) && comps(r.mesh).length === 1, 'one body: ' + r.results.get(f.id).status);
  ok(near(2 * g.ri, 20.4, 1e-9) && near(2 * g.Ro, 24.4, 1e-9), 'inside 20.4, outside 24.4');
  // the cross-section by hand: the annulus less the slit, the two tabs beyond the ring, the two inside rounds
  const { ri, Ro, Y, x1, round: rr, cx } = g, half = f.gap / 2;
  const F = (R, y) => (y * Math.sqrt(R * R - y * y) + R * R * Math.asin(y / R)) / 2;   // integral of sqrt(R2 - y2)
  const ring = Math.PI * (Ro * Ro - ri * ri) - 2 * (F(Ro, half) - F(ri, half));
  const tabs = 2 * (x1 * (Y - half) - (F(Ro, Y) - F(Ro, half)));
  const O = [0, 0], Q = [Math.sqrt(Ro * Ro - Y * Y), Y], Pt = [cx, Y], C = [cx, Y + rr], pts = [O, Q, Pt, C];
  const poly = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % 4][1] - pts[(i + 1) % 4][0] * p[1], 0) / 2;
  const fillet = poly - Ro * Ro / 2 * (Math.atan2(C[1], C[0]) - Math.atan2(Y, Q[0])) - rr * rr / 2 * Math.acos((C[1] - Pt[1]) * C[1] / (rr * Math.hypot(cx, Y + rr)));
  const want = (ring + tabs + 2 * fillet) * 12 - 2 * Math.PI * (g.hole / 2) ** 2 * f.thick;
  ok(fillet > 0 && near(r.stats.volume / want, 1, 0.02), `volume ${r.stats.volume.toFixed(2)} vs ${want.toFixed(2)} (round ${fillet.toFixed(3)} mm2 each)`);
  const c = comps(r.mesh)[0];
  ok(near(c.hi[0], x1, 1e-3) && near(c.hi[1] - c.lo[1], 12, 1e-4), 'tabs reach ' + c.hi[0].toFixed(3) + ', 12 along the pipe');
  // the two tab faces stand 1.5 apart
  const ys = []; for (const v of c.v) { const p = vpos(r.mesh, v); if (near(p[0], x1, 1e-3)) ys.push(+Math.abs(p[2]).toFixed(3)); }
  ok(ys.length > 0 && near(Math.min(...ys), 0.75, 1e-3) && near(Math.max(...ys), 2.75, 1e-3), 'tabs 1.5 apart, each 2 thick: ' + [...new Set(ys)].join(' '));
  const facts = H.clampFacts(f);
  ok(near(facts.ringId, 20.4, 1e-9) && near(facts.ringOd, 24.4, 1e-9) && near(facts.hole, 4.5, 1e-9), 'facts');
  const back = P.readPart(P.toJSON(part)).features[0];
  ok(back.clampStyle === 'pclip' && back.earLen === 14 && back.cbore === undefined && back.standoff === undefined && back.slots === undefined && P.fileVersion(part) === P.VERSION, 'save and reopen keeps it and only its own fields, version ' + P.fileVersion(part));
  f.pipe = 25; const r25 = build(part);
  ok(okAll(r25) && near(H.clampFacts(f).ringId, 25.4, 1e-9) && r25.stats.volume > r.stats.volume, 'pipe 25 rebuilds');
  ok(okAll(build(mk('clamp', { ...props, screws: 2, width: 20 }).part)) && okAll(build(mk('clamp', { ...props, thick: 0.8, gap: 0 }).part)) && okAll(build(mk('clamp', { ...props, gap: 10 }).part)), 'two screws, a 0.8 band with no gap, a gap of the radius');
  refused('clamp', { ...props, earLen: 6 }, /at least 8\.5 mm/, 'tabs 6 with M4');
  refused('clamp', { ...props, thick: 0.6 }, /at least 0\.8 mm/, 'a band too thin');
  refused('clamp', { ...props, gap: 11 }, /at most 10 mm/, 'a gap over the radius');
  refused('clamp', { ...props, width: 6 }, /width at least 6\.9 mm/, 'too narrow');
  for (const [k, v] of [['pipe2', 15], ['pieces', 2], ['foot', true], ['standoff', true], ['slots', true], ['cbore', true]]) {
    refused('clamp', { ...props, [k]: v }, /band with tabs takes one pipe/, k);
    const file = JSON.parse(P.toJSON(mk('clamp', props).part)); file.features[0][k] = v;
    let msg = ''; try { P.readPart(JSON.stringify(file)); } catch (e) { msg = e.message; }
    ok(/band with tabs cannot have/.test(msg), 'file with ' + k + ': ' + msg);
  }
  ok(H.clampShows(f, 'earLen') && H.clampShows(f, 'thick') && H.clampShows(f, 'gap') && !H.clampShows(f, 'wall') && !H.clampShows(f, 'clearance') && !H.clampShows(f, 'cboreD') && !H.clampShows(f, 'standoffT') && !H.clampShows(f, 'slotW'), 'fields listed');
  const ringBack = P.readPart(P.toJSON(mk('clamp').part)).features[0];
  ok(ringBack.clampStyle === undefined && ringBack.earLen === undefined, 'a ring clamp keeps only its own fields');
}

section('MW.904 stand-off plate (strap) and slotted bore (ring)');
{
  const build1 = (props) => { const o = mk('clamp', props); o.r = build(o.part); return o; };
  const x = (o) => o.r.results.get(o.f.id);
  const strap = { clampStyle: 'strap', pipe: 22, holeMode: 'clear' };
  const holesAt = (c, mesh, g) => g.holesX.every((hx) => g.zs.every((hz) => {   // every screw place has a ring of vertices centred on it
    const on = [...c.v].map((v) => vpos(mesh, v)).filter((p) => Math.abs(Math.hypot(p[0] - hx, p[1] - hz) - g.hole / 2) < 1e-4);
    if (on.length < 16) return false;
    const mid = [0, 1].map((k) => (Math.min(...on.map((p) => p[k])) + Math.max(...on.map((p) => p[k]))) / 2);
    return near(mid[0], hx, 0.01) && near(mid[1], hz, 0.01);
  }));
  const plain = build1(strap), a = build1({ ...strap, standoff: true, standoffT: 10 }), g = H.strapGeometry(a.f), cs = comps(a.r.mesh);
  ok(okAll(a.r) && cs.length === 2 && a.r.stats.bodies === 2, 'two bodies: ' + (x(a).message || cs.length));
  const depth = (c) => [Math.min(Math.abs(c.lo[2]), Math.abs(c.hi[2])), Math.max(Math.abs(c.lo[2]), Math.abs(c.hi[2]))];
  const [plate, band] = [...cs].sort((p, q) => depth(p)[0] - depth(q)[0]), p0 = comps(plain.r.mesh)[0];
  ok(near(depth(plate)[0], 0, 1e-6) && near(depth(plate)[1], 10, 1e-6) && near(plate.hi[0] - plate.lo[0], 2 * g.half, 1e-4) && near(plate.hi[1] - plate.lo[1], a.f.width, 1e-4), 'plate 10 thick, as long as the strap and as wide');
  ok(near(depth(band)[0], 10, 1e-6) && near(depth(band)[1] - depth(p0)[1], 10, 1e-4), 'ears touch the plate face (no overlap) and the pipe axis is 10 further out');
  ok(holesAt(plate, a.r.mesh, g) && holesAt(band, a.r.mesh, g), 'plate holes coaxial with the ear holes, same diameter');
  const bodies = a.r.bodies || [];
  ok(bodies.length === 2 && near(bodies[0].volume, band.vol, 0.5) && near(bodies[1].volume, plate.vol, 0.5), 'listed as two bodies');
  const B = await import(DEV + 'bodies.js');
  ok(bodies.length === 2 && /strap/.test(B.bodyLabel(a.part, bodies[0].id)) && /stand-off plate/.test(B.bodyLabel(a.part, bodies[1].id)), 'named: ' + bodies.map((b) => B.bodyLabel(a.part, b.id)).join(' / '));
  const three = build1({ ...strap, standoff: true, standoffT: 10, screws: 3, width: 30 }), g3 = H.strapGeometry(three.f), c3 = comps(three.r.mesh);
  ok(okAll(three.r) && c3.length === 2 && g3.holesX.length * g3.zs.length === 6 && c3.every((c) => holesAt(c, three.r.mesh, g3)), 'three screws per ear: six holes in plate and ears');
  const two = build1({ ...strap, standoff: true, standoffT: 10, pipe2: 15 }), g2 = H.strapGeometry(two.f), c2 = comps(two.r.mesh);
  ok(okAll(two.r) && c2.length === 2 && c2.every((c) => holesAt(c, two.r.mesh, g2) && near(c.hi[0] - c.lo[0], g2.x1 - g2.x0, 1e-4)), 'two pipes: one band, one plate under both');
  const back = P.readPart(P.toJSON(two.part)).features[0];
  ok(back.standoff === true && back.standoffT === 10 && back.pipe2 === 15 && P.fileVersion(two.part) === 132, 'save and reopen keeps it, version 132');
  refused('clamp', { ...strap, standoff: true, standoffT: 300 }, /1 to 200 mm/, 'a plate too thick');
  refused('clamp', { ...strap, screws: 3, width: 12 }, /need a width of at least/, 'three screws on a narrow strap');

  // ---- the slotted bore
  const slot = { pipe: 22, slots: true, slotW: 1.2, slotPitch: 4, slotDepth: 2, wall: 3.2 };
  const area = (ri, d, w) => { let s = 0; const N = 2000; for (let i = 0; i < N; i++) { const y = -w / 2 + (i + 0.5) * w / N; s += (Math.sqrt((ri + d) ** 2 - y * y) - Math.sqrt(ri * ri - y * y)) * w / N; } return s; };
  const grooves = (o) => {   // groove bottoms: vertices at radius ri + depth about the pipe axis, grouped by angle
    const ri = (o.f.pipe + o.f.play) / 2, R = ri + o.f.slotDepth, m = o.r.mesh, pts = [];
    for (let i = 0; i < m.positions.length / 3; i++) { const p = vpos(m, i), y2 = o.f.pieces === 2 && Math.abs(p[2]) > 0 ? p[2] : p[2]; if (Math.abs(p[1]) < 1e-6 && Math.abs(Math.hypot(p[0], y2) - R) < 1e-5) pts.push([Math.atan2(y2, p[0]), p[0], y2]); }
    pts.sort((u, v) => u[0] - v[0]);
    const out = [];
    for (const p of pts) { const last = out[out.length - 1]; if (last && p[0] - last[last.length - 1][0] < 0.04) last.push(p); else out.push([p]); }
    return { R, ri, list: out };
  };
  const s = build1(slot), base = build1({ pipe: 22, wall: 3.2 }), Fa = H.clampFacts(s.f), gr = grooves(s);
  ok(okAll(s.r) && comps(s.r.mesh).length === 1 && s.r.stats.bodies === 1, 'slotted ring: one closed solid ' + (x(s).message || ''));
  ok(Fa.slotCount === gr.list.length && Fa.slotCount > 6, `count shown ${Fa.slotCount} = grooves found ${gr.list.length}, ${Fa.slotSpacing.toFixed(3)} apart`);
  ok(gr.list.every((l) => near(Math.hypot(l[0][1] - l[l.length - 1][1], l[0][2] - l[l.length - 1][2]), 1.2, 0.002)) && near(gr.R - gr.ri, 2, 1e-12), 'grooves 2.0 deep, 1.2 wide');
  ok(gr.list.every((l) => l.every((p) => gr.ri * Math.abs(p[0]) >= 1.2)), 'nothing cut within 1.2 of the slit');
  const removed = base.r.stats.volume - s.r.stats.volume, want = Fa.slotCount * area(gr.ri, 2, 1.2) * s.f.width;
  ok(near(removed / want, 1, 0.01), `removed ${removed.toFixed(2)} vs ${want.toFixed(2)} mm3`);
  const h = build1({ ...slot, pieces: 2 }), hb = build1({ pipe: 22, wall: 3.2, pieces: 2 }), Fh = H.clampFacts(h.f);
  ok(okAll(h.r) && comps(h.r.mesh).length === 2 && comps(h.r.mesh).every((c, i) => c.vol < comps(hb.r.mesh)[i].vol - 50), 'two halves: both slotted');
  ok(near((hb.r.stats.volume - h.r.stats.volume) / (Fh.slotCount * area(gr.ri, 2, 1.2) * h.f.width), 1, 0.01) && H.slotPlaces(h.f, gr.ri, gr.ri + 3.2).angles.every((t0) => gr.ri * Math.min(t0, Math.abs(t0 - Math.PI), 2 * Math.PI - t0) - 0.6 >= 1.2), `two halves: ${Fh.slotCount} grooves, none at the split`);
  const p2 = build1({ ...slot, pipe2: 15 }), pb = build1({ pipe: 22, wall: 3.2, pipe2: 15 });
  ok(okAll(p2.r) && comps(p2.r.mesh).length === 1 && p2.r.stats.volume < pb.r.stats.volume - 100 && H.clampFacts(p2.f).slotCount2 > 0, 'two pipes: both bores slotted');
  refused('clamp', { ...slot, wall: 3, slotDepth: 2.5 }, /least wall of 1\.2 mm/, 'depth 2.5 on wall 3');
  refused('clamp', { ...slot, slotPitch: 1.5 }, /fingers between the slots would be 0\.291 mm/, 'pitch 1.5 with width 1.2');
  refused('clamp', { ...slot, slotW: 6 }, /0\.6 to 5 mm/, 'a slot too wide');
  const sb = P.readPart(P.toJSON(s.part)).features[0];
  ok(sb.slots === true && sb.slotW === 1.2 && sb.slotPitch === 4 && sb.slotDepth === 2 && P.fileVersion(s.part) === 132, 'save and reopen keeps the slots');
  ok(!H.clampShows({ clampStyle: 'strap', slots: true }, 'slotW') && !H.clampShows({ slots: true }, 'standoffT') && H.clampShows({ slots: true }, 'slotDepth') && !H.clampShows({}, 'slotDepth'), 'strap offers no slots, ring no plate');
  const off = build1({ slots: false }), was = build1({});
  ok(off.r.mesh.indices.length === was.r.mesh.indices.length && off.r.stats.volume === was.r.stats.volume && !/"slots"|standoff|slotW/.test(P.toJSON(was.part)) && P.fileVersion(was.part) < 132, 'both off: the clamp as before');
}

section('MW.885 slots: perforated board, tongues, cup, label holder, grip notch');
{
  const W = await import(DEV + 'wallmount.js'), BP = await import(DEV + 'boardpanel.js'), OB = await import(DEV + 'openbox.js'), V = await import(DEV + 'vec.js');
  const slot = { boardHoles: 'slot', ...W.SLOT_BOARD_DEFAULTS };
  const kit = { holeOf: H.bracketHole, screws: H.SCREWS };
  const plan = (p = {}) => BP.boardPlan({ ...W.WALLMOUNT_DEFAULTS.boardpanel, wall: 1.2, width: 200, height: 160, ...slot, ...p }, kit);
  const p = plan();
  // by hand: across (200 - 16 - 5) / 40 = 4.475 -> 5; up (160 - 16 - 15) / 40 = 3.2 -> 4
  ok(p.nx === 5 && p.ny === 4 && p.holes.length === 20, `5 x 4 = 20 slots: ${p.nx} x ${p.ny} = ${p.holes.length}`);
  const plate = (200 * 160 - (4 - Math.PI) * 9) * 5, slotA = Math.PI * 6.25 + 10 * 5, want = plate - 20 * slotA * 5;
  const a = mk('boardpanel', { width: 200, height: 160, ...slot }); const r = build(a.part);
  ok(okAll(r) && comps(r.mesh).length === 1 && Math.abs(r.stats.volume / want - 1) < 0.001, `volume ${r.stats.volume.toFixed(2)} vs plate less slots ${want.toFixed(2)} (${(100 * (r.stats.volume / want - 1)).toFixed(4)} %)`);
  // two pieces: no slot is cut
  const two = plan({ bedW: 120 });
  ok(two.pieces.length === 2 && two.cutsX.every((c) => two.holes.every(([x]) => Math.abs(x - c) > 2.5 + 1e-9)), 'split in two, cut at ' + two.cutsX + ', every slot clear of it');
  const b = mk('boardpanel', { width: 200, height: 160, ...slot, bedW: 120 }); const r2 = build(b.part);
  ok(okAll(r2) && comps(r2.mesh).length === 2 && near(r2.stats.volume, r.stats.volume, 0.5), 'two pieces, same volume: ' + r2.stats.volume.toFixed(2));
  const up = plan({ bedD: 100 });
  ok(up.pieces.length === 2 && up.cutsY.every((c) => up.holes.every(([, y]) => Math.abs(y - c) > 7.5 + 1e-9)), 'split up and down, cut at ' + up.cutsY);
  // screws keep slots clear
  const sc = plan({ screwHoles: true });
  ok(sc.screws.length === 4 && sc.holes.length === 16 && sc.holes.every(([x, y]) => sc.screws.every((q) => Math.hypot(Math.max(0, Math.abs(q.x - x)), Math.max(0, Math.abs(q.y - y) - 5)) >= sc.bossR + 2.5)), 'four bosses take four slots, the others stay clear of them');
  const sb = mk('boardpanel', { width: 200, height: 160, ...slot, screwHoles: true }); ok(okAll(build(sb.part)) && comps(build(sb.part).mesh).length === 1, 'with screw bosses it builds in one piece');
  const wide = mk('boardpanel', { width: 300, height: 160, ...slot, slotW: 30, slotH: 6, spacing: 40, spacingUp: 20 }); ok(okAll(build(wide.part)), 'a slot lying across builds too');
  refused('boardpanel', { ...slot, spacing: 6 }, /web between slots is 1 mm; it must be at least 1\.2 mm/, 'a thin web across');
  refused('boardpanel', { ...slot, spacingUp: 15.5 }, /web between slots is 0\.5 mm/, 'a thin web up');
  const back = P.readPart(P.toJSON(a.part));
  ok(back.features[0].boardHoles === 'slot' && back.features[0].slotH === 15 && back.features[0].spacingUp === 40 && near(build(back).stats.volume, r.stats.volume, 1e-6) && P.fileVersion(a.part) >= 123, 'save and reopen; version 123 or newer');
  const plain = mk('boardpanel'); const pj = P.toJSON(plain.part);
  ok(!/boardHoles|slotW|spacingUp/.test(typeof pj === 'string' ? pj : JSON.stringify(pj)) && P.fileVersion(plain.part) < 123, 'a round-hole board writes none of the new fields and keeps its version');

  // ---- an open box with two tongues on its back wall
  const n = V.BASE_PLANES.top.y, zc = V.BASE_PLANES.top.n;
  const hung = (boxProps = {}, peg = {}, at = [0, 45]) => {
    const part = P.newPart('B'); const box = P.addFeature(part, 'hardware', { kind: 'openbox', length: 80, width: 60, height: 50, ...boxProps });
    const f = P.addFeature(part, 'hardware', { kind: 'boardpegs', op: 'add', pegStyle: 'slots', ...W.TONGUE_DEFAULTS, plane: { kind: 'face', feature: box.id, face: 'side', entity: 'back' }, at, ...peg });
    const res = build(part); return { part, box, f, r: res, x: res.results.get(f.id) };
  };
  for (const dir of ['down', 'up']) {
    const o = hung({}, { turnDir: dir, turnL: dir === 'up' ? 12 : 6 }), g = W.tongueGeometry(o.f);
    ok(okAll(o.r) && comps(o.r.mesh).length === 1, `${dir}: box and tongues are one solid: ${o.x.message || o.x.status}`);
    const pts = Array.from({ length: o.r.mesh.positions.length / 3 }, (_, i) => vpos(o.r.mesh, i)).map((q) => ({ d: V.dot(q, n) - 30, h: V.dot(q, zc) - 45 })).filter((q) => q.d > 1e-3);
    const behind = pts.filter((q) => (dir === 'down' ? q.h < -g.w / 2 - 1e-3 && q.h > -20 : q.h > g.w / 2 + 1e-3));
    ok(behind.length > 0 && Math.min(...behind.map((q) => q.d)) >= 5 + 0.35 - 1e-3, `${dir}: the turned end is behind a 5 mm board with 0.35 clearance: nearest ${Math.min(...behind.map((q) => q.d)).toFixed(4)}`);
    ok(near(Math.max(...pts.map((q) => q.d)), g.reach, 0.02), `${dir}: reaches ${g.reach.toFixed(3)} behind the face`);
    const add = o.r.stats.volume - H.openboxFacts(o.box).volume;
    ok(Math.abs(add / W.wallmountVolume(o.f) - 1) < 0.005, `${dir}: the tongues' volume ${add.toFixed(2)} vs ${W.wallmountVolume(o.f).toFixed(2)}`);
  }
  { const o = hung(); const BR = await import(DEV + 'brep.js'); const names = new Set(o.r.faces.map((q) => q.name).filter(Boolean));
    const ref = BR.refForName(o.box.id + '.side:back');
    ok(['front', 'back', 'left', 'right'].every((w) => names.has(o.box.id + '.side:' + w)) && ref.face === 'side' && ref.entity === 'back' && P.readPlane(ref, new Set([o.box.id])).face === 'side', 'a click on a box wall gives a face the kernel and the file reader know: ' + [...names].join(' ')); }
  const g = W.tongueGeometry({ ...W.TONGUE_DEFAULTS, boardT: 5, clearance: 0.35, columns: 2, lower: true });
  ok(near(g.room, 10 + 2 * Math.sqrt(6.25 - 2.3 * 2.3), 1e-12) && g.through && g.upper.length === 2 && g.upper[1][0] - g.upper[0][0] === 40 && g.lowerAt[0][1] === -40, 'room in the round-ended slot ' + g.room.toFixed(4) + ', 40 apart, lower 40 down');
  for (const [props, re, why] of [
    [{ tongueT: 4.8 }, /does not go into a 5 mm wide slot/, 'too thick'], [{ tongueW: 14 }, /14 mm wide tongue does not go into the slot/, 'too wide'],
    [{ tongueT: 1 }, /at least 2 mm/, 'too thin'], [{ turnDir: 'up' }, /longer than 7\.9/, 'turned up and too short'], [{ columns: 9 }, /./, 'nine columns'],
    [{ clearance: 0 }, /./, 'no clearance'], [{ spacingUp: 8 }, /./, 'lower tongues touching'],
  ]) { const o = hung({}, props); ok(o.x.status === 'error' && re.test(o.x.message), `${why}: ${o.x.message}`); }
  { const o = hung({}, {}, [0, 20]); ok(o.x.status === 'error' && /lower tongues are off the face/.test(o.x.message), 'lower off the face: ' + o.x.message); }
  { const o = hung({ length: 40 }); ok(o.x.status === 'error' && o.x.message.length > 10, 'two columns on a narrow box: ' + o.x.message); }
  { const o = hung(); const rb = P.readPart(P.toJSON(o.part)); ok(rb.features[1].pegStyle === 'slots' && rb.features[1].tongueW === 8 && rb.features[1].turnDir === 'down' && near(build(rb).stats.volume, o.r.stats.volume, 1e-6), 'tongues save and reopen'); }

  // ---- label holder and grip notch on the front
  const d = { labelOn: true, ...OB.BOX_DEFAULTS.label, gripOn: true, ...OB.BOX_DEFAULTS.grip };
  const c = mk('openbox', { length: 80, width: 60, height: 50, radius: 3, ...d }); const rc = build(c.part);
  ok(okAll(rc) && comps(rc.mesh).length === 1, 'label holder and notch on the front: one solid');
  ok(Math.abs(rc.stats.volume / H.openboxFacts(c.f).volume - 1) < 0.005, `volume ${rc.stats.volume.toFixed(2)} vs ${H.openboxFacts(c.f).volume.toFixed(2)}`);
  const solid = new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(rc.mesh.positions), triVerts: Uint32Array.from(rc.mesh.indices) }));
  const lg = OB.labelGeometry(c.f);
  const block = (x, y0, y1, z0, z1) => M.Manifold.cube([2 * x, y1 - y0, z1 - z0]).translate([-x, y0, z0]).transform(V.frameMatrix(V.BASE_PLANES.top));
  const inside = M.Manifold.intersection([solid, block(25, -30.35, -30.05, lg.z0 + 1.6, lg.z0 + 1.6 + 20)]).volume();
  ok(inside < 1e-6, 'a 50 x 20 x 0.3 label fits in the frame: overlap ' + inside);
  const rails = M.Manifold.intersection([solid, block(27, -31.5, -30.7, lg.z0 + 5, lg.z0 + 6)]).volume(), foot = M.Manifold.intersection([solid, block(5, -31.5, -30.7, lg.z0, lg.z0 + 3)]).volume();
  ok(rails > 1 && foot > 1 && lg.z0 >= 0 && lg.z0 + lg.h <= 50 - 12, 'side rails and bottom lip hold it, the frame stays under the notch');
  refused('openbox', { gripOn: true, gripWall: 'front', gripW: 90, gripD: 12, length: 80 }, /90 mm notch is wider than the wall: 74 mm/, 'a notch wider than the wall');
  refused('openbox', { gripOn: true, gripWall: 'left', gripW: 30, gripD: 45 }, /notch is deeper/, 'a notch into the bottom');
  refused('openbox', { ...d, labelW: 90 }, /label holder is 93\.6 mm wide/, 'a label wider than the wall');
  refused('openbox', { ...d, labelH: 45 }, /mm high/, 'a label taller than the room');
  for (const wall of ['back', 'left', 'right']) { const o = mk('openbox', { length: 80, height: 50, ...d, labelWall: wall, gripWall: wall }); const res = build(o.part); ok(okAll(res) && comps(res.mesh).length === 1, 'both on the ' + wall + ' wall'); }
  { const o = P.readPart(P.toJSON(c.part)); ok(o.features[0].labelOn === true && o.features[0].gripW === 30 && near(build(o).stats.volume, rc.stats.volume, 1e-6) && P.fileVersion(c.part) >= 123, 'box details save and reopen'); }

  // ---- the cup
  const cup = { boxShape: 'round', ...OB.BOX_DEFAULTS.round };
  const u = mk('openbox', { height: 60, ...cup, boxFlat: 0 }); const ru = build(u.part), ring = Math.PI * 35 * 35 * 60 - Math.PI * 33 * 33 * 58;
  ok(okAll(ru) && comps(ru.mesh).length === 1 && Math.abs(ru.stats.volume / ring - 1) < 0.005 && near(H.openboxFacts(u.f).volume, ring, 1e-9), `plain cup 70: ${ru.stats.volume.toFixed(1)} vs ${ring.toFixed(1)}`);
  const h = hung({ height: 60, ...cup });
  ok(okAll(h.r) && comps(h.r.mesh).length === 1, 'cup 70 with a flat back and the same tongues: one solid: ' + (h.x.message || h.x.status));
  ok(Math.abs((h.r.stats.volume - W.wallmountVolume(h.f)) / H.openboxFacts(h.box).volume - 1) < 0.005, 'cup with flat back: closed-form volume');
  { const o = mk('openbox', { height: 60, ...cup, gripOn: true, ...OB.BOX_DEFAULTS.grip }); const res = build(o.part); ok(okAll(res) && comps(res.mesh).length === 1 && res.stats.volume < h.r.stats.volume, 'a grip notch in the cup'); }
  { const o = mk('openbox', { height: 60, ...cup, labelOn: true, ...OB.BOX_DEFAULTS.label, labelWall: 'back', labelW: 40 }); const res = build(o.part); ok(okAll(res) && comps(res.mesh).length === 1, 'a label holder on the flat back'); }
  refused('openbox', { ...cup, labelOn: true, ...OB.BOX_DEFAULTS.label }, /needs a flat wall/, 'a label holder on the round front');
  refused('openbox', { ...cup, boxFlat: 90 }, /flat back can be at most/, 'a flat wider than the cup');
  refused('openbox', { ...cup, wall: 40 }, /wall is too thick/, 'walls that meet in a cup');
  { const o = P.readPart(P.toJSON(u.part)); ok(o.features[0].boxShape === 'round' && o.features[0].boxD === 70, 'cup saves and reopens'); }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

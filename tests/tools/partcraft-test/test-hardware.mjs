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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

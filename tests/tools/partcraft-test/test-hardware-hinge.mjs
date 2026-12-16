#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-hardware-hinge.mjs — 0.14 MW.460: the click-on lid hinge, the living hinge and the hinge print check (hardware.js, hardware-mesh.js) in Node with
 * manifold-3d. Beside test-hardware.mjs (kept apart: that file is large). Piece counts and closed solids for both modes, the clip opening measured in the
 * mesh, the strain figures against the formulas, each check line raised and cleared, file version and round trip, refusals in words.
 *   node tools/partcraft-test/test-hardware-hinge.mjs [--verbose]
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
const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), H = await import(DEV + 'hardware.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const build = (part) => K.regenerate(part, M);
const okAll = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const comps = (mesh) => {   // connected pieces by shared vertex: volume, box
  const I = mesh.indices, Pp = mesh.positions, nv = Pp.length / 3, par = Array.from({ length: nv }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const m = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!m.has(r)) m.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    const c = m.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
  }
  return [...m.values()].filter((q) => Math.abs(q.vol) > 1e-3);
};
const mk = (props = {}) => { const part = P.newPart('H'); const f = P.addFeature(part, 'hardware', { kind: 'hinge', ...props }); return { part, f }; };
const refused = (props, re, why) => {
  const { part, f } = mk(props); const r = build(part); const x = r.results.get(f.id);
  ok(x.status === 'error' && re.test(x.message), `${why}: ${x.message}`);
};

section('Defaults and modes');
{
  const f = mk().f;
  ok(f.snap === 15 && f.strip === 0.6 && f.stripW === 3 && f.relief === 'v' && f.fold === 180 && f.nozzle === 0.4 && f.layer === 0.1 && f.overhang === 45, 'new fields have their defaults');
  ok(H.HARDWARE_MODES.includes('clickon') && H.HARDWARE_MODES.includes('living'), 'the two modes are listed');
  ok(H.hingeShows({ mode: 'living' }, 'strip') && !H.hingeShows({ mode: 'inplace' }, 'strip') && H.hingeShows({ mode: 'clickon' }, 'snap') && !H.hingeShows({ mode: 'living' }, 'pin'), 'each mode lists its own numbers');
}

section('Acceptance 1: click-on hinge, two pieces, pins between the knuckles, clips open upward');
let clickVol = 0;
{
  const { part, f } = mk({ mode: 'clickon' });
  const r = build(part); ok(okAll(r), 'builds: ' + [...r.results.values()].map((x) => x.message || '').join(''));
  const cs = comps(r.mesh); ok(cs.length === 2, `two pieces (${cs.length})`);
  ok(cs.every((c) => c.vol > 0), 'both are closed solids with positive volume');
  clickVol = r.stats.volume;
  const F = H.clickonFacts(f);
  ok(near(F.opening, 3 * 0.85, 1e-12) && near(F.narrower, 0.45, 1e-12), `opening ${F.opening} mm: narrower than the pin by 15 % (0.45 mm)`);
  ok(F.opening < F.bore, 'the opening is narrower than the bore');
  // pins lie in the odd ranges between leaf A's knuckles: the piece with solid knuckles has more volume than its clip partner
  cs.sort((a, b) => b.vol - a.vol); ok(cs[0].vol > cs[1].vol, 'the pin leaf is the heavier piece');
  // piece boxes: the two leaves are laid apart (not overlapping)
  const [a, b] = cs;
  const sep = (ax) => a.lo[ax] > b.hi[ax] || b.lo[ax] > a.hi[ax];
  ok(sep(0) || sep(1) || sep(2), 'the pieces lie apart');
}
{
  // opening measured in the mesh: build the hinge on the plane and read the slot walls (two planes of the mouth)
  const { part, f } = mk({ mode: 'clickon', snap: 30, clearance: 0.3, length: 60, knuckles: 5 });
  const r = build(part); ok(okAll(r), 'snap 30 builds');
  const F = H.clickonFacts(f);
  ok(near(F.narrower, 0.9, 1e-12), 'snap 30 % of a 3 mm pin = 0.9 mm narrower');
  const P3 = r.mesh.positions, kw = H.hingeFacts(f).knuckleWidth;
  // the mouth walls: vertical planes whose across-coordinate differs by `opening` inside the clip's x range, near the ring top (up coordinate above the axis)
  const xa = 1 * (kw + 0.3), xb = xa + kw, ys = new Map();
  for (let i = 0; i < P3.length; i += 3) if (P3[i] > xa - 0.01 && P3[i] < xb + 0.01 && P3[i + 1] > 3.6) { const k = P3[i + 1].toFixed(3); if (!ys.has(k)) ys.set(k, new Set()); ys.get(k).add(+P3[i + 2].toFixed(4)); }
  let best = Infinity;
  for (const [, s] of ys) { const v = [...s].sort((p, q) => p - q); for (let i = 0; i + 1 < v.length; i++) { const d = v[i + 1] - v[i]; if (near(d, F.opening, 1e-3)) best = Math.min(best, d); } }
  ok(best !== Infinity && near(best, F.opening, 1e-3), `a section shows the mouth ${F.opening.toFixed(4)} mm wide (found ${best})`);
}

section('Click-on strain against the formula');
{
  const f = mk({ mode: 'clickon', allow: 5 }).f, F = H.clickonFacts(f);
  const R = 3.5, rb = 1.5 + 0.3, rm = (R + rb) / 2, op = 3 * 0.85, arm = rm * (Math.PI / 2 - Math.asin(op / 2 / rm)), t = R - rb, d = 0.225;
  const e = 100 * 1.5 * t * d / (arm * arm);
  ok(near(F.strain, e, 1e-9 * e), `strain ${F.strain.toFixed(4)} % = 100 x 1.5 x t x d / L^2 = ${e.toFixed(4)} %`);
  ok(F.over === (e > 5), 'over only when the typed allowed strain is passed');
  const g = mk({ mode: 'clickon', allow: 0 }).f; ok(H.clickonFacts(g).over === false, 'nothing typed: never over');
  const w = mk({ mode: 'clickon', allow: 0.01 }); const r = build(w.part);
  ok(r.results.get(w.f.id).warning && /passes the allowed/.test(r.results.get(w.f.id).warning), 'over the allowed strain: a warning in words');
}

section('Acceptance 2: living hinge, strip 0.4, reach 180, V relief');
{
  const { part, f } = mk({ mode: 'living', strip: 0.4, fold: 180, relief: 'v' });
  const r = build(part); ok(okAll(r), 'builds: ' + [...r.results.values()].map((x) => x.message || '').join(''));
  const cs = comps(r.mesh); ok(cs.length === 1 && cs[0].vol > 0, `one closed solid (${cs.length})`);
  const F = H.livingFacts(f), radius = 3 / Math.PI, e = 100 * 0.4 / (2 * radius);
  ok(near(F.radius, radius, 1e-12) && near(F.strain, e, 1e-9), `bend radius ${F.radius.toFixed(4)} mm, strain ${F.strain.toFixed(3)} % = strip / (2 x radius)`);
  ok(near(F.strain, 100 * 0.4 * Math.PI / 6, 1e-9), 'the same as 100 x strip x fold / (2 x stripW)');
  // thickness along the strip: the volume less the grooved volume
  const L = 60, W = 25, T = 3, sw = 1.5, d = T - 0.4;
  const vFlat = L * (2 * W * T + 3 * 0.4);
  const vV = vFlat - L * d * d;   // the two 45° flanks of the V cut into the leaves, each d x d / 2
  ok(near(r.stats.volume, vV, 1e-3 * vV), `volume ${r.stats.volume.toFixed(3)} = leaves + strip less the V groove ${vV.toFixed(3)}`);
  const big = mk({ mode: 'living', allow: 1 }); ok(H.livingFacts(big.f).over, 'over when the typed allowed strain is passed');
  const small = mk({ mode: 'living', allow: 50 }); ok(!H.livingFacts(small.f).over, 'not over when below');
  const rr = build(big.part); ok(/passes the allowed/.test(rr.results.get(big.f.id).warning || ''), 'a warning in words');
  for (const relief of ['flat', 'round']) {
    const x = mk({ mode: 'living', relief }); const q = build(x.part);
    ok(okAll(q) && comps(q.mesh).length === 1, `relief ${relief}: one solid`);
  }
  const vol = (relief) => build(mk({ mode: 'living', relief }).part).stats.volume;
  ok(new Set([vol('flat'), vol('round'), vol('v')].map((v) => v.toFixed(2))).size === 3, 'the three reliefs differ in volume');
  const flat = vol('flat'), expectFlat = L * (2 * W * T + 3 * 0.6) - 0;
  ok(near(flat, expectFlat, 1e-3 * expectFlat), `flat relief volume ${flat.toFixed(3)} = ${expectFlat.toFixed(3)}`);
}

section('Acceptance 3: the print check');
{
  const f = mk({ mode: 'inplace', clearance: 0.1 }).f, lines = H.hingeCheck(f, { least: 0.2 });
  ok(lines.some((x) => x.code === 'gap' && x.min === 0.2 && x.size === 0.1 && x.at.length === 3), 'clearance 0.1 under the least gap 0.2: a gap line with a place');
  const clear = H.hingeCheck(mk({ mode: 'inplace', clearance: 0.3 }).f);
  ok(clear.length === 0, `clearance 0.3: the list is empty (${clear.map((x) => x.code)})`);
  ok(H.hingeCheck(mk({ mode: 'inplace', clearance: 0.1 }).f).some((x) => x.code === 'gap'), 'with the default least gap (twice the layer 0.1), 0.1 is raised');
  ok(H.hingeCheck(mk({ mode: 'inplace', clearance: 0.3 }).f, { least: 0.35 }).some((x) => x.code === 'gap'), 'a typed least gap 0.35 raises 0.3');
  // thin
  ok(H.hingeCheck(mk({ mode: 'inplace', pin: 0.7, knuckle: 4, thick: 2 }).f).some((x) => x.code === 'thin' && x.what === 'pin'), 'a pin of 0.7 under two lines of 0.4');
  ok(!H.hingeCheck(mk({ mode: 'inplace', pin: 0.8, knuckle: 4, thick: 2 }).f).some((x) => x.code === 'thin'), 'a pin of 0.8 is two lines: not raised');
  ok(H.hingeCheck(mk({ mode: 'living', strip: 0.4 }).f).some((x) => x.code === 'thin' && x.what === 'strip'), 'strip 0.4 under two lines');
  ok(H.hingeCheck(mk({ mode: 'living', strip: 0.8 }).f).length === 0, 'strip 0.8: empty');
  ok(H.hingeCheck(mk({ mode: 'living', strip: 0.5, nozzle: 0.2 }).f).length === 0, 'a finer nozzle clears the strip 0.5');
  // touch
  ok(H.hingeCheck(mk({ mode: 'inplace', clearance: 0.05 }).f, { least: 0.01 }).some((x) => x.code === 'touch'), 'in place with a gap under one layer: touch');
  ok(!H.hingeCheck(mk({ mode: 'separate', clearance: 0.05 }).f, { least: 0.01 }).some((x) => x.code === 'touch'), 'separate pin: no touch line');
  // steep
  const big = H.hingeCheck(mk({ mode: 'inplace', pin: 8, knuckle: 14, thick: 3, clearance: 0.3 }).f);
  ok(big.some((x) => x.code === 'steep' && x.size > 4.8), 'a wide bore: its ceiling raised');
  ok(!H.hingeCheck(mk({ mode: 'inplace', pin: 8, knuckle: 14, thick: 3, clearance: 0.3, overhang: 89 }).f).some((x) => x.code === 'steep'), 'a printer that bridges (89°): cleared');
  // click-on arm
  const c = H.hingeCheck(mk({ mode: 'clickon', knuckle: 4.4, pin: 3, clearance: 0.3, thick: 2 }).f);
  ok(c.some((x) => x.code === 'thin' && x.what === 'arm'), 'a click-on arm under two lines');
  ok(H.hingeCheck(mk({ mode: 'clickon' }).f).length === 0, 'the default click-on hinge: empty');
}

section('Refusals in words');
refused({ mode: 'clickon', snap: 70 }, /opening must be narrower/, 'snap 70');
refused({ mode: 'clickon', clearance: 0 }, /needs a clearance above zero/, 'click-on with no clearance');
refused({ mode: 'living', strip: 3 }, /thinner than the leaf/, 'strip as thick as the leaf');
refused({ mode: 'living', fold: 400 }, /from 1° to 360°/, 'fold 400');
refused({ mode: 'living', holes: 2 }, /no screw holes/, 'holes in a living hinge');
refused({ mode: 'living', width: 2, relief: 'v' }, /too narrow/, 'a V groove wider than the leaf');
refused({ mode: 'living', width: 2, relief: 'round' }, /too narrow/, 'a round groove wider than the leaf');

section('Acceptance 4: file version, round trip, older reader');
{
  const c = mk({ mode: 'clickon', snap: 25 }).part, l = mk({ mode: 'living', strip: 0.5, stripW: 4, relief: 'round', fold: 120, allow: 7, nozzle: 0.6, layer: 0.15, overhang: 50 }).part;
  const plain = mk({ mode: 'inplace' }).part;
  ok(P.fileVersion(c) === P.fileVersion(l) && P.fileVersion(c) >= 42 && P.fileVersion(c) <= P.VERSION, `click-on and living files are version ${P.fileVersion(c)}, which this build reads (newest ${P.VERSION})`);
  ok(P.fileVersion(plain) < 42, `an ordinary hinge keeps its older version (${P.fileVersion(plain)})`);
  for (const [name, part] of [['click-on', c], ['living', l]]) {
    const txt = P.toJSON(part), back = P.readPart(txt), g = back.features.find((x) => x.type === 'hardware');
    const o = part.features.find((x) => x.type === 'hardware');
    ok(['mode', 'snap', 'strip', 'stripW', 'relief', 'fold', 'allow', 'nozzle', 'layer', 'overhang', 'clearance', 'pin'].every((k) => g[k] === o[k]), `${name}: modes and sizes are kept`);
    ok(okAll(build(back)), `${name}: the reopened part builds`);
    const old = JSON.parse(txt); old.version = 41; let err = null;
    const newer = JSON.parse(txt); newer.version = P.VERSION + 1;
    try { P.readPart(JSON.stringify(newer)); } catch (e) { err = e.message; }
    ok(err && /newer|version/i.test(err), `${name}: a newer file says so (${err})`);
  }
  const o = JSON.parse(P.toJSON(l)); o.features[0].relief = 'zigzag'; let err = null; try { P.readPart(JSON.stringify(o)); } catch (e) { err = e.message; }
  ok(err, 'tampered relief refused: ' + err);
  const o2 = JSON.parse(P.toJSON(c)); o2.features[0].snap = -3; err = null; try { P.readPart(JSON.stringify(o2)); } catch (e) { err = e.message; }
  ok(err, 'tampered snap refused: ' + err);
  const o3 = JSON.parse(P.toJSON(plain)); for (const k of ['snap', 'strip', 'stripW', 'relief', 'fold', 'nozzle', 'layer', 'overhang']) delete o3.features[0][k];
  const back = P.readPart(JSON.stringify(o3)); ok(okAll(build(back)) && back.features[0].snap === 15, 'an older hinge file reads with the new fields at their defaults');
}
section('Old hinge unchanged');
{
  const a = build(mk({ mode: 'inplace' }).part), b = build(mk({ mode: 'separate' }).part);
  ok(comps(a.mesh).length === 2 && comps(b.mesh).length === 3, 'in place: 2 pieces, separate pin: 3 pieces as before');
  void clickVol;
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

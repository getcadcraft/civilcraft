#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-su1937c.mjs — CivilCraft 0.12, SU.1937c (/suggest #1937): the crossing of two corridors graded with curb
 * returns and corner radii, turn lanes, and skewed junctions. DOM-free, in Node.
 *
 *   node bin/test-civilcraft-su1937c.mjs [--build dev]
 *
 * Every number is worked by hand in the comment above its check. Metres. Ground: the plane z = 10 + 0.01 x + 0.02 y. Main road
 * along y = 0 (x 0 to 200), profile level at 12; side road down x = 100 from y = 80, profile 13 → 12.5; both: lane 3.5 at 2%,
 * shoulder 1 at 4%, a section every 5. Edge of pavement 3.5 from each centreline (the "pave" width).
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const J = await imp('junction.js');
const JC = await imp('junction-corner.js');
const IX = await imp('intersection.js');
const { buildAlignment } = await imp('alignment.js');
const { surfaceSection } = await imp('sections.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const deg = (r) => (r * 180) / Math.PI;

const ASM = { on: true, lane: 3.5, laneSlope: 0.02, shoulder: 1, shoulderSlope: 0.04, cut: 2, fill: 3, step: 5 };
/** Main along y = 0; the side road comes in at `angle` degrees (90 = square) from the north-east side (x = 100 + 80 cos, y = 80 sin);
 *  cross: it runs on through the main road to the other side. */
function site({ angle = 90, cross = false, main = {}, side = {} } = {}) {
  const p = new Project(), pts = [];
  let n = 1;
  for (let x = -50; x <= 250; x += 10) for (let y = -100; y <= 150; y += 10) pts.push({ n: String(n++), x, y, z: 10 + 0.01 * x + 0.02 * y, d: '' });
  p.setPoints(pts, 'flat');
  const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  p.change('site', (s) => {
    s.units = 'm';
    s.alignments.push({ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 200, y: 0, r: 0 }], pvis: [{ sta: 0, z: 12, L: 0 }, { sta: 200, z: 12, L: 0 }], corridor: { ...ASM, ...main } });
    if (cross) s.alignments.push({ id: 'a2', name: 'Cross', start: 0, pis: [{ x: 100 - 80 * dx, y: -80 * dy, r: 0 }, { x: 100 + 80 * dx, y: 80 * dy, r: 0 }], pvis: [{ sta: 0, z: 12.4, L: 0 }, { sta: 160, z: 12.4, L: 0 }], corridor: { ...ASM, ...side } });
    else s.alignments.push({ id: 'a2', name: 'Side', start: 0, pis: [{ x: 100 + 80 * dx, y: 80 * dy, r: 0 }, { x: 100, y: 0, r: 0 }], pvis: [{ sta: 0, z: 13, L: 0 }, { sta: 80, z: 12.5, L: 0 }], corridor: { ...ASM, ...side } });
  });
  return p;
}
const item = (p, id) => p.graded().items.find((x) => x.id === id);
const secAt = (it, sta) => it.sections.find((s) => Math.abs(s.sta - sta) < 1e-4);
const zOf = (p) => (x, y) => p.graded().surface.elevationAt(x, y);
const polyArea = (pts) => Math.abs(IX.polyArea(pts));
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i].y > y) !== (poly[j].y > y) && x < ((poly[j].x - poly[i].x) * (y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c; return c; };
const cornerOf = (p, key, jid = 'a1|a2|end') => item(p, 'a2').junctions.find((j) => j.id === jid).corners.find((k) => k.key === key);
/** the 3D line's z at a point of it (linear between its vertices) */
const lineZ = (line, x, y) => { for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy, u = L ? ((x - a.x) * dx + (y - a.y) * dy) / L : 0; if (u >= -1e-9 && u <= 1 + 1e-9 && Math.hypot(a.x + dx * u - x, a.y + dy * u - y) < 1e-6) return a.z + u * (b.z - a.z); } return null; };

// ---------------------------------------------------------------------------------------------------------------------
section('Settings: defaults and untrusted file content');
{
  ok(JC.defaultRadius('m', [], { x: 0, y: 0 }) === 9 && JC.defaultRadius('ft', null, { x: 0, y: 0 }) === 30, 'no plan intersection: 9 m / 30 ft');
  // a plan intersection with radius 6 whose centre is 4 away (inside 15 m) wins; one 40 away does not; the nearer of two wins
  ok(JC.defaultRadius('m', [{ centre: { x: 4, y: 0 }, radius: 6 }], { x: 0, y: 0 }) === 6 && JC.defaultRadius('m', [{ centre: { x: 40, y: 0 }, radius: 6 }], { x: 0, y: 0 }) === 9 && JC.defaultRadius('m', [{ centre: { x: 10, y: 0 }, radius: 7 }, { centre: { x: 2, y: 0 }, radius: 5 }], { x: 0, y: 0 }) === 5, 'the plan intersection nearby gives the default radius (6; too far: 9; the nearer of two)');
  const r = JC.cleanReturns({ 'a1|a2|end': { r: 7, c: { bb: 5, zz: 3, bf: -1 } }, 'bad key': { r: 3 }, 'a1|a2|x': { r: 'x' }, 'a1|a3|start#2': { r: 501 } });
  ok(r && Object.keys(r).join() === 'a1|a2|end' && r['a1|a2|end'].r === 7 && r['a1|a2|end'].c.bb === 5 && !('zz' in r['a1|a2|end'].c) && !('bf' in r['a1|a2|end'].c), 'cleanReturns keeps good keys and numbers only', r);
  ok(JC.cleanReturns(null) === null && JC.cleanReturns([]) === null && JC.cleanReturns({ 'a1|a2|end': { r: NaN } }) === null, 'cleanReturns: nothing usable → null');
  const t = JC.cleanTurns([{ j: 'a1|a2|end', approach: 'before', turn: 'left', w: 3, taper: 20, storage: 30 }, { j: 'a1|a2|end', approach: 'before', turn: 'right' }, { j: 'x', approach: 'before', turn: 'left' }, { j: 'a1|a2|end', approach: 'sideways', turn: 'left' }, { j: 'a1|a2|end', approach: 'after', turn: 'right', w: -4, taper: 1e9 }], 'm');
  ok(t.length === 2 && t[0].w === 3 && t[1].approach === 'after' && t[1].w === 3.3 && t[1].taper === 30 && t[1].storage === 30, 'cleanTurns: one lane per approach, bad entries dropped, bad numbers take the defaults (3.3 / 30 / 30 m)', t);
  ok(JC.cleanTurns('x').length === 0 && JC.turnDefaults('ft').w === 11, 'cleanTurns(junk) = [], foot defaults 11 / 100 / 100');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A square T junction: the returns');
{
  const p = site(), g = p.graded(), a1 = item(p, 'a1'), a2 = item(p, 'a2'), J = a2.junctions;
  ok(!g.report.errors.length && !a1.problems.length && !a2.problems.length && g.surface, 'both corridors grade without a problem', [g.report.errors, a1.problems, a2.problems]);
  ok(J?.length === 1 && J[0].id === 'a1|a2|end' && J[0].radius === 9 && J[0].defaulted && J[0].corners.length === 2 && J[0].corners.every((k) => k.built && k.kind === 'right' && k.radius === 9), 'one junction, id a1|a2|end, radius 9 (the default), two square corners built', J);
  // The main road's edge of pavement is y = 3.5; the side road's edges are x = 96.5 and x = 103.5. The corner on the right (east):
  // C = (103.5, 3.5); tangent length = r / tan 45° = 9 → T1 = (103.5, 12.5) on the side road's edge, T2 = (112.5, 3.5) on the main road's.
  const k = cornerOf(p, 'bf');
  ok(near(k.C.x, 103.5) && near(k.C.y, 3.5) && near(k.T1.x, 103.5) && near(k.T1.y, 12.5, 1e-9) && near(k.T2.x, 112.5, 1e-9) && near(k.T2.y, 3.5) && near(k.tangent, 9, 1e-9), 'east corner: corner (103.5, 3.5), tangent points (103.5, 12.5) and (112.5, 3.5), tangent length 9', k);
  // the centre of the arc is r from both edges: (112.5, 12.5); every arc point is 9 from it
  ok(near(k.centre.x, 112.5, 1e-9) && near(k.centre.y, 12.5, 1e-9) && k.arc.every((q) => near(Math.hypot(q.x - 112.5, q.y - 12.5), 9, 1e-9)), 'the arc is a circle of radius 9 about (112.5, 12.5)');
  const w = cornerOf(p, 'bb');
  ok(near(w.C.x, 96.5) && near(w.T1.x, 96.5) && near(w.T1.y, 12.5, 1e-9) && near(w.T2.x, 87.5, 1e-9) && near(w.T2.y, 3.5), 'west corner: corner (96.5, 3.5), tangent points (96.5, 12.5) and (87.5, 3.5)');
  // area between the corner and the arc: r² (1/tan 45° − (π − π/2)/2) = 81 × (1 − π/4) = 17.3839
  ok(near(k.area, 81 * (1 - Math.PI / 4), 1e-9), 'the added pavement per corner: 81 (1 − π/4) = 17.384', k.area);
  const piece = JC.cornerPiece(k, JC.laneZ(a2, p.alignment(p.state.alignments[1])), JC.laneZ(a1, p.alignment(p.state.alignments[0])));
  // (the polygon stands 3 cm off each road's edge: 17.3839 less 2 × 9 × 0.03 = 0.54, give or take the arc's chords)
  ok(piece && near(polyArea(piece.region), 17.3839 - 2 * 9 * 0.03, 0.06), 'the corner polygon laid into the surface has that area less the 3 cm it stands off the roads\' edges (16.84)', piece && polyArea(piece.region));
  // THE ELEVATIONS. T2 is on the main road's edge of pavement: 12 − 3.5 × 0.02 = 11.93 there, whatever the side road does
  const z = zOf(p);
  ok(near(z(112.5, 3.5), 11.93, 1e-3) && near(z(87.5, 3.5), 11.93, 1e-3) && near(z(150, 3.5), 11.93, 1e-6), 'the surface at both main-road tangent points = the main road\'s edge of pavement (11.93)', [z(112.5, 3.5), z(87.5, 3.5)]);
  // T1 is on the side road's edge of pavement (its EOP_R line, x = 103.5): read off that line
  const zEop = lineZ(a2.lines.EOP_L.concat([]), 103.5, 12.5) ?? lineZ(a2.lines.EOP_R, 103.5, 12.5), eopSide = [a2.lines.EOP_L, a2.lines.EOP_R].map((l) => lineZ(l, 103.5, 12.5)).find((v) => v !== null);
  ok(eopSide !== null && near(z(103.5, 12.5), eopSide, 2e-3), 'the surface at the side-road tangent point = the side road\'s edge of pavement there', [z(103.5, 12.5), eopSide, zEop]);
  // along the arc the elevation goes from one to the other, eased 3u² − 2u³ by length (so half-way is the mean)
  const line = k.line, L = line.length, zA = line[0].z, zB = line[L - 1].z;
  let len = 0; const cum = [0]; for (let i = 1; i < k.arc.length; i++) { len += Math.hypot(k.arc[i].x - k.arc[i - 1].x, k.arc[i].y - k.arc[i - 1].y); cum.push(len); }
  const eased = line.every((q, i) => { const u = cum[i] / len; return near(q.z, zA + (zB - zA) * (u * u * (3 - 2 * u)), 1e-9); });
  ok(eased && near(zA, eopSide, 2e-3) && near(zB, 11.93, 2e-3), 'the arc\'s own elevations: side-road edge at one end, main-road edge at the other, eased between', [zA, zB]);
  ok(line.every((q) => near(z(q.x, q.y), q.z, 1e-6)), 'the arc is a breakline of the surface (the surface on every arc vertex is that vertex)');
  // the inside of the return is graded between: a point half-way between the corner and the arc lies between the edges' elevations
  const mid = { x: (k.C.x + k.arc[Math.floor(k.arc.length / 2)].x) / 2, y: (k.C.y + k.arc[Math.floor(k.arc.length / 2)].y) / 2 }, zm = z(mid.x, mid.y), lo = Math.min(...piece.poly.map((q) => q.z)), hi = Math.max(...piece.poly.map((q) => q.z));
  ok(inPoly(mid.x, mid.y, piece.region) && zm >= lo - 1e-6 && zm <= hi + 1e-6, 'inside the return the surface is a blend of its boundary (between its lowest and highest edge elevation)', [zm, lo, hi]);
  // CONTOURS, SECTIONS, VOLUMES FOLLOW THE ROUNDED CORNER. With radius 0 (a square corner) the point is outside the pavement.
  const q = site({ side: { returns: { 'a1|a2|end': { r: 0 } } } }), zq = zOf(q);
  ok(item(q, 'a2').junctions[0].corners.every((c) => c.radius === 0 && !c.built) && !item(q, 'a2').junctions[0].corners.some((c) => c.line), 'radius 0: no return is built, the corner stays square');
  const pt = { x: 106, y: 5.5 };   // inside the east return (between the corner and the arc): pavement now
  ok(inPoly(pt.x, pt.y, piece.region) && Math.abs(z(pt.x, pt.y) - zq(pt.x, pt.y)) > 0.02, 'a point inside the return grades differently from the square corner (' + z(pt.x, pt.y).toFixed(3) + ' against ' + zq(pt.x, pt.y).toFixed(3) + ')');
  // a section line across the return (surfaceSection = the cut a sections view makes): from the corner's outside to the arc's centre crosses the arc once
  const runs = surfaceSection(g.surface, { x: 103.5, y: 3.5 }, { x: 112.5, y: 12.5 }, 0, 1);
  ok(runs.length === 1 && runs[0].length >= 3 && runs[0].every((r) => Number.isFinite(r.z)), 'a section line through the return is one unbroken run of surface', runs.map((r) => r.length));
  // the arc crossing: the section's profile has a vertex where the line meets the arc (the breakline), at u = (1 − 1/√2 · …): corner→centre is 9√2 long, the arc is 9 from the centre → at 9√2 − 9 from the corner
  const uArc = (9 * Math.SQRT2 - 9) / (9 * Math.SQRT2);
  ok(runs[0].some((r) => near(r.o, uArc, 2e-3)), 'and it has a vertex where it crosses the arc (the curb line), at 0.2929 of the way', runs[0].map((r) => r.o.toFixed(4)));
  const v1 = p.volumes(2), v0 = q.volumes(2);
  ok(v1 && v0 && Math.abs((v1.cut + v1.fill) - (v0.cut + v0.fill)) > 0.5, 'the volumes change with the corner (cut + fill ' + (v0 && (v0.cut + v0.fill).toFixed(1)) + ' → ' + (v1 && (v1.cut + v1.fill).toFixed(1)) + ' m³)');
  // owned by the side road's row: the regions hold the two corner outlines
  ok(g.regions.filter(Boolean).length === g.items.length + 2, 'the two corner outlines are regions of the side road (volumes, sections count them)');
}

// ---------------------------------------------------------------------------------------------------------------------
section('Corner radii: the default, per junction, per corner, too long');
{
  // a plan intersection (geo.junctions) with radius 6 at the junction: the default follows it
  const p = site();
  p.change('plan', (s) => { (s.geo ||= {}).junctions = [{ id: 'g1', name: 'J', centre: { x: 100, y: 0 }, legs: [], radius: 6 }]; });
  let j = item(p, 'a2').junctions[0];
  ok(j.radius === 6 && j.defaulted && j.corners.every((k) => near(k.radius, 6) && near(k.tangent, 6, 1e-9)), 'a plan intersection at the junction (radius 6): the returns default to it');
  p.change('r', (s) => { s.alignments[1].corridor.returns = { 'a1|a2|end': { r: 4 } }; });
  j = item(p, 'a2').junctions[0];
  ok(j.radius === 4 && !j.defaulted && j.corners.every((k) => near(k.tangent, 4, 1e-9)), 'the junction\'s own radius (4) replaces it on every corner');
  p.change('c', (s) => { s.alignments[1].corridor.returns = { 'a1|a2|end': { r: 4, c: { bb: 12 } } }; });
  j = item(p, 'a2').junctions[0];
  ok(near(j.corners.find((k) => k.key === 'bb').tangent, 12, 1e-9) && near(j.corners.find((k) => k.key === 'bf').tangent, 4, 1e-9), 'one corner on its own (west 12) and the other still the junction\'s (east 4)');
  const g = p.graded(), kw = j.corners.find((k) => k.key === 'bb'), z = g.surface.elevationAt(kw.T2.x, kw.T2.y);
  ok(near(z, 11.93, 1e-3), 'the west return\'s tangent point on the main road is still at the edge of pavement elevation (11.93)', z);
  // a radius longer than the road: shortened, said so
  p.change('long', (s) => { s.alignments[1].corridor.returns = { 'a1|a2|end': { r: 400 } }; });
  j = item(p, 'a2').junctions[0];
  ok(j.problems.some((q) => q.code === 'radius.long') && j.corners.every((k) => k.clamped && k.radius < 400 && k.radius > 1) && p.graded().surface, 'a radius of 400 is shortened to fit the road and reported (radius.long); the surface still builds', j.corners.map((k) => k.radius));
  // saved and opened again
  p.change('r2', (s) => { s.alignments[1].corridor.returns = { 'a1|a2|end': { r: 5, c: { bf: 8 } } }; });
  const back = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project, jb = item(back, 'a2').junctions[0];
  ok(back.state.alignments[1].corridor.returns['a1|a2|end'].r === 5 && back.state.alignments[1].corridor.returns['a1|a2|end'].c.bf === 8 && near(jb.corners.find((k) => k.key === 'bf').tangent, 8, 1e-9) && near(jb.corners.find((k) => k.key === 'bb').tangent, 5, 1e-9), 'saved and opened again: the radii are kept and graded the same');
  p.undo();
  ok(item(p, 'a2').junctions[0].radius === 400, 'one undo step takes the last radius change back');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A skewed T junction at 60°');
{
  const p = site({ angle: 60 }), g = p.graded(), a2 = item(p, 'a2'), J = a2.junctions[0];
  ok(!g.report.errors.length && !a2.problems.length && g.surface && J && Math.abs(deg(J.angle) - 60) < 1e-6, 'grades without a problem; the junction angle is 60°', [g.report.errors, a2.problems]);
  const acute = J.corners.find((k) => k.kind === 'acute'), obtuse = J.corners.find((k) => k.kind === 'obtuse');
  ok(acute && obtuse && near(deg(acute.interior), 60, 1e-6) && near(deg(obtuse.interior), 120, 1e-6), 'one acute (60°) and one obtuse (120°) corner', J.corners.map((k) => k.kind));
  // tangent length r / tan(ψ/2): acute 9 / tan 30° = 15.588, obtuse 9 / tan 60° = 5.196
  ok(near(acute.tangent, 9 / Math.tan(Math.PI / 6), 1e-9) && near(obtuse.tangent, 9 / Math.tan(Math.PI / 3), 1e-9), 'the acute return is longer (tangent 15.588) than the obtuse one (5.196)', [acute.tangent, obtuse.tangent]);
  ok(near(Math.hypot(acute.T1.x - acute.C.x, acute.T1.y - acute.C.y), acute.tangent, 1e-9) && near(acute.T2.y, 3.5, 1e-9) && near(obtuse.T2.y, 3.5, 1e-9), 'both main-road tangent points are on the main road\'s edge of pavement (y = 3.5)');
  // areas: r² (1/tan(ψ/2) − (π − ψ)/2): acute 81 (1.7321 − 1.0472) = 55.48, obtuse 81 (0.57735 − 0.5236) = 4.354
  ok(near(acute.area, 81 * (1 / Math.tan(Math.PI / 6) - (Math.PI - Math.PI / 3) / 2), 1e-9) && near(obtuse.area, 81 * (1 / Math.tan(Math.PI / 3) - (Math.PI - (2 * Math.PI) / 3) / 2), 1e-9), 'the added areas: acute 55.48, obtuse 4.354');
  // NO GAP, NO OVERLAP. The pavement of the junction (main strip + the side road's strip beyond the main road's edge + the two
  // returns) must equal what intersection.js draws for the same legs, and the two return polygons must not touch each other.
  const L = 60, Lm = 60, hw = 3.5, th = Math.PI / 3;
  const ix = IX.intersection({ centre: { x: 100, y: 0 }, legs: [{ bearing: 0, halfWidth: hw, length: L }, { bearing: Math.PI, halfWidth: hw, length: L }, { bearing: th, halfWidth: hw, length: Lm }], radius: 9 });
  const strips = 2 * L * 2 * hw + 2 * hw * (Lm - hw / Math.sin(th));
  ok(near(ix.area, strips + acute.area + obtuse.area, 0.15), 'main strip + side strip + the two returns = the plan intersection\'s pavement area (' + ix.area.toFixed(3) + ')', [ix.area, strips + acute.area + obtuse.area]);
  const a2m = p.alignment(p.state.alignments[1]), a1m = p.alignment(p.state.alignments[0]), zN = JC.laneZ(a2, a2m), zM = JC.laneZ(item(p, 'a1'), a1m);
  const pcA = JC.cornerPiece(acute, zN, zM), pcO = JC.cornerPiece(obtuse, zN, zM);
  let both = 0, inA = 0, inO = 0;
  for (let x = 80; x <= 125; x += 0.1) for (let y = 3; y <= 22; y += 0.1) { const a = inPoly(x, y, pcA.region), o = inPoly(x, y, pcO.region); if (a && o) both++; if (a) inA++; if (o) inO++; }
  ok(both === 0 && near(inA * 0.01, acute.area - 0.03 * 2 * acute.tangent, 0.4) && near(inO * 0.01, obtuse.area - 0.03 * 2 * obtuse.tangent, 0.15), 'the two return polygons do not overlap, and each has its area (counted by grid: acute ' + (inA * 0.01).toFixed(2) + ', obtuse ' + (inO * 0.01).toFixed(2) + ')', [both, inA * 0.01, inO * 0.01]);
  // each return polygon stands only 3 cm off the road's edge: no gap between the pavement and the return (distance from C to the road edges)
  const gapOf = (pc, k) => Math.min(...pc.region.map((q) => Math.abs(q.y - 3.5))) ;
  ok(gapOf(pcA, acute) < 0.031 && gapOf(pcO, obtuse) < 0.031, 'along the main road the returns start within 3 cm of its edge of pavement');
  // ELEVATIONS CONTINUOUS ACROSS THE SEAM: along the main road's edge (y = 3.5) from the corner to the tangent point, the surface on
  // the road's side (y = 3.5) and just inside the return (y = 3.6) differ by no more than the lane slope over 0.1 m (0.002) plus a hair
  const z = zOf(p);
  let worst = 0, n = 0;
  for (const k of [acute, obtuse]) for (let i = 0; i <= 20; i++) { const x = k.C.x + ((k.T2.x - k.C.x) * i) / 20; worst = Math.max(worst, Math.abs(z(x, 3.6) - z(x, 3.5))); n++; }
  ok(worst < 0.01, 'across the main road\'s edge the surface is continuous into both returns (largest step over 0.1 m: ' + worst.toFixed(4) + ' m, 42 points)', worst);
  // across the side road's edge, into the acute return: the side road's edge line and the surface 0.1 m outside it
  let w2 = 0;
  const eopL = [a2.lines.EOP_L, a2.lines.EOP_R];
  for (const k of [acute, obtuse]) for (let i = 1; i <= 10; i++) {
    const x = k.C.x + ((k.T1.x - k.C.x) * i) / 10, y = k.C.y + ((k.T1.y - k.C.y) * i) / 10, e = eopL.map((l) => lineZ(l, x, y)).find((v) => v !== null);
    if (e === null || e === undefined) continue;
    const nx = (k.T1.y - k.C.y), ny = -(k.T1.x - k.C.x), nl = Math.hypot(nx, ny), s = (k === acute ? 1 : 1) * Math.sign((k.centre.x - x) * nx + (k.centre.y - y) * ny);
    w2 = Math.max(w2, Math.abs(z(x + (s * nx / nl) * 0.1, y + (s * ny / nl) * 0.1) - e));
  }
  ok(w2 < 0.05, 'and across the side road\'s edge into each return the surface follows the road\'s edge elevation (largest difference 0.1 m out: ' + w2.toFixed(4) + ' m)', w2);
  // no gaps in the surface over the whole junction area
  let holes = 0;
  for (let x = 75; x <= 130; x += 1) for (let y = -8; y <= 30; y += 1) if (z(x, y) === null) holes++;
  ok(holes === 0, 'no gaps: the surface has a value at every point of the junction area (56 × 39 points)', holes);
  // the arcs at 60°: tangent points on both roads' edges are on the surface at the roads' edge elevations
  ok(near(z(acute.T2.x, acute.T2.y), 11.93, 2e-3) && near(z(obtuse.T2.x, obtuse.T2.y), 11.93, 2e-3), 'both main-road tangent points are at 11.93');
}

// ---------------------------------------------------------------------------------------------------------------------
section('Two roads that cross at 60°');
{
  const p = site({ angle: 60, cross: true }), g = p.graded(), a2 = item(p, 'a2'), J = a2.junctions?.[0];
  ok(!g.report.errors.length && !a2.problems.length && J && J.end === null && J.corners.length === 4, 'a crossing grades and has four corners', [g.report.errors, a2.problems, J && J.corners.length]);
  ok(J.corners.filter((k) => k.kind === 'acute').length === 2 && J.corners.filter((k) => k.kind === 'obtuse').length === 2 && J.corners.map((k) => k.key).sort().join() === 'bb,bf,fb,ff', 'two acute and two obtuse corners (keys bb bf fb ff)');
  // the four returns are 9: acute tangents 15.588, obtuse 5.196, both pairs equal
  ok(J.corners.filter((k) => k.kind === 'acute').every((k) => near(k.tangent, 15.588457, 1e-5)) && J.corners.filter((k) => k.kind === 'obtuse').every((k) => near(k.tangent, 5.196152, 1e-5)), 'acute tangents 15.588, obtuse 5.196, at all four corners');
  // pavement area: the main strip (length 2L) + the cross strip outside the main's strip on both sides + four returns = the plan intersection
  const L = 60, hw = 3.5, th = Math.PI / 3, Lm = 80;
  const ix = IX.intersection({ centre: { x: 100, y: 0 }, legs: [{ bearing: 0, halfWidth: hw, length: L }, { bearing: Math.PI, halfWidth: hw, length: L }, { bearing: th, halfWidth: hw, length: Lm }, { bearing: th + Math.PI, halfWidth: hw, length: Lm }], radius: 9 });
  const strips = 2 * L * 2 * hw + 2 * (2 * hw * (Lm - hw / Math.sin(th)));
  ok(near(ix.area, strips + J.corners.reduce((s, k) => s + k.area, 0), 0.2), 'main strip + both side strips + the four returns = the plan intersection\'s pavement area (' + ix.area.toFixed(3) + ')', [ix.area, strips + J.corners.reduce((s, k) => s + k.area, 0)]);
  const a2m = p.alignment(p.state.alignments[1]), a1m = p.alignment(p.state.alignments[0]), zN = JC.laneZ(a2, a2m), zM = JC.laneZ(item(p, 'a1'), a1m);
  const pcs = J.corners.map((k) => JC.cornerPiece(k, zN, zM));
  let both = 0;
  for (let x = 60; x <= 145; x += 0.2) for (let y = -25; y <= 25; y += 0.2) if (pcs.filter((pc) => inPoly(x, y, pc.region)).length > 1) both++;
  ok(pcs.every(Boolean) && both === 0, 'the four return polygons overlap nowhere');
  const z = zOf(p);
  ok(J.corners.every((k) => near(z(k.T2.x, k.T2.y), 11.93, 2e-3)), 'at all four main-road tangent points the surface is the main road\'s edge of pavement (11.93)');
  // the cross road lies on the through road across it: the crown of the cross road in the middle is the main crown (SU.1977), the return keeps it joined
  let holes = 0, big = 0;
  // (the roads are at 11.9 to 12.5 where they are; within 4 of either centreline nothing is further from that than a metre)
  const dMain = (x, y) => Math.abs(y), dCross = (x, y) => Math.abs((x - 100) * Math.sin(Math.PI / 3) - y * Math.cos(Math.PI / 3));
  for (let x = 70; x <= 135; x += 1) for (let y = -22; y <= 22; y += 1) { const v = z(x, y); if (v === null) holes++; else if ((dMain(x, y) < 3.4 || dCross(x, y) < 3.4) && (v > 12.5 || v < 11.7)) big++; }
  ok(holes === 0 && big === 0, 'no gaps, and on the pavement of either road nothing outside 11.7 to 12.5 (66 × 45 points)', [holes, big]);
}

// ---------------------------------------------------------------------------------------------------------------------
section('A junction under the minimum angle');
{
  const p = site({ angle: 40 }), g = p.graded(), a2 = item(p, 'a2'), J = a2.junctions?.[0];
  ok(!g.report.errors.length && g.surface && a2.ties?.some((t) => t.kind === 'road'), 'at 40° the road still joins the main road (SU.1977) and the surface builds', [g.report.errors, a2.ties]);
  ok(J && J.problems.length === 1 && J.problems[0].code === 'angle' && J.corners.length === 0 && near(deg(J.problems[0].angle), 40, 1e-6) && !a2.cornerFill, 'but no returns are built and the angle is reported (code angle, 40°)', J);
  ok(item(site({ angle: 45 }), 'a2').junctions[0].corners.length === 2, 'at exactly 45° the returns are built');
  ok(!(item(site({ angle: 90 }), 'a1').junctions), 'the through road has no junction list of its own (the side road carries it)');
}

// ---------------------------------------------------------------------------------------------------------------------
section('Turn lanes');
{
  // A left-turn lane on the main road for traffic coming from the west (approach 'before', toward higher stations), turning left
  // = onto the main road's LEFT side (y > 0, the side the side road is on). Mouth: the side road's pavement is 3.5 wide, so it
  // starts at main station 100 − 3.5 = 96.5. Storage 30: full width from 66.5 to 96.5; taper 20: from 46.5 to 66.5; the lane
  // is 3 wide. Across the mouth it falls back to nothing at 103.5, under the side road's pavement.
  const TURN = { j: 'a1|a2|end', approach: 'before', turn: 'left', w: 3, taper: 20, storage: 30 };
  const p = site({ main: { turns: [TURN] } }), a1 = item(p, 'a1'), g = p.graded();
  ok(!g.report.errors.length && !a1.problems.length && g.surface, 'a main road with a turn lane grades without a problem', [g.report.errors, a1.problems]);
  const w = JC.turnWidenings(p.state.alignments[0].corridor, p.junctions().roads, 'a1', { units: 'm' })[0];
  ok(w && w.side === 'L' && w.approach === 'before' && near(w.mouth, 96.5, 1e-6) && near(w.from, 46.5, 1e-6) && near(w.to, 103.5, 1e-6) && w.knots.length === 4, 'the lane is on the main road\'s left, ends at the mouth (96.5), starts 50 back (46.5): knots', w);
  const off = (sta) => { const s = secAt(a1, sta); return s ? Math.hypot(s.L[1].x - s.L[0].x, s.L[1].y - s.L[0].y) : null; };
  // the edge of pavement: 3.5 before the taper, 3.5 + 3 × (s − 46.5) / 20 on the taper, 6.5 on the storage, back to 3.5 at 103.5
  ok(near(off(40), 3.5) && near(off(46.5), 3.5) && near(off(55), 3.5 + (3 * 8.5) / 20, 1e-9) && near(off(66.5), 6.5) && near(off(80), 6.5) && near(off(96.5), 6.5) && near(off(103.5), 3.5), 'edge of pavement offset: 3.5 at 46.5, 4.775 on the taper at 55, 6.5 over the storage (66.5 to 96.5), 3.5 at 103.5');
  ok(near(off(60), 3.5 + (3 * (60 - 46.5)) / 20, 1e-9) && near(off(150), 3.5), 'on the taper at 60: 3.5 + 3 × 13.5 / 20 = 5.525; far on: 3.5', [off(60), off(150)]);
  // the right side of the main road is untouched
  const sR = secAt(a1, 80);
  ok(near(Math.hypot(sR.R[1].x - sR.R[0].x, sR.R[1].y - sR.R[0].y), 3.5) && !sR.widen?.R && near(sR.widen.L, 3, 1e-9), 'the main road\'s right side is untouched; sec.widen = { L: 3 } on the storage');
  // graded with the road's cross slope: edge of pavement 12 − 6.5 × 0.02 = 11.87, the shoulder edge 1 further out at 4%: 11.83
  const s80 = secAt(a1, 80);
  ok(near(s80.L[1].z, 11.87, 1e-9) && near(s80.L[2].z, 11.83, 1e-9) && near(Math.hypot(s80.L[2].x - s80.L[1].x, s80.L[2].y - s80.L[1].y), 1, 1e-9), 'the extra lane is at the lane slope: edge of pavement 11.87 (6.5 out at 2%), shoulder edge 11.83 (1 further, 4%)', [s80.L[1].z, s80.L[2].z]);
  const z = zOf(p);
  ok(near(z(80, 5), 12 - 5 * 0.02, 1e-6) && near(z(80, 6.5), 11.87, 1e-6), 'the surface across the lane: 11.90 at 5 out, 11.87 at the new edge');
  ok(a1.widen?.length === 1 && a1.widen[0].side === 'L' && near(a1.widen[0].w, 3) && near(a1.widen[0].from, 46.5, 1e-6), 'the corridor reports it (info.widen)', a1.widen);
  // the corner return starts from the widened edge: the west corner (between the side road and the main road toward the west)
  // sits on y = 3.5 + 3 = 6.5; the east one (traffic from the east has no lane) stays on y = 3.5
  const kw = cornerOf(p, 'bb'), ke = cornerOf(p, 'bf');
  ok(near(kw.C.y, 6.5, 1e-9) && near(kw.T2.y, 6.5, 1e-9) && near(ke.C.y, 3.5, 1e-9), 'the west return starts from the widened edge (y = 6.5), the east one from the normal edge (y = 3.5)', [kw.C, ke.C]);
  ok(near(z(kw.T2.x, kw.T2.y), 12 - 6.5 * 0.02, 2e-3), 'and its main-road tangent point is at the widened edge\'s elevation (11.87)', z(kw.T2.x, kw.T2.y));
  // a right-turn lane for the same approach goes on the other side (R) and does not move the corners
  const q = site({ main: { turns: [{ ...TURN, turn: 'right' }] } }), sq = secAt(item(q, 'a1'), 80);
  ok(sq.widen?.R === 3 && !sq.widen?.L && near(cornerOf(q, 'bb').C.y, 3.5, 1e-9), 'a right-turn lane for traffic from the west is on the main road\'s right (R); the corners stay put');
  // the other approach (from the east, 'after'): the left-turn lane is on the R side for traffic travelling toward lower stations... the side the side road is NOT on
  const r = JC.turnWidenings({ turns: [{ ...TURN, approach: 'after', turn: 'right' }] }, p.junctions().roads, 'a1', { units: 'm' })[0];
  ok(r && r.side === 'L' && near(r.mouth, 103.5, 1e-6) && near(r.from, 96.5, 1e-6) && near(r.to, 103.5 + 50, 1e-6), 'approach from the east, right turn: the main road\'s L side (the side road\'s side), mouth 103.5, running 50 on to 153.5', r);
  // a lane longer than the road before the junction is cut off and said so
  const sh = JC.turnWidenings({ turns: [{ ...TURN, storage: 90, taper: 30 }] }, p.junctions().roads, 'a1', { units: 'm', from: 0, to: 200 })[0];
  ok(sh.problems.some((x) => x.code === 'turn.short') && near(sh.problems[0].need, 120, 1e-9), 'a lane that would start before the road does is flagged (turn.short, 120 long)', sh.problems);
  // a turn lane on the SIDE road (approach 'before', turning left: the road heads south, its left is east = the alignment's L side)
  const m = site({ side: { turns: [{ j: 'a1|a2|end', approach: 'before', turn: 'left', w: 3, taper: 20, storage: 30 }] } }), a2 = item(m, 'a2');
  const offM = (sta) => { const s = secAt(a2, sta); return s ? Math.hypot(s.L[1].x - s.L[0].x, s.L[1].y - s.L[0].y) : null; };
  // the side road's mouth at the main road's edge: station 80 − 3.5 = 76.5; full 46.5 to 76.5; taper 26.5 to 46.5
  ok(near(offM(20), 3.5) && near(offM(26.5), 3.5) && near(offM(30), 3.5 + (3 * 3.5) / 20, 1e-9) && near(offM(40), 3.5 + (3 * 13.5) / 20, 1e-9) && near(offM(46.5), 6.5) && near(offM(70), 6.5), 'a turn lane on the side road: 3.5 → 6.5 over its taper (26.5 to 46.5), 6.5 to the main road\'s edge', [offM(20), offM(30), offM(46.5), offM(70)]);
  const sx = secAt(a2, 40);
  ok(sx.L[1].x > 100 && near(sx.L[1].x, 100 + 3.5 + 3 * (40 - 26.5) / 20, 1e-9) && near(sx.R[1].x, 96.5, 1e-9), 'on the east (left, southbound) side only', [sx.L[1].x, sx.R[1].x]);
  ok(near(cornerOf(m, 'bf').C.x, 106.5, 1e-9) && near(cornerOf(m, 'bb').C.x, 96.5, 1e-9), 'the side road\'s east return starts from its widened edge (x = 106.5); the west one does not', [cornerOf(m, 'bf').C, cornerOf(m, 'bb').C]);
  // saved and opened again, and untrusted file content
  const back = Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(back.state.alignments[0].corridor.turns?.length === 1 && back.state.alignments[0].corridor.turns[0].w === 3 && near(secAt(item(back, 'a1'), 80).L[1].y, 6.5) && item(back, 'a1').widen?.length === 1, 'saved and opened again: the turn lane is kept and graded the same');
  const junk = JSON.parse(JSON.stringify(p.toJSON())); junk.alignments[0].corridor.turns = [{ j: 'a1|a2|end', approach: 'before', turn: 'left', w: 'wide' }, 'x', null]; junk.alignments[0].corridor.returns = 7;
  const jp = Project.fromJSON(junk).project;
  ok(jp.state.alignments[0].corridor.turns?.length === 1 && jp.state.alignments[0].corridor.turns[0].w === 3.3 && !jp.state.alignments[0].corridor.returns, 'untrusted turn lanes and returns in a file are cleaned (a bad width takes the default)');
  p.change('off', (s) => { delete s.alignments[0].corridor.turns; });
  ok(!item(p, 'a1').widen && near(secAt(item(p, 'a1'), 80).L[1].y, 3.5), 'taking the turn lane away puts the road back to its own width');
}

// ---------------------------------------------------------------------------------------------------------------------
section('Nothing else changed');
{
  // a corridor with join off takes no part: no junction list, no returns
  const p = site({ side: { join: false } });
  ok(!item(p, 'a2').junctions && !item(p, 'a2').cornerFill && p.graded().surface, 'join off: no returns, no list');
  // two roads that do not meet: nothing
  const q = new Project();
  ok(q.graded().items.length === 0, 'an empty project grades nothing');
  // junction ids
  const ids = J.findJunctions([{ key: 'm', alId: 'm', al: buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 200, y: 0, r: 0 }], start: 0 }), from: 0, to: 200, w: J.nominalWidths({ lane: 3.5, shoulder: 1 }, 'm') }, { key: 's', alId: 's', al: buildAlignment({ pis: [{ x: 100, y: 80, r: 0 }, { x: 100, y: 0, r: 0 }], start: 0 }), from: 0, to: 80, w: J.nominalWidths({ lane: 3.5, shoulder: 1 }, 'm') }], { units: 'm' });
  ok(ids[0].id === 'm|s|end' && near(ids[0].cl.staMajor, 100, 1e-9) && near(ids[0].cl.staMinor, 80, 1e-9) && near(ids[0].mouth.major.before, 96.5, 1e-9) && near(ids[0].mouth.minor.before, 76.5, 1e-9) && ids[0].mouth.minor.after === null, 'findJunctions: an id, where the centrelines cross (main 100, side 80) and the mouths (main 96.5, side 76.5)', ids[0]);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

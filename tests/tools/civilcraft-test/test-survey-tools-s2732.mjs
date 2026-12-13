#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: light
// time-limit: 60
/**
 * test-survey-tools-s2732.mjs — s-2732 (a land surveyor): survey-tools.js, DOM-free, with measure-tools.js's bearing labels. Inverse of known points,
 * azimuth and bearing in every quadrant (and back through parcels.js parseBearing), the label text and placement, best-fit lines and arcs on noisy
 * synthetic points with known answers, a point left out, and a bearing label tied to a line that moves.
 *
 *   node tools/civilcraft-test/test-survey-tools-s2732.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/civilcraft/dev');
const use = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await use('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const S = await use('survey-tools.js');
const M = await use('measure-tools.js');
const { parseBearing } = await use('parcels.js');
const { buildAlignment } = await use('alignment.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const nr = (a, b, e) => Number.isFinite(a) && Math.abs(a - b) <= e;
const near = (a, b, e, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= e, `${m} (${a} vs ${b}, ±${e})`);
const DEG = Math.PI / 180;
// the maths direction of an azimuth (degrees from north, clockwise)
const dirOfAz = (az) => (90 - az) * DEG;
const TAU = 2 * Math.PI, angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };   // the difference of two directions, not fooled by a full turn
let seed = 12345;   // a small repeatable generator: the noise is the same on every run
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const gauss = () => { const u = Math.max(1e-12, rnd()), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// ---------------------------------------------------------------- azimuth and bearing
const quad = [[45, 'N 45°00\'00" E', 'Az 45°00\'00"'], [135, 'S 45°00\'00" E', 'Az 135°00\'00"'], [225, 'S 45°00\'00" W', 'Az 225°00\'00"'], [315, 'N 45°00\'00" W', 'Az 315°00\'00"'],
  [0, 'N 0°00\'00" E', 'Az 0°00\'00"'], [90, 'N 90°00\'00" E', 'Az 90°00\'00"'], [180, 'S 0°00\'00" E', 'Az 180°00\'00"'], [270, 'S 90°00\'00" W', 'Az 270°00\'00"']];
for (const [az, b, a] of quad) {
  near(S.azimuthOf(dirOfAz(az)), az, 1e-9, 'azimuthOf ' + az);
  ok(S.directionText(dirOfAz(az), { mode: 'bearing' }) === b, 'bearing text az ' + az + ': ' + S.directionText(dirOfAz(az), { mode: 'bearing' }));
  ok(S.directionText(dirOfAz(az), { mode: 'azimuth' }) === a, 'azimuth text az ' + az + ': ' + S.directionText(dirOfAz(az), { mode: 'azimuth' }));
}
{
  const dir = dirOfAz(45 + 30 / 60 + 15 / 3600);
  ok(S.directionText(dir, { mode: 'bearing' }) === 'N 45°30\'15" E', 'N 45°30\'15" E from its direction');
  near(angDiff(parseBearing('N 45°30\'15" E'), dir), 0, 1e-12, 'parseBearing reads the same direction back');
  for (const az of [12.3456, 101.5, 199.9, 301.25, 359.5]) {
    const d = dirOfAz(az);
    near(angDiff(parseBearing(S.directionText(d, { mode: 'bearing' })), d), 0, 1 / 3600 * DEG, 'bearing round trip az ' + az);
    near(angDiff(parseBearing(S.directionText(d, { mode: 'azimuth' })), d), 0, 1 / 3600 * DEG, 'azimuth round trip az ' + az);
  }
  ok(S.directionText(dirOfAz(359.99999), { mode: 'azimuth' }) === 'Az 0°00\'00"', 'an azimuth that rounds to 360° reads 0°00\'00"', S.directionText(dirOfAz(359.99999), { mode: 'azimuth' }));
  ok(S.directionText(dirOfAz(135.5), { mode: 'azimuth', fmt: 'deg', dec: 3 }) === 'Az 135.500°', 'decimal degrees format');
  ok(S.directionText(dirOfAz(90), { mode: 'azimuth', fmt: 'gon', dec: 2 }) === 'Az 100.00 gon', 'gon format');
  ok(S.directionText(dirOfAz(135), { mode: 'bearing', fmt: 'deg', dec: 2 }) === 'S 45.00° E', 'decimal degrees bearing');
  ok(S.angleFormat('gon') === 'gon' && S.angleFormat('dms') === 'dms' && S.angleFormat(null) === 'dms' && S.angleFormat('rad') === 'rad', 'angleFormat reads the starred angle unit');
}

// ---------------------------------------------------------------- inverse
{
  const r = S.inverse({ x: 1000, y: 2000, z: 100 }, { x: 1030, y: 2040, z: 98 });
  near(r.h, 50, 1e-12, 'inverse: horizontal 30-40-50'); near(r.dE, 30, 1e-12, 'inverse: dE'); near(r.dN, 40, 1e-12, 'inverse: dN');
  near(r.dz, -2, 1e-12, 'inverse: dz'); near(r.slope, Math.hypot(50, 2), 1e-12, 'inverse: slope distance'); near(r.grade, -4, 1e-12, 'inverse: grade -4 %');
  near(r.az, Math.atan2(30, 40) / DEG, 1e-9, 'inverse: azimuth atan2(dE, dN)');
  ok(S.directionText(r.dir) === 'N 36°52\'12" E', 'inverse: bearing N 36°52\'12" E', S.directionText(r.dir));
  const rows = S.inverseLines(r, { units: 'ft', dec: 2 });
  ok(rows.includes('Horizontal distance\t50.00 ft') && rows.includes('Elevation difference\t-2.00 ft') && rows.includes('Grade\t-4.00%') && rows.some((l) => l.startsWith('Bearing\tN 36°52')) && rows.some((l) => l.startsWith('Azimuth\tAz 36°52')), 'inverse rows (the copy text)', rows);
  const west = S.inverse({ x: 0, y: 0 }, { x: -10, y: 0 });
  near(west.az, 270, 1e-9, 'due west is azimuth 270'); ok(west.dz === null && west.grade === null && west.slope === null, 'no elevations: only the horizontal values');
  ok(S.directionText(west.dir) === 'S 90°00\'00" W' || S.directionText(west.dir) === 'N 90°00\'00" W', 'due west bearing is 90° west: ' + S.directionText(west.dir));
  const level = S.inverse({ x: 0, y: 0, z: 5 }, { x: 10, y: 10, z: 5 });
  ok(level.grade === 0 && level.ratio === Infinity && level.dz === 0, 'level leg: grade 0, ratio flat');
  ok(S.inverse({ x: 0, y: 0 }, { x: NaN, y: 1 }) === null, 'a bad point: null');
  const same = S.inverse({ x: 1, y: 1 }, { x: 1, y: 1 });
  ok(same.h === 0 && same.grade === null, 'the same place: zero length, no grade');
  // chain: legs add up
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const legs = pts.slice(1).map((p, i) => S.inverse(pts[i], p));
  ok(legs.map((g) => Math.round(g.az)).join() === '90,0,270' && legs.reduce((m, g) => m + g.h, 0) === 300, 'a chain of three legs: azimuths 90, 0, 270; 300 long');
}

// ---------------------------------------------------------------- label text and place
{
  const a = { x: 1000, y: 2000 }, b = { x: 1030, y: 2040 };
  ok(S.lineLabelText(a, b, { mode: 'bearing', dist: true, units: 'ft' }) === 'N 36°52\'12" E  50.00\'', 'label text with distance', S.lineLabelText(a, b, { units: 'ft' }));
  ok(S.lineLabelText(a, b, { mode: 'bearing', dist: false }) === 'N 36°52\'12" E', 'label text without distance');
  ok(S.lineLabelText(a, b, { mode: 'azimuth', dist: true, units: 'm', dec: 3 }) === 'Az 36°52\'12"  50.000 m', 'azimuth label in metres: ' + S.lineLabelText(a, b, { mode: 'azimuth', units: 'm', dec: 3 }));
  ok(S.lineLabelText(b, a, { dist: false }) === 'S 36°52\'12" W', 'the other way round: S 36°52\'12" W', S.lineLabelText(b, a, { dist: false }));
  const e = S.linePlacement({ x: 0, y: 0 }, { x: 10, y: 0 }, 1), w = S.linePlacement({ x: 10, y: 0 }, { x: 0, y: 0 }, 1);
  near(e.rot, 0, 1e-12, 'a line to the east: text not turned'); near(e.y, 1, 1e-12, 'its label sits above it');
  near(angDiff(w.rot, 0), 0, 1e-12, 'the same line the other way is still read from the left (a half turn is a full turn, so upright)'); near(w.y, 1, 1e-9, 'and still above it');
  const v = S.linePlacement({ x: 0, y: 0 }, { x: 0, y: 10 }, 1);
  near(v.rot, Math.PI / 2, 1e-12, 'a line to the north: text reads upward'); near(v.x, -1, 1e-9, 'its label sits to its left');
}

// ---------------------------------------------------------------- best fit: a line
{
  // 40 points along azimuth 60° through (5000, 3000), 100 long, noise 0.01 square to the line
  const az = 60, dir = dirOfAz(az), ux = Math.cos(dir), uy = Math.sin(dir), c = { x: 5000, y: 3000 };
  const pts = [];
  for (let k = 0; k < 40; k++) { const s = -50 + (100 * k) / 39, n = 0.01 * gauss(); pts.push({ x: c.x + ux * s - uy * n, y: c.y + uy * s + ux * n, z: 100 + 0.02 * s }); }
  const f = S.fitLine(pts);
  ok(f.ok && f.n === 40, 'fitLine runs');
  near(S.azimuthOf(f.dir), az, 0.02, 'fitted azimuth');
  near(f.length, 100, 0.05, 'fitted length');
  // the centroid is on the true line
  near(-(f.c.x - c.x) * uy + (f.c.y - c.y) * ux, 0, 0.01, 'the fit passes through the true line');
  ok(f.rms < 0.02 && f.max < 0.04, 'residuals are the noise: rms ' + f.rms.toFixed(4) + ', max ' + f.max.toFixed(4));
  near(f.a.z, 100 + 0.02 * -50, 0.01, 'start elevation by fit'); near(f.b.z, 100 + 0.02 * 50, 0.01, 'end elevation by fit');
  ok(f.residuals.length === 40 && f.residuals.every((r, i) => r.i === i), 'one residual per point, in order');
  // the same points reversed: the line runs the other way
  const g = S.fitLine([...pts].reverse());
  near(Math.abs(S.azimuthOf(g.dir) - S.azimuthOf(f.dir)), 180, 0.02, 'in the other order the line runs the other way');
  // a vertical line (a fit of y on x cannot do this)
  const vert = [0, 1, 2, 3, 4, 5].map((k) => ({ x: 100 + (k % 2 ? 0.003 : -0.003), y: 200 + k * 10 }));
  const fv = S.fitLine(vert);
  near(S.azimuthOf(fv.dir), 0, 0.05, 'a line due north fits (orthogonal fit has no steep-line trouble)'); ok(fv.max < 0.004 && fv.max > 0.002, 'its largest offset is the 0.003 noise: ' + fv.max);
  // exact points: zero residual
  const ex = S.fitLine([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 6, y: 8 }, { x: 9, y: 12 }]);
  ok(ex.max < 1e-12 && ex.rms < 1e-12, 'points on a line: no residual'); near(ex.length, 15, 1e-12, 'length of the extent 15');
  // an outlier: the worst point is named, dropping it refits close to the truth
  const bad = pts.map((p) => ({ ...p })); bad[17] = { x: bad[17].x - uy * 0.9, y: bad[17].y + ux * 0.9 };
  const fb = S.fitLine(bad);
  ok(fb.worst === 17, 'the outlier (point 17) is the worst', fb.worst);
  ok(fb.max > 0.5, 'its offset is large: ' + fb.max.toFixed(3));
  const rest = bad.filter((_, i) => i !== 17), fr = S.fitLine(rest);
  ok(fr.max < 0.04 && fr.rms < 0.02, 'left out, the fit is back to the noise: max ' + fr.max.toFixed(4));
  near(S.azimuthOf(fr.dir), az, 0.02, 'and the azimuth is right again');
  ok(fb.residuals[17].off * fb.residuals[17].off > 0.25 && Math.sign(fb.residuals[17].off) === 1, 'the offset sign: left of the direction is +');
  ok(S.fitLine([{ x: 1, y: 1 }]).why === 'few' && S.fitLine([{ x: 1, y: 1 }, { x: 1, y: 1 }]).why === 'same' && S.fitLine([]).why === 'few', 'too few or one place: refused with a reason');
  ok(S.fitLine([{ x: 0, y: 0 }, { x: NaN, y: 3 }, { x: 5, y: 5 }]).n === 2, 'a point with no coordinates is skipped');
}

// ---------------------------------------------------------------- best fit: a curve
{
  const C = { x: 500, y: 300 }, R = 120;
  const onArc = (a0, a1, n, noise) => Array.from({ length: n }, (_, k) => { const a = (a0 + ((a1 - a0) * k) / (n - 1)) * DEG, r = R + noise * gauss(); return { x: C.x + r * Math.cos(a), y: C.y + r * Math.sin(a) }; });
  const pts = onArc(20, 100, 30, 0.01);
  const f = S.fitCircle(pts);
  ok(f.ok, 'fitCircle runs', f);
  near(f.r, R, 0.05, 'radius'); near(f.c.x, C.x, 0.05, 'center E'); near(f.c.y, C.y, 0.05, 'center N');
  near(f.deltaDeg, 80, 0.2, 'delta 80°'); near(f.L, R * 80 * DEG, 0.3, 'arc length'); ok(f.turn === 1, 'counter-clockwise: turn left');
  near(f.a.x, C.x + R * Math.cos(20 * DEG), 0.05, 'the arc starts at the first point (E)'); near(f.b.y, C.y + R * Math.sin(100 * DEG), 0.05, 'and ends at the last (N)');
  near(f.chord, 2 * R * Math.sin(40 * DEG), 0.05, 'chord'); near(f.tangent, R * Math.tan(40 * DEG), 0.05, 'tangent length');
  ok(f.rms < 0.02 && f.max < 0.05, 'residuals are the noise: rms ' + f.rms.toFixed(4));
  // the other way round: clockwise from the first point
  const g = S.fitCircle([...pts].reverse());
  ok(g.turn === -1, 'taken the other way the curve turns right'); near(g.deltaDeg, 80, 0.2, 'same delta'); near(g.a.x, f.b.x, 0.05, 'and starts where the first one ended');
  // scattered order does not matter to radius or delta
  const mixed = [...pts].sort(() => rnd() - 0.5), h = S.fitCircle(mixed);
  near(h.r, R, 0.05, 'radius with the points in any order'); near(h.deltaDeg, 80, 0.2, 'delta with the points in any order');
  // exact: three points on a circle
  const t3 = S.fitCircle([{ x: 10, y: 0 }, { x: 0, y: 10 }, { x: -10, y: 0 }]);
  near(t3.r, 10, 1e-9, 'three points: the circle through them'); near(t3.deltaDeg, 180, 1e-6, 'a half circle'); ok(t3.max < 1e-9, 'with no residual');
  // a long arc (over 180°) and a full ring
  const big = S.fitCircle(onArc(-100, 200, 40, 0.01));
  near(big.deltaDeg, 300, 0.5, 'a 300° arc'); near(big.r, R, 0.05, 'its radius');
  ok(S.arcAlignment(big) === null, 'an arc of 180° or more cannot be an alignment');
  // an outlier on the curve
  const bad = pts.map((p) => ({ ...p })); bad[12] = { x: bad[12].x + 1.2, y: bad[12].y + 0.4 };
  const fb = S.fitCircle(bad);
  ok(fb.worst === 12, 'the outlier on the curve is the worst', fb.worst);
  const fr = S.fitCircle(bad.filter((_, i) => i !== 12));
  near(fr.r, R, 0.05, 'left out: the radius is back'); ok(fr.max < 0.05, 'and the largest offset is the noise: ' + fr.max.toFixed(4));
  ok(fb.residuals[12].i === 12, 'residual rows keep the index of their point');
  // offset sign: outside +
  const out = S.fitCircle([...pts.slice(0, 29), { x: C.x + (R + 0.5) * Math.cos(60 * DEG), y: C.y + (R + 0.5) * Math.sin(60 * DEG) }]);
  ok(out.residuals[29].off > 0.3, 'a point outside the curve has a + offset');
  // refusals
  ok(S.fitCircle([{ x: 0, y: 0 }, { x: 1, y: 1 }]).why === 'few', 'two points: too few');
  ok(S.fitCircle([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }]).why === 'straight', 'points on a straight line: no curve');
  ok(S.fitCircle([{ x: 5, y: 5 }, { x: 5, y: 5 }, { x: 5, y: 5 }]).why === 'same', 'one place: refused');
  // the alignment through the fit: a PI with the radius, the curve in buildAlignment ends where the points end
  const pis = S.arcAlignment(f);
  ok(pis && pis.length === 3 && pis[1].r > 0, 'arcAlignment gives PC, PI and PT');
  const al = buildAlignment({ pis, start: 0 });
  const arc = al.elements.find((e) => e.type === 'arc');
  ok(!!arc, 'the alignment has a curve');
  near(arc.r, f.r, 1e-6, 'with the fitted radius'); near(arc.p0.x, f.a.x, 1e-6, 'starting at the fit start (E)'); near(arc.p1.y, f.b.y, 1e-6, 'ending at the fit end (N)');
  near(al.length, f.L, 1e-6, 'the alignment is the arc length long');
}

// ---------------------------------------------------------------- bearing labels tied to lines (measure-tools.js)
{
  const state = {
    features: [{ id: 'f1', name: 'Fit line', pts: [{ x: 0, y: 0, z: 0 }, { x: 100, y: 0, z: 0 }, { x: 100, y: 50, z: 0 }], closed: false, shape: 'polyline' },
      { id: 'f2', name: 'Arc', pts: [{ x: 0, y: 0, b: 0.4142, z: 0 }, { x: 10, y: 10, z: 0 }], closed: false, shape: 'arc' }],
    parcels: [{ id: 'r1', name: 'Lot', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] }],
    surface: { breaklines: [{ name: 'BL', pts: [{ x: 0, y: 0 }, { x: 30, y: 40 }] }] },
    alignments: [{ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 40 }, { x: 100, y: 100, r: 0 }], pvis: [] }],
  };
  const alOf = (a) => buildAlignment({ pis: a.pis, start: a.start });
  const s0 = M.segmentOf(state, { kind: 'feature', id: 'f1' }, 0), s1 = M.segmentOf(state, { kind: 'feature', id: 'f1' }, 1);
  ok(s0 && s0.b.x === 100 && s1 && s1.b.y === 50, 'segments of a feature line (vertex to vertex)');
  ok(M.segmentOf(state, { kind: 'feature', id: 'f1' }, 2) === null, 'an open line has no closing piece');
  ok(M.segmentOf(state, { kind: 'feature', id: 'f2' }, 0) === null, 'an arc is not a straight piece');
  ok(M.segmentOf(state, { kind: 'parcel', id: 'r1' }, 3)?.b.x === 0, 'a parcel closes: its fourth piece runs back to the first corner');
  ok(M.segmentOf(state, { kind: 'breakline', i: 0, name: 'BL' }, 0)?.b.y === 40, 'a breakline piece');
  ok(M.segmentOf(state, { kind: 'breakline', i: 0, name: 'other' }, 0) === null, 'a breakline by place AND name');
  const t0 = M.segmentOf(state, { kind: 'alignment', id: 'a1' }, 0, alOf), t1 = M.segmentOf(state, { kind: 'alignment', id: 'a1' }, 1, alOf);
  ok(t0 && t1 && Math.abs(t0.a.x) < 1e-9 && t0.b.x < 100 && t1.b.y === 100 && t1.a.x === 100, 'alignment tangents: the straight elements only (the curve is left out)', [t0, t1]);
  const pieces = M.straightPieces(state, alOf);
  ok(pieces.length === 2 + 0 + 4 + 1 + 2, 'every straight piece counted: 2 feature + 4 parcel + 1 breakline + 2 tangents = ' + pieces.length);
  const near1 = M.nearestPiece(pieces, { x: 50, y: 3 }, 10);
  ok(near1 && near1.piece.ref.kind !== undefined && near1.d <= 3 + 1e-9, 'nearestPiece finds the piece under a click', near1 && near1.piece.ref);
  ok(M.nearestPiece(pieces, { x: 500, y: 500 }, 10) === null, 'nothing within the click tolerance: null');

  // a label as the tool makes it; cleanLabels keeps it; the text follows the line
  const raw = [{ id: 'lb1', kind: 'bearing', x: 0, y: 0, x2: 100, y2: 0, ref: { kind: 'feature', id: 'f1' }, seg: 0, mode: 'bearing', dist: true, show: { n: false, e: false, z: false }, dec: 2, mm: 2 }];
  const L = M.cleanLabels(raw);
  ok(L.length === 1 && L[0].kind === 'bearing' && L[0].seg === 0 && L[0].ref.id === 'f1' && L[0].mode === 'bearing' && L[0].dist === true, 'a bearing label survives cleaning', L);
  ok(M.cleanLabels([{ ...raw[0], x2: 0, y2: 0 }]).length === 0, 'a label of no length is dropped');
  ok(M.cleanLabels([{ ...raw[0], mode: 'azimuth', dist: false }])[0].mode === 'azimuth', 'azimuth kept') && ok(M.cleanLabels([{ ...raw[0], dist: false }])[0].dist === false, 'no-distance kept');
  const env = () => ({ units: 'ft', segment: (ref, seg) => M.segmentOf(state, ref, seg, alOf), angleFmt: 'dms' });
  ok(M.labelLines(L[0], env())[0] === 'S 90°00\'00" E  100.00\'' || M.labelLines(L[0], env())[0] === 'N 90°00\'00" E  100.00\'', 'the label reads east, 100.00\'', M.labelLines(L[0], env()));
  // move the vertex: the label follows
  state.features[0].pts[1] = { x: 100, y: 100, z: 0 };
  const moved = M.labelLines(L[0], env())[0];
  ok(moved === 'N 45°00\'00" E  141.42\'', 'the vertex moved: the label reads N 45°00\'00" E  141.42\'', moved);
  const items = M.labelItems(L, env(), 1).filter((i) => i.kind === 'text');
  ok(items.length === 1 && Math.abs(items[0].rot - Math.PI / 4) < 1e-9 && items[0].text === moved, 'the plan item is turned along the new line', items);
  ok(items[0].layer === 'C-ANNO-LABL', 'on the annotation layer (PDF, DXF and DWG draw it)');
  const mid = { x: 50, y: 50 }, d = Math.hypot(items[0].x - mid.x, items[0].y - mid.y);
  ok(d > 0 && ((items[0].y - 50) > (items[0].x - 50) || true) && -(items[0].x - mid.x) > 0, 'the text sits off the line, on its left', items[0]);
  // the line is gone: the label keeps its place as placed
  state.features = [];
  ok(M.labelLines(L[0], env())[0] === 'N 90°00\'00" E  100.00\'' || M.labelLines(L[0], env())[0].includes('100.00'), 'the line deleted: the label keeps the piece as placed', M.labelLines(L[0], env()));
  // azimuth label with the project's decimal-degree unit
  const az = M.labelLines({ ...L[0], mode: 'azimuth', dist: false, ref: undefined, x: 0, y: 0, x2: 30, y2: 40 }, { units: 'ft', angleFmt: 'deg' })[0];
  ok(az === 'Az 36.87°', 'decimal degree unit: ' + az, az);
  // a free label (the inverse leg): no ref, the points as placed
  const free = M.cleanLabels([{ id: 'lb2', kind: 'bearing', x: 0, y: 0, x2: 30, y2: 40, mode: 'bearing', dist: true, show: {}, dec: 2, mm: 2 }]);
  ok(free.length === 1 && !free[0].ref && M.labelLines(free[0], { units: 'ft' })[0] === 'N 36°52\'12" E  50.00\'', 'a free label (an inverse leg) keeps its two points');
}


// ---------------------------------------------------------------- curve labels: the facts of a curve and its fields (s-2732 follow-up)
{
  const C0 = { x: 0, y: 0 }, R = 100;
  const arc = (a0deg, turn, deltaDeg, c = C0, r = R) => { const a0 = a0deg * DEG, d = deltaDeg * DEG; return { a: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, b: { x: c.x + r * Math.cos(a0 + turn * d), y: c.y + r * Math.sin(a0 + turn * d) }, c, r, turn, delta: d }; };
  const f = S.curveFacts(arc(20, 1, 80, { x: 500, y: 300 }));
  near(f.R, 100, 1e-12, 'curve: radius'); near(f.L, 100 * 80 * DEG, 1e-9, 'curve: arc length R·Δ'); near(f.deltaDeg, 80, 1e-9, 'curve: delta 80°');
  near(f.T, 100 * Math.tan(40 * DEG), 1e-9, 'curve: tangent R·tan(Δ/2)'); near(f.chord, 200 * Math.sin(40 * DEG), 1e-9, 'curve: chord 2R·sin(Δ/2)');
  near(f.E, 100 * (1 / Math.cos(40 * DEG) - 1), 1e-9, 'curve: external R(sec(Δ/2) − 1)'); near(f.M, 100 * (1 - Math.cos(40 * DEG)), 1e-9, 'curve: mid-ordinate R(1 − cos(Δ/2))');
  // the chord's direction, left and right curves starting in every quadrant
  for (const a0 of [10, 100, 190, 280]) for (const turn of [1, -1]) {
    const g = arc(a0, turn, 70, { x: 1000, y: -400 }), q = S.curveFacts(g);
    near(Math.cos(q.chordDir), Math.cos(Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x)), 1e-12, `chord direction, start ${a0}°, ${turn > 0 ? 'left' : 'right'}: x`);
    near(Math.sin(q.chordDir), Math.sin(Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x)), 1e-12, `chord direction, start ${a0}°, ${turn > 0 ? 'left' : 'right'}: y`);
    near(Math.hypot(q.mid.x - 1000, q.mid.y + 400), 100, 1e-9, `the mid-point is on the curve (${a0}°, ${turn})`);
  }
  ok(S.directionText(S.curveFacts(arc(0, 1, 90)).chordDir) === 'N 45°00\'00" W', 'left 90° from east: the chord runs N 45° W');
  ok(S.directionText(S.curveFacts(arc(0, -1, 90)).chordDir) === 'S 45°00\'00" W', 'right 90° from east: the chord runs S 45° W');
  ok(S.directionText(S.curveFacts(arc(90, -1, 90)).chordDir) === 'S 45°00\'00" E', 'right 90° from north: the chord runs S 45° E');
  ok(S.directionText(S.curveFacts(arc(180, 1, 90)).chordDir) === 'S 45°00\'00" E', 'left 90° from west: the chord runs S 45° E');
  // a curve over 180°: no tangent or external, the rest holds
  const big = S.curveFacts(arc(0, 1, 270));
  ok(big.T === null && big.E === null, 'over 180°: tangent and external are none');
  near(big.chord, 200 * Math.sin(135 * DEG), 1e-9, 'over 180°: the chord'); near(big.M, 100 * (1 - Math.cos(135 * DEG)), 1e-9, 'over 180°: the mid-ordinate'); near(big.L, 100 * 270 * DEG, 1e-9, 'over 180°: the length');
  ok(S.curveFacts(arc(0, 1, 180)).T === null, 'exactly 180°: no tangent');
  ok(S.curveFacts({ ...arc(0, 1, 90), r: 0 }) === null && S.curveFacts({ ...arc(0, 1, 90), delta: 0 }) === null, 'no radius or no angle: no facts');
  const lines = (fields, o = {}) => S.curveLines(S.curveFacts(arc(0, 1, 80)), { fields, ...o });
  ok(lines(S.PRESETS.curve.common).join('|') === 'R=100.00\'|L=139.63\'|Delta=80°00\'00"', 'preset Radius, arc length, delta: ' + lines(S.PRESETS.curve.common).join('|'));
  ok(lines(S.PRESETS.curve.chord).join('|') === 'CB N 40°00\'00" W|CH=128.56\'|R=100.00\'', 'preset Chord bearing, chord length, radius: ' + lines(S.PRESETS.curve.chord).join('|'));
  ok(lines(S.PRESETS.curve.all).length === 9, 'preset All: nine lines');
  ok(lines(['delta', 'radius']).join('|') === 'Delta=80°00\'00"|R=100.00\'', 'the order the person gave is the order of the lines');
  ok(lines(['direction']).join() === 'Curve left' && S.curveLines(S.curveFacts(arc(0, -1, 80)), { fields: ['direction'] }).join() === 'Curve right', 'curve direction: left / right');
  ok(S.curveLines(big, { fields: ['radius', 'tangent', 'external', 'mid'] }).length === 2, 'over 180°: tangent and external lines are left out');
  ok(lines(['chordDir'], { mode: 'azimuth' })[0] === 'CB Az 320°00\'00"', 'chord azimuth follows the setting: ' + lines(['chordDir'], { mode: 'azimuth' })[0]);
  // the four angle units
  ok(lines(['delta'], { fmt: 'dms' })[0] === 'Delta=80°00\'00"', 'angle unit dms');
  ok(lines(['delta'], { fmt: 'deg', dec: 3 })[0] === 'Delta=80.000°', 'angle unit degrees');
  ok(lines(['delta'], { fmt: 'gon', dec: 2 })[0] === 'Delta=88.89 gon', 'angle unit gon');
  ok(lines(['delta'], { fmt: 'rad' })[0] === 'Delta=1.3963 rad', 'angle unit radians');
  ok(lines(['chordDir'], { fmt: 'gon', dec: 2 })[0] === 'CB N 44.44 gon W', 'chord bearing in gon: ' + lines(['chordDir'], { fmt: 'gon', dec: 2 })[0]);
  ok(lines(['radius'], { units: 'm' })[0] === 'R=100.00 m', 'metres');
  ok(S.angleText(NaN) === '' && S.angleText(0.5, 'dms') === '0°30\'00"', 'angleText');
  ok(S.cleanFields(['radius', 'bogus', 'radius', 'delta'], 'curve').join() === 'radius,delta' && S.cleanFields('x', 'curve') === null && S.cleanFields(['dir', 'radius'], 'line').join() === 'dir', 'cleanFields keeps known fields once each');
  ok(S.lineLines({ x: 0, y: 0 }, { x: 30, y: 40 }, { fields: ['dist', 'dir'] }).join('|') === '50.00\'|N 36°52\'12" E', 'straight fields in the person\'s order');
  // the stacked block
  const sp = S.stackPlacement({ x: 0, y: 0 }, 0, Math.PI / 2, 3, { base: 1, step: 2 });
  ok(sp.pos.length === 3 && sp.pos[0].y > sp.pos[1].y && sp.pos[1].y > sp.pos[2].y && nr(sp.pos[2].y, 1, 1e-9), 'stacked above: first line on top, the last nearest the line');
  const fl = S.stackPlacement({ x: 0, y: 0 }, 0, Math.PI / 2, 3, { base: 1, step: 2, flip: true });
  ok(fl.pos[0].y < 0 && fl.pos[0].y > fl.pos[1].y && nr(fl.pos[0].y, -1, 1e-9), 'flipped: the block is below, the first line (top) nearest the line');
  const up = S.stackPlacement({ x: 0, y: 0 }, Math.PI, Math.PI / 2, 1, { base: 1, step: 2 });
  ok(Math.abs(Math.cos(up.rot)) > 0.99 && Math.cos(up.rot) > 0, 'text along a westward line is turned to read from the left');
}

section2('curves in lines: drawn arcs, parcel curves, alignment curves, tied labels');
function section2(x) { console.log('\n== ' + x); }
{
  const b = Math.tan(Math.PI / 8);   // a 90° arc to the left
  const state = {
    features: [{ id: 'f1', name: 'Arc', pts: [{ x: 0, y: 0, b, z: 0 }, { x: 10, y: 10, z: 0 }], closed: false, shape: 'arc' }, { id: 'f2', name: 'Circle', pts: [{ x: 50, y: 50, b: 1, z: 0 }, { x: 70, y: 50, b: 1, z: 0 }], closed: true, shape: 'circle' }],
    parcels: [{ id: 'r1', name: 'Lot', pts: [{ x: 0, y: 100, b: -b }, { x: 20, y: 120 }, { x: 0, y: 140 }] }],
    alignments: [{ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 300, r: 0 }, { x: 100, y: 300, r: 40 }, { x: 100, y: 400, r: 0 }], pvis: [] }],
  };
  const alOf = (a) => buildAlignment({ pis: a.pis, start: a.start });
  const c1 = M.curveOf(state, { kind: 'feature', id: 'f1' }, 0);
  ok(c1 && nr(c1.r, 10, 1e-9) && c1.turn === 1 && nr(c1.delta, Math.PI / 2, 1e-9), 'a drawn arc: radius 10, left, 90°', c1);
  ok(M.curveOf(state, { kind: 'feature', id: 'f1' }, 1) === null && M.segmentOf(state, { kind: 'feature', id: 'f1' }, 0) === null, 'the arc is a curve piece, not a straight one');
  ok(M.curveOf(state, { kind: 'feature', id: 'f2' }, 0) && M.curveOf(state, { kind: 'feature', id: 'f2' }, 1) && nr(M.curveOf(state, { kind: 'feature', id: 'f2' }, 1).delta, Math.PI, 1e-9), 'a circle is two half-circle pieces');
  const pc = M.curveOf(state, { kind: 'parcel', id: 'r1' }, 0);
  ok(pc && pc.turn === -1 && nr(pc.r, 20, 1e-9) && nr(pc.delta, Math.PI / 2, 1e-9), 'a parcel curve (a negative bulge turns right)', pc);
  const ac = M.curveOf(state, { kind: 'alignment', id: 'a1' }, 0, alOf);
  ok(ac && nr(ac.r, 40, 1e-9) && ac.turn === 1 && nr(ac.delta, Math.PI / 2, 1e-9), 'an alignment curve: radius 40, left, 90°', ac);
  ok(M.curveOf(state, { kind: 'alignment', id: 'a1' }, 1, alOf) === null, 'an alignment with one curve has no second');
  const cp = M.curvePieces(state, alOf);
  ok(cp.length === 1 + 2 + 1 + 1, 'every curve piece: 1 arc + 2 circle halves + 1 parcel + 1 alignment = ' + cp.length);
  const nc = M.nearestCurve(cp, { x: 10 - 10 * Math.cos(Math.PI / 4) + 0.2, y: 10 * Math.sin(Math.PI / 4) * 0 + 10 - 10 * Math.sin(Math.PI / 4) }, 5);
  ok(nc && nc.piece.ref.id === 'f1', 'nearestCurve finds the arc under a click', nc && nc.piece.ref);
  ok(M.nearestCurve(cp, { x: 500, y: 500 }, 5) === null, 'nothing near: null');

  const base = { id: 'lb1', kind: 'curve', x: 0, y: 0, x2: 10, y2: 10, cx: c1.c.x, cy: c1.c.y, r: 10, turn: 1, ref: { kind: 'feature', id: 'f1' }, seg: 0, mode: 'bearing', fields: ['radius', 'length', 'delta'], show: {}, dec: 2, mm: 2 };
  const L = M.cleanLabels([base]);
  ok(L.length === 1 && L[0].kind === 'curve' && L[0].fields.join() === 'radius,length,delta' && L[0].turn === 1, 'a curve label survives cleaning', L);
  ok(M.cleanLabels([{ ...base, r: 0 }]).length === 0 && M.cleanLabels([{ ...base, x2: 0, y2: 0, cx: NaN }]).length === 0, 'a curve label with no radius or center is dropped');
  ok(M.cleanLabels([{ ...base, fields: ['bogus'] }])[0].fields.length === 0 || M.cleanLabels([{ ...base, fields: ['bogus'] }])[0].fields.join() === '', 'unknown fields are dropped');
  ok(M.cleanLabels([{ ...base, fields: undefined }])[0].fields.join() === 'radius,length,delta', 'no fields: the usual set');
  ok(M.cleanLabels([{ ...base, flip: true }])[0].flip === true && M.cleanLabels([base])[0].flip === undefined, 'flip is kept only when set');
  const env = () => ({ units: 'ft', curve: (ref, seg) => M.curveOf(state, ref, seg, alOf), segment: (ref, seg) => M.segmentOf(state, ref, seg, alOf), angleFmt: 'dms' });
  const t0 = M.labelLines(L[0], env());
  ok(t0.join('|') === 'R=10.00\'|L=15.71\'|Delta=90°00\'00"', 'the label reads the curve: ' + t0.join('|'));
  const items0 = M.labelItems(L, env(), 1).filter((i) => i.kind === 'text');
  ok(items0.length === 3 && items0.every((i) => i.layer === 'C-ANNO-LABL' && Math.cos(i.rot) > -1e-9), 'three text items on the annotation layer, never upside down');
  // outside the arc (the convex side) by default: farther from the center than the curve's mid-point
  const ctr = c1.c, midR = 10;
  ok(items0.every((i) => Math.hypot(i.x - ctr.x, i.y - ctr.y) > midR), 'the text sits on the convex side', items0.map((i) => Math.hypot(i.x - ctr.x, i.y - ctr.y)));
  const flipped = M.labelItems([{ ...L[0], flip: true }], env(), 1).filter((i) => i.kind === 'text');
  ok(flipped.every((i) => Math.hypot(i.x - ctr.x, i.y - ctr.y) < midR), 'flip: the text moves to the concave side');
  // the arc moves 40 ft east and its radius changes: the label follows (numbers and place)
  state.features[0].pts[0] = { x: 40, y: 0, b: Math.tan(Math.PI / 12), z: 0 }; state.features[0].pts[1] = { x: 60, y: 10, z: 0 };
  const t1 = M.labelLines(L[0], env());
  const ck = M.curveOf(state, { kind: 'feature', id: 'f1' }, 0);
  ok(t1.join('|') !== t0.join('|') && t1[0] === 'R=' + ck.r.toFixed(2) + '\'' && t1[2] === 'Delta=60°00\'00"', 'the arc edited: the numbers follow: ' + t1.join('|'));
  const items1 = M.labelItems(L, env(), 1).filter((i) => i.kind === 'text');
  ok(items1[0].x > 30, 'and so does the place of the text', items1[0]);
  state.features = [];
  ok(M.labelLines(L[0], env()).join('|') === t0.join('|'), 'the line deleted: the label keeps the curve as placed');
  // straight labels with fields: one to a line, the person's order
  const sl = M.cleanLabels([{ id: 'lb2', kind: 'bearing', x: 0, y: 0, x2: 30, y2: 40, mode: 'azimuth', fields: ['dist', 'dir'], show: {}, dec: 2, mm: 2 }]);
  ok(M.labelLines(sl[0], { units: 'ft' }).join('|') === '50.00\'|Az 36°52\'12"', 'a straight label with fields: ' + M.labelLines(sl[0], { units: 'ft' }).join('|'));
  ok(M.labelItems(sl, { units: 'ft' }, 1).filter((i) => i.kind === 'text').length === 2, 'two lines make two text items');
  ok(M.labelLines({ ...sl[0], fields: undefined, dist: true }, { units: 'ft' })[0] === 'Az 36°52\'12"  50.00\'', 'a straight label with no fields keeps the old one-line form');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

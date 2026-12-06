#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-cokriging.mjs: CivilCraft 0.13 D9.6, cokriging (gridding.js): the height helped by a second reading that some points carry.
 *   1. a hand-worked system: two heights and one second reading, the cokriging weights solved here apart from the code (Gauss-Jordan on the 5 x 5 system written
 *      out from the covariance C_kl(h) = b_kl (1 - sph(h/range))), the estimate and its variance compared to 1e-9;
 *   2. weights sum: the heights' weights sum to 1 and the second reading's to 0 (a constant added to the second reading moves nothing; a constant added to the heights moves it by that constant);
 *   3. a field the second reading follows (v = 0.6 (z - 50) + small noise, 30 heights, 300 readings): the RMS error against the true surface is lower than kriging's;
 *   4. a second reading that is only noise: cokriging is no worse than kriging by more than 15 %;
 *   5. fewer than 8 points carry one: it is kriging, the same surface, and a note says so;
 *   6. points with a second reading and no height join the system (and nothing else: the surface keeps to the hull of the heights).
 *   node bin/test-civilcraft-cokriging.mjs [--build dev|x.y] [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m) return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const G = await mod('gridding.js'), PJ = await mod('project.js'), BP = await mod('block-points.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' -> ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 1. hand-worked: heights at (0,0)=10 and (10,0)=20, a second reading at (5,3)=14, the node (4,1); range 20, b11 = 4, b22 = 1, rho 0.5 (b12 = 1)
{
  const sph = (h, R) => (h >= R ? 0 : 1 - (1.5 * h / R - 0.5 * (h / R) ** 3));
  const R = 20, b11 = 4, b22 = 1, rho = 0.5, b12 = rho * Math.sqrt(b11 * b22);
  const P = [{ x: 0, y: 0, z: 10 }, { x: 10, y: 0, z: 20 }], S2 = [{ x: 5, y: 3, v: 14 }], node = { x: 4, y: 1 };
  const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  // unknowns: l1, l2, m1 (second reading's weight), mu1, mu2 (Lagrange); rows: height 1, height 2, second reading, sum l = 1, sum m = 0
  const A = [
    [b11 * sph(0, R), b11 * sph(d(P[0], P[1]), R), b12 * sph(d(P[0], S2[0]), R), 1, 0],
    [b11 * sph(d(P[1], P[0]), R), b11 * sph(0, R), b12 * sph(d(P[1], S2[0]), R), 1, 0],
    [b12 * sph(d(S2[0], P[0]), R), b12 * sph(d(S2[0], P[1]), R), b22 * sph(0, R), 0, 1],
    [1, 1, 0, 0, 0],
    [0, 0, 1, 0, 0],
  ];
  const rhs = [b11 * sph(d(P[0], node), R), b11 * sph(d(P[1], node), R), b12 * sph(d(S2[0], node), R), 1, 0];
  // Gauss-Jordan with full row choice, written here
  const M = A.map((r, i) => [...r, rhs[i]]), n = 5;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const f = M[c][c]; for (let k = c; k <= n; k++) M[c][k] /= f;
    for (let r = 0; r < n; r++) if (r !== c) { const g = M[r][c]; for (let k = c; k <= n; k++) M[r][k] -= g * M[c][k]; }
  }
  const w = M.map((r) => r[n]);
  const z = w[0] * 10 + w[1] * 20 + w[2] * 14, s2 = b11 - w[3] - (w[0] * rhs[0] + w[1] * rhs[1] + w[2] * rhs[2]);
  const bounds = { minX: 0, minY: 0, maxX: 10, maxY: 3 };
  const ix = G.makeIndex(P, bounds);
  const f = G.est_cokriging(P, ix, { second: S2, both: [], model: { range: R, b11, b22, rho } }, 1, [], bounds);
  const r = f(node.x, node.y);
  ok(near(r.z, z, 1e-9) && near(r.sigma, Math.sqrt(s2), 1e-9), 'hand-worked system: z ' + z.toFixed(9) + ' and sigma ' + Math.sqrt(s2).toFixed(9) + ' (code ' + r.z.toFixed(9) + ', ' + r.sigma.toFixed(9) + ')', [r, z, Math.sqrt(s2)]);
  ok(near(w[0] + w[1], 1, 1e-12) && near(w[2], 0, 1e-12), 'the hand-solved weights: heights sum to 1, the second reading\'s weight is 0 with one reading (the constraint)', w);
  // 2. the constants
  const shiftV = G.est_cokriging(P, ix, { second: [{ x: 5, y: 3, v: 14 + 1000 }], both: [], model: { range: R, b11, b22, rho } }, 1, [], bounds)(node.x, node.y);
  ok(near(shiftV.z, r.z, 1e-9), 'a constant added to the second reading moves nothing (its weights sum to 0)', [shiftV.z, r.z]);
  const shiftZ = G.est_cokriging(P.map((p) => ({ ...p, z: p.z + 100 })), ix, { second: S2, both: [], model: { range: R, b11, b22, rho } }, 1, [], bounds)(node.x, node.y);
  ok(near(shiftZ.z, r.z + 100, 1e-9), 'a constant added to the heights moves the estimate by that constant (its weights sum to 1)', [shiftZ.z, r.z]);
}

// a smooth field, a second reading that follows it
let seed = 20261204; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const truth = (x, y) => 50 + 8 * Math.sin(x / 40) * Math.cos(y / 55) + 5 * Math.sin((x + 0.6 * y) / 23);
const rmsAgainst = (r) => Math.sqrt(r.pts.reduce((a, p) => a + (p.z - truth(p.x, p.y)) ** 2, 0) / r.pts.length);
const heights = Array.from({ length: 30 }, () => { const x = rnd() * 200, y = rnd() * 200; return { x, y, z: truth(x, y) }; });
const gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
const reading = (x, y, noise) => 0.6 * (truth(x, y) - 50) + noise * gauss();
const dense = Array.from({ length: 300 }, () => { const x = rnd() * 200, y = rnd() * 200; return { x, y, v: reading(x, y, 0.3) }; });
const withV = (noise) => [...heights.map((p) => ({ ...p, v: reading(p.x, p.y, noise) })), ...dense];

const common = { step: 5 };
const kr = G.gridSurface(heights, { ...common, method: 'kriging' });
const ck = G.gridSurface(withV(0.3), { ...common, method: 'cokriging' });
ok(!kr.error && !ck.error && ck.pts.length === kr.pts.length, 'both grids built on the same nodes (' + ck.pts.length + ')', [kr.error, ck.error]);
const rk = rmsAgainst(kr), rc = rmsAgainst(ck);
if (VERBOSE) console.log('  RMS against the true surface: kriging ' + rk.toFixed(3) + ', cokriging ' + rc.toFixed(3));
ok(rc < 0.85 * rk, 'a second reading that follows the field: cokriging ' + rc.toFixed(3) + ' beats kriging ' + rk.toFixed(3) + ' (limit 85 %)', [rc, rk]);
const model = ck.notes.find((n) => n.code === 'cokriging.model');
ok(model && model.rho > 0.5 && model.n2 === 330 && model.both === 30, 'the fitted cross-correlation is positive and the counts are the points\': 330 readings, 30 with a height', model);
ok(ck.sigma && ck.sigma.some((v) => Number.isFinite(v)), 'cokriging returns its error surface (sigma)');
ok(ck.residuals.rms <= 2 * kr.residuals.rms + 0.05, 'exact at the data: the surface at the heights is off by ' + ck.residuals.rms.toFixed(4) + ' (kriging ' + kr.residuals.rms.toFixed(4) + ')', [ck.residuals, kr.residuals]);

// 4. a second reading that is only noise
const noisy = [...heights.map((p) => ({ ...p, v: 5 * gauss() })), ...dense.map((p) => ({ ...p, v: 5 * gauss() }))];
const cn = G.gridSurface(noisy, { ...common, method: 'cokriging' });
ok(!cn.error && rmsAgainst(cn) <= 1.15 * rk, 'a second reading of pure noise: cokriging ' + rmsAgainst(cn).toFixed(3) + ' is within 15 % of kriging ' + rk.toFixed(3), [rmsAgainst(cn), rk]);

// 5. fewer than 8 carry one
const few = [...heights.map((p, i) => (i < 5 ? { ...p, v: reading(p.x, p.y, 0.3) } : p))];
const cf = G.gridSurface(few, { ...common, method: 'cokriging' });
ok(!cf.error && cf.notes.some((n) => n.code === 'cokriging.none' && n.n === 5) && cf.pts.every((p, i) => p.z === kr.pts[i].z), 'five points carry a second reading: the surface is kriging\'s, to the bit, and a note says why', cf.notes);
const cnone = G.gridSurface(heights, { ...common, method: 'cokriging' });
ok(cnone.notes.some((n) => n.code === 'cokriging.none' && n.n === 0), 'no point carries one: the same, with the count 0');

// 6. readings with no height: they join the system and add nothing to the hull
const hullOnly = G.gridSurface(heights.map((p) => ({ ...p, v: reading(p.x, p.y, 0.3) })), { ...common, method: 'cokriging' });
ok(!hullOnly.error && ck.pts.length === hullOnly.pts.length, 'readings with no height (the 300) add no node: the grid covers the hull of the heights in both');
const outside = [...withV(0.3), { x: 400, y: 400, v: 50 }];
const co = G.gridSurface(outside, { ...common, method: 'cokriging' });
ok(!co.error && co.pts.length === ck.pts.length, 'a reading far outside the heights changes no node count (no extrapolation)');
// 7. the project: second readings kept on the points (the block points' side record), the method chosen, the surface report
{
  const rows = [
    ...heights.map((p, i) => [String(i + 1), p.x, p.y, p.z, 'G', { name: 'SPOT', layer: 'L', handle: 'H' + i, v: reading(p.x, p.y, 0.3) }]),
    ...dense.map((p, i) => [String(1000 + i), p.x, p.y, null, 'R', { name: 'DEPTH', layer: 'L', handle: 'D' + i, v: p.v }]),
  ];
  const obj = { format: 'civilcraft-project', version: 1, name: 'cok', units: 'ft', seq: 5, points: rows, surface: { descKeys: [], lineCodes: { on: false, begin: [], end: [], close: [] }, method: 'cokriging', gridStep: 5 }, display: { interval: 2 } };
  const proj = PJ.Project.fromJSON(obj).project;
  const second = proj.egPointsWithSecond();
  ok(second.length === 330 && second.filter((p) => p.z === null).length === 300 && second.filter((p) => Number.isFinite(p.v)).length === 330, 'the project gives cokriging 30 heights and 300 readings with no height, every one with its reading (v)', [second.length]);
  ok(proj.egPoints().length === 30, 'the ground itself keeps the 30 points with a height: readings with no height are not ground points');
  const e = proj.eg();
  ok(e.surface && e.report.notes.some((n) => /Cokriging: the second reading is carried by 330 points \(30 of them also have a height\)/.test(n)), 'the surface report says what was used', e.report.notes);
  const back = JSON.parse(JSON.stringify(proj.toJSON()));
  ok(back.points.find((r) => r[0] === '1000')?.[5]?.v === dense[0].v && back.points[0][5].v === rows[0][5].v && back.surface.method === 'cokriging', 'the second reading and the method are saved and read back (project file)');
  const re = PJ.Project.fromJSON(back).project;
  ok(re.egPointsWithSecond().length === 330, 'a reopened project still has all 330');
  // block points: the attribute named is kept on the point as blk.v; a text that is no number is left off and counted
  const refs = [0, 1, 2].map((i) => ({ block: 'WELL', layer: 'W', handle: 'h' + i, x: i, y: i, z: 0, attrs: { PT: String(i + 1), DEPTH: ['12.5', 'dry', '7,25 m'][i] } }));
  const bp = BP.pointsFromBlocks(refs, { blocks: ['WELL'], z: 'none', number: 'attr:PT', second: 'attr:DEPTH' });
  ok(bp.points[0].blk.v === 12.5 && bp.points[1].blk.v === undefined && bp.points[2].blk.v === 7.25, 'block points keep the chosen attribute as the second reading (12.5, none for "dry", 7.25 for "7,25 m")', bp.points.map((p) => p.blk));
  ok(bp.skipped.noSecond === 1 && bp.points.every((p) => p.z === null), 'the one that is no number is counted; no height was asked for');
  ok(BP.cleanBlk({ name: 'W', layer: 'L', handle: 'h', v: 3.5 }).v === 3.5 && BP.cleanBlk({ name: 'W', v: 'x' }).v === undefined && BP.cleanBlk({ name: 'W', v: Infinity }).v === undefined, 'a project file\'s second reading is checked (a number or nothing)');
}
console.log(`test-civilcraft-cokriging: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

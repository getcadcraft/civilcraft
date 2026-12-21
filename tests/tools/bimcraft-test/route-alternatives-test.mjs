#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// module: standalone
/**
 * FX.1357 engines: route alternatives, fittings catalogue, parallel and following runs.
 *   node tools/bimcraft-test/route-alternatives-test.mjs        (prints "N passed, M failed")
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/mep');
const RA = await import(path.join(APP, 'route-alternatives.js'));
const FC = await import(path.join(APP, 'fittings-catalog.js'));
const PR = await import(path.join(APP, 'parallel-run.js'));
const { hitsObstacle } = await import(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/mep-route/route.js'));
let good = 0, bad = 0;
const ok = (c, m, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d ? ' (' + d + ')' : '')); };
const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;

console.log('== fittings catalogue');
ok(FC.elbow('2').A === 76 && FC.elbow('4').A === 152 && FC.elbow('1-1/2').A === 57, 'long radius 90: 1.5 x NPS (2 in 76, 4 in 152, 1-1/2 in 57 mm)');
ok(FC.elbow('4', { radius: 'short' }).A === 102 && FC.elbow('1', { radius: 'short' }) === null, 'short radius 90: 1.0 x NPS, not made below 1-1/2');
ok(FC.elbow('4', { angle: 45 }).A === 64, '45 degree long radius: 0.625 x NPS (4 in: 64 mm)');
ok(FC.tee('4', '2').C === 105 && FC.tee('4', '2').reducing && FC.tee('2', '4') === null, 'tee: C = M by run size (4 in 105 mm); a branch bigger than the run is refused');
ok(FC.reducer('4', '2').H === 102 && FC.reducer('2', '4') === null && FC.reducer('12', '1') === null, 'reducer: H by the larger size; wrong way and too many steps refused');
ok(FC.flange('4').O === 229 && FC.flange('4').bolts === 8 && FC.flange('2').bolts === 4 && FC.flange('99') === null, 'class 150 flange: 4 in OD 229, 8 bolts');
ok(FC.validate({ mat: 'steel', nps: '4', joint: 'socket-weld', kind: 'elbow', angle: 90, radius: 'long' }).why === 'joint-size', 'socket weld above NPS 2 refused');
ok(FC.validate({ mat: 'copper', nps: '2', kind: 'elbow', angle: 90, radius: 'short' }).why === 'radius-material', 'a short radius elbow in copper refused');
ok(FC.validate({ mat: 'steel', nps: '3', joint: 'threaded', kind: 'elbow', angle: 90, radius: 'long' }).why === 'joint-size', 'threaded steel above NPS 2 refused');
ok(FC.validate({ mat: 'pex', nps: '1', joint: 'solder', kind: 'elbow', angle: 90, radius: 'long' }).why === 'joint-material', 'a solder joint on PEX refused');
const off = FC.offer({ mat: 'steel', nps: '4', joint: 'butt-weld' });
ok(off.some((o) => o.id === 'elbow-90-short') && off.some((o) => o.id === 'reducer-4x2') && !off.some((o) => o.kind === 'flange'), 'offer (4 in, butt weld): short elbow and reducer yes, flange (not a butt-weld joint) no');
ok(FC.offer({ mat: 'steel', nps: '1', joint: 'butt-weld' }).every((o) => o.id !== 'elbow-90-short'), 'offer (1 in): no short radius elbow');
ok(FC.offer({ mat: 'pex', nps: '1' }).every((o) => o.kind !== 'flange' && !(o.radius === 'short')), 'offer (PEX): no flange, no short radius');
ok(FC.offer({ mat: 'steel', nps: '2', joint: 'flanged' }).some((o) => o.kind === 'flange'), 'offer (flanged): the flange is there');
const fr = FC.fittingsOfRun([[0, 0, 0], [3000, 0, 0], [3000, 2000, 0], [3000, 2000, 1500]], { mat: 'steel', nps: '4' });
ok(fr.length === 2 && fr.every((f) => f.angle === 90 && f.A === 152), 'a run with two corners needs two long radius 4 in elbows (152 mm takeoff)');
ok(FC.fittingsOfRun([[0, 0, 0], [1000, 0, 0], [2000, 1000, 0]], { nps: '2' })[0].angle === 45, 'a 45 degree turn is a 45 degree elbow');
ok(FC.minStraight({ od: 114.3 }) === 114 && FC.minStraight({ od: 20 }) === 50, 'minimum straight piece: the larger of 50 mm and one OD (a default, said so)');
const cs = FC.checkSegments([[0, 0, 0], [200, 0, 0], [200, 2000, 0]], { od: 114.3, takeoff: 152 });
ok(cs.length === 1 && cs[0].leg === 0, 'a leg too short for the two takeoffs and the minimum piece is named', JSON.stringify(cs));

console.log('== pressure loss');
const long = RA.pressureLoss({ points: [[0, 0, 0], [20000, 0, 0]], idMm: 52.5, flow: 2 }), bends = RA.pressureLoss({ points: [[0, 0, 0], [10000, 0, 0], [10000, 10000, 0]], idMm: 52.5, flow: 2 });
// 2 in sch40, 2 L/s: v = 0.923 m/s, Re ~ 48500, f ~ 0.0243 -> dp = f L/D rho v^2/2 = 0.0243 * 380.9 * 425 = ~3.9 kPa
ok(long.dp > 3000 && long.dp < 5000, '2 in, 2 L/s, 20 m: about 4 kPa friction (Darcy-Weisbach)', String(Math.round(long.dp)));
ok(near(bends.fittings, 20 * 0.019 * 0.5 * 998 * bends.v ** 2, 1), 'one 90 degree elbow adds K = 20 fT (0.38 for 2 in) velocity heads');

console.log('== route alternatives');
// two ports 10 m apart, a wall with a doorway, another pipe across the way
const ports = { from: { p: [0, 0, 2000], out: [1, 0, 0] }, to: { p: [10000, 4000, 2000], out: [-1, 0, 0] } };
const wall = [{ min: [5000, -3000, -100], max: [5200, 2500, 3200] }, { min: [5000, 3000, -100], max: [5200, 8000, 3200] }];   // gap 2500..3000 y
const duct = { min: [2500, -500, 1850], max: [3000, 5000, 2150] };
const R = RA.alternatives({ ...ports, obstacles: wall, services: [duct], od: 60.3, nps: 2, flow: 2, floor: 0, idMm: 52.5 });
ok(R.ok, 'routes found', R.error);
ok(R.alternatives.length >= 3, 'at least three different valid routes', String(R.alternatives?.length));
ok(R.alternatives.every((a) => !hitsObstacle(a.points, wall, 0)), 'every route keeps out of the wall');
const key = (a) => JSON.stringify(a.points);
ok(new Set(R.alternatives.map(key)).size === R.alternatives.length, 'no two alternatives are the same route');
ok(R.alternatives.every((a) => a.points[0].join() === '0,0,2000' || a.points[0][0] <= 400), 'every route starts at the first port');
for (const c of RA.CRITERIA) ok(R.best[c] >= 0 && R.alternatives[R.best[c]].labels.includes(c), 'a route is marked best for ' + c);
const sh = R.alternatives[R.best.shortest], fw = R.alternatives[R.best.fewest], pr = R.alternatives[R.best.pressure];
ok(R.alternatives.every((a) => a.length >= sh.length) && R.alternatives.every((a) => a.bends >= fw.bends) && R.alternatives.every((a) => a.dp >= pr.dp), 'the marks are the true minimums of length, bends and pressure loss');
ok(R.alternatives[R.best['clash-free']].clashes === Math.min(...R.alternatives.map((a) => a.clashes)), 'clash-free has the fewest clashes with the other services');
ok(R.alternatives.every((a) => a.reachPct <= R.alternatives[R.best.reach].reachPct), 'easy to reach has the most length inside the reach band');
const again = RA.alternatives({ ...ports, obstacles: wall, services: [duct], od: 60.3, nps: 2, flow: 2, floor: 0, idMm: 52.5 });
ok(JSON.stringify(again.alternatives) === JSON.stringify(R.alternatives), 'same input, same alternatives (no random numbers)');
const blocked = RA.alternatives({ from: { p: [0, 0, 0], out: [1, 0, 0] }, to: { p: [10, 0, 0], out: [-1, 0, 0] }, obstacles: [{ min: [-50, -50, -50], max: [60, 50, 50] }], od: 60 });
ok(blocked.ok === false, 'a blocked start gives no route, with a reason', blocked.error);

console.log('== parallel and following runs');
const run = [[0, 0, 1000], [3000, 0, 1000], [3000, 2000, 1000], [3000, 2000, 2500], [6000, 2000, 2500]];
const par = PR.parallelRun(run, { spacing: 300, side: 1 });
ok(JSON.stringify(par[0]) === '[0,300,1000]' && JSON.stringify(par[1]) === '[2700,300,1000]' && JSON.stringify(par[2]) === '[2700,2300,1000]', 'left of travel by 300: the corners are mitered', JSON.stringify(par.slice(0, 3)));
ok(par[3][0] === par[2][0] && par[3][1] === par[2][1] && par[3][2] === 2500, 'a vertical leg stays vertical');
ok(par.every((p, i) => p[2] === run[i][2]), 'heights unchanged without dz');
const rt = PR.parallelRun(run, { spacing: 300, side: -1, dz: 150 });
ok(rt[0][1] === -300 && rt[1][0] === 3300 && rt[0][2] === 1150, 'right of travel and lifted 150');
ok(PR.spacingFor(60.3, { gap: 50 }) === 110 && PR.spacingFor(60.3, { insulation: 25, gap: 50 }) === 160 && PR.spacingFor(114.3, { od2: 60.3 }) === 137, 'centre spacing = half ODs + insulation + gap');
const fol = PR.followRun(run.slice(0, 3), { spacing: 400, side: 1, from: [500, 1500, 1000], to: [2000, 1800, 1000] });
ok(fol && fol.length >= 2, 'a run follows another run');
if (fol) for (let i = 1; i < fol.length; i++) { const d = fol[i].map((v, k) => v - fol[i - 1][k]); ok(d.filter((x) => Math.abs(x) > 1e-6).length <= 1, 'followed leg ' + i + ' is square'); }
const face = PR.boxFace({ min: [4000, 0, 0], max: [4200, 6000, 3000] }, { toward: [0, 3000, 0], spacing: 300, z: 2400 });
ok(JSON.stringify(face) === '[[3700,0,2400],[3700,6000,2400]]', 'the face of a wall that looks at the pipe, 300 out', JSON.stringify(face));
const fb = PR.followBox({ min: [4000, 0, 0], max: [4200, 6000, 3000] }, { toward: [0, 3000, 0], spacing: 300, from: [0, 500, 2400], to: [0, 5000, 2400] });
ok(fb && fb.every((p) => p.length === 3) && fb.some((p) => p[0] === 3700), 'a run along a wall travels on the line 300 off its face', JSON.stringify(fb));
console.log(`${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);

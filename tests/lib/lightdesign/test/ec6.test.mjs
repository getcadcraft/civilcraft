#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// ec6.test.mjs — 0.12 EC.6: outdoor work areas (glare rating, spilled light, requirement rows) and emergency lighting by kind. node lib/lightdesign/test/ec6.test.mjs
// Every expected number below is worked by hand in the comment beside it (inverse-square cosine law and the formulas in lib/outdoorwork.js and lib/emergency.js).
import * as L from '../lib/index.js';

let pass = 0, fail = 0;
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' — ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, m + ' (' + (Number.isFinite(a) ? a.toFixed(5) : a) + ' vs ' + b + ')');
const section = (s) => console.log('\n' + s);
/** A point source of `cd` candela in every direction. */
const uniform = (cd = 1000) => ({ format: 'test', name: 'uniform', lumens: 4 * Math.PI * cd, watts: 100, vAngles: [0, 90, 180], hAngles: [0, 360], cd: [[cd, cd, cd], [cd, cd, cd]], sym: 'axial', width: 100, length: 100, height: 0, maxCd: cd, keywords: {}, type: 'C', ra: 70 });
const T10 = Math.tan(10 * Math.PI / 180);

section('glare rating (the CIE 112 method as the two public sources print it)');
{
  // eye at 1.5 m looking level along +x; a 1000 cd source 10 m ahead and 10° up: d² = 100 / cos²10°, E_eye = 1000 cos10° / d² = 10 cos³10° = 9.55112 lx,
  // Lvl = 10 · 9.55112 / 10² = 0.955112 cd/m²
  const lum = [{ photo: uniform(), p: [10000, 0, 1500 + 10000 * T10] }], eye = [0, 0, 1500];
  const v = L.veilFromLuminaires(lum, eye, [1, 0, 0]);
  near(v.lvl, 0.955112, 1e-5, 'Lvl = 10 E / θ² for one source 10° off the line of sight');
  // Lve = 0.035 · 50 lx · 0.2 / π = 0.1114085; GR = 27 + 24 (log10 0.955112 − 0.9 log10 0.1114085) = 27 + 24 · 0.837828 = 47.108
  near(L.veilEnvironment(50, 0.2), 0.1114085, 1e-6, 'Lve = 0.035 ρ E / π');
  near(L.glareRatingOf(v.lvl, 50, 0.2), 47.108, 0.005, 'GR by hand for that source over a 50 lx, ρ 0.2 ground');
  const two = [...lum, { photo: uniform(), p: [10000, 0, 1500 - 10000 * T10] }];
  near(L.glareRatingOf(L.veilFromLuminaires(two, eye, [1, 0, 0]).lvl, 50, 0.2) - 47.108, 24 * Math.log10(2), 0.005, 'a second equal source adds 24 log10 2 = 7.22');
  ok(L.veilFromLuminaires(lum, eye, [-1, 0, 0]).used === 0, 'a source behind the eye adds nothing');
  ok(L.veilFromLuminaires(lum, eye, [1, 0, 0], { obstacles: [{ x0: 4000, y0: -1000, x1: 4100, y1: 1000, z0: 0, z1: 9000 }] }).used === 0, 'a wall between the source and the eye hides it');
  ok(L.glareRatingOf(0, 50, 0.2) === null && L.glareRatingOf(1, 0, 0.2) === null, 'no luminance, no rating');
  // the observer sweep finds that eye and direction: sight level (0° down), 4 directions, the +x one is the worst
  const g = L.glareRating({ luminaires: lum, points: [[0, 0, 0], [20000, 0, 0]], ehav: 50, rho: 0.2, llf: 1, eyeHeight: 1500, sightDown: 0, directions: 4 });
  near(g.gr, 47.108, 0.005, 'the sweep over observers and directions reports the highest');
  ok(g.at[0] === 0 && Math.abs(g.dir) < 1e-9 && g.observers === 2, 'and where it was', { at: g.at, dir: g.dir, n: g.observers });
  // all light doubled: Lvl × 2 over (Lve × 2)^0.9 = 2^0.1, so GR rises by 2.4 log10 2 = 0.7225
  const g2 = L.glareRating({ luminaires: lum.map((x) => ({ ...x, scale: 2 })), points: [[0, 0, 0]], ehav: 100, rho: 0.2, llf: 1, sightDown: 0, directions: 4 });
  near(g2.gr - g.gr, 2.4 * Math.log10(2), 1e-6, 'twice the light everywhere raises GR by 2.4 log10 2');
  const g3 = L.glareRating({ luminaires: lum, points: [[0, 0, 0]], ehav: 50, rho: 0.2, llf: 0.5, sightDown: 0, directions: 4 });
  near(g3.gr - g.gr, 24 * Math.log10(0.5), 1e-6, 'the light loss factor scales Lvl');
}

section('upward light ratio');
{
  const pole = L.genericPhoto('pole');
  const down = L.upwardLightRatio([{ photo: pole, p: [0, 0, 6000], aim: [0, 0, -1] }]);
  ok(down.ulr < 1e-9, 'a cut-off luminaire aimed down sends nothing up', down.ulr);
  ok(Math.abs(down.flux - pole.lumens) < 0.01 * pole.lumens, 'the flux summed over the sphere is the luminaire\'s lumens within 1 %', down.flux + ' vs ' + pole.lumens);
  near(L.upwardLightRatio([{ photo: pole, p: [0, 0, 6000], aim: [0, 0, 1] }]).ulr, 1, 1e-9, 'aimed straight up: all of it');
  near(L.upwardLightRatio([{ photo: pole, p: [0, 0, 6000], aim: [1, 0, 0] }]).ulr, 0.5, 0.01, 'aimed at the horizon: half (the beam is symmetric about its axis)');
  // one down, one up, the up one at twice the flux: 2 / 3
  near(L.upwardLightRatio([{ photo: pole, p: [0, 0, 6000] }, { photo: pole, p: [0, 0, 6000], aim: [0, 0, 1], scale: 2 }]).ulr, 2 / 3, 1e-6, 'an installation is weighted by flux');
  near(L.upwardLightRatio([{ photo: uniform(), p: [0, 0, 1] }]).ulr, 0.5, 1e-9, 'a bare point source: half');
}

section('light at the boundary');
{
  // a 1000 cd source in the middle of a 20 m square, 1.5 m up; the boundary plane is 10 m away at the same height: Ev = 1000 / 10² = 10 lx at each mid-side
  const sq = [[0, 0], [20000, 0], [20000, 20000], [0, 20000]], lum = [{ photo: uniform(), p: [10000, 10000, 1500] }];
  const s = L.spillAtBoundary({ polygon: sq, luminaires: lum, llf: 1, step: 4000, height: 1500 });
  ok(s.points.length === 20, 'five points a side at a 4 m step', s.points.length);
  near(s.evMax, 10, 1e-9, 'vertical lux at mid-side = I / d²');
  near(s.iMax, 1000, 1e-9, 'the highest intensity towards the boundary');
  // a corner piece centre is at (2, 0): d² = 8² + 10² = 164, cos = 10 / √164 → 1000 · 10 / 164^1.5 = 4.76146
  near(Math.min(...s.values), 10000 / Math.pow(164, 1.5), 1e-9, 'the lowest, by hand, at the pieces nearest the corners');
  const cw = L.spillAtBoundary({ polygon: sq.slice().reverse(), luminaires: lum, llf: 1, step: 4000, height: 1500 });
  near(cw.evMax, 10, 1e-9, 'a clockwise outline faces the same way (into the site)');
  // 5 m outside the fence: 1000 / 15² = 4.4444, and at a light loss factor of 0.8: 3.5556
  near(L.spillAtBoundary({ polygon: sq, luminaires: lum, llf: 0.8, step: 4000, height: 1500, offset: 5000 }).evMax, 0.8 * 1000 / 225, 1e-9, 'further out, maintained');
  ok(L.spillAtBoundary({ polygon: sq, luminaires: lum, llf: 1, step: 4000, height: 1500, obstacles: [{ x0: 19000, y0: -100, x1: 19100, y1: 20100, z0: 0, z1: 5000 }] }).values.filter((v) => v === 0).length === 5, 'a wall along one side shades that side only');
}

section('requirement rows and their sources');
{
  ok(L.OUTDOOR_AREAS.length === 20 && L.OUTDOOR_AREAS.every((a) => a.standard === 'EN 12464-2' && /^Table 5\.\d+, ref\. 5\.\d+\.\d+$/.test(a.clause) && L.OUTDOOR_SOURCES[a.source] && a.checked === false && a.em > 0 && a.uo > 0 && a.grl > 0 && a.ra > 0), 'every outdoor row carries standard, table, source, and says it was not checked');
  const a = L.outdoorAreaById('5.1.1'), b = L.outdoorAreaById('5.9.2'), c = L.outdoorAreaById('5.7.4');
  ok(a.em === 5 && a.uo === 0.25 && a.grl === 50 && a.ra === 20 && b.em === 10 && b.uo === 0.25 && b.grl === 50 && c.em === 200 && c.uo === 0.5 && c.grl === 45 && c.ra === 60, 'three rows as the source prints them (5.1.1, 5.9.2, 5.7.4)');
  const z = L.spillZoneById('E3');
  ok(L.SPILL_ZONES.length === 5 && z.ulr === 5 && z.ev.pre === 10 && z.ev.post === 2 && z.intensity.pre === 10000 && z.intensity.post === 1000 && z.checked === false && z.standard === 'GN01:2011', 'the zone limits as the guidance note prints them (E3)');
  ok(L.spillZoneById('E0').ev.pre === 0 && L.spillZoneById('E4').ulr === 15, 'E0 allows nothing, E4 15 % upward');
  ok(/not checked against the standard/.test(L.OUTDOOR_NOTE), 'the note says the values were not checked against the standard');
  for (const k of ['route', 'open', 'task']) ok(L.EMERGENCY_KINDS[k].standard === 'EN 1838' && L.EMERGENCY_KINDS[k].checked === false && L.EMERGENCY_KINDS[k].source === L.EMERGENCY_SOURCE.id && /^4\.[234]$/.test(L.EMERGENCY_KINDS[k].clause), 'emergency kind ' + k + ': standard, clause, source, not checked');
  ok(L.EMERGENCY_KINDS.route.min === 1 && L.EMERGENCY_KINDS.route.bandMin === 0.5 && L.EMERGENCY_KINDS.route.ratio === 40 && L.EMERGENCY_KINDS.open.min === 0.5 && L.EMERGENCY_KINDS.open.border === 500 && L.EMERGENCY_KINDS.task.share === 0.1 && L.EMERGENCY_KINDS.task.min === 15 && L.EMERGENCY_KINDS.task.ratio === 10, 'the emergency values as the summary prints them');
  ok(/not checked against the standard/.test(L.EMERGENCY_NOTE) && /engineer/.test(L.EMERGENCY_NOTE), 'the emergency note says so too');
}

section('an outdoor work area end to end');
{
  const room = { polygon: [[0, 0], [30000, 0], [30000, 20000], [0, 20000]], height: 6000, workplane: 0, margin: 0 };
  const pole = L.genericPhoto('pole'), lum = L.gridLayout(room, pole, 3, 2, { z: 6000 }).luminaires;
  const res = L.runSite({ room, luminaires: lum, llf: 0.8, requirements: { em: 20, uo: 0.25 } });
  res.luminaires = lum;
  const z = L.spillZoneById('E3');
  const w = L.outdoorWork(res, { rho: 0.2, requirement: { grl: 50, ra: 20 }, ra: 70, spill: { on: true, evMax: z.ev.pre, iMax: z.intensity.pre, ulrMax: z.ulr } });
  ok(w.gr.gr > 10 && w.gr.gr < 90 && w.gr.observers > 10, 'a parking lot of six poles gets a glare rating on the 10 to 90 scale', w.gr.gr);
  near(w.gr.lve, 0.035 * res.em * 0.2 / Math.PI, 1e-12, 'its environment term uses the area\'s own mean lux');
  ok(['ow.gr', 'ow.ra', 'ow.ev', 'ow.int', 'ow.ulr'].every((k) => w.checks.some((c) => c.key === k)), 'glare, colour rendering and the three spill limits are checked', w.checks.map((c) => c.key + ':' + c.ok));
  ok(w.ulr === 0 && w.checks.find((c) => c.key === 'ow.ulr').ok && w.checks.find((c) => c.key === 'ow.ra').ok, 'cut-off poles aimed down: no upward light; Ra 70 meets 20');
  ok(w.spill.evMax > 0 && w.spill.iMax > 0 && w.spill.iMax <= pole.maxCd + 1e-9, 'light reaches the boundary, no more than the peak intensity', { ev: w.spill.evMax, i: w.spill.iMax });
  const dark = L.outdoorWork(res, { requirement: { grl: 50 }, spill: { on: true, evMax: 0, iMax: 0, ulrMax: 0 } });
  ok(!dark.checks.find((c) => c.key === 'ow.ev').ok && !dark.checks.find((c) => c.key === 'ow.int').ok && dark.checks.find((c) => c.key === 'ow.ulr').ok, 'a zone that allows no light at the boundary fails this lot');
  const none = L.outdoorWork(res, {});
  ok(none.checks.length === 0 && none.gr.gr !== null, 'no requirement typed: nothing is checked, the figures are still there');
  // a floodlight tilted to 30° above the horizon shows up as upward light
  const tilt = L.outdoorWork({ ...res, luminaires: lum.map((x) => ({ ...x, f: undefined, aim: [Math.cos(Math.PI / 6), 0, Math.sin(Math.PI / 6)] })) }, { spill: { on: true, ulrMax: 5 } });
  ok(tilt.ulr > 0.5 && !tilt.checks.find((c) => c.key === 'ow.ulr').ok, 'floodlights aimed above the horizon fail an upward-light limit', tilt.ulr);
}

section('emergency lighting by kind');
{
  const rm = { polygon: [[0, 0], [6000, 0], [6000, 4000], [0, 4000]], height: 3000, workplane: 800, margin: 500, refl: { ceiling: 0.7, walls: 0.5, floor: 0.2 } };
  const one = [{ photo: uniform(), p: [3000, 2000, 3000] }];
  // route along y = 2000 under the source: on the centre line straight below, E = 1000 / 3² = 111.111
  const base = L.runEmergency({ room: rm, luminaires: one, share: 1, route: [[3000, 2000], [3000, 2000.5]], openArea: false });
  ok(base.checks.map((c) => c.key).join() === 'e.route.min,e.route.ratio' && base.tasks.length === 0 && base.band.min === null, 'with nothing new asked the checks are the same two as before');
  // a 2 m wide route: the central band is 1 m, its edges 0.5 m off the line: E = 1000 · 3 / (9 + 0.25)^1.5 = 106.638
  const r = L.runEmergency({ room: rm, luminaires: one, share: 1, route: [[3000, 1000], [3000, 3000]], step: 1000, routeWidth: 2000, openArea: true, requirements: { bandMin: 0.5, openRatio: 40 } });
  ok(r.band.points.length === 6 && r.band.points.some((p) => p[0] === 2500 && p[1] === 2000) && r.band.points.some((p) => p[0] === 3500 && p[1] === 2000), 'band points lie a quarter of the width each side of the line', r.band.points);
  near(Math.max(...r.band.values), 3000 / Math.pow(9.25, 1.5), 1e-9, 'band edge beside the source, by hand');
  // the darkest band point: 0.5 m off the line and 1 m along it: 3000 / (9 + 1.25)^1.5 = 91.418
  near(r.band.min, 3000 / Math.pow(10.25, 1.5), 1e-9, 'lowest in the central band, by hand');
  ok(r.checks.some((c) => c.key === 'e.band.min' && c.ok && c.kind === 'route') && r.checks.some((c) => c.key === 'e.open.ratio' && c.kind === 'open'), 'the band and the open-area ratio are checked when asked');
  const wide = L.runEmergency({ room: rm, luminaires: one, share: 1, route: [[3000, 1000], [3000, 3000]], routeWidth: 3000, openArea: false });
  ok(wide.band.wide && wide.notes.includes('note.em.wide'), 'a route wider than 2 m is flagged');
  // open area: the farthest grid point in a 6 × 4 m room with a 0.5 m border; ratio = max / min of the same grid
  const o = r.open, far = Math.min(...o.values), close = Math.max(...o.values);
  near(r.checks.find((c) => c.key === 'e.open.ratio').found, close / far, 1e-9, 'open-area ratio is highest over lowest');
  // a 1 × 1 m high-risk task area under the source on the 0.8 m plane (h = 2.2 m); the grid rule gives 0.2 m cells for a 1 m side, so 5 × 5 points:
  // the middle one straight below, E = 1000 / 2.2² = 206.612; the corner cells 0.4 m off each way, E = 1000 · 2.2 / (4.84 + 0.32)^1.5 = 187.693
  const task = (em, share = 1, req = {}) => L.runEmergency({ room: rm, luminaires: one, share, openArea: false, tasks: [{ name: 'Saw', x0: 2500, y0: 1500, x1: 3500, y1: 2500, em }], requirements: { taskRatio: 10, ...req } });
  const t5 = task(500);
  near(t5.tasks[0].min, 2200 / Math.pow(5.16, 1.5), 1e-6, 'task area, lowest, by hand');
  near(t5.tasks[0].max, 1000 / 4.84, 1e-6, 'task area, highest, by hand');
  ok(t5.tasks[0].points.length === 25 && t5.taskHeight === 800 && t5.tasks[0].required === 50, 'a 500 lx task needs 10 %: 50 lx, on the workplane', t5.tasks[0].required);
  ok(task(100).tasks[0].required === 15 && task(0).tasks[0].required === 15 && L.taskRequired(1000) === 100, 'never under 15 lx: a 100 lx task needs 15, a 1000 lx task 100');
  ok(t5.checks.some((c) => c.key === 'e.task.min' && c.ok && c.n === 1 && c.name === 'Saw') && t5.checks.some((c) => c.key === 'e.task.ratio' && c.ok), 'the task area passes at full output');
  const low = task(500, 0.2);   // 20 % output: 37.54 lx against 50
  near(low.tasks[0].min, 0.2 * 2200 / Math.pow(5.16, 1.5), 1e-6, 'emergency output scales it');
  ok(!low.checks.find((c) => c.key === 'e.task.min').ok, 'and 38 lx fails a 50 lx need');
  ok(task(500, 0.2, { taskShare: 0.05, taskMin: 10 }).checks.find((c) => c.key === 'e.task.min').ok, 'the person\'s own share and floor are used when typed');
  ok(L.runEmergency({ room: rm, luminaires: one, tasks: [{ x0: 0, y0: 0, x1: 0, y1: 500, em: 300 }, { x0: 'a' }], openArea: false }).tasks.length === 0, 'rows that are not a rectangle are dropped');
  ok(L.runEmergency({ room: rm, luminaires: one, openArea: false, taskHeight: 0, tasks: [{ x0: 2500, y0: 1500, x1: 3500, y1: 2500, em: 300 }] }).taskHeight === 0, 'the task plane can be the floor');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

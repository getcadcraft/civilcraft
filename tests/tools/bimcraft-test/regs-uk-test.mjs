/* SPDX-License-Identifier: Apache-2.0 */
/**
 * 0.13 FX.722 — the rule kinds the UK packs need (stair pitch and 2R + G, escape travel distance, accessible access) and the four UK draft packs.
 * Called by regs-test.mjs (`node bin/test-bimcraft.mjs --regs`) with { APP, R (lib/regs.js), C (lib/check.js), ok }. Models are made by hand
 * (the shape snapshotModel gives), so the distances can be worked out on paper: room A 0-4000 × 0-5000, room B 4000-10000 × 0-5000, a door between
 * them at y 2450, an exterior door at x 10000, y 2500.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function ukTests({ APP, R, C, ok }) {
  const T = await import(path.join(APP, 'addons/regs/lib/travel.js'));
  const PK = (f) => JSON.parse(fs.readFileSync(path.join(APP, 'addons/regs/packs', f), 'utf8'));
  const UK = ['gb-eng-building-regs', 'gb-wls-building-regs', 'gb-sct-building-regs', 'gb-nir-building-regs'];
  const profOf = (raw) => { const c = R.cleanPack(raw); return c.ok ? R.resolve(new Map([[c.pack.id, c.pack]]), c.pack.id) : null; };
  const withRules = (rules) => profOf({ ...PK('gb-eng-building-regs.json'), id: 'zz-uk-test', rules: rules.map((r) => ({ clause: 'x', note: '', ...r })) });

  console.log('== FX.722 the UK draft packs and the new rule kinds in the pack format');
  const cleaned = UK.map((id) => ({ id, c: R.cleanPack(PK(id + '.json')) }));
  ok(cleaned.every((x) => x.c.ok), 'the four UK packs pass cleanPack' + cleaned.filter((x) => !x.c.ok).map((x) => ' [' + x.id + ': ' + x.c.errors.join('; ') + ']').join(''));
  ok(cleaned.every((x) => x.c.ok && x.c.pack.review.state === 'unchecked' && x.c.pack.jurisdiction.country === 'GB' && /^https:\/\//.test(x.c.pack.source.url) && x.c.pack.source.checked === '2026-12-02'), 'each is unchecked, GB, cites an https source and the day it was read');
  ok(cleaned.every((x) => x.c.ok && x.c.pack.rules.length >= 7 && x.c.pack.rules.every((r) => r.clause && /Unchecked/.test(r.note))), 'every rule carries a clause and says it is unchecked');
  ok(cleaned.every((x) => x.c.ok && ['stair.pitch.max', 'stair.rise2going.range', 'access.door.width.min', 'access.threshold.max', 'access.ramp.gradient.max'].every((id) => x.c.pack.rules.some((r) => r.id === id))), 'each holds the stair pitch, 2R + G, door width, threshold and ramp rules');
  const eng = profOf(PK('gb-eng-building-regs.json'));
  ok(eng.rule('stair.riser.max').value === 220 && eng.rule('stair.tread.min').value === 220 && eng.rule('stair.pitch.max').value === 42 && eng.rule('stair.rise2going.range').min === 550 && eng.rule('stair.rise2going.range').max === 700, 'England: private stair 220 / 220, 42 degrees, 2R + G 550 to 700 (AD K Table 1.1)');
  ok(eng.rule('fire.travel.route.max').value === 18000 && eng.rule('fire.travel.direct.max').value === 12000 && Math.abs(eng.rule('access.ramp.gradient.max').value - 100 / 12) < 1e-9, 'England: 18 m travel, 12 m direct (two-thirds), ramp 1 in 12');
  ok(profOf(PK('gb-sct-building-regs.json')).rule('stair.tread.min').value === 225 && profOf(PK('gb-sct-building-regs.json')).rule('fire.travel.route.max') === null, 'Scotland: going 225 (Handbook 4.3.2) and no escape distance (not read)');
  const mk = (r) => R.cleanPack({ ...PK('gb-eng-building-regs.json'), id: 'zz-bad', rules: [{ label: 'x', clause: '', note: '', ...r }] });
  ok(!mk({ id: 'stair.pitch.max', op: '>=', unit: 'deg', value: 42 }).ok && !mk({ id: 'stair.pitch.max', op: '<=', unit: 'mm', value: 42 }).ok && mk({ id: 'stair.pitch.max', op: '<=', unit: 'deg', value: 42 }).ok, 'stair.pitch.max: a minimum or a length unit is refused, degrees accepted');
  ok(!mk({ id: 'fire.travel.route.max', op: '<=', unit: 'pct', value: 5 }).ok && !mk({ id: 'access.door.width.min', op: '<=', unit: 'mm', value: 800 }).ok && !mk({ id: 'access.ramp.gradient.max', op: '<=', unit: 'mm', value: 8 }).ok, 'travel, door width and ramp rules refuse a wrong unit or operator');
  ok(!mk({ id: 'stair.rise2going.range', op: 'between', unit: 'mm', min: 700, max: 550 }).ok, 'a 2R + G range with min above max is refused');

  console.log('== FX.722 stair pitch and 2R + G');
  const stair = (riser, tread) => [{ kind: 'straight', width: 1000, railings: 'none', layout: { riser, tread } }];
  const rowsOf = (st, prof) => C.stairRows(st, prof, { whereOf: () => 'Stair' });
  const by = (rows, id) => rows.find((r) => r.id === id);
  let rs = rowsOf(stair(175, 250), eng);
  ok(by(rs, 'stair.pitch.max').ok === true && Math.abs(by(rs, 'stair.pitch.max').found - Math.atan2(175, 250) * 180 / Math.PI) < 1e-9 && by(rs, 'stair.rise2going.range').found === 600 && by(rs, 'stair.rise2going.range').ok === true, 'pass: rise 175, going 250 = pitch 35.0 degrees, 2R + G 600');
  rs = rowsOf(stair(220, 220), eng);
  ok(by(rs, 'stair.pitch.max').ok === false && Math.abs(by(rs, 'stair.pitch.max').found - 45) < 1e-9 && by(rs, 'stair.riser.max').ok === true && by(rs, 'stair.tread.min').ok === true && by(rs, 'stair.rise2going.range').ok === true, 'fail: rise 220 with going 220 = 45 degrees is over 42, though rise, going and 2R + G (660) each meet');
  rs = rowsOf(stair(150, 220), eng);
  ok(by(rs, 'stair.rise2going.range').found === 520 && by(rs, 'stair.rise2going.range').ok === false && by(rs, 'stair.pitch.max').ok === true, 'fail: rise 150, going 220 = 2R + G 520 is under 550');
  rs = rowsOf(stair(200, 300), eng);
  ok(by(rs, 'stair.rise2going.range').found === 700 && by(rs, 'stair.rise2going.range').ok === true, 'edge: 2R + G of exactly 700 meets');
  rs = rowsOf(stair(0, 250), eng);
  ok(by(rs, 'stair.pitch.max').ok === null && by(rs, 'stair.rise2going.range').ok === null, 'a stair with no rise worked out: not checked, never failed');
  ok(C.regsSchedule(rowsOf(stair(220, 220), eng), eng, { fmtLen: (v) => v + ' mm', t: (k, v) => k + (v ? JSON.stringify(v) : '') }).rows.some((r) => /42°/.test(r[3 + 1 - 1 + 1] || '') || /42/.test(r.join(' '))), 'the schedule writes the pitch limit');

  console.log('== FX.722 accessible access: door clear width, threshold, ramp gradient');
  const wall = { id: 'w1', storey: 's1', a: [0, 0], b: [10000, 0], t: 100 };
  const door = (guid, width, sill = 0) => ({ kind: 'door', wall: 'w1', offset: 1000, width, height: 2100, guid, sill });
  const snapD = { walls: [wall], openings: [door('dnarrow', 700), door('dwide', 926), door('draised', 926, 25), door('dupper', 926, 3000)] };
  const ar = C.accessRows(snapD, [], eng, { levelName: () => 'L1' });
  const aw = (g, id) => ar.find((r) => r.ref === g && r.id === id);
  ok(aw('dnarrow', 'access.door.width.min').ok === false && Math.abs(aw('dnarrow', 'access.door.width.min').found - 649.2) < 1e-6, 'fail: a 700 mm leaf is about 649 mm clear, under 750');
  ok(aw('dwide', 'access.door.width.min').ok === true && Math.abs(aw('dwide', 'access.door.width.min').found - 875.2) < 1e-6, 'pass: a 926 mm leaf is about 875 mm clear');
  ok(aw('dwide', 'access.threshold.max').ok === true && aw('draised', 'access.threshold.max').ok === false && aw('draised', 'access.threshold.max').found === 25, 'threshold: level passes, a 25 mm step fails the 15 mm limit');
  ok(aw('dupper', 'access.threshold.max').ok === null, 'a door standing on an upper level floor (sill 3000) is not a threshold: not worked out, not failed');
  ok(ar.length === 8 && ar.every((r) => r.kind === 'door' && r.unit === 'mm'), 'two rows per door, door rows, in mm (the same row shape every kind uses)');
  const ramp = (slope, extra = {}) => ({ guid: 'r' + slope, storey: 's1', slope, shape: 'straight', innerSlope: 0, ...extra });
  const rr = C.accessRows({ walls: [], openings: [] }, [ramp(12), ramp(20), ramp(10), ramp(15, { shape: 'curved', innerSlope: 9 })], eng, { levelName: () => 'L1' });
  const rg = (g) => rr.find((r) => r.ref === g);
  ok(rg('r12').ok === true && Math.abs(rg('r12').found - 100 / 12) < 1e-9 && rg('r20').ok === true, 'ramp: 1 in 12 meets the 1 in 12 limit exactly, 1 in 20 meets');
  ok(rg('r10').ok === false && Math.abs(rg('r10').found - 10) < 1e-9 && rg('r15').ok === false && Math.abs(rg('r15').found - 100 / 9) < 1e-9 && rg('r10').kind === 'ramp' && rg('r10').unit === 'pct', 'ramp: 1 in 10 fails; a curved ramp counts its steeper inner edge (1 in 9)');
  ok(C.accessRows(snapD, [], null).length === 0 && C.accessRows(snapD, [], profOf({ ...PK('us-irc-2021.json') })).length === 0, 'no pack, or a pack without these rules: no rows');

  console.log('== FX.722 escape travel distance (direct and along the route)');
  const poly = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const rm = (poly_) => ({ poly: poly_, area: (poly_[1][0] - poly_[0][0]) * (poly_[2][1] - poly_[1][1]) });
  const A = rm(poly(0, 0, 4000, 5000)), B = rm(poly(4000, 0, 10000, 5000));
  const loops = new Map([['s1', { rooms: [A, B] }]]);
  const walls = [{ id: 'wm', storey: 's1', a: [4000, 0], b: [4000, 5000], t: 100 }, { id: 'we', storey: 's1', a: [10000, 0], b: [10000, 5000], t: 100 }];
  const doorsT = [{ kind: 'door', wall: 'wm', offset: 2000, width: 900, guid: 'dmid', height: 2100, sill: 0 }, { kind: 'door', wall: 'we', offset: 2000, width: 1000, guid: 'dext', height: 2100, sill: 0 }];
  const spaces = [{ storey: 's1', seed: [2000, 2500], guid: 'roomA', name: 'Office A', number: '1' }, { storey: 's1', seed: [7000, 2500], guid: 'roomB', name: 'Office B', number: '2' }];
  const snapT = { walls, openings: doorsT, derived: { spaces } };
  const dist = T.travelDistances(snapT, loops, []).res;
  const near = (a, b) => Math.abs(a - b) < 0.5;
  const dA = Math.hypot(10000, 2500 - 0), dB = Math.hypot(6000, 2500);
  ok(near(dist.get('roomB').direct, dB) && near(dist.get('roomB').route, dB), 'room B (next to the exit): direct and route are both ' + Math.round(dB) + ' mm, the far corner to the exit door');
  ok(near(dist.get('roomA').direct, dA), 'room A: direct is the straight line from its far corner to the exit door (' + Math.round(dA) + ' mm), through the wall');
  const viaMid = Math.hypot(4000, 5000 - 2450) + Math.hypot(6000, 2500 - 2450);
  ok(near(dist.get('roomA').route, viaMid) && dist.get('roomA').route > dist.get('roomA').direct, 'room A: the route goes through the door between the rooms (' + Math.round(viaMid) + ' mm) and is longer than the direct line');
  const rowsT = (prof) => T.travelRows(snapT, loops, [], prof, { levelName: () => 'L1' });
  const rt = rowsT(eng), tr = (g, id) => rt.find((r) => r.ref === g && r.id === id);
  ok(rt.length === 4 && ['roomA', 'roomB'].every((g) => tr(g, 'fire.travel.route.max').ok === true && tr(g, 'fire.travel.direct.max').ok === true), 'pass: England 18 m route and 12 m direct limits, both rooms meet');
  const tight = withRules([{ id: 'fire.travel.route.max', op: '<=', unit: 'mm', value: 10000, label: 'route' }, { id: 'fire.travel.direct.max', op: '<=', unit: 'mm', value: 10000, label: 'direct' }]);
  const rt2 = rowsT(tight), tr2 = (g, id) => rt2.find((r) => r.ref === g && r.id === id);
  ok(tr2('roomA', 'fire.travel.route.max').ok === false && tr2('roomA', 'fire.travel.direct.max').ok === false && tr2('roomB', 'fire.travel.route.max').ok === true && tr2('roomB', 'fire.travel.direct.max').ok === true, 'fail: a 10 m limit flags room A (route and direct) and not room B');
  const direct11 = withRules([{ id: 'fire.travel.direct.max', op: '<=', unit: 'mm', value: 10300, label: 'direct' }]);
  const rt3 = rowsT(direct11);
  ok(rt3.length === 2 && rt3.find((r) => r.ref === 'roomA').ok === false && rt3.find((r) => r.ref === 'roomB').ok === true, 'edge: a direct limit of 10.3 m is just under room A (' + Math.round(dA) + ' mm); only the rules the pack has are checked');
  const snapNoExit = { ...snapT, openings: [doorsT[0]] };
  const rn = T.travelRows(snapNoExit, loops, [], eng);
  ok(rn.every((r) => r.ok === null && r.found === null), 'no exit on the storey: every room is "not worked out", none failed');
  const withStair = T.travelDistances(snapNoExit, loops, [{ storey: 's1', start: [9000, 2500] }]).res;
  ok(near(withStair.get('roomB').direct, Math.hypot(5000, 2500)) && withStair.get('roomA').route !== null, 'the foot of a stair on the storey counts as an exit (room B direct ' + Math.round(withStair.get('roomB').direct) + ' mm)');
  const snapUp = { ...snapT, derived: { spaces: [...spaces, { storey: 's2', seed: [2000, 2500], guid: 'roomUp', name: 'Office up', number: '3' }] } };
  const loopsUp = new Map([['s1', { rooms: [A, B] }], ['s2', { rooms: [A] }]]);
  ok(T.travelRows(snapUp, loopsUp, [], eng).filter((r) => r.ref === 'roomUp').every((r) => r.ok === null) && T.travelRows(snapUp, loopsUp, [], eng).filter((r) => r.ref === 'roomA').every((r) => r.ok === true), 'a room on a storey with no exit is not worked out; the storey below is unaffected');
  ok(T.travelRows(snapT, loops, [], null).length === 0 && T.travelRows(snapT, loops, [], profOf(PK('gb-sct-building-regs.json'))).length === 0, 'no pack, or a pack with no travel rule (Scotland draft): no rows');
}

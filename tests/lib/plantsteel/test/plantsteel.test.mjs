// SPDX-License-Identifier: Apache-2.0
/** lib/plantsteel/test/plantsteel.test.mjs: the plant steel generator (0.13 FX.745). Numbers worked by hand, said beside each check.  node lib/plantsteel/test/plantsteel.test.mjs */
import { RULES, KINDS, defaults, clean, build, cutList, cutListCsv, platformEdges, countMembers, rule } from '../plantsteel.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);
const plate = (name) => { const m = /^PL([\d.]+)x([\d.]+)$/.exec(name); return m ? { kind: 'PL', mass: (+m[1] / 1000) * (+m[2] / 1000) * 7850, width: +m[2], depth: +m[1] } : null; };
const SEC = { HEA200: { mass: 42.3, width: 200, depth: 190 }, IPE300: { mass: 42.2, width: 150, depth: 300 }, IPE200: { mass: 22.4, width: 100, depth: 200 }, 'SHS80x80x5.0': { mass: 11.6, width: 80, depth: 80 }, IPE240: { mass: 30.7, width: 120, depth: 240 }, IPE160: { mass: 15.8, width: 82, depth: 160 },
  'CHS42.4x3.2': { mass: 3.09, width: 42.4, depth: 42.4 }, 'SHS40x40x4.0': { mass: 4.39, width: 40, depth: 40 } };
const profileOf = (n) => SEC[n] || plate(n);
const keys = (r) => [...r.members.map((m) => m.key), ...r.parts.map((p) => p.key)];

// the rules say where each number came from
for (const r of Object.values(RULES)) ok(r.cite.length > 0 && r.cite.every((c) => c.ref && c.says && ['primary', 'secondary', 'unverified'].includes(c.checked)), r.id + ': every rule cites its source and how it was checked');
ok(RULES['us-osha-1910'].cite.every((c) => c.checked === 'primary'), 'OSHA: read in the regulation itself');
ok(RULES['iso-14122'].cite.every((c) => c.checked === 'unverified'), 'ISO 14122: shown as unverified');
near(RULES['us-osha-1910'].guard.top, 1066.8, 1e-9, 'OSHA guard top 42 in'); near(RULES['us-osha-1910'].guard.opening, 482.6, 1e-9, 'OSHA opening 19 in');
near(RULES['us-osha-1910'].ladder.fallProtectionOver, 7315.2, 1e-9, 'OSHA 24 ft'); near(RULES['us-osha-1910'].ladder.clearWidth, 406.4, 1e-9, 'OSHA 16 in rung width');
ok(rule('nope').id === 'us-osha-1910', 'an unknown rule id falls back to the default');

// every kind: default record is clean, and a record with a number out of range is refused
for (const k of KINDS) ok(clean(defaults(k)) !== null, k + ': defaults are clean');
ok(clean({ ...defaults('rack'), width: 50 }) === null, 'rack width 50 mm is refused');
ok(clean({ ...defaults('rack'), bays: [] }) === null, 'a rack with no bays is refused');
ok(clean({ kind: 'nope' }) === null && clean(null) === null, 'unknown kind and null are refused');
ok(clean({ ...defaults('rack'), tiers: [{ z: 100 }] }) === null, 'a tier under 500 mm is refused');

// rack: 4 bays -> 5 frames. 10 columns; 2 tiers x 5 beams = 10; longitudinal 2 tiers x 2 sides x 4 bays = 16; braced bay [1], X, 2 sides, 2 levels = 2 x 2 x 2 = 8. 10 + 10 + 16 + 8 = 44
{
  const rec = defaults('rack'), r = build(rec, { profileOf });
  ok(r.members.length === 44 && countMembers(rec) === 44, 'rack: 44 members, got ' + r.members.length);
  const by = (t) => r.members.filter((m) => m.type === t).length;
  ok(by('column') === 10 && by('beam') === 26 && by('brace') === 8, 'rack: 10 columns, 26 beams, 8 braces');
  ok(new Set(r.members.map((m) => m.key)).size === 44, 'rack: keys are unique');
  const c = r.members.find((m) => m.key === 'C-3-B');
  near(c.start[0], 12000, 1e-6, 'C-3-B stands at 2 x 6000 along the rack'); near(c.start[1], 3000, 1e-6, 'C-3-B on the far column line'); near(c.end[2], 6000, 1e-6, 'columns run to the top tier');
  const b = r.members.find((m) => m.key === 'B-T2-3'); near(b.start[2], 6000, 1e-6, 'tier 2 beam at 6000'); near(Math.hypot(b.end[0] - b.start[0], b.end[1] - b.start[1]), 3000, 1e-6, 'tier beam spans the width');
  // 4 bays of 6 m = 24 m x 3 m; kg of the frame: columns 10 x 6000 x 42.3/1000 = 2538
  near(r.members.filter((m) => m.type === 'column').reduce((a, m) => a + 42.3 * (m.end[2] - m.start[2]) / 1000, 0), 2538, 1e-6, 'column mass by hand');
  // an edit of the bays keeps the keys that still exist: bay 6 m -> 5 m changes lengths only
  const r2 = build({ ...rec, bays: [5000, 5000, 5000, 5000] }, { profileOf });
  ok(JSON.stringify(r2.members.map((m) => m.key)) === JSON.stringify(r.members.map((m) => m.key)), 'rack: bays 6 m -> 5 m keeps every key');
  near(r2.members.find((m) => m.key === 'S-T1-A-2').end[0] - r2.members.find((m) => m.key === 'S-T1-A-2').start[0], 5000, 1e-6, 'strut length follows the bay');
  // dropping a bay drops its keys only
  const r3 = build({ ...rec, bays: [6000, 6000, 6000] }, { profileOf });
  ok(r3.members.length === 44 - 2 - 2 - 4 && !r3.members.some((m) => m.key.endsWith('-5-A') && m.key.startsWith('C-')), 'rack: 3 bays: 8 columns, 8 tier beams, 12 struts, 8 braces = 36');
  // a rack at 90 degrees: frame 1 beam runs along -x from the column line
  const q = build({ ...rec, angle: 90 }, { profileOf });
  near(q.members.find((m) => m.key === 'C-2-A').start[1], 6000, 1e-6, 'angle 90: the second frame is 6 m up y');
  // portal moment / fixed base: said, not hidden
  ok(build({ ...rec, portal: 'moment', base: 'fixed' }, { profileOf }).problems.map((p) => p.code).sort().join() === 'fixed-base,moment', 'moment frame and fixed base each raise a note');
  // pattern K and diag: braces per level: diag 1, K 2, X 2
  const nb = (pat) => build({ ...rec, brace: { section: 'SHS80x80x5.0', pattern: pat }, braceSides: 'A' }, { profileOf }).members.filter((m) => m.type === 'brace').length;
  ok(nb('diag') === 2 && nb('K') === 4 && nb('X') === 4, 'brace patterns on one side, two levels: diag 2, K 4, X 4');
  // cantilever on side A, tier 1 only: 5 stubs
  const k = build({ ...rec, cantilever: { side: 'A', length: 1500, tiers: [0] } }, { profileOf });
  ok(k.members.length === 49 && k.members.find((m) => m.key === 'K-T1-3-A').end[1] === -1500, 'cantilever: 5 stubs, 1.5 m out on side A');
  ok(build({ ...rec, columnSection: 'XYZ' }, { profileOf: (n) => (n === 'XYZ' ? null : profileOf(n)) }).problems.some((p) => p.code === 'section'), 'a section the catalogue lacks is a problem');
  const L = cutList(r, { profileOf });
  ok(L.count === 44 && L.rows.length > 4 && L.totalKg > 0, 'cut list counts every member');
  ok(cutListCsv(L).split('\n').length === L.rows.length + 3, 'csv: head, rows, total, trailing newline');
}

// platform: 2 x 1 cells of 3 m. Main beams: 2 lines x 2 bays = 4; joists: 3 x-lines x 1 bay = 3; corner columns 4 -> 11 members; 2 deck panels
{
  const rec = defaults('platform'), r = build(rec, { profileOf });
  ok(r.members.length === 11 && r.parts.length === 2, 'platform: 11 members, 2 deck panels');
  const g = build({ ...rec, columns: 'grid' }, { profileOf });
  ok(g.members.length === 4 + 3 + 6, 'grid columns: 6 columns');
  ok(build({ ...rec, columns: 'none' }, { profileOf }).problems.some((p) => p.code === 'no-columns'), 'no columns is said');
  // grating panel = plate of equal weight: 30 x 3 / 30 = 3 mm; width 3000 - 20 = 2980
  ok(r.parts[0].profileName === 'PL3x2980', 'grating deck: equal-weight plate PL3x2980, got ' + r.parts[0].profileName);
  const ch = build({ ...rec, deck: { ...rec.deck, kind: 'chequer', t: 6 } }, { profileOf });
  ok(ch.parts[0].profileName === 'PL6x2980' && ch.parts[0].role === 'Chequer plate', 'chequer deck: PL6x2980');
  near(ch.parts[0].start[2], 3000 + 3, 1e-9, 'deck plate centre at the top of steel + t/2');
  // openings: one cell fully under an opening drops its panel (3000 x 3000 at 0,0 covers cell 1); a part-cover raises a problem
  const o1 = build({ ...rec, openings: [{ x: 0, y: 0, w: 3000, h: 3000 }] }, { profileOf });
  ok(o1.parts.length === 1, 'an opening over a whole cell removes its panel');
  const o2 = build({ ...rec, openings: [{ x: 1000, y: 1000, w: 500, h: 500 }] }, { profileOf });
  ok(o2.parts.length === 2 && o2.problems.some((p) => p.code === 'opening-partial'), 'an opening inside a cell is said, the panel stays');
  const sw = build({ ...rec, joist: 'x' }, { profileOf });
  ok(sw.members.length === 11 && sw.members.some((m) => m.key === 'PM-1-1' && Math.abs(m.end[1] - m.start[1]) > 100), 'joists along x: the main beams run along y');
  const e = platformEdges(rec);
  near(e[0].len, 6000, 1e-9, 'edge 0 is 6000 long'); near(e[1].len, 3000, 1e-9, 'edge 1 is 3000'); near(e[0].a[2], 3006, 1e-9, 'edges are at the deck top');
  ok(e[0].n[1] === -1 && e[1].n[0] === 1, 'outward normals');
  near(platformEdges({ ...rec, angle: 90 })[0].b[1], 6000, 1e-6, 'angle 90 turns the platform');
}

// guard around the default platform. Perimeter 6+3+6+3 = 18 m; posts at most 1500 apart: edges 4+2+4+2 segments -> 12 posts after the shared corners are counted once.
// parts: 12 posts + 4 top rails + 4 toe plates + 8 intermediate rails (midrail + knee rail) = 28
{
  const plat = clean(defaults('platform')), lookup = (id) => (id === 'w1' ? { kind: 'platform', rec: plat } : null); lookup.all = () => [];
  const rec = { ...defaults('guard'), host: { plant: 'w1', edges: [0, 1, 2, 3] } };
  const r = build(rec, { profileOf, lookup });
  ok(r.parts.length === 28, 'guard: 28 parts, got ' + r.parts.length);
  ok(r.parts.filter((p) => p.role === 'Rail post').length === 12 && r.parts.every((p) => p.markAs === 'hr'), 'guard: 12 posts, all marked hr');
  const top = r.parts.find((p) => p.key === 'g1s1rail');
  near(top.start[2], 3006 + 1066.8 - 21.2, 1e-6, 'top rail centre: deck + 42 in - half the rail');
  // openings: (1066.8 - 42.4 - 100 - 2 x 42.4) / 3 = 279.87 mm clear, under the 19 in = 482.6 mm limit
  near(r.stats.opening, 279.9, 0.05, 'clear opening by hand'); ok(!r.problems.some((p) => p.code === 'opening'), 'no opening problem');
  // no knee rail: (1024.4 - 100 - 42.4) / 2 = 441.0 still under 482.6
  const nk = build({ ...rec, kneeRail: false }, { profileOf, lookup });
  near(nk.stats.opening, 441, 0.05, 'one midrail: 441 mm'); ok(nk.parts.length === 28 - 4, 'no knee rail: 24 parts');
  // a rail at 1200 is over 42 in + 3 in = 1143 mm: said
  ok(build({ ...rec, top: 1200 }, { profileOf, lookup }).problems.some((p) => p.code === 'rail-height'), 'top rail over the 45 in limit is a problem');
  // a 60 mm toe plate is under 3.5 in = 88.9 mm
  ok(build({ ...rec, toePlate: 'PL5x60' }, { profileOf, lookup }).problems.some((p) => p.code === 'toe-height'), 'a toe plate under 3.5 in is a problem');
  // a ladder on edge 0 at 1500 makes a gap of the clear width + 200 = 650: edge 0 is split into [0,1175] and [1825,6000]
  const lad = { ...defaults('ladder'), host: { plant: 'w1', edge: 0, at: 1500 } };
  const lk2 = (id) => lookup(id); lk2.all = () => [{ id: 'w2', kind: 'ladder', rec: clean(lad) }];
  const g2 = build(rec, { profileOf, lookup: lk2 });
  ok(g2.parts.some((p) => p.key === 'g1s2rail'), 'a ladder opens its edge of the guard'); near(g2.parts.find((p) => p.key === 'g1s1rail').end[0], 1175, 1e-6, 'gap starts at 1175');
  ok(!build({ ...rec, host: { plant: 'zz', edges: [0] } }, { profileOf, lookup }).parts.length, 'a guard whose platform is gone makes nothing and says so');
  // ISO set: post spacing 1500 and 100 mm toe plate, under its own rule and unverified
  const iso = build({ ...rec, rule: 'iso-14122', postSpacingMax: 3000 }, { profileOf, lookup });
  ok(iso.parts.filter((p) => p.role === 'Rail post').length === 12, 'ISO caps post spacing at 1500 whatever the record says');
}

// ladder: 3000 high, rung pitch 300 -> 10 rungs at exactly 300; two stiles; OSHA pitch range 254..355.6
{
  const rec = { ...defaults('ladder'), top: { p: [0, 0, 3000], n: [0, -1] }, bottomZ: 0 };
  const r = build(rec, { profileOf });
  ok(r.parts.length === 12 && r.stats.rungs === 10 && r.stats.pitch === 300, 'ladder: 10 rungs at 300, 2 stiles');
  ok(!r.problems.length, 'ladder: a clean default has no problems, got ' + JSON.stringify(r.problems));
  const stile = r.parts.find((p) => p.key === 'stileL');
  near(stile.end[2] - stile.start[2], 3000 + 1066.8, 1e-6, 'stiles rise 42 in above the landing');
  near(stile.start[1], -230, 1e-6, 'stiles stand the step-across distance out from the edge (n = -y)');
  near(r.parts.find((p) => p.key === 'rung10').start[2], 3000, 1e-6, 'top rung at the landing');
  ok(!build({ ...rec, rungPitch: 450 }, { profileOf }).problems.some((p) => p.code === 'pitch'), 'a 450 mm target is held to the rule: 3000 / 355.6 -> 9 rungs at 333.3, no problem');
  near(build({ ...rec, rungPitch: 450 }, { profileOf }).stats.pitch, 333.3, 0.05, '3000 / 9');
  ok(build({ ...rec, rungPitch: 450, rule: 'iso-14122' }, { profileOf }).stats.rungs === 10, 'ISO caps the pitch at 300: 10 rungs');
  const deck = build({ ...rec, top: { p: [0, 0, 3006], n: [0, -1] } }, { profileOf });
  ok(deck.stats.rungs === 10 && deck.stats.pitch === 300.6, 'a landing 6 mm higher (a deck on the steel) still takes 10 rungs at 300.6: ' + deck.stats.rungs + ' at ' + deck.stats.pitch);
  ok(build({ ...rec, rungPitch: 150, clearWidth: 450 }, { profileOf }).stats.rungs === 20, 'a 150 target: 20 rungs');
  ok(build({ ...rec, rungPitch: 450 }, { profileOf }).problems.length === 0, 'no problems');
  ok(build({ ...rec, clearWidth: 380 }, { profileOf }).problems.some((p) => p.code === 'clear-width'), '380 mm is under 16 in = 406.4');
  ok(build({ ...rec, stepAcross: 100 }, { profileOf }).problems.some((p) => p.code === 'step-across'), '100 mm is under 7 in = 177.8');
  ok(build({ ...rec, stepAcross: 400 }, { profileOf }).problems.some((p) => p.code === 'step-across'), '400 mm is over 12 in = 304.8');
  // 24 ft = 7315.2 mm: 8 m needs fall protection, said as a note; a cage alone is not accepted by this rule
  const tall = build({ ...rec, top: { p: [0, 0, 8000], n: [0, -1] }, cage: 'on' }, { profileOf });
  ok(tall.problems.some((p) => p.code === 'fall-protection' && p.note) && tall.problems.some((p) => p.code === 'cage-alone'), 'over 24 ft: fall protection note, a cage alone is said not to do');
  ok(!build({ ...rec, top: { p: [0, 0, 7000], n: [0, -1] } }, { profileOf }).problems.some((p) => p.code === 'fall-protection'), 'under 24 ft: no note');
  ok(r.parts.every((p) => p.markAs === 'ld'), 'ladder parts are marked ld');
  const cg = build({ ...rec, cage: 'on' }, { profileOf });
  ok(cg.stats.cage === true && cg.parts.some((p) => p.role === 'Cage hoop') && cg.parts.some((p) => p.role === 'Cage bar'), 'a cage adds hoops and bars');
  // ISO (unverified): pitch 300 is inside 225..300, so 10 rungs; 2800 high would need 10 rungs at 280
  const iso = build({ ...rec, rule: 'iso-14122' }, { profileOf });
  ok(iso.stats.rungs === 10 && iso.parts.some((p) => p.role === 'Cage hoop'), 'ISO set: 10 rungs, cage on by default');
  ok(build({ ...rec, rule: 'iso-14122', rungPitch: 320 }, { profileOf }).problems.some((p) => p.code === 'pitch') === false && build({ ...rec, rule: 'iso-14122', rungPitch: 320 }, { profileOf }).stats.rungs === 10, 'ISO: 320 target -> ceil(3000/320) = 10 rungs at 300 (inside the range)');
}
// determinism: the same record gives the same keys
{
  const a = keys(build(defaults('platform'), { profileOf })).join(), b = keys(build(clean(defaults('platform')), { profileOf })).join();
  ok(a === b, 'build is a pure function of the record');
}
console.log(`plantsteel: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

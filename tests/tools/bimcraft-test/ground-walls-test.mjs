/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ground-walls-test.mjs — 0.15 MW.688: the ground along outside walls (ground-walls.js). DOM-free, plain data:
 *   node tools/bimcraft-test/ground-walls-test.mjs
 * A 9 x 6 m house with 200 mm walls, one closed room; every expected number is worked out beside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/bimcraft/dev');
const mod = (f) => import(path.join(APP, f));
const G = await mod('ground-walls.js'), DC = await mod('design-checks.js');
let good = 0, bad = 0;
const ok = (c, label, d) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== undefined ? ' ' + JSON.stringify(d).slice(0, 600) : '')); };
const near = (a, b, e = 0.6) => a !== null && Math.abs(a - b) <= e;

const wall = (guid, a, b, extra = {}) => ({ guid, storey: 1, a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), t: 200, base: 0, height: 2700, elev: 0, baseOffset: 0, bottom: null, building: 'B', ...extra });
const walls = [wall('s', [0, 0], [9000, 0]), wall('e', [9000, 0], [9000, 6000]), wall('n', [9000, 6000], [0, 6000]), wall('w', [0, 6000], [0, 0])];
const rooms = [{ storey: 1, poly: [[100, 100], [8900, 100], [8900, 5900], [100, 5900]], holes: [] }];
const limits = DC.cleanLimits({}).values;
const run = (ground, extra = {}) => G.runGroundWalls({ walls, rooms, ground: (s, x, y) => ground(x, y), limits, ...extra });
const row = (r, g) => r.rows.find((x) => x.guid === g);
const kinds = (r, g) => r.findings.filter((f) => f.guids[0] === g).map((f) => f.kind).sort().join();
const fig = (r, g, k, id) => r.findings.find((f) => f.guids[0] === g && f.kind === k)?.figures.find((x) => x.id === id)?.value;

console.log('== the limits');
ok(limits.groundStep === 500 && limits.groundBuried === 0 && limits.groundHang === 300 && limits.groundRise === 20, 'starting figures 500 / 0 / 300 / 20', limits);
ok(DC.cleanLimits({ groundStep: 50 }).problems[0]?.field === 'groundStep', 'a spacing under 100 mm is refused');

console.log('== flat ground 200 mm under the floor: nothing flagged, four walls');
let r = run(() => -200);
ok(r.rows.length === 4 && !r.findings.length && r.counted.walls === 4, 'every outside wall listed, no finding', r.findings);
ok(row(r, 's').samples.length === 19 && row(r, 's').samples[1].s === 500, '9 m at 500 mm: 19 heights, ends included');
ok(row(r, 's').side === 'bottom' && row(r, 'e').side === 'right' && row(r, 'n').side === 'top' && row(r, 'w').side === 'left', 'the side of the plan each wall faces', r.rows.map((x) => x.side));

console.log('== ground sloping up to the east: -203 up to x = 4500, then 0.112 a mm');
const slope = (x) => -203 + Math.max(0, x - 4500) * 0.112;
r = run((x) => slope(x));
// the east wall's face + 10: x = 9110 → -203 + 4610 * 0.112 = 313.32; 1 m further out x = 10110 → 425.32
ok(near(row(r, 'e').max, 313.32) && near(row(r, 'e').min, 313.32), 'east wall: ground 313 above the floor all along', row(r, 'e'));
ok(kinds(r, 'e') === 'groundburied,groundfall' && near(fig(r, 'e', 'groundburied', 'aboveFloor'), 313.32) && near(fig(r, 'e', 'groundburied', 'alongWall'), 6000), 'east: buried all 6 m, and the ground slopes to it', kinds(r, 'e'));
ok(near(fig(r, 'e', 'groundfall', 'rise'), 112), 'rise 112 over the 1 m');
ok(kinds(r, 'w') === '' && near(row(r, 'w').max, -203), 'west wall: 203 below, under the 300 gap: nothing', row(r, 'w'));
ok(row(r, 's').ends[0] < row(r, 's').ends[1] && near(row(r, 's').min, -203), 'south wall: the grades climb from end to end', row(r, 's').ends);
ok(kinds(r, 's').includes('groundburied'), 'south wall: buried towards its east end');

console.log('== the ground lowered along the west wall: hanging');
r = run((x) => (x < 1000 ? -900 : -200));
ok(kinds(r, 'w') === 'groundhang' && near(fig(r, 'w', 'groundhang', 'gap'), 900) && r.findings.find((f) => f.guids[0] === 'w').level === 'act', 'west: hanging by 900', r.findings);
ok(row(r, 'e').status.length === 0, 'east wall untouched');
ok(run((x) => (x < 1000 ? -900 : -200), { foundations: new Set([1]) }).findings.find((f) => f.guids[0] === 'w').level === 'look', 'with a foundation on the level it is "look at", not "act on"');
// a wall whose bottom line steps down to -950 is not hanging over the same ground
const stepped = G.runGroundWalls({ walls: walls.map((w) => (w.guid === 'w' ? { ...w, bottom: [[0, -950], [6000, -950]] } : w)), rooms, ground: (s, x) => (x < 1000 ? -900 : -200), limits });
ok(!stepped.findings.some((f) => f.guids[0] === 'w' && f.kind === 'groundhang') && row(stepped, 'w').baseMin === -950, 'a base that follows the ground does not hang');

console.log('== no ground, partly off the ground, picked walls, upper walls');
r = run(() => null);
ok(r.rows.length === 4 && r.counted.noground === 4 && !r.findings.length && row(r, 's').min === null, 'off the ground: listed, nothing found');
r = run((x) => (x > 8000 ? null : -200));
ok(row(r, 'e').min === null && row(r, 's').missing > 0 && row(r, 's').min === -200, 'partly off the ground: what there is, and the count of points with none', row(r, 's').missing);
r = run(() => -200, { picked: new Set(['n']) });
ok(r.rows.length === 1 && r.rows[0].guid === 'n', 'only the picked wall');
const upper = walls.map((w) => ({ ...w, guid: 'u' + w.guid, storey: 2, elev: 3000, external: true }));   // no closed rooms up there: the file says they are outside walls
r = G.runGroundWalls({ walls: [...walls, ...upper], rooms, ground: (s) => (s === 2 ? -3200 : -200), limits });
ok(r.rows.length === 4 && r.counted.upper === 4, 'the walls above the ground floor are left out', r.counted);
r = G.runGroundWalls({ walls: [...walls, ...upper], rooms, ground: (s) => (s === 2 ? 500 : -200), limits });
ok(r.rows.length === 8 && kinds(r, 'ue') === 'groundburied', 'an upper wall the ground reaches is listed, and not called hanging', kinds(r, 'ue'));

// the south wall drawn the other way round (clockwise): the same heights, still left to right from outside
const flipped = G.runGroundWalls({ walls: walls.map((w) => (w.guid === 's' ? { ...w, a: w.b, b: w.a } : w)), rooms, ground: (s, x) => slope(x), limits });
ok(row(flipped, 's').ends[0] === row(run((x) => slope(x)), 's').ends[0] && row(flipped, 's').samples[0].s === 0 && row(flipped, 's').side === 'bottom', 'a wall drawn the other way reads the same from outside', row(flipped, 's').ends);

console.log('== the CSV and the drawing');
r = run((x) => slope(x));
const csv = G.groundCsv(r.rows, { head: ['wall', 'level', 'id', 'along', 'ground', 'base', 'over', 'out', 'finding'], num: (v) => String(Math.round(v)), name: () => '=HYPERLINK("x")', level: () => 'L1', found: (q) => q.status.join(' ') });
const lines = csv.trim().split('\r\n');
ok(lines.length === 1 + r.rows.reduce((n, q) => n + q.samples.length, 0), 'one line a height');
ok(lines[1].startsWith('"\'=HYPERLINK') && lines[1].includes(',-203,0,-203,'), 'a formula in a name is quoted off; negative numbers stay numbers', lines[1]);
const S = G.profileScale(row(r, 's'));
ok(S.x(0) === 8 && S.x(9000) === 292 && S.y(S.hi) === 8 && S.y(S.lo) === 82 && S.lo <= -203 && S.hi >= 301, 'the drawing fits its box', S);

console.log('== the words');
const LANG = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const used = [...fs.readFileSync(path.join(APP, 'ground-walls-ui.js'), 'utf8').matchAll(/t\('(dc\.[a-z_.]+)'/g)].map((m) => m[1]).filter((k) => !k.endsWith('.'));
const need = [...used, 'dc.group.ground', 'dc.see.ground', ...['top', 'bottom', 'left', 'right'].map((s) => 'dc.gw.side.' + s), ...['buried', 'hang', 'fall', 'ok'].map((s) => 'dc.gw.flag.' + s),
  ...['along', 'ground', 'base', 'out'].map((s) => 'dc.gw.col.' + s), ...['wall', 'level', 'id', 'along', 'ground', 'base', 'overbase', 'out', 'finding'].map((s) => 'dc.gw.csv.' + s),
  ...['groundburied', 'groundhang', 'groundfall'].flatMap((k) => ['dc.f.' + k + '.title', 'dc.f.' + k + '.why']), ...['above_floor', 'gap', 'rise', 'along_wall'].map((k) => 'dc.fig.' + k),
  ...['step', 'buried', 'hang', 'rise'].map((k) => 'dc.limit.ground_' + k)];
ok(need.every((k) => typeof LANG[k] === 'string'), 'every word is in en.json', need.filter((k) => typeof LANG[k] !== 'string'));
for (const k of ['groundburied', 'groundhang', 'groundfall']) ok(DC.basisOf(k, {}).kind === 'ours' && DC.DESIGN_FIELDS.includes(DC.BASIS_FIELD[k]), k + ' rests on our starting figure');

console.log('\nground along walls: ' + good + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * print-spools.mjs — the person's spool list and the color matching of a 3MF (0.16 MW.1446), Node only; also threeMF's colorMap.
 *   node tools/modelcraft-test/print-spools.mjs
 */
import { cleanSpools, spoolsCsv, readSpoolsCsv, deltaE2000, colorGap, nearest, snapColors, spoolColor, SNAP_LIMIT, SPOOL_MAX } from '../../public_html/assets/apps/modelcraft/dev/print-spools.js';
import { threeMF } from '../../public_html/assets/apps/modelcraft/dev/print3d.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' — ' + JSON.stringify(a));

// the published test data of the color-difference formula (Sharma, Wu, Dalal): Lab 1, Lab 2, the difference to 4 decimals
for (const [a, b, want] of [
  [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
  [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412], [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1],
  [[50, 0, 0], [50, -1, 2], 2.3669], [[50, -1, 2], [50, 0, 0], 2.3669],
  [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792], [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
  [[50, -0.001, 2.49], [50, 0.0009, -2.49], 4.8045], [[50, -0.001, 2.49], [50, 0.0011, -2.49], 4.7461],
  [[50, 2.5, 0], [50, 0, -2.5], 4.3065], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[50, 2.5, 0], [61, -5, 29], 22.8977],
  [[50, 2.5, 0], [56, -27, -3], 31.903], [[50, 2.5, 0], [58, 24, 15], 19.4535],
  [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.263],
  [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373], [[90.8027, -2.0831, 1.441], [91.1528, -1.6435, 0.0447], 1.4441],
  [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
]) ok(Math.abs(deltaE2000(a, b) - want) < 5e-5, `CIEDE2000 ${a} ${b}: ${deltaE2000(a, b).toFixed(4)} want ${want}`);

ok(colorGap('#336699', '#336699') === 0 && Math.abs(colorGap('#000000', '#ffffff') - 100) < 0.01, 'same color 0, black to white 100');
eq([spoolColor('D0302A'), spoolColor('#d0302a'), spoolColor('208, 48, 42'), spoolColor('256,0,0'), spoolColor('red')], ['#d0302a', '#d0302a', '#d0302a', null, null], 'color forms');

const spools = cleanSpools([{ name: 'Signal red', color: '#D0302A' }, { name: 'Jet black', color: '101010', maker: 'M', material: 'PLA' }, { name: 'no', color: 'nope' }, null, 5]);
eq(spools.map((s) => [s.name, s.color]), [['Signal red', '#d0302a'], ['Jet black', '#101010']], 'bad lines dropped, colors lower case');
ok(new Set(spools.map((s) => s.id)).size === 2 && cleanSpools('x').length === 0 && cleanSpools(Array.from({ length: SPOOL_MAX + 5 }, () => ({ color: '#000000' }))).length === SPOOL_MAX, 'ids unique, not a list, at most 1000');
const long = cleanSpools([{ id: 'a b', name: 'n'.repeat(200), maker: 'm'.repeat(99), color: '#000000' }])[0];
ok(long.name.length === 80 && long.maker.length === 40 && long.id === 's1', 'lengths and a bad id');

const head = ['Name', 'Color', 'Maker', 'Material'];
const odd = cleanSpools([{ name: '=1+1', color: '#112233' }, { name: 'a "b", c; d', color: '#445566', material: '@x' }, { name: '-minus', color: '#778899' }]);
const csv = spoolsCsv(odd, head);
ok(csv.startsWith('\ufeffName,Color,Maker,Material\r\n') && csv.includes("\r\n'=1+1,#112233") && csv.includes("'-minus") && csv.includes("'@x"), 'BOM, CRLF, formula guard: ' + JSON.stringify(csv));
eq(readSpoolsCsv(csv).map((s) => [s.name, s.color, s.material]), odd.map((s) => [s.name, s.color, s.material]), 'round trip');
eq(readSpoolsCsv('Farbe;Name\r\n', ['Name', 'Farbe']), [], 'a head alone');
eq(readSpoolsCsv('Farbe;Name\n#ff0000;Rot\n', ['Name', 'Farbe']).map((s) => [s.name, s.color]), [['Rot', '#ff0000']], 'semicolon, the app’s head words, any order');
eq(readSpoolsCsv('Red,ff0000\nGreen,0,255,0,Mk,PLA\nBlue,"0,0,255"\nbad,zz\n').map((s) => [s.name, s.color, s.maker]), [['Red', '#ff0000', ''], ['Green', '#00ff00', 'Mk'], ['Blue', '#0000ff', '']], 'no head, three color forms');
eq([readSpoolsCsv(''), readSpoolsCsv('"unclosed'), readSpoolsCsv('\u0000\u0001,,,\n')], [[], [], []], 'bad input');

ok(nearest('#d0302a', spools).word === 'same' && nearest('#c0392b', spools).spool.name === 'Signal red' && nearest('#2b5fbd', spools).word === 'far' && nearest('#000000', []) === null, 'nearest');
ok(SNAP_LIMIT === 6 && nearest('#c0392b', spools, { limit: 0.5 }).word === 'far', 'limit option');
const list = ['#c0392b', '#d0302a', '#2b5fbd', '#121212'].map((color) => ({ color, n: 1 }));
const snap = snapColors(list, spools);
eq(snap.map, { '#c0392b': '#d0302a', '#121212': '#101010' }, 'map');
eq([snap.names, snap.left, snap.joined], [{ '#d0302a': 'Signal red', '#101010': 'Jet black' }, ['#2b5fbd'], [['#c0392b', '#d0302a']]], 'names, left, joined');
const hand = snapColors(list, spools, { all: false, picks: { '#2b5fbd': spools[1].id } });
eq([hand.map, hand.left], [{ '#2b5fbd': '#101010' }, []], 'a pick alone');

// threeMF: the color map moves colors, names and filament numbers follow the written color
const mesh = { positions: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10], indices: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3], colors: ['#c0392b', '#d0302a', '#2b5fbd', '#2b5fbd'] };
const xml = (o) => new TextDecoder().decode(threeMF(mesh, o));
const bases = (x) => [...x.matchAll(/<base name="([^"]*)" displaycolor="(#[0-9A-F]{6})FF"/g)].map((m) => m[1] + '=' + m[2]);
eq(bases(xml({ colorMap: { '#c0392b': '#d0302a' }, colorNames: { '#d0302a': 'Signal red' } })), ['Signal red=#D0302A', '#2b5fbd=#2B5FBD'], 'joined in the file');
ok(xml({}) === xml({ colorMap: null }) && xml({}) === xml({ colorMap: {} }), 'no map: the file as before');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

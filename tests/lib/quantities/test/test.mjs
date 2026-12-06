#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * node lib/quantities/test/test.mjs — the measuring rules and a type's takeoff data (BK.11, BK.84, BK.40; session bk-quantities-10).
 * Every expected value is worked out in the comment beside it. Also checks the apps' copies are byte-equal and that the rule each
 * app shows is the rule written here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES, RULE_VERSION, ruleText, measure, wallSide, outlineArea, finishFaces, addMeasures } from '../rules.js';
import { cleanTypeData, rateQuantity, rateAmount, unitText, mortarText, rateText, amountText, RATE_BASES } from '../typedata.js';
import { cleanFinishes } from '../finishes.js';
import { stripsFor, cutPlan, cleanRolls } from '../rolls.js';
import { CURTAIN_DEFAULTS, cleanCurtainSettings, cleanCurtains, groupRods, curtainFor, blindFor, curtainRows, choiceFor } from '../curtains.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
let pass = 0, fail = 0;
const ok = (c, label, detail = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && detail !== '' ? ' (' + JSON.stringify(detail) + ')' : '')); };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const adds = (m) => near(m.gross - m.deductions, m.net, 1e-6);

console.log('== the rules as written');
ok(RULE_VERSION === 1 && ['wall.side', 'floor', 'finish.wall', 'finish.ceiling'].every((k) => RULES[k] && RULES[k].id === k && /^Gross: .+ Deductions: .+ Net: .+/.test(RULES[k].text)), 'four rules, each states gross, deductions and net');
ok(ruleText('wall.side') === RULES['wall.side'].text && ruleText('nothing') === '', 'ruleText gives the sentence, nothing for an unknown id');
ok(Object.isFrozen(RULES) && Object.isFrozen(RULES.floor), 'the rules cannot be changed by a host');
ok(!/—/.test(Object.values(RULES).map((r) => r.text).join(' ')), 'plain wording, no em dashes');

console.log('== measure');
let m = measure(100, 30);
ok(m.gross === 100 && m.deductions === 30 && m.net === 70, '100 less 30 = 70');
m = measure(100, [30, 20, 5]);
ok(m.deductions === 55 && m.net === 45, 'a list of deductions: 30 + 20 + 5 = 55, net 45');
m = measure(100, 250);
ok(m.net === 0 && m.deductions === 100 && adds(m), 'more taken out than there is: net 0, deductions capped at the gross, still adds up');
m = measure(-5, 3);
ok(m.gross === 0 && m.net === 0 && m.deductions === 0, 'a negative gross is nothing');
m = measure(100, [NaN, -4, Infinity, 10]);
ok(m.deductions === 10 && m.net === 90, 'a deduction that is not a positive finite number is ignored');

console.log('== one face of a wall');
// 5000 x 2700 = 13 500 000 mm2; a 900 x 2100 door = 1 890 000; net 11 610 000
m = wallSide({ length: 5000, height: 2700, openings: [{ id: 7, width: 900, height: 2100 }] });
ok(m.gross === 13500000 && m.deductions === 1890000 && m.net === 11610000, 'wall 5000 x 2700 with a 900 x 2100 door: 13 500 000 gross, 1 890 000 out, 11 610 000 net', m);
m = wallSide({ length: 5000, height: 2700, openings: [{ id: 7, width: 900, height: 2100 }, { id: 7, width: 900, height: 2100 }] });
ok(m.deductions === 1890000, 'the same opening listed twice (same id) is deducted once', m);
m = wallSide({ length: 5000, height: 2700, openings: [{ id: 7, width: 900, height: 2100 }, { id: 8, width: 1200, height: 1200 }] });
ok(m.deductions === 1890000 + 1440000 && m.net === 13500000 - 3330000, 'a door and a window: 1 890 000 + 1 440 000 = 3 330 000 out');
m = wallSide({ length: 5000, height: 2700, gross: 15000000, openings: [{ area: 1000000 }] });
ok(m.gross === 15000000 && m.net === 14000000, 'a shaped wall: its real face (given) wins over length x height; an opening may be given as an area');
m = wallSide({ length: 1000, height: 1000, openings: [{ width: 100, height: 100 }, { width: 100, height: 100 }] });
ok(m.deductions === 20000, 'two openings without ids are two openings');
m = wallSide({});
ok(m.gross === 0 && m.net === 0, 'nothing in, nothing out');

console.log('== outlines with cut-outs');
m = outlineArea(20e6, [1e6, 0.5e6]);
ok(m.gross === 20e6 && m.deductions === 1.5e6 && m.net === 18.5e6, 'a 20 m2 floor with 1 m2 and 0.5 m2 openings: 18.5 m2 net');
ok(outlineArea(5, 2).net === 3 && outlineArea(5).net === 5, 'one cut-out as a number; none at all');
m = addMeasures([measure(10, 2), measure(20, 5), null]);
ok(m.gross === 30 && m.deductions === 7 && m.net === 23 && adds(m), 'measures add up: 30 gross, 7 out, 23 net');

console.log('== the faces of a wall type that carry a finish');
const L = (mat, fn, core = false, extra = {}) => ({ mat, t: 12, function: fn, core, kind: 'material', ...extra });
let f = finishFaces([L('siding', 'finish'), L('osb', 'substrate'), L('studs', 'structure', true), L('gypsum', 'finish')]);
ok(f.length === 2 && f[0].mat === 'siding' && f[0].side === 'exterior' && f[1].mat === 'gypsum' && f[1].side === 'interior' && f[1].index === 3, 'siding outside the core, gypsum inside it: two faces');
f = finishFaces([L('brick', 'finish'), { mat: 'air', t: 25, function: 'finish', kind: 'cavity', core: false }, L('block', 'structure', true), L('membrane', 'membrane', false, { t: 0 }), L('plaster', 'finish')]);
ok(f.length === 2 && f.map((x) => x.mat).join() === 'brick,plaster', 'a cavity and a membrane are not finishes');
ok(finishFaces([L('concrete', 'structure', true)]).length === 0 && finishFaces(null).length === 0, 'a bare structural wall has no finish; no layers, no faces');
ok(finishFaces([L('tile', 'finish', false, { t: 0 })]).length === 0, 'a finish with no thickness is not measured');

console.log('== a type\'s takeoff data');
let c = cleanTypeData({ unit: { name: ' Clay brick ', length: 222, height: 73, width: 106 }, mortar: { name: 'Class II', joint: 10 }, rate: { amount: 450, currency: 'zar', basis: 'm2' } });
ok(!c.errors.length && c.data.unit.name === 'Clay brick' && c.data.unit.length === 222 && c.data.mortar.joint === 10 && c.data.rate.currency === 'ZAR' && c.data.rate.basis === 'm2', 'a full entry is kept, name trimmed, currency in capitals', c);
ok(cleanTypeData(undefined).data === null && cleanTypeData({}).data === null && cleanTypeData({ unit: { name: '' }, mortar: {}, rate: {} }).data === null && !cleanTypeData({ unit: { name: '' } }).errors.length, 'nothing entered = no data, no error');
c = cleanTypeData({ unit: { name: 'Block' } });
ok(c.data && c.data.unit.name === 'Block' && c.data.unit.length === undefined && !c.data.rate, 'a name alone is enough; the rest stays absent');
const err = (i) => cleanTypeData(i).errors;
ok(err({ unit: { length: 200 } }).includes('unit_name'), 'a size without a name is refused');
ok(err({ unit: { name: 'B', length: NaN } }).includes('unit_size') && err({ unit: { name: 'B', height: -1 } }).includes('unit_size') && err({ unit: { name: 'B', width: 6000 } }).includes('unit_size') && err({ unit: { name: 'B', length: '222' } }).includes('unit_size'), 'a size that is not a length from 0 to 5000 mm is refused, never dropped (NaN, negative, too large, a text)');
ok(err({ mortar: { joint: 10 } }).includes('mortar_name') && err({ mortar: { name: 'M', joint: 500 } }).includes('mortar_joint'), 'mortar: a name is needed, the joint is 0 to 100 mm');
ok(err({ rate: { amount: 5, currency: 'rand', basis: 'm2' } }).includes('rate_currency') && err({ rate: { amount: -1, currency: 'USD', basis: 'm2' } }).includes('rate_amount') && err({ rate: { amount: 5, currency: 'USD', basis: 'yd2' } }).includes('rate_basis') && err({ rate: { currency: 'USD', basis: 'm2' } }).includes('rate_amount'), 'rate: amount 0 or more, a three-letter currency code, a known basis');
ok(err('x').includes('format') && err([1]).includes('format') && cleanTypeData({ rate: { amount: NaN, currency: 'USD', basis: 'm2' } }).data === null, 'a wrong shape is an error and gives no data');
ok(cleanTypeData({ mortar: { name: 'M', joint: 0 } }).data.mortar.joint === undefined, 'a joint of 0 means not given');
ok(RATE_BASES.join() === 'm2,ft2,m,ft,each', 'the five bases');

console.log('== rate times the measured quantity');
// net 11 610 000 mm2 = 11.61 m2; x 450 = 5224.50
ok(rateAmount({ amount: 450, currency: 'ZAR', basis: 'm2' }, { netArea: 11610000 }) === 5224.5, '450 per m2 x 11.61 m2 = 5224.50');
// 11 610 000 mm2 / 92 903.04 = 124.9690... ft2; x 4 = 499.876... → 499.88
ok(rateAmount({ amount: 4, currency: 'USD', basis: 'ft2' }, { netArea: 11610000 }) === 499.88, '4 per ft2 x 124.969 ft2 = 499.88');
ok(rateAmount({ amount: 30, currency: 'EUR', basis: 'm' }, { length: 18000 }) === 540 && rateAmount({ amount: 10, currency: 'USD', basis: 'ft' }, { length: 3048 }) === 100 && rateAmount({ amount: 75, currency: 'USD', basis: 'each' }, { count: 4 }) === 300, 'per metre, per foot, per wall');
ok(rateAmount(null, { netArea: 1 }) === null && rateAmount({ amount: 5, basis: 'acre' }, {}) === null, 'no rate, no amount');
ok(near(rateQuantity('ft2', { netArea: 92903.04 }), 1) && rateQuantity('m2', { netArea: 2e6 }) === 2 && rateQuantity('x', {}) === 0, 'the quantity a rate multiplies');
const d = cleanTypeData({ unit: { name: 'Clay brick', length: 222, height: 73, width: 106 }, mortar: { name: 'Class II', joint: 10 }, rate: { amount: 450, currency: 'ZAR', basis: 'm2' } }).data;
ok(unitText(d) === 'Clay brick, 222 mm x 73 mm x 106 mm' && mortarText(d) === 'Class II, 10 mm' && rateText(d.rate) === '450.00 ZAR / m²' && amountText(5224.5, 'ZAR') === '5224.50 ZAR', 'the readings for a table cell', [unitText(d), mortarText(d), rateText(d.rate)]);
ok(unitText(null) === '' && mortarText({}) === '' && rateText(null) === '' && amountText(null, 'USD') === '', 'nothing entered reads as empty');

console.log('== one copy, and the rule the apps show is the rule written here');
for (const app of ['bimcraft', 'takeoffcraft']) for (const file of ['rules.js', 'typedata.js']) {
  const a = fs.readFileSync(path.join(ROOT, 'lib/quantities', file)), p = path.join(ROOT, 'public_html/assets/apps', app, 'dev/quantities', file);
  ok(fs.existsSync(p) && fs.readFileSync(p).equals(a), app + '/dev/quantities/' + file + ' is byte-equal to lib/quantities/' + file);
}
const en = JSON.parse(fs.readFileSync(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/lang/en.json'), 'utf8'));
for (const k of Object.keys(RULES)) ok(en['qty.rule.' + k] === RULES[k].text, 'BimCraft shows the "' + k + '" rule word for word (lang/en.json qty.rule.' + k + ')');
const src = (app, file) => fs.readFileSync(path.join(ROOT, 'public_html/assets/apps', app, 'dev', file), 'utf8');
ok(/wallSide\(/.test(src('bimcraft', 'model-walls.js')) && /wallSide\(/.test(src('bimcraft', 'wall-shape.js')) && /outlineArea\(/.test(src('bimcraft', 'model-slabs.js')) && /outlineArea\(/.test(src('bimcraft', 'model-floors.js')), 'BimCraft\'s IFC quantity writers (walls, shaped walls, floors, ceilings, drawn floors) call the rule');
ok(/wallSide\(/.test(src('bimcraft', 'model-schedule.js')) && /outlineArea\(/.test(src('bimcraft', 'quantity-schedules.js')), 'BimCraft\'s schedules call the rule');
ok(/outlineArea\(/.test(src('takeoffcraft', 'geom.js')) && /wallSide\(/.test(src('takeoffcraft', 'model.js')), 'TakeoffCraft\'s area marks and wall areas call the rule');

console.log('== MW.53 wallpaper in rolls');
// room 4.00 x 3.00 m, 2.60 m high: walls 4000 (door 900 x 2100 at 1000), 3000 (window 1200 x 1200, sill 900, at 1000), 4000, 3000
const room = { key: 'r1', height: 2600, edges: [
  { wall: 'w1', length: 4000, openings: [{ offset: 1000, width: 900, sill: 0, height: 2100, door: true }] },
  { wall: 'w2', length: 3000, openings: [{ offset: 1000, width: 1200, sill: 900, height: 1200, door: false }] },
  { wall: 'w3', length: 4000, openings: [] }, { wall: 'w4', length: 3000, openings: [] }] };
const mk = (repeat, match) => ({ id: 'p', name: 'Paper', kind: 'sheet', rolls: { width: 530, length: 10050, repeat, match, trim: 100 } });
let st = stripsFor(room, mk(0, 'none'));
// walk of 14000: ceil(14000 / 530) = 27 strips; strip 2 [1060,1590] lies wholly in the door [1000,1900]; strip 10 [5300,5830] in the window [5000,6200]
ok(st.columns === 27 && st.short === 3, '27 strips (ceil(14 / 0.53)), 3 short pieces', [st.columns, st.short]);
ok(st.strips.filter((x) => x.kind === 'full').length === 25 && st.strips.filter((x) => x.kind === 'full').every((x) => x.length === 2700), '25 full strips of 2.70 m (2.60 + 100 mm trim)');
ok(st.strips.find((x) => x.kind === 'above' && x.wall === 'w1').length === 600, 'over the door: 2600 - 2100 + 100 = 600');
ok(st.strips.find((x) => x.kind === 'above' && x.wall === 'w2').length === 600 && st.strips.find((x) => x.kind === 'below').length === 1000, 'window: above 600, below to the sill 900 + 100 = 1000');
let cp = cutPlan(st.strips, mk(0, 'none').rolls);
// 3 full strips per roll (3 x 2700 = 8100; 4 would be 10800): 25 -> 9 rolls; the 3 short pieces (2200 in all) go in the end of roll 1 (1950 left: 600 + 600) and roll 2
ok(cp.ok && cp.count === 9, 'repeat 0: 9 rolls (25 full strips, 3 to a roll, short pieces from offcuts)', cp.count);
ok(cp.ok && near(cp.used, 25 * 2700 + 600 + 600 + 1000) && near(cp.waste, 9 * 10050 - cp.used), 'used = sum of the pieces; waste = rolls x length - used', [cp.used, cp.waste]);
ok(cp.rolls[0].pieces.filter((x) => x.kind !== 'full').length === 2 && cp.rolls[0].pieces.every((x) => x.at >= 0) && cp.rolls[0].pieces[3].at === 2700 * 3 && cp.rolls[0].pieces[3].kind === 'above', 'the door piece is cut from the offcut of roll 1, at 8100');
ok(cp.rolls.every((r) => r.pieces.reduce((a, x) => a + x.length, 0) <= 10050) && cp.rolls.flatMap((r) => r.pieces).length === 28, '28 pieces in all, none over a roll');
ok(JSON.stringify(cutPlan(st.strips, mk(0, 'none').rolls)) === JSON.stringify(cp), 'deterministic: the same strips give the same plan');
st = stripsFor(room, mk(640, 'straight'));
cp = cutPlan(st.strips, mk(640, 'straight').rolls);
ok(cp.ok && cp.rolls[0].pieces.slice(0, 3).map((x) => x.at).join() === '0,3200,6400' && cp.count === 9, 'straight 640: strips start at 0, 3200, 6400 on a roll; still 3 to a roll, 9 rolls', cp.rolls[0].pieces.map((x) => x.at));
ok(cp.rolls.every((r) => r.pieces.every((x) => x.at % 640 === 0)), 'every piece starts on a multiple of the repeat');
st = stripsFor(room, mk(640, 'half'));
cp = cutPlan(st.strips, mk(640, 'half').rolls);
const fulls = cp.rolls.flatMap((r) => r.pieces.filter((x) => x.kind === 'full'));
ok(cp.ok && cp.rolls[0].pieces.slice(0, 3).map((x) => x.at).join() === '0,2880,6080' && cp.rolls[1].pieces.slice(0, 3).map((x) => x.at).join() === '0,2880,5760' && cp.count === 9, 'half-drop: odd strips start 320 after a multiple (roll 1: 0, 2880, 6080 as strip 2 is the door piece; roll 2: 0, 2880, 5760); 9 rolls', cp.rolls.slice(0, 2).map((r) => r.pieces.map((x) => x.at)));
ok(fulls.every((x) => (x.at % 640 === 0) === (x.strip % 2 === 0) && (x.at % 640 === 320) === (x.strip % 2 === 1)), 'half-drop: even strips on a multiple, odd strips half a repeat after one');
// a tile zone over the whole of wall 3: its 4000 mm leave the walk; w1 + w2 are one run, w4 another
st = stripsFor(room, mk(0, 'none'), { zones: [{ from: 0, to: 2600, walls: ['w3'] }] });
ok(st.columns === 20 && !st.strips.some((x) => x.wall === 'w3'), 'a zone over a whole wall: its strips leave the count (w1 + w2 = 7000 -> 14 strips, w4 = 3000 -> 6; 20, not 27)', st.columns);
st = stripsFor(room, mk(0, 'none'), { startEdge: 1 });
ok(st.columns === 27 && st.strips[0].wall === 'w2', 'the start corner is the start of another wall');
st = stripsFor(room, mk(0, 'none'), { zones: [{ from: 0, to: 1000, walls: ['w3'] }] });
ok(st.columns === 27 && st.strips.filter((x) => x.wall === 'w3').every((x) => x.length === 1700), 'a band over part of a wall: the strip is cut to the height left');
ok(cutPlan(stripsFor(room, { rolls: { width: 530, length: 2000, repeat: 0, match: 'none', trim: 100 } }).strips, { width: 530, length: 2000, repeat: 0, match: 'none', trim: 100 }).error?.code === 'roll_short', 'a roll shorter than a strip is refused');
ok(cleanRolls({ width: 0, length: 1 }) === null && cleanRolls({ width: 530, length: 10050, match: 'diag' }) === null && cleanRolls({ width: 530, length: 10050 }).match === 'none', 'cleanRolls: width and length above zero, a known match');
let cf = cleanFinishes({ finishes: [{ id: 'p', name: 'Paper', kind: 'sheet', rolls: { width: 530, length: 10050, repeat: 640, match: 'half', trim: 100 } }, { id: 'q', name: 'Tile', kind: 'tile', tile: { length: 300, width: 300 }, rolls: { width: 1, length: 1 } }, { id: 'r', name: 'Plain', kind: 'sheet' }], rooms: { a: { walls: 'p', start: 2 } } });
ok(cf.doc.finishes[0].rolls.match === 'half' && cf.errors.length === 1 && cf.errors[0].code === 'finish_rolls' && !('rolls' in cf.doc.finishes[1]) && cf.doc.rooms.a.start === 2, 'cleanFinishes keeps rolls on a sheet, names rolls on a tile as wrong, keeps the start edge');
ok(!('rolls' in cleanFinishes({ finishes: [{ id: 'r', name: 'Plain', kind: 'sheet' }] }).doc.finishes[0]), 'a finish without rolls is written as before');

console.log('\n== curtains and blinds (0.13 MW.54)');
// room 2600 high; two windows 1200 wide, 1400 high, sill 900, the second 200 after the first (offset 1400)
const W1 = { key: 'a', offset: 1000, width: 1200, sill: 900, height: 1400 }, W2 = { key: 'b', offset: 2400, width: 1200, sill: 900, height: 1400 };
const CR = { height: 2600 };
let gr = groupRods([W2, W1], {});
ok(gr.length === 1 && gr[0].items.length === 2 && gr[0].items[0].key === 'a', 'gap 200 < shareGap 300: one rod, windows in wall order');
ok(gr[0].rod === 2900, 'shared rod = 1200 + 200 + 1200 + 2 x 150 = 2900', gr[0].rod);
let cu = curtainFor(gr[0], CR, {});
ok(cu.rodHeight === 2400 && cu.drop === 2390, 'rod height 900 + 1400 + 100 = 2400; drop to the floor 2400 - 10 = 2390', [cu.rodHeight, cu.drop]);
ok(cu.widths === 5, 'widths = ceil((2900 x 2 + 2 x 50) / 1400) = ceil(4.21) = 5 (a single curtain keeps 5)', cu.widths);
ok(cu.cut === 2640 && cu.fabric === 13200 && cu.tape === 7000 && cu.hooks === 71, 'cut 2390 + 150 + 100 = 2640; fabric 5 x 2640; tape 5 x 1400; hooks 70 + 1', cu);
ok(curtainFor(gr[0], CR, {}, 2).widths === 6 && curtainFor(gr[0], CR, { pair: true }).widths === 6 && curtainFor(gr[0], CR, { pair: true }).hooks === 86, 'a pair: each panel takes the same widths, 5 rounds to 6 (tape 8400, hooks 84 + 2)');
ok(curtainFor({ ...W1 }, CR, { fabricWidth: 1000, fullness: 1, sideHem: 0 }).widths === 2 && curtainFor({ ...W1 }, CR, { fabricWidth: 1500, fullness: 1, sideHem: 0 }, 2).widths === 2, 'exact fit does not round up (1500 / 1500 = 1); a pair is never fewer than 2');
gr = groupRods([W1, W2], { shareGap: 100 });
ok(gr.length === 2 && gr.every((g) => g.rod === 1500), 'share gap 100: two rods of 1200 + 2 x 150 = 1500', gr.map((g) => g.rod));
ok(groupRods([W1, W2], { shareGap: 200 }).length === 2, 'a gap equal to the share gap does not share');
ok(curtainFor(W1, CR, { end: 'sill' }).drop === 1500 && curtainFor(W1, CR, { end: 'below' }).drop === 1650 && curtainFor(W1, CR, { end: 'below', below: 5000 }).hangsTo === 0, 'ends: sill 2400 - 900 = 1500; below 2400 - 750 = 1650; never below the floor');
ok(curtainFor(W1, { height: 2300 }, {}).rodHeight === 2300, 'the rod is not above the room');
ok(JSON.stringify(blindFor(W1, {})) === '{"width":1190,"drop":1400}', 'blind inside: 1200 - 2 x 5 = 1190 x 1400');
ok(JSON.stringify(blindFor(W1, { blind: { fit: 'over' } })) === '{"width":1300,"drop":1475}', 'blind over: 1200 + 2 x 50 = 1300, 1400 + 75 = 1475');
const D1 = { key: 'd', offset: 100, width: 900, sill: 0, height: 2100, door: true };
ok(choiceFor({}, W1) === 'curtain' && choiceFor({}, D1) === 'none' && choiceFor({ windows: { d: 'blind' } }, D1) === 'blind' && choiceFor({ windows: { a: 'x' } }, W1) === 'curtain', 'default: curtain for a window, none for a door');
const croom = { number: '1', edges: [{ openings: [W1, W2, D1, { ...W1, key: null }] }] };
let rows = curtainRows([croom], { settings: {}, windows: { b: 'both' } });
ok(rows.filter((r) => r.kind === 'curtain').length === 1 && rows.filter((r) => r.kind === 'blind').length === 1 && rows[0].windows.length === 2, 'both = a rod row and a blind row; a door is left out; a window without a key is left out');
rows = curtainRows([croom], { settings: {}, windows: { a: 'none', b: 'none' } });
ok(rows.length === 0, 'a window set to none leaves the list');
let cs = cleanCurtainSettings({ past: -5, above: 'x', end: 'roof', fullness: 0, fabricWidth: 0, hookSpacing: NaN, shareGap: 1e9, pair: 'yes', blind: { fit: 'under', side: -1, inset: 8 } });
ok(cs.past === 150 && cs.above === 100 && cs.end === 'floor' && cs.fullness === 2 && cs.fabricWidth === 1400 && cs.hookSpacing === 100 && cs.shareGap === 300 && cs.pair === false && cs.blind.fit === 'inside' && cs.blind.side === 50 && cs.blind.inset === 8, 'bad settings are the defaults, good ones kept', cs);
ok(cleanCurtainSettings(null).hem === 150 && cleanCurtainSettings({ past: 0 }).past === 0 && Object.isFrozen(CURTAIN_DEFAULTS), 'zero is allowed for a length that may be zero; the defaults cannot be changed');
let cc = cleanCurtains({ settings: { past: 200 }, windows: { a: 'blind', b: 'maybe' } });
ok(cc.doc.settings.past === 200 && cc.doc.windows.a === 'blind' && !('b' in cc.doc.windows) && cc.errors.length === 1 && cc.errors[0].code === 'choice', 'cleanCurtains keeps a good choice and names a bad one');
ok(cleanCurtains({ format: 'other' }).errors[0].code === 'format' && cleanCurtains(5).errors.length === 0, 'a wrong format is refused; not an object is an empty document');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

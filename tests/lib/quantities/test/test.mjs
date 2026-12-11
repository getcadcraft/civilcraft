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

console.log('== grout, adhesive, spacers, offcuts, paint and casings (0.14 MW.220)');
{
  const { roomFinishes, fewestCans, offcutPool, surfaceOf, cleanFinishes: clean } = await import('../finishes.js');
  const { casingsOf, stockPieces, cleanCasings } = await import('../casings.js');
  const { setOut } = await import('../../finishes/tiles.js');
  const R = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
  // 1 x 1 m, 250 mm tiles, 4 mm joint, 8 thick: 4 x 4 tiles (pitch 254; the last column and row are 238).
  // joints: pieces' perimeters 2 x (4 x 988 + 4 x 988) = 15 808, plus the 4000 edge, halved = 9904 mm.
  // grout 9904 x 4 x 8 = 316 928 mm3 = 0.3169 L; x 1.6 = 0.5071 kg. adhesive 1 m2 x 4 = 4 kg. crossings 3 x 3 = 9.
  const tile = { id: 't', name: 'T', kind: 'tile', thickness: 8, tile: { length: 250, width: 250, joint: 4, waste: 0 } };
  const one = surfaceOf(tile, measure(1e6, 0), { outer: R(1000, 1000), setOut });
  ok(near(one.materials.jointLength, 9904, 0.01) && near(one.materials.grout, 316928, 1) && near(one.materials.groutKg, 0.5070848, 1e-5) && one.materials.adhesive === 4 && one.materials.spacers === 9 && one.materials.pack === 100 && !one.materials.estimated, 'hand check: 1 x 1 m of 250 mm tiles with 4 mm joints: 9904 mm of joint, 0.317 L, 0.507 kg, 4 kg adhesive, 9 spacers', one.materials);
  const wider = surfaceOf({ ...tile, tile: { ...tile.tile, joint: 5 } }, measure(1e6, 0), { outer: R(1000, 1000), setOut });
  ok(wider.materials.grout > one.materials.grout, 'a wider joint takes more grout');
  ok(surfaceOf({ ...tile, thickness: 0 }, measure(1e6, 0), { outer: R(1000, 1000), setOut }).materials.grout === null, 'no tile thickness, no grout figure');
  const plainTiles = surfaceOf(tile, measure(1e6, 0), { outer: R(1000, 1000) });
  ok(plainTiles.tiles.whole === one.tiles.whole && plainTiles.tiles.cut === one.tiles.cut && plainTiles.materials.estimated, 'without the set-out handed in the counts are the same and the joints come from the area, marked estimated');
  // 3 x 2 m floor, 300 tiles, 3 mm joint: diagonal uses the one set-out
  const T = { id: 'd', name: 'D', kind: 'tile', thickness: 8, tile: { length: 300, width: 300, joint: 3, waste: 0 } };
  const room = { key: 'r', floor: { outer: R(3000, 2000), holes: [] }, ceiling: null, height: 2700, edges: [] };
  const doc = (tile2, set = {}) => ({ finishes: [tile2], rooms: { r: { floor: tile2.id, ...set } }, zones: [] });
  const straight = roomFinishes(doc(T), [room], { setOut }).rows[0];
  const diag = roomFinishes(doc(T, { pattern: 'diagonal' }), [room], { setOut }).rows[0];
  const ref = setOut({ zone: { s0: 0, s1: 3000, v0: 0, v1: 2000 }, tile: T.tile, setout: { pattern: 'diagonal' } });
  ok(diag.tiles.whole === ref.whole && diag.tiles.cut === ref.cut && diag.tiles.cut > straight.tiles.cut && !diag.tiles.estimated, 'a diagonal floor counts what the diagonal set-out of the same rectangle counts, not the straight counts', [diag.tiles, ref.whole, ref.cut]);
  ok(straight.tiles.saved === undefined && straight.tiles.order === straight.tiles.whole + straight.tiles.cut, 'offcuts off: the row is as it was');
  const O = { ...T, tile: { ...T.tile, offcuts: true } };
  const saved = roomFinishes(doc(O, { pattern: 'diagonal' }), [room], { setOut });
  const sr = saved.rows[0];
  ok(sr.tiles.whole === diag.tiles.whole && sr.tiles.cut === diag.tiles.cut && sr.tiles.saved > 0 && sr.tiles.order === diag.tiles.order - sr.tiles.saved && saved.totals[0].tiles.saved === sr.tiles.saved && saved.totals[0].tiles.order === sr.tiles.order, 'offcuts on: ' + sr.tiles.saved + ' tiles saved of ' + diag.tiles.order, sr.tiles);
  // pool: a 300 tile, 3 joint: a 140 strip leaves 157, which holds another 140 strip but not a 160 one
  ok(offcutPool({ length: 300, width: 300, joint: 3 }).take([{ w: 140, h: 300 }, { w: 140, h: 300 }]) === 1 && offcutPool({ length: 300, width: 300, joint: 3 }).take([{ w: 160, h: 300 }, { w: 140, h: 300 }]) === 0, 'a leftover is used only when it holds the piece with one joint lost to the saw');
  // a 100 x 600 tile: after a 100 x 400 piece a 100 x 197 strip is left; a 197 x 100 piece fits only turned
  const pieces = [{ w: 400, h: 100 }, { w: 90, h: 190 }];
  ok(offcutPool({ length: 600, width: 100, joint: 3 }).take(pieces) === 1 && offcutPool({ length: 600, width: 100, joint: 3, directed: true }).take(pieces) === 0, 'a tile with a marked direction is never turned');
  // paint: 37 m2, 2 coats at 10 m2/L = 7.4 L: fewest cans of 2.5 / 10 = one 10 L; primer 37 / 8 = 4.625 L = one 10 L (one can beats two of 2.5)
  const paint = { id: 'p', name: 'P', kind: 'coat', thickness: 0, coat: { coats: 2, primer: true, cover: 10, primerCover: 8, cans: [2.5, 10], waste: 0 } };
  const ps = surfaceOf(paint, measure(37e6, 0), {});
  ok(near(ps.paint.litres, 7.4) && near(ps.paint.primer, 4.625) && ps.net === 37e6 && JSON.stringify(fewestCans(ps.paint.litres, [2.5, 10])) === '[{"size":10,"n":1}]', 'hand check: 37 m2 at 2 coats = 7.4 L, one 10 L can; primer 4.625 L; the area is untouched', ps.paint);
  ok(JSON.stringify(fewestCans(12, [2.5, 10])) === '[{"size":10,"n":1},{"size":2.5,"n":1}]' && JSON.stringify(fewestCans(7.4, [2.5, 5])) === '[{"size":5,"n":1},{"size":2.5,"n":1}]' && fewestCans(0, [10]).length === 0 && fewestCans(100000, [2.5, 10])[0].n === 10000, 'fewest cans, then least over');
  const walls = { key: 'r', floor: null, ceiling: null, height: 2500, edges: [{ wall: 'w', length: 4000, openings: [{ id: 'o', offset: 1000, width: 900, sill: 0, height: 2100, door: true }] }] };
  const pr = roomFinishes({ finishes: [paint], rooms: { r: { walls: 'p', skirting: { name: 'S', height: 100 } } }, zones: [] }, [walls], {});
  ok(near(pr.totals[0].paint.litres, (4000 * 2500 - 900 * 2100) / 1e6 * 2 / 10) && pr.totals[0].paint.cans.length === 1, 'paint on the walls takes the area with the door already off', pr.totals[0].paint);
  // skirting: 4000 - 900 = 3100; with 60 casings it stops at them: 4000 - 1020 = 2980
  const sk = (casings) => roomFinishes({ finishes: [], rooms: { r: { skirting: { name: 'S', height: 100 } } }, zones: [], ...(casings ? { casings } : {}) }, [walls], {}).rows[0].net;
  ok(sk(null) === 3100 && sk({ width: 60 }) === 2980, 'skirting stops at the opening, or at the casing when casings are counted', [sk(null), sk({ width: 60 })]);
  // casings: door 900 x 2100, casing 60: one face 2 x 2100 + 900 + 120 = 5220; inner wall both = 10 440. Wall 165.1, frame 115: jamb 5100 long, 50.1 wide
  const c = casingsOf([{ id: 1, kind: 'door', width: 900, height: 2100, wall: 165.1, exterior: false }, { id: 2, kind: 'door', width: 800, height: 2100, wall: 114.3, exterior: true }, { id: 3, kind: 'window', width: 1000, height: 1000, wall: 200, exterior: true }], { width: 60, stock: 2400, frame: 115 });
  ok(c.rows.length === 2 && c.rows[0].sides === 2 && c.rows[0].length === 10440 && c.rows[0].jamb.length === 5100 && near(c.rows[0].jamb.width, 50.1) && c.rows[1].sides === 1 && c.rows[1].length === 5120 && c.rows[1].jamb === null, 'an inner door is cased both sides, an outer one inside only; the jamb extension where the wall is thicker than the frame', c.rows);
  // cuts: inner door 2 x (2160, 2160, 1020), outer (2160, 2160, 920): six 2160 legs take six 2400 lengths; 1020 + 1020 and 920 take two more = 8
  ok(c.pieces === 8 && stockPieces([5000], 2400) === 3 && stockPieces([1200, 1200], 2400) === 1, 'stock pieces: longest first, a long piece joined', c.pieces);
  ok(casingsOf([{ id: 3, kind: 'window', width: 1000, height: 1000, wall: 200, exterior: true }], { windows: true }).rows.length === 1 && casingsOf([{ id: 1, kind: 'door', width: 900, height: 2100, wall: 200, exterior: false, frame: 200 }], {}).rows[0].jamb === null && cleanCasings({ width: -1 }) === null, 'windows only when asked; the door\'s own frame depth wins; a wrong width is refused');
  // the document: new fields are kept, an old one comes back without them
  const cl = clean({ finishes: [{ ...O, tile: { ...O.tile, density: 1.7, adhesive: 5, pack: 200, directed: true } }, paint], rooms: { r: { floor: 'd', pattern: 'diagonal' } }, casings: { width: 70, windows: true } });
  ok(!cl.errors.length && cl.doc.finishes[0].tile.offcuts && cl.doc.finishes[0].tile.pack === 200 && cl.doc.finishes[1].coat.primer && cl.doc.rooms.r.pattern === 'diagonal' && cl.doc.casings.width === 70 && cl.doc.casings.stock === 2400, 'the new fields are kept', cl.errors);
  const old = clean({ finishes: [T, { id: 'p', name: 'P', kind: 'coat', thickness: 0 }], rooms: { r: { floor: 'd' } } });
  ok(!('casings' in old.doc) && Object.keys(old.doc.finishes[0].tile).join() === 'length,width,joint,waste' && !('coat' in old.doc.finishes[1]) && Object.keys(old.doc.rooms.r).join() === 'floor', 'a document from before reads as it did');
  ok(clean({ finishes: [{ ...paint, coat: { coats: 0 } }] }).errors[0].code === 'finish_coat' && clean({ finishes: [{ ...T, tile: { ...T.tile, density: -1 } }] }).errors[0].code === 'finish_materials', 'wrong figures are named');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

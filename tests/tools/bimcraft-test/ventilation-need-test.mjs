#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.574: ventilation need per room, what the terminals supply, duct speed against a limit (ventilation-need.js).  node tools/bimcraft-test/ventilation-need-test.mjs */
import path from 'node:path';
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
const V = await import(path.join(APP, 'ventilation-need.js'));
const U = await import(path.join(APP, 'mep-calc-units.js'));
const { sectionLoss } = await import(path.join(APP, 'mep/sizing.js'));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
const sq = (x0, y0, w, h) => [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
const room = { id: 'r1', name: 'Room', level: 'L0', use: 'office', areaM2: 20, volumeM3: 60, poly: sq(0, 0, 5000, 4000) };
const ach2 = { mode: 'ach', ach: 2 }, pp = { mode: 'people', perPersonLps: 10, perM2Lps: 1, areaPerPersonM2: 5 };
const term = (id, p, lps, system = 'supply', extra = {}) => ({ id, p, level: 'L0', lps, system, ...extra });

// 1: 5 x 4 x 3 m at 2 air changes = 120 m3/h = 33.3 L/s
ok(near(V.need(room, ach2).lps, 33.3333, 1e-3), 'acceptance 1: 33.3 L/s', V.need(room, ach2).lps);
// 2: 4 people, 10 L/s each + 1 L/s per m2 = 60
ok(near(V.need({ ...room, people: 4 }, pp).lps, 60, 1e-9), 'acceptance 2: 60 L/s');
ok(near(V.need(room, pp).lps, 4 * 10 + 20, 1e-9) && V.need(room, pp).people === 4, 'people from area / area per person');
const none = V.need(room, { ...pp, areaPerPersonM2: 0 });
ok(none.people === 0 && none.notes.includes('vent.nopeople') && near(none.lps, 20), 'no count and no area per person: 0 people with a note', JSON.stringify(none));
ok(V.need({ ...room, volumeM3: 0 }, ach2).notes.includes('vent.novolume'), 'no volume: a note');
ok(V.need(room, null).notes.includes('vent.norule'), 'no rule: a note');
// 3: one 40 L/s supply terminal: Short by 20; raised to 60: Meets
let r = V.rows([{ ...room, people: 4, use: 'office' }], { office: pp }, [term('t1', [2500, 2000], 40)]);
ok(!r.rows[0].meets && near(r.rows[0].shortLps, 20, 1e-9) && r.totals.short === 1, 'acceptance 3: Short by 20', JSON.stringify(r.rows[0]));
r = V.rows([{ ...room, people: 4, use: 'office' }], { office: pp }, [term('t1', [2500, 2000], 60)]);
ok(r.rows[0].meets && r.rows[0].shortLps === 0 && r.totals.short === 0, 'acceptance 3: 60 L/s meets');
ok(near(r.rows[0].achReached, 60 * 3.6 / 60), 'air changes reached = 3.6 per hour');
// a room with a need and no terminal is short by its whole need
r = V.rows([room], { all: ach2 }, []);
ok(!r.rows[0].meets && near(r.rows[0].shortLps, 33.3333, 1e-3) && r.rows[0].supplyLps === 0, 'no terminal: short by the whole need');
ok(V.rows([room], {}, []).rows[0].meets && V.rows([room], {}, []).rows[0].notes[0] === 'vent.norule', 'no rule row: needs nothing, says so');
// a terminal outside every room; on another level; exhaust apart; return not counted
const T = [term('out', [9000, 9000], 50), term('up', [1000, 1000], 30, 'supply', { level: 'L1' }), term('ex', [1000, 1000], 15, 'exhaust'), term('rt', [1000, 1000], 99, 'return'), term('oa', [1000, 1000], 25, 'outside')];
r = V.rows([room], { all: ach2 }, T);
ok(r.outsideTerminals.includes('out') && r.outsideTerminals.includes('up') && r.rows[0].supplyLps === 25 && r.rows[0].exhaustLps === 15, 'outside / other level / exhaust / return', JSON.stringify([r.outsideTerminals, r.rows[0].supplyLps, r.rows[0].exhaustLps]));
ok(r.totals.levels.L0 && near(r.totals.levels.L0.supply, 25) && near(r.totals.supply, 25), 'totals per level');
// boundary: UNTESTED against real model geometry; here only the rule: the neck decides, else the first room
const a = { ...room, id: 'a' }, b = { ...room, id: 'b', poly: sq(5000, 0, 5000, 4000) };
const edge = V.terminalsIn([a, b], [term('e1', [5000, 2000], 10, 'supply', { neck: [6000, 2000] }), term('e2', [5000, 1000], 7)]);
ok(edge.by.get('b').supply === 10 && edge.by.get('a').supply === 7, 'boundary terminal: neck room, else the first (boundary case untested on a real model)');
// 4: 200 mm round, 100 L/s: about 3.2 m/s; limit 3: over; limit 4: under; no limit: none
const sl = sectionLoss({ q: 100, shape: 'round', w: 200, h: 200, u: 'mm', mat: 'galv' });
const segs = [{ run: 'd1', size: 'Ø200', flow: 0.1, V: sl.V }];
ok(near(sl.V, 3.18, 0.02), 'acceptance 4: about 3.2 m/s', sl.V);
ok(V.ductRows(segs, { supply: 3 })[0].status === 'over' && V.ductRows(segs, { supply: 4 })[0].status === 'under' && V.ductRows(segs, {})[0].status === 'none', 'over / under / none');
ok(near(V.ductRows(segs, { supply: 3 })[0].flowLps, 100, 1e-9), 'duct flow in L/s');
// 5: feet and inches: the same rows in cfm and fpm
ok(U.show('airflow', 33.3333, true) === '71' && U.mark('airflow', true) === 'cfm' && U.show('airspeed', sl.V, true) === '627' && U.mark('airspeed', true) === 'ft/min', 'inch project: cfm and ft/min', U.show('airspeed', sl.V, true));
console.log('ventilation-need: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exitCode = 1;

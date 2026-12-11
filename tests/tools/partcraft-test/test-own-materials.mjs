#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-own-materials.mjs — a person's own material cards (own-materials.js, bom.js card in the part's material, sim.js study material):
 * card checks and ranges, the stiffness direction, curve parsing (tabs, commas, decimal commas), JSON and CSV round trips, a refused import,
 * a part's material with a card and an older one without.   node tools/partcraft-test/test-own-materials.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('FAIL ' + m); } };
const throws = (f) => { try { f(); return null; } catch (e) { return e.message; } };

const OM = await import(DEV + '/own-materials.js');
const BOM = await import(DEV + '/bom.js');
const SIM = await import(DEV + '/sim.js');
const MAT = await import(DEV + '/materials.js');

const base = { name: ' 6082-T6 (supplier sheet) ', density: 2700, E: 68900, nu: 0.33, yield: 250, src: { yield: 'supplier sheet 2026' } };
const c = OM.readCard(base);
ok(c.name === '6082-T6 (supplier sheet)' && c.yield === 250 && c.src.yield === 'supplier sheet 2026', 'card read, name trimmed, source kept');
ok(c.E2 === undefined && OM.studiedNote(c) === '', 'one stiffness: no studied line');
// ranges: refused, and the message names the range
let m = throws(() => OM.readCard({ ...base, density: 0 }));
ok(m !== null, 'density 0 refused');
for (const [k, v] of [['density', 30001], ['E', 0], ['E', 3e6], ['nu', 0.5], ['nu', -0.1], ['yield', 0], ['tensile', 2e5], ['k', 0], ['cp', 0], ['alpha', 1], ['E', NaN], ['E', '200']]) ok(throws(() => OM.readCard({ ...base, [k]: v })) !== null, `${k}=${v} refused`);
ok(throws(() => OM.readCard({ ...base, name: '  ' })) !== null && throws(() => OM.readCard(null)) !== null && throws(() => OM.readCard([])) !== null, 'no name / not a card refused');
// the limits are those of materials.js
ok(MAT.CARD_LIMITS.E[1] === 2e6 && MAT.CARD_LIMITS.density[0] === 1, 'limits shared with materials.js');
ok(OM.readCard({ ...base, density: 1 }).density === 1 && OM.readCard({ ...base, nu: 0.49 }).nu === 0.49 && OM.readCard({ ...base, alpha: 0 }).alpha === 0, 'edge values accepted');

// direction pick
const two = OM.readCard({ ...base, E: 3200, E2: 2400, use: 'across', tensile: 300, k: 0.2, cp: 1500, alpha: 5e-5 });
ok(OM.studiedE(two) === 2400 && OM.studiedE({ ...two, use: 'along' }) === 3200, 'direction pick');
const sm = OM.studyMaterial(two);
ok(sm.E === 2400 && sm.k === 0.2 && sm.tensile === 300 && !!sm.studied, 'study material takes E across');
ok(OM.studyMaterial(OM.readCard({ ...two, use: 'along' })).E === 3200, 'study material takes E along');
const parsed = SIM.readSimStudy ? null : null;
// the study reader keeps what the report prints
const sm2 = OM.studyMaterial({ ...two, src: { E: 'datasheet' } });
ok(sm2.sources && /datasheet/.test(sm2.sources), 'sources text');
const MR = MAT.readMaterial(sm);
ok(MR.E === 2400 && MR.name === two.name, 'readMaterial accepts a study material');

// curve parsing
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok(eq(OM.parseCurve('0\t0\n0.2\t250\n2\t300'), [[0, 0], [0.2, 250], [2, 300]]), 'tabs');
ok(eq(OM.parseCurve('0,0\n0.2,250\n2,300'), [[0, 0], [0.2, 250], [2, 300]]), 'commas');
ok(eq(OM.parseCurve('0;0\n0,2;250\n2;300,5'), [[0, 0], [0.2, 250], [2, 300.5]]), 'semicolons with decimal commas');
ok(eq(OM.parseCurve('0,2\t250\r\n2,5\t300'), [[0.2, 250], [2.5, 300]]), 'tabs with decimal commas, CRLF');
ok(eq(OM.parseCurve('strain %\tstress MPa\n0 0\n1 100'), [[0, 0], [1, 100]]), 'header skipped, spaces');
ok(throws(() => OM.parseCurve('0\t0')) !== null, 'one point refused');
ok(throws(() => OM.parseCurve('0\t0\n0\t5')) !== null, 'strain not rising refused');
ok(throws(() => OM.parseCurve('0\t0\n101\t5')) !== null, 'strain over 100 refused');
ok(throws(() => OM.parseCurve('0\t0\n1\tx')) !== null && throws(() => OM.parseCurve('0\t0\n1\t2\t3')) !== null, 'bad lines refused');
const withCurve = OM.readCard({ ...two, curve: OM.parseCurve('0\t0\n0.2\t250\n1\t280\n2\t300\n5\t310'), src: { density: 'handbook', curve: 'tensile test' } });
ok(withCurve.curve.length === 5, 'five curve points');

// files
const cards = [withCurve, OM.readCard({ name: 'Plain, "quoted"', density: 1200, E: 2000, nu: 0.4, yield: 30, src: { E: 'line1 line2' } }), OM.readCard({ name: '=cmd', density: 1000, E: 1000, nu: 0.3, yield: 10 })];
const j = OM.readFile(OM.toJson(cards));
ok(eq(j.cards, cards) && j.refused.length === 0, 'JSON round trip (curve and sources kept)');
const csv = OM.toCsv(cards), cr = OM.readFile(csv);
ok(cr.refused.length === 0 && cr.cards.length === 3 && cr.cards[0].E2 === 2400 && cr.cards[0].curve === undefined && cr.cards[0].src.density === 'handbook' && cr.cards[1].name === 'Plain, "quoted"' && cr.cards[1].src.E === 'line1 line2', 'CSV round trip (curve left out)');
ok(/^"=cmd"|\n"=cmd"/.test(csv) && !/\n=cmd/.test(csv), 'CSV cell starting with = is quoted');
const bad = OM.toJson([withCurve]).replace('"density": 2700', '"density": 0');
const br = OM.readFile(bad);
ok(br.cards.length === 0 && br.refused.length === 1 && br.refused[0].name === withCurve.name, 'refused import lists the card and why');
const mixed = JSON.stringify({ format: 'partcraft-materials', version: 1, materials: [{ name: 'a', density: 1000, E: 1000, nu: 0.3, yield: 5 }, { name: 'b', density: 'x', E: 1, nu: 0.3, yield: 5 }] });
const mr = OM.readFile(mixed);
ok(mr.cards.length === 1 && mr.refused.length === 1, 'one good, one refused');
ok(throws(() => OM.readFile('{"format":"other"}')) !== null && throws(() => OM.readFile('hello')) !== null && throws(() => OM.readFile('{"format":"partcraft-materials","version":9,"materials":[]}')) !== null, 'whole-file problems throw');
// kept list
const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
OM.saveCards(cards, mem);
ok(eq(OM.loadCards(mem), cards), 'kept list round trip');
mem.d[OM.STORE_KEY] = '[{"name":"x"},' + JSON.stringify(cards[0]) + ']';
ok(OM.loadCards(mem).length === 1, 'a bad kept card is skipped');
ok(OM.putCard(cards, { ...cards[1], yield: 31 }).length === 3 && OM.putCard(cards, { ...cards[1], name: 'New' }).length === 4 && OM.putCard(cards, { ...cards[1], name: 'Renamed' }, cards[1].name)[1].name === 'Renamed', 'putCard replaces by name or adds');

// a part's material
const pm = OM.partMaterial(withCurve);
ok(Math.abs(pm.density - 2.7) < 1e-12 && pm.card.name === withCurve.name, 'part material density in g/cm³');
const rd = BOM.readMaterial(JSON.parse(JSON.stringify(pm)));
ok(eq(rd.card, withCurve) && rd.name === withCurve.name, 'part file keeps the card');
const old = BOM.readMaterial({ name: 'Aluminium', density: 2.7 });
ok(old.card === undefined && old.density === 2.7, 'an older part material still reads');
const broken = BOM.readMaterial({ name: 'X', density: 3, card: { name: 'X', density: 0 } });
ok(broken.card === undefined && broken.density === 3, 'a bad card is dropped, the plain material stays');
ok(BOM.presetOf(pm) === -1, 'a card at a preset density is not that preset');
// study reader keeps the notes
const rs = SIM.readSimStudy ? SIM.readSimStudy({ ...SIM.newSimStudy(), material: sm2 }) : null;
ok(!rs || (rs.material.sources === sm2.sources && rs.material.studied === sm2.studied && rs.material.E === 2400), 'a study keeps the material notes');

console.log(`own materials: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);

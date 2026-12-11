#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-erection-tower-showcase.mjs — a bigger erection-movie demo than make-erection-showcase.mjs (owner 2026-12-06, showcase loops):
 * a made-up three-storey steel frame, 5 × 3 bays, with braced end bays and one example crane (made-up chart, not a real crane's).
 * Writes the DetailCraft file and the movie file into fixtures/showcase. Built ONCE; refuses to overwrite without --force.
 *   node tools/detailcraft-test/make-erection-tower-showcase.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/detailcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const out = path.join(ROOT, 'fixtures/showcase');
const FILE = path.join(out, 'detailcraft-erection-tower.detailcraft.json'), MOVIE = path.join(out, 'detailcraft-erection-tower-movie.html');
if (fs.existsSync(FILE) && !process.argv.includes('--force')) { console.log('already built: ' + FILE); process.exit(0); }
(await load('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Model, gridsFromSpacings, pointAt } = await load('model.js'), { build } = await load('build.js'), Mk = await load('marks.js'), E = await load('erection.js'), { erectionHtml } = await load('erection-html.js');

const NAME = 'Three-storey frame', X = ['1', '2', '3', '4', '5', '6'], Y = ['A', 'B', 'C', 'D'], L = ['Level 1', 'Level 2', 'Level 3', 'Roof'];
const m = new Model();
m.change('Three-storey frame', (tx) => {
  tx.setName(NAME);
  tx.setGrids(gridsFromSpacings(X.join(' '), '6000 6000 6000 6000 6000', Y.join(' '), '6000 6000 6000'));
  tx.setLevels(L.map((name, i) => ({ name, z: i * 4000 })));
  const s = tx.s, at = (y, x, l) => pointAt(s, y, x, L[l]);
  for (let l = 1; l < L.length; l++) {
    for (const y of Y) for (const x of X) tx.addMember({ type: 'column', profile: 'W12x50', start: at(y, x, l - 1), end: at(y, x, l) });
    for (const y of Y) for (let i = 0; i + 1 < X.length; i++) tx.addMember({ type: 'beam', profile: 'W16x26', start: at(y, X[i], l), end: at(y, X[i + 1], l) });
    for (const x of X) for (let j = 0; j + 1 < Y.length; j++) tx.addMember({ type: 'beam', profile: 'W16x26', start: at(Y[j], x, l), end: at(Y[j + 1], x, l) });
    for (const y of ['A', 'D']) for (const [a, b] of [['1', '2'], ['6', '5']]) tx.addMember({ type: 'brace', profile: 'HSS4x4x1/4', start: at(y, a, l - 1), end: at(y, b, l) });
  }
  tx.s.erection = E.cleanSetup({ cranes: [{ id: 'c1', name: 'Example crane (made-up chart)', at: [15000, -9000], hookHeight: 26000,
    chart: [{ radius: 10, kg: 12000 }, { radius: 18, kg: 7000 }, { radius: 26, kg: 4500 }, { radius: 40, kg: 2500 }] }] });
});
fs.writeFileSync(FILE, m.toJSON());
const b = build(m.state), pl = E.plan(m.state, b, Mk.markParts(b, {}), m.state.erection);
fs.writeFileSync(MOVIE, erectionHtml({ title: NAME, data: E.movieData(pl, { title: NAME }) }));
console.log(pl.picks.length + ' lifts, ' + Math.round(pl.summary.minutes) + ' minutes; over ' + pl.summary.over + ', high ' + pl.summary.high);

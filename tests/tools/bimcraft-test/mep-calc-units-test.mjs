#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.269: the units of the Calculations pane in an inch project (mep-calc-units.js) and the Problems' words.  node tools/bimcraft-test/mep-calc-units-test.mjs */
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
const U = await import(APP + '/mep-calc-units.js');
const PR = await import(APP + '/mep/problems-mep.js');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(b));

for (const kind of Object.keys(U.KINDS)) {
  for (const typed of ['1', '12.5', '1500', '0.08']) {
    const si = U.read(kind, typed, true);
    ok(U.field(kind, si, true) === typed, kind + ': typed ' + typed + ' comes back as typed', U.field(kind, si, true));
    ok(U.read(kind, typed, false) === Number(typed) && U.field(kind, Number(typed), false) === typed, kind + ': a metric project takes ' + typed + ' as it is');
  }
  ok(Number.isNaN(U.read(kind, 'abc', true)) && Number.isNaN(U.read(kind, '', true)), kind + ': words and nothing are no number');
  ok(U.show(kind, NaN, true) === '—', kind + ': no number shows a dash');
}
ok(near(U.read('airspeed', '1500', true), 7.62), '1500 ft/min is 7.62 m/s', U.read('airspeed', '1500', true));
ok(near(U.read('airspeed', '1,500', true), 7.62), '1,500 is fifteen hundred');
ok(near(U.read('airflow', '800', true), 377.55795456), '800 cfm in L/s');
ok(near(U.read('waterflow', '60', true), 3.785411784), '60 gpm is one US gallon a second');
ok(near(U.read('waterspeed', '10', true), 3.048), 'ft/s');
ok(near(U.read('airpressure', '1', true), 249.0889), '1 in. w.g.');
ok(near(U.read('friction', '1', true), 249.0889 / 30.48), '1 in. w.g. per 100 ft in Pa/m');
ok(near(U.read('pressure', '1', true), 6.894757293168361), 'psi');
ok(near(U.read('size', '14', true), 355.6), 'inches');
ok(U.field('friction', 0.8, true) === '0.09789' && U.field('airspeed', 7.5, true) === '1476', 'a converted default is shown short', U.field('friction', 0.8, true));
ok(U.show('airflow', 377.55795456, true) === '800' && U.show('airflow', 377.55795456, false) === '377.6', 'the same flow reads 800 cfm or 377.6 L/s');
ok(U.ductSizeText({ shape: 'rect', w: 355.6, h: 254, label: '356×254' }, true) === '14×10', 'a rectangular duct in inches');
ok(U.ductSizeText({ shape: 'rect', w: 356, h: 254, label: '356×254' }, true) === '14×10', 'a size stored to the millimeter still reads whole inches');
ok(U.ductSizeText({ shape: 'round', w: 304.8, flex: true, label: 'Ø305 flex' }, true) === 'Ø12 flex', 'a round flexible duct');
ok(U.ductSizeText({ shape: 'rect', w: 350, h: 250, label: '350×250' }, false) === '350×250', 'a metric project keeps the section label');

// the Problems' words follow the project; a metric project reads as before
const res = { segs: [{ id: 'a', run: 'r', status: 'small', size: '14×10', flow: 0.37755795456, V: 7.62, rate: 1.2, needDeMm: 406.4 }], terminals: [], cycles: [], unreached: [], opts: { method: 'friction', rate: 0.8, vmax: 7.5, maxAspect: 4 } };
const imp = PR.ductProblems(res, { imperial: true })[0], met = PR.ductProblems(res)[0];
ok(/800 cfm at 1500 ft\/min/.test(imp.text) && /16 in\./.test(imp.text) && !/L\/s|m\/s| mm/.test(imp.text), 'duct Problem in inch words', imp.text);
ok(imp.req.unit === 'in. w.g./100 ft' && near(imp.req.value, 0.1, 0.05), 'its limit is in the same units', JSON.stringify(imp.req));
ok(/377\.6 L\/s at 7\.62 m\/s/.test(met.text) && /406 mm/.test(met.text) && met.req.unit === 'Pa/m' && met.req.value === 0.8, 'duct Problem in a metric project', met.text);
const pipes = { segs: [], loads: [{ key: 'k', label: 'Sink', short: true, reached: true, path: [], leftKpa: 68.94757293168361, dpKpa: 6.894757293168361 }], cycles: [], unreached: [], opts: { vmax: 2.4, minKpa: 137.89514586336722 } };
const pp = PR.pipeProblems(pipes, { imperial: true })[0];
ok(/10 psi left .* 1 psi of loss; 20 psi is needed/.test(pp.text), 'pipe pressure Problem in psi', pp.text);
console.log(`mep calc units: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

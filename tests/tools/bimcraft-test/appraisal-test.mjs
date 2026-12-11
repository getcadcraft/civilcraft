/* SPDX-License-Identifier: Apache-2.0 */
/**
 * appraisal-test.mjs: the development appraisal's sums, areas and CSV (0.14 MW.132; dev/appraisal.js), DOM-free:
 *   node bin/test-bimcraft.mjs --appraisal
 * The figures in the checks are invented for the test and worked by hand in the comments; the app ships none.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function appraisalMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const near = (a, b, e = 1e-6) => a !== null && a !== undefined && Math.abs(a - b) <= e;
  const A = await import(path.join(APP, 'appraisal.js'));

  console.log('== the sums');
  const areas = [{ use: 'Flats', gross_m2: 1000, net_m2: 800 }];
  const rates = { flats: { build_per_m2: 2000, sale_per_m2: 4000 } };
  const deal = { land: 500000, fees_pct: 10, contingency_pct: 5, finance_pct: 6, months: 18 };
  // build 1000 x 2000 = 2 000 000; value 800 x 4000 = 3 200 000; fees 200 000; contingency 100 000; C = 2 300 000
  // r = 0.06 x 1.5 = 0.09; finance (500 000 + 1 150 000) x 0.09 = 148 500; cost 2 948 500; profit 251 500
  // break-even (3 200 000 - 2 300 000 x 1.045) / 1.09 = 796 500 / 1.09 = 730 733.944954…
  let r = A.appraise({ areas, rates, ...deal });
  ok(near(r.build, 2000000) && near(r.value, 3200000) && near(r.fees, 200000) && r.other === 0 && near(r.contingency, 100000), 'build, value, fees, other, contingency', r);
  ok(near(r.finance, 148500) && near(r.cost, 2948500) && near(r.profit, 251500), 'finance, cost, profit', [r.finance, r.cost, r.profit]);
  ok(near(r.cost, r.land + r.build + r.fees + r.other + r.contingency + r.finance), 'the lines add up to the cost');
  ok(near(r.profit_on_cost_pct, (251500 / 2948500) * 100) && near(r.breakeven_land, 796500 / 1.09), 'profit on cost and break-even land', [r.profit_on_cost_pct, r.breakeven_land]);
  ok(near(A.appraise({ areas, rates, ...deal, land: r.breakeven_land }).profit, 0), 'break-even land typed back gives profit 0');
  ok(Math.abs(A.appraise({ areas, rates, ...deal, land: Math.round(r.breakeven_land * 100) / 100 }).profit) < 0.01, 'also as shown, to two decimals');
  ok(r.missing.length === 0 && r.notTyped.join() === 'other_pct' && near(r.lines[0].efficiency, 0.8) && r.lines[0].basis === 'sale', 'nothing missing; the empty "other" percentage is named; net / gross 0.8', [r.notTyped, r.lines]);
  // rent 200 at 5 %: 800 x 200 / 0.05 = 3 200 000; at 8 %: 2 000 000
  r = A.appraise({ areas, rates: { Flats: { build_per_m2: 2000, rent_per_m2_year: 200, yield_pct: 5 } }, ...deal });
  ok(near(r.value, 800 * 200 / 0.05) && r.lines[0].basis === 'rent', 'rent and yield: net x rent / yield', r.value);
  ok(near(A.appraise({ areas, rates: { Flats: { build_per_m2: 2000, rent_per_m2_year: 200, yield_pct: 8 } } }).value, 2000000), 'a higher yield is a lower value');
  ok(A.appraise({ areas, rates: { Flats: { build_per_m2: 1, sale_per_m2: 10, rent_per_m2_year: 200, yield_pct: 5 } } }).value === 8000, 'a sale price comes before rent');

  console.log('== missing, empty, zero');
  r = A.appraise({ areas, rates: {} });
  ok(r.missing.join() === 'Flats' && r.lacks.Flats.join() === 'build,value' && ['build', 'value', 'cost', 'profit', 'breakeven_land', 'fees', 'finance'].every((k) => r[k] === null), 'no rates: the use is missing and no total is a zero', r);
  r = A.appraise({ areas, rates: { Flats: { build_per_m2: 2000, rent_per_m2_year: 200 } } });
  ok(r.lacks.Flats.join() === 'yield', 'rent with no yield lacks a yield', r.lacks);
  ok(A.appraise({ areas, rates: { Flats: { build_per_m2: 2000, rent_per_m2_year: 200, yield_pct: 0 } } }).lacks.Flats.join() === 'yield', 'a yield of 0 is not divided by');
  r = A.appraise({ areas: [...areas, { use: 'Shops', gross_m2: 500, net_m2: 400 }], rates, ...deal });
  ok(r.missing.join() === 'Shops' && near(r.build, 2000000) && near(r.value, 3200000) && near(r.profit, 251500) && r.gross_m2 === 1500, 'a use with no rate is left out of cost and value alike, and named', r);
  r = A.appraise({ areas, rates: { Flats: { build_per_m2: 2000, sale_per_m2: 0 } }, ...deal });
  ok(r.missing.length === 0 && r.value === 0, 'a typed 0 is a figure');
  r = A.appraise({ areas, rates, fees_pct: 10 });
  ok(r.land === null && r.cost === null && r.profit === null && r.finance === null && near(r.build, 2000000) && near(r.breakeven_land, 3200000 - 2200000), 'no land price: no cost or profit, break-even still worked out', r);
  r = A.appraise({ areas: [{ use: 'Flats', gross_m2: 0, net_m2: 0 }], rates, ...deal });
  ok(r.build === 0 && r.value === 0 && r.lines[0].efficiency === null && near(r.profit, -500000 * 1.09) && near(r.breakeven_land, 0), 'zero areas', r);
  ok(A.appraise({}).build === null && A.appraise().missing.length === 0, 'no areas at all');
  r = A.appraise({ areas, rates: { Flats: { build_per_m2: 4000, sale_per_m2: 1000 } } });
  ok(r.breakeven_land < 0, 'a losing scheme has a break-even below zero', r.breakeven_land);
  const pf = A.parseFigure;
  ok(pf('') === null && pf(' ') === null && pf('500000') === 500000 && pf('500 000') === 500000 && pf('500,000') === 500000 && pf('1,234,567.5') === 1234567.5 && pf('2,5') === 2.5 && pf('730733.94') === 730733.94 && pf('abc') === undefined && pf('-5') === undefined && pf('1e9') === undefined, 'typed figures');

  console.log('== areas');
  const opt = { gross_m2: 1000, use: '' };
  ok(JSON.stringify(A.optionAreas(opt, { share_pct: 80 })) === JSON.stringify([{ use: 'Building', gross_m2: 1000, net_m2: 800 }]), 'an option carries one use');
  const rooms = [{ name: 'Flat', count: 3, area_m2: 100 }, { name: 'Shop', count: 1, area_m2: 100 }, { name: 'Store', count: 1, area_m2: 100 }];
  const sp = A.optionAreas(opt, { share_pct: 80, split: true, rooms, uses: { flat: 'Homes', Shop: 'Retail' } });
  ok(sp.map((x) => x.use).join() === 'Homes,Retail,Building' && near(sp[0].gross_m2, 600) && near(sp[1].net_m2, 160) && near(sp.reduce((s, x) => s + x.gross_m2, 0), 1000), 'split by the program\'s rooms, unassigned rooms stay', sp);
  let m = A.modelAreas({ areas: [{ scheme: 'gross', type: 'Office', area: 200e6 }, { scheme: 'rentable', type: 'office', area: 150e6 }, { scheme: 'gross', type: '', name: 'Core', area: 50e6 }] }, { share_pct: 80 });
  ok(m.from === 'areas' && m.rows.length === 2 && m.rows[0].gross_m2 === 200 && m.rows[0].net_m2 === 150 && !m.rows[0].derived && m.rows[1].use === 'Core' && m.rows[1].net_m2 === 40 && m.rows[1].derived, 'drawn areas by type: gross and rentable', m);
  m = A.modelAreas({ rooms: [{ name: 'Office', area: 40e6 }, { name: 'Office', area: 40e6 }] }, { share_pct: 80 });
  ok(m.from === 'rooms' && m.rows.length === 1 && m.rows[0].net_m2 === 80 && near(m.rows[0].gross_m2, 100), 'rooms by name: net, gross worked out', m);
  ok(A.modelAreas({}, {}).from === 'none', 'an empty model');

  console.log('== CSV');
  const kept = { Flats: { build_per_m2: 2000, sale_per_m2: 4000, rent_per_m2_year: null, yield_pct: null }, 'Shops, "ground"': { build_per_m2: 1800.5, rent_per_m2_year: 200, yield_pct: 5 }, '=HYPERLINK(1)': { build_per_m2: 1 }, Empty: {} };
  const csv = A.ratesToCsv(kept);
  ok(csv.startsWith('﻿use,build_per_m2,sale_per_m2,rent_per_m2_year,yield_pct\r\n') && !csv.includes('Empty') && csv.includes("'=HYPERLINK"), 'rates CSV: heading, no empty use, a formula name is defused', csv);
  const back = A.ratesFromCsv(csv);
  ok(back.bad === 0 && Object.keys(back.rates).join('|') === 'Flats|Shops, "ground"|=HYPERLINK(1)' && back.rates['Shops, "ground"'].build_per_m2 === 1800.5 && back.rates.Flats.sale_per_m2 === 4000 && back.rates.Flats.yield_pct === null, 'CSV round trip', back);
  const sa = [{ use: 'Flats', gross_m2: 1000, net_m2: 800 }];
  ok(A.appraise({ areas: sa, rates: back.rates, ...deal }).profit === A.appraise({ areas: sa, rates: kept, ...deal }).profit, 'the same figures after the round trip');
  ok(A.ratesFromCsv('a,b\n1,2') === null, 'another CSV is refused');
  ok(A.ratesFromCsv('use;build_per_m2\nFlats;1800,5').rates.Flats.build_per_m2 === 1800.5 && A.ratesFromCsv('use,build_per_m2\nFlats,abc').bad === 1, 'semicolons and decimal commas read; a cell that is not a figure is counted');

  console.log('== report');
  const en = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
  const missingKeys = new Set();
  const t = (k, v = {}) => { if (!(k in en)) missingKeys.add(k); return String(en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => v[n]); };
  const full = { areas: sa, rates, ...deal, other_pct: null };
  const col = (name) => ({ name, result: A.appraise(full), deal: full, rates, share_pct: 80 });
  const rows = A.reportRows([col('Bar'), col('Block')], { t, money: String, area: String, pct: String, currency: 'CUR' });
  const text = A.reportCsv(rows);
  ok(rows.filter((x) => x[0] === en['appr.sentence']).length === 2 && ['2000', '4000', '500000', '10', '5', '6', '18', 'CUR', '80', 'Bar', 'Block'].every((s) => text.includes(s)), 'the report lists every input and carries the sentence', text);
  ok(A.DEAL_FIELDS.every((f) => rows.some((x) => x[0] === en['appr.deal.' + f])) && A.RESULT_LINES.every((f) => rows.some((x) => x[0] === en['appr.line.' + f] && x.length === 3)), 'every assumption and result line, two columns when comparing');
  ok(missingKeys.size === 0, 'every word is in en.json', [...missingKeys]);
  const src = fs.readFileSync(path.join(APP, 'appraisal-ui.js'), 'utf8');
  const used = [...src.matchAll(/(?:\bt|button)\('((?:appr|massopt)\.[a-z0-9_.]+[a-z0-9_])'/gi)].map((x) => x[1]);
  ok(used.length > 25 && used.every((k) => k in en), 'every fixed word the panel asks for is in en.json', used.filter((k) => !(k in en)));

  console.log('== nothing about money reaches the model');
  const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  ok(!/modelChange|upsertPset|upsertQto|\.make\(|\.write\(/.test(code(src) + code(fs.readFileSync(path.join(APP, 'appraisal.js'), 'utf8'))), 'neither module has an edit of the model');
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const MO = await import(path.join(APP, 'mass-options.js'));
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(N.newBuilding({ name: 'Appraisal', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'ap.ifc', now: new Date('2026-12-07T12:00:00Z') })));
  const ed = new IfcEditor(WebIFC, eng);
  ed.modelChange(MO.addMassOption({ set: 'S', name: 'Bar', pts: [[0, 0], [20000, 0], [20000, 10000], [0, 10000]], floors: 3, floorHeight: 3000 }));
  const W = new ModelWriter(WebIFC, ed.api, ed.mid);
  const o = MO.readOptionSets(W)[0].options[0];
  const oa = A.optionAreas(o, { share_pct: 80 });
  ok(near(oa[0].gross_m2, 600, 0.01) && near(oa[0].net_m2, 480, 0.01), 'a kept option read from the model: 600 m2 gross, 480 net', oa);
  const changes = ed.changes.length;
  const before = new TextDecoder().decode(ed.api.SaveModel(ed.mid));
  const read = A.readModelAreas(W);
  ok(read.rooms.length === 0 && read.areas.length === 0, 'the option\'s floor spaces are not read as the model\'s rooms', read.rooms);
  const secret = { Building: { build_per_m2: 2345.67, sale_per_m2: 4567.89 } };
  A.appraise({ areas: oa, rates: secret, land: 567891 });
  const after = new TextDecoder().decode(ed.api.SaveModel(ed.mid));
  ok(ed.changes.length === changes && after.length === before.length && !/2345\.67|4567\.89|567891/.test(after), 'appraising adds no undo step and the saved model holds none of the figures');

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}

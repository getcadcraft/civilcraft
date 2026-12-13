#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-config-scale.mjs — PartCraft configurations made by a factor (0.14 MW.378; config-scale.js): the Scales / Keeps mark and its
 * defaults by unit, scaling with rounding, parameters driven by a formula, a target value → factor, several factors, rules refusing,
 * the CSV "<name> scales" column (round trip, a CSV without it), the part file (old files), and CadCraft's params.js copy.
 *   node tools/partcraft-test/test-config-scale.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runConfigScaleTests({ ok, section }) {
  const PR = await import(DEV + 'params.js');
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), SC = await import(DEV + 'script.js');
  const CF = await import(DEV + 'configs.js');
  const CR = await import(DEV + 'config-rules.js');
  const CS = await import(DEV + 'config-scale.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

  const bracket = () => PR.readParams({ vars: [
    { name: 'length', expr: '80' }, { name: 'width', expr: '40' }, { name: 'thickness', expr: '4' }, { name: 'hole', expr: '5.5' },
    { name: 'count', expr: '2' }, { name: 'tilt', expr: '30' }, { name: 'half', expr: 'length / 2' }, { name: 'spare', expr: '7' }],
    links: [{ target: 'f1.len', expr: 'length' }, { target: 'f1.wid', expr: 'width' }, { target: 'f1.thk', expr: 'thickness' }, { target: 'f2.d', expr: 'hole' },
      { target: 'f3.n', expr: 'count' }, { target: 'f4.a', expr: 'tilt' }] });
  const targets = new Map([['f1.len', { kind: 'length' }], ['f1.wid', { kind: 'length' }], ['f1.thk', { kind: 'length' }], ['f2.d', { kind: 'length' }], ['f3.n', { kind: 'count', integer: true }], ['f4.a', { kind: 'angle' }]]);
  const row = (p, name = 'Base') => CF.rowFromCurrent(p, name);

  section('the mark and its defaults by unit');
  let p = bracket();
  let m = CS.markOf(p, targets);
  ok(m.get('length').mark === 'scales' && !m.get('length').locked && m.get('hole').mark === 'scales', 'a length scales by default');
  ok(m.get('count').mark === 'keeps' && m.get('count').locked && m.get('count').why === 'count', 'a count keeps and cannot be switched');
  ok(m.get('tilt').mark === 'keeps' && m.get('tilt').locked && m.get('tilt').why === 'angle', 'an angle keeps and cannot be switched');
  ok(m.get('spare').locked && m.get('spare').why === 'nolength', 'a number with no length unit keeps and cannot be switched');
  ok(m.get('half').mark === 'formula' && m.get('half').locked, 'a formula parameter is not scaled itself');
  ok(PR.setVar(p, 'hole', '5.5', { scale: false }).ok && PR.varByName(p, 'hole').scale === false && CS.markOf(p, targets).get('hole').mark === 'keeps', 'Keeps is kept in the parameter');
  ok(PR.setVar(p, 'hole', '5.5', { scale: true }).ok && !('scale' in PR.varByName(p, 'hole')), 'Scales again removes the key (older files have none)');
  const withUnit = PR.readParams({ vars: [{ name: 'w', expr: '2in' }, { name: 'n', expr: '3' }], links: [] });
  ok(CS.markOf(withUnit, new Map()).get('w').mark === 'scales' && CS.markOf(withUnit, new Map()).get('n').locked, 'a length unit in the value makes it a length');

  section('the part file');
  PR.setVar(p, 'hole', '5.5', { scale: false }); PR.setVar(p, 'thickness', '4', { scale: false });
  const back = PR.readParams(JSON.parse(JSON.stringify(p)));
  ok(back.vars.find((v) => v.name === 'hole').scale === false && back.vars.find((v) => v.name === 'length').scale === undefined, 'the mark survives a round trip, only where set');
  ok(PR.readParams({ vars: [{ name: 'a', expr: '1', scale: 'x' }], links: [] }).vars[0].scale === undefined, 'a wrong value is dropped on read');
  ok(PR.cloneParams(p).vars.find((v) => v.name === 'hole').scale === false, 'a copy keeps the mark');
  const old = bracket();
  ok(CS.markOf(old, targets).get('length').mark === 'scales' && CS.markOf(old, targets).get('hole').mark === 'scales', 'an older file: every length parameter scales');

  {   // a real part: the mark is in the file and the script
    const part = P.newPart('Bracket');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 40]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: 4 });
    part.params = { vars: [{ name: 'length', expr: '80' }, { name: 'thickness', expr: '4', scale: false }], links: [{ target: `${ex.id}.depth`, expr: 'thickness' }] };
    const again = P.readPart(P.toJSON(part));
    ok(again.params.vars[1].scale === false && again.params.vars[0].scale === undefined, 'the part file keeps the mark with its parameter');
    const old = JSON.parse(P.toJSON(part)); delete old.params.vars[1].scale;
    ok(P.readPart(JSON.stringify(old)).params.vars[1].scale === undefined, 'a file without the key opens: every length scales');
    const sc = SC.partToScript(part);
    ok(/#@keeps thickness/.test(sc.text) && SC.scriptToPart(sc.text).part.params.vars.find((v) => v.name === 'thickness').scale === false, 'the .pcscript carries the mark (#@keeps)');
  }
  section('factors and a target value');
  ok(JSON.stringify(CS.parseFactors('0.5 0.75, 1.5 2').factors) === '[0.5,0.75,1.5,2]', 'several factors, spaces or commas');
  ok(JSON.stringify(CS.parseFactors('2 2').factors) === '[2]', 'a repeated factor once');
  ok(!CS.parseFactors('').ok && !CS.parseFactors('0').ok && !CS.parseFactors('-1').ok && !CS.parseFactors('abc').ok && !CS.parseFactors('1 x').ok, 'empty, 0, negative, text refused');
  ok(!CS.parseFactors(Array.from({ length: 21 }, (_, i) => i + 1).join(' ')).ok, 'more than 20 refused');
  const base = row(p);
  ok(near(CS.factorForTarget(base.values, 'length', 100).factor, 1.25), 'length = 100 from 80 is factor 1.25');
  ok(!CS.factorForTarget({ a: 0 }, 'a', 5).ok && !CS.factorForTarget(base.values, 'length', -5).ok, 'a base of 0 and a negative target refused');

  section('scaling, rounding, formulas');
  const marks = CS.markOf(p, targets);
  let plan = CS.planScaled({ params: p, base, factors: [0.5, 1.5, 2], marks });
  ok(plan.sizes.length === 3 && plan.sizes.every((s) => !s.refused), 'three sizes');
  const s05 = plan.sizes[0].values;
  ok(s05.length === 40 && s05.width === 20 && s05.hole === 5.5 && s05.thickness === 4 && s05.count === 2 && s05.tilt === 30 && s05.spare === 7, 'length and width scaled; hole, thickness, count, angle and the plain number kept');
  ok(!('half' in s05), 'a formula parameter is not in the row: it keeps its formula');
  ok(JSON.stringify(plan.sizes[0].changed) === '["length","width"]', 'changed values are named');
  ok(plan.sizes[0].name === 'Base x0.5' && plan.sizes[2].name === 'Base x2', 'default name pattern');
  CF.applyRow(p = PR.cloneParams(p), plan.sizes[0]);
  ok(PR.evaluateVars(p).values.get('half') === 20, 'the formula follows the scaled length');
  p = bracket(); PR.setVar(p, 'hole', '5.5', { scale: false }); PR.setVar(p, 'thickness', '4', { scale: false });
  const odd = CS.planScaled({ params: p, base: row(p), factors: [1.37], step: 0.5, marks: CS.markOf(p, targets) }).sizes[0].values;
  ok(odd.length === 109.5 && odd.width === 55, 'rounded to a step of 0.5 (109.6 → 109.5, 54.8 → 55)');
  const odd1 = CS.planScaled({ params: p, base: row(p), factors: [1.37], step: 0.1, marks: CS.markOf(p, targets) }).sizes[0].values;
  ok(odd1.length === 109.6 && odd1.width === 54.8, 'rounded to 0.1 with no float tail');
  ok(CS.roundTo(0.1 + 0.2, 0) === 0.3, '64-bit sums are cleaned to 12 digits');
  ok(CS.planScaled({ params: p, base: row(p, 'Mini'), factors: [2], pattern: '<base>-<factor>x', marks }).sizes[0].name === 'Mini-2x', 'a typed name pattern');
  const t1 = CS.factorForTarget(base.values, 'length', 100);
  ok(near(CS.planScaled({ params: p, base: row(p), factors: [t1.factor], marks }).sizes[0].values.width, 50), 'by target: width follows the factor 1.25');
  const mixed = PR.readParams({ vars: [{ name: 'a', expr: '10' }, { name: 'b', expr: '3' }, { name: 'c', expr: 'a + b' }], links: [{ target: 'x', expr: 'a' }, { target: 'y', expr: 'b' }] });
  const mm = CS.markOf(mixed, new Map([['x', { kind: 'length' }], ['y', { kind: 'length' }]]));
  PR.setVar(mixed, 'b', '3', { scale: false });
  const mv = CS.planScaled({ params: mixed, base: row(mixed), factors: [2], marks: CS.markOf(mixed, new Map([['x', { kind: 'length' }], ['y', { kind: 'length' }]])) }).sizes[0].values;
  ok(mv.a === 20 && mv.b === 3 && !('c' in mv), 'a formula that mixes a scaled and a kept value follows both: 20 + 3');

  section('the rules refuse a size');
  const rules = CR.readRules([{ id: 'r1', when: 'length > 150', then: 'refuse', message: 'Too long for the press.' }], p, null);
  plan = CS.planScaled({ params: p, rules, base: row(p), factors: [0.5, 1.5, 2], marks: CS.markOf(p, targets) });
  ok(!plan.sizes[0].refused && !plan.sizes[1].refused && plan.sizes[2].refused === 'Too long for the press.', 'factor 2 (length 160) is refused with the rule\'s reason, the others stand');
  const setRules = CR.readRules([{ id: 'r2', when: 'length > 100 and hole != 8', then: 'set', target: 'hole', value: '8', message: 'Bigger hole' }], p, null);
  const adj = CS.planScaled({ params: p, rules: setRules, base: row(p), factors: [2], marks: CS.markOf(p, targets) }).sizes[0];
  ok(adj.values.hole === 8 && adj.changed.includes('hole') && adj.adjusted.includes('hole'), 'a set rule puts the size right and the preview shows it');

  section('names');
  const cfg = { rows: [{ name: 'Base x2', values: {} }, { name: 'Base', values: {} }], active: null };
  plan = CS.planScaled({ params: p, cfg, base: row(p), factors: [2, 3], marks: CS.markOf(p, targets) });
  ok(plan.sizes[0].refused && /Base x2/.test(plan.sizes[0].refused) && !plan.sizes[1].refused, 'a name already used is refused, the next is not');
  ok(CS.planScaled({ params: p, base: row(p), factors: [2], pattern: '   ', marks: CS.markOf(p, targets) }).sizes[0].name === 'Base x2', 'a blank pattern falls back to the default');

  section('design table CSV');
  const cfgOut = { rows: [{ name: 'A', values: { length: 80, width: 40 } }, { name: 'B', values: { length: 40, width: 20 } }], active: null };
  const csv = CF.configsCsv(cfgOut, p);
  ok(/^name,length,width,hole scales,thickness scales\r\n/.test(csv) || /scales/.test(csv.split('\r\n')[0]), 'the export has the scales column: ' + csv.split('\r\n')[0]);
  const fresh = bracket();
  const sc = CF.tableScales(csv, fresh);
  ok(sc.get('hole') === false && sc.get('thickness') === false && sc.size === 2, 'the marks are read back');
  const rowsBack = CF.rowsFromTable(csv, fresh);
  ok(rowsBack.length === 2 && rowsBack[1].values.length === 40 && Object.keys(rowsBack[0].values).join() === 'length,width', 'the values are unaffected by the extra column');
  ok(CF.tableScales('name,length\nA,80\n', fresh).size === 0 && CF.rowsFromTable('name,length\nA,80\n', fresh)[0].values.length === 80, 'a CSV without the column is read as before');
  ok(CF.tableScales('name,length,hole scales\nA,80,yes\nB,70,no\n', fresh).get('hole') === true, 'yes: the first filled cell counts');
  ok((() => { try { CF.tableScales('name,length,ghost scales\nA,80,no\n', fresh); return false; } catch (e) { return /ghost scales/.test(e.message); } })(), 'a column for a parameter the part lacks is named, as any unknown column is');
  ok(CF.rowsFromPaste('name\tlength\thole scales\nZ\t60\tno', fresh)[0].values.length === 60, 'a pasted table may carry the column too');
  ok(/scales/.test(CF.configsCsv(cfgOut, bracket()).split('\r\n')[0]) === false, 'a part with nothing marked writes no scales column');

  section('CadCraft keeps the same params.js');
  ok(fs.readFileSync(DEV + 'params.js', 'utf8') === fs.readFileSync(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/params.js'), 'utf8'), 'the two copies are byte-identical');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runConfigScaleTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

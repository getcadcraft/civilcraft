#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-config-rules.mjs — PartCraft configuration rules (0.14 MW.145; config-rules.js): comparisons and and/or/not in
 * expressions; refuse / set / off; conflicts; broken rules; renames; limits; the part file and the script; design-table
 * rows; the variant pack; the command line; old files unchanged.
 *   node tools/partcraft-test/test-config-rules.mjs [--verbose]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runConfigRuleTests({ ok, section }) {
  const E = await import(DEV + 'expr.js');
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const PR = await import(DEV + 'params.js');
  const CF = await import(DEV + 'configs.js');
  const CR = await import(DEV + 'config-rules.js');
  const SC = await import(DEV + 'script.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const val = (src, v = {}) => { const r = E.compute(src, v); return r.ok ? r.value : 'error'; };

  section('expressions: comparisons, and / or / not');
  const v = { len: 1200, finish: 2 };
  ok(val('len < 100 or len > 2000', v) === 0 && val('len < 100 or len > 1000', v) === 1, 'or');
  ok(val('finish == 2 and len > 1000', v) === 1 && val('finish == 1 and len > 1000', v) === 0, 'and');
  ok(val('not (finish == 1 or finish == 3)', v) === 1 && val('not finish', v) === 0 && val('not not finish', v) === 1, 'not, and any value but 0 is true');
  ok(val('0 or 1 and 0') === 0 && val('1 or 1 and 0') === 1 && val('not 0 and 0') === 0, 'not binds tighter than and, and than or');
  ok(val('len >= 1200 and len <= 1200 and len != 5', v) === 1, '>= <= !=');
  ok(val('0 and 1/0') === 0 && val('1 or 1/0') === 1, 'the side that cannot change the answer is not worked out');
  ok(val('if(finish == 2 and len > 1, 5, 7)', v) === 5, 'inside if()');
  // parameters that are called like the words keep working, as they did
  ok(val('or - 2', { or: 10 }) === 8 && val('and*or + not', { and: 2, or: 3, not: 1 }) === 7 && val('not - 1', { not: 5 }) === 4, 'parameters called or / and / not read as before');
  ok(val('or > 5 and and < 5', { or: 10, and: 2 }) === 1 && val('not and or', { not: 1, or: 1 }) === 1, 'and mix with the words');
  ok(E.renameIn('or > 5 or or < 1', 'or', 'outer') === 'outer > 5 or outer < 1', 'renaming a parameter called "or" leaves the word "or"');
  ok(E.renameIn('len > 5 or wid < 1', 'len', 'length') === 'length > 5 or wid < 1', 'renaming another parameter');
  ok(val('a or') === 'error' && val('and 1') === 'error' && val('1 < 2 < 3') === 'error', 'unfinished and chained forms stay errors');
  ok(same(E.parse('a and not b or c').uses, ['a', 'b', 'c']), 'the words are not names the expression uses');

  /** A plate len × 60 × 10 with a boss "Holes" extruded on top; finish 1. */
  const make = () => {
    const part = P.newPart('Shelf');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    const sk2 = S.newSketch(); S.addRect(sk2, [10, 10], [20, 20]);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk2 });
    const holes = P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20, name: 'Holes' });
    part.params = { vars: [{ name: 'len', expr: '800' }, { name: 'finish', expr: '1' }, { name: 'twice', expr: 'len*2' }], links: [] };
    return { part, holes };
  };
  const black = { id: 'r1', when: 'finish == 2 and len > 1000', then: 'refuse', message: 'Black is not made longer than 1000 mm' };
  /** Type `value` into `name` as the panel does: judged against what was there. */
  const type = (part, name, value) => {
    const trial = PR.cloneParams(part.params);
    PR.driveVar(trial, name, value);
    const r = CR.settle({ rules: part.rules, was: part.params, params: trial, features: part.features });
    if (r.ok) { part.params = trial; for (const f of part.features) { if (r.off.has(f.id)) f.suppressed = true; else if (r.release.has(f.id)) delete f.suppressed; } }
    return r;
  };
  const num = (part, name) => PR.evaluateVars(part.params).values.get(name);

  section('refuse');
  {
    const { part } = make();
    part.rules = [{ ...black }];
    ok(type(part, 'finish', 2).ok && num(part, 'finish') === 2, 'finish 2 at 800 is accepted');
    const r = type(part, 'len', 1200);
    ok(!r.ok && r.refused[0].message === black.message && num(part, 'len') === 800, 'len 1200 is refused with the reason; len stays 800');
    ok(CR.ruleStates(part.rules, part.params, part.features).get('r1').state === 'ok', 'state ok');
    // a rule already broken: unrelated changes pass, another refused value does not, putting it right does
    part.params.vars[0].expr = '1200';
    part.rules.push({ id: 'r2', when: 'len > 5000', then: 'refuse', message: 'Too long' });
    part.params.vars.push({ name: 'other', expr: '1' });
    ok(CR.ruleStates(part.rules, part.params, part.features).get('r1').state === 'breached', 'state breached now');
    ok(type(part, 'other', 2).ok, 'a change the broken rule does not read is let through');
    ok(!type(part, 'len', 1100).ok, 'another value the rule refuses is refused');
    ok(type(part, 'len', 900).ok && num(part, 'len') === 900, 'a value that puts it right is taken');
    part.rules[0].on = false;
    ok(type(part, 'len', 1500).ok && CR.ruleStates(part.rules, part.params, part.features).get('r1').state === 'off', 'a rule switched off refuses nothing');
  }

  section('set, off, conflicts');
  {
    const { part, holes } = make();
    part.params.vars[1].expr = '2';
    part.rules = [{ id: 'r1', when: black.when, then: 'set', target: 'len', value: '1000', message: black.message }];
    const r = type(part, 'len', 1200);
    ok(r.ok && num(part, 'len') === 1000 && r.setBy[0].target === 'len' && num(part, 'twice') === 2000, 'typing 1200 gives 1000; formulas follow');
    part.rules = [{ id: 'r2', when: 'len > 1200', then: 'off', target: holes.id, message: 'Long shelves have no holes' }];
    ok(type(part, 'len', 1300).ok && holes.suppressed === true, 'at 1300 the holes are off');
    ok(type(part, 'len', 1000).ok && !holes.suppressed, 'at 1000 they are on again');
    holes.suppressed = true;
    ok(type(part, 'len', 900).ok && holes.suppressed === true, 'a feature the person turned off stays off');
    delete holes.suppressed;
    // formulas are re-read after a set
    part.rules = [{ id: 'a', when: 'twice > 2000', then: 'set', target: 'len', value: '1000', message: '' }];
    ok(type(part, 'len', 1500).ok && num(part, 'len') === 1000, 'a condition on a formula is put right by setting what drives it');
    const two = [{ id: 'a', when: 'len > 1000', then: 'set', target: 'len', value: '900', message: '' }, { id: 'b', when: 'len > 1000', then: 'set', target: 'len', value: '950', message: '' }];
    part.rules = two;
    const states = CR.ruleStates(two, part.params, part.features);
    ok(states.get('a').state === 'conflict' && states.get('b').state === 'conflict', 'same condition, different values: both show conflict before it ever holds');
    const c = type(part, 'len', 1200);
    ok(c.ok && c.conflicts[0].target === 'len' && same(c.conflicts[0].rules, ['a', 'b']) && num(part, 'len') === 1200, 'and neither is applied');
    const stuck = CR.checkRules([{ id: 'x', when: 'len > 100', then: 'set', target: 'len', value: 'len - 10', message: '' }], { len: 500 });
    ok(stuck.conflicts.length === 1 && same(stuck.sets, {}), 'a rule still true after its own set is a conflict and sets nothing (no loop)');
    const agree = CR.checkRules([two[0], { ...two[0], id: 'c' }], { len: 1200 });
    ok(agree.sets.len === 900 && !agree.conflicts.length, 'two rules that agree set once');
    const after = CR.checkRules([two[0], { id: 'z', when: 'len > 800', then: 'refuse', message: 'still too long' }], { len: 1200 });
    ok(after.breaches.length === 1, 'refuse rules are read on the values after the sets');
  }

  section('broken, renamed, deleted');
  {
    const { part, holes } = make();
    part.rules = [{ ...black }, { id: 'r2', when: 'len > 1200', then: 'off', target: holes.id, message: '' }, { id: 'r3', when: 'len > 3000', then: 'set', target: 'len', value: 'len - len + 3000', message: '' }];
    const renamed = PR.cloneParams(part.params);
    PR.setVar(renamed, 'length', '800', { rename: 'len' });
    const f = CR.followRules(part.rules, part.params, renamed);
    ok(f[0].when === 'finish == 2 and length > 1000' && f[1].when === 'length > 1200' && f[2].target === 'length' && f[2].value === 'length - length + 3000' && f.every((x) => x.on !== false), 'a renamed parameter is renamed in conditions, values and targets');
    ok(!CR.valuesChanged(part.params, renamed), 'a rename alone is not a change of values');
    const gone = PR.cloneParams(part.params);
    PR.removeVar(gone, 'finish');
    const g = CR.followRules(part.rules, part.params, gone);
    const st = CR.ruleStates(g, gone, part.features);
    ok(g[0].on === false && st.get('r1').state === 'broken' && g[1].on !== false && st.get('r2').state === 'ok', 'a deleted parameter breaks its rules and switches them off');
    ok(CR.ruleStates(part.rules, part.params, part.features.filter((x) => x.id !== holes.id)).get('r2').state === 'broken', 'a deleted feature breaks its rule');
    ok(CR.ruleStates([{ id: 'q', when: 'len > 1', then: 'set', target: 'twice', value: '5', message: '' }], part.params, part.features).get('q').state === 'broken', 'a set on a formula parameter is broken, never writes over it');
  }

  section('helpers and limits');
  ok(CR.rangeExpr('len', '100', '2000') === 'len < 100 or len > 2000' && CR.rangeExpr('len', '', '2000') === 'len > 2000' && CR.rangeExpr('len', '', '') === null, 'Range…');
  ok(CR.oneOfExpr('finish', '1, 2,3') === 'not (finish == 1 or finish == 2 or finish == 3)' && CR.oneOfExpr('finish', ' ') === null && CR.oneOfExpr('finish', '1, (') === null, 'One of…');
  const throws = (raw) => { try { CR.readRules(raw); return false; } catch (e) { return !!e.message && !e.message.startsWith('rules.'); } };
  ok(throws({}) && throws(Array.from({ length: 201 }, () => black)) && CR.readRules(Array.from({ length: 200 }, () => black)).length === 200, 'a list of at most 200');
  ok(new Set(CR.readRules(Array.from({ length: 5 }, () => black)).map((r) => r.id)).size === 5, 'repeated ids are renumbered');
  ok(throws([{ ...black, when: 'len >' }]) && throws([{ ...black, when: 'x'.repeat(1001) }]) && throws([{ ...black, message: 'm'.repeat(201) }]) && throws([{ ...black, then: 'delete' }]) && throws([{ id: 'a', when: '1', then: 'set', target: 'len' }]) && throws([null]), 'bad rules are refused in words');
  ok(CR.readRules([]) === null && CR.readRules(undefined) === null, 'no rules → null');

  section('file and script');
  {
    const { part } = make();
    const plain = P.toJSON(part);
    part.rules = [];
    ok(P.toJSON(part) === plain && !plain.includes('"rules"'), 'a part without rules is byte for byte as before');
    delete part.rules;
    part.rules = [{ ...black }, { id: 'r2', when: 'len > 1200', then: 'refuse', message: 'No', on: false }];
    const json = P.toJSON(part), back = P.readPart(json);
    ok(same(back.rules, part.rules) && JSON.parse(json).version === JSON.parse(plain).version, 'rules are kept; the file version is unchanged');
    const once = P.toJSON(P.readPart(plain));
    ok(!once.includes('"rules"') && P.toJSON(P.readPart(once)) === once, 'an old file reads without rules and writes the same again');
    const sc = SC.partToScript(back).text;
    ok(sc.includes('rules json [') && same(SC.scriptToPart(sc).part.rules, part.rules), 'the script keeps the rules');
  }

  section('configuration rows and the design table');
  {
    const { part } = make();
    part.rules = [{ ...black }];
    const rows = CF.rowsFromTable('name,len,finish\nShort,800,2\nLong,1500,1\nBad,1500,2\n', part.params);
    const res = rows.map((r) => CR.checkRow(part.rules, part.params, part.features, r).breaches.length);
    ok(same(res, [0, 0, 1]), 'each row is judged: only (1500, 2) breaks the rule');
    ok(num(part, 'len') === 800, 'judging a row does not change the part');
    const strict = CR.settle({ rules: part.rules, was: part.params, params: (() => { const t = PR.cloneParams(part.params); CF.applyRow(t, rows[2]); return t; })(), features: part.features, strict: true });
    ok(!strict.ok, 'applying that row is refused');
    part.rules = [{ id: 's', when: black.when, then: 'set', target: 'len', value: '1000', message: '' }];
    ok(CR.checkRow(part.rules, part.params, part.features, rows[2]).sets.len === 1000, 'a set rule puts a row right');
  }

  section('variant pack');
  {
    const V = await import(DEV + 'variants.js');
    const { part, holes } = make();
    part.rules = [{ ...black }, { id: 'r2', when: 'len > 1200', then: 'off', target: holes.id, message: 'Long shelves have no holes' }];
    part.configs = { rows: [{ name: 'Short', values: { len: 800, finish: 2 } }, { name: 'Long', values: { len: 1500, finish: 1 } }, { name: 'Black long', values: { len: 1500, finish: 2 } }], active: null };
    const long = V.variantPart(part, part.configs.rows[1]);
    ok(!long.refused.length && long.part.features.find((f) => f.id === holes.id).suppressed === true && !holes.suppressed, 'a variant has its rules applied, the part itself untouched');
    const bad = V.variantPart(part, part.configs.rows[2]);
    ok(bad.refused[0] === black.message, 'a refused variant says why');
    const mesh = { positions: new Float64Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10]), indices: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]) };
    const out = await V.buildPack(part, { formats: [], item: false, now: new Date(0), build: async () => ({ mesh, stats: { volume: 1 }, results: {} }) });
    const csv = out.files.find((f) => f.name === 'variants.csv').data.replace(/^﻿/, '').trim().split('\r\n');
    const js = JSON.parse(out.files.find((f) => f.name === 'variants.json').data);
    ok(out.variants.length === 2 && out.problems.length === 1 && out.problems[0].name === 'Black long', 'the breaching row is left out and named');
    ok(csv[0].endsWith(',left_out') && csv.length === 4 && csv[3].startsWith('Black long,') && csv[3].endsWith(black.message) && csv[2].includes('Holes'), 'the table names it with the reason');
    ok(js.left_out.length === 1 && js.left_out[0].name === 'Black long' && js.variants.length === 2, 'variants.json too');
    delete part.rules;
    const old = await V.buildPack(part, { formats: [], item: false, now: new Date(0), build: async () => ({ mesh, stats: { volume: 1 }, results: {} }) });
    ok(old.variants.length === 3 && !old.files.find((f) => f.name === 'variants.csv').data.includes('left_out') && !old.files.find((f) => f.name === 'variants.json').data.includes('left_out'), 'without rules the table is as before');
  }

  section('command line: build --table');
  {
    const { part } = make();
    part.rules = [{ ...black }];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mw145-'));
    try {
      fs.writeFileSync(path.join(dir, 'p.json'), P.toJSON(part));
      fs.writeFileSync(path.join(dir, 't.csv'), 'name,len,finish\nShort,800,2\nBad,1500,2\n');
      const cli = path.join(REPO, 'tools/partcraft-cli/partcraft.mjs');
      const args = [cli, 'build', path.join(dir, 'p.json'), '--table', path.join(dir, 't.csv'), '--format', 'json', '--out-dir'];
      const out = execFileSync(process.execPath, [...args, path.join(dir, 'a')], { encoding: 'utf8', timeout: 90000 });
      ok(out.includes('Bad: breaks a rule: ' + black.message) && fs.existsSync(path.join(dir, 'a', 'Bad.json')), 'default: the breach is printed and the row is built');
      const r = spawnSync(process.execPath, [...args, path.join(dir, 'b'), '--strict-rules'], { encoding: 'utf8', timeout: 90000 });
      ok(r.status === 1 && fs.existsSync(path.join(dir, 'b', 'Short.json')) && !fs.existsSync(path.join(dir, 'b', 'Bad.json')), '--strict-rules: that row fails and is not written');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runConfigRuleTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

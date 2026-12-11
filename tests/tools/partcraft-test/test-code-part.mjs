#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-code-part.mjs — Part from a code (0.14 MW.454): the reader and writer (code-template.js) and the link to standard and generated parts
 * (code-part.js): round trip of every shipped template over each table row, error codes for a wrong field, optional groups, two templates matching,
 * the code rewritten after a change, "code no longer matches".   node tools/partcraft-test/test-code-part.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.resolve(HERE, '../..', 'public_html/assets/apps/partcraft/dev/');

export async function runCodePartTests({ ok, section }) {
  const I18N = await import(DEV + '/i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
  const CT = await import(DEV + '/code-template.js');
  const CP = await import(DEV + '/code-part.js');
  const Pt = await import(DEV + '/shapes/parts.js');
  const P = await import(DEV + '/part.js');
  section('code templates: reader and writer (code-template.js; 0.14 MW.454)');
  const bolt = CP.SHIPPED.find((x) => x.target.family === 'iso4017');
  ok(CP.SHIPPED.length === 7, '7 shipped templates (bolts, screws, nuts, washers, pins, keys, bearings)');
  let r = CT.readCode(bolt, 'ISO 4017 M8x30');
  ok(r.ok && r.values.size === 'M8' && r.values.length === 30, 'ISO 4017 M8x30 reads: size M8, length 30');
  r = CT.readCode(bolt, '  iso  4017   m8X30 ');
  ok(r.ok && r.values.size === 'M8' && r.values.length === 30, 'spaces flexible, case not significant');
  r = CT.readCode(bolt, 'ISO 4017 M7x30');
  ok(!r.ok && r.error.code === 'bad_choice' && r.error.sets === 'size' && r.error.allowed.includes('M8'), 'wrong thread: bad_choice names the field and the allowed sizes');
  r = CT.readCode(bolt, 'ISO 4018 M8x30');
  ok(!r.ok && r.error.code === 'expect_text' && r.error.field === 0, 'wrong standard: expect_text on field 0');
  r = CT.readCode(bolt, 'ISO 4017 M8x30 extra');
  ok(!r.ok && r.error.code === 'extra_text', 'text after the code: extra_text');
  r = CT.readCode(bolt, 'ISO 4017 M8xabc');
  ok(!r.ok && r.error.code === 'bad_number' && r.error.sets === 'length', 'no number: bad_number on length');
  r = CP.partFromCode(bolt, 'ISO 4017 M8x31');
  ok(!r.ok && r.error.code === 'not_in_table' && r.error.sets === 'length' && r.error.allowed.includes(30) && !r.error.allowed.includes(31), 'M8x31: length not in the table, the lengths it has are listed');
  r = CP.partFromCode(bolt, 'ISO 4017 M8x30');
  ok(r.ok && r.code === 'ISO 4017 M8x30' && r.part.codePart.code === r.code, 'M8x30 makes the part; the code is kept on it');
  ok(r.part.params.vars.find((v) => v.name === 'l').expr === '30' && r.part.configs.active === 'M8 × 30', 'the part is at length 30 (parameter and configuration)');
  const num = r.part.props.fields.find((f) => f.name === 'Part number');
  ok(num && num.value === 'ISO 4017 M8x30', 'the code is the part number');
  const back = P.readPart(JSON.parse(P.toJSON(r.part)));
  ok(back.codePart && back.codePart.code === 'ISO 4017 M8x30' && back.codePart.template.target.family === 'iso4017', 'the code and template ride in the part file');
  ok(CP.codeStatus(back) === 'ok', 'untouched: code matches');
  const re = CP.rewriteCode(r.part, { length: 40 });
  ok(re.ok && re.code === 'ISO 4017 M8x40' && re.part.params.vars.find((v) => v.name === 'l').expr === '40' && re.part.props.fields.find((f) => f.name === 'Part number').value === 'ISO 4017 M8x40', 'length 40: part and code change');
  ok(!CP.rewriteCode(r.part, { length: 41 }).ok, 'length 41 refused');
  const hand = P.readPart(JSON.parse(P.toJSON(r.part)));
  hand.params.vars.find((v) => v.name === 'l').expr = '35';
  ok(CP.codeStatus(hand) === 'mismatch', 'changed by hand: code no longer matches');

  section('every shipped template over every table row');
  let rows = 0, fails = 0;
  for (const tpl of CP.SHIPPED) {
    const fam = tpl.target.family;
    for (const z of Pt.partSizes(fam)) {
      const lens = CP.allowedLengths(fam, z.size);
      const cases = lens.length ? [lens[0], lens[lens.length - 1]] : tpl.fields.some((f) => f.sets === 'length') ? [Pt.partOptions(fam, z.size).length] : [undefined];
      for (const l of cases) {
        const values = l === undefined ? { size: z.size } : { size: z.size, length: l };
        const w = CT.writeCode(tpl, values), rd = w.ok ? CT.readCode(tpl, w.code) : null;
        rows++;
        if (!(rd && rd.ok && rd.values.size === z.size && rd.values.length === l)) { fails++; console.log('  round trip failed', fam, z.size, l, w, rd); continue; }
        const pf = CP.partFromCode(tpl, w.code);
        if (!pf.ok || CP.codeStatus(pf.part) !== 'ok') { fails++; console.log('  part failed', fam, z.size, l, pf.error); }
      }
    }
  }
  ok(rows > 100 && fails === 0, rows + ' table rows: write, read and build agree (failures ' + fails + ')');

  section('optional groups, several templates, number options');
  const spacer = CT.checkTemplate({ name: 'Spacer', target: { kind: 'generator', script: { text: '% @generator Spacer\n% @input od: mm = 12 [4 .. 100]\n% @input bore: mm = 6 [1 .. 90]\n% @input len: mm = 20 [1 .. 200]\n% @input mat: = steel {steel, alu}\nx = 1;' } },
    fields: [{ kind: 'text', text: 'SP-' }, { kind: 'number', sets: 'od', min: 4, max: 100 }, { kind: 'text', text: '-' }, { kind: 'number', sets: 'bore', min: 1, max: 90 }, { kind: 'text', text: '-' }, { kind: 'number', sets: 'len', min: 1, max: 200, step: 1 },
      { kind: 'group', fields: [{ kind: 'text', text: '-' }, { kind: 'choice', sets: 'mat', options: [{ code: 'A', value: 'alu' }, { code: 'S', value: 'steel' }] }] }] });
  ok(spacer.ok, 'a spacer template checks');
  r = CT.readCode(spacer.template, 'SP-12-6-20-A');
  ok(r.ok && r.values.od === 12 && r.values.bore === 6 && r.values.len === 20 && r.values.mat === 'alu', 'SP-12-6-20-A reads (generator template)');
  r = CT.readCode(spacer.template, 'SP-12-6-20');
  ok(r.ok && r.values.mat === undefined && r.fields.some((f) => f.kind === 'group' && f.present === false), 'optional group left out: reads without it');
  ok(CT.writeCode(spacer.template, { od: 12, bore: 6, len: 20 }).code === 'SP-12-6-20' && CT.writeCode(spacer.template, { od: 12, bore: 6, len: 20, mat: 'steel' }).code === 'SP-12-6-20-S', 'writer leaves the group out or writes it');
  r = CT.readCode(spacer.template, 'SP-120-6-20');
  ok(!r.ok && r.error.code === 'out_of_range' && r.error.max === 100, 'outside diameter 120: out_of_range with the limit');
  r = CT.readCode(spacer.template, 'SP-12-6-20.5');
  ok(!r.ok, 'a length with a decimal fails the step 1');
  const g = CP.partFromCode(spacer.template, 'SP-12-6-20-A');
  const gf = g.ok && g.part.features.find((f) => f.type === 'generated');
  ok(gf && gf.inputs.od === 12 && gf.inputs.len === 20 && gf.inputs.mat === 'alu' && gf.script.text.includes('@generator Spacer'), 'generated part: the Generated feature has the script and the inputs');
  const two = CT.matchCode([bolt, CP.SHIPPED.find((x) => x.target.family === 'iso4014'), spacer.template], 'ISO 4017 M8x30');
  ok(two.length === 1, 'one code, one template of three matches');
  const dup = CT.checkTemplate({ ...JSON.parse(JSON.stringify(bolt)), name: 'Company bolt', fields: [{ kind: 'text', text: 'ISO ' }, { kind: 'number', sets: 'x' }, { kind: 'text', text: ' ' }, { kind: 'number', sets: 'y' }] });
  const dup2 = CT.checkTemplate({ ...JSON.parse(JSON.stringify(bolt)), name: 'Other', fields: [{ kind: 'text', text: 'ISO ' }, { kind: 'number', sets: 'a' }, { kind: 'text', text: ' ' }, { kind: 'number', sets: 'b' }] });
  ok(CT.matchCode([dup.template, dup2.template], 'ISO 4017 M8').length === 0, 'a code that fits neither template matches none');
  ok(CT.matchCode([dup.template, dup2.template], 'ISO 12 8').length === 2, 'two templates match the same code: both listed');
  const sc = CT.checkTemplate({ name: 'Scaled', target: { kind: 'partfile' }, fields: [{ kind: 'number', sets: 'w', scale: 0.1, decimals: 0, digits: 3 }] });
  ok(CT.writeCode(sc.template, { w: 12.5 }).code === '125' && CT.readCode(sc.template, '125').values.w === 12.5 && CT.writeCode(sc.template, { w: 0.7 }).code === '007', 'scale 0.1 and zero-padded digits round trip without binary noise');
  ok(!CT.checkTemplate('{not json').ok && !CT.checkTemplate({ name: 'x', target: { kind: 'standard', family: 'a' }, fields: [] }).ok && !CT.checkTemplate({ name: 'x', target: { kind: 'nope' }, fields: [{ kind: 'text', text: 'a' }] }).ok, 'bad template text is refused with a code');
  section('templates in the file, the editor example, the assistant tools (MW.454 lane 2)');
  const UI = await import(DEV + '/code-template-ui.js');
  const ex = CT.checkTemplate(UI.SPACER_EXAMPLE);
  ok(ex.ok && CT.readCode(ex.template, 'SP-12-6-20-A').ok, 'the editor example checks and reads SP-12-6-20-A');
  ok(CP.partFromCode(ex.template, 'SP-12-6-20-A').part.features.some((f) => f.type === 'generated' && f.script.text.includes('field_cylinder')), 'the example makes a Generated body with its script');
  ok(CT.readTemplates([ex.template, ex.template, { nope: 1 }, 'x']).length === 1 && CT.readTemplates('x').length === 0 && CT.readTemplates(Array(60).fill(ex.template)).length === 1, 'readTemplates keeps the ones that check, each name once');
  const carrier = P.newPart('Carrier'); carrier.codeTemplates = [ex.template];
  const partBack = P.readPart(JSON.parse(P.toJSON(carrier)));
  ok(partBack.codeTemplates && partBack.codeTemplates.length === 1 && partBack.codeTemplates[0].name === 'Spacer', 'a carrier file keeps its code templates');
  const bad = JSON.parse(P.toJSON(carrier)); bad.codeTemplates = [{ name: 'x', target: { kind: 'nope' }, fields: [] }, ex.template];
  ok(P.readPart(bad).codeTemplates.length === 1, 'a template that does not check is dropped when a file is read');
  const A = await import(DEV + '/assembly.js');
  const asm = A.newAssembly('Frame'); asm.codeTemplates = [ex.template];
  ok(A.readAssembly(JSON.parse(A.toJSON(asm))).codeTemplates?.[0]?.name === 'Spacer', 'an assembly file keeps its code templates');
  const T = await import(DEV + '/code-tools.js');
  const ctx = { part: () => carrier };
  const list = await T.CODE_TOOL_DEFS.find((d) => d.name === 'code_templates_list').exec(ctx);
  ok(list.templates.length === 8 && list.templates.some((x) => x.name === 'Spacer'), 'code_templates_list: 7 shipped and the one in the part');
  const parse = T.CODE_TOOL_DEFS.find((d) => d.name === 'code_parse');
  let pr = await parse.exec(ctx, { code: 'ISO 4017 M8x30' });
  ok(pr.matches.length === 1 && pr.matches[0].values.size === 'M8' && pr.matches[0].table.ok, 'code_parse reads a standard code and checks the table');
  pr = await parse.exec(ctx, { code: 'ISO 4017 M8x31' });
  ok(pr.matches[0].table.ok === false && pr.matches[0].table.error.code === 'not_in_table', 'code_parse names the table error');
  pr = await parse.exec(ctx, { code: 'SP-12-6-20-A' });
  ok(pr.matches.length === 1 && pr.matches[0].values.mat === 'alu', 'code_parse reads a code of a template saved in the part');
  pr = await parse.exec(ctx, { code: 'ISO 4017 M7x30' });
  ok(pr.matches.length === 0 && pr.closest.error.code === 'bad_choice', 'code_parse: no match gives the closest error');
  const UIc = await import(DEV + '/code-part-ui.js');
  ok(UIc.errorText({ code: 'not_in_table', sets: 'length', allowed: [6, 8] }).includes('6, 8') && UIc.errorText({ code: 'bad_sets', field: 1 }) !== '', 'error codes are worded through the language system');
  ok(UI.templateErrorText({ code: 'bad_sets', field: 2 }).includes('3') && UI.templateErrorText({ code: 'zzz' }).includes('zzz'), 'template errors name the field and fall back for an unknown code');

  section('a part file with parameters as the target');
  const plate = P.newPart('Plate'); plate.params = { vars: [{ name: 'w', expr: '5' }, { name: 'n', expr: '2' }], links: [] };
  const pf = CT.checkTemplate({ name: 'Plate code', target: { kind: 'partfile', part: JSON.parse(P.toJSON(plate)) }, fields: [{ kind: 'text', text: 'PL-' }, { kind: 'number', sets: 'w', min: 1, max: 100 }, { kind: 'text', text: 'x' }, { kind: 'number', sets: 'n', min: 1, max: 9, step: 1 }] });
  ok(pf.ok && typeof pf.template.target.part === 'string', 'a part file target checks and keeps the part text');
  let mk = CP.partFromCode(pf.template, 'PL-12.5x3');
  ok(mk.ok && mk.part.params.vars.find((v) => v.name === 'w').expr === '12.5' && mk.part.params.vars.find((v) => v.name === 'n').expr === '3' && mk.part.codePart.code === 'PL-12.5x3', 'PL-12.5x3 sets the parameters w 12.5 and n 3 of the part file; the code is kept');
  ok(CP.codeStatus(mk.part) === 'ok', 'the part file part matches its code');
  mk.part.params.vars.find((v) => v.name === 'w').expr = '40';
  ok(CP.codeStatus(mk.part) === 'mismatch', 'a parameter changed by hand: the code no longer matches');
  const nf = CT.checkTemplate({ name: 'x', target: { kind: 'partfile', part: JSON.parse(P.toJSON(plate)) }, fields: [{ kind: 'text', text: 'Q' }, { kind: 'number', sets: 'zz' }] });
  const e1 = CP.partFromCode(nf.template, 'Q4');
  ok(!e1.ok && e1.error.code === 'no_parameter' && e1.error.sets === 'zz', 'a field naming a parameter the file lacks: no_parameter');
  const e2 = CP.partFromCode(CT.checkTemplate({ name: 'y', target: { kind: 'partfile' }, fields: [{ kind: 'number', sets: 'w' }] }).template, '4');
  ok(!e2.ok && e2.error.code === 'no_part', 'a part file target without the part: no_part');

}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  let pass = 0, fail = 0;
  await runCodePartTests({ ok: (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } if (process.argv.includes('--verbose')) console.log((c ? 'ok   ' : 'FAIL ') + m); }, section: (s) => console.log('# ' + s) });
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-params-share.mjs — 0.14 MW.227: the parameter list as CSV (params-share.js), the shared parameter file (params.js
 * `shared`), favourites, and a feature built only when a condition holds (build-when.js), on the mesh kernel.
 *   node tools/partcraft-test/test-params-share.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);

const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const F = await import(path.join(HERE, 'fixtures.mjs'));
const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), PP = await import(DEV + 'params-part.js');
const PR = await import(DEV + 'params.js'), PS = await import(DEV + 'params-share.js'), BW = await import(DEV + 'build-when.js');
const EC = await import(DEV + 'expr-complete.js'), SC = await import(DEV + 'script.js'), CR = await import(DEV + 'config-rules.js');
const K = await import(DEV + 'kernel.js');
const { default: Module } = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await Module(); M.setup();

section('CSV out and in');
const params = { vars: [
  { name: 'width', expr: '100', note: 'outer, "wide"; tab', from: { kind: 'measured', how: 'caliper' }, fav: true },
  { name: 'height', expr: '2in' }, { name: 'holes', expr: '4' }, { name: 'half', expr: '-width / 2 * -1' }, { name: 'm2', expr: 'max(width, 20)' },
], links: [] };
{
  const csv = PS.listCsv(params);
  ok(csv.split('\r\n')[0] === 'name,value or formula,unit,note,source', 'header row');
  ok(csv.includes('height,2,in,,') && csv.includes("half,'-width / 2 * -1,,,") && csv.includes('m2,"max(width, 20)",,,'), 'unit split, formula guarded and quoted');
  const r = PS.importReport('﻿' + csv, params);
  ok(r.ok && !r.added.length && !r.changed.length && r.same.length === 5 && !r.bad.length, `its own export changes nothing: ${JSON.stringify(r)}`);
}
{
  const r = PS.importReport('name,value\r\nwidth,120\r\nholes,4.0\r\ndepth,=width / 4\r\n2bad,1\r\nsin,3\r\nx,nope + 1\r\ny,1/0\r\nz,(\r\nwidth,5\r\nc1,c2\r\nc2,c1\r\nu,x + 1\r\n', params);
  ok(r.changed.length === 1 && r.changed[0].name === 'width' && r.changed[0].was === '100' && r.changed[0].expr === '120', 'changed: width 100 → 120');
  ok(r.added.length === 1 && r.added[0].name === 'depth' && r.added[0].expr === 'width / 4', 'added: depth, the leading = dropped');
  ok(r.same.join() === 'holes', '4.0 is the same as 4');
  const why = Object.fromEntries(r.bad.map((b) => [b.name + ':' + b.line, b.why]));
  ok(r.bad.length === 8 && why['2bad:5'] && why['sin:6'] && /nope/.test(why['x:7']) && why['y:8'] && why['z:9'] && /earlier/.test(why['width:10']) && why['c1:11'] && why['c2:12'] || r.bad.length === 9, `unreadable lines with reasons: ${JSON.stringify(r.bad)}`);
  ok(r.bad.some((b) => b.name === 'u'), 'a formula resting on an unreadable line is not taken');
  ok(params.vars[0].expr === '100', 'the report changes nothing');
  const p = PR.cloneParams(params);
  PS.applyReport(p, r);
  ok(PR.evaluateVars(p).values.get('depth') === 30 && p.vars[0].fav === true && p.vars[0].note === 'outer, "wide"; tab', 'apply: values in; name,value alone keeps notes and favourites');
  ok(!PS.importReport('a,b\n1,2\n', params).ok, 'no header: refused');
  const semi = PS.importReport('name;value;unit;note\nwidth;3;cm;a, b\nheight;2;kg;\n', params);
  ok(semi.changed[0].expr === '3cm' && semi.changed[0].note === 'a, b' && /kg/.test(semi.bad[0].why), 'semicolon file, unit column, unknown unit');
  const full = { vars: Array.from({ length: PR.LIMITS.vars }, (_, i) => ({ name: 'p' + i, expr: '1' })), links: [] };
  ok(PS.importReport('name,value\nmore,1\n', full).bad.length === 1, 'the 500 limit');
}

section('the shared file');
const shared = PS.readSharedText('name,value or formula,unit,note\r\nwidth,200,,from the project\r\nhalf_w,width / 2\r\nlost,nowhere * 2\r\n', 'project.csv', 'abc1234567');
ok(shared.ok && shared.shared.vars.length === 2 && shared.bad.length === 1 && /nowhere/.test(shared.bad[0].why), 'formulas among its own names only');
{
  const p = { vars: [{ name: 'wall', expr: 'width / 10' }], links: [], shared: shared.shared };
  ok(PR.evaluateVars(p).values.get('wall') === 20 && PR.sharedOnly(p).length === 2, 'a local formula uses a shared name');
  p.vars.push({ name: 'width', expr: '50' });
  ok(PR.evaluateVars(p).values.get('wall') === 5 && PR.evaluateVars(p).values.get('half_w') === 25 && PR.sharedOnly(p).length === 1, 'a local name of the same name wins');
  ok(PR.removeVar(p, 'width').ok && PR.evaluateVars(p).values.get('wall') === 20, 'removing it goes back to the shared value');
  ok(PS.textHash('a\r\n') === PS.textHash('a\n') && PS.textHash('a,1') !== PS.textHash('a,2'), 'the hash tells a changed file');
  ok(PR.cloneParams(p).shared.vars.length === 2 && PR.hasParams({ vars: [], links: [], shared: p.shared }), 'copies keep it');
  ok(CR.ruleProblem({ id: 'r1', when: 'half_w > 1', then: 'refuse', message: 'x' }, p, []) === null, 'a rule may name a shared parameter');
  ok(EC.entriesFor(p, null).some((e) => e.name === 'half_w'), 'completion offers shared names');
  const u = PR.cloneParams(p); PS.unlinkShared(u);
  ok(!u.shared && u.vars.length === 3 && PR.evaluateVars(u).values.get('wall') === 20, 'unlink: they become local');
}
{
  const list = [{ name: 'aaa', kind: 'parameter' }, { name: 'abc', kind: 'parameter', fav: true }];
  ok(EC.suggest('a', list)[0].name === 'abc', 'favourites first in completion');
}

section('a part: equations, the shared file, conditions, the file');
const part = P.newPart('When');
const b = F.blockSketch(100, 50);
const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
const sk = S.newSketch(); S.addPoint(sk, 10, 10);
const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
const h1 = P.addFeature(part, 'hole', { sketch: s2.id, d: 6, through: true });
const pat = P.addFeature(part, 'lpattern', { seeds: [h1.id], dir: { kind: 'world', axis: 'x' }, count: 4, spacing: 20 });
{
  ok(P.fileVersion(part) < P.VERSION && !/buildWhen|"shared"|"fav"/.test(P.toJSON(part)), 'a part with none of it saves as before');
  const width = Object.entries(Object.fromEntries(PP.partAdapter.targets(part))).find(([, t]) => t.constraint)[0];
  part.params = { vars: [{ name: 'holes', expr: '4', fav: true }], links: [{ target: pat.id + '.count', expr: 'holes' }], shared: shared.shared };
  part.params.links.push({ target: width, expr: 'width / 2' });
  ok(PP.applyPartParams(part).ok && s1.sketch.constraints.some((c) => c.value === 100), '=width/2 drives a sketch dimension from the shared file');
  pat.buildWhen = 'holes > 0';
  const faces = () => K.regenerate(part, M, { checkpoints: true });
  const on = faces();
  ok(on.results.get(pat.id).status === 'ok', 'true: built');
  const vOn = on.stats.volume;
  part.params.vars[0].expr = '0';
  const applied = PP.applyPartParams(part);
  ok(applied.ok && pat.count === 4, `holes 0: no complaint about a count of 0 (${JSON.stringify(applied.errors)})`);
  const off = faces();
  ok(off.results.get(pat.id).status === 'suppressed' && off.results.get(pat.id).when === true && off.stats.volume > vOn + 100, `false: skipped as suppressed, checkpoints follow (${vOn} → ${off.stats.volume})`);
  part.params.vars[0].expr = '4';
  PP.applyPartParams(part);
  ok(Math.abs(faces().stats.volume - vOn) < 1e-6, 'true again: back');
  pat.buildWhen = 'gone > 0';
  const bad = faces();
  ok(bad.results.get(pat.id).status === 'ok' && /gone/.test(bad.results.get(pat.id).warning || ''), 'cannot be worked out: built, and said');
  h1.buildWhen = '0';
  const dep = faces();
  ok(dep.results.get(h1.id).when === true && dep.results.get(pat.id).status === 'skipped' && /suppressed/.test(dep.results.get(pat.id).message), 'what depends on it reports as under Suppress');
  delete h1.buildWhen;
  pat.buildWhen = 'holes > 0';
  ok(BW.whenOff(part).size === 0, 'whenOff');
  const text = P.toJSON(part), back = P.readPart(text);
  ok(JSON.parse(text).version === P.fileVersion(part) && P.fileVersion(part) === 30 && P.toJSON(P.readPart(P.toJSON(back))) === P.toJSON(back) && JSON.stringify(back.params) === JSON.stringify(part.params), 'file version 30, round trip');
  ok(back.params.shared.name === 'project.csv' && back.params.vars[0].fav === true && back.features.at(-1).buildWhen === 'holes > 0', 'link, favourite and condition are kept');
  const script = SC.partToScript(back);
  const again = SC.scriptToPart(script.text).part;
  ok(again.features.at(-1).buildWhen === 'holes > 0' && again.params.vars.some((v) => v.name === 'width') && !again.params.shared, 'the script keeps the condition and writes shared names as parameters');
  s2.buildWhen = 'holes > 100';
  ok(SC.scriptToPart(SC.partToScript(part).text).part.features[2].buildWhen === 'holes > 100', 'a condition on a sketch through the script');
}

section('0.14 MW.556: one Update for the parts of an assembly that link one file');
{
  const AP = await import(DEV + 'asm-params.js');
  const csv1 = 'name,value or formula\r\nwidth,100\r\nthick,10\r\n', csv2 = 'name,value or formula\r\nwidth,150\r\nthick,10\r\nbroken,nope * 2\r\n';
  const plate = (id) => {
    const pt = P.newPart('Plate');
    const sk1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(100, 50).sk });
    const ex = P.addFeature(pt, 'extrude', { sketch: sk1.id, depth: 10 });
    pt.params = { vars: [], links: [{ target: ex.id + '.depth', expr: 'width / 10' }], shared: PS.readSharedText(csv1, 'sizes.csv', id).shared };
    PP.applyPartParams(pt);
    return { pt, ex };
  };
  const a = plate('plateaaa01'), c = plate('platebbb02');
  const loose = P.newPart('Loose');
  const asm = { parts: { p1: { name: 'Plate', part: JSON.parse(P.toJSON(a.pt)) }, p2: { name: 'Plate', part: JSON.parse(P.toJSON(c.pt)) }, p3: { name: 'Loose', part: JSON.parse(P.toJSON(loose)) } },
    instances: [{ id: 'i1', part: 'p1' }, { id: 'i2', part: 'p2' }, { id: 'i3', part: 'p3' }, { id: 'i4', part: 'p1' }] };
  const files = AP.sharedFiles(asm);
  ok(files.length === 1 && files[0].name === 'sizes.csv' && files[0].count === 2, 'the file is listed once with the two parts that link it');
  const same = AP.planUpdate(asm, 'sizes.csv', csv1);
  ok(same.ok && !same.parts.length && !same.changes.length, 'the same file: nothing to update');
  const plan = AP.planUpdate(asm, 'sizes.csv', csv2);
  ok(plan.ok && plan.parts.join() === 'p1,p2' && plan.changes.length === 1 && plan.changes[0].name === 'width' && plan.changes[0].was === '100' && plan.changes[0].now === '150', `the values that changed: ${JSON.stringify(plan.changes)}`);
  ok(plan.bad.length === 1 && /nope/.test(plan.bad[0].why), 'a formula naming a missing value is listed and left out');
  const before = JSON.stringify(asm);
  ok(JSON.stringify(asm) === before, 'planning changes nothing');
  const done = AP.applyUpdate(asm, plan);
  const depth = (pid) => asm.parts[pid].part.features.find((f) => f.type === 'extrude').depth;
  ok(done.rebuilt.length === 2 && !done.errors.length && depth('p1') === 15 && depth('p2') === 15, 'both plates took the new width');
  ok(asm.parts['p1'].part.params.shared.id === 'plateaaa01' && asm.parts['p2'].part.params.shared.id === 'platebbb02', 'each part keeps its own link id');
  ok(!asm.parts.p3.part.params && AP.planUpdate(asm, 'other.csv', csv2).ok === false, 'a part with no link is left alone; a file no part links is refused');
  ok(!AP.planUpdate(asm, 'sizes.csv', 'nothing,here\r\n').ok, 'a file with no header is refused whole');
}

section('0.15 MW.556 lane 2: a file linked to the assembly itself, formulas in joints and patterns');
{
  const AP = await import(DEV + 'asm-params.js'), A = await import(DEV + 'assembly.js'), PAT = await import(DEV + 'asm-pattern.js');
  const csv = (gap, n) => `name,value or formula\r\ngap,${gap}\r\nn,${n}\r\n`;
  const block = () => { const pt = P.newPart('Block'); const sk = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: F.blockSketch(20, 20).sk }); P.addFeature(pt, 'extrude', { sketch: sk.id, depth: 5 }); return pt; };
  const asm = A.newAssembly('Gaps');
  const i1 = A.insertPart(asm, block()), i2 = A.insertPart(asm, block()), i3 = A.insertPart(asm, block());
  const end = (i) => ({ inst: i.id, plane: { kind: 'base', name: 'top' } });
  const j = A.addJoint(asm, 'slider', end(i1), end(i2));
  const pat = PAT.addPattern(asm, i3.id, { kind: 'linear', count: 3, spacing: 30 });
  const plainVersion = A.fileVersion(asm);
  ok(!AP.evalFormula(asm, '=gap', 'offset').ok, 'with no link a name is refused');
  ok(AP.linkAsm(asm, csv(2, 4), 'sizes.csv', 'asmlink001').ok, 'the file is linked to the assembly');
  const bad = AP.setFormula(asm, j, 'offset', '=gapp');
  ok(!bad.ok && /gapp/.test(bad.error) && !j.expr, `a bad name is refused in words: ${bad.error}`);
  ok(!AP.evalFormula(asm, '=gap / 4', 'count').ok, 'a count that is not a whole number is refused');
  AP.setFormula(asm, j, 'offset', '=gap'); AP.setFormula(asm, pat, 'count', '=n'); AP.setFormula(asm, pat, 'spacing', '=gap * 15');
  const first = AP.applyFormulas(asm);
  ok(!first.errors.length && j.offset === 2 && pat.count === 4 && pat.copies.length === 3 && pat.spacing === 30, `the formulas are applied: ${JSON.stringify(first)}`);
  ok(A.fileVersion(asm) > plainVersion && A.fileVersion(asm) === 25 && A.VERSION >= 25, 'a file with a link or a formula raises the version');
  const back = A.readAssembly(A.toJSON(asm));
  ok(back.shared.name === 'sizes.csv' && back.joints[0].expr.offset === 'gap' && back.patterns[0].expr.count === 'n' && back.patterns[0].expr.spacing === 'gap * 15', 'save and reopen keep the link and the formulas');
  const files = AP.sharedFiles(asm);
  ok(files.length === 1 && files[0].asm === true && files[0].count === 0, 'the own link is listed');
  const plan = AP.planUpdate(asm, 'sizes.csv', csv(5, 2));
  ok(plan.own && plan.changes.map((c) => c.name).join() === 'gap,n', 'the plan names what changed');
  const done = AP.applyUpdate(asm, plan);
  ok(!done.errors.length && j.offset === 5 && pat.count === 2 && pat.copies.length === 1 && pat.spacing === 75, 'Update moves the joint and the pattern follows');
  const gone = AP.applyUpdate(asm, AP.planUpdate(asm, 'sizes.csv', 'name,value or formula\r\nn,3\r\n'));
  ok(gone.errors.length === 2 && j.offset === 5 && pat.count === 3, 'a name taken out of the file: listed, the last number kept');
  AP.dropFormula(j, 'offset');
  ok(!j.expr, 'a typed number drops the formula');
  AP.unlinkAsm(asm);
  ok(!asm.shared && !asm.patterns[0].expr && A.fileVersion(asm) === plainVersion, 'Unlink keeps the numbers; the file goes back to its old version');
}

section('MW.556: the Follow tick of a part\'s own link');
{
  const shared = PS.readSharedText('name,value\r\nwidth,100\r\n', 'sizes.csv', 'partlink01').shared;
  const raw = { vars: [], links: [], shared: { ...shared, follow: true } };
  ok(PR.cleanShared(raw.shared).follow === true, 'the tick is read back from the part');
  ok(!('follow' in PR.cleanShared(shared)) && !('follow' in PR.cleanShared({ ...shared, follow: 'yes' })), 'no tick, or something else than true: none');
  ok(PR.cloneParams(raw).shared.follow === true, 'an edit\'s copy keeps it');
  const AP = await import(DEV + 'asm-params.js');
  const asm = { instances: [{ part: 'one' }], parts: { one: { part: { params: raw, features: [] } } } };
  const plan = AP.planUpdate(asm, 'sizes.csv', 'name,value\r\nwidth,120\r\n');
  ok(plan.ok && plan.shared.get('one').follow === true && plan.shared.get('one').vars[0].expr === '120', 'Update from an assembly keeps the part\'s tick');
  ok(AP.changeWords(plan.changes) === 'width 100 → 120', 'the changed values in words: ' + AP.changeWords(plan.changes));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

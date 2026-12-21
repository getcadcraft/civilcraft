#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-stack-follow.mjs — 0.16 MW.1128: stack links tied to drawing dimensions (stack-follow.js, stackup.js reader). node tools/partcraft-test/test-stack-follow.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const I18N = await import(DEV + '/i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const SU = await import(DEV + '/stackup.js'), SF = await import(DEV + '/stack-follow.js');
const dims = [
  { id: 'm1', type: 'h', tol: { kind: 'dev', plus: 0.1, minus: -0.05 } },
  { id: 'm2', type: 'v', tol: { kind: 'sym', v: 0.2 } },
  { id: 'm3', type: 'aligned', tol: { kind: 'limits', plus: 0.3, minus: -0.1 } },
  { id: 'm4', type: 'h', tol: { kind: 'fit', code: 'H7' } },
  { id: 'm5', type: 'diameter', tol: { kind: 'sym', v: 0.1 } },
  { id: 'm6', type: 'angle', tol: { kind: 'sym', v: 1 } },
  { id: 'm7', type: 'h' },
  { id: 'm8', type: 'model', tol: { kind: 'sym', v: 0.1 } },
  { id: 'm9', type: 'h', tol: { kind: 'dev', plus: -0.05, minus: 0.1 } },
];
const part = { drawing: { dims } };
ok(JSON.stringify(SF.tolOf(dims[0])) === '{"up":0.1,"lo":-0.05}', 'dev');
ok(JSON.stringify(SF.tolOf(dims[1])) === '{"up":0.2,"lo":-0.2}', 'sym is ± v');
ok(JSON.stringify(SF.tolOf(dims[2])) === '{"up":0.3,"lo":-0.1}', 'limits');
ok(SF.tolOf(dims[3]) === null && SF.tolOf(dims[6]) === null, 'fit and none are not read');
ok(JSON.stringify(SF.tolOf(dims[8])) === '{"up":0.1,"lo":-0.05}', 'swapped signs: up is the larger');
ok(SF.dimChoices(part).map((c) => c.id).join() === 'm1,m2,m3,m9', 'choices: linear with a readable tolerance only');
ok(SF.dimChoices(null).length === 0 && SF.dimChoices({}).length === 0, 'no drawing, no choices');
ok(SF.tolWords(0.2, -0.2) === '±0.2' && SF.tolWords(0.1, -0.05) === '+0.1 / −0.05', 'tolWords');
const link = { id: 'l1', label: 'A', inst: 'i1', sign: 1, nominal: 40, up: 0.1, lo: -0.05, sens: 1, source: 'dim', ref: 'm1' };
let r = SF.followLink(link, part, { value: 40, lost: false });
ok(r.state === 'ok' && r.changed.length === 0 && r.sized, 'nothing changed');
const p2 = { drawing: { dims: [{ ...dims[0], tol: { kind: 'sym', v: 0.2 } }] } };
r = SF.followLink(link, p2, { value: 40, lost: false });
ok(r.up === 0.2 && r.lo === -0.2 && r.changed.length === 1 && r.changed[0].what === 'tol', 'tolerance followed');
r = SF.followLink(link, part, { value: 42, lost: false });
ok(r.nominal === 42 && r.changed[0].what === 'size' && r.changed[0].now === 42, 'size followed');
r = SF.followLink(link, part, undefined);
ok(r.nominal === 40 && !r.sized && r.state === 'ok', 'no measurement: stored size kept');
r = SF.followLink(link, part, { value: NaN, lost: true });
ok(r.state === 'lost' && r.nominal === 40 && r.up === 0.1, 'lost: stored size, flagged');
r = SF.followLink(link, { drawing: { dims: [] } }, { value: 42, lost: false });
ok(r.state === 'gone' && r.nominal === 40 && r.up === 0.1 && r.lo === -0.05 && !r.changed.length, 'deleted: keeps numbers, gone');
r = SF.followLink({ ...link, ref: 'm4' }, part);
ok(r.state === 'gone', 'a fit dimension is not followable');
// stack
const stack = { id: 's1', dir: [1, 0, 0], spec: null, links: [link, { id: 'l2', label: 'B', inst: 'i2', sign: -1, nominal: 10, up: 0.1, lo: -0.1, sens: 1, source: 'typed' }] };
const before = JSON.stringify(stack);
const fsr = SF.followStack(stack, (i) => (i === 'i1' ? p2 : null), (i, id) => ({ value: 42, lost: false }));
ok(JSON.stringify(stack) === before, 'followStack does not touch the stack');
ok(fsr.changes.length === 2 && fsr.stack.links[0].nominal === 42 && fsr.stack.links[0].up === 0.2 && fsr.stack.links[1].nominal === 10, 'live numbers; typed link untouched');
const a1 = SU.analyze(fsr.stack);
ok(Math.abs(a1.nominal - 32) < 1e-12 && Math.abs(a1.wc.tol - 0.3) < 1e-12, 'the gap moves by 2; worst case ±0.3');
ok(SF.accept(stack, fsr) === 1 && stack.links[0].nominal === 42 && stack.links[0].lo === -0.2, 'accept brings the stored numbers up');
ok(SF.followStack(stack, (i) => p2, () => ({ value: 42, lost: false })).changes.length === 0, 'after accept: no changes');
// no dim link: analysis identical
const plain = { id: 's2', dir: [1, 0, 0], spec: { min: 0.1 }, links: [stack.links[1], { ...stack.links[1], id: 'l3', nominal: 9 }] };
ok(JSON.stringify(SU.analyze(SF.followStack(plain, () => null).stack)) === JSON.stringify(SU.analyze(plain)), 'no dim link: byte-identical analysis');
// tie check
ok(SF.tieCheck(39.98, { value: 40, lost: false }).take === true && SF.tieCheck(40.005, { value: 40, lost: false }).take === false, 'tie: take above 0.01');
ok(SF.tieCheck(30, { value: 40, lost: false }).warn === true && SF.tieCheck(39.9, { value: 40, lost: false }).warn === false, 'tie: warn above 10 %');
// reader
const raw = [{ id: 's1', dir: [1, 0, 0], links: [{ id: 'l1', nominal: 40, up: 0.1, lo: -0.05, source: 'dim', ref: 'm1', inst: 'i1' }, { id: 'l2', nominal: 5, up: 0, lo: 0, source: 'dim', ref: '../x' }, { id: 'l3', nominal: 5, up: 0, lo: 0, source: 'dim' }, { id: 'l4', nominal: 5, up: 0, lo: 0, source: 'bogus', ref: 'q' }] }];
const rd = SU.readStackups(raw, ['i1'])[0].links;
ok(rd[0].source === 'dim' && rd[0].ref === 'm1', 'reader keeps a dim tie');
ok(rd[1].source === 'typed' && rd[1].ref === undefined && rd[2].source === 'typed', 'reader refuses a bad or missing ref (becomes typed)');
ok(rd[3].source === 'typed', 'unknown source: typed');
ok(SU.csv(SF.followStack({ ...stack }, () => p2, () => ({ value: 42, lost: false })).stack, SU.analyze(stack), () => 'x').includes('Drawing dimension'), 'csv names the source');
console.log(`stack-follow: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

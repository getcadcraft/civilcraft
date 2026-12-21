#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-project-policy.mjs — 0.16 MW.1080: project-policy.js (DOM-free): readPolicy refusals, policyText round trip, diff, diffWords.
 *   node tools/partcraft-test/test-project-policy.mjs
 */
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const PP = await import(new URL('project-policy.js', D));
const N = await import(new URL('new-design-defaults.js', D));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const defaults = { v: 1, sizeUnits: { unit: 'in', places: 3 }, material: { name: 'PETG', density: 1.27 }, printClearance: 0.3, grid: true, autoRel: false };
const text = PP.policyText({ mode: 'required', by: 'Ana', defaults, at: '2026-12-18T10:00:00Z' });
const back = PP.readPolicy(text);
ok(back && back.mode === 'required' && back.by === 'Ana' && back.at === '2026-12-18T10:00:00Z', 'round trip header');
ok(JSON.stringify(back.defaults) === JSON.stringify(N.clean(defaults)), 'round trip defaults');
ok(PP.readPolicy(PP.policyText({ mode: 'other', defaults })).mode === 'suggested', 'unknown mode written as suggested');
const raw = (o) => JSON.stringify({ app: 'PartCraft', kind: 'design-policy', version: 1, mode: 'suggested', defaults, ...o });
ok(PP.readPolicy(raw({})) !== null, 'good file');
ok(PP.readPolicy('{ damaged') === null, 'damaged text');
ok(PP.readPolicy('') === null, 'empty');
ok(PP.readPolicy('[]') === null, 'array');
ok(PP.readPolicy(raw({ app: 'Other' })) === null, 'wrong app');
ok(PP.readPolicy(raw({ kind: 'x' })) === null, 'wrong kind');
ok(PP.readPolicy(raw({ version: 2 })) === null, 'newer version');
ok(PP.readPolicy(raw({ version: 0 })) === null, 'version 0');
ok(PP.readPolicy(raw({ mode: 'strict' })) === null, 'wrong mode');
ok(PP.readPolicy(raw({ defaults: { v: 2 } })) === null, 'defaults clean refuses');
ok(PP.readPolicy(raw({ defaults: null })) === null, 'no defaults');
ok(PP.readPolicy(new TextEncoder().encode(raw({}))) !== null, 'bytes accepted');
let threw = false; try { PP.policyText({ mode: 'suggested', defaults: { v: 9 } }); } catch { threw = true; }
ok(threw, 'policyText refuses bad defaults');

const part = { sizeUnits: { unit: 'in', places: 3 }, material: { name: 'PETG', density: 1.27 }, printClearance: 0.3 };
const env = { grid: true, settings: { autoRel: false } };
ok(PP.diff(part, defaults, env).length === 0, 'a following design differs in nothing');
const keys = (l) => l.map((d) => d.key + (d.local ? '*' : '')).join(',');
ok(keys(PP.diff({ ...part, sizeUnits: undefined }, defaults, env)) === 'sizeUnits', 'units differ');
ok(keys(PP.diff({ ...part, sizeUnits: { unit: 'in', places: 2 } }, defaults, env)) === 'sizeUnits', 'inch places differ');
ok(keys(PP.diff({ ...part, material: { name: 'PLA', density: 1.24 } }, defaults, env)) === 'material', 'material differs');
ok(keys(PP.diff({ ...part, material: undefined }, defaults, env)) === 'material', 'no material differs');
ok(keys(PP.diff({ ...part, printClearance: 0.2 }, defaults, env)) === 'printClearance', 'clearance differs');
ok(keys(PP.diff({ ...part, printClearance: undefined }, defaults, env)) === 'printClearance', 'no clearance differs');
ok(keys(PP.diff({ ...part, sketchGrid: { step: 2, every: 5 } }, { ...defaults, sketchGrid: { step: 5, every: 5 } }, env)) === 'sketchGrid', 'spacing differs');
ok(PP.diff({ ...part, material: { name: 'ABS', density: 1 }, printClearance: 1 }, { v: 1, sizeUnits: defaults.sizeUnits }, env).length === 0, 'a policy with no material or clearance says nothing of them');
ok(keys(PP.diff({ ...part, sketchGrid: { step: 2, every: 5 } }, { v: 1, sizeUnits: defaults.sizeUnits }, env)) === '', 'no spacing in policy says nothing');
ok(keys(PP.diff(part, { v: 1 }, env)) === 'sizeUnits', 'a policy with no units asks for millimeters');
const loc = PP.diff(part, defaults, { grid: false, settings: { autoRel: true } });
ok(keys(loc) === 'grid*,autoRel*', 'local keys listed apart: ' + keys(loc));
ok(PP.differs(loc).length === 0, 'local keys are never counted');
ok(PP.diff(part, { v: 9 }, env).length === 0, 'an unreadable record says nothing');

const T = { 'ndd.pol.none': 'none', 'ndd.pol.on': 'on', 'ndd.pol.off': 'off' };
const t = (k, p = {}) => (T[k] || k) + (p.has !== undefined ? `|${p.has}|${p.want}` : '');
const unit = (r) => (r ? r.unit : 'mm');
const w = PP.diffWords(PP.diff({ ...part, sizeUnits: undefined }, defaults, env)[0], { t, unit });
ok(w === 'ndd.pol.diff.sizeunits|mm|in', 'diffWords units: ' + w);
ok(PP.diffWords({ key: 'material', want: { name: 'PETG' }, has: null }, { t, unit }) === 'ndd.pol.diff.material|none|PETG', 'diffWords material');
ok(PP.diffWords({ key: 'printClearance', want: 0.3, has: 0.1 }, { t, unit }) === 'ndd.pol.diff.printclearance|0.1 mm|0.3 mm', 'diffWords clearance');
ok(PP.diffWords({ key: 'grid', want: true, has: false, local: true }, { t, unit }) === 'ndd.pol.diff.grid|off|on', 'diffWords grid');
console.log(`project-policy: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

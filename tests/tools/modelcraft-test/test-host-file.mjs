#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-host-file.mjs: the host file's reader in Node (MW.1685): sections, broken files, unknown entries, the profile file,
 * what a stored record reads as under a host and what the copy keeps, and ModelCraft's settings file.
 *   node tools/modelcraft-test/test-host-file.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets');
await import(path.join(PUB, 'scripts/host-file.js'));
const H = globalThis.ccHostFile;
const M = await import(path.join(PUB, 'apps/modelcraft/dev/settings-file.js'));
const C = await import(path.join(PUB, 'apps/modelcraft/dev/class-link.js'));

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a));
const codes = (r) => r.problems.map((p) => p[0] + (p[1].key ? ':' + p[1].key : ''));

const file = JSON.stringify({ modelcraft: { class: 'beginner' }, partcraft: { profile: 'school.json', profileWins: true, fixed: ['scroll', 'orbit', 'scroll'] } });
let r = H.parse(file, 'modelcraft');
eq([r.cls, r.profile, r.fixed, r.problems], ['beginner', null, [], []], 'the modelcraft section');
r = H.parse(file, 'partcraft');
eq([r.cls, r.profile, r.profileWins, r.fixed, r.problems], [null, 'school.json', true, ['scroll', 'orbit'], []], 'the partcraft section, no doubles');
eq(H.parse('{}', 'modelcraft').problems, [], 'an empty file says nothing');
eq(H.parse('\uFEFF' + file, 'modelcraft').cls, 'beginner', 'a byte order mark');
for (const t of ['', '{', 'nope', '[1]', 'null']) eq(codes(H.parse(t, 'modelcraft')), ['json'], 'broken: ' + t);
r = H.parse('{"modelcraf": {}, "modelcraft": {"class": "beginner", "colour": 1}}', 'modelcraft');
eq([r.cls, codes(r)], ['beginner', ['key:modelcraf', 'key:modelcraft.colour']], 'unknown entries are named, the rest holds');
r = H.parse('{"partcraft": {"class": "beginner", "profileWins": "yes", "fixed": "scroll"}}', 'partcraft');
eq([r.cls, r.profileWins, r.fixed, codes(r)], [null, false, [], ['value:partcraft.class', 'value:partcraft.profileWins', 'value:partcraft.fixed']], 'wrong values');
for (const bad of ['../x.json', 'a/b.json', 'https://e.example/x.json', '.hidden.json', 'x.txt']) eq(H.parse(JSON.stringify({ partcraft: { profile: bad } }), 'partcraft').profile, null, 'profile name refused: ' + bad);

eq(H.readProfile('{"format":"partcraft-settings","version":1,"app":"partcraft","profiles":[{"name":"a","values":{"scroll":"mouse"}}]}', 'partcraft').values, { scroll: 'mouse' }, 'a PartCraft profile file');
eq(H.readProfile('{"format":"modelcraft-settings","version":1,"app":"modelcraft","values":{"snap":false}}', 'modelcraft').values, { snap: false }, 'a ModelCraft settings file');
eq(H.readProfile('{"format":"modelcraft-settings","version":1,"app":"modelcraft","values":{}}', 'partcraft').problem, 'format', 'another app’s file');
eq(H.readProfile('x', 'partcraft').problem, 'json', 'not JSON');

const values = { scroll: 'mouse', orbit: 'middle', corner: 'axes' };
const eff = (person, copy, o = {}) => JSON.parse(H.effective({ object: true, person, copy, values, fixed: new Set(o.fixed || []), wins: !!o.wins }));
eq(eff(null, null), values, 'nothing stored: the profile');
eq(eff('{"scroll":"trackpad","x":1}', null), { scroll: 'trackpad', orbit: 'middle', corner: 'axes', x: 1 }, 'the person’s own value stays');
eq(eff('{"scroll":"trackpad"}', null, { wins: true }).scroll, 'mouse', 'the profile wins');
eq(eff('{"scroll":"trackpad"}', '{"corner":"none"}', { fixed: ['scroll'] }), { scroll: 'mouse', orbit: 'middle', corner: 'none' }, 'fixed comes from the profile, a change in the copy stays');
eq(eff('{"autoRel":false}', '{"autoRel":false}', { fixed: ['autoRel'] }).autoRel, undefined, 'fixed and not in the profile: the app’s default');
const keep = (person, text, o = {}) => JSON.parse(H.keepObject({ person, text, values, fixed: new Set(o.fixed || []), wins: !!o.wins }));
eq(keep(null, JSON.stringify(values)), {}, 'writing back what was read keeps nothing: the host can change the profile later');
eq(keep('{"scroll":"trackpad"}', '{"scroll":"trackpad","orbit":"left","corner":"axes"}'), { orbit: 'left' }, 'only what was changed');
eq(keep(null, '{"scroll":"trackpad"}', { fixed: ['scroll'] }), {}, 'a fixed option is never kept');
const one = (person, copy, o = {}) => H.effective({ object: false, person, copy, values: { layout: 'docked' }, fixed: new Set(o.fixed || []), wins: !!o.wins, name: 'layout' });
eq([one(null, null), one('vector', null), one('vector', null, { wins: true }), one('vector', 'rhino'), one('vector', 'rhino', { fixed: ['layout'] })], ['docked', 'vector', 'docked', 'rhino', 'docked'], 'one-value records');

// ModelCraft's settings file reads back as a profile
const store = { 'cc-workspace': 'docked', 'cc-mc-my-shapes': '[{"id":"a"}]', 'cc-mc-size-from-middle': '1' };
const out = M.settingsFile.build({ settings: { snap: false, keys: 'blender', bedOwn: null }, style: { builtin: true, id: 'modeler' }, storage: { getItem: (k) => store[k] ?? null } });
const back = H.readProfile(out.text, 'modelcraft').values;
eq(back, { snap: false, menuStyle: 'modeler', layout: 'docked', myShapes: [{ id: 'a' }], sizeFromMiddle: true }, 'ModelCraft export');
eq(M.OUTSIDE, H.OUTSIDE.modelcraft, 'one table of the names kept outside the settings');

// one answer to "is this a class window"
ok(C.heldClass('?class=beginner') === 'beginner' && C.heldClass('') === null, 'no host: the address');
globalThis.ccHost = { app: 'modelcraft', heldClass: () => 'beginner' };
ok(C.heldClass('?class=off') === 'beginner', 'the host file holds whatever the address says');
delete globalThis.ccHost;

// MW.1813: hidden tools and setups
const two = JSON.stringify({ modelcraft: { class: 'beginner', profile: 'a.json', fixed: ['snap', 'hide:draw.line'], hide: ['draw.line', 'draw.rect', 'draw.line'],
  setups: { short: { profile: 'b.json', hide: ['draw.circle'] }, full: { hide: [] } } } });
r = H.parse(two, 'modelcraft');
eq([r.hide, r.setup, r.profile, r.problems], [['draw.line', 'draw.rect'], null, 'a.json', []], 'hide: no doubles; no name: the section');
r = H.parse(two, 'modelcraft', 'short');
eq([r.setup, r.profile, r.hide, r.cls, r.fixed, r.problems], ['short', 'b.json', ['draw.circle'], 'beginner', ['snap', 'hide:draw.line'], []], 'a setup over the section, key by key');
r = H.parse(two, 'modelcraft', 'full');
eq([r.setup, r.hide, r.profile], ['full', [], 'a.json'], 'an empty list in a setup replaces the section’s');
r = H.parse(two, 'modelcraft', 'nosuch');
eq([r.setup, r.hide, codes(r)], [null, ['draw.line', 'draw.rect'], ['setup:nosuch']], 'an unknown setup name: the section holds');
eq(codes(H.parse(two, 'modelcraft', '__proto__')), ['setup:__proto__'], 'a name that is no setup of the file');
eq(codes(H.parse('{}', 'modelcraft', 'short')), ['setup:short'], 'a name with no section');
for (const bad of ['"draw.line"', '[1]', '[""]', JSON.stringify(Array.from({ length: 401 }, (_, i) => 't' + i))]) {
  r = H.parse('{"modelcraft": {"class": "beginner", "hide": ' + bad + '}}', 'modelcraft');
  eq([r.hide, r.cls, codes(r)], [[], 'beginner', ['value:modelcraft.hide']], 'hide refused: ' + bad.slice(0, 20));
}
r = H.parse('{"modelcraft": {"setups": [1]}}', 'modelcraft');
eq(codes(r), ['value:modelcraft.setups'], 'setups must be an object');
r = H.parse(JSON.stringify({ modelcraft: { setups: Object.fromEntries(Array.from({ length: 41 }, (_, i) => ['s' + i, {}])) } }), 'modelcraft', 's1');
eq([r.setup, codes(r)], [null, ['value:modelcraft.setups', 'setup:s1']], 'at most 40 setups');
r = H.parse('{"modelcraft": {"hide": ["a"], "setups": {"Bad Name": {}, "ok": {"hide": 3, "setups": {}}, "no": 4}}}', 'modelcraft', 'ok');
eq([r.setup, r.hide, codes(r)], ['ok', ['a'], ['value:modelcraft.setups.Bad Name', 'key:modelcraft.setups.ok.setups', 'value:modelcraft.setups.ok.hide', 'value:modelcraft.setups.no']], 'a bad key in a setup: the section’s value holds');
eq([H.recordPrefix('/lab/', null), H.recordPrefix('/lab/', 'short')], ['cc-host:/lab/:', 'cc-host:/lab/:short:'], 'record keys per setup, today’s key without one');
eq(H.splitFixed(['snap', 'hide:draw.line', 'hide:']), { options: ['snap'], refused: ['draw.line'] }, '"hide:<id>" apart from the fixed options');

console.log(`test-host-file: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-settings-profiles.mjs — 0.14 MW.479: settings-profiles.js (DOM-free): save, update, rename, remove, diff, apply, undo apply,
 * export and import, unknown keys, wrong types, wrong format, the 30 limit, the keys carried.
 *   node tools/partcraft-test/test-settings-profiles.mjs
 */
import fs from 'node:fs';
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const P = await import(new URL('settings-profiles.js', D));
const { VIEW_DEFAULTS } = await import(new URL('view-turn.js', D));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

// the defaults as partcraft.js has them (its SET_DEFAULTS line is read, so a key added there shows up here)
const src = fs.readFileSync(new URL('partcraft.js', D), 'utf8');
const line = src.split('\n').find((l) => l.includes('const SET_DEFAULTS = {'));
const own = line.slice(line.indexOf('{ ...VIEW_DEFAULTS,') + 19, line.lastIndexOf('};')).replace(/\/\/.*$/, '');
const names = [...own.matchAll(/(?:^|,)\s*(\w+):/g)].map((m) => m[1]);
const DEF = { ...VIEW_DEFAULTS, ownButtons: { ...VIEW_DEFAULTS.ownButtons }, orbit: 'left', scroll: 'auto', autoRel: true, offerDefine: true, corner: 'cube', threads: 'auto', bed: null, wallMin: 0.8, planes: true, stampLine: false, thinLines: false, readableNotes: false, dimDraw: true, lightDisplay: false, markMenu: false, markOpen: 'right', markRings: {}, socketReach: null, stepHidden: false, stepPreview: true };
ok(names.length >= 20 && names.every((n) => n in DEF) && Object.keys(DEF).filter((k) => !(k in VIEW_DEFAULTS)).every((k) => names.includes(k)), 'the test defaults match partcraft.js: ' + names.join(','));

// ---- the keys carried: all of the defaults, none that looks like a credential
const keys = P.profileKeys(DEF);
ok(keys.length === Object.keys(DEF).length && keys.includes('orbit') && keys.includes('dimDraw') && keys.includes('turnStyle'), 'every default key is carried');
ok(!keys.some((k) => /token|secret|passw|account|auth|session|cookie|key$|licen|mail|user/i.test(k)), 'no key that names a credential: ' + keys.join(','));
ok(!P.profileKeys({ ...DEF, apiKey: 'x', authToken: 'y', userEmail: 'z' }).some((k) => ['apiKey', 'authToken', 'userEmail'].includes(k)), 'credential-like keys are left out whatever the defaults grow');
ok(P.looksSecret('x', 'sk-abcdefgh12345') && P.looksSecret('x', 'Bearer abc') && !P.looksSecret('markOpen', 'key'), 'values that look like keys');

// ---- save
const laptop = { ...DEF, orbit: 'middle', autoRel: false, dimDraw: false };
let st = P.emptyState();
let r = P.save(st, '  Laptop ', laptop, DEF, { now: 1000, id: 'a1' });
ok(r.ok && r.profile.name === 'Laptop' && r.profile.id === 'a1' && r.profile.values.orbit === 'middle' && Object.keys(r.profile.values).length === keys.length, 'save');
st = r.state;
ok(P.save(st, 'laptop', DEF, DEF).code === 'name_used' && P.save(st, 'laptop', DEF, DEF).id === 'a1', 'a name in use (any case) is refused with the id to update');
ok(P.save(st, '   ', DEF, DEF).code === 'name_empty' && P.save(st, 'x'.repeat(61), DEF, DEF).code === 'name_long' && P.save(st, 'x'.repeat(60), DEF, DEF).ok, 'name rules');
st = P.save(st, 'Desk', DEF, DEF, { now: 2000, id: 'b2' }).state;
ok(P.list(st).map((p) => p.name).join() === 'Desk,Laptop', 'list by name');

// ---- diff, apply, undo
let d = P.diff(P.find(st, 'a1'), DEF, DEF);
ok(d.length === 3 && d.map((x) => x.key).sort().join() === 'autoRel,dimDraw,orbit' && d.find((x) => x.key === 'orbit').from === 'left' && d.find((x) => x.key === 'orbit').to === 'middle', 'diff shows three lines');
ok(P.diff(P.find(st, 'b2'), DEF, DEF).length === 0, 'diff of the same is empty');
let a = P.apply(st, 'a1', DEF, DEF);
ok(a.ok && a.settings.orbit === 'middle' && a.settings.autoRel === false && a.settings.dimDraw === false && a.settings.corner === 'cube' && a.changed.length === 3, 'apply');
ok(a.state.before && a.state.before.orbit === 'left' && DEF.orbit === 'left', 'apply keeps what it replaced; the input is untouched');
st = a.state;
let u = P.undo(st, a.settings, DEF);
ok(u.ok && u.settings.orbit === 'left' && u.settings.autoRel === true && u.settings.dimDraw === true && u.state.before === null, 'undo apply puts the old values back');
ok(P.undo(u.state, u.settings, DEF).code === 'nothing_before', 'undo with nothing before');
ok(P.apply(st, 'zz', DEF, DEF).code === 'missing', 'apply: missing');
const none = P.apply(P.emptyState(), 'x', DEF, DEF); ok(!none.ok, 'apply on empty');
st = u.state;
const noop = P.apply(st, 'b2', DEF, DEF); ok(noop.ok && noop.changed.length === 0 && noop.state.before === null, 'applying what is already set changes nothing and keeps no undo');

// ---- update, rename, remove
const up = P.update(st, 'b2', { ...DEF, corner: 'axes' }, DEF, { now: 5000 });
ok(up.ok && up.profile.values.corner === 'axes' && up.profile.saved === 5000 && up.profile.id === 'b2' && up.profile.name === 'Desk', 'update');
ok(P.rename(st, 'b2', 'Home').state.profiles.find((p) => p.id === 'b2').name === 'Home' && P.rename(st, 'b2', 'Laptop').code === 'name_used' && P.rename(st, 'b2', 'DESK').ok && P.rename(st, 'qq', 'x').code === 'missing', 'rename');
ok(P.remove(st, 'a1').state.profiles.length === 1 && P.remove(st, 'nope').code === 'missing', 'remove');

// ---- stored text round trip, bad stored data
const rs = P.readState(P.serialize(a.state), DEF);
ok(rs.profiles.length === 2 && rs.before.orbit === 'left' && JSON.stringify(rs.profiles[0].values) === JSON.stringify(a.state.profiles[0].values), 'storage round trip');
ok(P.readState('{{{', DEF).profiles.length === 0 && P.readState(null, DEF).before === null && P.readState('{"profiles":[{"id":"q","name":"","values":{}}]}', DEF).profiles.length === 0, 'bad stored data gives an empty list');
const dirty = P.readState({ profiles: [{ id: 'x', name: 'N', saved: 1, values: { orbit: 'sideways', autoRel: true, nope: 1 } }] }, DEF);
ok(Object.keys(dirty.profiles[0].values).join() === 'autoRel', 'stored values are cleaned');

// ---- export and import
const ex = P.exportFile(a.state, ['a1']);
ok(ex.format === 'partcraft-settings' && ex.version === 1 && ex.app === 'partcraft' && ex.profiles.length === 1 && ex.profiles[0].name === 'Laptop' && !('id' in ex.profiles[0]), 'export one');
ok(P.exportFile(a.state).profiles.length === 2, 'export all');
const text = JSON.stringify(ex);
ok(!/[A-Za-z]{4,} [A-Za-z]{4,} [A-Za-z]{4,}/.test(text.replace(/"name":"[^"]*"/g, '')), 'the file holds keys and values, no sentences');
const fresh = P.importFile(P.emptyState(), text, DEF);
ok(fresh.ok && fresh.added === 1 && fresh.skipped === 0 && fresh.state.profiles[0].name === 'Laptop' && fresh.state.before === null, 'import into an empty list');
const lp = fresh.state.profiles[0];
ok(P.apply(fresh.state, lp.id, DEF, DEF).settings.orbit === 'middle', 'the imported profile applies');
ok(JSON.stringify(P.diff(lp, laptop, DEF)) === '[]', 'round trip: same values');
const again = P.importFile(fresh.state, text, DEF);
ok(again.state.profiles.map((p) => p.name).join() === 'Laptop,Laptop (2)', 'a name in use gets (2): ' + again.state.profiles.map((p) => p.name));
ok(P.importFile(again.state, text, DEF).state.profiles[2].name === 'Laptop (3)', '(3)');
const odd = { format: 'partcraft-settings', version: 1, app: 'partcraft', profiles: [{ name: 'Odd', values: { orbit: 'middle', futureThing: 1, dimDraw: 'yes', corner: 'axes' } }] };
const o2 = P.importFile(P.emptyState(), odd, DEF);
ok(o2.ok && o2.skipped === 2 && o2.unknown === 1 && o2.wrongType === 1 && o2.state.profiles[0].values.orbit === 'middle' && o2.state.profiles[0].values.corner === 'axes' && !('dimDraw' in o2.state.profiles[0].values), 'unknown key and wrong type: two skipped, the rest there');
ok(P.importFile(P.emptyState(), { ...odd, profiles: [{ name: 'S', values: { apiToken: 'abc', orbit: 'left' } }] }, DEF).unknown === 1, 'a credential-named key is skipped');
ok(P.importFile(P.emptyState(), { ...odd, profiles: [{ name: 'S', values: { threads: 99999, wallMin: 50, bed: [1, 2, 3], ownButtons: { left: 'fly' } } }] }, DEF).wrongType === 4, 'out-of-range values are wrong types');
ok(P.importFile(P.emptyState(), { format: 'other', version: 1, app: 'partcraft', profiles: [] }, DEF).code === 'format', 'other format refused');
ok(P.importFile(P.emptyState(), '[1,2', DEF).code === 'format' && P.importFile(P.emptyState(), 'null', DEF).code === 'format', 'not JSON / not an object');
ok(P.importFile(P.emptyState(), { ...odd, app: 'modelcraft' }, DEF).code === 'app', 'another app refused');
ok(P.importFile(P.emptyState(), { ...odd, version: 2 }, DEF).code === 'version' && P.importFile(P.emptyState(), { ...odd, profiles: [] }, DEF).code === 'empty', 'newer version, empty file');
ok(P.fileName('Lap/top: 1') === 'Lap_top_ 1.partcraft-settings.json' && P.fileName('') === 'profiles.partcraft-settings.json', 'file name');

// ---- the limit
let big = P.emptyState();
for (let i = 0; i < 30; i++) { const s = P.save(big, 'P' + i, DEF, DEF); ok(s.ok, 'save ' + i); big = s.state; }
ok(P.save(big, 'one more', DEF, DEF).code === 'limit', 'the 31st is refused');
const imp = P.importFile(big, odd, DEF);
ok(imp.ok && imp.added === 0 && imp.dropped === 1, 'import at the limit adds none and counts them');
const part = P.importFile(P.remove(big, big.profiles[0].id).state, { ...odd, profiles: [odd.profiles[0], { name: 'B', values: {} }] }, DEF);
ok(part.added === 1 && part.dropped === 1, 'import stops at 30');

console.log(`test-settings-profiles: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

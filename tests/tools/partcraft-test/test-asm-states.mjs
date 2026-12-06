#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-asm-states.mjs: MW.8 named assembly states (asm-states.js, assembly.js file version 10). node tools/partcraft-test/test-asm-states.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');
(await import(DEV + '/i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + '/lang/en.json', 'utf8')) });
const A = await import(DEV + '/assembly.js'), P = await import(DEV + '/part.js'), ST = await import(DEV + '/asm-states.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const front = { kind: 'base', name: 'front' };

const asm = A.newAssembly('S');
const part = P.newPart('Box');
const a = A.insertPart(asm, part), b = A.insertPart(asm, part, { pid: a.part }), c = A.insertPart(asm, part, { pid: a.part });
const j = A.addJoint(asm, 'revolute', { inst: a.id, plane: front }, { inst: b.id, plane: front }, { angle: 10 });
ok(A.fileVersion(asm) === 2 && A.VERSION === 10, 'no states: file version stays what the contents need (' + A.fileVersion(asm) + '), reader is 10');

const s1 = ST.captureState(asm, 'Closed');
ok(s1.id === 'q' + (+s1.id.slice(1)) && Object.keys(s1.parts).length === 3 && s1.joints[j.id].angle === 10, 'a state keeps every part and every joint value');
ok(A.fileVersion(asm) === 10, 'with a state the file says version 10 (0.12.1 reads up to 9)');
ok(JSON.parse(A.toJSON(asm)).version === 10, 'toJSON writes version 10');
// change things, second state
c.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1]; c.hidden = true; j.angle = 90;
const s2 = ST.captureState(asm, 'Open');
ok(!ST.stateMatches(asm, s1.id) && ST.stateMatches(asm, s2.id), 'matches tells which state the assembly is in');
ok(throws(() => ST.captureState(asm, 'open'), /already called/), 'a name already in use is refused (any case)');
// switch back
const r = ST.applyState(asm, s1.id);
ok(c.place[12] === 0 && !c.hidden && j.angle === 10 && r.parts === 3 && r.joints === 1 && ST.stateMatches(asm, s1.id), 'switching puts places, visibility and joint values back');
ST.applyState(asm, s2.id);
ok(c.place[12] === 50 && c.hidden === true && j.angle === 90, 'and forward again');
// update, rename, delete
c.place[12] = 70; ST.updateState(asm, s2.id);
ok(s2.parts[c.id].place[12] === 70 && ST.stateMatches(asm, s2.id), 'update saves the assembly as it is now');
ST.renameState(asm, s2.id, 'Wide open');
ok(asm.states[1].name === 'Wide open' && throws(() => ST.renameState(asm, s2.id, 'closed'), /already/) && throws(() => ST.renameState(asm, s2.id, '  '), /needs a name/), 'rename; a used or empty name is refused');
// a part added later stays as it is; a removed part does not break a state
const d = A.insertPart(asm, part, { pid: a.part });
d.place = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 9, 9, 9, 1];
ST.applyState(asm, s1.id);
ok(d.place[12] === 9 && !d.hidden, 'a part added after the state stays where it is');
A.removeInstance(asm, c.id);
ok(!(c.id in asm.states[0].parts) && ST.applyState(asm, s1.id).parts === 2, 'removing a part drops it from the states; the rest still switch');
// file round trip + untrusted data
const back = A.readAssembly(A.toJSON(asm));
ok(back.states.length === 2 && back.states[1].name === 'Wide open' && back.version === 10 && JSON.stringify(back.states) === JSON.stringify(asm.states), 'states survive save and open');
const raw = JSON.parse(A.toJSON(asm));
raw.states[0].parts.i999 = { place: new Array(16).fill(0) };   // a part that is not in the file: ignored
raw.states[0].joints.j999 = { angle: 1 };
ok(!('i999' in A.readAssembly(raw).states[0].parts), 'a state naming a part the file lacks is read without it');
raw.states[1].parts[a.id].place = [1, 2];
ok(throws(() => A.readAssembly(raw), /states/), 'a bad place is refused');
const raw2 = JSON.parse(A.toJSON(asm)); raw2.states[1].id = raw2.states[0].id;
ok(throws(() => A.readAssembly(raw2), /./), 'a repeated id is refused');
const raw3 = JSON.parse(A.toJSON(asm)); raw3.version = 9;
ok(A.readAssembly(raw3).states.length === 2, 'the reader does not depend on the stated version');
const raw4 = JSON.parse(A.toJSON(asm)); raw4.version = 11;
ok(throws(() => A.readAssembly(raw4), /./), 'a newer file is refused by version');
// delete all: back to old version
ST.deleteState(asm, asm.states[0].id); ST.deleteState(asm, asm.states[0].id);
ok(!asm.states && A.fileVersion(asm) === 2, 'no states left: no key, version back to what the contents need');
ok(throws(() => ST.deleteState(asm, 'q1'), /not in the assembly/), 'deleting a missing state says so');
// a file without states opens as before
ok(!A.readAssembly(A.toJSON(asm)).states, 'old files open unchanged');
console.log(`asm-states: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

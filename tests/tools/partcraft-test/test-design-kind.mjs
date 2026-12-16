#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-design-kind.mjs — 0.15 MW.392: design-kind.js, and designKind through the part and assembly file readers.
 *   node tools/partcraft-test/test-design-kind.mjs
 */
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const K = await import(new URL('design-kind.js', D));
const P = await import(new URL('part.js', D));
const A = await import(new URL('assembly.js', D));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

const part = P.newPart('Block');
ok(K.partKind(part) === 'part' && !('designKind' in JSON.parse(P.toJSON(part))), 'a part writes nothing and is a part');
ok(K.mark(part, 'both') && !K.mark(part, 'both'), 'mark says when it changed');
ok(K.partKind(P.readPart(P.toJSON(part))) === 'both', 'both survives a part file');
ok(K.mark(part, 'part') && !('designKind' in part), 'back to part leaves no field');
for (const bad of ['assembly', 'x', 3, null, { a: 1 }]) ok(!('designKind' in P.readPart({ ...JSON.parse(P.toJSON(part)), designKind: bad })), 'a part file with designKind ' + JSON.stringify(bad) + ' is a part');
const asm = A.newAssembly('A');
ok(K.asmKind(A.readAssembly(A.toJSON(asm))) === 'assembly', 'an assembly file without the field is an assembly');
K.mark(asm, 'both');
ok(K.asmKind(A.readAssembly(A.toJSON(asm))) === 'both', 'both survives an assembly file');
ok(!('designKind' in A.readAssembly({ ...JSON.parse(A.toJSON(asm)), designKind: 'part' })), 'an unknown value in an assembly file is dropped');

ok(K.kindFromName('a.partcraft.json') === 'part' && K.kindFromName('A.PartCraft-ASM.json') === 'assembly' && K.kindFromName('x.step') === null, 'kind from a file name');
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
ok(K.readPrefs(store).kind === 'part' && K.readPrefs(store).ask, 'defaults: Part, ask');
K.writePrefs(store, { kind: 'assembly', ask: false });
ok(K.readPrefs(store).kind === 'assembly' && !K.readPrefs(store).ask, 'the choice is remembered');
mem.set(K.PREFS_KEY, '{bad');
ok(K.readPrefs(store).kind === 'part', 'bad stored data: defaults');
K.noteKind(store, 'a.partcraft.json', 'both');
ok(K.kindOfName(store, 'a.partcraft.json') === 'both' && K.kindOfName(store, 'b.partcraft.json') === 'part', 'a noted name wins over its extension');
for (let i = 0; i < 300; i++) K.noteKind(store, i + '.partcraft.json', 'part');
ok(JSON.parse(mem.get(K.NAMES_KEY)).length === 200, 'the names list is bounded');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

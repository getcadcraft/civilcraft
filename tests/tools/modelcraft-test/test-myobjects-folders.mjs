#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.503: the folder tree of My objects (lib/myobjects/folders.js): move, nest, remove a folder, search. DOM-free.
import * as F from '../../lib/myobjects/folders.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
const cards = ['Basin', 'Tap', 'Oven', 'Bin', 'Chair'].map((name, i) => ({ uuid: 'u' + i, name, maker: i === 1 ? 'Acme' : '', model: '', category: 'x', folder: '' }));
const set = (cs, plan) => cs.map((c) => { const ch = (plan.changes || []).find((x) => x.uuid === c.uuid); return ch ? { ...c, folder: ch.folder } : c; });
ok(F.cleanPath(' Kitchen / Sinks/ ') === 'Kitchen/Sinks' && F.cleanPath('') === '' && F.cleanPath('a/b/c/d/e') === null && F.cleanPath('x'.repeat(41)) === null && F.cleanPath('x'.repeat(40)) === 'x'.repeat(40), 'cleanPath: trims, 4 levels, 40 characters');
ok(F.cleanName('a/b') === null && F.cleanName('  ') === null && F.cleanName(' Kitchen ') === 'Kitchen', 'cleanName');
// two objects into Kitchen, a Sinks inside it with one more
let cs = cards;
cs = set(cs, F.planMoveObject(cs, 'u0', 'Kitchen')); cs = set(cs, F.planMoveObject(cs, 'u1', 'Kitchen')); cs = set(cs, F.planMoveObject(cs, 'u2', 'Kitchen/Sinks'));
let tree = F.buildTree(cs, []);
ok(tree.children.length === 1 && tree.children[0].name === 'Kitchen' && tree.children[0].objects.map((c) => c.name).join() === 'Basin,Tap' && tree.children[0].children[0].path === 'Kitchen/Sinks' && tree.children[0].children[0].objects[0].name === 'Oven' && tree.objects.length === 2, 'tree: Kitchen holds two, Sinks one inside, two stay at the top');
ok(F.objectsIn(cs, 'Kitchen').length === 3 && F.objectsIn(cs, 'Kitchen/Sinks').length === 1, 'objectsIn counts the folders inside');
ok(F.planMoveObject(cs, 'u0', 'Kitchen').changes.length === 0 && F.planMoveObject(cs, 'u0', 'a/b/c/d/e').error === 'folder' && F.planMoveObject(cs, 'nope', 'x').error === 'folder', 'move: same folder is no change; too deep or unknown object is an error');
// search finds it in its folder, by name, maker or folder
const hit = F.search(cs, 'oven');
ok(hit.length === 1 && hit[0].folder === 'Kitchen/Sinks', 'search finds "oven" in Kitchen/Sinks');
ok(F.search(cs, 'acme').length === 1 && F.search(cs, 'kitchen').length === 3 && F.search(cs, 'tap kitchen').length === 1 && F.search(cs, '').length === 0 && F.search(cs, 'zzz').length === 0, 'search: maker, folder, several words, empty, none');
// remove Sinks: its object is in Kitchen again, nothing deleted
let rm = F.planRemoveFolder(cs, 'Kitchen/Sinks', ['Kitchen/Sinks', 'Empty']);
ok(rm.changes.length === 1 && rm.changes[0].uuid === 'u2' && rm.changes[0].folder === 'Kitchen' && rm.empties.join() === 'Empty', 'remove Sinks: Oven goes to Kitchen, the empty name goes');
cs = set(cs, rm); ok(cs.length === 5 && cs.find((c) => c.uuid === 'u2').folder === 'Kitchen', 'no object deleted');
// remove a top folder with a folder inside: subfolders go up with it
let deep = cards.map((c, i) => (i === 0 ? { ...c, folder: 'A/B/C' } : i === 1 ? { ...c, folder: 'A' } : c));
rm = F.planRemoveFolder(deep, 'A', []);
ok(rm.changes.find((c) => c.uuid === 'u0').folder === 'B/C' && rm.changes.find((c) => c.uuid === 'u1').folder === '', 'remove A: A/B/C becomes B/C, A becomes the top level');
// rename and move folders
let mv = F.planMoveFolder(cs, 'Kitchen', 'Cook', ['Kitchen/Deep']);
ok(mv.changes.length === 3 && mv.changes.every((c) => c.folder === 'Cook') && mv.empties[0] === 'Cook/Deep' && mv.map('Kitchen/x') === 'Cook/x', 'rename Kitchen to Cook: every path and the empty one follow');
ok(F.planMoveFolder(cs, 'Kitchen', 'Kitchen/Sinks').error === 'inside', 'a folder cannot go into itself');
ok(F.planMoveFolder(cs, 'Kitchen', 'Kitchen').changes.length === 0, 'rename to the same name changes nothing');
ok(F.planMoveFolder([{ uuid: 'a', folder: 'X' }, { uuid: 'b', folder: 'Y' }], 'X', 'Y').error === 'exists', 'rename onto an existing folder is refused');
ok(F.planMoveFolder([{ uuid: 'a', folder: 'X/p/q' }, { uuid: 'b', folder: 'Z/y/y' }], 'X', 'Z/y/y/X').error === 'deep', 'a move that goes past 4 levels is refused');
const dr = F.planDropFolder(cs, 'Kitchen', 'Home');
ok(dr.changes.every((c) => c.folder === 'Home/Kitchen') && F.planDropFolder(cs, 'Kitchen', '').changes.length === 0, 'drop Kitchen into Home keeps its name; into the top level where it is changes nothing');
ok(F.planDropFolder([{ uuid: 'a', folder: 'H/K' }], 'H/K', '').changes[0].folder === 'K', 'drop a nested folder on the top level lifts it');
ok(F.stillEmpty(cs, ['Kitchen', 'Nothing']).join() === 'Nothing', 'an empty name that now holds an object is a real folder');
ok(F.folderPaths([{ folder: 'a/b' }], ['c']).join() === 'a,a/b,c', 'folderPaths adds the folders above');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);

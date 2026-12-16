#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-attachments.mjs — 0.15 MW.691: files attached to a design (lib/attachments, copied into PartCraft and ModelCraft): the
 * limits, names, untrusted lists, the part and assembly file round trips and versions, undo, restore points, and ModelCraft's
 * autosave copy. No kernel, no browser.
 *   node tools/partcraft-test/test-attachments.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
const APPS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/');
const DEV = APPS + 'partcraft/dev/', MC = APPS + 'modelcraft/dev/';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const load = (d) => JSON.parse(fs.readFileSync(d + 'lang/en.json', 'utf8'));
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: load(DEV) });
const AT = await import(DEV + 'attachments.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), RP = await import(DEV + 'restore-pc.js');

for (const f of ['attachments.js', 'attachments-ui.js']) for (const app of [DEV, MC]) ok(fs.readFileSync(app + f, 'utf8') === fs.readFileSync(APPS + '../../../lib/attachments/' + f, 'utf8'), `${app}${f} is the copy of lib/attachments`);

// ---- the list
const pdf = new TextEncoder().encode('%PDF-1.4 worksheet'), png = new Uint8Array([137, 80, 78, 71, 0, 255, 1, 2]);
let r = AT.add([], { name: 'C:\\docs\\Lesson.pdf', type: 'application/pdf', bytes: pdf });
ok(r.ok && r.item.name === 'Lesson.pdf' && r.item.size === pdf.length && Buffer.from(AT.fromB64(r.item.data)).equals(Buffer.from(pdf)), 'add keeps the bytes, drops the folder');
let list = AT.add(r.list, { name: 'Lesson.pdf', type: 'x', bytes: png }).list;
ok(list[1].name === 'Lesson (2).pdf' && list[1].type === 'application/octet-stream', 'a second name is numbered; a bad type is plain bytes');
ok(AT.rename(list, list[1].id, '../Data sheet.png')[1].name === 'Data sheet.png' && list[1].name === 'Lesson (2).pdf', 'rename cleans, the old list is unchanged');
ok(AT.rename(list, list[1].id, '  ') === list && AT.remove(list, list[0].id).length === 1, 'an empty name changes nothing; remove');
ok(AT.refusal([], AT.MAX_FILE) === null && AT.refusal([], AT.MAX_FILE + 1) === 'big' && AT.refusal([], 30 * 1048576) === 'big', 'one file past 10 MB is refused');
ok(AT.refusal([{ size: AT.MAX_FILE }, { size: AT.MAX_FILE }], 6 * 1048576) === 'total' && AT.refusal(Array(AT.MAX_COUNT).fill({ size: 0 }), 1) === 'count', 'total and count');
ok(AT.viewType('a.PDF') === 'application/pdf' && AT.viewType('a.html') === null && AT.viewType('a.svg') === null && AT.viewType('constructor') === null && AT.viewType('a.constructor') === null, 'only harmless kinds are viewed');
const bad = AT.clean([list[0], { name: 'x', data: '!!!' }, null, { name: 'big', data: 'A'.repeat(Math.ceil((AT.MAX_FILE + 4) / 3) * 4) }, { ...list[0], name: '<b>\u0000.txt', size: 9e9 }]);
ok(bad.list.length === 2 && bad.dropped === 3 && bad.list[1].size === pdf.length && bad.list[1].id !== bad.list[0].id, 'an untrusted list: damaged and too large left out, sizes and ids remade');

// ---- the part
const part = P.newPart('T');
const before = P.fileVersion(part);
part.attachments = list;
ok(P.fileVersion(part) === P.VERSION && before < P.VERSION, 'a part with files is written as the newest version');
const back = P.readPart(P.toJSON(part));
ok(JSON.stringify(back.attachments) === JSON.stringify(list), 'part round trip');
ok(!P.readPart(P.toJSON(P.newPart('E'))).attachments, 'no key when there are none');
const damaged = JSON.parse(P.toJSON(part)); damaged.attachments[0].data = '?';
ok(P.readPart(damaged).attachments.length === 1 && P.lastFolderNotes().some((n) => n.key === 'attach.open.dropped' && n.vars.n === 1), 'a damaged file is left out and counted');
const h = new P.History(), doc = P.newPart('U');
h.push(doc, 'add'); doc.attachments = list;
h.push(doc, 'rename'); doc.attachments = AT.rename(list, list[0].id, 'New.pdf');
h.undo(doc); ok(doc.attachments[0].name === 'Lesson.pdf', 'undo rename');
h.undo(doc); ok(!doc.attachments?.length, 'undo add');
h.redo(doc); ok(doc.attachments?.length === 2 && doc.attachments[1].data === list[1].data, 'redo add');

// ---- restore points
const p2 = P.newPart('R'); p2.attachments = list;
const snap = RP.snapshotText(p2);
ok(!snap.includes(list[0].data), 'a restore point holds no attached file');
RP.putBack(p2, snap); ok(p2.attachments?.length === 2, 'bringing a point back keeps the files');
RP.putBack(p2, P.toJSON(P.newPart('R')), false); ok(!p2.attachments, 'Revert takes the saved list');

// ---- the assembly: its own list, and each part keeps its own
const asm = A.newAssembly('As');
const v0 = A.fileVersion(asm);
asm.attachments = list;
ok(A.fileVersion(asm) === A.VERSION && v0 < A.VERSION, 'assembly version');
const ab = A.readAssembly(A.toJSON(asm));
ok(JSON.stringify(ab.attachments) === JSON.stringify(list), 'assembly round trip');
const asm2 = A.newAssembly('As2'); A.insertPart(asm2, P.readPart(P.toJSON(part)));
ok(A.fileVersion(asm2) === A.VERSION && !A.readAssembly(A.toJSON(asm2)).attachments && Object.values(A.readAssembly(A.toJSON(asm2)).parts)[0].part.attachments.length === 2, "a part's files stay with the part");

// ---- ModelCraft's autosave copy
(await import(MC + 'i18n.js')).init({ locale: 'en', strings: load(MC) });
const M = await import(MC + 'model.js'), FT = await import(MC + 'file-text.js'), J = await import(MC + 'autosave-journal.js');
const model = new M.Model();
let files = null;
const data = (noDefs) => { const { view, ...rest } = model.toJSON(noDefs); return { ...rest, ...(files ? { attachments: files } : {}), view: {} }; };
const journal = J.modelJournal({ model, baseText: async () => FT.prettyJson(data()), head: () => data(true) });
const base = await journal.base(); base.commit();
const segs = [];
const step = async (label) => { const d = await journal.delta(); if (d) { segs.push(structuredClone(d.data)); d.commit(); } ok(isDeepStrictEqual(JSON.parse(J.recoverModelText({ data: base.data, segments: segs })), JSON.parse(FT.prettyJson(data()))), label); return d; };   // the same content (a recovered copy may order its keys differently)
files = list; model.version++; await step('the copy gets the attached files');
model.variables = [{ name: 'a', text: '1' }]; model.version++; const d = await step('another change');
ok(d && d.data.attachments === undefined, 'files that did not change are not written again');
files = null; model.version++; await step('removed files leave the copy');
files = AT.remove(list, list[0].id); model.version++; await step('a new list');

console.log(`test-attachments: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

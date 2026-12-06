#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * autosave-terrain-journal-test.mjs: 0.13 FX.775 (BimCraft): the autosave journal's size path with a big terrain. An edit map holding one
 * terrain surface of 158,112 points (IfcCartesianPointList3D as nested arrays, ~31 MB of IFC) goes through ifcJournal + Autosave
 * (the memory store, the same writeJournal path the browser takes): the base and a later change are written whole, are NOT refused,
 * recover to the same edits, and a copy over the split size is cut into parts and read back whole. Also the failure the owner saw:
 * a write while the model is closed (the reload of a big terrain) is a 'write' error, never a thrown crash, and the copy is written on the retry.
 *   node tools/bimcraft-test/autosave-terrain-journal-test.mjs
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const APP = '/var/www/CADCRAFT/getcadcraft.com/public_html/assets/apps/bimcraft/dev';
const { ifcJournal, recoverIfc } = await import(pathToFileURL(path.join(APP, 'history/ifc-journal.js')).href);
const A = await import(pathToFileURL(path.join(APP, 'app-autosave.js')).href);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };

const N = 158112;
const bytes = new Uint8Array(30 * 1048576).fill(35);
const mkPoints = (n, k) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = [i * 0.5, (i % 977) * 0.5, Math.sin(i / 50 + k) * 3]; return out; };
const file = { bytes, edits: new Map(), gone: new Set() };
file.edits.set(101, { type: 'IFCCARTESIANPOINTLIST3D', params: [mkPoints(N, 0)] });
file.edits.set(102, { type: 'IFCTRIANGULATEDFACESET', params: [101, null, null, [[1, 2, 3]], null] });
let wholeCalls = 0;
const journal = ifcJournal({ file: () => file, whole: async () => { wholeCalls++; return bytes; }, meta: () => ({ name: 't.ifc' }) });

const errors = [];
const store = A.memoryStore();
const auto = new A.Autosave({ app: 'bimcraft', store, locks: null, start: false, onError: (e) => errors.push(e.code), timers: { setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} } });
const doc = auto.doc({ name: 't.ifc', journal: { epoch: () => journal.epoch(), base: () => journal.base(), delta: () => journal.delta() } });

doc.changed();
ok(await doc.save() === true, 'the base with a 158,112-point terrain is written');
ok(!errors.length, 'no autosave error on the base: ' + errors);
const sz = (await auto.records())[0]?.size;
ok(sz > 30 * 1048576, 'the copy is listed with its size (' + sz + ')');
// a change: the terrain surface replaced by another of the same size (what a re-thin does)
file.edits.set(101, { type: 'IFCCARTESIANPOINTLIST3D', params: [mkPoints(N, 1)] });
doc.changed();
ok(await doc.save() === true && !errors.length, 'a change that replaces the whole terrain list is written: ' + errors);
ok(wholeCalls === 0, 'no whole-IFC build was needed (the journal says what changed)');
const rec = await auto.load((await auto.records())[0]);
const rebuilt = recoverIfc(rec, { open: () => ({ edits: new Map(), gone: new Set(), cache: new Map(), version: 0, set(id, t, p) { this.edits.set(id, [t, p]); }, save() { return this; } }) });
ok(rebuilt.edits.get(101)[1][0].length === N && rebuilt.edits.get(101)[1][0][7][2] === Math.sin(7 / 50 + 1) * 3, 'recovery gives back the 158,112 points of the latest change');

// a copy over the split size is stored in parts and read back whole
const chunks = Array.from({ length: 40 }, (_, i) => [i, 'x'.repeat(100000)]);
const sp = A.splitData({ chunks }, 200 * 1048576, 1048576, 262144);
ok(sp && sp.parts.length >= 2 && sp.marker.__parts === sp.parts.length, 'splitData cuts a big chunked copy into parts: ' + (sp && sp.parts.length));
ok(A.splitData({ kind: 'ifc-base', edits: [[1, 'X', [mkPoints(10, 0)]]] }, 200 * 1048576, 1, 1) === null, 'an IFC base (edits field) is stored whole: only chunks / set are cut (it stays under the split size at 200k terrain points, ~31 MB)');

// the owner's failure: the model is closed while the write runs (reload of a big terrain)
let open = false;
const j2 = { epoch: () => 'e', base: async () => { if (!open) throw new Error('No IFC model is open with id null'); return journal.base(); }, delta: async () => null };
const errs2 = [];
const auto2 = new A.Autosave({ app: 'bimcraft', store: A.memoryStore(), locks: null, start: false, onError: (e) => errs2.push(e.code), timers: { setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {} } });
const d2 = auto2.doc({ name: 'u.ifc', journal: j2 });
d2.changed();
ok(await d2.save() === false && errs2[0] === 'write', 'a write while the model is closed is reported as a write error, not thrown (the page now waits for the model instead)');
open = true; d2.changed();
ok(await d2.save() === true, 'the retry once the model is open writes the copy');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

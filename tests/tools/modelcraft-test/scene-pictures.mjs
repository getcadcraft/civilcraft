#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** scene-pictures.mjs (0.14 MW.267): the scene's optional picture in the file, the size cap, an older file, and the 'old' mark's fingerprint. */
import { Model, addPolygon, pushPull, cleanScene } from '../../public_html/assets/apps/modelcraft/dev/model.js';
import { PIC_MAX_CHARS, adopt, forFile, modelMark } from '../../public_html/assets/apps/modelcraft/dev/scene-pictures.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const cam = { eye: [5, -5, 5], target: [0, 0, 0] };
const url = 'data:image/webp;base64,' + 'A'.repeat(100);
const scene = (extra) => cleanScene({ name: 'S', cam, style: {}, ...extra });

const m = new Model();
addPolygon(m.root, [[0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0]], [0, 0, 1]);
pushPull(m.root, [...m.root.faces.keys()].at(-1), 1);
const gid = m.makeGroup(m.root, [...m.root.faces.keys()].map((f) => ({ t: 'f', id: f })), 'group', 'Box');

// an older file: no picture, and nothing new appears in what is saved
m.scenes = [scene({})];
ok(!('pic' in m.scenes[0]) && !('pid' in m.scenes[0]), 'an older scene has no picture');
const old = new Model(); old.load(JSON.parse(JSON.stringify(m.toJSON())));
const store0 = new Map(); adopt(old.scenes, store0);
ok(store0.size === 0 && typeof old.scenes[0].pid === 'string', 'an older file opens: a key in the page, no picture');
ok(JSON.stringify(forFile(old.scenes, store0)) === JSON.stringify(m.scenes), 'and saves as before');

// round trip
const mark = modelMark(m);
m.scenes = [scene({ pic: { u: url, m: mark } })];
const b = new Model(); b.load(JSON.parse(JSON.stringify(m.toJSON())));
const store = new Map(); adopt(b.scenes, store);
ok(!('pic' in b.scenes[0]) && store.get(b.scenes[0].pid)?.u === url, 'the picture moves beside the record (undo copies do not carry it)');
ok(!b.snapshot().includes('data:image'), 'no picture in an undo copy');
const out = forFile(b.scenes, store);
ok(out[0].pic.u === url && out[0].pic.m === mark && !('pid' in out[0]), 'the file has the picture and no key');
ok(cleanScene(b.scenes[0]).pid === b.scenes[0].pid, 'lock, rename and duplicate keep the key');
ok(modelMark(b) === mark, 'the fingerprint is the same after saving and opening (no false old mark)');

// the cap and untrusted values
const at = 'data:image/jpeg;base64,' + 'A'.repeat(PIC_MAX_CHARS - 23);
ok(at.length === PIC_MAX_CHARS && !!scene({ pic: { u: at } }).pic, 'a picture at the cap is kept');
ok(!scene({ pic: { u: at + 'AAAA' } }).pic, 'a picture over the cap is dropped (model.js holds the same cap)');
ok(!scene({ pic: { u: 'https://example.com/x.png' } }).pic && !scene({ pic: { u: 'data:image/svg+xml;base64,AAAA' } }).pic && !scene({ pid: '<x>' }).pid, 'only a WebP or JPEG data URL is taken');
ok(50 * PIC_MAX_CHARS <= 1e6, 'fifty scenes add at most a megabyte');

// the old mark: geometry, placement and colour change it; hiding (a scene saves that itself) and a camera do not
const inst = m.root.insts.get(gid);
inst.hidden = true;
ok(modelMark(m) === mark, 'hiding a placement leaves the mark');
delete inst.hidden;
inst.m[12] += 1;
ok(modelMark(m) !== mark, 'moving a placement changes it');
inst.m[12] -= 1;
ok(modelMark(m) === mark, 'moving it back restores it');
const def = m.defs.get(inst.def), v = def.verts.values().next().value;
v[2] += 0.5;
ok(modelMark(m) !== mark, 'moving a corner changes it');
v[2] -= 0.5;
inst.color = '#ff0000';
ok(modelMark(m) !== mark, 'painting a placement changes it');

console.log((fail ? 'FAILED' : 'ok') + ' — ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

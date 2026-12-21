#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// MW.1101: a component made from a .scad script: the record (clean on read, caps, an old file), the file round trip on a real Model,
// the main file of several scripts, the .scad files of a zip.   node tools/modelcraft-test/scad-values.mjs
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MC = path.resolve(HERE, '../../public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
const M = await imp('model.js');
const { Model } = M;
const { cleanMade, SCAD_MAX_SRC, SCAD_MAX_FILES } = await imp('component-made.js');
const S = await imp('component-scad-mc.js').catch((e) => ({ err: e }));
let fails = 0, n = 0;
const ok = (c, what) => { n++; if (!c) { fails++; console.error('FAIL', what); } };

const rec = (scad, over = {}) => ({ addon: '', addonName: '', kind: 'scad', label: 'Box', inputs: {}, specs: [], scad, ...over });
const good = cleanMade(rec({ src: 'width = 40; // [10:100]\ncube(width);', files: { 'a.scad': 'module m(){}' }, values: { width: 60, lid: true, style: 'round', v: [1, 2, 3] } }));
ok(good && good.kind === 'scad' && good.addon === '' && good.scad.values.width === 60 && good.scad.values.v.length === 3 && good.scad.files['a.scad'], 'a script record is kept');
ok(cleanMade(rec({ src: '' })) === null && cleanMade(rec(null)) === null && cleanMade(rec({ src: 'x'.repeat(SCAD_MAX_SRC + 1) })) === null, 'no script, or a script over the cap, drops the record');
const dirty = cleanMade(rec({ src: 'cube(1);', files: { ok: 'x', big: 'y'.repeat(SCAD_MAX_SRC + 1), n: 5 }, values: { 'bad key': 1, w: NaN, s: 'x', arr: [1, 2, 3, 4, 5], obj: {}, f: 1e12, __proto__: 1 } }));
ok(dirty && Object.keys(dirty.scad.files).join() === 'ok' && Object.keys(dirty.scad.values).join() === 's', 'bad files and values are dropped', JSON.stringify(dirty?.scad));
const many = {}; for (let i = 0; i < 40; i++) many['f' + i] = 'x';
ok(Object.keys(cleanMade(rec({ src: 'cube(1);', files: many })).scad.files).length === SCAD_MAX_FILES, 'files are capped');
ok(cleanMade({ addon: '', kind: 'other', specs: [] }) === null, 'an empty add-on only means the built-in script kind');

// the file round trip: a component with the record is saved, read, saved again; an older reader would drop the record and keep the faces
const model = new Model();
const d = model.change('Add', (m) => { const x = m.newDef('component', 'Box'); x.made = good; return x.id; });
const file = JSON.parse(JSON.stringify(model.toJSON()));
ok(JSON.stringify(file).includes('"kind":"scad"'), 'the record is written to the file');
const again = new Model(); again.load(file);
ok(again.def(d)?.made?.scad?.values.width === 60 && again.def(d).made.scad.src.startsWith('width = 40'), 'and read back');
const old = JSON.parse(JSON.stringify(file)); for (const x of old.defs) if (x.made) { x.made.scad.src = 5; }
const o2 = new Model(); o2.load(old); ok(!o2.def(d).made, 'a record with a damaged script is dropped, the file still opens');

// the saved file opens in the released ModelCraft (its model.js knows no script record): the shape is there
{
  const mk = new Model(); const did = mk.change('Add', (m) => { const x = m.newDef('component', 'Box'); const a = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]; const { vAdd, fAdd } = M; const v = a.map((p) => vAdd(x, p)); const top = [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((p) => vAdd(x, p)); const q = (l) => fAdd(x, [l]); q([v[0], v[3], v[2], v[1]]); q([top[0], top[1], top[2], top[3]]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q([v[i], v[j], top[j], top[i]]); } x.made = good; m.place(m.root, x.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); return x.id; });
  const saved = JSON.parse(JSON.stringify(mk.toJSON()));
  for (const rel of ['../0.15.1', '../current']) {
    try { const R = await import(pathToFileURL(path.join(MC, rel, 'model.js')).href); const r = new R.Model(); r.load(JSON.parse(JSON.stringify(saved))); const d2 = r.def(did); ok(d2 && d2.faces.size === 6, 'the file opens in ' + rel + ' with the shape: ' + (d2 && d2.faces.size) + ' faces'); }
    catch (e) { ok(false, 'the file opens in ' + rel + ': ' + e.message); }
  }
}
if (S.err) { ok(false, 'component-scad-mc.js loads: ' + S.err.message); } else {
  const L = [{ name: 'main.scad', text: 'include <parts.scad>\nbox();' }, { name: 'parts.scad', text: 'module box(){cube(1);}' }];
  ok(S.pickMain(L, 'parts.scad') === 'main.scad', 'the main file is the one the others include');
  ok(S.pickMain([{ name: 'a.scad', text: 'cube(1);' }, { name: 'b.scad', text: 'cube(2);' }], 'b.scad') === 'b.scad', 'unclear: the first picked');
  ok(S.pickMain([{ name: 'only.scad', text: 'x' }], 'only.scad') === 'only.scad', 'one file is the main file');
  const zip = (entries) => { const parts = [], cen = []; let off = 0; for (const [name, data] of entries) { const raw = zlib.deflateRawSync(Buffer.from(data)), nm = Buffer.from(name); const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(raw.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(raw.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42); parts.push(h, nm, raw); cen.push(Buffer.concat([c, nm])); off += 30 + nm.length + raw.length; } const cd = Buffer.concat(cen); const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return new Uint8Array(Buffer.concat([...parts, cd, e])); };
  const z = await S.scadFilesOfZip(zip([['p/main.scad', 'include <parts.scad>\nbox();'], ['p/parts.scad', 'module box(){cube(1);}'], ['p/readme.txt', 'hi'], ['../evil.scad', 'cube(1);']]));
  ok(z.length === 2 && z[0].name === 'main.scad' && /include/.test(z[0].text), 'the .scad files of a zip, nothing else, no path out');
}
console.log(`scad-values: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);

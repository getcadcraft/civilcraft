#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-fx1057-root.mjs — FX.1057: an edit the model refuses (throws) must not swap the drawing's top-level object. Kept references to the
 * root and to an untouched definition still point at the live ones afterwards;, the way a refused mesh edit does (it throws before it changes anything). A definition an edit changed in place before it threw is still rebuilt (not covered).
 *   node tools/modelcraft-test/test-fx1057-root.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const m = new M.Model();
let boxId;
m.change('add', (x) => { const b = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Box'); boxId = b.id; x.place(x.root, b.id, I); });
const rootBefore = m.root, boxBefore = m.def(boxId), count = m.root.insts.size;
let threw = false;
try { m.change('refused', (x) => { throw new Error('refused on purpose'); }); } catch (e) { threw = /on purpose/.test(e.message); }
ok(threw, 'the refused edit throws');
ok(m.root === rootBefore, 'a refused edit leaves model.root the same object');
ok(m.def(boxId) === boxBefore, 'an untouched definition keeps its object');
ok(m.root.insts.size === count, 'nothing was added');
// an edit after the refusal lands in the object kept from before
m.change('after', (x) => { x.place(x.root, boxId, I); });
ok(rootBefore.insts.size === count + 1, 'an edit after the refusal is seen through the kept root reference');
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

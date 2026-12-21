#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-exact-fixtures.mjs — MW.1210: the small files the exact-open tests read, made from our own parts by our own tools.
 *   a block 100 x 60 x 40 mm with a round hole of diameter 30 (our exact Boolean, written by our own STEP writer),
 *   then written as IGES and as a second STEP by the conversion engine (the lab modules, as test-engine-open.mjs reads them).
 *   node tools/partcraft-test/make-exact-fixtures.mjs     -> tools/partcraft-test/fixtures/block-hole.{step,igs}, block-hole-inch.igs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as N from '../../lib/nurbs/index.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tools/partcraft-test/fixtures');
const { ENGINE_VERSION } = await import(pathToFileURL(path.join(REPO, 'lib/convert/host.js')).href);
const { createConverter } = await import(pathToFileURL(path.join(REPO, 'lib/convert/convert.js')).href);
const WASM = path.join(REPO, 'tmp/convert-wasm', ENGINE_VERSION);
const mod = await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href);
const M = await (mod.default || mod)(); M.setup();
const B = N.solid;

let d = N.doc.newDoc();
d = B.box(d, { corner: [0, 0, 0], size: [100, 60, 40] }).doc;
d = B.cylinder(d, { base: [50, 30, -10], radius: 15, height: 60 }).doc;
const r = B.boolean(M, d, 'b1', 'b2', 'subtract');
const step = N.step.writeStep(r.doc, { name: 'block-hole', time: '2026-12-20T00:00:00' });
fs.writeFileSync(path.join(OUT, 'block-hole.step'), step);

const cv = createConverter({ base: 'http://x/', fetch: async (u) => { const b = fs.readFileSync(path.join(WASM, path.basename(u))); return new Response(b, { headers: { 'content-length': String(b.length) } }); } });
const doc = await cv.open(new TextEncoder().encode(step), { name: 'block-hole.step' });
fs.writeFileSync(path.join(OUT, 'block-hole.igs'), await doc.save('iges'));
doc.close();
console.log('written', fs.statSync(path.join(OUT, 'block-hole.step')).size, fs.statSync(path.join(OUT, 'block-hole.igs')).size);

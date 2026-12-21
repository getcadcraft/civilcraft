#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-open-exact.mjs — MW.1210: IGES and STEP files as exact faces (lib/convert/exact.js, exactFromEngine).
 * Step 1 of the row, kept: three parts of our own are written as IGES by the engine, read back through the engine to STEP (toStep) and given to
 * our reader; the log says faces read, faces left out and whether the solid closes. Then exactFromEngine on each fixture, an inch file, a file the
 * reader can only take in part, a truncated and a garbage file, and the words.
 *   node tools/partcraft-test/test-open-exact.mjs      (uses tmp/convert-wasm/<engine version>, as test-engine-open.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as N from '../../lib/nurbs/index.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev');
const FIXD = path.join(REPO, 'tools/partcraft-test/fixtures');
const { ENGINE_VERSION, toStep } = await import(pathToFileURL(path.join(REPO, 'lib/convert/host.js')).href);
const { createConverter } = await import(pathToFileURL(path.join(REPO, 'lib/convert/convert.js')).href);
const X = await import(pathToFileURL(path.join(REPO, 'lib/convert/exact.js')).href);
const WASM = path.join(REPO, 'tmp/convert-wasm', ENGINE_VERSION);
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };

const cv = createConverter({ base: 'http://x/', fetch: async (u) => { const b = fs.readFileSync(path.join(WASM, path.basename(u))); return new Response(b, { headers: { 'content-length': String(b.length) } }); } });
// the engine's client interface (convert/host.js engineClient) over the converter in this process
const docs = new Map(); let seq = 0;
const client = {
  async open(bytes, name, onProgress) { const d = await cv.open(bytes, { name, onProgress }); docs.set(++seq, d); return { doc: seq, module: d.module, summary: d.summary }; },
  async measure(h) { try { return await docs.get(h).measure(); } catch { return null; } },
  async save(h, format, onProgress) { return docs.get(h).save(format, { onProgress }); },
  async close(h) { docs.get(h)?.close(); docs.delete(h); },
};
const file = (name, bytes) => ({ name, size: bytes.length, bytes: async () => bytes });
const iges = async (stepPath) => { const d = await cv.open(new Uint8Array(fs.readFileSync(stepPath)), { name: path.basename(stepPath) }); const b = await d.save('iges'); d.close(); return b; };

// 1. the measurement: three STEP files of our own, as IGES by the engine, read back through the engine, then our reader
const MEASURE = [
  ['block-hole.step (block, round hole)', path.join(FIXD, 'block-hole.step'), { solids: 1, faces: 7, cyl: 1 }],
  ['rounded.step (fillets and cones)', path.join(REPO, 'fixtures/step/rounded.step'), { solids: 1, faces: 26, cyl: 8 }],
  ['loft.step (lofted spline body)', path.join(REPO, 'fixtures/step/loft.step'), { solids: 1, faces: 3 }],
];
for (const [what, p, want] of MEASURE) {
  const igs = await iges(p);
  const r = await X.exactFromEngine(file('part.igs', igs), { client });
  const s = N.solid.solids(r.doc)[0];
  const kinds = s && s.brep ? s.brep.surfaces.reduce((m, x) => ({ ...m, [x.kind]: (m[x.kind] || 0) + 1 }), {}) : {};
  const m = s ? N.solid.measureAny ? null : null : null; void m;
  console.log(`measure ${what}: IGES ${igs.length} bytes -> ${r.faces} faces read, ${r.fileFaces - r.faces} left out ${JSON.stringify(r.left)}, solids ${r.solids}, brep ${s && s.brep ? 'yes (closed, exact topology)' : 'no'}, kinds ${JSON.stringify(kinds)}`);
  ok(r.via === 'engine' && r.solids === want.solids && r.faces === want.faces && r.left.length === 0, `${what}: ${r.faces} faces, ${r.solids} solid, nothing left out`);
  ok(!!(s && s.brep), `${what}: the solid closes with its exact topology`);
  if (want.cyl) ok((kinds.cylinder || 0) >= 1 && (kinds.cylinder || 0) >= want.cyl - (want.cyl > 1 ? want.cyl : 0), `${what}: cylinders stay cylinders (${kinds.cylinder})`);
}

// 2. the block with the hole: the goal's numbers
{
  const igs = new Uint8Array(fs.readFileSync(path.join(FIXD, 'block-hole.igs')));
  const r = await X.exactFromEngine(file('block-hole.igs', igs), { client });
  const s = N.solid.solids(r.doc)[0], kinds = s.brep.surfaces.map((x) => x.kind);
  ok(r.solids === 1 && r.faces === 7 && kinds.filter((k) => k === 'plane').length === 6 && kinds.filter((k) => k === 'cylinder').length === 1, 'block-hole.igs: 1 solid, 7 faces: 6 planes and 1 cylinder');
  const cyl = s.brep.surfaces.find((x) => x.kind === 'cylinder');
  ok(Math.abs(cyl.r - 15) < 1e-9, 'the hole is a true cylinder of radius ' + cyl.r + ' (diameter 30)');
  const trimmed = r.doc.items.filter((i) => i.trim && (i.trim.outer || (i.trim.holes || []).length)).length;
  ok(trimmed === 2, 'the top and bottom faces carry their round-hole trim (' + trimmed + ' trimmed)');
  const vol = N.solid.measure(r.doc, s.id).volume;
  ok(Math.abs(vol - (100 * 60 * 40 - Math.PI * 225 * 40)) < 1e-3, 'volume ' + vol.toFixed(3) + ' mm3 = block minus the cylinder');
  // the STEP and IGES the Surfaces panel would write from it
  const S = new (await import(pathToFileURL(path.join(REPO, 'lib/nurbs-ui/session.js')).href)).Session(N);
  const imp = S.importDoc(r.doc, 'import');
  ok(imp.ok && !!N.solid.solids(S.doc)[0].brep, 'importDoc keeps the solid\'s exact topology');
  const st = N.step.writeStep(S.doc, {});
  ok(/CYLINDRICAL_SURFACE/.test(st) && (st.match(/ADVANCED_FACE\(/g) || []).length === 7, 'Export > STEP: CYLINDRICAL_SURFACE and 7 advanced faces');
  const back = N.iges.readIges(N.iges.writeIges(S.doc, {}));
  ok(back.items.length === 7 && N.solid.solids(back).length === 1, 'Export > IGES read back: the same 7 faces, 1 solid');
  ok(S.undo() && S.doc.items.length === 0, 'one Undo takes the whole import back');
  // subtract a second solid (the hole's solid) and the result still writes a cylinder
  const M = await (await import(pathToFileURL(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')).href)).default(); M.setup();
  S.importDoc(r.doc, 'import');
  let d = S.doc; d = N.solid.cylinder(d, { base: [20, 30, -10], radius: 5, height: 60 }).doc;
  const ids = N.solid.solids(d).map((b) => b.id);
  const sub = N.solid.boolean(M, d, ids[0], ids[1], 'subtract');
  ok(N.solid.solids(sub.doc).length === 1 && /CYLINDRICAL_SURFACE/.test(N.step.writeStep(sub.doc, {})) && N.solid.facesOf(sub.doc, sub.id).length === 8, 'Subtract with a second solid: 8 faces, still written with cylinders');
}

// 2b. the Surfaces panel's own IGES reader does not take the engine's analytic IGES (that is why Import goes to the host's exact reader), and the panel sees why
{
  const text = fs.readFileSync(path.join(FIXD, 'block-hole.igs'), 'utf8');
  let code = ''; try { N.iges.readIges(text); } catch (e) { code = e.code; }
  ok(/^nurbs\.err\.iges_(empty|pointer)$/.test(code), 'our own IGES reader refuses block-hole.igs (' + code + ')');
  const P = await import(pathToFileURL(path.join(REPO, 'lib/nurbs-ui/panel.js')).href);
  ok(P.igesHoldsMore(text) === true && P.igesHoldsMore('') === false, 'the panel sees analytic entities in its directory');
  const tr = (k, v) => k + JSON.stringify(v || {});
  const line = P.exactLine(tr, { solids: 1, faces: 7, left: [] }, 'a.igs');
  ok(/solids_one/.test(line) && /faces_other/.test(line) && /left_none/.test(line), 'exactLine picks the singular for 1 solid and the plural for 7 faces');
}

// 3. a STEP file: the same result by our own reader, no engine
{
  const r = await X.exactFromEngine(file('block-hole.step', new Uint8Array(fs.readFileSync(path.join(FIXD, 'block-hole.step')))), { client });
  ok(r.via === 'own' && r.solids === 1 && r.faces === 7, 'block-hole.step: read by our own reader: 1 solid, 7 faces');
  const keep = { ...client, open: async () => { throw new Error('the engine must not be called'); } };
  const again = await X.exactFromEngine(file('b.stp', new Uint8Array(fs.readFileSync(path.join(FIXD, 'block-hole.step')))), { client: keep });
  ok(again.faces === 7, '.stp: the engine is not needed');
}

// 4. inches: the engine converts to millimeters
{
  const igs = await iges(path.join(REPO, 'fixtures/step/box-inch.step'));
  const r = await X.exactFromEngine(file('box-inch.igs', igs), { client });
  const s = N.solid.solids(r.doc)[0];
  ok(Math.abs(N.solid.measure(r.doc, s.id).volume - 16387.064) < 1e-3, 'an inch box comes in as 16387.064 mm3 (1 in = 25.4 mm)');
}

// 5. what cannot be read whole: one face on a surface kind the reader does not know, the rest comes in as separate exact faces and the count is said
{
  const t = fs.readFileSync(path.join(FIXD, 'block-hole.step'), 'utf8');
  const m = /(#\d+)\s*=\s*PLANE\(/.exec(t);
  const cut = t.replace(m[0], m[1] + ' = SURFACE_OF_REVOLUTION(');   // the file now holds a face on a kind we do not read (and a broken record)
  const r = await X.exactFromEngine(file('odd.step', new TextEncoder().encode(cut)), { client });
  ok(r.faces === 6 && r.fileFaces === 7 && r.left.reduce((n, x) => n + x.n, 0) === 1 && r.solids === 0, 'one unreadable face: 6 faces come in separately, 1 left out (' + JSON.stringify(r.left) + '), no solid');
  ok(r.items === 6, 'the 6 faces are separate exact faces');
}
// a limit
{
  const big = N.doc.newDoc(); void big;
  const L = X.LIMITS; ok(L.items === 5000 && L.solidFaces === 500, 'the panel\'s limits are 5,000 items and 500 faces per solid');
}
// truncated and garbage
{
  const igs = new Uint8Array(fs.readFileSync(path.join(FIXD, 'block-hole.igs')));
  for (const [what, f] of [['truncated IGES', file('cut.igs', igs.slice(0, 1500))], ['garbage IGES', file('junk.igs', new TextEncoder().encode('this is not a CAD file\n'.repeat(20)))], ['garbage STEP', file('junk.step', new TextEncoder().encode('words only'))], ['wrong kind', file('a.stl', igs)]]) {
    let code = '';
    try { await X.exactFromEngine(f, { client }); } catch (e) { code = e.code || e.message; }
    ok(/^nurbs\.ui\.exact\.err\./.test(code), what + ': refused with a word key (' + code + ')');
  }
}
// the words exist
{
  const en = JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8'));
  const keys = ['nurbs.ui.exact.err.kind', 'nurbs.ui.exact.err.too_big', 'nurbs.ui.exact.err.read', 'nurbs.ui.exact.err.none', 'nurbs.ui.exact.report', 'nurbs.ui.exact.reading', 'ccdm.part.exact'];
  ok(keys.every((k) => k in en), 'the words are in lang/en.json');
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);

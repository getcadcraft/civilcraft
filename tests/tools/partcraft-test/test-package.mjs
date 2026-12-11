#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-package.mjs — 0.14 MW.224, Save a package (package.js), on real parts built by the mesh kernel:
 *   - the list for a part with a drawing and for an assembly of three parts (one drawing, plus the assembly drawing);
 *   - names inside the zip: ASCII, no path parts, no two the same;
 *   - the zip passes `unzip -t`; CONTENTS.txt is first and names every file; the part files read back; the PDFs are PDFs;
 *   - an unticked drawing, and a linked sub-assembly that is not there, are listed under Not included with the reason;
 *   - cancel between files.
 *   node tools/partcraft-test/test-package.mjs [--verbose]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { blockSketch } from './fixtures.mjs';   // loads the English words too

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (process.argv.includes('--verbose')) console.log('  ok  ', m); } else { fail++; console.log('FAIL', m); } };

const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), SUB = await import(DEV + 'asm-sub.js');
const AS = await import(DEV + 'asm-sheet.js'), PK = await import(DEV + 'package.js');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-package-'));

const block = (name, w, h, d, drawing = false) => {
  const part = P.newPart(name);
  const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: blockSketch(w, h).sk });
  P.addFeature(part, 'extrude', { sketch: s.id, depth: d });
  if (drawing) part.drawing = { section: null, detail: null, notes: [], rings: true };
  return part;
};
const zipList = (zip) => {
  const file = path.join(tmp, 'p.zip');
  fs.writeFileSync(file, zip);
  execFileSync('unzip', ['-tq', file], { stdio: 'pipe' });   // throws on a broken zip
  const names = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
  return { names, read: (n) => execFileSync('unzip', ['-p', file, n.replace(/[[\]*?]/g, '\\$&')], { maxBuffer: 1 << 28 }) };
};
const stepText = async (regen, name) => (await import(DEV + 'step-exact.js')).stepExact(regen, name).text;

// ---------------------------------------------------------------- names
ok(PK.safeName('../../etc/passwd') === '____etc_passwd' || !/[\\/]|\.\./.test(PK.safeName('../../etc/passwd')), 'no path parts: ' + PK.safeName('../../etc/passwd'));
ok(!/[\\/]|\.\./.test(PK.safeName('a\\..\\b')), 'no backslash or ".."');
ok(PK.safeName('Bügel é') === 'Bugel e', 'accents become plain letters: ' + PK.safeName('Bügel é'));
ok(PK.safeName('部品', 'part') === 'part' && PK.safeName('', 'part') === 'part' && PK.safeName('...', 'x') === 'x', 'a name with nothing usable gets the fallback');
ok(PK.safeName('CON') === '_CON' && PK.safeName('lpt1') === '_lpt1', 'names Windows keeps are changed');

// ---------------------------------------------------------------- a single part
{
  const part = block('Plate', 60, 40, 8, true);
  part.studies = { docinfo: { author: 'A. Maker' } };
  const regen = K.regenerate(part, M);
  const doc = { type: 'part', base: 'Plate', part, main: P.toJSON(part) };
  const list = PK.packageList(doc);
  const paths = list.entries.map((e) => e.path);
  ok(paths[0] === 'Plate.partcraft.json' && paths.includes('drawings/Plate.pdf') && paths.includes('neutral/Plate.stl') && paths.includes('neutral/Plate.step') && paths.includes('neutral/Plate.3mf') && !paths.some((p) => p.startsWith('parts/')), 'a part: the file, its drawing and three copies on offer: ' + paths.join(', '));
  const env = { M, world: null, regen: async () => regen, step: async () => stepText(regen, 'Plate') };
  const out = await PK.buildPackage(doc, { keys: new Set(['main', 'drawing:part']), name: 'Plate-package.zip', date: new Date(2026, 11, 8), version: '0.14' }, env);
  const z = zipList(out.zip);
  ok(out.name === 'Plate-package.zip' && z.names.join('|') === 'CONTENTS.txt|Plate.partcraft.json|drawings/Plate.pdf', 'the package holds the part, its PDF and the list: ' + z.names.join(', '));
  ok(z.read('Plate.partcraft.json').toString() === P.toJSON(part), 'the part file is what Save writes');
  ok(z.read('drawings/Plate.pdf').subarray(0, 5).toString() === '%PDF-', 'the drawing is a PDF');
  const c = z.read('CONTENTS.txt').toString();
  ok(/Package: Plate-package/.test(c) && /Date: 2026-12-08/.test(c) && /PartCraft 0\.14/.test(c) && /millimeters/.test(c) && /Author: A\. Maker/.test(c) && c.includes('- Plate.partcraft.json (part, ') && c.includes('- drawings/Plate.pdf (drawing, ') && !/Not included/.test(c), 'CONTENTS.txt: name, date, version, units, author, each file; nothing left out:\n' + c);
  const all = await PK.buildPackage(doc, { keys: new Set(list.entries.map((e) => e.key)), name: 'x' }, env);
  const za = zipList(all.zip);
  ok(['neutral/Plate.stl', 'neutral/Plate.3mf', 'neutral/Plate.step'].every((n) => za.names.includes(n)) && za.read('neutral/Plate.step').subarray(0, 13).toString() === 'ISO-10303-21;', 'copies: STL, 3MF and STEP');
  ok(za.read('neutral/Plate.stl').length === 84 + 50 * (regen.mesh.indices.length / 3), 'the STL holds the part\'s triangles');
}

// ---------------------------------------------------------------- an assembly of three parts
{
  const asm = A.newAssembly('Frame');
  const parts = [block('Base', 80, 50, 6, true), block('Post', 10, 10, 40), block('Cap', 20, 20, 5)];
  for (const [k, p] of parts.entries()) A.insertPart(asm, p, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 100 * k, 0, 0, 1] });
  // two parts of one name, one with a slash in it, to see the names stay apart and inside their folder
  const pids = Object.keys(asm.parts);
  asm.parts[pids[1]].name = 'a/../b';
  asm.parts[pids[2]].name = 'base';
  const builds = new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M)]));
  const world = A.placeAll(asm, builds).world;
  asm.drawing = AS.asmDrawingNew(asm, builds, world, M);
  const other = A.newAssembly('Gearbox');
  A.insertPart(other, block('Wheel', 15, 15, 4));
  SUB.insertSub(asm, other, { at: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 400, 0, 0, 1], linked: true, file: 'gearbox.partcraft-asm.json' });
  for (const [pid, p] of Object.entries(asm.parts)) if (!builds.has(pid)) builds.set(pid, K.regenerate(P.readPart(p.part), M));
  const placed = A.placeAll(asm, builds).world;
  ok(PK.linkedFiles(asm).map((l) => l.file).join() === 'gearbox.partcraft-asm.json', 'the linked file is asked for once');
  const doc = { type: 'assembly', base: 'Frame', asm, main: A.toJSON(asm), links: [{ file: 'gearbox.partcraft-asm.json', name: 'Gearbox<1>', text: null, why: 'Not found for the test.' }] };
  const list = PK.packageList(doc), paths = list.entries.map((e) => e.path);
  ok(paths[0] === 'Frame.partcraft-asm.json' && paths.filter((p) => p.startsWith('parts/')).length === 4 && paths.filter((p) => p.startsWith('drawings/')).length === 2, 'the assembly, four parts (one from the sub-assembly), the part drawing and the assembly drawing: ' + paths.join(', '));
  ok(new Set(paths.map((p) => p.toLowerCase())).size === paths.length && paths.every((p) => !p.includes('..') && !p.includes('\\') && /^[\x20-\x7e]+$/.test(p) && p.split('/').length <= 3), 'names are ASCII, unique whatever the case, with no path parts of their own');
  ok(paths.includes('parts/Base.partcraft.json') && paths.includes('parts/base-2.partcraft.json'), 'two parts of one name: ' + paths.filter((p) => p.startsWith('parts/')).join(', '));
  ok(list.missing.length === 1 && /gearbox/.test(list.missing[0].what), 'the linked file that is not there is on the Not included list');

  const env = { M, world: placed, regen: async (pid) => builds.get(pid), step: async (pid) => stepText(builds.get(pid), asm.parts[pid].name) };
  const keys = new Set(list.entries.filter((e) => e.key === 'main' || e.key.startsWith('part:') || e.key === 'drawing:asm' || e.kind === 'stl' || e.kind === 'step').map((e) => e.key));
  keys.delete('step:whole');
  const steps = [];
  const out = await PK.buildPackage(doc, { keys, name: 'Frame-package.zip' }, env, { onProgress: (n, total) => steps.push(n + '/' + total) });
  const z = zipList(out.zip), c = z.read('CONTENTS.txt').toString();
  ok(z.names[0] === 'CONTENTS.txt' && z.names.filter((n) => n.startsWith('parts/')).length === 4 && z.names.includes('drawings/Frame - assembly drawing.pdf') && !z.names.includes('drawings/Base.pdf') && z.names.includes('neutral/Frame.stl') && z.names.filter((n) => n.startsWith('neutral/parts/') && n.endsWith('.stl')).length === 4, 'the zip: ' + z.names.join(', '));
  ok(z.names.slice(1).every((n) => c.includes('- ' + n + ' (')), 'CONTENTS.txt names every file in the zip');
  ok(c.includes('gearbox.partcraft-asm.json (Gearbox<1>): Not found for the test.') && c.includes('- drawings/Base.pdf: Left out when the package was made.') && c.includes('- neutral/Frame.step: One STEP file of the whole assembly needs the exact kernel'), 'Not included says why:\n' + c);
  ok(steps.length === keys.size && steps[0] === '1/' + keys.size, 'one progress call per file');
  for (const n of z.names.filter((x) => x.startsWith('parts/'))) { const r = K.regenerate(P.readPart(z.read(n).toString()), M); ok(r.mesh.indices.length > 0 && r.stats.volume > 0, n + ' opens by itself'); }
  ok(A.readAssembly(z.read('Frame.partcraft-asm.json').toString()).instances.length === 4, 'the assembly file reads as before');
  ok(z.read('drawings/Frame - assembly drawing.pdf').subarray(0, 5).toString() === '%PDF-', 'the assembly drawing is a PDF');
  const drw = await PK.buildPackage(doc, { keys: new Set(['main', 'drawing:' + pids[0]]), name: 'd' }, env);
  ok(zipList(drw.zip).names.includes('drawings/Base.pdf'), 'a part\'s drawing inside an assembly is a PDF of its own: ' + drw.missing.map((m) => m.what + ' ' + m.why).join('; '));

  const found = PK.packageList({ ...doc, links: [{ file: 'gearbox.partcraft-asm.json', name: 'Gearbox<1>', text: A.toJSON(other) }] });
  ok(found.entries.some((e) => e.path === 'linked/gearbox.partcraft-asm.json') && !found.missing.length, 'a linked file that is found goes under linked/');

  const abort = new AbortController();
  let stopped = false, made = 0;
  try { await PK.buildPackage(doc, { keys, name: 'x' }, env, { signal: abort.signal, onProgress: (n) => { made = n; if (n === 2) abort.abort(); } }); } catch (e) { stopped = e.name === 'AbortError'; }
  ok(stopped && made === 2, 'cancel stops between files');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`package: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

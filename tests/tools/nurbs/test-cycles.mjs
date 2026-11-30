/* SPDX-License-Identifier: Apache-2.0 */
// test-cycles.mjs — no import circles in the shared solid libraries (0.12 KRN.1 phase 3c).
// A worker that is linked from blobs one module at a time (exact-client.js blobModules in the apps) cannot load modules that
// import each other in a circle ("Import cycle at nurbs/doc.js", met in phase 3b). This test reads every static import of
// lib/nurbs, lib/kernel and lib/kernel-smlib and fails on any circle, naming it.   node tools/nurbs/test-cycles.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LIBS = ['lib/nurbs', 'lib/kernel', 'lib/kernel-smlib', 'lib/nurbs-ui'];
let passed = 0, failed = 0;
const ok = (cond, what, more = '') => { if (cond) { passed++; console.log('  ok   ' + what); } else { failed++; console.log('  FAIL ' + what + (more ? ' — ' + more : '')); } };

/** Every module a file imports statically (import … from, export … from, a bare import), comments left out. */
function importsOf(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const out = new Set();
  for (const m of src.matchAll(/(?:^|[\s;])(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/g)) out.add(path.resolve(path.dirname(file), m[1]));
  return [...out];
}

for (const lib of LIBS) {
  const dir = path.join(ROOT, lib);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => path.join(dir, f));
  const graph = new Map(files.map((f) => [f, importsOf(f)]));
  const outside = [...graph].flatMap(([f, list]) => list.filter((x) => !graph.has(x)).map((x) => path.relative(ROOT, f) + ' → ' + path.relative(ROOT, x)));
  ok(outside.length === 0, `${lib}: imports nothing outside its folder`, outside.join(', '));
  // depth-first: a module met again while it is still open closes a circle
  const state = new Map(), circles = [];
  const visit = (f, stack) => {
    if (state.get(f) === 2) return;
    if (state.get(f) === 1) { circles.push(stack.slice(stack.indexOf(f)).concat(f).map((x) => path.basename(x)).join(' → ')); return; }
    state.set(f, 1);
    for (const g of graph.get(f) || []) if (graph.has(g)) visit(g, stack.concat(f));
    state.set(f, 2);
  };
  for (const f of files) visit(f, []);
  ok(circles.length === 0, `${lib}: no import circle (${files.length} modules, ${[...graph.values()].reduce((n, l) => n + l.length, 0)} imports)`, circles.join(' ; '));
}

// the test must see a circle when there is one: the phase 3b circle, rebuilt in a scratch folder
{
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'cc-cycles-'));
  try {
    fs.writeFileSync(path.join(tmp, 'doc.js'), "import * as B from './solid.js';\nexport const a = 1;\n");
    fs.writeFileSync(path.join(tmp, 'solid.js'), "import * as ST from './step.js';   // a comment\nexport const b = 1;\n");
    fs.writeFileSync(path.join(tmp, 'step.js'), "/* import * as X from './none.js'; */\nimport * as D from './doc.js';\nexport { a } from './doc.js';\n");
    const files = ['doc.js', 'solid.js', 'step.js'].map((f) => path.join(tmp, f)), graph = new Map(files.map((f) => [f, importsOf(f)]));
    ok(graph.get(files[2]).length === 1 && graph.get(files[0])[0] === files[1], 'the reader finds imports and skips commented ones');
    let found = false;
    const open = new Set(), walk = (f) => { if (open.has(f)) { found = true; return; } open.add(f); for (const g of graph.get(f) || []) if (graph.has(g) && !found) walk(g); open.delete(f); };
    walk(files[0]);
    ok(found, 'a planted circle (doc → solid → step → doc) is found');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

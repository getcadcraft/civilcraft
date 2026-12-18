/* SPDX-License-Identifier: Apache-2.0 */
/**
 * pyrun.mjs — `partcraft run <part.py>`: a Python part script builds a part's feature history with `cadcraft.part`, on the kernel the
 * command line names. It is the Python host the app and the headless tools use (lib/pyhost) over the same feature tools
 * (feature-edit.js): nothing here knows a part's rules. One interpreter runtime is loaded once for all the files of a call.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const DEV = 'public_html/assets/apps/partcraft/dev/';
const RT = path.join(ROOT, 'public_html/assets/vendor/cpython-wasi/current/');

let hostP = null;
function host() {
  return (hostP ||= (async () => {
    const [HL, FE, BR, RUN, PY] = await Promise.all([load('tools/cli/headless/part.mjs'), load(DEV + 'feature-edit.js'), load('lib/pyhost/bridge.js'), load('lib/pyhost/runner.js'), load('lib/pyhost/addon/partpy.js')]);
    const { P, A, K, man } = await HL.partModules();
    if (!fs.existsSync(RT + 'python.wasm')) throw new Error('Python is not in this copy of the tools (public_html/assets/vendor/cpython-wasi is missing).');
    return { P, A, K, man, FE, BR, RUN, PY };
  })());
}

/**
 * Run one script. `part` is the part it starts from (null = a new, empty one). While it runs, features are checked on the mesh
 * kernel (as in the headless tools); the caller writes the files on the kernel that is named.
 * → { ok, error?: { message, line, kind }, part } — the part as the script left it.
 */
export async function runPartScript({ source, file, part = null, out, budget = 0 }) {
  const { P, A, K, man, FE, BR, RUN, PY } = await host();
  let doc = part || P.newPart(path.basename(file).replace(/\.py$/i, ''));
  let cache = null;
  const built = () => { const key = JSON.stringify(doc); if (!cache || cache.key !== key) cache = { key, r: K.regenerate(doc, man) }; return cache.r; };
  const hist = new P.History();
  const back = () => { const r = hist.undo(doc); doc = P.readPart(r.part); hist.redoStack.length = 0; };
  const ctx = { prefix: 'Script: ', part: () => doc, regen: built, built: async () => {}, commit: (l, fn) => { hist.push(doc, l); return fn(); }, revert: async () => back() };
  const params = [
    { name: 'params_list', group: 'read', description: 'The parameters.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => A.paramRows(doc) },
    { name: 'param_set', group: 'edit', description: 'Set a parameter.', inputSchema: A.PARAM_SET_SCHEMA, run: async (a) => {
      const trial = JSON.parse(JSON.stringify(doc));
      const t = A.setParameter(trial, a.name, a.value);
      if (!t.ok) throw new Error(t.error);
      hist.push(doc, 'Script: set'); return A.setParameter(doc, a.name, a.value);
    } },
    { name: 'part_kernel', group: 'edit', description: 'The kernel the part is built on.', inputSchema: { type: 'object', properties: { kernel: { type: 'string', enum: ['exact', 'mesh'] } }, additionalProperties: false }, run: async (a) => {
      if (a.kernel !== undefined) { hist.push(doc, 'Script: kernel'); doc.kernel = a.kernel; }
      return { kernel: doc.kernel || null };
    } },
  ];
  const defs = [...FE.TOOL_DEFS.map((d) => ({ ...d, run: (a) => d.exec(ctx, a) })), ...params];
  const h = BR.makeToolHost({ app: 'PartCraft', list: () => defs, call: (n, a) => defs.find((d) => d.name === n).run(a), extras: [PY.PART_PY], step: (l, fn) => fn() });
  const r = await h.run('Python script', () => RUN.runScript({ source, file: path.basename(file), budget, ...h.job() }, { runtime: { wasm: RT + 'python.wasm', stdlib: RT + 'python-stdlib.zip' }, out, call: h.handler }));
  return { ...r, part: doc };
}

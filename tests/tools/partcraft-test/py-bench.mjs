/* SPDX-License-Identifier: Apache-2.0 */
/**
 * py-bench.mjs — MW.913: real CPython (WASI) on a real part, the way bin/test-partcraft-python.mjs runs it (feature tools, cadcraft.part),
 * for tests that run produced scripts. → null where this Node or the runtime files cannot run it.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const D = (f) => import(pathToFileURL(path.join(ROOT, f)).href);

export async function pythonBench() {
  const RT = path.join(ROOT, 'public_html/assets/vendor/cpython-wasi/current/');
  if (typeof WebAssembly.Suspending !== 'function' || !fs.existsSync(RT + 'python.wasm')) return null;
  const { partModules, PartSession } = await D('tools/cli/headless/part.mjs');
  const m = await partModules();
  const [FE, { makeToolHost }, { runScript }, { PART_PY }] = await Promise.all([D('public_html/assets/apps/partcraft/dev/feature-edit.js'), D('lib/pyhost/bridge.js'), D('lib/pyhost/runner.js'), D('lib/pyhost/addon/partpy.js')]);
  const runtime = { wasm: RT + 'python.wasm', stdlib: RT + 'python-stdlib.zip' };
  const copy = (p) => JSON.parse(JSON.stringify(p));
  function session(start = null) {
    const s = new PartSession(start ? m.P.readPart(copy(start)) : m.P.newPart('T'), m);
    const ctx = { prefix: 'Assistant: ', part: () => s.part, regen: () => s.regen(), built: async () => {}, commit: (l, fn) => { s.hist.push(s.part, l); return fn(); }, revert: async () => { s.undo(1, { any: true }); s.hist.redoStack.length = 0; } };
    const other = [
      { name: 'params_list', group: 'read', description: 'The parameters.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, run: async () => m.A.paramRows(s.part) },
      { name: 'param_set', group: 'edit', description: 'Set a parameter.', inputSchema: m.A.PARAM_SET_SCHEMA, run: async (a) => { s.hist.push(s.part, 'Assistant: set'); return m.A.setParameter(s.part, a.name, a.value); } },
    ];
    const defs = [...FE.TOOL_DEFS.map((d) => ({ ...d, run: (a) => d.exec(ctx, a) })), ...other];
    const host = makeToolHost({ app: 'PartCraft', list: () => defs, call: (n, a) => defs.find((d) => d.name === n).run(a), extras: [PART_PY], step: (l, fn) => fn() });
    return { s, host };
  }
  async function run(S, source) {
    let err = '';
    const r = await runScript({ source, file: 'script.py', ...S.host.job() }, { runtime, out: (st, t) => { if (st !== 'out') err += t; }, call: (n, a) => S.host.handler(n, a) });
    return { ...r, err };
  }
  const built = (part) => new PartSession(m.P.readPart(copy(part)), m).regen();
  let last = null;
  return {
    session, run,
    part: () => m.P.newPart('Recorded'),
    regen: async (part) => { last = built(part); },
    edges: () => last.edges,
    volume: async (part) => built(part).stats.volume,
  };
}

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.1057 in the lab page: a refused edit keeps model.root and an untouched definition. 
 *  tools/gpu-remote/run.sh --session f2-1057 --lab --timeout 600 -- tools/modelcraft-test/browser-fx1057-root.mjs */
import { ok, start, results, problems } from './mw-1209-lib.mjs';
const { ev, finish } = await start();
await ev(() => window.__box([0, 0, 0], [1, 1, 1]));
const r = await ev(() => {
  const m = window.modelcraft.model, root = m.root, defs = [...m.defs.values()], n = root.insts.size;
  let threw = false;
  try { m.change('refused', () => { throw new Error('on purpose'); }); } catch { threw = true; }
  return { threw, sameRoot: m.root === root, sameDefs: defs.every((d) => m.defs.get(d.id) === d), same: root.insts.size === n };
});
ok(r.threw && r.sameRoot && r.sameDefs && r.same, 'a refused edit leaves model.root and every definition the same objects', JSON.stringify(r));
await finish('fx1057-root');

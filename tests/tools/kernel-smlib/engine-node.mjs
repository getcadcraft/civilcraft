/* SPDX-License-Identifier: Apache-2.0 */
// engine-node.mjs — the `smlib` engine wired for Node (tests and tools): the engine itself (lib/kernel-smlib) is handed a loader
// and never loads anything on its own; this file is that loader for Node. `create()` is what
// `node tools/kernel/test.mjs --engine tools/kernel-smlib/engine-node.mjs` asks for.
//   SMLIB_MODULE=<path to smlib.mjs>   which build to load (default: the vendor folder's `current`, the copy that ships;
//                                      when that is missing, the build tree /var/www/CADCRAFT/work/kernel-smlib-build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSmlibEngine } from '../../lib/kernel-smlib/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const vendor = path.resolve(here, '../../public_html/assets/vendor/smlib/current/smlib.mjs');
const buildTree = '/var/www/CADCRAFT/work/kernel-smlib-build/smlib.mjs';
export const modulePath = process.env.SMLIB_MODULE ? path.resolve(process.env.SMLIB_MODULE) : (fs.existsSync(vendor) ? vendor : buildTree);

//   SMLIB_NURBS=1                      hand cc-nurbs (lib/nurbs) in, as a host that carries both engines does: measures are then
//                                      cc-nurbs's exact line integrals where the solid allows, and 'krn.nurbs' crosses
//                                      (create() then returns a Promise of the engine; without the variable it returns the engine)
export function create(opts = {}) {
  if (process.env.SMLIB_NURBS === '1' && !opts.nurbs) return import('../../lib/nurbs/index.js').then((nurbs) => create({ ...opts, nurbs }));
  return createSmlibEngine({ ...opts, load: () => import(pathToFileURL(modulePath).href).then((m) => m.default()) });
}

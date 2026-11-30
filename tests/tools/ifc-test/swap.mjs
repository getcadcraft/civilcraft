/* SPDX-License-Identifier: Apache-2.0 */
/**
 * swap.mjs — run an app's existing Node tests on cc-ifc instead of web-ifc, without touching the tests:
 *
 *   node --import ./tools/ifc-test/swap.mjs bin/test-bimcraft.mjs --edit
 *
 * `require('web-ifc')`, `import('web-ifc')` and imports of the vendored web-ifc-api.js resolve to lib/ifc/api.js, and `import('manifold-3d')` (cc-ifc's boolean
 * engine, loaded by IfcAPI.Init) to the vendored build. CC_IFC_SWAP=0 turns the swap off (the same command then runs
 * web-ifc, for comparison).
 */
import Module, { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const API = path.join(ROOT, 'lib/ifc/api.js');
const MANIFOLD = path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js');

if (process.env.CC_IFC_SWAP !== '0') {
  const orig = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    if (request === 'web-ifc') return API;
    return orig.call(this, request, ...rest);
  };
  const hook = `
const map = ${JSON.stringify({ 'web-ifc': pathToFileURL(API).href, 'manifold-3d': pathToFileURL(MANIFOLD).href })};
export async function resolve(spec, ctx, next) {
  if (map[spec]) return { url: map[spec], shortCircuit: true };
  if (/\\/vendor\\/web-ifc\\/[^/]+\\/web-ifc-api\\.js$/.test(spec)) return { url: map['web-ifc'], shortCircuit: true };
  return next(spec, ctx);
}`;
  register('data:text/javascript,' + encodeURIComponent(hook), import.meta.url);
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * family.mjs (MW.1622): one family size as GLB or STEP without a window: BimCraft's own family-export.js on a scratch model,
 * with the Boolean library the window has (without it a family with a cut is refused, never written uncut). Used by the
 * family_export assistant tool (tools.mjs) and by `cadcraft convert`.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { load, vendorDir } from './apps.mjs';

let ready = null;
async function modules() {
  if (ready) return ready;
  const [X, F, W, M, API] = await Promise.all(['family-export.js', 'family-ifc.js', 'family-ops.js', 'ifc-model.js', 'ifc/api.js'].map((f) => load('bimcraft', f)));
  let manifold = false;
  const dir = vendorDir('manifold-3d');
  if (dir) {
    const { default: Module } = await import(pathToFileURL(path.join(dir, 'manifold.js')).href);
    manifold = await Module({ locateFile: (f) => path.join(dir, f) });
    manifold.setup();
  }
  ready = { X, F, W, M, API, manifold };
  return ready;
}

async function withScratch(fn) {
  const m = await modules();
  const scratch = await m.F.familyScratch(m.API, m.M.IfcModel, { manifold: m.manifold });
  try { return await fn(m, scratch); } finally { scratch.close(); }
}

/** From an open IFC model (an IfcSession's editor). */
export function exportFromEditor(ed, args) {
  return withScratch(async (m, scratch) => {
    const { ModelWriter } = await load('bimcraft', 'model-write.js');
    const w = new ModelWriter(ed.W, ed.api, ed.mid);
    m.W.familyWriter(w);
    return m.X.exportFromModel(scratch, w, args);
  });
}

/** From the JSON of a .ccfamily.json (or a library of families). */
export function exportFromFamilyDocument(doc, args) {
  return withScratch((m, scratch) => m.X.exportFromFile(scratch, doc, args));
}

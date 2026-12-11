/* SPDX-License-Identifier: Apache-2.0 */
/**
 * item.mjs: turn a family builder's mesh and plan into the next version of a live library item.
 * The result starts from the live item, so name, kind, category, ifc, params sizes, ports and every other field are kept; only the geometry,
 * the plan, the clearances, the description and the remarks may change. Server-set keys (uuid, version, license, provenance) are removed.
 * Part names and colors ride along as a NON-ENUMERABLE `_parts` (for the renderer; JSON.stringify never writes it).
 */
export const SERVER_KEYS = ['uuid', 'version', 'license', 'provenance'];
export const HONEST = 'Generic representative geometry; not manufacturer-verified.';

export function finish(variant, { mesh, plan, clearances, description, remarks } = {}) {
  const item = structuredClone(variant.current);
  for (const k of SERVER_KEYS) delete item[k];
  const built = mesh.build();
  item.body = built.body;
  item.plan = plan.build();
  if (clearances) item.clearances = clearances;
  if (description) item.description = String(description).slice(0, 500);
  const said = remarks || [item.params?.remarks, HONEST].filter(Boolean).join(' ');
  item.params = { ...item.params, remarks: (said.includes('not manufacturer-verified') ? said : `${said} ${HONEST}`).slice(0, 500) };
  Object.defineProperty(item, '_parts', { value: built.parts, enumerable: false });
  return item;
}

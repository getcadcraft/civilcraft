/* SPDX-License-Identifier: Apache-2.0 */
/**
 * router.js — the ONLY file of this engine that imports the harness router (lib/harness3d/route.js, EC track, canonical elsewhere; the add-on
 * carries a read-only copy made by the sync). It expects `../harness3d/route.js` and `../harness3d/geom.js` next to this folder, in the repo and
 * in the add-on's lib/ alike. If the sync lays the copy out differently, change the one import line below.
 *
 *   routeBetween(boxes, a, b, { radius, clearance }) → { ok, points, length, reason }
 *   cornerCheck(points, minRadius) → [{ index, angle (deg), need (mm each side), ok }]
 */
import { route, bends } from '../harness3d/route.js';

export const routeBetween = (boxes, a, b, opts) => route(boxes, a, b, opts);
export const cornerCheck = (points, minRadius) => bends(points, minRadius);

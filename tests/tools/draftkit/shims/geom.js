/* SPDX-License-Identifier: Apache-2.0 */
/**
 * geom.js (shim, written by tools/draftkit/sync.mjs; edit tools/draftkit/shims/geom.js): the few things the shared hatch.js
 * asks of CadCraft's geometry. A host gives hatch.js straight lines only ({ type: 'line', x1, y1, x2, y2 }), so nothing
 * else of CadCraft's drawing model is needed.
 */
export const TAU = Math.PI * 2;
export const EPS = 1e-9;
export const prims = (e) => (e.type === 'line' ? [{ k: 'L', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 }] : []);
export const polyPrims = () => [];
export const ellipsePoints = () => [];
export const entityBounds = (e) => ({ minX: Math.min(e.x1, e.x2), minY: Math.min(e.y1, e.y2), maxX: Math.max(e.x1, e.x2), maxY: Math.max(e.y1, e.y2) });
export const validBounds = (b) => !!b && Number.isFinite(b.minX) && Number.isFinite(b.maxX);

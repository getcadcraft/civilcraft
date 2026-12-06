/* SPDX-License-Identifier: Apache-2.0 */
/**
 * index.js — Fluid power 3D engine (FX.766): hoses, bent tube, manifold blocks, the link to the fluid power diagram and the schedules.
 * lib/fluidpower3d is canonical; the add-on carries copies written only by tools/fluidpower3d/sync.mjs. Host-free: no DOM, no app imports, no I/O.
 * See README.md for the API and the stored property sets.
 */
export * from './geom.js';
export * from './words.js';
export * from './tables.js';
export * from './source.js';
export * from './hose.js';
export * from './link.js';
export * from './schedules.js';
export * from './tube.js';
export * from './manifold.js';
export * from './stroke.js';
export * from './outofdate.js';

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * util.js — the host hook of the WaterWorks sewer engine (WN.18). CivilCraft's own solvers (hydro.js, sewer.js, storm-route.js, rain.js, pipes.js) are handed in once with
 * configure({ hydro, sewer, stormRoute, rain, pipes }); the engine calls them and never keeps a second copy of their rules. DOM-free.
 */
let host = null;
export function configure(h) { host = h; }
export function hostOf() { if (!host) { const e = new Error('configure() first'); e.code = 'nohost'; throw e; } return host; }
export const problem = (code, extra = {}) => Object.assign(new Error(code), { code }, extra);
export const LIMITS = { maxNodes: 5000, maxLinks: 5000 };

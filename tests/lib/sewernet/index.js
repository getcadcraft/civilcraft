/* SPDX-License-Identifier: Apache-2.0 */
/** cc-sewernet — the WaterWorks sewer and storm engine (WN.18). DOM-free; CivilCraft's own hydro, sewer, storm-route, rain and pipes solvers are handed in (configure()). */
export { configure, hostOf, problem, LIMITS } from './util.js';
export * from './geom.js';
export * from './hydrology.js';
export * from './rdii.js';
export * from './design.js';
export * from './network.js';
export * from './route.js';
export * from './report.js';
export * from './swmm.js';
export const VERSION = 1;

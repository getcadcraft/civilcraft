/* SPDX-License-Identifier: Apache-2.0 */
/** index.js — the Control panel checks engine (0.12 EC.2): one door for the three calculators. DOM-free. */
export { temperatureRise, powerLoss, effectiveSurface, interp, interp2 } from './temprise.js';
export * as Safety from './safety.js';
export { safetyFunction } from './safety.js';
export { sccr, assumedRating, fuseLetThrough, transformerIsc } from './sccr.js';
export { TR, SF, SC, SOURCES, allCites } from './data.js';

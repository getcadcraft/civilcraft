/* SPDX-License-Identifier: Apache-2.0 */
/** cc-em — the shared circuits and electromagnetics engine (0.8 XE.10): SPICE-class circuit solver, Biot–Savart and 2-D finite-element field solvers, wire-antenna method of moments. DOM-free, no imports outside this folder. */
export * from './linalg.js';
export * from './circuit.js';
export * from './fields.js';
export { Antenna, dipole, monopole, C0, ETA0 } from './wire.js';
// 0.12 EC.7: SPICE netlists in and out, the piecewise-linear switching engine with losses and heating, IBIS files
export { readSpice, writeSpice } from './spice.js';
export * as power from './switching.js';
export * as ibis from './ibis.js';
// 0.12 EC.7.2: maker model libraries, wide-bandgap loss maps, ready converter models, averaged models and loop gain, Monte Carlo and worst case
export * as models from './models.js';
export * as wbg from './wbg.js';
export * as drive from './drive.js';
export * as average from './average.js';
export * as spread from './spread.js';
// 0.12 CL.2: event-driven logic joined to the analog solver at the pins; the Circuit lab part models
export * as digital from './digital.js';
export * as labparts from './digitalparts.js';
export const ENGINE_VERSION = 1;

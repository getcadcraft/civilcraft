/* SPDX-License-Identifier: Apache-2.0 */
/** lib/emfields — the engine of the Fields add-on (0.12 EC.9): wire antennas, eddy currents, capacitance, machine design sheets, cooling; round 2: the 3-D full-wave solver, a board in an enclosure, surge waveforms, magnet rotor in 3-D, generator sheet, comparison with a measurement. */
export * as fem from './fem.js';
export * as antenna from './antenna.js';
export * as eddy from './eddy.js';
export * as estatic from './estatic.js';
export * as machines from './machines.js';
export * as thermal from './thermal.js';
export * as fdtd3d from './fdtd3d.js';
export * as enclosure from './enclosure.js';
export * as surge from './surge.js';
export * as motor3d from './motor3d.js';
export * as genset from './genset.js';
export { TOOLS, tool, defaults, clean, parseTable } from './tools.js';
export const ENGINE_VERSION = 2;

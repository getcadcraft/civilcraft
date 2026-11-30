/* SPDX-License-Identifier: Apache-2.0 */
/** cc-waternet — the WaterWorks engine (0.9 WN; 0.11 adds control rules, valves and energy, pressure-dependent demand and leakage, scenarios, emergency runs, calibration and sizing). DOM-free; the steady and extended solvers are the host's (configure()). */
export { configure, hydraulics, problem, LIMITS } from './util.js';
export * from './quality.js';
export * from './fire.js';
export * from './critical.js';
export * from './demand.js';
export * from './report.js';
export * from './control.js';
export * from './pdd.js';
export * from './scenario.js';
export * from './emergency.js';
export * from './calibrate.js';
export * from './sizing.js';
export { parseSetup, parseReadings, parseTime, fmtTime, convert, MAX_READINGS, align as alignReadings } from './readings.js';   // 0.12 WN.14 live data
export * from './anomaly.js';
export * from './leaks.js';
export * from './live.js';
export { surge, waveSpeed, joukowsky, MATERIALS as SURGE_MATERIALS } from './surge.js';   // 0.12 WN.10 water hammer and surge
export { parseSurge, surgeCsv } from './surge-text.js';
export const VERSION = 2;

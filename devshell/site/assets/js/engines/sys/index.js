/* SPDX-License-Identifier: Apache-2.0 */
/** cc-sys — acausal 1-D lumped system models (0.8 XE.12): electrical, thermal, hydraulic and mechanical elements in one engine. DOM-free, no imports outside this folder. */
export * from './model.js';
export * from './solve.js';
export * from './modelica.js';
// 0.12 EC.14: causal block diagrams, control design, signal processing and C code on the same engine. Namespaces, because their
// names (step, filter, window…) would collide with the element helpers above.
export * as blocks from './blocks.js';
export * as control from './control.js';
export * as dsp from './dsp.js';
export * as cgen from './cgen.js';
// 0.12 EC.14.2: state machines, fixed-point code, code-rule checks and the target interface
export * as statechart from './statechart.js';
export * as fixedpoint from './fixedpoint.js';
export * as codecheck from './codecheck.js';
export * as target from './target.js';
export const VERSION = 1;

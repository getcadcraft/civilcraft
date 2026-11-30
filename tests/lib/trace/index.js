/* SPDX-License-Identifier: Apache-2.0 */
/** cc-trace — requirements and traceability (0.8 XE.7): model, ReqIF in/out, verification matrix, impact, design history file index. DOM-free, no imports outside this folder. */
export * from './model.js';
export * from './checks.js';
export { readReqif, writeReqif } from './reqif.js';
export { parseXml, XmlError } from './xml.js';
export * from './vee.js';     // 0.12 EC.22: the V down and back, coverage and gaps
export * from './audit.js';   // 0.12 EC.22: hash-chained change history, baselines
export const VERSION = 1;

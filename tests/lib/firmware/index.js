/* SPDX-License-Identifier: Apache-2.0 */
/** cc-firmware — the Firmware add-on's engine (0.12 EC.17): our own C reader, rule checks, figures, build log, memory map, version-control state, project starts and the Studio runner. DOM-free (panel.js apart). */
export { tokenize } from './ctoken.js';
export { preprocess, resolveInclude } from './cpp.js';
export { parse, walk, KNOWN_TYPES } from './cparse.js';
export { RULES, NOT_COVERED } from './misra.js';
export { functionFigures, callsOf, callGraph } from './metrics.js';
export { analyze, DEFAULT_LIMITS, isSource } from './analyze.js';
export { parseBuildLog } from './buildlog.js';
export { parseMap } from './mapfile.js';
export { parseStatus, parseLastCommit } from './gitstate.js';
export { projectStart, pipelineFile, linkerScript, RTOS, CORES, PIPELINES, DEFAULTS as START_DEFAULTS } from './templates.js';
export * as run from './run.js';
export { SAMPLE_FILES, SAMPLE_MAP } from './sample.js';
export const VERSION = 1;

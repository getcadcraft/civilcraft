/* SPDX-License-Identifier: Apache-2.0 */
/** index.js — the Fiber networks engine (0.12 EC.3): splice plans and loss budgets. DOM-free. */
export { splitterLoss, linkLoss, budget } from './budget.js';
export { fiberOf, fiberCount, straight, check, matrix, trace } from './splice.js';
export { planEnts, LAYERS } from './draw.js';
export { clean, read, toText, evaluate, matrixList, linkLines, citeRows, citeList, reportMd, reportCsv, toCsv, FORMAT, VERSION } from './report.js';
export { CITES, PRESETS, SPLITTER, CLASSES, COLORS, INK, allCites } from './data.js';
export * as geo from './geo.js';
export * as inventory from './inventory.js';

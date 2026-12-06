/* SPDX-License-Identifier: Apache-2.0 */
/** index.js — lib/sweptpath: swept path engine for road vehicles, aircraft and light rail. DOM-free, no app imports; the road solver is handed in (configure). */
export { configure, configured, run, stepError } from './run.js';
export { cleanPack, cleanVehicle, cleanFigure, figureStatus, toUnits, coreVehicle, FORMAT, KINDS, FIGURES, FIGURE_UNITS } from './vehicle.js';
export { check } from './clearance.js';
export { roundabout, parking, worstBay } from './junction.js';
export { summary, csv, positionAt, markdown } from './report.js';
export { flattenBulge, chaikin, polyDist, minRadius } from './geom.js';
export { chaikin as chaikinPath } from './geom.js';
export { sweptEnvelope } from './envelope.js';
export { LAYERS, layerPlan, vehicleToFile, vehicleFromFile } from './exchange.js';
export { fit, plan, plans, legsOf, walk, turningRadius } from './fit.js';
export { stoppingSightDistance, speedForRadius, maxEntryRadius, leftTurnRadius, pathRadii, entryChecks, sightAlong, ENTRY_SPEEDS, EXHIBIT_6_13, EXHIBIT_6_28, SOURCE as STANDARD_SOURCE } from './standards.js';
export { tdgOf, taxiwayStandard, edgeMargins, widthCheck, addTug, platformGap, TABLE_1_4, TABLE_4_2, SOURCE as AIRFIELD_SOURCE } from './ground.js';

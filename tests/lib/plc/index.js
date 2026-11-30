/* SPDX-License-Identifier: Apache-2.0 */
/** cc-plc — IEC 61131-3 ST and ladder, PLCopen XML, a soft-PLC and plant models (0.8 XE.13). DOM-free, no imports outside this folder. */
export { parseST, parseBody, parseTime, problem, lex } from './st.js';
export { exprText, stmtsText, varsText, pouText } from './print.js';
export { rung, execLadder, ladderToST } from './ladder.js';
export { projectFromST, addPou, analyze, Runtime, LOOP_LIMIT } from './runtime.js';
export { readPlcopen, writePlcopen, NS as PLCOPEN_NS } from './plcopen.js';
export { parseXml } from './xml.js';
export { SoftPLC } from './sim.js';
export { Conveyor, Cylinder, Tank } from './plant.js';
export { callbackPlant, desPlant, scenePlant, addressMap } from './bind.js';
export { crossCheckIO, normAddress } from './io.js';
export { STD_FB, STD_FN } from './std.js';
// 0.12 EC.18 (additive): function block diagram, a multi-task controller with watch and force, motion blocks, PLCopen XML with FBD bodies
export { fbdToST, fbdFromText, fbdToText, fbdLayout, fbdInstances, FBD_OPERATORS } from './fbd.js';
export { Controller } from './controller.js';
export { Axis, MotionWorld, motionNatives, planMove, planVelocity, planStop, AXIS_STATES, MOTION_ERRORS } from './motion.js';
export { readPlcopenAll, writePlcopenAll } from './plcopen-fbd.js';
export const ENGINE_VERSION = 1;

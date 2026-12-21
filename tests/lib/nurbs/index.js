/* SPDX-License-Identifier: Apache-2.0 */
/**
 * index.js — cc-nurbs (0.8 SU.747b, session `nurbs`): NURBS curves and untrimmed surfaces with measured continuity, for
 * ModelCraft and PartCraft (byte-identical copies: `node tools/nurbs/sync.mjs [--check]`). DOM-free, no dependencies, no kernel.
 * Map: docs/apps/nurbs.md.
 */
export * as basis from './basis.js';
export * as curve from './curve.js';
export * as fit from './fit.js';
export * as surface from './surface.js';
export * as construct from './construct.js';
export * as continuity from './continuity.js';
export * as match from './match.js';
export * as analysis from './analysis.js';
export * as doc from './doc.js';
export * as step from './step.js';
export * as iges from './iges.js';
export * as trim from './trim.js';
export * as solid from './solid.js';
export * as analytic from './analytic.js';   // 0.12 KRN.1 phase 1: exact solids (analytic records, exact topology, exact Booleans)
export * as brep from './brep.js';
export * as heal from './heal.js';   // MW.1187: heal faces and wires, with a report
export * as exact from './exact.js';
export * as ssi from './ssi.js';   // 0.12 KRN.1 phase 3: free-form intersection, free-form faces, the surface Boolean
export * as freeform from './freeform.js';
export * as sbool from './sbool.js';
export * as reverse from './reverse.js';
export * as blend from './blend.js';
export * as nodesSolid from './nodes-solid.js';
export * as loftends from './loftends.js';   // 0.14 MW.408: loft end conditions
export * as project from './project.js';   // 0.14 MW.409: project / pull a curve onto a surface
export * as onSurface from './onsurface.js';   // MW.755: curves drawn on a surface
export * as unroll from './unroll.js';
export * as unrollOut from './unroll-out.js';   // 0.14 MW.285: developable surfaces laid flat at true size
export * as net from './net.js';   // 0.16 MW.945: a whole body unfolded into joined flat pieces with tabs
export * as from3dm from './from3dm.js';   // MW.947: a .3dm's exact curves and surfaces
export * as to3dm from './to3dm.js';   // MW.948: a patch set as the objects the .3dm writer takes
export * as formula from './formula.js';   // MW.424: x(t), y(t), z(t)
export * as tween from './tween.js';   // 0.12 DC.131: N curves between two curves
export * as tools from './tools.js';
export * as cage from './cage.js';   // 0.9 D9.8: SubD cages that are exact NURBS
export { NurbsError } from './curve.js';
export const VERSION = '0.9.0';   // (not raised by 0.12 KRN.1 phase 1: the lead sets it with the release)

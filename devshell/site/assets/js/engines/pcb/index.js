/* SPDX-License-Identifier: Apache-2.0 */
/** cc-pcb — the shared boards-and-chips engine (0.8 XE.11): board model and footprints, schematic-to-board import, placement, routing, DRC, Gerber X2 / Excellon / IPC-2581 out, GDSII view with layer maps and basic layout DRC. DOM-free, no imports outside this folder. */
export * from './geom.js';
export * from './board.js';
export * from './footlib.js';
export * from './place.js';
export * from './route.js';
export * from './drc.js';
export * from './gerber.js';
export * from './strokefont.js';
export * from './ipc2581.js';
export * from './gds.js';
// 0.12 EC.1 (Board design): netlists in, stackup and trace impedance with a flat field solver, manufacturing checks, fabrication read-back, panels, parts list, drawing
export * from './netlist.js';
export * from './fieldsolve.js';
export * from './stackup.js';
export * from './fab.js';
export * from './gerbercheck.js';
export * from './panelize.js';
export * from './bom.js';
export * as boarddraw from './boarddraw.js';
// 0.12 EC.1.2 / EC.4.2 (round 2): ODB++ out, probe access, length matching, the shared parts library, heat sinks, enclosure clearance
export * from './odb.js';
export * from './testaccess.js';
export * as lengthmatch from './lengthmatch.js';
export * as partslib from './partslib.js';
export * as heatsink from './heatsink.js';
export * from './clearance.js';
export const ENGINE_VERSION = 1;
// 0.12 CL.4 (Circuit lab, board3d): the table of footprints and bodies for circuit parts, a circuit sheet as a netlist, the board as a 3-D scene and its picture
export * from './partmap.js';
export * from './circuitnet.js';
export * from './board3d.js';
export { buildCircuitBoard } from './boardbuild.js';
export * as view3d from './view3d.js';
// 0.13 MW.89 (Board design browser): the tree of sheets, parts, nets, layers and problems, with filter, zoom boxes and drawn object <-> id
export * as browse from './browse.js';
// 0.14 MW.207 (Board design): tracks drawn by hand, checked by the rule check as they are drawn
export * as handroute from './handroute.js';

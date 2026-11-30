/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sample.js — a small sample cell for the panel and the tests (0.12 EC.19): a generic six-joint arm of our own (no maker's data) written as a URDF with
 * box and cylinder shapes, a bench, a post, a gripper, a program that picks and places with a part sensor from the PLC, a second program with a
 * move that runs into the post, and a short PLC program (structured text) that answers the robot.
 *
 * The arm: joint axes z, y, y, y, z, y (a shoulder swing, three lift joints, and a wrist of two). Lengths in metres: base 0.15, shoulder 0.12,
 * upper arm 0.40, forearm 0.35, wrist 0.10 + 0.10, flange 0.06. Dimensions are made up for the sample; the singular poses are those of the layout:
 * the wrist when joint 5 is 0 (axes 4 and 6 line up), the elbow when joint 3 is 0.
 *   sampleUrdf() → text · sampleCell() → {cell, urdf, program, collidingProgram, plc, q0}
 */
import { Cell, loadCell } from './cell.js';
import { box, cylinder } from './geom.js';

const cyl = (r, l, z) => '<collision><origin xyz="0 0 ' + z + '"/><geometry><cylinder radius="' + r + '" length="' + l + '"/></geometry></collision>';
const bx = (x, y, z, oz) => '<collision><origin xyz="0 0 ' + oz + '"/><geometry><box size="' + x + ' ' + y + ' ' + z + '"/></geometry></collision>';
const joint = (name, parent, child, z, axis, lo = -3.1, hi = 3.1, vel = 2) => '<joint name="' + name + '" type="revolute"><parent link="' + parent + '"/><child link="' + child + '"/><origin xyz="0 0 ' + z + '"/><axis xyz="' + axis + '"/><limit lower="' + lo + '" upper="' + hi + '" effort="100" velocity="' + vel + '"/></joint>';

export function sampleUrdf() {
  return '<robot name="sample-arm">\n'
    + '<link name="base_link">' + cyl(0.08, 0.15, 0.075) + '</link>\n'
    + '<link name="shoulder">' + cyl(0.07, 0.12, 0.06) + '</link>\n'
    + '<link name="upper">' + bx(0.08, 0.08, 0.4, 0.2) + '</link>\n'
    + '<link name="fore">' + bx(0.07, 0.07, 0.35, 0.175) + '</link>\n'
    + '<link name="wrist1">' + cyl(0.04, 0.1, 0.05) + '</link>\n'
    + '<link name="wrist2">' + bx(0.06, 0.06, 0.1, 0.05) + '</link>\n'
    + '<link name="flange">' + cyl(0.035, 0.06, 0.03) + '</link>\n<link name="tool0"/>\n'
    + joint('joint_1', 'base_link', 'shoulder', 0.15, '0 0 1') + '\n' + joint('joint_2', 'shoulder', 'upper', 0.12, '0 1 0') + '\n'
    + joint('joint_3', 'upper', 'fore', 0.4, '0 1 0') + '\n' + joint('joint_4', 'fore', 'wrist1', 0.35, '0 1 0') + '\n'
    + joint('joint_5', 'wrist1', 'wrist2', 0.1, '0 0 1') + '\n' + joint('joint_6', 'wrist2', 'flange', 0.1, '0 1 0') + '\n'
    + '<joint name="tool_mount" type="fixed"><parent link="flange"/><child link="tool0"/><origin xyz="0 0 0.06"/></joint>\n</robot>\n';
}

export const SAMPLE_PROGRAM = `# Pick a part from the left of the bench and place it on the right.
# Angles in degrees. Input 0 is the part sensor, from the PLC; output 0 closes the gripper.
point home     joints   0 30 60 90 60 0
point pick_up  joints -35 30 60 90 60 0
point pick_dn  joints -35 42 60 78 60 0
point place_up joints  35 30 60 90 60 0
point place_dn joints  35 42 60 78 60 0
movej home
waitin 0 on timeout 10
movej pick_up
movel pick_dn
out 0 on
wait 0.3
movel pick_up
movej home speed 80
movej place_up speed 80
movel place_dn
out 0 off
wait 0.3
movel place_up
movej home
`;
export const SAMPLE_COLLIDING = `# The same cell, but the second move swings the tool straight through the post.
point home     joints   0 30 60 90 60 0
point far      joints   0 50 30 100 60 0
movej home
movej far
`;
// the PLC answers the part sensor request: input 0 goes on one second after the program starts (a part arrives), output 0 is the gripper lamp
export const SAMPLE_PLC = `VAR t : TON; Gripper : BOOL; END_VAR
t(IN := TRUE, PT := T#1s);
Cell_DI0 := t.Q;
Gripper := Cell_DO0;`;

export function sampleCell() {
  const r = loadCell(sampleUrdf());
  const cell = new Cell({
    robot: r.cell.robot, shapes: r.cell.shapes, toolLink: 'tool0', toolOffset: [0, 0, 0.1],
    obstacles: [{ name: 'bench', mesh: box([0.4, 1.0, 0.1]), T: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0.62, 0, 0.05] } }, { name: 'post', mesh: cylinder(0.04, 0.9, 12), T: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0.7, 0, 0.45] } }],
    tool: { name: 'gripper', mesh: box([0.06, 0.06, 0.1]), link: 'tool0', T: { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], p: [0, 0, 0.05] } },
    allowed: [['base_link', 'bench']],
  });
  const d = Math.PI / 180;
  return { cell, urdf: sampleUrdf(), program: SAMPLE_PROGRAM, collidingProgram: SAMPLE_COLLIDING, plc: SAMPLE_PLC, q0: [0, 30 * d, 60 * d, 90 * d, 60 * d, 0] };
}

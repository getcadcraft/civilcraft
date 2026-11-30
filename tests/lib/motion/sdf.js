/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sdf.js — a rigid-body tree written as SDFormat (SDF, the open XML model format of the Gazebo simulator) (0.12 ORS4.6). Writing only.
 * The robot is robot.js's Robot. Every link is given its pose in the model's frame at q = 0 (robot.fk), each joint sits at its child
 * link's frame (SDF's default) with its axis in that frame, as in URDF. Version 1.7; a model with a mimic is written as 1.11, the
 * first version that has <axis><mimic> (specification sdf/1.11/mimic.sdf: follower = multiplier × (leader − reference) + offset).
 *   writeSdf(robot, { loops = [], notes = [], dummyMass = 1e-6, dummyInertia = 1e-9 }) → { text, version, omitted }
 *     link.visual / link.collision = [{ mesh (uri), scale?, origin? }]
 *     link.dummy   an in-between link: SDF gives a link with no <inertial> 1 kg, so it is written with a negligible one
 *     loops[] = { name, type: 'revolute' | 'prismatic' | 'fixed' | other, a: link, b: link, pose: {R, p} (the joint in b's frame),
 *                 axis, limit? }   SDF describes a graph, so a loop's closing joint is written as a joint; other kinds are left out
 */
import * as M from './math.js';

const f = (v) => String(+Number(v).toPrecision(15));
const vec = (v) => v.map((x) => f(Math.abs(x) < 1e-15 ? 0 : x)).join(' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pose = (T) => vec([...T.p, ...M.toRpy(T.R)]);

export function writeSdf(robot, { loops = [], notes = [], dummyMass = 1e-6, dummyInertia = 1e-9 } = {}) {
  const omitted = [];
  const version = robot.joints.some((j) => j.mimic) ? '1.11' : '1.7';
  const world = robot.fk(new Array(robot.dof).fill(0).map((_, i) => -robot.dofJoints[i].offset));
  const out = ['<?xml version="1.0"?>', `<sdf version="${version}">`];
  for (const n of notes) out.push(`  <!-- ${String(n).replace(/--+/g, '-')} -->`);
  out.push(`  <model name="${esc(robot.name)}">`);
  for (const [name, l] of robot.links) {
    out.push(`    <link name="${esc(name)}">`, `      <pose>${pose(world.get(name))}</pose>`);
    const mass = l.dummy && !(l.mass > 0) ? dummyMass : l.mass;
    if (mass > 0) {
      const I = l.dummy && !(l.mass > 0) ? [dummyInertia, 0, 0, 0, dummyInertia, 0, 0, 0, dummyInertia] : l.inertia;
      out.push('      <inertial>', `        <pose>${vec([...(l.com || [0, 0, 0]), 0, 0, 0])}</pose>`, `        <mass>${f(mass)}</mass>`,
        `        <inertia><ixx>${f(I[0])}</ixx><ixy>${f(I[1])}</ixy><ixz>${f(I[2])}</ixz><iyy>${f(I[4])}</iyy><iyz>${f(I[5])}</iyz><izz>${f(I[8])}</izz></inertia>`, '      </inertial>');
    }
    for (const tag of ['visual', 'collision']) (l[tag] || []).forEach((s, n) => {
      out.push(`      <${tag} name="${esc(name)}_${tag}${n ? n + 1 : ''}">`, `        <pose>${pose(s.origin || M.T_ident())}</pose>`,
        `        <geometry><mesh><uri>${esc(s.mesh)}</uri>` + (s.scale ? `<scale>${vec(s.scale)}</scale>` : '') + '</mesh></geometry>', `      </${tag}>`);
    });
    out.push('    </link>');
  }
  const joint = (name, type, parent, child, { axis, limit, damping, mimic, at } = {}) => {
    out.push(`    <joint name="${esc(name)}" type="${type}">`);
    if (at) out.push(`      <pose>${pose(at)}</pose>`);
    out.push(`      <parent>${esc(parent)}</parent>`, `      <child>${esc(child)}</child>`);
    if (type !== 'fixed') {
      out.push('      <axis>', `        <xyz>${vec(axis)}</xyz>`);
      if (limit && type !== 'continuous') out.push('        <limit>', `          <lower>${f(limit.lower)}</lower>`, `          <upper>${f(limit.upper)}</upper>`,
        ...(limit.effort !== undefined ? [`          <effort>${f(limit.effort)}</effort>`] : []), ...(limit.velocity !== undefined ? [`          <velocity>${f(limit.velocity)}</velocity>`] : []), '        </limit>');
      if (damping) out.push(`        <dynamics><damping>${f(damping)}</damping></dynamics>`);
      if (mimic) out.push(`        <mimic joint="${esc(mimic.joint)}" axis="axis">`, `          <multiplier>${f(mimic.multiplier)}</multiplier>`, `          <offset>${f(mimic.offset)}</offset>`, '          <reference>0</reference>', '        </mimic>');
      out.push('      </axis>');
    }
    out.push('    </joint>');
  };
  if (robot.root) joint('world_fixed', 'fixed', 'world', robot.root);
  for (const j of robot.joints) joint(j.name, j.type, j.parent, j.child, j);
  for (const l of loops) {
    if (!['revolute', 'continuous', 'prismatic', 'fixed'].includes(l.type)) { omitted.push({ what: l.name, why: 'loop' }); continue; }
    joint(l.name, l.type, l.a, l.b, { axis: l.axis, limit: l.limit, at: l.pose });
  }
  out.push('  </model>', '</sdf>');
  return { text: out.join('\n') + '\n', version, omitted };
}

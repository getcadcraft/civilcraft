/* SPDX-License-Identifier: Apache-2.0 */
/**
 * mjcf.js — a rigid-body tree written as MJCF (the open XML model format of the MuJoCo simulator) (0.12 ORS4.6). Writing only.
 * The robot is robot.js's Robot (the same tree URDF is written from). A joint whose child link is `dummy` (an in-between link of a
 * joint with several values) becomes one more <joint> of the body that follows: MJCF puts several joints on one body, in order, and
 * needs no in-between bodies. All coordinates are the Robot's: metres, kilograms, radians; q = 0 is the pose written.
 *   writeMjcf(robot, { meshDir = 'meshes', loops = [], notes = [] }) → { text, omitted: [{ what, why }] }
 *     link.visual[0] = { mesh (file name), scale?, origin? }   becomes the body's mesh geom
 *     joint.mimic = { joint, multiplier, offset }              becomes <equality><joint polycoef>
 *     loops[] = { name, type: 'revolute' | 'fixed' | other, a: link, b: link, anchor: [x,y,z] in a's frame, axis?: [x,y,z] in a's frame }
 *               a hinge closes with two <connect> points along its axis, a fixed joint with <weld>; others are left out and named
 */
import * as M from './math.js';

const f = (v) => String(+Number(v).toPrecision(15));
const vec = (v) => v.map((x) => f(Math.abs(x) < 1e-15 ? 0 : x)).join(' ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const meshName = (file) => String(file).replace(/^.*\//, '').replace(/\.[A-Za-z0-9]+$/, '');

/** Unit quaternion [w, x, y, z] (w >= 0) of a row-major rotation. */
export function quatOfR(R) {
  const tr = R[0] + R[4] + R[8];
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [s / 4, (R[7] - R[5]) / s, (R[2] - R[6]) / s, (R[3] - R[1]) / s]; }
  else if (R[0] > R[4] && R[0] > R[8]) { const s = Math.sqrt(1 + R[0] - R[4] - R[8]) * 2; q = [(R[7] - R[5]) / s, s / 4, (R[1] + R[3]) / s, (R[2] + R[6]) / s]; }
  else if (R[4] > R[8]) { const s = Math.sqrt(1 + R[4] - R[0] - R[8]) * 2; q = [(R[2] - R[6]) / s, (R[1] + R[3]) / s, s / 4, (R[5] + R[7]) / s]; }
  else { const s = Math.sqrt(1 + R[8] - R[0] - R[4]) * 2; q = [(R[3] - R[1]) / s, (R[2] + R[6]) / s, (R[5] + R[7]) / s, s / 4]; }
  const n = Math.hypot(...q) * (q[0] < 0 ? -1 : 1);
  return q.map((x) => x / n);
}

export function writeMjcf(robot, { meshDir = 'meshes', loops = [], notes = [] } = {}) {
  const omitted = [];
  const kids = new Map();
  for (const j of robot.joints) { if (!kids.has(j.parent)) kids.set(j.parent, []); kids.get(j.parent).push(j); }
  const assets = new Map();
  for (const [, l] of robot.links) for (const s of l.visual || []) assets.set(meshName(s.mesh), s);
  const out = [`<mujoco model="${esc(robot.name)}">`];
  for (const n of notes) out.push(`  <!-- ${String(n).replace(/--+/g, '-')} -->`);
  out.push(`  <compiler angle="radian" meshdir="${esc(meshDir)}"/>`, '  <asset>');
  for (const [name, s] of assets) out.push(`    <mesh name="${esc(name)}" file="${esc(String(s.mesh).replace(/^.*\//, ''))}"` + (s.scale ? ` scale="${vec(s.scale)}"` : '') + '/>');
  out.push('  </asset>', '  <worldbody>');
  const inside = (link, pad) => {
    const l = robot.links.get(link);
    if (l.mass > 0) {
      const I = l.inertia;
      out.push(`${pad}<inertial pos="${vec(l.com)}" mass="${f(l.mass)}" fullinertia="${vec([I[0], I[4], I[8], I[1], I[2], I[5]])}"/>`);
    }
    for (const s of l.visual || []) {
      const o = s.origin || M.T_ident();
      out.push(`${pad}<geom type="mesh" mesh="${esc(meshName(s.mesh))}" pos="${vec(o.p)}" quat="${vec(quatOfR(o.R))}"/>`);
    }
  };
  const body = (first, pad) => {
    // the joints from `first` through any in-between links, up to the link that is a body
    const chain = [first];
    while (robot.links.get(chain[chain.length - 1].child).dummy) chain.push((kids.get(chain[chain.length - 1].child) || [])[0]);
    const link = chain[chain.length - 1].child;
    // the body's pose at q = 0 is the product of the joint origins; each joint is then written in that final frame
    let rest = M.T_ident();
    for (const j of chain) rest = M.T_mul(rest, j.origin);
    out.push(`${pad}<body name="${esc(link)}" pos="${vec(rest.p)}" quat="${vec(quatOfR(rest.R))}">`);
    let after = M.T_ident();   // from joint k's frame to the final one: the origins that follow it
    const placed = [];
    for (let k = chain.length - 1; k >= 0; k--) {
      const j = chain[k], back = M.T_inv(after);
      placed.unshift({ j, pos: back.p, axis: M.mvec(back.R, j.axis) });
      after = M.T_mul(j.origin, after);
    }
    for (const { j, pos, axis } of placed) {
      if (j.type === 'fixed') continue;
      const lim = j.type !== 'continuous' && j.limit;
      out.push(`${pad}  <joint name="${esc(j.name)}" type="${j.type === 'prismatic' ? 'slide' : 'hinge'}" pos="${vec(pos)}" axis="${vec(axis)}"`
        + (lim ? ` limited="true" range="${f(j.limit.lower)} ${f(j.limit.upper)}"` : ' limited="false"') + (j.damping ? ` damping="${f(j.damping)}"` : '') + '/>');
    }
    inside(link, pad + '  ');
    for (const c of kids.get(link) || []) body(c, pad + '  ');
    out.push(`${pad}</body>`);
  };
  if (robot.root) {
    out.push(`    <body name="${esc(robot.root)}">`);   // no joint: fixed to the world
    inside(robot.root, '      ');
    for (const c of kids.get(robot.root) || []) body(c, '      ');
    out.push('    </body>');
  }
  out.push('  </worldbody>');
  const eq = [];
  for (const j of robot.joints) if (j.mimic) eq.push(`    <joint joint1="${esc(j.name)}" joint2="${esc(j.mimic.joint)}" polycoef="${f(j.mimic.offset)} ${f(j.mimic.multiplier)} 0 0 0"/>`);
  for (const l of loops) {
    if (l.type === 'fixed') eq.push(`    <weld name="${esc(l.name)}" body1="${esc(l.a)}" body2="${esc(l.b)}"/>`);
    else if (l.type === 'revolute' || l.type === 'continuous') {
      [0, 1].forEach((n) => eq.push(`    <connect name="${esc(l.name)}_${n + 1}" body1="${esc(l.a)}" body2="${esc(l.b)}" anchor="${vec(M.add(l.anchor, M.scale(M.unit(l.axis), n * 0.05)))}"/>`));
    } else omitted.push({ what: l.name, why: 'loop' });
  }
  if (eq.length) out.push('  <equality>', ...eq, '  </equality>');
  out.push('</mujoco>');
  return { text: out.join('\n') + '\n', omitted };
}

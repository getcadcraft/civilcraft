/* SPDX-License-Identifier: Apache-2.0 */
/**
 * srdf.js — the semantic description a motion planner reads beside a URDF. SRDF is an open XML format (ROS wiki specification); this writer
 * is our own. It names only links and joints of the Robot it is given, so the names match the URDF written from the same Robot.
 *
 *   chainsOf(robot) → [{ tip, base, joints: [moving joint names, root first], tool: [link names rigidly beyond the tip] }]
 *       one per branch: a chain ends at the child of a moving joint that has no moving joint beyond it
 *   adjacentPairs(robot) → [[a, b]]     links with a shape joined by one joint (in-between links without a shape are passed through)
 *   samplePoses(robot, { count, seed, travel }) → [q]   the same input gives the same poses (mimic joints follow their driver)
 *   neverPairs(robot, poses, meets(a, b, T)) → { never, meeting, always }   over the shaped pairs that are not adjacent;
 *       meets() is the caller's collision test, T = robot.fk(q)
 *   writeSrdf(robot, { groups: [{ name, chain }], states: [{ name, group, joints: [[joint, value]] }], disabled: [[a, b, reason]],
 *                      virtualName, notes }) → { text, groups, effectors }
 */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => { const r = +(+v).toPrecision(15); return Object.is(r, -0) ? '0' : String(r); };
const MOVABLE = new Set(['revolute', 'continuous', 'prismatic']);
/** A link a collision checker sees: it has a shape. */
const shaped = (robot, name) => !!robot.links.get(name)?.collision?.length;

function childrenOf(robot) {
  const kids = new Map();
  for (const j of robot.joints) { if (!kids.has(j.parent)) kids.set(j.parent, []); kids.get(j.parent).push(j); }
  return kids;
}

export function chainsOf(robot) {
  const kids = childrenOf(robot);
  const movesBelow = (link) => (kids.get(link) || []).some((j) => MOVABLE.has(j.type) || movesBelow(j.child));
  const beyond = (link) => (kids.get(link) || []).flatMap((j) => [j.child, ...beyond(j.child)]);
  const out = [];
  for (const j of robot.order) {
    if (!MOVABLE.has(j.type) || movesBelow(j.child)) continue;
    const path = robot.path(j.child);
    out.push({ tip: j.child, base: robot.root, joints: path.filter((x) => MOVABLE.has(x.type)).map((x) => x.name), tool: beyond(j.child).filter((l) => shaped(robot, l)) });
  }
  return out;
}

export function adjacentPairs(robot) {
  const kids = childrenOf(robot), out = [];
  const near = (link) => (kids.get(link) || []).flatMap((j) => (shaped(robot, j.child) ? [j.child] : near(j.child)));
  for (const name of robot.links.keys()) if (shaped(robot, name)) for (const c of near(name)) out.push([name, c]);
  return out;
}

export function samplePoses(robot, { count = 3000, seed = 1, travel = 1 } = {}) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const range = robot.dofJoints.map((j) => {
    if (j.limit && j.type !== 'continuous') return [j.limit.lower, j.limit.upper];
    return j.type === 'prismatic' ? [-travel, travel] : [-Math.PI, Math.PI];
  });
  const follow = (q) => {
    for (let pass = 0; pass < 4; pass++) {   // a follower of a follower
      robot.dofJoints.forEach((j, i) => {
        const at = j.mimic && robot.index.get(j.mimic.joint);
        if (at !== undefined && at !== null) q[i] = j.mimic.multiplier * q[at] + (j.mimic.offset || 0);
      });
    }
    return q;
  };
  const zero = range.map(([a, b]) => Math.max(a, Math.min(b, 0)));
  const poses = [follow(zero), follow(range.map((r) => r[0])), follow(range.map((r) => r[1]))];
  while (poses.length < count) poses.push(follow(range.map(([a, b]) => a + (b - a) * rnd())));
  return poses;
}

export function neverPairs(robot, poses, meets) {
  const names = [...robot.links.keys()].filter((n) => shaped(robot, n));
  const key = (a, b) => a + '\n' + b;
  const adjacent = new Set(adjacentPairs(robot).flatMap(([a, b]) => [key(a, b), key(b, a)]));
  let open = [];
  for (let i = 0; i < names.length; i++) for (let k = i + 1; k < names.length; k++) if (!adjacent.has(key(names[i], names[k]))) open.push([names[i], names[k]]);
  const met = [];   // [a, b, met in the first pose]
  poses.forEach((q, n) => {
    if (!open.length) return;
    const T = robot.fk(q);
    open = open.filter(([a, b]) => { if (!meets(a, b, T)) return true; met.push([a, b, n === 0]); return false; });
  });
  // a pair that meets at the first pose is looked at in every pose: one that never parts would stop any plan, so it is reported
  let stuck = met.filter((p) => p[2]);
  for (let n = 1; n < poses.length && stuck.length; n++) {
    const T = robot.fk(poses[n]);
    stuck = stuck.filter(([a, b]) => meets(a, b, T));
  }
  return { never: open, meeting: met.map(([a, b]) => [a, b]), always: stuck.map(([a, b]) => [a, b]) };
}

export function writeSrdf(robot, { groups = [], states = [], disabled = [], virtualName = 'virtual_joint', notes = [] } = {}) {
  const out = ['<?xml version="1.0"?>', ...notes.map((n) => '<!-- ' + String(n).replace(/--/g, '- -') + ' -->'), `<robot name="${esc(robot.name)}">`];
  const effectors = [], names = [];
  for (const g of groups) {
    names.push(g.name);
    out.push(`  <group name="${esc(g.name)}">`, `    <chain base_link="${esc(g.chain.base)}" tip_link="${esc(g.chain.tip)}"/>`, '  </group>');
    if (g.chain.tool.length) {
      const tool = g.name + '_tool';
      out.push(`  <group name="${esc(tool)}">`, ...g.chain.tool.map((l) => `    <link name="${esc(l)}"/>`), '  </group>');
      effectors.push({ name: g.name + '_end_effector', group: tool, parent: g.chain.tip, of: g.name });
    }
  }
  for (const s of states) {
    out.push(`  <group_state name="${esc(s.name)}" group="${esc(s.group)}">`, ...s.joints.map(([j, v]) => `    <joint name="${esc(j)}" value="${num(v)}"/>`), '  </group_state>');
  }
  for (const e of effectors) out.push(`  <end_effector name="${esc(e.name)}" parent_link="${esc(e.parent)}" group="${esc(e.group)}" parent_group="${esc(e.of)}"/>`);
  out.push(`  <virtual_joint name="${esc(virtualName)}" type="fixed" parent_frame="world" child_link="${esc(robot.root)}"/>`);
  for (const [a, b, reason] of disabled) out.push(`  <disable_collisions link1="${esc(a)}" link2="${esc(b)}" reason="${esc(reason)}"/>`);
  out.push('</robot>', '');
  return { text: out.join('\n'), groups: names, effectors: effectors.map((e) => e.name) };
}

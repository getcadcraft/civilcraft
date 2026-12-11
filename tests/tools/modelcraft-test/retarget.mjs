#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * retarget.mjs — MW.596 lane 1: anim/retarget.js (bone matching by plain name; a bone chain with different rest poses gets the
 * same world motion; root travel scaled by the hip heights; a new action and a clip on the target rig; the limits).
 *   node tools/modelcraft-test/retarget.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, section, APP }) {
  section('retarget (MW.596)');
  const R = await import(path.join(APP, 'anim/retarget.js'));
  const A = await import(path.join(APP, 'render/anim.js'));
  const G = await import(path.join(APP, 'anim/rig.js'));
  const key = (n) => { const k = R.boneKey(n); return k.key + '|' + k.side; };
  ok(key('Hips') === 'hips|' && key('mixamorig:Hips') === 'hips|' && key('pelvis') === 'hips|', 'hips, pelvis, rig prefix');
  ok(key('UpperArm.L') === 'upperarm|l' && key('upperarm_l') === 'upperarm|l' && key('Left Arm') === 'upperarm|l' && key('arm.R') === 'upperarm|r' && key('LeftArm') === 'upperarm|l', 'side tokens and the arm synonym', key('LeftArm'));
  ok(key('Spine1') === 'spine1|' && key('chest') === 'spine1|' && key('spine.001') === 'spine1|' && key('spine_01') === 'spine1|', 'spine1 = chest, numbers', key('spine.001') + ' ' + key('spine_01'));
  ok(key('thigh.R') === 'thigh|r' && key('Thigh_R.001') === 'thigh1|r' && key('LeftUpLeg') === 'thigh|l' && key('Shin_R') === 'calf|r', 'thigh / upleg, shin / calf, side after a name');
  // chains: both go up the Z axis, source straight, target with a leaning rest pose and other names
  const bone = (id, name, parent, head, tail, roll = 0) => ({ id, name, parent, head, tail, roll, deform: true });
  const src = { id: 'r1', name: 'S', def: 'd1', mode: 'lbs', pose: {}, bones: [
    bone('b0', 'Hips', '', [0, 0, 1], [0, 0, 1.2]), bone('b1', 'Spine', 'b0', [0, 0, 1.2], [0, 0, 1.5]), bone('b2', 'LeftArm', 'b1', [0, 0, 1.5], [0.3, 0, 1.5]),
    bone('b3', 'RightArm', 'b1', [0, 0, 1.5], [-0.3, 0, 1.5]), bone('b4', 'Extra', 'b0', [0, 0.1, 1], [0, 0.2, 1])] };
  const dst = { id: 'r2', name: 'T', def: 'd2', mode: 'lbs', pose: {}, bones: [
    bone('x0', 'pelvis', '', [0, 0, 0.5], [0, 0.05, 0.7]), bone('x1', 'spine', 'x0', [0, 0.05, 0.7], [0, 0.15, 0.95]), bone('x2', 'arm.L', 'x1', [0, 0.15, 0.95], [0.18, 0.12, 0.9], 20),
    bone('x3', 'arm.R', 'x1', [0, 0.15, 0.95], [-0.18, 0.15, 0.8]), bone('x4', 'tail', 'x0', [0, -0.1, 0.5], [0, -0.3, 0.5])] };
  const m = R.matchBones(src, dst);
  const pr = Object.fromEntries(m.pairs.map((p) => [p.src, p.dst]));
  ok(pr.b0 === 'x0' && pr.b1 === 'x1' && pr.b2 === 'x2' && pr.b3 === 'x3' && m.pairs.length === 4, 'bones paired by name and side', JSON.stringify(m.pairs));
  ok(m.unmatchedSrc.join() === 'b4' && m.unmatchedDst.join() === 'x4', 'unmatched listed', JSON.stringify(m));
  // a walk: the spine bows, the left arm swings, the hips move
  let a = A.emptyAnim(2, 30);
  a = A.addRig(a, 'd1', 'S'); a = A.addRig(a, 'd2', 'T');
  a.rigs[0] = { ...src, id: 'r1' }; a.rigs[1] = { ...dst, id: 'r2' };
  const put = (t, v, bn, prop, val) => { a = A.setPropKey(a, 'bone:r1/' + bn, prop, t, val, 'linear'); };
  for (const [t, ang] of [[0, 0], [0.5, 30], [1, 0], [1.5, -30], [2, 0]]) { put(t, 0, 'b1', 'rotation', [ang, 0, 0]); put(t, 0, 'b2', 'rotation', [0, ang, ang / 2]); put(t, 0, 'b0', 'location', [0, ang / 30 * 0.1, 0.02 * Math.abs(ang) / 30]); }
  a = A.stashAction(a, 'walk');
  ok(a.actions.length === 1 && R.rigsInAction(a, 'a1').join() === 'r1', 'the walk is an action on the source rig');
  const r = R.retargetAction(a, 'a1', 'r1', 'r2', m.pairs);
  ok(!r.error && r.anim.actions.length === 2 && r.anim.clips.length === 2, 'a new action and its clip', r.error);
  ok(Math.abs(r.ratio - 0.5) < 1e-9, 'hip height ratio 0.5', String(r.ratio));
  const na = r.anim.actions[1];
  ok(na.props.every((p) => p.target.startsWith('bone:r2/')) && na.props.some((p) => p.prop === 'location'), 'tracks are on the target rig; the hips carry location');
  ok(!na.props.some((p) => p.target.endsWith('/x4')), 'unmatched bone gets no track');
  // world motion: pose both rigs at several times, compare the turn of every paired bone in mesh axes
  const qmul = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
  const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
  const poseFrom = (props, rigId, t) => (id) => { const g = (p) => { const tr = props.find((x) => x.target === 'bone:' + rigId + '/' + id && x.prop === p); return tr ? A.valueAt(tr, t) : null; }; return { location: g('location') || [0, 0, 0], rotation: g('rotation') || [0, 0, 0], scale: [1, 1, 1] }; };
  const turn = (rig, props, t, id) => { const P = G.poseMatrices(rig, poseFrom(props, rig.id, t)), rest = G.restMatrices(rig); return { q: qmul(A.decompose(P.world.get(id)).q, conj(A.decompose(rest.get(id)).q)), P }; };
  let worst = 0;
  for (const t of [0, 0.5, 1, 1.5, 2]) for (const [s, d] of m.pairs.map((p) => [p.src, p.dst])) {
    const qs = turn(a.rigs[0], a.actions[0].props, t, s).q, qd = turn(a.rigs[1], na.props, t, d).q;
    const dot = Math.abs(qs[0] * qd[0] + qs[1] * qd[1] + qs[2] * qd[2] + qs[3] * qd[3]);
    worst = Math.max(worst, 1 - dot);
  }
  ok(worst < 1e-6, 'every paired bone turns the same way in the world at the keys (rests differ)', 'worst ' + worst);
  // the hips: the target head moves half as far as the source
  const sh = turn(a.rigs[0], a.actions[0].props, 0.5, 'b0').P.world.get('b0'), dh = turn(a.rigs[1], na.props, 0.5, 'x0').P.world.get('x0');
  const sr = G.restMatrices(a.rigs[0]).get('b0'), dr = G.restMatrices(a.rigs[1]).get('x0');
  const sd = [sh[12] - sr[12], sh[13] - sr[13], sh[14] - sr[14]], dd = [dh[12] - dr[12], dh[13] - dr[13], dh[14] - dr[14]];
  ok(dd.every((v, i) => Math.abs(v - sd[i] * 0.5) < 1e-6), 'root travel scaled by the hip heights', JSON.stringify([sd, dd]));
  // a flipped pair: the user maps the left arm to the right one by hand — still a valid action
  const flip = R.retargetAction(a, 'a1', 'r1', 'r2', [{ src: 'b2', dst: 'x3' }, { src: 'b3', dst: 'x2' }, { src: 'b0', dst: 'x0' }]);
  ok(!flip.error && flip.anim.actions[1].props.some((p) => p.target === 'bone:r2/x3'), 'a hand-fixed pair list works');
  ok(R.retargetAction(a, 'a1', 'r1', 'r2', []).error === 'none', 'no pairs, no action');
  ok(R.retargetAction(a, 'a9', 'r1', 'r2', m.pairs).error === 'rig', 'unknown action');
  const full = JSON.parse(JSON.stringify(a)); while (full.actions.length < A.LIMITS.actions) full.actions.push({ id: 'z' + full.actions.length, name: 'z', objects: [], props: [] });
  ok(R.retargetAction(full, 'a1', 'r1', 'r2', m.pairs).error === 'full', 'the action limit is reported');
  const clean = A.cleanAnim(JSON.parse(JSON.stringify(r.anim)));
  ok(clean && clean.actions.length === 2 && clean.actions[1].props.length === na.props.length, 'the new action survives cleanAnim (the file form)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  (await import(path.join(APP, 'i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  let pass = 0, fail = 0;
  const ok = (c, what, d) => { if (c) pass++; else { fail++; console.log('  FAIL ' + what + (d ? ' — ' + d : '')); } };
  await run({ ok, section: (s) => console.log(s), APP });
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

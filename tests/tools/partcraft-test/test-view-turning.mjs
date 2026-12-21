#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-view-turning.mjs — 0.14 MW.185: how PartCraft's view turns (view-turn.js, DOM-free) and the words under the list
 * of mouse sets (view-turn-ui.js mapWords, with the real English strings).
 *   node tools/partcraft-test/test-view-turning.mjs
 */
import fs from 'node:fs';
const D = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url);
const V = await import(new URL('view-turn.js', D));
const { mapWords } = await import(new URL('view-turn-ui.js', D));
const en = JSON.parse(fs.readFileSync(new URL('lang/en.json', D)));
const t = (k, f = {}) => { if (!(k in en)) throw new Error('no string ' + k); return en[k].replace(/\{(\w+)\}/g, (_, n) => String(f[n])); };

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, m, e = 1e-9) => ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`);
const deg = Math.PI / 180;
const angleOf = (q) => 2 * Math.atan2(Math.hypot(q[0], q[1], q[2]), Math.abs(q[3]));

// ---- the default is today's
const def = V.cleanView(null);
ok(def.turnStyle === 'upright' && def.turnSpeed === 1 && def.panSpeed === 1 && def.zoomSpeed === 1 && def.mouseSet === 'partcraft' && def.touchTwo === 'pan' && def.turnStep === 15, 'defaults');
let m = V.mouseMap(def, null, 'left');
ok(JSON.stringify(m.orbit3d) === '{"left":"orbit","middle":"pan","right":"pan"}' && !Object.keys(m.chords).length && m.middleClick === 'none', 'default map = left turns, middle and right pan');
ok(JSON.stringify(V.mouseMap(def, null, 'middle').orbit3d) === '{"left":"none","middle":"orbit","right":"pan"}', 'the Middle button setting as before');
ok(V.mouseMap(def, { left: 'none', middle: 'orbit', right: 'pan' }, 'left').orbit3d.left === 'none', "the menu style's buttons still win in the PartCraft set");
ok(V.mouseMap({ ...def, mouseSet: 'right' }, { left: 'orbit', middle: 'zoom', right: 'pan' }, 'left').orbit3d.right === 'orbit', 'a chosen set wins over the style');

// ---- sets, chords
const set = (s, extra = {}) => V.mouseMap(V.cleanView({ mouseSet: s, ...extra }), null, 'left');
const L = 1, R = 2, M = 4;
m = set('right'); ok(V.chordAction(m, R) === 'orbit' && V.chordAction(m, M) === 'pan' && V.chordAction(m, L) === 'none', 'right set');
m = set('middle'); ok(V.chordAction(m, M) === 'orbit' && V.chordAction(m, R) === 'pan', 'middle set');
m = set('both');
ok(V.chordAction(m, M | R) === 'orbit' && V.chordAction(m, M | L) === 'pan' && V.chordAction(m, M) !== 'orbit' && V.chordAction(m, R) !== 'orbit' && V.chordAction(m, L) !== 'orbit', 'only middle and right together turn');
ok(V.chordAction(m, 0) === 'none', 'no button');
ok(set('click').middleClick === 'center' && set('click').orbit3d.middle === 'pan', 'click set centres, middle drag pans');
ok(set('own', { ownButtons: { left: 'zoom', middle: 'orbit', right: 'none' } }).orbit3d.left === 'zoom', 'own set');

// ---- the words
ok(mapWords(set('right'), t) === 'Turn: right button. Pan: middle button. Zoom: wheel.', 'words, right: ' + mapWords(set('right'), t));
ok(mapWords(set('both'), t) === 'Turn: middle + right together. Pan: middle button, right button, left + middle together. Zoom: wheel.', 'words, both: ' + mapWords(set('both'), t));
ok(mapWords(set('middle'), t) === 'Turn: middle button. Pan: right button, Shift + middle button. Zoom: wheel.', 'words, middle');
ok(mapWords(set('click'), t).endsWith('Middle click: center that point.'), 'words, click');
ok(mapWords(set('own', { ownButtons: { left: 'none', middle: 'none', right: 'none' } }), t) === 'Turn: no button. Pan: no button. Zoom: wheel.', 'words, nothing');

// ---- cleaning stored values
const bad = V.cleanView({ turnStyle: 'spin', turnSpeed: 99, panSpeed: -1, zoomSpeed: '2', mouseSet: 'x', ownButtons: { left: 'fly', middle: 'zoom' }, touchTwo: 3, turnStep: 17 });
ok(bad.turnStyle === 'upright' && bad.turnSpeed === 4 && bad.panSpeed === 0.25 && bad.zoomSpeed === 1 && bad.mouseSet === 'partcraft', 'bad values');
ok(bad.ownButtons.left === 'orbit' && bad.ownButtons.middle === 'zoom' && bad.ownButtons.right === 'pan' && bad.touchTwo === 'pan' && bad.turnStep === 15, 'bad values 2');
ok(V.cleanView({ turnSpeed: NaN }).turnSpeed === 1 && V.cleanView({ turnStep: 0 }).turnStep === 0, 'NaN, step off');
const kept = V.cleanView({ turnStyle: 'free', turnSpeed: 0.5, mouseSet: 'own', ownButtons: { left: 'pan', middle: 'orbit', right: 'zoom' }, touchTwo: 'turn', turnStep: 45 });
ok(JSON.stringify(V.cleanView(JSON.parse(JSON.stringify(kept)))) === JSON.stringify(kept), 'a round trip through storage');

// ---- free turning
const size = { w: 800, h: 600 };
const mid = V.dragTurn([380, 300], [420, 300], size);
ok(mid[1] > 0 && Math.abs(mid[0]) < 1e-12 && mid[2] === 0, 'across the middle: about the upright screen axis, no roll');
near(mid[1], 2 * Math.PI * 40 / 600, 'the same rate as upright turning');
const down = V.dragTurn([400, 280], [400, 320], size);
ok(down[0] > 0 && Math.abs(down[1]) < 1e-12 && down[2] === 0, 'down the middle: about the level screen axis');
const on = (a, r = 280) => [400 + r * Math.cos(a), 300 - r * Math.sin(a)];
const rim = V.dragTurn(on(0), on(10 * deg), size);
near(rim[2], 10 * deg, 'round the rim rolls with the pointer', 1e-12);
ok(Math.hypot(rim[0], rim[1]) < 1e-12, 'and nothing else');
let q = [0, 0, 0, 1];
for (let i = 0; i < 360; i++) q = V.qMul(V.qFromVector(V.dragTurn(on(i * deg), on((i + 1) * deg), size)), q);
near(angleOf(q), 0, 'a full circle round the rim comes back', 1e-9);
q = [0, 0, 0, 1];
for (let i = 0; i < 90; i++) q = V.qMul(V.qFromVector(V.dragTurn(on(i * deg), on((i + 1) * deg), size)), q);
near(angleOf(q), Math.PI / 2, 'a quarter circle rolls a quarter turn', 1e-9);
// 0.16 MW.1132: over the pole and back: 600 one-pixel drags up the middle of a 600 px view are one full turn; no stop, no NaN straight down
q = [0, 0, 0, 1];
let nan = false, atDown = null;
for (let i = 0; i < 600; i++) {
  q = V.qMul(V.qFromVector(V.dragTurn([400, 300 - i], [400, 299 - i], size)), q);
  if (q.some((x) => !Number.isFinite(x))) nan = true;
  if (i === 149) atDown = V.qRotate(q, [0, 0, 1]);   // a quarter turn: the view direction now lies along the up axis
}
near(angleOf(q), 0, 'a full circle of small drags over the pole comes back to the start', 1e-9);
ok(!nan && atDown && atDown.every(Number.isFinite) && Math.abs(Math.abs(atDown[1]) - 1) < 1e-9, 'looking straight up or down: finite numbers, the turn carries on');
for (const s of [0.5, 2]) {
  const a = V.dragTurn([380, 300], [420, 310], size, 1), b = V.dragTurn([380, 300], [420, 310], size, s);
  ok(a.every((x, i) => Math.abs(b[i] - s * x) < 1e-12), 'speed ' + s + ' scales the turn');
}
near(V.qRotate(V.qFromVector([0, 0, Math.PI / 2]), [1, 0, 0])[1], 1, 'quaternion turns x to y');
q = [0, 0, 0, 1];
const one = V.qFromVector([0.3, -0.2, 0.1]);
for (let i = 0; i < 10000; i++) q = V.qMul(one, q);
near(Math.hypot(...q), 1, 'stays a unit quaternion', 1e-12);

// ---- the step
near(V.snapAngle(22 * deg, 15), 15 * deg, 'snap down');
near(V.snapAngle(23 * deg, 15), 30 * deg, 'snap up');
near(V.snapAngle(-23 * deg, 15), -30 * deg, 'snap negative');
near(V.snapAngle(0.123, 0), 0.123, 'off');
near(angleOf(V.qSnap(V.qFromVector([0, 37 * deg, 0]), 15)), 30 * deg, 'qSnap 37 → 30');
near(angleOf(V.qSnap(V.qFromVector([5 * deg, 0, 0]), 15)), 0, 'qSnap small → nothing');
ok(JSON.stringify(V.qSnap([0, 0, 0, -1], 15)) === '[0,0,0,1]', 'qSnap identity');

// ---- 0.14 MW.467: turn about the selection (off by default; the camera does not move when the point is chosen)
ok(V.cleanView(null).aboutSel === false && V.cleanView({ aboutSel: true }).aboutSel === true && V.cleanView({ aboutSel: 'yes' }).aboutSel === false, 'aboutSel: off by default, only a true/false is taken');
ok(V.cleanView({}, { ...V.VIEW_DEFAULTS, aboutSel: true }).aboutSel === true, 'aboutSel: a missing value comes from the base');
{
  // an orthographic camera looking along +Y from (0,-10,0) at target T = (0,0,0); right = +X, up = +Z; P is the selection's middle
  const P = [5, 2, 1], yaw = 0.7, c = Math.cos(yaw), sn = Math.sin(yaw);
  const rotZ = (v) => [c * v[0] - sn * v[1], sn * v[0] + c * v[1], v[2]];
  const c0 = { pos: [0, -10, 0], right: [1, 0, 0], up: [0, 0, 1] };
  const loc = (cam) => { const d = [P[0] - cam.pos[0], P[1] - cam.pos[1], P[2] - cam.pos[2]]; return [d[0] * cam.right[0] + d[1] * cam.right[1] + d[2] * cam.right[2], d[0] * cam.up[0] + d[1] * cam.up[1] + d[2] * cam.up[2]]; };
  // no turn: nothing to do
  ok(V.holdShift(P, c0, c0).every((x) => x === 0), 'holdShift: no turn, no slide');
  // OrbitControls turns about the target: the camera swings round T by yaw
  const c1 = { pos: rotZ(c0.pos), right: rotZ(c0.right), up: c0.up };
  const d = V.holdShift(P, c0, c1), c2 = { ...c1, pos: c1.pos.map((x, i) => x + d[i]) };
  const a = loc(c0), b = loc(c2);
  near(a[0], b[0], 'holdShift: the point keeps its place across the view', 1e-9); near(a[1], b[1], 'holdShift: and up the view', 1e-9);
  // the same as a rigid turn about P: eye' = P + R (eye - P)
  const want = (() => { const r = rotZ([c0.pos[0] - P[0], c0.pos[1] - P[1], c0.pos[2] - P[2]]); return [P[0] + r[0], P[1] + r[1], P[2] + r[2]]; })();
  // the slide is across the view only, so compare the position across the view (the depth along the view is free in an orthographic camera)
  const across = (p) => [(p[0] - want[0]) * c1.right[0] + (p[1] - want[1]) * c1.right[1] + (p[2] - want[2]) * c1.right[2], (p[2] - want[2])];
  near(across(c2.pos)[0], 0, 'holdShift: the camera lands where a turn about the point puts it (across)', 1e-9); near(across(c2.pos)[1], 0, 'holdShift: (up)', 1e-9);
  // the direction is not changed by the slide
  ok(c2.right.every((x, i) => x === c1.right[i]), 'holdShift: the camera direction is the one the controls gave');
}

console.log(`test-view-turning: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

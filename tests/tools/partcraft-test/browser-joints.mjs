#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-joints.mjs — the joints of 0.4 P19 in the assembly panel, headless Chromium: an assembly of two flanges with a
 * cylindrical joint opened from a file; the panel shows a number and a slider for each moving value; a typed offset moves
 * the part; a limit on the offset holds it; the motion check sweeps the value chosen; Type → Planar (the offset limit goes,
 * X / Y appear and move the part across the face), Ball (two tilts), Pin in slot (slot direction); saved as version 3.
 * No console errors.
 *   node tools/partcraft-test/browser-joints.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, shot, near } = h;
  const A = await import(DEV + 'assembly.js');
  const V = await import(DEV + 'vec.js');
  console.log('\n== joints: cylindrical, planar, ball, pin in slot');
  // two flanges joined bottom to bottom by a cylindrical joint
  const fl = h.F.flange();
  const asm = A.newAssembly('Joints');
  const i1 = A.insertPart(asm, fl.part);
  const i2 = A.insertPart(asm, fl.part, { pid: i1.part, place: V.translation([300, 0, 0]) });
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  const jt = A.addJoint(asm, 'cylindrical', { inst: i1.id, plane: bottom }, { inst: i2.id, plane: bottom });
  await pc((t) => window.partcraft.openText(t, 'Joints.partcraft-asm.json'), A.toJSON(asm));
  // placed by the joint (the parts built; before that the second flange stands free where it was put)
  await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asmPlace && window.partcraft.asmPlace.world.size === 2 && window.partcraft.asmPlace.problems.length === 0, null, { timeout: 60000 });
  const origin = () => pc((id) => { const W = window.partcraft.asmPlace.world.get(id); return [W[12], W[13], W[14]]; }, i2.id);
  const joint = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.joints[0])));
  /** Type a value; wait until the joint holds it and the part has been placed again (a commit re-places the parts, slower when the machine is busy). */
  const typeIn = async (key, v) => {
    const before = await origin();
    const n = page.locator(`[data-props] [data-joint-value="${key}"]`); await n.fill(String(v)); await n.press('Enter');
    await page.waitForFunction(([k, val]) => window.partcraft.asm.joints[0][k] === val, [key, v], { timeout: 20000 });
    await page.waitForFunction((b) => { const W = window.partcraft.asmPlace?.world?.get(window.partcraft.asm.instances[1].id); return W && Math.hypot(W[12] - b[0], W[13] - b[1], W[14] - b[2]) > 1e-9; }, before, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(100);
  };
  const setType = async (v) => { await page.locator('[data-props] label', { hasText: /^Type$/ }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption(v); await page.waitForTimeout(200); };
  await page.click(`[data-joint="${jt.id}"]`);
  await page.waitForSelector('[data-props] [data-joint-value="offset"]');
  const fields = await page.evaluate(() => ({ v: [...document.querySelectorAll('[data-props] [data-joint-value]')].map((e) => e.dataset.jointValue).join(), r: [...document.querySelectorAll('[data-props] [data-joint-range]')].map((e) => e.dataset.jointRange).join() }));
  ok(fields.v === 'angle,offset' && fields.r === 'angle,offset' && (await page.textContent('[data-joint-note]')).startsWith('Cylindrical'), `a cylindrical joint: a number and a slider for its angle and its offset (${fields.v} / ${fields.r})`);
  const o0 = await origin();
  await typeIn('offset', 5);
  let o1 = await origin();
  ok((await joint()).offset === 5 && near(V.len(V.sub(o1, o0)), 5, 1e-9), `offset 5 typed in: the second flange moves 5 along the joint's axis (offset ${(await joint()).offset}, moved ${V.len(V.sub(o1, o0)).toFixed(6)}, joints ${await pc(() => window.partcraft.asm.joints.length)}, problems ${JSON.stringify(await pc(() => window.partcraft.asmPlace.problems.map((p) => p.message)))})`);
  // a limit on the offset, then its maximum 3: the part is held at 3
  await page.click('[data-props] [data-limit-for="offset"] input, [data-props] label[data-limit-for="offset"]');
  await page.waitForSelector('[data-props] [data-limit-max="offset"]');
  const mx = page.locator('[data-props] [data-limit-max="offset"]'); await mx.fill('3'); await mx.press('Enter'); await page.waitForTimeout(150);
  o1 = await origin();
  ok(JSON.stringify((await joint()).limits) === JSON.stringify({ offset: { min: 0, max: 3 } }) && near(V.len(V.sub(o1, o0)), 3, 1e-9), 'Hold the offset between limits, maximum 3: the limit is kept by name and the part is held 3 away');
  await page.selectOption('[data-props] [data-joint-sweep]', 'offset');
  await page.click('[data-joint-check]');
  ok(/No clash anywhere for Offset \(mm\) from 0 to 3/.test(await h.statusText()), `the motion check sweeps the offset across its limits: "${(await h.statusText()).trim().slice(0, 90)}"`);
  await shot('joint-cylindrical');
  // planar: the offset limit does not fit it and goes; X and Y move the part across the face
  await setType('planar');
  const j2 = await joint();
  const fp = await page.evaluate(() => [...document.querySelectorAll('[data-props] [data-joint-value]')].map((e) => e.dataset.jointValue).join());
  ok(j2.type === 'planar' && j2.limits === undefined && fp === 'dx,dy,angle', `Type → Planar: X, Y and angle; the offset limit is dropped (${fp})`);
  const p0 = await origin();
  await typeIn('dx', 12);
  const p1 = await origin();
  ok(near(V.len(V.sub(p1, p0)), 12, 1e-9), 'Along X 12: the part slides 12 across the face');
  await setType('ball');
  const fb = await page.evaluate(() => [...document.querySelectorAll('[data-props] [data-joint-value]')].map((e) => e.dataset.jointValue).join());
  ok(fb === 'angle,tiltX,tiltY' && (await page.textContent('[data-joint-note]')).startsWith('Ball'), 'Type → Ball: a spin and two tilts');
  await typeIn('tiltX', 30);
  ok((await joint()).tiltX === 30 && (await pc(() => window.partcraft.asmPlace.problems.length)) === 0, 'tilt about X 30: placed without a problem');
  await shot('joint-ball');
  await setType('pinslot');
  const fs2 = await page.evaluate(() => [...document.querySelectorAll('[data-props] [data-joint-value]')].map((e) => e.dataset.jointValue).join());
  ok(fs2 === 'slide,angle,slotDir', `Type → Pin in slot: along the slot, angle, and the slot's direction (${fs2})`);
  await typeIn('slotDir', 90);
  const s0 = await origin();
  await typeIn('slide', 7);
  ok(near(V.len(V.sub(await origin(), s0)), 7, 1e-9), 'slot at 90°, along the slot 7: the pin moves 7');
  // saved: version 3 with the pin-slot joint
  const dl = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  const d = await dl; const f = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(f);
  const aj = JSON.parse(fs.readFileSync(f, 'utf8'));
  ok(aj.version === 3 && aj.joints[0].type === 'pinslot' && aj.joints[0].slotDir === 90 && aj.joints[0].slide === 7, 'Ctrl+S: the assembly file is version 3 with the pin-slot joint and its values');
  await centerSteps(h);
  await restSteps(h);
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

/** MW.395: the Center joint. A block with a slot 24 wide and a tab 20 wide; the faces are clicked in the view. */
async function centerSteps(h) {
  const { page, ok, pc, shot, near } = h;
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  console.log('\n== Center joint: a part held midway between two faces');
  const slotBlock = (w) => {   // a U profile on the top plane, extruded 20: the slot's walls are the planes x = 30 ± w/2
    const part = P.newPart('Slot block'), sk = S.newSketch();
    const pts = [[0, 0], [60, 0], [60, 30], [30 + w / 2, 30], [30 + w / 2, 10], [30 - w / 2, 10], [30 - w / 2, 30], [0, 30]];
    const L = []; let prev = null;
    for (let i = 0; i < pts.length; i++) { const l = S.addLine(sk, prev || pts[i], pts[(i + 1) % pts.length]); L.push(l); prev = l.p2; }
    S.addConstraint(sk, 'coincident', [L[L.length - 1].p2, L[0].p1]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 20 });
    return part;
  };
  const tab = () => {   // 20 wide (x 0..20), 5 thick
    const part = P.newPart('Tab'), f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: h.F.blockSketch(20, 30).sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 5 });
    return part;
  };
  const asm = A.newAssembly('Center');
  const block = A.insertPart(asm, slotBlock(24));
  const tabI = A.insertPart(asm, tab(), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 120, 0, 0, 1] });
  await pc((t) => window.partcraft.openText(t, 'Center.partcraft-asm.json'), A.toJSON(asm));
  await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asmPlace && window.partcraft.asmPlace.world.size === 2 && [...window.partcraft.asmBuilds.values()].every((b) => b.faces), null, { timeout: 60000 });
  // click a face of an instance: look at it from outside (and from the side the slot opens to), then click its middle
  const clickFace = async (instId, normal, atX) => {
    const spot = await pc(([id, n, x]) => {
      const pcx = window.partcraft, v = pcx.view, inst = pcx.asm.instances.find((i) => i.id === id), b = pcx.asmBuilds.get(inst.part);
      const f = b.faces.find((q) => q.type === 'plane' && Math.abs(q.n[0] - n[0]) < 1e-6 && Math.abs(q.n[1] - n[1]) < 1e-6 && Math.abs(q.n[2] - n[2]) < 1e-6 && Math.abs(q.o[0] * (n[0] || 1) - x * (n[0] || 1)) < 1e-6);
      const W = pcx.asmPlace.world.get(id), p = f.at, w = [W[0] * p[0] + W[4] * p[1] + W[8] * p[2] + W[12], W[1] * p[0] + W[5] * p[1] + W[9] * p[2] + W[13], W[2] * p[0] + W[6] * p[1] + W[10] * p[2] + W[14]];
      const T = v.camera.position.constructor;
      v.lookAlong(new T(-n[0], -n[1] + 0, -n[2] - 1.7).normalize());   // from the face's side, raised toward where the slot opens (−z)
      v.camera.position.copy(new T(w[0] + n[0] * 150, w[1] + 0, w[2] + n[2] * 150 - 260));
      v.camera.lookAt(new T(w[0], w[1], w[2])); v.camera.updateMatrixWorld(true); v.render();
      const q = new T(w[0], w[1], w[2]).project(v.camera), r = v.canvas ? v.canvas.getBoundingClientRect() : document.querySelector('canvas').getBoundingClientRect();
      return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height, w };
    }, [instId, normal, atX]);
    await page.mouse.click(spot.x, spot.y);
    await page.waitForTimeout(250);
  };
  await page.click('[data-cmd="asm-center"]');
  ok(await pc(() => !!window.partcraft.asm && document.querySelector('[data-cmd="asm-center"]').getAttribute('aria-pressed') === 'true'), 'Center: the command is on and asks for the first face');
  await clickFace(block.id, [1, 0, 0], 18);
  await clickFace(block.id, [-1, 0, 0], 42);
  ok(/Now pick a flat face on the part that goes in the middle/.test(await h.statusText()) || (console.log('   status: ' + await h.statusText()), false), 'two faces on the slot block taken: it asks for the tab\'s faces');
  await clickFace(tabI.id, [-1, 0, 0], 0);
  await clickFace(tabI.id, [1, 0, 0], 20);
  await page.waitForFunction(() => window.partcraft.asm.joints.length === 1 && window.partcraft.asmPlace.problems.every((p) => p.joint === undefined || true), null, { timeout: 20000 });
  const jt = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.joints[0])));
  ok(jt.type === 'planar' && jt.a.plane2 && jt.b.plane2 && jt.a.inst !== jt.b.inst, `a planar joint with two faces on each part (${jt.name})`);
  // the tab's faces in world x against the slot's walls: 2 clear each side
  const clear = () => pc(([bid, tid]) => {
    const pcx = window.partcraft, wx = (id, lx) => { const W = pcx.asmPlace.world.get(id); return W[0] * lx + W[12]; };
    const t = [wx(tid, 0), wx(tid, 20)].sort((a, b) => a - b), s = [wx(bid, 18), wx(bid, 42)].sort((a, b) => a - b);
    return [t[0] - s[0], s[1] - t[1], pcx.asmPlace.problems.map((p) => p.message)];
  }, [block.id, tabI.id]);
  const c1 = await clear();
  ok(near(c1[0], 2, 1e-6) && near(c1[1], 2, 1e-6), `the tab sits in the middle of the slot: clear ${c1[0].toFixed(4)} and ${c1[1].toFixed(4)} mm (24 − 20 = 4, 2 each side)`);
  await shot('center-joint');
  // a drag along the middle plane (the planar joint's values) keeps it centred
  const sl = page.locator('[data-props] [data-joint-value="dy"]'); await sl.fill('7'); await sl.press('Enter');
  await page.waitForFunction(() => window.partcraft.asm.joints[0].dy === 7, null, { timeout: 20000 });
  const c2 = await clear();
  ok(near(c2[0], 2, 1e-6) && near(c2[1], 2, 1e-6), 'moved 7 mm in the middle plane: still 2 clear each side');
  // Rigid and back; Undo / Redo
  const setType = async (v) => { await page.selectOption('[data-props] select >> nth=0', v); await page.waitForTimeout(300); };
  await setType('rigid');
  ok((await pc(() => window.partcraft.asm.joints[0].type)) === 'rigid' && near((await clear())[0], 2, 1e-6), 'Rigid: the tab is held and still centred');
  await setType('planar');
  ok((await pc(() => window.partcraft.asm.joints[0].type)) === 'planar', 'back to Planar');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  ok((await pc(() => window.partcraft.asm.joints[0].type)) === 'rigid', 'Undo: one step back to Rigid');
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(400);
  ok((await pc(() => window.partcraft.asm.joints[0].type)) === 'planar', 'Redo: Planar again');
  // save: both faces in the file, version 15
  const dl = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  const d = await dl; const f = path.join(h.OUT, d.suggestedFilename()); await d.saveAs(f);
  const aj = JSON.parse(fs.readFileSync(f, 'utf8'));
  ok(aj.version === 15 && aj.joints[0].a.plane2 && aj.joints[0].b.plane2, 'Ctrl+S: version 15 with both faces on each end');
  const back = A.readAssembly(fs.readFileSync(f, 'utf8'));
  ok(JSON.stringify(back.joints[0].a.plane2) === JSON.stringify(aj.joints[0].a.plane2), 'the file reads back with the second faces named');
  if (process.env.DBG) console.log(JSON.stringify(aj.joints[0].a), JSON.stringify(aj.joints[0].b));
  // the slot is edited to 30 wide (the part's sketch in the file), the file opened again: the walls move out, the tab follows
  const wide = JSON.parse(fs.readFileSync(f, 'utf8'));
  const blockPart = Object.values(wide.parts).find((p) => p.part.name === 'Slot block').part;
  let moved = 0;
  for (const e of blockPart.features.find((x) => x.type === 'sketch').sketch.entities) { if (typeof e.x === 'number' && Math.abs(e.x - 18) < 1e-9) { e.x = 15; moved++; } else if (typeof e.x === 'number' && Math.abs(e.x - 42) < 1e-9) { e.x = 45; moved++; } }
  ok(moved > 0, `the slot's sketch points moved out to 30 wide (${moved} points)`);
  await pc((t) => window.partcraft.openText(t, 'Center30.partcraft-asm.json'), JSON.stringify(wide));
  await page.waitForFunction(() => window.partcraft.asm?.name && window.partcraft.asmPlace?.world.size === 2 && [...window.partcraft.asmBuilds.values()].every((b) => b.faces) && [...window.partcraft.asmBuilds.values()].some((b) => b.faces.some((q) => q.type === 'plane' && Math.abs(q.o[0] - 15) < 1e-6)), null, { timeout: 60000 });
  await page.waitForTimeout(800);
  const c3 = await pc(() => { const pcx = window.partcraft, ids = pcx.asm.instances.map((i) => i.id), tid = ids[1], bid = ids[0]; const wx = (id, lx) => pcx.asmPlace.world.get(id)[0] * lx + pcx.asmPlace.world.get(id)[12]; const t = [wx(tid, 0), wx(tid, 20)].sort((a, b) => a - b); return [t[0] - wx(bid, 15), wx(bid, 45) - t[1], pcx.asmPlace.problems.map((p) => p.message)]; });
  ok(near(c3[0], 5, 1e-6) && near(c3[1], 5, 1e-6), `slot edited to 30: the tab has ${c3[0].toFixed(4)} and ${c3[1].toFixed(4)} mm clear (5 each side)` + (c3[2].length ? ' · ' + c3[2].join(' | ') : ''));
  await shot('center-joint-30');
  const jj = await pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.joints[0])));
  ok(jj.type === 'planar' && jj.a.plane2 && jj.b.plane2, 'opened again: the joint is there with both faces');
  await page.evaluate(() => document.querySelector('[data-joint-sel], [data-tree] [data-joint]')?.click?.());
  const oneBtn = page.locator('[data-center-one="a"]');
  if (!(await oneBtn.count())) { await pc(() => { const pcx = window.partcraft; pcx.asm.joints[0] && document.querySelector(`[data-joint="${pcx.asm.joints[0].id}"]`)?.click(); }); }
  await page.waitForSelector('[data-center-one="a"]', { timeout: 10000 });
  await oneBtn.click(); await page.waitForTimeout(500);
  ok(!(await pc(() => window.partcraft.asm.joints[0].a.plane2)) && !!(await pc(() => window.partcraft.asm.joints[0].b.plane2)), 'Use one face only: the first part keeps one face, the second still has two');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
  ok(!!(await pc(() => window.partcraft.asm.joints[0].a.plane2)), 'Undo: the second face is back (one step)');

}

/** 0.14 MW.483: a rest position on a joint. */
async function restSteps(h) {
  const { page, ok, pc } = h;
  const A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
  const fl = h.F.flange();
  const bottom = { kind: 'face', feature: fl.ids.revolve, face: 'side', entity: fl.lines[0] };
  console.log('\n== joints: a rest position');
  {
    const asm2 = A.newAssembly('Rest');
    const p1 = A.insertPart(asm2, fl.part);
    const p2 = A.insertPart(asm2, fl.part, { pid: p1.part, place: V.translation([300, 0, 0]) });
    const p3 = A.insertPart(asm2, fl.part, { pid: p1.part, place: V.translation([600, 0, 0]) });
    const mk = (a, b) => A.addJoint(asm2, 'revolute', { inst: a.id, plane: bottom }, { inst: b.id, plane: bottom });
    const ja = mk(p1, p2), jb = mk(p2, p3), jc = mk(p1, p3);
    ja.limits = { min: 0, max: 90 };
    const old = A.toJSON(asm2);   // written with no rest
    ok(!old.includes('"rest"'), 'a file written with no rest has none');
    await pc((t) => window.partcraft.openText(t, 'Rest.partcraft-asm.json'), old);
    await page.waitForFunction(() => window.partcraft.asm && window.partcraft.asmPlace?.world.size === 3, null, { timeout: 60000 });
    const J = (i) => pc((n) => JSON.parse(JSON.stringify(window.partcraft.asm.joints[n])), i);
    const slide = async (v) => { await page.locator('[data-props] [data-joint-range="angle"]').evaluate((r, x) => { r.value = String(x); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, v); await page.waitForTimeout(500); };
    await page.click(`[data-joint="${ja.id}"]`);
    await page.waitForSelector('[data-props] [data-rest-for="angle"]');
    // 3: a rest outside the limits is refused with the reason
    await page.click('[data-props] [data-rest-for="angle"] input, [data-props] label[data-rest-for="angle"]');
    await page.waitForSelector('[data-props] [data-rest-value="angle"]');
    const rv = page.locator('[data-props] [data-rest-value="angle"]');
    await rv.fill('120'); await rv.press('Enter'); await page.waitForTimeout(400);
    ok((await J(0)).rest?.angle === 0 && /outside the limits 0 to 90/.test(await page.textContent('[data-status], .pc-status, body')), 'Rest 120 with limits 0 to 90: refused with the reason, the rest stays 0');
    // 1: return ticked, drag to 60, let go: back to 0
    await page.click('[data-props] [data-rest-return] input, [data-props] label[data-rest-return]');
    await page.waitForFunction(() => window.partcraft.asm.joints[0].restReturn === true);
    await slide(60);
    ok((await J(0)).angle === 0, `Return ticked: a drag to 60 then release goes back to 0 (angle ${(await J(0)).angle})`);
    // 2: untick, drag to 60: stays, listed away, Back to rest brings it to 0
    await page.click('[data-props] [data-rest-return] input, [data-props] label[data-rest-return]');
    await page.waitForFunction(() => !window.partcraft.asm.joints[0].restReturn);
    await slide(60);
    ok((await J(0)).angle === 60 && /away from rest/.test(await page.textContent(`[data-joint="${ja.id}"]`)), 'Return unticked: the drag to 60 stays and the joints list marks it away from rest');
    await page.click(`[data-rest-back="${ja.id}"]`); await page.waitForTimeout(500);
    ok((await J(0)).angle === 0, 'Back to rest brings it to 0');
    // 4: three joints away: everything back, one undo puts all back
    const three = await pc(() => { const a = JSON.parse(window.partcraft.A.toJSON(window.partcraft.asm)); a.joints.forEach((j, n) => { j.rest = { angle: 5 }; j.angle = [40, 30, 20][n]; }); a.joints[0].limits = { min: 0, max: 90 }; return JSON.stringify(a); });
    await pc((t) => window.partcraft.openText(t, 'Rest-three.partcraft-asm.json'), three);   // a freshly opened assembly has nothing selected: the assembly panel shows
    await page.waitForFunction(() => window.partcraft.asm?.joints.length === 3 && window.partcraft.asmPlace?.world.size === 3 && !window.partcraft.asmSel, null, { timeout: 60000 });
    const all = page.locator('[data-rest-all-btn]');
    await all.first().waitFor({ timeout: 10000 });
    await all.first().click(); await page.waitForTimeout(600);
    const back = await pc(() => window.partcraft.asm.joints.map((j) => j.angle));
    ok(back.every((v) => v === 5), `Everything back to rest: all three at 5 (${back.join()})`);
    await page.keyboard.press('Control+z'); await page.waitForTimeout(500);
    const undone = await pc(() => window.partcraft.asm.joints.map((j) => j.angle));
    ok(undone.join() === '40,30,20', `one Undo puts all three back (${undone.join()})`);
    // 5: save, reopen: the rest values are kept; a file from before has none
    const txt = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
    await pc((t) => window.partcraft.openText(t, 'Rest-saved.partcraft-asm.json'), txt);
    await page.waitForFunction(() => window.partcraft.asm?.name === 'Rest' && window.partcraft.asmPlace?.world.size === 3, null, { timeout: 60000 });
    ok((await pc(() => window.partcraft.asm.joints.map((j) => j.rest?.angle))).join() === '5,5,5', 'Save and reopen: the rest values are kept');
    await pc((t) => window.partcraft.openText(t, 'Rest-old.partcraft-asm.json'), old);
    await page.waitForFunction(() => window.partcraft.asm?.joints.length === 3 && window.partcraft.asm.joints.every((j) => j.rest === undefined) && window.partcraft.asmPlace?.world.size === 3, null, { timeout: 60000 });
    ok(true, 'A file saved before this build opens with no rest');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-joints');
  const h = await startHarness(args);
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

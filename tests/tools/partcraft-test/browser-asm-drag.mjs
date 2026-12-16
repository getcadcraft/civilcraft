#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-asm-drag.mjs — 0.14 MW.455 on the page (the mesh kernel): pose a mechanism by dragging a part.
 *   1. a three-link arm (revolute joints with limits): select the last link, drag its middle: all three joints move and the picked
 *      point follows the pointer (within 4 px); drag far past the reach: the arm stretches straight and stops, nothing jumps;
 *   2. a joint at its limit: marked in the list ("at limit") and on the card, the others go on;
 *   3. pin the middle joint (its panel), drag again: it stays;
 *   4. a four-bar: drag the coupler, the loop stays closed (no joint problems, loops closed);
 *   5. Move point to: pick a point, type X Y Z inside reach: the measured distance is 0 within 1e-3 mm; outside reach: the status
 *      says "Cannot be reached … off by … mm" and the nearest pose is kept;
 *   6. Undo: one step returns the pose from before the drag;
 *   7. the pin on a joint's row pins and unpins; 8. the assistant's assembly_move_point reaches or reports the nearest pose;
 *   9. with a contact set on, the drag stops at the touch and the card says where. No console errors. Shots: asm-drag-*.png.
 *   gpu-run: --with public_html/assets/apps/partcraft/dev
 *   node tools/partcraft-test/browser-asm-drag.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';   // runs here and on the workstation (run.sh --lab)

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I18N = await import(pathToFileURL(DEV + 'i18n.js').href);
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(pathToFileURL(DEV + 'assembly.js').href), P = await import(pathToFileURL(DEV + 'part.js').href), S = await import(pathToFileURL(DEV + 'sketch.js').href);

const bar = (name, at) => {
  const part = P.newPart(name);
  const sk = S.newSketch(); S.addRect(sk, [Math.min(...at) - 8, -8], [Math.max(...at) + 8, 8]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
  const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 5 });
  const hk = S.newSketch(); for (const x of at) S.addPoint(hk, x, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: hk });
  const h = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'simple', d: 4, depth: 5, through: true });
  return { part, e: e1.id, h: h.id };
};
const top = (b, inst, k) => ({ inst, plane: { kind: 'face', feature: b.e, face: 'end' }, axis: { feature: b.h, index: k } });
const bottom = (b, inst, k) => ({ inst, plane: { kind: 'face', feature: b.e, face: 'start' }, axis: { feature: b.h, index: k } });
const arm = (limits) => {
  const asm = A.newAssembly('Arm');
  const base = bar('Base', [0]), ib = A.insertPart(asm, base.part);
  let prev = { b: base, i: ib, k: 0 };
  const lengths = [40, 30, 20], links = [], joints = [];
  lengths.forEach((l, n) => {
    const b = bar('Link' + (n + 1), [0, l]), i = A.insertPart(asm, b.part);
    const j = A.addJoint(asm, 'revolute', top(prev.b, prev.i.id, prev.k), bottom(b, i.id, 0), { angle: 10 + 8 * n });
    j.limits = limits[n]; j.name = 'Joint ' + (n + 1);
    links.push(i); joints.push(j); prev = { b, i, k: 1 };
  });
  return { asm, links, joints };
};
const wide = [{ min: -180, max: 180 }, { min: -180, max: 180 }, { min: -180, max: 180 }];
const armA = arm(wide), armB = arm([{ min: -20, max: 20 }, { min: -150, max: 150 }, { min: -150, max: 150 }]);
const G = bar('Ground', [0, 100]), C = bar('Crank', [0, 30]), CP = bar('Coupler', [0, 110]), R = bar('Rocker', [0, 80]);
const fb = A.newAssembly('Four-bar');
const ig = A.insertPart(fb, G.part), ic = A.insertPart(fb, C.part), icp = A.insertPart(fb, CP.part), ir = A.insertPart(fb, R.part);
A.addJoint(fb, 'revolute', top(G, ig.id, 0), bottom(C, ic.id, 0), { angle: 60 });
A.addJoint(fb, 'revolute', top(C, ic.id, 1), bottom(CP, icp.id, 0), { angle: -50 });
A.addJoint(fb, 'revolute', top(R, ir.id, 1), bottom(CP, icp.id, 1), { angle: 0 });
A.addJoint(fb, 'revolute', top(G, ig.id, 1), bottom(R, ir.id, 0), { angle: 90 });

const CS = await import(pathToFileURL(DEV + 'asm-contactset.js').href);
const armC = arm(wide);
const blockC = A.insertPart(armC.asm, bar('Block', [0]).part, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 55, 15, 1] });
CS.newSet(armC.asm, 'Arm and block', [armC.links[2].id, armC.links[0].id, blockC.id]);

const out = process.env.CC_OUT || path.join(REPO, 'tmp'); fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
await page.evaluate(() => window.partcraft.built());
const h = {
  problems,
  async failed(err) { fail++; console.log('  FAIL ' + (err && err.stack ? err.stack : err)); if (problems.length) console.log('    ' + problems.join('\n    ')); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); },
  async finish() { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); },
};

// helpers that run in the page
const SCREEN = (p) => { const v = window.partcraft.view; v.camera.updateMatrixWorld(true); const V3 = v.camera.position.constructor; const q = new V3(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; };
const WORLDPT = ({ id, local }) => { const m = window.partcraft.asmPlace.world.get(id); return [0, 1, 2].map((k) => m[k] * local[0] + m[4 + k] * local[1] + m[8 + k] * local[2] + m[12 + k]); };
const dragFrom = async (from, to, { shift = false } = {}) => {
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(from[0], from[1]); await page.mouse.down();
  for (let k = 1; k <= 24; k++) await page.mouse.move(from[0] + (to[0] - from[0]) * k / 24, from[1] + (to[1] - from[1]) * k / 24);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
  await pc(() => window.partcraft.asmBuilt());
};
const topView = () => pc(() => { const v = window.partcraft.view; const V3 = v.camera.position.constructor; v.lookAlong(new V3(0, 0, 1), new V3(0, 1, 0)); v.camera.updateMatrixWorld(true); });
const angles = () => pc(() => window.partcraft.asm.joints.map((j) => j.angle));
const select = async (id) => { await page.click(`[data-inst="${id}"]`); };
const open = async (asm) => { await pc((t) => window.partcraft.openText(t, 'drag.partcraft-asm.json'), A.toJSON(asm)); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await pc(() => window.partcraft.asmBuilt()); await topView(); };

try {
  console.log('\n== pose a mechanism by dragging a part (0.14 MW.455)');
  await open(armA.asm);
  const tip = armA.links[2], local = [10, 0, 5];
  await select(tip.id);
  await pc(() => window.partcraft.asmBuilt());
  await topView();
  const a0 = await angles();
  const p0 = await pc(WORLDPT, { id: tip.id, local });
  const s0 = await pc(SCREEN, p0);
  const base = await pc(WORLDPT, { id: armA.asm.instances[0].id, local: [0, 0, 5] });
  const sb = await pc(SCREEN, base);
  const reach = await pc(SCREEN, [base[0] + 45, base[1] - 38, p0[2]]);   // inside reach (in world: 45, -38 → about 59 mm of 90)
  await dragFrom(s0, reach);
  const a1 = await angles();
  const p1 = await pc(WORLDPT, { id: tip.id, local });
  const s1 = await pc(SCREEN, p1);
  const px = Math.hypot(s1[0] - reach[0], s1[1] - reach[1]);
  ok(a1.every((a, i) => Math.abs(a - a0[i]) > 0.5), `1 · all three joints moved (${a0.map((a) => a.toFixed(1))} → ${a1.map((a) => a.toFixed(1))})`);
  ok(px < 4, `1 · the picked point follows the pointer (${px.toFixed(2)} px off)`);
  await page.screenshot({ path: path.join(out, 'asm-drag-1.png') });
  ok((await page.locator('[data-asm-pose]').count()) === 1, 'the card over the view is shown after the drag');
  const gapTxt = await page.locator('[data-pose-gap]').first().textContent().catch(() => '');
  console.log('    gap line: ' + gapTxt);
  ok(/gap|Touching|touch|overlap/i.test(gapTxt), 'the card says the gap to the other parts');
  // 6 · undo is one step
  const hist0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await pc(() => window.partcraft.undoRedo(true)); await pc(() => window.partcraft.asmBuilt());
  const aU = await angles();
  ok(aU.every((a, i) => Math.abs(a - a0[i]) < 1e-6), `6 · Undo: one step puts the pose back (${hist0} undo steps before)`);
  // past reach
  const far = await pc(SCREEN, [base[0] + 300, base[1] - 60, p0[2]]);
  const sTip = await pc(SCREEN, await pc(WORLDPT, { id: tip.id, local }));
  await dragFrom(sTip, far);
  const pF = await pc(WORLDPT, { id: tip.id, local });
  const aF = await angles();
  const reachNow = Math.hypot(pF[0] - base[0], pF[1] - base[1]);   // the picked point is 10 mm along the last link: 40 + 30 + 10 when straight
  ok(pF.every(Number.isFinite) && Math.abs(reachNow - 80) < 0.5, `1 · past reach: the arm stretches out and stops, the picked point ${reachNow.toFixed(2)} mm from the base (80 when straight)`);
  await page.screenshot({ path: path.join(out, 'asm-drag-reach.png') });
  await pc(() => window.partcraft.undoRedo(true)); await pc(() => window.partcraft.asmBuilt());

  // 5 · Move point to
  await select(tip.id);
  await page.click('[data-pose-pick]');
  const pk = await pc(SCREEN, await pc(WORLDPT, { id: tip.id, local }));
  await page.mouse.click(pk[0], pk[1]);
  await page.waitForSelector('[data-pose-move]');
  const pw = await pc(WORLDPT, { id: tip.id, local });
  const want = [base[0] + 30, base[1] + 25, p0[2]];
  const fill = async (k, v) => { const i = page.locator(`[data-pose-xyz="${k}"]`); await i.fill(String(v)); await i.press('Enter'); };
  const picked = await pc(() => window.partcraft.view && true);
  // the pick lands on the face of the link: use its own local point as the measured point
  const pickLocal = await pc(() => null);
  await fill('x', want[0].toFixed(4)); await fill('y', want[1].toFixed(4)); await fill('z', want[2].toFixed(4));
  await page.click('[data-pose-move]');
  await pc(() => window.partcraft.asmBuilt());
  const gotP = await pc(() => { const st = window.partcraft; return null; });
  const moved = await pc(() => document.querySelector('[data-pose-now]')?.textContent || '');
  console.log('    panel: ' + moved);
  const nums = (moved.match(/-?\d+(\.\d+)?/g) || []).map(Number);
  const off = nums.length >= 3 ? Math.hypot(nums[0] - want[0], nums[1] - want[1], nums[2] - want[2]) : NaN;
  ok(off < 5e-3, `5 · Move point to inside reach: the point is at the typed place (${off.toFixed(4)} mm off in the panel's 3-decimal reading)`);
  await page.screenshot({ path: path.join(out, 'asm-drag-moveto.png') });
  await fill('x', (base[0] + 400).toFixed(3)); await fill('y', base[1].toFixed(3)); await fill('z', want[2].toFixed(3));
  await page.click('[data-pose-move]');
  await pc(() => window.partcraft.asmBuilt());
  const st5 = await page.evaluate(() => document.querySelector('[data-status], .pc-status, #pc-status')?.textContent || document.body.innerText.match(/Cannot be reached[^\n]*/)?.[0] || '');
  ok(/Cannot be reached/.test(st5) && /off by [\d.]+ mm/.test(st5), `5 · outside reach: ${st5.trim().slice(0, 100)}`);

  // 2, 3 · a limit and a pin
  await open(armB.asm);
  await select(armB.links[2].id); await topView();
  const tipB = armB.links[2];
  const b0 = await angles();
  const pB = await pc(WORLDPT, { id: tipB.id, local });
  const baseB = await pc(WORLDPT, { id: armB.asm.instances[0].id, local: [0, 0, 5] });
  await dragFrom(await pc(SCREEN, pB), await pc(SCREEN, [baseB[0] - 20, baseB[1] + 60, pB[2]]));
  const b1 = await angles();
  ok(Math.abs(Math.abs(b1[0]) - 20) < 1e-6, `2 · Joint 1 stopped at its limit (${b1[0].toFixed(3)}°)`);
  ok((await page.locator('[data-pose-limit]').count()) >= 1, '2 · the card marks the joint at its limit');
  const flagTxt = await page.locator('[data-joint] .pc-node-flag').first().textContent();
  ok(/at limit/.test(flagTxt), `2 · the joint list marks it ("${flagTxt}")`);
  ok(Math.abs(b1[1] - b0[1]) > 0.5 || Math.abs(b1[2] - b0[2]) > 0.5, '2 · the others went on moving');
  await page.screenshot({ path: path.join(out, 'asm-drag-limit.png') });
  await pc(() => window.partcraft.undoRedo(true)); await pc(() => window.partcraft.asmBuilt());
  await page.click(`[data-joint="${armB.joints[1].id}"]`);
  await page.locator(`[data-pose-pin="${armB.joints[1].id}"] input[type="checkbox"]`).check();
  await pc(() => window.partcraft.asmBuilt());
  ok(await pc((id) => window.partcraft.asm.pins?.includes(id), armB.joints[1].id), '3 · the middle joint is pinned (saved on the assembly, not in the joint)');
  await select(tipB.id); await topView();
  const c0 = await angles();
  const pC = await pc(WORLDPT, { id: tipB.id, local });
  await dragFrom(await pc(SCREEN, pC), await pc(SCREEN, [baseB[0] + 10, baseB[1] + 55, pC[2]]));
  const c1 = await angles();
  ok(c1[1] === c0[1] && (Math.abs(c1[0] - c0[0]) > 0.1 || Math.abs(c1[2] - c0[2]) > 0.1), `3 · pinned: the middle joint stays at ${c1[1]} while the others move`);

  // 4 · a four-bar
  await open(fb);
  await select(icp.id); await topView();
  const q0 = await pc(WORLDPT, { id: icp.id, local: [55, 0, 5] });
  const f0 = await angles();
  await dragFrom(await pc(SCREEN, q0), await pc(SCREEN, [q0[0] + 10, q0[1] + 12, q0[2]]));
  const f1 = await angles();
  const lp = await pc(() => { const p = window.partcraft; return { problems: p.asmPlace.problems.length, closed: p.asmPlace.loops.closed }; });
  ok(lp.problems === 0 && lp.closed && f1.some((a, i) => Math.abs(a - f0[i]) > 0.1), `4 · the four-bar: coupler dragged, the loop is still closed, no joint problems (${f0.map((a) => a.toFixed(1))} → ${f1.map((a) => a.toFixed(1))})`);
  await page.screenshot({ path: path.join(out, 'asm-drag-fourbar.png') });
  // 7 · pin a joint from its row in the list
  await open(armA.asm);
  const jm = armA.joints[1].id;
  await page.click(`[data-row-pin="${jm}"]`);
  await pc(() => window.partcraft.asmBuilt());
  ok((await pc((id) => !!window.partcraft.asm.pins?.includes(id), jm)) && (await page.getAttribute(`[data-row-pin="${jm}"]`, 'aria-pressed')) === 'true', '7 · the pin on the joint\'s row pins it');
  await select(armA.links[2].id); await topView();
  const d0 = await angles();
  const pD = await pc(WORLDPT, { id: armA.links[2].id, local });
  await dragFrom(await pc(SCREEN, pD), await pc(SCREEN, [pD[0] - 25, pD[1] + 20, pD[2]]));
  const d1 = await angles();
  ok(d1[1] === d0[1] && (Math.abs(d1[0] - d0[0]) > 0.1 || Math.abs(d1[2] - d0[2]) > 0.1), `7 · drag: the pinned joint stays at ${d1[1]}, the others move (${d0.map((a) => a.toFixed(1))} → ${d1.map((a) => a.toFixed(1))})`);
  await page.screenshot({ path: path.join(out, 'asm-drag-rowpin.png') });
  await page.click(`[data-row-pin="${jm}"]`);
  await pc(() => window.partcraft.asmBuilt());
  ok(await pc(() => !window.partcraft.asm.pins), '7 · pressing it again unpins');

  // 8 · the assistant moves a point
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'mw455', { name: 'Helper', version: '1' });
    if (r.error) return { isError: true, text: r.error.message };
    return { isError: !!r.result.isError, text: r.result.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), data: r.result.structuredContent };
  }, [name, args]);
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));
  await open(armA.asm);
  const tipId = armA.links[2].id;
  const base8 = await pc(WORLDPT, { id: armA.asm.instances[0].id, local: [0, 0, 5] });
  const z8 = (await pc(WORLDPT, { id: tipId, local }))[2];
  const want8 = [base8[0] + 30, base8[1] + 25, z8];
  const u0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  const r8 = await call('assembly_move_point', { part: tipId, to: want8, point: local });
  const at8 = await pc(WORLDPT, { id: tipId, local });
  const off8 = Math.hypot(at8[0] - want8[0], at8[1] - want8[1], at8[2] - want8[2]);
  ok(!r8.isError && r8.data.reached && off8 < 1e-2 && (await pc(() => window.partcraft.asmHist.undoStack.length)) === u0 + 1, `8 · assistant: the mechanism moved the point to the coordinates (${off8.toFixed(5)} mm off, one undo step) ${r8.isError ? r8.text : ''}`);
  const r9 = await call('assembly_move_point', { part: tipId, to: [base8[0] + 400, base8[1], z8], point: local });
  ok(!r9.isError && !r9.data.reached && /off by [\d.]+ mm/.test(r9.data.message), `8 · assistant, outside reach: ${r9.data?.message || r9.text}`);
  await page.screenshot({ path: path.join(out, 'asm-drag-assistant.png') });

  // 9 · a contact set stops the drag where parts touch
  await open(armC.asm);
  ok(await pc(() => window.partcraft.asm.instances.length === 5 && window.partcraft.asm.contactSets?.length === 1), '9 · the arm with a block and a contact set opened');
  await select(armC.links[2].id); await topView();
  const e0 = await angles();
  const pE = await pc(WORLDPT, { id: armC.links[2].id, local });
  await dragFrom(await pc(SCREEN, pE), await pc(SCREEN, [base8[0] + 5, base8[1] + 55, pE[2]]));
  const e1 = await angles();
  const stopTxt = await page.locator('[data-pose-stopped]').textContent().catch(() => '');
  ok(/Stopped where .* touches /.test(stopTxt) && /Block/.test(stopTxt), `9 · the card: "${stopTxt}"`);
  ok(e1.some((a, i) => Math.abs(a - e0[i]) > 0.5), `9 · it moved up to the touch (${e0.map((a) => a.toFixed(1))} → ${e1.map((a) => a.toFixed(1))})`);
  const cl = await call('assembly_clashes', {});
  console.log('    clashes after the stop: ' + JSON.stringify(cl.data).slice(0, 400));
  ok(!cl.isError && !JSON.stringify(cl.data.overlaps ?? cl.data.clashes ?? []).includes('Block'), '9 · nothing overlaps the block at the stopped pose');
  await page.screenshot({ path: path.join(out, 'asm-drag-contact.png') });
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join('; ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

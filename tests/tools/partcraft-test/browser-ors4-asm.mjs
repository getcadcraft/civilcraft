#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-asm.mjs — 0.12 ORS4 build, lane asm (log docs/0.12-sessions/ors4-asm.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel: no OpenCascade).
 *   ORS4.4  Sub-assembly button (linked) and Insert (copy), the tree, moving one, the parts list indented and its CSV, save and open,
 *           update from the changed file, couplings (dialog, driver and follower in the joint panel, errors), a motion study that
 *           stops where two parts touch.
 *   ORS4.6  Export › Robot description: the window, the zip, the report; the files read by MuJoCo / yourdfpy when installed.
 *   MW.281  Assembly › Place: the preview on a face, turn, flip, the joint, dragging on the face, the clash tint, grids.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-asm.mjs [--row ORS4.4|ORS4.6|MW.281]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/ors4-asm/browser');
fs.mkdirSync(TMP, { recursive: true });
const args = process.argv.slice(2);
const ONLY = args.includes('--row') ? args[args.indexOf('--row') + 1].split(',') : [];
const want = (r) => !ONLY.length || ONLY.includes(r);

// the files a person would have: made with the app's own engine
async function makeFiles() {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js');
  const block = (name, w, d, h, x0, z0) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [x0, z0], [x0 + w, z0 + d]); const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s1.id, depth: h }); return { part, e: e.id }; };
  const base = block('Base', 100, 100, 10, -50, -50), wheel = block('Wheel', 20, 4, 5, -10, -2), peg = block('Peg', 4, 4, 8, -2, -2), arm = block('Arm', 40, 4, 5, 0, -2);
  const face = (b, side) => ({ kind: 'face', feature: b.e, face: side });
  const write = (name, asm) => { const f = path.join(TMP, name); fs.writeFileSync(f, A.toJSON(asm)); return f; };
  const gb = A.newAssembly('Gearbox');
  const b = A.insertPart(gb, base.part), w1 = A.insertPart(gb, wheel.part), w2 = A.insertPart(gb, wheel.part, { pid: w1.part });
  A.insertPart(gb, peg.part, { place: V.translation([30, 40, 5]) });
  A.addJoint(gb, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: w1.id, plane: face(wheel, 'start') });
  A.addJoint(gb, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: w2.id, plane: face(wheel, 'start') }, { offset: 12 });
  const gearbox = write('gearbox.partcraft-asm.json', gb);
  A.insertPart(gb, block('Cover', 90, 90, 2, -45, -45).part, { place: V.translation([0, 60, 0]) });
  const gearbox2 = write('gearbox-v2.partcraft-asm.json', gb);
  const mc = A.newAssembly('Machine');
  A.insertPart(mc, block('Frame', 300, 80, 20, -150, -40).part);
  const machine = write('machine.partcraft-asm.json', mc);
  const st = A.newAssembly('Stopper');
  const sb = A.insertPart(st, base.part), sa = A.insertPart(st, arm.part);
  A.addJoint(st, 'revolute', { inst: sb.id, plane: face(base, 'end') }, { inst: sa.id, plane: face(arm, 'start') });
  A.insertPart(st, peg.part, { place: V.translation([0, 10, -30]) });
  st.parts[sb.part].material = { name: 'Steel', density: 7.85 };
  const stopper = write('stopper.partcraft-asm.json', st);
  st.joints[0].limits = { min: -90, max: 90 };
  const limited = write('limited.partcraft-asm.json', st);
  return { gearbox, gearbox2, machine, stopper, limited };
}

/**
 * 0.14 MW.281: Place a part on a face with a preview, and a grid of positions. Acceptance steps 1 to 5 of
 * docs/market-builds/MW.281.md. Self-contained (everything is made in the page), so it also runs on the workstation:
 *   tools/gpu-remote/run.sh --session mw281 --lab -- tools/partcraft-test/browser-ors4-asm.mjs --row MW.281
 */
async function runPlace(h) {
  const { page, ok, pc, shot } = h;
  const settled = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(150); };
  const asm = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  const report = () => pc(() => window.partcraft.placer.report());
  const near = (a, b, t = 0.01) => Math.abs(a - b) <= t;
  const screenOf = (p) => pc((q) => window.partcraft.placer.screenOf(q), p);
  const moveTo = async (p) => { const [x, y] = await screenOf(p); await page.mouse.move(x, y, { steps: 3 }); await page.waitForTimeout(120); return [x, y]; };
  const clickAt = async (p) => { const [x, y] = await moveTo(p); await page.mouse.down(); await page.mouse.up(); await settled(); return [x, y]; };
  const readyToPlace = () => page.waitForFunction(() => window.partcraft.placer.report().ready, null, { timeout: 30000 });
  /** An assembly of a 200 × 120 × 10 plate (holes optional), a tall block on it when asked, seen from above and in front. */
  const start = async ({ block = false, holes = [] } = {}) => {
    await h.open(); await pc(() => window.partcraft.built());
    const text = await pc(([block, holes]) => {
      const { P, S, A } = window.partcraft;
      const box = (name, x0, y0, x1, y1, depth, round = []) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]); for (const [x, y, r] of round) S.addCircle(sk, [x, y], r); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth }); return part; };
      const asm = A.newAssembly('Placing');
      A.insertPart(asm, box('Plate', -100, -60, 100, 60, 10, holes));
      if (block) A.insertPart(asm, box('Block', -10, -10, 10, 10, 30), { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 60, 10, 20, 1] });
      return A.toJSON(asm);
    }, [block, holes]);
    await pc(([t]) => window.partcraft.openText(t, 'placing.partcraft-asm.json'), [text]);
    await settled();
    await pc(() => { const v = window.partcraft.view; v.view('top'); v.fit(); v.orbitBy(0, -35); v.zoomBy(0.8); v.panBy(0.14, 0); });
    await page.waitForTimeout(300);
  };
  const standard = async (family = 'iso4032') => {
    await page.click('.pc-tools [data-cmd="asm-place"]');
    await page.waitForSelector('[data-asm-place]');
    await readyToPlace();
    await page.selectOption('[data-place-source]', 'std');
    await page.waitForSelector('[data-place-family]');
    if (family !== 'iso4032') await page.selectOption('[data-place-family]', family);
    await readyToPlace();
    await page.evaluate(() => document.activeElement?.blur());
  };

  console.log('\n== MW.281 1. the see-through copy follows the pointer and lies flat on the plate');
  await start({ block: true });
  ok(await page.isVisible('.pc-tools [data-cmd="asm-place"]'), 'the Assembly group has Place');
  await standard();
  const before = await asm();
  await moveTo([-40, 10, 15]);
  let r = await report();
  ok(r.shown && r.kind === 'face' && near(r.matrix[13], 10) && near(r.matrix[5], 1, 1e-9), 'over the top face: shown, base at y = 10, standing upright: ' + JSON.stringify([r.kind, r.matrix?.[12], r.matrix?.[13], r.matrix?.[14]]));
  const first = r.matrix[12];
  await moveTo([-20, 10, 15]);
  r = await report();
  ok(r.matrix[12] > first + 10, 'it follows the pointer');
  await moveTo([0, 10, 0]);
  r = await report();
  ok(near(r.matrix[12], 0) && near(r.matrix[14], 0) && /face center/.test(await page.textContent('[data-place-info]')), 'near the middle it snaps to the face center, and says so');
  ok(JSON.stringify(await asm()) === JSON.stringify(before), 'nothing is in the assembly before the click');

  console.log('\n== MW.281 2. turn, flip, click, the joint, dragging along the face');
  await page.keyboard.press('r');
  ok((await report()).turn === 15, 'R turns 15°');
  await page.keyboard.press('Shift+R');
  ok((await report()).turn === 105, 'Shift + R turns 90°');
  const zoom = await pc(() => window.partcraft.view.camera.zoom);
  await page.mouse.wheel(0, 100); await page.waitForTimeout(150);
  ok((await report()).turn === 120 && (await pc(() => window.partcraft.view.camera.zoom)) === zoom, 'the wheel turns 15° and does not zoom');
  await page.keyboard.press('f');
  r = await report();
  ok(r.flip && near(r.matrix[5], -1, 1e-9) && r.matrix[13] > 10, 'F flips it: upside down, still on the face: ' + r.matrix[13]);
  await page.keyboard.press('f');
  await moveTo([-40, 10, 15]);
  await shot('mw281-preview');
  r = await report();
  const preview = r.matrix;
  await clickAt([-40, 10, 15]);
  let a = await asm();
  const nut = a.instances[a.instances.length - 1], j = a.joints[a.joints.length - 1];
  const world = (id) => pc((i) => window.partcraft.asmPlace.world.get(i), id);
  let w = await world(nut.id);
  ok(a.instances.length === 3 && a.joints.length === 1 && j.type === 'planar' && j.a.inst === a.instances[0].id && j.b.inst === nut.id, 'a click places it with a planar joint to the plate');
  ok(w.every((v, k) => near(v, preview[k], 1e-4)), 'it stands where the preview stood, turned the same');
  ok((await page.$$('[data-tree] [data-joint]')).length === 1, 'the joint is in the tree');
  await page.keyboard.press('Escape');
  ok(!(await page.$('[data-asm-place]')) && (await asm()).instances.length === 3, 'Esc ends placing and places nothing');
  const [sx, sy] = await screenOf([w[12], 24.8, w[14] + 10]);   // on the nut itself, beside its hole
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 70, sy + 20, { steps: 8 }); await page.mouse.up();
  await settled();
  const w2 = await world(nut.id);
  a = await asm();
  ok(Math.hypot(w2[12] - w[12], w2[14] - w[14]) > 5 && near(w2[13], 10, 1e-6), 'dragging slides it along the face and keeps it on it: ' + JSON.stringify([w2[12] - w[12], w2[13], w2[14] - w[14]]));
  ok(a.joints[0].type === 'planar' && Math.hypot(a.joints[0].dx || 0, a.joints[0].dy || 0) > 5, 'the move is the joint’s own two distances');
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok(near((await world(nut.id))[12], w[12], 1e-5), 'one undo takes the drag back');

  console.log('\n== MW.281 3. overlapping another part');
  await standard();
  await moveTo([60, 40, 20]);
  r = await report();
  ok(r.shown && !r.clash, 'on top of the block it only touches: no warning');
  const [bx, by] = await screenOf([60, 10, 36]);
  await page.mouse.move(bx, by, { steps: 3 }); await page.waitForTimeout(150);
  r = await report();
  ok(r.clash && /Overlaps another part/.test(await page.textContent('[data-place-info]')), 'in front of the block, on the plate, it overlaps: warning color and words (' + r.kind + ')');
  await shot('mw281-clash');
  await page.keyboard.press('Escape');

  console.log('\n== MW.281 4. a grid of positions, 40 × 40 from a corner');
  await start();
  await standard();
  await page.click('[data-grid-new]');
  await clickAt([-40, 10, 15]);
  await page.waitForSelector('[data-grid-sx]');
  for (const [sel, v] of [['[data-grid-sx]', 40], ['[data-grid-sy]', 40]]) { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); await page.waitForTimeout(150); }
  ok((await page.getAttribute('[data-grid-count]', 'data-grid-count')) === '15' && /5 × 3: 15 positions/.test(await page.textContent('[data-grid-count]')), '5 by 3 marks: ' + (await page.textContent('[data-grid-count]')));
  await page.click('[data-grid-keep]'); await settled();
  ok((await asm()).grids?.length === 1 && (await page.$$('[data-tree] [data-grid]')).length === 1, 'kept with the assembly and listed in the tree');
  let marks = await pc(() => window.partcraft.placer.marks());
  await moveTo([marks[0].p[0] + 6, 10, marks[0].p[2] - 5]);
  r = await report();
  ok(r.kind === 'mark' && near(r.matrix[12], marks[0].p[0]) && near(r.matrix[14], marks[0].p[2]), 'the preview jumps to the mark');
  await moveTo([marks[7].p[0] - 4, 10, marks[7].p[2]]);
  r = await report();
  ok(r.mark === 7 && near(r.matrix[12], marks[7].p[0]), 'and from mark to mark');
  await clickAt(marks[0].p);
  await clickAt(marks[7].p);
  marks = await pc(() => window.partcraft.placer.marks());
  ok(marks.filter((m) => m.taken).length === 2 && marks[0].taken && marks[7].taken && (await page.getAttribute('[data-grid-taken]', 'data-grid-taken')) === '2', 'two clicks, two positions taken');
  await clickAt(marks[0].p);
  ok((await asm()).instances.length === 3, 'a click on a taken position places nothing');
  await shot('mw281-grid-taken');

  console.log('\n== MW.281 5. Fill all, one Undo, the parts list');
  await page.click('[data-grid-fill-all]'); await settled();
  a = await asm();
  ok(a.instances.length === 16 && a.joints.length === 15, 'the 13 free positions are filled: 15 parts on the plate');
  ok((await pc(() => window.partcraft.placer.marks().filter((m) => m.taken).length)) === 15, 'all 15 taken');
  await shot('mw281-filled');
  await page.click('[data-place-close]');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await pc(() => document.activeElement?.blur());
  await page.waitForSelector('[data-bom]');
  const qty = await page.$$eval('[data-bom] tbody tr', (rows) => rows.map((x) => [x.children[1].textContent, x.children[3].textContent]));
  ok(qty.some(([n, name]) => n === '15' && /nut|ISO 4032|M\d/i.test(name)), 'the parts list counts 15: ' + JSON.stringify(qty));
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await asm()).instances.length === 3, 'one Undo removes the 13');
  await page.click('.pc-tools [data-cmd="redo"]'); await settled();
  const saved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  await pc(([t]) => window.partcraft.openText(t, 'again.partcraft-asm.json'), [saved]);
  await settled();
  ok((await asm()).grids?.length === 1 && (await page.$$('[data-tree] [data-grid]')).length === 1 && (await asm()).instances.length === 16, 'saved and opened again: the grid and the parts are there');
  await page.click('[data-grid-remove]'); await settled();
  ok(!(await asm()).grids && !(await page.$('[data-tree] [data-grid]')), 'the grid is removed from the tree');

  console.log('\n== MW.281 also: a grid read from holes, a screw into a hole, a plane');
  const holes = [];
  for (const x of [-60, -20, 20, 60]) for (const y of [-25, 25]) holes.push([x, y, 4.2]);
  await start({ holes });
  await page.click('.pc-tools [data-cmd="asm-place"]');
  await readyToPlace();
  await page.selectOption('[data-place-source]', 'std'); await page.waitForSelector('[data-place-family]');
  await page.selectOption('[data-place-family]', 'iso2338');
  await readyToPlace(); await pc(() => document.activeElement?.blur());
  await moveTo([-19, 10, -24]);
  r = await report();
  ok(r.kind === 'face' && near(r.matrix[12], -20) && near(r.matrix[14], -25), 'a pin (no mate rule) over a hole snaps to its center, looking into it: ' + r.kind + ' ' + JSON.stringify(r.matrix?.slice(12, 15)));
  await page.keyboard.press('Escape');
  await standard('iso4017');
  await page.selectOption('[data-place-size]', { label: (await page.$$eval('[data-place-size] option', (o) => o.map((x) => x.textContent))).find((x) => /^M8\b/.test(x)) });
  await readyToPlace();
  await page.evaluate(() => document.activeElement?.blur());
  await moveTo([-20, 10, -25]);
  r = await report();
  ok(r.kind === 'mate' && !r.clash && near(r.matrix[12], -20) && near(r.matrix[14], -25), 'a screw over a hole sits in it by its own mate rule: ' + r.kind + ' ' + (await page.textContent('[data-place-info]')));
  await page.click('[data-grid-new]');
  await clickAt([0, 10, 0]);
  await page.waitForSelector('[data-grid-read]');
  await page.click('[data-grid-read]');
  ok(/4 × 2: 8 positions/.test(await page.textContent('[data-grid-count]')) && (await page.inputValue('[data-grid-sx]')) === '40' && (await page.inputValue('[data-grid-sy]')) === '50', 'Read from the part: ' + (await page.textContent('[data-grid-count]')));
  await page.click('[data-grid-keep]'); await settled();
  await page.click('[data-grid-fill-row]'); await settled();
  a = await asm();
  ok(a.instances.length === 5 && a.joints.length === 4, 'Fill row places the four of one row');
  await page.click('[data-grid-stop]');
  await page.check('[data-place-planes]');
  await pc(() => document.activeElement?.blur());
  await moveTo([0, 0, 85]);
  r = await report();
  ok(r.kind === 'plane' && /plane of Plate/i.test(await page.textContent('[data-place-info]')), 'beside the plate with planes on it stands on a base plane: ' + (await page.textContent('[data-place-info]')));
  await page.uncheck('[data-place-planes]');
  await pc(() => document.activeElement?.blur());
  const [ex, ey] = await moveTo([135, 10, 20]);
  ok((await report()).kind === 'free', 'with planes off, over empty space it floats');
  await page.mouse.move(ex, ey);
  const n0 = (await asm()).instances.length;
  await page.mouse.down(); await page.mouse.up(); await settled();
  a = await asm();
  ok(a.instances.length === n0 + 1 && a.joints.length === 4, 'and a click places it free, with no joint');
  await page.mouse.move(ex + 3, ey); await page.mouse.down(); await page.mouse.up(); await settled();
  const b2 = await asm();
  ok(b2.instances.length === n0 + 2 && Object.keys(b2.parts).length === Object.keys(a.parts).length && (await page.inputValue('[data-place-source]')) === 'std', 'a second click places another copy of the same part');
  const foot = await pc(() => { const { P, S } = window.partcraft; const part = P.newPart('Foot'); const sk = S.newSketch(); S.addCircle(sk, [0, 0], 8); const sk1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: sk1.id, depth: 12 }); return P.toJSON(part); });
  await page.setInputFiles('[data-place-file]', { name: 'foot.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(foot) });
  await page.waitForFunction(() => document.querySelector('[data-place-file-name]') && window.partcraft.placer.report().ready);
  await pc(() => document.activeElement?.blur());
  await page.selectOption('[data-place-joint]', 'rigid'); await pc(() => document.activeElement?.blur());
  await clickAt([0, 10, 40]);
  let c = await asm();
  ok(c.instances.at(-1).name === 'Foot<1>' && c.joints.at(-1).type === 'rigid', 'a part file is placed from the card, with the rigid joint');
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await page.inputValue('[data-place-source]')) === 'file' && (await report()).ready, 'after Undo the file part is still the one being placed');
  ok(!!(await page.$('[data-asm-place]')), 'still placing');
  await page.click('.pc-tools [data-cmd="asm-close"]');
  await page.waitForSelector('.pc-dialog');
  await page.click('.pc-dialog button[data-key="discard"]');
  await page.waitForFunction(() => !window.partcraft.asm);
  ok(!(await page.$('[data-asm-place]')) && !(await pc(() => window.partcraft.view.overlays.has('asm-place'))), 'closing the assembly takes the card and the preview away');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  h.problems.length = 0;
}

/** On the workstation the shared harness cannot run (it signs in on this server): the same helpers from tools/gpu-remote. */
async function remoteHarness(out) {
  const { launch, labCookie, BASE } = await import('../gpu-remote/browser.mjs');
  fs.mkdirSync(out, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off');
      const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}');
      p.off = { ...(p.off || {}), print3d: 'user' }; if (p.on) delete p.on.print3d;
      localStorage.setItem(k, JSON.stringify(p));
    } catch { /* no storage */ }
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('response', (r) => { if (r.status() >= 400) console.log(`  http ${r.status()} ${r.url()}`); });
  return {
    page, ok, problems, pc: (fn, a) => page.evaluate(fn, a),
    shot: async (name) => { await page.waitForTimeout(200); await page.screenshot({ path: path.join(out, name + '.png') }); },
    open: async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); },
    failed: async (err) => { fail++; console.log('  FAIL ' + (err?.stack || err)); if (problems.length) console.log('    ' + problems.join('\n    ')); await page.screenshot({ path: path.join(out, 'zz-failure.png') }).catch(() => {}); },
    finish: async () => { await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); },
  };
}

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const files = want('ORS4.4') || want('ORS4.6') ? await makeFiles() : null;
  const statusIs = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 30000 });
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); return f; };
  const settled = () => pc(() => window.partcraft.asmBuilt());
  const openAsm = async (file) => { await h.open(); await pc(() => window.partcraft.built()); await pc(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(file, 'utf8'), path.basename(file)]); await settled(); };
  const asm = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  const props = () => page.textContent('[data-props]');
  const dialogBtn = (key) => page.click(`.pc-dialog button[data-key="${key}"]`);
  const set = async (sel, v) => { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'change'); await settled(); };

  if (want('ORS4.4')) {
    console.log('\n== ORS4.4 sub-assemblies');
    await openAsm(files.machine);
    ok(await page.isVisible('.pc-tools [data-cmd="asm-insert-sub"]') && await page.isVisible('.pc-tools [data-cmd="asm-couple"]') && await page.isDisabled('.pc-tools [data-cmd="asm-couple"]'), 'the Assembly group has Sub-assembly and Couple (off until a joint moves)');
    const chooser = page.waitForEvent('filechooser');
    await page.click('.pc-tools [data-cmd="asm-insert-sub"]');
    await (await chooser).setFiles(files.gearbox);
    await page.waitForSelector('.pc-dialog');
    ok(/Insert Gearbox as a sub-assembly/.test(await page.textContent('.pc-dialog')) && /4 placed parts and 2 joints/.test(await page.textContent('.pc-dialog')), 'the window says what the file holds and offers a copy or a link');
    await dialogBtn('link');
    await page.waitForFunction(() => window.partcraft.asm.subs?.length === 1);
    await settled();
    await statusIs(/linked to gearbox/);
    // FX.566 (2026-11-27): copies of one part fold into a group that starts closed; open every group, as a person would, then count
    for (let k = 0; k < 6; k++) { const shut = await page.$('[data-tree] [data-twist][aria-expanded="false"]'); if (!shut) break; await shut.click(); }
    ok((await page.$$('[data-tree] [data-sub]')).length === 1 && (await page.$$('[data-tree] [data-inst]')).length === 5, 'the tree shows the sub-assembly with its four parts under it (its groups opened), beside the frame');
    ok(/Linked to gearbox\.partcraft-asm\.json/.test(await props()) && /cannot watch a file/.test(await props()), 'its panel says it is linked and that nothing updates by itself');
    // a second, as a copy, through the ordinary Insert button
    await page.setInputFiles('[data-insert-file]', files.gearbox);
    await page.waitForSelector('.pc-dialog');
    await dialogBtn('copy');
    await page.waitForFunction(() => window.partcraft.asm.subs?.length === 2);
    await settled();
    let a = await asm();
    ok(a.instances.length === 9 && Object.keys(a.parts).length === 4 && a.subs[1].name === 'Gearbox<2>' && !a.subs[1].source.linked, 'Insert takes an assembly file too: a second gearbox, a copy, sharing the part definitions');
    await shot('ors4-sub-tree');
    // move the free one
    const wy = () => pc(() => { const w = window.partcraft; return w.asm.instances.filter((i) => i.sub === w.asm.subs[1].id).map((i) => w.asmPlace.world.get(i.id)[14]); });
    const before = await wy();
    await page.fill('[data-sub-move="z"]', '90');
    await page.click('[data-sub-move-go]'); await settled();
    const after = await wy();
    ok(after.length === 4 && after.every((v, k) => Math.abs(v - before[k] - 90) < 1e-6), 'Move by hand moves all four of its parts by 90 mm');
    // a part of it: select, no remove; Delete refuses
    await page.click('[data-tree] [data-inst] >> nth=2');
    ok(/Part of Gearbox<1>/.test(await props()) && !(await page.$$eval('[data-props] button', (b) => b.some((x) => x.textContent.trim() === 'Remove'))), 'a part of it says which sub-assembly it is part of, and has no Remove of its own');
    await page.keyboard.press('Delete');
    await statusIs(/belongs to the sub-assembly/);
    ok((await asm()).instances.length === 9, 'Delete on it says so and removes nothing');
    // parts list
    await pc(() => document.activeElement?.blur());
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-bom-view]');
    ok((await page.$$('[data-bom] tbody tr')).length === 4, 'the parts-only list has one line per part');
    await page.selectOption('[data-bom-view]', 'indented');
    await page.waitForSelector('[data-bom-tree="indented"]');
    const rows = await page.$$eval('[data-bom] tbody tr', (r) => r.map((x) => [...x.children].slice(0, 4).map((c) => c.textContent)));
    ok(rows.map((r) => r[0]).join() === '1,2,2.1,2.2,2.3' && rows[1][1] === '2' && rows[1][3] === 'Gearbox' && rows[3][3] === 'Wheel' && rows[3][1] === '2', 'indented: Gearbox × 2 with its parts as 2.1 to 2.3: ' + JSON.stringify(rows));
    await shot('ors4-sub-bom');
    const csv = fs.readFileSync(await download(() => page.click('[data-bom-csv]')), 'utf8');
    ok(/Item,Level,Type/.test(csv) && /Sub-assembly,2,2/.test(csv), 'Download CSV saves the list that is shown');
    // save and open
    const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
    ok(JSON.parse(fs.readFileSync(saved, 'utf8')).version === 7, 'Save writes version 7 with the sub-assemblies');
    await openAsm(saved);
    ok((await page.$$('[data-tree] [data-sub]')).length === 2 && (await asm()).subs[0].source.linked, 'opened again: both there, the first still linked');
    // update from the changed file
    await page.click('[data-tree] [data-sub] >> nth=0');
    let ch = page.waitForEvent('filechooser');
    await page.click('[data-sub-update]');
    await (await ch).setFiles(files.gearbox2);
    await page.waitForFunction(() => window.partcraft.asm.instances.length === 10, null, { timeout: 20000 });
    await settled();
    await statusIs(/Updated 1 linked sub-assemblies: 1 parts added and 0 removed/);
    ok(true, 'Update from the file reads the changed file: the cover arrives, and the status line says so');
    await page.click('.pc-tools [data-cmd="undo"]'); await settled();
    ok((await asm()).instances.length === 9, 'one undo takes the update back');
    await page.click('.pc-tools [data-cmd="redo"]'); await settled();
    // dissolve
    await page.click('[data-tree] [data-sub] >> nth=1');
    await page.click('[data-sub-dissolve]'); await settled();
    a = await asm();
    ok(a.subs.length === 1 && a.instances.filter((i) => !i.sub).length === 5, 'Dissolve keeps the parts and joints as ordinary ones');

    console.log('\n== ORS4.4 couplings');
    const sub = a.subs[0];
    const mine = a.joints.filter((j) => j.sub === sub.id);
    await page.click(`[data-tree] [data-joint="${mine[0].id}"]`);
    ok(await page.isDisabled('[data-props] select >> nth=0') && /A joint of the sub-assembly/.test(await props()), 'a joint of the sub-assembly: its values can change, its type cannot');
    await page.click('[data-couple-add]');
    await page.waitForSelector('[data-couple-dialog]');
    await page.selectOption('[data-couple-driver]', mine[0].id + '|angle');
    await page.selectOption('[data-couple-driven]', mine[0].id + '|angle');
    await dialogBtn('ok');
    await page.waitForSelector('[data-couple-error]');
    ok(/cannot drive itself/.test(await page.textContent('[data-couple-error]')), 'a value driving itself: the window says why and stays');
    await page.selectOption('[data-couple-driven]', mine[1].id + '|angle');
    await page.fill('[data-couple-za]', '20'); await page.fill('[data-couple-zb]', '60');
    await shot('ors4-couple-dialog');
    await dialogBtn('ok');
    await page.waitForFunction(() => window.partcraft.asm.couplings?.length === 1);
    await settled();
    ok((await page.$$('[data-tree] [data-coupling]')).length === 1 && await page.isVisible('[data-couple-phase]'), 'a gear is added, listed under Couplings, with its own panel');
    await page.click(`[data-tree] [data-joint="${mine[0].id}"]`);
    await set('[data-props] [data-joint-value="angle"]', 90);
    a = await asm();
    const val = (id) => a.joints.find((j) => j.id === id).angle;
    ok(val(mine[0].id) === 90 && Math.abs(val(mine[1].id) + 30) < 1e-9, 'turning the driver 90° turns the driven wheel 30° the other way: ' + val(mine[1].id));
    await page.click(`[data-tree] [data-joint="${mine[1].id}"]`);
    ok(/Driven by .*Gear1/.test(await props()), 'the driven joint says what drives it');
    await set('[data-props] [data-joint-value="angle"]', 10);
    a = await asm();
    ok(Math.abs(val(mine[0].id) + 30) < 1e-9 && Math.abs(val(mine[1].id) - 10) < 1e-9, 'setting the driven wheel to 10° turns the driver to −30°');
    await page.click('[data-props] [data-joint-check]');
    await statusIs(/driven by/);
    ok(true, 'the sweep of a driven value says to sweep the driver');
    await page.click('[data-tree] [data-coupling]');
    await page.check('[data-couple-reverse]'); await settled();
    ok((await asm()).couplings[0].reverse === true, 'Reverse in the coupling panel');
    await page.click('[data-couple-remove]'); await settled();
    ok(!(await asm()).couplings, 'Remove coupling');
    // a cam through the toolbar
    await page.click('.pc-tools [data-cmd="asm-couple"]');
    await page.waitForSelector('[data-couple-dialog]');
    await page.selectOption('[data-couple-type]', 'cam');
    await page.selectOption('[data-couple-driver]', mine[0].id + '|angle');
    await page.selectOption('[data-couple-driven]', mine[1].id + '|angle');
    await page.fill('[data-couple-cam]', '0 0\n90 25\n360 0');
    await page.uncheck('[data-couple-smooth]');
    await dialogBtn('ok');
    await page.waitForFunction(() => window.partcraft.asm.couplings?.length === 1);
    await settled();
    await page.click(`[data-tree] [data-joint="${mine[0].id}"]`);
    await set('[data-props] [data-joint-value="angle"]', 45);
    a = await asm();
    ok(Math.abs(val(mine[1].id) - 12.5) < 1e-9, 'a cam: at 45° the follower reads 12.5, halfway up the table');
    await page.click(`[data-tree] [data-joint="${mine[1].id}"]`);
    ok(await page.isDisabled('[data-props] [data-joint-value="angle"]') && /Follows the cam/.test(await props()), 'the follower\'s box is off: it follows the cam');

    console.log('\n== ORS4.4 contact stops a motion study');
    await openAsm(files.stopper);
    await page.click('.pc-tools [data-cmd="asm-motion"]');
    await page.waitForSelector('[data-motion]');
    for (const [sel, v] of [['[data-mot-from]', 0], ['[data-mot-to]', 180], ['[data-mot-steps]', 12]]) { await page.fill(sel, String(v)); await page.press(sel, 'Enter'); }
    await page.check('[data-mot-stop]');
    ok(await page.isVisible('[data-mot-stop-volume]'), '"Stop when parts touch" shows the overlap it allows');
    await page.click('[data-mot-run]');
    await statusIs(/study stopped at 81\.8/);
    const res = await page.textContent('[data-mot-result]');
    ok(/Stopped at 81\.8\d*° \(0\.90\d* s\)/.test(res) && /Arm<1>/.test(res) && /Peg<1>/.test(res), 'the card says where it stopped and what touched (closed form 81.83°): ' + res.slice(0, 120));
    ok((await page.getAttribute('[data-mot-scrub]', 'max')) === (await page.inputValue('[data-mot-scrub]')), 'the view stands at the stop');
    await shot('ors4-motion-stop');
    await page.click('[data-mot-stop-ignore]');
    await page.waitForFunction(() => /No new contact/.test(document.querySelector('[data-mot-result]')?.textContent || ''));
    ok(true, 'ignoring that pair lets it run to the end');
    ok((await asm()).motion.stop === true && (await asm()).motion.stopIgnore.length === 1, 'the switch and the ignored pair are kept in the assembly file');
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
    h.problems.length = 0;
  }

  if (want('MW.281')) await runPlace(h);

  if (want('ORS4.6')) {
    console.log('\n== ORS4.6 export a robot description');
    await openAsm(files.limited);
    await page.click('[data-export-menu] > summary');
    ok(await page.isVisible('[data-export-menu] [data-cmd="export-robot"]'), 'in an assembly the Export menu has Robot description');
    await page.click('[data-export-menu] [data-cmd="export-robot"]');
    await page.waitForSelector('[data-robot-dialog]');
    ok(/URDF requires/.test(await page.textContent('[data-robot-dialog]')) && /Without a material: Arm, Peg/.test(await page.textContent('[data-robot-dialog]')) && (await page.inputValue('[data-robot-effort]')) === '100', 'the window names the parts with no material and shows the effort and velocity URDF requires');
    await page.fill('[data-robot-effort]', '0');
    await dialogBtn('ok');
    await page.waitForSelector('[data-robot-error]');
    ok(/above 0/.test(await page.textContent('[data-robot-error]')), 'an effort of 0 is refused in words');
    await page.fill('[data-robot-effort]', '12'); await page.fill('[data-robot-density]', '2.7');
    await shot('ors4-robot-dialog');
    const zip = await download(() => dialogBtn('ok'));
    await page.waitForSelector('[data-robot-report]');
    ok(/3 links, 1 moving joints, 1 fixed joints, 3 mesh files/.test(await page.textContent('[data-robot-report]')) && /effort 12/.test(await page.textContent('[data-robot-report]')), 'the report: ' + (await page.textContent('[data-robot-report] p')));
    await shot('ors4-robot-report');
    await dialogBtn('cancel');
    // the zip (stored entries)
    const buf = fs.readFileSync(zip), got = {};
    for (let o = 0; buf.readUInt32LE(o) === 0x04034b50;) { const size = buf.readUInt32LE(o + 18), n = buf.readUInt16LE(o + 26); got[buf.toString('utf8', o + 30, o + 30 + n)] = buf.subarray(o + 30 + n, o + 30 + n + size); o += 30 + n + size; }
    const names = Object.keys(got).sort();
    ok(names.join() === 'Stopper.mjcf.xml,Stopper.sdf,Stopper.urdf,export-report.txt,meshes/Arm.stl,meshes/Base.stl,meshes/Peg.stl', 'the zip: ' + names.join(', '));
    ok(/<joint name="Revolute1" type="revolute">/.test(got['Stopper.urdf'].toString()) && /<mass value="0.785/.test(got['Stopper.urdf'].toString()), 'URDF has the hinge and the steel base\'s 0.785 kg');
    const PY = [process.env.ROBOT_PY, path.join(REPO, 'tmp/ors4-asm/pyenv/v/bin/python')].find((p) => p && fs.existsSync(p));
    if (PY) {
      const dir = path.join(TMP, 'robot'); fs.mkdirSync(path.join(dir, 'meshes'), { recursive: true });
      for (const [n, d] of Object.entries(got)) fs.writeFileSync(path.join(dir, n), d);
      const out = execFileSync(PY, ['-I', '-c', 'import sys, mujoco, yourdfpy\nm = mujoco.MjModel.from_xml_path(sys.argv[1]); u = yourdfpy.URDF.load(sys.argv[2], load_meshes=False)\nprint(m.nbody, m.njnt, len(u.link_map), len(u.actuated_joint_names))', path.join(dir, 'Stopper.mjcf.xml'), path.join(dir, 'Stopper.urdf')], { encoding: 'utf8' }).trim();
      ok(out === '4 1 3 1', 'MuJoCo loads the downloaded MJCF and yourdfpy the URDF: ' + out);
    }
    ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let h;
  if (process.env.CC_GPU_REMOTE === '1') h = await remoteHarness(path.join(REPO, 'tmp/shots/mw281'));
  else {
    const { startHarness, cliArgs } = await import('./browser-harness.mjs');
    const a = cliArgs();
    if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-asm/shots');
    h = await startHarness({ ...a, exact: false });
  }
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

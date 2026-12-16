#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tangent-joint.mjs — the Tangent joint (MW.82) in headless Chromium at /lab/partcraft, with real clicks on faces in the view:
 * a roller dropped on a plate, dragged and typed, followed after its diameter changes, a second roller on it, a pin inside a bore
 * (and a fat one refused), a ball on the plate, the clash check, save / reload, undo / redo. No console errors.
 * Distances are read from the parts' placed axes and centres, not from the joint's maths.
 *   node tools/partcraft-test/browser-tangent-joint.mjs [--state /tmp/claude-0/pc-browser-state.json] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, shot, near } = h;
  const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), V = await import(DEV + 'vec.js');
  console.log('\n== tangent joint (MW.82)');
  const limited = [];   // answers the site's rate limit turned away (other checks share this machine's address)
  page.on('response', (r) => { if (r.status() === 429) limited.push(new URL(r.url()).pathname); });

  const extruded = (name, draw, depth) => {
    const part = P.newPart(name), sk = S.newSketch();
    draw(sk);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', depth });
    return part;
  };
  const roller = (r, name) => extruded(name, (sk) => S.addCircle(sk, [0, 0], r), 30);
  const plate = () => extruded('Plate', (sk) => S.addRect(sk, [-60, -40], [60, 40]), 10);
  const bore = () => extruded('Block', (sk) => { S.addRect(sk, [-25, -25], [25, 25]); S.addCircle(sk, [0, 0], 15); }, 30);
  const ball = (r) => {
    const part = P.newPart('Ball'), sk = S.newSketch();
    const ax = S.addLine(sk, [0, -r], [0, r]);
    S.addArc(sk, [0, 0], [0, -r], [0, r]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'revolve', { sketch: f.id, axis: ax.id, op: 'add', angle: 360 });
    return part;
  };

  const settle = () => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 250)); });
  const ready = (n) => page.waitForFunction((count) => { const p = window.partcraft; return p.asm && p.asmPlace && p.asmPlace.world.size === count && p.asm.instances.length === count && p.view.instances.length === count; }, n, { timeout: 60000 });
  async function openAsm(name, parts) {
    const asm = A.newAssembly(name);
    const ids = parts.map(([part, at, turn = 0]) => A.insertPart(asm, part, { place: V.matMul(V.translation(at), V.rotationAbout([0, 0, 0], [1, 0, 0], turn)) }).id);
    await pc(([text, file]) => window.partcraft.openText(text, file), [A.toJSON(asm), name + '.partcraft-asm.json']);
    await page.waitForFunction((n) => window.partcraft.asm?.name === n, name, { timeout: 60000 });
    await ready(parts.length);
    await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
    await settle();
    return ids;
  }
  const W = (id) => pc((i) => [...window.partcraft.asmPlace.world.get(i)], id);
  const axis = async (id) => { const m = await W(id); return { o: V.applyMat(m, [0, 15, 0]), d: V.norm(V.applyDir(m, [0, 1, 0])) }; };
  const centre = async (id) => V.applyMat(await W(id), [0, 0, 0]);
  const fromLine = (p, l) => { const w = V.sub(p, l.o); return V.len(V.sub(w, V.mul(l.d, V.dot(w, l.d)))); };
  const joints = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm.joints)));

  /** The first of the part's own points whose screen place really hits a face of the wanted kind on that part → { x, y }. */
  async function spot(id, points, type) {
    let s = null;   // the view may still be moving to fit: look again for a few seconds
    for (let k = 0; k < 12 && !(s = await spotNow(id, points, type))?.x; k++) await page.waitForTimeout(400);
    if (!s?.x) console.log('    no spot: ' + JSON.stringify(s));
    return s?.x ? s : null;
  }
  async function spotNow(id, points, type) {
    return page.evaluate(([inst, pts, kind]) => {
      const p = window.partcraft, v = p.view, r = v.canvas.getBoundingClientRect(), M = p.asmPlace.world.get(inst);
      const mul = (m, q) => [0, 1, 2, 3].map((i) => m[i] * q[0] + m[4 + i] * q[1] + m[8 + i] * q[2] + m[12 + i] * q[3]);
      v.camera.updateMatrixWorld();
      const why = { points: pts.length, offCanvas: 0, other: {} };
      for (const local of pts) {
        const w = mul(M, [...local, 1]), c = mul(v.camera.projectionMatrix.elements, mul(v.camera.matrixWorldInverse.elements, w));
        const x = r.left + (c[0] / c[3] + 1) / 2 * r.width, y = r.top + (1 - c[1] / c[3]) / 2 * r.height;
        if (document.elementFromPoint(x, y) !== v.canvas) { why.offCanvas++; continue; }
        const hit = v.pickAt(x, y, { planes: false, edges: false });
        if (hit?.inst !== inst) { const k = String(hit?.inst); why.other[k] = (why.other[k] || 0) + 1; continue; }
        const item = p.asm.instances.find((i) => i.id === inst), face = p.asmBuilds.get(item.part).faces[hit.face];
        if (face?.type === kind && (kind !== 'plane' || face.n[1] > 0.99)) return { x, y };
        else why.other['face ' + face?.type] = (why.other['face ' + face?.type] || 0) + 1;
      }
      return why;
    }, [id, points, type]);
  }
  const around = (r, ys) => ys.flatMap((y) => Array.from({ length: 36 }, (_, k) => [r * Math.cos(k * Math.PI / 18), y, r * Math.sin(k * Math.PI / 18)]));
  const onBall = (r) => Array.from({ length: 200 }, (_, k) => { const y = 1 - 2 * (k + 0.5) / 200, s = Math.sqrt(1 - y * y), a = k * 2.399963; return [r * s * Math.cos(a), r * y, r * s * Math.sin(a)]; });
  const onTop = () => { const out = []; for (const x of [-45, 45, -30, 30, 0, -55, 55]) for (const z of [25, 35, -25, 0, -35]) out.push([x, 10, z]); return out; };
  async function click(id, points, type, what) {
    const s = await spot(id, points, type);
    if (!s) throw new Error('no point of ' + what + ' can be clicked');
    await page.mouse.click(s.x, s.y);
    await settle();
  }
  const tangent = async (a, b, { inside = false } = {}) => {
    await page.click('.pc-tools [data-cmd="asm-tangent"]');
    await page.waitForSelector('[data-props] [data-tangent-inside]');
    if (inside) await page.click('[data-props] [data-tangent-inside] input, [data-props] label[data-tangent-inside]');
    await click(a[0], a[1], a[2], a[3]);
    await click(b[0], b[1], b[2], b[3]);
  };
  const typeIn = async (key, v) => {
    const n = page.locator(`[data-props] [data-joint-value="${key}"]`); await n.fill(String(v)); await n.press('Enter');
    await page.waitForFunction(([k, val]) => window.partcraft.asm.joints.some((j) => j[k] === val), [key, v], { timeout: 20000 });
    await settle();
  };
  const status = async () => (await h.statusText()).trim();

  // ---- 1: a roller drops onto the plate
  const [pl, ro, sm] = await openAsm('Roller on a plate', [[plate(), [0, 0, 0]], [roller(10, 'Roller'), [-10, 45, -5], 70], [roller(6, 'Small'), [30, 75, 0], 90]]);
  await page.click('.pc-tools [data-cmd="asm-tangent"]');
  ok((await page.getAttribute('.pc-tools [data-cmd="asm-tangent"]', 'aria-pressed')) === 'true' && /round face/i.test(await status()), 'Tangent in the toolbar: on, and asks for the round face');
  await click(pl, onTop(), 'plane', 'the plate top');
  ok((await joints()).length === 0 && /round face first/i.test(await status()), 'a flat face first is refused in words');
  await page.keyboard.press('Escape');
  await tangent([ro, around(10, [15, 8, 22]), 'cylinder', 'the roller'], [pl, onTop(), 'plane', 'the plate top']);
  let j = await joints();
  let a = await axis(ro);
  ok(j.length === 1 && j[0].type === 'tangent' && j[0].pair === 'cp' && near(a.o[1], 20, 1e-6) && near(a.d[1], 0, 1e-9), `1. round face, then the plate's top: the roller drops until it just touches (axis height ${a.o[1].toFixed(6)}, plate top 10, radius 10); ${await status()}`);
  const vals = await page.evaluate(() => ({ v: [...document.querySelectorAll('[data-props] [data-joint-value]')].map((e) => e.dataset.jointValue).join(), r: [...document.querySelectorAll('[data-props] [data-joint-range]')].map((e) => e.dataset.jointRange).join() }));
  ok(vals.v === 'dx,dy,roll,swing' && vals.r === 'dx,dy,roll', `the panel: a box and a slider for dx, dy and roll, and the axis direction (${vals.v})`);
  ok(await pc(() => !!document.querySelector('[data-tree], .pc-tree') && [...document.querySelectorAll('[data-joint]')].some((n) => /Tangent1/.test(n.textContent) && n.querySelector('.bi-record-circle'))), 'the joint list: Tangent1 with its own sign');
  await shot('tangent-1-roller');

  // ---- 2: drag, then type
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
  await settle();
  await page.click(`[data-inst="${ro}"]`);
  await settle();
  const before = await axis(ro), jb = (await joints())[0];
  const grab = await spot(ro, around(10, [15, 8, 22]), 'cylinder');
  await page.mouse.move(grab.x, grab.y); await page.mouse.down();
  let lowest = Infinity, highest = -Infinity;
  for (let k = 1; k <= 8; k++) { await page.mouse.move(grab.x + 14 * k, grab.y + 5 * k); await page.waitForTimeout(80); const y = (await axis(ro)).o[1]; lowest = Math.min(lowest, y); highest = Math.max(highest, y); }
  await page.mouse.up(); await settle();
  const after = await axis(ro), ja = (await joints())[0];
  ok(V.len(V.sub(after.o, before.o)) > 5 && near(lowest, 20, 1e-6) && near(highest, 20, 1e-6) && near(after.d[1], 0, 1e-9), `2. dragged: it slid ${V.len(V.sub(after.o, before.o)).toFixed(2)} mm over the plate (dx ${jb.dx || 0} → ${(ja.dx || 0).toFixed(3)}, roll ${jb.roll || 0} → ${(ja.roll || 0).toFixed(1)}°), never leaving or sinking (height ${lowest.toFixed(6)}…${highest.toFixed(6)})`);
  await shot('tangent-2-dragged');
  await page.click(`[data-joint="${ja.id}"]`);
  await page.waitForSelector('[data-props] [data-joint-value="dx"]');
  await typeIn('dx', 25);
  const x25 = (await axis(ro)).o; await typeIn('dx', 0); const x0 = (await axis(ro)).o;
  ok(near(V.len(V.sub(x25, x0)), 25, 1e-6) && near(x25[1], 20, 1e-6), 'a typed slide value: it goes there (25 mm from where 0 puts it), still touching');
  await typeIn('dy', 0);
  // undo and redo of a drag (the drag is one step)
  await pc(() => document.activeElement?.blur());
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Control+z'); await settle(); }
  const u = (await joints())[0];
  ok(near(u.dx || 0, ja.dx || 0, 1e-9), 'Undo steps back the typed values to where the drag left it');
  await page.keyboard.press('Control+z'); await settle();
  ok(near((await joints())[0].dx || 0, jb.dx || 0, 1e-9) && near((await axis(ro)).o[0], before.o[0], 1e-6), 'Undo again: the drag is undone');
  await page.keyboard.press('Control+y'); await settle();
  ok(near((await joints())[0].dx || 0, ja.dx || 0, 1e-9), 'Redo: the drag is back');
  await page.keyboard.press('Control+z'); await settle(); await page.keyboard.press('Control+z'); await settle();
  ok((await joints()).length === 0, 'Undo takes the joint itself away');
  await page.keyboard.press('Control+y'); await settle();
  ok((await joints()).length === 1 && near((await axis(ro)).o[1], 20, 1e-6), 'Redo makes it again, touching');
  // delete, undo
  await page.click(`[data-joint="${jb.id}"]`);
  await page.click('[data-props] button:has-text("Remove joint")');
  await settle();
  ok((await joints()).length === 0, 'Remove joint takes it away');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await joints()).length === 1, 'Undo brings the deleted joint back');

  // ---- 3: the diameter changes in the part
  await page.click(`[data-inst="${ro}"]`);
  await page.click('[data-props] button:has-text("Edit this part")');
  await page.waitForFunction(() => window.partcraft.part?.name === 'Roller', null, { timeout: 20000 });
  await pc(() => { const sk = window.partcraft.part.features.find((f) => f.type === 'sketch').sketch; sk.entities.find((e) => e.type === 'circle').r = 16; });
  await page.click('.pc-tools [data-cmd="asm-back"]');
  await page.waitForFunction((id) => { const p = window.partcraft; const i = p.asm?.instances.find((x) => x.id === id); return i && p.asmBuilds.get(i.part)?.stats?.bbox.max[0] > 15.9 && p.asmPlace?.world.get(id); }, ro, { timeout: 60000 });
  await settle();
  a = await axis(ro);
  ok(near(a.o[1], 26, 1e-6), `3. the roller's diameter changed to 32 in its part: after the rebuild it still touches (axis height ${a.o[1].toFixed(6)})`);

  // ---- 4: a second roller on the first
  await page.click(`[data-joint="${jb.id}"]`); await page.waitForSelector('[data-props] [data-joint-value="dx"]');
  await typeIn('dx', -5); await typeIn('dy', 0);
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
  await settle();
  await tangent([sm, around(6, [15, 8, 22]), 'cylinder', 'the small roller'], [ro, around(16, [15, 8, 22, 26, 4]), 'cylinder', 'the first roller']);
  j = await joints();
  const gap = async () => { const p = await axis(ro), q = await axis(sm); return [fromLine(q.o, p), Math.abs(V.dot(p.d, q.d))]; };
  let [d, par] = await gap();
  ok(j.length === 2 && j[1].pair === 'cc' && near(d, 22, 1e-6) && near(par, 1, 1e-9), `4. a second roller on the first: axes parallel and ${d.toFixed(6)} apart (16 + 6)`);
  await typeIn('along', 0); await typeIn('around', 0);
  const q0 = (await axis(sm)).o; await typeIn('around', 90); const q1 = (await axis(sm)).o, pa = await axis(ro);
  [d, par] = await gap();
  ok(near(V.dot(V.sub(q0, pa.o), V.sub(q1, pa.o)), 0, 1e-4) && near(d, 22, 1e-6) && near(par, 1, 1e-9), 'around 90: it travels a quarter way round the first; axes stay parallel');
  await shot('tangent-4-two-rollers');

  // ---- 7 (first part): the clash check
  await typeIn('around', -90);
  if ((await axis(sm)).o[1] < (await axis(ro)).o[1]) await typeIn('around', 90);
  await page.click('.pc-tools [data-cmd="asm-check"]');
  await page.waitForFunction(() => window.partcraft.clashes, null, { timeout: 30000 });
  let clashes = await pc(() => window.partcraft.clashes.map((c) => c.kind));
  ok(clashes.length === 2 && clashes.every((k) => k === 'touch'), `7. Clash check: both tangent pairs are reported as touching, not clashing (${clashes.join(', ')}); ${(await status()).slice(0, 120)}`);

  // ---- 8: save, reload, open
  const dl = page.waitForEvent('download');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+s');
  const got = await dl; const file = path.join(h.OUT, got.suggestedFilename()); await got.saveAs(file);
  const text = fs.readFileSync(file, 'utf8'), saved = JSON.parse(text), was = await joints(), wasSm = (await axis(sm)).o;
  ok(saved.version === 30 && saved.joints.length === 2 && saved.joints.every((q) => q.type === 'tangent'), '8. saved: file version 30 with both joints');
  await h.open();
  await pc(([t]) => window.partcraft.openText(t, 'Roller.partcraft-asm.json'), [text]);
  await ready(3); await settle();
  const back = await joints();
  ok(JSON.stringify(back) === JSON.stringify(was) && V.len(V.sub((await axis(sm)).o, wasSm)) < 1e-6 && near((await axis(ro)).o[1], 26, 1e-6), 'reloaded: the joints, their values and the places are back');

  // ---- 5: a pin in a bore; a fat one refused
  const [bk, pin, fat] = await openAsm('Pin in a bore', [[bore(), [0, 0, 0]], [roller(6, 'Pin'), [55, 20, 0]], [roller(20, 'Fat'), [-75, 0, 30]]]);
  const hole = around(15, [28, 24, 20, 15]);
  await tangent([fat, around(20, [15, 25, 5]), 'cylinder', 'the fat pin'], [bk, hole, 'cylinder', 'the bore'], { inside: true });
  ok((await joints()).length === 0 && /smaller/.test(await status()), `5. a pin larger than the bore, Inside ticked: refused in words: "${await status()}"`);
  await page.keyboard.press('Escape'); await settle();
  await tangent([pin, around(6, [15, 8, 22]), 'cylinder', 'the pin'], [bk, hole, 'cylinder', 'the bore'], { inside: true });
  j = await joints();
  const fromBore = async () => fromLine((await axis(pin)).o, { o: [0, 15, 0], d: [0, 1, 0] });
  ok(j.length === 1 && j[0].inside === true && near(await fromBore(), 9, 1e-6), `a pin in the larger bore, Inside: it touches the wall from inside (axes ${(await fromBore()).toFixed(6)} apart, 15 − 6)`);
  await typeIn('around', 135);
  ok(near(await fromBore(), 9, 1e-6), 'and travels round inside the bore');
  await typeIn('along', 0);
  await page.click('.pc-tools [data-cmd="asm-check"]');
  await page.waitForFunction(() => window.partcraft.clashes, null, { timeout: 30000 });
  clashes = await pc(([x, y]) => window.partcraft.clashes.filter((c) => [c.a, c.b].includes(x) && [c.a, c.b].includes(y)).map((c) => c.kind), [bk, pin]);
  ok(clashes.join() === 'touch', `the bore and the pin: touching, not clashing (${clashes.join()})`);
  await page.click(`[data-joint="${j[0].id}"]`);
  await page.click('[data-props] [data-tangent-inside] input, [data-props] label[data-tangent-inside]');
  await settle();
  const un = [(await joints())[0].inside, await fromBore(), await status()];
  if (un[0] || !near(un[1], 21, 1e-6)) console.log('    untick: ' + JSON.stringify(un) + ' panel ' + await page.evaluate(() => document.querySelector('[data-props] [data-tangent-inside]')?.outerHTML));
  ok(!(await joints())[0].inside && near(await fromBore(), 21, 1e-6), 'unticking Inside in the joint\'s panel puts it against the outside of the hole (15 + 6); one Undo step');
  await pc(() => document.activeElement?.blur());
  await page.keyboard.press('Control+z'); await settle();
  ok((await joints())[0].inside === true, 'Undo puts Inside back');
  await shot('tangent-5-pin');

  // ---- 6: a ball on the plate, made from the Joint panel's button
  const [pl2, bl] = await openAsm('Ball on a plate', [[plate(), [0, 0, 0]], [ball(12), [-15, 45, 10]]]);
  await page.click('.pc-tools [data-cmd="asm-joint"]');
  await page.click('[data-props] [data-joint-tangent]');
  await click(bl, onBall(12), 'sphere', 'the ball');
  await click(pl2, onTop(), 'plane', 'the plate top');
  j = await joints();
  let c = await centre(bl);
  ok(j.length === 1 && j[0].pair === 'sp' && near(c[1], 22, 1e-6), `6. a ball on the plate (Joint, then Tangent joint): centre ${c[1].toFixed(6)}, one radius above the top`);
  const c0 = c; const n0 = V.applyDir(await W(bl), [1, 0, 0]);
  await typeIn('dx', Math.round((j[0].dx || 0) + 20)); await typeIn('tiltX', 40); await typeIn('tiltY', 25); await typeIn('angle', 60);
  c = await centre(bl);
  ok(V.len(V.sub(c, c0)) > 5 && near(c[1], 22, 1e-6) && V.len(V.sub(V.applyDir(await W(bl), [1, 0, 0]), n0)) > 0.1, 'it slides and turns every way, touching');
  await pc(() => { window.partcraft.view.view('iso'); window.partcraft.view.fit?.(); });
  await page.click(`[data-inst="${bl}"]`); await settle();
  const g = await spot(bl, onBall(12), 'sphere'), b0 = await centre(bl);
  await page.mouse.move(g.x, g.y); await page.mouse.down();
  for (let k = 1; k <= 6; k++) { await page.mouse.move(g.x - 15 * k, g.y + 4 * k); await page.waitForTimeout(80); }
  await page.mouse.up(); await settle();
  c = await centre(bl);
  ok(V.len(V.sub(c, b0)) > 3 && near(c[1], 22, 1e-6), `dragged: the ball moved ${V.len(V.sub(c, b0)).toFixed(2)} mm and still touches`);
  await page.click('.pc-tools [data-cmd="asm-check"]');
  await page.waitForFunction(() => window.partcraft.clashes, null, { timeout: 30000 });
  clashes = await pc(() => window.partcraft.clashes.map((q) => q.kind));
  ok(clashes.join() === 'touch', `7. ball and plate: touching (${clashes.join()})`);
  await shot('tangent-6-ball');
  if (limited.length) console.log('  429 (rate limit) on: ' + [...new Set(limited)].join(', '));
  const own = h.problems.filter((p) => !/status of 429/.test(p));
  ok(own.length === 0, 'no console errors' + (own.length ? ': ' + own.join(' | ') : ''));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness({ ...cliArgs(), exact: process.env.PC_EXACT === '1' });
  try { await run(h); } catch (e) { await h.failed(e); }
  await h.finish();
}

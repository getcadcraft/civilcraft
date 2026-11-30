#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-fasten.mjs — 0.12 ORS4 build, lane fasten, ORS4.16 (log docs/0.12-sessions/ors4-fasten.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel: no OpenCascade).
 *   the Fasten button, a click in the 3D view, the window (sizes, series, refusals), placing, undo, save and open;
 *   a part that remembers how it mates: insert and click where it goes, drag by hand and let go near, drop its file on the view;
 *   remembering a hand-made joint; the Coped corner of a structural member.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-fasten.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeKit } from './test-ors4-fasten.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const TMP = path.join(REPO, 'tmp/ors4-fasten/browser');
fs.mkdirSync(TMP, { recursive: true });

async function makeFiles() {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const S = await import(DEV + 'sketch.js'), P = await import(DEV + 'part.js'), A = await import(DEV + 'assembly.js'), SP = await import(DEV + 'stdparts.js');
  const { plate, V } = await makeKit();
  const hole = (d) => ({ kind: 'simple', d, through: true });
  const write = (name, text) => { const f = path.join(TMP, name); fs.writeFileSync(f, text); return f; };
  const clamp = A.newAssembly('Clamp');
  A.insertPart(clamp, plate('Lower', 80, 80, 12, hole(11)).part);
  A.insertPart(clamp, plate('Upper', 60, 60, 8, hole(11)).part, { place: V.translation([0, 12, 0]) });
  const snap = A.newAssembly('Snap');
  A.insertPart(snap, plate('Base', 80, 80, 12, hole(9)).part);
  A.insertPart(snap, plate('Second', 60, 60, 6, hole(9)).part, { place: V.translation([110, 0, 0]) });
  const hand = A.newAssembly('Hand');
  const hb = A.insertPart(hand, plate('Base', 80, 80, 12, hole(11)).part);
  const col = plate('Collar', 20, 20, 4, hole(11));
  const hc = A.insertPart(hand, col.part, { place: V.translation([0, 12, 0]) });
  A.addJoint(hand, 'rigid', { inst: hb.id, plane: { kind: 'face', feature: 'f2', face: 'end' }, axis: { feature: 'f4', index: 0 } }, { inst: hc.id, plane: { kind: 'face', feature: 'f2', face: 'start' }, axis: { feature: 'f4', index: 0 } });
  A.insertPart(hand, plate('Far', 40, 40, 6, hole(11)).part, { place: V.translation([120, 0, 0]) });
  const frame = P.newPart('Frame');
  const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [500, 300]);
  const s = P.addFeature(frame, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
  P.addFeature(frame, 'member', { segs: r.lines.map((l) => ({ sketch: s.id, line: l })), section: 'W8X31', corner: 'butt' });
  return {
    clamp: write('clamp.partcraft-asm.json', A.toJSON(clamp)), snap: write('snap.partcraft-asm.json', A.toJSON(snap)), hand: write('hand.partcraft-asm.json', A.toJSON(hand)),
    screw: write('screw.partcraft.json', P.toJSON(SP.makeTemplate('iso4017', 'M8'))), frame: write('frame.partcraft.json', P.toJSON(frame)),
  };
}

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const files = await makeFiles();
  const settled = () => pc(() => window.partcraft.asmBuilt());
  const statusIs = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout: 30000 });
  const download = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download'), fn()]); const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); return f; };
  const openAsm = async (file) => { await h.open(); await pc(() => window.partcraft.built()); await pc(([t, n]) => window.partcraft.openText(t, n), [fs.readFileSync(file, 'utf8'), path.basename(file)]); await settled(); await page.waitForTimeout(250); };
  const asm = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.asm)));
  const at = (id) => pc((i) => window.partcraft.asmPlace.world.get(i).slice(12, 15), id);
  const props = () => page.textContent('[data-props]');
  const scr = (p) => pc((q) => { const v = window.partcraft.view, T = window.partcraft.host.THREE; v.camera.updateMatrixWorld(); const r = v.canvas.getBoundingClientRect(); const s = new T.Vector3(q[0], q[1], q[2]).project(v.camera); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; }, p);
  const clickAt = async (p) => { const [x, y] = await scr(p); await page.mouse.click(x, y); };
  const near = (a, b, e = 1e-3) => a.every((v, k) => Math.abs(v - b[k]) <= e);
  const dialog = () => page.textContent('.pc-dialog');
  const dialogBtn = (key) => page.click(`.pc-dialog button[data-key="${key}"]`);
  const okOff = () => page.isDisabled('.pc-dialog button[data-key="ok"]');
  const items = () => page.$$eval('[data-fasten-items] li', (l) => l.map((x) => x.textContent));
  const choose = (sel, v) => page.selectOption(sel, v);

  console.log('\n== ORS4.16 fasten a hole');
  await openAsm(files.clamp);
  ok(await page.isVisible('.pc-tools [data-cmd="asm-fasten"]'), 'the Assembly group has Fasten');
  await page.click('.pc-tools [data-cmd="asm-fasten"]');
  ok(/side the screw's head goes/.test(await props()) && await page.getAttribute('.pc-tools [data-cmd="asm-fasten"]', 'aria-pressed') === 'true', 'it asks for the hole, and says which side');
  await page.keyboard.press('Escape');
  ok(!(await page.$('[data-fasten-stop]')), 'Esc stops it');
  await page.click('.pc-tools [data-cmd="asm-fasten"]');
  await clickAt([12, 20, 4]);
  await page.waitForSelector('[data-fasten-dialog]');
  ok(JSON.stringify(await items()) === JSON.stringify(['ISO 7089 10', 'ISO 4017 M10 × 36', 'ISO 7089 10', 'ISO 4032 M10']), 'a click on the top face beside the hole: washer, M10 × 36 screw, washer, nut: ' + JSON.stringify(await items()));
  ok(/By the hole: M10/.test(await dialog()) && /Clamped: 20 mm/.test(await dialog()) && /Upper<1>: 8 mm/.test(await dialog()) && /Lower<1>: 12 mm/.test(await dialog()), 'the window lists the two parts and 20 mm clamped');
  ok(/not a standard's/.test(await dialog()) && /torque and hole clearance are not checked/.test(await dialog()), 'it says what is not checked');
  await shot('ors4-fasten-dialog');
  await choose('[data-fasten-size]', 'M12');
  ok(await okOff() && /larger than the narrowest hole/.test(await dialog()), 'M12 does not fit: said, and Place them is off');
  await choose('[data-fasten-size]', '');
  await choose('[data-fasten-series]', 'inch');
  ok((await items()).length === 2 && /3\/8-16 UNC/.test((await items())[0]) && /no inch washer/.test(await dialog()), 'inch: a 3/8 bolt and nut, and no washer, said: ' + JSON.stringify(await items()));
  await choose('[data-fasten-series]', 'metric');
  await page.uncheck('[data-fasten-nut-washer] input');
  ok((await items()).length === 3, 'a washer can be left out');
  await page.check('[data-fasten-nut-washer] input');
  await page.fill('[data-fasten-past]', '0'); await page.dispatchEvent('[data-fasten-past]', 'change');
  ok(/M10 × 35/.test((await items())[1]), 'nothing past the nut: the 35 mm screw');
  await page.fill('[data-fasten-past]', '2'); await page.dispatchEvent('[data-fasten-past]', 'change');
  await dialogBtn('ok');
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 6);
  await settled(); await page.waitForTimeout(200);
  await statusIs(/Placed ISO 7089 10/);
  let a = await asm();
  const byName = (re) => a.instances.filter((i) => re.test(i.name));
  const screw = byName(/ISO 4017/)[0], nut = byName(/ISO 4032/)[0];
  ok(a.joints.length === 4 && a.joints.every((j) => j.type === 'rigid') && near(await at(screw.id), [0, 22, 0]) && near(await at(nut.id), [0, -10.4, 0]), 'four joints; the screw sits on the washer and the nut under the other: ' + JSON.stringify([await at(screw.id), await at(nut.id)]));
  ok(!(await pc(() => window.partcraft.asmPlace.problems.filter((p) => !p.free).length)), 'no joint problem');
  await shot('ors4-fasten-placed');
  await page.click('.pc-tools [data-cmd="asm-check"]'); await settled();
  await page.waitForTimeout(400);
  ok(/Threaded fit|nterfer|clash/i.test(await page.textContent('[data-status]')), 'the clash check answers: ' + await page.textContent('[data-status]'));
  ok((await pc(() => (window.partcraft.clashes || []).filter((c) => c.kind === 'overlap').length)) === 0, 'the clash check finds no overlap');
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await asm()).instances.length === 2 && (await asm()).joints.length === 0, 'one undo takes them all out');
  await page.click('.pc-tools [data-cmd="redo"]'); await settled();
  // the same hole again, from the wall
  await page.click('.pc-tools [data-cmd="asm-fasten"]');
  await pc(() => { const w = window.partcraft; w.view.view('iso'); });
  const inst2 = (await asm()).instances[1].id;
  await pc((id) => { const w = window.partcraft; const b = w.asmBuilds.get(w.asm.instances.find((i) => i.id === id).part); const face = b.faces.findIndex((f) => f.type === 'cylinder'); w.asmFastenPick = { kind: 'face', inst: id, face, point: [5.5, 4, 0], normal: [-1, 0, 0], worldPoint: [5.5, 16, 0] }; }, inst2);
  await pc(() => window.partcraft.fasten.pick(window.partcraft.asmFastenPick));
  await page.waitForSelector('[data-fasten-dialog]');
  ok(await okOff() && /already has a fastener/.test(await dialog()), 'the filled hole is not filled twice (a pick on its wall)');
  await dialogBtn('cancel');
  const saved = await download(() => page.click('.pc-tools [data-cmd="save"]'));
  ok(JSON.parse(fs.readFileSync(saved, 'utf8')).version === 8, 'saved as assembly version 8');
  await openAsm(saved);
  ok((await asm()).instances.length === 6 && near(await at(screw.id), [0, 22, 0]), 'opened again with everything in place');

  console.log('\n== ORS4.16 a part that remembers how it mates');
  await openAsm(files.snap);
  await page.setInputFiles('[data-insert-file]', files.screw);
  await page.waitForFunction(() => window.partcraft.asm.instances.length === 3);
  await page.waitForFunction(() => window.partcraft.fasten.mode?.kind === 'place', null, { timeout: 20000 });
  ok(/remembers how it mates/.test(await props()), 'inserted: it asks where it goes');
  await page.waitForTimeout(250);
  await clickAt([110 + 10, 6, 5]);
  await page.waitForFunction(() => window.partcraft.asm.joints.length === 1, null, { timeout: 20000 });
  await settled();
  a = await asm();
  const s1 = a.instances[2].id;
  ok(near(await at(s1), [110, 6, 0]), 'a click on the second plate beside its hole: the screw snaps in, joined: ' + JSON.stringify(await at(s1)));
  await statusIs(/snapped to Second<1>/);
  ok(/Goes into a hole of 7\.999 to 9\.999 mm/.test(await props()) && /M8 tapped hole/.test(await props()) && /joined already/.test(await props()), 'its panel says what it accepts');
  await shot('ors4-mate-snapped');
  // a copy: Snap to the nearest from the panel
  await page.click('.pc-tools [data-cmd="asm-insert-copy"]');
  await page.waitForFunction(() => window.partcraft.fasten.mode?.kind === 'place', null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await statusIs(/stays where it is/);
  const s2 = (await asm()).instances[3].id;
  await page.click(`[data-tree] [data-inst="${s2}"]`);
  ok(/free places? in this assembly/.test(await props()), 'Esc leaves it where it is; its panel counts the free places');
  await page.click('[data-mate-snap]');
  await page.waitForFunction(() => window.partcraft.asm.joints.length === 2);
  await settled();
  ok(!near(await at(s2), [110, 6, 0]), 'Snap to the nearest takes a free place, not the used one: ' + JSON.stringify(await at(s2)));
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await asm()).joints.length === 1, 'one undo');
  // drag by hand and let go near the first plate's hole: typed move first brings it near, then the gizmo is dragged a little
  await page.click(`[data-tree] [data-inst="${s2}"]`);
  const cur = await at(s2);
  for (const [k, ax] of ['x', 'y', 'z'].entries()) await page.fill(`[data-move="${ax}"]`, String([-10, 18, 0][k] - cur[k]));
  await page.click('[data-move-go]'); await settled();
  ok((await asm()).joints.length === 1, 'a typed move does not snap');
  await page.click(`[data-tree] [data-inst="${s2}"]`);
  await page.click('[data-drag-move]');
  await page.waitForTimeout(250);
  const g = await pc((id) => {
    const v = window.partcraft.view, cam = v.camera, T = window.partcraft.host.THREE;
    const o = v.instances.find((x) => x.id === id);
    const bb = new T.Box3().setFromBufferAttribute(o.batch.mesh.geometry.attributes.position).applyMatrix4(new T.Matrix4().fromArray(o.matrix));
    const c = bb.getCenter(new T.Vector3());
    const factor = (cam.top - cam.bottom) / cam.zoom * 0.9 / 4;
    const r = v.canvas.getBoundingClientRect();
    const sp = (p) => { const s = p.clone().project(cam); return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height]; };
    const a2 = sp(c.clone().add(new T.Vector3(0.4 * factor, 0, 0))), b2 = sp(c.clone().add(new T.Vector3(0.4 * factor + 40, 0, 0)));
    return { a: a2, b: b2 };
  }, s2);
  const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
  await page.mouse.move(g.a[0], g.a[1]);
  await page.waitForTimeout(50);
  await page.mouse.down();
  for (let k = 1; k <= 6; k++) await page.mouse.move(g.a[0] + (g.b[0] - g.a[0]) / len * 3 * k, g.a[1] + (g.b[1] - g.a[1]) / len * 3 * k);
  await page.mouse.up();
  await page.waitForFunction(() => window.partcraft.asm.joints.length === 2, null, { timeout: 20000 });
  await settled();
  ok(near(await at(s2), [0, 12, 0]), 'dragged by hand and let go near the first plate\'s hole: it snaps there: ' + JSON.stringify(await at(s2)));
  await page.click('.pc-tools [data-cmd="undo"]'); await settled();
  ok((await asm()).joints.length === 1 && near(await at(s2), [-10, 18, 0]), 'the drag and the snap are one undo step');
  // drop the part's file on the view
  await openAsm(files.snap);
  const [dx, dy] = await scr([10, 12, 5]);
  await pc(([text, x, y]) => {
    const dt = new DataTransfer(); dt.items.add(new File([text], 'screw.partcraft.json', { type: 'application/json' }));
    document.querySelector('[data-stage]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }, [fs.readFileSync(files.screw, 'utf8'), dx, dy]);
  await page.waitForFunction(() => window.partcraft.asm?.joints.length === 1, null, { timeout: 30000 });
  await settled();
  a = await asm();
  ok(a.instances.length === 3 && near(await at(a.instances[2].id), [0, 12, 0]), 'a screw file dropped on the plate comes in and snaps into its hole: ' + JSON.stringify(await at(a.instances[2].id)));
  await shot('ors4-mate-dropped');

  console.log('\n== ORS4.16 remembering a joint made by hand');
  await openAsm(files.hand);
  a = await asm();
  await page.click(`[data-tree] [data-joint="${a.joints[0].id}"]`);
  await page.click('[data-mate-remember-side="b"]');
  await statusIs(/now remembers this mate/);
  const collar = a.instances[1], far = a.instances[2];
  ok((await asm()).parts[collar.part].part.mate?.into === 'hole', 'Remember on the collar: the part carries the rule');
  await page.click(`[data-tree] [data-inst="${collar.id}"]`);
  ok(/Goes into a hole of 10\.95 to 11\.05 mm/.test(await props()), 'its panel shows the sizes');
  await page.fill('[data-mate-max]', '10'); await page.dispatchEvent('[data-mate-max]', 'change');
  await statusIs(/cannot be less/);
  ok(true, 'a largest below the smallest is refused');
  await page.click(`[data-tree] [data-inst="${collar.id}"]`);
  await page.click('.pc-tools [data-cmd="asm-insert-copy"]');
  await page.waitForFunction(() => window.partcraft.fasten.mode?.kind === 'place', null, { timeout: 20000 });
  await page.waitForTimeout(250);
  await clickAt([120 + 12, 6, 8]);
  await page.waitForFunction(() => window.partcraft.asm.joints.length === 2, null, { timeout: 20000 });
  await settled();
  a = await asm();
  ok(near(await at(a.instances[3].id), [120, 6, 0]) && a.joints[1].a.inst === far.id, 'a copy of the collar goes onto the other plate\'s hole: ' + JSON.stringify(await at(a.instances[3].id)));

  console.log('\n== ORS4.16 coped corners on a structural member');
  await h.open(); await pc(() => window.partcraft.built());
  await pc((t) => window.partcraft.openText(t, 'frame.partcraft.json'), fs.readFileSync(files.frame, 'utf8'));
  await h.built();
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features[1].id));
  const before = await pc(() => window.partcraft.regen.stats.volume);
  const corners = await page.$$eval('[data-props] select', (s) => s.map((x) => [...x.options].map((o) => o.textContent)).find((o) => o.includes('Butt')));
  ok(JSON.stringify(corners) === '["Mitred","Butt","Coped (cut to fit)"]', 'Corners offers Mitred, Butt and Coped: ' + JSON.stringify(corners));
  const sel = page.locator('[data-props] select').filter({ hasText: 'Coped' });
  await sel.selectOption('cope');
  await h.built();
  const after = await pc(() => ({ v: window.partcraft.regen.stats.volume, s: window.partcraft.regen.results.get(window.partcraft.part.features[1].id).status }));
  ok(after.s === 'ok' && after.v > before + 1000, `coped: built, the webs reach in between the flanges (${Math.round(before)} → ${Math.round(after.v)} mm³)`);
  ok(/fit/i.test(await props()), 'the cut list says cut to fit');
  await shot('ors4-cope');
  ok(!h.problems.filter((p) => !/Failed to load resource/.test(p)).length, 'no page errors: ' + h.problems.join(' | '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-fasten/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

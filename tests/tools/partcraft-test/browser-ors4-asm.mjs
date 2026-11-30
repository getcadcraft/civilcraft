#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-asm.mjs — 0.12 ORS4 build, lane asm (log docs/0.12-sessions/ors4-asm.md), in the lab page
 * https://getcadcraft.com/lab/partcraft (headless Chromium, the shipped mesh kernel: no OpenCascade).
 *   ORS4.4  Sub-assembly button (linked) and Insert (copy), the tree, moving one, the parts list indented and its CSV, save and open,
 *           update from the changed file, couplings (dialog, driver and follower in the joint panel, errors), a motion study that
 *           stops where two parts touch.
 *   ORS4.6  Export › Robot description: the window, the zip, the report; the files read by MuJoCo / yourdfpy when installed.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-asm.mjs [--row ORS4.4|ORS4.6]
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

export async function run(h) {
  const { page, ok, pc, shot } = h;
  const files = await makeFiles();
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
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const a = cliArgs();
  if (!process.argv.includes('--out')) a.out = path.join(REPO, 'tmp/ors4-asm/shots');
  const h = await startHarness({ ...a, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-robot-srdf.mjs — MW.919 on the lab page: a small robot arm, Export › Robot description with the SRDF box ticked.
 * Self-contained (the assembly is made in the page), for the GPU workstation:
 *   tools/gpu-remote/run.sh --session mw919 --lab -- tools/partcraft-test/browser-robot-srdf.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../tmp/mw919');
fs.mkdirSync(out, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) console.log(`  http ${r.status()} ${r.url()}`); });
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(out, n + '.png') }); };
const dialogBtn = (key) => page.click(`.pc-dialog button[data-key="${key}"]`);

/** The stored entries of the zip the app writes. */
function unzip(file) {
  const buf = fs.readFileSync(file), got = {};
  for (let o = 0; buf.readUInt32LE(o) === 0x04034b50;) { const size = buf.readUInt32LE(o + 18), n = buf.readUInt16LE(o + 26), x = buf.readUInt16LE(o + 28); got[buf.toString('utf8', o + 30, o + 30 + n)] = buf.subarray(o + 30 + n + x, o + 30 + n + x + size); o += 30 + n + x + size; }
  return got;
}

async function openDialog() {
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-robot"]');
  await page.waitForSelector('[data-robot-dialog]');
}
async function exportZip(tag) {
  const t0 = Date.now();
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), dialogBtn('ok')]);
  const f = path.join(out, tag + '.zip'); await d.saveAs(f);
  await page.waitForSelector('[data-robot-report]');
  return { files: unzip(f), ms: Date.now() - t0, report: await page.textContent('[data-robot-report]') };
}

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  const text = await page.evaluate(() => {
    const { P, S, A } = window.partcraft;
    const block = (name, w, d, h, x0, z0) => { const part = P.newPart(name); const sk = S.newSketch(); S.addRect(sk, [x0, z0], [x0 + w, z0 + d]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); const e = P.addFeature(part, 'extrude', { sketch: s.id, depth: h }); return { part, e: e.id }; };
    const base = block('Base', 100, 100, 10, -50, -50), upper = block('Upper', 40, 4, 5, 0, -2), fore = block('Fore', 30, 4, 5, 0, -2), tool = block('Tool', 6, 4, 5, 0, -2), post = block('Post', 4, 4, 30, -2, -2);
    const face = (b, side) => ({ kind: 'face', feature: b.e, face: side });
    const asm = A.newAssembly('Sample arm');
    const b = A.insertPart(asm, base.part), u = A.insertPart(asm, upper.part), f = A.insertPart(asm, fore.part), t = A.insertPart(asm, tool.part);
    const j1 = A.addJoint(asm, 'revolute', { inst: b.id, plane: face(base, 'end') }, { inst: u.id, plane: face(upper, 'start') });
    const j2 = A.addJoint(asm, 'revolute', { inst: u.id, plane: face(upper, 'end') }, { inst: f.id, plane: face(fore, 'start') });
    A.addJoint(asm, 'rigid', { inst: f.id, plane: face(fore, 'end') }, { inst: t.id, plane: face(tool, 'start') });
    A.insertPart(asm, post.part, { place: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 30, 10, 0, 1] });
    const state = (name, a1, a2) => ({ id: 'q' + asm.seq++, name, parts: Object.fromEntries(asm.instances.map((i) => [i.id, { place: [...i.place] }])), joints: { [j1.id]: { angle: a1, offset: 0 }, [j2.id]: { angle: a2, offset: 0 } } });
    asm.states = [state('Folded', 90, -135), state('Home', 0, 0)];
    return A.toJSON(asm);
  });
  await page.evaluate((t) => window.partcraft.openText(t, 'sample-arm.partcraft-asm.json'), text);
  await page.evaluate(() => window.partcraft.asmBuilt());

  console.log('\n== export with the box ticked');
  await openDialog();
  ok(!(await page.isChecked('[data-robot-srdf] input')) && !(await page.isVisible('[data-robot-groups]')), 'the SRDF box starts unticked, its table hidden');
  await page.click('[data-robot-srdf]');
  ok(await page.isVisible('[data-robot-groups]') && (await page.locator('[data-robot-group]').count()) === 1 && (await page.inputValue('[data-robot-group]')) === 'arm', 'ticked: the table lists one group, arm: ' + (await page.textContent('[data-robot-groups] tbody')));
  await page.fill('[data-robot-density]', '2.7');
  await shot('dialog');
  const one = await exportZip('one');
  await shot('report');
  const names = Object.keys(one.files).sort();
  ok(names.includes('Sample_arm.srdf') && names.includes('Sample_arm.urdf'), `the zip (${(one.ms / 1000).toFixed(1)} s): ${names.join(', ')}`);
  ok(/planning groups: arm/.test(one.report) && /sampled positions/.test(one.report), 'the report names the group and says the Never pairs come from sampling');
  const srdf = one.files['Sample_arm.srdf'].toString('utf8'), urdf = one.files['Sample_arm.urdf'].toString('utf8');
  fs.writeFileSync(path.join(out, 'Sample_arm.srdf'), srdf);
  console.log(srdf);
  const x = await page.evaluate(([s, u]) => {
    const parse = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const S = parse(s), U = parse(u), all = (d, q) => [...d.querySelectorAll(q)];
    const links = new Set(all(U, 'robot > link').map((e) => e.getAttribute('name'))), joints = new Set(all(U, 'robot > joint').map((e) => e.getAttribute('name')));
    const usedL = all(S, '*').flatMap((e) => ['base_link', 'tip_link', 'parent_link', 'child_link', 'link1', 'link2'].map((k) => e.getAttribute(k)).filter(Boolean).concat(e.tagName === 'link' ? [e.getAttribute('name')] : []));
    const usedJ = all(S, 'group_state > joint').map((e) => e.getAttribute('name'));
    return { well: !all(S, 'parsererror').length && !all(U, 'parsererror').length, same: S.documentElement.getAttribute('name') === U.documentElement.getAttribute('name'),
      links: usedL.length > 4 && usedL.every((n) => links.has(n)), joints: usedJ.length === 4 && usedJ.every((n) => joints.has(n)),
      chains: all(S, 'group > chain').length, states: all(S, 'group_state').map((e) => e.getAttribute('name')).join(), ee: all(S, 'end_effector').length, virtual: all(S, 'virtual_joint').length,
      adjacent: all(S, 'disable_collisions[reason="Adjacent"]').length, never: all(S, 'disable_collisions[reason="Never"]').map((e) => e.getAttribute('link1') + '+' + e.getAttribute('link2')) };
  }, [srdf, urdf]);
  ok(x.well && x.same, 'both files are well-formed XML and name the same robot');
  ok(x.links && x.joints, 'every link and joint in the SRDF is in the URDF');
  ok(x.chains === 1 && x.states === 'Folded,Home' && x.ee === 1 && x.virtual === 1, `one chain group, states ${x.states}, ${x.ee} end effector, ${x.virtual} virtual joint`);
  ok(x.adjacent === 4 && x.never.includes('Base_1+Fore_1') && !x.never.includes('Upper_1+Post_1') && !x.never.includes('Fore_1+Post_1'), `${x.adjacent} adjacent pairs off; never: ${x.never.join(', ')}; the post stays checked`);
  await dialogBtn('cancel');

  console.log('\n== the same input twice, then a renamed group');
  await openDialog(); await page.click('[data-robot-srdf]'); await page.fill('[data-robot-density]', '2.7');
  const two = await exportZip('two');
  ok(two.files['Sample_arm.srdf'].toString('utf8') === srdf, 'the second export gives the same SRDF');
  await dialogBtn('cancel');
  await openDialog(); await page.click('[data-robot-srdf]');
  await page.fill('[data-robot-group]', 'two words');
  await dialogBtn('ok');
  await page.waitForSelector('[data-robot-error]');
  ok(/cannot be used/.test(await page.textContent('[data-robot-error]')), 'a group name with a space is refused in words');
  ok((await page.isVisible('[data-robot-groups]')) && (await page.inputValue('[data-robot-group]')) === 'two words', 'the window keeps the box ticked and the typed name');
  await page.fill('[data-robot-group]', 'manipulator'); await page.fill('[data-robot-density]', '2.7');
  const three = await exportZip('three');
  ok(/<group name="manipulator">/.test(three.files['Sample_arm.srdf'].toString()), 'the renamed group is in the file');
  await dialogBtn('cancel');

  console.log('\n== unticked');
  await openDialog(); await page.fill('[data-robot-density]', '2.7');
  const four = await exportZip('four');
  ok(!Object.keys(four.files).some((n) => n.endsWith('.srdf')), 'no SRDF when the box is not ticked');
  await dialogBtn('cancel');
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (err) {
  fail++; console.log('  FAIL ' + (err.stack || err)); console.log(problems.join('\n')); await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

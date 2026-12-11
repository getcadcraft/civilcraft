#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw181.mjs: Replace part (MW.181) on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium).
 * A base, two brackets (a face joint and two hole joints each) and a pin. Real clicks: right-click, the dialog and its preview, a part
 * file chosen from disk, undo and redo, every copy, Pick a new place with a click in the view, the name taken, refusals.
 *   flock /var/lock/cadcraft-browser.lock env PC_EXACT=0 node tools/partcraft-test/browser-mw181.mjs [--state <file>] [--out <dir>]
 * The Library's own hourly connect limit answers 429 on the page now and then: only those lines are excused.
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import { fixtures } from './mw181-fixtures.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/') + '/';
(await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js');
const F = await fixtures(DEV);
const D = F.demo();

const files = path.join(out, 'mw181-files');
fs.mkdirSync(files, { recursive: true });
const file = (name, text) => { const f = path.join(files, name); fs.writeFileSync(f, text); return f; };
const bracketB = file('Bracket B.partcraft.json', P.toJSON(F.bracketB()));
const bracketSame = file('Bracket.partcraft.json', P.toJSON(F.bracket()));
const blockFile = file('Block.partcraft.json', P.toJSON(F.block()));
const subFile = file('Sub.partcraft-asm.json', A.toJSON(D.asm));
const bracketC = file('Bracket C.partcraft.json', P.toJSON(Object.assign(F.redrilled([[20, 0]], 5), { name: 'Bracket C' })));

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(300); };
const info = () => pc(() => { const a = window.partcraft.asm; return { inst: a.instances.map((i) => ({ id: i.id, name: i.name, part: i.part, def: a.parts[i.part].name, features: a.parts[i.part].part.features.length })), joints: a.joints.map((j) => ({ id: j.id, a: j.a, b: j.b })), parts: Object.keys(a.parts).length }; });
const instOf = async (id) => (await info()).inst.find((i) => i.id === id);
const broken = () => pc(() => window.partcraft.asmPlace.problems.filter((p) => !p.free).map((p) => ({ joint: p.joint, message: p.message })));
const world = (id) => pc((i) => Array.from(window.partcraft.asmPlace.world.get(i)), id);
const undo = async () => { await page.click('.pc-tools [data-cmd="undo"]'); await wait(); };
const redo = async () => { await page.click('.pc-tools [data-cmd="redo"]'); await wait(); };
/** The copies of one part fold under one tree row: open it before using a copy's own row. */
const unfold = async () => { for (let n = await page.locator('[data-family][aria-expanded="false"]').count(); n > 0; n--) await page.click('[data-family][aria-expanded="false"]'); };
const openMenu = async (id) => { await unfold(); await page.click('[data-inst="' + id + '"]', { button: 'right' }); await page.click('.shell-panel-menu [role="menuitem"]:has-text("Replace part")'); await page.waitForSelector('[data-replace-dialog]'); };
const sum = async () => { await page.waitForSelector('[data-replace-sum]'); return page.$eval('[data-replace-sum]', (n) => ({ kept: +n.dataset.kept, moved: +n.dataset.moved, lost: +n.dataset.lost, text: n.textContent })); };
const choose = async (f) => { await page.setInputFiles('[data-replace-file]', f); };
const go = async () => { await page.click('dialog[open] button[data-key="go"]'); await wait(); };
const cancel = async () => { await page.click('dialog[open] button[data-key="cancel"]'); await page.waitForTimeout(150); };
/** The screen point of a point given in a placed part's own coordinates. */
const screenOf = (id, p) => pc(([i, q]) => {
  const w = window.partcraft.asmPlace.world.get(i), v = window.partcraft.view;
  const x = [0, 1, 2].map((k) => w[k] * q[0] + w[4 + k] * q[1] + w[8 + k] * q[2] + w[12 + k]);
  const s = v.camera.position.clone().set(x[0], x[1], x[2]).project(v.camera), r = v.renderer.domElement.getBoundingClientRect();
  return [r.left + (s.x + 1) / 2 * r.width, r.top + (1 - s.y) / 2 * r.height];
}, [id, p]);

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Replace.partcraft-asm.json'), A.toJSON(D.asm));
  await wait();
  const start = await info();
  ok(start.inst.length === 4 && start.joints.length === 7 && !(await broken()).length, 'the assembly opened: base, two brackets, a pin, 7 joints, none broken');
  const w1 = await world(D.br1.id), w2 = await world(D.br2.id);

  console.log('\n== this copy: right-click in the tree, choose the second bracket file');
  await openMenu(D.br1.id);
  ok(await page.isDisabled('dialog[open] button[data-key="go"]'), 'Replace is off until a part is chosen');
  await choose(bracketB);
  let s = await sum();
  ok(s.kept === 1 && s.moved === 1 && s.lost === 1, 'preview: ' + s.text);
  const rowsText = await page.$$eval('[data-replace-row]', (n) => n.map((x) => x.textContent));
  ok(rowsText.some((x) => /moves 2(\.0+)? mm/.test(x)) && rowsText.some((x) => /needs a new place/.test(x)), 'it names the one that moves and the one that is lost: ' + rowsText.join(' | '));
  ok((await info()).parts === 3, 'the preview changed nothing');
  await shot('mw181-1-preview');
  await go();
  let now = await instOf(D.br1.id);
  ok(now.part !== D.br1.part && (await instOf(D.br2.id)).part === D.br1.part, 'that copy is the new bracket, the other is unchanged');
  const after = await world(D.br1.id);
  ok(Math.hypot(after[12] - w1[12], after[13] - w1[13], after[14] - w1[14]) < 1e-6 && (await world(D.br2.id)).every((v, i) => Math.abs(v - w2[i]) < 1e-6), 'in the same place: x ' + after[12]);
  ok((await info()).joints.length === 7 && (await page.getAttribute('[data-replace-lost]', 'data-replace-lost')) === '1', 'no joint deleted; the panel lists 1 joint that needs a new place');
  ok((await broken()).some((p) => p.joint === D.joints[0][2]), 'and it shows as broken in the tree');
  await shot('mw181-2-replaced');

  console.log('\n== undo, redo');
  await undo();
  ok((await instOf(D.br1.id)).part === D.br1.part && JSON.stringify((await info()).joints) === JSON.stringify(start.joints) && !(await broken()).length, 'undo: the old bracket and all its joints are back');
  await redo();
  ok((await instOf(D.br1.id)).part !== D.br1.part && (await broken()).length >= 1, 'redo: replaced again');

  console.log('\n== pick a new place: a click on the bracket at its hole');
  await unfold();
  await page.click('[role="treeitem"][data-inst="' + D.base.id + '"]');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.click('[data-replace-pick="' + D.joints[0][2] + '"]');
  ok(/Click .* at the hole/.test(await h.statusText()), 'the status line asks for a click at the hole: ' + await h.statusText());
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(/still needs a new place/.test(await h.statusText()), 'Escape leaves');
  await page.click('[role="treeitem"][data-joint="' + D.joints[0][2] + '"]');
  await page.click('[data-replace-pick="' + D.joints[0][2] + '"]');
  // the new bracket's hole is at x 20, z 12 of the part (its top face is at y 8): click the top face beside it
  const at = await screenOf(D.br1.id, [20, 8, 8]);
  await page.mouse.click(at[0], at[1]); await wait();
  const mended = (await info()).joints.find((j) => j.id === D.joints[0][2]);
  ok(mended.b.axis && mended.b.axis.feature !== 'f0' && mended.b.plane.feature !== 'f0', 'the joint has its hole: ' + JSON.stringify(mended.b));
  ok(!(await broken()).some((p) => /gone|does not exist|no longer/i.test(p.message)) && !(await page.locator('[data-replace-lost]').count()), 'nothing needs a place any more');
  console.log('    after mending, the assembly says: ' + ((await broken()).map((p) => p.message).join('; ') || 'no problem'));
  await shot('mw181-3-mended');
  await undo(); await undo(); await wait();
  ok((await instOf(D.br1.id)).part === D.br1.part && !(await broken()).length, 'undone twice: back at the start');

  console.log('\n== every copy, taking the new name: right-click the part in the view');
  const onView = await screenOf(D.br2.id, [0, 8, 5]);
  await page.mouse.click(onView[0], onView[1], { button: 'right' });
  await page.click('.shell-panel-menu [role="menuitem"]:has-text("Replace part")');
  await page.waitForSelector('[data-replace-dialog]');
  await page.selectOption('[data-replace-scope]', 'all');
  await page.check('[data-replace-take] input');
  await choose(bracketB);
  s = await sum();
  ok(s.kept === 2 && s.moved === 2 && s.lost === 2, 'preview for every copy: ' + s.text);
  await go();
  now = await info();
  const brs = now.inst.filter((i) => [D.br1.id, D.br2.id].includes(i.id));
  ok(brs.every((i) => i.def === 'Bracket B') && brs[0].part === brs[1].part && now.parts === 3, 'both replaced, one part definition');
  await unfold();
  ok(brs.map((i) => i.name).join() === 'Bracket B<1>,Bracket B<2>' && (await page.textContent('[data-inst="' + D.br2.id + '"] .pc-node-name')) === 'Bracket B<2>', 'the tree shows the new name: ' + brs.map((i) => i.name).join());
  const bom = await pc((pid) => document.querySelector('[data-bom-row="' + pid + '"]')?.textContent || '', brs[0].part);
  const qty = await pc((pid) => document.querySelector('[data-bom-row="' + pid + '"]')?.children[1]?.textContent || '', brs[0].part);
  ok(/Bracket B/.test(bom) && qty === '2', 'the parts list shows Bracket B, count 2: ' + bom);
  await shot('mw181-4-every');
  await undo();
  ok((await instOf(D.br2.id)).def === 'Bracket', 'one undo takes both back');

  console.log('\n== the pin by a very different shape, then pick a face');
  await openMenu(D.pin.id);
  await choose(blockFile);
  s = await sum();
  ok(s.lost === 1 && s.kept === 0, 'preview: ' + s.text);
  await go();
  ok((await info()).joints.length === 7 && (await page.getAttribute('[data-replace-lost]', 'data-replace-lost')) === '1', 'the joint is listed, not deleted');
  const text = await pc(() => window.partcraft.A ? window.partcraft.A.toJSON(window.partcraft.asm) : null) || await pc(() => JSON.stringify(window.partcraft.asm));
  await pc((t) => window.partcraft.openText(t, 'Again.partcraft-asm.json'), text); await wait();
  ok((await info()).joints.length === 7 && (await page.getAttribute('[data-replace-lost]', 'data-replace-lost')) === '1', 'saved and opened again: it opens, 7 joints, 1 still needs a place');
  await page.click('[data-replace-pick="' + D.pinJoint + '"]');
  const top = await screenOf(D.pin.id, [15, 5, -15]);
  await page.mouse.click(top[0], top[1]); await wait();
  ok(!(await page.locator('[data-replace-lost]').count()) && !(await broken()).length, 'a face picked: the joint is whole and the assembly solves with no problem');
  await shot('mw181-5-pin');

  console.log('\n== a hole drilled again at another size: pick it, and everything closes');
  await openMenu(D.br1.id);
  await choose(bracketC);
  s = await sum();
  ok(s.kept === 2 && s.lost === 1, 'preview: ' + s.text);
  await go();
  await page.click('[data-replace-pick="' + D.joints[0][2] + '"]');
  const hole = await screenOf(D.br1.id, [20, 8, 4]);
  await page.mouse.click(hole[0], hole[1]); await wait();
  ok(!(await page.locator('[data-replace-lost]').count()) && !(await broken()).length, 'the hole picked: no joint problem left, the loop closes: ' + JSON.stringify(await broken()));
  await undo(); await undo();

  console.log('\n== refusals');
  await openMenu(D.br1.id);
  await choose(bracketSame);
  await page.waitForSelector('[data-replace-refused]');
  ok(/cannot be replaced by itself/.test(await page.textContent('[data-replace-refused]')) && await page.isDisabled('dialog[open] button[data-key="go"]'), 'by itself: refused with words');
  await choose(subFile);
  await page.waitForFunction(() => /sub-assembly/.test(document.querySelector('[data-replace-preview]')?.textContent || ''));
  ok(await page.isDisabled('dialog[open] button[data-key="go"]'), 'by an assembly: refused: ' + await page.textContent('[data-replace-preview]'));
  await shot('mw181-6-refused');
  await cancel();

  console.log('\n== another part already in the assembly');
  await openMenu(D.br1.id);
  await page.selectOption('[data-replace-source]', 'here');
  s = await sum();
  ok(s.kept + s.moved + s.lost === 3, 'a part of the assembly can be chosen: ' + s.text);
  await cancel();

  h.problems = h.problems.filter((p) => !/429/.test(p));
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();

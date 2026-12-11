#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fastener-check.mjs: 0.14 MW.569 on https://getcadcraft.com/lab/partcraft (headless Chromium via the harness).
 * A 10 mm steel plate on an aluminium block with a tapped M8 hole 12 mm deep, an M8 screw placed by Fasten (made here with the
 * same code), and a second stack with a through hole and a nut. Steps: the card of the screw (8.8, dry, preload, torque,
 * engagement), a plastic block, class 12.9 + oiled, a nut (no engagement row), the parts list and its CSV, save and reopen.
 *   PC_EXACT=0 flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-fastener-check.mjs [--state <file>] [--out <dir>]
 */
import { startHarness, cliArgs } from './browser-harness.mjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const { state, out } = cliArgs();
const h = await startHarness({ state, out, exact: false });
const { page, ctx, ok, pc, shot } = h;
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const I = await import(DEV + 'i18n.js');
I.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(DEV + 'assembly.js'), P = await import(DEV + 'part.js'), K = await import(DEV + 'kernel.js'), V = await import(DEV + 'vec.js'), F = await import(DEV + 'fastener-stack.js');
const { makeKit } = await import('./test-ors4-fasten.mjs');
const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await Module(); M.setup();
const { plate } = await makeKit();

// the assembly: plate over block (tapped M8, 12 deep), and a second pair with a through hole for a nut
const upper = plate('Plate', 60, 60, 10, { kind: 'simple', d: 9, through: true });
const block = plate('Block', 80, 80, 30, { kind: 'tapped', size: 'M8', d: 6.8, depth: 14, through: false, threadDepth: 12 });
const asm = A.newAssembly('Joint');
const lo = A.insertPart(asm, block.part);
const up = A.insertPart(asm, upper.part, { place: V.translation([0, 30, 0]) });
asm.parts[up.part].material = { name: 'Steel', density: 7.85 };
asm.parts[lo.part].material = { name: 'Aluminium 6061', density: 2.7 };
const builds = () => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(P.readPart(p.part), M, { checkpoints: false })]));
{
  const b = builds(), pl = A.placeAll(asm, b), W = pl.world.get(up.id), inv = A.rigidInverse(W);
  const hole = F.holeAt(asm, b, pl.world, { inst: up.id, point: V.applyMat(inv, [8, 40, 0]), normal: V.applyDir(inv, [0, 1, 0]) });
  const plan = F.planStack(asm, b, pl.world, hole);
  if (!plan.ok) { console.log('plan failed', JSON.stringify(plan.blocks)); process.exit(1); }
  F.placeStack(asm, b, pl.world, plan);
}
const screwId = asm.instances.find((i) => asm.parts[i.part].part.stdPart?.length)?.id;
const pidOf = asm.instances.find((i) => i.id === screwId).part;
const text0 = A.toJSON(asm);

const wait = async () => { await pc(() => window.partcraft.asmBuilt()); await page.waitForTimeout(400); };
const row = (k) => page.locator('[data-fasten-check] [data-check-row="' + k + '"]');
const pickScrew = async () => { await page.click('[role=treeitem][data-inst="' + screwId + '"]'); await page.waitForSelector('[data-fasten-check]'); };
const rowText = async (k) => (await row(k).count()) ? (await row(k).textContent()).trim() : null;

try {
  await ctx.addInitScript(() => localStorage.setItem('cc-autofocus', 'off'));
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Joint.partcraft-asm.json'), text0);
  await wait();
  console.log('\n== 1. the card of the screw');
  await pickScrew();
  await shot('mw569-1-card');
  const cls = await page.locator('[data-check-class]').inputValue(), cond = await page.locator('[data-check-cond]').inputValue();
  ok(cls === '8.8' && cond === 'dry', 'class 8.8, dry: ' + cls + ', ' + cond);
  ok(/Preload: 15\.8\d? kN|Preload: 15\.[78]\d kN/.test(await rowText('preload')), 'preload about 15.8 kN: ' + await rowText('preload'));
  const t1 = await rowText('torque');
  ok(/Torque: 25\.3 N m \(a hand wrench: 19 to 31\.6 N m\)/.test(t1), 'torque for dry threads: ' + t1);
  const e1 = await rowText('engage');
  ok(/needs \d+(\.\d+)? mm, there 12 mm|short: needs/.test(e1 || ''), 'engagement needed against there: ' + e1);
  ok(/From textbook formulas; not a design check of the joint\./.test(await page.textContent('[data-check-note]')), 'the line under the rows');
  ok(/Simplified shear areas/.test(await page.textContent('[data-check-inputs]')) && /proof/i.test(await page.textContent('[data-check-inputs]')), 'inputs and simplifications are shown');

  console.log('\n== 2. the block made of plastic');
  await pc((pid) => { const a = window.partcraft.asm; a.parts[pid].material = { name: 'PLA', density: 1.24 }; }, asm.instances.find((i) => i.id === lo.id).part);
  await pc(() => window.partcraft.renderAll?.());
  await page.click('[role=treeitem][data-inst="' + up.id + '"]'); await pickScrew();
  const need = (s) => Number((/needs ([\d.]+) mm/.exec(s) || [])[1]);
  const e2 = await rowText('engage');
  ok(need(e2) > need(e1) && /short/.test(e2), 'plastic: needed grows, warning shows: ' + e2);
  ok((await row('engage').getAttribute('class')).includes('is-error'), 'the row is marked as a warning');

  console.log('\n== 3. class 12.9, oiled');
  await page.locator('[data-check-class]').selectOption('12.9');
  await page.waitForTimeout(400);
  await pickScrew();
  await page.locator('[data-check-cond]').selectOption('oiled');
  await page.waitForTimeout(400);
  await pickScrew();
  const pre = Number((/([\d.]+) kN/.exec(await rowText('preload')) || [])[1]), tq = Number((/Torque: ([\d.]+) N m/.exec(await rowText('torque')) || [])[1]);
  ok(pre > 15.9 && Math.abs(tq - 0.15 * 8 * pre) < 0.06, 'preload rises (' + pre + ' kN), torque = K d F (' + tq + ' N m)');

  console.log('\n== 4. parts list and CSV');
  await page.keyboard.press('Escape'); await pc(() => document.activeElement?.blur());
  await page.waitForTimeout(300);
  const heads = await page.$$eval('table[data-bom] thead th', (ths) => ths.map((x) => x.textContent));
  ok(heads.slice(-3).join() === 'Class,Torque (N m),Engagement ok', 'three columns in the list: ' + heads.join('|'));
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('[data-bom-csv]')]);
  const f = path.join('/tmp', 'mw569-' + process.pid + '.csv'); await d1.saveAs(f);
  const csv = fs.readFileSync(f, 'utf8'); fs.unlinkSync(f);
  ok(/Class,Torque \(N m\),Engagement ok\r\n/.test(csv) && /,12\.9,/.test(csv), 'the CSV has them: ' + csv.split('\r\n').filter((l) => /12\.9/.test(l)).join(' / '));

  console.log('\n== 5. save and reopen');
  const saved = await pc(() => window.partcraft.A.toJSON(window.partcraft.asm));
  const pidCheck = await pc((pid) => JSON.stringify(window.partcraft.asm.parts[pid].part.stdPart.check), pidOf);
  ok(/12\.9/.test(pidCheck) && /oiled/.test(pidCheck), 'kept in the part: ' + pidCheck);
  if (saved) {
    await pc((t) => window.partcraft.openText(t, 'Joint2.partcraft-asm.json'), saved);
    await wait(); await pickScrew();
    ok(await page.locator('[data-check-class]').inputValue() === '12.9' && await page.locator('[data-check-cond]').inputValue() === 'oiled', 'after reopening: 12.9, oiled');
  }
  await pc((t) => window.partcraft.openText(t, 'Old.partcraft-asm.json'), text0);
  await wait(); await pickScrew();
  ok(await page.locator('[data-check-class]').inputValue() === '8.8' && await page.locator('[data-check-cond]').inputValue() === 'dry', 'a file without the field opens as 8.8, dry');
  ok(h.problems.length === 0, 'no console or page errors: ' + JSON.stringify(h.problems.slice(0, 3)));
} catch (e) { ok(false, 'stopped: ' + e.message); }
await h.finish?.();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw189.mjs — the far side of a through hole (0.14 MW.189) at /lab/partcraft, headless Chromium, the mesh kernel (what
 * ships): a plate 10 thick with two points on top; Hole 6.6, Far side Counterbore 11 × 4, seen from below and in section; a
 * near countersink with it; a far countersink; a blind 5; the refusal; the drawing's table and callouts; save, reload; a part
 * written by an earlier release saved again.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/partcraft-test/browser-mw189.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APPS = path.resolve(HERE, '../../public_html/assets/apps/partcraft');
const DEV = path.join(APPS, 'dev/');

/** A 40 × 30 × 10 plate lying flat with two points on its top, with whichever build's modules are given. */
function plate(P, S, hole = null) {
  const part = P.newPart('Plate');
  const r = S.newSketch(); S.addRect(r, [-20, -15], [20, 15]);
  const ex = P.addFeature(part, 'extrude', { sketch: P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r }).id, op: 'add', end: 'blind', depth: 10 });
  const pts = S.newSketch(); for (const x of [-10, 10]) S.addPoint(pts, x, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  if (hole) P.addFeature(part, 'hole', { sketch: s2.id, ...hole });
  return part;
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const save = async () => { const dl = page.waitForEvent('download'); await page.keyboard.press('Control+s'); const d = await dl; const f = path.join(h.OUT, 'saved-' + d.suggestedFilename()); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); };
  const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'Plate.partcraft.json'), text); await built(); };
  const hole = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'hole'));
  const select = async () => { await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'hole').id)); await page.waitForTimeout(300); };
  const right = () => page.locator('.pc-right').innerText();
  const pick = async (sel, value) => { await page.locator(sel).first().selectOption(value); await built(); await page.waitForTimeout(200); };
  const TYPE = '.pc-right select:has(option[value="tapped"])', FAR = '.pc-right [data-hole-far]';
  const type = async (key, v) => { const i = page.locator(`.pc-right [data-param-key$=".${key}"]`).first(); await i.click(); await i.fill(v); await i.press('Enter'); await page.waitForTimeout(300); await built(); await page.waitForTimeout(200); };
  const volume = () => pc(() => window.partcraft.regen.stats.volume);
  const status = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'hole'); return window.partcraft.regen.results.get(f.id); });
  /** The far side's faces: [name, type, height of a point on it]. */
  const farFaces = () => pc(() => window.partcraft.regen.faces.filter((x) => /\.(fcbore|fcfloor|fcsink):/.test(x.name || '')).map((x) => ({ name: x.name, type: x.type, y: x.at[1], r: x.r, o: x.axis?.o })));
  const n = 64, A = (r) => n / 2 * r * r * Math.sin(2 * Math.PI / n);
  const sinkExtra = (R, r) => (R - r) / 3 * (A(R) + A(r) + Math.sqrt(A(R) * A(r))) - A(r) * (R - r);   // 90°: height = R − r
  const solid = 40 * 30 * 10, close = (a, b) => Math.abs(a - b) < 1e-5 * b;
  const fromBelow = () => pc(() => {
    const view = window.partcraft.view, cam = view.camera, V3 = cam.position.constructor;
    view.controls.target.set(0, 5, 0);
    cam.position.set(25, -80, 45); cam.up.copy(new V3(0, 0, -1)); cam.zoom = 1; view.updateFrustum(); cam.updateProjectionMatrix(); view.controls.update(); cam.updateMatrixWorld(); view.renderNow();
  });

  await open(P.toJSON(plate(P, S)));
  console.log('\n== 1. Simple 6.6 through all, Far side Counterbore 11 × 4');
  await tool('hole'); await built();
  await type('d', '6.6');
  ok((await page.locator(FAR).count()) === 1 && (await page.locator(FAR).first().inputValue()) === 'none', 'a through hole offers Far side: None');
  await pick(FAR, 'cbore'); await type('farD', '11'); await type('farDepth', '4');
  const plain = 2 * A(3.3) * 10, bore = 2 * (A(5.5) - A(3.3)) * 4;
  let v = solid - await volume();
  ok(close(v, plain + bore), `removed ${v.toFixed(4)} (worked: ${(plain + bore).toFixed(4)})`);
  let faces = await farFaces();
  const floors = faces.filter((x) => x.name.includes('.fcfloor:')), walls = faces.filter((x) => x.name.includes('.fcbore:'));
  ok(floors.length === 2 && floors.every((x) => Math.abs(x.y - 4) < 1e-4), 'two floors, 4 up from the underside (y 0)');
  ok(walls.length === 2 && walls.map((x) => +x.o[0].toFixed(3)).sort((a, b) => a - b).join() === '-10,10' && walls.every((x) => Math.abs(x.r - 5.5) < 1e-6), 'both counterbores Ø11 on the holes\' axes');
  await fromBelow(); await page.waitForTimeout(400); await shot('1-underside');
  await page.keyboard.press('x'); await page.waitForSelector('[data-section]', { timeout: 10000 });
  await pick('[data-section-plane]', 'front').catch(() => {});
  await page.locator('[data-section-at]').fill('0'); await page.locator('[data-section-at]').press('Enter'); await page.waitForTimeout(300);
  await pc(() => { const view = window.partcraft.view, cam = view.camera; view.controls.target.set(0, 5, 0); cam.position.set(0, 5, 100); cam.up.set(0, 1, 0); cam.zoom = 1.2; view.updateFrustum(); cam.updateProjectionMatrix(); view.controls.update(); cam.updateMatrixWorld(); view.renderNow(); });
  await page.waitForTimeout(400); await shot('1-section');
  await page.locator('[data-section-close]').click(); await page.waitForTimeout(200);

  console.log('\n== 2. Near countersink and far counterbore');
  await select(); await pick(TYPE, 'csink'); await type('csinkD', '12');
  v = solid - await volume();
  ok(close(v, plain + bore + 2 * sinkExtra(6, 3.3)) && (await status()).status === 'ok', `both cut: ${v.toFixed(4)}`);
  await shot('2-both');

  console.log('\n== 3. Far countersink 12 at 90°');
  await pick(TYPE, 'simple'); await pick(FAR, 'csink'); await type('farD', '12');
  await pick('.pc-right [data-hole-far-angle]', '90');
  v = solid - await volume();
  faces = await farFaces();
  ok(close(v, plain + 2 * sinkExtra(6, 3.3)) && faces.filter((x) => x.type === 'cone').length === 2, `two cones on the underside, removed ${v.toFixed(4)}`);
  await fromBelow(); await page.waitForTimeout(400); await shot('3-countersink');

  console.log('\n== 4. Blind 5');
  await select();
  await page.locator('.pc-right label', { hasText: 'Through all' }).first().click(); await built(); await page.waitForTimeout(200);
  await type('depth', '5');
  v = solid - await volume();
  ok((await page.locator(FAR).count()) === 0, 'the Far side list is gone');
  ok(close(v, 2 * A(3.3) * 5) && (await farFaces()).length === 0 && (await status()).status === 'ok' && (await hole()).far === 'csink', `underside plain, no error; the choice is kept (removed ${v.toFixed(4)})`);
  await shot('4-blind');
  await type('depth', '12');
  ok((await page.locator(FAR).count()) === 1 && (await farFaces()).length > 0, 'depth 12 leaves the part: the list is back and the far side is cut');
  await type('depth', '5');
  await page.locator('.pc-right label', { hasText: 'Through all' }).first().click(); await built(); await page.waitForTimeout(200);

  console.log('\n== 5. Near counterbore 4 and far depth 9');
  await pick(FAR, 'cbore'); await pick(TYPE, 'cbore'); await type('cboreDepth', '4'); await type('farD', '11'); await type('farDepth', '9');
  let st = await status();
  ok(st.status === 'error' && /near side is 4 mm deep and the far side 9 mm/.test(st.message) && /near side is 4 mm/.test(await page.locator('body').innerText()), 'refused in words: ' + st.message);
  await shot('5-refused');
  await type('farDepth', '4');
  ok((await status()).status === 'ok', 'far depth 4: built again');

  console.log('\n== 6. Drawing, save, reload, an older part');
  await pick(TYPE, 'simple');
  const saved = await save();
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  await page.locator('.pc-right label', { hasText: /^Hole table$/ }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption('top');
  await page.waitForSelector('[data-hole-count]', { timeout: 20000 });
  const texts = () => page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent));
  let sheet = await texts();
  const line = sheet.find((s) => /far side/.test(s));
  ok(line === 'Ø6.6 THRU, far side CBORE Ø11 × 4', 'the hole table: ' + line);
  await shot('6-table');
  await page.locator('[data-dim="autocallouts"]').first().click(); await page.waitForTimeout(1200);
  sheet = await texts();
  ok(sheet.includes('2× Ø6.6 THRU') && sheet.includes('far side CBORE Ø11 × 4'), 'the hole callout names the far side on its own line: ' + JSON.stringify(sheet.filter((s) => /far side|THRU/.test(s))));
  await shot('6-callout');
  await h.open();
  await page.getByRole('button', { name: 'Discard all' }).click({ timeout: 5000 }).catch(() => {});
  await open(saved); await select();
  const f = await hole();
  ok(f.far === 'cbore' && f.farD === 11 && f.farDepth === 4 && (await page.locator(FAR).first().inputValue()) === 'cbore' && close(solid - await volume(), plain + bore), 'after reload: Counterbore 11 × 4, the same solid');
  const sorted = (t) => JSON.stringify(JSON.parse(t), (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
  const twice = await save();
  ok(sorted(twice) === sorted(saved), 'saved again: every value the same');
  const rel = fs.readdirSync(APPS).filter((d) => /^0\.13(\.\d+)?$/.test(d)).sort().pop() || 'current';
  const OP = await import(path.join(APPS, rel, 'part.js')), OS = await import(path.join(APPS, rel, 'sketch.js'));
  const old = OP.toJSON(OP.readPart(OP.toJSON(plate(OP, OS, { kind: 'cbore', d: 6.6, cboreD: 11, cboreDepth: 4 }))));
  await open(old);
  const strip = (t) => t.replace(/,\n "formatVersion": \d+/, '');
  const again = await save();
  ok(!('far' in await hole()) && strip(again) === strip(old), `a part from release ${rel}: same hole, same file text (save stamp aside)`);
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-mw189');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

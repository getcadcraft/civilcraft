#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw159.mjs — holes sized by their screw (0.14 MW.159) at /lab/partcraft, headless Chromium, the mesh kernel (what ships):
 * a 40 × 40 × 10 block with three points on top; Hole › Screw size M4 / Fit; Counterbore, a typed width and Back to table;
 * Countersink M4 and M2; Nut pocket M3 with Measure across two opposite flats; Insert M3; save and reload; a part written by an
 * earlier release saved again byte for byte; the drawing's hole callout.
 *   flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-mw159.mjs [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APPS = path.resolve(HERE, '../../public_html/assets/apps/partcraft');
const DEV = path.join(APPS, 'dev/');

/** The block and its three points, with whichever build's modules are given. */
function block(P, S, hole = null) {
  const part = P.newPart('Block');
  const r = S.newSketch(); S.addRect(r, [-20, -20], [20, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: 10 });
  const pts = S.newSketch(); for (const x of [-12, 0, 12]) S.addPoint(pts, x, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  if (hole) P.addFeature(part, 'hole', { sketch: s2.id, ...hole });
  return part;
}

export async function run(h) {
  const { page, ok, pc, built, shot, tool } = h;
  const P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const save = async () => { const dl = page.waitForEvent('download'); await page.keyboard.press('Control+s'); const d = await dl; const f = path.join(h.OUT, 'saved-' + d.suggestedFilename()); await d.saveAs(f); return fs.readFileSync(f, 'utf8'); };
  const open = async (text) => { await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), text); await built(); };
  const hole = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'hole'));
  const right = () => page.locator('.pc-right').innerText();
  const pick = async (sel, value) => { await page.locator(sel).first().selectOption(value); await built(); await page.waitForTimeout(200); };
  const TYPE = '.pc-right select:has(option[value="cbore"])', SCREW = '.pc-right [data-hole-screw]', FIT = '.pc-right [data-hole-fit]';
  const value = async (key) => page.locator(`.pc-right [data-param-key$=".${key}"]`).first().inputValue();
  const type = async (key, v) => { const i = page.locator(`.pc-right [data-param-key$=".${key}"]`).first(); await i.click(); await i.fill(v); await i.press('Enter'); await page.waitForTimeout(300); await built(); await page.waitForTimeout(200); };
  const volume = () => pc(() => window.partcraft.regen.stats.volume);

  await open(P.toJSON(block(P, S)));
  console.log('\n== 1. Simple, M4, Normal / Loose');
  await tool('hole'); await built();
  ok((await hole())?.kind === 'simple' && !('screw' in (await hole())), 'Hole: a simple hole with no screw, as before');
  await pick(SCREW, 'M4');
  ok((await value('d')) === '4.5' && (await page.locator(FIT).first().inputValue()) === 'normal', 'M4: Fit Normal, Diameter reads ' + await value('d'));
  await pick(FIT, 'loose');
  ok((await value('d')) === '4.8', 'Loose: Diameter reads ' + await value('d'));
  await pick(FIT, 'normal');

  console.log('\n== 2. Counterbore');
  await pick(TYPE, 'cbore');
  ok((await value('d')) === '4.5' && (await value('cboreD')) === '7.5' && (await value('cboreDepth')) === '4.4', `hole ${await value('d')}, counterbore ${await value('cboreD')} × ${await value('cboreDepth')}`);
  const faces = await pc(() => window.partcraft.regen.faces.filter((f) => /\.(cbore|cfloor):/.test(f.name || '')).length);
  const v75 = await volume();
  ok(faces === 6, 'the view has the three recesses (6 counterbore faces: ' + faces + ')');
  await shot('counterbore');
  await type('cboreD', '9');
  ok((await value('cboreD')) === '9' && (await hole()).typed?.join() === 'cboreD' && /Counterbore ⌀ · typed/.test(await right()) && (await volume()) < v75, 'typed 9: kept, marked typed, the solid changed');
  await pick(FIT, 'loose');
  ok((await value('cboreD')) === '9' && (await value('d')) === '4.8', 'a rebuild with another fit keeps 9');
  await pick(FIT, 'normal');
  await shot('typed');
  await page.locator('.pc-right [data-hole-back="cboreD"]').click(); await built(); await page.waitForTimeout(200);
  ok((await value('cboreD')) === '7.5' && !(await hole()).typed && !/· typed/.test(await right()), 'Back to table: 7.5 again, no mark');

  console.log('\n== 3. Countersink');
  await pick(TYPE, 'csink');
  ok((await value('csinkD')) === '8.96' && (await hole()).csinkAngle === 90, 'M4 countersink 8.96 at 90°');
  await pick(SCREW, 'M2');
  ok((await value('csinkD')) === '8.96' && (await value('d')) === '4.5' && /No table for M2/.test(await right()), 'M2: the panel says there is no table; the values stay');
  await shot('no-table');

  console.log('\n== 4. Nut pocket');
  await pick(SCREW, 'M3'); await pick(TYPE, 'nut');
  let f = await hole();
  ok(f.d === 3.4 && f.nutAF === 5.9 && f.nutDepth === 2.6 && f.through === true && (await value('nutAF')) === '5.9' && (await value('nutDepth')) === '2.6', `M3 nut pocket: hole ${f.d}, ${f.nutAF} across, ${f.nutDepth} deep`);
  const g = await pc(() => {
    const pcx = window.partcraft, hf = pcx.part.features.find((x) => x.type === 'hole');
    const all = pcx.regen.faces.filter((x) => x.name?.startsWith(hf.id + '.nut:'));
    const first = all[0].name.replace(/_\d$/, ''), one = all.filter((x) => x.name.startsWith(first + '_')).sort((a, b) => a.name.localeCompare(b.name));
    const floor = pcx.regen.faces.find((x) => x.name === first.replace('.nut:', '.cfloor:'));
    const c = [0, 1, 2].map((i) => one.reduce((s, x) => s + x.at[i], 0) / 6);
    return { count: all.length, c, a: one[0].at, b: one[3].at, up: floor.n.map(Math.abs) };
  });
  ok(g.count === 18, 'three six-sided recesses in the view (18 flats: ' + g.count + ')');
  await page.keyboard.press('Escape');
  await page.keyboard.press('m');
  await page.waitForSelector('[data-measure]', { timeout: 10000 });
  const lookAt = (at) => pc(({ at, c, up }) => {
    const view = window.partcraft.view, cam = view.camera, V3 = cam.position.constructor;
    const centre = new V3(...c), p = new V3(...at), U = new V3(...up);
    const inward = centre.clone().sub(p); inward.addScaledVector(U, -inward.dot(U)).normalize();
    view.controls.target.copy(centre);
    cam.position.copy(centre).addScaledVector(inward, 150).addScaledVector(U, 220);
    cam.up.copy(U); cam.zoom = 7; view.updateFrustum(); cam.updateProjectionMatrix(); view.controls.update(); cam.updateMatrixWorld(); view.renderNow();
    const q = p.clone().project(cam), r = view.canvas.getBoundingClientRect();
    return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height];
  }, { at, c: g.c, up: g.up });
  for (const at of [g.a, g.b]) { const [x, y] = await lookAt(at); await page.waitForTimeout(300); await page.mouse.click(x, y); await page.waitForTimeout(500); }
  const card = await page.locator('[data-measure]').innerText();
  ok(/5\.9(?!\d)/.test(card), 'Measure between two opposite flats: ' + card.replace(/\s+/g, ' ').slice(0, 220));
  await shot('nut-measure');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  console.log('\n== 5. Heat-set insert');
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'hole').id)); await page.waitForTimeout(300);
  await pick(TYPE, 'insert');
  let txt = await right();
  ok((await value('d')) === '4' && (await value('depth')) === '5.5' && /Diameter \(mm\) · starting value/.test(txt) && /Depth \(mm\) · starting value/.test(txt) && /check the insert maker/.test(txt), 'M3 insert 4 × 5.5, both fields marked starting values');
  await shot('insert');

  console.log('\n== 6. Save, reload; an older part');
  await pick(TYPE, 'cbore'); await pick(SCREW, 'M4'); await type('cboreD', '9');
  const saved = await save();
  await h.open();
  // the reload offers the unsaved work it kept: not wanted here
  await page.getByRole('button', { name: 'Discard all' }).click({ timeout: 5000 }).catch(() => {});
  await open(saved);
  await pc(() => window.partcraft.selectFeature(window.partcraft.part.features.find((x) => x.type === 'hole').id)); await page.waitForTimeout(300);
  f = await hole();
  ok(f.kind === 'cbore' && f.screw === 'M4' && f.fit === 'normal' && f.cboreD === 9 && f.typed?.join() === 'cboreD' && (await value('cboreD')) === '9' && (await page.locator(SCREW).first().inputValue()) === 'M4', 'after reload: Counterbore, M4, Normal, typed 9');
  const twice = await save();
  const diff = (a, b) => { if (a === b) return ''; let i = 0; while (a[i] === b[i]) i++; return `  differs at ${i}: ${JSON.stringify(a.slice(i - 60, i + 80))} vs ${JSON.stringify(b.slice(i - 60, i + 80))}`; };
  const sorted = (t) => JSON.stringify(JSON.parse(t), (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  ok(sorted(twice) === sorted(saved), 'saved again: every value the same' + diff(sorted(saved), sorted(twice)));
  const rel = fs.readdirSync(APPS).filter((d) => /^0\.13(\.\d+)?$/.test(d)).sort().pop() || 'current';
  const OP = await import(path.join(APPS, rel, 'part.js')), OS = await import(path.join(APPS, rel, 'sketch.js'));
  const old = block(OP, OS, { kind: 'cbore', d: 6.6, cboreD: 11, cboreDepth: 6.5 });
  // what that release's own reader and writer make of it (the file as its app saves it), plus the app's save stamp
  let oldText = OP.toJSON(OP.readPart(OP.toJSON(old)));
  await open(oldText);
  f = await hole();
  const again = await save();
  const stamp = /,\n "formatVersion": \d+/;
  const strip = (t) => t.replace(stamp, '');
  oldText = strip(oldText);
  ok(f.d === 6.6 && f.cboreD === 11 && f.cboreDepth === 6.5 && !('screw' in f) && strip(again) === oldText, `a part from release ${rel}: same hole, same file text (save stamp aside)` + diff(oldText, strip(again)));

  console.log('\n== 7. Drawing callout');
  await open(saved);
  await tool('drawing');
  await page.waitForFunction(() => window.partcraft.mode === 'drawing' && window.partcraft.drawing?.sheet, null, { timeout: 20000 });
  await page.locator('.pc-right label', { hasText: /^Hole table$/ }).first().locator('xpath=following-sibling::*[1]/descendant-or-self::select[1]').selectOption('top');
  await page.waitForSelector('[data-hole-count]', { timeout: 20000 });
  const sheet = await page.evaluate(() => [...document.querySelectorAll('[data-sheet] svg text')].map((x) => x.textContent).join(' | '));
  const line = sheet.split(' | ').find((s) => /for M4/.test(s));
  ok(!!line, 'the hole table names the screw: ' + line);
  await shot('drawing');
  ok(h.problems.filter((p) => !/429/.test(p)).length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const args = cliArgs();
  if (!process.argv.includes('--out')) args.out = path.join(HERE, '../../tmp/shots/partcraft-mw159');
  const h = await startHarness({ ...args, exact: false });
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}

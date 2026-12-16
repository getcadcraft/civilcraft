#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
/**
 * browser-asm-drag-only.mjs — MW.854 on the lab page: joint faces that changed on Update, and what dragging a part moves.
 *   1. a pin joined into a hole of a linked part: the file has a smaller hole → Update lists the joint with the old and new radius;
 *      a row selects the joint; one Undo takes the list away; a file that differs elsewhere lists nothing; the hole taken out → "now flat";
 *      the Replace part preview says the same;
 *   2. a chain of three parts: drag the middle one with Joined parts follow, then with Only this part (the others stay, joints met);
 *   3. the choice is kept after a reload; one Undo takes a drag back.
 *   gpu-run: --with public_html/assets/apps/partcraft/dev --with tools/partcraft-test/mw181-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
import { fixtures } from './mw181-fixtures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const url = (f) => pathToFileURL(DEV + f).href;
(await import(url('i18n.js'))).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const A = await import(url('assembly.js')), P = await import(url('part.js')), S = await import(url('sketch.js')), L = await import(url('asm-links.js'));
const F = await fixtures(pathToFileURL(DEV).href);
const out = process.env.CC_OUT || path.join(REPO, 'tmp'); fs.mkdirSync(out, { recursive: true });

// ---- the linked plate with an 8 mm hole and a pin in it
const v1 = F.base();
const again = () => P.readPart(JSON.parse(P.toJSON(v1)));
const hole8 = (p) => p.features.filter((f) => f.type === 'hole')[1];
const v2 = again(); hole8(v2).d = 6;
const vRib = again(); { const sk = S.newSketch(); S.addRect(sk, [-90, -45], [-70, -35]); const s = P.addFeature(vRib, 'sketch', { plane: { kind: 'face', feature: vRib.features[1].id, face: 'end' }, sketch: sk }); P.addFeature(vRib, 'extrude', { sketch: s.id, depth: 4 }); }
const vFlat = again(); { const h = hole8(vFlat); vFlat.features = vFlat.features.filter((f) => f.id !== h.id && f.id !== h.sketch); }
const linked = A.newAssembly('Linked');
const g = A.insertPart(linked, again()), pinPart = F.pin(), pn = A.insertPart(linked, pinPart);
L.linkAsIs(linked, g.part, again(), { file: 'plate.partcraft.json' });
const pinJoint = A.addJoint(linked, 'revolute', { inst: g.id, plane: { kind: 'face', feature: v1.features[1].id, face: 'end' }, axis: { feature: hole8(v1).id, index: 0 } }, { inst: pn.id, plane: { kind: 'face', feature: pinPart.features[1].id, face: 'start' } });

// ---- Base, B, C: both joints turn about the one axis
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
const base = bar('Base', [0]), bb = bar('B', [0, 40]), cc = bar('C', [0, 30]);
const chain = A.newAssembly('Chain');
const ia = A.insertPart(chain, base.part), ib = A.insertPart(chain, bb.part), ic = A.insertPart(chain, cc.part);
A.addJoint(chain, 'revolute', top(base, ia.id, 0), bottom(bb, ib.id, 0), { angle: 10 });
A.addJoint(chain, 'revolute', top(bb, ib.id, 0), bottom(cc, ic.id, 0), { angle: 55 });

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
// no file system access API: the page asks for a file with an ordinary file input, which the test can answer
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* no storage */ } delete window.showOpenFilePicker; delete Window.prototype.showOpenFilePicker; });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('response', (r) => { if (r.status() >= 400) console.log('    http ' + r.status() + ' ' + r.url()); });
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.asmBuilt());
const ready = async () => { await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 90000 }); await pc(() => window.partcraft.built()); };
const open = async (asm) => { await pc((t) => window.partcraft.openText(t, 'mw854.partcraft-asm.json'), A.toJSON(asm)); await page.waitForFunction(() => window.partcraft.mode === 'assembly'); await built(); };
const shot = (n) => page.screenshot({ path: path.join(out, n + '.png') });
const text = async (sel) => ((await page.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '').trim();
const update = async (part, button = 'link-update') => {
  const chooser = page.waitForEvent('filechooser', { timeout: 30000 });
  await page.click(`[data-${button}="plate.partcraft.json"]`);
  await (await chooser).setFiles({ name: 'plate.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(P.toJSON(part)) });
  await page.waitForFunction(() => window.partcraft.asm.parts && window.partcraft.asmPlace, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await built();
};
const rows = () => page.locator('[data-changed-row]');

try {
  // the lab is shared: a 429 (its request limit) on load is not the feature, so one more try after a pause
  const load = async () => { await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle', timeout: 90000 }); await ready(); };
  try { await load(); } catch (e) {
    console.log('  .. the lab page did not load, one more try in 60 s: ' + e.message.split('\n')[0]);
    await page.waitForTimeout(60000); problems.length = 0; await load();
  }
  if (!process.argv.includes('--drag-only')) {
  console.log('\n== 1 · joint faces that changed');
  await open(linked);
  await update(v2);
  const r1 = await text('[data-changed-row]');
  ok((await rows().count()) === 1 && /radius 4(\.0+)? mm → 3(\.0+)? mm/.test(r1), `smaller hole: listed "${r1}"`);
  await shot('mw854-1-changed');
  await page.click('[data-changed-select]');
  ok((await text('[data-joint-change]')).includes('radius'), `the row selects the joint; its panel: "${await text('[data-joint-change]')}"`);
  await pc(() => window.partcraft.undoRedo(true)); await built();
  ok((await pc(() => window.partcraft.asm.parts[window.partcraft.asm.instances[0].part].part.features.filter((f) => f.type === 'hole')[1].d)) === 8 && (await rows().count()) === 0 && (await page.locator('[data-joint-change]').count()) === 0, 'one Undo: the old part is back and the list is gone');
  await open(linked);
  await update(vRib);
  ok((await rows().count()) === 0 && (await pc(() => window.partcraft.asm.parts[window.partcraft.asm.instances[0].part].part.features.length)) === vRib.features.length, 'an update that leaves the joint faces as they were lists nothing');
  await open(linked);
  await update(vFlat);
  const r3 = await text('[data-changed-row]');
  ok(/was round \(radius 4(\.0+)? mm\), now flat/.test(r3), `the hole taken out: "${r3}"`);
  await shot('mw854-2-flat');
  await page.click('[data-changed-dismiss]');
  ok((await rows().count()) === 0, 'Clear this list');
  // Replace part: the preview says it before anything changes
  await open(linked);
  await page.click(`[data-inst="${g.id}"]`);
  await page.click(`[data-replace-open="${g.id}"]`);
  await page.setInputFiles('[data-replace-file]', { name: 'plate2.partcraft.json', mimeType: 'application/json', buffer: Buffer.from(P.toJSON(v2)) });
  await page.waitForSelector('[data-replace-changed]', { timeout: 30000 });
  const r4 = await text('[data-replace-changed]');
  ok(/radius 4(\.0+)? mm → 3(\.0+)? mm/.test(r4), `Replace part preview: "${r4}"`);
  await page.click('dialog button[data-key="go"]'); await built();
  ok((await rows().count()) === 1, 'after Replace the joint is listed');
  }

  console.log('\n== 2 · what dragging a part moves');
  const SCREEN = (p) => { const v = window.partcraft.view; v.camera.updateMatrixWorld(true); const V3 = v.camera.position.constructor; const q = new V3(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; };
  const worlds = () => pc(() => window.partcraft.asm.instances.map((i) => [...window.partcraft.asmPlace.world.get(i.id)]));
  const angles = () => pc(() => window.partcraft.asm.joints.map((j) => j.angle));
  const at = (w, k, p) => [0, 1, 2].map((c) => w[k][c] * p[0] + w[k][4 + c] * p[1] + w[k][8 + c] * p[2] + w[k][12 + c]);
  const change = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
  const topView = () => pc(() => { const v = window.partcraft.view; const V3 = v.camera.position.constructor; v.lookAlong(new V3(0, 0, 1), new V3(0, 1, 0)); v.camera.updateMatrixWorld(true); });
  /** Select B and pull the point 32 mm along it (solid; 40 mm is its hole) a further 40 degrees round the axis. */
  const dragB = async () => {
    await page.click(`[data-inst="${ib.id}"]`); await built(); await topView(); await page.waitForTimeout(400);
    const w = await worlds(), p = at(w, 1, [32, 0, 5]), a = Math.atan2(p[1], p[0]) + 40 * Math.PI / 180;
    const from = await pc(SCREEN, p), to = await pc(SCREEN, [32 * Math.cos(a), 32 * Math.sin(a), p[2]]);
    await page.mouse.move(from[0], from[1]); await page.mouse.down();
    for (let k = 1; k <= 20; k++) await page.mouse.move(from[0] + (to[0] - from[0]) * k / 20, from[1] + (to[1] - from[1]) * k / 20);
    await page.mouse.up(); await built();
  };
  await open(chain);
  ok((await page.locator('[data-drag-moves="follow"]').count()) === 1, 'the assembly panel offers the choice; it starts at Joined parts follow');
  const w0 = await worlds(), a0 = await angles();
  await dragB();
  const w1 = await worlds(), a1 = await angles();
  ok(change(w0[1], w1[1]) > 0.3 && change(w0[2], w1[2]) > 0.3 && a1[1] === a0[1], `follow: B turns and C goes with it (${a0.map((v) => v.toFixed(1))} → ${a1.map((v) => v.toFixed(1))})`);
  await pc(() => window.partcraft.undoRedo(true)); await built();
  await page.click(`[data-inst="${ib.id}"]`);
  await page.selectOption('[data-drag-moves]', 'only');
  ok((await page.locator('[data-drag-moves="only"]').count()) === 1, 'switched to Only this part');
  const u0 = await pc(() => window.partcraft.asmHist.undoStack.length);
  await dragB();
  const w2 = await worlds(), a2 = await angles();
  const stay = Math.max(change(w0[0], w2[0]), change(w0[2], w2[2]));
  ok(change(w0[1], w2[1]) > 0.3 && stay < 1e-6, `only this part: B turns, Base and C stay (moved ${stay.toExponential(1)}; angles ${a2.map((v) => v.toFixed(3))})`);
  const met = await pc(() => window.partcraft.asmPlace.problems.filter((x) => x.joint).length);
  const gapBC = Math.hypot(...[0, 1, 2].map((k) => at(w2, 1, [0, 0, 5])[k] - at(w2, 2, [0, 0, 0])[k]));
  ok(met === 0 && gapBC < 1e-6 && Math.abs((a2[0] - a0[0]) + (a2[1] - a0[1])) < 1e-4, `both joints stay met (B to C hole ${gapBC.toExponential(1)} mm, turns ${(a2[0] - a0[0]).toFixed(4)}° and ${(a2[1] - a0[1]).toFixed(4)}°)`);
  console.log('    card: ' + await text('[data-asm-pose]'));
  ok((await text('[data-pose-only]')).startsWith('Only this part moves'), 'the card says only this part moves');
  await shot('mw854-3-only');
  ok((await pc(() => window.partcraft.asmHist.undoStack.length)) === u0 + 1, 'the drag is one undo step');
  await pc(() => window.partcraft.undoRedo(true)); await built();
  ok(change(w0[1], (await worlds())[1]) < 1e-9, 'one Undo takes the drag back');

  console.log('\n== 3 · kept after a reload');
  await page.reload({ waitUntil: 'networkidle' });
  await ready();
  await open(chain);
  ok((await page.locator('[data-drag-moves="only"]').count()) === 1, 'Only this part is still chosen');
  await shot('mw854-4-reload');
  const w3 = await worlds();
  await dragB();
  const w4 = await worlds();
  ok(change(w3[1], w4[1]) > 0.3 && change(w3[2], w4[2]) < 1e-6, 'and a drag after the reload moves B alone');
  ok(problems.length === 0, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  fail++; console.log('  FAIL ' + (e.stack || e)); if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('mw854-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

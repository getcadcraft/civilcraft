#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw-340-1209.mjs — 0.14 MW.340 on the lab page: inch screw sizes in the Hole panel (the list, the figures, Save and reopen), the Taper angle
 * field (volume against the closed-form cone, one undo step, Save and reopen), the insert hole's wall / floor message. Both kernels: PC_EXACT=0 is the
 * mesh kernel alone, the default adds the vendored OpenCascade (test-only oracle) as the exact kernel.
 *   [PC_EXACT=0] node tools/partcraft-test/browser-mw-340-1209.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { startHarness, cliArgs } from './browser-harness.mjs';

const { state, out } = cliArgs();
const h = await startHarness({ state, out });
const { page, ok, pc, built } = h;
page.on('response', (r) => { if (r.status() >= 400) console.log('    HTTP ' + r.status() + ' ' + r.url()); });
const exactRun = await pc(() => !!window.partcraft.useExact);
const TMP = path.join(out, 'mw340' + (exactRun ? '-exact' : '-mesh'));
fs.mkdirSync(TMP, { recursive: true });
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const S = await import(DEV + 'sketch.js');
const P = await import(DEV + 'part.js');

function block(props, w = 40, hgt = 10) {
  const part = P.newPart('Block');
  const r = S.newSketch(); S.addRect(r, [-w / 2, -w / 2], [w / 2, w / 2]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: hgt });
  const pts = S.newSketch(); S.addPoint(pts, 0, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, through: false, ...props });
  return { part, hole };
}
const openPart = async (p) => { await pc(([t, n]) => window.partcraft.openText(t, n), [P.toJSON(p), p.name + '.partcraft.json']); await built(); await page.waitForTimeout(300); };
const hole = () => pc(() => { const f = window.partcraft.part.features.find((q) => q.type === 'hole'); return JSON.parse(JSON.stringify(f)); });
const volume = () => pc(() => window.partcraft.regen.stats?.volume);
const depth = () => pc(() => window.partcraft.undoDepth);
const pickHole = async () => { const id = (await hole()).id; await page.click(`[role=treeitem][data-id="${id}"]`); await page.waitForSelector('[data-hole-screw]'); };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);
const cone = (r0, r1, hh) => Math.PI * hh / 3 * (r0 * r0 + r0 * r1 + r1 * r1);

try {
  console.log('\n== Inch holes, taper, insert check (MW.340), ' + (exactRun ? 'exact kernel' : 'mesh kernel'));
  await openPart(block({ kind: 'cbore', d: 6.6, depth: 10, cboreD: 11, cboreDepth: 6 }).part);
  await pickHole();
  const opts = await pc(() => [...document.querySelector('[data-hole-screw]').options].map((o) => [o.value, o.textContent]));
  ok(opts.some((o) => o[0] === 'M4') && opts.some((o) => o[0] === '#0') && opts.some((o) => o[0] === '1' && /inch/.test(o[1])) && opts.length === 1 + 12 + 20, 'the Screw size list has the metric sizes, then the inch series #0 to 1 inch: ' + opts.length + ' entries');
  const d0 = await depth();
  await page.selectOption('[data-hole-screw]', '1/4');
  await page.waitForTimeout(500);
  let f = await hole();
  ok(f.screw === '1/4' && near(f.d, 6.7469, 1e-4) && near(f.cboreD, 10.525, 1e-4) && near(f.cboreDepth, 6.75, 1e-4), `1/4 inch, normal fit: hole ${f.d}, counterbore ${f.cboreD} x ${f.cboreDepth}`);
  ok((await depth()) === d0 + 1, 'one undo step');
  await page.screenshot({ path: path.join(TMP, '01-inch-cbore.png') });
  // fit loose
  await page.selectOption('[data-hole-fit]', 'loose');
  await page.waitForTimeout(400);
  f = await hole();
  ok(near(f.d, (0.25 + 0.0234375) * 25.4 > 0 ? 0.274 * 25.4 : 0, 1e-3) && f.fit === 'loose', 'loose fit: ' + f.d);

  // save and reopen
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 39, 'the file says version 39');
  await pc(([t, n]) => window.partcraft.openText(t, n), [saved, 'again.partcraft.json']); await built();
  ok((await hole()).screw === '1/4', 'after reopening the inch screw is there');

  // taper
  await openPart(block({ kind: 'simple', d: 8, depth: 6 }).part);
  const vFlat = await volume();
  await pickHole();
  const d1 = await depth();
  const box = page.getByLabel(/Taper angle/);
  await box.fill('5'); await box.press('Enter'); await page.waitForTimeout(800); await built();
  f = await hole();
  const vTaper = await volume();
  const t5 = Math.tan(5 * Math.PI / 180), want = 16000 - cone(4, 4 - 6 * t5, 6);
  ok(f.taper === 5 && near(vTaper, want, exactRun ? 2e-4 : 2e-3), `taper 5°: volume ${vTaper?.toFixed(3)} vs ${want.toFixed(3)} (flat ${vFlat?.toFixed(3)})`);
  ok((await depth()) === d1 + 1, 'one undo step');
  ok(await page.locator('[data-hole-taper-note]').count() === 1, 'the panel says which way it goes');
  await page.screenshot({ path: path.join(TMP, '02-taper.png') });
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(500); await built();
  ok(!(await hole()).taper && near(await volume(), vFlat, 1e-9), 'undo takes the taper away');
  await page.keyboard.press('Control+y');
  await page.waitForTimeout(500); await built();
  const saved2 = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved2).version === 39 && JSON.parse(saved2).features.find((q) => q.type === 'hole').taper === 5, 'redo; saved with taper 5, version 39');
  await pc(([t, n]) => window.partcraft.openText(t, n), [saved2, 'taper.partcraft.json']); await built();
  ok((await hole()).taper === 5 && near(await volume(), want, exactRun ? 2e-4 : 2e-3), 'reopened: same taper, same volume');
  // a taper that closes the hole is refused in words
  await pickHole();
  const box2 = page.getByLabel(/Taper angle/);
  await box2.fill('45'); await box2.press('Enter'); await page.waitForTimeout(800); await built();
  const msg = await pc(() => { const f2 = window.partcraft.part.features.find((q) => q.type === 'hole'); return window.partcraft.regen.results.get(f2.id)?.message || ''; });
  ok(/closes the hole/.test(msg), 'a 45° taper over 6 mm closes a 4 mm radius: ' + msg.slice(0, 90));

  // the insert hole's check (mesh kernel)
  const ins = block({ kind: 'insert', screw: 'M3', d: 4, depth: 5.5 }, 5, 10);
  await openPart(ins.part);
  const r = await pc(() => { const f2 = window.partcraft.part.features.find((q) => q.type === 'hole'); const x = window.partcraft.regen.results.get(f2.id); return { status: x?.status, warning: x?.warning || '' }; });
  if (exactRun) ok(r.status === 'ok', 'exact kernel: the insert hole builds (the wall check is the mesh kernel\'s: ' + (r.warning || 'no message') + ')');
  else ok(r.status === 'ok' && /wall round it is 0\.5\d* mm/.test(r.warning) && /short/.test(r.warning), 'insert hole in a 5 mm block: ' + r.warning);
  await pickHole();
  await page.screenshot({ path: path.join(TMP, '03-insert.png') });
  if (!exactRun) ok(await page.locator('[data-hole-insert-needs]').count() === 1, 'the panel says what the check asks for');

  ok(!h.problems.length, 'no console errors ' + h.problems.join(' | '));
} catch (err) { await h.failed(err); }
await h.finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw248-import.mjs — MW.248, "Import as a reference body" on the page as it ships (https://getcadcraft.com/lab/partcraft, headless
 * Chromium, the default kernel): a box part; a 20 × 10 × 5 mm STL (a "battery") opened with the tick; shown see-through; STL export
 * asks and leaves it out, "include this time" brings it; mass properties and the print check count the box only; save, reopen,
 * Properties tick unmarks; the tick is off for a cut.
 *   flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw248-import.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const { state, out } = cliArgs();
const TMP = path.join(out, 'mw248-import');
fs.mkdirSync(TMP, { recursive: true });
const X = await import(DEV + 'export.js');
{ // the file: a 20 x 10 x 5 mm block, 80 mm along x, z up (as an STL from another program is)
  const v = [[80, 0, 0], [100, 0, 0], [100, 10, 0], [80, 10, 0], [80, 0, 5], [100, 0, 5], [100, 10, 5], [80, 10, 5]];
  const tri = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  fs.writeFileSync(path.join(TMP, 'battery.stl'), Buffer.from(X.stlBinary({ positions: Float32Array.from(v.flat()), indices: Uint32Array.from(tri) }, 'battery')));
}
const h = await startHarness({ state, out, exact: false });
const { page, ok, pc, built, shot, statusText } = h;
const wait = (ms = 250) => page.waitForTimeout(ms);
const readStl = (file) => {
  const b = fs.readFileSync(file), n = b.readUInt32LE(80), lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30];
  for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const v = b.readFloatLE(84 + 50 * k + 12 + 12 * j + 4 * a); lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }
  return { n, size: [0, 1, 2].map((a) => +(hi[a] - lo[a]).toFixed(3)).sort((p, q) => p - q) };
};
const exportStl = async (include = false) => {
  const dl = page.waitForEvent('download', { timeout: 20000 });
  pc(() => { window.partcraft.run('export-stl'); });
  await wait(700);
  const q = page.locator('[data-ref-ask]');
  let asked = null, words = '';
  if (await q.count()) {
    asked = await q.getAttribute('data-ref-ask'); words = (await q.innerText()).replace(/\s+/g, ' ');
    if (include) await page.locator('[data-ref-include]').check();
    await shot(include ? 'mw248i-3-ask-include' : 'mw248i-2-ask');
    await page.locator('dialog[open] button', { hasText: /^Export$/ }).click();
  }
  const d = await dl;
  return { asked, words, stl: readStl(await d.path()), status: await statusText() };
};

try {
  const json = await pc(() => {
    const { P, S } = window.partcraft;
    const part = P.newPart('Case');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [50, 30]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 });
    part.material = { name: 'ABS', density: 1.04 };
    return JSON.stringify(part);
  });
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'MW248i.partcraft.json'), json); await built(); await wait(400);

  console.log('\n== 1. the import window');
  await page.setInputFiles('[data-file]', path.join(TMP, 'battery.stl'));
  await page.waitForSelector('[data-mesh-import]');
  const tick = page.locator('[data-ref-import]');
  ok(await tick.count() === 1 && await tick.isEnabled() && !(await tick.isChecked()), 'the window has the tick "Import as a reference body", off, enabled');
  const hint = (await page.locator('[data-ref-import-note]').innerText()).trim();
  ok(/left out of exports, prints, mass and the parts list/.test(hint), `its note says what it changes ("${hint}")`);
  await page.selectOption('[data-mesh-pick="op"]', 'cut');
  ok(await tick.isDisabled() && /Only a body that is added/.test(await page.locator('[data-ref-import-note]').innerText()), 'a cut: the tick is off and says why');
  await page.selectOption('[data-mesh-pick="op"]', 'add');
  ok(await tick.isEnabled(), 'back to adding: the tick can be used');
  await tick.check();
  await shot('mw248i-0-dialog');
  await page.click('.pc-dialog button[data-key="add"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 3);
  await built(); await wait(600);

  console.log('\n== 2. shown, not in the solid');
  const s1 = await pc(() => { const p = window.partcraft, f = p.part.features.at(-1); return { type: f.type, ref: f.reference, status: p.regen.results.get(f.id).status, vol: p.regen.stats.volume, tris: p.regen.mesh.indices.length / 3, overlay: [...p.view.overlays.keys()].filter((k) => k.startsWith('refimport:')), look: [...p.view.overlays.values()].filter((o) => o.userData.refImport).map((o) => [o.material.opacity, '#' + o.material.color.getHexString()]) }; });
  ok(s1.type === 'import' && s1.ref === true && s1.status === 'ok' && Math.abs(s1.vol - 15000) < 1e-3 && s1.tris === 12, `the feature is a reference import; the solid is the box (${s1.vol} mm³, ${s1.tris} triangles)`);
  ok(s1.overlay.length === 1 && s1.look[0][0] === 0.35, `drawn see-through in the reference tint (${JSON.stringify(s1.look)})`);
  ok(/reference body/.test(await statusText()), `status: ${(await statusText()).trim()}`);
  await pc(() => window.partcraft.run('view-iso')); await wait(700);
  await shot('mw248i-1-shown');

  console.log('\n== 3. export');
  const one = await exportStl();
  ok(one.asked === '1' && /1 reference body is left out/.test(one.words), `the window said one body is left out ("${one.words}")`);
  ok(one.stl.n === 12 && one.stl.size.join() === '10,30,50', `STL: the box only (${one.stl.n} triangles, ${one.stl.size})`);
  const two = await exportStl(true);
  ok(two.stl.n === 24 && two.stl.size[2] === 100, `include this time: both in the file (${two.stl.n} triangles, ${two.stl.size})`);

  console.log('\n== 4. mass and print check');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await wait(80); }
  await pc(() => window.partcraft.run('view-mass')); await wait(1500);
  const card = (await page.locator('.pc-measure').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body not counted/.test(card) && /15[.,]6\s*g/.test(card), `mass: 15.6 g, the box only, with the note (${card.slice(0, 200)})`);
  await shot('mw248i-4-mass');
  await page.locator('[data-measure-close]').click(); await wait();
  pc(() => { window.partcraft.run('export-print'); });
  await page.locator('[data-print-reference]').waitFor({ timeout: 30000 });
  await wait(1500);
  const check = (await page.locator('dialog[open]').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body was left out/.test(check) && /50 × 10 × 30 mm/.test(check), `print check lists the box only (${check.slice(0, 300)})`);
  await page.locator('dialog[open] button', { hasText: /^Cancel$/ }).click(); await wait(500);

  console.log('\n== 5. save, reopen, unmark in Properties');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 35 && JSON.parse(saved).features.at(-1).reference === true, 'the file says version 35 and keeps the mark');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'MW248i.partcraft.json'), saved); await built(); await wait(600);
  ok(await pc(() => [...window.partcraft.view.overlays.keys()].some((k) => k.startsWith('refimport:'))), 'after a reopen it is shown again');
  ok((await exportStl()).stl.n === 12, 'after a reopen STL is still the box only');
  await pc(() => { const p = window.partcraft; p.selectFeature?.(p.part.features.at(-1).id); }); await wait(600);
  const box = page.locator('[data-ref-import-row] input[type=checkbox]');
  ok(await box.count() === 1 && await box.isChecked(), 'Properties of the import show the box ticked');
  await box.uncheck(); await built(); await wait(700);
  const un = await pc(() => { const p = window.partcraft; return { ref: p.part.features.at(-1).reference, vol: p.regen.stats.volume, overlays: [...p.view.overlays.keys()].filter((k) => k.startsWith('refimport:')).length }; });
  ok(un.ref === undefined && Math.abs(un.vol - 16000) < 1e-3 && un.overlays === 0, `unticked: it is part of the solid again (${JSON.stringify(un)})`);
  const back = await exportStl();
  ok(back.asked === null && back.stl.size[2] === 100, `and it exports again, no question (${back.stl.n} triangles)`);
  const bad = h.problems.filter((x) => !/Failed to load resource/.test(x));
  ok(!bad.length, `no page errors (${bad.slice(0, 3).join(' | ')})`);
} catch (e) {
  ok(false, 'the run stopped: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
  await shot('mw248i-stopped').catch(() => {});
}
await h.finish();

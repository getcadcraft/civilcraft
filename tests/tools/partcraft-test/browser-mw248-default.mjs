#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw248-default.mjs — MW.248 follow-up: reference bodies on the DEFAULT mesh kernel (https://getcadcraft.com/lab/partcraft,
 * headless Chromium, Exact Solids off).
 *   A. a file with two solids (a case and a battery) is one part: both are listed; mark the battery in the Bodies list: it is drawn
 *      see-through, STL leaves it out (asks first; include this time brings it), mass and the print check count the case; it is picked
 *      with a click in the view and from its row; save, reopen, unmark.
 *   B. a file imported with the "reference body" tick: it is listed, picked, deleted from its row.
 *   flock /var/lock/cadcraft-browser.lock node tools/partcraft-test/browser-mw248-default.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const { state, out } = cliArgs();
const TMP = path.join(out, 'mw248-default');
fs.mkdirSync(TMP, { recursive: true });
await import('./fixtures.mjs');
const X = await import(DEV + 'export.js'), MI = await import(DEV + 'meshimport.js'), P = await import(DEV + 'part.js');
const blockAt = (x0, x1, y0, y1, z0, z1, base) => ({ v: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((k) => k + base) });
const A = blockAt(0, 50, 0, 30, 0, 10, 0), B = blockAt(80, 100, 0, 10, 0, 5, 8);   // the case 50 x 30 x 10, the battery 20 x 10 x 5 beside it
const fixed = MI.repairMesh({ positions: Float64Array.from([...A.v, ...B.v]), indices: Uint32Array.from([...A.i, ...B.i]) });
const two = (() => {
  const pt = P.newPart('Two'); pt.material = { name: 'ABS', density: 1.04 };
  P.addFeature(pt, 'import', { file: 'two.step', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, solids: [{ name: 'Case', tris: 12 }, { name: 'Battery', tris: 12 }] });
  return P.toJSON(pt);
})();
const casePart = (() => {
  const pt = P.newPart('Case'); pt.material = { name: 'ABS', density: 1.04 };
  const f = MI.repairMesh({ positions: Float64Array.from(A.v), indices: Uint32Array.from(A.i) });
  P.addFeature(pt, 'import', { file: 'case.stl', mesh: MI.encodeMesh(f), units: 'mm', up: 'z', op: 'add', report: f.report });
  return P.toJSON(pt);
})();
{ const b = blockAt(80, 100, 0, 10, 0, 5, 0); fs.writeFileSync(path.join(TMP, 'battery.stl'), Buffer.from(X.stlBinary({ positions: Float32Array.from(b.v), indices: Uint32Array.from(b.i) }, 'battery'))); }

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
    await page.locator('dialog[open] button', { hasText: /^Export$/ }).click();
  }
  const d = await dl;
  return { asked, words, stl: readStl(await d.path()), status: await statusText() };
};
const overlays = () => pc(() => [...window.partcraft.view.overlays.entries()].filter(([k]) => k.startsWith('refimport:')).map(([k, o]) => [k, o.material.opacity, '#' + o.material.color.getHexString()]));
/** The client position of a point of the part (millimetres, y up) in the canvas. */
const screenOf = (p) => pc((q) => { const v = window.partcraft.view, c = v.camera, r = v.canvas.getBoundingClientRect(); const w = new c.position.constructor(q[0], q[1], q[2]).project(c); return { x: r.left + (w.x + 1) / 2 * r.width, y: r.top + (1 - w.y) / 2 * r.height }; }, p);

try {
  await h.open();
  console.log('\n== A1. a file with two solids on the default kernel');
  await pc((t) => window.partcraft.openText(t, 'Two.partcraft.json'), two); await built(); await wait(500);
  const rows = await page.locator('[data-props] [data-body-row]').count();
  ok(rows === 2, `the Bodies list has two rows (${rows})`);
  const un = await exportStl();
  ok(un.asked === null && un.stl.n === 24, `unmarked: STL with no question, both solids (${un.stl.n} triangles)`);

  console.log('\n== A2. mark the battery from its row');
  const tick = page.locator('[data-props] [data-body-ref]').nth(1);
  ok(await tick.count() === 1 && !(await tick.isChecked()), 'the battery row has the Reference body box, off');
  await tick.check(); await built(); await wait(900);
  const s1 = await pc(() => { const p = window.partcraft; return { vol: p.regen.stats.volume, tris: p.regen.mesh.indices.length / 3, bodies: p.regen.bodies.length, ref: p.part.features[0].refSolids }; });
  ok(s1.ref?.join() === '1' && Math.abs(s1.vol - 15000) < 1e-3 && s1.tris === 12 && s1.bodies === 2, `the solid is the case alone (${s1.vol} mm³, ${s1.tris} triangles), both still listed`);
  const ov = await overlays();
  ok(ov.length === 1 && ov[0][1] === 0.35, `the battery is drawn see-through in the reference tint (${JSON.stringify(ov)})`);
  ok(await page.locator('[data-props] [data-body-ref-tag]').count() === 1 && await page.locator('[data-props] [data-body-row]').count() === 2, 'the row carries the tag; still two rows');
  ok(/reference body/.test(await statusText()), `status: ${(await statusText()).trim()}`);
  await pc(() => window.partcraft.run('view-iso')); await wait(700);
  await shot('mw248d-1-marked');

  console.log('\n== A3. exports');
  const one = await exportStl();
  ok(one.asked === '1' && /1 reference body is left out/.test(one.words), `the window says one body is left out ("${one.words}")`);
  ok(one.stl.n === 12 && one.stl.size.join() === '10,30,50', `STL: the case only (${one.stl.n} triangles, ${one.stl.size})`);
  ok(!/Exact Solids/.test(one.status), `the status no longer says it could not be left out (${one.status.trim()})`);
  const both = await exportStl(true);
  ok(both.stl.n === 24 && both.stl.size[2] === 100, `include this time: both (${both.stl.n} triangles, ${both.stl.size})`);

  console.log('\n== A4. mass and the print check');
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await wait(80); }
  await pc(() => window.partcraft.run('view-mass')); await wait(1500);
  const card = (await page.locator('.pc-measure').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body not counted/.test(card) && /15[.,]6\s*g/.test(card), `mass: 15.6 g, with the note (${card.slice(0, 160)})`);
  await page.locator('[data-measure-close]').click(); await wait();
  pc(() => { window.partcraft.run('export-print'); });
  await page.locator('[data-print-reference]').waitFor({ timeout: 30000 }); await wait(1500);
  const check = (await page.locator('dialog[open]').innerText()).replace(/\s+/g, ' ');
  ok(/1 reference body was left out/.test(check) && /50 × 30 × 10 mm/.test(check), `print check: the case only (${check.slice(0, 700)})`);
  await page.locator('dialog[open] button', { hasText: /^Cancel$/ }).click(); await wait(500);

  console.log('\n== A5. pick it in the view and from its row');
  const at = await screenOf([90, 2.5, -5]);   // the middle of the battery (file z up becomes part y up, file y becomes -z)
  await page.mouse.click(at.x, at.y); await wait(700);
  const picked = await pc(() => { const p = window.partcraft; return { ref: p.view.overlays.get([...p.view.overlays.keys()].find((k) => k.startsWith('refimport:'))).material.opacity, sel: p.ST?.sel ?? null }; });
  ok(picked.ref === 0.6, `a click on the battery in the view selects it (drawn stronger: ${picked.ref})`);
  ok(/Battery is selected/.test(await statusText()), `status: ${(await statusText()).trim()}`);
  ok(await page.locator('[data-props] li.is-focus[data-body-row]').count() === 1, 'its row in the Bodies list is lit');
  await shot('mw248d-2-picked');
  { const r = await pc(() => { const b = window.partcraft.view.canvas.getBoundingClientRect(); return [b.left + 20, b.top + 20]; }); await page.mouse.click(r[0], r[1]); await wait(300); }   // empty space: not selected any more
  await page.locator('[data-props] [data-body-select]').click(); await wait(600);
  ok((await overlays())[0][1] === 0.6, 'the Select button on its row selects it too');

  console.log('\n== A6. save, reopen, unmark');
  const saved = await pc(() => window.partcraft.P.toJSON(window.partcraft.part));
  ok(JSON.parse(saved).version === 35 && JSON.parse(saved).features[0].refSolids?.join() === '1', 'the file says version 35 and keeps the mark');
  await h.open();
  await pc((t) => window.partcraft.openText(t, 'Two.partcraft.json'), saved); await built(); await wait(700);
  ok((await overlays()).length === 1 && await page.locator('[data-props] [data-body-ref]').nth(1).isChecked(), 'after a reopen it is drawn, listed and ticked');
  ok((await exportStl()).stl.n === 12, 'after a reopen STL is still the case only');
  await page.locator('[data-props] [data-body-ref]').nth(1).uncheck(); await built(); await wait(900);
  const back = await exportStl();
  ok(back.asked === null && back.stl.n === 24 && (await overlays()).length === 0, `unmarked: both export again with no question (${back.stl.n} triangles)`);

  console.log('\n== B. a whole file imported as a reference body');
  await pc((t) => window.partcraft.openText(t, 'Case.partcraft.json'), casePart); await built(); await wait(500);
  await page.setInputFiles('[data-file]', path.join(TMP, 'battery.stl'));
  await page.waitForSelector('[data-mesh-import]');
  await page.locator('[data-ref-import]').check();
  await page.click('.pc-dialog button[data-key="add"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 2);
  await built(); await wait(800);
  await pc(() => window.partcraft.run('view-iso')); await wait(700);
  const at2 = await screenOf([90, 2.5, -5]);
  await page.mouse.click(at2.x, at2.y); await wait(700);   // the click selects the body and the part panel shows the Bodies list
  ok((await overlays())[0][1] === 0.6 && /is selected/.test(await statusText()), 'a click in the view selects it');
  const rowB = page.locator('[data-props] [data-body-ref-import]');
  ok(await rowB.count() === 1, 'the imported reference body is in the Bodies list');
  ok(await page.locator('[data-props] [data-body-ref]').first().isChecked() && await page.locator('[data-props] [data-body-ref-tag]').count() === 1, 'it is ticked and tagged');
  ok((await exportStl()).stl.n === 12, 'STL leaves it out');
  await shot('mw248d-3-import');
  await page.locator('[data-props] [data-body-delete]').click(); await wait(500);
  const del = page.locator('dialog[open] button[data-key="delete"]'); if (await del.count()) await del.click();
  await built(); await wait(700);
  const gone = await pc(() => ({ n: window.partcraft.part.features.length, ov: [...window.partcraft.view.overlays.keys()].filter((k) => k.startsWith('refimport:')).length }));
  ok(gone.n === 1 && gone.ov === 0, `Delete on its row removes the import (${JSON.stringify(gone)})`);
  const bad = h.problems.filter((x) => !/Failed to load resource/.test(x));
  ok(!bad.length, `no page errors (${bad.slice(0, 3).join(' | ')})`);
} catch (e) {
  ok(false, 'the run stopped: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
  await shot('mw248d-stopped').catch(() => {});
}
await h.finish();

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-step-colours.mjs — 0.14 MW.418 on the page (/lab/partcraft, the mesh kernel): Open › a STEP file whose solids have
 * different colors: the dialog says how many colors were read, each solid shows in its color; a file with one face colored
 * differently keeps that face's color; "Show the file's colors" off and on; Export GLB and 3MF keep the colors (the files are
 * opened again and read); a STEP file without colors opens gray with the same triangle count. Fixtures come from
 * test-step-colours.mjs --write.   node tools/partcraft-test/browser-step-colours.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const a = cliArgs();
const TMP = path.join(a.out, 'step-colours');
fs.mkdirSync(TMP, { recursive: true });
execFileSync('node', [path.join(HERE, 'test-step-colours.mjs'), '--write', TMP], { stdio: 'ignore' });
// a file without colors: the cube of the colored one, its presentation records left out
const colored = fs.readFileSync(path.join(TMP, 'two-colours.step'), 'utf8');
fs.writeFileSync(path.join(TMP, 'plain.step'), colored.split('\n').filter((l) => !/^#\d+=(STYLED_ITEM|PRESENTATION_STYLE_ASSIGNMENT|SURFACE_STYLE_USAGE|SURFACE_SIDE_STYLE|SURFACE_STYLE_FILL_AREA|FILL_AREA_STYLE|COLOUR_RGB)/.test(l)).join('\n'));

const h = await startHarness({ ...a, exact: false });
h.page.setDefaultTimeout(90000);
const { page, ok, pc, built } = h;
const openStep = async (file) => { await page.setInputFiles('[data-file]', file); await page.waitForSelector('.pc-dialog'); };
const snap = () => pc(() => {
  const p = window.partcraft, m = p.regen.mesh, g = p.view.mesh.geometry, col = g.getAttribute('color');
  const count = {};
  if (col) for (let t = 0; t < col.count; t += 3) { const k = [0, 1, 2].map((j) => Math.round(col.array[t * 3 + j] * 255)).join(','); count[k] = (count[k] || 0) + 1; }
  return { tris: m.indices.length / 3, styles: (m.styles || []).map((s) => s.colour), painted: count, bodies: (p.regen.bodies || []).length, fileColours: p.part.fileColours };
});
const menuSave = async (cmd) => {
  await page.click('[data-export-menu] summary');
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.click(`[data-export-menu] [data-cmd="${cmd}"]`);
  if (cmd === 'export-3mf') await page.click('.pc-dialog button[data-key="export"]');   // 0.14 MW.319: the 3MF colors window
  const d = await dl;
  const f = path.join(TMP, d.suggestedFilename()); await d.saveAs(f);
  return f;
};
const glbJson = (f) => { const b = fs.readFileSync(f), jl = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + jl).toString('utf8')); };
const unzip3mf = (f) => { const b = fs.readFileSync(f); let o = 0; while (o + 30 < b.length && b.readUInt32LE(o) === 0x04034b50) { const m = b.readUInt16LE(o + 8), cs = b.readUInt32LE(o + 18), nl = b.readUInt16LE(o + 26), xl = b.readUInt16LE(o + 28), name = b.subarray(o + 30, o + 30 + nl).toString(), d = b.subarray(o + 30 + nl + xl, o + 30 + nl + xl + cs); if (name.endsWith('.model')) return (m === 8 ? zlib.inflateRawSync(d) : d).toString('utf8'); o += 30 + nl + xl + cs; } return ''; };

try {
  console.log('\n== MW.418: STEP colors on Open');
  await openStep(path.join(TMP, 'two-colours.step'));
  const rep = (await page.textContent('[data-mesh-report]')).replace(/\s+/g, ' ');
  ok(/colors to 2 bodies/.test(rep), 'the Open box says: ' + rep);
  await h.shot('mw418-1-dialog');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  let s = await snap();
  ok(s.tris === 24 && s.styles.includes('#ff0000') && s.styles.includes('#0000ff') && s.painted['255,0,0'] === 12 && s.painted['0,0,255'] === 12, `two solids, two colors on screen: ${JSON.stringify(s.painted)}; one body (${s.bodies})`);
  await h.shot('mw418-2-two-colours');

  console.log('\n== a face with its own color');
  await pc(() => window.partcraft.newPart && window.partcraft.newPart());
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen); await pc(() => window.partcraft.built());
  await openStep(path.join(TMP, 'one-face.step'));
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  s = await snap();
  ok(s.tris === 12 && s.painted['0,0,255'] === 10 && s.painted['255,0,0'] === 2, `blue cube, one face red (2 triangles): ${JSON.stringify(s.painted)}`);
  await h.shot('mw418-3-one-face');

  console.log('\n== Show the file\'s colors');
  await page.mouse.click(300, 800); await page.keyboard.press('Escape');   // nothing picked: the Properties panel shows the part, with its display switches
  await page.waitForSelector('[data-file-colours]');
  await h.shot('mw418-3b-part-panel');
  ok(await page.isChecked('[data-file-colours]'), 'the switch is on');
  await page.click('[data-file-colours]'); await built();
  s = await snap();
  ok(s.fileColours === false && !s.styles.length && Object.keys(s.painted).length === 0, 'off: no file colors, the part\'s own finish: ' + JSON.stringify(s));
  await h.shot('mw418-4-off');
  ok(!(await page.isChecked('[data-file-colours]')), 'the switch shows off');
  await page.click('[data-file-colours]'); await built();
  s = await snap();
  ok(s.fileColours === undefined && s.painted['255,0,0'] === 2, 'on again: the red face is back');

  console.log('\n== Export');
  const glb = await menuSave('export-glb'), J = glbJson(glb);
  const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const rgbs = (J.materials || []).map((m) => m.pbrMetallicRoughness.baseColorFactor.slice(0, 3));
  const near = (r, w) => r.every((v, i) => Math.abs(v - w[i]) < 0.01);
  ok(J.materials.length === 2 && rgbs.some((r) => near(r, [lin(255), 0, 0])) && rgbs.some((r) => near(r, [0, 0, lin(255)])), 'opened again: GLB has a red and a blue material ' + JSON.stringify(rgbs.map((r) => r.map((v) => +v.toFixed(3)))));
  ok(J.meshes.length === 2, 'two meshes, one per color');
  const f3 = await menuSave('export-3mf'), xml = unzip3mf(f3);
  const bases = [...xml.matchAll(/<base name="(#[0-9A-F]{6})"/g)].map((m) => m[1]);
  ok((xml.match(/<object /g) || []).length === 2 && bases.includes('#FF0000') && bases.includes('#0000FF'), '3MF read again: 2 objects, base materials ' + bases.join(' '));

  console.log('\n== no colors in the file');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForFunction(() => window.partcraft && window.partcraft.regen); await pc(() => window.partcraft.built());
  await openStep(path.join(TMP, 'plain.step'));
  const rep2 = (await page.textContent('[data-mesh-report]')).replace(/\s+/g, ' ');
  ok(!/colors to/.test(rep2), 'the Open box has no colors line');
  await page.click('.pc-dialog button[data-key="new"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 1);
  await built();
  s = await snap();
  ok(s.tris === 24 && !s.styles.length && Object.keys(s.painted).length === 0 && (await page.locator('[data-file-colours]').count()) === 0, 'gray as before, 24 triangles, no switch');
  const bad = h.problems.filter((x) => !/status of 429/.test(x));   // (the site's rate limit answering this run's page reloads is not the app)
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + bad.join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();

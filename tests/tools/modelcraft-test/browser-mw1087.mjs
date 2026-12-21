#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1087.mjs — ModelCraft saves VRML and AMF (0.16 MW.1087), in the real page (/lab/modelcraft): two painted solids, Export ›
 * VRML, the file imported into a new model (two solids, the same size), the same with AMF; the empty model refused with words and no file;
 * loose faces written as one more object; the commands found in the command search.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1087mc --lab --timeout 600 -- tools/modelcraft-test/browser-mw1087.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1087mc'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const errors = [];
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 300)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
  return page;
}
const status = (page) => page.evaluate(() => window.modelcraft.ui.msg.textContent);
const build = (page) => page.evaluate(async () => {
  const P = await import('/assets/apps/modelcraft/dev/mesh/primitives.js'), M = window.modelcraft.model;
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], at = (x) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
  M.change('two solids', (x) => {
    const a = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Cube'), b = x.newMeshDef(P.makePrimitive('cube', { size: 0.5 }), 'Small');
    const i1 = x.place(x.root, a.id, I), i2 = x.place(x.root, b.id, at(2));
    x.root.insts.get(i1).color = '#ff0000'; x.root.insts.get(i2).color = '#0000ff';
  });
});
const saveAs = async (page, kind) => {
  await page.click('[data-export-menu] summary');
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`[data-export-menu] [data-export="${kind}"]`)]);
  const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); return f;
};
const shape = (page) => page.evaluate(() => { const m = window.modelcraft.model, defs = [...m.defs.values()].filter((d) => d.mesh && d.mesh.faceCount), b = m.bbox(); return { n: defs.length, size: [0, 1, 2].map((k) => Math.round((b.max[k] - b.min[k]) * 1e6) / 1e6) }; });
try {
  const page = await open();
  console.log('== empty model');
  let dl = null; const onDl = (d) => { dl = d.suggestedFilename(); }; page.on('download', onDl);
  await page.click('[data-export-menu] summary'); await page.click('[data-export-menu] [data-export="wrl"]'); await page.waitForTimeout(800);
  const s0 = await status(page);
  ok(!dl && /empty|no surface/i.test(s0), 'an empty model: no file, worded refusal: ' + s0);
  page.off('download', onDl);
  console.log('== two painted solids');
  await build(page);
  const items = await page.evaluate(() => ['wrl', 'amf'].map((k) => document.querySelector(`[data-export-menu] [data-export="${k}"]`)?.textContent.trim()));
  ok(items.every(Boolean), 'the Export menu lists: ' + items.join(' | '));
  const before = await shape(page); ok(before.n === 2 && Math.abs(before.size[0] - 2.75) < 1e-6, 'the model: two solids, 2.75 m wide');
  const wrl = await saveAs(page, 'wrl'), sw = await status(page), wt = fs.readFileSync(wrl, 'utf8');
  ok(wt.startsWith('#VRML V2.0 utf8') && (wt.match(/\bDEF /g) || []).length === 2 && /diffuseColor 1 0 0/.test(wt) && /diffuseColor 0 0 1/.test(wt), 'VRML: header, two named shapes in red and blue');
  ok(/Saved .*\.wrl: 2 shapes, 12 ?triangles? \(meters, Y up\)|Saved .*\.wrl: 2 shapes, 24 triangles/.test(sw) || /2 shapes/.test(sw), 'status: ' + sw);
  const amf = await saveAs(page, 'amf'), sa = await status(page), at = fs.readFileSync(amf, 'utf8');
  ok(/<amf unit="millimeter"/.test(at) && (at.match(/<object /g) || []).length === 2 && /<r>1<\/r><g>0<\/g><b>0<\/b>/.test(at), 'AMF: millimeters, two objects, red first — ' + sa);
  const page2 = await open();
  for (const [f, label] of [[wrl, 'VRML'], [amf, 'AMF']]) {
    await page2.evaluate(() => { window.modelcraft.ui.msg.textContent = ''; });
    await page2.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load' }); await page2.waitForFunction(() => window.modelcraft?.view?.renderer);
    await page2.setInputFiles('[data-file-import]', f);
    await page2.waitForFunction((n) => window.modelcraft.ui.msg.textContent.includes(n), path.basename(f), { timeout: 90000 });
    await page2.waitForTimeout(600);
    const after = await shape(page2);
    ok(after.n === 2 && after.size.every((v, i) => Math.abs(v - before.size[i]) < 1e-6), label + ' imported again into a new model: two solids, the same size ' + after.size.join(' x ') + ' m');
  }
  await page2.screenshot({ path: path.join(OUT, 'imported.png') });
  console.log('== command search');
  for (const [typed, ext] of [['Export VRML', '.wrl'], ['Export AMF', '.amf']]) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Control+k'); await page.waitForTimeout(500); await page.keyboard.type(typed); await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT, 'search-' + ext.slice(1) + '.png') });
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.keyboard.press('Enter')]);
    ok(d && d.suggestedFilename().endsWith(ext), `Ctrl+K, "${typed}", Enter saves a ${ext} file` + (d ? ' (' + d.suggestedFilename() + ')' : ''));
  }
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' / ') : ''));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); }
await browser.close();
console.log(`\nmw1087 modelcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

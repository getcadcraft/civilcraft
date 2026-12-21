#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-scad-export.mjs — ModelCraft saves a .scad script (0.16 MW.1195) and opens .csg, in the real page (/lab/modelcraft):
 * a box, a round post and one component placed three times in three colors, Export › SCAD script (the text, the modules, the calls,
 * the status), the same with the up setting both ways, the file imported into a new model (same overall size, solid), loose faces
 * written and counted open, a .csg file opening as the same shape as its .scad twin and Edit script on it.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1195mc --lab --timeout 600 -- tools/modelcraft-test/browser-scad-export.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tmp/mw1195mc'); fs.mkdirSync(OUT, { recursive: true });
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
const saveAs = async (page, kind) => {
  await page.evaluate(() => { document.querySelector('[data-export-menu]').open = false; });
  await page.click('[data-export-menu] summary');
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`[data-export-menu] [data-export="${kind}"]`)]);
  const f = path.join(OUT, d.suggestedFilename()); await d.saveAs(f); return f;
};
const shape = (page) => page.evaluate(() => { const m = window.modelcraft.model, b = m.bbox(); const counts = m.instanceCounts(); const defs = [...m.defs.values()].filter((d) => d.faces?.size || d.mesh?.faceCount); return b ? { n: defs.length, size: [0, 1, 2].map((k) => b.max[k] - b.min[k]), min: b.min } : null; });
try {
  const page = await open();
  console.log('== the model');
  await page.evaluate(async () => {
    const P = await import('/assets/apps/modelcraft/dev/mesh/primitives.js'), M = window.modelcraft.model;
    const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
    const rz = (deg, x, y, z) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1]; };
    M.change('scad model', (x) => {
      const box = x.newMeshDef(P.makePrimitive('cube', { size: 0.1 }), 'Box'), cyl = x.newMeshDef(P.makePrimitive('cylinder', { r: 0.02, h: 0.08 }), 'Round post');
      const comp = x.newMeshDef(P.makePrimitive('cube', { size: 0.03 }), 'Peg'); x.defs.get(comp.id).kind = 'component';
      x.place(x.root, box.id, at(0, 0, 0)); x.place(x.root, cyl.id, at(0.2, 0, 0));
      ['#ff0000', '#00aa00', '#0000ff'].forEach((c, k) => { const id = x.place(x.root, comp.id, rz(k * 90, 0.4 + k * 0.1, 0.02 * k, 0)); x.root.insts.get(id).color = c; });
    });
  });
  const before = await shape(page);
  const item = await page.evaluate(() => document.querySelector('[data-export-menu] [data-export="scad"]')?.textContent.trim());
  ok(!!item, 'the Export menu lists the script item: ' + item);
  const f1 = await saveAs(page, 'scad'), s1 = await status(page), t1 = fs.readFileSync(f1, 'utf8');
  ok(/\.scad$/.test(f1) && /^\/\/ .*\n\/\/ millimeters, Z up\n\/\/ 3 objects/.test(t1), 'a .scad text file downloads, first lines: name, "millimeters, Z up", counts');
  ok((t1.match(/^module /gm) || []).length === 3 && (t1.match(/polyhedron\(/g) || []).length === 3 && (t1.match(/convexity = 10/g) || []).length === 3, 'one module and one polyhedron per group and per component definition');
  ok((t1.match(/multmatrix\(/g) || []).length === 3 && /color\(\[1, 0, 0\]\) multmatrix/.test(t1) && /color\(\[0, 0\.6667, 0\]\) multmatrix/.test(t1) && /color\(\[0, 0, 1\]\) multmatrix/.test(t1), 'the component is called three times, each inside its own multmatrix and its own color');
  ok(!/e[+-]?\d/.test(t1.replace(/convexity|multmatrix|module|polyhedron|color/g, '')), 'no exponent numbers');
  ok(/Saved .*\.scad: 3 shapes, [\d,]+ triangles \(millimeters, Z up\)/.test(s1), 'status line: ' + s1);
  console.log('== the up setting both ways');
  const opts = await page.evaluate(() => [...document.querySelector('[data-export-up]').options].map((o) => o.value));
  const texts = [t1];
  for (const v of opts.filter((o) => o !== 'auto')) {
    await page.evaluate((val) => { const e = document.querySelector('[data-export-up]'); e.value = val; e.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    texts.push(fs.readFileSync(await saveAs(page, 'scad'), 'utf8'));
  }
  ok(texts.length >= 2 && texts.every((t) => t === t1), 'with the up setting on auto, Y and Z the file is the same text (always Z up): ' + opts.join());
  await page.evaluate(() => { const e = document.querySelector('[data-export-up]'); e.value = 'auto'; e.dispatchEvent(new Event('change', { bubbles: true })); });
  console.log('== imported again into an empty model');
  const page2 = await open();
  await page2.setInputFiles('[data-file-import]', f1);
  await page2.waitForFunction((n) => window.modelcraft.ui.msg.textContent.includes(n), path.basename(f1), { timeout: 90000 });
  await page2.waitForTimeout(800);
  const after = await shape(page2), imp = await status(page2);
  ok(after && after.size.every((v, i) => Math.abs(v - before.size[i]) < 1e-6), 'same overall size within 0.001 mm: ' + (after && after.size.map((v) => (v * 1000).toFixed(4)).join(' x ')) + ' vs ' + before.size.map((v) => (v * 1000).toFixed(4)).join(' x ') + ' mm');
  ok(/imported|faces/i.test(imp) && !/not a closed solid|left out/i.test(imp), 'the import report: ' + imp);
  const solid = await page2.evaluate(() => { const m = window.modelcraft.model; const d = [...m.defs.values()].find((q) => q.made?.kind === 'scad'); return d ? { faces: d.faces.size, kind: d.made.kind } : null; });
  ok(solid && solid.faces > 0, 'the imported script is one component with faces: ' + JSON.stringify(solid));
  await page2.screenshot({ path: path.join(OUT, 'imported.png') });
  console.log('== loose faces');
  const page3 = await open();
  await page3.evaluate(async () => { const M = await import('/assets/apps/modelcraft/dev/model.js'); window.modelcraft.model.change('sheet', (x) => { M.addPolygon(x.root, M.rectPts([0, 0, 0], [1, 0, 0], [0, 1, 0], 2, 3)); }); });
  const f3 = await saveAs(page3, 'scad'), s3 = await status(page3), t3 = fs.readFileSync(f3, 'utf8');
  ok(/OPEN: /.test(t3) && /1 open/.test(t3) && /polyhedron\(/.test(t3), 'loose faces: written, marked OPEN in a comment');
  ok(/1 of the shapes are not closed solids/.test(s3), 'the status line says how many are open: ' + s3);
  console.log('== .csg');
  const scadSrc = 'difference() { cube([20,10,6]); translate([10,5,-1]) cylinder(h=8,r=2,$fn=24); }\n';
  const csgSrc = 'group() {\n  multmatrix([[1,0,0,0],[0,1,0,0],[0,0,1,0],[0,0,0,1]]) {\n    difference() {\n      cube(size = [20, 10, 6], center = false);\n      color([1, 0, 0, 1]) translate([10, 5, -1]) cylinder($fn = 24, h = 8, r1 = 2, r2 = 2, center = false);\n    }\n  }\n}\n';
  fs.writeFileSync(path.join(OUT, 'twin.scad'), scadSrc); fs.writeFileSync(path.join(OUT, 'twin.csg'), csgSrc);
  const sizes = {};
  for (const n of ['twin.scad', 'twin.csg']) {
    const pg = await open(); await pg.setInputFiles('[data-file-import]', path.join(OUT, n));
    await pg.waitForFunction(() => [...window.modelcraft.model.defs.values()].some((d) => d.made?.kind === 'scad' || d.faces?.size > 6), null, { timeout: 90000 });
    await pg.waitForTimeout(600); sizes[n] = await shape(pg);
    if (n === 'twin.csg') {
      await pg.evaluate(() => { const mc = window.modelcraft; const ids = [...mc.model.root.insts.keys()]; mc.host.setSel([{ t: 'i', id: ids[ids.length - 1] }]); });
      await pg.waitForSelector('[data-scad-box]'); await pg.screenshot({ path: path.join(OUT, 'csg-info.png') });
      const panel = await pg.evaluate(() => ({ fields: document.querySelectorAll('[data-scad-key]').length, edit: !!document.querySelector('[data-scad-edit]') }));
      ok(panel.fields === 0 && panel.edit, '.csg: the info panel has the Edit script button and no field rows: ' + JSON.stringify(panel));
      await pg.locator('[data-scad-edit]').click(); await pg.waitForSelector('[data-scad-text]');
      const txt = await pg.locator('[data-scad-text]').inputValue();
      ok(/multmatrix/.test(txt), 'Edit script opens the .csg text');
      await pg.locator('[data-scad-text]').fill(txt.replace('[20, 10, 6]', '[30, 10, 6]')); await pg.locator('[data-scad-run]').click();
      await pg.waitForFunction(() => { const b = window.modelcraft.model.bbox(); return b && Math.abs(b.max[0] - b.min[0] - 0.03) < 1e-6; }, null, { timeout: 60000 }).then(() => ok(true, 'Edit script on the .csg runs: 30 mm wide now'), () => ok(false, 'Edit script on the .csg did not rebuild'));
    }
    await pg.context().close();
  }
  const a = sizes['twin.scad'], b = sizes['twin.csg'];
  ok(a && b && a.size.every((v, i) => Math.abs(v - b.size[i]) < 1e-9) && Math.abs(a.size[0] - 0.02) < 1e-6, '.csg opens as the same shape as its .scad twin: ' + (b && b.size.map((v) => v * 1000).join(' x ')));
  console.log('== command search');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+k'); await page.waitForTimeout(500); await page.keyboard.type('Export SCAD'); await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, 'search.png') });
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }).catch(() => null), page.keyboard.press('Enter')]);
  ok(d && d.suggestedFilename().endsWith('.scad'), 'Ctrl+K, "Export SCAD", Enter saves a .scad file' + (d ? ' (' + d.suggestedFilename() + ')' : ''));
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' / ') : ''));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); }
await browser.close();
console.log(`\nmw1195 modelcraft: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

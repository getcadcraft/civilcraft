#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-drawing-data.mjs — MW.389 in the real page (/lab/modelcraft): a small DWG made with our own writer (two texts on two layers,
 * one linear dimension, one hatched rectangle, a block with an attribute) opened with Text as labels / Dimensions as dimensions /
 * Hatches as one filled face, then again with letters as lines / lines / lines; Entity info of the block's group shows From the drawing;
 * a cube and a subdivided sphere exported as DWG three times (3D faces, one mesh per group, edges only) and read back by our reader.
 *   node tools/modelcraft-test/browser-drawing-data.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const W = await import(pathToFileURL(path.join(APP, 'dwg/write.js'))), R = await import(pathToFileURL(path.join(APP, 'dwg/read.js')));
const P = (x, y) => ({ x, y, z: 0 }), C = { index: 256 };
const dwg = { version: 'AC1015', codepage: 'ANSI_1252', header: { INSUNITS: 6 }, tables: { layers: ['0', 'NOTES', 'ROOMS', 'FILL', 'DOORS', 'DIM'].map((name, i) => ({ name, color: { index: i + 1 } })) },
  blocks: [{ name: '*Model_Space', entities: [
    { type: 'TEXT', layer: 'NOTES', color: C, insert: P(1, 1), align: P(1, 1), height: 0.5, value: 'KITCHEN', rotation: 0, widthFactor: 1, oblique: 0 },
    { type: 'TEXT', layer: 'ROOMS', color: C, insert: P(5, 5), align: P(5, 5), height: 0.5, value: 'HALL', rotation: 0, widthFactor: 1, oblique: 0 },
    { type: 'DIMENSION_LINEAR', layer: 'DIM', color: C, block: '*D1', dimType: 0, defPoint: P(4, 2), textMid: P(2, 2), insert: P(0, 0), xline1: P(0, 0), xline2: P(4, 0), angle: 0, text: '', measurement: 4, extrusion: { x: 0, y: 0, z: 1 }, elevation: 0 },
    { type: 'HATCH', layer: 'FILL', color: C, pattern: 'SOLID', solid: true, loops: [{ flags: 7, polyline: { closed: true, vertices: [P(10, 0), P(12, 0), P(12, 2), P(10, 2)] } }], elevation: 0, extrusion: { x: 0, y: 0, z: 1 } },
    { type: 'INSERT', layer: 'DOORS', color: C, block: 'DOOR', insert: P(20, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, extrusion: { x: 0, y: 0, z: 1 },
      attribs: [{ type: 'ATTRIB', layer: 'DOORS', color: C, insert: P(20, 1), align: P(20, 1), height: 0.3, value: 'D-17', tag: 'MARK', rotation: 0, widthFactor: 1, oblique: 0 }] },
  ] }, { name: '*Paper_Space', entities: [] },
  { name: '*D1', base: P(0, 0), entities: [{ type: 'LINE', layer: 'DIM', color: C, start: P(0, 0), end: P(4, 0) }] },
  { name: 'DOOR', base: P(0, 0), entities: [{ type: 'LINE', layer: '0', color: C, start: P(0, 0), end: P(1, 0) }] }], layouts: [], objects: [] };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc389-'));
const file = path.join(dir, 'plan389.dwg');
fs.writeFileSync(file, W.writeDwg(dwg, { version: 'AC1018' }).bytes);

const browser = await launch({ webgl: true });
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined; });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.view?.renderer, null, { timeout: 60000 });
  return { ctx, page, errors };
}
const status = (page) => page.evaluate(() => [...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' | ').slice(-900));
async function openDrawing(page, c) {
  await page.setInputFiles('[data-file-import]', file);
  await page.waitForSelector('[data-drawing-import]', { timeout: 60000 });
  await page.selectOption('#mcDrawText', c.text); await page.selectOption('#mcDrawDims', c.dims); await page.selectOption('#mcDrawHatch', c.hatch);
  await page.locator('button.btn-plot', { hasText: 'Open' }).last().click();
  await page.waitForFunction(() => /Imported plan389/.test([...document.querySelectorAll('[data-msg]')].map((e) => e.textContent).join(' ')), null, { timeout: 60000 });
  await page.waitForTimeout(500);
}
const counts = (page) => page.evaluate(() => {
  const M = window.modelcraft.model; let e = 0, f = 0;
  M.walk((d) => { e += d.edges.size; f += d.faces.size; });
  const dims = [...M.dims.values()];
  return { e, f, labels: dims.filter((d) => d.kind === 'lead').map((d) => d.text), lin: dims.filter((d) => !d.kind).map((d) => { const a = M.endAt(d.a), b = M.endAt(d.b); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }) };
});
{
  const { ctx, page, errors } = await open();
  // 1. labels / dimensions / one filled face
  await openDrawing(page, { text: 'labels', dims: 'dimensions', hatch: 'face' });
  const a = await counts(page);
  console.log('  status: ' + (await status(page)).slice(-420));
  ok(a.labels.join('|') === 'KITCHEN|HALL|D-17', 'labels read the same words: ' + a.labels.join('|'));
  ok(a.lin.length === 1 && Math.abs(a.lin[0] - 4) < 1e-9, 'the dimension shows 4 m: ' + a.lin);
  ok(a.f === 1, 'the hatched rectangle is a face: ' + a.f);
  await page.screenshot({ path: path.join(dir, 'labels.png') });
  // 3. the block's group: Entity info
  const sel = await page.evaluate(() => {
    const mc = window.modelcraft, M = mc.model;
    for (const [iid, i] of M.root.insts) { const top = M.def(i.def); for (const [jid, j] of top.insts) { if (M.def(j.def).drawing?.block === 'DOOR') { mc.host.openContext?.([iid]); return { iid, jid }; } } }
    return null;
  });
  ok(!!sel, 'the DOOR group is in the model');
  if (sel) {
    await page.evaluate((s) => { const mc = window.modelcraft; mc.host.path = [s.iid]; mc.host.sel = [{ t: 'i', id: s.jid }]; mc.host.changed?.(); mc.scheduleInfo?.(); }, sel);
    await page.waitForTimeout(600);
    const txt = await page.evaluate(() => document.querySelector('[data-mc-drawing]')?.textContent || '');
    console.log('  info: ' + txt.slice(0, 200));
    ok(/DOORS/.test(txt) && /DOOR/.test(txt) && /MARK = D-17/.test(txt), 'Entity info shows layer, block name and attribute value');
  }
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' ; ') : ''));
  await ctx.close();
}
{
  const { ctx, page, errors } = await open();
  // 2. outlines / lines / lines
  await openDrawing(page, { text: 'outlines', dims: 'lines', hatch: 'lines' });
  const b = await counts(page);
  ok(b.f === 0 && b.e > 20 && !b.labels.length && !b.lin.length, `edges only: ${b.e} edges, ${b.f} faces, no labels or dimensions`);
  ok(!errors.length, 'no page errors');
  await ctx.close();
}
{
  // 4. export a cube and a subdivided sphere three times
  const { ctx, page, errors } = await open();
  await page.evaluate(async () => {
    const mc = window.modelcraft, map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const pr = await import(Object.keys(map).find((k) => /\/mesh\/primitives\.js/.test(k)));
    mc.model.change('shapes', (m) => {
      const c = m.newMeshDef(pr.makePrimitive('cube', { size: 1 }), 'Cube'); m.place(m.root, c.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      const s = m.newMeshDef(pr.makePrimitive('uvsphere', { r: 1, segs: 12, rings: 6 }), 'Ball'); m.place(m.root, s.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 0, 0, 1]);
    });
    mc.host.changed();
    const ball = [...mc.model.defs.values()].find((d) => d.name === 'Ball');
    mc.model.change('Subdivision', (m) => { m.def(ball.id).mods = [{ type: 'subsurf', on: true, view: true, render: true, params: { levels: 1, renderLevels: 1, adaptive: false, limit: true, flat: false } }]; }, [ball.id]);
    mc.host.changed();
  });
  await page.waitForTimeout(800);
  const out = {};
  for (const [name, faces, sub] of [['faces', 'faces', 'smooth'], ['mesh', 'mesh', 'smooth'], ['edges', 'edges', 'smooth'], ['cage', 'mesh', 'cage']]) {
    await page.evaluate(() => document.querySelector('[data-export="dwg"]').click());
    await page.waitForSelector('[data-cad-faces]', { timeout: 20000 });
    await page.selectOption('#mcCadFaces', faces);
    if (await page.$('#mcCadSub')) await page.selectOption('#mcCadSub', sub);
    const note = await page.locator('[data-cad-note]').textContent();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('button.btn-plot', { hasText: 'Export' }).last().click()]);
    const p = path.join(dir, name + '.dwg'); await dl.saveAs(p);
    const db = await R.readDwg(new Uint8Array(fs.readFileSync(p)));
    const types = {}; const stack = [...db.blocks.filter((x) => !/paper/i.test(x.name))];
    let pfv = 0; for (const bl of stack) for (const e of bl.entities) { types[e.type] = (types[e.type] || 0) + 1; if (e.type === 'POLYLINE_PFACE') pfv += e.faces.length; }
    out[name] = { types, pfv, note };
    console.log(`  ${name}: ${JSON.stringify(types)} (mesh faces ${pfv}) note: ${note.slice(0, 60)}`);
  }
  ok(out.faces.types['3DFACE'] > 100 && !out.faces.types.POLYLINE_PFACE, 'Separate 3D faces: loose 3D faces');
  ok(out.mesh.types.POLYLINE_PFACE >= 2 && !out.mesh.types['3DFACE'] && out.mesh.pfv === out.faces.types['3DFACE'], 'One mesh per group: polyface meshes (one per object) with the same faces');
  ok(out.edges.types.LINE > 20 && !out.edges.types['3DFACE'] && !out.edges.types.POLYLINE_PFACE, 'Edges only: lines');
  ok(out.cage.pfv > 0 && out.cage.pfv < out.mesh.pfv, `Control cage: fewer faces than the smooth result (${out.cage.pfv} < ${out.mesh.pfv})`);
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' ; ') : ''));
  await ctx.close();
}
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\ndrawing-data browser: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

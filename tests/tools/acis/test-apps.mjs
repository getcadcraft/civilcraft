#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-apps.mjs — cc-acis in the apps (0.7 D7.25), in Node:
 *
 *   node tools/acis/test-apps.mjs [--verbose]
 *
 * - the copies: tools/acis/sync.mjs --check (cadcraft/dev/acis, modelcraft/dev/acis, the ccacis.* words)
 * - CadCraft: a DWG / DXF with solids opens with them kept on the Doc (not 2D objects, said in the report), the 3D tab's
 *   meshes (acis-cad.js solidMeshes, what ws3d.js draws) have the solids' volumes, saving as DWG in every version writes
 *   them back so they read the same, DXF saves say they are left out, a file's solids list is cleaned (untrusted)
 * - ModelCraft: importDWG / importDXF with the reader bring each body in as its own group, closed ones as solids with the
 *   right volume and only the solid's own edges hard; without the reader nothing changes (counted as skipped)
 * Files: testfiles/acis/oda (tools/acis/oda-fixture.sh) and the hand-made fixtures; corpus files when present.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HOME = path.resolve(ROOT, '..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const CC = path.join(APPS, 'cadcraft/dev'), MC = path.join(APPS, 'modelcraft/dev');
const VERBOSE = process.argv.includes('--verbose');
const ODA = path.join(HOME, 'testfiles/acis/oda');
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) { pass++; if (VERBOSE) console.log('  ok ' + what); } else { fail++; console.log('  FAIL ' + what); } };
const near = (a, b, r) => Number.isFinite(a) && Math.abs(a - b) <= Math.abs(b) * r;
const section = (s) => console.log('§ ' + s);
const imp = (dir, f) => import(pathToFileURL(path.join(dir, f)).href);
const F = await import('./fixtures.mjs');

section('copies');
{
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/acis/sync.mjs'), '--check'], { encoding: 'utf8' });
  ok(r.status === 0, 'tools/acis/sync.mjs --check' + (r.status ? ': ' + r.stdout.trim() : ''));
}

section('CadCraft');
(await imp(CC, 'i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(CC, 'lang/en.json'), 'utf8')) });
const { Doc } = await imp(CC, 'doc.js');
const { importDwg } = await imp(CC, 'dwg-import.js');
const { saveDwg } = await imp(CC, 'dwg-save.js');
const { readDxf, writeDxf } = await imp(CC, 'dxf.js');
const { writeDxf2000 } = await imp(CC, 'dxf2000.js');
const { readDwg } = await imp(CC, 'dwg/read.js');
const { solidMeshes, cleanSolids } = await imp(CC, 'acis-cad.js');
const ccAcis = await imp(CC, 'acis/index.js');
const volumes = (doc) => { doc._solidMeshes = null; const sm = solidMeshes(doc, ccAcis); return sm.list.map((x) => (x.body.closed ? x.body.volume : x.body.area)); };
if (!fs.existsSync(path.join(ODA, 'dwg'))) console.log('  skipped the file checks: run tools/acis/oda-fixture.sh once');
else {
  for (const [name, ver] of [['boxWithHole', 'AC1015'], ['torus', 'AC1024'], ['cone', 'AC1032'], ['region', 'AC1018']]) {
    const s = F.SOLIDS[name](400), want = s.volume ?? s.area;
    const db = readDwg(new Uint8Array(fs.readFileSync(path.join(ODA, 'dwg', `${name}-${ver}.dwg`))));
    const input = importDwg(db, { versionTag: ver });
    const doc = new Doc(); doc.load(input);
    ok(doc.solids.length === 1 && doc.model.size === 0, `${name} ${ver}: the solid is kept, not a 2D object (${doc.solids.length} kept, ${doc.model.size} 2D)`);
    ok((input.report.notes || []).some((n) => /3D solids \(ACIS\)/.test(n)) && !input.report.skipped?.[s.closed ? '3DSOLID' : 'REGION'], `${name} ${ver}: the report says so, and does not count it as skipped`);
    const v = volumes(doc);
    ok(v.length === 1 && near(v[0], want, 0.015), `${name} ${ver}: the 3D tab's mesh ${v[0]?.toFixed(3)} ≈ ${want.toFixed(3)}`);
    for (const out of ['2000', '2004', '2007', '2010', '2013', '2018']) {
      const saved = saveDwg(doc, { version: out });
      const back = new Doc(); back.load(importDwg(readDwg(saved.bytes), {}));
      const v2 = volumes(back);
      const sameFormat = back.solids[0]?.acis.format === doc.solids[0].acis.format;
      // a SAB solid in a 2000 file: kept as ACIS version 2 (cc-dwg says AutoCAD 2000 itself writes SAT)
      if (out === '2000' && doc.solids[0].acis.format === 'sab') ok(saved.report.notes.some((n) => /SAB data as ACIS version 2/.test(n)), `${name} ${ver} → DWG 2000: the binary (SAB) data is kept and said`);
      ok(back.solids.length === 1 && sameFormat && near(v2[0], v[0], 1e-9) && (back.solids[0].acis.format !== 'sab' || back.solids[0].acis.data === doc.solids[0].acis.data || out >= '2013'), `${name} ${ver} → DWG ${out}: written back, reads the same (${v2[0]?.toFixed(3)})`);
    }
    const r12 = writeDxf(doc), r2000 = writeDxf2000(doc);
    ok([r12, r2000].every((r) => (r.report?.notes || r.notes || []).some((n) => /DWG only/.test(n))), `${name}: DXF R12 and DXF 2000 saves say the solids are not in them`);
  }
  // DXF in: SAT groups (2004) and ACDSDATA (2018)
  for (const f of ['cylinder-AC1018.dxf', 'hemisphere-AC1032.dxf']) {
    const s = F.SOLIDS[f.replace(/-.*/, '')](400);
    const r = readDxf(fs.readFileSync(path.join(ODA, 'dxf', f), 'latin1'));
    const doc = new Doc(); doc.load(r);
    const v = volumes(doc);
    ok(doc.solids.length === 1 && near(v[0], s.volume, 0.015) && !r.report.skipped?.['3DSOLID'], `${f}: kept and drawn (${v[0]?.toFixed(3)} ≈ ${s.volume.toFixed(3)})`);
    const back = new Doc(); back.load(importDwg(readDwg(saveDwg(doc, { version: '2018' }).bytes), {}));
    ok(near(volumes(back)[0], v[0], 1e-9), `${f} → DWG 2018: written back`);
  }
  // several drawings: the solids move with their drawing
  {
    const a = new Doc(); a.load(importDwg(readDwg(new Uint8Array(fs.readFileSync(path.join(ODA, 'dwg', 'box-AC1032.dwg')))), {}));
    const b = new Doc();
    a.swapContent(b);
    ok(a.solids.length === 0 && b.solids.length === 1, 'swapping drawings (tabs) moves the solids with their drawing');
  }
}
{
  const c = cleanSolids([{ type: '3DSOLID', layer: 'A', color: 3, acis: { format: 'sat', data: 'x' } }, { type: 'LINE', acis: { data: 'x' } }, { type: 'REGION', color: 'red', acis: { format: 'evil', data: 'y' } }, null, { type: 'BODY', acis: { data: 5 } }]);
  ok(c.length === 2 && c[1].color === null && c[1].acis.format === 'sat' && c[0].color === 3, 'a file\'s solids list is cleaned (types, colours, formats, data)');
  const d = new Doc(); d.load({ solids: c });
  ok(d.solids.length === 2, 'doc.load keeps the cleaned list');
}
// the corpus' own solids, when here: kept, drawn, saved back
{
  const f = path.join(HOME, 'testfiles/dwg-samples/example_2010.dwg');
  if (fs.existsSync(f)) {
    const doc = new Doc(); doc.load(importDwg(readDwg(new Uint8Array(fs.readFileSync(f))), { versionTag: 'AC1024' }));
    const sm = solidMeshes(doc, ccAcis);
    const acisOf = (d) => d.solids.filter((s) => s.acis && !s.planOnly);   // sg-2323: the list also keeps the file's polyface mesh (plan wireframe)
    ok(acisOf(doc).length === 3 && sm.solids === 3 && sm.notDrawn.size === 0, `AutoCAD's example_2010.dwg: 3 solids kept and drawn (${acisOf(doc).length}, ${sm.solids})`);
    const back = new Doc(); back.load(importDwg(readDwg(saveDwg(doc, { version: '2010' }).bytes), {}));
    ok(acisOf(back).length === 3 && acisOf(back).every((s, i) => s.acis.data === acisOf(doc)[i].acis.data) && back.solids.filter((s) => s.mesh).length === 1, 'saved as DWG 2010: the same ACIS data, byte for byte (and the polyface mesh back too)');
  }
}

section('solids inside blocks (MW.770)');
{
  const { placedSolids, solidShown } = await imp(CC, 'acis-cad.js');
  const ex = await imp(CC, 'acis-export.js');
  const boxes = (sm) => sm.list.map((x) => x.body.box.map((v) => Math.round(v) + 0).join(','));
  const signed = (b) => { let v = 0; const P = b.positions, T = b.triangles; for (let i = 0; i < T.length; i += 3) { const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => P[3 * T[i + k] + j])); v += (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6; } return v; };
  const meshes = (d) => solidMeshes(d, ccAcis);
  const want = ['800,100,0,1000,500,150', '1500,0,0,1900,200,150', '3100,300,250,3500,500,400'];
  const doc = new Doc(); doc.load(F.blockDrawing());
  const sm = meshes(doc);
  ok(sm.solids === 3 && sm.list.length === 3 && sm.drawn === 18 && doc.solids.length === 0, `one solid in a block, three references: three solids (${sm.solids}, ${sm.drawn} faces)`);
  ok(JSON.stringify(boxes(sm)) === JSON.stringify(want), 'turned, mirrored and nested: each where its reference puts it ' + boxes(sm).join(' | '));
  ok(sm.list.every((x) => x.body.closed && near(x.body.volume, 400 * 200 * 150, 1e-9) && near(signed(x.body), 400 * 200 * 150, 1e-9)), 'every copy, the mirrored one too, has its faces turned outwards');
  ok(sm.list.map((x) => x.layer).join() === '0,RED,GREEN' && sm.list[0].color === 5 && sm.list[1].color === null && sm.list[1].colorLayer === 'RED', 'layer 0 and ByBlock come from the reference');
  ok(meshes(doc) === sm, 'nothing changed: the same meshes');
  doc.change('LINE', () => doc.add({ type: 'line', layer: '0', x1: 0, y1: 1, x2: 2, y2: 1 }, doc.model));
  ok(meshes(doc) === sm, 'an edit that moved no solid: the same meshes');
  const [idA, a] = [...doc.model].find(([, e]) => e.type === 'insert');
  doc.change('MOVE', () => doc.update(idA, { ...a, x: a.x + 100 }, doc.model));
  ok(boxes(meshes(doc))[0] === '900,100,0,1100,500,150', 'a moved reference moves its solid');
  doc.change('ERASE', () => doc.remove(idA, doc.model));
  ok(meshes(doc).solids === 2, 'an erased reference takes its solid with it');
  doc.undo();
  ok(meshes(doc).solids === 3, 'undo brings it back');
  doc.setLayer('RED', { on: false });
  const shownNow = meshes(doc).list.filter((x) => solidShown(doc, x));
  ok(shownNow.length === 2 && !shownNow.some((x) => x.layer === 'RED'), 'a layer turned off hides the solids on it');
  ok(ex.solidTriangles(doc, ccAcis, 1).length === 2, 'export leaves the hidden one out');
  doc.setLayer('RED', { on: true });
  doc.setLayer('GREEN', { frozen: true });
  ok(meshes(doc).list.filter((x) => solidShown(doc, x)).length === 2, 'a frozen layer of an outer reference hides what is inside it');
  doc.setLayer('GREEN', { frozen: false });
  ok(ex.countTriangles(ex.solidTriangles(doc, ccAcis, 1)) === meshes(doc).triangles && meshes(doc).triangles === 36, 'export holds the placed copies once (36 triangles)');
  doc.orsHidden = new Set([idA]); doc.orsHiddenVersion = 1;
  ok(meshes(doc).solids === 2, 'a hidden reference hides its solid');
  doc.orsHidden = null; doc.orsHiddenVersion = 2;
  for (const out of ['2000', '2010', '2018']) {
    const back = new Doc(); back.load(importDwg(readDwg(saveDwg(doc, { version: out }).bytes), {}));
    const b = meshes(back);
    ok(back.solids.length === 0 && back.blocks.get('PART')?.solids?.length === 1 && b.solids === 3 && JSON.stringify(boxes(b).sort()) === JSON.stringify(['900,100,0,1100,500,150', ...want.slice(1)].sort()), `saved as DWG ${out} and reopened: the same three, no extra copies (${b.solids}: ${boxes(b).join(' | ')})`);
  }
  ok(placedSolids(F.blockDrawing()).length === 3, 'a reader\'s drawing counts the same three (the fineness question when opening)');
  const self = new Doc(); self.load({ blocks: [{ name: 'S', entities: [{ type: 'insert', block: 'S', x: 1, y: 0, layer: '0' }, { type: 'insert', block: 'S', x: 0, y: 1, layer: '0' }], solids: F.blockDrawing().blocks[0].solids }], entities: [{ type: 'insert', block: 'S', x: 0, y: 0, layer: '0' }] });
  const t0 = Date.now();
  ok(placedSolids(self).length === 100000 && Date.now() - t0 < 5000, 'a block inside itself stops at the limit');
}

section('ModelCraft');
const { Model, solidInfo } = await imp(MC, 'model.js');
const { importDWG, importDXF } = await imp(MC, 'io.js');
const mcAcis = await imp(MC, 'acis/index.js');
const { readDwg: mcRead } = await imp(MC, 'dwg/read.js');
if (fs.existsSync(path.join(ODA, 'dwg'))) {
  for (const f of ['box-AC1032.dwg', 'torus-AC1018.dwg', 'boxWithHole-AC1015.dwg', 'region-AC1024.dwg', 'frustum-AC1032.dxf', 'sphere-AC1015.dxf']) {
    const name = f.replace(/-.*/, ''), s = F.SOLIDS[name](400);
    const m = new Model();
    const p = path.join(ODA, f.endsWith('.dwg') ? 'dwg' : 'dxf', f);
    const r = f.endsWith('.dwg') ? importDWG(m, mcRead(new Uint8Array(fs.readFileSync(p))), 'x', { unit: 'm', acis: mcAcis }) : importDXF(m, fs.readFileSync(p, 'latin1'), 'x', { unit: 'm', acis: mcAcis });
    const kids = [...r.def.insts.values()].map((i) => m.def(i.def));
    const info = kids[0] ? solidInfo(kids[0]) : null;
    const k = r.units ? { in: 0.0254, mm: 0.001, m: 1, ft: 0.3048, cm: 0.01 }[r.units] ?? 1 : 1;
    ok(r.report.solids === 1 && kids.length === 1, `${f}: one group for the solid`);
    if (s.closed) ok(info?.closed && near(Math.abs(info.volume) / k ** 3, s.volume, 0.015), `${f}: a closed solid, volume ${(Math.abs(info?.volume) / k ** 3).toFixed(3)} ≈ ${s.volume.toFixed(3)}`);
    else ok(info && !info.closed && r.report.solidsClosed === 0, `${f}: open faces, not a solid`);
    if (name === 'box') ok([...kids[0].edges.values()].filter((e) => !e.soft).length === 12 && info.faces === 6, `${f}: six faces, twelve edges`);
    if (name === 'sphere') ok([...kids[0].edges.values()].every((e) => e.soft), `${f}: a sphere has no hard edges (smooth)`);
  }
  const m = new Model();
  const r = importDWG(m, mcRead(new Uint8Array(fs.readFileSync(path.join(ODA, 'dwg', 'box-AC1032.dwg')))), 'x', { unit: 'm' });
  ok(r.report.skipped['3DSOLID'] === 1 && r.def.insts.size === 0 && !r.report.solids, 'without the reader: counted as skipped, as before');
}

section('fineness of curved faces (MW.88)');
{
  const plan = await imp(CC, 'acis-plan.js'), ex = await imp(CC, 'acis-export.js'), ui = await imp(CC, 'acis/ui.js');
  plan.setReader(ccAcis);
  const mk = () => ({ solids: ['cylinder', 'sphere', 'torus'].map((n) => ({ type: '3DSOLID', layer: '0', color: null, acis: { format: 'sat', data: F.SOLIDS[n](400).b.sat() } })), layers: new Map() });
  const doc = mk();
  plan.setAcisChoice({ preset: 'normal' });
  const nNormal = solidMeshes(doc, ccAcis).triangles, segN = doc.solids.reduce((n, x) => n + plan.wireOf(x).n, 0);
  ok(nNormal === 910 + 2350 + 4798, `Normal: today's triangle count (${nNormal})`);
  plan.setAcisChoice({ preset: 'fine' });
  const sm = solidMeshes(doc, ccAcis), segF = doc.solids.reduce((n, x) => n + plan.wireOf(x).n, 0);
  ok(sm.triangles > nNormal * 2 && sm.qk.includes('fine'), `Fine: more triangles (${sm.triangles}), the 3D meshes are made again`);
  ok(segF > segN, `Fine: the plan lines follow (${segN} → ${segF} segments)`);
  const tri = ex.solidTriangles(doc, ccAcis, 0.001);
  ok(ex.countTriangles(tri) === sm.triangles, 'export: the solids bring the chosen count');
  const stl = ex.addToSTL(new Uint8Array(0), tri);
  ok(new DataView(stl.buffer).getUint32(80, true) === sm.triangles && stl.length === 84 + sm.triangles * 50, 'STL: the Fine triangle count');
  ok(ex.addToOBJ('v 0 0 0\n', tri).split('\n').filter((l) => l.startsWith('f ')).length === sm.triangles, 'OBJ: the Fine triangle count');
  const glb = ex.addToGLB((() => { const j = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'root' }] })), pad = (4 - (j.length % 4)) % 4, o = new Uint8Array(20 + j.length + pad), d = new DataView(o.buffer); o.fill(0x20, 20); o.set(j, 20); d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, o.length, true); d.setUint32(12, j.length + pad, true); d.setUint32(16, 0x4e4f534a, true); return o; })(), tri);
  { const d = new DataView(glb.buffer), jl = d.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))); ok(g.accessors.filter((a) => a.type === 'SCALAR').reduce((n, a) => n + a.count / 3, 0) === sm.triangles && g.nodes[0].children?.length === 1, 'GLB: the Fine triangle count, one node under the root'); }
  plan.setAcisChoice({ preset: 'custom', angle: 5, sag: 0, maxEdge: 0 });
  ok(solidMeshes(doc, ccAcis).triangles !== sm.triangles, 'Custom 5°: another mesh');
  // the choice kept in the settings is cleaned (untrusted), and means what it says
  ok(ui.cleanChoice({ preset: 'bogus', angle: -3, sag: 'x', maxEdge: 1e99 }).preset === 'normal' && ui.cleanChoice({ preset: 'custom', angle: 5 }).angle === 5, 'a stored choice is cleaned');
  ok(JSON.stringify(ui.qualityOf({ preset: 'custom', angle: 5, sag: 0.01, maxEdge: 0 })) === '{"angle":5,"sag":0.01,"maxEdge":0}' && ui.qualityOf('fine') === 'fine', 'a choice becomes the reader\'s quality');
  plan.setAcisChoice(null);   // back to Normal for any test after
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

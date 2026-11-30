#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * autocad-strict.mjs — sg-2166 regression: "a DWG or DXF made in CadCraft, or exported from BimCraft, does not open in AutoCAD 2024"
 * ("Drawing file is not valid" / "Invalid or incomplete DXF input"). No outside program: every file is checked by our structure
 * validators (tools/dwg-test/structure.mjs for DWG, tools/dwg-test/dxf-structure.mjs for DXF 2000) and read back by our own readers.
 *
 *   CadCraft  a new drawing with a layer, a line, a circle, a text and a dimension → Save as DWG in every version Save as offers
 *             (dwg-save.js DWG_VERSIONS) and DXF 2000 (dxf2000.js); each read back by CadCraft (cc-dwg readDwg / dxf.js readDxf)
 *   BimCraft  a plan (walls, a room name, a label, a dimension) → every format of the export dialog (plan-cad.js CAD_FORMATS: six DWG
 *             versions and DXF 2000); each opened by CadCraft, as the reporter did
 *
 *   runAutocadStrict({ ok, root }) → { files }     (bin suites call it)
 *   node tools/dwg-test/autocad-strict.mjs [--keep <dir>]      on its own; --keep writes the files there
 *
 * What it proves: the files are well-formed by the rules AutoCAD's own files follow. It does not prove AutoCAD opens them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function runAutocadStrict({ ok, root = path.resolve(HERE, '../..'), keep = null }) {
  const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
  const CC = 'public_html/assets/apps/cadcraft/dev/', BC = 'public_html/assets/apps/bimcraft/dev/';
  const { validate } = await imp('tools/dwg-test/structure.mjs');
  const { validateDxf } = await imp('tools/dwg-test/dxf-structure.mjs');
  const { Doc } = await imp(CC + 'doc.js');
  const { saveDwg, DWG_VERSIONS } = await imp(CC + 'dwg-save.js');
  const { writeDxf2000 } = await imp(CC + 'dxf2000.js');
  const { readDxf } = await imp(CC + 'dxf.js');
  const { readDwg } = await imp(CC + 'dwg/read.js');
  const { planCad, cadFile, CAD_FORMATS } = await imp(BC + 'plan-cad.js');
  const files = [];
  const save = (name, data) => { files.push(name); if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, name), data); } };

  // ---- CadCraft: the reporter's kind of drawing
  const d = new Doc();
  d.addLayer({ name: 'Walls', color: 1 });
  d.change('sg-2166', () => {
    d.add({ type: 'line', layer: 'Walls', x1: 0, y1: 0, x2: 100, y2: 0 });
    d.add({ type: 'circle', layer: '0', cx: 50, cy: 50, r: 20 });
    d.add({ type: 'text', layer: '0', x: 0, y: 80, h: 5, rot: 0, s: 'Hello', ha: 'left', va: 'baseline' });
    d.add({ type: 'dim', layer: 'Walls', kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, loc: { x: 50, y: -15 }, rot: 0, text: '' });
  });
  const kinds = (ents) => ents.map((e) => e.type).sort().join();
  for (const { key, code } of DWG_VERSIONS) {
    const { bytes } = saveDwg(d, { version: key });
    save(`cadcraft-${key}.dwg`, bytes);
    const res = validate(bytes, { label: key });
    ok(!res.problems.length, `CadCraft DWG ${key} (${code}): no structural problems`, res.problems.slice(0, 5).join(' | '));
    const m = readDwg(bytes);
    const ms = (m.blocks || []).find((b) => /^\*model_space$/i.test(b.name));
    ok(m.version === code && !m.report.error && kinds(ms?.entities || []) === 'CIRCLE,DIMENSION_LINEAR,LINE,TEXT', `CadCraft DWG ${key}: CadCraft reads it back (line, circle, text, dimension)`, m.report.error || kinds(ms?.entities || []));
    ok((m.tables?.layers || []).some((l) => l.name === 'Walls'), `CadCraft DWG ${key}: the layer is there`);
  }
  {
    const { text } = writeDxf2000(d);
    save('cadcraft-2000.dxf', text);
    const res = validateDxf(text);
    ok(!res.problems.length, 'CadCraft DXF 2000: no structural problems', res.problems.slice(0, 5).join(' | '));
    ok(/\r\n100\r\nAcDbSymbolTable\r\n 70\r\n\d+\r\n100\r\nAcDbDimStyleTable\r\n/.test(text), 'CadCraft DXF 2000: the DIMSTYLE table has its AcDbDimStyleTable subclass');
    const back = readDxf(text);
    ok(kinds(back.entities || []) === 'circle,dim,line,text' && (back.layers || []).some((l) => l.name === 'Walls'), 'CadCraft DXF 2000: CadCraft reads it back (line, circle, text, dimension, the layer)', kinds(back.entities || []));
  }

  // ---- sg-2172: Thai text and a Thai layer name, hatches (a pattern with a hole, a solid) and a dimension with Thai words, in every DWG version
  {
    const th = new Doc();
    th.addLayer({ name: 'ข้อความ', color: 2 });
    th.change('sg-2172', () => {
      th.add({ type: 'text', layer: 'ข้อความ', x: 0, y: 80, h: 5, rot: 0, s: 'บ้านพักอาศัย 2 ชั้น ±0.05 m²', ha: 'left', va: 'baseline' });
      th.add({ type: 'hatch', layer: '0', loops: [[0, 0, 60, 0, 60, 40, 0, 40], [10, 10, 20, 10, 20, 20, 10, 20]], solid: false, pattern: 'ANSI31', pscale: 1, pangle: 0, piso: true });
      th.add({ type: 'hatch', layer: '0', loops: [[70, 0, 90, 0, 90, 20]], solid: true });
      th.add({ type: 'dim', layer: '0', kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, loc: { x: 50, y: -15 }, rot: 0, text: 'กว้าง <> มม.' });
    });
    for (const { key } of DWG_VERSIONS) {
      const { bytes } = saveDwg(th, { version: key });
      save(`cadcraft-thai-${key}.dwg`, bytes);
      const res = validate(bytes, { label: key });
      ok(!res.problems.length, `CadCraft DWG ${key}, Thai drawing: no structural problems`, res.problems.slice(0, 5).join(' | '));
      const m = readDwg(bytes);
      const ents = (m.blocks || []).find((b) => /^\*model_space$/i.test(b.name))?.entities || [];
      const all = JSON.stringify(ents, (k, v) => (typeof v === 'bigint' ? String(v) : k.startsWith('_') ? undefined : v));
      // a solid fill with 3 or 4 straight corners goes in as a SOLID (dwg-save.js), the patterned one as a HATCH
      ok(kinds(ents) === 'DIMENSION_LINEAR,HATCH,SOLID,TEXT' && all.includes('บ้านพักอาศัย 2 ชั้น') && all.includes('กว้าง') && (m.tables?.layers || []).some((l) => l.name === 'ข้อความ'),
        `CadCraft DWG ${key}, Thai drawing: Thai text, layer name, both hatches and the dimension read back`, kinds(ents));
    }
  }

  // ---- BimCraft: a plan through every format of its export dialog
  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const scene = {
    walls: [{ key: 'w1', guid: 'w1', poly: rect(0, 0, 8000, 200), pieces: [rect(0, 0, 8000, 200)] }],
    wallEdges: [[...rect(0, 0, 8000, 6000)]],
    labels: [{ p: [4000, -1500], rot: 0, text: 'Building line' }],
    dims: [{ a: [0, 0], b: [8000, 0], off: -800, text: '8000' }],
    rooms: [{ at: [4000, 3000], label: ['Living', '42.1 m²'] }],
  };
  const model = planCad(scene, { units: 'mm', ratio: 100, kindOf: () => null });
  for (const [k, f] of Object.entries(CAD_FORMATS)) {
    const r = cadFile(model, k);
    save(`bimcraft-${k}.${r.ext}`, r.bytes);
    if (r.ext === 'dwg') {
      const res = validate(r.bytes, { label: k });
      ok(!res.problems.length, `BimCraft ${f.label}: no structural problems`, res.problems.slice(0, 5).join(' | '));
      const m = readDwg(r.bytes);
      ok(m.version === f.version && !m.report.error, `BimCraft ${f.label}: CadCraft opens it`, m.report.error || m.version);
    } else {
      const text = typeof r.bytes === 'string' ? r.bytes : new TextDecoder('latin1').decode(r.bytes);
      const res = validateDxf(text);
      ok(!res.problems.length, `BimCraft ${f.label}: no structural problems`, res.problems.slice(0, 5).join(' | '));
      const back = readDxf(text);
      ok((back.entities || []).length > 0, `BimCraft ${f.label}: CadCraft opens it`, (back.entities || []).length);
    }
  }
  return { files };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const k = process.argv.indexOf('--keep');
  let pass = 0, fail = 0;
  const ok = (c, m, why = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (why !== '' ? ' — ' + why : '')); } };
  const t0 = Date.now();
  await runAutocadStrict({ ok, keep: k > 0 ? process.argv[k + 1] : null });
  console.log(`\n${pass} passed, ${fail} failed (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(fail ? 1 : 0);
}

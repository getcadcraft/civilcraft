#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw178.mjs — 0.14 MW.178: assembly drawings with a hatch per part and parts left uncut in sections (mesh kernel); a color
 * on notes, dimensions, balloons and symbols of drawing sheets, through the PDF, SVG, DXF and DWG writers; Print in black.
 *   node tools/partcraft-test/test-mw178.mjs        (or runMw178Tests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gearbox } from './mw178-fixture.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runMw178Tests({ ok, section, M = null }) {
  (await import(DEV + 'i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const m = { A: await import(DEV + 'assembly.js'), P: await import(DEV + 'part.js'), S: await import(DEV + 'sketch.js') };
  const K = await import(DEV + 'kernel.js'), D = await import(DEV + 'drawing.js'), SH = await import(DEV + 'asm-sheet.js'), C = await import(DEV + 'drawing-cut.js'), DM = await import(DEV + 'drawing-model.js');
  if (!M) {
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    M = await Module(); M.setup();
  }
  const { asm, ids } = gearbox(m);
  const builds = new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, K.regenerate(p.part, M)]));
  const world = m.A.placeAll(asm, builds).world;
  const scene = SH.asmScene(asm, builds, world);
  const cutParts = (v) => [...new Set((v.cuts || []).map((c) => c.part))].sort().join();
  const list = (...k) => k.map((x) => ids[x]).sort().join();

  section('MW.178 the hatch table');
  {
    const t = Array.from({ length: 18 }, (_, i) => C.autoHatch(i + 1));
    ok(t.slice(0, 6).map((h) => h.angle).join() === '45,135,30,120,60,150' && t.slice(0, 6).every((h) => h.spacing === 2.5), 'parts 1 to 6: 45, 135, 30, 120, 60, 150 degrees at 2.5 mm');
    ok(t.slice(6, 12).every((h, i) => h.angle === t[i].angle && h.spacing === 3.75), 'parts 7 to 12: the same angles at 1.5 times the spacing');
    ok(t.every((h, i) => !i || h.angle !== t[i - 1].angle || h.spacing !== t[i - 1].spacing), 'neighbors in the list differ');
    ok(JSON.stringify(C.autoHatch(5)) === JSON.stringify(C.autoHatch(5)) && !/Math\.random/.test(fs.readFileSync(DEV + 'drawing-cut.js', 'utf8')), 'the same every time (no random numbers)');
  }

  section('MW.178 sections cut part by part');
  const d = SH.asmDrawingNew(asm, builds, world, M);
  ok(d.cut?.each === true && d.cut.fasteners === true, 'a new assembly drawing hatches each part and leaves fasteners uncut');
  ok(scene.fasteners.join() === ids.screw, 'the marked screw part is known as a fastener');
  d.section = { of: 'front' };
  d.views = [{ id: 'v1', type: 'section', look: 'front', at: -4, letter: 'C' }];
  const dataOf = (dr) => SH.asmViewData(scene, dr, M);
  let data = dataOf(d);
  ok(cutParts(data.views.section) === list('housing', 'cover', 'shaft') && cutParts(data.views.v1) === list('housing', 'cover', 'shaft'), 'screws are not cut; housing, cover and shaft are, in both sections');
  const topOf = (v) => v.box.v1;
  ok(Math.abs(topOf(data.views.section) - 65) < 1e-3, 'the screw heads (whole) and the shaft end are in the view');
  d.cut.uncut = [ids.shaft];
  data = dataOf(d);
  ok(cutParts(data.views.section) === list('housing', 'cover') && cutParts(data.views.v1) === list('housing', 'cover'), 'the shaft added to Left uncut is not cut in any section');
  // the housing's cut face stops at a screw: its tap drill is 5 mm across, the screw 6 mm
  const housingCut = data.views.section.cuts.find((c) => c.part === ids.housing).segs;
  const upright = (x) => housingCut.filter((s) => Math.abs(s[0] - x) < 0.05 && Math.abs(s[2] - x) < 0.05);
  ok(upright(38).length > 0 && upright(37.5).length > 0 && upright(37.5).every((s) => Math.max(s[1], s[3]) < 26.01), 'the cut face of the housing ends at the screw; the narrower tap hole shows only below the screw’s end');
  d.cut.views = { v1: [] };
  data = dataOf(d);
  ok(cutParts(data.views.v1) === list('housing', 'cover', 'shaft') && cutParts(data.views.section) === list('housing', 'cover'), 'a section with a list of its own overrides the drawing’s (fasteners stay uncut)');
  delete d.cut.views;
  d.cut.fasteners = false;
  data = dataOf(d);
  ok(cutParts(data.views.section) === list('housing', 'cover', 'screw'), 'switch off: the screws are cut');
  d.cut.fasteners = true;
  d.cut.uncut = [ids.shaft];
  ok(DM.geometryKey(d) !== DM.geometryKey({ ...d, cut: { ...d.cut, uncut: [] } }) && DM.geometryKey(d) === DM.geometryKey({ ...d, cut: { ...d.cut, hatch: { x: { angle: 1, spacing: 2 } } } }), 'the views are made again when what is cut changes, not for a hatch choice');

  section('MW.178 the hatch on the sheet');
  data = dataOf(d);
  const info = () => SH.asmInfo(scene, asm, builds, d);
  const inf = info();
  ok(inf.hatchFor(ids.housing).angle !== inf.hatchFor(ids.cover).angle, 'housing ' + inf.hatchFor(ids.housing).angle + '° and cover ' + inf.hatchFor(ids.cover).angle + '° differ');
  const sheetOf = () => D.composeSheet(data, { name: 'G', drawing: d, sheetId: 's1', asm: info(), date: new Date('2026-01-02') });
  const angles = (sheet, view) => {
    const map = sheet.maps[view], seen = new Map();
    for (const s of sheet.strokes.find((q) => q.width === 0.18 && !q.dash).segs) {
      if (Math.min(s[0], s[2]) < map.x - 0.1 || Math.max(s[0], s[2]) > map.x + map.w + 0.1 || Math.min(s[1], s[3]) < map.y - 0.1 || Math.max(s[1], s[3]) > map.y + map.h + 0.1) continue;
      const a = Math.round(((Math.atan2(s[3] - s[1], s[2] - s[0]) * 180 / Math.PI) % 180 + 180) % 180);
      seen.set(a, (seen.get(a) || 0) + 1);
    }
    return seen;
  };
  const first = sheetOf();
  const a1 = angles(first, 'section'), a2 = angles(first, 'v1');
  const [ha, ca] = [inf.hatchFor(ids.housing).angle, inf.hatchFor(ids.cover).angle];
  ok(a1.get(ha) > 3 && a1.get(ca) > 1 && a2.get(ha) > 3 && a2.get(ca) > 1, 'both sections carry the housing’s and the cover’s angles: ' + JSON.stringify([[...a1], [...a2]]));
  d.cut.hatch = { [ids.cover]: { angle: ca, spacing: 6 } };
  const wide = sheetOf();
  ok(angles(wide, 'section').get(ca) < a1.get(ca) && angles(wide, 'v1').get(ca) < a2.get(ca) && angles(wide, 'section').get(ha) === a1.get(ha), 'a wider spacing by hand for the cover: both sections follow, the housing is unchanged');
  d.cut.hatch[ids.cover] = { angle: 90, spacing: 4, pattern: 'ANSI37' };
  const crossed = angles(sheetOf(), 'section');
  ok(crossed.get(90) > 0 && crossed.get(0) > 0, 'another pattern (crossed lines) turned to 90 degrees is drawn');
  delete d.cut.hatch;
  ok(JSON.stringify(sheetOf().strokes) === JSON.stringify(first.strokes), 'Automatic puts it back exactly');

  section('MW.178 broken-out, aligned and detail views');
  {
    const e = { ...d, section: { of: 'front' }, detail: { of: 'section', at: [30, 40], r: 15, scale: 2 },
      views: [{ id: 'v2', type: 'section', of: 'top', line: [[-60, 0], [0, 0], [30, 40]], letter: 'D' }],
      breakouts: [{ id: 'k1', of: 'front', at: [0, 30], r: 45, depth: 0 }] };
    const q = dataOf(e);
    ok(!q.missing.length && cutParts(q.breakouts.k1) === list('housing', 'cover'), 'a broken-out section cuts housing and cover; shaft and screws stay whole');
    ok(cutParts(q.views.v2) === list('housing', 'cover'), 'an aligned section too');
    const sh = D.composeSheet(q, { name: 'G', drawing: e, sheetId: 's1', asm: SH.asmInfo(scene, asm, builds, e), date: new Date('2026-01-02') });
    ok([45, 135].every((g) => angles(sh, 'detail').get(g) > 0) && [45, 135].every((g) => angles(sh, 'front').get(g) > 0), 'a detail of the section and the broken-out front view carry each part’s own angle');
  }

  section('MW.178 stored and older drawings');
  d.cut.hatch = { [ids.cover]: { angle: 10, spacing: 3 } };
  asm.drawing = d;
  const back = m.A.readAssembly(m.A.toJSON(asm));
  ok(JSON.stringify(back.drawing.cut) === JSON.stringify(d.cut), 'hatch choices and the uncut list are saved and read back');
  ok(C.readCut({ hatch: { x: { angle: 'a', spacing: 2 } }, uncut: ['<b>'] }) === null, 'bad values in a file are dropped');
  const old = SH.asmDrawingNew(asm, builds, world, M);
  delete old.cut;
  old.section = { of: 'front' };
  const od = dataOf(old);
  ok(!od.views.section.cuts && old.cut === undefined, 'a drawing saved before has no per-part cut: all cut and hatched alike');
  delete asm.drawing;

  section('MW.178 colors');
  const CO = await import(DEV + 'drawing-color.js'), I = await import(DEV + 'drawing-items.js'), G = await import(DEV + 'gdt.js'), SVG = await import(DEV + 'drawing-svg.js'), DXF = await import(DEV + 'drawing-dxf.js'), DWG = await import(DEV + 'drawing-dwg.js'), DS = await import(DEV + 'drawing-dim-store.js'), DD = await import(DEV + 'drawing-dims.js');
  const RED = '#c0161c', BLUE = '#1447b8';
  const part = asm.parts[ids.housing].part;
  const pdata = D.meshViews(builds.get(ids.housing).mesh, { M, drawing: {} });
  const pd = {
    section: null, detail: null,
    notes: [{ id: 'g1', kind: 'datum', view: 'front', at: [0, 0], off: [10, 10], letter: 'A' }],
    dims: [{ id: 'm1', view: 'front', type: 'h', refs: [{ k: 'uv', uv: [-50, 0] }, { k: 'uv', uv: [50, 0] }], off: [0, -10] }, { id: 'm2', view: 'front', type: 'v', refs: [{ k: 'uv', uv: [-50, 0] }, { k: 'uv', uv: [-50, 40] }], off: [-10, 0] }],
    items: [{ id: 'a1', kind: 'note', sheet: 's1', at: [30, 280], s: 'CHECK THIS', h: 3.5, frame: true }, { id: 'a2', kind: 'sketch', sheet: 's1', shape: 'line', pts: [[20, 20], [60, 30]], pen: 'thin', ends: 'end' }],
  };
  const model = DD.dimModel(part, builds.get(ids.housing));
  const make = () => D.composeSheet(pdata, { name: 'P', drawing: pd, model, annotate: G.annotationGeometry, date: new Date('2026-01-02') });
  const pdfOf = async (sheet) => {
    const bytes = (await D.toPdf(sheet)).bytes;
    const text = Buffer.from(bytes).toString('latin1');
    const zlib = await import('node:zlib');
    return [...text.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((q) => { try { return zlib.inflateSync(Buffer.from(q[1], 'latin1')).toString('latin1'); } catch { return q[1]; } }).join('\n');
  };
  const black = make(), blackPdf = await pdfOf(black);
  ok(!black.strokes.some((q) => q.color) && !black.texts.some((q) => q.color) && !/\nq [0-9.]+ [0-9.]+ [0-9.]+ (RG|rg)\n/.test(blackPdf), 'without colors nothing in the draw list or the PDF names one');
  CO.setColor(pd, ['a1', 'm1', 'm2'], RED);
  const red = make(), redPdf = await pdfOf(red);
  const redTexts = red.texts.filter((q) => q.color === RED).map((q) => q.text);
  ok(redTexts.includes('CHECK THIS') && redTexts.includes('100') && redTexts.includes('40') && red.strokes.filter((q) => q.color === RED).length >= 2 && red.fills.filter((q) => q.color === RED).length === 4, 'a note and two dimensions in red: their words, lines and arrowheads: ' + redTexts.join('|'));
  const rgb = CO.rgbUnit(RED).map((v) => String(+v.toFixed(4))).join(' ');
  ok(redPdf.includes('q ' + rgb + ' RG') && redPdf.includes('q ' + rgb + ' rg') && new RegExp('q ' + rgb.replace(/\./g, '\\.') + ' rg\\nBT[^\\n]*\\(CHECK THIS\\)').test(redPdf), 'the PDF draws those lines and that text in red');
  ok(red.strokes.some((q) => !q.color) && red.texts.some((q) => !q.color), 'the rest of the sheet stays black');
  const plain = CO.blackSheet(red);
  ok(!plain.strokes.some((q) => q.color) && !plain.texts.some((q) => q.color) && !plain.fills.some((q) => q.color) && !/ (RG|rg)\nBT/.test(await pdfOf(plain)), 'Print in black takes every color out');
  const svg = SVG.sheetSvg(red, { title: 't' });
  ok(svg.includes('stroke="' + RED + '"') && svg.includes('fill="' + RED + '"') && !SVG.sheetSvg(plain, { title: 't' }).includes(RED), 'the SVG carries the color, and not when printed in black');
  const dxf = DXF.sheetDxf(red, { title: 't' }), dwg = DWG.sheetDwgModel(red, { title: 't' });
  const { aciFromRgb } = await import(DEV + 'dwg/write.js');
  ok(dxf.split('\n').some((l, i, all) => l.trim() === '62' && all[i + 1].trim() === String(aciFromRgb(0xc0161c))) && dwg.blocks[0].entities.some((e) => e.type === 'TEXT' && e.color.rgb === 0xc0161c) && DWG.sheetDwg(red, { title: 't' }).length > 1000, 'DXF gets the nearest color number; the DWG is written from the same colors');
  pd.colors = { balloons: BLUE, dims: RED };
  const had = CO.idsNow(pd);
  DS.addDim(pd, { view: 'front', type: 'h', refs: [{ k: 'uv', uv: [-50, 0] }, { k: 'uv', uv: [0, 0] }], off: [0, -20] });
  I.addItem(pd, { kind: 'balloon', view: 'front', inst: 'i1', p: [0, 0, 0], at: [0, 0], off: [10, 10] });
  I.addItem(pd, { kind: 'note', sheet: 's1', at: [1, 1], s: 'x', h: 3 });
  CO.startColors(pd, had);
  ok(pd.items.find((q) => q.kind === 'balloon').color === BLUE && pd.dims.at(-1).color === RED && !pd.items.at(-1).color && pd.dims[0].color === RED, 'new things take the starting color of their kind; others and old ones are left');
  CO.setColor(pd, ['g1'], BLUE);
  ok(make().texts.some((q) => q.color === BLUE && q.text === 'A'), 'a datum symbol takes a color too');
  part.drawing = pd;
  const read = m.P.readPart(m.P.toJSON(part)).drawing;
  ok(read.dims[0].color === RED && read.notes[0].color === BLUE && read.items[0].color === RED && read.colors.dims === RED && read.colors.balloons === BLUE, 'colors and starting colors are saved and read back');
  ok(CO.readColor('red') === null && CO.readColor('#000000') === null && CO.readColor('#AABBCC') === '#aabbcc' && CO.readColor('#abc"><x') === null, 'only #rrggbb is taken; black is no color');
  CO.setColor(pd, ['a1'], null);
  ok(!('color' in pd.items[0]), 'Black takes the color off');
  delete part.drawing;

  // 0.14 MW.554: the bodies of one part take the place of the parts (the key is the body's id)
  section('MW.554 sections of a part cut body by body');
  const bid = { housing: 'f2', cover: 'f3', shaft: 'f4:2' };
  const pieces = scene.mesh.pieces.map((p) => ({ ...p, part: bid[Object.keys(ids).find((k) => ids[k] === p.part)] || 'f9' }));
  const bodyData = (cut) => D.meshViews({ ...scene.mesh, pieces, cut: (v) => C.uncutFor(cut, v) }, { M, section: { of: 'front' }, drawing: { section: { of: 'front' }, views: [{ id: 'v1', type: 'section', look: 'front', at: -4, letter: 'C' }], cut } });
  let bd = bodyData({ each: true });
  ok(['f2', 'f3', 'f4:2'].every((k) => (bd.views.section.cuts || []).some((c) => c.part === k)), 'the cut faces belong to bodies: f2, f3 and f4:2 (ids with a colon)');
  ok((bd.views.v1.cuts || []).some((c) => c.part === 'f4:2'), 'a second section of the same part has them too');
  const hs = ['f2', 'f3', 'f4:2'].map((k) => C.hatchOf({ each: true }, k, C.bodyPlace(k)));
  ok(new Set(hs.map((h) => h.angle + '/' + h.spacing)).size === 3, 'three bodies, three different hatches');
  ok(C.bodyPlace('f3') === 3 && C.bodyPlace('f4:2') === 5 && C.bodyPlace('weird') === 1, 'a body’s place comes from its id, not from its rank: removing a body moves no other hatch');
  bd = bodyData({ each: true, uncut: ['f4:2'] });
  ok(!(bd.views.section.cuts || []).some((c) => c.part === 'f4:2') && (bd.views.section.cuts || []).some((c) => c.part === 'f2'), 'a body left uncut has no cut face; the others keep theirs');
  const rc = C.readCut({ each: true, uncut: ['f4:2', 'bad key!'], hatch: { 'f3@f1#2': { angle: 30, spacing: 2.5 }, f2: { angle: 30, spacing: 0 } } });
  ok(rc.uncut.join() === 'f4:2' && rc.hatch['f3@f1#2'].angle === 30 && !rc.hatch.f2, 'a file keeps body ids and the hand-set hatch; a bad id or spacing is dropped');
  ok(C.readCut(undefined) === null && C.hatchOf(null, 'f2', 2).angle === 45, 'a drawing saved before this has no cut: the plain hatch');
  const one = C.compactMesh({ positions: new Float64Array([9, 9, 9, 0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([1, 2, 3]) });
  ok(one.positions.length === 9 && one.indices.join() === '0,1,2', 'one body’s triangles keep only their own vertices');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let passed = 0, failed = 0;
  await runMw178Tests({ section: (s) => console.log('\n== ' + s), ok: (c, name) => { if (c) passed++; else failed++; console.log((c ? '  ok  ' : '  FAIL ') + name); } });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

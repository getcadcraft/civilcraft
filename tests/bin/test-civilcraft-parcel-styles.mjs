#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-parcel-styles.mjs: CivilCraft 0.15 parcel styles (parcel-styles.js), DOM-free, in Node.
 *
 *   node bin/test-civilcraft-parcel-styles.mjs [--build dev|x.y] [--verbose]
 *
 * By hand: a 100 × 50 rectangle with lines at 0° every 10 has 5 inside lines (length 500, plus the edge the half-open rule
 * takes); at 90° ten; a concave U keeps odd-even spans; a line through a corner does not flip; curves are followed; the
 * cap widens the spacing; styles are cleaned, given, deleted; layers; DXF and PDF get the lines; the project file and Undo.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await mod('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PS = await mod('parcel-styles.js');
const SC = await mod('scene.js');
const PL = await mod('plot.js');
const DXF = await mod('dxf.js');
const PJ = await mod('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' ' + JSON.stringify(x).slice(0, 300) : '')); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m} (${a} vs ${b}, ±${tol})`);
const section = (s) => console.log('\n== ' + s);
const len = (segs) => segs.reduce((m, s) => m + Math.hypot(s[2] - s[0], s[3] - s[1]), 0);
const inside = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const allInside = (ring, segs) => segs.every((s) => inside(ring, (s[0] + s[2]) / 2, (s[1] + s[3]) / 2) || [[0, 1e-6], [0, -1e-6], [1e-6, 0], [-1e-6, 0]].some(([dx, dy]) => inside(ring, (s[0] + s[2]) / 2 + dx, (s[1] + s[3]) / 2 + dy)));
const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

section('clipping');
{
  const r = box(0, 0, 100, 50);
  const a = PS.hatchSegments(r, { pattern: 'lines', angle: 0, spacing: 10 });
  ok(a.segs.length === 5 && a.factor === 1, '0°, every 10: five lines of the rectangle', a.segs.length);
  near(len(a.segs), 500, 1e-9, 'each 100 long');
  const b = PS.hatchSegments(r, { pattern: 'lines', angle: 90, spacing: 10 });
  near(len(b.segs), 500, 1e-9, '90°: ten lines 50 long');
  const d = PS.hatchSegments(r, { pattern: 'lines', angle: 45, spacing: 2 });
  near(len(d.segs) * 2, 5000, 100, '45°: total length × spacing = the area');
  ok(allInside(r, d.segs), '45°: every piece inside');
  const u = [{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: 60 }, { x: 60, y: 60 }, { x: 60, y: 20 }, { x: 30, y: 20 }, { x: 30, y: 60 }, { x: 0, y: 60 }];
  const c = PS.hatchSegments(u, { pattern: 'lines', angle: 0, spacing: 5 });
  ok(allInside(u, c.segs), 'concave U: every piece inside');
  near(len(c.segs), 90 * 4 + 60 * 8, 1e-9, 'concave U: full width under the notch, two arms above it');
  ok(c.segs.filter((s) => Math.abs(s[1] - 40) < 1e-9).length === 2, 'a line through the notch has two spans');
  const dia = [{ x: 0, y: -10 }, { x: 10, y: 0 }, { x: 0, y: 10 }, { x: -10, y: 0 }];
  const e = PS.hatchSegments(dia, { pattern: 'lines', angle: 0, spacing: 5 });
  near(len(e.segs), 10 + 20 + 10, 1e-9, 'lines through the corners of a diamond do not flip inside and outside');
  const peak = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 10, y: 10 }, { x: 0, y: 20 }];
  const f = PS.hatchSegments(peak, { pattern: 'lines', angle: 0, spacing: 10 });
  near(len(f.segs.filter((s) => Math.abs(s[1] - 10) < 1e-9)), 20, 1e-9, 'a line touching a re-entrant corner keeps the whole width');
  const far = box(5e6, 4e6, 5e6 + 100, 4e6 + 50);
  near(len(PS.hatchSegments(far, { pattern: 'lines', angle: 0, spacing: 10 }).segs), 500, 1e-6, 'at state-plane coordinates');
  for (const p of PS.PATTERNS) {
    const g = PS.hatchSegments(u, { pattern: p, angle: 30, spacing: 4 });
    ok(g.segs.length > 5 && allInside(u, g.segs), 'pattern ' + p + ' inside the outline', g.segs.length);
  }
  ok(PS.PATTERNS.length >= 6, 'six or more patterns');
}

section('curves');
const curved = { id: 'r1', name: 'Curved', pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100, b: 1 }] };   // the left side bows out to x = -50
{
  const st = PS.cleanStyle({ id: 'ps1', name: 'a', fill: 'hatch', angle: 0, spacing: 10 });
  const r = PS.parcelItems(curved, st, { unitPerMm: 1 });
  const segs = r.items.find((i) => i.kind === 'segs').segs;
  const mid = segs.find((s) => Math.abs(s[1] - 50) < 1e-9);
  near(Math.min(mid[0], mid[2]), -50, 0.011, 'the hatch follows the curved side to its bulge (within the parcel tolerance)');
}

section('the cap');
{
  const big = box(0, 0, 2000, 2000);
  const t0 = Date.now();
  for (const p of PS.PATTERNS) {
    const r = PS.hatchSegments(big, { pattern: p, angle: 45, spacing: 0.05 });
    ok(r.factor > 1 && r.segs.length <= PS.MAX_HATCH && r.segs.length > PS.MAX_HATCH / 4, p + ': capped, spacing widened', [r.segs.length, r.factor]);
  }
  ok(Date.now() - t0 < 4000, 'no stall (' + (Date.now() - t0) + ' ms for all patterns)');
  const teeth = [];
  for (let i = 0; i < 1000; i++) teeth.push({ x: i * 2, y: 0 }, { x: i * 2 + 1, y: 1000 });
  teeth.push({ x: 2000, y: -10 }, { x: 0, y: -10 });
  const t1 = Date.now(), z = PS.hatchSegments(teeth, { angle: 0, spacing: 0.01 });
  ok(z.segs.length <= PS.MAX_HATCH && Date.now() - t1 < 4000, 'a comb of 1000 teeth is capped without stalling', [z.segs.length, Date.now() - t1]);
  const st = PS.cleanStyle({ id: 'ps1', name: 'a', fill: 'hatch', spacing: 1 });
  const many = Array.from({ length: 12 }, (_, i) => ({ id: 'r' + i, name: 'p' + i, style: 'ps1', pts: box(i * 3000, 0, i * 3000 + 2000, 2000) }));
  const all = PS.styledParcels(many, [PS.readyStyles()[0], st], { unitPerMm: 0.05 });
  const total = [...all.report.values()].reduce((m, r) => m + r.count, 0);
  ok(total <= PS.MAX_HATCH_ALL && total > 20000 && [...all.report.values()].every((r) => r.factor > 1), 'capped in all too', total);
}

section('styles');
{
  const ready = PS.readyStyles();
  ok(ready.map((s) => s.name).join() === 'Standard,Lot,Right of way,Easement,Open space', 'the ready styles', ready.map((s) => s.name));
  const std = ready[0];
  ok(std.fill === 'none' && std.layer === 'V-PROP' && !std.color && !std.weight && std.labels, 'Standard is today\'s look');
  const c = PS.cleanStyle({ id: 'ps4', name: '  A\u0007b'.padEnd(200, 'x'), color: 'red', weight: 99, layer: 'v prop/<x>'.repeat(9), fill: 'gradient', strength: 500, pattern: '../x', angle: -45, spacing: 0 });
  ok(c.name.length <= 60 && !/[\u0000-\u001f]/.test(c.name) && c.color === '' && c.weight === 2 && /^[A-Z0-9$_-]{1,26}$/.test(c.layer) && c.fill === 'none' && c.strength === 100 && c.pattern === 'lines' && c.angle === 315 && c.spacing === 0.3, 'an untrusted style is cleaned', c);
  ok(PS.cleanStyle({ id: '<x>' }) === null && PS.cleanStyle(null) === null, 'bad ids refused');
  ok(PS.cleanStyles([{ id: 'ps1', name: 'a' }, { id: 'ps1', name: 'b' }]).map((s) => s.id).join() === 'std,ps1', 'ids once, Standard put back');
  const state = { parcels: [{ id: 'r1', pts: box(0, 0, 10, 10) }, { id: 'r2', pts: box(20, 0, 30, 10) }] };
  ok(PS.stylesOf(state).length === 5 && !state.parcelStyles, 'reading does not write');
  PS.setParcelStyle(state, ['r2'], 'ease');
  ok(state.parcels[1].style === 'ease' && !state.parcels[0].style, 'one parcel given Easement');
  PS.addStyle(state, 'ps9', 'Tint', { fill: 'solid' });
  PS.setParcelStyle(state, ['r1', 'r2'], 'ps9');
  ok(state.parcels.every((p) => p.style === 'ps9') && PS.parcelsUsing(state, 'ps9').length === 2, 'two at once');
  ok(PS.deleteStyle(state, 'ps9', 'lot') && state.parcels.every((p) => p.style === 'lot') && !state.parcelStyles.some((s) => s.id === 'ps9'), 'delete gives the parcels the style asked for');
  ok(!PS.deleteStyle(state, 'std', 'lot'), 'Standard stays');
  ok(PS.styleOf({ style: 'ps404' }, PS.stylesOf(state)).id === 'std', 'a missing style = Standard');
  ok(PS.updateStyle(state, 'ease', { angle: 135, spacing: 6, name: '' }) && state.parcelStyles.find((s) => s.id === 'ease').angle === 135 && state.parcelStyles.find((s) => s.id === 'ease').name === 'Easement', 'an edit keeps the name when the new one is empty');
}

section('scene items, layers, DXF, PDF');
{
  const ease = PS.readyStyles()[3];
  const p = { id: 'r1', name: 'Plain', style: 'ease', pts: box(0, 0, 200, 100) };
  const PC = await mod('parcels.js');
  const std = PS.styledParcels([{ ...p, style: undefined }], PS.readyStyles(), { unitPerMm: 1 }).items;
  ok(JSON.stringify(std) === JSON.stringify(PC.parcelLabels(p, { unitPerMm: 1 })), 'Standard gives exactly the items parcels had before');
  const r = PS.styledParcels([p], PS.readyStyles(), { unitPerMm: 1 });
  const hatch = r.items.find((i) => i.kind === 'segs');
  ok(hatch.layer === 'V-PROP-ESMT-PATT' && r.items.filter((i) => i.layer === 'V-PROP-ESMT').length >= 4 && !r.items.some((i) => i.layer === 'V-PROP' || i.layer === 'V-PROP-TEXT'), 'boundary and labels on the style layer, hatch on its -PATT layer');
  const perp = (s) => -Math.sin(Math.PI / 4) * s[0] + Math.cos(Math.PI / 4) * s[1];
  const cs = [...new Set(hatch.segs.map((s) => Math.round(perp(s) * 1e6) / 1e6))].sort((a, b) => a - b);
  near(cs[1] - cs[0], ease.spacing, 1e-6, '3 mm on paper at 1 unit per mm = 3 units apart');
  const two = PS.styledParcels([p], PS.readyStyles(), { unitPerMm: 2 }).items.find((i) => i.kind === 'segs');
  near(two.segs.length, hatch.segs.length / 2, 3, 'at 2 units per mm, twice as far apart');
  ok(PS.styledParcels([p], PS.readyStyles().map((s) => (s.id === 'ease' ? { ...s, labels: false } : s))).items.every((i) => i.kind !== 'text'), 'labels off');
  const layers = PS.withStyleLayers(SC.LAYERS, r.items);
  ok(layers.some((l) => l.name === 'V-PROP-ESMT') && layers.some((l) => l.name === 'V-PROP-ESMT-PATT'), 'the layers are added', layers.slice(-3).map((l) => l.name));
  ok(PS.withStyleLayers(SC.LAYERS, std) === SC.LAYERS, 'nothing added for Standard');
  const scene = { layers, items: r.items };
  const ents = SC.toDxfEntities(scene, 1);
  ok(ents.filter((e) => e.type === 'line' && e.layer === 'V-PROP-ESMT-PATT').length === hatch.segs.length, 'DXF entities: one LINE a piece on the hatch layer');
  const dxf = DXF.writeDxf({ units: 'ft', layers: layers.map((l) => ({ name: l.name, color: l.aci })), entities: ents }).text;
  ok(dxf.includes('V-PROP-ESMT-PATT') && /\r\nLINE\r\n/.test(dxf), 'the DXF holds them');
  const { writeDwg } = await mod('dwg-write.js');
  const dwg = writeDwg({ units: 'ft', layers: layers.map((l) => ({ name: l.name, color: l.aci })), entities: ents });
  ok(dwg.report.counts.line === hatch.segs.length && dwg.report.layers.some((l) => l.name === 'V-PROP-ESMT-PATT') && !dwg.report.counts.hatch, 'the DWG: lines on the hatch layer, no hatch object', dwg.report.counts);
  const sheet = PL.planSheet(scene, { extents: { minX: 0, minY: 0, maxX: 200, maxY: 100 }, scale: { label: 'x', mmPerUnit: 1 } });
  ok(sheet.strokes[0].segs?.length === hatch.segs.length && sheet.strokes[0].color === ease.fillColor, 'the sheet: hatch lines first, in their color');
  const pdf = Buffer.from((await PL.toPdf(sheet)).bytes);
  let txt = '';
  for (let i = 0; (i = pdf.indexOf('stream\n', i)) >= 0; i += 7) { const e = pdf.indexOf('\nendstream', i); try { txt += zlib.inflateSync(pdf.subarray(i + 7, e)).toString('latin1'); } catch { txt += pdf.subarray(i + 7, e).toString('latin1'); } }
  ok((txt.match(/ m [-\d.]+ [-\d.]+ l$/gm) || []).length >= hatch.segs.length, 'the PDF holds the lines');
  const lot = PS.styledParcels([{ ...p, style: 'lot' }], PS.readyStyles()).items;
  const s2 = PL.planSheet({ layers: PS.withStyleLayers(SC.LAYERS, lot), items: lot }, { extents: { minX: 0, minY: 0, maxX: 200, maxY: 100 }, scale: { label: 'x', mmPerUnit: 1 } });
  ok(s2.fills.length === 1 && s2.fills[0].color === PL.tint('#c99a1e', 18), 'a solid tint is a fill on the sheet', s2.fills.map((f) => f.color));
  ok(!SC.toDxfEntities({ layers: SC.LAYERS, items: lot }, 1).some((e) => e.type === 'hatch' || e.type === 'solid'), 'no hatch object is written');
}

section('project file and Undo');
{
  const pr = new PJ.Project();
  pr.change('add', (s) => { s.parcels = [{ id: 'r1', name: 'A', pts: box(0, 0, 10, 10) }]; });
  ok(!('parcelStyles' in pr.toJSON()), 'a project without style changes writes no style list');
  const id = pr.nextId('ps');
  pr.change('new', (s) => { PS.addStyle(s, id, 'Mine', { fill: 'hatch', pattern: 'dots' }); });
  pr.change('give', (s) => PS.setParcelStyle(s, ['r1'], id));
  const file = JSON.parse(JSON.stringify(pr.toJSON()));
  const back = PJ.Project.fromJSON ? PJ.Project.fromJSON(file) : null;
  const opened = back?.project || back;
  ok(opened && opened.state.parcels[0].style === id && opened.state.parcelStyles.find((s) => s.id === id)?.pattern === 'dots', 'saved and read back', opened && opened.state.parcelStyles);
  ok(opened && Number(opened.nextId('ps').slice(2)) > Number(id.slice(2)), 'a new id does not repeat a saved one');
  pr.undo();
  ok(!pr.state.parcels[0].style && pr.state.parcelStyles.some((s) => s.id === id), 'one Undo takes back giving the style');
  pr.undo();
  ok(!pr.state.parcelStyles, 'another takes back the new style', pr.state.parcelStyles);
  pr.redo(); pr.redo();
  ok(pr.state.parcels[0].style === id && pr.state.parcelStyles.length === 6, 'Redo brings both back');
  const old = PJ.Project.fromJSON({ format: 'civilcraft-project', version: 1, name: 'old', units: 'ft', points: [], parcels: [{ id: 'r1', name: 'A', pts: box(0, 0, 10, 10), style: '<bad>' }] });
  const o = old.project || old;
  ok(!o.state.parcelStyles && !('style' in o.state.parcels[0]), 'an old project: every parcel on Standard');
}

console.log(`\ntest-civilcraft-parcel-styles: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

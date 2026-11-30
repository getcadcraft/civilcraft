#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-modelcut.mjs — CivilCraft 0.12, suggestion #2116: terrain template layers in the cross sections, the free
 * section and the 3D scene; the free section as a cut through every model element (model-cut.js, site3d-templates.js); and
 * FX.483, a pad's 3D outline at its corners' own elevations (site3d.js). DOM-free.
 *
 *   node bin/test-civilcraft-modelcut.mjs [--build dev]
 *
 * Every number is worked by hand in the comment above its check. The ground is flat at 100; the pad is 40 × 40 at 102.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const MC = await imp('model-cut.js');
const TP = await imp('templates.js');
const S3 = await imp('site3d.js');
const S3T = await imp('site3d-templates.js');
const { Project } = await imp('project.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const sq = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const shoelace = (poly) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p.o * q.z - q.o * p.z; }, 0) / 2);

function site(surface = 'fg') {
  const p = new Project(), pts = []; let n = 1;
  for (let x = 0; x <= 200; x += 10) for (let y = 0; y <= 160; y += 10) pts.push({ n: String(n++), x, y, z: 100, d: 'G' });
  p.setPoints(pts, 'ground');
  const topsoil = TP.exampleTemplates('ft').find((x) => x.kind === 'terrain' && /topsoil/.test(x.name));
  p.change('all', (s) => {
    s.pads.push({ id: 'p1', name: 'Pad', pts: sq(40, 40, 80, 80), z: 102, cut: 2, fill: 2 });
    s.templates = [{ ...TP.cleanTemplate(JSON.parse(JSON.stringify(topsoil)), 'ft'), id: 'tp1', source: 'project' }];
    s.terrainTemplates = [{ id: 'tt1', name: 'Topsoil on the pad', tpl: 'tp1', surface, clip: { kind: 'pad', id: 'p1' } }];
    s.alignments.push({ id: 'a1', name: 'Road', start: 0, pis: [{ x: 0, y: 60, r: 0 }, { x: 200, y: 60, r: 0 }], pvis: [], sampling: { step: 20, left: 40, right: 40, extra: [] }, corridor: null });
  });
  return p;
}

// ---------------------------------------------------------------------------------------------------------------------
section('A layer across a stretch of a surface');
{
  // the surface climbs from 100 at 0 to 101 at 10 (0.1 per unit); the layer is the 0.5 below it, between 2 and 6
  const b = MC.templateBands([[{ o: 0, z: 100 }, { o: 10, z: 101 }]], [[2, 6]], [{ k: 0, name: 'Topsoil', kind: 'topsoil', top: 0, bottom: -0.5, t: 0.5 }]);
  const poly = b[0].polys[0];
  ok(b.length === 1 && b[0].polys.length === 1 && poly.length === 4, 'one layer, one four-cornered piece');
  ok(near(poly[0].o, 2) && near(poly[0].z, 100.2) && near(poly[1].o, 6) && near(poly[1].z, 100.6) && near(poly[2].z, 100.1) && near(poly[3].z, 99.7), 'top 100.2 → 100.6, bottom 99.7 → 100.1', poly);
  ok(near(shoelace(poly), 2, 1e-9), 'its area in the section: 4 long × 0.5 thick = 2');
  const seg = MC.bandSegments(b, 'tt1');
  ok(seg.length === 4 && seg.every((s) => s.tt && s.code === 'TT:tt1'), 'as section layer lines: top, bottom and the two ends');
  const x = MC.lineCrossings([{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 5, y: -1 }, { x: 5, y: 3 }]);
  ok(x.length === 1 && near(x[0].o, 5) && near(x[0].u, 0.25), 'a crossing: 5 along the section line, a quarter of the way along the other line');
}

// ---------------------------------------------------------------------------------------------------------------------
section('A terrain template on a pad, in the alignment\'s cross sections');
{
  const p = site('fg'), a = p.state.alignments[0];
  const layers = p.terrainResults()[0].q.layers;
  ok(layers.length === 1 && near(layers[0].t, 0.5, 1e-12) && near(layers[0].top, 0, 1e-12), 'the default topsoil template: one layer, 0.5 ft, just below the surface');
  const set = p.sections(a), at = (sta) => set.sections.find((s) => near(s.sta, sta));
  // the sample line at station 60 runs from y = 100 (40 left) to y = 20 (40 right); the pad (y 40..80) is offsets −20..+20
  const s60 = at(60), B = s60.bands?.[0]?.bands?.[0], poly = B?.polys?.[0];
  ok(s60.bands.length === 1 && s60.bands[0].id === 'tt1' && B.polys.length === 1, 'station 60 crosses the pad: one template, one piece');
  const os = poly.map((q) => q.o), zs = poly.map((q) => q.z);
  ok(near(Math.min(...os), -20) && near(Math.max(...os), 20) && near(Math.max(...zs), 102) && near(Math.min(...zs), 101.5), 'from 20 left to 20 right, top at the pad (102), bottom 101.5', { os, zs });
  ok(near(shoelace(poly), 20, 1e-9), 'area in the section: 40 × 0.5 = 20');
  ok(s60.layers.filter((L) => L.tt).length >= 4, 'drawn by the section view and the section sheets (layer lines)');
  ok(!at(20).bands && !at(20).layers.some((L) => L.tt), 'station 20 misses the pad: no layer');
  // pass 163: the layer's bottom is part of the bottom surface (default) so the fill is 0.5 x 40 = 20 less; measured to the top it is as without the template
  const q = site('fg'); q.change('none', (s) => { delete s.terrainTemplates; });
  const s60b = q.sections(q.state.alignments[0]).sections.find((s) => near(s.sta, 60));
  ok(near(s60.fillTop, s60b.fill, 1e-9) && near(s60.fill, s60b.fill - 20, 1e-9) && s60.fill > 0, 'to the bottom surface the fill is 20 less (' + s60.fill.toFixed(2) + ' for ' + s60b.fill.toFixed(2) + '); the top surface\'s is unchanged');
  // on the existing ground instead: the same stretch, at 100 and 99.5
  const e = site('eg'), pe = e.sections(e.state.alignments[0]).sections.find((s) => near(s.sta, 60)).bands[0].bands[0].polys[0];
  ok(near(Math.max(...pe.map((v) => v.z)), 100) && near(Math.min(...pe.map((v) => v.z)), 99.5), 'set on the existing ground: top 100, bottom 99.5');
  // the template changes: the sections follow
  p.change('whole', (s) => { s.terrainTemplates[0].clip = null; });
  const w = p.sections(a).sections.find((s) => near(s.sta, 20)).bands[0].bands[0].polys;
  ok(near(Math.min(...w.flat().map((v) => v.o)), -40) && near(Math.max(...w.flat().map((v) => v.o)), 40), 'no shape (the whole terrain): the layer runs the whole sample line');
}

// ---------------------------------------------------------------------------------------------------------------------
section('The model cut: a line by two points through everything');
{
  const p = site('fg');
  p.change('more', (s) => {
    s.network = { name: 'Storm', type: 'storm', rules: { minSlope: 0.005, minCover: 2, minDrop: 0.1 },
      structures: [{ id: 's1', name: 'MH-1', x: 100, y: 40, rim: null, sumpDepth: 0, dia: 48 }, { id: 's2', name: 'MH-2', x: 100, y: 80, rim: null, sumpDepth: 0, dia: 48 }, { id: 's3', name: 'MH-3', x: 120, y: 60, rim: 100.5, sumpDepth: 1, dia: 48 }],
      pipes: [{ id: 'pp1', name: 'P-1', from: 's1', to: 's2', dia: 12, invUp: 96, invDn: 95 }] };
    (s.features ||= []).push({ id: 'f1', name: 'Curb', pts: [{ x: 110, y: 50, z: 101 }, { x: 110, y: 70, z: 103 }], closed: false, use: 'off', daylight: false, cut: 2, fill: 2 });
    (s.parcels ||= []).push({ id: 'r1', name: 'Lot 1', pts: sq(125, 50, 135, 70) });
    (s.masses ||= []).push({ id: 'm1', name: 'Shed', pts: sq(140, 55, 148, 65), floors: 2, floorHeight: 10, base: 'stepped', ground: 'eg', use: '', parcel: null });
    s.alignments.push({ id: 'a2', name: 'Cross St', start: 0, pis: [{ x: 90, y: 0, r: 0 }, { x: 90, y: 160, r: 0 }], pvis: [{ sta: 0, z: 105, L: 0 }, { sta: 160, z: 105, L: 0 }], sampling: null, corridor: null });
  });
  const cut = MC.modelCut(p, [{ x: 20, y: 60 }, { x: 160, y: 60 }]);
  ok(near(cut.length, 140) && cut.ground.length === 1 && cut.design.length === 1, 'the line is 140 long; one run of ground, one of design');
  // the pad's daylight is 4 outside it (x 36..84): the design shows from 16 to 64 along the line
  ok(near(cut.design[0][0].o, 16, 1e-6) && near(cut.design[0][cut.design[0].length - 1].o, 64, 1e-6), 'the design runs from 16 to 64 (the daylight lines)');
  const band = cut.bands[0].bands[0].polys[0];
  ok(cut.bands.length === 1 && near(Math.min(...band.map((q) => q.o)), 20) && near(Math.max(...band.map((q) => q.o)), 60) && near(shoelace(band), 20, 1e-9), 'the topsoil layer: from 20 to 60 on the pad, 40 × 0.5 = 20 in the cut');
  const E = (kind) => cut.elements.filter((e) => e.kind === kind);
  ok(E('pad').length === 2 && near(E('pad')[0].o, 20) && near(E('pad')[1].o, 60) && E('pad').every((e) => near(e.z, 102)), 'pad edges at 20 and 60, at 102');
  ok(E('daylight').length === 2 && near(E('daylight')[0].o, 16, 1e-6) && near(E('daylight')[1].o, 64, 1e-6) && E('daylight').every((e) => near(e.z, 100, 1e-6)), 'daylight lines at 16 and 64, on the ground (100)');
  // the pipe runs from (100, 40) at invert 96 to (100, 80) at 95; the cut is half way: 95.5; 12 in = 1 ft, so its crown is 96.5
  const pipe = E('pipe')[0];
  ok(E('pipe').length === 1 && near(pipe.o, 80) && near(pipe.z, 95.5) && near(pipe.dia, 1) && near(pipe.crown, 96.5), 'the pipe: at 80, invert 95.5, 1 ft across, crown 96.5', pipe);
  // MH-3 stands on the line at x = 120: rim 100.5, sump 1 below its lowest pipe... it has no pipe, so the check gives what it has
  const st = E('structure');
  ok(st.length === 1 && st[0].name === 'MH-3' && near(st[0].o, 100) && near(st[0].z, 100.5) && near(st[0].w, 4), 'the structure on the line (48 in = 4 ft wide) at 100, rim 100.5; the two off the line are not cut');
  // the curb runs from z 101 to 103 and is cut half way along: 102
  ok(E('feature').length === 1 && near(E('feature')[0].o, 90) && near(E('feature')[0].z, 102), 'the feature line: at 90, elevation 102 (half way between 101 and 103)');
  // Cross St runs north along x = 90: cut at 70 along the line, at its station 60, profile 105
  ok(E('alignment').length === 1 && E('alignment')[0].id === 'a2' && near(E('alignment')[0].o, 70, 1e-6) && near(E('alignment')[0].sta, 60, 1e-6) && near(E('alignment')[0].z, 105, 1e-6), 'the crossing alignment: at 70, its station 60, profile 105; the alignment along the line is not a crossing');
  ok(E('parcel').length === 2 && near(E('parcel')[0].o, 105) && near(E('parcel')[1].o, 115) && E('parcel')[0].z === null && near(E('parcel')[0].zd, 100), 'parcel lines at 105 and 115 (no elevation of their own: marked on the ground)');
  // the shed: 8 along the line from 120, 2 floors of 10 on ground at 100: top 120
  const m = E('mass')[0];
  ok(E('mass').length === 1 && near(m.o, 120) && near(m.o1, 128) && near(m.z, 120) && near(m.z0, 100), 'the building mass: from 120 to 128, ground floor 100, top 120', m);
  ok(cut.elements.every((e, i) => e.n === i + 1) && cut.elements.every((e, i, a) => !i || e.o >= a[i - 1].o), 'numbered in order along the line');
  const svg = MC.modelCutSvg(cut, { t: I18N.t, units: 'ft' });
  ok(/data-cut="band"/.test(svg) && /<ellipse[^>]*data-cut="pipe"/.test(svg) && /data-cut="structure"/.test(svg) && /data-cut="mass"/.test(svg) && /data-cut="feature"/.test(svg) && /data-cut="parcel"/.test(svg) && (svg.match(/data-cut-n=/g) || []).length === cut.elements.length, 'the drawing: the layer, the pipe as an ellipse, the structure, the mass, the marks, every number');
  ok(!/data-cut=/.test(MC.modelCutSvg(cut, { t: I18N.t, units: 'ft', elements: false })), 'switched off: the plain two-line section');
  const csv = MC.modelCutCsv(cut, { units: 'ft', t: I18N.t });
  ok(/Terrain template layers\r\n/.test(csv) && /Topsoil on the pad,[^\r]*,20,60,0\.5\r\n/.test(csv) && /,Pipe,P-1,80,95\.5,/.test(csv) && /,Building mass,Shed,120,120,/.test(csv), 'the CSV lists the layer (20 to 60, 0.5) and the elements');
  // a name that a spreadsheet would run as a formula is quoted
  p.change('evil', (s) => { s.features[0].name = '=HYPERLINK("x")'; });
  ok(/,'=HYPERLINK/.test(MC.modelCutCsv(MC.modelCut(p, [{ x: 20, y: 60 }, { x: 160, y: 60 }]), { units: 'ft', t: I18N.t }).replace(/"/g, '')), 'a name starting with = is written with a leading quote');
}

// ---------------------------------------------------------------------------------------------------------------------
section('3D: the template on the terrain, and the pad outline at its corners\' elevations (FX.483)');
{
  const p = site('fg');
  const sc = S3.buildSite3D(S3.siteInput(p), { exag: 1, color: 'single' });
  const m = sc.meshes.find((x) => x.key === 'templates');
  ok(m && m.onGround && m.indices.length >= 6 + 6 * 4, 'a "templates" mesh lies on the ground (' + (m ? m.indices.length / 3 : 0) + ' triangles)');
  // its vertices: the tinted top at the pad (102 − the scene origin), the edge band down to 101.5
  const zs = []; for (let i = 2; i < m.positions.length; i += 3) zs.push(m.positions[i] + sc.origin.z);
  ok(near(Math.max(...zs), 102, 1e-4) && near(Math.min(...zs), 101.5, 1e-4), 'top at 102, the edge band down to 101.5 (true thickness)');
  // the tinted area is the pad: 40 × 40 = 1600 (triangles with all three corners at the top)
  let area = 0;
  for (let k = 0; k < m.indices.length; k += 3) { const [a, b, c] = [0, 1, 2].map((j) => m.indices[k + j]).map((i) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2] + sc.origin.z]); if ([a, b, c].every((v) => near(v[2], 102, 1e-4))) area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; }
  ok(near(area, 1600, 1e-2), 'the tinted area: 40 × 40 = 1600', area);
  ok(m.owners[0].kind === 'pad' && m.owners[0].id === 'p1', 'picking it selects the pad it lies on');
  ok(!S3.buildSite3D(S3.siteInput(p), { show: { templates: false } }).meshes.some((x) => x.key === 'templates'), 'Show › Terrain templates off: not drawn');
  const d = S3T.drapeOf(p.graded().surface, sq(40, 40, 80, 80));
  ok(d && d.pts.every((q) => near(q.z, 102, 1e-9)), 'the drape reads the surface it lies on');

  // FX.483: corners with their own elevations (a ramp from 100 to 104 across the pad)
  const q = site('fg');
  q.change('ramp', (s) => { s.pads[0].pts = [{ x: 40, y: 40, z: 100 }, { x: 80, y: 40, z: 104 }, { x: 80, y: 80, z: 104 }, { x: 40, y: 80, z: 100 }]; s.pads[0].z = 110; });
  const s2 = S3.buildSite3D(S3.siteInput(q), { exag: 1, color: 'single' }), L = s2.lines.find((x) => x.key === 'pads');
  const lz = []; for (let i = 2; i < L.positions.length; i += 3) lz.push(L.positions[i] + s2.origin.z);
  ok(near(Math.min(...lz), 100, 1e-4) && near(Math.max(...lz), 104, 1e-4), 'the outline runs 100 → 104 with the corners; none of it at the pad\'s single elevation (110)', [Math.min(...lz), Math.max(...lz)]);
  // and it lies on the graded surface: at each corner the surface is the corner's elevation
  const fg = q.graded().surface;
  ok(near(fg.elevationAt(40.01, 60), 100, 0.01) && near(fg.elevationAt(79.99, 60), 104, 0.01), 'the surface is at those elevations there (100 and 104)');
  const lab = s2.labels.find((x) => x.kind === 'pad');
  ok(lab && near(lab.at[2] + s2.origin.z, 102, 1e-4), 'the pad\'s name sits at the corners\' mean (102)');
  // a flat pad: as before, at its elevation
  const s3 = S3.buildSite3D(S3.siteInput(site('fg')), { exag: 1, color: 'single' }), L3 = s3.lines.find((x) => x.key === 'pads');
  const z3 = []; for (let i = 2; i < L3.positions.length; i += 3) z3.push(L3.positions[i] + s3.origin.z);
  ok(z3.every((z) => near(z, 102, 1e-4)), 'a pad with no corner elevations: its outline at the pad\'s elevation, as before');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

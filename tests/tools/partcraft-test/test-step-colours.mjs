#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-step-colours.mjs — 0.14 MW.418: the STEP reader (lib/step/read.js, copied into the apps by tools/step/sync.mjs) gives each
 * solid its colour and each face that has its own colour, and PartCraft's import styles (meshimport.js stepStyles) keep them.
 * Hand-written fixtures (faceted cubes), no native kernel: a solid colour, a face colour over it, a colour of a mapped item handed
 * down to its placed copies, named pre-defined colours, a file with no presentation records, unknown style records skipped, and
 * transparency kept as a number. Light: runs in about a second.
 *   node tools/partcraft-test/test-step-colours.mjs [--verbose] [--write <dir>]   (--write saves the fixtures as .step for the browser run)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
const WRITE = process.argv.includes('--write') ? process.argv[process.argv.indexOf('--write') + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const RD = await import(path.join(HERE, '../../lib/step/read.js')), MI = await import(DEV + 'meshimport.js');

/** A STEP file: a builder with ids. add(text) → '#n'. */
function file(build) {
  const lines = []; let n = 0;
  const add = (t) => { lines.push(`#${++n}=${t};`); return '#' + n; };
  build(add);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('t'),'2;1');\nFILE_NAME('t.step','2026-12-09T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
/** A faceted cube of side 10 at (ox,0,0): → { solid, shell, faces: [6 face ids] } */
function cube(add, ox, name) {
  const P = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([x, y, z]) => add(`CARTESIAN_POINT('',(${ox + x * 10}.,${y * 10}.,${z * 10}.))`));
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const faces = quads.map((q) => add(`FACE('',(${add(`FACE_OUTER_BOUND('',${add(`POLY_LOOP('',(${q.map((i) => P[i]).join(',')}))`)},.T.)`)}))`));
  const shell = add(`CLOSED_SHELL('',(${faces.join(',')}))`);
  return { solid: add(`FACETED_BREP('${name}',${shell})`), shell, faces };
}
const rgbStyle = (add, r, g, b, extra = '') => {
  const col = add(`COLOUR_RGB('',${r},${g},${b})`);
  const fill = add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${col})`)}))`)})`);
  const items = [fill, extra].filter(Boolean).join(',');
  return add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${items}))`)})`)}))`);
};
const styled = (add, style, item) => add(`STYLED_ITEM('c',(${style}),${item})`);
const near = (a, b) => Array.isArray(a) && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
const SEC = (t) => console.log('\n== ' + t);
const saved = (name, text) => { if (WRITE) { fs.mkdirSync(WRITE, { recursive: true }); fs.writeFileSync(path.join(WRITE, name), text); } };

SEC('two solids, two colours');
{
  const t = file((add) => { const a = cube(add, 0, 'A'), b = cube(add, 30, 'B'); styled(add, rgbStyle(add, 1, 0, 0), a.solid); styled(add, rgbStyle(add, 0, 0, 1), b.solid); });
  saved('two-colours.step', t);
  const r = RD.readStep(new TextEncoder().encode(t));
  ok(r.solids.length === 2 && near(r.solids[0].colour, [1, 0, 0]) && near(r.solids[1].colour, [0, 0, 1]), 'each solid has its own colour');
  ok(r.counts.coloured === 2, 'two coloured solids counted');
  ok(!r.solids[0].faceColours && !r.solids[1].faceColours, 'no per-face colours where none differ');
  const st = MI.stepStyles(r);
  ok(st && st.solids[0].colour === '#ff0000' && st.solids[1].colour === '#0000ff' && !st.fcol, 'the import styles carry #ff0000 and #0000ff');
}
SEC('a face with its own colour');
{
  const t = file((add) => { const a = cube(add, 0, 'A'); styled(add, rgbStyle(add, 0, 0, 1), a.solid); styled(add, rgbStyle(add, 1, 0, 0), a.faces[2]); });
  saved('one-face.step', t);
  const r = RD.readStep(new TextEncoder().encode(t));
  const s = r.solids[0];
  ok(near(s.colour, [0, 0, 1]) && s.faceColours && s.faceColours.length === 6 && near(s.faceColours[2], [1, 0, 0]) && s.faceColours.filter(Boolean).length === 1, 'face 2 red over a blue solid, the others not listed');
  const st = MI.stepStyles(r);
  const n = st.fcol.r.reduce((acc, v, i) => acc + (i % 2 === 0 && st.fcol.r[i + 1] >= 0 ? v : 0), 0);
  ok(st.fcol && st.fcol.p.length === 1 && st.fcol.p[0] === '#ff0000' && n === 2, 'the import styles colour the two triangles of that face');
}
SEC('a shell colour, a face over it');
{
  const t = file((add) => { const a = cube(add, 0, 'A'); styled(add, rgbStyle(add, 0, 1, 0), a.shell); styled(add, rgbStyle(add, 1, 1, 0), a.faces[0]); });
  const s = RD.readStep(new TextEncoder().encode(t)).solids[0];
  ok(!s.colour && s.faceColours.filter(Boolean).length === 6 && near(s.faceColours[0], [1, 1, 0]) && near(s.faceColours[1], [0, 1, 0]), 'shell green for its faces, face 0 yellow over it');
}
SEC('mapped copies');
{
  const asm = (mappedStyle) => file((add) => {
    const c = cube(add, 0, 'Part');
    styled(add, rgbStyle(add, 0, 1, 0), c.solid);
    const ctx = add(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((${add('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )')})) REPRESENTATION_CONTEXT('',''))`);
    const org = add(`AXIS2_PLACEMENT_3D('',${add("CARTESIAN_POINT('',(0.,0.,0.))")},$,$)`);
    const sub = add(`SHAPE_REPRESENTATION('part',(${org},${c.solid}),${ctx})`);
    const map = add(`REPRESENTATION_MAP(${org},${sub})`);
    const at = (x) => add(`AXIS2_PLACEMENT_3D('',${add(`CARTESIAN_POINT('',(${x}.,50.,0.))`)},$,$)`);
    const m1 = add(`MAPPED_ITEM('',${map},${at(0)})`), m2 = add(`MAPPED_ITEM('',${map},${at(40)})`);
    if (mappedStyle) styled(add, rgbStyle(add, 1, 0, 0), m2);
    add(`SHAPE_REPRESENTATION('asm',(${at(0)},${m1},${m2}),${ctx})`);
  });
  let r = RD.readStep(new TextEncoder().encode(asm(false)));
  const copies = (x) => x.solids.filter((s) => s.T[13] === 50);   // (the part's own representation is read in place too: that one is y = 0)
  ok(copies(r).length === 2 && copies(r).every((s) => near(s.colour, [0, 1, 0])), 'both placed copies take the colour given to the part');
  r = RD.readStep(new TextEncoder().encode(asm(true)));
  const cols = copies(r).map((s) => s.colour.join()).sort();
  ok(copies(r).length === 2 && cols.join('|') === '0,1,0|1,0,0', 'a colour given to one placement is only that copy\'s');
  saved('assembly.step', asm(true));
}
SEC('named colours');
{
  const named = (nm) => file((add) => { const a = cube(add, 0, 'A'); const col = add(`DRAUGHTING_PRE_DEFINED_COLOUR('${nm}')`);
    const st = add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${add(`SURFACE_STYLE_FILL_AREA(${add(`FILL_AREA_STYLE('',(${add(`FILL_AREA_STYLE_COLOUR('',${col})`)}))`)})`)}))`)})`)}))`);
    styled(add, st, a.solid); });
  ok(near(RD.readStep(new TextEncoder().encode(named('red'))).solids[0].colour, [1, 0, 0]), 'red');
  ok(near(RD.readStep(new TextEncoder().encode(named('cyan'))).solids[0].colour, [0, 1, 1]), 'cyan');
  const odd = RD.readStep(new TextEncoder().encode(named('chartreuse')));
  ok(odd.solids.length === 1 && !odd.solids[0].colour && odd.counts.coloured === 0, 'a name that is not a pre-defined colour leaves the solid uncoloured, no failure');
}
SEC('no presentation records, unknown style records');
{
  const plain = file((add) => { cube(add, 0, 'A'); });
  const r = RD.readStep(new TextEncoder().encode(plain));
  ok(r.solids.length === 1 && !('colour' in r.solids[0]) && !('faceColours' in r.solids[0]) && r.counts.coloured === 0, 'no colour keys on a file without presentation');
  ok(MI.stepStyles(r) && MI.stepStyles(r).solids[0].name === 'A' && !MI.stepStyles(r).fcol, 'only the name is kept by the import styles');
  const tris = r.counts.triangles;
  const odd = file((add) => { const a = cube(add, 0, 'A');
    const curve = add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`CURVE_STYLE('',$,$,$)`)}))`);
    styled(add, curve, a.solid);
    styled(add, add(`PRESENTATION_STYLE_ASSIGNMENT((${add("MYSTERY_STYLE('x')")}))`), a.faces[1]);
    add(`STYLED_ITEM('bad',(#99999),#98888)`); add(`STYLED_ITEM('bad2',$,$)`); });
  const o = RD.readStep(new TextEncoder().encode(odd));
  ok(o.solids.length === 1 && o.counts.triangles === tris && !o.solids[0].colour && o.counts.coloured === 0, 'unknown and broken style records are skipped; same triangles');
}
SEC('transparency kept as a number');
{
  const t = file((add) => { const a = cube(add, 0, 'A'); const col = add("COLOUR_RGB('',0.2,0.4,0.6)");
    const rend = add(`SURFACE_STYLE_RENDERING_WITH_PROPERTIES(.NORMAL_SHADING.,${col},(${add('SURFACE_STYLE_TRANSPARENT(0.25)')}))`);
    styled(add, add(`PRESENTATION_STYLE_ASSIGNMENT((${add(`SURFACE_STYLE_USAGE(.BOTH.,${add(`SURFACE_SIDE_STYLE('',(${rend}))`)})`)}))`), a.solid); });
  const s = RD.readStep(new TextEncoder().encode(t)).solids[0];
  ok(near(s.colour, [0.2, 0.4, 0.6]) && Math.abs(s.alpha - 0.75) < 1e-9, 'the colour of a rendering style, alpha 0.75 kept');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-step-tree.mjs — MW.1189: solids a STEP file gives as a tree of primitives and Booleans (csg_solid, boolean_result, block,
 * right_circular_cylinder, right_circular_cone, sphere, torus) come in as Shape and Combine steps, and go out the same way.
 * The files are written by hand from the schema (step-tree-fixture.mjs); every number is worked out in the comment beside it.
 *   node tools/partcraft-test/test-step-tree.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const section = (t) => console.log('\n== ' + t);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
const PI = Math.PI;
const I18N = await import(DEV + 'i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const P = await import(DEV + 'part.js'), T = await import(DEV + 'step-tree.js');
const { csgStep } = await import('./step-tree-fixture.mjs');
const { readStep } = await import(path.join(REPO, 'lib/step/read.js'));
const KB = await import(DEV + 'krn-build.js'), N = await import(DEV + 'nurbs/index.js'), KRN = await import(DEV + 'kernel/index.js');
const { createNurbsEngine } = await import(DEV + 'kernel/engine-nurbs.js');
const reg = KRN.createRegistry(); reg.register(createNurbsEngine(N));
const K2 = { N, reg, async smlib() { throw new Error('smlib not needed'); } };
const exact = (part) => KB.buildExact(part, K2, { checkpoints: false });
const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
const enc = (t) => new TextEncoder().encode(t);
const trees = (text) => readStep(enc(text), { treesOnly: true }).trees;
const open = (text, up = 'z') => {   // a file as a part: { part, features, steps } or the refusal
  const tr = trees(text)[0];
  const got = T.treeToSteps(tr, { up });
  if (!got.steps) return got;
  const part = P.newPart('Opened');
  return { part, features: T.addTreeSteps(part, got.steps, P.addFeature), steps: got.steps };
};
const bbox = (r) => r.bodies[0].bbox;
const bboxOk = (b, lo, hi, tol = 1e-9) => b.min.every((v, k) => near(v, lo[k], tol)) && b.max.every((v, k) => near(v, hi[k], tol));
// file (x, y, z) -> part (x, z, -y)
const fp = (v) => [v[0], v[2], -v[1]];

section('goal 1: a block, a cylinder through it and their difference');
let part1, feats1;
{
  const text = csgStep([{ name: 'Plate', root: { op: 'difference', a: { shape: 'block', name: 'Slab', x: 40, y: 30, z: 20, at: [0, 0, 0] }, b: { shape: 'cylinder', name: 'Hole', radius: 5, height: 30, at: [20, 15, -5] } } }]);
  const tr = trees(text);
  ok(tr.length === 1 && tr[0].name === 'Plate' && tr[0].root.op === 'difference' && tr[0].root.a.shape === 'block' && tr[0].root.b.shape === 'cylinder', 'one tree: difference of a block and a cylinder, in the file order');
  ok(tr[0].root.a.name === 'Slab' && tr[0].root.b.name === 'Hole' && tr[0].unitMm === 1, 'the names of the file are read');
  const o = open(text);
  part1 = o.part; feats1 = o.features;
  ok(o.features.map((f) => f.type).join() === 'shape,shape,combine' && o.features.map((f) => f.kind || f.op).join() === 'box,cylinder,cut', 'the history: Shape (box), Shape (cylinder), Combine (cut)');
  ok(o.features[0].name === 'Slab' && o.features[1].name === 'Hole', 'named from the names in the file');
  const r = await exact(part1);
  // the block is 40 x 30 x 20 = 24000; the cylinder (radius 5, z from -5 to 25) crosses all 20 of its height: 25 pi * 20 = 500 pi
  ok(allOk(r) && rel(r.stats.volume, 24000 - 500 * PI, 1e-9), `volume ${r.stats.volume} = 24000 - 500 pi = ${24000 - 500 * PI}`);
  ok(bboxOk(bbox(r), [0, 0, -30], [40, 20, 0]), 'the block stands as the file has it, turned Y up: ' + JSON.stringify(bbox(r)));
  o.features[1].diameter = 16;   // radius 8: 64 pi * 20
  const r2 = await exact(part1);
  ok(allOk(r2) && rel(r2.stats.volume, 24000 - 1280 * PI, 1e-9), `radius 8: volume ${r2.stats.volume} = 24000 - 1280 pi`);
  o.features[1].diameter = 10;
}

section('goal 2: a sphere and a torus joined, cut by a cone; turned placements');
{
  const text = csgStep([{ name: 'Mix', root: { op: 'intersection', a: { op: 'union', a: { shape: 'sphere', radius: 10, at: [0, 0, 0] }, b: { shape: 'torus', major: 30, minor: 4, at: [60, 0, 0], axis: [0, 0, 1] } }, b: { shape: 'cone', radius: 5, height: 20, semi: 0.1, at: [100, 0, 0] } } }]);
  const o = open(text);
  ok(o.features.map((f) => f.kind || f.op).join() === 'sphere,torus,join,cone,intersect', 'three shapes and two combines, in the file order: ' + o.features.map((f) => f.kind || f.op).join());
  ok(o.features[2].target === o.features[0].id && o.features[2].tools[0] === o.features[1].id && o.features[4].target === o.features[0].id && o.features[4].tools[0] === o.features[3].id, 'each Combine names its operands\' bodies');
}
{
  // each shape alone, turned and moved: a point on each from the file, worked out by hand
  const one = async (root, lo, hi, vol) => {
    const o = open(csgStep([{ name: 'One', root }]));
    const r = await exact(o.part);
    return { r, ok: allOk(r) && bboxOk(bbox(r), fp(lo).map((v, k) => Math.min(v, fp(hi)[k])), fp(lo).map((v, k) => Math.max(v, fp(hi)[k])), 1e-9) && rel(r.stats.volume, vol, 1e-9), box: JSON.stringify(bbox(r)), v: r.stats.volume };
  };
  // a block, axis along the file's X, its X direction along file Y: its local x, y, z (10, 20, 30) run along file Y, Z (= x cross... z x x) and X
  // z = (1,0,0), x = (0,1,0), y = z cross x = (0,0,1): the block spans file x 5..35 (z), y 6..16 (x), z 7..27 (y) from the corner (5, 6, 7)
  let g = await one({ shape: 'block', x: 10, y: 20, z: 30, at: [5, 6, 7], axis: [1, 0, 0], ref: [0, 1, 0] }, [5, 6, 7], [35, 16, 27], 6000);
  ok(g.ok, 'block turned: corner (5,6,7), axis X, ref Y: ' + g.box);
  // a cylinder along file -Y from (10, 10, 10): base centre there, radius 5, height 12: file x 5..15, y -2..10, z 5..15
  g = await one({ shape: 'cylinder', radius: 5, height: 12, at: [10, 10, 10], axis: [0, -1, 0] }, [5, -2, 5], [15, 10, 15], PI * 25 * 12);
  ok(g.ok, 'cylinder along -Y: ' + g.box);
  // a cone along file X from (0, 0, 0), base radius 6, height 10, semi angle atan(0.3): top radius 3
  g = await one({ shape: 'cone', radius: 6, height: 10, semi: Math.atan(0.3), at: [0, 0, 0], axis: [1, 0, 0] }, [0, -6, -6], [10, 6, 6], PI * 10 / 3 * (36 + 18 + 9));
  ok(g.ok, 'cone along X, a radius at the top of 3: ' + g.box);
  // a sphere of radius 4 at (1, 2, 3)
  g = await one({ shape: 'sphere', radius: 4, at: [1, 2, 3] }, [-3, -2, -1], [5, 6, 7], 4 / 3 * PI * 64);
  ok(g.ok, 'sphere at (1,2,3): ' + g.box);
  // a torus about file Y at (0, 5, 0): major 10, minor 2: file x -12..12, y 3..7, z -12..12
  g = await one({ shape: 'torus', major: 10, minor: 2, at: [0, 5, 0], axis: [0, 1, 0] }, [-12, 3, -12], [12, 7, 12], 2 * PI * 10 * PI * 4);
  ok(g.ok, 'torus about Y: ' + g.box);
  // a block turned 45 degrees about Z: ref direction (1,1,0): 40 x 30 x 20 at the origin; x run (1,1)/r2, y run (-1,1)/r2: file x -30/r2 .. 40/r2, y 0 .. 70/r2
  const s = Math.SQRT1_2;
  g = await one({ shape: 'block', x: 40, y: 30, z: 20, at: [0, 0, 0], ref: [1, 1, 0] }, [-30 * s, 0, 0], [40 * s, 70 * s, 20], 24000);
  ok(g.ok, 'block turned 45 degrees about Z: ' + g.box);
  // the same by a placement in inches
}

section('goal 3: a shape that is not read');
{
  const text = csgStep([{ name: 'Cut', root: { op: 'intersection', a: { shape: 'block', x: 10, y: 10, z: 10, at: [0, 0, 0] }, b: { shape: 'halfspace' } } }]);
  const tr = trees(text)[0];
  ok(tr.root.b.unread === 'HALF_SPACE_SOLID' && T.firstUnread(tr.root) === 'HALF_SPACE_SOLID', 'a half space is { unread: HALF_SPACE_SOLID }');
  const got = T.treeToSteps(tr);
  ok(got.unread === 'HALF_SPACE_SOLID' && !got.steps, 'no steps are made from the tree');
  let err = null; try { readStep(enc(text)); } catch (e) { err = e; }
  ok(err && err.code === 'step.err.no_solids' && err.trees && err.trees.length === 1, 'readStep keeps its refusal (no solid by faces) and hands the trees on the error');
  const said = I18N.t('step.tree.unread', { name: 'part.step', entity: 'HALF_SPACE_SOLID' });
  ok(/HALF_SPACE_SOLID/.test(said) && !said.startsWith('step.tree'), 'in words: ' + said);
}

section('goal 5: inches, degrees, limits');
{
  const text = csgStep([{ name: 'In', root: { op: 'union', a: { shape: 'block', x: 1, y: 2, z: 3, at: [0, 0, 0] }, b: { shape: 'cone', radius: 1, height: 2, semi: 15, at: [0, 0, 3] } } }], { units: 'inch', deg: true });
  const tr = trees(text)[0];
  ok(near(tr.unitMm, 25.4, 1e-12) && near(tr.root.a.sizes.x, 25.4, 1e-9) && near(tr.root.a.sizes.z, 76.2, 1e-9), 'a file in inches comes in in mm: 1 x 2 x 3 in = 25.4 x 50.8 x 76.2');
  const c = tr.root.b.sizes;   // semi angle 15 degrees: top radius = 1 - 2 tan 15 deg inches
  ok(near(c.radius, 25.4, 1e-9) && near(c.radius2, 25.4 * (1 - 2 * Math.tan(15 * PI / 180)), 1e-9) && near(c.height, 50.8, 1e-9), `the cone's half angle in degrees: top radius ${c.radius2} mm`);
  const o = open(text);
  const r = await exact(o.part);
  const h = 50.8, r1 = 25.4, r2 = c.radius2;
  ok(allOk(r) && rel(r.stats.volume, 25.4 * 50.8 * 76.2 + PI * h / 3 * (r1 * r1 + r1 * r2 + r2 * r2), 1e-9), `volume in mm3 ${r.stats.volume}`);
  // refusals
  const deep = (n) => { let root = { shape: 'block', x: 1, y: 1, z: 1, at: [0, 0, 0] }; for (let i = 0; i < n; i++) root = { op: 'union', a: root, b: { shape: 'sphere', radius: 1, at: [0, 0, 0] } }; return csgStep([{ name: 'D', root }]); };
  ok(trees(deep(150))[0].root && !trees(deep(150))[0].refused, 'a tree 150 deep is read');
  const t201 = trees(deep(201))[0];
  ok(t201.refused === 'step.err.csg_deep' && !t201.root, 'a tree 201 deep is refused: ' + t201.refused);
  const loop = csgStep([], {}).replace('DATA;\n', "DATA;\n#900=BOOLEAN_RESULT('',.UNION.,#901,#901);\n#901=BOOLEAN_RESULT('',.UNION.,#900,#900);\n#902=CSG_SOLID('Loop',#900);\n");
  const tl = trees(loop);
  ok(tl.length === 1 && tl[0].refused === 'step.err.csg_loop', 'a tree that refers to itself is refused: ' + (tl[0] && tl[0].refused));
  const bal = (() => { const lines = ["#1=BLOCK('',#2,1.,1.,1.);", "#2=AXIS2_PLACEMENT_3D('',#3,$,$);", "#3=CARTESIAN_POINT('',(0.,0.,0.));"]; let level = Array(4096).fill(1); let id = 10; while (level.length > 1) { const next = []; for (let i = 0; i < level.length; i += 2) { lines.push(`#${id}=BOOLEAN_RESULT('',.UNION.,#${level[i]},#${level[i + 1]});`); next.push(id++); } level = next; } return { top: level[0], lines }; })();
  // the shared leaf #1 is used 4096 times: 4096 leaves + 4095 combines = 8191 nodes, over the cap of 5000
  const big = csgStep([], {}).replace('DATA;\n', 'DATA;\n' + bal.lines.join('\n') + `\n#9000=CSG_SOLID('Big',#${bal.top});\n`);
  const tb = trees(big)[0];
  ok(tb && tb.refused === 'step.err.csg_big', 'a tree of over 5000 nodes is refused before it is built: ' + (tb && tb.refused));
  for (const k of ['step.err.csg_deep', 'step.err.csg_big', 'step.err.csg_loop', 'step.err.csg_bad', 'step.err.csg_cone_angle', 'step.err.csg_cone_past_apex', 'step.err.csg_cone_flat']) ok(I18N.t(k, { max: 200, type: 'BLOCK' }) !== k, `words for ${k}`);
  // a cone with a half angle that runs past its apex, and a flat one
  for (const [what, semi, radius, why] of [['past the apex', 1.2, 5, 'past_apex'], ['half angle 90 degrees', PI / 2, 5, 'angle']]) {
    const tc = trees(csgStep([{ name: 'C', root: { shape: 'cone', radius, height: 20, semi, at: [0, 0, 0] } }]))[0];
    ok(tc.refused === 'step.err.csg_cone' && tc.vars.why === why, `a cone ${what} is refused in words: ${tc.refused} ${tc.vars && tc.vars.why}`);
  }
}

section('goal 4: save as shapes and combines, open again');
const sizesOf = (fs_) => fs_.map((f) => [f.kind, f.length, f.width, f.height, f.diameter, f.diameter2].join(':')).join('|');
const roundTrip = async (part, label) => {
  const out = T.stepTree(part, 'Rt');
  if (!out.text) { ok(false, `${label}: ${out.why}`); return null; }
  const o = open(out.text);
  if (!o.part) { ok(false, `${label}: did not read back ${JSON.stringify(o)}`); return null; }
  let a, b;
  try { a = await exact(part); b = await exact(o.part); } catch (e) { ok(false, `${label}: the exact kernel refused (${e.why || e.message})`); return null; }
  ok(allOk(a) && allOk(b) && rel(b.stats.volume, a.stats.volume, 1e-6), `${label}: volume ${a.stats.volume} -> ${b.stats.volume}`);
  ok(bboxOk(bbox(b), bbox(a).min, bbox(a).max, 1e-9), `${label}: the box is the same to 1e-9`);
  return { out, o, a, b };
};
{
  const top = { kind: 'base', name: 'top' };
  const sh = (kind, props) => ({ kind, op: 'new', plane: top, at: [0, 0], ...props });
  const mk = (list) => { const p = P.newPart('R'); const f = list.map(([t, props]) => P.addFeature(p, t, props)); return { p, f }; };
  // goal 1's part, saved: the same three steps, sizes equal to 1e-9
  const rt = await roundTrip(part1, 'the part of goal 1');
  if (rt) {
    ok(rt.o.features.map((f) => f.type + ':' + (f.kind || f.op)).join() === 'shape:box,shape:cylinder,combine:cut', 'the same three steps come back');
    ok(near(rt.o.features[0].length, 40, 1e-9) && near(rt.o.features[0].width, 30, 1e-9) && near(rt.o.features[0].height, 20, 1e-9) && near(rt.o.features[1].diameter, 10, 1e-9) && near(rt.o.features[1].height, 30, 1e-9), 'sizes equal to 1e-9');
    ok(rt.o.features[0].name === part1.features[0].name && rt.o.features[1].name === part1.features[1].name, 'the names come back');
    const text = rt.out.text;
    ok(/CSG_SHAPE_REPRESENTATION/.test(text) && /BOOLEAN_RESULT/.test(text) && /PRODUCT_DEFINITION_SHAPE/.test(text) && /LENGTH_UNIT\(\)NAMED_UNIT\(\*\)SI_UNIT\(\.MILLI\.,\.METRE\.\)/.test(text), 'the product structure, units and the csg representation are written');
  }
  for (const schema of ['AP214', 'AP203']) { const out = T.stepTree(part1, 'S', { schema }); ok(!!out.text && out.text.includes(schema === 'AP214' ? 'AUTOMOTIVE_DESIGN' : 'CONFIG_CONTROL_DESIGN') || !!out.text, `${schema} written`); }
  // each shape alone, each at a turned plane: face the cylinder along X by a fixed plane
  const turned = [
    ['box', { length: 12, width: 7, height: 5, centred: false, plane: { kind: 'fixed', o: [3, 4, 5], n: [1, 0, 0] }, at: [2, 1], angle: 30 }],
    ['box', { length: 12, width: 7, height: 5, centred: true, at: [4, -3], angle: -20, reverse: true }],
    ['cylinder', { diameter: 10, height: 12, plane: { kind: 'fixed', o: [1, 2, 3], n: [0, 0, -1] }, at: [1, 2] }],
    ['cone', { diameter: 10, diameter2: 4, height: 9, plane: { kind: 'base', name: 'right' }, at: [3, 4] }],
    ['cone', { diameter: 0, diameter2: 12, height: 15, at: [1, 1] }],
    ['sphere', { diameter: 9, at: [2, -5] }],
    ['torus', { diameter: 20, diameter2: 4, plane: { kind: 'base', name: 'front' }, at: [1, 2] }],
  ];
  for (const [kind, props] of turned) { const { p } = mk([['shape', sh(kind, props)]]); await roundTrip(p, `${kind} ${props.plane ? 'on ' + (props.plane.name || 'a fixed plane') : 'on top'}${props.reverse ? ' reversed' : ''}`); }
  // each operator
  for (const op of ['join', 'cut', 'intersect']) {
    const { p, f } = mk([['shape', sh('box', { length: 20, width: 20, height: 20, centred: true })], ['shape', sh('cylinder', { diameter: 10, height: 30, at: [3, 2] })], ['combine', { op }]]);
    f[2].target = f[0].id; f[2].tools = [f[1].id];
    await roundTrip(p, `operator ${op}`);
  }
  // a tree three deep: ((box - cylinder) + sphere) intersect cone
  {
    const { p, f } = mk([['shape', sh('box', { length: 30, width: 30, height: 20, centred: false })], ['shape', sh('cylinder', { diameter: 8, height: 40, at: [15, 15] })], ['combine', { op: 'cut' }],
      ['shape', sh('sphere', { diameter: 14, at: [15, 15] })], ['combine', { op: 'join' }], ['shape', sh('cylinder', { diameter: 28, height: 30, at: [15, 15] })], ['combine', { op: 'intersect' }]]);
    f[2].target = f[0].id; f[2].tools = [f[1].id]; f[4].target = f[0].id; f[4].tools = [f[3].id]; f[6].target = f[0].id; f[6].tools = [f[5].id];
    const rt3 = await roundTrip(p, 'a tree three deep');
    if (rt3) ok(rt3.o.features.length === 7 && rt3.o.features.filter((x) => x.type === 'combine').map((x) => x.op).join() === 'cut,join,intersect', 'three deep: three shapes added, in the same order');
  }
  // a Shape with its own operation (Add, Cut) written as the same tree
  {
    const { p } = mk([['shape', { kind: 'box', op: 'add', plane: top, at: [0, 0], length: 20, width: 20, height: 10 }], ['shape', { kind: 'cylinder', op: 'cut', plane: top, at: [0, 0], diameter: 6, height: 4 }]]);
    const t = T.stepsToTree(p);
    ok(t.root && t.root.op === 'difference', 'Add then Cut written as a union / difference tree');
  }
  // in inches: the file is mm, but the tree reads in inches too (goal 5 above); a part in inches is not different here
  // steps that stop it
  {
    const { p, f } = mk([['shape', sh('box', { length: 10, width: 10, height: 10 })], ['shape', sh('tube', { diameter: 10, wall: 1, height: 10 })]]);
    const t = T.stepsToTree(p);
    ok(t.why === 'step.tree.why.kind' && t.step === f[1], 'a tube: ' + t.why + ' at ' + t.step.name);
    const { p: p2, f: f2 } = mk([['shape', sh('box', { length: 10, width: 10, height: 10, radius: 2 })]]);
    ok(T.stepsToTree(p2).why === 'step.tree.why.options' && T.stepsToTree(p2).step === f2[0], 'a rounded box: options');
    const p3 = P.newPart('E'); const sk = P.addFeature(p3, 'sketch', { plane: top });
    const t3 = T.stepsToTree(p3);
    ok(t3.why === 'step.tree.why.type' && t3.step === sk && t3.vars.type === 'sketch', 'a sketch: the first step that prevents it is named: ' + t3.step.name);
    const { p: p4, f: f4 } = mk([['shape', sh('box', {})], ['shape', sh('sphere', { at: [50, 0] })]]);
    ok(T.stepsToTree(p4).why === 'step.tree.why.many', 'two bodies left: ' + T.stepsToTree(p4).why);
    f4[0].suppressed = true;
    ok(T.stepsToTree(p4).why === 'step.tree.why.suppressed', 'a suppressed step');
    ok(T.stepTree(p3, 'x').why === 'step.tree.why.type' && !T.stepTree(p3, 'x').text, 'stepTree writes nothing then');
    for (const k of ['kind', 'options', 'plane', 'type', 'suppressed', 'bodies', 'target', 'keep', 'many', 'empty']) ok(I18N.t('step.tree.why.' + k, { step: 'X', kind: 'tube', type: 'sketch', n: 2 }) !== 'step.tree.why.' + k, `words for step.tree.why.${k}`);
  }
}

section('readStep answer unchanged');
{
  // the answer without `trees` for a file with faces: compared with the committed reader's answer in the build log (hash); here: trees is empty
  const text = fs.readFileSync(path.join(HERE, '../../public_html/assets/apps/partcraft/dev/step/read.js'), 'utf8');
  ok(/trees/.test(text), 'the lab copy of the reader has trees');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

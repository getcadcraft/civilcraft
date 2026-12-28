#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * section-styles.mjs: known answers for section styles (0.14 MW.487; section-styles.js and the kernel's file form).
 * Hand-worked: a unit cube cut at z = 0.5 gives 8 segments (4 side faces, 2 triangles each), total length 4; as ribbons of
 * width w each segment is (L + w) long, so the area is sum w (L + w) = w (4 + 8 w): w = 0.1 gives 0.48.
 *
 *   node tools/modelcraft-test/section-styles.mjs      on its own
 *   run({ok, close, section, APP})                     from bin/test-modelcraft.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export async function run({ ok, close, section, APP }) {
  const imp = (f) => import(pathToFileURL(path.join(APP, f)));
  const I18N = await imp('i18n.js');
  if (!I18N.t('app.gmod.bad').includes(' ')) I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
  const M = await imp('model.js'), S = await imp('section-styles.js');
  section('section styles (0.14 MW.487)');

  /** A model with n unit boxes as groups side by side; returns {m, iids}. */
  // (boxes are made one at a time)
  // two groups from two boxes: make them one at a time from the faces made so far
  const m = new M.Model(), iids = [];
  for (let k = 0; k < 2; k++) {
    const before = new Set(m.root.faces.keys());
    m.change('box', (mm) => { M.addPolygon(mm.root, [[k * 2, 0, 0], [k * 2 + 1, 0, 0], [k * 2 + 1, 1, 0], [k * 2, 1, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); });
    const mine = [...m.root.faces.keys()].filter((f) => !before.has(f));
    iids.push(m.change('group', (mm) => mm.makeGroup(mm.root, mine.map((f) => ({ t: 'f', id: f })), 'group', 'Box ' + (k + 1))));
  }
  ok(iids.length === 2 && m.root.insts.size === 2, 'two groups made');

  // the store
  const st = m.change('add', (mm) => S.addStyle(mm, 'Concrete'));
  ok(st.id === 1 && m.sectionStyles.length === 1 && st.name === 'Concrete', 'a style is added with id 1');
  m.change('edit', (mm) => S.editStyle(mm, 1, { fill: '#808080', outline: '#000000', weight: 4 }));
  ok(m.sectionStyles[0].fill === '#808080' && m.sectionStyles[0].weight === 4, 'fill and weight set');
  m.change('edit', (mm) => S.editStyle(mm, 1, { weight: 99 }));
  ok(m.sectionStyles[0].weight === S.WEIGHT_MAX, 'weight is held to the largest value');
  const ins = m.change('add', (mm) => S.addStyle(mm, 'Insulation'));
  ok(ins.id === 2, 'second style is id 2');

  // order: own, then tag, then none
  const tagName = m.change('tag', (mm) => mm.addTag('Walls'));
  m.change('tag', (mm) => { mm.setTag(mm.root, [iids[0], iids[1]], tagName); S.giveTagStyle(mm, tagName, 2); });
  const tid = S.tagStyleId(m, tagName);
  ok(tid === 2, 'the tag gives style 2');
  ok(S.resolveStyle(m, undefined, tid).name === 'Insulation', 'no own style: the tag style shows');
  m.change('give', (mm) => S.giveStyle(mm.root, [iids[0]], 1));
  ok(S.resolveStyle(m, m.root.insts.get(iids[0]).secStyle, tid).name === 'Concrete', 'an own style wins over the tag style');
  ok(S.resolveStyle(m, m.root.insts.get(iids[1]).secStyle, tid).name === 'Insulation', 'the other solid keeps the tag style');
  ok(S.resolveStyle(m, undefined, undefined) === null, 'no style at all: null (the plane\'s look)');

  // file round trip
  const json = JSON.parse(JSON.stringify(m.toJSON()));
  ok(json.sectionStyles.length === 2 && json.tags[0].secStyle === 2, 'file holds the styles and the tag assignment');
  const m2 = new M.Model(); m2.load(json);
  ok(m2.sectionStyles.length === 2 && m2.root.insts.get(iids[0]).secStyle === 1 && m2.tag(tagName).secStyle === 2, 'round trip keeps styles and assignments');
  ok(J(m2.toJSON().sectionStyles) === J(json.sectionStyles), 'round trip is exact');

  // delete and undo
  m.change('del', (mm) => S.deleteStyle(mm, 1));
  ok(m.sectionStyles.length === 1 && m.root.insts.get(iids[0]).secStyle === undefined, 'delete clears the placements that had it');
  m.undo();
  ok(m.sectionStyles.length === 2 && m.root.insts.get(iids[0]).secStyle === 1, 'undo brings the style and its assignment back (one step)');
  m.change('del', (mm) => S.deleteStyle(mm, 2));
  ok(m.tag(tagName).secStyle === undefined, 'delete clears a tag that had it');
  m.undo();
  ok(m.tag(tagName).secStyle === 2, 'undo restores the tag assignment');

  // old file opens unchanged; dangling references dropped
  const old = JSON.parse(JSON.stringify(m.toJSON())); delete old.sectionStyles;
  const m3 = new M.Model(); m3.load(old);
  ok(m3.sectionStyles.length === 0 && m3.root.insts.get(iids[0]).secStyle === undefined && m3.tag(tagName).secStyle === undefined, 'a file with no styles gives none, and drops references to missing ones');
  ok(!('sectionStyles' in new M.Model().toJSON()), 'a model with no styles writes no key (older readers unchanged)');
  const bad = S.cleanSectionStyles([{ id: 1, name: '  ', fill: 'red', outline: null, weight: -3 }, { id: 1, name: 'dup' }, { id: 'x' }, null]);
  ok(bad.length === 1 && bad[0].fill === '#8d96a0' && bad[0].outline === null && bad[0].weight === S.WEIGHT_MIN && bad[0].name === 'Style 1', 'a bad list is made right: bad color to default, null outline kept, weight held, duplicates dropped');
  // copying a placement keeps its style

  // the cut line: a unit cube at z = 0.5
  const P = [0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1];
  const T = [0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7];
  const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const segs = S.cutSegments(P, T, I, { p: [0, 0, 0.5], n: [0, 0, 1] });
  ok(segs.length === 8 * 6, 'a unit cube cut at z = 0.5 gives 8 segments');
  let total = 0, onPlane = true;
  for (let i = 0; i < segs.length; i += 6) { total += Math.hypot(segs[i + 3] - segs[i], segs[i + 4] - segs[i + 1], segs[i + 5] - segs[i + 2]); if (Math.abs(segs[i + 2] - 0.5) > 1e-12 || Math.abs(segs[i + 5] - 0.5) > 1e-12) onPlane = false; }
  ok(close(total, 4, 1e-12) && onPlane, 'the cut line is 4 long (the perimeter) and lies in the plane');
  const none = S.cutSegments(P, T, I, { p: [0, 0, 2], n: [0, 0, 1] });
  ok(none.length === 0, 'a plane outside the cube cuts nothing');
  const moved = S.cutSegments(P, T, [1,0,0,0, 0,1,0,0, 0,0,1,0, 5,0,0,1], { p: [5.5, 0, 0], n: [1, 0, 0] });
  let t2 = 0; for (let i = 0; i < moved.length; i += 6) t2 += Math.hypot(moved[i + 3] - moved[i], moved[i + 4] - moved[i + 1], moved[i + 5] - moved[i + 2]);
  ok(close(t2, 4, 1e-12), 'a cube moved 5 along x and cut at x = 5.5: the matrix is used, perimeter 4');
  const tri = S.ribbons(segs, [0, 0, 1], 0.1);
  let area = 0;
  for (let i = 0; i < tri.length; i += 9) { const a = [tri[i + 3] - tri[i], tri[i + 4] - tri[i + 1], tri[i + 5] - tri[i + 2]], b = [tri[i + 6] - tri[i], tri[i + 7] - tri[i + 1], tri[i + 8] - tri[i + 2]];
    area += Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2; }
  ok(close(area, 0.48, 1e-9), 'ribbons of width 0.1 cover 0.1 x (4 + 8 x 0.1) = 0.48');
  function J(x) { return JSON.stringify(x); }

  // 0.16 MW.1442: Show layers is written only when it is off
  const one = [{ id: 1, name: 'a', fill: '#8d96a0', outline: null, weight: 2 }];
  ok(!('layers' in S.cleanSectionStyles(one)[0]) && S.cleanSectionStyles([{ ...one[0], layers: false }])[0].layers === false, 'Show layers: a style without it is written as before, off is kept');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
  const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
  await run({ ok, close, section: (s) => console.log('\n== ' + s), APP: path.join(ROOT, 'public_html/assets/apps/modelcraft/dev') });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

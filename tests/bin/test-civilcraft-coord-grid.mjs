#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** The coordinate grid over the CivilCraft plan (coord-grid.js): multiples, automatic spacing, the line limit, labels, a window, the file. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft/dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { cleanGrid, autoSpacing, minSpacing, lineValues, gridItems, coverBox, labelBox, MAX_LINES, LAYER } = await mod('coord-grid.js');
const PJ = await mod('project.js'), SC = await mod('scene.js'), DXF = await mod('dxf.js'), { writeDwg } = await mod('dwg-write.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('  ok   ' + name); };
const box = (minX, minY, maxX, maxY) => ({ minX, minY, maxX, maxY });
const texts = (r) => r.items.filter((i) => i.kind === 'text');
const segs = (r) => r.items.find((i) => i.kind === 'segs').segs;

test('defaults: off, lines, automatic, extents', () => {
  assert.deepEqual(cleanGrid(), { show: false, style: 'lines', auto: true, spacing: null, textMm: 2.5, labels: 'ne', cover: 'extents', window: null });
  const bad = cleanGrid({ show: 'yes', style: 'x', spacing: -1, auto: false, textMm: 1e9, cover: 'window', window: { minE: 1, maxE: 0, minN: 0, maxN: 1 } });
  assert.equal(bad.show, false); assert.equal(bad.auto, true); assert.equal(bad.cover, 'extents'); assert.equal(bad.textMm, 2.5);
});
test('automatic spacing is 1, 2 or 5 times a power of ten with about 5 to 12 lines', () => {
  for (const w of [0.3, 1, 7, 42, 99, 100, 700, 1234, 5280, 98765, 4.2e6]) {
    const s = autoSpacing(box(0, 0, w, w / 3)), m = s / 10 ** Math.floor(Math.log10(s) + 1e-9);
    assert.ok([1, 2, 5].some((k) => Math.abs(m - k) < 1e-9), w + ' → ' + s);
    for (const off of [0, w * 0.37]) { const c = lineValues(off, off + w, s).length; assert.ok(c >= 4 && c <= 12, w + ' → ' + c); }
  }
});
test('lines sit on multiples of the spacing, feet-sized large coordinates stay whole', () => {
  assert.deepEqual(lineValues(4987, 5231, 100), [5000, 5100, 5200]);
  assert.deepEqual(lineValues(-150, 150, 100), [-100, 0, 100]);
  assert.deepEqual(lineValues(0.05, 0.35, 0.1), [0.1, 0.2, 0.3]);
  const r = gridItems(cleanGrid({ show: true, spacing: 100, auto: false }), box(6150012, 2080040, 6150320, 2080260), 1);
  const t = texts(r).map((i) => i.text);
  assert.ok(t.includes('E 6150100') && t.includes('N 2080200'), t.join());
  assert.ok(t.every((v) => !/[e+,]/.test(v.slice(2))), t.join());
  assert.equal(r.nE, 3); assert.equal(r.nN, 2); assert.equal(t.length, 10);
});
test('labels: both ends, outside the box, level northings and turned eastings; bare and decimals', () => {
  const r = gridItems(cleanGrid({ show: true, spacing: 2.5, auto: false }), box(0, 0, 6, 4), 0.5);
  const north = texts(r).filter((i) => i.text === 'N 2.5');
  assert.deepEqual(north.map((i) => [i.x < 0, i.x > 6, i.rot, i.align, i.layer]), [[true, false, 0, 'right', LAYER], [false, true, 0, 'left', LAYER]]);
  const east = texts(r).filter((i) => i.text === 'E 5.0');
  assert.deepEqual(east.map((i) => [i.y < 0, i.y > 4, i.rot, i.align]), [[true, false, Math.PI / 2, 'right'], [false, true, Math.PI / 2, 'left']]);
  const bare = gridItems(cleanGrid({ show: true, spacing: 2.5, auto: false, labels: 'bare' }), box(0, 0, 6, 4), 0.5);
  assert.ok(texts(bare).some((i) => i.text === '2.5'));
  assert.deepEqual(segs(r)[0], [0, 0, 0, 4]);   // a full line across the box
});
test('crosses are 4 mm on paper at every meeting point', () => {
  const r = gridItems(cleanGrid({ show: true, style: 'crosses', spacing: 10, auto: false }), box(0, 0, 25, 15), 0.5);
  assert.equal(segs(r).length, 3 * 2 * 2);
  assert.deepEqual(segs(r)[0], [-1, 0, 1, 0]);
});
test('more than 400 lines either way is refused with the smallest spacing', () => {
  const b = box(0, 0, 10000, 500), g = cleanGrid({ show: true, spacing: 1, auto: false }), r = gridItems(g, b, 1);
  assert.equal(r.refused, true); assert.equal(r.items.length, 0); assert.equal(r.minSpacing, minSpacing(b));
  const ok = gridItems({ ...g, spacing: r.minSpacing }, b, 1);
  assert.ok(!ok.refused && ok.nE <= MAX_LINES, ok.nE);
  assert.equal(gridItems({ ...g, spacing: 1 }, box(0, 0, 399, 1), 1).nE, 400);
});
test('a typed window covers instead of the extents; labelBox leaves room', () => {
  const g = cleanGrid({ show: true, cover: 'window', window: { minE: 1000, maxE: 2000, minN: 500, maxN: 900 } });
  const b = coverBox(g, box(0, 0, 1, 1));
  assert.deepEqual(b, box(1000, 500, 2000, 900));
  assert.equal(coverBox(cleanGrid({ show: true }), null), null);
  const l = labelBox(g, b, 1);
  assert.ok(l.minX < 1000 && l.maxY > 900);
});
test('the project file and undo; the grid layer in DXF (LINE and TEXT) and DWG, without the labels when text is off', () => {
  const p = new PJ.Project();
  assert.ok(!('coordGrid' in p.toJSON()), 'a project that never set a grid has no key');
  p.change('grid', (st) => { st.coordGrid = cleanGrid({ show: true, spacing: 100, auto: false }); });
  const q = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  assert.deepEqual(q.state.coordGrid, p.state.coordGrid);
  p.change('crosses', (st) => { st.coordGrid = cleanGrid({ ...st.coordGrid, style: 'crosses' }); });
  p.undo(); assert.equal(p.state.coordGrid.style, 'lines');
  p.undo(); assert.ok(!p.state.coordGrid?.show, 'undo takes the grid away');
  assert.ok(SC.LAYERS.some((l) => l.name === LAYER && l.label === 'Coordinate grid'));
  const scene = { items: gridItems(q.state.coordGrid, box(5000, 2000, 5200, 2100), 1).items };
  const layers = SC.LAYERS.map((l) => ({ name: l.name, color: l.aci }));
  const ents = SC.toDxfEntities(scene, 1);
  assert.equal(ents.filter((e) => e.type === 'line').length, 5);
  assert.equal(ents.filter((e) => e.type === 'text').length, 10);
  const out = DXF.writeDxf({ units: 'ft', layers, entities: ents }).text;
  assert.ok(out.includes('V-GRID-COOR') && out.includes('E 5100') && /\nLINE\r?\n/.test(out) && /\nTEXT\r?\n/.test(out));
  assert.ok(writeDwg({ units: 'ft', layers, entities: ents }).bytes.length > 1000);
  const off = SC.applyViewAttributes({ items: [...scene.items] }, { text: false });
  assert.deepEqual(off.items.map((i) => i.kind), ['segs']);
});
console.log(n + ' passed');

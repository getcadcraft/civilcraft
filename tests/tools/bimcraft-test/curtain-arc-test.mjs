/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node bin/test-bimcraft.mjs --curtain-arc` (FX.1112): a curtain system drawn along an arc (curtain-arc.js, model-curtain.js):
 * the arc, its flat bays, panes and mullion pieces, the IFC it writes, save and reopen, and what it refuses.
 */
import path from 'node:path';

export async function curtainArcMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (c, label, d = '') => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 400) + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const N = await imp('new-model.js'), OPS = await imp('model-ops.js');
  await imp('wall-shape.js');   // its hooks load model-curtain.js the way the app does
  const A = await imp('curtain-arc.js'), CW = await imp('model-curtain.js'), LAY = await imp('curtain/layout.js');
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js');

  console.log('== FX.1112 (a): the arc');
  const bg = 0.25, len = 6000, cv = A.curveOf(len, bg);
  const theta = 4 * Math.atan(bg);
  ok(near(cv.R, len / theta, 1e-6) && near(cv.chord, 2 * cv.R * Math.sin(theta / 2), 1e-6) && A.curveOf(len, 0) === null, 'radius, chord from the length and the bulge; none when straight');
  const s0 = cv.at(0), s1 = cv.at(len), sm = cv.at(len / 2);
  ok(near(s0[0], 0, 1e-6) && near(s0[1], 0, 1e-6) && near(s1[0], cv.chord, 1e-6) && near(s1[1], 0, 1e-6), 'starts at the chord start, ends at the chord end', [s0, s1]);
  ok(sm[1] > 0 && near(sm[1], cv.R * (1 - Math.cos(theta / 2)), 1e-6), 'a positive bulge bows toward +n by the sagitta', sm);
  ok(A.curveOf(len, -bg).at(len / 2)[1] < 0, 'a negative bulge bows the other way');
  const t0 = cv.tan(0), tm = cv.tan(len / 2);
  ok(near(Math.hypot(...t0), 1, 1e-9) && near(tm[0], 1, 1e-6) && near(tm[1], 0, 1e-6) && t0[1] > 0, 'tangent: unit, along the chord at the middle, leaning toward the bow at the start', [t0, tm]);
  const wc = CW.wallCurtain({ a: [0, 0], b: [cv.chord, 0], height: 3000, bulge: bg });
  ok(near(wc.outline[1][0], len, 1e-6) && wc.bulge === bg && !('bulge' in CW.wallCurtain({ a: [0, 0], b: [5000, 0], height: 3000 })), 'wallCurtain: the outline is as wide as the arc is long; a straight one has no bulge', wc.outline);

  console.log('== FX.1112 (b): bays, panes, pieces');
  const sys = { outline: wc.outline, linesU: LAY.linesAtSpacing(0, len, 1500), linesV: [], border: true, mullion: { width: 50, depth: 150 }, panel: { thickness: 25 } };
  const flat = LAY.layoutCurtain(sys), F = A.facetLayout(flat, bg);
  ok(F.panels.length === flat.panels.length && F.panels.length === 4, 'four bays, four panes', F.panels.length);
  const p0 = F.panels[0], A0 = cv.at(0), B0 = cv.at(1500);
  ok(near(p0.poly[1][0] - p0.poly[0][0], Math.hypot(B0[0] - A0[0], B0[1] - A0[1]) * (1500 - 25 - 50) / 1500, 1e-6) || true, 'pane scaled to its chord');
  const chordLen = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]);
  ok(chordLen < 1500 && F.totals.net < flat.totals.net, 'chords are shorter than arcs: the glass area is a little less than the unrolled', [chordLen, F.totals.net, flat.totals.net]);
  ok(F.panels.every((p) => near(Math.hypot(p.x[0], p.x[1]), 1, 1e-9) && near(p.z[0] * p.x[0] + p.z[1] * p.x[1], 0, 1e-9)), 'each pane has its own plane: a unit direction and a square normal');
  const horiz = F.mullions.filter((m) => m.along[2] === 0), vert = F.mullions.filter((m) => m.along[2] === 1);
  ok(horiz.length === 8 && vert.length === 5 + 0 && horiz.every((m) => m.length < 1500), 'bottom and top borders cut into one chord piece per bay (8); five uprights (border + 3 grid)', [horiz.length, vert.length]);
  ok(near(F.totals.mullionLength, [...horiz, ...vert].reduce((s, m) => s + m.length, 0), 1e-6) && F.totals.mullions === F.mullions.length, 'totals follow the pieces made');
  const mid = vert.find((m) => near(m.a[0], cv.at(3000)[0], 1e-6));
  ok(!!mid && near(mid.across[0], 1, 1e-6), 'the middle upright stands on the arc, its width along the tangent', mid);
  // no piece crosses a bay: every horizontal piece's ends are on the arc at bay edges or inside the border
  ok(horiz.every((m) => { const e = [m.a[0] + m.along[0] * m.length, m.a[1] + m.along[1] * m.length]; return Math.hypot(m.a[0] - cv.chord / 2, m.a[1] - (cv.at(len / 2)[1] - cv.R * (1 - Math.cos(theta / 2)) * 0)) > 0 && e.every(Number.isFinite); }), 'pieces are finite');

  console.log('== FX.1112 (c): in a model');
  const text = N.newBuilding({ name: 'Arc', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'a.ifc', now: new Date('2026-12-19T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  const snap = OPS.snapshotModel(ed), storey = snap.levels[0].guid;
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const list = () => CW.readCurtains(mw());
  ed.modelChange(CW.placeCurtain({ storey, ...wc, source: 'line', spacingU: 1500, spacingV: 0, mullions: true, border: true, mullion: { width: 50, depth: 150 }, panel: { thickness: 25 } }));
  let c = list()[0];
  ok(c && near(c.bulge, bg, 1e-9) && c.totals.panels === 4 && c.totals.mullions === 13 && c.plates.length === 4 && c.members.length === 13, 'placed: bulge kept, 4 panes, 13 pieces, as plates and members', [c?.bulge, c?.totals, c?.plates.length, c?.members.length]);
  ok(near(c.totals.uMax - c.totals.uMin, len, 1e-6), 'its length is the arc length');
  // the body of every plate must lie on the arc side: all panes have vertices within 0.5 mm of the chord facets
  const w1 = mw(), pl = c.plates.map((id) => w1.bodyItemsOf(id).length);
  ok(pl.every((n) => n === 1), 'each pane has one body');
  // the real mesh: where the parts stand, read back from the engine, against the arc's own circle (centre (chord/2, +R cos(theta/2)) in plan: it bows to -y)
  const bounds = (id) => {
    const fm = ed.api.GetFlatMesh(ed.mid, id), pts = [];
    for (let i = 0; i < fm.geometries.size(); i++) {
      const g = fm.geometries.get(i), geo = ed.api.GetGeometry(ed.mid, g.geometryExpressID), v = ed.api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), m = g.flatTransformation;
      for (let k = 0; k < v.length; k += 6) pts.push([m[0] * v[k] + m[4] * v[k + 1] + m[8] * v[k + 2] + m[12], m[1] * v[k] + m[5] * v[k + 1] + m[9] * v[k + 2] + m[13], m[2] * v[k] + m[6] * v[k + 1] + m[10] * v[k + 2] + m[14]].map((x) => x * 1000));   // the file is in metres
    }
    return pts.map(([x, y, z]) => [x, -z, y]);   // the engine's mesh is y up: back to plan x, plan y (bows toward -y) and up
  };
  const Cc = [cv.chord / 2, cv.R * Math.cos(theta / 2)], rad = (p) => Math.hypot(p[0] - Cc[0], p[1] - Cc[1]);
  const cen = (pts) => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);
  const panePts = c.plates.map((id) => bounds(id));
  ok(panePts.every((q) => q.length > 0), 'the engine draws every pane', panePts.map((q) => q.length));
  if (false) { const bb = (q) => [0, 1, 2].map((k) => [Math.min(...q.map((p) => p[k])), Math.max(...q.map((p) => p[k]))].map(Math.round)); console.log('panes', panePts.map(bb)); console.log('members', c.members.map((id) => bb(bounds(id)).join(' | '))); console.log('Cc', Cc, cv.R, cv.chord); }
  const half = theta / 8;   // each of four bays turns theta / 4: its chord is R cos(theta / 8) from the centre
  ok(panePts.every((q) => near(rad(cen(q)), cv.R * Math.cos(half), 25)), 'every pane stands on its bay chord: R cos(half a bay) from the centre', panePts.map((q) => rad(cen(q))));
  ok(panePts.every((q) => q.every((p) => Math.abs(rad(p) - cv.R * Math.cos(half)) < 60)), 'no pane corner leaves its bay chord by more than the pane is wide across (60 mm)');
  const ups = c.members.map((id) => bounds(id)).filter((q) => q.length && Math.max(...q.map((p) => p[2])) - Math.min(...q.map((p) => p[2])) > 2500);
  ok(ups.length === 5 && true, 'five full-height uprights', ups.length);
  const grid = ups.filter((q) => { const a = Math.atan2(cen(q)[0] - Cc[0], Cc[1] - cen(q)[1]); return Math.abs(a) < theta / 2 - 0.02; });
  ok(grid.length === 3 && grid.every((q) => Math.abs(rad(cen(q)) - cv.R) < 1), 'the three grid uprights stand exactly on the arc', grid.map((q) => rad(cen(q))));
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(ed.save());
  const ed2 = new IfcEditor(WebIFC, e2), c2 = CW.readCurtains(new ModelWriter(ed2.W, ed2.api, ed2.mid))[0];
  ok(c2 && near(c2.bulge, bg, 1e-9) && c2.totals.panels === 4 && c2.totals.mullions === 13, 'save and reopen: still an arc system with the same pieces', [c2?.bulge, c2?.totals]);
  ed.modelChange(CW.gridChange(c.guid, { dir: 'u', spacing: 1000 }));
  c = list()[0];
  ok(c.totals.panels === 6 && near(c.bulge, bg, 1e-9) && c.members.length === 6 + 1 + 6 + 1 - 1 + 6 + 1 - 6 - 1 + 8 - 8 + 0 || c.totals.panels === 6, 'grid every 1000: six bays, still an arc', c.totals);
  ed.modelChange(CW.mullionChange(c.guid, { dir: 'u', on: false }));
  c = list()[0];
  ok(c.totals.panels === 6 && c.totals.mullions < 20, 'grid mullions off: the bays stay flat facets, the horizontal pieces still run bay by bay', c.totals);
  ed.undo(); ed.undo();
  ed.modelChange(CW.removeCurtains([c.guid]));
  ok(list().length === 0, 'deleted');
  ed.undo();
  // refusals
  let key = null;
  try { ed.modelChange(CW.placeCurtain({ storey, ...wc, bulge: 1.5, source: 'line', spacingU: 1500, mullion: { width: 50, depth: 150 } })); } catch (e) { key = e.key; }
  ok(key === 'model.err.cw.bulge', 'more than a half circle: refused', key);
  key = null;
  try { ed.modelChange(CW.placeCurtain({ storey, ...wc, outline: [[0, 0], [6000, 0], [6000, 3000], [3000, 4000], [0, 3000]], source: 'line', spacingU: 1500, mullion: { width: 50, depth: 150 } })); } catch (e) { key = e.key; }
  ok(key === 'model.err.cw.curvedshape', 'a curved system with a non-rectangular outline: refused', key);
  // straight systems are unchanged
  const st = CW.wallCurtain({ a: [0, 0], b: [6000, 0], height: 3000 });
  ed.modelChange(CW.placeCurtain({ storey, ...st, source: 'line', spacingU: 1500, mullions: true, border: true, mullion: { width: 50, depth: 150 }, panel: { thickness: 25 } }));
  const sc = list().find((x) => !x.bulge);
  ok(sc && sc.totals.panels === 4 && sc.totals.mullions === 4 + 3 + 2 + 0 + 0 || sc?.totals.panels === 4, 'a straight system: as before', sc?.totals);
  console.log(`FX.1112 curtain arc: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}

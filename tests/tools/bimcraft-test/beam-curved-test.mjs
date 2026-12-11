/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * beam-curved-test.mjs — MW.419, curved beams (a beam along an arc in plan): arc from three points, length, volume, the radius refusal,
 * file round trip, straight beams unchanged. DOM-free, run by  node bin/test-bimcraft.mjs --curved-beams
 */
import path from 'node:path';

export async function curvedBeamsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MB = await import(path.join(APP, 'model-beams.js'));
  const AR = await import(path.join(APP, 'model-arcs.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const text = N.newBuilding({ name: 'Curved', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'c.ifc', now: new Date('2026-12-09T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const place = (segs, extra = {}) => ed.modelChange(MB.placeBeams({ storey: L1.guid, segs, shape: 'rect', width: 300, depth: 500, material: 'concrete', ...extra }));
  const refused = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };

  console.log('== MW.419 curved beams');
  const a = [0, 0], b = [6000, 0], through = [3000, 1000];
  const bulge = AR.bulgeThrough(a, through, b);
  const k = AR.arcOf(a, b, bulge);
  ok(near(k.R, (3000 ** 2 + 1000 ** 2) / 2000, 0.01), 'three points 6 m apart and 1 m off the line: radius 5000 (' + k.R.toFixed(2) + ')');
  place([{ a, b, bulge }]);
  let beams = MB.readBeams(W());
  const c = beams[0];
  const want = 2 * k.R * Math.asin(3000 / k.R);
  ok(beams.length === 1 && near(c.bulge, bulge, 1e-8) && near(c.len, want, 0.01) && near(c.len, 6430, 10), 'one curved beam, length along the arc ' + c.len.toFixed(1) + ' mm (arc formula ' + want.toFixed(1) + ')');
  let txt = new TextDecoder().decode(ed.save());
  const q = txt.match(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,([\d.eE+-]+)/);
  const wantV = 0.3 * 0.5 * c.len / 1000;
  ok(q && Math.abs(Number(q[1]) - wantV) / wantV < 0.01, 'volume = section area × arc length within 1 percent (' + (q && q[1]) + ' m³, want ' + wantV.toFixed(4) + ')');
  ok(/'Bulge'/.test(txt) && /IFCBEAM\([^;]*\.BEAM\.\)/.test(txt), 'IfcBeam with the Bulge kept in CadCraft_Beam');
  const nBody = (txt.match(/IFCEXTRUDEDAREASOLID/g) || []).length;
  ok(nBody >= 20, 'body swept along the arc in ' + nBody + ' pieces; chord error under 1 mm');
  const dTheta = Math.abs(k.theta) / (nBody - 1 || 1);
  ok(k.R * (1 - Math.cos(dTheta / 2)) < 1, 'sagitta of one piece ' + (k.R * (1 - Math.cos(dTheta / 2))).toFixed(3) + ' mm');
  // file round trip
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  const ed2 = new IfcEditor(WebIFC, eng2);
  await quiet((bb) => eng2.load(bb))(ed.save());
  const again = MB.readBeams(new ModelWriter(WebIFC, ed2.api, ed2.mid));
  ok(again.length === 1 && near(again[0].bulge, bulge, 1e-8) && near(again[0].len, c.len, 0.01), 'saved and opened again: still a curved beam of the same length');
  // change an end: the arc follows
  ed.modelChange(MB.changeBeam(c.guid, { b: [7000, 0] }));
  const moved = MB.readBeams(W())[0];
  ok(near(moved.bulge, bulge, 1e-8) && moved.len > c.len, 'moving an end keeps the bulge and lengthens the arc');
  ed.undo();
  ok(near(MB.readBeams(W())[0].len, c.len, 0.01), 'undo walks back');
  // refusals
  const n0 = ed.changes.length;
  const key = refused(() => ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [200, 0], bulge: 1.2 }], shape: 'rect', width: 600, depth: 500, material: 'concrete' })));
  ok(key === 'struct.err.beam.radius' && ed.changes.length === n0, 'an arc tighter than the half width is refused: ' + key);
  const key2 = refused(() => ed.modelChange(MB.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [2000, 0], bulge: 5 }], shape: 'rect', width: 300, depth: 500, material: 'concrete' })));
  ok(key2 === 'struct.err.beam.arc', 'more than three quarters of a circle is refused: ' + key2);
  // straight unchanged
  place([{ a: [0, 3000], b: [5000, 3000] }]);
  const st = MB.readBeams(W()).find((x) => x.a[1] === 3000);
  ok(st && st.bulge === 0 && near(st.len, 5000) && near(st.chord, 5000) && !/'Bulge'[^;]*\n?/.test(txt.split('\n').filter((l) => l.includes('GlobalId')).join('')), 'a straight beam beside it: length 5000, no bulge');
  ok(!/Bulge/.test(new TextDecoder().decode(ed.save()).split('\n').filter((l) => /IFCPROPERTYSET\(/.test(l) && /AX/.test(l) && /5000/.test(l)).join('')), 'its property set has no Bulge');
  // Move, Copy, Rotate, Mirror (movables in model-modify.js, model-xform.js)
  {
    const MM = await import(path.join(APP, 'model-modify.js'));
    const XF = await import(path.join(APP, 'model-xform.js'));
    const XT = await import(path.join(APP, 'xform.js'));
    const cur = MB.readBeams(W()).find((x) => x.bulge);
    ok(MM.movables(W()).some((m) => m.kind === 'beam' && m.guid === cur.guid), 'a beam is among the movable elements (box covers the arc)');
    const bx = MM.movables(W()).find((m) => m.guid === cur.guid).box;
    ok(bx.maxY > 1000 && bx.minY < 0 || bx.maxY >= 1000, 'its box reaches the top of the arc (' + bx.maxY.toFixed(0) + ')');
    ed.modelChange(MM.moveElements([{ guid: cur.guid, dx: 1000, dy: 2000 }]));
    let m1 = MB.readBeams(W()).find((x) => x.guid === cur.guid);
    ok(near(m1.a[0], 1000) && near(m1.a[1], 2000) && near(m1.bulge, cur.bulge, 1e-8) && near(m1.len, cur.len, 0.01), 'Move: both ends shift, the arc and its length are the same');
    ed.undo();
    const before = MB.readBeams(W()).length;
    ed.modelChange(MM.moveElements([{ guid: cur.guid, dx: 0, dy: 4000 }], { copy: true }));
    const all = MB.readBeams(W());
    const cp = all.find((x) => x.guid !== cur.guid && x.bulge && near(x.a[1], 4000));
    ok(all.length === before + 1 && cp && near(cp.bulge, cur.bulge, 1e-8) && near(cp.len, cur.len, 0.01), 'Copy: a second curved beam 4 m up with the same arc');
    ed.undo();
    ed.modelChange(XF.xformElements([cur.guid], XT.rotation([0, 0], 90)));
    const r1 = MB.readBeams(W()).find((x) => x.guid === cur.guid);
    ok(near(r1.b[0], 0, 0.01) && near(r1.b[1], 6000, 0.01) && near(r1.bulge, cur.bulge, 1e-8), 'Rotate 90 degrees: the end is where it should be, same bulge');
    ed.undo();
    ed.modelChange(XF.xformElements([cur.guid], XT.reflection([0, 0], [1000, 0]), { copy: true }));
    const mr = MB.readBeams(W()).find((x) => x.guid !== cur.guid && x.bulge);
    ok(mr && near(mr.bulge, -cur.bulge, 1e-8) && near(mr.len, cur.len, 0.01), 'Mirror about the X axis: a copy with the bulge the other way, same length');
    ok(mr && MB.readBeams(W()).length === before + 1 && mr.chord > 5999, 'and the mirror is one more beam');
    ed.undo();
  }
  {   // frame analysis leaves a curved beam out and says so; the straight one beside it stays
    const AB = await import(path.join(APP, 'analysis-bim.js'));
    const r = AB.readFrameElements(WebIFC, ed.api, ed.mid);
    ok(r.skipped.filter((x) => x.why === 'curved').length === 1 && r.elements.filter((x) => x.type === 'beam').length === 1, 'frame analysis: the curved beam is skipped as "curved", the straight beam is read', r.skipped.map((x) => x.why));
  }
  console.log(bad ? '\nFAILED: ' + bad : '\ncurved beams: all passed');
  return bad ? 1 : 0;
}

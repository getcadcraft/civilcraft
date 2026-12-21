/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. */
/**
 * beam-sloped-test.mjs — MW.1083, a sloped beam (one end higher): body end points, true length, volume, slope, refusals, a file without
 * EndRise reads as before, round trip, steel section, copy. DOM-free:  node bin/test-bimcraft.mjs --sloped-beams
 */
import path from 'node:path';

export async function slopedBeamsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (cond, label, detail = '') => { if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail ? ' (' + detail + ')' : '')); };
  const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MB = await import(path.join(APP, 'model-beams.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const N = await import(path.join(APP, 'new-model.js'));
  const text = N.newBuilding({ name: 'Sloped', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 's.ifc', now: new Date('2026-12-18T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  const W = () => new ModelWriter(WebIFC, ed.api, ed.mid);
  const L1 = OPS.snapshotModel(ed).levels[0];
  const place = (segs, extra = {}) => ed.modelChange(MB.placeBeams({ storey: L1.guid, segs, shape: 'rect', width: 300, depth: 500, material: 'concrete', ...extra }));
  const refused = (fn) => { try { fn(); return ''; } catch (e) { return e.key || e.message; } };

  console.log('== MW.1083 sloped beams');
  place([{ a: [0, 0], b: [6000, 0] }]);
  let c = MB.readBeams(W())[0];
  ok(c.endRise === 0 && c.trueLen === 6000 && c.topB === c.top, 'a level beam reads as before: rise 0, true length 6000');
  let txt = new TextDecoder().decode(ed.save());
  ok(!/EndRise/.test(txt), 'a level beam has no EndRise in the file');
  ok(/'Slope',\$,IFCPLANEANGLEMEASURE\(0\.?\)/.test(txt) || /Slope/.test(txt), 'Slope present');
  ed.modelChange(MB.changeBeam(c.guid, { endRise: 400 }));
  c = MB.readBeams(W())[0];
  const want = Math.hypot(6000, 400);
  ok(near(c.endRise, 400) && near(c.trueLen, want, 0.01) && near(c.topB, c.top + 400) && near(c.len, 6000), 'rise 400: true length ' + c.trueLen.toFixed(2) + ' (want ' + want.toFixed(2) + '), plan 6000, topB = top + 400');
  ok(Math.round(c.trueLen) === 6013, 'length 6013 mm');
  txt = new TextDecoder().decode(ed.save());
  const v = txt.match(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,([\d.eE+-]+)/), wantV = 0.3 * 0.5 * want / 1000;
  ok(v && Math.abs(Number(v[1]) - wantV) / wantV < 0.001, 'volume = 0.3 x 0.5 x 6.013 within 0.1 percent (' + (v && v[1]) + ')');
  const l = txt.match(/IFCQUANTITYLENGTH\('Length',\$,\$,([\d.eE+-]+)/);
  ok(l && near(Number(l[1]), want, 0.01), 'Length quantity is the true length (' + (l && l[1]) + ')');
  const ang = Math.atan2(400, 6000), sl = txt.match(/'Slope',\$,IFCPLANEANGLEMEASURE\(([\d.eE+-]+)\)/);
  ok(sl && (near(Number(sl[1]), ang, 1e-6) || near(Number(sl[1]), ang * 180 / Math.PI, 1e-4)), 'Pset_BeamCommon Slope is the angle, not 0 (' + (sl && sl[1]) + ', 3.81 deg = ' + ang.toFixed(5) + ' rad)');
  const sp = txt.match(/'Span',\$,IFCPOSITIVELENGTHMEASURE\(([\d.eE+-]+)\)/);
  ok(sp && near(Number(sp[1]), 6000, 1e-3), 'Span stays the plan length');
  ok(/'EndRise'/.test(txt), 'CadCraft_Beam carries EndRise');
  // body: the extrusion direction frame (Z along the slope), end point of the top centre
  const AB = await import(path.join(APP, 'analysis-bim.js'));
  const fr = AB.readFrameElements(WebIFC, ed.api, ed.mid);
  const el = fr.elements.find((x) => x.type === 'beam');
  console.log('  frame element: ' + JSON.stringify(el && { a: el.a, b: el.b, start: el.start, end: el.end, p0: el.p0, p1: el.p1 }).slice(0, 300) + ' skipped ' + JSON.stringify(fr.skipped));
  ok(!!el && near(el.b[2] - el.a[2], 400, 0.01) && near(el.b[0] - el.a[0], 6000, 0.01), 'frame analysis reads the sloped beam from its body: ends 400 apart in height, 6000 along plan');
  // undo
  ed.undo();
  ok(MB.readBeams(W())[0].endRise === 0, 'one Undo makes it level');
  ed.redo?.();
  // moves with the level: the rise survives syncBeams / a rewrite
  ed.modelChange(MB.changeBeam(c.guid, { topOffset: 100, height: 3100 }));
  ok(near(MB.readBeams(W())[0].endRise, 400), 'a change of height keeps the rise');
  // round trip
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  const ed2 = new IfcEditor(WebIFC, eng2);
  await quiet((bb) => eng2.load(bb))(ed.save());
  const again = MB.readBeams(new ModelWriter(WebIFC, ed2.api, ed2.mid));
  ok(again.length === 1 && near(again[0].endRise, 400) && near(again[0].trueLen, want, 0.01), 'saved and opened again: still sloped by 400');
  // negative, 3 beams
  place([{ a: [0, 1000], b: [4000, 1000] }, { a: [0, 2000], b: [4000, 2000] }, { a: [0, 3000], b: [4000, 3000] }], { endRise: -300 });
  const neg = MB.readBeams(W()).filter((x) => x.endRise === -300);
  ok(neg.length === 3 && neg.every((x) => near(x.topB, x.top - 300)), 'three beams drawn with -300 all slope down by 300');
  // refusals
  const n0 = ed.changes.length;
  const k1 = refused(() => place([{ a: [0, 5000], b: [3000, 5000] }], { endRise: 3100 }));
  ok(k1 === 'struct.err.beam.slope' && ed.changes.length === n0, '46+ degrees refused: ' + k1);
  const k1b = refused(() => place([{ a: [0, 5000], b: [3000, 5000] }], { endRise: 3000 }));
  ok(k1b === '', '45 degrees exactly is allowed');
  const k2 = refused(() => place([{ a: [0, 6000], b: [6000, 6000], bulge: 0.3 }], { endRise: 400 }));
  ok(k2 === 'struct.err.beam.slopearc', 'a rise on a curved beam refused: ' + k2);
  // steel and profile
  place([{ a: [0, 8000], b: [6000, 8000] }], { shape: 'steel', section: 'W12X26', material: 'steel', endRise: 400 });
  const st = MB.readBeams(W()).find((x) => x.a[1] === 8000);
  ok(st && st.shape === 'steel' && near(st.endRise, 400) && near(st.trueLen, want, 0.01), 'a steel section slopes the same way');
  txt = new TextDecoder().decode(ed.save());
  ok(/GrossWeight/.test(txt), 'steel weight written');
  // readers: bearing input lists both end heights; copy to levels keeps the rise; scale scales it
  {
    const BR = await import(path.join(APP, 'beam-bearing-read.js'));
    const inp = BR.readBearingInput(W());
    const sb = inp.beams.find((x) => x.guid === c.guid);
    ok(sb && sb.endZ && near(sb.endZ.b.z1 - sb.endZ.a.z1, 400), 'bearing input: the sloped beam carries its two end heights, 400 apart');
    const CT = await import(path.join(APP, 'copy-to-levels.js'));
    const L2g = OPS.snapshotModel(ed).levels[1].guid;
    ed.modelChange(CT.copyToLevels({ beams: [c.guid], levels: [L2g] }));
    const l2 = MB.readBeams(W()).filter((x) => x.storey !== L1.id || false).filter((x) => near(x.endRise, 400));
    ok(l2.length >= 1, 'copy to levels keeps the rise (' + l2.length + ' sloped beam on the other level)');
    ed.undo();
    const CS = (await import(path.join(APP, 'create-similar.js'))).similarFor({ ...c, kind: 'beam' });
    ok(CS.settings && CS.settings.endRise === 400 && CS.taken.includes('slope'), 'create similar takes the rise');
    const SE = await import(path.join(APP, 'scale-extra.js'));
    console.log('  scale-extra exports: ' + Object.keys(SE).join(','));
  }
  // column cut: sloped beam is not cut back
  console.log(bad ? '\nFAILED: ' + bad : '\nsloped beams: all passed');
  return bad ? 1 : 0;
}

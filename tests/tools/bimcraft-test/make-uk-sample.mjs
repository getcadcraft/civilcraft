/* SPDX-License-Identifier: Apache-2.0 */
/**
 * make-uk-sample.mjs — 0.13 FX.722: a small model for the England draft pack: one 4 × 5 m room on Level 1 (3 m storeys), a 700 mm door (too narrow:
 * about 649 mm clear against 750), a 926 mm door (fine), a stair with a 220 mm going and 14 risers of 214 mm (45-degree class pitch: over 42) and a
 * second stair that is comfortable (going 250, riser at most 175). Written by `node bin/test-bimcraft.mjs --make-uk-sample out.ifc`; the browser test
 * tools/bimcraft-test/browser-regs-uk.mjs opens it in /lab/bimcraft.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function makeUkSample({ APP, WebIFC, IfcModel, quiet, out }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const ST = await import(path.join(APP, 'res-stair.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const text = N.newBuilding({ name: 'UK pack sample', siteName: 'Sample site', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: path.basename(out), now: new Date('2026-12-02T12:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, eng);
  const [L1] = OPS.snapshotModel(ed).levels;
  const ring = (pts) => pts.map((p, i) => ({ a: p, b: pts[(i + 1) % pts.length] }));
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: ring([[0, 0], [4000, 0], [4000, 5000], [0, 5000]]), typeKey: 'ext-2x6', height: 3000, extSide: 'right' }));
  const snap = () => OPS.snapshotModel(ed);
  const south = snap().walls.find((w) => Math.abs(w.a[1]) < 1 && Math.abs(w.b[1]) < 1), north = snap().walls.find((w) => Math.abs(w.a[1] - 5000) < 1 && Math.abs(w.b[1] - 5000) < 1);
  ed.modelChange(OPS.placeOpening({ wall: south.guid, typeKey: 'door-single', width: 700, offset: 800, face: 'right' }));   // the narrow door
  ed.modelChange(OPS.placeOpening({ wall: north.guid, typeKey: 'door-single', width: 926, offset: 800, face: 'right' }));   // a door of standard width
  ed.modelChange(ST.placeStair({ level: L1.guid, start: [2000, 1000], angle: 90, kind: 'straight', turn: 'left', width: 900, riserMax: 220, tread: 220, railings: 'none' }));   // too steep
  ed.modelChange(ST.placeStair({ level: L1.guid, start: [3200, 1000], angle: 90, kind: 'straight', turn: 'left', width: 700, riserMax: 175, tread: 250, railings: 'none' }));   // comfortable
  const data = ed.save();
  fs.writeFileSync(out, data);
  return { bytes: data.length, doors: snap().openings.filter((o) => o.kind === 'door').length };
}

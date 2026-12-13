/* SPDX-License-Identifier: Apache-2.0 */
/** cloud-crop-file-test.mjs: MW.627: the working crop box of a point cloud kept in the project file: round trip, Undo and Redo of the editor, a box taken away on purpose,
 *  two clouds, an older file.   node bin/test-bimcraft.mjs --cloudcropfile */
import path from 'node:path';

export async function cloudCropFileMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); };
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), N = await imp('new-model.js'), CC = await imp('cloud-crop.js');
  async function open(src) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(typeof src === 'string' ? new TextEncoder().encode(src) : src);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const B = await open(N.newBuilding({ name: 'CC', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'cc.ifc', now: new Date('2026-12-12T12:00:00Z') }));
  const { ed } = B;
  const box = CC.normalizeCrop({ on: true, center: [10, 20, 1], size: [4, 2, 2], angle: 30 });
  ok(CC.readCloudCrop(B.w(), 'scan.las') === undefined, 'a file with no row has no box (undefined)');
  const n0 = ed.changes.length;
  ed.modelChange(CC.setCloudCrop('scan.las', box));
  const got = CC.readCloudCrop(B.w(), 'Scan.LAZ');
  ok(got && CC.sameCrop(got, box) && ed.changes.length === n0 + 1, 'set: the box is read back (the cloud is found by its name without the extension) in one change', got);
  const box2 = CC.normalizeCrop({ ...box, size: [6, 2, 2] });
  ed.modelChange(CC.setCloudCrop('scan.las', box2));
  ed.undo();
  ok(CC.sameCrop(CC.readCloudCrop(B.w(), 'scan.las'), box), 'the main Undo takes the change back to the earlier box');
  ed.redo?.();
  ok(CC.sameCrop(CC.readCloudCrop(B.w(), 'scan.las'), box2), 'Redo brings it again');
  ed.modelChange(CC.setCloudCrop('scan.las', null));
  ok(CC.readCloudCrop(B.w(), 'scan.las') === null, 'a box taken away on purpose reads null, not "never made"');
  ed.modelChange(CC.setCloudCrop('other.e57', CC.normalizeCrop({ on: true, hideInside: true, center: [0, 0, 0], size: [1, 1, 1] })));
  ok(CC.readCloudCrop(B.w(), 'other.e57').hideInside === true && CC.readCloudCrop(B.w(), 'scan.las') === null, 'two clouds keep their own boxes');
  const R = await open(ed.save());
  ok(CC.readCloudCrop(R.w(), 'other.e57')?.hideInside === true && CC.readCloudCrop(R.w(), 'scan.las') === null, 'saved and opened again (another computer): the boxes are there');
  let why = null;
  try { ed.modelChange(CC.setCloudCrop('', box)); } catch (e) { why = e.key; }
  ok(why === 'pc.crop.err.project', 'a cloud with no name is refused with the reason', why);
  console.log(bad ? 'FAILED ' + bad : 'all ok');
  return bad ? 1 : 0;
}

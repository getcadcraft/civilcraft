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
  // MW.627: two scans with the SAME file name, told apart by a stable id (name + size + header bounds)
  {
    const idA = CC.scanId({ name: 'site.las', size: 1000, min: [0, 0, 0], max: [10, 10, 5] }), idB = CC.scanId({ name: 'Site.LAS', size: 2500, min: [0, 0, 0], max: [40, 30, 9] });
    ok(/^[0-9a-f]{8}$/.test(idA) && idA !== idB && idA === CC.scanId({ name: 'site.las', size: 1000, min: [0, 0, 0], max: [10, 10, 5] }), 'scanId: eight hex digits, the same file gives the same id, another file of the same name another', [idA, idB]);
    const C = await open(N.newBuilding({ name: 'CC2', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'cc2.ifc', now: new Date('2026-12-12T12:00:00Z') }));
    const bA = CC.normalizeCrop({ on: true, center: [1, 1, 1], size: [2, 2, 2] }), bB = CC.normalizeCrop({ on: true, hideInside: true, center: [30, 20, 3], size: [8, 4, 4], angle: 45 });
    C.ed.modelChange(CC.setCloudCrop('site.las', bA, idA));
    C.ed.modelChange(CC.setCloudCrop('site.las', bB, idB));
    const rA = CC.readCloudCrop(C.w(), 'site.las', idA), rB = CC.readCloudCrop(C.w(), 'site.las', idB);
    ok(CC.sameCrop(rA, bA) && CC.sameCrop(rB, bB) && !CC.sameCrop(rA, rB), 'two scans with the same file name keep each its own box');
    ok(CC.readCloudCrop(C.w(), 'site.las', CC.scanId({ name: 'site.las', size: 7, min: null, max: null })) === undefined, 'a third scan of that name has no box (it does not take the others\')');
    const R2 = await open(C.ed.save());
    ok(CC.sameCrop(CC.readCloudCrop(R2.w(), 'site.las', idB), bB) && CC.sameCrop(CC.readCloudCrop(R2.w(), 'site.las', idA), bA), 'saved and opened again: both boxes are there');
    // a file an older build wrote: one row for the name alone
    const D = await open(N.newBuilding({ name: 'CC3', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'cc3.ifc', now: new Date('2026-12-12T12:00:00Z') }));
    D.ed.modelChange(CC.setCloudCrop('site.las', bA));
    ok(CC.sameCrop(CC.readCloudCrop(D.w(), 'site.las', idA), bA) && CC.legacyCloudCrop(D.w(), 'site.las', idA), 'an older file: the name-only box is read for the scan, and said to be an old row');
    D.ed.modelChange(CC.setCloudCrop('site.las', bA, idA));
    ok(!CC.legacyCloudCrop(D.w(), 'site.las', idA) && CC.sameCrop(CC.readCloudCrop(D.w(), 'site.las', idA), bA) && CC.readCloudCrop(D.w(), 'site.las', idB) === undefined && CC.readCloudCrop(D.w(), 'site.las') === undefined, 'moved to the scan\'s own row: the name-only row is gone, another scan of that name no longer reads it');
    // the plan slice on a sheet
    const RS = await imp('res-sheets.js');
    const out = [];
    const xy = new Float32Array(2 * 6); [[0, 0], [100, 0], [100.2, 0.1], [5000, 5000], [5000.3, 5000], [9000, 100]].forEach((p, i) => { xy[2 * i] = p[0]; xy[2 * i + 1] = p[1]; });
    RS.cloudDots(out, { xy, n: 6 }, (p) => [p[0] / 100, p[1] / 100], 0.01);
    ok(out.length === 4 && out.every((x) => x.t === 'line' && x.pts.length === 2), 'plan slice on a sheet: six points, near ones share a dot (0.7 mm of paper): four dots', out.length);
  }
  console.log(bad ? 'FAILED ' + bad : 'all ok');
  return bad ? 1 : 0;
}

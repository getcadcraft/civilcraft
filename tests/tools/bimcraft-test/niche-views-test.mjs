// SPDX-License-Identifier: Apache-2.0
/**
 * MW.46, part of node bin/test-bimcraft.mjs --niche: the niche in a section of a layered wall, its outline in the interior
 * elevations, and a box recess written by another program (niche_foreign.py, when a venv with IfcOpenShell is here).
 */
import path from 'node:path';
import fs from 'node:fs';

export async function nicheViews({ APP, ROOT, WebIFC, IfcModel, quiet, ok }) {
  const load = (f) => import(path.join(APP, f));
  const [N, OPS, MO, MW, { ModelWriter }, { IfcEditor }, { sectionModel, wallSectionGraphics }, { readMaterials }, CV, { wallGeom }, { recessedFaces, outsideRecesses }] = await Promise.all(
    ['new-model.js', 'model-ops.js', 'model-openings.js', 'model-walls.js', 'model-write.js', 'ifc-edit.js', 'wall-section-graphics.js', 'project-materials.js', 'comforts-views.js', 'model-arcs.js', 'niche-section.js'].map(load));
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const open = async (bytes) => { const engine = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => engine.load(b))(bytes); return new IfcEditor(WebIFC, engine); };
  const writer = (ed) => new ModelWriter(ed.W, ed.api, ed.mid);
  const fresh = async () => open(new TextEncoder().encode(N.newBuilding({ name: 'Niche views', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'n.ifc', now: new Date('2026-12-07T12:00:00Z') })));
  const area = (p) => Math.abs(p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;
  const sum = (ps) => ps.reduce((s, p) => s + area(p), 0);

  console.log('== The outlines on their own');
  const rec = [{ lo: 1200, hi: 1500, side: 1, back: -15 }];
  const one = recessedFaces(-75, 75, 0, 3000, rec);
  ok(one.length === 1 && one[0].length === 8 && near(sum(one), 150 * 3000 - 90 * 300), 'the wall outline is one polygon stepping in 90 over 300');
  ok(recessedFaces(0, 75, 0, 3000, rec).length === 2, 'a layer wholly in front of the back is in two parts');
  ok(JSON.stringify(outsideRecesses(40, 0, 3000, rec)) === '[[0,1200],[1500,3000]]' && JSON.stringify(outsideRecesses(-40, 0, 3000, rec)) === '[[0,3000]]', 'a layer face stops at the niche only on the niche side');
  ok(near(sum(recessedFaces(-75, 75, 0, 3000, [{ lo: 0, hi: 300, side: -1, back: 15 }])), 150 * 3000 - 90 * 300), 'a niche down to the floor, other side');

  console.log('== A section of a layered wall');
  const ed = await fresh();
  const L1 = OPS.snapshotModel(ed).levels[0];
  ed.modelChange(OPS.drawWalls({ storey: L1.guid, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }));
  const wall = OPS.snapshotModel(ed).walls[0];
  const section = (x, detail = 'fine') => {
    const w = writer(ed), m = sectionModel(w, L1.id);
    return wallSectionGraphics({ cuts: [], bounds: null, warnings: [] }, m.walls, m.openings, readMaterials(w), { dir: [1, 0], cut: { o: [x, 0] }, detail, niches: m.niches }).cuts[0];
  };
  const plain = section(1300);
  ok(plain.layers?.length >= 2, 'the wall draws in layers (' + plain.layers?.length + ')');
  for (const face of ['left', 'right']) {
    ed.modelChange(OPS.placeNiche({ wall: wall.guid, offset: 1000, width: 600, height: 300, sill: 1200, depth: 90, face }));
    const cut = section(1300), s = face === 'left' ? -1 : 1;   // looking along +x, the wall's left face is at the view's −x
    ok(cut.loops.length === 1 && near(sum(cut.loops), 150 * 3000 - 90 * 300), face + ': the cut outline loses 90 x 300');
    const inNiche = (p) => p[0] * s > -15 + 0.01 && p[1] > 1200.01 && p[1] < 1499.99;
    const pts = [];
    for (const l of cut.layers) for (const poly of l.polys) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; pts.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); }
    for (const l of cut.layers) for (let i = 0; i < l.hatch.length; i += 4) pts.push([(l.hatch[i] + l.hatch[i + 2]) / 2, (l.hatch[i + 1] + l.hatch[i + 3]) / 2]);
    for (const b of cut.boundaries) for (const [a, c] of b.paths) pts.push([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]);
    ok(!pts.some(inNiche), face + ': no layer, hatch line or layer face runs into the recess');
    ok(near(cut.layers.reduce((t, l) => t + sum(l.polys), 0), sum(cut.loops), 1), face + ': the layers fill the outline, no more');
    const face1 = cut.layers.find((l) => (l.from + l.to) / 2 * s > 60), back = cut.layers.find((l) => (l.from + l.to) / 2 * s < -60);
    ok(face1.polys.length === 2 && back.polys.length === 1 && near(sum(back.polys), back.thickness * 3000), face + ': the finish on the niche side stops above and below, the far finish is whole');
    ok(near(sum(section(2500).loops), 150 * 3000) && near(sum(section(1300, 'coarse').loops), 150 * 3000 - 90 * 300), face + ': beside the niche the wall is whole; coarse detail steps in too');
    ed.undo();
  }
  ok(JSON.stringify(section(1300).loops) === JSON.stringify(plain.loops), 'without a niche the outline is as before');

  console.log('== Interior elevations');
  const rm = await fresh();
  const lv = OPS.snapshotModel(rm).levels[0];
  rm.modelChange(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [0, 0], b: [4000, 0] }, { a: [4000, 0], b: [4000, 3000] }, { a: [4000, 3000], b: [0, 3000] }, { a: [0, 3000], b: [0, 0] }], typeKey: MW.typeAt('int-2x4', 150), height: 3000 }));
  const south = OPS.snapshotModel(rm).walls.find((x) => near(x.a[1], 0) && near(x.b[1], 0));
  rm.modelChange(OPS.placeNiche({ wall: south.guid, offset: 1000, width: 600, height: 300, sill: 1200, depth: 90, face: 'left' }));   // the left face of a wall along +x looks +y: into the room
  const snap = OPS.snapshotModel(rm), facts = CV.nicheFacts(snap.niches, snap.walls, wallGeom);
  const notesFor = (poly, dir) => CV.viewNotes({ bounds: { x0: -5000, x1: 5000, y0: 0, y1: 3000 }, frame: { x0: -5000, x1: 5000, y0: 0, y1: 3000 }, dir, d0: -1e9, d1: 1e9, poly }, { kind: 'interior', niches: facts }).filter((n) => n.t === 'niche');
  const inside = [[75, 75], [3925, 75], [3925, 2925], [75, 2925]], behind = [[75, -2000], [3925, -2000], [3925, -75], [75, -75]];
  const got = notesFor(inside, [0, -1]);
  ok(got.length === 1 && near(got[0].x1 - got[0].x0, 600) && near(got[0].y0, 1200) && near(got[0].y1, 1500), 'the wall with the niche shows its outline 600 x 300 at 1200');
  ok(['north', 'east', 'west'].every((s) => !notesFor(inside, CV.LOOK[s]).length), 'the other three walls of the room show none');
  ok(['north', 'east', 'south', 'west'].every((s) => !notesFor(behind, CV.LOOK[s]).length), 'the room on the other side shows none');
  const items = CV.noteItems(got, (p) => [p[0] / 50, p[1] / 50], 1 / 50);
  ok(items.length === 2 && items.every((i) => i.t === 'line' && i.pts.length === 5) && near(items[1].pts[0][0] - items[0].pts[0][0], 0.8, 1e-9), 'drawn as the outline and a thin line 0.8 mm inside it');

  console.log('== A box recess from another program');
  const py = path.join(ROOT, 'tools/detailcraft-test/venv/bin/python');
  if (!fs.existsSync(py)) { console.log('  --   no venv with ifcopenshell: skipped'); return; }
  const { execFileSync } = await import('node:child_process');
  const os = await import('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-niche-'));
  const inFile = path.join(dir, 'wall.ifc'), outFile = path.join(dir, 'foreign.ifc');
  try {
    fs.writeFileSync(inFile, ed.save());
    execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/niche_foreign.py'), inFile, outFile]);
    const fe = await open(fs.readFileSync(outFile));
    const list = () => MO.readNiches(writer(fe)).sort((a, b) => a.offset - b.offset);
    let l = list();
    ok(l.length === 2 && l.every((n) => n.foreign), 'two box recesses are read as niches; the three-cornered and the turned one are left (' + l.length + ')');
    const is = (n, o, w, h, s, d, face) => n && near(n.offset, o) && near(n.width, w) && near(n.height, h) && near(n.sill, s) && near(n.depth, d) && n.face === face;
    const say = (n) => n && [n.offset, n.width, n.height, n.sill, n.depth, n.face].map((v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v).join(', ');
    ok(is(l[0], 700, 500, 250, 900, 70, 'left'), 'pushed into the face: ' + say(l[0]));
    ok(is(l[1], 2500, 400, 600, 300, 50, 'right'), 'pushed upward, placed on its own: ' + say(l[1]));
    const count = () => (new TextDecoder().decode(fe.save()).match(/IFCOPENINGELEMENT\(/g) || []).length;
    fe.modelChange(OPS.changeNiche(l[1].guid, { offset: 2600 }));
    l = list();
    ok(l.length === 2 && is(l[1], 2600, 400, 600, 300, 50, 'right') && !l[1].foreign && is(l[0], 700, 500, 250, 900, 70, 'left'), 'moved: it becomes ours with the same sizes, the other is untouched (' + say(l[1]) + ')');
    fe.modelChange(OPS.removeOpenings([l[0].guid]));
    ok(list().length === 1 && count() === 3, 'deleted: one gone, the shapes left as they were stay in the file');
    fs.writeFileSync(inFile, fe.save());
    const val = path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py');
    let out = ''; try { out = execFileSync(py, ['-I', val, inFile], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || ''); }
    const res = out.trim().split('\n').filter(Boolean).map((x) => JSON.parse(x))[0];
    ok(res && res.errors === 0, 'after the move and the delete IfcOpenShell finds no schema errors (' + (res?.errors ?? '?') + ')');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

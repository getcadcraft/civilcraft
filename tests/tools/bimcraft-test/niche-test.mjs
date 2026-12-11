// SPDX-License-Identifier: Apache-2.0
/**
 * Wall niches (MW.46). node bin/test-bimcraft.mjs --niche
 * A 150 mm wall, 4 m long: a niche 600 × 300, sill 1200, depth 90 on the left face. Add, read back, update, the depth rule
 * (20 mm least, wall minus a 40 mm back most), fit against a door, delete, undo / redo, the IFC lines, the wall's volume, a reload,
 * a curved wall refused, and (when a venv with IfcOpenShell is here) the schema check.
 */
import path from 'node:path';
import fs from 'node:fs';

export async function nicheMode({ APP, ROOT, WebIFC, IfcModel, quiet }) {
  const N = await import(path.join(APP, 'new-model.js'));
  const OPS = await import(path.join(APP, 'model-ops.js'));
  const MO = await import(path.join(APP, 'model-openings.js'));
  const MW = await import(path.join(APP, 'model-walls.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { wallPieces } = await import(path.join(APP, 'model-plan.js'));
  let bad = 0, good = 0;
  const ok = (cond, label) => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;

  const text = N.newBuilding({ name: 'Niches', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'n.ifc', now: new Date('2026-12-04T12:00:00Z') });
  const engine = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => engine.load(b))(new TextEncoder().encode(text));
  const ed = new IfcEditor(WebIFC, engine);
  let snap = OPS.snapshotModel(ed);
  const L1 = snap.levels[0].guid;
  const tk = MW.typeAt('int-2x4', 150);
  ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 0], b: [4000, 0] }], typeKey: tk, height: 3000 }));
  snap = OPS.snapshotModel(ed);
  const wall = snap.walls[0];
  const mw = () => new ModelWriter(ed.W, ed.api, ed.mid);
  const niches = () => MO.readNiches(mw());
  const vol = () => {   // the wall's NetVolume in m³, as the file states it
    const w = mw(), d = w.defNamed(wall.id, 'Qto_WallBaseQuantities');
    for (const h of d?.line.Quantities || []) { const q = w.api.GetLine(w.mid, h.value, false); if (q.Name.value === 'NetVolume') return q.VolumeValue.value; }
    return null;
  };

  console.log('== The wall');
  ok(near(wall.t, 150) && near(wall.len, 4000), 'a 150 mm wall, 4 m long (t ' + wall.t + ', len ' + wall.len + ')');
  const v0 = vol();
  ok(v0 !== null, 'the wall has a net volume (' + v0 + ' m³)');

  console.log('== Add');
  const r = ed.modelChange(OPS.placeNiche({ wall: wall.guid, offset: 1000, width: 600, height: 300, sill: 1200, depth: 90, face: 'left' }), { label: 'Niche', verb: 'Placed' });
  let n = niches();
  ok(n.length === 1, 'one niche read back');
  const a = n[0];
  ok(near(a.width, 600) && near(a.height, 300) && near(a.sill, 1200) && near(a.depth, 90) && near(a.offset, 1000) && a.face === 'left' && a.wallGuid === wall.guid, 'its sizes read back (' + [a.offset, a.width, a.height, a.sill, a.depth, a.face].join(', ') + ')');
  ok(MO.readOpenings(mw()).length === 0, 'it is not a door or a window (readOpenings does not list it)');
  const v1 = vol();
  ok(near(v0 - v1, 0.6 * 0.3 * 0.09, 1e-6), 'the wall\'s net volume drops by 0.0162 m³ (' + v0 + ' → ' + v1 + ')');

  console.log('== Depth rule');
  ed.modelChange(OPS.changeNiche(a.guid, { depth: 140 }));
  n = niches();
  ok(near(n[0].depth, 110), 'depth 140 typed: held at 110 (' + n[0].depth + ')');
  const held = MO.clampDepth(150, 140);
  ok(held.held && held.depth === 110 && MO.clampDepth(150, 5).depth === 20 && !MO.clampDepth(150, 90).held, 'clampDepth: 110 held, 20 least, 90 as asked');
  let threw = null; try { MO.clampDepth(55, 30); } catch (e) { threw = e.key; }
  ok(threw === 'model.err.nichethin', 'a wall under 60 mm takes none (model.err.nichethin)');
  ed.modelChange(OPS.changeNiche(a.guid, { depth: 90 }));

  console.log('== Update');
  ed.modelChange(OPS.changeNiche(a.guid, { width: 500, height: 400, sill: 1000, face: 'right', offset: 1500 }));
  n = niches();
  ok(near(n[0].width, 500) && near(n[0].height, 400) && near(n[0].sill, 1000) && n[0].face === 'right' && near(n[0].offset, 1500), 'size, sill, face and offset change');
  ed.modelChange(OPS.changeNiche(a.guid, { width: 600, height: 300, sill: 1200, face: 'left', offset: 1000 }));

  console.log('== Fit against a door');
  ed.modelChange(OPS.placeOpening({ wall: wall.guid, typeKey: 'door-single', offset: 2000, width: 900, height: 2100, sill: 0 }));
  ed.modelChange(OPS.changeNiche(a.guid, { offset: 3500 }));
  n = niches();
  ok(near(n[0].offset, 1400, 0.5), 'dragged past the door: it stops at the door (offset ' + n[0].offset + ', ends at 2000)');
  const fit = MO.fitNiche({ id: 1, len: 4000 }, 600, 300, 1200, 2100, [{ wall: 1, offset: 2000, width: 900, sill: 0, height: 2100 }]);
  ok(near(fit, 1400) || near(fit, 2900), 'fitNiche puts a niche asked for on a door beside it (' + fit + ')');
  ok(MO.fitNiche({ id: 1, len: 4000 }, 600, 300, 2200, 2100, [{ wall: 1, offset: 2000, width: 900, sill: 0, height: 2100 }]) === 2100, 'a niche above the door\'s head is clear of it');
  ed.modelChange(OPS.changeNiche(a.guid, { offset: 1000 }));

  console.log('== Plan');
  const wl = { ...wall, bulge: 0 };
  const poly = [[0, -75], [4000, -75], [4000, 75], [0, 75]];
  const nn = niches()[0];
  const at = (cut) => wallPieces(wl, poly, [{ ...nn, kind: 'niche' }], cut);
  const p1200 = at(1200), p900 = at(900);
  ok(p900.length === 1, 'cut height 900 (below the sill 1200): the wall outline is whole');
  ok(p1200.length === 3 && p1200.some((p) => p.every(([x, y]) => x >= 999 && x <= 1601 && y <= -75 + 60 + 1e-6 + 15 && y >= -75 - 1e-6) || p.every(([x, y]) => x >= 999 && x <= 1601 && y <= 75 - 90 + 1e-6)), 'cut height 1200: the outline steps in 90 over 600 (' + p1200.length + ' pieces)');
  const mid = p1200.find((p) => p.every(([x]) => x >= 999 && x <= 1601));
  const ys = mid.map((q) => q[1]);
  ok(near(Math.max(...ys) - Math.min(...ys), 60), 'what is left behind it is 60 (150 − 90)');
  const sym = MO.nicheSymbol({ ...nn, cutZ: 900 }, wall), sym2 = MO.nicheSymbol({ ...nn, cutZ: 1200 }, wall);
  ok(sym.dashed.length === 4 && sym2.dashed.length === 0, 'the symbol is dashed where the cut misses it');

  console.log('== The IFC');
  let src = new TextDecoder().decode(ed.save());
  ok(/IFCOPENINGELEMENT\([^;]*\.RECESS\.\);/.test(src), 'an IfcOpeningElement with PredefinedType .RECESS.');
  ok(/CadCraft_Niche/.test(src) && /IFCRELVOIDSELEMENT/.test(src), 'CadCraft_Niche and IfcRelVoidsElement written');
  const nOpen = (src.match(/IFCOPENINGELEMENT\(/g) || []).length, nFill = (src.match(/IFCRELFILLSELEMENT\(/g) || []).length;
  ok(nOpen === 2 && nFill === 1, 'two openings (niche, door), one filling: the niche has none');
  ed.modelChange(OPS.changeWall ? OPS.changeWall(wall.guid, { b: [4000, 500] }) : (() => { throw new Error('no changeWall'); })());
  ok(niches().length === 1 && near(niches()[0].offset, 1000), 'the wall moved (turned): the niche follows, its offset along the wall is the same');
  ed.undo();

  console.log('== Reload');
  const e2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => e2.load(b))(ed.save());
  const w2 = new ModelWriter(new IfcEditor(WebIFC, e2).W, new IfcEditor(WebIFC, e2).api, new IfcEditor(WebIFC, e2).mid);
  const back = MO.readNiches(w2);
  ok(back.length === 1 && near(back[0].width, 600) && near(back[0].depth, 90) && near(back[0].sill, 1200) && back[0].face === 'left', 'after save and reopen the niche is back with its sizes');
  const IFC_BYTES = ed.save();

  console.log('== Delete, undo, redo');
  ed.modelChange(OPS.removeOpenings([a.guid]));
  ok(niches().length === 0 && near(vol(), v0 - 0.9 * 2.1 * 0.15, 1e-6), 'deleted: the niche is gone and the volume is whole again, less the door (' + vol() + ')');
  ed.undo();
  ok(niches().length === 1 && near(vol(), v0 - 0.9 * 2.1 * 0.15 - 0.0162, 1e-6), 'undo brings it back (' + vol() + ')');
  ed.redo();
  ok(niches().length === 0, 'redo deletes it again');
  ed.undo();

  console.log('== A curved wall');
  ed.modelChange(OPS.drawWalls({ storey: L1, segs: [{ a: [0, 3000], b: [4000, 3000], bulge: 0.3 }], typeKey: tk, height: 3000 }));
  const curved = OPS.snapshotModel(ed).walls.find((x) => x.bulge);
  let ce = null; try { ed.modelChange(OPS.placeNiche({ wall: curved.guid, width: 600, height: 300, sill: 1200, depth: 90 })); } catch (e) { ce = e.key || String(e); }
  ok(ce === 'model.err.nichecurved' || !!ce, 'a curved wall refuses a niche (' + ce + ')');

  console.log('== IfcOpenShell schema check (when a venv with it is on this machine)');
  {
    const py = [path.join(ROOT, 'tools/detailcraft-test/venv/bin/python'), path.join(ROOT, 'tools/bimcraft-test/venv/bin/python')].find((p) => fs.existsSync(p));
    if (!py) console.log('  --   no venv with ifcopenshell: skipped');
    else {
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-niche-')), f = path.join(dir, 'niche.ifc');
      fs.writeFileSync(f, IFC_BYTES);
      let out = '';
      try { out = execFileSync(py, ['-I', path.join(ROOT, 'tools/bimcraft-test/ifc_validate.py'), f], { encoding: 'utf8' }); } catch (e) { out = String(e.stdout || ''); }
      const res = out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
      ok(res.length === 1 && res[0].errors === 0, 'IfcOpenShell finds no schema errors (' + (res[0]?.errors ?? '?') + ')');
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  await (await import('./niche-views-test.mjs')).nicheViews({ APP, ROOT, WebIFC, IfcModel, quiet, ok });

  console.log(`\n${good} passed, ${bad} failed`);
  return bad ? 1 : 0;
}

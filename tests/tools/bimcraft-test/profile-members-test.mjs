/* SPDX-License-Identifier: Apache-2.0 */
/** profile-members-test.mjs: MW.624 (BimCraft): a profile you draw as the section of a beam and a column: quantities, the profile edited and the members follow, a profile in use
 *  cannot go, the IFC out (arbitrary closed profile, with voids) and back.   node bin/test-bimcraft.mjs --profilemembers */
import path from 'node:path';

export async function profileMembersMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0;
  const ok = (c, m, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); };
  const near = (a, b, e = 0.5) => Math.abs(a - b) <= e;
  const imp = (f) => import(path.join(APP, f));
  const { ModelWriter } = await imp('model-write.js'), { IfcEditor } = await imp('ifc-edit.js'), OPS = await imp('model-ops.js'), N = await imp('new-model.js');
  const SM = await imp('sweeps-model.js'), BM = await imp('model-beams.js'), CM = await imp('model-columns.js');
  async function open(src) {
    const eng = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => eng.load(b))(typeof src === 'string' ? new TextEncoder().encode(src) : src);
    const ed = new IfcEditor(WebIFC, eng);
    return { ed, w: () => new ModelWriter(WebIFC, ed.api, ed.mid) };
  }
  const B = await open(N.newBuilding({ name: 'PM', levels: N.stackLevels(2, 3000, (i) => 'Level ' + (i + 1)), fileName: 'pm.ifc', now: new Date('2026-12-12T12:00:00Z') }));
  const { ed } = B, L1 = OPS.snapshotModel(ed).levels[0];
  const T = (flange = 200, web = 50) => ({ id: 'tee', name: 'Tee', insert: [0, 0], face: 'left', loops: [[{ x: -flange / 2, y: 0 }, { x: flange / 2, y: 0 }, { x: flange / 2, y: 50 }, { x: web / 2, y: 50 }, { x: web / 2, y: 300 }, { x: -web / 2, y: 300 }, { x: -web / 2, y: 50 }, { x: -flange / 2, y: 50 }]] });
  const tube = { id: 'tube', name: 'Tube', insert: [0, 0], face: 'left', loops: [[{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }], [{ x: 40, y: 40 }, { x: 40, y: 160 }, { x: 160, y: 160 }, { x: 160, y: 40 }]] };
  ed.modelChange(SM.saveProfilesOp([T(), tube]));
  ok(SM.readProfiles(B.w()).length === 2, 'two profiles drawn and kept in the project');

  console.log('== a beam and a column with the drawn Tee');
  ed.modelChange(BM.placeBeams({ storey: L1.guid, segs: [{ a: [0, 0], b: [5000, 0] }], shape: 'profile', profileId: 'tee', material: 'concrete' }));
  ed.modelChange(CM.placeColumns({ storey: L1.guid, points: [[1000, 2000]], shape: 'profile', profileId: 'tee', material: 'concrete' }));
  const beam = () => BM.readBeams(B.w())[0], col = () => CM.readColumns(B.w())[0];
  ok(beam().shape === 'profile' && beam().profileId === 'tee' && near(beam().width, 200) && near(beam().depth, 300), 'the beam reads shape profile, the profile and its 200 x 300 box', beam());
  ok(col().shape === 'profile' && col().profileId === 'tee' && near(col().width, 200) && near(col().depth, 300), 'the column reads the same');
  const qto = (id, set, name) => B.w().readQto?.(id, set)?.[name];
  const area0 = 200 * 50 + 50 * 250;
  const ps = (id, set) => B.w().readPset(id, set);
  ok(ps(beam().id, 'CadCraft_Beam').ProfileId === 'tee' && ps(beam().id, 'CadCraft_Beam').Shape === 'profile', 'the beam keeps the profile id in its set');
  const text0 = Buffer.from(ed.save()).toString('latin1');
  ok(/IFCARBITRARYCLOSEDPROFILEDEF\(\.AREA\.,'Concrete Tee'/.test(text0), 'IFC: the section is an IfcArbitraryClosedProfileDef named for the profile');
  ok(/IFCARBITRARYCLOSEDPROFILEDEF/.test(text0) && /IFCBEAMTYPE\([^)]*'Concrete Tee'/.test(text0), 'IFC: the beam type carries the profile name');
  const areas = [...text0.matchAll(/IFCQUANTITYAREA\('CrossSectionArea',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(areas.some((a) => near(a, area0 / 1e6, 1e-6) || near(a, area0, 1)), 'schedules keep the section area (the Tee: 22500 mm2): ' + areas.join(', '));
  void qto;

  console.log('== the profile is edited: every user follows');
  ed.modelChange(SM.saveProfilesOp([T(300, 80), tube]));
  ok(near(beam().width, 300) && near(col().width, 300), 'both members are 300 wide now', [beam().width, col().width]);
  ok(near(Number(ps(beam().id, 'CadCraft_Beam').Width) * B.w().unitMm, 300), 'the saved width follows too');
  ed.undo();
  ok(near(beam().width, 200) && near(col().width, 200), 'one Undo takes the profile and both members back');

  console.log('== a profile in use cannot go');
  let said = null;
  try { ed.modelChange(SM.saveProfilesOp([tube])); } catch (e) { said = e.key || e.message; }
  ok(said === 'sweep.err.usedby', 'taking away a profile that members use is refused', said);
  ok(SM.memberUsers(B.w()).map((m) => m.kind).sort().join() === 'beam,column', 'the users are listed: a beam and a column');

  console.log('== a profile with a hole as a column');
  ed.modelChange(CM.placeColumns({ storey: L1.guid, points: [[4000, 2000]], shape: 'profile', profileId: 'tube', material: 'concrete' }));
  const tubeCol = CM.readColumns(B.w()).find((c) => c.profileId === 'tube');
  ok(tubeCol && near(tubeCol.width, 200) && near(tubeCol.depth, 200), 'the tube column is 200 x 200');
  const text1 = Buffer.from(ed.save()).toString('latin1');
  ok(/IFCARBITRARYPROFILEDEFWITHVOIDS\(\.AREA\.,'Concrete Tube'/.test(text1), 'IFC: a profile with a hole goes out with its void');
  const areas1 = [...text1.matchAll(/IFCQUANTITYAREA\('CrossSectionArea',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(areas1.some((a) => near(a, 40000 - 14400, 1) || near(a, (40000 - 14400) / 1e6, 1e-6)), 'the tube column\'s area is the outline less the hole (25600 mm2): ' + areas1.join(', '));

  console.log('== saved and opened again');
  const R = await open(ed.save());
  const rb = BM.readBeams(R.w())[0], rc = CM.readColumns(R.w());
  ok(rb.shape === 'profile' && rb.profileId === 'tee' && rc.length === 2 && rc.every((c) => c.shape === 'profile'), 'the members read back with their profiles');
  ok(SM.readProfiles(R.w()).length === 2, 'the profiles are in the file');
  // another program's profile (no ProfileKey in the set): the first sync writes it once, then it is quiet
  const n1 = BM.syncBeams(R.w()) + CM.syncColumns(R.w(), null);
  const n2 = BM.syncBeams(R.w()) + CM.syncColumns(R.w(), null);
  ok(n2 === 0, 'following the profile is quiet when nothing changed (' + n1 + ' then ' + n2 + ')');
  // a missing profile is refused with the reason
  let why = null;
  try { ed.modelChange(BM.placeBeams({ storey: L1.guid, segs: [{ a: [0, 1000], b: [3000, 1000] }], shape: 'profile', profileId: 'nope' })); } catch (e) { why = e.key; }
  ok(why === 'struct.err.profile', 'a profile that is not in the project is refused: struct.err.profile', why);
  console.log('== a railing rail with a drawn profile (MW.624 lane 2)');
  const RL = await imp('res-railing.js'), I18 = await imp('i18n.js');
  const tubeRound = { id: 'round', name: 'Round rail', insert: [0, 0], face: 'left', loops: [Array.from({ length: 16 }, (_, i) => ({ x: 25 * Math.cos(i * Math.PI / 8), y: 25 * Math.sin(i * Math.PI / 8) }))] };
  ed.modelChange(SM.saveProfilesOp([T(), tube, tubeRound]));
  ed.modelChange(RL.placeRailing({ level: L1.guid, points: [[0, 6000], [4000, 6000]], profileId: 'round' }));
  const rail = () => RL.readRailings(B.w())[0];
  ok(rail().profileId === 'round', 'the railing reads the profile it was given', rail().profileId);
  const textR = Buffer.from(ed.save()).toString('latin1');
  ok(/IFCARBITRARYCLOSEDPROFILEDEF\(\.AREA\.,'Steel Round rail'/.test(textR), 'IFC: the rail is an extrusion of the drawn profile');
  const k0 = String(B.w().readPset(rail().id, 'CadCraft_Railing').ProfileKey || '');
  ok(k0.length > 10, 'the rail keeps the profile key to follow edits', k0);
  const big = { ...tubeRound, loops: [tubeRound.loops[0].map((q) => ({ x: q.x * 2, y: q.y * 2 }))] };
  ed.modelChange(SM.saveProfilesOp([T(), tube, big]));
  const k1 = String(B.w().readPset(rail().id, 'CadCraft_Railing').ProfileKey || '');
  ok(k1 !== k0, 'the profile is edited: the rail is made again from it');
  ed.undo();
  ok(String(B.w().readPset(rail().id, 'CadCraft_Railing').ProfileKey || '') === k0, 'one Undo takes the profile and the rail back');
  let rs = null;
  try { ed.modelChange(SM.saveProfilesOp([T(), tube])); } catch (e) { rs = e; }
  ok(rs?.key === 'sweep.err.usedby' && /Guard/.test(rs?.fill?.names || ''), 'deleting a profile a railing uses is refused, naming it', rs?.fill);
  ok(/Guard/.test(I18.t(rs?.key, rs?.fill)) && !/\{names\}/.test(I18.t(rs?.key, rs?.fill)), 'the refusal text carries the names: ' + I18.t(rs?.key, rs?.fill));
  ed.modelChange(RL.changeRailing(rail().guid, { profileId: '' }));
  ok(rail().profileId === '', 'the rail goes back to the plain square');
  ed.modelChange(RL.changeRailing(rail().guid, { profileId: 'round' }));
  const R2 = await open(ed.save());
  ok(RL.readRailings(R2.w())[0].profileId === 'round', 'saved and opened again, the rail keeps its profile');

  console.log('== swept trims and drawn-profile members cut in a section (MW.624 lane 2)');
  const TS = await imp('trim-section.js'), RV = await imp('res-views.js'), SW = await imp('sweeps.js'), PR = await imp('profiles.js');
  const skirting = PR.startingProfiles().find((p) => p.id === 'start-skirting');
  const mesh = SW.sweepMesh(skirting, [{ pts: [[0, 2000, 0], [5000, 2000, 0]], closed: false }], {});
  const tris = mesh.tris.flatMap((t3) => t3.flatMap((i) => mesh.points[i]));
  const sec = RV.projectView([{ key: 500, cls: 'IfcCovering', tris }], { dir: [1, 0], cut: { o: [2500, 0] }, far: 3000, walls: [], openings: [], scale: 50, trims: [{ key: 500, guid: 'g', kind: 'trim', material: 'Oak' }] });
  const row = sec.cuts.find((c) => c.key === 500);
  ok(row && row.loops.length === 1, 'the trim is cut by the section line: one shape', row?.loops?.length);
  const xs = row.loops[0].map((q) => q[0]), ys = row.loops[0].map((q) => q[1]);
  ok(near(Math.max(...xs) - Math.min(...xs), 15, 0.5) && near(Math.max(...ys) - Math.min(...ys), 100, 0.5), 'the cut is the profile\'s true shape (15 x 100)', [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]);
  ok(row.layers?.[0]?.hatch?.length >= 8, 'it is hatched', row.layers?.[0]?.hatch?.length);
  const plain = RV.projectView([{ key: 500, cls: 'IfcCovering', tris }], { dir: [1, 0], cut: { o: [2500, 0] }, far: 3000, walls: [], openings: [], scale: 50 });
  ok(!plain.cuts.find((c) => c.key === 500).layers, 'with no trims given the cut is as before (no hatch)');
  const keys = TS.sectionTrims(B.w(), 1000);
  ok(keys.some((k) => k.kind === 'beam') && keys.some((k) => k.kind === 'column') && keys.every((k) => k.key >= 1000), 'the model\'s drawn-profile beams and columns are listed for the cut', keys.map((k) => k.kind));
  ok(TS.trimHatch('Oak').pattern === 'diagonal' && TS.trimHatch('Gypsum plaster').pattern === 'cross' && TS.trimHatch('Concrete', 'beam').pattern === 'concrete', 'the hatch follows the material word');

  console.log('== Show trims per plan view');
  ok(SM.trimsShown(B.w(), 'plan:ABCDEFGHIJKLMNOPQRSTUV') === true, 'on by default');
  ed.modelChange(SM.setTrimsShown('plan:ABCDEFGHIJKLMNOPQRSTUV', false));
  ok(SM.trimsShown(B.w(), 'plan:ABCDEFGHIJKLMNOPQRSTUV') === false && SM.trimsShown(B.w(), 'plan:other') === true, 'off for that view only');
  ed.undo();
  ok(SM.trimsShown(B.w(), 'plan:ABCDEFGHIJKLMNOPQRSTUV') === true, 'one Undo brings it back');
  ed.modelChange(SM.setTrimsShown('plan:ABCDEFGHIJKLMNOPQRSTUV', false));
  const R3 = await open(ed.save());
  ok(SM.trimsShown(R3.w(), 'plan:ABCDEFGHIJKLMNOPQRSTUV') === false, 'kept in the file');
  console.log('== MW.1081: a precast double tee as the section of a 12 m beam');
  const PC = await imp('precast-shapes.js'), PRF = await imp('profiles.js');
  const dt = { ...PC.precastProfile('doubletee', { width: 2400, depth: 600, flange: 50, stemfoot: 120, stemtop: 200, spacing: 1200 }, 'Double tee 2400 x 600'), id: 'dt1' };
  ed.modelChange(SM.saveProfilesOp([...SM.readProfiles(B.w()), dt]));
  ok(SM.readProfiles(B.w()).some((q) => q.id === 'dt1' && q.face === 'top'), 'the precast profile is kept in the project like any other');
  ed.modelChange(BM.placeBeams({ storey: L1.guid, segs: [{ a: [0, 6000], b: [12000, 6000] }], shape: 'profile', profileId: 'dt1', material: 'concrete' }));
  const dtBeam = BM.readBeams(B.w()).find((x) => x.profileId === 'dt1');
  ok(dtBeam && near(dtBeam.width, 2400) && near(dtBeam.depth, 600), 'the beam is 2400 x 600 (box centered, flange top at the top of the box)', dtBeam && [dtBeam.width, dtBeam.depth]);
  const handArea = 2400 * 50 + 2 * ((120 + 200) / 2) * 550;   // 296000 mm2
  const text2 = Buffer.from(ed.save()).toString('latin1');
  const areas2 = [...text2.matchAll(/IFCQUANTITYAREA\('CrossSectionArea',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(areas2.some((a) => near(a, handArea / 1e6, 1e-6) || near(a, handArea, 1)), 'CrossSectionArea 296000 mm2 (0.296 m2) in the file: ' + areas2.join(', '));
  const vols = [...text2.matchAll(/IFCQUANTITYVOLUME\('NetVolume',\$,\$,([0-9.E+-]+)/g)].map((m) => Number(m[1]));
  ok(vols.some((v) => near(v, 0.296 * 12, 1e-4) || near(v, 296000 * 12000, 1e3)), 'NetVolume = area x 12 m = 3.552 m3: ' + vols.join(', '));
  ok(PRF.validateProfile(dt).ok, 'validateProfile ok on it');
  const hcp = PC.precastProfile('hollowcore', PC.precastStart('hollowcore'), 'Plank');
  const hmesh = SW.sweepMesh(PRF.cleanProfile({ ...hcp, id: 'hc' }), [{ pts: [[0, 2000, 0], [6000, 2000, 0]], closed: false }], {});
  const htris = hmesh.tris.flatMap((t3) => t3.flatMap((i) => hmesh.points[i]));
  const hsec = RV.projectView([{ key: 600, cls: 'IfcBeam', tris: htris }], { dir: [1, 0], cut: { o: [3000, 0] }, far: 3000, walls: [], openings: [], scale: 50, trims: [{ key: 600, guid: 'g', kind: 'beam', material: 'Concrete' }] });
  const hrow = hsec.cuts.find((c) => c.key === 600);
  ok(hrow && hrow.loops.length === 7, 'a section line through the hollow-core plank cuts one outline and six open cores (7 loops)', hrow?.loops?.length);
  const hh = hrow?.layers?.[0]?.hatch || [];
  let inCore = 0; for (let i = 0; i + 3 < hh.length; i += 4) { for (const l of hrow.loops.slice(1)) { const q = [(hh[i] + hh[i + 2]) / 2, (hh[i + 1] + hh[i + 3]) / 2]; if (PRF.inRing(q, l)) inCore++; } }
  ok(hh.length > 8 && inCore === 0, 'the hatch of the cut leaves the six cores open', [hh.length, inCore]);
  ed.undo(); ed.undo();
  ok(!SM.readProfiles(B.w()).some((q) => q.id === 'dt1'), 'two Undos take the beam and the profile away');
  console.log(bad ? 'FAILED ' + bad : 'all ok');
  return bad ? 1 : 0;
}

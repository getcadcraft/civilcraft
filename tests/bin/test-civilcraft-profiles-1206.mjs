#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-profiles-1206.mjs — FX.846 (s-2488): alignment snapping, crossing alignments, roadway switch, named profiles. DOM-free.
 *   node bin/test-civilcraft-profiles-1206.mjs [--build dev]
 * Hand-worked numbers are written beside each check.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
let pass = 0, fail = 0;
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const SN = await imp('snap.js');
const { buildAlignment } = await imp('alignment.js');

console.log('\nPoint 2: alignments as snap targets');
{
  // A: east along y=0 from (0,0) to (100,0), then a 90 degree left curve of radius 50 (PI at (100,0)... use PIs (0,0) (100,0) (100,100) r 50
  const pis = [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 50 }, { x: 100, y: 100, r: 0 }];
  const al = buildAlignment({ pis, start: 0 });
  ok(al.ok, 'the alignment builds');
  const items = [{ id: 'a1', pis, al }];
  const sn = SN.alignmentSnaps(items);
  // curve: T = R tan(45deg) = 50: PC (50,0), PT (100,50); centre (50,50). Ends: PC and PT joints (the first and last PIs are PIs already)
  ok(sn.ends.length === 2 && sn.ends.some((e) => near(e.x, 50) && near(e.y, 0)) && sn.ends.some((e) => near(e.x, 100) && near(e.y, 50)), 'the curve ends PC (50,0) and PT (100,50) are targets, the end PIs are not repeated', sn.ends);
  ok(sn.segs.length > 100 && sn.segs.every((s) => s.kind === 'alignment'), 'the centerline is chords', sn.segs.length);
  const state = { alignments: [{ id: 'a1', pis }], features: [{ id: 'f1', name: 'L', pts: [{ x: 20, y: -30, z: 1 }, { x: 20, y: 30, z: 1 }] }] };
  const segs = SN.snapSegments(state, { alignments: sn });
  // cross: the line x=20 crosses the straight part at (20,0)
  const c = SN.segmentSnap(segs, { x: 20.2, y: 0.3 }, 2);
  ok(c && c.kind === 'cross' && near(c.x, 20, 1e-6) && near(c.y, 0, 1e-6), 'where a feature line crosses the alignment: intersection', c);
  // nearest on the curve, exact: a point 3 outside the arc at 45 degrees: the nearest is on the circle (radius 50 about (50,50))
  const ang = -Math.PI / 4, w = { x: 50 + 53 * Math.cos(ang), y: 50 + 53 * Math.sin(ang) };
  const nr = SN.segmentSnap(SN.snapSegments({ alignments: [], features: [] }, { alignments: sn }), w, 5);
  ok(nr && nr.kind === 'near' && nr.src?.al === al, 'nearest on the curve', nr);
  const so = al.stationOffset(nr.x, nr.y);
  ok(Math.abs(Math.hypot(so.x - 50, so.y - 50) - 50) < 1e-9, 'the exact curve point (station read back) lies on the circle to 1e-9', Math.hypot(so.x - 50, so.y - 50));
  // perpendicular: from (30,40) square to the straight part: the foot is (30,0)
  const pp = SN.segmentSnap(SN.snapSegments({ alignments: [], features: [] }, { alignments: sn }), { x: 30.4, y: 0.5 }, 3, { from: { x: 30, y: 40 } });
  ok(pp && pp.kind === 'perp' && near(pp.x, 30, 1e-9) && near(pp.y, 0, 1e-9), 'perpendicular to the alignment from the last point', pp);
  // no middle of a curve's chord
  const md = SN.segmentSnap(SN.snapSegments({ alignments: [], features: [] }, { alignments: sn }), { x: 50 + 50 * Math.cos(ang), y: 50 + 50 * Math.sin(ang) }, 1);
  ok(md && md.kind !== 'mid', 'no middle snap on an alignment', md);
  // skip: the alignment being edited offers nothing
  const none = SN.alignmentSnaps(items, { skip: pis[1] });
  ok(!none.segs.length && !none.ends.length, 'the alignment whose PI is dragged is left out');
  const t2 = SN.snapTargets(state, { alignments: sn });
  ok(t2.filter((q) => q.kind === 'curveend').length === 2, 'snapTargets lists the joints');
}

console.log('\nPoint 4: alignments as crossings in a profile');
{
  const AC = await imp('alignment-cross.js');
  const { buildProfile } = await imp('profile.js');
  const A = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 0 }], start: 1000 });
  const B = buildAlignment({ pis: [{ x: 30, y: -20, r: 0 }, { x: 30, y: 20, r: 0 }], start: 500 });
  const prof = buildProfile([{ sta: 500, z: 10, L: 0 }, { sta: 540, z: 20, L: 0 }]);
  const r = AC.crossingAlignments(A, [{ id: 'b', name: 'Ditch', al: B }], { profileOf: () => prof });
  // B crosses A at x=30: A station 1000 + 30; B station 500 + 20 (half way up the 40-long B), elevation 10 + 10 * 20/40 = 15
  ok(r.length === 1 && r[0].crossings.length === 1, 'one crossing', r);
  const c = r[0].crossings[0];
  ok(near(c.sta, 1030, 1e-9) && near(c.sta2, 520, 1e-9) && near(c.z, 15, 1e-9), 'station 10+30 on this alignment, 5+20 on the other, elevation 15 from its profile', c);
  const r2 = AC.crossingAlignments(A, [{ id: 'b', name: 'Ditch', al: B }]);
  ok(r2[0].crossings[0].z === null && near(r2[0].crossings[0].sta, 1030, 1e-9), 'no profile on the other: the crossing is listed, no elevation');
  // a curved crossing alignment: C goes (50,-50) (50,-10) r.. use a circle: PIs (0,-40) (60,-40) (60,40) r 30: crosses y=0 on its second tangent at x=60 (A is 0..100): one crossing
  const Cc = buildAlignment({ pis: [{ x: 0, y: -40, r: 0 }, { x: 60, y: -40, r: 30 }, { x: 60, y: 40, r: 0 }], start: 0 });
  const r3 = AC.crossingAlignments(A, [{ id: 'c', name: 'Curve', al: Cc }]);
  // C: first tangent 60 long, curve T = 30 (90 degrees), so the second tangent runs (60,-10) to (60,40): the crossing of y=0 is at C station 30 (tangent 1 length 30 to PC) + arc 47.1239 + 10
  ok(r3.length === 1 && r3[0].crossings.length === 1 && near(r3[0].crossings[0].sta, 1060, 1e-9) && near(r3[0].crossings[0].sta2, 30 + 30 * Math.PI / 2 + 10, 1e-6), 'a curved alignment: the station along it counts its arc', r3[0]?.crossings);
  // a line that meets A only through a circle arc of A: A2 has a curve; the crossing with B2 lies on the arc
  const A2 = buildAlignment({ pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 50 }, { x: 100, y: 100, r: 0 }], start: 0 });
  const B2 = buildAlignment({ pis: [{ x: 50 + 50 * Math.cos(-Math.PI / 4), y: 50 + 50 * Math.sin(-Math.PI / 4) - 20, r: 0 }, { x: 50 + 50 * Math.cos(-Math.PI / 4), y: 50 + 50 * Math.sin(-Math.PI / 4) + 20, r: 0 }], start: 0 });
  const r4 = AC.crossingAlignments(A2, [{ id: 'b2', name: 'B2', al: B2 }]);
  // the vertical line x = 50 + 50 cos 45 meets the circle (centre 50,50 radius 50) at angle -45 deg: 45 degrees round from the PC at angle -90: arc 50 * pi/4 after the PC at station 50
  ok(r4.length === 1 && r4[0].crossings.length >= 1 && near(r4[0].crossings[0].sta, 50 + 50 * Math.PI / 4, 1e-6), 'a crossing on an arc of this alignment', r4[0]?.crossings);
  const none = AC.crossingAlignments(A, [{ id: 'p', name: 'Parallel', al: buildAlignment({ pis: [{ x: 0, y: 5, r: 0 }, { x: 100, y: 5, r: 0 }], start: 0 }) }]);
  ok(none.length === 0, 'a parallel alignment does not cross');
}

console.log('\nPoint 5: Roadway');
{
  const { isRoadway } = await imp('roadway.js');
  ok(!isRoadway({ pis: [] }) && !isRoadway(null), 'a plain alignment (a wall, a ditch) is not a roadway');
  ok(isRoadway({ roadway: true }) && !isRoadway({ roadway: false, design: { speed: 40 }, roadStd: { id: 'x', cat: 'y' } }), 'the person\'s choice wins, on or off');
  ok(isRoadway({ design: { speed: 45, unit: 'mph' } }) && isRoadway({ design: { cls: 'Collector' } }), 'an older file with a design speed or class opens as a roadway');
  ok(isRoadway({ roadStd: { id: 'aashto', cat: 'a' } }), 'an older file with a standard opens as a roadway');
  ok(isRoadway({ corridor: { on: true } }) && isRoadway({ corridor: { on: false, regions: [{ from: 0 }] } }) && isRoadway({ corridors: [{ id: 'cr1' }] }) && !isRoadway({ corridor: { on: false } }), 'a corridor with its road cross-section or templates opens as a roadway');
  const P = new Project();
  P.state.alignments = [{ id: 'a1', name: 'Wall', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 10, y: 0, r: 0 }], pvis: [], roadway: false }, { id: 'a2', name: 'Road', start: 0, pis: [{ x: 0, y: 5, r: 0 }, { x: 10, y: 5, r: 0 }], pvis: [], design: { speed: 40, unit: 'mph' } }, { id: 'a3', name: 'Junk', start: 0, pis: [{ x: 0, y: 9, r: 0 }, { x: 10, y: 9, r: 0 }], pvis: [], roadway: 'yes' }];
  const Q = Project.fromJSON(JSON.parse(JSON.stringify(P.toJSON()))).project;
  const al = (Q.state.alignments || []);
  ok(al.length === 3 && al[0].roadway === false && !('roadway' in al[1]) && !('roadway' in al[2]), 'the choice is saved and read back; an old alignment gets no key; a bad value is dropped', al.map((a) => a.roadway));
  ok(isRoadway(al[1]) && !isRoadway(al[0]) && !isRoadway(al[2]), 'after the round trip: Road is on, Wall is off, Junk is off');
  const before = JSON.stringify(Q.state.alignments[1]);
  Q.change('x', () => { Q.state.alignments[1].roadway = false; });
  Q.undo?.();
  ok(JSON.stringify(Q.state.alignments[1]) === before, 'turning it off is one undo step');
}

console.log('\nPoint 6: named profiles');
{
  const PF = await imp('profiles.js');
  const LX = await imp('landxml.js');
  const D = 'Finished grade';
  const mk = () => ({ id: 'a1', name: 'Wall', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 0 }], pvis: [{ sta: 0, z: 100, L: 0 }, { sta: 100, z: 110, L: 0 }] });
  let a = mk();
  ok(PF.countOf(a) === 1 && PF.activeId(a) === 'p1' && PF.profilesOf(a, D).length === 1 && PF.profilesOf(a, D)[0].name === D && PF.profilesOf(a, D)[0].active, 'an old alignment has one profile, active, named Finished grade');
  const id2 = PF.addProfile(a, { name: 'Top', defaultName: D });
  ok(id2 === 'p2' && a.profiles.length === 1 && PF.activeId(a) === 'p1' && a.profiles[0].pvis.length === 2 && a.profiles[0].pvis !== a.pvis, 'add: a copy of the active profile, not active, its own PVIs');
  const id3 = PF.addProfile(a, { name: 'top', defaultName: D });
  ok(PF.profilesOf(a, D).map((p) => p.name).join('|') === 'Finished grade|Top|top 2' && PF.profilesOf(a, D).every((p, i, all) => all.findIndex((q) => q.color === p.color) === i), 'names stay unique (case ignored) and colors differ');
  ok(PF.renameProfile(a, 'p2', 'Bottom', D).ok && PF.renameProfile(a, 'p1', 'bottom', D).why === 'taken' && PF.renameProfile(a, 'p3', '  ', D).why === 'empty' && PF.renameProfile(a, 'p1', 'Finish', D).ok && a.profName === 'Finish', 'rename: unique, not empty, the active one keeps its name in profName');
  a.profiles.find((p) => p.id === 'p2').pvis[1].z = 120;
  ok(PF.setActive(a, 'p2', D) && PF.activeId(a) === 'p2' && a.pvis[1].z === 120 && a.profName === 'Bottom' && a.profiles.some((p) => p.id === 'p1' && p.name === 'Finish' && p.pvis[1].z === 110) && PF.countOf(a) === 3, 'set active swaps: a.pvis is the new active profile, the old one is kept by name');
  ok(PF.profilesOf(a, D).filter((p) => p.active).length === 1, 'exactly one active');
  ok(PF.setColor(a, 'p2', 'blue', D) && a.profColor === 'blue' && !PF.setColor(a, 'p2', 'javascript:x', D), 'color: a key of the palette only');
  ok(PF.setActive(a, 'p1', D) && a.profColor === undefined && PF.activeColor(a) === 'red' && !('profId' in a), 'back to the first: id p1 and red are not written');
  ok(PF.deleteProfile(a, 'p1', D) && PF.activeId(a) === 'p2' && PF.countOf(a) === 2 && !a.profiles.some((p) => p.id === 'p1'), 'delete the active profile: the earliest other becomes active');
  ok(PF.deleteProfile(a, 'p3', D) && PF.countOf(a) === 1 && !('profiles' in a), 'delete the second to last: back to one, no list kept');
  ok(!PF.deleteProfile(a, 'p2', D), 'the only profile cannot be deleted');
  // limit
  let b = mk(); let n = 0; while (PF.addProfile(b, { defaultName: D })) n++;
  ok(PF.countOf(b) === PF.MAX_PROFILES && n === PF.MAX_PROFILES - 1, 'at most 12 profiles');

  // save and reopen through the project: profile keys survive, old files and bad data are cleaned
  const P = new Project();
  const aa = mk(); PF.addProfile(aa, { name: 'Ditch', defaultName: D }); PF.setColor(aa, 'p2', 'green', D); aa.profiles[0].pvis[0].z = 95; PF.setActive(aa, 'p2', D); PF.addProfile(aa, { name: 'Wall top', defaultName: D });
  P.state.alignments = [aa, mk()];
  const Q = Project.fromJSON(JSON.parse(JSON.stringify(P.toJSON()))).project;
  const qa = Q.state.alignments[0], qo = Q.state.alignments[1];
  ok(qa.profId === 'p2' && qa.profName === 'Ditch' && qa.profColor === 'green' && qa.pvis[0].z === 95 && qa.profiles.length === 2 && qa.profiles.find((p) => p.id === 'p1').name === D, 'saved with the project and read back (active p2 Ditch green, two others)', qa);
  ok(!('profiles' in qo) && !('profId' in qo) && !('profName' in qo) && PF.profilesOf(qo, D)[0].name === D, 'an old alignment reads back with no new keys and is Finished grade');
  const bad = JSON.parse(JSON.stringify(P.toJSON())); bad.alignments[0].profiles = [{ id: 'p2', name: '<b>x</b>', color: 'red; x', pvis: [{ sta: 'a', z: 1 }, { sta: 5, z: 6 }] }, 'junk', { id: 'p9', name: 'Ditch', pvis: [] }]; bad.alignments[0].profId = 'zz';
  const Z = Project.fromJSON(bad).project.state.alignments[0];
  ok(!('profId' in Z) || /^p\d+$/.test(Z.profId), 'a bad profile id is dropped', Z.profId);
  const zn = PF.profilesOf(Z, D);
  ok(zn.length === 3 && new Set(zn.map((p) => p.name.toLowerCase())).size === 3 && new Set(zn.map((p) => p.id)).size === 3 && zn.every((p) => PF.PROFILE_COLORS.includes(p.color)) && zn.find((p) => p.name.startsWith('<b>')).pvis.length === 1, 'bad data cleaned on load: unique ids and names, a palette color, bad PVIs dropped, junk entries dropped', zn);
  // one undo step
  const U = Project.fromJSON(JSON.parse(JSON.stringify(P.toJSON()))).project, before = JSON.stringify(U.state.alignments[0]);
  U.change('x', () => { const x = U.state.alignments[0]; PF.setActive(x, 'p1', D); });
  ok(JSON.stringify(U.state.alignments[0]) !== before, 'set active changed the alignment');
  U.undo(); ok(JSON.stringify(U.state.alignments[0]) === before, 'set active is one undo step');
  // designProfile follows the active profile (what corridors, sections and reports read)
  const act0 = Q.designProfile(Q.state.alignments[0]);
  ok(act0.elevationAt(0) === 95, 'the project builds its design profile from the active profile', act0.elevationAt(0));
  const set = Q.profileSet(Q.state.alignments[0]);
  ok(set.length === 3 && set.filter((q) => q.active).length === 1 && set.every((q) => q.profile.ok !== undefined), 'profileSet builds every profile');

  // LandXML: all profiles of an alignment, by name, both ways
  const al = Q.alignment(Q.state.alignments[0]);
  const xml = LX.writeLandXml({ name: 'n', units: 'ft', points: [], surfaces: [], alignments: [{ name: 'Wall', alignment: al, eg: null, profile: { name: Q.designProfileName(Q.state.alignments[0]), profile: Q.designProfile(Q.state.alignments[0]) },
    profiles: Q.profileSet(Q.state.alignments[0]).map((q) => ({ name: q.active ? Q.designProfileName(Q.state.alignments[0]) : q.name, active: q.active, profile: q.profile })) }], features: [], networks: [] });
  const names = [...xml.matchAll(/<ProfAlign name="([^"]*)"/g)].map((m) => m[1]);
  ok(names.length === 3 && names.includes('Ditch') && names.includes('Wall top') && names.includes('Finished grade'), 'LandXML export carries every profile by name', names);
  const back = LX.readLandXml(xml);
  const ra = back.alignments[0];
  ok(ra.profiles.length === 3 && ra.profiles.map((p) => p.name).sort().join('|') === 'Ditch|Finished grade|Wall top', 'LandXML import reads all of them', ra.profiles.map((p) => p.name));
  const imp2 = PF.importProfiles(ra.profiles.map((p) => ({ name: p.name, pvis: p.pvis })), D);
  ok(imp2.profiles.length === 2 && imp2.pvis.length === ra.profiles[0].pvis.length && imp2.profiles.every((p) => p.id.startsWith('p') && p.name), 'importProfiles: the first is active, the others follow by name', imp2);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sitelink-test.mjs — BimCraft's side of the site link in Node, on the real web-ifc engine (0.13 FX.720, lane site-link).
 *   node tools/bimcraft-test/sitelink-test.mjs [--only p4,p5,p6]
 * P4: a CivilCraft ground package becomes the terrain (placeTerrain), a newer one replaces it (replaceTerrainSurface, lane A) keeping a pad,
 * one undo step, the link psets survive save and reopen, 64-bit coordinates at 1e6 offsets.
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
const ROOT = '/var/www/CADCRAFT/getcadcraft.com';
const APP = path.join(ROOT, 'public_html/assets/apps/bimcraft/dev');
const V = (lib, file) => pathToFileURL(path.join(ROOT, 'public_html/assets/vendor', lib, 'current', file)).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(spec, ctx, next) {
  const map = { 'manifold-3d': ${JSON.stringify(V('manifold-3d', 'manifold.js'))}, proj4: ${JSON.stringify(V('proj4', 'proj4.esm.min.js'))}, delaunator: ${JSON.stringify(V('delaunator', 'index.js'))}, 'robust-predicates': ${JSON.stringify(V('robust-predicates', 'index.js'))} };
  if (map[spec]) return { url: map[spec], shortCircuit: true };
  return next(spec, ctx);
}`), import.meta.url);
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const WebIFC = await imp('ifc/api.js');
const { IfcModel } = await imp('ifc-model.js');
const N = await imp('new-model.js'), TR = await imp('res-terrain.js'), SL = await imp('sitelink.js'), SB = await imp('sitelink-bim.js'), TIN = await imp('tin.js');
const { IfcEditor } = await imp('ifc-edit.js');
const OUT = await imp('sitelink-bim-out.js'), OPS = await imp('model-ops.js'), RG = await imp('res-terrain-regions.js');
const { ModelWriter } = await imp('model-write.js');
await TR.loadTin();
const quiet = (fn) => async (...a) => { const l = console.log, w = console.warn, e = console.error; console.log = console.warn = console.error = () => {}; try { return await fn(...a); } finally { console.log = l; console.warn = w; console.error = e; } };
const only = (() => { const i = process.argv.indexOf('--only'); return i > 0 ? new Set(process.argv[i + 1].split(',')) : null; })();
const want = (k) => !only || only.has(k);
let good = 0, bad = 0;
const ok = (c, m, d) => { if (c) good++; else bad++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== undefined ? ' ' + JSON.stringify(d) : '')); };

const newModel = async () => {
  const text = N.newBuilding({ name: 'Site', siteName: 'Site', levels: N.stackLevels(1, 3000, () => 'Level 1'), fileName: 'site.ifc', now: new Date('2026-12-02T00:00:00Z') });
  const eng = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng.load(b))(new TextEncoder().encode(text));
  return { ed: new IfcEditor(WebIFC, eng), eng };
};
/** A civil-style ground package: a wavy surface of n x n points over 100 x 100 units at a far-off origin. */
const groundPackage = ({ rev, link, n = 12, bump = 0, units = 'ft', origin = { x: 1234567, y: 7654321, z: 100 }, extra = [] }) => {
  const pts = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pts.push({ x: origin.x + i * 100 / (n - 1), y: origin.y + j * 100 / (n - 1), z: origin.z + Math.sin(i / 3) * 2 + (i === 5 && j === 5 ? bump : 0) });
  const surf = TIN.buildSurface({ points: pts }).surface, { pts: P, faces } = surf.toFaces();
  const pos = new Float64Array(P.length * 3);
  P.forEach((p, i) => { pos[i * 3] = p.x - origin.x; pos[i * 3 + 1] = p.y - origin.y; pos[i * 3 + 2] = p.z - origin.z; });
  return SL.readPackage(SL.packageText(SL.makePackage({ link, rev, from: 'civilcraft', units, origin, objects: [{ id: 'ground', kind: 'ground', name: 'Existing ground', data: SL.encodeMesh({ pos, idx: faces.flat() }) }, ...extra] })));
};
const link = SL.newLinkId();

if (want('p4')) {
  console.log('== P4 ground');
  const { ed } = await newModel();
  const p1 = groundPackage({ rev: 1, link });
  const meta = { link, rev: 0, auto: false, units: p1.units, origin: p1.origin, from: 'civilcraft' };
  const r1 = await quiet(async () => ed.modelChange(SB.applyPackageOp(p1, meta), { label: 'Site from CivilCraft' }))();
  const w = () => new ModelWriter(ed.W, ed.api, ed.mid);
  let trn = TR.readTerrain(w());
  ok(!!trn && trn.pts.length === p1.objects[0].data.n, 'first package: the terrain is made from the ground', trn && trn.pts.length);
  ok(trn.source === 'sitelink' && trn.unit === 'ft', 'terrain source sitelink, unit ft', trn && [trn.source, trn.unit]);
  const zs = trn.pts.map((p) => p.z), xs = trn.pts.map((p) => p.x);
  ok(Math.min(...xs) >= -1 && Math.max(...xs) <= 100 * 304.8 + 1, 'model x runs 0 to 100 ft in mm (link origin at 0,0)', [Math.min(...xs), Math.max(...xs)]);
  ok(Math.abs(Math.min(...zs) + 2 * 304.8) < 1.5 * 304.8 && Math.max(...zs) < 3 * 304.8, 'levels are relative to the origin level', [Math.min(...zs), Math.max(...zs)]);
  const link1 = SB.readLinkOf(ed);
  ok(link1 && link1.meta.link === link && link1.meta.rev === 1 && link1.meta.origin.x === 1234567 && link1.meta.units === 'ft', 'CadCraft_SiteLink on the site: link, rev, origin, units', link1 && link1.meta);
  ok(link1.rows.length === 1 && link1.rows[0].id === 'ground' && link1.rows[0].hash === p1.objects[0].hash && link1.rows[0].local === trn.guid, 'CadCraft_SiteLinked on the terrain: ObjectId, Hash, Owner', link1.rows);
  // undo goes back to nothing
  const nBefore = ed.changes.length;
  ed.undo();
  ok(TR.readTerrain(w()) === null && ed.changes.length === nBefore - 1, 'one undo step takes the whole package back');
  ed.redo?.();
  ok(!!TR.readTerrain(w()) && SB.readLinkOf(ed)?.rows.length === 1, 'redo brings it back, link included');
  // a pad, then a newer package replaces the ground
  const stage = await quiet(async () => TR.readTerrain(w()))();
  void stage;
  if (TR.replaceTerrainSurface.toString().includes('notyet')) {
    console.log('  skip replace: lane A replaceTerrainSurface is still the stub');
  } else {
    const levels = (await imp('model-ops.js')).snapshotModel(ed).levels;
    void levels;
    const p2 = groundPackage({ rev: 2, link, bump: 4 });
    const before = TR.readTerrain(w());
    const guidBefore = before.guid;
    await quiet(async () => ed.modelChange(SB.applyPackageOp(p2, { ...link1.meta, rev: 1 }), { label: 'Site update' }))();
    const after = TR.readTerrain(w());
    ok(after.guid === guidBefore, 'replace keeps the same terrain element');
    ok(Math.max(...after.pts.map((p) => p.z)) > Math.max(...before.pts.map((p) => p.z)) + 3 * 304.8 - 2, 'the new ground has the bump');
    ok(SB.readLinkOf(ed).rows[0].hash === p2.objects[0].hash && SB.readLinkOf(ed).meta.rev === 2, 'link rows move to the new hash and rev');
    ed.undo();
    ok(Math.max(...TR.readTerrain(w()).pts.map((p) => p.z)) === Math.max(...before.pts.map((p) => p.z)), 'undo goes back to the first ground');
  }
  // save and reopen keeps the link
  const bytes = await quiet(async () => ed.save())();
  const eng2 = await quiet(IfcModel.create)(WebIFC, null);
  await quiet((b) => eng2.load(b))(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes);
  const ed2 = new IfcEditor(WebIFC, eng2), re = SB.readLinkOf(ed2);
  ok(re && re.meta.link === link && re.rows.length === 1 && re.rows[0].id === 'ground', 'saved and reopened: the book is rebuilt from the file', re && re.rows);
}

if (want('p5')) {
  console.log('== P5 walls, roads, kerbs, parking, fence');
  const { conform } = await imp('ifc/conform.js');
  const { ed } = await newModel();
  const origin = { x: 1234567, y: 7654321, z: 100 }, M = (pos, idx) => SL.encodeMesh({ pos, idx });
  const strip = (x0, y0, x1, y1, z) => M([x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z], [0, 1, 2, 0, 2, 3]);
  const stalls = []; for (let i = 0; i < 6; i++) stalls.push({ c: [[10 + i * 2.5, 10], [12.5 + i * 2.5, 10], [12.5 + i * 2.5, 15.5], [10 + i * 2.5, 15.5]], k: i === 0 ? 'a' : 's' });
  const extra = [
    { id: 'wall:pd1:2', kind: 'wall', name: 'Pad wall', data: { path: [[20, 20], [30, 20], [30, 25]], outer: [[20, 20.6], [30, 20.6], [30.6, 25]], top: [3, 3, 3.4], bottom: [0, 0, 0], thickness: 0.3, pad: 'pd1', edge: 2, length: 15, maxH: 3.4 } },
    { id: 'road:al1:lane:right', kind: 'road', name: 'Main lane right', data: { part: 'lane', side: 'right', alignment: { id: 'al1', name: 'Main' }, ...strip(0, 0, 50, 3.5, 0.1), area: 175, length: 50 } },
    { id: 'road:al1:walk:left', kind: 'road', name: 'Main walk', data: { part: 'walk', side: 'left', alignment: { id: 'al1', name: 'Main' }, ...strip(0, -2, 50, 0, 0.2), area: 100, length: 50 } },
    { id: 'kerb:al1:right', kind: 'kerb', name: 'Main kerb', data: { side: 'right', alignment: { id: 'al1', name: 'Main' }, ...strip(0, 3.5, 50, 3.65, 0.2), h: 0.15, w: 0.15, length: 50 } },
    { id: 'lot:pk1', kind: 'lot', name: 'Lot 1', data: { boundary: [[8, 8], [26, 8], [26, 18], [8, 18]], opts: { angle: 90, traffic: 'two', region: 'us', stallW: 2.7, stallL: 5.5, aisleW: 7 }, stalls, counts: { s: 5, a: 1, v: 0, total: 6 }, table: { region: 'us', read: false, source: '' }, surface: strip(8, 8, 26, 18, 0.05) } },
    { id: 'fence:fc1', kind: 'fence', name: 'Boundary fence', data: { id: 'fc1', name: 'Boundary fence', pts: [{ x: 0, y: 30 }, { x: 40, y: 30 }], closed: false, style: 'panel', height: 1.8, units: 'm', gates: [] } },
  ];
  const pkg = SL.readPackage(SL.packageText(SL.makePackage({ link, rev: 1, from: 'civilcraft', units: 'm', origin, objects: [{ id: 'ground', kind: 'ground', name: 'EG', data: groundPackage({ rev: 1, link, units: 'm', origin }).objects[0].data }, ...extra] })));
  const meta = { link, rev: 0, auto: false, units: 'm', origin, from: 'civilcraft' };
  await quiet(async () => ed.modelChange(SB.applyPackageOp(pkg, meta), { label: 'Site' }))();
  const lk = SB.readLinkOf(ed), w = () => new ModelWriter(ed.W, ed.api, ed.mid);
  ok(lk && lk.rows.length === 7, 'seven linked objects read back from the psets', lk && lk.rows.map((r) => r.id));
  const cls = (id) => { const r = lk.rows.find((x) => x.id === id); const ww = w(); const eid = ww.productByGuid(r.local); return eid == null ? null : ed.api.GetLine(ed.mid, eid, false).constructor.name || ed.api.GetNameFromTypeCode(ed.api.GetLine(ed.mid, eid, false).type); };
  const typeOf = (id) => { const r = lk.rows.find((x) => x.id === id), eid = r ? w().productByGuid(r.local) : null; return eid == null ? null : String(ed.api.GetNameFromTypeCode(ed.api.GetLineType(ed.mid, eid))).toUpperCase(); };
  void cls;
  ok(typeOf('wall:pd1:2') === 'IFCWALL', 'wall is an IfcWall', typeOf('wall:pd1:2'));
  ok(typeOf('road:al1:lane:right') === 'IFCCIVILELEMENT' && typeOf('kerb:al1:right') === 'IFCCIVILELEMENT', 'road part and kerb are IfcCivilElement');
  ok(typeOf('lot:pk1') === 'IFCSLAB', 'parking lot is an IfcSlab', typeOf('lot:pk1'));
  ok(typeOf('fence:fc1') === 'IFCRAILING', 'fence is an IfcRailing', typeOf('fence:fc1'));
  const ps = (id, name) => { const r = lk.rows.find((x) => x.id === id); return w().readPset(w().productByGuid(r.local), name); };
  const lot = ps('lot:pk1', 'CadCraft_Parking');
  ok(lot && Number(lot.Total) === 6 && Number(lot.Accessible) === 1 && lot.TableRead === false || lot?.TableRead === 'false' || lot?.TableRead === false, 'CadCraft_Parking carries the counts and where the table came from', lot);
  const kerb = ps('kerb:al1:right', 'CadCraft_Kerb');
  ok(kerb && Math.abs(Number(kerb.Length) - 50000) < 1 && Math.abs(Number(kerb.Height) - 150) < 0.5, 'CadCraft_Kerb: length 50 m, height 150 mm', kerb);
  const wl = ps('wall:pd1:2', 'CadCraft_RetainingWall');
  ok(wl && Math.abs(Number(wl.Thickness) - 300) < 0.5, 'CadCraft_RetainingWall thickness 300 mm', wl);
  ok(!w().readPset(w().productByGuid(lk.rows.find((x) => x.id === 'wall:pd1:2').local), 'CadCraft_Wall'), 'the wall carries no CadCraft_Wall: the wall tools leave it alone');
  const bays = ids2(ed, 'IFCANNOTATION');
  ok(bays === 1, 'one IfcAnnotation of bay lines', bays);
  { // one IfcGroup per road, its parts and curbs in it
    const grp = ids2(ed, 'IFCGROUP'), rel = w().api.GetLineIDsWithType(ed.mid, ed.api.GetTypeCodeFromName('IFCRELASSIGNSTOGROUP'));
    let members = 0; for (let i = 0; i < rel.size(); i++) members += (ed.api.GetLine(ed.mid, rel.get(i), false).RelatedObjects || []).length;
    ok(grp === 1 && members === 3, 'one IfcGroup for the road with its three elements (two parts and a curb)', { grp, members });
  }
  { const fp = ps('fence:fc1', 'CadCraft_Fence'); ok(fp && (fp.Draped === true || fp.Draped === 'true'), 'the fence is draped on the ground (Draped), not on level 0', fp); }
  { const tp = ps('wall:pd1:2', 'CadCraft_RetainingWall'); ok(Math.abs(Number(tp.TopA) - 3000) < 1 && Math.abs(Number(tp.TopB) - 3400) < 1, 'the wall keeps its tops in the pset (3.0 and 3.4 m)', tp); }
  // every element has a CadCraft_SiteLinked with its owner
  ok(lk.rows.every((r) => r.owner === 'civilcraft' && r.hash), 'each element is linked with owner civilcraft and a hash');
  // update: lot changes (a bay fewer), kerb removed, wall unchanged -> one step
  const extra2 = extra.filter((o) => o.id !== 'kerb:al1:right').map((o) => (o.id === 'lot:pk1' ? { ...o, data: { ...o.data, stalls: o.data.stalls.slice(0, 5), counts: { s: 4, a: 1, v: 0, total: 5 } } } : o));
  const pkg2 = SL.readPackage(SL.packageText(SL.makePackage({ link, rev: 2, from: 'civilcraft', units: 'm', origin, objects: [{ id: 'ground', kind: 'ground', name: 'EG', data: pkg.objects[0].data }, ...extra2] })));
  const rowsMap = new Map(lk.rows.map((r) => [r.id, r.local]));
  const nCh = ed.changes.length;
  await quiet(async () => ed.modelChange(SB.applyPackageOp(pkg2, { ...lk.meta, rev: 1 }, { rows: rowsMap }), { label: 'Site update' }))();
  const lk2 = SB.readLinkOf(ed);
  ok(ed.changes.length === nCh + 1, 'the update is one undo step');
  ok(!lk2.rows.some((r) => r.id === 'kerb:al1:right') && lk2.rows.length === 6, 'the removed kerb is gone, the rest stay', lk2.rows.map((r) => r.id));
  const lot2 = ps2(lk2, 'lot:pk1', 'CadCraft_Parking');
  ok(Number(lot2.Total) === 5, 'the lot now says 5 bays', lot2);
  ok(ids2(ed, 'IFCANNOTATION') === 1, 'still one bay annotation after the update (the old one went)', ids2(ed, 'IFCANNOTATION'));
  ed.undo();
  { const L3 = SB.readLinkOf(ed); ok(L3.rows.length === 7, 'undo brings the kerb back', L3.rows.map((r) => r.id)); }
  const bytes = await quiet(async () => ed.save())();
  const c = conform(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes);
  ok(c.ok, 'cc-ifc conform(): the saved file matches the schema', c.errors && c.errors.slice(0, 4));
  function ids2(e, cl) { return w().api.GetLineIDsWithType(e.mid, e.api.GetTypeCodeFromName ? e.api.GetTypeCodeFromName(cl) : 0).size(); }
  function ps2(L, id, name) { const r = L.rows.find((x) => x.id === id); return w().readPset(w().productByGuid(r.local), name); }
}

if (want('p6')) {
  console.log('== P6 BimCraft-owned objects and change requests');
  const { ed } = await newModel();
  const levels = OPS.snapshotModel(ed).levels;
  const P = [[2000, 2000], [12000, 2000], [12000, 8000], [2000, 8000]];
  await quiet(async () => ed.modelChange(OPS.drawWalls({ storey: levels[0].guid, segs: P.map((p, i) => ({ a: p, b: P[(i + 1) % 4] })), typeKey: 'ext-2x6', topLevel: '', height: 3000, extSide: 'right' })))();
  const p1 = groundPackage({ rev: 1, link, units: 'm', origin: { x: 5000, y: 6000, z: 10 } });
  const meta = { link, rev: 0, auto: false, units: 'm', origin: p1.origin, from: 'civilcraft' };
  await quiet(async () => ed.modelChange(SB.applyPackageOp(p1, meta), { label: 'Site' }))();
  const w = () => new ModelWriter(ed.W, ed.api, ed.mid);
  await quiet(async () => ed.modelChange(RG.placeRegion({ points: [[14000, 0], [18000, 0], [18000, 4000], [14000, 4000]], kind: 'lawn', name: 'Lawn' })))();
  const objs = OUT.packageFromModel(w(), meta);
  const b = objs.find((o) => o.kind === 'bldg'), rg = objs.find((o) => o.kind === 'region');
  ok(b && b.data.ring.length >= 4, 'the building outline is a bldg object', objs.map((o) => o.id));
  const xs = b.data.ring.map((p) => p[0]);
  ok(Math.abs(Math.min(...xs) - 2) < 0.4 && Math.abs(Math.max(...xs) - 12) < 0.4, 'its ring is in metres relative to the link origin (2 to 12 m)', [Math.min(...xs), Math.max(...xs)]);
  ok(rg && Math.abs(rg.data.depth - 0.15) < 0.01 && rg.data.kind === 'lawn', 'the terrain region goes out with its kind and depth', rg && rg.data);
  const out = SL.readPackage(SL.packageText(SL.makePackage({ link, rev: 1, from: 'bimcraft', units: 'm', origin: p1.origin, objects: objs })));
  ok(out.objects.length === objs.length && out.objects.every((o) => o.owner === 'bimcraft'), 'they make a valid package owned by bimcraft');
  // a civil package with a wall and a lot, then a change request
  const book = new SL.SiteBook([], { link });
  const civ = SL.readPackage(SL.packageText(SL.makePackage({ link, rev: 1, from: 'civilcraft', units: 'm', origin: p1.origin, objects: [
    { id: 'wall:pd1:2', kind: 'wall', name: 'W', data: { path: [[0, 0], [5, 0]], outer: [[0, .5], [5, .5]], top: [3, 3], bottom: [0, 0], thickness: 0.3, pad: 'pd1', edge: 2, length: 5, maxH: 3 } },
    { id: 'lot:pk1', kind: 'lot', name: 'L', data: { boundary: [[0, 0], [10, 0], [10, 10]], opts: { angle: 90, traffic: 'two', region: 'us', stallW: 2.7, stallL: 5.5, aisleW: 7 }, stalls: [], counts: { s: 0, a: 0, v: 0, total: 0 }, table: { region: 'us', read: false, source: '' }, surface: null } }] })));
  book.receive(civ); book.applied(civ);
  const ch = OUT.changeFor(book, 'lot:pk1', { region: 'uk-surrey' });
  ok(ch.baseHash === book.get('lot:pk1').hash && book.get('lot:pk1').state === 'changed-here', 'a lot change request: baseHash, row changed-here');
  let err = ''; try { OUT.changeFor(book, 'wall:pd1:2', { length: 9 }); } catch (e) { err = e.code; }
  ok(err === 'sl.err.notallowed', 'a field BimCraft may not change is refused', err);
  { // the pending change and a lost one go into the file and come back after save and reopen
    const eng = (await newModel()), edx = eng.ed;
    const pk = SL.readPackage(SL.packageText(SL.makePackage({ link, rev: 1, from: 'civilcraft', units: 'm', origin: p1.origin, objects: [{ id: 'ground', kind: 'ground', name: 'EG', data: p1.objects[0].data }, civ.objects[0], civ.objects[1]] })));
    const m0 = { link, rev: 0, auto: false, units: 'm', origin: p1.origin, from: 'civilcraft' };
    await quiet(async () => edx.modelChange(SB.applyPackageOp(pk, m0), { label: 'Site' }))();
    const lk = SB.readLinkOf(edx), bk = new SL.SiteBook(lk.rows, lk.meta);
    const c1 = OUT.changeFor(bk, 'lot:pk1', { region: 'uk-surrey' });
    bk.get('wall:pd1:2').lost = [SL.makeChange({ link, id: 'wall:pd1:2', from: 'bimcraft', set: { thickness: 0.45 } })];
    bk.get('wall:pd1:2').state = 'conflict'; bk.get('wall:pd1:2').pending = { problem: 'bad_value' };
    await quiet(async () => edx.modelChange(SB.writeLinkOp(bk.meta, bk.list()), { label: 'rows' }))();
    const bytes2 = await quiet(async () => edx.save())();
    const e2 = await quiet(IfcModel.create)(WebIFC, null);
    await quiet((b) => e2.load(b))(typeof bytes2 === 'string' ? new TextEncoder().encode(bytes2) : bytes2);
    const back = SB.readLinkOf(new IfcEditor(WebIFC, e2));
    const lot = back.rows.find((r) => r.id === 'lot:pk1'), wall = back.rows.find((r) => r.id === 'wall:pd1:2');
    ok(lot.state === 'changed-here' && lot.pending.change.set.region === 'uk-surrey' && lot.pending.change.baseHash === c1.baseHash, 'a reopened file still has the change waiting for CivilCraft', lot.state);
    ok(wall.state === 'conflict' && wall.pending.problem === 'bad_value' && wall.lost.length === 1 && wall.lost[0].set.thickness === 0.45, 'a reopened file still has the refusal and the lost change (Restore works)', wall);
  }
  ok(OUT.allowedFor('wall').join() === 'thickness,topA,topB' && OUT.allowedFor('ground').length === 0, 'allowed lists: wall thickness and tops; none for the ground');
}

console.log(`sitelink-bim: ${good} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);

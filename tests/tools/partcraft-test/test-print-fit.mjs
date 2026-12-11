#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-print-fit.mjs — 0.13 MW.68: the fit test piece (print-fit.js). A plate 80 × 60 × 30 with two 4.3 mm holes, one 8 mm hole and a
 * 10 mm boss: the places found (grouped by size), each piece closed, the plate inside the bed and numbered where there is room, the share
 * of the part, the files (3MF with named objects, STL), the Fit note (states, stale after a change, .pcscript round trip), an empty part.
 *   node tools/partcraft-test/test-print-fit.mjs   (or runPrintFitTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runPrintFitTests({ ok, section, M = null }) {
  section('MW.68: fit test piece (print-fit.js)');
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), X = await import(DEV + 'print-fit.js'), PR = await import(DEV + 'print3d.js'), SC = await import(DEV + 'script.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(DEV, 'lang/en.json'), 'utf8')) });
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const mk = (holeD = 4.3) => {
    const part = P.newPart('Plate'), sk = S.newSketch(); S.addRect(sk, [0, 0], [80, 60]);
    const f = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: f.id, op: 'add', end: 'blind', depth: 30 });
    const hs = S.newSketch(); S.addPoint(hs, 10, 10); S.addPoint(hs, 70, 10);
    const hf = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 30], n: [0, 0, 1] }, sketch: hs });
    const h1 = P.addFeature(part, 'hole', { sketch: hf.id, kind: 'simple', d: holeD, depth: 10, through: true });
    const hs2 = S.newSketch(); S.addPoint(hs2, 40, 45);
    const hf2 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 30], n: [0, 0, 1] }, sketch: hs2 });
    const h2 = P.addFeature(part, 'hole', { sketch: hf2.id, kind: 'simple', d: 8, depth: 10, through: true });
    const bs = S.newSketch(); S.addCircle(bs, [40, 20], 5);
    const bf = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 30], n: [0, 0, 1] }, sketch: bs });
    const boss = P.addFeature(part, 'extrude', { sketch: bf.id, op: 'add', end: 'blind', depth: 6 });
    return { part, h1, h2, boss };
  };
  const { part, h1, h2, boss } = mk();
  const r = K.regenerate(part, M);
  ok(r.mesh && r.stats.volume > 0, 'the plate builds: volume ' + (r.stats?.volume ?? 0).toFixed(1));
  const places = X.fitPlaces(part, r);
  const labels = places.map((p) => p.label);
  ok(labels.includes('Hole 4.3 (2)') && labels.includes('Hole 8') && places.some((p) => p.kind === 'boss'), 'places: ' + labels.join(' | '));
  ok(places.length === 3 && places.find((p) => p.kind === 'hole' && p.count === 2).featureId === h1.id && places.find((p) => p.label === 'Hole 8').featureId === h2.id && places.find((p) => p.kind === 'boss').featureId === boss.id, 'one place per size, each with its feature');
  // the hole axis points out of the part (+z at the top face)
  const ha = r.holeAxes.get(h1.id)[0];
  ok(Math.abs(ha.d[2] - 1) < 1e-9 && Math.abs(ha.o[2] - 30) < 1e-6, 'a hole axis: opening at z = 30, way out +z');
  const { pieces, left } = X.fitPieces(M, r.mesh, places);
  ok(pieces.length === 3 && left.length === 0, `three pieces, none left off (${left.map((l) => l.place.label + ':' + l.why).join(',')})`);
  for (const p of pieces) {
    const c = PR.printCheck(p.mesh), z = (() => { let lo = Infinity, hi = -Infinity; const Z = p.mesh.positions; for (let i = 0; i < Z.length; i += 3) { lo = Math.min(lo, Z[i + 2]); hi = Math.max(hi, Z[i + 2]); } return hi - lo; })();
    ok(c.ok && c.shells === 1, `piece "${p.place.label}" is closed (one shell), ${p.volume.toFixed(1)} mm³, ${z.toFixed(2)} mm high along the part's Z`);
  }
  const holePiece = pieces.find((p) => p.place.label === 'Hole 8');
  const hz = holePiece.mesh.positions, ys = []; for (let i = 2; i < hz.length; i += 3) ys.push(hz[i]);
  const hh = Math.max(...ys) - Math.min(...ys);
  ok(Math.abs(hh - 4) < 0.05, 'a through hole keeps 4 mm of its depth, not the 30 mm of the part: ' + hh.toFixed(2));
  const plate = X.fitPlate(M, pieces, { bed: [220, 220, 250], gap: 4 });
  const ex = plate.objects.map((o) => o.at.concat(o.size));
  ok(plate.objects.length === 3 && plate.fits && plate.extent[0] <= 220 && plate.extent[1] <= 220, 'the plate is inside the bed: ' + plate.extent.map((v) => v.toFixed(1)).join(' × '));
  ok(plate.objects.every((o) => { const Z = o.mesh.positions; let lo = Infinity; for (let i = 2; i < Z.length; i += 3) lo = Math.min(lo, Z[i]); return Math.abs(lo) < 1e-6; }), 'every piece stands on z = 0 (lowest face down)');
  ok(plate.objects.every((o, i) => plate.objects.every((q, j) => i >= j || o.at[0] + o.size[0] <= q.at[0] + 1e-6 || q.at[0] + q.size[0] <= o.at[0] + 1e-6 || o.at[1] + o.size[1] <= q.at[1] || q.at[1] + q.size[1] <= o.at[1])), 'pieces side by side, none overlapping: ' + JSON.stringify(ex));
  const ratio = X.volumeRatio(plate, Math.abs(X.meshVolume(r.mesh)));
  ok(ratio > 0 && ratio < 0.06, 'volume ratio plate/part: ' + (ratio * 100).toFixed(2) + ' %');
  const numbered = plate.objects.filter((o) => o.numbered);
  ok(numbered.length >= 1, `numbers raised where a flat top has room: ${numbered.map((o) => o.name).join(', ')}; the rest by position: ${plate.objects.filter((o) => !o.numbered).map((o) => o.name).join(', ') || '(none)'}`);
  for (const o of plate.objects) ok(PR.printCheck(o.mesh).ok, `plate object "${o.name}" is a closed solid`);
  const f3 = X.fitFiles(plate, { format: '3mf', name: 'Plate' }), fstl = X.fitFiles(plate, { format: 'stl', name: 'Plate' });
  const dec = new TextDecoder().decode(f3.data);
  ok(f3.name === 'Plate-fit-test.3mf' && f3.data[0] === 0x50 && (dec.match(/<object /g) || []).length === 3 && /name="1 Hole 4\.3 \(2\)"/.test(dec), '3MF: three named objects: ' + (dec.match(/name="\d [^"]+"/g) || []).join(', '));
  const dv = new DataView(fstl.data.buffer, fstl.data.byteOffset, fstl.data.byteLength);
  ok(fstl.name === 'Plate-fit-test.stl' && dv.getUint32(80, true) === plate.mesh.indices.length / 3, 'STL: all triangles of the plate');
  // too small a bed: left off, with a reason
  const small = X.fitPlate(M, pieces, { bed: [20, 20, 250], gap: 4 });
  ok(small.objects.length < 3 && small.left.length >= 1 && small.left[0].why === 'bed', 'a bed too small leaves pieces off: ' + small.left.length);
  // the Fit note
  ok(X.fitView(part).state === 'untested' && !X.fitView(part).has, 'no note: Fit not tested');
  part.studies = { fit: X.fitDownloaded(part, places, '2026-12-04') };
  let v = X.fitView(part);
  ok(v.state === 'untested' && v.pending && v.tested === 3 && v.stale.length === 0, 'after the download: not tested, waiting for the answer, 3 features tested');
  part.studies.fit = X.fitAnswer(part, 'tight', { place: 'Hole 4.3 (2)', at: '2026-12-05' });
  v = X.fitView(part);
  ok(v.state === 'tight' && v.place === 'Hole 4.3 (2)' && !v.pending, 'answer Too tight, Hole 4.3: the part shows it');
  ok(X.fitAnswer(part, 'not-tried').state === 'tight', 'Not tried yet changes nothing');
  h1.d = 4.5;
  v = X.fitView(part);
  ok(v.state === 'untested' && v.stale.length === 1 && v.stale[0].featureId === h1.id && v.pending, 'the hole changed to 4.5: back to not tested, naming the hole (' + v.stale[0]?.name + ')');
  const sync = X.fitSync(part);
  ok(sync.state === 'untested' && sync.stale.length === 1, 'the note stored says so');
  part.studies.fit = sync;
  part.studies.fit = X.fitAnswer(part, 'fits', { at: '2026-12-06' });
  v = X.fitView(part);
  ok(v.state === 'fits' && v.stale.length === 0 && !part.studies.fit.stale, 'answer Fits: kept, nothing stale');
  h2.name = 'Big hole';
  ok(X.fitView(part).state === 'fits', 'renaming a feature does not reset the note');
  // file round trips
  const text = SC.partToScript(part).text, back = SC.scriptToPart(text), bp = back.part || back;
  ok(bp.studies?.fit?.state === 'fits' && JSON.stringify(bp.studies.fit.tested) === JSON.stringify(part.studies.fit.tested), '.pcscript round trip keeps the note: ' + (bp.studies?.fit?.state));
  let bad = null; try { X.readFit({ state: 'maybe' }); } catch (e) { bad = e.message; }
  ok(bad, 'a bad note in a file is refused: ' + bad);
  const json = JSON.parse(JSON.stringify(part)), again = P.partFromJSON ? P.partFromJSON(json) : null;
  if (again) ok(again.studies?.fit?.state === 'fits', 'part JSON round trip keeps the note');
  // the other kinds: a tapped hole, a slot, a tab, a snap clip and a standoff
  {
    const q = P.newPart('Kinds'), sk0 = S.newSketch(); S.addRect(sk0, [0, 0], [80, 60]);
    const f0 = P.addFeature(q, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk0 });
    P.addFeature(q, 'extrude', { sketch: f0.id, op: 'add', end: 'blind', depth: 20 });
    const top = { kind: 'fixed', o: [0, 0, 20], n: [0, 0, 1] };
    const ts = S.newSketch(); S.addPoint(ts, 10, 10);
    const tf = P.addFeature(q, 'sketch', { plane: top, sketch: ts });
    const th = P.addFeature(q, 'hole', { sketch: tf.id, kind: 'tapped', size: 'M4', d: 3.3, depth: 8, through: false, threadDepth: 8, csinkD: 8, csinkAngle: 90 });
    const ss = S.newSketch(); S.addRect(ss, [30, 40], [50, 44]);
    const sf = P.addFeature(q, 'sketch', { plane: top, sketch: ss });
    const slot = P.addFeature(q, 'extrude', { sketch: sf.id, op: 'cut', end: 'blind', depth: 6 });
    const tbs = S.newSketch(); S.addRect(tbs, [60, 10], [68, 14]);
    const tbf = P.addFeature(q, 'sketch', { plane: top, sketch: tbs });
    const tab = P.addFeature(q, 'extrude', { sketch: tbf.id, op: 'add', end: 'blind', depth: 3 });
    const hw = P.addFeature(q, 'hardware', { ...P.FEATURE_DEFAULTS?.hardware?.('clip'), kind: 'clip', plane: top, at: [20, 30] });
    const rq = K.regenerate(q, M), pk = X.fitPlaces(q, rq);
    ok(pk.some((p) => p.kind === 'thread' && /M4/.test(p.label) && p.full && p.featureId === th.id), 'a tapped hole is a Thread place, full height: ' + pk.map((p) => p.label).join(' | '));
    ok(pk.some((p) => p.kind === 'slot' && p.featureId === slot.id) && pk.some((p) => p.kind === 'tab' && p.featureId === tab.id), 'a narrow cut is a Slot, a small added block a Tab');
    ok(pk.some((p) => p.kind === 'hardware' && p.featureId === hw.id && /hook/i.test(p.label)), 'a printed snap clip is a Snap hook place, full height');
    const kp = X.fitPieces(M, rq.mesh, pk);
    ok(kp.pieces.length === pk.length && kp.left.length === 0 && kp.pieces.every((p) => PR.printCheck(p.mesh).ok), `every one is cut out as a closed piece (${kp.pieces.length} of ${pk.length}; left off: ${kp.left.map((l) => l.place.label + ':' + l.why).join(',') || 'none'})`);
    const tp = kp.pieces.find((p) => p.place.kind === 'thread');
    const zs = []; for (let i = 2; i < tp.mesh.positions.length; i += 3) zs.push(tp.mesh.positions[i]);
    ok(Math.max(...zs) - Math.min(...zs) > 7.5, 'the thread keeps its full depth (8 mm + 1 mm past it), not 4 mm: ' + (Math.max(...zs) - Math.min(...zs)).toFixed(2));
  }
  // a part with nothing that fits anything
  const blk = P.newPart('Block'), bs = S.newSketch(); S.addRect(bs, [0, 0], [40, 20]);
  const bf = P.addFeature(blk, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: bs });
  P.addFeature(blk, 'extrude', { sketch: bf.id, op: 'add', end: 'blind', depth: 10 });
  const rb = K.regenerate(blk, M);
  ok(X.fitPlaces(blk, rb).length === 0, 'a plain block: the list is empty');
  const withFace = X.fitPlaces(blk, rb, { pickedFace: { point: [20, 10, 10], normal: [0, 0, 1], half: 6 } });
  ok(withFace.length === 1 && withFace[0].kind === 'face', 'a picked face is a place');
  const fp = X.fitPieces(M, rb.mesh, withFace);
  ok(fp.pieces.length === 1 && PR.printCheck(fp.pieces[0].mesh).ok, 'the piece round the picked face is closed: ' + fp.pieces[0]?.volume.toFixed(1) + ' mm³');

  // 0.14 MW.68: the joints a Split leaves as places
  const FT = await import(DEV + 'print-features.js');
  const tris = []; for (let k = 0; k < r.mesh.indices.length; k += 3) tris.push([0, 1, 2].map((j) => [0, 1, 2].map((a) => r.mesh.positions[r.mesh.indices[k + j] * 3 + a])));
  const sp = await FT.runSplit(M, tris, { ...FT.PRINT_DEFAULTS.split(), mode: 'bed', bed: [50, 70, 40] });
  ok(sp.pieces.length === 2 && sp.joints.length === 1, 'a Split to a 50 × 70 × 40 bed: two pieces, one joint (' + sp.pieces.length + ', ' + sp.joints.length + ', tris ' + tris.length + ', size ' + (sp.size || []).join('x') + ')');
  const J = sp.joints[0];
  ok(Array.isArray(J.lo) && Math.abs(J.lo[0] - 40) < 0.5 && Math.abs(J.hi[0] - 40) < 0.5 && J.hi[1] - J.lo[1] > 40 && J.hi[2] - J.lo[2] > 20, 'the joint knows where it lies: x ' + J.lo[0].toFixed(1) + ', ' + (J.hi[1] - J.lo[1]).toFixed(1) + ' × ' + (J.hi[2] - J.lo[2]).toFixed(1));
  const jp = X.fitPlaces(part, r, { joints: sp.joints });
  const jl = jp.find((p) => p.kind === 'joint');
  ok(jp.length === 4 && jl && /Joint between pieces 1 and 2/.test(jl.label), 'the list gains the joint: ' + jp.map((p) => p.label).join(' | '));
  const jc = X.fitPieces(M, r.mesh, [jl]);
  ok(jc.pieces.length === 1 && PR.printCheck(jc.pieces[0].mesh).ok && jc.pieces[0].volume > 3000, 'the block round the joint is closed: ' + jc.pieces[0]?.volume.toFixed(0) + ' mm³');
  ok(X.fitPlaces(part, r, { joints: [] }).length === 3 && X.jointPlaces([{ label: 'x' }]).length === 0, 'no joints, or a damaged one: no place');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
  await runPrintFitTests({ ok, section: (s) => console.log('\n' + s) });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

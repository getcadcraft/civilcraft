// SPDX-License-Identifier: Apache-2.0
/**
 * steel-files.mjs: the Steel shop files add-on (addons/steel-files/, never in an app build) in Node, no browser.
 *   node tools/shell-test/steel-files.mjs
 * Fixtures: tools/shell-test/fixtures-steel-files/*.nc1 (18 synthetic files written for the engine's tests; no customer files).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadNc1, toReadNc1, viewsOf } from '../../addons/steel-files/nc1.js';
import { toEntities } from '../../addons/steel-files/cad.js';
import { toDetail } from '../../addons/steel-files/detail.js';
import { loadStep } from '../../addons/steel-files/step.js';
import { faceLabeler, layerNames, toPartResult } from '../../addons/steel-files/main.js';
import { readStepParts, DEFAULT_TOL } from '../../addons/steel-files/stepmesh.js';
import * as MI from '../../public_html/assets/apps/partcraft/dev/meshimport.js';
import * as PC from '../../public_html/assets/apps/partcraft/dev/part.js';
import * as KR from '../../public_html/assets/apps/partcraft/dev/kernel.js';
import * as BD from '../../public_html/assets/apps/partcraft/dev/bodies.js';
import * as I18N from '../../public_html/assets/apps/partcraft/dev/i18n.js';
import * as SB from '../../public_html/assets/apps/partcraft/dev/step-batch.js';
import { jobsHost } from '../../public_html/assets/apps/partcraft/dev/addons.js';
import { readNc1 } from '../../public_html/assets/apps/detailcraft/dev/nc1.js';
import { modelFromImport } from '../../public_html/assets/apps/detailcraft/dev/model.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FX = path.join(here, 'fixtures-steel-files');
const ENG = path.join(here, '../../addons/steel-files/engine');
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) pass++; else { fail++; console.log('FAIL ' + m + (extra ? '  ' + extra : '')); } };
const info = (m) => console.log('     ' + m);

const nc = await loadNc1(fs.readFileSync(path.join(ENG, 'ccnc1.wasm')));
ok(!!nc, 'the NC1 engine loads in Node');
const names = fs.readdirSync(FX).filter((n) => n.endsWith('.nc1')).sort();
ok(names.length === 18, '18 fixtures', String(names.length));

// ---- 1. every fixture: 0 unaccounted lines, written back byte for byte
let unacc = 0, same = 0, canon = 0, formats = {};
const reads = new Map();
for (const n of names) {
  const b = new Uint8Array(fs.readFileSync(path.join(FX, n)));
  const r = nc.read(b); reads.set(n, r);
  formats[r.format] = (formats[r.format] || 0) + 1;
  if (r.unaccounted === 0) unacc++; else console.log('FAIL unaccounted ' + n + ' ' + r.unaccounted);
  if (Buffer.compare(Buffer.from(nc.faithful(b)), Buffer.from(b)) === 0) same++; else console.log('FAIL not byte-identical ' + n);
  const c = nc.canonical(b); const r2 = nc.read(c);
  if (r2.unaccounted === 0 && r2.format === r.format) canon++; else console.log('FAIL canonical ' + n);
}
ok(unacc === 18, '0 unaccounted lines on every fixture: ' + unacc + ' of 18');
ok(same === 18, 'written back byte-identical: ' + same + ' of 18');
ok(canon === 18, 'canonical write reads again with 0 unaccounted: ' + canon + ' of 18');
ok(formats.fastcam === 1 && formats.dstv === 17, 'formats found by content: ' + JSON.stringify(formats));
let refused = false; try { nc.read(new TextEncoder().encode('hello\n')); } catch (e) { refused = e.message === 'not-nc1'; }
ok(refused, 'a file that is not NC1 is refused');

// ---- 2. DetailCraft: the add-on's shape against DetailCraft's own readNc1
let both = 0, onlyEngine = [];
for (const n of names) {
  const text = fs.readFileSync(path.join(FX, n), 'latin1');
  const r = reads.get(n);
  let old = null, err = null;
  try { old = readNc1(text); } catch (e) { err = e.message; }
  if (!old) { onlyEngine.push(n + ' (readNc1: ' + err.slice(0, 60) + ')'); continue; }
  const mine = toReadNc1(r.model);
  both++;
  const a = JSON.stringify(old), b = JSON.stringify(mine);
  ok(a === b, 'DetailCraft shape equals readNc1: ' + n, a === b ? '' : diff(old, mine));
}
function diff(o, m) {
  const out = [];
  for (const k of Object.keys(o.header)) if (!Object.is(o.header[k], m.header[k])) out.push(`header.${k}: readNc1=${JSON.stringify(o.header[k])} engine=${JSON.stringify(m.header[k])}`);
  o.blocks.forEach((bl, i) => { const mb = m.blocks[i]; if (!mb || mb.type !== bl.type) out.push(`block ${i}: ${bl.type} vs ${mb && mb.type}`); else if (JSON.stringify(bl.rows) !== JSON.stringify(mb.rows)) out.push(`block ${bl.type} rows differ: ${JSON.stringify(bl.rows).slice(0, 160)} vs ${JSON.stringify(mb.rows).slice(0, 160)}`); });
  if (o.blocks.length !== m.blocks.length) out.push('block count ' + o.blocks.length + ' vs ' + m.blocks.length);
  return out.join(' | ');
}
info(`readNc1 reads ${both} of 18 fixtures; the engine reads all 18. readNc1 refuses: ${onlyEngine.join('; ')}`);

// the saw-length form "length,saw length" on one line (49 production files write it): readNc1 gives NaN for the length, the engine reads it
{
  const lines = fs.readFileSync(path.join(FX, 'holes_all.nc1'), 'latin1').split('\r\n');
  const i = lines.findIndex((l) => l.trim() === '400.00');
  lines[i] = '     400.00,380.00';
  const txt = lines.join('\r\n');
  const mine = toReadNc1(nc.read(new TextEncoder().encode(txt)).model);
  ok(Number.isNaN(readNc1(txt).header.length) && mine.header.length === 400, 'saw-length line: readNc1 length is NaN, the engine reads 400 (engine is right)');
}

// ---- 2b. DetailCraft: the model the app builds
const dMap = {};
for (const n of names) {
  const r = reads.get(n);
  let d = null, err = null;
  try { d = toDetail(r, n); } catch (e) { err = e.key || e.message; }
  if (!d) { dMap[n] = 'refused: ' + err; continue; }
  let built;
  try { built = modelFromImport(d); } catch (e) { ok(false, 'modelFromImport ' + n, e.message); continue; }
  const mem = built.model.state.members[0];
  ok(mem.holes.length + built.dropped === d.members[0].holes.length, 'every mapped hole is in the model: ' + n);
  const engineRound = r.format === 'dstv' ? (r.geom.faces || []).reduce((s, f) => s + f.holes.filter((h) => !h.slot && h.d > 0).length, 0) : null;
  dMap[n] = `${mem.type} ${mem.profile} L=${d.members[0].length} holes ${mem.holes.length}${engineRound !== null ? '/' + engineRound : ''} copes ${mem.cuts.length} notes ${d.notes.map((x) => x.key.replace('steel.note.', '')).join(',') || '-'}`;
}
for (const [k, v] of Object.entries(dMap)) info(k + ': ' + v);
{
  const n = 'beam_i.nc1', r = reads.get(n), d = toDetail(r, n);
  ok(d.members[0].type === 'beam' && d.members[0].length > 0, 'beam_i opens as a beam');
  const pl = toDetail(reads.get('plate_basic.nc1'), 'plate_basic.nc1');
  ok(pl.members[0].type === 'plate' && /^PL/.test(pl.members[0].profile), 'plate_basic opens as a plate');
  const fc = toDetail(reads.get('fastcam_small.nc1'), 'fastcam_small.nc1');
  ok(fc.members[0].type === 'plate' && fc.members[0].holes.length === 2, 'the FastCAM file opens as a plate with its 2 round holes', JSON.stringify(fc.members[0].holes));
}

// ---- 2c. the round trip through DetailCraft's own writer: writeNc1 -> engine -> toDetail gives the part back
{
  const { writeNc1 } = await import('../../public_html/assets/apps/detailcraft/dev/nc1.js');
  const { getProfile } = await import('../../public_html/assets/apps/detailcraft/dev/profiles.js');
  const { Model, emptyState } = await import('../../public_html/assets/apps/detailcraft/dev/model.js');
  const m = new Model(emptyState('t'));
  const cases = [['W16x26', 'I'], ['PL20x200', 'B'], ['C10x20', 'U'], ['HSS6x6x1/4', 'M']];
  for (const [pn, code] of cases) {
    const prof = getProfile(pn); if (!prof) { info('profile not in the catalogue: ' + pn); continue; }
    let id;
    m.change('x', (tx) => { id = tx.addMember({ type: code === 'B' ? 'plate' : 'beam', profile: pn, start: [0, 0, 0], end: [3000, 0, 0] }); });
    const faces = prof.kind === 'PL' ? ['plate'] : ['web', 'top', 'bottom'];
    m.change('h', (tx) => { for (const f of faces) tx.addHole(id, { face: f, x: 500, y: 7, d: 18 }); if (prof.kind === 'I') tx.addCut(id, { kind: 'cope', end: 'start', side: 'top', length: 120, depth: prof.tf + 20 }); });
    const part = { profile: prof, profileName: pn, length: 3000, holes: m.state.members.find((x) => x.id === id).holes, cuts: m.state.members.find((x) => x.id === id).cuts, material: 'S355', endCuts: null };
    const txt = writeNc1(part, { order: 'O', mark: 'a1', count: 1 });
    const r = nc.read(new TextEncoder().encode(txt));
    ok(r.unaccounted === 0, 'writeNc1 ' + pn + ': the engine accounts for every line');
    const d = toDetail(r, 'a1.nc1');
    const got = d.members[0];
    const want = part.holes;
    const key = (h) => `${h.face}:${h.x.toFixed(2)}:${h.y.toFixed(2)}:${h.d}`;
    ok(JSON.stringify(got.holes.map(key).sort()) === JSON.stringify(want.map(key).sort()), 'writeNc1 ' + pn + ': the holes come back to the same face and place', JSON.stringify(got.holes) + ' vs ' + JSON.stringify(want));
    ok(got.cuts.length === part.cuts.length && (!part.cuts.length || (got.cuts[0].end === 'start' && got.cuts[0].side === 'top' && Math.abs(got.cuts[0].length - 120) < 0.01 && Math.abs(got.cuts[0].depth - part.cuts[0].depth) < 0.01)), 'writeNc1 ' + pn + ': copes come back', JSON.stringify(got.cuts));
    ok(!d.notes.length, 'writeNc1 ' + pn + ': nothing left unmapped', JSON.stringify(d.notes));
  }
}

// ---- 3. CadCraft entities
const t = (k, v) => k + (v ? JSON.stringify(v) : '');
for (const n of names) {
  const r = reads.get(n);
  const out = toEntities(r, { layers: layerNames(t), faceLabel: faceLabeler(t) });
  const views = viewsOf(r);
  const loops = views.reduce((s, v) => s + [...v.outer, ...v.inner, ...v.marks].length, 0);
  const closedWant = views.reduce((s, v) => s + [...v.outer, ...v.inner, ...v.marks].filter((l) => l.closed).length, 0);
  const polys = out.entities.filter((e) => e.type === 'poly' && e.layer !== layerNames(t).holes);
  const closedGot = polys.filter((p) => p.closed).length;
  ok(polys.length === loops && closedGot === closedWant, 'CadCraft ' + n + ': ' + loops + ' contours, closed ' + closedGot + '/' + closedWant);
  const holeWant = views.reduce((s, v) => s + v.holes.filter((h) => h.slot || h.d > 0).length, 0);
  const holeGot = out.entities.filter((e) => e.layer === layerNames(t).holes).length;
  ok(holeGot === holeWant, 'CadCraft ' + n + ': holes ' + holeGot + ' = engine ' + holeWant);
  if (r.format === 'dstv') {
    const engineHoles = (r.geom.faces || []).reduce((s, f) => s + f.holes.length, 0);
    const marked = (r.geom.faces || []).reduce((s, f) => s + f.holes.filter((h) => !h.slot && !(h.d > 0)).length, 0);
    ok(holeGot + marked === engineHoles, 'CadCraft ' + n + ': every engine hole is drawn (' + engineHoles + ', ' + marked + ' as marks)');
  }
  for (const p of polys.filter((p) => p.closed)) ok(p.pts.length >= 2, 'closed polyline has points: ' + n);
}
{
  const r = reads.get('arcs_notches.nc1'), out = toEntities(r, { layers: layerNames(t), faceLabel: faceLabeler(t) });
  const o = out.entities.find((e) => e.type === 'poly');
  const arcs = o.pts.filter((p) => p.b !== 0).length;
  ok(arcs === 2 && o.closed, 'arcs_notches: the 2 arcs are real arcs (bulge), the outline is closed', JSON.stringify(o.pts.map((p) => p.b)));
  // the arc from (380,60) to (360,80) about (380,80): clockwise quarter turn -> bulge -tan(pi/8)
  ok(Math.abs(o.pts.find((p) => p.b < 0).b + Math.tan(Math.PI / 8)) < 1e-9, 'a clockwise quarter arc has bulge -tan(22.5 deg)');
  const sl = toEntities(reads.get('holes_all.nc1'), { layers: layerNames(t), faceLabel: faceLabeler(t) });
  ok(sl.entities.filter((e) => e.type === 'circle').length === 5 && sl.entities.filter((e) => e.type === 'poly').length === 3 && sl.entities.filter((e) => e.type === 'point').length === 1, 'holes_all: 5 circles, 3 slots as outlines, 1 mark');
  const bi = toEntities(reads.get('beam_i.nc1'), { layers: layerNames(t), faceLabel: faceLabeler(t) });
  const labels = bi.entities.filter((e) => e.type === 'text' && e.layer === layerNames(t).text).map((e) => e.s);
  ok(labels.length === (reads.get('beam_i.nc1').geom.faces || []).length, 'beam_i: one labelled view per face: ' + labels.join(', '));
  const xs = bi.entities.filter((e) => e.type === 'text' && e.layer === layerNames(t).text).map((e) => e.x);
  ok(new Set(xs).size === xs.length, 'the views sit side by side');
}

// ---- 4. STEP
const step = await loadStep(fs.readFileSync(path.join(ENG, 'ccstep.wasm')));
const stepText = [
  'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('test'),'2;1');", "FILE_NAME('t.stp','2026-12-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 }'));", 'ENDSEC;', 'DATA;',
  '#1=CARTESIAN_POINT(\'\',(0.,0.,0.));', '#2=CARTESIAN_POINT(\'\',(10.,0.,0.));', '#3=DIRECTION(\'\',(0.,0.,1.));', '#4=DIRECTION(\'\',(1.,0.,0.));',
  '#5=AXIS2_PLACEMENT_3D(\'\',#1,#3,#4);', 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
const sb = new TextEncoder().encode(stepText);
try {
  const f = step.faithful(sb);
  ok(Buffer.compare(Buffer.from(f), Buffer.from(sb)) === 0, 'STEP: written back byte-identical');
  const c = step.canonical(sb);
  ok(c.length > 0 && step.instanceCount(c) === step.instanceCount(sb), 'STEP: canonical write has the same instances (' + step.instanceCount(sb) + ')');
  ok(typeof step.model(sb) === 'object' && typeof step.measures(sb) === 'object', 'STEP: model and measures are JSON');
  ok(typeof step.meshObj(sb) === 'string', 'STEP: mesh OBJ is text');
} catch (e) { ok(false, 'STEP round trip', e.message); }
let stepRefused = false; try { step.faithful(new TextEncoder().encode('nope')); } catch (e) { stepRefused = e.message === 'not-step'; }
ok(stepRefused, 'STEP: a file that is not STEP is refused');

// ---- 5. STEP into PartCraft: the importer's meshes (stepmesh.js), against the analytic values of the synthetic fixtures (ccstep-fixtures, no customer files)
const SFX = path.join(FX, 'step');
const wasmBytes = new Uint8Array(fs.readFileSync(path.join(ENG, 'ccstep.wasm')));
const expected = JSON.parse(fs.readFileSync(path.join(SFX, 'expected.json'), 'utf8'));
const lang = JSON.parse(fs.readFileSync(path.join(here, '../../addons/steel-files/lang/en.json'), 'utf8'));
const T = (k, v) => String(lang[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] !== undefined ? v[n] : '{' + n + '}'));
const readFx = (name) => readStepParts({ wasm: wasmBytes, bytes: new Uint8Array(fs.readFileSync(path.join(SFX, name + '.stp'))), tolRel: DEFAULT_TOL });
const volOf = (P, I) => { let v = 0; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6; } return v; };
const closedDir = (I) => { const m = new Map(); for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const key = I[t + k] + ',' + I[t + (k + 1) % 3]; m.set(key, (m.get(key) || 0) + 1); } for (const [key, c] of m) { const [a, b] = key.split(','); if (c !== 1 || m.get(b + ',' + a) !== 1) return false; } return m.size > 0; };
const sdist = (q, p) => {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const axial = (v, d) => { const h = dot(v, d); const w = [v[0] - d[0] * h, v[1] - d[1] * h, v[2] - d[2] * h]; return [h, Math.sqrt(dot(w, w))]; };
  if (q.type === 'plane') return Math.abs(dot(sub(p, q.o), q.n));
  if (q.type === 'sphere') return Math.abs(Math.sqrt(dot(sub(p, q.c), sub(p, q.c))) - q.r);
  if (q.type === 'cylinder') return Math.abs(axial(sub(p, q.o), q.d)[1] - q.r);
  if (q.type === 'cone') { const [h, rho] = axial(sub(p, q.o), q.d); return Math.abs((rho - h * q.k) / Math.sqrt(1 + q.k * q.k)); }
  const [h, rho] = axial(sub(p, q.c), q.d); return Math.abs(Math.hypot(rho - q.R, h) - q.r);
};
let fxCount = 0, surfChecked = 0;
for (const name of Object.keys(expected).filter((n) => !n.startsWith('patch') && !n.startsWith('reader_only'))) {
  let r; try { r = await readFx(name); } catch (e) { ok(false, 'STEP fixture reads: ' + name, e.message); continue; }
  fxCount++;
  const e = expected[name];
  let vol = 0, allClosed = true, faces = 0, tableOk = true;
  for (const sd of r.solids) {
    vol += volOf(sd.positions, sd.indices); allClosed = allClosed && closedDir(sd.indices); faces += sd.faces;
    tableOk = tableOk && sd.surfs.length === sd.faces && sd.triFace.length === sd.indices.length / 3 && sd.triFace.every((f) => f < sd.faces) && sd.indices.every((i) => i < sd.positions.length / 3);
    for (let t = 0; t < sd.triFace.length; t++) { const q = sd.surfs[sd.triFace[t]]; if (!q) continue; for (let k = 0; k < 3; k++) { const i = sd.indices[t * 3 + k] * 3; if (sdist(q, [sd.positions[i], sd.positions[i + 1], sd.positions[i + 2]]) > 1e-6) tableOk = false; surfChecked++; } }
  }
  ok(allClosed, 'STEP ' + name + ': every solid closed and manifold (each edge once per direction)');
  ok(Math.abs(vol - e.volume) <= 1e-3 * e.volume, 'STEP ' + name + ': mesh volume ' + vol.toFixed(2) + ' equals the analytic ' + e.volume.toFixed(2) + ' within 1e-3');
  ok(faces === e.faces, 'STEP ' + name + ': ' + faces + ' faces of ' + e.faces);
  ok(tableOk, 'STEP ' + name + ': face table consistent, every corner of a face lies on its exact surface (1e-6 mm)');
  // PartCraft's own functions take it as it is
  const read = MI.meshFromStep({ ...r, notes: [] }), fixed = MI.sealedMesh(read);
  ok(fixed.report.closed && fixed.report.openEdges === 0 && fixed.report.holesFilled === 0, 'STEP ' + name + ': sealedMesh: closed, nothing repaired');
  const enc = MI.encodeMesh(fixed), dec = MI.decodeMesh(enc);
  ok(dec.indices.length === fixed.indices.length && (!!dec.round) === (!!fixed.round), 'STEP ' + name + ': the kept mesh decodes' + (fixed.round ? ' with its exact surfaces (' + fixed.round.surfs.length + ')' : ''));
}
ok(fxCount === 11, 'STEP fixtures read: ' + fxCount);
ok(surfChecked > 1000, 'STEP: ' + surfChecked + ' corners checked against their exact surfaces');
{
  const a = await readFx('plate_ap214_mm'), b = await readFx('plate_ap214_inch');
  const bb = (r) => { const P = r.solids[0].positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); } return hi.map((x, k) => x - lo[k]); };
  ok(bb(b).every((x, k) => Math.abs(x - bb(a)[k]) < 1e-6) && Math.abs(bb(b)[0] - 120) < 1e-6, 'STEP inch part: converted to millimetres, 120 x 80 x 8 like the mm file: ' + bb(b).map((x) => x.toFixed(3)).join(' x '));
  const asm = await readFx('assembly');
  ok(asm.solids.length === 2 && asm.counts.solids === 2, 'STEP assembly: two solids, each placed');
  const two = await readFx('assembly_two_level');
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const sd of two.solids) for (let i = 0; i < sd.positions.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], sd.positions[i + k]); hi[k] = Math.max(hi[k], sd.positions[i + k]); }
  const want = [-10, 0, 0, 110, 40, 53];
  ok(two.solids.length === 2 && [...lo, ...hi].every((x, k) => Math.abs(x - want[k]) < 1e-6) && Math.abs(two.solids.reduce((s, x) => s + volOf(x.positions, x.indices), 0) - 4800) < 5, 'STEP two-level assembly: two copies placed through both levels, extent ' + [...lo, ...hi].map((x) => +x.toFixed(4)).join(' '));
  const mi = await readFx('mapped_items');
  ok(mi.solids.length === 2 && mi.counts.solids === 1, 'STEP mapped items: one part, two placed copies');
  const col = await readFx('plate_coloured');
  const c0 = col.solids[0];
  ok(c0.colour && c0.colour.join() === '0.8,0.1,0.1' && c0.faceColours.filter(Boolean).length === 1 && c0.faceColours.find(Boolean).join() === '0.1,0.2,0.9' && col.counts.coloured === 1, 'STEP colours: the body colour and one face colour are in the importer output');
  const cone = await readFx('block_with_void');
  ok(cone.solids.length === 1 && Math.abs(volOf(cone.solids[0].positions, cone.solids[0].indices) - expected.block_with_void.volume) < 1, 'STEP block with a void: the cavity shell is inward, the volume is the block minus the cavity');
}
// refusals: a plain sentence, never an uncaught fault, never an empty part
{
  const wrap = (body) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('t'),'2;1');", "FILE_NAME('t','2026-12-01T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 }'));", 'ENDSEC;', 'DATA;', body, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n'));
  const api = { url: (p) => path.join(here, '../../addons/steel-files', p), t: T, ui: null, jobs: null };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => ({ arrayBuffer: async () => { const b = fs.readFileSync(String(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  const asFile = (bytes, name) => ({ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) });
  const refuse = async (what, bytes, code) => {
    let msg = null; try { await toPartResult(api, asFile(new Uint8Array(bytes), 'x.stp')); } catch (e) { msg = e.message; }
    ok(msg === T(code), 'STEP refusal, ' + what + ': "' + msg + '"');
    ok(msg && /^[A-Z][^\n]*\.$/.test(msg) && !/undefined|TypeError|\{/.test(msg), 'STEP refusal, ' + what + ': one plain sentence');
  };
  await refuse('a self-referencing solid (#1=MANIFOLD_SOLID_BREP(\'\',#1);)', wrap("#1=MANIFOLD_SOLID_BREP('',#1);"), 'steel.step.err.nobodies');
  await refuse('a self-referencing shell (#2=CLOSED_SHELL)', wrap("#2=CLOSED_SHELL('',(#2,#2));"), 'steel.step.err.nobodies');
  await refuse('no geometry at all', wrap("#1=CARTESIAN_POINT('',(0.,0.,0.));"), 'steel.step.err.nobodies');
  await refuse('text that is not STEP', new TextEncoder().encode('this is not a STEP file'), 'steel.step.err.notstep');
  await refuse('an empty file', new Uint8Array(0), 'steel.step.err.notstep');
  await refuse('surfaces only (a patch)', new Uint8Array(fs.readFileSync(path.join(SFX, 'patch_sphere.stp'))), 'steel.step.err.surfaces');
  const cut = new Uint8Array(fs.readFileSync(path.join(SFX, 'plate_ap214_mm.stp'))); 
  let cutMsg = null, cutOk = false; try { await toPartResult(api, asFile(cut.slice(0, cut.length >> 1), 'x.stp')); cutOk = true; } catch (e) { cutMsg = e.message; }
  ok(cutOk || /^[A-Z][^\n]*\.$/.test(cutMsg), 'STEP a truncated file: ' + (cutOk ? 'read what was there' : '"' + cutMsg + '"'));
  // the importer's answer through main.js, without a worker (api.jobs absent) and through the host's jobs.run on the page (no Worker in Node)
  const viaDirect = await toPartResult(api, asFile(new Uint8Array(fs.readFileSync(path.join(SFX, 'plate_coloured.stp'))), 'c.stp'));
  ok(viaDirect.partcraft.solids.length === 1 && viaDirect.partcraft.solids[0].colour && !viaDirect.noteTexts.some((x) => /not keep/.test(x)), 'STEP importer answer: a solid with its colour, no note that colours are dropped: ' + JSON.stringify(viaDirect.noteTexts));
  const jobs = jobsHost((p) => new URL('../../addons/steel-files/' + p, import.meta.url).href);
  const viaJobs = await toPartResult({ ...api, jobs }, asFile(new Uint8Array(fs.readFileSync(path.join(SFX, 'assembly.stp'))), 'a.stp'));
  ok(viaJobs.partcraft.solids.length === 2, 'STEP through api.jobs.run (the add-on contract): two solids');
  globalThis.fetch = realFetch;
}
{
  // no solid closes at any tolerance: a plain refusal, not a broken solid (an open shell flagged as a solid is meshed 10 and 100 times coarser first)
  const r = await readFx('plate_rounded'); ok(r.solids.length === 1 && r.skipped.length === 0, 'STEP rounded plate: no body left out');
}
{
  // sealedMesh sees what is wrong with a mesh and repairs nothing: a missing triangle, a doubled one, one turned round
  const r = await readFx('plate_ap214_mm'), sd = r.solids[0];
  const mk = (I) => MI.sealedMesh({ positions: sd.positions, indices: I });
  const base = mk(sd.indices).report;
  ok(base.closed && base.shells === 1, 'sealedMesh: the plate is closed, one shell');
  const cut = mk(sd.indices.slice(3)).report;
  ok(!cut.closed && cut.openEdges === 3 && cut.holesFilled === 0, 'sealedMesh: one triangle missing = 3 open edges, nothing filled: ' + JSON.stringify({ open: cut.openEdges }));
  const dup = new Uint32Array(sd.indices.length + 3); dup.set(sd.indices); dup.set(sd.indices.slice(0, 3), sd.indices.length);
  ok(mk(dup).report.nonManifold === 3, 'sealedMesh: a doubled triangle = 3 non-manifold edges');
  const turned = Uint32Array.from(sd.indices); { const x = turned[1]; turned[1] = turned[2]; turned[2] = x; }
  ok(!mk(turned).report.closed, 'sealedMesh: one triangle turned round is not closed');
}

const { default: ManifoldModule } = await import('../../public_html/assets/vendor/manifold-3d/current/manifold.js');
const M = await ManifoldModule(); M.setup();
// ---- PartCraft keeps names and colours (0.2.1): the import feature's `solids` and `fcol`, the kernel's triStyle, save and reopen, an old file, the batch
{
  const APP = path.join(here, '../../public_html/assets/apps/partcraft/dev/');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
  const read = await readFx('assembly_coloured');
  const mesh = MI.meshFromStep({ ...read, notes: [] }), fixed = MI.sealedMesh(mesh), sty = MI.stepStyles(mesh.step);
  ok(sty && sty.solids.length === 2 && sty.solids[0].name === 'A' && sty.solids[0].colour === '#cc1a1a' && !sty.solids[1].colour && sty.solids[1].name === 'B', 'names and colours: stepStyles gives A red and B with no body colour: ' + JSON.stringify(sty && sty.solids));
  ok(sty.fcol && sty.fcol.p.join() === '#1a33e6,#1ab333' && sty.fcol.r.reduce((n, x, i) => (i % 2 ? n : n + x), 0) === fixed.indices.length / 3, 'names and colours: per-face colours as a palette and one run list over every triangle: ' + JSON.stringify(sty.fcol && sty.fcol.p));
  const build = (part) => KR.regenerate(part, M);
  const mk = (withStyles, name = 'asm') => { const part = PC.newPart(name); PC.addFeature(part, 'import', { file: 'assembly_coloured.stp', mesh: MI.encodeMesh(fixed), units: 'mm', up: 'z', op: 'add', report: fixed.report, ...(withStyles ? { solids: sty.solids, fcol: sty.fcol } : {}) }); return part; };
  const plain = build(mk(false)), part = mk(true), r = build(part);
  ok(r.results.get('f1').status === 'ok' && plain.results.get('f1').status === 'ok', 'names and colours: both builds ok');
  ok(!plain.mesh.triStyle && !plain.bodies, 'no names or colours: the build is as before (no triStyle, no body list)');
  ok(Math.abs(r.stats.volume - plain.stats.volume) < 1e-6 && r.mesh.indices.length === plain.mesh.indices.length && r.faces.length === plain.faces.length && r.faces.map((x) => x.name).sort().join() === plain.faces.map((x) => x.name).sort().join(), 'names and colours: the same solid and the same face names as without them: volume ' + r.stats.volume.toFixed(3) + ', ' + r.faces.length + ' faces');
  ok(r.mesh.styles && r.mesh.triStyle && r.mesh.triStyle.length === r.mesh.indices.length / 3 && !r.mesh.triStyle.includes(-1), 'kernel: every triangle says its style: ' + JSON.stringify(r.mesh.styles));
  const cnt = {}; for (const k of r.mesh.triStyle) { const st = r.mesh.styles[k], key = st.body + ':' + (st.colour || '-'); cnt[key] = (cnt[key] || 0) + 1; }
  ok(cnt['0:#cc1a1a'] === 12 && cnt['1:#1ab333'] > 0 && cnt['1:#1a33e6'] > 0 && cnt['1:-'] > 0 && Object.keys(cnt).length === 4, 'kernel: A all red (12 triangles); B in three parts, face colours and plain: ' + JSON.stringify(cnt));
  ok(r.bodies && r.bodies.length === 2 && r.bodies[0].id === 'f1' && r.bodies[1].id === 'f1:2' && r.bodies[0].name === 'A' && r.bodies[1].name === 'B' && r.bodies[0].colour === '#cc1a1a' && !r.bodies[1].colour, 'bodies list: f1 = A (red), f1:2 = B: ' + JSON.stringify((r.bodies || []).map((b) => [b.id, b.name, b.colour, +b.volume.toFixed(2)])));
  ok(Math.abs(r.bodies[0].volume + r.bodies[1].volume - 5685.84) < 8, 'bodies list: the two volumes add up to the file\'s 5685.84: ' + (r.bodies[0].volume + r.bodies[1].volume).toFixed(2));
  ok(BD.bodyLabel(part, 'f1') === 'A' && BD.bodyLabel(part, 'f1:2') === 'B' && BD.autoBodyLabel(part, 'f1:2') === 'B', 'the body list names them from the file, and a cleared rename goes back to the file\'s name');
  BD.setBodyName(part, 'f1:2', 'Bracket'); ok(BD.bodyLabel(part, 'f1:2') === 'Bracket' && part.bodyInfo['f1:2'].name === 'Bracket', 'a body can be renamed through bodyInfo');
  BD.setBodyName(part, 'f1:2', ''); ok(!part.bodyInfo, 'a cleared rename leaves nothing in bodyInfo');
  // a cut and a pattern later in the history: the colour stays on the imported triangles, the new faces are plain
  {
    const withCut = mk(true);
    const g = M.Manifold.cube([30, 30, 30]).translate([-5, -2, -31]).getMesh();
    PC.addFeature(withCut, 'import', { file: 'tool', mesh: MI.encodeMesh({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }), units: 'mm', up: 'y', op: 'cut' });
    const rc = build(withCut);
    const cc = {}; for (const k of rc.mesh.triStyle) cc[k] = (cc[k] || 0) + 1;
    ok(rc.results.get('f2').status === 'ok' && rc.stats.volume < r.stats.volume - 100 && rc.mesh.styles && cc[-1] > 0 && Object.keys(cc).length > 2, 'a later cut: the part builds, the cut\'s own faces have no colour (' + cc[-1] + ' triangles), the file\'s colours stay on the rest: volume ' + rc.stats.volume.toFixed(1));
    const rr = build(withCut);
    ok(rr.mesh.triStyle.join() === rc.mesh.triStyle.join(), 'a later cut: a repeated build (checkpoints) gives the same colours');
  }
  // save and reopen
  BD.setBodyName(part, 'f1', 'Base block');
  const json = PC.toJSON(part), back = PC.readPart(JSON.parse(json));
  const f = back.features[0];
  ok(f.solids && f.solids.length === 2 && f.solids[0].colour === '#cc1a1a' && f.fcol && f.fcol.p.length === 2 && back.bodyInfo['f1'].name === 'Base block', 'save and reopen: solids, fcol and a renamed body come back: ' + Object.keys(f).join(','));
  const r2 = build(back);
  ok(JSON.stringify(r2.mesh.styles) === JSON.stringify(r.mesh.styles) && r2.mesh.triStyle.join() === r.mesh.triStyle.join() && r2.bodies.length === 2, 'save and reopen: the rebuild gives the same styles on the same triangles');
  const r3 = build(back);   // the mesh kernel's checkpoints: a second build of the same part
  ok(r3.mesh.styles && r3.mesh.triStyle.join() === r.mesh.triStyle.join(), 'a repeated rebuild keeps them');
  // a damaged file: the colours are dropped, the body opens as before
  const bad = JSON.parse(json); bad.features[0].solids[0].tris += 1;
  const rb = PC.readPart(bad).features[0];
  ok(!rb.solids && !rb.fcol && rb.mesh, 'damaged names (a count that is not the mesh\'s): dropped, the body still opens');
  const bad2 = JSON.parse(json); bad2.features[0].solids[0].colour = 'red'; bad2.features[0].fcol.r[1] = 99;
  const rb2 = PC.readPart(bad2).features[0];
  ok(rb2.solids && !rb2.solids[0].colour && !rb2.fcol, 'a colour that is not #rrggbb and a palette index out of range: dropped one by one');
  // an older saved part: no names, no colours, opens as before
  const oldJson = fs.readFileSync(path.join(FX, 'part_import_old.partcraft.json'), 'utf8');
  const oldPart = PC.readPart(JSON.parse(oldJson));
  const ro = build(oldPart);
  ok(!oldPart.features[0].solids && !oldPart.features[0].fcol && ro.results.get('f1').status === 'ok' && !ro.mesh.triStyle && !ro.bodies && Math.abs(ro.stats.volume - 5685.84) < 8, 'an older saved part (written by the previous build): opens, builds, no styles, volume ' + ro.stats.volume.toFixed(2));
  { const again = PC.toJSON(oldPart); ok(!/"solids"|"fcol"|bodyInfo/.test(again) && PC.toJSON(PC.readPart(JSON.parse(again))) === again, 'an older saved part: written and read again without any new field, stable'); }
  ok(PC.toJSON(PC.readPart(JSON.parse(PC.toJSON(back)))) === PC.toJSON(back), 'a part with names and colours: written, read and written again, identical');
  // add-on off (this app's own reader gives no colours): nothing is written
  const off = MI.stepStyles({ solids: [{ name: '', colour: null, faceColours: [], indices: new Uint32Array(3), triFace: new Uint32Array(1) }] });
  ok(off === null, 'a read with no names and no colours gives no styles');
}
// ---- the multi-file STEP open through the add-on (step-batch.js openMany with the importer)
{
  const api = { url: (p) => path.join(here, '../../addons/steel-files', p), t: T, ui: null, jobs: null };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => ({ arrayBuffer: async () => { const b = fs.readFileSync(String(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
  const asFile = (bytes, name) => ({ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) });
  const bytesOf = (n) => new Uint8Array(fs.readFileSync(path.join(SFX, n)));
  const bad = new TextEncoder().encode('this is not a STEP file');
  const inputs = (list) => list.map(([name, b]) => ({ name, size: b.length, bytes: async () => b }));
  const viaAddon = async (name, bytes) => toPartResult(api, asFile(bytes, name.split('/').pop()));
  const seen = [];
  const out = await SB.openMany(inputs([['one.stp', bytesOf('assembly_coloured.stp')], ['broken.stp', bad], ['three.stp', bytesOf('plate_ap214_mm.stp')]]), { addon: viaAddon, pause: async () => {}, onProgress: (e) => seen.push(e.phase + (e.name ? ':' + e.name : '')) });
  const [a, b, c] = out.results;
  ok(a.status === 'opened' && b.status === 'failed' && c.status === 'opened' && out.counts.files === 3 && out.counts.opened === 2 && out.counts.failed === 1 && out.counts.parts === 2, 'batch through the add-on: 3 files, 2 opened, 1 refused, 2 parts: ' + JSON.stringify(out.counts));
  ok(b.why && b.why.text === T('steel.step.err.notstep') && /^[A-Z][^\n]*\.$/.test(b.why.text), 'batch: the bad file\'s reason is the importer\'s plain sentence: "' + (b.why && b.why.text) + '"');
  ok(seen.join() === 'start,reading:one.stp,read:one.stp,reading:broken.stp,read:broken.stp,reading:three.stp,read:three.stp,done', 'batch: one file after another, in order');
  const asm = out.asm, parts = Object.values(asm.parts);
  ok(asm.instances.length === 2 && parts.length === 2, 'batch: one part and one instance per opened file');
  const pf = parts[0].part.features[0], pb = PC.readPart(parts[0].part);
  ok(pf.mesh && pf.solids && pf.solids.length === 2 && pf.solids[0].colour === '#cc1a1a' && pb.features[0].fcol, 'batch: the part keeps the file\'s names and colours: ' + JSON.stringify(pf.solids));
  ok(!parts[1].part.features[0].solids || parts[1].part.features[0].solids.every((x) => !x.colour), 'batch: a file with no colour keeps none');
  const rb = KR.regenerate(PC.readPart(parts[0].part), M);
  ok(rb.results.get(pf.id).status === 'ok' && Math.abs(rb.stats.volume - 5685.84) < 8 && rb.mesh.triStyle, 'batch: the part builds, volume ' + rb.stats.volume.toFixed(2));
  // Stop on the busy card: the file being read and the files after it are left
  const asked = [];
  const stopAt = async (name, bytes) => { asked.push(name); if (name === 'two.stp') throw Object.assign(new Error(T('steel.step.err.stopped')), { stopped: true }); return toPartResult(api, asFile(bytes, name)); };
  const out2 = await SB.openMany(inputs([['one.stp', bytesOf('plate_ap214_mm.stp')], ['two.stp', bytesOf('assembly.stp')], ['three.stp', bytesOf('plate_ap214_mm.stp')]]), { addon: stopAt, pause: async () => {} });
  ok(out2.stopped === true && asked.join() === 'one.stp,two.stp' && out2.results.length === 2 && out2.results[0].status === 'opened' && out2.results[1].status === 'failed' && out2.results[1].why.text === T('steel.step.err.stopped') && out2.counts.parts === 1, 'batch: Stop on the busy card ends that file and the rest: asked ' + asked.join(' ') + ', ' + out2.results.map((x) => x.status).join('/'));
  // the dialog's Stop (shouldStop) between files
  let n = 0;
  const out3 = await SB.openMany(inputs([['one.stp', bytesOf('plate_ap214_mm.stp')], ['two.stp', bytesOf('assembly.stp')]]), { addon: viaAddon, pause: async () => {}, shouldStop: () => n++ >= 1 });
  ok(out3.results.length === 1 && out3.results[0].name === 'one.stp', 'batch: Stop in the dialog leaves the files not yet read');
  // no add-on: this app's own reader, as before
  const out4 = await SB.openMany(inputs([['one.stp', bytesOf('assembly.stp')], ['broken.stp', bad]]), { pause: async () => {} });
  ok(out4.results[0].status !== 'failed' && out4.results[1].status === 'failed' && out4.results[1].why.key && !out4.results[1].why.text && out4.counts.parts === 2, 'batch with no add-on: the app\'s own reader, a coded reason: ' + out4.results.map((x) => x.status + (x.why ? ':' + x.why.key : '')).join(' '));
  globalThis.fetch = realFetch;
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

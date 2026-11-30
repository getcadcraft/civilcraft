#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-iges-solid.mjs — cc-nurbs 0.9 SU.747c (session nurbs-s3-09, owner's order 2026-11-06): a solid written to IGES as ONE manifold solid B-rep
 * (186 -> 514 -> 510 -> 508 -> 504 -> 502) and read back as a solid. The structure is checked by a second, independent small parser written here
 * from IGES 5.3 § 4.49, 4.143-4.147 (pointer types, indexes in range, every edge used exactly twice once each way once the face-uses are applied).
 * No IGES reader of another program exists in this repo (the vendored OpenCascade exports only its STEP reader), so that is the limit of the proof.
 *   node tools/nurbs/test-iges-solid.mjs [--verbose]
 *
 * 0.12 KRN.1 phase 3 (session krn-phase3, 2026-11-24): a solid that carries its exact topology is written from it — true edge curves as 126s —
 * and read back to exact topology (sections 'IGES: exact solids …' below). ONE expected count of the first section changed with it: the
 * cylinder, 5 → 3 edges and 4 → 2 vertices (its two circles are whole now, the 0.9 writer cut each in two); the old counts are still
 * asserted, on the old path (`topology: false`), in 'IGES: the sewn-shell path'. And there IS another program's IGES reader here after all:
 * the test-only OpenCascade oracle of tools/partcraft-test/venv (python, OCP.IGESControl); it is run on every gate file when present.
 */
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as N from '../../lib/nurbs/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, failN = 0;
const ok = (c, m, x = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m + (x ? ' — ' + x : '')); } else { failN++; console.log('  FAIL ' + m + (x ? ' — ' + x : '')); } };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const code = (f) => { try { f(); return null; } catch (e) { return e && e.code ? e.code : String(e); } };
const f4 = (x) => (Math.round(x * 1e4) / 1e4).toString();
const log = (m) => console.log('  ' + m);
const section = (n) => console.log('== ' + n);
const mod = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await (mod.default || mod)(); M.setup();
const { solid: B, blend: BL } = N;

/** An independent reader of the topology part of an IGES file: DE number → { type, form, P (strings) }. */
function parse(text) {
  const L = text.split('\n').filter((l) => l.length >= 73), sec = { D: [], P: [] };
  for (const l of L) if (sec[l[72]]) sec[l[72]].push(l);
  const out = new Map();
  for (let k = 0; k + 1 < sec.D.length; k += 2) {
    const a = sec.D[k], b = sec.D[k + 1], type = +a.slice(0, 8), ptr = +a.slice(8, 16), cnt = +b.slice(24, 32), form = +b.slice(32, 40);
    const body = sec.P.slice(ptr - 1, ptr - 1 + cnt).map((l) => l.slice(0, 64)).join('');
    const P = body.replace(/;\s*$/, '').split(',').map((x) => x.trim());
    out.set(k + 1, { type, form, P, status: a.slice(64, 72) });
  }
  return out;
}
function check(text, label, expect) {
  const E = parse(text), by = (t) => [...E.entries()].filter(([, e]) => e.type === t);
  const msbo = by(186), shells = by(514), faces = by(510), loops = by(508), els = by(504), vls = by(502);
  ok(msbo.length === 1 && shells.length === 1 && els.length === 1 && vls.length === 1, label + ': one 186, one 514, one 504, one 502', [msbo, shells, els, vls].map((x) => x.length).join('/'));
  ok(msbo[0][1].P[1] == shells[0][0] && msbo[0][1].P[2] === '1' && msbo[0][1].P[3] === '0', label + ': 186 points at the shell, orientation true, no voids');
  ok(shells[0][1].form === 1, label + ': the shell is form 1 (closed)');
  ok(faces.length === expect.faces && faces.every(([, e]) => e.form === 1), label + ': ' + expect.faces + ' faces, all form 1', String(faces.length));
  const nF = +shells[0][1].P[1];
  ok(nF === faces.length, label + ': the shell lists every face');
  const nE = +els[0][1].P[1], nV = +vls[0][1].P[1];
  ok(nE === expect.edges && nV === expect.verts, label + ': ' + nV + ' vertices, ' + nE + ' edges');
  // pointers: loop -> edge list; face -> 128 and 508s; edge list -> 126 and 502, indexes in range
  let good = true;
  const use = Array.from({ length: nE }, () => [0, 0]);
  const flipOf = new Map(shells[0][1].P.slice(2).map((x, i, a) => (i % 2 === 0 ? [+x, a[i + 1] === '1'] : null)).filter(Boolean));
  for (const [de, f] of faces) {
    const s = E.get(+f.P[1]); if (!s || s.type !== 128) good = false;
    const nl = +f.P[2];
    for (let k = 0; k < nl; k++) {
      const l = E.get(+f.P[4 + k]); if (!l || l.type !== 508 || l.form !== 1) { good = false; continue; }
      const n = +l.P[1];
      for (let j = 0; j < n; j++) {
        const [t, ed, ndx, of, kk] = l.P.slice(2 + 5 * j, 7 + 5 * j).map(Number);
        if (t !== 0 || ed !== els[0][0] || ndx < 1 || ndx > nE || kk !== 0) { good = false; continue; }
        // the effective direction: the loop's flag, turned round when the shell uses this face reversed
        const eff = flipOf.get(de) ? !!of : !of;
        use[ndx - 1][eff ? 0 : 1]++;
      }
    }
  }
  ok(good, label + ': every pointer lands on the entity the spec names, every index is in range');
  ok(use.every(([a, b]) => a === 1 && b === 1), label + ': every edge is used twice, once each way (face-uses applied)');
  let curvesOk = true;
  for (let i = 0; i < nE; i++) {
    const [c, sv, sx, tv, tx] = els[0][1].P.slice(2 + 5 * i, 7 + 5 * i).map(Number);
    const ce = E.get(c);
    if (!ce || ce.type !== 126 || sv !== vls[0][0] || tv !== vls[0][0] || sx < 1 || sx > nV || tx < 1 || tx > nV) curvesOk = false;
  }
  ok(curvesOk, label + ': every edge has a 126 curve and two vertex indexes in the vertex list');
  ok(els[0][1].status.slice(2, 4) === '01' && els[0][1].status.slice(6, 8) === '01' && vls[0][1].status.slice(2, 4) === '01', label + ': 502 and 504 are physically dependent, 504 hierarchy 01');
  const euler = nV - nE + nF - (loops.length - nF);
  ok(euler === expect.euler, label + ': V − E + F − (loops − F) = ' + expect.euler, String(euler));
}

const volOf = (d) => B.sew(B.facesOf(d, B.solids(d)[0].id)).volume;
const cases = [];
{ const r = B.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [100, 60, 40] }); cases.push(['box', r.doc, { faces: 6, edges: 12, verts: 8, euler: 2 }]); }
{ const r = B.cylinder(N.doc.newDoc(), { radius: 20, height: 50 }); cases.push(['cylinder', r.doc, { faces: 3, edges: 3, verts: 2, euler: 2 }, { faces: 3, edges: 5, verts: 4, euler: 2 }]); }
{ const r = B.sphere(N.doc.newDoc(), { radius: 25 }); cases.push(['sphere', r.doc, { faces: 1, edges: 1, verts: 2, euler: 2 }]); }
{
  const b = B.box(N.doc.newDoc(), { corner: [0, 0, 0], size: [100, 60, 40] }), f = B.solid(b.doc, b.id).faces;
  const r = BL.fillet(M, b.doc, b.id, f[1], f[2], { radius: 5 });
  cases.push(['filleted box', r.doc, { faces: 7, edges: 15, verts: 10, euler: 2 }]);
}
{
  let d = N.doc.newDoc(); const b = B.box(d, { corner: [0, 0, 0], size: [100, 60, 40] }); d = b.doc;
  const c = B.cylinder(d, { base: [50, 30, -10], radius: 15, height: 60 }); d = c.doc;
  const r = B.boolean(M, d, b.id, c.id, 'subtract', {});
  cases.push(['box - cylinder', r.doc, { faces: 7, edges: 17, verts: 12, euler: 0 }]);
}

section('IGES: a solid as one 186');
for (const [label, doc, ex] of cases) {
  const t0 = Date.now();
  const rep = N.iges.writeIgesReport(doc, { time: '2026-11-06T00:00:00' });
  const s = rep.solids[0];
  ok(s && s.closed, label + ': written as one manifold solid B-rep', JSON.stringify(s));
  if (!s || !s.closed) continue;
  check(rep.text, label, ex);
  const back = N.iges.readIges(rep.text), bs = B.solids(back);
  const v0 = volOf(doc), sw = bs.length ? B.sew(B.facesOf(back, bs[0].id)) : null;
  ok(bs.length === 1 && bs[0].faces.length === s.faces && sw.closed, label + ': read back as one solid of ' + s.faces + ' faces that closes', sw ? String(sw.closed) : 'none');
  ok(sw && rel(sw.volume, v0) < 1e-3, label + ': same volume within 0.1 %', sw ? f4(sw.volume) + ' vs ' + f4(v0) : '');
  ok(back.items.length === doc.items.length, label + ': no stray curves or surfaces read beside the solid', back.items.length + ' items');
  log(label + ': V ' + s.vertices + ', E ' + s.edges + ', F ' + s.faces + ', read back ' + f4(sw.volume) + ' vs ' + f4(v0) + ', ' + rep.text.length + ' bytes, ' + (Date.now() - t0) + ' ms');
}
{
  // a second pass: the file read back is written again and gives the same structure
  const [, doc] = cases[0];
  const again = N.iges.readIges(N.iges.writeIges(N.iges.readIges(N.iges.writeIges(doc, { time: '2026-11-06T00:00:00' })), { time: '2026-11-06T00:00:00' }));
  ok(B.solids(again).length === 1 && Math.abs(volOf(again) - 240000) < 1, 'write, read, write, read: one solid, 240 000 mm³ (box)');
}
section('IGES: other cases');
{
  // no solids: written as before (no 186), loose faces next to a solid stay surfaces
  let d = N.doc.newDoc(); d = N.doc.add(d, 'surface', N.construct.planarPatch([[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]])).doc;
  ok(!/^ {5}186/m.test(N.iges.writeIges(d)) && N.iges.readIges(N.iges.writeIges(d)).items.length === 1, 'no solids: written and read as before');
  const b = B.box(N.doc.newDoc(), { size: [10, 10, 10] });
  const both = { ...b.doc, items: [...b.doc.items, { id: 'loose', name: 'loose', kind: 'surface', surface: N.construct.planarPatch([[0, 0, 100], [10, 0, 100], [10, 10, 100], [0, 10, 100]]) }] };
  const back = N.iges.readIges(N.iges.writeIges(both));
  ok(back.items.length === 7 && B.solids(back).length === 1 && B.solids(back)[0].faces.length === 6, 'a solid and a loose face: 7 surfaces, one solid of 6');
  // a solid that does not close is written as faces, with the reason
  const open = { ...b.doc, solids: [] }; open.items = open.items.slice(0, 5);
  const o = N.iges.writeIgesReport({ ...open, solids: [{ id: 'b1', name: 'open', faces: open.items.map((i) => i.id) }] });
  ok(o.solids[0] && !o.solids[0].closed && o.solids[0].why, 'faces that do not close: no 186, the report says why', JSON.stringify(o.solids[0]));
  ok(N.iges.readIges(o.text).items.length === 5, 'the open faces are still written as surfaces');
}
{
  // untrusted files: cut at many places and with broken pointers never throws anything but NurbsError
  const txt = N.iges.writeIges(cases[0][1], { time: '2026-11-06T00:00:00' });
  let other = 0, thrown = 0;
  for (let cut = 300; cut < txt.length; cut += Math.floor(txt.length / 60)) { const c = code(() => N.iges.readIges(txt.slice(0, cut))); if (c) thrown++; if (c && !String(c).startsWith('nurbs.err.')) other++; }
  ok(other === 0, 'a truncated file gives a nurbs.err.* code or a result, nothing else', thrown + ' refused');
  // a loop that points at the wrong entity
  const lines = txt.split('\n'), P = lines.map((l, i) => [l, i]).filter(([l]) => l[72] === 'P');
  const bad = lines.slice(); const ix = P.find(([l]) => /^508,/.test(l.slice(0, 64).trim()));
  if (ix) { bad[ix[1]] = '508,3,0,9999,1,1,0;'.padEnd(72, ' ') + bad[ix[1]].slice(72); }
  const c = code(() => N.iges.readIges(bad.join('\n')));
  ok(c === null || String(c).startsWith('nurbs.err.'), 'a loop with a bad pointer: refused in words or skipped', String(c));
}
// >>> KRN3-APPEND

// ================================================================================================ 0.12 KRN.1 phase 3: true edge curves
const { analytic: AN, brep: BR } = N, PI = Math.PI;
const fD = (x) => +String(x).replace(/[Dd]/, 'E');
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The edges of a file's one 504, read here (not by iges.js): each edge's 126 (degree, control points, weights, knots) and its two 502 vertices. */
function edgesOf(text) {
  const E = parse(text), el = [...E.values()].find((e) => e.type === 504), vl = [...E.values()].find((e) => e.type === 502);
  const vx = (i) => [0, 1, 2].map((j) => fD(vl.P[2 + 3 * (i - 1) + j]));
  const out = [];
  for (let i = 0; i < +el.P[1]; i++) {
    const [c, , sv, , tv] = el.P.slice(2 + 5 * i, 7 + 5 * i).map(Number), P = E.get(c).P, K = +P[1], M = +P[2];
    const knots = P.slice(7, 7 + K + M + 2).map(fD), w = P.slice(7 + K + M + 2, 7 + K + M + 2 + K + 1).map(fD), at = 7 + K + M + 2 + K + 1;
    const cvs = Array.from({ length: K + 1 }, (_, k) => [0, 1, 2].map((j) => fD(P[at + 3 * k + j])));
    const v0 = fD(P[at + 3 * (K + 1)]), v1 = fD(P[at + 3 * (K + 1) + 1]);
    // a clamped curve (its first and last M + 1 knots are its two ends) starts at its first control point and ends at its last
    const clamped = knots.slice(0, M + 1).every((x) => x === v0) && knots.slice(-(M + 1)).every((x) => x === v1);
    out.push({ de: c, K, M, n: K + 1, poly: P[5] === '1', knots, w, cvs, cvAt: at, a: vx(sv), z: vx(tv), clamped, faces: [], seam: false, intsOk: /^\d+$/.test(el.P[1]) && /^\d+$/.test(vl.P[1]) && el.P.slice(2).every((x) => /^\d+$/.test(x)) });
  }
  // which faces (in the shell's order) use each edge; an edge used both ways by one face is that face's patch seam
  const sh = [...E.values()].find((e) => e.type === 514);
  for (let k = 0; k < +sh.P[1]; k++) {
    const f = E.get(+sh.P[2 + 2 * k]);
    for (let j = 0; j < +f.P[2]; j++) { const l = E.get(+f.P[4 + j]); for (let u = 0; u < +l.P[1]; u++) out[+l.P[4 + 5 * u] - 1].faces.push(k); }
  }
  for (const e of out) e.seam = e.faces.length === 2 && e.faces[0] === e.faces[1];
  return out;
}
/** A file with some tokens of one entity's parameters replaced by others OF THE SAME LENGTH (so no record moves): map(token, index) → new token | null. */
function retoken(text, de, map) {
  const lines = text.split('\n'), idx = lines.map((l, i) => i).filter((i) => lines[i][72] === 'P' && +lines[i].slice(64, 72) === de);
  const toks = idx.map((i) => lines[i].slice(0, 64)).join('').split(',');
  let changed = 0;
  const body = toks.map((t, i) => { const r = map(t.trim(), i); if (r == null) return t; if (r.length !== t.trim().length) throw new Error('retoken: length'); changed++; return t.replace(t.trim(), r); }).join(',');
  idx.forEach((i, j) => { lines[i] = body.slice(64 * j, 64 * j + 64) + lines[i].slice(64); });
  return { text: lines.join('\n'), changed };
}
const kindsOf = (br) => br.edges.map((e) => e.c.kind).sort().join();
const simpson = (f, a, b, n) => { let s = f(a) + f(b); for (let i = 1; i < n; i++) s += f(a + (b - a) * i / n) * (i % 2 ? 4 : 2); return s * (b - a) / n / 3; };

section('IGES: the sewn-shell path (topology: false) writes what 0.9 wrote');
for (const [label, doc, ex, exOld] of cases) {
  const rep = N.iges.writeIgesReport(doc, { time: '2026-11-06T00:00:00', topology: false }), s = rep.solids[0];
  ok(s && s.closed && s.curves === 'polyline' && !s.topology, label + ' (sewn shell): one 186, edge curves reported as polylines', JSON.stringify(s));
  if (!s || !s.closed) continue;
  check(rep.text, label + ' (sewn shell)', exOld || ex);
  const back = N.iges.readIgesReport(rep.text), bs = B.solids(back.doc), sw = bs.length ? B.sew(B.facesOf(back.doc, bs[0].id)) : null;
  ok(bs.length === 1 && sw && sw.closed && rel(sw.volume, volOf(doc)) < 1e-3, label + ' (sewn shell): read back as one solid that closes, same volume within 0.1 %', sw ? f4(sw.volume) : 'none');
  log(label + ' (sewn shell): read-back topology ' + back.solids[0].topology + (back.solids[0].fileWhy ? ' (file: ' + back.solids[0].fileWhy + ')' : '') + ', curves ' + back.solids[0].curves);
}
{
  // which path the first section's solids took, said by the report
  const how = cases.map(([label, doc]) => { const s = N.iges.writeIgesReport(doc, { time: '2026-11-06T00:00:00' }).solids[0]; return label + ':' + s.curves + (s.topologyWhy ? '(' + s.topologyWhy + ')' : ''); }).join(' ');
  // (the filleted box carries topology with a free-form face: written from it, its fitted edges as the B-splines they are)
  ok(how === 'box:exact cylinder:exact sphere:polyline(face_without_edges) filleted box:fitted box - cylinder:exact', 'the report says how each solid\'s edges were written, and why the whole sphere was not written from its topology', how);
  // the cylinder: its two circles whole (the wall's seam meets them at their own vertices), the seam a 2-point line
  const ce = edgesOf(N.iges.writeIges(cases[1][1], { time: '2026-11-06T00:00:00' })).map((e) => e.M + '/' + e.n + (e.poly ? '' : 'r') + (e.seam ? ' seam' : '')).sort().join(', ');
  ok(ce === '1/2 seam, 2/9r, 2/9r', 'cylinder: two whole circles of 9 weighted points, degree 2, and the wall\'s seam as a 2-point line', ce);
}

section('IGES: exact solids written from their topology (true edge curves as 126) and read back exact');
const GATE = [];
const gbox = (d, x, y, z, a, b, c) => B.box(d, { corner: [x, y, z], size: [a, b, c] });
const gcyl = (d, x, y, z, r, h, axis = [0, 0, 1]) => B.cylinder(d, { base: [x, y, z], radius: r, height: h, axis });
const gbool = (r, tool, op) => B.boolean(null, tool.doc, r.id, tool.id, op);   // null: no mesh engine — the exact path or nothing
const vu = 8 * simpson((p) => 36 * Math.cos(p) ** 2 * Math.sqrt(100 - 36 * Math.sin(p) ** 2), 0, PI / 2, 4000);   // two cylinders r 6, R 10 at right angles share 8 ∫ √(r² − x²) √(R² − x²) dx
const gate = [
  // [name, closed-form volume, its tolerance against the library's own measure, build, the topology's edge kinds, V − E + F − (L − F), faces that need their patch's seam]
  ['box', 100 * 60 * 40, 1e-9, () => gbox(N.doc.newDoc(), 0, 0, 0, 100, 60, 40), { line: 12 }, 2, 0],
  ['plate with 4 holes', 100 * 60 * 10 - 4 * PI * 16 * 10, 1e-9, () => { let r = gbox(N.doc.newDoc(), 0, 0, 0, 100, 60, 10); for (const [x, y] of [[15, 15], [85, 15], [85, 45], [15, 45]]) r = gbool(r, gcyl(r.doc, x, y, -5, 4, 20), 'subtract'); return r; }, { line: 12, circle: 8 }, -6, 4],
  ['tee (equal cylinders ∪)', 2 * PI * 100 * 100 - 16 / 3 * 1000, 1e-9, () => { const a = gcyl(N.doc.newDoc(), 0, 0, -50, 10, 100), b = gcyl(a.doc, -50, 0, 0, 10, 100, [1, 0, 0]); return B.boolean(null, b.doc, a.id, b.id, 'union'); }, { circle: 4, ellipse: 4 }, 2, 4],
  ['sphere − box (a cap)', PI * 25 * (3 * 15 - 5) / 3, 1e-9, () => { const a = gbox(N.doc.newDoc(), 0, 0, 0, 100, 60, 40), s = B.sphere(a.doc, { center: [50, 30, 30], radius: 15 }); return B.boolean(null, s.doc, s.id, a.id, 'subtract'); }, { circle: 1 }, 2, 1],
  ['cone ∩ box (a frustum)', PI * 10 / 3 * (100 + 10 * 20 / 3 + 400 / 9), 1e-9, () => { const a = B.cone(N.doc.newDoc(), { base: [0, 0, 0], radius: 10, height: 30 }); return gbool(a, gbox(a.doc, -50, -50, -10, 100, 100, 20), 'intersect'); }, { circle: 2 }, 2, 1],
  ['torus ∩ half space z > 4', 4 * PI * 30 * (25 * PI - (4 * Math.sqrt(84) + 100 * Math.asin(0.4)) / 2), 1e-9, () => { const a = B.torus(N.doc.newDoc(), { major: 30, minor: 10 }); return gbool(a, gbox(a.doc, -50, -50, 4, 100, 100, 20), 'intersect'); }, { circle: 2 }, 0, 1],
  ['cross hole r 6 through r 10', PI * 100 * 100 - vu, 1e-7, () => { const a = gcyl(N.doc.newDoc(), 0, 0, -50, 10, 100), b = gcyl(a.doc, -50, 0, 0, 6, 100, [1, 0, 0]); return gbool(a, b, 'subtract'); }, { circle: 2, ssi: 2 }, 0, 2],
];
const TMP = path.join(ROOT, 'tmp/iges-solid-test');
fs.mkdirSync(TMP, { recursive: true });
let plateText = null;
for (const [name, closedForm, formTol, build, kinds, euler, nSeams] of gate) {
  const t0 = performance.now();
  let r;
  try { r = build(); } catch (e) { ok(false, name + ': built', e.code || e.message); GATE.push({ name, expected: closedForm, fail: 'build' }); continue; }
  const br = B.solid(r.doc, r.id).brep, m = B.measure(r.doc, r.id);
  ok((r.report.method === 'exact' || r.report.exact === true) && !!m && rel(m.volume, closedForm) < formTol, name + ': an exact solid, its volume the closed form to ' + formTol.toExponential(0), m ? m.volume + ' vs ' + closedForm + ' rel ' + rel(m.volume, closedForm).toExponential(2) : 'no exact measure');
  if (!m) { GATE.push({ name, expected: closedForm, fail: 'not exact' }); continue; }
  const rep = N.iges.writeIgesReport(r.doc, { time: '2026-11-24T00:00:00' }), s = rep.solids[0];
  const cnt = (list) => { const o = {}; for (const k of list) o[k] = (o[k] || 0) + 1; return Object.keys(o).sort().map((k) => k + ' ' + o[k]).join(', '); };
  const want = cnt(Object.entries(kinds).flatMap(([k, v]) => Array(v).fill(k))), haveK = cnt(br.edges.map((e) => e.c.kind));
  ok(haveK === want, name + ': the solid\'s edges are ' + want, haveK);
  // the file's edges are the topology's, cut only where a face's patch seam crosses one: the same kinds, never fewer of any
  const gotK = s && s.edgeKinds ? Object.entries(s.edgeKinds).filter(([, v]) => v).map(([k, v]) => k + ' ' + v).join(', ') : '';
  ok(s && s.closed && s.topology === true && s.curves === 'exact' && Object.keys(s.edgeKinds).every((k) => (kinds[k] ? s.edgeKinds[k] >= kinds[k] : s.edgeKinds[k] === 0)), name + ': written from the topology, curves exact, no other kind of edge', JSON.stringify(s));
  if (!s || !s.topology) { GATE.push({ name, expected: closedForm, fail: 'not written from topology' }); continue; }
  ok(s.seams === nSeams && s.seamless === 0, name + ': ' + nSeams + ' face(s) on a closed patch, each with its patch\'s seam as an edge; none left without', 'seams ' + s.seams + ', without ' + s.seamless);
  check(rep.text, name, { faces: br.faces.length, edges: s.edges, verts: s.vertices, euler });
  // the file's own edge curves, read here
  const ed = edgesOf(rep.text);
  ok(ed.length && ed[0].intsOk, name + ': the 502 count and every 504 number are written as integers (no decimal point)');
  ok(ed.every((e) => !(e.M === 1 && e.n > 2)), name + ': no polyline (degree 1, more than 2 points) stands in for an edge', ed.map((e) => e.M + '/' + e.n).join(' '));
  let shapeOk = true, endOff = 0, onFaces = 0, onFit = 0;
  const nLine = ed.filter((e) => e.M === 1 && e.n === 2 && e.poly && !e.seam).length, nConic = ed.filter((e) => e.M === 2 && !e.poly && !e.seam).length, nCubic = ed.filter((e) => e.M === 3 && e.poly && !e.seam).length;
  ed.forEach((e) => {
    // a line: degree 1, 2 points, no weights; a circle or an ellipse piece: degree 2 with weights, at most 9 points (a whole turn); an ssi: its fitted cubic
    if (!((e.M === 1 && e.n === 2 && e.poly) || (e.M === 2 && !e.poly && e.n % 2 === 1 && e.n <= 9) || (e.M === 3 && e.poly && !e.seam)) || !e.clamped) shapeOk = false;
    endOff = Math.max(endOff, dist3(e.cvs[0], e.a), dist3(e.cvs[e.K], e.z));
    // the written curve itself (its numbers as they are in the file) against the surfaces of the faces it bounds, at 17 places
    const cv = { deg: e.M, knots: e.knots, cvs: e.cvs, w: e.poly ? null : e.w };
    for (let k = 0; k <= 16; k++) { const p = N.curve.point(cv, e.knots[0] + (e.knots.at(-1) - e.knots[0]) * k / 16); for (const fk of e.faces) { const d = AN.sdist(br.surfaces[br.faces[fk].s], p); if (e.M === 3) onFit = Math.max(onFit, d); else onFaces = Math.max(onFaces, d); } }
  });
  ok(shapeOk && ed.every((e) => e.faces.length === 2), name + ': a line is 2 points of degree 1, a conic piece a weighted degree 2 of at most 9 points, an ssi piece a cubic; all clamped', ed.map((e) => e.M + '/' + e.n + (e.seam ? 's' : '')).join(' '));
  ok(nLine === s.edgeKinds.line && nConic === s.edgeKinds.circle + s.edgeKinds.ellipse && nCubic === s.edgeKinds.ssi && ed.filter((e) => e.seam).length === s.seams, name + ': the file holds ' + nLine + ' line, ' + nConic + ' conic and ' + nCubic + ' fitted edge curves and ' + s.seams + ' seam(s), as reported');
  ok(endOff <= 1e-9, name + ': every edge curve starts and ends on its 502 vertices to 1e-9 mm', endOff.toExponential(1) + ' mm');
  ok(onFaces <= 1e-9, name + ': every line / circle / ellipse 126, as written, lies on both of its faces to 1e-9 mm', onFaces.toExponential(1) + ' mm');
  if (kinds.ssi) {
    ok(s.fitted === s.edgeKinds.ssi && s.fitDev > 0 && s.fitDev <= AN.FIT_TOL && onFit <= 2 * AN.FIT_TOL, name + ': the ssi edges are fitted cubics within analytic.FIT_TOL (1e-6 mm) of their formula, measured and reported', 'reported ' + s.fitDev.toExponential(2) + ' mm, measured here from the faces ' + onFit.toExponential(2) + ' mm');
    log(name + ': fitted ssi edges ' + s.fitted + ', largest distance from the formula ' + s.fitDev.toExponential(3) + ' mm (control points ' + ed.filter((e) => e.M === 3).map((e) => e.n).join(', ') + ')');
  } else ok(s.fitted === 0 && s.fitDev === 0, name + ': no fitted edge');
  // read back
  const t1 = performance.now(), rd = N.iges.readIgesReport(rep.text), ms = performance.now() - t1;
  const bs = B.solids(rd.doc), sb = bs[0], info = rd.solids[0], mb = sb ? B.measure(rd.doc, sb.id) : null, bb = sb && sb.brep;
  ok(bs.length === 1 && info && info.topology === 'file' && info.curves === 'exact' && info.fittedEdges === 0 && B.exactWhy(rd.doc, sb.id) === null, name + ': read back with the file\'s own topology, every edge exact', JSON.stringify(info));
  // (the seams are gone again; an edge cut where a seam crossed it stays cut: the same curves, more pieces)
  const uniq = (b0) => [...new Set(b0.edges.map((e) => e.c.kind))].sort().join();
  ok(!!bb && BR.check(bb).ok && uniq(bb) === uniq(br) && bb.edges.length === s.edges - s.seams && bb.faces.length === br.faces.length && BR.check(bb).genus === BR.check(br).genus && BR.check(bb).euler === BR.check(br).euler, name + ': the file\'s edges without its seams, the same kinds of curve, faces, genus and Euler number as the solid written', bb ? kindsOf(bb) : 'no topology');
  const e9 = mb ? rel(mb.volume, m.volume) : NaN;
  ok(!!mb && e9 < 1e-9, name + ': the same exact volume to 1e-9', mb ? mb.volume + ' vs ' + m.volume + ' rel ' + e9.toExponential(2) : 'no exact measure');
  ok(!!mb && rel(mb.area, m.area) < 1e-9, name + ': the same exact area to 1e-9', mb ? rel(mb.area, m.area).toExponential(2) : '');
  let dm = null; try { dm = B.mesh(rd.doc, sb.id).report; } catch (e) { dm = { why: e.code || e.message }; }
  ok(dm && dm.closed === true && rel(dm.volume, m.volume) < 0.02, name + ': the read-back solid\'s display mesh closes and holds the volume within 2 %', dm ? (dm.why || dm.joined + ' ' + f4(dm.volume)) : '');
  ok(rd.doc.items.length === B.solid(r.doc, r.id).faces.length, name + ': no stray curves or surfaces beside the solid', rd.doc.items.length + ' items');
  if (kinds.ssi) log(name + ': the fitted cubics were given back their formula on reading (largest distance of the file\'s curve from it, at 25 places: ' + info.upgradeOff.toExponential(2) + ' mm), so the volume is the formula\'s again; had they stayed fitted the solid would carry no exact measure at all (edge_fitted)');
  const file = path.join(TMP, name.replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '') + '.igs');
  fs.writeFileSync(file, rep.text);
  if (name === 'plate with 4 holes') plateText = rep.text;
  GATE.push({ name, expected: closedForm, written: m.volume, back: mb ? mb.volume : null, rel: e9, kinds: gotK.split(', ').filter((x) => !/ 0$/.test(x)).join(', '), method: info.topology + (info.relaid ? ', faces laid out again' : ''), ms: Math.round(performance.now() - t0), readMs: Math.round(ms), file, bytes: rep.text.length, faces: br.faces.length, seams: s.seams });
}

section('IGES: a file whose own topology does not hold is not taken as exact from the file');
if (plateText) {
  const E = parse(plateText), ed = edgesOf(plateText), vlDe = [...E.entries()].find(([, e]) => e.type === 502)[0];
  const top = ed.find((e) => e.M === 2 && e.cvs.every((q) => q[2] === 10));   // a hole's circle in the top face z = 10
  ok(!!top, 'the plate has a circle edge at z = 10 to move');
  const run = (label, text) => {
    let rd = null; const c = code(() => { rd = N.iges.readIgesReport(text); });
    const info = rd && rd.solids[0], sb = rd && B.solids(rd.doc)[0], mb = sb ? B.measure(rd.doc, sb.id) : null;
    ok((c === null || String(c).startsWith('nurbs.err.')) && (!info || !(info.topology === 'file' && info.curves === 'exact')), label + ': refused, or not read as the file\'s own exact topology', c || JSON.stringify(info));
    log(label + ': ' + (c || 'topology ' + info.topology + (info.fileWhy ? ' (file: ' + info.fileWhy + ')' : '') + ', curves ' + info.curves + ', exact measure ' + (mb ? 'yes, from the faces: ' + mb.volume : 'none')));
    return info;
  };
  if (top) {
    // the circle moved off its two faces (the plane z = 10 and the hole's cylinder end there): every control point's z, 10 → 9.5 and 10 → 9.9
    for (const [to, mm] of [['9.5', 0.5], ['9.9', 0.1]]) {
      const t = retoken(plateText, top.de, (tok, i) => (i >= top.cvAt && i < top.cvAt + 3 * top.n && (i - top.cvAt) % 3 === 2 && tok === '10.' ? to : null));
      ok(t.changed === top.n, 'tamper: ' + top.n + ' control points of one circle moved ' + mm + ' mm off its faces', String(t.changed));
      const info = run('an edge ' + mm + ' mm off its faces', t.text);
      // an edge kept from such a file is marked fitted with the distance measured, and the solid then carries no exact measure
      if (info && info.topology === 'file') { const rd = N.iges.readIges(t.text), sb = B.solids(rd)[0]; ok(info.curves === 'fitted' && info.fittedEdges === 1 && Math.abs(info.fitDev - mm) < 1e-6 && B.measure(rd, sb.id) === null && B.exactWhy(rd, sb.id) === 'edge_fitted', 'an edge ' + mm + ' mm off its faces: kept as ONE fitted edge with its measured distance, no exact measure (edge_fitted)', JSON.stringify(info)); }
    }
    // and the file as written, read the same way here: the file's topology
    { const same = N.iges.readIgesReport(plateText).solids[0]; ok(same.topology === 'file', 'the untouched file: the file\'s topology', same.topology); }
  }
  // a vertex moved off its edges (the first vertex's x, by 1 mm)
  { const P = E.get(vlDe).P, t = retoken(plateText, vlDe, (tok, i) => (i === 2 ? tok.replace(/\d/, (d) => String((+d + 1) % 10)) : null));
    ok(t.changed === 1 && P.length > 2, 'tamper: one vertex of the 502 moved');
    run('a vertex off its edges', t.text); }
  // an edge whose start-vertex pointer lands on a curve, not on the vertex list
  { const elDe = [...E.entries()].find(([, e]) => e.type === 504)[0], wrong = String([...E.entries()].find(([d, e]) => e.type === 126 && String(d).length === String(vlDe).length)[0]);
    const t = retoken(plateText, elDe, (tok, i) => (i === 3 ? wrong : null));
    ok(t.changed === 1, 'tamper: an edge\'s vertex-list pointer turned to a 126');
    run('a vertex pointer on the wrong entity', t.text); }
  // cut at many places: nothing but nurbs.err.* (the new reading path too)
  { let other = 0, thrown = 0;
    for (let cut = 300; cut < plateText.length; cut += Math.floor(plateText.length / 40)) { const c = code(() => N.iges.readIgesReport(plateText.slice(0, cut))); if (c) thrown++; if (c && !String(c).startsWith('nurbs.err.')) other++; }
    ok(other === 0, 'a truncated topology file gives a nurbs.err.* code or a result, nothing else', thrown + ' refused'); }
}

section('IGES: the gate files read by another program (the OpenCascade test oracle)');
{
  const PY = path.join(ROOT, 'tools/partcraft-test/venv/bin/python');
  const have = fs.existsSync(PY) && spawnSync(PY, ['-c', 'from OCP.IGESControl import IGESControl_Reader'], { encoding: 'utf8' }).status === 0;
  const SRC = `
import sys, json
from OCP.IGESControl import IGESControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID, TopAbs_SHELL, TopAbs_FACE
out = []
for p in sys.argv[1:]:
    r = IGESControl_Reader()
    if int(r.ReadFile(p)) != 1:
        out.append({'read': False}); continue
    r.TransferRoots(); sh = r.OneShape()
    if sh.IsNull():
        out.append({'read': True, 'null': True}); continue
    def n(kind):
        c = 0; ex = TopExp_Explorer(sh, kind)
        while ex.More(): c += 1; ex.Next()
        return c
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(sh, g)
    out.append({'read': True, 'valid': bool(BRepCheck_Analyzer(sh).IsValid()), 'solids': n(TopAbs_SOLID), 'shells': n(TopAbs_SHELL), 'faces': n(TopAbs_FACE), 'volume': g.Mass()})
print('RESULT ' + json.dumps(out))
`;
  const rows = GATE.filter((g) => g.file);
  if (!have) console.log('  note: the OpenCascade oracle (tools/partcraft-test/venv, OCP.IGESControl) is NOT available: no other program read these files');
  else {
    const t0 = performance.now(), py = spawnSync(PY, ['-c', SRC, ...rows.map((g) => g.file)], { encoding: 'utf8', timeout: 300000 });
    const line = (py.stdout || '').split('\n').find((l) => l.startsWith('RESULT '));
    const out = line ? JSON.parse(line.slice(7)) : [];
    ok(out.length === rows.length, 'the oracle read every gate file', (py.stderr || '').slice(-200));
    out.forEach((o, i) => {
      const g = rows[i], e = o.read && !o.null ? rel(o.volume, g.written) : NaN;
      g.oracle = { ...o, rel: e };
      ok(o.read && o.valid === true && o.solids === 1 && o.shells === 1, 'oracle: ' + g.name + ' is one valid solid of one shell', JSON.stringify(o));
      ok(o.faces === g.faces, 'oracle: ' + g.name + ' has the solid\'s ' + g.faces + ' faces', String(o.faces));
      // a gross check only: the file gives each face's surface as a 128 and each edge as a 3-D curve, with no parameter-space curves;
      // the oracle's volume is its own integral over its own laying of those edges on the patches (measured 2e-5 … 2e-3 here)
      ok(e < 1e-2, 'oracle: ' + g.name + ' volume within 1 % (gross check; the measured figure is in the table)', o.volume + ' vs ' + g.written + ' rel ' + e.toExponential(2));
    });
    log('oracle run: ' + Math.round(performance.now() - t0) + ' ms');
  }
  console.log('\n  gate (written from the topology → read back by iges.js; volumes in mm³):');
  for (const g of GATE) console.log('  | ' + [g.name, g.fail ? 'FAILED: ' + g.fail : g.expected, g.written, g.back, g.rel == null ? '' : g.rel.toExponential(2), g.kinds + (g.seams ? ' + ' + g.seams + ' seam' : ''), g.method, g.ms + ' ms', g.oracle ? 'oracle: ' + (g.oracle.valid ? 'valid' : 'NOT valid') + ', ' + g.oracle.solids + ' solid, ' + g.oracle.faces + ' faces, volume ' + g.oracle.volume + ' (rel ' + g.oracle.rel.toExponential(2) + ')' : 'oracle: not run'].join(' | ') + ' |');
  if (!process.argv.includes('--keep')) { for (const g of rows) fs.unlinkSync(g.file); try { fs.rmdirSync(TMP); } catch { /* not empty: left */ } }
}
// <<< KRN3-APPEND
console.log((failN ? 'FAILED — ' : '') + 'iges-solid: ' + pass + ' passed, ' + failN + ' failed');
process.exit(failN ? 1 : 0);

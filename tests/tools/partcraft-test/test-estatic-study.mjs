#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-estatic-study.mjs — 0.14 MW.429: the Electrostatic study of a section (estatic-study.js over estatic2d.js; phys-worker.js estaticSolve called
 * directly in Node, the page runs it in a compute worker). Known answers (textbook formulas, nothing taken from another program):
 *   plates (no edge field: insulated sides): C = eps0 w / d within 1 %, energy = C V^2 / 2, force on the upper plate = eps0 w V^2 / (2 d^2) within 3 %;
 *   coaxial pair, planar and as an axisymmetric length: C = 2 pi eps / ln(b/a) within 1 %, the field at the inner conductor V / (a ln(b/a)) within 3 % (planar), E r = V / ln(b/a) mid-length (axisymmetric);
 *   two layers in series: C = eps0 w / (d1/e1 + d2/e2); a floating conductor between plates: net charge 0, V = V0 / 2 for equal gaps;
 *   symmetry of the capacitance matrix; breakdown flagged; the file form round trip and its refusals.
 *   node tools/partcraft-test/test-estatic-study.mjs   (or runEstaticStudyTests() from a runner)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEV = path.join(HERE, '../../public_html/assets/apps/partcraft/dev/');

export async function runEstaticStudyTests({ ok, section }) {
  const I18N = await import(DEV + 'i18n.js');
  try { I18N.init({ strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) }); } catch { /* keys show instead */ }
  const ES = await import(DEV + 'estatic-study.js'), W = await import(DEV + 'phys-worker.js');
  const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
  const run = (loops, specs, o) => { const b = ES.buildJob(loops, specs, o); if (b.problems.length) throw new Error(b.problems.join('; ')); const r = W.estaticSolve(b.job); return { b, r, sum: ES.summarize(r, b.meta) }; };
  const kase = (id, p) => { const c = ES.buildCase(id, p), x = run(c.loops, c.specs, c.opts); return { c, ...x, vals: c.formulas.map((f) => ({ f, got: ES.measured(x.sum, f) })) }; };

  section('Electrostatic study: plates without the edge field (0.14 MW.429)');
  {
    const k = kase('plates'), v = Object.fromEntries(k.vals.map((q) => [q.f.key, q]));
    ok(rel(v.between.got, v.between.f.value) < 0.01, 'capacitance per metre within 1 % of eps0 w / d', `${v.between.got} vs ${v.between.f.value}`);
    ok(rel(v.energy.got, v.energy.f.value) < 0.01, 'energy = C V^2 / 2 within 1 %', `${v.energy.got} vs ${v.energy.f.value}`);
    ok(rel(v.energy.got, 0.5 * v.between.got * 100 * 100) < 1e-6, 'the energy from the field and from the matrix agree to rounding', `${v.energy.got} vs ${0.5 * v.between.got * 1e4}`);
    ok(rel(v.force.got, v.force.f.value) < 0.03, 'force on the upper plate within 3 % of eps0 w V^2 / (2 d^2)', `${v.force.got} vs ${v.force.f.value}`);
    const fy = k.sum.bodies[0].fy;
    ok(fy < 0 && Math.abs(k.sum.bodies[0].fx) < 1e-3 * Math.abs(fy), 'the upper plate is pulled down, no sideways force', JSON.stringify(k.sum.bodies[0]));
    const C = k.sum.C;
    ok(C.length === 2 && Math.abs(C[0][1] - C[1][0]) <= 1e-9 * Math.abs(C[0][0]), 'the capacitance matrix is symmetric', JSON.stringify(C));
    ok(Math.abs(C[0][0] + C[0][1]) < 1e-6 * C[0][0], 'with nothing else connected the rows sum to zero (charge is conserved)', JSON.stringify(C));
    const { nodes, tris } = k.r.mesh, mid = [];
    for (let e = 0; e < tris.length / 3; e++) { const cx = (nodes[2 * tris[3 * e]] + nodes[2 * tris[3 * e + 1]] + nodes[2 * tris[3 * e + 2]]) / 3, cy = (nodes[2 * tris[3 * e] + 1] + nodes[2 * tris[3 * e + 1] + 1] + nodes[2 * tris[3 * e + 2] + 1]) / 3; if (cx > 8e-3 && cx < 12e-3 && cy > 0.1e-3 && cy < 0.9e-3) mid.push(k.r.E.mag[e]); }
    ok(mid.length > 5 && mid.every((v) => Math.abs(v - 1e5) < 2e3), 'the field in the middle of the gap is V / d', `${mid.length} ${Math.min(...mid)} ${Math.max(...mid)}`);
    const dbl = kase('plates', { w: 20, gap: 1, volts: 100 }), d2 = ES.buildCase('plates', { w: 20, gap: 1, volts: 100 });
    const half = run(d2.loops, d2.specs, { ...d2.opts, depth: 500 });
    ok(rel(half.sum.C[0][0], dbl.sum.C[0][0] / 2) < 1e-9, 'a depth of 500 mm halves the capacitance of the metre', `${half.sum.C[0][0]} vs ${dbl.sum.C[0][0]}`);
  }

  section('Electrostatic study: plates with the edge field');
  {
    const k = kase('plates-edge'), v = k.vals.find((q) => q.f.key === 'between');
    ok(v.got > v.f.value && v.got < 1.4 * v.f.value, 'the edge field adds a few percent to the ideal value', `${v.got} vs ${v.f.value}`);
  }

  section('Electrostatic study: coaxial pair (planar and axisymmetric)');
  {
    for (const id of ['coax', 'coax-axi']) {
      const k = kase(id), self = k.vals.find((q) => q.f.key === 'self' || q.f.key === 'between'), pk = k.vals.find((q) => q.f.key === 'peak');
      ok(rel(self.got, self.f.value) < 0.01, id + ': capacitance within 1 % of 2 pi eps / ln(b/a)', `${self.got} vs ${self.f.value}`);
      if (id === 'coax') {
        ok(rel(pk.got, pk.f.value) < 0.03, id + ': the largest field within 3 % of V / (a ln(b/a))', `${pk.got} vs ${pk.f.value}`);
        ok(Math.abs(Math.hypot(...k.sum.peak.at) - 1) < 0.4, id + ': the largest field is at the inner conductor', JSON.stringify(k.sum.peak));
      } else {   // the axisymmetric length: E r = V / ln(b/a) along the middle of the length (the ends of a finite model have their own corner fields)
        const { nodes, tris } = k.r.mesh, lnr = Math.log(5), bad = []; let n = 0, sum = 0;
        for (let e = 0; e < tris.length / 3; e++) {
          const a3 = [tris[3 * e], tris[3 * e + 1], tris[3 * e + 2]], r = (nodes[2 * a3[0]] + nodes[2 * a3[1]] + nodes[2 * a3[2]]) / 3, z = (nodes[2 * a3[0] + 1] + nodes[2 * a3[1] + 1] + nodes[2 * a3[2] + 1]) / 3;
          if (z < 0.02 || z > 0.03 || r < 2e-3 || r > 4.6e-3) continue;
          n++; sum += k.r.E.mag[e] * r; if (Math.abs(k.r.E.mag[e] * r - 100 / lnr) > 0.1 * 100 / lnr) bad.push(e);
        }
        ok(n > 10 && bad.length === 0 && Math.abs(sum / n - 100 / lnr) < 0.02 * 100 / lnr, id + ': E r = V / ln(b/a) along the middle of the length: the mean within 2 %, every element within 10 %', `${n} ${bad.length} ${sum / n} ${100 / lnr}`);
        ok(k.sum.peak.at[0] <= 1.5, id + ': the largest field is at the inner conductor', JSON.stringify(k.sum.peak));
      }
    }
    const fine1 = ES.buildCase('coax'), a1 = run(fine1.loops, fine1.specs, { ...fine1.opts, fine: 1 }), a2 = run(fine1.loops, fine1.specs, { ...fine1.opts, fine: 2 });
    ok(rel(a2.sum.C[1][1], fine1.formulas[0].value) <= rel(a1.sum.C[1][1], fine1.formulas[0].value) + 1e-4, 'a finer mesh is not farther from the formula', `${a1.sum.C[1][1]} ${a2.sum.C[1][1]}`);
  }

  section('Electrostatic study: two layers, a floating conductor, breakdown');
  {
    const k = kase('layers'), v = k.vals[0];
    ok(rel(v.got, v.f.value) < 0.01, 'two dielectric layers in series: C within 1 % of eps0 w / (d1/e1 + d2/e2)', `${v.got} vs ${v.f.value}`);
    // a floating plate in the middle of an air gap (equal gaps): it sits at half the voltage, and carries no net charge
    const w = 20, g = 1, T = 2, rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const loops = [rect(0, -T, w, 0), rect(0, 2 * g + 0.5, w, 2 * g + 0.5 + T), rect(0, g, w, g + 0.5)], sp = ES.defaultSpecs(3);
    sp[0] = { ...sp[0], role: 'conductor', volts: 0 }; sp[1] = { ...sp[1], role: 'conductor', volts: 100 }; sp[2] = { ...sp[2], role: 'conductor', floating: true };
    const f = run(loops, sp, { outer: 'insulated', pad: 0, depth: 1000 });
    ok(Math.abs(f.sum.floating[0].volts - 50) < 0.5, 'a floating conductor midway sits at half the voltage', JSON.stringify(f.sum.floating));
    const q = f.r.charge[f.r.Cindex.length ? 2 : 0];
    ok(Math.abs(q) < 1e-9 * f.r.Cfull[0][0] * 100, 'a floating conductor carries zero net charge', q);
    ok(f.sum.C.length === 2 && rel(f.sum.between, ES.EPS0 * w / (2 * g)) < 0.03, 'with the floating one eliminated the pair still shows the gap\'s capacitance', f.sum.between);
    // breakdown strength below the field: the region is named
    const plates = ES.buildCase('plates'), specs = plates.specs.map((s) => ({ ...s })); specs[2] = { ...specs[2], bd: 50 };   // kV/mm: the field is 100 V / 1 mm = 0.1 kV/mm
    ok(run(plates.loops, specs, plates.opts).sum.breakdown.length === 0, 'a breakdown strength above the field flags nothing');
    specs[2] = { ...specs[2], bd: 0.05 };
    const hit = run(plates.loops, specs, plates.opts);
    ok(hit.sum.breakdown.length === 1 && hit.sum.breakdown[0].loop === 3 && hit.sum.breakdown[0].ratio > 1.9, 'a breakdown strength below the field flags the region', JSON.stringify(hit.sum.breakdown));
    ok(ES.estaticProblems(hit.sum).some((p) => p.code === 'sim.estatic.breakdown'), 'the Problems carry sim.estatic.breakdown');
  }

  section('Electrostatic study: refusals, pictures, the file form');
  {
    const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
    ok(ES.buildJob([sq], ES.defaultSpecs(1), {}).problems.length >= 1, 'no conductor: refused in words');
    const one = ES.defaultSpecs(1); one[0].role = 'conductor';
    ok(ES.buildJob([sq], one, { outer: 'insulated', pad: 0 }).problems.length === 1, 'one conductor in an insulated box: refused (needs a second one or a ground)');
    const k = ES.buildCase('plates'), x = run(k.loops, k.specs, k.opts), lines = ES.isolines(x.r, 8);
    ok(lines.length > 8, 'equipotential lines exist', lines.length);
    const all = ES.arrows(x.r, 0.01, 0), thin = ES.arrows(x.r, 10, 0), hid = ES.arrows(x.r, 0.01, 1e9);
    ok(thin.length > 0 && thin.length < all.length / 5 && hid.length === 0, 'arrows thin with the spacing and hide under a magnitude', `${all.length} ${thin.length} ${hid.length}`);
    ok(ES.resultCsv(x.sum).startsWith('﻿quantity,value,unit') && /Emax/.test(ES.resultCsv(x.sum)), 'the CSV has the numbers');
    const saved = { v: 1, kase: { id: 'plates', params: k.params }, specs: { 'f1:1': k.specs[0] }, depth: 250, outer: 'insulated', result: { ...x.sum, peak2: 1234 } };
    const back = ES.readEstatic(JSON.parse(JSON.stringify(saved)));
    ok(back.kase.id === 'plates' && back.depth === 250 && back.outer === 'insulated' && back.specs['f1:1'].volts === 0 && back.result && back.result.C.length === 2 && back.result.peak2 === 1234 && back.result.energy === x.sum.energy, 'the study, its inputs and the last result survive a save and read');
    const evil = ES.readEstatic({ v: 1, depth: 'x', outer: '<b>', specs: { '<script>': { role: 'conductor' }, ok1: { epsr: -5, volts: 1e99, role: 'junk' } }, result: { C: [[1, 2]] }, kase: { id: 'nope' } });
    ok(evil.depth === 100 && evil.outer === 'ground' && !('<script>' in evil.specs) && evil.specs.ok1.role === 'insulator' && evil.specs.ok1.epsr > 0 && Math.abs(evil.specs.ok1.volts) <= 1e9 && evil.result === null && evil.kase === null, 'a hostile file is cleaned');
    let threw = false; try { ES.readEstatic(5); } catch { threw = true; }
    ok(threw, 'a study that is not an object is refused');
    const P = await import(DEV + 'part.js');
    const part = P.newPart('E'); P.setStudy(part, 'estatic', ES.readEstatic(saved));
    const again = JSON.parse(P.serialize ? P.serialize(part) : JSON.stringify(part));
    ok(again.studies && again.studies.estatic && again.studies.estatic.result.C.length === 2, 'the study is part of the part file');
    ok(!JSON.stringify(P.newPart('Old')).includes('estatic'), 'a part without the study carries nothing of it');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const ok = (c, m, d) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && d !== undefined ? ' — ' + String(d).slice(0, 200) : '')); };
  const section = (t) => console.log('\n== ' + t);
  await runEstaticStudyTests({ ok, section });
  console.log(`\nelectrostatic study: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

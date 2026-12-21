#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-stdparts.mjs — PartCraft's standard part templates (stdparts.js; 0.5 MQ.4): every template builds, every
 * configuration (one per size of the standard's table) solves its sketches and rebuilds on the mesh kernel with the
 * volume the dimensions give (hexagon s²·√3/2, circles as the kernel's polygons, the key's round ends), the file round
 * trip keeps the parameters and rows, and the shared table copy is byte-identical to lib/shapes/parts.js.
 *   node tools/partcraft-test/test-stdparts.mjs [--verbose]    (or runStdPartsTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runStdPartsTests({ ok, section, M }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const SP = await import(DEV + 'stdparts.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const CF = await import(DEV + 'configs.js');
  const PP = await import(DEV + 'params-part.js');
  const Pt = await import(DEV + 'shapes/parts.js');
  const GM = await import(DEV + 'gear-math.js');

  section('standard part templates (stdparts.js, shapes/parts.js; 0.5 MQ.4)');
  ok(fs.readFileSync(DEV + 'shapes/parts.js', 'utf8') === fs.readFileSync(path.join(REPO, 'lib/shapes/parts.js'), 'utf8'), 'shapes/parts.js is a byte-identical copy of lib/shapes/parts.js');
  ok(SP.TEMPLATES.length === 10 && SP.findTemplate('spur-gear'), '10 templates (bolts and screws, nuts, washers, pins, bearings, keys, spur gears)');

  const n = (part) => part.resolution || 64;
  const disc = (d, part) => n(part) / 2 * (d / 2) ** 2 * Math.sin(2 * Math.PI / n(part));   // the kernel's circle
  const hex = (s) => Math.sqrt(3) / 2 * s * s;
  const expect = (id, v, part) => {
    switch (id) {
      case 'iso4017': case 'iso4014': case 'asme-hex-bolt': return hex(v.s) * v.k + disc(v.d, part) * v.l;
      case 'iso4032': case 'asme-hex-nut': return (hex(v.s) - disc(v.d, part)) * v.height;
      case 'iso7089': return (disc(v.d2, part) - disc(v.d1, part)) * v.h;
      case 'iso2338': return disc(v.d, part) * v.l;
      case 'iso15': return (disc(v.D, part) - disc(v.d, part)) * v.B;
      case 'din6885': return (v.b * (v.l - v.b) + Math.PI / 4 * v.b * v.b) * v.h;
      case 'spur-gear': {   // the build's own polygon: the outline at res/4 flank points less the bore's polygon, times the width (0.13 MW.18)
        const d = GM.gearDims({ module: v.module, teeth: v.teeth, pressure: 20, kind: 'spur' });
        return (GM.area(GM.outline(d, Math.max(6, Math.round(n(part) / 4)))) - (v.bore > 0 ? disc(v.bore, part) : 0)) * v.width;
      }
      default: return NaN;
    }
  };
  let built = 0;
  const bad = [];
  for (const tpl of SP.TEMPLATES) {
    const part = SP.makeTemplate(tpl.id);
    const back = P.readPart(P.toJSON(part));
    if (back.configs.rows.length !== Pt.partSizes(tpl.id).length || back.params.vars.length !== tpl.params.length) bad.push(tpl.id + ': file round trip');
    for (const row of back.configs.rows) {
      CF.applyRow(back.params, row);
      const res = PP.applyPartParams(back);
      if (res && res.ok === false) { bad.push(tpl.id + ' ' + row.name + ': ' + JSON.stringify(res.errors)); continue; }
      const r = K.regenerate(back, M);
      const failed = [...r.results.values()].filter((x) => x.status !== 'ok');
      const want = expect(tpl.id, row.values, back);
      const tol = tpl.id === 'din6885' ? 0.01 : tpl.id === 'spur-gear' ? 1e-5 : 0.002;   // the key's round ends are polygons too
      if (failed.length || !(Math.abs(r.stats.volume / want - 1) < tol)) bad.push(tpl.id + ' ' + row.name + ': volume ' + r.stats?.volume?.toFixed(2) + ' vs ' + want.toFixed(2) + (failed.length ? ' (' + failed.map((x) => x.message).join('; ') + ')' : ''));
      built++;
    }
  }
  ok(!bad.length && built === SP.TEMPLATES.reduce((s, t) => s + Pt.partSizes(t.id).length, 0), built + ' sizes: each configuration solves and rebuilds with the volume its dimensions give', bad.slice(0, 6).join(' | '));

  const m10 = SP.makeTemplate('iso4017', 'M10');
  ok(m10.configs.active === 'M10 × 40' && m10.params.vars.find((v) => v.name === 's').expr === '16' && m10.material.density === 7.85, 'ISO 4017 opened at M10: the M10 × 40 row active, s = 16, steel');
  const r = K.regenerate(m10, M);
  const bb = r.stats.bbox || null;
  ok(r.stats.volume > 0 && bb && Math.abs(bb.max[1] - 6.4) < 1e-6 && Math.abs(bb.min[1] + 40) < 1e-6 && Math.abs(bb.max[0] - 16 / Math.sqrt(3)) < 1e-6, 'the head stands 6.4 mm up from the top plane, the shank 40 mm down', JSON.stringify(bb));
  let threw = '';
  const gearT = SP.makeTemplate('spur-gear', 'm3');
  ok(gearT.features[0].type === 'gear' && gearT.configs.active === 'm 3, z 20, 30 wide' && gearT.params.vars.find((v) => v.name === 'module').expr === '3', 'the spur gear opens at m3: a Gear feature, its sizes configurations: ' + gearT.configs.active);
  try { SP.makeTemplate('no-such-family'); } catch (e) { threw = e.message; }
  ok(/No template/.test(threw), 'a family without a template says so');

  await modelledThreadTests({ ok, section, M, SP, P, K, DEV });
  await ownShapeTests({ ok, section, M, SP, P, K, Pt });   // 0.16 MW.1105

  // 0.16 MW.1117: the gallery's cards and search (no kernel, no DOM)
  section('standard part gallery: cards and search');
  {
    const G = await import(DEV + 'stdparts-gallery.js');
    const cards = G.cardsFor(SP, I18N.t);
    ok(cards.length === SP.ALL_TEMPLATES.length && cards.every((c, i) => c.id === SP.ALL_TEMPLATES[i].id), 'gallery: one card for each template, in the list order');
    const sizeOf = (id) => { const z = SP.templateSizes(id); return z[0].name.split(' × ')[0] + ' to ' + z[z.length - 1].name.split(' × ')[0]; };
    for (const id of ['iso4032', 'iso7089']) { const c = cards.find((x) => x.id === id); ok(!c || c.sizes === sizeOf(id), 'gallery: size range of ' + id + ' read from its table: ' + (c && c.sizes)); }
    ok(cards.every((c) => c.name && c.standard && c.sizes), 'gallery: every card has a name, a standard and a size range');
    const ids = (q) => G.searchCards(cards, q).map((c) => c.id);
    ok(ids('').join() === cards.map((c) => c.id).join(), 'gallery: an empty search gives all cards in order');
    const nuts = G.searchCards(cards, 'nut');
    ok(nuts.length >= 2 && nuts.every((c) => /nut/i.test(c.words.slice(0, 200)) || /nut/.test(c.words)) && nuts.some((c) => c.id === 'rivet-nut') && !nuts.some((c) => c.id === 'iso4017'), 'gallery: nut finds the nuts and the rivet nut only');
    ok(ids('4032').join() === 'iso4032', 'gallery: 4032 finds one card: ' + ids('4032'));
    const m8 = ids('M8'), m8s = ids('m 8');
    ok(m8.length > 2 && m8.join() === m8s.join() && m8.every((id) => SP.templateSizes(id).some((z) => /^m ?8\b/i.test(z.name))), 'gallery: M8 and "m 8" find the cards that have an M8: ' + m8.join(' '));
    ok(ids('NUT').join() === ids('nut').join() && ids('  nut ').join() === ids('nut').join(), 'gallery: case and outer spaces are ignored');
    ok(ids('zzqq').length === 0, 'gallery: a search that finds nothing gives no card');
    const hex = ids('hex nut');
    ok(hex.every((id) => ids('nut').includes(id)) && hex.length >= 1, 'gallery: two words must both be held');
  }

}

/** 0.14 MW.217: hex nuts, bolts and screws with a modeled thread. */
async function modelledThreadTests({ ok, section, M, SP, P, K, DEV }) {
  const TH = await import(DEV + 'threads.js'), A = await import(DEV + 'assembly.js'), V = await import(DEV + 'vec.js'), F = await import(DEV + 'fastener-stack.js');
  const { makeKit } = await import('./test-ors4-fasten.mjs');
  section('modeled threads on standard parts (0.14 MW.217)');
  const near = (a, b, e) => Math.abs(a - b) <= e;
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const failedOf = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message).join('; ');
  /** Every edge of the mesh (by position) is used once each way. */
  const watertight = (mesh) => {
    const m = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(mesh.positions), triVerts: new Uint32Array(mesh.indices) });
    m.merge();
    const to = Array.from({ length: mesh.positions.length / 3 }, (_, i) => i);
    for (let k = 0; k < (m.mergeFromVert?.length || 0); k++) to[m.mergeFromVert[k]] = m.mergeToVert[k];
    const edges = new Map();
    for (let t = 0; t < m.triVerts.length; t += 3) for (let k = 0; k < 3; k++) {
      const u = to[m.triVerts[t + k]], v = to[m.triVerts[t + (k + 1) % 3]], key = u < v ? u + ' ' + v : v + ' ' + u;
      edges.set(key, (edges.get(key) || 0) + (u < v ? 1 : -1));
    }
    return [...edges.values()].every((n) => n === 0);
  };
  const radii = (mesh, y0, y1) => { let lo = Infinity, hi = 0; const P3 = mesh.positions; for (let i = 0; i < P3.length; i += 3) { if (P3[i + 1] < y0 || P3[i + 1] > y1) continue; const r = Math.hypot(P3[i], P3[i + 2]); lo = Math.min(lo, r); hi = Math.max(hi, r); } return [lo, hi]; };

  const plain = SP.makeTemplate('iso4032', 'M10'), same = SP.makeTemplate('iso4032', 'M10', { thread: 'plain' });
  ok(P.toJSON(plain).length === P.toJSON(same).length && plain.features.length === 2 && plain.configs && !plain.stdPart, 'without the option the nut is as before: a sketch and an extrude, all its sizes');
  const nut = SP.makeTemplate('iso4032', 'M10', { thread: 'modelled' });
  const nb = build(nut), pb = build(plain), g = TH.threadDims('iso', 'M10');
  const th = nut.features.find((f) => f.type === 'thread');
  ok(!failedOf(nb) && th.modelled && th.size === 'M10' && th.clearance === 0.1 && th.length === null && nut.features.filter((f) => f.type === 'revolve' && f.op === 'cut').length === 2, 'the M10 nut: a modeled M10 thread over its height at clearance 0.1, two lead-in cuts' + failedOf(nb));
  ok(near(nut.features[0].sketch.entities.find((e) => e.id === th.faces[0].name.split(':')[1]).r * 2, g.d1, 1e-9) && near(g.d1, 10 - 1.0825317547 * 1.5, 1e-6), 'the bore is drawn at the minor diameter ' + g.d1.toFixed(4));
  const mid = radii(nb.mesh, 2.5, 6);
  const [lo, hi] = radii(nb.mesh, -0.01, 0.01);
  ok(nb.stats.volume > 0 && nb.stats.bodies === 1 && watertight(nb.mesh), 'one watertight body: ' + nb.stats.volume.toFixed(2) + ' mm³ (' + nb.mesh.indices.length / 3 + ' triangles)');
  ok(hi > 9 && near(lo, g.d / 2 + 0.1, 0.02), 'on the end face the lead-in opens to the major radius plus the clearance: ' + lo.toFixed(4) + ' ' + JSON.stringify(mid));
  const bb = nb.stats.bbox;
  ok(near(bb.max[1] - bb.min[1], 8.4, 1e-6) && near(Math.min(bb.max[0] - bb.min[0], bb.max[2] - bb.min[2]), 16, 1e-3), 'height 8.4, across flats 16: ' + JSON.stringify(bb));
  ok(nb.stats.volume > pb.stats.volume, 'it holds more material than the plain nut, whose hole is the full 10 mm: ' + nb.stats.volume.toFixed(1) + ' > ' + pb.stats.volume.toFixed(1));
  const back = P.readPart(P.toJSON(nut));
  ok(back.name === 'Hex nut ISO 4032, modeled thread' && back.stdPart.thread === 'modelled' && back.stdPart.clearance === 0.1 && !back.params?.vars?.length && !back.configs && near(build(back).stats.volume, nb.stats.volume, 1e-6), 'saved and opened: the name, the choice and the same solid, one size');
  ok(P.fileVersion(back) === 3, 'metric: file version 3, which released readers open');

  const screw = SP.makeTemplate('iso4017', 'M10', { thread: 'modelled', length: 30 }), sb = build(screw);
  const sp = build(SP.makeTemplate('iso4017', 'M10'));
  const sth = screw.features.find((f) => f.type === 'thread');
  const tip = radii(sb.mesh, -30.01, -29.99);
  ok(!failedOf(sb) && sth.length === null && near(sb.stats.bbox.min[1], -30, 1e-6) && watertight(sb.mesh) && sb.stats.bodies === 1, 'M10 × 30 screw: the whole shank threaded, one watertight body' + failedOf(sb));
  ok(near(tip[1], g.d1 / 2 - 0.1, 0.02), 'the tip is chamfered down to the root radius less the clearance: ' + tip[1].toFixed(4));
  ok(near(radii(sb.mesh, -20, -5)[1], 5 - 0.1, 0.01), 'the crest is the major radius less the clearance: ' + radii(sb.mesh, -20, -5)[1].toFixed(4));
  const plain30 = SP.makeTemplate('iso4017', 'M10'); plain30.params.vars.find((v) => v.name === 'l').expr = '30';
  const PP = await import(DEV + 'params-part.js'); PP.applyPartParams(plain30);
  ok(sb.stats.volume < build(plain30).stats.volume && sp.stats.volume > 0, 'less material than the plain screw of the same length');
  const bolt = SP.makeTemplate('iso4014', 'M10', { thread: 'modelled', length: 60 }), bo = build(bolt);
  ok(!failedOf(bo) && bolt.features.find((f) => f.type === 'thread').length === 26 && near(radii(bo.mesh, -34.01, -33.99)[1], 5, 0.01), 'M10 × 60 bolt: threaded over b = 26 from the tip, the rest of the shank plain' + failedOf(bo));

  const inch = SP.makeTemplate('asme-hex-nut', '1/4', { thread: 'modelled' }), ib = build(inch);
  const ith = inch.features.find((f) => f.type === 'thread');
  ok(!failedOf(ib) && ith.form === 'unc' && ith.size === '1/4-20 UNC' && near(TH.threadDims('unc', ith.size).p, 25.4 / 20, 1e-12) && watertight(ib.mesh), '1/4 in nut: 1/4-20 UNC, pitch 25.4 / 20 = 1.27 mm' + failedOf(ib));
  const ibolt = SP.makeTemplate('asme-hex-bolt', '1/4', { thread: 'modelled', length: 25.4 * 1.5 });
  ok(!failedOf(build(ibolt)) && near(ibolt.features.find((f) => f.type === 'thread').length, 25.4 * 0.75, 1e-9), 'inch bolt 1-1/2 long: thread 2D + 1/4 in = 3/4 in');
  let bad = 0;
  for (const c of [-0.1, 2, NaN]) { try { SP.makeTemplate('iso4032', 'M10', { thread: 'modelled', clearance: c }); } catch { bad++; } }
  ok(bad === 3, 'a clearance below 0, above 1 or not a number is refused');
  ok(SP.makeTemplate('iso7089', '10', { thread: 'modelled' }).configs, 'a washer has no thread: the option does nothing');

  // the fastener stack: two plates, 11 mm holes; the nut is turned to its place along the screw
  const { plate } = await makeKit();
  const hole = { kind: 'simple', d: 11, through: true };
  const buildsOf = (asm) => new Map(Object.entries(asm.parts).map(([pid, p]) => [pid, build(P.readPart(p.part))]));
  const stack = (opts, lower = 12, joined = false) => {
    const asm = A.newAssembly('Joint');
    const lo = A.insertPart(asm, plate('Lower', 40, 40, lower, hole).part), up = A.insertPart(asm, plate('Upper', 40, 40, 8, hole).part, { place: V.translation([0, lower, 0]) });
    let builds = buildsOf(asm), st = A.placeAll(asm, builds);
    const W = st.world.get(up.id), inv = A.rigidInverse(W);
    const h = F.holeAt(asm, builds, st.world, { inst: up.id, point: V.applyMat(inv, [8, lower + 8, 0]), normal: V.applyDir(inv, [0, 1, 0]) });
    const plan = F.planStack(asm, builds, st.world, h, opts);
    const made = F.placeStack(asm, builds, st.world, plan);
    builds = buildsOf(asm); st = A.placeAll(asm, builds);
    const ids = made.instances.map((i) => i.id);
    const nutI = made.instances.at(-1), screwI = made.instances.find((i) => asm.parts[i.part].part.stdPart.length);
    const hit = A.interference(asm, builds, st.world, M).filter((c) => ids.includes(c.a) && ids.includes(c.b) && [c.a, c.b].includes(nutI.id) && [c.a, c.b].includes(screwI.id));
    return { asm, plan, made, builds, st, hit, nutI, screwI };
  };
  const s0 = stack({}, 12);
  ok(s0.plan.ok && !s0.plan.items.some((i) => i.thread) && !s0.asm.parts[s0.nutI.part].part.features.some((f) => f.type === 'thread'), 'the stack without the box is as before');
  for (const [lower, washers] of [[12, true], [12.7, true], [13.1, false]]) {
    const s1 = stack({ thread: true, headWasher: washers, nutWasher: washers }, lower);
    const np = s1.asm.parts[s1.nutI.part];
    ok(s1.plan.ok && np.name === 'ISO 4032 M10, modeled thread' && np.number === 'ISO 4032 M10' && s1.hit.length === 0, `plates ${lower} + 8 mm: M10 × ${s1.plan.length} and nut with modeled threads, no clash at 0.1 each (part number unchanged)`, JSON.stringify(s1.hit));
    // the same nut turned half a turn on is out of step with the screw
    const moved = A.placeAll(s1.asm, s1.builds).world, N = moved.get(s1.nutI.id);
    moved.set(s1.nutI.id, V.matMul(V.rotationAbout([N[12], N[13], N[14]], [N[4], N[5], N[6]], 180), N));
    const clash = A.interference(s1.asm, s1.builds, moved, M).filter((c) => [c.a, c.b].includes(s1.nutI.id) && [c.a, c.b].includes(s1.screwI.id));
    ok(clash.length === 1 && clash[0].kind === 'overlap' && clash[0].volume > 1, 'turned half a turn out of step, the check reports an overlap of ' + clash[0]?.volume.toFixed(2) + ' mm³');
    const again = A.readAssembly(A.toJSON(s1.asm));
    ok(again.parts[s1.nutI.part].part.stdPart.thread === 'modelled' || JSON.stringify(again).includes('"thread":"modelled"'), 'the choice is kept in the assembly file');
  }
  const z = stack({ thread: true, clearance: 0 }, 12);
  console.log('  note clearance 0 on both, in step: ' + JSON.stringify(z.hit.map((c) => [c.kind, +c.volume.toFixed(4)])));
  ok(z.hit.every((c) => c.volume < 1), 'clearance 0 on both: the threads only touch (under 1 mm³ of faceting)');
  const inchStack = stack({ series: 'inch', thread: true }, 12);
  ok(inchStack.plan.ok && inchStack.hit.length === 0, 'inch stack (' + inchStack.plan.items.map((i) => i.name).join('; ') + '): no clash', JSON.stringify([inchStack.plan.blocks, inchStack.hit]));
  ok(!stack0(F, s0, { thread: true, clearance: -1 }).ok, 'a bad clearance blocks the plan');
}
/** 0.16 MW.1105: the round nut and the hammer-head bolt (PartCraft's own sizes, taken from the hex nut and hex screw rows). */
async function ownShapeTests({ ok, section, M, SP, P, K, Pt }) {
  section('round nut and hammer-head bolt (0.16 MW.1105)');
  const near = (a, b, e) => Math.abs(a - b) <= e;
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const failedOf = (r) => [...r.results.values()].filter((x) => x.status !== 'ok').map((x) => x.message).join('; ');
  const disc = (d, n) => n / 2 * (d / 2) ** 2 * Math.sin(2 * Math.PI / n);   // the kernel's circle
  ok(SP.findTemplate('round-nut') && SP.findTemplate('hammer-bolt') && SP.ALL_TEMPLATES.length === SP.TEMPLATES.length + 3 && SP.TEMPLATES.length === 10, 'both families are listed beside the rivet nut, and the shared list is unchanged');
  ok(SP.findTemplate('round-nut').standard === "PartCraft's own sizes" && SP.findTemplate('hammer-bolt').name === 'Hammer-head bolt', 'listed by name with the line "PartCraft\'s own sizes"');
  const sizes = Pt.partSizes('iso4032').map((z) => z.size).filter((z) => +z.slice(1) <= 12);
  ok(JSON.stringify(SP.templateSizes('round-nut').map((z) => z.size)) === JSON.stringify(sizes) && SP.templateSizes('hammer-bolt').length === sizes.length, 'the sizes are the hex nut and hex screw rows up to M12: ' + sizes.join(' '));
  // parametric parts, three sizes each
  const bad = [];
  for (const size of ['M5', 'M8', 'M12']) {
    const nutPart = SP.makeTemplate('round-nut', size), x = Pt.makePart('iso4032', size, Pt.partOptions('iso4032', size)).part.dims, n = nutPart.resolution || 64;
    const rn = build(nutPart), want = (disc(x.s, n) - disc(x.d, n)) * x.m;
    if (failedOf(rn) || rn.stats.bodies !== 1 || !(Math.abs(rn.stats.volume / want - 1) < 0.01)) bad.push('round nut ' + size + ' ' + rn.stats.volume + ' vs ' + want + failedOf(rn));
    if (nutPart.configs.rows.length !== sizes.length || nutPart.configs.active !== size) bad.push('round nut configs ' + size);
    const bp = SP.makeTemplate('hammer-bolt', size), b = Pt.makePart('iso4017', size, Pt.partOptions('iso4017', size)).part.dims, rb = build(bp);
    const wantB = 2 * b.d * 1.15 * b.d * 0.8 * b.d + disc(b.d, bp.resolution || 64) * b.l;
    if (failedOf(rb) || rb.stats.bodies !== 1 || !(Math.abs(rb.stats.volume / wantB - 1) < 0.01)) bad.push('hammer bolt ' + size + ' ' + rb.stats.volume + ' vs ' + wantB + failedOf(rb));
    const bb = rb.stats.bbox;
    if (!near(bb.max[1], 0.8 * b.d, 1e-6) || !near(bb.min[1], -b.l, 1e-6)) bad.push('hammer bolt extent ' + size + JSON.stringify(bb));
  }
  ok(!bad.length, 'both families at M5, M8 and M12: closed, one body, the volume the sizes give within 1 % (ring π/4 (D² − d²) m; head box plus shank)', bad.join(' | '));
  const m5 = build(SP.makeTemplate('hammer-bolt', 'M5')).stats.bbox;
  ok(near(m5.max[2] - m5.min[2], 5.75, 1e-6) && near(m5.max[0] - m5.min[0], 10, 1e-6), 'M5 hammer head: 10 × 5.75 × 4 by the starting values');
  // typed sizes
  const t20 = SP.makeTemplate('round-nut', 'M8', { D: 20 }), b20 = build(t20).stats.bbox;
  ok(near(Math.max(b20.max[0] - b20.min[0], b20.max[2] - b20.min[2]), 20, 1e-3) && t20.configs.rows.find((r) => r.name === 'M8').values.D === 20 && t20.configs.rows.find((r) => r.name === 'M10').values.D === 16, 'a typed outside diameter of 20: the M8 ring is 20 wide (its configuration row too; the other sizes keep theirs)');
  const h12 = SP.makeTemplate('hammer-bolt', 'M5', { hl: 12 }), hb = build(h12), h0 = build(SP.makeTemplate('hammer-bolt', 'M5'));
  ok(near(hb.stats.bbox.max[0] - hb.stats.bbox.min[0], 12, 1e-6) && near(hb.stats.bbox.max[2] - hb.stats.bbox.min[2], 5.75, 1e-6) && near(hb.stats.bbox.min[1], h0.stats.bbox.min[1], 1e-9), 'a typed head length of 12 changes the head only');
  const wall = SP.ownProblem('round-nut', 'M8', { D: 9 }), edge = SP.ownProblem('round-nut', 'M8', { D: 10 });
  ok(wall && /leaves 0\.5 mm of wall/.test(wall.error) && /Type 10 mm or more/.test(wall.error) && edge === null && SP.ownProblem('round-nut', 'M8', { D: 13 }) === null, 'a ring leaving under 1 mm of wall is refused in words: ' + wall?.error);
  let threw = ''; try { SP.makeTemplate('round-nut', 'M8', { D: 9 }); } catch (e) { threw = e.message; }
  ok(/wall/.test(threw) && SP.ownProblem('hammer-bolt', 'M5', { hl: 4 })?.error.includes('longer than') && SP.ownProblem('hammer-bolt', 'M5', { hw: -1 }) && SP.ownProblem('round-nut', 'M8', { D: NaN }), 'makeTemplate refuses what ownProblem refuses (a head side not longer than the shank, a negative or missing number)');
  // saved and opened again
  const back = P.readPart(P.toJSON(t20));
  ok(back.configs.rows.length === sizes.length && back.params.vars.find((v) => v.name === 'D').expr === '20' && near(build(back).stats.volume, build(t20).stats.volume, 1e-6), 'file round trip keeps the typed outside diameter');
  // modeled thread
  const lens = SP.templateLengths('hammer-bolt', 'M5');
  ok(lens.length > 10 && lens.some((l) => l.length === 16) && JSON.stringify(lens.map((l) => l.length)) === JSON.stringify(SP.templateLengths('iso4017', 'M5').map((l) => l.length)), 'lengths: the list the hex screw of that size offers (' + lens.length + ', M5 × 16 among them)');
  const asMesh = (r, move = [0, 0, 0], turn = 0) => { const m = new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: new Float32Array(r.mesh.positions), triVerts: new Uint32Array(r.mesh.indices) })); const t = m.rotate([0, turn, 0]).translate(move); return t; };
  for (const [nutId, boltId, size, clearance] of [['round-nut', 'hammer-bolt', 'M8', 0.1], ['round-nut', 'iso4017', 'M6', 0.15], ['iso4032', 'hammer-bolt', 'M5', 0.1]]) {
    const nut = SP.makeTemplate(nutId, size, { thread: 'modelled', clearance }), bolt = SP.makeTemplate(boltId, size, { thread: 'modelled', clearance, length: 20 });
    const rn = build(nut), rb = build(bolt);
    ok(!failedOf(rn) && !failedOf(rb) && rn.stats.bodies === 1 && rb.stats.bodies === 1 && !nut.configs && !bolt.configs && nut.stdPart.thread === 'modelled' && rn.stats.genus === 1 && rb.stats.genus === 0, `${nutId} / ${boltId} ${size}, modeled thread: one size, one closed body each (no parameters). ${failedOf(rn)} ${failedOf(rb)}`);
    // the nut turned onto the bolt: the nut's own thread phase is the bolt's, so some turn of it fits with no overlap
    let best = Infinity;
    const boltM = asMesh(rb), h = rn.stats.bbox.max[1] - rn.stats.bbox.min[1];
    for (let a = 0; a < 360; a += 7.5) { const nm = asMesh(rn, [0, -12 - h, 0], a); const v = boltM.intersect(nm).volume(); best = Math.min(best, v); }
    ok(best < 0.5, `${nutId} turned onto ${boltId} ${size} at clearance ${clearance}: the least overlap over a turn is ${best.toFixed(4)} mm³`);
  }
  const noth = SP.makeTemplate('hammer-bolt', 'M5', { thread: 'modelled', hl: 12 }), tb = build(noth).stats.bbox;
  ok(near(tb.max[0] - tb.min[0], 12, 1e-6), 'with a modeled thread, a typed head length is still honored at creation');
  ok(SP.THREADABLE['round-nut'] === 'nut' && SP.THREADABLE['hammer-bolt'] === 'screw' && SP.threadOf('round-nut', 'M8').p === 1.25, 'THREADABLE: nut and screw; threadOf gives M8 pitch 1.25');
}

const stack0 = (F, s, opts) => F.planStack(s.asm, s.builds, s.st.world, s.plan.hole, opts);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let pass = 0, fail = 0;
  const VERBOSE = process.argv.includes('--verbose');
  const ok = (c, name, extra = '') => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? ' — ' + extra : '')); } };
  const section = (s) => console.log('\n' + s);
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  await runStdPartsTests({ ok, section, M });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

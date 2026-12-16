#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw734-rivet-nut.mjs — the Rivet nut hole and part (0.15 MW.734): the table, the kind's sizes, typed-over figures, the grip
 * range chosen for walls inside and outside it, the edge distance, the refusals, a hand-damaged file, the standard part's solid.
 *   node tools/partcraft-test/test-mw734-rivet-nut.mjs [--verbose]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
await import('./fixtures.mjs');   // the English words
const [P, S, K, Z, RN, HF] = await Promise.all(['part.js', 'sketch.js', 'kernel.js', 'screw-sizes.js', 'rivet-nut.js', 'hole-far.js'].map((f) => import(DEV + f)));
const mod = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const M = await mod.default(); M.setup();
const VERBOSE = process.argv.includes('--verbose');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;

// ---- the table
ok(RN.RIVET_SIZES.join() === 'M3,M4,M5,M6,M8,M10', 'sizes M3 to M10');
for (const s of RN.RIVET_SIZES) {
  const r = RN.RIVET_NUTS[s];
  ok(r.hole > r.thread && RN.rivetBodyD(s) > r.thread && r.flange > r.hole, s + ': hole and body larger than the thread, flange larger than the hole');
  ok(r.grips[0][0] < r.grips[0][1] && r.grips[0][1] === r.grips[1][0] && r.grips[1][0] < r.grips[1][1], s + ': ranges in order and touching');
  ok(RN.rivetBody(s, 1) === r.length + 2 && RN.rivetBody(s, 0) === r.length, s + ': the long body is 2 mm longer');
}
ok(Z.SCREW_SIZES.filter((s) => Z.screwValues({ kind: 'rivetnut', screw: s })).join() === RN.RIVET_SIZES.join(), 'the table fills M3 to M10 only');
ok(Z.screwValues({ kind: 'rivetnut', screw: '1/4' }) === null && Z.screwValues({ kind: 'rivetnut', screw: 'M12' }) === null, 'no inch size, no M12');
ok(JSON.stringify(Z.screwValues({ kind: 'rivetnut', screw: 'M5' })) === '{"d":7}', 'M5: a 7 mm hole');

// ---- the kind change and typed-over figures
{
  const h = { type: 'hole', kind: 'simple', d: 6, depth: 10, through: false, taper: 2, far: 'cbore', printShape: 'teardrop' };
  Z.setHoleKind(h, 'rivetnut');
  ok(h.screw === 'M3' && h.through === true && h.d === 5 && !h.taper && !h.far && !h.printShape, 'the type starts Through all at M3, without taper, far side or print shape');
  Z.setScrew(h, 'M5'); h.d = 7.2; Z.typeOver(h, 'd'); Z.applyScrew(h);
  ok(h.d === 7.2 && h.typed.join() === 'd', '7.2 typed over is kept and marked');
  Z.backToTable(h, 'd'); ok(h.d === 7 && !h.typed, 'Back to table restores 7');
  h.grip = 1; Z.setHoleKind(h, 'simple'); ok(!('grip' in h), 'another type drops the picked range');
}

// ---- a plate t thick with one M5 rivet nut hole, its point `edge` mm from the +X side of the face
function plate(t, { edge = 20, props = {}, size = 'M5' } = {}) {
  const part = P.newPart('Plate');
  const r = S.newSketch(); S.addRect(r, [-20, -20], [20, 20]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'blind', depth: t });
  const pts = S.newSketch(); S.addPoint(pts, 20 - edge, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: ex.id, face: 'end' }, sketch: pts });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'rivetnut', through: true });
  Z.setScrew(hole, size); Object.assign(hole, props); Z.applyScrew(hole);
  return { part, hole, ex };
}
const build = (part, hole) => { const g = K.regenerate(part, M), r = g.results.get(hole.id); return { g, r, v: r.rivet, w: r.warning || '' }; };
const on = (t, o) => { const p = plate(t, o); return { ...p, ...build(p.part, p.hole) }; };

for (const [t, i, lo, hi] of [[0.5, 0, 0.5, 3], [2, 0, 0.5, 3], [3, 0, 0.5, 3], [3.01, 1, 3, 5.5], [4, 1, 3, 5.5], [5.5, 1, 3, 5.5]]) {
  const x = on(t);
  ok(x.r.status === 'ok' && !x.w && x.v.grip === i && x.v.range[0] === lo && x.v.range[1] === hi && near(x.v.wall, t), `${t} mm wall: range ${lo} to ${hi} (${x.v?.grip} ${x.w})`);
  ok(x.hole.grip === undefined, `${t} mm: the chosen range is not stored`);
}
{
  const x = on(2);
  ok(x.v.note === 'Grip range 0.5 to 3.0 mm chosen for a wall of 2 mm.', 'the note: ' + x.v.note);
  const vol = x.g.stats.volume, want = 40 * 40 * 2 - 64 / 2 * 3.5 ** 2 * Math.sin(2 * Math.PI / 64) * 2;
  ok(near(vol, want, 0.05), `a 7 mm hole through (${vol} vs ${want})`);
}
{
  const thick = on(8); ok(thick.v.range === null && /thicker than the thickest grip range \(up to 5\.5 mm\) by 2\.5 mm/.test(thick.w), '8 mm: ' + thick.w);
  const thin = on(0.3); ok(thin.v.range === null && /0\.3 mm, thinner than the thinnest grip range \(from 0\.5 mm\) by 0\.2 mm/.test(thin.w), '0.3 mm: ' + thin.w);
  const by = on(2, { props: { grip: 1 } }); ok(by.v.grip === 1 && /picked by hand \(3\.0 to 5\.5 mm\) does not hold a wall of 2 mm/.test(by.w), 'a picked range that does not hold: ' + by.w);
  const good = on(4, { props: { grip: 1 } }); ok(!good.w && /picked by hand/.test(good.v.note), 'a picked range that holds');
}
{
  const close = on(2, { edge: 4 }); ok(/4 mm from an edge of the face, closer than one flange diameter \(10 mm\)/.test(close.w), '4 mm from the edge warns: ' + close.w);
  ok(!on(2, { edge: 10 }).w && on(2, { edge: 9.9 }).w, '10 mm is far enough, 9.9 is not');
}

// ---- walls and blind holes
{
  const blind = on(8, { props: { through: false, depth: 10 } });
  ok(blind.r.status === 'error' && /needs 13 mm/.test(blind.r.message), 'blind and too shallow is refused with the depth needed: ' + blind.r.message);
  const deep = on(30, { props: { through: false, depth: 13 } });
  ok(deep.r.status === 'ok' && !deep.w && /blind hole in a thick part/.test(deep.v.note) && deep.v.range === null, 'blind in a thick part: ' + deep.v?.note);
  const out = on(2, { props: { through: false, depth: 13 } });
  ok(out.v.grip === 0 && !out.w, 'a depth that comes out of the wall grips it');
}
// a tube (two walls): the first one counts
{
  const part = P.newPart('Tube');
  const r = S.newSketch(); S.addRect(r, [-10, -10], [10, 10]); S.addRect(r, [-8, -8], [8, 8]);
  const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: r });
  const ex = P.addFeature(part, 'extrude', { sketch: s1.id, op: 'add', end: 'mid', depth: 60 });
  const pts = S.newSketch(); S.addPoint(pts, 0, 0);
  const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: pts });
  const hole = P.addFeature(part, 'hole', { sketch: s2.id, kind: 'rivetnut', through: true });
  Z.setScrew(hole, 'M3');
  const top = P.addFeature(part, 'plane', { mode: 'offset', planes: [{ kind: 'base', name: 'top' }], d: 10 });
  s2.plane = { kind: 'ref', feature: top.id };
  part.features.splice(part.features.indexOf(top), 1); part.features.splice(part.features.indexOf(s2), 0, top);
  const x = build(part, hole);
  ok(x.r.status === 'ok' && near(x.v.wall, 2) && x.v.grip === 0, 'a square tube: the first 2 mm wall (' + x.v?.wall + ' ' + (x.r.message || '') + ')');
}

// ---- refusals and Print clearance
{
  const big = on(2, { size: 'M12' }); ok(big.r.status === 'error' && /M3 to M10 only; M12/.test(big.r.message), 'M12 is refused in words: ' + big.r.message);
  for (const [props, re] of [[{ far: 'cbore', farD: 12, farDepth: 1 }, /far side/], [{ taper: 3 }, /taper/], [{ printShape: 'teardrop' }, /./]]) {
    const x = on(2, { props }); ok(x.r.status === 'error' && re.test(x.r.message), 'refused: ' + Object.keys(props)[0]);
  }
  ok(!HF.farApplies({ kind: 'tapped', far: 'cbore' }), 'far side unchanged elsewhere');
  const gap = on(2, { props: { followHole: true, holeGap: 0.2 } });
  ok(near(gap.g.stats.volume, 40 * 40 * 2 - 64 / 2 * 3.7 ** 2 * Math.sin(2 * Math.PI / 64) * 2, 0.05) && gap.hole.d === 7, 'Follow the Print clearance makes it 7.4');
}

// ---- the file
{
  const { part, hole } = plate(2);
  hole.grip = 1; hole.d = 7.2; Z.typeOver(hole, 'd');
  const json = P.toJSON(part), back = P.readPart(json).features.find((f) => f.type === 'hole');
  ok(back.kind === 'rivetnut' && back.screw === 'M5' && back.grip === 1 && back.d === 7.2 && back.typed.join() === 'd' && back.through, 'saved and read: kind, size, range, typed diameter');
  ok(JSON.parse(json).version === P.VERSION && RN.usesRivetNut(part), 'the file asks for this version');
  for (const bad of [7, -1, 'long', [0.5, 3], 1.5]) {
    const j = JSON.parse(json); j.features.find((f) => f.type === 'hole').grip = bad;
    let msg = ''; try { P.readPart(j); } catch (e) { msg = e.message; }
    ok(/grip range is bad/.test(msg), 'a damaged grip is refused: ' + JSON.stringify(bad));
  }
  const j = JSON.parse(json); delete j.features.find((f) => f.type === 'hole').screw;
  const g = K.regenerate(P.readPart(j), M);
  ok([...g.results.values()].some((r) => r.status === 'error'), 'a rivet nut hole with no size is refused when built');
}

// ---- the standard part
{
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const SP = await import(DEV + 'stdparts.js'), AF = await import(DEV + 'asm-fasteners.js'), A = await import(DEV + 'assembly.js'), CF = await import(DEV + 'configs.js');
  ok(SP.TEMPLATES.length === 10 && SP.ALL_TEMPLATES.length === 11 && SP.findTemplate('rivet-nut').name === 'Rivet nut', 'the family is beside the shared ten');
  const sizes = SP.templateSizes('rivet-nut');
  ok(sizes.length === 12 && sizes.find((z) => z.size === 'M6/1').name === 'M6, grip 3.0 to 5.5', 'M3 to M10, two ranges each');
  const ring = (d, n) => n / 2 * (d / 2) ** 2 * Math.sin(2 * Math.PI / n);
  for (const z of sizes) {
    const part = SP.makeTemplate('rivet-nut', z.size), g = K.regenerate(part, M), [s, i] = z.size.split('/'), r = RN.RIVET_NUTS[s], n = part.resolution || 64;
    const want = (ring(r.flange, n) - ring(r.thread, n)) * r.flangeH + (ring(RN.rivetBodyD(s), n) - ring(r.thread, n)) * RN.rivetBody(s, +i);
    const bb = g.stats.bbox;
    ok([...g.results.values()].every((x) => x.status === 'ok') && g.stats.volume > 0 && near(g.stats.volume, want, 0.01) && near(bb.max[1] - bb.min[1], r.flangeH + RN.rivetBody(s, +i)), z.name + ': flange, body, bore through (' + g.stats.volume?.toFixed(3) + ' / ' + want.toFixed(3) + ')');
  }
  const part = P.readPart(P.toJSON(SP.makeTemplate('rivet-nut', 'M6/1')));
  ok(part.name === 'Rivet nut M6, grip 3.0 to 5.5' && part.material.name === 'Steel' && part.configs.rows.length === 12 && part.params.vars.map((v) => v.name).join() === 'd,D,k,b,l' && part.stdPart.family === 'rivet-nut', 'name, steel, parameters, configurations');
  const asm = A.newAssembly(); A.insertPart(asm, part);
  const rows = AF.findFasteners(asm, new Map());
  ok(rows.length === 1 && rows[0].kind === 'nut' && rows[0].known, 'Find fasteners counts it as a nut');
}

// ---- the drawing callout and the hole table's row
{
  const DR = await import(DEV + 'drawing.js');
  const x = on(2), holes = DR.partHoles(x.part, x.g);
  ok(holes?.length === 1 && holes[0].callout === 'Rivet nut M5, grip 0.5 to 3.0, Ø7 THRU', 'callout: ' + holes?.[0]?.callout);
  const none = on(8);
  ok(DR.partHoles(none.part, none.g)[0].callout === 'Rivet nut M5, Ø7 THRU', 'no range fits: the callout names none');
}

console.log(`test-mw734-rivet-nut: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

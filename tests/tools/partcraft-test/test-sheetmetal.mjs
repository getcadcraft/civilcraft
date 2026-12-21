#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-sheetmetal.mjs — PartCraft sheet metal (0.4 P15–P17) on the exact kernel (OpenCascade in Node): the bent profile
 * (sheetmetal.js) against hand geometry, base flanges (a plate; an open profile bent with radius r, thickness either
 * side), edge flanges (90° and 45°, flipped, offsets with bend reliefs), the K-factor flat length, refusals, the file
 * format and dependencies. Every volume is checked against a closed form worked out beside it.
 *   node tools/partcraft-test/test-sheetmetal.mjs [--verbose]    (or runSheetMetalTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');
const PI = Math.PI;

/** An edge flange whose leg takes its outline and holes from a sketch (sheet-profile.js; mesh kernel, sheet-unfold.js). */
export async function runProfileTests({ ok, section, oc }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const B = await import(DEV + 'brep.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const BA = (PI / 2) * (2 + 0.44 * 2);   // 90°, r 2, t 2, K 0.44
  const front = { kind: 'base', name: 'front' };
  const loop = (sk, pts) => { const first = S.addLine(sk, pts[0], pts[1]); let prev = first; for (let i = 2; i < pts.length; i++) prev = S.addLine(sk, prev.p2, pts[i]); S.addLine(sk, prev.p2, first.p1); };
  /** A tab x0 … x0 + 40: straight sides 10 high, a half round of radius 20 on top (30 in all), two 5 mm holes 12 up. */
  const tab = (sk, x0 = 30, holes = [[10, 12], [30, 12]]) => {
    S.addLine(sk, [x0, 0], [x0 + 40, 0]); S.addLine(sk, [x0 + 40, 0], [x0 + 40, 10]); S.addArc(sk, [x0 + 20, 10], [x0 + 40, 10], [x0, 10]); S.addLine(sk, [x0, 10], [x0, 0]);
    for (const [a, b] of holes) S.addCircle(sk, [x0 + a, b], 2.5);
  };
  const make = (draw, extra = {}) => {
    const part = P.newPart('Tab');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const top = sk.entities.filter((e) => e.type === 'line')[2].id;
    const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
    const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44 });
    const o = S.newSketch(); if (draw) draw(o);
    const os = P.addFeature(part, 'sketch', { plane: front, sketch: o });
    const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] }, angle: 90, length: 20, ...(draw ? { profile: os.id } : {}), ...extra });
    return { part, base, os, fl };
  };
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const flat = (part) => { const r = build(part); if (why(r)) throw new Error(why(r)); return { r, fl: U.flatFromRegen(part, r) }; };
  const circles = (fl) => fl.segs.filter((s) => s.type === 'circle').sort((a, b) => a.c[0] - b.c[0]);
  const atHoles = (fl, list) => circles(fl).length === list.length && circles(fl).every((c, i) => near(c.r, 2.5) && near(c.c[0], list[i][0], 1e-4) && near(c.c[1], list[i][1], 1e-4));

  section('sheet metal: an edge flange with its outline and holes from a sketch');
  try {
    const { part, os, fl: f, base } = make((o) => tab(o));
    let { r, fl } = flat(part);
    // plate 12000, two 2 × 4 × 2 reliefs, a 40 long bend (section 3π), the leg (400 + 200π − 2 holes) × 2
    const vol = 12000 - 32 + 40 * 3 * PI + 2 * (400 + 200 * PI - 12.5 * PI);
    ok(r.stats.bodies === 1 && Math.abs(r.stats.volume - vol) < 2e-3 * vol, `one body, volume ${r.stats.volume.toFixed(2)} ≈ ${vol.toFixed(2)}`);
    ok(near(r.stats.bbox.max[2], 4 + 30, 1e-6) && near(r.stats.bbox.max[1], 64, 1e-6), 'the tab stands 30 past the bend, outside face at y 64');
    const area = 6000 - 16 + 40 * BA + 400 + 200 * PI - 12.5 * PI;
    ok(near(fl.box.y1 - fl.box.y0, 60 + BA + 30, 0.05) && Math.abs(fl.area - area) < 2e-3 * area, `flat ${(fl.box.y1 - fl.box.y0).toFixed(3)} deep, area ${fl.area.toFixed(2)} ≈ ${area.toFixed(2)}`);
    ok(atHoles(fl, [[40, 60 + BA + 12], [60, 60 + BA + 12]]), `both holes true circles, 12 past the bend: ${JSON.stringify(circles(fl).map((c) => c.c))}`);
    const arc = fl.segs.filter((s) => s.type === 'arc' && near(s.r, 20, 1e-6));
    ok(arc.length === 1 && near(arc[0].c[0], 50, 1e-4) && near(arc[0].c[1], 60 + BA + 10, 1e-4), 'the round end is one arc of radius 20 in the flat');
    ok(fl.bends.length === 1 && near(Math.abs(fl.bends[0].b[0] - fl.bends[0].a[0]), 40) && near(Math.min(fl.bends[0].a[0], fl.bends[0].b[0]), 30), 'the bend line is 40 long, from x 30');
    ok(r.faces.some((q) => q.type === 'cylinder' && near(q.r, 2.5)), 'the solid has the hole faces');
    const info = r.results.get(f.id).info;
    ok(near(info.edgeLen, 100) && near(info.run, 40) && near(info.lengthUsed, 30, 1e-2), 'the panel is told the edge, the bend and the height');
    // change a hole: both follow
    const hole = os.sketch.entities.filter((e) => e.type === 'circle')[0], c = os.sketch.entities.find((e) => e.id === hole.c);
    c.x = 45; c.y = 18;
    ({ fl } = flat(part));
    ok(atHoles(fl, [[45, 60 + BA + 18], [60, 60 + BA + 12]]), 'a hole moved in the sketch moves in the flat');
    // the file: the profile is kept and versioned; without it neither
    const text = P.toJSON(part), back = P.readPart(text);
    ok(JSON.parse(text).version === 111 && back.features.find((x) => x.id === f.id).profile === os.id, 'saved with its profile, version 111');
    ok(P.dependsOn(f).includes(os.id) && P.dependents(part, os.id).some((x) => x.id === f.id), 'the flange depends on the sketch');
    delete f.profile;
    ({ fl } = flat(part));
    ok(JSON.parse(P.toJSON(part)).version < 111 && near(fl.box.y1 - fl.box.y0, 60 + BA + 20) && !circles(fl).length && near(fl.area, 100 * (80 + BA), 1e-6), 'profile cleared: the rectangle returns, and the file says no new version');
    // flipped: X starts at the other end (the left one seen from inside the bend)
    const flip = make((o) => loop(o, [[0, 0], [30, 0], [30, 15], [0, 15]]), { flip: true });
    ({ r, fl } = flat(flip.part));
    ok(near(Math.min(fl.bends[0].a[0], fl.bends[0].b[0]), 70) && !fl.bends[0].up && near(r.stats.bbox.min[2], -17 - 0, 1e-6), 'flipped: X runs from the other end, the bend goes down');
    // a rectangle drawn as an outline is the plain flange
    const a = make((o) => loop(o, [[0, 0], [100, 0], [100, 20], [0, 20]])), b = make(null);
    const x = flat(a.part), y = flat(b.part);
    ok(near(x.r.stats.volume, y.r.stats.volume, 1e-3) && near(x.fl.area, y.fl.area, 1e-3), `a 100 × 20 outline is the plain 20 flange (${x.r.stats.volume} = ${y.r.stats.volume})`);
    // an edge flange on the shaped tab's own straight side
    const g = make((o) => tab(o));
    const rg = build(g.part), side = rg.edges.filter((e) => e.type === 'line').find((e) => near(e.at[0], 70, 1e-6) && e.at[2] > 5);
    ok(!!side, 'the tab has a side edge to pick');
    const g2 = P.addFeature(g.part, 'sheetflange', { edge: { faces: [...side.faces], at: [...side.at] }, angle: 90, length: 5 }), r2 = build(g.part);
    ok(r2.results.get(g2.id).status === 'ok' && r2.stats.bodies === 1, `an edge flange on the tab's own side: ${why(r2)}`);
    // refusals, each in its own words
    const refused = (draw, re, what, extra) => { const q = make(draw, extra), res = build(q.part).results.get(q.fl.id); ok(res.status === 'error' && re.test(res.message), `${what}: ${res.status} ${res.message || ''}`); };
    refused((o) => { S.addLine(o, [0, 0], [40, 0]); S.addLine(o, [40, 0], [40, 20]); }, /not closed/, 'open outline');
    refused((o) => S.addPoint(o, 1, 1), /no closed shape/, 'nothing drawn');
    refused((o) => loop(o, [[0, 1], [40, 1], [40, 20], [0, 20]]), /does not reach the bend line/, 'above the bend line');
    refused((o) => loop(o, [[0, -1], [40, -1], [40, 20], [0, 20]]), /goes below the bend line/, 'below the bend line');
    refused((o) => loop(o, [[0, 0], [10, 0], [10, 5], [30, 5], [30, 0], [40, 0], [40, 20], [0, 20]]), /more than one place/, 'two sides on the bend line');
    refused((o) => loop(o, [[0, 0], [40, 0], [0, 20], [40, 20]]), /crosses or touches itself/, 'an outline that crosses itself');
    refused((o) => { loop(o, [[0, 0], [40, 0], [40, 20], [0, 20]]); S.addCircle(o, [20, 1], 2.5); }, /A hole touches or crosses/, 'a hole across the bend line');
    refused((o) => { loop(o, [[0, 0], [40, 0], [40, 20], [0, 20]]); S.addCircle(o, [40, 10], 2.5); }, /A hole touches or crosses/, 'a hole across the outline');
    refused((o) => { loop(o, [[0, 0], [40, 0], [40, 20], [0, 20]]); S.addCircle(o, [10, 10], 3); S.addCircle(o, [14, 10], 3); }, /Two holes overlap/, 'holes on each other');
    refused((o) => { loop(o, [[0, 0], [40, 0], [40, 20], [0, 20]]); S.addCircle(o, [60, 10], 3); }, /two separate shapes/, 'two outlines');
    refused((o) => loop(o, [[80, 0], [120, 0], [120, 20], [80, 20]]), /past the edge/, 'a side past the edge');
    refused((o) => tab(o), /cannot be split into segments/, 'segments and an outline', { segments: [{ start: 0, width: 10, length: 10, angle: 90 }] });
    // the exact kernel says it does not build it
    const ex = make((o) => tab(o)), er = B.regenerateBrep(ex.part, oc).results.get(ex.fl.id);
    ok(er.status === 'error' && /mesh kernel only/.test(er.message), `exact kernel: ${er.message}`);
    // corner closure wants rectangles
    const k = make((o) => loop(o, [[0, 0], [100, 0], [100, 20], [0, 20]]));
    const right = k.part.features[0].sketch.entities.filter((e) => e.type === 'line')[1].id;
    const f2 = P.addFeature(k.part, 'sheetflange', { edge: { faces: [`${k.base.id}.end`, `${k.base.id}.side:${right}`], at: [100, 30, 2] }, angle: 90, length: 20 });
    const cn = P.addFeature(k.part, 'sheetcorner', { flanges: [k.fl.id, f2.id] });
    const cr = build(k.part).results.get(cn.id);
    ok(cr.status === 'error' && /rectangular flanges/.test(cr.message), `corner closure refused: ${cr.message}`);
  } catch (e) { ok(false, `profile: ${e.stack || e.message}`); }
  K.clearCheckpoints();
}

/** MW.728: the Slit bend relief: the solid of None, two open cut lines in the flat, on both kernels and in both DXFs. */
export async function runSlitTests({ ok, section, oc }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const B = await import(DEV + 'brep.js');
  const K = await import(DEV + 'kernel.js');
  const FL = await import(DEV + 'sheet-flat.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const X = await import(DEV + 'export.js');
  const X2 = await import(DEV + 'dxf2000-export.js');
  const D = await import(DEV + 'drawing.js');
  const TP = await import(DEV + 'template-pdf.js');
  const L = await import(DEV + 'laser-ui.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const plate = (offsets, relief) => {
    const part = P.newPart('Slit');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const top = sk.entities.filter((e) => e.type === 'line')[2].id;
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44 });
    const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] }, angle: 90, length: 20, offsets, relief });
    return { part, fl };
  };
  // each slit runs from the plate's edge (y 60) inward by r + t = 4
  const atEdge = (slits, xs) => slits.length === xs.length && slits.map((s) => [s.a, s.b]).sort((p, q) => p[0][0] - q[0][0])
    .every(([a, b], i) => near(a[0], xs[i]) && near(b[0], xs[i]) && near(a[1], 60) && near(b[1], 56));
  const length = (fl) => fl.segs.reduce((n, g) => n + (g.type === 'line' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) : 0), 0);

  section('sheet metal: a slit bend relief (0.15 MW.728)');
  {
    const slit = plate([10, 10], 'slit'), none = plate([10, 10], 'none');
    const flats = [];
    for (const [name, solid, flat] of [
      ['exact', (p) => B.regenerateBrep(p, oc), (p) => FL.sheetFlat(p, oc)],
      ['mesh', (p) => K.regenerate(p, M, { checkpoints: false }), (p) => U.flatFromRegen(p, K.regenerate(p, M, { checkpoints: false }))],
    ]) {
      const a = solid(slit.part), b = solid(none.part);
      ok([...a.results.values()].every((x) => x.status === 'ok') && near(a.stats.volume, b.stats.volume, 1e-9 * b.stats.volume), `${name}: the solid with Slit is the solid with None (${a.stats.volume} = ${b.stats.volume})`);
      const fs1 = flat(slit.part), fn = flat(none.part);
      flats.push(fs1);
      ok(atEdge(fs1.slits, [10, 90]), `${name}: two slits at x 10 and 90, from the edge 4 inward (${JSON.stringify(fs1.slits)})`);
      ok(near(fs1.area, fn.area, 1e-6) && near(length(fs1), length(fn), 1e-6) && fn.slits.length === 0 && near(fs1.box.y1, fn.box.y1), `${name}: outline and area are those of the whole plate (${fs1.area}); None has no slit`);
      // one offset end: the slit stands at that end of the bend line, whichever way this kernel runs the edge
      for (const offsets of [[10, 0], [0, 15]]) {
        const one = flat(plate(offsets, 'slit').part), bl = one.bends[0], o = offsets[0] || offsets[1];
        const x = one.slits[0]?.a[0];
        ok(atEdge(one.slits, [x]) && (near(x, o) || near(x, 100 - o)) && (near(x, bl.a[0]) || near(x, bl.b[0])), `${name}: offsets ${offsets.join(' / ')}: one slit, at the offset end of the bend line (${JSON.stringify(one.slits)}, bend x ${bl.a[0]}…${bl.b[0]})`);
      }
      ok(flat(plate([0, 0], 'slit').part).slits.length === 0 && flat(plate([10, 10], 'rect').part).slits.length === 0, `${name}: no offset, or a rectangular slot: no slit`);
    }
    for (const fl of flats) {
      const count = (text, layer) => text.split(/\r\n  0\r\n/).filter((e) => e.startsWith('LINE') && e.includes(`\r\n${layer}\r\n`)).length;
      const plain = { ...fl, slits: [] };
      for (const [name, write] of [['R12', X.dxfFlat], ['R2000', X2.dxf2000Flat]]) {
        const w = write(fl).text, w0 = write(plain).text;
        ok(count(w, 'OUTLINE') === count(w0, 'OUTLINE') + 2 && count(w, 'BEND') === count(w0, 'BEND') && count(w, 'BEND') === 1, `DXF ${name}: the two slits are lines on OUTLINE, the bend line stays on BEND`);
      }
      ok(D.flatSegments(fl).length === D.flatSegments(plain).length + 2, 'the drawing flat view draws the two slits');
      ok(TP.outlineOfFlat(fl).cut.length === TP.outlineOfFlat(plain).cut.length + 2, 'the full-size template cuts them');
      const cut = L.flatInput([fl]).shapes.filter((s) => s.layer === 'CUT' && s.closed === false);
      ok(cut.length === 1 && cut[0].loops.length === 2, 'the laser program gets two open cut lines');
    }
    ok(P.fileVersion(slit.part) === 89 && P.fileVersion(none.part) < 89, `only a part with a slit needs the newer file version (${P.fileVersion(slit.part)} / ${P.fileVersion(none.part)})`);
    const back = P.readPart(P.toJSON(slit.part));
    ok(back.features.at(-1).relief === 'slit', 'Slit survives save and open');
  }
}

/** MW.754: an edge flange in segments, and a Corner set to Trim to bend (mesh kernel). */
export async function runSegmentTests({ ok, section }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const X = await import(DEV + 'export.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
  const build = (part) => K.regenerate(part, M, { checkpoints: false });
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const TH = 2, R = 2, K44 = 0.44;
  /** A plate with the outline pts; → { part, base, edge(i, at): the edge ref on the top face of line i }. */
  const plate = (pts) => {
    const part = P.newPart('Seg');
    const sk = S.newSketch();
    const lines = [];
    let prev = null;
    for (let i = 0; i < pts.length; i++) { const l = S.addLine(sk, prev ? prev.p2 : pts[i], i + 1 < pts.length ? pts[i + 1] : lines[0].p1); lines.push(l); prev = l; }
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: sk });
    const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: TH, r: R, k: K44 });
    const edge = (i) => ({ faces: [`${base.id}.end`, `${base.id}.side:${lines[i].id}`], at: [(pts[i][0] + pts[(i + 1) % pts.length][0]) / 2, (pts[i][1] + pts[(i + 1) % pts.length][1]) / 2, TH] });
    return { part, base, edge };
  };
  const rect = () => plate([[0, 0], [200, 0], [200, 100], [0, 100]]);
  const area = (deg) => (deg * PI / 180) * ((R + TH) ** 2 - R ** 2) / 2;   // the bend's cross-section
  const wall = (deg, L) => area(deg) + L * TH;
  const segs = [{ start: 10, width: 40, length: 20, angle: 90 }, { start: 70, width: 60, length: 30, angle: 90 }, { start: 150, width: 40, length: 15, angle: 45 }];

  section('sheet metal: an edge flange in segments (0.15 MW.754)');
  {
    const { part, edge } = rect();
    const fl = P.addFeature(part, 'sheetflange', { edge: edge(0), segments: segs.map((x) => ({ ...x })) });
    const r = build(part);
    const reliefs = 6 * fl.reliefWidth * (R + TH) * TH;
    const want = 200 * 100 * TH - reliefs + segs.reduce((n, g) => n + g.width * wall(g.angle, g.length), 0);
    ok(!why(r) && near(r.stats.volume, want, 2e-3 * want), `three segments, a relief beside all six inner ends: volume ${r.stats.volume} ≈ ${want} (${why(r)})`);
    const f = U.flatFromRegen(part, r);
    const wantArea = 200 * 100 - reliefs / TH + segs.reduce((n, g) => n + g.width * ((g.angle * PI / 180) * (R + K44 * TH) + g.length), 0);
    ok(f.bends.length === 3 && f.bends.map((b) => +Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]).toFixed(4)).sort((a, b) => a - b).join() === '40,40,60' && near(f.area, wantArea, 1e-2), `flat: three tabs, three bend lines 40, 60, 40 long, area ${f.area} = ${wantArea}`);
    ok((X.dxfFlat(f).text.match(/\r\nBEND\r\n/g) || []).length >= 3, 'the DXF has the three bend lines');
    fl.relief = 'slit';
    const sl = U.flatFromRegen(part, build(part));
    ok(sl.slits.length === 6, `slit relief: six slits (${sl.slits.length})`);
    fl.relief = 'rect';
    ok(P.fileVersion(part) === 98, 'a part with segments says the file version that added them');
    const back = P.readPart(P.toJSON(part)).features.at(-1);
    ok(JSON.stringify(back.segments) === JSON.stringify(segs), 'segments survive save and open');
    const bad = (list, re, label) => { fl.segments = list; const x = build(part).results.get(fl.id); ok(x.status === 'error' && re.test(x.message), `${label}: "${x.message}"`); };
    bad([segs[0], { ...segs[1], start: 40 }], /Segments 1 and 2 overlap/, 'overlapping segments refused');
    bad([segs[0], { ...segs[1], start: 50 }], /Segments 1 and 2 touch/, 'touching segments refused');
    bad([segs[2], { ...segs[1], start: 180 }, segs[0]], /Segment 2 ends at 240/, 'a segment past the edge refused');
    delete fl.segments;
    ok(P.fileVersion(part) < 89, 'without segments the older file version');
  }

  section('sheet metal: Corner, Trim to bend (0.15 MW.754)');
  const gap = 1.5, c = gap / Math.SQRT2;
  /** Two flanges on two edges and a trimming corner; → { part, r, plateVolume }. */
  const corner = (p, e1, e2, angle) => {
    const a = P.addFeature(p.part, 'sheetflange', { edge: p.edge(e1), angle, length: 20 });
    const b = P.addFeature(p.part, 'sheetflange', { edge: p.edge(e2), angle, length: 20 });
    P.addFeature(p.part, 'sheetcorner', { flanges: [a.id, b.id], corner: 'trim', gap });
    return build(p.part);
  };
  /** The shortest distance between the ends of the two walls outside the plate (walls on the lines y = 0 and x = 0). */
  const apart = (r) => {
    const Q = r.mesh.positions;
    let ax = Infinity, by = Infinity;
    for (let i = 0; i < Q.length; i += 3) { if (Q[i + 1] < -0.01) ax = Math.min(ax, Q[i]); if (Q[i] < -0.01) by = Math.min(by, Q[i + 1]); }
    return Math.hypot(ax, by);
  };
  {
    const p = rect(), r = corner(p, 0, 3, 90);
    const want = 200 * 100 * TH + (200 - c + 100 - c) * wall(90, 20);
    ok(!why(r) && near(r.stats.volume, want, 2e-3 * want), `adjacent edges, 90°: each wall ${c.toFixed(4)} short, volume ${r.stats.volume} ≈ ${want} (${why(r)})`);
    ok(near(apart(r), gap, 2e-3), `the walls stand ${apart(r)} apart, typed ${gap}`);
    const f = U.flatFromRegen(p.part, r);
    const lens = f.bends.map((b) => +Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]).toFixed(3)).sort((a, b) => a - b);
    ok(near(lens[0], 100 - c, 2e-3) && near(lens[1], 200 - c, 2e-3), `flat: bend lines ${lens.join(' and ')} long`);
    ok(P.fileVersion(p.part) === 98 && P.readPart(P.toJSON(p.part)).features.at(-1).corner === 'trim', 'Trim to bend survives save and open, at the new file version');
  }
  {   // walls that lean back over the sheet would run through each other; trimmed, their volumes simply add
    const p = rect(), r = corner(p, 0, 3, 135);
    const reach = R * Math.sin(135 * PI / 180) + 20 * Math.cos(135 * PI / 180);
    const cut = c - reach;
    const want = 200 * 100 * TH + (300 - 2 * cut) * wall(135, 20);
    ok(!why(r) && near(r.stats.volume, want, 3e-3 * want), `135° walls: ${cut.toFixed(4)} off each, volume ${r.stats.volume} ≈ ${want}: nothing overlaps (${why(r)})`);
  }
  {   // a flange in segments trims the segment that reaches the corner
    const p = rect();
    const a = P.addFeature(p.part, 'sheetflange', { edge: p.edge(0), segments: [{ start: 0, width: 50, length: 20, angle: 90 }, { start: 80, width: 120, length: 20, angle: 90 }] });
    const b = P.addFeature(p.part, 'sheetflange', { edge: p.edge(3), segments: [{ start: 0, width: 40, length: 20, angle: 90 }, { start: 60, width: 40, length: 20, angle: 90 }] });
    P.addFeature(p.part, 'sheetcorner', { flanges: [a.id, b.id], corner: 'trim', gap });
    const r = build(p.part);
    ok(!why(r) && near(apart(r), gap, 2e-3), `segmented flanges: the two walls at the corner stand ${apart(r)} apart (${why(r)})`);
  }
}

/** 0.16: an edge flange whose bend unfolds by its own K-factor or bend allowance (mesh kernel). */
export async function runOwnBendTests({ ok, section }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const PP = await import(DEV + 'params-part.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
  const M = await Module(); M.setup();
  const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;

  section('sheet metal: a flange with its own K-factor or bend allowance');
  const th = PI / 2, table = { kind: 'allowance', rows: [[2, 2, 90, 6]] };
  const sh = { t: 2, r: 2, k: 0.44 };
  ok(SM.bendOf(sh, th, 2).from === 'k' && near(SM.bendOf(sh, th, 2).ba, 4.524), 'bendOf: the sheet\'s K, 4.524');
  const ok33 = SM.bendOf({ ...sh, table }, th, 2, { k: 0.33 });
  ok(ok33.from === 'own-k' && near(ok33.ba, 4.178) && !ok33.missing && near(ok33.deduction, 8 - ok33.ba), 'bendOf: an own K beside a table with a row for the bend: the table is not read');
  const o5 = SM.bendOf({ ...sh, table }, th, 2, { ba: 5 });
  ok(o5.from === 'own-ba' && o5.ba === 5 && near(o5.deduction, 3), 'bendOf: an own allowance 5, deduction 3');
  ok(SM.bendOf({ ...sh, table }, th, 2).from === 'table', 'bendOf: with none of its own the table is read');

  const front = { kind: 'base', name: 'front' };
  const make = (extra = {}, baseExtra = {}, second = false) => {
    const part = P.newPart('Tab');
    const sk = S.newSketch(); S.addRect(sk, [0, 0], [100, 60]);
    const lines = sk.entities.filter((e) => e.type === 'line').map((e) => e.id);
    const s = P.addFeature(part, 'sketch', { plane: front, sketch: sk });
    const base = P.addFeature(part, 'sheetbase', { sketch: s.id, t: 2, r: 2, k: 0.44, ...baseExtra });
    const o = S.newSketch();
    S.addLine(o, [30, 0], [70, 0]); S.addLine(o, [70, 0], [70, 10]); S.addArc(o, [50, 10], [70, 10], [30, 10]); S.addLine(o, [30, 10], [30, 0]);
    for (const x of [40, 60]) S.addCircle(o, [x, 12], 2.5);
    const os = P.addFeature(part, 'sketch', { plane: front, sketch: o });
    const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${lines[2]}`], at: [50, 60, 2] }, angle: 90, length: 20, profile: os.id, ...extra });
    const fl2 = second ? P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${lines[0]}`], at: [50, 0, 2] }, angle: 90, length: 20 }) : null;
    return { part, base, fl, fl2 };
  };
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const run = (part) => { const r = K.regenerate(part, M, { checkpoints: false }); if (why(r)) throw new Error(why(r)); return { r, fl: U.flatFromRegen(part, r) }; };
  const h = (fl) => fl.box.y1 - fl.box.y0, w = (fl) => fl.box.x1 - fl.box.x0;
  const beyond = (fl) => { const b = fl.bends.at(-1), c = fl.segs.find((x) => x.type === 'circle'); return Math.abs(c.c[1] - b.a[1]); };
  try {
    const plain = run(make().part);
    ok(near(w(plain.fl), 100) && near(h(plain.fl), 94.524) && near(beyond(plain.fl), 14.262), `the sheet's setting: 100 × 94.524 (${h(plain.fl)})`);
    for (const [extra, len, hole, from] of [[{ unfold: 'k', ownK: 0.33 }, 94.178, 14.089, 'own-k'], [{ unfold: 'allowance', ownBa: 5 }, 95, 14.5, 'own-ba']]) {
      const got = run(make(extra).part);
      ok(near(h(got.fl), len) && near(beyond(got.fl), hole) && got.fl.bends[0].from === from, `${from}: blank 100 × ${len} (${h(got.fl)}), hole ${hole} beyond the bend line (${beyond(got.fl)})`);
      ok(near(got.r.stats.volume, plain.r.stats.volume, 1e-9), `${from}: the folded solid is as it was (${got.r.stats.volume})`);
    }
    const two = run(make({ unfold: 'k', ownK: 0.33 }, {}, true).part);
    ok(near(two.fl.bends[0].ba, 4.178) && near(two.fl.bends[1].ba, 4.524) && two.fl.bends[1].from === 'k', 'a second flange on the sheet\'s setting keeps 0.44');
    const tb = run(make({ unfold: 'k', ownK: 0.33 }, { table }, true).part);
    ok(near(tb.fl.bends[0].ba, 4.178) && near(tb.fl.bends[1].ba, 6) && tb.fl.bends[1].from === 'table', 'beside a bend table: only the flange on the sheet\'s setting reads it');

    const seg = (angle2, extra) => { const x = make(extra); delete x.fl.profile; x.fl.segments = [{ start: 0, width: 30, length: 20, angle: 90 }, { start: 60, width: 30, length: 20, angle: angle2 }]; return K.regenerate(x.part, M, { checkpoints: false }); };
    ok(/different angles/.test(why(seg(45, { unfold: 'allowance', ownBa: 5 }))), 'segments of 90° and 45° with a typed allowance: refused in words');
    ok(!why(seg(90, { unfold: 'allowance', ownBa: 5 })), 'segments of one angle with a typed allowance: built');
    const sk = seg(45, { unfold: 'k', ownK: 0.33 });
    const skFl = sk.results && !why(sk);
    ok(skFl, 'segments of 90° and 45° with an own K: built ' + why(sk));

    const file = make({ unfold: 'k', ownK: 0.33 }).part;
    const j = JSON.parse(P.toJSON(file));
    ok(j.version === 142 && SM.usesSheetOwnBend(file) && P.readPart(P.toJSON(file)).features.at(-1).ownK === 0.33, `a part with an own figure says version 142 (${j.version}) and reads back`);
    const none = make();
    const jn = JSON.parse(P.toJSON(none.part));
    ok(jn.version < 142 && !/unfold|ownK|ownBa/.test(P.toJSON(none.part)), `none: no keys, version ${jn.version}`);
    const refused = (change) => { const x = JSON.parse(P.toJSON(file)); Object.assign(x.features.at(-1), change); try { P.readPart(JSON.stringify(x)); return ''; } catch (e) { return e.message; } };
    ok(/own K-factor/.test(refused({ ownK: 0.6 })) && /own K-factor/.test(refused({ ownK: -0.1 })), 'the reader refuses an own K outside 0 to 0.5');
    ok(/own bend allowance/.test(refused({ unfold: 'allowance', ownBa: 0 })), 'the reader refuses an allowance that is not above 0');
    ok(!!refused({ unfold: 'deduction' }), 'the reader refuses an unknown choice');

    const par = make({ unfold: 'k', ownK: 0.33 }).part;
    const id = par.features.at(-1).id;
    par.params = { vars: [{ name: 'kk', expr: '0.2' }], links: [{ target: id + '.ownK', expr: 'kk' }] };
    PP.applyPartParams(par);
    ok(near(par.features.at(-1).ownK, 0.2, 1e-9) && near(h(run(par).fl), 90 + (PI / 2) * 2.4), 'own K tied to a parameter drives the blank');
  } catch (e) { ok(false, 'own unfold figure: ' + e.stack); }
  K.clearCheckpoints();
}

export async function runSheetMetalTests({ ok, section, oc, skip = (m) => console.log('  skip ' + m) }) {
  await runOwnBendTests({ ok, section });
  await runSlitTests({ ok, section, oc });
  await runSegmentTests({ ok, section });
  await runProfileTests({ ok, section, oc });
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const B = await import(DEV + 'brep.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const rel = (a, b, r = 1e-9) => Math.abs(a - b) <= r * Math.max(1, Math.abs(b));
  const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
  const xb = (part) => B.regenerateBrep(part, oc);
  const allOk = (r) => [...r.results.values()].every((x) => x.status === 'ok');
  const why = (r) => [...r.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => `${k}: ${x.message}`).join('; ');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
  /** An open chain of lines through pts. */
  const chain = (sk, pts) => { let prev = null; for (let i = 0; i + 1 < pts.length; i++) prev = S.addLine(sk, prev ? prev.p2 : pts[i], pts[i + 1]); };
  const bbox = (r) => r.stats.bbox || r.stats.box;

  // ======================================================================================
  section('sheet metal: the bent profile (sheetmetal.js)');
  {
    const U = [[0, 30], [0, 0], [40, 0], [40, 30]];
    for (const [side, rPath, straight, label] of [[1, 4, [26, 32, 26], 'inside (toward the bends: the path is the outer face, bend radius r + t on it)'], [-1, 2, [28, 36, 28], 'outside (the path is the inner face, radius r)']]) {
      const bp = SM.bentProfile(U, { t: 2, r: 2, side });
      const S0 = bp.loop.segs;
      let gap = 0;
      for (let i = 0; i < S0.length; i++) { const a = S0[i].b, b = S0[(i + 1) % S0.length].a; gap = Math.max(gap, Math.hypot(a[0] - b[0], a[1] - b[1])); }
      let A = 0; const Q = bp.loop.poly; for (let i = 0; i < Q.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length]; A += a[0] * b[1] - a[1] * b[0]; }
      // area = straights × t + two quarter annuli (π/4)((r+t)² − r²) = 3π each; the polygon of 16-step arcs is a little under
      const exact = straight.reduce((s, x) => s + x, 0) * 2 + 6 * PI;
      ok(S0.length === 12 && gap === 0 && bp.bends.every((b) => b.rPath === rPath) && bp.straights.every((s, i) => near(s, straight[i], 1e-12)) && rel(Math.abs(A / 2), exact, 2e-3), `U channel, thickness ${label}: 12 segments joined exactly, straights ${bp.straights.map((s) => +s.toFixed(6)).join(', ')}, area ≈ ${exact.toFixed(4)}`);
    }
    const bp = SM.bentProfile(U, { t: 2, r: 2, side: 1 });
    const fl = SM.flatOfProfile(bp, 2, 0.44);
    // flat = straights 84 + 2 bend allowances (π/2)(r + k t) = (π/2)(2 + 0.88)
    ok(rel(fl.length, 84 + 2 * (PI / 2) * 2.88, 1e-12) && fl.lines.length === 2 && near(fl.lines[0].at, 26 + (PI / 2) * 2.88 / 2, 1e-12) && near(fl.lines[0].angle, 90, 1e-9), `flat length with K 0.44: 84 + π·2.88 = ${fl.length.toFixed(6)}; bend lines at the middle of each bend (first at ${fl.lines[0].at.toFixed(4)})`);
    ok(rel(SM.bendAllowance(PI / 3, 1.5, 3, 0.33), (PI / 3) * (1.5 + 0.99), 1e-12), 'bend allowance θ(r + k t): 60°, r 1.5, t 3, K 0.33');
    const err = (pts, o) => { try { SM.bentProfile(pts, o); return ''; } catch (e) { return e.message; } };
    ok(/shorter than its bends need/.test(err([[0, 3], [0, 0], [40, 0]], { t: 2, r: 2, side: 1 })), `a leg shorter than its bend refused: "${err([[0, 3], [0, 0], [40, 0]], { t: 2, r: 2, side: 1 })}"`);
    ok(/straight on/.test(err([[0, 0], [10, 0], [20, 0]], { t: 1, r: 1 })) && /folds right back/.test(err([[0, 0], [10, 0], [0, 0.0000000001]], { t: 1, r: 1 })), 'two lines running straight on, and a 180° fold, are refused');
    const z = SM.bentProfile([[0, 20], [0, 0], [30, 0]], { t: 1, r: 0, side: 1 });
    ok(z.bends[0].rPath === 1 && z.bends[0].rIn === 0, 'radius 0: a sharp inside corner (the outside still turns about it with radius t)');
  }

  // ======================================================================================
  section('sheet metal: base flanges on the exact kernel');
  {
    // a plate: 100 × 60, t 2 → 12000
    let part = P.newPart('Plate');
    let sk = sketchOn(part, (s) => S.addRect(s, [0, 0], [100, 60]));
    let base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2 });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000), `plate from a closed profile: 100 × 60 × 2 = 12000 (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    base.reverse = true; r = xb(part);
    const bb = r.stats.bbox;
    ok(allOk(r) && rel(r.stats.volume, 12000) && (!bb || (near(bb.max[2], 0, 1e-6) && near(bb.min[2], -2, 1e-6))), 'reversed: the plate grows the other way (z −2…0)');

    // an open U: legs 30 / 40 / 30, t 2, r 2, depth 50
    for (const [reverse, straights] of [[false, 84], [true, 92]]) {
      part = P.newPart('Channel');
      sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
      base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50, reverse });
      r = xb(part);
      // (straights × t + 2 × 3π) × 50
      const v = (straights * 2 + 6 * PI) * 50;
      ok(allOk(r) && rel(r.stats.volume, v, 1e-9), `bent U channel, thickness ${reverse ? 'outside' : 'inside'}: (${straights}·2 + 6π)·50 = ${v.toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    }
    // the same U drawn from its other end: still inside
    part = P.newPart('Channel2');
    sk = sketchOn(part, (s) => chain(s, [[40, 30], [40, 0], [0, 0], [0, 30]]));
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, depth: 50 });
    r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, (84 * 2 + 6 * PI) * 50, 1e-9), `the U drawn from its other end: the thickness is still inside the bends (${r.stats.volume.toFixed(6)})`);
    const names = [...(r.faceNames || [])];
    ok(!P.EXACT_ONLY.has('sheetbase') && !P.EXACT_ONLY.has('sheetflange'), 'sheet metal is no longer exact-kernel only: the mesh kernel builds it (0.12 ORS4.3, test-ors4-sheet.mjs)');

    // refusals: an open chain with an arc, two separate chains
    part = P.newPart('Bad');
    sk = sketchOn(part, (s) => { chain(s, [[0, 10], [0, 0], [20, 0]]); S.addLine(s, [30, 0], [40, 0]); });
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1, r: 1 });
    r = xb(part);
    ok(!allOk(r) && /closed profile \(a plate\) or one open chain of lines/.test(why(r)), `two separate chains refused in words: "${why(r)}"`);
    part = P.newPart('Short');
    sk = sketchOn(part, (s) => chain(s, [[0, 3], [0, 0], [40, 0]]));
    P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2 });
    r = xb(part);
    ok(!allOk(r) && /Line 1 of the profile is 3 long/.test(why(r)), `a leg too short for its bend refused on the kernel too: "${why(r)}"`);
    void names;
  }

  // ======================================================================================
  section('sheet metal: edge flanges');
  {
    /** A 100 × 60 plate t 2 (z 0…2) and the edge between its top face and the side at y 60. */
    const plate = () => {
      const part = P.newPart('Bracket');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      return { part, base, edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] } };
    };
    // 90°, 20 long: + 100 × ((π/4)(4² − 2²) + 20·2) = 100 (3π + 40)
    let { part, base, edge } = plate();
    let fl = P.addFeature(part, 'sheetflange', { edge, angle: 90, length: 20 });
    let r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (3 * PI + 40), 1e-9), `edge flange 90°, length 20: 12000 + 100(3π + 40) = ${(12000 + 100 * (3 * PI + 40)).toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    let bb = r.stats.bbox;
    ok(!bb || (near(bb.max[1], 64, 1e-6) && near(bb.max[2], 24, 1e-6) && near(bb.min[2], 0, 1e-6)), 'it bends up from the top face: outside face at y 64 (60 + r + t), top at z 24 (2 + r + 20)');
    ok(P.dependsOn(fl).includes(base.id), 'the flange depends on the base flange (its edge)');
    ok(r.stats.solids === undefined || r.stats.solids === 1, 'one solid');
    fl.flip = true; r = xb(part); bb = r.stats.bbox;
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (3 * PI + 40), 1e-9) && (!bb || near(bb.min[2], -22, 1e-6)), `flipped: the same flange bends down from the bottom face (z down to −22) (${why(r) || 'ok'})`);
    fl.flip = false; fl.angle = 45; r = xb(part);
    // 45°: annulus sector (π/8)(16 − 4) = 1.5π
    ok(allOk(r) && rel(r.stats.volume, 12000 + 100 * (1.5 * PI + 40), 1e-9), `45°: 12000 + 100(1.5π + 40) (${r.stats.volume.toFixed(6)})`);
    // offsets 10 / 10 with 2-wide reliefs r + t = 4 deep through t 2: − 2 × 2·4·2; flange 80 long
    fl.angle = 90; fl.offsets = [10, 10]; r = xb(part);
    const vRel = 12000 - 2 * (2 * 4 * 2) + 80 * (3 * PI + 40);
    ok(allOk(r) && rel(r.stats.volume, vRel, 1e-9), `offsets 10 and 10: the flange is 80 long and two reliefs 2 × 4 × 2 are cut: ${vRel.toFixed(6)} (${r.stats.volume.toFixed(6)})${allOk(r) ? '' : ' — ' + why(r)}`);
    fl.relief = 'none'; r = xb(part);
    ok(allOk(r) && rel(r.stats.volume, 12000 + 80 * (3 * PI + 40), 1e-9), 'relief none: no slots');
    fl.offsets = [60, 50]; r = xb(part);
    ok(!allOk(r) && /offsets leave nothing/.test(why(r)), `offsets longer than the edge refused: "${why(r)}"`);
    // no base flange before it
    const lone = P.newPart('Lone');
    const lsk = sketchOn(lone, (s) => S.addRect(s, [0, 0], [10, 10]));
    const ex = P.addFeature(lone, 'extrude', { sketch: lsk.id, depth: 2 });
    P.addFeature(lone, 'sheetflange', { edge: { faces: [`${ex.id}.end`, `${ex.id}.side:x`], at: [5, 10, 2] }, angle: 90, length: 5 });
    r = xb(lone);
    ok(!allOk(r) && /needs a base flange before it/.test(why(r)), `a flange with no base flange before it: "${why(r)}"`);
    // the edge of a curved face
    ({ part, base, edge } = plate());
    P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:nope`], at: [50, 60, 2] }, angle: 90, length: 5 });
    r = xb(part);
    ok(!allOk(r) && /edge it uses is gone/.test(why(r)), `a flange whose edge is gone says so: "${why(r)}"`);
  }

  // ======================================================================================
  section('sheet metal: the flat pattern (sheet-flat.js) and its DXF');
  {
    const FL = await import(DEV + 'sheet-flat.js');
    const EX = await import(DEV + 'export.js');
    const plate = () => {
      const part = P.newPart('Bracket');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      return { part, base, edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] } };
    };
    const BA = (deg) => (deg * PI / 180) * (2 + 0.44 * 2);
    const types = (fl) => fl.segs.reduce((m, s) => ({ ...m, [s.type]: (m[s.type] || 0) + 1 }), {});
    // a plate alone: itself
    let { part, base, edge } = plate();
    let fl = FL.sheetFlat(part, oc);
    ok(fl.kind === 'plate' && rel(fl.area, 6000) && types(fl).line === 4 && !fl.bends.length, 'a plate alone lays flat as itself: 100 × 60, four lines, no bends');
    // + a 90° flange 20 long: the strip is the bend allowance (π/2)(r + k t) + 20 wide
    let f = P.addFeature(part, 'sheetflange', { edge, angle: 90, length: 20 });
    fl = FL.sheetFlat(part, oc);
    let bl = fl.bends[0];
    ok(rel(fl.area, 100 * (60 + BA(90) + 20)) && types(fl).line === 4 && near(fl.box.y1, 80 + BA(90), 1e-9) && near(fl.box.x1, 100, 1e-9), `90° flange: one rectangle 100 × (60 + ${BA(90).toFixed(6)} + 20), the seams merged into four lines (area ${fl.area.toFixed(6)})`);
    ok(fl.bends.length === 1 && near(bl.a[1], 60 + BA(90) / 2, 1e-9) && near(bl.b[1], 60 + BA(90) / 2, 1e-9) && near(Math.abs(bl.a[0] - bl.b[0]), 100, 1e-9) && bl.up && bl.angle === 90 && bl.r === 2, 'its bend line runs the whole edge in the middle of the bend (y 60 + BA/2), UP 90° R2');
    // offsets 10 / 10 with reliefs 2 × (r + t)
    f.offsets = [10, 10];
    fl = FL.sheetFlat(part, oc); bl = fl.bends[0];
    ok(rel(fl.area, 6000 - 2 * 2 * 4 + 80 * (BA(90) + 20)) && types(fl).line === 12 && near(Math.min(bl.a[0], bl.b[0]), 10, 1e-9) && near(Math.max(bl.a[0], bl.b[0]), 90, 1e-9), `offsets 10 / 10: the strip is 80 wide, the two 2 × 4 reliefs are notches in the plate — 12 lines, area ${fl.area.toFixed(6)}; the bend line from x 10 to 90`);
    f.offsets = [0, 0]; f.flip = true;
    fl = FL.sheetFlat(part, oc);
    ok(rel(fl.area, 100 * (60 + BA(90) + 20)) && !fl.bends[0].up, 'flipped: the same flat, the bend marked DOWN');
    f.flip = false; f.angle = 45;
    fl = FL.sheetFlat(part, oc);
    ok(rel(fl.area, 100 * (60 + BA(45) + 20)) && near(fl.bends[0].a[1], 60 + BA(45) / 2, 1e-9), `45°: the allowance is (π/4)(2 + 0.88) = ${BA(45).toFixed(6)}`);
    f.angle = 90;
    // a hole through the plate and one through the flange's leg (Ø6 along Y at x 50, z 14: 10 up the leg, which starts at z 2 + r)
    const hs = sketchOn(part, (s) => S.addCircle(s, [30, 30], 5));
    P.addFeature(part, 'extrude', { sketch: hs.id, op: 'cut', end: 'mid', depth: 10 });
    const ls = (() => { const sk = S.newSketch(); S.addCircle(sk, [50, -14], 3); return P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); })();
    P.addFeature(part, 'extrude', { sketch: ls.id, op: 'cut', end: 'mid', depth: 200 });
    const rr = xb(part);
    ok(allOk(rr), 'two holes cut after the flange' + (allOk(rr) ? '' : ': ' + why(rr)));
    fl = FL.sheetFlat(part, oc);
    const circles = fl.segs.filter((s) => s.type === 'circle');
    const plateHole = circles.find((c) => near(c.r, 5, 1e-9)), legHole = circles.find((c) => near(c.r, 3, 1e-9));
    ok(circles.length === 2 && plateHole && near(plateHole.c[0], 30, 1e-6) && near(plateHole.c[1], 30, 1e-6), 'the plate\'s hole is a circle in the flat where it was drawn (30, 30) R5');
    ok(legHole && near(legHole.c[0], 50, 1e-6) && near(legHole.c[1], 60 + BA(90) + 10, 1e-6), `the leg's hole comes along unfolded: centre (50, 60 + BA + 10) = (50, ${legHole ? legHole.c[1].toFixed(6) : '?'}) R3`);
    ok(rel(fl.area, 100 * (60 + BA(90) + 20) - 25 * PI - 9 * PI, 1e-9), 'area less both holes');
    // the DXF, read back by ezdxf
    const dxf = EX.dxfFlat(fl);
    ok(dxf.counts.line === 4 && dxf.counts.circle === 2 && dxf.counts.bend === 1 && dxf.counts.text === 1, `DXF: 4 lines and 2 circles on OUTLINE, 1 bend line, 1 note (${JSON.stringify(dxf.counts)})`);
    const PY = path.join(HERE, 'venv/bin/python');
    if (fs.existsSync(PY)) {
      const f1 = path.join(REPO, 'tmp', 'partcraft-flat.dxf');
      fs.mkdirSync(path.dirname(f1), { recursive: true });
      fs.writeFileSync(f1, dxf.text);
      const { execFileSync } = await import('node:child_process');
      const out = JSON.parse(execFileSync(PY, ['-c', `import sys, json, ezdxf
d = ezdxf.readfile(sys.argv[1]); m = d.modelspace()
au = d.audit()
lines = [[list(e.dxf.start)[:2], list(e.dxf.end)[:2]] for e in m.query('LINE[layer=="OUTLINE"]')]
circ = [[list(e.dxf.center)[:2], e.dxf.radius] for e in m.query('CIRCLE')]
bend = [e for e in m.query('LINE[layer=="BEND"]')]
txt = [e.plain_text() for e in m.query('TEXT')]
print(json.dumps({'errors': len(au.errors), 'lines': lines, 'circles': circ, 'bends': len(bend), 'bendLt': d.layers.get('BEND').dxf.linetype, 'text': txt, 'units': d.header.get('$INSUNITS')}))`, f1], { encoding: 'utf8' }));
      const xs = out.lines.flat().map((p) => p[0]), ys = out.lines.flat().map((p) => p[1]);
      ok(out.errors === 0 && out.lines.length === 4 && near(Math.max(...ys), 80 + BA(90), 1e-9) && near(Math.max(...xs), 100, 1e-9) && out.circles.length === 2 && out.bends === 1 && out.bendLt === 'DASHED' && out.units === 4, `ezdxf reads the DXF with no audit errors: the outline 100 × ${(80 + BA(90)).toFixed(6)} mm, 2 circles, the bend line on dashed layer BEND, units mm`);
      ok(out.text.length === 1 && /^UP 90° R2$/.test(out.text[0]), `the bend note reads "${out.text[0]}"`);
    } else skip('ezdxf not installed (tools/partcraft-test/venv)');
    // a bent U base: the developed rectangle
    const u = P.newPart('Channel');
    const us = sketchOn(u, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
    P.addFeature(u, 'sheetbase', { sketch: us.id, t: 2, r: 2, k: 0.44, depth: 50 });
    fl = FL.sheetFlat(u, oc);
    const L = 84 + 2 * (PI / 2) * 2.88;
    ok(fl.kind === 'bent' && rel(fl.area, L * 50) && fl.bends.length === 2 && near(fl.bends[0].a[0], 26 + (PI / 2) * 2.88 / 2, 1e-9) && fl.bends.every((b) => !b.up), `bent U channel: ${L.toFixed(6)} × 50 with two bend lines (first at ${fl.bends[0].a[0].toFixed(4)}); seen from the drawn (outside) face both bends go DOWN`);
    // flanges on a bent base: refused in words
    const err = (() => { try { FL.sheetFlat(u, oc); P.addFeature(u, 'sheetflange', { edge: { faces: ['f2.side:s0', 'f2.end'], at: [0, 15, 50] }, angle: 90, length: 5 }); FL.sheetFlat(u, oc); return ''; } catch (e) { return e.message; } })();
    ok(err === '' || /cannot be laid flat yet/.test(err), `an edge flange on a bent base flange: ${err ? '"' + err + '"' : 'the flange did not build, so the flat is the channel'}`);
    const none = (() => { try { FL.sheetFlat(P.newPart('Empty'), oc); return ''; } catch (e) { return e.message; } })();
    ok(/needs a base flange/.test(none), `no base flange: "${none}"`);
  }

  // ======================================================================================
  section('sheet metal: the file');
  {
    const part = P.newPart('File');
    let top = null;
    const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
    const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1.5, r: 3, k: 0.4 });
    P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 1.5] }, angle: 120, length: 12, offsets: [5, 0], relief: 'rect', reliefWidth: 1.5 });
    ok(P.fileVersion(part) === 3, 'a part with sheet metal is file version 3');
    const back = P.readPart(JSON.stringify({ ...part, version: P.fileVersion(part) }));
    const b2 = back.features[1], f2 = back.features[2];
    ok(b2.type === 'sheetbase' && b2.t === 1.5 && b2.r === 3 && b2.k === 0.4 && f2.type === 'sheetflange' && f2.angle === 120 && f2.offsets[0] === 5 && f2.reliefWidth === 1.5 && f2.edge.faces[0] === `${base.id}.end`, 'base and edge flange round-trip through the file');
    const bad = (mut) => { const j = JSON.parse(JSON.stringify({ ...part, version: 3 })); mut(j); try { P.readPart(JSON.stringify(j)); return ''; } catch (e) { return e.message; } };
    ok(/thickness, radius, K-factor or depth is bad/.test(bad((j) => { j.features[1].k = 0.9; })) && /angle or length is bad/.test(bad((j) => { j.features[2].angle = 0; })) && /offsets is bad/.test(bad((j) => { j.features[2].offsets = [-1, 0]; })) && /relief is bad/.test(bad((j) => { j.features[2].relief = 'round'; })), 'tampered values refused: K 0.9, angle 0, a negative offset, an unknown relief');
    ok(bad((j) => { j.features[2].edge = { faces: ['f99.end', 'f2.side:x'] }; }) !== '', 'an edge naming a feature that is not in the file is refused');
  }

  // ======================================================================================
  section('sheet metal: Perforate, holes in the flat pattern (0.14 MW.144)');
  {
    const K = await import(DEV + 'kernel.js');
    const U = await import(DEV + 'sheet-unfold.js');
    const SC = await import(DEV + 'script.js');
    const EX = await import(DEV + 'export.js');
    const CG = await import(DEV + 'cellgrid.js');
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    const build = (part) => K.regenerate(part, M, { checkpoints: false });
    const BA = (PI / 2) * (1.5 + 0.44 * 1.5);   // the flange's bend allowance, worked here
    /** A w × 120 plate, t 1.5, r 1.5, a 40 flange up on the far long edge. */
    const guard = (w = 200) => {
      const part = P.newPart('Guard');
      let top = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [w, 120]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 1.5, r: 1.5, k: 0.44 });
      const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [w / 2, 120, 1.5] }, angle: 90, length: 40 });
      return { part, sk, base, fl };
    };
    const perf = (part, face, props = {}) => P.addFeature(part, 'cellgrid', { ...CG.PERFORATE_DEFAULTS(), margin: 6, sketch: null, faces: [{ name: face }], ...props });
    const circles = (fl) => fl.segs.filter((s) => s.type === 'circle');

    let g = guard();
    const f = perf(g.part, `${g.base.id}.end`);
    let r = build(g.part), info = r.results.get(f.id).info, flat = U.flatFromRegen(g.part, r);
    // lattice 8 along, 4√3 between rows, in the 188 × 108 area: 15 rows, 23 or 22 holes
    let want = 0;
    for (let j = -20; j <= 20; j++) for (let i = -30; i <= 30; i++) { const x = i * 8 + (Math.abs(j) % 2) * 4, y = j * 4 * Math.sqrt(3); if (Math.abs(x) <= 94 - 2.5 + 1e-9 && Math.abs(y) <= 54 - 2.5 + 1e-9) want++; }
    ok(allOk(r) && info.cells === want && info.sheet === true, `the base face: ${info.cells} holes (the lattice written here: ${want}), open ${info.open} %, wall ${info.wall}${allOk(r) ? '' : ' — ' + why(r)}`);
    ok(near(info.open, 100 * want * CG.facetArea(f, g.part.resolution) / (188 * 108), 1e-3) && info.wall === 3, "open share = holes × the 64-sided 5 mm circle / (188 × 108); smallest wall 3");
    const cs = circles(flat);
    ok(cs.length === want && cs.every((c) => near(c.r, 2.5, 1e-9)), `every hole is in the flat as a circle of radius 2.5 (${cs.length})`);
    ok(cs.every((c) => c.c[0] >= 8.5 - 1e-4 && c.c[0] <= 191.5 + 1e-4 && c.c[1] >= 8.5 - 1e-4 && c.c[1] <= 111.5 + 1e-4), `none nearer than 6 to an edge or to where the bend starts (y 120): y ${Math.min(...cs.map((c) => c.c[1])).toFixed(3)}…${Math.max(...cs.map((c) => c.c[1])).toFixed(3)}`);
    ok(near(flat.area, 200 * (160 + BA) - want * PI * 6.25, 1e-5), 'the flat area is the blank less the holes');
    const dxf = EX.dxfFlat(flat, () => 'x').text;
    ok((dxf.match(/\r\n  0\r\nCIRCLE\r\n/g) || []).length === want, 'the DXF holds one CIRCLE per hole');

    const f2 = perf(g.part, `${g.fl.id}.side:leg`, { shape: 'square', size: 4, pitch: 6, margin: 3 });
    r = build(g.part); info = r.results.get(f2.id).info; flat = U.flatFromRegen(g.part, r);
    const lines = flat.segs.filter((s) => s.type === 'line');
    const onLeg = lines.filter((s) => Math.min(s.a[1], s.b[1]) >= 120 + BA + 3 - 1e-3 && Math.max(s.a[1], s.b[1]) <= 120 + BA + 40 - 3 + 1e-3);
    ok(allOk(r) && info.cells > 100 && onLeg.length === 4 * info.cells && lines.length === 4 + 4 * info.cells && circles(flat).length === want, `square holes on the flange face lie on the flange's part of the blank (${info.cells} squares, y from 120 + ${BA.toFixed(3)} + 3)${allOk(r) ? '' : ' — ' + why(r)}`);
    ok(near(flat.area, 200 * (160 + BA) - want * PI * 6.25 - info.cells * 16, 1e-4), 'area less the squares too');

    g = guard(240);
    const f3 = perf(g.part, `${g.base.id}.end`);
    r = build(g.part);
    const c3 = circles(U.flatFromRegen(g.part, r));
    ok(r.results.get(f3.id).info.cells > want && c3.length === r.results.get(f3.id).info.cells && Math.max(...c3.map((c) => c.c[1])) <= 111.5 + 1e-4, `the plate 240 wide: more holes (${c3.length}), still clear of the bend`);

    // more walls than are named on a plain part: still circles in the flat
    g = guard();
    const f4 = perf(g.part, `${g.base.id}.end`, { size: 3, pitch: 5 });
    let t0 = Date.now(); r = build(g.part); const tb = Date.now() - t0;
    t0 = Date.now(); const fl4 = U.flatFromRegen(g.part, r); const tf = Date.now() - t0;
    const n4 = r.results.get(f4.id).info.cells;
    ok(n4 > 600 && circles(fl4).length === n4 && circles(fl4).every((c) => near(c.r, 1.5, 1e-9)), `${n4} holes (over 600): all circles (build ${tb} ms, flat ${tf} ms)`);

    // a sketch outline on the sheet: kept to the face and clear of the bend; across the bend line it is refused
    const withSketch = (x0, y0, x1, y1) => {
      const m = guard();
      const sk = S.newSketch(); S.addRect(sk, [x0, y0], [x1, y1]);
      const s = P.addFeature(m.part, 'sketch', { plane: { kind: 'face', feature: m.base.id, face: 'end' }, sketch: sk });
      const p = perf(m.part, null, { sketch: s.id, faces: [] });
      const rr = build(m.part);
      return { ...m, p, r: rr, x: rr.results.get(p.id) };
    };
    const vol = build(guard().part).stats.volume;
    let m = withSketch(40, 40, 120, 90);
    ok(m.x.status === 'ok' && circles(U.flatFromRegen(m.part, m.r)).length === m.x.info.cells && m.x.info.cells > 20, `a sketch outline well inside the face: ${m.x.status === 'ok' ? m.x.info.cells : m.x.message}`);
    m = withSketch(40, 60, 120, 120);
    let cc = m.x.status === 'ok' ? circles(U.flatFromRegen(m.part, m.r)) : [];
    ok(m.x.status === 'ok' && cc.length === m.x.info.cells && Math.max(...cc.map((c) => c.c[1])) <= 111.5 + 1e-4, `an outline up to the bend line keeps the margin from the bend: highest hole y ${cc.length ? Math.max(...cc.map((c) => c.c[1])).toFixed(3) : m.x.message}`);
    m = withSketch(-30, -30, 250, 100);
    cc = m.x.status === 'ok' ? circles(U.flatFromRegen(m.part, m.r)) : [];
    ok(m.x.status === 'ok' && cc.length === m.x.info.cells && cc.every((c) => c.c[0] >= 8.5 - 1e-4 && c.c[0] <= 191.5 + 1e-4 && c.c[1] >= 8.5 - 1e-4), `an outline past free edges keeps the margin from the sheet's edges (${m.x.status === 'ok' ? cc.length : m.x.message})`);
    m = withSketch(40, 80, 120, 130);
    ok(m.x.status === 'error' && /reaches into a bend: holes across a bend are not built/.test(m.x.message) && near(m.r.stats.volume, vol, 1e-9), `across the bend line: refused ("${m.x.message}"), the part as it was`);

    // through the sheet only: a U channel's other leg is not drilled
    {
      const part = P.newPart('U');
      const sk = sketchOn(part, (s) => chain(s, [[0, 30], [0, 0], [40, 0], [40, 30]]));
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44, depth: 50 });
      const r0 = build(part);
      const leg = r0.faces.filter((q) => q.type === 'plane' && Math.abs(q.n[0] + 1) < 1e-9).sort((a, b) => a.o[0] - b.o[0])[0];   // the outer face of the leg at x 0
      const p = perf(part, leg.name, { faces: [{ name: leg.name, at: leg.at }], margin: 3 });
      const rr = build(part), x = rr.results.get(p.id);
      ok(x.status === 'ok' && near(r0.stats.volume - rr.stats.volume, x.info.cells * PI * 6.25 * 2, 0.01 * x.info.cells * PI * 6.25 * 2) && base, `U channel: only the picked leg is drilled (${x.status === 'ok' ? `${x.info.cells} holes, ${(r0.stats.volume - rr.stats.volume).toFixed(2)} removed` : x.message})`);
    }
    {
      const m2 = guard();
      const edge = perf(m2.part, `${m2.fl.id}.side:tip`);
      const x = build(m2.part).results.get(edge.id);
      ok(x.status === 'error' && /flat face of the sheet/.test(x.message), `an edge face is refused: "${x.message}"`);
    }

    // file and script carry the fields
    g = guard(); const f5 = perf(g.part, `${g.base.id}.end`);
    const back = P.readPart(P.toJSON(g.part)).features.at(-1);
    ok(P.fileVersion(g.part) === 12 && back.sheet === true && back.pitch === 8, 'saved: version 12, sheet and pitch kept');
    const sc = SC.scriptToPart(SC.partToScript(g.part).text).part.features.at(-1);
    ok(sc.sheet === true && sc.pitch === 8 && sc.size === f5.size && sc.edge === 'whole', 'script round trip carries pitch and sheet (and the Edge choice)');
    m = withSketch(40, 40, 120, 90);
    const sp = SC.scriptToPart(SC.partToScript(m.part).text).part, sg = sp.features.at(-1);
    ok(sp.features.find((x) => x.id === sg.sketch)?.type === 'sketch' && sg.sheet === true, 'script round trip of a grid on a sketch outline names the sketch');
  }

  // ======================================================================================
  section('sheet metal: a flange up to a point (0.14 MW.137)');
  {
    const K = await import(DEV + 'kernel.js');
    const U = await import(DEV + 'sheet-unfold.js');
    const SC = await import(DEV + 'script.js');
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    const build = (part) => K.regenerate(part, M, { checkpoints: false });
    // the function: a leg starting at (0, 62, 4)
    const c = Math.SQRT1_2;
    ok(near(SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 39], 0), 35, 1e-12) && near(SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 39], 5), 40, 1e-12), '90°: the height above the leg start (35), plus the offset (40)');
    ok(near(SM.flangeLengthTo([0, 0, 0], [0, c, c], [7, 10, 20], 0), 30 * c, 1e-12) && near(SM.flangeLengthTo([0, 0, 0], [0, 3, 3], [7, 10, 20], 0), 30 * c, 1e-12), '45°: the projection on the leg (a direction of any length)');
    ok(near(SM.flangeLengthTo([0, 62, -2], [0, 0, -1], [0, 70, -37], 0), 35, 1e-12) && SM.flangeLengthTo([0, 62, 4], [0, 0, 1], [0, 70, 0], 0) === -4, 'flipped: measured downwards; a point behind the start is negative');

    // plate 100 × 60 × 2 on the front plane, a flange on the top face's far edge; the point in an upright sketch (right plane: (a, b) = (0, b, −a))
    const make = (extra = {}, at = [-39, 70]) => {
      const part = P.newPart('UpTo');
      let top = null, pid = null;
      const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); top = s.entities.filter((e) => e.type === 'line')[2].id; });
      const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
      const ps = S.newSketch(); pid = S.addPoint(ps, at[0], at[1]);
      const psk = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'right' }, sketch: ps });
      const fl = P.addFeature(part, 'sheetflange', { edge: { faces: [`${base.id}.end`, `${base.id}.side:${top}`], at: [50, 60, 2] }, angle: 90, length: 20, upTo: { kind: 'sketch', sketch: psk.id, entity: pid }, ...extra });
      const move = (a, b) => { const q = psk.sketch.entities.find((e) => e.id === pid); q.x = a; q.y = b; };
      return { part, base, psk, pid, fl, move };
    };
    const run = (m) => { const r = build(m.part); return { r, x: r.results.get(m.fl.id), z: [r.stats.bbox.min[2], r.stats.bbox.max[2]] }; };
    const flatH = (m) => { const fl = U.flatFromRegen(m.part, build(m.part)); return fl.box.y1 - fl.box.y0; };
    let m = make();
    let o = run(m);
    ok(o.x.status === 'ok' && !o.x.warning && near(o.x.info.lengthUsed, 35, 1e-9) && near(o.z[1], 39, 1e-5), `up to point: length used 35, the leg ends level with the point (z ${o.z[1].toFixed(5)})`);
    const h0 = flatH(m);
    // 60 + allowance (π/2)(2 + 0.88) + 35
    ok(near(h0, 60 + (PI / 2) * 2.88 + 35, 1e-3), `flat pattern uses the length used: ${h0.toFixed(4)}`);
    m.move(-49, 70); o = run(m);
    ok(near(o.x.info.lengthUsed, 45, 1e-9) && near(o.z[1], 49, 1e-5) && near(flatH(m) - h0, 10, 1e-6), 'the point 10 further: the leg and the flat are 10 longer');
    m.fl.upOffset = 5; o = run(m);
    ok(near(o.x.info.lengthUsed, 50, 1e-9) && near(o.z[1], 54, 1e-5), 'offset 5: the leg ends 5 past the point');
    m.fl.upOffset = 0; m.move(10, 70); o = run(m);
    ok(o.x.status === 'ok' && o.x.info.typed === true && o.x.info.lengthUsed === 20 && near(o.z[1], 24, 1e-5) && /length of -14 mm.*last typed length, 20 mm/.test(o.x.warning), `point behind the bend: said ("${o.x.warning}"), built with the typed length`);

    m = make({ flip: true }, [37, 70]); o = run(m);   // z = −37; the leg starts at z = −2
    ok(!o.x.warning && near(o.x.info.lengthUsed, 35, 1e-9) && near(o.z[0], -37, 1e-5), `flipped: down to the point (z ${o.z[0].toFixed(5)})`);
    // 45°: start (u, v) = (r sin45, r − r cos45) from the edge (y 60, z 2); the point at y 80, z 40
    m = make({ angle: 45 }, [-40, 80]); o = run(m);
    const want = (80 - (60 + 2 * c)) * c + (40 - (2 + 2 - 2 * c)) * c;
    ok(!o.x.warning && near(o.x.info.lengthUsed, want, 1e-9), `45°: ${o.x.info?.lengthUsed} = ${want}`);

    // the point cannot be found: the part does not fall apart
    m = make(); m.fl.upTo = { ...m.fl.upTo, entity: 'p999' }; o = run(m);
    ok(o.x.status === 'ok' && /no longer in .*last typed length, 20 mm/.test(o.x.warning) && near(o.z[1], 24, 1e-5), `point removed from its sketch: "${o.x.warning}"`);
    m = make(); m.psk.suppressed = true; o = run(m);
    ok(o.x.status === 'ok' && /not built/.test(o.x.warning), `its sketch suppressed: "${o.x.warning}"`);
    m = make(); ok(P.dependents(m.part, m.psk.id).length === 0, 'Delete does not take the flange with the point\'s sketch');
    P.deleteFeatures(m.part, [m.psk.id]);
    m.part = P.readPart(P.toJSON(m.part)); o = run(m);
    ok(o.x?.status === 'ok' && /was deleted/.test(o.x.warning) && near(o.z[1], 24, 1e-5), `its sketch deleted, saved and read back: "${o.x?.warning}"`);

    // the other point kinds: a point feature, and the end of an edge of an earlier flange
    m = make(); m.part.features.splice(3, 0, P.addFeature(m.part, 'point', { mode: 'xyz', p: [0, 70, 29] })); m.part.features.pop();
    m.fl.upTo = { kind: 'ref', feature: m.part.features[3].id }; o = run(m);
    ok(!o.x.warning && near(o.x.info.lengthUsed, 25, 1e-9), `a point feature: ${o.x.info?.lengthUsed} ${o.x.warning || ''}`);
    m = make();
    let bottom = null; for (const e of m.part.features[0].sketch.entities) if (e.type === 'line') { bottom = e.id; break; }
    const first = P.addFeature(m.part, 'sheetflange', { edge: { faces: [`${m.base.id}.end`, `${m.base.id}.side:${bottom}`], at: [50, 0, 2] }, angle: 90, length: 30 });
    m.part.features.splice(m.part.features.indexOf(m.fl), 0, m.part.features.pop());
    delete m.fl.upTo;
    const r0 = build(m.part);
    const tip = r0.edges.filter((e) => e.type === 'line' && e.faces.every((n) => n.startsWith(first.id + '.')) && Math.abs(e.a[2] - 34) < 1e-4 && Math.abs(e.b[2] - 34) < 1e-4)[0];
    m.fl.upTo = tip ? { kind: 'vertex', edge: { faces: [...tip.faces], at: [...tip.at] }, p: [...tip.a] } : null; o = run(m);
    ok(!!tip && !o.x.warning && near(o.x.info.lengthUsed, 30, 1e-5), `the corner of an earlier flange's tip: the same height, 30 (${o.x.info?.lengthUsed}) ${o.x.warning || ''}`);

    // order, file, script, exact kernel
    m = make();
    const mv = P.canMove(m.part, m.fl.id, 2);
    ok(P.dependsOn(m.fl).includes(m.psk.id) && !mv.ok && mv.reason.includes(m.psk.name), `the point's sketch stays before the flange: "${mv.reason}"`);
    ok(P.fileVersion(m.part) === 10, 'file version 10 with a flange up to a point');
    m.fl.upOffset = 2.5;
    let back = P.readPart(P.toJSON(m.part)).features.at(-1);
    ok(JSON.stringify(back.upTo) === JSON.stringify(m.fl.upTo) && back.upOffset === 2.5 && back.length === 20, 'file round trip: point, offset, typed length');
    const sc = SC.scriptToPart(SC.partToScript(m.part).text).part;
    const sf = sc.features.at(-1);
    ok(sf.upTo?.entity === m.pid && sc.features.find((x) => x.id === sf.upTo.sketch)?.type === 'sketch' && sf.upOffset === 2.5, 'script round trip carries the point and offset');
    const bad = JSON.parse(P.toJSON(m.part)); bad.features.at(-1).upOffset = 'x';
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(msg !== '', 'a bad offset in the file is refused');
    const old = make({ upTo: undefined }); delete old.fl.upTo; o = run(old);
    back = P.readPart(P.toJSON(old.part)).features.at(-1);
    ok(P.fileVersion(old.part) === 3 && !('upTo' in back) && !('upOffset' in back) && near(o.z[1], 24, 1e-5) && o.x.info?.lengthUsed === undefined, 'a typed flange is unchanged (version 3, no new fields)');
    m.fl.upOffset = 0;
    const x = xb(m.part);
    ok(allOk(x) && near(x.results.get(m.fl.id).info.lengthUsed, 35, 1e-9) && near(bbox(x).max[2], 39, 1e-5), `exact kernel: the same length${allOk(x) ? '' : ' — ' + why(x)}`);
  }
}

/**
 * 0.14 MW.399: bends numbered in an order the person sets (no OpenCascade: the mesh kernel makes the flat).
 *   node tools/partcraft-test/test-sheetmetal.mjs --bend-order [--verbose]
 */
export async function runBendOrderTests({ ok, section, M }) {
  const S = await import(DEV + 'sketch.js');
  const P = await import(DEV + 'part.js');
  const K = await import(DEV + 'kernel.js');
  const U = await import(DEV + 'sheet-unfold.js');
  const SM = await import(DEV + 'sheetmetal.js');
  const EX = await import(DEV + 'export.js');
  const X2 = await import(DEV + 'dxf2000-export.js');
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  section('MW.399: orderBends');
  const bs = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase(), angle: 90, r: 2, up: true }));
  ok(same(SM.orderBends(bs, undefined).map((b) => [b.id, b.no]), [['a', 1], ['b', 2], ['c', 3], ['d', 4]]), 'no order: feature order, numbered 1 to 4');
  ok(same(SM.orderBends(bs, ['c', 'a']).map((b) => b.id), ['c', 'a', 'b', 'd']), 'ids in the order first, the rest after as they came');
  ok(same(SM.orderBends(bs, ['zz', 'd', 'd']).map((b) => [b.id, b.no]), [['d', 1], ['a', 2], ['b', 3], ['c', 4]]), 'a missing id is dropped, a repeated one counts once, no gap in the numbers');
  ok(!('no' in bs[0]), 'the input is not changed');
  let o = SM.moveBend(bs, undefined, 3, -1); o = SM.moveBend(bs, o, 2, -1);
  ok(same(o, ['a', 'd', 'b', 'c']), 'bend 4 moved up twice is bend 2; the old 2 and 3 are 3 and 4');
  ok(same(SM.moveBend(bs, o, 0, -1), o) && same(SM.moveBend(bs, o, 3, 1), o), 'moving the first up or the last down changes nothing');
  ok(same(SM.cleanBendOrder(['a', 3, '', null, 'a', 'b']), ['a', 'b']) && same(SM.cleanBendOrder('x'), []), 'cleanBendOrder keeps strings once');
  ok(SM.bendNote({ no: 2, up: false, angle: 90, r: 2 }, { up: 'UP', down: 'DOWN' }) === '2 DOWN 90° R2', 'bendNote starts with the number');

  section('MW.399: ids in the mesh flat, over a rebuild');
  const front = { kind: 'base', name: 'front' };
  const sketchOn = (part, draw) => { const sk = S.newSketch(); draw(sk); return P.addFeature(part, 'sketch', { plane: front, sketch: sk }); };
  const part = P.newPart('Bracket'); let ids;
  const sk = sketchOn(part, (s) => { S.addRect(s, [0, 0], [100, 60]); ids = s.entities.filter((e) => e.type === 'line').map((e) => e.id); });
  const base = P.addFeature(part, 'sheetbase', { sketch: sk.id, t: 2, r: 2, k: 0.44 });
  const mids = [[50, 0, 2], [100, 30, 2], [50, 60, 2], [0, 30, 2]];
  const edge = (i) => ({ faces: [`${base.id}.end`, `${base.id}.side:${ids[i]}`], at: mids[i] });
  const fls = [0, 1, 2, 3].map((i) => P.addFeature(part, 'sheetflange', { edge: edge(i), angle: 90, length: 20 }));
  const flat = () => { const r = K.regenerate(part, M, { checkpoints: false }); return U.flatFromRegen(part, r); };
  let fl = flat();
  ok(fl.bends.length === 4 && fl.bends.every((b) => typeof b.id === 'string' && b.id.endsWith('.0')) && new Set(fl.bends.map((b) => b.id)).size === 4, 'four bends, four different ids');
  const idsA = fl.bends.map((b) => b.id).sort();
  ok(same(idsA, fls.map((f) => f.id + '.0').sort()), 'the id is the flange feature id and an index');
  fls[1].length = 31; const fl2 = flat();
  ok(same(fl2.bends.map((b) => b.id).sort(), idsA), 'ids are the same after a length changes');
  fls[1].length = 20;
  const ord = SM.orderBends(fl.bends, [fls[3].id + '.0', fls[2].id + '.0']);
  ok(ord[0].name === fls[3].name && ord[1].name === fls[2].name && ord.map((b) => b.no).join() === '1,2,3,4', 'the flat bends come out in the set order');
  const labels = (b) => `${b.no} ${b.up ? 'UP' : 'DOWN'} ${+b.angle.toFixed(2)}%%d R${+b.r.toFixed(3)}`;
  const dxf = EX.dxfFlat({ ...fl, bends: ord }, labels).text, dxf2 = X2.dxf2000Flat({ ...fl, bends: ord }, labels).text;
  const notes = (t) => { const L = t.split(/\r?\n/), out = []; for (let i = 0; i < L.length; i++) if (L[i].trim() === '8' && L[i + 1] === 'BEND_NOTES') { for (let j = i; j < i + 40; j++) if (L[j].trim() === '1') { out.push(L[j + 1]); break; } } return out; };
  ok(same(notes(dxf).map((x) => x.split(' ')[0]), ['1', '2', '3', '4']) && notes(dxf).length === 4, `DXF: four notes on BEND_NOTES numbered in order (${notes(dxf).join(' | ')})`);
  ok(same(notes(dxf2).map((x) => x.split(' ')[0]), ['1', '2', '3', '4']), 'DXF 2000: the same numbers');

  section('MW.399: the bend table text');
  const head = { no: 'No.', name: 'Bend', dir: 'Direction', angle: 'Angle (°)', r: 'Inside radius (mm)', ba: 'Allowance (mm)', ded: 'Deduction (mm)', t: 'Thickness (mm)', k: 'K-factor', table: 'Bend table kind' };
  const csv = SM.bendTableCsv(ord, { t: 2, k: 0.44 }, head, { up: 'Up', down: 'Down' });
  const rows = csv.trim().split('\r\n');
  ok(rows[0] === 'No.,Bend,Direction,Angle (°),Inside radius (mm),Allowance (mm),Deduction (mm)' && rows.length === 8, 'a row of column names, four bends, a blank line, thickness and K-factor');
  const c1 = rows[1].split(',');
  ok(c1[0] === '1' && c1[1] === ord[0].name && c1[2] === 'Up' && c1[3] === '90' && c1[4] === '2' && Math.abs(+c1[5] - ord[0].ba) < 1e-6 && Math.abs(+c1[6] - ord[0].deduction) < 1e-6, `row 1: ${rows[1]}`);
  ok(rows[6] === 'Thickness (mm),2' && rows[7] === 'K-factor,0.44', 'thickness and K-factor lines, point as decimal mark');
  const csvT = SM.bendTableCsv([{ no: 1, name: 'x', up: true, angle: 180, r: 1, ba: 4.5, deduction: null }], { t: 1, k: 0.4, table: { kind: 'k', rows: [[1, 1, 180, 0.4]] } }, head, { up: 'Up', down: 'Down' });
  ok(csvT.split('\r\n')[1] === '1,x,Up,180,1,4.5,' && csvT.includes('Bend table kind,k'), 'empty deduction at 180°, table kind line');

  section('MW.399: the file');
  const v0 = P.fileVersion(part), j0 = JSON.parse(P.toJSON(part));
  ok(!JSON.stringify(j0).includes('bendOrder'), 'no order set: no bendOrder in the file');
  base.bendOrder = [fls[3].id + '.0', fls[2].id + '.0'];
  const v1 = P.fileVersion(part), j1 = JSON.parse(P.toJSON(part));
  ok(v1 === v0 && j1.version === j0.version, `an order does not raise the file version (${v0})`);
  const back = P.readPart(P.toJSON(part));
  ok(same(back.features.find((f) => f.type === 'sheetbase').bendOrder, base.bendOrder), 'round trip keeps the order');
  const old = JSON.parse(P.toJSON(part)); delete old.features.find((f) => f.type === 'sheetbase').bendOrder;
  const back0 = P.readPart(JSON.stringify(old)), b0 = back0.features.find((f) => f.type === 'sheetbase');
  ok(!('bendOrder' in b0) && !JSON.stringify(JSON.parse(P.toJSON(back0))).includes('bendOrder'), 'a part saved before this: no order, and saving it again writes none');
  const junk = JSON.parse(P.toJSON(part)); junk.features.find((f) => f.type === 'sheetbase').bendOrder = [1, 'x', 'x', null];
  ok(same(P.readPart(JSON.stringify(junk)).features.find((f) => f.type === 'sheetbase').bendOrder, ['x']), 'a damaged order is cleaned, not refused');
  junk.features.find((f) => f.type === 'sheetbase').bendOrder = [];
  ok(!('bendOrder' in P.readPart(JSON.stringify(junk)).features.find((f) => f.type === 'sheetbase')), 'an empty order is not kept');
  delete base.bendOrder;
  K.clearCheckpoints();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  if (process.argv.includes('--bend-order')) {
    const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
    const M = await Module(); M.setup();
    await runBendOrderTests({ ok, section, M });
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
  }
  const { default: occtInit } = await import(path.join(REPO, 'public_html/assets/vendor/replicad-opencascadejs/current/replicad_single.js'));
  const oc = await occtInit({ print: () => {}, printErr: () => {} });
  await (process.argv.includes('--profile') ? runProfileTests : process.argv.includes('--slit') ? runSlitTests : process.argv.includes('--segments') ? runSegmentTests : process.argv.includes('--own-bend') ? runOwnBendTests : runSheetMetalTests)({ ok, section, oc });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

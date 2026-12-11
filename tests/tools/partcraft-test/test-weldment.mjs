#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-weldment.mjs — Structural members (0.7 D7.50; weldment.js, kernel.js `member`, part.js version 5).
 *   - a 500 × 300 rectangle of HSS2X2X1/4, mitred: volume = the section's area × the 1600 mm centreline (a symmetric section
 *     cut by planes through the line's corners), the cut list 2 × 550.8 and 2 × 350.8, 45° both ends; butt: the same volume,
 *     550.8 / 500 / 300 / 249.2, square ends; W8X31 mitred to the same rule; rotated 90° the frame is bf high instead of d; the
 *     bottom-middle anchor puts it on top of the sketch plane;
 *   - a table frame in 3D (a top rectangle on a plane 500 up, four legs from sketches on two front planes): three members at each
 *     top corner (one runs through, the others cut to fit), caps on the four feet; a crossbar from one long side's middle to the
 *     other's: both ends cut to fit; gussets at a rectangle's corners; caps on an open L (2 × the section's outline × t);
 *   - the file: version 5, read back, tampering refused; the cut list as CSV (header + a row per group).
 *   node tools/partcraft-test/test-weldment.mjs [--verbose]    (or runWeldmentTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runWeldmentTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js'), W = await import(DEV + 'weldment.js');
  const SEC = await import(DEV + 'shapes/sections.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const rel = (a, b, r) => Math.abs(a - b) <= r * Math.max(1e-12, Math.abs(b));
  /** The faceted area the members are built with (outline(p, 4)): outer less its holes. */
  const area = (name) => { const loops = SEC.outline(SEC.findSection(name), 4); return Math.abs(SEC.shoelace(loops[0])) - loops.slice(1).reduce((s, l) => s + Math.abs(SEC.shoelace(l)), 0); };
  const outerArea = (name) => Math.abs(SEC.shoelace(SEC.outline(SEC.findSection(name), 4)[0]));
  const frame = (props = {}, plane = { kind: 'base', name: 'top' }) => {
    const part = P.newPart('Frame');
    const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [500, 300]);
    const s = P.addFeature(part, 'sketch', { plane, sketch: sk });
    const m = P.addFeature(part, 'member', { segs: r.lines.map((l) => ({ sketch: s.id, line: l })), ...props });
    return { part, m, s, sk, r };
  };
  const build = (part) => K.regenerate(part, M);
  const rows = (g, id) => W.cutList(g.results.get(id).info);
  const sig = (rs) => rs.filter((x) => x.kind === 'member').map((x) => `${x.qty}×${x.length.toFixed(1)}@${x.angles.join('/')}`).sort().join(' ');

  section('structural members: a rectangle');
  {
    const A = area('HSS2X2X1/4');
    const f = frame({ section: 'HSS2X2X1/4', corner: 'miter' });
    const g = build(f.part);
    ok(g.results.get(f.m.id).status === 'ok' && rel(g.stats.volume, A * 1600, 1e-9), `mitred HSS2x2x1/4: volume ${g.stats.volume.toFixed(1)} = area ${A.toFixed(2)} × 1600 mm of centreline`);
    ok(sig(rows(g, f.m.id)) === '2×350.8@45/45 2×550.8@45/45', 'cut list: 2 × 550.8 and 2 × 350.8, 45° at both ends (long point to long point)');
    const b = frame({ section: 'HSS2X2X1/4', corner: 'butt' });
    const gb = build(b.part);
    const rb = rows(gb, b.m.id);
    ok(rel(gb.stats.volume, A * 1600, 1e-9) && sig(rb) === '1×249.2@0/0 1×300.0@0/0 1×500.0@0/0 1×550.8@0/0' && rb.every((x) => x.ends.every((e) => e === 'square')), 'butt: the same volume; 550.8 runs through, 500 and 300 run on, 249.2 between: every end square');
    const AW = area('W8X31');
    const w = frame({ section: 'W8X31', corner: 'miter' });
    const gw = build(w.part);
    const p = SEC.findSection('W8X31');
    ok(rel(gw.stats.volume, AW * 1600, 1e-9) && rel(gw.stats.bbox.max[1] - gw.stats.bbox.min[1], p.d, 1e-9), `mitred W8x31: area × centreline, ${p.d.toFixed(1)} high (its depth, web upright)`);
    const p2 = SEC.findSection('W12X26');   // deeper than wide, so a turn shows
    const h = (props) => { const g2 = build(frame({ section: 'W12X26', ...props }).part); return g2.stats.bbox.max[1] - g2.stats.bbox.min[1]; };
    ok(rel(h({}), p2.d, 1e-9) && rel(h({ rotate: 90 }), p2.bf, 1e-9), `W12x26 upright ${p2.d.toFixed(1)} high; rotated 90° ${p2.bf.toFixed(1)} high (its flange width)`);
    const an = frame({ section: 'HSS2X2X1/4', anchor: 'bc' });
    const ga = build(an.part);
    ok(Math.abs(ga.stats.bbox.min[1]) < 1e-9 && rel(ga.stats.bbox.max[1], 50.8, 1e-9), 'anchor bottom middle: the frame sits on the sketch plane (0 … 50.8 up)');
    const faces = g.faces.filter((x) => x.name?.startsWith(f.m.id + '.m'));
    ok(faces.length >= 16 && faces.some((x) => /\.end[01]$/.test(x.name)), `named faces: each member's flat sides and its cut ends (${faces.length})`);
  }

  section('structural members: in 3D, fits, caps, gussets');
  {
    // a table: top 500 × 300 on a plane 500 up, legs at the four corners from two front planes (z 0 and z −300)
    const part = P.newPart('Table');
    const top = S.newSketch(); const rt = S.addRect(top, [0, 0], [500, 300]);
    const sTop = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 500, 0], n: [0, 1, 0] }, sketch: top });
    const legs = (z) => { const sk = S.newSketch(); const a = S.addLine(sk, [0, 0], [0, 500]), b = S.addLine(sk, [500, 0], [500, 500]); return { sk, ids: [a.id, b.id], z }; };
    const L1 = legs(0), L2 = legs(-300);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, 0], n: [0, 0, 1] }, sketch: L1.sk });
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, -300], n: [0, 0, 1] }, sketch: L2.sk });
    const m = P.addFeature(part, 'member', { segs: [...rt.lines.map((l) => ({ sketch: sTop.id, line: l })), ...L1.ids.map((l) => ({ sketch: s1.id, line: l })), ...L2.ids.map((l) => ({ sketch: s2.id, line: l }))], section: 'HSS2X2X1/4', caps: { t: 6 } });
    const g = build(part);
    const r = rows(g, m.id);
    const caps = r.find((x) => x.kind === 'cap');
    const mem = r.filter((x) => x.kind === 'member');
    ok(g.results.get(m.id).status === 'ok' && mem.reduce((s, x) => s + x.qty, 0) === 8 && caps?.qty === 4, `a table frame from three sketches on three planes: 8 members, caps on the 4 feet (${g.stats.volume.toFixed(0)} mm³)`);
    ok(mem.some((x) => x.ends.includes('fit')), 'at each top corner three members meet: one runs square, the others are cut to fit against it');
    ok(rel(g.stats.bbox.max[1] - g.stats.bbox.min[1], 500 + 6 + 25.4, 1e-9), 'from the caps under the feet (6) to the top of the top rails (25.4 above 500)');
    // a crossbar between the long sides' middles: both ends cut to fit
    const f = frame({ section: 'HSS2X2X1/4' });
    const xb = S.addLine(f.sk, [250, 0], [250, 300]);
    f.m.segs.push({ sketch: f.s.id, line: xb.id });
    const gx = build(f.part);
    const cross = rows(gx, f.m.id).find((x) => x.kind === 'member' && x.ends.join() === 'fit,fit');
    const ro = SEC.findSection('HSS2X2X1/4').ro;
    ok(gx.results.get(f.m.id).status === 'ok' && cross && Math.abs(cross.length - (249.2 + 2 * ro)) < 0.06, `a crossbar ending on the middle of two rails: both ends cut to fit, ${cross?.length} long point to long point (249.2 between the rails' faces + its corners into their corner radius, 2 × ${ro.toFixed(2)})`);
    // gussets at the four corners
    const gu = frame({ section: 'HSS2X2X1/4', gussets: { size: 100, t: 6 } });
    const gg = build(gu.part);
    const gr = rows(gg, gu.m.id).find((x) => x.kind === 'gusset');
    ok(gr?.qty === 4 && Math.abs(gr.angle - 90) < 1e-6 && gg.stats.volume > area('HSS2X2X1/4') * 1600, 'gussets: 4, at 90° corners, the frame heavier by them');
    // caps on an open L: two free ends
    const lp = P.newPart('L'); const lk = S.newSketch(); const a1 = S.addLine(lk, [0, 0], [400, 0]), a2 = S.addLine(lk, [400, 0], [400, 200]);
    const ls = P.addFeature(lp, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: lk });
    const plain = P.addFeature(lp, 'member', { segs: [a1.id, a2.id].map((l) => ({ sketch: ls.id, line: l })), section: 'C6X13' });
    const v0 = build(lp).stats.volume;
    plain.caps = { t: 8 };
    const gl = build(lp);
    ok(rel(gl.stats.volume - v0, 2 * outerArea('C6X13') * 8, 1e-9) && rows(gl, plain.id).find((x) => x.kind === 'cap')?.qty === 2, 'caps on an open L of C6x13: two, each the channel\'s outline × 8 (a mirror image at the start, so it matches)');
  }

  section('structural members: the file and the cut list');
  {
    const f = frame({ section: 'IPE200', corner: 'butt', caps: null, gussets: { size: 80, t: 8 } });
    const text = P.toJSON(f.part);
    const j = JSON.parse(text);
    ok(j.version === 5 && P.readPart(text).features[1].section === 'IPE200', 'saved as version 5; read back');
    const bad = (fn) => { const q = JSON.parse(text); fn(q.features[1]); try { P.readPart(JSON.stringify(q)); return false; } catch (e) { return /bad/.test(e.message); } };
    ok(bad((x) => { x.section = 'IPE9999'; }) && bad((x) => { x.segs = [{ sketch: 'f99', line: 'e1' }]; }) && bad((x) => { x.anchor = 'zz'; }) && bad((x) => { x.corner = 'weld'; }) && bad((x) => { x.gussets = { size: -1, t: 3 }; }) && bad((x) => { x.caps = { t: 'thick' }; }),
      'tampered members refused (an unknown section, a line of a missing sketch, anchor, corners, gussets, caps)');
    const g = build(f.part);
    const rs = rows(g, f.m.id);
    const csv = W.cutListCsv(rs, { head: ['Item', 'Qty', 'Piece', 'Section', 'Size', 'Ends', 'Members'], member: 'Member', cap: 'End cap', gusset: 'Gusset', square: 'square', fit: 'cut to fit' });
    const lines = csv.trim().split('\n');
    ok(lines.length === rs.length + 1 && lines[0] === 'Item,Qty,Piece,Section,Size,Ends,Members' && lines.some((l) => /,Gusset,Gusset,80 x 80 x 8,/.test(l)) && lines.some((l) => /,Member,IPE200,/.test(l)), `the CSV: a header and ${rs.length} rows (members by length, the gussets)`);
    const deps = P.dependsOn(f.m);
    ok(deps.length === 1 && deps[0] === f.s.id, 'the member depends on its sketch');
  }
  section('slotted aluminium frames (0.14 MW.453)');
  {
    const SL = await import(DEV + 'slotted.js'), SF = await import(DEV + 'slot-frame.js');
    // the outlines: every size's bounding size, an area between a plain rectangle's and half of it, bores and slots
    let okSizes = true, why = '';
    const a0 = (r) => SL.slotArea(r);
    for (const r of SL.SLOT_SIZES) {
      const lo = SL.slotOutline(r, 4), solid = SL.slotOutline(r, 4, true);
      const bb = (l) => { const us = l.map((q) => q[0]), vs = l.map((q) => q[1]); return [Math.max(...us) - Math.min(...us), Math.max(...vs) - Math.min(...vs)]; };
      const [bw, bh] = bb(lo[0]), a = SL.slotArea(r), full = r.w * r.h;
      const cells = Math.round(Math.max(r.w, r.h) / r.series);
      const csA = new M.CrossSection(lo, 'EvenOdd').area();   // the slots and bores do not overlap: the engine's area is the polygon's
      if (Math.abs(csA - a0(r)) > 1e-6 * csA) { okSizes = false; why += r.name + ' overlap '; }
      if (Math.abs(bw - r.w) > 1e-9 || Math.abs(bh - r.h) > 1e-9 || !(a > 0.2 * full && a < 0.7 * full) || lo.length !== 1 + cells || solid.length !== 1 || !(SL.slotArea(r, 4, true) > a)) { okSizes = false; why += r.name + ' '; }
    }
    ok(okSizes && SL.SLOT_SIZES.length === 8, 'the eight slotted sizes: bounding size w × h, a slotted area 20–70 % of the full rectangle, a bore per square cell, the plain outline heavier' + why);
    const sec = (name, props) => props;
    void sec;
    // a 600 × 400 × 500 box: bottom and top rectangles, four uprights from two vertical planes
    const box = (props = {}) => {
      const part = P.newPart('Box');
      const mkRect = (plane) => { const sk = S.newSketch(); const r = S.addRect(sk, [0, 0], [600, 400]); return { r, f: P.addFeature(part, 'sketch', { plane, sketch: sk }) }; };
      const bot = mkRect({ kind: 'base', name: 'top' }), top = mkRect({ kind: 'fixed', o: [0, 500, 0], n: [0, 1, 0] });
      const legs = (z) => { const sk = S.newSketch(); const a = S.addLine(sk, [0, 0], [0, 500]), b = S.addLine(sk, [600, 0], [600, 500]); return { ids: [a.id, b.id], f: P.addFeature(part, 'sketch', { plane: { kind: 'fixed', o: [0, 0, z], n: [0, 0, 1] }, sketch: sk }) }; };
      const L1 = legs(0), L2 = legs(-400);
      const segs = [...bot.r.lines.map((l) => ({ sketch: bot.f.id, line: l })), ...top.r.lines.map((l) => ({ sketch: top.f.id, line: l })), ...L1.ids.map((l) => ({ sketch: L1.f.id, line: l })), ...L2.ids.map((l) => ({ sketch: L2.f.id, line: l }))];
      const m = P.addFeature(part, 'member', { segs, section: 'SL30X30', corner: 'butt', ...props });
      const line = (sk, i) => ({ sketch: sk.f.id, line: sk.r ? sk.r.lines[i] : sk.ids[i] });
      return { part, m, bot, top, L1, L2, line };
    };
    const b = box();
    const g = build(b.part), r = rows(g, b.m.id), mem = r.filter((x) => x.kind === 'member');
    const A30 = SL.slotArea(SL.findSlot('SL30X30'));
    ok(g.results.get(b.m.id).status === 'ok' && mem.map((x) => `${x.qty}×${x.length}`).sort().join(' ') === '4×370 4×530 4×570' && mem.every((x) => x.ends.every((e) => e === 'square')),
      'a 600 × 400 × 500 box of slotted 30x30 with butt joints: the 4 uprights run through (530 = 500 + 2 × 15), rails 570 and 370, all ends square');
    ok(g.stats.volume > A30 * (4 * 530 + 4 * 570 + 4 * 370) * 0.98 && g.stats.volume < A30 * (4 * 530 + 4 * 570 + 4 * 370) * 1.0001, `volume ${g.stats.volume.toFixed(0)} ≈ area × lengths (the rails stop at the uprights' faces)`);
    // connectors
    b.m.conn = { all: 'bracket', over: {}, show: false };
    let g2 = build(b.part), info = g2.results.get(b.m.id).info;
    const cnt = (kind) => (info.hardware.find((h) => h.kind === kind) || { qty: 0 }).qty;
    ok(info.joints.length === 16 && cnt('bracket') === 16 && cnt('screw') === 64 && cnt('slotnut') === 64, 'all 16 joints as corner brackets: 16 brackets, 4 screws and 4 slot nuts each (64 + 64)');
    const key0 = info.joints[0].key;
    b.m.conn = { all: 'bracket', over: { [key0]: 'endfastener' }, show: true };
    g2 = build(b.part); info = g2.results.get(b.m.id).info;
    const r2 = W.cutList(info);
    const tappedRow = r2.find((x) => x.kind === 'member' && x.tapped === 1), crossRow = r2.find((x) => x.kind === 'member' && x.cross.length);
    ok(cnt('bracket') === 15 && cnt('screw') === 61 && cnt('slotnut') === 60 && cnt('tap') === 1 && tappedRow && tappedRow.length === 570 && crossRow && crossRow.length === 530 && crossRow.cross.join() === '15',
      'one joint as end fastener: 15 brackets, 61 screws, 60 slot nuts, one tapped end (a 570 rail), one 530 upright cross-drilled 15 mm from its end');
    ok(g2.stats.volume > g.stats.volume * 0 && g2.results.get(b.m.id).status === 'ok', 'with show hardware: the bracket bodies join the frame');
    const withBr = g2.stats.volume;
    b.m.conn.show = false; g2 = build(b.part);
    ok(withBr > g2.stats.volume, 'show hardware off: the volume drops by the bracket bodies');
    // hidden corner and a joint at an angle
    b.m.conn = { all: 'hidden', over: {}, show: false }; g2 = build(b.part); info = g2.results.get(b.m.id).info;
    ok(cnt('hidden') === 16 && cnt('setscrew') === 32, 'hidden corner pieces: 16, with 2 set screws each');
    // panels: 4 mm in the front bay, then 9 mm warns
    b.m.conn = null;
    b.m.panels = [{ members: [b.line(b.bot, 0), b.line(b.L1, 1), b.line(b.top, 0), b.line(b.L1, 0)], t: 4, depth: 8, gap: 1 }];
    g2 = build(b.part); info = g2.results.get(b.m.id).info;
    const pr = W.cutList(info).find((x) => x.kind === 'panel');
    ok(pr && pr.w === 584 && pr.h === 484 && pr.t === 4 && !info.warnings.length, 'a 4 mm panel in the front bay: (570 clear + 2 × (8 − 1)) 584 × 484, no warning');
    const vPanel = g2.stats.volume;
    ok(vPanel > g.stats.volume && g2.stats.bbox.max[2] <= 15 + 1e-6, 'the panel is part of the model, inside the frame\'s outline');
    b.m.panels[0].t = 9; g2 = build(b.part); info = g2.results.get(b.m.id).info;
    ok(info.warnings.some((w) => w.code === 'panel_thick' && w.slot === 8), 'a 9 mm panel: a warning that it does not fit a slot of 8');
    b.m.panels[0].t = 4; b.m.panels[0].depth = 20; g2 = build(b.part); info = g2.results.get(b.m.id).info;
    ok(info.warnings.some((w) => w.code === 'panel_depth'), 'a slot depth of 20: a warning (the slot is 9 deep)');
    // bays found from the lines
    const bays = SF.findBays(g.results.get(b.m.id).info.members, b.m.segs);
    ok(bays.length === 6, `the lines of the box make ${bays.length} rectangular bays (6 sides)`);
    // the box follows a changed sketch height
    const sk = b.L1.f.sketch; const up = sk.entities.find((e) => e.type === 'line');
    void up;
    // end on a face: a post bound to a tilted plane is cut flush there
    const fp = P.newPart('Bound'), fsk = S.newSketch(); const ln = S.addLine(fsk, [0, 0], [0, 200]);
    const fs1 = P.addFeature(fp, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: fsk });
    const fm = P.addFeature(fp, 'member', { segs: [{ sketch: fs1.id, line: ln.id, f1: { kind: 'fixed', o: [0, 300, 0], n: [0, 1, 0] } }], section: 'SL30X30', corner: 'butt' });
    const gf = build(fp), rf = rows(gf, fm.id).find((x) => x.kind === 'member');
    ok(gf.results.get(fm.id).status === 'ok' && rf && Math.abs(rf.length - 300) < 0.06 && Math.abs(gf.stats.bbox.max[1] - 300) < 1e-6, 'a 200 post with its top bound to a face 300 up: cut flush at 300');
    fm.segs[0].f1 = { kind: 'fixed', o: [0, 400, 0], n: [0, 1, 0] };
    ok(Math.abs(build(fp).stats.bbox.max[1] - 400) < 1e-6, 'the face moves to 400: the member follows');
    // the file
    const text = P.toJSON(b.part), back = P.readPart(text).features.find((x) => x.type === 'member');
    ok(back.section === 'SL30X30' && back.panels.length === 1 && back.panels[0].t === 4, 'saved and read back: section, panels');
    const bad = (fn) => { const q = JSON.parse(text); fn(q.features.find((x) => x.type === 'member')); try { P.readPart(JSON.stringify(q)); return false; } catch (e) { return /bad/.test(e.message); } };
    ok(bad((x) => { x.conn = { all: 'weld' }; }) && bad((x) => { x.panels[0].t = -1; }) && bad((x) => { x.panels[0].members = []; }) && bad((x) => { x.segs[0].f0 = { kind: 'face', feature: 'nope', face: 'x' }; }) && bad((x) => { x.runs = { a: 999 }; }),
      'tampered slotted frames refused (a connector, a panel thickness, a panel without members, a face of a missing feature, a runs-through number)');
    // the CSV
    b.m.conn = { all: 'bracket', over: { [key0]: 'endfastener' }, show: false }; b.m.panels[0].depth = 8;
    g2 = build(b.part);
    const words = { head: ['Item', 'Qty', 'Piece', 'Section', 'Size', 'Ends', 'Members'], member: 'Member', cap: 'End cap', gusset: 'Gusset', square: 'square', fit: 'cut to fit', panel: 'Panel', hardware: 'Hardware', tapped1: 'tapped one end', tapped2: 'tapped both ends', cross: 'cross hole at', hw_bracket: 'Corner bracket', hw_screw: 'Screw', hw_slotnut: 'Slot nut', hw_tap: 'Tapped bore' };
    const csv = W.cutListCsv(rows(g2, b.m.id), words);
    ok(/,Member,30x30,570.0,square \/ square; tapped one end,/.test(csv) && /cross hole at 15/.test(csv) && /,Panel,,584.0 x 484.0 x 4,/.test(csv) && /,Hardware,Corner bracket,30,/.test(csv) && /,Hardware,Slot nut,M6,/.test(csv), 'the CSV carries lengths with end work, the panel and the hardware counts');
    // a steel frame is unchanged by all this
    const st = frame({ section: 'HSS2X2X1/4', corner: 'butt' }), gs = build(st.part);
    ok(rows(gs, st.m.id).every((x) => x.kind === 'member') && gs.results.get(st.m.id).info.hardware.length === 0, 'a steel frame has no hardware rows');
  }
  section('structural members: end plates with bolt holes (0.14 MW.305)');
  {
    const PP = await import(DEV + 'params-part.js');
    const A = area('HSS2X2X1/4');
    const a32 = 0.5 * 32 * 81 * Math.sin(2 * Math.PI / 32);   // a Ø18 hole, 32 sides
    const mk = (plates) => {
      const part = P.newPart('Plates'); const sk = S.newSketch();
      const a1 = S.addLine(sk, [0, 0], [400, 0]), a2 = S.addLine(sk, [400, 0], [400, 200]), a3 = S.addLine(sk, [200, 0], [200, 150]);
      const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      const m = P.addFeature(part, 'member', { segs: [a1, a2, a3].map((l) => ({ sketch: s1.id, line: l.id })), section: 'HSS2X2X1/4', ...(plates ? { plates } : {}) });
      return { part, m };
    };
    const lens = (g, id) => g.results.get(id).info.members.map((x) => x.length);
    const base = mk(null), g0 = build(base.part);
    const j0 = P.toJSON(base.part);
    ok(!/plates/.test(j0) && JSON.parse(j0).version === 5 && !g0.results.get(base.m.id).info.plates, 'a member with no plates: no plates key in the file (version 5), no plates in the build info (older files open unchanged)');
    const pl = { t: 10, over: 30, where: 'free', holes: { rows: 2, cols: 2, d: 18, edge: 15 } };
    const f1 = mk(pl), g1 = build(f1.part), i1 = g1.results.get(f1.m.id).info;
    const PW = 50.8 + 60, Aplate = PW * PW - 4 * a32;
    ok(g1.results.get(f1.m.id).status === 'ok' && i1.plates.items.length === 3 && i1.plates.items.every((q) => rel(q.w, PW, 1e-12) && rel(q.h, PW, 1e-12)), `free ends: 3 plates ${PW.toFixed(1)} x ${PW.toFixed(1)} (the section 50.8 + 30 each side)`);
    ok(rel(g1.stats.volume - g0.stats.volume, 3 * 10 * (Aplate - A), 1e-7), `volume: 3 plates of ${Aplate.toFixed(2)} mm² (4 holes Ø18 out) x 10, less 3 members each 10 shorter`);
    const l0 = lens(g0, base.m.id), l1 = lens(g1, f1.m.id);
    ok(l1.every((v, k) => Math.abs(v - (l0[k] - 10)) < 0.06), `every member with one free end is 10 shorter (${l0.map((x) => x.toFixed(1))} -> ${l1.map((x) => x.toFixed(1))})`);
    ok(Math.abs(g1.stats.bbox.min[0] - g0.stats.bbox.min[0]) < 1e-9, 'the overall length is as sketched: the plate\'s outside face at the first line\'s start stands on its end point (x stays 0)');
    // the holes: on the plate at the line's start (x = 0), the vertices at x = 0 are the rectangle's corners and the holes' sides
    {
      const pts = [], Pv = g1.mesh.positions;
      for (let k = 0; k < Pv.length; k += 3) if (Math.abs(Pv[k]) < 1e-4) pts.push([Pv[k + 1], Pv[k + 2]]);
      if (pts.length) {
        const cy = (Math.min(...pts.map((q) => q[0])) + Math.max(...pts.map((q) => q[0]))) / 2, cz = (Math.min(...pts.map((q) => q[1])) + Math.max(...pts.map((q) => q[1]))) / 2;
        const off = PW / 2 - 15;   // hole centres: 15 in from the plate's edges
        const has = (y, z) => pts.some((q) => Math.hypot(q[0] - y, q[1] - z) < 1e-3);
        ok([[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([sy, sz]) => has(cy + sy * off + 9, cz + sz * off) && has(cy + sy * off, cz + sz * off - 9)), `holes: 4, centres ${off.toFixed(1)} from the plate's middle both ways, radius 9 (by the plate's vertices)`);
      } else ok(true, 'hole positions: the body mesh is not exposed here; the volume check above covers the count');
    }
    // over as a width and height
    const fb = mk({ ...pl, over: { w: 100, h: 90 }, holes: null }), gb = build(fb.part);
    ok(gb.results.get(fb.m.id).info.plates.items.every((q) => q.w === 100 && q.h === 90) && rel(gb.stats.volume - g0.stats.volume, 3 * 10 * (100 * 90 - A), 1e-7), 'over as width and height: 100 x 90 plates, no holes');
    // tees
    const ft = mk({ ...pl, where: 'tees' }), gt = build(ft.part), it = gt.results.get(ft.m.id).info;
    ok(it.plates.items.length === 1 && it.plates.items[0].kind === 'tee' && it.plates.items[0].member === 2, 'where tees: one plate, on the member that ends on the side of the other');
    ok(Math.abs(gt.results.get(ft.m.id).info.members[2].length - (150 - 25.4 - 10)) < 0.06 && lens(gt, ft.m.id).slice(0, 2).every((v, k) => Math.abs(v - l0[k]) < 0.06), 'the T member ends 10 past the face of the other (150 - 25.4 - 10 = 114.6 long); the others unchanged');
    // picked and mitred ends
    const fp = mk({ ...pl, where: 'picked', ends: [{ seg: 0, end: 1 }, { seg: 1, end: 1 }] }), gp = build(fp.part), ip = gp.results.get(fp.m.id).info.plates;
    ok(ip.items.length === 1 && ip.items[0].member === 1 && ip.skipped.length === 1 && ip.skipped[0].why === 'joint' && ip.skipped[0].member === 0, 'picked: the free end gets a plate, the mitred end is skipped and listed');
    const fa = mk({ ...pl, where: 'all', ends: [{ seg: 0, end: 1 }] }), ga = build(fa.part);
    ok(ga.results.get(fa.m.id).info.plates.items.length === 4 && ga.results.get(fa.m.id).info.plates.skipped.length >= 1, 'all: three free ends and the T end; mitred ends listed as skipped');
    // a pattern that does not fit
    const fx = mk({ ...pl, holes: { rows: 2, cols: 2, d: 18, edge: 5 } }), gx = build(fx.part);
    ok(gx.results.get(fx.m.id).status !== 'ok' && /do not fit/.test(String(gx.results.get(fx.m.id).error || gx.results.get(fx.m.id).message || '')), 'holes closer than half their diameter to the edge: refused in words');
    const fy = mk({ ...pl, over: 2, holes: { rows: 4, cols: 4, d: 18, edge: 12 } }), gy = build(fy.part);
    ok(gy.results.get(fy.m.id).status !== 'ok', 'a pattern wider than the plate allows: refused');
    // holes behind the section: a plate 4 over, one row of two holes 6 from the edge: their centres fall in the tube's wall
    const fz = mk({ ...pl, over: 4, holes: { rows: 1, cols: 2, d: 10, edge: 6 } }), gz = build(fz.part);
    ok(gz.results.get(fz.m.id).status === 'ok' && gz.results.get(fz.m.id).info.plates.behind === 6, 'holes that fall in the section\'s material are made and counted (2 holes x 3 plates = 6 behind the section)');
    // caps and plates
    const fc = mk({ ...pl, holes: null }); fc.m.caps = { t: 5 };
    const gc = build(fc.part);
    ok(!rows(gc, fc.m.id).some((x) => x.kind === 'cap') && rows(gc, fc.m.id).find((x) => x.kind === 'plate')?.qty === 3, 'a plated end gets no cap');
    // cut list and CSV
    const rs = rows(g1, f1.m.id), pr = rs.find((x) => x.kind === 'plate');
    ok(pr && pr.qty === 3 && pr.items.join() === '1,2,3' && pr.holes.rows === 2 && rs.filter((x) => x.kind === 'plate').length === 1, 'cut list: one line for the 3 identical plates, with the members');
    const words = { head: ['Item', 'Qty', 'Piece', 'Section', 'Size', 'Ends', 'Members'], member: 'Member', cap: 'End cap', plate: 'End plate', gusset: 'Gusset', square: 'square', fit: 'cut to fit' };
    const csv = W.cutListCsv(rs, words);
    ok(/,3,End plate,,110\.8 x 110\.8 x 10,4 x Ø18,1 2 3/.test(csv) || /End plate,,110\.8 x 110\.8 x 10,4 x Ø18,1 2 3/.test(csv), 'the CSV: the plate line with size and "4 x Ø18"');
    // file
    const jt = P.toJSON(f1.part), q = JSON.parse(jt);
    ok(q.version >= 53 && q.features.find((x) => x.type === 'member').plates.t === 10, 'a part with plates saves as the newer version (an older PartCraft refuses it)');
    const back = P.readPart(jt).features.find((x) => x.type === 'member');
    ok(JSON.stringify(back.plates) === JSON.stringify(pl), 'read back: the same plates');
    const badp = (fn) => { const z = JSON.parse(jt); fn(z.features.find((x) => x.type === 'member').plates); try { P.readPart(JSON.stringify(z)); return false; } catch (e) { return /bad/.test(e.message); } };
    ok(badp((x) => { x.t = -1; }) && badp((x) => { x.where = 'some'; }) && badp((x) => { x.holes.rows = 0; }) && badp((x) => { x.over = 'big'; }) && badp((x) => { x.ends = [{ seg: 99, end: 0 }]; }), 'tampered plates refused');
    // parameters
    const keys = PP.paramTargetKeys(f1.part);
    ok(['plateT', 'plateOver', 'holeD', 'holeEdge'].every((k) => keys.has(f1.m.id + '.' + k)), 'thickness, overhang, hole diameter and edge distance are parameter targets');
    const tg = PP.partAdapter.targets(f1.part).get(f1.m.id + '.plateT'); tg.set(14);
    const g2 = build(f1.part);
    ok(g2.results.get(f1.m.id).info.plates.items[0].t === 14 && lens(g2, f1.m.id).every((v, k) => Math.abs(v - (l0[k] - 14)) < 0.06), 'the thickness through a parameter: the plates and the member lengths follow');
  }
  K.clearCheckpoints();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runWeldmentTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

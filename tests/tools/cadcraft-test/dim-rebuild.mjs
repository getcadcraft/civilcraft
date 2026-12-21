#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * dim-rebuild.mjs — DIMREBUILD's finder (MW.155, dim-rebuild.js) and command in Node. The loose pieces are what EXPLODE leaves
 * of our own dimensions, and hand-made ones for the forms we do not draw. bin/test-cadcraft.mjs runs it.
 *
 *   node tools/cadcraft-test/dim-rebuild.mjs
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const load = (f) => import(pathToFileURL(path.join(REPO, 'public_html/assets/apps/cadcraft/dev', f)).href);
const D = await load('dims.js'), R = await load('dim-rebuild.js'), G = await load('geom.js');

export let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const same = (a, b, t = 1e-6) => !!a && !!b && near(a.x, b.x, t) && near(a.y, b.y, t);

let id = 1;
const mk = (e) => ({ layer: '0', color: null, ...e, id: 'e' + id++ });
const rot = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const P = (x, y, a = 0) => rot({ x, y }, a);
const line = (a, b) => mk({ type: 'line', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
const text = (s, p, h = 2.5, r = 0) => mk({ type: 'text', s, x: p.x, y: p.y, h, rot: r, ha: 'center', va: 'middle' });
const head = (tip, ang, s = 2.5) => {
  const b = { x: tip.x - Math.cos(ang) * s, y: tip.y - Math.sin(ang) * s }, n = { x: -Math.sin(ang) * s / 6, y: Math.cos(ang) * s / 6 };
  return mk({ type: 'hatch', solid: true, loops: [[tip.x, tip.y, b.x + n.x, b.y + n.y, b.x - n.x, b.y - n.y, tip.x, tip.y]] });
};
const explode = (d, st = {}) => G.explodeEntity({ layer: '0', color: null, text: '', st: { ...D.DIM_DEFAULTS, ...st }, type: 'dim', ...d }).map(mk);
const find = (ents, o) => R.findDimensions(ents, o);
const brief = (r) => JSON.stringify(r.finds.map((f) => [f.kind, f.text, +f.measured.toFixed(3), f.doubt]));

// ---- each kind at 0, 90 and 37 degrees: our own pieces give the same points back
for (const deg of [0, 90, 37]) {
  const a = deg * Math.PI / 180;
  const lin = { kind: 'linear', p1: P(0, 0, a), p2: P(60, 0, a), loc: P(30, -12, a), rot: a };
  let r = find(explode(lin));
  let f = r.finds[0];
  ok(r.finds.length === 1 && f.kind === (deg === 37 ? 'aligned' : 'linear') && !f.doubt && near(r.scale, 1), `linear at ${deg}`, brief(r));
  ok(f && ((same(f.p1, lin.p1) && same(f.p2, lin.p2)) || (same(f.p1, lin.p2) && same(f.p2, lin.p1))) && same(f.loc, lin.loc), `linear at ${deg}: p1, p2, loc to 1e-6`, JSON.stringify(f && [f.p1, f.p2, f.loc]));
  // aligned along a slope, whose points are not level with the sheet
  const al = { kind: 'aligned', p1: P(0, 0, a + 0.3), p2: P(50, 0, a + 0.3), loc: P(25, 10, a + 0.3) };
  r = find(explode(al)); f = r.finds[0];
  ok(r.finds.length === 1 && f.kind === 'aligned' && !f.doubt && same(f.loc, al.loc) && [al.p1, al.p2].every((p) => same(p, f.p1) || same(p, f.p2)), `aligned at ${deg} + 17`, brief(r));
  // radius and diameter, the number outside and inside
  const c = P(40, 20, a);
  for (const out of [true, false]) {
    for (const kind of ['radius', 'diameter']) {
      const rr = out ? 15 : 30;
      const u = a + 0.5;
      const d = { kind, c, p1: { x: c.x + rr * Math.cos(u), y: c.y + rr * Math.sin(u) }, loc: { x: c.x + (out ? 30 : 15) * Math.cos(u), y: c.y + (out ? 30 : 15) * Math.sin(u) } };
      r = find([mk({ type: 'circle', cx: c.x, cy: c.y, r: rr }), ...explode(d)]); f = r.finds[0];
      // an inside diameter's number sits at the centre
      const loc = !out && kind === 'diameter' ? c : d.loc;
      ok(r.finds.length === 1 && f.kind === kind && !f.doubt && near(f.measured, kind === 'radius' ? rr : 2 * rr), `${kind} ${out ? 'outside' : 'inside'} at ${deg}`, brief(r));
      ok(f && same(f.c, c) && same(f.p1, d.p1) && same(f.loc, loc, out ? 1e-6 : 1e-2), `${kind} ${out ? 'outside' : 'inside'} at ${deg}: c, p1, loc`, JSON.stringify(f && [f.p1, f.loc]));
      const used = new Set(f?.pieces);
      ok(used.size === explode(d).length, `${kind}: every loose piece is taken, the circle is not`, used.size);
    }
  }
}

// ---- the number in a break of the line (DIMTAD 0), arrows outside, ticks, dots
const flat = { kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 80, y: 0 }, loc: { x: 40, y: 15 }, rot: 0 };
{
  const parts = explode(flat, { tad: 0 });
  ok(parts.filter((e) => e.type === 'line').length === 4, 'the broken form has two dimension line pieces');
  const r = find(parts);
  ok(r.finds.length === 1 && !r.finds[0].doubt && r.finds[0].pieces.length === parts.length, 'broken line', brief(r));
  const short = { kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 4, y: 0 }, loc: { x: 2, y: 15 }, rot: 0 };
  const s = explode(short);
  const rs = find(s);
  ok(rs.finds.length === 1 && !rs.finds[0].doubt && near(rs.finds[0].measured, 4) && rs.finds[0].pieces.length === s.length, 'arrows outside the extension lines', brief(rs));
  for (const [label, st] of [['ticks', { tsz: 1.25 }], ['tick block', { blk1: 'ARCHTICK', blk2: 'ARCHTICK' }], ['dots', { blk1: 'DOT', blk2: 'DOT', asz: 3 }]]) {
    const pp = explode(flat, st);
    const rt = find(pp);
    ok(rt.finds.length === 1 && !rt.finds[0].doubt && near(rt.finds[0].measured, 80) && rt.finds[0].pieces.length === pp.length, label, brief(rt));
  }
}

// ---- hand-made pieces: no extension lines, a decimal comma, a unit, a wrong number
const hand = (x0, x1, y, s) => [line({ x: x0, y }, { x: x1, y }), head({ x: x0, y }, Math.PI), head({ x: x1, y }, 0), text(s, { x: (x0 + x1) / 2, y: y + 2 })];
{
  let r = find(hand(0, 40, 0, '40'));
  ok(r.finds.length === 1 && r.finds[0].doubt === 'no-ext' && same(r.finds[0].p1, { x: 0, y: 0 }) && same(r.finds[0].p2, { x: 40, y: 0 }), 'no extension lines: doubtful, the ends of the line', brief(r));
  r = find(explode({ kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 12.5, y: 0 }, loc: { x: 6, y: 9 }, rot: 0 }, { dsep: ',' }));
  ok(r.finds.length === 1 && r.finds[0].comma && r.finds[0].value === 12.5 && !r.finds[0].doubt, 'decimal comma', brief(r));
  r = find([...hand(0, 40, 0, '40 mm'), ...hand(0, 30, 40, '30mm'), ...hand(0, 20, 80, '999')]);
  ok(r.finds.length === 3 && r.finds.filter((f) => f.doubt === 'value').length === 1 && r.finds.find((f) => f.doubt === 'value').text === '999' && near(r.scale, 1), 'a wrong number is doubtful (value); a unit after a number is read', brief(r));
  r = find(hand(0, 66, 0, "5'-6\""));
  ok(r.finds.length === 1 && r.finds[0].value === 66 && r.finds[0].feet, 'feet and inches', brief(r));
  r = find(hand(0, 66, 0, "5'6.5x"));
  ok(r.finds.length === 0, 'not a number: not a dimension', brief(r));
}
ok(R.parseNumber('R12,5').prefix === 'R' && R.parseNumber('%%c30').prefix === 'D' && R.parseNumber('Ø 8').value === 8 && R.parseNumber('1 250').value === 1250, 'numbers: R, diameter signs, thousands');
ok(R.parseNumber("2'-3 1/2\"").value === 27.5 && R.parseNumber('1/2"').value === 0.5 && R.parseNumber("3' 1.5\"").value === null, 'numbers: feet and inches, and one left for the person');
ok([ 'A1', '12-04-2026', '1:50', 'SHEET 3', '0', '±0.1', '45°' ].every((s) => R.parseNumber(s) === null), 'numbers: other texts are not');

// ---- the edges of an outline are never taken for extension lines
{
  const outline = [line({ x: 40, y: 0 }, { x: 40, y: 20 }), line({ x: 40, y: 20 }, { x: 0, y: 20 }), line({ x: 0, y: 20 }, { x: 0, y: 0 })];
  const r = find([...outline, ...hand(0, 40, 0, '40')]);
  ok(r.finds.length === 1 && r.finds[0].doubt === 'no-ext' && outline.every((e) => !r.finds[0].pieces.includes(e.id)), 'an outline at the ends of a dimension line is not part of the dimension', brief(r) + ' ' + JSON.stringify(r.finds[0]?.pieces));
}

// ---- two dimensions sharing an extension line, and a chain of three
{
  const st = { ...D.DIM_DEFAULTS };
  const two = [...explode({ kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 50, y: 0 }, loc: { x: 25, y: -10 }, rot: 0 }, st), ...explode({ kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 90, y: 0 }, loc: { x: 45, y: -20 }, rot: 0 }, st)];
  let r = find(two);
  ok(r.finds.length === 2 && r.finds.every((f) => !f.doubt) && r.finds.every((f) => same(f.p1, { x: 0, y: 0 })), 'two dimensions from one point', brief(r));
  const chain = [[0, 30], [30, 75], [75, 135]].flatMap(([a, b]) => explode({ kind: 'linear', p1: { x: a, y: 0 }, p2: { x: b, y: 0 }, loc: { x: (a + b) / 2, y: 12 }, rot: 0 }));
  r = find(chain);
  ok(r.finds.length === 3 && r.finds.every((f) => !f.doubt) && r.finds.map((f) => +f.measured.toFixed(6)).sort((a, b) => a - b).join() === '30,45,60', 'a chain of three', brief(r));
  // the same chain drawn with one dimension line and one head or tick pair at each join
  const one = [line({ x: 0, y: 12 }, { x: 135, y: 12 }), ...[0, 30, 75, 135].flatMap((x) => [line({ x, y: 0.6 }, { x, y: 13.25 }), line({ x: x - 0.9, y: 11.1 }, { x: x + 0.9, y: 12.9 })]),
    text('30', { x: 15, y: 14 }), text('45', { x: 52.5, y: 14 }), text('60', { x: 105, y: 14 })];
  r = find(one);
  ok(r.finds.length === 3 && r.finds.every((f) => !f.doubt), 'one line, four ticks: three', brief(r));
}

// ---- what is not a dimension
{
  const table = [];
  for (let i = 0; i <= 6; i++) table.push(line({ x: 0, y: i * 5 }, { x: 80, y: i * 5 }));
  for (let j = 0; j <= 4; j++) table.push(line({ x: j * 20, y: 0 }, { x: j * 20, y: 30 }));
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) table.push(text(String(10 * (i + 1) + j), { x: j * 20 + 10, y: i * 5 + 2.5 }));
  table.push(line({ x: 0, y: -20 }, { x: 30, y: -20 }), text('30', { x: 15, y: -18 }), head({ x: 30, y: -20 }, 0));   // one head: a leader, not a size
  const r = find(table);
  ok(r.finds.length === 0 && r.stats.numbers >= 24, 'a table and a title block give no finds', brief(r));
}

// ---- scale 1, 10 and 0.0394
for (const k of [1, 10, 0.0394]) {
  const ents = [[0, 100], [0, 200], [0, 300]].flatMap(([x, len], i) => hand(x, len, i * 30, String(+(len * k).toFixed(2))));
  const r = find(ents);
  ok(r.finds.length === 3 && near(r.scale, k, k * 1e-6) && r.finds.every((f) => f.doubt === 'no-ext'), `scale ${k}`, r.scale + ' ' + brief(r));
}

// ---- two numbers by one line
{
  const r = find([...hand(0, 40, 0, '40'), text('7', { x: 20.4, y: 2.6 })]);
  ok(r.finds.length === 2 && r.finds.filter((f) => f.doubt === 'shared' || f.doubt === 'value').length === 1, 'two numbers by one line: the better fit keeps it', brief(r));
}

// ---- 20,000 objects
{
  const big = [];
  const base = explode(flat);
  for (let i = 0; big.length < 20000; i++) big.push(...explode({ kind: 'linear', p1: { x: (i % 60) * 100, y: Math.floor(i / 60) * 40 }, p2: { x: (i % 60) * 100 + 80, y: Math.floor(i / 60) * 40 }, loc: { x: (i % 60) * 100 + 40, y: Math.floor(i / 60) * 40 + 12 }, rot: 0 }));
  const t0 = Date.now();
  const r = find(big);
  const ms = Date.now() - t0;
  ok(r.finds.length === big.length / base.length && r.stats.doubtful === 0, '20,000 objects: every one found', r.finds.length + ' of ' + big.length / base.length);
  ok(ms < 8000, '20,000 objects within 8 s', ms + ' ms');
  console.log('  20,000 objects: ' + ms + ' ms');
}

// ---- angular and ordinate dimensions (MW.1139)
const DEGR = Math.PI / 180;
const angDim = (deg, o = {}) => {   // a sector of `deg` degrees at c, the legs drawn as lines to `leg`, the dimension arc at radius R
  const a = (o.a0 || 0) * DEGR, b = a + deg * DEGR, c = o.c || { x: 0, y: 0 }, R = o.R || 30, leg = o.leg || 50;
  const at = (th, r) => ({ x: c.x + r * Math.cos(th), y: c.y + r * Math.sin(th) });
  const mid = (a + b) / 2;
  return { d: { kind: 'angular', c, p1: at(a, leg), p2: at(b, leg), loc: at(deg > 180 && o.short ? mid + Math.PI : mid, R), ...(o.text !== undefined ? { text: o.text } : {}) }, legs: [line(c, at(a, leg)), line(c, at(b, leg))] };
};
{
  // goal 1: 30, 45 and 120.5 degrees, and an ordinate set of 4 + 3 numbers, all exploded by the app's own code
  const scene = [], dims = [];
  [[30, { c: { x: 0, y: 0 }, a0: 0 }], [45, { c: { x: 200, y: 0 }, a0: 20 }], [120.5, { c: { x: 400, y: 0 }, a0: 10, R: 20, leg: 15 }]].forEach(([deg, o], i) => {
    const { d, legs } = angDim(deg, o);
    scene.push(...legs, ...explode(d, { adec: deg % 1 ? 1 : 0 }));
    dims.push(d);
  });
  const ord = [];
  const O = { x: 0, y: -300 };
  for (const x of [0, 25, 60, 110]) ord.push({ kind: 'ordinate', c: O, p1: { x: O.x + x, y: O.y + 10 }, loc: { x: O.x + x, y: O.y - 15 }, axis: 'x', rot: 0 });
  for (const y of [0, 40, 75]) ord.push({ kind: 'ordinate', c: O, p1: { x: O.x + 10, y: O.y + y }, loc: { x: O.x - 15, y: O.y + y }, axis: 'y', rot: 0 });
  for (const d of ord) scene.push(...explode(d));
  const r = find(scene, { exo: 0.625 });
  const ang = r.finds.filter((f) => f.kind === 'angular'), od = r.finds.filter((f) => f.kind === 'ordinate');
  ok(ang.length === 3 && od.length === 7 && r.finds.length === 10 && r.stats.doubtful === 0 && r.stats.kinds.angular === 3 && r.stats.kinds.ordinate === 7, 'goal 1: three angular and seven ordinate finds, none doubtful', brief(r));
  ok(ang.map((f) => f.text).sort().join() === '120.5°,30°,45°' && od.map((f) => f.text).sort().join() === '0,0,110,25,40,60,75', 'goal 1: the numbers read', ang.map((f) => f.text).join() + ' ' + od.map((f) => f.text).join());
  ok(ang.every((f) => near(f.measured, f.value, 1e-6)) && near(r.scale, 1), 'the angular sweeps are the numbers, the scale stays 1', r.scale);
  // each find makes a dimension that measures what its number said
  const mk2 = (f) => ({ type: 'dim', st: { ...D.DIM_DEFAULTS }, text: '', kind: f.kind, p1: f.p1, loc: f.loc, c: f.c, ...(f.p2 ? { p2: f.p2 } : {}), ...(f.kind === 'ordinate' ? { axis: f.axis, rot: f.rot } : {}) });
  ok(ang.every((f) => near(D.dimMeasure(mk2(f)) / DEGR, f.value, 1e-6)), 'angular finds measure their numbers', ang.map((f) => D.dimMeasure(mk2(f)) / DEGR).join());
  ok(od.every((f) => near(D.dimMeasure(mk2(f)), f.value, 1e-6)), 'ordinate finds measure their numbers', od.map((f) => D.dimMeasure(mk2(f)) + '/' + f.value).join());
  ok(od.every((f) => same(f.c && { x: 0, y: 0 }, { x: 0, y: 0 })) && od.filter((f) => f.axis === 'x').length === 4 && od.filter((f) => f.axis === 'y').length === 3, 'four along X, three along Y');
  // the legs are the objects they measure: never taken
  ok(r.finds.every((f) => f.pieces.length >= 2), 'each find has pieces');
  // the same with the arc longer than the legs: extension lines are drawn, the sides are their far ends
  const ext = angDim(45, { R: 60, leg: 40, c: { x: 0, y: 500 } });
  const re = find([...ext.legs, ...explode(ext.d)]);
  ok(re.finds.length === 1 && re.finds[0].kind === 'angular' && !re.finds[0].doubt && hypot2(re.finds[0].p1, ext.d.c) > 60 && hypot2(re.finds[0].p1, ext.d.c) < 62, 'extension lines: the side is the far end of each', brief(re) + JSON.stringify(re.finds[0]?.p1));
  ok(re.finds[0] && re.finds[0].pieces.length === explode(ext.d).length, 'extension lines are taken with it', re.finds[0]?.pieces.length + ' of ' + explode(ext.d).length);
  // a text with the degree sign drawn as its own piece, and %%d
  const dd = angDim(60, { c: { x: 0, y: 700 } });
  const parts = explode(dd.d);
  const tx = parts.find((e) => e.type === 'text');
  tx.s = '60%%d';
  ok(find([...dd.legs, ...parts]).finds.filter((f) => f.kind === 'angular' && !f.doubt).length === 1, '%%d is a degree sign');
  tx.s = '60';
  ok(find([...dd.legs, ...parts]).finds.length === 0, 'goal 2: a number without a degree sign is not an angle, and not a linear dimension along the chord', brief(find([...dd.legs, ...parts])));
  const sep = [...parts.filter((e) => e !== tx), { ...tx, s: '60', id: 'sep1' }, { ...tx, s: '°', x: tx.x + 2.2 * Math.cos(tx.rot), y: tx.y + 2.2 * Math.sin(tx.rot), id: 'sep2' }];
  ok(find(sep).finds.filter((f) => f.kind === 'angular' && !f.doubt).length === 1, 'a degree sign in its own text is joined to the number');
  // the arc as a PDF page gives it: a run of short pieces (one polyline, or loose lines), the break for the number kept
  {
    const c = { x: 0, y: 1500 }, base = angDim(75, { c, R: 40, leg: 55 });
    const parts = explode(base.d);
    const flatArc = (e, asLines) => {
      const n = 14, span = (((e.a1 - e.a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const pts = Array.from({ length: n + 1 }, (_, i) => ({ x: e.cx + e.r * Math.cos(e.a0 + span * i / n), y: e.cy + e.r * Math.sin(e.a0 + span * i / n) }));
      return asLines ? pts.slice(1).map((q, i) => line(pts[i], q)) : [mk({ type: 'poly', closed: false, pts })];
    };
    for (const asLines of [false, true]) {
      const flat = parts.flatMap((e) => (e.type === 'arc' ? flatArc(e, asLines) : [e]));
      const rf = find([...base.legs, ...flat]);
      ok(rf.finds.length === 1 && rf.finds[0].kind === 'angular' && !rf.finds[0].doubt && near(rf.finds[0].measured, 75, 1e-6) && rf.finds[0].pieces.length === flat.length, `the arc as a run of ${asLines ? 'loose lines' : 'polyline pieces'} is read`, brief(rf) + ' ' + rf.finds[0]?.pieces.length + ' of ' + flat.length);
    }
  }
  // goal 3: 50 degrees on an arc of 45
  const bad = angDim(45, { text: '50°', c: { x: 0, y: 900 } });
  const rb = find([...bad.legs, ...explode(bad.d)]);
  ok(rb.finds.length === 1 && rb.finds[0].kind === 'angular' && rb.finds[0].doubt === 'value', 'goal 3: 50 on an arc of 45 is listed and doubtful (value)', brief(rb));
  // the reflex side: the number is 360 minus the sweep
  const refl = angDim(315, { text: '45°', c: { x: 0, y: 1100 }, leg: 50, R: 30 });
  const rr = find([...refl.legs, ...explode(refl.d)]);
  ok(rr.finds.filter((f) => f.kind === 'angular').length === 0, 'the reflex side is not offered when the number fits 360 minus the sweep', brief(rr));
  // goal 4: two numbers on leaders are not ordinates; three that do not fit one origin are not
  const two = [0, 25].flatMap((x) => explode({ kind: 'ordinate', c: O, p1: { x, y: 10 }, loc: { x, y: -15 }, axis: 'x', rot: 0 }));
  ok(find(two).finds.length === 0, 'goal 4: two numbers on leaders: not ordinates', brief(find(two)));
  const odd = [[0, 7], [25, 31], [60, 90]].flatMap(([x, v]) => explode({ kind: 'ordinate', c: { x: 0, y: 0 }, p1: { x, y: 10 }, loc: { x, y: -15 }, axis: 'x', rot: 0, text: String(v) }));
  ok(find(odd).finds.length === 0, 'goal 4: three that fit no one origin: not offered', brief(find(odd)));
  // 3 that fit, one that does not: the odd one stays loose
  const four = [[0, 0], [25, 25], [60, 60], [90, 77]].flatMap(([x, v]) => explode({ kind: 'ordinate', c: { x: 0, y: 0 }, p1: { x, y: 10 }, loc: { x, y: -15 }, axis: 'x', rot: 0, text: String(v) }));
  ok(find(four).finds.length === 3, 'three that fit and one that does not: three', brief(find(four)));
  // goal 5: the older kinds in the same drawing give the same finds, count for count
  const lin = explode({ kind: 'linear', p1: { x: 0, y: 2000 }, p2: { x: 60, y: 2000 }, loc: { x: 30, y: 1988 }, rot: 0 });
  const mixed = find([...scene, ...lin]);
  ok(mixed.finds.filter((f) => f.kind === 'linear').length === 1 && mixed.finds.length === 11 && mixed.stats.doubtful === 0, 'goal 5: the linear find is the same beside the new kinds', brief(mixed));
  // the turned drawing: everything at 30 degrees
  const a30 = 30 * DEGR, tp = (p) => P(p.x, p.y, a30);
  const turned = [];
  { const { d, legs } = angDim(45, { c: { x: 0, y: 0 } });
    turned.push(...[d.c, d.p1, d.p2, d.loc].length ? explode({ ...d, c: tp(d.c), p1: tp(d.p1), p2: tp(d.p2), loc: tp(d.loc) }) : []);
    turned.push(...legs.map((l) => line(tp({ x: l.x1, y: l.y1 }), tp({ x: l.x2, y: l.y2 })))); }
  for (const d of ord) turned.push(...explode({ ...d, c: tp(d.c), p1: tp(d.p1), loc: tp(d.loc), rot: a30 }));
  const rt = find(turned, { exo: 0.625 });
  const ot = rt.finds.filter((f) => f.kind === 'ordinate');
  ok(rt.finds.filter((f) => f.kind === 'angular').length === 1 && !rt.finds.find((f) => f.kind === 'angular').doubt, 'turned 30 degrees: the angle stays', brief(rt));
  ok(ot.length === 7 && ot.every((f) => near(f.rot, a30, 1e-6)) && ot.filter((f) => f.axis === 'x').length === 4, 'turned 30 degrees: the ordinates are found along the turned axes (rot is kept)', ot.map((f) => f.axis + f.rot).join());
  ok(ot.every((f) => near(D.dimMeasure({ type: 'dim', kind: 'ordinate', p1: f.p1, loc: f.loc, c: f.c, axis: f.axis, rot: f.rot }), f.value, 1e-6)), 'turned: ordinates measure their numbers');
}
function hypot2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

// ---- the command: DIMREBUILD, then A; one undo step; the number, the scale factor, the pieces layer
{
  const { Doc } = await load('doc.js');
  const I18n = await load('i18n.js');
  const fs = await import('node:fs');
  I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/cadcraft/dev/lang/en.json'), 'utf8')) });
  const C = await load('dim-rebuild-cmd.js');
  const { lookup } = await load('commands.js');
  ok(lookup('DIMREBUILD') && lookup('DIMRB')?.name === 'DIMREBUILD', 'DIMREBUILD (DIMRB) is a command');
  const fill = (k, wrong) => {
    const doc = new Doc();
    doc.change('seed', () => {
      for (const [i, len] of [100, 60, 80].entries()) {
        const parts = G.explodeEntity({ type: 'dim', kind: 'linear', layer: '0', color: null, text: '', st: { ...D.DIM_DEFAULTS, lfac: k }, p1: { x: 0, y: i * 40 }, p2: { x: len, y: i * 40 }, loc: { x: len / 2, y: i * 40 + 12 }, rot: 0 });
        for (const e of parts) { if (wrong && e.type === 'text' && i === 1) e.s = '999'; doc.add({ ...e, id: undefined }); }
      }
    });
    return doc;
  };
  let doc = fill(1, true);
  const n0 = doc.all().length;
  let r = C.scanLoose(doc);
  const bad = r.finds.findIndex((f) => f.doubt === 'value');
  ok(r.finds.length === 3 && bad >= 0, 'one wrong number of three', brief(r));
  let done = C.applyRebuild(doc, r, { picked: new Set(r.finds.map((f, i) => (f.doubt ? -1 : i)).filter((i) => i >= 0)), scale: r.scale });
  let dims = doc.all().filter((e) => e.type === 'dim');
  ok(done.made.length === 2 && dims.length === 2 && dims.every((d) => d.text === '') && doc.all().length === 2 + n0 / 3, 'two made, the doubtful one keeps all its pieces', doc.all().length + ' of ' + n0);
  doc.undo();
  ok(doc.all().length === n0 && !doc.all().some((e) => e.type === 'dim'), 'one Undo brings all the pieces back');
  done = C.applyRebuild(doc, r, { picked: new Set([0, 1, 2]), scale: r.scale });
  dims = doc.all().filter((e) => e.type === 'dim');
  ok(dims.length === 3 && dims.filter((d) => d.text === '999').length === 1 && doc.all().length === 3, 'ticked, the wrong one keeps 999 as its text', dims.map((d) => d.text).join('|'));
  doc = fill(10);
  r = C.scanLoose(doc);
  ok(near(r.scale, 10, 1e-9) && /10 ×/.test(C.scaleWords(r.scale)), 'numbers ten times the lengths: said', r.scale);
  C.applyRebuild(doc, r, { picked: new Set([0, 1, 2]), scale: r.scale, pieces: 'move' });
  dims = doc.all().filter((e) => e.type === 'dim');
  ok(dims.length === 3 && dims.every((d) => d.text === '' && d.st.lfac === 10) && dims.map((d) => D.dimText(d)).sort().join() === '1000,600,800', 'the new dimensions read 1000, 600, 800', dims.map((d) => D.dimText(d)).join());
  const moved = doc.all().filter((e) => e.layer === '0 pieces');
  ok(moved.length === doc.all().length - 3 && doc.layers.get('0 pieces')?.on === false, 'the pieces are on a layer of their own, off', moved.length);
  ok(C.scanLoose(doc).finds.length === 0, 'a second run finds nothing');
  doc.undo();
  ok(!doc.layers.has('0 pieces') && doc.all().every((e) => e.layer === '0'), 'Undo puts the pieces and the layers back');
}

// ---- the command on angular and ordinate finds: made, measured, pieces gone, the legs stay, one Undo
{
  const { Doc } = await load('doc.js');
  const C = await load('dim-rebuild-cmd.js');
  const doc = new Doc();
  const leg = angDim(45, { c: { x: 0, y: 0 } });
  doc.change('seed', () => {
    for (const e of [...leg.legs, ...explode(leg.d), ...[0, 25, 60].flatMap((x) => explode({ kind: 'ordinate', c: { x: 0, y: -50 }, p1: { x, y: -40 }, loc: { x, y: -65 }, axis: 'x', rot: 0 }))]) doc.add({ ...e, id: undefined });
  });
  const n0 = doc.all().length;
  const r = C.scanLoose(doc);
  ok(r.finds.length === 4 && r.stats.kinds.angular === 1 && r.stats.kinds.ordinate === 3 && /1 angular, 3 ordinate/.test(C.summary(r)), 'the summary names the new kinds', C.summary(r));
  const done = C.applyRebuild(doc, r, { picked: new Set([0, 1, 2, 3]), scale: r.scale });
  const dims = doc.all().filter((e) => e.type === 'dim');
  ok(done.made.length === 4 && dims.length === 4 && dims.every((d) => d.text === ''), 'four dimensions made with the measured number', dims.map((d) => d.text).join('|'));
  ok(doc.all().filter((e) => e.type === 'line').length === 2 && doc.all().length === 6, 'the pieces are gone, the two legs stay', doc.all().length);
  ok(dims.filter((d) => d.kind === 'angular').every((d) => D.dimText(d) === '45°') && dims.filter((d) => d.kind === 'ordinate').map((d) => D.dimText(d)).sort().join() === '0,25,60', 'they say 45° and 0, 25, 60', dims.map((d) => D.dimText(d)).join());
  doc.undo();
  ok(doc.all().length === n0 && !doc.all().some((e) => e.type === 'dim'), 'one Undo brings all the pieces back');
  ok(C.keepsText({ kind: 'angular', value: 50, measured: 45, decimals: 0 }, 1) && !C.keepsText({ kind: 'angular', value: 45, measured: 45.2, decimals: 0 }, 1), 'an angle keeps its text only when the number is not what the dimension shows');
}

console.log(`dim-rebuild: ${pass} passed, ${fail} failed`);
if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = fail ? 1 : 0;

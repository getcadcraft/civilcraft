#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * boxjoint-test.mjs — CadCraft's finger-jointed box (MW.241): the generator (boxjoint.js) and the BOXJOINT command's objects.
 * The panels are stood up in 3D and the whole shell is sampled cell by cell: every cell belongs to exactly one panel.
 *
 *   node tools/cadcraft-test/boxjoint-test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev/');
const B = await import(pathToFileURL(APP + 'boxjoint.js').href);

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const spec = (o) => ({ ...B.defaultSpec(), ...o });

const inside = (loop, x, y) => {
  let r = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i], b = loop[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) r = !r;
  }
  return r;
};
const solid = (p, x, y) => inside(p.outline, x, y) && !p.holes.some((h) => inside(h, x, y));
/** Which panels hold the point (X, Y, Z) of the box (kerf 0: each panel's own frame is the box's). */
function owners(r, t, X, Y, Z) {
  const { W, D, H } = r.outer, got = [];
  for (const p of r.panels) {
    const id = p.id;
    let hit = false;
    if (id === 'bottom') hit = Z < t && solid(p, X, Y);
    else if (id === 'top') hit = Z > H - t && solid(p, X, Y);
    else if (id === 'front') hit = Y < t && solid(p, X, Z);
    else if (id === 'back') hit = Y > D - t && solid(p, X, Z);
    else if (id === 'left') hit = X < t && solid(p, Y, Z);
    else if (id === 'right') hit = X > W - t && solid(p, Y, Z);
    else if (id === 'lid') hit = Z > H - 2 * t - B.LID_PLAY && Z < H - t - B.LID_PLAY && solid(p, X - B.LID_PLAY / 2, Y);
    if (hit) got.push(id);
  }
  return got;
}
/** Every coordinate where something can change on one axis, then the middle of each cell between them. */
function mids(r, axis, len, t) {
  const set = new Set([0, t, len - t, len]);
  const g = B.LID_PLAY;
  if (axis === 'z') for (const v of [r.outer.H - 2 * t - g, r.outer.H - t - g, r.outer.H - t]) set.add(v);
  if (axis === 'x') for (const v of [g / 2, 2 * t, 2 * t + g / 2, len - 2 * t, len - 2 * t - g / 2, len - g / 2]) set.add(v);
  const use = { x: [['bottom', 0], ['top', 0], ['front', 0], ['back', 0]], y: [['bottom', 1], ['top', 1], ['left', 0], ['right', 0], ['lid', 1]], z: [['front', 1], ['back', 1], ['left', 1], ['right', 1]] }[axis];
  for (const [id, i] of use) { const p = r.panels.find((q) => q.id === id); if (p) for (const l of [p.outline, ...p.holes]) for (const q of l) set.add(q[i]); }
  const a = [...set].filter((v) => v >= 0 && v <= len + 1e-9).sort((m, n) => m - n);
  return a.slice(1).map((v, i) => [(v + a[i]) / 2, v - a[i]]).filter((c) => c[1] > 1e-6).map((c) => c[0]);
}
function sweep(r, t) {
  const { W, D, H } = r.outer;
  const out = { twice: [], none: [] };
  for (const X of mids(r, 'x', W, t)) for (const Y of mids(r, 'y', D, t)) for (const Z of mids(r, 'z', H, t)) {
    const shell = X < t || X > W - t || Y < t || Y > D - t || Z < t || Z > H - t;
    const n = owners(r, t, X, Y, Z);
    if (n.length > 1) out.twice.push([X, Y, Z, n.join('+')].join(' '));
    if (shell && !n.length) out.none.push([X, Y, Z]);
  }
  return out;
}
/** Closed, rectilinear, anticlockwise, and no edge crosses or touches another that is not its neighbour. */
function simple(loop) {
  const n = loop.length;
  const seg = loop.map((a, i) => [a, loop[(i + 1) % n]]);
  for (const [a, b] of seg) if (!(near(a[0], b[0]) !== near(a[1], b[1]))) return false;
  const box = ([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const p = box(seg[i]), q = box(seg[j]);
    if (p[0] <= q[1] + 1e-9 && q[0] <= p[1] + 1e-9 && p[2] <= q[3] + 1e-9 && q[2] <= p[3] + 1e-9) return false;
  }
  return B.signedArea(loop) > 0;
}

// ---- the brief's box: 100 × 60 × 40, 3 thick, fingers 8, closed
const r = B.boxPanels(spec({}));
ok(r.ok && r.panels.map((p) => p.id).join() === 'bottom,top,front,back,left,right', 'six panels');
const by = (res, id) => res.panels.find((p) => p.id === id);
ok(near(by(r, 'front').w, 100) && near(by(r, 'front').h, 40), 'front is 100 × 40 over all', by(r, 'front').w + ' × ' + by(r, 'front').h);
ok(near(by(r, 'left').w, 60) && near(by(r, 'left').h, 40) && near(by(r, 'bottom').w, 100) && near(by(r, 'bottom').h, 60), 'side and bottom sizes');
ok(r.fingers.width.n === 11 && r.fingers.depth.n === 7 && r.fingers.height.n === 5, 'finger counts odd and nearest', JSON.stringify(r.fingers));
ok(near(r.fingers.width.f, 94 / 11) && near(r.fingers.depth.f, 54 / 7) && near(r.fingers.height.f, 34 / 5), 'fitted widths');
ok([...new Set(by(r, 'front').outline.map((q) => +q[1].toFixed(6)))].sort((a, b) => a - b).includes(3), 'fingers are 3 deep');
for (const [x, w] of [[11, 3], [10, 3]]) ok(B.nearestOdd(x) % 2 === 1 && B.nearestOdd(x) >= w, 'nearestOdd ' + x);
let s = sweep(r, 3);
ok(!s.twice.length && !s.none.length, 'closed: every part of the shell is in exactly one panel', JSON.stringify([s.twice.slice(0, 3), s.none.slice(0, 3)]));
// the eight corners: bottom and top have them
for (const X of [1.5, 98.5]) for (const Y of [1.5, 58.5]) for (const Z of [1.5, 38.5]) ok(owners(r, 3, X, Y, Z).join() === (Z < 3 ? 'bottom' : 'top'), 'corner ' + [X, Y, Z]);
for (const p of r.panels) ok(simple(p.outline), 'closed box, ' + p.id + ' is a simple closed outline');
// the front's bottom edge and the bottom's front edge: no overlap, no hole in the 100 × 3 strip
{
  const f = by(r, 'front'), b = by(r, 'bottom');
  let over = 0, hole = 0;
  for (let i = 0; i < 4000; i++) { const x = (i + 0.5) / 40; const a = solid(f, x, 1.5), c = solid(b, x, 1.5); if (a && c) over++; if (!a && !c) hole++; }
  ok(!over && !hole, 'mating edges are complementary', over + ' / ' + hole);
}

// ---- kerf: outer sizes grow by it, slots narrow by it
const k = B.boxPanels(spec({ kerf: 0.2 }));
for (const p of k.panels) ok(near(p.w, by(r, p.id).w + 0.2) && near(p.h, by(r, p.id).h + 0.2) && simple(p.outline), 'kerf: ' + p.id + ' grows by 0.2');
/** Widths of the gaps and of the fingers along a panel's lower edge. */
const lower = (p) => { const low = []; const o = p.outline; o.forEach((a, i) => { const b = o[(i + 1) % o.length]; if (near(a[1], b[1]) && b[0] > a[0] && a[1] < 4) low.push({ x: a[0], y: a[1], len: b[0] - a[0] }); }); return low.sort((m, n) => m.x - n.x); };
{
  const a = lower(by(r, 'front')), b = lower(by(k, 'front'));
  const slots = (l) => l.filter((e) => e.y > 1).map((e) => e.len), fing = (l) => l.filter((e) => e.y < 1).map((e) => e.len);
  const mid = (l) => slots(l).slice(1, -1);
  ok(mid(a).length === 4 && mid(a).every((v, i) => near(mid(b)[i], v - 0.2)), 'kerf: every slot narrows by 0.2', mid(a) + ' / ' + mid(b));
  ok(fing(a).every((v, i) => near(fing(b)[i], v + 0.2)), 'kerf: every finger widens by 0.2');
}
// ---- fit
for (const [fit, d] of [['loose', 0.1], ['tight', -0.05]]) {
  const q = B.boxPanels(spec({ fit }));
  const a = lower(by(r, 'front')).filter((e) => e.y > 1).slice(1, -1), b = lower(by(q, 'front')).filter((e) => e.y > 1).slice(1, -1);
  ok(a.every((e, i) => near(b[i].len, e.len + d)), fit + ': slots change by ' + d);
  ok(q.panels.every((p) => simple(p.outline) && near(p.w, by(r, p.id).w) && near(p.h, by(r, p.id).h)), fit + ': outer sizes unchanged');
}

// ---- inside sizes
const inn = (o) => B.boxPanels(spec({ measure: 'inside', ...o })).outer;
ok(JSON.stringify(inn({})) === JSON.stringify({ W: 106, D: 66, H: 46 }), 'inside, closed: 2 thicknesses on every axis');
ok(JSON.stringify(inn({ kind: 'open' })) === JSON.stringify({ W: 106, D: 66, H: 43 }), 'inside, open top: one thickness on the height');
ok(near(inn({ kind: 'sliding' }).H, 40 + 9 + B.LID_PLAY), 'inside, sliding lid: bottom, slot and rim');

// ---- open top
const o = B.boxPanels(spec({ kind: 'open' }));
ok(o.ok && o.panels.length === 5, 'open top: five panels');
for (const id of ['front', 'back', 'left', 'right']) {
  const p = by(o, id), top = p.outline.filter((q) => near(q[1], p.h));
  ok(near(p.h, 40) && top.length === 2 && simple(p.outline), 'open top: ' + id + ' has a straight top edge');
}
s = sweep({ ...o, outer: o.outer }, 3);
ok(!s.twice.length && s.none.every((c) => c[2] > 37 && c[0] > 3 && c[0] < 97 && c[1] > 3 && c[1] < 57), 'open top: walls and bottom fill the shell, only the opening is empty', JSON.stringify([s.twice.slice(0, 3)]));

// ---- sliding lid
const l = B.boxPanels(spec({ kind: 'sliding' }));
ok(l.ok && l.panels.map((p) => p.id).join() === 'bottom,front,back,left,right,lid', 'sliding lid: six panels, one the lid', l.error);
ok(near(by(l, 'front').h, 40 - 6 - B.LID_PLAY) && by(l, 'back').holes.length === 1, 'the front is lowered, the back has its slot');
for (const p of l.panels) ok(simple(p.outline), 'sliding: ' + p.id + ' is simple (in one piece)');
s = sweep(l, 3);
ok(!s.twice.length, 'sliding: no two panels in one place (lid in its groove)', s.twice.slice(0, 4).join('; '));
// the lid is held on three sides: it reaches into both sides and the back
ok(owners(l, 3, 1.5, 30, 35).join() === 'lid' && owners(l, 3, 98.5, 30, 35).join() === 'lid' && owners(l, 3, 50, 58.5, 35).join() === 'lid', 'lid in the groove on three sides');
const lk = B.boxPanels(spec({ kind: 'sliding', kerf: 0.2 }));
{ const h0 = by(l, 'back').holes[0], h1 = by(lk, 'back').holes[0]; ok(near(h1[1][0] - h1[0][0], h0[1][0] - h0[0][0] - 0.2), 'kerf: the slot hole narrows'); }

// ---- many sizes: the closed box stays one-owner
for (const o2 of [{ width: 50, depth: 50, height: 50, thickness: 6, finger: 3 }, { width: 301.3, depth: 87.9, height: 55.5, thickness: 4.2, finger: 11 }, { width: 80, depth: 70, height: 60, thickness: 10, finger: 12, measure: 'inside' }]) {
  const q = B.boxPanels(spec(o2));
  const sw = q.ok ? sweep(q, o2.thickness) : null;
  ok(q.ok && !sw.twice.length && !sw.none.length && q.panels.every((p) => simple(p.outline)) && Object.values(q.fingers).every((f) => f.n % 2 === 1), 'box ' + JSON.stringify(o2), q.error);
}

// ---- refusals
const why = (o3) => B.boxPanels(spec(o3)).error;
ok(why({ finger: 1.4 }) === 'finger-thin', 'finger under half the thickness');
ok(why({ finger: 2, kerf: 2.5 }) === 'finger-kerf', 'finger under the kerf');
ok(why({ finger: 12 }) === 'side-short', 'height too short for three fingers');
ok(why({ thickness: 11 }) === 'thick', 'thickness over a quarter of the smallest side');
ok(why({ width: 0 }) === 'number' && why({ kerf: -1 }) === 'number', 'bad numbers');
ok(why({ kind: 'sliding', width: 20, depth: 60, height: 60, thickness: 5, finger: 3 }) === 'lid-narrow' || why({ kind: 'sliding', width: 12.5, depth: 60, height: 60, thickness: 3, finger: 2 }) === 'lid-narrow', 'too narrow for a sliding lid');

// ---- the command at the command line: layers, objects, one undo step, values remembered
const imp = (f) => import(pathToFileURL(APP + f).href);
const I18n = await imp('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(APP + 'lang/en.json', 'utf8')) });
const { Engine } = await imp('commands.js');
const { Doc } = await imp('doc.js');
await imp('boxjoint-cmd.js');
{
  const d = new Doc();
  const log = [];
  const host = { headless: true, cursor: { x: 0, y: 0 }, selection: new Set(), shift: false, print: (s) => log.push(s), prompt: () => {}, setSelection: () => {}, preview: () => {}, pickAt: () => null, pickWindow: () => [], zoomExtents: () => {}, zoomWindow: () => {} };
  const eng = new Engine(d, host);
  const tick = () => new Promise((res) => setTimeout(res, 0));
  const type = async (...lines) => { for (const x of lines) { eng.text(x); await tick(); } };
  const all = () => [...d.entities.values()];
  await type('-BOXJOINT', '0,0');
  const polys = all().filter((e) => e.type === 'poly'), texts = all().filter((e) => e.type === 'text');
  ok(polys.length === 6 && polys.every((e) => e.closed && e.layer === 'BOX'), 'six closed polylines on layer BOX', String(polys.length) + ' ' + log.join(' / '));
  ok(texts.length === 6 && texts.every((e) => e.layer === 'BOX-TEXT') && texts.some((e) => e.s === 'Front'), 'each panel named on BOX-TEXT');
  d.undo();
  ok(all().length === 0, 'one Undo removes the box', String(all().length));
  await type('-BOXJOINT', 'W', '120', 'TY', 'O', 'FI', 'L', 'K', '0.2', 'T', '4', 'F', '10', 'D', '70', 'H', '50', '0,0');
  ok(all().filter((e) => e.type === 'poly').length === 5 && log.some((s) => s.includes('120 × 70 × 50')), 'options: width, open top, fit, kerf, thickness, finger, depth, height', log.slice(-4).join(' / '));
  ok(eng.boxKept?.spec.width === 120 && eng.boxKept.spec.kind === 'open' && eng.boxKept.spec.fit === 'loose', 'the values are remembered');
  d.undo();
  await type('-BOXJOINT', 'M', 'TY', 'S', '0,0');
  ok(all().filter((e) => e.type === 'poly').length === 7, 'sliding lid, inside sizes: six outlines and the back slot', String(all().length));
  d.undo();
  log.length = 0;
  await type('-BOXJOINT', 'M', 'T', '18', '0,0');
  ok(all().length === 0 && log.some((s) => s.includes('quarter')), 'a refused box says why and draws nothing', log.join(' / '));
  eng.cancel?.();
}
{
  const Cmd = await imp('boxjoint-cmd.js');
  const inch = { meta: { units: 'inches', lunits: 2 } };
  const s0 = Cmd.startSpec(inch, null);
  ok(s0.width === 4 && s0.thickness === 0.125 && B.boxPanels(s0, 25.4).ok, 'an inch drawing starts with inch values that make a box');
  const s1 = Cmd.startSpec(inch, { mm: 1, spec: { ...B.defaultSpec() } });
  ok(near(s1.width, 100 / 25.4) && near(s1.thickness, 3 / 25.4), 'values kept from a millimeter drawing are converted');
}

console.log(`boxjoint-test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

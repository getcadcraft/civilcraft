/* SPDX-License-Identifier: Apache-2.0 */
// VX.5f (polish): text on a path (layout math, one object, the select tool, following the path), the ellipse from the center with exact numbers,
// dash presets that scale with the stroke width, the bar's opacity for texts.
import { ok, near, done } from './h.mjs';
import { load, addonPath } from './stub.mjs';
import { pathToFileURL } from 'node:url';

const mod = (p) => import(pathToFileURL(addonPath('lib/' + p)).href);
const G = await mod('geom.js'), PT = await mod('type/pathtext.js'), SH = await mod('shapes.js'), DA = await mod('appearance/dash.js'), M = await mod('type/metrics.js');
const { P, ellipse, polyline } = G;
M.resetMeasure(true);   // the Helvetica table, so the numbers below do not depend on a font

// ---------------------------------------------------------------- the ellipse tool from the center (the "85 percent" report was a stale view in the test, not the tool)
{
  const a = P(90, 66);
  for (const r of [21, 36, 42]) {
    const e = SH.ellipseFrom(a, P(a.x + r, a.y + r), { alt: true }), b = G.bbox([e]);
    ok(near(b.w, 2 * r, 1e-9) && near(b.h, 2 * r, 1e-9) && near(b.cx, 90, 1e-9) && near(b.cy, 66, 1e-9), `Alt-ellipse dragged to a corner at ${r}: a circle of radius ${r} about the press`, JSON.stringify([b.w, b.h]));
  }
  const c = SH.ellipseFrom(a, P(a.x + 42, a.y + 10), { alt: true, shift: true }), bc = G.bbox([c]);
  ok(near(bc.w, 84, 1e-9) && near(bc.h, 84, 1e-9), 'Alt + Shift: a circle of radius = the larger drag');
  const plain = G.bbox([SH.ellipseFrom(a, P(a.x + 42, a.y + 42))]);
  ok(near(plain.w, 42, 1e-9) && near(plain.cx, 111, 1e-9), 'without Alt the press is a corner of the box');
}

// ---------------------------------------------------------------- layout math
const R = 40, circle = ellipse(0, 0, R, R), H = 4;
const widths = (s, o = {}) => [...s].map((ch) => M.advance(ch) / 1000 * H * M.emOf('') * (o.wf || 1));
const arc = (r, d) => ({ x: r * Math.sin(d / r), y: r * Math.cos(d / r) });   // a point at arc distance d clockwise from the top of a circle
{
  const word = 'HELLO', w = widths(word), T = w.reduce((a, b) => a + b, 0);
  const l = PT.layoutPathText(circle, word, { h: H });
  ok(l.reverse && l.closed && near(l.u, 0.25, 1e-9), 'a circle, outside: read clockwise (the path is drawn counterclockwise, so it is reversed); the anchor is the top = 25 percent', JSON.stringify([l.reverse, l.u]));
  ok(near(l.anchor.x, 0, 1e-6) && near(l.anchor.y, R, 1e-6), 'the anchor is the top of the circle');
  let at = -T / 2, ok1 = true, ok2 = true;
  l.glyphs.forEach((g, i) => {
    const mid = at + w[i] / 2, want = arc(R, mid), phi = mid / R;
    if (Math.hypot(g.x - want.x, g.y - want.y) > 0.06) ok1 = false;
    if (Math.abs(g.rot - -phi) > 0.01) ok2 = false;
    at += w[i];
  });
  ok(ok1, 'centered at the top: every letter at its arc distance from the top (within 0.06 mm)', JSON.stringify(l.glyphs.map((g) => [g.x.toFixed(2), g.y.toFixed(2)])));
  ok(ok2, 'and turned as the path turns (clockwise: the angle is minus the arc over the radius)', JSON.stringify(l.glyphs.map((g) => +g.rot.toFixed(3))));
  ok(l.glyphs.every((g, i) => i === 0 || g.x > l.glyphs[i - 1].x), 'reading left to right');
  ok(Math.abs(l.glyphs[2].x) < 0.5 && Math.abs(l.glyphs[2].rot) < 0.1 && l.glyphs[0].x < -5 && l.glyphs[4].x > 5, 'centered: the middle letter is at the top, upright, the first and last on either side');
}
{
  const l = PT.layoutPathText(circle, 'ROUND', { h: H, side: 'inside' });
  ok(!l.reverse && near(l.u, 0.75, 1e-9) && near(l.anchor.y, -R, 1e-6), 'inside: read counterclockwise, anchored at the bottom (75 percent)', JSON.stringify([l.reverse, l.u]));
  ok(l.glyphs.every((g, i) => i === 0 || g.x > l.glyphs[i - 1].x), 'inside, it reads left to right at the bottom');
  ok(Math.abs(l.glyphs[2].rot) < 0.1 && l.glyphs.every((g) => near(Math.hypot(g.x, g.y), R, 2e-3)), 'upright at the bottom, standing on the circle (their tops point to the center)');
  const w = widths('ROUND');
  ok(l.glyphs[0].rot < 0 && l.glyphs[4].rot > 0 && near(l.glyphs[0].rot, -(Math.PI / 2 - Math.atan2(l.glyphs[0].y, l.glyphs[0].x)) * 0 + l.glyphs[0].rot) && w.length === 5, 'tilts the other way from the outside');
}
{
  const l0 = PT.layoutPathText(circle, 'AB', { h: H, align: 'center', u: 0 });
  ok(near(l0.anchor.x, R, 1e-6) && near(l0.anchor.y, 0, 1e-6), 'a typed start of 0 percent is the path\'s first point (3 o\'clock)');
  ok(Math.abs(l0.glyphs[0].rot + Math.PI / 2) < 0.2 && l0.glyphs[0].y > 0 && l0.glyphs[1].y < 0, 'there the clockwise text runs downward');
  const s = PT.layoutPathText(circle, 'AB', { h: H, align: 'start' }), e = PT.layoutPathText(circle, 'AB', { h: H, align: 'end' }), c = PT.layoutPathText(circle, 'AB', { h: H });
  ok(s.glyphs[0].x > -0.5 && e.glyphs[1].x < 0.5 && c.glyphs[0].x < 0 && c.glyphs[1].x > 0, 'start: begins at the top; end: finishes at the top; center: straddles it');
  const g1 = PT.layoutPathText(circle, 'AB', { h: H, spacing: 0 }), g2 = PT.layoutPathText(circle, 'AB', { h: H, spacing: 50 });
  const d1 = Math.hypot(g1.glyphs[1].x - g1.glyphs[0].x, g1.glyphs[1].y - g1.glyphs[0].y), d2 = Math.hypot(g2.glyphs[1].x - g2.glyphs[0].x, g2.glyphs[1].y - g2.glyphs[0].y);
  ok(near(d2 - d1, 0.5 * H, 0.01), 'letter spacing of 50 percent adds half the text height between letters', String(d2 - d1));
}
{
  // an open arc: the upper half of a circle, drawn from the left over the top to the right (clockwise), and the same drawn the other way
  const half = (cw) => {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI - (Math.PI * i) / 12; pts.push(P(R * Math.cos(a), R * Math.sin(a))); }
    const path = cw ? pts : pts.slice().reverse();
    return { closed: false, smooth: path.map(() => false), pts: path.flatMap((p, i) => (i === 0 ? [p] : [p, p, p])).slice(0, 1 + 3 * (path.length - 1)) };
  };
  const mk = (cw) => { const s = polyline(half(cw).pts.filter((_, i) => i % 3 === 0), false); return s; };
  const a = PT.layoutPathText(mk(true), 'ARCH', { h: H, align: 'center' }), b = PT.layoutPathText(mk(false), 'ARCH', { h: H, align: 'center' });
  ok(!a.reverse && b.reverse, 'an arch drawn right to left is walked the other way, so the text still reads left to right');
  ok(a.glyphs.every((g, i) => i === 0 || g.x > a.glyphs[i - 1].x) && b.glyphs.every((g, i) => i === 0 || g.x > b.glyphs[i - 1].x), 'left to right on both');
  ok(a.glyphs.every((g) => g.y > 30) && Math.abs(a.glyphs[1].x + a.glyphs[2].x) < 1, 'centered on the middle of the arc, on its top (the convex side = outside)');
  const inn = PT.layoutPathText(mk(true), 'ARCH', { h: H, align: 'center', side: 'inside' });
  ok(inn.reverse && inn.glyphs[0].x > inn.glyphs[3].x, 'inside, the same arch is walked from the right, so the letters stand on its underside upside down (their tops toward the center)');
  const st = PT.layoutPathText(mk(true), 'AR', { h: H, align: 'start' }), en = PT.layoutPathText(mk(true), 'AR', { h: H, align: 'end' });
  ok(st.glyphs[0].x < -R + 4 && en.glyphs[1].x > R - 4, 'start and end alignment sit at the two ends of an open path');
}
{
  const line = polyline([P(0, 0), P(100, 0)], false), back = polyline([P(100, 0), P(0, 0)], false);
  const a = PT.layoutPathText(line, 'Hi', { h: 10, align: 'start', side: 'outside' }), b = PT.layoutPathText(back, 'Hi', { h: 10, align: 'start' });
  ok(!a.reverse && b.reverse && near(a.glyphs[0].x, b.glyphs[0].x, 1e-9) && a.glyphs[0].rot === 0, 'a straight path drawn right to left is read left to right');
  const w = widths('Hi').map((x) => x * 10 / H);
  ok(near(a.glyphs[0].x, w[0] / 2, 1e-9) && near(a.glyphs[1].x, w[0] + w[1] / 2, 1e-9), 'start: the first letter begins at the first point');
  const e = PT.layoutPathText(line, 'Hi', { h: 10, align: 'end' });
  ok(near(e.glyphs[1].x + w[1] / 2, 100, 1e-9) && near(e.u, 1, 1e-12), 'end: the last letter ends at the last point (anchor 100 percent)');
  const at = PT.layoutPathText(line, 'Hi', { h: 10, align: 'center', u: 0.3 });
  ok(near((at.glyphs[0].x - w[0] / 2 + at.glyphs[1].x + w[1] / 2) / 2, 30, 1e-6), 'a typed start of 30 percent centers the text there');
  const inn = PT.layoutPathText(line, 'Hi', { h: 10, side: 'inside' });
  ok(inn.glyphs[0].y < 0 && inn.glyphs[0].rot === 0, 'inside a straight path = below it, upright');
  const far = PT.layoutPathText(line, 'Hello world, this is far too long for the path', { h: 10 });
  ok(far.dropped > 0 && far.glyphs.every((g) => g.x < 100), 'letters past the end of an open path are dropped and counted');
}
{
  const p = PT.projectOnPath(circle, P(0, 55));
  ok(near(p.u, 0.25, 1e-3) && near(p.point.y, R, 1e-2), 'the nearest point of a circle to a point above it is its top, 25 percent', JSON.stringify(p));
  const q = PT.projectOnPath(polyline([P(0, 0), P(100, 0)], false), P(40, 7));
  ok(near(q.u, 0.4, 1e-9) && near(q.dist, 7, 1e-9), 'and of a line: where the marker lands when it is dragged');
}

// ---------------------------------------------------------------- a text on a path is one object (the stub add-on)
const { api, doc } = await load();
api.storage.set('smartGuides', false);   // (the picture is 1 unit to 1 pixel here, so a handle is 7 units wide)
const ctx = api.ctx, steps = () => doc.history.length;
const objs = () => ctx.allObjects(doc);
const ring = ctx.make(doc, 'VSELLIPSE', ctx.styled([ellipse(200, 200, 40, 40)], { kind: 'ellipse' }));
const ringKey = ctx.allObjects(doc)[0].key;
const s0 = steps();
await api.commands.run('VSTEXTPATH', [ring.map((e) => e.id), 'HAND DRAWN', 4, 'C', 'O', 'auto', 0]);
const tps = ctx.pathTexts(doc);
ok(tps.length === 1 && tps[0].ids.length === 9 && steps() === s0 + 1, 'VSTEXTPATH: one text on a path (nine letters, the space is not one), one undo step', JSON.stringify([tps.length, tps[0]?.ids.length]));
const tp = tps[0];
ok(tp.rec.p === ringKey && tp.rec.al === 'center' && tp.rec.sd === 'outside' && tp.rec.u === null && tp.rec.s === 'HAND DRAWN', 'the record keeps the words, the alignment, the side and the link to the ring');
ok(new Set(tp.ids.map((id) => JSON.stringify(doc.get(id).xd.CADCRAFT_GROUP))).size === 1, 'the letters are in one group');
ok(api.selection().length === 9 && ctx.selected().length === 0 && ctx.selectedPathTexts(doc).length === 1, 'the letters are the selection, and they are one text on a path');
const first = () => ctx.pathTexts(doc)[0];
const xs = () => first().ids.map((id) => doc.get(id).x);
ok(xs().every((x, i, a) => i === 0 || x > a[i - 1]) && doc.get(first().ids[0]).y > 200 + 30, 'on the top of the ring, reading left to right');

// the select tool: a click picks the whole word; a drag moves it as one; scale and turn work; one undo step each
api.select([]);
const top = { x: 191.5, y: 241 };   // inside a letter, clear of the box's handles
api.drive('select', [{ type: 'down', ...top }, { type: 'up', ...top }]);
ok(api.selection().length === 9 && ctx.selectedPathTexts(doc).length === 1, 'select tool: a click on the letters selects the whole text on a path');
// Alt-drag copies it as a new text
{
  api.select(first().ids);
  api.drive('select', [{ type: 'down', ...top, alt: true }, { type: 'move', x: top.x + 80, y: top.y, alt: true }, { type: 'up', x: top.x + 80, y: top.y, alt: true }]);
  ok(ctx.pathTexts(doc).length === 2 && new Set(ctx.pathTexts(doc).map((t) => t.key)).size === 2, 'Alt-drag leaves the original and makes a second text on a path with its own key', String(ctx.pathTexts(doc).length));
  const copy = ctx.pathTexts(doc).find((t) => t.key !== first().key);
  ok(copy && copy.ids.length === 9 && copy.rec.p === '' && copy.ids.every((id) => !first().ids.includes(id)), 'the copy has its own nine letters and no link');
  for (const t of ctx.pathTexts(doc).slice(1)) doc.change('ERASE', () => t.ids.forEach((id) => doc.remove(id)));
  api.select(first().ids);
}
const before = xs(), n0 = steps();
api.drive('select', [{ type: 'down', ...top }, { type: 'move', x: top.x + 30, y: top.y - 10 }, { type: 'up', x: top.x + 30, y: top.y - 10 }]);
const after = xs();
ok(steps() === n0 + 1 && after.every((x, i) => near(x - before[i], 30, 1e-6)), 'a drag moves every letter by the same amount, in ONE undo step', JSON.stringify([steps() - n0, after[0] - before[0]]));
ok(first().rec.p === '' && ctx.pathTexts(doc).length === 1 && api.selection().length === 9, 'moved alone it keeps its own path and lets go of the ring (the link is cleared); it stays one text');
{
  const b = ctx.pathTextObjects(doc)[0], box = ctx.boxOf([b]);
  // scale by the top-right handle: the size scales with the path
  const h0 = first().rec.h, w0 = box.w;
  api.drive('select', [{ type: 'down', x: box.x1, y: box.y1 }, { type: 'move', x: box.x1 + box.w, y: box.y1 + box.h }, { type: 'up', x: box.x1 + box.w, y: box.y1 + box.h }]);
  const k = first().rec.h / h0;
  ok(k > 1.2 && steps() === n0 + 2, 'dragging a handle scales the text with its path (the size grew about ' + k.toFixed(2) + 'x), one undo step', String(k));
  ok(ctx.boxOf(ctx.pathTextObjects(doc)).w > w0 * 1.2, 'and its box grew');
}
{
  const b = ctx.boxOf(ctx.pathTextObjects(doc)), c = { x: b.cx, y: b.cy }, was = doc.get(first().ids[0]);
  const corner = { x: b.x1 + 6, y: b.y1 + 6 };
  api.drive('select', [{ type: 'down', ...corner }, { type: 'move', x: c.x - (corner.y - c.y), y: c.y + (corner.x - c.x) }, { type: 'up', x: c.x - (corner.y - c.y), y: c.y + (corner.x - c.x) }]);
  const now = doc.get(first().ids[0]);
  ok(Math.abs(now.rot - was.rot) > 0.3 && steps() === n0 + 3, 'dragging outside a corner turns the whole text, one undo step', String(now.rot - was.rot));
}
// words, font and size re-lay it out; the same letters are updated in place when only the size changes
{
  const t = first(), idsBefore = t.ids.slice();
  api.select(t.ids);
  const n = steps();
  ctx.setTextStyle({ size: 6 });
  ok(steps() === n + 1 && first().rec.h === 6 && first().ids.join() === idsBefore.join() && first().ids.every((id) => doc.get(id).h === 6), 'the size: every letter, one step, the same letters');
  ctx.setTextStyle({ font: 'Georgia' });
  ok(first().ids.every((id) => doc.get(id).font === 'Georgia') && first().rec.f === 'Georgia', 'the font reaches every letter and the record');
  ctx.setTextStyle({ bold: true });
  ok(first().ids.every((id) => /\|b1\|/.test(doc.get(id).mt || '')) && first().rec.b === 1, 'bold is kept on every letter');
  api.select(first().ids);
  await api.commands.run('VSTEXTPATHEDIT', ['HELLO', 'C', 'O', 'auto', 0]);
  ok(first().rec.s === 'HELLO' && first().ids.length === 5 && ctx.pathTexts(doc).length === 1 && doc.get(first().ids[0]).s === 'H', 'VSTEXTPATHEDIT: the words change and the letters are laid out again (five now)');
  ok(api.selection().length === 5, 'and the new letters are selected');
  ctx.setTextStyle({ pathSide: 'inside' }); ctx.setTextStyle({ pathStart: 0.5 }); ctx.setTextStyle({ pathSpacing: 20 }); ctx.setTextStyle({ align: 'left' });
  const r = first().rec;
  ok(r.sd === 'inside' && r.u === 0.5 && r.sp === 20 && r.al === 'start', 'side, start percent, spacing and alignment (the bar\'s fields) change the record');
}

// the ring is edited by the add-on's tools: the text follows
{
  const t = first();
  doc.change('x', () => {});   // a fresh text linked to the ring (the earlier one let go of it when it was moved)
  const ids = ctx.textOnPath(doc, ctx.allObjects(doc).find((o) => o.key === ringKey).subs[0], 'FOLLOW', { h: 4, link: ringKey });
  const link = ctx.pathTexts(doc).find((x) => x.ids[0] === ids[0]);
  const where = link.ids.map((id) => doc.get(id).y);
  const ringObj = ctx.allObjects(doc).find((o) => o.key === ringKey);
  const n = steps();
  api.select(ringObj.ids);
  api.drive('select', [{ type: 'down', x: 171.7, y: 171.7 }, { type: 'move', x: 171.7, y: 221.7 }, { type: 'up', x: 171.7, y: 221.7 }]);
  const moved = ctx.pathTexts(doc).find((x) => x.ids[0] === ids[0]) || ctx.pathTexts(doc).find((x) => x.rec.s === 'FOLLOW');
  ok(steps() === n + 1, 'moving the ring with the select tool is one undo step (the text moved in the same step)', String(steps() - n));
  ok(moved && moved.ids.map((id) => doc.get(id).y).every((y, i) => near(y - where[i], 50, 1e-6)), 'the text on the ring followed it (every letter moved 50 up)', JSON.stringify(moved?.ids.map((id) => doc.get(id).y.toFixed(1))));
  void t;
}

// a layer move takes the whole word
{
  const t = ctx.pathTexts(doc).find((x) => x.rec.s === 'FOLLOW');
  doc.setLayer('Text', { color: 3 });
  api.select(t.ids);
  api.layers.move([t.ids[0]], 'Text', { groups: true });
  ok(t.ids.every((id) => doc.get(id).layer === 'Text'), 'a layer move of one letter takes the whole text');
}

// the bar's opacity for texts
{
  const t = ctx.pathTexts(doc)[0];
  api.select(t.ids);
  const look = ctx.look();
  ok(look.opacity === 100 && ctx.appearanceOf().opacity === 100 && ctx.appearanceOf().count > 0, 'a selected text shows opacity 100, not an empty field', JSON.stringify(look));
  ctx.setOpacity(60);
  ok(t.ids.every((id) => doc.get(id).tr === 40) && ctx.look().opacity === 60, 'and 60 when set');
  api.select([t.ids[0], ctx.allObjects(doc)[0].ids[0]]);
  ok(ctx.look().opacity !== null, 'a mixed selection of a text and a vector object still gives the field a value');
}

// ---------------------------------------------------------------- dash presets scale with the stroke width
{
  const d = (id, lw, units) => DA.strokeOptions({ dp: id, lw, units });
  ok(d('dashed', 2).dash.join() === '12,6' && d('dashed', 0.8).dash.join() === '4.8,2.4', 'dashed = 6 widths of dash and 3 of gap: 12 and 6 mm at 2 mm, 4.8 and 2.4 at 0.8 mm');
  ok(d('dotted', 2).dash.join() === '0,6' && d('dashdot', 1).dash.join() === '6,3,0,3' && d('center', 1).dash.join() === '12,3,3,3' && d('short', 2).dash.join() === '6,3', 'dotted, dash-dot, center and short scale the same way');
  ok(d('dashed', 0.05).dash.join() === '1.5,0.75', 'a hairline still gets visible dashes (the width counts as at least 0.25 mm)');
  const m = d('dashed', 2), mm = { mmPerUnit: 1, metric: true };
  ok(near(DA.ltsFor(m.dash, 'DASHED', mm), 18 / 19.05, 1e-3) && near(m.lts, 18 / 19.05, 1e-3), 'on screen the app\'s linetype is scaled to that period (18 mm / 19.05 mm)', String(m.lts));
  ok(near(DA.ltsFor(m.dash, 'DASHED', { mmPerUnit: 25.4, metric: false }), 18 / 25.4 / 0.75, 1e-3), 'in an inches drawing the period is counted in inches');
  ok(DA.fitOptions({ dp: 'dashed', dash: [1.5, 0.75], lt: 'DASHED', lts: 0.1 }, 3).dash.join() === '18,9', 'fitOptions: a preset follows a new width');
  ok(DA.fitOptions({ dp: 'custom', dash: [4, 2] }, 3).dash.join() === '4,2', 'a typed dash does not follow the width');
  const ro = ctx.make(doc, 'VSRECT', ctx.styled([G.rect(0, 0, 50, 20)], { kind: 'rect', stroke: '#112233', lw: 0.5 }));
  api.select(ro.map((e) => e.id));
  ctx.setStroke({ dp: 'dashed' });
  const sp = (o) => doc.get(o.ids.find((i) => doc.get(i).type === 'spline'));
  let o2 = ctx.selected()[0];
  ok(sp(o2).lt === 'DASHED' && near(sp(o2).lts, 4.5 / 19.05, 1e-2) && o2.sx.dash.join() === '3,1.5', 'a preset on a 0.5 mm line: the record has 3 mm and 1.5 mm, the stroke the scaled linetype', JSON.stringify(o2.sx));
  ctx.setWidth(2);
  o2 = ctx.selected()[0];
  ok(o2.sx.dp === 'dashed' && o2.sx.dash.join() === '12,6' && near(sp(o2).lts, 18 / 19.05, 1e-2), 'changing the width later rescales the dashes (12 mm and 6 mm at 2 mm)', JSON.stringify(o2.sx));
}

// Convert text to outlines (api.text.outlines, API 1.8): one step, the text is replaced by one filled object
{
  const t0 = ctx.allObjects(doc).length, id = doc.add ? null : null;
  void id;
  let tid = null;
  doc.change('x', () => { tid = doc.add({ type: 'text', x: 10, y: 10, h: 5, rot: 0, s: 'A', ha: 'left', va: 'baseline', color: '#336699', layer: '0' }).id; });
  api.select([tid]);
  api.text = { outlines: async () => [{ points: [{ x: 10, y: 10 }, { x: 14, y: 10 }, { x: 12, y: 15 }], closed: true, fill: true }] };
  const n = steps();
  await api.commands.run('VSOUTLINETEXT', []);
  ok(steps() === n + 1 && !doc.get(tid) && ctx.allObjects(doc).length === t0 + 1, 'Convert text to outlines: the text is gone, one filled object stands in its place, one undo step');
  ok(ctx.selected()[0]?.fill === '#336699', 'and it keeps the text color');
  delete api.text;
}
// Texts in the export (api.text.outlines): written as filled letter shapes; without the call the export is as before
{
  let tid = null;
  doc.change('x', () => { tid = doc.add({ type: 'text', x: 300, y: 300, h: 5, rot: 0, s: 'Q', ha: 'left', va: 'baseline', color: '#aa2200', layer: '0' }).id; });
  const before = await api.exporter.write(doc);
  ok(!/aa2200/i.test(before), 'without api.text.outlines the export leaves texts out, as before');
  api.text = { outlines: async () => [{ points: [{ x: 300, y: 300 }, { x: 304, y: 300 }, { x: 302, y: 305 }], closed: true, fill: true }] };
  const after = await api.exporter.write(doc);
  ok(/aa2200/i.test(after) && /<path/.test(after), 'with it, the text is written as a filled path in its color');
  delete api.text;
}
done();

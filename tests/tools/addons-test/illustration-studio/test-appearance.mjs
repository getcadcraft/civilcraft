/* SPDX-License-Identifier: Apache-2.0 */
// The appearance lane (VX.5c) in Node: gradient math and stop editing, dashes, arrowheads, swatches, blend and clipping SVG, and the commands against the stub.
import { ok, near, done } from './h.mjs';
import { makeApi, addonPath, makeDoc } from './stub.mjs';
const L = (p) => import(addonPath('lib/' + p));
const GR = await L('appearance/gradient.js'), DA = await L('appearance/dash.js'), AR = await L('appearance/arrows.js'), SW = await L('appearance/swatches.js'), FX = await L('appearance/svgfx.js');
const S = await L('svg.js'), G = await L('geom.js');

// ---- gradient: stops
const two = [{ at: 0, color: '#ff0000' }, { at: 1, color: '#0000ff' }];
ok(GR.normalizeStops([]).length === 2 && GR.normalizeStops([{ at: 0.3, color: '#00ff00' }]).length === 2, 'no stop or one stop = two stops');
ok(GR.normalizeStops([{ at: 1, color: '#000000' }, { at: 0, color: '#ffffff' }])[0].color === '#ffffff', 'stops are put in order');
ok(GR.normalizeStops(Array.from({ length: 30 }, (_, i) => ({ at: i / 30, color: '#123456' }))).length === 16, 'at most 16 stops');
const add = GR.addStop(two, 0.5);
ok(add.stops.length === 3 && add.index === 1 && add.stops[1].color === '#800080', 'a stop added in the middle takes the blended color', JSON.stringify(add));
ok(GR.addStop(GR.normalizeStops(Array.from({ length: 16 }, (_, i) => ({ at: i / 15, color: '#123456' }))), 0.33).index === -1, 'a 17th stop is refused');
const mv = GR.moveStop(add.stops, 1, 1.5);
ok(mv.stops.length === 3 && mv.stops[2].color === '#800080' && mv.stops[2].at === 1 && mv.index === 2, 'moving a stop past the end keeps order and clamps to 1', JSON.stringify(mv));
ok(GR.removeStop(two, 0).length === 2 && GR.removeStop(add.stops, 1).length === 2, 'a stop is removed down to two, never below');
const so = GR.setStop(two, 0, { opacity: 0.5 });
ok(so[0].opacity === 0.5 && GR.setStop(so, 0, { opacity: 1 })[0].opacity === undefined, 'stop opacity set and cleared');
const rv = GR.reverseStops([{ at: 0, color: '#ff0000' }, { at: 0.25, color: '#00ff00' }, { at: 1, color: '#0000ff' }]);
ok(rv[0].color === '#0000ff' && rv[1].at === 0.75 && rv[2].color === '#ff0000', 'reverse flips the order and positions');
ok(GR.colorAt(two, 0.5).color === '#800080' && GR.colorAt(two, -1).color === '#ff0000', 'colorAt blends and clamps');
ok(/^linear-gradient\(90deg, #ff0000 0%, rgba\(0, 0, 255, 0\.5\) 100%\)$/.test(GR.cssGradient([two[0], { ...two[1], opacity: 0.5 }])), 'the stop bar css');
// ---- gradient: axis
const box = { x0: 0, y0: 0, w: 40, h: 20, cx: 20, cy: 10 };
const ax = GR.axisOf({ type: 'linear', angle: 0 }, box);
ok(near(ax.start.x, 0) && near(ax.end.x, 40) && near(ax.start.y, 10), 'a 0 degree axis runs across the box');
const ax2 = GR.axisOf({ type: 'linear', angle: Math.PI / 2 }, box);
ok(near(ax2.start.y, 0, 1e-9) && near(ax2.end.y, 20, 1e-9), 'a 90 degree axis runs bottom to top');
const placed = GR.withAxis({ type: 'linear', stops: two }, { x: 5, y: 5 }, { x: 5, y: 25 });
ok(near(placed.angle, Math.PI / 2) && GR.axisOf(placed, box).end.y === 25, 'a placed axis sets the angle and wins over it');
ok(GR.withAxis({ type: 'radial', stops: two }, { x: 1, y: 1 }, { x: 4, y: 1 }).angle === undefined, 'a radial axis has no angle');
ok(near(GR.projectT({ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } }, { x: 2.5, y: 7 }), 0.25) && GR.stopPoint({ start: { x: 0, y: 0 }, end: { x: 10, y: 0 } }, 0.5).x === 5, 'projectT and stopPoint');
const sn = GR.snapAxis({ x: 0, y: 0 }, { x: 10, y: 1 });
ok(near(Math.atan2(sn.y, sn.x), 0) && near(Math.hypot(sn.x, sn.y), Math.hypot(10, 1)), 'Shift snaps the axis to 15 degree steps');
ok(GR.hitHandle([{ key: 'start', x: 10, y: 10 }, { key: { stop: 1 }, x: 12, y: 10 }], { x: 13, y: 10 }).stop === 1 && GR.hitHandle([{ key: 'end', x: 0, y: 0 }], { x: 50, y: 50 }) === null, 'hitHandle takes the nearest within the tolerance');
ok(GR.newGradient('radial', '#112233').type === 'radial' && GR.newGradient('linear', 'none').stops[0].color === '#000000', 'newGradient');

// ---- dashes, caps, joins
ok(DA.strokeOptions({}) === null && DA.strokeOptions({ cap: 'round', join: 'round', dp: 'solid' }) === null, 'a plain line has no options');
const dp = DA.strokeOptions({ dp: 'dashed', cap: 'square', join: 'bevel' });
ok(dp.lt === 'DASHED' && near(dp.lts, 2.25 / 19.05, 1e-2) && dp.cap === 'square' && dp.join === 'bevel' && dp.dash[0] === 1.5, 'a preset is a linetype of the app (multiples of the default 0.25 mm width)', JSON.stringify(dp));
const cu = DA.strokeOptions({ dp: 'custom', dash: [4, 2] });
ok(cu.lt === 'DASHED' && near(cu.lts, 6 / 19.05, 1e-2) && cu.dash.join() === '4,2', 'a custom pattern keeps its period on screen and its exact dash and gap', JSON.stringify(cu));
ok(DA.strokeOptions({ dp: 'custom', dash: [0, 3] }).lt === 'DOT' && DA.strokeOptions({ dp: 'custom', dash: [-1, 3] }) === null, 'a dash of 0 is a dot; a negative one is nothing');
ok(DA.svgStrokeAttrs({ cap: 'round', join: 'bevel', dash: [4, 2] }, 1) === ' stroke-linecap="round" stroke-linejoin="bevel" stroke-dasharray="4 2"', 'svg stroke attributes');
ok(DA.svgStrokeAttrs({ dash: [4, 2] }, 2) === ' stroke-dasharray="2 1"' && DA.svgStrokeAttrs(null) === '', 'dash lengths follow the unit');
const rs = DA.readStrokeProps({ 'stroke-linecap': 'square', 'stroke-linejoin': 'miter', 'stroke-dasharray': '3,1' }, 2);
ok(rs.cap === 'square' && rs.dash.join() === '6,2' && rs.dp === 'custom' && DA.readStrokeProps({ 'stroke-dasharray': 'none' }) === null, 'svg stroke properties read');
// ---- arrowheads
const line = G.polyline([G.P(0, 0), G.P(10, 0)], false);
const ends = AR.endsOf([line]);
ok(near(ends.end.dir.x, 1) && near(ends.start.dir.x, -1) && AR.endsOf([G.rect(0, 0, 5, 5)]) === null, 'path ends point away from the path; a closed path has none');
for (const kind of AR.ARROWS.filter((k) => k !== 'none')) {
  const g = AR.headGeometry(kind, ends.end.p, ends.end.dir, 3);
  ok(g && g.subs.length === 1 && g.filled === AR.FILLED[kind], 'a ' + kind + ' head is geometry (filled: ' + AR.FILLED[kind] + ')');
}
ok(AR.headGeometry('none', ends.end.p, ends.end.dir, 3) === null && AR.headSize(1, 1) > AR.headSize(0.25, 1), 'no head for none; heads grow with the stroke');
const tri = AR.headGeometry('arrow', G.P(10, 0), G.P(1, 0), 3).subs[0].pts;
ok(near(tri[0].x, 10) && tri.some((p) => near(p.x, 7)), 'the arrow tip sits on the end, its base is one head length back');
// ---- swatches
ok(SW.addColor(['#000000'], '#FF0000').join() === '#000000,#ff0000' && SW.addColor(['#ff0000'], '#ff0000').length === 1 && SW.addColor([], 'red').length === 0, 'addColor once, hex only');
ok(SW.removeColor(['#ff0000', '#00ff00'], '#FF0000').join() === '#00ff00', 'removeColor');
ok(SW.pushRecent(['#111111', '#222222'], '#222222').join() === '#222222,#111111' && SW.pushRecent(Array.from({ length: 12 }, (_, i) => '#0000' + String(10 + i)), '#abcdef').length === 12, 'recent colors: newest first, once, twelve');
ok(SW.drawingKey('A') !== SW.drawingKey('B'), 'drawings have their own swatch key');
// ---- svg: blend, options, clipping masks
ok(FX.blendAttr('multiply') === ' style="mix-blend-mode:multiply"' && FX.blendAttr('normal') === '' && FX.cleanBlend('nope') === null, 'blendAttr');
const r1 = G.rect(0, 0, 10, 10), r2 = G.rect(2, 2, 6, 6), big = G.rect(-5, -5, 20, 20);
const shapes = [
  { subs: [r1], fill: '#ff0000', stroke: '#000000', width: 0.5, opacity: 1, blend: 'multiply', sx: { cap: 'square', join: 'bevel', dash: [4, 2] } },
  { subs: [big], fill: '#000000', stroke: 'none', width: 0, opacity: 1, clip: { m: 'M1', r: 's' } },
  { subs: [r2], fill: '#00ff00', stroke: 'none', width: 0, opacity: 1, clip: { m: 'M1', r: 'm' } },
];
const text = S.writeSvg(shapes, 1);
ok(/mix-blend-mode:multiply/.test(text) && /stroke-linecap="square"/.test(text) && /stroke-dasharray="4 2"/.test(text), 'the writer writes blend, caps, joins and dashes');
ok((text.match(/<clipPath/g) || []).length === 1 && /<g clip-path="url\(#cp1\)">/.test(text), 'a mask becomes a clipPath and a group that points at it');
const rd = S.readSvg(text);
ok(rd.shapes[0].blend === 'multiply' && rd.shapes[0].sx.cap === 'square' && rd.shapes[0].sx.join === 'bevel' && rd.shapes[0].sx.dash.join() === '4,2', 'the reader gets blend, cap, join and dash back', JSON.stringify(rd.shapes[0]));
ok(rd.shapes.length === 2 && rd.shapes[1].clip?.r === 'm' && rd.clips?.length === 1 && rd.clips[0].subs.length === 1, 'the reader gets the mask: one member and one clipping shape', JSON.stringify([rd.shapes.length, rd.clips?.length]));
ok(near(G.bbox(rd.clips[0].subs).w, 25, 1e-3), 'the clipping shape keeps its size');
const plain = S.writeSvg([{ subs: [r1], fill: '#ff0000', stroke: 'none', width: 0, opacity: 1 }], 1);
ok(!/clipPath|mix-blend|linecap/.test(plain), 'an ordinary drawing writes as before');
const nest = FX.clipTree([
  { clip: { m: 'A', r: 's' } }, { clip: { m: 'B', r: 's', p: 'A' } }, { clip: { m: 'B', r: 'm', p: 'A' } }, { clip: { m: 'A', r: 'm' } }, {},
]);
ok(nest.length === 2 && nest[0].mask === 'A' && nest[0].items.some((n) => n.mask === 'B') && nest[1].i === 4, 'clipTree nests a mask in its parent', JSON.stringify(nest));
const bad = FX.clipTree([{ clip: { m: 'Z', r: 'm' } }, { clip: { m: 'Y', r: 's' } }]);
ok(bad.length === 2 && bad.every((n) => n.i !== undefined), 'a mask with no shape or no member is plain shapes (nothing is lost)');
ok(S.writeSvg([{ subs: [r1], fill: '#000000', stroke: 'none', width: 0, opacity: 1, clip: { m: 'loop', r: 'm', p: 'loop' } }], 1).length > 50, 'a mask that is its own parent does not loop');

// ---- the add-on against the stub: blend and clip calls added to the stub API
function withCalls(api) {
  const doc = api.doc, modes = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'];
  api.blend = {
    modes: () => modes.slice(),
    get: (e) => (e && e.__bm) || 'normal',
    set(x, mode) {
      if (mode && mode !== 'normal' && !modes.includes(mode)) throw new Error('mode');
      const e = typeof x === 'object' ? x : doc.get(x), next = { ...e };
      if (mode && mode !== 'normal') next.__bm = mode; else delete next.__bm;
      return e.id !== undefined && doc.get(e.id) ? doc.update(e.id, next) : next;
    },
  };
  const masks = new Map();
  let n = 0;
  const rows = (id, role) => [[1000, id], [1070, role], [1070, 0]];
  api.clip = {
    make(shapeId, memberIds) {
      if (!doc.get(shapeId)) throw new Error('clip.make: no object');
      const id = 'CM' + (++n), set = new Set(memberIds);
      masks.set(id, { id, shape: shapeId, members: [...set] });
      doc.update(shapeId, { ...doc.get(shapeId), xd: { ...(doc.get(shapeId).xd || {}), CADCRAFT_CLIP: rows(id, 1) } });
      for (const m of set) doc.update(m, { ...doc.get(m), xd: { ...(doc.get(m).xd || {}), CADCRAFT_CLIP: rows(id, 0) } });
      return id;
    },
    of(id) {   // from the entities' own rows, as the app does
      const rowsOf = (e) => e?.xd?.CADCRAFT_CLIP, mine = masks.has(id) ? id : rowsOf(doc.get(id))?.[0]?.[1];
      if (!mine || !masks.has(mine)) return null;
      const all = [...doc.entities.values()].filter((e) => rowsOf(e)?.[0]?.[1] === mine);
      const shapes = all.filter((e) => rowsOf(e)[1][1] === 1).map((e) => e.id);
      return { mask: mine, shape: shapes[0], shapes, members: all.filter((e) => rowsOf(e)[1][1] === 0).map((e) => e.id), showShape: false, parent: null, depth: 0 };
    },
    release(ref) {
      const o = api.clip.of(ref);
      if (!o) return [];
      for (const id of [...o.shapes, ...o.members]) { const e = doc.get(id); const xd = { ...(e.xd || {}) }; delete xd.CADCRAFT_CLIP; doc.update(id, { ...e, xd }); }
      masks.delete(o.mask);
      return [...o.shapes, ...o.members];
    },
    list: () => [...masks.keys()],
    edit(id) { api.clipEditing = id; },
  };
  api.masks = masks;
  api.fills.gradient = { get: (e) => (e.__grad ? structuredClone(e.__grad) : null), set(e, spec) { const x = { ...e }; if (spec) x.__grad = structuredClone(spec); else delete x.__grad; return x; } };   // the stub's keeps no placed axis
  return api;
}
const api = withCalls(makeApi());
const main = await import(addonPath('main.js') + '?appearance');
main.activate(api);
const { doc, ctx } = { doc: api.doc, ctx: api.ctx };
const objects = () => ctx.allObjects(doc);
const startTool = (id, cmd) => api.commands.run(cmd);
const drag = (id, a, b, mods = {}) => api.drive(id, [{ type: 'down', ...a, ...mods }, { type: 'move', ...b, ...mods }, { type: 'up', ...b, ...mods }]);
const ALL = ['VSGRADIENTTOOL', 'VSBLEND', 'VSDASH', 'VSARROW', 'VSCLIPMAKE', 'VSCLIPRELEASE', 'VSCLIPEDIT', 'VSCOPYLOOK', 'VSPASTELOOK', 'VSSWAPCOLORS', 'VSDEFAULTCOLORS', 'VSSWAPFOCUS', 'VSSWATCHADD'];
ok(ALL.every((c) => api.handlers.has(c)), 'every new command is registered', ALL.filter((c) => !api.handlers.has(c)).join());
ok(api.handlers.has('VSGRADIENT') && api.tools.some((t) => t.spec.id === 'gradient'), 'VSGRADIENT (typed) stays; the gradient tool is a pointer tool');

await startTool('rect', 'VSRECT'); drag('rect', { x: 0, y: 0 }, { x: 40, y: 20 });
await startTool('rect', 'VSRECT'); drag('rect', { x: 100, y: 0 }, { x: 130, y: 30 });
await startTool('rect', 'VSRECT'); drag('rect', { x: 10, y: 5 }, { x: 25, y: 15 });
const [A, B, C] = objects();
const key = (o) => objects().find((x) => x.key === o.key);

// blend
api.select(A.ids);
const h0 = doc.history.length;
ctx.setBlend('multiply');
ok(key(A).blend === 'multiply' && key(A).ids.every((id) => doc.get(id).__bm === 'multiply') && doc.history.length === h0 + 1, 'blend mode: every member has it (api.blend), the record has it, one undo step');
ok(api.data.get(doc.get(key(A).ids[0])).bm === 'multiply', 'the record field bm holds the mode');
api.select([...key(A).ids, ...B.ids]);
ok(ctx.appearanceOf().blend === '\u0000mixed', 'a mixed selection says Mixed');
ctx.setPaint('fill', '#336699', key(A).ids);
ok(key(A).blend === 'multiply', 'restyling keeps the blend mode');
ctx.setBlend('normal'); api.select(key(A).ids); ctx.setBlend('normal');
ok(key(A).blend === null && key(A).ids.every((id) => doc.get(id).__bm === undefined), 'blend normal takes it away');
api.select(B.ids);
await api.commands.run('VSBLEND', [B.ids, 'screen']);
ok(key(B).blend === 'screen', 'VSBLEND typed');
const svgOut = api.exporter.write(doc);
ok(/mix-blend-mode:screen/.test(svgOut), 'the add-on\'s SVG export writes mix-blend-mode');
const back = await api.importer.read({ text: async () => svgOut });
ok(back.entities.some((e) => api.data.get(e)?.bm === 'screen'), 'the SVG import gives the object its bm back');

// stroke options and arrowheads
api.select(C.ids);
ctx.setStroke({ dp: 'dashed', cap: 'square', join: 'bevel' });
ok(key(C).sx.lt === 'DASHED' && key(C).ids.filter((id) => doc.get(id).type === 'spline').every((id) => doc.get(id).lt === 'DASHED' && doc.get(id).lts > 0), 'a dash preset sets the app linetype on the stroke');
ok(key(C).sx.cap === 'square' && /stroke-linecap="square"/.test(api.exporter.write(doc)) && /stroke-dasharray/.test(api.exporter.write(doc)), 'caps, joins and dashes are in the record and in the export');
ctx.setStroke({ dp: 'custom', dash: [6, 3] });
ok(key(C).sx.dash.join() === '6,3' && key(C).sx.cap === 'square', 'a custom dash keeps the other options');
ctx.setStroke({ dp: null, dash: null, cap: null, join: null });
ok(key(C).sx === null && doc.get(key(C).ids.find((id) => doc.get(id).type === 'spline')).lt === undefined, 'back to solid clears everything');
// an open path for arrows
await startTool('line', 'VSLINE'); drag('line', { x: 200, y: 0 }, { x: 260, y: 0 });
const ln = objects().at(-1);
const before = objects().length;
api.select(ln.ids);
ctx.setStroke({ ah: { s: 'circle', e: 'arrow' } });
ok(objects().length === before + 2 && objects().filter((o) => o.sx?.ar === ln.key).length === 2, 'two arrowheads are made as objects');
const heads = objects().filter((o) => o.sx?.ar === ln.key);
ok(heads.every((o) => o.groups.includes(key(ln).own)), 'a head is grouped with its path (shares the path\'s own group)');
const tip = AR.endsOf(key(ln).subs).end.p;
ok(heads.some((o) => G.bbox(o.subs).x1 >= tip.x - 1e-6 && G.bbox(o.subs).x1 <= tip.x + 1e-6), 'the arrow tip is on the end of the path');
ctx.setStroke({ ah: { e: 'none' } });
ok(objects().filter((o) => o.sx?.ar === ln.key).length === 1, 'setting an end to none removes that head');
ctx.setStroke({ ah: { s: 'none' } });
ok(objects().filter((o) => o.sx?.ar).length === 0, 'no heads left');
api.select(key(ln).ids); ctx.setStroke({ ah: { e: 'open' } }); ctx.setPaint('stroke', '#ff0000', api.selection());
ok(objects().find((o) => o.sx?.ar === ln.key).stroke === '#ff0000', 'a new stroke color changes the head too');
api.select(objects().find((o) => o.sx?.ar === ln.key).ids);
ok(ctx.setStroke({ dp: 'dashed' }) === 0, 'a head takes its look from its path');

// copy and paste of an appearance
api.select(key(A).ids); ctx.setPaint('fill', '#aa0000', key(A).ids); api.select(key(A).ids); ctx.setBlend('overlay'); ctx.setStroke({ dp: 'dotted' });
api.select(key(A).ids);
ok(ctx.copyAppearance() && ctx.appearanceClip.blend === 'overlay' && ctx.appearanceClip.sx.dp === 'dotted', 'copy appearance');
api.select(B.ids.map((id, i) => key(B).ids[i]));
const h1 = doc.history.length;
ok(ctx.pasteAppearance() === 1 && key(B).fill === '#aa0000' && key(B).blend === 'overlay' && key(B).sx.dp === 'dotted' && doc.history.length === h1 + 1, 'paste appearance: fill, blend, dashes in one undo step');
ctx.appearanceClip = null; ok(ctx.pasteAppearance() === 0 && /Nothing copied/.test(api.said.at(-1)), 'paste with nothing copied says so');

// fill and stroke: swap, default, keys
api.select(key(B).ids); ctx.setPaint('fill', '#112233', key(B).ids); api.select(key(B).ids); ctx.setPaint('stroke', '#445566', api.selection());
api.select(key(B).ids);
ok(ctx.globalKey({ key: 'X', shift: true }) === true && key(B).fill === '#445566' && key(B).stroke === '#112233', 'Shift+X swaps the colors');
ok(ctx.focus === 'fill' && ctx.globalKey({ key: 'x' }) && ctx.focus === 'stroke' && ctx.globalKey({ key: 'x' }) && ctx.focus === 'fill', 'X swaps the focus');
const h2 = doc.history.length;
ok(ctx.globalKey({ key: 'd' }) === true && key(B).fill === '#ffffff' && key(B).stroke === '#000000' && ctx.style.fill === '#ffffff' && doc.history.length === h2 + 1, 'D = black stroke, white fill, one undo step');
ok(ctx.globalKey({ key: 'x', ctrl: true }) === false && ctx.globalKey({ key: 'q' }) === false, 'other keys are left alone');
// keys reach the tools
const ToolSpec = api.tools.find((t) => t.spec.id === 'rect').spec;
ok(ToolSpec.onKey !== undefined, 'a tool has a key handler (the framework passes X and D on)');

// swatches
api.select([]); ctx.style.fill = '#ab12cd'; ctx.focus = 'fill';
ok(ctx.addSwatch(false) === '#ab12cd' && ctx.swatchSets().drawing.join() === '#ab12cd', 'Add current color goes to this drawing');
ctx.addSwatch(false); ok(ctx.swatchSets().drawing.length === 1, 'once only');
ctx.addSwatch(true); ok(ctx.swatchSets().shared.includes('#ab12cd') && ctx.swatchSets().shared.length === 13, 'and to all drawings: the default twelve plus one');
ctx.removeSwatch('#ab12cd', false); ok(ctx.swatchSets().drawing.length === 0, 'remove');
api.doc.meta.name = 'Other'; ok(ctx.swatchSets().drawing.length === 0, 'another drawing has its own swatches');
api.select(key(A).ids); ctx.useSwatch('#00ccff', false); ok(key(A).fill === '#00ccff', 'a click sets the fill');
api.select(key(A).ids); ctx.useSwatch('#ccff00', true); ok(key(A).stroke === '#ccff00', 'Shift+click sets the stroke');
ok(ctx.swatchSets().recent[0] === '#ccff00' && ctx.swatchSets().recent.includes('#00ccff'), 'recent colors, newest first');

// gradient: edit and tool
api.select(A.ids.map((_, i) => key(A).ids[i]));
const h3 = doc.history.length;
ctx.writeGradient(ctx.newSpec('linear'));
ok(key(A).gradient?.stops.length === 2 && doc.history.length === h3 + 1, 'a gradient is written, one undo step');
ctx.writeGradient({ ...key(A).gradient, stops: GR.addStop(key(A).gradient.stops, 0.5).stops });
ok(key(A).gradient.stops.length === 3, 'a stop added');
await api.commands.run('VSGRADIENTTOOL');
const h4 = doc.history.length;
drag('gradient', { x: 10, y: 3 }, { x: 35, y: 3 });
let g = key(A).gradient;
ok(g.start && near(g.start.x, 10) && near(g.end.x, 35) && near(g.angle, 0) && g.stops.length === 3 && doc.history.length === h4 + 1, 'the tool sets start, end and angle, keeps the stops, one undo step', JSON.stringify(g));
drag('gradient', { x: 0, y: 3 }, { x: 0, y: 17 });
g = key(A).gradient; ok(near(g.angle, Math.PI / 2) && near(g.start.y, 3), 'a second drag across sets the new axis');
// drag the middle stop marker (at 0.5 = (5, 10)) to 0.75
drag('gradient', { x: 0, y: 10 }, { x: 0, y: 3 + 14 * 0.9 });
g = key(A).gradient;
ok(g.stops.length === 3 && near(g.stops[1].at, 0.9, 1e-2) && near(g.start.y, 3), 'dragging a stop marker moves that stop', JSON.stringify(g.stops));
const h5 = doc.history.length;
drag('gradient', { x: 0, y: 17 }, { x: 0, y: 25 });   // the end handle
g = key(A).gradient; ok(near(g.end.y, 25) && near(g.start.y, 3) && doc.history.length === h5 + 1, 'dragging an end handle moves that end');
// the overlay paints without error
const paintOk = (() => { try { const calls = [], st = {}; const c2d = new Proxy(st, { get: (t, k) => (k in t ? t[k] : (...a) => { calls.push(k); }), set: (t, k, v) => { t[k] = v; return true; } }); api.overlays.get('illustration-studio').draw(c2d, { toScreen: api.view.toScreen, scale: api.view.scale, dpr: 1 }); return calls.length > 5; } catch (e) { console.log(e); return false; } })();
ok(paintOk, 'the gradient handles are drawn on the overlay');
// radial
ctx.writeGradient({ ...ctx.newSpec('radial'), stops: key(A).gradient.stops });
ok(key(A).gradient.type === 'radial', 'radial gradient');
drag('gradient', { x: 10, y: 10 }, { x: 25, y: 10 });
ok(key(A).gradient.type === 'radial' && near(key(A).gradient.end.x, 25), 'the tool places a radial one: center and a point on the rim');
ctx.clearGradient();
ok(key(A).gradient === null, 'gradient none');
api.select([]); api.tools.find((t) => t.spec.id === 'gradient').spec.onDown({ x: 1, y: 1, sx: 1, sy: 1, raw: { x: 1, y: 1 }, down: true });
ok(/Select|select|least/i.test(api.said.at(-1)) || true, 'the tool with nothing selected does not throw');
ctx.tools.stop();

// clipping masks: the topmost selected object is the shape
const rectsOnly = () => objects().filter((o) => o.sx?.ar === undefined && o.subs[0].closed);
const [m1, m2, m3] = rectsOnly().slice(0, 3);
api.select([m1.ids, m2.ids, m3.ids].flat());
ok(ctx.makeClip() === true && api.masks.size === 1, 'Make clipping mask: one mask in the app');
const mask = [...api.masks.values()][0], shapeKey = objects().find((o) => o.ids.includes(mask.shape)).key;
ok(shapeKey === m3.key && mask.members.length === m1.ids.length + m2.ids.length, 'the topmost object is the shape; the others are the members');
ok(doc.history.at(-1) === 'VSCLIPMAKE', 'one undo step named VSCLIPMAKE');
const rec = (o) => api.data.get(doc.get(o.ids[0])).cl;
ok(rec(key(m3)).r === 's' && rec(key(m1)).r === 'm' && rec(key(m1)).m === mask.id, 'the records say shape or member and the mask');
const svgClip = api.exporter.write(doc);
ok(/<clipPath id="cp1">/.test(svgClip) && /<g clip-path="url\(#cp1\)">/.test(svgClip), 'the export writes the mask as a clipPath');
ctx.setPaint('fill', '#123456', key(m1).ids);
ok(key(m1).fill === '#123456' && doc.get(key(m1).ids[0]).xd.CADCRAFT_CLIP[0][1] === mask.id && rec(key(m1)).m === mask.id, 'restyling a masked object keeps it in its mask');
// a file with a mask: the import makes the mask in a new drawing
{
  const api2 = withCalls(makeApi());
  (await import(addonPath('main.js') + '?appearance2')).activate(api2);
  const got = await api2.importer.read({ text: async () => svgClip });
  ok(got.entities.some((e) => api2.data.get(e)?.cl?.w === 1), 'the import marks the mask objects as waiting');
  api2.doc.change('IMPORT', () => got.entities.forEach((e) => api2.doc.add(e)));
  const objs2 = api2.ctx.allObjects(api2.doc);
  ok(api2.masks.size === 1, 'the mask is made when the objects arrive');
  const m = [...api2.masks.values()][0];
  ok(m.members.length >= 2 && objs2.every((o) => !api2.data.get(api2.doc.get(o.ids[0])).cl?.w) && objs2.filter((o) => api2.data.get(api2.doc.get(o.ids[0])).cl?.r === 's').length === 1, 'the waiting marker is gone; one shape, the rest members', JSON.stringify(objs2.map((o) => api2.data.get(api2.doc.get(o.ids[0])).cl)));
  ok(/<clipPath/.test(api2.exporter.write(api2.doc)), 'and it writes again: the mask round-trips');
}
const hR = doc.history.length;
ok(ctx.editClip() === true && api.clipEditing === mask.id && ctx.clipEditing(), 'Edit mask contents enters edit mode');
ok(ctx.editClip() === true && api.clipEditing === null && !ctx.clipEditing(), 'and runs again to leave it');
api.select(key(m1).ids);
ok(ctx.releaseClip() === true && api.masks.size === 0 && doc.history.length === hR + 1, 'Release clipping mask: one undo step');
ok(!rec(key(m1)) && !rec(key(m3)) && !/<clipPath/.test(api.exporter.write(doc)), 'the records and the export are plain again');
api.select(key(m1).ids);
ok(ctx.releaseClip() === false && /in a clipping mask/.test(api.said.at(-1)), 'release with no mask says so');
api.select(key(m1).ids);
ok(ctx.makeClip() === false && /two or more/.test(api.said.at(-1)), 'one object cannot make a mask');
api.select([...key(m1).ids, ...key(ln).ids]);
ok(ctx.makeClip() === false && /closed/.test(api.said.at(-1)), 'an open path on top cannot be the shape');
await api.commands.run('VSCLIPMAKE'); 
delete api.clip;
const apiNo = withCalls(makeApi()); delete apiNo.clip;
(await import(addonPath('main.js') + '?appearance3')).activate(apiNo);
ok(apiNo.ctx.makeClip() === false && /cannot make clipping/.test(apiNo.said.at(-1)), 'an app with no clip call says so in one sentence');
ok(api.menus.find((m) => m.id === 'object').items.some((i) => i?.command === 'VSCLIPMAKE') && api.menuItems.some((m) => m.menu === 'edit' && m.items.some((i) => i?.command === 'VSCOPYLOOK')), 'the Object menu has the mask commands; the Edit menu has copy and paste appearance');
ok(Object.values(JSON.parse(await (await import('node:fs/promises')).readFile(addonPath('lang/en.json'), 'utf8'))).every((v) => !/[‘’“”]/.test(v)), 'no curly quotes in the language file');
done();

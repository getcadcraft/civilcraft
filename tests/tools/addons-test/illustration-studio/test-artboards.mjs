/* SPDX-License-Identifier: Apache-2.0 */
// VX.5d lane "artboards": several artboards, export (SVG, PNG through a stub renderer, zip), copy as SVG, text on a path, area text, character controls.
import path from 'node:path';
import { ok, near, done } from './h.mjs';
import { load, addonPath } from './stub.mjs';

const mod = (p) => import(path.join(addonPath('lib'), p));
const M = await mod('artboards/model.js');
const X = await mod('export/plan.js');
const { boardSvg } = await mod('export/boardsvg.js');
const { zipStore, crc32 } = await mod('export/zip.js');
const { layoutOnPath, measure } = await mod('type/pathtext.js');
const S = await mod('type/textstyle.js');
const { textBox, lineWidth } = await mod('type/metrics.js');
const { rect, polyline, P } = await mod('geom.js');

// ============================================================ pure: artboard list operations
{
  const a4p = M.presetSize('a4', 'portrait', 1), a4l = M.presetSize('a4', 'landscape', 1);
  ok(near(a4p.w, 210) && near(a4p.h, 297) && near(a4l.w, 297) && near(a4l.h, 210), 'A4 portrait and landscape');
  const hd = M.presetSize('hd', 'landscape', 1);
  ok(near(hd.w, 1920 * 25.4 / 96) && near(hd.h, 1080 * 25.4 / 96), '1920x1080 px is a size in millimetres at 96 per inch');
  ok(near(M.presetSize('a4', 'portrait', 25.4).w, 210 / 25.4), 'a preset in a drawing whose unit is the inch');
  ok(M.presetSize('nope', 'portrait') === null && M.orient(5, 9, 'landscape').w === 9, 'an unknown preset is null; orient turns the sides');
  const boards = [{ id: 1, name: 'Artboard 1', x0: 0, y0: 0, x1: 10, y1: 20, z: 1 }, { id: 2, name: 'Artboard 2', x0: 50, y0: 0, x1: 70, y1: 10, z: 2 }, { id: 3, name: 'Cover', x0: 100, y0: 0, x1: 110, y1: 10, z: 3 }];
  ok(M.nextName('Artboard', boards.slice(1)) === 'Artboard 1' && M.nextName('Artboard', boards) === 'Artboard 3', 'the lowest free number');
  ok(M.uniqueName('cover', boards) === 'cover 2' && M.uniqueName('Cover', boards, 3) === 'Cover' && M.uniqueName('  ', boards) === 'Artboard 3', 'a name nobody else has');
  ok(M.reorder(boards, 3, 'up').join() === '1,3,2' && M.reorder(boards, 1, 'up').join() === '1,2,3' && M.reorder(boards, 1, 'last').join() === '2,3,1' && M.reorder(boards, 2, 0).join() === '2,1,3', 'reorder: up, last, to an index; the first cannot go up');
  const g = M.gridArrange(boards, { cols: 2, gap: 5 });
  // columns: col0 = max(10, 10) = 10 wide, col1 = 20 wide; rows: row0 = max(20, 10) = 20 tall, row1 = 10
  ok(near(g[0].x0, 0) && near(g[0].y0, 0) && near(g[1].x0, 15) && near(g[1].y0, 10) && near(g[2].x0, 0) && near(g[2].y0, -15), 'grid of 3 in 2 columns with a gap: top-left stays, rows hang down', JSON.stringify(g));
  ok(M.gridArrange(boards, {}).length === 3 && M.gridArrange([], {}).length === 0, 'grid with default columns; empty list');
  const b0 = { x0: 0, y0: 0, x1: 100, y1: 50 };
  ok(M.resizeBox(b0, 'e', { x: 150, y: 999 }).x1 === 150 && M.resizeBox(b0, 'e', { x: 150, y: 999 }).y1 === 50, 'the east handle only moves the east side');
  const r1 = M.resizeBox(b0, 'ne', { x: 200, y: 60 }, { keepRatio: true });
  ok(near(r1.x1 - r1.x0, 2 * (r1.y1 - r1.y0)) && r1.x0 === 0 && r1.y0 === 0, 'Shift keeps the proportions, the opposite corner stays', JSON.stringify(r1));
  const r2 = M.resizeBox(b0, 'e', { x: 120, y: 0 }, { center: true });
  ok(near(r2.x0, -20) && near(r2.x1, 120), 'Alt works about the center');
  ok(M.resizeBox(b0, 'e', { x: -50, y: 0 }).x0 < M.resizeBox(b0, 'e', { x: -50, y: 0 }).x1, 'a handle dragged past the other side flips, never inverts');
  ok(M.handleAt(b0, { x: 101, y: 51 }, 3) === 'ne' && M.handleAt(b0, { x: 50, y: 25 }, 3) === null, 'handle hit test');
  ok(M.boardAt(boards, { x: 5, y: 5 }, null).id === 1 && M.boardAt(boards, { x: 30, y: 5 }, null) === null, 'which board is under a point');
  const d = M.dragBox({ x: 0, y: 0 }, { x: 30, y: -10 }, { shift: true });
  ok(near(d.x1 - d.x0, d.y1 - d.y0) && d.y1 === 0, 'dragging a new board with Shift makes a square');
  ok(M.sizeText({ x0: 0, y0: 0, x1: 210, y1: 297 }) === '210 x 297 mm', 'size text');
}

// ============================================================ pure: export planning, file names, zip, svg frame
{
  ok(X.parseRange('1-3, 5', 9).join() === '1,2,3,5' && X.parseRange('7-9,2', 8).join() === '7,8,2' && X.parseRange('x', 4).length === 0 && X.parseRange('3-1', 5).join() === '1,2,3', 'range parsing');
  ok(X.fileStem('Cover: A/B?') === 'Cover- A-B-' && X.fileStem('  ..  ') === 'artboard' && X.fileStem('') === 'artboard', 'file stems drop path characters');
  ok(X.uniqueFiles(['a', 'A', 'b'], '.svg').join() === 'a.svg,A-2.svg,b.svg', 'duplicate file names get a number, case-insensitively');
  const bs = [{ id: 1, name: 'One', x0: 0, y0: 0, x1: 210, y1: 297 }, { id: 2, name: 'Two', x0: 0, y0: 0, x1: 100, y1: 100 }];
  ok(X.planFiles(bs, { format: 'svg' }).map((p) => p.file).join() === 'One.svg,Two.svg', 'SVG names come from artboard names');
  const p2 = X.planFiles(bs, { format: 'png', scale: 2 }, 1);
  ok(p2[0].file === 'One@2x.png' && p2[0].w === Math.round(210 / 25.4 * 96 * 2) && p2[1].w === p2[1].h, 'PNG at 2x: name suffix and pixels');
  const pw = X.planFiles(bs, { format: 'png', scale: 1, width: 1000 }, 1);
  ok(pw[0].w === 1000 && pw[0].h === Math.round(1000 * 297 / 210) && pw[0].file === 'One.png', 'a typed pixel width');
  const big = X.pixelSize({ x0: 0, y0: 0, x1: 1e6, y1: 1e6 }, { scale: 3 }, 1);
  ok(big.w * big.h <= X.MAX_PIXELS && big.w <= X.MAX_SIDE, 'the picture size is capped');
  ok(X.pick(bs, { scope: 'active', activeId: 2 })[0].id === 2 && X.pick(bs, { scope: 'range', range: '2' })[0].id === 2 && X.pick(bs, { scope: 'all' }).length === 2, 'which boards: active, range, all');

  const sq = (x, y, w, h) => ({ subs: [rect(x, y, x + w, y + h)], fill: '#ff0000', stroke: 'none', width: 0.25, opacity: 1, box: { x0: x, y0: y, x1: x + w, y1: y + h } });
  const shapes = [sq(10, 10, 20, 20), sq(500, 500, 10, 10)];
  const svg = boardSvg(shapes, { x0: 0, y0: 0, x1: 100, y1: 50 }, { mm: 1, clip: true, title: 'One & <Two>' });
  ok(/viewBox="0 0 100 50"/.test(svg) && /width="100mm" height="50mm"/.test(svg), 'the viewBox is the artboard');
  ok((svg.match(/<path /g) || []).length === 1, 'only the art on the artboard is written');
  ok(/clip-path="url\(#vs-board-clip\)"/.test(svg) && /<clipPath id="vs-board-clip"><rect x="0" y="0" width="100" height="50"\/>/.test(svg), 'clip to artboard');
  ok(!/clip-path/.test(boardSvg(shapes, { x0: 0, y0: 0, x1: 100, y1: 50 }, { clip: false })), 'no clip when it is off');
  ok(/<title>One &amp; &lt;Two&gt;<\/title>/.test(svg), 'the title is escaped');
  // y goes down from the top of the artboard: the square covers y 10..30 (y up); in SVG that is 20..40 on a 50-high board
  const m = /<path d="M([\d.]+) ([\d.]+)/.exec(svg);
  const ys = [...svg.matchAll(/ (-?[\d.]+)(?=[CZ ]|")/g)].length;
  const nums = (svg.match(/<path d="([^"]+)"/)[1].match(/-?[\d.]+/g) || []).map(Number);
  const yy = nums.filter((_, i) => i % 2 === 1), dy = +/translate\(0 ([\d.]+)\)/.exec(svg)[1];
  ok(Math.min(...yy) + dy >= 19.99 && Math.max(...yy) + dy <= 40.01 && m && ys >= 0, 'art is flipped about the artboard (y 10..30 up = 20..40 down on a 50-high board)', yy.join() + ' + ' + dy);
  const bg = boardSvg(shapes, { x0: 0, y0: 0, x1: 100, y1: 50 }, { background: '#ffffff', pixels: { w: 200, h: 100 } });
  ok(/width="200px" height="100px"/.test(bg) && /<rect [^>]*fill="#ffffff"/.test(bg), 'PNG svg: pixel size and a white background');
  ok(/<svg[^>]*>/.test(boardSvg([], { x0: 0, y0: 0, x1: 5, y1: 5 }, {})), 'an empty artboard is still a file');

  ok(crc32(new TextEncoder().encode('123456789')) === 0xcbf43926, 'crc32 of "123456789"');
  const z = zipStore([{ name: 'a.svg', data: '<svg/>' }, { name: 'b.png', data: new Uint8Array([1, 2, 3]) }]);
  const dv = new DataView(z.buffer);
  ok(z[0] === 0x50 && z[1] === 0x4b && dv.getUint32(z.length - 22, true) === 0x06054b50 && dv.getUint16(z.length - 22 + 10, true) === 2, 'a zip: signature and two entries');
  // central directory points at the local headers
  const cdOff = dv.getUint32(z.length - 22 + 16, true);
  ok(dv.getUint32(cdOff, true) === 0x02014b50 && dv.getUint32(dv.getUint32(cdOff + 42, true), true) === 0x04034b50, 'zip: the central directory finds the first file');
}

// ============================================================ pure: type
{
  const line = { closed: false, smooth: [false, false], pts: polyline([P(0, 0), P(100, 0)], false).pts };
  const r = layoutOnPath(line, 'Hi', { h: 10 });
  ok(r.glyphs.length === 2 && near(r.glyphs[0].y, 0) && r.glyphs[0].rot === 0 && r.glyphs[0].x > 0 && r.glyphs[1].x > r.glyphs[0].x, 'letters run along a straight path, upright');
  const adv = lineWidth('H', 10);
  ok(near(r.glyphs[0].x, adv / 2) && near(r.glyphs[1].x, adv + lineWidth('i', 10) / 2), 'each letter is centered on its own advance', JSON.stringify(r.glyphs));
  const c = layoutOnPath(line, 'Hi', { h: 10, align: 'center' }), e = layoutOnPath(line, 'Hi', { h: 10, align: 'right' });
  ok(c.glyphs[0].x > r.glyphs[0].x && e.glyphs[1].x > 90, 'center and right alignment');
  const up = layoutOnPath(line, 'Hi', { h: 10, offset: 4 }), dn = layoutOnPath(line, 'Hi', { h: 10, side: 'below' });
  ok(near(up.glyphs[0].y, 4) && dn.glyphs[0].y < 0, 'offset lifts the letters off the path; below puts them under it');
  const sp = layoutOnPath(line, 'Hi', { h: 10, spacing: 5 });
  ok(near(sp.glyphs[1].x - r.glyphs[1].x, 5), 'letter spacing');
  const over = layoutOnPath(line, 'Hello world, this is far too long for the path', { h: 10 });
  ok(over.dropped > 0 && over.glyphs.length <= 20, 'letters that do not fit on an open path are dropped and counted');
  const up90 = { closed: false, smooth: [false, false], pts: polyline([P(0, 0), P(0, 100)], false).pts };
  ok(near(layoutOnPath(up90, 'A', { h: 10 }).glyphs[0].rot, Math.PI / 2), 'letters turn with the path');
  const circle = { closed: true, smooth: [false], pts: (await mod('geom.js')).ellipse(0, 0, 50, 50).pts };
  const rc = layoutOnPath(circle, 'ROUND', { h: 8 });
  ok(rc.glyphs.length === 5 && rc.glyphs.every((g) => near(Math.hypot(g.x, g.y), 50, 0.02)), 'on a circle the letters sit on the circle');
  ok(near(measure(line, 1).length, 100), 'measured length');

  const t1 = { type: 'text', x: 0, y: 0, h: 10, s: 'Hello', ha: 'left', va: 'baseline' };
  ok(S.readStyle(t1).bold === false && S.readStyle({ ...t1, font: 'Verdana' }).font === 'Verdana', 'read a text object\'s style');
  const b = S.withStyle(t1, { bold: true, italic: true, font: 'Verdana' });
  ok(b.mt === '{\\fVerdana|b1|i1;Hello}' && b.s === 'Hello' && b.font === 'Verdana' && S.readStyle(b).bold && S.readStyle(b).italic, 'bold and italic are written as the format code of the formatted copy');
  ok(S.withStyle(b, { bold: false, italic: false }).mt === undefined && S.withStyle(b, { bold: false }).mt.includes('|b0|i1'), 'turning them off');
  ok(S.withStyle({ ...t1, mt: '{\\C1;Hello}' }, { bold: true }) === null && S.withStyle({ ...t1, mt: '{\\C1;Hello}' }, { size: 5 }).h === 5, 'a text with formatting of its own keeps it');
  ok(S.withStyle(t1, { align: 'center', spacing: 1.5, size: 7 }).ha === 'center' && S.withStyle({ ...t1, ls: 2 }, { spacing: 1 }).ls === undefined, 'alignment, line spacing, size');
  ok(S.mtMatches(b) && !S.mtMatches({ ...b, s: 'Other' }), 'the formatted copy matches its words');
  const tb = textBox({ ...t1, ha: 'center' });
  ok(tb.x0 < 0 && tb.x1 > 0 && tb.y1 === 10, 'the box of a text object');
  const wrapped = textBox({ ...t1, s: 'one two three four five six', ww: 40, va: 'top' });
  ok(wrapped.y1 === 0 && wrapped.y0 < -20 && near(wrapped.x1 - wrapped.x0, 40), 'a wrapping text box is as wide as its wrap width and taller than one line');
}

// ============================================================ the add-on on the stub API
const { api, doc } = await load();
const ctx = api.ctx;
const realGet = api.storage.get; api.storage.get = (k) => realGet(k) ?? null;   // the app answers null for a key never set
let origin = null; const originCalls = [];
api.rulers.setOrigin = (o) => { origin = o; originCalls.push(o); };
let zoomed = null; api.zoomTo = (b) => { zoomed = b; };
const steps = () => doc.history.length;
const mkRect = (x0, y0, x1, y1) => ctx.make(doc, 'VSRECT', ctx.styled([rect(x0, y0, x1, y1)], { kind: 'rect' }));
const boards = () => ctx.boards.list(doc);
const A = (name) => boards().find((b) => b.name === name);

// an old drawing: one frame written by phase 1 ({ v: 1, r: 'a' }, no name)
doc.addLayer({ name: 'VS-Artboard', color: 8, plot: false });
doc.change('old', () => doc.add(api.data.set({ type: 'poly', closed: true, layer: 'VS-Artboard', pts: [[0, 0], [210, 0], [210, 297], [0, 297]].map(([x, y]) => ({ x, y, b: 0 })) }, { v: 1, r: 'a' })));
ok(boards().length === 1 && boards()[0].name === 'Artboard 1' && boards()[0].index === 1, 'a phase 1 drawing opens with its one frame as artboard 1');
ok(ctx.boards.active(doc).id === boards()[0].id && ctx.artboard(doc).id === boards()[0].id, 'it is the active board and what Align uses');

// ---- create, rename, duplicate
const before = steps();
const id2 = ctx.boards.create(doc, { name: 'Cover', box: { x0: 300, y0: 0, x1: 400, y1: 100 } });
ok(boards().length === 2 && steps() === before + 1 && A('Cover') && A('Cover').z === 2, 'a new artboard is one undo step and goes last');
ok(ctx.boards.active(doc).id === id2, 'a new artboard becomes the active one');
ok(ctx.boards.create(doc, { box: { x0: 0, y0: 0, x1: 0, y1: 5 } }) === null && boards().length === 2, 'an empty box makes nothing');
ctx.boards.rename(doc, id2, 'artboard 1');
ok(A('artboard 1 2') !== undefined, 'a name already used gets a number (case-insensitive)');
ctx.boards.rename(doc, id2, 'Cover');
const dupId = ctx.boards.duplicate(doc, id2);
ok(boards().length === 3 && boards().find((b) => b.id === dupId).x0 > 400, 'duplicate lands beside the original with its own name', boards().map((b) => b.name).join());
ctx.boards.remove(doc, dupId);
ok(boards().length === 2 && ctx.boards.active(doc).id !== dupId, 'delete removes it and moves the active board');

// ---- reorder
ctx.boards.reorder(doc, id2, 'up');
ok(boards()[0].id === id2 && boards()[0].index === 1 && boards()[1].index === 2, 'reorder: the list order is saved');
ctx.boards.reorder(doc, id2, 'down');
ok(boards()[1].id === id2, 'and back');

// ---- art, move with art, fit
mkRect(10, 10, 50, 50);                    // on artboard 1
mkRect(320, 20, 360, 60);                  // on Cover
const art = ctx.allObjects(doc);
ok(art.length === 2, 'two vector objects');
const b1 = boards()[0];
ok(ctx.boards.artOn(doc, b1).objs.length === 1 && ctx.boards.artOn(doc, A('Cover')).objs.length === 1, 'art is found by the artboard it sits on');
const s0 = steps();
ctx.boards.moveBy(doc, b1.id, 1000, 0, true);
ok(steps() === s0 + 1, 'moving an artboard with its art is ONE undo step');
ok(ctx.allObjects(doc).some((o) => near(ctx.boxOf([o]).x0, 1010)) && ctx.allObjects(doc).some((o) => near(ctx.boxOf([o]).x0, 320)) && near(boards().find((b) => b.id === b1.id).x0, 1000), 'the art went along; the other artboard\'s art did not');
ctx.boards.moveBy(doc, b1.id, -1000, 0, false);
ok(near(boards().find((b) => b.id === b1.id).x0, 0) && ctx.allObjects(doc).some((o) => near(ctx.boxOf([o]).x0, 1010)), 'with "move the art" off, only the frame moves');
ctx.boards.moveBy(doc, b1.id, 1000, 0, true); ctx.boards.moveBy(doc, b1.id, -1000, 0, true);
ctx.boards.fitToArtwork(doc, id2);
const cv = ctx.boards.get(id2, doc), ab = ctx.boards.artworkBox(doc);
ok(near(cv.x0, ab.x0) && near(cv.x1, ab.x1) && near(cv.y1, ab.y1), 'fit to artwork: the box around all the art', JSON.stringify([cv.x0, cv.x1, ab.x0, ab.x1]));
api.select(ctx.allObjects(doc)[1].ids);
ctx.boards.fitToSelection(doc, id2);
ok(near(ctx.boards.get(id2, doc).x0, 320) && near(ctx.boards.get(id2, doc).x1, 360), 'fit to selection');
api.select([]);
const msg = api.said.length; ok(ctx.boards.fitToSelection(doc, id2) === false && api.said.length > msg, 'fit to an empty selection says so');

// ---- arrange in a grid
const gs = steps();
ctx.boards.arrange(doc, { cols: 1, gap: 20, withArt: true });
const [g1, g2] = boards();
ok(steps() === gs + 1 && near(g2.x0, g1.x0) && g2.y1 < g1.y0, 'arrange in one column: the second hangs under the first (ONE undo step)', JSON.stringify([g1, g2].map((b) => [b.x0, b.y0, b.x1, b.y1])));
ok(near(g1.y0 - g2.y1, 20), 'with the spacing between them');
ok(ctx.allObjects(doc).some((o) => near(ctx.boxOf([o]).x0, 10)), 'the art stayed on its artboard (the first one did not move)');
ok(ctx.boards.arrange(doc, { cols: 5 }) === true, 'arrange with more columns than boards');

// ---- the rulers follow the active artboard
originCalls.length = 0;
const [h1, h2] = boards();   // after the arrange (g1, g2 are the old positions)
ctx.boards.setActive(h2.id, { zoom: true });
ok(origin && near(origin.x, h2.x0) && near(origin.y, h2.y0), 'the rulers count from the active artboard\'s lower-left corner');
ok(zoomed && zoomed.min.x < h2.x0 && zoomed.max.x > h2.x1, 'going to an artboard zooms the view to it');
const n1 = originCalls.length; ctx.boards.setActive(h2.id); ok(originCalls.length === n1, 'no second call when nothing changed');
ctx.boards.opts.setRulersFollow(false);
ctx.boards.setActive(h1.id);
ok(origin.x === h2.x0 && origin.y === h2.y0, 'with the switch off the origin is left alone');
ctx.boards.opts.setRulersFollow(true);
ok(near(origin.x, h1.x0) && near(origin.y, h1.y0), 'turning it on again moves the origin to the active artboard');

// ---- Align uses the active artboard
mkRect(700, 700, 710, 710);
ctx.boards.setActive(h2.id);
const objs = ctx.allObjects(doc), last = objs[objs.length - 1];
ctx.align(doc, [last], 'L', true);
ok(near(ctx.boxOf(ctx.allObjects(doc).slice(-1))?.x0 ?? NaN, ctx.boards.get(h2.id, doc).x0), 'Align to artboard aligns to the ACTIVE artboard');

// ---- commands at the command line
await api.commands.run('VSBOARDS');
ok(api.said.some((s) => /1 {2}Artboard 1/.test(s)) && api.said.some((s) => s.startsWith('> ')), 'VSBOARDS lists them and marks the active one');
await api.commands.run('VSBOARDNAME', ['Back page']);
ok(boards().some((b) => b.name === 'Back page'), 'VSBOARDNAME renames the active one');
const nb = boards().length;
await api.commands.run('VSBOARDDUP'); ok(boards().length === nb + 1, 'VSBOARDDUP');
await api.commands.run('VSBOARDDEL'); ok(boards().length === nb, 'VSBOARDDEL');
await api.commands.run('VSBOARDGO', [1]); ok(ctx.boards.active(doc).index === 1, 'VSBOARDGO');
await api.commands.run('VSBOARDUP'); await api.commands.run('VSBOARDDOWN');
await api.commands.run('VSBOARDFITART'); await api.commands.run('VSBOARDFITSEL');
await api.commands.run('VSBOARDGRID', [2, 10]);
ok(boards().length === nb, 'fit and grid commands run');
await api.commands.run('VSARTBOARDNEW', ['2', 'P', { x: 2000, y: 0 }]);
const made = boards().find((b) => b.x0 === 2000);
ok(made && near(made.x1 - made.x0, 210) && near(made.y1 - made.y0, 297), 'VSARTBOARDNEW makes an A4 at the point');

// ============================================================ the Artboard tool, driven with a mouse
await api.commands.run('VSARTBOARD');
const tool = api.tools.find((t) => t.spec.id === 'artboard');
ok(tool && tool.running, 'VSARTBOARD starts the Artboard tool');
const drag = (a, b, mods = {}) => api.drive('artboard', [{ type: 'down', ...a, ...mods }, { type: 'move', ...b, ...mods }, { type: 'up', ...b, ...mods }]);
const n0 = boards().length, st = steps();
drag({ x: 5000, y: 5000 }, { x: 5100, y: 5060 });
ok(boards().length === n0 + 1 && steps() === st + 1, 'a drag on empty paper makes an artboard (one undo step)');
const nbx = boards().find((b) => b.x0 === 5000);
ok(nbx && near(nbx.x1 - nbx.x0, 100) && near(nbx.y1 - nbx.y0, 60) && ctx.boards.active(doc).id === nbx.id, 'with the size that was dragged; it is the active one');
const n2 = boards().length;
api.drive('artboard', [{ type: 'down', x: 6000, y: 6000 }, { type: 'move', x: 6001, y: 6001 }, { type: 'up', x: 6001, y: 6001 }]);
ok(boards().length === n2, 'a click on empty paper makes nothing');
// move: drag inside it
mkRect(5010, 5010, 5030, 5030);
const mv = steps();
drag({ x: 5050, y: 5030 }, { x: 5150, y: 5130 });
const moved = boards().find((b) => b.id === nbx.id);
ok(steps() === mv + 1 && near(moved.x0, 5100) && near(moved.y0, 5100), 'dragging an artboard moves it (one undo step)');
ok(ctx.allObjects(doc).some((o) => near(ctx.boxOf([o]).x0, 5110)), 'and takes its art along');
// resize by a handle: the east side
const eastX = moved.x1, midY = (moved.y0 + moved.y1) / 2;
drag({ x: eastX, y: midY }, { x: eastX + 50, y: midY + 7 });
const rz = boards().find((b) => b.id === nbx.id);
ok(near(rz.x1, eastX + 50) && near(rz.y1, moved.y1) && near(rz.x0, moved.x0), 'dragging the east handle resizes along x only');
// Shift on a corner keeps the proportions
drag({ x: rz.x1, y: rz.y1 }, { x: rz.x1 + 100, y: rz.y1 + 3 }, { shift: true });
const rz2 = boards().find((b) => b.id === nbx.id);
ok(near((rz2.x1 - rz2.x0) / (rz2.y1 - rz2.y0), (rz.x1 - rz.x0) / (rz.y1 - rz.y0), 1e-3), 'Shift keeps the proportions');
// cancelled drag changes nothing
const stc = steps();
api.drive('artboard', [{ type: 'down', x: rz2.x0 + 5, y: rz2.y0 + 5 }, { type: 'move', x: rz2.x0 + 500, y: rz2.y0 + 5 }]);
api.tools.find((t) => t.spec.id === 'artboard').spec.onUp({ x: rz2.x0 + 500, y: rz2.y0 + 5, cancelled: true, dragged: true });
ok(steps() === stc, 'a cancelled drag writes nothing');
api.drive('artboard', [{ type: 'key', key: 'Delete' }]);
ok(!boards().some((b) => b.id === nbx.id) || ctx.boards.active(doc).id !== nbx.id, 'Delete removes the active artboard');
// the overlay draws a name above each board
{
  const calls = [];
  const c2d = new Proxy({}, { get: (_, k) => (k === 'canvas' ? {} : (...a) => { calls.push([k, ...a]); }), set: () => true });
  api.overlays.get('illustration-studio').draw(c2d, api.view);
  ok(calls.filter((c) => c[0] === 'fillText').length >= boards().length && calls.some((c) => c[0] === 'fillText' && /Artboard 1/.test(c[1])), 'every artboard\'s name is drawn on the overlay');
}
api.tools.find((t) => t.spec.id === 'artboard').stop();

// ============================================================ export
ctx.boards.setActive(boards()[0].id);
const files = [], rendered = [];
ctx.io.save = async (name, data, mime) => { files.push({ name, data, mime }); };
ctx.io.render = async (svg, w, h) => { rendered.push({ svg, w, h }); return new Uint8Array([137, 80, 78, 71, w & 255]); };
const all = boards();
const outSvg = await ctx.exportFiles(doc, all, { format: 'svg', clip: true });
ok(outSvg.length === all.length && outSvg.every((f) => f.name.endsWith('.svg') && /<svg /.test(f.data)) && new Set(outSvg.map((f) => f.name)).size === all.length, 'one SVG per artboard, named after it, all different');
ok(outSvg[0].name === all[0].name + '.svg', 'the file name is the artboard name');
const one = outSvg[0].data;
ok(new RegExp(`viewBox="${all[0].x0} ${all[0].y0} ${all[0].x1 - all[0].x0} ${all[0].y1 - all[0].y0}"`).test(one), 'the viewBox of each file is its artboard', one.slice(0, 220));
const outPng = await ctx.exportFiles(doc, [all[0]], { format: 'png', scale: 2, background: 'white', clip: true });
ok(outPng[0].name === all[0].name + '@2x.png' && outPng[0].mime === 'image/png' && rendered.length === 1 && rendered[0].w === Math.round((all[0].x1 - all[0].x0) / 25.4 * 96 * 2) && /fill="#ffffff"/.test(rendered[0].svg), 'PNG at 2x with a white background goes through the canvas renderer');
const names = await ctx.saveFiles(doc, outSvg, { zip: true });
ok(files.length === 1 && files[0].name.endsWith('.zip') && files[0].mime === 'application/zip' && names.length === 1, 'several files go in one zip');
files.length = 0;
await ctx.saveFiles(doc, outSvg, { zip: false });
ok(files.length === outSvg.length, 'or one by one');
files.length = 0;
await ctx.saveFiles(doc, [outSvg[0]], { zip: true });
ok(files.length === 1 && files[0].name === outSvg[0].name, 'a single file is never zipped');

// the dialog is replaced by a scripted answer
ctx.io.dialog = async (o) => ({ scope: 'range', range: '1-2', format: 'svg', scale: '1', width: null, background: 'transparent', clip: true, zip: false, _seen: o });
files.length = 0;
await api.commands.run('VSEXPORTBOARDS');
ok(files.length === 2 && api.said.some((s) => /Exported 2 file/.test(s)), 'VSEXPORTBOARDS: the chosen range is written');
ctx.io.dialog = async () => null; files.length = 0;
await api.commands.run('VSEXPORTBOARDS');
ok(files.length === 0, 'cancel writes nothing');

// selection export
ctx.io.dialog = async () => ({ format: 'svg', scale: '1', width: null, background: 'transparent', clip: false, zip: false });
api.select(ctx.allObjects(doc)[0].ids);
files.length = 0;
await api.commands.run('VSEXPORTSEL');
ok(files.length === 1 && files[0].name === 'Selection.svg' && (files[0].data.match(/<path /g) || []).length === 1, 'Export selection: one file with only the selected object');
const selBox = ctx.boards.selectionBox(doc);
ok(new RegExp(`viewBox="${selBox.x0}`).test(files[0].data), 'whose bounds are the selection\'s box');
api.select([]);
const said0 = api.said.length; await api.commands.run('VSEXPORTSEL'); ok(api.said.length > said0, 'with nothing selected it says so');

// copy as SVG
let clip = null; ctx.io.clipboard = async (t) => { clip = t; };
api.select(ctx.allObjects(doc)[0].ids);
await api.commands.run('VSCOPYSVG');
ok(clip && /^<\?xml/.test(clip) && (clip.match(/<path /g) || []).length === 1 && api.said.some((s) => /Copied as SVG/.test(s)), 'Copy as SVG: the selection');
api.select([]); clip = null;
await api.commands.run('VSCOPYSVG');
ok(clip && /viewBox=/.test(clip), 'with nothing selected it copies the active artboard');
ctx.io.clipboard = async () => { throw new Error('denied'); };
await api.commands.run('VSCOPYSVG');
ok(api.said.some((s) => /did not allow copying/.test(s)), 'a refused clipboard is said in words');

// the SVG exporter of the add-on still writes everything, with no artboard frame
const whole = await api.exporter.write(doc);
ok(/<svg /.test(whole) && !whole.includes('VS-Artboard'), 'the plain SVG export still works and leaves the frames out');

// ============================================================ type
{
  const pathObj = ctx.make(doc, 'VSLINE', ctx.styled([polyline([P(0, 3000), P(300, 3000)], false)], { kind: 'line', ...ctx.openLook() }));
  api.select(pathObj.map((e) => e.id));
  const n = [...doc.entities.values()].filter((e) => e.type === 'text').length, s = steps();
  await api.commands.run('VSTEXTPATH', [pathObj.map((e) => e.id), 'Along the line', 20, 'L', 'A']);
  const texts = [...doc.entities.values()].filter((e) => e.type === 'text');
  ok(texts.length === n + 'Alongtheline'.length && steps() === s + 1, 'Text on a path: one text object per letter (spaces skipped), one undo step', String(texts.length - n));
  const glyphs = texts.slice(n);
  ok(glyphs.every((g) => g.ha === 'center' && near(g.y, 3000) && g.h === 20) && glyphs.every((g, i) => i === 0 || g.x > glyphs[i - 1].x), 'on the path, in order');
  ok(new Set(glyphs.map((g) => JSON.stringify(g.xd?.CADCRAFT_GROUP))).size === 1 && glyphs[0].xd?.CADCRAFT_GROUP, 'and grouped, so a click picks the whole word');
  const sel = api.selection().length;
  ok(sel === glyphs.length, 'the new letters are selected');
}
{
  const sOne = steps();
  const id = ctx.areaText(doc, { x0: 0, y0: 4000, x1: 120, y1: 4100 }, 'A paragraph that must wrap inside the box it was dragged in', { h: 10 });
  const e = doc.get(id);
  ok(steps() === sOne + 1 && e.type === 'text' && e.ww === 120 && e.va === 'top' && e.x === 0 && e.y === 4100, 'Area text: one text object with a wrap width of the box, top-left at the box\'s top-left');
  ok(textBox(e).y0 < 4100 - 30, 'it wraps to several lines');
  await api.commands.run('VSTEXTAREA');
  ok(api.tools.find((t) => t.spec.id === 'textarea').running, 'VSTEXTAREA starts the tool');
  api.drive('textarea', [{ type: 'down', x: 10, y: 5000 }, { type: 'move', x: 200, y: 4900 }]);
  const nT = [...doc.entities.values()].filter((x) => x.type === 'text').length;
  // the words are typed at the command line after the drag: scripted answer
  const pend = ctx.pendingText; ok(!pend, 'nothing pending before the release');
  const handler = api.handlers.get('VSTEXTAREAADD');
  ctx.pendingText = { box: { x0: 10, y0: 4900, x1: 200, y1: 5000 } };
  await api.commands.run('VSTEXTAREAADD', ['Typed words that wrap']);
  ok([...doc.entities.values()].filter((x) => x.type === 'text').length === nT + 1 && handler, 'the typed words become the area text object');
  api.tools.find((t) => t.spec.id === 'textarea').stop();
}
{
  const txt = [...doc.entities.values()].filter((e) => e.type === 'text').pop();
  api.select([txt.id]);
  const s = steps();
  ok(ctx.setTextStyle({ bold: true, italic: true, font: 'Verdana', align: 'center', spacing: 1.5 }) === 1 && steps() === s + 1, 'character controls: one undo step for several changes');
  const after = doc.get(txt.id);
  ok(after.font === 'Verdana' && after.ha === 'center' && after.ls === 1.5 && /\|b1\|i1;/.test(after.mt), 'font, alignment, line spacing, bold and italic are written');
  ctx.setTextStyle({ size: 12 });
  ok(doc.get(txt.id).h === 12, 'size');
  await api.commands.run('VSTEXTSTYLE', ['B']);
  ok(!/\|b1/.test(doc.get(txt.id).mt || '|b0'), 'VSTEXTSTYLE toggles bold at the command line');
  api.select([]);
  const m0 = api.said.length; ctx.setTextStyle({ bold: true }); ok(api.said.length > m0, 'with no text selected it says so');
  // a vector object is not text
  ok(ctx.selectedText().length === 0, 'selectedText finds only text');
  // the select tool picks a text with a click
  await api.commands.run('VSSELECT');
  const tt = doc.get(txt.id), b = textBox(tt);
  api.drive('select', [{ type: 'down', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, { type: 'up', x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }]);
  ok(api.selection().join() === String(txt.id), 'a click with the select tool picks a text object');
  api.tools.find((t) => t.spec.id === 'select').stop();
}

// ============================================================ place an image
{
  const ran = [];
  const real = api.commands.run;
  api.commands.has = (n) => n === 'IMAGEATTACH';
  api.commands.run = (name, a) => { if (name === 'IMAGEATTACH' || name === 'IMPORT') { ran.push(name); return Promise.resolve(); } return real(name, a); };
  await real('VSPLACE', ['I']);
  await real('VSPLACE', ['S']);
  ok(ran.join() === 'IMAGEATTACH,IMPORT', 'Place image hands a picture to CadCraft\'s image attach and an SVG to the import list');
  api.commands.has = () => false;
  const s0 = api.said.length; await real('VSPLACE', ['I']); ok(api.said.length > s0 && ran.length === 2, 'with no image command it says so');
  api.commands.run = real;
  // with api.images: the file goes to the app's picture call, at the active artboard
  const placed = [];
  api.images = { place: async (o) => { placed.push(o); return 'img1'; } };
  const f = { name: 'logo.png', arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  ctx.pickImage = async () => f; ctx.imageWidth = async () => 100000;
  await real('VSPLACE', ['I']);
  ok(placed.length === 1 && placed[0].name === 'logo.png' && placed[0].data.length === 3, 'Place image gives the file to api.images.place');
  const ab = ctx.boards.active(api.doc);
  ok(!ab || (placed[0].at.x === ab.x0 && placed[0].at.y === ab.y0 && placed[0].width === ab.x1 - ab.x0), 'it lands at the active artboard, fitted to its width when wider');
  delete api.images;
}

// ============================================================ the workspace carries the new commands
ok(api.menus.some((m) => m.id === 'artboard' && m.items.some((i) => i?.command === 'VSEXPORTBOARDS')), 'the Artboard menu lists the artboard and export commands');
ok(api.menuItems.some((m) => m.menu === 'file' && m.items.some((i) => i?.command === 'VSEXPORTBOARDS') && m.items.some((i) => i?.command === 'VSPLACE')), 'the File menu has Export artboards and Place image');
{
  const col = api.workspaceHandle.commands;
  ok(['VSARTBOARD', 'VSTEXTAREA', 'VSTEXTPATH', 'VSEXPORTBOARDS', 'VSPLACE', 'VSBOARDGRID'].every((c) => col[c]?.label && !/^menu\.|^tool\./.test(col[c].label)), 'every new menu entry has words');
  ok(col.VSARTBOARD.icon && col.VSTEXTAREA.icon && col.VSTEXTPATH.icon, 'the new tools have icons');
}
done();

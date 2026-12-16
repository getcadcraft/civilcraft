/* SPDX-License-Identifier: Apache-2.0 */
// VX.5e lane "integration": the grouped tool column's data, the Art panel folds, layer-colored selection ink, text widths, the PDF export plan,
// mask sets kept whole in an artboard's SVG, menu order, the language file.
import fs from 'node:fs';
import path from 'node:path';
import { ok, near, done } from './h.mjs';
import { addonPath } from './stub.mjs';

const lib = (p) => import(path.join(addonPath('lib'), p));
const T = await lib('tools.js');
const L = await lib('layercolor.js');
const M = await lib('type/metrics.js');
const P = await lib('type/pathtext.js');
const X = await lib('export/plan.js');
const B = await lib('export/boardsvg.js');
const F = await lib('ui/folds.js');
const lang = JSON.parse(fs.readFileSync(path.join(addonPath('lang'), 'en.json'), 'utf8'));
const read = (p) => fs.readFileSync(path.join(addonPath(''), p), 'utf8');

// ============================================================ tool column
{
  const cmds = T.COLUMN.flatMap(([, tools]) => tools.map((t) => t[0]));
  ok(T.COLUMN.length === 7, 'seven groups of related tools');
  ok(new Set(cmds).size === cmds.length, 'no tool is in two groups');
  const keys = cmds.map((c) => T.KEYS[c]).filter(Boolean);
  ok(new Set(keys).size === keys.length, 'no key is on two tools');
  ok(keys.every((k) => k.length === 1), 'a tool key is one character');
  ok(Object.keys(T.KEYS).every((c) => cmds.includes(c)), 'every key belongs to a tool of the column');
  ok(T.COLUMN.every(([id]) => lang['ws.group.' + id]), 'every group has its name in lang/en.json');
  ok(!('ws.group.curves' in lang) && !('ws.group.gradient' in lang), 'the names of the merged groups are gone');
  ok(cmds.every((c) => lang['help.' + c] && lang[T.labelKey ? T.labelKey(c) : 'menu.' + c]), 'every tool has a tip and a name');
  ok(!!lang['ws.more'], 'the corner mark has its words');
  const src = read('lib/ui/toolcolumn.js');
  ok(/Escape/.test(src) && /ArrowDown/.test(src) && /ArrowUp/.test(src) && /role.*menu/.test(src), 'the fly-out is keyboard-operable and closes with Escape');
  ok(/vsx-more/.test(src) && /is-two/.test(src), 'a corner mark, and a two-column state');
  const app = read('lib/ui/appcolumn.js');
  ok(/nested: g\.tools\.length > 1/.test(app) && /setActive/.test(app) && /return null/.test(app), 'the app\'s nested groups are used where the app has them (feature-detected), else the add-on\'s own column');
  ok(/adoptColumn\(ctx, wctx, groups\) \|\| buildToolColumn/.test(read('lib/workspace.js')), 'workspace.js tries the app\'s column first and falls back to its own');
}

// ============================================================ menus
{
  const order = T.MENUS.map(([id]) => id);
  ok(order.join() === 'object,path,type,select,artboard', 'the add-on menus are in the order Object, Path, Type, Select, Artboard', order.join());
  ok(T.MENUS.find(([id]) => id === 'object')[1].includes('VSLAYERDUP'), 'Object has Duplicate layer');
  ok(!!lang['menu.VSLAYERDUP'] && !!lang['help.VSLAYERDUP'], 'Duplicate layer has its name and tip');
}

// ============================================================ folds
{
  const ids = F.SECTIONS.map((s) => s[1]);
  ok(ids.slice(0, 3).join() === 'appearance,swatches,align', 'Appearance, Swatches and Align come first');
  ok(F.SECTIONS.filter((s) => s[2]).map((s) => s[1]).join() === 'appearance,swatches,align', 'only those three are open at first');
  ok(F.TOOL_SECTION.gradient === 'gradient' && F.TOOL_SECTION.artboard === 'boards', 'the gradient and artboard tools open their sections');
  ok(!/caret|chevron/i.test(read('lib/ui/folds.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'the fold draws no caret of its own');
}

// ============================================================ layer colors for the selection ink
{
  ok(L.layerHex(1) === '#ff0000' && L.layerHex(5) === '#0000ff' && L.layerHex('#AABBCC') === '#aabbcc', 'an index or a hex gives a hex');
  ok(L.layerHex(7) === null && L.layerHex(0) === null && L.layerHex('red') === null, 'ink (7) and unknown give none');
  ok(near(L.contrast('#000000', '#ffffff'), 21, 1e-6) && L.contrast('#fff', '#fff') === 0, 'contrast: black on white is 21');
  ok(L.handlePaint(1, '#ffffff', '#1c77c3') === '#ff0000' || L.contrast('#ff0000', '#ffffff') < 3, 'a layer color that shows is used');
  ok(L.handlePaint(2, '#ffffff', '#1c77c3') === '#1c77c3', 'yellow on white (under 3 to 1) falls back to the normal color');
  ok(L.handlePaint(7, '#ffffff', '#1c77c3') === '#1c77c3', 'the ink color falls back');
  ok(L.handlePaint(5, '#101010', '#1c77c3') === '#1c77c3', 'blue on near-black falls back');
  ok(/^#[0-9a-f]{6}$/.test(L.layerHex(40)) && /^#[0-9a-f]{6}$/.test(L.layerHex(254)), 'the shaded and gray indexes give a hex');
}

// ============================================================ text width: the real face when there is a canvas, the table otherwise
{
  M.resetMeasure(true);   // no canvas in Node
  const w10 = M.lineWidth('Hello', 10);
  const table = [...'Hello'].reduce((a, c) => a + M.advance(c), 0) / 1000 * 10;
  ok(near(w10, table / 0.718, 1e-9), 'the width is the advance times the size the app draws text at (1 / 0.718)', `${w10} vs ${table}`);
  ok(w10 > table * 1.3, 'letters are about 39% wider than before');
  const sub = { pts: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 70, y: 0 }, { x: 100, y: 0 }], closed: false };
    const narrow = P.layoutOnPath(sub, 'Hello', { h: 10 });
  ok(narrow.glyphs.length === 5 && narrow.dropped === 0, 'text on a path lays out every letter');
  ok(near(narrow.total, M.lineWidth('Hello', 10), 1e-6), 'the run is as long as the line the app draws');
  // a measuring canvas, as the page has one: the letter widths come from it
  const asked = [];
  globalThis.document = { createElement: () => ({ getContext: () => ({ set font(v) { asked.push(v); }, set fontKerning(v) {}, measureText: (c) => ({ width: 700, actualBoundingBoxAscent: c === 'H' ? 160 : 0 }) }) }) };
  M.resetMeasure();
  ok(M.advance('x') === 700 && asked.length >= 1 && /1000px/.test(asked[0]), 'with a canvas the advance is measured at a large size');
  ok(near(M.lineWidth('ab', 10), 1400 / 1000 * 10 / 0.718, 1e-9), 'the built-in face uses the app ratio 0.718');
  ok(near(M.emOf('Some Font'), 1 / 0.8, 1e-9), 'a named font uses the capital height measured in the page');
  delete globalThis.document;
  M.resetMeasure(true);
}

// ============================================================ PDF export plan, mask sets kept whole
{
  const boards = [{ id: 1, name: 'A', x0: 0, y0: 0, x1: 10, y1: 10 }, { id: 2, name: 'B', x0: 20, y0: 0, x1: 30, y1: 10 }];
  const one = X.planFiles(boards, { format: 'pdf', docName: 'Badge sheet' }, 1);
  ok(one.length === 1 && one[0].pages === 2 && one[0].file.endsWith('.pdf') && /Badge/.test(one[0].file), 'a PDF is one file with a page for each artboard');
  ok(X.planFiles([], { format: 'pdf' }, 1).length === 0, 'no artboards, no file');
  const svg2 = X.planFiles(boards, { format: 'svg' }, 1);
  ok(svg2.length === 2, 'SVG stays one file per artboard');
  const box = { x0: 0, y0: 0, x1: 10, y1: 10 };
  const s = (id, x0, clip) => ({ id, box: { x0, y0: 0, x1: x0 + 5, y1: 5 }, ...(clip ? { clip } : {}) });
  const mask = s('m', 2, { m: 7, r: 's' }), inside = s('a', 3, { m: 7, r: 'm' }), outsideMember = s('b', 40, { m: 7, r: 'm' });
  const other = s('c', 41, { m: 8, r: 'm' }), plain = s('d', 50);
  const got = B.shapesOn([mask, inside, outsideMember, other, plain], box).map((x) => x.id);
  ok(got.join() === 'm,a,b', 'a mask set that touches the board is kept whole, others are left out', got.join());
  ok(B.shapesOn([other, plain], box).length === 0, 'nothing off the board is kept');
  ok(!!lang['export.pages'] && !!lang['export.pdf.blends'], 'the PDF words are in the language file');
}

// ============================================================ the language file
{
  ok(Object.values(lang).every((v) => typeof v === 'string'), 'every string is a string');
  const bad = Object.entries(lang).filter(([k, v]) => /\b(colour|centre|grey|licence|organis|behaviour)/i.test(v));
  ok(bad.length === 0, 'US spelling', bad.map((b) => b[0]).join());
  const vendors = Object.values(lang).filter((v) => /\b(illustrator|photoshop|adobe|inkscape|affinity|corel|figma|sketch)\b/i.test(v));
  ok(vendors.length === 0, 'no vendor names in the strings');
}

done();

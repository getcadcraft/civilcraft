#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-props-parts.mjs — the parts of the Properties panel: which heading each one folds under, for every kind of object.
 *
 *   node bin/test-civilcraft-props-parts.mjs [--build dev] [--verbose]
 *
 * The panel folds by its headings: an h3.cv-h3 that is the panel's own child, and what follows it up to the next one (civilcraft.js afterRenderProps;
 * the shell's app-settings.js, mode 'flat'). A heading inside a box is content of the heading above. props-parts.js sets the drawn panel out for that.
 * The panels here are drawn by the app's own code (props-ui.js, features-ui.js, parcels-ui.js) on a small stand-in for the page and read by that rule.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const VERBOSE = process.argv.includes('--verbose');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);

// ---- the page: only what el() and the panels ask of it; as in a browser, a node has one place and putting it elsewhere moves it
class Box {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.on = {}; this.dataset = {}; this.style = {}; this.className = ''; this.classList = { add: (c) => { this.className += ' ' + c; } }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  put(list, i) { for (const c of list) { if (c instanceof Box) { if (c.parentNode) { const was = c.parentNode, k = was.childNodes.indexOf(c); was.childNodes.splice(k, 1); if (was === this && k < i) i--; } c.parentNode = this; } this.childNodes.splice(i++, 0, c); } }
  append(...list) { this.put(list, this.childNodes.length); }
  prepend(...list) { this.put(list, 0); }
  before(...list) { this.parentNode.put(list, this.parentNode.childNodes.indexOf(this)); }
  replaceChildren(...list) { for (const c of this.childNodes) if (c instanceof Box) c.parentNode = null; this.childNodes = []; this.append(...list); }
  get children() { return this.childNodes.filter((c) => c instanceof Box); }
  get firstElementChild() { return this.children[0] || null; }
  /** 'tag', '.class', '[attr]' and tag.class, and several of them with commas. */
  matches(sel) { return sel.split(',').some((s) => { const [, tag, cls, at] = /^([a-z0-9]*)(?:\.([\w-]+))?(?:\[([\w-]+)\])?$/.exec(s.trim()); return (!tag || this.tagName === tag.toUpperCase()) && (!cls || this.className.split(' ').includes(cls)) && (!at || at in this.attrs); }); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelector(sel) { return this.all().find((n) => n.matches(sel)) || null; }
  querySelectorAll(sel) { return this.all().filter((n) => n.matches(sel)); }
  getContext() { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop: () => {} })) }); }   // a parcel style's swatch
  get textContent() { return this.childNodes.map((c) => (c instanceof Box ? c.textContent : String(c))).join(''); }
  set textContent(v) { this.childNodes = [String(v)]; }
}
globalThis.document = { createElement: (tag) => new Box(tag), activeElement: null };
globalThis.window = globalThis;
document.documentElement = new Box('html'); globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });

const { init, t } = await mod('i18n.js');
init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await mod('project.js'), { unitOf } = await mod('units.js'), { mountProps } = await mod('props-ui.js'), { createFeatures } = await mod('features-ui.js'), { createParcels } = await mod('parcels-ui.js'), { el } = await mod('ui-util.js');
const { ownParts } = await mod('props-parts.js').catch(() => ({ ownParts: () => {} }));   // a build without it: the panel as it is drawn

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? '\n       got ' + JSON.stringify(x) : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);

const HEAD = 'h3.cv-h3';
/** A panel by the folding rule: [{ head, nodes }], the first without a heading (it never folds). */
const parts = (panel) => panel.children.reduce((out, n) => { if (n.matches(HEAD)) out.push({ head: n.textContent, nodes: [] }); else out.at(-1).nodes.push(n); return out; }, [{ head: null, nodes: [] }]);
/** The heading an element folds under: null = above the first heading, undefined = not in the panel. */
const under = (panel, sel) => parts(panel).find((f) => f.nodes.some((n) => n.matches(sel) || n.querySelector(sel)))?.head;
const heads = (panel) => parts(panel).slice(1).map((f) => f.head);
const place = (panel, sel) => panel.children.findIndex((n) => n.matches(sel) || n.querySelector(sel));
const boxedHeads = (panel) => panel.children.filter((n) => n.querySelector(HEAD)).map((n) => n.querySelector(HEAD).textContent);
const DEL = '.cv-danger';

console.log('== the rule');
{
  const h = (x) => el('h3', { className: 'cv-h3' }, x), p = (x) => el('p', { ['data-' + x]: '' }, x), box = (x) => el('div', { ['data-box-' + x]: '' }, h(x), p('in-' + x)), del = () => el('div', { className: 'cv-actions' }, el('button', { className: 'btn-line cv-danger' }, 'Delete'));
  const read = (panel) => panel.children.map((n) => (n.matches(HEAD) ? '#' : '') + (n.textContent || n.tagName));
  const make = (...nodes) => { const d = el('div', {}, ...nodes); ownParts(d); return d; };
  same(read(make(p('a'), h('One'), p('b'), box('Two'), box('Three'), h('Four'), p('c'))), ['a', '#One', 'b', '#Two', 'in-Two', '#Three', 'in-Three', '#Four', 'c'], 'a heading in a box is moved out to stand before its box; the order of the parts stays');
  same(read(make(h('One'), p('b'), box('Two'), box('Three'), p('c'), p('d'), h('Four'), p('e'))), ['#One', 'b', 'c', 'd', '#Two', 'in-Two', '#Three', 'in-Three', '#Four', 'e'], 'what follows the boxes without a heading stays with the part above them, in its order');
  same(read(make(p('a'), h('One'), p('b'), del())), ['a', 'Delete', '#One', 'b'], 'Delete after the last part goes before the first heading');
  same(read(make(p('a'), h('One'), p('b'), box('Two'), del(), p('c'))), ['a', 'Delete', '#One', 'b', 'c', '#Two', 'in-Two'], '... after a box too');
  same(read(make(p('a'), el('div', { 'data-ap': 'pad-p1' }, 'Apply'), p('b'), h('One'), del())), ['a', 'Delete', 'Apply', 'b', '#One'], '... and above an Apply bar, which gets shorter when Apply is pressed');
  same(read(make(p('a'), h('One'), el('div', { className: 'cv-actions' }, el('button', { className: 'btn-line' }, 'Zoom'), el('button', { 'data-rt-del': '' }, 'Delete Return')))), ['a', 'ZoomDelete Return', '#One'], 'the Delete button of a curve return, with the buttons beside it');
  same(read(make(p('a'), h('One'), el('table', {}, el('button', { className: 'cv-danger' }, 'x')), el('div', { className: 'cv-actions' }, el('button', {}, 'Draw')))), ['a', '#One', 'x', 'Draw'], 'other buttons stay where they are');
  same(read(make(p('a'), p('b'), del())), ['a', 'b', 'Delete'], 'a panel with no heading does not fold: Delete stays at its end');
  same(read(make(box('Two'), box('Three'))), ['#Two', 'in-Two', '#Three', 'in-Three'], 'a panel of boxes only');
  const twice = make(p('a'), h('One'), p('b'), box('Two'), p('c'), del()), once = [...twice.children]; ownParts(twice);
  ok(once.length === 6 + 1 && twice.children.every((n, i) => n === once[i]), 'a panel already set out stays as it is', read(twice));
}

// ---- the panels
const sq = (x, y, w) => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + w }, { x, y: y + w }];
const p = new Project(), said = [];
p.change('units', (s) => { s.units = 'm'; });
p.setPoints([['1', 0, 0, 100], ['2', 100, 0, 101], ['3', 100, 100, 103], ['4', 0, 100, 102]].map(([n, x, y, z]) => ({ n, x, y, z, d: '' })), 'four');
p.change('objects', (s) => {
  s.features.push({ id: 'f1', name: 'Swale', use: 'design', closed: false, daylight: false, cut: 2, fill: 3, pts: [{ x: 10, y: 10, z: 100 }, { x: 40, y: 18, z: 100.5 }, { x: 60, y: 10, z: 101 }] });
  s.parcels = [{ id: 'r1', name: 'Lot 1', pts: sq(10, 30, 20) }];
  s.alignments.push({ id: 'a1', name: 'Straight', start: 0, pis: [{ x: 10, y: 70, r: 0 }, { x: 65, y: 70, r: 0 }], pvis: [] }, { id: 'a2', name: 'Curved', start: 0, pis: [{ x: 40, y: 80, r: 0 }, { x: 80, y: 80, r: 10 }, { x: 80, y: 40, r: 0 }], pvis: [] });
  s.pads.push({ id: 'p1', name: 'Pad 1', pts: sq(40, 40, 10), z: 101.5, cut: 2, fill: 3 });
});
const ui = { props: el('div'), propsH: el('div') }, units = () => p.state.units, sel = { kind: null, id: null };
const numInput = (value, fn, { label, id } = {}) => el('input', { type: 'text', value: String(value ?? ''), 'aria-label': label, id });
const row = (k, v) => [el('span', {}, k), typeof v === 'string' ? el('span', {}, v) : v];
const findAl = (id) => p.state.alignments.find((x) => x.id === id), findPad = (id) => p.state.pads.find((x) => x.id === id);
const command = (c) => said.push(c), button = (k) => () => el('button', { ['data-' + k]: '' }), none = { block: () => [] };
const common = { el, project: () => p, units, say: () => {}, numInput, row, select: () => {}, command, eg: () => p.eg(), graded: () => p.graded(), hot: () => {}, armPick: () => {}, pickBtn: () => el('button') };
const flUi = createFeatures(common), pcUi = createParcels({ ...common, root: el('div'), tool: () => {}, refocus: () => {}, download: () => {}, fileStem: () => 'job', selected: () => sel, redraw: () => {}, planEl: () => null });
const props = mountProps({ project: p, ui, units, u: () => unitOf(units()), say: () => {}, graded: () => p.graded(), eg: () => p.eg(), findAl, findPad, net: () => p.state.network, command, numInput, row, sel, picked: new Set(),
  armPick: () => {}, refresh: () => {}, renderProps: () => {}, showProfile: () => {}, hot: () => {}, pickBtn: () => el('button'), autoApply: () => false, download: () => {}, fileStem: () => 'job', flUi, pcUi, msUi: none, rvUi: none, wmUi: none, tvUi: none,
  tpUi: { materialsBlock: () => [], terrainBlock: () => [el('h3', { className: 'cv-h3' }, t('tpl.tt.head')), el('p', { 'data-tt': '' })] }, mgUi: { block: () => [], objectBlock: () => [] }, coUi: { list: () => [], open: () => {} }, slUi: { open: () => {} }, profUi: none,
  skUi: { button: button('stake') }, abUi: { button: button('asbuilt') }, swUi: { button: button('swept') }, ppUi: { open: () => {} } });

/** Draw a panel as civilcraft.js renderProps does: the content, then its parts set out. */
const draw = (fn) => { fn(); ownParts(ui.props); return ui.props; };
const common2 = (panel) => {
  same(boxedHeads(panel), [], 'no heading is left inside a box');
  ok(new Set(heads(panel)).size === heads(panel).length, 'every heading is there once', heads(panel));
};
const onTop = (panel) => {
  same(under(panel, DEL), null, 'Delete stands above the first heading: no fold hides it');
  said.length = 0; for (const b of panel.querySelectorAll(DEL)) for (const f of b.on.click || []) f();
  same(said, ['delete'], 'there is one Delete button and it deletes');
};

console.log('\n== nothing selected');
{
  const panel = draw(() => props.projectProps());
  same(under(panel, '[data-vol-cut]'), t('cv.ew.head'), 'cut and fill are under Earthwork, not under the list of pads');
  same(heads(panel).slice(0, 4), [t('cv.props.alignments'), t('cv.props.pads'), t('cv.ew.head'), t('tpl.tt.head')], 'the headings in the order they had');
  common2(panel);
}
console.log('\n== a feature line');
{
  const panel = draw(() => ui.props.replaceChildren(...flUi.props(p.state.features[0]), props.cornersBlock('feature', 'f1'), props.transformBlock('feature', 'f1')));
  same(heads(panel).slice(-2), [t('cv.corners.head'), t('cv.tx.head')], 'Corners and Move, copy and rotate are the last headings');
  same([under(panel, '[data-cv-corner-row]'), under(panel, '[data-cv-tx-move]')], [t('cv.corners.head'), t('cv.tx.head')], 'each folds its own part');
  common2(panel); onTop(panel);
  const link = el('div', { 'data-ls-link': '' });
  ui.props.replaceChildren(...flUi.props(p.state.features[0]), props.cornersBlock('feature', 'f1'), props.transformBlock('feature', 'f1'), link);
  const was = heads(ui.props).at(-1); ownParts(ui.props);
  same(under(ui.props, '[data-ls-link]'), was, 'what the line follows (added last, without a heading) stays under the heading it was under');
}
console.log('\n== a parcel');
{
  const del = () => el('div', { className: 'cv-actions' }, el('button', { className: 'btn-line btn-sm-cc btn-danger cv-danger', onclick: () => command('delete') }, t('fl.props.delete')));
  const panel = draw(() => ui.props.replaceChildren(...pcUi.props(p.state.parcels[0]), props.cornersBlock('parcel', 'r1'), props.transformBlock('parcel', 'r1'), del()));
  same(heads(panel).slice(-3), [t('pc.legal'), t('cv.corners.head'), t('cv.tx.head')], 'Legal description, Corners, Move, copy and rotate');
  same([under(panel, '[data-pc-legal]'), under(panel, '[data-cv-corner-row]'), under(panel, '[data-cv-tx-move]')], [t('pc.legal'), t('cv.corners.head'), t('cv.tx.head')], 'each folds its own part');
  common2(panel); onTop(panel);
}
for (const [id, curves] of [['a1', false], ['a2', true]]) {
  console.log('\n== an alignment ' + (curves ? 'with a curve' : 'without curves'));
  const panel = draw(() => props.alignmentProps(findAl(id))), H = heads(panel), at = H.indexOf(t('cv.tan.head'));
  same(H.slice(at - 1, at + 2), [t('cv.al.pis'), t('cv.tan.head'), t('cv.tx.head')], 'Tangent from two points and Move, copy and rotate are headings after the PIs');
  same([under(panel, '[data-pi-table]'), under(panel, '[data-cv-tan-apply]'), under(panel, '[data-cv-tx-move]')], [t('cv.al.pis'), t('cv.tan.head'), t('cv.tx.head')], 'each folds its own part');
  const first = t('cv.al.tangent', { b: '' }).trim().slice(0, 12), note = parts(panel).find((f) => f.nodes.some((n) => n.textContent.startsWith(first)));
  same(note?.head, t(curves ? 'cv.al.curves' : 'cv.al.pis'), 'the direction of the first tangent is under ' + t(curves ? 'cv.al.curves' : 'cv.al.pis') + ', as before');
  common2(panel); onTop(panel);
  ok(place(panel, '[data-swept]') >= 0 && under(panel, '[data-swept]') === null, 'Swept path stays above the first heading (FX.350)');
}
console.log('\n== a pad');
{
  const panel = draw(() => props.padProps(p.state.pads[0]));
  same(['[data-cv-corner-row]', '[data-pad-line-draw]', '[data-cv-tx-move]', '[data-vol-cut]'].map((s) => under(panel, s)), ['cv.corners.head', 'cv.pad.lines.head', 'cv.tx.head', 'cv.ew.head'].map((k) => t(k)), 'Corners, Feature lines in this pad, Move, copy and rotate and Earthwork fold their own part');
  common2(panel); onTop(panel);
  ok(place(panel, DEL) < place(panel, '[data-ap]'), 'Delete is above the Apply bar', [place(panel, DEL), place(panel, '[data-ap]')]);
}

console.log('\n== the page');
{
  const src = fs.readFileSync(path.join(APP, 'civilcraft.js'), 'utf8'), fn = /\n  function renderProps\(force\) \{\n([\s\S]*?)\n  \}\n/.exec(src.replace(/\r/g, ''))?.[1] || '';
  const order = ['renderPropsBody()', 'ownParts(ui.props)', 'scrollTop = keep.top', '.focus(', 'afterRenderProps()'].map((x) => fn.indexOf(x));
  ok(order.every((v, i) => v >= 0 && (!i || v > order[i - 1])), 'renderProps sets the parts out after it draws the panel, before it puts the scroll position and the focus back and folds', order);
}

console.log(`\n${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

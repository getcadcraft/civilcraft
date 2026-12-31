#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-pad-parts.mjs — the parts of a pad's Properties: which heading each one folds under.
 *
 *   node bin/test-civilcraft-pad-parts.mjs [--build dev] [--verbose]
 *
 * The Properties panel folds by its headings: an h3.cv-h3 that is the panel's own child, and what follows it up to the next one
 * (civilcraft.js afterRenderProps; the shell's app-settings.js, mode 'flat'). A heading inside a box is content of the heading above.
 * Here the real panel code (props-ui.js padProps) draws a pad on a small stand-in for the page, and its parts are read by that rule.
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

// ---- the page: only what el() and the panel ask of it; as in a browser, a node has one place and appending it elsewhere moves it
class Box {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.on = {}; this.dataset = {}; this.style = {}; this.className = ''; this.classList = { add: (c) => { this.className += ' ' + c; } }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  append(...list) { for (const c of list) { if (c instanceof Box) { if (c.parentNode) c.parentNode.childNodes = c.parentNode.childNodes.filter((x) => x !== c); c.parentNode = this; } this.childNodes.push(c); } }
  replaceChildren(...list) { for (const c of this.childNodes) if (c instanceof Box) c.parentNode = null; this.childNodes = []; this.append(...list); }
  get children() { return this.childNodes.filter((c) => c instanceof Box); }
  get firstElementChild() { return this.children[0] || null; }
  matches(sel) { const [tag, cls] = sel.split('.'); return this.tagName === tag.toUpperCase() && (!cls || this.className.split(' ').includes(cls)); }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  get textContent() { return this.childNodes.map((c) => (c instanceof Box ? c.textContent : String(c))).join(''); }
  set textContent(v) { this.childNodes = [String(v)]; }
}
globalThis.document = { createElement: (tag) => new Box(tag), activeElement: null };
globalThis.window = globalThis;

const { init, t } = await mod('i18n.js');
init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await mod('project.js'), { unitOf } = await mod('units.js'), { mountProps } = await mod('props-ui.js'), { el } = await mod('ui-util.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? '\n       got ' + JSON.stringify(x) : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);

const HEAD = 'h3.cv-h3', SQUARE = [[5, 5], [15, 5], [15, 15], [5, 15]], CROSSED = [[5, 5], [15, 5], [5, 15], [15, 15]];
/** Four survey points 20 m apart and Pad 1 with its Properties drawn. `after`: the headings of the block that comes before Corners (merge-ui.js objectBlock). */
function panel(pts, after) {
  const p = new Project(), said = [];
  p.change('units', (s) => { s.units = 'm'; });
  p.setPoints([['1', 0, 0, 100], ['2', 20, 0, 101], ['3', 20, 20, 103], ['4', 0, 20, 102]].map(([n, x, y, z]) => ({ n, x, y, z, d: '' })), 'four');
  p.change('pad', (s) => { s.pads.push({ id: 'p1', name: 'Pad 1', pts: pts.map(([x, y]) => ({ x, y })), z: 101.5, cut: 2, fill: 3 }); });
  const ui = { props: el('div'), propsH: el('div') }, units = () => p.state.units;
  const props = mountProps({ project: p, ui, units, u: () => unitOf(units()), say: () => {}, graded: () => p.graded(), eg: () => p.eg(), findPad: (id) => p.state.pads.find((x) => x.id === id), command: (c) => said.push(c),
    numInput: (value, fn, { label, id } = {}) => el('input', { type: 'text', value: String(value ?? ''), 'aria-label': label, id }), row: (k, v) => [el('span', {}, k), typeof v === 'string' ? el('span', {}, v) : v],
    armPick: () => {}, refresh: () => {}, hot: () => {}, pickBtn: () => el('button'), autoApply: () => false, tpUi: { materialsBlock: () => [] }, picked: new Set(), sel: { kind: 'pad', id: 'p1' },
    mgUi: { objectBlock: () => after.flatMap((k) => [el('h3', { className: 'cv-h3' }, t(k)), el('p', { 'data-of': k })]) } });
  const draw = () => props.padProps(p.state.pads[0]);
  /** The panel by the folding rule: [{ head, nodes }], the first without a heading (never folded). */
  const parts = () => ui.props.children.reduce((out, n) => { if (n.matches(HEAD)) out.push({ head: n.textContent, nodes: [] }); else out.at(-1).nodes.push(n); return out; }, [{ head: null, nodes: [] }]);
  /** The heading an element folds under; undefined when it is not in the panel. */
  const under = (test) => parts().find((f) => f.nodes.some((n) => test(n) || n.all().some(test)))?.head;
  draw();
  return { ui, said, draw, parts, under, heads: () => parts().slice(1).map((f) => f.head) };
}
const has = (k, v) => (n) => k in n.attrs && (v === undefined || n.attrs[k] === v);
const del = (n) => n.tagName === 'BUTTON' && n.className.split(' ').includes('cv-danger');
const OWN = ['Corners', 'Feature lines in this pad', 'Move, copy and rotate', 'Earthwork'];

for (const [what, pts, after] of [['a pad that grades', SQUARE, ['mg.head', 'tn.ob.head', 'tpl.zone.head']], ['a pad whose outline crosses itself (no "Layers on this object")', CROSSED, ['mg.head', 'tn.ob.head']]]) {
  console.log('\n== ' + what);
  const j = panel(pts, after);
  same(j.heads(), [t('sides.head'), ...after.map((k) => t(k)), ...OWN], 'each part of the panel has a heading that folds it, in the order they had');
  const last = j.parts().find((f) => f.head === t(after.at(-1)));
  ok(last.nodes.length === 1 && has('data-of', after.at(-1))(last.nodes[0]), `"${last.head}" holds its own content only`, last.nodes.length);
  same(j.under(has('data-cv-corner-row', '3')), 'Corners', 'the corner table is under Corners');
  same(j.under(has('data-pad-line-draw')), 'Feature lines in this pad', 'the button that draws a line in the pad is under Feature lines in this pad');
  same(j.under(has('data-cv-tx-move')), 'Move, copy and rotate', 'Move is under Move, copy and rotate');
  same(j.under(has('data-cv-tx-rotate')), 'Move, copy and rotate', '... and Rotate');
  same(j.under(pts === SQUARE ? has('data-vol-cut') : (n) => /^Pad 1: The pad outline crosses itself/.test(n.textContent)), 'Earthwork', pts === SQUARE ? 'Cut is under Earthwork' : 'what is wrong with the pad is under Earthwork');
  same(j.under(del), null, 'Delete stands above the first heading: no fold hides it');
  const at = (test) => j.ui.props.children.findIndex((n) => test(n) || n.all().some(test));
  ok(at(del) >= 0 && at(del) < at(has('data-ap')), '... and above the Apply bar, which gets shorter when Apply is pressed: Delete does not move up under the pointer', [at(del), at(has('data-ap'))]);
  ok(!j.ui.props.children.some((n) => n.all().some((x) => x.matches(HEAD))), 'no heading is left inside a box');
  const btn = j.ui.props.all().filter(del);
  btn.forEach((b) => (b.on.click || []).forEach((f) => f()));
  same([btn.length, j.said], [1, ['delete']], 'there is one Delete button and it deletes');
  const before = j.heads(); j.draw();
  same(j.heads(), before, 'drawn again, the panel has the same headings once each');
}

console.log(`\n${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

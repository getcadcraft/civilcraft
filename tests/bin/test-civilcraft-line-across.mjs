#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-line-across.mjs — Line across in the Intersection grading panel, when a line it is clicked on has no elevation there.
 *
 *   node bin/test-civilcraft-line-across.mjs [--build dev] [--verbose]
 *
 * The real panel (intersection-ui.js) draws itself on a small stand-in for the page; the test presses its Line across button and gives the two
 * clicks on the plan. Site, by hand: Main Street along y 0 and Oak Lane along y -60, x 0 to 200; Main Street is level at 100, and Oak Lane has
 * no profile, a profile over its first half only, or one over all of it.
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

// ---- the page: only what the panel and float-panel.js ask of it
const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
class Box {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.on = {}; this.dataset = {}; this.style = {}; this.className = ''; this.classList = { add() {}, toggle() {} }; }
  get ownerDocument() { return globalThis.document; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k.startsWith('data-')) this.dataset[camel(k.slice(5))] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ||= []).push(f); }
  append(...list) { for (const c of list) { if (c instanceof Box) c.parentNode = this; this.childNodes.push(c); } }
  insertBefore(c) { this.append(c); }
  replaceChildren(...list) { this.childNodes = []; this.append(...list); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); }
  get children() { return this.childNodes.filter((c) => c instanceof Box); }
  get lastElementChild() { return this.children.at(-1) || null; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) { const m = /^\[([\w-]+)\]$/.exec(sel), c = /^\.([\w-]+)$/.exec(sel); if (!m && !c) throw new Error('the stand-in page does not read ' + sel); return this.all().filter((b) => (m ? m[1] in b.attrs || camel(m[1].replace(/^data-/, '')) in b.dataset : b.className.split(' ').includes(c[1]))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }; }
  click() { for (const f of this.on.click || []) f({ target: this, preventDefault() {}, stopPropagation() {} }); }
}
globalThis.window = globalThis;
Object.assign(globalThis, { innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {} });
globalThis.document = { createElement: (tag) => new Box(tag), activeElement: null, defaultView: globalThis };

const { init } = await mod('i18n.js'), EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
init({ strings: EN });
const { Project } = await mod('project.js'), { cleanGroup } = await mod('feature-groups.js'), { createRuledSync } = await mod('intersection-corridor.js'), { createIntersections } = await mod('intersection-ui.js'), { el } = await mod('ui-util.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? '\n       got ' + JSON.stringify(x) : '')); } };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, a);
const words = (key, v = {}) => { if (typeof EN[key] !== 'string') return '(no words for ' + key + ')'; return EN[key].replace(/\{(\w+)\}/g, (_, k) => String(v[k])); };
const later = () => new Promise((r) => setTimeout(r, 0));

const LEVEL = [{ sta: 0, z: 100 }, { sta: 200, z: 100 }], HALF = [{ sta: 0, z: 90 }, { sta: 100, z: 90 }], ALL = [{ sta: 0, z: 90 }, { sta: 200, z: 92 }];
/** The panel on a site with one grading. `press` = the button, then clicks on the plan at [x, y]; it gives how many of them the tool took. A function among
 *  the clicks is something done elsewhere in between, such as Undo in the panel. */
function site(oak, group = { ixg: true }) {
  const p = new Project(), said = [], root = el('div');
  let job = null, picked = null;
  p.change('site', (s) => {
    s.units = 'ft';
    s.alignments.push({ id: 'a1', name: 'Main Street', pis: [{ x: 0, y: 0 }, { x: 200, y: 0 }], start: 0, pvis: LEVEL }, { id: 'a2', name: 'Oak Lane', pis: [{ x: 0, y: -60 }, { x: 200, y: -60 }], start: 0, pvis: oak });
    s.offsetAlignments = [{ id: 'oa1', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }], vt: [{ sta: 0, slope: 0 }] }];   // 12 left of Oak Lane: y -48
    s.featureGroups = [cleanGroup({ id: 'fg1', name: 'Grading 1', on: true, members: [], ...group })]; s.seq = 10;
  });
  createRuledSync().watch(p);
  const ui = createIntersections({ root, el, project: () => p, units: () => 'ft', say: (m) => said.push(m), select: (x) => { picked = x; }, command() {}, fit() {}, selection: () => picked, tol: () => 2, armPick: (label, cb) => { job = cb; }, planEl: () => null });
  ui.open('fg1');
  const press = async (...clicks) => {
    said.length = 0; job = null; root.querySelector('[data-ix-across]').click();
    let n = 0;
    for (const c of clicks) { if (typeof c === 'function') { c(); continue; } const [x, y] = c, f = job; job = null; if (!f) break; n++; f({ x, y }); await later(); }
    return n;
  };
  return { p, said, press, lines: () => p.state.features.map((f) => f.pts.map((q) => [q.x, q.y, q.z])), members: () => p.state.featureGroups[0].members.length, undos: () => p.undoStack.length, picked: () => picked, profile: (pvis) => p.change('profile', (s) => { s.alignments[1].pvis = pvis; }) };
}
const refused = (name) => words('ix.across.noz', { name });

{ // both lines have elevations: as it was
  const S = site(ALL), n0 = S.undos();
  await S.press([100, 0], [100, -60]);
  same(S.lines(), [[[100, 0, 100], [100, -60, 91]]], 'both have elevations: the line runs from 100 to 91');
  same(S.said, [words('ix.across.added', { name: words('ix.across.name', { n: 1 }) })], 'and only its own words are said');
  ok(S.members() === 1 && S.undos() === n0 + 1 && S.picked()?.kind === 'feature', 'it is in the grading, one undo step, selected', [S.members(), S.undos() - n0, S.picked()]);
}
{ // Oak Lane has no profile
  const S = site([]), n0 = S.undos();
  await S.press([100, 0], [100, -60]);
  same(S.lines(), [], 'the second line has no profile: no line at elevation 0 is made');
  same(S.said, [refused('Oak Lane')], 'the status line names Oak Lane');
  ok(S.members() === 0 && S.undos() === n0 && !S.picked(), 'nothing else changes: no member, no undo step, no selection', [S.members(), S.undos() - n0, S.picked()]);
  const took = await S.press([100, -60], [100, 0]);
  same([took, S.lines(), S.said], [1, [], [refused('Oak Lane')]], 'clicked first, it is refused at once: no second click is asked for');
  await S.press([100, -48], [100, 0]);
  same([S.lines(), S.said], [[], [refused('Oak edge')]], 'an offset alignment of it is refused by its own name');
}
{ // a profile over the first half: what counts is the place, not whether there is a profile
  const S = site(HALF);
  await S.press([150, 0], [150, -60]);
  same([S.lines(), S.said], [[], [refused('Oak Lane')]], 'past the end of its profile: refused');
  await S.press([50, 0], [50, -60]);
  same(S.lines(), [[[50, 0, 100], [50, -60, 90]]], 'inside its profile: made');
  S.profile(ALL); await S.press([150, 0], [150, -60]);
  same(S.lines()[1], [[150, 0, 100], [150, -60, 91.5]], 'with a profile that reaches there the refused line can be drawn');
}
{ // the profile of the first line goes between the two clicks
  const S = site([]); S.profile(ALL);
  await S.press([100, -60], () => S.p.undo(), [100, 0]);
  same([S.lines(), S.said], [[], [refused('Oak Lane')]], 'the first line lost its profile before the second click: refused');
}
{ // an elevation of exactly 0 is an elevation
  const S = site([{ sta: 0, z: 0 }, { sta: 200, z: 0 }]);
  await S.press([100, 0], [100, -60]);
  same(S.lines(), [[[100, 0, 100], [100, -60, 0]]], 'a profile at elevation 0 (sea level) is not taken for a missing one');
}
{ // an intersection that is horizontal only: it has no surface, and the panel says why; it works as it did
  const S = site([], { ix: true, plan: true });
  await S.press([100, 0], [100, -60]);
  same(S.lines(), [[[100, 0, 100], [100, -60, 0]]], 'horizontal only: the line is drawn');
  S.profile(ALL);
  same(S.lines(), [[[100, 0, 100], [100, -60, 91]]], 'and takes the elevation when Oak Lane gets its profile');
}

console.log(`${fail ? 'FAILED' : 'ok'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-pad-properties.mjs — a pad's Properties as a person uses them: a value typed in a box, Enter, Apply.
 *
 *   node bin/test-civilcraft-pad-properties.mjs [--build dev] [--verbose]
 *
 * The real panel code (props-ui.js padProps, sides-ui.js, apply-draft-ui.js, pad-edit.js) on a small stand-in for the page, with the
 * real project behind it: four survey points 20 m apart and a 10 × 10 m pad. The number box is civilcraft.js's numInput, line for line.
 *
 * What keeps a pad out of the proposed surface is on the status line as soon as a change brings it, in the words of the Earthwork part.
 * A slope or a wall size a box does not take is answered with the range it does take.
 * Limits: elevations, corner coordinates and slopes stop where the app no longer keeps or grades them right; each limit is shown with its
 * reason (what goes wrong past it). Were that repaired one day, the limit could be moved.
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

// ---- the page: only what el() and the panel ask of it
class Ev { constructor(type, init = {}) { this.type = type; this.isTrusted = false; Object.assign(this, init); } preventDefault() {} }
class Node0 {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.kids = []; this.attrs = {}; this.on = {}; this.dataset = {}; this.style = {}; this.value = ''; this.checked = false; this.disabled = false; this.hidden = false; this.className = ''; this.classList = { add: (c) => { this.className += ' ' + c; }, remove: () => {} }; }
  setAttribute(k, v) { if (k === 'value') this.value = String(v); else if (k === 'id') this.id = String(v); else if (k === 'disabled') this.disabled = true; else if (k === 'checked') this.checked = true; this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  dispatchEvent(e) { e.target = this; for (const f of this.on[e.type] || []) f(e); return true; }
  append(...c) { this.kids.push(...c); }
  replaceChildren(...c) { this.kids = c; }
  get textContent() { return this.kids.map((k) => (typeof k === 'object' ? k.textContent : String(k))).join(''); }
  set textContent(v) { this.kids = [String(v)]; }
  *all() { for (const k of this.kids) if (k instanceof Node0) { yield k; yield* k.all(); } }
  find(test) { for (const k of this.all()) if (test(k)) return k; return null; }
}
globalThis.Event = Ev;
globalThis.document = { createElement: (t) => new Node0(t), activeElement: null };
globalThis.window = globalThis;

(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await mod('project.js'), U = await mod('units.js'), { mountProps } = await mod('props-ui.js'), { el } = await mod('ui-util.js');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? '\n       got ' + JSON.stringify(x) : '')); } };
const section = (s) => console.log('\n== ' + s);

/** The job of four points with Pad 1, its Properties open: { p, pad(), status(), type(id or label, text), press(attribute), edit(fn), ... }. */
function job({ pad = {}, atOnce = false } = {}) {
  const p = new Project();
  p.change('units', (s) => { s.units = 'm'; });
  p.setPoints([['1', 0, 0, 100], ['2', 20, 0, 101], ['3', 20, 20, 103], ['4', 0, 20, 102]].map(([n, x, y, z]) => ({ n, x, y, z, d: '' })), 'four');
  p.change('pad', (s) => { s.pads.push({ id: 'p1', name: 'Pad 1', pts: [[5, 5], [15, 5], [15, 15], [5, 15]].map(([x, y]) => ({ x, y })), z: 101.5, cut: 2, fill: 3, ...pad }); });
  const ui = { props: el('div'), propsH: el('div') }, units = () => p.state.units, u = () => U.unitOf(units());
  let status = '', untilChange = '', auto = atOnce;
  const say = (msg, opts = {}) => { status = msg; untilChange = opts?.untilChange === true ? msg : ''; };
  const numInput = (value, onCommit, { label, id, calc = true, station = false } = {}) => {
    const inp = el('input', { type: 'text', value: value ?? '', 'aria-label': label, id });
    inp.addEventListener('change', () => {
      let v = inp.value;
      if (calc && !station && v.trim() !== '' && !U.isNum(v)) {
        const r = U.readLength(v, units());
        if (!r.ok) { inp.setAttribute('aria-invalid', 'true'); say(r.error); return; }
        v = String(Number(r.value.toFixed(9))); inp.value = v;
      }
      if (onCommit(v) === false) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
    });
    return inp;
  };
  const row = (k, v, id) => [el(id ? 'label' : 'span', { for: id }, k), typeof v === 'string' ? el('span', { className: 'v' }, v) : v];
  const props = mountProps({ project: p, ui, units, u, say, numInput, row, graded: () => p.graded(), eg: () => p.eg(), findPad: (id) => p.state.pads.find((x) => x.id === id), command: () => {}, armPick: () => {}, refresh: () => {},
    hot: () => {}, pickBtn: () => el('button'), autoApply: (v) => { if (v !== undefined) auto = v; return auto; }, tpUi: { materialsBlock: () => [] }, mgUi: { objectBlock: () => [] }, picked: new Set(), sel: { kind: 'pad', id: 'p1' } });
  const show = () => props.padProps(p.state.pads[0]);
  p.on(() => { if (untilChange && status === untilChange) status = ''; untilChange = ''; show(); });
  show();
  const box = (k) => ui.props.find((n) => n.tagName === 'INPUT' && (n.id === k || n.attrs['aria-label'] === k));
  return { p, show, pad: () => p.state.pads[0], status: () => status, box, apply: () => ui.props.find((n) => 'data-ap-apply' in n.attrs),
    type(k, text) { const b = box(k); status = ''; b.value = text; b.dispatchEvent(new Ev('change')); return b; },
    press(a) { const b = ui.props.find((n) => a in n.attrs); status = ''; b.dispatchEvent(new Ev('click')); },
    pick(id, value) { const s = ui.props.find((n) => n.id === id); s.value = value; s.dispatchEvent(new Ev('change')); },
    red: () => { const r = ui.props.find((n) => n.className === 'cv-report is-error'); return r ? r.textContent : ''; },
    text: () => ui.props.textContent };
}
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m, a);
/** Level ground at 100, 40 x 40, a 10 x 10 pad in its middle; the whole job moved by (E, N). */
function flat(pad, E = 0, N = 0) {
  const p = new Project();
  p.change('units', (s) => { s.units = 'm'; });
  p.setPoints([[0, 0], [40, 0], [40, 40], [0, 40]].map(([x, y], i) => ({ n: String(i + 1), x: x + E, y: y + N, z: 100, d: '' })), 'flat');
  p.change('pad', (s) => { s.pads.push({ id: 'p1', name: 'Pad 1', pts: [[15, 15], [25, 15], [25, 25], [15, 25]].map(([x, y]) => ({ x: x + E, y: y + N })), z: 100, cut: 2, fill: 3, ...pad }); });
  return p;
}
const SLOPE = 'type a slope from 0.01 to 100, horizontal to 1 vertical: 3, 3:1, 33% or 18.4°.';

section('a pad\'s problem is on the status line when the change is made');
{
  const j = job();
  j.type('cv-pad-z', '101.6'); j.press('data-ap-apply');
  ok(j.status() === 'Applied: Pad 1.' && j.red() === '', 'a pad that grades: "Applied: Pad 1." as before', j.status());
  j.type('cv-pad-z', '100'); j.press('data-ap-apply');
  const why = '15 slope lines run off the surface before meeting it: the pad is too close to the surface\'s edge or too high/low.';
  ok(j.red() === 'Pad 1: ' + why, 'elevation 100: the Earthwork part names the problem', j.red());
  ok(j.status() === 'Applied: Pad 1. ' + why, '... and so does the status line after Apply', j.status());
  j.show();
  ok(j.status() === 'Applied: Pad 1. ' + why, 'drawing the panel again says nothing new', j.status());
  j.type('cv-pad-z', '101.5'); j.press('data-ap-apply');
  ok(j.status() === 'Applied: Pad 1.', 'put right: the problem is gone from the status line', j.status());
}
{
  const j = job(), cross = 'Pad 1: The pad outline crosses itself.';
  j.type('Corner 3 easting', '5');
  j.type('Corner 4 easting', '15');
  ok(j.red() === cross && j.status() === cross, 'corners 3 and 4 swapped in the Corners table: "' + cross + '"', [j.red(), j.status()]);
  j.type('Corner 4 easting', '5');
  j.type('Corner 3 easting', '15');
  ok(j.red() === '' && j.status() === '', 'swapped back: nothing to say', [j.red(), j.status()]);
  j.p.change('Move pad corner', (s) => { s.pads[0].pts[2].x = 5; s.pads[0].pts[3].x = 15; }, { keys: j.p.keysOf('pads', 'p1') });
  ok(j.status() === cross, 'a corner dragged on the plan (the same project change) is told too', j.status());
  j.p.undo();
  ok(j.status() === '' && j.red() === '', 'Undo: the line goes', j.status());
  for (const n of [3, 4]) j.type('Corner ' + n + ' northing', '5');
  j.type('Corner 3 easting', '12'); j.type('Corner 4 easting', '8');
  ok(j.status() === 'Pad 1: A pad needs at least three corners around some area.', 'all four corners on one line', j.status());
}
{
  const j = job({ atOnce: true });
  j.type('cv-pad-z', '100');
  ok(/^Pad 1: 15 slope lines run off/.test(j.status()), '"Apply each change at once": told as the value is typed', j.status());
  j.type('cv-pad-z', '101.5');
  j.type('cv-tx-dx', '8'); j.press('data-cv-tx-move');
  ok(/^Pad 1 moved\. \d+ slope lines run off/.test(j.status()), 'moved to the edge of the ground', j.status());
}

section('a value a box does not take: one line says what it does take');
{
  const j = job(), thick = 'Wall thickness: type a number from 0.001 to 100 m.', stays = () => !j.pad().pend && j.apply().disabled === true;
  for (const v of ['0', '-1', '', '1000']) {
    const b = j.type('Wall thickness', v);
    ok(j.status() === thick && b.attrs['aria-invalid'] === 'true' && b.value === v && stays(), 'Wall thickness ' + JSON.stringify(v) + ': ' + thick, j.status());
  }
  j.type('Wall thickness', 'abc');
  ok(/^Can't read "abc" as a length\./.test(j.status()), 'Wall thickness "abc": the line there was', j.status());
  j.type('Warn above a wall height of', '0');
  ok(j.status() === 'Warn above a wall height of: type a number from 0.001 to 1000 m.', 'the wall height that warns', j.status());
  for (const [k, name] of [['cv-pad-cut', 'Cut slope'], ['cv-pad-fill', 'Fill slope'], ['cv-pad-sd-max', 'Steepest slope the soil stands']]) for (const v of ['0', '-2', 'abc', '1e9', ...(k === 'cv-pad-sd-max' ? [] : [''])]) {
    const b = j.type(k, v);
    ok(j.status() === name + ': ' + SLOPE && b.attrs['aria-invalid'] === 'true' && stays(), name + ' ' + JSON.stringify(v) + ' is told', j.status());
  }
  j.pick('cv-pad-sd-m1', 'own');
  j.type('Side 2 cut slope', '0');
  ok(j.status() === 'Side 2 cut slope: ' + SLOPE, 'a side\'s own slope', j.status());
  j.press('data-ap-discard');
  j.type('cv-pad-cut', '0'); const b = j.type('cv-pad-cut', '1:2');
  ok(b.attrs['aria-invalid'] === undefined && j.status() === '' && j.pad().pend?.cut === 0.5, 'a good value after a bad one: the line goes', [j.status(), j.pad().pend?.cut]);
  j.type('Wall thickness', '0.001');
  ok(j.pad().pend?.sides?.wallT === 0.001, 'the thinnest wall is taken', j.pad().pend?.sides);
}
{
  // why 0.001: a wall thinner than the surface's own point spacing (0.0001) is lost, and the pad's edge with it
  const fill = (wallT) => flat({ z: 101, sides: { edges: [1, 2, 3, 4].map(() => ({ wall: true })), wallT, wallLimit: 1, maxSlope: null, u: 'm' } }).volumes().fill;
  near(fill(0.001), 100, 0.5, 'a 10 x 10 pad 1 m up behind walls 0.001 thick: 100 cu m');
  ok(fill(0.00001) < 50, 'walls 0.00001 thick: the volume is lost, so the box starts at 0.001', fill(0.00001));
}

section('limits: an elevation, a corner or a slope the app cannot keep or grade right is refused with the range');
{
  const j = job({ pad: { sides: { edges: [1, 2, 3, 4].map(() => ({ wall: true })), wallT: 0.3, wallLimit: 1, maxSlope: null, u: 'm' } } });
  const elev = 'A pad and its corners lie between -1,000,000 and 1,000,000 m: type an elevation in that range.';
  const coord = 'A pad\'s eastings and northings lie between -100,000,000 and 100,000,000 m: type a number in that range.';
  for (const v of ['1e308', '1e15', '1000000', '-1e6', '']) { const b = j.type('cv-pad-z', v); ok(j.status() === elev && b.attrs['aria-invalid'] === 'true' && !j.pad().pend, 'Elevation ' + JSON.stringify(v), j.status()); }
  for (const v of ['-430.5', '8848.86', '29031.7', '999999']) { j.type('cv-pad-z', v); ok(j.status() === '' && j.pad().pend?.z === Number(v), 'Elevation ' + v + ' is taken', j.pad().pend?.z); }
  j.press('data-ap-discard');
  j.type('Corner 1 elevation', '1e6'); ok(j.status() === elev && j.pad().pts[0].z === undefined, 'Corner 1 elevation 1e6', j.status());
  for (const v of ['1e20', '100000000', '-1e8']) for (const k of ['Corner 1 easting', 'Corner 1 northing']) { j.type(k, v); ok(j.status() === coord && j.pad().pts[0].x === 5 && j.pad().pts[0].y === 5, k + ' ' + v, j.status()); }
  for (const [k, v] of [['Corner 1 easting', '60500000.25'], ['Corner 1 northing', '9999999.75'], ['Corner 2 easting', '-1234567.89']]) j.type(k, v);
  ok(j.pad().pts[0].x === 60500000.25 && j.pad().pts[0].y === 9999999.75 && j.pad().pts[1].x === -1234567.89, 'survey coordinates are taken: 60,500,000.25 (UTM with its zone), 9,999,999.75, -1,234,567.89', j.pad().pts);
  for (const k of ['cv-pad-cut', 'cv-pad-fill']) for (const v of ['0.001', '0.000001', '1e-9', '0.0099', '100.1']) { j.type(k, v); ok(j.status().endsWith(SLOPE) && !j.pad().pend, k + ' ' + v, j.status()); }
  for (const v of ['0.01', '1:100', '10000%', '0.05', '100']) { j.type('cv-pad-cut', v); ok(j.status() === '' && j.pad().pend.cut >= 0.01, 'Cut slope ' + v + ' is taken', [j.status(), j.pad().pend?.cut]); }
}
{
  // elevation: why 1,000,000. The corners go with the pad, and a file does not keep a corner's elevation from there up
  const j = job({ pad: { z: 100, pts: [[5, 5, 100], [15, 5, 105], [15, 15], [5, 15]].map(([x, y, z]) => ({ x, y, ...(z ? { z } : {}) })) } });
  const reopened = () => Project.fromJSON(JSON.parse(JSON.stringify(j.p.toJSON()))).project.state.pads[0].pts.map((c) => c.z ?? null);
  j.type('cv-pad-z', '999996');
  ok(/^A pad and its corners lie between/.test(j.status()) && !j.pad().pend, 'Elevation 999996 would take corner 2 to 1,000,001: refused', j.status());
  j.type('cv-pad-z', '999990'); j.press('data-ap-apply');
  ok(reopened().join() === '999990,999995,,', 'Elevation 999990: both corners are there when the file is opened again', reopened());
  j.p.change('past it', (s) => { s.pads[0].pts[1].z = 1000001; });
  ok(reopened().join() === '999990,,,', '(why: a corner at 1,000,001 is dropped when the file is opened again)', reopened());
}
{
  // slopes: why 0.01. Exact volume of a pad dz up on level ground with H : 1 slopes: its box, four wedges, four quarter cones
  const exact = (dz, H) => 100 * dz + 20 * H * dz * dz + (Math.PI / 3) * H * H * dz ** 3;
  for (const dz of [0.01, 0.02, 1, 5]) {
    near(flat({ z: 100 + dz, cut: 0.01, fill: 0.01 }).volumes().fill / exact(dz, 0.01), 1, 0.005, 'a 0.01 : 1 slope, the pad ' + dz + ' up: the exact fill');
    near(flat({ z: 100 - dz, cut: 0.01, fill: 0.01 }).volumes().cut / exact(dz, 0.01), 1, 0.005, 'a 0.01 : 1 slope, the pad ' + dz + ' down: the exact cut');
  }
  ok(flat({ z: 100.02, cut: 0.001, fill: 0.001 }).volumes().fill < 1, '(why: a 0.001 : 1 slope, 0.02 up, loses its 2 cu m of fill)', flat({ z: 100.02, cut: 0.001, fill: 0.001 }).volumes().fill);
  const old = flat({ cut: 0.001 }).toJSON();
  ok(Project.fromJSON(JSON.parse(JSON.stringify(old))).project.state.pads[0].cut === 0.001, 'a file that holds a steeper slope keeps it');
}
{
  // coordinates: why 100,000,000. The same job moved: the same grading, volumes and area
  const { padArea } = await mod('pad-edit.js'), v0 = flat({ z: 101 }).volumes();
  for (const [E, N] of [[500000.37, 4649776.21], [16404199.48, 13123359.58], [32500000.12, 5800000.34], [60500000.25, 9900000.75], [99999950, 99999950]]) {
    const p = flat({ z: 101 }, E, N), v = p.volumes(), pad = p.state.pads[0];
    ok(v && Math.abs(v.fill / v0.fill - 1) < 0.005 && !p.graded().report.items[0].problems.length, `at E ${E}, N ${N}: the fill it has at 0, 0`, [v?.fill, v0.fill]);
    near(padArea?.(pad), 100, 1e-5, '... and a pad area of 100');
  }
  const far = flat({ z: 101, pts: [[5, 5], [15, 5], [15, 15], [5, 15]].map(([x, y]) => ({ x: x + 1e9, y: y + 1e9 })) }, 1e9, 1e9).graded().report.items[0].problems;
  ok(far.join() === 'A pad needs at least three corners around some area.', '(why: at 1,000,000,000 the same good pad is said to have no area)', far);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-ribbon-1203b.mjs — FX.802 (s-2459): the Feature lines commands (feature-tools-ui.js). DOM-free: the UI modules take their `el`
 * from the caller, so a small stand-in tree is driven and its buttons pressed.
 *   node bin/test-civilcraft-ribbon-1203b.mjs [--build dev]
 * Worked by hand (all lines at z 100 on flat ground z 94):
 *   - stepped offset +10 with dz +2 of (0,0)-(100,0) heading east (the right is south): (0,-10,102)-(100,-10,102); offset +5, dz -1 of
 *     (0,50)-(100,50): (0,45,99)-(100,45,99); both lines in ONE run = two new lines, ONE undo step;
 *   - slope 3:1 to the flat ground 6 below the line, right side: 3 x 6 = 18 away, so every end point is (x, -18, 94);
 *   - longitudinal, mode elevations 101 to 101, offset 7 to 7: (0,-7,101)-(100,-7,101);
 *   - add to terrain / add to feature group with two lines picked: one step, both lines in, and a NEW terrain / group from two lines: one step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const EN = JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8'));
const I18N = await imp('i18n.js'); I18N.init({ strings: EN });
const { Project } = await imp('project.js');
const { createFeatures } = await imp('features-ui.js');
const { createTerrains } = await imp('terrains-ui.js');
const { createFeatureGroups } = await imp('feature-groups-ui.js');
const FT = await imp('feature-tools-ui.js');
const IN = await imp('input-civilcraft.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);

// ---- a stand-in for the page: nodes with attributes, children, handlers
class N {
  constructor(tag, attrs, kids) { this.tag = tag; this.attrs = attrs || {}; this.kids = kids; this.value = attrs?.value ?? ''; this.options = []; this.hidden = false; this.handlers = {}; if (tag === 'select') this.options = kids.filter((k) => k instanceof N); }
  addEventListener(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = v; }
  fire(ev) { for (const fn of this.handlers[ev] || []) fn({ target: this }); }
  click() { this.attrs.onclick?.({ preventDefault() {} }); }
  walk(fn) { fn(this); for (const k of this.kids) if (k instanceof N) k.walk(fn); }
  find(attr) { let r = null; this.walk((n) => { if (!r && attr in n.attrs) r = n; }); return r; }
  get textContent() { return this._text ?? this.kids.map((k) => (k instanceof N ? k.textContent : String(k))).join(''); }
  set textContent(v) { this._text = v; }
}
const el = (tag, attrs = {}, ...kids) => new N(tag, attrs, kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
const wrap = (nodes) => el('div', {}, ...nodes);
const said = [];
const ln = (id, name, y, z = 100, extra = {}) => ({ id, name, pts: [{ x: 0, y, z }, { x: 100, y, z }], closed: false, use: 'off', daylight: false, cut: 2, fill: 3, ...extra });
function world() {
  const p = new Project();
  p.change('f', (s) => { s.features = [ln('f1', 'Edge A', 0), ln('f2', 'Edge B', 50)]; s.units = 'ft'; });
  const flat = { elevationAt: () => 94, triangles: () => [] };
  const picks = []; let selection = null;
  const ctx = { el, project: () => p, units: () => 'ft', say: (m) => said.push(m), numInput: () => el('input', {}), row: (l, n) => [el('label', {}, l), n],
    select: (x) => { selection = x; }, command: () => {}, eg: () => flat, graded: () => flat, hot: () => {}, pickBtn: () => el('button', {}), armPick: (label, cb, extra) => picks.push({ label, cb, extra }),
    draw: { ST: {}, redraw() {}, focusPlan() {}, toggleArc() {} }, terrainsOf: (s) => s.terrains || [], root: { append() {} } };
  const fl = createFeatures({ ...ctx, drawInto: () => null, terrainBlock: () => [], mergeBlock: null });
  const tn = createTerrains({ root: ctx.root, el, project: ctx.project, units: ctx.units, say: ctx.say, select: ctx.select, selection: () => selection, picked: () => new Set(), redraw() {}, command() {}, setTool() {}, armPick: ctx.armPick, fit() {}, refocus() {}, download() {}, fileStem: () => 'x', terrainTemplate() {}, planEl: () => null, relayout() {} });
  const fg = createFeatureGroups({ root: ctx.root, el, project: ctx.project, units: ctx.units, say: ctx.say, makeTerrain() {}, select: ctx.select, selection: () => selection, picked: () => new Set(), redraw() {}, command() {}, armPick: ctx.armPick, fit() {}, refocus() {}, planEl: () => null, relayout() {} });
  const flt = FT.createFeatureTools({ root: ctx.root, el, project: ctx.project, units: ctx.units, say: ctx.say, selection: () => selection, fl, tn, fg, select: ctx.select, armPick: ctx.armPick, endPick() { picks.length = 0; }, pickLine: (w) => fl.pick(w, 3), redraw() {}, planEl: () => null, relayout() {}, refocus() {} });
  return { p, fl, tn, fg, flt, picks, setSel: (x) => { selection = x; }, ctx };
}
const feat = (p, id) => p.state.features.find((f) => f.id === id);
const steps = (p) => p.undoStack.length;

section('The commands are in the interface');
{
  const ids = FT.COMMAND_IDS;
  ok(ids.length === 15, 'fifteen Feature lines commands', ids);
  ok(ids.every((c) => IN.COMMANDS.some((x) => x.id === 'surface.' + c)), 'each is in the command registry as surface.<name>');
  const tabsOf = (st) => st.tabs.filter((t) => !/landscape|powerlines/.test(t.label));
  const rib = IN.STYLES.ribbon, dra = IN.STYLES.drafting;
  ok(tabsOf(rib).length === 11 && tabsOf(dra).length === 9, 'tab counts after FX.805 and the Drawing tab (FX.958): ribbon 11, Drafting 9', [tabsOf(rib).length, tabsOf(dra).length]);
  const on = (st) => st.tabs.map((tb) => [tb.label, tb.panels.flatMap((pn) => [...pn.items.flatMap((i) => (typeof i === 'string' ? [i] : i.id ? [i.id] : i.split || [])), ...(pn.more || [])])]);
  for (const [name, st] of [['ribbon', rib], ['Drafting', dra]]) {
    const where = on(st), hits = (id) => where.filter(([, l]) => l.includes('surface.' + id));
    ok(ids.every((c) => hits(c).length === 1), name + ': each command is on exactly one tab', ids.filter((c) => hits(c).length !== 1));
  }
  const site = on(rib).find(([l]) => /site/.test(l));   // FX.805: the group moved from Surfaces to Site
  ok(!site[1].includes('surface.breakline') && ids.every((c) => site[1].includes('surface.' + c)), 'ribbon: the group sits on the Site tab (FX.805), Breakline stays on Surfaces');
  const typed = dra.typed || {};
  ok(ids.every((c) => (typed['surface.' + c] || []).length >= 2), 'typed names in the Drafting style (two each)', ids.filter((c) => !(typed['surface.' + c] || []).length));
  const words = Object.values(typed).flat(), dup = words.filter((w, i) => words.indexOf(w) !== i);
  ok(!dup.length, 'no typed name is used twice', dup);
  const inc = fs.readFileSync(path.join(APP, 'ui.inc'), 'utf8');
  ok(ids.every((c) => inc.includes("['" + c + "', Lang::t('flt.cmd." + c + "')")), 'each has its button in the default toolbar (Surface more menu)');
  ok(ids.every((c) => EN['flt.cmd.' + c] && EN['flt.tip.' + c] && (EN['flt.pick.' + c] || EN['flt.pickm.' + c])), 'name, tooltip and prompt words exist for each');
  ok(!ids.some((c) => /title=/.test(String(FT.TOOLS[c].icon))), 'no native title in the table');
}

section('Stepped offset: one line, two lines, one undo step');
{
  const w = world(), A = feat(w.p, 'f1'), before = steps(w.p);
  const set = (blk, attr, v) => { const n = blk.find(attr); n.value = String(v); };
  let blk = wrap(w.fl.offsetBlock(A, ['f1'], () => {}));
  set(blk, 'data-fl-offset', 0); blk.find('data-fl-offset').walk((n) => { if (n.attrs.id === 'cv-fl-odist') n.value = '10'; if (n.attrs.id === 'cv-fl-oamt') n.value = '2'; if (n.attrs.id === 'cv-fl-ohow') n.value = 'dz'; });
  blk.find('data-fl-offset-go').click();
  const f3 = w.p.state.features[2];
  ok(steps(w.p) === before + 1 && w.p.state.features.length === 3, 'one line: one new line, one undo step');
  ok(f3 && near(f3.pts[0].x, 0) && near(f3.pts[0].y, -10) && near(f3.pts[0].z, 102) && near(f3.pts[1].x, 100) && near(f3.pts[1].y, -10) && near(f3.pts[1].z, 102), 'offset +10, dz +2: (0,-10,102)-(100,-10,102)', f3?.pts);
  // the same on two lines at once (distance 10, dz 2 for both)
  const w2 = world(), b2 = steps(w2.p);
  blk = wrap(w2.fl.offsetBlock(feat(w2.p, 'f1'), ['f1', 'f2'], () => {}));
  blk.find('data-fl-offset').walk((n) => { if (n.attrs.id === 'cv-fl-odist') n.value = '10'; if (n.attrs.id === 'cv-fl-oamt') n.value = '2'; if (n.attrs.id === 'cv-fl-ohow') n.value = 'dz'; });
  blk.find('data-fl-offset-go').click();
  const [, , n1, n2] = w2.p.state.features;
  ok(steps(w2.p) === b2 + 1 && w2.p.state.features.length === 4, 'two lines: two new lines in ONE undo step');
  ok(near(n1.pts[0].y, -10) && near(n1.pts[0].z, 102) && near(n2.pts[0].y, 40) && near(n2.pts[0].z, 102) && near(n2.pts[1].x, 100), 'second line offset +10, dz +2: (0,40,102)-(100,40,102)', [n1.pts, n2.pts]);
  w2.p.undo();
  ok(w2.p.state.features.length === 2, 'one undo takes both new lines out');
}

section('Slope to a surface and longitudinal feature');
{
  const w = world(), b = steps(w.p);
  const blk = wrap(w.fl.slopeBlock(feat(w.p, 'f1'), ['f1', 'f2'], () => {}));
  blk.find('data-fl-slope').walk((n) => { if (n.attrs.id === 'cv-fl-sl-side') n.value = '1'; if (n.attrs.id === 'cv-fl-sl-surf') n.value = 'eg'; if (n.attrs.id === 'cv-fl-sl-s0') n.value = '3:1'; });
  blk.find('data-fl-slope-go').click();
  const L = w.p.state.features.slice(2);
  ok(steps(w.p) === b + 1 && L.length === 2, 'slope on two lines: two new lines, one undo step');
  ok(L.every((f) => f.pts.length >= 2 && f.pts.every((q) => near(q.z, 94, 1e-6))), 'every end point is on the ground (z 94)', L.map((f) => f.pts.slice(0, 2)));
  ok(L[0].pts.every((q) => near(q.y, -18, 1e-6)) && L[1].pts.every((q) => near(q.y, 32, 1e-6)), 'a 3:1 slope down 6 ft is 18 ft out: y -18 for A, 32 for B', [L[0].pts[0], L[1].pts[0]]);
  ok(!wrap(w.fl.slopeBlock(feat(w.p, 'f1'), ['f1', 'f2'], () => {})).find('data-fl-slope').kids.some((k) => k instanceof N && k.attrs.id === 'cv-fl-sl-from'), 'several lines: the From / To range boxes are left out (each line over its whole length)');
  const w1 = world(), b1 = steps(w1.p);
  const lb = wrap(w1.fl.longBlock(feat(w1.p, 'f1'), ['f1'], () => {}));
  lb.find('data-fl-long').walk((n) => { const id = n.attrs.id; if (id === 'cv-fl-lo-side') n.value = '1'; if (id === 'cv-fl-lo-mode') n.value = 'elev'; if (id === 'cv-fl-lo-o0' || id === 'cv-fl-lo-o1') n.value = '7'; if (id === 'cv-fl-lo-a' || id === 'cv-fl-lo-b') n.value = '101'; if (id === 'cv-fl-lo-from') n.value = '0'; if (id === 'cv-fl-lo-to') n.value = '100'; });
  lb.find('data-fl-long-go').click();
  const g = w1.p.state.features[2];
  ok(steps(w1.p) === b1 + 1 && g && near(g.pts[0].y, -7) && near(g.pts[0].z, 101) && near(g.pts[g.pts.length - 1].x, 100), 'longitudinal 7 ft, elevation 101: (0,-7,101) to (100,-7,101), one undo step', g?.pts);
}

section('Add to terrain / feature group with several lines');
{
  const w = world(), b = steps(w.p);
  const mk = (blk) => wrap(blk);
  let blk = mk(w.tn.featureBlock([feat(w.p, 'f1'), feat(w.p, 'f2')]));
  ok(!!blk.find('data-flt-many') && !blk.find('data-fl-terrains'), 'several lines: the add box and a note, no membership list');
  const add = blk.find('data-fl-tn-add'); add.value = '+'; add.fire('change');
  const tns = w.p.state.terrains || [];
  ok(steps(w.p) === b + 1 && tns.length === 1 && tns[0].features.join() === 'f1,f2', 'a NEW terrain from two lines: one undo step, both lines in', tns);
  w.p.change('f3', (s) => s.features.push(ln('f3', 'Edge C', 80)));
  const b2 = steps(w.p);
  blk = mk(w.tn.featureBlock([feat(w.p, 'f2'), feat(w.p, 'f3')]));
  const add2 = blk.find('data-fl-tn-add'); add2.value = tns[0].id; add2.fire('change');
  ok(steps(w.p) === b2 + 1 && w.p.state.terrains[0].features.join() === 'f1,f2,f3', 'two lines added to a terrain: one step, no line twice', w.p.state.terrains[0].features);
  const bg = steps(w.p);
  blk = mk(w.fg.featureBlock([feat(w.p, 'f1'), feat(w.p, 'f2')]));
  const ag = blk.find('data-fl-fg-add'); ag.value = '+'; ag.fire('change');
  const gs = w.p.state.featureGroups || [];
  ok(steps(w.p) === bg + 1 && gs.length === 1 && gs[0].members.map((m) => m.id).join() === 'f1,f2', 'a NEW feature group from two lines: one undo step', gs);
  w.p.undo();
  ok((w.p.state.featureGroups || []).length === 0, 'one undo takes the group out');
  const one = mk(w.tn.featureBlock(feat(w.p, 'f1')));
  ok(!!one.find('data-fl-terrains') && !one.find('data-flt-many'), 'one line: the old Properties section unchanged (membership list, no note)');
}

section('Run, then pick');
{
  const w = world();
  const hit = { x: 50, y: 0.5 };
  // a line is selected: the command uses it, no second pick (trim goes straight on to its own first prompt)
  w.setSel({ kind: 'feature', id: 'f1' });
  w.flt.command('fl-trim');
  ok(w.picks.length === 1 && /trim against|cutter|feature line to trim against/i.test(EN['fl.ed.pick.cutter']) && w.picks[0].label === EN['fl.ed.pick.cutter'], 'selected line: trim asks for the cutter at once (no pick of the line)', w.picks.map((p) => p.label));
  w.picks.length = 0; w.setSel(null);
  w.flt.command('fl-trim');
  ok(w.picks.length === 1 && w.picks[0].label === EN['flt.pick.fl-trim'] && !w.picks[0].extra?.enter, 'nothing selected: the prompt asks for ONE line (Esc only)');
  w.picks[0].cb(hit);
  ok(w.picks.length === 2 && w.picks[1].label === EN['fl.ed.pick.cutter'], 'a click on the line: its own next prompt follows');
  w.picks.length = 0; w.setSel(null);
  w.flt.command('fl-break');
  w.picks[0].cb({ x: 50, y: 30 });
  ok(said.includes(EN['flt.pick.miss']) && w.picks.length === 2 && w.picks[1].label === EN['flt.pick.fl-break'], 'a click on nothing says so and asks again');
  w.picks[1].cb({ x: 50, y: 50.5 });
  ok(w.picks.length === 3 && w.picks[2].label === EN['fl.ed.pick.break'], 'then the second line: Break asks for the place');
  w.picks.length = 0; w.setSel(null);
  // several lines: click each, Enter finishes, a second click takes a line out
  w.flt.command('fl-terrain');
  const p0 = w.picks[0];
  ok(typeof p0.extra?.enter === 'function' && typeof p0.extra?.cancel === 'function', 'add to terrain: Enter and Esc are both handled');
  p0.cb(hit); w.picks.at(-1).cb({ x: 50, y: 50.5 });
  ok(JSON.stringify(w.flt.picked()) === '["f1","f2"]', 'two clicks, two lines picked', w.flt.picked());
  w.picks.at(-1).cb(hit);
  ok(JSON.stringify(w.flt.picked()) === '["f2"]', 'a second click on a picked line takes it out');
  w.picks.at(-1).extra.cancel();
  ok(w.flt.picked().length === 0 && w.flt.active() === null, 'Esc cancels: nothing picked');
  const empty = world(); empty.p.change('x', (s) => { s.features = []; });
  empty.flt.command('fl-offset');
  ok(said.includes(EN['flt.none.src']) && !empty.picks.length, 'nothing to offset in the project: a plain message, no pick');
  ok(w.flt.command('surface.nothing') === false && w.flt.command('terrains') === false, 'other commands are left alone');
  const row = w.flt.toolsRow(feat(w.p, 'f1'));
  const btns = []; wrap(row).walk((n) => { if ('data-fl-tool' in n.attrs) btns.push(n); });
  ok(btns.length === 15 && btns.every((b) => b.attrs['data-bs-title'] && b.attrs['aria-label']), 'Properties: one compact row of fifteen buttons, each with a tooltip and a name', btns.length);
}

console.log(`\ntest-civilcraft-ribbon-1203b: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

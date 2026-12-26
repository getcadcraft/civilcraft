#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-samples-1203b.mjs — FX.803 (s-2466): the Corridors and Sample lines commands run then pick the alignment, the settings left the
 * alignment's Properties, and cross sections in a file of their own. DOM-free (the panels themselves are looked at in the browser test).
 *   node bin/test-civilcraft-samples-1203b.mjs [--build dev]
 * Worked by hand (the sections test's numbers): flat ground z 100, a straight alignment 0..1000 at z 105, lane 12 ft at 2 %, shoulder 4 ft at 4 %,
 *   fill 3:1, so every section is 218.04 sq ft of fill and nothing of cut; sample lines every 50 ft = 21 sections; average end volume 218.04 x 1000.
 *   A second file that only REFERENCES that alignment (copy with its sample lines), has its own ground and its own corridor gives the same areas at
 *   stations 250 and 750.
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
const IN = await imp('input-civilcraft.js');
const AP = await imp('alignment-pick.js');
const CO = await imp('corridor-objects.js');
const SE = await imp('sections.js');
const { createCorridors } = await imp('corridors-ui.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b, e = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= e;
const section = (s) => console.log('\n' + s);
const src = (f) => fs.readFileSync(path.join(APP, f), 'utf8');

const flat = (withGround = true) => { const p = new Project(), pts = []; let n = 1; if (withGround) for (let x = -100; x <= 1100; x += 25) for (let y = -250; y <= 250; y += 25) pts.push({ n: String(n++), x, y, z: 100, d: 'G' }); p.setPoints(pts, 'flat'); return p; };
const COR = { on: true, lane: 12, laneSlope: 0.02, shoulder: 4, shoulderSlope: 0.04, cut: 2, fill: 3, step: 10 };
const road = (id, name, y, z, extra = {}) => ({ id, name, start: 0, pis: [{ x: 0, y, r: 0 }, { x: 1000, y, r: 0 }], pvis: [{ sta: 0, z, L: 0 }, { sta: 1000, z, L: 0 }], corridor: { ...COR }, sampling: null, ...extra });
const roundTrip = (p) => Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;

section('The command: registry, ribbon, typed names, menus');
{
  const id = 'surface.sample-lines';
  ok(IN.COMMANDS.some((x) => x.id === id), 'Sample lines is in the command registry');
  const tabsOf = (st) => st.tabs.filter((t) => !/landscape|powerlines/.test(t.label));
  const rib = IN.STYLES.ribbon, dra = IN.STYLES.drafting;
  ok(tabsOf(rib).length === 11 && tabsOf(dra).length === 9, 'tab counts after FX.805 and the Drawing tab (FX.958): ribbon 11, Drafting 9', [tabsOf(rib).length, tabsOf(dra).length]);
  const items = (pn) => [...pn.items.flatMap((i) => (typeof i === 'string' ? [i] : i.id ? [i.id] : i.split || [])), ...(pn.more || [])];
  for (const [name, st] of [['ribbon', rib], ['Drafting', dra]]) {
    const tabs = st.tabs.filter((t) => t.panels.some((pn) => items(pn).includes(id)));
    ok(tabs.length === 1 && tabs[0].label === 'input.m.geometry', name + ': on exactly one tab, the Geometry tab', tabs.map((t) => t.label));
    const pn = tabs[0].panels.find((q) => items(q).includes(id));
    ok(items(pn).includes('surface.sections') && items(pn).includes('surface.section-lines'), name + ': in the group with Sections');
    const co = st.tabs.filter((t) => t.panels.some((q) => items(q).includes('surface.corridors')));
    ok(co.length >= 1, name + ': Corridors is still on its tab', co.map((t) => t.label));
  }
  const typed = IN.STYLES.drafting.typed || {};
  ok((typed[id] || []).includes('SAMPLELINES'), 'typed SAMPLELINES in the Drafting style', typed[id]);
  const words = Object.values(typed).flat(), dup = words.filter((w, i) => words.indexOf(w) !== i);
  ok(!dup.length, 'no typed name used twice', dup);
  ok(src('ui.inc').includes("['sample-lines', Lang::t('sl.tb')"), 'a button in the default toolbar (Surface more menu)');
  ok(EN['sl.tb'] && EN['sl.tb.title'] && EN['sl.pick.a'] && EN['co.pick.a'], 'name, tooltip and prompt words exist');
  const ws = src('workspace-civilcraft.js');
  ok(/sections: \{[^}]*surface\.sample-lines/.test(ws), 'the workspace layouts carry it beside Sections');
  ok(/case|slUi\.command/.test(src('command-ui.js')) && src('command-ui.js').includes('ctx.slUi.command(c)'), 'the command runner calls the Sample lines panel');
}

section('Run then pick the alignment (alignment-pick.js)');
{
  const p = flat();
  p.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 0, 105), road('a2', 'Side St', 100, 105)); });
  ok(AP.nearestAlignment(p, { x: 500, y: 3 }, 12)?.id === 'a1', 'a click 3 ft off Main St picks it');
  ok(AP.nearestAlignment(p, { x: 500, y: 97 }, 12)?.id === 'a2', 'a click 3 ft off Side St picks it');
  ok(AP.nearestAlignment(p, { x: 500, y: 50 }, 12) === null, 'a click 50 ft from both picks nothing');
  const said = [], armed = []; let sel = null, got;
  const mk = (selection) => ({ project: () => p, selection: () => selection, say: (m) => said.push(m), armPick: (label, cb, extra) => armed.push({ label, cb, extra }), select: (x) => { sel = x; }, tol: () => 12 });
  got = undefined; AP.runOnAlignment(mk({ kind: 'alignment', id: 'a2' }), { prompt: 'co.pick.a', done: (id) => { got = id; } });
  ok(got === 'a2' && !armed.length, 'a selected alignment is used at once: no prompt, no second pick');
  got = undefined; AP.runOnAlignment(mk({ kind: 'feature', id: 'f1' }), { prompt: 'co.pick.a', done: (id) => { got = id; } });
  ok(got === undefined && armed.length === 1 && armed[0].label === EN['co.pick.a'], 'something else selected: the prompt asks for an alignment', armed[0]?.label);
  ok(typeof armed[0].extra?.cancel === 'function', 'Esc cancels (a cancel hook is given)');
  armed[0].cb({ x: 500, y: 60, raw: { x: 500, y: 60 } });
  ok(got === undefined && armed.length === 2 && said.at(-1) === EN['ap.pick.miss'], 'a miss asks again and says so');
  armed[1].cb({ x: 500, y: 2, raw: { x: 500, y: 2 } });
  ok(got === 'a1' && sel?.id === 'a1', 'a click on Main St finishes: done(a1) and it is selected');
  const empty = new Project(); const said2 = []; got = undefined;
  AP.runOnAlignment({ ...mk(null), project: () => empty, say: (m) => said2.push(m) }, { prompt: 'sl.pick.a', done: (id) => { got = id; }, noneKey: 'sl.empty' });
  ok(got === null && said2[0] === EN['sl.empty'], 'no alignments: it says so and the panel can still open');
}

section('Corridors command: arms the pick with no alignment selected');
{
  const p = flat(); p.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 0, 105)); });
  const armed = []; let sel = null;
  const mkEl = (tag, attrs = {}, ...kids) => ({ tag, attrs, kids, addEventListener() {}, setAttribute() {}, append() {} });
  const co = createCorridors({ root: { append() {} }, el: mkEl, project: () => p, units: () => 'ft', say() {}, select: (x) => { sel = x; }, command() {}, selection: () => null, armPick: (label, cb, extra) => armed.push({ label, cb, extra }), tol: () => 12, settings: () => [] });
  ok(co.command('surface.corridors') === false && co.command('other') === false, 'other commands are not taken');
  ok(co.command('corridors') === true && armed.length === 1 && armed[0].label === EN['co.pick.a'], 'CORRIDORS with nothing selected asks to pick an alignment', armed[0]?.label);
}

section('The settings left Properties: the Properties code holds a line and Open, the panels hold the blocks');
{
  const pr = src('props-ui.js');
  const ap = pr.slice(pr.indexOf('function alignmentProps'), pr.indexOf('function whyBlock'));
  ok(!/corridorProps\(a\)/.test(ap) && !/moreCorridors/.test(ap) && !/secUi\.props/.test(ap), 'alignmentProps no longer builds the corridor or sample-line blocks');
  ok(/corridorsLine\(a\), \.\.\.samplesLine\(a\)/.test(pr) && /data-co-open/.test(pr) && /data-sl-open/.test(pr), 'it pushes a short line and an Open button for each');
  ok(/function corridorSettings/.test(pr) && /corridorProps\(a\)/.test(pr) && /tpUi\.moreCorridors/.test(pr), 'corridorSettings = the same corridorProps + more-corridors builders (not a copy)');
  ok(/settingsBlock/.test(src('corridors-ui.js')) && /ctx\.settings\(a\)/.test(src('corridors-ui.js')), 'the Corridors panel shows ctx.settings(alignment)');
  ok(/ctx\.props\(a\)/.test(src('samples-ui.js')) && /secUi\.props\(a\)/.test(src('civilcraft.js')), 'the Sample lines panel shows secUi.props(alignment), the same block');
}

section('Cross sections in a file of their own: a referenced alignment, its own ground, its own corridor');
{
  // file A: the road with its sample lines every 50 ft
  const A = flat();
  A.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 0, 105, { sampling: SE.cleanSampling({ step: 50, left: 60, right: 60 }) })); });
  const setA = A.sections(A.state.alignments[0]);
  ok(setA.sections.length === 21 && setA.sections.every((s) => near(s.fill, 218.04, 1e-6) && s.cut < 1e-9), 'file A: 21 sections, each 218.04 sq ft of fill by hand');
  // file B: its own ground, the alignment copied in (geometry, design and sample lines come with it), then its own corridor
  const B = flat();
  let id = null;
  B.change('ref', (s) => { id = CO.referenceAlignment(s, A.state, 'a1', 'road.civilcraft', (x) => B.nextId(x)); }, { refOk: true });
  const b = B.state.alignments.find((x) => x.id === id);
  ok(!!b.ref && b.sampling?.step === 50 && b.pvis.length === 2, 'B: the copy carries its source, its design and its sample lines');
  ok(B.sections(b).sections.every((s) => s.fill < 1e-9 && s.cut < 1e-9), 'B before its own corridor: sections have the ground and no design, so no cut or fill');
  B.change('corridor', (s) => { s.alignments.find((x) => x.id === id).corridor = { ...COR }; });
  const set = B.sections(B.state.alignments.find((x) => x.id === id));
  const at = (sta) => set.sections.find((q) => near(q.sta, sta, 1e-6));
  ok(set.sections.length === 21 && near(at(250).fill, 218.04, 1e-6) && near(at(750).fill, 218.04, 1e-6) && near(at(250).cut, 0, 1e-9), 'B: stations 250 and 750 are 218.04 sq ft of fill, as in A');
  ok(near(set.totals.fill, setA.totals.fill, 1e-3) && near(set.totals.fill, 218.04 * 1000, 1e-3), 'B: the average-end volume equals A and 218.04 x 1000 cu ft', set.totals.fill);
  // a change of the sample lines in B (this file's own) is one undo step and leaves A alone
  const stepsBefore = B.undoStack.length;
  B.change('Sample lines', (s) => { s.alignments.find((x) => x.id === id).sampling.step = 100; });
  ok(B.undoStack.length === stepsBefore + 1 && B.sections(B.state.alignments.find((x) => x.id === id)).sections.length === 11, 'B: interval 100 = 11 sections, one undo step');
  B.undo();
  ok(B.sections(B.state.alignments.find((x) => x.id === id)).sections.length === 21 && A.state.alignments[0].sampling.step === 50, 'undo brings the 21 back; file A is untouched');
  // sample lines survive Save and reopen; the geometry stays read-only
  const R = roundTrip(B), rb = R.state.alignments.find((x) => x.id === id);
  ok(rb.ref?.name === 'Main St' && rb.sampling.step === 50 && near(R.sections(rb).sections.find((q) => near(q.sta, 750)).fill, 218.04, 1e-6), 'save and reopen: reference, sample lines and the 750 section (218.04) are kept');
  B.change('x', (s) => { s.alignments.find((x) => x.id === id).pis[0].y = 33; });
  ok(B.state.alignments.find((x) => x.id === id).pis[0].y === 0, 'the referenced geometry is still read-only (put back)');
  // no ground in the file: the panel says so
  const C = flat(false);
  C.change('ref', (s) => { CO.referenceAlignment(s, A.state, 'a1', 'road.civilcraft', (x) => C.nextId(x)); }, { refOk: true });
  ok(!C.eg().surface, 'a file with no survey points has no ground surface (the Sample lines panel says so: sl.noground)');
  ok(/sl\.noground/.test(src('samples-ui.js')) && EN['sl.noground'], 'that note exists');
}

section('Old projects open and look the same');
{
  const A = flat(); A.change('a', (s) => { s.alignments.push(road('a1', 'Main St', 0, 105)); });
  const j = JSON.stringify(A.toJSON().alignments);
  ok(!j.includes('"ref"') && j.includes('"sampling":null'), 'no new project keys were added by this lane (alignments save as before)');
}
console.log(`\nsamples-1203b: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-build-tools.mjs — FX.984 (0.16): the assistant tools that BUILD, in eg-agent.js: pad_create, corridor_create,
 * alignment_radius_set and the per-bend radii of route_alignment_add. Run through host.js's dispatcher (schema check, permissions) over a real Project
 * on a plane that rises 0.1 per foot eastward, so the earthwork has hand-worked answers.
 *
 *   node bin/test-civilcraft-build-tools.mjs [--build dev|x.y] [--verbose]
 *
 * Checks, per tool: the schema, what is refused (and that a refusal changes nothing), one undo step that puts everything back, the result read back,
 * and the numbers against hand calculation (pad cut/fill and daylight slopes; a corridor 1 ft above the ground; a right-angle curve's tangent and arc).
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const VERBOSE = process.argv.includes('--verbose');
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const PJ = await mod('project.js'), AG = await mod('eg-agent.js'), { createDispatcher } = await mod('host.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (±${tol})`);
const section = (s) => console.log('\n== ' + s);

// ground: z = 100 + 0.1 x over 0..200 square, 10 ft grid; a straight alignment along y = 100 from x = 20 to 180, stationed from 1000
const mk = (units) => {
  const p = new PJ.Project();
  const pts = []; for (let x = 0, n = 1; x <= 200; x += 10) for (let y = 0; y <= 200; y += 10) pts.push({ n: String(n++), x, y, z: 100 + 0.1 * x, d: 'GR' });
  p.setPoints(pts, 'slope.csv');
  p.state.units = units;
  p.state.alignments.push({ id: 'a1', name: 'Main', start: 1000, pis: [{ x: 20, y: 100, r: 0 }, { x: 180, y: 100, r: 0 }], pvis: [] });
  return p;
};
const p = mk('ft');
let allowed = ['read'], changes = 0;
const d = createDispatcher({ server: { name: 'civilcraft', title: 'CivilCraft', version: 'test' }, allowed: () => allowed });
for (const def of AG.egTools({ project: () => p, changed: () => { changes++; } })) d.tool(def);
const call = async (name, a) => { const r = await d.call(name, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
const snap = () => JSON.stringify({ pads: p.state.pads, al: p.state.alignments, seq: p.state.seq });
const NEW = ['pad_create', 'corridor_create', 'alignment_radius_set', 'route_alignment_add'];

section('the tools, their schemas and permissions');
{
  const all = new Map(AG.egTools({ project: () => p }).map((t) => [t.name, t]));
  for (const n of NEW) { const t = all.get(n); ok(t && t.group === 'edit' && t.rollbackPreview === true && t.description.length > 80 && t.inputSchema.additionalProperties === false, n + ': an edit tool with a description, a closed schema and rollback preview'); }
  ok(all.get('pad_create').inputSchema.required.join() === 'corners,level' && all.get('alignment_radius_set').inputSchema.required.join() === 'bends', 'required inputs are named in the schemas');
  ok(!d.list().some((t) => NEW.slice(0, 3).includes(t.name)), 'read permission alone does not list the edit tools');
  const s0 = snap(); const x = await call('pad_create', { corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], level: 100 });
  ok(x.r.isError && /edit permission/.test(x.text) && snap() === s0, 'without edit permission a call is refused and changes nothing');
  allowed = ['read', 'edit'];
  ok(NEW.slice(0, 3).every((n) => d.list().some((t) => t.name === n)), 'with edit permission they are listed');
}

section('pad_create: schema and refusals change nothing');
{
  const sq = [{ x: 40, y: 60 }, { x: 70, y: 60 }, { x: 70, y: 80 }, { x: 40, y: 80 }];
  const cases = [
    ['two corners', { corners: sq.slice(0, 2), level: 105 }, /Invalid arguments/],
    ['no level', { corners: sq }, /Invalid arguments/],
    ['a slope of 0', { corners: sq, level: 105, cutSlope: 0 }, /Slopes are/],
    ['an unknown field', { corners: sq, level: 105, slope: 2 }, /Invalid arguments/],
    ['a bow-tie outline', { corners: [{ x: 40, y: 60 }, { x: 70, y: 80 }, { x: 70, y: 60 }, { x: 40, y: 80 }], level: 105 }, /crosses itself/],
    ['a doubled corner', { corners: [{ x: 40, y: 60 }, { x: 40, y: 60 }, { x: 70, y: 80 }], level: 105 }, /same point/],
    ['no area (a line)', { corners: [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 10, y: 10 }], level: 105 }, /no area/],
  ];
  for (const [what, a, re] of cases) { const s0 = snap(), n0 = p.version; const x = await call('pad_create', a); ok(x.r.isError && re.test(x.text) && snap() === s0 && p.version === n0, what + ': refused, nothing changed'); }
  const direct = AG.egTools({ project: () => p }).find((t) => t.name === 'pad_create');
  let threw = null; try { direct.run({ corners: sq, level: NaN }); } catch (e) { threw = e; }
  ok(threw && threw.code === 'invalid_argument' && threw.next.length >= 1, 'run() itself checks too (a NaN level): a coded error with something to try');
}

section('pad_create: a pad centred where the ground equals its level');
let padId;
{
  const sq = [{ x: 40, y: 60 }, { x: 70, y: 60 }, { x: 70, y: 80 }, { x: 40, y: 80 }];
  const c0 = changes, v0 = p.version;
  const x = await call('pad_create', { corners: sq, level: 105.5, name: 'House pad' });
  const v = x.v; padId = v?.pad;
  ok(!x.r.isError && /^p\d+$/.test(padId) && v.name === 'House pad' && v.level === 105.5 && v.cutSlope === 2 && v.fillSlope === 3 && v.corners === 4, 'made, with the defaults 2:1 cut and 3:1 fill named in the result');
  ok(p.version === v0 + 1 && changes === c0 + 1 && p.undoStack?.length >= 1, 'one change, the app told once');
  near(v.area, 600, 1e-6, 'area 30 x 20');
  const s = p.state.pads.find((q) => q.id === padId);
  ok(s && s.z === 105.5 && s.cut === 2 && s.fill === 3 && s.pts.length === 4, 'the pad is in the project as given');
  ok(Array.isArray(v.problems) && v.problems.length === 0, 'no grading problems');
  // pad top: ground 104 .. 107 across x, level 105.5: cut = fill = 15 x 20 x (0.75) = 225 ft3 = 8.333 yd3
  const e = v.earthwork;
  near(e.pad.cut, 225 / 27, 0.3, 'the pad top cut (225 ft3 in yd3)'); near(e.pad.fill, 225 / 27, 0.3, 'the pad top fill'); near(e.pad.net, 0, 0.4, 'balanced: net about 0'); near(e.pad.area, 600, 12, 'top area');
  // slopes: east edge cut section 0.5 x 1.5 x 3.75 x 20 = 56.25, N and S edges 2 x 11.25, plus corner wedges: about 3 yd3. West edge fill 96.4 + 2 x 16.9, plus wedges: about 5 yd3
  ok(e.daylightSlopes.cut > 2.8 && e.daylightSlopes.cut < 4.2, 'the daylight slopes cut about 3 yd3 (hand: 2.9 + corner wedges): ' + e.daylightSlopes.cut);
  ok(e.daylightSlopes.fill > 4.6 && e.daylightSlopes.fill < 6.8, 'the daylight slopes fill about 5 yd3 (hand: 4.8 + corner wedges): ' + e.daylightSlopes.fill);
  near(e.total.cut, e.pad.cut + e.daylightSlopes.cut, 2e-3, 'total cut = pad + slopes'); near(e.total.fill, e.pad.fill + e.daylightSlopes.fill, 2e-3, 'total fill = pad + slopes');
  ok(e.daylightSlopes.area > 0 && e.pad.unit === 'yd³' && x.v.units.area === 'ft²', 'units are named');
  // cross-check against the whole-site volume figure the app itself reports for that pad
  const row = p.volumes()?.items?.find((q) => q.id === padId);
  near((row.cut / 27), e.total.cut, 0.35, "the result's total cut matches the app's own volume row for the pad");
  near((row.fill / 27), e.total.fill, 0.35, "the result's total fill matches the app's own volume row for the pad");
  // read back through the other tools
  const dsc = AG.egTools({ project: () => p }).find((t) => t.name === 'earthwork_run').run({ pad: padId });
  near((await dsc).balancedFlat.level, 105.5, 0.03, 'earthwork_run on the new pad finds its level is already the balanced one');
  p.undo(); ok(!p.state.pads.some((q) => q.id === padId) && p.state.pads.length === 0, 'one undo removes the pad'); p.redo(); ok(p.state.pads.some((q) => q.id === padId), 'redo puts it back');
}

section('pad_create: slopes change the result; a pad with no ground');
{
  const sq = [{ x: 100, y: 100 }, { x: 130, y: 100 }, { x: 130, y: 120 }, { x: 100, y: 120 }];
  const one = (slope) => { const q = mk('ft'); return AG.egTools({ project: () => q }).find((t) => t.name === 'pad_create').run({ corners: sq, level: 111.5, cutSlope: slope, fillSlope: slope }); };
  const a = one(1), b = one(4);   // separate projects: two pads on one outline would hide each other's slopes
  ok(a.cutSlope === 1 && b.fillSlope === 4 && b.earthwork.daylightSlopes.fill > a.earthwork.daylightSlopes.fill * 2, 'flatter slopes (4:1) move far more earth than steep ones (1:1): ' + a.earthwork.daylightSlopes.fill + ' vs ' + b.earthwork.daylightSlopes.fill);
  near(a.earthwork.pad.cut, b.earthwork.pad.cut, 0.05, 'the pad top itself does not depend on the slopes');
  const bare = new PJ.Project(); const t2 = AG.egTools({ project: () => bare }).find((t) => t.name === 'pad_create');
  const r = t2.run({ corners: sq, level: 111.5 });
  ok(r.pad && r.earthwork === null && /no ground/.test(r.note) && bare.state.pads.length === 1, 'with no ground the pad is made and the result says there is no earthwork yet');
}

section('alignment_radius_set: a right angle, worked by hand');
{
  const q = new PJ.Project(); q.state.units = 'ft';
  q.state.alignments.push({ id: 'a1', name: 'L', start: 0, pis: [{ x: 0, y: 0, r: 0 }, { x: 100, y: 0, r: 0 }, { x: 100, y: 100, r: 0 }], pvis: [] });
  q.change('Add alignment', () => {});
  const dd = createDispatcher({ server: { name: 'civilcraft', title: 'CivilCraft', version: 'test' }, allowed: () => ['read', 'edit'] });
  for (const def of AG.egTools({ project: () => q })) dd.tool(def);
  const c = async (n, a) => { const r = await dd.call(n, a); return { r, v: r.structuredContent, text: r.content?.[0]?.text || '' }; };
  const x = await c('alignment_radius_set', { bends: [{ pi: 2, radius: 30 }] });
  ok(!x.r.isError && x.v.bends.length === 1 && x.v.bends[0].pi === 2 && x.v.bends[0].radius === 30 && x.v.bends[0].changed === true, 'the one bend is set and reported as changed (the only alignment needs no name)');
  near(x.v.bends[0].tangent, 30, 1e-6, 'tangent R tan(45) = 30'); near(x.v.bends[0].arcLength, 30 * Math.PI / 2, 2e-3, 'arc R x 90 deg = 47.124'); near(x.v.bends[0].deflectionDegrees, 90, 1e-3, 'deflection 90');
  near(x.v.lengthBefore, 200, 1e-6, 'length before: 200 (two legs)'); near(x.v.length, 140 + 30 * Math.PI / 2, 2e-3, 'length after: the legs shortened by 2T plus the arc = 187.124');
  ok(q.state.alignments[0].pis[1].r === 30, 'the project holds the radius');
  const s0 = JSON.stringify(q.state.alignments), v0 = q.version;
  let y = await c('alignment_radius_set', { alignment: 'l', bends: [{ pi: 2, radius: 200 }] });
  ok(y.r.isError && /do not fit/.test(y.text) && JSON.stringify(q.state.alignments) === s0 && q.version === v0, 'a radius of 200 on 100 ft legs is refused and nothing changes');
  const next = y.r.structuredContent?.next || y.r.structuredContent?.error?.next || [];
  const m = /PI 2: ([0-9.]+)/.exec(y.text + ' ' + JSON.stringify(y.r));
  ok(m && Math.abs(Number(m[1]) - 100) < 0.01, 'the refusal says the largest radius that fits: 100 (tangent = the whole leg): ' + (m && m[1]));
  y = await c('alignment_radius_set', { bends: [{ pi: 1, radius: 10 }] }); ok(y.r.isError && /at least 2|not a bend/.test(y.text), 'PI 1 (the start) is not a bend');
  y = await c('alignment_radius_set', { bends: [{ pi: 3, radius: 10 }] }); ok(y.r.isError && /not a bend/.test(y.text), 'the last PI is not a bend');
  y = await c('alignment_radius_set', { bends: [{ pi: 2, radius: 10 }, { pi: 2, radius: 20 }] }); ok(y.r.isError && /twice/.test(y.text), 'a bend listed twice is refused');
  y = await c('alignment_radius_set', { bends: [{ pi: 2, radius: -5 }] }); ok(y.r.isError && /Invalid arguments/.test(y.text), 'a negative radius is refused by the schema');
  y = await c('alignment_radius_set', { alignment: 'nope', bends: [{ pi: 2, radius: 5 }] }); ok(y.r.isError && /no alignment/.test(y.text), 'an unknown alignment is named');
  const z = await c('alignment_radius_set', { bends: [{ pi: 2, radius: 0 }] });
  ok(!z.r.isError && q.state.alignments[0].pis[1].r === 0 && z.v.bends[0].radius === 0 && z.v.bends[0].changed, 'radius 0 makes the bend sharp again'); near(z.v.length, 200, 1e-6, 'and the length is 200 again');
  q.undo(); ok(q.state.alignments[0].pis[1].r === 30, 'one undo returns the 30 ft curve'); q.undo(); ok(q.state.alignments[0].pis[1].r === 0, 'and the next, the sharp corner');
}

section('alignment_radius_set: each bend its own radius, neighbors that share a leg');
{
  const q = new PJ.Project(); q.state.units = 'm';
  q.state.alignments.push({ id: 'a1', name: 'S', start: 0, pis: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }], pvis: [] });
  const t = AG.egTools({ project: () => q }).find((x) => x.name === 'alignment_radius_set');
  const r = t.run({ bends: [{ pi: 2, radius: 30 }, { pi: 3, radius: 60 }] });
  ok(r.bends.map((b) => b.radius).join() === '30,60' && r.bends.every((b) => b.changed), 'two bends, two radii (30 and 60) in one step');
  near(r.bends[0].tangent, 30, 1e-6, 'bend 1 tangent'); near(r.bends[1].tangent, 60, 1e-6, 'bend 2 tangent');
  let e = null; try { t.run({ bends: [{ pi: 2, radius: 60 }, { pi: 3, radius: 60 }] }); } catch (x) { e = x; }
  ok(e && e.code === 'invalid_argument' && /Largest radius that fits/.test(e.next.join(' ')), '60 + 60 on a 100 m middle leg: tangents 120 > 100, refused with the largest that fits');
  ok(q.state.alignments[0].pis[1].r === 30 && q.state.alignments[0].pis[2].r === 60, 'and the earlier radii stand');
  const r2 = t.run({ bends: [{ pi: 3, radius: 0 }] }); ok(r2.bends[0].radius === 30 && r2.bends[0].changed === false && r2.bends[1].radius === 0 && r2.bends[1].changed, 'a bend not named keeps its radius and says unchanged');
}

section('route_alignment_add: a radius for each bend');
{
  const q = new PJ.Project(); q.state.units = 'ft';
  const t = AG.egTools({ project: () => q }).find((x) => x.name === 'route_alignment_add');
  const route = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }];
  const a = t.run({ points: route, radii: [30, 45], name: 'Two radii' });
  ok(a.bends.length === 2 && a.bends[0].radius === 30 && a.bends[1].radius === 45 && !a.bends.some((b) => b.reducedToFit), 'radii [30, 45]: each bend its own, none reduced');
  const al = q.state.alignments.at(-1); ok(al.pis[1].r === 30 && al.pis[2].r === 45 && al.pis[0].r === 0 && al.pis[3].r === 0, 'the alignment holds 0, 30, 45, 0');
  near(a.length, 100 + 100 + 100 - 2 * 30 - 2 * 45 + (30 + 45) * Math.PI / 2, 5e-3, 'its length is the legs less the tangents plus the two quarter arcs');
  const b = t.run({ points: route, radii: [40, 80], radius: 10 });
  ok(b.bends[1].asked === 80 && b.bends[1].radius === 50 && b.bends[1].reducedToFit === true && !b.bends[0].reducedToFit, 'a radius of 80 on 100 ft legs is reduced to 50 and says so for that bend only');
  const c = t.run({ points: route, radii: [20], radius: 15 });
  ok(c.bends[0].radius === 20 && c.bends[1].radius === 15, 'a bend radii does not name takes `radius`');
  const e = t.run({ points: route }); ok(e.bends.every((b) => b.radius === 0), 'with neither, the bends stay sharp (as before)');
  let err = null; try { t.run({ points: route, radii: [1, 2, 3] }); } catch (x) { err = x; } ok(err && err.code === 'invalid_argument', 'more radii than bends is refused');
  const nAl = q.state.alignments.length; q.undo(); ok(q.state.alignments.length === nAl - 1, 'one undo removes the alignment');
}

section('corridor_create: refusals');
{
  const s0 = snap(); const v0 = p.version;
  let x = await call('corridor_create', {});
  ok(x.r.isError && /no design profile/.test(x.text) && snap() === s0, 'no profile on the alignment and none given: refused, with what to pass');
  x = await call('corridor_create', { profile: [{ station: 1000, elevation: 102 }] });
  ok(x.r.isError && /Invalid arguments/.test(x.text), 'a profile of one point is refused by the schema');
  x = await call('corridor_create', { profile: [{ station: 1000, elevation: 102 }, { station: 1100, elevation: 110 }] });
  ok(x.r.isError && /does not cover/.test(x.text) && snap() === s0, 'a profile that stops short of the alignment end is refused');
  x = await call('corridor_create', { profile: [{ station: 1000, elevation: 102 }, { station: 1000, elevation: 110 }, { station: 1160, elevation: 118 }] });
  ok(x.r.isError && /must rise/.test(x.text) && snap() === s0, 'profile stations that do not rise are refused');
  x = await call('corridor_create', { alignment: 'nope', profile: [{ station: 1000, elevation: 1 }, { station: 1160, elevation: 2 }] });
  ok(x.r.isError && /no alignment/.test(x.text), 'an unknown alignment is named');
  x = await call('corridor_create', { from: 900, to: 1100, profile: [{ station: 900, elevation: 1 }, { station: 1160, elevation: 2 }] });
  ok(x.r.isError && /outside/.test(x.text) && snap() === s0, 'a station range outside the alignment is refused');
  x = await call('corridor_create', { from: 1100, to: 1050, profile: [{ station: 1000, elevation: 1 }, { station: 1160, elevation: 2 }] });
  ok(x.r.isError && /greater than/.test(x.text), 'to before from is refused');
  x = await call('corridor_create', { lane: 0, profile: [{ station: 1000, elevation: 1 }, { station: 1160, elevation: 2 }] });
  ok(x.r.isError && /lane must be/.test(x.text), 'a lane of 0 is refused');
  ok(p.version === v0, 'none of the refusals changed the project');
}

let corrId;
section('corridor_create: a road 1 ft above the ground, worked by hand');
{
  // the ground along y = 100 is 100 + 0.1 x; station 1000 is x = 20 (ground 102), station 1160 is x = 180 (ground 118); the profile runs 1 ft above it
  const c0 = changes;
  const x = await call('corridor_create', { profile: [{ station: 1000, elevation: 103 }, { station: 1160, elevation: 119 }], name: 'Main road' });
  const v = x.v; corrId = v?.corridor;
  ok(!x.r.isError && corrId === 'a1' && v.alignment === 'a1' && v.from === 1000 && v.to === 1160 && v.lane === 12 && v.shoulder === 4 && v.cutSlope === 2 && v.fillSlope === 3 && v.profilePoints === 2, 'made, the defaults in the result (12 ft lane, 4 ft shoulder, 2:1 cut, 3:1 fill): ' + x.text.slice(0, 200));
  ok(changes === c0 + 1 && p.state.alignments[0].corridor.on === true && p.state.alignments[0].pvis.length === 2 && p.state.alignments[0].corridor.name === 'Main road', 'one change; the corridor is on, the profile stored, the name kept');
  ok(Array.isArray(v.problems) && v.problems.length === 0, 'no problems: ' + JSON.stringify(v.problems));
  // fill section per side: lane (1 + 0.76)/2 x 12 = 10.56, shoulder (0.76 + 0.6)/2 x 4 = 2.72, daylight 0.5 x 0.6 x 1.8 = 0.54: 13.82; two sides 27.64 ft2 x 160 ft = 4422 ft3 = 163.8 yd3
  ok(v.earthwork && v.earthwork.unit === 'yd³', 'earthwork read back in yd3');
  near(v.earthwork.fill, 163.8, 163.8 * 0.04, 'fill 163.8 yd3 (hand-worked cross section x 160 ft)'); ok(v.earthwork.cut < 2, 'cut is only noise at the ends: ' + v.earthwork.cut);
  const row = p.volumes()?.items?.find((q) => q.id === 'a1'); near(row.fill / 27, v.earthwork.fill, 0.01, "matches the app's own volume row for the corridor");
  const sec = p.graded().items.find((q) => q.id === 'a1'); ok(sec && sec.kind === 'corridor', 'it is a corridor item of the graded surface');
  // refuses a second over the same stations
  const s0 = snap(); let y = await call('corridor_create', { from: 1050, to: 1100 });
  ok(y.r.isError && /already has a corridor/.test(y.text) && snap() === s0, 'a second corridor over stations the first covers is refused');
  y = await call('corridor_create', { profile: [{ station: 1000, elevation: 1 }, { station: 1160, elevation: 2 }] });
  ok(y.r.isError && /already has a design profile|already has a corridor/.test(y.text), 'a profile is never replaced');
  p.undo(); ok(!p.state.alignments[0].corridor?.on && p.state.alignments[0].pvis.length === 0, 'one undo removes the corridor and the profile it added together'); p.redo(); ok(p.state.alignments[0].corridor?.on, 'redo');
  // survives a save and open
  const back = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project;
  ok(back.state.alignments[0].corridor.on && back.state.alignments[0].corridor.lane === 12 && back.state.pads.length >= 1, 'pads and the corridor are in the saved file and read back');
}

section('corridor_create: a station range, a further corridor, own widths in metres');
{
  const q = mk('m');   // metres: the ground is the same numbers; the defaults are 3.6 m lanes
  q.state.alignments[0].pvis = [{ sta: 1000, z: 103, L: 0 }, { sta: 1160, z: 119, L: 0 }];
  const t = AG.egTools({ project: () => q }).find((x) => x.name === 'corridor_create');
  const a = t.run({ from: 1000, to: 1060, lane: 3.5, shoulder: 1, cutSlope: 1.5, fillSlope: 2, name: 'West' });
  ok(a.corridor === 'a1' && a.lane === 3.5 && a.shoulder === 1 && a.from === 1000 && a.to === 1060 && q.state.alignments[0].corridor.to === 1060, 'the first corridor, over a station range, in metres');
  ok(a.earthwork && a.earthwork.unit === 'm³' && a.earthwork.fill > 0, 'earthwork in m3: ' + JSON.stringify(a.earthwork));
  const b = t.run({ from: 1100, to: 1160, name: 'East' });
  ok(/^cr\d+$/.test(b.corridor) && q.state.alignments[0].corridors.length === 1 && q.state.alignments[0].corridors[0].id === b.corridor && b.lane === 3.6, 'a second corridor on the same alignment gets its own id (cr<n>) and the metric default');
  let e = null; try { t.run({ from: 1050, to: 1120 }); } catch (x) { e = x; } ok(e && e.code === 'conflict', 'a range that overlaps either is a conflict');
  const row = q.volumes()?.items?.find((x) => x.id === b.corridor); ok(row && b.earthwork && Math.abs(row.fill - b.earthwork.fill) < 1e-6 * Math.max(1, row.fill) + 1e-3 * 1 || (row && Math.abs(row.fill - b.earthwork.fill) < 0.01), 'the result matches the volume row of the second corridor');
  q.undo(); ok(!(q.state.alignments[0].corridors || []).length, 'undo removes the second corridor only'); ok(q.state.alignments[0].corridor?.on, 'the first stays');
}

section('corridor_create: a bend with a radius makes the road follow the curve');
{
  const q = mk('ft');
  q.state.alignments[0].pis = [{ x: 20, y: 40, r: 0 }, { x: 100, y: 40, r: 0 }, { x: 100, y: 140, r: 0 }];
  const t = AG.egTools({ project: () => q }), set = t.find((x) => x.name === 'alignment_radius_set'), mkc = t.find((x) => x.name === 'corridor_create');
  const len0 = q.alignment(q.state.alignments[0]).length;
  set.run({ bends: [{ pi: 2, radius: 40 }] });
  const al = q.alignment(q.state.alignments[0]); near(al.length, len0 - 80 + 40 * Math.PI / 2, 5e-3, 'the radius shortens the centerline by 2T less the arc');
  const r = mkc.run({ profile: [{ station: 1000, elevation: 102 }, { station: 1000 + al.length, elevation: 110 }] });
  ok(r.problems.length === 0 && r.earthwork && r.earthwork.area > 0, 'a corridor over the curved alignment grades without problems');
}

section('route_find follows existing roads (FX.984)');
{
  const q = mk('ft');
  q.state.alignments.push({ id: 'a2', name: 'Old road', start: 0, pis: [{ x: 100, y: 20, r: 0 }, { x: 100, y: 180, r: 0 }], pvis: [] });
  const rt = AG.egTools({ project: () => q, changed: () => {} }).find((t) => t.name === 'route_find');
  ok(rt.inputSchema.properties.followExistingRoads?.type === 'boolean' && rt.inputSchema.properties.roadFactor && rt.inputSchema.properties.roadWidth, 'route_find has followExistingRoads, roadFactor and roadWidth');
  const base = { from: { x: 112, y: 20 }, to: { x: 112, y: 180 }, maxGradePercent: 12, cell: 4, width: 20, earthCostPerCubicUnit: 0.001, limit: 1000 };
  const a = await rt.run(base), b = await rt.run({ ...base, followExistingRoads: true, roadFactor: 0.3, roadWidth: 20 });
  ok(a.found && b.found && b.roadStrips > 10, 'both routes are found; the existing road made strips');
  const off = (r) => Math.max(...r.points.map((x) => Math.abs(x.x - 100)));
  near(a.cut + a.fill, 84.7, 2, 'across a 10 % cross-slope a 20 ft road: 20 x 20 x 0.1 / 4 / (1 - 3 x 0.1) = 14.29 sq ft x 160 ft / 27 = 84.7 yd3');
  ok(b.cut + b.fill < (a.cut + a.fill) * 0.5, 'following the old road counts much less new earthwork: ' + (b.cut + b.fill).toFixed(1) + ' vs ' + (a.cut + a.fill).toFixed(1));
  ok(off(b) <= 14 && b.points.filter((x) => Math.abs(x.x - 100) <= 10).length >= b.points.length * 0.6, 'the route keeps to the old road (largest offset ' + off(b).toFixed(1) + ')');
  const none = mk('ft'); const rt2 = AG.egTools({ project: () => (none.state.alignments = [], none), changed: () => {} }).find((t) => t.name === 'route_find');
  const c = await rt2.run({ ...base, followExistingRoads: true });
  ok(c.found && /no alignment/.test(c.followedRoads), 'with no alignment it says there was nothing to follow');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

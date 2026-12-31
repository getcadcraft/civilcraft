#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-stripe-stations.mjs — Junctions and striping, Rail turnouts: a station typed for a gap, a sign or a turnout is a station of the alignment it is on,
 * whatever that alignment starts at. The expected places are worked out by hand below, on a straight and on a curve. An alignment that starts at 0 gives what it always gave.
 *   node bin/test-civilcraft-stripe-stations.mjs [--build dev|x.y]
 */
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APP = path.join(REPO, 'public_html/assets/apps/civilcraft', arg('--build') || 'dev');
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = manifest.imports?.[spec]; if (m && spec !== 'three') return { url: pathToFileURL(path.join(REPO, 'public_html', m)).href, shortCircuit: true }; return next(spec, ctx); } });
const mod = (f) => import(pathToFileURL(path.join(APP, f)).href);
(await mod('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const R = await mod('geo-run.js'), I = await mod('intersection.js'), PJ = await mod('project.js'), AG = await mod('geo-agent.js'), UI = await mod('geo-ui.js'), RS = await mod('restation.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const near = (a, b, tol, m) => ok(Number.isFinite(a) && Math.abs(a - b) <= tol, `${m}: ${a} vs ${b} (±${tol})`);
const at = (q, x, y, tol, m) => { near(q?.x, x, tol, m + ', x'); near(q?.y, y, tol, m + ', y'); };

// A road in feet: 300 east from (0, 0) to the PI at (300, 0), then 300 north to (300, 300), with a curve of radius 100 at the PI, 10+00 at its start.
//   The turn is a right angle, so the tangent is 100: the curve runs from (200, 0) to (300, 100) about the center (200, 100), and is 100·π/2 = 157.0796 long.
//   Stations: 10+00 at (0, 0), 12+00 at the start of the curve, 13+57.0796 at its end, 15+57.0796 at (300, 300).
const PIS = [{ x: 0, y: 0 }, { x: 300, y: 0, r: 100 }, { x: 300, y: 300 }], ARC = 50 * Math.PI, mid = 1200 + ARC / 2;   // mid = 12+78.5398, the middle of the curve
const c45 = Math.SQRT1_2, MID = { x: 200 + 100 * c45, y: 100 - 100 * c45 };   // (270.7107, 29.2893), the road going north-east there
const project = (start, stripe, turnout = null, units = 'ft') => {
  const p = new PJ.Project(); p.state.units = units;
  p.change('t', (s) => {
    s.alignments.push({ id: 'a1', name: 'Main', start, pis: PIS.map((q) => ({ ...q })), pvis: [] });
    s.geo = { ...(stripe ? { stripes: [{ id: 'g1', name: 'Striping', alignment: 'a1', show: 'yes', ...stripe }] } : {}), ...(turnout ? { turnouts: [{ id: 'g2', name: 'T1', n: 8, gauge: 1.435, side: 'L', switchLength: 6.1, switchAngle: 0.0143, spacing: 0, alignment: 'a1', show: 'yes', ...turnout }] } : {}) };
  });
  return p;
};
const plan = (breaks) => ({ lanesLeft: 1, lanesRight: 1, laneWidth: 12, centre: 'dashed', edge: false, breaks });   // only the center line is painted, so a gap is measured on the road itself
const WHOLE = { marking: { 'centre-dashed': { dash: 1e6, gap: 1 } } };   // one dash as long as the road: what is painted is exactly what the gaps leave
const lineOf = (p) => p.alignment(p.state.alignments[0]).polyline(15).map((q) => ({ x: q.x, y: q.y }));
/** The window over a project, as the app makes it (geo-ui.js asks only for these when it draws and lists problems). */
const ui = (p) => UI.createGeo({ el: () => ({}), root: null, project: () => p, units: () => p.state.units, say() {}, download() {}, fileStem: () => 't', ground: () => null });
const signsOn = (p) => ui(p).drawing().entities.filter((e) => e.layer === 'C-ROAD-SIGN' && e.type === 'point');

// ---- the engine: the station of the line's first point
{
  const line = [{ x: 0, y: 0 }, { x: 500, y: 0 }];
  const s = I.signsFor(line, { start: 1000, signs: [{ kind: 'stop', station: 1050, side: 'R', offset: 6 }], repeat: [{ kind: 'speed', every: 200, side: 'L', offset: 6 }, { kind: 'no-parking', every: 100, side: 'R', offset: 3, from: 1100, to: 1300 }] });
  at(s.signs.find((g) => g.kind === 'stop'), 50, -6, 1e-9, 'a sign at 10+50 is 50 along, 6 to the right');
  ok(s.signs.find((g) => g.kind === 'stop').station === 1050, 'the schedule keeps the station as typed');
  const rep = (k) => s.signs.filter((g) => g.kind === k).map((g) => [g.station, Math.round(g.x * 1e6) / 1e6]);
  ok(JSON.stringify(rep('speed')) === '[[1000,0],[1200,200],[1400,400]]', 'signs every 200 run from the first station to the last: ' + JSON.stringify(rep('speed')));
  ok(JSON.stringify(rep('no-parking')) === '[[1100,100],[1200,200],[1300,300]]', 'signs every 100 from 11+00 to 13+00: ' + JSON.stringify(rep('no-parking')));
}

// ---- signs on the plan and in the .dxf (the window's own drawing), on the straight and on the curve
{
  const p = project(1000, { plan: plan([]), signs: [{ kind: 'stop', station: 1050, side: 'R', offset: 6 }, { kind: 'speed', station: mid, side: 'R', offset: 10 }, { kind: 'yield', station: 1400, side: 'L', offset: 6 }] });
  const s = signsOn(p); ok(s.length === 3, 'three signs: ' + s.length);
  at(s[0], 50, -6, 1e-6, 'the sign at 10+50, on the straight');
  // the middle of the curve is 100 from the center; 10 to the right of a left-hand curve is 110 from it, on the same ray
  // (the drawing takes the curve in straight pieces of up to half a degree, so square to the road is within 0.0044 rad: 0.044 at an offset of 10)
  at(s[1], 200 + 110 * c45, 100 - 110 * c45, 0.045, 'the sign in the middle of the curve');
  // 14+00 is 1400 − 1357.0796 = 42.9204 north of the end of the curve; 6 to the left of a road going north is 6 west
  at(s[2], 294, 142.9204, 0.02, 'the sign at 14+00, past the curve');
}

// ---- gaps: what is left unpainted
{
  const p = project(1000, { plan: { ...plan([{ from: 1050, to: 1070 }, { from: mid - 10, to: mid + 10 }]), ...WHOLE }, signs: [] }), item = p.state.geo.stripes[0];
  const r = R.runStripe(item, lineOf(p), 'ft', 1000).stripe, seg = r.items.map((q) => q.pts);
  ok(seg.length === 3, 'two gaps leave three pieces: ' + seg.length);
  at(seg[0]?.[0], 0, 0, 1e-9, 'the first piece starts with the road'); at(seg[0]?.at(-1), 50, 0, 1e-6, 'it stops at 10+50'); at(seg[1]?.[0], 70, 0, 1e-6, 'the next starts at 10+70');
  // 10 along a radius of 100 is a turn of 0.1: the gap runs from 0.1 before the middle of the curve to 0.1 after it
  const on = (a) => ({ x: 200 + 100 * Math.sin(a), y: 100 - 100 * Math.cos(a) }), a = on(Math.PI / 4 - 0.1), b = on(Math.PI / 4 + 0.1);
  at(seg[1]?.at(-1), a.x, a.y, 0.02, 'the gap on the curve starts 10 before its middle'); at(seg[2]?.[0], b.x, b.y, 0.02, 'and ends 10 after it');
  near(r.quantities.total, 200 + ARC + 200 - 40, 0.01, 'the painted length is the road less the two gaps');
  // and the same gap on the plan: no center line drawn between x = 50 and x = 70
  const drawn = ui(p).drawing().entities.filter((e) => e.layer === 'C-ROAD-MARK-YELLOW');
  const dashAt = (x) => drawn.some((e) => e.pts[0].y === 0 && e.pts.at(-1).y === 0 && e.pts[0].x < x && e.pts.at(-1).x > x);
  ok(!dashAt(60) && drawn.some((e) => Math.abs(e.pts[0].x - 70) < 1e-6), 'the plan leaves the same gap and paints again from 10+70');
}

// ---- a turnout in the .dxf stands where the plan draws it (rail-turnouts.js has always read its station as the alignment's)
for (const [sta, x, y, tol, what] of [[1050, 50, 0, 1e-6, 'on the straight'], [mid, MID.x, MID.y, 0.02, 'on the curve']]) {
  const p = project(1000, null, { station: sta }), toe = ui(p).drawing().entities.find((e) => e.layer === 'C-RAIL-TURNOUT')?.pts[0], placed = p.railTurnouts(p.state.alignments[0])[0];
  at(toe, x, y, tol, 'the turnout toe ' + what); at(toe, placed.toe.x, placed.toe.y, tol, 'the same place as on the plan ' + what);
}

// ---- the assistant's tools give the same places
{
  const p = project(1000, { plan: plan([{ from: 1050, to: 1070 }]), signs: [{ kind: 'stop', station: 1050, side: 'R', offset: 6 }] });
  const tools = Object.fromEntries(AG.geoTools({ project: () => p, changed: () => {} }).map((d) => [d.name, d]));
  const r = tools.stripe_run.run({ stripe: 'g1' }); at(r.signs[0], 50, -6, 1e-6, 'stripe_run: the sign'); ok(r.signs[0].station === 1050, 'stripe_run: its station');
  const d = tools.geo_drawing.run({}), w = ui(p).drawing().entities; ok(d.objects === w.length && d.layers['C-ROAD-MARK-YELLOW'] === w.filter((e) => e.layer === 'C-ROAD-MARK-YELLOW').length, 'geo_drawing: as many objects as the window draws');
  const own = tools.stripe_run.run({ stripe: 'g1', polyline: [{ x: 0, y: 0 }, { x: 2000, y: 0 }] }); near(own.signs[0].x, 1050, 1e-6, 'stripe_run along a polyline: distances from its first point');
}

// ---- drawings saved before, with distances typed on an alignment that does not start at 0: they are named, not passed over
{
  const p = project(1000, { plan: plan([{ from: 40, to: 60 }, { from: 1050, to: 1070 }]), signs: [{ kind: 'stop', station: 50, side: 'R', offset: 6 }, { kind: 'yield', station: 1100, side: 'R', offset: 6 }] });
  const q = PJ.Project.fromJSON(JSON.parse(JSON.stringify(p.toJSON()))).project, item = q.state.geo.stripes[0];
  ok(item.signs[0].station === 50 && item.plan.breaks[0].from === 40, 'opening the file changes no number in it');
  const probs = ui(q).problems(); ok(probs.length === 1 && probs[0].code === 'geo.stripe.off', 'one entry in Problems, without opening the window: ' + JSON.stringify(probs.map((x) => x.code)));
  const text = probs[0]?.text || ''; ok(text.includes('0+40.00') && text.includes('0+60.00') && text.includes('0+50.00') && !text.includes('11+00.00'), 'it names the gap and the sign that are off, not the others: ' + text);
  ok(text.includes('10+00.00') && text.includes('15+57.08') && !/[{}]/.test(text), 'and where the alignment runs: ' + text);
  at(signsOn(q)[0], 0, -6, 1e-6, 'a sign before the start stands at the start, to the right of the road there');
  q.change('put right', (s) => { s.geo.stripes[0].signs[0].station = 1050; s.geo.stripes[0].plan.breaks.shift(); }); ok(ui(q).problems().length === 0, 'typed as stations, nothing is left to say');
  at(signsOn(q)[0], 50, -6, 1e-6, 'and the sign stands where it was');
}

// ---- a new start station (Properties, Start station): the gaps, signs and turnouts on the alignment keep their place, as its profile does
{
  const stripe = { plan: plan([{ from: 50, to: 70 }]), signs: [{ kind: 'stop', station: 50, side: 'R', offset: 6 }, { kind: 'yield', station: 400, side: 'L', offset: 6 }] }, p = project(0, stripe, { station: 100 });
  p.change('other', (s) => { s.geo.stripes.push({ ...JSON.parse(JSON.stringify(s.geo.stripes[0])), id: 'g8', alignment: 'a9' }); s.geo.turnouts.push({ ...s.geo.turnouts[0], id: 'g9', alignment: 'a9' }); });
  const drawn = () => JSON.stringify(ui(p).drawing().entities, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 + 0 : v)), toe = () => p.railTurnouts(p.state.alignments[0])[0].toe, was = drawn(), steps = p.undoStack.length;
  const restart = (x) => p.change('start', (s) => { const a = s.alignments[0], d = x - a.start; a.start = x; RS.restation(s, 'a1', d); });   // what the Start station box does (props-ui.js)
  restart(1000);
  const [g, other] = p.state.geo.stripes; ok(g.signs[0].station === 1050 && g.signs[1].station === 1400 && g.plan.breaks[0].from === 1050 && g.plan.breaks[0].to === 1070 && p.state.geo.turnouts[0].station === 1100, 'from 0 to 10+00: every station moves 1000: ' + JSON.stringify([g.signs, g.plan.breaks]));
  ok(drawn() === was, 'and the drawing does not move'); at(toe(), 100, 0, 1e-6, 'nor the turnout on the plan'); ok(ui(p).problems().length === 0, 'nothing is off the alignment');
  ok(other.signs[0].station === 50 && other.plan.breaks[0].from === 50 && p.state.geo.turnouts[1].station === 100, 'what is on another alignment is left alone');
  restart(-250); ok(drawn() === was && p.state.geo.stripes[0].signs[0].station === -200, 'a start station below 0 too');
  restart(0); ok(drawn() === was && p.state.geo.stripes[0].signs[0].station === 50, 'and back to 0');
  p.undo(); p.undo(); p.undo(); ok(p.undoStack.length === steps && drawn() === was && p.state.geo.stripes[0].signs[1].station === 400, 'each is one undo step');
}

// ---- a file saved when gaps and signs were distances: opening it says to check them, once
{
  const item = { plan: plan([{ from: 1050, to: 1070 }]), signs: [{ kind: 'stop', station: 1100, side: 'R', offset: 6 }] };
  const saved = (start, it = item, old = true) => { const o = JSON.parse(JSON.stringify(project(start, it).toJSON())); if (old) delete o.stripeStations; return o; }, notes = (o) => PJ.Project.fromJSON(o).notes;
  const n = notes(saved(1000)); ok(n.length === 1 && n[0].includes('Striping') && !/[{}]/.test(n[0]), 'every number is also a station of the alignment, so only this can say it: ' + JSON.stringify(n));
  ok(notes(saved(1000, item, false)).length === 0, 'a file saved now says nothing'); ok(notes(saved(0)).length === 0, 'an alignment from 0 says nothing');
  ok(notes(saved(1000, { plan: plan([]), signs: [] })).length === 0, 'striping with no gap and no sign says nothing');
  ok(!('stripeStations' in project(1000, null).toJSON()), 'a project with no striping is written as before');
}

// ---- the end of the alignment, typed as it is shown
{
  const it = (sta) => ({ plan: { breaks: [] }, signs: [{ station: sta }] }), end = 1000 + 400 + ARC;   // 1557.0796, shown as 15+57.08
  ok(R.stripeOff(it(1557.08), 1000, end).length === 0 && R.stripeOff(it(1000), 1000, end).length === 0, '15+57.08 and 10+00 are on it'); ok(R.stripeOff(it(1557.2), 1000, end).length === 1 && R.stripeOff(it(999.9), 1000, end).length === 1, '15+57.20 and 9+99.90 are not');
}

// ---- an alignment that starts at 0: nothing changes, and nothing new is said
{
  const p = project(0, { plan: plan([{ from: 50, to: 70 }]), signs: [{ kind: 'stop', station: 50, side: 'R', offset: 6 }, { kind: 'yield', station: 5000, side: 'R', offset: 6 }] }, { station: 50 });
  const [stop, past] = signsOn(p); at(stop, 50, -6, 1e-9, 'a sign at 50'); at(past, 306, 300, 0.02, 'a sign past the end stands at the end, as before');
  ok(ui(p).problems().length === 0, 'no new entry in Problems');
  const line = lineOf(p), item = p.state.geo.stripes[0]; ok(JSON.stringify(R.runStripe(item, line, 'ft')) === JSON.stringify(R.runStripe(item, line, 'ft', 0)), 'a plain line and an alignment from 0 are the same');
}
console.log(`stripe-stations: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

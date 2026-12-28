#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-feature-source.mjs — CivilCraft 0.17 s-3311: longitudinal feature, stepped offset and Quick drape on an alignment,
 * an offset alignment, a curve return and a closed line; the interval switch; Update vertical; what the project file keeps; and the
 * intersection grading (a plain feature group of feature lines).
 *   node bin/test-civilcraft-feature-source.mjs [--build dev|x.y]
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
(await imp('i18n.js')).init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const S = await imp('feature-source.js');
const { cleanFeature, stations } = await imp('featureline.js');
const { cleanGroup } = await imp('feature-groups.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('FAIL', m, x === undefined ? '' : JSON.stringify(x)); } };
const near = (a, b, m, e = 1e-6) => ok(Number.isFinite(a) && Math.abs(a - b) <= e, m, [a, b]);

const p = new Project(); p.state.units = 'ft';
p.change('x', (s) => {
  s.alignments.push({ id: 'a1', name: 'Main', pis: [{ x: 0, y: 0 }, { x: 200, y: 0 }], start: 100, pvis: [{ sta: 100, z: 10 }, { sta: 300, z: 14 }] });
  s.offsetAlignments = [{ id: 'oa1', name: 'Edge', parent: 'a1', hz: [{ sta: 100, off: 12 }], vt: [{ sta: 100, slope: -0.02 }] }];
  s.features.push(cleanFeature({ id: 'f9', name: 'Ring', closed: true, use: 'off', pts: [{ x: 0, y: 50, z: 1 }, { x: 40, y: 50, z: 1 }, { x: 40, y: 90, z: 1 }, { x: 0, y: 90, z: 1 }] }));
  s.seq = 20;
});
const L = (r) => stations({ pts: r.pts, closed: r.closed }).pop();

const a = S.sourceOf(p, 'a1');
near(a.sta0, 100, 'alignment first station'); near(a.length, 200, 'alignment length'); near(a.zAt(100), 12, 'alignment elevation from its profile');
{ const r = S.build(p, { tool: 'drape', id: 'a1', profile: 'source', ivOn: true, iv: 50 });
  ok(r.pts.length === 5, 'interval 50 on 200 ft: 5 points', r.pts?.length); near(r.pts[2].z, 12, 'z at the middle'); }
{ const r = S.build(p, { tool: 'drape', id: 'a1', profile: 'source' }); ok(r.pts.length === 2, 'interval off: only the ends', r.pts?.length); }
{ const r = S.build(p, { tool: 'drape', id: 'a1', profile: 'source', ivOn: true }); ok(r.pts.length === 21, 'interval empty: the source own (10 ft)', r.pts?.length); }
{ const r = S.build(p, { tool: 'drape', id: 'a1', profile: 'source', ivOn: true, iv: 50, a: 125, b: 225 }); near(L(r), 100, 'start to end station'); near(r.pts[0].x, 25, 'starts at station 1+25'); near(r.pts[0].z, 10.5, 'elevation there'); }
{ const r = S.build(p, { tool: 'offset', id: 'oa1', dist: 3, dz: 0.5 }); near(r.pts[0].y, -15, 'offset of an offset alignment, right of it'); near(r.pts[0].z, 10 - 0.24 + 0.5, 'its own elevation plus the step'); }
{ const r = S.build(p, { tool: 'long', id: 'a1', side: 1, off0: 5, off1: 9, mode: 'slope', s0: -0.02, s1: -0.02 }); near(r.pts[0].y, -5, 'longitudinal start offset'); near(r.pts.at(-1).y, -9, 'end offset'); near(r.pts.at(-1).z, 14 - 0.18, 'cross slope from the profile'); }
{ const r = S.build(p, { tool: 'long', id: 'oa1', side: 1, off0: 3, off1: 3, mode: 'slope', s0: -0.02, s1: -0.02 }); ok(r.pts.length === 2, 'interval off on an offset alignment on a straight grade: only the ends', r.pts.length); }
// curve return as a source
p.change('r', (s) => {
  s.alignments.push({ id: 'a2', name: 'Side', pis: [{ x: 100, y: -150 }, { x: 100, y: 150 }], start: 0, pvis: [{ sta: 0, z: 12 }, { sta: 300, z: 12 }] });
  s.curveReturns = [{ id: 'rt1', name: 'CR', a: 'a1', sa: 'L', b: 'a2', sb: 'R', kind: 1, r: [20], near: { x: 100, y: 0 } }];
});
{ const c = S.sourceOf(p, 'rt1'); ok(c && !c.problem, 'curve return is a source', c?.problem);
  const r = S.build(p, { tool: 'drape', id: 'rt1', profile: 'source' }); ok(r.pts.some((q) => q.b), 'interval off keeps the true arc', r.pts); near(L(r), c.length, 'its length', 1e-6);
  const q = S.build(p, { tool: 'drape', id: 'rt1', profile: 'source', ivOn: true, iv: 5 }); near(L(q), c.length, 'stationed arc has the same length'); ok(q.pts.length > r.pts.length + 3, 'interval adds points', q.pts.length); }
// closed line
{ const whole = S.build(p, { tool: 'drape', id: 'f9', profile: 'source' }); ok(whole.closed === true && whole.pts.length === 4, 'closed shape: the whole loop stays closed', whole.pts?.length);
  const part = S.build(p, { tool: 'drape', id: 'f9', profile: 'source', a: 140, b: 20 }); near(L(part), 40, 'closed shape: from 140 round the start to 20'); ok(!part.closed, 'a part is open'); }
// design / existing surface
{ const flat = { elevationAt: () => 7 }; const r = S.build(p, { tool: 'drape', id: 'a1', profile: 'fg' }, { fg: flat }); near(r.pts[0].z, 7, 'D: design surface'); ok(S.build(p, { tool: 'drape', id: 'a1', profile: 'eg' }, {}).problem === 'noeg', 'E without ground is said'); }
// update vertical
{ const meta = { tool: 'long', id: 'a1', name: 'Main', side: 1, off0: 5, off1: 5, mode: 'slope', s0: -0.02, s1: -0.02, ivOn: true, iv: 50 };
  const made = cleanFeature({ id: 'f30', name: 'L', use: 'off', pts: S.build(p, meta).pts, src: meta });
  ok(made.src && made.src.tool === 'long' && made.src.iv === 50, 'the project file keeps how it was made', made.src);
  p.change('pr', (s) => { s.alignments[0].pvis = [{ sta: 100, z: 10 }, { sta: 225, z: 20 }, { sta: 300, z: 14 }]; });
  const u = S.updateVertical(p, made);
  near(u.f.pts[0].z, 10 - 0.1, 'update: first point'); near(u.f.pts.find((q) => Math.abs(q.x - 100) < 1e-6).z, 18 - 0.1, 'update: a point on the new grade');
  ok(u.added === 1, 'the new grade break becomes a point', u.added); near(u.f.pts.find((q) => Math.abs(q.x - 125) < 1e-6).z, 20 - 0.1, 'its elevation');
  near(u.f.pts[0].y, made.pts[0].y, 'the plan stays'); ok(u.moved < 1e-6, 'no plan difference'); }
ok(S.updateVertical(p, { pts: [], src: null }).problem === 'nosource', 'a plain line has no source');
ok(S.cleanSrc === undefined && cleanFeature({ pts: [{ x: 0, y: 0 }, { x: 1, y: 1 }], src: { tool: 'x', id: 'a1' } }).src === undefined, 'an unknown tool is dropped');
// pick
ok(S.pickSource(p, { x: 50, y: 0.5 }, 3)?.kind === 'alignment', 'pick an alignment'); ok(S.pickSource(p, { x: 50, y: -12.3 }, 3)?.id === 'oa1', 'pick an offset alignment');
// intersection grading = feature group
{ const g = cleanGroup({ id: 'fg1', name: 'G', ixg: true, members: [{ kind: 'line', id: 'f9' }, { kind: 'offset', id: 'oa1' }, { kind: 'curve', id: 'rt1' }], holes: ['f9'] });
  ok(g.ixg === true && !g.ix && g.members.length === 1 && g.holes.length === 1, 'a grading holds feature lines only', g);
  const old = cleanGroup({ id: 'fg2', ix: true, members: [{ kind: 'offset', id: 'oa1' }, { kind: 'curve', id: 'rt1' }] }); ok(old.ix && old.members.length === 2, 'an earlier corridor keeps its members'); }
console.log(`feature-source: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);

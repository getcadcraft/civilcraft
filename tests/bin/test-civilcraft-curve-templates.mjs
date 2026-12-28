#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-curve-templates.mjs — s-3311 (2026-12-25): a feature template along a curve return with no end condition, an interval, key
 * stations and point controls by station; stroking intervals; an intersection corridor's outline with a small gap. DOM-free.
 *   node bin/test-civilcraft-curve-templates.mjs [--build dev]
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
const I18N = await imp('i18n.js');
I18N.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const { Project } = await imp('project.js');
const { cleanCurveReturn } = await imp('curve-return.js');
const { cleanOffsetAlignment } = await imp('offset-alignment.js');
const { cleanFeatureTemplate } = await imp('feature-templates.js');
const { exampleTemplates } = await imp('templates.js');
const { outerLoop } = await imp('intersection-corridor.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const near = (a, b, e = 1e-4) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= e;

const p = new Project(); p.state.units = 'ft';
const road = (id, name, a, b) => ({ id, name, pis: [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], start: 0, pvis: [{ sta: 0, z: 100 }, { sta: Math.hypot(b[0] - a[0], b[1] - a[1]), z: 100 }] });
const lanes = { ...exampleTemplates('ft').find((x) => x.id === 'ex-lanes'), id: 't1' };
p.change('roads', (s) => {
  s.alignments.push(road('a1', 'Main', [0, 0], [1000, 0]), road('a2', 'Oak', [500, 0], [500, -400]));
  s.offsetAlignments = [{ id: 'oa1', name: 'Main edge', parent: 'a1', hz: [{ sta: 0, off: 12 }] }, { id: 'oa2', name: 'Oak edge', parent: 'a2', hz: [{ sta: 0, off: -12 }] }];
  s.curveReturns = [cleanCurveReturn({ id: 'rt1', name: 'Return', a: 'oa1', sa: 'R', b: 'oa2', sb: 'L', kind: 1, r: [25], near: { x: 512, y: -12 } })];
  s.templates = [lanes]; s.seq = 20;
});
const cr = p.curveReturn(p.state.curveReturns[0]);
ok(cr.ok, 'a curve return between the two edges', cr.errors);
const code = lanes.points.find((q) => q.kind === 'slope' || q.kind === 'delta').code;
const rig = (extra) => { const ft = cleanFeatureTemplate({ id: 'ft1', name: 'F', line: 'rt1', tpl: 't1', side: 'L', ...extra }); return { ft, r: p.featureTemplateRig(ft) }; };
const { corridorPatch } = await imp('corridor.js');
const flat = { elevationAt: () => 95, bounds: { minX: -100, minY: -600, maxX: 1100, maxY: 100 } };
const run = (extra) => { const { r } = rig(extra); return { r, out: corridorPatch(flat, r.al, r.prof, r.asm, { units: 'ft' }) }; };
const stas = (o) => o.info.sections.map((s) => s.sta);
const offOf = (o, sta, side = 'L') => { const s = o.info.sections.find((x) => near(x.sta, sta)), q = s?.det[side].find((d) => d.code === code), c = s && o.info.sections.length && s.det[side][0]; return q ? Math.hypot(q.x - c.x, q.y - c.y) : NaN; };
const L = cr.length;

console.log('\nThe template along the curve return');
let A = run({});
ok(A.r.ok && A.out.info.sections.length > 2, 'it builds', A.r.problems);
const nominal = offOf(A.out, stas(A.out)[1]);
const widest = (o) => Math.max(...o.info.sections.map((s) => Math.hypot(s.L[3].x - s.L[0].x, s.L[3].y - s.L[0].y)));
const E = run({ noEnd: true });
ok(widest(A.out) > nominal + 1 && widest(E.out) < nominal + 0.05, 'no end condition: the side stops at the outer edge of the template', [widest(A.out), widest(E.out), nominal]);
const I = run({ noEnd: true, every: 2 });
ok(stas(I.out).every((s, i, a) => !i || s - a[i - 1] <= 2 + 1e-6) && I.out.info.sections.length > E.out.info.sections.length, 'an interval of 2 ft', stas(I.out));
const K = run({ noEnd: true, keys: [7.25, 31.5] });
ok([7.25, 31.5].every((k) => stas(K.out).some((s) => near(s, k, 1e-6))), 'a section exactly at each key station', stas(K.out));
const W = run({ noEnd: true, ctl: [{ code, from: 10, to: 30, off: 14, off2: 18 }] });
ok(near(offOf(W.out, 10), 14, 1e-3) && near(offOf(W.out, 30), 18, 1e-3) && near(offOf(W.out, stas(W.out).find((s) => s > 15 && s < 25)), 14 + (4 * (stas(W.out).find((s) => s > 15 && s < 25) - 10)) / 20, 1e-3), 'point control: the point goes from 14 to 18 ft between two stations', [offOf(W.out, 10), offOf(W.out, 30)]);
ok(near(offOf(W.out, 9.95), nominal, 1e-3) && near(offOf(W.out, 30.05), nominal, 1e-3), 'outside them the template keeps its own width', [offOf(W.out, 9.95), offOf(W.out, 30.05), nominal]);
p.change('back of curb', (s) => { s.features = [{ id: 'f30', name: 'Edge line', closed: false, use: 'off', pts: cr.al.polyline(Infinity, Math.PI / 180).map((q) => { const k = cr.al.pointAt(q.sta); return { x: k.x + Math.sin(k.dir) * -16, y: k.y - Math.cos(k.dir) * -16, z: 99 }; }) }]; });
const F = run({ noEnd: true, ctl: [{ code, from: 5, to: L - 5, src: 'f30', z: true }] });
const mid = stas(F.out).find((s) => s > L / 2);
const q = F.out.info.sections.find((s) => s.sta === mid).det.L.find((d) => d.code === code);
ok(near(offOf(F.out, mid), 16, 0.02) && near(q.z, 99, 1e-3), 'point control: the point follows a line, plan and elevation', [offOf(F.out, mid), q.z]);
const c = cleanFeatureTemplate({ line: 'rt1', tpl: 't1', noEnd: true, every: 5, keys: [9, 3, 9, 'x'], ctl: [{ code, from: 1, to: 2, off: 3 }, { code: 'bad code', from: 0, to: 1, off: 1 }, { code, from: 5, to: 1, off: 1 }] });
ok(c.noEnd && c.every === 5 && c.keys.join() === '3,9' && c.ctl.length === 1, 'the file keeps what is sound', c);

console.log('\nStroking interval');
ok(cleanOffsetAlignment({ id: 'oa9', parent: 'a1', hz: [{ sta: 0, off: 1 }], stroke: 4 }).stroke === 4 && cleanCurveReturn({ ...p.state.curveReturns[0], stroke: 4 }).stroke === 4, 'kept in the file');
const before = p.refLine('rt1').pts.length;
p.change('stroke', (s) => { s.curveReturns[0].stroke = 1; s.offsetAlignments[0].stroke = 50; });
const rt = p.refLine('rt1').pts, oa = p.refLine('oa1').pts;
ok(rt.length > before && rt.every((v, i) => !i || Math.hypot(v.x - rt[i - 1].x, v.y - rt[i - 1].y) <= 1 + 1e-6), 'a curve return gives points at its interval', [before, rt.length]);
ok(oa.length === 21, 'an offset alignment too (1000 ft at 50)', oa.length);
ok(run({ noEnd: true }).out.info.sections.length >= Math.floor(L), 'a template takes the line\'s interval when it has none of its own');

console.log('\nOutline with a small gap');
const arc = []; for (let i = 0; i <= 30; i++) { const a = Math.PI / 2 + (i / 30) * (Math.PI / 2); arc.push({ x: 40 + 25 * Math.cos(a), y: 0 + 25 * Math.sin(a), z: 0 }); }
const P = (x, y) => ({ x, y, z: 0 });
const fig = [[P(0, 60), P(40, 60)], [P(40, 60), P(40, 25)], arc, [P(15, 0), P(0, 0)], [P(0, 0.4), P(0, 60)]];   // the last line stops 0.4 short
const found = { gaps: [], loose: [] };
ok(!outerLoop(fig), 'as drawn, it does not close');
const J = outerLoop(fig, 0.005, 3, found);
ok(J && found.gaps.length === 1 && near(found.gaps[0].d, 0.4), 'a 0.4 ft gap is closed', found);
ok(J && J.some((v) => near(v.x, 40 + 25 * Math.cos(Math.PI * 0.75), 0.05)), 'the edge follows the arc, not a chord');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

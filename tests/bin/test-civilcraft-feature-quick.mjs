#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-feature-quick.mjs — s-3311 (2026-12-26): "No end condition" also takes off a template's own tie to the ground; Boundary from
 * outside elements; Quick feature template; the "Curve returns" element styles. DOM-free.
 *   node bin/test-civilcraft-feature-quick.mjs [--build dev]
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
const { outsideBoundary, quickTemplate } = await imp('feature-quick.js');
const { corridorPatch } = await imp('corridor.js');
const ES = await imp('element-styles.js');
const flat = { elevationAt: () => 95, bounds: { minX: -100, minY: -600, maxX: 1100, maxY: 100 } };
const line = (id, a, b, z = 100, extra = {}) => ({ id, name: id, closed: false, use: 'off', pts: [{ x: a[0], y: a[1], z }, { x: b[0], y: b[1], z }], ...extra });

console.log('\nNo end condition');
{
  const p = new Project(); p.state.units = 'ft';
  const own = { id: 'tp1', name: 'own', kind: 'pavement', params: [], points: [{ code: 'EOP', from: '0', kind: 'slope', dx: 8, slope: -0.02, top: true }, { code: 'DL', from: 'EOP', kind: 'daylight', cut: 2, fill: 3, top: true }], components: [] };
  const ditch = { ...exampleTemplates('ft').find((x) => x.id === 'ex-ditch'), id: 'tp2' };
  p.change('a', (s) => { s.features = [line('f1', [0, 0], [100, 0])]; s.templates = [own, ditch]; s.seq = 10; });
  const widest = (tpl, noEnd) => { const r = p.featureTemplateRig(cleanFeatureTemplate({ id: 'ft1', name: 'F', line: 'f1', tpl, side: 'L', noEnd })); const o = corridorPatch(flat, r.al, r.prof, r.asm, { units: 'ft' }); const q = o.info.sections[2]; return Math.max(...q.det.L.map((d) => Math.hypot(d.x - q.det.L[0].x, d.y - q.det.L[0].y))); };
  ok(widest('tp1', false) > 15 && near(widest('tp1', true), 8.01, 1e-3), 'a template with its own side slope stops at its last pavement point', [widest('tp1', false), widest('tp1', true)]);
  ok(near(widest('tp2', true), 12.01, 1e-3), 'a ditch keeps its ditch and drops only the slope to the ground', widest('tp2', true));
}

console.log('\nBoundary from outside elements');
{
  const p = new Project(); p.state.units = 'ft';
  const set = (L) => p.change('l', (s) => { s.features = L; });
  set([line('f1', [-5, 0], [105, 0]), line('f2', [100, 0], [100, 100]), line('f3', [100, 100], [0, 100]), line('f4', [0, 100], [0, 0]), line('f5', [50, 0], [50, 100])]);
  let r = outsideBoundary(p, ['f1', 'f2', 'f3', 'f4', 'f5']);
  const xs = r.loop?.map((q) => q.x) || [];
  ok(r.status === 'ok' && near(Math.min(...xs), 0, 0.01) && near(Math.max(...xs), 100, 0.01) && r.sticking.includes('f1') && !r.out.length, 'the outside of the figure; the overshoot is named, the inner line is ignored', r);
  set([line('f1', [0, 0], [100, 0]), line('f2', [100, 0], [100, 100]), line('f3', [100, 100], [0, 100]), line('f4', [0, 100], [0, 2])]);
  r = outsideBoundary(p, ['f1', 'f2', 'f3', 'f4']);
  ok(r.status === 'gaps' && r.gaps.length === 1 && near(r.gaps[0].d, 2, 0.01), 'a 2 ft gap is reported with its size', r.gaps);
  set([line('f1', [0, 0], [100, 0]), line('f2', [100, 0], [100, 100]), line('f3', [100, 100], [0, 100]), line('f4', [0, 100], [0, 20])]);
  r = outsideBoundary(p, ['f1', 'f2', 'f3', 'f4']);
  ok(r.status === 'open' && !r.loop && near(r.loose[0]?.d, 20, 0.01), 'a 20 ft gap: nothing made, the place is given', r);
  set([line('f1', [0, 0], [100, 0]), line('f2', [100, 0], [100, 100]), line('f3', [100, 100], [0, 100]), line('f4', [0, 100], [0, 20]), line('f5', [20, 20], [40, 20]), line('f6', [40, 20], [40, 40]), line('f7', [40, 40], [20, 20])]);
  r = outsideBoundary(p, ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7']);
  ok(r.status === 'open' && r.out.length === 4, 'an inner closed shape is not passed off as the outline', r);
}

console.log('\nQuick feature template');
{
  const p = new Project(); p.state.units = 'ft';
  const lanes = { ...exampleTemplates('ft').find((x) => x.id === 'ex-lanes'), id: 'tp1' };
  p.change('a', (s) => { s.features = [line('f1', [0, 0], [200, 0]), line('f2', [20, -15], [80, -15], 101), line('f3', [80, -15], [160, -30], 102), line('f4', [30, 10], [90, 14], 99)]; s.templates = [lanes]; s.seq = 10; });
  let r = quickTemplate(p, 'f1', ['f2', 'f4'], 'tp1');
  ok(r.ft && r.ft.side === 'both' && r.ft.ctl.length === 2 && near(r.ft.ctl[0].from, 20, 1e-6) && near(r.ft.ctl[0].to, 80, 1e-6) && near(r.ft.from, 20, 1e-6) && near(r.ft.to, 90, 1e-6), 'one control each side: each over its own extent', r.ft || r);
  r = quickTemplate(p, 'f1', ['f2', 'f3'], 'tp1');
  ok(r.ft?.ctl.length === 2 && near(r.ft.ctl[0].to, 80, 0.01) && near(r.ft.ctl[1].from, 80, 0.01) && near(r.ft.to, 160, 1e-6), 'two on one side, one after the other', r.ft || r);
  const rig = p.featureTemplateRig(cleanFeatureTemplate({ ...r.ft, id: 'ft1' })), out = corridorPatch(flat, rig.al, rig.prof, rig.asm, { units: 'ft' });
  const at = (s) => out.info.sections.find((q) => near(q.sta, s, 1e-3)), eop = (s) => { const q = at(s); const d = q?.det[r.ft.side].find((x) => x.code === 'EOP'); return d ? [Math.hypot(d.x - q.det[r.ft.side][0].x, d.y - q.det[r.ft.side][0].y), d.z] : null; };
  ok([20, 80, 160].every((s) => at(s)), 'a section at every control limit', out.info.sections.map((q) => q.sta));
  ok(near(eop(20)?.[0], 15, 1e-3) && near(eop(20)[1], 101, 1e-3) && near(eop(160)?.[0], 30, 1e-3) && near(eop(160)[1], 102, 1e-3), 'the outer point is on the element, in plan and height', [eop(20), eop(160)]);
  ok(quickTemplate(p, 'f1', ['f1'], 'tp1').problem === 'control' && quickTemplate(p, 'a9', ['f2'], 'tp1').problem === 'rig', 'no control / no source is said');
}

console.log('\nElement styles: Curve returns');
{
  const s = ES.stylesOf({});
  const n = ES.namesOf(s, 'Curve returns');
  ok(['Default', 'Curve Return Blue', 'Curve Return Violet', 'Pavement crown', 'Pavement edge', 'Pavement seam'].every((x) => n.includes(x)), 'the type and its styles', n);
  ok(ES.findStyle(s, 'Curve returns', 'Curve Return Blue').design.plan.layer === 'C-ALGN-CVRT-BLUE' && ES.findStyle(s, 'Curve returns', 'Pavement crown').design.plan.layer === 'C-PVMT-CRWN', 'layers');
  ok(ES.findStyle(s, 'Curve returns', 'Offset Alignment Red').name === 'Offset Alignment Red', 'a return styled before keeps its offset alignment style');
  const changed = {}; ES.setStyle(changed, { type: 'Offset alignment', name: 'Default', design: { plan: { color: '#123456' } } });
  ok(ES.findStyle(ES.stylesOf(changed), 'Curve returns', 'Default').design.plan.color === '#123456', 'a drawing that changed the offset alignment default keeps that look on its returns');
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-vplayer-ovr.mjs (MW.198): layer overrides per viewport: the helpers (dev/vplayer-ovr.js), VPLAYER's options, a renamed
 * layer, and a DWG save and read round trip.
 *   node tools/cadcraft-test/test-vplayer-ovr.mjs      Node only, a few seconds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'manifest.json'), 'utf8'));
registerHooks({ resolve(spec, ctx, next) { const m = spec === 'proj4' && manifest.imports?.[spec]; return m ? { url: pathToFileURL(path.join(ROOT, 'public_html', m)).href, shortCircuit: true } : next(spec, ctx); } });
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) pass++; else { fail++; console.log('FAIL', name, extra ?? ''); } };
const J = JSON.stringify;

const { Doc } = await load('doc.js'), V = await load('vplayer-ovr.js'), W = await load('walk.js');
const C = await load('commands.js');

// ---- the helpers
const vp = Object.freeze({ id: 1, type: 'viewport', frz: ['A'] });
let a = V.setOverride(vp, 'FURN', 'color', 8);
ok(a !== vp && !vp.lov && J(a.lov) === '{"FURN":{"color":8}}' && a.frz === vp.frz, 'set: a new viewport, the old one untouched', J(a));
a = V.setOverride(V.setOverride(V.setOverride(a, 'furn', 'lt', 'DASHED'), 'FURN', 'lw', 0.13), 'FURN', 'tr', 50);
ok(J(a.lov) === '{"FURN":{"color":8,"lt":"DASHED","lw":0.13,"tr":50}}', 'four values on one record, the layer name found whatever its case', J(a.lov));
ok(V.countOverrides(a) === 4 && V.countOverrides(a, ['furn']) === 4 && V.countOverrides(a, ['x']) === 0, 'counted');
ok(J(V.overridesOf(V.setOverride(a, 'B-2', 'lw', 0.5)).map((r) => r.layer)) === '["B-2","FURN"]', 'rows sorted by layer name');
ok(J(V.setOverride(a, 'FURN', 'tr', null).lov.FURN) === '{"color":8,"lt":"DASHED","lw":0.13}', 'null takes one value off');
ok(!('lov' in V.setOverride(V.setOverride(vp, 'F', 'color', 1), 'F', 'color', null)), 'an empty record goes, and an empty lov with it');
ok(V.setOverride(vp, 'F', 'bogus', 1) === vp, 'an unknown key does nothing');
ok(J(V.clearOverrides(V.setOverride(a, 'B', 'color', 1), ['furn']).lov) === '{"B":{"color":1}}' && !('lov' in V.clearOverrides(a, null)) && V.overrideOf(a, 'Furn').color === 8, 'clear some, clear all');

const doc0 = new Doc();
const parse = (k, s) => { const v = V.parseOverride(doc0, k, s, { 8: 'Gray' }); return v ? v.value : 'bad'; };
ok(parse('color', 'gray') === 8 && parse('color', '#808080') === '#808080' && parse('color', '128,128,128') === '#808080' && parse('color', 'bylayer') === 'bad' && parse('color', '300') === 'bad', 'colors', [parse('color', 'gray'), parse('color', '128,128,128')]);
ok(parse('lt', 'dashed') === 'DASHED' && parse('lt', 'continuous') === 'Continuous' && parse('lt', 'nosuch') === 'bad' && parse('lt', 'ByLayer') === 'bad', 'linetypes that are loaded only');
ok(parse('lw', '0.13') === 0.13 && parse('lw', '0,13') === 0.13 && parse('lw', '0.5 mm') === 0.5 && parse('lw', '3') === 'bad' && parse('lw', 'x') === 'bad', 'lineweights snap to the standard ones');
ok(parse('tr', '50') === 50 && parse('tr', '90%') === 90 && parse('tr', '0') === null && parse('tr', '91') === 'bad' && parse('tr', '-1') === 'bad', 'transparency 0 to 90, 0 = off');

// the same frozenSet(vp).ovr as the DWG reader's form
const reader = { FURN: { color: 8, lt: 'DASHED', lw: 0.13, tr: 50 } };
ok(J([...W.frozenSet(a).ovr]) === J([...W.frozenSet({ frz: ['A'], lov: reader }).ovr]) && W.frozenKey(W.frozenSet(a)) !== W.frozenKey(W.frozenSet(vp)), 'frozenSet(vp).ovr as from a DWG; the cache key differs');

// ---- a drawing: FURN red continuous, two viewports on a sheet
function drawing() {
  const d = new Doc();
  d.setLayer('FURN', { color: 1, linetype: 'Continuous', lineweight: 0.5 });
  d.setLayer('A-WALL', { color: 3 });
  d.setLayer('DASHY', { color: 4, linetype: 'DASHED' });
  d.change('t', () => { d.add({ type: 'line', layer: 'FURN', x1: 0, y1: 0, x2: 100, y2: 0 }); d.add({ type: 'line', layer: 'FURN', color: 5, x1: 0, y1: 10, x2: 100, y2: 10 }); });
  d.change('t', () => d.setLayouts([{ name: 'S1', paper: { x0: 0, y0: 0, w: 297, h: 210 }, entities: new Map() }]));
  d.setSpace('S1');
  d.change('t', () => { for (const x of [20, 160]) d.add({ type: 'viewport', layer: '0', x, y: 40, w: 100, h: 80, cx: 50, cy: 5, s: 0.8 }); });
  return d;
}
const vps = (d) => [...d.layouts[0].entities.values()].filter((e) => e.type === 'viewport').sort((p, q) => p.x - q.x);

/** Run VPLAYER with typed answers; → the history lines. */
async function vplayer(d, answers, selected = []) {
  const lines = [];
  const host = { selection: new Set(selected), print: (s) => lines.push(s), prompt() {}, preview() {}, setSelection(s) { this.selection = s; }, viewportEntered: () => null };
  const eng = new C.Engine(d, host);
  const done = eng.run('VPLAYER');
  for (const s of answers) { await new Promise((r) => setTimeout(r, 0)); eng.text(s); }
  await new Promise((r) => setTimeout(r, 0));
  if (eng.busy) eng.escape();
  await done;
  return lines;
}
{
  const d = drawing(), [v1, v2] = vps(d);
  const before = d.mark();
  await vplayer(d, ['C', '8', 'FURN,A-*', 'A', '']);
  ok(vps(d).every((v) => J(v.lov) === '{"FURN":{"color":8},"A-WALL":{"color":8}}'), 'VPLAYER C, wildcards, All: both viewports', J(vps(d).map((v) => v.lov)));
  ok(d.mark() === before + 1, 'one undo step');
  await vplayer(d, ['R', 'FURN', 'C', ''], [v1.id]);
  ok(J(vps(d)[0].lov) === '{"A-WALL":{"color":8}}' && vps(d)[1].lov.FURN.color === 8, 'VPLAYER R clears the current viewport only', J(vps(d).map((v) => v.lov)));
  d.undo();
  ok(vps(d)[0].lov.FURN.color === 8, 'undo brings it back');
  d.undo();
  ok(vps(d).every((v) => !v.lov), 'undo again: none');
  let out = await vplayer(d, ['L', 'nosuch', '', ''], [v1.id]);
  ok(out.some((s) => s.includes('LINETYPE') && s.includes('nosuch')) && vps(d).every((v) => !v.lov), 'a linetype that is not loaded is refused, naming LINETYPE', out.join(' | '));
  await vplayer(d, ['L', 'dashed', 'FURN', 'C', 'LW', '0.13', 'FURN', 'C', 'TR', '50', 'FURN', 'C', ''], [v2.id]);
  ok(J(vps(d)[1].lov) === '{"FURN":{"lt":"DASHED","lw":0.13,"tr":50}}' && !vps(d)[0].lov, 'Linetype, LWeight, TRansparency on the selected one', J(vps(d).map((v) => v.lov)));
  out = await vplayer(d, ['?', ''], [v2.id]);
  ok(out.some((s) => s.includes('FURN') && s.includes('DASHED') && s.includes('0.13') && s.includes('50')), '? lists them', out.join(' | '));
  await vplayer(d, ['TR', '0', 'FURN', 'C', ''], [v2.id]);
  ok(J(vps(d)[1].lov) === '{"FURN":{"lt":"DASHED","lw":0.13}}', 'transparency 0 takes it off', J(vps(d)[1].lov));
  out = await vplayer(d, ['F', 'FURN', 'C', 'R', 'FURN', 'C', ''], [v2.id]);
  ok(!vps(d)[1].lov && !vps(d)[1].frz && out.some((s) => /cleared: 2/.test(s)), 'Reset thaws, clears and says how many', J(vps(d)[1]) + out.join(' | '));
}
{
  const d = drawing(), [v1] = vps(d);
  d.change('t', () => d.update(v1.id, V.setOverride(v1, 'FURN', 'color', 8), d.layouts[0].entities));
  d.setLayer('FURN', { name: 'FURNITURE' });
  ok(J(vps(d)[0].lov) === '{"FURNITURE":{"color":8}}', 'a renamed layer keeps its override', J(vps(d)[0].lov));
}

// ---- DWG save and read
{
  const d = drawing();
  const [v1, v2] = vps(d);
  let n1 = v1, n2 = v2;
  for (const [k, v] of [['color', 8], ['lt', 'DASHED'], ['lw', 0.13], ['tr', 50]]) n1 = V.setOverride(n1, 'FURN', k, v);
  n1 = V.setOverride(n1, 'DASHY', 'lt', 'Continuous');
  n2 = V.setOverride(V.setOverride(V.setOverride(n2, 'FURN', 'lt', 'DASHED'), 'A-WALL', 'color', '#808080'), 'DASHY', 'lt', 'CENTER');
  d.change('t', () => { d.update(v1.id, n1, d.layouts[0].entities); d.update(v2.id, n2, d.layouts[0].entities); });
  const { saveDwg } = await load('dwg-save.js'), { importDwg } = await load('dwg-import.js'), { readDwg } = await load('dwg/read.js');
  const sorted = (o) => J(Object.keys(o || {}).sort().map((k) => [k.toUpperCase(), Object.keys(o[k]).sort().map((p) => [p, String(o[k][p]).toUpperCase()])]));
  for (const version of ['2018', '2000']) {
    const { bytes } = saveDwg(d, { version });
    const back = new Doc();
    back.load(importDwg(readDwg(bytes), { versionTag: new TextDecoder().decode(bytes.subarray(0, 6)) }));
    const got = vps(back);
    ok(got.length === 2 && sorted(got[0].lov) === sorted(n1.lov) && sorted(got[1].lov) === sorted(n2.lov), 'DWG ' + version + ': the overrides are back on the same viewports', J(got.map((v) => v.lov)));
  }
  const X = await load('dxf.js');
  const dxf = X.writeDxf(d);
  ok((dxf.report?.notes || []).some((s) => /in their own colors/.test(s)), 'DXF save says the overrides are left out', J(dxf.report?.notes));
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

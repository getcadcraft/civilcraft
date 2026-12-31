#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-civilcraft-sample-lines.mjs — GH civilcraft#16: the plan strokes the grey sample lines (C-ROAD-SCTN) in both themes, and
 * over a painted map picture first strokes a wider backing in the sheet color, so the grey stays readable over imagery.
 * PlanView.paint on a recording canvas; no browser (the pixels are tools/civilcraft-test/browser-sample-lines.mjs).
 *   node bin/test-civilcraft-sample-lines.mjs [--build dev]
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
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };

// the two themes' values (assets/styles/css/tokens.css)
const THEMES = { paper: { '--sheet': '#F3F6F8', '--ink': '#17202B', '--ink-2': '#34404E' }, model: { '--sheet': '#1B222C', '--ink': '#E8EDF2', '--ink-2': '#C3CDD8' } };
let theme = THEMES.paper;
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => theme[n] || '' });
globalThis.window = { devicePixelRatio: 1 };
globalThis.ResizeObserver = class { observe() {} };
globalThis.requestAnimationFrame = () => 1;
globalThis.Path2D = class { constructor() { this.n = 0; } moveTo() {} lineTo() { this.n++; } arc() {} closePath() {} addPath(p) { this.n += p.n; } rect() {} };

const log = [];
const context = () => {
  const state = { strokeStyle: '', lineWidth: 1 }, stack = [];
  return new Proxy(state, {
    get(s, k) {
      if (k in s) return s[k];
      if (k === 'stroke') return (p) => { if (p) log.push({ path: p, color: s.strokeStyle, width: s.lineWidth }); };
      if (k === 'save') return () => stack.push({ ...s });
      if (k === 'restore') return () => Object.assign(s, stack.pop());
      if (k === 'measureText') return () => ({ width: 10 });
      return () => {};
    },
    set(s, k, v) { s[k] = v; return true; },
  });
};
const canvas = () => { const c = context(); return { width: 800, height: 600, style: {}, getContext: () => c, parentElement: { getBoundingClientRect: () => ({ width: 800, height: 600 }) } }; };

const { PlanView } = await import(pathToFileURL(path.join(APP, 'view.js')).href);
const { LAYERS } = await import(pathToFileURL(path.join(APP, 'scene.js')).href);
ok(LAYERS.find((l) => l.name === 'C-ROAD-SCTN')?.token === 'ink2', 'sample lines are on a grey (ink2) layer');

const line = (layer, x) => ({ layer, kind: 'poly', pts: [{ x, y: -30 }, { x, y: 30 }] });
const items = [line('C-TOPO-BRKL', 5), line('C-ROAD-SCTN', 0), line('C-ROAD-SCTN', 10)];
let map = false;
const view = new PlanView(canvas(), canvas(), { scene: () => ({ layers: LAYERS, items }), underlay: (ctx, v) => { if (map) v.mapPainted = true; } });
view.zoom = 4;

for (const [name, t] of Object.entries(THEMES)) {
  theme = t; view.theme();
  for (const imagery of [false, true, false]) {
    map = imagery; log.length = 0; view.dirtyBase = true; view.paint();
    const path2d = view.paths.byLayer.get('C-ROAD-SCTN')[0].path;
    const strokes = log.filter((s) => s.path === path2d), tag = `${name}${imagery ? ' over a map' : ''}`;
    ok(path2d.n === 2, `${tag}: both sample lines are in the layer's path`);
    const top = strokes.at(-1);
    ok(top?.color === t['--ink-2'] && Math.abs(top.width * view.zoom - 1) < 1e-9, `${tag}: drawn grey, 1 px`);
    if (!imagery) { ok(strokes.length === 1, `${tag}: no backing without a map picture`); continue; }
    const back = strokes[0];
    ok(strokes.length === 2 && back.color === t['--sheet'] && Math.abs(back.width * view.zoom - 3) < 1e-9, `${tag}: a 3 px sheet-color backing under the grey`);
    ok(log.indexOf(back) < log.findIndex((s) => s.path === view.paths.byLayer.get('C-TOPO-BRKL')[0].path), `${tag}: the backing is painted before other linework, so it cuts no breakline`);
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

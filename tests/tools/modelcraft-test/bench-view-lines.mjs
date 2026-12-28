#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: heavy
// time-limit: 1700
// gpu-with: public_html/assets/apps/modelcraft/dev docs/results/0.16
/**
 * bench-view-lines.mjs (0.16 MW.1815): how long the view as a line drawing takes (io/view-svg.js), step by step, on three models built
 * from code (view-lines-models.mjs: about 10,000, 100,000 and 500,000 faces), an isometric and a front view of each, hidden edges off
 * and dashed, three times; the median is printed. Heavy for the two large models: run it on the workstation.
 *
 *   tools/gpu-remote/run.sh --session mw1815 --wsl -- tools/modelcraft-test/bench-view-lines.mjs [--limits]
 *   node tools/modelcraft-test/bench-view-lines.mjs --sizes=small          (the small model only, also on the web server)
 *   --sizes=small,medium,large   --reps=3   --results=file.md (default docs/results/0.16/view-lines.md when all three are run)
 *   --limits[=file]   compare with the limits (docs/results/0.16/budget-baseline-lab.json, key viewLines); exit 1 when one is over
 *   --save-limits     write the limits from this run (median + 50 %); --json=file the numbers as data
 *   --from=file.json  take the numbers of an earlier run (--json) instead of measuring, for --save-limits, --results and --limits
 *   --save-models=dir write the models as .modelcraft files (for the browser check)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SIZES, benchModel, benchViews } from './view-lines-models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MC = path.join(ROOT, 'public_html/assets/apps/modelcraft/dev');
const imp = (f) => import(pathToFileURL(path.join(MC, f)).href);
const flag = (n) => { const a = process.argv.find((x) => x === '--' + n || x.startsWith('--' + n + '=')); return a === undefined ? null : (a.includes('=') ? a.slice(a.indexOf('=') + 1) : true); };
(await imp('i18n.js')).init({ locale: 'en', strings: JSON.parse(fs.readFileSync(path.join(MC, 'lang/en.json'), 'utf8')) });
const M = await imp('model.js'), P = await imp('mesh/primitives.js'), { viewSvg } = await (flag('maker') ? import(pathToFileURL(path.resolve(flag('maker'))).href) : imp('io/view-svg.js'));

const sizes = String(flag('sizes') || 'small,medium,large').split(',');
const reps = Number(flag('reps') || 3);
const STEPS = ['collect', 'merge', 'order', 'edges', 'write'];
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const from = flag('from') ? JSON.parse(fs.readFileSync(flag('from'), 'utf8')) : null;
const rows = from ? from.rows : [];
for (const size of from ? [] : sizes) {
  const model = benchModel(M, P, SIZES[size]);
  if (flag('save-models')) { fs.mkdirSync(flag('save-models'), { recursive: true }); fs.writeFileSync(path.join(flag('save-models'), `view-lines-${size}.modelcraft`), JSON.stringify(model.toJSON())); }
  const views = benchViews(model);
  for (const [view, cam] of Object.entries(views)) for (const hidden of ['none', 'dashed']) {
    const runs = [];
    for (let i = 0; i < reps; i++) {
      let last = performance.now(), gap = 0, stage = 'collect', gapAt = '';   // the longest the maker goes without looking for Stop
      const look = () => { const now = performance.now(); if (now - last > gap) { gap = now - last; gapAt = stage; } last = now; return false; };
      const r = await viewSvg(model, cam, { scale: 100, hidden, cancel: look, onProgress: (f, step) => { stage = step || stage; } });
      look();
      const lines = Object.values(r.drawing.lines).reduce((n, g) => n + g.reduce((k, o) => k + o.segs.length, 0), 0);
      runs.push({ gap, gapAt, ms: r.info.ms, steps: r.info.steps, faces: r.info.faces, lines, bytes: r.svg.length });
    }
    const row = { key: `${size} ${view} ${hidden}`, size, view, hidden, faces: runs[0].faces, lines: runs[0].lines, bytes: runs[0].bytes, ms: median(runs.map((r) => r.ms)), gap: Math.max(...runs.map((r) => r.gap)) };
    row.gapAt = runs.find((r) => r.gap === row.gap).gapAt;
    for (const s of STEPS) row[s] = median(runs.map((r) => r.steps[s]));
    rows.push(row);
    console.log(`${row.key.padEnd(22)} total ${row.ms.toFixed(0).padStart(7)} ms  ` + STEPS.map((s) => `${s} ${row[s].toFixed(0)}`).join('  ') + `  | faces ${row.faces}, lines ${row.lines}, longest wait for Stop ${row.gap.toFixed(0)} ms (${row.gapAt})`);
  }
}
const machine = from ? from.machine : `${os.cpus()[0]?.model || os.arch()}, ${os.cpus().length} threads, Node ${process.version}, ${process.env.CC_GPU_HOST || os.hostname()}`;
console.log(machine);
const when = from ? from.when : new Date().toISOString();
if (flag('json')) fs.writeFileSync(flag('json'), JSON.stringify({ when, machine, reps, rows }, null, 1) + '\n');

const f0 = (v) => String(Math.round(v));
const table = ['| Model | View | Hidden edges | Faces in | Lines out | ' + STEPS.map((s) => s + ' ms').join(' | ') + ' | total ms | longest wait for Stop ms |',
  '|---|---|---|---:|---:|' + STEPS.map(() => '---:|').join('') + '---:|---:|',
  ...rows.map((r) => `| ${r.size} | ${r.view} | ${r.hidden === 'none' ? 'off' : 'dashed'} | ${r.faces} | ${r.lines} | ` + STEPS.map((s) => f0(r[s])).join(' | ') + ` | ${f0(r.ms)} | ${f0(r.gap)} |`)].join('\n');
const out = flag('results') || ((from || sizes.length === 3) && !flag('limits') ? path.join(ROOT, 'docs/results/0.16/view-lines.md') : null);
if (out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const old = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  const notes = old.includes('<!-- notes -->') ? old.slice(old.indexOf('<!-- notes -->')) : '<!-- notes -->\n';
  fs.writeFileSync(out, `# Time to make a view as a line drawing\n\nMade by \`tools/modelcraft-test/bench-view-lines.mjs\`, ${when.slice(0, 16).replace('T', ' ')} UTC. ${machine}. Median of ${reps} runs, Node, parallel views at 1:100.\n\n${table}\n\n${notes}`);
}

const limitsFile = typeof flag('limits') === 'string' ? flag('limits') : path.join(ROOT, 'docs/results/0.16/budget-baseline-lab.json');
if (flag('save-limits')) {
  const data = JSON.parse(fs.readFileSync(limitsFile, 'utf8'));
  data.viewLines = { when, machine, rule: 'limit = measured median + 50 %', limits: Object.fromEntries(rows.map((r) => [r.key, Math.ceil(r.ms * 1.5)])), measured: Object.fromEntries(rows.map((r) => [r.key, Math.round(r.ms)])) };
  fs.writeFileSync(limitsFile, JSON.stringify(data, null, 1) + '\n');
}
if (flag('limits')) {
  const lim = JSON.parse(fs.readFileSync(limitsFile, 'utf8')).viewLines?.limits || {};
  let passed = 0, failed = 0;
  for (const r of rows) {
    if (typeof lim[r.key] === 'number' && r.ms <= lim[r.key]) passed++;
    else { failed++; console.log(`BUDGET view lines ${r.key}: ${f0(r.ms)} ms over the limit ${lim[r.key] ?? 'missing'}`); }
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

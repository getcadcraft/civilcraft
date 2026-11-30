/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fixed-panel.js — the "Fixed-point code" and "Run on a target" sections of the Block diagram panel (0.12 EC.14.2). Called by panel.js with `X`,
 * the panel's helpers. Text is set as text; every word is a `blockdiagram.*` key.
 * Fixed point: formats from ranges, a run against double precision, integer C with its code-rule checks. Target: software in the loop through
 * CadCraft Studio (the person's own compiler and make) and a microcontroller skeleton. Real-time targets and hardware in the loop are not built (no devices).
 */
import { blocks as B, cgen as G, fixedpoint as FX, codecheck as K, target as T, statechart as S } from '../sys/index.js';
import * as run from '../firmware/run.js';
import { zipStored } from '../chip/run/zip.js';

/** `u = -1..1` lines (a name is an inport name or a block id) → { ranges, errors: [{ line, text }] } */
export function parseBlockRanges(text) {
  const ranges = {}, errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const l = raw.replace(/#.*$/, '').trim(); if (!l) return;
    const m = /^([A-Za-z_][\w.-]*)\s*=\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*(?:\.\.|,|to)\s*(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.exec(l);
    if (!m || Number(m[2]) > Number(m[3])) { errors.push({ line: i + 1, text: l }); return; }
    ranges[m[1]] = [Number(m[2]), Number(m[3])];
  });
  return { ranges, errors };
}
/** A repeatable test signal inside a range: 'random' (a fixed seed), 'step', 'sine', 'extremes' (full scale both ways). */
export function testSignal(kind, [lo, hi], n, seed = 7) {
  const mid = (lo + hi) / 2, amp = (hi - lo) / 2; let s = seed; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  return Array.from({ length: n }, (_, k) => (kind === 'step' ? (k < 10 ? lo : hi) : kind === 'sine' ? mid + amp * Math.sin(k * 0.21) : kind === 'extremes' ? (Math.floor(k / 7) % 2 ? hi : lo) : lo + (hi - lo) * rnd()));
}

export function fixedSection(X) {
  const { el, t, btn, field, input, select, table, say, host, put, get } = X;
  const note = (text, cls = '', tag = '') => { const n = X.note(text, cls); if (tag) n.setAttribute('data-bd-fixed', tag); return n; };
  const defaults = () => { const d = X.diagram(); return d.blocks.filter((b) => b.type === 'inport').map((b) => b.params.name + ' = -1..1').join('\n'); };
  const st = { word: '16', rounding: 'nearest', ranges: null, signal: 'random', steps: 200, formats: null, cmp: null, gen: null, findings: null, ...get('fixed', {}) };
  if (st.ranges === null) st.ranges = defaults();
  const saveSt = () => put('fixed', { word: st.word, rounding: st.rounding, ranges: st.ranges, signal: st.signal, steps: st.steps });
  const problemLine = (p) => { const k = 'blockdiagram.fixed.problem.' + p.code.replace('fixed.', ''); const s = t(k, p.vars || {}); return s === k ? p.text : s; };
  function inputsFor(fmt, n) {
    const ins = {}; const d = X.diagram();
    for (const b of d.blocks) if (b.type === 'inport') { const r = fmt.ranges[b.params.name] || [-1, 1]; ins[b.params.name] = testSignal(st.signal, r, n); }
    return ins;
  }
  const parse = () => { const p = parseBlockRanges(st.ranges); return p; };
  function formats() {
    const p = parse(); if (p.errors.length) { say(t('blockdiagram.fixed.rangebad', { lines: p.errors.map((e) => e.line).join(', ') }), true); return null; }
    const f = FX.autoFormats(X.diagram(), { word: Number(st.word), ranges: p.ranges }); st.formats = { ...f, ranges: p.ranges }; st.cmp = null; st.gen = null; st.findings = null;
    X.open('fixed'); X.redraw(); say(f.ok ? t('blockdiagram.fixed.formatsok') : t('blockdiagram.run.failed'), !f.ok); return f;
  }
  function compare() {
    if (!st.formats || !st.formats.ok) { say(t('blockdiagram.fixed.needformats'), true); return null; }
    const n = Math.max(10, Math.min(2000, Number(st.steps) || 200)); const ins = inputsFor(st.formats, n);
    st.cmp = FX.compareToFloat(X.diagram(), st.formats, { steps: n, inputs: ins, rounding: st.rounding }); X.redraw(); say(st.cmp.ok ? t('blockdiagram.fixed.compared') : t('blockdiagram.run.failed'), !st.cmp.ok); return st.cmp;
  }
  function makeCode() {
    if (!st.formats || !st.formats.ok) { say(t('blockdiagram.fixed.needformats'), true); return null; }
    st.gen = FX.generateFixedC(X.diagram(), st.formats, { rounding: st.rounding }); st.findings = st.gen.ok ? K.checkCode(st.gen.files).findings : null; X.open('fixed'); X.redraw(); say(st.gen.ok ? t('blockdiagram.fixed.coded', { file: st.gen.name + '.c' }) : t('blockdiagram.run.failed'), !st.gen.ok); return st.gen;
  }
  function checkProgram() {
    if (!st.gen || !st.gen.ok) return null; const n = 200, ins = inputsFor(st.formats, n);
    const sim = FX.simulateFixed(X.diagram(), st.formats, { steps: n, inputs: ins, rounding: st.rounding }); if (!sim.ok) return null;
    const inputInts = {}; for (const x of st.gen.inports) inputInts[x.name] = ins[x.name].map((v) => Number(FX.toFixed(v, x.F, x.W, st.rounding)));
    const expectedInts = {}; for (const [k, o] of Object.entries(sim.out)) expectedInts[k] = o.ints.map(Number);
    return FX.harnessFixed(st.gen, st.formats, { steps: n, inputInts, expectedInts });
  }
  function render() {
    const kids = [note(t('blockdiagram.fixed.intro')), note(t('blockdiagram.fixed.limits'), 'bd-warn')];
    const rt = el('textarea', { className: 'form-control', rows: 3, 'data-bd-fixed': 'ranges', spellcheck: 'false' }); rt.value = st.ranges; rt.onchange = () => { st.ranges = rt.value; saveSt(); };
    const w = select({ 'data-bd-fixed': 'word' }, [['8', '8'], ['16', '16'], ['32', '32']]); w.value = st.word; w.onchange = () => { st.word = w.value; saveSt(); };
    const rd = select({ 'data-bd-fixed': 'rounding' }, [['nearest', t('blockdiagram.fixed.round.nearest')], ['floor', t('blockdiagram.fixed.round.floor')]]); rd.value = st.rounding; rd.onchange = () => { st.rounding = rd.value; saveSt(); };
    const sg = select({ 'data-bd-fixed': 'signal' }, ['random', 'step', 'sine', 'extremes'].map((k) => [k, t('blockdiagram.fixed.signal.' + k)])); sg.value = st.signal; sg.onchange = () => { st.signal = sg.value; saveSt(); };
    const sn = input({ 'data-bd-fixed': 'steps', inputmode: 'numeric' }); sn.value = String(st.steps); sn.onchange = () => { st.steps = Number(sn.value) || 200; saveSt(); };
    kids.push(el('div', { className: 'bd-grid' }, field(t('blockdiagram.fixed.word'), w), field(t('blockdiagram.fixed.rounding'), rd), field(t('blockdiagram.fixed.ranges'), rt, true)), note(t('blockdiagram.fixed.ranges.help')),
      el('div', { className: 'bd-row' }, btn('blockdiagram.fixed.formats', () => formats(), { 'data-bd-act': 'fixed-formats', primary: true }, 'bi-rulers')));
    const f = st.formats;
    if (f) {
      if (!f.ok) kids.push(table(f.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), problemLine(p)] }))));
      else {
        kids.push(note(t('blockdiagram.fixed.formatsnote'), '', 'formats-note'), el('div', { style: 'overflow:auto;max-height:16rem', 'data-bd-fixed': 'formats' }, table(Object.entries(f.formats).map(([id, o]) => ({ cells: [id, o.lo.toPrecision(4) + ' … ' + o.hi.toPrecision(4), 'Q' + (o.W - 1 - o.F) + '.' + o.F + ' (' + o.W + ')', (2 ** -o.F).toExponential(2)] })), [t('blockdiagram.fixed.col.block'), t('blockdiagram.fixed.col.range'), t('blockdiagram.fixed.col.format'), t('blockdiagram.fixed.col.step')])));
        kids.push(el('div', { className: 'bd-grid' }, field(t('blockdiagram.fixed.signal'), sg), field(t('blockdiagram.fixed.steps'), sn)), el('div', { className: 'bd-row' }, btn('blockdiagram.fixed.compare', () => compare(), { 'data-bd-act': 'fixed-compare' }, 'bi-bar-chart'), btn('blockdiagram.fixed.code', () => makeCode(), { 'data-bd-act': 'fixed-code', primary: true }, 'bi-code-slash')));
      }
    }
    if (st.cmp) {
      if (!st.cmp.ok) kids.push(table(st.cmp.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), problemLine(p)] }))));
      else kids.push(note(t('blockdiagram.fixed.cmp', { max: st.cmp.maxError.toExponential(2) }), '', 'cmp'), table(Object.entries(st.cmp.byOutput).map(([k, v]) => ({ cells: [k, v.toExponential(2), st.cmp.ulp[k].toExponential(2), (v / st.cmp.ulp[k]).toFixed(2)] })), [t('blockdiagram.fixed.col.output'), t('blockdiagram.fixed.col.error'), t('blockdiagram.fixed.col.step'), t('blockdiagram.fixed.col.steps')]), note(t('blockdiagram.fixed.cmp.note')));
    }
    const g = st.gen;
    if (g) {
      if (!g.ok) kids.push(table(g.problems.map((p) => ({ cls: 'bd-err', cells: [t('blockdiagram.sev.error'), problemLine(p)] }))));
      else {
        kids.push(field(g.name + '.c', el('textarea', { className: 'form-control', rows: 10, readonly: true, 'data-bd-fixed': 'code-c' }, g.source), true),
          note(t('blockdiagram.fixed.nofloat'), '', 'nofloat'),
          st.findings ? note(st.findings.length ? t('blockdiagram.code.findings', { n: st.findings.length }) : t('blockdiagram.code.clean'), st.findings.length ? 'bd-warn' : '', 'code-check') : null,
          el('div', { className: 'bd-row' }, btn('blockdiagram.code.saveC', () => { host.download(g.name + '.c', g.source, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '.c' })); }, { 'data-bd-act': 'fixed-save-c' }, 'bi-download'), btn('blockdiagram.code.saveH', () => { host.download(g.name + '.h', g.header, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '.h' })); }, { 'data-bd-act': 'fixed-save-h' }, 'bi-download'),
            btn('blockdiagram.fixed.saveCheck', () => { const text = checkProgram(); if (!text) { say(t('blockdiagram.run.failed'), true); return; } host.download(g.name + '_check.c', text, 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: g.name + '_check.c' })); }, { 'data-bd-act': 'fixed-save-check' }, 'bi-download')));
      }
    }
    return kids.filter(Boolean);
  }
  return { render, api: { state: () => st, formats, compare, code: makeCode, checkProgram, setRanges(txt) { st.ranges = txt; saveSt(); X.redraw(); } } };
}

export function targetSection(X, chartApi, fixedApi) {
  const { el, t, btn, field, select, table, say, host, put, get } = X;
  const note = (text, cls = '', tag = '') => { const n = X.note(text, cls); if (tag) n.setAttribute('data-bd-target', tag); return n; };
  const st = { kind: 'diagram', last: null, busy: false, ...get('target', {}) }; st.last = null; st.busy = false;
  const studio = () => !!host.bridge;
  /** → { kind, gen, rows: 'inputs.csv' text, expected: number[][], tol } or { error: key } */
  function prepare() {
    const n = 120;
    if (st.kind === 'chart') {
      const gen = chartApi.code(); if (!gen || !gen.ok) return { error: 'blockdiagram.target.needchart' };
      const p = chartApi.parse(); if (p.errors.length || !p.steps.length) return { error: 'blockdiagram.target.needsteps' };
      const sim = S.simulate(chartApi.chart(), p.steps); if (!sim.ok) return { error: 'blockdiagram.target.needsteps' };
      return { kind: 'chart', gen, csv: T.silInputsCsv('chart', gen, p.steps), expected: sim.trace.map((x) => [gen.ids[x.leaf], ...gen.data.map((dn) => x.vars[dn])]), tol: 1e-12, count: sim.trace.length };
    }
    const d = X.diagram();
    if (st.kind === 'fixed') {
      const fs = fixedApi.state(); if (!fs.formats || !fs.formats.ok) return { error: 'blockdiagram.fixed.needformats' };
      const gen = FX.generateFixedC(d, fs.formats, { rounding: fs.rounding }); if (!gen.ok) return { error: 'blockdiagram.target.nocode' };
      const ins = {}; for (const b of d.blocks) if (b.type === 'inport') ins[b.params.name] = testSignal('random', fs.formats.ranges[b.params.name] || [-1, 1], n);
      const sim = FX.simulateFixed(d, fs.formats, { steps: n, inputs: ins, rounding: fs.rounding });
      const inInts = Array.from({ length: n }, (_, k) => Object.fromEntries(gen.inports.map((x) => [x.name, Number(FX.toFixed(ins[x.name][k], x.F, x.W, fs.rounding))])));
      return { kind: 'fixed', gen, csv: T.silInputsCsv('fixed', gen, inInts), expected: Array.from({ length: n }, (_, k) => gen.outputs.map((o) => Number(sim.out[o.name].ints[k]))), tol: 0, count: n };
    }
    const gen = G.generateC(d); if (!gen.ok) return { error: 'blockdiagram.target.nocode' };
    const ins = {}; for (const b of d.blocks) if (b.type === 'inport') ins[b.params.name] = testSignal('random', [-1, 1], n);
    const r = B.simulate(d, { tEnd: (n - 1) * gen.Ts, dt: gen.Ts, inputs: ins }); if (!r.ok) return { error: 'blockdiagram.target.nocode' };
    const rows = Array.from({ length: n }, (_, k) => Object.fromEntries(gen.inputs.map((nm) => [nm, ins[nm][k]])));
    return { kind: 'diagram', gen, csv: T.silInputsCsv('diagram', gen, rows), expected: Array.from({ length: n }, (_, k) => gen.outputs.map((o) => r.signals[o.block][k])), tol: 1e-9, count: n };
  }
  async function packageOf(pr) {
    const files = { ...T.silFiles(pr.kind, pr.gen), 'inputs.csv': pr.csv };
    const script = await host.script();
    return { files, pkg: run.makePackage({ files, steps: T.silSteps(), collect: ['out/'], script }) };
  }
  async function runStudio() {
    if (!studio()) { say(t('blockdiagram.target.needstudio'), true); return null; }
    if (st.busy) return null;
    const pr = prepare(); if (pr.error) { say(t(pr.error), true); return null; }
    st.busy = true; X.redraw(); say(t('blockdiagram.target.running'));
    try {
      const { pkg } = await packageOf(pr);
      const runner = run.studioRunner(host.bridge, { name: t('blockdiagram.name'), addon: 'blockdiagram' });
      const r = await runner.run(pkg, { onProgress: (p) => say(t('blockdiagram.target.progress', { pct: Math.round(p * 100) })) });
      const text = new TextDecoder().decode(r.files['out/sil.csv'] || new Uint8Array());
      const rows = T.parseSilOutput(text); const cmp = T.compareSil(rows, pr.expected, { tol: pr.tol });
      st.last = { ok: !!(r.record && r.record.ok) && cmp.ok, built: !!(r.record && r.record.ok), cmp, kind: pr.kind, count: pr.count, tol: pr.tol };
    } catch (e) { st.last = { ok: false, built: false, error: String((e && e.code) || (e && e.message) || e) }; }
    st.busy = false; X.open('target'); X.redraw(); say(st.last.ok ? t('blockdiagram.target.same') : t('blockdiagram.target.differs'), !st.last.ok); return st.last;
  }
  function render() {
    const on = studio();
    const ks = select({ 'data-bd-target': 'kind' }, [['diagram', t('blockdiagram.target.kind.diagram')], ['fixed', t('blockdiagram.target.kind.fixed')], ['chart', t('blockdiagram.target.kind.chart')]]); ks.value = st.kind; ks.onchange = () => { st.kind = ks.value; put('target', { kind: st.kind }); X.redraw(); };
    const kids = [note(t('blockdiagram.target.intro')), on ? note(t('blockdiagram.target.studio.on'), '', 'studio-on') : note(t('blockdiagram.target.studio.off'), 'bd-warn', 'studio-off'),
      field(t('blockdiagram.target.kind'), ks, true),
      el('div', { className: 'bd-row' }, btn('blockdiagram.target.run', () => runStudio(), { 'data-bd-act': 'target-run', primary: on, disabled: !on || st.busy }, 'bi-pc-display'),
        btn('blockdiagram.target.package', async () => { const pr = prepare(); if (pr.error) { say(t(pr.error), true); return; } const { files } = await packageOf(pr); host.download(pr.gen.name + '-sil.zip', zipStored(Object.fromEntries(Object.entries({ ...files, 'README.txt': t('blockdiagram.target.readme') }).map(([k, v]) => [pr.gen.name + '-sil/' + k, v]))), 'application/zip'); say(t('blockdiagram.code.savedFile', { file: pr.gen.name + '-sil.zip' })); }, { 'data-bd-act': 'target-package' }, 'bi-file-zip'),
        btn('blockdiagram.target.mcu', () => { const pr = prepare(); if (pr.error) { say(t(pr.error), true); return; } const sk = T.mcuSkeleton(pr.kind === 'chart' ? 'chart' : 'diagram', pr.gen.ok ? pr.gen : null); host.download('main_target.c', sk.files['main_target.c'], 'text/x-c'); say(t('blockdiagram.code.savedFile', { file: 'main_target.c' })); }, { 'data-bd-act': 'target-mcu' }, 'bi-cpu'))];
    if (st.last) {
      if (st.last.error) kids.push(note(t('blockdiagram.target.err', { why: st.last.error }), 'bd-err', 'result'));
      else kids.push(note(t(st.last.ok ? 'blockdiagram.target.result.same' : (st.last.built ? 'blockdiagram.target.result.differs' : 'blockdiagram.target.result.build'), { n: st.last.cmp ? st.last.cmp.count : 0, tol: st.last.tol === 0 ? t('blockdiagram.target.exact') : String(st.last.tol), step: st.last.cmp && st.last.cmp.worst ? st.last.cmp.worst.step : 0 }), st.last.ok ? '' : 'bd-warn', 'result'));
    }
    kids.push(note(t('blockdiagram.target.blocked'), 'bd-warn'), note(t('blockdiagram.target.mcu.note')));
    return kids;
  }
  return { render, api: { state: () => st, run: runStudio, prepare, packageOf, setKind(k) { st.kind = k; X.redraw(); } } };
}

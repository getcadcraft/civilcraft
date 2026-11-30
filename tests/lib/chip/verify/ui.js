/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the Verify tab of the Chip design add-on (0.12 EC.16.2): the formal checks (assertions proved or refuted with the shortest
 * trace, cover points, two modules compared), constrained-random runs with functional coverage, and a first high-level synthesis from C.
 * The host mounts it; nothing here reaches outside the element it is given.
 *   panels(ctx) → [{ id: 'chip-verify', title, mount(el, ctx) }]       ctx as in lib/chip/fmt/ui.js plus showWaves
 * The engine is in sat.js, aig.js, sv.js, elab.js, bmc.js, random.js, hls.js (DOM-free, tested by bin/test-chip-verify.mjs).
 * For page tests the mounted element carries `_verify` (the state and the actions the buttons call).
 */
import { elaborate } from './elab.js';
import { runFormal, traceToVcd, equivalent } from './bmc.js';
import { runRandom } from './random.js';
import { parseC, synthesize, runC } from './hls.js';

let EN = null;
async function loadEn() { if (EN) return EN; try { EN = await (await fetch(new URL('./strings.en.json', import.meta.url))).json(); } catch { EN = {}; } return EN; }
const words = (ctx) => (k, vars) => { let s = ctx?.t ? ctx.t(k, vars) : undefined; if (!s || s === k) s = EN?.[k] ?? k; if (vars) s = s.replace(/\{(\w+)\}/g, (m, v) => (vars[v] !== undefined ? String(vars[v]) : m)); return s; };
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
const CSS = `
.cvf{display:flex;flex-direction:column;gap:.45rem;font:inherit}
.cvf .cvf-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cvf .cvf-in{background:#fff;color:#212529;max-width:100%}.cvf input.cvf-num{width:5rem}
.cvf details{border-top:1px solid var(--ws-line,rgba(127,127,127,.3));padding-top:.3rem}
.cvf summary{list-style:none;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:600;gap:.5rem}
.cvf summary::-webkit-details-marker{display:none}
.cvf summary .cvf-caret{transition:transform .12s}.cvf details[open]>summary .cvf-caret{transform:rotate(90deg)}
.cvf .cvf-muted{opacity:.75;font-size:.92em}.cvf .cvf-note{margin:0;font-size:.92em}
.cvf .cvf-bad{color:#b02a37}.cvf .cvf-good{color:#146c43}.cvf .cvf-badge{font-weight:600}
.cvf pre,.cvf textarea{white-space:pre-wrap;word-break:break-all;font-size:.82em;margin:0;max-height:14rem;overflow:auto;font-family:ui-monospace,Menlo,Consolas,monospace}
.cvf textarea{width:100%;min-height:6rem}
.cvf table{border-collapse:collapse;font-size:.9em;width:100%}.cvf td,.cvf th{padding:1px 4px;text-align:left;border-bottom:1px solid var(--ws-line,rgba(127,127,127,.25))}
.cvf label{display:inline-flex;align-items:center;gap:.25rem;margin:0}
.cvf .btn,.cvf .form-control,.cvf .form-select{font-size:.82rem;line-height:1.3;padding:.12rem .4rem;min-height:0;height:auto;width:auto}
.cvf .btn i{font-size:.9em}.cvf input[type=checkbox]{width:auto;height:auto}
`;
const SRC = /\.(sv|v)$/i, CF = /\.(c|h)$/i;
const STARTER_C = 'int mac(int a, int b, int c, int d) {\n  int p[2] = {a * b, c * d};\n  int s = 0;\n  for (int i = 0; i < 2; i++) s += p[i];\n  return s > 1000 ? 1000 : s;\n}\n';

async function mountVerify(el, ctx) {
  await loadEn();
  const t = words(ctx), d = document;
  if (!d.getElementById('cvf-css')) d.head.append(h('style', { id: 'cvf-css' }, CSS));
  el.replaceChildren();
  const root = h('div', { class: 'cvf', 'data-verify-root': '1' }); el.append(root);
  const st = { names: [], file: '', top: '', design: null, formal: null, rand: null, hls: null, tops: [], text: '' };
  const say = h('div', { class: 'cvf-muted', role: 'status', 'data-verify': 'status' });
  const tbtn = (icon, key, on, extra = {}) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: on, ...extra }, icon ? h('i', { class: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, t(key));
  const fold = (key, open, id, ...kids) => h('details', { open, 'data-verify-sec': id }, h('summary', {}, h('span', {}, t(key)), h('i', { class: 'bi bi-chevron-right cvf-caret', 'aria-hidden': 'true' })), ...kids);
  const guard = async (fn) => { try { return await fn(); } catch (e) { say.textContent = t('chip.verify.refused', { why: String(e.text || e.message || e) + (e.line ? ' (' + t('chip.verify.line', { n: e.line }) + ')' : '') }); return undefined; } };
  const inp = (cls, value, label, data) => h('input', { class: 'form-control form-control-sm cvf-in ' + cls, value: String(value), 'aria-label': label, 'data-verify': data, inputmode: 'decimal' });
  const field = (key, x) => h('label', {}, t(key), x);
  const sel = (data, label, on) => { const s = h('select', { class: 'form-select form-select-sm cvf-in', 'aria-label': label, 'data-verify': data, onchange: () => on(s.value) }); return s; };
  const fill = (s, names, value) => { s.replaceChildren(...names.map((n) => h('option', { value: n }, n))); if (names.includes(value)) s.value = value; else if (names.length) s.value = names[0]; return s.value; };

  // ---- files and the design
  const fileSel = sel('file', t('chip.verify.file'), (v) => { st.file = v; readTops(); }), topSel = sel('top', t('chip.verify.top'), (v) => { st.top = v; st.design = null; });
  async function refreshFiles() {
    st.names = (await ctx.files.list()).map((f) => (typeof f === 'string' ? f : f.name)).filter((n) => !/^out\//.test(n));
    st.file = fill(fileSel, st.names.filter((n) => SRC.test(n)), st.file); await readTops();
    fill(cSel, st.names.filter((n) => CF.test(n)), cSel.value); await readC();
  }
  async function readTops() {
    if (!st.file) { fill(topSel, [], ''); return; }
    st.text = (await ctx.files.read(st.file)) ?? ''; const names = [...st.text.matchAll(/^\s*module\s+(\w+)/gm)].map((m) => m[1]); st.tops = names; st.top = fill(topSel, names, st.top); st.design = null;
  }
  const lib = async () => { const parts = {}; for (const n of st.names.filter((x) => SRC.test(x))) parts[n] = (await ctx.files.read(n)) ?? ''; return parts; };
  async function design() {
    if (!st.file) throw new Error(t('chip.verify.nofile'));
    const files = await lib(), seen = new Set(), parts = [];
    for (const [n, v] of Object.entries(files).sort((a, b) => (a[0] === st.file ? -1 : b[0] === st.file ? 1 : 0))) {      // the chosen file first; a file that only repeats modules already read (a generated copy) is left out
      const names = [...v.matchAll(/^\s*module\s+(\w+)/gm)].map((m) => m[1]); if (n !== st.file && names.length && names.every((x) => seen.has(x))) continue;
      names.forEach((x) => seen.add(x)); parts.push(v);
    }
    const text = parts.join('\n');
    const dz = elaborate(text, st.top, { file: st.file });
    st.design = dz; ctx.problems?.set('verify-design', dz.problems.filter((p) => p.severity !== 'note').slice(0, 200).map((p) => ({ code: p.code, severity: p.severity, text: p.text, file: st.file, line: p.line || 0 })));
    return dz;
  }
  const readBtn = () => guard(async () => { const dz = await design(); sayDesign.textContent = t('chip.verify.design', { regs: dz.stats.regs, inputs: dz.stats.inputBits, props: dz.stats.props, nodes: dz.stats.nodes, clock: dz.clock || '-' }) + (dz.problems.length ? ' ' + t('chip.verify.problems', { n: dz.problems.length, first: dz.problems[0].text }) : ''); say.textContent = ''; return dz; });
  const sayDesign = h('p', { class: 'cvf-note', 'data-verify': 'design' });

  // ---- formal
  const depthIn = inp('cvf-num', 20, t('chip.verify.depth'), 'depth'), kIn = inp('cvf-num', 12, t('chip.verify.k'), 'k');
  const formalBox = h('div', { 'data-verify': 'formal' });
  const traces = new Map();
  const statusText = (r) => ({ proved: t('chip.verify.proved', { k: r.k }), bounded: t('chip.verify.bounded', { n: r.depth }), fail: t('chip.verify.fail', { n: r.frame }), hit: t('chip.verify.hit', { n: r.frame }), miss: t('chip.verify.miss', { n: r.depth }), unknown: t('chip.verify.unknown') }[r.status]);
  const formal = () => guard(async () => {
    const dz = await design(); const t0 = performance.now();
    const res = runFormal(dz, { depth: Number(depthIn.value) || 20, maxK: Number(kIn.value) || 12 }); st.formal = res; traces.clear();
    formalBox.replaceChildren(res.length ? h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, t('chip.verify.col.prop')), h('th', {}, t('chip.verify.col.kind')), h('th', {}, t('chip.verify.col.result')), h('th', {}, ''))), h('tbody', {}, ...res.map((r, i) => h('tr', { 'data-verify-prop': r.name }, h('td', {}, r.name), h('td', {}, t('chip.verify.kind.' + r.kind)), h('td', { class: /fail|miss/.test(r.status) ? 'cvf-bad' : /proved|hit/.test(r.status) ? 'cvf-good' : '', 'data-verify-result': r.status }, statusText(r)), h('td', {}, r.trace ? tbtn('bi-activity', 'chip.verify.wave', () => showTrace(dz, r), { 'data-verify': 'wave-' + i }) : null))))) : h('p', { class: 'cvf-note' }, t('chip.verify.noprops')));
    say.textContent = t('chip.verify.formal.done', { n: res.length, ms: Math.round(performance.now() - t0) });
    ctx.problems?.set('verify-formal', res.filter((r) => r.status === 'fail' || (r.kind === 'cover' && r.status === 'miss')).map((r) => ({ code: 'verify.' + r.status, severity: r.status === 'fail' ? 'error' : 'warning', text: r.name + ': ' + statusText(r), file: st.file, line: r.line || 0 })));
    return res;
  });
  async function showTrace(dz, r) {
    const vcd = traceToVcd(dz, r.trace, [...dz.signals.keys()].filter((n) => !/^hist/.test(n) && dz.signals.get(n).width <= 64).slice(0, 80)), name = 'out/' + st.top + '.' + r.name.replace(/[^\w.-]/g, '_') + '.vcd';
    await ctx.files.write(name, vcd); ctx.showWaves?.(vcd, name.replace(/\.vcd$/, '')); say.textContent = t('chip.verify.wave.done', { file: name });
  }
  // ---- compare two modules
  const topB = sel('top-b', t('chip.verify.top.b'), () => {});
  const eqOut = h('p', { class: 'cvf-note', 'data-verify': 'equiv' });
  const compare = () => guard(async () => {
    const files = await lib(), text = Object.values(files).join('\n'); const a = elaborate(text, st.top), b = elaborate(text, topB.value);
    const r = equivalent(a, b, { depth: Number(depthIn.value) > 12 ? 12 : Number(depthIn.value) || 6 });
    eqOut.className = 'cvf-note cvf-badge ' + (r.status === 'equal' ? 'cvf-good' : 'cvf-bad'); eqOut.textContent = r.status === 'equal' ? t('chip.verify.eq.equal', { a: st.top, b: topB.value, n: r.depth }) : r.status === 'different' ? t('chip.verify.eq.diff', { a: st.top, b: topB.value, n: r.frame, ins: Object.entries(r.trace.inputs[r.frame] || {}).filter(([k]) => k !== a.clock).map(([k, v]) => k + '=' + v).join(', ') }) : t('chip.verify.unknown'); return r;
  });
  // ---- random and coverage
  const cyclesIn = inp('cvf-num', 500, t('chip.verify.cycles'), 'cycles'), seedIn = inp('cvf-num', 1, t('chip.verify.seed'), 'seed'), consIn = h('textarea', { class: 'form-control cvf-in', 'aria-label': t('chip.verify.constraints'), 'data-verify': 'constraints', placeholder: t('chip.verify.constraints.ph') }), resetIn = h('input', { class: 'form-control form-control-sm cvf-in', value: '', 'aria-label': t('chip.verify.reset'), 'data-verify': 'reset', style: 'width:7rem' });
  const randBox = h('div', { 'data-verify': 'random' });
  const random = () => guard(async () => {
    const dz = await design(); const cons = consIn.value.split('\n').map((x) => x.trim()).filter(Boolean);
    const rs = resetIn.value.trim(); const reset = rs ? { signal: rs.replace(/^!/, ''), active: rs.startsWith('!') ? 0 : 1, cycles: 2 } : undefined;
    const outs = [...dz.outputs.keys()].filter((n) => dz.outputs.get(n).width <= 16).slice(0, 4);
    const r = runRandom(dz, { cycles: Number(cyclesIn.value) || 200, seed: Number(seedIn.value) || 1, constraints: cons, reset, points: outs.map((n) => ({ name: n, signal: n, width: dz.outputs.get(n).width, bins: { auto: Math.min(8, 2 ** Math.min(dz.outputs.get(n).width, 3)) } })), toggle: [...dz.outputs.keys()].filter((n) => dz.outputs.get(n).width <= 64) }); st.rand = r;
    if (r.error) { randBox.replaceChildren(h('p', { class: 'cvf-note cvf-bad' }, r.error)); return r; }
    randBox.replaceChildren(h('p', { class: 'cvf-note cvf-badge ' + (r.failures.length ? 'cvf-bad' : 'cvf-good'), 'data-verify': 'random-verdict' }, r.failures.length ? t('chip.verify.rand.fail', { n: r.failures.length, name: r.firstFailures[0].name, c: r.firstFailures[0].cycle }) : t('chip.verify.rand.pass', { n: r.cycles })),
      h('p', { class: 'cvf-note', 'data-verify': 'coverage' }, t('chip.verify.cov', { pct: r.coverage.percent.toFixed(1), samples: r.coverage.samples })),
      h('table', {}, h('tbody', {}, ...r.coverage.points.map((p) => h('tr', {}, h('td', {}, p.name), h('td', {}, t('chip.verify.cov.bins', { hit: p.hit, total: p.total })))), ...r.coverage.toggles.slice(0, 12).map((p) => h('tr', {}, h('td', {}, p.name + ' (' + t('chip.verify.toggle') + ')'), h('td', {}, p.percent.toFixed(0) + ' %'))), ...r.covers.map((c) => h('tr', {}, h('td', {}, c.name), h('td', {}, c.hits ? t('chip.verify.cover.hits', { n: c.hits, c: c.first }) : t('chip.verify.cover.none')))))),
      r.assumeViolations ? h('p', { class: 'cvf-muted' }, t('chip.verify.assume.viol', { n: r.assumeViolations })) : null);
    say.textContent = t('chip.verify.rand.done', { seed: r.seed });
    return r;
  });
  // ---- C to RTL
  const cSel = sel('cfile', t('chip.verify.cfile'), () => readC()), fnSel = sel('cfn', t('chip.verify.cfn'), () => {});
  const cText = h('textarea', { class: 'form-control cvf-in', 'aria-label': t('chip.verify.ctext'), 'data-verify': 'ctext' }); cText.value = STARTER_C;
  const modeSel = sel('hls-mode', t('chip.verify.hls.mode'), () => {}); fill(modeSel, ['seq', 'comb'], 'seq');
  const budgetIn = inp('cvf-num', 4, t('chip.verify.hls.budget'), 'hls-budget'), mulIn = inp('cvf-num', 1, t('chip.verify.hls.mul'), 'hls-mul'), divIn = inp('cvf-num', 1, t('chip.verify.hls.div'), 'hls-div');
  const hlsOut = h('div', { 'data-verify': 'hls' }), vOut = h('textarea', { readonly: true, class: 'form-control cvf-in', 'aria-label': t('chip.verify.hls.verilog'), 'data-verify': 'hls-verilog' });
  async function readC() { const n = cSel.value; if (n) { cText.value = (await ctx.files.read(n)) ?? ''; } fnNames(); }
  function fnNames() { try { const p = parseC(cText.value); fill(fnSel, [...p.functions.keys()], fnSel.value); } catch { fill(fnSel, [], ''); } }
  const synth = () => guard(async () => {
    const prog = parseC(cText.value); if (prog.problems.length) throw new Error(prog.problems[0].text + (prog.problems[0].line ? ' (' + t('chip.verify.line', { n: prog.problems[0].line }) + ')' : ''));
    const fn = fnSel.value || [...prog.functions.keys()].pop(); const res = synthesize(prog, fn, { mode: modeSel.value, budget: Number(budgetIn.value) || 4, limits: { mul: Number(mulIn.value) || 1, div: Number(divIn.value) || 1 } }); st.hls = res;
    const name = fn + '.v'; await ctx.files.write(name, res.verilog); vOut.value = res.verilog;
    // check the generated RTL against the C on a few inputs with our own simulator
    const dz = elaborate(res.verilog, res.module), sim = dz.sim(); let bad = 0; const n = 12;
    for (let k = 0; k < n; k++) {
      const args = res.inputs.map((p) => { let v = BigInt(Math.floor(Math.random() * 2 ** Math.min(p.w, 30))); return p.s ? BigInt.asIntN(p.w, v) : v; }); const want = BigInt.asUintN(res.output.w, runC(prog, fn, args));
      res.inputs.forEach((p, i) => sim.set(p.name, args[i]));
      if (res.mode === 'comb') { sim.eval(); if (sim.get('result') !== want) bad++; continue; }
      sim.set('rst', 0); sim.set('start', 1); sim.tick(); sim.set('start', 0); let got = null; for (let c = 0; c < 400; c++) { sim.eval(); if (sim.get('done') === 1n) { got = sim.get('result'); break; } sim.tick(); } if (got !== want) bad++; sim.tick(); sim.tick();
    }
    hlsOut.replaceChildren(h('p', { class: 'cvf-note cvf-badge ' + (bad ? 'cvf-bad' : 'cvf-good'), 'data-verify': 'hls-check' }, bad ? t('chip.verify.hls.bad', { bad, n }) : t('chip.verify.hls.good', { n })),
      h('pre', {}, res.report), res.mode === 'seq' ? h('table', {}, h('tbody', {}, ...res.schedule.map((s) => h('tr', {}, h('td', {}, t('chip.verify.hls.cycle', { n: s.cycle })), h('td', {}, s.ops.join(', ') || '-'))))) : null);
    say.textContent = t('chip.verify.hls.done', { file: name }); return res;
  });
  fill(modeSel, ['seq', 'comb'], 'seq'); modeSel.querySelectorAll('option').forEach((o) => { o.textContent = t('chip.verify.hls.mode.' + o.value); });

  root.append(
    h('p', { class: 'cvf-note', 'data-verify': 'honest' }, h('i', { class: 'bi bi-info-circle', 'aria-hidden': 'true' }), ' ', t('chip.verify.honest')),
    h('div', { class: 'cvf-row' }, field('chip.verify.file', fileSel), field('chip.verify.top', topSel), tbtn('bi-arrow-repeat', 'chip.verify.refresh', refreshFiles, { 'data-verify': 'refresh' }), tbtn('bi-file-earmark-code', 'chip.verify.read', readBtn, { 'data-verify': 'read' })), sayDesign, say,
    fold('chip.verify.formal', true, 'formal', h('p', { class: 'cvf-note cvf-muted' }, t('chip.verify.formal.about')), h('div', { class: 'cvf-row' }, field('chip.verify.depth', depthIn), field('chip.verify.k', kIn), tbtn('bi-shield-check', 'chip.verify.prove', formal, { 'data-verify': 'prove' })), formalBox,
      h('div', { class: 'cvf-row' }, field('chip.verify.top.b', topB), tbtn('bi-intersect', 'chip.verify.compare', compare, { 'data-verify': 'compare' })), eqOut),
    fold('chip.verify.random', false, 'random', h('p', { class: 'cvf-note cvf-muted' }, t('chip.verify.random.about')), h('div', { class: 'cvf-row' }, field('chip.verify.cycles', cyclesIn), field('chip.verify.seed', seedIn), field('chip.verify.reset', resetIn)), consIn, h('div', { class: 'cvf-row' }, tbtn('bi-dice-5', 'chip.verify.run', random, { 'data-verify': 'run' })), randBox),
    fold('chip.verify.hls', false, 'hls', h('p', { class: 'cvf-note cvf-muted' }, t('chip.verify.hls.about')), h('div', { class: 'cvf-row' }, field('chip.verify.cfile', cSel), field('chip.verify.cfn', fnSel)), cText,
      h('div', { class: 'cvf-row' }, field('chip.verify.hls.mode', modeSel), field('chip.verify.hls.budget', budgetIn), field('chip.verify.hls.mul', mulIn), field('chip.verify.hls.div', divIn), tbtn('bi-cpu', 'chip.verify.hls.run', synth, { 'data-verify': 'synth' })), hlsOut, vOut));
  cText.addEventListener('change', fnNames);
  await refreshFiles(); fnNames(); fill(topB, st.tops, st.tops[1] || st.tops[0] || '');
  topSel.addEventListener('change', () => fill(topB, st.tops, topB.value));
  const handle = { st, design, formal, random, synth, compare, refresh: refreshFiles, readC, cText, topB }; root._verify = handle; globalThis.ccChipVerify = handle;
  return { refresh: async () => { await refreshFiles(); fill(topB, st.tops, topB.value); }, destroy: () => { if (globalThis.ccChipVerify === handle) delete globalThis.ccChipVerify; } };
}

export function panels(ctx) {
  const w = words(ctx), title = w('chip.verify.title');
  return [{ id: 'chip-verify', title: title === 'chip.verify.title' ? 'Verify' : title, mount: (el, c) => mountVerify(el, c || ctx) }];
}

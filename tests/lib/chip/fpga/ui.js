/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the FPGA tab of the Chip design add-on (0.12 EC.16): an FPGA project (flow, device, clocks), constraint files read and
 * written, the clock-domain-crossing check and the lint on the design as the Verilog reader sees it, a starting test bench run
 * through the simulation runner with waves, the run scripts for the person's own vendor or open tools (Studio runs them), the
 * log readers, version state and a build pipeline file. The host mounts it; nothing here reaches outside the element it is given.
 *
 *   panels(ctx) → [{ id: 'chip-fpga', title, mount(el, ctx) }]      ctx as in lib/chip/fmt/ui.js plus runner, script(), showWaves, download
 * The engine is in project.js, constraints.js, cdc.js, lint.js, bench.js, flow.js, logs.js, vcs.js (DOM-free, tested by
 * bin/test-chip-fpga.mjs). For page tests the mounted element carries `_fpga` (the state and the actions the buttons call).
 */
import { parseVerilog, rangeBits } from '../hdl/verilog.js';
import { analyzeCdc, CDC_TEXT, fillText } from './cdc.js';
import { lintModules, LINT_TEXT } from './lint.js';
import { readConstraints, writeConstraints, checkConstraints, mergeConstraints, kindOfFile, KINDS } from './constraints.js';
import { newFpgaProject, readFpgaProject, writeFpgaProject, topPorts, FLOWS, FPGA_FILE } from './project.js';
import { planFpga, shellScript } from './flow.js';
import { readFpgaResult } from './logs.js';
import { makeTestbench } from './bench.js';
import { parseGitStatus, changesSince, pipelineFile, ignoreFile } from './vcs.js';
import { makePackage, resultOf } from '../run/runner.js';
import { findTestbenches, simSteps, parseSimLog } from '../run/sim.js';
import { hashFiles } from '../run/project.js';

let EN = null;
async function loadEn() { if (EN) return EN; try { EN = await (await fetch(new URL('./strings.en.json', import.meta.url))).json(); } catch { EN = {}; } return EN; }
const words = (ctx) => (k, vars) => { let s = ctx?.t ? ctx.t(k, vars) : undefined; if (!s || s === k) s = EN?.[k] ?? k; if (vars) s = s.replace(/\{(\w+)\}/g, (m, v) => (vars[v] !== undefined ? String(vars[v]) : m)); return s; };
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v; else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c)); return e; };
const CSS = `
.cfp{display:flex;flex-direction:column;gap:.45rem;font:inherit}
.cfp .cfp-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cfp .cfp-in{background:#fff;color:#212529;max-width:100%}
.cfp input.cfp-num{width:5.5rem}.cfp input.cfp-w{width:8rem}
.cfp details{border-top:1px solid var(--ws-line,rgba(127,127,127,.3));padding-top:.3rem}
.cfp summary{list-style:none;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:600;gap:.5rem}
.cfp summary::-webkit-details-marker{display:none}
.cfp summary .cfp-caret{transition:transform .12s}.cfp details[open]>summary .cfp-caret{transform:rotate(90deg)}
.cfp .cfp-list{list-style:none;margin:.3rem 0 0;padding:0;max-height:14rem;overflow:auto}
.cfp .cfp-list li{display:flex;gap:.4rem;align-items:baseline;padding:.1rem 0;border-bottom:1px solid var(--ws-line,rgba(127,127,127,.2))}
.cfp .cfp-sev{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.85em;white-space:nowrap}
.cfp .cfp-muted{opacity:.75;font-size:.92em}.cfp .cfp-note{margin:0;font-size:.92em}
.cfp .cfp-bad{color:#b02a37}.cfp .cfp-good{color:#146c43}.cfp .cfp-badge{font-weight:600}
.cfp pre{white-space:pre-wrap;word-break:break-all;font-size:.85em;margin:0;max-height:11rem;overflow:auto}
.cfp table{border-collapse:collapse;font-size:.92em;width:100%}.cfp td,.cfp th{padding:1px 4px;text-align:left;border-bottom:1px solid var(--ws-line,rgba(127,127,127,.25))}
.cfp label{display:inline-flex;align-items:center;gap:.25rem;margin:0}
.cfp .btn,.cfp .form-control,.cfp .form-select{font-size:.82rem;line-height:1.3;padding:.12rem .4rem;min-height:0;height:auto;width:auto}
.cfp .btn i{font-size:.9em}.cfp input[type=checkbox]{width:auto;height:auto}
`;
const SRC = /\.(v|sv)$/i, HDLX = /\.(v|sv|vhd|vhdl)$/i;
const BIN = /\.(zip|bit|bin|sof|rbf|gds|oas|fst)$/i;

async function mountFpga(el, ctx) {
  await loadEn();
  const t = words(ctx), d = document, enc = new TextEncoder();
  if (!d.getElementById('cfp-css')) d.head.append(h('style', { id: 'cfp-css' }, CSS));
  el.replaceChildren();
  const root = h('div', { class: 'cfp', 'data-fpga-root': '1' }); el.append(root);
  const st = { proj: newFpgaProject({ name: 'fpga' }), texts: {}, names: [], mods: [], modsProblems: [], cdc: null, lint: [], plan: null, git: null, result: null, last: null };
  const say = h('div', { class: 'cfp-muted', role: 'status', 'data-fpga': 'status' });
  const tips = () => { try { const B = globalThis.bootstrap; if (B && B.Tooltip) for (const n of root.querySelectorAll('[data-bs-toggle="tooltip"]')) B.Tooltip.getOrCreateInstance(n); } catch { /* aria-label stays */ } };
  const tbtn = (icon, key, on, extra = {}) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: on, ...extra }, icon ? h('i', { class: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, t(key));
  const xbtn = (key, on) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary py-0 px-1', 'aria-label': t(key), 'data-bs-toggle': 'tooltip', 'data-bs-title': t(key), onclick: on }, h('i', { class: 'bi bi-x', 'aria-hidden': 'true' }));
  const fold = (key, open, id, ...kids) => h('details', { open, 'data-fpga-sec': id }, h('summary', {}, h('span', {}, t(key)), h('i', { class: 'bi bi-chevron-right cfp-caret', 'aria-hidden': 'true' })), ...kids);
  const field = (key, input) => h('label', {}, t(key), input);
  const inp = (cls, value, label, data, on) => h('input', { class: 'form-control form-control-sm cfp-in ' + cls, value: value ?? '', 'aria-label': label, 'data-fpga': data, onchange: on });
  const sel = (label, data, opts, value, on) => { const s = h('select', { class: 'form-select form-select-sm cfp-in', style: 'width:auto', 'aria-label': label, 'data-fpga': data, onchange: () => on(s.value) }, ...opts.map(([v, text]) => h('option', { value: v }, text))); s.value = value; return s; };
  const guard = async (fn) => { try { return await fn(); } catch (e) { say.textContent = t('chip.fpga.refused', { why: String(e.message || e) }); return undefined; } };
  const rowText = (r) => { const k = 'chip.fpga.row.' + r.code, s = t(k, r.vars); return s !== k ? s : fillText({ ...CDC_TEXT, ...LINT_TEXT }[r.code] || r.text || r.code, r.vars); };
  const rowsList = (rows, data) => h('ul', { class: 'cfp-list', 'data-fpga': data }, ...rows.slice(0, 300).map((r) => h('li', {}, h('span', { class: 'cfp-sev' }, t('chip.fpga.sev.' + (r.severity || 'warning'))), h('span', {}, rowText(r) + (r.file ? ' (' + r.file + (r.line ? ':' + r.line : '') + ')' : '')))));
  const asProblems = (rows) => rows.slice(0, 500).map((r) => ({ code: r.code, severity: r.severity === 'note' ? 'note' : r.severity, text: rowText(r), file: r.file || '', line: r.line || 0 }));

  // ---------------------------------------------------------------- project file and the design
  const persist = async () => { await ctx.files.write(FPGA_FILE, writeFpgaProject(st.proj)); };
  async function load() {
    const list = (await ctx.files.list()).map((f) => (typeof f === 'string' ? f : f.name));
    st.names = list; st.texts = {};
    for (const n of list) if (HDLX.test(n) || kindOfFile(n) || /\.(txt|tcl)$/i.test(n)) st.texts[n] = (await ctx.files.read(n)) ?? '';
    if (st.texts[FPGA_FILE] === undefined && list.includes(FPGA_FILE)) st.texts[FPGA_FILE] = await ctx.files.read(FPGA_FILE);
    const pj = list.includes(FPGA_FILE) ? readFpgaProject(await ctx.files.read(FPGA_FILE)) : null;
    if (pj && pj.project) st.proj = pj.project; else if (!st.proj.top) st.proj = newFpgaProject({ name: 'fpga' });
    st.mods = []; st.modsProblems = [];
    for (const n of list) if (SRC.test(n) && !/^(out|fpga)\//.test(n)) { const r = parseVerilog(st.texts[n] || '', { file: n }); st.mods.push(...r.modules); st.modsProblems.push(...r.problems.filter((p) => p.severity === 'error')); }
    if (!st.proj.top || !st.mods.some((m) => m.name === st.proj.top)) { const benches = findTestbenches(Object.fromEntries(list.filter((n) => SRC.test(n)).map((n) => [n, st.texts[n] || '']))).map((b) => b.name); const first = st.mods.find((m) => !benches.includes(m.name)); if (first && !st.proj.top) st.proj.top = first.name; }
  }
  const topMod = () => st.mods.find((m) => m.name === st.proj.top) || null;
  const ports = () => (topMod() ? topPorts(topMod(), rangeBits) : []);
  const benchFiles = () => findTestbenches(Object.fromEntries(st.names.filter((n) => SRC.test(n)).map((n) => [n, st.texts[n] || '']))).map((b) => b.file);
  const designText = () => Object.fromEntries(st.names.filter((n) => HDLX.test(n) && !/^out\//.test(n)).map((n) => [n, st.texts[n] || '']));

  // ---------------------------------------------------------------- 1 project
  const projBox = h('div', { 'data-fpga': 'project' });
  function drawProject() {
    const p = st.proj, dev = (k) => inp('cfp-w', p.device[k], t('chip.fpga.dev.' + k), 'dev-' + k, (e) => { p.device[k] = e.target.value.trim(); persist(); drawBuild(); });
    const tops = [['', t('chip.fpga.top.none')], ...st.mods.map((m) => [m.name, m.name])];
    const clocks = p.constraints.clocks.map((c, i) => h('div', { class: 'cfp-row', 'data-fpga-clock': i }, field('chip.fpga.clock.port', sel(t('chip.fpga.clock.port'), 'clock-port', [['', '—'], ...ports().filter((x) => x.dir === 'input').map((x) => [x.name, x.name])], c.port, (v) => { c.port = v; c.name = c.name || v; persist(); })), field('chip.fpga.clock.period', inp('cfp-num', c.periodNs, t('chip.fpga.clock.period'), 'clock-period', (e) => { const n = Number(String(e.target.value).replace(',', '.')); if (n > 0) { c.periodNs = n; persist(); } else say.textContent = t('chip.fpga.clock.bad'); })), h('span', { class: 'cfp-muted' }, t('chip.fpga.clock.mhz', { mhz: c.periodNs > 0 ? +(1000 / c.periodNs).toPrecision(6) : '?' })), xbtn('chip.fpga.remove', () => { p.constraints.clocks.splice(i, 1); persist(); drawProject(); })));
    const kids = [
      h('div', { class: 'cfp-row' }, field('chip.fpga.flow', sel(t('chip.fpga.flow'), 'flow', Object.keys(FLOWS).map((f) => [f, t('chip.fpga.flow.' + f)]), p.flow, (v) => { p.flow = v; persist(); drawBuild(); drawProject(); })), field('chip.fpga.top', sel(t('chip.fpga.top'), 'top', tops, p.top, (v) => { p.top = v; persist(); drawAll(); }))),
      h('div', { class: 'cfp-row' }, ...['family', 'part', 'package', 'speed'].map((k) => field('chip.fpga.dev.' + k, dev(k)))),
      h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.dev.note.' + p.flow)),
      ...clocks, h('div', { class: 'cfp-row' }, tbtn('bi-plus-lg', 'chip.fpga.clock.add', () => { const first = ports().find((x) => x.dir === 'input' && /clk|clock/i.test(x.name)); p.constraints.clocks.push({ name: first ? first.name : 'clk', port: first ? first.name : '', periodNs: 10 }); persist(); drawProject(); }, { 'data-fpga': 'addclock' })),
      st.modsProblems.length ? h('p', { class: 'cfp-note cfp-bad' }, t('chip.fpga.parse.bad', { n: st.modsProblems.length, file: st.modsProblems[0].file || '' })) : null];
    projBox.replaceChildren(...kids.flat().filter((x) => x));
    tips();
  }

  // ---------------------------------------------------------------- 2 constraints
  const conBox = h('div', { 'data-fpga': 'constraints' }), conSay = h('div', { class: 'cfp-muted', 'data-fpga': 'consay' });
  let readFrom = '';
  const readCon = (name) => guard(async () => {
    const kind = kindOfFile(name); if (!kind) throw new Error(t('chip.fpga.con.nokind', { name }));
    const r = readConstraints(kind, (await ctx.files.read(name)) ?? ''); readFrom = kind;
    st.proj.constraints = mergeConstraints(st.proj.constraints, r.cons); await persist();
    ctx.problems?.set('fpga-constraints', r.problems.map((p) => ({ code: p.code, severity: p.severity, text: p.text, file: name, line: p.line })));
    conSay.textContent = t('chip.fpga.con.read', { name, pins: r.cons.pins.length, clocks: r.cons.clocks.length, other: r.cons.other.length }); drawProject(); drawCon(); return r;
  });
  const writeCon = (kind) => guard(async () => {
    const w = writeConstraints(kind, st.proj.constraints, { from: readFrom }), name = 'fpga/' + (st.proj.top || st.proj.name || 'design') + '.' + kind;
    await ctx.files.write(name, w.text); conSay.textContent = t('chip.fpga.con.wrote', { name, bytes: w.text.length }) + (w.problems.length ? ' ' + w.problems.map((p) => p.text).join(' ') : ''); await refreshFiles(); return { name, ...w };
  });
  const pin = { port: inp('cfp-w', '', t('chip.fpga.pin.port'), 'pin-port'), pin: inp('cfp-num', '', t('chip.fpga.pin.pin'), 'pin-pin'), std: inp('cfp-w', '', t('chip.fpga.pin.std'), 'pin-std') };
  const addPin = (port, pn, std) => guard(() => { port = (port ?? pin.port.value).trim(); if (!port) throw new Error(t('chip.fpga.pin.noport')); let p = st.proj.constraints.pins.find((x) => x.port === port); if (!p) { p = { port, pin: '', iostandard: '', pull: '', drive: '', slew: '' }; st.proj.constraints.pins.push(p); } p.pin = (pn ?? pin.pin.value).trim() || p.pin; p.iostandard = (std ?? pin.std.value).trim() || p.iostandard; persist(); drawCon(); });
  const fileSel = sel(t('chip.fpga.con.pick'), 'confile', [['', t('chip.fpga.con.pick')]], '', (v) => { if (v) readCon(v); });
  const kindSel = sel(t('chip.fpga.con.kind'), 'conkind', KINDS.map((k) => [k, k]), 'xdc', () => {});
  function drawCon() {
    const c = st.proj.constraints, probs = checkConstraints(c, ports());
    conBox.replaceChildren(
      h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.con.formats')),
      h('div', { class: 'cfp-row' }, fileSel, kindSel, tbtn('bi-download', 'chip.fpga.con.write', () => writeCon(kindSel.value), { 'data-fpga': 'writecon' })), conSay,
      h('table', { 'data-fpga': 'pins' }, h('tr', {}, ...['port', 'pin', 'std'].map((k) => h('th', {}, t('chip.fpga.pin.' + k))), h('th', {})), ...c.pins.map((p, i) => h('tr', {}, h('td', {}, p.port), h('td', {}, p.pin), h('td', {}, p.iostandard), h('td', {}, xbtn('chip.fpga.remove', () => { c.pins.splice(i, 1); persist(); drawCon(); }))))),
      h('div', { class: 'cfp-row' }, pin.port, pin.pin, pin.std, tbtn('bi-plus-lg', 'chip.fpga.pin.add', () => addPin(), { 'data-fpga': 'addpin' })),
      probs.length ? h('ul', { class: 'cfp-list', 'data-fpga': 'conprobs' }, ...probs.slice(0, 100).map((p) => h('li', {}, h('span', { class: 'cfp-sev' }, t('chip.fpga.sev.' + p.severity)), h('span', {}, p.text)))) : h('p', { class: 'cfp-note cfp-good' }, c.pins.length ? t('chip.fpga.con.ok') : ''));
    ctx.problems?.set('fpga-constraints', probs.map((p) => ({ code: p.code, severity: p.severity, text: p.text })));
    tips();
  }

  // ---------------------------------------------------------------- 3 checks
  const chkBox = h('div', { 'data-fpga': 'checks' }), same = inp('cfp-w', st.proj.sameDomain.map((g) => g.join(',')).join('; '), t('chip.fpga.same'), 'same', () => {});
  const runChecks = () => guard(() => {
    st.proj.sameDomain = same.value.split(';').map((g) => g.split(',').map((x) => x.trim()).filter(Boolean)).filter((g) => g.length > 1);
    const verilog = st.mods.filter((m) => m.lang === 'verilog'); if (!verilog.length || !st.proj.top) throw new Error(t('chip.fpga.check.notop'));
    st.cdc = analyzeCdc(st.mods, st.proj.top, { sameDomain: st.proj.sameDomain }); st.lint = lintModules(st.mods); persist();
    ctx.problems?.set('fpga-cdc', asProblems(st.cdc.rows)); ctx.problems?.set('fpga-lint', asProblems(st.lint));
    drawChecks(); say.textContent = t('chip.fpga.check.done', { cdc: st.cdc.rows.length, lint: st.lint.length }); return { cdc: st.cdc, lint: st.lint };
  });
  function drawChecks() {
    const c = st.cdc, bad = c ? c.crossings.filter((x) => ['unsynchronized', 'single-flop', 'logic-before-sync'].includes(x.kind)).length : 0;
    chkBox.replaceChildren(
      h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.check.honest')),
      h('div', { class: 'cfp-row' }, tbtn('bi-play-fill', 'chip.fpga.check.run', runChecks, { 'data-fpga': 'runchecks' }), field('chip.fpga.same', same)),
      c ? h('div', {}, h('div', { class: 'cfp-row' }, h('span', { class: 'cfp-badge ' + (bad ? 'cfp-bad' : 'cfp-good'), 'data-fpga': 'cdccount' }, bad ? t(bad === 1 ? 'chip.fpga.cdc.bad1' : 'chip.fpga.cdc.badn', { n: bad }) : t('chip.fpga.cdc.none')), h('span', { class: 'cfp-muted' }, t('chip.fpga.cdc.stats', { domains: c.domains.length, crossings: c.crossings.length }))),
        h('ul', { class: 'cfp-list', 'data-fpga': 'domains' }, ...c.domains.map((x) => h('li', {}, t('chip.fpga.cdc.domain', { clock: x.clock, flops: x.flops })))),
        h('div', { class: 'cfp-badge' }, t('chip.fpga.cdc.title')), rowsList(c.rows, 'cdcrows'),
        h('div', { class: 'cfp-badge', 'data-fpga': 'lintcount' }, t('chip.fpga.lint.title', { n: st.lint.length })), rowsList(st.lint, 'lintrows')) : null);
    tips();
  }

  // ---------------------------------------------------------------- 4 test bench
  const benchBox = h('div', { 'data-fpga': 'bench' }), cyc = inp('cfp-num', '200', t('chip.fpga.bench.cycles'), 'cycles', () => {}), simTool = sel(t('chip.fpga.bench.tool'), 'simtool', [['icarus', t('chip.fpga.bench.icarus')], ['verilator', t('chip.fpga.bench.verilator')]], 'icarus', () => {});
  const benchOut = h('div', { class: 'cfp-muted', 'data-fpga': 'benchout' });
  const makeBench = () => guard(async () => {
    const m = topMod(); if (!m) throw new Error(t('chip.fpga.check.notop'));
    const b = makeTestbench(m, { clocks: st.proj.constraints.clocks.filter((c) => c.port).map((c) => ({ port: c.port, periodNs: c.periodNs })), cycles: Math.max(1, Math.round(Number(cyc.value) || 200)), ports: ports() });
    await ctx.files.write(b.file, b.text); st.proj.testbench = b.file; await persist(); await refreshFiles();
    benchOut.textContent = t('chip.fpga.bench.made', { file: b.file }) + (b.notes.length ? ' ' + b.notes.join(' ') : ''); return b;
  });
  const simPack = async () => {
    const benches = findTestbenches(designText()), want = benches.find((b) => b.file === st.proj.testbench) || benches[0];
    if (!want) throw new Error(t('chip.fpga.bench.none'));
    const names = st.names.filter((n) => SRC.test(n) && !/^(out|fpga)\//.test(n)), plan = simSteps({ tool: simTool.value, files: names, top: want.name, dumps: want.dumps });
    const files = Object.fromEntries([...names.map((n) => [n, enc.encode(st.texts[n] || '')]), ...Object.entries(plan.extra).map(([n, x]) => [n, enc.encode(x)])]);
    return { plan, bytes: makePackage({ files, steps: plan.steps, collect: ['out/'], script: await ctx.script() }), want };
  };
  const runBench = () => guard(async () => {
    if (!ctx.runner) throw new Error(t('chip.fpga.web'));
    const { plan, bytes, want } = await simPack(); ctx.busy?.(true);
    try {
      const res = await ctx.runner.run(bytes, { onProgress: (f) => { benchOut.textContent = t('chip.fpga.running') + ' ' + Math.round(f * 100) + '%'; } });
      for (const [n, b] of Object.entries(res.files)) if (b.length < 2e6) await ctx.files.write('out/bench/' + n.replace(/^out\//, ''), b);
      const log = Object.entries(res.files).filter(([n]) => /log/i.test(n)).map(([, b]) => new TextDecoder().decode(b)).join('\n');
      ctx.problems?.set('fpga-sim', parseSimLog(log, simTool.value).map((r) => ({ code: r.code, severity: r.severity, text: r.text, file: r.file, line: r.line })));
      const vcd = res.files[plan.waves];
      if (vcd) { ctx.showWaves?.(new TextDecoder().decode(vcd), 'out/bench'); benchOut.textContent = t('chip.fpga.bench.waves', { bench: want.name }); } else benchOut.textContent = t('chip.fpga.bench.nowaves', { bench: want.name });
      await refreshFiles(); return res;
    } finally { ctx.busy?.(false); }
  });
  const packBench = () => guard(async () => { const { bytes } = await simPack(); ctx.download('fpga-bench-run.zip', bytes, 'application/zip'); benchOut.textContent = t('chip.fpga.package.saved'); });
  function drawBench() {
    benchBox.replaceChildren(h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.bench.about')),
      h('div', { class: 'cfp-row' }, field('chip.fpga.bench.cycles', cyc), tbtn('bi-file-earmark-plus', 'chip.fpga.bench.make', makeBench, { 'data-fpga': 'makebench' }), simTool),
      h('div', { class: 'cfp-row' }, tbtn('bi-play-fill', 'chip.fpga.bench.run', runBench, { 'data-fpga': 'runbench', disabled: !ctx.runner }), tbtn('bi-box-arrow-down', 'chip.fpga.package', packBench, { 'data-fpga': 'packbench' })),
      h('p', { class: 'cfp-note cfp-muted', 'data-fpga': 'where' }, ctx.runner ? t('chip.fpga.studio') : t('chip.fpga.web')), benchOut);
  }

  // ---------------------------------------------------------------- 5 build
  const buildBox = h('div', { 'data-fpga': 'build' }), buildOut = h('div', { class: 'cfp-muted', 'data-fpga': 'buildout' });
  const mkPlan = () => planFpga(st.proj, designText(), { benches: benchFiles() });
  const planInputs = async (plan) => { const files = {}; for (const n of plan.inputs) files[n] = (await ctx.files.readBytes(n)) || enc.encode(st.texts[n] || ''); for (const [n, x] of Object.entries(plan.extra)) files[n] = enc.encode(x); return files; };
  const buildPack = async (plan) => makePackage({ files: await planInputs(plan), steps: plan.steps, collect: plan.collect, script: await ctx.script() });
  function showResult(res, plan) {
    const out = readFpgaResult(st.proj.flow, res.files), s = out.summary;
    st.result = out; ctx.problems?.set('fpga-build', out.rows.slice(0, 500).map((r) => ({ code: r.code, severity: r.severity, text: r.text, file: r.file, line: r.line })));
    const lines = [];
    if (s.wns !== undefined && s.wns !== null) lines.push(t('chip.fpga.res.slack', { wns: s.wns, whs: s.whs ?? '—' }));
    if (s.setupSlack !== undefined && s.setupSlack !== null) lines.push(t('chip.fpga.res.slack', { wns: s.setupSlack, whs: s.holdSlack ?? '—' }));
    for (const c of s.clocks || []) lines.push(t(c.pass ? 'chip.fpga.res.clock.ok' : 'chip.fpga.res.clock.bad', { clock: c.clock, mhz: c.mhz, target: c.target ?? '—' }));
    for (const c of s.fmax || []) lines.push(t('chip.fpga.res.fmax', { clock: c.clock, mhz: c.mhz }));
    if (s.lut !== null && s.lut !== undefined) lines.push(t('chip.fpga.res.util', { lut: s.lut, ff: s.ff ?? 0, bram: s.bram ?? 0, dsp: s.dsp ?? 0 }));
    if (s.synth && s.synth.total) lines.push(t('chip.fpga.res.cells', { n: s.synth.total }));
    buildOut.replaceChildren(h('div', { class: 'cfp-badge ' + (out.bitstream ? 'cfp-good' : 'cfp-bad'), 'data-fpga': 'bitstream' }, out.bitstream ? t('chip.fpga.res.bit', { name: out.bitstream }) : t('chip.fpga.res.nobit')), ...lines.map((l) => h('div', {}, l)), rowsList(out.rows, 'buildrows'));
    return out;
  }
  const recordBuild = async (plan, ok) => { const inputs = await hashFiles(Object.fromEntries(plan.inputs.map((n) => [n, st.texts[n] ?? n]))); st.proj.builds.push({ at: new Date().toISOString(), flow: st.proj.flow, ok, inputs }); st.proj.builds = st.proj.builds.slice(-50); await persist(); drawVcs(); };
  const runBuild = () => guard(async () => {
    if (!ctx.runner) throw new Error(t('chip.fpga.web'));
    const plan = mkPlan(); if (plan.problems.length) throw new Error(plan.problems[0]);
    ctx.busy?.(true);
    try {
      const res = await ctx.runner.run(await buildPack(plan), { onProgress: (f) => { buildOut.textContent = t('chip.fpga.running') + ' ' + Math.round(f * 100) + '%'; } });
      for (const [n, b] of Object.entries(res.files)) if (b.length < 5e6) await ctx.files.write('out/fpga/' + n.replace(/^out\//, ''), b);
      const out = showResult(res, plan); await recordBuild(plan, !!(res.record && res.record.ok && out.bitstream)); await refreshFiles(); return out;
    } finally { ctx.busy?.(false); }
  });
  const packBuild = () => guard(async () => { const plan = mkPlan(); if (plan.problems.length) throw new Error(plan.problems[0]); ctx.download('fpga-' + (st.proj.top || 'build') + '-run.zip', await buildPack(plan), 'application/zip'); buildOut.textContent = t('chip.fpga.package.saved'); });
  const saveScript = () => guard(async () => { const plan = mkPlan(); if (plan.problems.length) throw new Error(plan.problems[0]); await ctx.files.write('fpga/build.sh', shellScript(plan, { name: st.proj.name })); for (const [n, x] of Object.entries(plan.extra)) await ctx.files.write(n, x); await refreshFiles(); buildOut.textContent = t('chip.fpga.script.saved', { n: Object.keys(plan.extra).length + 1 }); });
  const openResult = () => guard(async () => { const [f] = await ctx.pick({ accept: '.zip', multiple: false }); if (!f) return null; return showResult(resultOf(f.bytes), mkPlan()); });
  function drawBuild() {
    const plan = mkPlan();
    buildBox.replaceChildren(h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.build.about', { programs: FLOWS[st.proj.flow].programs.join(', ') })),
      ...plan.problems.map((p) => h('div', { class: 'cfp-bad', 'data-fpga': 'planprob' }, p)),
      plan.problems.length ? null : h('pre', { 'data-fpga': 'plancmd' }, plan.steps.map((s) => '$ ' + [s.tool, ...s.args].join(' ')).join('\n')),
      h('div', { class: 'cfp-row' }, tbtn('bi-play-fill', 'chip.fpga.build.run', runBuild, { 'data-fpga': 'runbuild', disabled: !ctx.runner || !!plan.problems.length }), tbtn('bi-box-arrow-down', 'chip.fpga.package', packBuild, { 'data-fpga': 'packbuild', disabled: !!plan.problems.length }), tbtn('bi-file-earmark-code', 'chip.fpga.script.save', saveScript, { 'data-fpga': 'savescript', disabled: !!plan.problems.length }), tbtn('bi-folder2-open', 'chip.fpga.build.open', openResult, { 'data-fpga': 'openresult' })),
      h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.untested')), buildOut);
  }

  // ---------------------------------------------------------------- 6 version state and pipeline
  const vcsBox = h('div', { 'data-fpga': 'vcs' }), gitSel = sel(t('chip.fpga.git.pick'), 'gitfile', [['', t('chip.fpga.git.pick')]], '', (v) => { if (v) readGit(v); });
  const readGit = (name) => guard(async () => { st.git = parseGitStatus((await ctx.files.read(name)) ?? ''); drawVcs(); return st.git; });
  const pipeline = (kind) => guard(async () => { const plan = mkPlan(); if (plan.problems.length && !plan.steps.length) throw new Error(plan.problems[0]); const f = pipelineFile(kind, st.proj, plan); ctx.download(f.name.replace(/^.*\//, ''), f.text, 'text/plain'); say.textContent = t('chip.fpga.pipe.saved', { name: f.name }); return f; });
  const ignore = () => guard(async () => { ctx.download('.gitignore', ignoreFile(st.proj), 'text/plain'); say.textContent = t('chip.fpga.pipe.saved', { name: '.gitignore' }); });
  async function drawVcs() {
    const last = st.proj.builds[st.proj.builds.length - 1], hashes = await hashFiles(Object.fromEntries(Object.keys(designText()).filter((n) => !/^fpga\//.test(n)).map((n) => [n, st.texts[n] ?? ''])));
    const ch = last ? changesSince(last, Object.fromEntries(Object.entries(hashes).filter(([n]) => n in last.inputs || !benchFiles().includes(n)))) : null, g = st.git;
    vcsBox.replaceChildren(h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.vcs.about')),
      h('div', { class: 'cfp-row' }, h('span', { class: 'cfp-badge' }, t('chip.fpga.vcs.own')), tbtn('bi-arrow-repeat', 'chip.fpga.vcs.refresh', () => refreshFiles(), { 'data-fpga': 'vcsrefresh' })),
      h('div', { 'data-fpga': 'ownstate' }, !last ? t('chip.fpga.vcs.nobuild') : ch.same ? t('chip.fpga.vcs.same', { at: last.at.replace('T', ' ').slice(0, 19), flow: last.flow }) : t('chip.fpga.vcs.changed', { at: last.at.replace('T', ' ').slice(0, 19), changed: ch.changed.length, added: ch.added.length, removed: ch.removed.length, files: [...ch.changed, ...ch.added, ...ch.removed].slice(0, 5).join(', ') })),
      h('div', { class: 'cfp-badge' }, t('chip.fpga.git.title')), h('div', { class: 'cfp-row' }, gitSel),
      g ? (g.ok ? h('div', { 'data-fpga': 'gitstate' }, h('div', {}, t('chip.fpga.git.branch', { branch: g.branch || t('chip.fpga.git.detached'), commit: g.commit.slice(0, 10), ahead: g.ahead, behind: g.behind })), h('div', { class: g.clean ? 'cfp-good' : '' }, g.clean ? t('chip.fpga.git.clean') : t('chip.fpga.git.dirty', { changed: g.changed.length, untracked: g.untracked.length, conflicts: g.conflicts.length })), h('ul', { class: 'cfp-list' }, ...g.changed.slice(0, 50).map((c) => h('li', {}, h('span', { class: 'cfp-sev' }, c.code), h('span', {}, c.file))))) : h('div', { class: 'cfp-bad', 'data-fpga': 'gitstate' }, t('chip.fpga.git.notporcelain'))) : null,
      h('div', { class: 'cfp-badge' }, t('chip.fpga.pipe.title')), h('p', { class: 'cfp-note cfp-muted' }, t('chip.fpga.pipe.about')),
      h('div', { class: 'cfp-row' }, tbtn('bi-github', 'chip.fpga.pipe.github', () => pipeline('github'), { 'data-fpga': 'pipegithub' }), tbtn('bi-git', 'chip.fpga.pipe.gitlab', () => pipeline('gitlab'), { 'data-fpga': 'pipegitlab' }), tbtn('bi-file-earmark-text', 'chip.fpga.pipe.ignore', ignore, { 'data-fpga': 'pipeignore' })));
    tips();
  }

  // ---------------------------------------------------------------- put together
  async function refreshFiles() {
    await load();
    const exts = (re) => st.names.filter((n) => re.test(n));
    const fill = (s, first, names) => { const keep = s.value; s.replaceChildren(h('option', { value: '' }, first), ...names.map((n) => h('option', { value: n }, n))); s.value = names.includes(keep) ? keep : ''; };
    fill(fileSel, t('chip.fpga.con.pick'), exts(/\.(xdc|sdc|qsf|pcf|lpf)$/i)); fill(gitSel, t('chip.fpga.git.pick'), exts(/\.txt$/i));
    drawProject(); drawCon(); drawBuild(); drawChecks(); drawBench(); await drawVcs();
  }
  const drawAll = () => { drawProject(); drawCon(); drawBuild(); drawChecks(); drawBench(); drawVcs(); };
  root.append(
    h('p', { class: 'cfp-note', 'data-fpga': 'honest' }, h('i', { class: 'bi bi-info-circle', 'aria-hidden': 'true' }), ' ', t('chip.fpga.honest')),
    fold('chip.fpga.project', true, 'project', projBox), fold('chip.fpga.constraints', false, 'constraints', conBox), fold('chip.fpga.checks', true, 'checks', chkBox),
    fold('chip.fpga.bench', false, 'bench', benchBox), fold('chip.fpga.build', false, 'build', buildBox), fold('chip.fpga.vcs', false, 'vcs', vcsBox), say);
  await refreshFiles(); tips();
  const handle = { st, refresh: refreshFiles, persist, readCon, writeCon, addPin, runChecks, makeBench, runBench, runBuild, packBuild, saveScript, readGit, pipeline, mkPlan, showResult, openResult, set: (k, v) => { st.proj[k] = v; persist(); drawAll(); } };
  root._fpga = handle; globalThis.ccChipFpga = handle;
  return { refresh: refreshFiles, destroy: () => { if (globalThis.ccChipFpga === handle) delete globalThis.ccChipFpga; } };
}

export function panels(ctx) {
  const w = words(ctx), title = w('chip.fpga.title');
  return [{ id: 'chip-fpga', title: title === 'chip.fpga.title' ? 'FPGA' : title, mount: (el, c) => mountFpga(el, c || ctx) }];
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the Timing tab of the Chip design add-on (0.12 EC.15.2): static timing analysis of a gate-level netlist in the project with
 * a Liberty library, SDC constraints and (optionally) a SPEF file of wire parasitics; the worst paths; a closing helper that swaps cells for a
 * stronger drive of the same function; a report file. The host mounts it; nothing here reaches outside the element it is given.
 *   panels(ctx) → [{ id: 'chip-timing', title, mount(el, ctx) }]       ctx as in lib/chip/fmt/ui.js (files, problems, t)
 * The engine is sta.js (DOM-free, tested by bin/test-chip-timing.mjs). For page tests the mounted element carries `_timing`.
 */
import { parseVerilog } from '../hdl/verilog.js';
import { buildNetlist } from '../hdl/netlist.js';
import { readLiberty, libertyModel } from '../fmt/liberty.js';
import { readSdc } from '../fmt/sdc.js';
import { readSpef } from '../fmt/spef.js';
import { analyze, closeTiming, constraintsFromSdc, pinDirections, reportText } from './sta.js';

let EN = null;
async function loadEn() { if (EN) return EN; try { EN = await (await fetch(new URL('./strings.en.json', import.meta.url))).json(); } catch { EN = {}; } return EN; }
const words = (ctx) => (k, vars) => { let s = ctx?.t ? ctx.t(k, vars) : undefined; if (!s || s === k) s = EN?.[k] ?? k; if (vars) s = s.replace(/\{(\w+)\}/g, (m, v) => (vars[v] !== undefined ? String(vars[v]) : m)); return s; };
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
const CSS = `
.cti{display:flex;flex-direction:column;gap:.45rem;font:inherit}
.cti .cti-row{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.cti .cti-in{background:#fff;color:#212529;max-width:100%}
.cti details{border-top:1px solid var(--ws-line,rgba(127,127,127,.3));padding-top:.3rem}
.cti summary{list-style:none;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-weight:600;gap:.5rem}
.cti summary::-webkit-details-marker{display:none}
.cti summary .cti-caret{transition:transform .12s}.cti details[open]>summary .cti-caret{transform:rotate(90deg)}
.cti .cti-muted{opacity:.75;font-size:.92em}.cti .cti-note{margin:0;font-size:.92em}
.cti .cti-bad{color:#b02a37}.cti .cti-good{color:#146c43}.cti .cti-badge{font-weight:600}
.cti pre{white-space:pre-wrap;word-break:break-all;font-size:.82em;margin:0;max-height:14rem;overflow:auto}
.cti table{border-collapse:collapse;font-size:.9em;width:100%}.cti td,.cti th{padding:1px 4px;text-align:left;border-bottom:1px solid var(--ws-line,rgba(127,127,127,.25))}
.cti label{display:inline-flex;align-items:center;gap:.25rem;margin:0}
.cti .btn,.cti .form-control,.cti .form-select{font-size:.82rem;line-height:1.3;padding:.12rem .4rem;min-height:0;height:auto;width:auto}
.cti .btn i{font-size:.9em}.cti input[type=checkbox]{width:auto;height:auto}
`;

async function mountTiming(el, ctx) {
  await loadEn();
  const t = words(ctx), d = document;
  if (!d.getElementById('cti-css')) d.head.append(h('style', { id: 'cti-css' }, CSS));
  el.replaceChildren();
  const root = h('div', { class: 'cti', 'data-timing-root': '1' }); el.append(root);
  const st = { names: [], files: { v: '', lib: '', sdc: '', spef: '' }, top: '', mods: [], result: null, closure: null, last: null, nl: null, libm: null, cons: null };
  const say = h('div', { class: 'cti-muted', role: 'status', 'data-timing': 'status' });
  const tbtn = (icon, key, on, extra = {}) => h('button', { type: 'button', class: 'btn btn-sm btn-outline-secondary', onclick: on, ...extra }, icon ? h('i', { class: 'bi ' + icon, 'aria-hidden': 'true' }) : null, icon ? ' ' : null, t(key));
  const fold = (key, open, id, ...kids) => h('details', { open, 'data-timing-sec': id }, h('summary', {}, h('span', {}, t(key)), h('i', { class: 'bi bi-chevron-right cti-caret', 'aria-hidden': 'true' })), ...kids);
  const guard = async (fn) => { try { return await fn(); } catch (e) { say.textContent = t('chip.timing.refused', { why: String(e.message || e.text || e) }); return undefined; } };
  const sel = (data, label, on) => { const s = h('select', { class: 'form-select form-select-sm cti-in', 'aria-label': label, 'data-timing': data, onchange: () => on(s.value) }); return s; };
  const fillSel = (s, names, value) => { s.replaceChildren(h('option', { value: '' }, '—'), ...names.map((n) => h('option', { value: n }, n))); s.value = names.includes(value) ? value : ''; };
  const pick = (re, cur) => (cur && st.names.includes(cur) ? cur : st.names.find((n) => re.test(n)) || '');

  const fSel = { v: sel('verilog', t('chip.timing.f.v'), (v) => { st.files.v = v; loadTops(); }), lib: sel('liberty', t('chip.timing.f.lib'), (v) => { st.files.lib = v; }), sdc: sel('sdc', t('chip.timing.f.sdc'), (v) => { st.files.sdc = v; }), spef: sel('spef', t('chip.timing.f.spef'), (v) => { st.files.spef = v; }) };
  const topSel = sel('top', t('chip.timing.top'), (v) => { st.top = v; });
  async function refreshFiles() {
    st.names = (await ctx.files.list()).map((f) => (typeof f === 'string' ? f : f.name));
    st.files.v = pick(/\.(v|sv)$/i, st.files.v); st.files.lib = pick(/\.lib$/i, st.files.lib); st.files.sdc = pick(/\.sdc$/i, st.files.sdc); st.files.spef = st.files.spef && st.names.includes(st.files.spef) ? st.files.spef : '';
    fillSel(fSel.v, st.names.filter((n) => /\.(v|sv)$/i.test(n)), st.files.v); fillSel(fSel.lib, st.names.filter((n) => /\.lib$/i.test(n)), st.files.lib); fillSel(fSel.sdc, st.names.filter((n) => /\.sdc$/i.test(n)), st.files.sdc); fillSel(fSel.spef, st.names.filter((n) => /\.spef$/i.test(n)), st.files.spef);
    await loadTops();
  }
  async function loadTops() {
    st.mods = []; if (!st.files.v) { fillSel(topSel, [], ''); return; }
    const r = parseVerilog((await ctx.files.read(st.files.v)) ?? '', { file: st.files.v }); st.mods = r.modules;
    const names = r.modules.map((m) => m.name); if (!names.includes(st.top)) st.top = names[names.length - 1] || ''; fillSel(topSel, names, st.top);
  }
  async function load() {
    if (!st.files.v || !st.files.lib) throw new Error(t('chip.timing.need'));
    const lib = readLiberty((await ctx.files.read(st.files.lib)) ?? ''); const libm = libertyModel(lib.tree ?? lib); if (!libm || !libm.cells.length) throw new Error(t('chip.timing.badlib'));
    const pr = parseVerilog((await ctx.files.read(st.files.v)) ?? '', { file: st.files.v }); const top = st.top || pr.modules[pr.modules.length - 1]?.name; if (!top) throw new Error(t('chip.timing.nomod'));
    const nl = buildNetlist(pr.modules, top, { cells: pinDirections(libm) });
    let cons = { clocks: [], inputDelays: [], outputDelays: [] }, notes = [];
    if (st.files.sdc) { const sr = readSdc((await ctx.files.read(st.files.sdc)) ?? ''); cons = constraintsFromSdc(sr.commands, { notes }); }
    const spef = st.files.spef ? readSpef((await ctx.files.read(st.files.spef)) ?? '').spef : null;
    Object.assign(st, { nl, libm, cons, spef, notes, top }); return st;
  }
  const num = (v, d = 3) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : v.toFixed(d));
  const resBox = h('div', { 'data-timing': 'result' }), pathBox = h('pre', { 'data-timing': 'paths' }), fixBox = h('div', { 'data-timing': 'closure' });
  function show(r) {
    const ok1 = r.wns !== null && r.wns >= 0, ok2 = r.whs === null || r.whs >= 0;
    resBox.replaceChildren(
      h('p', { class: 'cti-note cti-badge ' + (ok1 && ok2 ? 'cti-good' : 'cti-bad'), 'data-timing': 'verdict' }, ok1 && ok2 ? t('chip.timing.met') : t('chip.timing.violated')),
      h('table', {}, h('tbody', {}, ...[['wns', r.wns], ['tns', r.tns], ['whs', r.whs], ['ths', r.ths]].map(([k, v]) => h('tr', {}, h('td', {}, t('chip.timing.' + k)), h('td', { 'data-timing': k }, num(v, 3) + ' ns'))), h('tr', {}, h('td', {}, t('chip.timing.fmax')), h('td', { 'data-timing': 'fmax' }, r.fmaxMHz ? num(r.fmaxMHz, 1) + ' MHz' : '-')), h('tr', {}, h('td', {}, t('chip.timing.size')), h('td', {}, t('chip.timing.sizes', { cells: r.stats.cells, regs: r.stats.registers, gates: r.stats.gates, ends: r.stats.endpoints }))))),
      r.problems.length ? h('ul', { class: 'cti-note' }, ...r.problems.slice(0, 6).map((p) => h('li', {}, p.text))) : null,
      st.notes && st.notes.length ? h('p', { class: 'cti-muted' }, t('chip.timing.notes', { n: st.notes.length })) : null);
    pathBox.textContent = reportText(r, { title: st.top });
  }
  const check = () => guard(async () => {
    await load(); const t1 = performance.now(), r = analyze(st.nl, st.libm, st.cons, { spef: st.spef, top: 8 }); const ms = Math.round(performance.now() - t1);
    st.result = r; show(r); const name = (st.top || 'design') + '.timing.txt'; await ctx.files.write(name, reportText(r, { title: st.top }));
    ctx.problems?.set('timing', r.endpoints.filter((e) => e.slack < 0).slice(0, 200).map((e) => ({ code: 'timing.' + e.kind, severity: 'error', text: t('chip.timing.row', { kind: e.kind, name: e.name, slack: num(e.slack, 3) }) })));
    say.textContent = t('chip.timing.done', { ms, file: name }); return r;
  });
  const fix = () => guard(async () => {
    await load(); const r = closeTiming(st.nl, st.libm, st.cons, { spef: st.spef, maxSteps: 60 }); st.closure = r; st.result = r.after; show(r.after);
    fixBox.replaceChildren(h('p', { class: 'cti-note cti-badge ' + (r.closed ? 'cti-good' : 'cti-bad'), 'data-timing': 'closure-verdict' }, r.closed ? t('chip.timing.closed') : (r.changes.length ? t('chip.timing.better') : t('chip.timing.nochange'))),
      h('p', { class: 'cti-note' }, t('chip.timing.fixsum', { n: r.changes.length, before: num(r.before.wns, 3), after: num(r.after.wns, 3), area: r.areaDelta.toFixed(2) })),
      h('ul', { class: 'cti-note', 'data-timing': 'swaps' }, ...r.changes.slice(0, 40).map((c) => h('li', {}, c.cell + ': ' + c.from + ' to ' + c.to + ' (' + num(c.gain, 3) + ' ns)'))));
    if (r.changes.length) { const text = (await ctx.files.read(st.files.v)) ?? ''; let out = text; for (const c of r.changes) { const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); out = out.replace(new RegExp('\\b' + esc(c.from) + '(\\s+(?:#\\([^)]*\\)\\s*)?' + esc(c.cell) + '\\s*\\()'), c.to + '$1'); } const name = (st.top || 'design') + '.fixed.v'; await ctx.files.write(name, out); say.textContent = t('chip.timing.fixwrote', { file: name, n: r.changes.length }); } else say.textContent = t('chip.timing.fixnone');
    return r;
  });
  const f = (key, s) => h('label', {}, t(key), s);
  root.append(
    h('p', { class: 'cti-note', 'data-timing': 'honest' }, h('i', { class: 'bi bi-info-circle', 'aria-hidden': 'true' }), ' ', t('chip.timing.honest')),
    h('div', { class: 'cti-row' }, f('chip.timing.f.v', fSel.v), f('chip.timing.top', topSel), f('chip.timing.f.lib', fSel.lib), f('chip.timing.f.sdc', fSel.sdc), f('chip.timing.f.spef', fSel.spef), tbtn('bi-arrow-repeat', 'chip.timing.refresh', refreshFiles, { 'data-timing': 'refresh' })),
    h('div', { class: 'cti-row' }, tbtn('bi-stopwatch', 'chip.timing.check', check, { 'data-timing': 'check' }), tbtn('bi-wrench', 'chip.timing.fix', fix, { 'data-timing': 'fix' })), say,
    fold('chip.timing.result', true, 'result', resBox), fold('chip.timing.closure', true, 'closure', h('p', { class: 'cti-note cti-muted' }, t('chip.timing.closure.about')), fixBox), fold('chip.timing.paths', false, 'paths', pathBox));
  await refreshFiles();
  const handle = { st, check, fix, refresh: refreshFiles, load }; root._timing = handle; globalThis.ccChipTiming = handle;
  return { refresh: refreshFiles, destroy: () => { if (globalThis.ccChipTiming === handle) delete globalThis.ccChipTiming; } };
}

export function panels(ctx) {
  const w = words(ctx), title = w('chip.timing.title');
  return [{ id: 'chip-timing', title: title === 'chip.timing.title' ? 'Timing' : title, mount: (el, c) => mountTiming(el, c || ctx) }];
}

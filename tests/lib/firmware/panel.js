/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Firmware add-on's panel (0.12 EC.17), the same in every host. The only file of lib/firmware that touches a page, and
 * only inside mountPanel(). Text is always set as text, never as HTML. Every word a person reads is a `firmware.*` key of the add-on.
 *
 * 0.12 EC.17.2 added five sections (panel-ext.js): run-time error proof, C++ and Rust checks, debugger, certification material, embedded Linux.
 *
 * mountPanel(root, host) → { analysis(), setFiles(map), loadSample(), openMap(text), map(), readLog(text), build(), setGit(status, log), git(),
 *                            start(values), runStudio(kind), set(values), unmount() }
 * host = { t(key, vars), storage: { get, set }, download(name, data, type), problems?: { set(list) }, bridge (Studio's engines bridge or null),
 *          script: async () → Uint8Array (the run script, from the add-on's own files), notes?: [text], ownData?: { store } (0.12 EC.23, lib/owndata: the person's own rule wording;
 *          without it the "Your own data" block is left out) }
 * What needs no program works everywhere: the checks, the figures, the call graph, the memory map, reading a pasted build log or status
 * text, the project starts and the pipeline file. Building, flashing and asking git need Studio; in a browser the panel says so plainly.
 */
import { analyze, DEFAULT_LIMITS, isSource } from './analyze.js';
import { RULES, NOT_COVERED } from './misra.js';
import { parseBuildLog } from './buildlog.js';
import { parseMap } from './mapfile.js';
import { parseStatus, parseLastCommit } from './gitstate.js';
import { projectStart, pipelineFile, RTOS, CORES, PIPELINES, DEFAULTS as START } from './templates.js';
import { SAMPLE_FILES, SAMPLE_MAP } from './sample.js';
import * as run from './run.js';
import { zipStored } from '../chip/run/zip.js';
import { extSections } from './panel-ext.js';
import { isCpp, isRust } from './langchecks.js';
import { mountOwnData } from '../owndata/panel.js';
import { registerFirmwareFormats, TEXTS_FORMAT, ruleTextMap } from './owndata.js';

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}, text) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); if (text !== undefined) n.textContent = text; return n; };
const icon = (name) => el('i', { className: 'bi bi-' + name, 'aria-hidden': 'true' });   // i18n-ignore: CSS class / tool command
const CSS = `
.fw-panel{display:grid;grid-template-columns:minmax(0,1fr);gap:.5rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere}
.fw-panel p{white-space:normal;margin:.25rem 0}
.fw-panel details{border:1px solid var(--line,#7a8796);border-radius:4px;padding:0 .5rem}
.fw-panel details[open]{padding-bottom:.4rem}
.fw-panel summary{cursor:pointer;font-weight:600;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.35rem 0}
.fw-panel summary::-webkit-details-marker{display:none}
.fw-panel summary .fw-caret{transition:transform .12s;flex:none}
.fw-panel details[open]>summary .fw-caret{transform:rotate(90deg)}
.fw-panel summary .fw-count{font-weight:400;opacity:.8;margin-left:auto;font-size:.9em}
.fw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.fw-field{display:grid;gap:.1rem;min-width:0;align-content:start;margin:0}
.fw-field>span{font-size:.85em;opacity:.85}
.fw-wide{grid-column:1/-1}
.fw-panel input[type=text],.fw-panel input[type=number],.fw-panel select,.fw-panel textarea{width:100%;box-sizing:border-box;background:#fff;color:#111;border:1px solid #9aa5b1;border-radius:3px;padding:.2rem .3rem;font:inherit}
.fw-panel textarea{resize:vertical;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.85em}
.fw-note{margin:.2rem 0;font-size:.9em;opacity:.95}
.fw-warn{color:#b45309}
.fw-err{color:#b91c1c}
.fw-ok{color:#15803d}
.fw-table{width:100%;border-collapse:collapse;font-size:.88em}
.fw-table td,.fw-table th{text-align:left;padding:.14rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;font-weight:400}
.fw-table th{font-weight:600}
.fw-table .fw-num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.fw-scroll{max-height:18rem;overflow:auto}
.fw-row{display:flex;flex-wrap:wrap;gap:.35rem;margin:.35rem 0;align-items:center}
.fw-tag{display:inline-block;border-radius:999px;padding:0 .45rem;font-size:.78em;border:1px solid currentColor;white-space:nowrap}
.fw-x{border:0;background:none;color:inherit;padding:0 .2rem;line-height:1;opacity:.7;cursor:pointer}
.fw-x:hover{opacity:1}
.fw-bar{height:.9rem;background:rgba(128,128,128,.22);border-radius:3px;overflow:hidden;margin:.15rem 0}
.fw-bar>span{display:block;height:100%;background:#2f7fd8}
.fw-bar.fw-high>span{background:#c2410c}
.fw-graph{width:100%;height:auto;max-height:22rem;background:rgba(128,128,128,.08);border-radius:4px}
.fw-mono{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}
.fw-studio{border-left:3px solid #b45309;padding:.3rem .5rem;background:rgba(180,83,9,.08);border-radius:0 4px 4px 0}
`;
const fx = (v) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US') : '–');
const hex = (v) => (Number.isFinite(v) ? '0x' + v.toString(16).toUpperCase().padStart(8, '0') : '–');
export const bytesLabel = (n) => (!Number.isFinite(n) ? '–' : n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(n >= 10240 ? 0 : 1) + ' KB' : n + ' B');
const dec = new TextDecoder();

/** The call graph as a picture: functions in layers by how far they are from a function nothing calls; recursion in red. */
export function graphPicture(graph, label) {
  const nodes = graph.nodes, by = new Map(nodes.map((n) => [n.name, n])), level = new Map();
  const inCycle = new Set(graph.cycles.flat());
  const queue = graph.roots.length ? graph.roots.slice() : nodes.slice(0, 1).map((n) => n.name);
  for (const r of queue) level.set(r, 0);
  for (let i = 0; i < queue.length && i < 5000; i++) { const n = by.get(queue[i]); if (!n) continue; for (const c of n.callees) if (by.has(c) && !level.has(c)) { level.set(c, level.get(n.name) + 1); queue.push(c); } }
  for (const n of nodes) if (!level.has(n.name)) level.set(n.name, 0);
  const rows = []; for (const n of nodes) { const l = level.get(n.name); (rows[l] = rows[l] || []).push(n); }
  const W = 118, H = 22, GX = 10, GY = 30, widest = Math.max(1, ...rows.map((r) => (r ? r.length : 0)));
  const width = widest * (W + GX) + GX, height = rows.length * (H + GY) + GY;
  const pos = new Map();
  rows.forEach((r, li) => { if (!r) return; const off = (width - r.length * (W + GX) + GX) / 2; r.forEach((n, i) => pos.set(n.name, [off + i * (W + GX), GY / 2 + li * (H + GY)])); });
  const svg = sv('svg', { viewBox: `0 0 ${width} ${height}`, class: 'fw-graph', role: 'img', 'aria-label': label, preserveAspectRatio: 'xMidYMin meet' });
  const defs = sv('defs'), mk = sv('marker', { id: 'fw-arrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' });
  mk.append(sv('path', { d: 'M0,0 L8,4 L0,8 z', fill: 'currentColor' })); defs.append(mk); svg.append(defs);
  for (const e of graph.edges) {
    const a = pos.get(e.from), b = pos.get(e.to); if (!a || !b) continue;
    const red = inCycle.has(e.from) && inCycle.has(e.to), st = { fill: 'none', stroke: red ? '#b91c1c' : 'currentColor', 'stroke-width': red ? 1.6 : 1, 'stroke-opacity': red ? 1 : 0.55, 'marker-end': 'url(#fw-arrow)' };
    if (e.from === e.to) svg.append(sv('path', { d: `M${a[0] + W - 14},${a[1]} c 6,-16 26,-16 14,${H / 2}`, ...st }));
    else if (b[1] > a[1]) svg.append(sv('path', { d: `M${a[0] + W / 2},${a[1] + H} C${a[0] + W / 2},${a[1] + H + GY / 2} ${b[0] + W / 2},${b[1] - GY / 2} ${b[0] + W / 2},${b[1]}`, ...st }));
    else svg.append(sv('path', { d: `M${a[0] + W},${a[1] + H / 2} C${a[0] + W + 24},${a[1] + H / 2} ${b[0] + W + 24},${b[1] + H / 2} ${b[0] + W},${b[1] + H / 2}`, ...st }));
  }
  for (const n of nodes) {
    const [x, y] = pos.get(n.name), red = inCycle.has(n.name);
    svg.append(sv('rect', { x, y, width: W, height: H, rx: 4, fill: red ? 'rgba(185,28,28,.14)' : 'rgba(47,127,216,.14)', stroke: red ? '#b91c1c' : '#2f7fd8', 'stroke-width': 1 }));
    svg.append(sv('text', { x: x + W / 2, y: y + H / 2 + 4, 'font-size': 11, 'text-anchor': 'middle', fill: 'currentColor' }, n.name.length > 17 ? n.name.slice(0, 16) + '…' : n.name));
  }
  return svg;
}

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('fw-panel-css')) document.head.append(el('style', { id: 'fw-panel-css' }, CSS));
  const get = (k, d) => { try { const v = host.storage.get(k); return v === null || v === undefined ? d : v; } catch { return d; } };
  const put = (k, v) => { try { host.storage.set(k, v); } catch { /* storage is a convenience */ } };
  let files = {}, current = null, map = null, mapName = '', build = null, git = null, versions = null, busy = false;
  let opts = { limits: { ...DEFAULT_LIMITS }, projectDir: '', toolsDir: '', system: 'make', target: '', flash: 'none', image: 'build/firmware.elf', interfaceCfg: 'interface/stlink.cfg', targetCfg: 'target/stm32f4x.cfg', buildDir: 'build', ...get('opts', {}) };
  opts.limits = { ...DEFAULT_LIMITS, ...(opts.limits || {}) };
  let start = { ...START, flashSizeKb: START.flashSize / 1024, ramSizeKb: START.ramSize / 1024, flashOriginHex: '0x08000000', ramOriginHex: '0x20000000', ...get('start', {}) };
  const studio = () => !!host.bridge;
  // state of the EC.17.2 sections; lives here so a redraw keeps results and typed values
  const ext = { proof: { model: 'ilp32', charSigned: 'signed', ranges: '', result: null, rangeErrors: [], ...get('proof', {}) }, lang: null, debug: null, cert: { name: 'firmware', version: '0.1.0', owner: '', integrity: '', standard: 'generic', reqs: '', pack: null, ...get('cert', {}) }, linux: { system: 'yocto', name: 'motor', machine: 'qemuarm64', release: 'scarthgap', init: 'systemd', packages: '', ssh: 'yes', result: null, ...get('linux', {}) } };
  // Your own data (0.12 EC.23): the person's own rule wording, shown beside our rule number while a set is in use. Re-read from the store each time; nothing is shipped.
  let texts = null;   // { id, name, source, map } or null
  let ownBlock = null;
  if (host.ownData) {
    registerFirmwareFormats();
    ownBlock = mountOwnData({ t, store: host.ownData.store, format: TEXTS_FORMAT, help: t('firmware.od.texts.help'), download: host.download,
      onUse: (o) => { texts = { id: o.id, name: o.name, source: [o.source.title, o.source.edition].filter(Boolean).join(', '), map: ruleTextMap(o.text) }; put('texts', { id: o.id }); draw(); return t('firmware.od.texts.used', { name: o.name, n: Object.keys(texts.map).length }); } });
    const was = get('texts', null);
    if (was && was.id) host.ownData.store.open(was.id).then((o) => { texts = { id: o.id, name: o.name, source: [o.source.title, o.source.edition].filter(Boolean).join(', '), map: ruleTextMap(o.text) }; draw(); }).catch(() => { /* gone or no longer reads: findings read as before */ });
  }
  const ownNodes = () => (ownBlock ? [texts ? el('p', { className: 'fw-note', 'data-fw-texts': texts.id }, t('firmware.od.texts.inuse', { name: texts.name, src: texts.source || t('firmware.od.texts.nosrc') }), ' ', btn('texts-off', t('firmware.od.texts.off'), null, () => { texts = null; put('texts', null); draw(); })) : null, ownBlock.el] : []);
  const status = el('p', { className: 'fw-note', role: 'status', 'aria-live': 'polite' });
  const say = (text, cls = '') => { status.textContent = text || ''; status.className = 'fw-note ' + cls; };
  const table = (head, rows, cls = '') => el('table', { className: 'fw-table ' + cls }, head ? el('thead', {}, el('tr', {}, head.map((h) => el('th', { className: h && h.num ? 'fw-num' : '' }, h && h.text !== undefined ? h.text : h)))) : null,
    el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, r.cells.map((c) => el('td', { className: c && c.num ? 'fw-num' : c && c.mono ? 'fw-mono' : '' }, c && c.node ? c.node : c && c.text !== undefined ? c.text : c ?? ''))))));
  const btn = (id, label, ic, onclick, o = {}) => el('button', { type: 'button', className: 'btn btn-sm ' + (o.primary ? 'btn-primary' : 'btn-outline-secondary'), 'data-fw-act': id, onclick, disabled: o.disabled || false }, ic ? icon(ic) : null, ic ? ' ' : null, label);
  const tip = (node, text) => { node.setAttribute('data-bs-toggle', 'tooltip'); node.setAttribute('data-bs-title', text); node.setAttribute('aria-label', text); return node; };
  const tips = () => { try { const B = globalThis.bootstrap; if (B && B.Tooltip) for (const n of root.querySelectorAll('[data-bs-toggle="tooltip"]')) B.Tooltip.getOrCreateInstance(n); } catch { /* a page without the tooltip script still has the aria-label */ } };
  const pick = (accept, multiple, onFiles) => { const i = el('input', { type: 'file', accept, multiple, hidden: true }); i.onchange = () => { if (i.files && i.files.length) onFiles([...i.files]); i.value = ''; }; return i; };
  const field = (label, input, cls = '') => el('label', { className: 'fw-field ' + cls }, el('span', {}, label), input);
  const text = (id, value, onchange, o = {}) => { const i = el('input', { type: o.number ? 'number' : 'text', className: 'form-control form-control-sm', 'data-fw': id, spellcheck: 'false', autocomplete: 'off', placeholder: o.placeholder || null, min: o.min ?? null, step: o.number ? 'any' : null }); i.value = value ?? ''; i.onchange = () => onchange(i.value.trim()); return i; };
  const select = (id, value, choices, onchange) => { const s = el('select', { className: 'form-select form-select-sm', 'data-fw': id }, choices.map(([v, l]) => el('option', { value: v }, l))); s.value = value; s.onchange = () => onchange(s.value); return s; };
  const where = (file, line) => (file ? file + (line ? ':' + line : '') : '');
  const problemText = (p) => { const k = 'firmware.problem.' + p.code, s = t(k, p.vars || {}); return s === k ? p.code : s; };

  // ------------------------------------------------------------------------------------------------ the work
  function recheck() {
    const src = Object.fromEntries(Object.entries(files).filter(([n]) => isSource(n)));
    current = Object.keys(src).length ? analyze(src, { limits: opts.limits }) : null;
    pushProblems(); draw();
    return current;
  }
  function pushProblems() {
    if (!host.problems) return;
    const list = [];
    if (current) {
      for (const p of current.problems) if (p.severity === 'error') list.push({ code: 'firmware.' + p.code, part: p.file + ':' + p.line + ':' + p.code, severity: 'error', text: where(p.file, p.line) + ' ' + problemText(p), about: [] });
      for (const f of current.findings) list.push({ code: 'firmware.rule.' + f.rule, part: f.file + ':' + f.line + ':' + f.rule, severity: f.category === 'advisory' ? 'info' : 'warning', text: where(f.file, f.line) + ' ' + t('firmware.find.cite', { rule: f.rule }) + ' ' + t('firmware.find.' + f.rule.replace('.', '_'), f.vars), about: [] });
      for (const o of current.over) list.push({ code: 'firmware.over.' + o.what, part: o.file + ':' + o.fn + ':' + o.what, severity: 'warning', text: where(o.file, o.line) + ' ' + t('firmware.over.' + o.what, { fn: o.fn, value: o.value, limit: o.limit }), about: [] });
    }
    if (build) for (const p of build.problems) if (p.severity !== 'info') list.push({ code: p.code, part: p.id, severity: p.severity, text: where(p.file, p.line) + ' ' + p.text, about: [] });
    try { host.problems.set(list.slice(0, 500)); } catch { /* a build without Problems */ }
  }
  async function addFiles(list) {
    let n = 0;
    for (const f of list) { if (f.size > 4 * 1048576) { say(t('firmware.files.toobig', { name: f.name }), 'fw-warn'); continue; } const name = (f.webkitRelativePath || f.name).replace(/\\/g, '/'); files[name] = await f.text(); n++; }
    recheck(); say(t('firmware.files.added', { n }));
  }
  function readLog(textIn) { build = parseBuildLog(textIn); pushProblems(); draw(); return build; }
  function openMap(textIn, name = '') { map = parseMap(textIn); mapName = name; draw(); return map; }
  function setGit(statusText, logText = '') { git = { status: parseStatus(statusText), commit: parseLastCommit(logText) }; draw(); return git; }
  function openResult(bytes) {
    const r = run.resultOf(bytes);
    const v = run.parseVersions(r.files); if (Object.keys(v).length) versions = v;
    const logs = run.logsOf(r); if (r.record && r.record.steps.some((s) => /build|configure|flash/.test(s.label))) build = { ...parseBuildLog(logs), record: r.record };
    const mapFile = Object.keys(r.files).find((n) => /\.map$/i.test(n)); if (mapFile) { map = parseMap(dec.decode(r.files[mapFile])); mapName = mapFile.replace(/^project\//, ''); }
    if (r.files['out/git-status.txt']) git = { status: parseStatus(dec.decode(r.files['out/git-status.txt'])), commit: parseLastCommit(r.files['out/git-log.txt'] ? dec.decode(r.files['out/git-log.txt']) : '') };
    pushProblems(); draw();
    return r;
  }
  const stepsFor = (kind) => {
    if (kind === 'probe') return run.probeSteps();
    if (kind === 'git') return run.gitSteps();
    const b = run.buildSteps({ system: opts.system, target: opts.target, buildDir: opts.buildDir });
    return kind === 'flash' ? [...b, ...run.flashSteps({ tool: opts.flash === 'none' ? 'make' : opts.flash, image: opts.image, interfaceCfg: opts.interfaceCfg, targetCfg: opts.targetCfg })] : b;
  };
  async function packageFor(kind) {
    const script = await host.script();
    return run.makePackage({ files, steps: stepsFor(kind), collect: [opts.buildDir.replace(/\/?$/, '/'), 'build/'], projectDir: kind === 'probe' ? '' : opts.projectDir, toolsDir: opts.toolsDir, script });
  }
  async function runStudio(kind) {
    if (!studio()) { say(t('firmware.studio.needed'), 'fw-warn'); return null; }
    if (busy) return null;
    if ((kind === 'git' || kind === 'flash') && !opts.projectDir) { say(t('firmware.build.needdir'), 'fw-warn'); return null; }
    if (kind === 'build' && !opts.projectDir && !Object.keys(files).length) { say(t('firmware.build.nofiles'), 'fw-warn'); return null; }
    busy = true; draw(); say(t('firmware.run.start'));
    try {
      const runner = run.studioRunner(host.bridge, { name: t('firmware.name') });
      const r = await runner.run(await packageFor(kind), { onProgress: (p) => say(t('firmware.run.progress', { pct: Math.round(p * 100) })) });
      const zipped = zipStored({ ...r.files, 'cc-run.json': JSON.stringify(r.record) });
      busy = false; openResult(zipped);
      say(kind === 'probe' ? t('firmware.run.probed', { n: Object.keys(versions || {}).length }) : r.record && r.record.ok ? t('firmware.run.ok') : t('firmware.run.failed'), r.record && r.record.ok ? 'fw-ok' : 'fw-err');
      return r;
    } catch (e) {
      busy = false; draw();
      const k = 'firmware.run.err.' + ((e && e.code) || 'bridge'), s = t(k); say(s === k ? t('firmware.run.err.bridge') + ' ' + String((e && e.message) || e) : s, 'fw-err');
      return null;
    }
  }
  /** Any list of steps through Studio's runner (the debugger and the Linux build use it). `o.files` replaces the panel's files in the package (a generated project). */
  async function runSteps(steps, o = {}) {
    if (!studio()) { say(t('firmware.studio.needed'), 'fw-warn'); return null; }
    if (busy) return null;
    busy = true; draw(); say(t('firmware.run.start'));
    try {
      const runner = run.studioRunner(host.bridge, { name: t('firmware.name') });
      const script = await host.script();
      const pkg = run.makePackage({ files: o.files || files, steps, collect: o.collect || ['build/'], projectDir: o.files ? '' : opts.projectDir, toolsDir: opts.toolsDir, script });
      const r = await runner.run(pkg, { onProgress: (p) => say(t('firmware.run.progress', { pct: Math.round(p * 100) })) });
      busy = false; draw();
      say(r.record && r.record.ok ? t('firmware.run.ok') : t('firmware.run.failed'), r.record && r.record.ok ? 'fw-ok' : 'fw-err');
      return r;
    } catch (e) {
      busy = false; draw();
      const k = 'firmware.run.err.' + ((e && e.code) || 'bridge'), s2 = t(k); say(s2 === k ? t('firmware.run.err.bridge') + ' ' + String((e && e.message) || e) : s2, 'fw-err');
      return null;
    }
  }
  async function packageSteps(steps, o = {}) { const script = await host.script(); return run.makePackage({ files: o.files || files, steps, collect: o.collect || ['build/'], projectDir: o.files ? '' : opts.projectDir, toolsDir: opts.toolsDir, script }); }
  const startOptions = () => ({ rtos: start.rtos, name: start.name, core: start.core, board: start.board, pipeline: start.pipeline, flashOrigin: parseInt(start.flashOriginHex, 16), ramOrigin: parseInt(start.ramOriginHex, 16), flashSize: Number(start.flashSizeKb) * 1024, ramSize: Number(start.ramSizeKb) * 1024 });

  // ------------------------------------------------------------------------------------------------ the sections
  const open = new Set(get('open', ['files', 'checks']));
  const fold = (id, count, ...kids) => {
    const d = el('details', { open: open.has(id), 'data-fw-sec': id }, el('summary', {}, el('span', {}, t('firmware.sec.' + id)), count !== null && count !== undefined && count !== '' ? el('span', { className: 'fw-count' }, String(count)) : null, el('i', { className: 'bi bi-chevron-right fw-caret', 'aria-hidden': 'true' })), ...kids);
    d.addEventListener('toggle', () => { if (d.open) open.add(id); else open.delete(id); put('open', [...open]); });
    return d;
  };
  const studioNote = (key) => el('p', { className: 'fw-note fw-studio', 'data-fw-studio': '' }, icon('pc-display'), ' ', t(key));

  function secFiles() {
    const names = Object.keys(files).sort();
    const open_ = pick('.c,.h,.inc,.ld,.map,.txt,.cpp,.cc,.cxx,.hpp,.hh,.hxx,.rs,.md,.mk,.cmake,text/plain', true, addFiles);
    return fold('files', names.length || '',
      el('p', { className: 'fw-note' }, t('firmware.files.help')),
      el('div', { className: 'fw-row' }, open_, btn('open', t('firmware.files.open'), 'folder2-open', () => open_.click()), btn('sample', t('firmware.files.sample'), 'file-earmark-code', () => api.loadSample()), names.length ? btn('clear', t('firmware.files.clear'), 'x-lg', () => { files = {}; recheck(); say(''); }) : null),
      names.length ? el('div', { className: 'fw-scroll' }, table(null, names.map((n) => ({ cells: [{ text: n, mono: true }, { text: isSource(n) || isCpp(n) || isRust(n) ? t('firmware.files.lines', { n: files[n].split('\n').length }) : t('firmware.files.notc'), num: true },
        { node: tip(el('button', { type: 'button', className: 'fw-x', 'data-fw-remove': n, onclick: () => { delete files[n]; recheck(); } }, icon('x')), t('firmware.files.remove', { name: n })) }] })))) : el('p', { className: 'fw-note' }, t('firmware.files.none')));
  }

  function secChecks() {
    const kids = [el('p', { className: 'fw-note fw-warn', 'data-fw-notice': '' }, t('firmware.checks.notice'))];
    if (!current) return fold('checks', '', ...kids, el('p', { className: 'fw-note' }, t('firmware.checks.empty')), ...ownNodes(), rulesList());
    const c = current.counts;
    kids.push(el('p', { className: 'fw-note', 'data-fw-summary': '' }, t('firmware.checks.summary', { files: c.files, units: c.units, functions: c.functions, findings: c.findings, mandatory: c.byCategory.mandatory, required: c.byCategory.required, advisory: c.byCategory.advisory })));
    const errs = current.problems.filter((p) => p.severity === 'error'), alone = current.problems.filter((p) => p.code === 'unit.header_alone');
    if (errs.length) kids.push(el('h6', { className: 'fw-err' }, t('firmware.checks.unread')), table(null, errs.map((p) => ({ cls: 'fw-err', cells: [{ text: where(p.file, p.line), mono: true }, problemText(p)] }))), el('p', { className: 'fw-note fw-err' }, t('firmware.checks.unread.note')));
    if (current.findings.length) kids.push(el('div', { className: 'fw-scroll', 'data-fw-findings': '' }, table([t('firmware.col.where'), t('firmware.col.rule'), t('firmware.col.what')], current.findings.map((f) => ({ cells: [{ text: where(f.file, f.line), mono: true },
      { node: el('span', {}, el('span', { className: 'fw-tag ' + (f.category === 'advisory' ? '' : 'fw-warn'), 'data-fw-rule': f.rule }, f.rule), texts && texts.map[f.rule] ? el('small', { className: 'fw-note', 'data-fw-own-text': f.rule, style: 'display:block' }, texts.map[f.rule]) : null) }, t('firmware.find.' + f.rule.replace('.', '_'), f.vars)] })))));
    else if (!errs.length) kids.push(el('p', { className: 'fw-note fw-ok' }, t('firmware.checks.none')));
    kids.push(btn('findings-csv', t('firmware.checks.csv'), 'download', () => { host.download('firmware-findings.csv', findingsCsv(), 'text/csv'); say(t('firmware.saved', { name: 'firmware-findings.csv' })); }));
    const nh = current.notHandled;
    kids.push(el('h6', {}, t('firmware.checks.nh')), nh.length ? table(null, nh.map((n) => ({ cells: [{ text: where(n.file, n.line), mono: true }, t('firmware.nh.' + n.code, { detail: n.detail })] }))) : el('p', { className: 'fw-note' }, t('firmware.checks.nh.none')));
    if (current.assumed.length) kids.push(el('p', { className: 'fw-note fw-warn' }, t('firmware.checks.assumed', { names: current.assumed.slice(0, 20).join(', ') })));
    if (alone.length) kids.push(el('p', { className: 'fw-note' }, t('firmware.checks.alone', { names: alone.map((p) => p.file).join(', ') })));
    if (texts && current.findings.length) kids.push(el('p', { className: 'fw-note', 'data-fw-own-from': '' }, t('firmware.od.texts.from', { name: texts.name, src: texts.source || t('firmware.od.texts.nosrc') })));
    kids.push(...ownNodes(), rulesList());
    return fold('checks', c.findings, ...kids);
  }
  const csvCell = (s) => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function findingsCsv() {
    const rows = [[t('firmware.col.file'), t('firmware.col.line'), t('firmware.col.rule'), t('firmware.col.category'), t('firmware.col.what'), ...(texts ? [t('firmware.od.texts.col')] : [])]];
    for (const f of current ? current.findings : []) rows.push([f.file, f.line, f.rule, t('firmware.cat.' + f.category), t('firmware.find.' + f.rule.replace('.', '_'), f.vars), ...(texts ? [texts.map[f.rule] || ''] : [])]);
    return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n' + csvCell(t('firmware.checks.notice')) + '\n';
  }
  function rulesList() {
    const by = current ? current.counts.byRule : {};
    return el('details', { 'data-fw-sec': 'rules' }, el('summary', {}, el('span', {}, t('firmware.rules.title', { n: RULES.length })), el('i', { className: 'bi bi-chevron-right fw-caret', 'aria-hidden': 'true' })),
      el('p', { className: 'fw-note fw-warn' }, t('firmware.rules.read')),
      table([t('firmware.col.rule'), t('firmware.col.category'), t('firmware.col.looks'), { text: t('firmware.col.found'), num: true }], RULES.map((r) => ({ cells: [{ text: r.rule, mono: true }, t('firmware.cat.' + r.category), t(r.key), { text: by[r.rule] ? String(by[r.rule]) : current ? '0' : '', num: true }] }))),
      el('h6', {}, t('firmware.rules.notcovered')), el('ul', {}, NOT_COVERED.map((n) => el('li', {}, t(n.key)))));
  }

  function secFigures() {
    if (!current || !current.functions.length) return fold('figures', '', el('p', { className: 'fw-note' }, t('firmware.figures.empty')));
    const L = opts.limits, g = current.graph;
    const lim = (k) => field(t('firmware.limit.' + k), text('limit-' + k, L[k], (v) => { const n = Math.max(0, Math.floor(Number(v) || 0)); opts.limits = { ...opts.limits, [k]: n }; put('opts', opts); recheck(); }, { number: true, min: 0 }));
    const cell = (f, k) => ({ text: String(f[k]), num: true });
    const rows = current.functions.slice().sort((a, b) => b.complexity - a.complexity || a.name.localeCompare(b.name)).map((f) => ({ cls: ['complexity', 'nesting', 'length'].some((k) => L[k] > 0 && f[k] > L[k]) ? 'fw-warn' : '', cells: [{ text: f.name, mono: true }, { text: where(f.file, f.line), mono: true }, cell(f, 'complexity'), cell(f, 'nesting'), cell(f, 'length'), { text: String(f.calls.length + f.indirect), num: true }] }));
    return fold('figures', current.functions.length,
      el('p', { className: 'fw-note' }, t('firmware.figures.help')),
      el('div', { className: 'fw-grid' }, lim('complexity'), lim('nesting'), lim('length')),
      current.over.length ? el('p', { className: 'fw-note fw-warn', 'data-fw-over': '' }, t('firmware.figures.over', { n: current.over.length })) : el('p', { className: 'fw-note fw-ok' }, t('firmware.figures.within')),
      el('div', { className: 'fw-scroll', 'data-fw-functions': '' }, table([t('firmware.col.function'), t('firmware.col.where'), { text: t('firmware.col.complexity'), num: true }, { text: t('firmware.col.nesting'), num: true }, { text: t('firmware.col.length'), num: true }, { text: t('firmware.col.calls'), num: true }], rows)),
      el('h6', {}, t('firmware.graph.title')),
      graphPicture(g, t('firmware.graph.title')),
      el('p', { className: 'fw-note ' + (g.cycles.length ? 'fw-warn' : ''), 'data-fw-cycles': '' }, g.cycles.length ? t('firmware.graph.cycles', { n: g.cycles.length, list: g.cycles.map((c) => c.join(', ')).join('; ') }) : t('firmware.graph.nocycles')),
      g.external.length ? el('p', { className: 'fw-note' }, t('firmware.graph.external', { list: g.external.slice(0, 40).join(', ') })) : null,
      el('p', { className: 'fw-note' }, g.indirect ? t('firmware.graph.indirect', { n: g.indirect }) : t('firmware.graph.noindirect')),
      btn('figures-csv', t('firmware.figures.csv'), 'download', () => { host.download('firmware-figures.csv', [[t('firmware.col.function'), t('firmware.col.file'), t('firmware.col.line'), t('firmware.col.complexity'), t('firmware.col.nesting'), t('firmware.col.length'), t('firmware.col.callees')], ...current.functions.map((f) => [f.name, f.file, f.line, f.complexity, f.nesting, f.length, [...new Set(f.calls)].join(' ')])].map((r) => r.map(csvCell).join(',')).join('\n') + '\n', 'text/csv'); say(t('firmware.saved', { name: 'firmware-figures.csv' })); }));
  }

  function secMap() {
    const open_ = pick('.map,.txt,text/plain', false, async (l) => { const m = openMap(await l[0].text(), l[0].name); say(m.ok ? t('firmware.map.read', { name: l[0].name }) : t('firmware.map.bad.' + m.why), m.ok ? '' : 'fw-err'); });
    const kids = [el('p', { className: 'fw-note' }, t('firmware.map.help')), el('div', { className: 'fw-row' }, open_, btn('map-open', t('firmware.map.open'), 'folder2-open', () => open_.click()), btn('map-sample', t('firmware.map.sample'), 'file-earmark-text', () => { openMap(SAMPLE_MAP, 'demo.map'); open.add('map'); draw(); say(t('firmware.map.read', { name: 'demo.map' })); }))];
    if (!map) return fold('map', '', ...kids);
    if (!map.ok) return fold('map', '', ...kids, el('p', { className: 'fw-note fw-err', 'data-fw-map-bad': '' }, t('firmware.map.bad.' + map.why)));
    kids.push(el('p', { className: 'fw-note fw-mono' }, mapName));
    if (map.regions.length) for (const r of map.regions) kids.push(el('div', { 'data-fw-region': r.name },
      el('div', { className: 'fw-row', style: 'justify-content:space-between;margin-bottom:0' }, el('strong', {}, r.name + ' '), el('span', { className: 'fw-note' }, t('firmware.map.region', { used: bytesLabel(r.used), length: bytesLabel(r.length), free: bytesLabel(r.free), pct: r.percent.toFixed(1), origin: hex(r.origin), attrs: r.attrs || '–' }))),
      el('div', { className: 'fw-bar' + (r.percent > 90 ? ' fw-high' : ''), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(r.percent), 'aria-label': r.name }, el('span', { style: 'width:' + Math.min(100, Math.max(r.used > 0 ? 0.5 : 0, r.percent)).toFixed(2) + '%' }))));
    else kids.push(el('p', { className: 'fw-note fw-warn' }, t('firmware.map.noregions')));
    const secs = map.sections.filter((s) => s.alloc && s.size > 0);
    kids.push(el('h6', {}, t('firmware.map.sections')), el('div', { className: 'fw-scroll', 'data-fw-sections': '' }, table([t('firmware.col.section'), t('firmware.col.address'), { text: t('firmware.col.size'), num: true }, t('firmware.col.region')], secs.map((s) => ({ cells: [{ text: s.name, mono: true }, { text: hex(s.address), mono: true }, { text: fx(s.size), num: true }, s.region + (s.loadRegion ? ' + ' + t('firmware.map.startvalues', { region: s.loadRegion }) : '')] })))));
    kids.push(el('h6', {}, t('firmware.map.objects')), el('div', { className: 'fw-scroll', 'data-fw-objects': '' }, table([t('firmware.col.object'), { text: t('firmware.col.size'), num: true }, t('firmware.col.in')], map.objects.slice(0, 40).map((o) => ({ cells: [{ text: o.file === '*fill*' ? t('firmware.map.fill') : o.file, mono: o.file !== '*fill*' }, { text: fx(o.size), num: true }, Object.entries(o.bySection).map(([k, v]) => k + ' ' + fx(v)).join(', ')] })))));
    const dbg = map.sections.filter((s) => !s.alloc && s.size > 0).reduce((a, s) => a + s.size, 0);
    kids.push(el('p', { className: 'fw-note' }, t('firmware.map.notes', { debug: bytesLabel(dbg), discarded: map.discarded.length, symbols: map.symbols.length })), el('p', { className: 'fw-note fw-warn' }, t('firmware.map.limit')));
    return fold('map', map.regions.length ? map.regions.map((r) => r.name + ' ' + r.percent.toFixed(0) + '%').join(' · ') : '', ...kids);
  }

  function secBuild() {
    const on = studio(), set = (k) => (v) => { opts[k] = v; put('opts', opts); draw(); };
    const logBox = el('textarea', { rows: 4, 'data-fw': 'log', placeholder: t('firmware.build.paste.ph'), spellcheck: 'false' });
    const openRes = pick('.zip,application/zip', false, async (l) => { try { openResult(new Uint8Array(await l[0].arrayBuffer())); say(t('firmware.build.result.read')); } catch { say(t('firmware.build.result.bad'), 'fw-err'); } });
    const kids = [
      on ? el('p', { className: 'fw-note fw-ok', 'data-fw-studio-on': '' }, t('firmware.studio.on')) : studioNote('firmware.build.studio'),
      el('div', { className: 'fw-grid' },
        field(t('firmware.build.dir'), text('projectDir', opts.projectDir, set('projectDir'), { placeholder: '/home/me/blinky' }), 'fw-wide'),
        field(t('firmware.build.tools'), text('toolsDir', opts.toolsDir, set('toolsDir'), { placeholder: t('firmware.build.tools.ph') }), 'fw-wide'),
        field(t('firmware.build.system'), select('system', opts.system, [['make', 'make'], ['cmake', 'CMake']], set('system'))),
        field(t('firmware.build.target'), text('target', opts.target, set('target'), { placeholder: 'all' })),
        opts.system === 'cmake' ? field(t('firmware.build.builddir'), text('buildDir', opts.buildDir, set('buildDir'))) : null,
        field(t('firmware.flash.tool'), select('flash', opts.flash, [['none', t('firmware.flash.none')], ['make', t('firmware.flash.make')], ['openocd', 'OpenOCD'], ['pyocd', 'pyOCD'], ['st-flash', 'st-flash'], ['dfu-util', 'dfu-util'], ['west', 'west flash']], set('flash'))),   // i18n-ignore: CSS class / tool command
        opts.flash !== 'none' && opts.flash !== 'make' && opts.flash !== 'west' ? field(t('firmware.flash.image'), text('image', opts.image, set('image'))) : null,
        opts.flash === 'openocd' ? field(t('firmware.flash.interface'), text('interfaceCfg', opts.interfaceCfg, set('interfaceCfg'))) : null,
        opts.flash === 'openocd' ? field(t('firmware.flash.targetcfg'), text('targetCfg', opts.targetCfg, set('targetCfg'))) : null),
      el('p', { className: 'fw-note' }, t(opts.projectDir ? 'firmware.build.where.dir' : 'firmware.build.where.files')),
      el('div', { className: 'fw-row' },
        btn('probe', t('firmware.build.probe'), 'search', () => runStudio('probe'), { disabled: !on || busy }),
        btn('build', t('firmware.build.run'), 'hammer', () => runStudio('build'), { disabled: !on || busy, primary: on }),
        opts.flash !== 'none' ? btn('flash', t('firmware.build.flash'), 'lightning-charge', () => runStudio('flash'), { disabled: !on || busy }) : null,
        btn('package', t('firmware.build.package'), 'file-zip', async () => { try { host.download('firmware-run.zip', await packageFor(opts.flash !== 'none' ? 'flash' : 'build'), 'application/zip'); say(t('firmware.build.package.done')); } catch (e) { say(String((e && e.message) || e), 'fw-err'); } }),
        openRes, btn('result', t('firmware.build.result'), 'folder2-open', () => openRes.click())),
      el('p', { className: 'fw-note fw-warn' }, t('firmware.build.trust')),
      opts.flash !== 'none' ? el('p', { className: 'fw-note fw-warn' }, t('firmware.flash.untested')) : null,
    ];
    if (versions) kids.push(el('h6', {}, t('firmware.build.programs')), table(null, Object.keys(run.TOOLS).map((id) => ({ cls: versions[id] ? '' : 'fw-warn', cells: [{ text: id, mono: true }, versions[id] || t('firmware.build.notfound'), run.TOOLS[id].ranByUs ? t('firmware.build.ranbyus') : t('firmware.build.notranbyus')] }))));
    kids.push(el('h6', {}, t('firmware.build.paste')), el('p', { className: 'fw-note' }, t('firmware.build.paste.help')), logBox, el('div', { className: 'fw-row' }, btn('log', t('firmware.build.read'), 'list-check', () => { const b = readLog(logBox.value); open.add('build'); say(t('firmware.build.readn', { errors: b.counts.error, warnings: b.counts.warning })); })));
    if (build) {
      kids.push(el('p', { className: 'fw-note ' + (build.counts.error ? 'fw-err' : 'fw-ok'), 'data-fw-build': '' }, t('firmware.build.summary', { errors: build.counts.error, warnings: build.counts.warning, lines: build.lines })));
      if (build.record) kids.push(table(null, build.record.steps.map((s) => ({ cls: s.code ? 'fw-err' : '', cells: [{ text: s.tool + ' ' + s.args.join(' '), mono: true }, s.code === 0 ? t('firmware.step.ok', { s: (s.ms / 1000).toFixed(1) }) : s.code === 127 ? t('firmware.build.notfound') : t('firmware.step.code', { code: s.code })] }))));
      if (build.problems.length) kids.push(el('div', { className: 'fw-scroll', 'data-fw-build-problems': '' }, table([t('firmware.col.where'), t('firmware.col.kind'), t('firmware.col.what')], build.problems.map((p) => ({ cls: p.severity === 'error' ? 'fw-err' : p.severity === 'warning' ? 'fw-warn' : '', cells: [{ text: where(p.file, p.line), mono: true }, t('firmware.sev.' + p.severity), p.text + (p.flag ? ' [' + p.flag + ']' : '')] })))));
    }
    return fold('build', build ? t('firmware.build.count', { errors: build.counts.error, warnings: build.counts.warning }) : '', ...kids);
  }

  function secStart() {
    const set = (k) => (v) => { start[k] = v; put('start', start); draw(); };
    const res = projectStart(startOptions()), names = Object.keys(res.files).sort();
    return fold('start', '',
      el('p', { className: 'fw-note' }, t('firmware.start.help')),
      el('div', { className: 'fw-grid' },
        field(t('firmware.start.rtos'), select('rtos', start.rtos, RTOS.map((r) => [r, t('firmware.start.rtos.' + r)]), set('rtos'))),
        field(t('firmware.start.name'), text('name', start.name, set('name'))),
        start.rtos === 'zephyr' ? field(t('firmware.start.board'), text('board', start.board, set('board')), 'fw-wide') : null,
        start.rtos !== 'zephyr' ? field(t('firmware.start.core'), select('core', start.core, Object.keys(CORES).map((c) => [c, c]), set('core'))) : null,
        start.rtos !== 'zephyr' ? field(t('firmware.start.flashOrigin'), text('flashOriginHex', start.flashOriginHex, set('flashOriginHex'))) : null,
        start.rtos !== 'zephyr' ? field(t('firmware.start.flashSize'), text('flashSizeKb', start.flashSizeKb, set('flashSizeKb'), { number: true, min: 1 })) : null,
        start.rtos !== 'zephyr' ? field(t('firmware.start.ramOrigin'), text('ramOriginHex', start.ramOriginHex, set('ramOriginHex'))) : null,
        start.rtos !== 'zephyr' ? field(t('firmware.start.ramSize'), text('ramSizeKb', start.ramSizeKb, set('ramSizeKb'), { number: true, min: 1 })) : null,
        field(t('firmware.start.pipeline'), select('pipeline', start.pipeline, PIPELINES.map((p) => [p, t('firmware.pipeline.' + p)]), set('pipeline')))),
      res.problems.length ? el('p', { className: 'fw-note fw-err', 'data-fw-start-problems': '' }, res.problems.map((p) => t('firmware.start.bad.' + p.why, { field: t('firmware.start.' + p.field) })).join(' ')) : null,
      el('p', { className: 'fw-note fw-mono', 'data-fw-start-files': '' }, names.join('  ')),
      ...res.notes.map((k) => el('p', { className: 'fw-note fw-warn' }, t(k))),
      el('div', { className: 'fw-row' },
        btn('start-zip', t('firmware.start.save'), 'file-zip', () => { const name = res.options.name + '-' + res.options.rtos + '.zip'; host.download(name, zipStored(Object.fromEntries(Object.entries(res.files).map(([k, v]) => [res.options.name + '/' + k, v]))), 'application/zip'); say(t('firmware.saved', { name })); }),
        btn('start-check', t('firmware.start.check'), 'list-check', () => { files = { ...res.files }; open.add('checks'); open.add('files'); recheck(); say(t('firmware.start.checked')); })));
  }

  function secVcs() {
    const on = studio(), box = el('textarea', { rows: 3, 'data-fw': 'git', placeholder: '# branch.oid …', spellcheck: 'false' });
    const kids = [
      on ? null : studioNote('firmware.vcs.studio'),
      el('div', { className: 'fw-row' }, btn('git', t('firmware.vcs.read'), 'git', () => runStudio('git'), { disabled: !on || busy })),
      el('p', { className: 'fw-note' }, t('firmware.vcs.paste.help')), el('p', { className: 'fw-note fw-mono' }, 'git status --porcelain=v2 --branch'), box,
      el('div', { className: 'fw-row' }, btn('git-paste', t('firmware.vcs.paste'), 'list-check', () => { const g = setGit(box.value); open.add('vcs'); say(g.status.ok ? t('firmware.vcs.readok') : t('firmware.vcs.bad.' + g.status.why), g.status.ok ? '' : 'fw-err'); })),
    ];
    if (git) {
      const s = git.status;
      if (!s.ok) kids.push(el('p', { className: 'fw-note fw-err', 'data-fw-git': '' }, t('firmware.vcs.bad.' + s.why)));
      else {
        kids.push(el('p', { className: 'fw-note ' + (s.clean ? 'fw-ok' : 'fw-warn'), 'data-fw-git': '' }, t(s.clean ? 'firmware.vcs.clean' : 'firmware.vcs.dirty', { branch: s.detached ? t('firmware.vcs.detached') : s.branch, staged: s.staged.length, changed: s.changed.length, untracked: s.untracked.length, conflicts: s.conflicts.length })));
        const rows = [[t('firmware.vcs.commit'), s.initial ? t('firmware.vcs.initial') : s.oid.slice(0, 8) + (git.commit.ok ? ' · ' + git.commit.subject + ' · ' + git.commit.author + ' · ' + git.commit.date : '')]];
        if (s.upstream) rows.push([t('firmware.vcs.upstream'), s.upstream + ' · ' + t('firmware.vcs.ab', { ahead: s.ahead, behind: s.behind })]);
        for (const [k, list] of [['staged', s.staged.map((x) => x.path)], ['changed', s.changed.map((x) => x.path)], ['untracked', s.untracked], ['conflicts', s.conflicts]]) if (list.length) rows.push([t('firmware.vcs.' + k), list.slice(0, 30).join(', ') + (list.length > 30 ? ' …' : '')]);
        kids.push(table(null, rows.map((r) => ({ cells: [r[0], { text: r[1], mono: true }] }))));
      }
    }
    const p = pipelineFile({ rtos: start.rtos, pipeline: start.pipeline, name: start.name, board: start.board });
    kids.push(el('h6', {}, t('firmware.pipeline.title')), el('p', { className: 'fw-note' }, t('firmware.pipeline.help', { path: p.path })),
      el('div', { className: 'fw-row' }, btn('pipeline', t('firmware.pipeline.save'), 'download', () => { const name = p.path.split('/').pop(); host.download(name, p.text, 'text/yaml'); say(t('firmware.pipeline.saved', { name, path: p.path })); })),
      el('p', { className: 'fw-note fw-warn' }, t('firmware.pipeline.untested')));
    return fold('vcs', git && git.status.ok ? (git.status.detached ? t('firmware.vcs.detached') : git.status.branch) : '', ...kids);
  }

  const X = { el, icon, t, host, ext, fold, btn, field, text, select, table, say, draw: () => draw(), where, studio, studioNote, csvCell: (s) => csvCell(s), put, open, runSteps, packageSteps,
    files: () => ({ ...files }), addFiles: (m) => { Object.assign(files, m); recheck(); }, busy: () => busy, git: () => git, current: () => current, versions: () => versions };
  const E = extSections(X);

  function draw() {
    const keep = root.querySelector('[data-fw="log"]'), keepLog = keep ? keep.value : '', keepGit = root.querySelector('[data-fw="git"]') ? root.querySelector('[data-fw="git"]').value : '';
    const rulesOpen = !!root.querySelector('[data-fw-sec="rules"][open]');
    root.replaceChildren(el('div', { className: 'fw-panel' },
      el('p', { className: 'fw-note fw-warn' }, t('firmware.notice')),
      ...(host.notes || []).map((n) => el('p', { className: 'fw-note' }, n)),
      secFiles(), secChecks(), E.proof(), E.lang(), secFigures(), E.debug(), secMap(), secBuild(), secStart(), E.cert(), E.linux(), secVcs(), status));
    if (keepLog) root.querySelector('[data-fw="log"]').value = keepLog;
    if (keepGit) root.querySelector('[data-fw="git"]').value = keepGit;
    if (rulesOpen) root.querySelector('[data-fw-sec="rules"]').open = true;
    tips();
  }

  const api = {
    analysis: () => current, files: () => ({ ...files }), map: () => map, build: () => build, git: () => git, studio,
    setFiles(m) { files = { ...m }; return recheck(); },
    loadSample() { files = { ...SAMPLE_FILES }; open.add('checks'); open.add('figures'); const r = recheck(); say(t('firmware.files.sampled', { n: Object.keys(files).length })); return r; },
    openMap, readLog, setGit, openResult, runStudio, packageFor, runSteps,
    proof: () => ext.proof.result, langResult: () => ext.lang, cert: () => ext.cert.pack, linux: () => ext.linux.result,
    start(values) { if (values) { start = { ...start, ...values }; put('start', start); draw(); } return projectStart(startOptions()); },
    set(values) { opts = { ...opts, ...values, limits: { ...opts.limits, ...(values.limits || {}) } }; put('opts', opts); return recheck(); },
    openSection(id, on = true) { if (on) open.add(id); else open.delete(id); draw(); },
    unmount() { try { host.problems && host.problems.set([]); } catch { /* gone already */ } if (ownBlock) ownBlock.destroy(); document.getElementById('fw-panel-css')?.remove(); },
  };
  draw();
  return api;
}

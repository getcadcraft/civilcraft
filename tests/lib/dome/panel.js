/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the dome generator's panel (0.11 DOME.1), the same in every host. The only file of lib/dome that touches a page, and only inside
 * mountPanel(). Text is always set as text, never as HTML.
 *
 * host.planPlace? (0.12.1 DOME.19) = the host's own plan as a surface for the placement tool (placepanel.js says its shape)
 * mountPanel(root, host) → { openSteps(opts?) (0.12.1 DOME.17: the step-by-step window, stepwindow.js; opts { title?, step? }; host.said(message) hears what placing from it said), result() (the current design), refresh(), set(values: always in millimetres, MPa, kPa, whatever the units shown),
 *   setSpec(id), unmount() }. What a person types is in the units picked (units.js); what is stored and handed to the engine is always SI.
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), problems?: { set(list) },
 *          actions: [{ id, label, run(result) → text to show | Promise }], notes?: [text], position?: bool,
 *          options?: [{ id, label, title? }] (0.12 DOME.11: ticks beside the buttons, kept in host.storage 'opt-<id>', handed to every action as result.hostOptions[id]),
 *          onResult?(result, { pending }) (0.12 DOME.11: called after every build; pending = a fine build is still to come, so a host that acts on it waits) }
 * The spec packs on offer are whatever side add-ons registered (spec.js registerSpec; event 'cc-dome-specs').
 */
import { design, needsFree, cleanDome, resolve } from './index.js';
import { startWorker } from './startworker.js';   // 0.12 DOME.32: direct worker -> blob bootstrap -> page, for all three workers
import { reviveResult } from './plainresult.js';   // 0.12 DOME.32 (speed): the fine build comes back from a worker as plain data
import { GOVERNED, DEFAULTS, DEFAULT_OPENINGS, SHAPES, OPENING_KINDS, OPENING_HEADS, OPENING_SIDES, OPENING_FILLS, MAX_OPENINGS, MAX_FLOORS, PLANS, MAX_JOINED, FLOOR_SUPPORTS, TOP_CEILINGS, BASES, UNITS, FACTORS, PART_ENDS, partOpenLimits } from './model.js';
import { END_KINDS } from './porch-limits.js';   // 0.12 DOME.16
import { porchAsked } from './porch.js';
import { fieldUnit, toShown, fromShown, shown, tidy } from './units.js';
import { openingBendingBlocks } from './opening-bending.js';
import { registeredSpecs, citation, SPEC_EVENT, unfactoredWhy } from './spec.js';
import { sheetEnts, extent } from './drawings.js';
import { reportCsv } from './report.js';
import { FORCE_FIELDS, THERMAL_FIELDS, STEEL_E_START } from './forcesin.js';
import { snowPatternShare } from './patterns.js';
import { floorsEvery } from './floors.js';
import { forcesBlocks } from './forcespanel.js';
import { toIfc } from './ifcout.js';
import { BAR_MATS, BAR_UP, barScheduleCsv, HOOK_CHOICES, HOOK_SELECT_FIELDS, unpackRebar } from './rebar.js';
import { SPRAY_FIELDS, SPRAY_START, sprayCsv } from './spray.js';
import { barsBlocks, sprayBlocks } from './rebarpanel.js';
import { fileToBinder } from './binder.js';   // 0.12 DOME.7 (hosts-finish): the report and the drawings as pages of the project report binder
import { mountShellPanel } from './fe3panel.js';   // 0.12 DOME.11 (fe3): the shell analysis, on demand
import { mountPreview } from './preview3d.js';   // 0.12 DOME.7 (hosts-finish): the 3D preview, in every host
import { makeHistory } from './history.js';   // 0.12 FX.575: Undo and Redo of the input, the same in every host
import { mountStepWindow } from './stepwindow.js';   // 0.12.1 DOME.17: the same boxes as steps in a large window
import { shortOf, capital } from './picturelabels.js';
import { mountLabels } from './placepanel.js';   // 0.12.1 FX.577: labels in screen pixels, measures on hover
import { mountPlaceTool } from './placepanel.js';   // 0.12.1 DOME.19: entries and awnings put on the shell by pointing
import { planEnts } from './drawings.js';
import { mountRampsPanel } from './rampspanel.js';   // 0.12 DOME.11 (ramps): raised floors, steps and ramps
import { mountOwnSpec } from './specpanel.js';   // 0.12.1 DOME.6 (regs2): "Your own spec", typed or loaded from a file
import { reviewFile } from './review.js';
import { mountPitfallsPanel } from './pitfallspanel.js';   // 0.12.1 DOME.13 (pitfalls): the design checks, services and places for later
import { applyPatch } from './pitfalls.js';
import { archFor, ARCH_FRAME_START } from './openings.js';
import { buildingRecord, servicesCsv } from './record.js';   // 0.12.1 DOME.6 (regs2): the review file for an engineer

const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'className') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (v !== false && v !== null && v !== undefined) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}
const sv = (name, attrs = {}) => { const n = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };
const CSS = `
.dome-panel{display:grid;padding:0 .5rem;box-sizing:border-box;grid-template-columns:minmax(0,1fr);gap:.6rem;font-size:.9em;min-width:0;max-width:100%;overflow-wrap:anywhere;white-space:normal}
.dome-panel p{white-space:normal;margin:.2rem 0}
.dome-panel details{padding:.3rem 0}
.dome-panel summary{cursor:pointer;font-weight:600}
.dome-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.35rem .6rem;margin:.4rem 0}
.dome-field{display:grid;gap:.1rem;min-width:0;align-content:start}
.dome-field span{font-size:.85em;opacity:.85}
.dome-field input,.dome-field select,.dome-open input,.dome-open select{width:100%;box-sizing:border-box}
.dome-field small{font-size:.75em;opacity:.8}
.dome-note{margin:.2rem 0;font-size:.85em;opacity:.9}
.dome-warn{color:#b45309}
.dome-err{color:#b91c1c}
.dome-table{width:100%;border-collapse:collapse;font-size:.85em;table-layout:fixed}
.dome-table td,.dome-table th{text-align:left;padding:.12rem .3rem;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;white-space:normal;overflow-wrap:anywhere}
.dome-table.dome-num td,.dome-table.dome-num th{text-align:right;overflow-wrap:normal;word-break:normal;padding-left:.15rem;padding-right:.15rem}
.dome-table.dome-num th{font-size:.9em;font-weight:600}
.dome-scroll{overflow-x:auto;max-width:100%}
.dome-table.dome-wide{table-layout:auto;min-width:36rem;white-space:nowrap}
.dome-table.dome-wide td,.dome-table.dome-wide th{white-space:nowrap}
.dome-pic{width:100%;height:auto;max-height:26rem;background:rgba(128,128,128,.08);border-radius:4px}
.dome-big{width:96vw;height:92vh;max-width:none;max-height:none;padding:.5rem;border:1px solid var(--line,#7a8796);border-radius:6px}
.dome-big[open]{display:grid;grid-template-rows:auto minmax(0,1fr);gap:.4rem}
.dome-big-bar{display:flex;flex-wrap:wrap;gap:.4rem;align-items:center}.dome-big-bar span{flex:1 1 12rem;font-size:.85em;opacity:.85}
.dome-big-view{overflow:auto;min-height:0}.dome-big-view .dome-pic{max-height:none;width:100%;height:100%}
.dome-row{display:flex;flex-wrap:wrap;gap:.4rem;margin:.3rem 0}
.dome-open{display:grid;grid-template-columns:repeat(auto-fit,minmax(4.6rem,1fr));gap:.25rem;align-items:end;margin:.25rem 0;padding:.15rem;border-radius:4px}
.dome-open[data-selected]{outline:2px solid var(--action,#1d5fd1);background:rgba(29,95,209,.08)}
.dome-open-btns{display:flex;gap:.1rem;align-items:end;justify-content:flex-end}
.dome-part-sketch{color:#444}.dome-part-sketch svg{display:block;margin:.3rem 0}
.dome-open label{display:grid;gap:.1rem;min-width:0;font-size:.8em}
.dome-open button{border:0;background:none;color:inherit;font-size:1em;line-height:1;padding:.25rem .3rem;cursor:pointer;opacity:.7}
.dome-open button:hover{opacity:1}
.dome-more{grid-column:1/-1;border:0;padding:0}
.dome-more>summary{list-style:none;display:flex;justify-content:space-between;align-items:center;font-weight:500;font-size:.85em;padding:.1rem 0}
.dome-more>summary::-webkit-details-marker{display:none}
.dome-more>summary::after{content:'\\25B8';opacity:.8}
.dome-more[open]>summary::after{content:'\\25BE'}
.dome-more-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(9rem,1fr));gap:.25rem;align-items:end;margin:.2rem 0 .4rem}
.dome-floor{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.25rem;align-items:end;margin:.35rem 0;padding-bottom:.35rem;border-bottom:1px solid rgba(128,128,128,.25)}
.dome-undobar{display:inline-flex;gap:.25rem;margin-left:.25rem}
.dome-undobar button{min-width:2rem}
.dome-floor .dome-floor-head{grid-column:1/-1;display:flex;align-items:baseline;gap:.5rem;min-width:0}
.dome-floor .dome-floor-head small{opacity:.8;flex:1;min-width:0;overflow-wrap:anywhere}
.dome-floor .dome-floor-head .dome-floor-x{margin-left:auto}
.dome-floor label{display:grid;gap:.1rem;min-width:0;font-size:.8em}
.dome-floor .dome-hole{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.25rem}
.dome-floor label span{overflow-wrap:anywhere;line-height:1.15}
.dome-floor input{min-width:0;width:100%;box-sizing:border-box}
.dome-floor .dome-hole small{grid-column:1/-1;opacity:.8}
.dome-floor button{border:0;background:none;color:inherit;font-size:1em;line-height:1;padding:.25rem .3rem;cursor:pointer;opacity:.7}
.dome-floor button:hover{opacity:1}
.dome-plat{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,8.2rem),1fr));gap:.3rem .5rem;align-items:end;margin:.4rem 0;padding:.35rem 0 .5rem;border-bottom:1px solid rgba(128,128,128,.25);position:relative}
.dome-plat>.dome-plat-title{grid-column:1/-1;font-weight:600;padding-right:1.6rem}.dome-plat label{display:grid;gap:.1rem;min-width:0;font-size:.8em}.dome-plat label span{overflow-wrap:anywhere;line-height:1.15}
.dome-plat input,.dome-plat select{width:100%;box-sizing:border-box;min-width:0}
.dome-plat .dome-downs{grid-column:1/-1;display:grid;gap:.5rem;border-left:3px solid rgba(217,115,26,.55);padding-left:.5rem}.dome-down{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,8.2rem),1fr));gap:.3rem .5rem;align-items:end;position:relative;padding-top:.3rem;border-top:1px dashed rgba(128,128,128,.4)}
.dome-x{position:absolute;top:.1rem;right:.1rem}
.dome-plat .btn-line{justify-self:start}
.dome-plat>.dome-plat-title,.dome-plat .dome-downs,.dome-plat .dome-span,.dome-down .dome-span{grid-column:1/-1}.dome-plat .dome-span{min-width:0}.dome-plat .dome-span span{overflow-wrap:anywhere}
.dome-offers{display:grid;gap:.4rem;margin:.4rem 0;min-width:0}.dome-offer{border:1px solid rgba(128,128,128,.4);border-radius:4px;padding:.3rem .45rem;min-width:0;overflow-wrap:anywhere}.dome-offer .btn-line{max-width:100%;white-space:normal;text-align:left}
.dome-ramps .btn-line,.dome-ramps .dome-row button{max-width:100%;white-space:normal;text-align:left}
.dome-check{display:flex;gap:.4rem;align-items:center;width:fit-content;max-width:100%;margin:.3rem 0;font-size:.9em}
.dome-field[hidden],.dome-check[hidden]{display:none}
.dome-finding{margin:.3rem 0;padding:.25rem .45rem;border-left:3px solid rgba(128,128,128,.35)}
.dome-finding[data-level=look]{border-left-color:#b45309}.dome-finding[data-level=act]{border-left-color:#b91c1c}
.dome-finding strong.dome-warn{color:#b45309}.dome-finding strong.dome-err{color:#b91c1c}
.dome-group h4{margin:.5rem 0 .2rem;font-size:.95em}
`;
const LAYER_INK = { 'DOME-SHELL': 'currentColor', 'DOME-SKIN': '#c9a400', 'DOME-BASE': '#8a8f98', 'DOME-OPENING': '#d04a3a', 'DOME-CLEAR': '#2f8fd8', 'DOME-TEXT': 'currentColor', 'DOME-DIMS': '#2e7d32', 'DOME-FLOOR': '#8a4fc0', 'DOME-RAMP': '#d9731a', 'DOME-FURNITURE': '#2e9e8f', 'DOME-LATER': '#7a7a7a' };
const DASHED = new Set(['DOME-FURNITURE', 'DOME-LATER']);

/** The plan and section as a picture (y up in the drawing, down on the screen). */
export function picture(ents, system = 'metric') {
  const labels = [], measures = [], hits = [];   // 0.12.1 FX.577: the words are drawn in screen pixels by picturelabels.js, the measures show on hover
  const b = extent(ents), w = Math.max(1, b[2] - b[0]), h = Math.max(1, b[3] - b[1]), pad = Math.max(w, h) * 0.04, lw = Math.max(w, h) / 500;
  const svg = sv('svg', { viewBox: `${b[0] - pad} ${-(b[3] + pad)} ${w + 2 * pad} ${h + 2 * pad}`, class: 'dome-pic', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  for (const e of ents) {
    const ink = LAYER_INK[e.layer] || 'currentColor', pen = { fill: 'none', stroke: ink, 'stroke-width': lw, ...(DASHED.has(e.layer) ? { 'stroke-dasharray': lw * 8 + ' ' + lw * 6 } : {}) };
    if (e.type === 'poly') svg.append(sv(e.closed ? 'polygon' : 'polyline', { points: e.pts.map((p) => p[0].toFixed(1) + ',' + (-p[1]).toFixed(1)).join(' '), ...pen }));
    else if (e.type === 'line') svg.append(sv('line', { x1: e.a[0], y1: -e.a[1], x2: e.b[0], y2: -e.b[1], stroke: ink, 'stroke-width': lw, ...(DASHED.has(e.layer) ? { 'stroke-dasharray': lw * 8 + ' ' + lw * 6 } : {}) }));
    else if (e.type === 'circle') svg.append(sv('circle', { cx: e.c[0], cy: -e.c[1], r: e.r, ...pen, ...(e.layer === 'DOME-CLEAR' || e.layer === 'DOME-BASE' ? { 'stroke-dasharray': lw * 12 + ' ' + lw * 8 } : {}) }));
    else if (e.type === 'arc') {
      const p0 = [e.c[0] + e.r * Math.cos(e.a0), -(e.c[1] + e.r * Math.sin(e.a0))], p1 = [e.c[0] + e.r * Math.cos(e.a1), -(e.c[1] + e.r * Math.sin(e.a1))];
      svg.append(sv('path', { d: `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A${e.r} ${e.r} 0 ${e.a1 - e.a0 > Math.PI ? 1 : 0} 0 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`, ...pen }));
    } else if (e.type === 'text') {
      const sh = e.short !== undefined ? e.short : shortOf(e.s);
      if (sh === '') measures.push({ x: e.at[0], y: -e.at[1], s: e.s }); else labels.push({ x: e.at[0], y: -e.at[1], text: capital(sh), tip: e.tip || (sh !== e.s ? e.s : ''), ha: e.ha });
    }
    else if (e.type === 'dim') {
      const len = e.rot === 90 ? Math.abs(e.p2[1] - e.p1[1]) : Math.abs(e.p2[0] - e.p1[0]);
      const a = e.rot === 90 ? [e.loc[0], e.p1[1]] : [e.p1[0], e.loc[1]], c = e.rot === 90 ? [e.loc[0], e.p2[1]] : [e.p2[0], e.loc[1]];
      svg.append(sv('line', { x1: a[0], y1: -a[1], x2: c[0], y2: -c[1], stroke: ink, 'stroke-width': lw }));
      const dv = shown(len, 'mm', system);
      hits.push({ pts: [[a[0], -a[1]], [c[0], -c[1]]], tip: system === 'imperial' ? (dv.value / 12).toFixed(2) + ' ft' : (len / 1000).toFixed(2) + ' m' });
    }
  }
  // a measure with no label of its own goes into the tip of the label nearest to it
  for (const m of measures) {
    let best = null, bd = Infinity;
    for (const l of labels) { const d = Math.hypot(l.x - m.x, l.y - m.y); if (d < bd) { bd = d; best = l; } }
    if (best) best.tip = (best.tip || best.text) + ' · ' + m.s; else labels.push({ x: m.x, y: m.y, text: m.s.split(' ')[0], tip: m.s, ha: 'center' });
  }
  if (labels.length || hits.length) svg.domeLabels = mountLabels(svg, labels, hits);
  return svg;
}

const SECTIONS = [
  ['shape', ['name', 'units', 'shape', 'plan', 'diameter', 'width', 'straight', 'torusWidth', 'height', 'stem']],
  ['shell', ['shell', 'thicken', 'concreteMPa', 'cover', 'coverEarth', 'rebarRatio', 'barDia', 'barSpacing', 'waste']],
  ['skin', ['foam', 'membrane']],
  ['base', ['footingWidth', 'footingDepth', 'slab', 'baseFix']],
  ['loads', ['density', 'finishLoad', 'snow', 'wind', 'seismic', 'modulus', 'poisson', 'knockdown', 'steelStress', 'headroom']],
  ['factors', FACTORS],
  ['long', FORCE_FIELDS],
  ['thermal', THERMAL_FIELDS],
  ['bars', ['barMats', 'barUpRule', 'barStock', 'barLapDia', 'barRingCount', 'barRingDia', 'barTieDia', 'barTieSpacing', 'barDowelDia', 'barDowelSpacing', 'barDowelFoot', 'barDowelUp', 'barBend', 'barHookExt', ...HOOK_SELECT_FIELDS]],
  ['spray', SPRAY_FIELDS],
];
const CHOICES = { shape: [...SHAPES, 'partring'], torusEnd1: END_KINDS, torusEnd2: END_KINDS, plan: PLANS, torusEnds: PART_ENDS, baseFix: BASES, units: UNITS, floorSupport: FLOOR_SUPPORTS, topCeiling: TOP_CEILINGS, barMats: BAR_MATS, barUpRule: BAR_UP, ...Object.fromEntries(HOOK_SELECT_FIELDS.map((k) => [k, HOOK_CHOICES])) };
const OPEN_FIELDS = ['az', 'width', 'height', 'sill'];
/** 0.12 (openings): the boxes of an opening's "More" fold, in order: [field, kind] (kind: a choice list or a length). */
const OPEN_MORE = [['head', OPENING_HEADS], ['rise'], ['sides', OPENING_SIDES], ['entry'], ['entryThick'], ['hood'], ['hoodThick'], ['fill', OPENING_FILLS], ['fillWidth'], ['fillHeight']];
const FLOOR_FIELDS = ['level', 'thickness', 'load'], HOLE_FIELDS = ['holeWidth', 'holeLength', 'holeAz', 'holeOffset'];
const fx = (v, dp = 2) => (Number.isFinite(v) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: dp }) : '–');

export function mountPanel(root, host) {
  const t = host.t;
  if (!document.getElementById('dome-panel-css')) document.head.append(el('style', { id: 'dome-panel-css' }, CSS));
  let raw = {}; try { raw = host.storage.get('dome') || {}; } catch { raw = {}; }
  // 0.12.1 DOME.13 (pitfalls): "New openings: arched and framed" (on by default, remembered). A brand new dome made here starts with an arched, framed door; a saved design is never touched,
  // and cleanDome's own defaults are not changed (an arched head and the frame figures are the starting figures of ours, not from a standard)
  let newArched = true; try { newArched = host.storage.get('newArched') !== false; } catch { newArched = true; }
  if (newArched && !Object.keys(raw).length) {
    raw = { openings: [{ kind: 'door', az: 0, width: 1000, height: 2100, sill: 0, ...archFor(1000, 2100) }], frameWidth: ARCH_FRAME_START.frameWidth, frameExtra: ARCH_FRAME_START.frameExtra };
    try { host.storage.set('dome', raw); } catch { /* storage is a convenience */ }
  }
  let specId = ''; try { specId = host.storage.get('spec') || ''; } catch { specId = ''; }
  let current = null;
  const inputs = new Map(), hints = new Map();
  const status = el('p', { className: 'dome-note', role: 'status' });
  const spec = () => registeredSpecs().find((s) => s.id === specId) || null;
  const sys = () => (raw.units === 'imperial' ? 'imperial' : 'metric');
  /** A result with its unit, in the system asked. */
  const U = (v, unit, dp = 2) => { const x = shown(v, unit, sys()); return fx(x.value, dp) + ' ' + x.unit; };
  // 0.12 FX.575 (lane wizard): every save of the input is a step of the history (history.js: one entry per box, a box changed again within a moment is the same entry); Undo / Redo put the saved
  // input back and draw the boxes again. Ctrl+Z / Ctrl+Y (Cmd on a Mac) work while the step window is open or the focus is in this panel, never while the person is part-way through typing in a
  // box (the browser undoes that typing first); with the window closed and the focus elsewhere BimCraft's own Undo is untouched.
  const hist = makeHistory();
  const snap = () => JSON.stringify({ raw, spec: specId });
  hist.reset(snap());
  let restoring = false;
  const save = () => { try { host.storage.set('dome', raw); host.storage.set('spec', specId); } catch { /* storage is a convenience */ } if (!restoring) { hist.record(snap()); syncBars(); } };

  const field = (k) => {
    let input;
    if (CHOICES[k]) input = el('select', { className: 'field-cc',  'data-dome': k }, CHOICES[k].map((c) => el('option', { value: c }, t('dome.opt.' + (HOOK_SELECT_FIELDS.includes(k) ? 'barHook' : k) + '.' + c))));
    else if (k === 'name') input = el('input', { className: 'field-cc',  type: 'text', 'data-dome': k, maxlength: 80 });
    else input = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome': k });
    const text = CHOICES[k] || k === 'name';
    const v = k === 'shape' ? shapeShown() : raw[k] ?? (k in DEFAULTS ? DEFAULTS[k] : k === 'barMats' ? 'one' : k === 'barUpRule' ? 'steepest' : k === 'torusEnd1' || k === 'torusEnd2' ? 'interior' : '');
    input.value = v === null || v === undefined || v === '' ? '' : text ? String(v) : tidy(toShown(k, Number(v), sys()));   // an empty box stays empty (DOME.7: the new boxes have no default)
    input.onchange = () => {
      const s = input.value.trim();
      const wasRing = raw.shape === 'torus';
      if (k === 'shape') chooseShape(s);   // 0.12 DOME.16: "Partial ring" is a choice of its own in the list (kept as before: shape torus + torusOpen)
      else if (s === '') delete raw[k]; else raw[k] = text ? s : fromShown(k, Number(s), sys());
      if (k === 'shape') flatRing(wasRing);
      save();
      if (k === 'units') { render(); return; }
      if (k === 'torusEnds') { try { drawOpenings(); } catch { /* drawn on the next refresh */ } }   // 0.12 DOME.34 (ring2): the openings' Face box offers End wall 1 / 2 only with flat walls
      refresh();
    };
    inputs.set(k, input);
    const hint = el('small', {}); hints.set(k, hint);
    const unit = text ? '' : fieldUnit(k, sys(), t('dome.unit.' + k));
    return el('label', { className: 'dome-field' }, el('span', {}, t('dome.f.' + k) + (unit ? ' (' + unit + ')' : '')), input, hint);
  };

  // ---- the openings: a short list of rows
  const openBox = el('div', { 'data-dome-openings': '' }), openNote = el('div'), moreOpen = new Set();
  const openings = () => (Array.isArray(raw.openings) ? raw.openings : DEFAULT_OPENINGS.map((o) => ({ ...o })));
  // 0.12.1 (finish): choosing the ring shape quietly gives its openings flat heads and no frame (a ring makes neither), with one plain line; leaving the ring clears the line.
  // Only on the choice itself, never on every refresh: what a person types afterwards is theirs and the engine's own remark still speaks if it cannot be made.
  const ringNote = el('p', { className: 'dome-note', 'data-dome-ring-flat': '' }); ringNote.hidden = true;
  function flatRing(wasRing) {
    if (raw.shape !== 'torus') { ringNote.textContent = ''; ringNote.hidden = true; return false; }
    if (wasRing) return false;
    // 0.12 DOME.34 (ring2): a ring now makes arched and segmental heads and frames (ringarch.js), so they stay; straight sides, entries, hoods and doors or windows are still not made on its curved face
    const PLAIN = ['entry', 'entryThick', 'hood', 'hoodThick', 'fillWidth', 'fillHeight'];
    let changed = false;
    if (Array.isArray(raw.openings)) raw.openings = raw.openings.map((o) => {
      if (!(o.sides || o.fill || PLAIN.some((k) => o[k] > 0))) return o;
      changed = true; const n = { ...o }; delete n.sides; delete n.fill; for (const k of PLAIN) delete n[k]; return n;
    });
    ringNote.textContent = changed ? t('dome.ring.flat') : ''; ringNote.hidden = !changed;
    if (changed) { try { for (const k of ['frameWidth', 'frameExtra']) { const i = inputs.get(k); if (i) i.value = ''; } drawOpenings(); } catch { /* drawn on the next refresh */ } }
    return changed;
  }
  const setOpenings = (list) => { raw.openings = list; save(); drawOpenings(); refresh(); };
  const editingNow = () => { try { return placeTool.editing; } catch { return null; } };   // placeTool is made further down (FX.576: the opening being moved)
  function drawOpenings() {
    const list = openings();
    // 0.12.1 (finish): read the folds as they are NOW, not as the (late) toggle events last said: a change made while the page is still busy with a build used to close the fold being edited
    for (const dt of openBox.querySelectorAll('details[data-dome-more]')) { const k = Number(dt.getAttribute('data-dome-more')); if (dt.open) moreOpen.add(k); else moreOpen.delete(k); }
    openBox.replaceChildren(...list.map((o, i) => {
      const kind = el('select', { className: 'field-cc',  'data-dome-open': i + '.kind', 'aria-label': t('dome.o.kind') }, OPENING_KINDS.map((c) => el('option', { value: c }, t('dome.opt.kind.' + c))));
      kind.value = OPENING_KINDS.includes(o.kind) ? o.kind : 'door';
      kind.onchange = () => { const next = openings().map((x) => ({ ...x })); next[i].kind = kind.value; if (kind.value === 'door') next[i].sill = 0; else if (!(next[i].sill > 0)) next[i].sill = 900; setOpenings(next); };
      const num = (f) => {
        const input = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome-open': i + '.' + f });
        input.value = o[f] === undefined || o[f] === null ? '' : f === 'az' ? String(o[f]) : tidy(toShown(f, Number(o[f]), sys()));
        input.disabled = f === 'sill' && kind.value === 'door';
        input.onchange = () => { const next = openings().map((x) => ({ ...x })); const v = input.value.trim() === '' ? 0 : f === 'az' ? Number(input.value) : fromShown(f, Number(input.value), sys()); if (OPEN_FIELDS.includes(f)) next[i][f] = v; else if (v > 0) next[i][f] = v; else delete next[i][f]; setOpenings(next); };
        return el('label', {}, el('span', {}, t('dome.o.' + f) + ' (' + (f === 'az' ? '°' : fieldUnit(f, sys(), 'mm')) + ')'), input);
      };
      const drop = el('button', { type: 'button', 'data-dome-open': i + '.remove', title: t('dome.o.remove'), 'aria-label': t('dome.o.remove'), onclick: () => setOpenings(openings().filter((_, j) => j !== i)) }, '×');
      // the More fold (caret at the right: closed points right, open points down): head, rise, sides, entry, hood, door or window
      const choice = (f, list) => {
        const sel = el('select', { className: 'field-cc',  'data-dome-open': i + '.' + f, 'aria-label': t('dome.o.' + f) }, list.map((c) => el('option', { value: c }, t('dome.opt.' + f + '.' + c))));
        sel.value = list.includes(o[f]) ? o[f] : list[0];
        if (f === 'sides' && o.entry > 0) { sel.value = 'parallel'; sel.disabled = true; }   // an entry is always a tunnel with parallel sides
        sel.onchange = () => { const next = openings().map((x) => ({ ...x })); if (sel.value === list[0]) delete next[i][f]; else next[i][f] = sel.value; setOpenings(next); };
        return el('label', {}, el('span', {}, t('dome.o.' + f)), sel);
      };
      const more = el('details', { className: 'dome-more', 'data-dome-more': String(i), open: moreOpen.has(i) },
        el('summary', {}, t('dome.o.more')),
        el('div', { className: 'dome-more-grid' }, ...OPEN_MORE.map(([f, list]) => {
          const box = list ? choice(f, list) : num(f);
          if (f === 'rise') { const inp = box.querySelector('input'); inp.disabled = o.head !== 'segment'; inp.placeholder = t('dome.o.auto'); }
          if (f === 'fillWidth' || f === 'fillHeight') box.querySelector('input').placeholder = t('dome.o.auto');
          if (f === 'entryThick' || f === 'hoodThick') box.querySelector('input').placeholder = t('dome.o.auto');
          return box;
        })),
        el('label', { className: 'dome-check' }, (() => { const cb = el('input', { type: 'checkbox', 'data-dome-open': i + '.later' }); cb.checked = o.later === true; cb.onchange = () => { const next = openings().map((x) => ({ ...x })); if (cb.checked) next[i].later = true; else delete next[i].later; setOpenings(next); }; return cb; })(), el('span', {}, t('dome.o.later'))),
        el('p', { className: 'dome-note' }, t('dome.o.laterhelp')),
        el('p', { className: 'dome-note' }, t('dome.o.morehelp')));
      more.addEventListener('toggle', () => { if (more.open) moreOpen.add(i); else moreOpen.delete(i); });
      // 0.12.1 (partial ring): which face of a ring the opening is on (the outer wall or the courtyard wall)
      const faceSel = el('select', { className: 'field-cc',  'data-dome-open': i + '.face', 'aria-label': t('dome.o.face') }, [...['outer', 'inner'], ...(raw.shape === 'torus' && Number(raw.torusOpen) > 0 && raw.torusEnds === 'wall' ? ['end1', 'end2'] : [])].map((c) => el('option', { value: c }, t('dome.opt.face.' + c))));   // 0.12 DOME.34: end1 / end2 = a door or window in a flat end wall
      faceSel.value = o.end === 1 || o.end === 2 ? 'end' + o.end : o.face === 'inner' ? 'inner' : 'outer';
      faceSel.onchange = () => { const next = openings().map((x) => ({ ...x })); delete next[i].face; delete next[i].end; delete next[i].endOff; if (faceSel.value === 'inner') next[i].face = 'inner'; else if (/^end[12]$/.test(faceSel.value)) next[i].end = Number(faceSel.value.slice(3)); setOpenings(next); };
      const faceLab = el('label', { 'data-dome-open-face': '' }, el('span', {}, t('dome.o.face')), faceSel); faceLab.hidden = raw.shape !== 'torus';
      // 0.12 DOME.26: the floor the opening stands on (its sill is measured from that floor's top); 0 = the dome's own floor
      const nFloors = Math.max(floors().length, Number(o.level) > 0 ? Number(o.level) : 0), levelSel = el('select', { className: 'field-cc',  'data-dome-open': i + '.level', 'aria-label': t('dome.o.level') }, [0, ...Array.from({ length: nFloors }, (_, k) => k + 1)].map((c) => el('option', { value: String(c) }, c === 0 ? t('dome.o.level.0') : t('dome.o.level.n', { n: c }))));
      levelSel.value = String(Number(o.level) > 0 ? Number(o.level) : 0);
      levelSel.onchange = () => { const next = openings().map((x) => ({ ...x })); if (Number(levelSel.value) > 0) next[i].level = Number(levelSel.value); else delete next[i].level; setOpenings(next); };
      // 0.12 DOME.34: where along a flat end wall the opening sits: from the wall's middle, + toward the outer wall of the ring, - toward the courtyard (feet-inches or metric as the dome); empty = the middle
      const offInput = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome-open': i + '.endOff', 'aria-label': t('dome.o.endOff') });
      offInput.value = o.endOff ? tidy(toShown('endOff', Number(o.endOff), sys())) : '';
      offInput.onchange = () => { const next = openings().map((x) => ({ ...x })); const v = offInput.value.trim() === '' ? 0 : fromShown('endOff', Number(offInput.value), sys()); if (Number.isFinite(v) && v !== 0) next[i].endOff = v; else delete next[i].endOff; setOpenings(next); };
      const offLab = el('label', { 'data-dome-open-endoff': '' }, el('span', {}, t('dome.o.endOff') + ' (' + fieldUnit('endOff', sys(), 'mm') + ')'), offInput); offLab.hidden = !(o.end === 1 || o.end === 2);
      const levelLab = el('label', { 'data-dome-open-level': '' }, el('span', {}, t('dome.o.level')), levelSel);
      // 0.12.1 FX.576: pick an opening up again: the same click-and-drag tool as when it was placed
      const move = el('button', { type: 'button', className: 'dome-open-move', 'data-dome-open': i + '.move', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('dome.o.move', { n: i + 1 }), 'aria-label': t('dome.o.move', { n: i + 1 }), onclick: () => placeTool.startEdit(i) }, el('i', { className: 'bi bi-arrows-move', 'aria-hidden': 'true' }));
      host.tooltip ? host.tooltip(move) : (() => { try { const B = window.bootstrap; if (B && B.Tooltip) B.Tooltip.getOrCreateInstance(move); } catch { /* a host without Bootstrap's tooltips */ } })();
      return el('div', { className: 'dome-open', 'data-dome-open-row': String(i + 1), ...(editingNow() === i ? { 'data-selected': '' } : {}) }, el('label', {}, el('span', {}, t('dome.o.kind') + ' ' + (i + 1)), kind), levelLab, ...OPEN_FIELDS.map(num), faceLab, offLab, el('span', { className: 'dome-open-btns' }, move, drop), more);
    }));
  }
  const addOpening = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-opening', onclick: () => {
    const list = openings().map((x) => ({ ...x }));
    if (list.length >= MAX_OPENINGS) return;
    const az = list.length ? (Math.max(...list.map((o) => Number(o.az) || 0)) + 90) % 360 : 0;
    const arched = newArched;   // 0.12 DOME.34 (ring2): a ring's openings are arched by default too
    const fresh = { kind: 'window', az, width: 1200, height: 1200, sill: 900, ...(arched ? archFor(1200, 1200) : {}) };
    // an arched opening goes with a frame: when the frame figures are both empty or 0 they take the starting figures (ours, not from a standard)
    if (arched && !(Number(raw.frameWidth) > 0 && Number(raw.frameExtra) > 0)) { raw.frameWidth = ARCH_FRAME_START.frameWidth; raw.frameExtra = ARCH_FRAME_START.frameExtra; const f1 = inputs.get('frameWidth'), f2 = inputs.get('frameExtra'); if (f1) f1.value = tidy(toShown('frameWidth', raw.frameWidth, sys())); if (f2) f2.value = tidy(toShown('frameExtra', raw.frameExtra, sys())); }
    setOpenings([...list, fresh]);
  } }, t('dome.o.add'));
  const archBox = el('input', { type: 'checkbox', 'data-dome': 'newArched' });
  archBox.checked = newArched;
  archBox.onchange = () => { newArched = archBox.checked; try { host.storage.set('newArched', newArched); } catch { /* storage is a convenience */ } };
  const archRow = el('label', { className: 'dome-check' }, archBox, el('span', {}, t('dome.o.newarched')));

  // ---- the floors inside: a short list of rows (level, slab, load, and an optional stair hole)
  const floorBox = el('div', { 'data-dome-floors': '' }), floorNote = el('div');
  const floors = () => (Array.isArray(raw.floors) ? raw.floors : []);
  // a box that is being left must never be removed under the browser (it would fire its change again, inside the redraw): editing a box changes the data and the
  // result but leaves the list's boxes where they are; only adding, removing and a change of units redraw the list
  const setFloors = (list, redraw = true) => { raw.floors = list; save(); if (redraw) drawFloors(); else relabelFloors(); refresh(); };
  const holeOf = (f) => f.hole || {};
  /** A button with a Bootstrap tooltip (never a native title); the step window makes its own inside the dialog (stepwindow.js tooltips). */
  const tipBtn = (b, text) => { b.setAttribute('data-bs-toggle', 'tooltip'); b.setAttribute('data-bs-title', text); b.setAttribute('aria-label', text); try { const B = window.bootstrap; if (B && B.Tooltip) B.Tooltip.getOrCreateInstance(b); } catch { /* a host without Bootstrap's tooltips */ } return b; };
  /** FX.574: a floor's name is its place in the list by height (Dome floor 2, 3 ...; the dome's own floor is 1): after a level is typed the names and tops are written again in place, the boxes stay where they are. */
  const floorName = (list, i) => t('dome.bim.levelname', { n: list.filter((x, j) => Number(x.level) < Number(list[i].level) || (Number(x.level) === Number(list[i].level) && j < i)).length + 2 });
  function relabelFloors() {
    const list = floors();
    list.forEach((f, i) => {
      const name = floorName(list, i), head = floorBox.querySelector('[data-dome-floor-head="' + i + '"]');
      if (!head) return;
      head.querySelector('[data-dome-floor-name]').textContent = name;
      head.querySelector('small').textContent = t('dome.fl.top', { top: U(Number(f.level) || 0, 'mm') });
      const x = head.querySelector('.dome-floor-x'); x.setAttribute('aria-label', t('dome.fl.remove.named', { name })); x.setAttribute('data-bs-title', t('dome.fl.remove.named', { name })); try { window.bootstrap?.Tooltip?.getInstance(x)?.setContent({ '.tooltip-inner': t('dome.fl.remove.named', { name }) }); } catch { /* no tooltip yet */ }
      const hole = head.parentNode.querySelector('.dome-hole small'); if (hole) hole.textContent = name + ': ' + t('dome.fl.hole');
    });
  }
  // ---- Undo / Redo (FX.575): the buttons exist twice at most, one in the side panel and one in the step window's header; both read the one history
  const bars = new Set();
  function syncBars() { for (const b of bars) { b.undo.disabled = !hist.canUndo(); b.redo.disabled = !hist.canRedo(); } }
  function makeBar() {
    const undo = tipBtn(el('button', { type: 'button', className: 'btn-line dome-undo', 'data-dome-act': 'undo', onclick: () => undoNow() }, el('i', { className: 'bi bi-arrow-counterclockwise', 'aria-hidden': 'true' })), t('dome.undo')),
      redo = tipBtn(el('button', { type: 'button', className: 'btn-line dome-undo', 'data-dome-act': 'redo', onclick: () => redoNow() }, el('i', { className: 'bi bi-arrow-clockwise', 'aria-hidden': 'true' })), t('dome.redo'));
    const node = el('span', { className: 'dome-undobar', role: 'group', 'aria-label': t('dome.undo.group') }, undo, redo), bar = { node, undo, redo };
    bars.add(bar); syncBars();
    return bar;
  }
  let panelBar = null;
  const newPanelBar = () => { if (panelBar) bars.delete(panelBar); panelBar = makeBar(); return panelBar.node; };
  const said = (text) => { status.textContent = text; status.className = 'dome-note'; };
  function goTo(state, word) {
    if (state === null) { said(t(word === 'undo' ? 'dome.undo.none' : 'dome.redo.none')); return false; }
    let o = null; try { o = JSON.parse(state); } catch { o = null; }
    if (!o) return false;
    restoring = true;
    try { raw = o.raw && typeof o.raw === 'object' ? o.raw : {}; specId = o.spec || ''; save(); } finally { restoring = false; }
    render(); syncBars();
    said(t(word === 'undo' ? 'dome.undo.done' : 'dome.redo.done', { n: word === 'undo' ? hist.depth() : hist.redoDepth() }));
    return true;
  }
  const undoNow = () => goTo(hist.undo(), 'undo'), redoNow = () => goTo(hist.redo(), 'redo');
  let dirtyBox = null;
  const onInput = (e) => { dirtyBox = e.target; }, onChange = () => { dirtyBox = null; };
  const onUndoKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = String(e.key).toLowerCase(), wantUndo = k === 'z' && !e.shiftKey, wantRedo = k === 'y' || (k === 'z' && e.shiftKey);
    if (!wantUndo && !wantRedo) return;
    const a = document.activeElement, inWindow = !!(steps && steps.node && steps.node.open);
    if (!inWindow && !(a && root.contains(a))) return;   // elsewhere in the app: its own Undo
    if (dirtyBox && dirtyBox === a && a.isConnected) return;   // typing not yet committed in this box: the browser undoes it
    e.preventDefault(); e.stopPropagation();
    if (wantUndo) undoNow(); else redoNow();
  };
  document.addEventListener('keydown', onUndoKey, true); document.addEventListener('input', onInput, true); document.addEventListener('change', onChange, true);
  function drawFloors() {
    floorBox.replaceChildren(...floors().map((f, i) => {
      const edit = (fn) => { const next = floors().map((x) => ({ ...x, hole: x.hole ? { ...x.hole } : undefined })); if (!next[i]) return; fn(next[i]); setFloors(next, false); };   // a stale change from a row that has gone is ignored
      const num = (k) => {
        const input = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome-floor': i + '.' + k });
        input.value = f[k] === undefined || f[k] === null ? '' : tidy(toShown(k, Number(f[k]), sys()));
        input.onchange = () => edit((x) => { x[k] = input.value.trim() === '' ? 0 : fromShown(k, Number(input.value), sys()); });
        return el('label', {}, el('span', {}, t('dome.fl.' + k) + ' (' + fieldUnit(k, sys(), 'mm') + ')'), input);
      };
      const holeNum = (k) => {
        const hk = k.slice(4).toLowerCase(), h = holeOf(f);
        const input = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome-floor': i + '.' + k });
        input.value = h[hk] === undefined || h[hk] === null ? '' : hk === 'az' ? String(h[hk]) : tidy(toShown(k, Number(h[hk]), sys()));
        input.onchange = () => edit((x) => {
          const h2 = { ...(x.hole || {}) };
          if (input.value.trim() === '') delete h2[hk]; else h2[hk] = hk === 'az' ? Number(input.value) : fromShown(k, Number(input.value), sys());
          x.hole = Object.keys(h2).length ? h2 : undefined;
        });
        return el('label', {}, el('span', {}, t('dome.fl.' + k) + ' (' + (hk === 'az' ? '°' : fieldUnit(k, sys(), 'mm')) + ')'), input);
      };
      // 0.12 FX.573-575 lane wizard, FX.574 ("the remove X is not tied to any label about which floor it is removing"): each floor is a row that says which floor it is (the name BimCraft gives
      // its level: Dome floor 2, 3 ... by height; the dome's own floor is Dome floor 1) and its top, with its own remove button on that row, whose tooltip names it
      const fname = floorName(floors(), i);
      const drop = tipBtn(el('button', { type: 'button', className: 'dome-floor-x btn-icon-cc', 'data-dome-floor': i + '.remove', onclick: () => setFloors(floors().filter((_, j) => j !== i)) }, '×'), t('dome.fl.remove.named', { name: fname }));
      const head = el('div', { className: 'dome-floor-head', 'data-dome-floor-head': String(i) }, el('b', { 'data-dome-floor-name': String(i) }, fname), el('small', {}, t('dome.fl.top', { top: U(Number(f.level) || 0, 'mm') })), drop);
      // 0.12 DOME.30 (lane draw): how this floor is built: framed (sheathing on joists) or a concrete slab; a framed floor shows its joist spacing (empty = the starting figure)
      const build = el('div', { className: 'dome-hole', 'data-dome-build': String(i) }, el('label', {}, el('span', {}, t('dome.fl.construction')),
        el('select', { className: 'field-cc',  'data-dome-floor': i + '.construction', onchange: (ev) => { const v = ev.target.value; edit((x) => { x.construction = v; if (v !== 'framed') delete x.joistSpacing; }); drawFloors(); } },
          ['framed', 'concrete'].map((c) => el('option', { value: c, selected: (f.construction === 'framed' ? 'framed' : 'concrete') === c }, t('dome.fl.construction.' + c))))),
        ...(f.construction === 'framed' ? [num('joistSpacing')] : []));
      return el('div', { className: 'dome-floor' }, head, ...FLOOR_FIELDS.map(num), el('div', { className: 'dome-hole' }, el('small', {}, fname + ': ' + t('dome.fl.hole')), ...HOLE_FIELDS.map(holeNum)), build);
    }));
  }
  const addFloor = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-floor', onclick: () => {
    const list = floors().map((x) => ({ ...x }));
    if (list.length >= MAX_FLOORS) return;
    // a starting figure (not from any standard): 3 m above the highest floor so far
    setFloors([...list, { level: (list.length ? Math.max(...list.map((x) => Number(x.level) || 0)) : 0) + 3000, thickness: 150, load: 0, construction: 'framed' }]);   // 0.12 DOME.30: a new floor starts framed
  } }, t('dome.fl.add'));
  // ---- "Floors every" (0.12 DOME.11, asked by a member): a floor at every storey height as far as the headroom allows; replaces the list after a confirm in the panel
  const everyBox = el('input', { type: 'number', step: 'any', min: '0', 'data-dome-every': 'storey' }), everyNote = el('p', { className: 'dome-note field-cc', 'data-dome-every-note': '', 'aria-live': 'polite' }), everyAsk = el('div', { className: 'dome-row', 'data-dome-every-ask': '', hidden: true });   // everyNote is not role=status: the browser tests read the first role=status as the panel's status line
  const everySpan = el('span', {}, t('dome.fl.every'));
  const everyShow = () => { everySpan.textContent = t('dome.fl.every') + ' (' + fieldUnit('floorEvery', sys(), 'mm') + ')'; everyBox.value = raw.floorEvery === undefined || raw.floorEvery === null || raw.floorEvery === '' ? '' : tidy(toShown('floorEvery', Number(raw.floorEvery), sys())); };
  const everyText = (mm) => U(mm / 1000, 'm');
  const everyMake = () => {
    const storey = raw.floorEvery === undefined || raw.floorEvery === '' ? NaN : Number(raw.floorEvery), r = current || refresh(), x = floorsEvery(r.design, storey);
    return { x, storey };
  };
  const everyApply = (x, storey) => {
    everyAsk.hidden = true;
    setFloors(x.floors);
    everyNote.className = 'dome-note';
    everyNote.textContent = t('dome.fl.every.done', { n: x.floors.length, storey: everyText(storey), top: everyText(x.floors[x.floors.length - 1].level) }) + ' ' + (x.limit === 'max' ? t('dome.fl.every.why.max', { max: MAX_FLOORS, next: everyText(x.next) }) : t('dome.fl.every.why.headroom', { next: everyText(x.next), headroom: everyText(current.design.headroom) }));
  };
  const everyGo = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'floors-every', onclick: () => {
    const { x, storey } = everyMake();
    everyAsk.hidden = true;
    if (x.limit === 'storey') { everyNote.className = 'dome-note dome-err'; everyNote.textContent = t('dome.fl.every.bad', { thickness: everyText(150) }); return; }
    if (!x.floors.length) { everyNote.className = 'dome-note dome-warn'; everyNote.textContent = t('dome.fl.every.none', { storey: everyText(storey), headroom: everyText(current.design.headroom), crown: everyText(x.crown) }); return; }
    const have = floors().length;
    if (have) {   // a confirm inside the panel (never a browser dialog)
      everyAsk.replaceChildren(el('span', { className: 'dome-note dome-warn' }, t('dome.fl.every.confirm', { have, n: x.floors.length })),
        el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'floors-every-yes', onclick: () => { const y = everyMake(); if (y.x.floors.length) everyApply(y.x, y.storey); } }, t('dome.fl.every.yes')),
        el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'floors-every-no', onclick: () => { everyAsk.hidden = true; everyNote.textContent = ''; } }, t('dome.fl.every.no')));
      everyAsk.hidden = false; return;
    }
    everyApply(x, storey);
  } }, t('dome.fl.every.fill'));
  everyBox.onchange = () => { const v = everyBox.value.trim(); if (v === '') delete raw.floorEvery; else raw.floorEvery = fromShown('floorEvery', Number(v), sys()); save(); everyAsk.hidden = true; };
  const everyRow = el('div', { className: 'dome-row', 'data-dome-every': '' }, el('label', { className: 'dome-field' }, everySpan, everyBox), everyGo);
  everyShow();
  const tallBox = el('input', { type: 'checkbox', 'data-dome': 'tallSphere' });
  tallBox.onchange = () => { if (tallBox.checked) raw.tallSphere = true; else delete raw.tallSphere; save(); refresh(); };
  const tallRow = el('label', { className: 'dome-check' }, tallBox, el('span', {}, t('dome.f.tallSphere')));
  // 0.12.1 (partial ring), 0.12 DOME.16: the partial ring is a choice in the shape list; its boxes are the opening's angle, where it points and each end on its own, with a plan sketch
  let partKept = null;   // what the partial ring held when another shape was chosen: choosing it again brings it back
  const PART_KEYS = ['torusOpen', 'torusOpenAz', 'torusEnds', 'torusEnd1', 'torusEnd2', 'porchDepth', 'porchWall', 'porchArchWidth', 'porchArchHeight'];
  function shapeShown() { return raw.shape === 'torus' && Number(raw.torusOpen) > 0 ? 'partring' : raw.shape ?? DEFAULTS.shape; }
  function chooseShape(v) {
    if (Number(raw.torusOpen) > 0) partKept = Object.fromEntries(PART_KEYS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]]));
    for (const k of PART_KEYS) delete raw[k];
    if (v !== 'partring') { if (v === '') delete raw.shape; else raw.shape = v; return; }
    raw.shape = 'torus';
    Object.assign(raw, partKept || {});
    if (!(Number(raw.torusOpen) > 0)) raw.torusOpen = 90;
    if (raw.torusOpenAz === undefined) raw.torusOpenAz = 0;
    for (const k of PART_KEYS) { const inp = inputs.get(k); if (inp) inp.value = raw[k] === undefined ? (k === 'torusEnd1' || k === 'torusEnd2' ? 'interior' : k === 'torusEnds' ? 'dome' : '') : String(CHOICES[k] ? raw[k] : tidy(toShown(k, Number(raw[k]), sys()))); }
  }
  const PART_FIELDS = ['torusOpen', 'torusOpenAz', 'torusEnd1', 'torusEnd2', 'torusEnds'], PORCH_FIELDS = ['porchDepth', 'porchWall', 'porchArchWidth', 'porchArchHeight'];
  const partFields = el('div', { className: 'dome-grid', 'data-dome-part': '' });
  const porchBox = el('div', { 'data-dome-porch': '' }), porchGrid = el('div', { className: 'dome-grid' }), porchNote = el('p', { className: 'dome-note', 'data-dome-porch-note': '' }), porchWarn = el('p', { className: 'dome-note dome-warn' });
  const endsNote = el('p', { className: 'dome-note dome-warn', 'data-dome-ends-concern': '' });
  porchBox.append(porchNote, porchGrid, porchWarn);
  const partSketch = el('div', { className: 'dome-part-sketch', 'data-dome-part-sketch': '' });
  const partNote = el('p', { className: 'dome-note', 'data-dome-part-limits': '' });
  const drawSketch = (d) => {
    const A = d.torusWidth / 2, R0 = d.diameter / 2 - A, o = d.torusOpen > 0 ? d.torusOpen : 0, az = ((d.torusOpenAz || 0) * Math.PI) / 180, k = 60 / (d.diameter / 2 + 1);
    const t0 = az + (o * Math.PI) / 360, sw = 2 * Math.PI - (o * Math.PI) / 180, P = (r, g) => [(70 + r * k * Math.cos(g)).toFixed(1), (70 - r * k * Math.sin(g)).toFixed(1)];
    const arcD = (r, g0, g1) => { const a0 = P(r, g0), a1 = P(r, g1); return `M${a0[0]} ${a0[1]} A${(r * k).toFixed(1)} ${(r * k).toFixed(1)} 0 ${g1 - g0 > Math.PI ? 1 : 0} 0 ${a1[0]} ${a1[1]}`; };
    const svg = sv('svg', { viewBox: '0 0 140 140', width: 140, height: 140, role: 'img', 'aria-label': t('dome.part.sketch') }), pen = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.2 };
    if (o <= 0) { svg.append(sv('circle', { cx: 70, cy: 70, r: ((R0 + A) * k).toFixed(1), ...pen }), sv('circle', { cx: 70, cy: 70, r: ((R0 - A) * k).toFixed(1), ...pen })); return svg; }
    svg.append(sv('path', { d: arcD(R0 + A, t0, t0 + sw), ...pen }), sv('path', { d: arcD(R0 - A, t0, t0 + sw), ...pen }));
    const e = d.torusEnds, porches = porchAsked(d), pf = current && current.built.layout.torus && current.built.layout.torus.part && current.built.layout.torus.part.porchFigures;
    for (const [i, [g, g0, g1]] of [[t0, t0 - Math.PI, t0], [t0 + sw, t0 + sw, t0 + sw + Math.PI]].entries()) {
      const c = [R0 * Math.cos(g), R0 * Math.sin(g)];
      if (e === 'dome') { const a0 = [70 + (c[0] + A * Math.cos(g0)) * k, 70 - (c[1] + A * Math.sin(g0)) * k], a1 = [70 + (c[0] + A * Math.cos(g1)) * k, 70 - (c[1] + A * Math.sin(g1)) * k]; svg.append(sv('path', { d: `M${a0[0].toFixed(1)} ${a0[1].toFixed(1)} A${(A * k).toFixed(1)} ${(A * k).toFixed(1)} 0 0 0 ${a1[0].toFixed(1)} ${a1[1].toFixed(1)}`, ...pen })); }
      else { const a0 = P(R0 - A, g), a1 = P(R0 + A, g); svg.append(sv('line', { x1: a0[0], y1: a0[1], x2: a1[0], y2: a1[1], ...pen, 'stroke-width': e === 'wall' ? 2.6 : 0.8, 'stroke-dasharray': e === 'open' ? '3 3' : '' })); }
      if (porches[i] && pf && pf.ok) { const gw = g + ((i ? -1 : 1) * pf.back) / R0, a0 = P(R0 - A, gw), a1 = P(R0 + A, gw); svg.append(sv('line', { x1: a0[0], y1: a0[1], x2: a1[0], y2: a1[1], ...pen, 'stroke-width': 2.2, 'data-dome-sketch-porch': String(i + 1) })); }
      const lb = P(R0 + A * 0.1, g + (i ? 1 : -1) * ((A * 1.5) / R0)), tx = sv('text', { x: lb[0], y: lb[1], 'font-size': 9, 'text-anchor': 'middle', fill: 'currentColor' }); tx.textContent = String(i + 1); svg.append(tx);
    }
    const m = P(R0 * 0.3, az), q = P(R0 * 0.8, az); svg.append(sv('line', { x1: m[0], y1: m[1], x2: q[0], y2: q[1], stroke: 'currentColor', 'stroke-width': 1, 'stroke-dasharray': '2 2' }));
    return svg;
  };

  const drawBox = el('input', { type: 'checkbox', 'data-dome': 'barDraw' });
  drawBox.onchange = () => { if (drawBox.checked) raw.barDraw = true; else delete raw.barDraw; save(); refresh(); };
  const drawRow = el('label', { className: 'dome-check' }, drawBox, el('span', {}, t('dome.f.barDraw')));

  // ---- the spec's pattern, and the person's own wind table (0.12 DOME.11)
  const patNote = el('p', { className: 'dome-note', 'data-dome-pattern-note': '' }), fitNote = el('p', { className: 'dome-note', 'data-dome-fit-note': '' });
  const patBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'use-pattern', onclick: () => {
    const p = current && snowPatternShare(spec(), current.design);
    if (p && p.usable) { raw.snowUneven = Number(p.share.toFixed(4)); save(); render(); }
  } }, t('dome.pat.use'));
  const patRow = () => {
    const winTab = el('textarea', { className: 'field-cc',  rows: 5, 'data-dome': 'windTable', placeholder: t('dome.pat.tableph') });
    winTab.value = typeof raw.windTable === 'string' ? raw.windTable : '';
    winTab.onchange = () => { const v = winTab.value.trim(); if (v === '') delete raw.windTable; else raw.windTable = v; save(); refresh(); };
    return el('div', { 'data-dome-pattern': '' }, el('div', { className: 'dome-row' }, patBtn), patNote,
      el('label', { className: 'dome-field' }, el('span', {}, t('dome.pat.table')), winTab), el('div', { className: 'dome-grid' }, field('windFitTol')), fitNote);
  };
  const showPattern = (r) => {
    const p = snowPatternShare(spec(), r.design);
    patBtn.hidden = !(p && p.usable);
    if (!p) patNote.textContent = '';
    else if (!p.usable) patNote.textContent = t('dome.pat.none', { clause: p.clause });
    else patNote.textContent = t(p.why === 'angle' ? 'dome.pat.angle' : 'dome.pat.read', { clause: p.clause, share: fx(p.share, 3), ratio: p.ratio === null ? '' : fx(p.ratio, 2), alpha: p.alphaDeg === null || p.alphaDeg === undefined ? '' : fx(p.alphaDeg, 1) }) + ' ' + t('dome.pat.assume');
    const w = r.windFit;
    fitNote.textContent = !w ? '' : w.refused ? t('dome.pat.fit.few') : t(w.ok ? 'dome.pat.fit.ok' : 'dome.pat.fit.bad', { c0: fx(w.c0, 3), c1: fx(w.c1, 3), miss: fx(w.maxMiss * 100, 1), tol: fx(w.tol * 100, 0), rms: fx(w.rms * 100, 1) }) + (w.tolFrom === 'start' ? ' ' + t('dome.pat.tolstart') : '');
  };

  // ---- joined domes (0.12 free-shapes): a short list of rows, each another round dome beside the first
  const joinBox = el('div', { 'data-dome-joined': '' }), joinNote = el('div');
  const joined = () => (Array.isArray(raw.joined) ? raw.joined : []);
  const JF = (k) => (k === 'dx' || k === 'dy' ? 'atX' : k);   // a centre offset is a length like the position boxes
  const setJoined = (list, redraw = true) => { raw.joined = list; save(); if (redraw) drawJoined(); refresh(); };
  function drawJoined() {
    joinBox.replaceChildren(...joined().map((j, i) => {
      const edit = (fn) => { const next = joined().map((x) => ({ ...x })); if (!next[i]) return; fn(next[i]); setJoined(next, false); };   // a stale change from a row that has gone is ignored
      const num = (k) => {
        const input = el('input', { className: 'field-cc',  type: 'number', step: 'any', 'data-dome-join': i + '.' + k });
        input.value = j[k] === undefined || j[k] === null ? '' : tidy(toShown(JF(k), Number(j[k]), sys()));
        input.onchange = () => edit((x) => { if (input.value.trim() === '') delete x[k]; else x[k] = fromShown(JF(k), Number(input.value), sys()); });
        return el('label', {}, el('span', {}, t('dome.join.' + k) + ' (' + fieldUnit(JF(k), sys(), 'mm') + ')'), input);
      };
      const shape = el('select', { className: 'field-cc',  'data-dome-join': i + '.shape', 'aria-label': t('dome.join.shape') }, ['sphere', 'ellipse'].map((c) => el('option', { value: c }, t('dome.opt.shape.' + c))));
      shape.value = j.shape === 'ellipse' ? 'ellipse' : 'sphere';
      shape.onchange = () => edit((x) => { x.shape = shape.value; });
      const drop = el('button', { type: 'button', 'data-dome-join': i + '.remove', title: t('dome.join.remove'), 'aria-label': t('dome.join.remove'), onclick: () => setJoined(joined().filter((_, q) => q !== i)) }, '×');
      return el('div', { className: 'dome-floor' }, num('dx'), num('dy'), num('diameter'), drop, el('div', { className: 'dome-hole' }, el('small', {}, t('dome.join.n') + ' ' + (i + 1)), num('height'), num('stem'), el('label', {}, el('span', {}, t('dome.join.shape')), shape)));
    }));
  }
  const addJoin = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'add-join', onclick: () => {
    const list = joined().map((x) => ({ ...x }));
    if (list.length >= MAX_JOINED) return;
    // a starting figure (not from any standard): a dome like the first, its centre 0.85 diameters along from the last one, so that the two overlap
    const dia = Number(raw.diameter) || DEFAULTS.diameter, hgt = Number(raw.height) || DEFAULTS.height, last = list.length ? list[list.length - 1] : { dx: 0, dy: 0 };
    setJoined([...list, { dx: Math.round((Number(last.dx) || 0) + 0.85 * dia), dy: Number(last.dy) || 0, diameter: dia, height: hgt, shape: raw.shape === 'ellipse' ? 'ellipse' : 'sphere' }]);
  } }, t('dome.join.add'));

  const specSel = el('select', { className: 'field-cc',  'data-dome': 'spec' });
  specSel.onchange = () => { specId = specSel.value; save(); refresh(); };
  const specNote = el('div'), specTable = el('div');
  const fillSpecs = () => {
    const list = registeredSpecs();
    specSel.replaceChildren(el('option', { value: '' }, t('dome.spec.none')), ...list.map((s) => el('option', { value: s.id }, s.name)));
    specSel.value = list.some((s) => s.id === specId) ? specId : '';
    specNote.replaceChildren(el('p', { className: 'dome-note' + (list.length ? '' : ' dome-warn') }, list.length ? t('dome.spec.pick') : t('dome.spec.add')),
      el('p', { className: 'dome-note' }, el('a', { href: '/library/reference/dome-codes-regions', target: '_blank', rel: 'noopener', className: 'dome-where' }, t('dome.spec.where')), ' ', t('dome.spec.wherenote')));
  };
  const bigBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'big-view', onclick: () => openBig() }, el('i', { className: 'bi bi-arrows-fullscreen', 'aria-hidden': 'true' }), ' ' + t('dome.big.open'));
  /** The plan and sections in a window the size of the screen: a sidebar is too narrow to read them. Zoom with the buttons, move with the scroll bars. */
  function openBig() {
    if (!current) return;
    ensureFine();
    let zoom = 1;
    const svg = picture(sheetEnts(current, words()), sys()), view = el('div', { className: 'dome-big-view' }, svg);
    const set = (z) => { zoom = Math.min(8, Math.max(1, z)); svg.style.width = svg.style.height = zoom * 100 + '%'; };
    // i18n-ignore: CSS class prefix
    const button = (id, icon, fn) => el('button', { type: 'button', className: 'btn-line', 'data-dome-big': id, title: t('dome.big.' + id), 'aria-label': t('dome.big.' + id), onclick: fn }, el('i', { className: 'bi bi-' + icon, 'aria-hidden': 'true' }));
    const box = el('dialog', { className: 'dome-panel dome-big', 'data-dome-bigview': '', 'aria-label': t('dome.big.title') },
      el('div', { className: 'dome-big-bar' }, el('span', {}, t('dome.big.title')), button('out', 'zoom-out', () => set(zoom / 1.5)), button('in', 'zoom-in', () => set(zoom * 1.5)), button('fit', 'aspect-ratio', () => set(1)), button('close', 'x-lg', () => box.close())), view);
    box.style.background = 'var(--bg,Canvas)'; box.style.color = 'var(--ink,CanvasText)';
    box.addEventListener('close', () => box.remove());
    box.addEventListener('keydown', (e) => e.stopPropagation());   // the app's own one-letter commands stay out while the drawing is open
    (steps && !steps.closed ? steps.node : root).append(box); box.showModal();
  }
  const pic = el('div'), out = el('div'), actions = el('div', { className: 'dome-row' });
  const own = mountOwnSpec({ t, el, host, getSpecId: () => specId, setSpecId: (id) => { specId = id || ''; save(); refresh(); }, onChange: () => refresh() });   // 0.12.1 DOME.6: the person's own spec
  own.restore();
  const shellPanel = mountShellPanel({ t, el, getResult: () => { ensureFine(); return current; }, getSpec: () => spec(), onDone: () => refresh(true) });   // 0.12 DOME.11 (0.12.1: getSpec offers the pack's wind table): runs only when the person presses Run
  const preview = mountPreview({ t, el }), view3d = el('details', { 'data-dome-sec': 'view3d' });   // built only while open (preview3d.js)
  const table = (rows, cls = '') => el('table', { className: 'dome-table' + (cls ? ' ' + cls : '') }, el('tbody', {}, rows.map((r) => el('tr', { className: r.cls || '' }, r.cells.map((c) => el(r.head ? 'th' : 'td', {}, c ?? ''))))));
  const run = async (fn) => { try { ensureFine(); current.hostOptions = optValues(); const m = await fn(current); status.textContent = m || ''; status.className = 'dome-note'; return { ok: true, message: m || '' }; } catch (err) { status.textContent = String((err && err.message) || err); status.className = 'dome-note dome-err'; return { ok: false, message: status.textContent }; } };
  const base = () => String(current.design.name || 'dome').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'dome';
  // 0.12 DOME.11 (ramps): the "Raised floors and ramps" section (rampspanel.js); an offer changes the opening it names, a gap offer sets the ramp's gap
  const rampsPanel = mountRampsPanel({ t, el, raw: () => raw, sys, fx, U, table,
    tooltip: (b) => { try { const B = window.bootstrap; if (B && B.Tooltip) B.Tooltip.getOrCreateInstance(b); } catch { /* a host without Bootstrap's tooltips */ } },
    setRaw: (k, v) => { raw[k] = v; save(); refresh(); },
    offer: (o) => { const list = openings().map((x) => ({ ...x })), op = list[o.opening - 1]; if (!op) return; op[o.field] = Math.ceil(o.value); setOpenings(list); },
    setGap: (i, gap) => { const next = JSON.parse(JSON.stringify(Array.isArray(raw.perimeterRamps) ? raw.perimeterRamps : [])); if (!next[i]) return; next[i].gap = Math.ceil(gap) + 1; raw.perimeterRamps = next; save(); rampsPanel.draw(); refresh(); } });
  // 0.12.1 DOME.13 (pitfalls): the design checks, the services and the places for later (pitfallspanel.js); a fix applies its patch to the input and builds again
  const pitPanel = mountPitfallsPanel({ t, el, raw: () => raw, sys, fx, U,
    tooltip: (b) => { try { const B = window.bootstrap; if (B && B.Tooltip) B.Tooltip.getOrCreateInstance(b); } catch { /* a host without Bootstrap's tooltips */ } },
    setRaw: (k, v) => { if (v === undefined) delete raw[k]; else raw[k] = v; save(); refresh(); },
    apply: (patch) => { if (patch && patch.open) { openSection(patch.open); return; } raw = applyPatch(raw, patch); save(); render(); } });
  /** 0.12 DOME.25: a finding's button that only shows a section (patch { open: id }): the step window is put away, the section's fold opens in the side tab and comes into view. */
  function openSection(id) {
    if (steps) { try { steps.close(); } catch { /* already closed */ } }
    const d = root.querySelector('details[data-dome-sec="' + String(id).replace(/[^a-z0-9-]/gi, '') + '"]');
    if (!d) return;
    d.open = true;
    try { d.scrollIntoView({ block: 'nearest' }); const s = d.querySelector('summary'); if (s) s.focus({ preventScroll: true }); } catch { /* not on a page */ }
  }
  // 0.12 DOME.22: where the host has a Design checks tab of its own (host.checksTab, BimCraft), this panel's section is the count and a button that opens it
  const tabCount = el('p', { className: 'dome-note', 'data-dome-checkscount': '' });
  const checksBody = () => (host.checksTab ? el('div', {}, tabCount, el('div', { className: 'dome-row' }, el('button', { type: 'button', className: 'btn-line', 'data-dome-opentab': '', onclick: () => { if (steps) steps.close(); host.checksTab.open(); } }, t('dome.dc.open')))) : pitPanel.checks);
  const words = () => ({ furniture: t('dome.w.furniture'), later: t('dome.w.later'), opening: t('dome.w.opening'), upper: t('dome.w.upper'), widest: t('dome.w.widest'), courtyard: t('dome.w.courtyard'), floor: t('dome.w.floor'), headroom: t('dome.w.headroom'), door: t('dome.opt.kind.door'), window: t('dome.opt.kind.window'), section: t('dome.w.section'), porch: t('dome.w.porch'), porchwall: t('dome.w.porchwall'), porchdeep: t('dome.w.porchdeep'), arch: t('dome.w.arch'), end: t('dome.w.end'), porchend: t('dome.w.porchend'), clear: t('dome.lib.clear') });
  const ifcSel = el('select', { className: 'field-cc',  'data-dome-ifc': '', 'aria-label': t('ifc.schema.label'), title: t('ifc.schema.note.43') }, el('option', { value: 'IFC4X3_ADD2' }, t('ifc.schema.43')), el('option', { value: 'IFC4' }, t('ifc.schema.4')), el('option', { value: 'IFC2X3' }, t('ifc.schema.2x3')));   // 0.12 DOME.13: IFC2X3 beside them
  try { const sv = host.storage.get('ifc'); ifcSel.value = sv === 'IFC4' || sv === 'IFC2X3' ? sv : 'IFC4X3_ADD2'; } catch { ifcSel.value = 'IFC4X3_ADD2'; }
  // 0.12 DOME.11: the host's own ticks (BimCraft: "Stem wall as BimCraft walls"; "Keep in step"), remembered per box, handed to the actions as result.hostOptions
  const optBoxes = (host.options || []).map((o) => {
    const cb = el('input', { type: 'checkbox', 'data-dome-opt': o.id });
    try { const sv = host.storage.get('opt-' + o.id); cb.checked = sv === undefined || sv === null ? !!o.on : sv === true; } catch { cb.checked = !!o.on; }   // 0.12.1 DOME.13: a host option may start ticked (o.on)
    cb.onchange = () => { try { host.storage.set('opt-' + o.id, cb.checked); } catch { /* storage is a convenience */ } if (current) { current.hostOptions = optValues(); } };
    return { o, cb, row: el('label', { className: 'dome-note', title: o.title || '' }, cb, ' ' + o.label) };
  });
  const optValues = () => { const v = {}; for (const b of optBoxes) v[b.o.id] = !!b.cb.checked; return v; };
  const notify = () => { if (host.onResult && current) { try { host.onResult(current, { pending: !!(current.preview || (current.built.metrics.free && current.built.metrics.free.grid === 'coarse')) }); } catch { /* a host's hook never stops the panel */ } } };
  const buttons = [
    ...(host.actions || []),
    { id: 'ifc', label: t('dome.act.ifc'), run: async (r) => {
      // 0.11 IFC43.2: the IFC version (the select beside the buttons, remembered in the host's storage). IFC4 is what this always wrote; IFC 4.3 is that file moved
      // with cc-ifc's convert.js (the app's ifc/ folder, loaded now), never saved as 4.3 unless it is.
      const v = ifcSel.value === 'IFC4' ? 'IFC4' : ifcSel.value === 'IFC2X3' ? 'IFC2X3' : 'IFC4X3_ADD2';
      try { host.storage.set('ifc', v); } catch { /* storage is a convenience */ }
      // 0.12 DOME.13: IFC2X3 is written directly from the same element list by ifcout.js (never converted down: convert.js only moves a file up)
      if (v === 'IFC2X3') { host.download(base() + '.ifc', toIfc(r, { schema: 'IFC2X3' }), 'application/x-step'); return t('dome.act.ifc.done23'); }
      if (v === 'IFC4') { host.download(base() + '.ifc', toIfc(r), 'application/x-step'); return t('dome.act.ifc.done'); }
      let x;
      try { x = await (await import('../../../ifc/export-schema.js')).exportInSchema(toIfc(r), v); } catch (err) { return t('ifc.schema.refused', { why: String((err && err.message) || err) }); }
      if (x.refused) return t('ifc.schema.refused', { why: x.problems[0] ? x.problems[0].text : '' });
      host.download(base() + '.ifc', x.text, 'application/x-step');
      return t('ifc.schema.exported', { version: t('ifc.schema.43'), file: base() + '.ifc' }) + (x.n ? ' ' + t('ifc.schema.problems', { n: x.n }) + ' ' + x.problems.slice(0, 3).map((q) => q.text).join(' ') : '');
    } },
    { id: 'bars-csv', label: t('dome.act.barscsv'), run: (r) => { if (!r.rebar || !r.rebar.applicable) return t('dome.bars.counted'); host.download(base() + '-bar-schedule.csv', barScheduleCsv(r.rebar, t, sys(), shown), 'text/csv'); return t('dome.act.barscsv.done'); } },
    { id: 'spray-csv', label: t('dome.act.spraycsv'), run: (r) => { host.download(base() + '-spraying.csv', sprayCsv(r.spray, t, sys(), shown), 'text/csv'); return t('dome.act.spraycsv.done'); } },
    { id: 'binder', label: t('dome.act.binder'), run: (r) => { const x = fileToBinder(r, t, sys(), { words: r.words }); return x.filed ? t('dome.act.binder.done', { n: x.filed }) : t('dome.act.binder.none'); } },
    { id: 'review', label: t('dome.act.review'), run: (r) => { host.download(base() + '-review-file.md', reviewFile(r, t, sys()), 'text/markdown'); return t('dome.act.review.done'); } },
    { id: 'record', label: t('dome.act.record'), run: (r) => {
      // 0.12.1 DOME.13: the Building record (Markdown) with the files made from the same design: the services list, the report and, when the bars are laid out, the bar schedule
      const files = [base() + '-building-record.md', base() + '-report.csv', ...(r.services && (r.services.items.length || r.services.zones.length) ? [base() + '-services.csv'] : []), ...(r.rebar && r.rebar.applicable ? [base() + '-bar-schedule.csv'] : []), base() + '.ifc'];
      host.download(files[0], buildingRecord(r, t, sys(), { date: new Date().toISOString().slice(0, 10), files }), 'text/markdown');
      host.download(base() + '-report.csv', reportCsv(r, t, sys()), 'text/csv');
      if (files.includes(base() + '-services.csv')) host.download(base() + '-services.csv', servicesCsv(r, t, sys()), 'text/csv');
      if (r.rebar && r.rebar.applicable) host.download(base() + '-bar-schedule.csv', barScheduleCsv(r.rebar, t, sys(), shown), 'text/csv');
      return t('dome.act.record.done', { n: files.length - 1 });
    } },
    { id: 'csv', label: t('dome.act.csv'), run: (r) => { host.download(base() + '-report.csv', reportCsv(r, t, sys()), 'text/csv'); return t('dome.act.csv.done'); } },
  ];
  // 0.12.1 DOME.27: the host can put one offer in front of the person (BimCraft: a door or window put in the stem wall with its own tools is offered the arch at once): text and one button
  const hostOffer = el('div', { className: 'dome-offer', 'data-dome-host-offer': '', hidden: true });
  const offer = (o) => {
    if (!o || !o.text) { hostOffer.hidden = true; hostOffer.replaceChildren(); return; }
    const go = el('button', { type: 'button', className: 'btn-plot', 'data-dome-host-offer-go': '', onclick: async () => { hostOffer.hidden = true; await run(async () => (typeof o.run === 'function' ? o.run(current) : '')); } }, o.label || '');
    const no = el('button', { type: 'button', className: 'btn-line', 'data-dome-host-offer-no': '', onclick: () => { hostOffer.hidden = true; if (typeof o.dismiss === 'function') o.dismiss(); } }, t('dome.offer.no'));
    hostOffer.replaceChildren(el('p', { className: 'dome-note' }, o.text), el('div', { className: 'dome-row' }, go, no)); hostOffer.hidden = false;
  };
  actions.prepend(hostOffer);
  actions.append(...optBoxes.map((b) => b.row), el('label', { className: 'dome-note' }, t('ifc.schema.label') + ' ', ifcSel), ...buttons.map((b) => el('button', { type: 'button', className: 'btn-line', 'data-dome-act': b.id, onclick: () => run(b.run) }, b.label)));

  // an oval, a long plan or joined domes cost more than a round dome: when the last fine build took over 300 ms, the boxes redraw on a coarse grid and the
  // fine one follows when the typing stops (and before anything is placed or saved: result() and the buttons ask for the fine one)
  let lastFreeMs = 0, fineTimer = 0;
  // 0.12.1 (owner 2026-11-26): above the soft cap the bars are not laid out on every change: the page shows the estimate and asks. "Lay the bars out anyway" runs the layout ONCE in a worker
  // (rebarworker.js: off the typing path, a busy state, Cancel terminates it); the result stands until an input changes. Without a worker it runs on the page's thread, after the page has painted.
  let barsOnce = null, barsJob = null;
  const barsKey = () => JSON.stringify(raw) + '|' + specId;
  const barsLay = () => ({ busy: !!barsJob, how: barsJob ? barsJob.how : '', run: layBarsOnce, cancel: cancelBars });
  function cancelBars() { if (!barsJob) return; try { barsJob.stop(); } catch { /* already gone */ } barsJob = null; status.textContent = t('dome.bars.lay.cancelled'); status.className = 'dome-note'; refresh(true); }
  function layBarsOnce() {
    if (barsJob || !current) return;
    const key = barsKey(), job = { key, how: '', stop: () => {} };
    barsJob = job;
    const done = (rebar) => { if (barsJob !== job) return; barsJob = null; if (rebar && barsKey() === key) barsOnce = { key, rebar }; refresh(true); };
    const fail = (why) => { if (barsJob !== job) return; barsJob = null; status.textContent = t('dome.bars.lay.failed', { why: String(why || '') }); status.className = 'dome-note dome-err'; refresh(true); };
    let w = null;
    try { const sp = spec(); w = startWorker(new URL('./rebarworker.js', import.meta.url), {
      message: { raw: JSON.parse(JSON.stringify(raw)), spec: sp ? JSON.parse(JSON.stringify(sp)) : null },
      onmessage: (ev) => { if (barsJob !== job) return; w.terminate(); if (ev.data && ev.data.type === 'done') done(unpackRebar(ev.data.rebar)); else fail(ev.data && ev.data.message); },
      onerror: (ev) => fail(ev && ev.message),
    }); } catch (err) { fail(err && err.message); return; }
    if (w) {
      job.how = 'worker'; job.stop = () => w.terminate();
    } else {
      job.how = 'page';
      setTimeout(() => { if (barsJob !== job) return; try { done(design(raw, spec(), { layBars: true }).rebar); } catch (err) { fail(err && err.message); } }, 60);
    }
    refresh(true);
  }
  // 0.12 DOME.32 (speed, owner 2026-11-29): the fine build of a dome that is slow to build (arched openings, entries, a general-builder plan, ramps) runs in a module Worker
  // (designworker.js; the result comes back as plain data, plainresult.js). A newer change terminates the older build (the latest wins). While it runs the old result stays; when it
  // has taken longer than PREVIEW_MS the page builds a quick preview from the plain round dome of the typed size (no openings, ramps or joined domes: the "refining" line says so).
  // Without Workers (or when one cannot start) everything below is as before: the page's thread, coarse while typing, fine after. `refresh('sync')` always builds here and now.
  let fineJob = null, fineSeq = 0, fineWorker = null, workerBad = false, lastFineMs = 0;
  const FAST_MS = 40, PREVIEW_MS = 120;
  const dropWorker = () => { if (fineWorker) { try { fineWorker.terminate(); } catch { /* gone */ } fineWorker = null; } };
  function cancelFine() { if (!fineJob) return; clearTimeout(fineJob.timer); fineJob = null; dropWorker(); }
  const copyOf = (v) => (v === null || v === undefined ? v : JSON.parse(JSON.stringify(v)));
  /** Will this input be slow? What the last build took, or a feature the general builder or the ramps handle (the same test design() makes). */
  function slowAsk(sp) {
    if (workerBad || typeof Worker === 'undefined') return false;
    if (lastFineMs > FAST_MS) return true;
    try { return needsFree(resolve(cleanDome(raw).dome, sp).design) || (Array.isArray(raw.platforms) && raw.platforms.length > 0) || (Array.isArray(raw.perimeterRamps) && raw.perimeterRamps.length > 0); } catch { return false; }
  }
  const previewRaw = (r0) => ({ ...r0, openings: [], joined: [], platforms: [], perimeterRamps: [], plan: 'round' });
  function showPreview() {
    // a result is already on the page: it stays (no page-thread work at all) with the refining line on top; only the first build of a panel gets a quick plain dome
    if (current) { if (!out.querySelector('[data-dome-refining]')) out.prepend(el('p', { className: 'dome-note', 'data-dome-refining': '' }, el('i', { className: 'bi bi-hourglass-split' }), ' ' + t('dome.refining.keep'))); return current; }
    current = design(previewRaw(raw), spec(), {});
    current.preview = true;
    return paint(true);
  }
  function startFine(sp) {
    cancelFine();
    const job = { id: ++fineSeq, timer: 0, raw: copyOf(raw), spec: copyOf(sp), opt: barsOnce ? { rebarResult: barsOnce.rebar } : {}, shown: false };
    const giveUp = () => { clearTimeout(job.timer); fineJob = null; dropWorker(); };
    const w = startWorker(new URL('./designworker.js', import.meta.url), {
      message: { id: job.id, raw: job.raw, spec: job.spec, opt: job.opt, words: words() },
      onmessage: (ev) => {
        const m = ev.data || {};
        if (fineJob !== job || m.id !== job.id) return;   // an older build's answer: ignored
        clearTimeout(job.timer); fineJob = null;
        if (m.type !== 'done') { dropWorker(); refresh('sync'); return; }   // the worker could not build it: the page does, as it always did
        lastFineMs = Number(m.ms) || 0;
        current = reviveResult(m.result, { ms: m.ms, rebuild: () => design(job.raw, job.spec, job.opt) });
        paint(false);
        try { dispatchEvent(new CustomEvent('cc-dome-fine')); } catch { /* no events here */ }   // DOME.32: whoever read the last result while this build ran (the Design checks tab) reads again
      },
      onerror: () => { if (fineJob !== job) return; giveUp(); workerBad = true; refresh('sync'); },   // no way left to start it: never tried again, the page builds
    });
    if (!w) { workerBad = true; return false; }
    fineWorker = w; fineJob = job;
    job.timer = setTimeout(() => { if (fineJob === job) { job.shown = true; showPreview(); } }, PREVIEW_MS);
    return true;
  }
  const ensureFine = () => { const stale = !!fineJob; if (stale) cancelFine(); if (stale || (current && (current.preview || (current.built.metrics.free && current.built.metrics.free.grid === 'coarse')))) { clearTimeout(fineTimer); refresh('sync'); } };
  function refresh(fine = false) {
    fillSpecs();
    own.update();
    { const key = barsKey(); if (barsJob && barsJob.key !== key) { try { barsJob.stop(); } catch { /* gone */ } barsJob = null; } if (barsOnce && barsOnce.key !== key) barsOnce = null; }   // an input changed: the job and the laid-out result are dropped
    const sp = spec();
    if (fine !== 'sync' && slowAsk(sp) && startFine(sp)) { clearTimeout(fineTimer); if (!current) showPreview(); return current; }
    cancelFine();
    const useCoarse = !fine && lastFreeMs > 300, t0 = performance.now();
    current = design(raw, sp, { ...(useCoarse ? { grid: 'coarse' } : {}), ...(barsOnce ? { rebarResult: barsOnce.rebar } : {}) });
    if (!useCoarse) lastFineMs = performance.now() - t0;
    if (current.free && !useCoarse) lastFreeMs = performance.now() - t0;
    clearTimeout(fineTimer); if (useCoarse) fineTimer = setTimeout(() => refresh(true), 700);
    return paint(useCoarse);
  }
  /** Draws the panel from `current` (a fine build, a coarse one or a preview): everything below used to be the end of refresh(). */
  function paint(useCoarse) {
    current.at = [Number(raw.atX) || 0, Number(raw.atY) || 0];
    current.hostOptions = optValues();
    current.words = words();
    const r = current, d = r.design, system = sys();
    for (const [k, input] of inputs) {
      const hint = hints.get(k);
      if (k === 'atX' || k === 'atY') continue;
      if (k === 'steelModulus') input.placeholder = tidy(toShown(k, STEEL_E_START, system));
      if (k === 'barStock') { input.placeholder = tidy(toShown(k, 12000, system)); }
      if (k in SPRAY_START) { input.placeholder = tidy(toShown(k, SPRAY_START[k], system)); }
      if (k === 'sprayConcreteWaste') input.placeholder = tidy(d.waste * 100);
      if (k in GOVERNED) {
        const b = r.basis[k], g = GOVERNED[k];
        input.placeholder = tidy(toShown(k, b.value, system));
        hint.textContent = t('dome.from.' + b.from) + (b.limit !== null ? ' · ' + t(g.how === 'value' ? 'dome.limit.value' : 'dome.limit.min', { v: fx(toShown(k, b.limit, system), 4) }) : '');
        hint.className = b.from === 'start' ? 'dome-warn' : '';
      } else { const bad = r.inputProblems.find((p) => p.field === k); hint.textContent = bad ? t('dome.err.' + bad.why, { lo: fx(toShown(k, bad.lo, system), 2), hi: fx(toShown(k, bad.hi, system), 2) }) : ''; hint.className = bad ? 'dome-err' : ''; }
      if ((k === 'barStock' || k in SPRAY_START) && (raw[k] === undefined || raw[k] === '') && !r.inputProblems.some((p) => p.field === k)) { hint.textContent = t('dome.from.start'); hint.className = 'dome-warn'; }
      // 0.12 DOME.11: a lap, a bend diameter or a hook extension the spec pack gives fills the empty box (the clause is in the Bars remarks)
      { const rb = r.rebar, fill = rb ? { barLapDia: rb.lapFrom === 'pack' ? rb.lapMult : null, barBend: rb.bends && rb.bends.bendFrom === 'pack' ? rb.bends.bend : null, barHookExt: rb.bends && rb.bends.extFrom === 'pack' ? rb.bends.ext : null }[k] : null;
        if (fill && (raw[k] === undefined || raw[k] === '')) { input.placeholder = tidy(fill); hint.textContent = t('dome.from.pack'); hint.className = ''; } }
    }
    // 0.12.1: a typed bar, tie or dowel spacing below the minimum is allowed and warned about, beside its box, with what it makes
    for (const w of (r.rebar && r.rebar.spacingWarnings) || []) { const h = hints.get(w.field); if (h) { const f = (mm) => fx(toShown(w.field, mm, system), 3) + ' ' + fieldUnit(w.field, system); h.textContent = t('dome.bars.spacing.min.box', { typed: f(w.typed), min: f(w.min), bars: w.bars, secs: Math.max(1, Math.round(w.ms / 1000)) }); h.className = 'dome-warn'; } }
    const isTorus = d.shape === 'torus';
    for (const k of ['torusWidth']) { const lab = inputs.get(k) && inputs.get(k).closest('label'); if (lab) lab.hidden = !isTorus; }
    { const partOn = isTorus && Number(raw.torusOpen) > 0; partFields.hidden = !partOn; partSketch.hidden = !isTorus; partNote.hidden = !partOn;
      const shapeSel = inputs.get('shape'); if (shapeSel && document.activeElement !== shapeSel) shapeSel.value = shapeShown();
      if (isTorus) partSketch.replaceChildren(drawSketch(d));
      const legacy = partOn && (raw.torusEnds === 'wall' || raw.torusEnds === 'open'), rounded = partOn && !legacy, asked = porchAsked(d);
      for (const k of PART_FIELDS) { const lab = inputs.get(k) && inputs.get(k).closest('label'); if (!lab) continue; lab.hidden = k === 'torusEnds' ? false : (k === 'torusEnd1' || k === 'torusEnd2') ? !rounded : false; }
      endsNote.hidden = !legacy; endsNote.textContent = legacy ? t('dome.ends.concern') : '';
      porchBox.hidden = !(rounded && (asked[0] || asked[1]));
      if (partOn) { const [lo, hi] = partOpenLimits(d); partNote.textContent = t('dome.part.limits', { lo: fx(lo, 1), hi: fx(hi, 1) }) + ' ' + t('dome.part.ends.' + (rounded ? 'each' : d.torusEnds));
        for (const k of ['torusOpen', 'torusOpenAz']) { const inp = inputs.get(k); if (inp && document.activeElement !== inp) inp.value = raw[k] === undefined ? '' : tidy(Number(raw[k])); }
        for (const k of ['torusEnd1', 'torusEnd2']) { const inp = inputs.get(k); if (inp && document.activeElement !== inp) inp.value = raw[k] === 'exterior' ? 'exterior' : 'interior'; }
        const es = inputs.get('torusEnds'); if (es && document.activeElement !== es) es.value = raw.torusEnds || 'dome'; }
      if (!porchBox.hidden) {
        const pf = r.built.layout.torus && r.built.layout.torus.part && r.built.layout.torus.part.porchFigures;
        porchNote.textContent = t('dome.porch.help'); porchWarn.textContent = t('dome.porch.notcovered');
        for (const [k, fig] of [['porchDepth', 'depth'], ['porchWall', 'wall'], ['porchArchWidth', 'archWidth'], ['porchArchHeight', 'archHeight']]) {
          const inp = inputs.get(k), hint = hints.get(k); if (!inp || !pf || !pf.ok) continue;
          const typed = raw[k] !== undefined && raw[k] !== '';
          inp.placeholder = typed ? '' : tidy(toShown(k, pf[fig], system));
          if (hint && !r.inputProblems.some((p) => p.field === k)) { hint.textContent = typed ? t('dome.from.yours') : t('dome.from.start'); hint.className = typed ? '' : 'dome-warn'; }
        }
      } }
    for (const lab of openBox.querySelectorAll('[data-dome-open-face]')) lab.hidden = !isTorus;
    for (const row of openBox.querySelectorAll('.dome-open')) row.classList.toggle('dome-open-face', isTorus);
    for (const [k, on] of [['plan', !isTorus], ['width', d.plan === 'oval'], ['straight', d.plan === 'long']]) { const lab = inputs.get(k) && inputs.get(k).closest('label'); if (lab) lab.hidden = !on; }
    showPattern(r);
    drawBox.checked = raw.barDraw === true || raw.barDraw === 'true';
    tallRow.hidden = d.shape !== 'sphere'; tallBox.checked = raw.tallSphere === true || raw.tallSphere === 'true';
    const floorBad = r.inputProblems.filter((p) => p.field === 'floors');
    floorNote.replaceChildren(...floorBad.map((p) => el('p', { className: 'dome-note dome-err' }, t('dome.err.' + p.why, { n: p.n, part: p.part ? t('dome.fl.' + p.part) : '', lo: fx(p.part && p.part !== 'holeAz' ? toShown(p.part, p.lo, system) : p.lo, 2), hi: fx(p.part && p.part !== 'holeAz' ? toShown(p.part, p.hi, system) : p.hi, 2) }))));
    addFloor.disabled = floors().length >= MAX_FLOORS;
    const openBad = r.inputProblems.filter((p) => p.field === 'openings');
    openNote.replaceChildren(...openBad.map((p) => el('p', { className: 'dome-note dome-err' }, t('dome.err.' + p.why, { n: p.n, part: p.part ? t('dome.o.' + p.part) : '', lo: fx(p.part && p.part !== 'az' ? toShown(p.part, p.lo, system) : p.lo, 2), hi: fx(p.part && p.part !== 'az' ? toShown(p.part, p.hi, system) : p.hi, 2) }))));
    addOpening.disabled = openings().length >= MAX_OPENINGS;
    joinNote.replaceChildren(...r.inputProblems.filter((p) => p.field === 'joined').map((p) => el('p', { className: 'dome-note dome-err' }, t('dome.err.' + p.why, { n: p.n, part: p.part ? t('dome.join.' + p.part) : '', lo: fx(p.part ? toShown(JF(p.part), p.lo, system) : p.lo, 2), hi: fx(p.part ? toShown(JF(p.part), p.hi, system) : p.hi, 2) }))));
    addJoin.disabled = joined().length >= MAX_JOINED;
    const s = spec();
    specTable.replaceChildren(s ? el('div', {},
      el('p', { className: 'dome-note' }, s.origin === 'yours' ? t('dome.own.kind', { yours: s.counts.yours || 0, kept: s.counts.primary + s.counts.secondary }) : t('dome.spec.counts', { primary: s.counts.primary, secondary: s.counts.secondary, none: s.counts.none })),
      table(Object.values(s.values).map((v) => ({ cls: v.read === 'none' ? 'dome-warn' : '', cells: [t('dome.rule.' + v.rule), v.read === 'none' ? t('dome.read.none') : v.label + (v.us ? ' (' + v.us.trim() + ')' : ''), v.read === 'none' ? '' : citation(s, v), v.read === 'none' ? '' : t('dome.read.' + v.read)] }))),
      Object.keys(s.more || {}).length ? el('div', { 'data-dome-more': '' }, el('p', { className: 'dome-note' }, t('dome.spec.more')), el('ul', {}, ...Object.values(s.more).map((v) => el('li', { className: v.read === 'none' ? 'dome-warn' : '' }, t('dome.rule.' + v.rule) + ': ' + (v.read === 'none' ? t('dome.read.none') : v.label + ' (' + citation(s, v) + '; ' + t('dome.read.' + v.read) + ')'))))) : null,
      s.notes ? el('p', { className: 'dome-note' }, s.notes) : null) : '');
    try { pic.replaceChildren(picture(r.sheet || sheetEnts(r, words()), system)); placeTool.attachPlan(pic.querySelector('svg')); } catch { pic.replaceChildren(); }   // FX.576: the openings in the plan are clickable
    const issues = [
      ...r.checks.map((x) => ({ sev: x.severity, text: (x.key === 'dome.issue.read' ? t('dome.rule.' + x.vars.rule) + ': ' + x.vars.text : t(x.key, { ...x.vars, what: x.vars.what ? t('dome.f.' + x.vars.what) : '', value: fx(x.vars.value, 4), limit: fx(x.vars.limit, 4) })) + (x.cite ? ' — ' + x.cite + ' (' + t('dome.read.' + x.read) + ')' : ''), code: x.code })),
      ...r.problems.map((p) => ({ sev: 'warning', text: t('dome.problem.' + p.code + (p.code === 'free.bounds' && r.shell ? '.shell' : ''), p.vars), code: 'dome.' + p.code + (p.vars && p.vars.n && /^opening/.test(p.code) ? '.' + p.vars.n : '') })),
    ];
    // the force figures are drawn once for a round dome and once per principal section for an oval, a long plan or joined domes (bounds, labelled so)
    const forcePart = (r) => {
    if (r.forces.partial) return [   // 0.12.1 (partial ring): no closed solution is printed; the shell analysis is the analysis
      el('h4', {}, t('dome.report.forces')),
      el('p', { className: 'dome-note dome-warn' }, t('dome.forces.notice')),
      el('p', { className: 'dome-note dome-warn', 'data-dome-part-not': '' }, t('dome.part.notcovered')),
      el('p', { className: 'dome-note', 'data-dome-part-shell': '' }, t('dome.part.shell')),
    ];
    const F = r.forces.factors;
    const isTor = d.shape === 'torus';
    const facts = (c) => {
      const L = c.label, parts = [];
      if (L.dead !== undefined) parts.push(fx(L.dead) + (L.deadMin !== undefined && L.deadMin !== L.dead ? ' / ' + fx(L.deadMin) : '') + ' × ' + t('dome.w.dead'));
      if (L.snow) parts.push(fx(L.snow) + ' × ' + t('dome.w.snow'));
      if (L.live) parts.push(fx(L.live) + ' × ' + t('dome.w.live'));
      if (L.wind) parts.push(fx(L.wind) + ' × ' + t('dome.w.wind'));
      if (L.seismic) parts.push(fx(L.seismic) + ' × ' + t('dome.w.seismic'));
      return parts.join(' + ');
    };
    const title = (id, c) => el('p', { className: 'dome-note' }, el('strong', {}, t('dome.case.' + id)), ' · ' + facts(c));
    const sign = (v, unit, dp = 2) => U(v, unit, dp);
    const symBlocks = ['dead', 'snow'].filter((id) => r.forces.cases[id]).map((id) => { const c = r.forces.cases[id]; return el('div', { 'data-dome-case': id },
      title(id, c),
      table([{ head: true, cells: [t('dome.fc.angle'), t('dome.fc.thickness', { u: shown(1, 'mm', system).unit }), t('dome.fc.nphi', { u: shown(1, 'kN/m', system).unit }), t('dome.fc.ntheta', { u: shown(1, 'kN/m', system).unit }), t('dome.fc.sphi', { u: shown(1, 'MPa', system).unit }), t('dome.fc.stheta', { u: shown(1, 'MPa', system).unit })] },
        ...c.stations.map((x) => ({ cells: [fx(x.phiDeg, 1) + '°' + (x.side ? ' ' + t('dome.torus.side.' + x.side) : ''), fx(shown(x.t, 'mm', system).value, system === 'imperial' ? 2 : 0), fx(shown(x.nPhi, 'kN/m', system).value), fx(shown(x.nTheta, 'kN/m', system).value), fx(shown(x.sPhi, 'MPa', system).value, system === 'imperial' ? 1 : 3), fx(shown(x.sTheta, 'MPa', system).value, system === 'imperial' ? 1 : 3)] }))], 'dome-num'),
      table([
        [t('dome.fc.load'), U(c.domeLoad, 'kN', 1)],
        [t('dome.fc.maxc'), U(c.maxCompression.stress, 'MPa', system === 'imperial' ? 0 : 3)],
        [t('dome.fc.hoop'), c.maxHoopTension ? U(c.maxHoopTension.n, 'kN/m') + (c.hoopZeroDeg !== null ? ' · ' + t('dome.fc.hoopfrom', { deg: fx(c.hoopZeroDeg, 1) }) : '') : t('dome.fc.nohoop')],
        [t('dome.fc.thrust'), U(c.base.thrust, 'kN/m')],
        [t('dome.fc.ring'), U(c.base.ringTension, 'kN', 1)],
        [t('dome.fc.vertical'), U(c.floor.vertical, 'kN/m')],
        [t('dome.fc.bearing'), U(c.bearing, 'kPa', system === 'imperial' ? 0 : 1)],
        ...(c.inner ? [[t('dome.torus.inner.vertical'), U(c.floor.innerVertical, 'kN/m')], [t('dome.torus.inner.thrust'), U(c.inner.thrust, 'kN/m')], [t('dome.torus.inner.ring'), U(c.inner.ringTension, 'kN', 1)]] : []),
        ...(c.ringSteel !== null ? [[t('dome.fc.ringsteel'), U(c.ringSteel, 'mm2', system === 'imperial' ? 2 : 0) + ' · ' + t('dome.fc.atstress', { stress: U(d.steelStress, 'MPa', 0) })]] : []),
        ...(c.hoopSteel !== null ? [[t('dome.fc.hoopsteel'), U(c.hoopSteel, 'mm2/m', system === 'imperial' ? 3 : 0) + ' · ' + t('dome.fc.atstress', { stress: U(d.steelStress, 'MPa', 0) })]] : []),
      ].map((cells) => ({ cells })))); });
    const latBlocks = ['wind', 'seismic'].filter((id) => r.forces.cases[id]).map((id) => { const c = r.forces.cases[id]; return el('div', { 'data-dome-case': id },
      title(id, c),
      el('p', { className: 'dome-note' }, t('dome.lat.' + id)),
      table([{ head: true, cells: [t('dome.lat.z', { u: shown(1, 'm', system).unit }), t('dome.lat.n', { u: shown(1, 'kN/m', system).unit }), t('dome.lat.s', { u: shown(1, 'kN/m', system).unit }), t('dome.lat.nt', { u: shown(1, 'kN/m', system).unit })] },
        ...c.stations.map((x) => ({ cells: [fx(shown(x.z / 1000, 'm', system).value), fx(shown(x.n, 'kN/m', system).value, 3), fx(shown(x.s, 'kN/m', system).value, 3), fx(shown(x.nTheta, 'kN/m', system).value, 3)] }))], 'dome-num'),
      table([
        [t('dome.lat.shear'), U(c.baseShear, 'kN', 1)],
        [t('dome.lat.turn'), U(c.overturning, 'kN·m', 1)],
        [t('dome.lat.floor'), '± ' + U(c.floor.n, 'kN/m')],
        [t('dome.lat.floormax'), U(c.floor.withDead.max, 'kN/m') + ' · ' + t(c.floor.withDead.max > 0 ? 'dome.lat.uplift' : 'dome.lat.nouplift')],
        [t('dome.lat.floormin'), U(c.floor.withDead.min, 'kN/m')],
        [t('dome.lat.along'), U(c.maxAlong.tension, 'kN/m') + ' / ' + U(c.maxAlong.compression, 'kN/m')],
        [t('dome.lat.round'), U(c.maxRound.tension, 'kN/m') + ' / ' + U(c.maxRound.compression, 'kN/m')],
        [t('dome.lat.maxshear'), U(c.maxShear, 'kN/m')],
        ...(c.upliftSteel !== null ? [[t('dome.lat.upsteel'), U(c.upliftSteel, 'mm2/m', system === 'imperial' ? 3 : 0) + ' · ' + t('dome.fc.atstress', { stress: U(d.steelStress, 'MPa', 0) })]] : []),
      ].map((cells) => ({ cells })))); });
    const B = r.bending, where = (x) => t('dome.b.at', { z: U(x.z / 1000, 'm'), dir: t('dome.b.dir.' + x.dir), face: x.face ? t('dome.b.face.' + x.face) : '' });
    const bendBlocks = Object.entries(B.cases).map(([id, c]) => el('div', { 'data-dome-bend': id },
      title(id, r.forces.cases[id] || c),
      ...(id === 'thermal' ? [el('p', { className: 'dome-note dome-warn', 'data-dome-thermal-note': '' }, t('dome.thermal.note', { e: fx(c.strain * 1e6, 1), k: fx(c.curvature * 1e6, 2), alpha: c.alphaFrom === null ? t('dome.thermal.noalpha') : fx(c.alpha * 1e6, 2) + ' ' + t('dome.thermal.perk') + (c.alphaFrom === 'start' ? ' (' + t('dome.thermal.start') + ')' : '') }))] : []),
      table([{ head: true, cells: [t('dome.lat.z', { u: shown(1, 'm', system).unit }), t('dome.fc.nphi', { u: shown(1, 'kN/m', system).unit }), t('dome.fc.ntheta', { u: shown(1, 'kN/m', system).unit }), t('dome.b.malong', { u: shown(1, 'kN·m/m', system).unit }), t('dome.b.mround', { u: shown(1, 'kN·m/m', system).unit })] },
        ...c.stations.map((x) => ({ cells: [fx(shown(x.z / 1000, 'm', system).value) + (x.side ? ' ' + t('dome.torus.side.' + x.side) : ''), fx(shown(x.nAlong, 'kN/m', system).value), fx(shown(x.nRound, 'kN/m', system).value), fx(shown(x.mAlong, 'kN·m/m', system).value, 3), fx(shown(x.mRound, 'kN·m/m', system).value, 3)] }))], 'dome-num'),
      table([
        [t('dome.b.basem'), U(c.baseMoment, 'kN·m/m', 3)],
        [t('dome.b.maxm'), U(c.maxMoment.m, 'kN·m/m', 3) + ' · ' + where(c.maxMoment)],
        [t('dome.b.push'), U(c.basePush, 'kN/m')],
        [t('dome.b.ring'), U(c.ringTension, 'kN', 1)],
        [t('dome.b.maxt'), c.maxTension ? U(c.maxTension.stress, 'MPa', system === 'imperial' ? 0 : 3) + ' · ' + where(c.maxTension) : t('dome.b.notension')],
        [t('dome.b.maxc'), U(c.maxCompression.stress, 'MPa', system === 'imperial' ? 0 : 3) + ' · ' + where(c.maxCompression)],
        [t('dome.b.crown'), U(c.crownDrop, 'mm', 3)],
        [t('dome.b.spread'), U(c.baseSpread, 'mm', 3)],
        ...(c.inner ? [[t('dome.torus.inner.basem'), U(c.inner.baseMoment, 'kN·m/m', 3)], [t('dome.torus.inner.push'), U(c.inner.basePush, 'kN/m')], [t('dome.torus.inner.ring'), U(c.inner.ringTension, 'kN', 1)]] : []),
      ].map((cells) => ({ cells })))));
    const bk = isTor ? (r.forces.torus && r.forces.torus.buckling) : r.forces.buckling;
    return [
      el('h4', {}, t('dome.report.forces')),
      el('p', { className: 'dome-note dome-warn' }, t('dome.forces.notice')),
      el('p', { className: 'dome-note' }, t('dome.forces.legend')),
      el('p', { className: 'dome-note' + (r.forces.unfactored ? ' dome-warn' : ''), 'data-dome-factored': r.forces.unfactored ? '0' : '1' }, t(r.forces.unfactored ? unfactoredWhy(r.spec).key : 'dome.forces.factored', { dead: fx(F.dead), alone: fx(F.deadAlone), min: fx(F.deadMin), snow: fx(F.snow), wind: fx(F.wind), seismic: fx(F.seismic), live: fx(F.live), spec: r.spec ? r.spec.name : '', what: unfactoredWhy(r.spec).words.map((w) => t(w)).join(', ') })),
      ...symBlocks, ...latBlocks,
      el('h4', {}, t('dome.report.bending')),
      el('p', { className: 'dome-note dome-warn' }, t('dome.b.notice', { base: t('dome.opt.baseFix.' + B.base) })),
      ...(B.failed ? [el('p', { className: 'dome-note dome-err' }, t('dome.problem.bending.failed'))] : bendBlocks),
      ...forcesBlocks({ r, t, el, table, U, fx, shown, system, title }),
      el('h4', {}, t('dome.report.buckling')),
      el('p', { className: 'dome-note dome-warn' }, t('dome.bk.notice')),
      ...(isTor ? [el('p', { className: 'dome-note dome-warn', 'data-dome-torus-not': '' }, t('dome.torus.notcovered'))] : []),
      ...(isTor ? [el('p', { className: 'dome-note', 'data-dome-torus-bk': '' }, bk ? t('dome.torus.bk', { r1: U(bk.r1 / 1000, 'm', 2), r2: U(bk.r2 / 1000, 'm', 2), limit: fx(bk.limit, 0) }) : t('dome.torus.bk.none'))] : []),
      bk ? table([
        [t('dome.bk.classical'), U(bk.classical, 'kPa', system === 'imperial' ? 0 : 1)],
        [t('dome.bk.pressure'), U(bk.pressure, 'kPa', system === 'imperial' ? 1 : 3) + ' · ' + t('dome.bk.where', { deg: fx(bk.phiDeg, 1) })],
        [t('dome.bk.ratio'), fx(bk.ratio, 1)],
        [t('dome.bk.reduced'), bk.reduced === null ? t('dome.bk.noreduce') : fx(bk.reduced, 2) + ' · ' + t('dome.bk.with', { k: fx(d.knockdown, 3) })],
      ].map((cells) => ({ cells }))) : null,
      // 0.12.1 (fe3-nonlinear): the closed figure is a local estimate; when the shell analysis' buckling has been run (same design), its figure sits beside it
      bk ? el('p', { className: 'dome-note', 'data-dome-bk-local': '' }, t('dome.fe3.bk.local')) : null,
      r.buckling && r.buckling.modes && r.buckling.modes.length ? el('p', { className: 'dome-note', 'data-dome-bk-shell': '' }, t('dome.fe3.bk.beside', { lambda: fx(r.buckling.modes[0].lambda, 1), closed: bk ? fx(bk.ratio, 1) : '–' })) : null,
      r.forces.openings.length ? el('h4', {}, t('dome.report.openforces')) : null,
      r.forces.openings.length ? el('p', { className: 'dome-note dome-warn' }, t('dome.of.notice')) : null,
      r.forces.openings.length ? table([{ head: true, cells: [t('dome.o.kind'), t('dome.of.along', { u: shown(1, 'kN', system).unit }), t('dome.of.side', { u: shown(1, 'kN', system).unit }), t('dome.of.round', { u: shown(1, 'kN', system).unit })] },
        ...r.forces.openings.map((o) => ({ cells: [t('dome.opt.kind.' + o.kind) + ' ' + o.n, fx(shown(o.along, 'kN', system).value, 1), fx(shown(o.alongEachSide, 'kN', system).value, 1), fx(shown(o.round, 'kN', system).value, 1) + (o.roundSteel !== null ? ' · ' + U(o.roundSteel, 'mm2', system === 'imperial' ? 2 : 0) : '')] }))], 'dome-num') : null,
      ...openingBendingBlocks({ r, t, el, table, U, fx, shown, system })
    ];
    };
    const isTor = d.shape === 'torus', M = r.built.metrics;
    const supportNote = find('[data-dome-support-note]'); if (supportNote) supportNote.textContent = t('dome.floors.' + d.floorSupport);
    const shapeNotes = [
      ...(isTor ? [el('p', { className: 'dome-note dome-warn', 'data-dome-torus-note': '' }, t(d.torusOpen > 0 ? 'dome.part.note' : 'dome.torus.note'))] : []),
      ...(M.widestDiameter > d.diameter + 1e-6 ? [el('p', { className: 'dome-note', 'data-dome-tall-note': '' }, t('dome.tall.note', { diameter: U(M.widestDiameter / 1000, 'm'), height: U(M.widestHeight / 1000, 'm') }))] : []),
    ];
    const fr = M.floors || [];
    const floorBlocks = fr.length ? [
      el('h4', {}, t('dome.report.floors')),
      el('p', { className: 'dome-note' }, t('dome.floors.' + d.floorSupport)),
      table([{ head: true, cells: [t('dome.fl.n'), t('dome.fl.level'), t('dome.fl.area'), t('dome.fl.headroom'), t('dome.fl.clear'), t('dome.fl.volume'), t('dome.fl.weight')] },
        ...fr.map((f) => ({ cls: f.used ? '' : 'dome-warn', cells: [String(f.n) + (f.hole ? ' ' + t('dome.fl.withhole') : ''), U(f.level / 1000, 'm'), f.used ? U(f.area / 1e6, 'm2') : '–', f.used ? U(f.headroomArea / 1e6, 'm2') : '–',
          f.used ? U(f.clear / 1000, 'm') + ' ' + t('dome.fl.clearto.' + f.clearTo) : '–', f.used ? U(f.volume / 1e9, 'm3') : '–', f.used ? U(f.weight, 'kN', 1) + (f.loadKN > 0 ? ' + ' + U(f.loadKN, 'kN', 1) : '') : '–'] }))], 'dome-num'),
    ] : [];
    out.replaceChildren(...[
      (M.free && M.free.grid === 'coarse') || r.preview ? el('p', { className: 'dome-note', 'data-dome-refining': '' }, el('i', { className: 'bi bi-hourglass-split' }), ' ' + t(r.preview ? 'dome.refining.preview' : 'dome.refining')) : null,   // 0.12 DOME.11: typing now, the exact figures follow
      el('h4', {}, t('dome.report.quantities')),
      table(r.quantities.rows.map((q) => ({ cells: [t('dome.q.' + q.id), U(q.value, q.unit) + (q.note ? ' · ' + t('dome.q.' + q.note) : '')] }))),
      ...shapeNotes,
      ...floorBlocks,
      ...barsBlocks({ r, t, el, table, U, fx, shown, system, lay: barsLay() }),
      ...sprayBlocks({ r, t, el, table, U, fx, shown, system }),
      r.quantities.bars ? el('p', { className: 'dome-note' }, t('dome.bars.ratio', { crown: fx(r.quantities.bars.ratioCrown, 5), base: fx(r.quantities.bars.ratioBase, 5), want: fx(d.rebarRatio, 5) })) : null,
      ...(r.principal ? [el('p', { className: 'dome-note dome-warn', 'data-dome-free-notice': '' }, t(r.shell ? 'dome.fe3.bounds' : 'dome.free.notice')), el('p', { className: 'dome-note dome-warn', 'data-dome-free-not': '' }, t((r.shell ? 'dome.fe3.notcovered.' : 'dome.free.notcovered.') + (d.joined.length ? 'joined' : d.plan)))] : []),
      ...(r.principal ? r.principal.flatMap((sc) => [el('h4', { 'data-dome-section': sc.id }, t('dome.free.section') + ': ' + t('dome.free.id.' + sc.id.replace(/\d+$/, '')) + (/\d+$/.test(sc.id) ? ' ' + sc.id.replace(/^\D+/, '') : '') + ' · ' + U(sc.span / 1000, 'm') + ' / ' + U(sc.rise / 1000, 'm')), ...forcePart({ ...r, forces: sc.forces, bending: sc.bending })]) : forcePart(r)),
      el('h4', {}, t('dome.report.checks')),
      issues.length ? table(issues.map((i) => ({ cls: i.sev === 'error' ? 'dome-err' : i.sev === 'warning' ? 'dome-warn' : '', cells: [t('dome.sev.' + i.sev), i.text] }))) : el('p', { className: 'dome-note' }, s ? t('dome.check.none') : t('dome.spec.nonecheck')),
    ].filter((n) => n !== null && n !== undefined && n !== false));   // a null child would print the word "null"
    if (host.problems) { try { host.problems.set(issues.filter((i) => i.sev !== 'info').map((i) => ({ code: i.code, part: i.code, severity: i.sev === 'error' ? 'error' : 'warning', text: i.text, about: [] }))); } catch { /* a build without Problems */ } }
    preview.schedule(r, () => view3d.open || !!(steps && steps.shows3d()));
    rampsPanel.update(r);   // 0.12 DOME.11 (ramps)
    pitPanel.update(r);   // 0.12.1 DOME.13: the design checks; the count is on the section's header
    tabCount.textContent = t(pitPanel.count() ? 'dome.dc.count' : 'dome.dc.none', { n: pitPanel.count() });
    { const cs = find('[data-dome-sec="checks"] > summary'); if (cs) cs.textContent = t('dome.sec.checks') + (pitPanel.count() ? ' (' + pitPanel.count() + ')' : ''); }
    shellPanel.update(r, { table, U, fx, shown, system });   // 0.12 DOME.11: redraws the shell analysis' results, marks them stale when the design changed
    notify();   // 0.12 DOME.11: a host that follows the panel (Keep in step) hears about every build
    if (steps) steps.update(r);
    if (!useCoarse) placeTool.update();   // 0.12.1 DOME.19: a tool in use follows the design
    return r;
  }

  const fold = (id, open, ...kids) => el('details', { open, 'data-dome-sec': id }, el('summary', {}, t('dome.sec.' + id)), ...kids);
  const HELP = { shape: 'dome.shape.help', shell: 'dome.governed.help', factors: 'dome.factors.help', loads: 'dome.loads.help', long: 'dome.long.help', thermal: 'dome.thermal.help', bars: 'dome.bars.help', spray: 'dome.spray.help' };
  const sec = ([id, keys], open) => fold(id, open, HELP[id] ? el('p', { className: 'dome-note' }, t(HELP[id])) : null, el('div', { className: 'dome-grid' }, keys.map(field)), id === 'shape' ? el('div', {}, tallRow, partFields, endsNote, porchBox, partNote, partSketch) : id === 'bars' ? drawRow : id === 'long' ? patRow() : null);
  /** The 3D preview section: the one <details> and its canvas stay the same nodes across redraws of the panel; opening it builds the triangles. */
  const fold3d = (open) => { view3d.replaceChildren(el('summary', {}, t('dome.sec.view3d')), preview.node); view3d.open = open; return view3d; };
  view3d.addEventListener('toggle', () => { if (view3d.open && current) preview.now(current); });
  // 0.12.1 DOME.17: the step-by-step window takes these nodes (never copies of them) and gives them back when it is closed (stepwindow.js)
  let parts = null, steps = null, handingOver = false;
  // 0.12.1 DOME.19: "Place on the shell". It adds an ordinary opening to this design's list (the one list), which is then edited and removed there like any other
  const placeTool = mountPlaceTool({ t, el, sys, units: { fieldUnit, toShown, fromShown, tidy }, result: () => current, spec: () => spec(), raw: () => raw, host: host.planPlace || null,
    window: () => (steps && !steps.closed ? steps : null),
    closeWindow: () => { if (!steps) return; handingOver = true; try { steps.close(); } finally { handingOver = false; } },
    planSvg: (r) => picture(planEnts(r, words()), sys()),
    onSelect: () => { drawOpenings(); const row = openBox.querySelector('[data-selected]'); if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' }); },   // FX.576: the row of the opening being moved is marked
    apply: (patch, index) => {
      raw = { ...raw, ...patch }; moreOpen.add(index); save();
      for (const k of ['frameWidth', 'frameExtra']) if (k in patch) { const i = inputs.get(k); if (i) i.value = tidy(toShown(k, raw[k], sys())); }
      drawOpenings(); refresh(true);
    } });
  const find = (sel) => root.querySelector(sel) || (steps ? steps.node.querySelector(sel) : null);
  const primary = () => buttons.find((b) => b.id === 'place' || b.id === 'draw') || null;
  const stepsBtn = el('button', { type: 'button', className: 'btn-line', 'data-dome-act': 'steps', onclick: () => openSteps() }, el('i', { className: 'bi bi-window-stack', 'aria-hidden': 'true' }), ' ' + t('dome.steps.open'));
  function openSteps(opts = {}) {
    if (steps) { if (opts.step) steps.go(opts.step); return steps; }
    if (!parts) return null;
    placeTool.cancel();
    const main = primary();
    const winBar = makeBar();
    steps = mountStepWindow({ t, el, preview, storage: host.storage, title: opts.title, step: opts.step, undoBar: winBar.node, parts: () => parts, result: () => current,
      primary: main ? { id: main.id, label: main.label } : null, runPrimary: () => run(main.run),
      onStep: (id) => { if (id !== 'openings' && placeTool.active) placeTool.cancel(); }, onEscapeTool: () => placeTool.cancel(),
      onClosed: (message) => { steps = null; bars.delete(winBar); if (!handingOver) placeTool.cancel(); if (current) preview.schedule(current, () => view3d.open); if (message && host.said) { try { host.said(message); } catch { /* the app's status line is a courtesy */ } } } });
    if (current) steps.update(current);
    return steps;
  }
  /** Build the whole panel (again when the units change: every box is then shown in the other system). */
  function render() {
    // while the step window has the sections, their folds are read from them (they are not under the tab's root)
    const had = parts ? [...parts.sections.values(), view3d] : [];
    const openNow = new Set(had.filter((n) => n.open).map((n) => n.getAttribute('data-dome-sec')));
    const was = had.length > 0, isOpen = (id, first) => (was ? openNow.has(id) : first);
    inputs.clear(); hints.clear();
    partFields.replaceChildren(...PART_FIELDS.map(field)); porchGrid.replaceChildren(...PORCH_FIELDS.map(field));   // made again with the rest: boxes made only once were forgotten here, and "Ends" stayed blank
    drawOpenings(); drawFloors(); drawJoined(); everyShow(); rampsPanel.draw(); pitPanel.draw();
    const box = el('div', { className: 'dome-panel' },
      el('p', { className: 'dome-note dome-warn' }, t('dome.notice')),
      el('div', { className: 'dome-row' }, stepsBtn, newPanelBar()),
      ...(host.notes || []).map((n) => el('p', { className: 'dome-note' }, n)),
      ...SECTIONS.slice(0, 4).map((x, i) => sec(x, isOpen(x[0], i === 0))),
      fold('openings', isOpen('openings', false), placeTool.node, el('p', { className: 'dome-note' }, t('dome.o.help')), openBox, openNote, ringNote, el('div', { className: 'dome-row' }, addOpening), archRow,
        el('p', { className: 'dome-note' }, t('dome.frame.help')), el('div', { className: 'dome-grid' }, ['frameWidth', 'frameExtra'].map(field))),
      fold('floors', isOpen('floors', false), el('p', { className: 'dome-note' }, t('dome.fl.help')), el('div', { className: 'dome-grid' }, field('floorSupport')), el('p', { className: 'dome-note', 'data-dome-support-note': '' }), floorBox, floorNote, el('div', { className: 'dome-row' }, addFloor), everyRow, everyAsk, everyNote,
        el('p', { className: 'dome-note' }, t('dome.fl.framed.note')), el('div', { className: 'dome-grid', 'data-dome-top': '' }, field('topCeiling'), field('ceilingHeight')), el('p', { className: 'dome-note' }, t('dome.fl.ceiling.note'))),
      fold('ramps', isOpen('ramps', false), rampsPanel.node),
      fold('services', isOpen('services', false), pitPanel.services),
      // 0.12 DOME.18: domes are joined in the model now (BimCraft: drag them together); the old boxes stay only for a design that already has joined domes of its own
      fold('join', isOpen('join', false), ...(joined().length
        ? [el('p', { className: 'dome-note dome-warn', 'data-dome-joinwhere': 'saved' }, t('dome.join18.saved')), el('p', { className: 'dome-note' }, t('dome.join.help')), joinBox, joinNote, el('div', { className: 'dome-row' }, addJoin), el('p', { className: 'dome-note' }, t('dome.join.note'))]
        : [el('p', { className: 'dome-note', 'data-dome-joinwhere': 'new' }, t(host.joinsInModel ? 'dome.join18.where' : 'dome.join18.where.other')), joinNote])),
      // each section is found by its own id: a list index here went stale when 'thermal' was added to SECTIONS (the open state of the folds then followed the wrong names)
      ...['bars', 'spray', 'loads', 'factors', 'long', 'thermal'].map((id) => sec(SECTIONS.find((x) => x[0] === id), isOpen(id, false))),
      host.position ? fold('place', isOpen('place', false), el('div', { className: 'dome-grid' }, ['atX', 'atY'].map(field))) : null,
      fold('spec', isOpen('spec', true), el('label', { className: 'dome-field' }, el('span', {}, t('dome.spec.label')), specSel), specNote, specTable),
      fold('ownspec', isOpen('ownspec', false), own.node),
      fold3d(isOpen('view3d', false)),
      fold('checks', isOpen('checks', true), checksBody()),
      fold('result', isOpen('result', true), el('div', { className: 'dome-row' }, bigBtn), pic, out),
      fold('analysis', isOpen('analysis', false), shellPanel.node),
      actions, status);
    root.replaceChildren(box);
    const sections = new Map([...box.children].filter((n) => n.matches('details[data-dome-sec]') && n !== view3d).map((n) => [n.getAttribute('data-dome-sec'), n]));
    parts = { box, sections, actions, status, pic, bigRow: bigBtn.parentElement, view3d };
    if (steps) steps.adopt();
    return refresh();
  }
  const onSay = (e) => { try { status.textContent = String(e.detail && e.detail.text || ''); status.className = 'dome-note'; } catch { /* the panel is gone */ } };   // 0.12 DOME.11: a host's Keep in step line (keepstep.js say)
  addEventListener('cc-dome-say', onSay);
  const onSpecs = () => refresh();
  addEventListener(SPEC_EVENT, onSpecs);
  render();
  return {
    openSteps, get steps() { return steps; },
    result: () => { ensureFine(); return current; }, refresh,
    /** DOME.32: the last result as it stands, never forcing a build on the page's thread (null before the first one); a build still running announces itself with the `cc-dome-fine` event when it is done. */
    peek: () => current, building: () => !!fineJob,
    applyFix(patch) { if (patch && patch.open) return openSection(patch.open); raw = applyPatch(raw, patch); save(); return render(); },   // 0.12 DOME.22: a finding's own button, pressed in the host's Design checks tab
    /** 0.12 DOME.18: a whole stored input in the boxes (nothing of the present one is kept), as when a dome of the model is opened again. */
    load(input, spec = null) { raw = { ...(input || {}) }; specId = spec && spec.id ? spec.id : specId; save(); hist.reset(snap()); syncBars(); return render(); },
    set(values) { const wasRing = raw.shape === 'torus'; raw = { ...raw, ...values }; if ('shape' in values) flatRing(wasRing); save(); return render(); },
    setSpec(id) { specId = id || ''; save(); return refresh(); },
    /** 0.12 FX.575: the input's history (Undo / Redo as the buttons and Ctrl+Z / Ctrl+Y do them); reset() = what is in the boxes now is the start (the New building wizard's own first fill). */
    history: { undo: undoNow, redo: redoNow, canUndo: () => hist.canUndo(), canRedo: () => hist.canRedo(), depth: () => hist.depth(), reset() { hist.reset(snap()); syncBars(); } },
    offer,
    placeTool, unmount() { document.removeEventListener('keydown', onUndoKey, true); document.removeEventListener('input', onInput, true); document.removeEventListener('change', onChange, true); placeTool.cancel(); if (steps) steps.close(); removeEventListener(SPEC_EVENT, onSpecs); removeEventListener('cc-dome-say', onSay); document.getElementById('dome-panel-css')?.remove(); },
  };
}

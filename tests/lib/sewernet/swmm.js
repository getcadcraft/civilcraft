/* SPDX-License-Identifier: Apache-2.0 */
/**
 * swmm.js — read and write the part of an EPA SWMM 5 .inp file this engine supports (WaterWorks sewer, WN.18). DOM-free, no app imports (msg.js is its own word table).
 *
 *   parseInp(text) → { model, report: { supported: [...], ignored: [{ section, count }], problems: [{ line, text }] } }
 *   writeInp(model, { title, flowUnits }) → text
 *
 * Supported: [TITLE] [OPTIONS] (FLOW_UNITS, FLOW_ROUTING, dates and times, steps, INERTIAL_DAMPING, NORMAL_FLOW_LIMITED, VARIABLE_STEP, MIN_SURFAREA, MAX_TRIALS,
 * HEAD_TOLERANCE, ALLOW_PONDING, LINK_OFFSETS, INFILTRATION HORTON) [RAINGAGES] (INTENSITY, time series) [SUBCATCHMENTS] [SUBAREAS] (route to OUTLET) [INFILTRATION] (Horton)
 * [JUNCTIONS] [OUTFALLS] (FREE NORMAL FIXED TIMESERIES) [STORAGE] (FUNCTIONAL, TABULAR) [CONDUITS] [XSECTIONS] (CIRCULAR RECT_CLOSED RECT_OPEN TRAPEZOIDAL TRIANGULAR)
 * [PUMPS] (PUMP1-4 curves, startup and shutoff depth) [CURVES] [TIMESERIES] [INFLOWS] (FLOW) [DWF] (FLOW) [PATTERNS] (HOURLY) [RDII] [HYDROGRAPHS] [COORDINATES] [LOSSES].
 * Everything else is counted in report.ignored (orifices, weirs, outlets, dividers, pollutants, LIDs, groundwater, snow, controls…), never dropped without a word.
 * Flow units: CFS GPM MGD → feet; CMS LPS MLD → metres. The model holds ft³/s or m³/s; writeInp writes CFS or CMS.
 */
import { msg } from './msg.js';

const FLOW_TO_ENGINE = { CFS: 1, GPM: 1 / 448.831, MGD: 1.547229, CMS: 1, LPS: 0.001, MLD: 1 / 86.4 };
const SUPPORTED = new Set(['TITLE', 'OPTIONS', 'RAINGAGES', 'SUBCATCHMENTS', 'SUBAREAS', 'INFILTRATION', 'JUNCTIONS', 'OUTFALLS', 'STORAGE', 'CONDUITS', 'XSECTIONS', 'PUMPS', 'CURVES', 'TIMESERIES',
  'INFLOWS', 'DWF', 'PATTERNS', 'RDII', 'HYDROGRAPHS', 'COORDINATES', 'LOSSES', 'REPORT', 'MAP', 'BACKDROP', 'TAGS', 'SYMBOLS', 'POLYGONS', 'VERTICES', 'LABELS', 'PROFILES']);

const hms = (s) => { if (s == null) return 0; if (/^[\d.]+$/.test(s)) return Number(s); const p = s.split(':').map(Number); return (p[0] || 0) * 3600 + (p[1] || 0) * 60 + (p[2] || 0); };
const dateMs = (d, t) => { if (!d) return 0; const [m, dd, y] = d.split('/').map(Number); return Date.UTC(y, m - 1, dd) + hms(t || '0:00') * 1000; };
const num = (x, d = 0) => { const v = Number(x); return Number.isFinite(v) ? v : d; };
const yes = (x) => /^(YES|TRUE|ON)$/i.test(x || '');

export function parseInp(text) {
  const sec = {}; let cur = null; const problems = [];
  const raw = String(text).split(/\r?\n/);
  raw.forEach((ln, i) => {
    const line = ln.replace(/;.*$/, '').trim();
    if (!line) return;
    const m = /^\[(\w+)\]/.exec(line);
    if (m) { cur = m[1].toUpperCase(); sec[cur] = sec[cur] || []; return; }
    if (cur) sec[cur].push({ n: i + 1, t: line, k: line.match(/"[^"]*"|\S+/g).map((x) => x.replace(/^"|"$/g, '')) });
  });
  const O = {};
  for (const r of sec.OPTIONS || []) O[r.k[0].toUpperCase()] = r.k[1] || '';
  const fu = (O.FLOW_UNITS || 'CFS').toUpperCase();
  const units = ['CFS', 'GPM', 'MGD'].includes(fu) ? 'ft' : 'm';
  const fq = FLOW_TO_ENGINE[fu] ?? 1;
  const start = dateMs(O.START_DATE, O.START_TIME), end = dateMs(O.END_DATE, O.END_TIME);
  const toSec = (d, t) => (dateMs(d, t) - start) / 1000;
  const options = {
    routing: (O.FLOW_ROUTING || 'KINWAVE').toUpperCase().replace('DYNWAVE', 'DYNWAVE'), routingStep: hms(O.ROUTING_STEP || '0:01:00'), reportStep: hms(O.REPORT_STEP || '0:15:00'), wetStep: hms(O.WET_STEP || '0:05:00'),
    duration: Math.max(1, (end - start) / 1000), inertial: (O.INERTIAL_DAMPING || 'PARTIAL').toUpperCase(), allowPonding: yes(O.ALLOW_PONDING),
    variableStep: num(O.VARIABLE_STEP, 0), minStep: num(O.MINIMUM_STEP, 0.5), maxTrials: num(O.MAX_TRIALS, 8),
  };
  const nl = (O.NORMAL_FLOW_LIMITED || 'BOTH').toUpperCase(); options.normalLimited = nl === 'NO' || nl === 'NONE' ? 'NONE' : 'FROUDE';
  if (O.MIN_SURFAREA && num(O.MIN_SURFAREA) > 0) options.minSurfArea = num(O.MIN_SURFAREA);
  if (O.HEAD_TOLERANCE && num(O.HEAD_TOLERANCE) > 0) options.headTol = num(O.HEAD_TOLERANCE);
  if (options.routing === 'DYNAMIC') options.routing = 'DYNWAVE';
  if (!['STEADY', 'KINWAVE', 'DYNWAVE'].includes(options.routing)) { problems.push({ line: 0, text: msg('sew.swmm.routing', { mode: options.routing }) }); options.routing = 'KINWAVE'; }
  if (options.routing === 'KINWAVE' || options.routing === 'STEADY') options.routingStep = Math.max(options.routingStep, 1);
  const horton = (O.INFILTRATION || 'HORTON').toUpperCase();
  if (!/HORTON/.test(horton)) problems.push({ line: 0, text: msg('sew.swmm.infiltration', { mode: horton }) });

  // series, curves, patterns
  const series = {}, curves = {}, patterns = {};
  for (const r of sec.TIMESERIES || []) {
    const name = r.k[0], k = r.k.slice(1); const s = series[name] || (series[name] = []);
    if (k[0] === 'FILE') { problems.push({ line: r.n, text: msg('sew.swmm.series-file', { name }) }); continue; }
    let i = 0, date = null;
    while (i < k.length) {
      if (k[i].includes('/')) { date = k[i]; i++; }
      const tm = k[i], v = k[i + 1]; i += 2;
      if (tm == null || v == null) break;
      s.push([date ? toSec(date, tm) : hms(tm.includes(':') ? tm : String(Number(tm) * 3600)), num(v)]);
    }
  }
  for (const r of sec.CURVES || []) {
    const name = r.k[0]; let k = r.k.slice(1);
    const c = curves[name] || (curves[name] = { type: null, pts: [] });
    if (k.length % 2 === 1) { c.type = k[0].toUpperCase(); k = k.slice(1); }
    for (let i = 0; i + 1 < k.length; i += 2) c.pts.push([num(k[i]), num(k[i + 1])]);
  }
  for (const r of sec.PATTERNS || []) {
    const name = r.k[0]; let k = r.k.slice(1);
    const p = patterns[name] || (patterns[name] = { type: null, v: [] });
    if (/^(HOURLY|DAILY|MONTHLY|WEEKEND)$/i.test(k[0])) { p.type = k[0].toUpperCase(); k = k.slice(1); }
    p.v.push(...k.map(Number));
  }
  const gages = {};
  for (const r of sec.RAINGAGES || []) {
    const [name, form, , , src, ts] = r.k;
    if (!/^INTENSITY$/i.test(form)) problems.push({ line: r.n, text: msg('sew.swmm.gage-form', { name }) });
    if (/^TIMESERIES$/i.test(src)) gages[name] = { series: (series[ts] || []).map((p) => [p[0], p[1]]) }; else problems.push({ line: r.n, text: msg('sew.swmm.gage-source', { name }) });
  }

  const nodes = [], nodeMap = new Map(), links = [], subcatch = [];
  const addNode = (n) => { nodes.push(n); nodeMap.set(n.id, n); };
  for (const r of sec.JUNCTIONS || []) { const k = r.k; addNode({ id: k[0], type: 'junction', invert: num(k[1]), maxDepth: num(k[2]), initDepth: num(k[3]), surcharge: num(k[4]), ponded: num(k[5]), inflows: [] }); }
  for (const r of sec.OUTFALLS || []) {
    const k = r.k, kind = (k[2] || 'FREE').toUpperCase();
    const o = { kind: kind === 'FIXED' ? 'fixed' : kind === 'NORMAL' ? 'normal' : kind === 'TIMESERIES' ? 'timeseries' : 'free' };
    if (kind === 'FIXED') o.stage = num(k[3]); else if (kind === 'TIMESERIES') o.series = series[k[3]] || [];
    else if (kind === 'TIDAL') { problems.push({ line: r.n, text: msg('sew.swmm.outfall-tidal', { name: k[0] }) }); }
    addNode({ id: k[0], type: 'outfall', invert: num(k[1]), maxDepth: 0, outfall: o, inflows: [] });
  }
  for (const r of sec.STORAGE || []) {
    const k = r.k, shape = (k[4] || '').toUpperCase(); let st;
    if (shape === 'FUNCTIONAL') st = { a1: num(k[5]), a2: num(k[6]), a0: num(k[7]) };
    else if (shape === 'TABULAR') st = { table: (curves[k[5]]?.pts || []).map((p) => [p[0], p[1]]) };
    else { problems.push({ line: r.n, text: msg('sew.swmm.storage-shape', { name: k[0], shape }) }); st = { a0: 100, a1: 0, a2: 0 }; }
    addNode({ id: k[0], type: 'storage', invert: num(k[1]), maxDepth: num(k[2]), initDepth: num(k[3]), storage: st, ponded: num(k[8]), inflows: [] });
  }
  const offsetsElev = /ELEVATION/i.test(O.LINK_OFFSETS || '');
  for (const r of sec.CONDUITS || []) {
    const k = r.k; links.push({ id: k[0], type: 'conduit', from: k[1], to: k[2], length: num(k[3]), n: num(k[4], 0.013), offUp: num(k[5]), offDn: num(k[6]), initQ: num(k[7]) * fq, shape: 'CIRCULAR', g: [1, 0, 0, 0], barrels: 1 });
  }
  const lm = new Map(links.map((l) => [l.id, l]));
  for (const r of sec.XSECTIONS || []) {
    const k = r.k, l = lm.get(k[0]); if (!l) continue; const shape = (k[1] || '').toUpperCase();
    if (['CIRCULAR', 'RECT_CLOSED', 'RECT_OPEN', 'TRAPEZOIDAL', 'TRIANGULAR'].includes(shape)) { l.shape = shape; l.g = [num(k[2]), num(k[3]), num(k[4]), num(k[5])]; l.barrels = Math.max(1, num(k[6], 1)); }
    else problems.push({ line: r.n, text: msg('sew.swmm.xsection', { shape, link: l.id }) }), (l.g = [num(k[2]) || 1, 0, 0, 0]);
  }
  for (const r of sec.LOSSES || []) { const l = lm.get(r.k[0]); if (l) { l.kEntry = num(r.k[1]); l.kExit = num(r.k[2]); l.kAvg = num(r.k[3]); l.flap = yes(r.k[4]); } }
  if (offsetsElev) for (const l of links) { const a = nodeMap.get(l.from), b = nodeMap.get(l.to); if (a) l.offUp = Math.max(0, l.offUp - a.invert); if (b) l.offDn = Math.max(0, l.offDn - b.invert); }
  for (const r of sec.PUMPS || []) {
    const k = r.k, c = curves[k[3]]; const t = (c?.type || '').toUpperCase();
    const kind = t === 'PUMP1' ? 'volume-step' : t === 'PUMP2' ? 'depth-step' : t === 'PUMP3' ? 'head' : t === 'PUMP4' ? 'depth' : null;
    if (!kind) problems.push({ line: r.n, text: msg('sew.swmm.pump-curve', { name: k[0] }) });
    links.push({ id: k[0], type: 'pump', from: k[1], to: k[2], pump: { kind: kind || 'fixed', q: 0, curve: (c?.pts || []).map((p) => [p[0], p[1] * (kind === 'head' || kind === 'volume-step' || kind === 'depth-step' || kind === 'depth' ? fq : 1)]), status: /^OFF$/i.test(k[4] || 'ON') ? 'off' : 'on', on: k[5] != null ? num(k[5]) : null, off: k[6] != null ? num(k[6]) : null } });
  }
  for (const r of sec.INFLOWS || []) {
    const k = r.k, n = nodeMap.get(k[0]); if (!n) continue;
    if ((k[1] || '').toUpperCase() !== 'FLOW') continue;
    const sf = num(k[5], 1), bl = num(k[6]);
    if (k[2] && series[k[2]]) n.inflows.push({ kind: 'flow', series: series[k[2]].map((p) => [p[0], p[1] * fq]), scale: sf * num(k[4], 1) });
    if (bl) n.inflows.push({ kind: 'flow', value: bl * fq * (k[7] ? 1 : 1) });
  }
  for (const r of sec.DWF || []) {
    const k = r.k, n = nodeMap.get(k[0]); if (!n || (k[1] || '').toUpperCase() !== 'FLOW') continue;
    const pat = patterns[k[3]]; n.inflows.push({ kind: 'dwf', avg: num(k[2]) * fq, pattern: pat && pat.type === 'HOURLY' && pat.v.length === 24 ? pat.v : null });
  }
  const uh = {};
  for (const r of sec.HYDROGRAPHS || []) {
    const k = r.k;
    if (k.length === 2) { uh[k[0]] = { gage: k[1], rtk: { short: {}, medium: {}, long: {} } }; continue; }
    const h = uh[k[0]]; if (!h) continue;
    const resp = (k[2] || '').toLowerCase(); if (h.rtk[resp] && (k[1] || '').toLowerCase() === 'all') h.rtk[resp] = { R: num(k[3]), T: num(k[4]), K: num(k[5]) };
  }
  for (const r of sec.RDII || []) {
    const n = nodeMap.get(r.k[0]), h = uh[r.k[1]]; if (!n || !h) continue;
    const area = num(r.k[2]) * (units === 'ft' ? 1 : 1);
    n.inflows.push({ kind: 'rdii', gage: h.gage, area, rtk: [h.rtk.short, h.rtk.medium, h.rtk.long].filter((x) => x.R > 0) });
  }
  const sub = new Map();
  for (const r of sec.SUBCATCHMENTS || []) { const k = r.k; const s = { id: k[0], gage: k[1], outlet: k[2], area: num(k[3]), imperv: num(k[4]), width: num(k[5]), slope: num(k[6]) / 100, nImp: 0.01, nPerv: 0.1, sImp: 0.05, sPerv: 0.05, pctZero: 25, infil: null }; sub.set(s.id, s); subcatch.push(s); }
  for (const r of sec.SUBAREAS || []) { const s = sub.get(r.k[0]); if (!s) continue; const k = r.k; Object.assign(s, { nImp: num(k[1]), nPerv: num(k[2]), sImp: num(k[3]), sPerv: num(k[4]), pctZero: num(k[5]) }); if (k[6] && !/^OUTLET$/i.test(k[6])) problems.push({ line: r.n, text: msg('sew.swmm.subarea-routing', { name: s.id, mode: k[6] }) }); }
  if (/HORTON/.test(horton)) for (const r of sec.INFILTRATION || []) { const s = sub.get(r.k[0]); if (s) s.infil = { f0: num(r.k[1]), fmin: num(r.k[2]), decay: num(r.k[3]), dry: num(r.k[4], 7) }; }
  for (const r of sec.COORDINATES || []) { const n = nodeMap.get(r.k[0]); if (n) { n.x = num(r.k[1]); n.y = num(r.k[2]); } }
  const ignored = Object.keys(sec).filter((s) => !SUPPORTED.has(s) && sec[s].length).map((s) => ({ section: s, count: sec[s].length }));
  const model = { units, flowUnits: fu, title: (sec.TITLE || []).map((r) => r.t).join(' '), options, nodes, links, subcatch, gages, curves, patterns };
  return { model, report: { supported: Object.keys(sec).filter((s) => SUPPORTED.has(s)), ignored, problems } };
}

export function writeInp(model, { title = 'WaterWorks sewer export' } = {}) {
  const U = model.units === 'm', o = model.options || {}, out = [];
  const hh = (s) => { s = Math.round(s); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const dur = o.duration || 86400, days = Math.floor(dur / 86400), rest = dur - days * 86400;
  out.push('[TITLE]', title, '', '[OPTIONS]', ` FLOW_UNITS ${U ? 'CMS' : 'CFS'}`, ` INFILTRATION HORTON`, ` FLOW_ROUTING ${o.routing || 'DYNWAVE'}`, ' LINK_OFFSETS DEPTH',
    ' START_DATE 01/01/2000', ' START_TIME 00:00:00', ` END_DATE 01/${String(1 + days).padStart(2, '0')}/2000`, ` END_TIME ${hh(rest)}`, ` REPORT_STEP ${hh(o.reportStep || 900)}`, ` WET_STEP ${hh(o.wetStep || 900)}`, ' DRY_STEP 01:00:00',
    ` ROUTING_STEP ${hh(o.routingStep || 20)}`, ` INERTIAL_DAMPING ${o.inertial || 'PARTIAL'}`, ` NORMAL_FLOW_LIMITED ${o.normalLimited === 'NONE' ? 'SLOPE' : 'BOTH'}`, ` VARIABLE_STEP ${o.variableStep ?? 0.75}`,
    ` MAX_TRIALS ${o.maxTrials || 8}`, ` ALLOW_PONDING ${o.allowPonding ? 'YES' : 'NO'}`, '');
  const series = []; const sid = (pts) => { series.push(pts); return 'TS' + series.length; };
  const th = (s) => { const m = Math.round(s / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const gl = Object.entries(model.gages || {});
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  if (gl.length) { out.push('[RAINGAGES]'); for (const [id, g] of gl) out.push(`${id} INTENSITY 1:00 1.0 TIMESERIES ${sid(g.series)}`); out.push(''); }
  if (model.subcatch?.length) {
    out.push('[SUBCATCHMENTS]'); for (const s of model.subcatch) out.push(`${s.id} ${s.gage} ${s.outlet} ${s.area} ${s.imperv} ${s.width} ${(s.slope * 100)} 0`);
    // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
    out.push('', '[SUBAREAS]'); for (const s of model.subcatch) out.push(`${s.id} ${s.nImp} ${s.nPerv} ${s.sImp} ${s.sPerv} ${s.pctZero} OUTLET`);
    out.push('', '[INFILTRATION]'); for (const s of model.subcatch) if (s.infil) out.push(`${s.id} ${s.infil.f0} ${s.infil.fmin} ${s.infil.decay} ${s.infil.dry} 0`); out.push('');
  }
  const js = model.nodes.filter((n) => n.type === 'junction'), os = model.nodes.filter((n) => n.type === 'outfall'), ss = model.nodes.filter((n) => n.type === 'storage');
  if (js.length) { out.push('[JUNCTIONS]'); for (const n of js) out.push(`${n.id} ${n.invert} ${n.maxDepth} ${n.initDepth || 0} ${n.surcharge || 0} ${n.ponded || 0}`); out.push(''); }
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  if (os.length) { out.push('[OUTFALLS]'); for (const n of os) { const f = n.outfall || { kind: 'free' }; out.push(`${n.id} ${n.invert} ${f.kind.toUpperCase()} ${f.kind === 'fixed' ? f.stage : f.kind === 'timeseries' ? sid(f.series) : ''} NO`); } out.push(''); }
  const curves = []; const cid = (type, pts) => { curves.push([type, pts]); return 'CV' + curves.length; };
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  if (ss.length) { out.push('[STORAGE]'); for (const n of ss) { const s = n.storage; out.push(s.table ? `${n.id} ${n.invert} ${n.maxDepth} ${n.initDepth || 0} TABULAR ${cid('STORAGE', s.table)} ${n.ponded || 0} 0` : `${n.id} ${n.invert} ${n.maxDepth} ${n.initDepth || 0} FUNCTIONAL ${s.a1 || 0} ${s.a2 || 0} ${s.a0 || 0} ${n.ponded || 0} 0`); } out.push(''); }
  const cs = model.links.filter((l) => l.type === 'conduit'), ps = model.links.filter((l) => l.type === 'pump');
  if (cs.length) {
    out.push('[CONDUITS]'); for (const l of cs) out.push(`${l.id} ${l.from} ${l.to} ${l.length} ${l.n} ${l.offUp || 0} ${l.offDn || 0} ${l.initQ || 0}`);
    out.push('', '[XSECTIONS]'); for (const l of cs) out.push(`${l.id} ${l.shape} ${l.g.join(' ')} ${l.barrels || 1}`);
    out.push('', '[LOSSES]'); for (const l of cs) out.push(`${l.id} ${l.kEntry || 0} ${l.kExit || 0} ${l.kAvg || 0} ${l.flap ? 'YES' : 'NO'} 0`); out.push('');
  }
  if (ps.length) {
    out.push('[PUMPS]'); for (const l of ps) { const p = l.pump, t = { 'volume-step': 'PUMP1', 'depth-step': 'PUMP2', head: 'PUMP3', depth: 'PUMP4' }[p.kind]; out.push(`${l.id} ${l.from} ${l.to} ${t ? cid(t, p.curve) : '*'} ${p.status === 'off' ? 'OFF' : 'ON'} ${p.on ?? 0} ${p.off ?? 0}`); } out.push('');
  }
  const inf = []; const dwf = [];
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  for (const n of model.nodes) for (const f of n.inflows || []) { if (f.kind === 'flow') inf.push(`${n.id} FLOW ${f.series ? sid(f.series) : '""'} FLOW 1.0 ${f.scale ?? 1} ${f.series ? '' : f.value}`); else if (f.kind === 'dwf') dwf.push(`${n.id} FLOW ${f.avg}`); }
  if (inf.length) out.push('[INFLOWS]', ...inf, '');
  if (dwf.length) out.push('[DWF]', ...dwf, '');
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  if (curves.length) { out.push('[CURVES]'); curves.forEach(([t, pts], i) => pts.forEach((p, j) => out.push(`CV${i + 1} ${j === 0 ? t : ''} ${p[0]} ${p[1]}`))); out.push(''); }
  // i18n-ignore: lines of the SWMM .inp file this writes (read by other programs)
  if (series.length) { out.push('[TIMESERIES]'); series.forEach((pts, i) => pts.forEach((p) => out.push(`TS${i + 1} ${th(p[0])} ${p[1]}`))); out.push(''); }
  out.push('[REPORT]', ' NODES ALL', ' LINKS ALL', '', '[COORDINATES]'); for (const n of model.nodes) if (n.x != null) out.push(`${n.id} ${n.x} ${n.y}`);
  return out.join('\n') + '\n';
}

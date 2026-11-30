/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sewer-panel.js — the "Sewer and storm" section of the WaterWorks tab (0.12 WN.18): gravity sewer design, storm and wet-weather flow, dynamic routing with surcharge and flooding,
 * pumped lift stations, HGL profiles, CSV, and EPA SWMM .inp import and export. The engine is lib-sewer/ (a byte copy of lib/sewernet; `node tools/sewernet-engine/sync.mjs`);
 * CivilCraft's own hydro, sewer, storm-route, rain and pipes solvers are handed to it once. Works on the project's pipe network (project.state.network: the Drainage and Sewer tools'
 * structures, pipes and catchments) or on an imported SWMM file. Nothing is written to the project except by the buttons that say "Apply". A calculation aid: an engineer checks every result.
 */
import { el, field, numInput, select, table, download } from './ui.js';
import * as SN from './lib-sewer/index.js';
import * as hydro from '../../hydro.js';
import * as sewer from '../../sewer.js';
import * as stormRoute from '../../storm-route.js';
import * as rain from '../../rain.js';
import * as pipes from '../../pipes.js';

const fx = (v, d = 2) => (Number.isFinite(v) ? (Number(v).toLocaleString('en-US', { maximumFractionDigits: d }).replace(/^-(0(\.0*)?)$/, '$1')) : '–');   // no "-0"
const lines = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const cells = (l) => l.split(/[,;\t]/).map((x) => x.trim());

export function mountSewer(ctx, root, helpers) {
  const { t } = ctx;
  const { fold } = helpers;
  SN.configure({ hydro, sewer, stormRoute, rain, pipes });
  const U = () => ctx.units();
  const M = () => U() === 'm';
  const u = { q: () => (M() ? 'L/s' : 'cfs'), l: () => (M() ? 'm' : 'ft'), d: () => (M() ? 'mm' : 'in'), v: () => (M() ? 'm/s' : 'ft/s') };   // i18n-ignore: unit symbols
  const qs = (v) => (M() ? v * 1000 : v);                 // flows are shown in L/s (metre projects) or cfs; the engine and the CSV keep m³/s and cfs
  const status = el('p', { className: 'wn-note', role: 'status', 'data-sw-status': '' });
  const say = (m) => { status.textContent = m || ''; };
  const note = (k, v) => el('p', { className: 'wn-note' }, t(k, v));
  const btn = (label, attr, fn, cls = 'btn-plot') => el('button', { type: 'button', className: cls, ...attr, onclick: fn }, label);
  const area = (txt, rows, ph) => el('textarea', { rows, placeholder: ph || '' }, txt || '');
  const net = () => ctx.project()?.state?.network || null;
  const needNet = () => { const n = net(); if (!n || !n.structures?.length || !n.pipes?.length) { say(t('sw.err.nonet')); return null; } return n; };
  const errWords = (e) => { const k = 'sw.err.' + (e && e.code); const w = e && e.code ? t(k) : k; return w !== k ? w : t('sw.err.other', { why: String((e && e.message) || e) }); };
  const guard = (fn) => () => { try { say(t('sw.running')); const r = fn(); if (r !== false) say(t('sw.done')); } catch (e) { say(errWords(e)); } };
  const last = {};
  const groundOf = () => { try { const g = window.civilcraft?.ground?.(); return g || null; } catch (e) { return null; } };
  const rimOf = (s) => (Number.isFinite(s.rim) ? s.rim : (() => { const g = groundOf(); const z = g?.elevationAt ? g.elevationAt(s.x, s.y, 1e-6) : null; return Number.isFinite(z) ? z : null; })());

  // ---------------------------------------------------------------- one pipe, by hand
  const pD = numInput(M() ? 300 : 12, { min: 0 }), pS = numInput(0.5, { min: 0 }), pQ = numInput(M() ? 50 : 1, { min: 0 }), pN = numInput(0.013, { min: 0.001, step: 0.001 });
  const oneOut = el('div');
  const oneRun = guard(() => {
    const D = Number(pD.value) / (M() ? 1000 : 12), S = Number(pS.value) / 100, Q = Number(pQ.value) / (M() ? 1000 : 1);
    const rules = { ...SN.RULES(U()) };
    const c = SN.checkPipe({ D, S, n: Number(pN.value), Q }, rules, U());
    last.one = c;
    oneOut.replaceChildren(table([t('sw.col.measure'), t('sw.col.value')], [
      { cells: [t('sw.one.qfull', { q: u.q() }), fx(qs(c.Qfull), 3)] }, { cells: [t('sw.one.vfull', { v: u.v() }), fx(c.Vfull, 2)] },
      { cells: [t('sw.one.ratio'), c.ratio == null ? '–' : fx(c.ratio * 100, 1) + ' %'] }, { cells: [t('sw.one.yd'), c.yD == null ? '–' : fx(c.yD * 100, 1) + ' %'] },
      { cls: c.flags.length ? 'bad' : '', cells: [t('sw.one.v', { v: u.v() }), c.V == null ? '–' : fx(c.V, 2)] }, { cells: [t('sw.one.verdict'), c.ok ? t('sw.meets') : c.flags.map((f) => t('sw.flag.' + f)).join(', ')] }]));
  });
  const one = fold(t('sw.sec.one'), note('sw.one.help'), field(t('sw.one.dia', { d: u.d() }), pD), field(t('sw.one.slope'), pS), field(t('sw.one.flow', { q: u.q() }), pQ), field(t('sw.one.n'), pN),
    btn(t('sw.one.run'), { 'data-sw-one-run': '' }, oneRun), oneOut);

  // ---------------------------------------------------------------- design a run
  const dFlow = select([['sanitary', t('sw.design.sanitary')], ['storm', t('sw.design.storm')]], 'sanitary');
  const R0 = SN.RULES(U());
  const rn = numInput(R0.n, { step: 0.001 }), rvmin = numInput(R0.vMin, { step: 0.1 }), rvmax = numInput(R0.vMax, { step: 0.5 }), rfill = numInput(R0.maxFill * 100, { min: 10, max: 100 }),
    rcov = numInput(R0.minCover, { step: 0.1 }), rdrop = numInput(R0.minDrop, { step: 0.01 }), rdia = numInput(R0.minDia, { min: 1 }), rmatch = select([['crown', t('sw.rule.crown')], ['eighty', t('sw.rule.eighty')], ['invert', t('sw.rule.invert')]], 'crown');
  const designOut = el('div');
  const rulesNow = () => ({ n: Number(rn.value), vMin: Number(rvmin.value), vMax: Number(rvmax.value), maxFill: Number(rfill.value) / 100, minCover: Number(rcov.value), minDrop: Number(rdrop.value), minDia: Number(rdia.value), match: rmatch.value });
  const designRun = (apply) => guard(() => {
    const n = needNet(); if (!n) return false;
    let loads;
    if (dFlow.value === 'sanitary') { const f = sewer.sewerFlows(n, U()); loads = new Map([...f.pipes].map(([id, r]) => [id, r.Q])); }
    else { const f = hydro.rationalFlows(n, U()); loads = new Map([...f.pipes].map(([id, r]) => [id, r.Q])); }
    const d = SN.designRun(n, loads, rulesNow(), U(), { rimOf });
    last.design = d;
    const bad = d.problems.length;
    designOut.replaceChildren(el('p', {}, t('sw.design.result', { n: d.pipes.length, bad })),
      table([t('sw.col.pipe'), t('sw.col.flow', { q: u.q() }), t('sw.col.dia', { d: u.d() }), t('sw.col.slope'), t('sw.col.invup', { l: u.l() }), t('sw.col.invdn', { l: u.l() }), t('sw.col.yd'), t('sw.col.vel', { v: u.v() }), t('sw.col.cover', { l: u.l() }), t('sw.col.flags')],
        d.pipes.map((r) => ({ cls: r.flags.length ? 'bad' : '', cells: [r.name || r.id, fx(qs(r.Q), 3), r.dia, fx(r.slope * 100, 3) + ' %', fx(r.invUp, 2), fx(r.invDn, 2), r.yD == null ? '–' : fx(r.yD * 100, 0) + ' %', fx(r.V, 2), r.coverUp == null ? '–' : fx(Math.min(r.coverUp, r.coverDn ?? r.coverUp), 2), r.flags.map((f) => t('sw.flag.' + f)).join(', ')] }))),
      note('sw.design.note'), btn(t('sw.csv'), {}, () => download('sw-design.csv', designCsv(d)), 'btn-line'));
    if (apply) {
      ctx.project().change(t('sw.design.undo'), (st) => { st.network.pipes = SN.applyDesign(st.network, d); });
      say(t('sw.design.applied'));
      return false;
    }
  });
  const designCsv = (d) => ['# ' + SN.EXPORT_NOTE, ['pipe', `flow (${U() === 'm' ? 'm3/s' : 'cfs'})`, `diameter (${u.d()})`, 'slope', `invert up (${u.l()})`, `invert down (${u.l()})`, 'y/D', `velocity (${u.v()})`, `cover (${u.l()})`, 'flags'].join(','),   // i18n-ignore: column headers of a CSV file other programs read
    ...d.pipes.map((r) => [JSON.stringify(r.name || r.id), r.Q, r.dia, r.slope, r.invUp.toFixed(3), r.invDn.toFixed(3), r.yD ?? '', r.V ?? '', r.coverUp == null ? '' : Math.min(r.coverUp, r.coverDn ?? r.coverUp).toFixed(2), r.flags.join(' ')].join(','))].join('\r\n') + '\r\n';
  const design = fold(t('sw.sec.design'), note('sw.design.help'), field(t('sw.design.flow'), dFlow), field(t('sw.rule.n'), rn), field(t('sw.rule.vmin', { v: u.v() }), rvmin), field(t('sw.rule.vmax', { v: u.v() }), rvmax),
    field(t('sw.rule.fill'), rfill), field(t('sw.rule.cover', { l: u.l() }), rcov), field(t('sw.rule.drop', { l: u.l() }), rdrop), field(t('sw.rule.dia', { d: u.d() }), rdia), field(t('sw.rule.match'), rmatch),
    note('sw.design.starting'), el('div', { className: 'wn-row' }, btn(t('sw.design.check'), { 'data-sw-design-check': '' }, designRun(false), 'btn-line'), btn(t('sw.design.apply'), { 'data-sw-design-apply': '' }, designRun(true))), designOut);

  // ---------------------------------------------------------------- storm, wet weather, dynamic flow
  let imported = null;                                       // { model, report } from a SWMM file
  const src = select([['network', t('sw.src.network')], ['file', t('sw.src.file')]], 'network');
  const kind = select([['storm', t('sw.kind.storm')], ['sanitary', t('sw.kind.sanitary')], ['both', t('sw.kind.both')]], 'storm');
  const stormType = select([['idf', t('sw.storm.idf')], ['chicago', t('sw.storm.chicago')], ['constant', t('sw.storm.constant')]], 'idf');
  const stormMin = numInput(30, { min: 5 }), stormInt = numInput(M() ? 60 : 3, { min: 0 });
  const peakChk = el('input', { type: 'checkbox' });
  const routing = select([['DYNWAVE', t('sw.route.dyn')], ['KINWAVE', t('sw.route.kin')], ['STEADY', t('sw.route.steady')]], 'DYNWAVE');
  const durH = numInput(3, { min: 0.25, step: 0.25 }), stepS = numInput(10, { min: 0.5 }), repMin = numInput(5, { min: 1 });
  const rdiiBox = area('', 3, 'node, area, R1, T1, K1, R2, T2, K2, R3, T3, K3'), rdiiRain = numInput(M() ? 10 : 0.4, { min: 0 });   // i18n-ignore: example rows in the file format (column tokens)
  const pumpBox = area('', 3, 'pipe, fixed, 2, 4, 1'), wellArea = numInput(M() ? 10 : 100, { min: 1 });   // i18n-ignore: example row in the file format
  const flowOut = el('div'), profOut = el('div');
  const pickFrom = select([], ''), pickTo = select([], '');
  const buildModel = () => {
    const opts = { routing: routing.value, routingStep: Number(stepS.value), reportStep: Number(repMin.value) * 60, duration: Number(durH.value) * 3600, variableStep: 0.75 };
    if (src.value === 'file') {
      if (!imported) throw Object.assign(new Error('nofile'), { code: 'nofile' });
      const m = JSON.parse(JSON.stringify(imported.model)); m.options = { ...m.options, routing: routing.value }; applyPumps(m); return m;
    }
    const n = needNet(); if (!n) throw Object.assign(new Error('nonet'), { code: 'nonet' });
    const gages = {}, rdii = [];
    if (kind.value !== 'storm' && lines(rdiiBox.value).length) {
      const mins = Number(stormMin.value);
      gages.design = { series: [[0, Number(rdiiRain.value)], [mins * 60, 0]] };
      for (const l of lines(rdiiBox.value)) { const c = cells(l).map((x, i) => (i === 0 ? x : Number(x))); const rtk = []; for (let k = 2; k + 2 < c.length; k += 3) if (c[k] > 0) rtk.push({ R: c[k], T: c[k + 1], K: c[k + 2] }); rdii.push({ node: c[0], area: c[1], rtk, gage: 'design' }); }
    }
    const { model, notes } = SN.fromNetwork(n, U(), { kind: kind.value, peak: peakChk.checked, options: opts, rimOf, gages, rdii,
      storm: { type: stormType.value, minutes: Number(stormMin.value), intensity: Number(stormInt.value) } });
    last.notes = notes; applyPumps(model); return model;
  };
  function applyPumps(model) {
    for (const l of lines(pumpBox.value)) {
      const c = cells(l), id = c[0], link = model.links.find((x) => x.id === id || x.name === id); if (!link) continue;
      const kindP = (c[1] || 'fixed'), curve = (c[2] || '').includes(':') ? c[2].split(/\s+/).map((p) => p.split(':').map(Number)) : null;
      const k = M() ? 0.001 : 1;
      link.type = 'pump'; delete link.shape; delete link.g;
      link.pump = { kind: kindP, q: curve ? 0 : Number(c[2]) * k, curve: curve ? curve.map(([x, y]) => [x, y * k]) : [], on: c[3] != null && c[3] !== '' ? Number(c[3]) : null, off: c[4] != null && c[4] !== '' ? Number(c[4]) : null, status: 'off' };
      const wn = model.nodes.find((x) => x.id === link.from); if (wn) { wn.type = wn.type === 'outfall' ? 'outfall' : 'junction'; wn.own = Number(wellArea.value); wn.pumpWell = true; }
    }
  }
  const refreshPick = () => {
    const m = last.model; const ids = (m?.nodes || []).map((n) => n.id);
    for (const s of [pickFrom, pickTo]) { const v = s.value; s.replaceChildren(...ids.map((id) => el('option', { value: id }, m.nodes.find((n) => n.id === id)?.name || id))); if (ids.includes(v)) s.value = v; }
    if (ids.length && !pickTo.value) pickTo.value = ids[ids.length - 1];
  };
  const flowRun = async () => {
    try {
      say(t('sw.running'));
      const model = buildModel(); last.model = model;
      await new Promise((r) => setTimeout(r, 0));
      const res = SN.simulate(model); last.result = res; refreshPick();
      const sys = res.summary.system, flooded = res.summary.nodes.filter((n) => n.hoursFlooded > 0);
      const sc = SN.surchargeTable(res);
      flowOut.replaceChildren(
        el('p', {}, t('sw.flow.result', { method: t('sw.route.' + (res.routing === 'DYNWAVE' ? 'dyn' : res.routing === 'KINWAVE' ? 'kin' : 'steady')), steps: sys.steps, ms: res.wallMs, flooded: flooded.length, err: fx(sys.continuityError, 2) })),
        note('sw.flow.volumes', { inflow: fx(M() ? sys.inflow : sys.inflow, 0), flood: fx(sys.flooding, 0), out: fx(sys.outflow, 0), v: M() ? 'm³' : 'ft³' }),   // i18n-ignore: unit symbols
        el('h4', {}, t('sw.flow.surcharge')),
        sc.length ? table([t('sw.col.item'), t('sw.col.kind'), t('sw.col.hflood'), t('sw.col.vflood', { v: M() ? 'm³' : 'ft³' }), t('sw.col.hsurch'), t('sw.col.ratio')],   // i18n-ignore: unit symbols
          sc.slice(0, 60).map((r) => ({ cls: r.floodVolume > 0 ? 'bad' : '', cells: [r.id, t('sw.kind.' + r.kind), r.kind === 'node' ? fx(r.hoursFlooded, 2) : '–', r.kind === 'node' ? fx(r.floodVolume, 0) : '–', fx(r.hoursSurcharged, 2), r.kind === 'link' ? fx(r.capacityRatio, 2) : '–'] }))) : note('sw.flow.nosurcharge'),
        el('h4', {}, t('sw.flow.links')),
        table([t('sw.col.link'), t('sw.col.maxflow', { q: u.q() }), t('sw.col.tmax'), t('sw.col.maxvel', { v: u.v() }), t('sw.col.fill'), t('sw.col.ratio')],
          res.summary.links.slice().sort((a, b) => Math.abs(b.maxFlow) - Math.abs(a.maxFlow)).slice(0, 40).map((l) => ({ cells: [l.id, fx(qs(l.maxFlow), 3), fx(l.tMax / 3600, 2), fx(l.maxVelocity, 2), l.type === 'conduit' ? fx(l.maxFill * 100, 0) + ' %' : '–', l.fullFlow ? fx(l.capacityRatio, 2) : '–'] }))),
        note('sw.numbers'),
        el('div', { className: 'wn-row' }, btn(t('sw.csv.nodes'), {}, () => download('sw-nodes.csv', SN.nodesCsv(res)), 'btn-line'), btn(t('sw.csv.links'), {}, () => download('sw-links.csv', SN.linksCsv(res)), 'btn-line'),
          btn(t('sw.csv.series'), {}, () => download('sw-link-flows.csv', SN.seriesCsv(res, 'links', 'flow')), 'btn-line'), btn(t('sw.csv.depths'), {}, () => download('sw-node-depths.csv', SN.seriesCsv(res, 'nodes', 'depth')), 'btn-line')));
      say(t('sw.done'));
    } catch (e) { say(errWords(e)); }
  };
  const svgNS = 'http://www.w3.org/2000/svg';
  const profile = guard(() => {
    if (!last.result) { say(t('sw.err.norun')); return false; }
    const path = SN.findPath(last.model, pickFrom.value, pickTo.value);
    if (!path || !path.length) { say(t('sw.err.nopath')); return false; }
    const p = SN.profile(last.model, last.result, path, 'peak'); last.profile = p;
    const W = 480, Hh = 180, pad = 28;
    const xs = p.rows.map((r) => r.station), ys = p.rows.flatMap((r) => [r.invert, r.rim, r.hgl, r.crown]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs) || 1, y0 = Math.min(...ys), y1 = Math.max(...ys);
    const X = (v) => pad + ((v - x0) / (x1 - x0 || 1)) * (W - 2 * pad), Y = (v) => Hh - pad - ((v - y0) / (y1 - y0 || 1)) * (Hh - 2 * pad);
    const poly = (key, color, dash) => { const e = document.createElementNS(svgNS, 'polyline'); e.setAttribute('points', p.rows.map((r) => `${X(r.station).toFixed(1)},${Y(r[key]).toFixed(1)}`).join(' ')); e.setAttribute('fill', 'none'); e.setAttribute('stroke', color); e.setAttribute('stroke-width', '2'); if (dash) e.setAttribute('stroke-dasharray', dash); return e; };
    const svg = document.createElementNS(svgNS, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', t('sw.prof.alt')); svg.style.width = '100%'; svg.setAttribute('data-sw-profile', '');
    svg.append(poly('rim', '#8a6d3b', '4 3'), poly('crown', '#555'), poly('invert', '#555'), poly('hgl', '#1f6fb5'));
    profOut.replaceChildren(svg, el('p', { className: 'wn-note' }, t('sw.prof.legend')),
      table([t('sw.col.node'), t('sw.col.station', { l: u.l() }), t('sw.col.rim', { l: u.l() }), t('sw.col.crown', { l: u.l() }), t('sw.col.invert', { l: u.l() }), t('sw.col.hgl', { l: u.l() }), t('sw.col.result')],
        p.rows.map((r) => ({ cls: r.flooded || r.hgl > r.rim ? 'bad' : '', cells: [r.node, fx(r.station, 0), fx(r.rim, 2), fx(r.crown, 2), fx(r.invert, 2), fx(r.hgl, 2), r.flooded ? t('sw.prof.flooded') : r.hgl > r.crown ? t('sw.prof.surcharged') : t('sw.prof.free')] }))),
      btn(t('sw.csv'), {}, () => download('sw-profile.csv', ['# ' + SN.EXPORT_NOTE, 'node,station,rim,crown,invert,hgl,flooded', ...p.rows.map((r) => [JSON.stringify(r.node), r.station, r.rim, r.crown, r.invert, r.hgl, r.flooded].join(','))].join('\r\n') + '\r\n'), 'btn-line'));
  });
  const flow = fold(t('sw.sec.flow'), note('sw.flow.help'), field(t('sw.src'), src), field(t('sw.kind'), kind), field(t('sw.storm.type'), stormType), field(t('sw.storm.minutes'), stormMin), field(t('sw.storm.int', { i: M() ? 'mm/h' : 'in/h' }), stormInt),   // i18n-ignore: unit symbols
    el('label', {}, peakChk, ' ' + t('sw.sanitary.peak')), field(t('sw.rdii'), rdiiBox), field(t('sw.rdii.rain', { i: M() ? 'mm/h' : 'in/h' }), rdiiRain), note('sw.rdii.help'),   // i18n-ignore: unit symbols
    field(t('sw.pumps'), pumpBox), field(t('sw.pumps.well', { a: M() ? 'm²' : 'ft²' }), wellArea), note('sw.pumps.help'),   // i18n-ignore: unit symbols
    field(t('sw.route'), routing), field(t('sw.dur'), durH), field(t('sw.step'), stepS), field(t('sw.rep'), repMin), note('sw.flow.starting'),
    btn(t('sw.run'), { 'data-sw-run': '' }, flowRun), flowOut, el('h4', {}, t('sw.prof.title')), el('div', { className: 'wn-row' }, field(t('sw.prof.from'), pickFrom), field(t('sw.prof.to'), pickTo), btn(t('sw.prof.draw'), { 'data-sw-profile-run': '' }, profile, 'btn-line')), profOut);

  // ---------------------------------------------------------------- SWMM file
  const fileIn = el('input', { type: 'file', accept: '.inp,.INP,text/plain' }), fileOut = el('div');
  const importText = (text) => {
    const r = SN.parseInp(text); imported = r; last.import = r;
    fileOut.replaceChildren(el('p', {}, t('sw.file.result', { nodes: r.model.nodes.length, links: r.model.links.length, sub: r.model.subcatch.length, routing: r.model.options.routing })),
      r.report.ignored.length ? note('sw.file.ignored', { list: r.report.ignored.map((x) => x.section + ' (' + x.count + ')').join(', ') }) : null,
      r.report.problems.length ? el('ul', { className: 'wn-note' }, ...r.report.problems.slice(0, 8).map((p) => el('li', {}, p.text))) : null);
    src.value = 'file'; last.model = r.model; refreshPick();
    say(t('sw.done'));
  };
  fileIn.addEventListener('change', async () => { const f = fileIn.files && fileIn.files[0]; if (!f) return; try { importText(await f.text()); } catch (e) { say(errWords(e)); } });
  const exportRun = guard(() => {
    const m = last.model || (src.value === 'file' && imported ? imported.model : buildModel());
    download('waterworks-sewer.inp', SN.writeInp(m, { title: net()?.name || 'WaterWorks sewer' }), 'text/plain');
  });
  const file = fold(t('sw.sec.file'), note('sw.file.help'), field(t('sw.file.pick'), fileIn), fileOut, btn(t('sw.file.export'), { 'data-sw-export': '' }, exportRun, 'btn-line'), note('sw.file.limits'));

  const wrap = el('div', { className: 'wn-sewer', 'data-wn-sewer': '' }, el('h3', {}, t('sw.title')), note('sw.numbers'), one, design, flow, file, status);
  root.append(wrap);
  return {
    SN, last, say, designRun: (apply) => designRun(!!apply)(), flowRun, profile, importText, exportInp: () => SN.writeInp(last.model || buildModel()), oneRun,
    set: { src: (v) => { src.value = v; }, kind: (v) => { kind.value = v; }, routing: (v) => { routing.value = v; }, storm: (type, minutes, intensity) => { stormType.value = type; stormMin.value = minutes; stormInt.value = intensity; },
      duration: (h) => { durH.value = h; }, step: (s) => { stepS.value = s; }, pumps: (s) => { pumpBox.value = s; }, rdii: (s) => { rdiiBox.value = s; }, design: (flowKind) => { dFlow.value = flowKind; }, one: (d, s, q, n) => { pD.value = d; pS.value = s; pQ.value = q; pN.value = n; }, pick: (a, b) => { pickFrom.value = a; pickTo.value = b; } },
  };
}

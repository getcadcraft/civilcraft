/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the calculation as a CSV table and a Markdown page (0.12 EC.12; DOM-free). t(key, vars) → the words. Every page starts with the
 * notice that this is an aid, and ends with where each limit came from and that none was checked against its standard.
 */
import { REQUIREMENTS } from './model.js';

const n = (v, dp = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '' : (Math.round(v * 10 ** dp) / 10 ** dp).toString());
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const md = (v) => String(v ?? '').replace(/([\\|*_`\[\]<>])/g, '\\$1').replace(/\r?\n/g, ' ');
export const COLUMNS = ['board', 'number', 'name', 'poles', 'ib', 'in', 'size', 'length', 'iz', 'drop', 'dropTotal', 'ikMax', 'ik1Min', 'trip', 'limit', 'selectivity', 'status'];

export function tableRows(result, t) {
  const boards = new Map(result.boards.map((b) => [b.id, b]));
  return result.circuits.map((r) => [boards.get(r.board)?.tag || boards.get(r.board)?.name || '', r.number, r.name, r.poles, n(r.ib), n(r.in), r.mm2 ? (r.sizeLabel && !/^[\d.]+$/.test(r.sizeLabel) ? r.sizeLabel : n(r.mm2, 2)) + (r.picked ? ' *' : '') : '', n(r.lengthM), r.iz === null || r.iz === undefined ? t('lowvolt.r.unchecked') : n(r.iz),
    n(r.dropPct, 2), n(r.dropTotalPct, 2), n(r.ikMaxBoard, 0), n(r.ik1Min, 0), r.tTrip === null || r.tTrip === undefined ? '' : Number.isFinite(r.tTrip) ? n(r.tTrip, 2) + (r.byRcd ? ' ' + t('lowvolt.r.rcd') : '') : t('lowvolt.r.never'), n(r.tLimit, 2),
    r.selectivity ? t('lowvolt.sel.' + r.selectivity.verdict) + (r.selectivity.limitA ? ' ' + n(r.selectivity.limitA, 0) + ' A' : '') : '', t('lowvolt.status.' + r.status)]);
}
export function reportCsv(result, t) {
  const out = [[t('lowvolt.notice')], [], COLUMNS.map((c) => t('lowvolt.col.' + c)), ...tableRows(result, t), [], [t('lowvolt.r.pickednote')], [],
    [t('lowvolt.arc.title')], [t('lowvolt.col.board'), t('lowvolt.arc.ibf'), t('lowvolt.arc.ia'), t('lowvolt.arc.time'), t('lowvolt.arc.cal'), t('lowvolt.arc.boundary')],
    ...result.arc.map((a) => [a.name, n(result.boards.find((b) => b.id === a.board).ikMax / 1000, 2), n(a.iaKA, 2), n(a.timeS, 3), n(a.cal, 2), n(a.boundaryMm, 0)]), [t('lowvolt.arc.note')], [],
    [t('lowvolt.req.title')], ...Object.entries(REQUIREMENTS).map(([k, q]) => [t('lowvolt.set.' + k), result.project.settings[k] ?? q.value, q.unit, q.cite, t('lowvolt.read.' + q.read)])];
  return out.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
export function reportMd(result, t) {
  const p = result.project, s = result.source, L = [];
  L.push('# ' + md(t('lowvolt.report.title')) + ': ' + md(p.name), '', '> ' + md(t('lowvolt.notice')), '');
  L.push('## ' + md(t('lowvolt.sec.source')), '', md(s.name) + ': ' + n(s.volts, 0) + ' V, ' + (s.phases === 3 ? t('lowvolt.opt.phases.3') : t('lowvolt.opt.phases.1')) + ', ' + s.earthing + (s.kind === 'transformer' ? ', ' + n(s.kva, 0) + ' kVA, uk ' + n(s.ukPct, 2) + ' %' : ''), '');
  L.push('## ' + md(t('lowvolt.sec.boards')), '', '| ' + [t('lowvolt.col.board'), t('lowvolt.b.demand'), t('lowvolt.b.drop'), t('lowvolt.b.ikmax'), t('lowvolt.b.ip'), t('lowvolt.b.ikmin')].map(md).join(' | ') + ' |', '|---|---|---|---|---|---|');
  for (const b of result.boards) L.push('| ' + [md((b.tag ? b.tag + ' ' : '') + b.name), n(b.demandW / 1000, 2) + ' kW', n(b.dropPct, 2) + ' %', n(b.ikMax, 0) + ' A', n(b.ip, 0) + ' A', n(b.ik1Min, 0) + ' A'].join(' | ') + ' |');
  L.push('', '## ' + md(t('lowvolt.sec.result')), '', '| ' + COLUMNS.map((c) => md(t('lowvolt.col.' + c))).join(' | ') + ' |', '|' + COLUMNS.map(() => '---').join('|') + '|');
  for (const r of tableRows(result, t)) L.push('| ' + r.map(md).join(' | ') + ' |');
  L.push('', md(t('lowvolt.r.pickednote')), '');
  if (result.arc.length) {
    L.push('## ' + md(t('lowvolt.arc.title')), '', '| ' + [t('lowvolt.col.board'), t('lowvolt.arc.ia'), t('lowvolt.arc.time'), t('lowvolt.arc.cal'), t('lowvolt.arc.boundary')].map(md).join(' | ') + ' |', '|---|---|---|---|---|');
    // i18n-ignore: a unit symbol
    for (const a of result.arc) L.push('| ' + [md(a.name), n(a.iaKA, 2) + ' kA', n(a.timeS, 3) + ' s' + (a.capped ? ' ' + md(t('lowvolt.arc.capped')) : ''), n(a.cal, 2) + ' cal/cm² (' + n(a.joule, 1) + ' J/cm²)', n(a.boundaryMm, 0) + ' mm'].join(' | ') + ' |');
    L.push('', md(t('lowvolt.arc.note')), '');
  }
  if (result.problems.length) { L.push('## ' + md(t('lowvolt.sec.problems')), ''); for (const q of result.problems) L.push('- ' + md(t('lowvolt.sev.' + q.severity)) + ': ' + md(t(q.key, fmtVars(q.vars)))); L.push(''); }
  L.push('## ' + md(t('lowvolt.req.title')), '', md(t('lowvolt.req.note')), '');
  for (const [k, q] of Object.entries(REQUIREMENTS)) L.push('- ' + md(t('lowvolt.set.' + k)) + ': ' + (p.settings[k] ?? q.value) + (q.unit ? ' ' + q.unit : '') + ' — ' + md(q.cite) + ' (' + md(t('lowvolt.read.' + q.read)) + ')');
  for (const tb of p.tables) L.push('- ' + md(t('lowvolt.tbl.used', { name: tb.name })) + ': ' + md(tb.cite || t('lowvolt.tbl.nocite')));
  return L.join('\n') + '\n';
}

const hx = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS_PRINT = 'body{font:11pt/1.4 system-ui,Segoe UI,Arial,sans-serif;color:#111;max-width:190mm;margin:0 auto;padding:12mm}h1{font-size:20pt;margin:0 0 4mm}h2{font-size:14pt;margin:8mm 0 2mm;border-bottom:1px solid #999;padding-bottom:1mm;break-after:avoid}h3{font-size:11.5pt;margin:5mm 0 1mm;break-after:avoid}table{border-collapse:collapse;width:100%;font-size:8.5pt;margin:2mm 0 4mm}th,td{border:1px solid #bbb;padding:1mm 1.5mm;text-align:left;vertical-align:top}th{background:#eee}tr{break-inside:avoid}.notice{border:2px solid #b45309;padding:3mm;margin:4mm 0;font-weight:600}.err{color:#b91c1c}.warn{color:#92400e}.ok{color:#166534}.fig{break-inside:avoid;margin:3mm 0}.fig svg{max-width:100%;height:auto}@page{size:A4;margin:12mm}@media print{.pb{break-before:page}}';
/**
 * The full printed report (0.12 EC.12.2): one self-contained HTML page, print-ready (A4, rows kept whole across pages). extra = { harmonics (analyzeHarmonics result),
 * picture (an SVG string of the single-line diagram), curves: [{ title, svg }] (time-current charts), packName }. Everything typed by a person is escaped.
 */
export function reportHtml(result, t, extra = {}) {
  const p = result.project, s = result.source, S = p.settings, H = [];
  const row = (cells, tag = 'td') => '<tr>' + cells.map((c) => '<' + tag + '>' + hx(c) + '</' + tag + '>').join('') + '</tr>';
  const tbl = (head, rows) => '<table>' + (head ? '<thead>' + row(head, 'th') + '</thead>' : '') + '<tbody>' + rows.map((r) => row(r)).join('') + '</tbody></table>';
  H.push('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + hx(t('lowvolt.report.title') + ': ' + p.name) + '</title><style>' + CSS_PRINT + '</style></head><body>');
  H.push('<h1>' + hx(t('lowvolt.report.title')) + '</h1><p><strong>' + hx(p.name) + '</strong></p><p class="notice" data-lv-report-notice>' + hx(t('lowvolt.notice')) + '</p>');
  H.push('<section><h2>' + hx(t('lowvolt.rep.summary')) + '</h2>' + tbl(null, [
    [t('lowvolt.rep.supply'), s.name + ': ' + n(s.volts, 0) + ' V, ' + (s.phases === 3 ? t('lowvolt.opt.phases.3') : t('lowvolt.opt.phases.1')) + ', ' + n(s.hz, 0) + ' Hz, ' + s.earthing + (s.kind === 'transformer' ? ', ' + n(s.kva, 0) + ' kVA, uk ' + n(s.ukPct, 2) + ' %' : '')],
    [t('lowvolt.rep.demand'), n(result.totals.demandW / 1000, 2) + ' kW, ' + n(Math.hypot(result.totals.demandW, result.totals.demandVar) / 1000, 2) + ' kVA'],
    [t('lowvolt.rep.counts'), t('lowvolt.rep.countsText', { boards: result.boards.length, circuits: result.circuits.length, fail: result.circuits.filter((r) => r.status === 'fail').length, warn: result.circuits.filter((r) => r.status === 'warn').length })],
    ...(extra.packName ? [[t('lowvolt.rep.rules'), extra.packName]] : [])]) + '</section>');
  if (extra.picture) H.push('<section><h2>' + hx(t('lowvolt.rep.diagram')) + '</h2><div class="fig" data-lv-report-diagram>' + extra.picture + '</div></section>');
  H.push('<section class="pb"><h2>' + hx(t('lowvolt.sec.boards')) + '</h2>' + tbl([t('lowvolt.col.board'), t('lowvolt.b.demand'), t('lowvolt.b.drop'), t('lowvolt.b.ikmax'), t('lowvolt.b.ip'), t('lowvolt.b.ikmin')],
    result.boards.map((b) => [(b.tag ? b.tag + ' ' : '') + b.name, n(b.demandW / 1000, 2) + ' kW', n(b.dropPct, 2) + ' %', n(b.ikMax, 0) + ' A', n(b.ip, 0) + ' A', n(b.ik1Min, 0) + ' A'])) + '</section>');
  H.push('<section><h2>' + hx(t('lowvolt.sec.circuits')) + '</h2>' + tbl(COLUMNS.map((c) => t('lowvolt.col.' + c)), tableRows(result, t)) + '<p>' + hx(t('lowvolt.r.pickednote')) + '</p></section>');
  const cab = result.circuits.filter((r) => r.mm2);
  H.push('<section><h2>' + hx(t('lowvolt.rep.cables')) + '</h2>' + tbl([t('lowvolt.col.number'), t('lowvolt.col.name'), t('lowvolt.rep.table'), t('lowvolt.rep.factors'), t('lowvolt.rep.reactance'), t('lowvolt.rep.pe'), t('lowvolt.rep.withstand')],
    cab.map((r) => [r.number, r.name, r.table ? r.table + (r.tableCite ? ' (' + r.tableCite + ')' : '') : t('lowvolt.rep.notable'), 'temp ' + n(r.kTemp, 3) + ', total ' + n(r.kTotal, 3), n(r.x * 1000, 3) + ' mΩ/m', n(r.peMm2, 2) + ' mm²', r.tWithstandMin ? n(r.tWithstandMin, 2) + ' s / ' + n(r.tWithstandMax, 2) + ' s' : ''])) + '</section>');
  if (result.routes && result.routes.cables.length) {
    H.push('<section><h2>' + hx(t('lowvolt.rep.routes')) + '</h2>' + tbl([t('lowvolt.col.name'), t('lowvolt.rt.segments'), t('lowvolt.rt.length'), t('lowvolt.rt.od'), t('lowvolt.rt.kgroup')],
      result.routes.cables.map((c) => [c.name, c.segments.join(', '), n(c.lengthM, 1) + ' m (' + n(c.routeM, 1) + ' + ' + n(c.extraM, 1) + ')', c.odMm ? n(c.odMm, 1) + ' mm' + (c.estimated ? ' ' + t('lowvolt.rt.estimated') : '') : '', c.kGroup === null ? '' : n(c.kGroup, 2)]))
      + tbl([t('lowvolt.rt.segment'), t('lowvolt.rt.kind'), t('lowvolt.rt.cables'), t('lowvolt.rt.fill'), t('lowvolt.rt.limit'), t('lowvolt.col.status')],
        result.routes.segments.map((g) => [g.name || g.id, t('lowvolt.rt.kind.' + g.kind), g.n, g.fillPct === null ? '' : n(g.fillPct, 1) + ' %', n(g.limitPct, 0) + ' %', g.ok ? t('lowvolt.status.ok') : t('lowvolt.status.fail')])) + '</section>');
  }
  if (result.pairs.length) H.push('<section><h2>' + hx(t('lowvolt.sel.title')) + '</h2>' + tbl([t('lowvolt.sel.down'), t('lowvolt.sel.up'), t('lowvolt.col.selectivity')], result.pairs.map((q) => [q.downName, q.upName, t('lowvolt.sel.' + q.verdict) + (q.limitA ? ' ' + n(q.limitA, 0) + ' A' : '')])) + '</section>');
  for (const c of extra.curves || []) H.push('<div class="fig" data-lv-report-tcc><h3>' + hx(c.title) + '</h3>' + c.svg + '</div>');
  if (result.arc.length) H.push('<section><h2>' + hx(t('lowvolt.arc.title')) + '</h2>' + tbl([t('lowvolt.col.board'), t('lowvolt.arc.ia'), t('lowvolt.arc.time'), t('lowvolt.arc.cal'), t('lowvolt.arc.boundary')],
    // i18n-ignore: a unit symbol
    result.arc.map((a) => [a.name, n(a.iaKA, 2) + ' kA', n(a.timeS, 3) + ' s' + (a.capped ? ' ' + t('lowvolt.arc.capped') : ''), n(a.cal, 2) + ' cal/cm² (' + n(a.joule, 1) + ' J/cm²)', n(a.boundaryMm, 0) + ' mm'])) + '<p class="warn">' + hx(t('lowvolt.arc.note')) + '</p></section>');
  const hm = extra.harmonics;
  if (hm && hm.any) H.push('<section><h2>' + hx(t('lowvolt.hm.title')) + '</h2>' + tbl([t('lowvolt.col.name'), 'I1 (A)', 'THDi (%)', 'Irms (A)', t('lowvolt.hm.neutral'), 'K'], hm.circuits.map((c) => [c.name, n(c.i1, 1), n(c.thd * 100, 1), n(c.rms, 1), c.neutral === null ? '' : n(c.neutral, 1), n(c.k, 2)]))
    + tbl([t('lowvolt.col.board'), 'THDi (%)', 'THDv (%)', t('lowvolt.hm.limit'), 'K'], hm.boards.map((b) => [b.name, n(b.thdI * 100, 1), n(b.thdV * 100, 2), n(S.thdVLimitPct, 1), n(b.k, 2)])) + '<p>' + hx(t('lowvolt.hm.note')) + '</p></section>');
  if (result.problems.length) H.push('<section><h2>' + hx(t('lowvolt.sec.problems')) + '</h2><ul>' + result.problems.map((q) => '<li class="' + (q.severity === 'error' ? 'err' : q.severity === 'warning' ? 'warn' : '') + '">' + hx(t('lowvolt.sev.' + q.severity)) + ': ' + hx(t(q.key, fmtVars(q.vars))) + '</li>').join('') + '</ul></section>');
  const req = Object.entries(REQUIREMENTS).map(([k, q]) => [t('lowvolt.set.' + k), (S[k] ?? q.value) + (q.unit ? ' ' + q.unit : ''), q.cite, t('lowvolt.read.' + q.read)]);
  H.push('<section class="pb"><h2>' + hx(t('lowvolt.req.title')) + '</h2><p>' + hx(t('lowvolt.req.note')) + '</p>' + tbl([t('lowvolt.rep.setting'), t('lowvolt.rep.value'), t('lowvolt.rep.source'), t('lowvolt.rep.read')], req)
    + (p.tables.length ? '<h3>' + hx(t('lowvolt.sec.tables')) + '</h3>' + tbl([t('lowvolt.tbl.name'), t('lowvolt.tbl.cite')], p.tables.map((tb) => [tb.name, tb.cite || t('lowvolt.tbl.nocite')])) : '') + '</section>');
  H.push('<section><h2>' + hx(t('lowvolt.rep.assumptions')) + '</h2><ul>' + result.notes.map((m) => '<li>' + hx(t(m.key)) + '</li>').join('') + '<li>' + hx(t('lowvolt.rep.aid')) + '</li></ul></section>');
  H.push('</body></html>');
  return H.join('\n');
}

const DEMAND_HEAD = ['board', 'kind', 'units', 'load', 'factor', 'clause', 'demand', 'how'];
/** The rows of one demand table (a board or the building): [kind, units, load VA, factor %, clause, demand VA, how]. */
export function demandRows(part, t) {
  return part.lines.map((l) => [t('lowvolt.dm.kind.' + l.kind) + (l.joined && l.joined.length ? ' (' + t('lowvolt.dm.with', { kinds: l.joined.map((k) => t('lowvolt.dm.kind.' + k)).join(', ') }) + ')' : ''),
    n(l.units, 2), n(l.loadVA, 1), n(l.factorPct, 2), l.own ? t('lowvolt.dm.own') : l.clause || t('lowvolt.dm.noclause'), n(l.demandVA, 1),
    t(l.how.key, l.how.vars || {}) + (l.parts && l.parts.length > 1 ? ': ' + l.parts.map((q) => n(q.va, 1) + ' VA × ' + n(q.pct, 1) + ' %').join(' + ') : '')]);
}
export function demandCsv(d, t, system = () => '') {
  const out = [[t('lowvolt.notice')], [t('lowvolt.dm.scope')], [t('lowvolt.dm.pack'), d.pack || t('lowvolt.dm.nopack')], [], DEMAND_HEAD.map((h) => t('lowvolt.dm.col.' + h))];
  const block = (name, part) => {
    for (const r of demandRows(part, t)) out.push([name, ...r]);
    out.push([name, t('lowvolt.dm.total') + (part.system ? ' (' + system(part.system) + ')' : ''), '', n(part.loadVA, 1), '', '', n(part.demandVA, 1), part.amps === null ? '' : n(part.amps, 1) + ' A']);
  };
  for (const b of d.boards) block((b.tag ? b.tag + ' ' : '') + b.name, b);
  block(t('lowvolt.dm.building'), d.building);
  if (d.noKind.length) { out.push([], [t('lowvolt.dm.nokind')]); for (const x of d.noKind) out.push([x.board, x.circuit, x.name, n(x.va, 1)]); }
  return out.map((r) => r.map(cell).join(',')).join('\n') + '\n';
}

/** Numbers in a problem's vars as short text. */
export function fmtVars(vars) {
  const o = {};
  for (const [k, v] of Object.entries(vars || {})) o[k] = typeof v === 'number' ? (Number.isFinite(v) ? (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 100) / 100).toString()) : '∞') : v;
  return o;
}
/**
 * A calculation page offered to SuperCad Studio's report binder while the tab is open: the list globalThis.ccBinderPages and the event
 * 'cc-binder-pages', the same contract the Pool generator uses (lib/pool/report.js). page = { id, title(), md() }. → a function that withdraws it.
 */
export function offerBinderPage(page) {
  const g = globalThis, list = (g.ccBinderPages ||= []);
  const old = list.findIndex((p) => p && p.id === page.id);
  if (old >= 0) list.splice(old, 1);
  list.push(page);
  const say = () => { try { if (typeof g.dispatchEvent === 'function' && typeof g.Event === 'function') g.dispatchEvent(new g.Event('cc-binder-pages')); } catch { /* no page */ } };
  say();
  return () => { const i = list.indexOf(page); if (i >= 0) list.splice(i, 1); say(); };
}

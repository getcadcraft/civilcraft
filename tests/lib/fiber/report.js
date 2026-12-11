/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the Fiber networks file, the links worked out, and the reports (0.12 EC.3). DOM-free.
 *   clean(state) → tidy state (format cadcraft-fiber-plan, version 1)     read(text) → { ok, state, error }     toText(state)
 *   evaluate(state) → { problems: check(), links: [{ link, trace, result (budget) }], closures: [matrix] }
 *        a link that names a start fiber takes its length and its splices from the plan (trace), unless you typed them
 *   matrixList(matrix, t) → { name, columns, rows }     linkLines(evaluated, t) → [[link, item, value, note]]
 *   reportMd(state, t) · reportCsv(state, t)
 */
import { budget } from './budget.js';
import { check, matrix, trace } from './splice.js';
import { CITES, PRESETS, CLASSES, COLORS } from './data.js';

export const FORMAT = 'cadcraft-fiber-plan';
export const VERSION = 1;
const str = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));
const rows = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(fn) : []);
const id = (v, i, p) => (/^[A-Za-z0-9._-]{1,40}$/.test(String(v ?? '')) ? String(v) : p + (i + 1));

export function clean(s) {
  const o = s && typeof s === 'object' ? s : {};
  const end = (e) => ({ cable: str(e?.cable, 40), fiber: nb(e?.fiber) });
  return {
    format: FORMAT, version: VERSION, name: str(o.name, 120),
    cables: rows(o.cables, 200, (c, i) => ({ id: id(c.id, i, 'C'), name: str(c.name), tubes: nb(c.tubes), perTube: nb(c.perTube), scheme: COLORS[c.scheme] ? c.scheme : 'tia598', lengthM: nb(c.lengthM) })),
    closures: rows(o.closures, 200, (c, i) => ({ id: id(c.id, i, 'J'), name: str(c.name), splices: rows(c.splices, 5000, (x) => ({ a: end(x.a), b: end(x.b), type: ['mechanical', 'express'].includes(x.type) ? x.type : 'fusion', tray: nb(x.tray) === '' ? 1 : Math.max(1, Math.round(nb(x.tray))) })) })),
    links: rows(o.links, 200, (l) => ({ name: str(l.name), cable: str(l.cable, 40), fiber: nb(l.fiber), lengthKm: nb(l.lengthKm), preset: PRESETS[l.preset] ? l.preset : '', att: nb(l.att), splices: nb(l.splices), spliceLoss: nb(l.spliceLoss), connectors: nb(l.connectors), connectorLoss: nb(l.connectorLoss),
      splitters: rows(l.splitters, 8, (x) => ({ ways: nb(x.ways), loss: nb(x.loss) })), other: nb(l.other), minOther: nb(l.minOther), margin: nb(l.margin), cls: CLASSES[l.cls] ? l.cls : '', txMin: nb(l.txMin), txMax: nb(l.txMax), rxSens: nb(l.rxSens), rxMax: nb(l.rxMax), penalty: nb(l.penalty) })),
  };
}
export const toText = (state) => JSON.stringify(clean(state), null, 1);
export function read(text) {
  let o;
  try { o = typeof text === 'string' ? JSON.parse(text.replace(/^﻿/, '')) : text; } catch { return { ok: false, error: 'json' }; }
  if (!o || typeof o !== 'object' || o.format !== FORMAT) return { ok: false, error: 'format' };
  if (Number(o.version) > VERSION) return { ok: false, error: 'version' };
  return { ok: true, state: clean(o) };
}

export function evaluate(state) {
  const s = clean(state);
  const links = s.links.map((link) => {
    const tr = link.cable && link.fiber !== '' ? trace(s, link.cable, link.fiber) : null;
    const use = { ...link };
    if (tr) { if (use.lengthKm === '') use.lengthKm = tr.lengthM / 1000; if (use.splices === '') use.splices = tr.fusion + tr.mechanical; }
    return { link, trace: tr, fromPlan: { length: !!tr && link.lengthKm === '', splices: !!tr && link.splices === '' }, result: budget(use) };
  });
  return { state: s, problems: check(s), links, closures: s.closures.map((c) => matrix(s, c.id)) };
}

export function matrixList(m, t) {
  const K = (k, v) => t('fiber.' + k, v), col = (k) => K('color.' + k);
  const side = (f) => [f.name, String(f.tube), col(f.tubeColor) + (f.tubeTracer ? ' ' + K('tracer') : ''), String(f.place), col(f.color) + (f.tracer ? ' ' + K('tracer') : ''), String(f.n)];
  return { name: (m.closure?.name || m.closure?.id || '') + ': ' + K('plan.title'), columns: [K('col.tray'), K('col.cable'), K('col.tube'), K('col.tubecolor'), K('col.place'), K('col.color'), K('col.no'), K('col.type'), K('col.cable'), K('col.tube'), K('col.tubecolor'), K('col.place'), K('col.color'), K('col.no')],
    rows: m.rows.map((r) => [String(r.tray), ...side(r.a), K('type.' + r.type), ...side(r.b)]) };
}
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
export function linkLines(ev, t) {
  const K = (k, v) => t('fiber.' + k, v), out = [];
  for (const { link, trace: tr, fromPlan, result: r } of ev.links) {
    const N = link.name || K('link');
    if (tr) out.push([N, K('out.path'), tr.path.map((p) => p.name + ' ' + K('fiberno', { n: p.fiber })).join(' / '), K('out.joints', { fusion: tr.fusion, mechanical: tr.mechanical, express: tr.express }) + (tr.loop ? ' ' + K('out.loop') : '')]);
    out.push([N, K('out.fiber'), f2(r.fiber) + ' dB', fromPlan.length ? K('out.fromplan') : ''], [N, K('out.splices'), f2(r.splices) + ' dB', fromPlan.splices ? K('out.fromplan') : ''], [N, K('out.connectors'), f2(r.connectors) + ' dB', ''], [N, K('out.splitters'), f2(r.splitters) + ' dB', r.splitterTable ? K('out.splittertable') : ''], [N, K('out.other'), f2(r.other) + ' dB', ''], [N, K('out.loss'), f2(r.total) + ' dB', K('out.need', { need: f2(r.need), margin: f2(r.safety) })]);
    for (const e of r.errors) out.push([N, K('rep.problem'), K('err.' + e.code, e), '']);
    if (r.powerBudget !== null) out.push([N, r.mode === 'class' ? K('out.classmax', { cls: K('cls.' + r.cls) }) : K('out.budget'), f2(r.powerBudget) + ' dB', '']);
    if (r.margin !== null) out.push([N, K('out.margin'), f2(r.margin) + ' dB', r.pass === null ? '' : K(r.pass ? 'verdict.ok' : 'verdict.bad')]);
    if (r.overload) out.push([N, K('out.overload'), r.mode === 'class' ? f2(r.overload.minLoss) + ' dB' : f2(r.overload.atReceiver) + ' dBm', r.overload.pass ? K(r.mode === 'class' ? 'verdict.classmin.ok' : 'verdict.overload.ok', { limit: f2(r.overload.limit), min: f2(r.classMin) }) : K(r.mode === 'class' ? 'verdict.classmin.bad' : 'verdict.overload.bad', { limit: f2(r.overload.limit), att: f2(r.overload.attenuator), min: f2(r.classMin) })]);
  }
  return out;
}
/** The standards values a result used (cite objects of data.js). */
export function citeList(ev) {
  const ids = new Set();
  for (const l of ev.links) for (const c of l.result.cites || []) ids.add(c);
  for (const c of ev.state.cables) ids.add(c.scheme === 'din' ? 'din' : 'tia598');
  return [...ids].map((k) => CITES[k]).filter(Boolean);
}
export const citeRows = (ev, t) => citeList(ev).map((c) => [c.what, c.std + (c.clause ? ', ' + c.clause : ''), c.readIn, t(c.checked ? 'fiber.rep.checked' : 'fiber.rep.unchecked')]);
const bar = (r) => '| ' + r.map((x) => String(x).replace(/\|/g, '/')).join(' | ') + ' |\n';
export function reportMd(state, t) {
  const K = (k, v) => t('fiber.' + k, v), ev = evaluate(state);
  let md = '# ' + (ev.state.name ? ev.state.name + ': ' : '') + K('name') + '\n\n' + K('rep.aid') + '\n';
  for (const p of ev.problems) md += '\n- ' + K('prob.' + p.code, p);
  for (const m of ev.closures) { const l = matrixList(m, t); md += '\n\n## ' + l.name + '\n\n' + bar(l.columns) + '|' + l.columns.map(() => '---|').join('') + '\n' + l.rows.map(bar).join('') + '\n' + K('plan.counts', { fusion: m.counts.fusion, mechanical: m.counts.mechanical, express: m.counts.express }) + '\n'; }
  const L = linkLines(ev, t);
  if (L.length) { md += '\n## ' + K('sec.links') + '\n\n' + bar([K('link'), K('rep.item'), K('rep.value'), K('rep.note')]) + '|---|---|---|---|\n' + L.map(bar).join(''); }
  const C = citeRows(ev, t);
  if (C.length) md += '\n## ' + K('rep.sources') + '\n\n' + bar([K('rep.what'), K('rep.std'), K('rep.readin'), K('rep.mark')]) + '|---|---|---|---|\n' + C.map(bar).join('');
  return md;
}
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const toCsv = (list) => [list.columns, ...list.rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
export function reportCsv(state, t) {
  const K = (k, v) => t('fiber.' + k, v), ev = evaluate(state);
  let out = '';
  for (const m of ev.closures) { const l = matrixList(m, t); out += toCsv({ columns: [l.name], rows: [] }) + toCsv(l) + '\r\n'; }
  out += toCsv({ columns: [K('link'), K('rep.item'), K('rep.value'), K('rep.note')], rows: linkLines(ev, t) }) + '\r\n';
  out += toCsv({ columns: [K('rep.what'), K('rep.std'), K('rep.readin'), K('rep.mark')], rows: citeRows(ev, t) }) + '\r\n' + toCsv({ columns: [K('rep.aid')], rows: [] });
  return out;
}

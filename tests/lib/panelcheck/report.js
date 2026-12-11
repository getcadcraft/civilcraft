/* SPDX-License-Identifier: Apache-2.0 */
/**
 * report.js — the Control panel checks' saved file and its report (0.12 EC.2). DOM-free.
 *   clean(state) → a tidy state (format cadcraft-panel-checks, version 1): numbers typed, texts cut, unknown keys dropped
 *   read(text) → { ok, state, error }      toText(state) → JSON
 *   reportMd({ name, temp, safety, sccr }, t) → Markdown    reportCsv(…, t) → CSV (cells a spreadsheet would run get a leading ')
 *   lines(results, t) → [[section, label, value, note]] (what both reports are made of)
 * `t(key, vars)` gives the words (keys panelcheck.rep.*, panelcheck.*): the engine has no English of its own.
 */
import { SOURCES, SC } from './data.js';

export const FORMAT = 'cadcraft-panel-checks';
export const VERSION = 1;
export const PART_KINDS = ['controller', ...Object.keys(SC.ASSUMED)];
const str = (v, n = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));
const pick = (v, list, d) => (list.includes(v) ? v : d);
const rows = (v, max, fn) => (Array.isArray(v) ? v.slice(0, max).filter((x) => x && typeof x === 'object').map(fn) : []);

export function clean(s) {
  const o = s && typeof s === 'object' ? s : {};
  const T = o.temp && typeof o.temp === 'object' ? o.temp : {}, F = o.safety && typeof o.safety === 'object' ? o.safety : {}, C = o.sccr && typeof o.sccr === 'object' ? o.sccr : {};
  const own = T.own && typeof T.own === 'object' ? T.own : {};
  const part = (p) => ({ name: str(p.name), kind: pick(p.kind, PART_KINDS, 'other'), sccr: nb(p.sccr), hp: nb(p.hp) });
  const limiter = (l) => {
    if (!l || typeof l !== 'object') return null;
    if (l.type === 'fuse') return { type: 'fuse', cls: pick(l.cls, Object.keys(SC.FUSE_IP), 'J'), amps: nb(l.amps), ir: nb(l.ir), available: nb(l.available), ip: nb(l.ip) };
    if (l.type === 'clcb') return { type: 'clcb', ir: nb(l.ir), ip: nb(l.ip) };
    if (l.type === 'transformer') return { type: 'transformer', rule: l.rule === 'kva' ? 'kva' : '2018', kva: nb(l.kva), volts: nb(l.volts), phases: Number(l.phases) === 1 ? 1 : 3, zPct: nb(l.zPct), primaryIr: nb(l.primaryIr) };
    return null;
  };
  return {
    format: FORMAT, version: VERSION, name: str(o.name, 120),
    temp: { h: nb(T.h), w: nb(T.w), d: nb(T.d), install: str(T.install, 40) || 'detached', vented: !!T.vented, inlet: nb(T.inlet), partitions: nb(T.partitions) === '' ? 0 : Math.max(0, Math.round(nb(T.partitions))), ambient: nb(T.ambient), limit: nb(T.limit),
      own: { k: nb(own.k), c: nb(own.c), d: nb(own.d), x: nb(own.x) }, losses: rows(T.losses, 400, (r) => ({ name: str(r.name), qty: nb(r.qty), loss: nb(r.loss), inA: nb(r.inA), ibA: nb(r.ibA) })) },
    safety: { name: str(F.name, 120), method: F.method === 'iec62061' ? 'iec62061' : 'iso13849', required: str(F.required, 2), dop: nb(F.dop), hop: nb(F.hop), tcycle: nb(F.tcycle), c: nb(F.c),
      subsystems: rows(F.subsystems, 40, (u) => ({ name: str(u.name), category: pick(String(u.category ?? ''), ['B', '1', '2', '3', '4'], ''), ccf: nb(u.ccf), pfh: nb(u.pfh), pl: pick(String(u.pl || '').toLowerCase(), ['a', 'b', 'c', 'd', 'e'], ''),
        arch: pick(String(u.arch || '').toUpperCase(), ['A', 'B', 'C', 'D'], ''), beta: nb(u.beta), ccfScore: nb(u.ccfScore), t1: nb(u.t1), t2: nb(u.t2), sff: nb(u.sff), silcl: nb(u.silcl),
        parts: rows(u.parts, 60, (p) => ({ name: str(p.name), channel: Number(p.channel) === 2 ? 2 : 1, mttfd: nb(p.mttfd), b10d: nb(p.b10d), dc: nb(p.dc) })),
        elements: rows(u.elements, 20, (p) => ({ name: str(p.name), lambdaD: nb(p.lambdaD), b10: nb(p.b10), dangerous: nb(p.dangerous), dc: nb(p.dc) })) })) },
    sccr: { table: C.table === '2008' ? '2008' : '2018', strict: !!C.strict, available: nb(C.available), volts: nb(C.volts), feeder: rows(C.feeder, 200, part),
      branches: rows(C.branches, 200, (b) => ({ name: str(b.name), ocpd: nb(b.ocpd), limiter: limiter(b.limiter), parts: rows(b.parts, 100, part) })) },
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

const fx = (v, dp = 1) => (Number.isFinite(v) ? Number(v).toFixed(dp) : '–');
export const sci = (v) => (Number.isFinite(v) && v > 0 ? v.toExponential(2).replace('e', ' × 10^') : '–');

/** Everything a report says, as rows [section, label, value, note]. */
export function lines({ temp, safety, sccr }, t) {
  const out = [], K = (k, v) => t('panelcheck.' + k, v);
  const from = (how) => (how === 'own' ? K('rep.own') : how === 'none' ? K('rep.notused') : K('rep.table'));
  if (temp) {
    const S = K('tab.temp');
    if (!temp.ok) for (const e of temp.errors) out.push([S, K('rep.problem'), K('err.temp.' + e.code, e), '']);
    else {
      out.push([S, K('out.p'), fx(temp.p, 1) + ' W', '']);
      for (const f of temp.faces) out.push([S, K('face.' + f.face), fx(f.area, 3) + ' m²', fx(f.a0, 3) + ' m² × ' + f.b]);
      out.push([S, K('out.ae'), fx(temp.ae, 3) + ' m²', '']);
      out.push([S, 'k', fx(temp.k, 4), from(temp.from.k)], [S, 'd', fx(temp.d, 2), from(temp.from.d)], [S, 'x', fx(temp.x, 3), from(temp.from.x)], [S, 'c', fx(temp.c, 4), from(temp.from.c) + ' (' + (temp.small ? 'g = ' + fx(temp.g, 3) : 'f = ' + fx(temp.f, 3)) + ')']);
      out.push([S, K('out.dt05'), fx(temp.dt05, 1) + ' K', temp.t05 === null ? '' : fx(temp.t05, 1) + ' °C']);
      out.push([S, K('out.dt10'), fx(temp.dt10, 1) + ' K', temp.t10 === null ? '' : fx(temp.t10, 1) + ' °C']);
      if (temp.pass !== null) out.push([S, K('out.verdict'), K(temp.pass ? 'verdict.temp.ok' : 'verdict.temp.bad', { limit: fx(temp.limit, 1), t: fx(temp.t10, 1), margin: fx(Math.abs(temp.margin), 1) }), '']);
      for (const w of temp.warnings) out.push([S, K('rep.warning'), K('warn.temp.' + w.code, { ...w, ae: fx(w.ae, 2) }), '']);
    }
  }
  if (safety && safety.subs && safety.subs.length) {
    const S = K('tab.safety');
    for (const u of safety.subs) {
      const level = safety.method === 'iso13849' ? (u.pl ? 'PL ' + u.pl : K('rep.nolevel')) : (u.sil ? 'SIL ' + u.claim : K('rep.nolevel'));
      const how = u.given ? K('rep.maker') : safety.method === 'iso13849' ? [u.category ? K('out.cat', { cat: u.category }) : '', Number.isFinite(u.mttfd) ? 'MTTFD ' + fx(u.mttfd, 1) + ' ' + K('unit.years') : '', Number.isFinite(u.dc) ? 'DCavg ' + fx(u.dc * 100, 1) + ' %' : ''].filter(Boolean).join(', ') : [u.arch ? K('out.arch', { arch: u.arch }) : '', u.pfh ? 'PFH ' + sci(u.pfh) + ' /h' : ''].filter(Boolean).join(', ');
      out.push([S, u.name || K('rep.subsystem'), level + (u.given && u.pfh ? ' (PFH ' + sci(u.pfh) + ' /h)' : ''), how]);
      for (const i of u.issues || []) out.push([S, K('rep.problem'), K('issue.' + i.code, { ...i, years: fx(i.years, 1), mttfd: fx(i.mttfd, 1) }), u.name || '']);
    }
    const total = safety.method === 'iso13849' ? (safety.pl ? 'PL ' + safety.pl : K('rep.nolevel')) : (safety.sil ? 'SIL ' + safety.sil : safety.sil === 0 ? K('rep.nosil') : K('rep.nolevel'));
    out.push([S, K('out.function'), total, safety.pfh ? 'PFH ' + sci(safety.pfh) + ' /h' : safety.method === 'iso13849' && safety.by === 'table' && safety.pl ? K('rep.bytable') : '']);
    if (safety.pass !== null) out.push([S, K('out.verdict'), K(safety.pass ? 'verdict.safety.ok' : 'verdict.safety.bad', { required: (safety.method === 'iso13849' ? 'PL ' : 'SIL ') + safety.required }), '']);
  }
  if (sccr && (sccr.feeder.length || sccr.branches.length)) {
    const S = K('tab.sccr');
    for (const e of sccr.errors) out.push([S, K('rep.problem'), K('err.sccr.' + e.code, e), '']);
    for (const p of sccr.feeder) out.push([S, K('out.feederpart', { name: p.name || K('kind.' + p.kind) }), p.kA === null ? '–' : fx(p.kA, 1) + ' kA', p.assumed ? K('rep.assumed') : K('rep.marked')]);
    for (const b of sccr.branches) out.push([S, K('out.branch', { name: b.name }), b.kA === null ? '–' : fx(b.kA, 1) + ' kA', K('why.' + b.why, { low: b.unmodified === null ? '' : fx(b.unmodified, 1) })]);
    if (sccr.kA !== null) out.push([S, K('out.sccr'), fx(sccr.kA, 1) + ' kA', K('out.weakest', { list: sccr.weakest.map((w) => w.name || K('where.' + w.where)).join(', ') })]);
    if (sccr.pass !== null) out.push([S, K('out.verdict'), K(sccr.pass ? 'verdict.sccr.ok' : 'verdict.sccr.bad', { available: fx(sccr.available, 1), kA: fx(sccr.kA, 1) }), '']);
  }
  return out;
}

/** The standards values the results used: [what, standard and clause, where read, mark]. */
export function citeRows(results, t) {
  const seen = new Map();
  for (const r of [results.temp, results.safety, results.sccr]) for (const c of (r && r.cites) || []) seen.set(c.id, c);
  return [...seen.values()].map((c) => [c.what, c.std + (c.clause ? ', ' + c.clause : ''), SOURCES[c.src] + ', ' + c.at, t('panelcheck.rep.unchecked')]);
}

export function reportMd(results, t) {
  const K = (k, v) => t('panelcheck.' + k, v);
  const L = lines(results, t), C = citeRows(results, t);
  let md = '# ' + (results.name ? results.name + ': ' : '') + K('name') + '\n\n' + K('rep.aid') + '\n';
  let sec = null;
  for (const [s, a, b, c] of L) {
    if (s !== sec) { md += '\n## ' + s + '\n\n| ' + K('rep.item') + ' | ' + K('rep.value') + ' | ' + K('rep.note') + ' |\n|---|---|---|\n'; sec = s; }
    md += '| ' + [a, b, c].map((x) => String(x).replace(/\|/g, '/')).join(' | ') + ' |\n';
  }
  if (C.length) {
    md += '\n## ' + K('rep.sources') + '\n\n' + K('rep.sources.note') + '\n\n| ' + [K('rep.what'), K('rep.std'), K('rep.readin'), K('rep.mark')].join(' | ') + ' |\n|---|---|---|---|\n';
    for (const r of C) md += '| ' + r.map((x) => String(x).replace(/\|/g, '/')).join(' | ') + ' |\n';
  }
  return md;
}
const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function reportCsv(results, t) {
  const K = (k, v) => t('panelcheck.' + k, v);
  const out = [[K('rep.section'), K('rep.item'), K('rep.value'), K('rep.note')], ...lines(results, t), [], [K('rep.sources')], [K('rep.what'), K('rep.std'), K('rep.readin'), K('rep.mark')], ...citeRows(results, t), [], [K('rep.aid')]];
  return out.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

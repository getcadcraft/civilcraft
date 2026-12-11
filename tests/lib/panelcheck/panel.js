/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel.js — the Control panel checks panel (0.12 EC.2), the same in every host. With ui.js the only file of lib/panelcheck that touches a page.
 *
 * mountPanel(root, host) → { state(), set(state), results(), example(), unmount() }
 * host = { t(key, vars), storage: { get(k), set(k, v) }, download(name, text, type), notes?: [text],
 *          devices?: () => [{ name, kind }] (the host's schematic devices, for the loss and SCCR lists; absent = no button) }
 * Three calculators, each a folding section: enclosure temperature rise, safety function, short-circuit current rating. Every value that
 * comes from a standard is listed under "Where the figures come from" with its source and the mark "not checked against the standard".
 */
import { temperatureRise } from './temprise.js';
import { safetyFunction } from './safety.js';
import { sccr } from './sccr.js';
import { TR, SC, SOURCES } from './data.js';
import { clean, read, toText, reportMd, reportCsv, sci, PART_KINDS } from './report.js';
import { el, css, fold, field, grid, rowsTable, table, badge, note, button, tips, untips, openFile, icon, sv } from './ui.js';

const fx = (v, dp = 1) => (Number.isFinite(v) ? Number(v).toFixed(dp) : '–');

/** Three published cases to start from (the same ones bin/test-panelcheck.mjs checks). */
/* i18n-ignore-start: the English source of the example's names; the page reads them from the add-on's lang (panelcheck.ex.*) when the example is loaded */
const EX = { panel: 'Example panel', limit: 'Limit switch', relay: 'Safety relay', contactor: 'Contactor', breakers: 'Circuit breakers', busbars: 'Busbars', bare: 'Bare connections', cables: 'Cables',
  guard: 'Guard door stops the drive', subsystem: 'Guard switch, relay and contactors', limit1: 'Limit switch 1', limit2: 'Limit switch 2', feeder: 'Feeder breaker', control: 'Control circuit protection',
  motor1: 'Motor 1', motor2: 'Motor 2', overload: 'Overload relay', starter: 'Starter' };
/* i18n-ignore-end */
/** `tr(key)` (optional) gives the page's word for an example name ('ex.panel' …); without it, or for a key it lacks, the English above is used. */
export function exampleState(tr) {
  const w = (k) => { const v = typeof tr === 'function' ? tr('ex.' + k) : ''; return v && !/^panelcheck\.ex\./.test(v) ? v : EX[k]; };
  const sw = (ch) => [{ name: w('limit'), channel: ch, b10d: 50000000, dc: 99 }, { name: w('relay'), channel: ch, mttfd: 154.5, dc: 99 }, { name: w('contactor'), channel: ch, b10d: 1369863, dc: 0 }];
  return clean({ name: w('panel'),
    temp: { h: 2000, w: 1440, d: 840, install: 'wall', partitions: 0, ambient: 35, limit: 70, losses: [{ name: w('breakers'), qty: 1, loss: 234 }, { name: w('busbars'), qty: 1, loss: 149 }, { name: w('bare'), qty: 1, loss: 68 }, { name: w('cables'), qty: 1, loss: 332 }] },
    safety: { name: w('guard'), method: 'iso13849', required: 'd', dop: 220, hop: 8, tcycle: 120, subsystems: [{ name: w('subsystem'), category: '3', ccf: 65, parts: [...sw(1), ...sw(2)],
      arch: 'D', ccfScore: 20, t1: 87600, t2: 0.125, sff: 99, elements: [{ name: w('limit1'), b10: 10000000, dangerous: 20, dc: 99 }, { name: w('limit2'), b10: 10000000, dangerous: 20, dc: 99 }] }] },
    sccr: { table: '2018', available: 42, feeder: [{ name: w('feeder'), kind: 'breaker', sccr: 100 }, { name: w('control'), kind: 'breaker', sccr: 50 }],
      branches: [{ name: w('motor1'), ocpd: 65, limiter: { type: 'fuse', cls: 'CC', amps: 20, ir: 100, available: 100 }, parts: [{ name: w('contactor'), kind: 'controller', sccr: 5 }, { name: w('overload'), kind: 'overload', sccr: 5 }] }, { name: w('motor2'), ocpd: 65, limiter: null, parts: [{ name: w('starter'), kind: 'controller', sccr: 65 }] }] } });
}

export function mountPanel(root, host) {
  const t = (k, v) => host.t('panelcheck.' + k, v);
  css();
  let state; try { state = clean(host.storage.get('state') || {}); } catch { state = clean({}); }
  let res = { temp: null, safety: null, sccr: null };
  const save = () => { try { host.storage.set('state', state); } catch { /* storage is a convenience */ } };
  const status = el('p', { className: 'ecp-note', role: 'status' });
  const say = (text, bad = false) => { status.textContent = text || ''; status.className = 'ecp-note' + (bad ? ' ecp-err' : ''); };
  const outTemp = el('div', { 'data-ecp-out': 'temp' }), outSafety = el('div', { 'data-ecp-out': 'safety' }), outSccr = el('div', { 'data-ecp-out': 'sccr' }), outCites = el('div', { 'data-ecp-out': 'cites' });
  const srcName = (c) => SOURCES[c.src] + ', ' + c.at;
  const citeWhat = (c) => { const v = t('cite.' + c.id); return v === 'panelcheck.cite.' + c.id ? c.what : v; };   // what a value is: the page's words by cite id, else the English of data.js

  function compute() {
    const T = state.temp;
    res = {
      name: state.name,
      temp: T.h !== '' || T.losses.length ? temperatureRise({ ...T, own: T.own }) : null,
      safety: state.safety.subsystems.length ? safetyFunction(state.safety) : null,
      sccr: state.sccr.feeder.length || state.sccr.branches.length ? sccr(state.sccr) : null,
    };
    return res;
  }
  const verdict = (pass, yes, no) => (pass === null || pass === undefined ? null : el('p', { className: 'ecp-note ' + (pass ? 'ecp-ok' : 'ecp-err'), 'data-ecp-verdict': pass ? 'pass' : 'fail' }, icon(pass ? 'check-circle' : 'x-circle'), ' ', pass ? yes : no));

  function curve(r) {
    // height (share) upward, rise (K) to the right: the two or three points the method defines, and the ambient line at 0
    const W = 220, H = 120, pad = 26, max = r.dt10 * 1.15 || 1;
    const X = (k) => pad + (k / max) * (W - pad - 8), Y = (s) => H - 16 - s * (H - 30);
    const g = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ecp-pic', role: 'img', 'aria-label': t('pic.curve'), style: 'max-height:9rem' });
    g.append(sv('line', { x1: pad, y1: Y(0), x2: pad, y2: Y(1), stroke: 'currentColor', 'stroke-width': 0.6 }), sv('line', { x1: pad, y1: Y(0), x2: W - 6, y2: Y(0), stroke: 'currentColor', 'stroke-width': 0.6 }));
    g.append(sv('polyline', { points: r.curve.map(([s, k]) => X(k).toFixed(1) + ',' + Y(s).toFixed(1)).join(' '), fill: 'none', stroke: '#c2410c', 'stroke-width': 1.6 }));
    for (const [s, k] of r.curve) { g.append(sv('circle', { cx: X(k), cy: Y(s), r: 2, fill: '#c2410c' })); g.append(sv('text', { x: X(k) - 4, y: Y(s) - 4, 'font-size': 7, 'text-anchor': 'end', fill: 'currentColor' }, fx(k, 1) + ' K')); }
    for (const s of [0.5, 1]) g.append(sv('text', { x: pad - 3, y: Y(s) + 2.5, 'font-size': 7, 'text-anchor': 'end', fill: 'currentColor' }, s === 1 ? t('pic.top') : t('pic.mid')));
    return g;
  }

  function showTemp() {
    const r = res.temp;
    if (!r) { outTemp.replaceChildren(note(t('temp.empty'))); return; }
    if (!r.ok) { outTemp.replaceChildren(...r.errors.map((e) => note(t('err.temp.' + e.code, { ...e, ae: fx(r.ae, 2), max: e.max, f: fx(e.f, 2), g: fx(e.g, 2) }), 'err')), ...r.warnings.map((w) => note(t('warn.temp.' + w.code, { ...w, ae: fx(w.ae, 2) }), 'warn')), r.ae ? note(t('out.ae') + ': ' + fx(r.ae, 3) + ' m²') : null); return; }
    const how = (k) => t(r.from[k] === 'own' ? 'rep.own' : r.from[k] === 'none' ? 'rep.notused' : 'rep.table');
    outTemp.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'dt10' }, t('out.dt10') + ': ' + fx(r.dt10, 1) + ' K' + (r.t10 !== null ? ' (' + fx(r.t10, 1) + ' °C)' : '')),
      verdict(r.pass, t('verdict.temp.ok', { limit: fx(r.limit, 1), t: fx(r.t10, 1), margin: fx(Math.abs(r.margin ?? 0), 1) }), t('verdict.temp.bad', { limit: fx(r.limit, 1), t: fx(r.t10, 1), margin: fx(Math.abs(r.margin ?? 0), 1) })),
      table([
        [t('out.p'), fx(r.p, 1) + ' W', ''],
        [t('out.ae'), fx(r.ae, 3) + ' m²', r.faces.map((f) => t('face.' + f.face) + ' ' + fx(f.a0, 2) + ' × ' + f.b).join(' + ')],
        ['k', fx(r.k, 4), how('k')], ['d', fx(r.d, 2), how('d')], ['x', fx(r.x, 3), how('x')],
        ['c', fx(r.c, 4), how('c') + ', ' + (r.small ? 'g = ' + fx(r.g, 3) : 'f = ' + fx(r.f, 3) + ', ' + t('out.curve', { n: r.curveNo }))],
        [t('out.dt05'), fx(r.dt05, 1) + ' K', r.t05 !== null ? fx(r.t05, 1) + ' °C' : ''],
        r.small ? [t('out.dt075'), fx(r.dt075, 1) + ' K', ''] : null,
        [t('out.dt10'), fx(r.dt10, 1) + ' K', r.t10 !== null ? fx(r.t10, 1) + ' °C' : ''],
      ].filter(Boolean), [t('rep.item'), t('rep.value'), t('rep.note')]),
      curve(r),
      ...r.warnings.map((w) => note(t('warn.temp.' + w.code, { ...w, ae: fx(w.ae, 2) }), 'warn')),
      note(t('temp.method')));
  }
  function issueText(i) { return t('issue.' + i.code, { ...i, years: fx(i.years, 1), mttfd: fx(i.mttfd, 1), pfh: sci(i.pfh) }); }
  function showSafety() {
    const r = res.safety;
    if (!r) { outSafety.replaceChildren(note(t('safety.empty'))); return; }
    const iso = r.method === 'iso13849';
    const level = iso ? (r.pl ? 'PL ' + r.pl : t('rep.nolevel')) : (r.sil ? 'SIL ' + r.sil : r.sil === 0 ? t('rep.nosil') : t('rep.nolevel'));
    const rows = r.subs.map((u) => {
      if (iso) return { cells: [u.name || t('rep.subsystem'), u.pl ? 'PL ' + u.pl : '–', u.given ? t('rep.maker') + (u.pfh ? ', PFH ' + sci(u.pfh) : '') : [u.category ? t('out.cat', { cat: u.category }) : '', Number.isFinite(u.mttfd) ? 'MTTFD ' + fx(u.mttfd, 1) + ' ' + t('unit.years') + ' (' + t('band.' + u.band) + ')' : '', Number.isFinite(u.dc) ? 'DCavg ' + fx(u.dc * 100, 1) + ' % (' + t('band.' + u.dcBand) + ')' : ''].filter(Boolean).join(', ')] };
      return { cells: [u.name || t('rep.subsystem'), u.sil ? 'SIL ' + u.claim : u.sil === 0 ? t('rep.nosil') : '–', u.given ? t('rep.maker') + ', PFH ' + sci(u.pfh) : [u.arch ? t('out.arch', { arch: u.arch }) : '', u.pfh ? 'PFH ' + sci(u.pfh) + ' /h' : '', u.beta ? 'β ' + fx(u.beta * 100, 0) + ' %' : '', u.limit !== null && u.limit !== undefined ? t('out.limit', { sil: u.limit }) : ''].filter(Boolean).join(', ')] };
    });
    outSafety.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'level' }, t('out.function') + ': ' + level + (r.pfh ? ' (PFH ' + sci(r.pfh) + ' /h)' : '')),
      verdict(r.pass, t('verdict.safety.ok', { required: (iso ? 'PL ' : 'SIL ') + r.required }), t('verdict.safety.bad', { required: (iso ? 'PL ' : 'SIL ') + r.required })),
      note(iso ? (Number.isFinite(r.nop) ? t('out.nop', { n: Math.round(r.nop) }) : t('out.nop.none')) : (Number.isFinite(r.c) ? t('out.c', { c: fx(r.c, 4) }) : t('out.c.none'))),
      table(rows, [t('rep.subsystem'), t('rep.level'), t('rep.note')]),
      ...r.subs.flatMap((u) => (u.issues || []).map((i) => note((u.name ? u.name + ': ' : '') + issueText(i), ['t10d', 'beta.default', 'sff.missing'].includes(i.code) ? 'warn' : 'err'))),
      iso && r.by === 'table' && r.pl ? note(t('safety.bytable', { lowest: r.lowest, count: r.count })) : null,
      note(t(iso ? 'safety.method.iso' : 'safety.method.iec')));
  }
  function showSccr() {
    const r = res.sccr;
    if (!r) { outSccr.replaceChildren(note(t('sccr.empty'))); return; }
    const low = new Set(r.weakest.map((w) => w.where + '/' + w.name));
    outSccr.replaceChildren(
      el('p', { className: 'ecp-big', 'data-ecp-val': 'sccr' }, t('out.sccr') + ': ' + (r.kA === null ? '–' : fx(r.kA, 1) + ' kA')),
      r.kA !== null ? note(t('out.weakest', { list: r.weakest.map((w) => w.name || t('where.' + w.where)).join(', ') })) : null,
      verdict(r.pass, t('verdict.sccr.ok', { available: fx(r.available, 1), kA: fx(r.kA ?? NaN, 1) }), t('verdict.sccr.bad', { available: fx(r.available, 1), kA: fx(r.kA ?? NaN, 1) })),
      ...r.errors.map((e) => note(t('err.sccr.' + e.code, e), 'err')),
      table([
        ...r.feeder.map((p) => ({ cls: low.has('feeder/' + p.name) ? 'ecp-warn' : '', cells: [t('out.feederpart', { name: p.name || t('kind.' + p.kind) }), p.kA === null ? '–' : fx(p.kA, 1) + ' kA', t(p.assumed ? 'rep.assumed' : 'rep.marked')] })),
        ...r.branches.map((b) => ({ cls: low.has('branch/' + b.name) ? 'ecp-warn' : '', cells: [t('out.branch', { name: b.name }), b.kA === null ? '–' : fx(b.kA, 1) + ' kA',
          t('why.' + b.why, { low: b.unmodified === null ? '' : fx(b.unmodified, 1) }) + (b.limiter && b.limiter.ip ? ' ' + t('out.ip', { ip: fx(b.limiter.ip, 1) }) : '') + (b.limiter && b.limiter.iscKA ? ' ' + t('out.isc', { isc: fx(b.limiter.iscKA, 2) }) : '') + (b.parts.some((p) => p.assumed) ? ' ' + t('out.someassumed') : '')] })),
      ], [t('rep.item'), t('rep.value'), t('rep.note')]),
      note(t('sccr.method')));
  }
  function showCites() {
    const seen = new Map();
    for (const r of [res.temp, res.safety, res.sccr]) for (const c of (r && r.cites) || []) seen.set(c.id, c);
    outCites.replaceChildren(
      note(t('rep.sources.note'), 'warn'),
      seen.size ? table([...seen.values()].map((c) => ({ cells: [citeWhat(c), c.std + (c.clause ? ', ' + c.clause : ''), srcName(c), badge(t('rep.unchecked'), 'warn')] })), [t('rep.what'), t('rep.std'), t('rep.readin'), t('rep.mark')]) : note(t('cites.none')));
    outCites.setAttribute('data-ecp-cites', String(seen.size));
  }
  function refresh() { compute(); showTemp(); showSafety(); showSccr(); showCites(); save(); return res; }

  // ---------------------------------------------------------------------------------------------- the forms
  const onNum = (obj, key) => (v) => { obj[key] = v; refresh(); };
  const kindOpts = () => PART_KINDS.map((k) => [k, t('kind.' + k)]);
  const partCols = () => [{ key: 'name', label: t('col.name'), type: 'text' }, { key: 'kind', label: t('col.kind'), type: 'select', options: kindOpts() }, { key: 'sccr', label: t('col.sccr'), tip: t('tip.sccr'), width: '5.5rem' }, { key: 'hp', label: t('col.hp'), tip: t('tip.hp'), width: '4rem' }];
  const xBtn = (label, fn, data) => el('button', { type: 'button', className: 'ecp-x btn-icon-cc', 'aria-label': label, title: label, 'data-ecp-remove': data, onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); } }, icon('x'));
  const cardTitle = (text, removeLabel, fn, data) => el('span', { style: 'display:flex;gap:.4rem;align-items:center' }, xBtn(removeLabel, fn, data), text);

  function tempForm() {
    const T = state.temp;
    const inlet = field({ label: t('f.inlet'), unit: 'cm²', value: T.inlet, data: 'temp.inlet', tip: t('tip.inlet'), onchange: onNum(T, 'inlet'), min: 0 });
    inlet.hidden = !T.vented;
    return [
      note(t('temp.intro')),
      grid(
        field({ label: t('f.h'), unit: 'mm', value: T.h, data: 'temp.h', onchange: onNum(T, 'h'), min: 0 }), field({ label: t('f.w'), unit: 'mm', value: T.w, data: 'temp.w', onchange: onNum(T, 'w'), min: 0 }),
        field({ label: t('f.d'), unit: 'mm', value: T.d, data: 'temp.d', onchange: onNum(T, 'd'), min: 0 }),
        field({ label: t('f.install'), type: 'select', value: T.install, data: 'temp.install', options: Object.keys(TR.INSTALL).map((k) => [k, t('install.' + k)]), tip: t('tip.install'), onchange: (v) => { T.install = v; refresh(); } }),
        field({ label: t('f.partitions'), type: 'select', value: String(T.partitions), data: 'temp.partitions', options: [0, 1, 2, 3].map((n) => [String(n), String(n)]), tip: t('tip.partitions'), onchange: (v) => { T.partitions = Number(v); refresh(); } }),
        field({ label: t('f.vented'), type: 'check', value: T.vented, data: 'temp.vented', tip: t('tip.vented'), onchange: (v) => { T.vented = v; inlet.hidden = !v; refresh(); } }),
        inlet,
        field({ label: t('f.ambient'), unit: '°C', value: T.ambient, data: 'temp.ambient', onchange: onNum(T, 'ambient') }), field({ label: t('f.limit'), unit: '°C', value: T.limit, data: 'temp.limit', tip: t('tip.limit'), onchange: onNum(T, 'limit') })),
      el('h4', {}, t('temp.losses')),
      rowsTable({ data: 'losses', rows: T.losses, onchange: refresh, add: t('act.addloss'), removeLabel: t('act.remove'), blank: () => ({ name: '', qty: 1, loss: '', inA: '', ibA: '' }),
        cols: [{ key: 'name', label: t('col.name'), type: 'text' }, { key: 'qty', label: t('col.qty'), width: '3.5rem' }, { key: 'loss', label: t('col.loss'), tip: t('tip.loss'), width: '5rem' }, { key: 'inA', label: t('col.in'), tip: t('tip.part'), width: '4.5rem' }, { key: 'ibA', label: t('col.ib'), width: '4.5rem' }] }),
      host.devices ? el('div', { className: 'ecp-row' }, button(t('act.devices'), () => { const list = host.devices() || []; let n = 0; for (const d of list) if (!T.losses.some((r) => r.name === d.name)) { T.losses.push({ name: d.name, qty: 1, loss: '', inA: '', ibA: '' }); n++; } draw(); say(t('done.devices', { n, total: list.length })); }, { icon: 'list-ul', data: 'devices' })) : null,
      fold('temp-own', t('temp.own'), ['k', 'c', 'd', 'x'].some((k) => T.own[k] !== ''), note(t('temp.own.note')), grid(...['k', 'c', 'd', 'x'].map((k) => field({ label: t('f.own', { name: k }), value: T.own[k], data: 'temp.own.' + k, onchange: onNum(T.own, k), min: 0 })))),
      el('h4', {}, t('sec.result')), outTemp,
    ];
  }
  function safetyForm() {
    const F = state.safety, iso = F.method !== 'iec62061';
    const sub = (u, i) => {
      const common = [field({ label: t('col.name'), type: 'text', value: u.name, data: 'sub.' + i + '.name', onchange: (v) => { u.name = v; refresh(); } }), field({ label: t('f.pfh'), unit: '1/h', value: u.pfh, data: 'sub.' + i + '.pfh', tip: t('tip.pfh'), onchange: onNum(u, 'pfh'), min: 0 })];
      const body = iso ? [
        grid(...common, field({ label: t('f.category'), type: 'select', value: u.category, data: 'sub.' + i + '.category', options: [['', '–'], ...['B', '1', '2', '3', '4'].map((c) => [c, c])], tip: t('tip.category'), onchange: (v) => { u.category = v; refresh(); } }),
          field({ label: t('f.ccf'), value: u.ccf, data: 'sub.' + i + '.ccf', tip: t('tip.ccf'), onchange: onNum(u, 'ccf'), min: 0 }),
          field({ label: t('f.pl'), type: 'select', value: u.pl, data: 'sub.' + i + '.pl', options: [['', '–'], ...['a', 'b', 'c', 'd', 'e'].map((c) => [c, 'PL ' + c])], tip: t('tip.pl'), onchange: (v) => { u.pl = v; refresh(); } })),
        rowsTable({ data: 'parts' + i, rows: u.parts, onchange: refresh, add: t('act.addpart'), removeLabel: t('act.remove'), blank: () => ({ name: '', channel: 1, mttfd: '', b10d: '', dc: 0 }),
          cols: [{ key: 'name', label: t('col.name'), type: 'text' }, { key: 'channel', label: t('col.channel'), type: 'select', options: [['1', '1'], ['2', '2']], width: '3.5rem' }, { key: 'mttfd', label: t('col.mttfd'), tip: t('tip.mttfd'), width: '5rem' }, { key: 'b10d', label: t('col.b10d'), tip: t('tip.b10d'), width: '6rem' }, { key: 'dc', label: t('col.dc'), width: '4rem' }] }),
      ] : [
        grid(...common, field({ label: t('f.arch'), type: 'select', value: u.arch, data: 'sub.' + i + '.arch', options: [['', '–'], ...['A', 'B', 'C', 'D'].map((c) => [c, t('arch.' + c)])], onchange: (v) => { u.arch = v; refresh(); } }),
          field({ label: t('f.beta'), value: u.beta, data: 'sub.' + i + '.beta', tip: t('tip.beta'), onchange: onNum(u, 'beta'), min: 0 }), field({ label: t('f.ccfscore'), value: u.ccfScore, data: 'sub.' + i + '.ccfScore', tip: t('tip.ccfscore'), onchange: onNum(u, 'ccfScore'), min: 0 }),
          field({ label: t('f.t1'), unit: 'h', value: u.t1, data: 'sub.' + i + '.t1', tip: t('tip.t1'), onchange: onNum(u, 't1'), min: 0 }), field({ label: t('f.t2'), unit: 'h', value: u.t2, data: 'sub.' + i + '.t2', tip: t('tip.t2'), onchange: onNum(u, 't2'), min: 0 }),
          field({ label: t('f.sff'), unit: '%', value: u.sff, data: 'sub.' + i + '.sff', tip: t('tip.sff'), onchange: onNum(u, 'sff'), min: 0 }),
          field({ label: t('f.silcl'), type: 'select', value: String(u.silcl), data: 'sub.' + i + '.silcl', options: [['', '–'], ['1', 'SIL 1'], ['2', 'SIL 2'], ['3', 'SIL 3']], tip: t('tip.silcl'), onchange: (v) => { u.silcl = v === '' ? '' : Number(v); refresh(); } })),
        rowsTable({ data: 'elements' + i, rows: u.elements, onchange: refresh, add: t('act.addelement'), removeLabel: t('act.remove'), blank: () => ({ name: '', lambdaD: '', b10: '', dangerous: '', dc: 0 }),
          cols: [{ key: 'name', label: t('col.name'), type: 'text' }, { key: 'lambdaD', label: t('col.lambda'), tip: t('tip.lambda'), width: '6rem' }, { key: 'b10', label: t('col.b10'), width: '6rem' }, { key: 'dangerous', label: t('col.dangerous'), tip: t('tip.dangerous'), width: '4.5rem' }, { key: 'dc', label: t('col.dc'), width: '4rem' }] }),
      ];
      return fold('sub' + i, cardTitle(u.name || t('rep.subsystem') + ' ' + (i + 1), t('act.remove'), () => { F.subsystems.splice(i, 1); draw(); }, 'sub:' + i), true, ...body);
    };
    return [
      note(t('safety.intro')),
      grid(
        field({ label: t('f.fname'), type: 'text', value: F.name, data: 'safety.name', wide: true, onchange: (v) => { F.name = v; save(); } }),
        field({ label: t('f.method'), type: 'select', value: F.method, data: 'safety.method', options: [['iso13849', t('method.iso13849')], ['iec62061', t('method.iec62061')]], onchange: (v) => { F.method = v; F.required = ''; draw(); } }),
        field({ label: t('f.required'), type: 'select', value: String(F.required), data: 'safety.required', options: [['', '–'], ...(iso ? ['a', 'b', 'c', 'd', 'e'].map((c) => [c, 'PL ' + c]) : ['1', '2', '3'].map((c) => [c, 'SIL ' + c]))], tip: t('tip.required'), onchange: (v) => { F.required = v; refresh(); } }),
        field({ label: t('f.dop'), value: F.dop, data: 'safety.dop', onchange: onNum(F, 'dop'), min: 0 }), field({ label: t('f.hop'), value: F.hop, data: 'safety.hop', onchange: onNum(F, 'hop'), min: 0 }),
        field({ label: t('f.tcycle'), unit: 's', value: F.tcycle, data: 'safety.tcycle', tip: t('tip.tcycle'), onchange: onNum(F, 'tcycle'), min: 0 }),
        iso ? null : field({ label: t('f.c'), unit: '1/h', value: F.c, data: 'safety.c', tip: t('tip.c'), onchange: onNum(F, 'c'), min: 0 })),
      ...F.subsystems.map(sub),
      el('div', { className: 'ecp-row' }, button(t('act.addsub'), () => { F.subsystems.push(clean({ safety: { subsystems: [{}] } }).safety.subsystems[0]); draw(); }, { icon: 'plus', data: 'addsub' })),
      el('h4', {}, t('sec.result')), outSafety,
    ];
  }
  function sccrForm() {
    const C = state.sccr;
    const branch = (b, i) => {
      const L = b.limiter, type = L ? L.type : '';
      const lf = (key, label, extra = {}) => field({ label, value: L[key], data: 'br.' + i + '.' + key, onchange: onNum(L, key), min: 0, ...extra });
      const limiterFields = !L ? [] : type === 'fuse' ? [
        field({ label: t('f.cls'), type: 'select', value: L.cls, data: 'br.' + i + '.cls', options: Object.keys(SC.FUSE_IP).map((k) => [k, t('cls.' + k)]), onchange: (v) => { L.cls = v; refresh(); } }),
        lf('amps', t('f.amps'), { unit: 'A' }), lf('ir', t('f.ir'), { unit: 'kA', tip: t('tip.ir') }), lf('available', t('f.avail'), { unit: 'kA', tip: t('tip.avail') }), lf('ip', t('f.ipown'), { unit: 'kA', tip: t('tip.ipown') }),
      ] : type === 'clcb' ? [lf('ir', t('f.ir'), { unit: 'kA', tip: t('tip.ir') }), lf('ip', t('f.ip'), { unit: 'kA', tip: t('tip.ip') })] : [
        field({ label: t('f.rule'), type: 'select', value: L.rule, data: 'br.' + i + '.rule', options: [['2018', t('rule.2018')], ['kva', t('rule.kva')]], tip: t('tip.rule'), onchange: (v) => { L.rule = v; refresh(); } }),
        lf('kva', t('f.kva'), { unit: 'kVA' }), lf('volts', t('f.volts'), { unit: 'V' }),
        field({ label: t('f.phases'), type: 'select', value: String(L.phases), data: 'br.' + i + '.phases', options: [['3', '3'], ['1', '1']], onchange: (v) => { L.phases = Number(v); refresh(); } }),
        lf('zPct', t('f.z'), { unit: '%', tip: t('tip.z') }), lf('primaryIr', t('f.primary'), { unit: 'kA', tip: t('tip.primary') }),
      ];
      return fold('br' + i, cardTitle(b.name || t('out.branch', { name: String(i + 1) }), t('act.remove'), () => { C.branches.splice(i, 1); draw(); }, 'br:' + i), true,
        grid(field({ label: t('col.name'), type: 'text', value: b.name, data: 'br.' + i + '.name', onchange: (v) => { b.name = v; refresh(); } }),
          field({ label: t('f.ocpd'), unit: 'kA', value: b.ocpd, data: 'br.' + i + '.ocpd', tip: t('tip.ocpd'), onchange: onNum(b, 'ocpd'), min: 0 }),
          field({ label: t('f.limiter'), type: 'select', value: type, data: 'br.' + i + '.limiter', wide: true, options: [['', t('limiter.none')], ['fuse', t('limiter.fuse')], ['clcb', t('limiter.clcb')], ['transformer', t('limiter.transformer')]], tip: t('tip.limiter'),
            onchange: (v) => { b.limiter = v ? clean({ sccr: { branches: [{ limiter: { type: v } }] } }).sccr.branches[0].limiter : null; draw(); } }),
          ...limiterFields),
        rowsTable({ data: 'brparts' + i, rows: b.parts, onchange: refresh, add: t('act.addpart'), removeLabel: t('act.remove'), blank: () => ({ name: '', kind: 'controller', sccr: '', hp: '' }), cols: partCols() }));
    };
    return [
      note(t('sccr.intro')),
      grid(field({ label: t('f.available'), unit: 'kA', value: C.available, data: 'sccr.available', tip: t('tip.available'), onchange: onNum(C, 'available'), min: 0 }),
        field({ label: t('f.table'), type: 'select', value: C.table, data: 'sccr.table', options: [['2018', t('table.2018')], ['2008', t('table.2008')]], tip: t('tip.table'), onchange: (v) => { C.table = v; refresh(); } }),
        field({ label: t('f.strict'), type: 'check', value: C.strict, data: 'sccr.strict', tip: t('tip.strict'), wide: true, onchange: (v) => { C.strict = v; refresh(); } })),
      el('h4', {}, t('sccr.feeder')),
      rowsTable({ data: 'feeder', rows: C.feeder, onchange: refresh, add: t('act.addpart'), removeLabel: t('act.remove'), blank: () => ({ name: '', kind: 'breaker', sccr: '', hp: '' }), cols: partCols() }),
      el('h4', {}, t('sccr.branches')),
      ...C.branches.map(branch),
      el('div', { className: 'ecp-row' }, button(t('act.addbranch'), () => { C.branches.push({ name: '', ocpd: '', limiter: null, parts: [] }); draw(); }, { icon: 'plus', data: 'addbranch' })),
      el('h4', {}, t('sec.result')), outSccr,
    ];
  }

  const base = () => String(state.name || 'panel').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'panel';
  function draw() {
    untips(root);
    const was = new Set([...root.querySelectorAll('details[open]')].map((x) => x.getAttribute('data-ecp-sec')));
    const first = !root.querySelector('details');
    const isOpen = (id, d) => (first ? d : was.has(id));
    const top = [['temp', tempForm, true], ['safety', safetyForm, false], ['sccr', sccrForm, false]].map(([id, form, d]) => fold(id, t('tab.' + id), isOpen(id, d), ...form()));
    root.replaceChildren(el('div', { className: 'ecp', 'data-panelcheck': '' },
      note(t('notice'), 'warn'),
      ...(host.notes || []).map((n) => note(n)),
      grid(field({ label: t('f.name'), type: 'text', value: state.name, data: 'name', wide: true, onchange: (v) => { state.name = v; save(); } })),
      ...top,
      fold('cites', t('rep.sources'), isOpen('cites', true), outCites),
      el('div', { className: 'ecp-row' },
        button(t('act.example'), () => { state = exampleState(t); draw(); say(t('done.example')); }, { icon: 'lightbulb', data: 'example' }),
        button(t('act.md'), () => { host.download(base() + ' checks.md', reportMd(compute(), host.t), 'text/markdown'); say(t('done.md')); }, { icon: 'file-earmark-text', data: 'md' }),
        button(t('act.csv'), () => { host.download(base() + ' checks.csv', '﻿' + reportCsv(compute(), host.t), 'text/csv'); say(t('done.csv')); }, { icon: 'table', data: 'csv' }),
        button(t('act.save'), () => { host.download(base() + '.panelcheck.json', toText(state), 'application/json'); say(t('done.save')); }, { icon: 'download', data: 'save' }),
        button(t('act.open'), () => openFile('.json,application/json', (text) => { const r = read(text); if (!r.ok) { say(t('err.file.' + r.error), true); return; } state = r.state; draw(); say(t('done.open')); }), { icon: 'folder2-open', data: 'open' }),
        button(t('act.clear'), () => { state = clean({}); draw(); say(t('done.clear')); }, { icon: 'eraser', data: 'clear' })),
      status));
    refresh();
    tips(root);
  }
  draw();
  return {
    state: () => clean(state), results: () => res,
    set(next) { state = clean(next); draw(); return res; },
    example() { state = exampleState(t); draw(); return res; },
    unmount() { untips(root); root.replaceChildren(); },
  };
}

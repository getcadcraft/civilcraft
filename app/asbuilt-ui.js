/* SPDX-License-Identifier: Apache-2.0 */
/**
 * asbuilt-ui.js — the As-built check dialog: surveyed points (all, the selected ones or a point group) against an alignment
 * and its profile, a design surface or the drainage pipes, with typed tolerances; the report on screen, as CSV or PDF, and
 * the failed points marked on the plan until the project changes or the marks are cleared. The numbers are asbuilt.js's
 * (bin/test-civilcraft-asbuilt.mjs).
 *
 *   createAsBuilt(ctx) → { button(a), netButton(), open(preset), command(c), overlay(c2d, S, C), clear() }
 *   ctx = { root, el, project: () => Project, units, say, refocus(), redraw(), download(name, blob), fileStem(), picked: () => Set }
 */

import { t } from './i18n.js';
import { checkString, checkSurface, checkDrain, columns, fallColumns, tolText, sumText, asBuiltCsv, asBuiltSheets } from './asbuilt.js';
import { members, memberNames } from './point-groups.js';
import { toPdfPages, PAPERS } from './plot.js';
import { pointInPolygon } from './geom2d.js';

const SHOWN = 500;
const DEFAULTS = {
  ft: { tolH: '0.10', tolV: '0.05', tolInv: '0.05', lineTol: '0.25', tolFall: '0.05', reach: '50', pipeReach: '5', endReach: '5' },
  m: { tolH: '0.025', tolV: '0.015', tolInv: '0.015', lineTol: '0.075', tolFall: '0.015', reach: '15', pipeReach: '1.5', endReach: '1.5' },
};

export function createAsBuilt(ctx) {
  const { el } = ctx;
  const P = () => ctx.project(), U = () => ctx.units(), L = () => (U() === 'm' ? 'm' : 'ft');
  const kept = { kind: 'string', al: null, surf: null, group: 'all', values: {} };
  let marks = null;   // { project, version, points: [{ x, y, n }], pipes: [{ a, b, name }] }

  const button = (a) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ab-open': '', onclick: () => open({ kind: 'string', al: a.id }) },
    el('i', { className: 'bi bi-clipboard-check', 'aria-hidden': 'true' }), ' ', t('ab.open'));
  const netButton = () => el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ab-open-net': '', onclick: () => open({ kind: 'drain' }) },
    el('i', { className: 'bi bi-clipboard-check', 'aria-hidden': 'true' }), ' ', t('ab.open'));
  const command = (c) => (c === 'asbuilt' ? (open(), true) : false);

  /** The design surfaces offered: the graded design (only inside what is graded), the extra surfaces, the existing ground. */
  function surfaces() {
    const out = [], g = P().graded(), regions = (g.regions || []).filter(Boolean);
    if (g.surface && regions.length) out.push({ key: 'graded', name: t('ab.surf.graded'), elevation: (x, y) => (regions.some((r) => pointInPolygon(x, y, r)) ? g.surface.elevationAt(x, y, 1e-6) : null) });
    for (const s of P().extraList()) {
      const sf = P().extraBuilt(s.id)?.surface;
      if (sf) out.push({ key: s.id, name: s.name, elevation: (x, y) => sf.elevationAt(x, y, 1e-6) });
    }
    const eg = P().eg().surface;
    if (eg) out.push({ key: 'eg', name: t('ab.surf.eg'), elevation: (x, y) => eg.elevationAt(x, y, 1e-6) });
    return out;
  }
  function pointsOf(group) {
    if (group === 'all') return [...P().points];
    if (group === 'picked') { const set = ctx.picked(); return [...P().points].filter((p) => set.has(p.n)); }
    const g = (P().state.pointGroups || []).find((x) => x.id === group);
    return g ? members(P().pointTable, g) : [];
  }

  function clear() { marks = null; ctx.redraw(); }

  function overlay(c2d, S, C) {
    if (!marks || marks.project !== P() || marks.version !== P().version) return;
    c2d.save();
    c2d.strokeStyle = C.red; c2d.fillStyle = C.red; c2d.lineWidth = 2.5; c2d.setLineDash([7, 4]);
    for (const p of marks.pipes) { const a = S(p.a.x, p.a.y), b = S(p.b.x, p.b.y); c2d.beginPath(); c2d.moveTo(a.x, a.y); c2d.lineTo(b.x, b.y); c2d.stroke(); }
    c2d.setLineDash([]);
    c2d.font = '700 12px Helvetica, Arial, sans-serif'; c2d.textAlign = 'left'; c2d.textBaseline = 'bottom';   // i18n-ignore: a CSS font stack
    for (const p of marks.points) {
      const q = S(p.x, p.y);
      c2d.beginPath(); c2d.arc(q.x, q.y, 9, 0, Math.PI * 2); c2d.moveTo(q.x - 4, q.y - 4); c2d.lineTo(q.x + 4, q.y + 4); c2d.moveTo(q.x + 4, q.y - 4); c2d.lineTo(q.x - 4, q.y + 4); c2d.stroke();
      if (marks.points.length <= 200) c2d.fillText(String(p.n), q.x + 10, q.y - 4);
    }
    c2d.restore();
  }

  function open(preset = {}) {
    const state = P().state, U0 = U(), id = 'cv-ab';
    const als = state.alignments.filter((a) => P().alignment(a).ok), surfs = surfaces(), net = state.network;
    const hasNet = !!net?.pipes?.length, groups = state.pointGroups || [];
    const kinds = [['string', als.length > 0], ['surface', surfs.length > 0], ['drain', hasNet]];
    if (!P().points.length) { ctx.say(t('ab.nopoints')); return; }
    if (!kinds.some(([, ok]) => ok)) { ctx.say(t('ab.nodesign')); return; }
    let kind = preset.kind || kept.kind;
    if (!kinds.find(([k]) => k === kind)?.[1]) kind = kinds.find(([, ok]) => ok)[0];
    const opt = (value, text) => el('option', { value }, text);
    const select = (sfx, options, value) => { const s = el('select', { className: 'cv-select', id: id + '-' + sfx }, ...options); if (value && options.some((o) => o.value === value)) s.value = value; return s; };
    const kindSel = select('kind', kinds.filter(([, ok]) => ok).map(([k]) => opt(k, t('ab.kind.' + k))), kind);
    const alSel = select('al', als.map((a) => opt(a.id, a.name)), preset.al || kept.al);
    const surfSel = select('surf', surfs.map((s) => opt(s.key, s.name)), kept.surf);
    const picked = ctx.picked().size;
    const grpSel = select('group', [opt('all', t('ab.pts.all', { n: P().points.length })), ...(picked ? [opt('picked', t('ab.pts.picked', { n: picked }))] : []), ...groups.map((g) => opt(g.id, g.name))], kept.group);
    const inputs = {};
    const field = (key, label) => {
      const stored = kept.values[U0 + ':' + key];
      const i = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', id: id + '-' + key, value: stored ?? DEFAULTS[U0 === 'm' ? 'm' : 'ft'][key], style: 'width:6rem' });
      i.addEventListener('input', () => { kept.values[U0 + ':' + key] = i.value; update(); });
      inputs[key] = i;
      return el('div', { className: 'cv-row' }, el('label', { for: i.id }, t(label, { u: L() })), i);
    };
    const row = (sel, text, attrs = {}) => el('div', { className: 'cv-row', ...attrs }, el('label', { for: sel.id }, text), sel);
    const alBox = row(alSel, t('ab.al')), surfBox = row(surfSel, t('ab.surface'));
    const boxes = {
      string: el('div', { 'data-ab-tols': 'string' }, field('tolH', 'ab.tol.h'), field('tolV', 'ab.tol.v'), field('reach', 'ab.reach.line')),
      surface: el('div', { 'data-ab-tols': 'surface' }),
      drain: el('div', { 'data-ab-tols': 'drain' }, field('tolInv', 'ab.tol.inv'), field('lineTol', 'ab.tol.line'), field('tolFall', 'ab.tol.fall'), field('pipeReach', 'ab.reach.pipe'), field('endReach', 'ab.reach.end'), el('p', { className: 'cv-note' }, t('ab.drain.note'))),
    };
    // the surface check's one tolerance is the level tolerance of the string check, under its own id
    const surfTol = el('input', { type: 'text', className: 'cv-input', inputMode: 'decimal', id: id + '-surftol', value: kept.values[U0 + ':surftol'] ?? DEFAULTS[U0 === 'm' ? 'm' : 'ft'].tolV, style: 'width:6rem' });
    surfTol.addEventListener('input', () => { kept.values[U0 + ':surftol'] = surfTol.value; update(); });
    boxes.surface.append(el('div', { className: 'cv-row' }, el('label', { for: surfTol.id }, t('ab.tol.v', { u: L() })), surfTol));
    const paper = select('paper', PAPERS.map((p) => opt(p.key, p.name)), U0 === 'm' ? 'a4' : 'letter');
    const report = el('div', { 'aria-live': 'polite', 'data-ab-report': '' });
    const csvB = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ab-csv': '', disabled: true }, el('i', { className: 'bi bi-download', 'aria-hidden': 'true' }), ' CSV');
    const pdfB = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-ab-pdf': '', disabled: true }, el('i', { className: 'bi bi-file-earmark-pdf', 'aria-hidden': 'true' }), ' PDF');
    const clearB = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ab-clear': '', disabled: true }, t('ab.clear'));
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tv.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    let out = null;   // { kind, result, tol, name }

    const table = (cols, list, attr) => el('div', { className: 'cv-table-wrap' }, el('table', { className: 'cv-table', [attr]: '' },
      el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', { scope: 'col' }, c.h)))),
      el('tbody', {}, ...list.slice(0, SHOWN).map((r) => el('tr', { 'data-ab-status': r.status }, ...cols.map((c, i) => el('td', { className: (c.a === 'right' ? 'num' : '') + (r.status === 'fail' && i === cols.length - 1 ? ' fw-bold text-danger' : '') }, c.get(r) || '—')))))));

    function update() {
      kind = kindSel.value;
      alBox.hidden = kind !== 'string'; surfBox.hidden = kind !== 'surface';
      for (const k of Object.keys(boxes)) boxes[k].hidden = k !== kind;
      Object.assign(kept, { kind, al: alSel.value || kept.al, surf: surfSel.value || kept.surf, group: grpSel.value });
      out = null; marks = null; csvB.disabled = pdfB.disabled = clearB.disabled = true;
      const errs = [];
      const num = (input, zero = false) => { const s = input.value.trim(), v = Number(s); if (s === '' || !Number.isFinite(v) || v < 0 || (!zero && v === 0)) { errs.push(t('ab.err.num', { name: input.labels?.[0]?.textContent || input.parentNode.querySelector('label').textContent })); return null; } return v; };
      const points = pointsOf(grpSel.value);
      if (!points.length) errs.push(t('ab.err.nopts'));
      let result = null, tol = null, name = '';
      if (kind === 'string') {
        const a = als.find((x) => x.id === alSel.value), al = a && P().alignment(a), prof = a && P().designProfile(a);
        tol = { tolH: num(inputs.tolH, true), tolV: num(inputs.tolV, true), reach: num(inputs.reach) };
        if (!al?.ok) errs.push(t('sk.noal'));
        else if (!prof?.ok || (a.pvis || []).length < 2) errs.push(t('ab.err.noprofile', { name: a.name }));
        if (!errs.length) { name = a.name; result = checkString(al, points, { ...tol, level: (sta) => prof.elevationAt(sta) }); }
      } else if (kind === 'surface') {
        const s = surfs.find((x) => x.key === surfSel.value);
        tol = { tolV: num(surfTol, true) };
        if (!s) errs.push(t('ab.nodesign'));
        if (!errs.length) { name = s.name; result = checkSurface(points, { ...tol, elevation: s.elevation }); }
      } else {
        const vals = { tolInv: num(inputs.tolInv, true), tolH: num(inputs.lineTol, true), tolFall: num(inputs.tolFall, true), reach: num(inputs.pipeReach), endReach: num(inputs.endReach) };
        tol = vals;
        if (!errs.length) { name = P().state.network.name; result = checkDrain(P().state.network, points, vals); }
      }
      if (errs.length) { report.replaceChildren(el('div', { className: 'cv-report is-error' }, el('ul', {}, ...errs.map((m) => el('li', {}, m))))); ctx.redraw(); return; }
      out = { kind, result, tol, name };
      // marks: the failed points, and the pipes whose fall failed
      const st = new Map((net?.structures || []).map((s) => [s.id, s]));
      const pipes = (result.falls || []).filter((f) => f.status === 'fail').map((f) => { const p = net.pipes.find((x) => x.id === f.pipe); return { a: st.get(p.from), b: st.get(p.to), name: f.name }; });
      marks = { project: P(), version: P().version, points: result.rows.filter((r) => r.status === 'fail').map((r) => ({ x: r.x, y: r.y, n: r.n })), pipes };
      const marked = marks.points.length + marks.pipes.length;
      report.replaceChildren(
        el('p', { className: 'cv-note', 'data-ab-sum': '' }, sumText(result.sum)),
        el('p', { className: 'cv-note' }, t('ab.signs') + ' ' + tolText(kind, tol, U())),
        table(columns(kind, U()), result.rows, 'data-ab-table'),
        ...(result.rows.length > SHOWN ? [el('p', { className: 'cv-note' }, t('sk.more', { n: result.rows.length - SHOWN }))] : []),
        ...(kind === 'drain' && result.falls.length ? [el('h3', { className: 'cv-h3' }, t('ab.falls')), table(fallColumns(U()), result.falls, 'data-ab-falls')] : []),
        ...(marked ? [el('p', { className: 'cv-note', 'data-ab-marked': '' }, t('ab.marked'))] : []),
        el('p', { className: 'cv-note' }, t('ab.disclaimer')));
      csvB.disabled = pdfB.disabled = false; clearB.disabled = !marked;
      ctx.redraw();
    }
    for (const x of [kindSel, alSel, surfSel, grpSel]) x.addEventListener('change', update);
    const title = () => out.name + ' ' + t('ab.title');
    const stem = () => ctx.fileStem() + ' - ' + out.name.replace(/[\\/:*?"<>|]/g, '_') + ' as-built';
    csvB.onclick = () => { if (!out) return; ctx.download(stem() + '.csv', new Blob(['﻿' + asBuiltCsv(out.kind, out.result, { units: U(), title: title(), tol: out.tol })], { type: 'text/csv' })); ctx.say(t('ab.saved.csv')); };
    pdfB.onclick = async () => {
      if (!out) return;
      const { sheets } = asBuiltSheets(out.kind, out.result, { paper: paper.value, units: U(), title: title(), name: out.name, tol: out.tol });
      const { bytes, report: rep } = await toPdfPages(sheets, { title: title() });
      ctx.download(stem() + '.pdf', new Blob([bytes], { type: 'application/pdf' }));
      ctx.say(t('ab.saved.pdf', { p: rep.pages }));
    };
    clearB.onclick = () => { clear(); clearB.disabled = true; };
    const dlg = el('dialog', { className: 'cv-dialog cv-pcdlg', 'aria-labelledby': id + '-h', 'data-ab-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('ab.title')), closeBtn),
        el('div', { className: 'cv-dlg-body' },
          row(kindSel, t('ab.against')), alBox, surfBox, row(grpSel, t('ab.points')),
          boxes.string, boxes.surface, boxes.drain,
          row(paper, t('sk.paper')),
          report),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('tv.close')), clearB, csvB, pdfB)));
    closeBtn.onclick = () => dlg.close();
    dlg.addEventListener('close', () => { dlg.remove(); ctx.redraw(); ctx.refocus(); });
    ctx.root.append(dlg);
    update();
    dlg.showModal();
    kindSel.focus();
  }
  return { button, netButton, open, command, overlay, clear };
}

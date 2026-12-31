/* SPDX-License-Identifier: Apache-2.0 */
/**
 * transform-fit-ui.js — the Transform coordinates dialog (s-3133): control pairs source → target, the method, the residuals, then the
 * transformation of the survey points (the selected ones or all) and of the selected line or parcel. The numbers are transform-fit.js's.
 * One undo step. Heights are not changed.
 *
 *   createTransformFit(ctx) → { command(c) → handled }
 *   ctx = { root, el, project: () => Project, say, selected: () => sel, picked: () => Set of point names, redraw(), download(name, blob), fileStem, refocus() }
 *
 * Command `transform-points` (typed TRANSFORM, HELMERT).
 */

import { t } from './i18n.js';
import { fixed } from './units.js';
import { readPairs, fitTransform, METHODS } from './transform-fit.js';

const LIST = { feature: 'features', parcel: 'parcels' };

export function createTransformFit(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();

  const pointAt = (name) => {
    const T = P().pointTable, i = T.indexOfName(String(name).trim());
    const p = i < 0 ? null : T.get(i);
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  };
  /** The selected line or parcel, or null. */
  function shape() {
    const sel = ctx.selected(), key = LIST[sel?.kind];
    const f = key ? (P().state[key] || []).find((q) => q.id === sel.id) : null;
    return f ? { key, id: f.id, name: f.name, arcs: f.pts.some((p) => p.b) } : null;
  }

  function report(fit, pairs) {
    const q = fit.params, out = [t('xf.rep.head', { method: t('xf.method.' + fit.method), n: pairs.length })];
    if (fit.method === 'helmert') out.push(t('xf.rep.helmert', { scale: q.scale.toFixed(8), rot: (q.rotation * 180 / Math.PI).toFixed(6), e: fixed(q.tx, 4), n: fixed(q.ty, 4) }));
    else if (fit.method === 'affine') out.push("E' = " + fixed(q.tx, 4) + ' + ' + q.a.toFixed(10) + ' E + ' + q.c.toFixed(10) + ' N', "N' = " + fixed(q.ty, 4) + ' + ' + q.b.toFixed(10) + ' E + ' + q.d.toFixed(10) + ' N');
    else {
      out.push(t('xf.rep.poly', { e0: fixed(q.e0, 4), n0: fixed(q.n0, 4), e1: fixed(q.e1, 4), n1: fixed(q.n1, 4) }));
      q.terms.forEach(([i, j], k) => out.push('dE^' + i + ' dN^' + j + ': ' + q.ce[k].toExponential(8) + ' , ' + q.cn[k].toExponential(8)));
    }
    out.push(t('xf.rep.stats', { rms: fixed(fit.rms, 4), s0: fit.sigma0 === null ? '—' : fixed(fit.sigma0, 4), r: fit.redundancy }), '', [t('xf.col.pair'), t('xf.col.de'), t('xf.col.dn'), t('xf.col.d')].join('\t'));
    fit.residuals.forEach((v, i) => out.push([pairs[i].line, fixed(v.dx, 4), fixed(v.dy, 4), fixed(v.d, 4)].join('\t')));
    return out.join('\n') + '\n';
  }

  function open() {
    if (ctx.root.querySelector('[data-xf-dialog]')) return;
    const id = 'cv-xf', sel = shape(), picked = ctx.picked(), total = P().pointTable.length;
    let fit = null, pairs = [];
    const area = el('textarea', { className: 'cv-input', id: id + '-pairs', rows: 7, spellcheck: false, style: 'width:100%;font-family:monospace', 'data-xf-pairs': '' });
    const method = el('select', { className: 'cv-select', id: id + '-method', 'data-xf-method': '' }, ...METHODS.map((m) => el('option', { value: m }, t('xf.method.' + m))));
    const unit = el('input', { type: 'checkbox', id: id + '-unit', 'data-xf-unit': '' });
    const out = el('div', { 'data-xf-result': '', 'aria-live': 'polite' });
    const radio = (value, label, checked, disabled = false) => {
      const i = el('input', { type: 'radio', name: id + '-pts', id: id + '-pts-' + value, value, checked, disabled });
      return el('div', { className: 'cv-check' }, i, ' ', el('label', { for: i.id }, label));
    };
    const also = el('input', { type: 'checkbox', id: id + '-shape', checked: !!sel, 'data-xf-shape': '' });
    const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', disabled: true, 'data-xf-apply': '' }, t('xf.apply'));
    const save = el('button', { type: 'button', className: 'btn-line btn-sm-cc', disabled: true, 'data-xf-report': '' }, t('xf.report'));
    const closeBtn = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('xf.close') }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-h', 'data-xf-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('xf.title')), closeBtn),
        el('div', { className: 'cv-dlg-body' },
          el('label', { for: area.id }, t('xf.pairs')), area, el('p', { className: 'cv-note' }, t('xf.pairs.note')),
          el('div', { className: 'cv-row' }, el('label', { for: method.id }, t('xf.method')), method),
          el('div', { className: 'cv-check' }, unit, ' ', el('label', { for: unit.id }, t('xf.unit'))),
          out,
          el('h3', { className: 'cv-h3' }, t('xf.move')),
          radio('sel', t('xf.move.sel', { n: picked.size }), !!picked.size, !picked.size),
          radio('all', t('xf.move.all', { n: total }), !picked.size && !sel && !!total, !total),
          radio('none', t('xf.move.none'), !picked.size && (!!sel || !total)),
          sel ? el('div', { className: 'cv-check' }, also, ' ', el('label', { for: also.id }, t('xf.move.shape', { name: sel.name }))) : el('p', { className: 'cv-note' }, t('xf.move.hint'))),
        el('div', { className: 'cv-dlg-foot' }, el('button', { type: 'button', className: 'btn-line btn-sm-cc', onclick: () => dlg.close() }, t('xf.cancel')), save, go)));

    const note = (text) => el('p', { className: 'cv-note', 'data-xf-note': '' }, text);
    function compute() {
      const r = readPairs(area.value, pointAt);
      pairs = r.pairs;
      unit.disabled = method.value !== 'helmert';
      fit = null;
      const rows = [];
      if (r.bad.length) rows.push(note(t('xf.bad', { lines: r.bad.slice(0, 20).join(', ') })));
      if (pairs.length) {
        const f = fitTransform(pairs, { method: method.value, unit: !unit.disabled && unit.checked });
        if (f.error) rows.push(note(t('xf.err.' + f.error)));
        else {
          fit = f;
          rows.push(el('table', { className: 'cv-table', 'data-xf-table': '' },
            el('thead', {}, el('tr', {}, ...['pair', 'de', 'dn', 'd'].map((c) => el('th', { scope: 'col' }, t('xf.col.' + c))))),
            el('tbody', {}, ...f.residuals.map((v, i) => el('tr', {}, ...[pairs[i].line, fixed(v.dx, 4), fixed(v.dy, 4), fixed(v.d, 4)].map((x) => el('td', {}, String(x))))))),
            el('p', { 'data-xf-stats': '' }, t('xf.rep.stats', { rms: fixed(f.rms, 4), s0: f.sigma0 === null ? '—' : fixed(f.sigma0, 4), r: f.redundancy })));
          if (f.method === 'helmert') rows.push(note(t('xf.rep.helmert', { scale: f.params.scale.toFixed(8), rot: (f.params.rotation * 180 / Math.PI).toFixed(6), e: fixed(f.params.tx, 4), n: fixed(f.params.ty, 4) })));
          if (!f.redundancy) rows.push(note(t('xf.exact')));
          if (f.method.startsWith('poly')) rows.push(note(t('xf.poly.warn')));
        }
      }
      out.replaceChildren(...rows);
      go.disabled = save.disabled = !fit;
    }

    go.onclick = () => {
      if (!fit) return;
      const mode = dlg.querySelector('input[name="' + id + '-pts"]:checked')?.value || 'none';
      const obj = sel && also.checked ? sel : null;
      if (mode === 'none' && !obj) { ctx.say(t('xf.nothing')); return; }
      if (obj?.arcs && fit.method !== 'helmert') { ctx.say(t('xf.arcs', { name: obj.name })); return; }
      let moved = 0;
      P().editPointTable(t('xf.undo'), (ed, state) => {
        if (mode !== 'none') {
          const T = P().pointTable, { xs, ys } = T.getXY();
          const idx = mode === 'all' ? null : T.indexesWhereName((n) => picked.has(n) || picked.has(String(n)));
          const one = (i) => { if (!Number.isFinite(xs[i]) || !Number.isFinite(ys[i])) return; const q = fit.apply({ x: xs[i], y: ys[i] }); xs[i] = q.x; ys[i] = q.y; moved++; };
          if (idx) idx.forEach(one); else for (let i = 0; i < xs.length; i++) one(i);
          ed.setXY(xs, ys);
        }
        if (obj) {
          const i = (state[obj.key] || []).findIndex((q) => q.id === obj.id);
          if (i >= 0) state[obj.key][i] = { ...state[obj.key][i], pts: state[obj.key][i].pts.map((p) => ({ ...p, ...fit.apply(p) })) };
        }
      });
      dlg.close();
      ctx.redraw();
      const rms = fixed(fit.rms, 4);
      ctx.say(obj ? t('xf.done', { n: moved, shape: obj.name, rms }) : t('xf.done.points', { n: moved, rms }));
    };
    save.onclick = () => { if (fit) ctx.download((ctx.fileStem?.() || 'project') + '-transform.txt', new Blob([report(fit, pairs)], { type: 'text/plain' })); };
    area.oninput = method.onchange = unit.onchange = compute;
    closeBtn.onclick = () => dlg.close();
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    compute();
    dlg.showModal();
    area.focus();
  }

  return {
    command(c) { if (c !== 'transform-points') return false; open(); return true; },
  };
}

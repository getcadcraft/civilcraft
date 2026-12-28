/* SPDX-License-Identifier: Apache-2.0 */
/**
 * survey-tools-ui.js — the surveyor's two panels (0.15 s-2732, Andrew Bay): Inverse and Best fit. The numbers are survey-tools.js's; the bearing / azimuth
 * label command is measure-tools-ui.js's (label-bearing), since the labels live with the other plan labels.
 *
 *   createSurveyTools(ctx) → { command(c) → handled, isOn(), updateTools(), overlay(c2d, toScreen, C), close() }
 *   ctx = { root, el, project: () => Project, units, say, armPick(label, cb), endPick(), setTool, view, zAt(x, y), refresh(), cursor(), picking(),
 *           selected() → the picked survey points' names, planEl, relayout, refocus, updateTools }
 *
 * Commands `inverse` (typed INVERSE, INV) and `best-fit` (typed BESTFIT, FITLINE, FITCURVE).
 *   Inverse    [data-sy-inverse]  From / To boxes (`[data-sy-from]`, `[data-sy-to]`: a point number or "easting, northing"), a Pick button for each (a click on a
 *              survey point takes the point itself, with its elevation), Chain (`[data-sy-chain]`: the end of one leg is the start of the next, the plan keeps
 *              asking for the next point until Esc). Reads bearing, azimuth, horizontal and slope distance, elevation difference, grade and the northing /
 *              easting differences; Copy; "Place label" puts the leg on the plan as a bearing label (one undo step); `[data-sy-legs]` lists the legs so far.
 *   Best fit   [data-sy-fit]  Points `[data-sy-list]` (numbers and ranges: 1-8, 12), "Use selected points", Pick points; Fit `[data-sy-kind]` line | curve;
 *              a row per point `[data-sy-row]` with its offset from the fit and a Use checkbox `[data-sy-use]` (off = left out, refit at once); the worst
 *              point is marked and "Leave out the worst" drops it. Draw as line or arc (a drawn feature, `shape` line / arc) or Make alignment (the center
 *              line through the fit; a curve keeps its radius). Each is ONE undo step and can carry a bearing label tied to the new line.
 */
import { t } from './i18n.js';
import { fixed } from './units.js';
import { floatPanel } from './float-panel.js';
import { starOf } from './unit-prefs.js';
import * as S from './survey-tools.js';
import { buildShape } from './drawing.js';
import { FEATURE_DEFAULTS } from './featureline.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function createSurveyTools(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const U = () => (ctx.units() === 'm' ? 'm' : 'ft');
  const fmt = () => S.angleFormat(starOf('angle'));
  const DEC = 3;

  // ------------------------------------------------------------------ shared bits
  const pointByName = (name) => {
    const T = P().pointTable, i = T.indexOfName(String(name).trim());
    if (i < 0) return null;
    const p = T.get(i);
    return p && fin(p.x) && fin(p.y) ? { x: p.x, y: p.y, z: fin(p.z) ? p.z : null, n: String(p.n) } : null;
  };
  /** "5" (a point of this file) or "x, y" (easting, northing). */
  function readPoint(text) {
    const s = String(text ?? '').trim();
    if (!s) return null;
    const parts = s.split(/\s*,\s*|\s+/).filter(Boolean);
    if (parts.length === 2) { const x = Number(parts[0]), y = Number(parts[1]); if (fin(x) && fin(y)) return { x, y, z: null }; }
    return pointByName(s);
  }
  /** Numbers and ranges ("1-8, 12 15") into point names that exist, in the order given, each once. */
  function parseList(text) {
    const out = [], seen = new Set(), bad = [];
    const put = (name) => { if (seen.has(name)) return; if (pointByName(name)) { seen.add(name); out.push(name); } else bad.push(name); };
    for (const tok of String(text ?? '').split(/[,;\s]+/).filter(Boolean)) {
      const r = /^(\d+)\s*-\s*(\d+)$/.exec(tok);
      if (r && Number(r[2]) - Number(r[1]) < 20000 && Number(r[2]) >= Number(r[1])) { const T = P().pointTable; for (let v = Number(r[1]); v <= Number(r[2]); v++) { const nm = String(v); if (T.indexOfName(nm) >= 0) put(nm); } } else put(tok);
    }
    return { names: out, bad };
  }
  const compress = (names) => names.join(', ');
  const copy = (text) => {
    const done = () => ctx.say(t('sy.copied'));
    const fallback = () => { const ta = el('textarea', { style: 'position:fixed;left:-9999px;top:0' }); ta.value = text; document.body.append(ta); ta.select(); try { document.execCommand('copy'); done(); } catch { ctx.say(t('sy.copy.failed')); } ta.remove(); };
    try { if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch { fallback(); }
  };
  const lab = (i, text, id) => el('label', { className: 'cv-curvebar-r', for: id, style: 'display:grid;gap:.2rem' }, el('span', {}, text), i);
  const btn = (label, onclick, attr, cls = 'btn-line btn-sm-cc') => el('button', { type: 'button', className: cls, [attr]: '', onclick }, label);
  const dl = (rows) => el('dl', { className: 'cv-dl', 'data-sy-values': '' }, ...rows.flatMap(([k, v, key]) => [el('dt', {}, k), el('dd', { 'data-sy-v': key || '' }, v)]));
  function panel(id, titleKey, attr, key, inset, closeFn) {
    const hid = id + '-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('sy.close'), 'data-sy-close': '', onclick: closeFn }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const body = el('div', { className: 'cv-dlg-body', style: 'display:grid;gap:.5rem' });
    const foot = el('div', { className: 'cv-actions', style: 'flex-wrap:wrap' });
    const dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, [attr]: '', 'data-popfit': 'off', open: '', style: 'width:min(25rem,calc(100vw - 2rem));inset:' + inset },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t(titleKey)), close), body, foot));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    ctx.root.append(dlg);
    const fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key, plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('sy.dock.left'), right: t('sy.dock.right'), float: t('sy.dock.float') } });
    return { dlg, body, foot, fp };
  }
  const inputKeys = (i, then) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); then?.(); } if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); } });
  const changeLabel = (what, fn) => P().change(what, fn);
  /** A bearing label for a leg as the project file keeps it (cleanLabels reads it back). */
  const legLabel = (a, b, extra = {}) => ({ id: P().nextId('lb'), kind: 'bearing', x: a.x, y: a.y, x2: b.x, y2: b.y, mode: 'bearing', dist: true, show: { n: false, e: false, z: false }, dec: 2, mm: 2, ...extra });

  // ================================================================== INVERSE
  let inv = null;   // { w, st: { a, b, chain, legs[] }, fromIn, toIn, ... }

  function invResult() { return inv?.st.a && inv?.st.b ? S.inverse(inv.st.a, inv.st.b) : null; }
  const pointText = (p) => (p ? (p.n ? p.n : fixed(p.x, DEC) + ', ' + fixed(p.y, DEC)) : '');
  function invRender() {
    if (!inv) return;
    const r = invResult(), o = { fmt: fmt(), dec: 2, units: U() };
    inv.fromIn.value = pointText(inv.st.a); inv.toIn.value = pointText(inv.st.b);
    inv.values.replaceChildren(r ? dl(S.inverseLines(r, o).map((l) => { const [k, v] = l.split('\t'); return [k, v]; }).map(([k, v], i) => [k, v, ['bearing', 'azimuth', 'h', 'slope', 'dz', 'grade', 'dn', 'de'][i]]))
      : el('p', { className: 'cv-note', 'data-sy-waiting': '' }, inv.st.a ? t('sy.inv.pickto') : t('sy.inv.pickfrom')));
    inv.legsBox.replaceChildren(...inv.st.legs.map((g, i) => el('li', { 'data-sy-leg': String(i + 1) }, t('sy.inv.leg', { n: i + 1, from: pointText(g.a), to: pointText(g.b), text: S.lineLabelText(g.a, g.b, { mode: 'bearing', dist: true, fmt: fmt(), dec: 2, units: U() }) }))));
    inv.legsWrap.hidden = !inv.st.legs.length;
    inv.place.disabled = !r; inv.copyB.disabled = !r;
    ctx.view?.invalidate?.();
  }
  function invSet(which, p) {
    if (!inv) return;
    inv.st[which] = p;
    const r = invResult();
    if (which === 'b' && r && r.h >= 1e-9) {
      inv.st.legs.push({ a: inv.st.a, b: inv.st.b });
      ctx.say(t('sy.inv.done', { bearing: S.directionText(r.dir, { mode: 'bearing', fmt: fmt(), dec: 2 }), h: fixed(r.h, 2), u: U() }));
    }
    invRender();
  }
  function invPickFrom() { ctx.setTool('select'); ctx.armPick(t('sy.pick.from'), (p) => { invSet('a', snapped(p)); invPickTo(); }); }
  function invPickTo() {
    ctx.setTool('select');
    ctx.armPick(t('sy.pick.to'), (p) => {
      if (!inv) return;
      if (inv.st.b && inv.chain.checked) inv.st.a = inv.st.b;   // the end of the last leg is the start of this one
      invSet('b', snapped(p));
      if (inv?.chain.checked) invPickTo();   // and on, until Esc
    });
  }
    /** A pick as a point: a survey point is itself (name and elevation); any other place takes the ground's elevation when there is one. */
  function snapped(p) {
    if (p.kind === 'point' && p.label) { const q = pointByName(p.label); if (q) return q; }
    const z = fin(p.z) ? p.z : (() => { const g = ctx.zAt?.(p.x, p.y); return fin(g) ? g : null; })();
    return { x: p.x, y: p.y, z };
  }
  function invOpen() {
    if (inv) return;
    const w = panel('cv-sy-inv', 'sy.inv.title', 'data-sy-inverse', 'cc-civil-sy-inv-panel', '8rem auto auto 19rem', () => invClose());
    const fromIn = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'data-sy-from': '', id: 'cv-sy-from', 'aria-label': t('sy.from'), placeholder: t('sy.ph.point'), style: 'width:100%' });
    const toIn = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'data-sy-to': '', id: 'cv-sy-to', 'aria-label': t('sy.to'), placeholder: t('sy.ph.point'), style: 'width:100%' });
    const chain = el('input', { type: 'checkbox', id: 'cv-sy-chain', 'data-sy-chain': '', checked: true });
    const values = el('div', { 'data-sy-result': '', 'aria-live': 'polite' });
    const legsBox = el('ol', { className: 'cv-note', 'data-sy-legs': '', style: 'margin:0;padding-left:1.2rem;white-space:pre-line' });
    const legsWrap = el('div', { hidden: true }, el('p', { className: 'cv-note', style: 'margin:0' }, t('sy.inv.legs')), legsBox);
    const typed = () => {   // typed boxes: both read, the leg is worked out
      const a = readPoint(fromIn.value), b = readPoint(toIn.value);
      if (!a || !b) { ctx.say(t('sy.err.point')); return; }
      inv.st.a = a; inv.st.b = null; invSet('b', b);
    };
    inputKeys(fromIn, typed); inputKeys(toIn, typed);
    const pickFrom = btn(t('sy.pick'), () => invPickFrom(), 'data-sy-pick-from'), pickTo = btn(t('sy.pick'), () => invPickTo(), 'data-sy-pick-to');
    const place = btn(t('sy.inv.place'), () => invPlace(), 'data-sy-place', 'btn-plot btn-sm-cc');
    const copyB = btn(t('sy.copy'), () => { const r = invResult(); if (r) copy([t('sy.inv.copy.head', { u: U() }), ...S.inverseLines(r, { fmt: fmt(), dec: 2, units: U() })].join('\n')); }, 'data-sy-copy');
    const again = btn(t('sy.inv.again'), () => { inv.st.a = null; inv.st.b = null; invRender(); invPickFrom(); }, 'data-sy-again');
    w.body.append(el('p', { className: 'cv-note' }, t('sy.inv.lede')),
      el('div', { style: 'display:grid;grid-template-columns:1fr auto;gap:.4rem;align-items:end' }, lab(fromIn, t('sy.from'), 'cv-sy-from'), pickFrom, lab(toIn, t('sy.to'), 'cv-sy-to'), pickTo),
      el('label', { className: 'cv-check', for: 'cv-sy-chain' }, chain, t('sy.inv.chain')), values, legsWrap);
    w.foot.append(place, copyB, again);
    inv = { w, st: { a: null, b: null, legs: [] }, fromIn, toIn, chain, values, legsBox, legsWrap, place, copyB };
    // two survey points already selected: that is the leg
    const sel = (ctx.selected?.() || []).map(String);
    if (sel.length === 2 && pointByName(sel[0]) && pointByName(sel[1])) { inv.st.a = pointByName(sel[0]); invSet('b', pointByName(sel[1])); } else invRender();
    ctx.say(t('sy.inv.on'));
    ctx.updateTools?.();
    if (!inv.st.a) invPickFrom(); else if (!inv.st.b) invPickTo();
  }
  function invPlace() {
    const r = invResult();
    if (!r || r.h < 1e-9) { ctx.say(t('sy.err.same')); return; }
    changeLabel(t('sy.undo.label'), (s) => { (s.labels ||= []).push(legLabel(inv.st.a, inv.st.b)); });
    ctx.refresh?.();
    ctx.say(t('sy.inv.placed'));
  }
  function invClose() {
    if (!inv) return;
    ctx.endPick?.();
    inv.w.fp?.destroy(); inv.w.dlg.remove(); inv = null;
    ctx.say(t('sy.inv.off')); ctx.refocus?.(); ctx.view?.invalidate?.(); ctx.updateTools?.();
  }

  // ================================================================== BEST FIT
  let bf = null;   // { w, names[], off: Set of names left out, kind, fit, boxes }

  function bfPoints() {
    const rows = [];
    for (const n of bf.names) { const p = pointByName(n); if (p) rows.push({ n, ...p, use: !bf.off.has(n) }); }
    return rows;
  }
  function bfCompute() {
    const rows = bfPoints(), use = rows.filter((r) => r.use);
    const fit = bf.kind === 'curve' ? S.fitCircle(use) : S.fitLine(use);
    bf.rows = rows; bf.use = use; bf.fit = fit;
    // residual per used row (the fit saw `use` in order; i is its index there)
    bf.res = new Map();
    if (fit.ok) fit.residuals.forEach((r) => bf.res.set(use[r.i].n, r.off));
    return fit;
  }
  const off = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + fixed(Math.abs(v), 3);
  function bfRender() {
    if (!bf) return;
    const fit = bfCompute(), u = U(), d = 3, o = { fmt: fmt(), dec: 2 };
    bf.listIn.value = compress(bf.names);
    bf.count.textContent = t('sy.bf.count', { n: bf.use.length, total: bf.rows.length });
    bf.table.replaceChildren(...bf.rows.map((r) => {
      const res = bf.res.get(r.n), worst = fit.ok && r.use && bf.use[fit.worst]?.n === r.n;
      const c = el('input', { type: 'checkbox', checked: r.use, 'aria-label': t('sy.bf.use', { n: r.n }), 'data-sy-use': r.n, onchange: () => { if (c.checked) bf.off.delete(r.n); else bf.off.add(r.n); bfRender(); } });
      return el('tr', { 'data-sy-row': r.n, ...(worst ? { 'data-sy-worst': '', style: 'font-weight:600' } : {}) },
        el('td', {}, c), el('th', { scope: 'row' }, r.n), el('td', { className: 'num', 'data-sy-off': '' }, res === undefined ? t('sy.none') : off(res)), el('td', {}, worst ? t('sy.bf.worst') : ''));
    }));
    let rows = [];
    if (!fit.ok) rows = null;
    else if (bf.kind === 'curve') {
      rows = [
        [t('sy.bf.r.radius'), fixed(fit.r, d) + ' ' + u, 'radius'], [t('sy.bf.r.center'), t('sy.bf.nz', { n: fixed(fit.c.y, d), e: fixed(fit.c.x, d) }), 'center'],
        [t('sy.bf.r.delta'), fixedDeg(fit.deltaDeg) + ' ' + t(fit.turn > 0 ? 'sy.bf.left' : 'sy.bf.right'), 'delta'],
        [t('sy.bf.r.length'), fixed(fit.L, d) + ' ' + u, 'length'], [t('sy.bf.r.chord'), fixed(fit.chord, d) + ' ' + u, 'chord'],
        [t('sy.bf.r.tangent'), fit.tangent === null ? t('sy.none') : fixed(fit.tangent, d) + ' ' + u, 'tangent'],
        [t('sy.bf.r.start'), t('sy.bf.nz', { n: fixed(fit.a.y, d), e: fixed(fit.a.x, d) }), 'start'], [t('sy.bf.r.end'), t('sy.bf.nz', { n: fixed(fit.b.y, d), e: fixed(fit.b.x, d) }), 'end'],
      ];
    } else {
      rows = [
        [t('sy.r.bearing'), S.directionText(fit.dir, { mode: 'bearing', fmt: o.fmt, dec: 2 }), 'bearing'], [t('sy.r.azimuth'), S.directionText(fit.dir, { mode: 'azimuth', fmt: o.fmt, dec: 2 }), 'azimuth'],
        [t('sy.bf.r.length'), fixed(fit.length, d) + ' ' + u, 'length'],
        [t('sy.bf.r.start'), t('sy.bf.nz', { n: fixed(fit.a.y, d), e: fixed(fit.a.x, d) }), 'start'], [t('sy.bf.r.end'), t('sy.bf.nz', { n: fixed(fit.b.y, d), e: fixed(fit.b.x, d) }), 'end'],
      ];
    }
    if (rows) {
      rows.push([t('sy.bf.r.max'), fixed(fit.max, d) + ' ' + u, 'max'], [t('sy.bf.r.rms'), fixed(fit.rms, d) + ' ' + u, 'rms'], [t('sy.bf.r.worstp'), t('sy.bf.pt', { n: bf.use[fit.worst]?.n ?? '' }), 'worst']);
      bf.result.replaceChildren(dl(rows));
    } else bf.result.replaceChildren(el('p', { className: 'cv-note', 'data-sy-problem': '' }, t('sy.bf.err.' + fit.why)));
    const ok = !!fit.ok && !(bf.kind === 'line' && fit.straight);
    bf.draw.disabled = !ok; bf.align.disabled = !ok || (bf.kind === 'curve' && !S.arcAlignment(fit)); bf.worstB.disabled = !fit.ok || bf.use.length <= (bf.kind === 'curve' ? 3 : 2); bf.copyB.disabled = !fit.ok;
    bf.draw.textContent = t(bf.kind === 'curve' ? 'sy.bf.draw.arc' : 'sy.bf.draw.line');
    ctx.view?.invalidate?.();
  }
  const fixedDeg = (deg) => { const s = Math.round(deg * 3600), D = Math.floor(s / 3600), M = Math.floor((s % 3600) / 60), Sx = s % 60; return D + '°' + String(M).padStart(2, '0') + "'" + String(Sx).padStart(2, '0') + '"'; };
  function bfSetList(text) {
    const { names, bad } = parseList(text);
    bf.names = names;
    bf.off = new Set([...bf.off].filter((n) => names.includes(n)));
    if (bad.length) ctx.say(t('sy.bf.unknown', { list: bad.slice(0, 5).join(', ') }));
    bfRender();
  }
  function bfPickMore() {
    ctx.setTool('select');
    ctx.armPick(t('sy.pick.fitpt'), (p) => {
      if (p.kind === 'point' && p.label && pointByName(p.label)) { if (!bf.names.includes(p.label)) bf.names.push(p.label); bf.off.delete(p.label); bfRender(); ctx.say(t('sy.bf.added', { n: p.label, count: bf.names.length })); }
      else ctx.say(t('sy.bf.notpoint'));
      bfPickMore();   // until Esc
    });
  }
  function bfFitData() { return bf?.fit?.ok ? bf.fit : null; }
  function zOf(p) { if (fin(p.z)) return p.z; const g = ctx.zAt?.(p.x, p.y); return fin(g) ? g : 0; }
  function bfDraw() {
    const f = bfFitData(); if (!f) return;
    const isArc = bf.kind === 'curve', p = P();
    const pts = isArc ? [f.a, f.mid, f.b].map((q) => ({ x: q.x, y: q.y, z: zOf(q) })) : [f.a, f.b].map((q) => ({ x: q.x, y: q.y, z: zOf(q) }));
    const built = buildShape(isArc ? 'arc' : 'line', pts, { zAt: ctx.zAt });
    if (built.problem) { ctx.say(t(built.problem)); return; }
    const id = p.nextId('f'), n = (p.state.features || []).length + 1, D = FEATURE_DEFAULTS(U()), name = t(isArc ? 'sy.bf.name.arc' : 'sy.bf.name.line', { n });
    const withLabel = bf.labelIn.checked && !isArc;
    p.change(t(isArc ? 'sy.undo.arc' : 'sy.undo.line'), (s) => {
      (s.features ||= []).push({ id, name, pts: built.pts, closed: built.closed, use: 'off', construction: true, shape: isArc ? 'arc' : 'line', daylight: false, cut: D.cut, fill: D.fill });
      if (withLabel) (s.labels ||= []).push(legLabel(built.pts[0], built.pts[1], { ref: { kind: 'feature', id }, seg: 0 }));
    });
    ctx.refresh?.();
    ctx.say(t(isArc ? 'sy.bf.drawn.arc' : 'sy.bf.drawn.line', { name }));
  }
  function bfAlign() {
    const f = bfFitData(); if (!f) return;
    const pis = bf.kind === 'curve' ? S.arcAlignment(f) : [{ x: f.a.x, y: f.a.y, r: 0 }, { x: f.b.x, y: f.b.y, r: 0 }];
    if (!pis) { ctx.say(t('sy.bf.err.half')); return; }
    const p = P(), id = p.nextId('a'), name = t('sy.bf.name.al', { n: (p.state.alignments || []).length + 1 });
    p.change(t('sy.undo.al'), (s) => { (s.alignments ||= []).push({ id, name, start: 0, pis, pvis: [] }); });
    ctx.refresh?.();
    ctx.say(t('sy.bf.made.al', { name }));
  }
  function bfText() {
    const f = bfFitData(); if (!f) return '';
    const u = U(), d = 3, lines = [t('sy.bf.copy.head', { kind: t(bf.kind === 'curve' ? 'sy.bf.kind.curve' : 'sy.bf.kind.line'), n: bf.use.length, u })];
    if (bf.kind === 'curve') lines.push(t('sy.bf.r.radius') + '\t' + fixed(f.r, d), t('sy.bf.r.center') + '\t' + t('sy.bf.nz', { n: fixed(f.c.y, d), e: fixed(f.c.x, d) }), t('sy.bf.r.delta') + '\t' + fixedDeg(f.deltaDeg), t('sy.bf.r.length') + '\t' + fixed(f.L, d));
    else lines.push(t('sy.r.bearing') + '\t' + S.directionText(f.dir, { mode: 'bearing', fmt: fmt(), dec: 2 }), t('sy.r.azimuth') + '\t' + S.directionText(f.dir, { mode: 'azimuth', fmt: fmt(), dec: 2 }), t('sy.bf.r.length') + '\t' + fixed(f.length, d));
    lines.push(t('sy.bf.r.max') + '\t' + fixed(f.max, d), t('sy.bf.r.rms') + '\t' + fixed(f.rms, d), t('sy.bf.r.worstp') + '\t' + (bf.use[f.worst]?.n ?? ''), '', t('sy.bf.c.head'));
    for (const r of bf.rows) lines.push(r.n + '\t' + (r.use ? off(bf.res.get(r.n) ?? 0) : t('sy.bf.left.out')));
    return lines.join('\n');
  }
  function bfOpen() {
    if (bf) return;
    const w = panel('cv-sy-fit', 'sy.bf.title', 'data-sy-fit', 'cc-civil-sy-fit-panel', '6rem auto auto 19rem', () => bfClose());
    const listIn = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', 'data-sy-list': '', id: 'cv-sy-list', 'aria-label': t('sy.bf.list'), placeholder: t('sy.bf.list.ph'), style: 'width:100%' });
    const kind = el('select', { className: 'cv-select', 'data-sy-kind': '', id: 'cv-sy-kind', 'aria-label': t('sy.bf.kind') }, el('option', { value: 'line' }, t('sy.bf.kind.line')), el('option', { value: 'curve' }, t('sy.bf.kind.curve')));
    const labelIn = el('input', { type: 'checkbox', id: 'cv-sy-lab', 'data-sy-label': '', checked: true });
    const table = el('tbody', {}), count = el('p', { className: 'cv-note', 'data-sy-count': '', style: 'margin:0' }), result = el('div', { 'data-sy-result': '', 'aria-live': 'polite' });
    const tbl = el('div', { className: 'cv-table-wrap', style: 'min-height:min(14rem,45vh);max-height:min(22rem,55vh);overflow:auto' }, el('table', { className: 'cv-table', 'data-sy-table': '' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('sy.bf.c.use')), el('th', { scope: 'col' }, t('sy.bf.c.pt')), el('th', { scope: 'col', className: 'num' }, t('sy.bf.c.off', { u: U() })), el('th', { scope: 'col' }, ''))), table));
    inputKeys(listIn, () => bfSetList(listIn.value));
    listIn.addEventListener('change', () => bfSetList(listIn.value));
    kind.addEventListener('change', () => { bf.kind = kind.value; bfRender(); });
    const useSel = btn(t('sy.bf.usesel'), () => { const sel = (ctx.selected?.() || []).map(String); if (!sel.length) { ctx.say(t('sy.bf.nosel')); return; } bf.names = sel.filter((n) => pointByName(n)); bf.off.clear(); bfRender(); ctx.say(t('sy.bf.fromsel', { count: bf.names.length })); }, 'data-sy-usesel');
    const pick = btn(t('sy.bf.pickpts'), () => bfPickMore(), 'data-sy-pickpts');
    const clear = btn(t('sy.bf.clear'), () => { bf.names = []; bf.off.clear(); bfRender(); }, 'data-sy-clear');
    const worstB = btn(t('sy.bf.dropworst'), () => { const f = bfFitData(); if (!f) return; const n = bf.use[f.worst]?.n; if (n !== undefined) { bf.off.add(n); ctx.say(t('sy.bf.dropped', { n })); bfRender(); } }, 'data-sy-dropworst');
    const draw = btn('', () => bfDraw(), 'data-sy-draw', 'btn-plot btn-sm-cc');
    const align = btn(t('sy.bf.align'), () => bfAlign(), 'data-sy-align');
    const copyB = btn(t('sy.copy'), () => copy(bfText()), 'data-sy-copy');
    w.body.append(el('p', { className: 'cv-note' }, t('sy.bf.lede')), lab(listIn, t('sy.bf.list'), 'cv-sy-list'), el('div', { className: 'cv-row', style: 'flex-wrap:wrap' }, useSel, pick, clear),
      lab(kind, t('sy.bf.kind'), 'cv-sy-kind'), count, tbl, worstB, result,
      el('label', { className: 'cv-check', for: 'cv-sy-lab' }, labelIn, t('sy.bf.label')));
    w.foot.append(draw, align, copyB);
    bf = { w, names: [], off: new Set(), kind: 'line', listIn, kindIn: kind, labelIn, table, count, result, draw, align, copyB, worstB, rows: [], use: [], fit: null, res: new Map() };
    const sel = (ctx.selected?.() || []).map(String).filter((n) => pointByName(n));
    if (sel.length) bf.names = sel;
    bfRender();
    ctx.say(t('sy.bf.on'));
    ctx.updateTools?.();
  }
  function bfClose() {
    if (!bf) return;
    ctx.endPick?.();
    bf.w.fp?.destroy(); bf.w.dlg.remove(); bf = null;
    ctx.say(t('sy.bf.off')); ctx.refocus?.(); ctx.view?.invalidate?.(); ctx.updateTools?.();
  }

  // ------------------------------------------------------------------ the plan
  function overlay(c2d, Sx, C) {
    const ink = C.orange || C.action || '#e07000';
    if (inv) {
      const a = inv.st.a, b = inv.st.b || (ctx.picking?.() ? ctx.cursor?.() : null);
      c2d.save(); c2d.strokeStyle = ink; c2d.fillStyle = ink; c2d.lineWidth = 2; c2d.setLineDash([6, 4]);
      if (a && b) { const p = Sx(a.x, a.y), q = Sx(b.x, b.y); c2d.beginPath(); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); c2d.stroke(); }
      c2d.setLineDash([]);
      for (const g of inv.st.legs) { const p = Sx(g.a.x, g.a.y), q = Sx(g.b.x, g.b.y); c2d.globalAlpha = 0.5; c2d.beginPath(); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); c2d.stroke(); c2d.globalAlpha = 1; }
      for (const p0 of [a, inv.st.b]) if (p0) { const p = Sx(p0.x, p0.y); c2d.beginPath(); c2d.arc(p.x, p.y, 4, 0, Math.PI * 2); c2d.fill(); }
      c2d.restore();
    }
    if (bf) {
      c2d.save(); c2d.strokeStyle = ink; c2d.fillStyle = ink; c2d.lineWidth = 2;
      const f = bf.fit;
      if (f?.ok) {
        c2d.beginPath();
        if (bf.kind === 'curve') {
          const N = 64, sw = f.turn * f.delta;
          for (let k = 0; k <= N; k++) { const th = f.a0 + (sw * k) / N, q = Sx(f.c.x + f.r * Math.cos(th), f.c.y + f.r * Math.sin(th)); if (k) c2d.lineTo(q.x, q.y); else c2d.moveTo(q.x, q.y); }
        } else { const p = Sx(f.a.x, f.a.y), q = Sx(f.b.x, f.b.y); c2d.moveTo(p.x, p.y); c2d.lineTo(q.x, q.y); }
        c2d.stroke();
      }
      for (const r of bf.rows || []) {
        const q = Sx(r.x, r.y), worst = f?.ok && r.use && bf.use[f.worst]?.n === r.n;
        c2d.globalAlpha = r.use ? 1 : 0.45; c2d.lineWidth = worst ? 3 : 1.5;
        c2d.beginPath(); c2d.moveTo(q.x - 6, q.y - 6); c2d.lineTo(q.x + 6, q.y + 6); c2d.moveTo(q.x - 6, q.y + 6); c2d.lineTo(q.x + 6, q.y - 6); c2d.stroke();
        if (worst) { c2d.beginPath(); c2d.arc(q.x, q.y, 10, 0, Math.PI * 2); c2d.stroke(); }
      }
      c2d.restore();
    }
  }

  function command(c) {
    if (c === 'inverse') { if (inv) invClose(); else invOpen(); return true; }
    if (c === 'best-fit') { if (bf) bfClose(); else bfOpen(); return true; }
    return false;
  }
  function updateTools() {
    for (const [cmd, on] of [['inverse', !!inv], ['best-fit', !!bf]]) for (const b of ctx.root.querySelectorAll('[data-cmd="' + cmd + '"]')) b.setAttribute(b.getAttribute('role') === 'menuitemcheckbox' ? 'aria-checked' : 'aria-pressed', String(on));
  }
  // the points can change under an open panel (an edit, an undo): the table follows
  const refreshOpen = () => { if (bf) bfRender(); };
  return { command, isOn: () => !!(inv || bf), updateTools, overlay, close: () => { invClose(); bfClose(); }, refreshOpen };
}

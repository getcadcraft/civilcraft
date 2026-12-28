/* SPDX-License-Identifier: Apache-2.0 */
/**
 * alignment-from-line-ui.js — the "Alignment from a line" command (MW.172). The geometry is alignment-from-line.js.
 *
 *   createAlignmentFromLine(ctx) → { command(c) → handled, make(source, opts), closeNotes() }
 *     ctx = { root, el, project: () => Project, units, say, selection(), select({kind,id}), armPick(label, cb, extra),
 *             pickFeatureLine(w) → {id} | null, dropFeature(state, id), fit(bounds), refocus, planEl, relayout }
 *
 * Command `alignment-from-line` (typed ALIGNMENTFROMLINE): a selected feature line is used at once, else the prompt asks
 * for a click on a feature line or on a line of a DWG/DXF (or other map) layer. A dialog `[data-alfl-dialog]` asks the
 * start station `[data-alfl-start]`, Reverse direction `[data-alfl-reverse]` and Keep the original line
 * `[data-alfl-keep]` (a layer's line is always kept), OK is `[data-alfl-ok]`. The alignment is one undo step. Places
 * to check are listed in the panel `[data-alfl-notes]` (rows `[data-alfl-note]`, each with `[data-alfl-zoom]`).
 */
import { t } from './i18n.js';
import { fixed, formatStation, parseStation, unitOf } from './units.js';
import { floatPanel } from './float-panel.js';
import { arcOf } from './featureline.js';
import { alignmentFromPath, segmentsFromFeature, segmentsFromPoints, MAX_SEGMENTS } from './alignment-from-line.js';

const TOL = 0.01;   // project units: closer than this and the line and the alignment are the same

export function createAlignmentFromLine(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let panel = null, fp = null, off = null;
  const len = (v) => fixed(v, 2) + ' ' + unitOf(ctx.units()).short;

  /** A source line: { name, pts, closed, feature?: id } */
  function featureSource(id) {
    const f = (P().state.features || []).find((x) => String(x.id) === String(id));
    return f ? { name: f.name, pts: f.pts, closed: !!f.closed, feature: f.id, use: f.use } : null;
  }
  async function mapSource(w, tol) {
    const p = P();
    if (!p.state.gis?.layers?.length) return null;
    let GL;
    try { GL = await import('./gis-layers.js'); } catch { return null; }
    const h = GL.pickFeature(p, w.x, w.y, tol);
    const f = h && (p.gisFeatures.get(h.layer) || [])[h.i], g = f?.g;
    if (!g || (g.t !== 'ln' && g.t !== 'pg')) return null;
    // the part of the line nearest the click
    const parts = g.t === 'ln' ? g.c : g.c.flat();
    let best = parts[0], bd = Infinity;
    for (const r of parts) for (let i = 1; i < r.length; i++) {
      const [ax, ay] = r[i - 1], dx = r[i][0] - ax, dy = r[i][1] - ay, L = dx * dx + dy * dy;
      const u = L ? Math.max(0, Math.min(1, ((w.x - ax) * dx + (w.y - ay) * dy) / L)) : 0, d = Math.hypot(w.x - ax - dx * u, w.y - ay - dy * u);
      if (d < bd) { bd = d; best = r; }
    }
    const pts = (best || []).map((q) => ({ x: q[0], y: q[1] }));
    const name = f.p?.LAYER || p.state.gis.layers.find((l) => l.id === h.layer)?.name || h.layer;
    return { name: String(name), pts, closed: g.t === 'pg', feature: null };
  }

  /** The picked feature of a layer ({ kind: 'gis', layer, i }) when it is a line: its longest part. */
  async function selectedMapSource(s) {
    const p = P(), f = (p.gisFeatures.get(s.layer) || [])[s.i], g = f?.g;
    if (!g || g.t !== 'ln') return null;
    const best = g.c.reduce((a, r) => (r.length > a.length ? r : a), g.c[0] || []);
    if (best.length < 2) return null;
    const name = f.p?.NAME || f.p?.LAYER || p.state.gis.layers.find((l) => l.id === s.layer)?.name || s.layer;
    return { name: String(name), pts: best.map((q) => ({ x: q[0], y: q[1] })), closed: false, feature: null };
  }

  function pick() {
    ctx.armPick(t('alfl.pick'), async (pt) => {
      const w = pt.raw || pt, tol = ctx.tol();
      const hit = ctx.pickFeatureLine(w);
      const src = hit ? featureSource(hit.id) : await mapSource(w, tol);
      if (!src) { pick(); ctx.say(t('alfl.miss')); return; }
      ask(src);
    });
  }

  function command(c) {
    if (c !== 'alignment-from-line') return false;
    closeNotes();
    const s = ctx.selection();
    const src = s?.kind === 'feature' ? featureSource(s.id) : null;
    if (src) ask(src);
    else if (s?.kind === 'gis') selectedMapSource(s).then((m) => (m ? ask(m) : pick()));   // 0.14 MW.585: a picked center line of a layer is used at once
    else pick();
    return true;
  }

  /** The line as segments and what the converter says of it. */
  function convert(src, reverse) {
    const closed = src.closed;
    if (src.pts.length > MAX_SEGMENTS + 1) return { result: { error: 'many' }, found: 0 };
    let segments, found = 0;
    if (src.feature != null) segments = segmentsFromFeature(src.pts, closed, arcOf);
    else ({ segments, found } = segmentsFromPoints(src.pts, { tol: TOL }));   // a layer's line has only vertices
    return { result: alignmentFromPath(segments, { tol: TOL, reverse, closed }), found };
  }
  const errorText = (code) => t('alfl.err.' + code, { n: MAX_SEGMENTS });

  function ask(src) {
    const first = convert(src, false).result;
    if (first.error) { ctx.say(errorText(first.error)); return; }   // a closed line is refused before any question
    const start = el('input', { type: 'text', className: 'cv-input', id: 'cv-alfl-sta', value: formatStation(0, ctx.units()), 'data-alfl-start': '', inputMode: 'text', autocomplete: 'off' });
    const check = (attr, on, label, extra = {}) => {
      const box = el('input', { type: 'checkbox', 'data-alfl-opt': attr, ['data-alfl-' + attr]: '', ...extra });
      box.checked = on;
      return { box, row: el('label', { className: 'cv-check' }, box, ' ', label) };
    };
    const reverse = check('reverse', false, t('alfl.reverse'));
    const keep = check('keep', true, t('alfl.keep'));
    const side = el('p', { className: 'cv-note', 'data-alfl-side': '' });
    const sideText = () => {
      side.textContent = src.feature == null ? t('alfl.keep.layer') : keep.box.checked ? '' : t(src.use && src.use !== 'off' ? 'alfl.keep.off.ground' : 'alfl.keep.off');
      side.hidden = !side.textContent;
    };
    if (src.feature == null) keep.box.disabled = true;
    keep.box.addEventListener('change', sideText);
    sideText();
    const wrong = el('p', { className: 'cv-note', role: 'alert', hidden: true, 'data-alfl-wrong': '' });
    const go = () => {
      const sta = parseStation(start.value, ctx.units());
      if (sta === null) { wrong.textContent = t('alfl.badstation'); wrong.hidden = false; start.focus(); return; }
      dlg.close();
      make(src, { start: sta, reverse: reverse.box.checked, keep: keep.box.checked });
    };
    const dlg = el('dialog', { className: 'cv-dialog', 'aria-labelledby': 'cv-alfl-h', 'data-alfl-dialog': '' },
      el('div', { className: 'cv-dlg' },
        el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-alfl-h' }, t('alfl.title'))),
        el('div', { className: 'cv-dlg-body' },
          el('p', { className: 'cv-note' }, t('alfl.of', { name: src.name })),
          el('div', { className: 'cv-row' }, el('label', { htmlFor: 'cv-alfl-sta' }, t('alfl.start')), start),
          reverse.row, keep.row, side, wrong),
        el('div', { className: 'cv-dlg-foot' },
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-alfl-cancel': '', onclick: () => dlg.close() }, t('alfl.cancel')),
          el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-alfl-ok': '', onclick: go }, t('alfl.ok')))));
    dlg.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target === start) { e.preventDefault(); go(); } });
    dlg.addEventListener('close', () => { dlg.remove(); ctx.refocus(); });
    ctx.root.append(dlg);
    dlg.showModal();
    start.select();
  }

  /** One undo step: the new alignment (and, when asked, the feature line gone). → its id or null */
  function make(src, { start = 0, reverse = false, keep = true } = {}) {
    const { result: r, found } = convert(src, reverse);
    if (r.error) { ctx.say(errorText(r.error)); return null; }
    closeNotes();
    const p = P(), id = p.nextId('a'), name = t('cv.al.name', { n: p.state.alignments.length + 1 });
    const pis = r.pis.map((q) => ({ x: q.x, y: q.y, r: q.radius || 0 }));
    p.change(t('alfl.undo'), (s) => {
      s.alignments.push({ id, name, start, pis, pvis: [] });
      if (!keep && src.feature != null) ctx.dropFeature(s, src.feature);
    });
    ctx.select({ kind: 'alignment', id });
    const al = p.alignment(p.state.alignments.find((a) => a.id === id));
    ctx.say([t('alfl.done', { name, len: len(al.length) }), t('alfl.curves', { n: r.curves }),
      found ? t('alfl.found', { n: found }) : '', r.notes.length ? t('alfl.check', { n: r.notes.length }) : ''].filter(Boolean).join(' '));
    if (r.notes.length) showNotes(id, name, r.notes, al);
    return id;
  }

  function closeNotes() { if (!panel) return; off?.(); off = null; fp?.destroy(); fp = null; panel.remove(); panel = null; ctx.refocus(); }

  function noteText(q) {
    const moved = q.moved < 0.001 ? t('alfl.same', { u: unitOf(ctx.units()).short }) : t('alfl.moved', { d: len(q.moved) });
    return t('alfl.n.' + q.kind, { angle: fixed(q.angle || 0, 2) }) + ' ' + moved;
  }
  function showNotes(id, name, notes, al) {
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('alfl.close'), 'data-alfl-close': '', onclick: closeNotes }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const rows = notes.map((q) => ({ q, so: al.stationOffset(q.at.x, q.at.y) })).sort((a, b) => (a.so?.sta ?? 0) - (b.so?.sta ?? 0));
    const list = el('div', { className: 'cv-report' }, el('ul', {}, ...rows.slice(0, 200).map(({ q, so }) => {
      const sta = formatStation(so?.sta ?? al.start, ctx.units());
      const pad = ctx.units() === 'm' ? 15 : 50;
      return el('li', { 'data-alfl-note': q.kind },
        el('strong', {}, sta), ' ', noteText(q), ' ',
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-alfl-zoom': '', 'aria-label': t('alfl.zoom.at', { sta }), onclick: () => { ctx.select({ kind: 'alignment', id }); ctx.fit({ minX: q.at.x - pad, minY: q.at.y - pad, maxX: q.at.x + pad, maxY: q.at.y + pad }); } }, t('alfl.zoom')));
    })));
    panel = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'cv-alfl-nh', 'data-alfl-notes': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: 'cv-alfl-nh' }, t('alfl.places', { n: notes.length })), close),
        el('div', { className: 'cv-dlg-body' }, el('p', { className: 'cv-note' }, t('alfl.places.of', { name })), list,
          rows.length > 200 ? el('p', { className: 'cv-note' }, t('alfl.more', { n: rows.length - 200 })) : ''),
        el('div', { className: 'cv-dlg-foot' }, el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-alfl-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('alignment'); } }, t('alfl.help')))));
    panel.addEventListener('keydown', (e) => { if (e.target.closest('button, a')) e.stopPropagation(); if (e.key === 'Escape') closeNotes(); });
    ctx.root.append(panel);
    fp = floatPanel(panel, { handle: panel.querySelector('.cv-dlg-head'), key: 'cc-civil-alfl-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('alfl.dock.left'), right: t('alfl.dock.right'), float: t('alfl.dock.float') } });
    const heard = P();
    off = heard.on?.(() => { if (!(heard.state.alignments || []).some((a) => a.id === id)) closeNotes(); });   // undone or deleted: the list goes with it
  }

  return { command, make, closeNotes };
}

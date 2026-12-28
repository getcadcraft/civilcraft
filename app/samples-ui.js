/* SPDX-License-Identifier: Apache-2.0 */
/**
 * samples-ui.js — the Sample lines panel (0.13 FX.803, suggestion #2466): the sample lines of an alignment (interval, widths, stations added
 * or removed, the cross-section view, sheets, mass haul, remove) in a panel of their own instead of the alignment's Properties. Run the
 * command (Geometry tab > Sections > Sample lines, typed SAMPLELINES), pick the alignment on the plan (a selected alignment is used at once),
 * and the panel opens on it. The panel lists every alignment, referenced ones too: sample lines belong to THIS file, like its corridors.
 *
 *   createSampleLines(ctx) → { command(c) → handled, start(alignmentId?), open(alignmentId?), close(), current() }
 *   ctx = { root, el, project: () => Project, units, say, props(a) → nodes (sections-ui.js props: the same block the Properties had, not a copy),
 *           selection(), armPick(label, cb, extra), tol(), select({kind, id}), fit(bounds), refocus, planEl, relayout }
 * The panel is `[data-sl-panel]` with the alignment list `[data-sl-al]` and the block `[data-sl-body]`.
 */
import { t } from './i18n.js';
import { floatPanel } from './float-panel.js';
import { runOnAlignment } from './alignment-pick.js';

export function createSampleLines(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let dlg = null, fp = null, off = null, heard = null, want = null;
  const alOf = (id) => (P().state.alignments || []).find((a) => a.id === id) || null;

  function render() {
    if (!dlg) return;
    const A = P().state.alignments || [];
    if (!alOf(want)) want = A[0]?.id || null;
    const sel = dlg.querySelector('[data-sl-al]'), body = dlg.querySelector('[data-sl-body]'), keep = body.scrollTop;
    sel.replaceChildren(...A.map((a) => el('option', { value: a.id }, a.name + (a.ref ? ' (' + t('co.badge') + ')' : ''))));
    sel.disabled = A.length < 2;
    if (want) sel.value = want;
    const a = alOf(want);
    if (!a) { body.replaceChildren(el('p', { className: 'cv-note', 'data-sl-empty': '' }, t('sl.empty'))); return; }
    const al = P().alignment(a);
    const nodes = al.ok ? props(a) : [el('p', { className: 'cv-report is-error' }, t('sl.noalign'))];
    const noGround = al.ok && !P().eg().surface;   // a file made only for cross sections still needs the ground they cut
    const cutsNote = a.ref && al.ok ? el('p', { className: 'cv-note', 'data-sl-cuts': '' }, t('sl.cuts', { ground: P().egHasOwn() ? t('sl.cuts.g.own') : P().refGroundId() ? t('sl.cuts.g.ref', { file: P().extraList().find((m) => m.id === P().refGroundId())?.ref?.file || a.ref.file }) : t('sl.cuts.g.none'), design: a.ref.corridor ? t('sl.cuts.d.ref', { file: a.ref.file }) : t('sl.cuts.d.own') })) : null;   // 0.13 FX.803: say what the sections cut
    body.replaceChildren(...[...nodes, cutsNote, noGround ? el('p', { className: 'cv-report', 'data-sl-noground': '' }, t('sl.noground')) : null, el('p', { className: 'cv-note' }, t('sl.lede'))].filter(Boolean));
    body.scrollTop = keep;
  }
  const props = (a) => ctx.props(a).slice(1);   // the first node is the block's own heading: the panel has its title

  function open(aid = null) {
    if (aid && alOf(aid)) want = aid;
    if (dlg) { render(); return; }
    const hid = 'cv-sl-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('sl.close'), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('sl.close'), 'data-sl-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-sl-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('sections'); } }, t('co.help'));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-sl-undo': '', onclick: () => { P().undo(); } }, t('co.undo'));
    const sel = el('select', { className: 'cv-select', 'data-sl-al': '', 'aria-label': t('sl.al.label') });
    sel.addEventListener('change', () => { want = sel.value; ctx.select?.({ kind: 'alignment', id: want }); render(); });
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-sl-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('sl.title')), close),
        el('div', { className: 'cv-dlg-body' }, el('div', { className: 'cv-row' }, el('label', {}, t('sl.al'), ' ', sel)), el('div', { 'data-sl-body': '' })),
        el('div', { className: 'cv-dlg-foot' }, help, undo)));
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } else if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    listen();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-sl-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('co.dock.left'), right: t('co.dock.right'), float: t('co.dock.float') } });
    render();
    window.bootstrap?.Tooltip && dlg.querySelectorAll('[data-bs-toggle="tooltip"]').forEach((x) => { try { window.bootstrap.Tooltip.getOrCreateInstance(x, { container: dlg }); } catch { /* none */ } });
    dlg.querySelector('select, input, button:not([data-sl-close])')?.focus?.();
  }
  function listen() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) listen(); render(); }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus?.(); }

  /** Run, then pick: a selected alignment is used at once; else the prompt asks for one on the plan. */
  function start(aid = null) {
    if (aid) { open(aid); return true; }
    return runOnAlignment(ctx, { prompt: 'sl.pick.a', done: (id) => open(id), noneKey: null });
  }
  const command = (c) => (c === 'sample-lines' ? start() : false);
  return { command, start, open, close: shut, current: () => want, isOpen: () => !!dlg };
}

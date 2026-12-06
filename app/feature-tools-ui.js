/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-tools-ui.js — the Feature lines commands (0.13 FX.802, suggestion #2459): the tools that used to be long sections of a
 * feature line's Properties (trim / extend / break / join, terrains, feature groups, stepped offset, slope to a surface,
 * longitudinal feature, team) as commands that are run first and then pointed at a line, the way other civil design programs do it.
 *
 *   createFeatureTools(ctx) → { command(c) → handled, start(c, ids?), toolsRow(f) → nodes, overlay(c2d, toScreen, C), active(), close(), commands }
 *   ctx = { root, el, project: () => Project, units, say, selection: () => sel | null, armPick(label, cb, extra), pickLine(w) → { kind, id } | null,
 *           fl, tn, fg (the feature, terrain and feature-group UIs whose own blocks and actions are reused, never copied), redraw(), planEl, relayout, refocus }
 *
 * Commands (registry `surface.fl-*`, typed FLTRIM … in the Drafting style): fl-trim, fl-extend, fl-break, fl-join, fl-reverse, fl-terrain, fl-group,
 * fl-offset, fl-slope, fl-long, fl-team. Run one: if a feature line is selected it is used; else the prompt asks for a line on the plan (one line for
 * trim, extend, break, join, reverse, longitudinal and team; several for add to terrain, add to feature group, stepped offset and slope to a surface:
 * click each, Enter finishes, Esc cancels). Trim, extend, break, join and reverse then go on with their own picks (features-edit-ui.js editActions);
 * the others open a small panel `[data-flt-panel="<command>"]` holding the SAME section the Properties page had (the block builders of features-ui.js,
 * terrains-ui.js, feature-groups-ui.js). One run = one undo step.
 */
import { t } from './i18n.js';
import { flatten } from './featureline.js';
import { floatPanel } from './float-panel.js';

/** command → { icon, many (several lines can be picked), tool }; the words are `flt.cmd.<command>` (name), `flt.tip.<command>` (tooltip), `flt.pick.<command>` (prompt for one line), `flt.pickm.<command>` (for several). */
export const TOOLS = {
  'fl-trim': { icon: 'bi-scissors', many: false },
  'fl-extend': { icon: 'bi-arrow-bar-right', many: false },
  'fl-break': { icon: 'bi-slash-lg', many: false },
  'fl-join': { icon: 'bi-link-45deg', many: false },
  'fl-reverse': { icon: 'bi-arrow-left-right', many: false },
  'fl-terrain': { icon: 'bi-layers', many: true, panel: true },
  'fl-group': { icon: 'bi-collection', many: true, panel: true },
  'fl-offset': { icon: 'bi-layers-half', many: true, panel: true },
  'fl-slope': { icon: 'bi-graph-down-arrow', many: true, panel: true },
  'fl-long': { icon: 'bi-bezier2', many: false, panel: true },
  'fl-team': { icon: 'bi-people', many: false, panel: true },
};
export const COMMAND_IDS = Object.keys(TOOLS);

export function createFeatureTools(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const feat = (id) => (P().state.features || []).find((f) => f.id === id) || null;
  let picking = null;          // { c, ids } while the prompt waits for a click
  let dlg = null, fp = null, off = null, cur = null;   // the open panel: { c, ids }
  const shownIds = () => (picking ? picking.ids : cur ? cur.ids : []);

  // ------------------------------------------------------------------ running a command
  function run(c, ids) {
    const T = TOOLS[c], id = ids[0], A = ctx.fl.editActions(id);
    ctx.select?.({ kind: 'feature', id });
    if (!T.panel) { ({ 'fl-trim': A.trim, 'fl-extend': A.extend, 'fl-break': A.brk, 'fl-join': A.join, 'fl-reverse': A.reverse })[c](); return true; }
    openPanel(c, ids);
    return true;
  }
  function start(c, ids = null) {
    const T = TOOLS[c];
    if (!T) return false;
    closePanel();
    if (picking) { picking = null; ctx.endPick?.(); }
    if (!(P().state.features || []).length) { ctx.say(t('flt.none')); return true; }
    let use = ids ? ids.filter((x) => feat(x)) : [];
    if (!use.length) { const s = ctx.selection?.(); if (s?.kind === 'feature' && feat(s.id)) use = [s.id]; }   // a line already selected is used: no second pick
    if (use.length) return run(c, use);
    picking = { c, ids: [] };
    arm();
    return true;
  }
  function arm() {
    const T = TOOLS[picking.c], n = picking.ids.length;
    ctx.armPick(t((T.many ? 'flt.pickm.' : 'flt.pick.') + picking.c) + (n ? t('flt.picked.sofar', { n }) : ''), (pt) => {
      if (!picking) return;
      const hit = ctx.pickLine(pt.raw || pt);
      if (!hit) { arm(); ctx.say(t('flt.pick.miss')); return; }
      if (!T.many) { const c = picking.c; picking = null; ctx.redraw?.(); run(c, [hit.id]); return; }
      const at = picking.ids.indexOf(hit.id);
      if (at >= 0) picking.ids.splice(at, 1); else picking.ids.push(hit.id);   // a second click on a picked line takes it out again
      ctx.redraw?.();
      arm();   // the prompt says how many are picked so far
    }, {
      enter: T.many ? () => {
        if (!picking?.ids.length) { ctx.say(t('flt.pick.need')); return; }
        const { c, ids } = picking; picking = null; ctx.endPick?.(); ctx.redraw?.(); run(c, ids);
      } : null,
      cancel: () => { picking = null; ctx.redraw?.(); },
    });
  }

  // ------------------------------------------------------------------ the panel
  function body(c, ids) {
    const f = feat(ids[0]);
    if (!f) return [el('p', { className: 'cv-note' }, t('flt.gone'))];
    const fs = ids.map(feat).filter(Boolean);
    const names = el('p', { className: 'cv-note', 'data-flt-lines': '' }, t('flt.lines', { names: fs.map((x) => x.name).join(', ') }));
    const done = () => closePanel();
    const nodes = {
      'fl-terrain': () => ctx.tn.featureBlock(fs),
      'fl-group': () => ctx.fg.featureBlock(fs),
      'fl-offset': () => ctx.fl.offsetBlock(f, ids, done),
      'fl-slope': () => ctx.fl.slopeBlock(f, ids, done),
      'fl-long': () => ctx.fl.longBlock(f, ids, done),
      'fl-team': () => ctx.fl.teamBlock(f),
    }[c]();
    return [names, ...nodes];
  }
  function render() {
    if (!dlg || !cur) return;
    const keep = dlg.scrollTop;
    dlg.querySelector('[data-flt-body]').replaceChildren(...body(cur.c, cur.ids));
    dlg.scrollTop = keep;
    ctx.redraw?.();
  }
  function openPanel(c, ids) {
    closePanel();
    cur = { c, ids };
    const hid = 'cv-flt-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('flt.close'), 'data-bs-toggle': 'tooltip', 'data-bs-title': t('flt.close'), 'data-flt-close': '', onclick: () => closePanel() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-flt-undo': '', onclick: () => { P().undo(); } }, t('fg.undo'));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-flt-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('feature-lines'); } }, t('fg.help'));
    // a panel, not a <dialog>: the plan keeps its keys while it is open (as the Terrains and Feature groups panels)
    dlg = el('div', { className: 'cv-dialog cv-gisv cv-tnx cv-flt', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-flt-panel': c, 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('flt.cmd.' + c)), close),
        el('div', { className: 'cv-dlg-body', 'data-flt-body': '' }), el('div', { className: 'cv-dlg-foot' }, help, undo)));
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePanel(); } else if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-flt-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('fg.dock.left'), right: t('fg.dock.right'), float: t('fg.dock.float') } });
    // the lists of terrains and groups follow an edit (a run adds lines; an undo takes them out again); the forms of the other tools keep what was typed
    if (c === 'fl-terrain' || c === 'fl-group') off = P().on?.(() => { if (dlg && !(dlg.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) render(); }) || null;
    render();
    dlg.querySelector('select, input, button:not([data-flt-close])')?.focus?.();
  }
  function closePanel() {
    if (!dlg) return;
    fp?.destroy(); fp = null; off?.(); off = null; dlg.remove(); dlg = null; cur = null;
    ctx.redraw?.(); ctx.refocus?.();
  }

  // ------------------------------------------------------------------ Properties: one compact row
  function membership(f) {
    const tns = (ctx.tn.terrainsOf?.(P().state) || []).filter((x) => x.features.includes(f.id) || x.boundary === f.id || (x.holes || []).includes(f.id)).map((x) => x.name);
    const gs = (P().state.featureGroups || []).filter((g) => (g.members || []).some((m) => m.kind === 'line' && m.id === f.id)).map((g) => g.name);
    const parts = [];
    if (tns.length) parts.push(t('flt.in.terrains', { names: tns.join(', ') }));
    if (gs.length) parts.push(t('flt.in.groups', { names: gs.join(', ') }));
    return parts.length ? el('p', { className: 'cv-note', 'data-flt-member': '' }, parts.join(' ')) : null;
  }
  function toolsRow(f) {
    const btn = (c) => el('button', { type: 'button', className: 'btn-line btn-sm-cc cv-flt-tool', 'data-fl-tool': c, 'data-bs-toggle': 'tooltip', 'data-bs-title': t('flt.tip.' + c), 'aria-label': t('flt.cmd.' + c), onclick: () => start(c, [f.id]) },
      el('i', { className: 'bi ' + TOOLS[c].icon, 'aria-hidden': 'true' }));
    return [el('h3', { className: 'cv-h3' }, t('flt.row.head')),
      el('div', { className: 'cv-actions cv-flt-row', 'data-fl-tools': '', role: 'group', 'aria-label': t('flt.row.head') }, ...COMMAND_IDS.map(btn)),
      el('p', { className: 'cv-note' }, t('flt.row.note')), membership(f)].filter(Boolean);
  }

  // ------------------------------------------------------------------ on the plan
  /** The lines picked so far (while the prompt waits) or being worked on (while the panel is open) are ringed. */
  function overlay(c2d, toScreen, C) {
    const ids = shownIds();
    if (!ids.length) return;
    c2d.save(); c2d.strokeStyle = C.action; c2d.lineWidth = 3.5; c2d.setLineDash([9, 5]); c2d.globalAlpha = 0.9;
    for (const id of ids) {
      const f = feat(id); if (!f) continue;
      c2d.beginPath();
      flatten(f).forEach((p, i) => { const q = toScreen(p.x, p.y); i ? c2d.lineTo(q.x, q.y) : c2d.moveTo(q.x, q.y); });
      if (f.closed) c2d.closePath();
      c2d.stroke();
    }
    c2d.restore();
  }
  const command = (c) => (TOOLS[c] ? start(c) : false);
  return { command, start, toolsRow, overlay, active: () => (picking ? picking.c : cur ? cur.c : null), close: closePanel, commands: COMMAND_IDS, picked: () => [...shownIds()] };
}

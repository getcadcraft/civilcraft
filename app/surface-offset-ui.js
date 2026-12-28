/* SPDX-License-Identifier: Apache-2.0 */
/**
 * surface-offset-ui.js — Offset surface: the panel. The numbers are surface-offset.js.
 *
 *   createSurfaceOffset(ctx) → { command(c) → handled, open(), close() }
 *   ctx = { root, el, project: () => Project, units: () => 'ft' | 'm', say, planEl, relayout, refocus }
 *
 * Command `offset-surface` (typed: OFFSETSURFACE) opens `[data-so-panel]`: a source surface (the existing ground, the proposed ground, each extra surface), a signed
 * height, a name and an optional outline (the same list Volume between surfaces offers). Make stores the copy as an extra surface in one undo step. The source's
 * triangles are fetched the way Volume between surfaces fetches them (p.volSurfaceOf), so surface edits, the boundary and the finished grading are already in them.
 */
import { t } from './i18n.js';
import { readLength, unitOf } from './units.js';
import { floatPanel } from './float-panel.js';
import { offsetTin, clipTin, nameFor, uniqueName, checkLimits } from './surface-offset.js';

export function createSurfaceOffset(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  let dlg = null, fp = null, off = null, heard = null;
  let form = null;

  const choices = () => P().volChoices({ eg: t('sv.eg'), fg: t('sv.fg') }).filter((c) => c.kind !== 'ground' || P().volSurfaceOf(c.key));
  const outlines = () => P().volOutlines();
  const outName = (o) => (o.kind === 'boundary' ? t('sv.out.boundary') : o.name);
  const taken = () => [t('sv.fg'), P().state.surface?.name || t('sv.eg'), ...P().extraList().map((m) => m.name), ...P().volSurfaces().map((m) => m.name)];
  const heightOf = () => { const r = readLength(form.height, ctx.units()); return r.ok && Math.abs(r.value) < 1e6 ? r.value : null; };
  const suggested = () => { const c = choices().find((x) => x.key === form.source), dz = heightOf(); return c && dz !== null ? nameFor(c.name, dz, taken(), { copy: t('xs.offset.copy') }) : ''; };

  /** Why a copy cannot be made → the words, or null after it was made. */
  function make() {
    const p = P(), dz = heightOf(), c = choices().find((x) => x.key === form.source);
    if (!c) return t('xs.offset.err.source');
    if (dz === null) return t('xs.offset.err.height', { u: unitOf(ctx.units()).short });
    const surface = p.volSurfaceOf(c.key);
    if (!surface) return t('xs.offset.err.source');
    const out = form.outline ? outlines().find((o) => o.key === form.outline) : null;
    if (form.outline && !out) return t('xs.offset.err.nooutline');
    // the limits are checked before the copy is built (a cut copy can only be told afterwards, so it is checked again below)
    const early = checkLimits(p.extraList(), out ? 3 : surface.X.length, out ? 1 : surface.tris.length / 3);
    if (early) return t('xs.offset.err.' + early);
    let tin = surface.toFaces();
    if (out) {
      const cut = clipTin(tin, out.poly);
      if (cut.why) return t('xs.offset.err.' + cut.why);
      tin = cut;
      const late = checkLimits(p.extraList(), tin.pts.length, tin.faces.length);
      if (late) return t('xs.offset.err.' + late);
    }
    const copy = offsetTin(tin, dz);
    const typed = form.name.trim();
    const name = typed ? uniqueName(typed, taken()) : nameFor(c.name, dz, taken(), { copy: t('xs.offset.copy') });
    const ids = p.addExtraSurfaces(t('xs.offset.undo', { name }), [{ name, pts: copy.pts, faces: copy.faces, from: 'offset' }]);
    if (!ids.length) return t('xs.offset.err.empty');
    const meta = p.extraList().find((m) => m.id === ids[0]);
    form.name = ''; form.named = false;
    render();
    ctx.say(t('xs.offset.made', { name, points: meta.nPts.toLocaleString('en-US'), tris: meta.nTris.toLocaleString('en-US') }));
    return null;
  }

  // ------------------------------------------------------------------ the panel
  const row = (label, node, id) => el('label', { className: 'cv-curvebar-r cv-sv-row', for: id }, el('span', {}, label), node);
  function select(key, opts) {
    const s = el('select', { className: 'cv-select', id: 'cv-so-' + key, ['data-so-' + key]: '', 'aria-label': t('xs.offset.f.' + key) }, ...opts.map(([v, text]) => el('option', { value: v, selected: v === form[key] }, text)));
    s.addEventListener('change', () => { form[key] = s.value; if (key === 'source') showName(); });
    return s;
  }
  function field(key, value, width) {
    const i = el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', id: 'cv-so-' + key, ['data-so-' + key]: '', 'aria-label': t('xs.offset.f.' + key), style: 'width:' + width, maxLength: 120, value });
    i.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); i.dispatchEvent(new Event('input')); run(); } else if (e.key === 'Escape') { e.preventDefault(); i.blur(); ctx.refocus?.(); }
    });
    return i;
  }
  function showName() { const n = dlg?.querySelector('[data-so-name]'); if (n && !form.named) n.value = suggested(); }
  function problem(text) { const e = dlg?.querySelector('[data-so-why]'); if (e) { e.textContent = text || ''; e.hidden = !text; } }
  const BIG = 30000;   // triangles from which the work can pass two seconds on a modest computer
  let working = false;
  /** Make; on a large surface the shared busy card is painted first (the work holds the page's thread, so it cannot wait for a timer). */
  async function run() {
    if (working) return;
    working = true;
    try {
      let n = 0;
      try { n = (P().volSurfaceOf(form.source)?.tris.length || 0) / 3; } catch { n = 0; }
      const work = () => { const why = make(); problem(why); if (why) ctx.say(why); };
      if (n < BIG) { work(); return; }
      const { busy } = await import('./app-busy.js');
      await busy({ title: t('xs.offset.busy'), delayMs: 0, stop: false }, async (job) => {
        job.count(t('xs.offset.busy.count', { n: Math.round(n).toLocaleString('en-US') }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        work();
      });
    } finally { working = false; }
  }

  function render() {
    if (!dlg) return;
    const ch = choices(), outs = outlines();
    if (!ch.some((c) => c.key === form.source)) form.source = ch[0]?.key || '';
    if (form.outline && !outs.some((o) => o.key === form.outline)) form.outline = '';
    const height = field('height', form.height, '7rem');
    height.addEventListener('input', () => { form.height = height.value; problem(''); showName(); });
    const name = field('name', form.named ? form.name : suggested(), '16rem');
    name.addEventListener('input', () => { if (name.value === suggested()) return; form.name = name.value; form.named = !!name.value.trim(); });
    const makeBtn = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-so-make': '', onclick: run, disabled: !ch.length }, el('i', { className: 'bi bi-layers', 'aria-hidden': 'true' }), ' ', t('xs.offset.make'));
    dlg.querySelector('[data-so-body]').replaceChildren(
      el('p', { className: 'cv-note' }, t('xs.offset.lede')),
      ...(ch.length ? [] : [el('p', { className: 'cv-note', 'data-so-none': '' }, t('xs.offset.err.source'))]),
      row(t('xs.offset.f.source'), select('source', ch.map((c) => [c.key, c.name])), 'cv-so-source'),
      row(t('xs.offset.f.heightu', { u: unitOf(ctx.units()).short }), height, 'cv-so-height'),
      row(t('xs.offset.f.name'), name, 'cv-so-name'),
      row(t('xs.offset.f.outline'), select('outline', [['', t('xs.offset.out.none')], ...outs.map((o) => [o.key, outName(o)])]), 'cv-so-outline'),
      el('p', { className: 'cv-note' }, t('xs.offset.moment')),
      el('p', { className: 'cv-note', 'data-so-why': '', hidden: true, role: 'status' }),
      el('div', { className: 'cv-actions' }, makeBtn));
  }
  function open() {
    if (!form) form = { source: 'eg', height: '-0.30', name: '', named: false, outline: '' };
    if (dlg) { render(); dlg.querySelector('[data-so-height]')?.focus(); return; }
    const hid = 'cv-so-h';
    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('xs.offset.close'), 'data-so-close': '', onclick: () => shut() }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const help = el('a', { className: 'btn-line btn-sm-cc', href: '#', 'data-so-help': '', onclick: (e) => { e.preventDefault(); window.cadcraftHelp?.open('build-surface'); } }, t('xs.offset.help'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': hid, 'data-so-panel': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: hid }, t('xs.offset.title')), x), el('div', { className: 'cv-dlg-body', 'data-so-body': '' }), el('div', { className: 'cv-dlg-foot' }, help)));
    dlg.addEventListener('keydown', (e) => { if (e.target.closest('button, summary, input, select, a')) e.stopPropagation(); });
    hear();
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-so-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('sv.dock.left'), right: t('sv.dock.right'), float: t('sv.dock.float') } });
    render();
    dlg.querySelector('[data-so-height]')?.focus();
  }
  /** The lists (surfaces, outlines) follow the project while the panel is open; a field being typed in is left alone. */
  function hear() {
    off?.();
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) hear(); const ae = dlg?.ownerDocument.activeElement; if (dlg && (!dlg.contains(ae) || !ae.matches('input, select'))) { const why = dlg.querySelector('[data-so-why]'), kept = why && !why.hidden ? why.textContent : ''; render(); problem(kept); } }) || null;
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; heard = null; dlg.remove(); dlg = null; ctx.refocus?.(); }
  function command(c) {
    if (c !== 'offset-surface') return false;
    open();
    return true;
  }
  return { command, open, close: shut };
}

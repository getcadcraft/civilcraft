/* SPDX-License-Identifier: Apache-2.0 */
/**
 * parcel-styles-ui.js: the Parcel styles panel (0.15): the list of styles, each with a preview swatch drawn by the plan's own
 * painter; new, copy, rename, delete (a style in use asks which style its parcels get) and the selected style's settings.
 * It floats beside the plan, follows Undo, and every change is one undo step. The numbers are parcel-styles.js's.
 *
 *   createStylesPanel({ root, el, project, say, refocus, planEl, relayout }) → { open(id?), close() }
 *   styleSwatch(el, style, w, h) → a canvas with the style's preview (w, h in CSS px)
 */

import { t } from './i18n.js';
import { PX_PER_MM } from './view.js';
import { floatPanel } from './float-panel.js';
import { STD, PATTERNS, FILLS, MAX_STYLES, MIN_SPACING, MAX_SPACING, MAX_WEIGHT, stylesOf, addStyle, updateStyle, deleteStyle, parcelsUsing, swatchItems, paintStyled, cleanName } from './parcel-styles.js';
import { readCommas } from './units.js';

export function styleSwatch(el, style, w, h) {
  const dpr = window.devicePixelRatio || 1, cs = getComputedStyle(document.documentElement);
  const cv = el('canvas', { width: Math.round(w * dpr), height: Math.round(h * dpr), 'data-pcs-swatch': style.id, 'aria-hidden': 'true', style: 'width:' + w + 'px;height:' + h + 'px;flex:none;border:1px solid var(--line);border-radius:3px;background:var(--sheet)' });
  const c = cv.getContext('2d');
  c.setTransform(dpr * PX_PER_MM, 0, 0, -dpr * PX_PER_MM, 0, h * dpr);   // millimetres, y up, as the plan
  c.lineCap = 'round'; c.lineJoin = 'round';
  paintStyled(c, swatchItems(style, w / PX_PER_MM, h / PX_PER_MM), { px: 1 / PX_PER_MM, pxPerMm: PX_PER_MM, ink: cs.getPropertyValue('--ink-2').trim() || '#34404e' });
  return cv;
}

export function createStylesPanel(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const styles = () => stylesOf(P().state);
  let panel = null;   // { close(), show(id) }

  function open(want = null) {
    if (panel) { panel.show(want); return; }
    const id = 'cv-pcs';
    let selected = want || STD;
    const cur = () => styles().find((s) => s.id === selected) || styles()[0];
    const change = (label, fn) => P().change(label, fn);
    /** One setting of the selected style; nothing happens when it is already so. */
    const set = (patch) => {
      const s = cur();
      if (Object.entries(patch).every(([k, v]) => s[k] === v)) { render(); return; }
      change(t('pcs.undo.edit'), (st) => updateStyle(st, s.id, patch));
      render();
    };

    const list = el('ul', { className: 'cv-plainlist', 'data-pcs-list': '', style: 'max-height:13rem;overflow:auto;margin:0;padding:2px' });
    const btn = (key, icon, label, onclick) => el('button', { type: 'button', className: 'btn-line btn-sm-cc', ['data-pcs-' + key]: '', onclick }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    const bNew = btn('new', 'bi-plus-lg', t('pcs.new'), () => make(t('pcs.name.new'), {}));
    const bCopy = btn('copy', 'bi-copy', t('pcs.copy'), () => { const s = cur(); make(t('pcs.name.copy', { name: s.name }), s); });
    const bRename = btn('rename', 'bi-pencil', t('pcs.rename'), () => { name.focus(); name.select(); });
    const bDelete = btn('delete', 'bi-trash', t('pcs.delete'), () => remove());
    function make(base, from) {
      const used = new Set(styles().map((s) => s.name));
      let n = base.slice(0, 55), k = 2;
      while (used.has(n)) n = base.slice(0, 55) + ' ' + k++;
      if (styles().length >= MAX_STYLES) { ctx.say(t('pcs.full', { max: MAX_STYLES })); return; }
      const nid = P().nextId('ps');
      change(t('pcs.undo.new'), (st) => addStyle(st, nid, n, from));
      selected = nid; render(); name.focus(); name.select();
    }
    function remove() {
      const s = cur();
      if (s.id === STD) return;
      const used = parcelsUsing(P().state, s.id).length;
      const done = (give) => { change(t('pcs.undo.delete'), (st) => deleteStyle(st, s.id, give)); selected = STD; render(); ctx.say(t('pcs.deleted', { name: s.name })); };
      if (!used) { done(STD); return; }
      const give = el('select', { className: 'cv-select', id: id + '-give', 'data-pcs-give': '' }, ...styles().filter((x) => x.id !== s.id).map((x) => el('option', { value: x.id }, x.name)));
      const ask = el('dialog', { className: 'cv-dialog', 'aria-labelledby': id + '-ask', 'data-pcs-ask': '' },
        el('div', { className: 'cv-dlg' },
          el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-ask' }, t('pcs.ask.title', { name: s.name }))),
          el('div', { className: 'cv-dlg-body' }, el('p', {}, t('pcs.ask.used', { n: used })), el('label', { for: give.id, style: 'display:grid;gap:.2rem' }, el('span', {}, t('pcs.ask.give')), give)),
          el('div', { className: 'cv-dlg-foot' },
            el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-pcs-keep': '', onclick: () => ask.close() }, t('pc.dlg.cancel')),
            el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-pcs-confirm': '', onclick: () => { const g = give.value; ask.close(); done(g); } }, t('pcs.delete')))));
      ask.addEventListener('close', () => ask.remove());
      ask.addEventListener('keydown', (e) => e.stopPropagation());
      ctx.root.append(ask);
      ask.showModal();
      give.focus();
    }

    // the settings of the selected style
    const field = (key, extra = {}) => el('input', { type: 'text', autocomplete: 'off', className: 'cv-input', id: id + '-' + key, ['data-pcs-f-' + key]: '', style: 'width:100%', ...extra });
    const select = (key, options) => el('select', { className: 'cv-select', id: id + '-' + key, ['data-pcs-f-' + key]: '', style: 'width:100%' }, ...options.map(([v, label]) => el('option', { value: v }, label)));
    const color = (key) => el('input', { type: 'color', id: id + '-' + key, ['data-pcs-f-' + key]: '' });
    const check = (key) => el('input', { type: 'checkbox', id: id + '-' + key, ['data-pcs-f-' + key]: '' });
    const name = field('name', { maxLength: 60 });
    const own = check('own'), line = color('color');
    const weight = field('weight', { inputMode: 'decimal', placeholder: t('pcs.weight.default') });
    const layer = field('layer', { maxLength: 26 });
    const fill = select('fill', FILLS.map((f) => [f, t('pcs.fill.' + f)]));
    const fillColor = color('fillColor');
    const strength = field('strength', { inputMode: 'decimal' });
    const pattern = select('pattern', PATTERNS.map((p) => [p, t('pcs.pat.' + p)]));
    const angle = field('angle', { inputMode: 'decimal' }), spacing = field('spacing', { inputMode: 'decimal' });
    const labels = check('labels');
    const lab = (text, input) => el('label', { for: input.id, style: 'display:grid;gap:.2rem;margin:0;align-content:start' }, el('span', {}, text), input);
    const tick = (input, text) => el('label', { for: input.id, style: 'display:flex;gap:.4rem;align-items:center;margin:0' }, input, el('span', {}, text));
    const pair = (a, b) => el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:.5rem' }, a, b);
    const boxColor = lab(t('pcs.fillcolor'), fillColor), boxStrength = lab(t('pcs.strength'), strength);
    const boxHatch = el('div', { style: 'display:grid;gap:.5rem', 'data-pcs-hatch': '' }, lab(t('pcs.pattern'), pattern), pair(lab(t('pcs.angle'), angle), lab(t('pcs.spacing'), spacing)));
    const tintNote = el('p', { className: 'cv-note', 'data-pcs-tint-note': '' }, t('pcs.tint.note'));
    const layerNote = el('p', { className: 'cv-note', 'data-pcs-layer-note': '' });
    const preview = el('div', { 'data-pcs-preview': '' });
    /** A number typed in a box, within lo..hi; a box that does not read as one keeps the style as it is and says so. */
    const number = (input, key, lo, hi, empty = null) => input.addEventListener('change', () => {
      const v = readCommas(input.value.trim());
      const n = v === '' && empty !== null ? empty : v === '' ? NaN : Number(v);
      if (!Number.isFinite(n) || (n !== empty && (n < lo || n > hi))) { input.setAttribute('aria-invalid', 'true'); ctx.say(t('pcs.bad.number', { lo, hi })); return; }
      set({ [key]: n });
    });
    name.addEventListener('change', () => { const v = cleanName(name.value); if (v) set({ name: v }); else render(); });
    layer.addEventListener('change', () => set({ layer: layer.value.trim().toUpperCase().replace(/[^A-Z0-9$_-]+/g, '-').slice(0, 26) || 'V-PROP' }));
    own.addEventListener('change', () => set({ color: own.checked ? '' : line.value }));
    line.addEventListener('change', () => set({ color: line.value }));
    number(weight, 'weight', 0.05, MAX_WEIGHT, 0);
    fill.addEventListener('change', () => set({ fill: fill.value }));
    fillColor.addEventListener('change', () => set({ fillColor: fillColor.value }));
    number(strength, 'strength', 5, 100);
    pattern.addEventListener('change', () => set({ pattern: pattern.value }));
    number(angle, 'angle', -360, 360);
    number(spacing, 'spacing', MIN_SPACING, MAX_SPACING);
    labels.addEventListener('change', () => set({ labels: labels.checked }));

    function render() {
      const all = styles();
      if (!all.some((s) => s.id === selected)) selected = STD;
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset.pcsItem : null;
      list.replaceChildren(...all.map((s) => el('li', {}, el('button', { type: 'button', className: 'cv-linkbtn', 'data-pcs-item': s.id, 'aria-pressed': String(s.id === selected), style: 'display:flex;gap:.5rem;align-items:center;width:100%;text-align:left;padding:2px;' + (s.id === selected ? 'outline:2px solid var(--action);outline-offset:-2px' : ''), onclick: () => { selected = s.id; render(); } },
        styleSwatch(el, s, 56, 32), el('span', {}, s.name), el('span', { className: 'cv-note', style: 'margin:0 0 0 auto' }, String(parcelsUsing(P().state, s.id).length || ''))))));
      if (focused) list.querySelector('[data-pcs-item="' + focused + '"]')?.focus();
      const s = cur();
      for (const i of [name, weight, strength, angle, spacing, layer]) i.removeAttribute('aria-invalid');
      name.value = s.name;
      own.checked = !s.color; line.value = s.color || '#34404e'; line.disabled = !s.color;
      weight.value = s.weight ? String(s.weight) : '';
      layer.value = s.layer;
      fill.value = s.fill; fillColor.value = s.fillColor; strength.value = String(s.strength);
      pattern.value = s.pattern; angle.value = String(s.angle); spacing.value = String(s.spacing);
      labels.checked = s.labels;
      boxColor.hidden = s.fill === 'none'; boxStrength.hidden = s.fill !== 'solid'; boxHatch.hidden = s.fill !== 'hatch'; tintNote.hidden = s.fill !== 'solid';
      boxHatch.style.display = s.fill === 'hatch' ? 'grid' : 'none'; boxColor.style.display = s.fill === 'none' ? 'none' : 'grid'; boxStrength.style.display = s.fill === 'solid' ? 'grid' : 'none';
      layerNote.textContent = t(s.fill === 'hatch' ? 'pcs.layer.note.hatch' : 'pcs.layer.note', { layer: s.layer, hatch: s.layer + '-PATT', text: s.layer === 'V-PROP' ? 'V-PROP-TEXT' : s.layer });
      preview.replaceChildren(styleSwatch(el, s, 260, 90));
      bDelete.disabled = s.id === STD;
      bDelete.title = s.id === STD ? t('pcs.std.keep') : '';
    }

    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('pc.dlg.close'), 'data-pcs-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id + '-h', 'data-pcs-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(22rem,calc(100vw - 2rem));inset:6rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('pcs.title')), x),
        el('div', { className: 'cv-dlg-body', style: 'display:grid;gap:.5rem;max-height:calc(100vh - 12rem);overflow:auto' },
          list,
          el('div', { className: 'cv-actions' }, bNew, bCopy, bRename, bDelete),
          preview,
          lab(t('pcs.name'), name),
          el('div', { style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap' }, el('label', { for: line.id, style: 'margin:0' }, t('pcs.color')), line, tick(own, t('pcs.color.layer'))),
          pair(lab(t('pcs.weight'), weight), lab(t('pcs.layer'), layer)),
          layerNote,
          lab(t('pcs.fill'), fill),
          pair(boxColor, boxStrength),
          boxHatch,
          tintNote,
          tick(labels, t('pcs.labels')))));
    let heard = null, off = null, fp = null;
    const listen = () => { off?.(); heard = P(); off = heard.on?.(() => { if (heard !== P()) listen(); render(); }) || null; };
    function close() {
      if (!panel) return;
      fp?.destroy(); off?.(); dlg.remove(); panel = null;
      ctx.refocus();
    }
    x.onclick = () => close();
    dlg.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.target.matches('input[type="text"]')) return;   // Undo and Redo still reach the plan
      e.stopPropagation();   // the plan's own keys stay out of the boxes
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Enter' && e.target.matches('input[type="text"]')) { e.preventDefault(); e.target.dispatchEvent(new Event('change')); }
    });
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-pcs-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('cp.dock.left'), right: t('cp.dock.right'), float: t('cp.dock.float') } });
    panel = { close, show: (w) => { if (w) selected = w; if (heard !== P()) listen(); render(); list.querySelector('[data-pcs-item="' + selected + '"]')?.focus(); } };
    listen();
    render();
    list.querySelector('[data-pcs-item="' + selected + '"]')?.focus();
  }

  return { open, close: () => panel?.close() };
}

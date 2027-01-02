/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-styles-ui.js — element styles (element-styles.js): the two controls every panel uses (the "Element style" dropdown
 * and the "Existing element" box) and the Element styles panel: styles by category and type, edited per view, Design and
 * Existing; add, copy, delete, back to the ready standard; the whole standard out and in as CSV; "my standard" kept in this
 * browser for other drawings.
 *
 *   styleSelect(el, styles, types, value, onpick, attrs) → <select>   ('' = Default)
 *   styleField(el, label, select) → <label>
 *   existingBox(el, checked, onpick, attrs) → <label>
 *   createElementStyles({ root, el, project, say, refocus, planEl, relayout, download }) → { open({ type, name }?), close(), command(c) }
 */

import { t } from './i18n.js';
import { floatPanel } from './float-panel.js';
import * as ES from './element-styles.js';
import { readCommas } from './units.js';

export const MY_KEY = 'civilcraft.elementstandard';

/** The style types each item of the surface display takes. */
export const PART_TYPES = {
  surface: ['Surface profile and section display', 'Surface triangles'], contours: ['Surface contour major', 'Surface contour minor'], labels: ['Surface contour major'], triangles: ['Surface triangles'],
  points: ['Surface points'], pointLabels: ['Point name'], breaklines: ['Surface breaklines'], edge: ['Surface boundary'], slopes: ['Surface slope arrows'],
};
/** The types a parcel (or right of way, or traverse) may take. */
export const OWNERSHIP = ['Ownership parcel', 'Ownership property', 'Ownership right-of-way', 'Ownership sections', 'Ownership easement'];
/** The surface display settings a saved preference holds (the display object's own keys, nothing else). */
export function surfaceSettings(d) {
  const KEYS = ['surface', 'interval', 'major', 'contourSmooth', 'bandCount', 'contours', 'labels', 'triangles', 'bands', 'aspect', 'aspectFlat', 'cutfill', 'slopes', 'points', 'pointLabels', 'breaklines', 'gradeOverlay', 'outline', 'pipes', 'construction', 'textLabels', 'dimensions', 'es'];
  return Object.fromEntries(KEYS.filter((k) => d?.[k] !== undefined).map((k) => [k, structuredClone(d[k])]));
}
/** What a saved terrain preference holds. */
export const TERRAIN_KEYS = ['contours', 'labels', 'triangles', 'edge', 'points', 'breaklines', 'slopes', 'interval', 'major', 'es', 'existing'];
export const terrainPrefs = (tn) => Object.fromEntries(TERRAIN_KEYS.filter((k) => tn?.[k] !== undefined).map((k) => [k, structuredClone(tn[k])]));
/** Fill an existing <select> with the styles of the types ('' = Default); redrawn only when the list or the value changes. */
export function fillStyleSelect(el, sel, styles, types, value) {
  const cur = value === 'Default' ? '' : ES.nameNow(types[0], value || '');   // i18n-ignore: stored name
  const names = ES.namesOf(styles, ...types).filter((n) => n !== 'Default');   // i18n-ignore: stored name
  if (cur && !names.includes(cur)) names.push(cur);
  const sig = JSON.stringify([names, cur]);
  if (sel.dataset.sig === sig) return;
  sel.dataset.sig = sig;
  sel.replaceChildren(el('option', { value: '' }, t('es.default')), ...names.map((n) => el('option', { value: n }, n)));
  sel.value = cur;
}

export function styleSelect(el, styles, types, value, onpick, attrs = {}) {
  const names = ES.namesOf(styles, ...types).filter((n) => n !== 'Default');   // i18n-ignore: a style's stored name
  const cur = value === 'Default' ? '' : ES.nameNow(types[0], value || '');
  if (cur && !names.includes(cur)) names.push(cur);
  const sel = el('select', { className: 'cv-select', ...attrs }, el('option', { value: '' }, t('es.default')), ...names.map((n) => el('option', { value: n }, n)));
  sel.value = cur;
  sel.addEventListener('change', () => onpick(sel.value));
  return sel;
}
export const styleField = (el, label, sel) => el('label', { className: 'cv-es-field', style: 'display:grid;gap:.15rem;margin:0 0 .35rem' }, el('span', {}, label), sel);
export function existingBox(el, checked, onpick, attrs = {}) {
  const c = el('input', { type: 'checkbox', ...attrs });
  c.checked = !!checked;
  c.addEventListener('change', () => onpick(c.checked));
  return el('label', { className: 'cv-check' }, c, ' ', t('es.existing'));
}
/** Set es / existing on a drawing's object, leaving neither key behind when unset. */
export function putStyle(o, key, value) { if (value) o[key] = value; else delete o[key]; }

const NUMBERS = { weight: [0, ES.MAX_WEIGHT], pointScale: [0.1, 20], transparency: [0, 100], textHeight: [0, ES.MAX_TEXT] };
const MORE = ES.COLUMNS.filter((c) => !['layer', 'color', 'line type', 'line weight', 'point node symbol', 'point scale', 'fill on', 'fill color', 'fill transparency', 'text font', 'text font height'].includes(c));

/**
 * The element style controls of one object, as a panel shows them: "Existing element", then one dropdown per part.
 *   o      the object as shown            rows  [{ key: 'es', label, types: ['Pad top'] }]
 *   change (label, fn(obj))               one undo step on the stored object
 *   attr   the data- prefix for tests     withExisting false = no box
 */
export function styleControls(el, state, o, rows, change, attr, withExisting = true) {
  const styles = ES.stylesOf(state), out = [];
  if (withExisting) out.push(existingBox(el, o.existing, (on) => change(t('es.undo.existing'), (x) => putStyle(x, 'existing', on)), { ['data-' + attr + '-existing']: '' }));
  for (const r of rows) out.push(styleField(el, r.label, styleSelect(el, styles, r.types, o[r.key], (v) => change(t('es.undo.assign'), (x) => putStyle(x, r.key, v)), { ['data-' + attr + '-' + r.key.toLowerCase()]: '' })));
  return el('div', { className: 'cv-es-block', ['data-' + attr + '-styles']: '' }, ...out);
}

export function createElementStyles(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const styles = () => ES.stylesOf(P().state);
  let panel = null;

  function open(want = {}) {
    if (panel) { panel.show(want); return; }
    const id = 'cv-es';
    let cat = 'all', type = want.type || 'Linear feature', name = want.name || 'Default', side = 'design', view = 'plan';   // i18n-ignore: stored names
    if (want.type) cat = ES.categoryOf(want.type);
    const change = (label, fn) => P().change(label, fn);
    const rec = () => ES.findStyle(styles(), type, name);

    const select = (key, options) => el('select', { className: 'cv-select', id: id + '-' + key, ['data-es-' + key]: '', style: 'width:100%' }, ...options.map(([v, l]) => el('option', { value: v }, l)));
    const input = (key, extra = {}) => el('input', { type: 'text', className: 'cv-input', id: id + '-' + key, ['data-es-f-' + key]: '', style: 'width:100%', autocomplete: 'off', ...extra });
    const btn = (key, icon, label, onclick, cls = 'btn-line') => el('button', { type: 'button', className: cls + ' btn-sm-cc', ['data-es-' + key]: '', onclick }, el('i', { className: 'bi ' + icon, 'aria-hidden': 'true' }), ' ', label);
    const lab = (text, node) => el('label', { for: node.id, style: 'display:grid;gap:.15rem;margin:0;align-content:start' }, el('span', {}, text), node);
    const two = (a, b) => el('div', { style: 'display:grid;grid-template-columns:1fr 1fr;gap:.5rem' }, a, b);

    const selCat = select('cat', [['all', t('es.cat.all')], ...ES.CATEGORIES.map((c) => [c, t('es.cat.' + c)])]);
    const selType = select('type', []), selName = select('name', []);
    selName.size = 6;
    selCat.addEventListener('change', () => { cat = selCat.value; render(); });
    selType.addEventListener('change', () => { type = selType.value; name = ES.namesOf(styles(), type)[0] || 'Default'; render(); });
    selName.addEventListener('change', () => { name = selName.value; render(); });

    const toggle = (key, list, get, set) => {
      const box = el('div', { className: 'cv-actions', role: 'group', style: 'gap:.25rem' });
      const buttons = list.map(([v, l]) => el('button', { type: 'button', className: 'btn-line btn-xs-cc', ['data-es-' + key]: v, onclick: () => { set(v); render(); } }, l));
      box.append(...buttons);
      box.sync = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(list[i][0] === get())));
      return box;
    };
    const sides = toggle('side', [['design', t('es.side.design')], ['existing', t('es.side.existing')]], () => side, (v) => { side = v; });
    const views = toggle('view', ES.VIEWS.map((v) => [v, t('es.view.' + v)]), () => view, (v) => { view = v; });

    /** One key of the shown view; '' or null takes it out. */
    function set(key, value, more = false) {
      const r = structuredClone(rec());
      if (!r) return;
      const v = r[side][view], at = more ? (v.more ||= {}) : v;
      if (value === '' || value === null || value === false || value === undefined) delete at[key]; else at[key] = value;
      change(t('es.undo.edit'), (st) => ES.setStyle(st, r));
      render();
    }
    const fClass = input('class', { maxLength: ES.MAX_NAME });
    fClass.addEventListener('change', () => {
      const r = structuredClone(rec());
      if (!r) return;
      r.cls = fClass.value;
      change(t('es.undo.edit'), (st) => ES.setStyle(st, r));
      render();
    });
    const fIfc = select('ifc', [['', t('es.ifc.none')], ...ES.IFC_CLASSES.map((c) => [c, c])]);   // i18n-ignore: IFC entity names
    fIfc.addEventListener('change', () => {
      const r = structuredClone(rec());
      if (!r) return;
      r.ifc = fIfc.value;
      change(t('es.undo.edit'), (st) => ES.setStyle(st, r));
      render();
    });
    const fLayer = input('layer', { maxLength: 31 });
    fLayer.addEventListener('change', () => set('layer', ES.layerName(fLayer.value)));
    const colorPair = (key) => {
      const own = el('input', { type: 'checkbox', id: id + '-own-' + key, ['data-es-own-' + key]: '' });
      const pick = el('input', { type: 'color', id: id + '-' + key, ['data-es-f-' + key]: '' });
      own.addEventListener('change', () => set(key, own.checked ? pick.value : ''));
      pick.addEventListener('change', () => set(key, pick.value));
      return { own, pick, row: (label) => el('div', { style: 'display:flex;gap:.5rem;align-items:center;flex-wrap:wrap' }, el('label', { style: 'display:flex;gap:.3rem;align-items:center;margin:0' }, own, el('span', {}, label)), pick) };
    };
    const color = colorPair('color'), fillColor = colorPair('fillColor');
    const fLine = select('linetype', [['', t('es.asdrawn')], ...Object.keys(ES.LINETYPES).map((k) => [k, t('es.line.' + k)])]);
    fLine.addEventListener('change', () => set('linetype', fLine.value));
    const fSym = select('pointSymbol', [['', t('es.asdrawn')], ...ES.SYMBOLS.map((k) => [k, t('es.sym.' + k)])]);
    fSym.addEventListener('change', () => set('pointSymbol', fSym.value));
    const number = (key) => {
      const i = input(key, { inputMode: 'decimal', placeholder: t('es.asdrawn') });
      i.addEventListener('change', () => {
        const text = readCommas(i.value.trim()), [lo, hi] = NUMBERS[key], n = Number(text);
        if (text && (!Number.isFinite(n) || n < lo || n > hi)) { i.setAttribute('aria-invalid', 'true'); ctx.say(t('es.bad.number', { lo, hi })); return; }
        set(key, text ? n : '');
      });
      return i;
    };
    const fWeight = number('weight'), fScale = number('pointScale'), fTrans = number('transparency'), fHeight = number('textHeight');
    const fFill = el('input', { type: 'checkbox', id: id + '-fill', 'data-es-f-fill': '' });
    fFill.addEventListener('change', () => set('fill', fFill.checked));
    const fFont = input('textFont', { maxLength: 40 });
    fFont.addEventListener('change', () => set('textFont', fFont.value.trim()));
    const moreInputs = MORE.map((col, i) => { const f = input('more' + i, { maxLength: 80, 'data-es-col': col }); f.addEventListener('change', () => set(col, f.value.trim(), true)); return [col, f]; });
    const details = el('details', { 'data-es-more': '' }, el('summary', {}, t('es.more')), el('p', { className: 'cv-note' }, t('es.more.note')),
      el('div', { style: 'display:grid;gap:.35rem' }, ...moreInputs.map(([col, f]) => lab(col, f))));   // the standard's own column headings

    const newName = input('newname', { maxLength: ES.MAX_NAME, placeholder: t('es.newname') });
    function make(from) {
      const taken = new Set(ES.namesOf(styles(), type).map((n) => n.toLowerCase()));
      const base = ES.cleanName(newName.value) || (from ? t('es.copyof', { name: from.name }) : t('es.newstyle'));
      let n = base, k = 2;
      while (taken.has(n.toLowerCase())) n = base + ' ' + k++;
      change(t('es.undo.add'), (st) => ES.setStyle(st, { type, name: n, design: from?.design || {}, existing: from?.existing || {} }));
      name = n; newName.value = ''; render();
    }
    const bAdd = btn('add', 'bi-plus-lg', t('es.add'), () => make(null));
    const bCopy = btn('copy', 'bi-copy', t('es.copy'), () => make(rec()));
    const bDelete = btn('delete', 'bi-trash', t('es.delete'), () => {
      const gone = name;
      change(t('es.undo.delete'), (st) => ES.deleteStyle(st, type, gone));
      name = 'Default'; render(); ctx.say(t('es.deleted', { name: gone }));
    }, 'btn-line btn-danger');
    const bReset = btn('reset', 'bi-arrow-counterclockwise', t('es.reset'), () => { change(t('es.undo.reset'), (st) => ES.resetStyle(st, type, name)); render(); });
    const bResetAll = btn('reset-all', 'bi-arrow-repeat', t('es.reset.all'), () => {
      change(t('es.undo.reset'), (st) => ES.resetAll(st));
      render(); ctx.say(t('es.reset.done'));
    });
    const bExport = btn('export', 'bi-download', t('es.export'), () => {
      ctx.download('element-styles.csv', new Blob(['\uFEFF' + ES.toCsv(styles())], { type: 'text/csv;charset=utf-8' }));
      ctx.say(t('es.exported', { count: styles().length }));
    });
    const file = el('input', { type: 'file', accept: '.csv,text/csv', hidden: true, 'data-es-file': '' });
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      if (f.size > 8e6) { report.textContent = t('es.import.big'); return; }
      const got = ES.fromCsv(await f.text());
      if (!got.ok) { report.textContent = t('es.import.' + got.why); ctx.say(report.textContent); return; }
      let n = null;
      change(t('es.undo.import'), (st) => { n = ES.importRows(st, got.rows); });
      report.textContent = t('es.imported', { added: n.added, changed: n.changed, same: n.same }) + (got.notes.length ? ' ' + t('es.imported.carried', { count: got.notes.length, first: got.notes.slice(0, 3).map((x) => x.row + ': ' + x.value).join('; ') }) : '');
      ctx.say(report.textContent);
      render();
    });
    const bImport = btn('import', 'bi-upload', t('es.import'), () => file.click());
    const read = () => { try { return ES.cleanElementStyles(JSON.parse(localStorage.getItem(MY_KEY) || 'null')); } catch { return []; } };
    const bSaveMine = btn('mine-save', 'bi-bookmark-plus', t('es.mine.save'), () => {
      try { localStorage.setItem(MY_KEY, JSON.stringify(P().state.elementStyles || [])); report.textContent = t('es.mine.saved'); } catch { report.textContent = t('es.mine.blocked'); }
      ctx.say(report.textContent); render();
    });
    const bUseMine = btn('mine-use', 'bi-bookmark-check', t('es.mine.use'), () => {
      const mine = read();
      change(t('es.undo.mine'), (st) => { if (mine.length) st.elementStyles = mine; else delete st.elementStyles; });
      report.textContent = t('es.mine.used'); ctx.say(report.textContent); render();
    });
    const report = el('p', { className: 'cv-note', 'data-es-report': '', 'aria-live': 'polite' });
    const note = el('p', { className: 'cv-note', 'data-es-note': '' });

    function render() {
      const all = styles();
      const types = [...new Set(all.map((r) => r.type))].filter((ty) => cat === 'all' || ES.categoryOf(ty) === cat);
      if (!types.includes(type)) type = types[0] || 'Linear feature';
      const names = ES.namesOf(all, type);
      if (!names.includes(name)) name = names[0] || 'Default';
      selCat.value = cat;
      selType.replaceChildren(...types.map((ty) => el('option', { value: ty }, ty))); selType.value = type;
      selName.replaceChildren(...names.map((n) => el('option', { value: n }, ES.isChanged(P().state, type, n) ? n + ' *' : n))); selName.value = name;
      sides.sync(); views.sync();
      const v = rec()?.[side][view] || {};
      for (const i of [fWeight, fScale, fTrans, fHeight]) i.removeAttribute('aria-invalid');
      fClass.value = ES.classOf(rec());
      fIfc.value = ES.ifcOf(rec());
      fLayer.value = v.layer || ''; fLine.value = v.linetype || ''; fSym.value = v.pointSymbol || ''; fFont.value = v.textFont || '';
      fWeight.value = v.weight ?? ''; fScale.value = v.pointScale ?? ''; fTrans.value = v.transparency ?? ''; fHeight.value = v.textHeight ?? '';
      fFill.checked = !!v.fill;
      for (const [c, key] of [[color, 'color'], [fillColor, 'fillColor']]) { c.own.checked = !!v[key]; c.pick.value = v[key] || '#808080'; c.pick.disabled = !v[key]; }
      for (const [col, f] of moreInputs) f.value = v.more?.[col] || '';
      bDelete.disabled = name === 'Default';
      bReset.disabled = !ES.isChanged(P().state, type, name);
      bResetAll.disabled = !P().state.elementStyles?.length;
      let mine = null;
      try { mine = localStorage.getItem(MY_KEY); } catch { /* storage blocked */ }
      bUseMine.disabled = mine === null;
      note.textContent = t('es.note.' + view);
    }

    const x = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('es.close'), 'data-es-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id + '-h', 'data-es-panel': '', 'data-popfit': 'off', open: '', style: 'width:min(26rem,calc(100vw - 2rem));inset:5rem auto auto 19rem' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id: id + '-h' }, t('es.title')), x),
        el('div', { className: 'cv-dlg-body', style: 'display:grid;gap:.5rem;max-height:calc(100vh - 11rem);overflow:auto' },
          two(lab(t('es.category'), selCat), lab(t('es.type'), selType)),
          lab(t('es.style'), selName),
          newName,
          el('div', { className: 'cv-actions' }, bAdd, bCopy, bDelete, bReset),
          two(lab(t('es.ifc'), fIfc), lab(t('es.class'), fClass)),
          sides, views, note,
          two(lab(t('es.layer'), fLayer), lab(t('es.linetype'), fLine)),
          color.row(t('es.color')),
          two(lab(t('es.weight'), fWeight), lab(t('es.symbol'), fSym)),
          two(lab(t('es.scale'), fScale), lab(t('es.transparency'), fTrans)),
          el('div', { style: 'display:flex;gap:.8rem;align-items:center;flex-wrap:wrap' }, el('label', { style: 'display:flex;gap:.3rem;align-items:center;margin:0' }, fFill, el('span', {}, t('es.fill'))), fillColor.row(t('es.fillcolor'))),
          two(lab(t('es.font'), fFont), lab(t('es.textheight'), fHeight)),
          details,
          el('h3', { className: 'cv-h', style: 'font-size:.95rem;margin:.4rem 0 0' }, t('es.standard')),
          el('div', { className: 'cv-actions' }, bExport, bImport, bSaveMine, bUseMine, bResetAll),
          file, report)));
    let heard = null, off = null, fp = null;
    const listen = () => { off?.(); heard = P(); off = heard.on?.(() => { if (heard !== P()) listen(); render(); }) || null; };
    function close() {
      if (!panel) return;
      fp?.destroy(); off?.(); dlg.remove(); panel = null;
      ctx.refocus?.();
    }
    x.onclick = () => close();
    dlg.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.target.matches('input[type="text"]')) return;   // Undo and Redo still reach the plan
      e.stopPropagation();   // the plan's own keys stay out of the boxes
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Enter' && e.target.matches('input[type="text"]')) { e.preventDefault(); e.target.dispatchEvent(new Event('change')); }
    });
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-es-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('cp.dock.left'), right: t('cp.dock.right'), float: t('cp.dock.float') } });
    panel = { close, show: (w) => { if (w.type) { type = w.type; cat = ES.categoryOf(w.type); name = w.name || 'Default'; } if (heard !== P()) listen(); render(); selName.focus(); } };
    listen();
    render();
    selName.focus();
  }

  const command = (c) => (c === 'element-styles' ? (open(), true) : false);
  return { open, close: () => panel?.close(), command };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terrain-filters-ui.js — the Terrain filters panel (0.12 CV.6): list, new, edit and delete saved filters; add the lines that match to a
 * terrain; update a terrain from the filters that fed it; export and import filters as a small JSON file; a per-user library in this
 * browser (localStorage) that carries them from project to project. The matching itself is terrain-filters.js; every change here is
 * one undo step through project.change.
 *
 *   createFilters(ctx) → { open(tnId?), close(), update(tn) → text, addTo(tnId, filterIds) → text, active() }
 *   ctx = { root, el, project: () => Project, units, say, selection, armPick(label, cb), download(name, blob), refocus, planEl, relayout, changed() }
 *
 * `[data-tf-dialog]` (a non-modal panel, so the plan stays usable for picking a box): the target `[data-tf-target]`, each saved filter a row
 * `[data-tf-row="<id>"]` with `[data-tf-use="<id>"]`, `[data-tf-count="<id>"]`, `[data-tf-edit="<id>"]`, `[data-tf-delete="<id>"]`;
 * `[data-tf-new]`, `[data-tf-add]`, `[data-tf-update]`, `[data-tf-export]`, `[data-tf-import-input]`, `[data-tf-lib-save]`, `[data-tf-lib-load]`;
 * the editor `[data-tf-editor]`: `[data-tf-name]`, `[data-tf-tag]`, `[data-tf-tag-exact]`, `[data-tf-text]`, `[data-tf-text-exact]`, `[data-tf-zmin]`,
 * `[data-tf-zmax]`, `[data-tf-area]` (none|box|line), `[data-tf-box="x0|y0|x1|y1"]`, `[data-tf-box-pick]`, `[data-tf-area-line]`, `[data-tf-save]`, `[data-tf-cancel]`.
 */

import { t } from './i18n.js';
import { fixed, readCommas } from './units.js';
import { floatPanel } from './float-panel.js';
import { cleanFilter, cleanMatch, hasConditions, matchingIds, matchingObjects, newMembers, describeMatch, addByFilters, updateTerrain, exportFilters, importFilters, MAX_FILTERS } from './terrain-filters.js';

const LIB = 'cc-civil-tn-filters';
const libGet = () => { try { const a = JSON.parse(localStorage.getItem(LIB) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const libSet = (a) => { try { localStorage.setItem(LIB, JSON.stringify(a)); return true; } catch { return false; } };

export function createFilters(ctx) {
  const { el } = ctx;
  const P = () => ctx.project();
  const filters = () => P().state.terrainFilters || [];
  const feats = () => P().state.features || [];
  const terrains = () => P().state.terrains || [];
  const objs = () => (P().designObjects ? P().designObjects() : []);   // 0.13 FX.778: the design objects a filter can pick
  let dlg = null, fp = null, off = null, target = null, draft = null, flash = null, heard = null;
  const used = new Set();   // filters ticked for "Add"

  const say = (w, ok = true) => { flash = { w, ok }; ctx.say(w); render(); };
  const tnName = (id) => terrains().find((x) => x.id === id)?.name || '';
  const fmt = (v) => fixed(v, 2).replace(/,/g, '');

  /** What a set of filters would do to a terrain right now (read only). */
  function preview(tn, ids) {
    const f = feats(), all = new Map(filters().map((x) => [x.id, x]));
    const got = new Set(), fresh = new Set();
    for (const id of ids) { const x = all.get(id); if (!x) continue; const m = matchingIds(x.match, f); m.forEach((l) => got.add(l)); newMembers(tn, m).forEach((l) => fresh.add(l)); }
    const haveO = new Set((tn.objects || []).map((o) => o.kind + ':' + o.id));
    for (const id of ids) { const x = all.get(id); if (!x) continue; for (const o of matchingObjects(x.match, objs())) { got.add(o.kind + ':' + o.id); if (!haveO.has(o.kind + ':' + o.id)) fresh.add(o.kind + ':' + o.id); } }
    return { matched: got.size, added: fresh.size };
  }

  function addTo(tnId, ids) {
    const tn = terrains().find((x) => x.id === tnId);
    if (!tn) return t('tf.need.terrain');
    ids = ids.filter((id) => filters().some((x) => x.id === id));
    if (!ids.length) return t('tf.need.filter');
    const pv = preview(tn, ids), remembered = ids.every((id) => (tn.filters || []).includes(id));
    if (!pv.added && remembered) return pv.matched ? t('tf.add.nothing', { terrain: tn.name, n: pv.matched }) : t('tf.add.none', { terrain: tn.name });
    let r = null;
    P().change(t('tf.undo.add'), (s) => { r = addByFilters(s, tnId, ids, objs()); });
    ctx.changed?.();
    return pv.matched ? t('tf.add.done', { n: r.added.length, terrain: tn.name, m: r.matched }) : t('tf.add.none', { terrain: tn.name });
  }
  /** Update: the lines made since that match the filters that fed this terrain. */
  function update(tn) {
    const ids = (tn.filters || []).filter((id) => filters().some((x) => x.id === id));
    if (!ids.length) return t('tf.update.nofilters', { terrain: tn.name });
    const pv = preview(tn, ids);
    if (!pv.added) return t('tf.update.nothing', { terrain: tn.name, n: pv.matched });
    let r = null;
    P().change(t('tf.undo.update'), (s) => { r = updateTerrain(s, tn.id, objs()); });
    ctx.changed?.();
    return t('tf.update.done', { n: r.added.length, terrain: tn.name });
  }

  // ------------------------------------------------------------------ saved filters
  const nameFor = (base) => { let n = base, k = 2; const have = new Set(filters().map((x) => x.name.toLowerCase())); while (have.has(n.toLowerCase())) n = base + ' ' + k++; return n; };
  function save() {
    const d = draft, m = cleanMatch(d.match);
    if (!hasConditions(m)) { say(t('tf.err.none'), false); return; }
    const name = d.name.trim().slice(0, 120) || nameFor(t('tf.name.default'));
    if (filters().some((x) => x.id !== d.id && x.name.toLowerCase() === name.toLowerCase())) { say(t('tf.err.dupe', { name }), false); return; }
    const id = d.id || P().nextId('tf');
    P().change(t(d.id ? 'tf.undo.edit' : 'tf.undo.new'), (s) => {
      const list = (s.terrainFilters ||= []), i = list.findIndex((x) => x.id === id);
      if (i >= 0) list[i] = { id, name, match: m }; else list.push({ id, name, match: m });
    });
    draft = null; used.add(id);
    say(t(d.id ? 'tf.saved.edit' : 'tf.saved.new', { name }));
  }
  function remove(f) {
    const using = terrains().filter((x) => (x.filters || []).includes(f.id));
    P().change(t('tf.undo.delete'), (s) => {
      s.terrainFilters = (s.terrainFilters || []).filter((x) => x.id !== f.id);
      if (!s.terrainFilters.length) delete s.terrainFilters;
      for (const tn of s.terrains || []) if (tn.filters) { tn.filters = tn.filters.filter((x) => x !== f.id); if (!tn.filters.length) delete tn.filters; }
    });
    used.delete(f.id);
    if (draft?.id === f.id) draft = null;
    say(t(using.length ? 'tf.deleted.used' : 'tf.deleted', { name: f.name, n: using.length }));
  }

  // ------------------------------------------------------------------ files and library
  function doExport() {
    if (!filters().length) { say(t('tf.export.none'), false); return; }
    ctx.download('terrain-filters.json', new Blob([exportFilters(filters())], { type: 'application/json' }));
    say(t('tf.export.done', { n: filters().length }));
  }
  function bring(list, notes, from) {
    if (!list.length) { say(notes.includes('not-json') ? t('tf.import.notjson') : notes.includes('not-filters') ? t('tf.import.notfilters') : t('tf.import.none'), false); return; }
    const room = MAX_FILTERS - filters().length;
    const take = list.slice(0, Math.max(0, room));
    P().change(t('tf.undo.import'), (s) => { const a = (s.terrainFilters ||= []); for (const f of take) a.push({ id: P().nextId('tf'), name: f.name, match: f.match }); });
    say(t('tf.import.done', { n: take.length, from }) + (notes.includes('area-line-dropped') ? ' ' + t('tf.import.arealine') : ''));
  }
  async function doImport(file) {
    if (!file) return;
    if (file.size > 2e6) { say(t('tf.import.big'), false); return; }
    const r = importFilters(await file.text(), filters());
    bring(r.filters, r.notes, file.name);
  }
  function libSave() {
    if (!filters().length) { say(t('tf.export.none'), false); return; }
    const lib = libGet(), names = new Set(lib.map((x) => String(x.name).toLowerCase()));
    let n = 0;
    for (const f of filters()) { const c = { name: f.name, match: f.match }; const i = lib.findIndex((x) => String(x.name).toLowerCase() === f.name.toLowerCase()); if (i >= 0) lib[i] = c; else lib.push(c); if (!names.has(f.name.toLowerCase())) n++; }
    say(libSet(lib.slice(-MAX_FILTERS)) ? t('tf.lib.saved', { n: filters().length }) : t('tf.lib.fail'), true);
  }
  function libLoad() {
    const lib = libGet();
    if (!lib.length) { say(t('tf.lib.empty'), false); return; }
    const r = importFilters(JSON.stringify({ format: 'cadcraft-terrain-filters', filters: lib }), filters());
    const have = new Set(filters().map((x) => JSON.stringify(x.match)));
    bring(r.filters.filter((f) => !have.has(JSON.stringify(f.match))), r.notes, t('tf.lib.name'));
  }

  // ------------------------------------------------------------------ the panel
  function row(f) {
    const tn = terrains().find((x) => x.id === target);
    const n = matchingIds(f.match, feats()).length + matchingObjects(f.match, objs()).length, pv = tn ? preview(tn, [f.id]) : null;
    const cb = el('input', { type: 'checkbox', checked: used.has(f.id), 'data-tf-use': f.id, 'aria-label': t('tf.use', { name: f.name }) });
    cb.addEventListener('change', () => { if (cb.checked) used.add(f.id); else used.delete(f.id); render(); });
    return el('li', { className: 'cv-tf-row', 'data-tf-row': f.id },
      cb,
      el('div', { className: 'cv-grow' }, el('div', { className: 'cv-tn-name' }, f.name), el('div', { className: 'cv-note', 'data-tf-desc': f.id }, describeMatch(f.match, t, fmt, objs())),
        el('div', { className: 'cv-note', 'data-tf-count': f.id }, t('tf.count', { n, count: n }) + (pv ? ' · ' + t('tf.count.new', { n: pv.added, terrain: tn.name }) : ''))),
      el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-edit': f.id, onclick: () => { draft = { id: f.id, name: f.name, match: JSON.parse(JSON.stringify(f.match)) }; render(); } }, t('tf.edit')),
      el('button', { type: 'button', className: 'btn-line btn-sm-cc btn-danger', 'data-tf-delete': f.id, 'aria-label': t('tf.delete.of', { name: f.name }), onclick: () => remove(f) }, t('tf.delete')));
  }
  function editor() {
    const d = draft, m = d.match;
    const text = (attr, value, label, set, wide) => el('label', { className: 'cv-tf-f' }, el('span', {}, label), (() => { const i = el('input', { type: 'text', className: 'cv-input', value: value ?? '', maxLength: 120, [attr]: '' }); i.addEventListener('input', () => set(i.value)); i.addEventListener('keydown', (e) => e.stopPropagation()); return i; })());
    const check = (attr, value, label, set) => { const c = el('input', { type: 'checkbox', checked: !!value, [attr]: '' }); c.addEventListener('change', () => set(c.checked)); return el('label', { className: 'cv-check' }, c, ' ', label); };
    const area = m.area ? m.area.kind : 'none';
    const sel = el('select', { className: 'cv-select', 'data-tf-area': '', 'aria-label': t('tf.f.area') }, ...['none', 'box', 'line'].map((k) => el('option', { value: k }, t('tf.area.' + k))));
    sel.value = area;
    sel.addEventListener('change', () => { m.area = sel.value === 'box' ? { kind: 'box', x0: '', y0: '', x1: '', y1: '' } : sel.value === 'line' ? { kind: 'line', id: '' } : null; render(); });
    const parts = [];
    if (m.area?.kind === 'box') {
      const b = (k, label) => el('label', { className: 'cv-tf-box' }, el('span', {}, label), (() => { const i = el('input', { type: 'text', className: 'cv-input', value: m.area[k] === '' ? '' : String(m.area[k]), inputMode: 'decimal', 'data-tf-box': k }); i.addEventListener('input', () => { m.area[k] = i.value.trim() === '' ? '' : Number(readCommas(i.value.trim())); }); i.addEventListener('keydown', (e) => e.stopPropagation()); return i; })());
      parts.push(el('div', { className: 'cv-tf-boxes' }, b('x0', 'X1'), b('y0', 'Y1'), b('x1', 'X2'), b('y1', 'Y2')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-box-pick': '', onclick: () => pickBox() }, t('tf.box.pick')));
    } else if (m.area?.kind === 'line') {
      const closed = feats().filter((f) => f.closed);
      const ls = el('select', { className: 'cv-select', 'data-tf-area-line': '', 'aria-label': t('tf.f.arealine') }, el('option', { value: '' }, t('tf.arealine.choose')), ...closed.map((f) => el('option', { value: f.id }, f.name)));
      ls.value = m.area.id || '';
      ls.addEventListener('change', () => { m.area.id = ls.value; });
      const sf = ctx.selection?.();
      const useSel = () => { const s = ctx.selection?.(); const f = s?.kind === 'feature' ? feats().find((x) => x.id === s.id) : null; if (!f || !f.closed) { say(t('tf.arealine.need'), false); return; } m.area.id = f.id; render(); };
      parts.push(ls, el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-area-sel': '', onclick: useSel }, t('tf.arealine.sel')), closed.length ? null : el('p', { className: 'cv-note' }, t('tf.arealine.none')));
      void sf;
    }
    return el('div', { className: 'cv-tf-editor', 'data-tf-editor': '' },
      el('div', { className: 'cv-tn-glabel' }, t(d.id ? 'tf.editor.edit' : 'tf.editor.new')),
      text('data-tf-name', d.name, t('tf.f.name'), (v) => { d.name = v; }),
      objectsBox(m),
      text('data-tf-tag', m.tag, t('tf.f.tag'), (v) => { m.tag = v; }), check('data-tf-tag-exact', m.tagExact, t('tf.f.exact'), (v) => { m.tagExact = v; }),
      text('data-tf-text', m.text, t('tf.f.text'), (v) => { m.text = v; }), check('data-tf-text-exact', m.textExact, t('tf.f.exact'), (v) => { m.textExact = v; }),
      el('div', { className: 'cv-tf-z' },
        text('data-tf-zmin', m.zMin ?? '', t('tf.f.zmin'), (v) => { m.zMin = v.trim() === '' ? null : Number(readCommas(v.trim())); }), text('data-tf-zmax', m.zMax ?? '', t('tf.f.zmax'), (v) => { m.zMax = v.trim() === '' ? null : Number(readCommas(v.trim())); })),
      objectFields(m),
      el('label', { className: 'cv-tf-f' }, el('span', {}, t('tf.f.area')), sel), ...parts.filter(Boolean),
      el('p', { className: 'cv-note' }, t('tf.editor.note')),
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-save': '', onclick: save }, t('tf.save')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-cancel': '', onclick: () => { draft = null; render(); } }, t('tf.cancel'))));
  }
  /** 0.13 FX.799: the "Objects" box: every pad, feature group, corridor and closed design line in the drawing, a tick each. The ticks are kept by id
   *  (a renamed object follows; a deleted one just stops matching). */
  function objectsBox(m) {
    const all = objs(), key = (o) => o.kind + ':' + o.id;
    const ticked = new Set(m.object?.ids || []);
    const store = () => { const ids = [...ticked]; const o = m.object || { kind: '', name: '', exact: false, id: null }; if (ids.length) o.ids = ids; else delete o.ids; m.object = o.kind || o.name || o.id || ids.length ? o : null; };
    const count = el('span', { className: 'cv-note', 'data-tf-objs-count': '' });
    const upd = () => { const gone = [...ticked].filter((k) => !all.some((o) => key(o) === k)).length; count.textContent = t('tf.objs.ticked', { n: ticked.size, count: ticked.size }) + (gone ? ' · ' + t('tf.objs.gone', { n: gone, count: gone }) : ''); };
    const none = el('p', { className: 'cv-note', hidden: true, 'data-tf-objs-nomatch': '' }, t('tf.objs.nomatch'));
    const items = all.map((o) => {
      const c = el('input', { type: 'checkbox', checked: ticked.has(key(o)), 'data-tf-obj-pick': key(o), 'aria-label': o.name });
      c.addEventListener('change', () => { if (c.checked) ticked.add(key(o)); else ticked.delete(key(o)); store(); upd(); });
      const li = el('li', { className: 'cv-tf-objrow', 'data-tf-obj-row': key(o), 'data-q': (t('tf.obj.kind.' + o.kind) + ' ' + o.name).toLowerCase() }, el('label', { className: 'cv-check' }, c, ' ', el('span', { className: 'cv-note' }, t('tf.obj.kind.' + o.kind)), ' ', o.name));
      return { li, c, o };
    });
    const vis = () => items.filter((x) => !x.li.hidden);
    const find = el('input', { type: 'search', className: 'cv-input', placeholder: t('tf.objs.search'), 'aria-label': t('tf.objs.search'), 'data-tf-objs-search': '' });
    find.addEventListener('keydown', (e) => e.stopPropagation());
    find.addEventListener('input', () => { const q = find.value.trim().toLowerCase(); for (const x of items) x.li.hidden = !!q && !x.li.dataset.q.includes(q); none.hidden = !q || !!vis().length; });
    const setAll = (on) => { for (const x of vis()) { x.c.checked = on; if (on) ticked.add(key(x.o)); else ticked.delete(key(x.o)); } store(); upd(); };
    upd();
    return el('div', { className: 'cv-tf-objs', 'data-tf-objs': '' },
      el('div', { className: 'cv-tn-glabel' }, t('tf.f.objects')),
      all.length ? el('div', {}, find,
        el('div', { className: 'cv-actions' },
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-objs-all': '', onclick: () => setAll(true) }, t('tf.objs.all')),
          el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-objs-none': '', onclick: () => setAll(false) }, t('tf.objs.none')), count),
        el('ul', { className: 'cv-tn-ul cv-tf-objlist', 'data-tf-objs-list': '' }, ...items.map((x) => x.li)), none)
        : el('p', { className: 'cv-note', 'data-tf-objs-empty': '' }, t('tf.objs.empty')));
  }
  /** 0.13 FX.778: "object is ..." picks design objects by kind and name (a pad, a corridor, a feature group, a closed design line). */
  function objectFields(m) {
    const kindSel = el('select', { className: 'cv-select', 'data-tf-obj-kind': '', 'aria-label': t('tf.f.objkind') }, el('option', { value: '' }, t('tf.obj.kind.any')), ...['pad', 'corridor', 'group', 'feature'].map((k) => el('option', { value: k }, t('tf.obj.kind.' + k))));
    kindSel.value = m.object?.kind || '';
    const name = el('input', { type: 'text', className: 'cv-input', value: m.object?.name || '', maxLength: 120, 'data-tf-obj-name': '' });
    const exact = el('input', { type: 'checkbox', checked: !!m.object?.exact, 'data-tf-obj-exact': '' });
    const sync = () => { const ids = m.object?.ids; m.object = kindSel.value || name.value.trim() || ids?.length ? { kind: kindSel.value, name: name.value.trim(), exact: exact.checked, id: null, ...(ids?.length ? { ids } : {}) } : null; };
    kindSel.addEventListener('change', sync); name.addEventListener('input', sync); exact.addEventListener('change', sync);
    name.addEventListener('keydown', (e) => e.stopPropagation());
    return el('div', { className: 'cv-tf-obj', 'data-tf-obj': '' },
      el('div', { className: 'cv-note' }, t('tf.f.objmore')),
      el('label', { className: 'cv-tf-f' }, el('span', {}, t('tf.f.objkind')), kindSel),
      el('label', { className: 'cv-tf-f' }, el('span', {}, t('tf.f.objname')), name),
      el('label', { className: 'cv-check' }, exact, ' ', t('tf.f.exact')));
  }
  /** Two clicks on the plan make the box. */
  function pickBox() {
    const m = draft?.match;
    if (!m?.area || m.area.kind !== 'box') return;
    ctx.armPick(t('tf.box.first'), (p1) => {
      m.area.x0 = p1.x; m.area.y0 = p1.y;
      ctx.armPick(t('tf.box.second'), (p2) => {
        const x = [p1.x, p2.x].sort((a, b) => a - b), y = [p1.y, p2.y].sort((a, b) => a - b);
        Object.assign(m.area, { x0: x[0], y0: y[0], x1: x[1], y1: y[1] });
        ctx.say(t('tf.box.done'));
        render();
      });
    });
  }

  function render() {
    if (!dlg) return;
    const body = dlg.querySelector('[data-tf-body]'), keep = dlg.scrollTop;
    const T = terrains(), tn = T.find((x) => x.id === target) || null;
    if (!tn) target = null;
    const sel = el('select', { className: 'cv-select', 'data-tf-target': '', 'aria-label': t('tf.target') }, el('option', { value: '' }, t('tf.target.none')), ...T.map((x) => el('option', { value: x.id }, x.name)));
    sel.value = target || '';
    sel.addEventListener('change', () => { target = sel.value || null; render(); });
    const ticked = [...used].filter((id) => filters().some((x) => x.id === id));
    const mine = tn ? (tn.filters || []).map((id) => filters().find((x) => x.id === id)?.name).filter(Boolean) : [];
    body.replaceChildren(...[
      flash ? el('p', { className: 'cv-report ' + (flash.ok ? 'is-ok' : 'is-error'), role: 'status', 'data-tf-flash': flash.ok ? 'ok' : 'error' }, flash.w) : null,
      el('label', { className: 'cv-tf-f' }, el('span', {}, t('tf.target')), sel),
      tn ? el('p', { className: 'cv-note', 'data-tf-fed': '' }, mine.length ? t('tf.fed', { terrain: tn.name, list: mine.join(', ') }) : t('tf.fed.none', { terrain: tn.name })) : null,
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-new': '', onclick: () => { draft = { id: null, name: '', match: cleanMatch({}) }; flash = null; render(); dlg.querySelector('[data-tf-name]')?.focus(); } }, el('i', { className: 'bi bi-plus-lg', 'aria-hidden': 'true' }), ' ', t('tf.new')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-add': '', disabled: !tn || !ticked.length, title: !tn ? t('tf.need.terrain') : !ticked.length ? t('tf.need.filter') : null, onclick: () => say(addTo(target, ticked)) }, t('tf.add.btn')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-update': '', disabled: !tn || !mine.length, title: !tn ? t('tf.need.terrain') : !mine.length ? t('tf.update.nofilters', { terrain: tn.name }) : null, onclick: () => say(update(tn)) }, t('tf.update.btn'))),
      filters().length ? el('ul', { className: 'cv-tn-ul cv-tf-list', 'data-tf-list': '' }, ...filters().map(row)) : el('p', { className: 'cv-note', 'data-tf-empty': '' }, t('tf.none')),
      draft ? editor() : null,
      el('div', { className: 'cv-tn-glabel' }, t('tf.g.share')),
      el('div', { className: 'cv-actions' },
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-export': '', onclick: doExport }, t('tf.export')),
        el('label', { className: 'btn-line btn-sm-cc cv-tf-file' }, t('tf.import'), el('input', { type: 'file', accept: '.json,application/json', hidden: true, 'data-tf-import-input': '', onchange: (e) => { doImport(e.target.files[0]); e.target.value = ''; } })),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-lib-save': '', onclick: libSave }, t('tf.lib.save')),
        el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-lib-load': '', onclick: libLoad }, t('tf.lib.load'))),
      el('p', { className: 'cv-note' }, t('tf.lede'))].filter(Boolean));
    dlg.scrollTop = keep;
  }

  function open(tnId = null) {
    if (tnId) target = tnId;
    if (dlg) { render(); dlg.querySelector('button, select')?.focus(); return; }
    const id = 'cv-tf-h';
    const close = el('button', { type: 'button', className: 'cv-x', 'aria-label': t('tf.close'), 'data-tf-close': '' }, el('i', { className: 'bi bi-x-lg', 'aria-hidden': 'true' }));
    const undo = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-tf-undo': '', onclick: () => { P().undo(); } }, t('tn.undo'));
    dlg = el('div', { className: 'cv-dialog dlg-cc cv-gisv cv-tnx cv-tfx', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id, 'data-tf-dialog': '', 'data-popfit': 'off', open: '' },
      el('div', { className: 'cv-dlg' }, el('div', { className: 'cv-dlg-head' }, el('h2', { className: 'cv-h', id }, t('tf.title')), close), el('div', { className: 'cv-dlg-body', 'data-tf-body': '' }), el('div', { className: 'cv-dlg-foot' }, undo)));
    close.onclick = () => shut();
    dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target === dlg) return; if (e.target.closest('button, summary, input, select, a, label')) e.stopPropagation(); });
    heard = P();
    off = heard.on?.(() => { if (heard !== P()) return; render(); }) || null;
    ctx.root.append(dlg);
    fp = floatPanel(dlg, { handle: dlg.querySelector('.cv-dlg-head'), key: 'cc-civil-tf-panel', plan: ctx.planEl, onChange: () => ctx.relayout?.(), labels: { left: t('tn.dock.left'), right: t('tn.dock.right'), float: t('tn.dock.float') } });
    render();
    dlg.querySelector('[data-tf-new]')?.focus();
  }
  function shut() { if (!dlg) return; fp?.destroy(); fp = null; off?.(); off = null; dlg.remove(); dlg = null; draft = null; flash = null; ctx.refocus?.(); }
  return { open, close: shut, update, addTo, active: () => !!dlg, preview };
}

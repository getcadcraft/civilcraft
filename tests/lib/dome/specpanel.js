/* SPDX-License-Identifier: Apache-2.0 */
/**
 * specpanel.js: the "Your own spec" section of the dome panel (0.12.1 DOME.6, lane regs2). panel.js mounts it with a small Edit; every DOM node comes from the `el`
 * handed in, every string is a text key (`dome.own.*`, `dome.rule.*`). Text is set as text, never as HTML.
 *
 *   mountOwnSpec({ t, el, host, getSpecId, setSpecId, onChange }) → { node, restore(), update() }
 *     restore()  load the specs kept in host.storage ('ownspecs') into the registry (the Spec picker then lists them)
 *     update()   redraw the editor when the spec in force is a spec of the person's own (called after every refresh)
 * The spec is kept in the add-on's own storage and as a file (Save / Load): nothing is sent anywhere. See ownspec.js for the file and the rules.
 */
import { registeredSpecs, citation, OWN_ORIGIN, OWN_READ } from './spec.js';
import { EDIT_RULES, startEmpty, startFrom, setLine, setPattern, toFile, fromFile, cleanOwn, addOwn, updateOwn, removeOwn, listOwn, lineCount } from './ownspec.js';

export function mountOwnSpec({ t, el, host, getSpecId, setSpecId, onChange }) {
  const note = el('p', { className: 'dome-note', 'aria-live': 'polite', 'data-dome-own': 'status' });   // not role=status: the panel has ONE status line, which the hosts and the tests read
  const editor = el('div', { 'data-dome-own': 'editor' });
  let kindNote = null;   // the line saying how many lines are yours and how many keep a pack's source: redrawn after each edit
  let shownId = null;   // the spec the editor is drawn for
  const persist = () => { try { host.storage.set('ownspecs', listOwn()); } catch { /* storage is a convenience */ } };
  const taken = () => registeredSpecs().map((s) => s.id);
  const ownList = () => registeredSpecs().filter((s) => s.origin === OWN_ORIGIN);
  const curRaw = () => listOwn().find((r) => r && r.id === getSpecId()) || null;
  const say = (text, cls = '') => { note.className = 'dome-note' + (cls ? ' ' + cls : ''); note.textContent = text; };

  const nameIn = el('input', { class: 'field-cc',  type: 'text', maxlength: 120, 'data-dome-own': 'name' });
  const fromSel = el('select', { class: 'field-cc',  'data-dome-own': 'from' });
  const fillFrom = () => {
    const keep = fromSel.value;
    fromSel.replaceChildren(el('option', { value: '' }, t('dome.own.from.empty')), ...registeredSpecs().map((s) => el('option', { value: s.id }, s.name)));
    if ([...fromSel.options].some((o) => o.value === keep)) fromSel.value = keep;
  };
  const make = el('button', { type: 'button', className: 'btn-plot btn-xs-cc', 'data-dome-own': 'make', onclick: () => {
    const name = nameIn.value.trim();
    if (!name) { say(t('dome.own.limit'), 'dome-warn'); return; }
    const src = registeredSpecs().find((s) => s.id === fromSel.value);
    const raw = src ? startFrom(src, name, taken()) : startEmpty(name, taken());
    addOwn(raw); persist(); setSpecId(raw.id); nameIn.value = '';
    say(t('dome.own.picked', { name: raw.name }));
  } }, t('dome.own.make'));
  const fileIn = el('input', { type: 'file', accept: '.json,application/json', 'data-dome-own': 'file' });
  fileIn.onchange = async () => {
    const f = fileIn.files && fileIn.files[0];
    fileIn.value = '';
    if (!f) return;
    let text = '';
    try { text = await f.text(); } catch { say(t('dome.own.refused', { why: '?' }), 'dome-err'); return; }
    const r = fromFile(text, taken());
    if (!r.ok) { say(t('dome.own.refused', { why: r.reason }), 'dome-err'); return; }
    addOwn(r.raw); persist(); setSpecId(r.raw.id);
    say(t(r.from ? 'dome.own.loadedpack' : 'dome.own.loaded', { name: r.raw.name }) + (r.problems.length ? ' ' + t('dome.own.problems', { list: r.problems.join('; ') }) : ''));
  };
  const save = el('button', { type: 'button', 'data-dome-own': 'save', onclick: () => {
    const raw = curRaw();
    if (!raw) return;
    host.download((raw.id || 'spec') + '.json', toFile(raw), 'application/json');
    say(t('dome.own.saved'));
  } }, t('dome.own.save'));
  const remove = el('button', { type: 'button', className: 'btn-line btn-danger', 'data-dome-own': 'remove', onclick: () => {
    const raw = curRaw();
    if (!raw) return;
    removeOwn(raw.id); persist(); setSpecId('');
  } }, t('dome.own.remove'));

  const input = (attrs, value, onchange) => { const n = el(attrs.rows ? 'textarea' : 'input', attrs); n.value = value ?? ''; n.onchange = () => onchange(n.value); return n; };
  const counts = () => { const s = registeredSpecs().find((x) => x.id === getSpecId()); if (!s) return { yours: 0, kept: 0 }; const all = Object.values({ ...s.values, ...(s.more || {}) }); return { yours: all.filter((v) => v.read === OWN_READ).length, kept: all.filter((v) => v.read !== OWN_READ && v.read !== 'none').length }; };
  const edit = (apply) => { const raw = curRaw(); if (!raw) return; const next = apply(raw); if (next === raw) return; updateOwn(next); persist(); if (kindNote) kindNote.textContent = t('dome.own.kind', counts()); const c = cleanOwn(next); if (c.problems.length) say(t('dome.own.problems', { list: c.problems.join('; ') }), 'dome-warn'); else say(t('dome.own.count', { n: lineCount(next) })); if (onChange) onChange(); };

  const lineRow = (raw, r) => {
    const v = (raw[r.where] || {})[r.rule] || null, k = r.rule;
    const kept = v && v.read !== OWN_READ ? t('dome.own.kept', { source: citation(registeredSpecs().find((s) => s.id === raw.id), { ...v, rule: k }) || v.standard }) : '';
    const get = (f) => ({ value: row.value.value, standard: row.standard.value, clause: row.clause.value, note: row.note.value, ...f });
    const row = {
      value: input({ type: 'text', 'data-dome-own-rule': k, 'data-dome-own-field': 'value', 'aria-label': t('dome.own.value') }, v && v.value !== null && v.value !== undefined ? String(v.value) : '', () => edit((cur) => setLine(cur, k, get({})))),
      standard: input({ type: 'text', maxlength: 160, 'data-dome-own-rule': k, 'data-dome-own-field': 'standard', 'aria-label': t('dome.own.standard') }, v ? v.standard : '', () => edit((cur) => setLine(cur, k, get({})))),
      clause: input({ type: 'text', maxlength: 160, 'data-dome-own-rule': k, 'data-dome-own-field': 'clause', 'aria-label': t('dome.own.clause') }, v ? v.clause : '', () => edit((cur) => setLine(cur, k, get({})))),
      note: input({ type: 'text', maxlength: 1200, 'data-dome-own-rule': k, 'data-dome-own-field': 'note', 'aria-label': t('dome.own.note') }, v ? v.note : '', () => edit((cur) => setLine(cur, k, get({})))),
    };
    return block(k, t('dome.rule.' + k) + (r.unit ? ' (' + r.unit + ')' : ''), kept, [[t('dome.own.value'), row.value], [t('dome.own.standard'), row.standard], [t('dome.own.clause'), row.clause], [t('dome.own.note'), row.note]]);
  };
  const patternRow = (raw, r) => {
    const v = (raw.patterns || {})[r.rule] || null, k = r.rule;
    const g = () => ({ value: pv.value, source: ps.value, clause: pc.value, note: pn.value, table: ptab && ptab.value.trim() ? safeJson(ptab.value) : null });
    const safeJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
    const kept = v && v.read !== OWN_READ ? t('dome.own.kept', { source: v.source }) : '';
    const send = () => edit((cur) => setPattern(cur, k, g()));
    const pv = input({ rows: 3, 'data-dome-own-rule': k, 'data-dome-own-field': 'value', 'aria-label': t('dome.own.value') }, v ? v.value : '', send);
    const ps = input({ type: 'text', maxlength: 300, 'data-dome-own-rule': k, 'data-dome-own-field': 'source', 'aria-label': t('dome.own.source') }, v ? v.source : '', send);
    const pc = input({ type: 'text', maxlength: 160, 'data-dome-own-rule': k, 'data-dome-own-field': 'clause', 'aria-label': t('dome.own.clause') }, v ? v.clause : '', send);
    const pn = input({ type: 'text', maxlength: 1200, 'data-dome-own-rule': k, 'data-dome-own-field': 'note', 'aria-label': t('dome.own.note') }, v ? v.note : '', send);
    const ptab = k === 'wind.dome.pattern' ? input({ rows: 4, 'data-dome-own-rule': k, 'data-dome-own-field': 'table', placeholder: t('dome.own.table') }, v && v.table ? JSON.stringify(v.table) : '', send) : null;
    return block(k, t('dome.rule.' + k), kept, [[t('dome.own.value'), pv], ...(ptab ? [[t('dome.own.table'), ptab]] : []), [t('dome.own.source'), ps], [t('dome.own.clause'), pc], [t('dome.own.note'), pn]]);
  };
  // one block a rule: its name, then the boxes one under the other (the panel is a narrow side panel: a table of five columns does not fit)
  const FULL = 'display:block;width:100%;box-sizing:border-box';
  const block = (k, title, kept, boxes) => el('div', { 'data-dome-own-row': k, style: 'border-bottom:1px solid #ccc;padding:.4rem 0' }, el('strong', {}, title), kept ? el('div', { className: 'dome-note' }, kept) : null,
    ...boxes.map(([label, box]) => { box.setAttribute('style', FULL); return el('label', { style: 'display:block' }, el('span', { className: 'dome-note' }, label), box); }));
  const group = (title, rows) => el('div', {}, el('h4', {}, title), ...rows);

  const draw = () => {
    const raw = curRaw();
    shownId = raw ? raw.id : '';
    if (!raw) { editor.replaceChildren(el('p', { className: 'dome-note' }, t('dome.own.none'))); return; }
    const s = registeredSpecs().find((x) => x.id === raw.id);
    kindNote = el('p', { className: 'dome-note', 'data-dome-own': 'kind' }, t('dome.own.kind', counts()));
    editor.replaceChildren(
      el('p', { className: 'dome-note' }, t('dome.own.picked', { name: raw.name })),
      kindNote,
      el('div', { className: 'dome-actions' }, save, ' ', remove),
      group(t('dome.own.rules'), EDIT_RULES.filter((r) => r.where === 'values').map((r) => lineRow(raw, r))),
      group(t('dome.own.more'), EDIT_RULES.filter((r) => r.where === 'more').map((r) => lineRow(raw, r))),
      group(t('dome.own.patterns'), EDIT_RULES.filter((r) => r.where === 'patterns').map((r) => patternRow(raw, r))),
    );
  };

  const node = el('div', { 'data-dome-own': 'section' },
    el('p', { className: 'dome-note' }, t('dome.own.intro')),
    el('div', { className: 'dome-own-make' }, el('label', { className: 'dome-field' }, el('span', {}, t('dome.own.name')), nameIn), el('label', { className: 'dome-field' }, el('span', {}, t('dome.own.from')), fromSel), make),
    el('label', { className: 'dome-field' }, el('span', {}, t('dome.own.load')), fileIn),
    note, editor);
  fillFrom(); draw();
  return {
    node,
    restore() {
      let list = [];
      try { list = host.storage.get('ownspecs') || []; } catch { list = []; }
      for (const raw of Array.isArray(list) ? list : []) { const c = cleanOwn(raw); if (c.ok && raw && raw.origin === OWN_ORIGIN) addOwn(raw); }
    },
    update() { fillFrom(); if (shownId !== (curRaw() ? curRaw().id : '')) draw(); },
    ownIds: () => ownList().map((s) => s.id),
  };
}

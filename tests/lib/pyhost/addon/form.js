/* SPDX-License-Identifier: Apache-2.0 */
/**
 * form.js — the small form that opens before a script button runs (PY.3): one field per `# input` line of the script, the answers checked
 * the same way the script's header says (scripts.js coerceInputs), then Run. Plain DOM and scoped CSS, every string through t.
 *   askInputs({ t, title, inputs, last?, okLabel? }) → Promise<values | null>     null = cancelled. `last` = the answers of the previous run.
 * `.pyf-*` classes only; nothing outside this dialog is touched, and it is removed when it closes.
 */
import { coerceInputs } from './scripts.js';

const CSS = `
/* A PANEL over a veil, never a <dialog>: the apps hold keys and commands back while a dialog is open, and a script started by a typed
   command then does not run (tools/python-test/browser-py-13.mjs, "the typed command PLATE ran the script"). Its frame is the site's (dlg-cc). */
.pyf-back { position: fixed; inset: 0; background: var(--dialog-veil, rgba(20, 24, 31, .45)); z-index: 2147483000; display: flex; align-items: center; justify-content: center; }
.pyf { width: min(26rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow: auto; box-shadow: var(--card-shadow, 0 .5rem 2rem rgb(0 0 0 / .3)); }
.pyf-row { display: grid; gap: .15rem; margin-bottom: .6rem; }
.pyf-row label { font-weight: 600; }
.pyf-row input[type=text], .pyf-row input[type=number], .pyf-row select { width: 100%; }
.pyf-row .pyf-check { display: flex; gap: .45rem; align-items: center; font-weight: 600; }
.pyf-row small { color: #5b6573; }
.pyf-row .pyf-err { color: #b3261e; }
`;

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};

export function askInputs({ t, title, inputs, last = {}, okLabel = null }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const fields = {}, rows = {};
    const uid = 'pyf' + Math.random().toString(36).slice(2, 8);
    const body = el('form', { class: 'pyf dlg-cc', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, novalidate: true }, el('div', { class: 'pyf-head dlg-head-cc' }, el('h2', {}, title)));
    const rowsBox = el('div', { class: 'pyf-body dlg-body-cc' });
    body.append(rowsBox);
    for (const f of inputs) {
      const id = uid + '-' + f.id;
      const start = last[f.id] !== undefined ? last[f.id] : f.def;
      let input;
      if (f.type === 'bool') input = el('input', { type: 'checkbox', id, ...(start ? { checked: true } : {}) });
      else if (f.type === 'choice') { input = el('select', { id, class: 'field-cc' }, f.choices.map((c) => el('option', { value: c, ...(String(start) === c ? { selected: true } : {}) }, c))); }
      else if (f.type === 'text') input = el('input', { type: 'text', id, class: 'field-cc', value: String(start ?? '') });
      else input = el('input', { type: 'number', id, class: 'field-cc', step: f.type === 'integer' ? '1' : 'any', ...(f.min !== null ? { min: String(f.min) } : {}), ...(f.max !== null ? { max: String(f.max) } : {}), value: String(start ?? '') });
      fields[f.id] = input;
      const hint = (f.type === 'number' || f.type === 'integer') && (f.min !== null || f.max !== null) ? (f.min !== null && f.max !== null ? t('form.range', { min: f.min, max: f.max }) : f.min !== null ? t('form.min', { min: f.min }) : t('form.max', { max: f.max })) : null;
      const err = el('small', { class: 'pyf-err', 'aria-live': 'polite' });
      rows[f.id] = { row: el('div', { class: 'pyf-row' }), err };
      if (f.type === 'bool') rows[f.id].row.append(el('label', { class: 'pyf-check', for: id }, input, f.label));
      else rows[f.id].row.append(el('label', { for: id }, f.label), input);
      if (hint) rows[f.id].row.append(el('small', {}, hint));
      rows[f.id].row.append(err);
      rowsBox.append(rows[f.id].row);
    }
    const close = (v) => { document.removeEventListener('keydown', onKey, true); back.remove(); try { prev && prev.focus && prev.focus(); } catch { /* gone */ } resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } };
    const submit = () => {
      const raw = {};
      for (const f of inputs) raw[f.id] = f.type === 'bool' ? fields[f.id].checked : fields[f.id].value;
      const r = coerceInputs(inputs, raw);
      for (const f of inputs) { rows[f.id].row.classList.remove('bad'); fields[f.id].removeAttribute('aria-invalid'); rows[f.id].err.textContent = ''; }
      for (const e of r.errors) { rows[e.id].row.classList.add('bad'); fields[e.id].setAttribute('aria-invalid', 'true'); rows[e.id].err.textContent = e.message; }
      if (r.errors.length) { fields[r.errors[0].id].focus(); return; }
      close(r.values);
    };
    body.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    body.append(el('div', { class: 'pyf-btns dlg-foot-cc' },
      el('button', { type: 'button', class: 'pyf-cancel btn-line btn-sm-cc', onclick: () => close(null) }, t('form.cancel')),
      el('button', { type: 'submit', class: 'pyf-go btn-plot btn-sm-cc' }, okLabel || t('form.run'))));
    const back = el('div', { class: 'pyf-back', 'data-helper': '' }, el('style', {}, CSS), body);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(null); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(back);
    const first = inputs.length ? fields[inputs[0].id] : body.querySelector('.pyf-go');
    first.focus();
  });
}

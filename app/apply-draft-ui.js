/* SPDX-License-Identifier: Apache-2.0 */
/**
 * apply-draft-ui.js — the Apply bar (0.15 FX.1070): what is waiting, what is missing, the Apply button and the "Apply each change at once" check box.
 *
 *   applyBar(ctx, { items, missing(x) → [text], apply(), discard(), key, applyLabel? }) → [nodes]
 *     items = the drafts and the objects with pending changes this bar covers (the app's records, not copies); ctx = { el, autoApply(v?) }
 *   The Apply button is disabled while anything is missing or nothing is waiting. Data hooks: [data-ap=<key>] on the bar, [data-ap-apply], [data-ap-discard],
 *   [data-ap-auto], [data-ap-note], [data-ap-missing].
 */
import { t } from './i18n.js';
import { isDraft, hasPend, changedFields } from './apply-draft.js';

export function applyBar(ctx, { items, missing, apply, discard, key }) {
  const { el } = ctx;
  const waiting = items.filter((x) => isDraft(x) || hasPend(x));
  const gaps = waiting.flatMap((x) => missing(x).map((m) => (items.length > 1 ? x.name + ': ' + m : m)));
  const out = [];
  for (const x of waiting) {
    const lines = [];
    if (isDraft(x)) lines.push(t('ap.draft.note'));
    else lines.push(t('ap.pend.note', { what: changedFields(x).map((f) => t('ap.f.' + f)).join(', ') }));
    const mx = missing(x);
    if (mx.length) lines.push(t('ap.missing', { what: mx.join(', ') }));
    out.push(el('p', { className: 'cv-note is-warn', role: 'status', 'data-ap-note': x.id, 'data-ap-state': isDraft(x) ? 'draft' : 'pending', ...(mx.length ? { 'data-ap-missing': mx.length } : {}) }, (items.length > 1 ? x.name + ': ' : '') + lines.join(' ')));
  }
  const auto = ctx.autoApply();
  const go = el('button', { type: 'button', className: 'btn-plot btn-sm-cc', 'data-ap-apply': key, disabled: !waiting.length || gaps.length > 0, 'data-bs-toggle': 'tooltip', 'data-bs-title': t('ap.apply.tip') }, t('ap.apply'));
  go.addEventListener('click', apply);
  const box = el('input', { type: 'checkbox', 'data-ap-auto': key, checked: auto, 'aria-label': t('ap.auto') });
  box.addEventListener('change', () => ctx.autoApply(box.checked));
  const lab = el('label', { className: 'shell-check cv-ap-auto', 'data-bs-toggle': 'tooltip', 'data-bs-title': t('ap.auto.tip') }, box, ' ' + t('ap.auto'));
  const row = [go];
  if (waiting.some(hasPend)) { const d = el('button', { type: 'button', className: 'btn-line btn-sm-cc', 'data-ap-discard': key }, t('ap.discard')); d.addEventListener('click', discard); row.push(d); }
  row.push(lab);
  out.push(el('div', { className: 'cv-actions' }, ...row));
  return [el('div', { className: 'cv-ap', 'data-ap': key }, ...out)];
}

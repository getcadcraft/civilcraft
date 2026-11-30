/* SPDX-License-Identifier: Apache-2.0 */
/**
 * roadstd-ui.js: 0.12 FX.367. The "Check against a national standard" block in an alignment's properties (dev build): choose a standard and a
 * category (one undo step), see the status line, the findings with their citations, and every value used with its page. No number lives here:
 * the tables are ./roadstd/ (a synced copy of lib/roadstd), the checks are roadstd-check.js.
 */
import { t } from './i18n.js';
import { el } from './ui-util.js';
import { STANDARDS, standardById, categoryOf, statusOf, listValues, citeText } from './roadstd/roadstd.js';
import { roadStdFindings } from './roadstd-check.js';

const NAMES = { rm: 'rdstd.v.rm', rdm: 'rdstd.v.rdm', rn: 'rdstd.v.rn', 'crest.min': 'rdstd.v.crest', 'crest.normal': 'rdstd.v.crestn', 'sag.min': 'rdstd.v.sag', 'sag.normal': 'rdstd.v.sagn', grade: 'rdstd.v.grade' };

export function roadStdBlock(a, { change, units, keys, say }) {
  const cur = a.roadStd || null, std = cur ? standardById(cur.id) : null, cat = std ? categoryOf(std, cur.cat) : null;
  const set = (id, c) => change(t('rdstd.undo'), (x) => { if (id && c) x.roadStd = { id, cat: c }; else delete x.roadStd; });
  const stdSel = el('select', { className: 'cv-select', id: 'cv-rdstd-std', 'aria-label': t('rdstd.std'), 'data-rdstd-std': '' },
    el('option', { value: '' }, t('rdstd.none')),
    ...STANDARDS.map((s) => el('option', { value: s.id, selected: !!std && std.id === s.id }, s.code + ' ' + s.edition + (s.status === 'entered' ? '' : ' (' + t('rdstd.status.not-entered', { why: '' }).replace(/[: ]+$/, '') + ')'))));
  const pickStd = () => standardById(stdSel.value);
  const catSel = el('select', { className: 'cv-select', id: 'cv-rdstd-cat', 'aria-label': t('rdstd.cat'), 'data-rdstd-cat': '' },
    el('option', { value: '' }, t('rdstd.pick')),
    ...((pickStd() || std)?.categories || []).map((c) => el('option', { value: c.id, selected: !!cat && cat.id === c.id }, c.id + ': ' + c.label)));
  const fill = () => { const s = pickStd(); catSel.replaceChildren(el('option', { value: '' }, t('rdstd.pick')), ...(s?.categories || []).map((c) => el('option', { value: c.id }, c.id + ': ' + c.label))); };
  stdSel.addEventListener('change', () => { fill(); if (!stdSel.value) set(null, null); });
  catSel.addEventListener('change', () => { if (catSel.value && stdSel.value) set(stdSel.value, catSel.value); else set(null, null); });
  const statusBox = el('div', { 'data-rdstd-box': '' });
  const paint = (shown) => {
    statusBox.replaceChildren(...(shown ? [el('p', { className: 'cv-note', 'data-rdstd-status': shown.status }, statusOf(shown).key === 'entered' ? t('rdstd.status.entered', { date: shown.entered }) : t('rdstd.status.not-entered', { why: shown.notEntered[0]?.why || '' })),
      el('p', { className: 'cv-note', 'data-rdstd-source': '' }, t('rdstd.source', { title: shown.code, edition: shown.edition, publisher: shown.publisher }), ' ', el('a', { href: shown.url, target: '_blank', rel: 'noopener' }, t('rdstd.open')))] : []));
  };
  stdSel.addEventListener('change', () => paint(pickStd()));
  paint(std || pickStd());
  const out = [el('h3', { className: 'cv-h3' }, t('rdstd.head')),
    el('div', { className: 'cv-props' }, el('label', { className: 'cv-lbl', htmlFor: 'cv-rdstd-std' }, t('rdstd.std')), stdSel, el('label', { className: 'cv-lbl', htmlFor: 'cv-rdstd-cat' }, t('rdstd.cat')), catSel), statusBox];
  if (std && cat) {
    const f = roadStdFindings(a, units() === 'm' ? 'm' : 'ft', t);
    out.push(f.length ? el('div', { 'data-rdstd-findings': String(f.length) }, el('p', { className: 'cv-note' }, t('rdstd.found', { code: std.code, cat: cat.id, n: f.length })),
      el('ul', { className: 'cv-plainlist' }, ...f.map((x) => el('li', { 'data-rdstd-rule': x.code, className: 'cv-sev-' + x.severity }, x.text))))
      : el('p', { className: 'cv-note', 'data-rdstd-findings': '0' }, t('rdstd.ok')));
    const rows = listValues({ ...std, categories: [cat] }).filter((r) => NAMES[r.name]);
    out.push(el('details', {}, el('summary', {}, t('rdstd.values')),
      el('table', { className: 'cv-table', 'data-rdstd-values': '' }, el('thead', {}, el('tr', {}, ...['rdstd.col.name', 'rdstd.col.value', 'rdstd.col.cite'].map((k) => el('th', { scope: 'col' }, t(k))))),
        el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', {}, t(NAMES[r.name])), el('td', {}, r.v + ' ' + r.unit), el('td', {}, citeText(r.cite) + ' (' + t('rdstd.pdf', { pdf: r.cite.pdf }) + ')'))))),
      el('p', { className: 'cv-note' }, t('rdstd.notchecked') + ': ' + std.notEntered.map((n) => n.what).join('; ') + '.')));
    out.push(el('p', { className: 'cv-note' }, t('rdstd.note')));
  }
  return out;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ui.js — the one "how finely curved faces are drawn" control both apps show (MW.88): a choice (Coarse, Normal, Fine,
 * Custom with three numbers) and, when asked, the estimated triangles. Plain DOM, no app imports; the words are ccacis.q.*
 * (messages.js). The choice is kept by each app in its own settings (never in the DWG): `cleanChoice` makes any stored
 * value safe, `qualityOf` turns it into what tessellate() / readAcis() take.
 *
 *   cleanChoice(v) → { preset: 'coarse' | 'normal' | 'fine' | 'custom', angle, sag, maxEdge }   (defaults: Normal, 7.5°)
 *   qualityOf(choice) → 'coarse' | 'normal' | 'fine' | { angle, sag, maxEdge }
 *   qualityName(used) → words for readAcis' `used` ("Fine" or "angle 5°, distance 0.01, longest edge –")
 *   limitNote(res, choice) → the "limit reached" sentence, or ''
 *   qualityControls({ value, onChange, estimate, idPrefix }) → { el, get(), set(choice), refresh() }
 *       estimate(choice) → triangles | Promise<triangles> | null (the line is left out)
 */
import { msg } from './messages.js';

export const DEFAULT_CHOICE = { preset: 'normal', angle: 7.5, sag: 0, maxEdge: 0 };

export function cleanChoice(v) {
  const o = { ...DEFAULT_CHOICE };
  if (typeof v === 'string') v = { preset: v };
  if (!v || typeof v !== 'object') return o;
  if (['coarse', 'normal', 'fine', 'custom'].includes(v.preset)) o.preset = v.preset;
  const n = (x, lo, hi, d) => (Number.isFinite(+x) && +x >= lo && +x <= hi && x !== '' && x !== null ? +x : d);
  o.angle = n(v.angle, 0.5, 90, o.angle);
  o.sag = n(v.sag, 0, 1e9, 0);
  o.maxEdge = n(v.maxEdge, 0, 1e9, 0);
  return o;
}

export function qualityOf(c) {
  c = cleanChoice(c);
  return c.preset === 'custom' ? { angle: c.angle, sag: c.sag, maxEdge: c.maxEdge } : c.preset;
}

const fmt = (x) => (x > 0 ? String(+x.toPrecision(4)) : '–');

export function qualityName(used) {
  if (!used) return '';
  if (used.name) return msg('ccacis.q.' + used.name);
  return msg('ccacis.q.limit.custom', { angle: fmt(used.angle), sag: fmt(used.sag || used.sagRel), edge: fmt(used.maxEdge) });
}

export function limitNote(res, max = 2000000) {
  if (!res || !res.limited || !res.used) return '';
  return msg('ccacis.q.limit', { asked: qualityName(res.asked), used: qualityName(res.used), max: max.toLocaleString('en-US') });
}

export function qualityControls({ value, onChange, estimate, idPrefix = 'ccq' } = {}) {
  let choice = cleanChoice(value);
  const mk = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'dataset') Object.assign(e.dataset, v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } e.append(...kids); return e; };
  const root = mk('div', { className: 'ccacis-q', dataset: { acisQuality: '' } });
  const sel = mk('select', { id: idPrefix + '-preset', className: 'form-select form-select-sm', name: 'acisQualityPreset' },
    ...['coarse', 'normal', 'fine', 'custom'].map((k) => mk('option', { value: k }, msg('ccacis.q.' + k))));
  const label = mk('label', { htmlFor: idPrefix + '-preset', className: 'form-label' }, msg('ccacis.q.h'));
  const nums = {};
  const custom = mk('div', { className: 'ccacis-q-custom', dataset: { acisQualityCustom: '' } });
  for (const [k, key, step] of [['angle', 'ccacis.q.angle', '0.5'], ['sag', 'ccacis.q.sag', 'any'], ['maxEdge', 'ccacis.q.edge', 'any']]) {
    const inp = mk('input', { type: 'number', id: idPrefix + '-' + k, name: 'acisQuality' + k[0].toUpperCase() + k.slice(1), min: k === 'angle' ? '0.5' : '0', max: k === 'angle' ? '90' : '', step, className: 'form-control form-control-sm' });
    nums[k] = inp;
    custom.append(mk('label', { htmlFor: idPrefix + '-' + k, className: 'form-label' }, msg(key)), inp);
  }
  const note = mk('p', { className: 'form-text', dataset: { acisQualityNote: '' } }, msg('ccacis.q.note'));
  const est = mk('p', { className: 'form-text', dataset: { acisQualityEstimate: '' }, role: 'status' });
  root.append(label, sel, custom, est, note);
  const show = () => {
    sel.value = choice.preset;
    custom.hidden = choice.preset !== 'custom';
    nums.angle.value = String(choice.angle); nums.sag.value = String(choice.sag); nums.maxEdge.value = String(choice.maxEdge);
  };
  let seq = 0;
  const refresh = async () => {
    const my = ++seq;
    if (!estimate) { est.hidden = true; return; }
    est.textContent = '';
    let n = null;
    try { n = await estimate(choice); } catch { n = null; }
    if (my !== seq) return;
    est.hidden = n === null || n === undefined;
    est.textContent = est.hidden ? '' : msg('ccacis.q.estimate', { n: Math.round(n).toLocaleString('en-US') });
  };
  const read = () => {
    choice = cleanChoice({ preset: sel.value, angle: nums.angle.value, sag: nums.sag.value, maxEdge: nums.maxEdge.value });
    custom.hidden = choice.preset !== 'custom';
    refresh();
    onChange?.({ ...choice });
  };
  sel.addEventListener('change', read);
  for (const k of Object.keys(nums)) nums[k].addEventListener('change', () => { read(); show(); });
  show(); refresh();
  return { el: root, get: () => ({ ...choice }), set: (c) => { choice = cleanChoice(c); show(); refresh(); }, refresh };
}

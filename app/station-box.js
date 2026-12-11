/* SPDX-License-Identifier: Apache-2.0 */
/**
 * station-box.js — a station box with a pick button (0.13.2, suggestion #2564). One definition for every station value of the Corridors
 * panel (the corridor's From and To, a template region's start, named values, the super elevation table).
 *
 *   readStation(text, unit) → number | null (empty) | undefined (not a station)   "10+00", "1000", "10+00.5", "-0+50" (a project unit; parseStation)
 *   stationAtPoint(al, pt)  → { sta, outside } | null     the station of the alignment nearest the picked place (outside = past an end)
 *   stationBox(ctx, { value, label, id, width, alignment, what, onCommit }) → node
 *     ctx = { el, units(), say(text), armPick(label, cb) }; value = a station (number) or null; the box shows it in the project's station
 *     format ("10+00.00"); onCommit(v | null) is called with the number (null = the box was emptied) and returns false to refuse it
 *     (the box says so and keeps its mark); alignment() → the built alignment (project.alignment(a)) the Pick button reads a station from.
 *     afterCommit() runs once a station was taken (a panel that is not redrawn while a box has the focus redraws then). No alignment, no Pick button. A pick that lands past an end takes the end station and says so.
 */
import { t } from './i18n.js';
import { parseStation, formatStation } from './units.js';

export function readStation(text, unit = 'ft') {
  const s = String(text ?? '').trim();
  if (s === '') return null;
  const v = parseStation(s, unit);
  return v === null || !Number.isFinite(v) ? undefined : v;
}

export function stationAtPoint(al, pt) {
  if (!al?.ok || !pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return null;
  const so = al.stationOffset(pt.x, pt.y);
  if (!so || !Number.isFinite(so.sta)) return null;
  return { sta: so.sta, outside: !!so.outside };
}

export function stationBox(ctx, { value, label, id, width, alignment, what, onCommit, afterCommit, data = {} }) {
  const { el } = ctx, unit = () => ctx.units();
  const inp = el('input', { type: 'text', className: 'cv-input cv-sta-in', value: Number.isFinite(value) ? formatStation(value, unit()) : '', 'aria-label': label, id, inputMode: 'text', autocomplete: 'off', style: width ? 'width:' + width : undefined,
    ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['data-' + k, v])) });
  const shown = inp.value;
  const commit = (text) => {
    const v = readStation(text, unit());
    if (v === undefined) { inp.setAttribute('aria-invalid', 'true'); ctx.say(t('sta.bad', { text: String(text).trim().slice(0, 40) })); return; }
    if (v !== null && Math.abs(v) > 1e9) { inp.setAttribute('aria-invalid', 'true'); ctx.say(t('sta.bad', { text: String(text).trim().slice(0, 40) })); return; }
    if (onCommit(v) === false) { inp.setAttribute('aria-invalid', 'true'); return; }
    inp.removeAttribute('aria-invalid');
    inp.value = v === null ? '' : formatStation(v, unit());   // what was typed, as the project writes a station (10+00.00)
    afterCommit?.();
  };
  let entered = null;   // Enter commits at once; the browser's own change when the box then loses focus must not commit the same text again
  inp.addEventListener('change', (e) => {
    if (e.isTrusted && entered !== null && inp.value === entered) { entered = null; return; }
    entered = e.isTrusted ? null : inp.value;
    commit(inp.value);
  });
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); inp.dispatchEvent(new Event('change')); }
    else if (e.key === 'Escape') { e.preventDefault(); inp.value = shown; inp.removeAttribute('aria-invalid'); inp.blur(); }
  });
  const wrap = el('span', { className: 'cv-sta-field' }, inp);
  const al = alignment ? alignment() : null;
  if (al?.ok && ctx.armPick) {
    const text = t('sta.pick', { what: what || label });
    const b = el('button', { type: 'button', className: 'cv-x btn-icon-cc cv-sta-pick', 'data-sta-pick': '', 'aria-label': text, 'data-bs-toggle': 'tooltip', 'data-bs-title': text }, el('i', { className: 'bi bi-crosshair', 'aria-hidden': 'true' }));
    b.addEventListener('click', () => {
      ctx.armPick(t('sta.pick.what', { what: what || label }), (pt) => {
        const r = stationAtPoint(alignment(), pt.raw && !Number.isFinite(pt.x) ? pt.raw : pt);
        if (!r) { ctx.say(t('sta.pick.none')); return; }
        const v = Number(r.sta.toFixed(unit() === 'm' ? 3 : 2));
        if (r.outside) ctx.say(t('sta.pick.end', { sta: formatStation(v, unit()) }));
        inp.value = formatStation(v, unit());
        inp.dispatchEvent(new Event('change'));
      });
    });
    wrap.append(b);
  }
  return wrap;
}

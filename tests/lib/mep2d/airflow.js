/* SPDX-License-Identifier: Apache-2.0 */
/**
 * airflow.js — what a person types at a duct size prompt (FX.816). Host-free.
 *   "400"            a size: the diameter of a round duct; the width of a rectangular one (the height stays as it is)
 *   "400x250"        a size, as before
 *   "400 l/s", "0.4 m3/s", "1440 m3/h", "800 cfm"   an airflow: the duct is sized by the sizing rules the caller passes in (equal friction),
 *                    in the shape of the duct being drawn, and the answer says what it did
 * No sizing code lives here: the caller hands in sizeSection (the HVAC engine's own) so there is one set of rules.
 */
import { ductSizeFor, parseDuctSize } from './sizes.js';

const LPS_PER = { 'l/s': 1, 'lps': 1, 'l/sec': 1, 'm3/s': 1000, 'm³/s': 1000, 'm3/h': 1000 / 3600, 'm³/h': 1000 / 3600, 'cmh': 1000 / 3600, 'cfm': 0.471947443 };
/** "400 l/s" → { lps } (litres per second), else null. A bare number is not an airflow. */
export function parseAirflow(text) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(l\/s|lps|l\/sec|m3\/s|m³\/s|m3\/h|m³\/h|cmh|cfm)\s*$/i.exec(String(text ?? ''));
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return v > 0 ? { lps: v * LPS_PER[m[2].toLowerCase()], said: m[1] + ' ' + m[2] } : null;
}

const num = (v) => String(Math.round(v * 100) / 100);
/**
 * text: what was typed. o = { kind: 'rect'|'round'|'flex', unit: 'mm'|'in', cur (the size now, '400x250' or '200'), rate (friction rate in the drawing's unit: Pa/m or in. w.g./100 ft),
 * sizeSection (the sizing function) }.
 * → { took: 'size'|'airflow', size (text for settings), label, lps?, v?, rate? } | { error: 'size'|'sized' }
 */
export function resolveDuctInput(text, o) {
  const s = String(text ?? '').trim(), round = o.kind !== 'rect';
  const flow = parseAirflow(s);
  if (flow) {
    if (typeof o.sizeSection !== 'function') return { error: 'sized' };
    const q = o.unit === 'in' ? flow.lps / LPS_PER.cfm : flow.lps;
    const cur = parseDuctSize(o.kind === 'rect' ? o.cur : 'Ø' + o.cur);
    const h = o.kind === 'rect' ? (cur && cur.shape === 'rect' ? cur.h : null) : null;
    const r = o.sizeSection({ q, rate: o.rate, shape: round ? 'round' : 'rect', h: round ? null : h || 250, u: o.unit });
    if (!r) return { error: 'sized' };
    const size = round ? num(r.w) : num(r.w) + 'x' + num(r.h);
    return { took: 'airflow', size, label: round ? 'Ø' + size : size, lps: flow.lps, q, said: flow.said, v: r.V, rate: r.rate };
  }
  if (/^\d+(\.\d+)?$/.test(s)) {
    if (!(Number(s) > 0)) return { error: 'size' };
    if (round) return { took: 'size', size: s, label: 'Ø' + s };
    const cur = parseDuctSize(o.cur), h = cur && cur.shape === 'rect' ? cur.h : Math.max(Number(s) / 2, 1);
    const size = s + 'x' + num(h);
    return { took: 'size', size, label: size, kept: num(h) };
  }
  const ok = ductSizeFor(o.kind === 'rect' ? 'rect' : 'round', s);
  return ok ? { took: 'size', size: ok, label: round ? 'Ø' + ok : ok } : { error: 'size' };
}

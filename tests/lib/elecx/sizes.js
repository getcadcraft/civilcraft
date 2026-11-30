/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sizes.js — conductor size labels to mm² and back (0.12 EC.5; DOM-free, no imports).
 *   metric   the nominal cross-sections of IEC 60228 (a label is the number of mm²)
 *   AWG      the gauge's own definition (ASTM B258): d = 0.127 mm · 92^((36 − n) / 39), area = π d² / 4; 1/0 … 4/0 are n = 0 … −3
 *   kcmil    1 kcmil = 0.5067075 mm² (a circle of 1 mil diameter is 1 cmil; (25.4e-3 mm)² · π / 4 · 1000)
 */
export const METRIC_MM2 = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630];
const KCMIL_MM2 = 0.5067075;
const awgArea = (n) => { const d = 0.127 * 92 ** ((36 - n) / 39); return Math.PI * d * d / 4; };
const awgName = (n) => (n > 0 ? n + ' AWG' : (1 - n) + '/0');
/** A size label → { label, mm2 } | null: '2.5', '2.5 mm2', '12 AWG', '#12', '1/0', '250 kcmil'. */
export function parseSize(label) {
  const raw = String(label ?? '').trim();
  let s = raw.toLowerCase().replace(/mm²|mm\^2|sq\.?\s*mm|mm2/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const hash = s.startsWith('#'); if (hash) s = s.slice(1).trim();
  let m = /^(\d)\s*\/\s*0(\s*awg)?$/.exec(s);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 4) { const n = 1 - Number(m[1]); return { label: awgName(n), mm2: awgArea(n) }; }
  m = /^(\d+)\s*(awg|ga|gauge)$/.exec(s) || (hash ? /^(\d+)$/.exec(s) : null);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 40) { const n = Number(m[1]); return { label: awgName(n), mm2: awgArea(n) }; }
  m = /^(\d+(?:\.\d+)?)\s*(kcmil|mcm)$/.exec(s);
  if (m && Number(m[1]) > 0) return { label: Number(m[1]) + ' kcmil', mm2: Number(m[1]) * KCMIL_MM2 };
  m = /^(\d+(?:\.\d+)?)$/.exec(s);
  if (m && Number(m[1]) > 0) return { label: String(Number(m[1])), mm2: Number(m[1]) };
  return null;
}
export const sizeMm2 = (label) => parseSize(label)?.mm2 ?? null;
/** The label a metric area is written with: '2.5'. */
export const metricLabel = (mm2) => (Number(mm2) > 0 ? String(Math.round(Number(mm2) * 1000) / 1000) : '');

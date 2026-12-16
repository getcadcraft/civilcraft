/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ticks.js — ruler ticks and labels for any drawing app (lib/rulers, VX.1). Pure: no DOM, no canvas.
 *
 * A ruler shows a range of ONE axis in a ruler unit. The host works out the visible range (in that unit, from its own view and
 * origin) and the scale (pixels per ruler unit); this file says where the ticks go, how long each is and what number to print.
 *
 *   UNITS                              the ruler units: key → { mm, label, fractional? }   (mm = millimeters in one)
 *   unitKey(name)                      'millimeters' | 'mm' | 'inches' | '"' … → 'mm' | 'cm' | 'm' | 'in' | 'ft' | 'pt' | 'unit'
 *   rulerFactor(spaceUnit, rulerUnit)  ruler units in ONE world unit of the space (null when it cannot be told: a unitless drawing
 *                                      asked for a physical unit); rulerUnit 'follow' or '' = the space's own → 1
 *   unitChoices(spaceUnit, onSheet)    the units worth offering for that space, 'follow' first
 *   rulerTicks({ min, max, ppu, unit, fraction, minLabelPx, minTickPx }) → { step, sub, decimals, ticks: [{ v, level, label? }] }
 *       min, max   visible range in ruler units          ppu   pixels per ruler unit
 *       level 0 = labeled tick, 1 = half tick, 2 = small tick;  label is a string on level 0 only
 *   formatValue(v, { step, unit, fraction }) → '12', '0.25', '1 1/2'
 */
export const UNITS = {
  mm: { mm: 1, label: 'mm' }, cm: { mm: 10, label: 'cm' }, m: { mm: 1000, label: 'm' },
  in: { mm: 25.4, label: 'in', fractional: true }, ft: { mm: 304.8, label: 'ft' },
  pt: { mm: 25.4 / 72, label: 'pt' }, unit: { mm: 0, label: '' },
};

const ALIAS = {
  mm: 'mm', millimeter: 'mm', millimeters: 'mm', millimetre: 'mm', millimetres: 'mm',
  cm: 'cm', centimeter: 'cm', centimeters: 'cm', centimetre: 'cm', centimetres: 'cm',
  m: 'm', meter: 'm', meters: 'm', metre: 'm', metres: 'm',
  in: 'in', inch: 'in', inches: 'in', '"': 'in',
  ft: 'ft', foot: 'ft', feet: 'ft', "'": 'ft',
  pt: 'pt', point: 'pt', points: 'pt',
};
export function unitKey(name) {
  const k = String(name ?? '').trim().toLowerCase();
  return ALIAS[k] || 'unit';
}

/** Ruler units in one world unit. */
export function rulerFactor(spaceUnit, rulerUnit) {
  const r = String(rulerUnit || '').toLowerCase();
  const s = unitKey(spaceUnit);
  if (!r || r === 'follow') return 1;
  const to = unitKey(r);
  if (to === s) return 1;
  if (to === 'unit' || s === 'unit') return null;
  return UNITS[s].mm / UNITS[to].mm;
}

export function unitChoices(spaceUnit, onSheet = false) {
  const s = unitKey(spaceUnit);
  if (s === 'unit' && !onSheet) return ['follow'];
  const out = ['follow'];
  const imperial = s === 'in' || s === 'ft';
  for (const k of imperial ? ['in', 'ft', 'mm', 'cm', 'm'] : ['mm', 'cm', 'm', 'in', 'ft']) if (k !== s) out.push(k);
  if (onSheet) out.push('pt');
  return out;
}

const DECADE = [1, 2, 5];
const BIN = [1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2];

/** The number of decimals needed to print `step` exactly (0 to 10). */
export function decimalsFor(step) {
  const s = Math.abs(step);
  if (!(s > 0)) return 0;
  for (let d = 0; d <= 10; d++) { const x = s * 10 ** d; if (Math.abs(x - Math.round(x)) < 1e-7 * Math.max(1, x)) return d; }
  return 10;
}

/** The first of 1, 2, 5 x 10^n (and, for inches, the fractions 1/64 … 1/2) at least `min` ruler units wide. */
export function niceStep(min, fraction = false) {
  if (!(min > 0)) return 1;
  if (fraction && min <= 0.5) return BIN.find((b) => b >= min) ?? 0.5;
  const p = 10 ** Math.floor(Math.log10(min));
  for (const k of [1, 2, 5, 10]) if (k * p >= min * (1 - 1e-12)) return k * p;
  return 10 * p;
}

const mantissa = (s) => { const p = 10 ** Math.floor(Math.log10(s)); return Math.round(s / p); };

/** The parts a labeled step is cut in: [count of small ticks per step, which small tick is the half tick or 0]. */
function cutsFor(step, fraction) {
  if (fraction && step <= 0.5 + 1e-12) return [2, 1];                 // inch fractions: halves
  if (fraction && step <= 1 + 1e-12) return [8, 4];                    // an inch: eighths, half at 4
  const m = mantissa(step);
  if (m === 1) return [10, 5];
  if (m === 2) return [4, 2];
  return [5, 0];                                                       // 5: fifths
}

export function formatValue(v, { step = 1, unit = 'unit', fraction = false } = {}) {
  if (Math.abs(v) < step * 1e-9) return '0';
  if (fraction && unitKey(unit) === 'in' && step < 1 - 1e-9) {
    const den = 64, n = Math.round(Math.abs(v) * den);
    if (Math.abs(Math.abs(v) * den - n) < 1e-6) {
      const sign = v < 0 ? '-' : '', whole = Math.floor(n / den); let num = n % den, d = den;
      while (num && num % 2 === 0) { num /= 2; d /= 2; }
      if (!num) return sign + whole;
      return sign + (whole ? whole + ' ' : '') + num + '/' + d;
    }
  }
  const dec = decimalsFor(step);
  const t = v.toFixed(Math.min(10, dec));
  return t === '-0' ? '0' : t.replace(/^-0(\.0+)?$/, '0');
}

/**
 * Ticks for the range [min, max]. A labeled step is at least `minLabelPx` apart; small ticks are cut from it and dropped when
 * closer than `minTickPx`. At most about 600 ticks come back, whatever the range.
 */
export function rulerTicks({ min, max, ppu, unit = 'unit', fraction = false, minLabelPx = 64, minTickPx = 6 } = {}) {
  if (!(ppu > 0) || !Number.isFinite(min) || !Number.isFinite(max) || max <= min) return { step: 1, sub: 1, decimals: 0, ticks: [] };
  const frac = !!fraction && unitKey(unit) === 'in';
  const step = niceStep(minLabelPx / ppu, frac);
  let [cuts, halfAt] = cutsFor(step, frac);
  while (cuts > 1 && (step / cuts) * ppu < minTickPx) { cuts = cuts === 8 ? 4 : cuts === 10 ? 5 : cuts === 4 ? 2 : cuts === 5 ? 1 : cuts === 2 ? 1 : 1; halfAt = cuts === 4 ? 2 : cuts === 2 ? 1 : cuts === 10 ? 5 : 0; }
  const sub = step / cuts;
  const k0 = Math.floor(min / sub), k1 = Math.ceil(max / sub);
  const ticks = [];
  if (k1 - k0 > 4000) return { step, sub, decimals: decimalsFor(step), ticks };
  for (let k = k0; k <= k1; k++) {
    const v = k * sub, i = ((k % cuts) + cuts) % cuts;
    if (i === 0) ticks.push({ v, level: 0, label: formatValue(Math.round(v / step) * step, { step, unit, fraction: frac }) });
    else ticks.push({ v, level: halfAt && i === halfAt ? 1 : 2 });
  }
  return { step, sub, decimals: decimalsFor(step), ticks };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * units.js — reading and writing part values for interchange files (0.12 CL.7). DOM-free, no imports.
 *
 * Our sheets keep values in the SPICE style: suffixes are case-blind, `m` is milli and `meg` is mega (so `1M` is one milli-unit, as in every SPICE).
 * Two dialects come in:
 *   'spice'  the style of a SPICE schematic's value field: the same rules as ours. `µ` is micro, trailing unit letters (`5V`, `10pF`) are allowed.
 *   'eda'    the style of a PCB schematic's value field: case matters, `M` is mega, `m` is milli, `k` and `K` are kilo, `R` or `Ω` stands for the unit
 *            or the decimal point (`4R7`, `10R`, `4k7`), `Meg` is mega.
 * normValue(text, dialect) → { text, ok }: text in our style; ok false when it is not a plain number (an expression, a name). The text is kept either way.
 * toDialect(text, dialect) writes our style out: for 'eda' every mega is written `Meg` and every milli `m`, so no reader can take one for the other.
 */
const NUM = '([+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?)';
const SUFFIX = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, mil: 25.4e-6 };

/** The number a value string means, or NaN. Same rule as lib/em parseValue (a duplicate here keeps this folder free of imports). */
export function valueOf(text) {
  const m = new RegExp('^' + NUM + '\\s*([a-zA-Z]*)$', 'i').exec(String(text ?? '').trim().replace(/[µμ]/g, 'u'));
  if (!m) return NaN;
  const base = +m[1], tail = m[2].toLowerCase();
  if (!tail) return base;
  for (const k of ['meg', 'mil']) if (tail.startsWith(k)) return base * SUFFIX[k];
  const c = tail[0];
  return Object.hasOwn(SUFFIX, c) && c !== 'm' ? base * SUFFIX[c] : c === 'm' ? base * 1e-3 : base;   // unknown letters are the unit (V, A, F, H)
}

export function normValue(text, dialect = 'spice') {
  let s = String(text ?? '').trim().replace(/[µμ]/g, 'u').replace(/\s+/g, '');
  if (dialect === 'eda') s = s.replace(/(?:Ω|ohms?)$/i, '');
  // 4k7, 2u2, 4R7 -> 4.7k, 2.2u, 4.7
  s = s.replace(/^(\d+)(R|meg|[pnumkgtfMGTK])(\d+)$/i, (m, a, b, c) => a + '.' + c + (/^r$/i.test(b) ? '' : b));
  if (dialect === 'eda') {
    s = s.replace(/^(\d+\.?\d*|\.\d+)R$/, '$1');
    s = s.replace(new RegExp('^' + NUM + 'M(?![a-zA-Z])', ''), '$1meg').replace(new RegExp('^' + NUM + 'M(?=[a-df-zA-DF-Z])', ''), '$1meg');   // M alone (or M then a unit letter that is not "eg")
  }
  return { text: s, ok: Number.isFinite(valueOf(s)) };
}

export function toDialect(text, dialect = 'spice') {
  const s = String(text ?? '').trim();
  if (dialect !== 'eda') return s.replace(/[µμ]/g, 'u');
  return s.replace(new RegExp('^' + NUM + '(meg)', 'i'), '$1Meg').replace(new RegExp('^' + NUM + '(m)(?!eg|il)', 'i'), '$1m').replace(new RegExp('^' + NUM + '(K)', ''), '$1k').replace(/[µμ]/g, 'u');
}

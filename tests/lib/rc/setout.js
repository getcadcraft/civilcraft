/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — rule codes and refusal codes only; the app words them (rc.rule.*) */
/**
 * setout.js — bars set out over a length by a rule (cc-rc, 0.14 MW.586). No DOM, no words: refusals are codes.
 *
 *   cleanRule(x)                       → rule | null     null = today's way (fewest bars, spacing no more than s, at least 2)
 *   setOut(rule, { length, s, db, min })
 *        → { ok: true, n, spacing, pos: [mm from the start], rule } | { ok: false, code, vars }
 *   rule = { k: 'fixed', n }          n bars evenly from the first to the last position
 *        | { k: 'max' }              fewest bars with spacing no more than s (the default; also the rule when none is written)
 *        | { k: 'nAt', n }           n bars at s from the start; refused ('no-fit') when they do not fit in the length
 *        | { k: 'clear', g }         most bars with the clear gap at least g (bar diameter db); n ≥ 1
 *   length = distance between the first and last bar centres (mm); s the typed spacing; min the fewest bars allowed (mats 2).
 *   Refusal codes: 'rule' (unreadable), 'length' (negative length), 'few' (fewer than min), 'no-fit', 'no-gap' (gap does not fit two bars).
 */
const EPS = 1e-9;
const KEYS = ['fixed', 'max', 'nAt', 'clear'];

export function cleanRule(x) {
  if (!x || typeof x !== 'object' || !KEYS.includes(x.k) || x.k === 'max') return null;
  if (x.k === 'clear') { const g = Number(x.g); return Number.isFinite(g) && g >= 0 && g <= 500 ? { k: 'clear', g } : null; }
  const n = Math.round(Number(x.n));
  return Number.isFinite(n) && n >= 1 && n <= 500 ? { k: x.k, n } : null;
}

const even = (n, length) => (n === 1 ? [length / 2] : Array.from({ length: n }, (_, i) => length * i / (n - 1)));

export function setOut(rule, { length, s, db = 0, min = 1 } = {}) {
  const r = cleanRule(rule) || { k: 'max' };
  if (!Number.isFinite(length) || length < 0) return { ok: false, code: 'length', vars: { length } };
  let n;
  if (r.k === 'max') {
    if (!(s > 0)) return { ok: false, code: 'rule', vars: {} };
    n = Math.max(min, 2, Math.ceil(length / s - EPS) + 1);
  } else if (r.k === 'fixed') n = r.n;
  else if (r.k === 'nAt') {
    if (!(s > 0)) return { ok: false, code: 'rule', vars: {} };
    if ((r.n - 1) * s > length + 1e-6) return { ok: false, code: 'no-fit', vars: { n: r.n, s, length, fit: Math.floor(length / s + 1e-9) + 1 } };
    if (r.n < min) return { ok: false, code: 'few', vars: { n: r.n, min } };
    return { ok: true, n: r.n, spacing: r.n > 1 ? s : 0, pos: Array.from({ length: r.n }, (_, i) => i * s), rule: r };
  } else {
    const pitch = r.g + db;
    n = pitch > 0 ? Math.floor(length / pitch + 1e-9) + 1 : 2;
    if (n < 2 && min >= 2) return { ok: false, code: 'no-gap', vars: { g: r.g, db, length } };
  }
  if (n < min) return { ok: false, code: 'few', vars: { n, min } };
  return { ok: true, n, spacing: n > 1 ? length / (n - 1) : 0, pos: even(n, length), rule: r };
}

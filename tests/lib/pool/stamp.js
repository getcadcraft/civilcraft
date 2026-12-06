/* SPDX-License-Identifier: Apache-2.0 */
/**
 * stamp.js — when a pool file was made and from which figures (FX.815). Host-free. The CSV, the calculation page and the IFC all carry the same
 * three things, so an older file on disk can be told from a newer one: the date and time (UTC, written as such), the spec in force, and the
 * figure set (the key inputs in words, plus a short code that changes when any figure of the pool or the spec choice changes).
 */

/** "2026-12-03 14:05 UTC" — always UTC, always said. */
export function madeAt(date = new Date()) {
  const d = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

/** A short code (8 hex digits) of every figure the pool was designed from: same figures, same code. */
export function figureCode(result) {
  const s = JSON.stringify({ d: result.design, s: result.spec ? result.spec.id || result.spec.name : '' });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** The key inputs in one line (millimetres, as the engine holds them). */
export function keyInputs(result) {
  const d = result.design, c = result.circ, f = (v) => String(Number(Number(v).toFixed(2)));
  const size = d.shape === 'free' || !(d.length > 0) ? '' : d.length + ' x ' + d.width + ' mm, ';
  return d.kind + ', ' + d.shape + ', ' + size + 'depth ' + d.depthShallow + (d.depthDeep !== d.depthShallow ? ' / ' + d.depthDeep : '') + ' mm, ' + f(c.volume) + ' m3, ' + f(c.flow) + ' m3/h';
}

/** { at, code, inputs } for one result; opts.date overrides "now" (the tests). */
export function stampFor(result, opts = {}) {
  return { at: madeAt(opts.date), code: figureCode(result), inputs: keyInputs(result) };
}

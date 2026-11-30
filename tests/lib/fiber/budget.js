/* SPDX-License-Identifier: Apache-2.0 */
/**
 * budget.js — the optical loss budget of a link against its transceiver's power budget (0.12 EC.3). DOM-free, decibels throughout.
 *
 *   link loss      A = α · L + αs · x + αc · y + Σ splitters + other         (ITU-T G.652 Appendix I, equation I-1, with the splitters added)
 *                  α dB/km, L km, x splices of αs dB, y connector pairs of αc dB
 *   power budget   PB = lowest launch power − receiver sensitivity − penalties                        (dBm − dBm = dB)
 *   margin         M = PB − A − your safety margin      the link works on paper when M ≥ 0
 *   overload       highest launch power − lowest link loss ≤ the receiver's highest input, or the receiver is overdriven (fit an attenuator)
 *                  the lowest link loss counted is each splitter at its lowest insertion loss plus `minOther` (yours; 0 when not given):
 *                  fiber, splices and connectors are counted as losing nothing, the cautious side for this check
 *   against a loss class instead of a transceiver: lowest loss of the class ≤ A + margin ≤ highest loss of the class
 * A splitter of N ways: your own figure, or the highest / lowest insertion loss from the table, or the ideal split 10 · log10(N).
 *
 *   splitterLoss(n, how) → dB | null       linkLoss(link) → { fiber, splices, connectors, splitters, other, total, min }
 *   budget(link) → { ok, errors, loss, powerBudget, margin, pass, overload: { atReceiver, limit, pass, attenuator }, cites }
 */
import { SPLITTER, CLASSES, PRESETS } from './data.js';

const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
const fin = (v) => Number.isFinite(num(v));
const nn = (v) => (fin(v) && num(v) >= 0 ? num(v) : 0);

export function splitterLoss(n, how = 'max') {
  const N = Math.round(num(n));
  if (!(N >= 2)) return null;
  if (how === 'ideal') return 10 * Math.log10(N);
  const row = SPLITTER[N];
  return row ? row[how === 'min' ? 0 : 1] : null;
}

/** link = { lengthKm, att, splices, spliceLoss, connectors, connectorLoss, splitters: [{ ways, loss (own, optional) }], other } */
export function linkLoss(link = {}) {
  const fiber = nn(link.lengthKm) * nn(link.att), splices = nn(link.splices) * nn(link.spliceLoss), connectors = nn(link.connectors) * nn(link.connectorLoss);
  let splitters = 0, min = 0;
  const missing = [];
  let table = false;
  for (const s of link.splitters || []) {
    if (fin(s.loss) && num(s.loss) >= 0 && s.loss !== '') { splitters += num(s.loss); min += num(s.loss); continue; }
    const hi = splitterLoss(s.ways, 'max'), lo = splitterLoss(s.ways, 'min');
    if (hi === null) { missing.push(s.ways); continue; }
    splitters += hi; min += lo; table = true;
  }
  const other = nn(link.other);
  return { fiber, splices, connectors, splitters, other, total: fiber + splices + connectors + splitters + other, min: min + nn(link.minOther), missing, splitterTable: table };
}

export function budget(link = {}) {
  const errors = [], cites = new Set(['method']);
  const L = linkLoss(link);
  for (const w of L.missing) errors.push({ code: 'splitter', ways: w });
  if (L.splitterTable) cites.add('g671p');
  for (const c of (PRESETS[link.preset] || {}).cites || []) cites.add(c);
  const margin = nn(link.margin);
  const out = { name: String(link.name || ''), ...L, safety: margin, need: L.total + margin };
  const cls = CLASSES[link.cls];
  if (cls) {
    cites.add(cls[2]);
    const pass = out.need <= cls[1] + 1e-9, low = L.total >= cls[0] - 1e-9;
    return { ok: !errors.length, errors, ...out, mode: 'class', cls: link.cls, classMin: cls[0], classMax: cls[1], powerBudget: cls[1], margin: cls[1] - out.need, pass: errors.length ? null : pass,
      overload: { atReceiver: null, limit: null, pass: low, attenuator: low ? 0 : cls[0] - L.total, minLoss: L.total }, cites: [...cites] };
  }
  if (!fin(link.txMin) || !fin(link.rxSens)) { errors.push({ code: 'transceiver' }); return { ok: false, errors, ...out, mode: 'transceiver', powerBudget: null, margin: null, pass: null, overload: null, cites: [...cites] }; }
  const pb = num(link.txMin) - num(link.rxSens) - nn(link.penalty);
  const m = pb - out.need;
  let overload = null;
  if (fin(link.txMax) && fin(link.rxMax)) { const at = num(link.txMax) - L.min; overload = { atReceiver: at, limit: num(link.rxMax), pass: at <= num(link.rxMax) + 1e-9, attenuator: Math.max(0, at - num(link.rxMax)), minLoss: L.min }; }
  return { ok: !errors.length, errors, ...out, mode: 'transceiver', powerBudget: pb, margin: m, pass: errors.length ? null : m >= -1e-9, overload, cites: [...cites] };
}

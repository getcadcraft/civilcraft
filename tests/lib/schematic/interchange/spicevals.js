/* SPDX-License-Identifier: Apache-2.0 */
/**
 * spicevals.js — SPICE-style value text shared by both file readers/writers (0.12 CL.7): source values (DC, AC, PULSE, SINE), .model cards, .param substitution,
 * .tran / .ac / .op cards. DOM-free. The card syntax is the public SPICE input language (SPICE3f user's manual, ch. 2-4); nothing is taken from any program's source.
 */
import { normValue, valueOf } from './units.js';
import { MODEL_MAP, MODEL_KIND } from './symbols.js';

const words = (s) => String(s).replace(/[(),]/g, ' ').trim().split(/\s+/).filter(Boolean);
const fmt = (x) => String(Number(x.toPrecision(12)));
export { valueOf, normValue };

/** .param name=value cards (numbers only) → { name: 'text' } and substitution of {name} (and {number}) in a value text. */
export function readParams(cards) {
  const p = {};
  for (const c of cards) { const m = /^\.param\s+(.*)$/i.exec(c.trim()); if (!m) continue; for (const kv of m[1].matchAll(/([A-Za-z_]\w*)\s*=\s*([^\s=]+)/g)) if (Number.isFinite(valueOf(normValue(kv[2]).text))) p[kv[1].toLowerCase()] = kv[2]; }
  return p;
}
export function substitute(text, params) {
  let used = false;
  const out = String(text).replace(/\{\s*([^}]*?)\s*\}/g, (all, inner) => { const k = inner.toLowerCase(); if (Object.hasOwn(params, k)) { used = true; return params[k]; } return all; });
  return { text: out, used };
}

/**
 * A source's value text(s) → { type, values, notes[] }. type is our part type (V, VAC, VPULSE, I). `texts` are the value fields in order (Value, Value2, extra).
 * notes are plain facts the caller lists: { why, text }.
 */
export function parseSource(isCurrent, texts, dialect = 'spice') {
  const text = texts.filter((t) => t !== undefined && t !== null && String(t).trim() !== '').join(' ').trim();
  const out = { type: isCurrent ? 'I' : 'V', values: { dc: '0', ac: '0' }, notes: [] };
  const num = (s, d) => { if (s === undefined || s === '') return d; const n = normValue(s, dialect); if (!n.ok) out.notes.push({ why: 'badvalue', text: s }); return n.text; };
  const m = /\b(pulse|sine|sin|pwl|exp|sffm|am)\s*\(([^)]*)\)/i.exec(text), kind = m ? m[1].toLowerCase() : '';
  let rest = m ? text.replace(m[0], ' ') : text;
  for (const r of rest.matchAll(/\b(rser|cpar|rpar|lser)\s*=\s*\S+/gi)) out.notes.push({ why: 'sourceextra', text: r[0] });
  rest = rest.replace(/\b(rser|cpar|rpar|lser)\s*=\s*\S+/gi, ' ');
  const mdc = /\bdc\s+(\S+)/i.exec(rest), mac = /\bac\s+(\S+)/i.exec(rest);
  let dc = mdc ? mdc[1] : undefined;
  if (dc === undefined) { const f = words(rest)[0]; if (f && /^[+-]?[\d.{]/.test(f)) dc = f; }
  if (dc !== undefined) out.values.dc = num(dc, '0');
  const ac = mac ? num(mac[1], '0') : '0';
  const args = m ? words(m[2]) : [];
  if (!isCurrent && (kind === 'sine' || kind === 'sin')) {
    out.type = 'VAC';
    out.values = { off: num(args[0], '0'), amp: num(args[1], '1'), freq: args[2] === undefined ? '1k' : num(args[2], '1k') };
    if (args[2] === undefined) out.notes.push({ why: 'nofreq', text: m[0] });
    if (args.slice(3).some((a) => valueOf(normValue(a, dialect).text) !== 0)) out.notes.push({ why: 'sinextra', text: m[0] });
    if (ac !== '0' && valueOf(ac) !== valueOf(out.values.amp)) out.notes.push({ why: 'acdiffers', text: 'AC ' + ac });
  } else if (!isCurrent && kind === 'pulse') {
    out.type = 'VPULSE';
    const per = args[6] === undefined ? undefined : num(args[6]);
    out.values = { v1: num(args[0], '0'), v2: num(args[1], '5'), td: num(args[2], '0'), tr: args[3] === undefined || valueOf(args[3]) === 0 ? '1n' : num(args[3]), tf: args[4] === undefined || valueOf(args[4]) === 0 ? '1n' : num(args[4]), pw: num(args[5], per === undefined ? '1m' : fmt(valueOf(per) / 2)), per: per === undefined ? '2m' : per, ac };
    if (args[6] === undefined) out.notes.push({ why: 'pulseshort', text: m[0] });
    if (args.length > 7 && valueOf(normValue(args[7], dialect).text) > 0) out.notes.push({ why: 'pulsecycles', text: m[0] });
    if (['tr', 'tf'].some((k, i) => args[3 + i] !== undefined && valueOf(args[3 + i]) === 0)) out.notes.push({ why: 'pulsezero', text: m[0] });
  } else {
    if (kind) out.notes.push({ why: 'waveform', text: m[0] });
    out.values.ac = ac;
  }
  return out;
}

/** Our source part → value texts [Value, Value2]. */
export function writeSource(type, v) {
  const ac = v.ac !== undefined && valueOf(v.ac) !== 0 && v.ac !== '' ? 'AC ' + v.ac : '';
  if (type === 'VAC') return [`SINE(${v.off} ${v.amp} ${v.freq})`, ''];
  if (type === 'VPULSE') return [`PULSE(${v.v1} ${v.v2} ${v.td} ${v.tr} ${v.tf} ${v.pw} ${v.per})`, ac];
  return [String(v.dc), ac];
}

/** `.model NAME TYPE(k=v ...)` cards → { lowercase name: { name, kind (upper), params: {k: v}, card } }. */
export function readModels(cards) {
  const out = {};
  for (const c of cards) {
    const m = /^\.model\s+(\S+)\s+([A-Za-z]\w*)\s*\(?([^)]*)\)?/i.exec(c.trim());
    if (!m) continue;
    const params = {};
    for (const kv of m[3].matchAll(/([A-Za-z_]\w*)\s*=\s*([^\s=]+)/g)) params[kv[1].toLowerCase()] = kv[2];
    out[m[1].toLowerCase()] = { name: m[1], kind: m[2].toUpperCase(), params, card: c };
  }
  return out;
}

/** Apply a model's parameters onto a part's values; returns the parameters it could not carry. */
export function applyModel(type, model, values) {
  const map = MODEL_MAP[MODEL_KIND[type]] || {}, left = [];
  for (const [k, raw] of Object.entries(model.params)) {
    if (k === 'level') { if (valueOf(raw) !== 1 && MODEL_KIND[type] === 'M') left.push(k + '=' + raw); continue; }
    if (!Object.hasOwn(map, k)) { left.push(k + '=' + raw); continue; }
    const n = normValue(raw);
    if (!n.ok) { left.push(k + '=' + raw); continue; }
    values[map[k]] = n.text;
  }
  return left;
}

/** `.tran` / `.ac` / `.op` card → { type, ... } in the shape of the panel inputs, or null. */
export function readAnalysis(card) {
  const w = words(card.trim()), cmd = (w[0] || '').toLowerCase();
  const n = (s) => (s === undefined ? NaN : valueOf(normValue(s).text));
  if (cmd === '.op') return { type: 'op' };
  if (cmd === '.tran') {
    const a = w.slice(1).filter((x) => !/^(startup|uic|steady|nodiscard|\w+=)/i.test(x)), vals = a.map(n);
    // ".tran Tstop" or ".tran Tstep Tstop [Tstart [Tmax]]"
    const tstop = vals.length === 1 ? vals[0] : vals[1], tmax = vals[3], tstep = vals.length === 1 ? vals[0] / 200 : (tmax > 0 ? tmax : vals[0] > 0 ? vals[0] : vals[1] / 200);
    return Number.isFinite(tstop) && tstop > 0 ? { type: 'tran', tstop: fmt(tstop), tstep: fmt(tstep > 0 ? Math.min(tstep, tstop / 20) : tstop / 200) } : null;
  }
  if (cmd === '.ac' && /^dec$/i.test(w[1] || '')) {
    const [pd, f1, f2] = w.slice(2).map(n);
    return pd > 0 && f1 > 0 && f2 > f1 ? { type: 'ac', perDecade: fmt(pd), fstart: fmt(f1), fstop: fmt(f2) } : null;
  }
  return null;
}
export const analysisCard = (a) => (a.type === 'op' ? '.op' : a.type === 'tran' ? `.tran 0 ${a.tstop} 0 ${a.tstep}` : a.type === 'ac' ? `.ac dec ${a.perDecade} ${a.fstart} ${a.fstop}` : '');

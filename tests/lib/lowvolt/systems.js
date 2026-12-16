/* SPDX-License-Identifier: Apache-2.0 */
/**
 * systems.js — the project's distribution systems and allowed wire types (DOM-free). Every board takes its system from this list and a circuit
 * takes its board's; a cable may name one of the wire types, which fixes its conductor, insulation and allowed sizes.
 *
 *   system    { id, name ('' = written from the figures), phases (1 | 3), voltsLN, voltsLL (null = a single voltage), wires, earthing 'TN' | 'TT', from ('' own | 'supply' | pack id), clause, read }
 *   wireType  { id, name, material 'cu' | 'al', insulation 'pvc' | 'xlpe', sizes: [size label], from, clause, read }
 */
import { sizeMm2, parseSize } from '../elecx/sizes.js';

const str = (v, n = 120) => (v === null || v === undefined ? '' : String(v).slice(0, n));
const pos = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const SQ3 = Math.sqrt(3);
const read = (v) => (['none', 'secondary', 'standard'].includes(v) ? v : '');

export function cleanSystem(s0, i = 0) {
  const s = s0 && typeof s0 === 'object' ? s0 : {};
  const phases = Number(s.phases) === 1 ? 1 : 3;
  let ln = pos(s.voltsLN, null), ll = pos(s.voltsLL, null);
  if (phases === 3) { if (!ll) ll = ln ? ln * SQ3 : 400; if (!ln) ln = ll / SQ3; } else { if (!ln) ln = ll ? ll / 2 : 230; if (ll && ll <= ln) ll = null; }
  return { id: str(s.id, 60) || 'sys-' + (i + 1), name: str(s.name, 80), phases, voltsLN: ln, voltsLL: ll, wires: Math.round(pos(s.wires, phases === 3 ? 4 : ll ? 3 : 2)), earthing: s.earthing === 'TT' ? 'TT' : 'TN', from: str(s.from, 40), clause: str(s.clause, 160), read: read(s.read) };
}
/** The voltage the supply is stated with: line to line for three phases, line to neutral for one. */
export const supplyVolts = (sys) => (sys.phases === 3 ? sys.voltsLL : sys.voltsLN);
export const systemFits = (sys, src) => !!sys && sys.phases === src.phases && sys.earthing === src.earthing && Math.abs(supplyVolts(sys) - src.volts) < 0.5;

/** The system's words: "208Y/120 V three phase", "120/240 V single phase". t(key, vars) → text. */
export function systemName(sys, t) {
  if (!sys) return '';
  if (sys.name) return sys.name;
  const v = (x) => String(Math.round(x * 10) / 10);
  if (sys.phases === 3) {
    const wye = Math.abs(sys.voltsLN - Math.round(sys.voltsLN)) < 1e-6;
    return t(wye ? 'lowvolt.sys.name.3y' : 'lowvolt.sys.name.3', { ll: v(sys.voltsLL), ln: v(sys.voltsLN) });
  }
  return t(sys.voltsLL ? 'lowvolt.sys.name.1s' : 'lowvolt.sys.name.1', { ln: v(sys.voltsLN), ll: sys.voltsLL ? v(sys.voltsLL) : '' });
}

export function cleanWireType(w0, i = 0) {
  const w = w0 && typeof w0 === 'object' ? w0 : {};
  const sizes = [];
  for (const x of Array.isArray(w.sizes) ? w.sizes : String(w.sizes || '').split(/[,;\n]/)) {
    const p = parseSize(x);
    if (p && !sizes.some((y) => Math.abs(sizeMm2(y) - p.mm2) < 1e-9)) sizes.push(p.label);
  }
  sizes.sort((a, b) => sizeMm2(a) - sizeMm2(b));
  return { id: str(w.id, 60) || 'wire-' + (i + 1), name: str(w.name, 80) || 'Wire', material: w.material === 'al' ? 'al' : 'cu', insulation: w.insulation === 'xlpe' ? 'xlpe' : 'pvc', sizes: sizes.slice(0, 80), from: str(w.from, 40), clause: str(w.clause, 160), read: read(w.read) };
}
/** The allowed size a typed cross-section is (within 0.5 %: 3.31 mm² is 12 AWG), or null. */
export function allowedSize(wireType, mm2) {
  for (const label of wireType.sizes) { const a = sizeMm2(label); if (Math.abs(a - mm2) <= 0.005 * a) return { label, mm2: a }; }
  return null;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * outofdate.js: "is the 3D older than the diagram?" and "which diagram parts did 3D leave out, and why?" (FX.811). Host-free, no DOM.
 *   circuitSig(circuit)             -> 8 hex: a signature of what 3D uses of a circuit (part ids, types, ports, parameters, nets, medium); order does not matter
 *   diagramChange(sentSig, nowSig)  -> { known, changed }   (a missing signature is "not known": never a false alarm)
 *   unplacedParts(circuit)          -> [{ id, type, reason }]  parts that 3D will not place; reason 'shaft' (only a shaft port, nothing for a hose to join) or 'noports'
 */
import { isShaftPort } from './source.js';

const portName = (x) => (typeof x === 'string' ? x : x && x.name);
const portsOf = (p) => (Array.isArray(p.ports) ? p.ports : []).map(portName).filter(Boolean);

const stable = (v) => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
};

export function circuitSig(circuit) {
  const c = circuit || {};
  const parts = (c.parts || []).map((p) => ({ id: String(p.id), type: String(p.type || ''), ports: portsOf(p).sort(), params: p.params && typeof p.params === 'object' ? p.params : {} })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const nets = (c.nets || []).map((n) => ({ id: String(n.id), ports: (n.ports || []).map(String).sort() })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const s = stable({ parts, nets, medium: (c.medium && c.medium.kind) || 'oil' });
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export function diagramChange(sentSig, nowSig) {
  if (!sentSig || !nowSig) return { known: false, changed: false };
  return { known: true, changed: sentSig !== nowSig };
}

export function unplacedParts(circuit) {
  const out = [];
  for (const p of (circuit && circuit.parts) || []) {
    const ports = portsOf(p);
    if (!ports.length) out.push({ id: p.id, type: p.type || '', reason: 'noports' });
    else if (ports.every((n) => isShaftPort(p.type, n))) out.push({ id: p.id, type: p.type || '', reason: 'shaft' });
  }
  return out;
}

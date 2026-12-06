/* SPDX-License-Identifier: Apache-2.0 */
/**
 * source.js — read a fluid power circuit for the 3D side (FX.766 phase 1). Reads only the v1 JSON fields
 * format, version, medium.kind, parts[].id/type/params/ports, nets[].id/ports. Does NOT import lib/fluidpower.
 *
 *   readCircuit(raw)  raw = object | JSON text; a plain v1 circuit or the link wrapper
 *                     { format: "cadcraft-fluidpower-link", version: 1, circuit, source: { app, file }, sentAt, results?: { netMax: { net: Pa } } }
 *   → { ok, circuit: { id, hash, medium, parts: [{ id, type, ports: [name], params }], nets: [{ id, ports: ["P.port"] }], fluidNets: [id],
 *                      portNet: { "P.port": netId }, link: null | { source, sentAt, netMax } }, problems }
 *   circuitHash(circuit) → 16 hex (topology: sorted parts + ports + nets; not params)
 *   expectedSegments(circuit) → [{ net, from, to }]   one chain per fluid net in port order (what "Hoses for all nets" makes)
 */
import { problem } from './words.js';

/** Which ports are shafts, not fluid (no hose). One table: an FX.760 change is a one-line fix here. */
export const SHAFT_PORTS = { primemover: ['M'], pump: ['M'], motor: ['M'] };
export const isShaftPort = (type, port) => (SHAFT_PORTS[type] || []).includes(port);
const ID_RE = /^[A-Za-z0-9_-]+$/;

/** FNV-1a 64-bit over text (BigInt, exact) → 16 hex. */
export function fnv64(text) {
  let h = 0xcbf29ce484222325n;
  const P = 0x100000001b3n, M = 0xffffffffffffffffn;
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) { h ^= BigInt(b); h = (h * P) & M; }
  return h.toString(16).padStart(16, '0');
}

const portNames = (p) => (Array.isArray(p.ports) ? p.ports : []).map((x) => (typeof x === 'string' ? x : x && x.name)).filter(Boolean);

export function circuitHash(circuit) {
  const parts = [...circuit.parts].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => p.id + ':' + p.type + ':' + [...p.ports].sort().join(','));
  const nets = [...circuit.nets].sort((a, b) => (a.id < b.id ? -1 : 1)).map((n) => n.id + '=' + [...n.ports].sort().join(','));
  return fnv64(parts.join(';') + '|' + nets.join(';'));
}

export function readCircuit(raw) {
  const problems = [];
  const fail = (code, vars = {}) => { problems.push(problem('source.' + code, 'error', vars)); return { ok: false, circuit: null, problems }; };
  let obj = raw, link = null;
  if (typeof raw === 'string') { try { obj = JSON.parse(raw); } catch { return fail('badJson'); } }
  if (!obj || typeof obj !== 'object') return fail('notCircuit');
  if (obj.format === 'cadcraft-fluidpower-link' && obj.version === 1 && obj.circuit) {
    link = { source: obj.source || null, sentAt: obj.sentAt || null, netMax: (obj.results && obj.results.netMax) || null, sig: typeof obj.sig === 'string' ? obj.sig : null };
    obj = obj.circuit;
  }
  if (!obj || obj.format !== 'cadcraft-fluidpower' || obj.version !== 1 || !Array.isArray(obj.parts) || !Array.isArray(obj.nets)) return fail('notCircuit');

  const parts = [], seen = new Set();
  for (const p of obj.parts) {
    const id = p && p.id;
    if (typeof id !== 'string' || !ID_RE.test(id)) { problems.push(problem('source.badId', 'error', { id: String(id) })); continue; }
    if (seen.has(id)) { problems.push(problem('source.dupPart', 'error', { id })); continue; }
    seen.add(id);
    parts.push({ id, type: String(p.type || ''), ports: portNames(p), params: p.params && typeof p.params === 'object' ? { ...p.params } : {} });
  }
  const byId = new Map(parts.map((p) => [p.id, p]));
  const nets = [], netSeen = new Set(), portNet = {};
  for (const n of obj.nets) {
    const id = n && n.id;
    if (typeof id !== 'string' || !id) continue;
    if (netSeen.has(id)) { problems.push(problem('source.dupNet', 'error', { id })); continue; }
    netSeen.add(id);
    const ports = [];
    for (const ref of Array.isArray(n.ports) ? n.ports : []) {
      const [pid, port] = String(ref).split('.');
      const part = byId.get(pid);
      if (!part || !port || !part.ports.includes(port)) { problems.push(problem('source.badPort', 'error', { net: id, ref })); continue; }
      if (portNet[ref]) { problems.push(problem('source.portTwice', 'error', { ref, a: portNet[ref], b: id })); continue; }
      portNet[ref] = id; ports.push(ref);
    }
    nets.push({ id, ports });
  }
  for (const p of parts) for (const port of p.ports) if (!portNet[p.id + '.' + port] && !isShaftPort(p.type, port)) problems.push(problem('source.portLoose', 'warning', { ref: p.id + '.' + port }, [{ kind: 'part', id: p.id }]));

  const typeOf = (ref) => byId.get(ref.split('.')[0]).type;
  const fluidNets = [];
  for (const n of nets) {
    const shaft = n.ports.filter((r) => isShaftPort(typeOf(r), r.split('.')[1])).length;
    if (shaft === n.ports.length) continue;                     // a shaft net: no hose
    if (shaft > 0) problems.push(problem('source.mixedNet', 'error', { net: n.id }, [{ kind: 'net', id: n.id }]));
    else fluidNets.push(n.id);
  }
  const ok = !problems.some((p) => p.severity === 'error');
  const circuit = { id: '', hash: '', medium: { kind: (obj.medium && obj.medium.kind) || 'oil' }, parts, nets, fluidNets, portNet, link };
  circuit.hash = circuitHash(circuit);
  circuit.id = typeof obj.id === 'string' && obj.id ? obj.id : (link && link.source && link.source.file) || circuit.hash;
  return { ok, circuit, problems };
}

/** One chain per fluid net in port order: (p0,p1), (p1,p2), ... — the connections "Hoses for all nets" makes. */
export function expectedSegments(circuit) {
  const out = [];
  for (const id of circuit.fluidNets) {
    const n = circuit.nets.find((x) => x.id === id);
    for (let i = 0; i + 1 < n.ports.length; i++) out.push({ net: id, from: n.ports[i], to: n.ports[i + 1] });
  }
  return out;
}

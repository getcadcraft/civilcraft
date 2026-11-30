/* SPDX-License-Identifier: Apache-2.0 */
/**
 * circuitnet.js (0.12 CL.4) — a circuit sheet → a board netlist. Moved here from the CadCraft adapter so that it is host-independent and can be tested in Node;
 * hosts/cadcraft.js re-exports it. DOM-free. It never imports the Circuit simulation add-on: the adapter hands it plain symbols and the node of every pin.
 *
 * symbols: [{ id, tag, type, pins: [{ id }], attrs }]; nodeOf: Map 'symId.pinId' → node name ('0' is ground).
 * Footprints, pad order and bodies come from partmap.js. A source becomes a two-pin header named J<tag>. Ground symbols and junction dots are nets, not parts; meters,
 * scopes and plots are sheet-only; a type with no table entry becomes a pin header and is listed in `placeholders`.
 * → { netlist: { name, parts: [{ ref, footprint, value, part?, type }], nets: [{ name, pins }] }, left: [tags of parts not put on the board], placeholders: [refs], unconnected: [refs of parts with a pin on no net] }
 */
import { partEntry } from './partmap.js';
import { standardLibrary } from './footlib.js';

/**
 * The supply rule of Build the board (0.12 finish). The schematic symbols of op-amps and gates have no supply pins, so their supply pads would sit on no net.
 * Stated rule: when the sheet has a net named for a positive supply (VCC, VDD, V+, VPLUS or +<number>V such as +5V and +3V3), exactly one such net, every chip's positive
 * supply pad is put on it; a chip's ground pad goes to the ground net (GND or 0); an op-amp's negative pad goes to the one net named VEE, V-, VMINUS or -<number>V when there
 * is exactly one, else to ground (single supply). Nothing is invented: with no such net, or two positive ones, the pad stays on no net and is listed in `supply.open`;
 * a chip whose supply pads are not known (flip-flop, counter, display, or a picked package without a pad table) is listed in `supply.unknown`.
 */
export const POSITIVE_SUPPLY = /^(vcc|vdd|v\+|vplus|\+\d+(\.\d+)?v\d*)$/i, NEGATIVE_SUPPLY = /^(vee|v-|vminus|-\d+(\.\d+)?v\d*)$/i;

export function toNetlist(name, symbols, nodeOf, lib = standardLibrary()) {
  const parts = [], nets = new Map(), left = [], seen = new Set(), placeholders = [], unconnected = [], packages = [], pending = [];
  for (const s of symbols) {
    const e = partEntry(s, lib);
    if (e.virtual) { if (e.virtual !== 'net') left.push(s.tag || s.type); continue; }
    let ref = String(s.tag || '').replace(/[^A-Za-z0-9_]/g, ''); if (/^[VI]/.test(s.type)) ref = 'J' + ref;
    if (!/^[A-Za-z]/.test(ref) || seen.has(ref)) { left.push(s.tag || s.type); continue; } seen.add(ref);
    const a = s.attrs || {}, part = { ref, type: s.type, footprint: e.footprint, value: String(a.value ?? a.dc ?? s.type).slice(0, 40) };
    if (a.mpn) part.part = String(a.mpn).slice(0, 60);
    parts.push(part); if (e.placeholder) placeholders.push(ref);
    if (e.picked) packages.push({ ref, package: String(a.package).slice(0, 40), footprint: e.footprint, mapped: e.packageMapped, padsGuessed: e.padsGuessed });
    if (e.supply) pending.push({ ref, footprint: e.footprint, supply: e.supply });
    let bad = false;
    s.pins.forEach((p, i) => { const node = nodeOf.get(s.id + '.' + p.id); if (node === undefined) { bad = true; return; } const n = node === '0' ? 'GND' : String(node).replace(/[\s,*%]/g, '_').slice(0, 40); if (!nets.has(n)) nets.set(n, []); nets.get(n).push(ref + ':' + e.pads[i]); });
    if (bad) unconnected.push(ref);
  }
  // supply pads
  const names = [...nets.keys()], posNets = names.filter((n) => POSITIVE_SUPPLY.test(n)), negNets = names.filter((n) => NEGATIVE_SUPPLY.test(n));
  const pos = posNets.length === 1 ? posNets[0] : null, neg = negNets.length === 1 ? negNets[0] : null, gnd = nets.has('GND') ? 'GND' : null;
  const supply = { connected: [], open: [], unknown: [], positive: pos, negative: neg, ambiguous: posNets.length > 1 ? posNets : [] };
  for (const q of pending) {
    if (q.supply.unknown) { supply.unknown.push({ ref: q.ref, footprint: q.footprint }); continue; }
    for (const [role, pad] of [['vcc', q.supply.vcc], ['gnd', q.supply.gnd]]) {
      const target = role === 'vcc' ? pos : q.supply.negative ? (neg || gnd) : gnd;
      if (!target) { supply.open.push({ ref: q.ref, pad, role }); continue; }
      nets.get(target).push(q.ref + ':' + pad); supply.connected.push({ ref: q.ref, pad, role, net: target });
    }
  }
  return { netlist: { name: String(name || 'circuit'), parts, nets: [...nets].map(([n, pins]) => ({ name: n, pins })) }, left, placeholders, unconnected, packages, supply };
}

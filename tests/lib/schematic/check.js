/* SPDX-License-Identifier: Apache-2.0 */
/** Rule checks (rule 29: every result is a Problems-shape problem with a rule id the person can switch off). */
import { problem, splitRef } from './model.js';
import { buildNets, conductiveGroups } from './nets.js';
import { crossRefs } from './xref.js';
import { numberWires } from './number.js';
import { bom, cablePlan } from './plans.js';
import { makeMsg } from './words.js';
/* i18n-ignore-start: the English source of the keys below */
export const MESSAGES = {
  'ccsch.check.a_pin_with_nothing_on': 'A pin with nothing on it (not marked nc or optional)',
  'ccsch.check.a_net_with_one_pin': 'A net with one pin and no label',
  'ccsch.check.two_outputs_drive_one_net': 'Two outputs drive one net',
  'ccsch.check.an_input_with_no_source': 'An input with no source anywhere in its conductive group',
  'ccsch.check.two_label_names_joined_by': 'Two label names joined by wiring',
  'ccsch.check.two_devices_with_one_tag': 'Two devices with one tag',
  'ccsch.check.coil_and_contact_cross_references': 'Coil and contact cross-references',
  'ccsch.check.terminal_numbers_within_a_strip': 'Terminal numbers within a strip',
  'ccsch.check.cable_cores_used_twice': 'Cable cores used twice',
  'ccsch.check.a_wire_rated_below_the': 'A wire rated below the current its net carries',
  'ccsch.check.wire_numbers': 'Wire numbers',
  'ccsch.check.symbols_with_no_part_number': 'Symbols with no part number',
  'ccsch.check.pin_not_connected': '{tag} pin {pin} is not connected',
  'ccsch.check.net_driven_by_outputs': 'Net {net} is driven by {count} outputs: {pins}',
  'ccsch.check.pin_no_source': '{tag} pin {pin} has no source anywhere in its circuit',
  'ccsch.check.tag_on_two_devices': 'The tag {tag} is on two devices',
  'ccsch.check.strip_two_terminals_numbered': 'Strip {strip} has two terminals numbered {number}',
  'ccsch.check.terminal_no_number': 'A terminal on strip {strip} has no number',
  'ccsch.check.wire_rated_below_load': 'Wire {wire} is rated {rating} A but its net {net} carries {load} A',
};
/* i18n-ignore-end */
const msg = makeMsg(MESSAGES);

export const RULES = {
  floating: msg('ccsch.check.a_pin_with_nothing_on'),
  dangling: msg('ccsch.check.a_net_with_one_pin'),
  'driver-conflict': msg('ccsch.check.two_outputs_drive_one_net'),
  undriven: msg('ccsch.check.an_input_with_no_source'),
  'net-two-names': msg('ccsch.check.two_label_names_joined_by'),
  'dup-tag': msg('ccsch.check.two_devices_with_one_tag'),
  xref: msg('ccsch.check.coil_and_contact_cross_references'),
  terminals: msg('ccsch.check.terminal_numbers_within_a_strip'),
  cable: msg('ccsch.check.cable_cores_used_twice'),
  rating: msg('ccsch.check.a_wire_rated_below_the'),
  numbers: msg('ccsch.check.wire_numbers'),
  bom: msg('ccsch.check.symbols_with_no_part_number'),
};

/** checkSchematic(sch, {off: [ruleIds]}) → problems[]. */
export function checkSchematic(sch, opts = {}) {
  const off = new Set(opts.off || []), out = [...sch.validate()];
  const built = buildNets(sch), push = (rule, p) => { if (!off.has(rule)) out.push({ ...p, rule }); };
  if (!off.has('net-two-names')) out.push(...built.problems.map((p) => ({ ...p, rule: 'net-two-names' })));
  for (const s of sch.symbols) for (const p of s.pins) {
    const r = s.id + '.' + p.id, n = built.netOf.get(r);
    if (n.pins.length === 1 && !n.labelled && p.kind !== 'nc' && !p.optional) push('floating', problem('floating', 'warning', msg('ccsch.check.pin_not_connected', { tag: s.tag || s.id, pin: p.name || p.id }), { symbol: s.id, ref: r }));
  }
  for (const n of built.nets) {
    if (n.pins.length === 1 && !n.labelled) continue;
    const kinds = n.pins.map((r) => { const q = splitRef(r); return sch.symbol(q.sym).pins.find((x) => x.id === q.pin); });
    const drivers = n.pins.filter((r, i) => kinds[i].kind === 'out' || kinds[i].kind === 'power-out');
    if (drivers.length > 1) push('driver-conflict', problem('driver-conflict', 'error', msg('ccsch.check.net_driven_by_outputs', { net: n.name, count: drivers.length, pins: drivers.join(', ') }), { net: n.id, ref: drivers[0] }));
  }
  for (const g of conductiveGroups(sch, built)) {
    const pins = g.pins.map((r) => { const q = splitRef(r); return { r, s: sch.symbol(q.sym), p: sch.symbol(q.sym).pins.find((x) => x.id === q.pin) }; });
    const hasSource = pins.some((x) => ['out', 'power-out', 'io'].includes(x.p.kind) || x.s.role === 'source');
    if (!hasSource) for (const x of pins) if ((x.p.kind === 'in' || x.p.kind === 'power-in') && g.pins.length > 1) push('undriven', problem('undriven', 'warning', msg('ccsch.check.pin_no_source', { tag: x.s.tag || x.s.id, pin: x.p.name || x.p.id }), { symbol: x.s.id, ref: x.r }));
  }
  const tags = new Map();
  for (const s of sch.symbols) {
    if (!s.tag || s.role === 'terminal' || s.type === 'label' || s.role === 'contact-no' || s.role === 'contact-nc' || s.device) continue;
    if (tags.has(s.tag)) push('dup-tag', problem('dup-tag', 'error', msg('ccsch.check.tag_on_two_devices', { tag: s.tag }), { symbol: s.id })); else tags.set(s.tag, s.id);
  }
  for (const p of crossRefs(sch).problems) push('xref', p);
  const strips = new Map();
  for (const s of sch.symbols) if (s.role === 'terminal') {
    const k = s.strip || '', m = strips.get(k) || new Set(); strips.set(k, m);
    if (s.number && m.has(s.number)) push('terminals', problem('terminal-dup', 'error', msg('ccsch.check.strip_two_terminals_numbered', { strip: k, number: s.number }), { symbol: s.id }));
    if (s.number) m.add(s.number); else push('terminals', problem('terminal-no-number', 'warning', msg('ccsch.check.terminal_no_number', { strip: k }), { symbol: s.id }));
  }
  for (const p of cablePlan(sch, built).problems) push('cable', p);
  for (const w of sch.wires) {
    if (w.rating === undefined) continue;
    const n = built.netOf.get(w.from); if (!n) continue;
    const load = n.pins.reduce((a, r) => { const q = splitRef(r), pin = sch.symbol(q.sym).pins.find((x) => x.id === q.pin); return a + (pin.kind === 'in' || pin.kind === 'power-in' ? pin.amps || 0 : 0); }, 0);
    if (load > w.rating) push('rating', problem('wire-rating', 'error', msg('ccsch.check.wire_rated_below_load', { wire: w.id, rating: w.rating, net: n.name, load }), { wire: w.id, net: n.id, req: load, found: w.rating }));
  }
  for (const p of numberWires(sch, { built }).problems) push('numbers', p);
  for (const p of bom(sch).problems) push('bom', p);
  return out;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * extract.js — a netlist of a drawn layout's devices, in SPICE form (0.12 EC.15). DOM-free.
 *
 * What it does: finds the devices placed in the cell (cells made by the generators carry what they are and where their terminals
 * are), finds which wires join which terminals by following the conductor layers through the cuts the technology file lists
 * (tech.connect), names the nets from the labels drawn on them, and writes one plain SPICE netlist: M, R and C lines.
 * What it does not do, said in the panel as well: it does not recognise devices from raw shapes (a transistor drawn by hand, or read
 * from a GDSII file, is not found), it follows no connection through diffusion or a well (a transistor's body is the net name in its
 * device data), and it writes no parasitic resistance or capacitance. It is not a layout-versus-schematic check.
 *
 *   extractNetlist(doc, cell, tech, { title, subckt, pinNode? }) → { spice, devices: [{ ref, type, nodes, … }], nets: [{ name, named, pins }], problems: [{ code, text, severity }], stats }
 * SPICE written: a title line, comment lines (*), `Mname drain gate source body model W=<um>u L=<um>u`, `Rname a b <ohms>`,
 * `Cname a b <farads>`, `.end` (or `.subckt name pins… / .ends` with subckt: true). Node names are the labels, else n1, n2, ….
 */
import { flatten, throughBox } from './edit.js';
import { msg } from '../messages.js';

export const overlap = (a, b) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1]);
/** Same layer: joined when they overlap or share a piece of an edge (a corner alone does not join). */
export const joined = (a, b) => { const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return (w > 0 && h >= 0) || (h > 0 && w >= 0); };
export function minus(r, cutters) {
  let out = [r];
  for (const c of cutters) {
    const next = [];
    for (const p of out) {
      if (!overlap(p, c)) { next.push(p); continue; }
      if (c[1] > p[1]) next.push([p[0], p[1], p[2], c[1]]);
      if (c[3] < p[3]) next.push([p[0], c[3], p[2], p[3]]);
      const y0 = Math.max(p[1], c[1]), y1 = Math.min(p[3], c[3]);
      if (c[0] > p[0]) next.push([p[0], y0, c[0], y1]);
      if (c[2] < p[2]) next.push([c[2], y0, p[2], y1]);
    }
    out = next;
  }
  return out;
}
const spiceName = (s) => String(s).replace(/[^\w.$#\[\]<>+-]/g, '_') || 'n';
/** A number as SPICE reads it (plain digits or an exponent; no unit letters, so nothing is misread). */
export const spiceNum = (v) => { const s = String(+Number(v).toPrecision(6)); return s; };

/** The connectivity of a drawn cell (0.12 EC.15.2 shares it with the parasitic extraction, parasitic.js): the conductor pieces, which pieces are one net, and the net names from labels.
 *  → { flat, key, nodes: [{ layer, box }], byLayer: Map(layer → [node index]), root(i), touching(layer, box), named: Map(root → name), usedNames: Map(name → root), nameOf(root) } */
export function connectivity(doc, cellName, tech, P = () => {}) {
  const flat = flatten(doc, cellName), key = (n) => { const l = tech.byName.get(n); return l.gds[0] + '/' + l.gds[1]; };
  if (flat.angled) P('net.angled', msg('chip.say.draw.extract.shapes_with_an_edge_at_an', { angled: flat.angled }));
  // conductor pieces: { layer, box }, with a marker cutting its conductor (a resistor body)
  const nodes = [], byLayer = new Map();
  for (const n of tech.conductors) {
    const cutters = tech.breaks.filter((b) => b.layer === n).flatMap((b) => (flat.rects.get(key(b.by)) || []).map((r) => r.slice(0, 4)));
    const list = [];
    for (const r of flat.rects.get(key(n)) || []) for (const p of cutters.length ? minus(r.slice(0, 4), cutters) : [r.slice(0, 4)]) { list.push(nodes.length); nodes.push({ layer: n, box: p }); }
    byLayer.set(n, list);
  }
  const parent = Int32Array.from(nodes, (_, i) => i);
  const root = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  for (const list of byLayer.values()) {
    const s = list.slice().sort((a, b) => nodes[a].box[0] - nodes[b].box[0]);
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && nodes[s[j]].box[0] <= nodes[s[i]].box[2]; j++) if (joined(nodes[s[i]].box, nodes[s[j]].box)) join(s[i], s[j]);
  }
  const touching = (layer, box) => (byLayer.get(layer) || []).filter((i) => overlap(nodes[i].box, box));
  for (const c of tech.connect) for (const r of flat.rects.get(key(c.cut)) || []) {
    const ups = touching(c.upper, r), lows = c.lower.flatMap((n) => touching(n, r)), all = [...ups, ...lows];
    for (let i = 1; i < all.length; i++) join(all[0], all[i]);
  }
  // names from labels: a label names the conductor piece under it, on the layer whose numbers (drawing, label or pin) it carries
  const labelLayer = (l, d) => tech.layers.find((x) => tech.conductors.includes(x.name) && ((x.gds[0] === l && x.gds[1] === d) || (x.label && x.label[0] === l && x.label[1] === d) || (x.pin && x.pin[0] === l && x.pin[1] === d)));
  const named = new Map();   // root → name
  const usedNames = new Map();
  for (const t of flat.labels) {
    if (t.path) continue;   // labels inside placed cells do not name the top cell's nets
    const L = labelLayer(t.l, t.d); if (!L) continue;
    const hitIdx = (byLayer.get(L.name) || []).find((i) => { const b = nodes[i].box; return t.x >= b[0] && t.x <= b[2] && t.y >= b[1] && t.y <= b[3]; });
    if (hitIdx === undefined) { P('net.label.loose', msg('chip.say.draw.extract.the_label_is_not_on_a', { text: t.text, name: L.name })); continue; }
    const r = root(hitIdx), nm = spiceName(t.text);
    if (named.has(r) && named.get(r) !== nm) { P('net.short', msg('chip.say.draw.extract.one_net_carries_two_labels_and', { get: named.get(r), nm }), 'error'); continue; }
    if (usedNames.has(nm) && usedNames.get(nm) !== r) { P('net.open', msg('chip.say.draw.extract.the_label_is_on_two_pieces', { nm })); named.set(r, nm); continue; }
    named.set(r, nm); usedNames.set(nm, r);
  }
  let auto = 0;
  const nameOf = (r) => { if (!named.has(r)) { let nm; do nm = 'n' + (++auto); while (usedNames.has(nm)); named.set(r, nm); } return named.get(r); };
  return { flat, key, nodes, byLayer, root, touching, named, usedNames, nameOf };
}

export function extractNetlist(doc, cellName, tech, { title = '', subckt = false, pinNode = null } = {}) {
  const problems = [], P = (code, text, severity = 'warning') => problems.push({ code, text, severity, source: 'chip.draw.netlist' });
  const { flat, nodes, root, touching, usedNames, nameOf } = connectivity(doc, cellName, tech, P);
  // devices
  const counters = { M: 0, R: 0, C: 0, L: 0 }, devices = [], pinsOf = new Map();
  let loose = 0, internalCount = 0;
  for (const dv of flat.devices) {
    const net = {};
    for (const p of dv.device.pins || []) {
      const box = throughBox(dv.m, p.box), i = touching(p.layer, box)[0];
      if (i === undefined) { net[p.name] = 'open' + (++loose); P('net.pin', msg('chip.say.draw.extract.terminal_of_has_no_under_it', { name: p.name, cell: dv.cell, layer: p.layer }), 'error'); continue; }
      const nm = nameOf(root(i));
      net[p.name] = pinNode ? pinNode(nm, p.layer, box) : nm;   // pinNode: the parasitic extraction names the node of the wire the terminal sits on (parasitic.js)
      (pinsOf.get(nm) || pinsOf.set(nm, []).get(nm)).push((dv.path || dv.cell) + ':' + p.name);
    }
    const inner = new Map(), node = (n) => (n && n[0] === '~' ? (inner.get(n) || inner.set(n, 'x' + (++internalCount) + '_' + n.slice(1)).get(n)) : net[n]);   // a name starting with ~ is a node inside the device
    for (const el of dv.device.elements || []) {
      const ref = el.type + (++counters[el.type]);
      if (el.type === 'M') devices.push({ ref, type: 'M', nodes: [net[el.d], net[el.g], net[el.s], spiceName(dv.device.bulk || (dv.device.polarity === 'p' ? 'VDD' : 'VSS'))], model: dv.device.model, w: el.w, l: el.l, cell: dv.cell, path: dv.path });
      else devices.push({ ref, type: el.type, nodes: [node(el.a), node(el.b)], value: el.value, cell: dv.cell, path: dv.path });
    }
  }
  if (!flat.devices.length) P('net.nodevices', msg('chip.say.draw.extract.no_generated_device_is_placed_in'), 'note');
  for (const d of devices) if (d.type !== 'M' && d.nodes[0] === d.nodes[1]) P('net.shorted', msg('chip.say.draw.extract.has_both_terminals_on_the_net', { ref: d.ref, cell: d.cell, value: d.nodes[0] }));
  // text
  const lines = ['* ' + (title || cellName) + ': devices of the drawn layout (CadCraft Chip design). No parasitics; not a sign-off extraction.'];   // i18n-ignore: SPICE comment written to a netlist file
  const ports = [...usedNames.keys()].filter((n) => pinsOf.has(n) || true);
  if (subckt) lines.push('.subckt ' + spiceName(cellName) + (ports.length ? ' ' + ports.join(' ') : ''));
  for (const d of devices) {
    if (d.type === 'M') lines.push(d.ref + ' ' + d.nodes.join(' ') + ' ' + spiceName(d.model) + ' W=' + spiceNum(d.w) + 'u L=' + spiceNum(d.l) + 'u');
    else lines.push(d.ref + ' ' + d.nodes.join(' ') + ' ' + spiceNum(d.value));
  }
  const models = [...new Set(devices.filter((d) => d.type === 'M').map((d) => d.model))];
  if (models.length) lines.push('* Transistor models are not written here. Add your process models for: ' + models.join(', '));   // i18n-ignore: SPICE comment written to a netlist file
  lines.push(subckt ? '.ends ' + spiceName(cellName) : '.end');
  const nets = [...new Set([...pinsOf.keys(), ...usedNames.keys()])].map((n) => ({ name: n, named: usedNames.has(n), pins: pinsOf.get(n) || [] }));
  return { spice: lines.join('\n') + '\n', devices, nets, problems, stats: { pieces: nodes.length, devices: devices.length, nets: nets.length } };
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cabinet.js — open a cabinet from the model, down to the terminal and the controller input (0.13 LVS.3; DOM-free, no imports but the connection model).
 *
 * What a cabinet holds in the connection model (see model.js): terminals (ports of kind 'terminal', and 'jack' on a rack) and the devices that sit in it
 * (`parent`). A field cable ends on a terminal by an 'cable-end' connection; a wire inside the cabinet is an 'internal' connection from the terminal to a port
 * of a device (a controller input, a switch port). A terminal therefore has two sides: the cable behind it and the wire in front of it.
 *
 *   follow(model, ref, viaConnectionId?) → { peer, cables, lengthM, via, stuck }   walk from a port along its connections (first the one named) across cables and
 *       through passive ports to the first port of an active device. Unlike farEnd() in model.js it never turns back and it can start on either side of a terminal.
 *   cabinetPorts(model, cabinetId)      the terminals and jacks of a cabinet
 *   terminalView(model, cabinetId)      one row per terminal: its cable (landing) and where the wire inside goes (controller point, switch port, device)
 *   incoming(model, cabinetId)          the cables that end in the cabinet and how: on a terminal, or directly on a device port
 *   cabinetIssues(model, cabinetId)     plain findings about the landings
 *   ioList(model, controllerId)         the controller's points as channels in the shape lib/plc/io.js reads: { address, direction, tag, kind, wired, … }
 *   controllers(model, cabinetId?)      devices that have controller points (di, do, ai, relay)
 *   landCable(model, cableId, terminalRef, { carryWire })    change which terminal a cable lands on (writes through the model's own connect/disconnect)
 *   cabinetForGuid(model, guid)         the cabinet that belongs to a selected element (the cabinet, a device in it, a device with a cable to it, a cable)
 *
 * Controller addresses are IEC 61131-3 direct addresses given in the order of the controller's ports: %IX byte.bit for inputs, %QX byte.bit for outputs and relays,
 * %IW word for analog inputs. They are a default order for a first I/O list, not a module map: the program's own addresses win (not checked against the standard's text).
 */
import { node, cable, portOf, portRef, parseRef, connect, disconnect, touch, fail } from './model.js';
import { fits } from './catalog.js';

const IO_KINDS = { di: { dir: 'input', area: 'IX' }, ai: { dir: 'input', area: 'IW' }, do: { dir: 'output', area: 'QX' }, relay: { dir: 'output', area: 'QX' } };
export const CONTROLLER_KINDS = Object.keys(IO_KINDS);
export const TERMINAL_KINDS = ['terminal', 'jack'];

const isPassive = (model, nodeId) => { const n = node(model, nodeId); return !!n && (n.kind === 'cabinet' || n.kind === 'rack' || n.passive === true); };
const connsOf = (model, ref) => model.connections.filter((c) => c.a === ref || c.b === ref);
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * Walk from `ref` along its connections. `viaConnectionId` names the first connection to take (a terminal has two sides); without it the first one. At a cable end the walk
 * jumps to the other end of the cable; at a passive port (terminal, jack, patch panel) it carries on by the connection it did not arrive on; the first port of an
 * active device ends it. → { peer: 'D4#p1' | null, cables: ['W1'], lengthM, via: [passive port refs passed], stuck: the passive port it stopped on | null }
 */
export function follow(model, ref, viaConnectionId = null) {
  const out = { peer: null, cables: [], lengthM: 0, via: [], stuck: null };
  const used = new Set();
  let here = ref, first = viaConnectionId;
  for (let guard = 0; guard < 80; guard++) {
    const c = first ? model.connections.find((x) => x.id === first && (x.a === here || x.b === here)) : model.connections.find((x) => (x.a === here || x.b === here) && !used.has(x.id));
    first = null;
    if (!c) { out.stuck = here; return out; }
    used.add(c.id);
    const next = c.a === here ? c.b : c.a, { node: nid, port } = parseRef(next), w = cable(model, nid);
    if (w) { out.cables.push(w.id); out.lengthM += w.lengthM; here = portRef(w.id, port === 'A' ? 'B' : 'A'); continue; }
    if (isPassive(model, nid)) { out.via.push(next); here = next; continue; }
    out.peer = next; out.lengthM = r1(out.lengthM); return out;
  }
  out.lengthM = r1(out.lengthM);
  return out;
}

/** The terminals and jacks of a cabinet or rack, in order. → [port] */
export function cabinetPorts(model, cabinetId) {
  const n = node(model, cabinetId);
  return n ? n.ports.filter((p) => TERMINAL_KINDS.includes(p.kind)) : [];
}

/** Controllers: devices with controller points (di, do, ai, relay), optionally only the ones in a cabinet. */
export function controllers(model, cabinetId = null) {
  return model.devices.filter((d) => d.ports.some((p) => IO_KINDS[p.kind]) && (!cabinetId || d.parent === cabinetId));
}

/**
 * The controller's points as channels in the shape of lib/plc/io.js (`{ address, direction: 'input' | 'output', tag, kind: 'in' | 'out', wired }`), with where each is wired.
 * Addresses count up in port order: inputs %IX0.0 …, outputs and relays %QX0.0 …, analog inputs %IW0 …
 */
export function ioList(model, controllerId) {
  const d = model.devices.find((x) => x.id === controllerId);
  if (!d) return [];
  const n = { input: 0, output: 0, ai: 0 };
  const out = [];
  for (const p of d.ports) {
    const k = IO_KINDS[p.kind];
    if (!k) continue;
    const idx = k.area === 'IW' ? n.ai++ : k.dir === 'input' ? n.input++ : n.output++;
    const address = k.area === 'IW' ? '%IW' + idx : '%' + k.area + Math.floor(idx / 8) + '.' + (idx % 8);
    const ref = portRef(d.id, p.id), cs = connsOf(model, ref);
    const f = cs.length ? follow(model, ref) : null;
    const term = f && f.via.length ? portOf(model, f.via[0]) : null;
    const field = f && f.peer ? portOf(model, f.peer) : null;
    const w = f && f.cables.length ? cable(model, f.cables[0]) : null;
    out.push({ address, direction: k.dir, tag: d.tag || d.name, kind: k.dir === 'input' ? 'in' : 'out', wired: cs.length > 0,
      device: d.id, port: ref, portId: p.id, portName: p.name, portKind: p.kind,
      terminal: term ? { ref: f.via[0], node: term.node.id, name: term.port.name } : null,
      field: field ? { ref: f.peer, node: field.node.id, name: field.node.name, portName: field.port.name, guid: field.node.guid || '' } : null,
      cable: w ? { id: w.id, name: w.name, lengthM: r1(f.lengthM) } : null });
  }
  return out;
}

/** What a port is, for a person following a wire: a controller point, a switch port, a power output, a jack or some other device port. → { kind, node, port, … } | null */
export function classify(model, ref) {
  const p = ref ? portOf(model, ref) : null;
  if (!p) return null;
  const n = p.node, k = p.port.kind;
  let kind = 'device';
  if (IO_KINDS[k]) kind = 'controller';
  else if (k === 'rj45' || k === 'sfp') kind = n.poeBudgetW > 0 || p.port.poePse > 0 || /switch/i.test(n.typeId) ? 'switch' : 'device';
  else if (k === 'dc-out') kind = 'supply';
  else if (k === 'jack') kind = 'jack';
  const out = { kind, ref, node: n.id, name: n.name, tag: n.tag || '', guid: n.guid || '', port: p.port.id, portName: p.port.name, portKind: k, poePse: p.port.poePse || 0 };
  if (kind === 'controller') { const row = ioList(model, n.id).find((r) => r.port === ref); out.address = row ? row.address : ''; out.direction = row ? row.direction : ''; }
  return out;
}

const endOf = (model, ref) => { const p = portOf(model, ref); return p ? { ref, node: p.node.id, name: p.node.name, tag: p.node.tag || '', guid: p.node.guid || '', port: p.port.id, portName: p.port.name, portKind: p.port.kind } : null; };

/**
 * One row per terminal (and jack) of the cabinet: the cable landed on it (`landing`, with the field device at its far end) and the wire inside (`wire`, with
 * what it leads to). state: 'complete' (cable and wire), 'landed' (cable, nothing wired inside), 'wire' (a wire inside, no cable), 'free'.
 */
export function terminalView(model, cabinetId) {
  return cabinetPorts(model, cabinetId).map((p) => {
    const ref = portRef(cabinetId, p.id), cs = connsOf(model, ref);
    const cEnd = cs.find((c) => c.kind === 'cable-end'), cIn = cs.find((c) => c.kind === 'internal');
    let landing = null, wire = null;
    if (cEnd) {
      const f = follow(model, ref, cEnd.id), w = cable(model, f.cables[0] || parseRef(cEnd.a === ref ? cEnd.b : cEnd.a).node);
      landing = { connection: cEnd.id, cable: w ? w.id : '', name: w ? w.name : '', system: w ? w.system : '', family: w ? w.family : '', sizeMm2: w ? w.sizeMm2 : null, cores: w ? w.cores : null, lengthM: w ? r1(w.lengthM) : 0,
        field: f.peer ? endOf(model, f.peer) : null, stuck: f.stuck };
    }
    if (cIn) {
      const f = follow(model, ref, cIn.id), target = f.peer ? classify(model, f.peer) : null;
      wire = { connection: cIn.id, to: cIn.a === ref ? cIn.b : cIn.a, target, via: f.via, cables: f.cables, lengthM: f.lengthM, stuck: f.stuck };
    }
    const state = landing && wire ? 'complete' : landing ? 'landed' : wire ? 'wire' : 'free';
    return { ref, id: p.id, name: p.name, kind: p.kind, state, landing, wire };
  });
}

/** The cables that end in the cabinet (on its own ports or on a device that sits in it): { cable, name, endRef, onTerminal, terminal, device }. */
export function incoming(model, cabinetId) {
  const inside = (ref) => { const nid = parseRef(ref).node; const n = node(model, nid); return !!n && (n.id === cabinetId || n.parent === cabinetId); };
  const out = [];
  for (const w of model.cables) for (const ref of [w.a, w.b]) {
    if (!inside(ref)) continue;
    const nid = parseRef(ref).node, onTerminal = nid === cabinetId;
    out.push({ cable: w.id, name: w.name, system: w.system, endRef: ref, onTerminal, terminal: onTerminal ? ref : null, device: onTerminal ? null : nid, lengthM: r1(w.lengthM) });
  }
  return out;
}

/** Plain findings about the landings in a cabinet: [{ severity: 'info' | 'warn', code, subject, vars }]. */
export function cabinetIssues(model, cabinetId) {
  const out = [], rows = terminalView(model, cabinetId);
  for (const r of rows) {
    if (r.state === 'landed') out.push({ severity: 'info', code: 'landed-unwired', subject: r.ref, vars: { terminal: r.name, cable: r.landing.name } });
    if (r.state === 'wire') out.push({ severity: 'warn', code: 'wire-nocable', subject: r.ref, vars: { terminal: r.name, to: r.wire.target ? r.wire.target.name + ' ' + r.wire.target.portName : r.wire.to } });
    if (r.landing && r.landing.stuck && !r.landing.field) out.push({ severity: 'warn', code: 'landing-dead-end', subject: r.ref, vars: { terminal: r.name, cable: r.landing.name } });
  }
  for (const i of incoming(model, cabinetId)) if (!i.onTerminal) { const d = node(model, i.device), pn = (portOf(model, i.endRef) || { port: { name: '' } }).port.name; out.push({ severity: 'info', code: 'direct-landing', subject: i.cable, vars: { cable: i.name, device: d ? d.name : i.device, port: pn } }); }
  for (const c of controllers(model, cabinetId)) for (const row of ioList(model, c.id)) if (!row.wired) out.push({ severity: 'info', code: 'point-unwired', subject: row.port, vars: { device: c.name, point: row.portName, address: row.address } });
  return out;
}

/**
 * Put a cable's end in the cabinet on another terminal. The cable's end there is on a terminal now (a 'cable-end' connection to a terminal of the cabinet) or directly
 * on a port of a device in the cabinet; after the change it is on `terminalRef`. A wire that was behind the old terminal goes with the cable (carryWire, default true:
 * the controller point keeps its field cable); a cable that was on a device port gets a wire from the new terminal to that port. Refuses a terminal that already has
 * a cable, a terminal that does not take the cable's family, or a cable that does not end in this cabinet.
 */
export function landCable(model, cableId, terminalRef, { carryWire = true } = {}) {
  const w = cable(model, cableId);
  if (!w) throw fail('syscabling.err.unknownid');
  const { node: cabId, port: tp } = parseRef(terminalRef), cab = node(model, cabId);
  const term = cab && cab.ports.find((p) => p.id === tp);
  if (!term || !TERMINAL_KINDS.includes(term.kind) || !(cab.kind === 'cabinet' || cab.kind === 'rack')) throw fail('syscabling.err.notterminal');
  if (!fits(w.family, term.kind)) throw fail('syscabling.err.landfamily');
  if (connsOf(model, terminalRef).some((c) => c.kind === 'cable-end')) throw fail('syscabling.err.landbusy');
  const inCab = (ref) => { const n = node(model, parseRef(ref).node); return !!n && (n.id === cabId || n.parent === cabId); };
  const end = ['A', 'B'].map((e) => portRef(w.id, e)).find((e) => { const c = connsOf(model, e)[0]; return c && inCab(c.a === e ? c.b : c.a); });
  if (!end) throw fail('syscabling.err.notincabinet');
  const conn = connsOf(model, end)[0], old = conn.a === end ? conn.b : conn.a;
  if (old === terminalRef) return conn;
  const oldNode = node(model, parseRef(old).node);
  const wasTerminal = oldNode && oldNode.id === cabId;
  const oldWire = wasTerminal ? connsOf(model, old).find((c) => c.kind === 'internal') : null;
  disconnect(model, conn.id);
  const made = connect(model, end, terminalRef, 'cable-end');
  if (end.endsWith('#A')) w.a = terminalRef; else w.b = terminalRef;   // the cable's own record of its ends follows (the IFC read gives the same: ends come from the connections)
  if (wasTerminal && oldWire && carryWire && !connsOf(model, terminalRef).some((c) => c.kind === 'internal')) {
    const other = oldWire.a === old ? oldWire.b : oldWire.a;
    disconnect(model, oldWire.id);
    connect(model, terminalRef, other, 'internal');
  } else if (!wasTerminal) connect(model, terminalRef, old, 'internal');   // the cable was on a device port: the new terminal is wired to that port
  touch(model, w.id, cabId);
  return made;
}

/** The cabinet that goes with a selected element's GlobalId: the cabinet itself, a device in it, a device that has a cable to a cabinet, or a cable. → { cabinet, via: 'cabinet' | 'device' | 'cable', node } | null */
export function cabinetForGuid(model, guid) {
  if (!guid) return null;
  const cab = model.cabinets.find((c) => c.guid === guid);
  if (cab) return { cabinet: cab, via: 'cabinet', node: cab };
  const cabOf = (n) => (n.parent ? model.cabinets.find((c) => c.id === n.parent) || null : null);
  const dev = model.devices.find((d) => d.guid === guid);
  if (dev) {
    const c = cabOf(dev);
    if (c) return { cabinet: c, via: 'device', node: dev };
    for (const w of model.cables) for (const [a, b] of [[w.a, w.b], [w.b, w.a]]) if (parseRef(a).node === dev.id) {
      const o = node(model, parseRef(b).node), oc = o && (o.kind === 'cabinet' || o.kind === 'rack' ? o : cabOf(o));
      if (oc) return { cabinet: oc, via: 'device', node: dev };
    }
    return null;
  }
  const w = model.cables.find((x) => x.guid === guid);
  if (w) for (const ref of [w.a, w.b]) { const o = node(model, parseRef(ref).node), oc = o && (o.kind === 'cabinet' || o.kind === 'rack' ? o : cabOf(o)); if (oc) return { cabinet: oc, via: 'cable', node: w }; }
  return null;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * catalog.js — the generic device, cabinet, cable and carrier types of the Systems cabling add-on (0.13 LVS.1; DOM-free).
 *
 * Every type is GENERIC: a kind of device, never a maker's product. Every figure here is a starting figure (a typical value written from general
 * engineering knowledge, not read from a maker's data sheet): the person types the real draw, voltage and port counts on the device, and what they
 * type wins. Names are text keys (`nameKey`, in lang/en.json); a type the person adds carries its own `name`.
 *
 * Device type  { id, nameKey | name, group, ifc (IFC class), predefined (the class's PredefinedType, checked against the schema when written),
 *                system (key of SYSTEMS), size [w, d, h] mm, color, supplyV (DC volts in), vMin (lowest working volts), drawW (watts when active),
 *                standbyW (watts at rest; null = same as drawW), poeBudgetW (a switch: total PoE watts it can give), outV / outA / batteryAh /
 *                batteryV (a power supply), passive (patch panel: it only passes a connection), panel (counts of ports are checked), rackU,
 *                ports: [{ count, name, kind, flow, poePse (1-4: highest PoE type this port gives), poeClass (0-8: class a device asks for),
 *                          voltageV, maxA }] }
 * Cabinet type { id, nameKey, kind 'cabinet' | 'rack', ifc, predefined, size, units (rack units), ports: [..] }
 * Cable type   { id, nameKey, family 'data' | 'power' | 'signal' | 'audio', sizeMm2 (one conductor), cores, odMm (typical; null = estimated by
 *                lib/lowvolt/trayfill.js), material, pairs (data) }
 * Carrier type { id, nameKey, kind 'conduit' | 'tray', innerMm | widthMm + depthMm }
 */
import { sizeMm2 } from '../elecx/sizes.js';

/** The IFC distribution system each system key writes (IfcDistributionSystemEnum of IFC4 and IFC4X3; there is no FIREALARM value, fire alarm is FIREPROTECTION). */
export const SYSTEMS = {
  security: { ifc: 'SECURITY' }, data: { ifc: 'DATA' }, communication: { ifc: 'COMMUNICATION' }, control: { ifc: 'CONTROL' },
  audio: { ifc: 'ELECTROACOUSTIC' }, video: { ifc: 'AUDIOVISUAL' }, fire: { ifc: 'FIREPROTECTION' }, power: { ifc: 'ELECTRICAL' },
};
export const SYSTEM_KEYS = Object.keys(SYSTEMS);

/** Port kinds and the cable family each one takes. 'any' (a terminal) takes every family; a 'jack' is a data outlet in a patch field. */
export const PORT_KINDS = {
  rj45: 'data', sfp: 'data', jack: 'data',
  'dc-in': 'power', 'dc-out': 'power', 'ac-in': 'power', battery: 'power',
  di: 'signal', do: 'signal', ai: 'signal', relay: 'signal', wiegand: 'signal', rs485: 'signal', contact: 'signal', video: 'signal',
  'audio-in': 'audio', 'audio-out': 'audio', speaker: 'audio',
  terminal: 'any',
};
export const familyOfPort = (kind) => PORT_KINDS[kind] || 'any';
/** Which port kinds a port kind is wired to (a terminal takes any of them). A supply's mains input and a battery are not wired by a field cable. */
const PAIRS = {
  'dc-in': ['dc-out'], 'dc-out': ['dc-in'], 'ac-in': [], battery: ['battery'], rj45: ['rj45', 'jack'], jack: ['rj45', 'jack'], sfp: ['sfp'],
  di: ['di', 'do', 'relay', 'contact'], do: ['di', 'relay'], ai: ['ai'], relay: ['di', 'relay', 'contact'], contact: ['di', 'contact'], wiegand: ['wiegand'], rs485: ['rs485'], video: ['video'],
  'audio-in': ['audio-out'], 'audio-out': ['audio-in'], speaker: ['speaker'],
};
export const pairsWith = (a, b) => (a === 'terminal' ? b !== 'ac-in' && b !== 'battery' : b === 'terminal' ? a !== 'ac-in' && a !== 'battery' : (PAIRS[a] || []).includes(b));
/** Does a cable of this family land on a port of this kind? */
export const fits = (family, kind) => { const f = familyOfPort(kind); return f === 'any' || f === family; };

const P = (count, name, kind, flow, extra = {}) => ({ count, name, kind, flow, ...extra });
const DEV = (id, group, ifc, predefined, system, size, color, rest) => ({ id, nameKey: 'syscabling.type.' + id, group, ifc, predefined, system, size, color, ...rest });

/* i18n-ignore-start: port names written into the IFC file (like the Pool generator's Inlet / Outlet) */
export const DEVICE_TYPES = [
  DEV('cam-ip-dome', 'camera', 'IFCAUDIOVISUALAPPLIANCE', 'CAMERA', 'security', [130, 130, 100], '#2f6fd8', { ports: [P(1, 'LAN', 'rj45', 'SINK', { poeClass: 3 })] }),
  DEV('cam-ip-ptz', 'camera', 'IFCAUDIOVISUALAPPLIANCE', 'CAMERA', 'security', [200, 200, 260], '#2f6fd8', { ports: [P(1, 'LAN', 'rj45', 'SINK', { poeClass: 4 })] }),
  DEV('cam-analog', 'camera', 'IFCAUDIOVISUALAPPLIANCE', 'CAMERA', 'security', [90, 90, 160], '#2f6fd8', { supplyV: 12, vMin: 10.8, drawW: 6, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 }), P(1, 'Video', 'video', 'SOURCE')] }),
  DEV('reader-card', 'access', 'IFCSENSOR', 'IDENTIFIERSENSOR', 'security', [50, 20, 110], '#15803d', { supplyV: 12, vMin: 10, drawW: 2.5, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 }), P(1, 'Data', 'wiegand', 'SOURCE')] }),
  DEV('door-controller', 'access', 'IFCCONTROLLER', 'PROGRAMMABLE', 'security', [200, 60, 160], '#15803d', {
    supplyV: 12, vMin: 10.8, drawW: 6, panel: true,
    ports: [P(1, 'LAN', 'rj45', 'SOURCEANDSINK'), P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 }), P(2, 'Reader {n}', 'wiegand', 'SINK'), P(2, 'Lock relay {n}', 'relay', 'SOURCE'), P(4, 'Input {n}', 'di', 'SINK')] }),
  DEV('lock-strike', 'access', 'IFCACTUATOR', 'ELECTRICACTUATOR', 'security', [40, 30, 120], '#15803d', { supplyV: 12, vMin: 10.8, drawW: 6, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 })] }),
  DEV('contact-door', 'access', 'IFCSENSOR', 'CONTACTSENSOR', 'security', [60, 15, 15], '#15803d', { drawW: 0, ports: [P(1, 'Contact', 'contact', 'SOURCE')] }),
  DEV('exit-button', 'access', 'IFCSENSOR', 'CONTACTSENSOR', 'security', [80, 25, 80], '#15803d', { drawW: 0, ports: [P(1, 'Contact', 'contact', 'SOURCE')] }),
  DEV('intercom-ip', 'communication', 'IFCAUDIOVISUALAPPLIANCE', 'TELEPHONE', 'communication', [110, 40, 180], '#7c3aed', { ports: [P(1, 'LAN', 'rj45', 'SINK', { poeClass: 3 }), P(1, 'Door relay', 'relay', 'SOURCE')] }),
  DEV('speaker-ceiling', 'sound', 'IFCAUDIOVISUALAPPLIANCE', 'SPEAKER', 'audio', [200, 200, 100], '#c2410c', { drawW: 0, ports: [P(1, 'Speaker line', 'speaker', 'SINK')] }),
  DEV('amp-4ch', 'sound', 'IFCAUDIOVISUALAPPLIANCE', 'AMPLIFIER', 'audio', [430, 300, 44], '#c2410c', { panel: true, rackU: 1, ports: [P(1, 'Mains', 'ac-in', 'SINK'), P(1, 'Line in', 'audio-in', 'SINK'), P(4, 'Zone {n}', 'speaker', 'SOURCE')] }),
  DEV('switch-poe-24', 'network', 'IFCCOMMUNICATIONSAPPLIANCE', 'NETWORKAPPLIANCE', 'data', [440, 300, 44], '#0e7490', { poeBudgetW: 370, panel: true, rackU: 1, ports: [P(24, 'Port {n}', 'rj45', 'SOURCEANDSINK', { poePse: 2 }), P(4, 'Uplink {n}', 'sfp', 'SOURCEANDSINK')] }),
  DEV('switch-poe-8', 'network', 'IFCCOMMUNICATIONSAPPLIANCE', 'NETWORKAPPLIANCE', 'data', [280, 180, 44], '#0e7490', { poeBudgetW: 120, panel: true, rackU: 1, ports: [P(8, 'Port {n}', 'rj45', 'SOURCEANDSINK', { poePse: 2 }), P(2, 'Uplink {n}', 'sfp', 'SOURCEANDSINK')] }),
  DEV('switch-24', 'network', 'IFCCOMMUNICATIONSAPPLIANCE', 'NETWORKAPPLIANCE', 'data', [440, 250, 44], '#0e7490', { panel: true, rackU: 1, ports: [P(24, 'Port {n}', 'rj45', 'SOURCEANDSINK'), P(4, 'Uplink {n}', 'sfp', 'SOURCEANDSINK')] }),
  DEV('patch-24', 'network', 'IFCCOMMUNICATIONSAPPLIANCE', 'NETWORKAPPLIANCE', 'data', [440, 60, 44], '#0e7490', { passive: true, panel: true, rackU: 1, ports: [P(24, 'Jack {n}', 'jack', 'SOURCEANDSINK')] }),
  DEV('nvr-16', 'camera', 'IFCCOMMUNICATIONSAPPLIANCE', 'COMPUTER', 'security', [440, 380, 44], '#2f6fd8', { drawW: 40, panel: true, rackU: 1, ports: [P(2, 'LAN {n}', 'rj45', 'SOURCEANDSINK'), P(1, 'Mains', 'ac-in', 'SINK')] }),
  DEV('psu-12v', 'power', 'IFCTRANSFORMER', 'RECTIFIER', 'power', [220, 100, 190], '#b45309', {
    outV: 12, outA: 10, batteryAh: 7, batteryV: 12, panel: true,
    ports: [P(1, 'Mains', 'ac-in', 'SINK'), P(8, 'Out {n}', 'dc-out', 'SOURCE', { voltageV: 12, maxA: 2.5 }), P(1, 'Battery', 'battery', 'SOURCEANDSINK', { voltageV: 12 })] }),
  DEV('psu-24v', 'power', 'IFCTRANSFORMER', 'RECTIFIER', 'power', [220, 100, 190], '#b45309', {
    outV: 24, outA: 5, batteryAh: 7, batteryV: 12, panel: true,
    ports: [P(1, 'Mains', 'ac-in', 'SINK'), P(4, 'Out {n}', 'dc-out', 'SOURCE', { voltageV: 24, maxA: 2.5 }), P(1, 'Battery', 'battery', 'SOURCEANDSINK', { voltageV: 24 })] }),
  DEV('plc-small', 'automation', 'IFCCONTROLLER', 'PROGRAMMABLE', 'control', [180, 80, 120], '#4d7c0f', {
    supplyV: 24, vMin: 20.4, drawW: 12, panel: true,
    ports: [P(1, 'LAN', 'rj45', 'SOURCEANDSINK'), P(1, 'Power', 'dc-in', 'SINK', { voltageV: 24 }), P(16, 'DI {n}', 'di', 'SINK'), P(8, 'DO {n}', 'do', 'SOURCE'), P(4, 'AI {n}', 'ai', 'SINK'), P(1, 'RS-485', 'rs485', 'SOURCEANDSINK')] }),
  DEV('relay-8', 'automation', 'IFCCONTROLLER', 'TWOPOSITION', 'control', [160, 60, 90], '#4d7c0f', { supplyV: 24, vMin: 20.4, drawW: 4, panel: true, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 24 }), P(8, 'Relay {n}', 'relay', 'SOURCE')] }),
  DEV('sensor-motion', 'alarm', 'IFCSENSOR', 'MOVEMENTSENSOR', 'security', [60, 40, 100], '#be123c', { supplyV: 12, vMin: 9.6, drawW: 0.25, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 }), P(1, 'Alarm', 'contact', 'SOURCE')] }),
  DEV('siren', 'alarm', 'IFCALARM', 'SIREN', 'security', [200, 100, 200], '#be123c', { supplyV: 12, vMin: 10.2, drawW: 6, standbyW: 0, ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 })] }),
  DEV('panel-alarm-8z', 'alarm', 'IFCUNITARYCONTROLELEMENT', 'ALARMPANEL', 'security', [300, 80, 250], '#be123c', {
    supplyV: 12, vMin: 10.2, drawW: 8, standbyW: 3, panel: true,
    ports: [P(1, 'Power', 'dc-in', 'SINK', { voltageV: 12 }), P(8, 'Zone {n}', 'di', 'SINK'), P(2, 'Output {n}', 'do', 'SOURCE'), P(1, 'LAN', 'rj45', 'SOURCEANDSINK')] }),
];

export const CABINET_TYPES = [
  { id: 'cab-wall', nameKey: 'syscabling.type.cab-wall', kind: 'cabinet', ifc: 'IFCELECTRICDISTRIBUTIONBOARD', predefined: 'DISTRIBUTIONBOARD', size: [600, 250, 800], color: '#64748b', units: 0, ports: [P(24, 'T{n}', 'terminal', 'SOURCEANDSINK')] },
  { id: 'cab-floor', nameKey: 'syscabling.type.cab-floor', kind: 'cabinet', ifc: 'IFCELECTRICDISTRIBUTIONBOARD', predefined: 'DISTRIBUTIONBOARD', size: [800, 400, 2000], color: '#64748b', units: 0, ports: [P(48, 'T{n}', 'terminal', 'SOURCEANDSINK')] },
  { id: 'rack-42u', nameKey: 'syscabling.type.rack-42u', kind: 'rack', ifc: 'IFCELECTRICDISTRIBUTIONBOARD', predefined: 'USERDEFINED', objectType: 'Network rack', size: [600, 1000, 2000], color: '#475569', units: 42, ports: [P(48, 'J{n}', 'jack', 'SOURCEANDSINK'), P(24, 'T{n}', 'terminal', 'SOURCEANDSINK')] },
];
/* i18n-ignore-end */

const awg = (n) => sizeMm2(n + ' AWG');
/** Cable types. odMm is a TYPICAL outside diameter (not a maker's figure); empty = estimated from the conductors (lib/lowvolt/trayfill.js estimateOdMm). */
export const CABLE_TYPES = [
  { id: 'cat5e', nameKey: 'syscabling.cable.cat5e', family: 'data', sizeMm2: awg(24), cores: 8, pairs: 4, odMm: 5.2, material: 'cu', system: 'data' },
  { id: 'cat6', nameKey: 'syscabling.cable.cat6', family: 'data', sizeMm2: awg(23), cores: 8, pairs: 4, odMm: 6.2, material: 'cu', system: 'data' },
  { id: 'cat6a', nameKey: 'syscabling.cable.cat6a', family: 'data', sizeMm2: awg(23), cores: 8, pairs: 4, odMm: 7.6, material: 'cu', system: 'data' },
  { id: 'dc-0.75', nameKey: 'syscabling.cable.dc-0.75', family: 'power', sizeMm2: 0.75, cores: 2, odMm: null, material: 'cu', system: 'power' },
  { id: 'dc-1.5', nameKey: 'syscabling.cable.dc-1.5', family: 'power', sizeMm2: 1.5, cores: 2, odMm: null, material: 'cu', system: 'power' },
  { id: 'dc-2.5', nameKey: 'syscabling.cable.dc-2.5', family: 'power', sizeMm2: 2.5, cores: 2, odMm: null, material: 'cu', system: 'power' },
  { id: 'sig-4x0.5', nameKey: 'syscabling.cable.sig-4x0.5', family: 'signal', sizeMm2: 0.5, cores: 4, odMm: null, material: 'cu', system: 'security' },
  { id: 'sig-8x0.22', nameKey: 'syscabling.cable.sig-8x0.22', family: 'signal', sizeMm2: 0.22, cores: 8, odMm: null, material: 'cu', system: 'security' },
  { id: 'audio-1.5', nameKey: 'syscabling.cable.audio-1.5', family: 'audio', sizeMm2: 1.5, cores: 2, odMm: null, material: 'cu', system: 'audio' },
];
/** Carrier types: sizes typical of the nominal size; type the real inside diameter or tray width and depth. */
export const CARRIER_TYPES = [
  { id: 'conduit-20', nameKey: 'syscabling.carrier.conduit-20', kind: 'conduit', innerMm: 17 },
  { id: 'conduit-25', nameKey: 'syscabling.carrier.conduit-25', kind: 'conduit', innerMm: 22 },
  { id: 'conduit-32', nameKey: 'syscabling.carrier.conduit-32', kind: 'conduit', innerMm: 28 },
  { id: 'tray-100', nameKey: 'syscabling.carrier.tray-100', kind: 'tray', widthMm: 100, depthMm: 50 },
  { id: 'tray-200', nameKey: 'syscabling.carrier.tray-200', kind: 'tray', widthMm: 200, depthMm: 50 },
];

export const deviceType = (id, extra = []) => [...DEVICE_TYPES, ...extra].find((x) => x.id === id) || null;
export const cabinetType = (id) => CABINET_TYPES.find((x) => x.id === id) || null;
export const cableType = (id) => CABLE_TYPES.find((x) => x.id === id) || null;
export const carrierType = (id) => CARRIER_TYPES.find((x) => x.id === id) || null;

/** The ports of a type, one object each, ids p1…pn in order. {n} in a name becomes the number within its group. */
export function expandPorts(type) {
  const out = [];
  let k = 0;
  for (const g of type.ports || []) {
    const count = Math.max(1, Math.round(Number(g.count) || 1));
    for (let i = 1; i <= count; i++) {
      k++;
      const p = { id: 'p' + k, name: String(g.name || g.kind).replace('{n}', String(i)), kind: g.kind, flow: g.flow || 'SOURCEANDSINK' };
      for (const f of ['poePse', 'poeClass', 'voltageV', 'maxA']) if (g[f] !== undefined && g[f] !== null) p[f] = Number(g[f]);
      out.push(p);
    }
  }
  return out;
}

/**
 * A custom type from the person's lines of text: one line per group of ports, "count kind name" (kind from PORT_KINDS; the name is optional;
 * "24 rj45 Port {n}"). → { ok, ports: [{ count, kind, name, flow }], errors: [{ line, text }] }
 */
export function parsePortLines(text) {
  const ports = [], errors = [];
  String(text ?? '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = /^(\d{1,3})\s*[x×]?\s+([a-z0-9-]+)(?:\s+(.+))?$/i.exec(line);
    if (!m || !Object.hasOwn(PORT_KINDS, m[2].toLowerCase())) { errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    const kind = m[2].toLowerCase(), count = Number(m[1]);
    if (!(count >= 1)) { errors.push({ line: i + 1, text: raw.trim().slice(0, 60) }); return; }
    ports.push({ count, kind, name: (m[3] || kind + ' {n}').slice(0, 40), flow: kind === 'dc-in' || kind === 'ac-in' || kind === 'di' || kind === 'ai' || kind === 'audio-in' ? 'SINK' : 'SOURCEANDSINK' });
  });
  return { ok: errors.length === 0 && ports.length > 0, ports, errors };
}

const IFC_CLASSES = ['IFCAUDIOVISUALAPPLIANCE', 'IFCCOMMUNICATIONSAPPLIANCE', 'IFCSENSOR', 'IFCACTUATOR', 'IFCALARM', 'IFCCONTROLLER', 'IFCUNITARYCONTROLELEMENT', 'IFCELECTRICDISTRIBUTIONBOARD', 'IFCTRANSFORMER', 'IFCBUILDINGELEMENTPROXY'];
export { IFC_CLASSES };
const num = (v, d = null) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const str = (v, max = 80) => (v === null || v === undefined ? '' : String(v).slice(0, max));
/** A custom device type, cleaned. */
export function cleanType(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const id = str(r.id, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'custom';
  const lines = typeof r.portText === 'string' ? parsePortLines(r.portText).ports : (Array.isArray(r.ports) ? r.ports : []);
  return {
    id: id.startsWith('my-') ? id : 'my-' + id, name: str(r.name) || id, group: str(r.group, 20) || 'custom', ifc: IFC_CLASSES.includes(r.ifc) ? r.ifc : 'IFCBUILDINGELEMENTPROXY', predefined: str(r.predefined, 40).toUpperCase(),
    system: SYSTEMS[r.system] ? r.system : 'security', size: Array.isArray(r.size) && r.size.length === 3 ? r.size.map((v) => num(v, 100)) : [100, 100, 100], color: /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : '#64748b',
    supplyV: num(r.supplyV), vMin: num(r.vMin), drawW: num(r.drawW), standbyW: num(r.standbyW), poeBudgetW: num(r.poeBudgetW), outV: num(r.outV), outA: num(r.outA), batteryAh: num(r.batteryAh), batteryV: num(r.batteryV),
    passive: r.passive === true, panel: r.panel === true, rackU: num(r.rackU),
    ports: lines.map((g) => ({ count: Math.max(1, Math.round(num(g.count, 1))), name: str(g.name, 40) || g.kind, kind: Object.hasOwn(PORT_KINDS, g.kind) ? g.kind : 'terminal', flow: ['SOURCE', 'SINK', 'SOURCEANDSINK'].includes(g.flow) ? g.flow : 'SOURCEANDSINK', ...(num(g.poePse) ? { poePse: num(g.poePse) } : {}), ...(num(g.poeClass) !== null ? { poeClass: num(g.poeClass) } : {}), ...(num(g.voltageV) ? { voltageV: num(g.voltageV) } : {}) })),
  };
}

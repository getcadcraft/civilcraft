/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source table of this module's messages; the same keys are in the add-on's lang/en.json. */
/**
 * msg.js — the words the DOM-free pool modules hand to a person: names of the generated elements, drawing labels, rebar marks and the problems a
 * spec pack is refused with. The English table is the source; the same keys are in lang/en.json (pool namespace). msg() prefers the page's
 * catalog (globalThis.ccI18n, set by i18n.js) and falls back to this table, so Node and the tests read English with no init.
 */
export const MESSAGES = {
  // names of the generated elements (build.js, network.js)
  'pool.el.barrier-gate': 'Barrier gate',
  'pool.el.machine-room-floor': 'Machine room floor',
  'pool.el.machine-room-walls': 'Machine room walls',
  'pool.el.machine-room-roof': 'Machine room roof',
  'pool.el.machine-room': 'Machine room',
  'pool.el.balance-tank': 'Balance tank',
  'pool.el.control-panel': 'Control panel',
  'pool.el.filter': 'Filter {n}',
  'pool.el.pump': 'Pump {n}',
  'pool.el.pipe-skimmer': 'Skimmer suction pipe',
  'pool.el.pipe-overflow': 'Overflow pipe',
  'pool.el.pipe-drain': 'Drain suction pipe',
  'pool.el.pipe-return': 'Return pipe',
  'pool.el.pipe-jet': 'Jet supply pipe',
  'pool.el.pipe-suction-header': 'Suction header',
  'pool.el.pipe-return-header': 'Return header',
  'pool.el.pipe-link': 'Pump to filter pipe',
  'pool.el.pipe-size': '{name} DN{dn}',
  'pool.el.floor-slab': 'Pool floor slab',
  'pool.el.walls': 'Pool walls',
  'pool.el.wall-side-1': 'Pool wall, side 1',
  'pool.el.wall-side-2': 'Pool wall, side 2',
  'pool.el.wall-shallow': 'Pool wall, shallow end',
  'pool.el.wall-deep': 'Pool wall, deep end',
  'pool.el.floor-tiles': 'Floor tiles',
  'pool.el.wall-tiles': 'Wall tiles',
  'pool.el.overflow-channel': 'Overflow channel',
  'pool.el.overflow-grating': 'Overflow grating',
  'pool.el.overflow-edge': 'Overflow edge',
  'pool.el.coping': 'Coping',
  'pool.el.entry-steps': 'Entry steps',
  'pool.el.sump': 'Sump',
  'pool.el.main-drain': 'Main drain {n}',
  // drawing labels (drawings.js)
  'pool.draw.depth': 'depth',
  'pool.draw.filter': 'Filter',
  'pool.draw.pump': 'Pump',
  'pool.draw.panel': 'Panel',
  'pool.draw.gate': 'Gate',
  'pool.draw.section': 'Long section',
  'pool.draw.water': 'water line',
  'pool.draw.pipes': 'Pipes', 'pool.draw.equip': 'Equipment', 'pool.draw.size': 'Size', 'pool.draw.flow': 'Flow', 'pool.draw.speed': 'Speed', 'pool.draw.count': 'Number',
  'pool.draw.eq.skimmers': 'Skimmers', 'pool.draw.eq.inlets': 'Inlets', 'pool.draw.eq.drains': 'Main drains', 'pool.draw.eq.jets': 'Jets',
  'pool.draw.line.surface': 'Skimmer suction', 'pool.draw.line.drain': 'Drain suction', 'pool.draw.line.ret': 'Return', 'pool.draw.line.jet': 'Jet supply', 'pool.draw.line.overflow': 'Overflow',
  // reinforcing bar marks (rebar.js)
  'pool.rebar.w1': 'Wall bars, vertical',
  'pool.rebar.w2': 'Wall bars, horizontal',
  'pool.rebar.f1': 'Floor bars, along',
  'pool.rebar.f2': 'Floor bars, across',
  'pool.rebar.name': '{name} {dia} mm at {spacing}',
  // why a spec pack is refused (spec.js)
  'pool.spec.err.format': 'not a {format} version 1 pack',
  'pool.spec.err.id': 'the pack has no usable id',
  'pool.spec.err.rule': '{rule}: not a rule',
  'pool.spec.err.standard': '{rule}: names a standard the pack does not list',
  'pool.spec.err.page': '{rule}: has a value and no page it was read on',
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  if (typeof s === 'object') {
    const n = fills.n;
    s = s['=' + n] !== undefined ? s['=' + n] : s[new Intl.PluralRules('en').select(Number(n))] ?? s.other;
  }
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}

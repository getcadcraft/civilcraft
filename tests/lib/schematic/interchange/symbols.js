/* SPDX-License-Identifier: Apache-2.0 */
/**
 * symbols.js — the symbol map of the interchange files (0.12 CL.7): which of their symbols is which of our parts. A table, one entry per part, easy to extend:
 * add an entry (and, for a part with its own value rules, a `kind` handled in ltspice.js / kicad.js) and both readers and writers know the part.
 *
 * `type`   the palette part type (core/parts.js name); `pins` our pin ids.
 * LTSPICE  `names`  symbol names, lower case, folder separators written as "/" (a file writes "Opamps\\opamp"; we compare the lower-cased name with "\" turned into "/").
 *          `pins`   pin id → [x, y] offset of the pin from the symbol's own origin at orientation R0, in the file's units (16 per grid step).
 *          How these were read: from example files posted publicly (see tools/circuitlab/interchange/SOURCES.md): the pin offsets are the places where the wires of those
 *          files end on the symbol; no published specification exists. Only symbols whose pins were seen meeting wires in an example are in the table.
 *          `write`  the symbol name we write for the part.
 * KICAD    `lib`    regular expressions on the library symbol name (the part after "Library:"); `pins` our pin id → pin names / numbers to match, in that order;
 *          the pin positions are always read from the symbol definitions inside the file, never from this table.
 * `kind`   how values are carried: value (one typed value), source, diode, bjt, mos, opamp.
 */
export const LT_SYMBOLS = [
  { type: 'R', kind: 'value', key: 'value', names: ['res', 'res2'], write: 'res', pins: { a: [16, 16], b: [16, 96] } },
  { type: 'C', kind: 'value', key: 'value', names: ['cap'], write: 'cap', pins: { a: [16, 0], b: [16, 64] } },
  { type: 'L', kind: 'value', key: 'value', names: ['ind'], write: 'ind', pins: { a: [16, 16], b: [16, 96] } },
  { type: 'D', kind: 'diode', names: ['diode'], write: 'diode', pins: { a: [16, 0], k: [16, 64] } },
  { type: 'LED', kind: 'diode', names: ['led'], write: 'LED', pins: { a: [16, 0], k: [16, 64] } },
  // CL.0 finish: the zener symbol. Pin offsets read from where wires end on it in two public example files (R0 and R180 instances: anode at (16, 0), cathode at (16, 64), the same places as the plain diode)
  { type: 'ZENER', kind: 'diode', names: ['zener'], write: 'zener', pins: { a: [16, 0], k: [16, 64] } },
  { type: 'V', kind: 'source', names: ['voltage'], write: 'voltage', pins: { p: [0, 16], n: [0, 96] } },
  { type: 'VAC', kind: 'source', names: [], write: 'voltage', pins: { p: [0, 16], n: [0, 96] } },
  { type: 'VPULSE', kind: 'source', names: [], write: 'voltage', pins: { p: [0, 16], n: [0, 96] } },
  { type: 'I', kind: 'source', names: ['current'], write: 'current', pins: { p: [0, 0], n: [0, 80] } },
  { type: 'NPN', kind: 'bjt', names: ['npn'], write: 'npn', pins: { c: [64, 0], b: [0, 48], e: [64, 96] } },
  { type: 'PNP', kind: 'bjt', names: ['pnp'], write: 'pnp', pins: { e: [64, 0], b: [0, 48], c: [64, 96] } },
  { type: 'NMOS', kind: 'mos', names: ['nmos'], write: 'nmos', pins: { d: [48, 0], g: [0, 80], s: [48, 96] } },
  { type: 'PMOS', kind: 'mos', names: ['pmos'], write: 'pmos', pins: { s: [48, 0], g: [0, 80], d: [48, 96] } },
  // the op-amp symbol of the standard library: the top input (at 48) is the inverting one, as the wiring of example files shows; the two supply pins are not used (ideal gain)
  { type: 'OPAMP', kind: 'opamp', names: ['opamps/opamp', 'opamp'], write: 'OpAmps\\\\opamp', pins: { inn: [-32, 48], inp: [-32, 80], out: [32, 64] }, ignored: { 'V+': [0, 32], 'V-': [0, 96] } },
];

/** Default model names the symbols carry in a file that gives no Value (a missing Value means the symbol's own default). */
export const LT_DEFAULT_MODEL = { D: 'D', ZENER: 'D', LED: 'LED', NPN: 'NPN', PNP: 'PNP', NMOS: 'NMOS', PMOS: 'PMOS' };

const nm = (...a) => a;
export const KICAD_SYMBOLS = [
  { type: 'R', kind: 'value', key: 'value', lib: [/^R(_US|_Small|_Small_US)?$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Device:R' },
  { type: 'C', kind: 'value', key: 'value', lib: [/^C(_Small|_Polarized|_Polarized_Small|_Polarized_US)?$/, /^CP(_Small)?$/], pins: { a: { names: nm('+'), numbers: nm('1') }, b: { names: nm('-'), numbers: nm('2') } }, write: 'Device:C' },
  { type: 'L', kind: 'value', key: 'value', lib: [/^L(_Small|_Core_.*)?$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Device:L' },
  { type: 'ZENER', kind: 'diode', lib: [/^D_Zener(_Small)?$/], pins: { k: { names: nm('K'), numbers: nm('1') }, a: { names: nm('A'), numbers: nm('2') } }, write: 'Device:D_Zener' },
  { type: 'D', kind: 'diode', lib: [/^D(_Small|_Schottky|_Schottky_Small)?$/], pins: { k: { names: nm('K'), numbers: nm('1') }, a: { names: nm('A'), numbers: nm('2') } }, write: 'Device:D' },
  { type: 'LED', kind: 'diode', lib: [/^LED(_Small)?$/], pins: { k: { names: nm('K'), numbers: nm('1') }, a: { names: nm('A'), numbers: nm('2') } }, write: 'Device:LED' },
  // CL.0 finish: a battery with an internal resistance. The symbol names are the ones in the project's published symbol library listing; pin names and numbers are what we believe, not checked in the program.
  { type: 'BAT', kind: 'params', main: 'emf', keys: ['emf', 'rint'], lib: [/^Battery$/], pins: { p: { names: nm('+'), numbers: nm('1') }, n: { names: nm('-'), numbers: nm('2') } }, write: 'Device:Battery' },
  { type: 'V', kind: 'source', lib: [/^VDC$/, /^V(_Small)?$/, /^Battery_Cell$/], pins: { p: { names: nm('+'), numbers: nm('1') }, n: { names: nm('-'), numbers: nm('2') } }, write: 'Simulation_SPICE:VDC' },
  { type: 'VAC', kind: 'source', lib: [/^VSIN$/], pins: { p: { names: nm('+'), numbers: nm('1') }, n: { names: nm('-'), numbers: nm('2') } }, write: 'Simulation_SPICE:VSIN' },
  { type: 'VPULSE', kind: 'source', lib: [/^VPULSE$/], pins: { p: { names: nm('+'), numbers: nm('1') }, n: { names: nm('-'), numbers: nm('2') } }, write: 'Simulation_SPICE:VPULSE' },
  { type: 'I', kind: 'source', lib: [/^IDC$/, /^I(SIN|PULSE)?$/], pins: { p: { names: nm('+'), numbers: nm('1') }, n: { names: nm('-'), numbers: nm('2') } }, write: 'Simulation_SPICE:IDC' },
  { type: 'NPN', kind: 'bjt', lib: [/^Q_NPN_/, /^Q_NPN$/], pins: { b: { names: nm('B') }, c: { names: nm('C') }, e: { names: nm('E') } }, write: 'Device:Q_NPN_BCE' },
  { type: 'PNP', kind: 'bjt', lib: [/^Q_PNP_/, /^Q_PNP$/], pins: { b: { names: nm('B') }, c: { names: nm('C') }, e: { names: nm('E') } }, write: 'Device:Q_PNP_BCE' },
  { type: 'NMOS', kind: 'mos', lib: [/^Q_NMOS_/, /^Q_NMOS$/], pins: { g: { names: nm('G') }, s: { names: nm('S') }, d: { names: nm('D') } }, write: 'Device:Q_NMOS_GSD' },
  { type: 'PMOS', kind: 'mos', lib: [/^Q_PMOS_/, /^Q_PMOS$/], pins: { g: { names: nm('G') }, s: { names: nm('S') }, d: { names: nm('D') } }, write: 'Device:Q_PMOS_GSD' },
  { type: 'OPAMP', kind: 'opamp', lib: [/^OPAMP$/], pins: { inp: { names: nm('+') }, inn: { names: nm('-') }, out: { names: nm('~', 'OUT', 'out', 'Out') } }, write: 'Simulation_SPICE:OPAMP' },
  // CL.0 finish: learner parts with a standard symbol. Values travel in a hidden property (CC_Params); a file from elsewhere gives its Value and the rest are typed defaults, said in a note.
  // `guess` names a note for a pin order we could not read in a published description.
  { type: 'POT', kind: 'params', main: 'value', keys: ['value', 'pos'], guess: 'wiperorder', lib: [/^R_Potentiometer(_Small|_US|_Trim|_Trim_US)?$/], pins: { a: { numbers: nm('1') }, w: { numbers: nm('2') }, b: { numbers: nm('3') } }, write: 'Device:R_Potentiometer' },
  { type: 'XFMR', kind: 'params', main: 'l1', keys: ['l1', 'n', 'k', 'rpri', 'rsec'], lib: [/^Transformer_1P_1S$/], pins: { p1: { names: nm('AA') }, p2: { names: nm('AB') }, s1: { names: nm('SA') }, s2: { names: nm('SB') } }, write: 'Device:Transformer_1P_1S' },
  { type: 'SW', kind: 'params', keys: ['closed', 'ron', 'roff'], lib: [/^SW_SPST$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Switch:SW_SPST' },
  { type: 'PUSH', kind: 'params', keys: ['pressed', 'nc', 'ron', 'roff'], lib: [/^SW_Push$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Switch:SW_Push' },
  { type: 'LAMP', kind: 'params', main: 'vr', keys: ['vr', 'pr'], lib: [/^Lamp$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Device:Lamp' },
  { type: 'FUSE', kind: 'params', main: 'i2t', keys: ['i2t', 'rcold', 'ropen'], lib: [/^Fuse(_Small)?$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Device:Fuse' },
  { type: 'BUZZER', kind: 'params', main: 'von', keys: ['r', 'von'], lib: [/^Buzzer$/], pins: { a: { numbers: nm('1') }, b: { numbers: nm('2') } }, write: 'Device:Buzzer' },
];

/** Model parameters of a .model card → the part values that carry them (names are SPICE's, lower case). Anything not here is listed, never dropped. */
export const MODEL_MAP = {
  DZ: { is: 'Is', n: 'n', rs: 'rs', bv: 'bv', ibv: 'ibv' },
  D: { is: 'Is', n: 'n', rs: 'rs', bv: 'bv', cjo: 'cjo', cj0: 'cjo', tt: 'tt' },
  Q: { is: 'Is', bf: 'bf', br: 'br', vaf: 'vaf', va: 'vaf', cje: 'cje', cjc: 'cjc' },
  M: { kp: 'kp', vto: 'vto', lambda: 'lambda', rd: 'rd' },
};
/** Which of our value keys go back out as .model parameters, with the SPICE name written. */
export const MODEL_OUT = {
  DZ: [['Is', 'Is'], ['n', 'N'], ['rs', 'Rs'], ['bv', 'Bv'], ['ibv', 'Ibv']],
  D: [['Is', 'Is'], ['n', 'N'], ['rs', 'Rs'], ['bv', 'Bv'], ['cjo', 'Cjo'], ['tt', 'Tt']],
  Q: [['Is', 'Is'], ['bf', 'Bf'], ['br', 'Br'], ['vaf', 'Vaf'], ['cje', 'Cje'], ['cjc', 'Cjc']],
  M: [['kp', 'Kp'], ['vto', 'Vto'], ['lambda', 'Lambda'], ['rd', 'Rd']],
};
export const MODEL_KIND = { D: 'D', ZENER: 'DZ', LED: 'D', NPN: 'Q', PNP: 'Q', NMOS: 'M', PMOS: 'M' };
export const MODEL_WORD = { D: 'D', ZENER: 'D', LED: 'D', NPN: 'NPN', PNP: 'PNP', NMOS: 'NMOS', PMOS: 'PMOS' };

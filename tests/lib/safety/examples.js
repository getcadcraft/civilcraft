/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: example data kept in English as stored (textbook trees, citations as written, the sample's English fallbacks); a person reads them through the key lookups below: localizeTree() and w() in sampleProject() */
/**
 * examples.js — published fault trees to start from and to check the solver against (0.12 EC.22), and a small sample safety file.
 *
 * EXAMPLE_TREES are textbook trees transcribed from the public documents named in `source`; `published` holds the answers those documents
 * print, which bin/test-safety.mjs compares with ours. The sample project is our own invention (a pump that must stop): no product, no
 * standard's example.
 */
const ev = (id, text, p) => ({ id, text, p, lambda: null, t: null, tau: null });
const gate = (id, parent, type, text, k = null) => ({ id, parent, type, k, event: '', text });
const leaf = (id, parent, event) => ({ id, parent, type: 'event', k: null, event, text: '' });

export const EXAMPLE_TREES = [
  {
    id: 'pressure-tank', short: 'Pressure tank', name: 'Pressure tank rupture (Fault Tree Handbook example)',
    source: 'NASA, Fault Tree Handbook with Aerospace Applications, version 1.1 (2002), chapter 10, figure 10-14 and table 10-1; the same example is NUREG-0492, Fault Tree Handbook (U.S. NRC, 1981), chapter VIII',
    nodes: [gate('E1', null, 'or', 'Pressure tank rupture'), leaf('N1', 'E1', 'T'), gate('E2', 'E1', 'or', 'Tank rupture due to overpressure from the pump running longer than 60 s'), leaf('N2', 'E2', 'K2'),
      gate('E3', 'E2', 'and', 'EMF on the K2 relay coil for longer than 60 s'), leaf('N3', 'E3', 'S'), gate('E4', 'E3', 'or', 'EMF remains on the pressure switch contacts'), leaf('N4', 'E4', 'S1'),
      gate('E5', 'E4', 'or', 'EMF through the K1 relay contacts'), leaf('N5', 'E5', 'K1'), leaf('N6', 'E5', 'R')],
    events: [ev('T', 'Primary failure of the pressure tank', 5e-6), ev('K2', 'Primary failure of relay K2', 3e-5), ev('S', 'Primary failure of the pressure switch', 1e-4), ev('S1', 'Primary failure of switch S1', 3e-5), ev('K1', 'Primary failure of relay K1', 3e-5), ev('R', 'Primary failure of the timer relay', 1e-4)],
    published: { cutSets: [['K2'], ['T'], ['S', 'S1'], ['K1', 'S'], ['R', 'S']], cutSetP: { K2: 3e-5, T: 5e-6, 'S,S1': 3e-9, 'K1,S': 3e-9, 'R,S': 1e-8 }, topPrinted: 3.4e-5, topKind: 'rare-event sum, printed to two digits (the printed cut set values add to 3.5016e-5)' },
  },
  {
    id: 'four-component', short: 'Four components', name: 'Four-component system (Andrews and Lunt)',
    source: 'J. Andrews and S. Lunt, "An Introduction to Fault Tree Analysis", University of Nottingham, section 7, figure 12 and equations 17 to 27',
    nodes: [gate('TOP', null, 'or', 'System fails'), leaf('N1', 'TOP', 'A'), gate('GATE1', 'TOP', 'and', ''), leaf('N2', 'GATE1', 'B'), gate('GATE2', 'GATE1', 'or', ''), leaf('N3', 'GATE2', 'C'), leaf('N4', 'GATE2', 'D')],
    events: [ev('A', 'Component A fails', 0.1), ev('B', 'Component B fails', 0.2), ev('C', 'Component C fails', 0.1), ev('D', 'Component D fails', 0.2)],
    published: { cutSets: [['A'], ['B', 'C'], ['B', 'D']], top: 0.1504, topKind: 'exact (inclusion-exclusion)', rare: 0.16, birnbaum: { A: 0.944, B: 0.252, C: 0.144, D: 0.162 }, fussellVesely: { A: 0.6649, B: 0.3723, C: 0.1330, D: 0.2660 } },
  },
];
/**
 * A tree with repeated events, for the tests only (not offered in the panel: its probabilities are tabled by component type in the source and
 * the assignment to E1…E8 below is the one consistent with all seven printed cut set probabilities).
 */
export const TEST_TREE_MONOPROPELLANT = {
  id: 'monopropellant', name: 'Thruster supplied with propellant after thrust cutoff',
  source: 'NASA, Fault Tree Handbook with Aerospace Applications, version 1.1 (2002), chapter 11, figure 11-6, the gate equations on p. 136 and table 11-2',
  logic: { and: [{ or: [{ event: 'E2' }, { event: 'E3' }, { event: 'E4' }, { and: [{ or: [{ event: 'E7' }, { event: 'E8' }] }, { or: [{ event: 'E5' }, { event: 'E6' }] }] }] }, { or: [{ event: 'E1' }, { and: [{ or: [{ event: 'E7' }, { event: 'E8' }] }, { or: [{ event: 'E5' }, { event: 'E6' }] }] }] }] },
  events: { E1: { p: 2e-4 }, E2: { p: 2e-4 }, E3: { p: 3e-3 }, E4: { p: 3e-3 }, E5: { p: 3e-3 }, E6: { p: 2e-2 }, E7: { p: 1e-2 }, E8: { p: 5e-5 } },
  published: { cutSetP: { 'E6,E7': 2.0e-4, 'E5,E7': 3.0e-5, 'E6,E8': 1.0e-6, 'E1,E3': 6.0e-7, 'E1,E4': 6.0e-7, 'E5,E8': 1.5e-7, 'E1,E2': 4.0e-8 }, topPrinted: 2.3e-4, topKind: 'rare-event sum, printed to two digits' },
};

/** A textbook tree worded for the page's language: `t` looks up safety.example.<id>.<name|short|node.ID|event.ID>; a missing key keeps the stored English. */
export function localizeTree(ex, t = (k) => k) {
  const w = (k, d) => { const key = 'safety.example.' + ex.id + '.' + k; const s = t(key); return s === key ? d : s; };
  return {
    short: w('short', ex.short), name: w('name', ex.name),
    nodes: ex.nodes.map((n) => (n.text ? { ...n, text: w('node.' + n.id.toLowerCase(), n.text) } : { ...n })),
    events: ex.events.map((e) => ({ ...e, text: w('event.' + e.id.toLowerCase(), e.text) })),
  };
}

/** A small safety file of our own to look around in. `t` words the texts (panel: the add-on's language file). */
export function sampleProject(t = (k) => k) {
  const w = (k, d) => { const s = t('safety.sample.' + k); return s === 'safety.sample.' + k ? d : s; };
  const item = (id, kind, title, text = '', status = 'approved', parent = null) => ({ id, kind, title, text, status, parent, attrs: {} });
  return {
    format: 'cadcraft-safety', version: 1, name: w('name', 'Coolant pump stop (sample)'),
    spec: { format: 'cadcraft-trace', version: 1, name: '', items: [
      item('R-1', 'requirement', w('r1', 'Stop the pump on overpressure'), w('r1t', 'The pump shall stop within 2 s when the pressure is above 6 bar.')),
      item('R-1.1', 'requirement', w('r11', 'Measure the pressure'), w('r11t', 'The pressure shall be measured every 100 ms.'), 'approved', 'R-1'),
      item('R-1.2', 'requirement', w('r12', 'Cut the motor supply'), w('r12t', 'The motor contactor shall open on command within 500 ms.'), 'approved', 'R-1'),
      item('R-2', 'requirement', w('r2', 'Show the stop'), w('r2t', 'A stop on overpressure shall be shown at the panel.'), 'proposed'),
      item('D-1', 'design', w('d1', 'Pressure sensor circuit'), '', 'approved'), item('D-2', 'design', w('d2', 'Contactor drive stage'), '', 'approved'),
      item('I-1', 'implementation', w('i1', 'Sensor board, sheet 3'), '', 'implemented'), item('I-2', 'implementation', w('i2', 'Drive board, sheet 5'), '', 'implemented'),
      item('T-1', 'test', w('t1', 'Sampling rate test'), '', 'approved'), item('T-2', 'test', w('t2', 'Contactor opening time test'), '', 'approved'),
    ], links: [{ from: 'D-1', to: 'R-1.1', type: 'satisfies' }, { from: 'D-2', to: 'R-1.2', type: 'satisfies' }, { from: 'I-1', to: 'D-1', type: 'satisfies' }, { from: 'I-2', to: 'D-2', type: 'satisfies' }, { from: 'T-1', to: 'R-1.1', type: 'verifies' }, { from: 'T-2', to: 'R-1.2', type: 'verifies' }],
    results: [{ test: 'T-1', outcome: 'pass', at: '2026-11-02T09:00:00.000Z', by: '', note: '', evidence: '' }] },
    fmea: { rpnLimit: 100, severityLimit: 9, rows: [
      { id: 'F-1', item: w('f1i', 'Pressure sensor'), mode: w('f1m', 'Reads low'), effect: w('f1e', 'Overpressure not seen'), cause: w('f1c', 'Drift'), control: w('f1k', 'Range check'), S: 9, O: 3, D: 4, action: w('f1a', 'Add a second sensor') },
      { id: 'F-2', item: w('f2i', 'Contactor'), mode: w('f2m', 'Welded contacts'), effect: w('f2e', 'Pump does not stop'), cause: w('f2c', 'Inrush current'), control: w('f2k', 'Feedback contact'), S: 9, O: 2, D: 3, action: '' },
      { id: 'F-3', item: w('f3i', 'Panel lamp'), mode: w('f3m', 'Dark'), effect: w('f3e', 'Stop not shown'), cause: w('f3c', 'Lamp failure'), control: '', S: 3, O: 4, D: 6, action: '' },
    ] },
    trees: [{ id: 'FT-1', name: w('ft', 'Pump does not stop on overpressure'), nodes: [gate('G1', null, 'or', w('ftg1', 'Pump does not stop on overpressure')), gate('G2', 'G1', 'and', w('ftg2', 'Both sensors fail')), leaf('N1', 'G2', 'S1'), leaf('N2', 'G2', 'S2'), leaf('N3', 'G1', 'K'), leaf('N4', 'G1', 'C')],
      events: [ev('S1', w('e1', 'Sensor 1 fails'), 1e-3), ev('S2', w('e2', 'Sensor 2 fails'), 1e-3), ev('K', w('e3', 'Contactor stays closed'), 2e-5), ev('C', w('e4', 'Controller fails'), 1e-5)] }],
    fmeda: { unit: 'fit', lifetime: 50000, proofTest: 8760, mttr: 8, targets: { spfm: null, lfm: null, pmhf: null, sff: null, pfd: null }, rows: [
      { id: 'M-1', part: 'U1', rate: 100, mode: w('m1', 'Wrong output'), share: 50, safety: true, violates: true, dcResidual: 90, multipoint: true, dcLatent: 100 },
      { id: 'M-2', part: 'U1', rate: 100, mode: w('m2', 'No effect'), share: 50, safety: true, violates: false, dcResidual: null, multipoint: false, dcLatent: null },
      { id: 'M-3', part: 'K1', rate: 20, mode: w('m3', 'Stays closed'), share: 40, safety: true, violates: true, dcResidual: 60, multipoint: true, dcLatent: 80 },
      { id: 'M-4', part: 'K1', rate: 20, mode: w('m4', 'Stays open'), share: 60, safety: true, violates: false, dcResidual: null, multipoint: false, dcLatent: null },
      { id: 'M-5', part: 'WD1', rate: 10, mode: w('m5', 'Does not trip'), share: 100, safety: true, violates: false, dcResidual: null, multipoint: true, dcLatent: 0 },
    ] },
    parts: { unit: 'fit', mission: 8760, rows: [{ ref: 'U1', part: w('p1', 'Microcontroller'), qty: 1, rate: 100, unit: '', duty: 1, group: w('pg1', 'Logic') }, { ref: 'K1', part: w('p2', 'Contactor'), qty: 1, rate: 20, unit: '', duty: 1, group: w('pg2', 'Power') }, { ref: 'WD1', part: w('p3', 'Watchdog'), qty: 1, rate: 10, unit: '', duty: 1, group: w('pg1', 'Logic') }, { ref: 'R1-R8', part: w('p4', 'Resistor'), qty: 8, rate: 2, unit: '', duty: 1, group: w('pg1', 'Logic') }, { ref: 'F1', part: w('p5', 'Fuse'), qty: 1, rate: null, unit: '', duty: 1, group: w('pg2', 'Power') }] },
    tara: { assets: [{ id: 'A-1', name: w('a1', 'Stop command on the bus'), properties: w('a1p', 'Integrity, availability') }], damages: [{ id: 'DS-1', text: w('ds1', 'The pump keeps running at overpressure'), asset: 'A-1', impacts: { Safety: 3, Operational: 2 } }],
      threats: [{ id: 'TS-1', text: w('ts1', 'A forged message suppresses the stop command'), damage: 'DS-1', treatment: 'reduce', goal: w('g1', 'The stop command shall be authenticated.'), claim: '' }], paths: [{ id: 'AP-1', threat: 'TS-1', text: w('ap1', 'Access to the service connector, then replay of recorded frames'), feasibility: 1 }] },
    history: [], baselines: [],
  };
}

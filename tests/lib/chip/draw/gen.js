/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gen.js — device generators for the Draw tab (0.12 EC.15): a transistor, a resistor and a capacitor drawn from a technology file
 * (tech.js). DOM-free. A generator reads every dimension from the file's rules by rule id (devices.<name>.rules) and the layers by role
 * (devices.<name>.layers); nothing about a process is written in this file. What it draws passes the same file's checks (check.js);
 * the Node test proves that for a range of sizes. It is still a drawing aid: the kit's own device cells and rule deck decide.
 *
 *   deviceKinds(tech) → [{ id, kind, model, params: [{ id, min, step, value }] }]
 *   makeDevice(tech, id, params) → { shapes: [{ kind: 'rect', layer, box }], device, name }      (layer = the technology file's layer name)
 *   placeDevice(doc, tech, id, params) → cell name (the cell is added to the document; place it with addRef)
 *
 * Transistor (kind mos), x along the channel: active area w tall; nf gates of length l; contacts on every source and drain column,
 *   as many as fit; local wire over each column; the gates joined above the active area by a bar with one contact. Columns are
 *   source, drain, source, … from the left. One device per gate in the netlist (the columns say what each gate sits between).
 * Resistor (kind res): a strip of the body layer w wide; the marker layer over the middle l long; a contact head at each end.
 *   R = sheet resistance × l / w   (the sheet resistance is the technology file's; end and contact resistance are left out)
 * Capacitor (kind cap): two plates w × l on two metals, one above the other, each with a tab.
 *   C = capacitance per area × w × l   (parallel-plate term only, from the technology file; fringe is left out)
 */
import { ruleDb, snapDb } from './tech.js';
import { change, freeName } from './edit.js';
import { msg } from '../messages.js';

const E = (text, code = 'gen.size') => Object.assign(new Error(text), { code });
const fmt = (v) => String(+v.toPrecision(6)).replace('.', 'p');

export function deviceKinds(tech) {
  return Object.entries(tech.devices).filter(([, d]) => d.kind !== 'ind').map(([id, d]) => {
    const R = (role) => ruleDb(tech, d.rules[role]) / tech.dbPerUm;
    if (d.kind === 'mos') return { id, kind: d.kind, model: d.model || '', params: [{ id: 'w', min: R('minW'), value: Math.max(1, R('minW')) }, { id: 'l', min: R('minL'), value: R('minL') }, { id: 'nf', min: 1, step: 1, value: 1 }] };
    if (d.kind === 'res') return { id, kind: d.kind, model: '', params: [{ id: 'w', min: R('minW'), value: R('minW') }, { id: 'l', min: tech.grid, value: 5 }] };
    return { id, kind: d.kind, model: '', params: [{ id: 'w', min: 1, value: 10 }, { id: 'l', min: 1, value: 10 }, { id: 'plates', min: 0, step: 1, value: 0, max: (d.plates || []).length - 1 }] };
  });
}

export function makeDevice(tech, id, params = {}) {
  const d = tech.devices[id];
  if (!d) throw E(msg('chip.say.draw.gen.the_technology_file_has_no_device', { id }), 'gen.nodevice');
  const R = (role) => { if (!d.rules || !d.rules[role]) throw E(msg('chip.say.draw.gen.device_needs_the_rule_for', { id, role }), 'gen.norule'); return ruleDb(tech, d.rules[role]); };
  const lay = (role) => { const n = d.layers && d.layers[role]; if (n && !tech.byName.has(n)) throw E(msg('chip.say.draw.gen.device_names_the_layer', { id, n }), 'gen.nolayer'); return n || null; };
  const snap = (v) => snapDb(tech, v), down = (v) => { const g = Math.max(1, tech.db(tech.grid)); return Math.floor(v / g) * g; };
  const dim = (k, min) => { const v = Number(params[k]); if (!Number.isFinite(v)) throw E(msg('chip.say.draw.gen.is_not_a_number', { k })); const db = snap(tech.db(v)); if (db < min) throw E(msg('chip.say.draw.gen.is_smaller_than_the_technology_file', { k, value: min / tech.dbPerUm })); return db; };
  const shapes = [], pins = [], rect = (layer, x0, y0, x1, y1) => { if (layer) shapes.push({ kind: 'rect', layer, box: [x0, y0, x1, y1] }); };

  if (d.kind === 'mos') {
    const W = dim('w', R('minW')), L = dim('l', R('minL')), nf = Math.round(Number(params.nf ?? 1));
    if (!(nf >= 1 && nf <= 200)) throw E(msg('chip.say.draw.gen.the_number_of_gates_is_1'));
    const cs = R('contactSize'), sp = R('contactSpace'), cg = R('contactToGate'), enc2 = R('activeEncContact2'), e = R('wireEncContact2');
    const sdEnd = Math.max(R('sdExt'), cg + cs + enc2), sdMid = Math.max(2 * cg + cs, R('gateSpace')), len = 2 * sdEnd + nf * L + (nf - 1) * sdMid;
    const active = lay('active'), gate = lay('gate'), wire = lay('wire'), con = lay('contact');
    rect(active, 0, 0, len, W);
    // contacts: as many as fit in the height with the larger enclosure top and bottom
    const n = Math.max(1, Math.floor((W - 2 * enc2 + sp) / (cs + sp))), tall = n * cs + (n - 1) * sp, y0 = down((W - tall) / 2);
    if (y0 < R('activeEncContact')) throw E(msg('chip.say.draw.gen.the_width_is_too_small_for'));
    const gx = (i) => sdEnd + i * (L + sdMid);
    for (let k = 0; k <= nf; k++) {
      const cx = k < nf ? gx(k) - cg - cs : gx(nf - 1) + L + cg;
      for (let q = 0; q < n; q++) rect(con, cx, y0 + q * (cs + sp), cx + cs, y0 + q * (cs + sp) + cs);
      rect(wire, cx, y0 - e, cx + cs, y0 + tall + e);
      pins.push({ name: 'sd' + k, layer: wire, box: [cx, y0 - e, cx + cs, y0 + tall + e], role: k % 2 ? 'drain' : 'source' });
    }
    let top = W + R('endcap');
    if (params.gateContact !== false) {
      const gap = Math.max(R('gateContactToActive'), R('implantEnc') + R('gateContactToImplant')), ea = R('gateEncContact'), ea2 = R('gateEncContact2'), c = R('cutEncContact');
      const ly = W + gap, bar0 = ly - ea, bar1 = ly + cs + ea; top = bar1;
      let bx0 = gx(0), bx1 = gx(nf - 1) + L;
      if (bx1 - bx0 < cs + 2 * ea2) { const mid = (bx0 + bx1) / 2; bx0 = down(mid - (cs + 2 * ea2) / 2); bx1 = bx0 + cs + 2 * ea2; }
      rect(gate, bx0, bar0, bx1, bar1);
      const lx = down((bx0 + bx1 - cs) / 2);
      rect(con, lx, ly, lx + cs, ly + cs);
      rect(lay('gateCut'), lx - c, ly - c, lx + cs + c, ly + cs + c);
      rect(wire, lx - e, ly, lx + cs + e, ly + cs);
      pins.push({ name: 'g', layer: wire, box: [lx - e, ly, lx + cs + e, ly + cs], role: 'gate' });
    } else pins.push({ name: 'g', layer: gate, box: [gx(0), -R('endcap'), gx(0) + L, top], role: 'gate' });
    for (let i = 0; i < nf; i++) rect(gate, gx(i), -R('endcap'), gx(i) + L, top);
    const ie = R('implantEnc');
    rect(lay('implant'), -ie, -ie, len + ie, W + ie);
    if (lay('well')) {
      const we = R('wellEnc'), mw = R('wellWidth');
      let x0 = -we, x1 = len + we, wy0 = -we, wy1 = W + we;
      if (x1 - x0 < mw) { const a = down((mw - (x1 - x0)) / 2); x0 -= a; x1 = x0 + mw; }
      if (wy1 - wy0 < mw) { const a = down((mw - (wy1 - wy0)) / 2); wy0 -= a; wy1 = wy0 + mw; }
      rect(lay('well'), x0, wy0, x1, wy1);
    }
    const w = W / tech.dbPerUm, l = L / tech.dbPerUm, elements = [];
    for (let i = 0; i < nf; i++) elements.push({ type: 'M', d: 'sd' + (i % 2 ? i : i + 1), g: 'g', s: 'sd' + (i % 2 ? i + 1 : i), w, l });
    return { shapes, name: id + '_w' + fmt(w) + '_l' + fmt(l) + (nf > 1 ? '_nf' + nf : ''), device: { kind: 'mos', type: id, polarity: d.polarity || 'n', model: d.model || id, bulk: d.bulk || '', params: { w, l, nf }, pins, elements } };
  }

  if (d.kind === 'res') {
    const W = dim('w', R('minW')), L = dim('l', Math.max(1, tech.db(tech.grid)));
    if (!(d.sheetOhms > 0) && !(Number(params.sheetOhms) > 0)) throw E(msg('chip.say.draw.gen.the_technology_file_gives_no_sheet'), 'gen.nosheet');
    const sheet = Number(params.sheetOhms) > 0 ? Number(params.sheetOhms) : d.sheetOhms;
    const cs = R('contactSize'), ea = R('bodyEncContact'), ea2 = R('bodyEncContact2'), c = R('cutEncContact'), e = R('wireEncContact2'), gap = tech.db(d.markerGap ?? 0.08), head = gap + cs + ea2;
    const body = lay('body'), con = lay('contact'), wire = lay('wire'), cut = lay('cut');
    rect(body, -head, 0, L + head, W);
    rect(lay('marker'), 0, 0, L, W);
    const sp = cs, n = Math.max(1, Math.floor((W - 2 * Math.max(ea, e) + sp) / (cs + sp))), tall = n * cs + (n - 1) * sp, y0 = down((W - tall) / 2);
    if (y0 < ea) throw E(msg('chip.say.draw.gen.the_width_is_too_small_for'));
    const cuts = [];
    for (const [nm, lx] of [['a', -gap - cs], ['b', L + gap]]) {
      for (let q = 0; q < n; q++) rect(con, lx, y0 + q * (cs + sp), lx + cs, y0 + q * (cs + sp) + cs);
      rect(wire, lx, y0 - e, lx + cs, y0 + tall + e);
      pins.push({ name: nm, layer: wire, box: [lx, y0 - e, lx + cs, y0 + tall + e], role: nm });
      cuts.push([lx - c, y0 - c, lx + cs + c, y0 + tall + c]);
    }
    if (cuts[1][0] - cuts[0][2] < R('cutSpace')) rect(cut, cuts[0][0], cuts[0][1], cuts[1][2], cuts[1][3]); else for (const q of cuts) rect(cut, ...q);
    const w = W / tech.dbPerUm, l = L / tech.dbPerUm, ohms = sheet * l / w;
    return { shapes, name: id + '_w' + fmt(w) + '_l' + fmt(l), device: { kind: 'res', type: id, params: { w, l, sheetOhms: sheet }, value: ohms, pins, elements: [{ type: 'R', a: 'a', b: 'b', value: ohms }] } };
  }

  // capacitor
  const pl = (d.plates || [])[Math.round(Number(params.plates ?? 0))];
  if (!pl) throw E(msg('chip.say.draw.gen.the_technology_file_has_no_such'), 'gen.noplates');
  const widthOf = (layer) => { const r = tech.rules.find((x) => x.kind === 'width' && x.layer === layer); return r ? tech.db(r.min) : 1; };
  const mw = Math.max(widthOf(pl.lower), widthOf(pl.upper)), W = dim('w', mw), L = dim('l', mw), tab = tech.db(d.tab ?? 0.5), tw = Math.min(W, Math.max(mw, snap(mw * 2)));
  for (const n of [pl.lower, pl.upper]) if (!tech.byName.has(n)) throw E(msg('chip.say.draw.gen.the_technology_file_has_no_layer', { n }), 'gen.nolayer');
  rect(pl.lower, 0, 0, L, W); rect(pl.lower, -tab, 0, 0, tw);
  rect(pl.upper, 0, 0, L, W); rect(pl.upper, L, W - tw, L + tab, W);
  pins.push({ name: 'bottom', layer: pl.lower, box: [-tab, 0, 0, tw], role: 'bottom' }, { name: 'top', layer: pl.upper, box: [L, W - tw, L + tab, W], role: 'top' });
  const w = W / tech.dbPerUm, l = L / tech.dbPerUm, farads = pl.aFPerUm2 * 1e-18 * w * l;
  return { shapes, name: id + '_' + pl.lower + '_' + pl.upper + '_w' + fmt(w) + '_l' + fmt(l), device: { kind: 'cap', type: id, params: { w, l, lower: pl.lower, upper: pl.upper, aFPerUm2: pl.aFPerUm2 }, value: farads, pins, elements: [{ type: 'C', a: 'top', b: 'bottom', value: farads }] } };
}

/** Add the device as a cell of the document (one undo step). Returns the cell's name. */
export function placeDevice(doc, tech, id, params = {}) {
  const g = makeDevice(tech, id, params), name = freeName(doc, g.name.replace(/[^\w$.-]/g, '_'));
  change(doc, [name], () => {
    const cell = { name, shapes: [], refs: [], labels: [], device: g.device };
    for (const s of g.shapes) { const l = tech.byName.get(s.layer); cell.shapes.push({ id: doc.next++, kind: 'rect', l: l.gds[0], d: l.gds[1], box: s.box.slice() }); }
    doc.cells[name] = cell; doc.order.push(name);
  });
  return name;
}

/* SPDX-License-Identifier: Apache-2.0 */
/**
 * checks.js — the checks of the Systems cabling add-on (0.13 LVS.5; DOM-free). Every result is an aid, not an approval or a certificate.
 *
 *   PoE budget per switch   For each switch port that powers a device (found through the connections, across patch panels and cabinet terminals by
 *                           `farEnd`): the device's class (poe.js) gives the power it is allocated at the switch (PSE) and guarantees at the device (PD);
 *                           a draw the person typed on the device WINS over the class. The cable between them is worked out with the 802.3 channel model
 *                           (poe.js: loop resistance of the powered pairs from the conductor size, length and temperature) → the volts and watts that
 *                           arrive. Errors: the port's type cannot give the class; the device draws more than its class guarantees; less than the
 *                           lowest PD volts arrive; the cable's loss is more than the class allows (so the cable is too long for it). The switch's
 *                           allocated total against its budget: error over 100 %, warning from `poeWarnPct`.
 *   Voltage drop, DC runs   V = 2 · I · R · L (the loop of two conductors; lib/lowvolt/cable.js dropVolts with one phase, no reactance), I = watts / nominal
 *                           volts, R = ohms per metre of one conductor at `tempC` (copper, IEC 60028 resistivity) summed over the cables in the chain.
 *                           Volts at the device = supply volts − drop; error under the device's lowest working volts (`vMin`), warning over `maxDropPct`.
 *   Battery standby         per power supply: loads = the DC runs that end at it. Ah = (standby load · standby hours + alarm load · alarm hours) ·
 *                           ageing factor, amps at the supply's output volts; hours and factor are the person's inputs (stated defaults in
 *                           model.js REQUIREMENTS, never a code requirement). Also the load against the supply's rated amps.
 *   Ports and I/O           per panel (cabinet, rack and every device marked `panel`): ports of each kind, used, spare, spare share against `spareTargetPct`;
 *                           and the roll-up of a cabinet over the devices in it.
 *   Carriers                fill from routing.js carrierFill; data cables over `dataMaxM`.
 *
 * runChecks(model, settings?) → { settings, poe, drops, batteries, ports, fills, items: [{ kind, severity: 'ok' | 'info' | 'warn' | 'error', code, subject, name, vars }], counts }
 */
import { dropVolts, rPerM } from '../lowvolt/cable.js';
import { classInfo, POE_TYPES, pairsFor, loopOhms, channel, portCanPower } from './poe.js';
import { node, portRef, parseRef, farEnd, portOf, devicesIn, holders, DEFAULT_SETTINGS, cleanSettings, cable } from './model.js';
import { carrierFill } from './routing.js';

const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : v);
const SEV = { ok: 0, info: 1, warn: 2, error: 3 };
const worst = (a, b) => (SEV[b] > SEV[a] ? b : a);
/** Port kinds that count as capacity of a panel (the power inputs do not). */
const UNCOUNTED = new Set(['ac-in', 'dc-in', 'battery']);

/** The conductor resistance chain of a list of cable ids: [{ id, lengthM, mm2, material }]. */
const chainOf = (model, ids) => ids.map((id) => cable(model, id)).filter(Boolean).map((w) => ({ id: w.id, lengthM: w.lengthM, mm2: w.sizeMm2, material: w.material }));

export function runChecks(model, settingsIn = null) {
  const S = { ...DEFAULT_SETTINGS, ...cleanSettings({ ...model.settings, ...(settingsIn || {}) }) };
  const items = [];
  const add = (kind, severity, code, subject, name, vars = {}) => items.push({ kind, severity, code, subject, name, vars });

  // ---- PoE: every powered device port, then the budget of each switch
  const poeRuns = [];
  for (const d of model.devices) for (const p of d.ports) {
    if (p.poeClass === undefined || p.poeClass === null) continue;
    const ref = portRef(d.id, p.id), cls = classInfo(p.poeClass);
    const far = farEnd(model, ref);
    if (!far.cables.length) continue;   // nothing wired yet
    const typed = Number.isFinite(d.drawW) && d.drawW > 0 ? d.drawW : null;
    const pdW = typed ?? cls.pdW, pairs = pairsFor(p.poeClass), chain = chainOf(model, far.cables);
    const rOhm = chain.reduce((a, c) => a + (c.mm2 > 0 ? loopOhms({ mm2: c.mm2, lengthM: c.lengthM, tempC: S.tempC, pairs, material: c.material }) : 0), 0);
    const tt = POE_TYPES[cls.type], ch = channel({ pdW, vPse: tt.pseV, rOhm });
    const swPort = far.peer ? portOf(model, far.peer) : null;
    const run = { device: d.id, name: d.name, port: p.id, cable: far.cables[0], cables: far.cables, lengthM: r2(far.cables.reduce((a, c) => a + (cable(model, c)?.lengthM || 0), 0)), class: Number(p.poeClass), type: cls.type, pairs, pdW, typed: typed !== null,
      rOhm: r2(rOhm), vPse: tt.pseV, vPd: r2(ch.vPd), vPdMin: tt.pdV, dropV: r2(ch.dropV), currentA: r2(ch.currentA), lossW: r2(ch.lossW), pPseW: r2(ch.pPseW), classPseW: cls.pseW,
      switch: swPort ? swPort.node.id : null, switchPort: swPort ? swPort.port.id : null, allocW: null, severity: 'ok' };
    if (!swPort || !(swPort.port.poePse > 0)) { run.severity = 'info'; add('poe', 'info', 'poe-unlinked', d.id, d.name, { cable: far.cables[0] }); }
    else if (!portCanPower(swPort.port.poePse, p.poeClass)) { run.severity = 'error'; add('poe', 'error', 'poe-type', d.id, d.name, { port: swPort.port.name, type: swPort.port.poePse, cls: p.poeClass, need: cls.type }); }
    if (typed !== null && typed > cls.pdW + 1e-9) { run.severity = 'error'; add('poe', 'error', 'poe-class', d.id, d.name, { draw: typed, cls: p.poeClass, pd: cls.pdW }); }
    if (!ch.ok) { run.severity = 'error'; add('poe', 'error', 'poe-collapse', d.id, d.name, { len: run.lengthM }); }
    else {
      if (ch.vPd < tt.pdV - 1e-9) { run.severity = 'error'; add('poe', 'error', 'poe-drop', d.id, d.name, { vpd: run.vPd, min: tt.pdV, len: run.lengthM }); }
      if (typed === null && ch.pPseW > cls.pseW + 1e-9) { run.severity = worst(run.severity, 'error'); add('poe', 'error', 'poe-channel', d.id, d.name, { loss: run.lossW, allow: r2(cls.pseW - cls.pdW), len: run.lengthM }); }
      run.allocW = typed !== null ? r2(ch.pPseW) : cls.pseW;
    }
    if (run.severity === 'ok') add('poe', 'ok', 'poe-run', d.id, d.name, { vpd: run.vPd, drop: run.dropV, loss: run.lossW });
    poeRuns.push(run);
  }
  const poe = [];
  for (const sw of model.devices.filter((d) => d.poeBudgetW > 0)) {
    const runs = poeRuns.filter((r) => r.switch === sw.id && r.allocW !== null);
    const alloc = r2(runs.reduce((a, r) => a + r.allocW, 0)), pct = r2(alloc / sw.poeBudgetW * 100);
    const sev = pct > 100 + 1e-9 ? 'error' : pct >= S.poeWarnPct ? 'warn' : 'ok';
    poe.push({ switch: sw.id, name: sw.name, budgetW: sw.poeBudgetW, allocW: alloc, pct, ports: runs.length, severity: sev });
    add('poe', sev, sev === 'ok' ? 'poe-budget-ok' : 'poe-budget', sw.id, sw.name, { alloc, budget: sw.poeBudgetW, pct, n: runs.length });
  }

  // ---- DC runs: voltage drop
  const drops = [];
  for (const d of model.devices) for (const p of d.ports) {
    if (p.kind !== 'dc-in') continue;
    const ref = portRef(d.id, p.id), far = farEnd(model, ref);
    if (!far.cables.length) continue;
    const chain = chainOf(model, far.cables), nomV = p.voltageV || d.supplyV;
    const src = far.peer ? portOf(model, far.peer) : null;
    const supplyV = src && src.port.voltageV ? src.port.voltageV : nomV;
    const draw = Number.isFinite(d.drawW) ? d.drawW : null;
    if (!(nomV > 0) || draw === null) { add('drop', 'info', 'drop-nodraw', d.id, d.name, {}); continue; }
    const amps = draw / nomV;
    let dropV = 0;
    for (const c of chain) if (c.mm2 > 0) dropV += dropVolts({ amps, lengthM: c.lengthM, r: rPerM(c.material, c.mm2, S.tempC), x: 0, pf: 1, phases: 1 });
    const pct = dropV / supplyV * 100, vDev = supplyV - dropV, vMin = d.vMin ?? supplyV * (1 - S.maxDropPct / 100);
    const row = { device: d.id, name: d.name, port: p.id, cables: far.cables, source: src ? src.node.id : null, sourcePort: src ? src.port.id : null, supplyV, nomV, amps: r2(amps), drawW: draw, standbyW: Number.isFinite(d.standbyW) ? d.standbyW : draw,
      lengthM: r2(far.lengthM), mm2: chain[0] ? chain[0].mm2 : null, dropV: r2(dropV), dropPct: r2(pct), vDevice: r2(vDev), vMin: r2(vMin), severity: 'ok' };
    if (vDev < vMin - 1e-9) { row.severity = 'error'; add('drop', 'error', 'drop-low', d.id, d.name, { v: row.vDevice, min: row.vMin, drop: row.dropV, pct: row.dropPct }); }
    else if (pct > S.maxDropPct + 1e-9) { row.severity = 'warn'; add('drop', 'warn', 'drop-high', d.id, d.name, { pct: row.dropPct, max: S.maxDropPct, drop: row.dropV }); }
    else add('drop', 'ok', 'drop-ok', d.id, d.name, { v: row.vDevice, drop: row.dropV, pct: row.dropPct });
    if (!src) add('drop', 'info', 'drop-unlinked', d.id, d.name, { cable: far.cables[0] });
    drops.push(row);
  }

  // ---- battery standby and load, per power supply
  const batteries = [];
  for (const psu of model.devices.filter((d) => d.outV > 0)) {
    const loads = drops.filter((r) => r.source === psu.id);
    const sbW = loads.reduce((a, r) => a + r.standbyW, 0), alW = loads.reduce((a, r) => a + r.drawW, 0);
    const iSb = sbW / psu.outV, iAl = alW / psu.outV;
    const tSb = psu.standbyH ?? S.standbyH, tAl = psu.alarmH ?? S.alarmH, k = psu.ageFactor ?? S.ageFactor;
    const needAh = (iSb * tSb + iAl * tAl) * k;
    const row = { supply: psu.id, name: psu.name, outV: psu.outV, outA: psu.outA, loads: loads.length, standbyA: r2(iSb), alarmA: r2(iAl), standbyH: tSb, alarmH: tAl, factor: k, needAh: r2(needAh), haveAh: psu.batteryAh ?? null,
      standbyDefault: psu.standbyH === null, alarmDefault: psu.alarmH === null, factorDefault: psu.ageFactor === null, severity: 'ok' };
    if (psu.outA > 0 && iAl > psu.outA + 1e-9) { row.severity = 'error'; add('battery', 'error', 'psu-load', psu.id, psu.name, { amps: r2(iAl), rated: psu.outA }); }
    if (psu.batteryAh === null || psu.batteryAh === undefined) { row.severity = worst(row.severity, 'info'); add('battery', 'info', 'battery-none', psu.id, psu.name, { need: row.needAh }); }
    else if (psu.batteryAh + 1e-9 < needAh) { row.severity = 'error'; add('battery', 'error', 'battery-short', psu.id, psu.name, { need: row.needAh, have: psu.batteryAh, sb: tSb, al: tAl }); }
    else if (row.severity === 'ok') add('battery', 'ok', 'battery-ok', psu.id, psu.name, { need: row.needAh, have: psu.batteryAh });
    batteries.push(row);
  }

  // ---- ports and I/O per panel
  const ports = [], rollups = [];
  const countOf = (n) => { const o = {}; for (const p of n.ports) { if (UNCOUNTED.has(p.kind)) continue; const q = (o[p.kind] ||= { total: 0, used: 0 }); q.total++; if (model.connections.some((c) => c.a === portRef(n.id, p.id) || c.b === portRef(n.id, p.id))) q.used++; } return o; };
  const rowsOf = (n, counts, scope) => Object.entries(counts).map(([kind, q]) => {
    const spare = q.total - q.used, sparePct = q.total ? spare / q.total * 100 : 0;
    const sev = q.total > 0 && sparePct < S.spareTargetPct - 1e-9 ? 'warn' : 'ok';
    return { node: n.id, name: n.name, kind, total: q.total, used: q.used, spare, sparePct: r2(sparePct), severity: sev, scope };
  });
  for (const n of holders(model)) {
    if (!(n.kind === 'cabinet' || n.kind === 'rack' || n.panel)) continue;
    const rows = rowsOf(n, countOf(n), 'node');
    for (const r of rows) { ports.push(r); if (r.severity === 'warn') add('ports', 'warn', 'ports-spare', n.id, n.name, { kind: r.kind, spare: r.spare, total: r.total, pct: r.sparePct, target: S.spareTargetPct }); }
  }
  for (const c of model.cabinets) {   // the cabinet and everything in it, by port kind
    const sum = {};
    for (const n of [c, ...devicesIn(model, c.id)]) for (const [k, q] of Object.entries(countOf(n))) { const o = (sum[k] ||= { total: 0, used: 0 }); o.total += q.total; o.used += q.used; }
    for (const r of rowsOf(c, sum, 'cabinet')) rollups.push(r);
  }

  // ---- carriers and data cable length
  const fill = carrierFill(model), fills = [];
  for (const c of model.carriers) {
    const f = fill.carriers[c.id];
    if (!f || !f.n) continue;
    fills.push({ carrier: c.id, name: c.name, kind: c.kind, n: f.n, fillPct: f.fillPct === null ? null : r2(f.fillPct), limitPct: f.limitPct, ok: f.ok, why: f.why, sized: f.sized, layers: f.layers });
    if (!f.ok) add('fill', 'error', 'fill-over', c.id, c.name, { pct: f.fillPct === null ? 0 : r2(f.fillPct), limit: f.limitPct, why: f.why.join(', ') });
    else if (!f.sized) add('fill', 'info', 'fill-unsized', c.id, c.name, {});
    else add('fill', 'ok', 'fill-ok', c.id, c.name, { pct: r2(f.fillPct), limit: f.limitPct });
  }
  for (const w of model.cables) if (w.family === 'data' && w.lengthM > S.dataMaxM + 1e-9) add('fill', 'warn', 'data-long', w.id, w.name, { len: r2(w.lengthM), max: S.dataMaxM });

  const counts = { error: 0, warn: 0, info: 0, ok: 0 };
  for (const i of items) counts[i.severity]++;
  return { settings: S, poe, poeRuns, drops, batteries, ports, rollups, fills, items, counts, fill };
}
export { node, parseRef };
